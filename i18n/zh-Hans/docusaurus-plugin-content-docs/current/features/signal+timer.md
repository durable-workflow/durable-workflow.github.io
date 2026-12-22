---
sidebar_position: 5
title: 信号 + 定时器
description: 在 Durable Workflow Server 上带截止时间地等待信号或条件，并了解在 Go、PHP、Python、Rust 和 TypeScript 中信号与定时器竞争时哪个输入胜出。
tags:
  - signals
  - timers
  - human-in-the-loop
keywords:
  - 带超时的信号
  - 带截止时间的等待
  - 审批超时
---

import Tabs from '@theme/Tabs';
import TabItem from '@theme/TabItem';

# 信号 + 定时器 {#signal-timer}

工作流经常要等待外部输入（例如一次审批），但如果输入没有按时到达，就必须继续往下执行。
限时等待以两种方式之一结束：输入先到达，或截止时间先到。工作流代码会得到一个说明
发生了哪一种情况的值，并且重放时总是得到相同的答案。

## Server 记录什么 {#what-the-server-records}

限时等待是一个工作流命令，Server 会把它记录为两个相互关联的事实：

- 一条等待记录和一个打开事件：等待具名信号时为 `SignalWaitOpened`，
  等待谓词时为 `ConditionWaitOpened`，其中包含条件键和以秒为单位的超时；
- 一个类型为 `signal_timeout` 或 `condition_timeout` 的定时器，
  带有一个 `TimerScheduled` 事件和到期时间。

之后，该等待只会解决一次：

| 结果 | 历史 |
| --- | --- |
| 信号在截止时间之前到达，或谓词在截止时间之前变为 true。 | `SignalApplied` 或 `ConditionWaitSatisfied`。Server 取消定时器并记录 `TimerCancelled`。 |
| 截止时间先到。 | `TimerFired`；对于条件等待，随后是 `ConditionWaitTimedOut`。 |

:::caution 等待设有截止时间时，请保持 Worker 运行

如果从信号或更新到达起，直到截止时间过去，一直没有 Worker 在运行，工作流就会走超时分支，尽管信号或更新是按时到达的。在 Server 修复此问题之前，请让截止时间长于 Worker 可能停机的时间。

:::

