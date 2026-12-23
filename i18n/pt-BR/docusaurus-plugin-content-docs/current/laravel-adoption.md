---
sidebar_position: 4
title: Migrar do pacote Laravel
description: Migre uma aplicação Laravel do Workflow v1 ou da biblioteca integrada 2.0 para o Server, passo a passo, com a ponte Laravel do SDK PHP.
tags:
  - laravel
  - migration
keywords:
  - migração do Durable Workflow no Laravel
  - migração da v1 para o Server
  - da biblioteca integrada para o Server
  - ponte Laravel do durable-workflow/sdk
---

# Migrar do pacote Laravel

Um Server auto-hospedado é responsável pelo estado durável, pelos temporizadores
e pela entrega de tarefas. Sua aplicação Laravel mantém injeção de dependências,
configuração, Artisan, logs, eventos e fakes de teste, e usa a ponte Laravel do
SDK PHP para iniciar workflows e executar workers.

A biblioteca Laravel integrada (`durable-workflow/workflow`) executava o
mecanismo dentro da aplicação. Ela está congelada: recebe correções de
segurança, mas nenhum recurso novo, e nada é removido para os usuários
existentes. Esta página migra uma aplicação existente dessa biblioteca, seja
Workflow v1 ou a linha integrada 2.0, para o Server. Vai começar um projeto
novo? Siga o [guia de primeiros passos](/docs/quickstart/) e o [guia do SDK
PHP](/docs/polyglot/php/).

## Identifique seu ponto de partida {#starting-point}

