---
sidebar_position: 6
title: Opções de atividade entre SDKs
description: Relacione as opções de fila, novas tentativas e timeouts de atividades entre os SDKs de Go, PHP, Python, Rust e TypeScript, com as unidades e o campo do Server que cada uma define.
tags:
  - Go
  - PHP
  - Python
  - Rust
  - TypeScript
  - activities
keywords:
  - opções de atividade
  - política de novas tentativas
  - backoff_seconds
  - backoff_intervals
  - start_to_close_timeout
---

# Opções de atividade entre SDKs {#activity-options-across-sdks}

Um workflow escrito em uma linguagem pode chamar uma atividade executada por um worker em
outra linguagem. Os SDKs de Go, PHP, Python, Rust e TypeScript dão nomes diferentes a algumas opções de
atividade e usam unidades diferentes, mas cada opção define o mesmo campo do comando
`schedule_activity`. O Server aplica esse campo da mesma forma, seja qual for o SDK que o
enviou.

## A mesma chamada de atividade em cada SDK {#the-same-call}

Cada chamada abaixo executa `payments.capture` na fila `payments`. Ela permite cinco
tentativas com esperas de 1, 2, 4 e 8 segundos entre as novas tentativas, nunca tenta de novo
uma falha `CardDeclined` e limita uma tentativa a 30 segundos e a atividade inteira a 10
minutos.

```go
receipt, err := workflow.CallActivityWithOptions(ctx, CapturePayment, CaptureInput{OrderID: orderID},
	workflow.ActivityOptions{
		TaskQueue:              "payments",
		StartToCloseTimeout:    30 * time.Second,
		ScheduleToCloseTimeout: 10 * time.Minute,
		RetryPolicy: &workflow.ActivityRetryPolicy{
			MaxAttempts:            5,
			Backoff:                []time.Duration{1 * time.Second, 2 * time.Second, 4 * time.Second, 8 * time.Second},
			NonRetryableErrorTypes: []string{"CardDeclined"},
		},
	})
```

Em Go, `CapturePayment` é a referência tipada
`dw.Activity[CaptureInput, string]("payments.capture")`.

```php
$receipt = $context->activity('payments.capture', [$orderId], [
    'queue' => 'payments',
    'start_to_close_timeout' => 30,
    'schedule_to_close_timeout' => '10 minutes',
    'retry_policy' => [
        'max_attempts' => 5,
        'backoff_seconds' => [1, 2, 4, 8],
        'non_retryable_error_types' => ['CardDeclined'],
    ],
]);
```

```python
from durable_workflow import ActivityRetryPolicy

receipt = yield ctx.schedule_activity(
    "payments.capture",
    [order_id],
    queue="payments",
    start_to_close_timeout=30,
    schedule_to_close_timeout=600,
    retry_policy=ActivityRetryPolicy(
        max_attempts=5,
        backoff_seconds=[1, 2, 4, 8],
        non_retryable_error_types=["CardDeclined"],
    ),
)
```

```rust
use std::time::Duration;

use durable_workflow::{ActivityOptions, ActivityRetryPolicy};

let receipt: String = ctx
    .activity_typed_with_options(
        "payments.capture",
        ActivityOptions::new()
            .task_queue("payments")
            .start_to_close_timeout(Duration::from_secs(30))
            .schedule_to_close_timeout(Duration::from_secs(10 * 60))
            .retry_policy(
                ActivityRetryPolicy::new(5)
                    .backoff_intervals([1, 2, 4, 8].map(Duration::from_secs))
                    .non_retryable_error_type("CardDeclined"),
            ),
        order_id,
    )
    .await?;
```

```ts
import { defineActivity, defineWorkflow, withActivityOptions } from '@durable-workflow/sdk/workflow';

const capturePayment = defineActivity<[orderId: string], string>('payments.capture');

export const checkout = defineWorkflow('orders.checkout', async (ctx, orderId: string) => {
  const receipt = await ctx.activity(
    withActivityOptions(capturePayment, {
      taskQueue: 'payments',
      startToCloseTimeout: 30,
      scheduleToCloseTimeout: 600,
      retryPolicy: { maxAttempts: 5, backoffSeconds: [1, 2, 4, 8], nonRetryableErrorTypes: ['CardDeclined'] },
    }),
    orderId,
  );
  return receipt;
});
```

## Correspondência das opções {#option-mapping}

