---
sidebar_position: 4
title: Passing Data
description: Pass arguments into workflows and activities and read results back, with the shared Avro payload format, its size limit and what to keep out of history.
tags:
  - authoring
  - payloads
keywords:
  - workflow arguments
  - activity arguments
  - durable workflow payload
---

import Tabs from '@theme/Tabs';
import TabItem from '@theme/TabItem';

# Passing Data {#passing-data}

Workflows and activities receive arguments and return results. Every value
that crosses the Server, such as start arguments, activity arguments and
results, signals, queries and updates, is a payload: the SDK encodes it, the
Server stores it in history, and another worker, in any language, decodes it.

## What the Server stores {#what-the-server-stores}

- **One payload format.** A payload is a `{"codec": "avro", "blob": "..."}`
  envelope around one value of the shared
  [Avro Value schema](../polyglot/avro-value-protocol.md). The schema has
  null, boolean, 64-bit integer, double, bytes, string, list and string-keyed
  map. It keeps `7` distinct from `7.0` and text distinct from bytes in every
  SDK. The Server refuses any other codec with `unsupported_payload_codec`.
- **Arguments are positional.** Start arguments and activity arguments are
  one encoded list. Each element is passed to the workflow or activity as one
  argument, in order. A result is one value.
- **No language objects.** Payloads never carry serialized PHP objects,
  Python pickles, Go structs or JavaScript class instances. An SDK maps its
  own types to the shared value kinds and back.
- **Recorded once.** A value is written to history when it is first produced.
  Replay reads it back from history; it never asks the producer again.

