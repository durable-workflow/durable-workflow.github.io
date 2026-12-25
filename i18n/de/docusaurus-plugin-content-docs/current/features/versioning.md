---
sidebar_position: 15
title: Einen Workflow ändern, während Läufe offen sind
description: Stellen Sie neuen Workflow-Code bereit, ohne offene Läufe zu stören. Was gefahrlos geht, was einen Versionsmarker braucht, ein Replay-Test und wie Sie den alten Code entfernen, in Go, PHP, Python, Rust und TypeScript.
tags:
  - versioning
  - testing
  - deployments
keywords:
  - Workflow-Versionierung
  - Workflow-Eingabe ändern
  - patched
  - getVersion
  - gestufte Patches
  - Replay-Test
---

import Tabs from '@theme/Tabs';
import TabItem from '@theme/TabItem';

# Einen Workflow ändern, während Läufe offen sind {#versioning}

Ein Lauf kann monatelang offen bleiben. Setzt ein Worker ihn fort, führt er
Ihren Workflow-Code noch einmal von vorn aus und vergleicht jeden Schritt mit
der aufgezeichneten Historie. Neuer Code muss also dieselben Schritte in
derselben Reihenfolge ausführen wie der Code, der die Historie geschrieben hat.
Er muss auch die Eingabe und die Ergebnisse lesen, die der alte Code geschrieben
hat, denn nichts wandelt sie um.

Eine Änderung kann bei jedem neuen Lauf funktionieren und trotzdem die offenen
Läufe anhalten.

