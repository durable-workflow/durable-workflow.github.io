---
sidebar_position: 1
title: 工作流
description: 在 Go、PHP、Python、Rust 或 TypeScript SDK 中定义工作流类型，将其注册到 Worker 上，并让其代码在 Durable Workflow Server 上保持重放安全。
tags:
  - authoring
  - workflows
  - determinism
keywords:
  - 持久化工作流定义
  - 工作流类型名
  - 确定性工作流代码
---

import Tabs from '@theme/Tabs';
import TabItem from '@theme/TabItem';

# 工作流 {#workflows}

工作流是持久化的编排代码。你可以用 Go、PHP、Python、Rust 或 TypeScript
任一 SDK 编写工作流，并在你自己的 Worker 上运行。自托管的 Server 从不运行工作流代码。
它保存每次运行的历史，把工作流任务交给轮询该运行任务队列的 Worker，
并记录这些 Worker 返回的命令。

## Server 记录什么 {#what-the-server-records}

- **类型名。** 每个工作流都以一个 1 到 255 字节的字符串类型名注册和启动，
  例如 `orders.process`。历史中保存的是这个名称，而不是类、函数或模块路径。
  因此，用一种 SDK 编写的工作流可以按同一名称从任何其他 SDK 启动，
  或作为子工作流调用。
- **运行的历史。** 启动工作流会记录一个 `WorkflowStarted` 事件，
  其中包含类型、任务队列和编码后的输入，并创建第一个工作流任务。
  Worker 每完成一个工作流任务，就会把它返回的命令（例如调度活动或启动定时器）
  作为带类型的历史事件追加进去。
- **工作流任务，而非工作流代码。** 工作流任务携带运行的历史。
  Worker 依据该历史重放工作流函数，直到下一个持久化调用，然后返回新的命令。
  当某个活动完成或某个定时器触发时，Server 会创建下一个工作流任务，
  队列上任何注册了该类型的 Worker 都可以领取它。

Server 会拒绝违反其规则的工作流任务完成，例如过大的完成，
或会超出[结构限制](../constraints/structural-limits.md)的完成。被拒绝的完成不会记录任何内容。

## 定义并注册工作流 {#define-and-register}

每个示例都定义了一个调用 `orders.charge` 活动的 `orders.process` 工作流，
然后将两者注册到轮询 `orders` 任务队列的 Worker 上。Worker 通过
[共享环境变量](../polyglot/sdk-environment.md)连接 Server。

<Tabs groupId="sdk-language">
<TabItem value="go" label="Go" default>

Go 工作流是一个接收 `workflow.Context` 和一个输入结构体的函数。
带类型的引用把线上名称绑定到 Go 类型。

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

参见 Go 文档中的[工作流](https://go.durable-workflow.com/sdk/workflow/)。

</TabItem>
<TabItem value="php" label="PHP">

PHP 工作流是一个标记了 `#[Workflow]` 的方法。它的第一个参数是
`WorkflowContext`，其余参数按顺序接收工作流的实参。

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

`Worker::registerWorkflow()` 和 `registerActivity()` 则是把一个可调用对象注册到某个类型名下。
参见 PHP 文档中的
[Laravel](https://php.durable-workflow.com/frameworks/laravel/#choose-an-explicit-list-of-classes) 和 [Symfony](https://php.durable-workflow.com/frameworks/symfony/) 页面。

</TabItem>
<TabItem value="python" label="Python">

Python 工作流是一个用 `@workflow.defn` 装饰的类。它的 `run`
方法是一个生成器：它 yield 每个持久化命令，并接收该命令的结果。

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

不支持 `async def run`。参见 Python SDK 文档中的
[定义工作流](https://python.durable-workflow.com/guides/workflows/)。

</TabItem>
<TabItem value="rust" label="Rust">

Rust 工作流是一个注册在其类型名下的异步闭包。它接收一个
`WorkflowContext`，以及以 JSON 数组形式传入的工作流实参。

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

`Worker::register_typed_workflow` 和 `register_typed_activity_args` 会把实参解码为 Rust 类型。
参见 [Rust 文档](https://rust.durable-workflow.com/durable_workflow/guide/activities/index.html#more-than-one-argument)。

</TabItem>
<TabItem value="typescript" label="TypeScript">

TypeScript 工作流是一个接收 `WorkflowContext` 和工作流实参的 `async` 函数。
`defineWorkflow` 为它指定线上名称。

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

参见 TypeScript SDK 指南中的[定义工作流和活动](../polyglot/typescript.md#define)。

</TabItem>
</Tabs>

Worker 在启动时注册它所服务的类型名。运行会在其任务队列上等待，
直到某个注册了其类型的 Worker 轮询该队列。

## 保持工作流代码重放安全 {#replay-safe}

Worker 在每个工作流任务上都会从历史的起点重放工作流，而且任何 Worker
都可以领取下一个任务。因此，每次看到相同的历史时，工作流代码都必须以相同的顺序
发出相同的持久化调用：

- 从[活动](./activities.md)而不是工作流中调用外部系统。
- 使用 SDK 的持久化定时器和条件等待来等待，而不是使用语言自带的 sleep。
- 通过 SDK 的重放安全辅助函数或[副作用](../features/side-effects.md)
  读取时间、随机值和 ID。

[工作流约束](../constraints/workflow-constraints.md)列出了每个 SDK 的规则和辅助函数，
[工作原理](../how-it-works.md)展示了一次运行从开始到结束的全过程。

如果你使用嵌入式 Laravel 库运行工作流，请参见
[从 Laravel 包迁移](/docs/laravel-adoption/)。
