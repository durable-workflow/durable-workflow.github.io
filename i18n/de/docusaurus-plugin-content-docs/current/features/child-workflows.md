---
sidebar_position: 9
title: Kind-Workflows
description: Starten Sie einen Kind-Workflow aus Workflow-Code und warten Sie auf sein Ergebnis, nach den Regeln des Durable Workflow Server für Kind-Identität, Parent-Close- und Abbruchrichtlinien und mit den SDKs für Go, PHP, Python, Rust und TypeScript.
tags:
  - child-workflows
  - workflows
  - composition
keywords:
  - Kind-Workflow
  - Parent-Close-Richtlinie
  - Abbruchrichtlinie für Kind-Workflows
  - Workflow-Komposition
---

import Tabs from '@theme/Tabs';
import TabItem from '@theme/TabItem';

# Kind-Workflows {#child-workflows}

Ein Kind-Workflow ist ein Workflow-Lauf, den ein anderer Workflow aus seinem
eigenen Code startet. Das Kind hat eine eigene Workflow-ID, Lauf-ID, Historie
und Wiederholungsrichtlinie und kann in einer anderen Task-Queue und in einer
anderen Sprache laufen. Der Eltern-Workflow wartet auf das Ergebnis des Kindes
wie auf eine Aktivität, und der Server hält die Verknüpfung zwischen den beiden
Läufen fest.

Verwenden Sie einen Kind-Workflow, um einen langen Prozess in Teile mit eigener
Historie aufzuteilen, um einen Schritt in einem Worker auszuführen, der in einer
anderen Sprache geschrieben ist, oder um Arbeit aufzufächern, die für eine
einzelne Historie zu groß ist.

## Was der Server aufzeichnet {#what-the-server-records}

Workflow-Code startet ein Kind mit einem `start_child_workflow`-Befehl. Er nennt
den `workflow_type` des Kindes, trägt dessen `arguments` und kann eine
`workflow_id`, eine `queue`, eine `parent_close_policy`, eine
`cancellation_policy`, eine `retry_policy`, einen `execution_timeout_seconds`
und einen `run_timeout_seconds` hinzufügen. Wenn der Server den Befehl annimmt,

- erzeugt er die Workflow-Instanz und den ersten Lauf des Kindes im Namespace
  des Eltern-Workflows, in der genannten Queue oder, ohne Angabe, in der Queue
  des Eltern-Workflows. Ein Kind eines Laufs, der an einen Worker-Build
  gebunden ist, behält diese Bindung;
