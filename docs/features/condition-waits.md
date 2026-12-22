---
sidebar_position: 6
title: Condition Waits
description: Wait until a predicate over workflow state holds, with an optional durable timeout, in the Go, PHP, Python, Rust and TypeScript SDKs, and how the Durable Workflow Server records the wait.
tags:
  - waits
  - signals
  - timers
keywords:
  - condition wait
  - await condition
  - wait condition timeout
---

import Tabs from '@theme/Tabs';
import TabItem from '@theme/TabItem';

# Condition Waits {#condition-waits}

A condition wait pauses a workflow until a predicate over its own state holds.
Signal and update handlers change that state, and the workflow carries on
once the predicate is true or an optional timeout passes. Use it when progress
depends on workflow state rather than on one particular message. To wait for
the next signal of a name, see [Signals](./signals.md).

## What the Server records {#what-the-server-records}

The Server never runs the predicate. The worker evaluates it on every workflow
task, and the Server records the wait so that it survives worker restarts:

- When the predicate is false, the worker returns an `open_condition_wait`
  command. It carries a `condition_key` and a predicate fingerprint, each at
  most 191 characters, and an optional `timeout_seconds`. The Server records
  `ConditionWaitOpened`.
- A timeout must be a non-negative whole number of seconds; the Server
  refuses the whole completion otherwise. With a timeout, the Server also
  schedules a condition-timeout timer. Zero fires at once, and no timeout
  means the wait has no deadline.
- A signal or update that the run applies resolves the open wait, cancels
  its timer and gives the run a new workflow task, on which the worker
  evaluates the predicate again. When the timer fires first, the wait
  resolves as timed out and the workflow continues with `false`.
- When the predicate is still false after a wake, the worker opens the wait
  again under the same occurrence ID with only the time left before the
  first deadline, so unrelated signals never extend it. A repeated open of an
  occurrence that is still open records nothing new.

On replay, the worker matches each wait by its key and fingerprint. Change the
fingerprint whenever the predicate's meaning changes, so that replay of an
older run refuses the new predicate instead of taking a different branch.

## Wait for a condition {#wait-for-a-condition}

Each example waits up to an hour for an `orders.approve` signal, then returns
whether the order was approved.

<Tabs groupId="sdk-language">
<TabItem value="go" label="Go" default>

```go
package approvals

import (
	"time"

	dw "go.durable-workflow.com/sdk"
	"go.durable-workflow.com/sdk/worker"
	"go.durable-workflow.com/sdk/workflow"
)

type Order struct {
	ID string
}

type Approval struct {
	By string
}

var (
	AwaitApproval = dw.Workflow[Order, string]("orders.await-approval")
	Approve       = dw.Signal[Approval]("orders.approve")
)

type approvalKey struct{}

func awaitApproval(ctx workflow.Context, order Order) (string, error) {
	approvedBy := ""
	ctx = workflow.WithValue(ctx, approvalKey{}, &approvedBy)
	approved, err := workflow.AwaitCondition(ctx, workflow.ConditionOptions{
		Key: "orders.approved", Revision: "r1", Timeout: time.Hour,
	}, func() bool { return approvedBy != "" })
	if err != nil {
		return "", err
	}
	if !approved {
		return order.ID + " timed out", nil
	}
	return order.ID + " approved by " + approvedBy, nil
}

func applyApproval(ctx workflow.Context, input Approval) error {
	*ctx.Value(approvalKey{}).(*string) = input.By
	return nil
}

func Register(registry *worker.Registry) error {
	if err := worker.RegisterWorkflow(registry, AwaitApproval, awaitApproval); err != nil {
		return err
	}
	return worker.RegisterSignal(registry, AwaitApproval, Approve, applyApproval)
}
```

`ConditionOptions` needs a `Key` and a `Revision`; change the revision when
the predicate's meaning changes. The timeout is a whole number of seconds.

</TabItem>
<TabItem value="php" label="PHP">

