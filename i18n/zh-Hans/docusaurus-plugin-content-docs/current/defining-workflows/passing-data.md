---
sidebar_position: 4
title: 传递数据
description: 向工作流和活动传递参数并读回结果，了解共享的 Avro 负载格式、其大小限制，以及哪些内容不应进入历史。
tags:
  - authoring
  - payloads
keywords:
  - 工作流参数
  - 活动参数
  - 持久工作流负载
---

import Tabs from '@theme/Tabs';
import TabItem from '@theme/TabItem';

# 传递数据 {#passing-data}

工作流和活动接收参数并返回结果。每个经过 Server 的值，例如启动参数、
活动参数和结果、信号、查询和更新，都是一个负载：SDK 对其编码，
Server 把它保存在历史中，再由另一个 Worker（可以是任何语言）对其解码。

## Server 保存什么 {#what-the-server-stores}

- **一种负载格式。** 负载是一个 `{"codec": "avro", "blob": "..."}`
  信封，包裹着共享 [Avro Value schema](../polyglot/avro-value-protocol.md)
  中的一个值。该 schema 包含 null、布尔、64 位整数、双精度浮点、字节、字符串、
  列表和以字符串为键的映射。在每个 SDK 中，它都会区分 `7` 与 `7.0`，
  并区分文本与字节。Server 会以 `unsupported_payload_codec` 拒绝任何其他编解码器。
- **参数按位置传递。** 启动参数和活动参数都是一个编码后的列表。
  每个元素按顺序作为一个参数传给工作流或活动。结果是一个值。
- **没有语言对象。** 负载从不携带序列化的 PHP 对象、Python pickle、
  Go 结构体或 JavaScript 类实例。SDK 会把自己的类型映射到共享的值种类，并反向映射回来。
- **只记录一次。** 值在首次产生时写入历史。重放时从历史中读回它，
  从不再次向产生方请求。

默认情况下，Server 把单个负载的大小限制为 2 MiB
（`DW_V2_LIMIT_PAYLOAD_SIZE_BYTES`），把单个请求的大小限制为
`DW_MAX_PAYLOAD_BYTES`。参见[负载大小](../constraints/structural-limits.md#payload-size)。

## 传递参数并读取结果 {#pass-arguments-and-read-the-result}

每个示例都向工作流传入一个订单 ID 和一个客户 ID，再把它们传给一个活动，
然后从客户端读取工作流的结果。

<Tabs groupId="sdk-language">
<TabItem value="go" label="Go" default>

Go 工作流或活动接收一个输入结构体，它作为单个映射参数传输，以其 `json` 标签为键。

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

`sdk.StartNamed(ctx, name, options, arguments...)` 向用其他 SDK 编写的工作流
传递位置参数。值的映射参见[包](https://go.durable-workflow.com/sdk/)。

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

PHP 字符串是文本。用 `AvroBinaryValue::fromBytes()` 包装二进制数据，
用 `AvroMapValue::fromPairs([])` 发送显式的空映射；参见
[Avro Value 协议](../polyglot/avro-value-protocol.md#value-policy)。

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

可与其他 SDK 往返互通的类型参见[负载编解码器](https://python.durable-workflow.com/guides/values/)。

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

传给 `ctx.activity_typed` 的元组提供相同的位置；参见
[位置活动实参](https://rust.durable-workflow.com/durable_workflow/guide/activities/index.html#more-than-one-argument)
和[负载信封](https://rust.durable-workflow.com/durable_workflow/struct.PayloadEnvelope.html)。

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

`Date` 和其他类实例会以 `CodecError` 被拒绝；请把日期作为 ISO 8601 字符串发送。
参见[负载](../polyglot/typescript.md#payloads)。

</TabItem>
</Tabs>

## 保持负载精简 {#keep-payloads-small}

传递小的值。与其传递一份大型文档，不如把它写入数据库、缓存或对象存储，
然后传递它的键或路径。需要这些数据的活动再用该键读取它。

当应用确实需要通过历史携带大量字节（例如文档、媒体或导出文件）时，
请在命名空间上启用[外部负载存储](../features/external-payload-storage.md)。
SDK 会上传超过命名空间阈值的负载，并改为在历史中记录一个可验证的引用，
从而让负载保持在 [`payload_size` 结构限制](../constraints/structural-limits.md#payload-size)之内。

## 传递标识符，而不是记录 {#pass-identifiers-not-records}

传递数据库记录的键，并在使用该记录的活动中加载它，而不是在工作流代码中加载。
工作流代码会被重放，而在之后的重放中再次运行的查询可能返回不同的行。
活动每次尝试只运行一次，其结果会被记录下来。

如果活动只需要少数几个字段，就只传递这些值。历史会保留每个参数和结果，
运维人员可以读取它们，因此绝不要传递凭据或其他机密。
如果要让业务值对 Server 不可读，请使用[负载保护](../polyglot/payload-protection.md)。
