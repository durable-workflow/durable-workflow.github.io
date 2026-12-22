---
sidebar_position: 22
title: Modelo de ejecución de actividades
description: Cómo el Durable Workflow Server programa, cede en lease, reintenta y registra una actividad, y cómo las actividades locales, las sesiones de worker y la ejecución sticky cambian dónde se ejecuta el trabajo, en los SDK de Go, PHP, Python, Rust y TypeScript.
tags:
  - activities
  - workers
  - execution
keywords:
  - modelo de ejecución de actividades
  - lease de actividad
  - actividades locales
  - sesiones de worker
  - ejecución sticky
  - despacho de tareas
---

import Tabs from '@theme/Tabs';
import TabItem from '@theme/TabItem';

# Modelo de ejecución de actividades {#activity-execution-model}

Una actividad es la unidad de trabajo que puede tener efectos secundarios: una
llamada HTTP, una escritura en base de datos, la subida de un archivo. El
código de workflow la solicita, el Server la guarda como una tarea durable y un
worker la ejecuta bajo un lease. Esta página sigue una actividad ordinaria a
través del Server y después describe las tres formas de cambiar dónde se
ejecuta el trabajo de las actividades: actividades locales, sesiones de worker
y ejecución sticky.

## Una actividad ordinaria {#ordinary-activities}

Una actividad ordinaria pasa por estos pasos:

1. El código de workflow llama a una actividad. El worker devuelve un comando
   `schedule_activity` con el tipo de actividad, sus argumentos, una cola de
   tareas opcional, timeouts, una política de reintentos y una política de
   cancelación.
2. Cuando acepta la finalización de la tarea de workflow, el Server registra
   `ActivityScheduled` y crea una tarea de actividad en la cola indicada, o en
   la cola del workflow.
3. Un worker que sondea esa cola, y que es compatible con el build de la
   ejecución, reclama la tarea. El Server cede el intento en lease durante el
   timeout de tarea de actividad, 300 segundos por defecto, registra
   `ActivityStarted` y envía al worker los argumentos, la política de
   reintentos, los plazos y la identidad de la actividad.
4. El worker ejecuta el código de la actividad. Los
   [heartbeats](./heartbeats.md) renuevan el lease e informan del progreso.
5. El worker completa el intento o lo hace fallar. El Server registra
   `ActivityCompleted` o `ActivityFailed` y da a la ejecución una tarea de
   workflow, de modo que el código de workflow se reanuda con el resultado o
   el error.

