---
sidebar_position: 19
title: Timeouts
description: Ausführungs- und Lauf-Timeouts von Workflows, fristgesteuertes Cleanup, die Lease eines Workflow-Tasks und Aktivitäts-Timeouts, wie der Durable Workflow Server sie aufzeichnet und durchsetzt, mit Beispielen im Go-, PHP-, Python-, Rust- und TypeScript-SDK.
tags:
  - timeouts
  - deadlines
  - activities
keywords:
  - Workflow-Ausführungs-Timeout
  - Workflow-Lauf-Timeout
  - Aktivitäts-Timeout
---

import Tabs from '@theme/Tabs';
import TabItem from '@theme/TabItem';
import SdkSupport from '@site/src/components/SdkSupport';

# Timeouts {#timeouts}

Der Server setzt drei Arten von Fristen durch:

- **Workflow-Timeouts** begrenzen, wie lange ein Workflow laufen darf: die
  gesamte Ausführung oder jeden einzelnen Lauf.
- **Die Lease eines Workflow-Tasks** begrenzt, wie lange ein Worker einen
  Workflow-Task halten darf.
- **Aktivitäts-Timeouts** begrenzen, wie lange eine Aktivität warten, laufen
  oder ohne Heartbeat bleiben darf.

Jede Frist ist dauerhafter Zustand des Servers. Sie gilt weiter, nachdem der
Prozess, der sie gesetzt hat, beendet ist, und kein SDK und kein Worker setzt sie
im Auftrag des Servers durch.

## Workflow-Timeouts {#workflow-timeouts}

Ein Start kann zwei optionale Timeouts in ganzen Sekunden setzen:

- **`execution_timeout_seconds`** begrenzt den gesamten Workflow über alle
  Läufe hinweg. Der Server berechnet die Ausführungsfrist einmal beim Start,
  und jeder Lauf, der mit Continue-as-new fortgesetzt wird, behält sie.
- **`run_timeout_seconds`** begrenzt einen Lauf. Der Server berechnet bei jedem
  Start eines Laufs eine neue Lauffrist, auch nach Continue-as-new.

Der Server akzeptiert jeden Timeout von 1 bis 3.153.600.000 Sekunden und lehnt
jeden anderen Wert mit `422` ab. Ohne Timeout hat ein Lauf keine Frist dieser
Art, es sei denn, der Namespace setzt `max_workflow_execution_timeout_seconds`
oder `max_workflow_run_timeout_seconds`. Ein Namespace-Maximum ergänzt einen
ausgelassenen Timeout und begrenzt einen größeren. Die Startantwort und das
`WorkflowStarted`-Ereignis enthalten dann `workflow_timeout_limits` mit dem
angeforderten, dem maximalen und dem wirksamen Wert. Eine spätere Änderung des
Namespace verschiebt bestehende Fristen nicht. Describe zeigt die Timeouts und
beide Fristen. Kind-Workflows nehmen dieselben zwei Timeouts in ihren
Startoptionen entgegen, wobei der Lauf-Timeout den Ausführungs-Timeout nicht
überschreiten darf.

### Workflow-Timeouts beim Start setzen {#set-workflow-timeouts}

Jedes Beispiel startet `orders.await-payment` mit einem Ausführungs-Timeout von
24 Stunden und einem Lauf-Timeout von einer Stunde.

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

Jeder Timeout ist eine `time.Duration` in ganzen Sekunden; null lässt ihn
ungesetzt. Die `ScheduleAction` eines Zeitplans setzt `ExecutionTimeout` und
`RunTimeout` für die Läufe, die er startet; siehe [Zeitpläne](./schedules.md).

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

Übergeben Sie `0`, um einen Timeout nicht zu setzen. Ein lokales
`WorkflowResultOptions::timeout` beendet nur das Warten des Aufrufers; es ändert
den Lauf nicht.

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

### Was beim Ablauf einer Frist geschieht {#timeout-outcome-and-cleanup}

Wenn die Ausführungs- oder Lauffrist abläuft, schließt der Server den Lauf in
einer Transaktion:

- Er bricht die offenen Workflow-Tasks, offenen Aktivitäten (mit
  `ActivityCancelled`) und ausstehenden Timer (mit `TimerCancelled`) des Laufs
  ab;
- er zeichnet einen Fehlschlag mit der Kategorie `timeout` auf, setzt den Status
  des Laufs auf `failed` mit dem Abschlussgrund `timed_out` und hängt ein
  terminales `WorkflowTimedOut`-Ereignis an, dessen `timeout_kind`
  `execution_timeout` oder `run_timeout` ist;
