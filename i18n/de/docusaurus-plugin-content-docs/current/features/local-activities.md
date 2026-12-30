---
sidebar_position: 23
title: Lokale Aktivitäten
description: Führen Sie eine kurze Aktivität während ihres Workflow-Tasks im Workflow-Worker aus, mit den Versuchen, Wiederholungen und dem Ergebnis, die der Durable Workflow Server als gewöhnliche Aktivitätshistorie aufzeichnet, im Go-, PHP-, Python-, Rust- und TypeScript-SDK.
tags:
  - activities
  - workers
  - execution
keywords:
  - lokale Aktivitäten
  - localActivity
  - record_local_activity
  - Aktivität im selben Prozess
  - Lease des Workflow-Tasks
---

import Tabs from '@theme/Tabs';
import TabItem from '@theme/TabItem';
import SdkSupport from '@site/src/components/SdkSupport';

# Lokale Aktivitäten {#local-activities}

Eine lokale Aktivität läuft im Workflow-Worker, während er einen Workflow-Task
hält, statt über eine Aktivitäts-Task-Queue zu gehen. Der Worker führt die
Versuche selbst aus und meldet sie mit dem Abschluss des Tasks. Der Server
zeichnet sie als gewöhnliche Aktivitätshistorie auf, sodass Replay,
Historienexport und Waterline eine Aktivität wie jede andere sehen, als lokal
gekennzeichnet.

Verwenden Sie eine lokale Aktivität für kurze, idempotente Arbeit, die der
Workflow-Worker selbst erledigen kann, etwa einen Cache-Lesezugriff, eine
schnelle Validierung oder einen Aufruf an einen schnellen internen Dienst.
Verwenden Sie eine gewöhnliche [Aktivität](../defining-workflows/activities.md)
für langsame Ein-/Ausgabe, CPU-intensive Arbeit, Arbeit, die eigene Worker oder
eine eigene Queue braucht, und alles, was weiterlaufen soll, wenn der
Workflow-Worker verloren geht.

## Was der Server aufzeichnet {#what-the-server-records}

Eine lokale Aktivität erreicht den Server als `record_local_activity`-Befehl in
einem Workflow-Task-Abschluss. Der Befehl enthält den Aktivitätstyp, seine
Argumente, seine Wiederholungs- und Timeout-Einstellungen, jeden Versuch, den
der Worker ausgeführt hat, mit seinem Ergebnis und seinen Heartbeats, sowie das
endgültige Ergebnis oder den endgültigen Fehlschlag. Der Server:

- verlangt, dass der Befehl seine Versuche auflistet;
- verlangt, dass der Worker, der den Task hält, die Fähigkeit
  `local_activities` registriert und in seinem Fähigkeitsmanifest als
  unterstützt markiert hat, und lehnt andernfalls mit
  `409 worker_capability_not_supported` ab;
- lehnt die Optionen ab, die nur für eine eingereihte Aktivität sinnvoll sind:
  eine Task-Queue, eine Worker-Sitzung und einen Schedule-to-Start-Timeout;
- zeichnet die Aktivität in derselben Transaktion wie den Rest des Abschlusses
  auf: `ActivityScheduled`, `ActivityStarted`, ein
  `ActivityHeartbeatRecorded` pro gemeldetem Heartbeat,
  `ActivityRetryScheduled` zwischen Versuchen und ein Endereignis:
  `ActivityCompleted`, `ActivityFailed`, `ActivityTimedOut` oder
  `ActivityCancelled`. Jedes Ereignis enthält `execution_mode: local` und
  `local_activity: true`, und die Optionen der Aktivitätsausführung zeichnen
  `execution_mode: local` auf;
- erzeugt keinen Aktivitäts-Task, sodass kein Aktivitäts-Worker jemals danach
  abfragt.

Der Server begrenzt jeden Befehl: höchstens 100 Versuche, höchstens 1.000
Heartbeats pro Versuch und pro Befehl, eine Versuchs- oder Heartbeat-Zeit von
höchstens sieben Tagen, ein Wiederholungsabstand von höchstens 86.400 Sekunden
und Fehlerdetails von höchstens 64 KiB. Er lehnt einen Abschluss ab, dessen
Befehl diese Grenzen verletzt, und zeichnet nichts daraus auf.

