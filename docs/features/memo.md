---
sidebar_position: 11
title: Memo
description: Attach a memo of unindexed values to a workflow run on the Durable Workflow Server, set it at start or from workflow code, and read it back, in Go, PHP, Python, Rust and TypeScript.
tags:
  - visibility
  - memo
keywords:
  - workflow memo
  - workflow metadata
  - upsert memo
---

import Tabs from '@theme/Tabs';
import TabItem from '@theme/TabItem';

# Memo {#memo}

A memo is a map of values attached to a workflow run. The Server stores it and
returns it when you describe the workflow, but doesn't index it. Use a memo for
context that people and tools read, such as where an order came from or its
current stage. Use [search attributes](./search-attributes.md) for values you
filter workflow lists by.

Memo values are visible to anyone who can describe workflows in the namespace,
like search attributes. Don't put secrets or tokens in them. Don't base
workflow decisions on memo values either; pass that data as input or read it
in an activity.

## What the Server records and refuses {#what-the-server-records-and-refuses}

A client can pass a memo with the start request. Workflow code changes it with
an upsert command, which the worker sends with the task's other commands. The
Server merges each upsert into the run's memo:

- A key with a value sets that key.
- A key with `null` removes it.
- Keys the upsert doesn't name stay as they were.

Each upsert records a `MemoUpserted` event with the entries it changed. Replay
reads the recorded event and sends nothing again. Describing the workflow
returns the merged map as `memo`. A memo value can be any payload value,
including nested maps and lists.

The Server checks the memo the write would leave on the run before it writes
anything:

| Rule | Refusal |
| --- | --- |
| Keys are 1 to 64 characters of letters, digits, `_`, `.`, `:` or `-`, and not a number such as `42`. The rule applies to top-level keys. | `422`, `workflow_memo_validation_failed` |
| At most 100 keys, each value at most 10,240 bytes when encoded, and 65,536 bytes in total. | `422`, `workflow_memo_validation_failed` |
| The encoded map is no larger than the Server's `memo_size` limit. | `422`, `structural_limit_exceeded`, `limit_kind: "memo_size"` |

