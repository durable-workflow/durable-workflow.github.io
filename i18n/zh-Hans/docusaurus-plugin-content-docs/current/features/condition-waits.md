---
sidebar_position: 6
title: 条件等待
description: 在 Go、PHP、Python、Rust 和 TypeScript SDK 中等待某个基于工作流状态的谓词成立，可选持久超时，以及 Durable Workflow Server 如何记录这次等待。
tags:
  - waits
  - signals
  - timers
keywords:
  - 条件等待
  - 等待条件成立
  - 条件等待超时
---

import Tabs from '@theme/Tabs';
import TabItem from '@theme/TabItem';

# 条件等待 {#condition-waits}

条件等待让工作流暂停，直到一个基于其自身状态的谓词成立。信号和更新处理器会修改该状态，
一旦谓词为真或可选的超时已过，工作流就会继续执行。当进展取决于工作流状态，
而不是某一条特定消息时，请使用条件等待。要等待某个名称的下一个信号，参见[信号](./signals.md)。

## Server 记录什么 {#what-the-server-records}

Server 从不运行谓词。Worker 在每个工作流任务中对它求值，而 Server 记录这次等待，
使其能够在 Worker 重启后继续存在：

- 当谓词为假时，Worker 返回一个 `open_condition_wait` 命令。它携带一个
  `condition_key` 和一个谓词指纹（各自最多 191 个字符），以及一个可选的
  `timeout_seconds`。Server 记录 `ConditionWaitOpened`。
- 超时必须是非负的整秒数；否则 Server 会拒绝整个完成。设置了超时时，
  Server 还会调度一个条件超时定时器。零会立即触发，而不设置超时意味着这次等待没有截止时间。
- 运行所应用的信号或更新会解除这次打开的等待，取消其定时器，并为该运行创建一个新的工作流任务，
  Worker 会在该任务中再次对谓词求值。如果定时器先触发，这次等待会以超时解除，
  工作流以 `false` 继续执行。
- 如果唤醒后谓词仍为假，Worker 会以同一个 occurrence ID 再次打开这次等待，
  但只带上距离最初截止时间所剩的时间，因此无关的信号永远不会延长它。
  对一个仍处于打开状态的 occurrence 重复打开，不会记录任何新内容。

重放时，Worker 按键和指纹匹配每次等待。每当谓词的含义发生变化时，请修改指纹，
这样旧运行的重放会拒绝新的谓词，而不是走上不同的分支。

## 等待条件 {#wait-for-a-condition}

每个示例都最多等待一小时，等待 `orders.approve` 信号，然后返回订单是否已获批准。

<Tabs groupId="sdk-language">
<TabItem value="go" label="Go" default>

```go
package approvals

import (
	"time"

	dw "go.durable-workflow.com/sdk"
	"go.durable-workflow.com/sdk/worker"
	"go.durable-workflow.com/sdk/workflow"
)

type Order struct {
	ID string
}

type Approval struct {
	By string
}

var (
	AwaitApproval = dw.Workflow[Order, string]("orders.await-approval")
	Approve       = dw.Signal[Approval]("orders.approve")
)

type approvalKey struct{}

func awaitApproval(ctx workflow.Context, order Order) (string, error) {
	approvedBy := ""
	ctx = workflow.WithValue(ctx, approvalKey{}, &approvedBy)
	approved, err := workflow.AwaitCondition(ctx, workflow.ConditionOptions{
		Key: "orders.approved", Revision: "r1", Timeout: time.Hour,
	}, func() bool { return approvedBy != "" })
	if err != nil {
		return "", err
	}
	if !approved {
		return order.ID + " timed out", nil
	}
	return order.ID + " approved by " + approvedBy, nil
}

func applyApproval(ctx workflow.Context, input Approval) error {
	*ctx.Value(approvalKey{}).(*string) = input.By
	return nil
}

func Register(registry *worker.Registry) error {
	if err := worker.RegisterWorkflow(registry, AwaitApproval, awaitApproval); err != nil {
		return err
	}
	return worker.RegisterSignal(registry, AwaitApproval, Approve, applyApproval)
}
```

`ConditionOptions` 需要一个 `Key` 和一个 `Revision`；当谓词的含义发生变化时，
请修改 revision。超时是一个整秒数。

</TabItem>
<TabItem value="php" label="PHP">

