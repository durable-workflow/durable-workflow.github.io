---
sidebar_position: 19
title: 超时
description: Durable Workflow Server 如何记录并强制执行工作流执行超时和运行超时、截止时间触发的清理、工作流任务租约和活动超时，并附有 Go、PHP、Python、Rust 和 TypeScript SDK 示例。
tags:
  - timeouts
  - deadlines
  - activities
keywords:
  - 工作流执行超时
  - 工作流运行超时
  - 活动超时
---

import Tabs from '@theme/Tabs';
import TabItem from '@theme/TabItem';
import SdkSupport from '@site/src/components/SdkSupport';

# 超时 {#timeouts}

Server 强制执行三类截止时间：

- **工作流超时**限制一个工作流可以运行多久：整个执行，或每次运行。
- **工作流任务租约**限制一个 Worker 可以持有一个工作流任务多久。
- **活动超时**限制一个活动可以等待多久、运行多久，或多久不发送心跳。

每个截止时间都是持久的 Server 状态。设置它的进程退出后，它依然有效，
也没有任何 SDK 或 Worker 代替 Server 去强制执行它。

## 工作流超时 {#workflow-timeouts}

启动时可以设置两个可选超时，单位为整秒：

- **`execution_timeout_seconds`** 限制整个工作流，跨越所有运行。
  Server 只在启动时计算一次执行截止时间，每个以 continue-as-new 继续的运行都会沿用它。
- **`run_timeout_seconds`** 限制一次运行。每次运行开始时（包括 continue-as-new 之后），
  Server 都会计算一个新的运行截止时间。

Server 接受 1 到 3,153,600,000 秒之间的超时值，其他任何值都会以 `422` 拒绝。
没有设置超时时，运行就没有该类截止时间，除非命名空间设置了
`max_workflow_execution_timeout_seconds` 或 `max_workflow_run_timeout_seconds`。
命名空间上限会为省略的超时提供值，并把更大的超时截断到上限，此时启动响应和
`WorkflowStarted` 事件会携带 `workflow_timeout_limits`，其中包含请求值、上限值和生效值。
之后修改命名空间不会移动已有的截止时间。Describe 会显示这些超时以及两个截止时间。
子工作流在其启动选项中接受同样的两个超时，其中运行超时不能超过执行超时。

### 在启动时设置工作流超时 {#set-workflow-timeouts}

每个示例都以 24 小时的执行超时和一小时的运行超时启动 `orders.await-payment`。

<Tabs groupId="sdk-language">
<TabItem value="go" label="Go" default>

```go
package orders

import (
	"context"
	"time"

	"go.durable-workflow.com/sdk/client"
)

func StartAwaitPayment(ctx context.Context, sdk *client.Client) error {
	_, err := sdk.StartNamed(ctx, "orders.await-payment", client.StartOptions{
		WorkflowID:       "order-42",
		TaskQueue:        "orders",
		ExecutionTimeout: 24 * time.Hour,
		RunTimeout:       time.Hour,
	}, "order-42")
	return err
}
```

每个超时都是以整秒为单位的 `time.Duration`；零值表示不设置。调度的 `ScheduleAction`
会为它启动的运行设置 `ExecutionTimeout` 和 `RunTimeout`；参见[调度](./schedules.md)。

</TabItem>
<TabItem value="php" label="PHP">

```php
<?php

use DurableWorkflow\Client;

function startAwaitPayment(Client $client): void
{
    $client->startWorkflow(
        workflowType: 'orders.await-payment',
        workflowId: 'order-42',
        taskQueue: 'orders',
        input: ['order-42'],
        executionTimeoutSeconds: 86_400,
        runTimeoutSeconds: 3_600,
    );
}
```

</TabItem>
<TabItem value="python" label="Python">

```python
from durable_workflow import Client


async def start_await_payment(client: Client) -> None:
    await client.start_workflow(
        workflow_type="orders.await-payment",
        task_queue="orders",
        workflow_id="order-42",
        input=["order-42"],
        execution_timeout_seconds=86_400,
        run_timeout_seconds=3_600,
    )
```

</TabItem>
<TabItem value="rust" label="Rust">

