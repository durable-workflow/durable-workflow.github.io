---
sidebar_position: 5
title: Signal + Timer
description: Wait for a signal or a condition with a deadline on the Durable Workflow Server, and see which input wins when the signal and the timer race, in Go, PHP, Python, Rust and TypeScript.
tags:
  - signals
  - timers
  - human-in-the-loop
keywords:
  - signal with timeout
  - wait with deadline
  - approval timeout
---

import Tabs from '@theme/Tabs';
import TabItem from '@theme/TabItem';

# Signal + Timer {#signal-timer}

A workflow often waits for an outside input, such as an approval, but must move
on if it doesn't arrive in time. A timed wait ends in one of two ways: the
input arrives first, or the deadline passes first. Workflow code gets a value
that says which one happened, and replay always gets the same answer.

## What the Server records {#what-the-server-records}

A timed wait is one workflow command that the Server records as two linked
facts:

- a wait record and an open event: `SignalWaitOpened` for a wait on a named
  signal, or `ConditionWaitOpened` for a wait on a predicate, with the
  condition key and the timeout in seconds;
- a timer of kind `signal_timeout` or `condition_timeout`, with a
  `TimerScheduled` event and a due time.

The wait then resolves once:

| Result | History |
| --- | --- |
| The signal arrives, or the predicate becomes true, before the deadline. | `SignalApplied`, or `ConditionWaitSatisfied`. The Server cancels the timer and records `TimerCancelled`. |
| The deadline passes first. | `TimerFired`, then `ConditionWaitTimedOut` for a condition wait. |

:::caution Keep a worker running while a wait has a deadline

If no worker runs from the moment a signal or update arrives until the deadline
has passed, the workflow takes the timeout branch, although the signal or update
came in time. Until this is fixed in the Server, choose deadlines that are
longer than the time your workers can be down.

:::

A signal that arrives after the deadline is still accepted and recorded, as
described in [Signals](./signals.md#what-the-server-records-and-refuses). It
does not change the recorded result. Workflow code can read it at a later wait.

Timeouts are whole seconds. A deadline survives worker restarts and Server
restarts, because it is a durable timer row; see [Timers](./timers.md).

## Which input wins {#which-input-wins}

The Server orders inputs by their position in history, not by when a worker
happens to evaluate them:

- A signal recorded before the wait's `TimerFired` event can satisfy the wait,
  even if the worker applies it after the timer fired.
- A signal recorded after `TimerFired` cannot satisfy that wait.
- When several inputs could satisfy the predicate, the first one in history
  wins.

This ordering needs Native Server 3.27.0 or later with ordered wait authoring
enabled, and PHP SDK 3.29.0, Python SDK 2.23.1 or Rust SDK 4.24.0 or later.
Ordered wait authoring starts disabled on a self-hosted Server. See
[Timed condition ordering](../polyglot/workflow-signals.md#timed-condition-order)
for the rollout runbook and the update rules.

## Wait for approval for 24 hours {#wait-for-approval-for-24-hours}

Each example waits up to 24 hours for an `approve` signal and returns a
different result when the deadline passes first.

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
whole seconds. See [Signals](../polyglot/go.md#signals) in the Go SDK guide.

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
[Durations](../polyglot/php.md#durations) in the PHP SDK guide.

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
seconds. See [Condition wait clock](../polyglot/python.md#condition-wait-clock)
in the Python SDK guide.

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
            Some(arguments) => Ok(json!(format!("{order_id} approved by {}", arguments[0]))),
            None => Ok(json!(format!("{order_id} timed out"))),
        }
    });
    worker.declare_workflow_signals("orders.approval", &["approve"])
}
```

`next_signal(...).timeout(...)` returns `None` when the deadline wins. For a
predicate, `wait_condition!(ctx, "key", timeout: ..., predicate)` returns
`ConditionWaitResult::TimedOut`. See
[Condition wait deadlines](../polyglot/rust.md#condition-wait-deadlines) in the
Rust SDK guide.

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
timeouts are whole seconds. See [Timers](../polyglot/typescript.md#timers) in
the TypeScript SDK guide.

</TabItem>
</Tabs>

## Choose a wait {#choose-a-wait}

| Wait on | Use |
| --- | --- |
| One named signal | Go `AwaitCondition` with a signal handler, PHP `waitCondition()` over `signals()`, Python `wait_condition()`, Rust `next_signal(...).timeout(...)`, TypeScript `waitForSignal(..., { timeout })` |
| State that several signals or updates change | A condition wait with a timeout in each SDK; see [Condition Waits](./condition-waits.md) |
| A signal, a timer, an activity or a child workflow, whichever finishes first | First-completion selection; see the [Capability Index](../capabilities.md) for each SDK's pairs |

Give each condition wait a stable key, such as `order-approved`. Replay checks
the key against history, so a later deployment can't reuse the same step for a
different predicate. Change the key, or its revision, when the predicate's
meaning changes; see [Versioning](./versioning.md).
