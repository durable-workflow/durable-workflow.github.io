---
sidebar_position: 20
title: Programaciones
description: Inicia ejecuciones de workflow según una programación cron o por intervalo que el Durable Workflow Server almacena y activa, con políticas de solapamiento, variación aleatoria, recuperación de ocurrencias pasadas y el origen de la programación, desde los SDK de Go, PHP, Python, Rust y TypeScript y la CLI dw.
tags:
  - schedules
  - cron
  - workflows
keywords:
  - programación de workflows
  - workflow cron
  - recuperación de ocurrencias de una programación
---

import Tabs from '@theme/Tabs';
import TabItem from '@theme/TabItem';

# Programaciones {#schedules}

Una programación inicia una ejecución de workflow según un calendario
recurrente. Es un objeto durable con nombre dentro de un namespace: el Server la
almacena, calcula cuándo vence la próxima vez e inicia cada ejecución por sí
mismo. Ningún worker ni demonio cron tiene que permanecer activo para que una
programación se active, aunque un worker debe sondear la cola de tareas de la
acción para que las ejecuciones iniciadas avancen.

## Qué registra el Server {#what-the-server-records}

`POST /api/schedules` crea una programación a partir de:

- una **especificación**: una o varias `cron_expressions`, uno o varios
  `intervals`, o ambos, más una `timezone` IANA para las expresiones cron. Una
  especificación sin ninguno de los dos se rechaza con
  `422 invalid_schedule_spec`, y una expresión cron no válida con
  `422 invalid_cron_expression`;
- una **acción**: el `workflow_type` que se inicia, su `task_queue`, su `input`
  y, de forma opcional, `execution_timeout_seconds` y `run_timeout_seconds`
  (como mínimo 1) para cada ejecución que inicie;
- ajustes opcionales: un `schedule_id` de hasta 128 caracteres (el Server genera
  uno si lo omites), una `overlap_policy` (`skip` por defecto),
  `jitter_seconds` de 0 a 3.600, `max_runs`, un `memo` que se copia en cada
  ejecución iniciada, una `note` de hasta 1.000 caracteres y `paused`.

Una segunda programación con el mismo ID en el namespace se rechaza con
`409 schedule_already_exists`, y un ID desconocido devuelve
`404 schedule_not_found`. Los `search_attributes` se validan contra los atributos de búsqueda
registrados en el namespace, igual que al iniciar un workflow, y se copian en
cada ejecución que inicia la programación. Una actualización con
`search_attributes` los reemplaza para las ejecuciones posteriores, y un valor
vacío los elimina. Una `query` de la lista de programaciones puede filtrar por
ellos.

