---
sidebar_position: 15.5
title: Cambiar la entrada de un workflow de forma segura
description: Añade, renombra o quita entradas de workflow, pasos y resultados de actividades mientras hay ejecuciones abiertas. Qué es seguro, qué necesita un marcador de versión, qué necesita un nuevo tipo de workflow, y una prueba de replay para Go, PHP, Python, Rust y TypeScript.
tags:
  - versioning
  - payloads
  - testing
keywords:
  - change workflow input
  - schema evolution
  - rename a workflow argument
  - patched
  - replay test
---

import Tabs from '@theme/Tabs';
import TabItem from '@theme/TabItem';

# Cambiar la entrada de un workflow de forma segura {#change-workflow-input-safely}

Una ejecución conserva la entrada con la que empezó y el resultado de cada paso que
terminó. Cuando despliegas código nuevo, nada convierte esos datos. El código nuevo
tiene que leer lo que escribió el código anterior.

Por eso un cambio puede funcionar en todas las ejecuciones nuevas y, aun así, romper
las que ya están abiertas.

## Qué necesita cada cambio {#decide}

Un paso es una actividad, un temporizador, un workflow hijo o una espera.

| Cambio | Qué hacer |
| --- | --- |
| Añadir un campo de entrada, o un argumento al final | Dale un valor predeterminado. |
| Renombrar un campo de entrada | [Lee ambos nombres](#example). |
| Quitar un campo de entrada | Deja de leerlo. Las ejecuciones abiertas aún lo tienen, y eso no causa problemas. |
| Quitar o reordenar argumentos posicionales | No lo hagas. Los valores registrados acabarían en el parámetro equivocado. Deja el argumento antiguo en su sitio e ignóralo. |
| Cambiar el tipo o la unidad de un campo | Añade un campo con un nombre nuevo y trátalo como un cambio de nombre. |
| Añadir un campo al resultado de una actividad | Léelo con un valor predeterminado. |
| Añadir, quitar, reordenar o sustituir un paso | [Usa `patched()`](#example). |
| Cambiar cuánto espera un temporizador | Usa `patched()`. |
| Cambiar lo que pasas a una actividad | En Go, usa `patched()`. En los demás SDK, una ejecución que ya pasó ese paso conserva su resultado registrado. |
| Dar otro significado a la entrada, o reescribir la mayor parte del workflow | [Usa un nuevo tipo de workflow](#new-type). |

## Ejemplo: renombrar un campo y añadir un paso {#example}

La versión 1 de este workflow recibía un pedido con un `amount` y lo cobraba. La
versión 2 llama al campo `amount_cents` y comprueba si hay fraude antes de cobrar. Una
ejecución que ya está abierta tiene el nombre antiguo en su entrada, y puede que ya se
haya cobrado.

El código lee ambos nombres. El paso nuevo está detrás de `patched()`, que devuelve
false para una ejecución que pasó por este punto antes de que existiera el paso.

<Tabs groupId="sdk-language">
<TabItem value="go" label="Go" default>

```go title="process_order.go"
package orders

import (
	dw "go.durable-workflow.com/sdk"
	"go.durable-workflow.com/sdk/workflow"
)

type Order struct {
	ID          string `json:"id"`
	AmountCents *int   `json:"amount_cents,omitempty"`
	Amount      *int   `json:"amount,omitempty"` // the old name, in recorded runs
}

type Charge struct {
	OrderID string `json:"order_id"`
	Cents   int    `json:"cents"`
}

type Receipt struct {
	Number string `json:"number"`
	Cents  int    `json:"cents"`
}

var (
	ProcessOrder = dw.Workflow[Order, Receipt]("orders.process")
	checkFraud   = dw.Activity[Charge, bool]("orders.check-fraud")
	charge       = dw.Activity[Charge, string]("orders.charge")
)

func processOrder(ctx workflow.Context, order Order) (Receipt, error) {
	cents := order.AmountCents
	if cents == nil {
		cents = order.Amount
	}
	payment := Charge{OrderID: order.ID, Cents: *cents}

	if workflow.Patched(ctx, "orders.fraud-check") {
		if _, err := workflow.CallActivity(ctx, checkFraud, payment); err != nil {
			return Receipt{}, err
		}
	}
	number, err := workflow.CallActivity(ctx, charge, payment)
	if err != nil {
		return Receipt{}, err
	}
	return Receipt{Number: number, Cents: payment.Cents}, nil
}
```

Un puntero indica si el campo estaba presente. Un `int` normal leería como `0` un campo
ausente.

</TabItem>
<TabItem value="php" label="PHP">

```php title="src/ProcessOrderWorkflow.php"
<?php

use DurableWorkflow\Attribute\Workflow;
use DurableWorkflow\Worker\WorkflowContext;

final class ProcessOrderWorkflow
{
    #[Workflow('orders.process')]
    public function run(WorkflowContext $context, array $order): array
    {
        // Recorded runs have the old name, 'amount'.
        $payment = [
            'order_id' => $order['id'],
            'cents' => $order['amount_cents'] ?? $order['amount'],
        ];

        if ($context->patched('orders.fraud-check')) {
            $context->activity('orders.check-fraud', [$payment]);
        }
        $number = $context->activity('orders.charge', [$payment]);

        return ['number' => $number, 'cents' => $payment['cents']];
    }
}
```

</TabItem>
<TabItem value="python" label="Python">

```python title="process_order.py"
from durable_workflow import workflow


@workflow.defn(name="orders.process")
class ProcessOrder:
    def run(self, ctx, order):
        # Recorded runs have the old name, "amount".
        cents = order["amount_cents"] if "amount_cents" in order else order["amount"]
        payment = {"order_id": order["id"], "cents": cents}

        if (yield ctx.patched("orders.fraud-check")):
            yield ctx.schedule_activity("orders.check-fraud", [payment])
        number = yield ctx.schedule_activity("orders.charge", [payment])
        return {"number": number, "cents": cents}
```

</TabItem>
<TabItem value="rust" label="Rust">

```rust title="src/lib.rs"
use durable_workflow::{json, Error, Worker};
use serde::{Deserialize, Serialize};

#[derive(Deserialize)]
struct Order {
    id: String,
    #[serde(alias = "amount")] // the old name, in recorded runs
    amount_cents: i64,
}

#[derive(Serialize)]
struct Receipt {
    number: String,
    cents: i64,
}

pub fn register(worker: &mut Worker) {
    worker.register_typed_workflow("orders.process", |ctx, order: Order| async move {
        let payment = json!([{ "order_id": order.id, "cents": order.amount_cents }]);

        if ctx.patched("orders.fraud-check")? {
            ctx.activity("orders.check-fraud", payment.clone()).await?;
        }
        let number: String = ctx.activity_typed("orders.charge", payment).await?;
        Ok::<_, Error>(Receipt { number, cents: order.amount_cents })
    });
}
```

</TabItem>
<TabItem value="typescript" label="TypeScript">

```ts title="process-order.ts"
import { defineActivity, defineWorkflow } from '@durable-workflow/sdk/workflow';

// Recorded runs have the old name, `amount`.
type Order = { id: string; amount_cents: number } | { id: string; amount: number };
type Payment = { order_id: string; cents: number };

const checkFraud = defineActivity<[payment: Payment], boolean>('orders.check-fraud');
const charge = defineActivity<[payment: Payment], string>('orders.charge');

export const processOrder = defineWorkflow('orders.process', async (ctx, order: Order) => {
  const cents = 'amount_cents' in order ? order.amount_cents : order.amount;
  const payment = { order_id: order.id, cents };

  if (await ctx.patched('orders.fraud-check')) {
    await ctx.activity(checkFraud, payment);
  }
  const number = await ctx.activity(charge, payment);
  return { number, cents };
});
```

</TabItem>
</Tabs>

No des al nombre nuevo un valor predeterminado como `0`. Un pedido antiguo se
procesaría entonces con un importe de cero, y nada informaría de un error.

[Versionado](./versioning.md) contiene la referencia completa: cambios con varias
versiones, eliminación de una rama antigua y despliegues graduales.

## Pruébalo con una ejecución registrada {#test}

Guarda una ejecución que la versión 1 haya completado:

```bash
dw workflow:history-export "$WORKFLOW_ID" "$RUN_ID" --output-file=replay/order-1042.json
```

Esta prueba ejecuta el código nuevo contra esa grabación. No necesita un Server ni
llama a ninguna actividad.

<Tabs groupId="sdk-language">
<TabItem value="go" label="Go" default>

```go title="process_order_test.go"
package orders

import (
	"os"
	"testing"

	"go.durable-workflow.com/sdk/worker"
)

func TestRecordedOrderStillReplays(t *testing.T) {
	var registry worker.Registry
	if err := worker.RegisterWorkflow(&registry, ProcessOrder, processOrder); err != nil {
		t.Fatal(err)
	}
	export, err := os.ReadFile("replay/order-1042.json")
	if err != nil {
		t.Fatal(err)
	}
	// Compares each step, its arguments and the final result with the recording.
	if err := worker.ReplayExport(t.Context(), &registry, export); err != nil {
		t.Fatal(err)
	}
}
```

</TabItem>
<TabItem value="php" label="PHP">

```php title="tests/ProcessOrderReplayTest.php"
<?php

use DurableWorkflow\Codec\AvroPayloadCodec;
use DurableWorkflow\Worker\Replayer;
use DurableWorkflow\Worker\WorkflowContext;
use PHPUnit\Framework\TestCase;

final class ProcessOrderReplayTest extends TestCase
{
    public function test_a_recorded_order_still_replays(): void
    {
        $export = json_decode(file_get_contents('replay/order-1042.json'), true);
        $codec = new AvroPayloadCodec();

        // Throws NonDeterministicWorkflow when a step differs from the recording.
        $result = (new Replayer($codec))->replay(
            fn (WorkflowContext $context, array $order) => (new ProcessOrderWorkflow())->run($context, $order),
            $export['history_events'],
            $codec->decodeEnvelope($export['payloads']['arguments']['data']),
            'orders',
        );

        // Replay doesn't compare the values, so the test does.
        $this->assertSame(
            ['number' => 'receipt-1', 'cents' => 4200],
            $codec->decodeEnvelope($result->commands[0]['result']),
        );
    }
}
```

</TabItem>
<TabItem value="python" label="Python">

```python title="test_process_order.py"
import json
from pathlib import Path

from durable_workflow import Replayer

from process_order import ProcessOrder


def test_a_recorded_order_still_replays():
    export = json.loads(Path("replay/order-1042.json").read_text())

    # Raises NonDeterministicReplayError when a step differs from the recording.
    outcome = Replayer(workflows=[ProcessOrder]).replay(export)

    # Replay doesn't compare the values, so the test does.
    assert outcome.commands[0].result == {"number": "receipt-1", "cents": 4200}
```

</TabItem>
<TabItem value="rust" label="Rust">

```rust title="tests/replay.rs"
use durable_workflow::testing::{WorkflowEnvironment, WorkflowHistory};
use durable_workflow::{Client, Worker};

#[test]
fn a_recorded_order_still_replays() -> Result<(), Box<dyn std::error::Error>> {
    let mut worker = Worker::new(Client::new("http://localhost:8080")?, "orders");
    orders::register(&mut worker);

    let export = serde_json::from_slice(&std::fs::read("replay/order-1042.json")?)?;
    // Compares each step and the final result with the recording. Contacts no Server.
    let report = WorkflowEnvironment::from_worker(worker).replay(&WorkflowHistory::from_export(export)?)?;
    assert!(report.completed);
    Ok(())
}
```

</TabItem>
<TabItem value="typescript" label="TypeScript">

```ts title="process-order.test.ts"
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { test } from 'node:test';
import { fromEnvelope } from '@durable-workflow/sdk';
import { type HistoryEvent, replay } from '@durable-workflow/sdk/testing';
import { processOrder } from './process-order.ts';

test('a recorded order still replays', async () => {
  const run = JSON.parse(await readFile('replay/order-1042.json', 'utf8'));
  // An export calls the field `type`; replay() reads `event_type`.
  const events: HistoryEvent[] = run.history_events.map((event: { type: string }) => ({
    ...event,
    event_type: event.type,
  }));

  // Compares each step and the final result with the recording.
  const result = await replay(processOrder, events, {
    input: [{ id: '1042', amount: 4200 }],
    decodePayload: (payload) => fromEnvelope(payload),
  });
  assert.equal(result.outcome, 'completed', JSON.stringify(result));
});
```

</TabItem>
</Tabs>

Para verla fallar, quita la comprobación de `patched()` para que la comprobación de
fraude se ejecute siempre. La prueba informa entonces de que el workflow pidió
`orders.check-fraud` donde la grabación tiene `orders.charge`. También falla si lees
solo el nombre nuevo y le das `0` como valor predeterminado.

### Qué detecta la prueba {#what-replay-catches}

| SDK | Un paso distinto | Argumentos de actividad distintos | Un resultado final distinto | Acepta una ejecución abierta |
| --- | --- | --- | --- | --- |
| Go | Sí | Sí | Sí | No |
| PHP | Sí | No | Lo compara tu prueba | Sí |
| Python | Sí | No | Lo compara tu prueba | Sí |
| Rust | Sí | No | Sí | Sí |
| TypeScript | Sí | No | Sí | Sí |

Una ejecución abierta no tiene un resultado final que comparar, así que la prueba solo
cubre los pasos que ya ha dado. Un valor incorrecto que nunca llega al resultado final
pasa la prueba en todos los SDK menos en Go. Comprueba esos valores en una
[prueba con actividades simuladas](../testing.md#test-without-a-server) que parta de la
entrada antigua.

Una grabación solo cubre el camino que siguió esa ejecución. Guarda una por cada
camino en el que puedan estar tus ejecuciones abiertas.

## Usar un nuevo tipo de workflow {#new-type}

Cuando la entrada significa otra cosa, o cambia la mayoría de los pasos, los marcadores
hacen que el código sea difícil de seguir. Registra un segundo workflow, por ejemplo
`orders.process.v2`, junto al primero:

1. Despliega workers que registren ambos tipos.
2. Inicia las ejecuciones nuevas con el tipo nuevo.
3. Quita el tipo antiguo cuando ninguna de sus ejecuciones esté abierta.

## Despliega en este orden {#deploy-order}

Durante un despliegue, los workers antiguos y los nuevos funcionan a la vez, y un
worker antiguo puede recibir una ejecución iniciada con la entrada nueva.

1. Despliega workers que lean tanto la entrada antigua como la nueva.
2. Cuando no quede ningún worker antiguo, empieza a enviar la entrada nueva.
3. Quita el código de la entrada antigua cuando ninguna ejecución abierta la tenga.

Un paso nuevo detrás de `patched()` tiene el mismo problema: un worker antiguo no puede
continuar una ejecución que tomó la rama nueva. Los
[parches escalonados](../polyglot/staged-patches.md) lo resuelven.

## Continue-as-new y redrive {#continue-as-new-and-redrive}

**[Continue-as-new](./continue-as-new.md)** inicia una ejecución con un historial
vacío. Los marcadores de versión antiguos ya no están, así que la ejecución nueva toma
las ramas nuevas. Su entrada la escribió el código que se ejecutó antes. Sigue leyendo
la entrada antigua hasta que todas las cadenas hayan continuado con el código nuevo.

**[Redrive](../failures-and-recovery.md#redrive)** reutiliza los pasos registrados de
una ejecución fallida y necesita el mismo código de workflow. Después de desplegar
código de workflow modificado, el Server rechaza el redrive con
`workflow_definition_unavailable_or_changed`. Haz el redrive de las ejecuciones fallidas
antes de desplegar el cambio. Cambiar solo el código de las actividades no impide un
redrive.

## Si un cambio rompe ejecuciones abiertas {#recover}

Una ejecución cuyo historial ya no coincide con el código no está perdida. Sigue
abierta, con su entrada y su historial intactos, pero no avanza. Para ponerla de nuevo
en marcha:

1. Despliega código que pueda leer la ejecución, por ejemplo la versión anterior.
2. [Repara](../failures-and-recovery.md#repair) la ejecución para que el Server lo
   intente de nuevo:

   ```bash
   dw workflow:repair "$WORKFLOW_ID"
   ```

Una excepción en tu código de workflow es distinta: puede hacer fallar la ejecución
de forma definitiva. Ni una reparación ni un redrive la recuperan. En Python, por ejemplo,
`order["amount_cents"]` lanza `KeyError` con un pedido antiguo. La prueba de replay
también lo detecta.
