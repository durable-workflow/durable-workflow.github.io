---
sidebar_position: 2
title: Activities
description: Define an activity, call it from a workflow with retries and time limits, make it safe to run twice, and stop retries for a failure that can't be repaired, in Go, PHP, Python, Rust and TypeScript.
tags:
  - activities
  - retries
  - timeouts
keywords:
  - define activity
  - activity retry policy
  - activity timeout
  - idempotency key
  - non-retryable error
---

import Tabs from '@theme/Tabs';
import TabItem from '@theme/TabItem';

# Activities {#activities}

An activity is a step that touches something outside the workflow, such as an
API request, a database write or an email. The Server puts it on a task queue, a
worker runs it, and the result goes into the history. When the workflow is
replayed, it gets the recorded result, and the activity doesn't run again.

## Define and call an activity {#define-and-call}

Each example defines `orders.charge` and calls it on the `payments` queue. It
allows five attempts, with 1, 2, 4 and 8 seconds between them, and 30 seconds
for each attempt.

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


</TabItem>
</Tabs>

Any worker that polls the queue and knows the activity can run it, in any of the
five languages. Leave the queue out to use the workflow's own.

## Retries and time limits {#options}

**An activity is tried until it succeeds.** After a failure the Server waits 1 second,
then 2, 4 and so on, up to 100 seconds. It does the same when the worker crashes. Set
a start-to-close timeout, so that it notices a lost worker.

Your workflow sees a failure only when the activity gives up. Say when it should:

- **It must not run twice,** like sending an email: allow 1 attempt, and handle the
  failure in the workflow.
