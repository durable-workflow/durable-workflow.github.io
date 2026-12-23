---
sidebar_position: 3
title: Start a Workflow
description: Start a workflow from Go, PHP, Python, Rust or TypeScript, choose its ID, and decide what happens when that ID is already in use.
tags:
  - client
  - workflow-id
keywords:
  - start workflow
  - workflow ID
  - run ID
  - duplicate start
---

import Tabs from '@theme/Tabs';
import TabItem from '@theme/TabItem';

# Start a Workflow {#starting-workflows}

A client asks the Server to start a workflow of a certain type on a task queue.
The call returns as soon as the Server has recorded it. No worker has to be
running yet.

## Example {#start-a-workflow}

Each example starts `orders.process` with the ID `order-1042`, and waits for the
result.

<Tabs groupId="sdk-language">
<TabItem value="go" label="Go" default>

```go
package orders

import (
	"context"
	"os"
	"time"

	dw "go.durable-workflow.com/sdk"
	"go.durable-workflow.com/sdk/client"
)

type Order struct {
	ID     string
	Amount int64
}

var ProcessOrder = dw.Workflow[Order, string]("orders.process")

func StartOrder(ctx context.Context) (string, error) {
	sdk, err := client.New(client.Config{
		Endpoint: os.Getenv("DURABLE_WORKFLOW_SERVER_URL"),
		Token:    os.Getenv("DURABLE_WORKFLOW_AUTH_TOKEN"),
	})
	if err != nil {
		return "", err
	}
	handle, err := client.Start(ctx, sdk, ProcessOrder, client.StartOptions{
		WorkflowID:       "order-1042",
		TaskQueue:        "orders",
		ExecutionTimeout: 24 * time.Hour,
		DuplicatePolicy:  client.DuplicatePolicyUseExisting,
		Memo:             map[string]any{"source": "checkout"},
	}, Order{ID: "1042", Amount: 1999})
	if err != nil {
		return "", err
	}
	return handle.Result(ctx)
}
```

</TabItem>
<TabItem value="php" label="PHP">

```php
<?php

use DurableWorkflow\Client;

$client = new Client(
    baseUri: getenv('DURABLE_WORKFLOW_SERVER_URL'),
    token: getenv('DURABLE_WORKFLOW_AUTH_TOKEN'),
);

$handle = $client->startWorkflow(
    workflowType: 'orders.process',
    workflowId: 'order-1042',
    taskQueue: 'orders',
    input: ['1042', 1999],
    executionTimeoutSeconds: 86400,
    duplicatePolicy: 'use-existing',
    memo: ['source' => 'checkout'],
);

$receipt = $handle->result(timeoutSeconds: 60);
```

</TabItem>
<TabItem value="python" label="Python">

```python
import asyncio
import os

from durable_workflow import Client


async def main():
    async with Client(
        os.environ["DURABLE_WORKFLOW_SERVER_URL"],
        token=os.environ["DURABLE_WORKFLOW_AUTH_TOKEN"],
    ) as client:
        handle = await client.start_workflow(
            workflow_type="orders.process",
            task_queue="orders",
            workflow_id="order-1042",
            input=["1042", 1999],
            execution_timeout_seconds=86400,
            duplicate_policy="use-existing",
            memo={"source": "checkout"},
        )
        receipt = await handle.result(timeout=60.0)
        print(receipt)


asyncio.run(main())
```

</TabItem>
<TabItem value="rust" label="Rust">

```rust
use durable_workflow::{
    json, Client, OpenRunPolicy, SearchAttributeUpdate, WorkflowResultOptions, WorkflowStartOptions,
};

#[tokio::main]
async fn main() -> Result<(), Box<dyn std::error::Error>> {
    let client = Client::builder(std::env::var("DURABLE_WORKFLOW_SERVER_URL")?)
        .token(std::env::var("DURABLE_WORKFLOW_AUTH_TOKEN").ok())
        .build()?;

    let receipt = client
        .start_workflow_with_duplicate_policy(
            "orders.process",
            "orders",
            "order-1042",
            WorkflowStartOptions::new()
                .execution_timeout_seconds(86_400)
                .memo("source", "checkout")
                .search_attributes(SearchAttributeUpdate::new().keyword("CustomerTier", "gold")?),
            OpenRunPolicy::UseExisting,
            json!(["1042", 1999]),
        )
        .await?;
    let result = receipt.workflow.result(WorkflowResultOptions::default()).await?;
    println!("{:?} {result}", receipt.outcome);
    Ok(())
}
```

