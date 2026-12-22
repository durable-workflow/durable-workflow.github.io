---
sidebar_position: 16
title: Cancel and Terminate
description: Close a workflow run as cancelled or terminated, or request cooperative cleanup first, with the Durable Workflow Server's rules and the Go, PHP, Python, Rust and TypeScript SDK clients and workflow code.
tags:
  - cancellation
  - termination
  - workflows
keywords:
  - cancel workflow
  - terminate workflow
  - cooperative cancellation
---

import Tabs from '@theme/Tabs';
import TabItem from '@theme/TabItem';

# Cancel and Terminate {#cancel-and-terminate}

The Server offers three ways to stop a running workflow:

- **Cancel** closes the run at once with status `cancelled`.
- **Terminate** closes the run at once with status `terminated`.
- **Request cancellation** keeps the run open and lets workflow code run
  cleanup before the run closes as `cancelled`, within a cleanup deadline.

Cancel and terminate never resume workflow code: no catch block, `finally`
block or compensation runs. Use a cancellation request when the workflow must
undo work first.

## What the Server records {#what-the-server-records}

Cancel and terminate are durable commands on
`POST /api/workflows/{workflowId}/cancel` and `.../terminate`, which act on the
workflow's current run. An optional `reason`, at most 1,000 characters, is
stored with the command and the history events. When the Server accepts the
command, it closes the run in one transaction:

1. It records the command and a `CancelRequested` or `TerminateRequested`
   event with the reason.
2. It cancels the run's open workflow tasks, its open activities (with
   `ActivityCancelled`) and its pending timers (with `TimerCancelled`).
3. It records a failure with category `cancelled` or `terminated`, sets the
   run's status and closed reason to `cancelled` or `terminated`, and appends
   a terminal `WorkflowCancelled` or `WorkflowTerminated` event with the
   failure ID and the reason.
4. It closes pending updates, applies each open child's parent-close policy,
   and resolves the run's parent with `ChildRunCancelled` or
   `ChildRunTerminated`.

Cancelling an activity's execution doesn't undo what the activity already did
in another system. The activity's worker learns of it at its next heartbeat.

### When the Server refuses {#when-the-server-refuses}

| Case | Response |
| --- | --- |
| No workflow with that ID in the namespace | `404` with reason `instance_not_found` |
| The current run is already closed | `409` with `outcome: rejected_not_active` and `rejection_reason: run_not_active`; the rejection is still recorded as a command |
| A run-targeted command names a run that is no longer current | `409` with reason `historical_run_command_rejected` |
| The reason is longer than 1,000 characters | `422` with reason `invalid_cancellation_reason` |

### Target one run {#run-targeted-commands}

`POST /api/workflows/{workflowId}/runs/{runId}/cancel` and `.../terminate`
act only if `runId` is still the current run. Use them when a run may have
continued as new since you read its ID, so that the command never reaches a
newer run by accident.

## Cancel or terminate a run {#cancel-or-terminate}

Each example closes the current run of `order-42` with a reason.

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

A Go handle selects one run, so `Cancel` and `Terminate` are run-targeted:
`client.SelectWorkflow` resolves the current run, and `client.SelectRun` binds
a known run ID. Each returns a receipt with the command's `CommandID`.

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

Pass a run ID as the second argument of `workflowHandle()` and call
`cancelSelectedRun()` or `terminateSelectedRun()` to target that run.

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

`cancel_workflow_run` and `terminate_workflow_run` target one run.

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

Pass a run ID as the second argument of `client.handle()` to target that run.

</TabItem>
</Tabs>

The CLI has the same commands: `dw workflow:cancel` and `dw workflow:terminate`.

## Request cancellation with cleanup {#request-cancellation}

`POST /api/workflows/{workflowId}/runs/{runId}/request-cancellation` asks the
run to clean up and stop. The body takes a `reason` and a
`cleanup_timeout_seconds` from 1 to 3,600, 600 by default. The first request
returns `202`; a repeat returns `200` with the original request ID and
deadline, and doesn't extend it.

The run stays open. The Server delivers the request to workflow code at its
next durable wait, and until the run closes it accepts only cleanup
commands: activities, timers, local activities, side effects, and completing
or failing the workflow. Whether workflow code then returns, rethrows or
fails, the run closes as `cancelled`. If the cleanup deadline passes first,
the Server closes it as `cancelled` itself. A later cancel or terminate
still closes it at once.

