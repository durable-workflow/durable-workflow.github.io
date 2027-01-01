---
sidebar_position: 10
title: Nebenläufigkeit
description: Führen Sie Aktivitäten, Kind-Workflows und Timer in parallelen Gruppen aus oder lassen Sie zwei davon gegeneinander antreten und fahren Sie mit dem zuerst beendeten fort, nach den Gruppen- und Auswahlregeln des Durable Workflow Server und mit den SDKs für Go, PHP, Python, Rust und TypeScript.
tags:
  - concurrency
  - parallel
  - selection
keywords:
  - parallele Aktivitäten
  - Fan-out und Fan-in
  - Auswahl nach erstem Abschluss
  - dauerhaftes Rennen
---

import Tabs from '@theme/Tabs';
import TabItem from '@theme/TabItem';

# Nebenläufigkeit {#concurrency}

Workflow-Code läuft auf einem Thread, aber die dauerhaften Aufrufe, die er
macht, können gleichzeitig laufen. Jedes SDK hat dafür zwei Kombinatoren:

- Eine **parallele Gruppe** startet mehrere Aktivitäten, Kind-Workflows, Timer
  oder Bedingungswartevorgänge zusammen und setzt fort, wenn alle beendet sind,
  oder beim ersten Fehlschlag;
- eine **Auswahl** startet zwei davon zusammen und setzt mit dem ersten fort,
  der beendet ist, während der andere weiterläuft, bis Workflow-Code auf ihn
  wartet oder ihn abbricht.

Gewöhnliche Nebenläufigkeit der Programmiersprache, etwa Goroutinen,
`Promise.all` oder `asyncio.gather` über dauerhafte Aufrufe, ist nicht
Replay-sicher: Die Reihenfolge, in der die Aufrufe die Historie erreichen, hinge
vom Timing ab. Verwenden Sie stattdessen die Kombinatoren des SDK; das
TypeScript-SDK lehnt `Promise.all` über dauerhafte Aufrufe ab.

## Was der Server aufzeichnet {#what-the-server-records}

Ein Kombinator sendet alle seine Aufrufe in einem Abschluss eines
Workflow-Tasks, als gewöhnliche `schedule_activity`-, `start_child_workflow`-,
`start_timer`- und `open_condition_wait`-Befehle. Jeder Befehl trägt die
Metadaten der Gruppe: `parallel_group_id`, `parallel_group_kind`,
`parallel_group_base_sequence`, `parallel_group_size` und
`parallel_group_index`, dazu einen `parallel_group_path` von der äußersten zur
innersten Gruppe, wenn Gruppen verschachtelt sind. Der Server zeichnet die
Metadaten an den Ereignissen jedes Aufrufs auf, sodass Historie, Replay und
Waterline sehen, welche Aufrufe zusammengehören.

Bei einer **parallelen Gruppe**

- verlangt der Server jedes Mitglied einer neuen Gruppe im selben Abschluss und
  lehnt den Abschluss mit `422 development_parallel_group_unqualified` ab, wenn
  die Metadaten einer Gruppe unvollständig oder widersprüchlich sind;
- lässt er Aktivitäten, Timer, Kind-Workflows und Bedingungen als Mitglieder
  zu, ebenso gemischte und verschachtelte Gruppen;
- weckt er den Workflow, wenn jedes Mitglied beendet ist, oder gemäß der
  Fehlschlagrichtlinie der Gruppe, wenn ein Mitglied fehlschlägt:

| Fehlschlagrichtlinie | Wenn ein Mitglied fehlschlägt |
| --- | --- |
| Keine Richtlinie oder `propagate` | Der Workflow wacht mit dem ersten aufgezeichneten Fehlschlag auf. Die anderen Mitglieder laufen weiter. |
| `cancel_remaining` | Der Server bricht die offenen Mitglieder ab und weckt dann den Workflow mit dem ersten Fehlschlag. Eine Aktivität oder ein Kind-Workflow mit der Abbruchrichtlinie `abandon` läuft weiter. Ein Mitglied mit der Abbruchrichtlinie `wait_cancellation_completed` kann einer solchen Gruppe nicht angehören. |
| `settle` | Der Workflow wacht auf, sobald jedes Mitglied ein Ergebnis hat, und erhält das Ergebnis oder den Fehlschlag jedes Mitglieds in Mitgliederreihenfolge. |

