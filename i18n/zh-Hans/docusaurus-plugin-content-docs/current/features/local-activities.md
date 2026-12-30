---
sidebar_position: 23
title: 本地活动
description: 在工作流 Worker 持有工作流任务期间于其内部运行短时活动，Durable Workflow Server 会把其尝试、重试和结果记录为普通的活动历史，并附有 Go、PHP、Python、Rust 和 TypeScript SDK 示例。
tags:
  - activities
  - workers
  - execution
keywords:
  - 本地活动
  - localActivity
  - record_local_activity
  - 同进程活动
  - 工作流任务租约
---

import Tabs from '@theme/Tabs';
import TabItem from '@theme/TabItem';
import SdkSupport from '@site/src/components/SdkSupport';

# 本地活动 {#local-activities}

本地活动在工作流 Worker 持有一个工作流任务期间于其内部运行，而不经过活动任务队列。
Worker 自己运行各次尝试，并随该任务的完成一起上报它们。Server 把它们记录为普通的活动历史，
因此重放、历史导出和 Waterline 看到的活动与其他活动无异，只是被标记为本地。

对于工作流 Worker 自己就能完成的短时、幂等工作，例如一次缓存读取、一次快速校验或一次对快速内部服务的调用，
请使用本地活动。对于缓慢的 I/O、CPU 密集型工作、需要自己的 Worker 或队列的工作，
以及任何在工作流 Worker 丢失后仍应继续运行的工作，请使用普通[活动](../defining-workflows/activities.md)。

## Server 记录什么 {#what-the-server-records}

本地活动以工作流任务完成中的一个 `record_local_activity` 命令到达 Server。
该命令携带活动类型、其实参、其重试和超时设置、Worker 运行过的每次尝试及其结果和心跳，
以及最终结果或失败。Server 会：

- 要求该命令列出其各次尝试；
- 要求持有该任务的 Worker 注册了 `local_activities` 能力，并在其能力清单中把它标记为受支持，
  否则以 `409 worker_capability_not_supported` 拒绝；
- 拒绝只对排队活动才有意义的选项：任务队列、Worker 会话和 schedule-to-start 超时；
- 在与该完成其余部分相同的事务中记录该活动：`ActivityScheduled`、`ActivityStarted`、
  每个上报的心跳对应一个 `ActivityHeartbeatRecorded`、两次尝试之间的 `ActivityRetryScheduled`，
  以及一个终态事件：`ActivityCompleted`、`ActivityFailed`、`ActivityTimedOut` 或
  `ActivityCancelled`。每个事件都携带 `execution_mode: local` 和 `local_activity: true`，
  活动执行的选项也会记录 `execution_mode: local`；
- 不创建活动任务，因此不会有任何活动 Worker 轮询它。

Server 会限制每个命令：最多 100 次尝试，每次尝试和每个命令最多 1,000 个心跳，
尝试或心跳时间最多为七天，重试退避最多为 86,400 秒，失败详情最多为 64 KiB。
如果某个完成中的命令超出这些限制，Server 会拒绝该完成，并且不记录其中的任何内容。

Worker 也可以使用 Server 以
`prepared_local_activities` 声明的预备路径。在该路径上，Server 会在回调运行之前接纳每次尝试，
并在心跳和结果发生时即时记录它们。在 SDK 支持的情况下，本地活动在取消作用域或并行组内走的就是这条路径。

运维指标在 `activities.local`、`activities.local_open` 和
`activities.local_attempts` 下把本地活动与排队活动分开计数。Server 在
`GET /api/cluster/info` 的
`worker_protocol.server_capabilities.local_activities` 下发布这一契约。

## 调用本地活动 {#call-a-local-activity}

每个示例都用一个本地活动校验地址，该活动允许最多三次尝试，每次最多十秒。
该活动必须注册在与工作流相同的 Worker 上。

<Tabs groupId="sdk-language">
<TabItem value="go" label="Go" default>

