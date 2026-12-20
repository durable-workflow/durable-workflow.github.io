---
title: Debounce and coalesce revisions
description: Refresh one entity after a quiet period on the Durable Workflow Server, coalescing a burst of change signals into one activity, in Go, PHP, Python, Rust and TypeScript.
tags:
  - signals
  - timers
  - patterns
keywords:
  - debounce workflow
  - coalesce signals
  - quiet period
---

import Tabs from '@theme/Tabs';
import TabItem from '@theme/TabItem';

# Debounce and coalesce revisions {#debouncing-and-coalescing}

An entity, such as a customer record or a search index entry, can change many
times in a few seconds. Refreshing it after every change wastes work. This
pattern runs one long-lived workflow per entity. Each change is a signal that
carries the entity's revision number. The workflow waits until no new change
has arrived for a quiet period, then refreshes the entity once, to the latest
revision.

The pattern skips intermediate revisions on purpose. Use it for a refresh to
the latest state. Operations that must each happen, such as individual
payments, need a flow that processes every request.

## What the Server provides {#what-the-server-provides}

The pattern relies on four Server guarantees:

- A signal is durable once accepted, and stays pending while the workflow runs
  an activity. The next wait receives it. See
  [Signals](./signals.md#acceptance-and-closure).
- Each quiet-period wait is a condition wait with a durable timer. Whether a
  signal or the timer came first is decided by history order, and replay gets
  the same answer. See [Signal + Timer](./signal+timer.md#which-input-wins).
- Signal-with-start starts the entity's workflow, or reuses its open run, and
  records the change in one transaction. See
  [Admit changes with signal-with-start](#admit-changes).
- Continue-as-new moves the received signals that the run hasn't applied to the
  next run, in order. See [Bound history](#pending-input-and-continuation).

## Wait for a quiet period {#quiet-window}

Each example waits for a revision newer than the one applied. It then waits
until no new `changed` signal arrives for one minute, runs the
`entities.apply-revision` activity with the latest revision, and continues as
new after 50 refreshes.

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

The signal handler runs when `AwaitCondition` applies a pending signal. It
keeps the highest revision in a value that the workflow put on its context.
See [Signals](../polyglot/go.md#signals) in the Go SDK guide.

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

Workflow code reads every applied `changed` signal with `$context->signals()`.
`continueAsNew()` passes the applied and latest revisions to the next run. See
[Durations](../polyglot/php.md#durations) in the PHP SDK guide for timeout
values.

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

The `@workflow.signal` method counts changes and keeps the highest revision.
Returning `ctx.continue_as_new()` starts the next run with those values. See
[Signals, Queries, and Updates](../polyglot/python.md#signals-queries-and-updates)
in the Python SDK guide.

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

`ctx.signals()` returns the arguments of every applied `changed` signal, so
the predicates count and compare them. See
[Condition wait deadlines](../polyglot/rust.md#condition-wait-deadlines) in the
Rust SDK guide.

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

The signal handler counts changes and keeps the highest revision.
`ctx.condition()` with a `timeout` resolves to `false` when the quiet period
passes. See [Signals](../polyglot/typescript.md#signals) in the TypeScript SDK
guide.

</TabItem>
</Tabs>

## Admit changes with signal-with-start {#admit-changes}

Use one stable workflow ID per entity, such as `refresh:customer-42`, and send
each change with signal-with-start. The Server starts the workflow when none is
open, or records the signal on the open run, in one transaction. Derive the
request ID from the entity and the revision, such as
`refresh:customer-42:17`, so that a retried send records the change once. See
[Signal-with-start](../polyglot/workflow-signals.md#signal-with-start) for each
SDK's call.

The receipt confirms that the Server recorded the change. The refresh itself
happens later, after the quiet period.

## Bound history {#pending-input-and-continuation}

Every change adds history: a `SignalReceived` and a `SignalApplied` event, and
each quiet-period wait adds a wait, a timer and its resolution. A long burst
grows history before any quiet period ends. Measure history under a
representative burst, and choose a continue-as-new threshold with headroom.
The Server recommends continuing as new by 10,000 events or 5 MiB of history;
see [structural limits](../constraints/structural-limits.md).

When a run continues as new, the received signals it hasn't applied move to the
next run in their original order. Pass the applied revision and the highest
revision the run has seen as arguments, as the examples do, so the next run
does not lose a revision it already applied. A signal sent to a specific run ID
stays with that run. See [Continue-As-New](./continue-as-new.md).

## Make the refresh idempotent {#idempotent-refresh}

A request ID admits each change once, but an activity can run more than once
after a worker failure or a retry. Give the refresh its own idempotency key,
such as the entity and revision, in the target system. See
[Idempotent vs deterministic](../constraints/idempotent-vs-deterministic.md).
