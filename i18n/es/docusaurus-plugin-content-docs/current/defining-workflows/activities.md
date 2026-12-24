---
sidebar_position: 2
title: Actividades
description: Define una actividad, llámala desde un workflow con reintentos y límites de tiempo, haz que ejecutarla dos veces no cause daño y detén los reintentos ante un fallo que no tiene arreglo, en Go, PHP, Python, Rust y TypeScript.
tags:
  - activities
  - retries
  - timeouts
keywords:
  - definir actividad
  - política de reintentos de actividad
  - timeout de actividad
  - clave de idempotencia
  - error no reintentable
---

import Tabs from '@theme/Tabs';
import TabItem from '@theme/TabItem';

# Actividades {#activities}

Una actividad es un paso que toca algo fuera del workflow, como una petición a
una API, una escritura en una base de datos o un correo electrónico. El Server
la pone en una cola de tareas, un worker la ejecuta y el resultado pasa al
historial. En el replay, el workflow recibe el resultado registrado y la
actividad no se ejecuta de nuevo.

## Definir una actividad y llamarla {#define-and-call}

Cada ejemplo define `orders.charge` y la llama en la cola `payments`. Permite
cinco intentos, con 1, 2, 4 y 8 segundos entre ellos, y 30 segundos para cada
intento.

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

Cualquier worker que sondee la cola y conozca la actividad puede ejecutarla, en
cualquiera de los cinco lenguajes. Omite la cola para usar la del propio
workflow.

## Reintentos y límites de tiempo {#options}

**Una actividad se reintenta hasta que sale bien.** Tras un fallo, el Server espera 1
segundo, luego 2, 4 y así sucesivamente, hasta 100 segundos. Hace lo mismo cuando el worker
se cae. Pon un timeout start-to-close para que note que se ha perdido un worker.

Tu workflow solo ve un fallo cuando la actividad se rinde. Di cuándo debe hacerlo:

- **No debe ejecutarse dos veces,** como enviar un correo: permite 1 intento y gestiona el
  fallo en el workflow.
