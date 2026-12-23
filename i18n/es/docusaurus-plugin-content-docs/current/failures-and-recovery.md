---
sidebar_position: 11
title: Fallos y recuperación
description: Cómo registra el Durable Workflow Server los fallos de actividades, los reintentos, los timeouts y los fallos de tareas de workflow, cómo los comunica cada SDK al código de workflow y cómo recuperarse con repair y redrive.
tags:
  - failures
  - recovery
  - operations
keywords:
  - fallos de workflows
  - excepción no reintentable
  - recuperación de workflows
  - redrive
  - repair
---

import Tabs from '@theme/Tabs';
import TabItem from '@theme/TabItem';

# Fallos y recuperación {#failures-and-recovery}

Antes de analizar un fallo, ten presente el contrato de ejecución:

- las tareas de workflow se recuperan reproduciendo con replay el historial
  confirmado;
- una actividad solo vuelve a ejecutarse mientras a su política de reintentos le
  queden intentos, y
  [sin una política tiene uno solo](./defining-workflows/activities.md#options);
- un lease vencido no prueba que el worker anterior nunca ejecutara el efecto
  secundario.

[Garantías de ejecución e idempotencia](./constraints/execution-guarantees.md)
da la semántica precisa de los reintentos, la reentrega y los resultados
durables.

## Qué registra el Server {#what-the-server-records}

El Server distingue los fallos según dónde ocurren, y cada tipo tiene un efecto
distinto sobre el run:

| Fallo | Qué registra el Server | Efecto sobre el run |
| --- | --- | --- |
| Un intento de actividad falla y su política de reintentos permite otro | `ActivityRetryScheduled`, y un nuevo intento tras la espera entre reintentos | Ninguno. El workflow sigue esperando la misma actividad. |
| Falla el último intento permitido, o el fallo no es reintentable | `ActivityFailed` con el tipo, el mensaje, el indicador `non_retryable` y la `failure_category` del fallo | El código de workflow recibe el fallo y puede manejarlo. |
| Una actividad agota su timeout | `ActivityTimedOut` con su `timeout_kind` | Lo mismo que un fallo, tras los reintentos. |
| Se pierde un worker mientras ejecuta una actividad | Lo mismo que un intento fallido, con `failure_reason: lease_expired` | Ninguno si quedan intentos. Si no, el código de workflow recibe el fallo. |
| El código de workflow lanza o devuelve un error que no maneja | `WorkflowFailed` | El run se cierra como `failed`. |
| Un worker no puede ejecutar la tarea de workflow, por ejemplo porque el código ya no coincide con el historial | Una tarea de workflow fallida, a menudo marcada como `replay_blocked` | El run sigue abierto. Despliega código que pueda hacer su replay y después [repara el run](./features/versioning.md#blocked-run). |
| Vence el plazo de ejecución o de run | `WorkflowTimedOut` con `timeout_kind` `execution_timeout` o `run_timeout` | El run se cierra como `failed` con `closed_reason: timed_out`. |
| Un límite estructural detiene el run | `WorkflowFailed` con un fallo de límite estructural | El run se cierra como `failed`. |

Un run fallido nunca se reabre y el Server nunca reintenta por su cuenta un
workflow completo. Para continuar el trabajo, haz [redrive](#redrive) del run
fallido o inicia uno nuevo.

## Manejo de excepciones {#handling-exceptions}

Un fallo de actividad llega al código de workflow solo después de agotarse su
política de reintentos, o de inmediato cuando el fallo no es reintentable. Cada
ejemplo captura el fallo de una actividad `orders.charge` y se ramifica según
su tipo portable.

<Tabs groupId="sdk-language">
<TabItem value="go" label="Go" default>

```go
package orders

import (
	dw "go.durable-workflow.com/sdk"
	"go.durable-workflow.com/sdk/workflow"
)

var Charge = dw.Activity[string, string]("orders.charge")

func chargeOrder(ctx workflow.Context, orderID string) (string, error) {
	receipt, err := workflow.CallActivity(ctx, Charge, orderID)
	if dw.IsApplicationErrorType(err, "payments.card_declined") {
		return "declined", nil
	}
	return receipt, err
}
```

Un fallo de actividad es un `*dw.ActivityError`. Su `Cause` es el
`*dw.ApplicationError` que devolvió la actividad, con su `Type`, su `Message`,
su indicador `NonRetryable` y sus `Details`; `TimeoutKind` se fija para un
timeout y `Causes` contiene una cadena de causas. Un fallo de workflow hijo es
un `*dw.ChildWorkflowError`. Consulta
[Errores](https://go.durable-workflow.com/sdk/#ActivityError) en la
documentación de Go.

</TabItem>
<TabItem value="php" label="PHP">

```php
<?php

use DurableWorkflow\Attribute\Workflow;
use DurableWorkflow\Exception\ActivityFailed;
use DurableWorkflow\Worker\WorkflowContext;

final class ChargeOrderWorkflow
{
    #[Workflow('orders.charge-order')]
    public function run(WorkflowContext $context, string $orderId): string
    {
        try {
            return $context->activity('orders.charge', [$orderId]);
        } catch (ActivityFailed $failure) {
            if ($failure->failureType === 'payments.card_declined') {
                return 'declined';
            }

            throw $failure;
        }
    }
}
```

Un fallo de actividad es un `ActivityFailed` con `activityType`,
`failureType`, `nonRetryable` y `causes()`; un timeout es un
`ActivityTimedOut` con su `ActivityTimeoutKind`. Un fallo de workflow hijo es
un `ChildWorkflowFailed`. Las llamadas del cliente lanzan `WorkflowFailed`,
`WorkflowCancelled`, `WorkflowTerminated` o `WorkflowTimedOut` para un run
cerrado, y `ServerException` o `TransportException` para una petición
rechazada o fallida.

</TabItem>
<TabItem value="python" label="Python">

```python
from durable_workflow import ActivityFailed, workflow


@workflow.defn(name="orders.charge-order")
class ChargeOrder:
    def run(self, ctx, order_id):
        try:
            return (yield ctx.schedule_activity("orders.charge", [order_id]))
        except ActivityFailed as failure:
            if failure.exception_type == "payments.card_declined":
                return "declined"
            raise
```

Un fallo de actividad es un `ActivityFailed` con `activity_type`,
`exception_type`, `non_retryable`, `failure_category` y `causes`.
`ActivityCancelled` y `WorkflowCancelled` derivan de `BaseException`, de modo
que un `except Exception` amplio no se traga una cancelación. Las llamadas del
cliente lanzan `WorkflowFailed` para un run fallido. Consulta
[Manejo de errores](https://python.durable-workflow.com/guides/errors/) en la documentación del SDK de
Python.

</TabItem>
<TabItem value="rust" label="Rust">

```rust
use durable_workflow::{Error, Worker, json};

pub fn configure(mut worker: Worker) -> Worker {
    worker.register_workflow("orders.charge-order", |ctx, input| async move {
        match ctx.activity("orders.charge", input).await {
            Err(Error::ActivityFailed(failure))
                if failure.exception_type.as_deref() == Some("payments.card_declined") =>
            {
                Ok(json!("declined"))
            }
            result => result,
        }
    });
    worker
}
```

Un fallo de actividad es `Error::ActivityFailed` con un `ActivityFailure` que
lleva `exception_type`, `non_retryable`, `timeout_kind`, `failure_category` y
`causes()`. Los resultados de cierre de un workflow son `Error::WorkflowFailed`,
`Error::WorkflowCancelled`, `Error::WorkflowTerminated` y
`Error::WorkflowTimedOut`. Consulta [Causas de fallos de
actividad](https://rust.durable-workflow.com/durable_workflow/guide/errors/index.html#tell-the-workflow-the-cause)
en la documentación de Rust.

</TabItem>
<TabItem value="typescript" label="TypeScript">

```ts title="charge-order.ts"
import { ActivityFailure, defineActivity, defineWorkflow } from '@durable-workflow/sdk/workflow';

const charge = defineActivity<[orderId: string], string>('orders.charge', { startToCloseTimeout: 30 });

export const chargeOrder = defineWorkflow('orders.charge-order', async (ctx, orderId: string) => {
  try {
    return await ctx.activity(charge, orderId);
  } catch (error) {
    if (error instanceof ActivityFailure && error.failureType === 'payments.card_declined') {
      return 'declined';
    }
    throw error;
  }
});
```

Un fallo de actividad es un `ActivityFailure` con `activityType`,
`failureType`, `nonRetryable`, `details` y `timeoutKind`. Un fallo de workflow
hijo es un `ChildWorkflowFailure`, y un ámbito cancelado lanza
`CancelledError`. Consulta [`WorkflowFailedError`](https://typescript.durable-workflow.com/api/sdk/client/WorkflowFailedError/) en la referencia de la API de TypeScript.

</TabItem>
</Tabs>

Una actividad informa de que un fallo no es reintentable lanzando el fallo de
aplicación de su SDK con el indicador de no reintentable activado, o bien un
workflow puede enumerar el tipo del fallo en los `non_retryable_error_types` de
la actividad. Consulta
[Clasificar un fallo entre SDK](./defining-workflows/activities.md#portable-activity-failures)
para ver el lado de la actividad en cada SDK.

## Reintentos de actividades {#activity-retries}

El Server guarda la política de reintentos de cada actividad, tomada como
instantánea cuando se programa la actividad: `max_attempts`, los
`backoff_seconds` entre intentos y los `non_retryable_error_types`, junto con
los timeouts de la actividad. Un despliegue posterior no cambia la política de
una actividad que ya está programada. Las esperas durables entre reintentos
tienen una resolución de segundos enteros, y un reintento pasa a ser apto tras
su espera, de modo que la latencia de la cola y la carga de los workers pueden
hacer que empiece más tarde. Consulta
[Opciones de actividad](./defining-workflows/activities.md#options) para ver los valores
predeterminados y los nombres de opción de cada SDK.

Para un presupuesto de intentos compartido entre workflows y colas, combina los
límites de reintentos con los
[slots de los workers y un breaker de la aplicación](./polyglot/task-queue-admission.md#retry-load-and-downstream-budgets).

### Identidad de la ejecución de actividad e idempotencia {#activity-execution-identity}

Un fallo, un timeout o la pérdida de un worker consumen cada uno un intento, y el
Server inicia otro mientras la política de reintentos lo permita. El intento
anterior puede haber hecho ya su trabajo, y su informe puede llegar tarde.

- `activity_execution_id` identifica la actividad lógica a través de los
  reintentos. Un [redrive](#redrive) le da a la actividad un ID nuevo. Úsalo como
  clave de idempotencia predeterminada para los efectos externos.
- `activity_attempt_id` identifica un intento. Úsalo solo cuando un sistema
  posterior deba distinguir los intentos.
- El Server rechaza una finalización o un fallo de un intento reemplazado. Ese
  rechazo no significa que el efecto externo del intento no haya ocurrido.

Cuando investigues una finalización tardía, confía en el historial del Server
para saber qué intento ganó, y comprueba el sistema externo por su clave de
idempotencia antes de reintentar nada a mano.

## Timeouts de workflow {#workflow-timeout-enforcement}

Un run iniciado con un timeout de ejecución o un timeout de run registra un
plazo. El plazo de ejecución cubre el workflow completo, a través de
continue-as-new; el plazo de run vuelve a empezar con cada run. Cuando vence un
plazo, el Server cierra el run en una sola transacción: cancela las actividades
y los temporizadores abiertos con `ActivityCancelled` y `TimerCancelled`,
registra un fallo de timeout y un evento `WorkflowTimedOut`, pasa el run a
`failed` con `closed_reason: timed_out` y notifica a un padre que esté
esperando. Un run que espera una actividad o un temporizador cuando vence su
plazo lo cierra la pasada de mantenimiento del Server. Consulta
[Timeouts](./features/timeouts.md).

## Proceso de recuperación {#recovery-process}

Primero inspecciona el estado durable del run y la política de reintentos de la
actividad que falla. Un fallo de actividad que agotó sus intentos ya ha llegado
al código de workflow y, si el código de workflow no lo manejó, el run está
cerrado. Desplegar una corrección no lo reabre.

Solo puedes corregir el código mientras un run espera si a su actividad aún le
quedan intentos y tiempo. Para un run que sigue esperando una actividad
reintentable:

1. Localiza la actividad que falla y su error en el historial del run y en los
   logs del worker.
2. Corrige la causa y despliega los workers corregidos.
3. Deja que el siguiente reintento apto se ejecute en un worker corregido.
   Repair recupera el transporte de tareas perdido; no añade intentos.
4. Comprueba el resultado durable en Waterline, la exportación del historial o
   la API del Server, en lugar de en una línea del log de un worker.

Para un run fallido y cerrado, conserva su historial y concilia sus efectos
externos antes de decidir qué hacer. Usa [redrive](#redrive) cuando un fallo de
actividad no capturado o un límite estructural terminó el run y la definición
del workflow no ha cambiado; en caso contrario, inicia un workflow nuevo.

## Repair {#repair}

Repair recupera un run cuyo transporte de tareas se perdió o cuya tarea de
workflow está bloqueada, sin cambiar su historial. Envía
`POST /api/workflows/{workflowId}/repair` para el run actual, o
`POST /api/workflows/{workflowId}/runs/{runId}/repair` para un run
seleccionado, con un `request_id` opcional. Para un run abierto, el Server:

- reintenta una tarea de workflow bloqueada en el replay, para que un worker
  corregido pueda reclamarla, y responde `repair_dispatched`;
- vuelve a despachar la tarea cuando el run la necesita, y responde
  `repair_dispatched`;
- registra `repair_not_needed` en cualquier otro caso.

Después de revertir un despliegue, repara los runs bloqueados. No continúan por
sí solos. Consulta [Cuando una ejecución no puede seguir el código
nuevo](./features/versioning.md#blocked-run).

Un repair de un run cerrado se registra como rechazado con `run_not_active`, y
la ruta de run seleccionado rechaza un run que no es el actual con
`409 historical_run_command_rejected`.

La pasada de mantenimiento del Server también ejecuta repair cada minuto:
vuelve a despachar las tareas atrasadas, devuelve los leases vencidos de las
tareas de workflow, resuelve los leases vencidos de las actividades según su
política de reintentos, crea una tarea de workflow que falta, cierra los runs
cuyo plazo venció y aplica los plazos de las actividades. `GET /api/system/repair` muestra la política y los
candidatos actuales, y `POST /api/system/repair/pass` ejecuta una pasada de
inmediato.

| Superficie | Llamada |
| --- | --- |
| CLI | `dw workflow:repair <workflow-id>` |
| Go SDK | `handle.Repair(ctx)` para el run que selecciona el handle, que devuelve un `client.RepairReceipt` cuyo `Outcome` es `client.RepairDispatched` o `client.RepairNotNeeded` |
| PHP SDK | `Client::repairWorkflow($workflowId, $runId)` |
| Python SDK | `await client.repair_workflow(workflow_id)`, para el run actual |
| Rust SDK | `client.repair_workflow(workflow_id)` para el run actual, `client.repair_workflow_run(workflow_id, run_id)` para un run seleccionado |
| TypeScript SDK | `handle.repair()` para el run que selecciona el handle, o para el run actual cuando el handle no tiene ID de run; devuelve un `RepairReceipt` cuyo `outcome` es `repair_dispatched` o `repair_not_needed` |

## Rechazo de entrada y recuperación {#service-entry-recovery}

Cuando un worker no puede decodificar la entrada registrada de un run en los
parámetros del workflow, informa de `workflow_entry_arguments_mismatch` antes
de que se ejecute ningún código de workflow. El Server conserva la tarea de
workflow fallida como `replay_blocked`, con
`replay_blocked_reason: worker_reported_replay_failure`, y no crea otro
intento. El run sigue abierto, con su entrada, su historial y sus plazos sin
cambios. Un error lanzado por código de workflow que sí llegó a empezar es
distinto: puede hacer fallar el run.

Para recuperarte:

1. Lee el run con `GET /api/workflows/{workflowId}/runs/{runId}/debug`.
   Confirma que `latest_workflow_task_failure.reason` es
   `workflow_entry_arguments_mismatch` y que el run sigue abierto.
2. Despliega código que acepte los argumentos registrados. Conserva los ID de
   workflow y de run, el namespace, la cola, la compatibilidad de build, el
   historial y los plazos. Nunca edites la entrada almacenada.
3. Confirma que un worker apto ejecuta el código corregido; consulta [Cuando una
   ejecución no puede seguir el código
   nuevo](./features/versioning.md#blocked-run).
4. Haz [repair](#repair) del run seleccionado.
5. Comprueba que el run se reanuda con su entrada registrada y registra su
   resultado una sola vez. Si el código nuevo sigue rechazando la entrada, lee
   el nuevo rechazo en lugar de volver a hacer repair.

Consulta [Cuando una ejecución no puede seguir el código
nuevo](./features/versioning.md#blocked-run).

## Hacer redrive de un run fallido {#redrive}

Redrive continúa un run fallido en un run nuevo de la misma instancia de
workflow. El run nuevo reutiliza los resultados registrados de los pasos que se
completaron antes del fallo y vuelve a ejecutar el resto del workflow. Úsalo
después de corregir la causa, para que el trabajo completado, como un pago o un
correo electrónico, no se repita.

El run fallido sigue cerrado y sin cambios. El run nuevo, llamado sucesor,
recibe el siguiente número de run y pasa a ser el run actual de la instancia.
Su `continued_from_run_id` nombra el run fallido, y su evento
`WorkflowStarted` registra `recovery_kind: redrive` y `resume_step_sequence`,
el paso en el que se reanuda la ejecución.

El sucesor reproduce con replay el código de workflow desde el principio:

- Una actividad, una actividad local o un workflow hijo que se completó en el
  run fallido, incluso tras reintentos, devuelve su resultado registrado sin
  volver a ejecutarse.
- Un efecto secundario o un marcador de versión anterior al paso fallido
  devuelve su valor registrado.
- Un temporizador simple que se disparó antes del paso fallido se registra
  como disparado, y no se vuelve a esperar.
- Una señal que el workflow esperó y un fallo de actividad que capturó se
  reproducen con replay tal como se registraron.
- Si el fallo o el timeout de una actividad terminó el run, esa actividad se
  programa de nuevo como una nueva ejecución de actividad, con intentos nuevos
  según la política de reintentos del workflow.
- Si un límite estructural terminó el run, el sucesor se reanuda en el paso al
  que el código de workflow nunca llegó.
- Los memos y los atributos de búsqueda se trasladan, tanto los fijados al
  iniciarse el run como los que el código de workflow escribió antes del paso
  fallido.
- El sucesor conserva el plazo de ejecución del run fallido. Su timeout de run
  vuelve a empezar.
- Cada paso reutilizado lleva `reused_from_run_id` y `reused_recorded_at`, de
  modo que se puede volver a hacer redrive de un sucesor y cada paso se
  reutiliza una sola vez.

### Solicitar un redrive {#request-a-redrive}

Envía `POST /api/workflows/{workflowId}/runs/{runId}/redrive` con un
`request_id` opcional de como máximo 191 caracteres. Un redrive aceptado
devuelve el ID de run del sucesor y `resume_step_sequence`. Un redrive
rechazado devuelve un `reason` y no cambia nada. Hacer redrive de un run del
que ya se hizo redrive devuelve el sucesor existente. Un `request_id` que ya
usó un redrive anterior de la misma instancia se rechaza con
`request_id_already_used`. La forma en la CLI es
`dw workflow:redrive <workflow-id> <run-id> --request-id <id>`.

<Tabs groupId="sdk-language">
<TabItem value="go" label="Go" default>

```go
package orders

import (
	"context"

	"go.durable-workflow.com/sdk/client"
)

func redrive(ctx context.Context, sdk *client.Client, workflowID, failedRunID string) (string, error) {
	failed, err := client.SelectRun[string](sdk, workflowID, failedRunID)
	if err != nil {
		return "", err
	}
	successor, _, err := failed.Redrive(ctx, client.RedriveOptions{RequestID: "incident-42"})
	if err != nil {
		return "", err
	}
	return successor.RunID, nil
}
```

El Server compara las definiciones por revisión, de modo que el run debe haber
empezado a partir de un workflow registrado con
`worker.WorkflowRegistrationOptions.Revision`, y los workers de su cola deben
seguir registrando esa revisión. Consulta
[Redrive](https://go.durable-workflow.com/sdk/client/#Handle.Redrive) en la
documentación de Go.

</TabItem>
<TabItem value="php" label="PHP">

```php
<?php

use DurableWorkflow\Client;

function redrive(Client $client, string $workflowId, string $failedRunId): string
{
    $result = $client->redriveWorkflow($workflowId, $failedRunId, 'incident-42');

    return $result['run_id'];
}
```

Los workers de PHP informan automáticamente de una huella de definición para
cada workflow.

</TabItem>
<TabItem value="python" label="Python">

```python
async def redrive(client, workflow_id, failed_run_id):
    result = await client.redrive_workflow(workflow_id, failed_run_id, request_id="incident-42")
    return result.run_id
```

`handle.redrive(request_id=...)` hace redrive del run que selecciona un
handle. Los workers de Python informan automáticamente de una huella de
definición para cada workflow.

</TabItem>
<TabItem value="rust" label="Rust">

```rust
use durable_workflow::{Client, Result};

pub async fn redrive(client: &Client, workflow_id: &str, failed_run_id: &str) -> Result<String> {
    let result = client
        .redrive_workflow_run(workflow_id, failed_run_id, Some("incident-42"))
        .await?;
    Ok(result.run_id)
}
```

`handle.redrive(request_id)` hace redrive del run que selecciona un handle.
Llama a `Worker::set_workflow_definition_sources()` para cada workflow del que
quieras poder hacer redrive; un workflow registrado sin identidad de código
fuente sigue ejecutándose, pero el Server se niega a hacer redrive de él.

</TabItem>
<TabItem value="typescript" label="TypeScript">

```ts title="redrive.ts"
import type { Client } from '@durable-workflow/sdk/client';

export async function redrive(client: Client, workflowId: string, failedRunId: string): Promise<string> {
  const receipt = await client.handle(workflowId, failedRunId).redrive({ requestId: 'incident-42' });
  return receipt.runId;
}
```

El Server compara las definiciones por revisión, así que el run debe haberse
iniciado desde un workflow definido con `defineWorkflow(name, run, { revision })`,
y los workers de su cola deben seguir registrando esa revisión. Un workflow
definido sin revisión sigue ejecutándose, pero el Server se niega a hacer
redrive de él. Consulta [`handle.redrive()`](https://typescript.durable-workflow.com/api/sdk/client/WorkflowHandle/#redrive)
en la referencia de la API de TypeScript.

</TabItem>
</Tabs>

### Redrive sobre código de workflow corregido {#redrive-corrected-definition}

Redrive ejecuta el sucesor con la misma definición de workflow que el run
fallido. Cuando el código de workflow lanzó un error, el mismo código volvería
a lanzarlo en el mismo paso, de modo que el Server rechaza el redrive con
`workflow_code_failure_requires_corrected_definition`. Cuando los workers de la
cola del run informan de una huella de definición distinta de la registrada al
inicio, rechaza con `workflow_definition_unavailable_or_changed`. El Server no
tiene ninguna opción para hacer redrive sobre código de workflow modificado.

Corrige el código de las actividades, la configuración o los sistemas
posteriores y luego haz redrive. Para una corrección que deba cambiar el código
de workflow, conserva el historial del run fallido, concilia sus efectos e
inicia un workflow nuevo con el código corregido.

### Cuándo se puede hacer redrive de un run fallido {#redrive-eligibility}

El Server acepta un redrive cuando se cumplen todas estas condiciones:

- el run es el run actual de la instancia y su estado es `failed`;
- un fallo o un timeout de actividad que el código de workflow no capturó, o un
  límite estructural, terminó el run. Un fallo del código de workflow o un
  timeout de workflow se rechazan;
- el sucesor puede reproducir cada paso anterior al paso fallido a partir de su
  registro: una actividad, una actividad local o un workflow hijo completados,
  solos o en un grupo paralelo terminado; un fallo de actividad que el código
  de workflow capturó; un efecto secundario; un marcador de versión; un upsert
  de memo o de atributo de búsqueda; una señal que el workflow esperó; o un
  temporizador simple disparado;
- la actividad fallida no estaba en un grupo paralelo y el run no tiene
  workflow padre;
- el plazo de ejecución no ha vencido;
- la huella de definición de workflow registrada al inicio coincide con la que
  informan los workers de la cola del run.

Un rechazo nombra la primera regla que no se cumplió:

| Motivo | Significado |
| --- | --- |
| `run_not_failed` | El run no está en el estado `failed`. |
| `source_run_not_current` | Existe un run más reciente de la instancia. |
| `workflow_code_failure_requires_corrected_definition` | El código de workflow lanzó un error, de modo que el mismo código volvería a lanzarlo. |
| `unrecorded_failure_boundary` | El fallo del run no nombra la actividad que lo causó, así que el Server no sabe qué paso volver a ejecutar. Los SDK de PHP, Rust y TypeScript no nombran una actividad que agotó su timeout, y ningún SDK nombra una actividad local. |
| `unsupported_parallel_group` | La actividad fallida estaba en un grupo paralelo. Los workers inician juntos los miembros de un grupo, así que un sucesor con solo algunos registrados esperaría para siempre. Además, el SDK de Go no reproduce con replay un grupo terminado de un run fallido. |
| `unsupported_history`, `unsupported_timer` | El historial anterior al fallo tiene un paso que redrive no puede copiar: una espera de condición, un temporizador o una actividad cancelados, una selección, una llamada a servicio, o un temporizador en un ámbito de cancelación o un grupo paralelo. Lo que devuelven depende de lo que ocurrió a su alrededor. Los SDK de PHP y Python esperan las señales mediante condiciones. |
| `service_redrive_history_not_qualified` | Los pasos anteriores al fallo incluyen una actualización aplicada. Su handler se ejecutó entre dos pasos, y un redrive no conserva esa posición. |
| `unsupported_child_outcome`, `unsupported_open_child` | Una llamada a workflow hijo falló, se canceló, se terminó o seguía abierta. |
| `workflow_definition_unavailable_or_changed` | No se registró ninguna huella de definición, o los workers informan ahora de una distinta. |
| `unsupported_source_metadata`, `unsupported_source_link_or_payload` | El run es hijo de otro workflow, y el padre ya recibió su fallo. El segundo motivo también se devuelve cuando la entrada del run ya no está en el almacenamiento externo de payloads. |
| `unsupported_pending_signal`, `unsupported_pending_update` | El run había aceptado una señal o una actualización que el código de workflow aún no había procesado. El sucesor no puede hacerse cargo de ella. |
| `unsupported_local_activity` | El run tiene una actividad local en un grupo paralelo o un ámbito de cancelación. Con workers de Go se rechaza cualquier actividad local, porque el SDK de Go no reproduce con replay las de un run fallido. |
| `external_activity_payload_not_supported`, `external_signal_payload_not_supported`, `external_update_payload_not_supported` | Un payload que no es un resultado, como los argumentos de una señal, está en el almacenamiento externo de payloads. La retención podría borrarlo cuando el sucesor aún lo necesita. |
| `external_activity_result_not_supported`, `external_side_effect_result_not_supported` | Un resultado está en un almacenamiento externo que el Server no gestiona. |
| `missing_activity_result`, `unavailable_activity_result` | El resultado de una actividad completada falta, no puede decodificarse o ya no está en el almacenamiento externo de payloads. |
| `unsupported_visibility_metadata` | El código de workflow escribió un memo o un atributo de búsqueda en un paso que el sucesor no reutilizaría. |
| `invalid_activity_retry_history` | Los intentos de una actividad reintentada no forman una secuencia de reintentos coherente. |
| `execution_deadline_elapsed` | El plazo de ejecución ha vencido. |
| `redrive_turn_projection_not_qualified` | El Server no puede reconstruir los turnos de workflow que reproduce el sucesor. |
| `request_id_already_used` | El `request_id` se usó para otro redrive de la instancia. |
| `invalid_request_id` | El `request_id` tiene más de 191 caracteres. |
| `already_redriven` | Lo informa el detalle del run para un run del que ya se hizo redrive. Una petición de redrive para él devuelve el sucesor existente. |
| `run_not_found`, `instance_not_found` | El run o la instancia no existe en el namespace. |

Otros motivos informan de un historial sin la forma esperada, como
`invalid_history`, `events_after_failure`, `missing_start`,
`activity_sequence_gap` e `invalid_failed_step`. Exporta el historial del run e
inspecciónalo antes de decidir cómo recuperarte.

### Comprobar si se puede hacer redrive de un run {#redrive-check}

La descripción del run informa de `can_redrive` y `redrive_blocked_reason` en
`actions`, y el detalle del run en Waterline los muestra. Proceden de la misma
comprobación que aplica redrive, salvo que la descripción solo comprueba que se
registró una huella; la petición de redrive también la compara con la huella
actual de los workers.

### Historial de versiones {#redrive-earlier-releases}

Native Server 3.7.0 traslada al sucesor los memos y atributos de búsqueda del
inicio e informa de `can_redrive`. 3.8.0 reutiliza efectos secundarios y
marcadores de versión, y 3.11.0 reutiliza temporizadores simples disparados. A
partir de 3.54.0, el Server reutiliza actividades reintentadas, de modo que se
puede hacer redrive de un run cuya actividad fallida agotó sus reintentos, y
acepta los fallos por límite estructural. A partir de 3.74.0, también reutiliza
actividades locales, workflows hijos, señales esperadas, fallos de actividad
capturados, grupos paralelos, upserts de memo y de atributos de búsqueda y
resultados en el almacenamiento externo de payloads, y acepta un timeout de
actividad como paso fallido.

## Reintentos a nivel de workflow {#workflow-level-retry}

El Server no reintenta por su cuenta un workflow fallido. Las políticas de
reintentos de actividades manejan los fallos transitorios en el nivel adecuado,
el replay recupera las tareas de workflow tras perder un worker,
[continue-as-new](./features/continue-as-new.md) reinicia a propósito un
workflow de larga duración, [repair](#repair) recupera el transporte de tareas
perdido y [redrive](#redrive) continúa un run fallido cuando lo pides. Si tu
aplicación necesita reintentos a nivel de workflow, maneja el fallo de
actividad en el código de workflow, o haz que el código que inició el workflow
inicie uno nuevo.

## Límites de los informes de fallo {#failure-report-limits}

Los SDK acotan los informes de fallo que envían, para que un mensaje o una pila
demasiado grandes no hagan que el Server rechace el informe. El tipo original,
la decisión de reintento y la identidad del intento se conservan intactos.

### PHP {#php-failure-report-limits}

PHP SDK 3.5.0 y posteriores limitan los mensajes a 62 KiB de UTF-8, las pilas a
128 KiB, los metadatos opcionales combinados a 64 KiB y el informe codificado
completo a 1 MiB, incluidas las marcas de truncamiento. Consulta [Informes de
fallo
acotados](https://php.durable-workflow.com/build/failures-retries/#bound-failure-diagnostics)
en la documentación de PHP.

### Python {#python-failure-report-limits}

Python SDK 2.11.0 y posteriores aplican los mismos límites. Consulta
[Informes de fallo acotados](https://python.durable-workflow.com/reference/worker/#bounded-failure-reports) en
la documentación del SDK de Python.

### Rust {#rust-failure-report-limits}

Rust SDK 4.10.1 y posteriores aplican los mismos límites, o un límite de
transporte inferior cuando se conoce uno. Consulta [Informes de fallo
acotados](https://rust.durable-workflow.com/durable_workflow/guide/errors/index.html#long-error-messages)
en la documentación de Rust.

## Cadenas de causas de fallos de actividad {#activity-failure-cause-chains}

Un fallo de actividad puede llevar una cadena de causas: una lista ordenada de
hasta ocho causas portables, cada una con un `type` y un `message` escritos por
la aplicación, empezando por la causa inmediata. Por ejemplo,
`ledger.limit_exceeded` puede informar de que lo causó `ledger.storage_busy`, a
su vez causado por `ledger.connection_reset`. El código de workflow de cada SDK
que lee causas ve la misma lista, y esta sobrevive a la exportación, la
importación y el replay en frío.

Las causas son descriptivas. El tipo, el mensaje, los detalles y el indicador
de no reintentable de nivel superior deciden los reintentos; enumerar el tipo
de una causa en `non_retryable_error_types` no tiene efecto. Solo se envían
tipos y mensajes, nunca nombres de clase, trazas de pila ni ubicaciones en el
código fuente.

Las cadenas de causas necesitan native Server 3.54.0 o posterior con
`DW_ACTIVITY_FAILURE_CAUSES_ENABLED=true`. El ajuste está desactivado de forma
predeterminada, acepta `true`, `false`, `1` o `0`, y con cualquier otro valor
impide el arranque. Mientras está desactivado, el Server ignora las listas de
causas y no anuncia nada, de modo que los productores no envían ninguna.

| SDK | Versión | Productor | Lector |
| --- | --- | --- | --- |
| Go | v1.0.0 y posteriores | [`dw.FailureCause`](https://go.durable-workflow.com/sdk/#FailureCause) | `ActivityError.Causes` |
| PHP | 3.53.0 y posteriores | [`FailureCause`](https://php.durable-workflow.com/build/failures-retries/#say-why-an-activity-failed) | `ActivityFailed::causes()` |
| Python | 2.45.0 y posteriores | [`FailureCause`](https://python.durable-workflow.com/guides/errors/#tell-it-the-cause) | `ActivityFailed.causes` |
| Rust | 5.13.0 y posteriores | [`FailureCause`](https://rust.durable-workflow.com/durable_workflow/guide/errors/index.html#tell-the-workflow-the-cause) | `ActivityFailure::causes()` |
| TypeScript | 0.6.0 y posteriores | [`FailureCause`](https://typescript.durable-workflow.com/api/sdk/worker/FailureCause/) | `ActivityFailure.causes` |

### Desplegar las cadenas de causas {#cause-chain-rollout}

Un run que contiene una cadena de causas solo va a workers de workflow que
pueden leerla. Estos workers registran la capacidad
`activity_failure_cause_chain_reader`. Despliega en este orden:

1. Actualiza cada worker de workflow de la cola a una de las versiones de SDK
   anteriores, para que cada uno se registre como lector.
2. Fija `DW_ACTIVITY_FAILURE_CAUSES_ENABLED=true` y reinicia el Server.
3. Publica el código de actividad que encadena causas.

Mientras el ajuste está activado, el Server anuncia la capacidad
`activity_failure_cause_chain`, y los workers de actividades solo envían causas
cuando la ven. Una lista que incumple los límites se rechaza con
`422 invalid_activity_failure_causes`. Una cola que aún tiene un worker de
workflow sin la capacidad de lector la rechaza con
`409 activity_failure_causes_reader_unavailable`. Ninguno de los dos rechazos
registra el fallo. Los SDK informan entonces del mismo fallo una vez más sin
causas, de modo que el resultado y los reintentos de la actividad no cambian.

Desactivar el ajuste más adelante detiene las cadenas de causas nuevas, pero
conserva las ya retenidas. Un run que contiene una cadena sigue yendo solo a
workers lectores, para tareas de workflow, páginas de historial, consultas y
validación de actualizaciones.

### Exportar un run con causas {#cause-chain-export}

Un run que retiene una cadena de causas solo se exporta en el sobre de
historial portable,
`GET /api/workflows/{workflow_id}/runs/{run_id}/history/export?schema=durable-workflow.portable.history-export&schema_version=1`.
Su suma de comprobación de integridad cubre el texto de las causas. La llamada
de exportación portable de cada SDK lo solicita y lo verifica, y los replayers
de los SDK lo aceptan. Una exportación ordinaria en paquete de un run así se
rechaza con `409 history_export_portable_envelope_required`, de modo que una
causa nunca se descarta en silencio. El Server importa el sobre con
`POST /api/workflows/import/history` solo mientras el ajuste está activado.

El [contrato del Server](https://github.com/durable-workflow/server/blob/main/docs/contracts/activity-failure-cause-chain.md)
da los límites exactos, las reglas de rechazo y el formato del sobre.

## Guías relacionadas {#related-guides}

- [Garantías de ejecución e idempotencia](./constraints/execution-guarantees.md)
- [Pruebas](./testing.md)
- [Monitorización](./monitoring.md)
