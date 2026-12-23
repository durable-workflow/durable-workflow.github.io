---
sidebar_position: 18
title: 消息流
description: 在 Durable Workflow Server 上向工作流追加有序且去重的消息，并在 Go、PHP、Python、Rust 和 TypeScript 工作流代码中分批接收它们，跨越 Worker 重启和 continue-as-new。
tags:
  - message-streams
  - workflows
  - continue-as-new
  - AI
keywords:
  - 消息流
  - 工作流收件箱
  - 有序的工作流消息
  - 重复的工作流消息
---

import Tabs from '@theme/Tabs';
import TabItem from '@theme/TabItem';

# 消息流 {#message-streams}

消息流是工作流上一个具名的有序收件箱。生产方追加消息，每条消息都有自己的消息 ID，
工作流代码按顺序分批接收这些消息。Server 负责分配位置、丢弃重复消息，并记住工作流在流中的位置，
即使工作流 continue-as-new 也是如此。流适用于一系列重复的输入，例如聊天轮次、
来自其他系统的事件或人工的回复。单个事件请使用[信号](./signals.md)；
发送方需要结果时请使用[更新](./updates.md)。

消息流把输入带入工作流。要把工作流的输出发布给读取方，请使用
[工作流输出流](../polyglot/workflow-streams.md)。

## Server 记录和拒绝什么 {#what-the-server-records-and-refuses}

消息通过
`POST /api/workflows/{workflowId}/message-streams/{streamName}/messages`
追加。请求体包含一个 `message_id`，并以 `input` 携带消息的参数。
流属于工作流 ID，而不属于某一次运行。

Server 接受消息时，会：

- 赋予它流中的下一个位置，从 1 开始；
- 在同一个事务中，把它记录为对工作流当前运行的一次投递，并唤醒该运行；
- 以 `202` 应答，并附带 `outcome: "accepted"`、`position` 和流的 `cursor_position`。

Server 保存游标：即工作流已消费的最高位置。当工作流代码接收一批消息时，
Worker 的下一次完成会推进游标，Server 会记录一个 `MessageCursorAdvanced` 事件。
位置、待处理消息、游标和打开的等待都是数据库行，因此能够在 Worker 替换和 Server 重启后保留。

追加的 `message_id` 如果已存在于流中，就不会被再次投递：

| 追加 | 结果 |
| --- | --- |
| 相同的 `message_id`，相同的负载 | `200`，`outcome: "duplicate"`，以及原来的位置。不会再次投递任何内容。 |
| 相同的 `message_id`，不同的负载 | `409`，`reason: "message_identity_conflict"`，以及原来的位置。 |

在以下情况下，Server 会拒绝追加：

