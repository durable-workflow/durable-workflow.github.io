---
sidebar_position: 6
title: Opções de atividade entre SDKs
description: Relacione as opções de fila, novas tentativas e timeouts de atividades entre os SDKs de PHP, Rust e Python, com as unidades e o campo do Server que cada uma define.
tags:
  - PHP
  - Rust
  - Python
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
outra linguagem. Os SDKs de PHP, Rust e Python dão nomes diferentes a algumas opções de
atividade e usam unidades diferentes, mas cada opção define o mesmo campo do comando
`schedule_activity`. O Server aplica esse campo da mesma forma, seja qual for o SDK que o
enviou.

## A mesma chamada de atividade em cada SDK {#the-same-call}

Cada chamada abaixo executa `payments.capture` na fila `payments`. Ela permite cinco
tentativas com esperas de 1, 2, 4 e 8 segundos entre as novas tentativas, nunca tenta de novo
uma falha `CardDeclined` e limita uma tentativa a 30 segundos e a atividade inteira a 10
minutos.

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

## Correspondência das opções {#option-mapping}

Em PHP, as opções são chaves do array de opções passado para `$context->activity()`. Em Rust,
são métodos de `ActivityOptions` e `ActivityRetryPolicy` passados para
`ctx.activity_with_options` ou `ctx.activity_typed_with_options`. Em Python, são argumentos
nomeados de `ctx.schedule_activity()`, e os campos de nova tentativa ficam em
`ActivityRetryPolicy`. Cada opção define o
[campo de `schedule_activity`](./worker-protocol.md#command-types) da última coluna.

| Opção | PHP | Rust | Python | Campo do Server |
| --- | --- | --- | --- | --- |
| Fila de tarefas | `'queue' => 'payments'` | `.task_queue("payments")` | `queue="payments"` | `queue` |
| Tentativas, incluindo a primeira | `'retry_policy' => ['max_attempts' => 5]` | `ActivityRetryPolicy::new(5)` | `ActivityRetryPolicy(max_attempts=5)` | `retry_policy.max_attempts` |
| Esperas entre novas tentativas | `'backoff_seconds' => [1, 2, 4]` em `retry_policy`, segundos inteiros | `.backoff_intervals([..])` com valores `Duration`, ou `.exponential_backoff(initial, coefficient, maximum)` | `backoff_seconds=[1, 2, 4]`, segundos inteiros, ou `ActivityRetryPolicy.exponential(..)` | `retry_policy.backoff_seconds` |
| Tipos de falha que não são tentados de novo | `'non_retryable_error_types' => [..]` em `retry_policy` | `.non_retryable_error_types([..])` ou `.non_retryable_error_type(..)` | `non_retryable_error_types=[..]` | `retry_policy.non_retryable_error_types` |
| Uma tentativa, do início ao fim | `'start_to_close_timeout' => 30` | `.start_to_close_timeout(Duration)` | `start_to_close_timeout=30` | `start_to_close_timeout` |
| Espera na fila antes de uma tentativa começar | `'schedule_to_start_timeout' => 60` | `.schedule_to_start_timeout(Duration)` | `schedule_to_start_timeout=60` | `schedule_to_start_timeout` |
| A atividade inteira, em todas as tentativas | `'schedule_to_close_timeout' => 600` | `.schedule_to_close_timeout(Duration)` | `schedule_to_close_timeout=600` | `schedule_to_close_timeout` |
| Intervalo máximo entre heartbeats | `'heartbeat_timeout' => 15` | `.heartbeat_timeout(Duration)` | `heartbeat_timeout=15` | `heartbeat_timeout` |

A opção de fila se chama `queue` em PHP e Python e `task_queue` em Rust. As três definem o
mesmo campo `queue`.

## Prazo padrão para atividades remotas {#default-remote-activity-deadline}

A partir do Native Server 3.35.0, atividades remotas recém-agendadas recebem um prazo de uma hora do início à conclusão quando não definem prazos de início à conclusão, de agendamento à conclusão ou de heartbeat. Um prazo de agendamento ao início limita a espera na fila e mantém esse padrão em vigor. A regra também se aplica a atividades remotas independentes.

Defina `default_activity_start_to_close_timeout_seconds` como um inteiro positivo ao criar ou atualizar um namespace. Use `null` para restaurar o valor de 3.600 segundos. O servidor registra o prazo efetivo no agendamento e o usa em cada tentativa, inclusive nas novas tentativas. Atividades já agendadas mantêm a política registrada.

## Unidades {#units}

O Server registra cada timeout e cada espera entre novas tentativas em segundos inteiros.

- Em **PHP**, os timeouts aceitam segundos como inteiro ou float, uma string como
  `'10 minutes'`, ou um `DateInterval` ou `CarbonInterval`. Formas de duração diferentes de
  segundos exigem o PHP SDK 3.9.0 ou posterior. Cada valor é arredondado para cima em segundos
  inteiros, e o timeout de uma atividade precisa ter pelo menos um segundo. `backoff_seconds`
  lista segundos inteiros.
- Em **Rust**, os timeouts e as esperas são valores `std::time::Duration`. Cada um é
  arredondado para cima em segundos inteiros, então `Duration::from_millis(100)` vira um
  segundo. Um timeout precisa ser maior que zero.
- Em **Python**, os timeouts são segundos inteiros e precisam ter pelo menos um segundo.
  `backoff_seconds` lista segundos inteiros. `ActivityRetryPolicy.exponential(..)` e os campos
  `initial_interval_seconds` e `maximum_interval_seconds` aceitam frações de segundo, e cada
  espera gerada é arredondada para cima em segundos inteiros.

`max_attempts` conta todas as tentativas, incluindo a primeira. Quando há mais novas
tentativas do que esperas, a última espera se repete: cinco tentativas com `backoff_seconds`
`[1, 2]` esperam 1, 2, 2 e 2 segundos. O Server registra a política quando agenda a atividade,
e as novas tentativas mantêm essa política registrada mesmo que o código do workflow mude
depois.

## Classificar uma falha em diferentes SDKs {#portable-activity-failures}

Um período contábil encerrado é uma falha de negócio. Informe o mesmo tipo e a mesma mensagem em cada manipulador de atividades no modo de serviço. Estes exemplos instruem o worker a interromper as novas tentativas.

**PHP**

```php
use DurableWorkflow\Exception\ActivityFailure;

throw ActivityFailure::nonRetryable('ledger.period_closed', 'The ledger period is closed.');
```

**Rust**

```rust
use durable_workflow::ActivityError;

return Err(ActivityError::new("ledger.period_closed", "The ledger period is closed.")
    .non_retryable(true)
    .into());
```

**Python**

```python
from durable_workflow import ActivityFailure

raise ActivityFailure("ledger.period_closed", "The ledger period is closed.", non_retryable=True)
```

Uma atividade pode informar o mesmo tipo sem ativar o indicador de bloqueio. Para interromper as tentativas no workflow, inclua `ledger.period_closed` em `non_retryable_error_types`. A comparação usa o tipo completo e diferencia maiúsculas de minúsculas em atividades remotas e locais. Consulte `exception_type` e `non_retryable` no evento terminal `ActivityFailed` do histórico.

Os testes com os SDKs instalados confirmaram o tipo informado e uma única tentativa. [PHP e Rust](https://github.com/durable-workflow/.github/issues/530#issuecomment-7358919036) · [Python](https://github.com/durable-workflow/.github/issues/530#issuecomment-7357036617)

## Páginas relacionadas {#related-pages}

- [Durações no SDK de PHP](./php.md#durations)
- [Esperas entre novas tentativas de atividades no SDK de Rust](./rust.md#activity-retry-backoff)
- [SDK de Python](./python.md)
- [Tipos de comando do protocolo de workers](./worker-protocol.md#command-types)
- [Registrar os handlers da integração Laravel](./php.md#laravel-bridge-handlers), para que o
  worker PHP atenda as atividades que outras linguagens chamam
