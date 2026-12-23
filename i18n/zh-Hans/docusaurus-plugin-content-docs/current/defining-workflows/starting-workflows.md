---
sidebar_position: 3
title: 启动工作流
description: 从 Go、PHP、Python、Rust 或 TypeScript 启动工作流，选择它的 ID，并决定该 ID 已被使用时如何处理。
tags:
  - client
  - workflow-id
keywords:
  - 启动工作流
  - 工作流 ID
  - 运行 ID
  - 重复启动
---

import Tabs from '@theme/Tabs';
import TabItem from '@theme/TabItem';

# 启动工作流 {#starting-workflows}

客户端请求 Server 在某个任务队列上启动指定类型的工作流。Server 记录之后，调用立即返回。此时不需要有 Worker 在运行。

## 示例 {#start-a-workflow}

每个示例都以 ID `order-1042` 启动 `orders.process`，并等待结果。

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

五个 SDK 都接受 [Memo](../features/memo.md)、[搜索属性](../features/search-attributes.md)以及针对整个工作流的[时间限制](../features/timeouts.md)。要在一次调用中启动工作流并向它发送信号，参见[信号](../features/signals.md#signal-with-start)。

## 选择工作流 ID {#choosing-a-caller-supplied-id}

请以工作流所处理的对象来命名 ID，例如 `order-1042`。如果程序不确定启动请求是否已送达，可以再发送一次，不会因此产生第二个工作流。

- ID 长度为 1 到 128 个字符，可使用 ASCII 字母、数字、`.`、`_`、`-` 和 `:`。
- ID 在整个 Server 上唯一，而不仅限于你的命名空间。如果多个应用共用一个 Server，请在开头加上前缀。
- ID 不是秘密。它会出现在 Waterline、URL、日志和导出文件中。不要在其中包含姓名、邮箱地址或令牌。

## ID 已被使用时 {#duplicate-policy}

| 重复策略 | 该 ID 的工作流处于打开状态 | 该工作流已经结束 |
| --- | --- | --- |
| `fail`（默认） | 拒绝启动。 | 拒绝启动。 |
| `use-existing` | 返回打开的工作流。你的新输入会被忽略。 | 拒绝启动。 |

工作流结束后，它的 ID 不会释放。请使用新的 ID，例如 `order-1042-retry`。

拒绝原因为 `instance_already_started`。在 Python 中，它表现为 `WorkflowAlreadyStarted` 异常。其他 SDK 会在普通错误中报告 Server 给出的原因。

## 工作流 ID 和运行 ID {#instance-ids-and-run-ids}

工作流 ID 在工作流的整个生命周期内保持不变。一个工作流可以先后有多个运行，因为 [continue-as-new](../features/continue-as-new.md) 会结束当前运行并开始下一个。Server 会给每个运行分配自己的运行 ID。

只指定工作流 ID 时，信号、查询、更新和取消都会作用于最新的运行。这几乎总是你想要的。要查看某一个特定的运行，请使用运行 ID。

工作流及其活动都可以读取这两个 ID：

| SDK | 在工作流中 | 在活动中 |
| --- | --- | --- |
| Go | `ctx.WorkflowID()`、`ctx.RunID()` | `worker.ActivityInfoFromContext(ctx)` `.WorkflowID`、`.RunID` |
| PHP | `$context->workflowId`、`$context->runId` | `$context->workflowId`、`$context->runId` |
| Python | `ctx.workflow_id`、`ctx.run_id` | `activity.context().info` `.workflow_id`、`.run_id` |
| Rust | `ctx.workflow_identity()?` `.workflow_id`、`.run_id` | `ctx.workflow_id()`、`ctx.run_id()` |
| TypeScript | `ctx.workflowId`、`ctx.runId` | `ctx.info.workflowId`、`ctx.info.runId` |

## 其他拒绝情况 {#what-the-server-records-and-refuses}

| 原因 | 处理方法 |
| --- | --- |
| `workflow_id_reserved_in_namespace` | 另一个命名空间正在使用该 ID。请选择其他 ID。 |
| `task_queue_draining` | 该队列的所有 Worker 都即将停止。请启动新的 Worker，或稍后重试。 |
| `payload_too_large` | 请传递 ID 或链接，而不是数据本身。参见[传递数据](./passing-data.md)。 |
| 状态码 `422` | 响应会指出有误的字段。 |
