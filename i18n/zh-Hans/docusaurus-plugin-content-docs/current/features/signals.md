---
sidebar_position: 1
title: 信号
description: 在 Go、PHP、Python、Rust 和 TypeScript 中，向正在运行的工作流发送消息，在工作流代码中等待它，在一次调用中启动工作流并发送信号，以及向另一个工作流发送信号。
tags:
  - signals
  - human-in-the-loop
  - client
keywords:
  - 工作流信号
  - signal-with-start
  - 向外部工作流发送信号
  - 审批
---

import Tabs from '@theme/Tabs';
import TabItem from '@theme/TabItem';

# 信号 {#signals}

信号是发给正在运行的工作流的一条消息，例如一次审批，或“款项已到账”。Server 记录信号后，发送方立即得到应答，不会等待工作流。

- 发送方需要结果？请使用[更新](./updates.md)。
- 有许多条需要按顺序处理的消息？请使用[消息流](./message-streams.md)。

## 等待信号并发送信号 {#declare-wait-for-and-send-a-signal}

工作流声明 `approve` 信号并等待它。客户端发送该信号。

<Tabs groupId="sdk-language">
<TabItem value="go" label="Go" default>

```go
package orders

import (
	"context"

	dw "go.durable-workflow.com/sdk"
	"go.durable-workflow.com/sdk/client"
	"go.durable-workflow.com/sdk/worker"
	"go.durable-workflow.com/sdk/workflow"
)

type Order struct{ ID string }

type Approval struct{ By string }

var (
	ApproveOrder = dw.Workflow[Order, string]("orders.approval")
	Approve      = dw.Signal[Approval]("approve")
)

func Register(registry *worker.Registry) error {
	err := worker.RegisterWorkflow(registry, ApproveOrder, func(ctx workflow.Context, order Order) (string, error) {
		approval, err := workflow.AwaitSignal(ctx, Approve)
		if err != nil {
			return "", err
		}
		return order.ID + " approved by " + approval.By, nil
	})
	if err != nil {
		return err
	}
	// Declares the signal, so the Server admits it for this workflow type.
	return worker.RegisterSignal(registry, ApproveOrder, Approve, func(workflow.Context, Approval) error { return nil })
}

func SendApproval(ctx context.Context, sdk *client.Client) (client.SignalReceipt, error) {
	handle, err := client.SelectWorkflow[string](ctx, sdk, "order-1042")
	if err != nil {
		return client.SignalReceipt{}, err
	}
	return client.SignalWithRequestID(ctx, handle, Approve, Approval{By: "Ada"}, "approve-order-1042")
}
```

</TabItem>
<TabItem value="php" label="PHP">

```php
<?php

use DurableWorkflow\Attribute\Signal;
use DurableWorkflow\Attribute\Workflow;
use DurableWorkflow\Client;
use DurableWorkflow\Worker\WorkflowContext;

final class OrderApprovalWorkflow
{
    #[Workflow('orders.approval')]
    public function run(WorkflowContext $context, string $orderId): string
    {
        $context->waitCondition(
            static fn (): bool => $context->signals('approve') !== [],
            key: 'order-approved',
        );
        [$approvedBy] = $context->signals('approve')[0];

        return "{$orderId} approved by {$approvedBy}";
    }

    // Declares the signal and its argument for the Server. It is never called.
    #[Signal('approve')]
    public function approve(string $approvedBy): void
    {
    }
}

$client = new Client(
    baseUri: getenv('DURABLE_WORKFLOW_SERVER_URL'),
    token: getenv('DURABLE_WORKFLOW_AUTH_TOKEN'),
);

$receipt = $client->signalWorkflow(
    'order-1042',
    'approve',
    ['Ada'],
    requestId: 'approve-order-1042',
);
```

</TabItem>
<TabItem value="python" label="Python">

```python
from durable_workflow import Client, workflow


@workflow.defn(name="orders.approval")
class OrderApproval:
    def __init__(self) -> None:
        self.approved_by: str | None = None

    @workflow.signal("approve")
    def approve(self, approved_by: str) -> None:
        self.approved_by = approved_by

    def run(self, ctx: workflow.WorkflowContext, order_id: str):
        yield ctx.wait_condition(lambda: self.approved_by is not None, key="order-approved")
        return f"{order_id} approved by {self.approved_by}"


async def send_approval(client: Client) -> None:
    receipt = await client.signal_workflow(
        "order-1042", "approve", args=["Ada"], request_id="approve-order-1042",
    )
    print(receipt["outcome"])
```

