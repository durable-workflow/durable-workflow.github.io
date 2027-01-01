---
sidebar_position: 4
title: Timers
description: Pause a workflow on a durable timer that the Durable Workflow Server records and fires, in the Go, PHP, Python, Rust and TypeScript SDKs, and read replay-safe workflow time.
tags:
  - timers
  - deterministic-time
  - waits
keywords:
  - durable timers
  - deterministic time
  - workflow sleep
---

import Tabs from '@theme/Tabs';
import TabItem from '@theme/TabItem';

# Timers {#timers}

A durable timer pauses a workflow for a length of time. The Server keeps the
deadline, so the wait survives worker restarts, Server restarts and
deployments, and no worker holds a task while it waits. Use a timer for
delays, reminders, polling intervals and deadlines.

## What the Server records {#what-the-server-records}

When workflow code starts a timer, the worker returns a `start_timer` command
with a `delay_seconds` field. The Server then:

- requires `delay_seconds` to be a non-negative whole number, and refuses the
  whole workflow task completion otherwise;
- records a `TimerScheduled` event with the timer's ID, its sequence in the
  run, the delay and the `fire_at` deadline, which it computes from its own
  clock when it records the command;
- once `fire_at` passes, records `TimerFired` and gives the run a new
  workflow task, so the workflow resumes after the timer;
- records `TimerCancelled` for a timer that is still pending when the run is
  cancelled, terminated, times out or continues as new.

A delay of zero is due at once. A due timer becomes eligible to fire; worker
availability and backlog decide how soon the next workflow task runs, so a
timer guarantees that the workflow doesn't resume early, not that it resumes
at an exact instant.

Timers are counted against the run's pending-timer limit, 2,000 by default;
see [Structural Limits](../constraints/structural-limits.md#pending-activities-children-and-timers).
On replay, the worker matches each timer against its recorded events. A timer
that a run has already started keeps its delay when you change the delay in the
code. Code that removes a timer fails replay of runs that already recorded it, so
put such a change behind a [version marker](./versioning.md).

## Start a timer {#start-a-timer}

Each example waits 24 hours and then calls the `reminders.send` activity.

<Tabs groupId="sdk-language">
<TabItem value="go" label="Go" default>

```go
package reminders

import (
	"time"

	dw "go.durable-workflow.com/sdk"
	"go.durable-workflow.com/sdk/workflow"
)

type Reminder struct {
	UserID string
}

var SendReminder = dw.Activity[Reminder, string]("reminders.send")

func remindLater(ctx workflow.Context, input Reminder) (string, error) {
	if err := workflow.Sleep(ctx, 24*time.Hour); err != nil {
		return "", err
	}
	return workflow.CallActivity(ctx, SendReminder, input)
}
```

`workflow.Sleep` rounds a duration up to whole seconds. Return its error
straight away: the SDK uses it to suspend the workflow at the timer.

</TabItem>
<TabItem value="php" label="PHP">

```php
<?php

use DurableWorkflow\Attribute\Workflow;
use DurableWorkflow\Worker\WorkflowContext;

final class RemindLaterWorkflow
{
    #[Workflow('reminders.remind-later')]
    public function run(WorkflowContext $context, string $userId): string
    {
        $context->sleep('24 hours');

        return $context->activity('reminders.send', [$userId]);
    }
}
```

`sleep()` takes seconds as an `int` or `float`, a string such as
`'30 minutes'`, or a `DateInterval`. See [PHP SDK durations](https://php.durable-workflow.com/build/workflows-activities/#durations).

</TabItem>
<TabItem value="python" label="Python">

```python
from durable_workflow import workflow


@workflow.defn(name="reminders.remind-later")
class RemindLater:
    def run(self, ctx, user_id):
        yield ctx.sleep(24 * 60 * 60)
        return (yield ctx.schedule_activity("reminders.send", [user_id]))
```

`ctx.sleep(seconds)` takes any number, also a fraction. `ctx.start_timer(seconds)`
is the same call.

</TabItem>
<TabItem value="rust" label="Rust">

```rust
use durable_workflow::{json, Worker};
use std::time::Duration;

pub fn register(worker: &mut Worker) {
    worker.register_workflow("reminders.remind-later", |ctx, input| async move {
        let user_id = input.get(0).cloned().unwrap_or_default();
        ctx.sleep(Duration::from_secs(24 * 60 * 60)).await?;
        ctx.activity("reminders.send", json!([user_id])).await
    });
}
```

`ctx.start_timer(duration)` is the same call under another name.

</TabItem>
<TabItem value="typescript" label="TypeScript">

```ts title="remind-later.ts"
import { defineActivity, defineWorkflow } from '@durable-workflow/sdk/workflow';

const sendReminder = defineActivity<[userId: string], string>('reminders.send');

export const remindLater = defineWorkflow('reminders.remind-later', async (ctx, userId: string) => {
  await ctx.sleep(24 * 60 * 60);
  return await ctx.activity(sendReminder, userId);
});
```

`ctx.sleep(seconds)` takes any number, also a fraction.

</TabItem>
</Tabs>

## Delay resolution {#delay-resolution}

The Server stores delays in whole seconds. Each SDK converts its duration
type before it sends the command:

| SDK | Accepted delay | Conversion |
| --- | --- | --- |
| Go | `time.Duration` | Rounded up to the next whole second. Below 0 counts as 0. |
| PHP | `int`, `float`, duration string, `DateInterval` | Rounded up to the next whole second, so `0.1` becomes `1`. |
| Python | `int`, `float` | Rounded up to the next whole second. Below 0 counts as 0. |
| Rust | `std::time::Duration` | Rounded up to the next whole second. |
| TypeScript | `number` | Rounded up to the next whole second. Below 0 counts as 0. |

Equivalent durations record identical history, so `'30 minutes'` and `1800`
replay as the same timer in PHP. Tests that must not wait for real time can
use the SDK test tools; see [Testing](../testing.md).

To wait for a signal or a condition with a deadline, combine a timer with the
wait; see [Wait for a Condition](./condition-waits.md). To race a timer against an activity
or a child workflow, see [Concurrency](./concurrency.md).

## Read workflow time {#reading-deterministic-time}

Workflow code must not read the system clock, because a replay hours later
would see a different time and could take a different branch. Use the SDK's
replay-safe clock, which returns the same values on every replay:

| SDK | Replay-safe clock |
| --- | --- |
| Go | `ctx.Now()` returns the replayed workflow time. |
| PHP | `$context->replayNow()` returns the run's start, then the recorded time when the last wait ended. |
| Python | `ctx.replay_now()` advances like PHP's; `ctx.now()` stays at the run's start time. |
| Rust | `ctx.replay_now()` advances like PHP's. |
| TypeScript | `ctx.now()` advances like PHP's. |

Repeated reads between two durable steps return the same value, so a loop
that compares workflow time with a deadline ends. Where the Python and
Rust clocks can't prove a time, such as right after a side effect, they raise
an error instead of guessing; see
[Replay-safe workflow time](https://rust.durable-workflow.com/durable_workflow/guide/versioning/index.html#the-time-in-a-workflow).
PHP's and TypeScript's keep their last value there; see
[`ctx.now()`](https://typescript.durable-workflow.com/api/sdk/workflow/WorkflowContext/#now).

Don't use workflow time to order events: several events can carry the same
time. Order them by [workflow stream](../polyglot/workflow-streams.md) offset
or a workflow-local counter.
