---
sidebar_position: 2
---

# Opções {#options}

:::caution Biblioteca integrada ao Laravel

Esta página documenta a biblioteca integrada ao Laravel (`durable-workflow/workflow`), que está congelada: recebe correções de segurança, mas nenhum recurso novo. Projetos novos usam o modo de serviço; consulte [Migre uma aplicação Laravel para o modo de serviço](/docs/laravel-adoption/).

:::

Há várias opções disponíveis ao definir seus workflows e atividades. Elas incluem o número de tentativas permitidas para um workflow ou atividade antes da falha, a conexão e a fila, e o número máximo de segundos de execução.

```php
use Workflow\V2\Activity;

class MyActivity extends Activity
{
    public ?string $connection = 'default';
    public ?string $queue = 'default';

    public int $tries = 3;

    public function backoff(): array
    {
        return [1, 2, 5, 10, 15, 30, 60, 120];
    }
}
```

As propriedades `$connection` e `$queue` de `Workflow\V2\Workflow` e `Workflow\V2\Activity` são declaradas como `public ?string` e têm `null` como padrão. As substituições em subclasses devem manter o tipo anulável para que as regras invariantes de tipagem de propriedades públicas do PHP aceitem a redeclaração. Use `null` quando quiser herdar a conexão ou fila padrão da aplicação em vez de fixar um valor no código.

