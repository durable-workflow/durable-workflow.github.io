---
sidebar_position: 19
title: Timeouts
description: Timeouts de ejecución y de run de los workflows, limpieza activada por plazo, el lease de las tareas de workflow y los timeouts de actividad, tal como los registra y aplica el Durable Workflow Server, con ejemplos en los SDK de Go, PHP, Python, Rust y TypeScript.
tags:
  - timeouts
  - deadlines
  - activities
keywords:
  - timeout de ejecución del workflow
  - timeout de run del workflow
  - timeout de actividad
---

import Tabs from '@theme/Tabs';
import TabItem from '@theme/TabItem';
import SdkSupport from '@site/src/components/SdkSupport';

# Timeouts {#timeouts}

El Server aplica tres tipos de plazo:

- **Los timeouts de workflow** limitan cuánto tiempo puede ejecutarse un
  workflow: la ejecución completa o cada run.
- **El lease de la tarea de workflow** limita cuánto tiempo puede retener un
  worker una tarea de workflow.
- **Los timeouts de actividad** limitan cuánto tiempo puede una actividad
  esperar, ejecutarse o pasar sin enviar un heartbeat.

Cada plazo es estado durable del Server. Se mantiene después de que termine el
proceso que lo fijó, y ningún SDK ni worker lo aplica en nombre del Server.

## Timeouts de workflow {#workflow-timeouts}

Un inicio puede fijar dos timeouts opcionales, en segundos enteros:

- **`execution_timeout_seconds`** limita el workflow completo, en todos sus
  runs. El Server calcula el plazo de ejecución una sola vez, al inicio, y cada
  run que continúa como nuevo lo conserva.
- **`run_timeout_seconds`** limita un run. El Server calcula un plazo de run
  nuevo cada vez que empieza un run, también después de continue-as-new.

El Server acepta cada timeout de 1 a 3.153.600.000 segundos y rechaza cualquier
otro valor con `422`. Sin un timeout, un run no tiene plazo de ese tipo, salvo
que el namespace fije `max_workflow_execution_timeout_seconds` o
`max_workflow_run_timeout_seconds`. Un máximo del namespace suple un timeout
omitido y recorta uno mayor; en ese caso, la respuesta del inicio y el evento
`WorkflowStarted` llevan `workflow_timeout_limits` con los valores solicitado,
máximo y efectivo. Cambiar el namespace más adelante no mueve los plazos
existentes. Describe muestra los timeouts y ambos plazos. Los workflows hijos
aceptan los mismos dos timeouts en sus opciones de inicio, donde el timeout de
run no puede superar el timeout de ejecución.

### Fijar los timeouts de workflow al iniciar {#set-workflow-timeouts}

Cada ejemplo inicia `orders.await-payment` con un timeout de ejecución de 24
horas y un timeout de run de una hora.

<Tabs groupId="sdk-language">
<TabItem value="go" label="Go" default>

```go
package orders

import (
	"context"
	"time"

	"go.durable-workflow.com/sdk/client"
)

func StartAwaitPayment(ctx context.Context, sdk *client.Client) error {
	_, err := sdk.StartNamed(ctx, "orders.await-payment", client.StartOptions{
		WorkflowID:       "order-42",
		TaskQueue:        "orders",
		ExecutionTimeout: 24 * time.Hour,
		RunTimeout:       time.Hour,
	}, "order-42")
	return err
}
```

Cada timeout es un `time.Duration` de segundos enteros; el valor cero lo deja
sin fijar. La `ScheduleAction` de un schedule fija `ExecutionTimeout` y
`RunTimeout` para los runs que inicia; consulta [Schedules](./schedules.md).

</TabItem>
<TabItem value="php" label="PHP">

```php
<?php

use DurableWorkflow\Client;

function startAwaitPayment(Client $client): void
{
    $client->startWorkflow(
        workflowType: 'orders.await-payment',
        workflowId: 'order-42',
        taskQueue: 'orders',
        input: ['order-42'],
        executionTimeoutSeconds: 86_400,
        runTimeoutSeconds: 3_600,
    );
}
```

</TabItem>
<TabItem value="python" label="Python">

```python
from durable_workflow import Client


async def start_await_payment(client: Client) -> None:
    await client.start_workflow(
        workflow_type="orders.await-payment",
        task_queue="orders",
        workflow_id="order-42",
        input=["order-42"],
        execution_timeout_seconds=86_400,
        run_timeout_seconds=3_600,
    )
```