</TabItem>
<TabItem value="typescript" label="TypeScript">

```ts title="start.ts"
import { Client } from '@durable-workflow/sdk/client';

const client = new Client({
  endpoint: process.env.DURABLE_WORKFLOW_SERVER_URL ?? 'http://localhost:8080',
  token: process.env.DURABLE_WORKFLOW_AUTH_TOKEN,
});

const handle = await client.start('orders.process', {
  workflowId: 'order-1042',
  taskQueue: 'orders',
  args: ['1042', 1999],
  executionTimeoutSeconds: 86_400,
  duplicatePolicy: 'use-existing',
  memo: { source: 'checkout' },
});
console.log(handle.startOutcome, await handle.result());
```

</TabItem>
</Tabs>

All five SDKs take a [memo](../features/memo.md),
[search attributes](../features/search-attributes.md), and
[time limits](../features/timeouts.md) for the whole workflow. To start a
workflow and send it a signal in one call, see
[Signals](../features/signals.md#signal-with-start).

## Choose a workflow ID {#choosing-a-caller-supplied-id}

Name the ID after the thing the workflow is about, such as `order-1042`. When
your program isn't sure whether a start went through, it can send the same start
again, and you don't get a second workflow.

- An ID has 1 to 128 characters: ASCII letters, digits, `.`, `_`, `-` and `:`.
- It's unique on the whole Server, not only in your namespace. If several
  applications share a Server, put a prefix in front.
- It isn't secret. It appears in Waterline, addresses, logs and exports. Don't put
  names, email addresses or tokens in it.

## When the ID is already in use {#duplicate-policy}

| Duplicate policy | A workflow with this ID is open | It has ended |
| --- | --- | --- |
| `fail` (default) | The start is refused. | The start is refused. |
| `use-existing` | You get the open workflow. Your new input is ignored. | The start is refused. |

A workflow ID isn't free again when the workflow has ended. Use a new one, such as
`order-1042-retry`.

The refusal says `instance_already_started`. In Python it's the exception
`WorkflowAlreadyStarted`. The other SDKs report the Server's reason in their usual
error.

## Workflow ID and run ID {#instance-ids-and-run-ids}

The workflow ID stays the same for the whole life of a workflow. One workflow can
have several runs, one after the other, because
[continue-as-new](../features/continue-as-new.md) ends a run and starts the next.
The Server gives each run its own run ID.

Signals, queries, updates and cancellation go to the newest run when you give only
the workflow ID. That's almost always what you want. Use a run ID to look at one
particular run.

A workflow and its activities can read both:

| SDK | In a workflow | In an activity |
| --- | --- | --- |
| Go | `ctx.WorkflowID()`, `ctx.RunID()` | `worker.ActivityInfoFromContext(ctx)` `.WorkflowID`, `.RunID` |
| PHP | `$context->workflowId`, `$context->runId` | `$context->workflowId`, `$context->runId` |
| Python | `ctx.workflow_id`, `ctx.run_id` | `activity.context().info` `.workflow_id`, `.run_id` |
| Rust | `ctx.workflow_identity()?` `.workflow_id`, `.run_id` | `ctx.workflow_id()`, `ctx.run_id()` |
| TypeScript | `ctx.workflowId`, `ctx.runId` | `ctx.info.workflowId`, `ctx.info.runId` |

## Other refusals {#what-the-server-records-and-refuses}

| Reason | What to do |
| --- | --- |
| `workflow_id_reserved_in_namespace` | Another namespace uses the ID. Choose another one. |
| `task_queue_draining` | All workers of the queue are about to stop. Start a new worker, or try again later. |
| `payload_too_large` | Pass an ID or a link in place of the data. See [Passing Data](./passing-data.md). |
| Status `422` | The answer names the field that is wrong. |