Eine explizite Richtlinie wird in `parallel_group_policy` aufgezeichnet und ist
Teil der Identität der Gruppe, sodass Replay sie beibehält. Der Server nimmt
sie nur von einem Worker an, der diese Richtlinie registriert hat
(`parallel_group_policies`), und lehnt den Abschluss andernfalls ab.

Bei einer **Auswahl**

- lässt der Server genau zwei Mitglieder zu, aus den Paaren, die er in
  `server_capabilities.selection_member_pairs` auflistet (siehe
  [unten](#selection-pairs)), und lehnt jede andere Form mit
  `422 development_selection_shape_unqualified` ab;
- zeichnet er `SelectionResolved` für das erste beendete Mitglied auf, ob
  Erfolg oder Fehlschlag, während er die Sperre des Laufs hält. Spätere oder
  doppelte Ergebnisse können es nicht ersetzen, und Replay verwendet den
  aufgezeichneten Gewinner;
- lässt er das unterlegene Mitglied weiterlaufen. Workflow-Code kann später
  darauf warten oder einen unterlegenen Aktivitäts- oder Timer-Aufruf
  abbrechen, was der Server als `SelectionOperationCancelled` aufzeichnet.

Jedes Mitglied zählt gegen die Limits des Laufs für ausstehende Aktivitäten,
Kinder und Timer; siehe
[Strukturelle Grenzen](../constraints/structural-limits.md#pending-activities-children-and-timers).

## Aufrufe parallel ausführen {#parallel-groups}

Jedes Beispiel fragt zwei Versanddienstleister gleichzeitig nach einem
Versandangebot und gibt das günstigere zurück.

<Tabs groupId="sdk-language">
<TabItem value="go" label="Go" default>

```go
package shipping

import (
	dw "go.durable-workflow.com/sdk"
	"go.durable-workflow.com/sdk/workflow"
)

type QuoteInput struct {
	Carrier string
	OrderID string
}

var Quote = dw.Activity[QuoteInput, float64]("shipping.quote")

func cheapestQuote(ctx workflow.Context, orderID string) (float64, error) {
	quotes, err := workflow.Parallel(ctx,
		func(ctx workflow.Context) (float64, error) {
			return workflow.CallActivity(ctx, Quote, QuoteInput{Carrier: "ups", OrderID: orderID})
		},
		func(ctx workflow.Context) (float64, error) {
			return workflow.CallActivity(ctx, Quote, QuoteInput{Carrier: "dhl", OrderID: orderID})
		},
	)
	if err != nil {
		return 0, err
	}
	return min(quotes[0], quotes[1]), nil
}
```

Jeder Zweig macht einen dauerhaften Aufruf mit dem Zweigkontext: eine
Aktivität, einen Kind-Workflow, einen Timer, einen Bedingungswartevorgang oder
ein verschachteltes `workflow.Parallel`. Bedingungswartevorgänge lassen sich nur
untereinander gruppieren. `workflow.All` tut dasselbe für vorbereitete Futures.
Siehe [Parallele Gruppen in Go](https://go.durable-workflow.com/sdk/workflow/#Parallel).

</TabItem>
<TabItem value="php" label="PHP">

```php
<?php

use DurableWorkflow\Attribute\Workflow;
use DurableWorkflow\Worker\WorkflowContext;

final class CheapestQuoteWorkflow
{
    #[Workflow('shipping.cheapest-quote')]
    public function run(WorkflowContext $context, string $orderId): float
    {
        [$ups, $dhl] = $context->all([
            fn () => $context->activity('shipping.quote', ['ups', $orderId]),
            fn () => $context->activity('shipping.quote', ['dhl', $orderId]),
        ]);

        return min($ups, $dhl);
    }
}
```

Innerhalb von `all()` (Alias `parallel()`) wird der Aufruf von `activity()`,
`childWorkflow()`, `sleep()` oder `waitCondition()` jeder Closure erfasst statt
ausgeführt, und ein verschachteltes `all()` behält seine Form in den
Ergebnissen. Eine Gruppe enthält höchstens 1.000 Aufrufe.

</TabItem>
<TabItem value="python" label="Python">

```python
from durable_workflow import workflow


@workflow.defn(name="shipping.cheapest-quote")
class CheapestQuote:
    def run(self, ctx, order_id):
        ups, dhl = yield [
            ctx.schedule_activity("shipping.quote", ["ups", order_id]),
            ctx.schedule_activity("shipping.quote", ["dhl", order_id]),
        ]
        return min(ups, dhl)
```

Geben Sie per yield eine Liste von Befehlen aus, um sie als eine Gruppe
auszuführen; verschachtelte Listen werden zu verschachtelten Gruppen und geben
Ergebnisse in derselben Form zurück. Siehe
[Fan-out in Python](https://python.durable-workflow.com/guides/workflows/#several-steps-at-once).

</TabItem>
<TabItem value="rust" label="Rust">

```rust
use durable_workflow::{json, ParallelOperation, ParallelResult, Value, Worker};

pub fn register(worker: &mut Worker) {
    worker.register_workflow("shipping.cheapest-quote", |ctx, input| async move {
        let order_id = input.get(0).cloned().unwrap_or_default();
        let quotes = ctx
            .parallel(vec![
                ParallelOperation::activity("shipping.quote", json!(["ups", order_id.clone()])),
                ParallelOperation::activity("shipping.quote", json!(["dhl", order_id])),
            ])
            .await?;
        let cheapest = quotes
            .iter()
            .filter_map(|quote| match quote {
                ParallelResult::Activity(price) => price.as_f64(),
                _ => None,
            })
            .fold(f64::INFINITY, f64::min);
        Ok(Value::from(cheapest))
    });
}
```

`ParallelOperation` hat auch die Konstruktoren `child_workflow`, `timer`,
`condition` und `group`; `ctx.join()` ist ein Alias. Ein Fehlschlag gibt
`Error::ParallelFailed` mit dem Pfad des fehlgeschlagenen Mitglieds und den
abgeschlossenen Geschwistern zurück. Siehe
[Parallele Gruppen in Rust](https://rust.durable-workflow.com/durable_workflow/guide/parallel/index.html).

</TabItem>
<TabItem value="typescript" label="TypeScript">

```ts title="cheapest-quote.ts"
import { defineActivity, defineWorkflow } from '@durable-workflow/sdk/workflow';

const quote = defineActivity<[carrier: string, orderId: string], number>('shipping.quote');

export const cheapestQuote = defineWorkflow('shipping.cheapest-quote', async (ctx, orderId: string) => {
  const [ups, dhl] = await ctx.all([ctx.activity(quote, 'ups', orderId), (m) => m.activity(quote, 'dhl', orderId)]);
  return Math.min(ups, dhl);
});
```

Ein Mitglied ist ein dauerhafter Aufruf im selben Bereich oder ein Zweig
`(m) => ...`, der genau einen dauerhaften Aufruf über `m` macht. Ein Zweig, der
einen zweiten Aufruf macht, wird mit `group_member_extra_call` abgelehnt. Siehe
[`ctx.all()`](https://typescript.durable-workflow.com/api/sdk/workflow/WorkflowContext/#all).

</TabItem>
</Tabs>

### Eine Fehlschlagrichtlinie wählen {#failure-policy}

| SDK | `cancel_remaining` | `settle` | Worker-Einrichtung |
| --- | --- | --- | --- |
| Go | `workflow.ParallelWithOptions(ctx, workflow.ParallelOptions{FailurePolicy: workflow.ParallelCancelRemaining}, branches...)` | `workflow.ParallelSettled(ctx, branches...)`, das pro Mitglied ein `workflow.ParallelOutcome` zurückgibt | Keine. Der Worker registriert jede Richtlinie, die der Server ankündigt. |
| PHP | `$context->all($calls, failurePolicy: 'cancel_remaining')` | `$context->all($calls, failurePolicy: 'settle')`, das pro Mitglied ein `ParallelOutcome` zurückgibt | Keine. Der Worker registriert alle drei Richtlinien. |
| Python | `ctx.parallel(calls, on_failure="cancel_remaining")` | `ctx.parallel(calls, on_failure="settle")`, das pro Mitglied ein `ParallelOutcome` zurückgibt | Keine. Der Worker registriert alle drei Richtlinien. |
| Rust | `ctx.parallel_cancel_remaining(calls)` | `ctx.parallel_settled(calls)` | `.parallel_group_policies([...])` am Worker |
| TypeScript | `ctx.all(members, { onFailure: 'cancel_remaining' })` | `ctx.allSettled(members)`, das `PromiseSettledResult`-Werte zurückgibt | Keine. Der Worker registriert alle drei Richtlinien. |

`workflow.AllWithOptions` und `workflow.AllSettled` in Go nehmen dieselben
Richtlinien für vorbereitete Futures. Eine Go-Gruppe ohne Richtlinie oder mit
`workflow.ParallelPropagate` gibt den ersten Fehlschlag zurück und lässt die
anderen Mitglieder weiterlaufen. Siehe
[Fehlschlagrichtlinien in Go](https://go.durable-workflow.com/sdk/workflow/#ParallelFailurePolicy).

## Auf den ersten Abschluss warten {#selection}

Jedes Beispiel versendet eine Bestellung, gibt aber nach einer Stunde auf: Die
Versandaktivität tritt gegen einen Timer an. Gewinnt der Timer, bricht der
Workflow die Aktivität ab.

<Tabs groupId="sdk-language">
<TabItem value="go" label="Go" default>

```go
package shipping

import (
	"time"

	dw "go.durable-workflow.com/sdk"
	"go.durable-workflow.com/sdk/workflow"
)

var Ship = dw.Activity[string, string]("shipping.ship")

func shipWithDeadline(ctx workflow.Context, orderID string) (string, error) {
	shipment, err := workflow.PrepareActivity(Ship, orderID)
	if err != nil {
		return "", err
	}
	deadline := workflow.PrepareTimer(time.Hour)
	selection, err := workflow.Select(ctx, shipment, deadline)
	if err != nil {
		return "", err
	}
	if selection.Index() == 1 {
		if err := selection.CancelLosers(); err != nil {
			return "", err
		}
		return "timed out", nil
	}
	return shipment.Get(ctx)
}
```

`Index()` ist die Position des Gewinners. Lesen Sie das Ergebnis des Gewinners
mit dessen eigenem `Get`. `CancelLosers()` bricht eine unterlegene Aktivität
oder einen unterlegenen Timer ab. Siehe
[Auswahl in Go](../polyglot/go.md#selection).

</TabItem>
<TabItem value="php" label="PHP">

```php
<?php

use DurableWorkflow\Attribute\Workflow;
use DurableWorkflow\Worker\WorkflowContext;

final class ShipWithDeadlineWorkflow
{
    #[Workflow('shipping.ship-with-deadline')]
    public function run(WorkflowContext $context, string $orderId): string
    {
        $selected = $context->select([
            'shipped' => fn () => $context->activity('shipping.ship', [$orderId]),
            'deadline' => fn () => $context->sleep(3600),
        ]);

        if ($selected->key === 'deadline') {
            $selected->handles['shipped']->cancel();

            return 'timed out';
        }

        return $selected->result();
    }
}
```

`select()` gibt ein `SelectionResult` mit dem Schlüssel des Gewinners, seinem
Ergebnis oder Fehlschlag und einem Handle pro Mitglied zurück. Rufen Sie
`await()` am Handle eines Unterlegenen auf, um auf ihn zu warten, oder
`cancel()`, um ihn abzubrechen.

</TabItem>
<TabItem value="python" label="Python">

```python
from durable_workflow import workflow


@workflow.defn(name="shipping.ship-with-deadline")
class ShipWithDeadline:
    def run(self, ctx, order_id):
        selected = yield ctx.select({
            "shipped": ctx.schedule_activity("shipping.ship", [order_id]),
            "deadline": ctx.start_timer(3600),
        })
        if selected.key == "deadline":
            yield selected.handles["shipped"].cancel()
            return "timed out"
        return selected.result()
```

`yield handle.await_result()` wartet auf einen Unterlegenen, und
`yield handle.cancel()` bricht ihn ab.

</TabItem>
<TabItem value="rust" label="Rust">

```rust
use durable_workflow::{json, ParallelOperation, ParallelResult, SelectionKey, Value, Worker};
use std::time::Duration;

pub fn register(worker: &mut Worker) {
    worker.register_workflow("shipping.ship-with-deadline", |ctx, input| async move {
        let order_id = input.get(0).cloned().unwrap_or_default();
        let selected = ctx
            .select_keyed(vec![
                ("shipped", ParallelOperation::activity("shipping.ship", json!([order_id]))),
                ("deadline", ParallelOperation::timer(Duration::from_secs(3600))),
            ])
            .await?;
        if selected.key == SelectionKey::Name("deadline".to_string()) {
            if let Some(shipment) = selected.handle(&SelectionKey::Name("shipped".to_string())) {
                shipment.cancel().await?;
            }
            return Ok(json!("timed out"));
        }
        match selected.into_result()? {
            ParallelResult::Activity(tracking) => Ok(tracking),
            _ => Ok(Value::Null),
        }
    });
}
```

`handle.await_result()` wartet auf einen Unterlegenen, und `handle.cancel()`
bricht ihn ab. Siehe
[Auswahl in Rust](https://rust.durable-workflow.com/durable_workflow/guide/parallel/index.html#the-first-of-two).

</TabItem>
<TabItem value="typescript" label="TypeScript">

```ts title="ship-with-deadline.ts"
import { defineActivity, defineWorkflow } from '@durable-workflow/sdk/workflow';

const ship = defineActivity<[orderId: string], string>('shipping.ship');

export const shipWithDeadline = defineWorkflow('shipping.ship-with-deadline', async (ctx, orderId: string) => {
  const selection = await ctx.race({ shipped: ctx.activity(ship, orderId), deadline: ctx.sleep(3_600) });
  if (selection.key === 'deadline') {
    await selection.cancelLosers();
    return 'timed out';
  }
  return String(selection.value);
});
```

`ctx.race()` wird mit dem ersten beendeten Mitglied aufgelöst. `ctx.any()` wird
mit dem ersten erfolgreichen Mitglied aufgelöst und wartet auf das andere
Mitglied, wenn der aufgezeichnete Gewinner fehlgeschlagen ist. Beide prüfen das
Paar gegen die Liste des Servers, bevor sie etwas senden.

</TabItem>
</Tabs>

### Paare, die der Server annimmt {#selection-pairs}

Der Server nimmt neun Paare an, in beliebiger Reihenfolge. Eine Kindgruppe ist
eine parallele Gruppe von Kind-Workflows, die als ein Mitglied verwendet wird.

| Paar | Go | PHP und Python | Rust | TypeScript |
| --- | --- | --- | --- | --- |
| Aktivität und Timer | Ja | Ja | Ja | Ja |
| Kind und Signal | Ja | Nicht vorhanden | Ja | Ja |
| Kind und Bedingung | Ja | Ja | Ja | Ja |
| Kindgruppe und Signal | Ja | Nicht vorhanden | Ja | Nicht vorhanden |
| Kindgruppe und Bedingung | Ja | Ja | Ja | Nicht vorhanden |
| Zwei Signale mit unterschiedlichen Namen | Ja | Nicht vorhanden | Ja | Ja |
| Kind und Timer | Ja | Ja | Ja | Ja |
| Kindgruppe und Timer | Ja | Ja | Ja | Nicht vorhanden |
| Timer und Bedingung | Ja | Ja | Ja | Ja |

Die SDKs für PHP und Python haben kein Signalwarte-Mitglied; warten Sie
stattdessen auf eine Bedingung über den Zustand des Signals. TypeScript-Mitglieder
sind einzelne dauerhafte Aufrufe, daher kann TypeScript keine Kindgruppe
verwenden. Go und TypeScript lehnen ein nicht aufgelistetes Paar ab, bevor
irgendetwas startet. PHP, Python und Rust überlassen die Prüfung dem Server, der
den Abschluss ablehnt.

Ein unterlegenes Kind, eine unterlegene Kindgruppe oder ein unterlegenes
Signalwarten läuft weiter: das Kind unter seiner Parent-Close-Richtlinie und das
Signalwarten, bis ein späteres Warten auf dasselbe Signal das nächste Signal erhält.

**Nur eine unterlegene Aktivität oder ein unterlegener Timer kann einzeln abgebrochen werden.**
Bei einem Kind, einer Kindgruppe oder einem Signalwarten schlägt der Abbruchaufruf aus den
Beispielen fehl, und es wird nichts gesendet. In Python und TypeScript schlägt damit
der Workflow-Task fehl, auch wenn der Workflow den Fehler abfängt, und der Lauf wartet auf korrigierten Code. In einem Update-Handler schlägt nur dieses Update fehl. Um ein Kind oder eine Kindgruppe in PHP, Python, Rust und TypeScript zu
stoppen, führen Sie den Wettlauf in einem [Bereich](./cancel-and-terminate.md#cancellation-scopes) aus und brechen Sie den Bereich ab.
Warten Sie danach in Python und Rust auf das Handle des Verlierers.

Für eine Freigabe mit Frist brauchen Sie keinen Wettlauf. Geben Sie der Bedingung ein
[Zeitlimit](./condition-waits.md#wait-with-a-time-limit).

### Unterlegene beim Schließen des Laufs {#selection-losers-at-close}

Wenn Workflow-Code abgeschlossen wird, fehlschlägt oder mit Continue-as-new
fortgesetzt wird, während eine unterlegene Aktivität oder ein unterlegener Timer
noch offen ist, bricht der Server sie in derselben Transaktion vor dem
terminalen Ereignis ab: die Aktivität mit `ActivityCancelled` und
`cancellation_reason: run_closed`, den Timer mit `TimerCancelled`. Nach dem
terminalen Ereignis wird nichts angehängt, ein verspätetes Ergebnis der
abgebrochenen Aktivität wird abgelehnt, und Replay ignoriert diese Abbrüche,
weil der Workflow sie nie gesehen hat. Wenn der Workflow die Wirkung eines
Unterlegenen benötigt, warten Sie auf den Unterlegenen, bevor der Workflow
zurückkehrt.

Eine Aktivität, die mit der Abbruchrichtlinie `abandon` geplant wurde, läuft nur
dann weiter, wenn der Lauf nach einer Abbruchanforderung geschlossen wird;
bei jedem anderen Schließen bricht der Server sie ebenfalls ab. Offene Kind-Workflows folgen ihrer
[Parent-Close-Richtlinie](./child-workflows.md#parent-close-policy).

## Breite Auffächerung begrenzen {#bounded-fan-out}

Kein SDK hat eine Hilfsfunktion, die begrenzt, wie viele Aufrufe einer Gruppe
gleichzeitig laufen. Um viele Elemente zu verarbeiten, starten Sie eine Gruppe
von einigen Hundert Aufrufen, warten auf sie und starten dann die nächste
Gruppe, oder verlagern Sie jeden Stapel in einen
[Kind-Workflow](./child-workflows.md#fan-out-cost). Halten Sie jede Gruppe
innerhalb der Limits für ausstehende Aktivitäten, Kinder und Timer, und
verwenden Sie [Continue As New](./continue-as-new.md), wenn die Historie lang
wird.