```go
package addresses

import (
	"time"

	dw "go.durable-workflow.com/sdk"
	"go.durable-workflow.com/sdk/worker"
	"go.durable-workflow.com/sdk/workflow"
)

type Address struct {
	Street string
	City   string
}

var Validate = dw.Activity[Address, bool]("addresses.validate")

func checkAddress(ctx workflow.Context, address Address) (bool, error) {
	return workflow.CallLocalActivityWithOptions(ctx, Validate, address, workflow.LocalActivityOptions{
		StartToCloseTimeout: 10 * time.Second,
		RetryPolicy:         &workflow.ActivityRetryPolicy{MaxAttempts: 3},
	})
}

func newWorker(registry *worker.Registry) *worker.Worker {
	return worker.New(registry, worker.Config{TaskQueue: "addresses", LocalActivities: true})
}
```

Worker 通过 `worker.Config.LocalActivities` 选择启用；
在不声明本地活动的 Server 上，注册会以 `local_activities_unavailable` 失败。
本地活动也可以通过预备路径在取消作用域或 `workflow.Parallel` 分支中运行。
配置了载荷 `Protector` 的 Worker 会拒绝本地活动。参见 Go 文档中的
[本地活动](https://go.durable-workflow.com/sdk/workflow/#CallLocalActivity)。

</TabItem>
<TabItem value="php" label="PHP">

```php
<?php

use DurableWorkflow\Attribute\Workflow;
use DurableWorkflow\Worker\WorkflowContext;

final class CheckAddressWorkflow
{
    #[Workflow('addresses.check')]
    public function run(WorkflowContext $context, array $address): bool
    {
        return $context->localActivity('addresses.validate', [$address], [
            'start_to_close_timeout' => 10,
            'retry_policy' => ['max_attempts' => 3],
        ]);
    }
}
```

每个 PHP Worker 都支持本地活动，无需选择启用。
`localActivity()` 接受 `retry_policy`、`start_to_close_timeout`、
`schedule_to_close_timeout` 和 `heartbeat_timeout`，对任何其他选项都会抛出
`InvalidArgumentException`。以 `activityProcesses: true` 和
`enablePreparedLocalActivities: true` 构造的 Worker 使用预备路径，该路径还允许设置 `cancellation_policy`。只有在没有打开的运行时，才能开启或关闭该选项。

**未开启 `enablePreparedLocalActivities` 时，本地活动不能在打开的取消作用域中运行。** 运行会停在那里。请改用普通活动，或者在作用域之后运行本地活动。在已取消的作用域内，清理可以在[屏蔽](./cancel-and-terminate.md#shield)中使用本地活动。

</TabItem>
<TabItem value="python" label="Python">

```python
from durable_workflow import workflow


@workflow.defn(name="addresses.check")
class CheckAddress:
    def run(self, ctx, address):
        return (yield ctx.local_activity(
            "addresses.validate",
            [address],
            start_to_close_timeout=10,
            retry_policy={"max_attempts": 3},
        ))
```

每个运行工作流的 Python Worker 都支持本地活动，无需选择启用。`ctx.local_activity()` 接受
`retry_policy`、`start_to_close_timeout`、`schedule_to_close_timeout`、`heartbeat_timeout`，
在预备路径上还接受 `cancellation_policy`。要求载荷保护的工作流不能调用本地活动。

</TabItem>
<TabItem value="rust" label="Rust">

```rust
use durable_workflow::{ActivityRetryPolicy, LocalActivityOptions, Worker, json};
use std::time::Duration;

pub fn configure(worker: Worker) -> Worker {
    let mut worker = worker.local_activities(true);
    worker.register_workflow("addresses.check", |ctx, input| async move {
        let address = input.get(0).cloned().unwrap_or_default();
        ctx.local_activity_with_options(
            "addresses.validate",
            LocalActivityOptions::new()
                .retry_policy(ActivityRetryPolicy::new(3))
                .start_to_close_timeout(Duration::from_secs(10)),
            json!([address]),
        )
        .await
    });
    worker
}
```

Worker 通过 `Worker::local_activities(true)` 选择启用，
并用普通的注册方法注册该活动。异步回调必须让出给 Tokio。参见 Rust 文档中的
[本地活动](https://rust.durable-workflow.com/durable_workflow/struct.LocalActivityOptions.html)。

</TabItem>
<TabItem value="typescript" label="TypeScript">

```ts title="check-address.ts"
import { defineActivity, defineWorkflow } from '@durable-workflow/sdk/workflow';

interface Address {
  street: string;
  city: string;
}

const validate = defineActivity<[address: Address], boolean>('addresses.validate', {
  startToCloseTimeout: 10,
  retryPolicy: { maxAttempts: 3 },
});

export const checkAddress = defineWorkflow('addresses.check', async (ctx, address: Address) => {
  return await ctx.localActivity(validate, address);
});
```

运行工作流的 Worker 都支持本地活动，无需选择启用。
本地活动只在根作用域中运行，且不能位于 `ctx.all()` 和其他组合器之内；其引用不能设置
`taskQueue`、`scheduleToStartTimeout` 或 `abandon` 取消策略。参见 TypeScript API 参考中的
[`ctx.localActivity()`](https://typescript.durable-workflow.com/api/sdk/workflow/WorkflowContext/#localactivity)。

</TabItem>
</Tabs>

## 重试、超时和心跳 {#retries-timeouts-and-heartbeats}

Worker 在持有工作流任务期间运行每次尝试，并在尝试运行时续租该任务的租约。
这些超时的含义与排队活动相同：

| 超时 | 限制范围 |
| --- | --- |
| `start_to_close_timeout` | 一次尝试。未设置超时时，全部五个 SDK 都给一次尝试一小时。 |
| `schedule_to_close_timeout` | 所有尝试及其退避的总和。 |
| `heartbeat_timeout` | 一次尝试期间两次心跳之间的间隔。 |

与普通活动不同，本地活动只有一次尝试，除非它的重试策略指定更多，因为每次重试都会让工作流任务等待。
一个策略最多允许 100 次尝试。耗尽所有尝试的失败会以
SDK 的普通活动失败到达工作流代码，与排队活动相同；参见
[故障与恢复](../failures-and-recovery.md#handling-exceptions)。

在内联路径上，Worker 在持有工作流任务期间等待每次重试的退避结束，因此整个重试计划必须容纳在一个工作流任务之内。
请让本地活动保持简短、重试计划保持精简，长的重试计划请使用排队活动。

## Worker 丢失与重放 {#worker-loss-and-replay}

重放会读取已记录的终态事件，并返回其结果或失败。它绝不会再次运行一个已完成的本地活动。

只有在 Server 提交该完成之后，结果才是持久的。如果 Worker 先丢失了，或者在某次尝试运行期间丢失了任务的租约，
它就什么也不会上报。工作流任务的租约过期后，另一个 Worker 领取该任务，重放历史，
并从第一次尝试开始再次运行该本地活动。请让本地活动可以安全地重复执行，
例如向其调用的系统传入一个幂等键。

被你停止的 Worker（例如在部署时）会先完成它的本地活动。为此它拥有与普通活动
[同样长的时间](../deployment.md#sdk-worker-pod-shutdown)。

在预备路径上，丢失的 Worker 留下的仍在运行的尝试，会在其租约耗尽后被记录为已中断，
如果仍有剩余尝试则会重试。

## 在本地活动与排队活动之间选择 {#choose-local-or-queued}

| 需求 | 使用 |
| --- | --- |
| 工作流 Worker 自己就能完成的快速、幂等步骤 | 本地活动 |
| 缓慢的 I/O、CPU 密集型工作或长的重试计划 | 排队的[活动](../defining-workflows/activities.md) |
| 自己的 Worker 集群、任务队列或速率限制 | 排队活动，配合[任务队列准入](../polyglot/task-queue-admission.md) |
| 在一个持有本地资源的 Worker 上运行多个活动步骤 | [Worker 会话](./worker-sessions.md) |
| 一个没有重试、超时或心跳的已记录值 | [副作用](./side-effects.md) |

## 各 SDK 的支持情况 {#support-by-sdk}

<SdkSupport features="local_activities" />

- **Go**：本地活动也可在取消作用域和并行组中运行。
- **PHP**：`enablePreparedLocalActivities` 会开启预备路径。
- **TypeScript**：本地活动在根作用域中、组合器之外运行。

何时使用本地活动，参见[选择哪种活动](../defining-workflows/activities.md#choosing-a-primitive)。
