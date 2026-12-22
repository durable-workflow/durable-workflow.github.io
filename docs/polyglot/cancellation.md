---
title: Cooperative cancellation
description: Request bounded cleanup across a workflow, its children and its activities.
---

import Tabs from '@theme/Tabs';
import TabItem from '@theme/TabItem';

# Cooperative cancellation

Cooperative cancellation requires workers that explicitly enable cooperation. Check runtime
discovery and the SDK's capability support before using it.

## Request cleanup

Use `requestCancellation()` in the PHP SDK, `request_cancellation()` in Python
or Rust, or the Server's `request-cancellation` route. The run stays active while
workflow code handles the request and performs cleanup. Successful cleanup ends
the run as `Cancelled`.

```http
POST /api/workflows/{workflowId}/runs/{runId}/request-cancellation
X-Durable-Workflow-Control-Plane-Version: 2
Authorization: Bearer <operator-token>
X-Namespace: <namespace>
Content-Type: application/json

{"reason":"Order withdrawn","cleanup_timeout_seconds":300}
```

The selected run must still be current. A first accepted request returns HTTP
202. A duplicate returns HTTP 200 with the original request identity and deadline.
Changing the timeout on a duplicate does not extend the cleanup budget.

The immutable cancellation context exposes the request and root IDs, reason,
requester, source, original request time, deadline and ordered lineage. Workflow
code receives it at the recorded delivery boundary. Earlier completed calls
replay normally. The deterministic `deadline()` and `remaining()` helpers let
cleanup make the same decisions after a restart.

Existing `cancel()` closes a run immediately and does not resume workflow
cleanup. `terminate()` also closes it immediately, with a `Terminated` outcome.

## Give the cleanup enough time {#cleanup-time}

The time counts from the request. The Server's default is 600 seconds. If you set
your own, choose well over 60, as in the example above. In some SDK versions, a
shorter time can cost you the whole cleanup:

| SDK version | 60 seconds or less | More than 60 seconds |
| --- | --- | --- |
| Go v1.21.2 | The cleanup can be lost | The cleanup can start about 60 seconds late |
| PHP 3.63.3 | The cleanup can be lost | Not measured |
| Python 2.56.4 | The cleanup can be lost | The cleanup can be lost too |
| TypeScript 0.4.5 to 0.4.7 | The cleanup can be lost | The cleanup can start about 60 seconds late |
| TypeScript 0.1.1, 0.2.0 and 0.4.4 | The cleanup can be lost | The cleanup can be lost too |

These results were measured on Server 3.74.0. Go v1.21.3, PHP 3.64.0, Python 2.56.5,
Rust 6.9.2 and TypeScript 0.4.8 clean up within seconds. Other versions weren't
measured.

It happens when the request arrives while a workflow task is running, and the
task then ends in a wait for a signal, a condition, a child workflow, a group or
a selection. A task that ends in a wait for an activity or a timer isn't
affected. The Server refuses the task so that it can deliver the cancellation
first. These versions don't hand the refused task back properly. In the versions
where the cleanup only starts late, the run gets its next task when the lease
ends, after 60 seconds. In the others, it gets no further task, or each one
fails again. With PHP 3.64.0, Python 2.56.5 and Rust 6.9.2, the cleanup stops
after its first step if the refused task ended in a wait for a group or a
selection.

