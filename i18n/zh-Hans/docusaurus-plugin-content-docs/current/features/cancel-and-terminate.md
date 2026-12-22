---
sidebar_position: 16
title: 取消与终止
description: 依据 Durable Workflow Server 的规则，借助 Go、PHP、Python、Rust 和 TypeScript SDK 的客户端与工作流代码，把工作流运行关闭为已取消或已终止，或先请求协作式清理。
tags:
  - cancellation
  - termination
  - workflows
keywords:
  - 取消工作流
  - 终止工作流
  - 协作式取消
---

import Tabs from '@theme/Tabs';
import TabItem from '@theme/TabItem';

# 取消与终止 {#cancel-and-terminate}

Server 提供三种停止运行中工作流的方式：

- **取消**会立即以状态 `cancelled` 关闭运行。
- **终止**会立即以状态 `terminated` 关闭运行。
- **请求取消**会让运行保持打开，让工作流代码在清理截止时间内先执行清理，
  然后运行才以 `cancelled` 关闭。

取消和终止从不恢复执行工作流代码：不会运行任何 catch 块、`finally`
块或补偿。如果工作流必须先撤销已做的工作，请使用取消请求。

## Server 记录什么 {#what-the-server-records}

取消和终止是位于 `POST /api/workflows/{workflowId}/cancel` 和 `.../terminate`
上的持久命令，作用于工作流的当前运行。可选的 `reason` 最多 1,000 个字符，
会与命令和历史事件一起保存。Server 接受命令后，会在一个事务中关闭运行：

1. 记录该命令，以及一个带有原因的 `CancelRequested` 或 `TerminateRequested`
   事件。
2. 取消该运行未完成的工作流任务、未完成的活动（记录 `ActivityCancelled`）
   和待触发的定时器（记录 `TimerCancelled`）。
3. 记录一个类别为 `cancelled` 或 `terminated` 的失败，把运行的状态和关闭原因
   设为 `cancelled` 或 `terminated`，并追加一个带有失败 ID 和原因的终止事件
   `WorkflowCancelled` 或 `WorkflowTerminated`。
4. 关闭待处理的更新，对每个未关闭的子工作流应用其父关闭策略，并以
   `ChildRunCancelled` 或 `ChildRunTerminated` 通知该运行的父工作流。

取消一个活动的执行并不会撤销该活动已经在其他系统中做过的事情。
该活动的 Worker 会在下一次心跳时得知取消。

### Server 何时拒绝 {#when-the-server-refuses}

| 情形 | 响应 |
| --- | --- |
| 命名空间中没有该 ID 的工作流 | `404`，原因为 `instance_not_found` |
| 当前运行已经关闭 | `409`，带有 `outcome: rejected_not_active` 和 `rejection_reason: run_not_active`；该拒绝仍会作为命令被记录 |
| 指定运行的命令所指的运行已不再是当前运行 | `409`，原因为 `historical_run_command_rejected` |
| 原因超过 1,000 个字符 | `422`，原因为 `invalid_cancellation_reason` |

### 指定某一个运行 {#run-targeted-commands}

`POST /api/workflows/{workflowId}/runs/{runId}/cancel` 和 `.../terminate`
只在 `runId` 仍是当前运行时才生效。如果在你读取运行 ID 之后，该运行可能已经
continue-as-new，请使用它们，这样命令就绝不会意外作用到更新的运行上。

## 取消或终止运行 {#cancel-or-terminate}

每个示例都会带着原因关闭 `order-42` 的当前运行。

<Tabs groupId="sdk-language">
<TabItem value="go" label="Go" default>

```go
package orders

import (
	"context"

	"go.durable-workflow.com/sdk/client"
)

func stopOrder(ctx context.Context, c *client.Client) error {
	handle, err := client.SelectWorkflow[any](ctx, c, "order-42")
	if err != nil {
		return err
	}
	_, err = handle.Cancel(ctx, client.CancelOptions{Reason: "Customer withdrew the order"})
	// or: _, err = handle.Terminate(ctx, client.TerminationOptions{Reason: "Duplicate order"})
	return err
}
```

Go 句柄选定一个运行，因此 `Cancel` 和 `Terminate` 都是指定运行的命令：
`client.SelectWorkflow` 解析当前运行，`client.SelectRun` 绑定一个已知的运行 ID。
每个命令都返回一个回执，其中包含该命令的 `CommandID`。

</TabItem>
<TabItem value="php" label="PHP">

```php
<?php

use DurableWorkflow\Client;

function stopOrder(Client $client): void
{
    $handle = $client->workflowHandle('order-42');

    $handle->cancel('Customer withdrew the order');
    // or: $handle->terminate('Duplicate order');
}
```

把运行 ID 作为 `workflowHandle()` 的第二个参数传入，并调用
`cancelSelectedRun()` 或 `terminateSelectedRun()`，即可指定该运行。

