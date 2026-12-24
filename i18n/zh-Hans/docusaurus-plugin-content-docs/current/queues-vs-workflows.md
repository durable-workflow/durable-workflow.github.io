---
sidebar_position: 2.2
title: 队列与工作流
description: 什么时候用 Sidekiq、Celery、BullMQ 或 SQS 这样的任务队列就够了，哪些迹象说明流程已经超出队列的能力，以及迁移到持久工作流后会有什么变化。
tags:
  - concepts
  - queues
  - workflows
keywords:
  - 后台任务队列与工作流引擎对比
  - Sidekiq Celery BullMQ SQS 替代方案
  - 多步骤后台任务
  - 任务队列部分失败
  - 工作流编排与协同
---

import Tabs from '@theme/Tabs';
import TabItem from '@theme/TabItem';

# 队列与工作流 {#queues-vs-workflows}

任务队列把一项工作放到以后、放到另一台机器上执行，失败了就再试一次。持久工作流会记住一个多步骤流程进行到了哪里，在崩溃、部署或长时间等待之后，从那里接着执行。

如果每个任务都是独立的，**继续用队列**。如果你关心的是整个流程，并且正在写代码来记录每个流程走到了哪一步，**就用工作流**。

很多团队两者都用。运行良好的队列不必替换。

## 什么时候用队列就够了 {#when-a-queue-is-enough}

如果下面大多数情况都符合，就继续用队列：

- **一个任务只做一件事。** 发一封邮件、缩放一张图片、刷新一次缓存、投递一个 webhook。
- **整个重跑也没有坏处。** 把任务从头再执行一遍，结果还是一样。
- **没有人在等结果。** 后面没有步骤依赖这个任务的返回值。
- **你更需要吞吐量，而不是历史记录。** 工作流会把每一步都记录到数据库，因此一个步骤的开销比推送一条消息大。

