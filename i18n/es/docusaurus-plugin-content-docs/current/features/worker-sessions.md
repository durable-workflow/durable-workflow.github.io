---
sidebar_position: 24
title: Sesiones de worker
description: Ejecuta una serie de actividades en un mismo worker que retiene un lease de sesión, para memoria de GPU, archivos locales u otro estado local del proceso, con las reglas de lease, admisión y pérdida del titular que aplica el Durable Workflow Server, en los SDK de Go, PHP, Python, Rust y TypeScript.
tags:
  - activities
  - workers
  - affinity
  - operations
keywords:
  - sesiones de worker
  - afinidad de actividades
  - workers con gpu
  - workers con sistema de archivos local
  - sesiones del protocolo de workers
---

import Tabs from '@theme/Tabs';
import TabItem from '@theme/TabItem';
import SdkSupport from '@site/src/components/SdkSupport';

# Sesiones de worker {#worker-sessions}

Una sesión de worker ejecuta una serie de actividades en un mismo worker. Úsala
cuando varios pasos de actividad comparten algo que retiene un único proceso:
un modelo cargado en la memoria de la GPU, archivos descargados en un disco
local o una conexión abierta con un dispositivo. El Server entrega la sesión a
un solo worker a la vez y ofrece las actividades de la sesión solo a ese worker
mientras su lease siga vigente.

Una sesión no hace durable la memoria del proceso. Si se pierde el worker que
la retiene, otro worker puede hacerse cargo de la sesión, y debe reconstruir lo
que retenía el worker perdido.

## Qué registra y aplica el Server {#what-the-server-records-and-enforces}

Un workflow nombra una sesión en cada actividad que deba ejecutarse en ella. El
comando `schedule_activity` lleva un objeto `worker_session`, y el Server lo
registra con las opciones de la actividad:

| Campo | Valor predeterminado | Límite |
| --- | --- | --- |
| `session_id` | Obligatorio | No vacío; único en el namespace. |
| `queue` | La cola de tareas de la actividad | Debe coincidir con la cola de la actividad cuando se fijan ambas. |
| `requirements` | Ninguno | Cadenas de capacidad, como `gpu:nvidia-l4` o `fs:documents`. |
| `lease_seconds` | 120 | Como máximo 86.400. |
| `ttl_seconds` | 1.800 | Como máximo 2.592.000 (30 días). |
| `max_concurrent_activities` | 1 | Como máximo 1.000. |
| `create_if_missing` | `true` | |
| `allow_reacquire_after_failure` | `true` | |

El Server ofrece la actividad de una sesión solo a un worker que:

- usa la versión `1.8` o posterior del protocolo de workers;
- registró la capacidad `worker_sessions` y la marcó como soportada en su
  manifiesto de capacidades;
- sondea la cola de tareas de la sesión;
- enumera cada uno de los requisitos de la sesión en las `capabilities` de su
  registro;
- retiene la sesión, o puede crearla o hacerse cargo de ella.

El enrutamiento por cola va primero, de modo que una sesión nunca mueve una
actividad a otra cola. Cada registro de worker también limita las sesiones que
retiene a la vez con `max_concurrent_worker_sessions`.

### Retener una sesión {#holding-a-session}

Como máximo un worker retiene el lease de una sesión a la vez. El Server cede
el lease a un worker cuando se cumple una de estas condiciones:

- no existe ninguna sesión con ese ID y `create_if_missing` es true. La primera
  actividad admitida la crea;
- el worker ya la retiene;
- el lease de la sesión venció o su titular se perdió, y
  `allow_reacquire_after_failure` es true.

Un worker también puede crear la sesión por sí mismo antes de sondear, con
`POST /api/worker/sessions`. El Server rechaza esa petición con
`worker_not_registered` para un worker que no se ha registrado, y con
`session_queue_mismatch` cuando la cola de la sesión no es la del worker.

El lease de la sesión no sustituye al lease propio de la actividad. Cada
intento sigue teniendo su propio ID de intento, lease, heartbeats, timeouts y
resultado, y un resultado tardío de un intento reemplazado se rechaza igual que
para cualquier actividad.

### Ciclo de vida {#lifecycle}