Os limites de tempo de atividades não são configurados por uma propriedade da classe. Use [`ActivityOptions`](#activityoptions) por chamada (por exemplo, `startToCloseTimeout`) ou o snapshot da política de novas tentativas da atividade capturado no agendamento. Consulte também [Política de reparo de tarefas](/docs/polyglot/server-config-reference#workflow-package-controls) para as configurações de tempo do laço do worker.

## StartOptions {#startoptions}

`Workflow\V2\StartOptions` contém as configurações de visibilidade, deduplicação e limite de tempo de execução no início do workflow. Ela não seleciona uma fila. O roteamento por fila é determinado pelas propriedades `$connection` e `$queue` das classes de workflow e atividade, junto com `ActivityOptions` por chamada.

```php
use Workflow\V2\StartOptions;
use Workflow\V2\WorkflowStub;
use Workflow\V2\Enums\DuplicateStartPolicy;

$workflow = WorkflowStub::make(MyWorkflow::class);

$workflow->start(
    'arg1',
    new StartOptions(
        duplicateStartPolicy: DuplicateStartPolicy::ReturnExistingActive,
        businessKey: 'order-12345',
        labels: ['tenant' => 'acme'],
        executionTimeoutSeconds: 3600,
    ),
);
```

As opções de `StartOptions` são consumidas pelo mecanismo de workflow e não são passadas como argumentos ao método `handle()` do workflow. Elas são persistidas com o workflow e usadas nos despachos posteriores de workflows e atividades (incluindo o comportamento de replay e continuação como nova execução).

### Prioridade e distribuição justa de uma execução {#run-priority-and-fairness}

No modo integrado do Workflow 2.15.14 ou mais recente, defina a prioridade de despacho e uma classe de trabalho ao iniciar a execução:

```php
$options = StartOptions::rejectDuplicate()
    ->withPriority(1)
    ->withFairness('tenant:acme', 3);

$workflow = WorkflowStub::make(MyWorkflow::class, 'order-12345');
$workflow->start($orderId, $options);
```

Quando há disputa, os menores números de prioridade são selecionados primeiro. A faixa normal para aplicações é 1–9, com padrão 5; 0 é reservado para tarefas urgentes do plano de controle. Dentro de um nível de prioridade, a chave de distribuição justa identifica uma classe de trabalho, como um locatário. Seu peso define a parcela relativa de despacho (1–1000, padrão 1). Execuções sem chave compartilham uma classe.

A execução registra esses valores. Sua primeira tarefa de workflow, as tarefas de retomada após timers e sinais e as tarefas de activity os herdam. Execuções de continue-as-new e novas tentativas mantêm as configurações registradas da execução anterior. Valores explícitos de prioridade ou distribuição justa em `ActivityOptions` substituem os herdados para essa activity. Quando `signalWithStart()` cria uma nova execução, ela registra os mesmos valores de agendamento de `StartOptions`.

## ActivityOptions {#activityoptions}

`Workflow\V2\Support\ActivityOptions` permite substituir roteamento, novas tentativas e limites de tempo por chamada ao invocar uma atividade, sem exigir alterações na própria classe da atividade:

```php
use function Workflow\V2\activity;
use Workflow\V2\Support\ActivityOptions;

$result = activity(
    ChargeCard::class,
    new ActivityOptions(
        connection: 'redis',
        queue: 'critical',
        maxAttempts: 5,
        startToCloseTimeout: 30,
    ),
    $orderId,
);
```

As substituições de roteamento em `ActivityOptions` se aplicam ao agendar uma nova execução de atividade. Elas não movem uma atividade já registrada no histórico. Consulte as [filas de atividade registradas](../polyglot/task-matching-dispatch.md#recorded-activity-queues) antes de mudar os pools de workers.

Os campos de nova tentativa e tempo limite substituem a classe da atividade apenas nesta chamada:

- `maxAttempts`: total de tentativas, contando a primeira. Deve ser pelo menos 1. Uma nova atividade agendada com 0 ou menos faz a execução falhar. Omita-o para usar o `$tries` da classe, em que `0` tenta indefinidamente.
- `backoff`: segundos de espera antes de cada nova tentativa, como lista ou valor único. Substitui o `backoff()` da classe. Quando a lista termina, sua última entrada é repetida. Uma lista vazia não acrescenta atraso. Veja [Intervalo entre tentativas](#backoff).
- `nonRetryableErrorTypes`: nomes de tipos ou classes de erro que fazem a atividade falhar sem outra tentativa.
- `startToCloseTimeout`: máximo de segundos para uma tentativa.
- `scheduleToStartTimeout`: máximo de segundos que uma atividade pode esperar por um worker antes de começar.
- `scheduleToCloseTimeout`: máximo de segundos do agendamento à conclusão, somando todas as tentativas.
- `heartbeatTimeout`: máximo de segundos entre heartbeats antes de a tentativa ser tratada como sem resposta.

`LocalActivityOptions` aceita os mesmos campos de nova tentativa, além de `startToCloseTimeout`, `scheduleToCloseTimeout` e `heartbeatTimeout`. Não tem campos de roteamento nem `scheduleToStartTimeout`.

## Conexão {#connection}

A configuração `$connection` especifica para qual conexão de fila o workflow ou a atividade deve ser enviado. Por padrão, o valor de `$connection` não é definido e a conexão padrão é usada. Você pode substituir esse comportamento definindo a propriedade `$connection` na classe do workflow ou da atividade.

## Fila {#queue}

A configuração `$queue` especifica a qual fila o workflow ou a atividade deve ser adicionado. Por padrão, o valor de `$queue` não é definido e a fila padrão da conexão especificada é usada. Você pode substituir esse comportamento definindo a propriedade `$queue` na classe do workflow ou da atividade.

Uma atividade armazena a conexão e a fila resolvidas ao ser agendada. Suas novas tentativas e tarefas reparadas reutilizam esse roteamento registrado, mesmo após mudanças nos padrões da classe ou nas opções por chamada. Execuções de workflow existentes também mantêm sua fila de workflow registrada. Mantenha workers compatíveis nas filas antigas enquanto essas dependências existirem. Siga o [procedimento de transição de filas](../polyglot/task-matching-dispatch.md#recorded-activity-queues).

## Novas tentativas {#retries}

A configuração `$tries` controla o número total de tentativas de uma atividade antes que ela seja considerada com falha. Por padrão, `$tries` é `1` (uma única tentativa, sem novas tentativas automáticas). Defina `$tries` com um valor maior que `1` para permitir novas tentativas, ou com `0` para tentar indefinidamente. Você pode substituir esse valor por chamada por meio de `ActivityOptions::$maxAttempts`. `maxAttempts` conta a primeira tentativa e deve ser pelo menos 1.

## Limite de tempo {#timeout}

A classe base `Activity` da v2 não tem uma propriedade de classe `$timeout`. Configure limites de tempo de atividades por chamada por meio de [`ActivityOptions`](#activityoptions), usando `startToCloseTimeout`, `scheduleToStartTimeout`, `scheduleToCloseTimeout` ou `heartbeatTimeout`. O runtime captura um snapshot da política resultante de novas tentativas na execução da atividade quando ela é agendada. Assim, o limite de tempo permanece estável para uma tentativa já agendada mesmo que uma implantação posterior altere a classe ou as opções da atividade. O tempo de despacho no nível do laço do worker é controlado pela [Política de reparo de tarefas](/docs/polyglot/server-config-reference#workflow-package-controls).

## Intervalo entre tentativas {#backoff}

O método `backoff()` retorna os atrasos de nova tentativa em segundos como inteiro ou lista. A lista padrão chega a 120 segundos (2 minutos). Substitua-a implementando `backoff()` na classe da atividade.

Quando há mais novas tentativas que entradas na lista, o último atraso é repetido. Com `maxAttempts: 5` e `backoff: [1, 2]`, os quatro atrasos de nova tentativa são `[1, 2, 2, 2]` segundos. Uma lista vazia, `backoff: []`, solicita novas tentativas imediatas sem backoff, sujeitas aos limites de tentativas e tempo.

Workflows Python enviam essa lista como `backoff_seconds` em uma política de novas tentativas de atividade. No Python SDK 2.18.0 e posteriores, `ActivityRetryPolicy.exponential(...)` a gera com um intervalo máximo padrão de 60 segundos; o construtor `ActivityRetryPolicy(...)` continua sem limite, a menos que `maximum_interval_seconds` seja definido. Veja [novas tentativas de atividades em Python](/docs/polyglot/python#activity-retries-and-timeouts).

A política de novas tentativas é registrada quando a atividade é agendada. Políticas já registradas mantêm seus atrasos quando código posterior muda os padrões da classe ou as opções.

## Namespace {#namespace}

Workflows podem ter seu escopo limitado a um namespace para isolar múltiplos namespaces. O namespace configurado se aplica tanto à API de início do plano de controle quanto a `Workflow\V2\WorkflowStub::make()->start()`. Ele é persistido na nova instância, na execução, nas tarefas duráveis e na projeção de resumo da execução. A consulta de tarefas e os filtros de visibilidade do Waterline podem então restringir os resultados a um único namespace. Use Workflow 2.4.2 ou mais recente para atribuir namespaces de forma consistente pelas duas APIs PHP de início.

Os nomes de namespace devem conter apenas caracteres alfanuméricos minúsculos, pontos, sublinhados e hífens (correspondendo a `[a-z0-9._-]+`, com no máximo 128 caracteres).

Defina o namespace padrão por uma variável de ambiente:

```env
DW_V2_NAMESPACE=production
```

Ou em `config/workflows.php`:

```php
'v2' => [
    'namespace' => env('DW_V2_NAMESPACE'),
    // ...
],
```

Um namespace explícito substitui o padrão configurado. O stub o aceita como terceiro argumento de `make()`:

```php
$workflow = \Workflow\V2\WorkflowStub::make(
    OrderProcessingWorkflow::class,
    'order-12345',
    'staging',
);
$workflow->start();
```

O plano de controle o aceita nas opções de `start()`:

```php
$controlPlane->start('order-processing', 'order-12345', [
    'namespace' => 'staging',
    // ...
]);
```

Quando nenhum namespace está configurado e nenhum é passado explicitamente, novas instâncias mantêm um namespace `null`. Um observador com escopo de namespace não inclui essas execuções. Alterar a configuração não reatribui instâncias existentes. Tentar iniciar uma instância existente por outro namespace é rejeitado.

### Quais namespaces um app executa {#namespace-allowlist}

A partir do Workflow 2.27, um app embutido repara e executa trabalho apenas nos namespaces que atende. Isso inclui o watchdog, o reparo de tarefas, os prazos de execuções e atividades, `workflow:v2:schedule-tick` e os jobs enfileirados de workflows, atividades, timers e chamadas de serviço. Um job enfileirado de outro namespace é ignorado antes de ter qualquer efeito, e um aviso é registrado.

```env
DW_V2_NAMESPACE=production
DW_V2_NAMESPACES=production,billing
```

- Quando `DW_V2_NAMESPACES` não está definido, o app atende exatamente `DW_V2_NAMESPACE`, então um app com um único namespace não precisa mudar nada.
- Quando está definido, o app atende exatamente os namespaces listados, então inclua também o próprio `DW_V2_NAMESPACE`. `default` designa o namespace sem escopo. Um valor vazio não atende nenhum, e `*` é recusado.
- Um processo que repara ou executa o tick de todos os namespaces do banco, como um servidor independente, define `DW_V2_ALL_NAMESPACES=true` em vez disso.

Liste todos os namespaces em que o app inicia, agenda ou sinaliza workflows. Caso contrário, suas tarefas e agendamentos esperam por um app que os atenda. A lista de permissões impede que um app execute o trabalho de outro com o código ou as credenciais errados. Ela não é isolamento de inquilinos: apps que compartilham um banco ainda podem ler as linhas uns dos outros. O trabalho recusado é contado em `namespace_scope_refusals`; veja [Monitoramento](../monitoring.md#stuck-run-metrics).

### Escopo de namespace no Waterline {#waterline-namespace-scoping}

Quando o Waterline é implantado com um banco de dados compartilhado por múltiplos namespaces, defina `WATERLINE_NAMESPACE` para restringir todas as listagens a um namespace:

```env
WATERLINE_NAMESPACE=production
```

Isso insere um filtro de namespace em toda consulta de visibilidade para que o Waterline mostre apenas workflows do namespace configurado. Quando definido, o Waterline também limita todas as operações de comando (cancelamento, sinal, término, atualização, reparo, arquivamento e consultas) ao namespace configurado. Um comando direcionado a uma instância ou execução de outro namespace retorna 404 em vez de ser executado.

### Escopo de namespace nos comandos {#command-namespace-scoping}

`WorkflowStub::load()`, `loadSelection()` e `loadRun()` aceitam um parâmetro opcional `namespace`:

```php
use Workflow\V2\WorkflowStub;

// Load only if the instance belongs to the given namespace
$stub = WorkflowStub::load('order-12345', namespace: 'production');

// Load a specific run, scoped to namespace
$stub = WorkflowStub::loadRun($runId, namespace: 'production');

// Load a specific selection, scoped to namespace
$stub = WorkflowStub::loadSelection('order-12345', $runId, namespace: 'production');
```

Quando `namespace` é `null` (o padrão), o carregamento não tem escopo e abrange todos os namespaces, preservando a compatibilidade com versões anteriores. Quando um namespace é fornecido, a consulta filtra pelo namespace no banco de dados e lança `ModelNotFoundException` se o workflow não existir nesse namespace.

Os métodos de comando do plano de controle (`signal`, `cancel`, `terminate`, `update`, `repair`, `archive`) também aceitam `namespace` no array de opções:

```php
$controlPlane->cancel('order-12345', [
    'namespace' => 'production',
]);
```

### Filtragem de namespace na ponte de tarefas {#task-bridge-namespace-filtering}

As pontes de tarefas de workflow e de atividade aceitam um parâmetro opcional `namespace` em `poll()`:

```php
$tasks = $bridge->poll('redis', 'default', limit: 10, namespace: 'production');
```

Quando omitido, `poll()` retorna tarefas de todos os namespaces (compatível com instalações anteriores à introdução de namespaces).

## Aliases de tipos duráveis {#durable-type-aliases}

As chaves de tipos duráveis de workflows e atividades são armazenadas quando você as registra em `workflows.v2.types`. Payloads de falha podem usar o mesmo padrão para classes de exceção:

```php
'v2' => [
    'types' => [
        'workflows' => [
            'billing.invoice-sync' => App\Workflows\InvoiceSyncWorkflow::class,
        ],
        'activities' => [
            'payments.capture' => App\Activities\CapturePaymentActivity::class,
        ],
        'exceptions' => [
            'billing.invoice-declined' => App\Exceptions\InvoiceDeclined::class,
        ],
        'exception_class_aliases' => [
            App\Exceptions\LegacyInvoiceDeclined::class => App\Exceptions\InvoiceDeclined::class,
        ],
    ],
],
```

Quando uma falha de atividade, atualização, workflow filho ou workflow é registrada com um alias de exceção, o mecanismo armazena esse alias no histórico tipado como `exception_type` e no payload de falha como `type`. O replay resolve o alias antes de recorrer à classe PHP registrada. Assim, uma mudança posterior de localização da classe pode manter estável a semântica de `catch` do workflow, desde que o alias continue apontando para a classe atual da exceção lançável.

Para falhas importadas da v1 que foram registradas antes de existir um alias de exceção, `workflows.v2.types.exception_class_aliases` pode mapear o nome de classe totalmente qualificado (FQCN) da exceção legada registrada para a classe lançável atual. Os aliases de tipos duráveis em `exceptions` continuam tendo precedência. O mapa de aliases de classe serve apenas como ponte de refatoração para payloads já registrados sem um `type` durável. Novos workflows devem usar aliases de tipos duráveis de exceção para que o histórico não dependa dos nomes das classes PHP.

A v2 final grava aliases duráveis de exceção quando a falha é registrada. Portanto, configure aliases estáveis antes de registrar falhas cujas classes lançáveis possam mudar de localização depois.

Se uma falha durante o replay não puder ser resolvida pelo mapa durável `exceptions`, pelo mapa de aliases de classe ou pela classe registrada, o mecanismo não recorre a uma exceção genérica de runtime dentro do código do workflow. O replay de consulta lança `UnresolvedWorkflowFailureException`, o Waterline marca a falha com `exception_replay_blocked = true`, e uma tarefa de worker que encontre a mesma lacuna fica com falha enquanto a execução permanece aberta. Corrija o mapeamento e repare a execução em vez de depender de blocos amplos de `catch (RuntimeException)` para tratar falhas históricas renomeadas.

## Espera por bloqueio em workflows da API anterior {#legacy-overlap-release-delay}

Em aplicações que usam `Workflow\Workflow`, defina `overlapReleaseAfter` como um número inteiro de segundos maior ou igual a zero. O padrão é `0`. A configuração se aplica aos jobs de workflow, atividade, sinal e resultado de workflow filho que não conseguem obter o bloqueio. Ela não altera a expiração do bloqueio nem o backoff após exceções de atividade. `Workflow\V2\Workflow` usa reservas de tarefas e não utiliza esse middleware.

```php
use Workflow\WorkflowOptions;
use Workflow\WorkflowStub;

$workflow = WorkflowStub::make(MyLegacyWorkflow::class);
$workflow->start('argument', new WorkflowOptions(overlapReleaseAfter: 5));
```

`WorkflowOptions::set(['overlapReleaseAfter' => 5])` aceita a mesma configuração. O valor é salvo com a execução e herdado pelos filhos e por continue-as-new quando nenhum `WorkflowOptions` explícito é fornecido. Um objeto de opções explícito substitui as opções herdadas e redefine essa espera para zero se ela for omitida.

O Laravel conta as reservas da fila como tentativas, mesmo quando o middleware devolve o job à fila antes da execução. Uma espera positiva reduz as novas tentativas imediatas, mas não garante que um limite baixo de `$tries`, `--tries` ou do contador de tentativas da fila em banco de dados seja suficiente. Escolha a espera e o limite de tentativas conforme a duração esperada da contenção.
