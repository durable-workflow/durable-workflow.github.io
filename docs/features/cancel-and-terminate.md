---
sidebar_position: 12
title: Cancel a Workflow
description: Stop a running workflow at once, or let it clean up first, and cancel only a part of it, in Go, PHP, Python, Rust and TypeScript.
tags:
  - cancellation
  - cleanup
  - cancellation-scopes
keywords:
  - cancel workflow
  - terminate workflow
  - request cancellation
  - cancellation scope
  - cleanup
---

import Tabs from '@theme/Tabs';
import TabItem from '@theme/TabItem';

# Cancel a Workflow {#cancel-and-terminate}

| You want | Use | The workflow's code |
| --- | --- | --- |
| Let it undo what it has done, then stop | [Request cancellation](#request-cancellation) | Gets an error, and can clean up |
| Stop it now | [Cancel or terminate](#cancel-or-terminate) | Doesn't run again |
| Stop one part and go on | [A cancellation scope](#cancellation-scopes) | Goes on after the scope |

An activity that is already running learns of any of these at its next
[heartbeat](./heartbeats.md). What it has done in another system stays done.

## Request cancellation {#request-cancellation}

| SDK | Request from the client |
| --- | --- |
| Go | `handle.RequestCancellation(ctx, client.CancellationOptions{Reason: "...", CleanupTimeout: 5 * time.Minute})` |
| PHP | `$client->workflowHandle($id)->requestCancellation('...', 300)` |
| Python | `await client.get_workflow_handle(id).request_cancellation(reason="...", cleanup_timeout_seconds=300)` |
| Rust | `client.request_workflow_cancellation(id, CooperativeCancellationOptions::new().reason("...").cleanup_timeout_seconds(300))` |
| TypeScript | `await client.handle(id).requestCancellation('...', { cleanupTimeoutSeconds: 300 })` |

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

The workflow then ends as `cancelled`, whatever the cleanup returns.

**Turn it on in the workers.** Go and TypeScript workers can always do this. The
others need a setting:

| SDK | Setting |
| --- | --- |
| PHP | `enableCooperativeCancellation: true` for the worker. Run at least two worker processes, because one process does one task at a time. |
| Python | `capabilities=["cooperative_cancellation"]` for the worker |
| Rust | `.cooperative_cancellation(true)` on the worker |

### What the cleanup can do {#cleanup-steps}

- **It has a time limit,** 10 minutes unless you set another one, up to an hour. When
  it's over, the Server ends the workflow. Asking a second time doesn't extend it.
- **It can use** activities, local activities, timers, side effects, memos, search attributes,
  version markers and signals to other workflows.
- **It can't use** a new child workflow, a parallel group or a race, a wait for a signal or a
  condition, or a new scope. The Server refuses such a step, and the rest of the cleanup is
  lost. If your cleanup needs one, put the work into a scope and cancel the scope instead.

A [saga](./sagas.md) does its undo steps in this way by itself.

### What happens to a running activity {#activity-policies}

Each activity has a cancellation policy in its options:

| Policy | The activity | The workflow |
| --- | --- | --- |
| `try_cancel` (default) | Is asked to stop | Starts its cleanup at once |
| `wait_cancellation_completed` | Is asked to stop | Waits until the activity has stopped, then starts its cleanup |
| `abandon` | Goes on | Starts its cleanup at once |

Use `wait_cancellation_completed` only when every worker that runs this activity has
cooperative cancellation turned on. Otherwise nobody confirms the stop, and the
cleanup is lost. For child workflows, see
[their own policies](./child-workflows.md#child-cancellation-policy).

:::caution A race with a wait in it

A workflow that is waiting for a group or a race with a condition, a signal or a
child workflow in it doesn't get the request. The Server ends it without a cleanup
when the time limit is over.

To wait for a condition with a deadline, give the condition a
[time limit](./condition-waits.md#wait-with-a-time-limit) instead of racing it with a
timer. The request then arrives.

Instead of a group of conditions, wait for one condition that checks them all. Any other race
needs a scope around it, and the cleanup in a shield, as in
[the example below](#cleanup-around-scope). This works in PHP and Python, and in TypeScript without
child workflows. In Rust, a race with a condition can do it only until the workflow gets a signal.
Go has no races in a scope.

:::

## Cancel or terminate at once {#cancel-or-terminate}

Both end the workflow immediately, with its open activities and timers. None of its
code runs any more, no `finally` and no undo step. The difference is only the
status, `cancelled` or `terminated`.

<Tabs groupId="sdk-language">
<TabItem value="go" label="Go" default>

```go
package orders

import (
	"context"

	"go.durable-workflow.com/sdk/client"
)

func stopOrder(ctx context.Context, c *client.Client) error {
	handle, err := client.SelectWorkflow[any](ctx, c, "order-42")
	if err != nil {
		return err
	}
	_, err = handle.Cancel(ctx, client.CancelOptions{Reason: "Customer withdrew the order"})
	// or: _, err = handle.Terminate(ctx, client.TerminationOptions{Reason: "Duplicate order"})
	return err
}
```

</TabItem>
<TabItem value="php" label="PHP">

```php
<?php

use DurableWorkflow\Client;

function stopOrder(Client $client): void
{
    $handle = $client->workflowHandle('order-42');

    $handle->cancel('Customer withdrew the order');
    // or: $handle->terminate('Duplicate order');
}
```

</TabItem>
<TabItem value="python" label="Python">

```python
from durable_workflow import Client


async def stop_order(client: Client) -> None:
    handle = client.get_workflow_handle("order-42")
    await handle.cancel(reason="Customer withdrew the order")
    # or: await handle.terminate(reason="Duplicate order")
```

</TabItem>
<TabItem value="rust" label="Rust">

```rust
use durable_workflow::{Client, Result, WorkflowCommandOptions};

pub async fn stop_order(client: &Client) -> Result<()> {
    client
        .cancel_workflow(
            "order-42",
            WorkflowCommandOptions::new().reason("Customer withdrew the order"),
        )
        .await?;
    // or: client.terminate_workflow("order-42", WorkflowCommandOptions::new().reason("Duplicate order"))
    Ok(())
}
```

</TabItem>
<TabItem value="typescript" label="TypeScript">

```ts title="stop-order.ts"
import { Client } from '@durable-workflow/sdk/client';

export async function stopOrder(client: Client): Promise<void> {
  const handle = client.handle('order-42');
  await handle.cancel('Customer withdrew the order');
  // or: await handle.terminate('Duplicate order');
}
```

</TabItem>
</Tabs>

The CLI has `dw workflow:cancel` and `dw workflow:terminate`, and Waterline has
buttons for both. Give a reason. It's shown in the history.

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
- A cancelled scope has 30 seconds to finish. If your workers can be away for
  longer, give `cancel` a longer cleanup timeout. After that time, the workflow gets
  stuck.
- Cancelling a scope also cancels the scopes inside it, except shielded ones.
- An update handler can cancel the scope the workflow is waiting in.

**Before you use scopes,** turn cooperative cancellation on in every worker of the
task queue, as above. A worker that can't run scopes fails the task, and the
workflow waits for one that can.

### When the whole workflow is cancelled inside a scope {#cleanup-around-scope}

Then two errors arrive: one at the step in the scope, and one at the next step after
it. Without care, the second one interrupts your cleanup before it starts. A shield
holds it back:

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
		_, cleanupErr := workflow.CallActivity(ctx, ReleaseStock, order)
		var second *workflow.CancellationError
		if errors.As(cleanupErr, &second) && second.ScopeID == "" {
			// The run's own cancellation arrived before the call started. Make it again.
			_, cleanupErr = workflow.CallActivity(ctx, ReleaseStock, order)
		}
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

</TabItem>
</Tabs>

Go has no shield for this. The example makes the cleanup call a second time when the
first one is interrupted.

## Look at a cancelled workflow {#status-and-history}

`dw debug workflow <workflow-id>` and Waterline show what was cancelled, which
activities confirmed it, and how the cleanup ended. In the history, look for
`CooperativeCancellationRequested` and `CooperativeCancellationDelivered`. If the
second one is missing, the cleanup never ran.