</TabItem>
<TabItem value="rust" label="Rust">

```rust
use durable_workflow::{json, Client, Worker};

fn register(worker: &mut Worker) -> durable_workflow::Result<()> {
    worker.register_workflow("orders.approval", |ctx, input| async move {
        let order_id = input[0].as_str().unwrap_or_default().to_owned();
        // Returns the next "approve" signal, including one sent before this call.
        let approval = ctx.next_signal("approve").await?;
        let approved_by = approval[0].as_str().unwrap_or_default().to_owned();
        Ok(json!(format!("{order_id} approved by {approved_by}")))
    });
    // Declares the signal, so the Server admits it for this workflow type.
    worker.declare_workflow_signals("orders.approval", &["approve"])
}

async fn send_approval(client: &Client) -> durable_workflow::Result<()> {
    let receipt = client
        .signal_workflow_with_request_id("order-1042", "approve", ["Ada"], "approve-order-1042")
        .await?;
    println!("{}", receipt["outcome"]);
    Ok(())
}
```

</TabItem>
<TabItem value="typescript" label="TypeScript">

```ts title="signals.ts"
import { Client } from '@durable-workflow/sdk/client';
import { defineSignal, defineWorkflow } from '@durable-workflow/sdk/workflow';

export const approve = defineSignal<[approvedBy: string]>('approve');

export const orderApproval = defineWorkflow(
  'orders.approval',
  async (ctx, orderId: string) => {
    const [approvedBy] = await ctx.waitForSignal(approve);
    return `${orderId} approved by ${approvedBy}`;
  },
  { signals: [approve] },
);

const client = new Client({
  endpoint: process.env.DURABLE_WORKFLOW_SERVER_URL ?? 'http://localhost:8080',
  token: process.env.DURABLE_WORKFLOW_AUTH_TOKEN,
});
await client.handle<string>('order-1042').signalWithOptions(approve, ['Ada'], {
  requestId: 'approve-order-1042',
});
```

</TabItem>
</Tabs>

- **工作流忙碌时，信号不会丢失。** Server 会保存它，工作流在下一次等待时得到它。信号按 Server 收到的顺序到达。
- **要在有时间限制的情况下等待**，或等待的不只是一个信号，参见[等待条件](./condition-waits.md)。
- **在 Go、PHP、Python 和 TypeScript 中，也可以用处理器在每次信号到达时修改工作流的状态**。具体做法见各 [SDK 指南](../quickstart.md)。

## 重复发送也不会出问题 {#retry-with-the-same-command-key}

如果信号的应答丢失，你就无法知道信号是否已送达。请像示例中那样给信号设置请求 ID，并在发送之前保存它。之后用同一个 ID 再次发送同样的信号。Server 只记录一次，并再次返回第一次的应答，标记为 `retained`。

ID 相同但内容不同的信号会以 `request_id_conflict` 被拒绝。

## 在一次调用中启动并发送信号 {#signal-with-start}

你收到了某个订单的事件，但不知道它的工作流是否已经在运行。一次调用就能在需要时启动工作流，并投递信号：

<Tabs groupId="sdk-language">
<TabItem value="go" label="Go" default>

```go
handle, receipt, err := client.SignalWithStart(ctx, sdk, OrderEntity,
	client.SignalWithStartOptions{
		StartOptions: client.StartOptions{WorkflowID: "order-42", TaskQueue: "orders"},
		RequestID:    "order-42-revision-2",
	},
	OrderInput{OrderID: "order-42"}, // input for a run this call starts
	Changed, Revision{Number: 2},    // signal and its input
)
var refused *client.Error
if errors.As(err, &refused) {
	refused.Code // For example "run_not_active". Nothing was written.
}
receipt.StartOutcome // client.StartOutcomeStartedNew or client.StartOutcomeReturnedExistingActive
```

</TabItem>
<TabItem value="php" label="PHP">

