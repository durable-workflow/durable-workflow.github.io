---
sidebar_position: 18
title: Message Streams
description: Append ordered, deduplicated messages to a workflow on the Durable Workflow Server and receive them in batches from Go, PHP, Python, Rust and TypeScript workflow code, across worker restarts and continue-as-new.
tags:
  - message-streams
  - workflows
  - continue-as-new
  - AI
keywords:
  - message streams
  - workflow inbox
  - ordered workflow messages
  - repeated workflow messages
---

import Tabs from '@theme/Tabs';
import TabItem from '@theme/TabItem';

# Message Streams {#message-streams}

A message stream is a named, ordered inbox on a workflow. A producer appends
messages, each with its own message ID, and workflow code receives them in
order, in batches. The Server assigns positions, drops duplicates and keeps
the workflow's place in the stream, even when the workflow continues as new.
Use a stream for a repeated series of inputs, such as chat turns, events from
another system or replies from a human. Use a [signal](./signals.md) for a
single event and an [update](./updates.md) when the sender needs a result.

Message streams carry input into a workflow. To publish output from a workflow
to readers, use [Workflow Streams](../polyglot/workflow-streams.md).

## What the Server records and refuses {#what-the-server-records-and-refuses}

A message is appended with
`POST /api/workflows/{workflowId}/message-streams/{streamName}/messages`. The
body has a `message_id` and the message's arguments as `input`. The stream
belongs to the workflow ID, not to one run.

When the Server accepts a message, it:

- gives it the stream's next position, starting at 1;
- records it as a delivery to the workflow's current run, in the same
  transaction, and wakes the run;
- answers `202` with `outcome: "accepted"`, the `position` and the stream's
  `cursor_position`.

The Server keeps the cursor: the highest position the workflow has consumed.
When workflow code receives a batch, the worker's next completion advances the
cursor and the Server records a `MessageCursorAdvanced` event. Positions,
pending messages, the cursor and an open wait are database rows, so they
survive worker replacement and Server restarts.

Appends with a `message_id` already in the stream are not delivered again:

| Append | Result |
| --- | --- |
| Same `message_id`, same payload | `200`, `outcome: "duplicate"`, the original position. Nothing is delivered again. |
| Same `message_id`, different payload | `409`, `reason: "message_identity_conflict"`, the original position. |

The Server refuses an append when:

