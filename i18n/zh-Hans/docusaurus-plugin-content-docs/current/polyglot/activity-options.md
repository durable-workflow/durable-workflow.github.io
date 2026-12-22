---
sidebar_position: 6
title: 各 SDK 的活动选项
description: 对照 Go、PHP、Python、Rust 和 TypeScript SDK 中活动的队列、重试和超时选项，说明各自的单位以及每个选项设置的 Server 字段。
tags:
  - Go
  - PHP
  - Python
  - Rust
  - TypeScript
  - activities
keywords:
  - 活动选项
  - 重试策略
  - backoff_seconds
  - backoff_intervals
  - start_to_close_timeout
---

# 各 SDK 的活动选项 {#activity-options-across-sdks}

用一种语言编写的工作流可以调用由另一种语言的 Worker 执行的活动。Go、PHP、Python、Rust 和 TypeScript SDK 对部分活动选项的命名和单位不同，但每个选项设置的都是 `schedule_activity` 命令中的同一个字段。无论由哪个 SDK 发送，Server 都以相同方式应用该字段。

## 各 SDK 中的同一个活动调用 {#the-same-call}

下面的每个调用都在 `payments` 队列上运行 `payments.capture`。它最多尝试 5 次，重试前分别等待 1、2、4 和 8 秒，`CardDeclined` 失败从不重试，并把单次尝试限制为 30 秒、整个活动限制为 10 分钟。

```go
receipt, err := workflow.CallActivityWithOptions(ctx, CapturePayment, CaptureInput{OrderID: orderID},
	workflow.ActivityOptions{
		TaskQueue:              "payments",
		StartToCloseTimeout:    30 * time.Second,
		ScheduleToCloseTimeout: 10 * time.Minute,
		RetryPolicy: &workflow.ActivityRetryPolicy{
			MaxAttempts:            5,
			Backoff:                []time.Duration{1 * time.Second, 2 * time.Second, 4 * time.Second, 8 * time.Second},
			NonRetryableErrorTypes: []string{"CardDeclined"},
		},
	})
```

在 Go 中，`CapturePayment` 是类型化引用
`dw.Activity[CaptureInput, string]("payments.capture")`。

```php
$receipt = $context->activity('payments.capture', [$orderId], [
    'queue' => 'payments',
    'start_to_close_timeout' => 30,
    'schedule_to_close_timeout' => '10 minutes',
    'retry_policy' => [
        'max_attempts' => 5,
        'backoff_seconds' => [1, 2, 4, 8],
        'non_retryable_error_types' => ['CardDeclined'],
    ],
]);
```

```python
from durable_workflow import ActivityRetryPolicy

receipt = yield ctx.schedule_activity(
    "payments.capture",
    [order_id],
    queue="payments",
    start_to_close_timeout=30,
    schedule_to_close_timeout=600,
    retry_policy=ActivityRetryPolicy(
        max_attempts=5,
        backoff_seconds=[1, 2, 4, 8],
        non_retryable_error_types=["CardDeclined"],
    ),
)
```

```rust
use std::time::Duration;

use durable_workflow::{ActivityOptions, ActivityRetryPolicy};

let receipt: String = ctx
    .activity_typed_with_options(
        "payments.capture",
        ActivityOptions::new()
            .task_queue("payments")
            .start_to_close_timeout(Duration::from_secs(30))
            .schedule_to_close_timeout(Duration::from_secs(10 * 60))
            .retry_policy(
                ActivityRetryPolicy::new(5)
                    .backoff_intervals([1, 2, 4, 8].map(Duration::from_secs))
                    .non_retryable_error_type("CardDeclined"),
            ),
        order_id,
    )
    .await?;
```

```ts
import { defineActivity, defineWorkflow, withActivityOptions } from '@durable-workflow/sdk/workflow';

const capturePayment = defineActivity<[orderId: string], string>('payments.capture');

export const checkout = defineWorkflow('orders.checkout', async (ctx, orderId: string) => {
  const receipt = await ctx.activity(
    withActivityOptions(capturePayment, {
      taskQueue: 'payments',
      startToCloseTimeout: 30,
      scheduleToCloseTimeout: 600,
      retryPolicy: { maxAttempts: 5, backoffSeconds: [1, 2, 4, 8], nonRetryableErrorTypes: ['CardDeclined'] },
    }),
    orderId,
  );
  return receipt;
});
```

## 选项对照 {#option-mapping}

