---
sidebar_position: 22
title: Activity Execution Model
description: How the Durable Workflow Server schedules, leases, retries and records an activity, and how local activities, worker sessions and sticky execution change where work runs, in the Go, PHP, Python, Rust and TypeScript SDKs.
tags:
  - activities
  - workers
  - execution
keywords:
  - activity execution model
  - activity lease
  - local activities
  - worker sessions
  - sticky execution
  - task dispatch
---

import Tabs from '@theme/Tabs';
import TabItem from '@theme/TabItem';

# Activity Execution Model {#activity-execution-model}

An activity is the unit of work that may have side effects: an HTTP call, a
database write, a file upload. Workflow code asks for it, the Server keeps
it as a durable task, and a worker runs it under a lease. This page follows
an ordinary activity through the Server, then describes the three ways to
change where activity work runs: local activities, worker sessions and
sticky execution.

## An ordinary activity {#ordinary-activities}

An ordinary activity goes through these steps:

1. Workflow code calls an activity. The worker returns a `schedule_activity`
   command with the activity type, its arguments, an optional task queue,
   timeouts, a retry policy and a cancellation policy.
2. When it accepts the workflow task completion, the Server records
   `ActivityScheduled` and creates an activity task on the named queue, or on
   the workflow's queue.
3. A worker that polls that queue, and is compatible with the run's build,
   claims the task. The Server leases the attempt for the activity task
   timeout, 300 seconds by default, records `ActivityStarted`, and sends the
   worker the arguments, the retry policy, the deadlines and the activity's
   identity.
4. The worker runs the activity code. [Heartbeats](./heartbeats.md) renew the
   lease and report progress.
5. The worker completes or fails the attempt. The Server records
   `ActivityCompleted` or `ActivityFailed` and gives the run a workflow task,
   so workflow code resumes with the result or the error.

