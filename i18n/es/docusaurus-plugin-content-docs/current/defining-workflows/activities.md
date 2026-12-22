---
sidebar_position: 2
title: Actividades
description: Define actividades para los efectos secundarios, llámalas desde el código de workflow con reintentos, timeouts y enrutamiento por cola de tareas, y usa su identidad durable para la idempotencia.
tags:
  - authoring
  - activities
  - retries
keywords:
  - actividad de durable workflow
  - opciones de actividad
  - id de ejecución de actividad
---

import Tabs from '@theme/Tabs';
import TabItem from '@theme/TabItem';

# Actividades {#activities}

Una actividad es una unidad de trabajo con efectos secundarios, como una
petición a una API, una escritura en base de datos o un correo electrónico. Las
actividades se ejecutan en tus workers, igual que los workflows, pero no se
reproducen con replay. El Server las programa, las reintenta, aplica sus plazos
y registra su resultado en el historial del workflow.

:::note Contrato de ejecución durable
Una actividad ordinaria es una tarea en una cola de tareas que puede reclamar
cualquier worker que registre su tipo. Las [actividades locales](/docs/features/local-activities)
ejecutan una actividad corta dentro del worker de workflow durante la tarea de
workflow y aun así registran historial de actividad. Las [sesiones de worker](/docs/features/worker-sessions)
mantienen varias llamadas a actividades en un mismo worker. La [ejecución sticky](/docs/features/sticky-execution)
es una optimización del replay, no un contrato de corrección. Consulta el
[Modelo de ejecución de actividades](/docs/features/activity-execution-model)
para los contratos exactos.
:::

## Qué registra el Server {#what-the-server-records}

Cuando el código de workflow llama a una actividad, el worker devuelve un
comando `schedule_activity`. El Server entonces:

- registra un evento `ActivityScheduled` y crea una **ejecución de actividad**
  con un `activity_execution_id` estable;
- coloca una tarea de actividad en la `queue` del comando, o en la cola de
  tareas del workflow cuando la llamada no indica ninguna;
- crea un **intento**, con su propio `activity_attempt_id`, cada vez que un
  worker reclama la tarea, y cede el intento en lease a ese worker;
- registra la política de reintentos y los timeouts con el comando, reintenta
  un intento fallido según esa política registrada y hace fallar un intento
  cuyo plazo vence;
- registra `ActivityCompleted` o `ActivityFailed` una sola vez y despierta el
  workflow con una nueva tarea de workflow.

En Native Server 3.35.0 y posteriores, una actividad que no fija ninguno de los
timeouts start-to-close, schedule-to-close ni heartbeat recibe un
[plazo predeterminado de una hora](../polyglot/activity-options.md#default-remote-activity-deadline).
El Server rechaza una finalización tardía de un intento ya cerrado, por
ejemplo porque su lease caducó.

## Definir y llamar a una actividad {#define-and-call}

Cada ejemplo define `orders.charge` y la llama desde un workflow en la cola
`payments`, con cinco intentos, esperas entre reintentos de 1, 2, 4 y 8
segundos y un límite de 30 segundos para cada intento.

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

Registra la función con `worker.RegisterActivity(&registry, Charge, charge)`.
Consulta [Actividades](../polyglot/go.md#activities) en la guía del SDK de Go.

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

Consulta [Contexto de reintento de la actividad y ejecución propietaria](../polyglot/php.md#activity-retry-context)
en la guía del SDK de PHP.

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

Consulta [Definir actividades](../polyglot/python.md#defining-activities) en la
guía del SDK de Python.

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

Consulta [Argumentos posicionales de actividad](../polyglot/rust.md#positional-activity-arguments)
y [Espera entre reintentos de actividad](../polyglot/rust.md#activity-retry-backoff) en
la guía del SDK de Rust.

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

Las opciones también pueden fijarse una sola vez en la referencia con
`defineActivity(name, options)`. Consulta [Actividades](../polyglot/typescript.md#activities)
en la guía del SDK de TypeScript.

</TabItem>
</Tabs>

[Opciones de actividad en todos los SDK](../polyglot/activity-options.md)
relaciona cada opción con su unidad y el campo del Server que fija.

## Idempotencia e identidad durable {#idempotency-and-durable-identity}

La misma actividad lógica puede ejecutarse más de una vez. Cuando un intento
falla, agota su timeout o pierde su worker, el Server inicia otro si la
[política de reintentos](../polyglot/activity-options.md#default-attempts) lo
permite. Sin una política hay un solo intento, pero incluso ese puede hacer su
trabajo y perderse antes de informar del resultado. Por eso el efecto debe poder
repetirse sin riesgo. Cada intento lleva la identidad que le asignó el Server:

- El **ID de ejecución de actividad** nombra una actividad lógica a lo largo de
  todos sus reintentos. Úsalo como clave de idempotencia para un sistema remoto.
- El **ID de intento** nombra un intento. Úsalo solo cuando el sistema remoto
  deba distinguir los intentos entre sí.
- El **número de intento** cuenta los intentos, empezando por 1.

| SDK | ID de ejecución | ID y número de intento | Workflow y ejecución propietarios |
| --- | --- | --- | --- |
| Go | `worker.ActivityInfoFromContext(ctx)` `.ExecutionID` | `.AttemptID`, `.AttemptNumber` | `.WorkflowID`, `.RunID` |
| PHP | `$context->activityExecutionId` | `$context->activityAttemptId`, `$context->attemptNumber` | `$context->workflowId`, `$context->runId` |
| Python | `activity.context().info.activity_execution_id` | `.activity_attempt_id`, `.attempt_number` | `.workflow_id`, `.run_id` |
| Rust | `ctx.activity_execution_id()` | `ctx.activity_attempt_id`, `ctx.attempt_number` | `ctx.workflow_id()`, `ctx.run_id()` |
| TypeScript | `ctx.info.activityExecutionId` | `ctx.info.activityAttemptId`, `ctx.info.attemptNumber` | `ctx.info.workflowId`, `ctx.info.runId` |

Un worker puede terminar el trabajo remoto, perder su lease e informar tarde.
El Server rechaza entonces el informe tardío porque ese intento ya está
cerrado, pero el efecto remoto puede haberse producido igualmente. Consulta
[Garantías de ejecución e idempotencia](/docs/constraints/execution-guarantees),
[Heartbeats](/docs/features/heartbeats) y
[Fallos y recuperación](/docs/failures-and-recovery).

## Actividades locales y efectos secundarios {#local-activities-and-side-effects}

Una [actividad local](/docs/features/local-activities) ejecuta una actividad
corta e idempotente dentro del worker de workflow durante la tarea de workflow.
Aun así registra historial de actividad, reintentos y timeouts, pero no usa
cola de tareas ni timeout schedule-to-start, porque no se crea ninguna tarea de
actividad.

Para registrar un valor seguro ante el replay sin ejecutar una actividad, como
un ID aleatorio, usa en su lugar un [efecto secundario](/docs/features/side-effects).
