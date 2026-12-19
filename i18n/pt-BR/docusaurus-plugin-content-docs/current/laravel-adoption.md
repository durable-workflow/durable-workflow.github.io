---
sidebar_position: 4
title: Migre uma aplicação Laravel para o modo de serviço
description: Migre uma aplicação Laravel do Workflow v1 ou da biblioteca integrada 2.0 para o modo de serviço, com a ponte Laravel do SDK PHP e um Server auto-hospedado, incluindo drenagem, transição e reversão.
tags:
  - laravel
  - migration
  - service-mode
keywords:
  - migração do Durable Workflow no Laravel
  - modo de serviço no Laravel
  - migração da v1 para o modo de serviço
  - integrado para modo de serviço
  - ponte Laravel do durable-workflow/sdk
---

# Migre uma aplicação Laravel para o modo de serviço {#move-a-laravel-app-to-service-mode}

Aplicações Laravel executam o Durable Workflow no modo de serviço. Um Server
auto-hospedado é responsável pelo estado durável, pelos temporizadores e pela
entrega de tarefas. Sua aplicação Laravel mantém injeção de dependências,
configuração, Artisan, logs, eventos e fakes de teste, e usa a ponte Laravel do
SDK PHP para iniciar workflows e executar workers.

A biblioteca Laravel integrada (`durable-workflow/workflow`) executava o
mecanismo dentro da aplicação. Ela está congelada: recebe correções de
segurança, mas nenhum recurso novo, e nada é removido para os usuários
existentes. Esta página migra uma aplicação existente dessa biblioteca, seja
Workflow v1 ou a linha integrada 2.0, para o modo de serviço. Vai começar um
projeto novo? Siga o [guia de primeiros passos](/docs/quickstart/) e o
[guia do SDK PHP](/docs/polyglot/php/).

## Identifique seu ponto de partida {#starting-point}

