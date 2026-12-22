---
sidebar_position: 2
title: Activities
description: Define activities for side effects, call them from workflow code with retries, timeouts and task-queue routing, and use their durable identity for idempotency.
tags:
  - authoring
  - activities
  - retries
keywords:
  - durable workflow activity
  - activity options
  - activity execution id
---

import Tabs from '@theme/Tabs';
import TabItem from '@theme/TabItem';

# Activities {#activities}

An activity is a unit of work with side effects, such as an API request, a
database write or an email. Activities run on your workers, like workflows,
but they are not replayed. The Server schedules them, retries them, enforces
their deadlines and records their outcome in the workflow's history.

:::note Durable execution contract
An ordinary activity is a task on a task queue that any worker registering
its type can claim. [Local activities](/docs/features/local-activities) run a
short activity inside the workflow worker during the workflow task and still
record activity history. [Worker sessions](/docs/features/worker-sessions)
keep several activity calls on one worker. [Sticky execution](/docs/features/sticky-execution)
is a replay optimization, not a correctness contract. See the
[Activity Execution Model](/docs/features/activity-execution-model) for the
exact contracts.
:::

## What the Server records {#what-the-server-records}

When workflow code calls an activity, the worker returns a
`schedule_activity` command. The Server then:

- records an `ActivityScheduled` event and creates an **activity execution**
  with a stable `activity_execution_id`;
- puts an activity task on the command's `queue`, or on the workflow's task
  queue when the call names none;
- creates one **attempt**, with its own `activity_attempt_id`, each time a
  worker claims the task, and leases the attempt to that worker;
- records the retry policy and timeouts with the command, retries a failed
  attempt by that recorded policy, and fails an attempt whose deadline
  passes;
- records `ActivityCompleted` or `ActivityFailed` once, and wakes the workflow
  with a new workflow task.

