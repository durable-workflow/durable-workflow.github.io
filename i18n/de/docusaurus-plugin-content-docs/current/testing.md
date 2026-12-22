---
sidebar_position: 9
title: Testen
description: Testen Sie Durable-Workflow-Code ohne Server, gegen einen lokalen Entwicklungsserver und durch das Abspielen exportierter Historien vor einer Bereitstellung, mit den Testwerkzeugen des Go-, PHP-, Python-, Rust- und TypeScript-SDK.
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

Testen Sie Workflow-Code auf drei Ebenen:

1. **Ohne Server.** Führen Sie einen Workflow im Prozess mit gefälschten
   Aktivitäten aus, um seine Verzweigungen und Ergebnisse schnell zu prüfen.
2. **Gegen einen Entwicklungsserver.** Führen Sie echte Worker gegen einen
   lokalen Server aus, um zu prüfen, was der Server aufzeichnet, akzeptiert und
   ablehnt.
3. **Per Replay.** Spielen Sie aus echten Läufen exportierte Historien gegen
   Kandidatencode ab, bevor Sie ihn bereitstellen oder zurückrollen, um zu
   belegen, dass der neue Code für bereits bestehende Läufe dieselben
   Entscheidungen trifft.

Jede Ebene findet Probleme, die die anderen übersehen. Ein Lauf im Prozess
übt die Protokollprüfungen des Servers nicht aus, und Replay deckt nur die
Pfade ab, die aufgezeichnete Läufe tatsächlich genommen haben.

## Ohne Server testen {#test-without-a-server}

Jedes Beispiel testet denselben Workflow, der eine Bestellung über eine
`orders.charge`-Aktivität belastet und den Beleg zurückgibt.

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