| Ponto de partida | Como reconhecer | Execuções em andamento | Detalhes |
| --- | --- | --- | --- |
| Workflow v1 | `durable-workflow/workflow` 1.x. Os workflows estendem `Workflow\Workflow` e usam `yield` em um gerador `execute()`. | Terminam na v1. O histórico v1 não pode ser importado para o Server. | [A partir do Workflow v1](#from-v1) |
| 2.0 integrado | `durable-workflow/workflow` 2.x. Os workflows estendem `Workflow\V2\Workflow` e implementam `handle()`. | Terminam no lugar, ou as execuções elegíveis são importadas para o Server. | [A partir do 2.0 integrado](#from-embedded-v2) |

Os dois caminhos chegam ao mesmo destino e compartilham as etapas abaixo. Só
mudam as alterações de código e o tratamento das execuções em andamento.

## O que muda {#what-changes}

| Aspecto | Antes: v1 ou 2.0 integrado | Depois: modo de serviço |
| --- | --- | --- |
| Responsável pelo runtime | A aplicação Laravel executa o mecanismo, o histórico, os temporizadores e o replay. | Sua equipe opera um Server auto-hospedado. O Laravel executa clientes e workers, não o runtime. |
| Pacote Composer | `durable-workflow/workflow` | `durable-workflow/sdk`. Ele não depende de `durable-workflow/workflow`. |
| Processos | Processos web e CLI, mais workers de fila Laravel ou Horizon. | Processos web e CLI, mais `php artisan durable-workflow:worker` e o Server. |
| Estado e filas | Registros de workflow no banco de dados da aplicação; jobs de workflow, atividade e temporizador nas filas Laravel. | Histórico e estado das tarefas na persistência do Server. `DURABLE_WORKFLOW_TASK_QUEUE` nomeia uma fila de tarefas do Server, não uma conexão de fila Laravel. Seu banco de dados não precisa de tabelas de workflow. |
| Identidade de workflow e atividade | Nomes de classe PHP (v1) ou aliases em `workflows.v2.types` (2.0 integrado). | Chaves de tipo em string, como `#[Workflow('orders.fulfill')]`, que workers em qualquer linguagem podem atender. |
| Interface de operação | O pacote Composer do Waterline dentro da aplicação. | [Waterline integrado ao Server](/docs/monitoring/#built-in-waterline) a partir da 3.52.1, desativado até que você o ative. |

## Requisitos {#requirements}

A ponte Laravel do SDK PHP 3.51.0 e posteriores exige Laravel 12.77.0 ou
posterior na linha 12.x com PHP 8.2 ou posterior, ou Laravel 13.46.0 ou
posterior na linha 13.x com PHP 8.3 ou posterior. Consulte os
[requisitos do SDK PHP](/docs/polyglot/php/#requirements) e o
[suporte publicado ao Laravel](/docs/compatibility/#laravel-support). Uma
aplicação v1 antiga pode precisar atualizar o framework primeiro. Preserve o
runtime v1 e as execuções abertas durante essa atualização.

## 1. Inicie um Server {#start-a-server}

Para desenvolvimento, inicie o [Server local do guia de primeiros passos](/docs/quickstart/#2-start-the-local-server).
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
| `DURABLE_WORKFLOW_WORKER_TOKEN` | A credencial dos processos `durable-workflow:worker`. |
| `DURABLE_WORKFLOW_AUTH_TOKEN` | Uma única credencial para os dois papéis, quando ela for intencionalmente autorizada para ambos. |

Para o Server local, `DURABLE_WORKFLOW_SERVER_URL=http://localhost:8080` e
`DURABLE_WORKFLOW_AUTH_TOKEN=dev-token` bastam. Uma aplicação cujo
`config/durable-workflow.php` foi publicado por uma release anterior do SDK
continua lendo os nomes com que foi publicado; publique-o novamente.

## 3. Porte o código de workflows e atividades {#port-the-code}

Escreva as classes do modo de serviço ao lado das antigas, por exemplo em um
novo namespace `App\Durable`. Mantenha as classes antigas até que toda execução
iniciada no runtime antigo termine, porque essas execuções ainda as reproduzem
no replay.

| Antes | Depois: SDK PHP |
| --- | --- |
| Uma classe de workflow estende `Workflow\Workflow` (v1) ou `Workflow\V2\Workflow` (2.0 integrado). | Uma classe simples com um método `#[Workflow('type.key')]` que recebe um `WorkflowContext`. |
| `yield activity(ReserveInventoryActivity::class, $id)` (v1) ou `activity(...)` (2.0 integrado). | `$context->activity('orders.reserve', [$id])`, endereçada pela chave de tipo. |
| Uma atividade estende `Activity`, com `execute()` (v1) ou `handle()` (2.0 integrado). | Uma classe simples com um método `#[Activity('type.key')]` que recebe um `ActivityContext`. O Laravel a constrói, então as dependências usam o construtor. |
| `WorkflowStub::make(...)->start(...)` | Injete `LaravelWorkflowClientInterface` e chame `start()`. |
| `$connection`, `$queue` ou `WorkflowOptions` selecionam uma fila Laravel. | A configuração `task_queue` ou `DURABLE_WORKFLOW_TASK_QUEUE` seleciona uma fila de tarefas do Server. |
| Strings `'30 minutes'` em `timer()` e `await()`. | As mesmas strings, além de `DateInterval` e `CarbonInterval`, a partir do SDK PHP 3.9.0. Reescreva strings ISO 8601 como `new DateInterval(...)`. Consulte [durações](/docs/polyglot/php/#durations). |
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
compará-lo com a versão em modo de serviço.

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

O workflow e a atividade do modo de serviço usam chaves de tipo em string. O
Laravel constrói as duas classes, então suas dependências usam construtores
comuns. Mantenha tudo o que um workflow lê durante o replay determinístico e
baseado em configuração; banco de dados, rede, relógio e outros efeitos
colaterais pertencem às atividades:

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

## 4. Execute workers em modo de serviço {#run-workers}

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
  php artisan durable-workflow:worker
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

## 5. Drene, faça a transição e reverta {#drain-cut-over-roll-back}

Alterar um requisito do Composer não move um workflow em andamento, seu
histórico, um temporizador atrasado, uma nova tentativa de atividade ou um job
de fila pronto ou reservado. Trate o runtime antigo e o Server como sistemas
duráveis separados durante toda a transição.

### 1. Estabeleça o ponto consistente de recuperação {#1-establish-the-recovery-cut}

Antes de alterar o tráfego:

- Faça um inventário da conexão de banco de dados v1 ou integrada, de todas as
  filas de workflow e atividade configuradas, da conta/região/prefixo do backend
  de fila, dos locks de cache e da referência no gerenciador de segredos à
  `APP_KEY` original.
- Bloqueie novos inícios e a entrada de mensagens pelo tempo necessário para
  deixar a origem quiescente. Pare todos os workers após a conclusão do job
  atual; `queue:restart` sozinho não deixa o sistema quiescente quando um
  supervisor substitui imediatamente o processo.
- Deixe todas as execuções de origem terminarem ou capture um ponto de
  recuperação consistente para a aplicação contendo SQL e todos os jobs de fila
  prontos, atrasados e reservados. Um backup somente do banco de dados não
  recria temporizadores, novas tentativas ou atividades mantidos em filas.
- Registre qual runtime é responsável por cada ID de workflow não terminal.
  Sinais, consultas, atualizações, cancelamento, término, reparo e leituras de
  resultado devem continuar seguindo esse registro de responsabilidade.

### 2. Aplique a regra do seu ponto de partida {#2-apply-the-rule-for-your-starting-point}

#### A partir do Workflow v1 {#from-v1}

- **Execuções em andamento** terminam na v1. Mantenha o pacote v1, suas
  tabelas, os consumidores e o estado das filas Laravel e a `APP_KEY` original
  até que toda execução v1 seja terminal. O Server não consegue importar o
  histórico v1, e workers que não sejam PHP não conseguem reproduzi-lo no
  replay.
- **Novas execuções** são iniciadas pelo cliente do SDK PHP depois que um teste
  canário passar.
- **Reverta** apontando os novos inícios de volta para o iniciador v1: o runtime
  v1 continua intacto. As execuções que já começaram no Server permanecem lá;
  deixe que seus workers as concluam ou cancele-as. Não restaure SQL sobre um
  estado de filas mais novo.

#### A partir do 2.0 integrado {#from-embedded-v2}

- **Execuções em andamento** terminam no lugar, no runtime integrado, ou passam
  para o Server pela exportação, simulação e importação atômica suportadas de
  uma execução elegível e quiescente. Siga
  [importação de execuções integradas elegíveis](/docs/polyglot/embedded-to-server/#phase-e-import-eligible-embedded-v2-runs).
  A importação rejeita histórico com dados ocultados, tarefas com lease,
  tentativas de atividade em andamento e outros snapshots inseguros. Uma
  exportação de histórico por si só é dado de auditoria; apenas a importação
  validada cria estado sob responsabilidade do Server.
- **Novas execuções** são iniciadas pelo cliente do SDK PHP depois que as
  verificações de descoberta do Server, namespace, registro de workers e fila
  de tarefas passarem.
- **Reverta** apontando os novos inícios de volta para o iniciador integrado.
  Uma importação com falha não grava uma execução parcial. Após a confirmação
  de uma importação, o Server é responsável pela execução; não retome a cópia
  integrada.

### 3. Comprove o modo de serviço antes de mudar o tráfego {#3-prove-service-mode-before-switching-traffic}

1. Configure um namespace, uma fila de tarefas e um conjunto estável de tipos
   de workflow/atividade.
2. Inicie o Server e seus workers do SDK ao lado do runtime antigo.
3. Verifique a descoberta do Server, as credenciais por papel, o registro dos
   workers, as chaves de tipo anunciadas, a visibilidade da fila de tarefas e
   os diagnósticos do Laravel.
4. Envie um pedido de sombra/canário com identificação única e aguarde um
   resultado terminal na interface de operação do destino.
5. Mude os novos inícios uma família de workflows por vez. Impeça que a mesma
   chave de negócio seja iniciada nos dois runtimes.
6. Mantenha os workers de origem, o estado das filas, as credenciais,
   logs/eventos e a interface de operação antiga até que toda execução da
   origem seja terminal ou tenha concluído uma importação suportada para o
   Server auto-hospedado.

### 4. Desative o runtime antigo {#4-retire-the-old-runtime}

Quando toda execução sob responsabilidade do runtime antigo for terminal ou
tiver sido importada, pare seus workers de fila e, em seguida, remova
`durable-workflow/workflow`, as classes antigas de workflow e atividade e o
pacote Composer do Waterline. Mantenha um backup das tabelas antigas de
workflow pelo tempo que sua política de auditoria exigir antes de removê-las.
Retirar um pacote, fila, tabela, segredo ou implantação do Waterline é a última
etapa, nunca o mecanismo de transição.

## Workers em outras linguagens {#other-languages}

Depois que uma família de workflows executar no Server, workers em Go, Python,
Rust ou TypeScript podem atender ao mesmo namespace, à mesma fila de tarefas e às mesmas
chaves de tipo que seus workers Laravel. Mantenha entradas e saídas de
atividade independentes de linguagem: arrays, objetos, strings, números,
booleanos e nulos. Aplicações Laravel para Go e Laravel para Rust têm
integrações próprias: consulte a [integração Laravel para Go](/docs/polyglot/go/#laravel-go)
e [Vindo dos workflows Laravel (Rust)](/docs/polyglot/rust-coming-from-laravel-workflows/).

## Guias relacionados {#related-guides}

- [SDK PHP](/docs/polyglot/php/) e seus [handlers da ponte Laravel](/docs/polyglot/php/#laravel-bridge-handlers)
- [Server auto-hospedado](/docs/polyglot/server/)
- [Variáveis de ambiente dos SDKs](/docs/polyglot/sdk-environment/)
- [Migração do modo embarcado para Server](/docs/polyglot/embedded-to-server/):
  o runbook do lado do Server, incluindo a importação de execuções integradas
  elegíveis
- [Mover cargas entre runtimes em modo de serviço](/docs/polyglot/runtime-migration/)
- [Documentação do Workflow v1](https://github.com/durable-workflow/workflow/tree/1.x), para o código que
  você está migrando
