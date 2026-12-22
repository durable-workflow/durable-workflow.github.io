---
sidebar_position: 2
title: 活动
description: 定义处理副作用的活动，在工作流代码中以重试、超时和任务队列路由调用它们，并利用其持久标识实现幂等。
tags:
  - authoring
  - activities
  - retries
keywords:
  - 持久工作流活动
  - 活动选项
  - 活动执行 ID
---

import Tabs from '@theme/Tabs';
import TabItem from '@theme/TabItem';

# 活动 {#activities}

活动是带有副作用的工作单元，例如一次 API 请求、一次数据库写入或一封邮件。
活动和工作流一样在你的 Worker 上运行，但它们不会被重放。Server 负责调度活动、
重试活动、强制执行其截止时间，并把结果记录在工作流的历史中。

:::note 持久执行契约
普通活动是任务队列上的一个任务，任何注册了其类型的 Worker 都可以领取。
[本地活动](/docs/features/local-activities)在工作流任务期间于工作流 Worker
内部运行短时活动，并且仍会记录活动历史。[Worker 会话](/docs/features/worker-sessions)
让多个活动调用保持在同一个 Worker 上。[粘性执行](/docs/features/sticky-execution)
是一种重放优化，而不是正确性契约。准确契约参见
[活动执行模型](/docs/features/activity-execution-model)。
:::

## Server 记录什么 {#what-the-server-records}

当工作流代码调用活动时，Worker 会返回一个 `schedule_activity` 命令。
随后 Server 会：

- 记录一个 `ActivityScheduled` 事件，并创建一个带有稳定
  `activity_execution_id` 的**活动执行**；
- 把活动任务放到命令的 `queue` 上；如果调用没有指定队列，则放到工作流的任务队列上；
- 每当有 Worker 领取该任务时，创建一个带有自己 `activity_attempt_id` 的**尝试**，
  并把该尝试租给这个 Worker；
- 随命令记录重试策略和超时，按所记录的策略重试失败的尝试，
  并让超过截止时间的尝试失败；
- 只记录一次 `ActivityCompleted` 或 `ActivityFailed`，并用一个新的工作流任务唤醒工作流。