| Suceso | Efecto |
| --- | --- |
| Una actividad de la sesión envía un heartbeat | Renueva el lease de la sesión y el lease del intento. |
| `POST /api/worker/sessions/{sessionId}/heartbeat` | Renueva el lease de la sesión sin ninguna actividad. |
| `DELETE /api/worker/sessions/{sessionId}` | Cierra la sesión. |
| El lease no se renueva a tiempo | La sesión pasa a `expired`. |
| El registro del titular queda obsoleto o desaparece | La sesión pasa a `orphaned`. |
| Se supera el TTL absoluto | La sesión termina con `ttl_expired`. |

Cerrar una sesión y alcanzar su TTL ponen fin definitivamente a ese ID de
sesión: una actividad posterior en ella nunca empieza, y termina en su timeout
schedule-to-start o schedule-to-close. Da a las actividades de sesión uno de
esos timeouts y usa un ID de sesión nuevo para el trabajo nuevo. Es posible
hacerse cargo de una sesión vencida o huérfana cuando
`allow_reacquire_after_failure` es true. El nuevo titular conserva el TTL
original de la sesión; renovar un lease nunca lo amplía.

El Server comprueba el lease y el TTL de una sesión cuando la lee, de modo que
un estado cambia en la siguiente lectura tras pasar el plazo, no exactamente en
ese instante.

Cuando el Server no puede entregar una sesión a un worker, responde con uno de
estos motivos:

| Motivo | Significado |
| --- | --- |
| `worker_sessions_unavailable` | El worker usa un protocolo anterior a `1.8`. |
| `session_requirements_not_met` | Las capacidades del worker no cubren los requisitos de la sesión. |
| `session_owned_by_another_worker` | Otro worker retiene un lease vigente. |
| `session_missing` | No existe ninguna sesión y `create_if_missing` es false. |
| `session_closed` | La sesión se cerró y no puede reabrirse. |
| `session_reacquire_disallowed` | El titular se perdió y `allow_reacquire_after_failure` es false. |
| `session_activity_limit_exceeded` | La sesión ya ejecuta `max_concurrent_activities` intentos. |
| `worker_session_limit_exceeded` | El worker ya retiene `max_concurrent_worker_sessions` sesiones. |
| `session_not_found`, `session_not_active`, `session_owner_mismatch` | Un heartbeat nombra una sesión que no existe, una que no está activa o una que retiene otro worker. |

### Cancelación y apagado {#cancellation-and-shutdown}

La cancelación del workflow llega a una actividad de una sesión mediante la
respuesta a su heartbeat, igual que para cualquier actividad; retener una
sesión nunca permite a una actividad ignorarla. Un worker debe cerrar las
sesiones que retiene antes de detenerse. Las actividades que siguen en
ejecución terminan, fallan, se cancelan o vencen bajo sus propios leases de
intento.

## Ejecutar actividades en una sesión {#run-activities-in-a-session}

Cada ejemplo descarga un documento y lo convierte en el mismo worker. El
workflow usa una sesión por run, de modo que un run nuevo nunca reutiliza un ID
de sesión que un run anterior cerró.

<Tabs groupId="sdk-language">
<TabItem value="go" label="Go" default>

```go
package documents

import (
	"time"

	dw "go.durable-workflow.com/sdk"
	"go.durable-workflow.com/sdk/worker"
	"go.durable-workflow.com/sdk/workflow"
)

type Job struct {
	ID  string
	URL string
}

var (
	Download = dw.Activity[Job, string]("documents.download")
	Convert  = dw.Activity[string, string]("documents.convert")
)

func convertDocument(ctx workflow.Context, job Job) (string, error) {
	options := workflow.ActivityOptions{
		StartToCloseTimeout:    time.Minute,
		ScheduleToStartTimeout: 5 * time.Minute,
		WorkerSession: &workflow.WorkerSessionOptions{
			ID:           "documents:" + job.ID,
			Requirements: []string{"fs:documents"},
		},
	}
	path, err := workflow.CallActivityWithOptions(ctx, Download, job, options)
	if err != nil {
		return "", err
	}
	return workflow.CallActivityWithOptions(ctx, Convert, path, options)
}

func newWorker(registry *worker.Registry) *worker.Worker {
	return worker.New(registry, worker.Config{
		TaskQueue:           "documents",
		WorkerSessions:      true,
		SessionCapabilities: []string{"fs:documents"},
	})
}
```