| Ponto de partida | Como reconhecer | Execuções em andamento | Detalhes |
| --- | --- | --- | --- |
| Workflow v1 | `durable-workflow/workflow` 1.x. Os workflows estendem `Workflow\Workflow` e usam `yield` em um gerador `execute()`. | Terminam na v1. O histórico v1 não pode ser importado para o Server. | [A partir do Workflow v1](#from-v1) |
| 2.0 integrado | `durable-workflow/workflow` 2.x. Os workflows estendem `Workflow\V2\Workflow` e implementam `handle()`. | Terminam no lugar, ou as execuções elegíveis são importadas para o Server. | [A partir do 2.0 integrado](#from-embedded-v2) |

Os dois caminhos chegam ao mesmo destino e compartilham as etapas abaixo. Só
mudam as alterações de código e o tratamento das execuções em andamento.

## O que muda {#what-changes}

| Aspecto | Antes: v1 ou 2.0 integrado | Depois: Server |
| --- | --- | --- |
| Responsável pelo runtime | A aplicação Laravel executa o mecanismo, o histórico, os temporizadores e o replay. | Sua equipe opera um Server auto-hospedado. O Laravel executa clientes e workers, não o runtime. |
| Pacote Composer | `durable-workflow/workflow` | `durable-workflow/sdk`. Ele não depende de `durable-workflow/workflow`. |
| Processos | Processos web e CLI, mais workers de fila Laravel ou Horizon. | Processos web e CLI, mais `php artisan durable-workflow:work` e o Server. |
| Estado e filas | Registros de workflow no banco de dados da aplicação; jobs de workflow, atividade e temporizador nas filas Laravel. | Histórico e estado das tarefas na persistência do Server. `DURABLE_WORKFLOW_TASK_QUEUE` nomeia uma fila de tarefas do Server, não uma conexão de fila Laravel. Seu banco de dados não precisa de tabelas de workflow. |
| Identidade de workflow e atividade | Nomes de classe PHP (v1) ou aliases em `workflows.v2.types` (2.0 integrado). | Chaves de tipo em string, como `#[Workflow('orders.fulfill')]`, que workers em qualquer linguagem podem atender. |
| Interface de operação | O pacote Composer do Waterline dentro da aplicação. | [Waterline integrado ao Server](/docs/monitoring/#built-in-waterline) a partir da 3.52.1, desativado até que você o ative. |

## Requisitos {#requirements}

A ponte Laravel do SDK PHP 3.51.0 e posteriores exige Laravel 12.77.0 ou
posterior na linha 12.x com PHP 8.2 ou posterior, ou Laravel 13.46.0 ou
posterior na linha 13.x com PHP 8.3 ou posterior. Consulte os [requisitos do SDK
PHP](/docs/polyglot/php/#install). Uma aplicação v1 antiga pode precisar
atualizar o framework primeiro. Preserve o runtime v1 e as execuções abertas
durante essa atualização.

## 1. Inicie um Server {#start-a-server}

Para desenvolvimento, inicie o [Server local do guia de primeiros passos](/docs/quickstart/#start-the-local-server).
Em ambientes compartilhados, implante o [Server auto-hospedado](/docs/polyglot/server/)
com credenciais por papel, TLS e backups, e crie o namespace que a aplicação
vai usar, por exemplo com `dw namespace:create production`. Execute o Server
ao lado da aplicação existente: nada muda na aplicação ainda.

## 2. Instale o SDK PHP e a ponte Laravel {#install-the-sdk}

Instale o SDK na mesma aplicação. Ele usa o namespace `DurableWorkflow\`, então
é instalado ao lado de `durable-workflow/workflow`, e os dois runtimes podem
atender às próprias execuções durante a transição:

<!-- docs-example id="laravel.adoption.service.install" -->
```bash
composer require %%artifact.publishedPhpSdkComposerPackage%%
```

As versões compatíveis do Laravel descobrem o provider automaticamente. Em uma
versão do Laravel ou do PHP não suportada ou desconhecida, o provider a recusa
antes de registrar qualquer configuração, cliente ou worker. Publique a
configuração do pacote com
`php artisan vendor:publish --tag=durable-workflow-config` e, em seguida, liste
as classes de handlers com atributos:

<!-- docs-example id="laravel.adoption.service.config" -->
```php
<?php

return [
    'runtime_url' => env('DURABLE_WORKFLOW_SERVER_URL', 'http://localhost:8080'),
    'namespace' => env('DURABLE_WORKFLOW_NAMESPACE', 'production'),
    'task_queue' => env('DURABLE_WORKFLOW_TASK_QUEUE', 'orders'),
    'handlers' => [
        App\Workflows\FulfillOrderWorkflow::class,
        App\Activities\ReserveInventoryActivity::class,
    ],
    'poll_timeout_seconds' => 5,
];
```

A ponte lê as [variáveis de ambiente compartilhadas por todos os SDKs](/docs/polyglot/sdk-environment/):

| Variável | Valor |
| --- | --- |
| `DURABLE_WORKFLOW_SERVER_URL` | A URL base do Server, como `https://workflow.example.com`. |
| `DURABLE_WORKFLOW_NAMESPACE` | O namespace que você criou. |
| `DURABLE_WORKFLOW_TASK_QUEUE` | A fila de tarefas padrão para workers e novos inícios. |
| `DURABLE_WORKFLOW_CLIENT_TOKEN` | A credencial dos processos web, CLI e de fila que iniciam e inspecionam workflows. |
| `DURABLE_WORKFLOW_WORKER_TOKEN` | A credencial dos processos `durable-workflow:work`. |
| `DURABLE_WORKFLOW_AUTH_TOKEN` | Uma única credencial para os dois papéis, quando ela for intencionalmente autorizada para ambos. |

Para o Server local, `DURABLE_WORKFLOW_SERVER_URL=http://localhost:8080` e
`DURABLE_WORKFLOW_AUTH_TOKEN=dev-token` bastam. Uma aplicação cujo
`config/durable-workflow.php` foi publicado por uma release anterior do SDK
continua lendo os nomes com que foi publicado; publique-o novamente.

## 3. Porte o código de workflows e atividades {#port-the-code}

Escreva as novas classes ao lado das antigas, por exemplo em um novo namespace
`App\Durable`. Mantenha as classes antigas até que toda execução iniciada no
runtime antigo termine, porque essas execuções ainda as reproduzem no replay.

| Antes | Depois: SDK PHP |
| --- | --- |
| Uma classe de workflow estende `Workflow\Workflow` (v1) ou `Workflow\V2\Workflow` (2.0 integrado). | Uma classe simples com um método `#[Workflow('type.key')]` que recebe um `WorkflowContext`. |
| `yield activity(ReserveInventoryActivity::class, $id)` (v1) ou `activity(...)` (2.0 integrado). | `$context->activity('orders.reserve', [$id])`, endereçada pela chave de tipo. |
| Uma atividade estende `Activity`, com `execute()` (v1) ou `handle()` (2.0 integrado). | Uma classe simples com um método `#[Activity('type.key')]` que recebe um `ActivityContext`. O Laravel a constrói, então as dependências usam o construtor. |
| `WorkflowStub::make(...)->start(...)` | Injete `LaravelWorkflowClientInterface` e chame `start()`. |
| `$connection`, `$queue` ou `WorkflowOptions` selecionam uma fila Laravel. | A configuração `task_queue` ou `DURABLE_WORKFLOW_TASK_QUEUE` seleciona uma fila de tarefas do Server. |
| Strings `'30 minutes'` em `timer()` e `await()`. | As mesmas strings, além de `DateInterval` e `CarbonInterval`, a partir do SDK PHP 3.9.0. Reescreva strings ISO 8601 como `new DateInterval(...)`. Consulte [durações](https://php.durable-workflow.com/build/workflows-activities/#durations). |
| `WorkflowStub::fake()` | `DurableWorkflow::fake()` para o código da aplicação, e o ambiente de testes de worker do SDK para os handlers. |

Escolha as chaves de tipo com cuidado. Vindo da v1, escolha uma string estável
para cada classe de workflow e de atividade. Vindo do 2.0 integrado, reutilize
os aliases em `workflows.v2.types` para que as chaves de tipo continuem as
mesmas. Sinais, consultas, atualizações, workflows filhos, efeitos colaterais e
sagas são tratados no [guia do SDK PHP](/docs/polyglot/php/).

O exemplo abaixo reserva estoque para `orders.fulfill`. A reserva de estoque e
qualquer consumidor de eventos de negócio devem ser idempotentes, pois uma
atividade pode executar mais de uma vez após uma nova tentativa ou a perda da
confirmação de conclusão. Expanda o código do seu ponto de partida para
compará-lo com a nova versão.

<details>
<summary>Antes: código do Workflow v1</summary>

<!-- docs-example id="laravel.adoption.v1.handlers" -->
```php
<?php

use App\Contracts\InventoryGateway;
use App\Contracts\OrderPolicy;
use App\Events\InventoryReserved;
use Illuminate\Contracts\Events\Dispatcher;
use Psr\Log\LoggerInterface;
use Workflow\Activity;
use Workflow\Workflow;
use Workflow\WorkflowOptions;
use Workflow\WorkflowStub;
use function Workflow\activity;

final class FulfillOrderWorkflow extends Workflow
{
    public function execute(string $orderId): \Generator
    {
        return yield activity(ReserveInventoryActivity::class, $orderId);
    }
}

final class ReserveInventoryActivity extends Activity
{
    public function execute(
        OrderPolicy $orders,
        InventoryGateway $inventory,
        LoggerInterface $logger,
        Dispatcher $events,
        string $orderId,
    ): array {
        $orders->assertFulfillable($orderId);
        $reservation = $inventory->reserve($orderId);
        $logger->info('Inventory reserved', ['order_id' => $orderId]);
        $events->dispatch(new InventoryReserved($orderId));

        return $reservation;
    }
}

final class StartOrderFulfillment
{
    public function __construct(private readonly LoggerInterface $logger)
    {
    }

    public function start(string $orderId): void
    {
        $workflow = WorkflowStub::make(FulfillOrderWorkflow::class);
        $workflow->start($orderId, new WorkflowOptions('redis', 'orders'));
        $this->logger->info('Order workflow started', ['order_id' => $orderId]);
    }
}
```

</details>

<details>
<summary>Antes: código do 2.0 integrado</summary>

<!-- docs-example id="laravel.adoption.v2-embedded.handlers" -->
```php
<?php

use App\Contracts\InventoryGateway;
use App\Contracts\OrderPolicy;
use App\Events\InventoryReserved;
use Illuminate\Contracts\Events\Dispatcher;
use Psr\Log\LoggerInterface;
use Workflow\V2\Activity;
use Workflow\V2\Workflow;
use Workflow\V2\WorkflowStub;
use function Workflow\V2\activity;

final class FulfillOrderWorkflow extends Workflow
{
    public ?string $connection = 'redis';
    public ?string $queue = 'orders';

    public function __construct(private readonly OrderPolicy $orders)
    {
    }

    public function handle(string $orderId): array
    {
        $this->orders->assertFulfillable($orderId);

        return activity(ReserveInventoryActivity::class, $orderId);
    }
}

final class ReserveInventoryActivity extends Activity
{
    public ?string $connection = 'redis';
    public ?string $queue = 'orders';

    public function __construct(
        private readonly OrderPolicy $orders,
        private readonly InventoryGateway $inventory,
        private readonly LoggerInterface $logger,
        private readonly Dispatcher $events,
    ) {
    }

    public function handle(string $orderId): array
    {
        $this->orders->assertFulfillable($orderId);
        $reservation = $this->inventory->reserve($orderId);
        $this->logger->info('Inventory reserved', ['order_id' => $orderId]);
        $this->events->dispatch(new InventoryReserved($orderId));

        return $reservation;
    }
}

final class StartOrderFulfillment
{
    public function __construct(private readonly LoggerInterface $logger)
    {
    }

    public function start(string $orderId): void
    {
        WorkflowStub::make(FulfillOrderWorkflow::class, "order-{$orderId}")
            ->start($orderId);
        $this->logger->info('Order workflow started', ['order_id' => $orderId]);
    }
}
```

</details>

O novo workflow e a nova atividade usam chaves de tipo em string. O Laravel
constrói as duas classes, então suas dependências usam construtores comuns.
Mantenha tudo o que um workflow lê durante o replay determinístico e baseado em
configuração; banco de dados, rede, relógio e outros efeitos colaterais
pertencem às atividades:

<!-- docs-example id="laravel.adoption.service.handlers" -->
```php
<?php

use App\Contracts\InventoryGateway;
use App\Contracts\OrderPolicy;
use App\Events\InventoryReserved;
use DurableWorkflow\Attribute\Activity;
use DurableWorkflow\Attribute\Workflow;
use DurableWorkflow\Worker\ActivityContext;
use DurableWorkflow\Worker\WorkflowContext;
use Illuminate\Contracts\Events\Dispatcher;
use Psr\Log\LoggerInterface;

final class FulfillOrderWorkflow
{
    public function __construct(private readonly OrderPolicy $orders)
    {
    }

    #[Workflow('orders.fulfill')]
    public function run(WorkflowContext $context, string $orderId): array
    {
        $this->orders->assertFulfillable($orderId);

        return $context->activity('orders.reserve', [$orderId]);
    }
}

final class ReserveInventoryActivity
{
    public function __construct(
        private readonly OrderPolicy $orders,
        private readonly InventoryGateway $inventory,
        private readonly LoggerInterface $logger,
        private readonly Dispatcher $events,
    ) {
    }

    #[Activity('orders.reserve')]
    public function run(ActivityContext $context, string $orderId): array
    {
        $this->orders->assertFulfillable($orderId);
        $reservation = $this->inventory->reserve($orderId);
        $this->logger->info('Inventory reserved', ['order_id' => $orderId]);
        $this->events->dispatch(new InventoryReserved($orderId));

        return $reservation;
    }
}
```

O código da aplicação injeta a interface do SDK nativa do Laravel em vez de
acessar uma fachada ou montar um cliente de transporte. A classe com atributo
fornece o tipo de workflow, e a configuração publicada fornece a fila de
tarefas padrão:

<!-- docs-example id="laravel.adoption.service.client" -->
```php
<?php

use DurableWorkflow\Bridge\Laravel\LaravelWorkflowClientInterface;
use DurableWorkflow\WorkflowHandleInterface;

final class StartOrderFulfillment
{
    public function __construct(
        private readonly LaravelWorkflowClientInterface $workflows,
    ) {
    }

    public function start(string $orderId): WorkflowHandleInterface
    {
        return $this->workflows->start(
            FulfillOrderWorkflow::class,
            [$orderId],
            workflowId: "order-{$orderId}",
        );
    }

    public function handle(string $orderId): WorkflowHandleInterface
    {
        return $this->workflows->handle(
            FulfillOrderWorkflow::class,
            "order-{$orderId}",
        );
    }
}
```

O fake de fachada fornecido substitui a mesma interface injetada usada pelo
código da aplicação:

<!-- docs-example id="laravel.adoption.service.fake" -->
```php
<?php

use DurableWorkflow\Bridge\Laravel\Facades\DurableWorkflow;

$workflows = DurableWorkflow::fake()
    ->setWorkflowResult('order-1001', ['status' => 'fulfilled']);

app(StartOrderFulfillment::class)->start('1001');
$result = app(StartOrderFulfillment::class)->handle('1001')->result();

$this->assertSame(['status' => 'fulfilled'], $result);
$workflows->assertWorkflowStarted(
    FulfillOrderWorkflow::class,
    ['1001'],
    workflowId: 'order-1001',
);
$workflows->assertResultRequested('order-1001');
```

Use o ambiente de testes de worker do SDK ao testar comandos de handlers de
workflow e atividade; o fake de cliente não executa código de worker remoto.

## 4. Execute workers {#run-workers}

Depois de publicar a configuração, coloque em cache apenas configurações que
não sejam secretas. Inicie o worker apenas com sua credencial do papel de
worker:

<!-- docs-example id="laravel.adoption.service.worker" -->
```bash
php artisan vendor:publish --tag=durable-workflow-config
env -u DURABLE_WORKFLOW_AUTH_TOKEN \
  -u DURABLE_WORKFLOW_CLIENT_TOKEN \
  -u DURABLE_WORKFLOW_WORKER_TOKEN \
  DURABLE_WORKFLOW_SERVER_URL="$SERVER_URL" \
  DURABLE_WORKFLOW_NAMESPACE=production \
  DURABLE_WORKFLOW_TASK_QUEUE=orders \
  php artisan config:cache
env -u DURABLE_WORKFLOW_CLIENT_TOKEN \
  DURABLE_WORKFLOW_WORKER_TOKEN="$WORKER_SECRET" \
  php artisan durable-workflow:work
```

Sem uma substituição por `--queue`, o worker Artisan consulta a fila de tarefas
`orders` configurada. Seu diagnóstico de registro e consulta informa o runtime,
o namespace, a fila, os tipos de workflow e atividade com atributos e o papel
da credencial de worker antes do início das consultas normais. Verifique se
todos os tipos de que a aplicação precisa estão listados.

O worker grava diagnósticos de ciclo de vida, novas tentativas, falhas de
handlers e encerramento pelo logger PSR do Laravel e despacha
`DurableWorkflow\Bridge\Event\WorkerDiagnosticEvent` pelos eventos do Laravel.

Mantenha os workers de fila Laravel antigos em execução ao lado dele: eles
continuam responsáveis por toda execução iniciada no runtime antigo.

## 5. Migre passo a passo {#drain-cut-over-roll-back}

O pacote antigo e o Server são dois sistemas separados. Uma execução fica onde
começou, e mudar uma dependência do Composer não move nada.

1. **Experimente com um pedido.** Inicie uma execução com um ID de workflow que
   você reconheça e espere o resultado. `dw workflow:describe <workflow-id>` e o
   Waterline mostram cada etapa.
2. **Mude os novos inícios, um tipo de workflow por vez.** Garanta que o mesmo
   pedido não possa ser iniciado nos dois sistemas.
3. **Envie sinais, consultas e cancelamentos ao sistema em que a execução
   começou.** Sua aplicação precisa lembrar qual é.
4. **Deixe as execuções antigas terminarem.** Até a última acabar, mantenha as
   classes antigas, os workers de fila do Laravel, os dados da fila, as tabelas
   de workflow e a `APP_KEY` original.
5. **Remova o pacote antigo** quando não houver mais nenhuma execução aberta:
   pare os workers de fila dele e depois remova `durable-workflow/workflow`, as
   classes antigas e o pacote Waterline. Guarde um backup das tabelas antigas
   enquanto precisar dos registros.

**Para voltar atrás,** aponte os novos inícios de volta para o código antigo. As
execuções que começaram no Server ficam lá. Deixe-as terminar ou cancele-as.

### A partir do Workflow v1 {#from-v1}

As execuções só podem terminar na v1. O Server não consegue importá-las, e
workers em outras linguagens não conseguem lê-las.

### A partir do 2.0 integrado {#from-embedded-v2}

As execuções que terminam logo podem ficar onde estão. As outras podem ser
movidas enquanto estão abertas: uma execução que espera um sinal, um
temporizador ou uma atividade continua no Server, com o mesmo ID de workflow e o
mesmo histórico. Para isso, você precisa do Server 3.75.0 ou mais recente.

O Server verifica primeiro se consegue continuar a execução. Se não conseguir,
diz por quê e não grava nada. Execuções que já terminaram também podem ser
importadas, para manter todos os registros em um só lugar. Para elas, bastam a
exportação do passo 2 e os passos 3 e 4.

1. **Tenha um worker pronto.** Ele tem o [workflow e as atividades
   portados](#port-the-code) com as mesmas chaves de tipo, e eles seguem as
   mesmas etapas na mesma ordem que o código antigo. Uma execução que começou
   antes de o workflow ter uma chave de tipo carrega o nome da classe, então
   registre o workflow com esse nome:

   ```php
   #[Workflow('App\\Workflows\\ProcessOrderWorkflow')]
   ```

2. **Pare os workers de fila e exporte a execução.** Deixe os workers terminarem
   o que estão fazendo. A partir de agora, não envie sinais, atualizações nem
   cancelamentos à execução: eles seriam perdidos.

   ```bash
   php artisan workflow:v2:history-export order-201 \
     --output=storage/workflow-history/order-201.json
   ```

   Não oculte dados na exportação. O Server precisa das entradas e dos
   resultados reais.

3. **Teste a importação.** Isso não muda nada. `SERVER` é o endereço do Server,
   `ADMIN_TOKEN` é um token de administrador e `import_id` é um nome à sua
   escolha:

   ```bash
   curl -X POST "$SERVER/api/workflows/import/embedded-v2?dry_run=true&import_id=orders-cutover" \
     -H "Authorization: Bearer $ADMIN_TOKEN" \
     -H "X-Namespace: production" \
     -H "X-Durable-Workflow-Control-Plane-Version: 2" \
     -H "Content-Type: application/json" \
     --data-binary @storage/workflow-history/order-201.json
   ```

   A resposta é `200` com `"eligible": true`, ou `422` com uma `rule` e uma
   mensagem para cada motivo.

4. **Importe a execução.** Envie a mesma requisição sem `dry_run=true&`. A
   resposta é `201`. Se você a enviar de novo, será `200` com
   `already_imported`, e nada muda.

5. **Encerre a cópia antiga.** Faça isso antes de iniciar os workers de fila de
   novo. Caso contrário, os dois lados continuam a execução e chamam as
   atividades duas vezes:

   ```php
   use Workflow\V2\WorkflowStub;

   WorkflowStub::load('order-201')->terminate('Imported into the Server');
   ```

6. **Confira se a execução continua** com `dw workflow:describe order-201`. A
   partir de agora, sinais, consultas, atualizações e cancelamentos vão para o
   Server. Um temporizador mantém o horário original. Se esse horário passou
   durante a mudança, o workflow continua imediatamente.

#### Execuções que o Server não assume {#open-runs-not-imported}

Deixe estas execuções terminarem na sua aplicação:

| A execução aberta | `rule` na resposta |
| --- | --- |
| espera, ou já esperou, por uma condição (`await` com uma closure) | `open_run.condition_wait` |
| iniciou um workflow filho, ou é um | `open_run.child_workflow`, `open_run.child_of_parent` |
| espera por um sinal com timeout, ou esperou por um em vão | `open_run.signal_timeout` |
| usa `select()` para esperar o primeiro de vários resultados | `open_run.selection` |
| tem um grupo paralelo com membros que não são atividades nem temporizadores, ou um grupo dentro de outro | `open_run.group_member`, `open_run.nested_group` |
| tem um timeout para o workflow inteiro | `open_run.workflow_timeout` |
| já está fazendo a limpeza depois de um cancelamento | `open_run.cancellation_delivered` |
| tem um temporizador cancelado | `open_run.timer_cancelled` |
| usa um fluxo de mensagens | `open_run.message_stream` |
| aceitou uma atualização que o workflow ainda não aplicou | `open_run.update_not_applied` |
| tem uma tarefa de workflow ou de atividade que falhou | `open_run.task_failed` |
| está fixada a um marcador de compatibilidade de workers | `open_run.compatibility` |

Estes casos você mesmo pode resolver:

| `rule` na resposta | O que fazer |
| --- | --- |
| `tasks.leased_task_present` | Um worker de fila ainda tinha uma tarefa. Pare os workers, espere até ela terminar e exporte de novo |
| `bundle.redacted_payloads` | Exporte de novo sem ocultar dados |
| `bundle.integrity_failed` | O arquivo foi alterado depois da exportação. Exporte de novo |
| `workflow.non_terminal_not_current` | O workflow tem uma execução mais recente. Exporte essa |
| `workflow.source_runtime_unsupported` | Só execuções do pacote integrado 2.0 podem ser importadas, não as do Workflow v1 nem as de um Server |

## Workers em outras linguagens {#other-languages}

Depois que uma família de workflows executar no Server, workers em Go, Python,
Rust ou TypeScript podem atender ao mesmo namespace, à mesma fila de tarefas e às mesmas
chaves de tipo que seus workers Laravel. Mantenha entradas e saídas de
atividade independentes de linguagem: arrays, objetos, strings, números,
booleanos e nulos. Aplicações Laravel para Go e Laravel para Rust têm
integrações próprias: consulte a [integração Laravel para Go](/docs/polyglot/go/#laravel-go)
e [Vindo dos workflows Laravel (Rust)](/docs/polyglot/rust-coming-from-laravel-workflows/).

## Veja também {#related-guides}

- [SDK PHP](/docs/polyglot/php/) e seus [handlers da ponte Laravel](https://php.durable-workflow.com/frameworks/laravel/#choose-an-explicit-list-of-classes)
- [Executar o Server em produção](/docs/deployment/)
- [Documentação do Workflow v1](https://github.com/durable-workflow/workflow/tree/1.x), para o código que
  você está migrando
