---
sidebar_position: 11
title: 故障与恢复
description: Durable Workflow Server 如何记录活动失败、重试、超时和工作流任务失败，各 SDK 如何把它们报告给工作流代码，以及如何通过修复和 redrive 进行恢复。
tags:
  - failures
  - recovery
  - operations
keywords:
  - 工作流失败
  - 不可重试异常
  - 工作流恢复
  - redrive
  - 修复
---

import Tabs from '@theme/Tabs';
import TabItem from '@theme/TabItem';

# 故障与恢复 {#failures-and-recovery}

在排查故障之前，请记住执行契约：

- 工作流任务通过重放已提交的历史来恢复；
- 只有当重试策略还有剩余尝试时，活动才会再次运行，
  [没有策略时它只有一次尝试](./defining-workflows/activities.md#options)；
- 租约过期并不能证明之前的 Worker 从未执行过副作用。

[执行保证与幂等性](./constraints/execution-guarantees.md)给出了重试、重新投递和持久结果背后的准确语义。

## Server 记录什么 {#what-the-server-records}

Server 按故障发生的位置区分故障，每一类对运行的影响各不相同：

| 故障 | Server 记录什么 | 对运行的影响 |
| --- | --- | --- |
| 一次活动尝试失败，且其重试策略允许再次尝试 | `ActivityRetryScheduled`，并在退避后发起新的尝试 | 无。工作流继续等待同一个活动。 |
| 最后一次允许的尝试失败，或失败不可重试 | `ActivityFailed`，附带失败的类型、消息、`non_retryable` 标志和 `failure_category` | 工作流代码收到该失败，并可以处理它。 |
| 活动超时 | `ActivityTimedOut`，附带其 `timeout_kind` | 在重试之后，与失败相同。 |
| Worker 在运行活动时丢失 | 与一次失败的尝试相同，附带 `failure_reason: lease_expired` | 如果还有剩余尝试，则无影响。否则工作流代码会收到该失败。 |
| 工作流代码抛出或返回一个未处理的错误 | `WorkflowFailed` | 运行以 `failed` 关闭。 |
| Worker 无法运行工作流任务，例如因为代码已不再与历史匹配 | 一个失败的工作流任务，通常标记为 `replay_blocked` | 运行保持打开。部署能够重放它的代码，然后[修复该运行](./features/versioning.md#blocked-run)。 |
| 执行或运行截止时间已过 | `WorkflowTimedOut`，其 `timeout_kind` 为 `execution_timeout` 或 `run_timeout` | 运行以 `failed` 关闭，并带有 `closed_reason: timed_out`。 |
| 结构限制使运行停止 | `WorkflowFailed`，附带一个结构限制失败 | 运行以 `failed` 关闭。 |

失败的运行永远不会重新打开，Server 也永远不会自行重试整个工作流。要继续这项工作，
请对失败的运行执行 [redrive](#redrive)，或启动一个新的运行。

## 处理异常 {#handling-exceptions}

活动失败只有在其重试策略耗尽之后才会到达工作流代码；如果失败不可重试，则会立即到达。
每个示例都捕获 `orders.charge` 活动的失败，并根据其可移植类型进行分支。

<Tabs groupId="sdk-language">
<TabItem value="go" label="Go" default>

```go
package orders

import (
	dw "go.durable-workflow.com/sdk"
	"go.durable-workflow.com/sdk/workflow"
)

var Charge = dw.Activity[string, string]("orders.charge")

func chargeOrder(ctx workflow.Context, orderID string) (string, error) {
	receipt, err := workflow.CallActivity(ctx, Charge, orderID)
	if dw.IsApplicationErrorType(err, "payments.card_declined") {
		return "declined", nil
	}
	return receipt, err
}
```

活动失败是一个 `*dw.ActivityError`。它的 `Cause` 是活动返回的 `*dw.ApplicationError`，
带有其 `Type`、`Message`、`NonRetryable` 标志和 `Details`；超时时会设置 `TimeoutKind`，
`Causes` 保存原因链。子工作流失败是一个 `*dw.ChildWorkflowError`。参见 Go 文档中的
[错误](https://go.durable-workflow.com/sdk/#ActivityError)。

</TabItem>
<TabItem value="php" label="PHP">

```php
<?php

use DurableWorkflow\Attribute\Workflow;
use DurableWorkflow\Exception\ActivityFailed;
use DurableWorkflow\Worker\WorkflowContext;

final class ChargeOrderWorkflow
{
    #[Workflow('orders.charge-order')]
    public function run(WorkflowContext $context, string $orderId): string
    {
        try {
            return $context->activity('orders.charge', [$orderId]);
        } catch (ActivityFailed $failure) {
            if ($failure->failureType === 'payments.card_declined') {
                return 'declined';
            }

            throw $failure;
        }
    }
}
```

活动失败是一个 `ActivityFailed`，带有 `activityType`、`failureType`、`nonRetryable` 和
`causes()`；超时是一个带有其 `ActivityTimeoutKind` 的 `ActivityTimedOut`。子工作流失败是一个
`ChildWorkflowFailed`。对于已关闭的运行，客户端调用会抛出 `WorkflowFailed`、
`WorkflowCancelled`、`WorkflowTerminated` 或 `WorkflowTimedOut`；对于被拒绝或失败的请求，
则抛出 `ServerException` 或 `TransportException`。

</TabItem>
<TabItem value="python" label="Python">

```python
from durable_workflow import ActivityFailed, workflow


@workflow.defn(name="orders.charge-order")
class ChargeOrder:
    def run(self, ctx, order_id):
        try:
            return (yield ctx.schedule_activity("orders.charge", [order_id]))
        except ActivityFailed as failure:
            if failure.exception_type == "payments.card_declined":
                return "declined"
            raise
```

活动失败是一个 `ActivityFailed`，带有 `activity_type`、`exception_type`、`non_retryable`、
`failure_category` 和 `causes`。`ActivityCancelled` 和 `WorkflowCancelled` 派生自
`BaseException`，因此宽泛的 `except Exception` 不会吞掉取消。对于失败的运行，客户端调用会抛出
`WorkflowFailed`。参见 Python SDK 文档中的[错误处理](https://python.durable-workflow.com/guides/errors/)。

</TabItem>
<TabItem value="rust" label="Rust">

```rust
use durable_workflow::{Error, Worker, json};

pub fn configure(mut worker: Worker) -> Worker {
    worker.register_workflow("orders.charge-order", |ctx, input| async move {
        match ctx.activity("orders.charge", input).await {
            Err(Error::ActivityFailed(failure))
                if failure.exception_type.as_deref() == Some("payments.card_declined") =>
            {
                Ok(json!("declined"))
            }
            result => result,
        }
    });
    worker
}
```

活动失败是 `Error::ActivityFailed`，附带一个 `ActivityFailure`，其中携带 `exception_type`、
`non_retryable`、`timeout_kind`、`failure_category` 和 `causes()`。工作流的关闭结果为
`Error::WorkflowFailed`、`Error::WorkflowCancelled`、`Error::WorkflowTerminated` 和
`Error::WorkflowTimedOut`。参见 Rust 文档中的
[活动失败原因](https://rust.durable-workflow.com/durable_workflow/guide/errors/index.html#tell-the-workflow-the-cause)。

</TabItem>
<TabItem value="typescript" label="TypeScript">

```ts title="charge-order.ts"
import { ActivityFailure, defineActivity, defineWorkflow } from '@durable-workflow/sdk/workflow';

const charge = defineActivity<[orderId: string], string>('orders.charge', { startToCloseTimeout: 30 });

export const chargeOrder = defineWorkflow('orders.charge-order', async (ctx, orderId: string) => {
  try {
    return await ctx.activity(charge, orderId);
  } catch (error) {
    if (error instanceof ActivityFailure && error.failureType === 'payments.card_declined') {
      return 'declined';
    }
    throw error;
  }
});
```

活动失败是一个 `ActivityFailure`，带有 `activityType`、`failureType`、`nonRetryable`、
`details` 和 `timeoutKind`。子工作流失败是一个 `ChildWorkflowFailure`，被取消的作用域会抛出
`CancelledError`。参见 TypeScript API 参考中的[`WorkflowFailedError`](https://typescript.durable-workflow.com/api/sdk/client/WorkflowFailedError/)。

</TabItem>
</Tabs>

活动通过抛出其 SDK 的应用失败并设置不可重试标志，把失败报告为不可重试；工作流也可以在活动的
`non_retryable_error_types` 中列出该失败的类型。各 SDK 中活动一侧的做法，参见
[跨 SDK 对失败进行分类](./defining-workflows/activities.md#portable-activity-failures)。

## 活动重试 {#activity-retries}

Server 保存每个活动的重试策略，它在活动被调度时生成快照：`max_attempts`、尝试之间的
`backoff_seconds` 和 `non_retryable_error_types`，以及活动的超时。之后的部署不会改变已调度活动的策略。
持久重试延迟的分辨率为整秒，重试在其延迟之后才变为可运行，因此队列延迟和 Worker 负载可能让它更晚开始。
各 SDK 的默认值和选项名称参见[各 SDK 的活动选项](./defining-workflows/activities.md#options)。

如需跨工作流和队列共享尝试预算，请把重试限制与 [Worker 执行槽和应用熔断器](./polyglot/task-queue-admission.md#retry-load-and-downstream-budgets)结合使用。

### 活动执行标识与幂等性 {#activity-execution-identity}

一次失败、一次超时或一个丢失的 Worker 都会用掉一次尝试，只要重试策略允许，Server 就会发起另一次。
较早的尝试可能已经完成了工作，而它的上报可能会迟到。

- `activity_execution_id` 跨重试标识同一个逻辑活动。[redrive](#redrive) 会给活动一个新的执行 ID。请把它用作外部效果的默认幂等键。
- `activity_attempt_id` 标识一次尝试。只有当下游系统必须区分各次尝试时才使用它。
- Server 会拒绝来自已被替换尝试的完成或失败。这种拒绝并不意味着该尝试的外部效果没有发生。

调查迟到的完成时，请以 Server 的历史为准判断哪个尝试胜出，并在手动重试任何操作之前，
先按幂等键检查外部系统。

## 工作流超时 {#workflow-timeout-enforcement}

以执行超时或运行超时启动的运行会记录一个截止时间。执行截止时间覆盖整个工作流，跨越 continue-as-new；
运行截止时间在每次运行时重新开始。当截止时间已过时，Server 会在一个事务中关闭该运行：
以 `ActivityCancelled` 和 `TimerCancelled` 取消打开的活动和定时器，记录一个超时失败和一个
`WorkflowTimedOut` 事件，把运行设为 `failed` 并带有 `closed_reason: timed_out`，
并通知正在等待的父工作流。截止时间已过时仍在等待活动或定时器的运行，会由 Server 的维护流程关闭。
参见[超时](./features/timeouts.md)。

## 恢复流程 {#recovery-process}

首先检查运行的持久状态以及失败活动的重试策略。已耗尽其尝试的活动失败已经到达工作流代码，
如果工作流代码没有处理它，运行就已关闭。部署修复并不会重新打开它。

只有当运行的活动仍有剩余尝试和时间时，你才能在运行等待期间修复代码。对于仍在等待可重试活动的运行：

1. 在运行的历史和 Worker 的日志中找到失败的活动及其错误。
2. 修复原因并部署修复后的 Worker。
3. 让下一次符合条件的重试在修复后的 Worker 上运行。修复（repair）恢复的是丢失的任务传输；它不会增加尝试次数。
4. 在 Waterline、历史导出或 Server API 中检查持久结果，而不是只看某个 Worker 的一行日志。

对于已关闭的失败运行，请在决定如何处理之前保留其历史并核对其外部效果。当未捕获的活动失败或结构限制结束了运行，
且工作流定义没有改变时，请使用 [redrive](#redrive)；否则请启动一个新的工作流。

## 修复 {#repair}

修复会恢复一个任务传输已丢失或工作流任务被阻塞的运行，而不改变其历史。对当前运行发送
`POST /api/workflows/{workflowId}/repair`，对选定的运行发送
`POST /api/workflows/{workflowId}/runs/{runId}/repair`，可附带一个可选的 `request_id`。
对于打开的运行，Server 会：

- 重试一个被重放阻塞的工作流任务，让修复后的 Worker 可以领取它，并回复 `repair_dispatched`；
- 在运行需要任务时再次派发该任务，并回复 `repair_dispatched`；
- 否则记录 `repair_not_needed`。

回滚部署之后，请修复受阻的运行。它们不会自行继续。参见[当运行无法跟上新代码时](./features/versioning.md#blocked-run)。

对已关闭运行的修复会被记录为以 `run_not_active` 拒绝；选定运行路由会以
`409 historical_run_command_rejected` 拒绝一个不是当前运行的运行。

Server 的维护流程也会每分钟运行一次修复：它会再次派发逾期的任务，收回已过期的工作流任务租约，按重试策略处理已过期的活动租约，创建缺失的工作流任务，
关闭截止时间已过的运行，并强制执行活动截止时间。`GET /api/system/repair` 显示策略和当前的候选项，
`POST /api/system/repair/pass` 会立即运行一轮。

| 入口 | 调用 |
| --- | --- |
| CLI | `dw workflow:repair <workflow-id>` |
| Go SDK | `handle.Repair(ctx)` 针对句柄选定的运行，返回 `client.RepairReceipt`，其 `Outcome` 为 `client.RepairDispatched` 或 `client.RepairNotNeeded` |
| PHP SDK | `Client::repairWorkflow($workflowId, $runId)` |
| Python SDK | `await client.repair_workflow(workflow_id)`，针对当前运行 |
| Rust SDK | `client.repair_workflow(workflow_id)` 针对当前运行，`client.repair_workflow_run(workflow_id, run_id)` 针对选定的运行 |
| TypeScript SDK | `handle.repair()` 针对句柄选定的运行，句柄没有运行 ID 时针对当前运行，返回 `RepairReceipt`，其 `outcome` 为 `repair_dispatched` 或 `repair_not_needed` |

## 服务入口拒绝与恢复 {#service-entry-recovery}

当 Worker 无法把运行记录的输入解码为工作流的参数时，它会在任何工作流代码运行之前报告
`workflow_entry_arguments_mismatch`。Server 会把失败的工作流任务保留为 `replay_blocked`，
并带有 `replay_blocked_reason: worker_reported_replay_failure`，且不会创建另一次尝试。
运行保持打开，其输入、历史和截止时间都不变。已经开始运行的工作流代码所抛出的错误则不同：它可能让运行失败。

恢复步骤：

1. 用 `GET /api/workflows/{workflowId}/runs/{runId}/debug` 读取该运行。确认
   `latest_workflow_task_failure.reason` 为 `workflow_entry_arguments_mismatch`，并且运行仍处于打开状态。
2. 部署能接受已记录实参的代码。保持工作流 ID 和运行 ID、命名空间、队列、构建兼容性、历史和截止时间不变。
   切勿编辑已存储的输入。
3. 确认有符合条件的 Worker 运行修复后的代码；参见
   [当运行无法跟上新代码时](./features/versioning.md#blocked-run)。
4. 对选定的运行执行[修复](#repair)。
5. 检查运行是否以其记录的输入继续执行，并且只记录一次结果。如果新代码仍然拒绝该输入，
   请阅读新的拒绝信息，而不是再次修复。

参见[当运行无法跟上新代码时](./features/versioning.md#blocked-run)。

## 对失败的运行执行 redrive {#redrive}

redrive 会在同一工作流实例的新运行中继续一个失败的运行。新运行复用失败之前已完成步骤的记录结果，
并重新运行工作流的其余部分。请在修复原因之后使用它，这样付款或电子邮件这类已完成的工作就不会重复执行。

失败的运行保持关闭且不变。新运行称为后继运行，它获得下一个运行编号，并成为实例的当前运行。
它的 `continued_from_run_id` 指向失败的运行，它的 `WorkflowStarted` 事件记录
`recovery_kind: redrive` 和 `resume_step_sequence`，后者是恢复执行的步骤。

后继运行从头重放工作流代码：

- 在失败运行中已完成的活动、本地活动或子工作流（包括经过重试后完成的）返回其记录结果，而不会再次运行。
- 失败步骤之前的副作用或版本标记返回其记录的值。
- 在失败步骤之前已触发的普通定时器会被记录为已触发，不会再次等待。
- 工作流等待过的信号，以及它捕获的活动失败，会按记录重放。
- 如果运行因活动失败或超时而结束，该活动会作为新的活动执行再次被调度，并在工作流的重试策略下重新开始尝试。
- 如果运行因结构限制而结束，后继运行会从工作流代码未曾到达的步骤处恢复执行。
- 备忘录和搜索属性会传递给后继运行，既包括运行开始时设置的，也包括工作流代码在失败步骤之前写入的。
- 后继运行保留失败运行的执行截止时间。它的运行超时重新开始计算。
- 每个被复用的步骤都带有 `reused_from_run_id` 和 `reused_recorded_at`，因此后继运行可以再次 redrive，
  并且每个步骤只被复用一次。

### 请求 redrive {#request-a-redrive}

发送 `POST /api/workflows/{workflowId}/runs/{runId}/redrive`，可附带一个最多 191 个字符的可选
`request_id`。被接受的 redrive 会返回后继运行的运行 ID 和 `resume_step_sequence`。被拒绝的 redrive
会返回一个 `reason`，且不做任何更改。对已经 redrive 过的运行再次 redrive，会返回已有的后继运行。
同一实例之前的某次 redrive 用过的 `request_id` 会以 `request_id_already_used` 被拒绝。CLI 形式为
`dw workflow:redrive <workflow-id> <run-id> --request-id <id>`。

<Tabs groupId="sdk-language">
<TabItem value="go" label="Go" default>

```go
package orders

import (
	"context"

	"go.durable-workflow.com/sdk/client"
)

func redrive(ctx context.Context, sdk *client.Client, workflowID, failedRunID string) (string, error) {
	failed, err := client.SelectRun[string](sdk, workflowID, failedRunID)
	if err != nil {
		return "", err
	}
	successor, _, err := failed.Redrive(ctx, client.RedriveOptions{RequestID: "incident-42"})
	if err != nil {
		return "", err
	}
	return successor.RunID, nil
}
```

Server 按修订版本比较定义，因此该运行必须是从以 `worker.WorkflowRegistrationOptions.Revision`
注册的工作流启动的，并且其队列上的 Worker 必须仍然注册该修订版本。参见 Go 文档中的
[Redrive](https://go.durable-workflow.com/sdk/client/#Handle.Redrive)。

</TabItem>
<TabItem value="php" label="PHP">

```php
<?php

use DurableWorkflow\Client;

function redrive(Client $client, string $workflowId, string $failedRunId): string
{
    $result = $client->redriveWorkflow($workflowId, $failedRunId, 'incident-42');

    return $result['run_id'];
}
```

PHP Worker 会自动为每个工作流报告定义指纹。

</TabItem>
<TabItem value="python" label="Python">

```python
async def redrive(client, workflow_id, failed_run_id):
    result = await client.redrive_workflow(workflow_id, failed_run_id, request_id="incident-42")
    return result.run_id
```

`handle.redrive(request_id=...)` 对句柄选定的运行执行 redrive。Python Worker 会自动为每个工作流报告定义指纹。

</TabItem>
<TabItem value="rust" label="Rust">

```rust
use durable_workflow::{Client, Result};

pub async fn redrive(client: &Client, workflow_id: &str, failed_run_id: &str) -> Result<String> {
    let result = client
        .redrive_workflow_run(workflow_id, failed_run_id, Some("incident-42"))
        .await?;
    Ok(result.run_id)
}
```

`handle.redrive(request_id)` 对句柄选定的运行执行 redrive。请为每个你想要 redrive 的工作流调用
`Worker::set_workflow_definition_sources()`；未带源标识注册的工作流仍然可以运行，但 Server 会拒绝对其执行 redrive。

</TabItem>
<TabItem value="typescript" label="TypeScript">

```ts title="redrive.ts"
import type { Client } from '@durable-workflow/sdk/client';

export async function redrive(client: Client, workflowId: string, failedRunId: string): Promise<string> {
  const receipt = await client.handle(workflowId, failedRunId).redrive({ requestId: 'incident-42' });
  return receipt.runId;
}
```

Server 按修订版本比较定义，因此该运行必须由使用 `defineWorkflow(name, run, { revision })`
定义的工作流启动，并且其队列上的 Worker 必须仍注册该修订版本。未带修订版本定义的工作流仍然可以运行，
但 Server 会拒绝对其执行 redrive。参见 TypeScript API 参考中的
[`handle.redrive()`](https://typescript.durable-workflow.com/api/sdk/client/WorkflowHandle/#redrive)。

</TabItem>
</Tabs>

### 在修正后的工作流代码上执行 redrive {#redrive-corrected-definition}

redrive 在与失败运行相同的工作流定义上运行后继运行。当工作流代码抛出异常时，同样的代码会在同一步骤再次抛出，
因此 Server 会以 `workflow_code_failure_requires_corrected_definition` 拒绝该 redrive。
当运行队列上的 Worker 报告的定义指纹与启动时记录的不同时，Server 会以
`workflow_definition_unavailable_or_changed` 拒绝。Server 没有在已更改的工作流代码上执行 redrive 的选项。

请修复活动代码、配置或下游系统，然后执行 redrive。如果修复必须更改工作流代码，
请保留失败运行的历史，核对其效果，并在修复后的代码上启动一个新的工作流。

### 失败的运行何时可以 redrive {#redrive-eligibility}

当以下条件全部成立时，Server 会接受 redrive：

- 该运行是实例的当前运行，且其状态为 `failed`；
- 结束运行的是工作流代码未捕获的活动失败或活动超时，或者结构限制。工作流代码失败或工作流超时会被拒绝；
- 后继运行能够根据记录重放失败步骤之前的每个步骤：单独或在已结束的并行组中完成的活动、本地活动或子工作流；
  工作流代码捕获的活动失败；副作用；版本标记；备忘录或搜索属性的 upsert；工作流等待过的信号；
  或已触发的普通定时器；
- 失败的活动不在并行组中，且运行没有父工作流；
- 执行截止时间尚未过去；
- 启动时记录的工作流定义指纹与运行队列上的 Worker 报告的指纹一致。

拒绝时会指明第一条未满足的规则：

| 原因 | 含义 |
| --- | --- |
| `run_not_failed` | 运行不处于 `failed` 状态。 |
| `source_run_not_current` | 该实例存在一个更新的运行。 |
| `workflow_code_failure_requires_corrected_definition` | 工作流代码抛出了异常，因此同样的代码会再次抛出。 |
| `unrecorded_failure_boundary` | 运行的失败没有指明是哪个活动造成的，因此 Server 无法判断要重新运行哪个步骤。PHP、Rust 和 TypeScript SDK 不会指明超时的活动，也没有任何 SDK 会指明本地活动。 |
| `unsupported_parallel_group` | 失败的活动位于并行组中。Worker 会同时启动一个组的所有成员，因此只记录了部分成员的后继运行会永远等待。此外，Go SDK 不会重放来自失败运行的已结束的组。 |
| `unsupported_history`, `unsupported_timer` | 失败之前的历史中有 redrive 无法复制的步骤：条件等待、已取消的定时器或活动、选择、服务调用，或者位于取消作用域或并行组中的定时器。它们的返回值取决于周围发生的其他事情。PHP 和 Python SDK 通过条件来等待信号。 |
| `service_redrive_history_not_qualified` | 失败之前的步骤包含已应用的更新。它的处理程序在两个步骤之间运行，而 redrive 不会保留这个位置。 |
| `unsupported_child_outcome`, `unsupported_open_child` | 某个子工作流调用失败、被取消、被终止，或者仍未结束。 |
| `workflow_definition_unavailable_or_changed` | 没有记录定义指纹，或者 Worker 现在报告的指纹不同。 |
| `unsupported_source_metadata`, `unsupported_source_link_or_payload` | 该运行是另一个工作流的子工作流，且父工作流已经收到了它的失败。当运行的输入已不在外部载荷存储中时，也会返回第二个原因。 |
| `unsupported_pending_signal`, `unsupported_pending_update` | 运行已接受某个信号或更新，但工作流代码尚未处理它。后继运行无法接手。 |
| `unsupported_local_activity` | 运行中有位于并行组或取消作用域中的本地活动。使用 Go Worker 时，任何本地活动都会被拒绝，因为 Go SDK 不会重放来自失败运行的本地活动。 |
| `external_activity_payload_not_supported`, `external_signal_payload_not_supported`, `external_update_payload_not_supported` | 某个不是结果的载荷（例如信号的参数）位于外部载荷存储中。保留策略可能在后继运行仍需要它时将其删除。 |
| `external_activity_result_not_supported`, `external_side_effect_result_not_supported` | 某个结果位于 Server 不管理的外部存储中。 |
| `missing_activity_result`, `unavailable_activity_result` | 某个已完成活动的结果缺失、无法解码，或已不在外部载荷存储中。 |
| `unsupported_visibility_metadata` | 工作流代码在后继运行不会复用的步骤上写入了备忘录或搜索属性。 |
| `invalid_activity_retry_history` | 某个被重试活动的各次尝试没有构成一个一致的重试序列。 |
| `execution_deadline_elapsed` | 执行截止时间已过。 |
| `redrive_turn_projection_not_qualified` | Server 无法重建后继运行要重放的工作流回合。 |
| `request_id_already_used` | 该 `request_id` 已用于该实例的另一次 redrive。 |
| `invalid_request_id` | `request_id` 超过 191 个字符。 |
| `already_redriven` | 运行详情对已经 redrive 过的运行报告此原因。对其发出的 redrive 请求会返回已有的后继运行。 |
| `run_not_found`, `instance_not_found` | 命名空间中不存在该运行或实例。 |

其他原因表示历史不具备预期的结构，例如 `invalid_history`、`events_after_failure`、
`missing_start`、`activity_sequence_gap` 和 `invalid_failed_step`。请先导出运行的历史并进行检查，
再决定如何恢复。

### 检查运行能否 redrive {#redrive-check}

运行的描述会在 `actions` 下报告 `can_redrive` 和 `redrive_blocked_reason`，Waterline 的运行详情也会显示它们。
它们来自与 redrive 相同的检查，只是描述只检查是否记录了指纹；redrive 请求还会把它与 Worker 当前的指纹进行比较。

### 版本历史 {#redrive-earlier-releases}

Native Server 3.7.0 会把启动时的备忘录和搜索属性传递给后继运行，并报告 `can_redrive`。3.8.0
复用副作用和版本标记，3.11.0 复用已触发的普通定时器。从 3.54.0 起，Server 会复用经过重试的活动，
因此失败活动已耗尽其重试的运行也可以 redrive，并且 Server 接受结构限制失败。
从 3.74.0 起，它还会复用本地活动、子工作流、等待过的信号、捕获的活动失败、并行组、
备忘录和搜索属性的 upsert 以及外部载荷存储中的结果，并接受以活动超时作为失败步骤。

## 工作流级重试 {#workflow-level-retry}

Server 不会自行重试失败的工作流。活动重试策略在合适的层次处理瞬时故障，重放在 Worker 丢失后恢复工作流任务，
[continue-as-new](./features/continue-as-new.md) 有意地重新开始一个长期运行的工作流，
[修复](#repair)恢复丢失的任务传输，[redrive](#redrive) 则在你要求时继续一个失败的运行。
如果你的应用需要工作流级重试，请在工作流代码中处理活动失败，或者让启动该工作流的代码启动一个新的工作流。

## 失败报告上限 {#failure-report-limits}

SDK 会限制其发送的失败报告，以免过大的消息或堆栈导致 Server 拒绝该报告。原始类型、重试决策和尝试标识保持不变。

### PHP {#php-failure-report-limits}

PHP SDK 3.5.0 及更高版本把消息限制为 62 KiB 的 UTF-8，堆栈限制为 128 KiB，可选元数据合计限制为
64 KiB，整个编码后的报告限制为 1 MiB（包括截断标记）。参见 PHP 文档中的
[有界失败报告](https://php.durable-workflow.com/build/failures-retries/#bound-failure-diagnostics)。

### Python {#python-failure-report-limits}

Python SDK 2.11.0 及更高版本应用相同的上限。参见 Python SDK 文档中的
[有界失败报告](https://python.durable-workflow.com/reference/worker/#bounded-failure-reports)。

### Rust {#rust-failure-report-limits}

Rust SDK 4.10.1 及更高版本应用相同的上限；已知传输限制更低时，则应用该更低的限制。参见 Rust 文档中的
[有界失败报告](https://rust.durable-workflow.com/durable_workflow/guide/errors/index.html#long-error-messages)。

## 活动失败原因链 {#activity-failure-cause-chains}

活动失败可以携带一条原因链：一个最多包含八个可移植原因的有序列表，每个原因由应用编写的 `type` 和
`message` 组成，直接原因排在最前。例如，`ledger.limit_exceeded` 可以报告它由
`ledger.storage_busy` 引起，而后者又由 `ledger.connection_reset` 引起。各 SDK 中读取原因的工作流代码
都会看到同一个列表，它在导出、导入和冷重放后依然保留。

原因是描述性的。决定重试的是顶层的类型、消息、详情和不可重试标志；在
`non_retryable_error_types` 中列出某个原因的类型没有任何效果。只发送类型和消息，
从不发送类名、堆栈跟踪或源代码位置。

原因链需要原生 Server 3.54.0 或更高版本，并设置
`DW_ACTIVITY_FAILURE_CAUSES_ENABLED=true`。该设置默认关闭，接受 `true`、`false`、`1` 或 `0`，
设置为其他任何值时会拒绝启动。设置关闭期间，Server 会忽略原因列表且不声明任何能力，因此生产方不会发送原因。

| SDK | 版本 | 生产方 | 读取方 |
| --- | --- | --- | --- |
| Go | v1.0.0 及更高版本 | [`dw.FailureCause`](https://go.durable-workflow.com/sdk/#FailureCause) | `ActivityError.Causes` |
| PHP | 3.53.0 及更高版本 | [`FailureCause`](https://php.durable-workflow.com/build/failures-retries/#say-why-an-activity-failed) | `ActivityFailed::causes()` |
| Python | 2.45.0 及更高版本 | [`FailureCause`](https://python.durable-workflow.com/guides/errors/#tell-it-the-cause) | `ActivityFailed.causes` |
| Rust | 5.13.0 及更高版本 | [`FailureCause`](https://rust.durable-workflow.com/durable_workflow/guide/errors/index.html#tell-the-workflow-the-cause) | `ActivityFailure::causes()` |
| TypeScript | 0.6.0 及更高版本 | [`FailureCause`](https://typescript.durable-workflow.com/api/sdk/worker/FailureCause/) | `ActivityFailure.causes` |

### 推出原因链 {#cause-chain-rollout}

持有原因链的运行只会交给能够读取它的工作流 Worker。这些 Worker 会注册
`activity_failure_cause_chain_reader` 能力。请按以下顺序推出：

1. 把队列上的每个工作流 Worker 升级到上表中的 SDK 版本，使每个 Worker 都注册为读取方。
2. 设置 `DW_ACTIVITY_FAILURE_CAUSES_ENABLED=true` 并重启 Server。
3. 发布会串联原因的活动代码。

设置开启期间，Server 会声明 `activity_failure_cause_chain` 能力，活动 Worker 只有在看到该能力时才会发送原因。
超出上限的列表会以 `422 invalid_activity_failure_causes` 被拒绝。如果队列上仍有不具备读取方能力的工作流 Worker，
则会以 `409 activity_failure_causes_reader_unavailable` 拒绝。这两种拒绝都不会记录该失败。
随后 SDK 会不带原因再报告一次同样的失败，因此活动的结果和重试都不会改变。

之后关闭该设置会停止产生新的原因链，但会保留已保存的原因链。持有原因链的运行仍然只会交给读取方 Worker，
无论是工作流任务、历史分页、查询还是更新校验。

### 导出带原因的运行 {#cause-chain-export}

保留了原因链的运行只能以可移植历史封装导出，即
`GET /api/workflows/{workflow_id}/runs/{run_id}/history/export?schema=durable-workflow.portable.history-export&schema_version=1`。
其完整性校验和覆盖原因文本。各 SDK 的可移植导出调用会请求并验证它，SDK 的重放器也接受它。
对这样的运行进行普通的包导出会以 `409 history_export_portable_envelope_required` 被拒绝，
因此原因绝不会被悄然丢弃。只有在该设置开启时，Server 才会通过 `POST /api/workflows/import/history` 导入该封装。

[Server 契约](https://github.com/durable-workflow/server/blob/main/docs/contracts/activity-failure-cause-chain.md)
给出了准确的上限、拒绝规则和封装格式。

## 相关指南 {#related-guides}

- [执行保证与幂等性](./constraints/execution-guarantees.md)
- [测试](./testing.md)
- [监控](./monitoring.md)