| 拒绝原因 | 状态码和 `reason` |
| --- | --- |
| 命名空间中不存在该 ID 的工作流。 | `404`，`instance_not_found` |
| 工作流的当前运行已关闭。 | `409`，`run_not_active` |
| 流名称不是由 `A-Z`、`a-z`、`0-9`、`.`、`_`、`:` 或 `-` 组成的 1 到 128 个字符。 | `422`，并附带 `stream_name` |
| 缺少 `message_id`，或者它不是由同一字符集组成的 1 到 191 个字符。 | `422`，并附带 `message_id` |
| 运行已持有 `pending_signal_count` 个未应用的信号（包括消息），或消息大于 `payload_size`。 | `409`，`structural_limit_exceeded`，并附带 `limit_kind`（`pending_signal_count` 或 `payload_size`）、`current_value`、`configured_limit` 和 `message`。Native 3.71.0 之前的回答是 `message_stream_not_supported` 并附带 `detail: "structural_limit_exceeded"`。参见[结构限制](../constraints/structural-limits.md#pending-signals-and-updates) |

消息以保留名称 `__durable_workflow_message_stream` 作为信号传输，因此待处理信号限制
会把它们计算在内，客户端也不能把该名称作为普通信号发送。工作流代码无需声明流。

`GET /api/workflows/{workflowId}/message-streams` 列出工作流的流，
`.../message-streams/{streamName}` 则显示其中一个。每个条目都包含
`last_position`、`cursor_position`、`pending_count`、任何打开的等待、重复追加和
格式错误追加的次数，以及最后一次追加的结果和消息 ID。诊断信息从不包含负载。

## 追加和接收消息 {#append-and-receive-messages}

每个示例都从 `order-events` 流中接收最多十条消息，并追加一条 ID 为 `order-event:77`
的消息。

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

`workflow.ReceiveMessage` 返回单条消息。每个 `workflow.Message`
包含 `MessageID`、`Position` 和类型化的 `Input`。接收消息需要一个声明了
`message_streams` 的 Server，以及一个没有负载 `Protector` 的 Worker；否则工作流任务会以
`message_streams_unavailable` 失败。参见 Go 文档中的
[消息流](https://go.durable-workflow.com/sdk/workflow/#ReceiveMessage)。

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

`receiveOne()` 返回单条消息。每个 `MessageStreamMessage` 都包含 `messageId`、
`position` 和 `arguments`。工作流句柄的 `appendMessage()` 向它所指向的工作流追加消息。
参见 PHP SDK 文档中的
[消息流](https://php.durable-workflow.com/build/message-streams/)。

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

`receive()` 是一个生成器，因此工作流代码用 `yield from` 调用它。每个
`MessageStreamMessage` 都包含 `message_id`、`position` 和 `arguments`。
工作流句柄的 `append_message()` 向它所指向的工作流追加消息。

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

`ctx.message_stream()` 检查流名称，`receive(max_items)` 等待第一条消息。
每条消息都包含 `message_id`、`position` 和参数。参见 Rust SDK 参考中的
[`MessageStream`](https://docs.rs/durable-workflow/6.6.0/durable_workflow/struct.MessageStream.html)。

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

`ctx.messageStream()` 检查流名称，`receive(maxItems)` 等待第一条消息，
`receiveOne()` 返回单条消息。每个 `MessageStreamMessage` 都包含 `messageId`、
`position` 和 `args`。接收操作要单独 await：它不能作为 `ctx.all()` 或
`ctx.race()` 的成员。`handle.appendMessage(stream, messageId, ...args)` 返回一个
`MessageAppendReceipt`，其中包含 `outcome`、`position` 和 `cursorPosition`。
参见 TypeScript API 参考中的[`MessageStream`](https://typescript.durable-workflow.com/api/sdk/workflow/MessageStream/)。

</TabItem>
</Tabs>

## 分批接收 {#receive-in-batches}

一次接收请求 1 到 100 条消息：

- 当有待处理的消息时，它会立即按位置顺序返回这些消息，最多不超过上限。
- 当没有待处理的消息时，Worker 会记录一次等待，工作流会休眠，直到下一次追加将其唤醒。
  然后它返回已经到达的消息。
- 每条消息只返回一次。重放会从历史中返回相同的批次，因此替换后的 Worker
  会在相同的步骤看到相同的消息。

工作流运行活动期间到达的消息会保持待处理状态，留给下一次接收。请选择一个能让每个
工作流任务的历史和负载保持较小的批次大小。

## 继续为新运行 {#continue-as-new}

流属于工作流 ID，因此生产方在不同运行之间一直向同一个路由追加消息。当运行
continue-as-new 时，Server 会为该运行消费过的每个流记录一个游标检查点（不含负载），
并把该运行尚未消费的消息按位置顺序投递给新运行。已消费的消息保留在旧运行的历史中。
新运行的第一次接收会返回下一条尚未消费的消息。参见[继续为新运行](./continue-as-new.md)。

## 安全地修改流代码 {#stream-upgrades}

流名称是工作流与其生产方之间契约的一部分：

- 在打开的运行读取某个流期间，保持该流的名称不变。以新名称追加的消息会等待在一个
  旧代码永远不会读取的流中。
- 让消息形态对每个打开的运行都保持可读。与[信号负载](./signals.md#evolve-a-signal-payload)
  一样，请在映射参数中添加可选字段，而不是更改位置参数。
- 接收是一个被记录的工作流步骤。添加、删除或移动接收都会改变打开的运行的重放，
  因此请用[版本管理](./versioning.md)对这类变更加以控制。
- 部署之前，请用旧代码记录的历史测试该变更；参见[测试](../testing.md)。

现有的嵌入式 Laravel 应用可以按照
[从 Laravel 包迁移](/docs/laravel-adoption/)改用这些调用。
