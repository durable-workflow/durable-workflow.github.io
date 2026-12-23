---
sidebar_position: 11
title: Fehler und Wiederherstellung
description: Wie der Durable Workflow Server Aktivitätsfehler, Wiederholungen, Timeouts und Fehlschläge von Workflow-Tasks aufzeichnet, wie jedes SDK sie an Workflow-Code meldet und wie Sie mit Repair und Redrive wiederherstellen.
tags:
  - failures
  - recovery
  - operations
keywords:
  - Workflow-Fehler
  - nicht wiederholbare Exception
  - Workflow-Wiederherstellung
  - Redrive
  - Repair
---

import Tabs from '@theme/Tabs';
import TabItem from '@theme/TabItem';

# Fehler und Wiederherstellung {#failures-and-recovery}

Bevor Sie einen Fehler einordnen, behalten Sie den Ausführungsvertrag im Blick:

- Workflow-Tasks werden durch erneutes Abspielen festgeschriebener Historie
  wiederhergestellt;
- eine Aktivität läuft nur dann erneut, wenn ihre Wiederholungsrichtlinie noch
  Versuche übrig hat, und
  [ohne Richtlinie bekommt sie einen](./defining-workflows/activities.md#options);
- eine abgelaufene Lease ist kein Beweis dafür, dass der vorherige Worker den
  Seiteneffekt nie ausgeführt hat.

[Ausführungsgarantien und Idempotenz](./constraints/execution-guarantees.md)
beschreibt die genaue Semantik hinter Wiederholungen, erneuter Zustellung und
dauerhaften Ergebnissen.

## Was der Server aufzeichnet {#what-the-server-records}

Der Server unterscheidet Fehler danach, wo sie auftreten, und jede Art wirkt
sich anders auf den Lauf aus:

| Fehler | Was der Server aufzeichnet | Wirkung auf den Lauf |
| --- | --- | --- |
| Ein Aktivitätsversuch schlägt fehl, und seine Wiederholungsrichtlinie erlaubt einen weiteren | `ActivityRetryScheduled` und nach dem Wiederholungsabstand einen neuen Versuch | Keine. Der Workflow wartet weiter auf dieselbe Aktivität. |
| Der letzte erlaubte Versuch schlägt fehl, oder ein Fehler ist nicht wiederholbar | `ActivityFailed` mit Typ, Nachricht, `non_retryable`-Flag und `failure_category` des Fehlers | Workflow-Code erhält den Fehler und kann ihn behandeln. |
| Eine Aktivität überschreitet ihren Timeout | `ActivityTimedOut` mit ihrer `timeout_kind` | Wie ein Fehler, nach den Wiederholungen. |
| Ein Worker geht verloren, während er eine Aktivität ausführt | Dasselbe wie bei einem fehlgeschlagenen Versuch, mit `failure_reason: lease_expired` | Keine, wenn noch Versuche übrig sind. Andernfalls erhält Workflow-Code den Fehler. |
| Workflow-Code wirft eine Exception oder gibt einen Fehler zurück, den er nicht behandelt | `WorkflowFailed` | Der Lauf wird als `failed` geschlossen. |
| Ein Worker kann den Workflow-Task nicht ausführen, etwa weil der Code nicht mehr zur Historie passt | Ein fehlgeschlagener Workflow-Task, oft als `replay_blocked` markiert | Der Lauf bleibt offen. Stellen Sie Code bereit, der ihn wiedergeben kann, und [reparieren Sie dann den Lauf](./features/versioning.md#blocked-run). |
| Die Ausführungs- oder Lauffrist verstreicht | `WorkflowTimedOut` mit `timeout_kind` `execution_timeout` oder `run_timeout` | Der Lauf wird als `failed` mit `closed_reason: timed_out` geschlossen. |
| Eine strukturelle Grenze stoppt den Lauf | `WorkflowFailed` mit einem Fehler wegen einer strukturellen Grenze | Der Lauf wird als `failed` geschlossen. |

Ein fehlgeschlagener Lauf wird nie wieder geöffnet, und der Server wiederholt
nie von sich aus einen ganzen Workflow. Um die Arbeit fortzusetzen, setzen Sie
den fehlgeschlagenen Lauf per [Redrive](#redrive) fort oder starten einen neuen.

## Exceptions behandeln {#handling-exceptions}

Ein Aktivitätsfehler erreicht den Workflow-Code erst, nachdem seine
Wiederholungsrichtlinie ausgeschöpft ist, oder sofort, wenn der Fehler nicht
wiederholbar ist. Jedes Beispiel fängt den Fehler einer
`orders.charge`-Aktivität ab und verzweigt nach seinem portablen Typ.

<Tabs groupId="sdk-language">
<TabItem value="go" label="Go" default>

```go
package orders

import (
	dw "go.durable-workflow.com/sdk"
	"go.durable-workflow.com/sdk/workflow"
)

var Charge = dw.Activity[string, string]("orders.charge")

func chargeOrder(ctx workflow.Context, orderID string) (string, error) {
	receipt, err := workflow.CallActivity(ctx, Charge, orderID)
	if dw.IsApplicationErrorType(err, "payments.card_declined") {
		return "declined", nil
	}
	return receipt, err
}
```

Ein Aktivitätsfehler ist ein `*dw.ActivityError`. Seine `Cause` ist der
`*dw.ApplicationError`, den die Aktivität zurückgegeben hat, mit `Type`,
`Message`, `NonRetryable`-Flag und `Details`; `TimeoutKind` ist bei einem
Timeout gesetzt, und `Causes` enthält eine Ursachenkette. Ein Fehler eines
Kind-Workflows ist ein `*dw.ChildWorkflowError`. Siehe
[Fehler](https://go.durable-workflow.com/sdk/#ActivityError) in der
Go-Dokumentation.

</TabItem>
<TabItem value="php" label="PHP">

```php
<?php

use DurableWorkflow\Attribute\Workflow;
use DurableWorkflow\Exception\ActivityFailed;
use DurableWorkflow\Worker\WorkflowContext;

final class ChargeOrderWorkflow
{
    #[Workflow('orders.charge-order')]
    public function run(WorkflowContext $context, string $orderId): string
    {
        try {
            return $context->activity('orders.charge', [$orderId]);
        } catch (ActivityFailed $failure) {
            if ($failure->failureType === 'payments.card_declined') {
                return 'declined';
            }

            throw $failure;
        }
    }
}
```

Ein Aktivitätsfehler ist ein `ActivityFailed` mit `activityType`,
`failureType`, `nonRetryable` und `causes()`; ein Timeout ist ein
`ActivityTimedOut` mit seiner `ActivityTimeoutKind`. Ein Fehler eines
Kind-Workflows ist ein `ChildWorkflowFailed`. Client-Aufrufe werfen für einen
geschlossenen Lauf `WorkflowFailed`, `WorkflowCancelled`, `WorkflowTerminated`
oder `WorkflowTimedOut` und für eine abgelehnte oder fehlgeschlagene Anfrage
`ServerException` oder `TransportException`.

</TabItem>
<TabItem value="python" label="Python">

```python
from durable_workflow import ActivityFailed, workflow


@workflow.defn(name="orders.charge-order")
class ChargeOrder:
    def run(self, ctx, order_id):
        try:
            return (yield ctx.schedule_activity("orders.charge", [order_id]))
        except ActivityFailed as failure:
            if failure.exception_type == "payments.card_declined":
                return "declined"
            raise
```

Ein Aktivitätsfehler ist ein `ActivityFailed` mit `activity_type`,
`exception_type`, `non_retryable`, `failure_category` und `causes`.
`ActivityCancelled` und `WorkflowCancelled` leiten von `BaseException` ab,
sodass ein breites `except Exception` keinen Abbruch verschluckt.
Client-Aufrufe lösen für einen fehlgeschlagenen Lauf `WorkflowFailed` aus.
Siehe [Fehlerbehandlung](https://python.durable-workflow.com/guides/errors/) in
der Dokumentation des Python SDK.

</TabItem>
<TabItem value="rust" label="Rust">

```rust
use durable_workflow::{Error, Worker, json};

pub fn configure(mut worker: Worker) -> Worker {
    worker.register_workflow("orders.charge-order", |ctx, input| async move {
        match ctx.activity("orders.charge", input).await {
            Err(Error::ActivityFailed(failure))
                if failure.exception_type.as_deref() == Some("payments.card_declined") =>
            {
                Ok(json!("declined"))
            }
            result => result,
        }
    });
    worker
}
```

Ein Aktivitätsfehler ist `Error::ActivityFailed` mit einem `ActivityFailure`,
das `exception_type`, `non_retryable`, `timeout_kind`, `failure_category` und
`causes()` enthält. Die Abschlussergebnisse eines Workflows sind
`Error::WorkflowFailed`, `Error::WorkflowCancelled`, `Error::WorkflowTerminated`
und `Error::WorkflowTimedOut`. Siehe [Ursachen von
Aktivitätsfehlern](https://rust.durable-workflow.com/durable_workflow/guide/errors/index.html#tell-the-workflow-the-cause)
in der Rust-Dokumentation.

</TabItem>
<TabItem value="typescript" label="TypeScript">

```ts title="charge-order.ts"
import { ActivityFailure, defineActivity, defineWorkflow } from '@durable-workflow/sdk/workflow';

const charge = defineActivity<[orderId: string], string>('orders.charge', { startToCloseTimeout: 30 });

export const chargeOrder = defineWorkflow('orders.charge-order', async (ctx, orderId: string) => {
  try {
    return await ctx.activity(charge, orderId);
  } catch (error) {
    if (error instanceof ActivityFailure && error.failureType === 'payments.card_declined') {
      return 'declined';
    }
    throw error;
  }
});
```

Ein Aktivitätsfehler ist ein `ActivityFailure` mit `activityType`,
`failureType`, `nonRetryable`, `details` und `timeoutKind`. Ein Fehler eines
Kind-Workflows ist ein `ChildWorkflowFailure`, und ein abgebrochener Bereich
wirft `CancelledError`. Siehe [`WorkflowFailedError`](https://typescript.durable-workflow.com/api/sdk/client/WorkflowFailedError/) in der TypeScript-API-Referenz.

</TabItem>
</Tabs>

Eine Aktivität meldet einen Fehler als nicht wiederholbar, indem sie den
Anwendungsfehler ihres SDK mit gesetztem Nicht-wiederholbar-Flag wirft, oder
ein Workflow kann den Typ des Fehlers in den `non_retryable_error_types` der
Aktivität aufführen. Die Aktivitätsseite in jedem SDK beschreibt
[Einen Fehler SDK-übergreifend klassifizieren](./defining-workflows/activities.md#portable-activity-failures).

## Aktivitätswiederholungen {#activity-retries}

Der Server hält die Wiederholungsrichtlinie jeder Aktivität als Snapshot vom
Zeitpunkt ihrer Planung: `max_attempts`, die `backoff_seconds` zwischen
Versuchen und die `non_retryable_error_types`, zusammen mit den Timeouts der
Aktivität. Eine spätere Bereitstellung ändert die Richtlinie einer bereits
geplanten Aktivität nicht. Dauerhafte Wiederholungsverzögerungen haben eine
Auflösung von ganzen Sekunden, und eine Wiederholung wird nach ihrer
Verzögerung berechtigt, sodass Queue-Latenz und Worker-Last sie später starten
können. Die Standardwerte und Optionsnamen jedes SDK beschreibt
[Aktivitätsoptionen in den SDKs](./defining-workflows/activities.md#options).

Für ein gemeinsames Versuchsbudget über Workflows und Queues hinweg
kombinieren Sie Wiederholungsgrenzen mit
[Worker-Slots und einem Anwendungs-Breaker](./polyglot/task-queue-admission.md#retry-load-and-downstream-budgets).

### Identität der Aktivitätsausführung und Idempotenz {#activity-execution-identity}

Ein Fehlschlag, ein Timeout und ein verlorener Worker verbrauchen jeweils einen
Versuch, und der Server startet einen weiteren, solange die
Wiederholungsrichtlinie das erlaubt. Der frühere Versuch hat seine Arbeit
möglicherweise bereits erledigt, und seine Meldung kann verspätet eintreffen.

- `activity_execution_id` identifiziert die logische Aktivität über
  Wiederholungen hinweg. Ein [Redrive](#redrive) gibt der Aktivität eine neue.
  Verwenden Sie sie als Standard-Idempotenzschlüssel für externe Effekte.
- `activity_attempt_id` identifiziert einen Versuch. Verwenden Sie sie nur,
  wenn ein nachgelagertes System Versuche unterscheiden muss.
- Der Server lehnt einen Abschluss oder Fehler eines abgelösten Versuchs ab.
  Diese Ablehnung bedeutet nicht, dass der externe Effekt des Versuchs nicht
  eingetreten ist.

Wenn Sie einen verspäteten Abschluss untersuchen, vertrauen Sie bei der Frage,
welcher Versuch gewonnen hat, der Historie des Servers, und prüfen Sie das
externe System anhand seines Idempotenzschlüssels, bevor Sie etwas von Hand
wiederholen.

## Workflow-Timeouts {#workflow-timeout-enforcement}

Ein Lauf, der mit einem Ausführungs- oder Lauf-Timeout gestartet wurde,
zeichnet eine Frist auf. Die Ausführungsfrist deckt den gesamten Workflow ab,
über Continue-as-new hinweg; die Lauffrist beginnt mit jedem Lauf neu. Wenn
eine Frist verstreicht, schließt der Server den Lauf in einer Transaktion: Er
bricht offene Aktivitäten und Timer mit `ActivityCancelled` und
`TimerCancelled` ab, zeichnet einen Timeout-Fehler und ein
`WorkflowTimedOut`-Ereignis auf, setzt den Lauf auf `failed` mit
`closed_reason: timed_out` und benachrichtigt einen wartenden Eltern-Workflow.
Ein Lauf, der beim Verstreichen seiner Frist auf eine Aktivität oder einen
Timer wartet, wird vom Wartungsdurchlauf des Servers geschlossen. Siehe
[Timeouts](./features/timeouts.md).

## Wiederherstellungsverfahren {#recovery-process}

Prüfen Sie zuerst den dauerhaften Status des Laufs und die
Wiederholungsrichtlinie der fehlschlagenden Aktivität. Ein Aktivitätsfehler,
der seine Versuche ausgeschöpft hat, hat den Workflow-Code bereits erreicht,
und wenn der Workflow-Code ihn nicht behandelt hat, ist der Lauf geschlossen.
Das Bereitstellen einer Korrektur öffnet ihn nicht wieder.

Sie können Code nur korrigieren, während ein Lauf wartet, solange seine
Aktivität noch einen Versuch und Zeit übrig hat. Für einen Lauf, der noch auf
eine wiederholbare Aktivität wartet:

1. Finden Sie die fehlschlagende Aktivität und ihren Fehler in der Historie des
   Laufs und in den Logs des Workers.
2. Beheben Sie die Ursache und stellen Sie die korrigierten Worker bereit.
3. Lassen Sie die nächste berechtigte Wiederholung auf einem korrigierten
   Worker laufen. Repair stellt verlorenen Task-Transport wieder her; es fügt
   keine Versuche hinzu.
4. Prüfen Sie das dauerhafte Ergebnis in Waterline, im Historienexport oder in
   der Server-API statt in der Logzeile eines einzelnen Workers.

Bewahren Sie bei einem geschlossenen, fehlgeschlagenen Lauf seine Historie auf
und gleichen Sie seine externen Effekte ab, bevor Sie entscheiden, was zu tun
ist. Verwenden Sie [Redrive](#redrive), wenn ein nicht abgefangener
Aktivitätsfehler oder eine strukturelle Grenze den Lauf beendet hat und sich
die Workflow-Definition nicht geändert hat; andernfalls starten Sie einen neuen
Workflow.

## Repair {#repair}

Repair stellt einen Lauf wieder her, dessen Task-Transport verloren ging oder
dessen Workflow-Task blockiert ist, ohne seine Historie zu ändern. Senden Sie
`POST /api/workflows/{workflowId}/repair` für den aktuellen Lauf oder
`POST /api/workflows/{workflowId}/runs/{runId}/repair` für einen ausgewählten
Lauf, mit einer optionalen `request_id`. Für einen offenen Lauf:

- wiederholt der Server einen Workflow-Task, der durch Replay blockiert ist,
  sodass ein korrigierter Worker ihn übernehmen kann, und antwortet mit
  `repair_dispatched`;
- stellt er den Task erneut zu, wenn der Lauf einen braucht, und antwortet mit
  `repair_dispatched`;
- zeichnet er andernfalls `repair_not_needed` auf.

Reparieren Sie nach einem zurückgenommenen Deployment die blockierten Läufe. Von
selbst gehen sie nicht weiter. Siehe [Wenn ein Lauf dem neuen Code nicht folgen
kann](./features/versioning.md#blocked-run).

Ein Repair eines geschlossenen Laufs wird als mit `run_not_active` abgelehnt
aufgezeichnet, und die Route für ausgewählte Läufe lehnt einen Lauf, der nicht
der aktuelle ist, mit `409 historical_run_command_rejected` ab.

Der Wartungsdurchlauf des Servers führt Repair außerdem jede Minute aus: Er
stellt überfällige Tasks erneut zu, gibt abgelaufene Leases von Workflow-Tasks
zurück, behandelt abgelaufene Aktivitäts-Leases nach der jeweiligen
Wiederholungsrichtlinie, erzeugt einen fehlenden Workflow-Task, schließt Läufe,
deren Frist verstrichen ist, und setzt Aktivitätsfristen durch. `GET /api/system/repair` zeigt die Richtlinie
und die aktuellen Kandidaten, und `POST /api/system/repair/pass` führt sofort
einen Durchlauf aus.

| Oberfläche | Aufruf |
| --- | --- |
| CLI | `dw workflow:repair <workflow-id>` |
| Go SDK | `handle.Repair(ctx)` für den Lauf, den das Handle auswählt; gibt eine `client.RepairReceipt` zurück, deren `Outcome` `client.RepairDispatched` oder `client.RepairNotNeeded` ist |
| PHP SDK | `Client::repairWorkflow($workflowId, $runId)` |
| Python SDK | `await client.repair_workflow(workflow_id)`, für den aktuellen Lauf |
| Rust SDK | `client.repair_workflow(workflow_id)` für den aktuellen Lauf, `client.repair_workflow_run(workflow_id, run_id)` für einen ausgewählten Lauf |
| TypeScript SDK | `handle.repair()` für den Lauf, den das Handle auswählt, oder für den aktuellen Lauf, wenn das Handle keine Lauf-ID hat; gibt eine `RepairReceipt` zurück, deren `outcome` `repair_dispatched` oder `repair_not_needed` ist |

## Ablehnung am Einstieg und Wiederherstellung {#service-entry-recovery}

Wenn ein Worker die aufgezeichnete Eingabe eines Laufs nicht in die Parameter
des Workflows dekodieren kann, meldet er `workflow_entry_arguments_mismatch`,
bevor Workflow-Code läuft. Der Server behält den fehlgeschlagenen
Workflow-Task als `replay_blocked` mit
`replay_blocked_reason: worker_reported_replay_failure` und erzeugt keinen
weiteren Versuch. Der Lauf bleibt offen, mit unveränderter Eingabe, Historie
und unveränderten Fristen. Ein Fehler, den Workflow-Code wirft, der bereits
gestartet ist, ist etwas anderes: Er kann den Lauf fehlschlagen lassen.

Zur Wiederherstellung:

1. Lesen Sie den Lauf mit `GET /api/workflows/{workflowId}/runs/{runId}/debug`.
   Bestätigen Sie, dass `latest_workflow_task_failure.reason`
   `workflow_entry_arguments_mismatch` ist und der Lauf noch offen ist.
2. Stellen Sie Code bereit, der die aufgezeichneten Argumente akzeptiert.
   Behalten Sie Workflow- und Lauf-IDs, Namespace, Queue, Build-Kompatibilität,
   Historie und Fristen bei. Bearbeiten Sie niemals gespeicherte Eingaben.
3. Bestätigen Sie, dass ein berechtigter Worker den korrigierten Code ausführt;
   siehe [Wenn ein Lauf dem neuen Code nicht folgen
   kann](./features/versioning.md#blocked-run).
4. Führen Sie [Repair](#repair) für den ausgewählten Lauf aus.
5. Prüfen Sie, dass der Lauf mit seiner aufgezeichneten Eingabe fortfährt und
   sein Ergebnis einmal aufzeichnet. Lehnt der neue Code die Eingabe weiterhin
   ab, lesen Sie die neue Ablehnung, statt erneut Repair auszuführen.

Siehe [Wenn ein Lauf dem neuen Code nicht folgen
kann](./features/versioning.md#blocked-run).

## Einen fehlgeschlagenen Lauf per Redrive fortsetzen {#redrive}

Redrive setzt einen fehlgeschlagenen Lauf in einem neuen Lauf derselben
Workflow-Instanz fort. Der neue Lauf verwendet die aufgezeichneten Ergebnisse
der Schritte wieder, die vor dem Fehler abgeschlossen wurden, und führt den
Rest des Workflows erneut aus. Verwenden Sie Redrive, nachdem Sie die Ursache
behoben haben, damit abgeschlossene Arbeit wie eine Zahlung oder eine E-Mail
nicht wiederholt wird.

Der fehlgeschlagene Lauf bleibt geschlossen und unverändert. Der neue Lauf,
Nachfolger genannt, erhält die nächste Laufnummer und wird zum aktuellen Lauf
der Instanz. Seine `continued_from_run_id` nennt den fehlgeschlagenen Lauf, und
sein `WorkflowStarted`-Ereignis zeichnet `recovery_kind: redrive` und
`resume_step_sequence` auf, den Schritt, an dem die Ausführung fortgesetzt
wird.

Der Nachfolger spielt den Workflow-Code von Anfang an ab:

- Eine Aktivität, eine lokale Aktivität oder ein Kind-Workflow, die im
  fehlgeschlagenen Lauf abgeschlossen wurden, auch nach Wiederholungen, geben
  ihr aufgezeichnetes Ergebnis zurück, ohne erneut zu laufen.
- Ein Seiteneffekt oder Versionsmarker vor dem fehlgeschlagenen Schritt gibt
  seinen aufgezeichneten Wert zurück.
- Ein einfacher Timer, der vor dem fehlgeschlagenen Schritt ausgelöst wurde,
  wird als ausgelöst aufgezeichnet, und es wird nicht erneut auf ihn gewartet.
- Ein Signal, auf das der Workflow gewartet hat, und ein Aktivitätsfehler, den
  er abgefangen hat, werden wie aufgezeichnet erneut abgespielt.
- Hat der Fehler oder das Timeout einer Aktivität den Lauf beendet, wird diese
  Aktivität erneut als neue Aktivitätsausführung geplant, mit frischen
  Versuchen unter der Wiederholungsrichtlinie des Workflows.
- Hat eine strukturelle Grenze den Lauf beendet, setzt der Nachfolger an dem
  Schritt fort, den der Workflow-Code nie erreicht hat.
- Memos und Suchattribute werden übernommen, sowohl die beim Start des Laufs
  gesetzten als auch die, die Workflow-Code vor dem fehlgeschlagenen Schritt
  geschrieben hat.
- Der Nachfolger behält die Ausführungsfrist des fehlgeschlagenen Laufs. Sein
  Lauf-Timeout beginnt neu.
- Jeder wiederverwendete Schritt trägt `reused_from_run_id` und
  `reused_recorded_at`, sodass ein Nachfolger erneut per Redrive fortgesetzt
  werden kann und jeder Schritt einmal wiederverwendet wird.

### Redrive anfordern {#request-a-redrive}

Senden Sie `POST /api/workflows/{workflowId}/runs/{runId}/redrive` mit einer
optionalen `request_id` von höchstens 191 Zeichen. Ein akzeptiertes Redrive
gibt die Lauf-ID des Nachfolgers und `resume_step_sequence` zurück. Ein
abgelehntes Redrive gibt einen `reason` zurück und ändert nichts. Ein Redrive
eines Laufs, der bereits per Redrive fortgesetzt wurde, gibt den bestehenden
Nachfolger zurück. Eine `request_id`, die ein früheres Redrive derselben
Instanz verwendet hat, wird mit `request_id_already_used` abgelehnt. Die
CLI-Form ist `dw workflow:redrive <workflow-id> <run-id> --request-id <id>`.

<Tabs groupId="sdk-language">
<TabItem value="go" label="Go" default>

```go
package orders

import (
	"context"

	"go.durable-workflow.com/sdk/client"
)

func redrive(ctx context.Context, sdk *client.Client, workflowID, failedRunID string) (string, error) {
	failed, err := client.SelectRun[string](sdk, workflowID, failedRunID)
	if err != nil {
		return "", err
	}
	successor, _, err := failed.Redrive(ctx, client.RedriveOptions{RequestID: "incident-42"})
	if err != nil {
		return "", err
	}
	return successor.RunID, nil
}
```

Der Server vergleicht Definitionen nach Revision, daher muss der Lauf aus einem
Workflow gestartet worden sein, der mit
`worker.WorkflowRegistrationOptions.Revision` registriert wurde, und die Worker
in seiner Queue müssen diese Revision noch registrieren. Siehe
[Redrive](https://go.durable-workflow.com/sdk/client/#Handle.Redrive) in der
Go-Dokumentation.

</TabItem>
<TabItem value="php" label="PHP">

```php
<?php

use DurableWorkflow\Client;

function redrive(Client $client, string $workflowId, string $failedRunId): string
{
    $result = $client->redriveWorkflow($workflowId, $failedRunId, 'incident-42');

    return $result['run_id'];
}
```

PHP-Worker melden für jeden Workflow automatisch einen
Definitions-Fingerabdruck.

</TabItem>
<TabItem value="python" label="Python">

```python
async def redrive(client, workflow_id, failed_run_id):
    result = await client.redrive_workflow(workflow_id, failed_run_id, request_id="incident-42")
    return result.run_id
```

`handle.redrive(request_id=...)` setzt den Lauf, den ein Handle auswählt, per
Redrive fort. Python-Worker melden für jeden Workflow automatisch einen
Definitions-Fingerabdruck.

</TabItem>
<TabItem value="rust" label="Rust">

```rust
use durable_workflow::{Client, Result};

pub async fn redrive(client: &Client, workflow_id: &str, failed_run_id: &str) -> Result<String> {
    let result = client
        .redrive_workflow_run(workflow_id, failed_run_id, Some("incident-42"))
        .await?;
    Ok(result.run_id)
}
```

`handle.redrive(request_id)` setzt den Lauf, den ein Handle auswählt, per
Redrive fort. Rufen Sie `Worker::set_workflow_definition_sources()` für jeden
Workflow auf, den Sie per Redrive fortsetzen möchten; ein ohne
Quellidentität registrierter Workflow läuft weiterhin, aber der Server lehnt
ein Redrive dafür ab.

</TabItem>
<TabItem value="typescript" label="TypeScript">

```ts title="redrive.ts"
import type { Client } from '@durable-workflow/sdk/client';

export async function redrive(client: Client, workflowId: string, failedRunId: string): Promise<string> {
  const receipt = await client.handle(workflowId, failedRunId).redrive({ requestId: 'incident-42' });
  return receipt.runId;
}
```

Der Server vergleicht Definitionen anhand der Revision. Der Lauf muss daher
von einem Workflow gestartet worden sein, der mit
`defineWorkflow(name, run, { revision })` definiert ist, und die Worker in
seiner Queue müssen diese Revision weiterhin registrieren. Ein ohne Revision
definierter Workflow läuft weiterhin, aber der Server lehnt ein Redrive dafür
ab. Siehe [`handle.redrive()`](https://typescript.durable-workflow.com/api/sdk/client/WorkflowHandle/#redrive) in der TypeScript-API-Referenz.

</TabItem>
</Tabs>

### Redrive mit korrigiertem Workflow-Code {#redrive-corrected-definition}

Redrive führt den Nachfolger auf derselben Workflow-Definition aus wie den
fehlgeschlagenen Lauf. Wenn Workflow-Code eine Exception geworfen hat, würde
derselbe Code am selben Schritt erneut werfen, daher lehnt der Server das
Redrive mit `workflow_code_failure_requires_corrected_definition` ab. Wenn die
Worker in der Queue des Laufs einen anderen Definitions-Fingerabdruck melden
als den beim Start aufgezeichneten, lehnt er mit
`workflow_definition_unavailable_or_changed` ab. Der Server hat keine Option,
ein Redrive auf geändertem Workflow-Code auszuführen.

Korrigieren Sie Aktivitätscode, Konfiguration oder nachgelagerte Systeme und
führen Sie dann das Redrive aus. Muss eine Korrektur den Workflow-Code ändern,
bewahren Sie die Historie des fehlgeschlagenen Laufs auf, gleichen Sie seine
Effekte ab und starten Sie einen neuen Workflow auf dem korrigierten Code.

### Wann ein fehlgeschlagener Lauf per Redrive fortgesetzt werden kann {#redrive-eligibility}

Der Server akzeptiert ein Redrive, wenn alle diese Bedingungen zutreffen:

- der Lauf ist der aktuelle Lauf der Instanz, und sein Status ist `failed`;
- ein Aktivitätsfehler oder Aktivitäts-Timeout, den der Workflow-Code nicht
  abgefangen hat, oder eine strukturelle Grenze hat den Lauf beendet. Ein
  Fehler im Workflow-Code oder ein Workflow-Timeout wird abgelehnt;
- jeder Schritt vor dem fehlgeschlagenen Schritt lässt sich aus seiner
  Aufzeichnung erneut abspielen: eine abgeschlossene Aktivität, lokale
  Aktivität oder ein abgeschlossener Kind-Workflow, einzeln oder in einer
  beendeten parallelen Gruppe; ein Aktivitätsfehler, den der Workflow-Code
  abgefangen hat; ein Seiteneffekt; ein Versionsmarker; ein Upsert eines Memos
  oder Suchattributs; ein Signal, auf das der Workflow gewartet hat; oder ein
  ausgelöster einfacher Timer;
- die fehlgeschlagene Aktivität war nicht in einer parallelen Gruppe, und der
  Lauf hat keinen Eltern-Workflow;
- die Ausführungsfrist ist nicht verstrichen;
- der beim Start aufgezeichnete Fingerabdruck der Workflow-Definition stimmt
  mit dem überein, den die Worker in der Queue des Laufs melden.

Eine Ablehnung nennt die erste Regel, die nicht erfüllt ist:

| Grund | Bedeutung |
| --- | --- |
| `run_not_failed` | Der Lauf ist nicht im Zustand `failed`. |
| `source_run_not_current` | Es existiert ein neuerer Lauf der Instanz. |
| `workflow_code_failure_requires_corrected_definition` | Workflow-Code hat eine Exception geworfen, daher würde derselbe Code erneut werfen. |
| `unrecorded_failure_boundary` | Der Fehler des Laufs nennt nicht die Aktivität, die ihn verursacht hat, daher weiß der Server nicht, welcher Schritt erneut laufen soll. Die SDKs für PHP, Rust und TypeScript nennen eine Aktivität nicht, deren Timeout abgelaufen ist, und kein SDK nennt eine lokale Aktivität. |
| `unsupported_parallel_group` | Die fehlgeschlagene Aktivität war in einer parallelen Gruppe. Worker starten die Mitglieder einer Gruppe gemeinsam, daher würde ein Nachfolger, in dem nur einige aufgezeichnet sind, ewig warten. Das Go SDK spielt außerdem eine beendete Gruppe aus einem fehlgeschlagenen Lauf nicht erneut ab. |
| `unsupported_history`, `unsupported_timer` | Die Historie vor dem Fehler hat einen Schritt, den Redrive nicht kopieren kann: ein Warten auf eine Bedingung, einen abgebrochenen Timer oder eine abgebrochene Aktivität, eine Auswahl, einen Service-Aufruf oder einen Timer in einem Abbruchbereich oder einer parallelen Gruppe. Was sie zurückgeben, hängt davon ab, was sonst um sie herum geschah. Die SDKs für PHP und Python warten über Bedingungen auf Signale. |
| `service_redrive_history_not_qualified` | Die Schritte vor dem Fehler enthalten ein angewendetes Update. Sein Handler lief zwischen zwei Schritten, und ein Redrive behält diese Position nicht bei. |
| `unsupported_child_outcome`, `unsupported_open_child` | Ein Kind-Workflow-Aufruf ist fehlgeschlagen, wurde abgebrochen oder beendet oder war noch offen. |
| `workflow_definition_unavailable_or_changed` | Es wurde kein Definitions-Fingerabdruck aufgezeichnet, oder die Worker melden jetzt einen anderen. |
| `unsupported_source_metadata`, `unsupported_source_link_or_payload` | Der Lauf ist ein Kind eines anderen Workflows, und der Eltern-Workflow hat seinen Fehler bereits erhalten. Der zweite Grund wird auch gemeldet, wenn die Eingabe des Laufs nicht mehr im externen Payload-Speicher liegt. |
| `unsupported_pending_signal`, `unsupported_pending_update` | Der Lauf hatte ein Signal oder Update angenommen, das der Workflow-Code noch nicht verarbeitet hatte. Der Nachfolger kann es nicht übernehmen. |
| `unsupported_local_activity` | Der Lauf hat eine lokale Aktivität in einer parallelen Gruppe oder einem Abbruchbereich. Bei Go-Workern wird jede lokale Aktivität abgelehnt, weil das Go SDK keine aus einem fehlgeschlagenen Lauf erneut abspielt. |
| `external_activity_payload_not_supported`, `external_signal_payload_not_supported`, `external_update_payload_not_supported` | Ein Payload, der kein Ergebnis ist, etwa die Argumente eines Signals, liegt im externen Payload-Speicher. Die Aufbewahrung könnte ihn löschen, während der Nachfolger ihn noch braucht. |
| `external_activity_result_not_supported`, `external_side_effect_result_not_supported` | Ein Ergebnis liegt in einem externen Speicher, den der Server nicht verwaltet. |
| `missing_activity_result`, `unavailable_activity_result` | Ein abgeschlossenes Aktivitätsergebnis fehlt, kann nicht dekodiert werden oder liegt nicht mehr im externen Payload-Speicher. |
| `unsupported_visibility_metadata` | Workflow-Code hat ein Memo oder Suchattribut an einem Schritt geschrieben, den der Nachfolger nicht wiederverwenden würde. |
| `invalid_activity_retry_history` | Die Versuche einer wiederholten Aktivität bilden keine einheitliche Wiederholungsfolge. |
| `execution_deadline_elapsed` | Die Ausführungsfrist ist verstrichen. |
| `redrive_turn_projection_not_qualified` | Der Server kann die Workflow-Durchgänge, die der Nachfolger erneut abspielt, nicht rekonstruieren. |
| `request_id_already_used` | Die `request_id` wurde für ein anderes Redrive der Instanz verwendet. |
| `invalid_request_id` | Die `request_id` ist länger als 191 Zeichen. |
| `already_redriven` | Wird vom Laufdetail für einen Lauf gemeldet, der bereits per Redrive fortgesetzt wurde. Eine Redrive-Anfrage dafür gibt den bestehenden Nachfolger zurück. |
| `run_not_found`, `instance_not_found` | Der Lauf oder die Instanz existiert im Namespace nicht. |

Andere Gründe melden eine Historie ohne die erwartete Form, etwa
`invalid_history`, `events_after_failure`, `missing_start`,
`activity_sequence_gap` und `invalid_failed_step`. Exportieren Sie die
Historie des Laufs und untersuchen Sie sie, bevor Sie entscheiden, wie Sie
wiederherstellen.

### Prüfen, ob ein Lauf per Redrive fortgesetzt werden kann {#redrive-check}

Die Beschreibung des Laufs meldet `can_redrive` und `redrive_blocked_reason`
unter `actions`, und das Laufdetail von Waterline zeigt sie an. Sie stammen aus
derselben Prüfung, die Redrive anwendet, mit der Ausnahme, dass die
Beschreibung nur prüft, ob ein Fingerabdruck aufgezeichnet wurde; die
Redrive-Anfrage vergleicht ihn zusätzlich mit dem aktuellen Fingerabdruck der
Worker.

### Release-Historie {#redrive-earlier-releases}

Native Server 3.7.0 überträgt Memos und Suchattribute vom Startzeitpunkt auf
den Nachfolger und meldet `can_redrive`. 3.8.0 verwendet Seiteneffekte und
Versionsmarker wieder, und 3.11.0 verwendet ausgelöste einfache Timer wieder.
Ab 3.54.0 verwendet der Server wiederholte Aktivitäten wieder, sodass ein Lauf,
dessen fehlgeschlagene Aktivität ihre Wiederholungen ausgeschöpft hat, per
Redrive fortgesetzt werden kann, und er akzeptiert Fehler wegen struktureller
Grenzen. Ab 3.74.0 verwendet er auch lokale Aktivitäten, Kind-Workflows,
erwartete Signale, abgefangene Aktivitätsfehler, parallele Gruppen, Upserts von
Memos und Suchattributen und Ergebnisse im externen Payload-Speicher wieder und
akzeptiert ein Aktivitäts-Timeout als fehlgeschlagenen Schritt.

## Wiederholung auf Workflow-Ebene {#workflow-level-retry}

Der Server wiederholt einen fehlgeschlagenen Workflow nicht von sich aus.
Wiederholungsrichtlinien von Aktivitäten behandeln vorübergehende Fehler auf
der richtigen Ebene, Replay stellt Workflow-Tasks nach Worker-Verlust wieder
her, [Continue-as-new](./features/continue-as-new.md) startet einen
langlebigen Workflow absichtlich neu, [Repair](#repair) stellt verlorenen
Task-Transport wieder her, und [Redrive](#redrive) setzt einen
fehlgeschlagenen Lauf fort, wenn Sie es anfordern. Braucht Ihre Anwendung eine
Wiederholung auf Workflow-Ebene, behandeln Sie den Aktivitätsfehler im
Workflow-Code, oder lassen Sie den Code, der den Workflow gestartet hat, einen
neuen starten.

## Grenzen für Fehlerberichte {#failure-report-limits}

SDKs begrenzen die Fehlerberichte, die sie senden, damit eine übergroße
Nachricht oder ein übergroßer Stack den Server nicht dazu bringt, den Bericht
abzulehnen. Der ursprüngliche Typ, die Wiederholungsentscheidung und die
Identität des Versuchs bleiben erhalten.

### PHP {#php-failure-report-limits}

PHP SDK 3.5.0 und neuer begrenzen Nachrichten auf 62 KiB UTF-8, Stacks auf 128
KiB, optionale Metadaten zusammen auf 64 KiB und den gesamten kodierten Bericht
auf 1 MiB, einschließlich Kürzungsmarkierungen. Siehe [Begrenzte
Fehlerberichte](https://php.durable-workflow.com/build/failures-retries/#bound-failure-diagnostics)
in der PHP-Dokumentation.

### Python {#python-failure-report-limits}

Python SDK 2.11.0 und neuer wenden dieselben Grenzen an. Siehe
[Begrenzte Fehlerberichte](https://python.durable-workflow.com/reference/worker/#bounded-failure-reports) in
der Dokumentation des Python SDK.

### Rust {#rust-failure-report-limits}

Rust SDK 4.10.1 und neuer wenden dieselben Grenzen an oder eine niedrigere
Transportgrenze, wenn eine bekannt ist. Siehe [Begrenzte
Fehlerberichte](https://rust.durable-workflow.com/durable_workflow/guide/errors/index.html#long-error-messages)
in der Rust-Dokumentation.

## Ursachenketten von Aktivitätsfehlern {#activity-failure-cause-chains}

Ein Aktivitätsfehler kann eine Ursachenkette tragen: eine geordnete Liste von
bis zu acht portablen Ursachen, jede mit einem von der Anwendung verfassten
`type` und einer `message`, die unmittelbare Ursache zuerst. Zum Beispiel kann
`ledger.limit_exceeded` melden, dass es durch `ledger.storage_busy` verursacht
wurde, das durch `ledger.connection_reset` verursacht wurde. Workflow-Code in
jedem SDK, das Ursachen liest, sieht dieselbe Liste, und sie übersteht Export,
Import und Cold Replay.

Ursachen sind beschreibend. Der Typ, die Nachricht, die Details und das
Nicht-wiederholbar-Flag der obersten Ebene entscheiden über Wiederholungen;
den Typ einer Ursache in `non_retryable_error_types` aufzuführen, hat keine
Wirkung. Gesendet werden nur Typen und Nachrichten, nie Klassennamen,
Stacktraces oder Quellpositionen.

Ursachenketten brauchen den nativen Server 3.54.0 oder neuer mit
`DW_ACTIVITY_FAILURE_CAUSES_ENABLED=true`. Die Einstellung ist standardmäßig
ausgeschaltet, akzeptiert `true`, `false`, `1` oder `0` und verweigert bei
jedem anderen Wert den Start. Solange sie ausgeschaltet ist, ignoriert der
Server eine Ursachenliste und kündigt nichts an, sodass Erzeuger keine senden.

| SDK | Release | Erzeuger | Leser |
| --- | --- | --- | --- |
| Go | v1.0.0 und neuer | [`dw.FailureCause`](https://go.durable-workflow.com/sdk/#FailureCause) | `ActivityError.Causes` |
| PHP | 3.53.0 und neuer | [`FailureCause`](https://php.durable-workflow.com/build/failures-retries/#say-why-an-activity-failed) | `ActivityFailed::causes()` |
| Python | 2.45.0 und neuer | [`FailureCause`](https://python.durable-workflow.com/guides/errors/#tell-it-the-cause) | `ActivityFailed.causes` |
| Rust | 5.13.0 und neuer | [`FailureCause`](https://rust.durable-workflow.com/durable_workflow/guide/errors/index.html#tell-the-workflow-the-cause) | `ActivityFailure::causes()` |
| TypeScript | 0.6.0 und neuer | [`FailureCause`](https://typescript.durable-workflow.com/api/sdk/worker/FailureCause/) | `ActivityFailure.causes` |

### Ursachenketten einführen {#cause-chain-rollout}

Ein Lauf, der eine Ursachenkette enthält, geht nur an Workflow-Worker, die sie
lesen können. Diese Worker registrieren die Fähigkeit
`activity_failure_cause_chain_reader`. Führen Sie in dieser Reihenfolge ein:

1. Aktualisieren Sie jeden Workflow-Worker in der Queue auf ein oben genanntes
   SDK-Release, sodass sich jeder als Leser registriert.
2. Setzen Sie `DW_ACTIVITY_FAILURE_CAUSES_ENABLED=true` und starten Sie den
   Server neu.
3. Veröffentlichen Sie den Aktivitätscode, der Ursachen verkettet.

Solange die Einstellung eingeschaltet ist, kündigt der Server die Fähigkeit
`activity_failure_cause_chain` an, und Aktivitäts-Worker senden Ursachen nur,
wenn sie sie sehen. Eine Liste, die die Grenzen verletzt, wird mit
`422 invalid_activity_failure_causes` abgelehnt. Eine Queue, die noch einen
Workflow-Worker ohne Leserfähigkeit hat, lehnt sie mit
`409 activity_failure_causes_reader_unavailable` ab. Keine der beiden
Ablehnungen zeichnet den Fehler auf. Die SDKs melden denselben Fehler dann noch
einmal ohne Ursachen, sodass sich Ergebnis und Wiederholungen der Aktivität
nicht ändern.

Wird die Einstellung später ausgeschaltet, entstehen keine neuen
Ursachenketten mehr, die bereits aufbewahrten bleiben jedoch erhalten. Ein
Lauf, der eine Kette enthält, geht weiterhin nur an Leser-Worker, für
Workflow-Tasks, Historienseiten, Queries und Update-Validierung.

### Einen Lauf mit Ursachen exportieren {#cause-chain-export}

Ein Lauf, der eine Ursachenkette aufbewahrt, wird nur im portablen
Historienumschlag exportiert,
`GET /api/workflows/{workflow_id}/runs/{run_id}/history/export?schema=durable-workflow.portable.history-export&schema_version=1`.
Seine Integritätsprüfsumme deckt den Ursachentext ab. Der portable
Exportaufruf jedes SDK fordert ihn an und verifiziert ihn, und die Replayer der
SDKs akzeptieren ihn. Ein gewöhnlicher Bundle-Export eines solchen Laufs wird
mit `409 history_export_portable_envelope_required` abgelehnt, sodass eine
Ursache nie stillschweigend verloren geht. Der Server importiert den Umschlag
mit `POST /api/workflows/import/history` nur, solange die Einstellung
eingeschaltet ist.

Der [Server-Vertrag](https://github.com/durable-workflow/server/blob/main/docs/contracts/activity-failure-cause-chain.md)
nennt die genauen Grenzen, Ablehnungsregeln und das Umschlagformat.

## Weitere Leitfäden {#related-guides}

- [Ausführungsgarantien und Idempotenz](./constraints/execution-guarantees.md)
- [Testen](./testing.md)
- [Monitoring](./monitoring.md)