`worker.RunWorkflowInProcess` führt den Workflow mit einer virtuellen Uhr durch
die Replay-Engine des Workers aus, sodass Timer sofort abgeschlossen werden. Es
unterstützt erfolgreiche Aktivitäten mit Standardoptionen, erfolgreiche lokale
Aktivitäten und aufeinanderfolgende Timer; jeder andere Befehl gibt einen Fehler
mit der bis dahin aufgezeichneten Historie zurück. `run.History` ist ein
Historienexport, den `worker.ReplayExport` akzeptiert. Geben Sie jedem
parallelen Test eine eigene `Registry`. Siehe [Workflows im Prozess
testen](https://go.durable-workflow.com/sdk/worker/#RunWorkflowInProcess) in der
Go-Dokumentation, und führen Sie
[`workflowcheck`](./polyglot/go.md#workflowcheck) in der CI aus, um
replay-unsichere Aufrufe zu finden.

</TabItem>
<TabItem value="php" label="PHP">

```php
<?php

use DurableWorkflow\Client;
use DurableWorkflow\Testing\InMemoryTransport;
use DurableWorkflow\Testing\WorkerTestHarness;
use DurableWorkflow\Worker;
use PHPUnit\Framework\TestCase;

final class ChargeOrderWorkflowTest extends TestCase
{
    public function testChargesTheOrder(): void
    {
        $client = new Client('http://durable-workflow.test', transport: new InMemoryTransport());
        $worker = (new Worker($client, 'orders'))
            ->register(ChargeOrderWorkflow::class, PaymentActivities::class);
        $harness = new WorkerTestHarness($worker);

        $harness->assertWorkflowEmits('orders.charge-order', 'schedule_activity', ['1042', 4200]);
        $harness->assertActivityResult('orders.charge', 'receipt-1042', ['1042', 4200]);
    }
}
```

`WorkerTestHarness` führt die Handler eines registrierten Workers aus, ohne
einen Server abzufragen. `runWorkflow()` führt einen Workflow-Task gegen die
übergebene Historie aus und gibt die Befehle zurück, die er senden würde;
`runActivity()`, `runQuery()` und `runUpdate()` rufen diese Handler direkt auf,
und zu jedem gibt es ein `assert…`-Gegenstück. `WorkflowClientFake` zeichnet
die Starts, Signale und Updates auf, die Anwendungscode über einen Client
sendet. Siehe den
[PHP-Testleitfaden](https://php.durable-workflow.com/build/testing/).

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

`WorkflowEnvironment` treibt einen Workflow in einem Prozess bis zum
Abschluss. Es löst Aktivitäten und Kind-Workflows aus den Ergebnissen oder
Funktionen auf, die Sie registrieren, löst Timer und Seiteneffekte sofort aus,
stellt eingereihte Signale zu und folgt Continue-as-new. Eine Aktivität ohne
registriertes Ergebnis löst `KeyError` aus, sodass eine fehlende Fixture
deutlich fehlschlägt. `env.runs` behält die Historie jedes Laufs für weitere
Assertions. Siehe [Testen](./polyglot/python.md#testing) im
Python-SDK-Leitfaden.

</TabItem>
<TabItem value="rust" label="Rust">

```rust
use durable_workflow::{Result, json, testing::{WorkflowEnvironment, WorkflowHistory}};

pub async fn test_charge_order() -> Result<()> {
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

`testing::WorkflowEnvironment` führt registrierte Workflows und Aktivitäten im
aktuellen Prozess aus, ohne Server. `run_activity()` führt einen
Aktivitätsversuch aus, `mock_activity()` ersetzt eine Aktivität explizit, und
`run_workflow()` führt einen Workflow bis zum Abschluss aus und überspringt
dabei Timer- und Wiederholungsverzögerungen. `from_worker(worker)` verwendet
die Registrierungen einer Anwendung wieder. Signale, Kind-Workflows,
Worker-Sitzungen, Continue-as-new und Abbruch brauchen Integrationstests; die
Umgebung gibt für sie `Error::Testing` zurück. Siehe
[Offline-Tests und Replay](./polyglot/rust.md#offline-testing-and-replay) im
Rust-SDK-Leitfaden.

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
[Workflows im Prozess testen](./polyglot/typescript.md#in-process-tests) im
TypeScript-SDK-Leitfaden.

</TabItem>
</Tabs>

## Gegen einen Entwicklungsserver testen {#test-against-a-development-server}

`dw server:start-dev` führt einen lokalen Server mit einer gebündelten
SQLite-Datenbank aus und braucht weder Docker noch eine separate Installation.
Starten Sie einen pro Testlauf, richten Sie Client und Worker des SDK darauf
aus und stoppen Sie ihn danach:

```bash
dw server:start-dev --port=0 --data-dir=./workflow-test-data --token-file=./dev.token
```

`--port=0` wählt einen freien Port und gibt den Endpunkt aus. Verwenden Sie pro
Lauf ein frisches Datenverzeichnis, damit Tests die Workflows der anderen nicht
sehen. Die Optionen beschreibt
[`dw server:start-dev`](./polyglot/cli-reference.md#local-development-server).

Ein Entwicklungsserver testet, was ein Lauf im Prozess nicht kann: Protokoll-
und Fähigkeitsprüfungen, Task-Leases und Wiederholungen, Timer auf der Uhr des
Servers, Signale, Updates, Kind-Workflows, Worker-Sitzungen, externen
Payload-Speicher und Historienexport.

In Go startet das Modul `workflowtest`
(`go.durable-workflow.com/sdk/workflowtest` v1.19.16) diesen Server für jeden
Test. Es lädt beim ersten Gebrauch die festgelegte CLI 2.39.0 herunter und
verifiziert sie, deren Server Native Server 3.74.0 ist, und gibt jedem Test
einen freien Loopback-Port, ein eigenes Datenverzeichnis und ein frisches
Token:

```go
package orders

import (
	"testing"

	"go.durable-workflow.com/sdk/client"
	"go.durable-workflow.com/sdk/workflowtest"
)

func TestChargeOrderOnServer(t *testing.T) {
	server := workflowtest.StartDevServer(t)
	sdk, err := client.New(client.Config{Endpoint: server.Endpoint(), Token: server.Token()})
	if err != nil {
		t.Fatal(err)
	}
	_ = sdk // Start a worker and the workflow, then check the result.
}
```

`server.ExportHistory(ctx, workflowID, runID)` gibt den Historienexport des
Laufs für `worker.ReplayExport` zurück, und `server.Restart(t)` startet den
Server an Ort und Stelle neu, mit derselben Adresse und denselben Daten. Siehe
[Mit einem Entwicklungsserver testen](./polyglot/go.md#testing) im
Go-SDK-Leitfaden.

## Replay vor Bereitstellung oder Rollback {#replay-before-deployment}

Replay führt Kandidatencode für Workflows gegen eine aufgezeichnete Historie
aus, ohne eine Aktivität auszuführen. Trifft der Code eine andere Entscheidung
als die aufgezeichnete, ruft er etwa eine andere Aktivität auf oder ruft er sie
in einer anderen Reihenfolge auf, meldet Replay an diesem Schritt
Nichtdeterminismus. Ein Lauf in Produktion würde seinen nächsten Workflow-Task
auf dieselbe Weise fehlschlagen lassen. Die Regeln, die Code deterministisch
halten, beschreibt
[Workflow-Einschränkungen](./constraints/workflow-constraints.md); wie Sie Code
ändern, den offene Läufe noch erneut abspielen, beschreibt
[Versionierung](./features/versioning.md).

### Historien sammeln {#collect-histories}

Exportieren Sie repräsentative Läufe vom Server:

```bash
dw workflow:history-export "$WORKFLOW_ID" "$RUN_ID" --output-file="replay/$RUN_ID.json"
```

`GET /api/workflows/{workflowId}/runs/{runId}/history/export` gibt dasselbe
Bundle zurück. Wählen Sie offene und kürzlich geschlossene Läufe, die die
Pfade für Aktivitäten, Wiederholungen, Signale, Updates, Kind-Workflows, Timer
und Versionsmarker abdecken, auf die der Kandidat treffen kann, und behalten
Sie jede Generation eines Laufs, der mit Continue-as-new fortgesetzt wurde.
Das Go-SDK spielt nur geschlossene Läufe ab.

Verwenden Sie vollständige Historien. Der Server kennzeichnet den Export eines
bereinigten Laufs mit `history_complete: false` und
`workflow.details_state: pruned`, und ein solcher Export kann nicht erneut
abgespielt werden. Ein Lauf, der eine Ursachenkette eines Aktivitätsfehlers
enthält, wird nur im portablen Historienumschlag exportiert; siehe
[Einen Lauf mit Ursachen exportieren](./failures-and-recovery.md#cause-chain-export).
Ein Export behält Referenzen auf externe Payloads, sodass Replay auch die
referenzierten Objekte braucht; siehe
[Aufbewahrung und Archivierung](./retention.md#export-before-pruning).

Führen Sie Replay in der CI mit genau dem Build aus, den Sie bereitstellen
werden, und ohne Produktionszugangsdaten. Spielen Sie vor einem Rollback auch
Historien, die der neuere Build geschrieben hat, gegen den älteren Build ab.
Ein erfolgreiches Replay deckt nur die aufgezeichneten Pfade und das
aufgezeichnete Präfix eines offenen Laufs ab, nicht Verzweigungen, die noch
kein Lauf genommen hat.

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

`worker.ReplayDirectory` spielt jeden Export in einem Verzeichnis ab,
`worker.ReplayExport` spielt einen ab, und `worker.ReplayContinuation` spielt
einen Lauf ab, der mit Continue-as-new fortgesetzt wurde. Eine Abweichung wird
als `*worker.ShapeMismatch` mit den aufgezeichneten und den geschriebenen
Befehlen, der Historiensequenz und der Quellzeile gemeldet. Siehe
[Replay](https://go.durable-workflow.com/sdk/worker/#ReplayDirectory) in der
Go-Dokumentation.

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

`Replayer::replay()` nimmt die Historienereignisse des Exports, die ursprüngliche
Eingabe und die Queue entgegen. `Replayer::replayPortableHistory()` nimmt einen
geschlossenen Lauf entgegen, den `Client::exportPortableWorkflowHistory()` exportiert
hat, und verifiziert ihn zusätzlich. Erstellen
Sie den `Replayer` mit dem Payload-Codec der Anwendung. Eine Abweichung wirft
`NonDeterministicWorkflow`, dessen `workflowSource()` die geschriebene Methode,
Datei und Zeile nennt. Siehe den
[PHP-Testleitfaden](https://php.durable-workflow.com/build/testing/).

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

`Replayer.replay()` verifiziert einen portablen Historienexport und spielt ihn
ab oder nimmt rohe Historienereignisse mit der ursprünglichen Starteingabe
entgegen. Eine Abweichung löst `NonDeterministicReplayError` aus.
`verify_replay()` gibt stattdessen einen Bericht zurück, mit der geschriebenen
Funktion, Datei und Zeile einer Abweichung. Siehe
[Replay-Tests gegen Produktionshistorie](./polyglot/python.md#replay-testing-against-production-history)
im Python-SDK-Leitfaden.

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

`WorkflowEnvironment::replay` führt den registrierten Workflow gegen den
Export aus, ohne Aktivitäten aufzurufen. Eine Abweichung gibt
`Error::NonDeterministicReplay` mit der Sequenz des Schritts und den erwarteten
und tatsächlichen Befehlen zurück. Der Export eines offenen Laufs kann statt
eines Abschlusses ein offenes Präfix melden; prüfen Sie das Ergebnis, das Sie
erwarten. Siehe
[Einen exportierten Lauf abspielen](./polyglot/rust.md#rust-replay-export) im
Rust-SDK-Leitfaden.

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

`replay()` führt eine Workflow-Definition gegen einen exportierten Lauf aus, ohne
Server und ohne Worker, und gibt die Schritte zurück, die der Code als Nächstes
senden würde. Ein `outcome` von `nondeterminism` nennt die Sequenz und das
aufgezeichnete Ereignis, zu dem der Code nicht mehr passt. `replay()` akzeptiert
auch die Ereignisse, die `WorkflowHandle.history()` zurückgibt. Siehe
[Replay-Tests](./polyglot/typescript.md#replay) im TypeScript-SDK-Leitfaden.

</TabItem>
</Tabs>

## Tests mit Verzögerungen schnell halten {#keeping-delay-tests-fast}

Timer-Verzögerungen und Wiederholungsabstände auf dem Server verwenden ganze
Sekunden, sodass eine Verzögerung mit Bruchteilen einen Test nicht schneller
macht: Ein SDK, das 100 ms akzeptiert, rundet sie auf eine Sekunde auf.

- Runner im Prozess warten nicht. Die virtuelle Uhr von Go schließt Timer
  sofort ab, das `WorkflowEnvironment` von Python löst Timer sofort aus, und
  das `WorkflowEnvironment` von Rust überspringt Timer- und
  Wiederholungsverzögerungen.
- Ein Entwicklungsserver wartet in Echtzeit. Machen Sie die Verzögerung zu
  einer Workflow-Eingabe oder Einstellung, halten Sie sie in
  Integrationstests kurz, und behalten Sie einen separaten Test des echten
  Zeitplans.
- Halten Sie Wiederholungsbudgets endlich. Ein Wiederholungsabstand von null
  Sekunden in einem Test übt die Wiederholungsergebnisse aus, ohne zu warten.
- Das Ändern der Uhr eines Testprozesses ändert nicht die Uhr des Servers.

## Siehe auch {#see-also}

- [Fehler und Wiederherstellung](./failures-and-recovery.md)
- [Versionierung](./features/versioning.md)
- [Worker und Server ohne Unterbrechung bereitstellen](./polyglot/worker-build-id-rollout.md)
