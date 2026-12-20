---
sidebar_position: 7
title: Side Effects
description: Record a small nondeterministic value once in workflow history so that every replay sees the same value, in the Go, PHP, Python, Rust and TypeScript SDKs.
tags:
  - side-effects
  - determinism
  - history
keywords:
  - workflow side effect
  - nondeterministic value
  - replay-safe random
---

import Tabs from '@theme/Tabs';
import TabItem from '@theme/TabItem';

# Side Effects {#side-effects}

A side effect runs a short piece of nondeterministic code in the workflow and
records its result in history. On replay, the worker returns the recorded
value instead of running the code again, so the workflow takes the same
branch every time. Use it for small local values: a random token, a reading
of local configuration, or a wall-clock snapshot.

## What the Server records {#what-the-server-records}

The worker runs the callback and returns a `record_side_effect` command whose
`result` is the encoded value. The Server records a `SideEffectRecorded`
event with the result and the side effect's sequence in the run. The value
counts against the payload limits like any other payload; see
[Structural Limits](../constraints/structural-limits.md).

The callback runs on the worker, during a workflow task. Until the Server
accepts that task's completion, nothing is recorded. If the worker crashes or
the task fails before then, the next attempt runs the callback again and can
get a different value. Once the event is recorded, every replay, query and
update validator reads it and never runs the callback.

## Record a side effect {#record-a-side-effect}

Each example reads the deployment's checkout region once, when the run first
reaches that point, and passes it to an activity. A later change to the
environment doesn't change the region of runs that already recorded it.

<Tabs groupId="sdk-language">
<TabItem value="go" label="Go" default>

```go
package checkout

import (
	"os"

	dw "go.durable-workflow.com/sdk"
	"go.durable-workflow.com/sdk/workflow"
)

type Checkout struct {
	OrderID string
	Region  string
}

var Submit = dw.Activity[Checkout, string]("checkout.submit")

func checkout(ctx workflow.Context, input Checkout) (string, error) {
	region, err := workflow.SideEffect(ctx, func() (string, error) {
		return os.Getenv("CHECKOUT_REGION"), nil
	})
	if err != nil {
		return "", err
	}
	input.Region = region
	return workflow.CallActivity(ctx, Submit, input)
}
```

For random values, `workflow.RandomInt64` and `workflow.RandomUUID` record a
side effect for you.

</TabItem>
<TabItem value="php" label="PHP">

```php
<?php

use DurableWorkflow\Attribute\Workflow;
use DurableWorkflow\Worker\WorkflowContext;

final class CheckoutWorkflow
{
    #[Workflow('checkout.run')]
    public function run(WorkflowContext $context, string $orderId): string
    {
        $region = $context->sideEffect(
            static fn (): string => (string) getenv('CHECKOUT_REGION'),
        );

        return $context->activity('checkout.submit', [$orderId, $region]);
    }
}
```

</TabItem>
<TabItem value="python" label="Python">

```python
import os

from durable_workflow import workflow


@workflow.defn(name="checkout.run")
class Checkout:
    def run(self, ctx, order_id):
        region = yield ctx.side_effect(lambda: os.environ.get("CHECKOUT_REGION", ""))
        return (yield ctx.schedule_activity("checkout.submit", [order_id, region]))
```

For random values, `ctx.random()`, `ctx.uuid4()` and `ctx.uuid7()` are
seeded from the run and need no side effect.

</TabItem>
<TabItem value="rust" label="Rust">

```rust
use durable_workflow::{json, Worker};

pub fn register(worker: &mut Worker) {
    worker.register_workflow("checkout.run", |ctx, input| async move {
        let order_id = input.get(0).cloned().unwrap_or_default();
        let region: String =
            ctx.side_effect(|| std::env::var("CHECKOUT_REGION").unwrap_or_default())?;
        ctx.activity("checkout.submit", json!([order_id, region])).await
    });
}
```

`ctx.uuid_v4()` records a UUID as a side effect for you.

</TabItem>
<TabItem value="typescript" label="TypeScript">

```ts title="checkout.ts"
import { defineActivity, defineWorkflow } from '@durable-workflow/sdk/workflow';

const submit = defineActivity<[orderId: string, region: string], string>('checkout.submit');

export const checkout = defineWorkflow('checkout.run', async (ctx, orderId: string) => {
  const region = await ctx.sideEffect(() => process.env['CHECKOUT_REGION'] ?? '');
  return await ctx.activity(submit, orderId, region);
});
```

The callback must return its value synchronously.

</TabItem>
</Tabs>

## When to use an activity instead {#when-to-use-an-activity}

A side effect has no retry policy, no timeout and no heartbeat, and it holds
the workflow task while it runs. Use an [activity](../defining-workflows/activities.md)
for anything that can fail or takes time:

| Work | Use |
| --- | --- |
| Generate a random token or ID | A side effect, or the SDK's random helper |
| Read local configuration at decision time | A side effect |
| Call an external API | An activity |
| Write to a database or send a message | An activity |
| Compute something slow or that can throw | An activity |

## Rules for side effects {#side-effect-rules}

- **No external writes.** The callback can run more than once before its
  result is recorded, so it must not change anything outside the workflow.
- **No durable calls.** Don't start activities, timers, child workflows or
  waits inside the callback.
- **Small values.** The result is stored in history and read on every replay.
- **Frozen on purpose.** The recorded value never changes for that run. To
  follow a value that changes over the run's lifetime, use a signal or an
  activity.

[Workflow Constraints](../constraints/workflow-constraints.md) lists each
SDK's replay-safe helpers for time, random values and IDs.