```php
use DurableWorkflow\Exception\SignalWithStartFailed;

try {
    $receipt = $client->signalWithStart(
        'orders.entity',      // workflow type
        'order-42',           // workflow ID
        'orders',             // task queue
        'changed',            // signal name
        [2],                  // signal arguments
        input: ['order-42'],  // input for a run this call starts
        requestId: 'order-42-revision-2',
    );
    $receipt['start_outcome']; // "started_new" or "returned_existing_active"
} catch (SignalWithStartFailed $failed) {
    $failed->reason(); // For example "run_not_active". Nothing was written.
}
```

</TabItem>
<TabItem value="python" label="Python">

```python
from durable_workflow.errors import SignalWithStartFailed

try:
    receipt = await client.signal_with_start(
        "order-42",
        "changed",
        workflow_type="orders.entity",
        task_queue="orders",
        input=["order-42"],
        signal_args=[2],
        request_id="order-42-revision-2",
    )
    receipt["start_outcome"]  # "started_new" or "returned_existing_active"
except SignalWithStartFailed as failed:
    failed.reason  # For example "run_not_active". Nothing was written.
```

</TabItem>
<TabItem value="rust" label="Rust">

```rust
use durable_workflow::{json, SignalWithStartOptions};

match client
    .signal_with_start(
        "orders.entity",
        "orders",
        "order-42",
        "changed",
        json!(["order-42"]),
        json!([2]),
        SignalWithStartOptions::new().request_id("order-42-revision-2"),
    )
    .await
{
    Ok(receipt) => println!("{}", receipt["start_outcome"]),
    // For example Some("run_not_active"). Nothing was written.
    Err(error) => println!("{:?}", error.signal_with_start_refusal()),
}
```

</TabItem>
<TabItem value="typescript" label="TypeScript">

```ts
import { Client, defineSignal, ServerError } from '@durable-workflow/sdk';

const client = new Client({ endpoint: 'http://localhost:8080', token: process.env.DW_OPERATOR_TOKEN });
const changed = defineSignal<[revision: number]>('changed');

try {
  const { handle, receipt } = await client.signalWithStart('orders.entity', changed, {
    workflowId: 'order-42',
    taskQueue: 'orders',
    args: ['order-42'], // input for a run this call starts
    signalArgs: [2],
    requestId: 'order-42-revision-2',
  });
  console.log(receipt.startOutcome, handle.runId); // "started_new" or "returned_existing_active"
} catch (error) {
  if (!(error instanceof ServerError)) throw error;
  console.log(error.reason); // For example "run_not_active". Nothing was written.
}
```

</TabItem>
</Tabs>

- **没有该 ID 的工作流：** 用你传入的输入启动它。
- **有打开的工作流：** 由它接收信号。你的输入会被忽略。
- **工作流已经结束：** 调用以 `run_not_active` 被拒绝。如果这种情况下要启动新的运行，请把针对已关闭运行的策略设为 `start_new_run`。

如果分成两次调用，工作流可能在两次调用之间结束，信号就会丢失。

## 向另一个工作流发送信号 {#signal-another-workflow}

工作流可以直接向另一个工作流发送信号，无需活动。即使发送方工作流被重放，Server 也只投递一次信号：

<Tabs groupId="sdk-language">
<TabItem value="go" label="Go" default>

```go
func approver(ctx workflow.Context, input ApproverInput) (string, error) {
	err := workflow.SignalExternalWorkflow(ctx, input.OrderID, "", Approve, Approval{By: "Ada"})
	var failed *workflow.ExternalSignalError
	if errors.As(err, &failed) {
		// target_not_found, target_closed or rejected, with a reason
		return "skipped: " + string(failed.Outcome) + " " + failed.Reason, nil
	}
	if err != nil {
		return "", err
	}
	return "delivered", nil
}
```

</TabItem>
<TabItem value="php" label="PHP">

```php
use DurableWorkflow\Attribute\Workflow;
use DurableWorkflow\Worker\WorkflowContext;

final class ApproverWorkflow
{
    #[Workflow('orders.approver')]
    public function run(WorkflowContext $context, string $orderId): array
    {
        $result = $context->signalExternalWorkflow($orderId, 'approve', ['Ada']);

        if (! $result->delivered()) {
            // target_not_found, target_closed or rejected, with a reason
            return ['skipped' => $result->outcome->value, 'reason' => $result->reason];
        }

        return ['delivered_to' => $result->targetRunId];
    }
}
```