Go 的选项是 `workflow.ActivityOptions` 的字段，重试字段位于 `workflow.ActivityRetryPolicy` 上，传给 `workflow.CallActivityWithOptions` 或 `workflow.PrepareActivityWithOptions`。PHP 的选项是传给 `$context->activity()` 的选项数组中的键。Python 的选项是 `ctx.schedule_activity()` 的关键字参数，重试字段位于 `ActivityRetryPolicy` 上。Rust 的选项是 `ActivityOptions` 和 `ActivityRetryPolicy` 的方法，传给 `ctx.activity_with_options` 或 `ctx.activity_typed_with_options`。TypeScript 的选项是 `ActivityOptions` 的字段，重试字段位于 `retryPolicy` 中，可以用 `defineActivity(name, options)` 设置在引用上，或用 `withActivityOptions(reference, options)` 为单次调用设置。每个选项都设置最后一列中的 [`schedule_activity` 字段](./worker-protocol.md#command-types)。

| 选项 | Go | PHP | Python | Rust | TypeScript | Server 字段 |
| --- | --- | --- | --- | --- | --- | --- |
| 任务队列 | `TaskQueue: "payments"` | `'queue' => 'payments'` | `queue="payments"` | `.task_queue("payments")` | `taskQueue: 'payments'` | `queue` |
| 尝试次数（含首次） | `RetryPolicy: &workflow.ActivityRetryPolicy{MaxAttempts: 5}` | `'retry_policy' => ['max_attempts' => 5]` | `ActivityRetryPolicy(max_attempts=5)` | `ActivityRetryPolicy::new(5)` | `retryPolicy: { maxAttempts: 5 }` | `retry_policy.max_attempts` |
| 重试前的等待时间 | `RetryPolicy` 中的 `Backoff: []time.Duration{..}`，整数秒 | `retry_policy` 中的 `'backoff_seconds' => [1, 2, 4]`，整数秒 | `backoff_seconds=[1, 2, 4]`，整数秒，或 `ActivityRetryPolicy.exponential(..)` | 使用 `Duration` 值的 `.backoff_intervals([..])`，或 `.exponential_backoff(initial, coefficient, maximum)` | `retryPolicy` 中的 `backoffSeconds: [1, 2, 4]`，整数秒 | `retry_policy.backoff_seconds` |
| 不重试的失败类型 | `RetryPolicy` 中的 `NonRetryableErrorTypes: []string{..}` | `retry_policy` 中的 `'non_retryable_error_types' => [..]` | `non_retryable_error_types=[..]` | `.non_retryable_error_types([..])` 或 `.non_retryable_error_type(..)` | `retryPolicy` 中的 `nonRetryableErrorTypes: [..]` | `retry_policy.non_retryable_error_types` |
| 单次尝试从开始到结束 | `StartToCloseTimeout: 30 * time.Second` | `'start_to_close_timeout' => 30` | `start_to_close_timeout=30` | `.start_to_close_timeout(Duration)` | `startToCloseTimeout: 30` | `start_to_close_timeout` |
| 尝试开始前在队列中的等待 | `ScheduleToStartTimeout: time.Minute` | `'schedule_to_start_timeout' => 60` | `schedule_to_start_timeout=60` | `.schedule_to_start_timeout(Duration)` | `scheduleToStartTimeout: 60` | `schedule_to_start_timeout` |
| 整个活动（含所有尝试） | `ScheduleToCloseTimeout: 10 * time.Minute` | `'schedule_to_close_timeout' => 600` | `schedule_to_close_timeout=600` | `.schedule_to_close_timeout(Duration)` | `scheduleToCloseTimeout: 600` | `schedule_to_close_timeout` |
| 两次心跳之间的最长间隔 | `HeartbeatTimeout: 15 * time.Second` | `'heartbeat_timeout' => 15` | `heartbeat_timeout=15` | `.heartbeat_timeout(Duration)` | `heartbeatTimeout: 15` | `heartbeat_timeout` |

队列选项在 Go 中名为 `TaskQueue`，在 PHP 和 Python 中名为 `queue`，在 Rust 中名为 `task_queue`，在 TypeScript 中名为 `taskQueue`。五者设置的都是同一个 `queue` 字段。Go 的 `TaskQueue` 为空时使用工作流的队列。

## 默认尝试次数 {#default-attempts}

**没有重试策略时，活动只有一次尝试。** 如果你没有设置策略，五个 SDK 都不会发送策略，Server 就只允许一次尝试。

活动失败、超时或丢失其 Worker 时，已开始的那次尝试就用掉了。只有还有剩余尝试时，活动才会再次运行。没有剩余尝试时，活动就会失败；除非工作流处理了该失败，否则运行也会失败。

请为每个可以安全重复的活动设置重试策略。对于不能安全重复的活动，请把上限保持为 1，并在工作流中处理失败。

没有写明尝试次数的策略同样只允许一次，但 Python 例外：`ActivityRetryPolicy()` 允许三次。

[本地活动](../features/local-activities.md#worker-loss-and-replay)的默认值相同，但无论策略如何规定，丢失 Worker 都可能让它们再次运行。

## 远程活动的默认期限 {#default-remote-activity-deadline}

从 Native Server 3.35.0 开始，新调度的远程活动如果未设置 start-to-close、schedule-to-close 或心跳超时，则使用一小时的 start-to-close 超时。schedule-to-start 超时限制在队列中的等待时间，默认超时仍然适用。此规则也适用于独立的远程活动。

创建或更新命名空间时，将 `default_activity_start_to_close_timeout_seconds` 设为正整数。传入 `null` 可恢复为 3,600 秒。服务器在调度时记录生效的超时值，每次尝试（包括重试）都使用该值。已调度的活动保留原来记录的策略。

## 单位 {#units}

Server 以整数秒记录每个超时和每个重试前的等待时间。

- **Go** 的超时和 `Backoff` 条目是 `time.Duration` 值，必须为整数秒；SDK 会拒绝小数值，而不是取整。超时为零时由 Server 决定该期限。`RetryPolicy` 中的 `MaxAttempts` 为零表示尝试一次。
- **PHP** 的超时可以是整数或浮点数秒、`'10 minutes'` 这样的字符串，或 `DateInterval`、`CarbonInterval`。秒以外的时长形式需要 PHP SDK 3.9.0 或更高版本。每个值都向上取整为整数秒，活动超时至少为 1 秒。`backoff_seconds` 列出整数秒。
- **Python** 的超时是整数秒，至少为 1 秒。`backoff_seconds` 列出整数秒。`ActivityRetryPolicy.exponential(..)` 以及 `initial_interval_seconds` 和 `maximum_interval_seconds` 字段接受小数秒，生成的每个等待时间都会向上取整为整数秒。
- **Rust** 的超时和等待时间是 `std::time::Duration` 值。每个值都向上取整为整数秒，因此 `Duration::from_millis(100)` 会变成 1 秒。超时必须大于零。
- **TypeScript** 的超时和 `backoffSeconds` 中的值都是整数秒。超时必须是正整数，等待时间必须是非负整数；SDK 会以 `TypeError` 拒绝其他任何值，而不是对其取整。

`max_attempts` 计算所有尝试，包括首次尝试。重试次数多于等待时间的个数时，最后一个等待时间会重复使用：`backoff_seconds` 为 `[1, 2]` 且尝试 5 次时，依次等待 1、2、2、2 秒。Server 在调度活动时记录该策略，即使之后工作流代码发生变化，重试仍沿用记录下来的策略。

## 跨 SDK 分类失败 {#portable-activity-failures}

会计期间已经关闭属于业务失败。在服务模式下，让各语言的活动处理程序报告相同的类型和消息。以下示例会让工作进程停止重试。

**Go**

```go
return "", &dw.ApplicationError{
	Type:         "ledger.period_closed",
	Message:      "The ledger period is closed.",
	NonRetryable: true,
}
```

**PHP**

```php
use DurableWorkflow\Exception\ActivityFailure;

throw ActivityFailure::nonRetryable('ledger.period_closed', 'The ledger period is closed.');
```

**Python**

```python
from durable_workflow import ActivityFailure

raise ActivityFailure("ledger.period_closed", "The ledger period is closed.", non_retryable=True)
```

**Rust**

```rust
use durable_workflow::ActivityError;

return Err(ActivityError::new("ledger.period_closed", "The ledger period is closed.")
    .non_retryable(true)
    .into());
```

**TypeScript**

```ts
import { ApplicationFailure } from '@durable-workflow/sdk';

throw ApplicationFailure.nonRetryable('The ledger period is closed.', 'ledger.period_closed');
```

活动也可以报告相同的类型，而不设置禁止重试的标志。要由工作流停止重试，请将 `ledger.period_closed` 加入 `non_retryable_error_types`。远程活动和本地活动都会匹配完整类型，并区分大小写。可以在历史记录的终止事件 `ActivityFailed` 中查看 `exception_type` 和 `non_retryable`。

使用已安装的 SDK 进行的验证确认了报告的类型和仅一次尝试。 [PHP 与 Rust](https://github.com/durable-workflow/.github/issues/530#issuecomment-7358919036) · [Python](https://github.com/durable-workflow/.github/issues/530#issuecomment-7357036617)

## 相关页面 {#related-pages}

- [Go SDK 活动](./go.md#activities)
- [PHP SDK 时长](./php.md#durations)
- [Python SDK](./python.md)
- [Rust SDK 活动重试等待时间](./rust.md#activity-retry-backoff)
- [TypeScript SDK 活动](./typescript.md#activities)
- [Worker 协议命令类型](./worker-protocol.md#command-types)
- [注册 Laravel 桥接的处理器](./php.md#laravel-bridge-handlers)，让 PHP Worker 处理其他语言调用的活动