Cada cambio del ciclo de vida se registra en el flujo de auditoría propio de la
programación, y cada ejecución que inicia una programación registra un evento
`ScheduleTriggered`; consulta [Historial](#history-event-types).

## Crear una programación {#creating-a-schedule}

Cada ejemplo crea `nightly-report`, que inicia `reports.daily` en la cola
`reports` a las 02:00, hora de Nueva York, se salta una noche si la ejecución
anterior sigue abierta y reparte el inicio a lo largo de cinco minutos.

<Tabs groupId="sdk-language">
<TabItem value="go" label="Go" default>

```go
package reports

import (
	"context"
	"time"

	dw "go.durable-workflow.com/sdk"
	"go.durable-workflow.com/sdk/client"
)

type Report struct {
	Kind string
}

var DailyReport = dw.Workflow[Report, string]("reports.daily")

func createNightlyReport(ctx context.Context, c *client.Client) error {
	action, err := client.ScheduleWorkflow(DailyReport, "reports", Report{Kind: "nightly"})
	if err != nil {
		return err
	}
	_, err = c.CreateSchedule(ctx, client.ScheduleOptions{
		ID: "nightly-report",
		Spec: client.ScheduleSpec{
			CronExpressions: []string{"0 2 * * *"},
			Timezone:        "America/New_York",
		},
		Action:        action,
		OverlapPolicy: client.ScheduleOverlapSkip,
		Jitter:        5 * time.Minute,
	})
	return err
}
```

`c.Schedule(id)` devuelve un handle para una programación existente, con
`Describe`, `Update`, `Pause`, `Resume`, `Trigger`, `Backfill`, `History` y
`Delete`.

</TabItem>
<TabItem value="php" label="PHP">

```php
<?php

use DurableWorkflow\Client;
use DurableWorkflow\Model\ScheduleAction;
use DurableWorkflow\Model\ScheduleSpec;

function createNightlyReport(Client $client): void
{
    $client->createSchedule(
        spec: new ScheduleSpec(
            cronExpressions: ['0 2 * * *'],
            timezone: 'America/New_York',
        ),
        action: new ScheduleAction(
            workflowType: 'reports.daily',
            taskQueue: 'reports',
            input: ['nightly'],
        ),
        scheduleId: 'nightly-report',
        overlapPolicy: 'skip',
        jitterSeconds: 300,
    );
}
```

`createSchedule()` devuelve un `ScheduleHandle`; `$client->scheduleHandle($id)`
devuelve uno para una programación existente.

</TabItem>
<TabItem value="python" label="Python">

```python
from durable_workflow import Client, ScheduleAction, ScheduleSpec


async def create_nightly_report(client: Client) -> None:
    await client.create_schedule(
        schedule_id="nightly-report",
        spec=ScheduleSpec(cron_expressions=["0 2 * * *"], timezone="America/New_York"),
        action=ScheduleAction(
            workflow_type="reports.daily",
            task_queue="reports",
            input=["nightly"],
        ),
        overlap_policy="skip",
        jitter_seconds=300,
    )
```

`client.get_schedule_handle(schedule_id)` devuelve un handle para una
programación existente.

</TabItem>
<TabItem value="rust" label="Rust">

`Client::create_schedule` crea una programación y devuelve un
`ScheduleHandle`, que la describe, actualiza, pausa, reanuda, dispara,
recupera ocurrencias pasadas, lee su historial y la elimina.
`Client::schedule_handle` se dirige a una programación existente y
`Client::list_schedules` las recorre por páginas; consulta el [SDK de
Rust](https://rust.durable-workflow.com/).

```rust
use durable_workflow::{
    Client, ScheduleAction, ScheduleOptions, ScheduleOverlapPolicy, ScheduleSpec,
};

let schedule = client
    .create_schedule(
        ScheduleOptions::new(
            ScheduleSpec::new().cron("0 2 * * *").timezone("America/New_York"),
            ScheduleAction::new("reports.daily", serde_json::json!([]))?
                .task_queue("reports"),
        )
        .schedule_id("nightly-report")
        .overlap_policy(ScheduleOverlapPolicy::Skip)
        .jitter_seconds(300),
    )
    .await?;
```

</TabItem>
<TabItem value="typescript" label="TypeScript">

```ts title="create-nightly-report.ts"
import { Client } from '@durable-workflow/sdk/client';

export async function createNightlyReport(client: Client): Promise<void> {
  await client.createSchedule({
    scheduleId: 'nightly-report',
    spec: { cronExpressions: ['0 2 * * *'], timezone: 'America/New_York' },
    action: { workflow: 'reports.daily', taskQueue: 'reports', args: ['nightly'] },
    overlapPolicy: 'skip',
    jitterSeconds: 300,
  });
}
```

`client.scheduleHandle(id)` devuelve un handle para una programación existente.
Su `history()` recorre el historial de auditoría de la programación, también
después de que esta se haya eliminado.

</TabItem>
</Tabs>

La CLI `dw` gestiona las mismas programaciones con `dw schedule:create`, `list`,
`describe`, `update`, `pause`, `resume`, `trigger`, `backfill` y `delete`;
consulta la [referencia de la CLI](../polyglot/cli-reference.md).

## Especificaciones {#specs}

### Expresiones cron y zonas horarias {#time-zones-and-daylight-saving-time}

Las expresiones cron seleccionan horas locales en la `timezone` de la
programación. Los cambios de hora siguen estas reglas:

- Cuando el campo de hora selecciona horas concretas, una hora local que se
  repite al retrasar los relojes se activa una sola vez, en su primera
  aparición. En Nueva York, `30 1 * * *` se activa a la 01:30 EDT ese día.
- Una hora local que se salta al adelantar los relojes se activa una sola vez,
  desplazada en el tamaño del salto. En Nueva York, `30 2 * * *` se activa a
  las 03:30 ese día.
- Un campo de hora que selecciona todas las horas, como `*`, `*/1`, `0-23` o
  `@hourly`, mantiene el comportamiento por tiempo transcurrido durante la hora
  repetida, de modo que `*/15 * * * *` sigue activándose cada 15 minutos reales.

Usa `UTC` para evitar los cambios de hora locales, o un intervalo cuando importe
más una duración transcurrida fija que la hora local.

### Intervalos {#interval-based-schedules}

Un intervalo se activa cada cierta duración fija, alineado con la época Unix
más un desplazamiento opcional. El Server almacena ambos como duraciones
ISO 8601, como `PT30M` o `P1D`. Un intervalo horario con un desplazamiento de
cinco minutos se activa a los `:05` de cada hora.

| SDK | Intervalo |
| --- | --- |
| Go | `client.ScheduleInterval{Every: time.Hour, Offset: 5 * time.Minute}` |
| PHP | `['every' => 'PT1H', 'offset' => 'PT5M']` |
| Python | `{"every": "PT1H", "offset": "PT5M"}` |
| TypeScript | `{ everySeconds: 3600, offsetSeconds: 300 }` |
| CLI | `--interval=PT1H` |

Una especificación que contiene varias expresiones cron e intervalos se activa
en el momento próximo más temprano de entre todos ellos.

## Políticas de solapamiento {#overlap-policies}

Cuando una programación se activa mientras la última ejecución que inició sigue
abierta, la política de solapamiento decide qué ocurre:

| Política | Comportamiento |
| --- | --- |
| `skip` | No inicia ninguna ejecución; registra la omisión. Es el valor por defecto. |
| `buffer_one` | Retiene un inicio hasta que se cierre la ejecución abierta; las activaciones siguientes se omiten como `buffer_full`. |
| `buffer_all` | Retiene todos los inicios y los ejecuta uno tras otro a medida que se cierra cada ejecución. |
| `cancel_other` | Cancela la ejecución abierta, la deja hacer limpieza y después inicia la nueva. |
| `terminate_other` | Termina la ejecución abierta y después inicia la nueva. |
| `allow_all` | Inicia la ejecución nueva en cualquier caso. |

Con `cancel_other`, el inicio espera a que se cierre la ejecución abierta, 10 minutos
como máximo. Si la programación se dispara otra vez mientras tanto, el inicio más
reciente ocupa el lugar del que esperaba, que queda registrado como omitido.
`terminate_other` cierra la ejecución abierta de inmediato. Consulta
[Cancelar un workflow](./cancel-and-terminate.md).
El cliente de Go llama a las políticas `client.ScheduleOverlapSkip`,
`ScheduleOverlapBufferOne`, etc.; los demás clientes reciben las cadenas.

## Gestionar una programación {#managing-schedules}

| Operación | Ruta | Efecto |
| --- | --- | --- |
| Describir | `GET /api/schedules/{id}` | Especificación, acción, políticas, estado, próxima activación, acciones recientes y contadores. |
| Listar | `GET /api/schedules` | Filtra por `status`, `workflow_type` y `query`, 50 por página por defecto y 200 como máximo. |
| Actualizar | `PUT /api/schedules/{id}` | Sustituye los campos que envías. Las ejecuciones ya iniciadas conservan sus ajustes. |
| Pausar | `POST /api/schedules/{id}/pause` | Deja de activarse, con una nota opcional. |
| Reanudar | `POST /api/schedules/{id}/resume` | Calcula la próxima activación a partir de ahora. Las activaciones perdidas durante la pausa no se ejecutan; recupéralas si hace falta. |
| Activar | `POST /api/schedules/{id}/trigger` | Se activa una vez ahora, con una política de solapamiento opcional para esta activación. |
| Recuperar | `POST /api/schedules/{id}/backfill` | Activa cada ocurrencia entre una hora de inicio y una de fin. |
| Historial | `GET /api/schedules/{id}/history` | El flujo de auditoría de la programación. |
| Eliminar | `DELETE /api/schedules/{id}` | Detiene la programación. Las ejecuciones que inició siguen en marcha. |

## Cuándo se activa una programación {#triggering-schedules}

### Política de activaciones perdidas {#missed-fire-policy}

La activación en vivo usa **activar una vez y después reanudar**. Si el Server
estuvo caído, o no pudo seguir el ritmo, durante una o varias horas de
activación, la siguiente pasada inicia una ejecución para la hora vencida,
registra esa hora como su `occurrence_time` y calcula la próxima activación a
partir del reloj actual. Las ocurrencias intermedias se omiten. Usa la
[recuperación de ocurrencias pasadas](#backfill) cuando deban ejecutarse todas
las ocurrencias perdidas.

### Tamaño de pasada y ráfagas {#pass-size-and-bursts}

Cada proceso del Server ejecuta un bucle de mantenimiento: espera 250 ms y
después procesa hasta 100 inicios retenidos e inicia hasta 100 programaciones
vencidas, empezando por el `next_fire_at` más antiguo. El tamaño del lote es
fijo. Las pasadas de programaciones se serializan entre los nodos del Server,
así que añadir nodos no aumenta el rendimiento. Una ráfaga de `N`
programaciones que vencen a la vez se activa en `ceil(N / 100)` pasadas, por
orden de vencimiento.

Un inicio que el Server rechaza se registra como fallo, y la programación pasa
a su siguiente ocurrencia. Una programación cuya especificación no se puede
evaluar sigue vencida y se reintenta en cada pasada. Configura alertas sobre las
métricas de operador `schedules.missed`, `schedules.oldest_overdue_at` y
`schedules.max_overdue_ms`, y sobre los aumentos de
`schedules.failures_total`.

### Variación aleatoria {#jitter}

Las programaciones que comparten una expresión cron se activan todas en el
mismo instante. Establece `jitter_seconds` para retrasar cada activación una
cantidad aleatoria de entre 0 y ese número de segundos. El retraso se vuelve a
sortear cada vez que se calcula la próxima activación: tras una activación, una
reanudación o una actualización. La recuperación de ocurrencias pasadas ignora
la variación aleatoria y usa las horas exactas de las ocurrencias.

### Máximo de ejecuciones {#max-runs}

Con `max_runs`, la programación descuenta los inicios que le quedan. Tras el
último, el Server elimina la programación y registra `ScheduleDeleted` con el
motivo `max_runs_exhausted`.

### Omisiones {#skip-tracking}

Una activación que no inicia ninguna ejecución registra
`ScheduleTriggerSkipped` con un motivo: `overlap_policy_skip`, `buffer_full`,
`status_not_triggerable` (la programación está en pausa o eliminada),
`remaining_actions_exhausted` o `already_fired_occurrence` (la ejecución de esa
ocurrencia ya se inició). Describir muestra el número de omisiones y el motivo
de la última omisión.

## Recuperación de ocurrencias pasadas {#backfill}

La recuperación inicia una ejecución por cada ocurrencia de la especificación en
una ventana pasada, por ejemplo después de una pausa, una caída o una creación
tardía. Cada ocurrencia usa su hora exacta, sin variación aleatoria. La política
de solapamiento se aplica a cada ocurrencia, salvo que `buffer_one` y
`buffer_all` actúan como `allow_all`, porque una recuperación debe iniciar cada
ocurrencia en lugar de ponerla en cola. Puedes pasar una política para toda la
recuperación. Una ventana con más de 10.000 ocurrencias se rechaza con
`422 backfill_range_too_large`, y una recuperación se detiene cuando se agota
`max_runs`.

| SDK | Recuperación |
| --- | --- |
| Go | `handle.Backfill(ctx, start, end, client.ScheduleOverlapAllowAll)` |
| PHP | `$handle->backfill('2026-11-01T00:00:00Z', '2026-11-04T00:00:00Z')` |
| Python | `await handle.backfill(start_time="2026-11-01T00:00:00Z", end_time="2026-11-04T00:00:00Z")` |
| TypeScript | `await handle.backfill(start, end)` con valores `Date` |
| CLI | `dw schedule:backfill nightly-report --start-time=... --end-time=...` |

## IDs de ejecución {#run-ids}

Una ejecución iniciada para una ocurrencia, ya sea por una activación en vivo,
una recuperación o un inicio retenido, recibe un ID de workflow determinista:

```text
schedule.ns:{namespace hash}:{schedule ID length}:{schedule ID}:backfill:{occurrence}
```

- `{namespace hash}` son los primeros 32 caracteres hexadecimales del SHA-256
  del namespace.
- `{schedule ID length}` es la longitud en bytes del ID de la programación.
- `{occurrence}` es la hora de la ocurrencia en segundos Unix. El sufijo dice
  `backfill` para todas las ocurrencias, no solo para las recuperaciones.
- Si el ID completo superara los 191 caracteres, o el ID de la programación
  tuviera un carácter fuera de `[A-Za-z0-9._:-]`, la parte
  `{schedule ID length}:{schedule ID}` pasa a ser
  `h:{SHA-256 of the schedule ID}`.

Por ejemplo, la programación `nightly` del namespace `default` que se activa el
2026-11-18 a las 09:00 UTC inicia
`schedule.ns:37a8eec1ce19687d132fe29051dca629:7:nightly:backfill:1794992400`.
Como el ID se deriva de la ocurrencia, la misma ocurrencia nunca se inicia dos
veces. Una activación manual no tiene ocurrencia y recibe un ID generado.

## Leer la ocurrencia en el código del workflow {#reading-the-occurrence}

Una programación pasa la misma entrada a cada ejecución. Para saber qué
ocurrencia representa una ejecución, lee el origen de la programación en el
código de workflow. Procede del propio evento `ScheduleTriggered` de la
ejecución, de modo que es el mismo en cada replay y no se desplaza con la
variación aleatoria, los retrasos del Server ni los inicios retenidos. Su hora
de ocurrencia está vacía para una activación manual, y el origen está vacío
para una ejecución que no inició ninguna programación.

| SDK | Origen de la programación |
| --- | --- |
| Go | `origin, ok := workflow.ScheduleOriginOf(ctx)`, con `ScheduleID`, `OccurrenceTime` y `TriggerNumber` |
| PHP | `$context->scheduleOrigin()` devuelve un `ScheduleOrigin` con `scheduleId`, `occurrenceTime` y `triggerNumber`, o `null` |
| Python | `ctx.schedule_origin` tiene `schedule_id`, `occurrence_time` y `trigger_number`, o es `None` |
| Rust | `ctx.schedule_origin()?` devuelve `Option<ScheduleOrigin>` con `schedule_id`, `occurrence_time` y `trigger_number` |
| TypeScript | `ctx.scheduleOrigin()` devuelve un `ScheduleOrigin` con `scheduleId`, `occurrenceTime` y `triggerNumber`, o `null` |

Por ejemplo, un informe diario puede cubrir las 24 horas anteriores a su hora de
ocurrencia, de modo que una recuperación de tres medianoches pasadas genera
tres informes distintos aunque las tres ejecuciones empiecen ahora. Una
ejecución que continúa como nueva ejecución conserva su origen: el Server copia
el evento `ScheduleTriggered` en la ejecución nueva.

## Historial {#history-event-types}

La ejecución que inicia una programación registra `ScheduleTriggered` con
`schedule_id`, `overlap_policy`, `trigger_number`, `cron_expression`,
`timezone` y `occurrence_time`.

El flujo de auditoría de la programación, que se lee con la ruta de historial,
registra cada cambio del ciclo de vida con un número de secuencia que empieza
en 1:

| Evento | Cuándo |
| --- | --- |
| `ScheduleCreated` | Se creó la programación. |
| `SchedulePaused`, `ScheduleResumed` | Se pausó o se reanudó. |
| `ScheduleUpdated` | Cambiaron su especificación, su acción o sus políticas. |
| `ScheduleTriggered` | Inició una ejecución. |
| `ScheduleTriggerSkipped` | Una activación no inició ninguna ejecución. |
| `ScheduleDeleted` | Se eliminó, o agotó `max_runs`. |

Las programaciones pertenecen a un solo namespace: el mismo ID de programación
en dos namespaces nombra dos programaciones, y sus ejecuciones reciben ID
distintos.
