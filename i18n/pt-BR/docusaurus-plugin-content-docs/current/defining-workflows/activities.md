---
sidebar_position: 2
title: Atividades
description: Defina uma atividade, chame-a de um workflow com retentativas e limites de tempo, torne-a segura para rodar duas vezes e interrompa as retentativas de uma falha que não tem conserto, em Go, PHP, Python, Rust e TypeScript.
tags:
  - activities
  - retries
  - timeouts
keywords:
  - definir atividade
  - política de retentativa de atividade
  - timeout de atividade
  - chave de idempotência
  - erro sem retentativa
---

import Tabs from '@theme/Tabs';
import TabItem from '@theme/TabItem';

# Atividades {#activities}

Uma atividade é uma etapa que mexe com algo fora do workflow, como uma
requisição a uma API, uma gravação em banco de dados ou um e-mail. O Server a
coloca em uma fila de tarefas, um worker a executa e o resultado vai para o
histórico. No replay, o workflow recebe o resultado registrado, e a atividade
não roda de novo.

## Defina e chame uma atividade {#define-and-call}

Cada exemplo define `orders.charge` e a chama na fila `payments`. São permitidas
cinco tentativas, com 1, 2, 4 e 8 segundos entre elas, e 30 segundos para cada
tentativa.

<Tabs groupId="sdk-language">
<TabItem value="go" label="Go" default>

```go
package orders

import (
	"context"
	"time"

	dw "go.durable-workflow.com/sdk"
	"go.durable-workflow.com/sdk/worker"
	"go.durable-workflow.com/sdk/workflow"
)

type ChargeInput struct {
	OrderID string
	Amount  int64
}

var Charge = dw.Activity[ChargeInput, string]("orders.charge")

func charge(ctx context.Context, input ChargeInput) (string, error) {
	worker.ActivityLogger(ctx).Info("charging", "order", input.OrderID)
	return "receipt-" + input.OrderID, nil
}

func chargeOrder(ctx workflow.Context, input ChargeInput) (string, error) {
	return workflow.CallActivityWithOptions(ctx, Charge, input, workflow.ActivityOptions{
		TaskQueue:           "payments",
		StartToCloseTimeout: 30 * time.Second,
		RetryPolicy: &workflow.ActivityRetryPolicy{
			MaxAttempts: 5,
			Backoff:     []time.Duration{1 * time.Second, 2 * time.Second, 4 * time.Second, 8 * time.Second},
		},
	})
}
```


</TabItem>
<TabItem value="php" label="PHP">

```php
<?php

use DurableWorkflow\Attribute\Activity;
use DurableWorkflow\Attribute\Workflow;
use DurableWorkflow\Worker\ActivityContext;
use DurableWorkflow\Worker\WorkflowContext;

final class PaymentActivities
{
    #[Activity('orders.charge')]
    public function charge(ActivityContext $context, string $orderId, int $amount): string
    {
        return "receipt-{$orderId}";
    }
}

final class ChargeOrderWorkflow
{
    #[Workflow('orders.charge-order')]
    public function run(WorkflowContext $context, string $orderId, int $amount): string
    {
        return $context->activity('orders.charge', [$orderId, $amount], [
            'queue' => 'payments',
            'start_to_close_timeout' => 30,
            'retry_policy' => [
                'max_attempts' => 5,
                'backoff_seconds' => [1, 2, 4, 8],
            ],
        ]);
    }
}
```


</TabItem>
<TabItem value="python" label="Python">

```python
from durable_workflow import ActivityRetryPolicy, activity, workflow


@activity.defn(name="orders.charge")
async def charge(order_id: str, amount: int) -> str:
    return f"receipt-{order_id}"


@workflow.defn(name="orders.charge-order")
class ChargeOrderWorkflow:
    def run(self, ctx, order_id, amount):
        return (yield ctx.schedule_activity(
            "orders.charge",
            [order_id, amount],
            queue="payments",
            start_to_close_timeout=30,
            retry_policy=ActivityRetryPolicy(max_attempts=5, backoff_seconds=[1, 2, 4, 8]),
        ))
```


</TabItem>
<TabItem value="rust" label="Rust">

```rust
use std::time::Duration;

use durable_workflow::{ActivityOptions, ActivityRetryPolicy, Worker};

pub fn register(worker: &mut Worker) {
    worker.register_typed_activity_args(
        "orders.charge",
        |_ctx, (order_id, _amount): (String, u64)| async move {
            Ok(format!("receipt-{order_id}"))
        },
    );

    worker.register_workflow("orders.charge-order", |ctx, input| async move {
        ctx.activity_with_options(
            "orders.charge",
            ActivityOptions::new()
                .task_queue("payments")
                .start_to_close_timeout(Duration::from_secs(30))
                .retry_policy(
                    ActivityRetryPolicy::new(5).backoff_intervals([1, 2, 4, 8].map(Duration::from_secs)),
                ),
            input,
        )
        .await
    });
}
```


