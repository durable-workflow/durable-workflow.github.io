---
sidebar_position: 23
title: Local Activities
description: Run a short activity inside the workflow worker during its workflow task, with the attempts, retries and outcome that the Durable Workflow Server records as ordinary activity history, in the Go, PHP, Python, Rust and TypeScript SDKs.
tags:
  - activities
  - workers
  - execution
keywords:
  - local activities
  - localActivity
  - record_local_activity
  - same process activity
  - workflow task lease
---

import Tabs from '@theme/Tabs';
import TabItem from '@theme/TabItem';
import SdkSupport from '@site/src/components/SdkSupport';

# Local Activities {#local-activities}

A local activity runs inside the workflow worker while it holds a workflow
task, instead of going through an activity task queue. The worker runs the
attempts itself and reports them with the task's completion. The Server
records them as ordinary activity history, so replay, history export and
Waterline see an activity like any other, marked local.

Use a local activity for short, idempotent work that the workflow worker can
do itself, such as a cache read, a quick validation or a call to a fast
internal service. Use an ordinary [activity](../defining-workflows/activities.md)
for slow I/O, CPU-heavy work, work that needs its own workers or queue, and
anything that should keep running if the workflow worker is lost.

## What the Server records {#what-the-server-records}

A local activity reaches the Server as a `record_local_activity` command in a
workflow task completion. The command carries the activity type, its
arguments, its retry and timeout settings, every attempt the worker ran with
its outcome and heartbeats, and the final result or failure. The Server:

- requires the command to list its attempts;
- requires the worker that holds the task to have registered the
  `local_activities` capability and marked it supported in its capability
  manifest, and refuses with `409 worker_capability_not_supported` otherwise;
- refuses the options that only make sense for a queued activity: a task
  queue, a worker session and a schedule-to-start timeout;
- records the activity in the same transaction as the rest of the
  completion: `ActivityScheduled`, `ActivityStarted`, one
  `ActivityHeartbeatRecorded` per reported heartbeat, `ActivityRetryScheduled`
  between attempts, and one terminal event: `ActivityCompleted`,
  `ActivityFailed`, `ActivityTimedOut` or `ActivityCancelled`. Each event
  carries `execution_mode: local` and `local_activity: true`, and the activity
  execution's options record `execution_mode: local`;
- creates no activity task, so no activity worker ever polls for it.

The Server bounds each command: at most 100 attempts, at most 1,000
heartbeats per attempt and per command, an attempt duration or heartbeat
elapsed time of at most seven days, a retry backoff of at most 86,400 seconds, and failure
details of at most 64 KiB. It refuses a completion whose command breaks
these bounds and records nothing from it.

Workers can also use the prepared path the Server advertises as
`prepared_local_activities`. There the Server admits each attempt before the
callback runs and records its heartbeats and outcome as they happen. This is
the path a local activity takes inside a cancellation scope or a parallel
group, where an SDK supports that.

Operator metrics count local activities separately from queued ones under
`activities.local`, `activities.local_open` and
`activities.local_attempts`. The Server publishes the contract in
`GET /api/cluster/info` under
`worker_protocol.server_capabilities.local_activities`.

## Call a local activity {#call-a-local-activity}

Each example validates an address with a local activity that allows three
attempts of at most ten seconds each. The activity must be registered on the
same worker as the workflow.

<Tabs groupId="sdk-language">
<TabItem value="go" label="Go" default>

```go
package addresses

import (
	"time"

	dw "go.durable-workflow.com/sdk"
	"go.durable-workflow.com/sdk/worker"
	"go.durable-workflow.com/sdk/workflow"
)

type Address struct {
	Street string
	City   string
}

var Validate = dw.Activity[Address, bool]("addresses.validate")

func checkAddress(ctx workflow.Context, address Address) (bool, error) {
	return workflow.CallLocalActivityWithOptions(ctx, Validate, address, workflow.LocalActivityOptions{
		StartToCloseTimeout: 10 * time.Second,
		RetryPolicy:         &workflow.ActivityRetryPolicy{MaxAttempts: 3},
	})
}

func newWorker(registry *worker.Registry) *worker.Worker {
	return worker.New(registry, worker.Config{TaskQueue: "addresses", LocalActivities: true})
}
```

