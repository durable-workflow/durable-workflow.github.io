---
sidebar_position: 6
title: Wait for a Condition
description: Let a workflow wait until something is true, such as an approval, with or without a time limit, in Go, PHP, Python, Rust and TypeScript.
tags:
  - waits
  - signals
  - timers
  - human-in-the-loop
keywords:
  - condition wait
  - signal with timeout
  - approval timeout
  - wait with deadline
---

import Tabs from '@theme/Tabs';
import TabItem from '@theme/TabItem';

# Wait for a Condition {#condition-waits}

A workflow often waits for something from outside, such as an approval. The
wait costs nothing while it's open: no worker is busy, and it survives restarts
of the workers and of the Server.

You give the wait a condition, usually a check of what
[signals](./signals.md) and [updates](./updates.md) have changed. The workflow
goes on when the condition is true, or when the time limit is over. The result
says which of the two happened.

## Wait for an approval for 24 hours {#wait-with-a-time-limit}

<Tabs groupId="sdk-language">
<TabItem value="go" label="Go" default>

```go
package orders

import (
	"errors"
	"time"

	dw "go.durable-workflow.com/sdk"
	"go.durable-workflow.com/sdk/worker"
	"go.durable-workflow.com/sdk/workflow"
)

type Order struct{ ID string }

type Approval struct{ By string }

type approvedByKey struct{}

var (
	ApproveOrder = dw.Workflow[Order, string]("orders.approval")
	Approve      = dw.Signal[Approval]("approve")
)

func Register(registry *worker.Registry) error {
	return errors.Join(
		worker.RegisterWorkflow(registry, ApproveOrder, func(ctx workflow.Context, order Order) (string, error) {
			approvedBy := new(string)
			ctx = workflow.WithValue(ctx, approvedByKey{}, approvedBy)
			approved, err := workflow.AwaitCondition(ctx, workflow.ConditionOptions{
				Key: "order-approved", Revision: "v1", Timeout: 24 * time.Hour,
			}, func() bool { return *approvedBy != "" })
			if err != nil {
				return "", err
			}
			if !approved {
				return order.ID + " timed out", nil
			}
			return order.ID + " approved by " + *approvedBy, nil
		}),
		// The handler runs inside AwaitCondition, with the workflow's values.
		worker.RegisterSignal(registry, ApproveOrder, Approve, func(ctx workflow.Context, input Approval) error {
			*ctx.Value(approvedByKey{}).(*string) = input.By
			return nil
		}),
	)
}
```

