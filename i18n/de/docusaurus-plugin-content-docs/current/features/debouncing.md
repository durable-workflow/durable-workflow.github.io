---
title: Revisionen entprellen und zusammenfassen
description: Aktualisieren Sie eine Entität auf dem Durable Workflow Server nach einer Ruhephase und fassen Sie einen Schub von Änderungssignalen zu einer einzigen Aktivität zusammen, in Go, PHP, Python, Rust und TypeScript.
tags:
  - signals
  - timers
  - patterns
keywords:
  - Workflow entprellen
  - Signale zusammenfassen
  - Ruhephase
---

import Tabs from '@theme/Tabs';
import TabItem from '@theme/TabItem';

# Revisionen entprellen und zusammenfassen {#debouncing-and-coalescing}

Eine Entität, etwa ein Kundendatensatz oder ein Eintrag in einem Suchindex,
kann sich innerhalb weniger Sekunden viele Male ändern. Sie nach jeder Änderung
zu aktualisieren, verschwendet Arbeit. Dieses Muster betreibt einen
langlebigen Workflow pro Entität. Jede Änderung ist ein Signal, das die
Revisionsnummer der Entität trägt. Der Workflow wartet, bis während einer
Ruhephase keine neue Änderung eingetroffen ist, und aktualisiert die Entität
dann einmal auf die neueste Revision.

Das Muster überspringt Zwischenrevisionen absichtlich. Verwenden Sie es für
eine Aktualisierung auf den neuesten Stand. Operationen, die jeweils einzeln
stattfinden müssen, etwa einzelne Zahlungen, brauchen einen Ablauf, der jede
Anfrage verarbeitet.

## Was der Server bereitstellt {#what-the-server-provides}

Das Muster stützt sich auf vier Garantien des Servers:

