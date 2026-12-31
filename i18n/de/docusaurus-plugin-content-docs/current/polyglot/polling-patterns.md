---
sidebar_position: 12
title: Auf ein externes System warten
description: Warten Sie auf einen Job in einem anderen System, indem Sie nach seinem Status fragen oder sich zurückrufen lassen, und handeln Sie nach einer Reihe schneller Änderungen nur einmal, in Go, PHP, Python, Rust und TypeScript.
tags:
  - polling
  - signals
  - timers
keywords:
  - Polling
  - Webhook-Callback
  - Debounce
  - externer Job
---

import Tabs from '@theme/Tabs';
import TabItem from '@theme/TabItem';

# Auf ein externes System warten {#polling-external-state}

Ein Workflow startet einen Job in einem anderen System, etwa eine
Videokonvertierung oder eine Überweisung, und muss wissen, wann er fertig ist.
Dafür gibt es zwei Wege:

- **Das andere System kann Sie benachrichtigen:** Lassen Sie es
  [zurückrufen](#callback-and-signal-completion). Das ist der günstigste Weg,
  und der Workflow läuft sofort weiter.
- **Das kann es nicht:** [Fragen Sie den Status](#ask-again) von Zeit zu Zeit
  ab.

Halten Sie zum Warten keine Aktivität stundenlang offen. Sie belegt die ganze
Zeit einen Worker und beginnt von vorn, wenn der Worker verloren geht.

## So lange nachfragen, bis der Job fertig ist {#ask-again}

Eine Aktivität fragt einmal und kehrt zurück. Zwischen den Abfragen schläft der
Workflow, und kein Worker ist beschäftigt:

<Tabs groupId="sdk-language">
<TabItem value="go" label="Go" default>

```go
package jobs

import (
	"time"

	dw "go.durable-workflow.com/sdk"
	"go.durable-workflow.com/sdk/workflow"
)

type Job struct{ ID string }

type Status struct {
	Done   bool
	Result string
}

var (
	WaitForJob = dw.Workflow[Job, string]("jobs.wait")
	CheckJob   = dw.Activity[Job, Status]("jobs.check")
)

func waitForJob(ctx workflow.Context, job Job) (string, error) {
	for range 100 {
		status, err := workflow.CallActivityWithOptions(ctx, CheckJob, job, workflow.ActivityOptions{
			StartToCloseTimeout: 10 * time.Second,
			RetryPolicy:         &workflow.ActivityRetryPolicy{MaxAttempts: 5},
		})
		if err != nil || status.Done {
			return status.Result, err
		}
		if err := workflow.Sleep(ctx, 30*time.Second); err != nil {
			return "", err
		}
	}
	return "", workflow.ContinueAsNew(ctx, job)
}
```

</TabItem>
<TabItem value="php" label="PHP">

```php
<?php

use DurableWorkflow\Attribute\Workflow;
use DurableWorkflow\Worker\WorkflowContext;

final class WaitForJobWorkflow
{
    #[Workflow('jobs.wait')]
    public function run(WorkflowContext $context, string $jobId): string
    {
        for ($check = 0; $check < 100; $check++) {
            $status = $context->activity('jobs.check', [$jobId], [
                'start_to_close_timeout' => 10,
                'retry_policy' => ['max_attempts' => 5],
            ]);
            if ($status['done']) {
                return $status['result'];
            }
            $context->sleep(30);
        }

        $context->continueAsNew([$jobId]);
    }
}
```

</TabItem>
<TabItem value="python" label="Python">

```python
from durable_workflow import ActivityRetryPolicy, workflow


@workflow.defn(name="jobs.wait")
class WaitForJob:
    def run(self, ctx, job_id):
        for _ in range(100):
            status = yield ctx.schedule_activity(
                "jobs.check",
                [job_id],
                start_to_close_timeout=10,
                retry_policy=ActivityRetryPolicy(max_attempts=5),
            )
            if status["done"]:
                return status["result"]
            yield ctx.sleep(30)
        return ctx.continue_as_new(job_id)
```

</TabItem>
<TabItem value="rust" label="Rust">

```rust
use std::time::Duration;

use durable_workflow::{json, ActivityOptions, ActivityRetryPolicy, Worker};

pub fn register(worker: &mut Worker) {
    worker.register_workflow("jobs.wait", |ctx, input| async move {
        let job_id = input[0].clone();
        for _ in 0..100 {
            let options = ActivityOptions::new()
                .start_to_close_timeout(Duration::from_secs(10))
                .retry_policy(ActivityRetryPolicy::new(5));
            let status = ctx
                .activity_with_options("jobs.check", options, json!([job_id.clone()]))
                .await?;
            if status["done"] == true {
                return Ok(status["result"].clone());
            }
            ctx.sleep(Duration::from_secs(30)).await?;
        }
        ctx.continue_as_new(json!([job_id]))
    });
}
```

</TabItem>
<TabItem value="typescript" label="TypeScript">

```ts title="wait-for-job.ts"
import { defineActivity, defineWorkflow } from '@durable-workflow/sdk/workflow';

type Status = { done: false } | { done: true; result: string };

const checkJob = defineActivity<[jobId: string], Status>('jobs.check', {
  startToCloseTimeout: 10,
  retryPolicy: { maxAttempts: 5 },
});

export const waitForJob = defineWorkflow('jobs.wait', async (ctx, jobId: string) => {
  for (let check = 0; check < 100; check++) {
    const status = await ctx.activity(checkJob, jobId);
    if (status.done) {
      return status.result;
    }
    await ctx.sleep(30);
  }
  return ctx.continueAsNew([jobId]);
});
```

</TabItem>
</Tabs>

- **„Noch nicht fertig“ ist eine normale Antwort,** kein Fehler. Die
  Wiederholungsrichtlinie gilt nur für eine Abfrage, die fehlgeschlagen ist.
- **Jede Abfrage fügt der Historie etwa acht Einträge hinzu.** Deshalb beginnt
  der Workflow nach 100 Abfragen mit
  [Continue-as-new](../features/continue-as-new.md) wieder mit einer leeren
  Historie.
- **Um nach einiger Zeit aufzugeben,** setzen Sie ein Ausführungs-Timeout, wenn
  Sie [den Workflow starten](../defining-workflows/starting-workflows.md).

## Sich zurückrufen lassen {#callback-and-signal-completion}

1. Eine Aktivität startet den Job und gibt dem anderen System die ID Ihres
   Workflows als Referenz mit. Die meisten Systeme haben dafür ein Feld oder
   eine Callback-Adresse, an die Sie die ID anhängen können.
2. Der Workflow [wartet mit einem Zeitlimit auf ein
   Signal](../features/condition-waits.md).
3. Ihre Webanwendung empfängt den Callback, prüft seine Echtheit und [sendet das
   Signal](../features/signals.md) an den Workflow.

Achten Sie auf Folgendes:

- **Callbacks kommen doppelt.** Verwenden Sie die ID des Callbacks als
  [Request-ID](../features/signals.md#retry-with-the-same-command-key) des
  Signals. Dann zeichnet der Server es nur einmal auf.
- **Ein Callback kann eintreffen, bevor der Workflow darauf wartet.** Das macht
  nichts, der Server bewahrt das Signal auf.
- **Ein Callback kann verloren gehen.** Fragen Sie nach Ablauf des Zeitlimits
  das andere System in einer Aktivität nach dem Status.

## Nach vielen schnellen Änderungen einmal handeln {#quiet-window}

Ein Kundendatensatz ändert sich in wenigen Sekunden zehnmal, und Sie wollen den
Suchindex nur einmal aktualisieren. Führen Sie für jeden Kunden einen Workflow
aus. Jede Änderung ist ein Signal mit einer Revisionsnummer. Der Workflow
wartet, bis eine Minute lang keine Änderung gekommen ist, und erledigt die
Arbeit dann einmal, für die neueste Revision:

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
    worker.declare_workflow_signal::<(u64,)>("entities.refresh", "changed")
}
```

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

</TabItem>
</Tabs>

Senden Sie jede Änderung mit
[Signal-with-start](../features/signals.md#signal-with-start) und verwenden Sie
eine ID wie `refresh:customer-42`. So startet die erste Änderung den Workflow.

Dabei werden die Revisionen dazwischen übersprungen. Verwenden Sie das nicht für
Dinge, die alle einzeln geschehen müssen, etwa Zahlungen.