Worker können auch den vorbereiteten Pfad nutzen, den der Server als
`prepared_local_activities` ankündigt. Dort lässt der Server jeden Versuch zu,
bevor der Callback läuft, und zeichnet dessen Heartbeats und Ergebnis auf,
sobald sie eintreten. Diesen Pfad nimmt eine lokale Aktivität innerhalb eines
Abbruchbereichs oder einer parallelen Gruppe, sofern ein SDK das unterstützt.

Betreibermetriken zählen lokale Aktivitäten getrennt von eingereihten unter
`activities.local`, `activities.local_open` und
`activities.local_attempts`. Der Server veröffentlicht den Vertrag in
`GET /api/cluster/info` unter
`worker_protocol.server_capabilities.local_activities`.

## Eine lokale Aktivität aufrufen {#call-a-local-activity}

Jedes Beispiel validiert eine Adresse mit einer lokalen Aktivität, die drei
Versuche von jeweils höchstens zehn Sekunden erlaubt. Die Aktivität muss auf
demselben Worker registriert sein wie der Workflow.

<Tabs groupId="sdk-language">
<TabItem value="go" label="Go" default>

```go
package addresses

import (
	"time"

	dw "go.durable-workflow.com/sdk"
	"go.durable-workflow.com/sdk/worker"
	"go.durable-workflow.com/sdk/workflow"
)

type Address struct {
	Street string
	City   string
}

var Validate = dw.Activity[Address, bool]("addresses.validate")

func checkAddress(ctx workflow.Context, address Address) (bool, error) {
	return workflow.CallLocalActivityWithOptions(ctx, Validate, address, workflow.LocalActivityOptions{
		StartToCloseTimeout: 10 * time.Second,
		RetryPolicy:         &workflow.ActivityRetryPolicy{MaxAttempts: 3},
	})
}

func newWorker(registry *worker.Registry) *worker.Worker {
	return worker.New(registry, worker.Config{TaskQueue: "addresses", LocalActivities: true})
}
```