</TabItem>
<TabItem value="python" label="Python">

```python
from durable_workflow import workflow


@workflow.defn(name="orders.approver")
class Approver:
    def run(self, ctx: workflow.WorkflowContext, order_id: str):
        result = yield ctx.signal_external_workflow(order_id, "approve", ["Ada"])
        if not result.delivered:
            # target_not_found, target_closed or rejected, with a reason
            return {"skipped": result.outcome, "reason": result.reason}
        return {"delivered_to": result.target_run_id}
```

</TabItem>
<TabItem value="rust" label="Rust">

```rust
use durable_workflow::{json, ExternalSignalOutcome};

worker.register_workflow("orders.approver", |ctx, input| async move {
    let order_id = input[0].as_str().unwrap_or_default().to_owned();
    let result = ctx
        .signal_external_workflow(order_id, "approve", json!(["Ada"]))
        .await?;
    match result.outcome {
        ExternalSignalOutcome::Delivered => Ok(json!({"delivered_to": result.target_run_id})),
        // target_not_found, target_closed or rejected, with a reason
        _ => Ok(json!({"skipped": result.outcome.as_str(), "reason": result.reason})),
    }
});
```

</TabItem>
<TabItem value="typescript" label="TypeScript">

```ts
import { defineSignal, defineWorkflow } from '@durable-workflow/sdk/workflow';

const approve = defineSignal<[by: string]>('approve');

export const approver = defineWorkflow('orders.approver', async (ctx, orderId: string) => {
  const result = await ctx.signalExternalWorkflow(orderId, approve, 'Ada');
  if (!result.delivered) {
    // target_not_found, target_closed or rejected, with a reason
    return { skipped: result.outcome, reason: result.reason };
  }
  return { deliveredTo: result.targetRunId };
});
```

</TabItem>
</Tabs>

结果会说明信号是否已送达。如果没有送达，则目标不存在（`target_not_found`）、已经结束（`target_closed`），或不接受该信号（`rejected`）。这不是会让工作流停下的错误，因此请检查结果。

这种方式只在同一个命名空间内有效。要到达另一个命名空间，请使用[服务操作](../polyglot/service-operations.md)。

## 信号被拒绝时 {#what-the-server-records-and-refuses}

| 原因 | 含义 |
| --- | --- |
| `instance_not_found` | 命名空间中没有该 ID 的工作流。 |
| `run_not_active` | 工作流已经结束。 |
| `unknown_signal` | 工作流没有声明该信号。以完成该运行最近一个工作流任务的 Worker 的代码为准。 |
| `invalid_signal_arguments` | 参数的数量或类型有误。 |
| `structural_limit_exceeded` | 等待处理的信号过多，或这个信号太大。参见[结构限制](../constraints/structural-limits.md#pending-signals-and-updates)。 |

Server 无法检查加密的参数。如果参数不合适，Worker 会在读取信号时发现。Server 随后将该信号记录为 `SignalRejected`，工作流会像没有收到它一样继续。

正常完成的工作流会先收到所有还没看到的信号。如果工作流失败或被取消，它没看到的信号会记录为 `SignalRejected`。执行 [continue-as-new](./continue-as-new.md) 之后，这些信号会转到新的运行。

处理大量信号的工作流应在处理大约 500 个之后继续为新运行；参见[历史预算](./continue-as-new.md#history-budget)。

## 修改信号的内容 {#evolve-a-signal-payload}

打开的工作流在历史中保存着旧信号，新代码会再次读取它们。请发送一个 map，而不是多个参数，并且只向其中添加字段。如果含义变了，请使用新的信号名。

## 谁可以发送信号 {#sender-identity-and-authorization}

发送信号需要具有 `operator` 或 `admin` 角色的令牌。Server 会记录使用了哪个令牌。信号中的姓名，例如 `approvedBy`，只是数据。请先在你自己的应用中检查谁有权审批，再发送信号。