```rust
use durable_workflow::{json, Client, Result, WorkflowStartOptions};

pub async fn start_await_payment(client: &Client) -> Result<()> {
    client
        .start_workflow_with_options(
            "orders.await-payment",
            "orders",
            "order-42",
            WorkflowStartOptions::new()
                .execution_timeout_seconds(86_400)
                .run_timeout_seconds(3_600),
            json!(["order-42"]),
        )
        .await?;
    Ok(())
}
```

传入 `0` 表示不设置某个超时。本地的 `WorkflowResultOptions::timeout`
只会让调用方停止等待，不会改变该运行。

</TabItem>
<TabItem value="typescript" label="TypeScript">

```ts title="start-await-payment.ts"
import { Client } from '@durable-workflow/sdk/client';

export async function startAwaitPayment(client: Client): Promise<void> {
  await client.start('orders.await-payment', {
    workflowId: 'order-42',
    taskQueue: 'orders',
    args: ['order-42'],
    executionTimeoutSeconds: 86_400,
    runTimeoutSeconds: 3_600,
  });
}
```

</TabItem>
</Tabs>

### 截止时间过后会发生什么 {#timeout-outcome-and-cleanup}

当执行截止时间或运行截止时间已过时，Server 会在一个事务中关闭该运行：

- 取消该运行打开的工作流任务、打开的活动（记录 `ActivityCancelled`）
  和待触发的定时器（记录 `TimerCancelled`）；
- 记录一个类别为 `timeout` 的失败，把运行状态设为 `failed`、关闭原因设为 `timed_out`，
  并追加一个终态 `WorkflowTimedOut` 事件，其 `timeout_kind` 为 `execution_timeout`
  或 `run_timeout`；
- 对每个打开的子工作流应用其父关闭策略；如果该运行本身是子工作流，则在其父工作流中记录这一结果，
  从而结束父工作流对它的等待。

Server 不会先恢复工作流代码。当 Server 强制执行截止时间时，工作流中的 catch 块、
`finally` 块和 saga 补偿都不会运行。取消活动的执行并不会撤销它已经产生的效果，
因此请保持活动幂等。

当清理必须在业务截止时间之前完成时，请在工作流代码中使用更短的持久定时器或带超时的等待，
在那里执行清理，并把工作流超时留作最终兜底；参见 [Saga](./sagas.md)。
在兜底之前，为活动重试和 Worker 调度预留时间。客户端把超时的运行视为失败的结果；
例如，Rust 会返回 `Error::WorkflowTimedOut`，其原因为 `execution_timeout` 或 `run_timeout`。

## 截止时间触发的清理 {#timeout-cleanup}

运行也可以在启动时设置 `timeout_cleanup_seconds`（1 到 86,400），
把其超时的最后一段预留给清理。这段预留取自现有超时，绝不会在超时之后增加时间：

