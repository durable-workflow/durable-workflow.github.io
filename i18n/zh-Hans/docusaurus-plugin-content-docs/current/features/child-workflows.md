---
sidebar_position: 9
title: 子工作流
description: 从工作流代码启动子工作流并等待其结果，并介绍 Durable Workflow Server 关于子工作流标识、父关闭策略和取消策略的规则，以及 Go、PHP、Python、Rust 和 TypeScript SDK 的用法。
tags:
  - child-workflows
  - workflows
  - composition
keywords:
  - 子工作流
  - 父关闭策略
  - 子工作流取消策略
  - 工作流组合
---

import Tabs from '@theme/Tabs';
import TabItem from '@theme/TabItem';

# 子工作流 {#child-workflows}

子工作流是另一个工作流从自己的代码中启动的工作流运行。子工作流有自己的
工作流 ID、运行 ID、历史和重试策略，并且可以运行在另一个任务队列上、
用另一种语言编写。父工作流像等待活动一样等待子工作流的结果，
Server 则保存这两个运行之间的关联。

当你需要把一个长流程拆分成各自拥有历史的若干部分、在用另一种语言编写的
Worker 中运行某个步骤，或者扇出一个单份历史容纳不下的工作量时，请使用子工作流。

## Server 记录什么 {#what-the-server-records}

工作流代码用一个 `start_child_workflow` 命令启动子工作流。该命令指定子工作流的
`workflow_type` 并携带其 `arguments`，还可以附加 `workflow_id`、`queue`、
`parent_close_policy`、`cancellation_policy`、`retry_policy`、
`execution_timeout_seconds` 和 `run_timeout_seconds`。接受该命令时，Server 会：

- 在父工作流的命名空间中创建子工作流的工作流实例和第一个运行，放在指定的队列上；
  如果没有指定队列，则放在父工作流的队列上。固定到某个 Worker 构建的运行，
  其子工作流会保留该固定；