The workers that run the workflow must support cooperative cancellation:
the Go, PHP, Python, Rust and TypeScript SDKs do, with PHP, Python and Rust
workers opting in. See [Cooperative Cancellation](../polyglot/cancellation.md)
for the capability, child and activity policies, and cancellation scopes.

| SDK | Request from the client |
| --- | --- |
| Go | `handle.RequestCancellation(ctx, client.CancellationOptions{Reason: "...", CleanupTimeout: 5 * time.Minute})` |
| PHP | `$client->workflowHandle($id)->requestCancellation('...', 300)` |
| Python | `await client.get_workflow_handle(id).request_cancellation(reason="...", cleanup_timeout_seconds=300)` |
| Rust | `client.request_workflow_cancellation(id, CooperativeCancellationOptions::new().reason("...").cleanup_timeout_seconds(300))` |
| TypeScript | `await client.handle(id).requestCancellation('...', { cleanupTimeoutSeconds: 300 })` |

## Protected cleanup after a cancellation request {#protected-cleanup}

Workflow code receives the request as an error at the durable call it is
waiting on. Catch it, run the cleanup, then rethrow it. Each example releases
reserved stock when shipping is cancelled.

Cleanup can't use every step. A parallel group, a new child workflow and some
others are refused, and the rest of the cleanup is lost. See
[What cleanup can use](../polyglot/cancellation.md#cleanup-steps).

If the run is cancelled while the workflow waits in a cancellation scope, a
plain cleanup call after the scope never starts. See
[Clean up around a scope](../polyglot/cancellation.md#cleanup-around-scope).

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

The `*workflow.CancellationError` carries the request ID, reason and cleanup
deadline. Durable calls after it run normally until the deadline.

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

Inside `cancellationShield()`, durable calls run instead of receiving the
request again. The worker must enable cooperative cancellation.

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

`WorkflowCancelled` derives from `BaseException`, so `except Exception`
doesn't catch it by accident.

</TabItem>
<TabItem value="rust" label="Rust">

```rust
use durable_workflow::{json, Error, Worker};

pub fn register(worker: &mut Worker) {
    worker.register_workflow("orders.ship-order", |ctx, input| async move {
        let order_id = input.get(0).cloned().unwrap_or_default();
        match ctx.activity("orders.ship", json!([order_id.clone()])).await {
            Err(Error::WorkflowCancellationRequested(request)) => {
                let _shield = ctx.cancellation_shield()?;
                ctx.activity("inventory.release", json!([order_id])).await?;
                Err(Error::WorkflowCancellationRequested(request))
            }
            other => other,
        }
    });
}
```

Keep the shield guard alive for the cleanup calls. The worker must be built
with `.cooperative_cancellation(true)`.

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

A run cancellation arrives as a `CancelledError` whose `scopeId` is
`'root'`, and `ctx.signal` aborts at the same time.

</TabItem>
</Tabs>

The cleanup deadline still applies inside a shield, and terminate and the
workflow timeouts still close the run. See [Sagas](./sagas.md) for
compensation and [Timeouts](./timeouts.md#timeout-cleanup) for cleanup that a
deadline starts.

## Status and history {#status-and-history}

Both outcomes count as failures in list filters; the raw status and closed
reason tell them apart:

| | Cancel | Terminate |
| --- | --- | --- |
| Run status and closed reason | `cancelled` | `terminated` |
| Status bucket | `failed` | `failed` |
| Failure category | `cancelled` | `terminated` |
| Workflow code runs first | No | No |
| Open activities and timers | Cancelled | Cancelled |
| History | `CancelRequested`, then `WorkflowCancelled` | `TerminateRequested`, then `WorkflowTerminated` |
| Parent sees | `ChildRunCancelled` | `ChildRunTerminated` |

A cancelled run's history looks like this:

```text
WorkflowStarted
... workflow progress ...
CancelRequested       reason, when supplied
ActivityCancelled     one per open activity
TimerCancelled        one per pending timer
WorkflowCancelled     failure_id, failure_category, closed_reason, reason
```

Waterline offers cancel and terminate on the run detail page and shows each
command with its reason and outcome. Reading the result of a cancelled or
terminated run raises the SDK's cancelled or terminated error; it doesn't
reopen the run.

If you run workflows with the embedded Laravel library, see
[Move a Laravel app to service mode](/docs/laravel-adoption/).
