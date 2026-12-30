---
sidebar_position: 14
title: Continuar como nueva ejecución
description: Cierra una ejecución de workflow de larga duración e inicia una ejecución nueva del mismo workflow con argumentos nuevos, qué traslada el Durable Workflow Server y cómo vigilar el presupuesto de historial, en los SDK de Go, PHP, Python, Rust y TypeScript.
tags:
  - continue-as-new
  - history
  - message-streams
  - workflows
keywords:
  - continuar como nueva ejecución
  - workflow de larga duración
  - tamaño del historial del workflow
---

import Tabs from '@theme/Tabs';
import TabItem from '@theme/TabItem';

# Continuar como nueva ejecución {#continue-as-new}

Cada actividad, temporizador, señal y actualización añade eventos al historial
de una ejecución, y un worker hace el replay de todo el historial en cada tarea
de workflow. Por eso, un workflow que itera durante semanas, o que procesa un
flujo ilimitado de mensajes, debería terminar su ejecución de vez en cuando y
continuar en una ejecución nueva con un historial nuevo. Continuar como nueva
ejecución lo hace en un solo paso atómico: el ID del workflow se mantiene, la
ejecución actual se cierra y se inicia una ejecución nueva con los argumentos
que pases.

## Qué registra el Server {#what-the-server-records}

El worker devuelve un comando `continue_as_new` como último comando de una tarea
de workflow. El Server lo rechaza con `409 continue_as_new_run_not_current` si la
ejecución ya no es la ejecución actual del workflow. En caso contrario, en una
sola transacción:

- cierra la ejecución actual con el estado `completed` y el motivo de cierre
  `continued`, y registra `WorkflowContinuedAsNew` con el ID de la ejecución
  nueva;
- inicia la siguiente ejecución con el siguiente número de ejecución y registra
  `WorkflowStarted` con `continued_from_run_id`. El comando puede nombrar otro
  tipo de workflow u otra cola de tareas; si no lo hace, la ejecución nueva
  conserva ambos. Sin argumentos, la ejecución nueva reutiliza los argumentos de
  su predecesora;
- traslada el memo y los atributos de búsqueda, incluidas las actualizaciones
  hechas durante la ejecución, la clave de negocio, las etiquetas de
  visibilidad, el plazo de ejecución y, para una ejecución iniciada
  por una programación, el registro de activación de la programación. El plazo
  de run vuelve a empezar desde `run_timeout_seconds`;
- mueve a la ejecución nueva, en el orden en que se recibieron, las señales que
  llegaron pero aún no se aplicaron y las actualizaciones que se aceptaron pero
  no se aplicaron. Los cursores de los
  [flujos de mensajes](./message-streams.md) también se mueven, de modo que la
  ejecución nueva sabe qué mensajes se consumieron;
