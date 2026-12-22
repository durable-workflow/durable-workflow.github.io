---
sidebar_position: 15.5
title: Workflow-Eingaben sicher ändern
description: Workflow-Eingaben, Schritte und Aktivitätsergebnisse hinzufügen, umbenennen oder entfernen, während Läufe offen sind. Was sicher ist, was einen Versionsmarker braucht, was einen neuen Workflow-Typ braucht, und ein Replay-Test für Go, PHP, Python, Rust und TypeScript.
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

# Workflow-Eingaben sicher ändern {#change-workflow-input-safely}

Ein Lauf behält die Eingabe, mit der er gestartet ist, und das Ergebnis jedes
abgeschlossenen Schritts. Wenn Sie neuen Code bereitstellen, wandelt nichts diese
Daten um. Der neue Code muss lesen, was der alte Code geschrieben hat.

Eine Änderung kann deshalb für jeden neuen Lauf funktionieren und trotzdem die
Läufe stören, die schon offen sind.

## Was jede Änderung braucht {#decide}

Ein Schritt ist eine Aktivität, ein Timer, ein Kind-Workflow oder ein
Wartevorgang.

| Änderung | Was zu tun ist |
| --- | --- |
| Ein Eingabefeld oder ein Argument am Ende hinzufügen | Geben Sie ihm einen Standardwert. |
| Ein Eingabefeld umbenennen | [Lesen Sie beide Namen](#example). |
| Ein Eingabefeld entfernen | Lesen Sie es nicht mehr. Offene Läufe enthalten es noch, und das schadet nicht. |
| Positionsargumente entfernen oder umordnen | Tun Sie das nicht. Aufgezeichnete Werte würden im falschen Parameter landen. Lassen Sie das alte Argument stehen und ignorieren Sie es. |
| Typ oder Einheit eines Felds ändern | Fügen Sie ein Feld mit neuem Namen hinzu und behandeln Sie es wie eine Umbenennung. |
| Dem Ergebnis einer Aktivität ein Feld hinzufügen | Lesen Sie es mit einem Standardwert. |
| Einen Schritt hinzufügen, entfernen, umordnen oder ersetzen | [Verwenden Sie `patched()`](#example). |
| Die Wartezeit eines Timers ändern | Verwenden Sie `patched()`. |
| Ändern, was Sie einer Aktivität übergeben | Verwenden Sie in Go `patched()`. In den anderen SDKs behält ein Lauf, der den Schritt schon hinter sich hat, sein aufgezeichnetes Ergebnis. |
| Der Eingabe eine andere Bedeutung geben oder den größten Teil des Workflows neu schreiben | [Verwenden Sie einen neuen Workflow-Typ](#new-type). |

## Beispiel: ein Feld umbenennen und einen Schritt hinzufügen {#example}

Version 1 dieses Workflows nahm eine Bestellung mit einem `amount` entgegen und
buchte den Betrag ab. Version 2 nennt das Feld `amount_cents` und prüft vor der
Abbuchung auf Betrug. Ein Lauf, der schon offen ist, hat den alten Namen in seiner
Eingabe, und seine Abbuchung ist vielleicht schon erfolgt.

Der Code liest beide Namen. Der neue Schritt steht hinter `patched()`. Der Aufruf
gibt für einen Lauf false zurück, der diese Stelle passiert hat, bevor es den
Schritt gab.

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

Ein Zeiger zeigt, ob das Feld vorhanden war. Ein einfaches `int` würde ein fehlendes
Feld als `0` lesen.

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

Geben Sie dem neuen Namen keinen Standardwert wie `0`. Eine alte Bestellung würde
dann mit dem Betrag null verarbeitet, und nichts würde einen Fehler melden.

Die vollständige Referenz steht unter [Versionierung](./versioning.md): Änderungen
mit mehreren Versionen, das Entfernen eines alten Zweigs und schrittweise
Bereitstellungen.

## Mit einem aufgezeichneten Lauf testen {#test}

Speichern Sie einen Lauf, den Version 1 abgeschlossen hat:

```bash
dw workflow:history-export "$WORKFLOW_ID" "$RUN_ID" --output-file=replay/order-1042.json
```

Dieser Test führt den neuen Code gegen diese Aufzeichnung aus. Er braucht keinen
Server und ruft keine Aktivitäten auf.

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

Um ihn scheitern zu sehen, entfernen Sie die `patched()`-Prüfung, sodass die
Betrugsprüfung immer läuft. Der Test meldet dann, dass der Workflow
`orders.check-fraud` angefordert hat, wo die Aufzeichnung `orders.charge` enthält. Er
scheitert auch, wenn Sie nur den neuen Namen lesen und `0` als Standardwert setzen.

### Was der Test erkennt {#what-replay-catches}

| SDK | Einen anderen Schritt | Andere Aktivitätsargumente | Ein anderes Endergebnis | Nimmt einen offenen Lauf an |
| --- | --- | --- | --- | --- |
| Go | Ja | Ja | Ja | Nein |
| PHP | Ja | Nein | Ihr Test vergleicht es | Ja |
| Python | Ja | Nein | Ihr Test vergleicht es | Ja |
| Rust | Ja | Nein | Ja | Ja |
| TypeScript | Ja | Nein | Ja | Ja |

Ein offener Lauf hat kein Endergebnis zum Vergleichen. Der Test deckt dann nur die
Schritte ab, die der Lauf schon gemacht hat. Ein falscher Wert, der nie ins
Endergebnis gelangt, besteht den Test in jedem SDK außer Go. Prüfen Sie solche
Werte in einem [Test mit gefälschten Aktivitäten](../testing.md#test-without-a-server),
der mit der alten Eingabe startet.

Eine Aufzeichnung deckt nur den Weg ab, den dieser Lauf genommen hat. Bewahren Sie
eine für jeden Weg auf, auf dem Ihre offenen Läufe sein können.

## Einen neuen Workflow-Typ verwenden {#new-type}

Wenn die Eingabe etwas anderes bedeutet oder sich die meisten Schritte ändern,
wird der Code mit Markern schwer lesbar. Registrieren Sie neben dem ersten
Workflow einen zweiten, zum Beispiel `orders.process.v2`:

1. Stellen Sie Worker bereit, die beide Typen registrieren.
2. Starten Sie neue Läufe mit dem neuen Typ.
3. Entfernen Sie den alten Typ, wenn keiner seiner Läufe mehr offen ist.

## In dieser Reihenfolge bereitstellen {#deploy-order}

Während einer Bereitstellung laufen alte und neue Worker nebeneinander, und ein
alter Worker kann einen Lauf bekommen, der mit der neuen Eingabe gestartet wurde.

1. Stellen Sie Worker bereit, die die alte und die neue Eingabe lesen.
2. Wenn kein alter Worker mehr läuft, senden Sie die neue Eingabe.
3. Entfernen Sie den Code für die alte Eingabe, wenn kein offener Lauf sie mehr hat.

Ein neuer Schritt hinter `patched()` hat dasselbe Problem: Ein alter Worker kann
einen Lauf nicht fortsetzen, der den neuen Zweig genommen hat.
[Gestufte Patches](../polyglot/staged-patches.md) lösen das.

## Continue-as-new und Redrive {#continue-as-new-and-redrive}

**[Continue-as-new](./continue-as-new.md)** startet einen Lauf mit leerer Historie.
Die alten Versionsmarker sind weg, also nimmt der neue Lauf die neuen Zweige. Seine
Eingabe hat der Code geschrieben, der davor lief. Lesen Sie die alte Eingabe weiter,
bis jede Kette mit dem neuen Code fortgesetzt wurde.

**[Redrive](../failures-and-recovery.md#redrive)** verwendet die aufgezeichneten
Schritte eines fehlgeschlagenen Laufs erneut und braucht denselben Workflow-Code.
Nachdem Sie geänderten Workflow-Code bereitgestellt haben, lehnt der Server das
Redrive mit `workflow_definition_unavailable_or_changed` ab. Führen Sie das Redrive
fehlgeschlagener Läufe aus, bevor Sie die Änderung bereitstellen. Eine Änderung, die
nur Aktivitätscode betrifft, verhindert ein Redrive nicht.

## Wenn eine Änderung offene Läufe stört {#recover}

Ein Lauf, dessen Historie nicht mehr zum Code passt, ist nicht verloren. Er bleibt
mit unveränderter Eingabe und Historie offen, kommt aber nicht voran. So bringen Sie
ihn wieder in Gang:

1. Stellen Sie Code bereit, der den Lauf lesen kann, zum Beispiel die vorherige
   Version.
2. [Reparieren](../failures-and-recovery.md#repair) Sie den Lauf, damit der Server es
   erneut versucht:

   ```bash
   dw workflow:repair "$WORKFLOW_ID"
   ```

Eine Ausnahme in Ihrem Workflow-Code ist etwas anderes: Sie kann den Lauf endgültig
scheitern lassen. Weder eine Reparatur noch ein Redrive bringt diesen Lauf zurück. In
Python löst zum Beispiel `order["amount_cents"]` bei einer alten Bestellung `KeyError`
aus. Der Replay-Test erkennt auch das.