</TabItem>
<TabItem value="typescript" label="TypeScript">

```ts title="charge.ts"
import { implementActivity } from '@durable-workflow/sdk/worker';
import { defineActivity, defineWorkflow, withActivityOptions } from '@durable-workflow/sdk/workflow';

export const charge = defineActivity<[orderId: string, amount: number], string>('orders.charge');

export const chargeActivity = implementActivity(charge, async (_ctx, orderId, _amount) => `receipt-${orderId}`);

export const chargeOrder = defineWorkflow('orders.charge-order', async (ctx, orderId: string, amount: number) => {
  return ctx.activity(
    withActivityOptions(charge, {
      taskQueue: 'payments',
      startToCloseTimeout: 30,
      retryPolicy: { maxAttempts: 5, backoffSeconds: [1, 2, 4, 8] },
    }),
    orderId,
    amount,
  );
});
```


</TabItem>
</Tabs>

Qualquer worker que consulte a fila e conheça a atividade pode executá-la, em
qualquer uma das cinco linguagens. Omita a fila para usar a do próprio workflow.

## Retentativas e limites de tempo {#options}

**Uma atividade é tentada de novo até dar certo.** Depois de uma falha, o Server espera
1 segundo, depois 2, 4 e assim por diante, até 100 segundos. Ele faz o mesmo quando o worker
cai. Defina um timeout start-to-close para que ele perceba a perda de um worker.

Seu workflow só vê uma falha quando a atividade desiste. Diga quando isso deve acontecer:

- **Ela não pode rodar duas vezes,** como o envio de um e-mail: permita 1 tentativa e trate a
  falha no workflow.
