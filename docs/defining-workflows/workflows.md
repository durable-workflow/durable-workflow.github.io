---
sidebar_position: 1
title: Workflows
description: Define a workflow type in the Go, PHP, Python, Rust or TypeScript SDK, register it on a worker, and keep its code replay-safe for the Durable Workflow Server.
tags:
  - authoring
  - workflows
  - determinism
keywords:
  - durable workflow definition
  - workflow type name
  - deterministic workflow code
---

import Tabs from '@theme/Tabs';
import TabItem from '@theme/TabItem';

# Workflows {#workflows}

A workflow is durable orchestration code. You write it in any of the Go, PHP,
Python, Rust or TypeScript SDKs and run it on your own worker. The
self-hosted Server never runs workflow code. It stores each run's history,
hands workflow tasks to workers that poll the run's task queue, and records
the commands those workers send back.

## What the Server records {#what-the-server-records}

- **A type name.** Every workflow is registered and started under a string
  type name of 1 to 255 bytes, such as `orders.process`. History stores this
  name, never a class, function or module path. A workflow written in one
  SDK can therefore be started, or called as a child, from any other SDK by
  the same name.
- **A run's history.** Starting a workflow records a `WorkflowStarted` event
  with the type, the task queue and the encoded input, and creates the first
  workflow task. Each workflow task the worker completes adds the commands
  it returned, such as scheduling an activity or starting a timer, as typed
  history events.
- **Workflow tasks, not workflow code.** A workflow task carries the run's
  history. The worker replays the workflow function against that history up
  to its next durable call, then returns the new commands. When an activity
  finishes or a timer fires, the Server creates the next workflow task, and
  any worker on the queue that registers the type can take it.

The Server refuses a workflow-task completion that breaks its rules, for
example one that is too large or that would exceed a
[structural limit](../constraints/structural-limits.md). A refused completion
records nothing.

## Define and register a workflow {#define-and-register}

Each example defines an `orders.process` workflow that calls an
`orders.charge` activity, then registers both on a worker that polls the
`orders` task queue. The worker connects to the Server with the
[shared environment variables](../polyglot/sdk-environment.md).

<Tabs groupId="sdk-language">
<TabItem value="go" label="Go" default>

A Go workflow is a function that takes a `workflow.Context` and one input
struct. A typed reference binds the wire name to the Go types.

```go
package orders

import (
	"context"
	"os"

	dw "go.durable-workflow.com/sdk"
	"go.durable-workflow.com/sdk/worker"
	"go.durable-workflow.com/sdk/workflow"
)

type Order struct {
	ID     string
	Amount int64
}

var (
	ProcessOrder = dw.Workflow[Order, string]("orders.process")
	Charge       = dw.Activity[Order, string]("orders.charge")
)

func processOrder(ctx workflow.Context, order Order) (string, error) {
	return workflow.CallActivity(ctx, Charge, order)
}

func charge(_ context.Context, order Order) (string, error) {
	return "receipt-" + order.ID, nil
}

func Run(ctx context.Context) error {
	var registry worker.Registry
	if err := worker.RegisterWorkflow(&registry, ProcessOrder, processOrder); err != nil {
		return err
	}
	if err := worker.RegisterActivity(&registry, Charge, charge); err != nil {
		return err
	}
	w := worker.New(&registry, worker.Config{
		Endpoint:  os.Getenv("DURABLE_WORKFLOW_SERVER_URL"),
		Token:     os.Getenv("DURABLE_WORKFLOW_AUTH_TOKEN"),
		TaskQueue: "orders",
	})
	return w.Run(ctx)
}
```

