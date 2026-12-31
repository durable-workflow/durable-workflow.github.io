---
sidebar_position: 3
title: 更新
description: 向 Durable Workflow Server 上正在运行的工作流发送更新并获取其结果，涵盖 Go、PHP、Python、Rust 和 TypeScript 中的更新处理器和验证器，以及 Server 的接受和拒绝规则。
tags:
  - commands
  - updates
keywords:
  - 工作流更新
  - 更新验证器
  - 请求-响应式工作流
---

import Tabs from '@theme/Tabs';
import TabItem from '@theme/TabItem';
import SdkSupport from '@site/src/components/SdkSupport';

# 更新 {#updates}

更新向正在运行的工作流发送一个具名输入并返回结果。Server 记录该更新，Worker
把它应用到运行上，调用方可以等待处理器的结果，也可以稍后再读取。当调用方需要知道工作流
已经接受并应用了该输入时（例如向一个打开的订单添加商品），请使用更新。如果有回执就够了，
请使用[信号](./signals.md)；要在不改变状态的情况下读取状态，请使用[查询](./queries.md)。

## Server 记录和拒绝什么 {#what-the-server-records-and-refuses}

更新是[控制平面](../polyglot/server-api-reference.md#workflow-commands)上的
`POST /api/workflows/{workflowId}/update/{updateName}`。它指向当前运行。
指定运行的形式 `/api/workflows/{workflowId}/runs/{runId}/update/{updateName}`
只在该运行仍是当前运行时才会被接纳。请求体包含：

| 字段 | 含义 |
| --- | --- |
| `input` | 更新的参数。 |
| `request_id` | [命令键](#recover-after-an-uncertain-response)。当更新有验证器时为必填。 |
| `wait_for` | `accepted`（默认）在更新被记录后即应答。`completed` 还会等待处理器的结果。 |
| `wait_timeout_seconds` | `completed` 等待持续的时间，为 1 到 60 秒。默认值为 `DW_V2_UPDATE_WAIT_COMPLETION_TIMEOUT_SECONDS`，即 10 秒。 |

更新会经历以下阶段，每个阶段都记录在运行的历史中：

1. **已接受。** Server 在同一个事务中记录更新命令、一条状态为 `accepted` 的更新记录
   和一个 `UpdateAccepted` 事件。响应中包含 `update_id`。
2. **已应用。** Server 随工作流的下一个任务将更新交给 Worker，并记录 `UpdateApplied`。
   Worker 运行处理器。
3. **已完成或已失败。** Server 记录带有处理器结果的 `UpdateCompleted`，或者记录处理器的失败。
   处理器失败只会让该更新失败；运行保持打开状态。

响应中的 `update_status` 为 `accepted`、`completed`、`failed` 或 `rejected`。
已完成的更新以 `200` 应答并附带 `result`。已接受的更新，或者超时的 `completed` 等待，
以 `202` 应答；之后可以用 `GET /api/workflows/{workflowId}/updates/{updateId}`
读取结果，它接受同样的 `wait_for` 和 `wait_timeout_seconds` 查询参数。
已失败的更新以 `422` 应答，并附带失败消息和 `failure_type` 中的失败类型。

在以下情况下，Server 会拒绝更新：

| 拒绝原因 | 状态码、`reason` 和 `outcome` |
| --- | --- |
| 命名空间中不存在该 ID 的工作流。 | `404`，`instance_not_found` |
| 请求指定的运行已不再是当前运行。 | `409`，`historical_run_command_rejected` |
| 还没有 Worker 完成该运行的第一个工作流任务，刚执行 continue-as-new 之后也是如此。不会记录任何内容；请重新发送更新。 | `409`，`contract_pending`，带 `retryable: true` |
| 当前运行已关闭。 | `409`，`run_not_active`，`rejected_not_active` |
| 运行记录的契约没有声明该更新名。 | `404`，`unknown_update`，`rejected_unknown_update` |
| 参数与更新声明的参数不匹配。 | `422`，`invalid_update_arguments`，`rejected_invalid_arguments`，并附带 `validation_errors` |
| 运行已持有 `pending_update_count` 个已接受的更新，或参数大于 `payload_size`。 | `409`，`structural_limit_exceeded`；参见[结构限制](../constraints/structural-limits.md#pending-signals-and-updates) |
| 更新的验证器拒绝了它。 | `422`，`update_validator_rejected`，`rejected_invalid_arguments`；参见[验证器](#validate-updates-before-acceptance) |
| 更新有验证器，而请求没有 `request_id`。 | `422`，`update_validation_request_id_required` |
| 该 `request_id` 已对应另一个命令。 | `409`，`request_id_conflict` |

被拒绝的更新会获得状态 `rejected` 和一个 `UpdateRejected` 事件。重放会忽略该事件，
处理器永远不会运行，工作流也不会被唤醒。

在完成运行的那个工作流任务正在运行时被接受的更新，会像信号一样，在运行关闭之前获得一次投递机会。
它的处理器会运行，调用方会得到结果。当运行失败、被取消或被终止时，仍处于已接受但未应用状态的更新
会以失败关闭。当运行 continue-as-new 时，Worker 尚未应用的已接受更新会按命令顺序移到新运行。

## 处理和发送更新 {#handle-and-send-an-update}

每个示例都通过 `add-note` 更新向一个打开的订单添加备注。验证器会在 Server
接受之前拒绝空备注，客户端带请求 ID 发送更新并等待结果。

<Tabs groupId="sdk-language">
<TabItem value="go" label="Go" default>

```go
package orders

import (
	"context"
	"errors"
	"strings"

	dw "go.durable-workflow.com/sdk"
	"go.durable-workflow.com/sdk/client"
	"go.durable-workflow.com/sdk/worker"
	"go.durable-workflow.com/sdk/workflow"
)

type Order struct{ ID string }

type Note struct{ Text string }

type notesKey struct{}

var (
	CollectOrder = dw.Workflow[Order, []string]("orders.collect")
	AddNote      = dw.Update[Note, int]("add-note")
	CloseOrder   = dw.Signal[dw.Unit]("close")
)

func Register(registry *worker.Registry) error {
	return errors.Join(
		worker.RegisterWorkflow(registry, CollectOrder, func(ctx workflow.Context, order Order) ([]string, error) {
			notes := &[]string{}
			ctx = workflow.WithValue(ctx, notesKey{}, notes)
			if _, err := workflow.AwaitSignal(ctx, CloseOrder); err != nil {
				return nil, err
			}
			return *notes, nil
		}),
		worker.RegisterSignal(registry, CollectOrder, CloseOrder, nil),
		// Runs at the workflow's durable wait and returns the update's result.
		worker.RegisterUpdate(registry, CollectOrder, AddNote, func(ctx workflow.Context, note Note) (int, error) {
			notes := ctx.Value(notesKey{}).(*[]string)
			*notes = append(*notes, note.Text)
			return len(*notes), nil
		}),
		// Runs before the Server accepts the update. An error refuses it.
		worker.RegisterUpdateValidator(registry, CollectOrder, AddNote, func(_ workflow.ReadOnlyContext, note Note) error {
			if strings.TrimSpace(note.Text) == "" {
				return errors.New("note text is required")
			}
			return nil
		}),
	)
}

func AddGiftNote(ctx context.Context, sdk *client.Client) (int, error) {
	handle, err := client.SelectWorkflow[[]string](ctx, sdk, "order-1042")
	if err != nil {
		return 0, err
	}
	update, err := client.StartUpdate(ctx, handle, AddNote, Note{Text: "gift wrap"},
		client.UpdateOptions{RequestID: "order-1042-gift-note"})
	if err != nil {
		return 0, err
	}
	return update.Result(ctx)
}
```

更新处理器会得到工作流的上下文值并可以修改它们，但不能启动持久操作。
`client.StartUpdate` 在更新被接受后即返回，`Result` 则等待结果。参见 Go 文档中的
[更新](https://go.durable-workflow.com/sdk/client/#PrepareUpdate)。

</TabItem>
<TabItem value="php" label="PHP">

```php
<?php

use DurableWorkflow\Attribute\Signal;
use DurableWorkflow\Attribute\Update;
use DurableWorkflow\Attribute\UpdateValidator;
use DurableWorkflow\Attribute\Workflow;
use DurableWorkflow\Client;
use DurableWorkflow\Worker\QueryContext;
use DurableWorkflow\Worker\WorkflowContext;

final class OrderNotesWorkflow
{
    #[Workflow('orders.collect')]
    public function run(WorkflowContext $context, string $orderId): array
    {
        $context->waitCondition(
            static fn (): bool => $context->signals('close') !== [],
            key: 'order-closed',
        );

        // Workflow code reads each accepted update's arguments from history.
        return array_map(static fn (array $arguments): string => $arguments[0], $context->updates('add-note'));
    }

    #[Signal('close')]
    public function close(): void
    {
    }

    // Runs once for a newly accepted update and returns its result.
    #[Update('add-note')]
    public function addNote(QueryContext $context, string $text): array
    {
        return ['note' => trim($text)];
    }

    // Runs before the Server accepts the update. Throwing refuses it.
    #[UpdateValidator('add-note')]
    public function validateAddNote(QueryContext $context, string $text): void
    {
        if (trim($text) === '') {
            throw new \InvalidArgumentException('Note text is required.');
        }
    }
}

$client = new Client(
    baseUri: getenv('DURABLE_WORKFLOW_SERVER_URL'),
    token: getenv('DURABLE_WORKFLOW_AUTH_TOKEN'),
);

$result = $client->updateWorkflow(
    'order-1042',
    'add-note',
    ['gift wrap'],
    requestId: 'order-1042-gift-note',
);
```

`#[Update]` 处理器根据 `QueryContext` 计算更新的结果。工作流代码通过
`$context->updates()` 看到每个已接受更新的参数。`updateWorkflow()` 默认等待完成，
`updateOutcome()` 则可以稍后读取已保存的更新。参见 PHP 文档中的
[更新验证器](https://php.durable-workflow.com/build/messages/#refuse-an-update-before-its-accepted)和
[稍后读取已接受的更新](https://php.durable-workflow.com/build/messages/#apply-a-tracked-update)。

</TabItem>
<TabItem value="python" label="Python">

```python
from durable_workflow import Client, workflow


@workflow.defn(name="orders.collect")
class OrderNotes:
    def __init__(self) -> None:
        self.notes: list[str] = []
        self.closed = False

    @workflow.signal("close")
    def close(self) -> None:
        self.closed = True

    # Changes the replayed state and returns the update's result.
    @workflow.update("add-note")
    def add_note(self, text: str) -> int:
        self.notes.append(text.strip())
        return len(self.notes)

    # Runs before the Server accepts the update. Raising refuses it.
    @add_note.validator
    def validate_add_note(self, text: str) -> None:
        if not text.strip():
            raise ValueError("note text is required")

    def run(self, ctx: workflow.WorkflowContext, order_id: str):
        yield ctx.wait_condition(lambda: self.closed, key="order-closed")
        return self.notes


async def add_gift_note(client: Client) -> int:
    receipt = await client.update_workflow(
        "order-1042",
        "add-note",
        args=["gift wrap"],
        wait_for="completed",
        request_id="order-1042-gift-note",
    )
    return receipt["result"]
```

`@workflow.update` 方法像信号方法一样修改工作流实例的状态，并返回结果。
除非传入 `wait_for="completed"`，否则 `update_workflow()` 只等待接受。参见
Python SDK 文档中的[信号、查询与更新](https://python.durable-workflow.com/guides/messages/)。

</TabItem>
<TabItem value="rust" label="Rust">

```rust
use durable_workflow::{json, wait_condition, Client, QueryContext, UpdateRejection, Value, Worker};

fn register(worker: &mut Worker) -> durable_workflow::Result<()> {
    worker.register_workflow("orders.collect", |ctx, _input| async move {
        let closed = ctx.clone();
        wait_condition!(ctx, "order-closed", move || Ok(!closed.signals("close")?.is_empty())).await?;
        // Workflow code reads each accepted update's arguments from history.
        let notes: Vec<Value> = ctx.updates("add-note")?.into_iter().map(|arguments| arguments[0].clone()).collect();
        Ok(json!(notes))
    });
    worker.declare_workflow_signal::<()>("orders.collect", "close")?;
    // Runs once for a newly accepted update and returns its result.
    worker.register_update("orders.collect", "add-note", |_ctx: QueryContext, args| async move {
        Ok(json!({"note": args[0]}))
    });
    // Runs before the Server accepts the update. A rejection refuses it.
    worker.register_update_validator("orders.collect", "add-note", |_ctx: QueryContext, args: Value| {
        if args[0].as_str().is_none_or(|text| text.trim().is_empty()) {
            return Err(UpdateRejection::new("note text is required").with_validation_error("text", "is required"));
        }
        Ok(())
    });
    Ok(())
}

async fn add_gift_note(client: &Client) -> durable_workflow::Result<()> {
    let result = client
        .update_workflow("order-1042", "add-note", ["gift wrap"], Some("order-1042-gift-note"))
        .await?;
    println!("{result}");
    Ok(())
}
```

更新处理器根据 `QueryContext` 计算结果，工作流代码通过 `ctx.updates()` 读取已接受的更新。
`update_workflow()` 等待完成；`update_workflow_receipt()` 返回带有 `update_id` 的回执。
参见 Rust 文档中的[工作流更新](https://rust.durable-workflow.com/durable_workflow/guide/messages/index.html)和
[更新验证器](https://rust.durable-workflow.com/durable_workflow/guide/messages/index.html#refuse-an-update-before-it-is-accepted)。

</TabItem>
<TabItem value="typescript" label="TypeScript">

```ts title="updates.ts"
import { Client } from '@durable-workflow/sdk/client';
import { defineSignal, defineUpdate, defineWorkflow } from '@durable-workflow/sdk/workflow';

export const addNote = defineUpdate<[text: string], number>('add-note');
export const closeOrder = defineSignal<[]>('close');

export const collectOrder = defineWorkflow(
  'orders.collect',
  async (ctx, orderId: string) => {
    const notes: string[] = [];
    ctx.setUpdateHandler(
      addNote,
      (text) => {
        notes.push(text.trim());
        return notes.length;
      },
      {
        // Runs before the Server accepts the update. Throwing refuses it.
        validator: (text) => {
          if (text.trim() === '') {
            throw new Error('note text is required');
          }
        },
      },
    );
    await ctx.waitForSignal(closeOrder);
    return notes;
  },
  { signals: [closeOrder], updates: [addNote], updateValidators: [addNote] },
);

const client = new Client({
  endpoint: process.env.DURABLE_WORKFLOW_SERVER_URL ?? 'http://localhost:8080',
  token: process.env.DURABLE_WORKFLOW_AUTH_TOKEN,
});
const noteCount = await client
  .handle<string[]>('order-1042')
  .update(addNote, ['gift wrap'], { requestId: 'order-1042-gift-note' });
```

处理器修改工作流的变量并返回结果。它可以是异步的，但不能 await 持久调用。
`handle.update()` 会等待完成，并且在你没有传入请求 ID 时发送一个随机的请求 ID。参见
TypeScript API 参考中的[`ctx.setUpdateHandler()`](https://typescript.durable-workflow.com/api/sdk/workflow/WorkflowContext/#setupdatehandler)。

</TabItem>
</Tabs>

## 在接受之前验证更新 {#validate-updates-before-acceptance}

如果没有验证器，违反业务规则的更新会被接受，然后其处理器失败。调用方无法区分错误的请求
和失败的操作。验证器会在 Server 记录请求之前拒绝它。

当运行的契约为该更新声明了验证器时，Server 不会直接接纳该更新。它会：

1. 检查声明的参数，并要求提供 `request_id`；
2. 在运行的任务队列上放置一个更新验证任务，调用方最多等待
   `DW_UPDATE_VALIDATION_TIMEOUT` 秒（默认 10 秒）；
3. 让一个声明支持验证的 Worker 重放运行，并只调用验证器；
4. 如果验证器批准，则接纳该更新，否则记录拒绝。

验证器读取的是根据已提交历史重建的状态。已接受但尚未应用的更新对它不可见。
它不能启动持久操作，它对工作流状态所做的修改会被丢弃。验证器不会记录在历史中，
也永远不会在重放期间运行，因此不会影响确定性。

当没有收到验证结果时，不会接纳任何内容：

| 问题 | 状态码和 `reason` |
| --- | --- |
| 没有能够验证该更新的存活 Worker。 | `409`，`update_validator_worker_unavailable`、`update_validation_capability_unsupported` 或 `update_validator_worker_incompatible` |
| 没有 Worker 及时领取该任务，或 Worker 没有及时应答。 | `504`，`update_validation_task_not_claimed` 或 `update_validation_execution_timeout` |
| 验证器因拒绝以外的原因失败。 | `409`，`update_validation_failed` |

请使用相同的请求 ID 重试这些情况。返回 `504` 之后，验证仍会继续，重试会得到它的应答，
即使应答来得较晚。被拒绝的更新会保留其请求 ID：以相同参数重试会返回
已记录的拒绝，而不会再次运行验证器。如需使用其他参数，请使用新的请求 ID。

可编写验证器的 SDK：<SdkSupport feature="update_validators" />。

| SDK | 验证器 |
| --- | --- |
| Go | `worker.RegisterUpdateValidator` |
| PHP | `#[UpdateValidator]` 或 `Worker::registerUpdateValidator()` |
| Python | 更新处理器上的 `.validator`（例如 `@add_note.validator`），或 `@workflow.update_validator` |
| Rust | `register_update_validator` |
| TypeScript | `setUpdateHandler()` 中的 `validator`，并在 `updateValidators` 中列出 |

## 响应不确定之后的恢复 {#recover-after-an-uncertain-response}

接受、处理器的结果和外部业务效果是相互独立的事实。调用方超时可能让一个已接受的更新
仍在运行，响应丢失则可能掩盖一个已经记录的结果。之后对新更新的拒绝并不能告诉你原来那个更新的结果。

为每个逻辑更新选择一个请求 ID，例如 `order-1042-gift-note`，并在发送之前把它
与工作流 ID、原始运行 ID 和更新名一起保存。响应丢失后，用相同的键再次发送同一个更新：

- Server 会返回原来的回执（包括其 `update_id`），并带有 `retained: true`，
  且不记录任何内容。在运行已关闭或已 continue-as-new 之后，重试仍会返回原来的更新；
  它不会在新运行中接纳新的更新。
- 相同的键搭配不同的更新名、参数或运行目标会以 `409` 和 `request_id_conflict` 被拒绝。
  不会记录任何内容。
- 键为 1 到 255 个 Unicode 字符，按精确值比较。不带键的更新始终是一个新更新。

如果你保存了 `update_id`，请用
`GET /api/workflows/{workflowId}/runs/{runId}/updates/{updateId}` 读取结果，
而不是再次发送。每个 SDK 都有相应的调用；参见
[信号和更新的命令键](../polyglot/server-api-reference.md#command-keys)。
只要运行的详细信息仍被保留，结果就可以读取。在
[历史保留](../retention.md)清除这些信息之后，该键会被遗忘，
同一个请求 ID 会接纳一个新的更新。缺少证据时结果是未知的；这并不意味着效果没有发生。

### 保护业务效果 {#protect-the-business-effect}

请求 ID 只让更新被接纳一次。它并不能让外部效果（例如一笔付款）只发生一次：

1. 在发送更新之前，保存一个应用操作键（例如 `tenant-1:charge:invoice-123`）及其意图。
   在恢复期间复用该键。
2. 在应用该效果的活动中，对该键使用唯一约束，并在同一个事务中保存效果的结果。
   对于意图相同的重复请求，返回已保存的结果；对于意图不同的请求，予以拒绝。
3. 对于外部提供方，请使用其幂等键，或者使用带对账的 outbox。
4. 在响应不确定之后，先核对你的操作记录、更新的结果和提供方的记录，再采取行动。

参见[执行保证](../constraints/execution-guarantees.md)。
现有的嵌入式 Laravel 应用可以按照
[从 Laravel 包迁移](/docs/laravel-adoption/)改用这些调用。
