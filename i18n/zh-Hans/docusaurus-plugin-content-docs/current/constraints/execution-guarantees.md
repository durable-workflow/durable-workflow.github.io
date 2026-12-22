---
sidebar_position: 3.5
title: 执行保证与幂等性
description: Durable Workflow Server 对重放、重试、租约过期、重新投递和恰好一次历史所做的保证，以及用于对外部效果去重的标识符。
tags:
  - constraints
  - idempotency
  - retries
  - replay
keywords:
  - 执行保证
  - 幂等性
  - 重放
  - 重新投递
  - 租约过期
  - 至少一次
  - 恰好一次
---

import Tabs from '@theme/Tabs';
import TabItem from '@theme/TabItem';

# 执行保证与幂等性 {#execution-guarantees-and-idempotency}

Server 在**工作流重放**和**活动执行**之间划出了一条明确的界线：

- 工作流代码从已提交的历史重放，必须是确定性的。
- 活动代码执行副作用，并且**可能运行不止一次**。Server 发起的尝试次数以活动的重试策略所允许的为限，
  [没有策略时只有一次](../polyglot/activity-options.md#default-attempts)。
- 即使传输层不止一次地投递了工作，历史也会为每个已提交的工作流和活动结果，
  按其持久标识恰好记录一次。

这些保证让工作流能够在 Worker 重启、租约过期、重新投递和滚动部署后存活下来，
而不会丢失进度。

## 重放不是重试 {#replay-is-not-retry}

工作流任务通过重放运行已提交的历史来重建运行的状态，然后决定下一步做什么。
重放会再次运行工作流函数，但**不会**再次运行活动、再次发送信号，
也不会重复任何已经记录在历史中的效果。

这正是工作流代码必须保持确定性的原因。请通过活动、[副作用](../features/side-effects.md)、
SDK 的重放安全辅助函数，以及信号、更新和活动结果所传递的值来跨越持久边界；
参见[工作流约束](./workflow-constraints.md)。

## 活动可能运行不止一次 {#activity-execution-is-at-least-once}

活动是系统中产生副作用的部分，因此契约有所不同：

- Server 每次只把一个活动尝试租给一个 Worker。如果该 Worker 丢失，这次尝试就用掉了，
  只有还有剩余尝试时，活动才会再次运行。
- Worker 可能完成了外部工作，却丢失了租约，然后迟到地上报。
  Server 会拒绝这次迟到的上报，但外部效果可能已经发生。
- 一次重试会为同一个逻辑活动执行创建一个新的尝试。
- 对失败的运行执行 [redrive](../failures-and-recovery.md#redrive) 会再次调度失败的活动，
  并使用新的活动执行 ID。
- 如果[本地活动](../features/local-activities.md#worker-loss-and-replay)的 Worker
  在 Server 记录该工作流任务之前丢失，那么无论其策略如何规定，本地活动都可能再次运行。

**只有一次尝试，并不意味着结果是确定的。** Worker 可能刚扣完款，还没上报就崩溃了。
如果没有重试策略，工作流随后看到的是一次失败，尽管扣款已经成功。
因此，无论活动采用什么策略，都要让它可以安全地重复，或者确保你能查明它做了什么。

编写指南参见[活动约束](./activity-constraints.md)，Server 如何重试和恢复参见
[故障与恢复](../failures-and-recovery.md)。

## 什么是恰好一次 {#what-is-exactly-once}

Server **不**保证 Worker 只看到一次有副作用的工作。它保证的是：
已提交的历史具有权威性，并且对同一个持久标识不会重复：

- 已提交的工作流任务完成只记录一次。同一任务的第二次完成会被拒绝。
- 活动已提交的结果只记录一次。来自已不再持有租约的尝试的上报会被拒绝。
- 重放会读回这些已提交的事实，并据此重建工作流状态，而不是再次运行外部工作。

这种划分就是核心的心智模型：

- **工作可能被投递不止一次，也可能运行不止一次。**
- **已提交的历史对每个持久标识是恰好一次的。**

## 租约过期与重新投递 {#lease-expiry-and-redelivery}

已领取的任务带有租约持有者和过期时间。如果 Worker 崩溃，租约就会过期。
接下来会发生什么取决于任务的类型：

| 任务 | 租约过期时 |
| --- | --- |
| 工作流任务 | Server 会再次提供它。另一个 Worker 重放历史并继续执行。这不消耗任何重试次数。 |
| 仍有剩余尝试的活动 | Server 记录 `ActivityRetryScheduled`，并在退避之后调度一次新的尝试。 |
| 没有剩余尝试的活动 | Server 记录 `ActivityFailed`，附带 `failure_reason: lease_expired`。工作流会收到该失败，如果不处理它，运行就会失败。 |

活动[默认只有一次尝试](../polyglot/activity-options.md#default-attempts)，
因此没有重试策略时，丢失 Worker 就会使活动失败。如果 Worker 在持有活动时注销，
效果相同，而且立即发生，此时附带的是 `failure_reason: worker_deregistered`。

:::note Server 3.73.0 及更早版本

如果 Worker 以相同的 `worker_id` 重启，它之前正在运行的活动会再次运行，
无论其重试策略如何规定。

:::

:::note TypeScript SDK 0.4.2 之前的版本

请升级到 0.4.2 或更高版本。在 0.4.0 及更早版本中，Worker 每 10 秒发送一次心跳，如果此时某个活动仍在运行，
Worker 会再次启动它。在 0.4.1 及更早版本中，如果 Worker 与 Server 失去联系超过 30 秒，
正在运行的活动之后也可能再次启动。

:::

一个 `worker_id` 只属于一个正在运行的进程。两个同时运行的进程共用一个 ID 时，会互相干扰对方的活动，
因此请为每个进程分配各自的 ID。

再次投递工作流任务并不意味着 Server 忘记了已提交的内容。它意味着 Server
正在从 Worker 或网络的不确定状态中恢复。

当你看到重复执行的迹象时，请分别回答两个问题：

1. 外部效果是否发生了不止一次？
2. 历史是否为同一个持久标识记录了不止一个已提交的结果？

幂等的活动设计解决第一个问题。第二个问题由 Server 的契约保证。

## 默认幂等标识 {#default-idempotency-surfaces}

以下标识符是对工作进行去重的稳定位置：

| 标识符 | 它指代什么 | 典型用途 |
| --- | --- | --- |
| `workflow_id` | 一个工作流实例 | 处理重复启动和业务层面的标识；参见[工作流 ID](../defining-workflows/workflow-id.md) |
| `run_id` | 该工作流的一次运行 | 选择某一次运行用于 describe、历史、导出或诊断 |
| 信号和更新的 `request_id` | 一个客户端命令 | 重试信号或更新而不会投递两次；参见[命令键](../polyglot/server-api-reference.md#command-keys) |
| `activity_execution_id` | 一次运行中的一个逻辑活动及其所有重试 | 外部效果的默认幂等键 |
| `activity_attempt_id` | 该活动的一次尝试 | 当远程系统必须区分各次尝试时用于关联 |
| `schedule_id` | 一个调度 | 围绕调度所有权和触发进行去重 |

拿不准时，请把 `activity_execution_id` 用作外部操作的幂等键。
对失败的运行执行 redrive 时，它会改变；如果 redrive 不得重复该效果，
请使用来自你自己数据的键，例如订单 ID。
只有当外部系统必须区分每一次尝试时，才使用 `activity_attempt_id`。

### 各 SDK 中的活动标识 {#service-activity-identity}

每个 SDK 都会把活动代码所领取任务中的标识交给它。请跨重试保持使用执行 ID。
当 Server 省略了某个字段时，SDK 会将其报告为缺失；绝不要用任务 ID、尝试 ID
或会话 ID 替代。这些值是公开的元数据，而不是租约的证明，
它们也不会让外部效果变成恰好一次。下游系统仍然需要幂等的 API、
为不同效果使用不同的键，以及一种核对结果的方式。

| SDK | 执行 ID | 所属工作流和运行 | 指南 |
| --- | --- | --- | --- |
| Go | `worker.ActivityInfoFromContext(ctx)` `.ExecutionID` | `.WorkflowID`, `.RunID` | [活动](../polyglot/go.md#activities) |
| PHP | `$context->activityExecutionId` | `$context->workflowId`, `$context->runId` | [逻辑活动执行标识](../polyglot/php.md#activity-identity) |
| Python | `activity.context().info.activity_execution_id` | `.workflow_id`, `.run_id` | [逻辑活动执行标识](../polyglot/python.md#activity-identity) |
| Rust | `ctx.activity_execution_id()` | `ctx.workflow_id()`, `ctx.run_id()` | [稳定的活动标识](../polyglot/rust.md#activity-identity) |
| TypeScript | `ctx.info.activityExecutionId` | `ctx.info.workflowId`, `ctx.info.runId` | [活动](../polyglot/typescript.md#activities) |

TypeScript SDK 还提供 `ctx.info.idempotencyKey`，它在各次重试之间保持不变，
对于本地活动则为 `null`。每个示例都把执行 ID 作为幂等键传给支付 API。

<Tabs groupId="sdk-language">
<TabItem value="go" label="Go" default>

```go
package payments

import (
	"context"
	"errors"

	"go.durable-workflow.com/sdk/worker"
)

type Charge struct {
	OrderID string
	Amount  int64
}

type Gateway interface {
	Charge(ctx context.Context, charge Charge, idempotencyKey string) (string, error)
}

func chargeCard(gateway Gateway) func(context.Context, Charge) (string, error) {
	return func(ctx context.Context, charge Charge) (string, error) {
		info, ok := worker.ActivityInfoFromContext(ctx)
		if !ok || info.ExecutionID == "" {
			return "", errors.New("activity execution ID is missing")
		}
		return gateway.Charge(ctx, charge, info.ExecutionID)
	}
}
```

</TabItem>
<TabItem value="php" label="PHP">

```php
<?php

use DurableWorkflow\Attribute\Activity;
use DurableWorkflow\Worker\ActivityContext;

final class PaymentActivities
{
    public function __construct(private readonly PaymentGateway $gateway)
    {
    }

    #[Activity('payments.charge')]
    public function charge(ActivityContext $context, string $orderId, int $amount): string
    {
        $key = $context->activityExecutionId
            ?? throw new \RuntimeException('activity execution ID is missing');

        return $this->gateway->charge($orderId, $amount, idempotencyKey: $key);
    }
}
```

</TabItem>
<TabItem value="python" label="Python">

```python
from durable_workflow import activity

from .gateway import gateway


@activity.defn(name="payments.charge")
async def charge(order_id: str, amount: int) -> str:
    key = activity.context().info.activity_execution_id
    if key is None:
        raise RuntimeError("activity execution ID is missing")
    return await gateway.charge(order_id, amount, idempotency_key=key)
```

</TabItem>
<TabItem value="rust" label="Rust">

```rust
use durable_workflow::{ActivityError, Worker};

pub fn register(worker: &mut Worker) {
    worker.register_typed_activity_args(
        "payments.charge",
        |ctx, (order_id, amount): (String, u64)| async move {
            let key = ctx.activity_execution_id().ok_or_else(|| {
                ActivityError::new("MissingActivityIdentity", "activity execution ID is missing")
                    .non_retryable(true)
            })?;
            crate::gateway::charge(&order_id, amount, key).await
        },
    );
}
```

</TabItem>
<TabItem value="typescript" label="TypeScript">

```ts title="charge.ts"
import { implementActivity } from '@durable-workflow/sdk/worker';
import { defineActivity } from '@durable-workflow/sdk/workflow';

declare function chargeGateway(orderId: string, amount: number, idempotencyKey: string): Promise<string>;

export const charge = defineActivity<[orderId: string, amount: number], string>('payments.charge');

export const chargeActivity = implementActivity(charge, async (ctx, orderId, amount) => {
  return chargeGateway(orderId, amount, ctx.info.activityExecutionId);
});
```

</TabItem>
</Tabs>

## 开发者必须让哪些操作幂等 {#what-developers-must-make-idempotent}

你**不**需要让工作流重放幂等。SDK 通过从已提交的历史重建状态来处理重放。

你**确实**需要让外部效果可以安全重复，包括：

- 支付或计费调用
- 邮件、短信和 webhook
- 对另一个数据库或服务的写入
- 文件创建或上传
- 任何在工作流历史之外创建或更改状态的命令

常见做法：

- 向远程 API 传入幂等键。
- 写入由工作流命名的目标，例如一个已知的对象键。
- 使用以持久标识为键的 upsert 或事务。
- 让操作天然可重复，使第二次调用不会改变任何东西。

## 运维指南 {#operator-guidance}

在 Waterline、CLI 或 Server 日志中诊断某次运行时：

- 当重试策略允许时，将租约过期后重复出现的活动尝试视为预期行为，
  除非记录下来的活动结果表明情况并非如此。
- 将带有 `failure_reason: lease_expired` 的 `ActivityFailed` 视为 Worker 丢失，
  并检查外部效果是否已经发生。
- 将被拒绝的迟到完成或失败视为 Server 已解决的竞争，而不是远程效果从未发生的证据。
- 将工作流任务重放视为恢复，而不是工作流层面的重试。
- 将缺少兼容 Worker、租约卡住或反复修复视为需要调查的运维信号，
  而不是期待工作流再次执行副作用的理由。

最重要的区别在于**传输层的不确定性**与**持久结果**之间。Server 会同时报告两者，
因此你可以把它们区分开来。

## 相关指南 {#related-guides}

- [概述](./overview.md)介绍了工作流与活动的划分。
- [工作流约束](./workflow-constraints.md)涵盖确定性编写规则。
- [活动约束](./activity-constraints.md)涵盖副作用安全和幂等技术。
- [故障与恢复](../failures-and-recovery.md)涵盖重试、超时强制执行和修复。
- [活动执行模型](../features/activity-execution-model.md)解释了排队活动、本地活动、
  Worker 会话和粘性执行如何协同工作。
- [本地活动](../features/local-activities.md)解释了本地活动尝试、工作流任务心跳、
  重试和冷重放。
- [粘性执行](../features/sticky-execution.md)解释了粘性重放缓存，
  以及为什么冷重放仍然是保证正确性的后备方案。