- entrega los workflows hijos abiertos a la ejecución nueva, que los supervisa;
  consulta
  [Continuar como nueva ejecución e hijos abiertos](./child-workflows.md#continue-as-new-and-open-children);
- cancela las actividades abiertas y los temporizadores pendientes de la
  ejecución que se cierra, y cierra las actualizaciones que aplicó pero nunca
  completó.

Cada ejecución conserva su propio historial. `GET /api/workflows/{workflowId}`
sigue a la ejecución actual, y los listados de ejecuciones muestran la cadena
completa.

## Continuar como nueva ejecución {#using-continue-as-new}

Cada ejemplo sincroniza un feed página a página. Tras 100 páginas continúa como
nueva ejecución con el cursor actual, de modo que el historial de ninguna
ejecución supera unos pocos cientos de eventos.

<Tabs groupId="sdk-language">
<TabItem value="go" label="Go" default>

```go
package feeds

import (
	dw "go.durable-workflow.com/sdk"
	"go.durable-workflow.com/sdk/workflow"
)

type Feed struct {
	Cursor string
}

var FetchPage = dw.Activity[Feed, Feed]("feeds.fetch-page")

func syncFeed(ctx workflow.Context, feed Feed) (string, error) {
	for range 100 {
		next, err := workflow.CallActivity(ctx, FetchPage, feed)
		if err != nil {
			return "", err
		}
		if next.Cursor == "" {
			return "done", nil
		}
		feed = next
	}
	return "", workflow.ContinueAsNew(ctx, feed)
}
```

Devuelve el error de `workflow.ContinueAsNew`. Para cambiar el tipo, la cola o
la compilación de la siguiente ejecución, devuelve
`workflow.ContinueAsNewWithOptions` con un
`workflow.ContinueAsNewOptions{WorkflowType, TaskQueue, TargetBuild}`. Los
campos vacíos conservan el tipo y la cola de la ejecución actual.

</TabItem>
<TabItem value="php" label="PHP">

```php
<?php

use DurableWorkflow\Attribute\Workflow;
use DurableWorkflow\Worker\WorkflowContext;

final class SyncFeedWorkflow
{
    #[Workflow('feeds.sync')]
    public function run(WorkflowContext $context, string $cursor = ''): string
    {
        for ($page = 0; $page < 100; $page++) {
            $cursor = $context->activity('feeds.fetch-page', [$cursor]);

            if ($cursor === '') {
                return 'done';
            }
        }

        $context->continueAsNew([$cursor]);
    }
}
```

`continueAsNew()` nunca retorna. Sus argumentos con nombre `workflowType`,
`taskQueue` y `targetBuild` sustituyen el tipo, la cola y la compilación de la
siguiente ejecución.

</TabItem>
<TabItem value="python" label="Python">

```python
from durable_workflow import workflow


@workflow.defn(name="feeds.sync")
class SyncFeed:
    def run(self, ctx, cursor=""):
        for _ in range(100):
            cursor = yield ctx.schedule_activity("feeds.fetch-page", [cursor])
            if cursor == "":
                return "done"
        return ctx.continue_as_new(cursor)
```

Devuelve el comando con return o yield. Los argumentos con nombre
`workflow_type`, `task_queue` y `target_build` sustituyen el tipo, la cola y la
compilación de la siguiente ejecución.

</TabItem>
<TabItem value="rust" label="Rust">

```rust
use durable_workflow::{json, Value, Worker};

pub fn register(worker: &mut Worker) {
    worker.register_workflow("feeds.sync", |ctx, input| async move {
        let mut cursor = input.get(0).and_then(Value::as_str).unwrap_or("").to_owned();
        for _ in 0..100 {
            let next = ctx.activity("feeds.fetch-page", json!([cursor])).await?;
            cursor = next.as_str().unwrap_or("").to_owned();
            if cursor.is_empty() {
                return Ok(json!("done"));
            }
        }
        ctx.continue_as_new(json!([cursor]))
    });
}
```

Devuelve el resultado de `ctx.continue_as_new()`. Usa
`continue_as_new_with_options()` para cambiar el tipo o la cola, y
`continue_as_new_with_target()` para seleccionar la compilación.

</TabItem>
<TabItem value="typescript" label="TypeScript">

```ts title="sync-feed.ts"
import { defineActivity, defineWorkflow } from '@durable-workflow/sdk/workflow';

const fetchPage = defineActivity<[cursor: string], string>('feeds.fetch-page');

export const syncFeed = defineWorkflow('feeds.sync', async (ctx, start: string = '') => {
  let cursor = start;
  for (let page = 0; page < 100; page++) {
    cursor = await ctx.activity(fetchPage, cursor);
    if (cursor === '') {
      return 'done';
    }
  }
  return ctx.continueAsNew([cursor]);
});
```

El segundo argumento admite `workflowType`, `taskQueue` y `targetBuild`.

</TabItem>
</Tabs>

Pasa a la siguiente ejecución todo lo que necesita como argumentos: una
ejecución continuada empieza con un historial vacío y sin estado local. Mantén
los argumentos pequeños; el estado grande debe estar en tu propio
almacenamiento, con su clave en los argumentos.

## Continuar en una compilación promovida {#continue-on-a-promoted-build}

Por defecto, una ejecución continuada conserva la fijación de compilación de su
predecesora. En el límite de continuar como nueva ejecución, un workflow puede
pedir pasar a la compilación promovida para su namespace, cola y tipo, de modo
que una cadena de larga duración adopte el código nuevo sin hacer el replay del
historial antiguo sobre él. El worker y el Server deben negociar la capacidad
`continue_as_new_target_build` en la versión 1.21 del protocolo de workers.

| SDK | Dirigirse a la compilación promovida |
| --- | --- |
| Go | `return "", workflow.ContinueAsNewWithOptions(ctx, workflow.ContinueAsNewOptions{TargetBuild: workflow.ContinueAsNewTargetBuildPromoted}, feed)` |
| PHP | `$context->continueAsNew([$cursor], targetBuild: ContinueAsNewTargetBuild::Promoted)` |
| Python | `return ctx.continue_as_new(cursor, target_build="promoted")` |
| Rust | `ctx.continue_as_new_with_target(ContinueAsNewOptions::new(), ContinueAsNewTarget::Promoted, json!([cursor]))` |
| TypeScript | `return ctx.continueAsNew([cursor], { targetBuild: 'promoted' });` |

La compilación promovida debe aceptar los argumentos que pases. Si ninguna compilación promovida atiende el
tipo, el Server rechaza el comando, la ejecución actual sigue abierta y el worker informa de
`promoted_build_unavailable` a través de la ruta de reintento de la tarea de workflow. Consulta [Workflows que
nunca terminan](../polyglot/worker-build-id-rollout.md#move-a-chain-at-its-next-continuation).

## Presupuesto de historial {#history-budget}

Una ejecución se detiene a los 10.000 eventos de historial. Cuando una tarea de
workflow empieza con más, el Server rechaza cualquier paso, y también completar y
continuar como nueva ejecución. La ejecución queda entonces abierta hasta que la
cancelas o la terminas con `terminate`, y no se ejecuta ninguna limpieza. Además, los historiales grandes hacen que cada tarea de
workflow tarde más en cargarse y en hacer el replay.

El detalle de la ejecución informa de `history_event_count`, `history_size_bytes`,
`history_fan_out` y `history_budget_pressure`. La presión pasa a `approaching` a
los 4.000 eventos, 4 MiB de historial o un fan-out de 160, y se recomienda
continuar como nueva ejecución a los 5.000 eventos, 5 MiB o un fan-out de 200,
lo que ocurra primero. Waterline marca las ejecuciones bajo presión.

La recomendación del Server es solo un aviso: la ejecución continúa como nueva cuando lo
hace tu código de workflow. Hazlo como en los ejemplos: cuenta en el código de workflow y
continúa tras un número fijo, elegido para que una ejecución quede muy por debajo
de los 10.000 eventos.

**Un workflow que procesa muchos mensajes debería continuar como nueva ejecución
después de unos 500.** Cada mensaje añade varios eventos:

| Qué hace el workflow con cada mensaje | Eventos |
| --- | --- |
| Esperar una señal | De 4 a 5 |
| Leer de un flujo de mensajes | De 5 a 6 |
| Esperar con una condición y un límite de tiempo hasta que se ejecute un manejador de señal | 7 |
| Esperar con una condición y un límite de tiempo hasta que se ejecute un manejador de update | 8 |
| Llamar además a una actividad | 3 más |

Los mensajes que el workflow aún no ha leído pasan a la nueva ejecución.

El SDK de Rust también expone las cifras del Server para la tarea de workflow
actual: `ctx.history_budget()` devuelve el número de eventos, el tamaño, la
presión y un indicador `continue_as_new_recommended`. Las cifras describen el
historial completo en el momento de la tarea, de modo que, durante el replay, un
paso anterior ve el total posterior. Léelas solo en un punto en el que la
decisión no pueda cambiar durante el replay, por ejemplo una vez al inicio de la
ejecución.

Los SDK de Go, PHP, Python y TypeScript registran en cambio la lectura. Cada uno devuelve las mismas cifras para
la tarea actual, las registra en el historial como un efecto secundario `durable-workflow.history-budget` y
devuelve el valor registrado en cada replay. Un bucle puede comprobar el número de eventos en cada iteración y aun así
continuar en el mismo punto durante el replay. Cada llamada registra un evento, y un replay que encuentra un
efecto secundario distinto donde se registró una lectura falla como no determinista.

| SDK | Leer el presupuesto | Continuar cuando |
| --- | --- | --- |
| Go | `budget, err := workflow.GetHistoryBudget(ctx)` | `budget.EventCount >= 5000` |
| PHP | `$context->historyBudget()` | `eventCount >= 5000` |
| Python | `budget = yield ctx.history_budget()` | `budget.event_count >= 5000` |
| TypeScript | `const budget = await ctx.historyBudget();` | `budget.eventCount >= 5000` |

En Go:

```go
budget, err := workflow.GetHistoryBudget(ctx)
if err != nil {
	return "", err
}
if budget.EventCount >= 5000 {
	return "", workflow.ContinueAsNew(ctx, feed)
}
```

`workflow.HistoryBudget` contiene el `EventCount`, el `SizeBytes` y el `FanOut`
del historial cuando comenzó la tarea de workflow, su `Pressure`
(`workflow.HistoryBudgetOK`, `workflow.HistoryBudgetApproaching` o
`workflow.HistoryBudgetContinueAsNew`), las `PressureDimensions` que la
explican y `ContinueAsNewRecommended`. Un efecto secundario registrado que no
sea una lectura hace fallar el replay de Go con
`history_budget_record_mismatch`.

`HistoryBudget` de TypeScript contiene las mismas cifras como `eventCount`,
`sizeBytes`, `fanOut`, `pressure` (`'ok'`, `'approaching'` o
`'continue_as_new_recommended'`), `pressureDimensions` y
`continueAsNewRecommended`. Un efecto secundario registrado que no sea una
lectura del presupuesto en esa posición hace fallar el replay como no determinista.

## Flujos de mensajes e hijos abiertos {#message-streams-and-children}

Para bucles de larga duración de asistentes o de entrada humana, un
[flujo de mensajes](./message-streams.md) conserva los mensajes no consumidos a
través de continuar como nueva ejecución: pasan a la ejecución nueva con el
cursor, y los mensajes consumidos permanecen en la ejecución cerrada como
historial. Los hijos abiertos siguen ejecutándose bajo la ejecución nueva, y la
última ejecución de la cadena aplica su política de cierre del padre.
