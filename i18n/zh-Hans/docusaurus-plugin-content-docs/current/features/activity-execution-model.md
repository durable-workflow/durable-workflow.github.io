---
sidebar_position: 22
title: 活动执行模型
description: Durable Workflow Server 如何调度、租出、重试和记录活动，以及本地活动、Worker 会话和粘性执行如何改变工作的运行位置，并附有 Go、PHP、Python、Rust 和 TypeScript SDK 示例。
tags:
  - activities
  - workers
  - execution
keywords:
  - 活动执行模型
  - 活动租约
  - 本地活动
  - Worker 会话
  - 粘性执行
  - 任务派发
---

import Tabs from '@theme/Tabs';
import TabItem from '@theme/TabItem';

# 活动执行模型 {#activity-execution-model}

活动是可能带有副作用的工作单元：一次 HTTP 调用、一次数据库写入、一次文件上传。
工作流代码请求它，Server 把它保存为一个持久任务，Worker 在租约下运行它。
本页跟随一个普通活动走过 Server 的处理过程，然后介绍改变活动工作运行位置的三种方式：
本地活动、Worker 会话和粘性执行。

## 普通活动 {#ordinary-activities}

普通活动会经过以下步骤：

1. 工作流代码调用一个活动。Worker 返回一个 `schedule_activity` 命令，
   其中包含活动类型、实参、可选的任务队列、超时、重试策略和取消策略。
2. Server 在接受工作流任务完成时记录 `ActivityScheduled`，并在指定的队列上
   （或在工作流的队列上）创建一个活动任务。
3. 一个轮询该队列且与该运行的构建兼容的 Worker 领取该任务。Server 按活动任务超时
   （默认 300 秒）租出该尝试，记录 `ActivityStarted`，并把实参、重试策略、
   截止时间和活动的标识发送给该 Worker。
4. Worker 运行活动代码。[心跳](./heartbeats.md)会续订租约并上报进度。
5. Worker 完成该尝试或使其失败。Server 记录 `ActivityCompleted` 或
   `ActivityFailed`，并给运行创建一个工作流任务，于是工作流代码带着结果或错误恢复执行。