`workflow.AwaitSignal` has no deadline. Use `workflow.AwaitCondition` with a
`Timeout`, and let the signal handler change the state that the predicate
reads. `AwaitCondition` returns `false` when the deadline wins. A `Timeout` is
whole seconds. See [Signals](https://go.durable-workflow.com/sdk/workflow/#AwaitSignal) in the Go documentation.

</TabItem>
<TabItem value="php" label="PHP">

```php
<?php

use DurableWorkflow\Attribute\Signal;
use DurableWorkflow\Attribute\Workflow;
use DurableWorkflow\Worker\WorkflowContext;

final class OrderApprovalWorkflow
{
    #[Workflow('orders.approval')]
    public function run(WorkflowContext $context, string $orderId): string
    {
        $approved = $context->waitCondition(
            static fn (): bool => $context->signals('approve') !== [],
            key: 'order-approved',
            timeout: '24 hours',
        );
        if (!$approved) {
            return "{$orderId} timed out";
        }
        [$approvedBy] = $context->signals('approve')[0];

        return "{$orderId} approved by {$approvedBy}";
    }

    #[Signal('approve')]
    public function approve(string $approvedBy): void
    {
    }
}
```

`waitCondition()` returns `false` when the deadline wins. The timeout takes
seconds, a duration string such as `'24 hours'` or a `DateInterval`. See
[Durations](https://php.durable-workflow.com/build/workflows-activities/#durations) in the PHP documentation.

</TabItem>
<TabItem value="python" label="Python">

```python
from durable_workflow import workflow


@workflow.defn(name="orders.approval")
class OrderApproval:
    def __init__(self) -> None:
        self.approved_by: str | None = None

    @workflow.signal("approve")
    def approve(self, approved_by: str) -> None:
        self.approved_by = approved_by

    def run(self, ctx: workflow.WorkflowContext, order_id: str):
        approved = yield ctx.wait_condition(
            lambda: self.approved_by is not None, key="order-approved", timeout=24 * 3600,
        )
        if not approved:
            return f"{order_id} timed out"
        return f"{order_id} approved by {self.approved_by}"
```

`ctx.wait_condition()` yields `False` when the deadline wins. The timeout is in
seconds. See [Condition wait clock](https://python.durable-workflow.com/guides/workflows/#the-time)
in the Python SDK documentation.

</TabItem>
<TabItem value="rust" label="Rust">

```rust
use durable_workflow::{json, Worker};
use std::time::Duration;

fn register(worker: &mut Worker) -> durable_workflow::Result<()> {
    worker.register_workflow("orders.approval", |ctx, input| async move {
        let order_id = input[0].as_str().unwrap_or_default().to_owned();
        let approval = ctx
            .next_signal("approve")
            .timeout(Duration::from_secs(24 * 3600))
            .await?;
        match approval {
            Some(arguments) => {
                let approved_by = arguments[0].as_str().unwrap_or_default();
                Ok(json!(format!("{order_id} approved by {approved_by}")))
            }
            None => Ok(json!(format!("{order_id} timed out"))),
        }
    });
    worker.declare_workflow_signals("orders.approval", &["approve"])
}
```

`next_signal(...).timeout(...)` returns `None` when the deadline wins. For a
predicate, `wait_condition!(ctx, "key", timeout: ..., predicate)` returns
`ConditionWaitResult::TimedOut`. See
[Condition wait deadlines](https://rust.durable-workflow.com/durable_workflow/struct.WorkflowContext.html#method.wait_condition) in the
Rust documentation.

</TabItem>
<TabItem value="typescript" label="TypeScript">

```ts title="signal-timer.ts"
import { defineSignal, defineWorkflow } from '@durable-workflow/sdk/workflow';

export const approve = defineSignal<[approvedBy: string]>('approve');

export const orderApproval = defineWorkflow(
  'orders.approval',
  async (ctx, orderId: string) => {
    const approval = await ctx.waitForSignal(approve, { timeout: 24 * 60 * 60 });
    if (approval === null) {
      return `${orderId} timed out`;
    }
    return `${orderId} approved by ${approval[0]}`;
  },
  { signals: [approve] },
);
```

`ctx.waitForSignal()` with a `timeout` resolves to `null` when the deadline
wins. `ctx.condition(key, predicate, { timeout })` resolves to `false`. Both
timeouts are whole seconds. See [`ctx.condition()`](https://typescript.durable-workflow.com/api/sdk/workflow/WorkflowContext/#condition) in
the TypeScript API reference.

</TabItem>
</Tabs>

Leave the time limit out to wait for as long as it takes. Time limits are whole
seconds.

## Who wins when both happen {#which-input-wins}

The first entry in the history counts:

- A signal or update that reached the Server before the time limit wins, even if
  no worker was running at that time. The wait then stays open past its limit,
  until a worker is back.
  This applies from Server 3.75.1.
- A signal that arrives later doesn't change the result. The Server still records
  it, and the workflow can read it at a later wait.

A signal that doesn't make the condition true doesn't extend the time limit.

## Rules for the condition {#predicate-rules}

- Read only the workflow's own state: its input, signals, updates, and the
  results of its steps.
- Don't start steps in it, and don't read the clock, random values or anything
  outside the workflow.
- Give each wait its own key, such as `order-approved`. When you change what a
  condition means, use a new key behind `patched()`. See
  [Change a workflow while runs are open](./versioning.md).

## Wait for other things {#choose-a-wait}

| Wait for | Use |
| --- | --- |
| One signal, whatever it says | [Signals](./signals.md) |
| An amount of time | [Timers](./timers.md) |
| The first of several steps, such as an activity or a timer | [Wait for the first to finish](./concurrency.md#selection) |
| Something you have to ask for again and again | [Poll an outside system](../polyglot/polling-patterns.md) |

In the history, the wait is `ConditionWaitOpened` with a timer, then
`ConditionWaitSatisfied`, or `TimerFired` and `ConditionWaitTimedOut`.
