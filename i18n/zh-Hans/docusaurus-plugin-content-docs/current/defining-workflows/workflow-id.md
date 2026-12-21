---
sidebar_position: 6
title: 工作流 ID
description: Durable Workflow Server 如何标识一个工作流实例及其每次运行、调用方提供的工作流 ID 需要遵守的规则，以及如何在工作流和活动代码中读取这些 ID。
tags:
  - authoring
  - workflow-start
keywords:
  - 工作流 ID
  - 运行 ID
  - 工作流实例 ID
---

import Tabs from '@theme/Tabs';
import TabItem from '@theme/TabItem';

# 工作流 ID {#workflow-id}

## 实例 ID 与运行 ID {#instance-ids-and-run-ids}

Server 用两个生命周期不同的 ID 来标识一个工作流：

- **工作流 ID**（也称实例 ID）是稳定的公开句柄。它由调用方在启动时提供，
  或由 Server 生成，并且在工作流的整个生命周期内（包括跨越 continue-as-new）都不会改变。
- **运行 ID** 标识该工作流的一次运行。Server 每次创建运行时都会分配一个新的运行 ID：
  首次启动时如此，工作流每次 continue-as-new 时也是如此。

把工作流 ID 当作调用方长期保存的句柄。把运行 ID 当作指向某一次运行的指针，
用于检查、调试和审计。

## 运行 ID 的生命周期 {#run-id-lifecycle}

随着时间推移，一个工作流 ID 可以跨越多次运行：

- 启动会创建第一次运行及其运行 ID。
- [Continue-as-new](/docs/features/continue-as-new) 会以状态 `completed`
  和关闭原因 `continued` 关闭当前运行，并在同一个工作流 ID 下以新的运行 ID 启动一次新运行。

请求会把工作流 ID 解析为其当前运行。发送到工作流 ID 的信号、查询、更新、
取消和终止都会到达最新的运行，因此调用方无需跨 continue-as-new 追踪运行 ID。
信号、更新、取消和终止还有一种面向特定运行的形式，即
`/api/workflows/{workflowId}/runs/{runId}/...`，当该运行不再是当前运行时，
Server 会拒绝这类请求。当某个命令绝不能到达之后的运行时，请使用这种形式，
或使用 SDK 中针对选定运行的方法。历史、历史导出和 describe 路由接受显式的运行 ID，
用于单独检查某一次运行。

历史事件、列表行或导出中的运行 ID 始终属于拥有该记录的那次运行。
不要指望较早运行的历史中的运行 ID 与工作流当前的运行 ID 一致。

## 用户自定义实例 ID {#user-defined-instance-ids}

工作流 ID 长度为 1 到 128 个字符，只能使用 ASCII 字母、数字、
`.`、`_`、`-` 和 `:`。它不能是 `.` 或 `..`，因此始终只占一个 URL 路径段。
对于任何其他 ID，Server 会在创建任何内容之前以 `422` 拒绝。

每个 SDK 客户端都把工作流 ID 作为必需的启动选项；参见
[启动工作流](./starting-workflows.md)。直接调用 HTTP 的调用方可以省略
`workflow_id`，此时 Server 会生成一个 ID，并在启动响应中返回。

### 选择由调用方提供的 ID {#choosing-a-caller-supplied-id}

选择一个能指代某一项业务操作的 ID。重试同一次启动时应复用该 ID；
不同的操作则使用新的 ID。加入工作流类型前缀，并在需要时加入不透明的租户引用，
以避免共享同一个 Server 的应用之间发生冲突。例如，
`order:tenant-7f2:01J9Z6K6Z2EPV5G0C3R8F4M9AN` 把这些前缀与一个抗冲突的标识符组合在一起。

工作流 ID 在整个 Server 范围内唯一，而不是按命名空间唯一：
如果某次启动使用的 ID 已在另一个命名空间中使用过，就会以
`workflow_id_reserved_in_namespace` 被拒绝。租户前缀是一种命名约定，
而不是授权边界；请另行配置[命名空间隔离](../polyglot/namespace-auth-workers.md)。