Auch eine neue Version des Servers oder eines SDK betrifft diese Läufe. Lesen Sie
[Workflows, die monatelang warten](../deployment.md#long-waits).

## Was jede Änderung braucht {#decide}

Ein Schritt ist eine Aktivität, ein Timer, ein Kind-Workflow oder ein
Wartevorgang.

| Änderung | Was Sie tun |
| --- | --- |
| Ein Eingabefeld oder ein Argument am Ende hinzufügen | Geben Sie ihm einen Standardwert. |
| Ein Eingabefeld umbenennen | [Lesen Sie beide Namen](#example). |
| Ein Eingabefeld entfernen | Lesen Sie es nicht mehr. |
| Positionsargumente entfernen oder umordnen | Lassen Sie das. Aufgezeichnete Werte würden im falschen Parameter landen. Behalten Sie das alte Argument an seinem Platz und ignorieren Sie es. |
| Typ oder Einheit eines Felds ändern | Fügen Sie ein Feld mit neuem Namen hinzu und gehen Sie wie beim Umbenennen vor. |
| Dem Ergebnis einer Aktivität ein Feld hinzufügen | Lesen Sie es mit einem Standardwert. |
| Einen Schritt hinzufügen, entfernen, umordnen oder ersetzen | [Verwenden Sie `patched()`](#example). |
| Die Optionen eines Schritts ändern, zum Beispiel die Verzögerung eines Timers, ein Zeitlimit, eine Wiederholungsrichtlinie oder eine Task-Queue | Ändern Sie sie einfach. Ein Schritt, den ein Lauf schon gestartet hat, behält seine alten Optionen. |
| Einem Kind-Workflow eine andere Workflow-ID geben | Verwenden Sie `patched()`. |
| Ändern, was Sie einer Aktivität übergeben | Verwenden Sie in Go `patched()`. In den anderen SDKs behält ein Lauf, der den Schritt schon passiert hat, sein aufgezeichnetes Ergebnis. |
| Die Bedeutung der Eingabe oder des Ergebnisses einer Aktivität ändern | Fügen Sie eine Aktivität mit neuem Namen hinzu und wählen Sie mit `patched()` zwischen beiden. |
| Den Großteil des Workflows neu schreiben | [Verwenden Sie einen neuen Workflow-Typ](#new-type). |

Auch eine Aktivität, die auf ihren nächsten Versuch wartet, behält ihre alte
Eingabe und kann auf einem neuen Worker laufen.

## Beispiel: ein Feld umbenennen und einen Schritt hinzufügen {#example}

Version 1 dieses Workflows nahm eine Bestellung mit einem `amount` entgegen und
belastete sie. Version 2 nennt das Feld `amount_cents` und prüft vor der
Belastung auf Betrug. Ein offener Lauf hat den alten Namen in seiner Eingabe und
wurde vielleicht schon belastet.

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

Ein Zeiger zeigt, ob ein Feld vorhanden war. Ein einfaches `int` würde ein
fehlendes Feld als `0` lesen.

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

`patched()` zeichnet seine Antwort in der Historie auf. Für neue Läufe gibt es
true zurück und false für einen Lauf, der diese Stelle passiert hat, bevor es
die Prüfung gab. Die Antwort bleibt bei jedem Replay des Laufs gleich. Verwenden
Sie für jede Änderung eine neue Änderungs-ID, etwa `orders.fraud-check`.

Geben Sie dem neuen Feldnamen keinen Standardwert wie `0`. Eine alte Bestellung
würde dann mit dem Betrag null verarbeitet, und nichts würde einen Fehler
melden.

## Die Änderung mit einem aufgezeichneten Lauf testen {#test}

Speichern Sie einen Lauf, den Version 1 abgeschlossen hat:

```bash
dw workflow:history-export "$WORKFLOW_ID" "$RUN_ID" --output-file=replay/order-1042.json
```

Dieser Test führt den neuen Code gegen die Aufzeichnung aus. Er braucht keinen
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

        // Throws NonDeterministicWorkflow when a step or its arguments differ from the recording.
        $result = (new Replayer($codec))->replay(
            fn (WorkflowContext $context, array $order) => (new ProcessOrderWorkflow())->run($context, $order),
            $export['history_events'],
            $codec->decodeEnvelope($export['payloads']['arguments']['data']),
            'orders',
        );

        // Replay doesn't compare the final result, so the test does.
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

    # Raises NonDeterministicReplayError when a step or its arguments differ from the recording.
    outcome = Replayer(workflows=[ProcessOrder]).replay(export)

    # Replay doesn't compare the final result, so the test does.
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
    // Compares each step, its arguments and the final result with the recording. Contacts no Server.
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
import { replay } from '@durable-workflow/sdk/testing';
import { processOrder } from './process-order.ts';

test('a recorded order still replays', async () => {
  const run = JSON.parse(await readFile('replay/order-1042.json', 'utf8'));

  // Compares each step, its arguments and the final result with the recording.
  const result = await replay(processOrder, run);
  assert.equal(result.outcome, 'completed', JSON.stringify(result));
});
```

</TabItem>
</Tabs>

Um den Test scheitern zu sehen, entfernen Sie die Prüfung mit `patched()`,
sodass die Betrugsprüfung immer läuft. Der Test meldet dann, dass der Workflow
`orders.check-fraud` verlangt hat, wo in der Aufzeichnung `orders.charge` steht.

| SDK | Ein anderer Schritt | Andere Aktivitätsargumente | Ein anderes Endergebnis | Nimmt einen offenen Lauf an |
| --- | --- | --- | --- | --- |
| Go | Ja | Ja | Ja | Nein |
| PHP | Ja | Ja | Ihr Test vergleicht es | Ja |
| Python | Ja | Ja | Ihr Test vergleicht es | Ja |
| Rust | Ja | Ja | Ja | Ja |
| TypeScript | Ja | Ja | Ja | Ja |

Wenn der Test Argumente meldet, die Sie absichtlich geändert haben, nennen Sie die
Aktivität oder das Signal, das Ihr Workflow an einen anderen sendet. Auch ein
laufender Worker kann die Argumente vergleichen. Nur Go tut das standardmäßig und
blockiert dann den Lauf. So erhalten Sie stattdessen eine Warnung:

| SDK | Im Test eine Änderung annehmen | Im laufenden Worker warnen |
| --- | --- | --- |
| Go | `worker.ReplayOptions{AcceptChangedArguments: []string{"orders.charge"}}` | `worker.Config{ChangedArguments: worker.ChangedArgumentsWarn}` |
| PHP | `acceptChangedArguments: ['orders.charge']` | `changedArguments: ChangedArguments::Warn` |
| Python | `Replayer(..., accept_changed_arguments=["orders.charge"])` | `Worker(..., changed_arguments="warn")` |
| Rust | `env.accept_changed_arguments(["orders.charge"])` | `worker.changed_arguments(ChangedArguments::Warn)` |
| TypeScript | `replay(processOrder, run, { acceptChangedArguments: ['orders.charge'] })` | `new Worker({ ..., changedArguments: 'warn' })` |

Der Worker protokolliert dann den Schritt und macht mit dem aufgezeichneten
Ergebnis weiter. Jedes SDK hat außerdem die Werte „off“ und „block“. Bei „block“
[hält der Lauf an](#blocked-run), bis der Code wieder passt.

Eine Aufzeichnung deckt nur den Weg ab, den dieser Lauf genommen hat. Bewahren
Sie eine für jeden Weg auf, auf dem Ihre offenen Läufe sein können. Bevor Sie zu
einer älteren Version zurückkehren, testen Sie deren Code mit Aufzeichnungen der
neueren.

## Die Änderung bereitstellen {#deploy-order}

Während einer Bereitstellung laufen alte und neue Worker nebeneinander, und
jeder Lauf kann bei jedem von ihnen landen. Ändern Sie die Eingabe deshalb in
dieser Reihenfolge:

1. Stellen Sie Worker bereit, die sowohl die alte als auch die neue Eingabe
   lesen.
2. Wenn kein alter Worker mehr läuft, beginnen Sie, die neue Eingabe zu senden.
3. Entfernen Sie den Code für die alte Eingabe, wenn kein offener Lauf sie mehr
   hat.

Ein neuer Schritt hat dasselbe Problem: Ein alter Worker kann einen Lauf nicht
fortsetzen, den ein neuer Worker in den neuen Zweig geschickt hat. Halten Sie
entweder die alten Worker an, bevor Sie die neuen starten, oder verwenden Sie
einen gestuften Patch.

### Gestufte Patches {#staged-patches}

Bei einem gestuften Patch nimmt kein Lauf den neuen Zweig, bevor Sie es sagen.
Der Server erlaubt das erst, wenn jeder laufende Worker der Task-Queue die
Änderung kennt.

Setzen Sie zuerst auf jedem Server-Knoten `DW_WORKFLOW_TURN_ENROLLMENT=true`.
Nur Läufe, die danach starten, können einen gestuften Patch nehmen.

1. **Tragen Sie die Änderungs-ID in die Einstellungen des Workers ein** und
   behalten Sie `patched()` im Workflow:

   | SDK | Einstellung |
   | --- | --- |
   | Go | `worker.Config{SupportedPatchIDs: []string{"orders.fraud-check"}}` |
   | PHP | `Worker::create($client, 'orders', supportedPatchIds: ['orders.fraud-check'])` |
   | Python | `Worker(client, task_queue="orders", supported_patch_ids=["orders.fraud-check"])` |
   | Rust | `Worker::new(client, "orders").supported_patch_ids(&["orders.fraud-check"])?` |
   | TypeScript | `new Worker({ taskQueue: 'orders', supportedPatchIds: ['orders.fraud-check'] })` |

2. **Registrieren Sie die Änderung** mit einem Operator-Token für die
   Task-Queue:

   ```bash
   curl -fsS -X POST "$DURABLE_WORKFLOW_SERVER_URL/api/task-queues/orders/staged-workflow-patches" \
     -H "Authorization: Bearer $DW_OPERATOR_TOKEN" \
     -H "X-Namespace: default" \
     -H "X-Durable-Workflow-Control-Plane-Version: 2" \
     -H "Content-Type: application/json" \
     -d '{"change_id": "orders.fraud-check"}'
   ```

3. **Stellen Sie die neuen Worker bereit.** Ein `GET` auf dieselbe Adresse zeigt
   die Änderung als `unready`, bis jeder Workflow-Worker der Queue sie nennt.
   Danach zeigt es `inactive`. Alle Läufe nehmen weiterhin den alten Zweig.
4. **Aktivieren Sie die Änderung:** Senden Sie dasselbe `POST` an
   `.../staged-workflow-patches/activate`. Von nun an nimmt ein Lauf, der die
   Änderung zum ersten Mal erreicht, den neuen Zweig. Das lässt sich nicht
   rückgängig machen.

Kehren Sie zu Workern zurück, die die Änderung nicht kennen, nehmen neue
Entscheidungen wieder den alten Zweig. Läufe, die schon eine Entscheidung haben,
warten auf einen Worker, der die Änderung kennt. Lassen Sie also einen laufen,
bis sie fertig sind.

## Den alten Zweig entfernen {#check-version-usage}

Prüfen Sie zuerst, dass kein offener Lauf ihn braucht:

```bash
dw workflow:version-usage orders.process orders.fraud-check --min-version=1
```

Der alte Zweig kann weg, wenn **legacy** und **unknown** beide null sind.
Unknown sind die Läufe ohne aufgezeichnete Antwort: Sie haben die Stelle
passiert, bevor es die Änderung gab, oder sie noch nicht erreicht.

| Wo | Wie |
| --- | --- |
| Waterline | Die Seite **Version usage**. |
| CLI | `dw workflow:version-usage <workflow-type> <change-id> --min-version=N`, mit `--state`, `--limit`, `--namespace` und `--json`. |
| Server-API | `GET /api/workflow-version-usage` |
| Go | `c.WorkflowVersionUsage(ctx, client.VersionUsageOptions{WorkflowType: "orders.process", ChangeID: "orders.fraud-check", MinVersion: 1})` |
| PHP | `$client->workflowVersionUsage('orders.process', 'orders.fraud-check', 1)` |
| Python | `await client.workflow_version_usage("orders.process", "orders.fraud-check", 1)` |
| Rust | `client.workflow_version_usage(VersionUsageOptions::new("orders.process", "orders.fraud-check", 1)).await?` |
| TypeScript | Keine Client-Methode; verwenden Sie die CLI oder die Server-API. |

### `patched()` ersetzen {#deprecate-patch}

Löschen Sie den alten Zweig und setzen Sie `deprecatePatch()` an die Stelle von
`patched()`. Damit funktioniert das Replay der Läufe weiter, die die Antwort in
ihrer Historie haben. Sie können den Aufruf entfernen, wenn keiner dieser Läufe
mehr offen ist. Lassen Sie ihn bis dahin stehen.

| SDK | Aufruf |
| --- | --- |
| Go | `workflow.DeprecatePatch(ctx, "orders.fraud-check")` |
| PHP | `$context->deprecatePatch('orders.fraud-check');` |
| Python | `yield ctx.deprecate_patch("orders.fraud-check")` |
| Rust | `ctx.deprecate_patch("orders.fraud-check")?;` |
| TypeScript | `await ctx.deprecatePatch('orders.fraud-check');` |

Bei einem gestuften Patch behalten Sie die Änderungs-ID in den Einstellungen des
Workers, solange `deprecatePatch()` im Code steht.

### Eine Änderung mit mehreren Versionen {#get-version}

Wenn Sie dieselbe Stelle noch einmal ändern, nimmt `getVersion()` die älteste
und die neueste Version entgegen, die Ihr Code unterstützt, und gibt die zurück,
die laufen soll. Neue Läufe bekommen die neueste. Läufe, die diese Stelle vor
der ersten Änderung passiert haben, bekommen `-1`.

| SDK | Aufruf |
| --- | --- |
| Go | `version, err := workflow.GetVersion(ctx, "orders.pricing", workflow.DefaultVersion, 2)` |
| PHP | `$version = $context->getVersion('orders.pricing', -1, 2);` |
| Python | `version = yield ctx.get_version("orders.pricing", -1, 2)` |
| Rust | `let version = ctx.get_version("orders.pricing", -1, 2)?;` |
| TypeScript | `const version = await ctx.getVersion('orders.pricing', DEFAULT_VERSION, 2);` |

Behalten Sie einen Zweig für jede Version zwischen den beiden. Um die älteste zu
entfernen, erhöhen Sie das Minimum nach derselben Prüfung, mit `--min-version`
gleich dem neuen Minimum.

## Einen neuen Workflow-Typ verwenden {#new-type}

Ändern sich die meisten Schritte, machen Versionsmarker den Code schwer lesbar.
Registrieren Sie dann neben dem ersten einen zweiten Workflow, etwa
`orders.process.v2`:

1. Stellen Sie Worker bereit, die beide Typen registrieren.
2. Starten Sie neue Läufe mit dem neuen Typ.
3. Entfernen Sie den alten Typ, wenn keiner seiner Läufe mehr offen ist.

Ein Workflow, der [Continue-as-new](./continue-as-new.md) verwendet, beginnt
wieder mit einer leeren Historie. Der neue Lauf hat keine Versionsmarker und
nimmt die neuen Zweige, aber seine Eingabe stammt vom alten Code. Lesen Sie die
alte Eingabe weiter, bis jeder Workflow mit dem neuen Code fortgesetzt wurde.

## Wenn ein Lauf dem neuen Code nicht folgen kann {#blocked-run}

Der Lauf hält an und bleibt offen, seine Historie bleibt unverändert. Waterline
zeigt „Replay blocked“. Dort und mit `dw workflow:describe <workflow-id>` sehen Sie die Stelle im
Code und wann der nächste Versuch ist.

**Was zu tun ist:** Stellen Sie Code bereit, der den Lauf wiedergeben kann: den
alten Code oder den neuen mit einem `patched()`-Aufruf. Der Lauf geht dann von
selbst weiter. Der Server versucht ihn immer wieder, im Abstand von höchstens fünf
Minuten, und etwa innerhalb einer Minute, nachdem ein neuer Worker gestartet ist.
Um es sofort zu versuchen, führen Sie `dw workflow:repair <workflow-id>` aus.

Ein Signal, das eintraf, während der Lauf blockiert war, geht nicht verloren.
Wartet der Lauf mit einem Zeitlimit, zählt das Signal, wenn es vor dessen Ablauf
eingetroffen ist.

Bei einer Exception in Ihrem Workflow-Code ist es anders, denn sie kann den Lauf
als fehlgeschlagen beenden. In Python löst zum Beispiel `order["amount_cents"]`
bei einer alten Bestellung `KeyError` aus. Auch das findet der Replay-Test. Wie
Sie einen fehlgeschlagenen Lauf ab seinem letzten guten Schritt fortsetzen,
steht unter [Redrive](../failures-and-recovery.md#redrive). Das setzt denselben
Workflow-Code voraus. Erledigen Sie es also, bevor Sie eine Änderung
bereitstellen.
