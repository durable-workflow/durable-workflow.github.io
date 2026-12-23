---
sidebar_position: 19
title: Timeouts
description: Workflow execution and run timeouts, deadline-triggered cleanup, the workflow-task lease and activity timeouts, as the Durable Workflow Server records and enforces them, with examples in the Go, PHP, Python, Rust and TypeScript SDKs.
tags:
  - timeouts
  - deadlines
  - activities
keywords:
  - workflow execution timeout
  - workflow run timeout
  - activity timeout
---

import Tabs from '@theme/Tabs';
import TabItem from '@theme/TabItem';
import SdkSupport from '@site/src/components/SdkSupport';

# Timeouts {#timeouts}

The Server enforces three kinds of deadline:

- **Workflow timeouts** bound how long a workflow may run: the whole
  execution, or each run.
- **The workflow-task lease** bounds how long one worker may hold one
  workflow task.
- **Activity timeouts** bound how long an activity may wait, run or go
  without a heartbeat.

Every deadline is durable Server state. It holds after the process that set
it exits, and no SDK or worker enforces it on the Server's behalf.

## Workflow timeouts {#workflow-timeouts}

A start can set two optional timeouts, in whole seconds:

- **`execution_timeout_seconds`** caps the whole workflow, across every run.
  The Server computes the execution deadline once, at start, and every run
  that continues as new keeps it.
- **`run_timeout_seconds`** caps one run. The Server computes a fresh run
  deadline each time a run starts, including after continue-as-new.

The Server accepts each timeout from 1 to 3,153,600,000 seconds and refuses
any other value with `422`. Without a timeout, a run has no deadline of that
kind, unless the namespace sets `max_workflow_execution_timeout_seconds` or
`max_workflow_run_timeout_seconds`. A namespace maximum supplies an omitted
timeout and clamps a larger one, and the start response and the
`WorkflowStarted` event then carry `workflow_timeout_limits` with the
requested, maximum and effective values. Changing the namespace later doesn't
move existing deadlines. Describe shows the timeouts and both deadlines. Child
workflows take the same two timeouts in their start options, where the run
timeout can't exceed the execution timeout.

### Set workflow timeouts at start {#set-workflow-timeouts}

Each example starts `orders.await-payment` with a 24-hour execution timeout
and a one-hour run timeout.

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

Each timeout is a `time.Duration` of whole seconds; zero leaves it unset. A
schedule's `ScheduleAction` sets `ExecutionTimeout` and `RunTimeout` for the
runs it starts; see [Schedules](./schedules.md).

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

Pass `0` to leave a timeout unset. A local `WorkflowResultOptions::timeout`
only stops the caller from waiting; it doesn't change the run.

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

### What happens when a deadline passes {#timeout-outcome-and-cleanup}

When the execution or run deadline passes, the Server closes the run in one
transaction:

- it cancels the run's open workflow tasks, open activities (with
  `ActivityCancelled`) and pending timers (with `TimerCancelled`);
- it records a failure with category `timeout`, sets the run's status to
  `failed` with closed reason `timed_out`, and appends a terminal
  `WorkflowTimedOut` event whose `timeout_kind` is `execution_timeout` or
  `run_timeout`;
- it applies the parent-close policy of each open child and, if the run is
  itself a child, records the outcome in its parent, so the parent's wait on
  it ends.

The Server doesn't resume workflow code first. Catch blocks, `finally`
blocks and saga compensations in the workflow don't run when the Server
enforces the deadline. Cancelling an activity's execution doesn't undo an
effect it already made, so keep activities idempotent.

When cleanup must happen before a business deadline, use a shorter durable
timer or a timed wait in workflow code, run the cleanup there, and leave the
workflow timeout as the final backstop; see [Sagas](./sagas.md). Leave time for activity
retries and worker scheduling before the backstop. Clients see a timed-out
run as a failed result; Rust, for example, returns
`Error::WorkflowTimedOut` with reason `execution_timeout` or `run_timeout`.

## Deadline-triggered cleanup {#timeout-cleanup}

A run can instead reserve the last part of its timeout for cleanup by
starting with `timeout_cleanup_seconds` (1 to 86,400). The allowance comes out
of the existing timeout and never adds time after it:

