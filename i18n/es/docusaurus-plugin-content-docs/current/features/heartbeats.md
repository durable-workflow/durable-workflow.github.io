---
sidebar_position: 8
title: Heartbeats
description: Informa de que un intento de actividad de larga duración sigue vivo, renueva su lease, registra el progreso y entérate de una cancelación, con las reglas de heartbeat del Durable Workflow Server y los SDK de Go, PHP, Python, Rust y TypeScript.
tags:
  - activities
  - heartbeats
  - timeouts
keywords:
  - heartbeat de actividad
  - timeout de heartbeat
  - progreso de actividad
  - lease de actividad
---

import Tabs from '@theme/Tabs';
import TabItem from '@theme/TabItem';

# Heartbeats {#heartbeats}

Un heartbeat es una llamada que hace una actividad en curso para indicar al
Server que su intento sigue vivo. Renueva el lease del intento, reinicia el
timeout de heartbeat, registra un progreso opcional y devuelve si el intento
debe detenerse. Envía heartbeats desde cualquier actividad que dure más de
unos segundos y dale un timeout de heartbeat, para que un worker caído o
bloqueado se detecte rápido y no al final de un timeout start-to-close largo. El
intento queda entonces consumido, así que define una
[política de reintentos](../defining-workflows/activities.md#options) si otro
worker debe tomar el relevo.

## Qué registra el Server {#what-the-server-records}

Un worker de actividades envía heartbeats con
`POST /api/worker/activity-tasks/{task_id}/heartbeat`. El cuerpo lleva la
barrera del intento de la reclamación (`lease_owner` y
`activity_attempt_id`), además de `registration_token` cuando el registro del
worker devolvió uno, y los campos de progreso opcionales que se describen
[más abajo](#progress-snapshots). El Server rechaza cualquier otro campo con
`422 unsupported_request_field`.

Ante un heartbeat del intento que tiene actualmente la actividad, el Server,
en una sola transacción:

- fija la hora del último heartbeat del intento;
- renueva el lease del intento y el lease de su tarea durante el timeout de
  tarea de actividad, 300 segundos por defecto (`DW_ACTIVITY_TASK_TIMEOUT`).
  Mientras la ejecución está haciendo limpieza tras una solicitud de
  cancelación, cada renovación dura como máximo 10 segundos y nunca va más
  allá del plazo de limpieza;
- mueve el plazo de heartbeat a la hora en que registra el heartbeat más el
  `heartbeat_timeout` de la actividad;
- registra un evento `ActivityHeartbeatRecorded` con el intento, la hora del
  heartbeat, el nuevo vencimiento del lease y el progreso;
- responde con `can_continue: true`, `cancel_requested: false`,
  `heartbeat_recorded: true`, `lease_expires_at` y `last_heartbeat_at`.

Un heartbeat nunca mueve el plazo start-to-close ni el schedule-to-close, así
que un intento no puede durar más por enviar heartbeats. Cada heartbeat
aceptado añade un evento al historial de la ejecución, así que envía
heartbeats con una cadencia fija y no en un bucle cerrado.

Cuando el intento no puede continuar, el Server no registra nada y responde
con `can_continue: false` y un `reason`. `cancel_requested` es `true` cuando la
actividad debe detenerse por una cancelación, por ejemplo con el motivo
`run_cancelled`, `run_terminated`, `activity_cancelled` o `task_cancelled`.
Una ejecución cerrada, un intento cerrado o reemplazado y un lease vencido dan
motivos como `run_closed`, `attempt_closed`, `stale_attempt` y
`lease_expired`. Un heartbeat de un propietario de lease que ya no tiene el
intento se rechaza con `409`, por ejemplo con `lease_owner_mismatch` o
`stale_attempt`. Un heartbeat tardío nunca recupera un lease que ha vencido.

## Enviar heartbeats {#send-heartbeats}

Cada ejemplo importa una lista de fragmentos, envía un heartbeat después de
cada fragmento con el progreso hasta ese momento y se detiene cuando el Server
indica que el intento no puede continuar.

<Tabs groupId="sdk-language">
<TabItem value="go" label="Go" default>

```go
package imports

import (
	"context"

	"go.durable-workflow.com/sdk/worker"
)

type ImportInput struct {
	Chunks []string
}

func storeChunk(ctx context.Context, chunk string) error {
	// Write the chunk to the destination, idempotently.
	return nil
}

func importChunks(ctx context.Context, input ImportInput) (int, error) {
	total := float64(len(input.Chunks))
	for index, chunk := range input.Chunks {
		if err := storeChunk(ctx, chunk); err != nil {
			return 0, err
		}
		done := float64(index + 1)
		if err := worker.RecordActivityHeartbeat(ctx, worker.ActivityProgress{
			Message: "importing",
			Current: &done,
			Total:   &total,
			Unit:    "chunks",
		}); err != nil {
			return 0, err
		}
	}
	return len(input.Chunks), nil
}
```

`worker.RecordActivityHeartbeat` espera la respuesta del Server. Cuando el
Server cancela el intento, el contexto de la actividad termina y
`context.Cause(ctx)` es `worker.ErrActivityCancelled`; pasa `ctx` a las
llamadas que hace la actividad para que también se detengan. Consulta
[Actividades en Go](https://go.durable-workflow.com/sdk/worker/#RecordActivityHeartbeat).

</TabItem>
<TabItem value="php" label="PHP">

```php
<?php

use DurableWorkflow\Attribute\Activity;
use DurableWorkflow\Worker\ActivityContext;

final class ImportActivities
{
    #[Activity('imports.import-chunks')]
    public function importChunks(ActivityContext $context, array $chunks): int
    {
        foreach ($chunks as $index => $chunk) {
            $this->storeChunk($chunk);
            $context->heartbeat(['chunks_done' => $index + 1, 'chunks_total' => count($chunks)]);
        }

        return count($chunks);
    }

    private function storeChunk(string $chunk): void
    {
        // Write the chunk to the destination, idempotently.
    }
}
```

`heartbeat()` envía su array como los `details` del progreso. Lanza
`ActivityCancelled` cuando el Server responde que el intento debe detenerse;
deja que se propague. Consulta
[Heartbeats de actividad en PHP](https://php.durable-workflow.com/build/failures-retries/#heartbeat-long-attempts).

</TabItem>
<TabItem value="python" label="Python">

```python
from durable_workflow import activity


async def store_chunk(chunk):
    """Write the chunk to the destination, idempotently."""


@activity.defn(name="imports.import-chunks")
async def import_chunks(chunks):
    ctx = activity.context()
    for index, chunk in enumerate(chunks):
        await store_chunk(chunk)
        await ctx.heartbeat({"chunks_done": index + 1, "chunks_total": len(chunks)})
    return len(chunks)
```

`heartbeat()` envía su diccionario como los `details` del progreso. Lanza
`ActivityCancelled` ante una cancelación y `ActivityWorkerLost` cuando el
intento ha perdido su autoridad; deja que ambos se propaguen. Una actividad
síncrona usa `ctx.heartbeat_sync()`. Consulta
[Peticiones de heartbeat en Python](https://python.durable-workflow.com/guides/activities/#long-activities).

</TabItem>
<TabItem value="rust" label="Rust">

```rust
use durable_workflow::{json, ActivityError, Value, Worker};

async fn store_chunk(_chunk: &Value) -> durable_workflow::Result<()> {
    // Write the chunk to the destination, idempotently.
    Ok(())
}

pub fn register(worker: &mut Worker) {
    worker.register_activity("imports.import-chunks", |ctx, input| async move {
        let chunks = input.get(0).and_then(Value::as_array).cloned().unwrap_or_default();
        for (index, chunk) in chunks.iter().enumerate() {
            store_chunk(chunk).await?;
            let response = ctx
                .heartbeat(json!({"chunks_done": index + 1, "chunks_total": chunks.len()}))
                .await?;
            if response.should_stop() {
                return Err(ActivityError::new("ImportStopped", "the Server stopped this attempt").into());
            }
        }
        Ok(json!(chunks.len()))
    });
}
```

`heartbeat()` envía su valor como los `details` del progreso y devuelve la
respuesta del Server. `should_stop()` es verdadero cuando la respuesta tiene
`cancel_requested` o `can_continue: false`. Consulta
[Heartbeats de actividad en Rust](https://rust.durable-workflow.com/durable_workflow/guide/activities/index.html#go-on-where-the-last-attempt-stopped).

</TabItem>
<TabItem value="typescript" label="TypeScript">

```ts title="import-chunks.ts"
import { defineActivity } from '@durable-workflow/sdk/workflow';
import { implementActivity } from '@durable-workflow/sdk/worker';

export const importChunks = defineActivity<[chunks: string[]], number>('imports.import-chunks', {
  startToCloseTimeout: 3_600,
  heartbeatTimeout: 30,
  retryPolicy: { maxAttempts: 5, backoffSeconds: [1, 5, 30] },
});

async function storeChunk(chunk: string, signal: AbortSignal): Promise<void> {
  // Write the chunk to the destination, idempotently, and stop when signal aborts.
  signal.throwIfAborted();
}

export const importChunksActivity = implementActivity(importChunks, async (ctx, chunks) => {
  for (const [index, chunk] of chunks.entries()) {
    await storeChunk(chunk, ctx.signal);
    await ctx.heartbeat({ message: 'importing', current: index + 1, total: chunks.length, unit: 'chunks' });
    ctx.signal.throwIfAborted();
  }
  return chunks.length;
});
```

Cuando el Server responde que el intento debe detenerse, `ctx.signal` se
aborta con un motivo `ActivityStopped`. Consulta
[`ctx.heartbeat()`](https://typescript.durable-workflow.com/api/sdk/worker/ActivityContext/#heartbeat).

</TabItem>
</Tabs>

## Elegir una cadencia {#heartbeat-cadence-and-receipts}

El primer plazo de heartbeat empieza cuando el Server cede el intento en
lease, antes de que el worker reciba la tarea y antes de que se ejecute el
código de la actividad. Cada heartbeat aceptado fija el siguiente plazo en la
hora en que el Server lo registró más `heartbeat_timeout`. Enviar la petición
o recibir su respuesta no abre una ventana nueva, así que la latencia de la
petición, los reintentos de transporte y las pausas del worker consumen la
ventana. Si no llega ningún heartbeat a tiempo, el Server hace fallar el
intento por timeout con el tipo `heartbeat` y lo reintenta según la política
de reintentos de la actividad; consulta
[Timeout heartbeat](./timeouts.md#heartbeat-timeout).

Elige una cadencia holgadamente dentro del timeout y acota el trabajo entre
dos heartbeats. Con un timeout de 30 segundos, un heartbeat cada 10 segundos
puede funcionar si cada fragmento de trabajo, más la petición y sus
reintentos, cabe en el tiempo restante. Mide esos retrasos y deja margen. No
hay ningún heartbeat de progreso automático ni agrupación: la actividad envía
cada heartbeat ella misma. Los heartbeats de registro del worker y los
heartbeats de tareas de workflow no mantienen viva una actividad.

Una actividad se entera de una cancelación por la respuesta a un heartbeat,
así que una que nunca envía heartbeats se ejecuta hasta que retorna, y el
Server rechaza entonces su resultado tardío. Una única llamada bloqueante
necesita un helper que envíe heartbeats mientras se ejecuta; da a la llamada
su propio plazo y detén el helper cuando la llamada retorne. Los workers de
Python pueden seguir la
[receta del hilo auxiliar](https://python.durable-workflow.com/guides/activities/#one-long-blocking-call).

## Instantáneas de progreso {#progress-snapshots}

Un heartbeat puede llevar una instantánea de progreso en el nivel superior de
su cuerpo. El Server comprueba cada campo que recibe:

| Campo | Tipo |
| --- | --- |
| `message` | Cadena |
| `current` | Número finito |
| `total` | Número finito |
| `unit` | Cadena |
| `details` | Objeto o array JSON |

Cualquier otro valor se rechaza con `422 invalid_heartbeat_progress`. El
Server almacena la instantánea en `ActivityHeartbeatRecorded` bajo
`progress`, y Waterline y las exportaciones del historial muestran la más
reciente para la actividad y su intento.

El `worker.ActivityProgress` del SDK de Go y las opciones de heartbeat del SDK
de TypeScript fijan los cinco campos. Los SDK de PHP, Python y Rust envían lo
que pasas a `heartbeat()` como `details`. Mantén las instantáneas pequeñas y
pensadas para personas, como `2 of 5 chunks`; un heartbeat no es un flujo de
logs.

## Reanudar desde el último heartbeat {#acknowledged-checkpoint}

Un intento reintentado puede continuar donde se detuvo el anterior. Cuando un
worker declara la capacidad `activity_heartbeat_resume`, el Server incluye
`last_heartbeat_details` y `last_heartbeat_at` en la reclamación de cada
intento de reintento: los `details` del heartbeat más reciente que registró
cualquier intento anterior de la misma actividad.

| SDK | Leer el último heartbeat en un reintento |
| --- | --- |
| Go | `worker.LastActivityHeartbeat(ctx)`, que devuelve nil sin un heartbeat registrado, y `worker.ErrActivityHeartbeatResumeUnavailable` cuando el claim no puede transportar uno, como en una actividad local |
| PHP | `$context->lastHeartbeatCheckpoint()`, que devuelve `null` si no hay ningún heartbeat registrado |
| Python | `ctx.last_heartbeat_checkpoint()`, que devuelve `None` si no hay ningún heartbeat registrado |
| Rust | `ctx.last_heartbeat_checkpoint()`, que devuelve `Ok(None)` si no hay ningún heartbeat registrado |
| TypeScript | `ctx.lastHeartbeatCheckpoint()`, que devuelve `null` si no hay ningún heartbeat registrado y lanza `ActivityHeartbeatResumeUnavailable` cuando el claim no puede transportar uno, como en una actividad local |

Un heartbeat cuya respuesta el worker nunca recibió puede haberse registrado
o no, así que reanuda a partir de lo que dice la reclamación, no de lo que el
intento anterior creía haber enviado. Los details del heartbeat solo registran
el progreso propio de la actividad: una operación externa tiene su
propio punto de confirmación, así que reutiliza una clave de idempotencia
estable y comprueba el justificante del proveedor antes de repetirla. Cuando
una operación externa necesite propiedad exclusiva, haz que el proveedor
rechace los tokens de barrera obsoletos. Consulta
[reintentos de actividades e idempotencia](../constraints/execution-guarantees.md#activity-execution-is-at-least-once).
