---
sidebar_position: 14
title: Als neuer Lauf fortsetzen
description: Schließen Sie einen langlaufenden Workflow-Lauf und starten Sie einen neuen Lauf desselben Workflows mit neuen Argumenten; was der Durable Workflow Server übernimmt und wie Sie das Historienbudget im Blick behalten, in den SDKs für Go, PHP, Python, Rust und TypeScript.
tags:
  - continue-as-new
  - history
  - message-streams
  - workflows
keywords:
  - als neuer Lauf fortsetzen
  - langlaufender Workflow
  - Größe der Workflow-Historie
---

import Tabs from '@theme/Tabs';
import TabItem from '@theme/TabItem';

# Als neuer Lauf fortsetzen {#continue-as-new}

Jede Aktivität, jeder Timer, jedes Signal und jedes Update fügt der Historie
eines Laufs Ereignisse hinzu, und ein Worker spielt bei jedem Workflow-Task die
gesamte Historie erneut ab. Ein Workflow, der wochenlang in einer Schleife
läuft oder einen unbegrenzten Strom von Nachrichten verarbeitet, sollte seinen
Lauf daher von Zeit zu Zeit beenden und in einem neuen Lauf mit frischer
Historie fortfahren. Continue-as-new erledigt das in einem atomaren Schritt:
Die Workflow-ID bleibt gleich, der aktuelle Lauf wird geschlossen, und ein
neuer Lauf startet mit den Argumenten, die Sie übergeben.

## Was der Server aufzeichnet {#what-the-server-records}

Der Worker gibt einen `continue_as_new`-Befehl als letzten Befehl eines
Workflow-Tasks zurück. Der Server lehnt ihn mit
`409 continue_as_new_run_not_current` ab, wenn der Lauf nicht mehr der
aktuelle Lauf des Workflows ist. Andernfalls tut er in einer Transaktion
Folgendes:

- Er schließt den aktuellen Lauf mit dem Status `completed` und dem
  Schließungsgrund `continued` und zeichnet `WorkflowContinuedAsNew` mit der
  ID des neuen Laufs auf.
- Er startet den nächsten Lauf mit der nächsten Laufnummer und zeichnet
  `WorkflowStarted` mit `continued_from_run_id` auf. Der Befehl kann einen
  anderen Workflow-Typ oder eine andere Task-Queue nennen; ohne Angabe behält
  der neue Lauf beides bei. Ohne Argumente verwendet der neue Lauf die
  Argumente seines Vorgängers erneut.
- Er übernimmt Memo und Suchattribute, einschließlich der während des Laufs
  vorgenommenen Upserts, den Geschäftsschlüssel, die Sichtbarkeitslabels, die
  Ausführungsfrist und, bei einem von einem Zeitplan gestarteten Lauf, den
  Auslösedatensatz des Zeitplans. Die Lauffrist beginnt erneut bei
  `run_timeout_seconds`.
- Er verschiebt Signale, die eingetroffen, aber noch nicht angewendet sind,
  und Updates, die angenommen, aber noch nicht angewendet sind, in der
  Reihenfolge ihres Eingangs in den neuen Lauf. Die Cursor von
  [Nachrichtenströmen](./message-streams.md) wandern ebenfalls mit, sodass der
  neue Lauf weiß, welche Nachrichten bereits verbraucht wurden.