- 把父工作流当前的 memo 和搜索属性复制给子工作流（参见[下文](#child-metadata-inheritance)）；
- 在父工作流的历史中记录 `ChildWorkflowScheduled` 和 `ChildRunStarted`，
  并带有一个子调用 ID。即使子工作流重试或以 continue-as-new 继续，
  这次调用的子调用 ID 也保持不变；
- 记录子工作流的 `WorkflowStarted`（其中指明父运行），并给子工作流创建第一个工作流任务。

子运行关闭时，Server 会在父工作流的历史中记录 `ChildRunCompleted`、
`ChildRunFailed`、`ChildRunCancelled` 或 `ChildRunTerminated`，并给父工作流
创建一个工作流任务，于是父工作流对子工作流的等待随之返回。如果子工作流以
continue-as-new 继续，父工作流会跟随到其最新的运行。失败的子运行会按其
`retry_policy` 以同一个子调用重新启动，直到尝试次数用尽或失败不可重试。
`execution_timeout_seconds` 限制整个子工作流执行，跨越所有重试和 continue-as-new
运行；`run_timeout_seconds` 限制每次运行；运行超时不能超过执行超时。
命名空间的最大工作流超时同样适用于子工作流。

在以下情况下，Server 会拒绝整个工作流任务完成，并且不记录其中的任何内容：

- 请求的 `workflow_id` 不是最多 128 个字符的 URL 安全字符串，或者命名空间中
  已有另一个工作流在使用它（`409 child_workflow_id_unavailable`）。
  没有 `workflow_id` 时，由 Server 分配一个；
- 某个策略、超时或重试退避无效；
- 该运行已达到其待处理子工作流上限，默认为 1,000（参见
  [结构限制](../constraints/structural-limits.md#pending-activities-children-and-timers)）；
- 该运行正在取消请求之后执行清理，此时只接受清理命令
  （`422 cancellation_cleanup_command_not_available`；参见
  [取消与终止](./cancel-and-terminate.md#request-cancellation)）。

Server 会在 `ChildWorkflowScheduled` 事件上把显式 ID 记录为 `requested_child_id`。
Python 和 Rust SDK 在重放时会把它与代码中的 ID 进行比较，因此对于历史中已记录的子工作流，
添加、移除或更改其 ID 都会以 `child_workflow_id_changed` 失败。请用
[版本检查](./versioning.md)保护此类更改。

### 命名空间边界 {#namespace-boundary}

子工作流始终运行在父工作流的命名空间中。选择另一种工作流类型、语言或任务队列
都不会改变这一点。要持久调用同一集群中另一个命名空间发布的操作，请使用
[服务操作](../polyglot/service-operations.md)。

## 启动子工作流 {#start-a-child-workflow}

每个示例都在 `shipping` 任务队列上启动一个 `shipping.parcel` 子工作流，
在父工作流先关闭时终止它，并返回子工作流的结果。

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

var ShipParcel = dw.Workflow[Order, string]("shipping.parcel")

func fulfilOrder(ctx workflow.Context, order Order) (string, error) {
	return workflow.CallChildWorkflowWithOptions(ctx, ShipParcel, order, workflow.ChildWorkflowOptions{
		WorkflowID:        "parcel-" + order.ID,
		TaskQueue:         "shipping",
		ParentClosePolicy: workflow.ParentCloseTerminate,
	})
}
```

`workflow.ChildWorkflowOptions` 还接受 `CancellationPolicy`、
`RetryPolicy`（一个 `*workflow.ChildWorkflowRetryPolicy`）、`ExecutionTimeout`、
`RunTimeout` 和 `TimeoutCleanup`。未设置 `WorkflowID` 时，由 Server 分配子工作流的 ID；
未设置 `TaskQueue` 时，子工作流在父工作流的队列上运行。
对于无效的 ID，该调用会在发送任何内容之前返回错误；如果 Server 没有声明
`child_workflow_explicit_id`，工作流任务会以 `child_workflow_explicit_id_unavailable` 失败。
`workflow.CallChildWorkflow` 以默认选项启动子工作流。参见 Go 文档中的
[子工作流选项](https://go.durable-workflow.com/sdk/workflow/#ChildWorkflowOptions)。

</TabItem>
<TabItem value="php" label="PHP">

```php
<?php

use DurableWorkflow\Attribute\Workflow;
use DurableWorkflow\Worker\ParentClosePolicy;
use DurableWorkflow\Worker\WorkflowContext;

final class FulfilOrderWorkflow
{
    #[Workflow('orders.fulfil')]
    public function run(WorkflowContext $context, string $orderId): string
    {
        return $context->childWorkflow('shipping.parcel', [$orderId], [
            'workflow_id' => "parcel-{$orderId}",
            'queue' => 'shipping',
            'parent_close_policy' => ParentClosePolicy::Terminate,
        ]);
    }
}
```

这些选项还接受 `cancellation_policy`、`retry_policy`、
`execution_timeout_seconds` 和 `run_timeout_seconds`。
`$context->startChildWorkflow()` 接受相同的选项，并在启动提交后立即返回一个
`ChildWorkflowHandle`，因此父工作流可以在调用 `$handle->await()`
之前向子工作流发送信号或做其他工作。

</TabItem>
<TabItem value="python" label="Python">

```python
from durable_workflow import workflow


@workflow.defn(name="orders.fulfil")
class FulfilOrder:
    def run(self, ctx, order_id):
        return (yield ctx.start_child_workflow(
            "shipping.parcel",
            [order_id],
            workflow_id=f"parcel-{order_id}",
            task_queue="shipping",
            parent_close_policy="terminate",
        ))
```

`start_child_workflow` 还接受 `cancellation_policy`、`retry_policy`（一个
`ChildWorkflowRetryPolicy`）、`execution_timeout_seconds`、
`run_timeout_seconds` 和 `result_type`。未提供 `workflow_id` 时，由 Server 分配子工作流的 ID。
无效的 ID 会在发送任何内容之前抛出 `ValueError`；如果 Server 未声明
`child_workflow_explicit_id`，工作流任务会以 `child_workflow_explicit_id_unavailable` 失败。

</TabItem>
<TabItem value="rust" label="Rust">

```rust
use durable_workflow::{json, ChildWorkflowOptions, ParentClosePolicy, Worker};

pub fn register(worker: &mut Worker) {
    worker.register_workflow("orders.fulfil", |ctx, input| async move {
        let order_id = input[0].as_str().unwrap_or_default().to_string();
        let parcel = ctx
            .start_child_workflow(
                "shipping.parcel",
                ChildWorkflowOptions::new("shipping")
                    .workflow_id(format!("parcel-{order_id}"))
                    .parent_close_policy(ParentClosePolicy::Terminate),
                json!([order_id]),
            )
            .await?;
        Ok(parcel.result)
    });
}
```

`ChildWorkflowOptions` 还可以设置 `cancellation_policy`、`retry_policy`、
`execution_timeout_seconds` 和 `run_timeout_seconds`。未提供 `workflow_id` 时，
由 Server 分配子工作流的 ID。结果携带子工作流的工作流 ID 和运行 ID。
无效的 ID 会在发送任何内容之前返回 `Error::InvalidChildWorkflowOptions`；如果 Server 未声明
`child_workflow_explicit_id`，则返回
`Error::ChildWorkflowExplicitIdUnavailable`，使工作流任务失败。

</TabItem>
<TabItem value="typescript" label="TypeScript">

```ts title="fulfil-order.ts"
import { defineWorkflow } from '@durable-workflow/sdk/workflow';

export const fulfilOrder = defineWorkflow('orders.fulfil', async (ctx, orderId: string) => {
  return await ctx.child<[string], string>('shipping.parcel', {
    args: [orderId],
    workflowId: `parcel-${orderId}`,
    taskQueue: 'shipping',
    parentClosePolicy: 'terminate',
  });
});
```

`ctx.child()` 接受一个工作流定义或一个线上名称。这些选项还接受
`cancellationPolicy`、`retryPolicy`、`executionTimeoutSeconds`、
`runTimeoutSeconds` 和 `timeoutCleanupSeconds`。带有 `retryPolicy`
的子工作流需要 Server 的 `child_workflow_retry_policy` 能力；没有该能力时，SDK
会在发送任何内容之前拒绝它。参见
[`ctx.child()`](https://typescript.durable-workflow.com/api/sdk/workflow/WorkflowContext/#child)。

</TabItem>
</Tabs>

### 各 SDK 的子工作流选项 {#child-options}

| 选项 | Go | PHP | Python | Rust | TypeScript |
| --- | --- | --- | --- | --- | --- |
| 子工作流 ID | `WorkflowID` | `workflow_id` | `workflow_id` | `.workflow_id()` | `workflowId` |
| 任务队列 | `TaskQueue` | `queue` | `task_queue` | `ChildWorkflowOptions::new(queue)` | `taskQueue` |
| 父关闭策略 | `ParentClosePolicy` | `parent_close_policy` | `parent_close_policy` | `.parent_close_policy()` | `parentClosePolicy` |
| 取消策略 | `CancellationPolicy` | `cancellation_policy` | `cancellation_policy` | `.cancellation_policy()` | `cancellationPolicy` |
| 重试策略 | `RetryPolicy` | `retry_policy` | `retry_policy` | `.retry_policy()` | `retryPolicy` |
| 执行超时和运行超时 | `ExecutionTimeout`, `RunTimeout` | `execution_timeout_seconds`, `run_timeout_seconds` | `execution_timeout_seconds`, `run_timeout_seconds` | `.execution_timeout_seconds()`, `.run_timeout_seconds()` | `executionTimeoutSeconds`, `runTimeoutSeconds` |

Go 的时长是以整秒计的 `time.Duration` 值。

### 子工作流失败时 {#child-failures}

子工作流失败、被取消或被终止时，父工作流的等待会抛出一个错误，
父工作流可以像处理活动失败一样捕获并处理它：

| SDK | 错误 |
| --- | --- |
| Go | `*dw.ChildWorkflowError` |
| PHP | `DurableWorkflow\Exception\ChildWorkflowFailed` |
| Python | `ChildWorkflowFailed`，及其子类 `ChildWorkflowCancelled` 和 `ChildWorkflowTerminated` |
| Rust | `Error::ChildWorkflowFailed` |
| TypeScript | `ChildWorkflowFailure` |

该错误携带子工作流的失败类型和消息，因此父工作流可以区分用另一种语言编写的
子工作流抛出的 `ApplicationFailure` 和一次取消。

## 搜索属性与 memo {#child-metadata-inheritance}

新的子运行启动时，会带有父工作流当前搜索属性和 memo 的副本。这是子工作流
启动时拍下的快照，而不是实时关联：

- 子工作流可以更新复制来的键或添加自己的键，父工作流的值不会改变；
- 父工作流之后的更新不会传到子工作流；
- 子工作流从未更新过的复制搜索属性，会一直标记为继承自父工作流。

因此，对复制值的筛选（例如 `customer=customer-42`）在父子双方都保留该值时，
会同时匹配父工作流和子工作流；参见
[父子运行列表筛选](./search-attributes.md#parent-child-list-filters)。

## 父关闭策略 {#parent-close-policy}

子工作流的父关闭策略决定：当父运行在子工作流仍处于打开状态时关闭，
子工作流会怎样。该策略按每次子调用设置，并随调用一起记录。

| 策略 | 打开的子工作流会怎样 |
| --- | --- |
| `abandon` | 什么也不发生，子工作流继续独立运行。这是默认值。 |
| `request_cancellation` | 子工作流收到一个协作式取消请求，可以执行清理。如果父工作流是以这种方式被取消的，该请求会沿用父工作流自己的取消请求，包括其根 ID 和清理截止时间。否则，Server 会在父工作流中记录 `ParentCloseCancellationRequested`，并给子工作流从父工作流关闭起 600 秒的时间。 |
| `request_cancel` | 子工作流被立即取消，并以 `cancelled` 关闭。其工作流代码不会执行清理。 |
| `terminate` | 子工作流被立即终止。 |

只要父运行关闭，无论是完成、失败、超时、被取消还是被终止，Server 都会应用该策略。
已经关闭的子工作流会被跳过。对于它所处理的每个子工作流，Server 都会在父工作流的历史中
记录 `ParentClosePolicyApplied`；如果子工作流拒绝了该命令，则记录
`ParentClosePolicyFailed`。执行失败不会改变父工作流的关闭方式。

`request_cancellation` 要求子工作流的 Worker 支持协作式取消；参见
[取消工作流](./cancel-and-terminate.md)。对于无论父工作流如何都必须完成工作的
子工作流（例如发送通知），请使用 `abandon`；对于只对其父工作流有用的子工作流，
请使用 `request_cancellation` 或 `terminate`。

### continue-as-new 与打开的子工作流 {#continue-as-new-and-open-children}

以 continue-as-new 继续不会关闭工作流，因此不会应用父关闭策略。相反，
如果一个运行在其监管的子工作流仍处于打开状态时以 continue-as-new 继续，
它会在同一个事务中把这些子工作流交给新运行：

- 每个子工作流保留其关联、子调用、截止时间和父关闭策略；
- 当该运行链的最后一个运行关闭时，它会应用每个子工作流的策略，并在自己的历史中记录
  `ParentClosePolicyApplied` 或 `ParentClosePolicyFailed`。之前已关闭的运行
  不会添加任何内容；
- 交接过来的子工作流如果失败，只要链中有运行在监管它，就仍会按其记录的重试策略重试；
- 新运行没有这些子工作流的句柄，它们的结果也不会传到新运行。请把下一个运行
  需要的任何内容放在其 continue-as-new 实参中传递。

参见[继续为新运行](./continue-as-new.md#message-streams-and-children)。

## 取消策略 {#child-cancellation-policy}

子工作流的取消策略决定：当父工作流正在等待子工作流时，父工作流被协作式取消，
或者包含该子工作流的取消作用域被取消，子工作流会怎样：

| 策略 | 会发生什么 |
| --- | --- |
| `abandon` | 子工作流继续运行，父工作流的等待立即返回取消。这是默认值。 |
| `try_cancel` | Server 以同一个根请求和清理截止时间请求子工作流取消，父工作流的等待立即返回取消。 |
| `wait_cancellation_completed` | Server 请求子工作流取消，并且只在子工作流关闭之后才把取消交付给父工作流。 |

除 `abandon` 之外的策略，以及 `request_cancellation` 父关闭策略，都要求
Worker 已协商协作式取消。参见[取消工作流](./cancel-and-terminate.md)和
[取消作用域](./cancel-and-terminate.md#cancellation-scopes)。

## 并行运行子工作流 {#parallel-children}

每个 SDK 都可以把多个子工作流，或子工作流与活动，作为一个并行组启动并等待它们全部完成，
也可以让一个子工作流与定时器、信号或条件竞速。参见[并发](./concurrency.md)。

### 大规模扇出的开销 {#fan-out-cost}

每次子工作流关闭都会记录在父工作流的历史中，并以一个工作流任务唤醒父工作流；
Server 会把同一父工作流的各个子工作流的关闭逐个应用到父运行上。因此，扇出数百个子工作流
会让父工作流重放很长的历史、运行许多短小的工作流任务，并且会逼近默认的
1,000 个待处理子工作流上限。对于这种规模的扇出，请拆分工作：

- **分批：** 启动一组子工作流，等待这一组完成，然后再启动下一组。
- **树形：** 让每个子工作流启动自己的子工作流，使任何一个父工作流同时监管的
  子工作流不超过几百个。
