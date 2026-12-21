---
sidebar_position: 6
title: Staged Patches
description: Deploy a workflow patch to every worker before any run takes the new branch, then activate, deprecate and remove it.
tags: [Go, PHP, Python, Rust, TypeScript, versioning, rollouts, operations]
keywords: [staged patches, staged workflow patches, rolling deploy, patched, deprecate patch, workflow versioning, activate patch]
---

import Tabs from '@theme/Tabs';
import TabItem from '@theme/TabItem';

# Staged Patches {#staged-patches}

A staged patch lets a deployment understand a workflow change before any run
takes it. You ship code that contains both branches, wait until every worker
on the task queue can replay the new branch, and then activate it with one
operator action.

This page covers service mode: a Native Server with Go, PHP, Python, Rust or
TypeScript workers. For change IDs, markers and the version-usage check, see
[Versioning](../features/versioning.md).

## Why stage a patch {#why-stage}

During a rolling deploy, old and new workers poll the same task queue. With an
ordinary `patched()` call, the first new worker to reach the change point
records the new branch. If an old worker takes that run's next task, it can't
replay a branch it doesn't have, so the task fails with a replay error. A
rollback has the same problem in reverse.

A staged patch removes that window:

- The new branch is chosen only after every live workflow worker on the queue
  declares that it supports the change.
- Activation is an explicit, audited operator step, separate from the deploy.
- A worker that can't replay a recorded patch releases the task to a
  compatible worker. The run stays open; it isn't sent to replay repair.

## Requirements {#requirements}