The Server limits the size of one payload to 2 MiB by default
(`DW_V2_LIMIT_PAYLOAD_SIZE_BYTES`) and the size of one request to
`DW_MAX_PAYLOAD_BYTES`. See [Payload size](../constraints/structural-limits.md#payload-size).

## Pass arguments and read the result {#pass-arguments-and-read-the-result}

Each example passes an order ID and a customer ID to the workflow, passes
them on to an activity, and reads the workflow's result from the client.

<Tabs groupId="sdk-language">
<TabItem value="go" label="Go" default>

A Go workflow or activity takes one input struct, which travels as a single
map argument keyed by its `json` tags.

```go
package orders

import (
	"context"

	dw "go.durable-workflow.com/sdk"
	"go.durable-workflow.com/sdk/client"
	"go.durable-workflow.com/sdk/workflow"
)

type Greet struct {
	OrderID    string `json:"order_id"`
	CustomerID int64  `json:"customer_id"`
}

var (
	GreetCustomer = dw.Workflow[Greet, string]("orders.greet")
	BuildGreeting = dw.Activity[Greet, string]("orders.build-greeting")
)

func greetCustomer(ctx workflow.Context, input Greet) (string, error) {
	return workflow.CallActivity(ctx, BuildGreeting, input)
}

func StartGreeting(ctx context.Context, sdk *client.Client) (string, error) {
	handle, err := client.Start(ctx, sdk, GreetCustomer, client.StartOptions{
		WorkflowID: "greet-1042",
		TaskQueue:  "orders",
	}, Greet{OrderID: "1042", CustomerID: 7})
	if err != nil {
		return "", err
	}
	return handle.Result(ctx)
}
```

`sdk.StartNamed(ctx, name, options, arguments...)` passes positional
arguments to a workflow written in another SDK. See
[Packages](https://go.durable-workflow.com/sdk/) for the value mapping.

</TabItem>
<TabItem value="php" label="PHP">

```php
<?php

use DurableWorkflow\Attribute\Workflow;
use DurableWorkflow\Client;
use DurableWorkflow\Worker\WorkflowContext;

final class GreetWorkflow
{
    #[Workflow('orders.greet')]
    public function run(WorkflowContext $context, string $orderId, int $customerId): string
    {
        return $context->activity('orders.build-greeting', [$orderId, $customerId]);
    }
}

$client = new Client(
    baseUri: getenv('DURABLE_WORKFLOW_SERVER_URL'),
    token: getenv('DURABLE_WORKFLOW_AUTH_TOKEN'),
);

$handle = $client->startWorkflow(
    workflowType: 'orders.greet',
    workflowId: 'greet-1042',
    taskQueue: 'orders',
    input: ['1042', 7],
);

$greeting = $handle->result(timeoutSeconds: 30);
```

A PHP string is text. Wrap binary data with `AvroBinaryValue::fromBytes()`,
and send an explicit empty map with `AvroMapValue::fromPairs([])`; see the
[Avro Value protocol](../polyglot/avro-value-protocol.md#value-policy).

</TabItem>
<TabItem value="python" label="Python">

```python
from durable_workflow import Client, workflow


@workflow.defn(name="orders.greet")
class GreetWorkflow:
    def run(self, ctx, order_id, customer_id):
        return (yield ctx.schedule_activity("orders.build-greeting", [order_id, customer_id]))


async def start_greeting(client: Client) -> str:
    handle = await client.start_workflow(
        workflow_type="orders.greet",
        task_queue="orders",
        workflow_id="greet-1042",
        input=["1042", 7],
    )
    return await handle.result(timeout=30.0)
```

See [Payload Codec](https://python.durable-workflow.com/guides/values/) for the types that
round-trip with the other SDKs.

</TabItem>
<TabItem value="rust" label="Rust">

```rust
use durable_workflow::{json, Client, Value, Worker, WorkflowResultOptions};

pub fn register(worker: &mut Worker) {
    worker.register_workflow("orders.greet", |ctx, input| async move {
        // `input` is the argument list: ["1042", 7].
        ctx.activity("orders.build-greeting", input).await
    });
}

pub async fn start_greeting(client: &Client) -> durable_workflow::Result<Value> {
    let handle = client
        .start_workflow("orders.greet", "orders", "greet-1042", json!(["1042", 7]))
        .await?;
    handle.result(WorkflowResultOptions::default()).await
}
```

A tuple passed to `ctx.activity_typed` supplies the same positions; see
[Positional activity arguments](https://rust.durable-workflow.com/durable_workflow/guide/activities/index.html#more-than-one-argument)
and [Payload envelope](https://rust.durable-workflow.com/durable_workflow/struct.PayloadEnvelope.html).

</TabItem>
<TabItem value="typescript" label="TypeScript">

```ts title="greet.ts"
import { Client } from '@durable-workflow/sdk/client';
import { defineActivity, defineWorkflow } from '@durable-workflow/sdk/workflow';

const buildGreeting = defineActivity<[orderId: string, customerId: number], string>('orders.build-greeting');

export const greet = defineWorkflow('orders.greet', async (ctx, orderId: string, customerId: number) => {
  return ctx.activity(buildGreeting, orderId, customerId);
});

export async function startGreeting(client: Client): Promise<string> {
  const handle = await client.start(greet, { workflowId: 'greet-1042', taskQueue: 'orders', args: ['1042', 7] });
  return handle.result();
}
```

`Date` and other class instances are refused with a `CodecError`; send a date
as an ISO 8601 string. See [Payloads](../polyglot/typescript.md#payloads).

</TabItem>
</Tabs>

## Keep payloads small {#keep-payloads-small}

Pass small values. Rather than passing a large document, write it to a
database, cache or object store and pass its key or path. The activity that
needs the data reads it with that key.

When the application genuinely needs to carry large bytes through history,
such as documents, media or exports, enable
[External Payload Storage](../features/external-payload-storage.md) on the
namespace. The SDK uploads payloads over the namespace's threshold and
records a verifiable reference in history instead, which keeps the payload
within the [`payload_size` structural limit](../constraints/structural-limits.md#payload-size).

## Pass identifiers, not records {#pass-identifiers-not-records}

Pass a database record's key and load the record inside the activity that
uses it, not in workflow code. Workflow code is replayed, and a query that
runs again on a later replay can return different rows. An activity runs once
per attempt and its result is recorded.

If the activity needs only a few fields, pass just those values. History keeps
every argument and result, and operators can read them, so never pass
credentials or other secrets. To keep business values unreadable to the
Server, use [payload protection](../polyglot/payload-protection.md).
