---
sidebar_position: 10
title: Concurrencia
description: Ejecuta actividades, workflows hijos y temporizadores en grupos paralelos, o haz competir dos de ellos y continúa con el primero que termine, con las reglas de grupos y selección del Durable Workflow Server y los SDK de Go, PHP, Python, Rust y TypeScript.
tags:
  - concurrency
  - parallel
  - selection
keywords:
  - actividades en paralelo
  - fan-out y fan-in
  - selección por primera finalización
  - carrera durable
---

import Tabs from '@theme/Tabs';
import TabItem from '@theme/TabItem';

# Concurrencia {#concurrency}

El código de workflow se ejecuta en un solo hilo, pero las llamadas durables
que hace pueden ejecutarse al mismo tiempo. Cada SDK ofrece dos combinadores
para ello:

- un **grupo paralelo** inicia juntos varias actividades, workflows hijos,
  temporizadores o esperas de condición y se reanuda cuando todos han
  terminado, o en el primer fallo;
- una **selección** inicia juntos dos de ellos y se reanuda con el primero que
  termine, y deja el otro en ejecución hasta que el código de workflow lo
  espere o lo cancele.

La concurrencia propia del lenguaje, como las goroutines, `Promise.all` o
`asyncio.gather` sobre llamadas durables, no es segura ante el replay: el orden
en que las llamadas llegan al historial dependería de los tiempos. Usa en su
lugar los combinadores del SDK; el SDK de TypeScript rechaza `Promise.all`
sobre llamadas durables.

## Qué registra el Server {#what-the-server-records}

Un combinador envía todas sus llamadas en una sola finalización de tarea de
workflow, como comandos ordinarios `schedule_activity`, `start_child_workflow`,
`start_timer` y `open_condition_wait`. Cada comando lleva los metadatos del
grupo: `parallel_group_id`, `parallel_group_kind`,
`parallel_group_base_sequence`, `parallel_group_size` y
`parallel_group_index`, además de un `parallel_group_path` desde el grupo más
externo hasta el más interno cuando los grupos se anidan. El Server registra
los metadatos en los eventos de cada llamada, de modo que el historial, el
replay y Waterline ven qué llamadas van juntas.

Para un **grupo paralelo**, el Server:

- exige todos los miembros de un grupo nuevo en la misma finalización, y
  rechaza la finalización con `422 development_parallel_group_unqualified`
  cuando los metadatos de un grupo están incompletos o son incoherentes;
- admite miembros de actividad, temporizador, workflow hijo y condición,
  grupos mixtos y grupos anidados;
- despierta el workflow cuando todos los miembros han terminado, o según la
  política de fallos del grupo cuando un miembro falla:

| Política de fallos | Cuando un miembro falla |
| --- | --- |
| Ninguna política, o `propagate` | El workflow despierta con el primer fallo registrado. Los demás miembros siguen ejecutándose. |
| `cancel_remaining` | El Server cancela los miembros abiertos y después despierta el workflow con el primer fallo. Una actividad o un workflow hijo con la política de cancelación `abandon` sigue ejecutándose. Un miembro cuya política de cancelación es `wait_cancellation_completed` no puede formar parte de un grupo así. |
| `settle` | El workflow despierta cuando todos los miembros tienen un resultado, y recibe el resultado o el fallo de cada miembro en el orden de los miembros. |

Una política explícita se registra en `parallel_group_policy` y forma parte de
la identidad del grupo, de modo que el replay la conserva. El Server solo la
acepta de un worker que haya registrado esa política
(`parallel_group_policies`), y en caso contrario rechaza la finalización.

Para una **selección**, el Server:

- admite exactamente dos miembros, de los pares que enumera en
  `server_capabilities.selection_member_pairs` (consulta
  [más abajo](#selection-pairs)), y rechaza cualquier otra forma con
  `422 development_selection_shape_unqualified`;
- registra `SelectionResolved` para el primer miembro que termina, con éxito o
  con fallo, mientras mantiene el bloqueo de la ejecución. Los resultados
  posteriores o duplicados no pueden reemplazarlo, y el replay usa el ganador
  registrado;
- deja en ejecución el miembro perdedor. El código de workflow puede esperarlo
  más tarde, o cancelar un perdedor que sea una actividad o un temporizador, lo
  que el Server registra como `SelectionOperationCancelled`.

Cada miembro cuenta para los límites de actividades, hijos y temporizadores
pendientes de la ejecución; consulta
[Límites estructurales](../constraints/structural-limits.md#pending-activities-children-and-timers).

## Ejecutar llamadas en paralelo {#parallel-groups}

Cada ejemplo pide a la vez a dos transportistas un presupuesto de envío y
devuelve el más barato.

<Tabs groupId="sdk-language">
<TabItem value="go" label="Go" default>

```go
package shipping

import (
	dw "go.durable-workflow.com/sdk"
	"go.durable-workflow.com/sdk/workflow"
)

type QuoteInput struct {
	Carrier string
	OrderID string
}

var Quote = dw.Activity[QuoteInput, float64]("shipping.quote")

func cheapestQuote(ctx workflow.Context, orderID string) (float64, error) {
	quotes, err := workflow.Parallel(ctx,
		func(ctx workflow.Context) (float64, error) {
			return workflow.CallActivity(ctx, Quote, QuoteInput{Carrier: "ups", OrderID: orderID})
		},
		func(ctx workflow.Context) (float64, error) {
			return workflow.CallActivity(ctx, Quote, QuoteInput{Carrier: "dhl", OrderID: orderID})
		},
	)
	if err != nil {
		return 0, err
	}
	return min(quotes[0], quotes[1]), nil
}
```

Cada rama hace una llamada durable con el contexto de la rama: una actividad,
un workflow hijo, un temporizador, una espera de condición o un
`workflow.Parallel` anidado. Las esperas de condición solo se agrupan entre
sí. `workflow.All` hace lo mismo con futures preparados. Consulta
[Grupos paralelos en Go](https://go.durable-workflow.com/sdk/workflow/#Parallel).

</TabItem>
<TabItem value="php" label="PHP">

```php
<?php

use DurableWorkflow\Attribute\Workflow;
use DurableWorkflow\Worker\WorkflowContext;

final class CheapestQuoteWorkflow
{
    #[Workflow('shipping.cheapest-quote')]
    public function run(WorkflowContext $context, string $orderId): float
    {
        [$ups, $dhl] = $context->all([
            fn () => $context->activity('shipping.quote', ['ups', $orderId]),
            fn () => $context->activity('shipping.quote', ['dhl', $orderId]),
        ]);

        return min($ups, $dhl);
    }
}
```

Dentro de `all()` (alias `parallel()`), la llamada `activity()`,
`childWorkflow()`, `sleep()` o `waitCondition()` de cada closure se captura en
lugar de ejecutarse, y un `all()` anidado conserva su forma en los resultados.
Un grupo contiene como máximo 1.000 llamadas.

</TabItem>
<TabItem value="python" label="Python">

```python
from durable_workflow import workflow


@workflow.defn(name="shipping.cheapest-quote")
class CheapestQuote:
    def run(self, ctx, order_id):
        ups, dhl = yield [
            ctx.schedule_activity("shipping.quote", ["ups", order_id]),
            ctx.schedule_activity("shipping.quote", ["dhl", order_id]),
        ]
        return min(ups, dhl)
```

Haz yield de una lista de comandos para ejecutarlos como un solo grupo; las
listas anidadas se convierten en grupos anidados y devuelven los resultados con
la misma forma. Consulta [Fan-out en Python](https://python.durable-workflow.com/guides/workflows/#several-steps-at-once).

</TabItem>
<TabItem value="rust" label="Rust">

```rust
use durable_workflow::{json, ParallelOperation, ParallelResult, Value, Worker};

pub fn register(worker: &mut Worker) {
    worker.register_workflow("shipping.cheapest-quote", |ctx, input| async move {
        let order_id = input.get(0).cloned().unwrap_or_default();
        let quotes = ctx
            .parallel(vec![
                ParallelOperation::activity("shipping.quote", json!(["ups", order_id.clone()])),
                ParallelOperation::activity("shipping.quote", json!(["dhl", order_id])),
            ])
            .await?;
        let cheapest = quotes
            .iter()
            .filter_map(|quote| match quote {
                ParallelResult::Activity(price) => price.as_f64(),
                _ => None,
            })
            .fold(f64::INFINITY, f64::min);
        Ok(Value::from(cheapest))
    });
}
```

`ParallelOperation` también tiene los constructores `child_workflow`, `timer`,
`condition` y `group`; `ctx.join()` es un alias. Un fallo devuelve
`Error::ParallelFailed` con la ruta del miembro fallido y los miembros
hermanos que se completaron. Consulta
[Grupos paralelos en Rust](https://rust.durable-workflow.com/durable_workflow/guide/parallel/index.html).

</TabItem>
<TabItem value="typescript" label="TypeScript">

```ts title="cheapest-quote.ts"
import { defineActivity, defineWorkflow } from '@durable-workflow/sdk/workflow';

const quote = defineActivity<[carrier: string, orderId: string], number>('shipping.quote');

export const cheapestQuote = defineWorkflow('shipping.cheapest-quote', async (ctx, orderId: string) => {
  const [ups, dhl] = await ctx.all([ctx.activity(quote, 'ups', orderId), (m) => m.activity(quote, 'dhl', orderId)]);
  return Math.min(ups, dhl);
});
```

Un miembro es una llamada durable hecha en el mismo ámbito, o una rama
`(m) => ...` que hace exactamente una llamada durable a través de `m`. Una rama
que hace una segunda llamada se rechaza con `group_member_extra_call`.
Consulta
[`ctx.all()`](https://typescript.durable-workflow.com/api/sdk/workflow/WorkflowContext/#all).

</TabItem>
</Tabs>

### Elegir una política de fallos {#failure-policy}

| SDK | `cancel_remaining` | `settle` | Configuración del worker |
| --- | --- | --- | --- |
| Go | `workflow.ParallelWithOptions(ctx, workflow.ParallelOptions{FailurePolicy: workflow.ParallelCancelRemaining}, branches...)` | `workflow.ParallelSettled(ctx, branches...)`, que devuelve un `workflow.ParallelOutcome` por miembro | Ninguna. El worker registra cada política que anuncia el Server. |
| PHP | `$context->all($calls, failurePolicy: 'cancel_remaining')` | `$context->all($calls, failurePolicy: 'settle')`, que devuelve un `ParallelOutcome` por miembro | Ninguna. El worker registra las tres políticas. |
| Python | `ctx.parallel(calls, on_failure="cancel_remaining")` | `ctx.parallel(calls, on_failure="settle")`, que devuelve un `ParallelOutcome` por miembro | Ninguna. El worker registra las tres políticas. |
| Rust | `ctx.parallel_cancel_remaining(calls)` | `ctx.parallel_settled(calls)` | `.parallel_group_policies([...])` en el worker |
| TypeScript | `ctx.all(members, { onFailure: 'cancel_remaining' })` | `ctx.allSettled(members)`, que devuelve valores `PromiseSettledResult` | Ninguna. El worker registra las tres políticas. |

`workflow.AllWithOptions` y `workflow.AllSettled` de Go aceptan las mismas
políticas para futures ya preparados. Un grupo de Go sin política, o con
`workflow.ParallelPropagate`, devuelve el primer fallo y deja los demás
miembros en ejecución. Consulta
[Políticas de fallos en Go](https://go.durable-workflow.com/sdk/workflow/#ParallelFailurePolicy).

## Esperar al primero que termine {#selection}

Cada ejemplo envía un pedido, pero desiste al cabo de una hora: la actividad
de envío compite contra un temporizador. Si gana el temporizador, el workflow
cancela la actividad.

<Tabs groupId="sdk-language">
<TabItem value="go" label="Go" default>

```go
package shipping

import (
	"time"

	dw "go.durable-workflow.com/sdk"
	"go.durable-workflow.com/sdk/workflow"
)

var Ship = dw.Activity[string, string]("shipping.ship")

func shipWithDeadline(ctx workflow.Context, orderID string) (string, error) {
	shipment, err := workflow.PrepareActivity(Ship, orderID)
	if err != nil {
		return "", err
	}
	deadline := workflow.PrepareTimer(time.Hour)
	selection, err := workflow.Select(ctx, shipment, deadline)
	if err != nil {
		return "", err
	}
	if selection.Index() == 1 {
		if err := selection.CancelLosers(); err != nil {
			return "", err
		}
		return "timed out", nil
	}
	return shipment.Get(ctx)
}
```

`Index()` es la posición del ganador. Lee el resultado del ganador con su
propio `Get`. `CancelLosers()` cancela un perdedor que sea una actividad o un
temporizador. Consulta [Selección en Go](../polyglot/go.md#selection).

</TabItem>
<TabItem value="php" label="PHP">

```php
<?php

use DurableWorkflow\Attribute\Workflow;
use DurableWorkflow\Worker\WorkflowContext;

final class ShipWithDeadlineWorkflow
{
    #[Workflow('shipping.ship-with-deadline')]
    public function run(WorkflowContext $context, string $orderId): string
    {
        $selected = $context->select([
            'shipped' => fn () => $context->activity('shipping.ship', [$orderId]),
            'deadline' => fn () => $context->sleep(3600),
        ]);

        if ($selected->key === 'deadline') {
            $selected->handles['shipped']->cancel();

            return 'timed out';
        }

        return $selected->result();
    }
}
```

`select()` devuelve un `SelectionResult` con la clave del ganador, su
resultado o su fallo, y un handle por miembro. Llama a `await()` sobre el
handle de un perdedor para esperarlo, o a `cancel()` para cancelarlo.

</TabItem>
<TabItem value="python" label="Python">

```python
from durable_workflow import workflow


@workflow.defn(name="shipping.ship-with-deadline")
class ShipWithDeadline:
    def run(self, ctx, order_id):
        selected = yield ctx.select({
            "shipped": ctx.schedule_activity("shipping.ship", [order_id]),
            "deadline": ctx.start_timer(3600),
        })
        if selected.key == "deadline":
            yield selected.handles["shipped"].cancel()
            return "timed out"
        return selected.result()
```

`yield handle.await_result()` espera a un perdedor, y `yield handle.cancel()`
lo cancela.

</TabItem>
<TabItem value="rust" label="Rust">

```rust
use durable_workflow::{json, ParallelOperation, ParallelResult, SelectionKey, Value, Worker};
use std::time::Duration;

pub fn register(worker: &mut Worker) {
    worker.register_workflow("shipping.ship-with-deadline", |ctx, input| async move {
        let order_id = input.get(0).cloned().unwrap_or_default();
        let selected = ctx
            .select_keyed(vec![
                ("shipped", ParallelOperation::activity("shipping.ship", json!([order_id]))),
                ("deadline", ParallelOperation::timer(Duration::from_secs(3600))),
            ])
            .await?;
        if selected.key == SelectionKey::Name("deadline".to_string()) {
            if let Some(shipment) = selected.handle(&SelectionKey::Name("shipped".to_string())) {
                shipment.cancel().await?;
            }
            return Ok(json!("timed out"));
        }
        match selected.into_result()? {
            ParallelResult::Activity(tracking) => Ok(tracking),
            _ => Ok(Value::Null),
        }
    });
}
```

`handle.await_result()` espera a un perdedor, y `handle.cancel()` lo cancela.
Consulta
[Selección en Rust](https://rust.durable-workflow.com/durable_workflow/guide/parallel/index.html#the-first-of-two).

</TabItem>
<TabItem value="typescript" label="TypeScript">

```ts title="ship-with-deadline.ts"
import { defineActivity, defineWorkflow } from '@durable-workflow/sdk/workflow';

const ship = defineActivity<[orderId: string], string>('shipping.ship');

export const shipWithDeadline = defineWorkflow('shipping.ship-with-deadline', async (ctx, orderId: string) => {
  const selection = await ctx.race({ shipped: ctx.activity(ship, orderId), deadline: ctx.sleep(3_600) });
  if (selection.key === 'deadline') {
    await selection.cancelLosers();
    return 'timed out';
  }
  return String(selection.value);
});
```

`ctx.race()` se resuelve con el primer miembro que termina. `ctx.any()` se
resuelve con el primero que tiene éxito, y espera al otro miembro cuando el
ganador registrado falló. Ambos comprueban el par contra la lista del Server
antes de enviar nada.

</TabItem>
</Tabs>

### Pares que acepta el Server {#selection-pairs}

El Server acepta nueve pares, en cualquier orden. Un grupo de hijos es un grupo
paralelo de workflows hijos que se usa como un solo miembro.

| Par | Go | PHP y Python | Rust | TypeScript |
| --- | --- | --- | --- | --- |
| Actividad y temporizador | Sí | Sí | Sí | Sí |
| Hijo y señal | Sí | No disponible | Sí | Sí |
| Hijo y condición | Sí | Sí | Sí | Sí |
| Grupo de hijos y señal | Sí | No disponible | Sí | No disponible |
| Grupo de hijos y condición | Sí | Sí | Sí | No disponible |
| Dos señales con nombres distintos | Sí | No disponible | Sí | Sí |
| Hijo y temporizador | Sí | Sí | Sí | Sí |
| Grupo de hijos y temporizador | Sí | Sí | Sí | No disponible |
| Temporizador y condición | Sí | Sí | Sí | Sí |

Los SDK de PHP y Python no tienen ningún miembro de espera de señal; espera en
su lugar sobre una condición basada en el estado de la señal. Los miembros de
TypeScript son llamadas durables únicas, así que no puede usar un grupo de
hijos. Go y TypeScript rechazan un par que no figura en la lista antes de que
empiece nada. PHP, Python y Rust dejan la comprobación al Server, que rechaza
la finalización.

Un hijo, un grupo de hijos o una espera de señal perdedores siguen en
ejecución: el hijo según su política de cierre del padre, y la espera de señal
hasta que una espera posterior de la misma señal recibe la siguiente señal.

**Solo una actividad o un temporizador perdedores pueden cancelarse por separado.** Con un hijo,
un grupo de hijos o una espera de señal, la llamada de cancelación de los
ejemplos falla y no se envía nada. En Python y TypeScript, eso hace
fallar la tarea de workflow aunque el workflow capture el error, y la ejecución espera código corregido. En un manejador de actualización, solo falla esa actualización. Para detener un
hijo o un grupo de hijos en PHP, Python, Rust y TypeScript, ejecuta la carrera en un
[ámbito](./cancel-and-terminate.md#cancellation-scopes) y cancela el ámbito. En Python y Rust, espera después el handle del perdedor.

Para una aprobación con plazo no necesitas una carrera. Pon a la condición un
[límite de tiempo](./condition-waits.md#wait-with-a-time-limit).

### Perdedores cuando la ejecución se cierra {#selection-losers-at-close}

Cuando el código de workflow se completa, falla o continúa como nuevo mientras
una actividad o un temporizador perdedores siguen abiertos, el Server los
cancela en la misma transacción, antes del evento terminal: la actividad con
`ActivityCancelled` y `cancellation_reason: run_closed`, y el temporizador con
`TimerCancelled`. No se añade nada después del evento terminal, un resultado
tardío de la actividad cancelada se rechaza, y el replay ignora estas
cancelaciones porque el workflow nunca las vio. Si el workflow necesita el
efecto de un perdedor, espera al perdedor antes de que el workflow retorne.

Una actividad programada con la política de cancelación `abandon` sigue
ejecutándose solo cuando la ejecución se cierra tras una solicitud de
cancelación; ante cualquier otro cierre, el Server también la cancela. Los workflows hijos abiertos siguen su
[política de cierre del padre](./child-workflows.md#parent-close-policy).

## Acotar un fan-out amplio {#bounded-fan-out}

Ningún SDK tiene un helper que limite cuántas llamadas de un grupo se ejecutan
a la vez. Para procesar muchos elementos, inicia un grupo de unos pocos
cientos de llamadas, espéralo y después inicia el siguiente grupo, o traslada
cada lote a un [workflow hijo](./child-workflows.md#fan-out-cost). Mantén cada
grupo dentro de los límites de actividades, hijos y temporizadores pendientes,
y usa [Continue As New](./continue-as-new.md) cuando el historial crezca
mucho.
