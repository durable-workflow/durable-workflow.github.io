---
sidebar_position: 3
title: 你的第二个工作流
description: 在快速入门的基础上，用 Go、PHP、Python、Rust 或 TypeScript 加入重试、来自外部的审批、Worker 重启和安全的代码更改。
tags:
  - getting-started
  - Go
  - PHP
  - Python
  - Rust
  - TypeScript
---

import Tabs from '@theme/Tabs';
import TabItem from '@theme/TabItem';

# 你的第二个工作流 {#your-second-workflow}

[快速入门](./quickstart.md)从头到尾运行了一个工作流。本页展示工作流真正的用途：会失败并重试的工作、来自外部的决定、中途停止的 Worker，以及在仍有未完成运行时上线的新代码。

示例是一个订单。工作流先检查库存，等待有人批准订单，然后发货。

## 开始之前 {#before-you-begin}

- 先完成[快速入门](./quickstart.md)，但跳过最后的清理步骤。本页会用到它的 Server 和项目目录。
- 安装 [CLI](./polyglot/cli.mdx)，并告诉它 Server 的地址：

```bash
curl -fsSL https://durable-workflow.com/install.sh | sh
export DURABLE_WORKFLOW_SERVER_URL=http://localhost:8080
export DURABLE_WORKFLOW_AUTH_TOKEN=dev-token
```

如果安装程序要求再执行一步，请先完成它，然后再继续。

## 1. 运行 Worker {#run-the-worker}

这个程序只是一个 Worker。它会一直运行，处理每个订单的工作。

<Tabs groupId="sdk-language">
<TabItem value="go" label="Go" default>

保存为 `main.go`：

```go title="main.go"
package main

import (
	"context"
	"crypto/rand"
	"errors"
	"fmt"
	"log"
	"os"
	"os/signal"
	"syscall"
	"time"

	dw "go.durable-workflow.com/sdk"
	"go.durable-workflow.com/sdk/worker"
	"go.durable-workflow.com/sdk/workflow"
)

type Order struct {
	OrderID string `json:"order_id"`
}

type Approval struct {
	By string `json:"by"`
}

var (
	ProcessOrder = dw.Workflow[Order, string]("orders.process")
	CheckStock   = dw.Activity[Order, string]("orders.check-stock")
	Ship         = dw.Activity[Order, string]("orders.ship")
	Approve      = dw.Signal[Approval]("approve")
)

var options = workflow.ActivityOptions{
	StartToCloseTimeout: 30 * time.Second,
	RetryPolicy: &workflow.ActivityRetryPolicy{
		MaxAttempts: 5,
		Backoff:     []time.Duration{2 * time.Second},
	},
}

func processOrder(ctx workflow.Context, order Order) (string, error) {
	if _, err := workflow.CallActivityWithOptions(ctx, CheckStock, order, options); err != nil {
		return "", err
	}
	approval, err := workflow.AwaitSignal(ctx, Approve)
	if err != nil {
		return "", err
	}
	parcel, err := workflow.CallActivityWithOptions(ctx, Ship, order, options)
	if err != nil {
		return "", err
	}
	return fmt.Sprintf("%s, approved by %s", parcel, approval.By), nil
}

func checkStock(ctx context.Context, order Order) (string, error) {
	info, _ := worker.ActivityInfoFromContext(ctx)
	fmt.Printf("check stock for %s, attempt %d\n", order.OrderID, info.AttemptNumber)
	if info.AttemptNumber < 3 {
		return "", errors.New("the stock service doesn't answer")
	}
	return "in stock", nil
}

func ship(_ context.Context, order Order) (string, error) {
	fmt.Printf("ship %s\n", order.OrderID)
	return order.OrderID + " shipped", nil
}

func main() {
	var registry worker.Registry
	if err := errors.Join(
		worker.RegisterActivity(&registry, CheckStock, checkStock),
		worker.RegisterActivity(&registry, Ship, ship),
		worker.RegisterWorkflow(&registry, ProcessOrder, processOrder),
		// Tells the Server that this workflow accepts the signal.
		worker.RegisterSignal(&registry, ProcessOrder, Approve,
			func(workflow.Context, Approval) error { return nil }),
	); err != nil {
		log.Fatal(err)
	}

	ctx, stop := signal.NotifyContext(context.Background(), os.Interrupt, syscall.SIGTERM)
	defer stop()
	w := worker.New(&registry, worker.Config{
		Endpoint: "http://localhost:8080", Token: "dev-token",
		TaskQueue: "orders", WorkerID: "orders-" + rand.Text(),
	})
	fmt.Println("The worker is running. Stop it with Ctrl+C.")
	if err := w.Run(ctx); err != nil && ctx.Err() == nil {
		log.Fatal(err)
	}
}
```