```php
<?php

use DurableWorkflow\Attribute\Signal;
use DurableWorkflow\Attribute\Workflow;
use DurableWorkflow\Worker\WorkflowContext;

final class AwaitApprovalWorkflow
{
    #[Workflow('orders.await-approval')]
    public function run(WorkflowContext $context, string $orderId): string
    {
        $approved = $context->waitCondition(
            static fn (): bool => $context->signals('orders.approve') !== [],
            key: 'orders.approved',
            timeout: '1 hour',
        );

        return $approved ? "{$orderId} approved" : "{$orderId} timed out";
    }

    #[Signal('orders.approve')]
    public function approve(): void
    {
        // Declares the signal; run() reads the recorded signals.
    }
}
```

SDK 会对谓词的源代码生成指纹，因此编辑闭包会改变指纹。

</TabItem>
<TabItem value="python" label="Python">

```python
from durable_workflow import workflow


@workflow.defn(name="orders.await-approval")
class AwaitApproval:
    def __init__(self) -> None:
        self.approved_by = None

    @workflow.signal("orders.approve")
    def approve(self, by: str) -> None:
        self.approved_by = by

    def run(self, ctx, order_id):
        approved = yield ctx.wait_condition(
            lambda: self.approved_by is not None,
            key="orders.approved",
            timeout=3600,
        )
        if not approved:
            return f"{order_id} timed out"
        return f"{order_id} approved by {self.approved_by}"
```

SDK 会对谓词的模块、限定名和源代码生成指纹，因此编辑该 lambda 会改变指纹。

</TabItem>
<TabItem value="rust" label="Rust">

```rust
use durable_workflow::{json, wait_condition, ConditionWaitResult, Worker};
use std::time::Duration;

pub fn register(worker: &mut Worker) -> durable_workflow::Result<()> {
    worker.register_workflow("orders.await-approval", |ctx, _input| async move {
        let signals = ctx.clone();
        let outcome = wait_condition!(
            ctx,
            "orders.approved",
            timeout: Duration::from_secs(3600),
            move || Ok(!signals.signals("orders.approve")?.is_empty()),
        )
        .await?;
        Ok(json!(match outcome {
            ConditionWaitResult::Satisfied => "approved",
            ConditionWaitResult::TimedOut => "timed out",
        }))
    });
    worker.declare_workflow_signals("orders.await-approval", &["orders.approve"])
}
```

`wait_condition!` 会对调用处的模块路径和谓词的 token 生成指纹。要让标识在模块移动后保持稳定，
请把 `ConditionWaitOptions::new(key, identity)` 传给 `ctx.wait_condition()`，
并在谓词变化时修改该标识。

</TabItem>
<TabItem value="typescript" label="TypeScript">

```ts title="await-approval.ts"
import { defineSignal, defineWorkflow } from '@durable-workflow/sdk/workflow';

export const approve = defineSignal<[by: string]>('orders.approve');

export const awaitApproval = defineWorkflow(
  'orders.await-approval',
  async (ctx, orderId: string) => {
    let approvedBy: string | null = null;
    ctx.setSignalHandler(approve, (by) => {
      approvedBy = by;
    });
    const approved = await ctx.condition('orders.approved', () => approvedBy !== null, { timeout: 3600 });
    return approved ? `${orderId} approved by ${approvedBy}` : `${orderId} timed out`;
  },
  { signals: [approve] },
);
```

键用于标识这次等待，而从不标识谓词的源代码。当谓词的含义发生变化时，
请传入一个新的 `revision` 选项。

</TabItem>
</Tabs>

## 谓词规则 {#predicate-rules}

- 只读取来自持久输入的工作流状态：参数、信号、更新，以及活动和子工作流的结果。
- 不要在谓词中调用活动、定时器或其他持久操作，也不要在其中读取时钟、随机值或外部状态。
- 为每个逻辑等待指定一个独立且稳定的键。两次等待可以共用一个键，
  但不同的键会让历史和 Waterline 更易于阅读。
- 只在工作流代码中调用条件等待，绝不在活动中调用。

如果等待设有截止时间，请保持至少一个 Worker 在运行；否则，即使信号或更新按时到达，等待也可能按超时处理。参见[信号 + 计时器](./signal+timer.md)。

带超时的条件等待是信号等待的截止时间形式；参见[信号与定时器](./signal+timer.md)。
要在部署之间演进谓词，参见[版本管理](./versioning.md)。