- kopiert er das aktuelle Memo und die Suchattribute des Eltern-Workflows in
  das Kind (siehe [unten](#child-metadata-inheritance));
- zeichnet er `ChildWorkflowScheduled` und `ChildRunStarted` in der Historie
  des Eltern-Workflows auf, mit einer Kindaufruf-ID, die für diesen Aufruf
  gleich bleibt, auch wenn das Kind wiederholt wird oder mit Continue-as-new
  fortgesetzt wird;
- zeichnet er das `WorkflowStarted` des Kindes mit dem Eltern-Lauf auf und gibt
  dem Kind seinen ersten Workflow-Task.

Wenn der Kind-Lauf geschlossen wird, zeichnet der Server `ChildRunCompleted`,
`ChildRunFailed`, `ChildRunCancelled` oder `ChildRunTerminated` in der Historie
des Eltern-Workflows auf und gibt dem Eltern-Workflow einen Workflow-Task,
sodass dessen Warten auf das Kind zurückkehrt. Wird das Kind mit
Continue-as-new fortgesetzt, folgt der Eltern-Workflow ihm zu seinem neuesten
Lauf. Ein fehlgeschlagener Kind-Lauf wird unter seiner `retry_policy` mit
demselben Kindaufruf erneut gestartet, bis seine Versuche aufgebraucht sind oder
der Fehlschlag nicht wiederholbar ist. `execution_timeout_seconds` begrenzt die
gesamte Ausführung des Kindes über Wiederholungen und Continue-as-new-Läufe
hinweg, und `run_timeout_seconds` begrenzt jeden Lauf; der Lauf-Timeout darf den
Ausführungs-Timeout nicht überschreiten. Die maximalen Workflow-Timeouts eines
Namespace gelten auch für Kinder.

Der Server lehnt den gesamten Abschluss des Workflow-Tasks ab und zeichnet
nichts daraus auf, wenn:

- die angeforderte `workflow_id` kein URL-sicherer String mit höchstens 128
  Zeichen ist oder ein anderer Workflow im Namespace sie bereits verwendet
  (`409 child_workflow_id_unavailable`). Ohne `workflow_id` vergibt der Server
  eine;
- eine Richtlinie, ein Timeout oder ein Wiederholungs-Backoff ungültig ist;
- der Lauf bereits sein Limit für ausstehende Kinder erreicht hat, standardmäßig
  1.000 (siehe
  [Strukturelle Grenzen](../constraints/structural-limits.md#pending-activities-children-and-timers));
- der Lauf nach einer Abbruchanforderung aufräumt und nur Aufräumbefehle
  angenommen werden (`422 cancellation_cleanup_command_not_available`; siehe
  [Abbrechen und Beenden](./cancel-and-terminate.md#request-cancellation)).

Der Server zeichnet eine explizite ID als `requested_child_id` im Ereignis
`ChildWorkflowScheduled` auf. Das Python- und das Rust-SDK vergleichen sie beim
Replay mit der ID im Code, sodass das Hinzufügen, Entfernen oder Ändern der ID
eines Kindes, das die Historie bereits aufzeichnet, mit
`child_workflow_id_changed` fehlschlägt. Sichern Sie eine solche Änderung mit
einer [Versionsprüfung](./versioning.md) ab.

### Namespace-Grenze {#namespace-boundary}

Ein Kind läuft immer im Namespace seines Eltern-Workflows. Die Wahl eines
anderen Workflow-Typs, einer anderen Sprache oder Task-Queue ändert daran
nichts. Für einen dauerhaften Aufruf einer Operation, die in einem anderen
Namespace desselben Clusters veröffentlicht ist, verwenden Sie eine
[Service-Operation](../polyglot/service-operations.md).

## Einen Kind-Workflow starten {#start-a-child-workflow}

Jedes Beispiel startet ein Kind `shipping.parcel` in der Task-Queue `shipping`,
beendet es, falls der Eltern-Workflow zuerst geschlossen wird, und gibt das
Ergebnis des Kindes zurück.

<Tabs groupId="sdk-language">
<TabItem value="go" label="Go" default>

```go
package orders

import (
	dw "go.durable-workflow.com/sdk"
	"go.durable-workflow.com/sdk/workflow"
)

type Order struct {
	ID string
}

var ShipParcel = dw.Workflow[Order, string]("shipping.parcel")

func fulfilOrder(ctx workflow.Context, order Order) (string, error) {
	return workflow.CallChildWorkflowWithOptions(ctx, ShipParcel, order, workflow.ChildWorkflowOptions{
		WorkflowID:        "parcel-" + order.ID,
		TaskQueue:         "shipping",
		ParentClosePolicy: workflow.ParentCloseTerminate,
	})
}
```

`workflow.ChildWorkflowOptions` nimmt außerdem `CancellationPolicy`,
`RetryPolicy` (eine `*workflow.ChildWorkflowRetryPolicy`), `ExecutionTimeout`,
`RunTimeout` und `TimeoutCleanup`. Ohne `WorkflowID` vergibt der Server die ID
des Kindes, und ohne `TaskQueue` läuft das Kind in der Queue des
Eltern-Workflows. Der Aufruf gibt für eine ungültige ID einen Fehler zurück,
bevor etwas gesendet wird, und ein Server, der `child_workflow_explicit_id`
nicht ankündigt, lässt die Workflow-Task mit
`child_workflow_explicit_id_unavailable` fehlschlagen.
`workflow.CallChildWorkflow` startet ein Kind mit den Standardoptionen. Siehe
[Optionen für
Kind-Workflows](https://go.durable-workflow.com/sdk/workflow/#ChildWorkflowOptions)
in der Go-Dokumentation.

</TabItem>
<TabItem value="php" label="PHP">

```php
<?php

use DurableWorkflow\Attribute\Workflow;
use DurableWorkflow\Worker\ParentClosePolicy;
use DurableWorkflow\Worker\WorkflowContext;

final class FulfilOrderWorkflow
{
    #[Workflow('orders.fulfil')]
    public function run(WorkflowContext $context, string $orderId): string
    {
        return $context->childWorkflow('shipping.parcel', [$orderId], [
            'workflow_id' => "parcel-{$orderId}",
            'queue' => 'shipping',
            'parent_close_policy' => ParentClosePolicy::Terminate,
        ]);
    }
}
```

Die Optionen nehmen auch `cancellation_policy`, `retry_policy`,
`execution_timeout_seconds` und `run_timeout_seconds` entgegen.
`$context->startChildWorkflow()` nimmt dieselben Optionen entgegen und gibt ein
`ChildWorkflowHandle` zurück, sobald der Start festgeschrieben ist, sodass der
Eltern-Workflow dem Kind Signale senden oder andere Arbeit erledigen kann, bevor
er `$handle->await()` aufruft.

</TabItem>
<TabItem value="python" label="Python">

```python
from durable_workflow import workflow


@workflow.defn(name="orders.fulfil")
class FulfilOrder:
    def run(self, ctx, order_id):
        return (yield ctx.start_child_workflow(
            "shipping.parcel",
            [order_id],
            workflow_id=f"parcel-{order_id}",
            task_queue="shipping",
            parent_close_policy="terminate",
        ))
```

`start_child_workflow` nimmt auch `cancellation_policy`, `retry_policy` (eine
`ChildWorkflowRetryPolicy`), `execution_timeout_seconds`,
`run_timeout_seconds` und `result_type` entgegen. Ohne `workflow_id` vergibt
der Server die ID des Kindes. Eine ungültige ID löst `ValueError` aus, bevor
etwas gesendet wird, und ein Server, der `child_workflow_explicit_id` nicht
ankündigt, lässt den Workflow-Task mit `child_workflow_explicit_id_unavailable`
fehlschlagen.

</TabItem>
<TabItem value="rust" label="Rust">

```rust
use durable_workflow::{json, ChildWorkflowOptions, ParentClosePolicy, Worker};

pub fn register(worker: &mut Worker) {
    worker.register_workflow("orders.fulfil", |ctx, input| async move {
        let order_id = input[0].as_str().unwrap_or_default().to_string();
        let parcel = ctx
            .start_child_workflow(
                "shipping.parcel",
                ChildWorkflowOptions::new("shipping")
                    .workflow_id(format!("parcel-{order_id}"))
                    .parent_close_policy(ParentClosePolicy::Terminate),
                json!([order_id]),
            )
            .await?;
        Ok(parcel.result)
    });
}
```

`ChildWorkflowOptions` setzt auch `cancellation_policy`, `retry_policy`,
`execution_timeout_seconds` und `run_timeout_seconds`. Ohne `workflow_id`
vergibt der Server die ID des Kindes. Das Ergebnis enthält die Workflow- und
Lauf-ID des Kindes. Eine ungültige ID gibt `Error::InvalidChildWorkflowOptions`
zurück, bevor etwas gesendet wird, und ein Server, der
`child_workflow_explicit_id` nicht ankündigt, gibt
`Error::ChildWorkflowExplicitIdUnavailable` zurück, was den Workflow-Task
fehlschlagen lässt.

</TabItem>
<TabItem value="typescript" label="TypeScript">

```ts title="fulfil-order.ts"
import { defineWorkflow } from '@durable-workflow/sdk/workflow';

export const fulfilOrder = defineWorkflow('orders.fulfil', async (ctx, orderId: string) => {
  return await ctx.child<[string], string>('shipping.parcel', {
    args: [orderId],
    workflowId: `parcel-${orderId}`,
    taskQueue: 'shipping',
    parentClosePolicy: 'terminate',
  });
});
```

`ctx.child()` nimmt eine Workflow-Definition oder einen Wire-Namen entgegen. Die
Optionen nehmen auch `cancellationPolicy`, `retryPolicy`,
`executionTimeoutSeconds`, `runTimeoutSeconds` und `timeoutCleanupSeconds`
entgegen. Ein Kind mit einer `retryPolicy` benötigt die Server-Fähigkeit
`child_workflow_retry_policy`; fehlt sie, lehnt das SDK das Kind ab, bevor es
etwas sendet. Siehe
[`ctx.child()`](https://typescript.durable-workflow.com/api/sdk/workflow/WorkflowContext/#child).

</TabItem>
</Tabs>

### Kind-Optionen nach SDK {#child-options}

| Option | Go | PHP | Python | Rust | TypeScript |
| --- | --- | --- | --- | --- | --- |
| Kind-Workflow-ID | `WorkflowID` | `workflow_id` | `workflow_id` | `.workflow_id()` | `workflowId` |
| Task-Queue | `TaskQueue` | `queue` | `task_queue` | `ChildWorkflowOptions::new(queue)` | `taskQueue` |
| Parent-Close-Richtlinie | `ParentClosePolicy` | `parent_close_policy` | `parent_close_policy` | `.parent_close_policy()` | `parentClosePolicy` |
| Abbruchrichtlinie | `CancellationPolicy` | `cancellation_policy` | `cancellation_policy` | `.cancellation_policy()` | `cancellationPolicy` |
| Wiederholungsrichtlinie | `RetryPolicy` | `retry_policy` | `retry_policy` | `.retry_policy()` | `retryPolicy` |
| Ausführungs- und Lauf-Timeouts | `ExecutionTimeout`, `RunTimeout` | `execution_timeout_seconds`, `run_timeout_seconds` | `execution_timeout_seconds`, `run_timeout_seconds` | `.execution_timeout_seconds()`, `.run_timeout_seconds()` | `executionTimeoutSeconds`, `runTimeoutSeconds` |

Go-Dauern sind `time.Duration`-Werte in ganzen Sekunden.

### Wenn das Kind fehlschlägt {#child-failures}

Ein Kind, das fehlschlägt, abgebrochen oder beendet wird, lässt das Warten des
Eltern-Workflows einen Fehler auslösen, den der Eltern-Workflow wie einen
Aktivitätsfehlschlag abfangen und behandeln kann:

| SDK | Fehler |
| --- | --- |
| Go | `*dw.ChildWorkflowError` |
| PHP | `DurableWorkflow\Exception\ChildWorkflowFailed` |
| Python | `ChildWorkflowFailed`, mit den Unterklassen `ChildWorkflowCancelled` und `ChildWorkflowTerminated` |
| Rust | `Error::ChildWorkflowFailed` |
| TypeScript | `ChildWorkflowFailure` |

Der Fehler enthält den Fehlschlagtyp und die Meldung des Kindes, sodass ein
Eltern-Workflow eine `ApplicationFailure`, die ein Kind in einer anderen Sprache
ausgelöst hat, von einem Abbruch unterscheiden kann.

## Suchattribute und Memo {#child-metadata-inheritance}

Ein neuer Kind-Lauf beginnt mit Kopien der aktuellen Suchattribute und des Memos
seines Eltern-Workflows. Das ist ein Snapshot vom Start des Kindes, keine
laufende Verbindung:

- Das Kind kann kopierte Schlüssel per Upsert ändern oder eigene hinzufügen,
  und die Werte des Eltern-Workflows ändern sich nicht;
- spätere Upserts im Eltern-Workflow erreichen das Kind nicht;
- ein kopiertes Suchattribut, das das Kind nie per Upsert ändert, bleibt als vom
  Eltern-Workflow geerbt markiert.

Ein Filter auf einen kopierten Wert, etwa `customer=customer-42`, trifft daher
sowohl den Eltern-Workflow als auch das Kind, solange beide diesen Wert
behalten; siehe
[Listenfilter für Eltern und Kinder](./search-attributes.md#parent-child-list-filters).

## Parent-Close-Richtlinie {#parent-close-policy}

Die Parent-Close-Richtlinie eines Kindes entscheidet, was mit dem Kind
geschieht, wenn sein Eltern-Lauf geschlossen wird, während das Kind noch offen
ist. Die Richtlinie wird pro Kindaufruf gesetzt und mit ihm aufgezeichnet.

| Richtlinie | Was mit einem offenen Kind geschieht |
| --- | --- |
| `abandon` | Nichts. Das Kind läuft eigenständig weiter. Dies ist der Standard. |
| `request_cancellation` | Das Kind erhält eine kooperative Abbruchanforderung und kann aufräumen. Wurde der Eltern-Workflow selbst auf diese Weise abgebrochen, verwendet die Anforderung dessen Abbruchanforderung mit ihrer Root-ID und Aufräumfrist. Andernfalls zeichnet der Server `ParentCloseCancellationRequested` im Eltern-Workflow auf und gibt dem Kind 600 Sekunden ab dem Schließen des Eltern-Workflows. |
| `request_cancel` | Das Kind wird sofort abgebrochen und als `cancelled` geschlossen. Sein Workflow-Code führt kein Aufräumen aus. |
| `terminate` | Das Kind wird sofort beendet. |

Der Server wendet die Richtlinie an, wann immer der Eltern-Lauf geschlossen
wird: wenn er abgeschlossen wird, fehlschlägt, eine Zeitüberschreitung erreicht,
abgebrochen oder beendet wird. Ein bereits geschlossenes Kind wird übersprungen.
Für jedes Kind, auf das er einwirkt, zeichnet der Server
`ParentClosePolicyApplied` in der Historie des Eltern-Workflows auf, oder
`ParentClosePolicyFailed`, wenn das Kind den Befehl abgelehnt hat. Eine
fehlgeschlagene Durchsetzung ändert nicht, wie der Eltern-Workflow geschlossen
wurde.

`request_cancellation` benötigt Worker, die kooperativen Abbruch für das Kind
unterstützen; siehe [Einen Workflow abbrechen](./cancel-and-terminate.md).
Verwenden Sie `abandon` für ein Kind, dessen Arbeit unabhängig davon
abgeschlossen werden muss, was mit dem Eltern-Workflow geschieht, etwa eine
Benachrichtigung, und `request_cancellation` oder `terminate` für ein Kind,
das nur für seinen Eltern-Workflow nützlich ist.

### Continue-as-new und offene Kinder {#continue-as-new-and-open-children}

Continue-as-new schließt den Workflow nicht und wendet daher keine
Parent-Close-Richtlinien an. Stattdessen übergibt ein Lauf, der mit
Continue-as-new fortgesetzt wird, während von ihm beaufsichtigte Kinder noch
offen sind, diese in derselben Transaktion an den neuen Lauf:

- Jedes Kind behält seine Verknüpfung, seinen Kindaufruf, seine Fristen und
  seine Parent-Close-Richtlinie;
- wenn der letzte Lauf der Kette geschlossen wird, wendet er die Richtlinie
  jedes Kindes an und zeichnet `ParentClosePolicyApplied` oder
  `ParentClosePolicyFailed` in seiner eigenen Historie auf. Den früheren,
  geschlossenen Läufen wird nichts hinzugefügt;
- ein übergebenes Kind, das fehlschlägt, wird weiterhin unter seiner
  aufgezeichneten Wiederholungsrichtlinie wiederholt, solange ein Lauf der Kette
  es beaufsichtigt;
- der neue Lauf hat kein Handle auf diese Kinder, und ihre Ergebnisse erreichen
  ihn nicht. Übergeben Sie alles, was der nächste Lauf benötigt, in seinen
  Continue-as-new-Argumenten.

Siehe [Continue As New](./continue-as-new.md#message-streams-and-children).

## Abbruchrichtlinie {#child-cancellation-policy}

Die Abbruchrichtlinie eines Kindes entscheidet, was mit dem Kind geschieht,
wenn der Eltern-Workflow kooperativ abgebrochen wird oder wenn ein
Abbruchbereich, der das Kind enthält, abgebrochen wird, während der
Eltern-Workflow auf das Kind wartet:

| Richtlinie | Was geschieht |
| --- | --- |
| `abandon` | Das Kind läuft weiter, und das Warten des Eltern-Workflows gibt den Abbruch sofort zurück. Dies ist der Standard. |
| `try_cancel` | Der Server fordert das Kind unter derselben Root-Anforderung und Aufräumfrist zum Abbruch auf, und das Warten des Eltern-Workflows gibt den Abbruch sofort zurück. |
| `wait_cancellation_completed` | Der Server fordert das Kind zum Abbruch auf und stellt den Abbruch dem Eltern-Workflow erst zu, nachdem das Kind geschlossen wurde. |

Andere Richtlinien als `abandon` sowie die Parent-Close-Richtlinie
`request_cancellation` benötigen Worker, die kooperativen Abbruch ausgehandelt
haben. Siehe [Einen Workflow abbrechen](./cancel-and-terminate.md) und
[Abbruchbereiche](./cancel-and-terminate.md#cancellation-scopes).

## Kinder parallel ausführen {#parallel-children}

Jedes SDK kann mehrere Kinder oder Kinder und Aktivitäten als eine parallele
Gruppe starten und auf alle warten sowie ein Kind gegen einen Timer, ein Signal
oder eine Bedingung antreten lassen. Siehe [Nebenläufigkeit](./concurrency.md).

### Kosten breiter Auffächerung {#fan-out-cost}

Jedes Schließen eines Kindes wird in der Historie des Eltern-Workflows
aufgezeichnet und weckt den Eltern-Workflow mit einem Workflow-Task, und der
Server wendet die Abschlüsse der Kinder eines Eltern-Workflows einzeln
nacheinander auf den Eltern-Lauf an. Eine Auffächerung auf Hunderte von Kindern lässt den
Eltern-Workflow daher eine lange Historie erneut abspielen und viele kurze
Workflow-Tasks ausführen, und sie nähert sich dem Standardlimit von 1.000
ausstehenden Kindern. Teilen Sie Auffächerungen dieser Größe auf:

- **Stapel:** Starten Sie eine Gruppe von Kindern, warten Sie auf die Gruppe und
  starten Sie dann die nächste Gruppe.
- **Ein Baum:** Lassen Sie jedes Kind eigene Kinder starten, sodass kein
  einzelner Eltern-Workflow mehr als einige Hundert gleichzeitig beaufsichtigt.
