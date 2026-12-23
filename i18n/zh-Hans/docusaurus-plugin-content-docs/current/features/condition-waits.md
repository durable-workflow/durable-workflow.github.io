---
sidebar_position: 6
title: 等待条件
description: 在 Go、PHP、Python、Rust 和 TypeScript 中，让工作流等待某个条件成立（例如获得审批），可以设置时间限制，也可以不设。
tags:
  - waits
  - signals
  - timers
  - human-in-the-loop
keywords:
  - 条件等待
  - 带超时的信号
  - 审批超时
  - 带截止时间的等待
---

import Tabs from '@theme/Tabs';
import TabItem from '@theme/TabItem';

# 等待条件 {#condition-waits}

工作流经常要等待外部的事情，例如一次审批。等待期间没有任何开销：不占用 Worker，而且 Worker 和 Server 重启后等待依然有效。

你给等待设定一个条件，通常是检查[信号](./signals.md)和[更新](./updates.md)改变了什么。条件成立或时间用完时，工作流就会继续。结果会告诉你是哪一种情况。

## 等待审批，最多 24 小时 {#wait-with-a-time-limit}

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

`workflow.AwaitSignal` 没有截止时间。请使用带 `Timeout` 的 `workflow.AwaitCondition`，并在信号处理器中修改谓词所读取的状态。如果截止时间先到，`AwaitCondition` 返回 `false`。`Timeout` 以整秒为单位。参见 Go 文档中的[信号](https://go.durable-workflow.com/sdk/workflow/#AwaitSignal)。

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

如果截止时间先到，`waitCondition()` 返回 `false`。超时可以是秒数、`'24 hours'` 这样的时长字符串，或 `DateInterval`。参见 PHP 文档中的[时长](https://php.durable-workflow.com/build/workflows-activities/#durations)。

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

如果截止时间先到，`ctx.wait_condition()` 的结果为 `False`。超时以秒为单位。参见 Python SDK 文档中的[条件等待](https://python.durable-workflow.com/guides/workflows/#the-time)。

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
            Some(arguments) => {
                let approved_by = arguments[0].as_str().unwrap_or_default();
                Ok(json!(format!("{order_id} approved by {approved_by}")))
            }
            None => Ok(json!(format!("{order_id} timed out"))),
        }
    });
    worker.declare_workflow_signals("orders.approval", &["approve"])
}
```

如果截止时间先到，`next_signal(...).timeout(...)` 返回 `None`。使用谓词时，`wait_condition!(ctx, "key", timeout: ..., predicate)` 返回 `ConditionWaitResult::TimedOut`。参见 Rust 文档中的[条件等待期限](https://rust.durable-workflow.com/durable_workflow/struct.WorkflowContext.html#method.wait_condition)。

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

如果截止时间先到，带 `timeout` 的 `ctx.waitForSignal()` 解析为 `null`，`ctx.condition(key, predicate, { timeout })` 解析为 `false`。两种超时都以整秒为单位。参见 TypeScript API 参考中的[`ctx.condition()`](https://typescript.durable-workflow.com/api/sdk/workflow/WorkflowContext/#condition)。

</TabItem>
</Tabs>

不设置时间限制，就会一直等到条件成立。时间限制以整秒为单位。

## 两者都发生时以哪个为准 {#which-input-wins}

以历史中的第一条记录为准：

- 在时间用完之前到达 Server 的信号或更新优先，即使当时没有 Worker 在运行。这时，等待在超过时限后仍会保持打开，直到有 Worker 恢复运行。此行为从 Server 3.75.1 开始生效。
- 之后到达的信号不会改变结果。Server 仍会记录它，工作流可以在之后的等待中读取。

如果信号没有让条件成立，时间限制也不会延长。

## 条件的规则 {#predicate-rules}

- 只读取工作流自己的状态：它的输入、信号、更新，以及各步骤的结果。
- 不要在条件中启动步骤，也不要读取时钟、随机值或工作流之外的任何东西。
- 给每个等待设置自己的键，例如 `order-approved`。改变条件的含义时，请在 `patched()` 后面使用新的键。参见[在运行未关闭时修改工作流](./versioning.md)。

## 等待其他事情 {#choose-a-wait}

| 等待的内容 | 使用 |
| --- | --- |
| 一个信号，无论内容是什么 | [信号](./signals.md) |
| 一段时间 | [定时器](./timers.md) |
| 多个步骤中最先完成的一个，例如活动或定时器 | [等待第一个完成者](./concurrency.md#selection) |
| 需要反复询问的事情 | [轮询外部系统](../polyglot/polling-patterns.md) |

在历史中，等待显示为带有定时器的 `ConditionWaitOpened`，随后是 `ConditionWaitSatisfied`，或者 `TimerFired` 和 `ConditionWaitTimedOut`。
