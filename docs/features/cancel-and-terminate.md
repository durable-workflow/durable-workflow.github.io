---
sidebar_position: 12
title: Cancel a Workflow
description: Let a running workflow clean up and stop, close it at once, or cancel only a part of it, in Go, PHP, Python, Rust and TypeScript.
tags:
  - cancellation
  - cleanup
  - cancellation-scopes
keywords:
  - cancel workflow
  - terminate workflow
  - cancellation scope
  - cleanup
---

import Tabs from '@theme/Tabs';
import TabItem from '@theme/TabItem';

# Cancel a Workflow {#cancel-and-terminate}

| You want | Use | The workflow's code |
| --- | --- | --- |
| Let it undo what it has done, then stop | [Cancel](#cancel) | Gets an error, and can clean up |
| Stop it now | [Terminate](#terminate) | Doesn't run again |
| Stop one part and go on | [A cancellation scope](#cancellation-scopes) | Goes on after the scope |

An activity that is already running learns of any of these at its next
[heartbeat](./heartbeats.md). What it has done in another system stays done.

## Cancel {#cancel}

| | Cancel a workflow |
| --- | --- |
| Go | `handle.Cancel(ctx, client.CancelOptions{Reason: "...", CleanupTimeout: 5 * time.Minute})` |
| PHP | `$client->workflowHandle($id)->cancel('...', 300)` |
| Python | `await client.get_workflow_handle(id).cancel(reason="...", cleanup_timeout_seconds=300)` |
| Rust | `handle.cancel(CancelOptions::new().reason("...").cleanup_timeout(Duration::from_secs(300))).await?` |
| TypeScript | `await client.handle(id).cancel('...', { cleanupTimeoutSeconds: 300 })` |
| CLI | `dw workflow:cancel <workflow-id> --reason=... --cleanup-timeout=300` |

Waterline has a button for it. The reason and the time limit are optional. Give a
reason: it's shown in the history.

The workflow gets the request as an error at the step it's waiting for. Catch it,
clean up, and raise it again. Each example releases the reserved stock when
shipping is cancelled:

<Tabs groupId="sdk-language">
<TabItem value="go" label="Go" default>

```go
package shipping

import (
	"errors"

	dw "go.durable-workflow.com/sdk"
	"go.durable-workflow.com/sdk/workflow"
)

type Order struct {
	ID string
}

var (
	ShipOrder    = dw.Activity[Order, string]("orders.ship")
	ReleaseStock = dw.Activity[Order, string]("inventory.release")
)

func shipOrder(ctx workflow.Context, order Order) (string, error) {
	result, err := workflow.CallActivity(ctx, ShipOrder, order)
	var cancelled *workflow.CancellationError
	if errors.As(err, &cancelled) {
		if _, cleanupErr := workflow.CallActivity(ctx, ReleaseStock, order); cleanupErr != nil {
			return "", cleanupErr
		}
		return "", err
	}
	return result, err
}
```

</TabItem>
<TabItem value="php" label="PHP">

```php
<?php

use DurableWorkflow\Attribute\Workflow;
use DurableWorkflow\Exception\WorkflowCancelled;
use DurableWorkflow\Worker\WorkflowContext;

final class ShipOrderWorkflow
{
    #[Workflow('orders.ship-order')]
    public function run(WorkflowContext $context, string $orderId): string
    {
        try {
            return $context->activity('orders.ship', [$orderId]);
        } catch (WorkflowCancelled $request) {
            $context->cancellationShield(
                static fn () => $context->activity('inventory.release', [$orderId]),
            );

            throw $request;
        }
    }
}
```

</TabItem>
<TabItem value="python" label="Python">

```python
from durable_workflow import workflow
from durable_workflow.errors import WorkflowCancelled


@workflow.defn(name="orders.ship-order")
class ShipOrder:
    def run(self, ctx, order_id):
        try:
            return (yield ctx.schedule_activity("orders.ship", [order_id]))
        except WorkflowCancelled:
            with ctx.cancellation_shield():
                yield ctx.schedule_activity("inventory.release", [order_id])
            raise
```

</TabItem>
<TabItem value="rust" label="Rust">

```rust
use durable_workflow::{json, Error, Worker};

pub fn register(worker: &mut Worker) {
    worker.register_workflow("orders.ship-order", |ctx, input| async move {
        let order_id = input.get(0).cloned().unwrap_or_default();
        match ctx.activity("orders.ship", json!([order_id.clone()])).await {
            Err(Error::CooperativeCancellationRequested(request)) => {
                let _shield = ctx.cancellation_shield()?;
                ctx.activity("inventory.release", json!([order_id])).await?;
                Err(Error::CooperativeCancellationRequested(request))
            }
            other => other,
        }
    });
}
```

</TabItem>
<TabItem value="typescript" label="TypeScript">

```ts title="ship-order.ts"
import { CancelledError, defineActivity, defineWorkflow } from '@durable-workflow/sdk/workflow';

const ship = defineActivity<[orderId: string], string>('orders.ship');
const releaseStock = defineActivity<[orderId: string], string>('inventory.release');

export const shipOrder = defineWorkflow('orders.ship-order', async (ctx, orderId: string) => {
  try {
    return await ctx.activity(ship, orderId);
  } catch (error) {
    if (error instanceof CancelledError) {
      await ctx.activity(releaseStock, orderId);
    }
    throw error;
  }
});
```

</TabItem>
</Tabs>

The workflow then ends as `cancelled`, whatever the cleanup returns. Until then it's
open, so `cancel` usually returns before the workflow has ended.

### What the cleanup can do {#cleanup-steps}

- **After a [cancellation scope](#cancellation-scopes), it needs a shield.** If the workflow
  is cancelled while it waits inside a scope, the next step after the scope gets the
  cancellation a second time. Without a shield, that is the first step of your cleanup, and
  it never starts. [See how to write it](#cleanup-around-scope).
- **It has a time limit,** 10 minutes unless you set another one, up to an hour. When
  it's over, the Server ends everything that's still open in the workflow, and closes it
  as `cancelled`, with the reason `cleanup_timed_out`. Cancelling a second time doesn't
  extend it. A child workflow that the cleanup has started follows its
  [parent-close policy](./child-workflows.md#parent-close-policy), and by default goes on.
- **It can use every step** that a workflow can use otherwise, apart from
  continue-as-new. That ends the workflow as `cancelled`, and no new run starts.
  After a [cancellation scope](#cancellation-scopes), don't use continue-as-new in the shield: a new run
  starts, and it receives the cancellation again.
- **If it fails,** the workflow still ends as `cancelled`, with the reason `cleanup_failed`.
  The error is in its last event, in Waterline and in the answer of the API. That's how you
  see, for example, that a refund was declined.

A [saga](./sagas.md) does its undo steps in this way by itself.
In Go, call the saga's `Compensate` in a shielded scope if the workflow uses a
cancellation scope.

### When there is no cleanup {#nothing-to-clean-up}

- **No worker is running.** The workflow stays open until the time limit is over. Its
  page in Waterline and the answer of `dw workflow:cancel` say until when.
  [Terminate](#terminate) it if you don't want to wait.
- **No worker has picked the workflow up yet,** or it's an activity that was started on
  its own. Then there is nothing to clean up, and it closes at once.
- **The workflow has more than 10,000 history events.** It can't take another step, so
  it closes at once and no cleanup runs. See
  [History budget](./continue-as-new.md#history-budget).

### What happens to a running activity {#activity-policies}

Each activity has a cancellation policy in its options:

- **`try_cancel` (default):** The activity is asked to stop. The workflow starts its cleanup at once.
- **`wait_cancellation_completed`:** The activity is asked to stop. The workflow waits until the activity has stopped, then starts its cleanup. The activity's own timeouts don't end this wait: if its worker has died, the workflow waits until its [time limit](#cleanup-steps) is over and closes without a cleanup. Use `try_cancel` if the cleanup has to run in any case.
- **`abandon`:** The activity goes on. If it's still waiting for a worker, it starts all the same. The workflow starts its cleanup at once.

A child workflow that the workflow waits for is cancelled too, unless it has the policy
`abandon`. See [Cancellation policy](./child-workflows.md#child-cancellation-policy).
In TypeScript, `abandon` is the default.

## Terminate {#terminate}

Terminate closes the workflow at once, with its open activities and timers. None of its
code runs any more, no `finally` and no undo step. It also ends a cleanup that is
running. The status is `terminated`.

| | Terminate a workflow |
| --- | --- |
| Go | `handle.Terminate(ctx, client.TerminationOptions{Reason: "..."})` |
| PHP | `$client->workflowHandle($id)->terminate('...')` |
| Python | `await client.get_workflow_handle(id).terminate(reason="...")` |
| Rust | `client.terminate_workflow(id, WorkflowCommandOptions::new().reason("..."))` |
| TypeScript | `await client.handle(id).terminate('...')` |
| CLI | `dw workflow:terminate <workflow-id> --reason=...` |

A workflow that has already ended answers `run_not_active`. What happens to its
child workflows depends on their
[parent-close policy](./child-workflows.md#parent-close-policy).

## Cancel only a part {#cancellation-scopes}

A scope holds a group of steps that you can cancel together while the workflow goes
on. This is the way to say "stop shipping, but finish the order".

| | Open a scope | Cancel it |
| --- | --- | --- |
| Go | `workflow.WithCancellationScope(ctx, opts, body)` | `scope.Cancel(ctx, workflow.ScopeCancelOptions{Reason: reason})` |
| PHP | `$context->cancellationScope($body)` | `$scope->cancel($reason)` |
| Python | `yield from ctx.cancellation_scope(body)` | `yield scope.cancel(reason)` |
| Rust | `ctx.cancellation_scope(false, body)` | `scope.cancel(Some(reason))?` |
| TypeScript | `ctx.cancellationScope(body)` | `scope.cancel(reason)` |

- The step the workflow is waiting for in the scope gets the cancellation as an
  error. Catch it outside the scope and go on.
- Start no new steps in a cancelled scope. Clean up after it.
- Child workflows in a cancelled scope have 30 seconds to clean up, unless you [give them more time](#scope-time-limit).
- Cancelling a scope also cancels the scopes inside it, except shielded ones.
- An update handler can cancel the scope the workflow is waiting in.

### The cleanup time of a scope {#scope-time-limit}

A cancelled scope has a cleanup time of 30 seconds. It starts when a worker takes up the
cancellation, so it doesn't matter how long no worker was running. It limits two things:

- **The cleanup of a child workflow in the scope.** After that time, the Server closes the
  child.
- **The wait for an activity with `wait_cancellation_completed`.** After that time, the
  workflow goes on, even if the activity hasn't stopped.

The steps of your own cleanup can take longer. If a child or an activity needs more time,
set it when you cancel the scope, up to an hour:

| | Cancel a scope with five minutes |
| --- | --- |
| Go | `scope.Cancel(ctx, workflow.ScopeCancelOptions{Reason: reason, CleanupTimeout: 5 * time.Minute})` |
| PHP | `$scope->cancel($reason, cleanupTimeoutSeconds: 300)` |
| Python | `yield scope.cancel(reason, cleanup_timeout_seconds=300)` |
| Rust | `scope.cancel_with_cleanup_timeout(Some(reason), Duration::from_secs(300))?` |
| TypeScript | `scope.cancel(reason, { cleanupTimeoutSeconds: 300 })` |

- **In TypeScript, leave the cancelled scope once a shield in it has ended,** with
  `return` or `throw`. If the code goes on in the scope, the cancellation arrives only
  after the next step there, even if you gave the scope more time.
- **If the workflow stands still after `CancellationScopeRequested`,** and its history has no
  `CancellationScopeDelivered` for the same scope, no worker has taken up the cancellation yet.

### When the whole workflow is cancelled inside a scope {#cleanup-around-scope}

Then two errors arrive: one at the step in the scope, and one at the next step after
it. **So a cleanup after the scope needs a shield.** Without one, the second error
stops the cleanup before it starts, and the workflow still reports its cleanup as
`completed`. With a shield, the cleanup runs:

<Tabs groupId="sdk-language">
<TabItem value="go" label="Go" default>

```go
package shipping

import (
	"errors"

	dw "go.durable-workflow.com/sdk"
	"go.durable-workflow.com/sdk/workflow"
)

type Order struct {
	ID string
}

var (
	ShipOrder    = dw.Activity[Order, string]("orders.ship")
	ReleaseStock = dw.Activity[Order, string]("inventory.release")
)

func shipOrder(ctx workflow.Context, order Order) (string, error) {
	var shipment string
	err := workflow.WithCancellationScope(ctx, workflow.CancellationScopeOptions{}, func(ctx workflow.Context, _ *workflow.CancellationScope) error {
		var err error
		shipment, err = workflow.CallActivity(ctx, ShipOrder, order)
		return err
	})
	var cancelled *workflow.CancellationError
	if errors.As(err, &cancelled) {
		shield := workflow.CancellationScopeOptions{Shielded: true}
		cleanupErr := workflow.WithCancellationScope(ctx, shield, func(ctx workflow.Context, _ *workflow.CancellationScope) error {
			_, err := workflow.CallActivity(ctx, ReleaseStock, order)
			return err
		})
		return "", errors.Join(err, cleanupErr)
	}
	return shipment, err
}
```

</TabItem>
<TabItem value="php" label="PHP">

```php
<?php

use DurableWorkflow\Attribute\Workflow;
use DurableWorkflow\Exception\WorkflowCancelled;
use DurableWorkflow\Worker\WorkflowContext;

final class ShipOrderWorkflow
{
    #[Workflow('orders.ship-order')]
    public function run(WorkflowContext $context, string $orderId): string
    {
        try {
            return $context->cancellationScope(
                static fn (): string => $context->activity('orders.ship', [$orderId]),
            );
        } catch (WorkflowCancelled $request) {
            $context->cancellationShield(
                static fn () => $context->activity('inventory.release', [$orderId]),
            );

            throw $request;
        }
    }
}
```

</TabItem>
<TabItem value="python" label="Python">

```python
from durable_workflow import workflow
from durable_workflow.errors import WorkflowCancelled


@workflow.defn(name="orders.ship-order")
class ShipOrder:
    def run(self, ctx, order_id):
        def ship():
            return (yield ctx.schedule_activity("orders.ship", [order_id]))

        try:
            return (yield from ctx.cancellation_scope(ship))
        except WorkflowCancelled:
            with ctx.cancellation_shield():
                yield ctx.schedule_activity("inventory.release", [order_id])
            raise
```

</TabItem>
<TabItem value="rust" label="Rust">

```rust
use durable_workflow::{json, Error, Worker};

pub fn register(worker: &mut Worker) {
    worker.register_workflow("orders.ship-order", |ctx, input| async move {
        let order_id = input.get(0).cloned().unwrap_or_default();
        let shipped = ctx
            .cancellation_scope(false, |scope| {
                let order_id = order_id.clone();
                async move { scope.activity("orders.ship", json!([order_id])).await }
            })
            .await;
        match shipped {
            Err(error @ Error::CancellationScopeRequested(_)) => {
                let _shield = ctx.cancellation_shield()?;
                ctx.activity("inventory.release", json!([order_id])).await?;
                Err(error)
            }
            other => other,
        }
    });
}
```

</TabItem>
<TabItem value="typescript" label="TypeScript">

```ts title="ship-order-scope.ts"
import { CancelledError, defineActivity, defineWorkflow } from '@durable-workflow/sdk/workflow';

const ship = defineActivity<[orderId: string], string>('orders.ship');
const releaseStock = defineActivity<[orderId: string], string>('inventory.release');

export const shipOrder = defineWorkflow('orders.ship-order', async (ctx, orderId: string) => {
  try {
    return await ctx.cancellationScope((scope) => scope.activity(ship, orderId));
  } catch (error) {
    if (error instanceof CancelledError) {
      await ctx.cancellationShield(() => ctx.activity(releaseStock, orderId));
    }
    throw error;
  }
});
```

In a shield inside a scope, start the steps with `ctx`, not with the scope. A step of the
scope is cancelled with it, also in a shield.

</TabItem>
</Tabs>

In Go, the shield is a second scope with `Shielded: true`.

### If a shield is already open {#open-shield}

If the workflow is cancelled while it's in a shield, for example while it undoes its steps
after a failure, the steps in the shield finish first. A step in the shield that no worker has started yet:

- **In Go,** can start at any time.
- **In PHP, Python, Rust and TypeScript,** waits until the workflow has answered the
  cancellation. That takes about two seconds, or until a worker is free for it.

If a step has to start at once there, put it into a shielded scope:

| | A shielded scope |
| --- | --- |
| PHP | `$context->cancellationScope($body, shieldParent: true)` |
| Python | `yield from ctx.cancellation_scope(body, shield_parent=True)` |
| Rust | `ctx.cancellation_scope(true, body).await` |
| TypeScript | `ctx.cancellationScope(body, { shieldParent: true })` |

## Look at a cancelled workflow {#status-and-history}

`dw debug workflow <workflow-id>` and Waterline show what was cancelled, which
activities confirmed it, and how the cleanup ended. In the history, look for
`CooperativeCancellationRequested` and `CooperativeCancellationDelivered`. If the
second one is missing, the cleanup never ran.

**A cancellation can come too late.** If the workflow completes or fails before it has been
given the cancellation, its own end counts: the run is `completed` with its result, or `failed`.
`dw workflow:describe <workflow-id>` then says when the cancellation was requested, and why.