运行：

```bash
go run .
```

</TabItem>
<TabItem value="php" label="PHP">

保存为 `worker.php`：

```php title="worker.php"
<?php

declare(strict_types=1);

require __DIR__.'/vendor/autoload.php';

use DurableWorkflow\Attribute\Activity;
use DurableWorkflow\Attribute\Signal;
use DurableWorkflow\Attribute\Workflow;
use DurableWorkflow\Client;
use DurableWorkflow\Worker;
use DurableWorkflow\Worker\ActivityContext;
use DurableWorkflow\Worker\WorkflowContext;

final class ProcessOrder
{
    private const OPTIONS = [
        'start_to_close_timeout' => 30,
        'retry_policy' => ['max_attempts' => 5, 'backoff_seconds' => [2]],
    ];

    /** @param array{order_id: string} $order */
    #[Workflow('orders.process')]
    public function run(WorkflowContext $context, array $order): string
    {
        $context->activity('orders.check-stock', [$order], self::OPTIONS);

        $context->waitCondition(
            static fn (): bool => $context->signals('approve') !== [],
            key: 'order-approved',
        );
        [$approval] = $context->signals('approve')[0];

        $parcel = $context->activity('orders.ship', [$order], self::OPTIONS);

        return "{$parcel}, approved by {$approval['by']}";
    }

    /**
     * Tells the Server that this workflow accepts the signal.
     *
     * @param array{by: string} $approval
     */
    #[Signal('approve')]
    public function approve(array $approval): void
    {
    }
}

final class OrderActivities
{
    /** @param array{order_id: string} $order */
    #[Activity('orders.check-stock')]
    public function checkStock(ActivityContext $context, array $order): string
    {
        echo "check stock for {$order['order_id']}, attempt {$context->attemptNumber}\n";
        if ($context->attemptNumber < 3) {
            throw new RuntimeException("the stock service doesn't answer");
        }

        return 'in stock';
    }

    /** @param array{order_id: string} $order */
    #[Activity('orders.ship')]
    public function ship(ActivityContext $context, array $order): string
    {
        echo "ship {$order['order_id']}\n";

        return "{$order['order_id']} shipped";
    }
}

echo "The worker is running. Stop it with Ctrl+C.\n";
Worker::create(new Client('http://localhost:8080', token: 'dev-token'), 'orders')
    ->register(ProcessOrder::class, OrderActivities::class)
    ->run();
```

运行：

```bash
php worker.php
```

</TabItem>
<TabItem value="python" label="Python">

保存为 `worker.py`：

```python title="worker.py"
import asyncio

from durable_workflow import ActivityRetryPolicy, Client, Worker, activity, workflow

OPTIONS = {
    "start_to_close_timeout": 30,
    "retry_policy": ActivityRetryPolicy(max_attempts=5, backoff_seconds=[2]),
}


@workflow.defn(name="orders.process")
class ProcessOrder:
    def __init__(self) -> None:
        self.approval: dict | None = None

    @workflow.signal("approve")
    def approve(self, approval: dict) -> None:
        self.approval = approval

    def run(self, ctx: workflow.WorkflowContext, order: dict):
        yield ctx.schedule_activity("orders.check-stock", [order], **OPTIONS)
        yield ctx.wait_condition(lambda: self.approval is not None, key="order-approved")
        parcel = yield ctx.schedule_activity("orders.ship", [order], **OPTIONS)
        return f"{parcel}, approved by {self.approval['by']}"


@activity.defn(name="orders.check-stock")
async def check_stock(order: dict) -> str:
    attempt = activity.context().info.attempt_number
    print(f"check stock for {order['order_id']}, attempt {attempt}")
    if attempt < 3:
        raise RuntimeError("the stock service doesn't answer")
    return "in stock"


@activity.defn(name="orders.ship")
async def ship(order: dict) -> str:
    print(f"ship {order['order_id']}")
    return f"{order['order_id']} shipped"


async def main() -> None:
    async with Client("http://localhost:8080", token="dev-token") as client:
        worker = Worker(
            client,
            task_queue="orders",
            workflows=[ProcessOrder],
            activities=[check_stock, ship],
        )
        print("The worker is running. Stop it with Ctrl+C.")
        await worker.run()


asyncio.run(main())
```

先激活虚拟环境：`. .venv/bin/activate`。

运行：

```bash
python worker.py
```

</TabItem>
<TabItem value="rust" label="Rust">

保存为 `src/main.rs`：

