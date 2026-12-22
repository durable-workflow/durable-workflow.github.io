---
sidebar_position: 10
description: Cómo el Durable Workflow Server, las colas de tareas y los workers ejecutan un workflow, registran su historial y lo reproducen con replay, desde el inicio hasta la finalización.
---

import Tabs from '@theme/Tabs';
import TabItem from '@theme/TabItem';
import ThemedImage from '@site/src/components/ThemedImage';

# Cómo funciona {#how-it-works}

El Durable Workflow Server almacena el historial de cada workflow y entrega el
trabajo a los workers mediante colas de tareas. Los workers son tus procesos,
escritos con el SDK de Go, PHP, Python, Rust o TypeScript. Sondean el Server por
HTTP, ejecutan el código de workflows y actividades e informan de los
resultados. El Server nunca ejecuta tu código; tus workers nunca escriben en la
base de datos del Server.

## El Server {#the-server}

El Server es dueño del estado durable de cada workflow:

- **Historial.** Cada ejecución tiene una lista ordenada, de solo anexado, de
  eventos tipados, como `WorkflowStarted`, `ActivityScheduled`,
  `ActivityCompleted`, `TimerFired`, `SignalReceived` y `WorkflowCompleted`. El
  Server la almacena en su base de datos SQLite, PostgreSQL o MySQL.
- **Tareas.** Una tarea de workflow pide a un worker que decida qué hace a
  continuación una ejecución. Una tarea de actividad pide a un worker que
  ejecute un intento de actividad. Cada tarea pertenece a una cola de tareas, y
  el Server la cede en lease a un solo worker a la vez.
- **Temporizadores y plazos.** El Server dispara los temporizadores durables y
  aplica él mismo los timeouts de actividad, de run y de ejecución, de modo que
  se cumplen aunque no haya ningún worker en marcha.
- **Validación.** El Server comprueba cada inicio, señal, actualización y
  finalización de tarea de workflow antes de registrarlo, y rechaza el trabajo
  que incumpliría un [límite estructural](./constraints/structural-limits.md).

## Workers y colas de tareas {#workers-and-task-queues}

Un worker registra los tipos de workflow y de actividad que puede ejecutar y
hace long polling sobre una cola de tareas. Cuando una tarea está lista, el
Server la cede en lease a uno de los workers que sondean:

- En una **tarea de workflow**, el worker recibe el historial de la ejecución,
  ejecuta la función de workflow contra él y completa la tarea con una lista de
  comandos, como `schedule_activity`, `start_timer` o `complete_workflow`. El
  Server registra los comandos como eventos del historial en una sola
  transacción y crea las tareas que necesitan.
- En una **tarea de actividad**, el worker ejecuta la actividad y completa la
  tarea con su resultado o su fallo. El Server registra el resultado y crea una
  tarea de workflow para que el workflow pueda continuar.