Si a la [política de reintentos](../polyglot/activity-options.md#default-attempts)
le quedan intentos, un fallo reintentable, un lease vencido o un timeout
(salvo el de schedule-to-close) registran
en su lugar `ActivityRetryScheduled`, y un nuevo intento espera en la cola de
tareas a que pase su espera entre reintentos. Sin una política hay un solo
intento. `ActivityTimedOut` registra un timeout que
pone fin a la actividad, y `ActivityCancelled` una cancelación. Una
finalización o un fallo de un intento cuyo lease ha vencido, o que un intento
más reciente ha reemplazado, se rechaza, así que solo se registra un
resultado.

Cualquier worker compatible de la cola puede ejecutar cualquier intento, así
que un reintento puede acabar en otro proceso, otro host u otro build, después de
que un intento anterior ya haya hecho su trabajo. Por eso, haz que la actividad
sea idempotente, con la clave de su ID lógico de ejecución de actividad, que se mantiene igual entre
reintentos, o de una clave de negocio. Consulta
[Garantías de ejecución](../constraints/execution-guarantees.md#activity-execution-is-at-least-once),
[Opciones de actividad](../polyglot/activity-options.md) y
[Emparejamiento y despacho de tareas](../polyglot/task-matching-dispatch.md).

## Dónde se ejecuta el trabajo de las actividades {#placement}

El Server ofrece tres cambios al modelo ordinario. Cada uno es un contrato
entre el Server y el worker: un worker que no lo admite deja el trabajo a un
worker que sí lo admite, y la corrección nunca depende de que un proceso
concreto siga activo.

| Primitiva | Qué cambia | Go | PHP | Python | Rust | TypeScript |
| --- | --- | --- | --- | --- | --- | --- |
| [Actividades locales](./local-activities.md) | La actividad se ejecuta dentro de la tarea de workflow, en el worker que la tiene, sin tarea de actividad. | 1.10.0 y posteriores, con activación en el worker | Sí | Sí | 3.1.0 y posteriores, con activación en el worker | Sí, fuera de los ámbitos de cancelación y los combinadores |
| [Sesiones de worker](./worker-sessions.md) | Una secuencia de actividades ordinarias se ejecuta en el único worker que tiene un lease de sesión. | 1.14.0 y posteriores, con activación en el worker | Sí | Sí | 3.2.0 y posteriores, con activación en el worker | 0.4.0 y posteriores, con activación en el worker |
| [Ejecución sticky](./sticky-execution.md) | Un worker conserva en memoria el estado de replay de una ejecución entre tareas de workflow. | 1.13.0 y posteriores, con activación en el worker | Sí | Caché acotada opcional | Caché acotada opcional | 0.4.0 y posteriores, activada de forma predeterminada |

Consulta la matriz de compatibilidad de
[Afinidad de workers portable](../polyglot/portable-worker-affinity.md) para
las capacidades que negocia cada SDK.

## Actividades ordinarias y locales {#ordinary-and-local}

Cada ejemplo llama a la actividad `orders.price` como actividad ordinaria y
después llama a `orders.validate` como actividad local. La actividad local
debe registrarse en el mismo worker que el workflow.

<Tabs groupId="sdk-language">
<TabItem value="go" label="Go" default>

```go
package orders

import (
	dw "go.durable-workflow.com/sdk"
	"go.durable-workflow.com/sdk/workflow"
)

type Order struct {
	ID string
}

var (
	Price    = dw.Activity[Order, float64]("orders.price")
	Validate = dw.Activity[Order, bool]("orders.validate")
)

func priceOrder(ctx workflow.Context, order Order) (float64, error) {
	price, err := workflow.CallActivity(ctx, Price, order)
	if err != nil {
		return 0, err
	}
	if _, err := workflow.CallLocalActivity(ctx, Validate, order); err != nil {
		return 0, err
	}
	return price, nil
}
```

El worker la activa con `worker.Config{LocalActivities: true}`. Consulta
[Actividades locales en Go](../polyglot/go.md#local-activities).

</TabItem>
<TabItem value="php" label="PHP">

```php
<?php

use DurableWorkflow\Attribute\Workflow;
use DurableWorkflow\Worker\WorkflowContext;

final class PriceOrderWorkflow
{
    #[Workflow('orders.price-order')]
    public function run(WorkflowContext $context, string $orderId): float
    {
        $price = $context->activity('orders.price', [$orderId]);
        $context->localActivity('orders.validate', [$orderId]);

        return $price;
    }
}
```

`localActivity()` admite opciones de reintento y de timeout como tercer
argumento, pero no una cola de tareas.

</TabItem>
<TabItem value="python" label="Python">

```python
from durable_workflow import workflow


@workflow.defn(name="orders.price-order")
class PriceOrder:
    def run(self, ctx, order_id):
        price = yield ctx.schedule_activity("orders.price", [order_id])
        yield ctx.local_activity("orders.validate", [order_id])
        return price
```

`local_activity()` admite `retry_policy`, `start_to_close_timeout`,
`schedule_to_close_timeout`, `heartbeat_timeout` y `cancellation_policy`.

</TabItem>
<TabItem value="rust" label="Rust">

```rust
use durable_workflow::{json, Worker};

pub fn register(worker: &mut Worker) {
    worker.register_workflow("orders.price-order", |ctx, input| async move {
        let order_id = input.get(0).cloned().unwrap_or_default();
        let price = ctx.activity("orders.price", json!([order_id.clone()])).await?;
        ctx.local_activity("orders.validate", json!([order_id])).await?;
        Ok(price)
    });
}
```

El worker la activa con `.local_activities(true)`.
`local_activity_with_options()` admite un `LocalActivityOptions`.

</TabItem>
<TabItem value="typescript" label="TypeScript">

```ts title="price-order.ts"
import { defineActivity, defineWorkflow } from '@durable-workflow/sdk/workflow';

const price = defineActivity<[orderId: string], number>('orders.price');
const validate = defineActivity<[orderId: string], boolean>('orders.validate');

export const priceOrder = defineWorkflow('orders.price-order', async (ctx, orderId: string) => {
  const amount = await ctx.activity(price, orderId);
  await ctx.localActivity(validate, orderId);
  return amount;
});
```

Una actividad local necesita la capacidad `local_activities` del Server y solo
se ejecuta en el ámbito raíz, fuera de los combinadores. Consulta
[Actividades locales en TypeScript](../polyglot/typescript.md#local-activities).

</TabItem>
</Tabs>

## Actividades locales {#local-activities}

Una actividad local se ejecuta en el worker que tiene la tarea de workflow,
mientras la tiene. El worker envía el resultado y cada intento con la
finalización de la tarea como un comando `record_local_activity`, y el Server
registra los mismos eventos de actividad que para una actividad ordinaria,
marcados con `execution_mode: local`. Una tarea de workflow posterior
reproduce el resultado registrado sin volver a ejecutar la actividad.

No hay tarea de actividad, ni cola de tareas, ni lease propio: el worker
renueva el lease de la tarea de workflow mientras se ejecuta la actividad, y
los reintentos esperan mientras tiene la tarea. Si el worker pierde la tarea
antes de completarla, el siguiente worker vuelve a ejecutar la actividad desde
el principio. Usa actividades locales solo para trabajo corto e idempotente,
como una validación o una lectura de caché, que no necesita su propia cola ni
su propia flota de workers.

## Sesiones de worker {#worker-sessions}

Una sesión de worker fija una secuencia de actividades ordinarias a un worker,
para el trabajo que debe reutilizar algo local a ese proceso, como una GPU, un
volumen montado o un modelo cargado. Un worker toma en lease una sesión con
nombre, la renueva con heartbeats y la cierra. El Server ofrece las
actividades de una sesión solo al worker que tiene el lease de la sesión, y
solo a un registro que admita `worker_sessions`.

Cada actividad de una sesión sigue siendo una actividad ordinaria, con su
propia tarea, lease, timeouts, reintentos y eventos. La sesión solo limita
qué worker la ejecuta. Consulta [Sesiones de worker](./worker-sessions.md).

## Ejecución sticky {#sticky-execution}

La ejecución sticky mantiene caliente el estado de replay de una ejecución en
la memoria de un worker entre tareas de workflow. Una finalización de tarea de
workflow puede reservar la ejecución para ese worker durante un tiempo. El
enrutamiento no cambia: cualquier worker elegible puede reclamar la siguiente
tarea de la ejecución, y la reclamación indica al worker si debe encontrar la
ejecución en su caché o reproducirla a partir del historial. La corrección
siempre se basa en el replay a partir del historial tras un fallo de caché, un
reinicio, un drenaje o un despliegue, así que el código de workflow no debe
guardar estado fuera del historial. Consulta
[Ejecución sticky](./sticky-execution.md).

## Elegir una primitiva {#choosing-a-primitive}

- Pon las bifurcaciones y los cálculos deterministas en el código de workflow.
- Usa un [efecto secundario](./side-effects.md) para registrar un valor no
  determinista, como un ID aleatorio, que no necesita reintentos, timeout ni
  heartbeat.
- Usa una actividad local para trabajo corto y reintentable que deba aparecer
  como actividad en el historial pero no necesite enrutamiento por cola.
- Usa una [actividad](../defining-workflows/activities.md) ordinaria para
  llamadas remotas, E/S lenta, trabajo intensivo en CPU, flotas de workers
  dedicadas o trabajo que deba sobrevivir a la pérdida del worker del
  workflow.
- Usa una sesión de worker cuando varias actividades ordinarias deban
  ejecutarse en el mismo worker.
