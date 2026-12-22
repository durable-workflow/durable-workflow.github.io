---
sidebar_position: 10
description: Durable Workflow Server、任务队列和 Worker 如何运行一个工作流、记录其历史并重放它，从启动一直到完成。
---

import Tabs from '@theme/Tabs';
import TabItem from '@theme/TabItem';
import ThemedImage from '@site/src/components/ThemedImage';

# 工作原理 {#how-it-works}

Durable Workflow Server 保存每个工作流的历史，并通过任务队列把工作交给 Worker。
Worker 是你自己的进程，用 Go、PHP、Python、Rust 或 TypeScript SDK 编写。
它们通过 HTTP 轮询 Server，运行工作流和活动代码，并上报结果。
Server 从不运行你的代码；你的 Worker 也从不写入 Server 的数据库。

## Server {#the-server}

Server 拥有每个工作流的持久状态：

- **历史。** 每次运行都有一个有序、只追加的带类型事件列表，例如
  `WorkflowStarted`、`ActivityScheduled`、`ActivityCompleted`、
  `TimerFired`、`SignalReceived` 和 `WorkflowCompleted`。Server 把它保存在
  自己的 SQLite、PostgreSQL 或 MySQL 数据库中。
- **任务。** 工作流任务请求 Worker 决定一次运行接下来做什么。活动任务请求 Worker
  运行一次活动尝试。每个任务都属于一个任务队列，Server 每次只把它租给一个 Worker。
- **定时器和截止时间。** Server 自己触发持久定时器，并强制执行活动超时、运行超时和执行超时，
  因此即使没有任何 Worker 在运行，它们依然有效。
- **校验。** Server 在记录每个启动、信号、更新和工作流任务完成之前都会进行检查，
  并拒绝会违反[结构限制](./constraints/structural-limits.md)的工作。

## Worker 与任务队列 {#workers-and-task-queues}

Worker 注册它能运行的工作流和活动类型，并对一个任务队列进行长轮询。
当某个任务就绪时，Server 会把它租给一个正在轮询的 Worker：

- 对于**工作流任务**，Worker 会收到运行的历史，依据该历史运行工作流函数，
  然后用一个命令列表完成该任务，例如 `schedule_activity`、`start_timer` 或 `complete_workflow`。
  Server 在一个事务中把这些命令记录为历史事件，并创建它们所需的任务。
- 对于**活动任务**，Worker 运行该活动，并用其结果或失败完成该任务。
  Server 记录结果，并创建一个工作流任务，让工作流可以继续执行。