- **Trying again can't help,** like with a declined card:
  [mark the error as not retryable](#portable-activity-failures).
- **The result is useless after a while:** limit the attempts, or the time for the whole
  activity.

| Option | Go | PHP | Python | Rust | TypeScript |
| --- | --- | --- | --- | --- | --- |
| Task queue | `TaskQueue: "payments"` | `'queue' => 'payments'` | `queue="payments"` | `.task_queue("payments")` | `taskQueue: 'payments'` |
| Attempts, including the first | `RetryPolicy: &workflow.ActivityRetryPolicy{MaxAttempts: 5}` | `'retry_policy' => ['max_attempts' => 5]` | `ActivityRetryPolicy(max_attempts=5)` | `ActivityRetryPolicy::new(5)` | `retryPolicy: { maxAttempts: 5 }` |
| Retry delays | `Backoff: []time.Duration{..}` in `RetryPolicy`, whole seconds | `'backoff_seconds' => [1, 2, 4]` in `retry_policy`, whole seconds | `backoff_seconds=[1, 2, 4]`, whole seconds, or `ActivityRetryPolicy.exponential(..)` | `.backoff_intervals([..])` with `Duration` values, or `.exponential_backoff(initial, coefficient, maximum)` | `backoffSeconds: [1, 2, 4]` in `retryPolicy`, whole seconds |
| Failure types that are not retried | `NonRetryableErrorTypes: []string{..}` in `RetryPolicy` | `'non_retryable_error_types' => [..]` in `retry_policy` | `non_retryable_error_types=[..]` | `.non_retryable_error_types([..])` or `.non_retryable_error_type(..)` | `nonRetryableErrorTypes: [..]` in `retryPolicy` |
| One attempt, from start to finish | `StartToCloseTimeout: 30 * time.Second` | `'start_to_close_timeout' => 30` | `start_to_close_timeout=30` | `.start_to_close_timeout(Duration)` | `startToCloseTimeout: 30` |
| Wait in the queue before an attempt starts | `ScheduleToStartTimeout: time.Minute` | `'schedule_to_start_timeout' => 60` | `schedule_to_start_timeout=60` | `.schedule_to_start_timeout(Duration)` | `scheduleToStartTimeout: 60` |
| The whole activity, across all attempts | `ScheduleToCloseTimeout: 10 * time.Minute` | `'schedule_to_close_timeout' => 600` | `schedule_to_close_timeout=600` | `.schedule_to_close_timeout(Duration)` | `scheduleToCloseTimeout: 600` |
| Longest gap between heartbeats | `HeartbeatTimeout: 15 * time.Second` | `'heartbeat_timeout' => 15` | `heartbeat_timeout=15` | `.heartbeat_timeout(Duration)` | `heartbeatTimeout: 15` |

- **Units:** the Server counts whole seconds. Go and TypeScript refuse a
  fraction, the other SDKs round up.
- **Fewer delays than retries:** the last delay repeats.
- **No time limit set:** each attempt gets one hour. A namespace can have its own
  value, `default_activity_start_to_close_timeout_seconds`.
- **A policy without a number of attempts** has no limit, but `ActivityRetryPolicy` in
  Python allows three.
- **A policy without delays** waits as above. An empty list tries again at once.
- **An activity keeps the options it was started with,** also after you change
  the code.

An activity that runs for minutes should send [heartbeats](../features/heartbeats.md).
Then the Server notices a lost worker within seconds. For all the time limits
and how they work together, see [Timeouts](../features/timeouts.md#activity-timeouts).

## Make it safe to run twice {#idempotency-and-durable-identity}

An attempt can finish its work and be lost before it reports back. The next
attempt then does the work again. Pass the **execution ID** to the other system
as its idempotency key. It stays the same for all attempts of one activity:

| SDK | Execution ID | Attempt ID and number | Owning workflow and run |
| --- | --- | --- | --- |
| Go | `worker.ActivityInfoFromContext(ctx)` `.ExecutionID` | `.AttemptID`, `.AttemptNumber` | `.WorkflowID`, `.RunID` |
| PHP | `$context->activityExecutionId` | `$context->activityAttemptId`, `$context->attemptNumber` | `$context->workflowId`, `$context->runId` |
| Python | `activity.context().info.activity_execution_id` | `.activity_attempt_id`, `.attempt_number` | `.workflow_id`, `.run_id` |
| Rust | `ctx.activity_execution_id()` | `ctx.activity_attempt_id`, `ctx.attempt_number` | `ctx.workflow_id()`, `ctx.run_id()` |
| TypeScript | `ctx.info.activityExecutionId` | `ctx.info.activityAttemptId`, `ctx.info.attemptNumber` | `ctx.info.workflowId`, `ctx.info.runId` |

[Execution guarantees](../constraints/execution-guarantees.md) says what runs
once and what can run twice.

## Stop retrying {#portable-activity-failures}

Some failures don't go away with another attempt. Give such a failure a type, and
mark it as not retryable:

<Tabs groupId="sdk-language">
<TabItem value="go" label="Go" default>

```go
return "", &dw.ApplicationError{
	Type:         "ledger.period_closed",
	Message:      "The ledger period is closed.",
	NonRetryable: true,
}
```

</TabItem>
<TabItem value="php" label="PHP">

```php
use DurableWorkflow\Exception\ActivityFailure;

throw ActivityFailure::nonRetryable('ledger.period_closed', 'The ledger period is closed.');
```

</TabItem>
<TabItem value="python" label="Python">

```python
from durable_workflow import ActivityFailure

raise ActivityFailure("ledger.period_closed", "The ledger period is closed.", non_retryable=True)
```

</TabItem>
<TabItem value="rust" label="Rust">

```rust
use durable_workflow::ActivityError;

return Err(ActivityError::new("ledger.period_closed", "The ledger period is closed.")
    .non_retryable(true)
    .into());
```

</TabItem>
<TabItem value="typescript" label="TypeScript">

```ts
import { ApplicationFailure } from '@durable-workflow/sdk';

throw ApplicationFailure.nonRetryable('The ledger period is closed.', 'ledger.period_closed');
```

</TabItem>
</Tabs>

The workflow can also decide this. List the type in the retry policy, in the row
"Failure types that are not retried" above. The type has to match exactly.
[Failures and Recovery](../failures-and-recovery.md) shows how a workflow
handles the error.

## Which kind of activity {#choosing-a-primitive}

| You need | Use |
| --- | --- |
| A remote call, slow work, or workers of its own | An activity, as on this page |
| Something short, without a task queue | A [local activity](../features/local-activities.md) |
| Several activities on the same machine, for a file or a GPU | A [worker session](../features/worker-sessions.md) |
| Only a random value or a new ID | A [side effect](../features/side-effects.md) |