</TabItem>
<TabItem value="rust" label="Rust">

```rust
use durable_workflow::{json, Client, Result, WorkflowStartOptions};

pub async fn start_await_payment(client: &Client) -> Result<()> {
    client
        .start_workflow_with_options(
            "orders.await-payment",
            "orders",
            "order-42",
            WorkflowStartOptions::new()
                .execution_timeout_seconds(86_400)
                .run_timeout_seconds(3_600),
            json!(["order-42"]),
        )
        .await?;
    Ok(())
}
```

Pasa `0` para dejar un timeout sin fijar. Un `WorkflowResultOptions::timeout`
local solo hace que el llamador deje de esperar; no cambia el run.

</TabItem>
<TabItem value="typescript" label="TypeScript">

```ts title="start-await-payment.ts"
import { Client } from '@durable-workflow/sdk/client';

export async function startAwaitPayment(client: Client): Promise<void> {
  await client.start('orders.await-payment', {
    workflowId: 'order-42',
    taskQueue: 'orders',
    args: ['order-42'],
    executionTimeoutSeconds: 86_400,
    runTimeoutSeconds: 3_600,
  });
}
```

</TabItem>
</Tabs>

### Qué ocurre cuando vence un plazo {#timeout-outcome-and-cleanup}

Cuando vence el plazo de ejecución o de run, el Server cierra el run en una sola
transacción:

- cancela las tareas de workflow abiertas del run, las actividades abiertas
  (con `ActivityCancelled`) y los temporizadores pendientes (con
  `TimerCancelled`);
- registra un fallo con categoría `timeout`, fija el estado del run en
  `failed` con motivo de cierre `timed_out` y añade un evento terminal
  `WorkflowTimedOut` cuyo `timeout_kind` es `execution_timeout` o
  `run_timeout`;
- aplica la política de cierre del padre de cada hijo abierto y, si el run es
  a su vez un hijo, registra el resultado en su padre, de modo que termina la
  espera del padre sobre él.

El Server no reanuda antes el código de workflow. Los bloques catch, los
bloques `finally` y las compensaciones de saga del workflow no se ejecutan
cuando el Server aplica el plazo. Cancelar la ejecución de una actividad no
deshace un efecto que ya haya producido, así que mantén las actividades
idempotentes.

Cuando la limpieza debe ocurrir antes de un plazo de negocio, usa un
temporizador durable más corto o una espera con plazo en el código de workflow,
ejecuta allí la limpieza y deja el timeout de workflow como último recurso;
consulta [Sagas](./sagas.md). Deja margen para los reintentos de actividades y
la planificación de workers antes de ese último recurso. Los clientes ven un
run agotado por timeout como un resultado fallido; Rust, por ejemplo, devuelve
`Error::WorkflowTimedOut` con el motivo `execution_timeout` o `run_timeout`.

## Limpieza activada por plazo {#timeout-cleanup}

En su lugar, un run puede reservar la última parte de su timeout para la
limpieza si se inicia con `timeout_cleanup_seconds` (de 1 a 86.400). Ese margen
sale del timeout existente y nunca añade tiempo después de él:

- El inicio necesita un timeout de ejecución o de run, y el margen debe ser
  más corto que cada timeout fijado. Con `execution_timeout_seconds: 3600` y
  `timeout_cleanup_seconds: 300`, el trabajo dispone de 55 minutos y la
  limpieza de los últimos 5. Elige bastante más de 60 segundos: algunas
  versiones de los SDK
  [pueden perder una limpieza más corta](./cancel-and-terminate.md#cleanup-steps).
- El Server admite el inicio solo cuando un worker activo de la cola de tareas
  anuncia la capacidad `timeout_cleanup`. De lo contrario, lo rechaza con
  `422 timeout_cleanup_not_supported` y no escribe nada.
- Cuando un worker observa el plazo de trabajo, el Server registra
  `WorkflowTimeoutCleanupStarted`, y el workflow recibe la interrupción de
  cancelación cooperativa de su SDK con la causa `timeout` en su siguiente
  espera durable sin resolver. El código de workflow puede entonces ejecutar
  la compensación, dentro de un escudo de cancelación.
- El run se cierra igualmente como `failed` con motivo de cierre `timed_out` y
  un `WorkflowTimedOut` terminal. El objeto `timeout_cleanup` de ese evento y
  `run.timeout_cleanup` en describe registran el resultado de la limpieza:
  `completed`, `failed`, `expired` (el propio timeout venció antes de que
  terminara la limpieza) o `preempted` (una cancelación o terminación
  inmediata la interrumpió).

`completed` significa que el código de workflow retornó o volvió a lanzar la
interrupción antes del plazo de limpieza. No demuestra que se ejecutara el
código de limpieza: si la espera en la que estaba bloqueado el workflow ya se
había resuelto, el código puede retornar sin recibir la interrupción. Haz que
la compensación sea idempotente y ejecútala en cada camino que pueda retornar
después del plazo de trabajo.

Los workers anuncian `timeout_cleanup` cuando la cancelación cooperativa está
habilitada: Go SDK 1.20.0 y posteriores, PHP SDK 3.32.0 y posteriores, Python
SDK 2.24.0 y posteriores, y Rust SDK 4.25.0 y posteriores. Los workers de
TypeScript SDK 0.3.0 y posteriores que ejecutan workflows la anuncian sin
necesidad de habilitarla. La admisión solo comprueba que al menos un worker
activo de la cola la admita, así que actualiza todos los workers de una cola
antes de iniciar en ella runs con `timeout_cleanup_seconds`.

Los cinco SDK fijan el margen en un inicio, un signal-with-start y un
inicio de workflow hijo: <SdkSupport feature="timeout_cleanup_on_start" />. Cada
uno comprueba el margen antes de enviar e informa del rechazo `422` con su propio error:

| SDK | Inicio y signal-with-start | Hijo | Rechazo `422` |
| --- | --- | --- | --- |
| Go | `client.StartOptions.TimeoutCleanup` en `client.Start`, `StartNamed` y `client.SignalWithStart` | `workflow.ChildWorkflowOptions.TimeoutCleanup` | `*client.Error` cuyo `Code` es `timeout_cleanup_not_supported` |
| PHP | `timeoutCleanupSeconds` en `startWorkflow()` y `signalWithStart()` | la opción de workflow hijo `timeout_cleanup_seconds` | `TimeoutCleanupNotSupported` |
| Python | `timeout_cleanup_seconds=` en `start_workflow()`, `signal_with_start()` y `prepare_signal_with_start()` | `ctx.start_child_workflow(..., timeout_cleanup_seconds=...)` | `TimeoutCleanupNotSupported`, con `task_queue` |
| Rust | `WorkflowStartOptions::timeout_cleanup_seconds` | `ChildWorkflowOptions::timeout_cleanup_seconds` | `Error::TimeoutCleanupNotSupported`, con la cola de tareas |
| TypeScript | `timeoutCleanupSeconds` en `client.start()` y `client.signalWithStart()` | la opción `timeoutCleanupSeconds` de `ctx.child()` | `TimeoutCleanupNotSupportedError`, con `taskQueue` |

En Go, la espera del workflow devuelve un `*workflow.CancellationError` cuyo
`Cause` es `workflow.CancellationTimeout`:

```go
_, err := sdk.StartNamed(ctx, "orders.await-payment", client.StartOptions{
	WorkflowID:     "order-42",
	TaskQueue:      "orders",
	RunTimeout:     time.Hour,
	TimeoutCleanup: 5 * time.Minute,
}, "order-42")

// In the workflow:
err := workflow.Sleep(ctx, 24*time.Hour)
var cancelled *workflow.CancellationError
if errors.As(err, &cancelled) && cancelled.Cause == workflow.CancellationTimeout {
	_, _ = workflow.CallActivity(ctx, ReleaseHold, orderID)
	return "", err
}
```

El cliente de Go también rechaza el margen con `timeout_cleanup_unavailable`
cuando el Server no anuncia `timeout_cleanup`; consulta [Opciones de
inicio](https://go.durable-workflow.com/sdk/client/#StartOptions) en la
documentación de Go. Consulta [Limpieza por timeout y el presupuesto de
historial](https://php.durable-workflow.com/build/failures-retries/#reserve-cleanup-time-before-a-timeout) para PHP. En
TypeScript, la espera del workflow se rechaza con un `CancelledError` cuyo
`cancellationCause` es `'timeout'`; consulta [`timeoutCleanupSeconds`](https://typescript.durable-workflow.com/api/sdk/client/StartWorkflowOptions/#timeoutcleanupseconds) en la referencia de la API de TypeScript.

## Lease de la tarea de workflow {#workflow-task-lease}

Una tarea de workflow es un turno de un worker: el worker hace el replay del
historial y devuelve comandos. No es el workflow completo, y esperar un
temporizador, una actividad o una señal no retiene ninguna tarea de workflow. El
Server cede cada tarea de workflow en lease a un worker durante
`DW_WORKFLOW_TASK_TIMEOUT` segundos, 60 por defecto; consulta la
[referencia de configuración del Server](../polyglot/server-config-reference.md).

### Heartbeats de la tarea de workflow {#workflow-task-heartbeats}

Un worker renueva una tarea de workflow larga con
`POST /api/worker/workflow-tasks/{task_id}/heartbeat`. El Server comprueba la
tarea, el intento y el titular del lease antes de renovarlo, y una renovación
nunca mueve un plazo de run, de ejecución ni de actividad. Los heartbeats de
registro de worker mantienen vigente el registro de un worker, pero no renuevan
los leases de tareas, y un heartbeat de actividad solo informa del progreso de
la actividad. Mantén breve el código de workflow: pon la E/S lenta y el cálculo
en actividades.

### Vencimiento del lease {#workflow-task-lease-expiry}

Cuando un lease vence antes de que el worker complete la tarea, la pasada de
reparación del Server libera la reclamación y vuelve a ofrecer la tarea, de modo
que otro worker puede hacer el replay del historial y continuar. La
finalización del worker anterior se rechaza una vez que su reclamación ha
desaparecido. El vencimiento no detiene el proceso anterior, no reabre un run
cerrado, no añade reintentos de negocio ni reinicia ningún plazo.

## Timeouts de actividad {#activity-timeouts}

Cada comando `schedule_activity` puede llevar cuatro timeouts, en segundos
enteros de al menos 1. El Server los registra con la actividad y los aplica él
mismo:

| Timeout | Qué limita | Al vencer |
| --- | --- | --- |
| Schedule-to-start | El tiempo desde la programación, o desde que un reintento queda disponible, hasta que un worker reclama el intento. | Reintenta mientras queden intentos. |
| Start-to-close | Un intento, desde la reclamación hasta el resultado. Cada intento recibe un plazo nuevo. | Reintenta mientras queden intentos. |
| Schedule-to-close | La actividad completa, en todos los intentos. Se fija una vez y nunca se reinicia. | Siempre terminal, aunque queden intentos. |
| Heartbeat | El mayor intervalo entre heartbeats de un intento en ejecución. | Reintenta mientras queden intentos. |

Una actividad tiene
[un solo intento de forma predeterminada](../defining-workflows/activities.md#options),
así que, sin una política de reintentos, el primer timeout es definitivo.

En una misma llamada, el timeout heartbeat no puede superar el timeout
start-to-close, y ni el timeout start-to-close ni el schedule-to-start pueden
superar el timeout schedule-to-close; de lo contrario, el Server rechaza la
finalización. En Native Server 3.35.0 y posteriores, una actividad que no fija
ninguno de los timeouts start-to-close, schedule-to-close ni heartbeat recibe un
[plazo predeterminado de una hora](../defining-workflows/activities.md#options).

Cuando vence un plazo, el Server cierra el intento. Programa un reintento según
la política de reintentos registrada de la actividad o registra un evento
terminal `ActivityTimedOut` con `timeout_kind` fijado en `schedule_to_start`,
`start_to_close`, `schedule_to_close` o `heartbeat`, registra un fallo con
categoría `timeout` y despierta el workflow. Cerrar un intento no detiene el
código de la actividad: el worker se entera en su siguiente heartbeat, y el
código que nunca envía heartbeats se ejecuta hasta que retorna.

### Timeout schedule-to-start {#schedule-to-start-timeout}

Úsalo para detectar que ningún worker atiende la cola de la actividad. Un
reintento recibe una ventana schedule-to-start nueva, medida desde que el
reintento queda disponible.

### Timeout start-to-close {#start-to-close-timeout}

Fíjalo un poco por encima del tiempo máximo que debería tardar un intento. Así,
un intento lento falla y se reintenta en lugar de retener la actividad para
siempre.

### Timeout schedule-to-close {#schedule-to-close-timeout}

Úsalo para limitar el coste total de una actividad inestable, sea cual sea su
política de reintentos.

### Timeout heartbeat {#heartbeat-timeout}

El primer plazo de heartbeat empieza cuando el Server cede el intento en lease.
Cada heartbeat aceptado fija el siguiente plazo en el momento en que el Server
lo registra más el timeout; no se suma al plazo anterior. Envía los heartbeats
con holgura dentro de la ventana, para dar margen a la entrega, las pausas y la
latencia de las solicitudes. Un heartbeat de un intento que ha vencido o ha sido
sustituido se rechaza y no recupera el lease. Consulta
[Heartbeats](./heartbeats.md).

### Fijar los timeouts de actividad {#set-activity-timeouts}

Cada ejemplo llama a `reports.build` con los cuatro timeouts y tres intentos.

<Tabs groupId="sdk-language">
<TabItem value="go" label="Go" default>

```go
package reports

import (
	"time"

	dw "go.durable-workflow.com/sdk"
	"go.durable-workflow.com/sdk/workflow"
)

type Report struct {
	ID string
}

var BuildReport = dw.Activity[Report, string]("reports.build")

func buildReport(ctx workflow.Context, input Report) (string, error) {
	return workflow.CallActivityWithOptions(ctx, BuildReport, input, workflow.ActivityOptions{
		ScheduleToStartTimeout: 30 * time.Second,
		StartToCloseTimeout:    5 * time.Minute,
		ScheduleToCloseTimeout: 10 * time.Minute,
		HeartbeatTimeout:       15 * time.Second,
		RetryPolicy:            &workflow.ActivityRetryPolicy{MaxAttempts: 3},
	})
}
```

</TabItem>
<TabItem value="php" label="PHP">

```php
<?php

use DurableWorkflow\Attribute\Workflow;
use DurableWorkflow\Worker\WorkflowContext;

final class BuildReportWorkflow
{
    #[Workflow('reports.build-report')]
    public function run(WorkflowContext $context, string $reportId): string
    {
        return $context->activity('reports.build', [$reportId], [
            'schedule_to_start_timeout' => 30,
            'start_to_close_timeout' => '5 minutes',
            'schedule_to_close_timeout' => '10 minutes',
            'heartbeat_timeout' => 15,
            'retry_policy' => ['max_attempts' => 3],
        ]);
    }
}
```

</TabItem>
<TabItem value="python" label="Python">

```python
from durable_workflow import ActivityRetryPolicy, workflow


@workflow.defn(name="reports.build-report")
class BuildReport:
    def run(self, ctx, report_id):
        return (yield ctx.schedule_activity(
            "reports.build",
            [report_id],
            schedule_to_start_timeout=30,
            start_to_close_timeout=300,
            schedule_to_close_timeout=600,
            heartbeat_timeout=15,
            retry_policy=ActivityRetryPolicy(max_attempts=3),
        ))
```

</TabItem>
<TabItem value="rust" label="Rust">

```rust
use durable_workflow::{json, ActivityOptions, ActivityRetryPolicy, Worker};
use std::time::Duration;

pub fn register(worker: &mut Worker) {
    worker.register_workflow("reports.build-report", |ctx, input| async move {
        let report_id = input.get(0).cloned().unwrap_or_default();
        let options = ActivityOptions::new()
            .schedule_to_start_timeout(Duration::from_secs(30))
            .start_to_close_timeout(Duration::from_secs(300))
            .schedule_to_close_timeout(Duration::from_secs(600))
            .heartbeat_timeout(Duration::from_secs(15))
            .retry_policy(ActivityRetryPolicy::new(3));
        ctx.activity_with_options("reports.build", options, json!([report_id])).await
    });
}
```

</TabItem>
<TabItem value="typescript" label="TypeScript">

```ts title="build-report.ts"
import { defineActivity, defineWorkflow } from '@durable-workflow/sdk/workflow';

const build = defineActivity<[reportId: string], string>('reports.build', {
  scheduleToStartTimeout: 30,
  startToCloseTimeout: 300,
  scheduleToCloseTimeout: 600,
  heartbeatTimeout: 15,
  retryPolicy: { maxAttempts: 3 },
});

export const buildReport = defineWorkflow('reports.build-report', async (ctx, reportId: string) => {
  return await ctx.activity(build, reportId);
});
```

</TabItem>
</Tabs>

[Opciones de actividad en los SDK](../defining-workflows/activities.md#options) relaciona
cada opción, sus unidades y su campo del Server. Los límites de payload,
historial y trabajo pendiente son un contrato aparte; consulta
[Límites estructurales](../constraints/structural-limits.md).
