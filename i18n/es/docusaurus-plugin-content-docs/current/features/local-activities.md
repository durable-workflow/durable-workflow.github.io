---
sidebar_position: 23
title: Actividades locales
description: Ejecuta una actividad breve dentro del worker de workflow durante su tarea de workflow, con los intentos, reintentos y resultado que el Durable Workflow Server registra como historial de actividad ordinario, en los SDK de Go, PHP, Python, Rust y TypeScript.
tags:
  - activities
  - workers
  - execution
keywords:
  - actividades locales
  - localActivity
  - record_local_activity
  - actividad en el mismo proceso
  - lease de la tarea de workflow
---

import Tabs from '@theme/Tabs';
import TabItem from '@theme/TabItem';
import SdkSupport from '@site/src/components/SdkSupport';

# Actividades locales {#local-activities}

Una actividad local se ejecuta dentro del worker de workflow mientras este
retiene una tarea de workflow, en lugar de pasar por una cola de tareas de
actividad. El propio worker ejecuta los intentos y los informa con la
finalización de la tarea. El Server los registra como historial de actividad
ordinario, de modo que el replay, la exportación del historial y Waterline ven
una actividad como cualquier otra, marcada como local.

Usa una actividad local para trabajo breve e idempotente que el propio worker
de workflow puede hacer, como una lectura de caché, una validación rápida o una
llamada a un servicio interno rápido. Usa una [actividad](../defining-workflows/activities.md)
ordinaria para E/S lenta, trabajo intensivo en CPU, trabajo que necesita sus
propios workers o su propia cola, y cualquier cosa que deba seguir
ejecutándose si se pierde el worker de workflow.

## Qué registra el Server {#what-the-server-records}

Una actividad local llega al Server como un comando `record_local_activity` en
la finalización de una tarea de workflow. El comando lleva el tipo de
actividad, sus argumentos, su configuración de reintentos y timeouts, cada
intento que ejecutó el worker con su resultado y sus heartbeats, y el resultado
o fallo final. El Server:

- exige que el comando enumere sus intentos;
- exige que el worker que retiene la tarea haya registrado la capacidad
  `local_activities` y la haya marcado como soportada en su manifiesto de
  capacidades y, en caso contrario, rechaza con
  `409 worker_capability_not_supported`;
- rechaza las opciones que solo tienen sentido para una actividad en cola: una
  cola de tareas, una sesión de worker y un timeout schedule-to-start;
- registra la actividad en la misma transacción que el resto de la
  finalización: `ActivityScheduled`, `ActivityStarted`, un
  `ActivityHeartbeatRecorded` por cada heartbeat informado,
  `ActivityRetryScheduled` entre intentos y un evento terminal:
  `ActivityCompleted`, `ActivityFailed`, `ActivityTimedOut` o
  `ActivityCancelled`. Cada evento lleva `execution_mode: local` y
  `local_activity: true`, y las opciones de la ejecución de actividad registran
  `execution_mode: local`;
- no crea ninguna tarea de actividad, de modo que ningún worker de actividad la
  sondea nunca.

El Server acota cada comando: como máximo 100 intentos, como máximo 1.000
heartbeats por intento y por comando, un tiempo de intento o de heartbeat de
como máximo siete días, una espera entre reintentos de como máximo 86.400
segundos y unos detalles de fallo de como máximo 64 KiB. Rechaza una
finalización cuyo comando incumpla estos límites y no registra nada de ella.

Los workers también pueden usar la ruta preparada que el Server anuncia como
`prepared_local_activities`. En ella, el Server admite cada intento antes de
que se ejecute el callback y registra sus heartbeats y su resultado a medida
que ocurren. Esta es la ruta que sigue una actividad local dentro de un ámbito
de cancelación o de un grupo paralelo, cuando un SDK lo soporta.

Las métricas del operador cuentan las actividades locales por separado de las
que van en cola, en `activities.local`, `activities.local_open` y
`activities.local_attempts`. El Server publica el contrato en
`GET /api/cluster/info`, en
`worker_protocol.server_capabilities.local_activities`.

## Llamar a una actividad local {#call-a-local-activity}

Cada ejemplo valida una dirección con una actividad local que permite tres
intentos de como máximo diez segundos cada uno. La actividad debe estar
registrada en el mismo worker que el workflow.

<Tabs groupId="sdk-language">
<TabItem value="go" label="Go" default>