- Ein Signal ist dauerhaft, sobald es angenommen ist, und bleibt ausstehend,
  während der Workflow eine Aktivität ausführt. Die nächste Wartezeit erhält
  es. Siehe [Signale](./signals.md#acceptance-and-closure).
- Jede Wartezeit auf die Ruhephase ist eine Bedingungswartezeit mit einem
  dauerhaften Timer. Ob ein Signal oder der Timer zuerst kam, entscheidet die
  Reihenfolge in der Historie, und ein Replay erhält dieselbe Antwort. Siehe
  [Signal + Timer](./signal+timer.md#which-input-wins).
- Signal-with-Start startet den Workflow der Entität oder verwendet seinen
  offenen Lauf weiter und zeichnet die Änderung in einer Transaktion auf. Siehe
  [Änderungen mit Signal-with-Start annehmen](#admit-changes).
- Continue-as-new überträgt die empfangenen Signale, die der Lauf noch nicht
  angewendet hat, der Reihe nach in den nächsten Lauf. Siehe
  [Historie begrenzen](#pending-input-and-continuation).

## Auf eine Ruhephase warten {#quiet-window}

Jedes Beispiel wartet auf eine Revision, die neuer ist als die angewendete.
Danach wartet es, bis eine Minute lang kein neues Signal `changed` eintrifft,
führt die Aktivität `entities.apply-revision` mit der neuesten Revision aus und
setzt nach 50 Aktualisierungen als neuer Lauf fort.

<Tabs groupId="sdk-language">
<TabItem value="go" label="Go" default>

```go
package entities

import (
	"errors"
	"time"

	dw "go.durable-workflow.com/sdk"
	"go.durable-workflow.com/sdk/worker"
	"go.durable-workflow.com/sdk/workflow"
)

type Entity struct {
	ID      string
	Applied int64
	Pending int64
}

type Change struct{ Revision int64 }

type latestKey struct{}

var (
	RefreshEntity = dw.Workflow[Entity, dw.Unit]("entities.refresh")
	Changed       = dw.Signal[Change]("changed")
	ApplyRevision = dw.Activity[Entity, dw.Unit]("entities.apply-revision")
)

func Register(registry *worker.Registry) error {
	return errors.Join(
		worker.RegisterWorkflow(registry, RefreshEntity, func(ctx workflow.Context, entity Entity) (dw.Unit, error) {
			latest := &Change{Revision: max(entity.Applied, entity.Pending)}
			ctx = workflow.WithValue(ctx, latestKey{}, latest)
			for batch := 0; batch < 50; batch++ {
				// Wait for a revision newer than the one applied.
				_, err := workflow.AwaitCondition(ctx, workflow.ConditionOptions{Key: "first-change", Revision: "v1"},
					func() bool { return latest.Revision > entity.Applied })
				if err != nil {
					return dw.Unit{}, err
				}
				// Wait until no newer revision arrives for one minute.
				for {
					seen := latest.Revision
					changed, err := workflow.AwaitCondition(ctx,
						workflow.ConditionOptions{Key: "quiet-window", Revision: "v1", Timeout: time.Minute},
						func() bool { return latest.Revision != seen })
					if err != nil {
						return dw.Unit{}, err
					}
					if !changed {
						break
					}
				}
				entity.Applied = latest.Revision
				if _, err := workflow.CallActivity(ctx, ApplyRevision, entity); err != nil {
					return dw.Unit{}, err
				}
			}
			entity.Pending = latest.Revision
			return dw.Unit{}, workflow.ContinueAsNew(ctx, entity)
		}),
		worker.RegisterSignal(registry, RefreshEntity, Changed, func(ctx workflow.Context, change Change) error {
			latest := ctx.Value(latestKey{}).(*Change)
			latest.Revision = max(latest.Revision, change.Revision)
			return nil
		}),
	)
}
```


Der Signal-Handler läuft, wenn `AwaitCondition` ein ausstehendes Signal
anwendet. Er hält die höchste Revision in einem Wert fest, den der Workflow in
seinen Kontext gelegt hat. Siehe [Signale](../polyglot/go.md#signals) im
Go-SDK-Leitfaden.

</TabItem>
<TabItem value="php" label="PHP">

```php
<?php

use DurableWorkflow\Attribute\Signal;
use DurableWorkflow\Attribute\Workflow;
use DurableWorkflow\Worker\WorkflowContext;

final class EntityRefreshWorkflow
{
    #[Workflow('entities.refresh')]
    public function run(WorkflowContext $context, string $entityId, int $applied = 0, int $pending = 0): void
    {
        $latest = static fn (): int => max([$pending, ...array_map(
            static fn (array $arguments): int => $arguments[0],
            $context->signals('changed'),
        )]);

        for ($batch = 0; $batch < 50; $batch++) {
            $context->waitCondition(
                static fn (): bool => $latest() > $applied,
                key: 'first-change',
            );
            // Wait until no new "changed" signal arrives for one minute.
            do {
                $seen = count($context->signals('changed'));
                $changed = $context->waitCondition(
                    static fn (): bool => count($context->signals('changed')) > $seen,
                    key: 'quiet-window',
                    timeout: 60,
                );
            } while ($changed);

            $applied = $latest();
            $context->activity('entities.apply-revision', [$entityId, $applied]);
        }

        $context->continueAsNew([$entityId, $applied, $latest()]);
    }

    #[Signal('changed')]
    public function changed(int $revision): void
    {
    }
}
```


Der Workflow-Code liest mit `$context->signals()` jedes angewendete Signal
`changed`. `continueAsNew()` übergibt die angewendete und die neueste Revision
an den nächsten Lauf. Werte für Timeouts beschreibt
[Dauerangaben](../polyglot/php.md#durations) im PHP-SDK-Leitfaden.

</TabItem>
<TabItem value="python" label="Python">

```python
from durable_workflow import workflow


@workflow.defn(name="entities.refresh")
class EntityRefresh:
    def __init__(self) -> None:
        self.latest = 0
        self.changes = 0

    @workflow.signal("changed")
    def changed(self, revision: int) -> None:
        self.latest = max(self.latest, revision)
        self.changes += 1

    def run(self, ctx: workflow.WorkflowContext, entity_id: str, applied: int = 0, pending: int = 0):
        self.latest = max(self.latest, pending)
        for _ in range(50):
            yield ctx.wait_condition(lambda: self.latest > applied, key="first-change")
            # Wait until no new "changed" signal arrives for one minute.
            while True:
                seen = self.changes
                changed = yield ctx.wait_condition(
                    lambda: self.changes > seen, key="quiet-window", timeout=60,
                )
                if not changed:
                    break
            applied = self.latest
            yield ctx.schedule_activity("entities.apply-revision", [entity_id, applied])
        return ctx.continue_as_new(entity_id, applied, self.latest)
```


Die `@workflow.signal`-Methode zählt Änderungen und hält die höchste Revision
fest. Die Rückgabe von `ctx.continue_as_new()` startet den nächsten Lauf mit
diesen Werten. Siehe
[Signale, Abfragen und Updates](../polyglot/python.md#signals-queries-and-updates)
im Python-SDK-Leitfaden.

</TabItem>
<TabItem value="rust" label="Rust">

```rust
use durable_workflow::{json, wait_condition, Worker, WorkflowContext};
use std::time::Duration;

fn latest(ctx: &WorkflowContext, floor: u64) -> durable_workflow::Result<u64> {
    let revisions = ctx.signals("changed")?;
    Ok(revisions.iter().filter_map(|arguments| arguments[0].as_u64()).fold(floor, u64::max))
}

fn register(worker: &mut Worker) -> durable_workflow::Result<()> {
    worker.register_workflow("entities.refresh", |ctx, input| async move {
        let entity = input[0].as_str().unwrap_or_default().to_owned();
        let mut applied = input[1].as_u64().unwrap_or(0);
        let floor = input[2].as_u64().unwrap_or(applied);
        for _ in 0..50 {
            let first = ctx.clone();
            wait_condition!(ctx, "first-change", move || Ok(latest(&first, floor)? > applied)).await?;
            // Wait until no new "changed" signal arrives for one minute.
            loop {
                let seen = ctx.signals("changed")?.len();
                let quiet = ctx.clone();
                let outcome = wait_condition!(
                    ctx,
                    "quiet-window",
                    timeout: Duration::from_secs(60),
                    move || Ok(quiet.signals("changed")?.len() > seen),
                )
                .await?;
                if outcome.is_timed_out() {
                    break;
                }
            }
            applied = latest(&ctx, floor)?;
            ctx.activity("entities.apply-revision", json!([entity, applied])).await?;
        }
        let pending = latest(&ctx, floor)?;
        ctx.continue_as_new(json!([entity, applied, pending]))
    });
    worker.declare_workflow_signals("entities.refresh", &["changed"])
}
```


`ctx.signals()` gibt die Argumente jedes angewendeten Signals `changed`
zurück, sodass die Prädikate sie zählen und vergleichen. Siehe
[Fristen für Bedingungswarteoperationen](../polyglot/rust.md#condition-wait-deadlines)
im Rust-SDK-Leitfaden.

</TabItem>
<TabItem value="typescript" label="TypeScript">

```ts title="debounce.ts"
import { defineActivity, defineSignal, defineWorkflow } from '@durable-workflow/sdk/workflow';

export const changed = defineSignal<[revision: number]>('changed');
export const applyRevision = defineActivity<[entityId: string, revision: number], void>('entities.apply-revision');

export const refreshEntity = defineWorkflow(
  'entities.refresh',
  async (ctx, entityId: string, applied: number = 0, pending: number = 0) => {
    let latest = pending;
    let changes = 0;
    ctx.setSignalHandler(changed, (revision) => {
      latest = Math.max(latest, revision);
      changes += 1;
    });
    for (let batch = 0; batch < 50; batch++) {
      await ctx.condition('first-change', () => latest > applied);
      // Wait until no new "changed" signal arrives for one minute.
      for (;;) {
        const seen = changes;
        const changedAgain = await ctx.condition('quiet-window', () => changes > seen, { timeout: 60 });
        if (!changedAgain) {
          break;
        }
      }
      applied = latest;
      await ctx.activity(applyRevision, entityId, applied);
    }
    return ctx.continueAsNew([entityId, applied, latest]);
  },
  { signals: [changed] },
);
```


Der Signal-Handler zählt Änderungen und hält die höchste Revision fest.
`ctx.condition()` mit einem `timeout` wird zu `false` aufgelöst, wenn die
Ruhephase verstrichen ist. Siehe [Signale](../polyglot/typescript.md#signals)
im TypeScript-SDK-Leitfaden.

</TabItem>
</Tabs>

## Änderungen mit Signal-with-Start annehmen {#admit-changes}

Verwenden Sie eine stabile Workflow-ID pro Entität, etwa
`refresh:customer-42`, und senden Sie jede Änderung mit Signal-with-Start. Der
Server startet den Workflow, wenn keiner offen ist, oder zeichnet das Signal
am offenen Lauf auf, in einer Transaktion. Leiten Sie die Request-ID aus der
Entität und der Revision ab, etwa `refresh:customer-42:17`, damit ein
wiederholtes Senden die Änderung nur einmal aufzeichnet. Den Aufruf jedes SDK
beschreibt [Signal-with-Start](../polyglot/workflow-signals.md#signal-with-start).

Die Bestätigung belegt, dass der Server die Änderung aufgezeichnet hat. Die
Aktualisierung selbst erfolgt später, nach der Ruhephase.

## Historie begrenzen {#pending-input-and-continuation}

Jede Änderung vergrößert die Historie: um ein `SignalReceived`- und ein
`SignalApplied`-Ereignis, und jede Wartezeit auf die Ruhephase fügt eine
Wartezeit, einen Timer und dessen Auflösung hinzu. Ein langer Schub lässt die
Historie wachsen, bevor überhaupt eine Ruhephase endet. Messen Sie die
Historie unter einem repräsentativen Schub, und wählen Sie einen Schwellenwert
für Continue-as-new mit ausreichend Abstand. Der Server empfiehlt
Continue-as-new spätestens ab 10.000 Ereignissen oder 5 MiB Historie; siehe
[strukturelle Grenzen](../constraints/structural-limits.md).

Wird ein Lauf als neuer Lauf fortgesetzt, gehen die empfangenen, noch nicht
angewendeten Signale in ihrer ursprünglichen Reihenfolge auf den nächsten Lauf
über. Übergeben Sie, wie die Beispiele, die angewendete Revision und die
höchste vom Lauf gesehene Revision als Argumente, damit der nächste Lauf keine
bereits angewendete Revision verliert. Ein Signal, das an eine bestimmte
Lauf-ID gesendet wurde, bleibt bei diesem Lauf. Siehe
[Als neuer Lauf fortsetzen](./continue-as-new.md).

## Die Aktualisierung idempotent machen {#idempotent-refresh}

Eine Request-ID lässt jede Änderung einmal zu, aber eine Aktivität kann nach
einem Worker-Ausfall oder einer Wiederholung mehr als einmal laufen. Geben Sie
der Aktualisierung im Zielsystem einen eigenen Idempotenzschlüssel, etwa
Entität und Revision. Siehe
[Idempotent und deterministisch](../constraints/idempotent-vs-deterministic.md).