截止时间之后到达的信号仍会按照[信号](./signals.md#what-the-server-records-and-refuses)
中所述被接受和记录。它不会改变已记录的结果。工作流代码可以在之后的等待中读取它。

超时以整秒为单位。截止时间是一条持久的定时器行，因此能够在 Worker 重启和 Server
重启后保留；参见[定时器](./timers.md)。

## 哪个输入胜出 {#which-input-wins}

Server 按照输入在历史中的位置对它们排序，而不是按照 Worker 碰巧评估它们的时间：

- 在该等待的 `TimerFired` 事件之前记录的信号可以满足该等待，即使 Worker
  是在定时器触发之后才应用它的。
- 在 `TimerFired` 之后记录的信号不能满足该等待。
- 当有多个输入都能满足谓词时，历史中的第一个胜出。

这种排序需要启用了有序等待编写的 Native Server 3.27.0 或更高版本，以及
PHP SDK 3.29.0、Python SDK 2.23.1 或 Rust SDK 4.24.0 或更高版本。
在自托管的 Server 上，有序等待编写默认处于关闭状态。上线操作手册和更新规则参见
[限时条件的排序](../polyglot/workflow-signals.md#timed-condition-order)。

## 等待审批 24 小时 {#wait-for-approval-for-24-hours}

每个示例最多等待 24 小时以接收 `approve` 信号，并在截止时间先到时返回不同的结果。

<Tabs groupId="sdk-language">
<TabItem value="go" label="Go" default>

```go
package orders

import (
	"errors"
	"time"

	dw "go.durable-workflow.com/sdk"
	"go.durable-workflow.com/sdk/worker"
	"go.durable-workflow.com/sdk/workflow"
)

type Order struct{ ID string }

type Approval struct{ By string }

type approvedByKey struct{}

var (
	ApproveOrder = dw.Workflow[Order, string]("orders.approval")
	Approve      = dw.Signal[Approval]("approve")
)

func Register(registry *worker.Registry) error {
	return errors.Join(
		worker.RegisterWorkflow(registry, ApproveOrder, func(ctx workflow.Context, order Order) (string, error) {
			approvedBy := new(string)
			ctx = workflow.WithValue(ctx, approvedByKey{}, approvedBy)
			approved, err := workflow.AwaitCondition(ctx, workflow.ConditionOptions{
				Key: "order-approved", Revision: "v1", Timeout: 24 * time.Hour,
			}, func() bool { return *approvedBy != "" })
			if err != nil {
				return "", err
			}
			if !approved {
				return order.ID + " timed out", nil
			}
			return order.ID + " approved by " + *approvedBy, nil
		}),
		// The handler runs inside AwaitCondition, with the workflow's values.
		worker.RegisterSignal(registry, ApproveOrder, Approve, func(ctx workflow.Context, input Approval) error {
			*ctx.Value(approvedByKey{}).(*string) = input.By
			return nil
		}),
	)
}
```

`workflow.AwaitSignal` 没有截止时间。请使用带 `Timeout` 的 `workflow.AwaitCondition`，
并让信号处理器修改谓词读取的状态。截止时间胜出时，`AwaitCondition` 返回 `false`。
`Timeout` 以整秒为单位。参见 Go SDK 指南中的[信号](../polyglot/go.md#signals)。

</TabItem>
<TabItem value="php" label="PHP">

```php
<?php

use DurableWorkflow\Attribute\Signal;
use DurableWorkflow\Attribute\Workflow;
use DurableWorkflow\Worker\WorkflowContext;

final class OrderApprovalWorkflow
{
    #[Workflow('orders.approval')]
    public function run(WorkflowContext $context, string $orderId): string
    {
        $approved = $context->waitCondition(
            static fn (): bool => $context->signals('approve') !== [],
            key: 'order-approved',
            timeout: '24 hours',
        );
        if (!$approved) {
            return "{$orderId} timed out";
        }
        [$approvedBy] = $context->signals('approve')[0];

        return "{$orderId} approved by {$approvedBy}";
    }

    #[Signal('approve')]
    public function approve(string $approvedBy): void
    {
    }
}
```

截止时间胜出时，`waitCondition()` 返回 `false`。超时可以是秒数、诸如 `'24 hours'`
的时长字符串或 `DateInterval`。参见 PHP SDK 指南中的[时长](../polyglot/php.md#durations)。

</TabItem>
<TabItem value="python" label="Python">

```python
from durable_workflow import workflow


@workflow.defn(name="orders.approval")
class OrderApproval:
    def __init__(self) -> None:
        self.approved_by: str | None = None

    @workflow.signal("approve")
    def approve(self, approved_by: str) -> None:
        self.approved_by = approved_by

    def run(self, ctx: workflow.WorkflowContext, order_id: str):
        approved = yield ctx.wait_condition(
            lambda: self.approved_by is not None, key="order-approved", timeout=24 * 3600,
        )
        if not approved:
            return f"{order_id} timed out"
        return f"{order_id} approved by {self.approved_by}"
```

截止时间胜出时，`ctx.wait_condition()` 产出 `False`。超时以秒为单位。参见
Python SDK 指南中的[条件等待时钟](../polyglot/python.md#condition-wait-clock)。

</TabItem>
<TabItem value="rust" label="Rust">

```rust
use durable_workflow::{json, Worker};
use std::time::Duration;

fn register(worker: &mut Worker) -> durable_workflow::Result<()> {
    worker.register_workflow("orders.approval", |ctx, input| async move {
        let order_id = input[0].as_str().unwrap_or_default().to_owned();
        let approval = ctx
            .next_signal("approve")
            .timeout(Duration::from_secs(24 * 3600))
            .await?;
        match approval {
            Some(arguments) => Ok(json!(format!("{order_id} approved by {}", arguments[0]))),
            None => Ok(json!(format!("{order_id} timed out"))),
        }
    });
    worker.declare_workflow_signals("orders.approval", &["approve"])
}
```

截止时间胜出时，`next_signal(...).timeout(...)` 返回 `None`。对于谓词，
`wait_condition!(ctx, "key", timeout: ..., predicate)` 返回
`ConditionWaitResult::TimedOut`。参见 Rust SDK 指南中的
[条件等待截止时间](../polyglot/rust.md#condition-wait-deadlines)。

</TabItem>
<TabItem value="typescript" label="TypeScript">

```ts title="signal-timer.ts"
import { defineSignal, defineWorkflow } from '@durable-workflow/sdk/workflow';

export const approve = defineSignal<[approvedBy: string]>('approve');

export const orderApproval = defineWorkflow(
  'orders.approval',
  async (ctx, orderId: string) => {
    const approval = await ctx.waitForSignal(approve, { timeout: 24 * 60 * 60 });
    if (approval === null) {
      return `${orderId} timed out`;
    }
    return `${orderId} approved by ${approval[0]}`;
  },
  { signals: [approve] },
);
```

截止时间胜出时，带 `timeout` 的 `ctx.waitForSignal()` 解析为 `null`，
`ctx.condition(key, predicate, { timeout })` 解析为 `false`。两者的超时都以整秒为单位。
参见 TypeScript SDK 指南中的[定时器](../polyglot/typescript.md#timers)。

</TabItem>
</Tabs>

## 选择一种等待 {#choose-a-wait}

| 等待对象 | 使用 |
| --- | --- |
| 一个具名信号 | Go 带信号处理器的 `AwaitCondition`、PHP 基于 `signals()` 的 `waitCondition()`、Python `wait_condition()`、Rust `next_signal(...).timeout(...)`、TypeScript `waitForSignal(..., { timeout })` |
| 由多个信号或更新修改的状态 | 各 SDK 中带超时的条件等待；参见[条件等待](./condition-waits.md) |
| 信号、定时器、活动或子工作流中最先完成的一个 | 首个完成选择；各 SDK 支持的组合参见[能力索引](../capabilities.md) |

为每个条件等待指定一个稳定的键，例如 `order-approved`。重放会把该键与历史对照检查，
因此之后的部署无法把同一个步骤复用于不同的谓词。当谓词的含义改变时，请更改键或其修订版本；
参见[版本管理](./versioning.md)。
