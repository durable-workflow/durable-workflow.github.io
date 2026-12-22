---
sidebar_position: 3
title: Starting Workflows
description: Start a workflow on the Durable Workflow Server from the Go, PHP, Python, Rust or TypeScript client, with a workflow ID, task queue, arguments, duplicate policy, memo, search attributes and timeouts.
tags:
  - authoring
  - workflow-start
  - visibility
keywords:
  - start workflow
  - workflow duplicate policy
  - durable workflow start options
---

import Tabs from '@theme/Tabs';
import TabItem from '@theme/TabItem';

# Starting Workflows {#starting-workflows}

A client starts a workflow by asking the Server to create a run of a
registered workflow type on a task queue. The start returns as soon as the
Server has recorded the run. It does not wait for a worker. Any worker that
polls the queue and registers the type runs the workflow.

## What the Server records and refuses {#what-the-server-records-and-refuses}

A start is `POST /api/workflows` on the
[control plane](../polyglot/server-api-reference.md#workflow-control-plane).
When it is accepted, the Server, in one transaction:

- reserves the workflow ID in the namespace, or generates one when the
  request names none;
- creates the first run with a new run ID and status `pending`;
- records the start command and the `StartAccepted` and `WorkflowStarted`
  history events, with the type, task queue, encoded arguments, memo, search
  attributes and deadlines;
- creates the first workflow task on the task queue.

The response carries `workflow_id`, `run_id` and an `outcome`: `started_new`,
or `returned_existing_active` when the duplicate policy returned a run that
was already open.

The Server refuses a start and creates no run when:

| Refusal | Status and `reason` |
| --- | --- |
| The workflow ID is already in use and the [duplicate policy](#duplicate-policy) refuses the start. | `409`, `instance_already_started`. The refusal is also recorded as a `StartRejected` event on the existing run. |
| The workflow ID is reserved in another namespace. | `409`, `workflow_id_reserved_in_namespace` |
| Every live worker on the task queue is draining. | `409`, `task_queue_draining` |
| A field is invalid, for example a workflow ID that breaks the [ID rules](./workflow-id.md#user-defined-instance-ids), an unknown duplicate policy or a search attribute value that does not match its registered type. | `422` with the failing fields |
| The request body is larger than the payload limit. | `413`, `payload_too_large` |

## Duplicate policy {#duplicate-policy}

`duplicate_policy` decides what happens when the workflow ID is already in
use. Both policies create a run when the ID is unused.

| Policy | The ID has an open run | The ID's run has closed |
| --- | --- | --- |
| `fail` (default) | Refuse the start. | Refuse the start. |
| `use-existing` | Return the open run without starting another. Its original arguments stay in effect. | Refuse the start. |

Neither policy reopens a closed run or replaces a run. Use a new workflow ID
for a new execution.

The Server records such a start on the existing run: a refused one as
[`StartRejected`](../polyglot/history-events.md#startrejected), and one that
`use-existing` answers with the open run as a second
[`StartAccepted`](../polyglot/history-events.md#startaccepted). Neither gives the
run a workflow task.

:::note TypeScript SDK before 0.4.6

Upgrade to 0.4.7 or later. In 0.4.5 and earlier, a refused start stops the open
run: its workflow tasks fail from then on. Until you upgrade, use
`use-existing`, which doesn't refuse the start while the run is open.

After the upgrade, runs that stopped while they waited go on by themselves. Runs
whose workflow task was running when the start was refused also need
`handle.repair()`.

:::

## Start a workflow {#start-a-workflow}

Each example starts `orders.process` with the workflow ID `order-1042` on the
`orders` task queue, then waits for the result.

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

`client.StartOptions` also takes `RunTimeout` and `SearchAttributes`, and
`handle.StartOutcome` reports whether the start created a run or returned an
open one. A refused start returns a `*client.Error` whose `Code` is the
Server's `reason`. `sdk.StartNamed` starts a workflow by
name with positional arguments. See
[Start options](../polyglot/go.md#start-options) in the Go SDK guide.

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

`startWorkflow()` also takes `runTimeoutSeconds` and `searchAttributes`. A
refused start throws a `ServerException` whose `reason` is the Server's
reason. See [Start and inspect a workflow](../polyglot/php.md#start-and-inspect-a-workflow).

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

`start_workflow()` also takes `run_timeout_seconds` and `search_attributes`.
A refused duplicate start raises `WorkflowAlreadyStarted`. See
[Workflow Operations](../polyglot/python.md#workflow-operations).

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

`Client::start_workflow` starts with the Server's default `fail` policy, and
`start_workflow_with_options` adds the execution and run timeouts, the memo
and search attributes. A search-attribute delete is refused before the start
is sent. A refused start returns `Error::Http` with status `409`. See
[Start with server-enforced workflow timeouts](../polyglot/rust.md#start-with-server-enforced-workflow-timeouts).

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

`client.start()` takes a `defineWorkflow` reference or a type name, and also
`runTimeoutSeconds`, `businessKey` and `searchAttributes`. A refused start
throws a `ServerError` whose `reason` is the Server's reason. See
[Start a workflow with the client](../polyglot/typescript.md#client).

</TabItem>
</Tabs>

## Start options by SDK {#start-options-by-sdk}

| Start field | Go | PHP | Python | Rust | TypeScript |
| --- | --- | --- | --- | --- | --- |
| `workflow_id`, `task_queue`, arguments | Yes | Yes | Yes | Yes | Yes |
| `duplicate_policy` | Yes | Yes | Yes | Yes | Yes |
| `execution_timeout_seconds`, `run_timeout_seconds` | Yes | Yes | Yes | Yes | Yes |
| `memo` | Yes | Yes | Yes | Yes | Yes |
| `search_attributes` | Yes | Yes | Yes | Yes | Yes |
| `business_key` | No | No | No | No | Yes |

Every SDK client requires a workflow ID. A direct HTTP caller can omit it and
read the generated ID from the response. See [Workflow ID](./workflow-id.md)
for how to choose one, [Passing Data](./passing-data.md) for arguments, and
[Timeouts](../features/timeouts.md), [Memo](../features/memo.md) and
[Search Attributes](../features/search-attributes.md) for those fields.

To start a workflow and deliver a signal to it in one request, use
signal-with-start; see [Signals](../features/signals.md).