```go
package addresses

import (
	"time"

	dw "go.durable-workflow.com/sdk"
	"go.durable-workflow.com/sdk/worker"
	"go.durable-workflow.com/sdk/workflow"
)

type Address struct {
	Street string
	City   string
}

var Validate = dw.Activity[Address, bool]("addresses.validate")

func checkAddress(ctx workflow.Context, address Address) (bool, error) {
	return workflow.CallLocalActivityWithOptions(ctx, Validate, address, workflow.LocalActivityOptions{
		StartToCloseTimeout: 10 * time.Second,
		RetryPolicy:         &workflow.ActivityRetryPolicy{MaxAttempts: 3},
	})
}

func newWorker(registry *worker.Registry) *worker.Worker {
	return worker.New(registry, worker.Config{TaskQueue: "addresses", LocalActivities: true})
}
```

El worker se adhiere con `worker.Config.LocalActivities`, y el registro falla
con `local_activities_unavailable` en un Server que no las anuncia. Una
actividad local también puede ejecutarse en un ámbito de cancelación o en una
rama de `workflow.Parallel`, mediante la ruta preparada. Un worker con un
`Protector` de payloads rechaza las actividades locales. Consulta [Actividades
locales](https://go.durable-workflow.com/sdk/workflow/#CallLocalActivity) en la
documentación de Go.

</TabItem>
<TabItem value="php" label="PHP">

```php
<?php

use DurableWorkflow\Attribute\Workflow;
use DurableWorkflow\Worker\WorkflowContext;

final class CheckAddressWorkflow
{
    #[Workflow('addresses.check')]
    public function run(WorkflowContext $context, array $address): bool
    {
        return $context->localActivity('addresses.validate', [$address], [
            'start_to_close_timeout' => 10,
            'retry_policy' => ['max_attempts' => 3],
        ]);
    }
}
```

Todos los workers de PHP soportan actividades locales; no hace falta
habilitarlas. `localActivity()` acepta `retry_policy`,
`start_to_close_timeout`, `schedule_to_close_timeout` y `heartbeat_timeout`, y
lanza `InvalidArgumentException` ante cualquier otra opción. Un worker
construido con `activityProcesses: true` y
`enablePreparedLocalActivities: true` usa la ruta preparada, que también admite
una `cancellation_policy`. Activa o desactiva esa opción solo cuando no haya ninguna ejecución
abierta.

**Sin `enablePreparedLocalActivities`, una actividad local no puede ejecutarse en un ámbito de
cancelación abierto.** La ejecución se
queda parada ahí. Usa una actividad normal en su lugar, o ejecuta la local después del
ámbito. Dentro de un ámbito cancelado, una limpieza puede tener una en un
[escudo](./cancel-and-terminate.md#shield).

</TabItem>
<TabItem value="python" label="Python">

```python
from durable_workflow import workflow


@workflow.defn(name="addresses.check")
class CheckAddress:
    def run(self, ctx, address):
        return (yield ctx.local_activity(
            "addresses.validate",
            [address],
            start_to_close_timeout=10,
            retry_policy={"max_attempts": 3},
        ))
```

Todos los workers de Python que ejecutan workflows soportan actividades
locales; no hace falta habilitarlas. `ctx.local_activity()` acepta
`retry_policy`, `start_to_close_timeout`, `schedule_to_close_timeout`,
`heartbeat_timeout` y, en la ruta preparada, `cancellation_policy`. Un workflow
que exige protección de payloads no puede llamar a una.

</TabItem>
<TabItem value="rust" label="Rust">

```rust
use durable_workflow::{ActivityRetryPolicy, LocalActivityOptions, Worker, json};
use std::time::Duration;

pub fn configure(worker: Worker) -> Worker {
    let mut worker = worker.local_activities(true);
    worker.register_workflow("addresses.check", |ctx, input| async move {
        let address = input.get(0).cloned().unwrap_or_default();
        ctx.local_activity_with_options(
            "addresses.validate",
            LocalActivityOptions::new()
                .retry_policy(ActivityRetryPolicy::new(3))
                .start_to_close_timeout(Duration::from_secs(10)),
            json!([address]),
        )
        .await
    });
    worker
}
```

El worker se adhiere con `Worker::local_activities(true)` y registra la
actividad con los métodos de registro ordinarios. Los callbacks asíncronos
deben ceder el control a Tokio. Consulta [Actividades
locales](https://rust.durable-workflow.com/durable_workflow/struct.LocalActivityOptions.html)
en la documentación de Rust.

</TabItem>
<TabItem value="typescript" label="TypeScript">

```ts title="check-address.ts"
import { defineActivity, defineWorkflow } from '@durable-workflow/sdk/workflow';

interface Address {
  street: string;
  city: string;
}

const validate = defineActivity<[address: Address], boolean>('addresses.validate', {
  startToCloseTimeout: 10,
  retryPolicy: { maxAttempts: 3 },
});

export const checkAddress = defineWorkflow('addresses.check', async (ctx, address: Address) => {
  return await ctx.localActivity(validate, address);
});
```

Un worker que ejecuta workflows soporta actividades locales; no hace falta
habilitarlas. Una actividad local solo se ejecuta en el ámbito raíz y fuera de
`ctx.all()` y de otros combinadores, y su referencia no puede fijar una
`taskQueue`, un `scheduleToStartTimeout` ni la política de cancelación
`abandon`. Consulta [`ctx.localActivity()`](https://typescript.durable-workflow.com/api/sdk/workflow/WorkflowContext/#localactivity)
en la referencia de la API de TypeScript.

</TabItem>
</Tabs>

## Reintentos, timeouts y heartbeats {#retries-timeouts-and-heartbeats}

El worker ejecuta cada intento mientras retiene la tarea de workflow y renueva
el lease de la tarea mientras el intento se ejecuta. Los timeouts significan lo
mismo que para una actividad en cola:

| Timeout | Limita |
| --- | --- |
| `start_to_close_timeout` | Un intento. Sin timeout fijado, los cinco SDK dan una hora a cada intento. |
| `schedule_to_close_timeout` | Todos los intentos y sus esperas entre reintentos, en conjunto. |
| `heartbeat_timeout` | El intervalo entre dos heartbeats durante un intento. |

A diferencia de una actividad ordinaria, una actividad local tiene un solo
intento, salvo que su política de reintentos indique más, porque cada reintento
deja esperando a la tarea de workflow. Una política permite como máximo 100
intentos. Un fallo que agota los intentos llega al código de workflow como el
fallo de actividad ordinario del SDK, igual que para una actividad en cola;
consulta [Fallos y recuperación](../failures-and-recovery.md#handling-exceptions).

En la ruta en línea, el worker espera la pausa de cada reintento mientras
retiene la tarea de workflow, de modo que todo el calendario de reintentos debe
caber dentro de una sola tarea de workflow. Mantén las actividades locales
breves y sus calendarios de reintentos pequeños, y usa una actividad en cola
para calendarios largos.

## Pérdida del worker y replay {#worker-loss-and-replay}

El replay lee el evento terminal registrado y devuelve su resultado o su fallo.
Nunca vuelve a ejecutar una actividad local completada.

El resultado solo es durable cuando el Server confirma la finalización. Si el
worker se pierde antes, o pierde el lease de la tarea mientras se ejecuta un
intento, no informa de nada. El lease de la tarea de workflow vence, otro
worker reclama la tarea, reproduce el historial con replay y vuelve a ejecutar
la actividad local desde su primer intento. Haz que las actividades locales
puedan repetirse sin riesgo, por ejemplo pasando una clave de idempotencia al
sistema al que llaman.

Un worker que detienes, por ejemplo en un despliegue, termina primero sus actividades
locales. Tiene para ello [tanto tiempo](../deployment.md#sdk-worker-pod-shutdown) como para
las actividades normales.

En la ruta preparada, un intento que un worker perdido dejó en ejecución se
registra como interrumpido cuando vence su lease, y se reintenta si quedan
intentos.

## Elegir entre una actividad local y una en cola {#choose-local-or-queued}

| Necesidad | Usa |
| --- | --- |
| Un paso rápido e idempotente que el propio worker de workflow puede hacer | Una actividad local |
| E/S lenta, trabajo intensivo en CPU o un calendario de reintentos largo | Una [actividad](../defining-workflows/activities.md) en cola |
| Su propia flota de workers, cola de tareas o límites de tasa | Una actividad en cola, con [admisión en la cola de tareas](../polyglot/task-queue-admission.md) |
| Varios pasos de actividad en un mismo worker que retiene un recurso local | Una [sesión de worker](./worker-sessions.md) |
| Un valor registrado sin reintentos, timeouts ni heartbeats | Un [efecto secundario](./side-effects.md) |

## Soporte por SDK {#support-by-sdk}

<SdkSupport features="local_activities" />

- **Go:** las actividades locales también se ejecutan en ámbitos de cancelación
  y grupos paralelos.
- **PHP:** `enablePreparedLocalActivities` activa la ruta preparada.
- **TypeScript:** las actividades locales se ejecutan en el ámbito raíz, fuera
  de los combinadores.

Consulta [Qué clase de
actividad](../defining-workflows/activities.md#choosing-a-primitive) para saber
cuándo usar una.