</TabItem>
<TabItem value="python" label="Python">

```python
from durable_workflow import Client


async def stop_order(client: Client) -> None:
    handle = client.get_workflow_handle("order-42")
    await handle.cancel(reason="Customer withdrew the order")
    # or: await handle.terminate(reason="Duplicate order")
```

</TabItem>
<TabItem value="rust" label="Rust">

```rust
use durable_workflow::{Client, Result, WorkflowCommandOptions};

pub async fn stop_order(client: &Client) -> Result<()> {
    client
        .cancel_workflow(
            "order-42",
            WorkflowCommandOptions::new().reason("Customer withdrew the order"),
        )
        .await?;
    // or: client.terminate_workflow("order-42", WorkflowCommandOptions::new().reason("Duplicate order"))
    Ok(())
}
```

`cancel_workflow_run` 和 `terminate_workflow_run` 指定某一个运行。

</TabItem>
<TabItem value="typescript" label="TypeScript">

```ts title="stop-order.ts"
import { Client } from '@durable-workflow/sdk/client';

export async function stopOrder(client: Client): Promise<void> {
  const handle = client.handle('order-42');
  await handle.cancel('Customer withdrew the order');
  // or: await handle.terminate('Duplicate order');
}
```

把运行 ID 作为 `client.handle()` 的第二个参数传入，即可指定该运行。

</TabItem>
</Tabs>

CLI 也有相同的命令：`dw workflow:cancel` 和 `dw workflow:terminate`。

## 请求取消并执行清理 {#request-cancellation}

`POST /api/workflows/{workflowId}/runs/{runId}/request-cancellation` 请求
运行执行清理并停止。请求体接受一个 `reason`，以及一个取值为 1 到 3,600、
默认 600 的 `cleanup_timeout_seconds`。第一次请求返回 `202`；重复请求返回
`200`，带有原来的请求 ID 和截止时间，并且不会延长截止时间。

运行保持打开。Server 会在工作流代码的下一次持久等待时把请求交给它，
在运行关闭之前只接受清理命令：活动、定时器、本地活动、副作用，以及完成
或失败工作流。无论工作流代码随后是返回、重新抛出还是失败，运行都会以
`cancelled` 关闭。如果清理截止时间先到，Server 会自行把它关闭为
`cancelled`。之后的取消或终止仍会立即关闭它。

运行该工作流的 Worker 必须支持协作式取消：Go、PHP、Python、Rust 和
TypeScript SDK 都支持，其中 PHP、Python 和 Rust 的 Worker 需要显式启用。
能力、子工作流和活动策略以及取消作用域，参见[协作式取消](../polyglot/cancellation.md)。

| SDK | 从客户端发起请求 |
| --- | --- |
| Go | `handle.RequestCancellation(ctx, client.CancellationOptions{Reason: "...", CleanupTimeout: 5 * time.Minute})` |
| PHP | `$client->workflowHandle($id)->requestCancellation('...', 300)` |
| Python | `await client.get_workflow_handle(id).request_cancellation(reason="...", cleanup_timeout_seconds=300)` |
| Rust | `client.request_workflow_cancellation(id, CooperativeCancellationOptions::new().reason("...").cleanup_timeout_seconds(300))` |
| TypeScript | `await client.handle(id).requestCancellation('...', { cleanupTimeoutSeconds: 300 })` |

## 取消请求后的受保护清理 {#protected-cleanup}

工作流代码会在它正在等待的持久调用处以错误的形式收到该请求。捕获它，
执行清理，然后重新抛出它。每个示例都会在发货被取消时释放已预留的库存。