- 启动时需要设置执行超时或运行超时，而且预留必须短于每个已设置的超时。
  在 `execution_timeout_seconds: 3600` 和 `timeout_cleanup_seconds: 300` 的情况下，
  正常工作获得 55 分钟，清理获得最后 5 分钟。请设置得明显大于 60 秒：某些 SDK 版本
  [可能会丢失时间更短的清理](./cancel-and-terminate.md#cleanup-steps)。
- 只有当任务队列上有一个存活的 Worker 声明了 `timeout_cleanup` 能力时，
  Server 才会接纳这次启动。否则它会以 `422 timeout_cleanup_not_supported` 拒绝，
  并且不写入任何内容。
- 当某个 Worker 观察到工作截止时间时，Server 会记录 `WorkflowTimeoutCleanupStarted`，
  工作流会在其下一个尚未解决的持久等待处，收到其 SDK 的协作式取消中断，原因为 `timeout`。
  随后工作流代码可以在取消屏蔽内执行补偿。
- 运行仍然以 `failed` 关闭，关闭原因为 `timed_out`，并带有终态 `WorkflowTimedOut`。
  该事件上的 `timeout_cleanup` 对象以及 describe 中的 `run.timeout_cleanup`
  记录清理结果：`completed`、`failed`、`expired`（超时本身在清理完成之前已过）
  或 `preempted`（立即取消或终止提前中断了清理）。

`completed` 表示工作流代码在清理截止时间之前返回，或重新抛出了该中断。
它不能证明清理代码已经运行：如果工作流当时阻塞的等待已经解决，
代码可能在没有收到中断的情况下返回。请让补偿保持幂等，
并在工作截止时间之后可能返回的每条路径上执行它。

启用协作式取消时，Worker 会声明 `timeout_cleanup`：Go SDK 1.20.0 及更高版本、PHP SDK 3.32.0 及更高版本、
Python SDK 2.24.0 及更高版本，以及 Rust SDK 4.25.0 及更高版本。运行工作流的
TypeScript SDK 0.3.0 及更高版本 Worker 无需选择启用即会声明它。接纳检查只确认队列上至少有一个存活的 Worker 支持它，
因此在某个队列上启动带有 `timeout_cleanup_seconds` 的运行之前，请先升级该队列上的所有 Worker。

全部五种 SDK 都可以在启动、signal-with-start 和子工作流启动时设置该清理时限：<SdkSupport feature="timeout_cleanup_on_start" />。
每种客户端都会在发送之前检查该清理时限，并以各自的错误报告 `422` 拒绝：

| SDK | 启动和 signal-with-start | 子工作流 | `422` 拒绝 |
| --- | --- | --- | --- |
| Go | 在 `client.Start`、`StartNamed` 和 `client.SignalWithStart` 上使用 `client.StartOptions.TimeoutCleanup` | `workflow.ChildWorkflowOptions.TimeoutCleanup` | `Code` 为 `timeout_cleanup_not_supported` 的 `*client.Error` |
| PHP | 在 `startWorkflow()` 和 `signalWithStart()` 上使用 `timeoutCleanupSeconds` | 子工作流选项 `timeout_cleanup_seconds` | `TimeoutCleanupNotSupported` |
| Python | 在 `start_workflow()`、`signal_with_start()` 和 `prepare_signal_with_start()` 上使用 `timeout_cleanup_seconds=` | `ctx.start_child_workflow(..., timeout_cleanup_seconds=...)` | `TimeoutCleanupNotSupported`，带有 `task_queue` |
| Rust | `WorkflowStartOptions::timeout_cleanup_seconds` | `ChildWorkflowOptions::timeout_cleanup_seconds` | `Error::TimeoutCleanupNotSupported`，带有任务队列 |
| TypeScript | 在 `client.start()` 和 `client.signalWithStart()` 上使用 `timeoutCleanupSeconds` | `ctx.child()` 的 `timeoutCleanupSeconds` 选项 | `TimeoutCleanupNotSupportedError`，带有 `taskQueue` |

在 Go 中，工作流的等待会返回一个 `*workflow.CancellationError`，其 `Cause` 为
`workflow.CancellationTimeout`：

```go
_, err := sdk.StartNamed(ctx, "orders.await-payment", client.StartOptions{
	WorkflowID:     "order-42",
	TaskQueue:      "orders",
	RunTimeout:     time.Hour,
	TimeoutCleanup: 5 * time.Minute,
}, "order-42")

// In the workflow:
err := workflow.Sleep(ctx, 24*time.Hour)
var cancelled *workflow.CancellationError
if errors.As(err, &cancelled) && cancelled.Cause == workflow.CancellationTimeout {
	_, _ = workflow.CallActivity(ctx, ReleaseHold, orderID)
	return "", err
}
```

当 Server 没有声明 `timeout_cleanup` 时，Go 客户端还会以 `timeout_cleanup_unavailable`
拒绝该清理时限；参见 Go 文档中的[启动选项](https://go.durable-workflow.com/sdk/client/#StartOptions)。
PHP 的用法参见
[超时清理与历史预算](https://php.durable-workflow.com/build/failures-retries/#reserve-cleanup-time-before-a-timeout)。
在 TypeScript 中，工作流的 await 会以一个 `cancellationCause` 为 `'timeout'` 的
`CancelledError` 拒绝；参见 TypeScript API 参考中的
[`timeoutCleanupSeconds`](https://typescript.durable-workflow.com/api/sdk/client/StartWorkflowOptions/#timeoutcleanupseconds)。

## 工作流任务租约 {#workflow-task-lease}

一个工作流任务是 Worker 的一个回合：Worker 重放历史并返回命令。它不是整个工作流，
等待定时器、活动或信号时不会持有任何工作流任务。Server 把每个工作流任务租给一个 Worker，
租期为 `DW_WORKFLOW_TASK_TIMEOUT` 秒，默认为 60；参见
[Server 配置参考](../polyglot/server-config-reference.md)。

### 工作流任务心跳 {#workflow-task-heartbeats}

Worker 通过 `POST /api/worker/workflow-tasks/{task_id}/heartbeat` 续租一个长时间的工作流任务。
Server 在续租之前会检查该任务、该尝试和租约持有者，而且续租绝不会移动运行、执行或活动的截止时间。
Worker 注册心跳让 Worker 的注册保持新鲜，但不会续租任务租约；活动心跳只报告活动进度。
请保持工作流代码简短：把缓慢的 IO 和计算放进活动中。

### 租约过期 {#workflow-task-lease-expiry}

当租约在 Worker 完成任务之前过期时，Server 的修复流程会清除该领取并再次提供该任务，
这样另一个 Worker 就可以重放历史并继续执行。一旦旧 Worker 的领取被清除，
它的完成就会被拒绝。过期不会停止旧进程，不会重新打开已关闭的运行，
不会增加业务重试，也不会重置截止时间。

## 活动超时 {#activity-timeouts}

每个 `schedule_activity` 命令可以携带四个超时，单位为整秒，且至少为 1。
Server 把它们与活动一起记录，并自行强制执行：

| 超时 | 限制范围 | 到期时 |
| --- | --- | --- |
| Schedule-to-start | 从调度（或从某次重试变为可用）起，到某个 Worker 领取该尝试为止的时间。 | 尚有剩余尝试时重试。 |
| Start-to-close | 一次尝试，从领取到产生结果。每次尝试都会获得新的截止时间。 | 尚有剩余尝试时重试。 |
| Schedule-to-close | 整个活动，跨越所有尝试。只设置一次，从不重置。 | 始终为终态，即使仍有剩余尝试。 |
| Heartbeat | 正在运行的尝试两次心跳之间的最长间隔。 | 尚有剩余尝试时重试。 |

活动[默认只有一次尝试](../defining-workflows/activities.md#options)，
因此没有重试策略时，第一次超时就是最终结果。

在同一次调用中，心跳超时不能超过 start-to-close 超时，start-to-close 超时和
schedule-to-start 超时都不能超过 schedule-to-close 超时；否则 Server 会拒绝该完成。
在 Native Server 3.35.0 及更高版本上，一个既没有设置 start-to-close、schedule-to-close，
也没有设置心跳超时的活动，会获得
[一小时的默认截止时间](../defining-workflows/activities.md#options)。

当某个截止时间已过时，Server 会关闭该尝试。它会按活动所记录的重试策略调度一次重试，
或者记录一个终态 `ActivityTimedOut` 事件（其 `timeout_kind` 设为 `schedule_to_start`、
`start_to_close`、`schedule_to_close` 或 `heartbeat`），记录一个类别为 `timeout` 的失败，
并唤醒工作流。关闭一次尝试并不会停止活动的代码：Worker 会在下一次心跳时得知这一点，
而从不发送心跳的代码会一直运行到它返回为止。

### Schedule-to-start 超时 {#schedule-to-start-timeout}

用它来发现没有任何 Worker 在为该活动的队列提供服务。一次重试会获得一个新的
schedule-to-start 窗口，从该重试变为可用时开始计算。

### Start-to-close 超时 {#start-to-close-timeout}

把它设置得略高于一次尝试应花费的最长时间。这样，缓慢的尝试会失败并重试，
而不是永远占着该活动。

### Schedule-to-close 超时 {#schedule-to-close-timeout}

无论重试策略如何，都可以用它来限制一个不稳定活动的总成本。

### 心跳超时 {#heartbeat-timeout}

第一个心跳截止时间从 Server 租出该尝试时开始。每个被接受的心跳都会把下一个截止时间设为
Server 记录该心跳的时间加上超时；它不会在前一个截止时间上累加。请在窗口内留有充分余量地发送心跳，
以容纳投递、暂停和请求延迟。来自已过期或已被替换的尝试的心跳会被拒绝，
也不会夺回租约。参见[心跳](./heartbeats.md)。

### 设置活动超时 {#set-activity-timeouts}

每个示例都以全部四个超时和三次尝试调用 `reports.build`。

<Tabs groupId="sdk-language">
<TabItem value="go" label="Go" default>

```go
package reports

import (
	"time"

	dw "go.durable-workflow.com/sdk"
	"go.durable-workflow.com/sdk/workflow"
)

type Report struct {
	ID string
}

var BuildReport = dw.Activity[Report, string]("reports.build")

func buildReport(ctx workflow.Context, input Report) (string, error) {
	return workflow.CallActivityWithOptions(ctx, BuildReport, input, workflow.ActivityOptions{
		ScheduleToStartTimeout: 30 * time.Second,
		StartToCloseTimeout:    5 * time.Minute,
		ScheduleToCloseTimeout: 10 * time.Minute,
		HeartbeatTimeout:       15 * time.Second,
		RetryPolicy:            &workflow.ActivityRetryPolicy{MaxAttempts: 3},
	})
}
```

</TabItem>
<TabItem value="php" label="PHP">

```php
<?php

use DurableWorkflow\Attribute\Workflow;
use DurableWorkflow\Worker\WorkflowContext;

final class BuildReportWorkflow
{
    #[Workflow('reports.build-report')]
    public function run(WorkflowContext $context, string $reportId): string
    {
        return $context->activity('reports.build', [$reportId], [
            'schedule_to_start_timeout' => 30,
            'start_to_close_timeout' => '5 minutes',
            'schedule_to_close_timeout' => '10 minutes',
            'heartbeat_timeout' => 15,
            'retry_policy' => ['max_attempts' => 3],
        ]);
    }
}
```

</TabItem>
<TabItem value="python" label="Python">

```python
from durable_workflow import ActivityRetryPolicy, workflow


@workflow.defn(name="reports.build-report")
class BuildReport:
    def run(self, ctx, report_id):
        return (yield ctx.schedule_activity(
            "reports.build",
            [report_id],
            schedule_to_start_timeout=30,
            start_to_close_timeout=300,
            schedule_to_close_timeout=600,
            heartbeat_timeout=15,
            retry_policy=ActivityRetryPolicy(max_attempts=3),
        ))
```

</TabItem>
<TabItem value="rust" label="Rust">

```rust
use durable_workflow::{json, ActivityOptions, ActivityRetryPolicy, Worker};
use std::time::Duration;

pub fn register(worker: &mut Worker) {
    worker.register_workflow("reports.build-report", |ctx, input| async move {
        let report_id = input.get(0).cloned().unwrap_or_default();
        let options = ActivityOptions::new()
            .schedule_to_start_timeout(Duration::from_secs(30))
            .start_to_close_timeout(Duration::from_secs(300))
            .schedule_to_close_timeout(Duration::from_secs(600))
            .heartbeat_timeout(Duration::from_secs(15))
            .retry_policy(ActivityRetryPolicy::new(3));
        ctx.activity_with_options("reports.build", options, json!([report_id])).await
    });
}
```

</TabItem>
<TabItem value="typescript" label="TypeScript">

```ts title="build-report.ts"
import { defineActivity, defineWorkflow } from '@durable-workflow/sdk/workflow';

const build = defineActivity<[reportId: string], string>('reports.build', {
  scheduleToStartTimeout: 30,
  startToCloseTimeout: 300,
  scheduleToCloseTimeout: 600,
  heartbeatTimeout: 15,
  retryPolicy: { maxAttempts: 3 },
});

export const buildReport = defineWorkflow('reports.build-report', async (ctx, reportId: string) => {
  return await ctx.activity(build, reportId);
});
```

</TabItem>
</Tabs>

[各 SDK 的活动选项](../defining-workflows/activities.md#options)对应列出了每个选项、其单位及其 Server 字段。
载荷、历史和待处理工作的限制是另一份独立的契约；参见
[结构限制](../constraints/structural-limits.md)。