Em Go, as opções são campos de `workflow.ActivityOptions`, com os campos de nova tentativa em
`workflow.ActivityRetryPolicy`, passados para `workflow.CallActivityWithOptions` ou
`workflow.PrepareActivityWithOptions`. Em PHP, as opções são chaves do array de opções passado para `$context->activity()`. Em Python,
são argumentos nomeados de `ctx.schedule_activity()`, e os campos de nova tentativa ficam em
`ActivityRetryPolicy`. Em Rust, são métodos de `ActivityOptions` e `ActivityRetryPolicy`
passados para `ctx.activity_with_options` ou `ctx.activity_typed_with_options`. Em TypeScript, são campos de
`ActivityOptions`, com os campos de nova tentativa em `retryPolicy`, definidos na referência com
`defineActivity(name, options)` ou para uma chamada com `withActivityOptions(reference, options)`.
Cada opção define o
[campo de `schedule_activity`](./worker-protocol.md#command-types) da última coluna.

| Opção | Go | PHP | Python | Rust | TypeScript | Campo do Server |
| --- | --- | --- | --- | --- | --- | --- |
| Fila de tarefas | `TaskQueue: "payments"` | `'queue' => 'payments'` | `queue="payments"` | `.task_queue("payments")` | `taskQueue: 'payments'` | `queue` |
| Tentativas, incluindo a primeira | `RetryPolicy: &workflow.ActivityRetryPolicy{MaxAttempts: 5}` | `'retry_policy' => ['max_attempts' => 5]` | `ActivityRetryPolicy(max_attempts=5)` | `ActivityRetryPolicy::new(5)` | `retryPolicy: { maxAttempts: 5 }` | `retry_policy.max_attempts` |
| Esperas entre novas tentativas | `Backoff: []time.Duration{..}` em `RetryPolicy`, segundos inteiros | `'backoff_seconds' => [1, 2, 4]` em `retry_policy`, segundos inteiros | `backoff_seconds=[1, 2, 4]`, segundos inteiros, ou `ActivityRetryPolicy.exponential(..)` | `.backoff_intervals([..])` com valores `Duration`, ou `.exponential_backoff(initial, coefficient, maximum)` | `backoffSeconds: [1, 2, 4]` em `retryPolicy`, segundos inteiros | `retry_policy.backoff_seconds` |
| Tipos de falha que não são tentados de novo | `NonRetryableErrorTypes: []string{..}` em `RetryPolicy` | `'non_retryable_error_types' => [..]` em `retry_policy` | `non_retryable_error_types=[..]` | `.non_retryable_error_types([..])` ou `.non_retryable_error_type(..)` | `nonRetryableErrorTypes: [..]` em `retryPolicy` | `retry_policy.non_retryable_error_types` |
| Uma tentativa, do início ao fim | `StartToCloseTimeout: 30 * time.Second` | `'start_to_close_timeout' => 30` | `start_to_close_timeout=30` | `.start_to_close_timeout(Duration)` | `startToCloseTimeout: 30` | `start_to_close_timeout` |
| Espera na fila antes de uma tentativa começar | `ScheduleToStartTimeout: time.Minute` | `'schedule_to_start_timeout' => 60` | `schedule_to_start_timeout=60` | `.schedule_to_start_timeout(Duration)` | `scheduleToStartTimeout: 60` | `schedule_to_start_timeout` |
| A atividade inteira, em todas as tentativas | `ScheduleToCloseTimeout: 10 * time.Minute` | `'schedule_to_close_timeout' => 600` | `schedule_to_close_timeout=600` | `.schedule_to_close_timeout(Duration)` | `scheduleToCloseTimeout: 600` | `schedule_to_close_timeout` |
| Intervalo máximo entre heartbeats | `HeartbeatTimeout: 15 * time.Second` | `'heartbeat_timeout' => 15` | `heartbeat_timeout=15` | `.heartbeat_timeout(Duration)` | `heartbeatTimeout: 15` | `heartbeat_timeout` |

A opção de fila se chama `TaskQueue` em Go, `queue` em PHP e Python, `task_queue` em Rust e
`taskQueue` em TypeScript. As cinco definem o mesmo campo `queue`. Um `TaskQueue` vazio em Go usa a fila do workflow.

## Tentativas padrão {#default-attempts}

**Sem uma política de novas tentativas, uma atividade tem uma única tentativa.** Os cinco SDKs não
enviam nenhuma política quando você não define uma, e o Server então permite uma tentativa.

Uma tentativa iniciada é consumida quando a atividade falha, atinge o timeout ou perde seu worker. A
atividade só roda de novo se ainda restarem tentativas. Quando não resta nenhuma, ela falha, e a
execução também falha, a menos que o workflow trate a falha.

Defina uma política de novas tentativas em toda atividade que seja segura para repetir. Para uma que
não seja, mantenha o limite em 1 e trate a falha no workflow.

Uma política que omite o número de tentativas também permite uma só, exceto em Python, em que
`ActivityRetryPolicy()` permite três.

As [atividades locais](../features/local-activities.md#worker-loss-and-replay) têm o mesmo padrão, mas
a perda de um worker pode fazê-las rodar de novo, diga o que disser a política.

## Prazo padrão para atividades remotas {#default-remote-activity-deadline}

A partir do Native Server 3.35.0, atividades remotas recém-agendadas recebem um prazo de uma hora do início à conclusão quando não definem prazos de início à conclusão, de agendamento à conclusão ou de heartbeat. Um prazo de agendamento ao início limita a espera na fila e mantém esse padrão em vigor. A regra também se aplica a atividades remotas independentes.

Defina `default_activity_start_to_close_timeout_seconds` como um inteiro positivo ao criar ou atualizar um namespace. Use `null` para restaurar o valor de 3.600 segundos. O servidor registra o prazo efetivo no agendamento e o usa em cada tentativa, inclusive nas novas tentativas. Atividades já agendadas mantêm a política registrada.

## Unidades {#units}

O Server registra cada timeout e cada espera entre novas tentativas em segundos inteiros.

- Em **Go**, os timeouts e as entradas de `Backoff` são valores `time.Duration` que precisam ser
  segundos inteiros; o SDK recusa um valor fracionário em vez de arredondá-lo. Um timeout zero
  deixa esse prazo a cargo do Server. Um `MaxAttempts` zero em uma `RetryPolicy` significa uma
  tentativa.
- Em **PHP**, os timeouts aceitam segundos como inteiro ou float, uma string como
  `'10 minutes'`, ou um `DateInterval` ou `CarbonInterval`. Formas de duração diferentes de
  segundos exigem o PHP SDK 3.9.0 ou posterior. Cada valor é arredondado para cima em segundos
  inteiros, e o timeout de uma atividade precisa ter pelo menos um segundo. `backoff_seconds`
  lista segundos inteiros.
- Em **Python**, os timeouts são segundos inteiros e precisam ter pelo menos um segundo.
  `backoff_seconds` lista segundos inteiros. `ActivityRetryPolicy.exponential(..)` e os campos
  `initial_interval_seconds` e `maximum_interval_seconds` aceitam frações de segundo, e cada
  espera gerada é arredondada para cima em segundos inteiros.
- Em **Rust**, os timeouts e as esperas são valores `std::time::Duration`. Cada um é
  arredondado para cima em segundos inteiros, então `Duration::from_millis(100)` vira um
  segundo. Um timeout precisa ser maior que zero.
- Em **TypeScript**, os timeouts e as entradas de `backoffSeconds` são segundos inteiros. Um
  timeout precisa ser um inteiro positivo e uma espera um inteiro não negativo; o SDK recusa
  qualquer outro valor com um `TypeError` em vez de arredondá-lo.

`max_attempts` conta todas as tentativas, incluindo a primeira. Quando há mais novas
tentativas do que esperas, a última espera se repete: cinco tentativas com `backoff_seconds`
`[1, 2]` esperam 1, 2, 2 e 2 segundos. O Server registra a política quando agenda a atividade,
e as novas tentativas mantêm essa política registrada mesmo que o código do workflow mude
depois.

## Classificar uma falha em diferentes SDKs {#portable-activity-failures}

Um período contábil encerrado é uma falha de negócio. Informe o mesmo tipo e a mesma mensagem em cada manipulador de atividades no modo de serviço. Estes exemplos instruem o worker a interromper as novas tentativas.

**Go**

```go
return "", &dw.ApplicationError{
	Type:         "ledger.period_closed",
	Message:      "The ledger period is closed.",
	NonRetryable: true,
}
```

**PHP**

```php
use DurableWorkflow\Exception\ActivityFailure;

throw ActivityFailure::nonRetryable('ledger.period_closed', 'The ledger period is closed.');
```

**Python**

```python
from durable_workflow import ActivityFailure

raise ActivityFailure("ledger.period_closed", "The ledger period is closed.", non_retryable=True)
```

**Rust**

```rust
use durable_workflow::ActivityError;

return Err(ActivityError::new("ledger.period_closed", "The ledger period is closed.")
    .non_retryable(true)
    .into());
```

**TypeScript**

```ts
import { ApplicationFailure } from '@durable-workflow/sdk';

throw ApplicationFailure.nonRetryable('The ledger period is closed.', 'ledger.period_closed');
```

Uma atividade pode informar o mesmo tipo sem ativar o indicador de bloqueio. Para interromper as tentativas no workflow, inclua `ledger.period_closed` em `non_retryable_error_types`. A comparação usa o tipo completo e diferencia maiúsculas de minúsculas em atividades remotas e locais. Consulte `exception_type` e `non_retryable` no evento terminal `ActivityFailed` do histórico.

Os testes com os SDKs instalados confirmaram o tipo informado e uma única tentativa. [PHP e Rust](https://github.com/durable-workflow/.github/issues/530#issuecomment-7358919036) · [Python](https://github.com/durable-workflow/.github/issues/530#issuecomment-7357036617)

## Páginas relacionadas {#related-pages}

- [Atividades no SDK de Go](./go.md#activities)
- [Durações no SDK de PHP](./php.md#durations)
- [SDK de Python](./python.md)
- [Esperas entre novas tentativas de atividades no SDK de Rust](./rust.md#activity-retry-backoff)
- [Atividades no SDK TypeScript](./typescript.md#activities)
- [Tipos de comando do protocolo de workers](./worker-protocol.md#command-types)
- [Registrar os handlers da integração Laravel](./php.md#laravel-bridge-handlers), para que o
  worker PHP atenda as atividades que outras linguagens chamam