- er wendet die Parent-Close-Richtlinie jedes offenen Kindes an und zeichnet,
  falls der Lauf selbst ein Kind ist, das Ergebnis in seinem Eltern-Workflow
  auf, sodass dessen Warten auf ihn endet.

Der Server setzt den Workflow-Code vorher nicht fort. Catch-Blöcke,
`finally`-Blöcke und Saga-Kompensationen im Workflow laufen nicht, wenn der
Server die Frist durchsetzt. Das Abbrechen der Ausführung einer Aktivität macht
eine bereits erzielte Wirkung nicht rückgängig, halten Sie Aktivitäten daher
idempotent.

Wenn Aufräumarbeiten vor einer fachlichen Frist erfolgen müssen, verwenden Sie
im Workflow-Code einen kürzeren dauerhaften Timer oder ein zeitlich begrenztes
Warten, führen Sie die Aufräumarbeiten dort aus und belassen Sie den
Workflow-Timeout als letzte Absicherung; siehe [Sagas](./sagas.md). Planen Sie
vor dieser Absicherung Zeit für Aktivitätswiederholungen und die Zuteilung an
Worker ein. Clients sehen einen abgelaufenen Lauf als fehlgeschlagenes Ergebnis;
Rust gibt zum Beispiel `Error::WorkflowTimedOut` mit dem Grund
`execution_timeout` oder `run_timeout` zurück.

## Fristgesteuertes Cleanup {#timeout-cleanup}

Ein Lauf kann stattdessen den letzten Teil seines Timeouts für Aufräumarbeiten
reservieren, indem er mit `timeout_cleanup_seconds` (1 bis 86.400) startet. Das
Budget wird vom bestehenden Timeout abgezogen und fügt nie Zeit danach hinzu:

