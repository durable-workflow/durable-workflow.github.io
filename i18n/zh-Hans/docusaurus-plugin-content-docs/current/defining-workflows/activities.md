---
sidebar_position: 2
title: 活动
description: 在 Go、PHP、Python、Rust 和 TypeScript 中定义活动，从工作流中以重试和时间限制调用它，让它运行两次也安全，并在遇到无法修复的失败时停止重试。
tags:
  - activities
  - retries
  - timeouts
keywords:
  - 定义活动
  - 活动重试策略
  - 活动超时
  - 幂等键
  - 不可重试错误
---

import Tabs from '@theme/Tabs';
import TabItem from '@theme/TabItem';

# 活动 {#activities}

活动是与工作流之外的事物打交道的步骤，例如发送 API 请求、写入数据库或发送邮件。Server 把它放到任务队列上，由 Worker 运行，结果写入历史。重放时，工作流会得到记录的结果，活动不会再次运行。

## 定义并调用活动 {#define-and-call}

每个示例都定义了 `orders.charge`，并在 `payments` 队列上调用它：最多尝试五次，间隔为 1、2、4 和 8 秒，每次尝试限时 30 秒。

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


</TabItem>
</Tabs>

任何轮询该队列并知道该活动的 Worker 都可以运行它，用五种语言中的哪一种都行。不指定队列时，使用工作流自己的队列。

## 重试和时间限制 {#options}

**活动会一直重试，直到成功。** 失败之后，Server 先等 1 秒，再等 2 秒、4 秒，依此类推，最长 100 秒。Worker 崩溃时也是如此。请设置 start-to-close 超时，让 Server 能发现 Worker 丢失。

只有当活动放弃时，你的工作流才会看到失败。请说明它何时该放弃：