A refused start writes nothing. A refused upsert makes the Server refuse the
workflow task completion that carries it, so none of that task's commands are
recorded and the run stays where it was until a worker sends a valid
completion. See [Memo size](../constraints/structural-limits.md#memo-size).

When a run continues as new, the new run starts with the old run's memo. A
child workflow starts with its parent's memo and search attributes, and a retry
of a child keeps them. See
[Search attributes and memo](./child-workflows.md#child-metadata-inheritance).

## Set and read a memo {#set-and-read-a-memo}

Each example starts `orders.process` with a `source` memo where the SDK can,
changes the memo from workflow code around a charge, and reads it back.

<Tabs groupId="sdk-language">
<TabItem value="go" label="Go" default>

```go
package orders

import (
	"context"
	"fmt"

	dw "go.durable-workflow.com/sdk"
	"go.durable-workflow.com/sdk/client"
	"go.durable-workflow.com/sdk/workflow"
)

type Order struct {
	ID string
}

var (
	ProcessOrder = dw.Workflow[Order, string]("orders.process")
	Charge       = dw.Activity[Order, string]("orders.charge")
)

func processOrder(ctx workflow.Context, order Order) (string, error) {
	lines := []map[string]any{{"sku": "sku-1", "quantity": 2}}
	if err := workflow.UpsertMemo(ctx, map[string]any{"stage": "charging", "lines": lines}); err != nil {
		return "", err
	}
	receipt, err := workflow.CallActivity(ctx, Charge, order)
	if err != nil {
		return "", err
	}
	// A nil value removes the key; other keys stay as they are.
	if err := workflow.UpsertMemo(ctx, map[string]any{"stage": "charged", "lines": nil}); err != nil {
		return "", err
	}
	return receipt, nil
}

func StartOrder(ctx context.Context, sdk *client.Client) error {
	handle, err := client.Start(ctx, sdk, ProcessOrder, client.StartOptions{
		WorkflowID: "order-1042",
		TaskQueue:  "orders",
		Memo:       map[string]any{"source": "checkout"},
	}, Order{ID: "1042"})
	if err != nil {
		return err
	}
	description, err := handle.Describe(ctx)
	if err != nil {
		return err
	}
	fmt.Println(description.Memo())
	return nil
}
```

`client.StartOptions.Memo` sets the memo at start, and a schedule created with
`client.ScheduleOptions.Memo` copies its memo to each run it starts.
`workflow.UpsertMemo` joins the workflow task's completion, and replay fails
with `memo_update_mismatch` when the code upserts a different memo.
`description.Memo()` returns the merged memo. See
[Memo and search attributes](https://go.durable-workflow.com/sdk/workflow/#UpsertMemo) in
the Go documentation.

</TabItem>
<TabItem value="php" label="PHP">

```php
<?php

use DurableWorkflow\Attribute\Workflow;
use DurableWorkflow\Client;
use DurableWorkflow\Worker\WorkflowContext;

final class OrderWorkflow
{
    #[Workflow('orders.process')]
    public function run(WorkflowContext $context, string $orderId): string
    {
        $context->upsertMemo(['stage' => 'charging', 'lines' => [['sku' => 'sku-1', 'quantity' => 2]]]);
        $receipt = $context->activity('orders.charge', [$orderId]);
        // A null value removes the key; other keys stay as they are.
        $context->upsertMemo(['stage' => 'charged', 'lines' => null]);

        return $receipt;
    }
}

$client = new Client(
    baseUri: getenv('DURABLE_WORKFLOW_SERVER_URL'),
    token: getenv('DURABLE_WORKFLOW_AUTH_TOKEN'),
);

$client->startWorkflow(
    workflowType: 'orders.process',
    workflowId: 'order-1042',
    taskQueue: 'orders',
    input: ['1042'],
    memo: ['source' => 'checkout'],
);
$memo = $client->describeWorkflow('order-1042')->memo;
```

`describeWorkflow()` returns the merged memo. See
[What the client can do](https://php.durable-workflow.com/getting-started/client-setup/#what-the-client-can-do)
in the PHP documentation.

</TabItem>
<TabItem value="python" label="Python">

```python
from durable_workflow import Client, workflow


@workflow.defn(name="orders.process")
class OrderProcess:
    def run(self, ctx: workflow.WorkflowContext, order_id: str):
        yield ctx.upsert_memo({"stage": "charging", "lines": [{"sku": "sku-1", "quantity": 2}]})
        receipt = yield ctx.schedule_activity("orders.charge", [order_id])
        # A None value removes the key; other keys stay as they are.
        yield ctx.upsert_memo({"stage": "charged", "lines": None})
        return receipt


async def main(client: Client) -> None:
    await client.start_workflow(
        workflow_type="orders.process",
        task_queue="orders",
        workflow_id="order-1042",
        input=["1042"],
        memo={"source": "checkout"},
    )
    description = await client.describe_workflow("order-1042")
    print(description.memo)
```

`ctx.upsert_memo()` is a command that workflow code yields. See
[Signals, Queries, and Updates](../polyglot/python.md#signals-queries-and-updates)
in the Python SDK guide for the other workflow commands.

</TabItem>
<TabItem value="rust" label="Rust">

```rust
use durable_workflow::{json, Client, Worker};

fn register(worker: &mut Worker) {
    worker.register_workflow("orders.process", |ctx, input| async move {
        ctx.upsert_memo(json!({"stage": "charging", "lines": [{"sku": "sku-1", "quantity": 2}]}))?;
        let receipt = ctx.activity("orders.charge", input).await?;
        // A null value removes the key; other keys stay as they are.
        ctx.upsert_memo(json!({"stage": "charged", "lines": null}))?;
        Ok(receipt)
    });
}

async fn read_memo(client: &Client) -> durable_workflow::Result<()> {
    let description = client.describe_workflow("order-1042").await?;
    println!("{:?}", description.raw.get("memo"));
    Ok(())
}
```

`WorkflowStartOptions::memo(key, value)` sets a memo entry at start, through
`start_workflow_with_options` or signal-with-start. The workflow description
carries the memo in its raw fields. See
[Workflow lists and history](https://rust.durable-workflow.com/durable_workflow/guide/operations/index.html#find-runs-and-read-their-history)
in the Rust documentation.

</TabItem>
<TabItem value="typescript" label="TypeScript">

```ts title="memo.ts"
import { Client } from '@durable-workflow/sdk/client';
import { defineActivity, defineWorkflow } from '@durable-workflow/sdk/workflow';

export const charge = defineActivity<[orderId: string], string>('orders.charge');

export const processOrder = defineWorkflow('orders.process', async (ctx, orderId: string) => {
  ctx.upsertMemo({ stage: 'charging', lines: [{ sku: 'sku-1', quantity: 2 }] });
  const receipt = await ctx.activity(charge, orderId);
  // A null value removes the key; other keys stay as they are.
  ctx.upsertMemo({ stage: 'charged', lines: null });
  return receipt;
});

const client = new Client({
  endpoint: process.env.DURABLE_WORKFLOW_SERVER_URL ?? 'http://localhost:8080',
  token: process.env.DURABLE_WORKFLOW_AUTH_TOKEN,
});
const handle = await client.start(processOrder, {
  workflowId: 'order-1042',
  taskQueue: 'orders',
  args: ['1042'],
  memo: { source: 'checkout' },
});
console.log((await handle.describe()).raw['memo']);
```

The workflow description carries the memo in its raw fields. See
[Side effects, versioning and metadata](../polyglot/typescript.md#versioning)
in the TypeScript SDK guide.

</TabItem>
</Tabs>

## Memo support by SDK {#memo-support-by-sdk}

| Operation | Go | PHP | Python | Rust | TypeScript |
| --- | --- | --- | --- | --- | --- |
| Set at start | Yes | Yes | Yes | Yes | Yes |
| Upsert from workflow code | Yes | Yes | Yes | Yes | Yes |
| Read from the description | `Memo()` | `memo` | `memo` | Raw fields | Raw fields |

## Memo and search attributes {#memo-vs-search-attributes}

| | Memo | Search attributes |
| --- | --- | --- |
| Values | Any payload value, including nested maps | Typed scalars and keyword lists |
| Indexed for list filters | No | Yes, when registered |
| Limits | 100 keys, 10,240 bytes a value, 65,536 bytes in total | 100 attributes, 65,536 bytes in total |
| History | `MemoUpserted` per upsert | `SearchAttributesUpserted` per upsert |

Each upsert adds a history event, so upserting in a loop grows history. Upsert
when a value changes, not on every iteration.