If the [retry policy](../polyglot/activity-options.md#default-attempts) has
attempts left, a retryable failure, an expired lease or a timeout
other than schedule-to-close records `ActivityRetryScheduled` instead, and a new attempt waits out its backoff in
the task queue. Without a policy there is only one attempt. `ActivityTimedOut`
records a timeout that ends the activity, and `ActivityCancelled` a
cancellation. A completion or failure from an attempt whose lease expired, or
that a newer attempt replaced, is refused, so only one outcome is ever
recorded.

Any compatible worker on the queue can run any attempt, so a retry can land on
another process, host or build, after an earlier attempt already did its work.
So make the activity idempotent, keyed by its logical activity execution ID,
which stays the same across retries, or by a business key. See
[Execution Guarantees](../constraints/execution-guarantees.md#activity-execution-is-at-least-once),
[Activity Options](../polyglot/activity-options.md) and
[Task Matching and Dispatch](../polyglot/task-matching-dispatch.md).

## Where activity work runs {#placement}

The Server offers three changes to the ordinary model. Each one is a
contract between the Server and the worker: a worker that doesn't support it
leaves the work to a worker that does, and correctness never depends on a
particular process staying up.

| Primitive | What changes | Go | PHP | Python | Rust | TypeScript |
| --- | --- | --- | --- | --- | --- | --- |
| [Local activities](./local-activities.md) | The activity runs inside the workflow task, on the worker that holds it, with no activity task. | 1.10.0 and later, with worker opt-in | Yes | Yes | 3.1.0 and later, with worker opt-in | Yes, outside cancellation scopes and combinators |
| [Worker sessions](./worker-sessions.md) | A sequence of ordinary activities runs on the one worker that holds a session lease. | 1.14.0 and later, with worker opt-in | Yes | Yes | 3.2.0 and later, with worker opt-in | 0.4.0 and later, with worker opt-in |
| [Sticky execution](./sticky-execution.md) | A worker keeps a run's replay state in memory between workflow tasks. | 1.13.0 and later, with worker opt-in | Yes | Opt-in bounded cache | Opt-in bounded cache | 0.4.0 and later, on by default |

See the [Portable Worker Affinity](../polyglot/portable-worker-affinity.md)
support matrix for the capabilities each SDK negotiates.

## Ordinary and local activities {#ordinary-and-local}

Each example calls the `orders.price` activity as an ordinary activity, then
calls `orders.validate` as a local activity. The local activity must be
registered on the same worker as the workflow.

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

var (
	Price    = dw.Activity[Order, float64]("orders.price")
	Validate = dw.Activity[Order, bool]("orders.validate")
)

func priceOrder(ctx workflow.Context, order Order) (float64, error) {
	price, err := workflow.CallActivity(ctx, Price, order)
	if err != nil {
		return 0, err
	}
	if _, err := workflow.CallLocalActivity(ctx, Validate, order); err != nil {
		return 0, err
	}
	return price, nil
}
```

The worker opts in with `worker.Config{LocalActivities: true}`. See
[Go local activities](../polyglot/go.md#local-activities).

</TabItem>
<TabItem value="php" label="PHP">

```php
<?php

use DurableWorkflow\Attribute\Workflow;
use DurableWorkflow\Worker\WorkflowContext;

final class PriceOrderWorkflow
{
    #[Workflow('orders.price-order')]
    public function run(WorkflowContext $context, string $orderId): float
    {
        $price = $context->activity('orders.price', [$orderId]);
        $context->localActivity('orders.validate', [$orderId]);

        return $price;
    }
}
```

`localActivity()` takes retry and timeout options as its third argument, but
no task queue.

</TabItem>
<TabItem value="python" label="Python">

```python
from durable_workflow import workflow


@workflow.defn(name="orders.price-order")
class PriceOrder:
    def run(self, ctx, order_id):
        price = yield ctx.schedule_activity("orders.price", [order_id])
        yield ctx.local_activity("orders.validate", [order_id])
        return price
```

`local_activity()` takes `retry_policy`, `start_to_close_timeout`,
`schedule_to_close_timeout`, `heartbeat_timeout` and `cancellation_policy`.

</TabItem>
<TabItem value="rust" label="Rust">

```rust
use durable_workflow::{json, Worker};

pub fn register(worker: &mut Worker) {
    worker.register_workflow("orders.price-order", |ctx, input| async move {
        let order_id = input.get(0).cloned().unwrap_or_default();
        let price = ctx.activity("orders.price", json!([order_id.clone()])).await?;
        ctx.local_activity("orders.validate", json!([order_id])).await?;
        Ok(price)
    });
}
```

The worker opts in with `.local_activities(true)`.
`local_activity_with_options()` takes a `LocalActivityOptions`.

</TabItem>
<TabItem value="typescript" label="TypeScript">

```ts title="price-order.ts"
import { defineActivity, defineWorkflow } from '@durable-workflow/sdk/workflow';

const price = defineActivity<[orderId: string], number>('orders.price');
const validate = defineActivity<[orderId: string], boolean>('orders.validate');

export const priceOrder = defineWorkflow('orders.price-order', async (ctx, orderId: string) => {
  const amount = await ctx.activity(price, orderId);
  await ctx.localActivity(validate, orderId);
  return amount;
});
```

A local activity needs the Server's `local_activities` capability and runs
only in the root scope, outside combinators. See
[TypeScript local activities](../polyglot/typescript.md#local-activities).

</TabItem>
</Tabs>

## Local activities {#local-activities}

A local activity runs on the worker that holds the workflow task, while it
holds it. The worker sends the outcome and each attempt with the task's
completion as a `record_local_activity` command, and the Server records the
same activity events as for an ordinary activity, marked
`execution_mode: local`. A later workflow task replays the recorded outcome
without running the activity again.

There is no activity task, no task queue and no separate lease: the worker
renews the workflow task's lease while the activity runs, and retries wait
while it holds the task. If the worker loses the task before it completes,
the next worker runs the activity again from the start. Use local activities
only for short, idempotent work, such as a validation or a cache read, that
doesn't need its own queue or worker fleet.

## Worker sessions {#worker-sessions}

A worker session pins a sequence of ordinary activities to one worker, for
work that must reuse something local to that process, such as a GPU, a
mounted volume or a loaded model. A worker leases a named session, renews it
with heartbeats and closes it. The Server offers a session's activities only
to the worker that holds the session lease, and only to a registration that
supports `worker_sessions`.

Each activity in a session is still an ordinary activity, with its own task,
lease, timeouts, retries and events. The session only limits which worker
runs it. See
[Worker Sessions](./worker-sessions.md).

## Sticky execution {#sticky-execution}

Sticky execution keeps a run's replay state warm in a worker's memory
between workflow tasks. A workflow task completion can claim the run for that
worker for a while. Routing doesn't change: any eligible worker can claim the
run's next task, and the claim tells the worker whether it should find the
run in its cache or replay it from history. Correctness always rests on
replay from history after a cache miss, a restart, a drain or a rollout, so
workflow code must not keep state outside history. See
[Sticky Execution](./sticky-execution.md).

## Choose a primitive {#choosing-a-primitive}

- Put deterministic branching and calculations in workflow code.
- Use a [side effect](./side-effects.md) to record a non-deterministic value,
  such as a random ID, that needs no retry, timeout or heartbeat.
- Use a local activity for short, retryable work that should appear as an
  activity in history but doesn't need queue routing.
- Use an ordinary [activity](../defining-workflows/activities.md) for remote
  calls, slow I/O, CPU-heavy work, dedicated worker fleets, or work that must
  survive the loss of the workflow's worker.
- Use a worker session when several ordinary activities must run on the same
  worker.