```php
<?php

use DurableWorkflow\Attribute\Signal;
use DurableWorkflow\Attribute\Workflow;
use DurableWorkflow\Worker\WorkflowContext;

final class AwaitApprovalWorkflow
{
    #[Workflow('orders.await-approval')]
    public function run(WorkflowContext $context, string $orderId): string
    {
        $approved = $context->waitCondition(
            static fn (): bool => $context->signals('orders.approve') !== [],
            key: 'orders.approved',
            timeout: '1 hour',
        );

        return $approved ? "{$orderId} approved" : "{$orderId} timed out";
    }

    #[Signal('orders.approve')]
    public function approve(): void
    {
        // Declares the signal; run() reads the recorded signals.
    }
}
```

The SDK fingerprints the predicate's source, so editing the closure changes
the fingerprint.

</TabItem>
<TabItem value="python" label="Python">

```python
from durable_workflow import workflow


@workflow.defn(name="orders.await-approval")
class AwaitApproval:
    def __init__(self) -> None:
        self.approved_by = None

    @workflow.signal("orders.approve")
    def approve(self, by: str) -> None:
        self.approved_by = by

    def run(self, ctx, order_id):
        approved = yield ctx.wait_condition(
            lambda: self.approved_by is not None,
            key="orders.approved",
            timeout=3600,
        )
        if not approved:
            return f"{order_id} timed out"
        return f"{order_id} approved by {self.approved_by}"
```

The SDK fingerprints the predicate's module, qualified name and source, so
editing the lambda changes the fingerprint.

</TabItem>
<TabItem value="rust" label="Rust">

```rust
use durable_workflow::{json, wait_condition, ConditionWaitResult, Worker};
use std::time::Duration;

pub fn register(worker: &mut Worker) -> durable_workflow::Result<()> {
    worker.register_workflow("orders.await-approval", |ctx, _input| async move {
        let signals = ctx.clone();
        let outcome = wait_condition!(
            ctx,
            "orders.approved",
            timeout: Duration::from_secs(3600),
            move || Ok(!signals.signals("orders.approve")?.is_empty()),
        )
        .await?;
        Ok(json!(match outcome {
            ConditionWaitResult::Satisfied => "approved",
            ConditionWaitResult::TimedOut => "timed out",
        }))
    });
    worker.declare_workflow_signals("orders.await-approval", &["orders.approve"])
}
```

`wait_condition!` fingerprints the call site's module path and the
predicate's tokens. To keep the identity stable across module moves, pass
`ConditionWaitOptions::new(key, identity)` to `ctx.wait_condition()` and
change the identity when the predicate changes.

</TabItem>
<TabItem value="typescript" label="TypeScript">

```ts title="await-approval.ts"
import { defineSignal, defineWorkflow } from '@durable-workflow/sdk/workflow';

export const approve = defineSignal<[by: string]>('orders.approve');

export const awaitApproval = defineWorkflow(
  'orders.await-approval',
  async (ctx, orderId: string) => {
    let approvedBy: string | null = null;
    ctx.setSignalHandler(approve, (by) => {
      approvedBy = by;
    });
    const approved = await ctx.condition('orders.approved', () => approvedBy !== null, { timeout: 3600 });
    return approved ? `${orderId} approved by ${approvedBy}` : `${orderId} timed out`;
  },
  { signals: [approve] },
);
```

The key identifies the wait, never the predicate's source. Pass a new
`revision` option when the predicate's meaning changes.

</TabItem>
</Tabs>

## Rules for predicates {#predicate-rules}

- Read only workflow state that came from durable inputs: arguments, signals,
  updates, and the results of activities and child workflows.
- Don't call activities, timers or other durable operations from a
  predicate, and don't read the clock, random values or external state in it.
- Give each logical wait its own stable key. Two waits can share a key, but a
  distinct key makes history and Waterline easier to read.
- Call condition waits from workflow code only, never from activities.

If a wait has a deadline, keep a worker running: a signal or update that arrives
in time can still lose. See [Signal + Timer](./signal+timer.md).

A condition wait with a timeout is the deadline form of a signal wait; see
[Signal + Timer](./signal+timer.md). To evolve a predicate across a
deployment, see [Versioning](./versioning.md).