队列能做的也不只是单个任务。[Sidekiq 的批处理](https://github.com/sidekiq/sidekiq/wiki/Batches)（Sidekiq Pro 功能）可以在一组任务全部结束时执行回调，[Celery 的 canvas](https://docs.celeryq.dev/en/stable/userguide/canvas.html) 可以组合出 chain、group 和 chord，[BullMQ 的 flow](https://docs.bullmq.io/guide/flows/) 可以让父任务等待子任务完成。如果你的流程是一条固定的链，或者是一次扇出加一个回调，用其中一种可能就够了。

## 哪些迹象说明队列不够用了 {#tipping-points}

| 你看到的现象 | 缺少什么 | 接着读 |
| --- | --- | --- |
| 重试时，已经成功的步骤又执行了一遍 | 每个已完成步骤的记录 | [部分失败](#partial-failures) |
| 有一个 `status` 列，还有一个定时任务不停地扫它 | 能自己醒来的流程 | [状态列与定时扫表](#status-and-cron) |
| 任务连续几天休眠、轮询或把自己重新入队 | 不占用 Worker 的等待 | [长时间等待与审批](#long-waits) |
| 函数还没执行完就超时 | 不受单次调用限制的工作 | [无服务器函数的时间限制](#serverless-timeouts) |
| 没人说得清某个订单为什么卡住 | 一个能看到完整流程的地方 | [协同与编排](#choreography-vs-orchestration) |

### 部分失败 {#partial-failures}

一个任务要扣款、预留库存、预约快递。库存服务宕机了，任务失败，队列从头重试。于是又扣了一次款。

各个队列对此都说得很明白。[Sidekiq](https://github.com/sidekiq/sidekiq/wiki/Best-Practices) 至少执行任务一次，并要求你把任务写成幂等的。[BullMQ](https://docs.bullmq.io/patterns/idempotent-jobs) 建议任务尽可能简单、尽可能保持原子性。[Amazon SQS 标准队列](https://docs.aws.amazon.com/AWSSimpleQueueService/latest/SQSDeveloperGuide/standard-queues-at-least-once-delivery.html)可能会多次投递同一条消息。

所以你要么拆分任务，要么保存步骤编号，跳过已经完成的部分。BullMQ 的文档把第二种做法称为[分步任务](https://docs.bullmq.io/patterns/process-step-jobs)：任务把当前步骤保存在自己的数据里，再据此决定执行哪个分支。只有两三个步骤时，这样做很好用。步骤再多，你就是在维护一个小型工作流引擎了。

工作流会替你保存每个已完成的步骤。重试只会重复失败的那一步，次数不超过你设置的上限。

### 状态列与定时扫表 {#status-and-cron}

先是给 `orders` 表加了一个 `status` 列，然后又有了 `status_changed_at`、`attempts` 和 `locked_by`。一个定时任务负责找出 `pending` 太久的行，另一个负责找出前一个漏掉的行。

现在，流程就散落在这些查询之间的缝隙里，每加一条规则就多一道缝隙。在工作流里，等待和截止时间都是代码，就写在它们所属的步骤旁边。参见[替换状态列和它的定时任务](./workflow-patterns.md#status-column-and-cron)。

### 长时间等待与审批 {#long-waits}

“三天后提醒对方，除非对方已经回复”，这种需求对队列来说很难，因为在那之前，消息总得存放在某个地方：

- [Celery 的文档](https://docs.celeryq.dev/en/stable/userguide/calling.html#eta-and-countdown)指出，不建议用 `eta` 和 `countdown` 安排很久以后的任务，因为 Worker 会立即取走这些任务，并一直放在内存里。
- [SQS 消息定时器](https://docs.aws.amazon.com/AWSSimpleQueueService/latest/SQSDeveloperGuide/sqs-message-timers.html)只能把消息延迟几分钟，而不是几天。需要更长的时间时，AWS 建议使用 EventBridge Scheduler。
- [Sidekiq](https://github.com/sidekiq/sidekiq/wiki/Scheduled-Jobs) 和 [BullMQ](https://docs.bullmq.io/guide/jobs/delayed) 可以把任务安排到以后执行，但“除非对方已经回复”这部分仍然要你自己写。

工作流可以等待[持久定时器](./features/timers.md)或[信号](./features/signals.md)，也可以同时等待两者，[哪个先到就用哪个](./features/condition-waits.md#wait-with-a-time-limit)。等待由 Server 保存，因此不占用 Worker。参见[带截止时间的审批](./workflow-patterns.md#approval-with-deadline)。

### 无服务器函数的时间限制 {#serverless-timeouts}

无服务器函数有最长运行时间。在 [AWS Lambda](https://docs.aws.amazon.com/lambda/latest/dg/configuration-timeout.html) 上，超时时间由你设置，但不能超过固定上限。运行时间更长的工作只能切成几段，还得让各段之间能重新衔接起来。

使用工作流时，函数只需启动流程，然后返回。参见[把函数做不完的工作交出去](./workflow-patterns.md#serverless-timeout)。如果你想完全留在 AWS 内，也可以看看 Lambda durable functions 和 Step Functions；[对比指南](./comparing-workflow-engines.md#cloud-state-machines)对两者都有介绍。

### 协同与编排 {#choreography-vs-orchestration}

在**协同**（choreography）方式中，每个服务对事件作出反应，再发布自己的事件。计费服务收到 `order.placed`，发出 `payment.captured`；仓库收到后，再发出 `stock.reserved`。各个服务保持独立。如果它们确实互不相干，这种方式很合适：数据分析、搜索索引和通知都可以对同一个订单作出反应，而订单不必关心它们。

当步骤之间互相依赖时，事情就难办了。整个流程只存在于各个订阅关系的总和之中，要回答“付款之后会发生什么”或“这个订单为什么停住了”，就得去读好几个代码库。

在**编排**（orchestration）方式中，由一个工作流调用每个步骤，并决定下一步做什么。步骤的顺序写在一个函数里，每次运行都有一份历史。代价是，工作流必须知道它调用的每一个步骤。

两者可以混用：必须保持一致的步骤用编排，其他关注者则通过发布事件来通知。

## 看看区别 {#example}

这个订单有三个步骤：扣款、预留库存和发货。仓库第一次处于“离线”状态，所以 `orders.reserve` 会失败一次。如果全部写在一个队列任务里，重试就会再次向客户扣款。在这里，只有预留库存会重试。

按照[快速入门](./quickstart.md#start-the-local-server)启动本地 Server 并安装一个 SDK，然后运行下面任意一个程序。每个示例都把工作流、活动、Worker 和客户端放在一个程序里，PHP 则分成两个程序。

<Tabs groupId="sdk-language">
<TabItem value="go" label="Go" default>

```go
package main

import (
	"context"
	"crypto/rand"
	"errors"
	"fmt"
	"log"
	"sync/atomic"
	"time"

	dw "go.durable-workflow.com/sdk"
	"go.durable-workflow.com/sdk/client"
	"go.durable-workflow.com/sdk/worker"
	"go.durable-workflow.com/sdk/workflow"
)

type Order struct {
	ID string `json:"id"`
}

var (
	FulfillOrder = dw.Workflow[Order, string]("orders.fulfill")
	Charge       = dw.Activity[Order, string]("orders.charge")
	Reserve      = dw.Activity[Order, string]("orders.reserve")
	Ship         = dw.Activity[Order, string]("orders.ship")

	charges, reservations, shipments atomic.Int32
)

func fulfillOrder(ctx workflow.Context, order Order) (string, error) {
	retry := workflow.ActivityOptions{RetryPolicy: &workflow.ActivityRetryPolicy{
		MaxAttempts: 5, Backoff: []time.Duration{time.Second},
	}}
	if _, err := workflow.CallActivityWithOptions(ctx, Charge, order, retry); err != nil {
		return "", err
	}
	if _, err := workflow.CallActivityWithOptions(ctx, Reserve, order, retry); err != nil {
		return "", err
	}
	return workflow.CallActivityWithOptions(ctx, Ship, order, retry)
}

func charge(_ context.Context, order Order) (string, error) {
	charges.Add(1)
	return "payment-" + order.ID, nil
}

func reserve(_ context.Context, order Order) (string, error) {
	if reservations.Add(1) == 1 {
		return "", errors.New("the warehouse is offline")
	}
	return "stock-" + order.ID, nil
}

func ship(_ context.Context, order Order) (string, error) {
	shipments.Add(1)
	return "parcel-" + order.ID, nil
}

func main() {
	ctx, cancel := context.WithTimeout(context.Background(), time.Minute)
	defer cancel()
	const endpoint, token, queue = "http://localhost:8080", "dev-token", "orders-go"

	var registry worker.Registry
	if err := errors.Join(
		worker.RegisterWorkflow(&registry, FulfillOrder, fulfillOrder),
		worker.RegisterActivity(&registry, Charge, charge),
		worker.RegisterActivity(&registry, Reserve, reserve),
		worker.RegisterActivity(&registry, Ship, ship),
	); err != nil {
		log.Fatal(err)
	}
	w := worker.New(&registry, worker.Config{
		Endpoint: endpoint, Token: token, TaskQueue: queue, WorkerID: "orders-" + rand.Text(),
	})
	go func() {
		if err := w.Run(ctx); err != nil && ctx.Err() == nil {
			log.Print(err)
		}
	}()
	defer w.Stop(context.Background())

	sdk, err := client.New(client.Config{Endpoint: endpoint, Token: token})
	if err != nil {
		log.Fatal(err)
	}
	handle, err := client.Start(ctx, sdk, FulfillOrder, client.StartOptions{
		WorkflowID: "order-" + rand.Text()[:8], TaskQueue: queue,
	}, Order{ID: "1042"})
	if err != nil {
		log.Fatal(err)
	}
	result, err := handle.Result(ctx)
	if err != nil {
		log.Fatal(err)
	}
	fmt.Printf("%s: charged %d, reserved %d, shipped %d\n",
		result, charges.Load(), reservations.Load(), shipments.Load())
}
```

</TabItem>
<TabItem value="php" label="PHP">

Worker 和客户端是两个独立的程序。把 Worker 保存为 `worker.php`：

```php
<?php

declare(strict_types=1);

require __DIR__.'/vendor/autoload.php';

use DurableWorkflow\Client;
use DurableWorkflow\Worker;
use DurableWorkflow\Worker\ActivityContext;
use DurableWorkflow\Worker\WorkflowContext;

$client = new Client('http://localhost:8080', token: 'dev-token');
$worker = new Worker($client, 'orders-php');

$worker->registerWorkflow(
    'orders.fulfill',
    static function (WorkflowContext $context, string $orderId): string {
        $retry = ['retry_policy' => ['max_attempts' => 5, 'backoff_seconds' => [1]]];
        $context->activity('orders.charge', [$orderId], $retry);
        $context->activity('orders.reserve', [$orderId], $retry);

        return $context->activity('orders.ship', [$orderId], $retry);
    },
);

$worker->registerActivity('orders.charge', static function (ActivityContext $context, string $orderId): string {
    echo "charge {$orderId}\n";

    return "payment-{$orderId}";
});

$reservations = 0;
$worker->registerActivity('orders.reserve', static function (ActivityContext $context, string $orderId) use (&$reservations): string {
    echo "reserve {$orderId}\n";
    if (++$reservations === 1) {
        throw new RuntimeException('the warehouse is offline');
    }

    return "stock-{$orderId}";
});

$worker->registerActivity('orders.ship', static function (ActivityContext $context, string $orderId): string {
    echo "ship {$orderId}\n";

    return "parcel-{$orderId}";
});

$worker->run();
```

把客户端保存为 `start.php`，并在 `php worker.php` 运行期间执行它：

```php
<?php

declare(strict_types=1);

require __DIR__.'/vendor/autoload.php';

use DurableWorkflow\Client;

$client = new Client('http://localhost:8080', token: 'dev-token');
$handle = $client->startWorkflow(
    workflowType: 'orders.fulfill',
    workflowId: 'order-'.bin2hex(random_bytes(4)),
    taskQueue: 'orders-php',
    input: ['1042'],
);

echo $handle->result(timeoutSeconds: 60)."\n";
```

Worker 会输出一次 `charge`、两次 `reserve` 和一次 `ship`。

</TabItem>
<TabItem value="python" label="Python">

```python
import asyncio
import uuid
from collections import Counter

from durable_workflow import ActivityRetryPolicy, Client, Worker, activity, workflow

calls = Counter()


@activity.defn(name="orders.charge")
async def charge(order_id: str) -> str:
    calls["charged"] += 1
    return f"payment-{order_id}"


@activity.defn(name="orders.reserve")
async def reserve(order_id: str) -> str:
    calls["reserved"] += 1
    if calls["reserved"] == 1:
        raise RuntimeError("the warehouse is offline")
    return f"stock-{order_id}"


@activity.defn(name="orders.ship")
async def ship(order_id: str) -> str:
    calls["shipped"] += 1
    return f"parcel-{order_id}"


@workflow.defn(name="orders.fulfill")
class FulfillOrder:
    def run(self, ctx, order_id):
        retry = ActivityRetryPolicy(max_attempts=5, backoff_seconds=[1])
        yield ctx.schedule_activity("orders.charge", [order_id], retry_policy=retry)
        yield ctx.schedule_activity("orders.reserve", [order_id], retry_policy=retry)
        return (yield ctx.schedule_activity("orders.ship", [order_id], retry_policy=retry))


async def main():
    workflow_id = f"order-{uuid.uuid4().hex[:8]}"
    async with Client("http://localhost:8080", token="dev-token") as client:
        handle = await client.start_workflow(
            workflow_type="orders.fulfill",
            task_queue="orders-python",
            workflow_id=workflow_id,
            input=["1042"],
        )
        worker = Worker(
            client,
            task_queue="orders-python",
            workflows=[FulfillOrder],
            activities=[charge, reserve, ship],
        )
        await worker.run_until(workflow_id=workflow_id, timeout=60.0)
        print(await handle.result(timeout=10.0), dict(calls))


asyncio.run(main())
```

</TabItem>
<TabItem value="rust" label="Rust">

```rust
use std::sync::atomic::{AtomicU32, Ordering::SeqCst};
use std::time::{Duration, SystemTime, UNIX_EPOCH};

use durable_workflow::{
    json, ActivityError, ActivityOptions, ActivityRetryPolicy, Client, Result, Worker,
    WorkflowResultOptions,
};

static CHARGES: AtomicU32 = AtomicU32::new(0);
static RESERVATIONS: AtomicU32 = AtomicU32::new(0);
static SHIPMENTS: AtomicU32 = AtomicU32::new(0);

#[tokio::main]
async fn main() -> Result<()> {
    let client = Client::builder("http://localhost:8080")
        .token(Some("dev-token".to_string()))
        .build()?;
    let mut worker = Worker::new(client.clone(), "orders-rust");

    worker.register_workflow("orders.fulfill", |ctx, order| async move {
        let retry = ActivityOptions::new().retry_policy(
            ActivityRetryPolicy::new(5).backoff_intervals([Duration::from_secs(1)]),
        );
        ctx.activity_with_options("orders.charge", retry.clone(), order.clone()).await?;
        ctx.activity_with_options("orders.reserve", retry.clone(), order.clone()).await?;
        ctx.activity_with_options("orders.ship", retry, order).await
    });
    worker.register_activity("orders.charge", |_ctx, _order| async move {
        CHARGES.fetch_add(1, SeqCst);
        Ok(json!("payment-1042"))
    });
    worker.register_activity("orders.reserve", |_ctx, _order| async move {
        if RESERVATIONS.fetch_add(1, SeqCst) == 0 {
            return Err(ActivityError::new("Offline", "the warehouse is offline").into());
        }
        Ok(json!("stock-1042"))
    });
    worker.register_activity("orders.ship", |_ctx, _order| async move {
        SHIPMENTS.fetch_add(1, SeqCst);
        Ok(json!("parcel-1042"))
    });
    worker.register().await?;

    let suffix = SystemTime::now().duration_since(UNIX_EPOCH).unwrap_or_default().as_millis();
    let handle = client
        .start_workflow("orders.fulfill", "orders-rust", &format!("order-{suffix}"), json!(["1042"]))
        .await?;
    let watcher = handle.clone();
    worker
        .run_until(async move {
            while !watcher.describe().await.is_ok_and(|run| run.is_terminal()) {
                tokio::time::sleep(Duration::from_millis(500)).await;
            }
        })
        .await?;

    println!(
        "{}: charged {}, reserved {}, shipped {}",
        handle.result(WorkflowResultOptions::default()).await?,
        CHARGES.load(SeqCst),
        RESERVATIONS.load(SeqCst),
        SHIPMENTS.load(SeqCst),
    );
    Ok(())
}
```

</TabItem>
<TabItem value="typescript" label="TypeScript">

```ts title="fulfill-order.ts"
import { Client } from '@durable-workflow/sdk/client';
import { implementActivity, Worker } from '@durable-workflow/sdk/worker';
import { defineActivity, defineWorkflow } from '@durable-workflow/sdk/workflow';

const retry = { retryPolicy: { maxAttempts: 5, backoffSeconds: [1] } };
const charge = defineActivity<[orderId: string], string>('orders.charge', retry);
const reserve = defineActivity<[orderId: string], string>('orders.reserve', retry);
const ship = defineActivity<[orderId: string], string>('orders.ship', retry);

const fulfillOrder = defineWorkflow('orders.fulfill', async (ctx, orderId: string) => {
  await ctx.activity(charge, orderId);
  await ctx.activity(reserve, orderId);
  return ctx.activity(ship, orderId);
});

const calls = { charged: 0, reserved: 0, shipped: 0 };
const connection = { endpoint: 'http://localhost:8080', token: 'dev-token' };
const taskQueue = 'orders-typescript';

const worker = new Worker({
  ...connection,
  taskQueue,
  workflows: [fulfillOrder],
  activities: [
    implementActivity(charge, (_ctx, orderId) => {
      calls.charged += 1;
      return `payment-${orderId}`;
    }),
    implementActivity(reserve, (_ctx, orderId) => {
      calls.reserved += 1;
      if (calls.reserved === 1) throw new Error('the warehouse is offline');
      return `stock-${orderId}`;
    }),
    implementActivity(ship, (_ctx, orderId) => {
      calls.shipped += 1;
      return `parcel-${orderId}`;
    }),
  ],
});
const stop = new AbortController();
const running = worker.run({ signal: stop.signal });

try {
  const handle = await new Client(connection).start(fulfillOrder, {
    workflowId: `order-${crypto.randomUUID().slice(0, 8)}`,
    taskQueue,
    args: ['1042'],
  });
  console.log(await handle.result({ timeoutMs: 60_000 }), calls);
} finally {
  stop.abort();
  await running;
}
```

</TabItem>
</Tabs>

**预期结果：** 得到 `parcel-1042`，其中扣款一次，尝试预留库存两次，发货一次。扣款没有重复，因为 Server 已经记录了它的结果。

如果你中途停止程序，它的订单会在 Server 上保持未关闭状态。下次运行时，Worker 会把那个订单也做完，这时的计数会包含两个订单。

## 工作流解决不了什么 {#what-stays-your-job}

- **活动仍然需要幂等。** 如果 Worker 扣了款，却在上报之前崩溃，上面的重试策略会把这次扣款交给另一个 Worker。[没有策略时](./defining-workflows/activities.md#options)，活动则会失败，尽管卡已经扣了款。请把[活动执行 ID](./constraints/execution-guarantees.md#default-idempotency-surfaces) 作为幂等键传给支付服务商。
- **工作流代码必须是确定性的。** SDK 通过重放工作流代码来重建状态，因此读取时钟、生成随机值和网络调用都应该放在活动里。参见[工作流约束](./constraints/workflow-constraints.md)。
- **你要多运维一个服务。** [Server](./polyglot/server.md) 和它的数据库都需要部署、备份和升级。
- **修改代码要小心。** 尚未关闭的运行会用你的新代码重放。参见[版本管理](./features/versioning.md)。

## 一次只迁移一个流程 {#move-one-process}

1. **先挑最让你头疼的流程。** 找那个有状态列、有定时扫表任务，运维手册里还专门写了处理办法的流程。单步任务留在队列里。
2. **把它的步骤改成活动。** 每个任务的主体代码通常可以原样搬过来。
3. **把步骤的顺序写成工作流。** 用你自己的数据给每次运行一个 ID，例如 `order-1042`。这样，流程尚未关闭时再次启动，会被[拒绝或复用](./defining-workflows/starting-workflows.md#instance-ids-and-run-ids)，而不会多出一份。
4. **只把新的工作交给它。** 你的 Web 应用或现有的队列任务都可以启动工作流。旧任务就让它们在原处做完。
5. 等最后一行旧数据处理完，**删掉定时扫表任务**。

## 后续步骤 {#next-steps}

- [工作流模式](./workflow-patterns.md)：审批、智能体循环、状态表、saga，以及从无服务器函数交出工作。
- [工作流引擎对比](./comparing-workflow-engines.md)：Durable Workflow 适合什么场景，什么时候该选别的工具。
- [快速入门](./quickstart.md)：运行你的第一个工作流。