- **不能运行两次**，例如发送邮件：只允许 1 次尝试，并在工作流中处理失败。
- **再试也没用**，例如卡被拒：[把错误标记为不可重试](#portable-activity-failures)。
- **过一段时间后结果就没用了：** 限制尝试次数，或限制整个活动的时间。

| 选项 | Go | PHP | Python | Rust | TypeScript |
| --- | --- | --- | --- | --- | --- |
| 任务队列 | `TaskQueue: "payments"` | `'queue' => 'payments'` | `queue="payments"` | `.task_queue("payments")` | `taskQueue: 'payments'` |
| 尝试次数，包括第一次 | `RetryPolicy: &workflow.ActivityRetryPolicy{MaxAttempts: 5}` | `'retry_policy' => ['max_attempts' => 5]` | `ActivityRetryPolicy(max_attempts=5)` | `ActivityRetryPolicy::new(5)` | `retryPolicy: { maxAttempts: 5 }` |
| 重试间隔 | `RetryPolicy` 中的 `Backoff: []time.Duration{..}`，整秒 | `retry_policy` 中的 `'backoff_seconds' => [1, 2, 4]`，整秒 | `backoff_seconds=[1, 2, 4]`，整秒，或 `ActivityRetryPolicy.exponential(..)` | 使用 `Duration` 值的 `.backoff_intervals([..])`，或 `.exponential_backoff(initial, coefficient, maximum)` | `retryPolicy` 中的 `backoffSeconds: [1, 2, 4]`，整秒 |
| 不重试的失败类型 | `RetryPolicy` 中的 `NonRetryableErrorTypes: []string{..}` | `retry_policy` 中的 `'non_retryable_error_types' => [..]` | `non_retryable_error_types=[..]` | `.non_retryable_error_types([..])` 或 `.non_retryable_error_type(..)` | `retryPolicy` 中的 `nonRetryableErrorTypes: [..]` |
| 一次尝试从开始到结束 | `StartToCloseTimeout: 30 * time.Second` | `'start_to_close_timeout' => 30` | `start_to_close_timeout=30` | `.start_to_close_timeout(Duration)` | `startToCloseTimeout: 30` |
| 尝试开始前在队列中等待的时间 | `ScheduleToStartTimeout: time.Minute` | `'schedule_to_start_timeout' => 60` | `schedule_to_start_timeout=60` | `.schedule_to_start_timeout(Duration)` | `scheduleToStartTimeout: 60` |
| 整个活动，包括所有尝试 | `ScheduleToCloseTimeout: 10 * time.Minute` | `'schedule_to_close_timeout' => 600` | `schedule_to_close_timeout=600` | `.schedule_to_close_timeout(Duration)` | `scheduleToCloseTimeout: 600` |
| 两次心跳之间的最长间隔 | `HeartbeatTimeout: 15 * time.Second` | `'heartbeat_timeout' => 15` | `heartbeat_timeout=15` | `.heartbeat_timeout(Duration)` | `heartbeatTimeout: 15` |

- **单位：** Server 以整秒计时。Go 和 TypeScript 不接受小数，其他 SDK 会向上取整。
- **间隔数少于重试次数：** 重复使用最后一个间隔。
- **没有时间限制：** 每次尝试限时一小时。命名空间可以设置自己的值，即 `default_activity_start_to_close_timeout_seconds`。
- **没有指定尝试次数的策略**没有上限，但 Python 的 `ActivityRetryPolicy` 允许三次。
- **没有指定间隔的策略**按上面所说的时间等待。空列表会立即重试。
- **活动会保留启动时的选项**，即使你后来修改了代码。

运行数分钟的活动应当发送[心跳](../features/heartbeats.md)，这样 Server 在几秒内就能发现 Worker 丢失。所有时间限制及其配合方式，参见[超时](../features/timeouts.md#activity-timeouts)。

## 让运行两次也安全 {#idempotency-and-durable-identity}

一次尝试可能在完成工作之后、上报之前丢失。这时，下一次尝试会把工作再做一遍。请把**活动执行 ID** 作为幂等键传给对方系统。同一个活动的所有尝试都使用同一个值：

| SDK | 活动执行 ID | 尝试 ID 和次数 | 所属的工作流和运行 |
| --- | --- | --- | --- |
| Go | `worker.ActivityInfoFromContext(ctx)` `.ExecutionID` | `.AttemptID`、`.AttemptNumber` | `.WorkflowID`、`.RunID` |
| PHP | `$context->activityExecutionId` | `$context->activityAttemptId`、`$context->attemptNumber` | `$context->workflowId`、`$context->runId` |
| Python | `activity.context().info.activity_execution_id` | `.activity_attempt_id`、`.attempt_number` | `.workflow_id`、`.run_id` |
| Rust | `ctx.activity_execution_id()` | `ctx.activity_attempt_id`、`ctx.attempt_number` | `ctx.workflow_id()`、`ctx.run_id()` |
| TypeScript | `ctx.info.activityExecutionId` | `ctx.info.activityAttemptId`、`ctx.info.attemptNumber` | `ctx.info.workflowId`、`ctx.info.runId` |

哪些只运行一次，哪些可能运行两次，参见[执行保证](../constraints/execution-guarantees.md)。

## 停止重试 {#portable-activity-failures}

有些失败再试一次也不会消失。请给这样的失败指定类型，并标记为不可重试：

<Tabs groupId="sdk-language">
<TabItem value="go" label="Go" default>

```go
return "", &dw.ApplicationError{
	Type:         "ledger.period_closed",
	Message:      "The ledger period is closed.",
	NonRetryable: true,
}
```

</TabItem>
<TabItem value="php" label="PHP">

```php
use DurableWorkflow\Exception\ActivityFailure;

throw ActivityFailure::nonRetryable('ledger.period_closed', 'The ledger period is closed.');
```

</TabItem>
<TabItem value="python" label="Python">

```python
from durable_workflow import ActivityFailure

raise ActivityFailure("ledger.period_closed", "The ledger period is closed.", non_retryable=True)
```

</TabItem>
<TabItem value="rust" label="Rust">

```rust
use durable_workflow::ActivityError;

return Err(ActivityError::new("ledger.period_closed", "The ledger period is closed.")
    .non_retryable(true)
    .into());
```

</TabItem>
<TabItem value="typescript" label="TypeScript">

```ts
import { ApplicationFailure } from '@durable-workflow/sdk';

throw ApplicationFailure.nonRetryable('The ledger period is closed.', 'ledger.period_closed');
```

</TabItem>
</Tabs>

也可以由工作流来决定。把该类型列入重试策略，做法见上表中的“不重试的失败类型”一行。类型必须完全一致。工作流如何处理错误，参见[故障与恢复](../failures-and-recovery.md)。

## 选择哪种活动 {#choosing-a-primitive}

| 你需要 | 使用 |
| --- | --- |
| 远程调用、耗时的工作，或专用的 Worker | 本页介绍的活动 |
| 不经过任务队列的短时工作 | [本地活动](../features/local-activities.md) |
| 因为文件或 GPU 而需要在同一台机器上运行的多个活动 | [Worker 会话](../features/worker-sessions.md) |
| 只需要一个随机值或新 ID | [副作用](../features/side-effects.md) |