并非所有步骤都能在清理中使用。并行组、新的子工作流以及其他一些步骤会被拒绝，其余的清理也会丢失。
请参阅[清理可以使用的步骤](../polyglot/cancellation.md#cleanup-steps)。

当工作流正在取消作用域中等待时，如果运行被取消，作用域之后的普通清理调用永远不会开始。请参阅[使用作用域时的清理](../polyglot/cancellation.md#cleanup-around-scope)。

<Tabs groupId="sdk-language">
<TabItem value="go" label="Go" default>

```go
package shipping

import (
	"errors"

	dw "go.durable-workflow.com/sdk"
	"go.durable-workflow.com/sdk/workflow"
)

type Order struct {
	ID string
}

var (
	ShipOrder    = dw.Activity[Order, string]("orders.ship")
	ReleaseStock = dw.Activity[Order, string]("inventory.release")
)

func shipOrder(ctx workflow.Context, order Order) (string, error) {
	result, err := workflow.CallActivity(ctx, ShipOrder, order)
	var cancelled *workflow.CancellationError
	if errors.As(err, &cancelled) {
		if _, cleanupErr := workflow.CallActivity(ctx, ReleaseStock, order); cleanupErr != nil {
			return "", cleanupErr
		}
		return "", err
	}
	return result, err
}
```

`*workflow.CancellationError` 携带请求 ID、原因和清理截止时间。
在它之后的持久调用会正常运行，直到截止时间。

</TabItem>
<TabItem value="php" label="PHP">

```php
<?php

use DurableWorkflow\Attribute\Workflow;
use DurableWorkflow\Exception\WorkflowCancelled;
use DurableWorkflow\Worker\WorkflowContext;

final class ShipOrderWorkflow
{
    #[Workflow('orders.ship-order')]
    public function run(WorkflowContext $context, string $orderId): string
    {
        try {
            return $context->activity('orders.ship', [$orderId]);
        } catch (WorkflowCancelled $request) {
            $context->cancellationShield(
                static fn () => $context->activity('inventory.release', [$orderId]),
            );

            throw $request;
        }
    }
}
```

在 `cancellationShield()` 内部，持久调用会正常运行，而不会再次收到该请求。
Worker 必须启用协作式取消。

</TabItem>
<TabItem value="python" label="Python">

```python
from durable_workflow import workflow
from durable_workflow.errors import WorkflowCancelled


@workflow.defn(name="orders.ship-order")
class ShipOrder:
    def run(self, ctx, order_id):
        try:
            return (yield ctx.schedule_activity("orders.ship", [order_id]))
        except WorkflowCancelled:
            with ctx.cancellation_shield():
                yield ctx.schedule_activity("inventory.release", [order_id])
            raise
```

`WorkflowCancelled` 派生自 `BaseException`，因此 `except Exception`
不会意外捕获它。

</TabItem>
<TabItem value="rust" label="Rust">

```rust
use durable_workflow::{json, Error, Worker};

pub fn register(worker: &mut Worker) {
    worker.register_workflow("orders.ship-order", |ctx, input| async move {
        let order_id = input.get(0).cloned().unwrap_or_default();
        match ctx.activity("orders.ship", json!([order_id.clone()])).await {
            Err(Error::WorkflowCancellationRequested(request)) => {
                let _shield = ctx.cancellation_shield()?;
                ctx.activity("inventory.release", json!([order_id])).await?;
                Err(Error::WorkflowCancellationRequested(request))
            }
            other => other,
        }
    });
}
```

在执行清理调用期间，请保持屏蔽守卫存活。Worker 必须以
`.cooperative_cancellation(true)` 构建。

</TabItem>
<TabItem value="typescript" label="TypeScript">

```ts title="ship-order.ts"
import { CancelledError, defineActivity, defineWorkflow } from '@durable-workflow/sdk/workflow';

const ship = defineActivity<[orderId: string], string>('orders.ship');
const releaseStock = defineActivity<[orderId: string], string>('inventory.release');

export const shipOrder = defineWorkflow('orders.ship-order', async (ctx, orderId: string) => {
  try {
    return await ctx.activity(ship, orderId);
  } catch (error) {
    if (error instanceof CancelledError) {
      await ctx.activity(releaseStock, orderId);
    }
    throw error;
  }
});
```

运行取消会以一个 `scopeId` 为 `'root'` 的 `CancelledError` 的形式到达，
同时 `ctx.signal` 也会中止。

</TabItem>
</Tabs>

清理截止时间在屏蔽范围内依然有效，终止和工作流超时也仍会关闭运行。
补偿参见 [Sagas](./sagas.md)，由截止时间触发的清理参见
[超时](./timeouts.md#timeout-cleanup)。

## 状态与历史 {#status-and-history}

在列表筛选中，两种结果都计为失败；原始状态和关闭原因可以区分它们：

| | 取消 | 终止 |
| --- | --- | --- |
| 运行状态和关闭原因 | `cancelled` | `terminated` |
| 状态分类 | `failed` | `failed` |
| 失败类别 | `cancelled` | `terminated` |
| 先运行工作流代码 | 否 | 否 |
| 未完成的活动和定时器 | 被取消 | 被取消 |
| 历史 | `CancelRequested`，然后是 `WorkflowCancelled` | `TerminateRequested`，然后是 `WorkflowTerminated` |
| 父工作流看到 | `ChildRunCancelled` | `ChildRunTerminated` |

已取消运行的历史如下所示：

```text
WorkflowStarted
... workflow progress ...
CancelRequested       reason, when supplied
ActivityCancelled     one per open activity
TimerCancelled        one per pending timer
WorkflowCancelled     failure_id, failure_category, closed_reason, reason
```

Waterline 在运行详情页提供取消和终止操作，并显示每条命令及其原因和结果。
读取已取消或已终止运行的结果时，会抛出 SDK 的已取消或已终止错误；
这不会重新打开该运行。

如果你使用嵌入式 Laravel 库运行工作流，请参见
[将 Laravel 应用迁移到服务模式](/docs/laravel-adoption/)。