Der Worker aktiviert sie mit `worker.Config.LocalActivities`, und die
Registrierung schlägt auf einem Server, der sie nicht ankündigt, mit
`local_activities_unavailable` fehl. Eine lokale Aktivität kann auch in einem
Abbruchbereich oder einem `workflow.Parallel`-Zweig laufen, über den
vorbereiteten Pfad. Ein Worker mit einem Payload-`Protector` lehnt lokale
Aktivitäten ab. Siehe [Lokale
Aktivitäten](https://go.durable-workflow.com/sdk/workflow/#CallLocalActivity) in
der Go-Dokumentation.

</TabItem>
<TabItem value="php" label="PHP">

```php
<?php

use DurableWorkflow\Attribute\Workflow;
use DurableWorkflow\Worker\WorkflowContext;

final class CheckAddressWorkflow
{
    #[Workflow('addresses.check')]
    public function run(WorkflowContext $context, array $address): bool
    {
        return $context->localActivity('addresses.validate', [$address], [
            'start_to_close_timeout' => 10,
            'retry_policy' => ['max_attempts' => 3],
        ]);
    }
}
```

Jeder PHP-Worker unterstützt lokale Aktivitäten; eine Aktivierung ist nicht
nötig. `localActivity()` akzeptiert `retry_policy`, `start_to_close_timeout`,
`schedule_to_close_timeout` und `heartbeat_timeout` und wirft für jede andere
Option `InvalidArgumentException`. Ein Worker, der mit
`activityProcesses: true` und `enablePreparedLocalActivities: true`
erstellt wurde, nutzt den vorbereiteten Pfad, der auch eine
`cancellation_policy` erlaubt. Schalten Sie diese Option nur ein oder aus, wenn kein Lauf offen ist.

**Ohne `enablePreparedLocalActivities` kann in einem offenen Abbruchbereich keine lokale Aktivität
laufen.** Der Lauf bleibt dort
stehen. Verwenden Sie stattdessen eine normale Aktivität, oder führen Sie die lokale nach dem
Bereich aus. In einem abgebrochenen Bereich kann ein Aufräumen eine enthalten, in einem
[Abbruchschutz](./cancel-and-terminate.md#shield).

</TabItem>
<TabItem value="python" label="Python">

```python
from durable_workflow import workflow


@workflow.defn(name="addresses.check")
class CheckAddress:
    def run(self, ctx, address):
        return (yield ctx.local_activity(
            "addresses.validate",
            [address],
            start_to_close_timeout=10,
            retry_policy={"max_attempts": 3},
        ))
```

Jeder Python-Worker, der Workflows ausführt, unterstützt lokale Aktivitäten;
eine Aktivierung ist nicht nötig. `ctx.local_activity()` nimmt
`retry_policy`, `start_to_close_timeout`, `schedule_to_close_timeout`,
`heartbeat_timeout` und, auf dem vorbereiteten Pfad, `cancellation_policy`
entgegen. Ein Workflow, der Payload-Schutz verlangt, kann keine aufrufen.

</TabItem>
<TabItem value="rust" label="Rust">

```rust
use durable_workflow::{ActivityRetryPolicy, LocalActivityOptions, Worker, json};
use std::time::Duration;

pub fn configure(worker: Worker) -> Worker {
    let mut worker = worker.local_activities(true);
    worker.register_workflow("addresses.check", |ctx, input| async move {
        let address = input.get(0).cloned().unwrap_or_default();
        ctx.local_activity_with_options(
            "addresses.validate",
            LocalActivityOptions::new()
                .retry_policy(ActivityRetryPolicy::new(3))
                .start_to_close_timeout(Duration::from_secs(10)),
            json!([address]),
        )
        .await
    });
    worker
}
```

Der Worker aktiviert sie mit `Worker::local_activities(true)` und registriert
die Aktivität mit den gewöhnlichen Registrierungsmethoden. Asynchrone
Callbacks müssen an Tokio abgeben. Siehe [Lokale
Aktivitäten](https://rust.durable-workflow.com/durable_workflow/struct.LocalActivityOptions.html)
in der Rust-Dokumentation.

</TabItem>
<TabItem value="typescript" label="TypeScript">

```ts title="check-address.ts"
import { defineActivity, defineWorkflow } from '@durable-workflow/sdk/workflow';

interface Address {
  street: string;
  city: string;
}

const validate = defineActivity<[address: Address], boolean>('addresses.validate', {
  startToCloseTimeout: 10,
  retryPolicy: { maxAttempts: 3 },
});

export const checkAddress = defineWorkflow('addresses.check', async (ctx, address: Address) => {
  return await ctx.localActivity(validate, address);
});
```

Ein Worker, der Workflows ausführt, unterstützt lokale Aktivitäten; eine
Aktivierung ist nicht nötig. Eine lokale Aktivität läuft nur im Wurzelbereich
und außerhalb von `ctx.all()` und anderen Kombinatoren, und ihre Referenz kann
weder eine `taskQueue`, einen `scheduleToStartTimeout` noch die
Abbruchrichtlinie `abandon` setzen. Siehe
[`ctx.localActivity()`](https://typescript.durable-workflow.com/api/sdk/workflow/WorkflowContext/#localactivity) in der TypeScript-API-Referenz.

</TabItem>
</Tabs>

## Wiederholungen, Timeouts und Heartbeats {#retries-timeouts-and-heartbeats}

Der Worker führt jeden Versuch aus, während er den Workflow-Task hält, und
erneuert die Lease des Tasks, während der Versuch läuft. Die Timeouts bedeuten
dasselbe wie bei einer eingereihten Aktivität:

| Timeout | Begrenzt |
| --- | --- |
| `start_to_close_timeout` | Einen Versuch. Ohne gesetzten Timeout geben alle fünf SDKs einem Versuch eine Stunde. |
| `schedule_to_close_timeout` | Alle Versuche samt ihren Wiederholungsabständen zusammen. |
| `heartbeat_timeout` | Den Abstand zwischen zwei Heartbeats während eines Versuchs. |

Anders als eine gewöhnliche Aktivität hat eine lokale Aktivität einen einzigen
Versuch, sofern ihre Wiederholungsrichtlinie nicht mehr festlegt, denn jede
Wiederholung lässt den Workflow-Task warten. Eine Richtlinie erlaubt höchstens 100
Versuche. Ein Fehlschlag, der die Versuche ausschöpft, erreicht den Workflow-Code
als gewöhnlicher Aktivitätsfehlschlag des SDK, wie bei einer eingereihten
Aktivität; siehe [Fehler und
Wiederherstellung](../failures-and-recovery.md#handling-exceptions).

Auf dem Inline-Pfad wartet der Worker den Wiederholungsabstand jeder
Wiederholung ab, während er den Workflow-Task hält, sodass der gesamte
Wiederholungsplan in einen Workflow-Task passen muss. Halten Sie lokale
Aktivitäten kurz und ihre Wiederholungspläne klein, und verwenden Sie für lange
Pläne eine eingereihte Aktivität.

## Worker-Verlust und Replay {#worker-loss-and-replay}

Replay liest das aufgezeichnete Endereignis und gibt dessen Ergebnis oder
Fehlschlag zurück. Es führt eine abgeschlossene lokale Aktivität niemals erneut
aus.

Das Ergebnis ist erst dauerhaft, wenn der Server den Abschluss festschreibt.
Geht der Worker vorher verloren oder verliert er die Lease des Tasks, während
ein Versuch läuft, meldet er nichts. Die Lease des Workflow-Tasks läuft ab, ein
anderer Worker übernimmt den Task, spielt die Historie erneut ab und führt die
lokale Aktivität ab ihrem ersten Versuch erneut aus. Gestalten Sie lokale
Aktivitäten wiederholungssicher, etwa indem Sie dem aufgerufenen System einen
Idempotenzschlüssel übergeben.

Ein Worker, den Sie anhalten, etwa bei einem Deployment, schließt seine lokalen Aktivitäten
zuerst ab. Er hat dafür [so viel Zeit](../deployment.md#sdk-worker-pod-shutdown) wie für
gewöhnliche Aktivitäten.

Auf dem vorbereiteten Pfad wird ein Versuch, den ein verlorener Worker laufend
zurückgelassen hat, als unterbrochen aufgezeichnet, sobald seine Lease abläuft,
und wiederholt, wenn noch Versuche übrig sind.

## Zwischen lokaler und eingereihter Aktivität wählen {#choose-local-or-queued}

| Bedarf | Verwenden |
| --- | --- |
| Ein schneller, idempotenter Schritt, den der Workflow-Worker selbst erledigen kann | Eine lokale Aktivität |
| Langsame Ein-/Ausgabe, CPU-intensive Arbeit oder ein langer Wiederholungsplan | Eine eingereihte [Aktivität](../defining-workflows/activities.md) |
| Eine eigene Worker-Flotte, Task-Queue oder Ratenbegrenzung | Eine eingereihte Aktivität, mit [Task-Queue-Zulassung](../polyglot/task-queue-admission.md) |
| Mehrere Aktivitätsschritte auf einem Worker, der eine lokale Ressource hält | Eine [Worker-Sitzung](./worker-sessions.md) |
| Ein aufgezeichneter Wert ohne Wiederholungen, Timeouts oder Heartbeats | Ein [Seiteneffekt](./side-effects.md) |

## Unterstützung nach SDK {#support-by-sdk}

<SdkSupport features="local_activities" />

- **Go:** Lokale Aktivitäten laufen auch in Abbruchbereichen und
  parallelen Gruppen.
- **PHP:** `enablePreparedLocalActivities` schaltet den vorbereiteten Pfad ein.
- **TypeScript:** Lokale Aktivitäten laufen im Wurzelbereich, außerhalb von
  Kombinatoren.

Wann sich eine lokale Aktivität eignet, beschreibt [Welche Art von
Aktivität](../defining-workflows/activities.md#choosing-a-primitive).