- The start needs an execution or run timeout, and the allowance must be
  shorter than each timeout that is set. With
  `execution_timeout_seconds: 3600` and `timeout_cleanup_seconds: 300`, work
  gets 55 minutes and cleanup the last 5. Choose well over 60 seconds: some
  SDK versions [can lose a shorter cleanup](./cancel-and-terminate.md#cleanup-steps).
- The Server admits the start only when a live worker on the task queue
  advertises the `timeout_cleanup` capability. Otherwise it refuses with
  `422 timeout_cleanup_not_supported` and writes nothing.
- When a worker observes the work deadline, the Server records
  `WorkflowTimeoutCleanupStarted`, and the workflow receives its SDK's
  cooperative-cancellation interruption with cause `timeout` at its next
  unresolved durable wait. Workflow code can then run compensation, inside a
  cancellation shield.
- The run still closes as `failed` with closed reason `timed_out` and a
  terminal `WorkflowTimedOut`. The `timeout_cleanup` object on that event,
  and `run.timeout_cleanup` in describe, record the cleanup outcome:
  `completed`, `failed`, `expired` (the timeout itself passed before cleanup
  finished) or `preempted` (an immediate cancel or terminate cut it short).

`completed` means workflow code returned or rethrew the interruption before
the cleanup deadline. It doesn't prove that cleanup code ran: if the wait the
workflow was blocked on had already resolved, the code can return without
receiving the interruption. Make compensation idempotent and run it on every
path that can return after the work deadline.

Workers advertise `timeout_cleanup` when cooperative cancellation is enabled:
Go SDK 1.20.0 and later, PHP SDK 3.32.0 and later, Python SDK 2.24.0 and
later, and Rust SDK 4.25.0 and later. TypeScript SDK 0.3.0 and later workers
that run workflows advertise it without an opt-in.
Admission checks only that at least one live worker on the queue supports it,
so upgrade every worker on a queue before you start runs there with
`timeout_cleanup_seconds`.

All five SDKs set the allowance on a start, a signal-with-start and a
child start: <SdkSupport feature="timeout_cleanup_on_start" />.
Each one checks the allowance before sending and reports the `422` refusal with
its own error:

| SDK | Start and signal-with-start | Child | `422` refusal |
| --- | --- | --- | --- |
| Go | `client.StartOptions.TimeoutCleanup` on `client.Start`, `StartNamed` and `client.SignalWithStart` | `workflow.ChildWorkflowOptions.TimeoutCleanup` | `*client.Error` whose `Code` is `timeout_cleanup_not_supported` |
| PHP | `timeoutCleanupSeconds` on `startWorkflow()` and `signalWithStart()` | the `timeout_cleanup_seconds` child option | `TimeoutCleanupNotSupported` |
| Python | `timeout_cleanup_seconds=` on `start_workflow()`, `signal_with_start()` and `prepare_signal_with_start()` | `ctx.start_child_workflow(..., timeout_cleanup_seconds=...)` | `TimeoutCleanupNotSupported`, with `task_queue` |
| Rust | `WorkflowStartOptions::timeout_cleanup_seconds` | `ChildWorkflowOptions::timeout_cleanup_seconds` | `Error::TimeoutCleanupNotSupported`, with the task queue |
| TypeScript | `timeoutCleanupSeconds` on `client.start()` and `client.signalWithStart()` | the `timeoutCleanupSeconds` option of `ctx.child()` | `TimeoutCleanupNotSupportedError`, with `taskQueue` |

In Go, the workflow's wait returns a `*workflow.CancellationError` whose
`Cause` is `workflow.CancellationTimeout`:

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

The Go client also refuses the allowance with `timeout_cleanup_unavailable`
when the Server doesn't advertise `timeout_cleanup`; see
[Start options](https://go.durable-workflow.com/sdk/client/#StartOptions) in the Go documentation. See
[Timeout cleanup and the history budget](https://php.durable-workflow.com/build/failures-retries/#reserve-cleanup-time-before-a-timeout)
for PHP. In TypeScript, the workflow's await rejects with a `CancelledError`
whose `cancellationCause` is `'timeout'`; see
[`timeoutCleanupSeconds`](https://typescript.durable-workflow.com/api/sdk/client/StartWorkflowOptions/#timeoutcleanupseconds) in the TypeScript
API reference.

## Workflow-task lease {#workflow-task-lease}

A workflow task is one worker turn: the worker replays history and returns
commands. It isn't the whole workflow, and waiting on a timer, an activity or
a signal holds no workflow task. The Server leases each workflow task to one
worker for `DW_WORKFLOW_TASK_TIMEOUT` seconds, 60 by default; see the
[Server configuration reference](../polyglot/server-config-reference.md).

### Workflow-task heartbeats {#workflow-task-heartbeats}

A worker renews a long workflow task with
`POST /api/worker/workflow-tasks/{task_id}/heartbeat`. The Server checks the
task, the attempt and the lease owner before it renews, and a renewal never
moves a run, execution or activity deadline. Worker-registration heartbeats
keep a worker's registration fresh but don't renew task leases, and an
activity heartbeat reports activity progress only. Keep workflow code short:
put slow IO and computation in activities.

### Lease expiry {#workflow-task-lease-expiry}

When a lease expires before the worker completes the task, the Server's
repair pass clears the claim and offers the task again, so another worker
can replay the history and continue. The old worker's completion is refused
once its claim is gone. Expiry doesn't stop the old process, reopen a closed
run, add business retries or reset a deadline.

## Activity timeouts {#activity-timeouts}

Each `schedule_activity` command can carry four timeouts, in whole seconds of
at least 1. The Server records them with the activity and enforces them
itself:

| Timeout | Bounds | On expiry |
| --- | --- | --- |
| Schedule-to-start | Time from scheduling, or from a retry becoming available, until a worker claims the attempt. | Retries while attempts remain. |
| Start-to-close | One attempt, from claim to outcome. Each attempt gets a fresh deadline. | Retries while attempts remain. |
| Schedule-to-close | The whole activity, across every attempt. Set once, never reset. | Always terminal, even with attempts left. |
| Heartbeat | The longest gap between heartbeats from a running attempt. | Retries while attempts remain. |

An activity has [one attempt by default](../defining-workflows/activities.md#options),
so without a retry policy the first timeout is final.

On one call, the heartbeat timeout can't exceed the start-to-close timeout,
and neither the start-to-close nor the schedule-to-start timeout can exceed the
schedule-to-close timeout; the Server refuses the completion otherwise. On Native
Server 3.35.0 and later, an activity that sets none of start-to-close,
schedule-to-close and heartbeat gets a
[one-hour default deadline](../defining-workflows/activities.md#options).

When a deadline passes, the Server closes the attempt. It schedules a retry
by the activity's recorded retry policy, or records a terminal
`ActivityTimedOut` event with `timeout_kind` set to `schedule_to_start`,
`start_to_close`, `schedule_to_close` or `heartbeat`, records a failure with
category `timeout`, and wakes the workflow. Closing an attempt doesn't stop
the activity's code: the worker learns of it at its next heartbeat, and code
that never heartbeats runs until it returns.

### Schedule-to-start timeout {#schedule-to-start-timeout}

Use it to notice that no worker is serving the activity's queue. A retry gets
a fresh schedule-to-start window measured from when the retry becomes
available.

### Start-to-close timeout {#start-to-close-timeout}

Set it a little above the longest time one attempt should take. A slow
attempt then fails and retries instead of holding the activity forever.

### Schedule-to-close timeout {#schedule-to-close-timeout}

Use it to bound the total cost of a flaky activity, whatever its retry
policy.

### Heartbeat timeout {#heartbeat-timeout}

The first heartbeat deadline starts when the Server leases the attempt.
Each accepted heartbeat sets the next deadline to the time the Server records
it plus the timeout; it doesn't add to the previous deadline. Send heartbeats
well inside the window, to allow for delivery, pauses and request latency. A
heartbeat from an attempt that has expired or been replaced is refused and
doesn't win back the lease. See [Heartbeats](./heartbeats.md).

### Set activity timeouts {#set-activity-timeouts}

Each example calls `reports.build` with all four timeouts and three attempts.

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

[Activity options across SDKs](../defining-workflows/activities.md#options) maps every
option, its units and its Server field. Payload, history and pending-work
limits are a separate contract; see
[Structural Limits](../constraints/structural-limits.md).