- Der Start benötigt einen Ausführungs- oder Lauf-Timeout, und das Budget muss
  kürzer sein als jeder gesetzte Timeout. Mit
  `execution_timeout_seconds: 3600` und `timeout_cleanup_seconds: 300` erhält
  die Arbeit 55 Minuten und das Cleanup die letzten 5. Wählen Sie deutlich mehr
  als 60 Sekunden: Bei einigen SDK-Versionen
  [kann ein kürzeres Cleanup verloren gehen](./cancel-and-terminate.md#cleanup-steps).
- Der Server lässt den Start nur zu, wenn ein aktiver Worker an der Task-Queue
  die Fähigkeit `timeout_cleanup` meldet. Andernfalls lehnt er mit
  `422 timeout_cleanup_not_supported` ab und schreibt nichts.
- Wenn ein Worker die Arbeitsfrist bemerkt, zeichnet der Server
  `WorkflowTimeoutCleanupStarted` auf, und der Workflow erhält an seinem
  nächsten unaufgelösten dauerhaften Warten die kooperative
  Abbruchunterbrechung seines SDK mit der Ursache `timeout`. Workflow-Code kann
  dann innerhalb eines Abbruchschutzes Kompensationen ausführen.
- Der Lauf wird trotzdem als `failed` mit dem Abschlussgrund `timed_out` und
  einem terminalen `WorkflowTimedOut` geschlossen. Das Objekt
  `timeout_cleanup` an diesem Ereignis und `run.timeout_cleanup` in Describe
  zeichnen das Ergebnis des Cleanups auf: `completed`, `failed`,
  `expired` (der Timeout selbst ist abgelaufen, bevor das Cleanup fertig war)
  oder `preempted` (ein sofortiger Abbruch oder eine Beendigung hat es
  abgekürzt).

`completed` bedeutet, dass der Workflow-Code vor der Cleanup-Frist
zurückgekehrt ist oder die Unterbrechung erneut ausgelöst hat. Es beweist nicht,
dass Cleanup-Code gelaufen ist: Wenn das Warten, in dem der Workflow blockiert
war, bereits aufgelöst war, kann der Code zurückkehren, ohne die Unterbrechung zu
erhalten. Gestalten Sie Kompensationen idempotent und führen Sie sie auf jedem
Pfad aus, der nach der Arbeitsfrist zurückkehren kann.

Worker melden `timeout_cleanup`, wenn kooperativer Abbruch aktiviert ist: Go
SDK 1.20.0 und neuer, PHP SDK 3.32.0 und neuer, Python SDK 2.24.0 und neuer
sowie Rust SDK 4.25.0 und neuer. Worker ab TypeScript SDK 0.3.0, die Workflows
ausführen, melden es ohne Opt-in. Die Zulassung prüft nur, ob
mindestens ein aktiver Worker an der Queue es unterstützt. Aktualisieren Sie
daher jeden Worker an einer Queue, bevor Sie dort Läufe mit
`timeout_cleanup_seconds` starten.

Alle fünf SDKs setzen das Budget bei einem Start, einem Signal-with-Start und
einem Kind-Start: <SdkSupport feature="timeout_cleanup_on_start" />. Jedes prüft
das Budget vor dem Senden und meldet die `422`-Ablehnung mit einem eigenen
Fehler:

| SDK | Start und Signal-with-Start | Kind-Workflow | `422`-Ablehnung |
| --- | --- | --- | --- |
| Go | `client.StartOptions.TimeoutCleanup` an `client.Start`, `StartNamed` und `client.SignalWithStart` | `workflow.ChildWorkflowOptions.TimeoutCleanup` | `*client.Error`, dessen `Code` `timeout_cleanup_not_supported` lautet |
| PHP | `timeoutCleanupSeconds` an `startWorkflow()` und `signalWithStart()` | die Kind-Workflow-Option `timeout_cleanup_seconds` | `TimeoutCleanupNotSupported` |
| Python | `timeout_cleanup_seconds=` an `start_workflow()`, `signal_with_start()` und `prepare_signal_with_start()` | `ctx.start_child_workflow(..., timeout_cleanup_seconds=...)` | `TimeoutCleanupNotSupported`, mit `task_queue` |
| Rust | `WorkflowStartOptions::timeout_cleanup_seconds` | `ChildWorkflowOptions::timeout_cleanup_seconds` | `Error::TimeoutCleanupNotSupported`, mit der Task-Queue |
| TypeScript | `timeoutCleanupSeconds` an `client.start()` und `client.signalWithStart()` | die Option `timeoutCleanupSeconds` von `ctx.child()` | `TimeoutCleanupNotSupportedError`, mit `taskQueue` |

In Go gibt das Warten des Workflows einen `*workflow.CancellationError` zurück,
dessen `Cause` `workflow.CancellationTimeout` ist:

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

Der Go-Client lehnt das Budget außerdem mit `timeout_cleanup_unavailable` ab,
wenn der Server `timeout_cleanup` nicht ankündigt; siehe
[Startoptionen](https://go.durable-workflow.com/sdk/client/#StartOptions) in der
Go-Dokumentation. Für PHP siehe [Timeout-Cleanup und das
Historienbudget](https://php.durable-workflow.com/build/failures-retries/#reserve-cleanup-time-before-a-timeout). In
TypeScript wird das Warten des Workflows mit einem `CancelledError` abgelehnt,
dessen `cancellationCause` `'timeout'` ist; siehe
[`timeoutCleanupSeconds`](https://typescript.durable-workflow.com/api/sdk/client/StartWorkflowOptions/#timeoutcleanupseconds) in der TypeScript-API-Referenz.

## Lease eines Workflow-Tasks {#workflow-task-lease}

Ein Workflow-Task ist ein Durchgang eines Workers: Der Worker spielt die
Historie erneut ab und gibt Befehle zurück. Er ist nicht der gesamte Workflow,
und das Warten auf einen Timer, eine Aktivität oder ein Signal hält keinen
Workflow-Task. Der Server verleast jeden Workflow-Task für
`DW_WORKFLOW_TASK_TIMEOUT` Sekunden, standardmäßig 60, an einen Worker; siehe
die [Server-Konfigurationsreferenz](../polyglot/server-config-reference.md).

### Heartbeats von Workflow-Tasks {#workflow-task-heartbeats}

Ein Worker erneuert einen langen Workflow-Task mit
`POST /api/worker/workflow-tasks/{task_id}/heartbeat`. Der Server prüft vor der
Erneuerung den Task, den Versuch und den Lease-Eigentümer, und eine Erneuerung
verschiebt niemals eine Lauf-, Ausführungs- oder Aktivitätsfrist.
Heartbeats der Worker-Registrierung halten die Registrierung eines Workers
aktuell, erneuern aber keine Task-Leases, und ein Aktivitäts-Heartbeat meldet
nur den Fortschritt der Aktivität. Halten Sie Workflow-Code kurz: Legen Sie
langsame E/A und Berechnungen in Aktivitäten.

### Ablauf einer Lease {#workflow-task-lease-expiry}

Läuft eine Lease ab, bevor der Worker den Task abschließt, gibt der
Reparaturdurchlauf des Servers den Anspruch frei und bietet den Task erneut an,
sodass ein anderer Worker die Historie erneut abspielen und fortfahren kann. Der
Abschluss des alten Workers wird abgelehnt, sobald sein Anspruch weg ist. Der
Ablauf stoppt den alten Prozess nicht, öffnet keinen geschlossenen Lauf wieder,
fügt keine fachlichen Wiederholungen hinzu und setzt keine Frist zurück.

## Aktivitäts-Timeouts {#activity-timeouts}

Jeder `schedule_activity`-Befehl kann vier Timeouts in ganzen Sekunden von
mindestens 1 tragen. Der Server zeichnet sie mit der Aktivität auf und setzt sie
selbst durch:

| Timeout | Begrenzt | Bei Ablauf |
| --- | --- | --- |
| Schedule-to-Start | Die Zeit ab der Planung oder ab dem Verfügbarwerden einer Wiederholung, bis ein Worker den Versuch übernimmt. | Wiederholung, solange Versuche verbleiben. |
| Start-to-Close | Einen Versuch, von der Übernahme bis zum Ergebnis. Jeder Versuch erhält eine neue Frist. | Wiederholung, solange Versuche verbleiben. |
| Schedule-to-Close | Die gesamte Aktivität über alle Versuche hinweg. Einmal gesetzt, nie zurückgesetzt. | Immer terminal, auch wenn noch Versuche übrig sind. |
| Heartbeat | Den längsten Abstand zwischen Heartbeats eines laufenden Versuchs. | Wiederholung, solange Versuche verbleiben. |

Eine Aktivität hat
[standardmäßig einen Versuch](../defining-workflows/activities.md#options).
Ohne Wiederholungsrichtlinie ist daher schon der erste Timeout endgültig.

Bei einem Aufruf darf der Heartbeat-Timeout den Start-to-Close-Timeout nicht
überschreiten, und weder der Start-to-Close- noch der Schedule-to-Start-Timeout
darf den Schedule-to-Close-Timeout überschreiten; andernfalls lehnt der Server
den Abschluss ab. Ab Native Server 3.35.0 erhält eine Aktivität, die weder
Start-to-Close noch Schedule-to-Close noch Heartbeat setzt, eine
[Standardfrist von einer Stunde](../defining-workflows/activities.md#options).

Wenn eine Frist abläuft, schließt der Server den Versuch. Er plant eine
Wiederholung nach der aufgezeichneten Wiederholungsrichtlinie der Aktivität oder
zeichnet ein terminales `ActivityTimedOut`-Ereignis auf, dessen `timeout_kind`
auf `schedule_to_start`, `start_to_close`, `schedule_to_close` oder `heartbeat`
gesetzt ist, zeichnet einen Fehlschlag mit der Kategorie `timeout` auf und weckt
den Workflow. Das Schließen eines Versuchs stoppt den Code der Aktivität nicht:
Der Worker erfährt davon bei seinem nächsten Heartbeat, und Code, der nie einen
Heartbeat sendet, läuft, bis er zurückkehrt.

### Schedule-to-Start-Timeout {#schedule-to-start-timeout}

Verwenden Sie ihn, um zu bemerken, dass kein Worker die Queue der Aktivität
bedient. Eine Wiederholung erhält ein neues Schedule-to-Start-Fenster, gemessen
ab dem Zeitpunkt, an dem die Wiederholung verfügbar wird.

### Start-to-Close-Timeout {#start-to-close-timeout}

Setzen Sie ihn etwas über die längste Zeit, die ein Versuch dauern sollte. Ein
langsamer Versuch schlägt dann fehl und wird wiederholt, statt die Aktivität für
immer zu blockieren.

### Schedule-to-Close-Timeout {#schedule-to-close-timeout}

Verwenden Sie ihn, um die Gesamtkosten einer unzuverlässigen Aktivität zu
begrenzen, unabhängig von ihrer Wiederholungsrichtlinie.

### Heartbeat-Timeout {#heartbeat-timeout}

Die erste Heartbeat-Frist beginnt, wenn der Server den Versuch verleast. Jeder
angenommene Heartbeat setzt die nächste Frist auf den Zeitpunkt, zu dem der
Server ihn aufzeichnet, plus den Timeout; er addiert nichts zur vorherigen
Frist. Senden Sie Heartbeats deutlich innerhalb des Fensters, um Spielraum für
Zustellung, Pausen und Anfragelatenz zu lassen. Ein Heartbeat von einem Versuch,
der abgelaufen ist oder ersetzt wurde, wird abgelehnt und gewinnt die Lease
nicht zurück. Siehe [Heartbeats](./heartbeats.md).

### Aktivitäts-Timeouts setzen {#set-activity-timeouts}

Jedes Beispiel ruft `reports.build` mit allen vier Timeouts und drei Versuchen
auf.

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

[Aktivitätsoptionen in allen SDKs](../defining-workflows/activities.md#options) ordnet jede
Option, ihre Einheiten und ihr Server-Feld zu. Grenzen für Payloads, Historie und
ausstehende Arbeit sind ein separater Vertrag; siehe
[Strukturelle Grenzen](../constraints/structural-limits.md).