- **Reintentar no sirve de nada,** como con una tarjeta rechazada:
  [marca el error como no reintentable](#portable-activity-failures).
- **El resultado no sirve pasado un tiempo:** limita los intentos, o el tiempo de toda la
  actividad.

| Opción | Go | PHP | Python | Rust | TypeScript |
| --- | --- | --- | --- | --- | --- |
| Cola de tareas | `TaskQueue: "payments"` | `'queue' => 'payments'` | `queue="payments"` | `.task_queue("payments")` | `taskQueue: 'payments'` |
| Intentos, incluido el primero | `RetryPolicy: &workflow.ActivityRetryPolicy{MaxAttempts: 5}` | `'retry_policy' => ['max_attempts' => 5]` | `ActivityRetryPolicy(max_attempts=5)` | `ActivityRetryPolicy::new(5)` | `retryPolicy: { maxAttempts: 5 }` |
| Esperas entre reintentos | `Backoff: []time.Duration{..}` en `RetryPolicy`, segundos enteros | `'backoff_seconds' => [1, 2, 4]` en `retry_policy`, segundos enteros | `backoff_seconds=[1, 2, 4]`, segundos enteros, o `ActivityRetryPolicy.exponential(..)` | `.backoff_intervals([..])` con valores `Duration`, o `.exponential_backoff(initial, coefficient, maximum)` | `backoffSeconds: [1, 2, 4]` en `retryPolicy`, segundos enteros |
| Tipos de fallo que no se reintentan | `NonRetryableErrorTypes: []string{..}` en `RetryPolicy` | `'non_retryable_error_types' => [..]` en `retry_policy` | `non_retryable_error_types=[..]` | `.non_retryable_error_types([..])` o `.non_retryable_error_type(..)` | `nonRetryableErrorTypes: [..]` en `retryPolicy` |
| Un intento, de principio a fin | `StartToCloseTimeout: 30 * time.Second` | `'start_to_close_timeout' => 30` | `start_to_close_timeout=30` | `.start_to_close_timeout(Duration)` | `startToCloseTimeout: 30` |
| Espera en la cola antes de que empiece un intento | `ScheduleToStartTimeout: time.Minute` | `'schedule_to_start_timeout' => 60` | `schedule_to_start_timeout=60` | `.schedule_to_start_timeout(Duration)` | `scheduleToStartTimeout: 60` |
| Toda la actividad, sumando todos los intentos | `ScheduleToCloseTimeout: 10 * time.Minute` | `'schedule_to_close_timeout' => 600` | `schedule_to_close_timeout=600` | `.schedule_to_close_timeout(Duration)` | `scheduleToCloseTimeout: 600` |
| Mayor pausa entre heartbeats | `HeartbeatTimeout: 15 * time.Second` | `'heartbeat_timeout' => 15` | `heartbeat_timeout=15` | `.heartbeat_timeout(Duration)` | `heartbeatTimeout: 15` |

- **Unidades:** el Server cuenta segundos enteros. Go y TypeScript rechazan las
  fracciones; los demás SDK redondean hacia arriba.
- **Menos esperas que reintentos:** se repite la última espera.
- **Sin límite de tiempo:** cada intento tiene una hora. Un namespace puede
  tener su propio valor, `default_activity_start_to_close_timeout_seconds`.
- **Una política sin número de intentos** no tiene límite, pero `ActivityRetryPolicy` en
  Python permite tres.
- **Una política sin esperas** espera como se dice arriba. Una lista vacía reintenta de
  inmediato.
- **Una actividad conserva las opciones con las que se inició,** aunque después
  cambies el código.

Una actividad que dura minutos debería enviar
[heartbeats](../features/heartbeats.md). Así el Server nota en segundos que se
ha perdido un worker. Para ver todos los límites de tiempo y cómo se combinan,
consulta [Timeouts](../features/timeouts.md#activity-timeouts).

## Que ejecutarla dos veces no cause daño {#idempotency-and-durable-identity}

Un intento puede terminar su trabajo y perderse antes de informar del resultado.
El siguiente intento vuelve a hacer entonces ese trabajo. Pasa al otro sistema
el **ID de ejecución de la actividad** como clave de idempotencia. Es el mismo
en todos los intentos de una actividad:

| SDK | ID de ejecución de la actividad | ID y número de intento | Workflow y ejecución a los que pertenece |
| --- | --- | --- | --- |
| Go | `worker.ActivityInfoFromContext(ctx)` `.ExecutionID` | `.AttemptID`, `.AttemptNumber` | `.WorkflowID`, `.RunID` |
| PHP | `$context->activityExecutionId` | `$context->activityAttemptId`, `$context->attemptNumber` | `$context->workflowId`, `$context->runId` |
| Python | `activity.context().info.activity_execution_id` | `.activity_attempt_id`, `.attempt_number` | `.workflow_id`, `.run_id` |
| Rust | `ctx.activity_execution_id()` | `ctx.activity_attempt_id`, `ctx.attempt_number` | `ctx.workflow_id()`, `ctx.run_id()` |
| TypeScript | `ctx.info.activityExecutionId` | `ctx.info.activityAttemptId`, `ctx.info.attemptNumber` | `ctx.info.workflowId`, `ctx.info.runId` |

[Garantías de ejecución](../constraints/execution-guarantees.md) explica qué se
ejecuta una vez y qué puede ejecutarse dos veces.

## Dejar de reintentar {#portable-activity-failures}

Algunos fallos no desaparecen con otro intento. Da un tipo a ese fallo y márcalo
como no reintentable:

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

El workflow también puede decidirlo. Incluye el tipo en la política de
reintentos, en la fila «Tipos de fallo que no se reintentan» de arriba. El tipo
tiene que coincidir exactamente. [Fallos y
recuperación](../failures-and-recovery.md) muestra cómo maneja el error un
workflow.

## Qué clase de actividad {#choosing-a-primitive}

| Necesitas | Usa |
| --- | --- |
| Una llamada remota, trabajo lento o workers propios | Una actividad, como en esta página |
| Algo breve, sin cola de tareas | Una [actividad local](../features/local-activities.md) |
| Varias actividades en la misma máquina, por un archivo o una GPU | Una [sesión de worker](../features/worker-sessions.md) |
| Solo un valor aleatorio o un ID nuevo | Un [efecto secundario](../features/side-effects.md) |
