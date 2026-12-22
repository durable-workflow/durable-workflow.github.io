---
sidebar_position: 1
title: 信号
description: 向 Durable Workflow Server 上正在运行的工作流发送信号，并在 Go、PHP、Python、Rust 和 TypeScript 工作流代码中声明、等待和处理信号。
tags:
  - commands
  - signals
  - human-in-the-loop
keywords:
  - 工作流信号
  - 信号命令
  - 人工参与的工作流
---

import Tabs from '@theme/Tabs';
import TabItem from '@theme/TabItem';

# 信号 {#signals}

信号向正在运行的工作流投递一个具名输入。只要 Server 记录了该信号，调用方就会得到应答；
它不会等待工作流代码对信号作出处理。信号适用于外部事件，例如一次审批、一个被取消的订单
或一个已完成的外部作业。如果调用方需要结果，请使用[更新](./updates.md)；
如果需要一系列重复且有序的输入，请使用[消息流](./message-streams.md)。

## Server 记录和拒绝什么 {#what-the-server-records-and-refuses}

信号是[控制平面](../polyglot/server-api-reference.md#workflow-commands)上的
`POST /api/workflows/{workflowId}/signal/{signalName}`。它指向该工作流的当前运行。
指定运行的形式 `/api/workflows/{workflowId}/runs/{runId}/signal/{signalName}`
只在该运行仍是当前运行时才会被接纳。

Server 接受信号时，会在同一个事务中记录：

- 一个信号命令，包含其参数、命令序号和经过认证的主体；
- 一条状态为 `received` 的信号记录；
- 运行历史中的一个 `SignalReceived` 事件。

响应中包含 `outcome: "signal_received"` 和 `command_id`。这确认了该信号已经持久化，
但并不确认工作流代码已经处理了它。

在以下情况下，Server 会拒绝信号：

| 拒绝原因 | 状态码和 `reason` |
| --- | --- |
| 命名空间中不存在该 ID 的工作流。 | `404`，`instance_not_found` |
| 请求指定的运行已不再是当前运行。 | `409`，`historical_run_command_rejected` |
| 当前运行已关闭。 | `409`，`run_not_active` |
| 运行记录的契约没有声明该信号名。 | `404`，`unknown_signal` |
| 参数与信号声明的参数不匹配。 | `422`，`invalid_signal_arguments`，并附带 `validation_errors` |
| 运行已持有 `pending_signal_count` 个未应用的信号，或参数大于 `payload_size`。 | `409`，`structural_limit_exceeded`；参见[结构限制](../constraints/structural-limits.md#pending-signals-and-updates) |
| 名称为 `__durable_workflow_message_stream`，该名称由[消息流](./message-streams.md)传输使用。 | `422`，`runtime_reserved_signal` |
| 名称为空、长于 255 字节或包含控制字符。 | `422`，并附带出错的字段 |
| 该 `request_id` 已对应另一个命令。 | `409`，`request_id_conflict`；参见[命令键](#retry-with-the-same-command-key) |

被拒绝的信号不会添加任何历史事件。运行已关闭、未知信号和参数无效这几类拒绝
会作为被拒绝的命令保留下来，其 `outcome` 分别为 `rejected_not_active`、
`rejected_unknown_signal` 或 `rejected_invalid_arguments`。超出限制的拒绝
会作为原因为 `structural_limit_exceeded` 的被拒绝命令保留下来。

Worker 在注册时声明每种工作流类型的信号名。Server 会把这份契约记录在运行的
`WorkflowStarted` 事件中，因此运行会保留它启动时的声明。在任何 Worker 声明契约之前
就已启动的运行会接纳所有信号名。

## 声明、等待和发送信号 {#declare-wait-for-and-send-a-signal}

每个示例都在 `orders.approval` 工作流上声明一个 `approve` 信号，在工作流代码中等待它，
并从客户端带请求 ID 发送它。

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

`workflow.AwaitSignal` 返回该信号的下一个输入，包括之前已经到达的输入。
信号的输入是一个结构体。`client.Signal` 不带请求 ID 发送信号，
`client.PrepareSignal` 则保存一个带键的信号，以便另一个进程重试它。参见 Go SDK 指南中的
[信号](../polyglot/go.md#signals)。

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

`#[Signal]` 方法声明信号的名称和参数。工作流代码通过 `$context->signals()`
按到达顺序读取运行已应用的信号的参数。`Worker::declareSignal()` 为通过
`registerWorkflow()` 注册的工作流声明信号。参见 PHP SDK 指南中的
[生命周期、更新、计划与可见性](../polyglot/php.md#lifecycle-updates-schedules-and-visibility)。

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

`@workflow.signal` 方法在每次重放时按历史顺序运行，并修改工作流的内存状态。
它必须是同步的，并且不能调度持久工作。`handle.signal()` 从工作流句柄发送同样的请求。
参见 Python SDK 指南中的
[信号、查询与更新](../polyglot/python.md#signals-queries-and-updates)。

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

`ctx.next_signal()` 按到达顺序把某个名称的每个信号各返回一次。
`ctx.wait_signal()` 只等待在等待开始之后发送的信号，`ctx.signals()`
则为 `wait_condition!` 谓词返回某个名称的所有信号。参见 Rust SDK 指南中的
[按到达顺序读取信号](../polyglot/rust.md#next-signal)。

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
await client.handle<string>('order-1042').signal(approve, 'Ada');
```

`ctx.setSignalHandler()` 处理在 `waitForSignal()` 等待之外到达的某个名称的每个信号。
`handle.signal()` 会发送一个随机请求 ID，`handle.signalWithOptions()` 则接受你自己的请求 ID，
因此使用相同键的重试只会记录一次信号。参见
TypeScript SDK 指南中的[信号](../polyglot/typescript.md#signals)。

</TabItem>
</Tabs>

如果等待设有截止时间，请保持至少一个 Worker 在运行；否则，即使信号按时到达，等待也可能按超时处理。参见[信号 + 计时器](./signal+timer.md)。

## 各 SDK 的信号支持 {#signal-support-by-sdk}

| 操作 | Go | PHP | Python | Rust | TypeScript |
| --- | --- | --- | --- | --- | --- |
| 声明信号 | `worker.RegisterSignal` | `#[Signal]`、`declareSignal()` | `@workflow.signal` | `declare_workflow_signals` | `defineWorkflow` 中的 `signals` |
| 在工作流代码中等待 | `AwaitSignal`、`AwaitCondition` | 基于 `signals()` 的 `waitCondition()` | `wait_condition()` | `next_signal`、`wait_signal`、`wait_condition!` | `waitForSignal()`、`condition()` |
| 修改状态的处理器 | 用于 `AwaitCondition` 等待 | 否；代码读取 `signals()` | `@workflow.signal` | 否；代码读取 `signals()` | `setSignalHandler()` |
| 带请求 ID 发送 | 是 | 是 | 是 | 是 | 是 |
| [Signal-with-start](#signal-with-start) | 是 | 是 | 是 | 是 | 是 |
| [向另一个工作流发送信号](#signal-another-workflow) | 是 | 是 | 是 | 是 | 是 |

## 投递、关闭和 continue-as-new {#acceptance-and-closure}

Server 会一直保存已接受的信号，直到工作流代码取走它。工作流在等待活动、定时器或子工作流时
到达的信号会保持待处理状态，SDK 会把它交给下一次信号等待或处理器。
同一次运行的信号按 Server 接受它们的顺序投递。

### 信号何时启动工作流任务 {#when-a-signal-starts-a-workflow-task}

只有当运行没有就绪或正在运行的工作流任务，并且该信号能推动运行前进时，信号才会获得
自己的工作流任务：运行正在一个超时尚未触发的条件等待中，或正在按名称等待该信号，
或在其工作流契约中声明了该信号。否则，信号会等待运行的下一个任务，例如活动结果之后的那个任务。
外部 Worker 可以在[信号何时创建工作流任务](../polyglot/worker-protocol.md#signal-delivery-tasks)中
找到确切规则以及该任务的恢复字段。

只要运行收到的某个信号还没有轮到投递，运行就不会因一次完成而关闭。Server 会保持运行打开，
给 Worker 一个带有该信号的新任务，由工作流代码重新决定。运行关闭时（例如在失败、取消或超时之后）
仍未应用的信号会获得状态 `rejected`、原因 `run_closed_before_signal_applied`
和一个 `SignalRejected` 历史事件。之前的 `signal_received` 回执仍然有效。
如果调用方需要知道工作流已经应用了该输入，请使用[更新](./updates.md)。

当运行 continue-as-new 时，它已收到但尚未应用的信号如果是发送给工作流 ID 的，
并且新运行声明了这些信号，就会连同参数按原有顺序移到新运行。发送给特定运行 ID 的信号
会留在那次运行上。参见[继续为新运行](./continue-as-new.md)。

## 在一次操作中启动并发送信号 {#signal-with-start}

Signal-with-start 会启动工作流（或复用其打开的运行），并在同一个 Server 事务中把信号
记录到该运行上。先单独启动再发送信号，中间会留下空隙，运行可能在此期间关闭，信号随之被拒绝。
它需要 Native Server 3.15.0 或更高版本。Go、PHP、Python、Rust 和 TypeScript
客户端都提供它；相关调用、重复策略和已关闭运行策略以及拒绝情况，参见
[Signal-with-start](../polyglot/workflow-signals.md#signal-with-start)。

## 向另一个工作流发送信号 {#signal-another-workflow}

Go、PHP、Python、Rust 和 TypeScript 工作流代码可以通过工作流命令向其命名空间中的另一个工作流
发送信号。发送方的历史会记录该请求及其结果，重放永远不会再次发送该信号。参见
[向另一个工作流发送信号](../polyglot/workflow-signals.md#signal-another-workflow)。

## 命名空间边界 {#namespace-boundary}

信号指向客户端所在命名空间中的工作流。更改工作流 ID 或任务队列都无法到达另一个命名空间。
对于发布在另一个命名空间中的工作，请使用[服务操作](../polyglot/service-operations.md)。

## 演进信号负载 {#evolve-a-signal-payload}

信号参数会记录在历史中，重放时会用当前的工作流代码再次读取它们。
请让代码能够读取打开的运行已记录的每一种形态：

- 当负载会增长时，发送单个映射参数，并添加一个诸如 `schema_version` 的字段。
  较新的发送方可以添加可选键，较旧的读取方会忽略它。不要把会被忽略的键用于任何改变授权
  或业务行为的事情。
- 保持必填字段及其含义稳定。确定缺失的键和显式的 null 是否表示同一含义。
- Server 只检查声明的参数：它们的数量和外层类型。它不验证映射内部的字段。
  这些字段由工作流代码检查，工作流代码可以返回或记录自己的拒绝。
- 运行会保留其启动时记录的信号声明。Worker 声明一个新的顶层参数，并不会改变打开的运行
  所接纳的内容。请改为在现有映射中添加键，或者为这次变更使用新的信号名。

参数使用共享的 [Avro Value 信封](../polyglot/avro-value-protocol.md)，
因此 PHP 客户端发送的映射在 Go、Python、Rust 或 TypeScript 工作流中读起来完全相同。
应用程序的版本字段并不是 schema 注册表。关于工作流代码本身的变更，参见
[版本管理](./versioning.md)。

## 响应不确定之后 {#after-an-uncertain-response}

超时或响应丢失可能发生在 Server 已接受信号之后。之后收到的 `run_not_active`
或 `instance_not_found` 应答描述的是后来的请求，而不是原来的请求。
在发送前检查状态同样会留下空隙，运行可能在此期间关闭或 continue-as-new。

排查期间，请保留原来的工作流 ID、信号名、参数和请求 ID。不要仅仅因为一次重试被拒绝
就启动一个替代工作流。

### 使用相同的命令键重试 {#retry-with-the-same-command-key}

请求 ID 让重试本身变得安全。为每个逻辑信号选择一个键，例如 `approve-order-1042`，
并在发送之前把它和你的操作记录一起保存。响应丢失后，用相同的键、名称、参数和目标
再次发送同一个信号：

- Server 会返回原来的回执，并带有 `retained: true`，且不记录任何内容。
  只要原命令仍被保留，即使运行已经关闭或 continue-as-new，这也同样有效。
- 相同的键搭配不同的名称、参数或运行目标会以 `409` 和 `request_id_conflict` 被拒绝。
  不会记录任何内容。
- 键为 1 到 255 个 Unicode 字符，按精确值比较。不带键的信号始终是一个新信号。

完整契约和各 SDK 的调用，参见
[信号和更新的命令键](../polyglot/server-api-reference.md#command-keys)。
请求 ID 只让信号被接纳一次。它并不让该信号触发的活动只运行一次；
请为这些活动提供它们自己的[幂等性](../constraints/idempotent-vs-deterministic.md)。

## 发送方身份与授权 {#sender-identity-and-authorization}

信号路由需要 `operator` 或 `admin` 凭据。Server 会在信号命令上记录经过认证的主体，
与参数分开保存。诸如 `approvedBy` 的参数是应用数据，不能证明是谁发送了信号。
请在可信网关转发信号之前，在网关中执行你的业务规则（例如谁可以审批订单），
并从该网关经过认证的用户推导出操作者字段。参见
[信号授权与归属](../polyglot/namespace-auth-workers.md#signal-authorization-and-attribution)。

## 相关页面 {#related-pages}

- [信号 + 定时器](./signal+timer.md)在有截止时间的情况下等待信号。
- [条件等待](./condition-waits.md)等待一个基于工作流状态的谓词。
- [防抖与合并修订](./debouncing.md)处理成批涌入的信号。
- 现有的嵌入式 Laravel 应用可以按照
  [将 Laravel 应用迁移到服务模式](/docs/laravel-adoption/)改用这些调用。