Necesita Native 3.62.0 o posterior. Fija `WorkerSessions` en el worker de
actividades y en el worker de workflows. Una actividad puede cerrar su sesión
con `worker.CloseWorkerSession(ctx)`, y una actividad en ejecución cuya sesión
se pierde se detiene con una causa que coincide con
`worker.ErrWorkerSessionLost`. Consulta [Sesiones de
worker](https://go.durable-workflow.com/sdk/worker/#CloseWorkerSession) en la
documentación de Go.

</TabItem>
<TabItem value="php" label="PHP">

```php
<?php

use DurableWorkflow\Attribute\Workflow;
use DurableWorkflow\Worker\WorkerSessionOptions;
use DurableWorkflow\Worker\WorkflowContext;

final class ConvertDocumentWorkflow
{
    #[Workflow('documents.convert-document')]
    public function run(WorkflowContext $context, string $jobId, string $url): string
    {
        $session = new WorkerSessionOptions(sessionId: 'documents:'.$jobId);
        $options = [
            'start_to_close_timeout' => 60,
            'schedule_to_start_timeout' => 300,
            'worker_session' => $session->toWire(),
        ];

        $path = $context->activity('documents.download', [$jobId, $url], $options);

        return $context->activity('documents.convert', [$path], $options);
    }
}
```

Todos los workers de PHP soportan sesiones de worker. Un workflow pasa el array
`toWire()` de la sesión como opción `worker_session` de la actividad.
`Worker::workerSession($options)` devuelve un handle con `create()`, `renew()`
y `close($reason)` para llamadas explícitas al ciclo de vida.

Desde el SDK de PHP 3.63.0, un worker de PHP enumera con `sessionCapabilities`
los requisitos que puede satisfacer, por ejemplo
`new Worker($client, 'documents', sessionCapabilities: ['gpu:nvidia-l4'])`.
Entonces puede retener sesiones cuyos `requirements` estén todos en esa lista.
`maxConcurrentWorkerSessions` limita las sesiones que retiene a la vez y su
valor predeterminado es 10. Los workers de PHP anteriores no registran
capacidades de requisitos, así que solo retienen sesiones sin `requirements`.
Los bridges de Laravel y Symfony leen `worker.session_capabilities` y
`worker.max_concurrent_worker_sessions`.

</TabItem>
<TabItem value="python" label="Python">

```python
from durable_workflow import Worker, WorkerSessionOptions, workflow


@workflow.defn(name="documents.convert-document")
class ConvertDocument:
    def run(self, ctx, job_id, url):
        session = WorkerSessionOptions(
            session_id="documents:" + job_id,
            requirements=("fs:documents",),
        )
        options = dict(
            worker_session=session,
            start_to_close_timeout=60,
            schedule_to_start_timeout=300,
        )
        path = yield ctx.schedule_activity("documents.download", [job_id, url], **options)
        return (yield ctx.schedule_activity("documents.convert", [path], **options))


def build_worker(client, activities):
    return Worker(
        client,
        task_queue="documents",
        workflows=[ConvertDocument],
        activities=activities,
        capabilities=["fs:documents"],
    )
```

Todos los workers de Python soportan sesiones de worker; `capabilities`
enumera los requisitos que satisface y `max_concurrent_worker_sessions` limita
las sesiones que retiene (10 de forma predeterminada).
`worker.worker_session(options)` devuelve un handle con `create()`, `renew()` y
`close(reason)`. Consulta [Sesiones de worker](https://python.durable-workflow.com/guides/activities/#keep-activities-on-one-worker)
en la documentación del SDK de Python para ver una receta que reconstruye el recurso
local tras la pérdida del titular.

</TabItem>
<TabItem value="rust" label="Rust">

```rust
use durable_workflow::{Worker, WorkerSessionOptions, json};

pub fn configure(worker: Worker) -> Worker {
    let mut worker = worker.worker_sessions(true).capabilities(["fs:documents"]);
    worker.register_workflow("documents.convert-document", |ctx, input| async move {
        let job_id = input.get(0).and_then(|value| value.as_str()).unwrap_or_default().to_owned();
        let session = WorkerSessionOptions::new(format!("documents:{job_id}"))
            .requirements(["fs:documents"]);
        let path = ctx
            .activity("documents.download", input.clone())
            .in_worker_session(session.clone())
            .await?;
        ctx.activity("documents.convert", json!([path]))
            .in_worker_session(session)
            .await
    });
    worker
}
```

El worker se adhiere con `Worker::worker_sessions(true)` y enumera los
requisitos que satisface con `capabilities(...)`. Dentro de una actividad,
`ctx.worker_session()` devuelve el handle de la sesión. Las actividades locales
no pueden usar el enrutamiento por sesión. Consulta [Sesiones de
worker](https://rust.durable-workflow.com/durable_workflow/struct.WorkerSessionOptions.html)
en la documentación de Rust.

</TabItem>
<TabItem value="typescript" label="TypeScript">

```ts title="documents.ts"
import { type ActivityImplementation, Worker } from '@durable-workflow/sdk/worker';
import { defineActivity, defineWorkflow, withActivityOptions } from '@durable-workflow/sdk/workflow';

export const download = defineActivity<[jobId: string, url: string], string>('documents.download');
export const convert = defineActivity<[path: string], string>('documents.convert');

export const convertDocument = defineWorkflow('documents.convert-document', async (ctx, jobId: string, url: string) => {
  const options = {
    startToCloseTimeout: 60,
    scheduleToStartTimeout: 300,
    workerSession: { id: `documents:${jobId}`, requirements: ['fs:documents'] },
  };
  const path = await ctx.activity(withActivityOptions(download, options), jobId, url);
  return ctx.activity(withActivityOptions(convert, options), path);
});

export function buildWorker(activities: ActivityImplementation<readonly never[], unknown>[]): Worker {
  return new Worker({
    endpoint: 'http://localhost:8080',
    token: process.env.DW_WORKER_TOKEN,
    taskQueue: 'documents',
    workflows: [convertDocument],
    activities,
    workerSessions: { capabilities: ['fs:documents'] },
  });
}
```

El worker se adhiere con
`workerSessions`: `capabilities` enumera los requisitos que satisface y
`maxConcurrentSessions` limita las sesiones que retiene (10 de forma
predeterminada). Un worker que solo ejecuta el workflow necesita
`workerSessions: true`. Dentro de una actividad,
`ctx.closeWorkerSession(reason)` cierra la sesión. Las actividades locales no
pueden usar el enrutamiento por sesión. Consulta
[`WorkerSessionOptions`](https://typescript.durable-workflow.com/api/sdk/workflow/WorkerSessionOptions/) en la referencia de la API de TypeScript.

</TabItem>
</Tabs>

## Reconstruir el estado tras la pérdida del titular {#rebuild-state-after-holder-loss}

Cuando el titular desaparece a mitad de la secuencia, las actividades que se
estaban ejecutando se comportan como cualquier otra: sus leases vencen, el Server
programa otro intento si su
[política de reintentos](../defining-workflows/activities.md#options) lo
permite y, si no, las hace fallar, y los resultados tardíos se rechazan. Los resultados ya confirmados
se reproducen con replay sin volver a ejecutar la actividad. Después, un nuevo
titular se hace cargo de la sesión y ejecuta las actividades restantes.

Escribe las actividades de sesión de modo que cada una pueda reconstruir el
recurso local a partir de una entrada durable, como el ID del trabajo o una
URL, cuando no esté presente. Usa claves de idempotencia para los efectos
externos que un intento interrumpido podría haber iniciado.

## Inspeccionar sesiones {#inspect-sessions}

`GET /api/worker-sessions` enumera las sesiones del namespace con su estado
(`active`, `closed`, `expired`, `failed` u `orphaned`), titular, cola,
requisitos, plazos de lease y de TTL y motivo de fallo, y
`GET /api/worker-sessions/{sessionId}` describe una. El Server anuncia el
contrato de sesiones en `GET /api/cluster/info`, en
`worker_protocol.server_capabilities.worker_sessions`, y lo publica como
[`worker-sessions-runtime.schema.json`](/platform-protocol-specs/worker-sessions-runtime.schema.json).

## Soporte por SDK {#support-by-sdk}

<SdkSupport features="worker_sessions" />

Un worker de PHP necesita el SDK 3.63.0 o posterior para retener sesiones que
tengan `requirements`.

## Elegir una sesión de worker {#choose-a-worker-session}

Prefiere actividades ordinarias cuando los pasos son independientes, y una sola
actividad más grande cuando toda la operación es un único efecto secundario
atómico. Usa una sesión solo cuando varios pasos de actividad deban compartir un
recurso local del worker y el workflow pueda permitirse reconstruirlo tras
perder un worker. Consulta [Qué clase de
actividad](../defining-workflows/activities.md#choosing-a-primitive) para ver
las demás clases.