Un worker envía heartbeats en las tareas largas. Si vence el lease de
una tarea de workflow, el Server ofrece la tarea a otro worker. Si vence el lease
de una actividad, ese intento queda consumido, y el Server programa otro solo si
la [política de reintentos](./polyglot/activity-options.md#default-attempts) lo
permite. Consulta el
[Protocolo de workers](./polyglot/worker-protocol.md) para el contrato de
transporte.

## Replay {#replay}

Un workflow no es un proceso de larga duración. Entre tareas, ningún worker lo
mantiene en memoria. Cada tarea de workflow reproduce la ejecución a partir de
su historial: el SDK ejecuta la función de workflow desde el principio, y cada
llamada durable que el historial ya responde devuelve de inmediato su resultado
registrado. Cuando la función llega a una llamada que el historial no ha
respondido, el SDK la envía al Server como un comando nuevo y la tarea de
workflow termina.

El replay es lo que permite a un workflow sobrevivir a reinicios de workers,
despliegues y fallos de máquinas sin perder su posición. También es la razón por
la que el código de workflow debe ser
[determinista](./constraints/workflow-constraints.md): el replay debe hacer las
mismas llamadas en el mismo orden. Un worker puede conservar en memoria el
estado de una ejecución entre tareas como optimización, lo que se denomina
[ejecución sticky](./features/sticky-execution.md), pero un replay en frío
siempre da el mismo resultado.

## Ejemplo {#example}

Este workflow reserva stock y después cobra al cliente.

<Tabs groupId="sdk-language">
<TabItem value="go" label="Go" default>

```go
package orders

import (
	dw "go.durable-workflow.com/sdk"
	"go.durable-workflow.com/sdk/workflow"
)

type Order struct {
	ID     string
	Amount int64
}

var (
	ProcessOrder = dw.Workflow[Order, string]("orders.process")
	Reserve      = dw.Activity[Order, string]("orders.reserve")
	Charge       = dw.Activity[Order, string]("orders.charge")
)

func processOrder(ctx workflow.Context, order Order) (string, error) {
	if _, err := workflow.CallActivity(ctx, Reserve, order); err != nil {
		return "", err
	}
	return workflow.CallActivity(ctx, Charge, order)
}
```

</TabItem>
<TabItem value="php" label="PHP">

```php
<?php

use DurableWorkflow\Attribute\Workflow;
use DurableWorkflow\Worker\WorkflowContext;

final class OrderWorkflow
{
    #[Workflow('orders.process')]
    public function run(WorkflowContext $context, string $orderId, int $amount): string
    {
        $context->activity('orders.reserve', [$orderId]);

        return $context->activity('orders.charge', [$orderId, $amount]);
    }
}
```

</TabItem>
<TabItem value="python" label="Python">

```python
from durable_workflow import workflow


@workflow.defn(name="orders.process")
class OrderWorkflow:
    def run(self, ctx, order_id, amount):
        yield ctx.schedule_activity("orders.reserve", [order_id])
        return (yield ctx.schedule_activity("orders.charge", [order_id, amount]))
```

</TabItem>
<TabItem value="rust" label="Rust">

```rust
use durable_workflow::{json, Worker};

pub fn register(worker: &mut Worker) {
    worker.register_workflow("orders.process", |ctx, input| async move {
        let order_id = input.get(0).cloned().unwrap_or_default();
        ctx.activity("orders.reserve", json!([order_id])).await?;
        ctx.activity("orders.charge", input).await
    });
}
```

</TabItem>
<TabItem value="typescript" label="TypeScript">

```ts title="process-order.ts"
import { defineActivity, defineWorkflow } from '@durable-workflow/sdk/workflow';

const reserve = defineActivity<[orderId: string], string>('orders.reserve');
const charge = defineActivity<[orderId: string, amount: number], string>('orders.charge');

export const processOrder = defineWorkflow('orders.process', async (ctx, orderId: string, amount: number) => {
  await ctx.activity(reserve, orderId);
  return ctx.activity(charge, orderId, amount);
});
```

</TabItem>
</Tabs>

## Secuencia {#sequence}

<ThemedImage
  lightSrc="https://mermaid.ink/img/pako:eNqtk8FugzAMhl_FyrndA3CYhNh5Fw5ckKoscUvUkDDHaVdVffclpVRlTJM2jQuR_f32bwfOQnmNogAR8D2iU_hi5I5k3zpIzyCJjTKDdAwVyACVNeh4maxzskY6IC2TTU42nvZb649wTIfvqDJTpWJzMHyaUdX6-bkuIHCiwZNGCk8DeYUhjEC9TkRVXEW5x8boFVB06T0CzVhh8NbeIWAZ9g_6prhG4Gi4g84E9nSaqZXvB4uMyYnqUEeLGznZvbkiDHkHo6x8aHoHvzQti5-kU8fRUyKi5T8OtI2JnE316lNhny4MEkg4WJnceeAOweEHg44k3yyCktb-dg-qk7RbruF6KXNmdS_3b4MtbE6nzVSwdWIFokfqpdH54z9nZSvS7D22KdAKjVuZty1ad8mwjOzrk1MpyRSTbREHLXn6XW7hyydtwRxk?type=png"
  darkSrc="https://mermaid.ink/img/pako:eNqtk8FugzAMhl_FyrndA3CYhNh5Fw5ckKoscUvUkDAnaVdVffc5pVRlTJM2jQuR_f32bwfOQnmNogAR8D2hU_hi5I5k3zrgZ5AUjTKDdBEqkAEqa9DFZbLOyRrpgLRMNjnZeNpvrT_CkQ_fUWWmShXNwcTTjKrWz891ASEyDZ40UngayCsMYQTqNRNVcRXlHhujV0DJ8XsEmrHC4K29QxBl2D_om-IagaOJHXQmRE-nmVr5frAYkZ2oDnWyuJGT3ZsrwpB3MMrKh6Z38EvTsvhJOnUcPTGRbPzjQNvE5GyqV8-FPV8YMEg4WMnuPMQOweFHBJ1IvlkEJa397R5UJ2m3XMP1UubM6l7u3wZb2JxOm6lg68QKRI_US6Pzx3_Oylbw7D22HGiFlrRvResumZQp-vrkFGciJfYs0qBlnP6VW_jyCQ5BGyE?type=png"
  lightLink="https://mermaid.live/edit#pako:eNqtk8FugzAMhl_FyrndA3CYhNh5Fw5ckKoscUvUkDDHaVdVffclpVRlTJM2jQuR_f32bwfOQnmNogAR8D2iU_hi5I5k3zpIzyCJjTKDdAwVyACVNeh4maxzskY6IC2TTU42nvZb649wTIfvqDJTpWJzMHyaUdX6-bkuIHCiwZNGCk8DeYUhjEC9TkRVXEW5x8boFVB06T0CzVhh8NbeIWAZ9g_6prhG4Gi4g84E9nSaqZXvB4uMyYnqUEeLGznZvbkiDHkHo6x8aHoHvzQti5-kU8fRUyKi5T8OtI2JnE316lNhny4MEkg4WJnceeAOweEHg44k3yyCktb-dg-qk7RbruF6KXNmdS_3b4MtbE6nzVSwdWIFokfqpdH54z9nZSvS7D22KdAKjVuZty1ad8mwjOzrk1MpyRSTbREHLXn6XW7hyydtwRxk"
  darkLink="https://mermaid.live/edit#pako:eNqtk8FugzAMhl_FyrndA3CYhNh5Fw5ckKoscUvUkDAnaVdVffc5pVRlTJM2jQuR_f32bwfOQnmNogAR8D2hU_hi5I5k3zrgZ5AUjTKDdBEqkAEqa9DFZbLOyRrpgLRMNjnZeNpvrT_CkQ_fUWWmShXNwcTTjKrWz891ASEyDZ40UngayCsMYQTqNRNVcRXlHhujV0DJ8XsEmrHC4K29QxBl2D_om-IagaOJHXQmRE-nmVr5frAYkZ2oDnWyuJGT3ZsrwpB3MMrKh6Z38EvTsvhJOnUcPTGRbPzjQNvE5GyqV8-FPV8YMEg4WMnuPMQOweFHBJ1IvlkEJa397R5UJ2m3XMP1UubM6l7u3wZb2JxOm6lg68QKRI_US6Pzx3_Oylbw7D22HGiFlrRvResumZQp-vrkFGciJfYs0qBlnP6VW_jyCQ5BGyE"
  alt="Diagrama de secuencia: un cliente inicia orders.process; el worker de workflow sondea una tarea de workflow y programa orders.reserve; un worker de actividad la ejecuta; el worker de workflow reproduce el historial y programa orders.charge; cuando termina, el worker de workflow vuelve a reproducirlo y completa el workflow."
/>

1. Un cliente inicia `orders.process`. El Server registra `WorkflowStarted`,
   crea la primera tarea de workflow y devuelve el ID de workflow y el ID de
   ejecución.
2. Un worker de workflow sondea la cola de tareas y recibe la tarea con el
   historial de la ejecución. La función de workflow llega a `orders.reserve`,
   que el historial no ha respondido, así que el worker completa la tarea con un
   comando `schedule_activity`. El Server registra `ActivityScheduled` y crea
   una tarea de actividad.
3. Un worker de actividad sondea, ejecuta `orders.reserve` y completa la tarea.
   El Server registra `ActivityCompleted` y crea una tarea de workflow.
4. Un worker de workflow recibe la tarea con el historial completo y reproduce
   la función desde el principio. `orders.reserve` devuelve su resultado
   registrado sin volver a ejecutarse, y la función llega a `orders.charge`. El
   worker la programa, y un worker de actividad la ejecuta como antes.
5. La última tarea de workflow reproduce ambos resultados registrados, la
   función termina y el worker completa la tarea con `complete_workflow`. El
   Server registra `WorkflowCompleted` y la ejecución se cierra.

El mismo proceso worker puede sondear tanto tareas de workflow como de
actividad; el diagrama los muestra por separado porque el Server puede entregar
cada tarea a un worker distinto.

## Garantías de ejecución {#execution-guarantees}

- **El código de workflow se reproduce con replay.** Volver a entregar una tarea
  de workflow reconstruye el estado a partir del historial y vuelve a ejecutar
  el código de workflow determinista. El replay no repite efectos externos.
- **Las actividades pueden ejecutarse más de una vez.** La política de reintentos
  fija cuántos intentos tiene una actividad:
  [uno, salvo que definas más](./polyglot/activity-options.md#default-attempts).
- **La identidad de la actividad es durable.** `activity_execution_id` nombra
  una actividad lógica a lo largo de sus reintentos, y `activity_attempt_id`
  nombra un intento. Usa `activity_execution_id` como clave de idempotencia
  predeterminada para los sistemas remotos.

Consulta [Garantías de ejecución e idempotencia](./constraints/execution-guarantees.md),
el [Modelo de ejecución de actividades](./features/activity-execution-model.md) y
[Fallos y recuperación](./failures-and-recovery.md) para el contrato completo.