```rust title="src/main.rs"
use std::time::Duration;

use durable_workflow::{ActivityOptions, ActivityRetryPolicy, Client, Error, Result, Worker, json};

fn options() -> ActivityOptions {
    ActivityOptions::new()
        .start_to_close_timeout(Duration::from_secs(30))
        .retry_policy(ActivityRetryPolicy::new(5).backoff_intervals([Duration::from_secs(2)]))
}

#[tokio::main]
async fn main() -> Result<()> {
    let client = Client::builder("http://localhost:8080")
        .token(Some("dev-token".to_string()))
        .build()?;
    let mut worker = Worker::new(client, "orders");

    worker.register_workflow("orders.process", |ctx, input| async move {
        let order = input[0].clone();
        ctx.activity_with_options("orders.check-stock", options(), json!([order.clone()]))
            .await?;
        let approval = ctx.next_signal("approve").await?;
        let parcel = ctx
            .activity_with_options("orders.ship", options(), json!([order]))
            .await?;
        let by = approval[0]["by"].as_str().unwrap_or_default();
        Ok(json!(format!(
            "{}, approved by {by}",
            parcel.as_str().unwrap_or_default()
        )))
    });
    // Tells the Server that this workflow accepts the signal.
    worker.declare_workflow_signals("orders.process", &["approve"])?;

    worker.register_activity("orders.check-stock", |ctx, input| async move {
        let attempt = ctx.retry_info().attempt_number();
        let order_id = input[0]["order_id"].as_str().unwrap_or_default();
        println!("check stock for {order_id}, attempt {attempt}");
        if attempt < 3 {
            return Err(Error::activity_handler("the stock service doesn't answer"));
        }
        Ok(json!("in stock"))
    });
    worker.register_activity("orders.ship", |_ctx, input| async move {
        let order_id = input[0]["order_id"].as_str().unwrap_or_default();
        println!("ship {order_id}");
        Ok(json!(format!("{order_id} shipped")))
    });

    println!("The worker is running. Stop it with Ctrl+C.");
    worker.run_until(durable_workflow::stop_signal()).await?;
    Ok(())
}
```

运行：

```bash
cargo run
```

</TabItem>
<TabItem value="typescript" label="TypeScript">

保存为 `worker.ts`：

```ts title="worker.ts"
import { implementActivity, Worker } from '@durable-workflow/sdk/worker';
import { defineActivity, defineSignal, defineWorkflow, withActivityOptions } from '@durable-workflow/sdk/workflow';

type Order = { order_id: string };

const options = { startToCloseTimeout: 30, retryPolicy: { maxAttempts: 5, backoffSeconds: [2] } };
const checkStock = defineActivity<[order: Order], string>('orders.check-stock');
const ship = defineActivity<[order: Order], string>('orders.ship');
const approve = defineSignal<[approval: { by: string }]>('approve');

const processOrder = defineWorkflow(
  'orders.process',
  async (ctx, order: Order) => {
    await ctx.activity(withActivityOptions(checkStock, options), order);
    const [approval] = await ctx.waitForSignal(approve);
    const parcel = await ctx.activity(withActivityOptions(ship, options), order);
    return `${parcel}, approved by ${approval.by}`;
  },
  { signals: [approve] },
);

const worker = new Worker({
  endpoint: 'http://localhost:8080',
  token: 'dev-token',
  taskQueue: 'orders',
  workflows: [processOrder],
  activities: [
    implementActivity(checkStock, (ctx, order) => {
      console.log(`check stock for ${order.order_id}, attempt ${ctx.info.attemptNumber}`);
      if (ctx.info.attemptNumber < 3) throw new Error("the stock service doesn't answer");
      return 'in stock';
    }),
    implementActivity(ship, (_ctx, order) => {
      console.log(`ship ${order.order_id}`);
      return `${order.order_id} shipped`;
    }),
  ],
});

const stop = new AbortController();
process.once('SIGINT', () => stop.abort());
console.log('The worker is running. Stop it with Ctrl+C.');
await worker.run({ signal: stop.signal });
```

运行：

```bash
node worker.ts
```

</TabItem>
</Tabs>

让它继续运行，并用第二个终端执行后面的步骤。在那里也要设置上面的两个变量。

## 2. 启动订单 {#start-an-order}

```bash
dw workflow:start --type=orders.process --task-queue=orders \
  --workflow-id=order-1 --input='[{"order_id":"order-1"}]'
```

`--input` 是工作流的参数列表。任务队列将工作流与你的 Worker 连接起来，因此两者必须使用相同的名称。

Worker 的输出显示了失败的活动如何重试：

```text
check stock for order-1, attempt 1
check stock for order-1, attempt 2
check stock for order-1, attempt 3
```

程序故意让前两次尝试失败，因此 Worker 也会记录两条错误。代码中的选项允许尝试五次，每次间隔两秒，每次限时 30 秒。最后一次尝试仍失败时，错误会传到你的工作流；如果工作流不处理该错误，它就会失败。