ID 不会覆盖[重复策略](./starting-workflows.md#duplicate-policy)。默认策略
`fail` 会拒绝第二次启动。`use-existing` 会返回打开的运行，既不启动新的运行，
也不替换其参数。在两种策略下，运行已关闭的 ID 都会保持预留状态，
启动另一种工作流类型也不会释放它。

### ID 是可见的元数据 {#ids-are-visible-metadata}

工作流 ID 会以明文出现在 Waterline、URL、CLI 输出、日志、历史导出和数据库中。
Avro 编码不会隐藏它们，[负载保护](../polyglot/payload-protection.md)
加密的是业务值，而不是 ID。请使用不透明的引用，而不是电子邮件地址、姓名、
访问令牌或其他个人数据或机密数据。难以猜测的 ID 不能替代授权。

## 在工作流和活动代码中读取 ID {#read-the-ids}

工作流代码读取的是它正在执行的那次运行的 ID；这些 ID 在重放期间保持不变。
活动代码读取的是调度它的那次运行的 ID。

<Tabs groupId="sdk-language">
<TabItem value="go" label="Go" default>

```go
package orders

import (
	"context"

	dw "go.durable-workflow.com/sdk"
	"go.durable-workflow.com/sdk/worker"
	"go.durable-workflow.com/sdk/workflow"
)

type Order struct {
	ID string
}

type Receipt struct {
	OrderID    string
	WorkflowID string
	RunID      string
}

var RecordReceipt = dw.Activity[Receipt, string]("orders.record-receipt")

func receiptWorkflow(ctx workflow.Context, input Order) (string, error) {
	return workflow.CallActivity(ctx, RecordReceipt, Receipt{
		OrderID:    input.ID,
		WorkflowID: ctx.WorkflowID(),
		RunID:      ctx.RunID(),
	})
}

func recordReceipt(ctx context.Context, input Receipt) (string, error) {
	info, ok := worker.ActivityInfoFromContext(ctx)
	if !ok {
		return "", nil
	}
	// info.WorkflowID and info.RunID name the run that scheduled this activity.
	return info.RunID + ":" + input.OrderID, nil
}
```

工作流代码读取 `ctx.WorkflowID()` 和 `ctx.RunID()`，查询和更新处理器
读取 `workflow.ReadOnlyContext` 上的同名方法。活动从
`worker.ActivityInfoFromContext` 读取 `WorkflowID` 和 `RunID`；
当 Server 省略工作流 ID 时，`WorkflowID` 为空。参见 Go SDK 指南中的
[工作流](../polyglot/go.md#workflows)。

</TabItem>
<TabItem value="php" label="PHP">

```php
<?php

use DurableWorkflow\Attribute\Activity;
use DurableWorkflow\Attribute\Workflow;
use DurableWorkflow\Worker\ActivityContext;
use DurableWorkflow\Worker\WorkflowContext;

final class ReceiptWorkflow
{
    #[Workflow('orders.receipt')]
    public function run(WorkflowContext $context, string $orderId): string
    {
        return $context->activity('orders.record-receipt', [
            $orderId,
            $context->workflowId,
            $context->runId,
        ]);
    }
}

final class ReceiptActivities
{
    #[Activity('orders.record-receipt')]
    public function record(ActivityContext $context, string $orderId, string $workflowId, string $runId): string
    {
        // $context->workflowId and $context->runId name the run that scheduled this activity.
        return "{$context->runId}:{$orderId}";
    }
}
```

</TabItem>
<TabItem value="python" label="Python">

```python
from durable_workflow import activity, workflow


@workflow.defn(name="orders.receipt")
class ReceiptWorkflow:
    def run(self, ctx, order_id):
        identity = {"workflow_id": ctx.workflow_id, "run_id": ctx.run_id}
        return (yield ctx.schedule_activity("orders.record-receipt", [order_id, identity]))


@activity.defn(name="orders.record-receipt")
async def record_receipt(order_id: str, identity: dict) -> str:
    info = activity.context().info
    return f"{info.run_id}:{order_id}"
```

参见[当前工作流标识](../polyglot/python.md#workflow-identity)。

</TabItem>
<TabItem value="rust" label="Rust">

```rust
use durable_workflow::{json, Worker};

pub fn register(worker: &mut Worker) {
    worker.register_workflow("orders.receipt", |ctx, input| async move {
        let identity = ctx.workflow_identity()?;
        let order_id = input.get(0).cloned().unwrap_or_default();
        ctx.activity(
            "orders.record-receipt",
            json!([order_id, identity.workflow_id, identity.run_id]),
        )
        .await
    });

    worker.register_activity("orders.record-receipt", |ctx, arguments| async move {
        let order_id = arguments.get(0).and_then(|value| value.as_str()).unwrap_or_default();
        Ok(json!(format!("{}:{order_id}", ctx.run_id().unwrap_or_default())))
    });
}
```

`workflow_identity()` 返回可选的 `workflow_id` 和 `run_id` 字段。
在活动中，如果较旧的 Server 省略了它们，`ctx.workflow_id()` 和 `ctx.run_id()` 会返回 `None`。

</TabItem>
<TabItem value="typescript" label="TypeScript">

工作流代码读取 `ctx.workflowId` 和 `ctx.runId`；参见
[工作流标识和日志](../polyglot/typescript.md#identity-and-logging)。活动可以从 `ctx.info` 读取两者。

```ts title="receipt.ts"
import { implementActivity } from '@durable-workflow/sdk/worker';
import { defineActivity } from '@durable-workflow/sdk/workflow';

export const recordReceipt = defineActivity<[orderId: string], string>('orders.record-receipt');

export const recordReceiptActivity = implementActivity(recordReceipt, (ctx, orderId) => {
  return `${ctx.info.workflowId ?? 'unknown'}/${ctx.info.runId ?? 'unknown'}:${orderId}`;
});
```

</TabItem>
</Tabs>

在客户端，启动会返回一个同时持有两个 ID 的句柄，每个 SDK 也都可以为已有的工作流 ID
构建句柄；参见[工作流状态](./workflow-status.md#read-a-runs-status)。