The worker opts in with `worker.Config.LocalActivities`,
and registration fails with `local_activities_unavailable` on a Server that
doesn't advertise them. A local activity can also run in a
cancellation scope or a `workflow.Parallel` branch, through the prepared path.
A worker with a payload `Protector` refuses local activities. See
[Local activities](https://go.durable-workflow.com/sdk/workflow/#CallLocalActivity) in the Go documentation.

</TabItem>
<TabItem value="php" label="PHP">

```php
<?php

use DurableWorkflow\Attribute\Workflow;
use DurableWorkflow\Worker\WorkflowContext;

final class CheckAddressWorkflow
{
    #[Workflow('addresses.check')]
    public function run(WorkflowContext $context, array $address): bool
    {
        return $context->localActivity('addresses.validate', [$address], [
            'start_to_close_timeout' => 10,
            'retry_policy' => ['max_attempts' => 3],
        ]);
    }
}
```

Every PHP worker supports local activities; no opt-in is needed.
`localActivity()` accepts `retry_policy`, `start_to_close_timeout`,
`schedule_to_close_timeout` and `heartbeat_timeout`, and throws
`InvalidArgumentException` for any other option. A worker constructed with
`activityProcesses: true` and `enablePreparedLocalActivities: true`
uses the prepared path, which also allows a `cancellation_policy`.
Switch that option on or off only when no run is open.

**Without `enablePreparedLocalActivities`, a local activity can't run in an open cancellation
scope.** The run stands still there. Use a
normal activity instead, or run the local activity after the scope. Inside a cancelled scope, a
cleanup can have one in a [shield](./cancel-and-terminate.md#shield).

</TabItem>
<TabItem value="python" label="Python">

```python
from durable_workflow import workflow


@workflow.defn(name="addresses.check")
class CheckAddress:
    def run(self, ctx, address):
        return (yield ctx.local_activity(
            "addresses.validate",
            [address],
            start_to_close_timeout=10,
            retry_policy={"max_attempts": 3},
        ))
```

Every Python worker that runs workflows supports local activities; no opt-in
is needed. `ctx.local_activity()` takes `retry_policy`,
`start_to_close_timeout`, `schedule_to_close_timeout`, `heartbeat_timeout` and,
on the prepared path, `cancellation_policy`. A workflow that requires payload
protection can't call one.

</TabItem>
<TabItem value="rust" label="Rust">

```rust
use durable_workflow::{ActivityRetryPolicy, LocalActivityOptions, Worker, json};
use std::time::Duration;

pub fn configure(worker: Worker) -> Worker {
    let mut worker = worker.local_activities(true);
    worker.register_workflow("addresses.check", |ctx, input| async move {
        let address = input.get(0).cloned().unwrap_or_default();
        ctx.local_activity_with_options(
            "addresses.validate",
            LocalActivityOptions::new()
                .retry_policy(ActivityRetryPolicy::new(3))
                .start_to_close_timeout(Duration::from_secs(10)),
            json!([address]),
        )
        .await
    });
    worker
}
```

The worker opts in with
`Worker::local_activities(true)` and registers the activity with the ordinary
registration methods. Async callbacks must yield to Tokio. See
[Local activities](https://rust.durable-workflow.com/durable_workflow/struct.LocalActivityOptions.html) in the Rust documentation.

</TabItem>
<TabItem value="typescript" label="TypeScript">

```ts title="check-address.ts"
import { defineActivity, defineWorkflow } from '@durable-workflow/sdk/workflow';

interface Address {
  street: string;
  city: string;
}

const validate = defineActivity<[address: Address], boolean>('addresses.validate', {
  startToCloseTimeout: 10,
  retryPolicy: { maxAttempts: 3 },
});

export const checkAddress = defineWorkflow('addresses.check', async (ctx, address: Address) => {
  return await ctx.localActivity(validate, address);
});
```

A worker that runs workflows supports local activities; no opt-in is needed.
A local activity runs only in the root scope and outside `ctx.all()` and
other combinators, and its reference can't set a `taskQueue`, a
`scheduleToStartTimeout` or the `abandon` cancellation policy. See
[`ctx.localActivity()`](https://typescript.durable-workflow.com/api/sdk/workflow/WorkflowContext/#localactivity) in the
TypeScript API reference.

</TabItem>
</Tabs>

## Retries, timeouts and heartbeats {#retries-timeouts-and-heartbeats}

The worker runs each attempt while it holds the workflow task, and renews
the task's lease while the attempt runs. The timeouts mean what they mean for
a queued activity:

| Timeout | Limits |
| --- | --- |
| `start_to_close_timeout` | One attempt. With no timeout set, all five SDKs give an attempt one hour. |
| `schedule_to_close_timeout` | All attempts and their backoff together. |
| `heartbeat_timeout` | The gap between two heartbeats during an attempt. |

Unlike an ordinary activity, a local activity has one attempt unless its retry
policy names more, because each retry keeps the workflow task waiting. A policy
allows at most 100 attempts. A failure that exhausts the attempts reaches workflow code as the SDK's
ordinary activity failure, as for a queued activity; see
[Failures and Recovery](../failures-and-recovery.md#handling-exceptions).

On the inline path, the worker waits out each retry's backoff while it holds
the workflow task, so the whole retry schedule must fit inside one workflow
task. Keep local activities short and their retry schedules small, and use a
queued activity for long schedules.

## Worker loss and replay {#worker-loss-and-replay}

Replay reads the recorded terminal event and returns its result or failure.
It never runs a completed local activity again.

The outcome is durable only once the Server commits the completion. If the
worker is lost first, or loses the task's lease while an attempt runs, it
reports nothing. The workflow task's lease expires, another worker claims the
task, replays history and runs the local activity again from its first
attempt. Make local activities safe to repeat, for example by passing an
idempotency key to the system they call.

A worker that you stop, for example in a deployment, finishes its local activities first. It
has [as much time for that](../deployment.md#sdk-worker-pod-shutdown) as for ordinary activities.

On the prepared path, an attempt that a lost worker left running is recorded
as interrupted once its lease runs out, and retried if attempts remain.

## Choose between a local and a queued activity {#choose-local-or-queued}

| Need | Use |
| --- | --- |
| A fast, idempotent step the workflow worker can do itself | A local activity |
| Slow I/O, CPU-heavy work or a long retry schedule | A queued [activity](../defining-workflows/activities.md) |
| Its own worker fleet, task queue or rate limits | A queued activity, with [task queue admission](../polyglot/task-queue-admission.md) |
| Several activity steps on one worker that holds a local resource | A [worker session](./worker-sessions.md) |
| A recorded value with no retries, timeouts or heartbeats | A [side effect](./side-effects.md) |

## Support by SDK {#support-by-sdk}

<SdkSupport features="local_activities" />

- **Go:** local activities also run in cancellation scopes and parallel groups.
- **PHP:** `enablePreparedLocalActivities` turns on the prepared path.
- **TypeScript:** local activities run in the root scope, outside combinators.

See [Which kind of activity](../defining-workflows/activities.md#choosing-a-primitive)
for when to use one.