- Er übergibt offene Kind-Workflows an den neuen Lauf, der sie beaufsichtigt;
  siehe
  [Continue-as-new und offene Kinder](./child-workflows.md#continue-as-new-and-open-children).
- Er bricht die offenen Aktivitäten und ausstehenden Timer des schließenden
  Laufs ab und schließt Updates, die dieser angewendet, aber nie abgeschlossen
  hat.

Jeder Lauf behält seine eigene Historie. `GET /api/workflows/{workflowId}`
folgt dem aktuellen Lauf, und Lauflisten zeigen die gesamte Kette.

## Continue-as-new verwenden {#using-continue-as-new}

Jedes Beispiel synchronisiert einen Feed Seite für Seite. Nach 100 Seiten setzt
es mit dem aktuellen Cursor als neuer Lauf fort, sodass die Historie keines
Laufs über einige hundert Ereignisse hinauswächst.

<Tabs groupId="sdk-language">
<TabItem value="go" label="Go" default>

```go
package feeds

import (
	dw "go.durable-workflow.com/sdk"
	"go.durable-workflow.com/sdk/workflow"
)

type Feed struct {
	Cursor string
}

var FetchPage = dw.Activity[Feed, Feed]("feeds.fetch-page")

func syncFeed(ctx workflow.Context, feed Feed) (string, error) {
	for range 100 {
		next, err := workflow.CallActivity(ctx, FetchPage, feed)
		if err != nil {
			return "", err
		}
		if next.Cursor == "" {
			return "done", nil
		}
		feed = next
	}
	return "", workflow.ContinueAsNew(ctx, feed)
}
```

Geben Sie den Fehler von `workflow.ContinueAsNew` zurück. Um Typ, Queue oder
Build des nächsten Laufs zu ändern, geben Sie `workflow.ContinueAsNewWithOptions`
mit einer `workflow.ContinueAsNewOptions{WorkflowType, TaskQueue, TargetBuild}`
zurück. Leere Felder behalten Typ und Queue des aktuellen Laufs bei.

</TabItem>
<TabItem value="php" label="PHP">

```php
<?php

use DurableWorkflow\Attribute\Workflow;
use DurableWorkflow\Worker\WorkflowContext;

final class SyncFeedWorkflow
{
    #[Workflow('feeds.sync')]
    public function run(WorkflowContext $context, string $cursor = ''): string
    {
        for ($page = 0; $page < 100; $page++) {
            $cursor = $context->activity('feeds.fetch-page', [$cursor]);

            if ($cursor === '') {
                return 'done';
            }
        }

        $context->continueAsNew([$cursor]);
    }
}
```

`continueAsNew()` kehrt nie zurück. Seine benannten Argumente `workflowType`,
`taskQueue` und `targetBuild` überschreiben Typ, Queue und Build des nächsten
Laufs.

</TabItem>
<TabItem value="python" label="Python">

```python
from durable_workflow import workflow


@workflow.defn(name="feeds.sync")
class SyncFeed:
    def run(self, ctx, cursor=""):
        for _ in range(100):
            cursor = yield ctx.schedule_activity("feeds.fetch-page", [cursor])
            if cursor == "":
                return "done"
        return ctx.continue_as_new(cursor)
```

Geben Sie den Befehl mit return oder yield aus. Die Schlüsselwortargumente
`workflow_type`, `task_queue` und `target_build` überschreiben Typ, Queue und
Build des nächsten Laufs.

</TabItem>
<TabItem value="rust" label="Rust">

```rust
use durable_workflow::{json, Value, Worker};

pub fn register(worker: &mut Worker) {
    worker.register_workflow("feeds.sync", |ctx, input| async move {
        let mut cursor = input.get(0).and_then(Value::as_str).unwrap_or("").to_owned();
        for _ in 0..100 {
            let next = ctx.activity("feeds.fetch-page", json!([cursor])).await?;
            cursor = next.as_str().unwrap_or("").to_owned();
            if cursor.is_empty() {
                return Ok(json!("done"));
            }
        }
        ctx.continue_as_new(json!([cursor]))
    });
}
```

Geben Sie das Ergebnis von `ctx.continue_as_new()` zurück. Verwenden Sie
`continue_as_new_with_options()`, um Typ oder Queue zu ändern, und
`continue_as_new_with_target()`, um den Build auszuwählen.

</TabItem>
<TabItem value="typescript" label="TypeScript">

```ts title="sync-feed.ts"
import { defineActivity, defineWorkflow } from '@durable-workflow/sdk/workflow';

const fetchPage = defineActivity<[cursor: string], string>('feeds.fetch-page');

export const syncFeed = defineWorkflow('feeds.sync', async (ctx, start: string = '') => {
  let cursor = start;
  for (let page = 0; page < 100; page++) {
    cursor = await ctx.activity(fetchPage, cursor);
    if (cursor === '') {
      return 'done';
    }
  }
  return ctx.continueAsNew([cursor]);
});
```

Das zweite Argument nimmt `workflowType`, `taskQueue` und `targetBuild`
entgegen.

</TabItem>
</Tabs>

Übergeben Sie dem nächsten Lauf alles, was er benötigt, als Argumente: Ein
fortgesetzter Lauf startet mit leerer Historie und ohne lokalen Zustand.
Halten Sie die Argumente klein; umfangreicher Zustand gehört in Ihren eigenen
Speicher, mit seinem Schlüssel in den Argumenten.

## Auf einem promoteten Build fortsetzen {#continue-on-a-promoted-build}

Ein fortgesetzter Lauf behält standardmäßig die Build-Bindung seines
Vorgängers. An einer Continue-as-new-Grenze kann ein Workflow verlangen, auf
den Build zu wechseln, der für seinen Namespace, seine Queue und seinen Typ
promotet ist, sodass eine langlebige Kette neuen Code übernimmt, ohne alte
Historie darauf erneut abzuspielen. Worker und Server müssen die Fähigkeit
`continue_as_new_target_build` über Worker-Protokoll 1.21 aushandeln.

| SDK | Den promoteten Build adressieren |
| --- | --- |
| Go | `return "", workflow.ContinueAsNewWithOptions(ctx, workflow.ContinueAsNewOptions{TargetBuild: workflow.ContinueAsNewTargetBuildPromoted}, feed)` |
| PHP | `$context->continueAsNew([$cursor], targetBuild: ContinueAsNewTargetBuild::Promoted)` |
| Python | `return ctx.continue_as_new(cursor, target_build="promoted")` |
| Rust | `ctx.continue_as_new_with_target(ContinueAsNewOptions::new(), ContinueAsNewTarget::Promoted, json!([cursor]))` |
| TypeScript | `return ctx.continueAsNew([cursor], { targetBuild: 'promoted' });` |

Der promotete Build muss die übergebenen Argumente akzeptieren. Wenn kein promoteter Build den Typ bedient,
lehnt der Server den Befehl ab, der aktuelle Lauf bleibt offen, und der Worker meldet
`promoted_build_unavailable` über den Wiederholungspfad des Workflow-Tasks. Siehe [Workflows, die nie
enden](../polyglot/worker-build-id-rollout.md#move-a-chain-at-its-next-continuation).

## Historienbudget {#history-budget}

Ein Lauf bleibt bei 10.000 Ereignissen in der Historie stehen. Beginnt ein
Workflow-Task mit mehr als dieser Zahl, lehnt der Server jeden weiteren Schritt
ab, auch das Abschließen und das Fortsetzen als neuer Lauf. Der Lauf bleibt dann
offen, bis Sie ihn abbrechen oder mit `terminate` beenden, und es läuft kein
Aufräumen. Große Historien machen außerdem das
Laden und erneute Abspielen jedes Workflow-Tasks langsamer.

Die Laufdetails melden `history_event_count`, `history_size_bytes`,
`history_fan_out` und `history_budget_pressure`. Der Druck wird bei 4.000
Ereignissen, 4 MiB Historie oder einem Fan-out von 160 zu `approaching`, und
Continue-as-new wird bei 5.000 Ereignissen, 5 MiB oder einem Fan-out von 200
empfohlen, je nachdem, was zuerst eintritt. Waterline markiert Läufe unter
Druck.

Die Empfehlung des Servers ist nur ein Hinweis: Fortgesetzt wird der Lauf erst durch
Ihren Workflow-Code. Gehen Sie vor wie in den Beispielen: Zählen Sie im Workflow-Code und setzen
Sie nach einer festen Anzahl fort, die so gewählt ist, dass ein Lauf deutlich
unter 10.000 Ereignissen bleibt.

**Ein Workflow, der viele Nachrichten abarbeitet, sollte nach etwa 500 davon als
neuer Lauf fortsetzen.** Jede Nachricht fügt mehrere Ereignisse hinzu:

| Was der Workflow für jede Nachricht tut | Ereignisse |
| --- | --- |
| Auf ein Signal warten | 4 bis 5 |
| Aus einem Nachrichtenstrom lesen | 5 bis 6 |
| Mit einer Bedingung und einer Zeitgrenze warten, bis ein Signal-Handler gelaufen ist | 7 |
| Mit einer Bedingung und einer Zeitgrenze warten, bis ein Update-Handler gelaufen ist | 8 |
| Zusätzlich eine Activity aufrufen | 3 mehr |

Nachrichten, die der Workflow noch nicht gelesen hat, gehen an den neuen Lauf.

Das Rust-SDK stellt zusätzlich die Werte des Servers für den aktuellen
Workflow-Task bereit: `ctx.history_budget()` gibt die Ereignisanzahl, die
Größe, den Druck und ein Flag `continue_as_new_recommended` zurück. Die Werte
beschreiben die gesamte Historie zum Zeitpunkt des Tasks, sodass beim Replay
ein früherer Schritt die spätere Gesamtsumme sieht. Lesen Sie sie nur an einer
Stelle, an der sich die Entscheidung beim Replay nicht ändern kann, etwa
einmal zu Beginn des Laufs.

Die SDKs für Go, PHP, Python und TypeScript zeichnen den gelesenen Wert stattdessen auf. Jedes gibt
dieselben Werte für den aktuellen Task zurück, zeichnet sie als Seiteneffekt
`durable-workflow.history-budget` in der Historie auf und gibt bei jedem Replay den aufgezeichneten Wert
zurück. Eine Schleife kann die Zahl der Ereignisse in jeder Iteration prüfen und setzt beim Replay trotzdem an
derselben Stelle fort. Jeder Aufruf zeichnet ein Ereignis auf, und ein Replay, das dort, wo ein gelesener
Wert aufgezeichnet wurde, einen anderen Seiteneffekt findet, schlägt als nichtdeterministisch fehl.

| SDK | Budget lesen | Fortsetzen, wenn |
| --- | --- | --- |
| Go | `budget, err := workflow.GetHistoryBudget(ctx)` | `budget.EventCount >= 5000` |
| PHP | `$context->historyBudget()` | `eventCount >= 5000` |
| Python | `budget = yield ctx.history_budget()` | `budget.event_count >= 5000` |
| TypeScript | `const budget = await ctx.historyBudget();` | `budget.eventCount >= 5000` |

In Go:

```go
budget, err := workflow.GetHistoryBudget(ctx)
if err != nil {
	return "", err
}
if budget.EventCount >= 5000 {
	return "", workflow.ContinueAsNew(ctx, feed)
}
```

Das `workflow.HistoryBudget` enthält `EventCount`, `SizeBytes` und `FanOut`
der Historie zu Beginn des Workflow-Tasks, ihren `Pressure`
(`workflow.HistoryBudgetOK`, `workflow.HistoryBudgetApproaching` oder
`workflow.HistoryBudgetContinueAsNew`), die zugrunde liegenden
`PressureDimensions` und `ContinueAsNewRecommended`. Ein aufgezeichneter
Seiteneffekt, der kein gelesener Budgetwert ist, lässt das Go-Replay mit
`history_budget_record_mismatch` fehlschlagen.

Das TypeScript-`HistoryBudget` enthält dieselben Werte als `eventCount`,
`sizeBytes`, `fanOut`, `pressure` (`'ok'`, `'approaching'` oder
`'continue_as_new_recommended'`), `pressureDimensions` und
`continueAsNewRecommended`. Ein aufgezeichneter Seiteneffekt, der an dieser
Position kein gelesener Budgetwert ist, lässt das Replay als
nichtdeterministisch fehlschlagen.

## Nachrichtenströme und offene Kinder {#message-streams-and-children}

Für langlebige Assistenten- oder Benutzereingabeschleifen bewahrt ein
[Nachrichtenstrom](./message-streams.md) nicht verbrauchte Nachrichten über
Continue-as-new hinweg: Sie wandern mit dem Cursor in den neuen Lauf, und
verbrauchte Nachrichten bleiben als Historie auf dem geschlossenen Lauf.
Offene Kind-Workflows laufen unter dem neuen Lauf weiter, und der letzte Lauf
der Kette wendet ihre Parent-Close-Richtlinie an.