Worker 会为长时间的任务发送心跳。如果工作流任务的租约过期，Server 会把该任务提供给另一个 Worker。
如果活动的租约过期，这次尝试就用掉了，只有[重试策略](./polyglot/activity-options.md#default-attempts)允许时，
Server 才会调度另一次尝试。
线上契约参见 [Worker 协议](./polyglot/worker-protocol.md)。

## 重放 {#replay}

工作流不是一个长期运行的进程。在两个任务之间，没有任何 Worker 把它保存在内存中。
每个工作流任务都会从历史中重放运行：SDK 从头运行工作流函数，
对于历史已经给出答案的每个持久调用，都会立即返回其记录下来的结果。
当函数到达一个历史尚未给出答案的调用时，SDK 会把它作为新命令发送给 Server，
该工作流任务随即结束。

正是重放让工作流能够在 Worker 重启、部署和机器故障后存活下来，而不会丢失进度。
这也是工作流代码必须是[确定性的](./constraints/workflow-constraints.md)原因：
重放必须以相同的顺序发出相同的调用。作为一种优化，Worker 可以在两个任务之间
把运行的状态保存在内存中，这称为[粘性执行](./features/sticky-execution.md)，
但冷重放始终会得到相同的结果。

## 示例 {#example}

这个工作流先预留库存，再向客户扣款。

<Tabs groupId="sdk-language">
<TabItem value="go" label="Go" default>

```go
package orders

import (
	dw "go.durable-workflow.com/sdk"
	"go.durable-workflow.com/sdk/workflow"
)

type Order struct {
	ID     string
	Amount int64
}

var (
	ProcessOrder = dw.Workflow[Order, string]("orders.process")
	Reserve      = dw.Activity[Order, string]("orders.reserve")
	Charge       = dw.Activity[Order, string]("orders.charge")
)

func processOrder(ctx workflow.Context, order Order) (string, error) {
	if _, err := workflow.CallActivity(ctx, Reserve, order); err != nil {
		return "", err
	}
	return workflow.CallActivity(ctx, Charge, order)
}
```

</TabItem>
<TabItem value="php" label="PHP">

```php
<?php

use DurableWorkflow\Attribute\Workflow;
use DurableWorkflow\Worker\WorkflowContext;

final class OrderWorkflow
{
    #[Workflow('orders.process')]
    public function run(WorkflowContext $context, string $orderId, int $amount): string
    {
        $context->activity('orders.reserve', [$orderId]);

        return $context->activity('orders.charge', [$orderId, $amount]);
    }
}
```

</TabItem>
<TabItem value="python" label="Python">

```python
from durable_workflow import workflow


@workflow.defn(name="orders.process")
class OrderWorkflow:
    def run(self, ctx, order_id, amount):
        yield ctx.schedule_activity("orders.reserve", [order_id])
        return (yield ctx.schedule_activity("orders.charge", [order_id, amount]))
```

</TabItem>
<TabItem value="rust" label="Rust">

```rust
use durable_workflow::{json, Worker};

pub fn register(worker: &mut Worker) {
    worker.register_workflow("orders.process", |ctx, input| async move {
        let order_id = input.get(0).cloned().unwrap_or_default();
        ctx.activity("orders.reserve", json!([order_id])).await?;
        ctx.activity("orders.charge", input).await
    });
}
```

</TabItem>
<TabItem value="typescript" label="TypeScript">

```ts title="process-order.ts"
import { defineActivity, defineWorkflow } from '@durable-workflow/sdk/workflow';

const reserve = defineActivity<[orderId: string], string>('orders.reserve');
const charge = defineActivity<[orderId: string, amount: number], string>('orders.charge');

export const processOrder = defineWorkflow('orders.process', async (ctx, orderId: string, amount: number) => {
  await ctx.activity(reserve, orderId);
  return ctx.activity(charge, orderId, amount);
});
```

</TabItem>
</Tabs>

## 时序 {#sequence}

<ThemedImage
  lightSrc="https://mermaid.ink/img/pako:eNqtk8FugzAMhl_FyrndA3CYhNh5Fw5ckKoscUvUkDDHaVdVffclpVRlTJM2jQuR_f32bwfOQnmNogAR8D2iU_hi5I5k3zpIzyCJjTKDdAwVyACVNeh4maxzskY6IC2TTU42nvZb649wTIfvqDJTpWJzMHyaUdX6-bkuIHCiwZNGCk8DeYUhjEC9TkRVXEW5x8boFVB06T0CzVhh8NbeIWAZ9g_6prhG4Gi4g84E9nSaqZXvB4uMyYnqUEeLGznZvbkiDHkHo6x8aHoHvzQti5-kU8fRUyKi5T8OtI2JnE316lNhny4MEkg4WJnceeAOweEHg44k3yyCktb-dg-qk7RbruF6KXNmdS_3b4MtbE6nzVSwdWIFokfqpdH54z9nZSvS7D22KdAKjVuZty1ad8mwjOzrk1MpyRSTbREHLXn6XW7hyydtwRxk?type=png"
  darkSrc="https://mermaid.ink/img/pako:eNqtk8FugzAMhl_FyrndA3CYhNh5Fw5ckKoscUvUkDAnaVdVffc5pVRlTJM2jQuR_f32bwfOQnmNogAR8D2hU_hi5I5k3zrgZ5AUjTKDdBEqkAEqa9DFZbLOyRrpgLRMNjnZeNpvrT_CkQ_fUWWmShXNwcTTjKrWz891ASEyDZ40UngayCsMYQTqNRNVcRXlHhujV0DJ8XsEmrHC4K29QxBl2D_om-IagaOJHXQmRE-nmVr5frAYkZ2oDnWyuJGT3ZsrwpB3MMrKh6Z38EvTsvhJOnUcPTGRbPzjQNvE5GyqV8-FPV8YMEg4WMnuPMQOweFHBJ1IvlkEJa397R5UJ2m3XMP1UubM6l7u3wZb2JxOm6lg68QKRI_US6Pzx3_Oylbw7D22HGiFlrRvResumZQp-vrkFGciJfYs0qBlnP6VW_jyCQ5BGyE?type=png"
  lightLink="https://mermaid.live/edit#pako:eNqtk8FugzAMhl_FyrndA3CYhNh5Fw5ckKoscUvUkDDHaVdVffclpVRlTJM2jQuR_f32bwfOQnmNogAR8D2iU_hi5I5k3zpIzyCJjTKDdAwVyACVNeh4maxzskY6IC2TTU42nvZb649wTIfvqDJTpWJzMHyaUdX6-bkuIHCiwZNGCk8DeYUhjEC9TkRVXEW5x8boFVB06T0CzVhh8NbeIWAZ9g_6prhG4Gi4g84E9nSaqZXvB4uMyYnqUEeLGznZvbkiDHkHo6x8aHoHvzQti5-kU8fRUyKi5T8OtI2JnE316lNhny4MEkg4WJnceeAOweEHg44k3yyCktb-dg-qk7RbruF6KXNmdS_3b4MtbE6nzVSwdWIFokfqpdH54z9nZSvS7D22KdAKjVuZty1ad8mwjOzrk1MpyRSTbREHLXn6XW7hyydtwRxk"
  darkLink="https://mermaid.live/edit#pako:eNqtk8FugzAMhl_FyrndA3CYhNh5Fw5ckKoscUvUkDAnaVdVffc5pVRlTJM2jQuR_f32bwfOQnmNogAR8D2hU_hi5I5k3zrgZ5AUjTKDdBEqkAEqa9DFZbLOyRrpgLRMNjnZeNpvrT_CkQ_fUWWmShXNwcTTjKrWz891ASEyDZ40UngayCsMYQTqNRNVcRXlHhujV0DJ8XsEmrHC4K29QxBl2D_om-IagaOJHXQmRE-nmVr5frAYkZ2oDnWyuJGT3ZsrwpB3MMrKh6Z38EvTsvhJOnUcPTGRbPzjQNvE5GyqV8-FPV8YMEg4WMnuPMQOweFHBJ1IvlkEJa397R5UJ2m3XMP1UubM6l7u3wZb2JxOm6lg68QKRI_US6Pzx3_Oylbw7D22HGiFlrRvResumZQp-vrkFGciJfYs0qBlnP6VW_jyCQ5BGyE"
  alt="时序图：客户端启动 orders.process；工作流 Worker 轮询到一个工作流任务并调度 orders.reserve；活动 Worker 运行它；工作流 Worker 重放历史并调度 orders.charge；它完成后，工作流 Worker 再次重放并完成工作流。"
/>

1. 客户端启动 `orders.process`。Server 记录 `WorkflowStarted`，
   创建第一个工作流任务，并返回工作流 ID 和运行 ID。
2. 工作流 Worker 轮询任务队列，收到带有运行历史的任务。工作流函数到达
   `orders.reserve`，而历史尚未给出它的答案，因此 Worker 用一个
   `schedule_activity` 命令完成该任务。Server 记录 `ActivityScheduled`，
   并创建一个活动任务。
3. 活动 Worker 轮询，运行 `orders.reserve` 并完成该任务。Server 记录
   `ActivityCompleted`，并创建一个工作流任务。
4. 工作流 Worker 收到带有完整历史的任务，并从头重放函数。`orders.reserve`
   返回其记录下来的结果而不会再次运行，函数随后到达 `orders.charge`。
   Worker 调度它，活动 Worker 像之前一样运行它。
5. 最后一个工作流任务重放两个已记录的结果，函数返回，Worker 用
   `complete_workflow` 完成该任务。Server 记录 `WorkflowCompleted`，运行随即关闭。

同一个 Worker 进程可以同时轮询工作流任务和活动任务；图中把它们分开展示，
是因为 Server 可能把每个任务交给不同的 Worker。

## 执行保证 {#execution-guarantees}

- **工作流代码会被重放。** 再次投递工作流任务会从历史重建状态，
  并再次运行确定性的工作流代码。重放不会重复外部效果。
- **活动可能运行不止一次。** 重试策略决定一个活动有多少次尝试：
  [除非你设置更多，否则只有一次](./polyglot/activity-options.md#default-attempts)。
- **活动标识是持久的。** `activity_execution_id` 指代一个逻辑活动及其所有重试，
  `activity_attempt_id` 指代一次尝试。请把 `activity_execution_id`
  用作远程系统的默认幂等键。

完整契约参见[执行保证与幂等性](./constraints/execution-guarantees.md)、
[活动执行模型](./features/activity-execution-model.md)和
[故障与恢复](./failures-and-recovery.md)。