在 Native Server 3.35.0 及更高版本中，如果活动既没有设置 start-to-close、
schedule-to-close，也没有设置心跳超时，就会获得
[一小时的默认截止时间](../polyglot/activity-options.md#default-remote-activity-deadline)。
如果某次尝试已经关闭（例如因为租约到期），Server 会拒绝它的迟到完成。

## 定义并调用活动 {#define-and-call}

每个示例都定义了 `orders.charge`，并在工作流中于 `payments` 队列上调用它：
最多尝试五次，重试间隔为 1、2、4 和 8 秒，每次尝试限时 30 秒。

<Tabs groupId="sdk-language">
<TabItem value="go" label="Go" default>

```go
package orders

import (
	"context"
	"time"

	dw "go.durable-workflow.com/sdk"
	"go.durable-workflow.com/sdk/worker"
	"go.durable-workflow.com/sdk/workflow"
)

type ChargeInput struct {
	OrderID string
	Amount  int64
}

var Charge = dw.Activity[ChargeInput, string]("orders.charge")

func charge(ctx context.Context, input ChargeInput) (string, error) {
	worker.ActivityLogger(ctx).Info("charging", "order", input.OrderID)
	return "receipt-" + input.OrderID, nil
}

func chargeOrder(ctx workflow.Context, input ChargeInput) (string, error) {
	return workflow.CallActivityWithOptions(ctx, Charge, input, workflow.ActivityOptions{
		TaskQueue:           "payments",
		StartToCloseTimeout: 30 * time.Second,
		RetryPolicy: &workflow.ActivityRetryPolicy{
			MaxAttempts: 5,
			Backoff:     []time.Duration{1 * time.Second, 2 * time.Second, 4 * time.Second, 8 * time.Second},
		},
	})
}
```

用 `worker.RegisterActivity(&registry, Charge, charge)` 注册该函数。
参见 Go SDK 指南中的[活动](../polyglot/go.md#activities)。

</TabItem>
<TabItem value="php" label="PHP">

```php
<?php

use DurableWorkflow\Attribute\Activity;
use DurableWorkflow\Attribute\Workflow;
use DurableWorkflow\Worker\ActivityContext;
use DurableWorkflow\Worker\WorkflowContext;

final class PaymentActivities
{
    #[Activity('orders.charge')]
    public function charge(ActivityContext $context, string $orderId, int $amount): string
    {
        return "receipt-{$orderId}";
    }
}

final class ChargeOrderWorkflow
{
    #[Workflow('orders.charge-order')]
    public function run(WorkflowContext $context, string $orderId, int $amount): string
    {
        return $context->activity('orders.charge', [$orderId, $amount], [
            'queue' => 'payments',
            'start_to_close_timeout' => 30,
            'retry_policy' => [
                'max_attempts' => 5,
                'backoff_seconds' => [1, 2, 4, 8],
            ],
        ]);
    }
}
```

参见 PHP SDK 指南中的[活动重试上下文与所属运行](../polyglot/php.md#activity-retry-context)。

</TabItem>
<TabItem value="python" label="Python">

```python
from durable_workflow import ActivityRetryPolicy, activity, workflow


@activity.defn(name="orders.charge")
async def charge(order_id: str, amount: int) -> str:
    return f"receipt-{order_id}"


@workflow.defn(name="orders.charge-order")
class ChargeOrderWorkflow:
    def run(self, ctx, order_id, amount):
        return (yield ctx.schedule_activity(
            "orders.charge",
            [order_id, amount],
            queue="payments",
            start_to_close_timeout=30,
            retry_policy=ActivityRetryPolicy(max_attempts=5, backoff_seconds=[1, 2, 4, 8]),
        ))
```

参见 Python SDK 指南中的[定义活动](../polyglot/python.md#defining-activities)。

</TabItem>
<TabItem value="rust" label="Rust">

```rust
use std::time::Duration;

use durable_workflow::{ActivityOptions, ActivityRetryPolicy, Worker};

pub fn register(worker: &mut Worker) {
    worker.register_typed_activity_args(
        "orders.charge",
        |_ctx, (order_id, _amount): (String, u64)| async move {
            Ok(format!("receipt-{order_id}"))
        },
    );

    worker.register_workflow("orders.charge-order", |ctx, input| async move {
        ctx.activity_with_options(
            "orders.charge",
            ActivityOptions::new()
                .task_queue("payments")
                .start_to_close_timeout(Duration::from_secs(30))
                .retry_policy(
                    ActivityRetryPolicy::new(5).backoff_intervals([1, 2, 4, 8].map(Duration::from_secs)),
                ),
            input,
        )
        .await
    });
}
```

参见 Rust SDK 指南中的[位置活动实参](../polyglot/rust.md#positional-activity-arguments)
和[活动重试退避](../polyglot/rust.md#activity-retry-backoff)。

</TabItem>
<TabItem value="typescript" label="TypeScript">

```ts title="charge.ts"
import { implementActivity } from '@durable-workflow/sdk/worker';
import { defineActivity, defineWorkflow, withActivityOptions } from '@durable-workflow/sdk/workflow';

export const charge = defineActivity<[orderId: string, amount: number], string>('orders.charge');

export const chargeActivity = implementActivity(charge, async (_ctx, orderId, _amount) => `receipt-${orderId}`);

export const chargeOrder = defineWorkflow('orders.charge-order', async (ctx, orderId: string, amount: number) => {
  return ctx.activity(
    withActivityOptions(charge, {
      taskQueue: 'payments',
      startToCloseTimeout: 30,
      retryPolicy: { maxAttempts: 5, backoffSeconds: [1, 2, 4, 8] },
    }),
    orderId,
    amount,
  );
});
```

也可以用 `defineActivity(name, options)` 在引用上一次性设置选项。
参见 TypeScript SDK 指南中的[活动](../polyglot/typescript.md#activities)。

</TabItem>
</Tabs>

[各 SDK 的活动选项](../polyglot/activity-options.md)列出了每个选项、其单位以及它所设置的 Server 字段。

## 幂等与持久标识 {#idempotency-and-durable-identity}

同一个逻辑活动可能运行不止一次。当一次尝试失败、超时或丢失其 Worker 时，
如果[重试策略](../polyglot/activity-options.md#default-attempts)允许，Server 就会发起另一次尝试。
没有策略时只有一次尝试，但这一次仍可能已经完成了工作，却在上报之前丢失。
因此它的效果必须可以安全地重复。
每次尝试都携带 Server 分配的标识：

- **活动执行 ID** 指代一个逻辑活动及其所有重试。把它用作远程系统的幂等键。
- **尝试 ID** 指代一次尝试。只有在远程系统必须区分各次尝试时才使用它。
- **尝试序号**为尝试计数，从 1 开始。

| SDK | 执行 ID | 尝试 ID 和序号 | 所属工作流和运行 |
| --- | --- | --- | --- |
| Go | `worker.ActivityInfoFromContext(ctx)` `.ExecutionID` | `.AttemptID`, `.AttemptNumber` | `.WorkflowID`, `.RunID` |
| PHP | `$context->activityExecutionId` | `$context->activityAttemptId`, `$context->attemptNumber` | `$context->workflowId`, `$context->runId` |
| Python | `activity.context().info.activity_execution_id` | `.activity_attempt_id`, `.attempt_number` | `.workflow_id`, `.run_id` |
| Rust | `ctx.activity_execution_id()` | `ctx.activity_attempt_id`, `ctx.attempt_number` | `ctx.workflow_id()`, `ctx.run_id()` |
| TypeScript | `ctx.info.activityExecutionId` | `ctx.info.activityAttemptId`, `ctx.info.attemptNumber` | `ctx.info.workflowId`, `ctx.info.runId` |

Worker 可能完成了远程工作，却丢失了租约，然后迟到地上报结果。
此时 Server 会拒绝这次迟到的上报，因为该尝试已经关闭，
但远程效果可能仍然已经发生。参见
[执行保证与幂等](/docs/constraints/execution-guarantees)、
[心跳](/docs/features/heartbeats)和
[故障与恢复](/docs/failures-and-recovery)。

## 本地活动与副作用 {#local-activities-and-side-effects}

[本地活动](/docs/features/local-activities)在工作流任务期间于工作流 Worker
内部运行一个短时、幂等的活动。它仍会记录活动历史、重试和超时，
但由于不会创建活动任务，它不使用任务队列，也没有 schedule-to-start 超时。

如果要在不运行活动的情况下记录一个重放安全的值（例如随机 ID），请改用
[副作用](/docs/features/side-effects)。