如果[重试策略](../polyglot/activity-options.md#default-attempts)还有剩余尝试，
可重试的失败、过期的租约或（schedule-to-close 以外的）超时会改为记录 `ActivityRetryScheduled`，
新的尝试会在任务队列中等待其退避时间结束。没有策略时只有一次尝试。`ActivityTimedOut` 记录一个结束该活动的超时，
`ActivityCancelled` 记录一次取消。来自租约已过期、或已被更新的尝试取代的尝试的
完成或失败会被拒绝，因此始终只会记录一个结果。

队列上任何兼容的 Worker 都可以运行任何一次尝试，因此重试可能落在另一个进程、
主机或构建上，而较早的尝试可能已经完成了工作。所以请让活动保持幂等，以其逻辑活动执行 ID
（在各次重试之间保持不变）或某个业务键作为键。参见
[执行保证](../constraints/execution-guarantees.md#activity-execution-is-at-least-once)、
[活动选项](../polyglot/activity-options.md)和
[任务匹配与派发](../polyglot/task-matching-dispatch.md)。

## 活动工作在哪里运行 {#placement}

Server 对普通模型提供三种改变。每一种都是 Server 与 Worker 之间的契约：
不支持它的 Worker 会把工作留给支持它的 Worker，而正确性从不依赖于某个特定进程保持运行。

| 原语 | 改变了什么 | Go | PHP | Python | Rust | TypeScript |
| --- | --- | --- | --- | --- | --- | --- |
| [本地活动](./local-activities.md) | 活动在工作流任务内部、在持有该任务的 Worker 上运行，没有活动任务。 | 1.10.0 及更高版本，需要 Worker 显式启用 | 是 | 是 | 3.1.0 及更高版本，需要 Worker 显式启用 | 是，但须在取消作用域和组合器之外 |
| [Worker 会话](./worker-sessions.md) | 一系列普通活动在持有会话租约的那一个 Worker 上运行。 | 1.14.0 及更高版本，需要 Worker 显式启用 | 是 | 是 | 3.2.0 及更高版本，需要 Worker 显式启用 | 0.4.0 及更高版本，需要 Worker 显式启用 |
| [粘性执行](./sticky-execution.md) | Worker 在两个工作流任务之间把运行的重放状态保存在内存中。 | 1.13.0 及更高版本，需要 Worker 显式启用 | 是 | 需显式启用的有界缓存 | 需显式启用的有界缓存 | 0.4.0 及更高版本，默认开启 |

各 SDK 协商哪些能力，参见[可移植 Worker 亲和性](../polyglot/portable-worker-affinity.md)
中的支持矩阵。

## 普通活动与本地活动 {#ordinary-and-local}

每个示例都先以普通活动调用 `orders.price` 活动，再以本地活动调用 `orders.validate`。
本地活动必须与工作流注册在同一个 Worker 上。

<Tabs groupId="sdk-language">
<TabItem value="go" label="Go" default>

```go
package orders

import (
	dw "go.durable-workflow.com/sdk"
	"go.durable-workflow.com/sdk/workflow"
)

type Order struct {
	ID string
}

var (
	Price    = dw.Activity[Order, float64]("orders.price")
	Validate = dw.Activity[Order, bool]("orders.validate")
)

func priceOrder(ctx workflow.Context, order Order) (float64, error) {
	price, err := workflow.CallActivity(ctx, Price, order)
	if err != nil {
		return 0, err
	}
	if _, err := workflow.CallLocalActivity(ctx, Validate, order); err != nil {
		return 0, err
	}
	return price, nil
}
```

Worker 通过 `worker.Config{LocalActivities: true}` 显式启用。参见
[Go 本地活动](../polyglot/go.md#local-activities)。

</TabItem>
<TabItem value="php" label="PHP">

```php
<?php

use DurableWorkflow\Attribute\Workflow;
use DurableWorkflow\Worker\WorkflowContext;

final class PriceOrderWorkflow
{
    #[Workflow('orders.price-order')]
    public function run(WorkflowContext $context, string $orderId): float
    {
        $price = $context->activity('orders.price', [$orderId]);
        $context->localActivity('orders.validate', [$orderId]);

        return $price;
    }
}
```

`localActivity()` 以第三个参数接受重试和超时选项，但不接受任务队列。

</TabItem>
<TabItem value="python" label="Python">

```python
from durable_workflow import workflow


@workflow.defn(name="orders.price-order")
class PriceOrder:
    def run(self, ctx, order_id):
        price = yield ctx.schedule_activity("orders.price", [order_id])
        yield ctx.local_activity("orders.validate", [order_id])
        return price
```

`local_activity()` 接受 `retry_policy`、`start_to_close_timeout`、
`schedule_to_close_timeout`、`heartbeat_timeout` 和 `cancellation_policy`。

</TabItem>
<TabItem value="rust" label="Rust">

```rust
use durable_workflow::{json, Worker};

pub fn register(worker: &mut Worker) {
    worker.register_workflow("orders.price-order", |ctx, input| async move {
        let order_id = input.get(0).cloned().unwrap_or_default();
        let price = ctx.activity("orders.price", json!([order_id.clone()])).await?;
        ctx.local_activity("orders.validate", json!([order_id])).await?;
        Ok(price)
    });
}
```

Worker 通过 `.local_activities(true)` 显式启用。
`local_activity_with_options()` 接受一个 `LocalActivityOptions`。

</TabItem>
<TabItem value="typescript" label="TypeScript">

```ts title="price-order.ts"
import { defineActivity, defineWorkflow } from '@durable-workflow/sdk/workflow';

const price = defineActivity<[orderId: string], number>('orders.price');
const validate = defineActivity<[orderId: string], boolean>('orders.validate');

export const priceOrder = defineWorkflow('orders.price-order', async (ctx, orderId: string) => {
  const amount = await ctx.activity(price, orderId);
  await ctx.localActivity(validate, orderId);
  return amount;
});
```

本地活动需要 Server 的 `local_activities` 能力，并且只在根作用域中、
组合器之外运行。参见
[TypeScript 本地活动](../polyglot/typescript.md#local-activities)。

</TabItem>
</Tabs>

## 本地活动 {#local-activities}

本地活动在持有工作流任务的 Worker 上、在其持有该任务期间运行。Worker 把结果和每次尝试
随该任务的完成一起，作为一个 `record_local_activity` 命令发送，Server 记录的活动事件
与普通活动相同，并标记为 `execution_mode: local`。之后的工作流任务会重放已记录的结果，
而不会再次运行该活动。

本地活动没有活动任务、没有任务队列，也没有单独的租约：活动运行期间，Worker 会续订
工作流任务的租约，重试则在它持有该任务期间等待。如果 Worker 在完成之前失去了该任务，
下一个 Worker 会从头再次运行该活动。请只把本地活动用于短小、幂等、
不需要自己的队列或 Worker 集群的工作，例如一次校验或一次缓存读取。

## Worker 会话 {#worker-sessions}

Worker 会话把一系列普通活动固定到一个 Worker 上，适用于必须复用该进程本地资源的工作，
例如 GPU、挂载的卷或已加载的模型。Worker 租用一个具名会话，通过心跳续订它，并关闭它。
Server 只把会话中的活动提供给持有会话租约的 Worker，并且只提供给支持
`worker_sessions` 的注册。

会话中的每个活动仍然是普通活动，有自己的任务、租约、超时、重试和事件。
会话只限定由哪个 Worker 运行它。参见 [Worker 会话](./worker-sessions.md)。

## 粘性执行 {#sticky-execution}

粘性执行在两个工作流任务之间，把运行的重放状态保留在 Worker 的内存中。
一次工作流任务完成可以在一段时间内为该 Worker 认领该运行。路由不会改变：
任何符合条件的 Worker 都可以领取该运行的下一个任务，领取结果会告诉 Worker
应当在其缓存中查找该运行，还是从历史重放它。正确性始终建立在缓存未命中、重启、
排空或滚动发布之后从历史重放的基础上，因此工作流代码不得在历史之外保存状态。参见
[粘性执行](./sticky-execution.md)。

## 选择原语 {#choosing-a-primitive}

- 把确定性的分支和计算放在工作流代码中。
- 用[副作用](./side-effects.md)记录不需要重试、超时或心跳的非确定性值，
  例如随机 ID。
- 对于应当作为活动出现在历史中、但不需要队列路由的短小可重试工作，使用本地活动。
- 对于远程调用、慢速 I/O、CPU 密集型工作、专用 Worker 集群，或必须在工作流的
  Worker 丢失后依然存活的工作，使用普通[活动](../defining-workflows/activities.md)。
- 当多个普通活动必须在同一个 Worker 上运行时，使用 Worker 会话。
