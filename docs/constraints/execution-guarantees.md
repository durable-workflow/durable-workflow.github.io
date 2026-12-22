---
sidebar_position: 3.5
title: Execution Guarantees and Idempotency
description: What the Durable Workflow Server guarantees about replay, retries, lease expiry, redelivery and exactly-once history, and the identifiers to deduplicate external effects with.
tags:
  - constraints
  - idempotency
  - retries
  - replay
keywords:
  - execution guarantees
  - idempotency
  - replay
  - redelivery
  - lease expiry
  - at least once
  - exactly once
---

import Tabs from '@theme/Tabs';
import TabItem from '@theme/TabItem';

# Execution Guarantees and Idempotency {#execution-guarantees-and-idempotency}

The Server draws a hard line between **workflow replay** and **activity
execution**:

- Workflow code is replayed from committed history and must be deterministic.
- Activity code performs side effects and **can run more than once**. The
  Server starts as many attempts as the activity's retry policy allows, and
  [one without a policy](../polyglot/activity-options.md#default-attempts).
- History records each committed workflow and activity outcome exactly once
  for its durable identifier, even when the transport delivered the work more
  than once.

These guarantees let a workflow survive worker restarts, lease expiry,
redelivery and rolling deployments without losing its place.

## Replay Is Not Retry {#replay-is-not-retry}

A workflow task rebuilds the run's state by replaying its committed history,
then decides what to do next. Replay runs the workflow function again, but it
does **not** run activities again, send signals again or repeat any effect
already recorded in history.

That is why workflow code must stay deterministic. Cross the durable boundary
with activities, [side effects](../features/side-effects.md), the SDK's
replay-safe helpers, and the values that signals, updates and activity
results deliver; see [Workflow Constraints](./workflow-constraints.md).

## An Activity Can Run More Than Once {#activity-execution-is-at-least-once}

Activities are the side-effecting part of the system, so the contract is
different:

- The Server leases each activity attempt to one worker at a time. If that
  worker is lost, the attempt is used up, and the activity runs again only if
  attempts remain.
- A worker can finish the external work, lose its lease and report late. The
  Server refuses that late report, but the external effect may already have
  happened.
- A retry creates a new attempt for the same logical activity execution.
- [Redriving](../failures-and-recovery.md#redrive) a failed run schedules the
  failed activity again, with a new activity execution ID.
- A [local activity](../features/local-activities.md#worker-loss-and-replay)
  can run again whatever its policy says, if its worker is lost before the
  Server records the workflow task.

**One attempt doesn't mean a certain outcome.** A worker can charge a card and
die before it reports back. Without a retry policy the workflow then sees a
failure, although the charge went through. So make every activity safe to
repeat, or make sure you can check what it did, whatever its policy.

See [Activity Constraints](./activity-constraints.md) for authoring guidance
and [Failures and Recovery](../failures-and-recovery.md) for how the Server
retries and recovers.

## What Is Exactly Once {#what-is-exactly-once}

The Server does **not** promise that a worker sees side-effecting work only
once. It does promise that committed history is authoritative and does not
repeat for the same durable identifier:

- A committed workflow task completion is recorded once. A second completion
  of the same task is refused.
- A committed outcome for an activity is recorded once. A report from an
  attempt that no longer holds the lease is refused.
- Replay reads those committed facts back and rebuilds the workflow state from
  them instead of running external work again.

That split is the core mental model:

- **Work can be delivered, and can run, more than once.**
- **Committed history is exactly once per durable identifier.**

## Lease Expiry and Redelivery {#lease-expiry-and-redelivery}

A claimed task carries a lease owner and an expiry time. If the worker dies,
the lease expires. What happens next depends on the task:

| Task | When its lease expires |
| --- | --- |
| Workflow task | The Server offers it again. Another worker replays the history and carries on. This uses no retries. |
| Activity with attempts left | The Server records `ActivityRetryScheduled` and schedules a new attempt after the backoff. |
| Activity with no attempts left | The Server records `ActivityFailed` with `failure_reason: lease_expired`. The workflow receives the failure, and the run fails if it doesn't handle it. |

An activity has
[one attempt by default](../polyglot/activity-options.md#default-attempts), so
without a retry policy, losing its worker fails it. A worker that deregisters
while it holds an activity has the same effect at once, with
`failure_reason: worker_deregistered`.

:::note Server 3.74.0 and earlier

If a worker restarts with the same `worker_id`, an activity it was running runs
again, whatever its retry policy says.

:::

:::note TypeScript SDK before 0.4.2

Upgrade to 0.4.7 or later. In 0.4.0 and earlier, a worker starts an activity
again if it is still running when the worker sends its heartbeat, every 10
seconds. In 0.4.1 and earlier, a running activity can also start again after its
worker had no contact with the Server for more than 30 seconds.

:::

A `worker_id` belongs to one live process. Two running processes that share an
ID interfere with each other's activities, so give each its own.

Delivering a workflow task again does not mean the Server forgot what was
committed. It means the Server is recovering from uncertainty at the worker or
the network.

When you see duplicate execution symptoms, ask two questions separately:

1. Did the external effect happen more than once?
2. Did history record more than one committed outcome for the same durable
   identifier?

Idempotent activity design solves the first. The second is the Server's
contract.

## Default Idempotency Surfaces {#default-idempotency-surfaces}

These identifiers are the stable places to deduplicate work:

| Identifier | What it names | Typical use |
| --- | --- | --- |
| `workflow_id` | One workflow instance | Duplicate-start handling and business-level identity; see [Workflow ID](../defining-workflows/workflow-id.md) |
| `run_id` | One run of that workflow | Selecting one run for describe, history, export or diagnostics |
| Signal and update `request_id` | One client command | Retrying a signal or update without delivering it twice; see [command keys](../polyglot/server-api-reference.md#command-keys) |
| `activity_execution_id` | One logical activity across all its retries in one run | The default idempotency key for an external effect |
| `activity_attempt_id` | One attempt of that activity | Correlation when a remote system must tell tries apart |
| `schedule_id` | One schedule | Deduplicating around schedule ownership and triggers |

When in doubt, use `activity_execution_id` as the idempotency key for an
external operation. It changes when you redrive a failed run, so use a key from
your own data, such as an order ID, if a redrive must not repeat the effect.
Use `activity_attempt_id` only when the external system must tell every attempt
apart.

### Activity identity in each SDK {#service-activity-identity}

Each SDK gives activity code the identity from the task it claimed. Keep the
execution ID across retries. When the Server omitted a field, the SDK reports
it as missing; never substitute a task, attempt or session ID. These values
are public metadata, not proof of a lease, and they don't make an external
effect exactly once. Downstream systems still need idempotent APIs, distinct
keys for different effects, and a way to reconcile outcomes.

| SDK | Execution ID | Owning workflow and run | Guide |
| --- | --- | --- | --- |
| Go | `worker.ActivityInfoFromContext(ctx)` `.ExecutionID` | `.WorkflowID`, `.RunID` | [Activities](../polyglot/go.md#activities) |
| PHP | `$context->activityExecutionId` | `$context->workflowId`, `$context->runId` | [Logical activity execution identity](../polyglot/php.md#activity-identity) |
| Python | `activity.context().info.activity_execution_id` | `.workflow_id`, `.run_id` | [Logical activity execution identity](../polyglot/python.md#activity-identity) |
| Rust | `ctx.activity_execution_id()` | `ctx.workflow_id()`, `ctx.run_id()` | [Stable activity identity](../polyglot/rust.md#activity-identity) |
| TypeScript | `ctx.info.activityExecutionId` | `ctx.info.workflowId`, `ctx.info.runId` | [Activities](../polyglot/typescript.md#activities) |

The TypeScript SDK also gives `ctx.info.idempotencyKey`, which stays the same
across retries and is `null` for a local activity. Each example passes the
execution ID to a payment API as its idempotency key.

<Tabs groupId="sdk-language">
<TabItem value="go" label="Go" default>

```go
package payments

import (
	"context"
	"errors"

	"go.durable-workflow.com/sdk/worker"
)

type Charge struct {
	OrderID string
	Amount  int64
}

type Gateway interface {
	Charge(ctx context.Context, charge Charge, idempotencyKey string) (string, error)
}

func chargeCard(gateway Gateway) func(context.Context, Charge) (string, error) {
	return func(ctx context.Context, charge Charge) (string, error) {
		info, ok := worker.ActivityInfoFromContext(ctx)
		if !ok || info.ExecutionID == "" {
			return "", errors.New("activity execution ID is missing")
		}
		return gateway.Charge(ctx, charge, info.ExecutionID)
	}
}
```

</TabItem>
<TabItem value="php" label="PHP">

```php
<?php

use DurableWorkflow\Attribute\Activity;
use DurableWorkflow\Worker\ActivityContext;

final class PaymentActivities
{
    public function __construct(private readonly PaymentGateway $gateway)
    {
    }

    #[Activity('payments.charge')]
    public function charge(ActivityContext $context, string $orderId, int $amount): string
    {
        $key = $context->activityExecutionId
            ?? throw new \RuntimeException('activity execution ID is missing');

        return $this->gateway->charge($orderId, $amount, idempotencyKey: $key);
    }
}
```

</TabItem>
<TabItem value="python" label="Python">

```python
from durable_workflow import activity

from .gateway import gateway


@activity.defn(name="payments.charge")
async def charge(order_id: str, amount: int) -> str:
    key = activity.context().info.activity_execution_id
    if key is None:
        raise RuntimeError("activity execution ID is missing")
    return await gateway.charge(order_id, amount, idempotency_key=key)
```

</TabItem>
<TabItem value="rust" label="Rust">

```rust
use durable_workflow::{ActivityError, Worker};

pub fn register(worker: &mut Worker) {
    worker.register_typed_activity_args(
        "payments.charge",
        |ctx, (order_id, amount): (String, u64)| async move {
            let key = ctx.activity_execution_id().ok_or_else(|| {
                ActivityError::new("MissingActivityIdentity", "activity execution ID is missing")
                    .non_retryable(true)
            })?;
            crate::gateway::charge(&order_id, amount, key).await
        },
    );
}
```

</TabItem>
<TabItem value="typescript" label="TypeScript">

```ts title="charge.ts"
import { implementActivity } from '@durable-workflow/sdk/worker';
import { defineActivity } from '@durable-workflow/sdk/workflow';

declare function chargeGateway(orderId: string, amount: number, idempotencyKey: string): Promise<string>;

export const charge = defineActivity<[orderId: string, amount: number], string>('payments.charge');

export const chargeActivity = implementActivity(charge, async (ctx, orderId, amount) => {
  return chargeGateway(orderId, amount, ctx.info.activityExecutionId);
});
```

</TabItem>
</Tabs>

## What Developers Must Make Idempotent {#what-developers-must-make-idempotent}

You do **not** need to make workflow replay idempotent. The SDK handles
replay by rebuilding state from committed history.

You **do** need to make external effects safe to repeat, including:

- payment or billing calls
- emails, texts and webhooks
- writes to another database or service
- file creation or upload
- any command that creates or changes state outside workflow history

Common approaches:

- Pass the remote API an idempotency key.
- Write to a target named by the workflow, such as a known object key.
- Use an upsert or a transaction keyed by a durable identifier.
- Make the action naturally repeatable, so the second call changes nothing.

## Operator Guidance {#operator-guidance}

When diagnosing a run in Waterline, the CLI or the Server logs:

- Treat a repeated activity attempt after lease expiry as expected when the
  retry policy allows it, until the recorded activity outcome shows otherwise.
- Treat an `ActivityFailed` with `failure_reason: lease_expired` as a lost
  worker, and check whether the external effect happened.
- Treat a refused late completion or failure as a race the Server resolved,
  not as proof that the remote effect never happened.
- Treat workflow-task replay as recovery, not as a workflow-level retry.
- Treat missing compatible workers, stuck leases or repeated repair as
  operational signals to investigate, not as a reason to expect the workflow
  to run side effects again.

The most important distinction is between **transport uncertainty** and
**durable outcome**. The Server reports both, so you can tell them apart.

## Related Guides {#related-guides}

- [Overview](./overview.md) introduces the workflow and activity split.
- [Workflow Constraints](./workflow-constraints.md) covers deterministic
  authoring rules.
- [Activity Constraints](./activity-constraints.md) covers side-effect safety
  and idempotency techniques.
- [Failures and Recovery](../failures-and-recovery.md) covers retries,
  timeout enforcement and repair.
- [Activity Execution Model](../features/activity-execution-model.md) explains
  how queued activities, local activities, worker sessions and sticky
  execution fit together.
- [Local Activities](../features/local-activities.md) explains local activity
  attempts, workflow-task heartbeats, retries and cold replay.
- [Sticky Execution](../features/sticky-execution.md) explains sticky replay
  caches and why cold replay remains the correctness fallback.
