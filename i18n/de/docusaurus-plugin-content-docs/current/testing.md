---
sidebar_position: 9
title: Testen
description: Testen Sie Workflows ohne Server, mit einem Entwicklungsserver und durch das erneute Abspielen aufgezeichneter Läufe vor dem Deployment, in Go, PHP, Python, Rust und TypeScript.
tags:
  - testing
  - replay
  - operations
keywords:
  - Workflow-Tests
  - Replay-Tests
  - Historienexport
  - Entwicklungsserver
  - Nichtdeterminismus
---

import Tabs from '@theme/Tabs';
import TabItem from '@theme/TabItem';

# Testen {#testing}

Es gibt drei Arten von Tests, und jede findet andere Fehler:

1. **[Ohne Server.](#test-without-a-server)** Prüfen Sie die Verzweigungen und
   das Ergebnis eines Workflows in Millisekunden, mit Attrappen für seine
   Aktivitäten.
2. **[Mit einem Entwicklungsserver.](#test-against-a-development-server)**
   Lassen Sie Ihren echten Worker laufen, für alles, was die erste Art nicht
   kann.
3. **[Replay.](#replay-before-deployment)** Bevor Sie geänderten Workflow-Code
   ausliefern, prüfen Sie, ob die offenen Läufe damit weitermachen können.

## Ohne Server testen {#test-without-a-server}

Alle Beispiele testen denselben Workflow. Er rechnet mit der Aktivität
`orders.charge` eine Bestellung ab und gibt die Quittung zurück.

<Tabs groupId="sdk-language">
<TabItem value="go" label="Go" default>

```go
package orders

import (
	"context"
	"testing"
	"time"

	dw "go.durable-workflow.com/sdk"
	"go.durable-workflow.com/sdk/worker"
	"go.durable-workflow.com/sdk/workflow"
)

type Order struct {
	ID     string
	Amount int
}

var (
	ChargeOrder = dw.Workflow[Order, string]("orders.charge-order")
	Charge      = dw.Activity[Order, string]("orders.charge")
)

func chargeOrder(ctx workflow.Context, order Order) (string, error) {
	return workflow.CallActivity(ctx, Charge, order)
}

func TestChargeOrder(t *testing.T) {
	var registry worker.Registry
	if err := worker.RegisterWorkflow(&registry, ChargeOrder, chargeOrder); err != nil {
		t.Fatal(err)
	}
	fakeCharge := func(_ context.Context, order Order) (string, error) {
		return "receipt-" + order.ID, nil
	}
	if err := worker.RegisterActivity(&registry, Charge, fakeCharge); err != nil {
		t.Fatal(err)
	}
	start := time.Date(2026, 12, 1, 9, 0, 0, 0, time.UTC)
	run, err := worker.RunWorkflowInProcess(t.Context(), &registry, ChargeOrder, Order{ID: "1042", Amount: 4200}, start)
	if err != nil {
		t.Fatal(err)
	}
	if run.Result != "receipt-1042" {
		t.Fatalf("result = %q", run.Result)
	}
	if err := worker.ReplayExport(t.Context(), &registry, run.History); err != nil {
		t.Fatal(err)
	}
}
```

Der Test hat eine eigene Uhr, deshalb kostet ein Timer von einem Tag keine Zeit.
Geben Sie im Aufruf an, was wann passiert: Mit
`worker.InProcessSignal(Approve, Approval{By: "ada"}, time.Hour)` als letztem
Argument trifft das Signal nach einer Stunde in der Zeit des Workflows ein.
`worker.InProcessCancellation` bricht den Lauf ab, und `worker.InProcessChild`
liefert das Ergebnis eines Kind-Workflows. Wenn nichts einen Wartevorgang
beendet, nennt der Fehler, worauf der Workflow wartet.

Die letzten Zeilen spielen den Lauf erneut ab. Das findet Code, der [keinen
Replay verträgt](./polyglot/go.md#replay-safe-code). Geben Sie jedem parallelen
Test seine eigene `Registry`. Alle Optionen stehen in der
[Go-Dokumentation](https://go.durable-workflow.com/sdk/worker/#RunWorkflowInProcess).

</TabItem>
<TabItem value="php" label="PHP">

```php
<?php

use DurableWorkflow\Attribute\Activity;
use DurableWorkflow\Attribute\Workflow;
use DurableWorkflow\Client;
use DurableWorkflow\Testing\InMemoryTransport;
use DurableWorkflow\Testing\WorkerTestHarness;
use DurableWorkflow\Worker;
use DurableWorkflow\Worker\ActivityContext;
use DurableWorkflow\Worker\WorkflowContext;
use PHPUnit\Framework\TestCase;

final class ChargeOrder
{
    #[Workflow('orders.charge-order')]
    public function run(WorkflowContext $context, string $orderId, int $amount): string
    {
        return $context->activity('orders.charge', [$orderId, $amount]);
    }
}

final class PaymentActivities
{
    #[Activity('orders.charge')]
    public function charge(ActivityContext $context, string $orderId, int $amount): string
    {
        return "receipt-{$orderId}";
    }
}

final class ChargeOrderTest extends TestCase
{
    public function testChargesTheOrder(): void
    {
        $client = new Client('http://test', transport: new InMemoryTransport());
        $harness = new WorkerTestHarness(
            Worker::create($client, 'orders')->register(ChargeOrder::class, PaymentActivities::class),
        );

        $harness->assertWorkflowEmits('orders.charge-order', 'schedule_activity', ['1042', 4200]);
        self::assertSame('receipt-1042', $harness->runActivity('orders.charge', ['1042', 4200]));
    }
}
```

`assertWorkflowEmits()` prüft den nächsten Schritt des Workflows. Um einen
späteren Schritt zu prüfen, übergeben Sie `runWorkflow()` die Historie bis
dorthin. `runActivity()`, `runQuery()` und `runUpdate()` rufen diese Methoden
direkt auf. Den Code, der Workflows startet und Signale sendet, testen Sie mit
`WorkflowClientFake`. Siehe
[Testing](https://php.durable-workflow.com/build/testing/) in der
PHP-Dokumentation.

</TabItem>
<TabItem value="python" label="Python">

```python
from durable_workflow import workflow
from durable_workflow.testing import WorkflowEnvironment


@workflow.defn(name="orders.charge-order")
class ChargeOrder:
    def run(self, ctx, order_id, amount):
        return (yield ctx.schedule_activity("orders.charge", [order_id, amount]))


def test_charge_order():
    env = WorkflowEnvironment()
    env.register_activity("orders.charge", lambda order_id, amount: "receipt-" + order_id)
    assert env.execute_workflow(ChargeOrder, "1042", 4200) == "receipt-1042"
```

Der Test hat eine eigene Uhr, deshalb kostet ein Timer von einem Tag keine Zeit.
Geben Sie vor dem Lauf an, was wann passiert: Mit
`env.signal("approve", ["ada"], after=3600)` trifft das Signal nach einer Stunde
in der Zeit des Workflows ein. `env.cancel(after=60)` bricht den Lauf ab, und
`env.register_child_workflow_result` legt das Ergebnis eines Kind-Workflows
fest. Wenn nichts einen Wartevorgang beendet, nennt der Fehler, worauf der
Workflow wartet. Siehe [Tests](https://python.durable-workflow.com/guides/testing/#without-a-server) in
der Dokumentation des Python SDK.

</TabItem>
<TabItem value="rust" label="Rust">

```rust
use durable_workflow::{Result, json, testing::{WorkflowEnvironment, WorkflowHistory}};

#[tokio::test]
async fn charges_the_order() -> Result<()> {
    let mut env = WorkflowEnvironment::new()?;
    env.register_workflow("orders.charge-order", |ctx, input| async move {
        ctx.activity("orders.charge", input).await
    });
    env.mock_activity("orders.charge", |_, input| async move {
        Ok(json!(format!("receipt-{}", input[0].as_str().unwrap_or_default())))
    });

    assert_eq!(env.run_workflow("orders.charge-order", json!(["1042", 4200])).await?, json!("receipt-1042"));

    let history = WorkflowHistory::from_export(env.last_history().unwrap().export())?;
    assert!(env.replay(&history)?.completed);
    Ok(())
}
```

Der Test hat eine eigene Uhr, deshalb kostet ein Timer von einem Tag keine Zeit.
Geben Sie vor dem Lauf an, was wann passiert: Mit
`env.signal_after(Duration::from_secs(3600), "approve", json!(["ada"]))?` trifft
das Signal nach einer Stunde in der Zeit des Workflows ein. `env.cancel_after`
bricht den Lauf ab, und `env.mock_child_workflow` liefert das Ergebnis eines
Kind-Workflows. Wenn nichts einen Wartevorgang beendet, nennt der Fehler, worauf
der Workflow wartet. Die letzten Zeilen des Beispiels spielen den Lauf erneut
ab. Das findet Code, der [keinen Replay
verträgt](./polyglot/rust.md#rust-determinism-rules).

`WorkflowEnvironment::from_worker(worker)` übernimmt die Workflows und
Aktivitäten Ihres Workers. Siehe
[Testing](https://rust.durable-workflow.com/durable_workflow/guide/testing/index.html)
in der Rust-Dokumentation.

</TabItem>
<TabItem value="typescript" label="TypeScript">

```ts title="charge-order.test.ts"
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { WorkflowTestEnvironment } from '@durable-workflow/sdk/testing';
import { defineActivity, defineWorkflow } from '@durable-workflow/sdk/workflow';

const charge = defineActivity<[orderId: string, amount: number], string>('orders.charge');
const chargeOrder = defineWorkflow('orders.charge-order', async (ctx, orderId: string, amount: number) => ctx.activity(charge, orderId, amount));

test('charges the order', async () => {
  const env = new WorkflowTestEnvironment();
  env.mockActivity(charge, (_ctx, orderId) => `receipt-${orderId}`);
  const handle = await env.start(chargeOrder, { args: ['1042', 4200] });
  assert.equal(await handle.result(), 'receipt-1042');
});
```

`WorkflowTestEnvironment` führt einen Workflow und seine Kind-Workflows in einem
Prozess aus und überspringt Timer- und Wiederholungsverzögerungen. Das Handle
sendet Signale, Abfragen, Updates und Abbrüche. Eine Aktivität, für die es weder
eine Implementierung noch einen Fake gibt, lässt den Test fehlschlagen. Siehe
[`WorkflowTestEnvironment`](https://typescript.durable-workflow.com/api/sdk/testing/WorkflowTestEnvironment/) in der TypeScript-API-Referenz.

</TabItem>
</Tabs>

## Mit einem Entwicklungsserver testen {#test-against-a-development-server}

Für manches brauchen Sie einen Server: Abfragen, Updates, die Zeitlimits von
Aktivitäten, Worker-Sitzungen, den Abbruch eines Bereichs und Worker in
verschiedenen Sprachen, die zusammenarbeiten.

`dw server:start-dev` startet einen ohne Docker. Starten Sie ihn einmal für alle
Tests, verbinden Sie Ihren Client und Ihren Worker damit, und beenden Sie ihn am
Schluss:

```bash
dw server:start-dev --port=0 --data-dir="$(mktemp -d)"
```

Mit `--port=0` nimmt er einen freien Port und gibt die Adresse aus. Das Token
ist `dev-token`. Mit einem jedes Mal neuen Datenverzeichnis sehen die Tests
keine älteren Läufe. [Alle Optionen](./polyglot/cli.mdx#server-start-dev)

In Go übernimmt das Modul `workflowtest` das für Sie und startet für jeden Test
einen Server. Der Go-Leitfaden enthält [einen vollständigen
Test](./polyglot/go.md#testing).

## Replay vor Deployment oder Rollback {#replay-before-deployment}

Beim Replay läuft Ihr neuer Workflow-Code gegen die aufgezeichnete Historie
eines Laufs. Dabei wird keine Aktivität ausgeführt. Macht der Code einen anderen
Schritt als den aufgezeichneten, schlägt der Test fehl und nennt den Schritt. In
Produktion würde dieser Lauf an diesem Schritt anhalten, bis Sie passenden Code
ausliefern. Wie Sie Code ändern, ohne dass das passiert, steht unter [Einen
Workflow ändern, während Läufe offen sind](./features/versioning.md).

### Historien sammeln {#collect-histories}

Exportieren Sie Läufe von Ihrem Server:

```bash
dw workflow:history-export "$WORKFLOW_ID" "$RUN_ID" --output-file="replay/$RUN_ID.json"
```

Wählen Sie Läufe, die unterschiedlich verlaufen sind: mit einer Wiederholung,
einem Signal, einem abgelaufenen Zeitlimit. Replay prüft nur die Schritte, die
diese Läufe gemacht haben. Bewahren Sie die Dateien bei Ihren Tests auf, und
führen Sie den Replay in der CI aus. Spielen Sie vor einem Rollback auch Läufe
des neuen Codes mit dem alten Code ab.

- Das Go SDK spielt nur geschlossene Läufe ab.
- Ein Lauf, dessen Historie die
  [Aufbewahrung](./retention.md#export-before-pruning) gelöscht hat, kann nicht
  erneut abgespielt werden. In seinem Export steht `history_complete: false`.
- Ist eine Aktivität mit einer Liste von Ursachen fehlgeschlagen, braucht der
  Lauf [ein anderes
  Exportformat](./failures-and-recovery.md#cause-chain-export).
- Wenn Sie große Payloads in [externem
  Speicher](./features/external-payload-storage.md) ablegen, braucht der Replay
  Zugriff darauf.

### Replay mit jedem SDK {#service-sdk-replay}

<Tabs groupId="sdk-language">
<TabItem value="go" label="Go" default>

```go
package orders

import (
	"os"
	"testing"

	"go.durable-workflow.com/sdk/worker"
)

func TestReplayRecordedRuns(t *testing.T) {
	var registry worker.Registry
	if err := worker.RegisterWorkflow(&registry, ChargeOrder, chargeOrder); err != nil {
		t.Fatal(err)
	}
	if err := worker.ReplayDirectory(t.Context(), &registry, os.DirFS("replay")); err != nil {
		t.Fatal(err)
	}
}
```

`worker.ReplayDirectory` spielt jede Datei im Verzeichnis ab. Weicht ein Schritt
ab, ist der Fehler ein `*worker.ShapeMismatch` mit dem aufgezeichneten Schritt,
dem neuen Schritt und der Zeile in Ihrem Code. Für einen Lauf, der mit
continue-as-new fortgesetzt wurde, verwenden Sie
[`worker.ReplayContinuation`](https://go.durable-workflow.com/sdk/worker/#ReplayContinuation).

</TabItem>
<TabItem value="php" label="PHP">

```php
<?php

use DurableWorkflow\Codec\AvroPayloadCodec;
use DurableWorkflow\Exception\NonDeterministicWorkflow;
use DurableWorkflow\Worker;
use DurableWorkflow\Worker\Replayer;
use DurableWorkflow\Worker\ReplayResult;

function replayRecordedRun(Worker $worker, string $exportPath): ReplayResult
{
    $export = json_decode(file_get_contents($exportPath), true);
    $codec = new AvroPayloadCodec();

    try {
        return (new Replayer($codec))->replay(
            $worker->registeredHandler('workflow', 'orders.charge-order'),
            $export['history_events'],
            $codec->decodeEnvelope($export['payloads']['arguments']['data']),
            $worker->taskQueue,
        );
    } catch (NonDeterministicWorkflow $divergence) {
        throw new RuntimeException('Replay diverged: '.$divergence->getMessage(), previous: $divergence);
    }
}
```

Verwenden Sie den Payload-Codec Ihrer Anwendung. Weicht ein Schritt ab, erhalten
Sie eine `NonDeterministicWorkflow`, deren `workflowSource()` die Datei und die
Zeile nennt. `Replayer::replayPortableHistory()` nimmt den Export von
`Client::exportPortableWorkflowHistory()` entgegen und prüft auch, ob er
unverändert ist. Siehe
[Testing](https://php.durable-workflow.com/build/testing/) in der
PHP-Dokumentation.

</TabItem>
<TabItem value="python" label="Python">

```python
import json
from pathlib import Path

from durable_workflow import Replayer


def test_replay_recorded_runs():
    replayer = Replayer(workflows=[ChargeOrder])
    for path in sorted(Path("replay").glob("*.json")):
        replayer.replay(json.loads(path.read_text()))
```

Weicht ein Schritt ab, erhalten Sie einen `NonDeterministicReplayError`.
`verify_replay()` gibt stattdessen einen Bericht mit der Funktion, der Datei und
der Zeile zurück. Siehe [Replay-Tests gegen
Produktionshistorie](https://python.durable-workflow.com/guides/testing/#replay-a-recorded-run)
in der Dokumentation des Python SDK.

</TabItem>
<TabItem value="rust" label="Rust">

```rust
use durable_workflow::testing::{WorkflowEnvironment, WorkflowHistory};

pub fn replay_recorded_run(env: &WorkflowEnvironment, path: &str) -> Result<(), Box<dyn std::error::Error>> {
    let export = serde_json::from_slice(&std::fs::read(path)?)?;
    let history = WorkflowHistory::from_export(export)?;
    let report = env.replay(&history)?;
    assert!(report.completed);
    Ok(())
}
```

Weicht ein Schritt ab, erhalten Sie einen `Error::NonDeterministicReplay` mit
dem Schritt, dem, was aufgezeichnet wurde, und dem, was Ihr Code jetzt macht.
Beim Export eines noch offenen Laufs ist `report.completed` gleich `false`.
Lassen Sie diese Zeile dann weg. Siehe
[Testing](https://rust.durable-workflow.com/durable_workflow/guide/testing/index.html)
in der Rust-Dokumentation.

</TabItem>
<TabItem value="typescript" label="TypeScript">

```ts title="replay-charge-order.ts"
import { readFile } from 'node:fs/promises';
import { replay } from '@durable-workflow/sdk/testing';
import { defineActivity, defineWorkflow } from '@durable-workflow/sdk/workflow';

const charge = defineActivity<[orderId: string, amount: number], string>('orders.charge', {
  startToCloseTimeout: 30,
});

export const chargeOrder = defineWorkflow('orders.charge-order', async (ctx, orderId: string, amount: number) => {
  return await ctx.activity(charge, orderId, amount);
});

const run = JSON.parse(await readFile('replay/order-1042.json', 'utf8'));
const result = await replay(chargeOrder, run);
if (result.outcome === 'nondeterminism') {
  throw new Error(result.nondeterminism.message);
}
```

Weicht ein Schritt ab, ist `outcome` gleich `nondeterminism`, und die Meldung
nennt den aufgezeichneten Schritt. `replay()` nimmt auch das entgegen, was
`WorkflowHandle.history()` zurückgibt. Siehe
[`replay()`](https://typescript.durable-workflow.com/api/sdk/testing/) in der TypeScript-API-Referenz.

</TabItem>
</Tabs>

## Tests mit Verzögerungen schnell halten {#keeping-delay-tests-fast}

Ohne Server kosten Timer und die Pausen zwischen Wiederholungen keine Zeit. Ein
Entwicklungsserver wartet wirklich, und zwar immer ganze Sekunden: Aus 100 ms
wird eine Sekunde. Machen Sie die Verzögerung deshalb zu einer Eingabe oder
einer Einstellung Ihres Workflows, und halten Sie sie im Test kurz. Wenn Sie die
Uhr in Ihrem Testprozess ändern, ändert das die Uhr des Servers nicht.

## Siehe auch {#see-also}

- [Fehler und Wiederherstellung](./failures-and-recovery.md)
- [Einen Workflow ändern, während Läufe offen sind](./features/versioning.md)
- [Worker und Server ohne Unterbrechung
  bereitstellen](./polyglot/worker-build-id-rollout.md)
