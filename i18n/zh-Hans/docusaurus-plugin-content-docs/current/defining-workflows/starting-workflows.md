---
sidebar_position: 3
title: 启动工作流
description: 通过 Go、PHP、Python、Rust 或 TypeScript 客户端在 Durable Workflow Server 上启动工作流，并指定工作流 ID、任务队列、参数、重复策略、memo、搜索属性和超时。
tags:
  - authoring
  - workflow-start
  - visibility
keywords:
  - 启动工作流
  - 工作流重复策略
  - 持久工作流启动选项
---

import Tabs from '@theme/Tabs';
import TabItem from '@theme/TabItem';

# 启动工作流 {#starting-workflows}

客户端启动工作流的方式，是请求 Server 在某个任务队列上为已注册的工作流类型
创建一次运行。只要 Server 记录了这次运行，启动请求就会立即返回，
不会等待 Worker。任何轮询该队列并注册了该类型的 Worker 都会运行这个工作流。

## Server 记录和拒绝什么 {#what-the-server-records-and-refuses}

启动请求是[控制平面](../polyglot/server-api-reference.md#workflow-control-plane)上的
`POST /api/workflows`。请求被接受时，Server 会在同一个事务中：

- 在命名空间中预留该工作流 ID；如果请求没有指定 ID，则生成一个；
- 创建第一次运行，赋予新的运行 ID，状态为 `pending`；
- 记录启动命令以及 `StartAccepted` 和 `WorkflowStarted` 历史事件，
  其中包含类型、任务队列、编码后的参数、memo、搜索属性和截止时间；
- 在任务队列上创建第一个工作流任务。

响应中包含 `workflow_id`、`run_id` 和一个 `outcome`：`started_new`，
或者在重复策略返回了一个已处于打开状态的运行时为 `returned_existing_active`。

在以下情况下，Server 会拒绝启动，并且不创建任何运行：

| 拒绝原因 | 状态码和 `reason` |
| --- | --- |
| 该工作流 ID 已被使用，且[重复策略](#duplicate-policy)拒绝了此次启动。 | `409`，`instance_already_started`。该拒绝还会作为 `StartRejected` 事件记录在现有运行上。 |
| 该工作流 ID 已在另一个命名空间中被预留。 | `409`，`workflow_id_reserved_in_namespace` |
| 任务队列上所有存活的 Worker 都在排空中。 | `409`，`task_queue_draining` |
| 某个字段无效，例如工作流 ID 违反了 [ID 规则](./workflow-id.md#user-defined-instance-ids)、重复策略未知，或者搜索属性的值与其注册类型不匹配。 | `422`，并附带出错的字段 |
| 请求体超过负载限制。 | `413`，`payload_too_large` |

## 重复策略 {#duplicate-policy}

`duplicate_policy` 决定工作流 ID 已被使用时会发生什么。
当 ID 未被使用时，两种策略都会创建运行。

| 策略 | 该 ID 有一个打开的运行 | 该 ID 的运行已关闭 |
| --- | --- | --- |
| `fail`（默认） | 拒绝启动。 | 拒绝启动。 |
| `use-existing` | 返回该打开的运行，不再启动新的运行。其原始参数保持有效。 | 拒绝启动。 |

两种策略都不会重新打开已关闭的运行，也不会替换运行。
要进行新的执行，请使用新的工作流 ID。

Server 会把这样的启动记录在现有运行上：被拒绝的启动记录为
[`StartRejected`](../polyglot/history-events.md#startrejected)；`use-existing` 返回打开的运行时，则记录为第二个
[`StartAccepted`](../polyglot/history-events.md#startaccepted)。两者都不会给该运行产生工作流任务。

:::note TypeScript SDK 0.4.6 之前的版本

请升级到 0.4.7 或更高版本。在 0.4.5 及更早版本中，被拒绝的启动会使打开的运行停止：此后它的
工作流任务都会失败。升级之前，请使用 `use-existing`，它在运行打开期间不会拒绝启动。

升级之后，在等待期间停止的运行会自行继续。如果启动被拒绝时工作流任务正在执行，则该运行还需要调用
`handle.repair()`。

:::

## 启动工作流 {#start-a-workflow}

每个示例都以工作流 ID `order-1042` 在 `orders` 任务队列上启动 `orders.process`，
然后等待结果。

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

`client.StartOptions` 还接受 `RunTimeout` 和 `SearchAttributes`，并且
`handle.StartOutcome` 会报告这次启动是创建了一个运行，还是返回了一个已打开的运行。
被拒绝的启动会返回一个 `*client.Error`，其 `Code` 为 Server 的 `reason`。
`sdk.StartNamed` 按名称以位置参数启动工作流。参见 Go SDK 指南中的
[启动选项](../polyglot/go.md#start-options)。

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

`startWorkflow()` 还接受 `runTimeoutSeconds` 和 `searchAttributes`。
被拒绝的启动会抛出 `ServerException`，其 `reason` 为 Server 的 reason。
参见[启动并检查工作流](../polyglot/php.md#start-and-inspect-a-workflow)。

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

`start_workflow()` 还接受 `run_timeout_seconds` 和 `search_attributes`。
被拒绝的重复启动会抛出 `WorkflowAlreadyStarted`。参见
[工作流操作](../polyglot/python.md#workflow-operations)。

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

`Client::start_workflow` 使用 Server 默认的 `fail` 策略启动，
`start_workflow_with_options` 则增加了执行超时和运行超时、memo 和搜索属性。
删除搜索属性的操作会在发送启动请求之前被拒绝。被拒绝的启动会返回状态为 `409` 的
`Error::Http`。参见
[使用由服务器强制执行的工作流超时启动](../polyglot/rust.md#start-with-server-enforced-workflow-timeouts)。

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

`client.start()` 接受一个 `defineWorkflow` 引用或一个类型名，还接受
`runTimeoutSeconds`、`businessKey` 和 `searchAttributes`。被拒绝的启动
会抛出 `ServerError`，其 `reason` 为 Server 的 reason。参见
[使用客户端启动工作流](../polyglot/typescript.md#client)。

</TabItem>
</Tabs>

## 各 SDK 的启动选项 {#start-options-by-sdk}

| 启动字段 | Go | PHP | Python | Rust | TypeScript |
| --- | --- | --- | --- | --- | --- |
| `workflow_id`、`task_queue`、参数 | 是 | 是 | 是 | 是 | 是 |
| `duplicate_policy` | 是 | 是 | 是 | 是 | 是 |
| `execution_timeout_seconds`、`run_timeout_seconds` | 是 | 是 | 是 | 是 | 是 |
| `memo` | 是 | 是 | 是 | 是 | 是 |
| `search_attributes` | 是 | 是 | 是 | 是 | 是 |
| `business_key` | 否 | 否 | 否 | 否 | 是 |

每个 SDK 客户端都要求提供工作流 ID。直接调用 HTTP 的调用方可以省略它，
并从响应中读取生成的 ID。如何选择 ID 参见[工作流 ID](./workflow-id.md)，
参数参见[传递数据](./passing-data.md)，这些字段分别参见
[超时](../features/timeouts.md)、[Memo](../features/memo.md) 和
[搜索属性](../features/search-attributes.md)。

如果要在一次请求中启动工作流并向其投递信号，请使用
signal-with-start；参见[信号](../features/signals.md)。