See [Workflows](https://go.durable-workflow.com/sdk/workflow/) in the Go documentation.

</TabItem>
<TabItem value="php" label="PHP">

A PHP workflow is a method marked with `#[Workflow]`. Its first parameter is
the `WorkflowContext`; the remaining parameters receive the workflow's
arguments in order.

```php
<?php

use DurableWorkflow\Attribute\Activity;
use DurableWorkflow\Attribute\Workflow;
use DurableWorkflow\Client;
use DurableWorkflow\Worker;
use DurableWorkflow\Worker\ActivityContext;
use DurableWorkflow\Worker\WorkflowContext;

final class OrderWorkflow
{
    #[Workflow('orders.process')]
    public function run(WorkflowContext $context, string $orderId, int $amount): string
    {
        return $context->activity('orders.charge', [$orderId, $amount]);
    }
}

final class OrderActivities
{
    #[Activity('orders.charge')]
    public function charge(ActivityContext $context, string $orderId, int $amount): string
    {
        return "receipt-{$orderId}";
    }
}

$client = new Client(
    baseUri: getenv('DURABLE_WORKFLOW_SERVER_URL'),
    token: getenv('DURABLE_WORKFLOW_AUTH_TOKEN'),
);

Worker::create($client, 'orders')
    ->register(OrderWorkflow::class, OrderActivities::class)
    ->run();
```

`Worker::registerWorkflow()` and `registerActivity()` register a callable
under a type name instead. See the PHP
documentation for [Laravel](https://php.durable-workflow.com/frameworks/laravel/#choose-an-explicit-list-of-classes) and [Symfony](https://php.durable-workflow.com/frameworks/symfony/).

</TabItem>
<TabItem value="python" label="Python">

A Python workflow is a class decorated with `@workflow.defn`. Its `run`
method is a generator: it yields each durable command and receives the
command's result.

```python
import asyncio
import os

from durable_workflow import Client, Worker, activity, workflow


@workflow.defn(name="orders.process")
class OrderWorkflow:
    def run(self, ctx, order_id, amount):
        return (yield ctx.schedule_activity("orders.charge", [order_id, amount]))


@activity.defn(name="orders.charge")
async def charge(order_id: str, amount: int) -> str:
    return f"receipt-{order_id}"


async def main():
    async with Client(
        os.environ["DURABLE_WORKFLOW_SERVER_URL"],
        token=os.environ["DURABLE_WORKFLOW_AUTH_TOKEN"],
    ) as client:
        worker = Worker(
            client,
            task_queue="orders",
            workflows=[OrderWorkflow],
            activities=[charge],
        )
        await worker.run()


asyncio.run(main())
```

`async def run` is not supported. See
[Defining Workflows](https://python.durable-workflow.com/guides/workflows/) in the Python
SDK documentation.

</TabItem>
<TabItem value="rust" label="Rust">

A Rust workflow is an async closure registered under its type name. It
receives a `WorkflowContext` and the workflow's arguments as a JSON array.

```rust
use durable_workflow::{json, Client, Worker};

#[tokio::main]
async fn main() -> Result<(), Box<dyn std::error::Error>> {
    let client = Client::builder(std::env::var("DURABLE_WORKFLOW_SERVER_URL")?)
        .token(std::env::var("DURABLE_WORKFLOW_AUTH_TOKEN").ok())
        .build()?;
    let mut worker = Worker::new(client, "orders");

    worker.register_workflow("orders.process", |ctx, input| async move {
        ctx.activity("orders.charge", input).await
    });
    worker.register_activity("orders.charge", |_ctx, arguments| async move {
        let order_id = arguments.get(0).and_then(|value| value.as_str()).unwrap_or_default();
        Ok(json!(format!("receipt-{order_id}")))
    });

    worker.run().await?;
    Ok(())
}
```

`Worker::register_typed_workflow` and `register_typed_activity_args` decode
arguments into Rust types. See the [Rust documentation](https://rust.durable-workflow.com/durable_workflow/guide/activities/index.html#more-than-one-argument).

</TabItem>
<TabItem value="typescript" label="TypeScript">

A TypeScript workflow is an `async` function that takes a `WorkflowContext`
and the workflow's arguments. `defineWorkflow` gives it a wire name.

```ts title="workflows.ts"
import { defineActivity, defineWorkflow } from '@durable-workflow/sdk/workflow';

export const charge = defineActivity<[orderId: string, amount: number], string>('orders.charge');

export const processOrder = defineWorkflow('orders.process', async (ctx, orderId: string, amount: number) => {
  return ctx.activity(charge, orderId, amount);
});
```

```ts title="worker.ts"
import { implementActivity, Worker } from '@durable-workflow/sdk/worker';
import { charge, processOrder } from './workflows.ts';

const worker = new Worker({
  endpoint: process.env.DURABLE_WORKFLOW_SERVER_URL ?? 'http://localhost:8080',
  token: process.env.DURABLE_WORKFLOW_AUTH_TOKEN,
  taskQueue: 'orders',
  workflows: [processOrder],
  activities: [implementActivity(charge, (_ctx, orderId, _amount) => `receipt-${orderId}`)],
});

await worker.run();
```

See [Define workflows and activities](../polyglot/typescript.md#define) in the
TypeScript SDK guide.

</TabItem>
</Tabs>

A worker registers the type names it serves when it starts. A run waits on
its task queue until a worker that registers its type polls that queue.

## Keep workflow code replay-safe {#replay-safe}

The worker replays a workflow from the start of its history on every workflow
task, and any worker can take the next task. Workflow code must therefore make
the same durable calls in the same order every time it sees the same history:

- Call external systems from [activities](./activities.md), not from the
  workflow.
- Wait with the SDK's durable timers and condition waits, not with the
  language's sleep.
- Read time, random values and IDs through the SDK's replay-safe helpers or a
  [side effect](../features/side-effects.md).

[Workflow Constraints](../constraints/workflow-constraints.md) lists the rules
and helpers for each SDK, and [How It Works](../how-it-works.md) shows a run
from start to finish.

If you run workflows with the embedded Laravel library, see
[Move from the Laravel package](/docs/laravel-adoption/).