- **Tentar de novo não ajuda,** como com um cartão recusado:
  [marque o erro como não passível de retentativa](#portable-activity-failures).
- **O resultado fica inútil depois de um tempo:** limite as tentativas ou o tempo da atividade
  inteira.

| Opção | Go | PHP | Python | Rust | TypeScript |
| --- | --- | --- | --- | --- | --- |
| Fila de tarefas | `TaskQueue: "payments"` | `'queue' => 'payments'` | `queue="payments"` | `.task_queue("payments")` | `taskQueue: 'payments'` |
| Tentativas, incluindo a primeira | `RetryPolicy: &workflow.ActivityRetryPolicy{MaxAttempts: 5}` | `'retry_policy' => ['max_attempts' => 5]` | `ActivityRetryPolicy(max_attempts=5)` | `ActivityRetryPolicy::new(5)` | `retryPolicy: { maxAttempts: 5 }` |
| Intervalos entre tentativas | `Backoff: []time.Duration{..}` em `RetryPolicy`, segundos inteiros | `'backoff_seconds' => [1, 2, 4]` em `retry_policy`, segundos inteiros | `backoff_seconds=[1, 2, 4]`, segundos inteiros, ou `ActivityRetryPolicy.exponential(..)` | `.backoff_intervals([..])` com valores `Duration`, ou `.exponential_backoff(initial, coefficient, maximum)` | `backoffSeconds: [1, 2, 4]` em `retryPolicy`, segundos inteiros |
| Tipos de falha sem retentativa | `NonRetryableErrorTypes: []string{..}` em `RetryPolicy` | `'non_retryable_error_types' => [..]` em `retry_policy` | `non_retryable_error_types=[..]` | `.non_retryable_error_types([..])` ou `.non_retryable_error_type(..)` | `nonRetryableErrorTypes: [..]` em `retryPolicy` |
| Uma tentativa, do início ao fim | `StartToCloseTimeout: 30 * time.Second` | `'start_to_close_timeout' => 30` | `start_to_close_timeout=30` | `.start_to_close_timeout(Duration)` | `startToCloseTimeout: 30` |
| Espera na fila antes de uma tentativa começar | `ScheduleToStartTimeout: time.Minute` | `'schedule_to_start_timeout' => 60` | `schedule_to_start_timeout=60` | `.schedule_to_start_timeout(Duration)` | `scheduleToStartTimeout: 60` |
| A atividade inteira, somando todas as tentativas | `ScheduleToCloseTimeout: 10 * time.Minute` | `'schedule_to_close_timeout' => 600` | `schedule_to_close_timeout=600` | `.schedule_to_close_timeout(Duration)` | `scheduleToCloseTimeout: 600` |
| Maior intervalo entre heartbeats | `HeartbeatTimeout: 15 * time.Second` | `'heartbeat_timeout' => 15` | `heartbeat_timeout=15` | `.heartbeat_timeout(Duration)` | `heartbeatTimeout: 15` |

- **Unidades:** o Server conta segundos inteiros. Go e TypeScript recusam
  frações; os outros SDKs arredondam para cima.
- **Menos intervalos do que retentativas:** o último intervalo se repete.
- **Nenhum limite de tempo definido:** cada tentativa tem uma hora. Um namespace
  pode ter seu próprio valor, `default_activity_start_to_close_timeout_seconds`.
- **Uma política sem número de tentativas** não tem limite, mas `ActivityRetryPolicy` em
  Python permite três.
- **Uma política sem intervalos** espera como descrito acima. Uma lista vazia tenta de novo
  imediatamente.
- **Uma atividade mantém as opções com que foi iniciada,** mesmo que você mude o
  código depois.

Uma atividade que roda por minutos deve enviar
[heartbeats](../features/heartbeats.md). Assim o Server percebe em segundos a
perda de um worker. Para ver todos os limites de tempo e como eles se combinam,
consulte [Timeouts](../features/timeouts.md#activity-timeouts).

## Torne-a segura para rodar duas vezes {#idempotency-and-durable-identity}

Uma tentativa pode terminar o trabalho e se perder antes de informar o
resultado. A tentativa seguinte então refaz o trabalho. Passe ao outro sistema o
**ID de execução da atividade** como chave de idempotência. Ele é o mesmo em
todas as tentativas de uma atividade:

| SDK | ID de execução da atividade | ID e número da tentativa | Workflow e execução a que pertence |
| --- | --- | --- | --- |
| Go | `worker.ActivityInfoFromContext(ctx)` `.ExecutionID` | `.AttemptID`, `.AttemptNumber` | `.WorkflowID`, `.RunID` |
| PHP | `$context->activityExecutionId` | `$context->activityAttemptId`, `$context->attemptNumber` | `$context->workflowId`, `$context->runId` |
| Python | `activity.context().info.activity_execution_id` | `.activity_attempt_id`, `.attempt_number` | `.workflow_id`, `.run_id` |
| Rust | `ctx.activity_execution_id()` | `ctx.activity_attempt_id`, `ctx.attempt_number` | `ctx.workflow_id()`, `ctx.run_id()` |
| TypeScript | `ctx.info.activityExecutionId` | `ctx.info.activityAttemptId`, `ctx.info.attemptNumber` | `ctx.info.workflowId`, `ctx.info.runId` |

[Garantias de execução](../constraints/execution-guarantees.md) explica o que
roda uma vez e o que pode rodar duas.

## Interrompa as retentativas {#portable-activity-failures}

Algumas falhas não somem com outra tentativa. Dê um tipo a essa falha e marque-a
como sem retentativa:

<Tabs groupId="sdk-language">
<TabItem value="go" label="Go" default>

```go
return "", &dw.ApplicationError{
	Type:         "ledger.period_closed",
	Message:      "The ledger period is closed.",
	NonRetryable: true,
}
```

</TabItem>
<TabItem value="php" label="PHP">

```php
use DurableWorkflow\Exception\ActivityFailure;

throw ActivityFailure::nonRetryable('ledger.period_closed', 'The ledger period is closed.');
```

</TabItem>
<TabItem value="python" label="Python">

```python
from durable_workflow import ActivityFailure

raise ActivityFailure("ledger.period_closed", "The ledger period is closed.", non_retryable=True)
```

</TabItem>
<TabItem value="rust" label="Rust">

```rust
use durable_workflow::ActivityError;

return Err(ActivityError::new("ledger.period_closed", "The ledger period is closed.")
    .non_retryable(true)
    .into());
```

</TabItem>
<TabItem value="typescript" label="TypeScript">

```ts
import { ApplicationFailure } from '@durable-workflow/sdk';

throw ApplicationFailure.nonRetryable('The ledger period is closed.', 'ledger.period_closed');
```

</TabItem>
</Tabs>

O workflow também pode decidir isso. Inclua o tipo na política de retentativa,
na linha “Tipos de falha sem retentativa” acima. O tipo precisa ser exatamente
igual. [Falhas e recuperação](../failures-and-recovery.md) mostra como um
workflow trata o erro.

## Que tipo de atividade usar {#choosing-a-primitive}

| Você precisa de | Use |
| --- | --- |
| Uma chamada remota, trabalho lento ou workers próprios | Uma atividade, como nesta página |
| Algo curto, sem fila de tarefas | Uma [atividade local](../features/local-activities.md) |
| Várias atividades na mesma máquina, por causa de um arquivo ou de uma GPU | Uma [sessão de worker](../features/worker-sessions.md) |
| Só um valor aleatório ou um novo ID | Um [efeito colateral](../features/side-effects.md) |