On Native Server 3.35.0 and later, an activity that sets none of the
start-to-close, schedule-to-close and heartbeat timeouts gets a
[one-hour default deadline](../polyglot/activity-options.md#default-remote-activity-deadline).
The Server refuses a late completion from an attempt that is already closed,
for example because its lease expired.

## Define and call an activity {#define-and-call}

Each example defines `orders.charge` and calls it from a workflow on the
`payments` queue, with five attempts, retry delays of 1, 2, 4 and 8 seconds,
and a 30-second limit for each attempt.

<Tabs groupId="sdk-language">
<TabItem value="go" label="Go" default>

```go
package orders

import (
	"context"
	"time"

	dw "go.durable-workflow.com/sdk"
	"go.durable-workflow.com/sdk/worker"
	"go.durable-workflow.com/sdk/workflow"
)

type ChargeInput struct {
	OrderID string
	Amount  int64
}

var Charge = dw.Activity[ChargeInput, string]("orders.charge")

func charge(ctx context.Context, input ChargeInput) (string, error) {
	worker.ActivityLogger(ctx).Info("charging", "order", input.OrderID)
	return "receipt-" + input.OrderID, nil
}

func chargeOrder(ctx workflow.Context, input ChargeInput) (string, error) {
	return workflow.CallActivityWithOptions(ctx, Charge, input, workflow.ActivityOptions{
		TaskQueue:           "payments",
		StartToCloseTimeout: 30 * time.Second,
		RetryPolicy: &workflow.ActivityRetryPolicy{
			MaxAttempts: 5,
			Backoff:     []time.Duration{1 * time.Second, 2 * time.Second, 4 * time.Second, 8 * time.Second},
		},
	})
}
```

Register the function with `worker.RegisterActivity(&registry, Charge, charge)`.
See [Activities](../polyglot/go.md#activities) in the Go SDK guide.

</TabItem>
<TabItem value="php" label="PHP">

```php
<?php

use DurableWorkflow\Attribute\Activity;
use DurableWorkflow\Attribute\Workflow;
use DurableWorkflow\Worker\ActivityContext;
use DurableWorkflow\Worker\WorkflowContext;

final class PaymentActivities
{
    #[Activity('orders.charge')]
    public function charge(ActivityContext $context, string $orderId, int $amount): string
    {
        return "receipt-{$orderId}";
    }
}

final class ChargeOrderWorkflow
{
    #[Workflow('orders.charge-order')]
    public function run(WorkflowContext $context, string $orderId, int $amount): string
    {
        return $context->activity('orders.charge', [$orderId, $amount], [
            'queue' => 'payments',
            'start_to_close_timeout' => 30,
            'retry_policy' => [
                'max_attempts' => 5,
                'backoff_seconds' => [1, 2, 4, 8],
            ],
        ]);
    }
}
```

See [Activity retry context and owning run](../polyglot/php.md#activity-retry-context)
in the PHP SDK guide.

</TabItem>
<TabItem value="python" label="Python">

```python
from durable_workflow import ActivityRetryPolicy, activity, workflow


@activity.defn(name="orders.charge")
async def charge(order_id: str, amount: int) -> str:
    return f"receipt-{order_id}"


@workflow.defn(name="orders.charge-order")
class ChargeOrderWorkflow:
    def run(self, ctx, order_id, amount):
        return (yield ctx.schedule_activity(
            "orders.charge",
            [order_id, amount],
            queue="payments",
            start_to_close_timeout=30,
            retry_policy=ActivityRetryPolicy(max_attempts=5, backoff_seconds=[1, 2, 4, 8]),
        ))
```

See [Defining Activities](../polyglot/python.md#defining-activities) in the
Python SDK guide.

</TabItem>
<TabItem value="rust" label="Rust">

```rust
use std::time::Duration;

use durable_workflow::{ActivityOptions, ActivityRetryPolicy, Worker};

pub fn register(worker: &mut Worker) {
    worker.register_typed_activity_args(
        "orders.charge",
        |_ctx, (order_id, _amount): (String, u64)| async move {
            Ok(format!("receipt-{order_id}"))
        },
    );

    worker.register_workflow("orders.charge-order", |ctx, input| async move {
        ctx.activity_with_options(
            "orders.charge",
            ActivityOptions::new()
                .task_queue("payments")
                .start_to_close_timeout(Duration::from_secs(30))
                .retry_policy(
                    ActivityRetryPolicy::new(5).backoff_intervals([1, 2, 4, 8].map(Duration::from_secs)),
                ),
            input,
        )
        .await
    });
}
```

See [Positional activity arguments](../polyglot/rust.md#positional-activity-arguments)
and [Activity retry backoff](../polyglot/rust.md#activity-retry-backoff) in the
Rust SDK guide.

</TabItem>
<TabItem value="typescript" label="TypeScript">

```ts title="charge.ts"
import { implementActivity } from '@durable-workflow/sdk/worker';
import { defineActivity, defineWorkflow, withActivityOptions } from '@durable-workflow/sdk/workflow';

export const charge = defineActivity<[orderId: string, amount: number], string>('orders.charge');

export const chargeActivity = implementActivity(charge, async (_ctx, orderId, _amount) => `receipt-${orderId}`);

export const chargeOrder = defineWorkflow('orders.charge-order', async (ctx, orderId: string, amount: number) => {
  return ctx.activity(
    withActivityOptions(charge, {
      taskQueue: 'payments',
      startToCloseTimeout: 30,
      retryPolicy: { maxAttempts: 5, backoffSeconds: [1, 2, 4, 8] },
    }),
    orderId,
    amount,
  );
});
```

Options can also be set once on the reference with
`defineActivity(name, options)`. See [Activities](../polyglot/typescript.md#activities)
in the TypeScript SDK guide.

</TabItem>
</Tabs>

[Activity options across SDKs](../polyglot/activity-options.md) maps every
option, its unit and the Server field it sets.

## Idempotency and durable identity {#idempotency-and-durable-identity}

The same logical activity can run more than once. When an attempt fails, times
out or loses its worker, the Server starts another if the
[retry policy](../polyglot/activity-options.md#default-attempts) allows it.
Without a policy there is one attempt, but that one can still do its work and
be lost before it reports back. So the effect must be safe to repeat. Each
attempt carries the identity the Server assigned:

- The **activity execution ID** names one logical activity across all its
  retries. Use it as the idempotency key for a remote system.
- The **attempt ID** names one try. Use it only when the remote system must
  tell tries apart.
- The **attempt number** counts tries, starting at 1.

| SDK | Execution ID | Attempt ID and number | Owning workflow and run |
| --- | --- | --- | --- |
| Go | `worker.ActivityInfoFromContext(ctx)` `.ExecutionID` | `.AttemptID`, `.AttemptNumber` | `.WorkflowID`, `.RunID` |
| PHP | `$context->activityExecutionId` | `$context->activityAttemptId`, `$context->attemptNumber` | `$context->workflowId`, `$context->runId` |
| Python | `activity.context().info.activity_execution_id` | `.activity_attempt_id`, `.attempt_number` | `.workflow_id`, `.run_id` |
| Rust | `ctx.activity_execution_id()` | `ctx.activity_attempt_id`, `ctx.attempt_number` | `ctx.workflow_id()`, `ctx.run_id()` |
| TypeScript | `ctx.info.activityExecutionId` | `ctx.info.activityAttemptId`, `ctx.info.attemptNumber` | `ctx.info.workflowId`, `ctx.info.runId` |

A worker can finish the remote work, lose its lease and report late. The Server
then refuses the late report because that attempt is already closed, but the
remote effect may still have happened. See
[Execution Guarantees and Idempotency](/docs/constraints/execution-guarantees),
[Heartbeats](/docs/features/heartbeats) and
[Failures and Recovery](/docs/failures-and-recovery).

## Local activities and side effects {#local-activities-and-side-effects}

A [local activity](/docs/features/local-activities) runs a short, idempotent
activity inside the workflow worker during the workflow task. It still
records activity history, retries and timeouts, but it takes no task queue
and no schedule-to-start timeout, because no activity task is created.

To record a replay-safe value without running an activity, such as a random
ID, use a [side effect](/docs/features/side-effects) instead.