## 3. 在订单等待时重启 Worker {#restart-the-worker}

订单现在正在等待批准：

```bash
dw workflow:describe order-1
```

按 Ctrl+C 停止 Worker，再用同一条命令启动它。订单还在，因为它的状态保存在 Server 上。Worker 也不会再次检查库存，因为那个结果已经记录下来了。

如果 Worker 停止时有活动正在运行，该活动会在 30 秒用完后重新交给 Worker。这需要重试策略：没有它，活动就已经用掉了唯一的一次尝试。

## 4. 批准订单 {#approve-the-order}

```bash
dw workflow:signal order-1 approve --input='[{"by":"Ada"}]'
dw workflow:describe order-1
```

Worker 会输出 `ship order-1`。订单已完成，输出为 `order-1 shipped, approved by Ada`。在 [Waterline](http://localhost:8080/waterline/) 中可以看到每一步，包括两次失败的尝试。

你自己的程序可以用 SDK 发送信号。参见[信号](./features/signals.md)。

## 5. 在订单等待时更改代码 {#change-the-code}

启动第二个订单，让它等待批准：

```bash
dw workflow:start --type=orders.process --task-queue=orders \
  --workflow-id=order-2 --input='[{"order_id":"order-2"}]'
```

现在要让新订单在等待批准之前先暂停五秒。Worker 继续一个未完成的运行时，会带着已记录的结果重新走一遍你的代码，因此 `order-2` 必须遇到与之前相同的步骤。`patched` 负责处理这一点：对新运行它返回 true，对已经走过此处的运行则返回 false。

<Tabs groupId="sdk-language">
<TabItem value="go" label="Go" default>

在包含 `workflow.AwaitSignal` 的那一行上方添加：

```go
if workflow.Patched(ctx, "pause-before-approval") {
	if err := workflow.Sleep(ctx, 5*time.Second); err != nil {
		return "", err
	}
}
```

</TabItem>
<TabItem value="php" label="PHP">

在包含 `$context->waitCondition` 的那一行上方添加：

```php
if ($context->patched('pause-before-approval')) {
    $context->sleep(5);
}
```

</TabItem>
<TabItem value="python" label="Python">

在包含 `ctx.wait_condition` 的那一行上方添加：

```python
if (yield ctx.patched("pause-before-approval")):
    yield ctx.sleep(5)
```

</TabItem>
<TabItem value="rust" label="Rust">

在包含 `ctx.next_signal` 的那一行上方添加：

```rust
if ctx.patched("pause-before-approval")? {
    ctx.sleep(Duration::from_secs(5)).await?;
}
```

</TabItem>
<TabItem value="typescript" label="TypeScript">

在包含 `ctx.waitForSignal` 的那一行上方添加：

```js
if (await ctx.patched('pause-before-approval')) {
  await ctx.sleep(5);
}
```

</TabItem>
</Tabs>

重启 Worker，批准 `order-2`，然后启动 `order-3`：

```bash
dw workflow:signal order-2 approve --input='[{"by":"Ada"}]'
dw workflow:start --type=orders.process --task-queue=orders \
  --workflow-id=order-3 --input='[{"order_id":"order-3"}]'
```

`order-2` 不暂停，直接发货。`order-3` 先暂停，然后等待它自己的批准。

如果忘了 `patched`，`order-2` 就会停在与代码不再匹配的地方。Waterline 会显示“Replay blocked”以及代码中的位置。请修正代码或换回旧代码，然后重启 Worker。之后运行会自行继续，最多等一分钟。要立即尝试，请运行 `dw workflow:repair order-2`。

在此期间到达的信号不会丢失。较大改动的规则见[版本控制](./features/versioning.md)。

## 当运行停滞不前时 {#when-something-does-not-move}

```bash
dw debug workflow order-2
```

它会说明运行在等待什么，还能找出最常见的原因：没有 Worker 在运行、Worker 使用了另一个任务队列，或者类型名称不一致。

## 下一步 {#next-steps}

- [活动选项](./defining-workflows/activities.md#options)：所有超时和重试设置。
- [故障与恢复](./failures-and-recovery.md)：出现故障时会发生什么，以及如何在代码中处理。
- [工作流约束](./constraints/workflow-constraints.md)：工作流代码中不能做的事，例如读取时钟。
- 你所用语言的指南：[Go](./polyglot/go.md)、[PHP](./polyglot/php.md)、[Python](./polyglot/python.md)、[Rust](./polyglot/rust.md)、[TypeScript](./polyglot/typescript.md)。
- 全部完成后，用[清理命令](./quickstart.md#clean-up)删除 Server。