[Timeout cleanup](../features/timeouts.md#timeout-cleanup) with a short allowance
can lose the cleanup in the same way.

To find runs that lost their cleanup, look for closed runs that have a
`CooperativeCancellationRequested` event and no `CooperativeCancellationDelivered`.

## What cleanup can use {#cleanup-steps}

The cleanup of a cancelled run can use only some steps. Server 3.75.0 accepts
more of them than earlier versions:

| Step in the cleanup of a cancelled run | Server 3.75.0 | Server 3.74.0 and earlier |
| --- | --- | --- |
| Activity, local activity, timer, side effect | Works | Works |
| Waiting for a child workflow that was started before the request and isn't cancelled with the run | Works | Works |
| Memo, search attributes, version marker, signal to another workflow | Works | Refused |
| New cancellation scope, also a shielded one | Works until the run's own cancellation arrives, for example in the [cleanup after a scope](#cleanup-around-scope) | Refused |
| New child workflow | Refused | Refused |
| Parallel group or selection, for example an activity raced against a timer | Refused | Refused |
| Condition or signal wait | Refused | Refused |

**A refused step loses the rest of the cleanup.** The Server refuses every
attempt of the workflow task, so no later cleanup step runs. When the cleanup
time is over, it closes the run as `cancelled` with the cleanup outcome
`deadline_expired`.

To avoid that:

- **Run the steps one after the other.** If your SDK can start an activity
  without waiting for it, start several and then wait for each. They run at the
  same time without a group.
- **Set a timeout on the activity** instead of racing it against a timer.
- **Cancel a scope instead of the run** if the cleanup needs more. After a
  cancelled [scope](#cancellation-scopes), all these steps work. Do the work in
  a scope, and cancel the scope from a signal or update handler. The run then
  closes as completed, not as cancelled, unless the workflow fails it.

The same steps can come between the request and the workflow's next wait. Server
3.75.0 accepts them there. On 3.74.0 and earlier, a memo, search attributes, a
version marker, a signal to another workflow and a new scope are refused there,
and the workflow never receives the cancellation. To open a scope there, you also
need Go 1.21.3, Rust 6.9.3 or TypeScript 0.4.5, or a later version. PHP and
Python need no upgrade for it.

## Clean up around a scope {#cleanup-around-scope}

If a run is cancelled while the workflow waits in a
[cancellation scope](#cancellation-scopes), two cancellations arrive. The wait in
the scope receives the scope's cancellation. The next step outside the scope
receives the run's own. In all SDKs, a plain cleanup call after the scope is
therefore interrupted before it starts. If that error isn't caught, the rest of
the cleanup is skipped. The run still closes with the cleanup outcome
`completed`.

Hold the second cancellation back while you clean up. Each example releases
reserved stock when shipping is cancelled:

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

The Go SDK can't hold the second cancellation back. Make the first cleanup call
again if it returns a `*workflow.CancellationError` with an empty `ScopeID`. The
steps after it run normally.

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

Create the worker with `enableCooperativeCancellation: true`, and run at least two
worker processes. A PHP worker process does one task at a time, so a single one
can't start the cleanup before the activity ends.

A worker that is stopped, for example on a deployment, finishes its running activity
first. A second signal ends the activity at once, and so does the limit
`shutdownTimeoutSeconds`. That attempt then counts as failed, so give activities a
retry policy and make them safe to repeat.

Don't use local activities and cancellation scopes in the same PHP workflow. The
run gets stuck, and the local activity can run several times. Use a normal
activity instead.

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

Create the worker with `capabilities=["cooperative_cancellation"]`.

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

Build the worker with `.cooperative_cancellation(true)`, and keep the shield guard
alive for the cleanup calls.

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

`cancellationShield()` needs TypeScript 0.5.0 or later. With 0.4.8 or 0.4.9,
clean up with a [saga](../features/sagas.md) instead. With 0.4.5 to 0.4.7, a run
that is cancelled in a scope can get stuck until its cleanup time is over.

</TabItem>
</Tabs>

## Choose operation policies

| Policy | Child workflow | Remote activity | Local activity |
| --- | --- | --- | --- |
| TryCancel | Request child cleanup and continue parent cleanup | Request callback stop and continue workflow cleanup | Stop the supervised callback and continue cleanup |
| WaitCancellationCompleted | Wait for the child's recorded terminal outcome | Wait for the original callback's durable stop receipt | Join the original callback's durable stop receipt |
| Abandon | Leave the child independent | Leave the activity independent under its original finite total timeout | Rejected before admission |

Parent closure has a separate policy. `RequestCancellation` sends a cooperative
request with the original cancellation lineage and bounded deadline.
`RequestCancel` retains its legacy immediate cancellation behavior.

Each cooperating child inherits the root request identity and cleanup budget.
A child can receive a narrower deadline, but cannot enlarge that budget. An
abandoned operation has an independent lifetime and is outside that cleanup
join.

## Supervision and recovery

Cooperative workers observe cancellation independently of application activity
heartbeats. PHP uses supervised callback processes. Python supervises async and
synchronous callbacks. Rust supervises async callback futures. Detached work and
downstream services need their own cancellation and idempotency behavior.

Cleanup can use a cancellation shield to perform durable activities and timers;
see [what cleanup can use](#cleanup-steps). The shield preserves the original deadline. If a worker dies,
a replacement replays the same delivery boundary and completed cleanup calls
before resuming. Expiry or termination revokes remaining execution authority.

Saga compensation in the PHP, Python, Rust and TypeScript SDKs runs under a
shield automatically.

An old activity attempt cannot publish a result after it is fenced. Already
accepted external side effects still need application idempotency or
reconciliation.

## Cancellation scopes

A cancellation scope groups activities, timers and child workflows so that
workflow code can cancel them together while the run keeps going. Scopes need
a cooperative worker and a Server that advertises
`server_capabilities.cancellation_scopes` version 1: Native Server 3.58.0
and later. The SDKs read the capability when the worker registers.

:::warning Set up every worker of the queue first

Before you deploy a workflow with cancellation scopes, give all workers on its
task queue the same settings, with cooperative cancellation turned on. A worker
that can't run scopes fails the task that opens one and logs the reason. The
Server retries the task, and the run goes on when a worker takes it that can run
scopes.

This needs Go v1.22.0, PHP 3.65.2, Python 2.57.0, Rust 6.10.0 or TypeScript
0.5.2, or later. In earlier versions of Go, PHP, Python and Rust, the workflow
gets an error there, although nothing failed. A saga then runs its compensation,
and an error handler takes its error path.

:::

| | Go | PHP | Python | Rust |
| --- | --- | --- | --- | --- |
| Open a scope | `workflow.WithCancellationScope(ctx, opts, body)` | `$context->cancellationScope($body)` | `yield from ctx.cancellation_scope(body)` | `ctx.cancellation_scope(shield_parent, body)` or `ctx.open_cancellation_scope(shield_parent)` |
| Cancel it | `scope.Cancel(ctx, workflow.ScopeCancelOptions{Reason: reason})` | `$scope->cancel($reason)` | `yield scope.cancel(reason)` | `scope.cancel(Some(reason))?` |
| Shield it | `workflow.CancellationScopeOptions{Shielded: true}` | `shieldParent: true` | `shield_parent=True` | `shield_parent: true` |
| The waiting call receives | `*workflow.CancellationError` with `ScopeID` set | `WorkflowCancelled` with a `ScopedCancellationContext` | `CancellationScopeCancelled` | `Error::CancellationScopeRequested` |

- Activities, timers and child workflows started in the scope are its
  members. Cancelling the scope records a `request_scope_cancellation`
  command when the workflow task completes. Nothing is raised at that point.
  An optional cleanup timeout runs from 1 second to 1 hour, 30 seconds by
  default.
- On a later workflow task, the scope call that the workflow is waiting on
  receives the cancellation. The Server fences the scope's activities and
  timers and asks each child workflow to cancel under its cancellation
  policy. A child with `WaitCancellationCompleted` holds the delivery until it
  closes. Catch the scoped cancellation to continue after the scope.
- History records the request and its delivery, so replay raises the
  cancellation at the same call.
- Scopes nest. Cancelling a scope reaches its unshielded inner scopes. A
  shielded scope is reached neither by its parent's cancellation nor by run
  cancellation, so its members run to completion.
- After a scope's cancellation was delivered, no new step starts in the scope.
  Each further step there receives the same cancellation at once. A shielded step
  still runs: it belongs to the nearest enclosing scope that isn't cancelled, or
  to the run. So clean up after the scope, or in a shield. This needs Go v1.22.0,
  PHP 3.65.2, Python 2.57.0, Rust 6.10.0 or TypeScript 0.5.3, or later. In earlier
  versions of Go, PHP, Python and Rust, such a step can leave the run stuck.
- A loop that ignores the cancellation and keeps starting steps in the scope fails
  its workflow task after 1,000 of them. The error names the scope.
- Run cancellation still reaches every unshielded scope. On Server 3.75.0, a
  scope can also open after a run's cancellation is requested, until the
  workflow receives it. Unless the scope is shielded, it takes the request at
  once. On earlier Servers, no new scope opens after the request.
- Scopes belong to one run: a continued run starts with none.
- On Native 3.67.0 and later, a scoped activity can use `Abandon` in Go
  1.17.0, PHP 3.62.0, Python 2.54.0 and Rust 6.6.0, when the Server lists
  `abandon` in `cancellation_scopes.activity_cancellation_policies`. The
  scope's cancellation leaves the activity running until it finishes or its
  schedule-to-close timeout passes, and its result is recorded as usual. A
  later wait on it returns that result only if history recorded it before the
  scope's cancellation was delivered.
- On Native 3.63.0 and later, signal and condition waits join a scope in Go
  1.14.0, PHP 3.60.0, Python 2.51.0 and Rust 6.4.0. PHP and Python have no
  separate signal wait, so only their condition waits join. PHP workflows wait
  for signals through conditions over `signals()`. Go 1.13.0 also runs local
  activities in a scope, on Native's prepared path. Each SDK documents its own
  support.
- An update handler can cancel the scope the workflow is waiting in: in Go
  with `workflow.CurrentCancellationScope(ctx).Cancel`, in PHP 3.59.0 and
  later with `QueryContext::requestScopeCancellation()`, in Python 2.53.0 and
  later with `ctx.request_scope_cancellation()`, and in Rust 6.3.0 and later
  with `QueryContext::request_scope_cancellation`.

Against a Server without the capability, opening a scope fails with
`cancellation_scope_execution_not_supported` and nothing is recorded. The workflow
task fails with that error, and the workflow's code doesn't receive it. In versions
before Go v1.22.0, PHP 3.65.2, Python 2.57.0 and Rust 6.10.0, it does.

Each SDK documents its own limits. In Go, a scope's members run one at a
time, and `Parallel`, `All` and `Select` are refused inside a scope. In PHP,
the Server decides which members a selection can pair and lists them in
`selection_member_pairs`. On Native 3.67.0 and later, PHP 3.62.0 also pairs a
timer with a child workflow, a group of children or a condition wait. In
Python, a selection inside a scope pairs an activity with a timer, or a child
workflow with a condition wait. Python 2.54.0 on Native 3.67.0 and later also
pairs a timer with a child workflow, a group of children or a condition wait.
Before Native 3.63.0, a condition wait must be made before the scope opened,
and a selection member's handle doesn't receive the cancellation. In Rust, as
in PHP, the Server decides which members a selection can pair. Rust 6.6.0 on
Native 3.67.0 and later also pairs a timer with a child workflow, a group of
children or a condition wait. See the
[Go guide](/docs/polyglot/go#cancellation-scopes), the
[PHP](https://php.durable-workflow.com/),
[Python](https://python.durable-workflow.com/) and
[Rust](https://rust.durable-workflow.com/) SDK sites, and each SDK's README.

## Inspect the cascade

Run diagnostics expose `cancellation_cascade`, including the root request,
participating runs, activity attempts, policies, stop receipts, deadlines and
cleanup outcomes. The CLI and Waterline present the same view.

The lifecycle distinguishes `requested`, `delivered`, `cleaning_up`, `cancelled`,
`deadline_expired` and `terminated`. An incomplete view identifies what cannot
be verified rather than treating a missing receipt as proof of success.

A request against an incompatible active worker claim returns an explicit
capability refusal without recording a partial cancellation. Upgrading a
registration does not upgrade a claim that was already issued.

## Release boundary

Whole-run requests, child and activity policies, bounded shielded cleanup,
recovery and cascade inspection form the supported release.

[Cancellation scopes](#cancellation-scopes) need Native Server 3.58.0 or later
and an SDK release that includes them: Go v1.7.0, PHP 3.58.0, Python 2.50.0 or
Rust 6.1.0 and later.

See the [worker protocol specification](/platform-protocol-specs/worker-protocol-api.openapi.yaml)
for exact request, receipt and capability shapes. Language-specific authoring
guides live in the [Go guide](/docs/polyglot/go) and on the
[PHP](https://php.durable-workflow.com/),
[Python](https://python.durable-workflow.com/) and
[Rust](https://rust.durable-workflow.com/) SDK sites.