| Refusal | Status and `reason` |
| --- | --- |
| No workflow with that ID exists in the namespace. | `404`, `instance_not_found` |
| The workflow's current run has closed. | `409`, `run_not_active` |
| The stream name isn't 1 to 128 characters of `A-Z`, `a-z`, `0-9`, `.`, `_`, `:` or `-`. | `422`, with `stream_name` |
| The `message_id` is missing, or isn't 1 to 191 characters from the same set. | `422`, with `message_id` |
| The run already holds `pending_signal_count` unapplied signals, messages included, or the message is larger than `payload_size`. | `409`, `structural_limit_exceeded`, with `limit_kind` (`pending_signal_count` or `payload_size`), `current_value`, `configured_limit` and `message`. See [structural limits](../constraints/structural-limits.md#pending-signals-and-updates) |

Messages travel as signals with the reserved name
`__durable_workflow_message_stream`, so the pending-signal limit counts them
and a client can't send that name as an ordinary signal. Workflow code doesn't
declare streams.

`GET /api/workflows/{workflowId}/message-streams` lists the workflow's
streams, and `.../message-streams/{streamName}` shows one. Each entry has
`last_position`, `cursor_position`, `pending_count`, any open wait, the
duplicate and malformed append counts, and the last append's outcome and
message ID. Diagnostics never include payloads.

## Append and receive messages {#append-and-receive-messages}

Each example receives up to ten messages from the `order-events` stream and
appends one message with the ID `order-event:77`.

<Tabs groupId="sdk-language">
<TabItem value="go" label="Go" default>

```go
package orders

import (
	"context"

	dw "go.durable-workflow.com/sdk"
	"go.durable-workflow.com/sdk/client"
	"go.durable-workflow.com/sdk/workflow"
)

type OrderEvent struct {
	SKU      string `json:"sku"`
	Quantity int    `json:"quantity"`
}

type Received struct {
	MessageID string `json:"message_id"`
	Position  int64  `json:"position"`
}

var OrderEvents = dw.MessageStream[OrderEvent]("order-events")

var OrderInbox = dw.Workflow[dw.Unit, []Received]("orders.message-inbox")

func orderInbox(ctx workflow.Context, _ dw.Unit) ([]Received, error) {
	// Waits for at least one message, then returns up to ten in position order.
	messages, err := workflow.ReceiveMessages(ctx, OrderEvents, 10)
	if err != nil {
		return nil, err
	}
	received := make([]Received, 0, len(messages))
	for _, message := range messages {
		received = append(received, Received{MessageID: message.MessageID, Position: message.Position})
	}
	return received, nil
}

func appendEvent(ctx context.Context, sdk *client.Client) error {
	handle, err := client.SelectWorkflow[[]Received](ctx, sdk, "order-1042")
	if err != nil {
		return err
	}
	appended, err := client.AppendMessage(ctx, handle, OrderEvents, "order-event:77", OrderEvent{SKU: "sku-1", Quantity: 2})
	if err != nil {
		return err
	}
	_ = appended.Position // appended.Duplicate is true for a repeated message ID
	return nil
}
```

`workflow.ReceiveMessage` returns a single message. Each `workflow.Message`
has the `MessageID`, the `Position` and the typed `Input`. A receive needs a
Server that advertises `message_streams` and a worker without a payload
`Protector`; otherwise it fails the workflow task with
`message_streams_unavailable`. See
[Message streams](https://go.durable-workflow.com/sdk/workflow/#ReceiveMessage) in the Go documentation.

</TabItem>
<TabItem value="php" label="PHP">

```php
<?php

use DurableWorkflow\Attribute\Workflow;
use DurableWorkflow\Client;
use DurableWorkflow\Worker\MessageStreamMessage;
use DurableWorkflow\Worker\WorkflowContext;

final class OrderInboxWorkflow
{
    #[Workflow('orders.message-inbox')]
    public function run(WorkflowContext $context): array
    {
        // Waits for at least one message, then returns up to ten in position order.
        $messages = $context->messageStream('order-events')->receive(maxItems: 10);

        return array_map(
            static fn (MessageStreamMessage $message): array => [
                'message_id' => $message->messageId,
                'position' => $message->position,
            ],
            $messages,
        );
    }
}

$client = new Client(
    baseUri: getenv('DURABLE_WORKFLOW_SERVER_URL'),
    token: getenv('DURABLE_WORKFLOW_AUTH_TOKEN'),
);

$receipt = $client->appendMessageStream(
    'order-1042',
    'order-events',
    'order-event:77',
    [['sku' => 'sku-1', 'quantity' => 2]],
);
```

`receiveOne()` returns a single message. Each `MessageStreamMessage` has the
`messageId`, the `position` and the `arguments`. A workflow handle's
`appendMessage()` appends to the workflow it addresses. See
[Message streams](https://php.durable-workflow.com/build/message-streams/) in
the PHP SDK documentation.

</TabItem>
<TabItem value="python" label="Python">

```python
from durable_workflow import Client, workflow


@workflow.defn(name="orders.message-inbox")
class OrderInbox:
    def run(self, ctx: workflow.WorkflowContext):
        # Waits for at least one message, then returns up to ten in position order.
        messages = yield from ctx.message_stream("order-events").receive(10)
        return [{"message_id": m.message_id, "position": m.position} for m in messages]


async def append(client: Client) -> None:
    receipt = await client.append_message_stream(
        "order-1042", "order-events", "order-event:77", args=[{"sku": "sku-1", "quantity": 2}],
    )
    print(receipt["outcome"], receipt["position"])
```

`receive()` is a generator, so workflow code calls it with `yield from`. Each
`MessageStreamMessage` has the `message_id`, the `position` and the
`arguments`. A workflow handle's `append_message()` appends to the workflow it
addresses.

</TabItem>
<TabItem value="rust" label="Rust">

```rust
use durable_workflow::{json, Client, Worker};

fn register(worker: &mut Worker) {
    worker.register_workflow("orders.message-inbox", |ctx, _input| async move {
        let stream = ctx.message_stream("order-events")?;
        // Waits for at least one message, then returns up to ten in position order.
        let messages = stream.receive(10).await?;
        let received: Vec<_> = messages
            .iter()
            .map(|message| json!({"message_id": message.message_id, "position": message.position}))
            .collect();
        Ok(json!(received))
    });
}

async fn append(client: &Client) -> durable_workflow::Result<()> {
    let receipt = client
        .append_message_stream("order-1042", "order-events", "order-event:77", json!([{"sku": "sku-1", "quantity": 2}]))
        .await?;
    println!("{} {}", receipt["outcome"], receipt["position"]);
    Ok(())
}
```

`ctx.message_stream()` checks the stream name, and `receive(max_items)` waits
for the first message. Each message has the `message_id`, the `position` and
the arguments. See
[`MessageStream`](https://docs.rs/durable-workflow/latest/durable_workflow/struct.MessageStream.html)
in the Rust SDK reference.

</TabItem>
<TabItem value="typescript" label="TypeScript">

```ts title="message-inbox.ts"
import type { Client } from '@durable-workflow/sdk/client';
import { defineWorkflow } from '@durable-workflow/sdk/workflow';

export const orderInbox = defineWorkflow('orders.message-inbox', async (ctx) => {
  // Waits for at least one message, then returns up to ten in position order.
  const messages = await ctx.messageStream('order-events').receive(10);
  return messages.map((message) => ({ messageId: message.messageId, position: message.position }));
});

export async function append(client: Client): Promise<void> {
  const receipt = await client.handle('order-1042').appendMessage('order-events', 'order-event:77', { sku: 'sku-1', quantity: 2 });
  console.log(receipt.outcome, receipt.position); // receipt.duplicate is true for a repeated message ID
}
```

`ctx.messageStream()` checks the stream name, `receive(maxItems)` waits for
the first message, and `receiveOne()` returns a single message. Each
`MessageStreamMessage` has the `messageId`, the `position` and the `args`. A
receive is awaited on its own: it can't be a member of `ctx.all()` or
`ctx.race()`. `handle.appendMessage(stream, messageId, ...args)` returns a
`MessageAppendReceipt` with the `outcome`, `position` and `cursorPosition`.
See [`MessageStream`](https://typescript.durable-workflow.com/api/sdk/workflow/MessageStream/) in the
TypeScript API reference.

</TabItem>
</Tabs>

## Receive in batches {#receive-in-batches}

A receive asks for between 1 and 100 messages:

- When messages are pending, it returns them at once, up to the maximum, in
  position order.
- When none are pending, the worker records a wait and the workflow sleeps
  until the next append wakes it. Then it returns what has arrived.
- Each message is returned once. Replay returns the same batches from
  history, so a replacement worker sees the same messages at the same steps.

Messages that arrive while the workflow runs an activity stay pending for the
next receive. Choose a batch size that keeps each workflow task's history and
payloads small.

## Continue-as-new {#continue-as-new}

The stream belongs to the workflow ID, so producers keep appending to the same
route across runs. When a run continues as new, the Server records a cursor
checkpoint, without payloads, for each stream the run consumed, and delivers
the messages the run hadn't consumed to the new run, in position order. Consumed
messages stay in the old run's history. The new run's first receive returns
the next unconsumed message. See [Continue-As-New](./continue-as-new.md).

A workflow that works off many messages should continue as new after about 500 of
them; see [History budget](./continue-as-new.md#history-budget).

## Change stream code safely {#stream-upgrades}

A stream name is part of the workflow's contract with its producers:

- Keep a stream's name while open runs read it. Messages appended under a new
  name wait in a stream that the old code never reads.
- Keep the message shape readable by every open run. Add optional fields to a
  map argument instead of changing positional arguments, as with
  [signal payloads](./signals.md#evolve-a-signal-payload).
- A receive is a recorded workflow step. Adding, removing or moving a receive
  changes replay for open runs, so gate that change with
  [Versioning](./versioning.md).
- Test the change against histories recorded by the old code before you deploy;
  see [Testing](../testing.md).

Existing embedded Laravel applications move to these calls with
[Move from the Laravel package](/docs/laravel-adoption/).