- A Native Server with `DW_WORKFLOW_TURN_ENROLLMENT=true` on every serving
  node. Support first shipped in Server 3.37.0. Upgrade the schema and every
  serving node before you turn enrollment on; see the Server's
  [staged workflow patches](https://github.com/durable-workflow/server/blob/3.53.0/docs/native-crate.md#staged-workflow-patches)
  notes.
- Workers that negotiate worker protocol 1.24 and declare their supported
  patch IDs. Support first shipped in Go SDK v0.3.0, PHP SDK 3.47.0, Python
  SDK 2.40.0, Rust SDK 5.8.0 and TypeScript SDK 0.4.0. The examples on this
  page use Go SDK v1.0.0, PHP SDK 3.52.0, Python SDK 2.44, Rust SDK 5.12.1 and
  TypeScript SDK 0.4.0.
- An `operator` or `admin` token for the stage and activate requests.

Only runs that use logical workflow turns can take a staged patch. A new run
enrolls when enrollment is on, at least one live workflow worker serves the
queue, and every live workflow worker on it supports workflow turns. A run
that starts on an empty or mixed queue keeps the older history format for its
whole life, and a staged patch always takes the legacy branch in it.

## Declare and branch {#declare-and-branch}

A change ID becomes a staged patch when the worker lists it in its supported
patch IDs. Keep both branches in the workflow and call `patched()` with the
same ID. Use the boolean `patched()` form, not `getVersion()`, because a
staged patch always uses the range `-1` to `1`.

<Tabs groupId="sdk-language">
<TabItem value="go" label="Go" default>

```go
package orders

import (
	dw "go.durable-workflow.com/sdk"
	"go.durable-workflow.com/sdk/worker"
	"go.durable-workflow.com/sdk/workflow"
)

const PricingPatch = "pricing-v2"

type Order struct {
	ID string
}

var (
	ProcessOrder = dw.Workflow[Order, string]("orders.process")
	PriceV1      = dw.Activity[Order, string]("orders.price-v1")
	PriceV2      = dw.Activity[Order, string]("orders.price-v2")
)

func processOrder(ctx workflow.Context, order Order) (string, error) {
	if workflow.Patched(ctx, PricingPatch) {
		return workflow.CallActivity(ctx, PriceV2, order)
	}
	return workflow.CallActivity(ctx, PriceV1, order)
}

func NewWorker(endpoint, token string) (*worker.Worker, error) {
	var registry worker.Registry
	if err := worker.RegisterWorkflow(&registry, ProcessOrder, processOrder); err != nil {
		return nil, err
	}
	return worker.New(&registry, worker.Config{
		Endpoint:          endpoint,
		Token:             token,
		TaskQueue:         "orders",
		SupportedPatchIDs: []string{PricingPatch},
	}), nil
}
```

</TabItem>
<TabItem value="php" label="PHP">

```php
<?php

use DurableWorkflow\Attribute\Workflow;
use DurableWorkflow\Client;
use DurableWorkflow\Worker;
use DurableWorkflow\Worker\WorkflowContext;

final class OrderWorkflow
{
    public const PRICING_PATCH = 'pricing-v2';

    #[Workflow('orders.process')]
    public function run(WorkflowContext $context, string $orderId): string
    {
        if ($context->patched(self::PRICING_PATCH)) {
            return $context->activity('orders.price-v2', [$orderId]);
        }

        return $context->activity('orders.price-v1', [$orderId]);
    }
}

$client = new Client(
    baseUri: getenv('DURABLE_WORKFLOW_SERVER_URL'),
    token: getenv('DURABLE_WORKFLOW_AUTH_TOKEN'),
);

Worker::create($client, 'orders', supportedPatchIds: [OrderWorkflow::PRICING_PATCH])
    ->register(OrderWorkflow::class)
    ->run();
```

</TabItem>
<TabItem value="python" label="Python">

```python
import asyncio
import os

from durable_workflow import Client, Worker, workflow

PRICING_PATCH = "pricing-v2"


@workflow.defn(name="orders.process")
class OrderWorkflow:
    def run(self, ctx, order_id):
        if (yield ctx.patched(PRICING_PATCH)):
            return (yield ctx.schedule_activity("orders.price-v2", [order_id]))
        return (yield ctx.schedule_activity("orders.price-v1", [order_id]))


async def main():
    async with Client(
        os.environ["DURABLE_WORKFLOW_SERVER_URL"],
        token=os.environ["DURABLE_WORKFLOW_AUTH_TOKEN"],
    ) as client:
        worker = Worker(
            client,
            task_queue="orders",
            workflows=[OrderWorkflow],
            supported_patch_ids=[PRICING_PATCH],
        )
        await worker.run()


asyncio.run(main())
```

</TabItem>
<TabItem value="rust" label="Rust">

```rust
use durable_workflow::{Client, Worker};

const PRICING_PATCH: &str = "pricing-v2";

#[tokio::main]
async fn main() -> Result<(), Box<dyn std::error::Error>> {
    let client = Client::builder(std::env::var("DURABLE_WORKFLOW_SERVER_URL")?)
        .token(std::env::var("DURABLE_WORKFLOW_AUTH_TOKEN").ok())
        .build()?;
    let mut worker = Worker::new(client, "orders").supported_patch_ids(&[PRICING_PATCH])?;
    worker.register_workflow("orders.process", |ctx, input| async move {
        if ctx.patched(PRICING_PATCH)? {
            ctx.activity("orders.price-v2", input).await
        } else {
            ctx.activity("orders.price-v1", input).await
        }
    });
    worker.run().await?;
    Ok(())
}
```

</TabItem>
<TabItem value="typescript" label="TypeScript">

```ts title="staged.ts"
import { Worker } from '@durable-workflow/sdk/worker';
import { defineActivity, defineWorkflow } from '@durable-workflow/sdk/workflow';

const PRICING_PATCH = 'pricing-v2';
const priceV1 = defineActivity<[orderId: string], string>('orders.price-v1');
const priceV2 = defineActivity<[orderId: string], string>('orders.price-v2');

const processOrder = defineWorkflow('orders.process', async (ctx, orderId: string) => {
  if (await ctx.patched(PRICING_PATCH)) {
    return ctx.activity(priceV2, orderId);
  }
  return ctx.activity(priceV1, orderId);
});

const worker = new Worker({
  endpoint: process.env.DURABLE_WORKFLOW_SERVER_URL ?? 'http://localhost:8080',
  token: process.env.DURABLE_WORKFLOW_AUTH_TOKEN,
  taskQueue: 'orders',
  workflows: [processOrder],
  supportedPatchIds: [PRICING_PATCH],
});

await worker.run();
```

</TabItem>
</Tabs>

Change IDs are compared exactly. They can't be empty or start or end with
whitespace or a NUL character. An empty list (`[]string{}` in Go) opts a worker
into workflow turns before it supports any patch. Leaving the option out keeps
ordinary registration. On a Server that doesn't negotiate staged patches, such as Native
before 3.37.0, a declared patch takes the legacy branch and records nothing.
PHP SDK releases before 3.52.1 fall back to ordinary `patched()` there
instead, so don't rely on a declared patch with them.

## Lifecycle {#lifecycle}

| Step | What you do | Queue state | A run reaching the change point for the first time |
| --- | --- | --- | --- |
| 1. Stage | Register the change ID on the queue. | `unready` | Takes the legacy branch and records nothing. |
| 2. Roll out | Deploy workers that declare the ID. Replace or stop the rest. | `unready` while any live worker lacks the ID, then `inactive` | `unready`: as above. `inactive`: records version `-1` and takes the legacy branch. |
| 3. Activate | Activate the change on the queue. | `active` | Records version `1` and takes the new branch. |
| 4. Deprecate | Replace `patched()` with `deprecatePatch()` and delete the legacy branch. | `active` | Records version `1`. |
| 5. Remove | Delete the call and the declaration once no history needs them. | | The change point no longer exists. |

At every step, a run that already has a decision keeps it:

- A recorded marker decides the branch on every replay, whatever the queue
  state is now. A run that recorded `-1` stays on the legacy branch after
  activation.
- A run whose committed history passed the change point without a marker took
  the legacy branch. Replay keeps it there, also after activation and when the
  run reaches the same change ID again.
- A run makes one decision per change ID. Later `patched()` calls with the
  same ID return the first answer.
- The queue state is frozen when a worker claims the task. A task claimed just
  before activation still decides as `inactive`; the next claim sees `active`.

### 1. Stage the change {#stage}

Staging registers the change ID for one namespace and task queue. Nothing
changes for any run yet.

```bash
curl -fsS -X POST "$DURABLE_WORKFLOW_SERVER_URL/api/task-queues/orders/staged-workflow-patches" \
  -H "Authorization: Bearer $DW_OPERATOR_TOKEN" \
  -H "X-Namespace: orders-prod" \
  -H "X-Durable-Workflow-Control-Plane-Version: 2" \
  -H "Content-Type: application/json" \
  -d '{"change_id": "pricing-v2"}'
```

The answer has an `outcome` of `staged`, or `already_staged` when you repeat
the request, and the patch with its `state`. The request is refused with
`409 workflow_turn_enrollment_disabled` while enrollment is off.

### 2. Roll out workers that declare it {#roll-out}

Deploy the build that contains both branches and declares the ID. Old and new
workers can run side by side. While any live workflow worker on the queue
lacks the ID, the patch stays `unready`, and new decisions take the legacy
branch without writing a marker.

Watch the state:

```bash
curl -fsS "$DURABLE_WORKFLOW_SERVER_URL/api/task-queues/orders/staged-workflow-patches" \
  -H "Authorization: Bearer $DW_OPERATOR_TOKEN" \
  -H "X-Namespace: orders-prod" \
  -H "X-Durable-Workflow-Control-Plane-Version: 2"
```

Each entry in `patches` has `change_id`, `state` (`unready`, `inactive` or
`active`), the permanent `active` flag, and who staged and activated it, and
when.

The patch becomes `inactive` when at least one live workflow worker serves the
queue and every live workflow worker declares the ID. Activity-only workers
don't count. A busy worker still counts. A worker that stopped without
deregistering counts until its heartbeat goes stale. While the patch is
`inactive`, a new decision records `-1`, so that run's legacy choice is
durable before anything is activated.

### 3. Activate {#activate}

```bash
curl -fsS -X POST "$DURABLE_WORKFLOW_SERVER_URL/api/task-queues/orders/staged-workflow-patches/activate" \
  -H "Authorization: Bearer $DW_OPERATOR_TOKEN" \
  -H "X-Namespace: orders-prod" \
  -H "X-Durable-Workflow-Control-Plane-Version: 2" \
  -H "Content-Type: application/json" \
  -d '{"change_id": "pricing-v2"}'
```

The Server checks readiness in the same transaction. It refuses with
`409 staged_workflow_patch_unready` if no workflow worker is live or any live
workflow worker lacks the ID, and with `404 staged_workflow_patch_not_found`
for an ID that wasn't staged. A repeat answers `already_active`.

After activation, new claims see `active`, and a run that reaches the change
point for the first time records `1` and takes the new branch. Activation is
permanent. The Server records the operator and the time.

### 4. Deprecate the legacy branch {#deprecate}

Before you delete the legacy branch, run the
[version-usage check](../features/versioning.md#check-version-usage) with a
minimum version of `1`:

```bash
dw workflow:version-usage orders.process pricing-v2 --min-version=1 --namespace=orders-prod
```

Continue only when **legacy** and **unknown** are both zero. Legacy counts open
runs that recorded `-1`. Unknown includes runs that took the legacy branch
without a marker, and runs that haven't reached the change point yet.

Then replace `patched()` with `deprecatePatch()` at the same place, with the
same ID, and delete the legacy branch. Keep the ID in the worker's supported
patch IDs: workers still need it to replay runs that recorded a marker.

<Tabs groupId="sdk-language">
<TabItem value="go" label="Go">

```go
func processOrder(ctx workflow.Context, order Order) (string, error) {
	workflow.DeprecatePatch(ctx, PricingPatch)
	return workflow.CallActivity(ctx, PriceV2, order)
}
```

</TabItem>
<TabItem value="php" label="PHP">

```php
#[Workflow('orders.process')]
public function run(WorkflowContext $context, string $orderId): string
{
    $context->deprecatePatch(self::PRICING_PATCH);

    return $context->activity('orders.price-v2', [$orderId]);
}
```

</TabItem>
<TabItem value="python" label="Python">

```python
@workflow.defn(name="orders.process")
class OrderWorkflow:
    def run(self, ctx, order_id):
        yield ctx.deprecate_patch(PRICING_PATCH)
        return (yield ctx.schedule_activity("orders.price-v2", [order_id]))
```

</TabItem>
<TabItem value="rust" label="Rust">

```rust
worker.register_workflow("orders.process", |ctx, input| async move {
    ctx.deprecate_patch(PRICING_PATCH)?;
    ctx.activity("orders.price-v2", input).await
});
```

</TabItem>
<TabItem value="typescript" label="TypeScript">

```ts title="staged-deprecated.ts"
import { defineActivity, defineWorkflow } from '@durable-workflow/sdk/workflow';

const PRICING_PATCH = 'pricing-v2';
const priceV2 = defineActivity<[orderId: string], string>('orders.price-v2');

export const processOrder = defineWorkflow('orders.process', async (ctx, orderId: string) => {
  await ctx.deprecatePatch(PRICING_PATCH);
  return ctx.activity(priceV2, orderId);
});
```

</TabItem>
</Tabs>

`deprecatePatch()` keeps the change point in the workflow, so recorded markers
still match a call. It returns no branch decision.

### 5. Remove the call {#remove}

Remove the `deprecatePatch()` call and the ID from the supported patch IDs only
when no open run and no history you still replay contains a marker for it. That
includes queries, offline replay tests and exported histories. A worker that
doesn't declare the ID releases any task whose history has a staged marker for
it. Most workflows can keep `deprecatePatch()` indefinitely.

The Server keeps the staged change on the queue. Don't reuse the change ID for
a different change.

## Roll back {#roll-back}

Keep workflow-turn support in every build you might roll back to. Runs that use
workflow turns need a worker that supports them. A rollback build that opts in
with an empty patch list can take ordinary work on the queue while a build that
declares the patch handles the runs that recorded it.

**Before activation.** Roll back freely. A live worker without the ID makes the
patch `unready` again, so new decisions take the legacy branch without a
marker. Runs that recorded `-1` need a worker that declares the ID. A worker
that lacks the ID releases such a task with the reason
`unsupported_workflow_patch`, and the task waits until a compatible worker
polls. Keep at least one worker that declares the ID until those runs finish.

**After activation.** Activation can't be undone. Rolling back workers that
lack the ID makes the patch `unready`: new decisions take the legacy branch
again, and runs that recorded `1` or `-1` still need a worker that declares the
ID. Once every live worker declares it again, new decisions take the new
branch, because the activation is still in force. Keep the legacy branch in
every build until you deprecate, since unready decisions still use it. If the
new branch itself is wrong, fix forward with a new change ID that you stage
and activate the same way.

**Stop enrolling new runs.** Setting `DW_WORKFLOW_TURN_ENROLLMENT=false` on the
serving nodes stops new runs from enrolling and refuses stage and activate
requests. Runs that start while it is off use the older history format, so
they take the legacy branch. Tracked runs keep their recorded decisions and
still need compatible workers.

A released task never becomes a replay failure. An actual history mismatch,
such as changed workflow code, still takes the normal
[replay failure and repair](../failures-and-recovery.md) path.

## Related {#related}

- [Versioning](../features/versioning.md): change IDs, markers and the
  version-usage check.
- [Worker compatibility and routing](./worker-compatibility-routing.md)
- [Worker build-ID rollout](./worker-build-id-rollout.md)
- [Staged workflow patch contract](https://github.com/durable-workflow/workflow/blob/main/docs/architecture/staged-workflow-patches.md)
