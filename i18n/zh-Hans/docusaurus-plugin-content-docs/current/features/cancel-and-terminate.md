---
sidebar_position: 12
title: 取消工作流
description: 在 Go、PHP、Python、Rust 和 TypeScript 中立即停止正在运行的工作流，或让它先完成清理，也可以只取消其中一部分。
tags:
  - cancellation
  - cleanup
  - cancellation-scopes
keywords:
  - 取消工作流
  - 终止工作流
  - 请求取消
  - 取消作用域
  - 清理
---

import Tabs from '@theme/Tabs';
import TabItem from '@theme/TabItem';

# 取消工作流 {#cancel-and-terminate}

| 你想要 | 使用 | 工作流的代码 |
| --- | --- | --- |
| 让它撤销已做的工作，然后停止 | [请求取消](#request-cancellation) | 收到一个错误，可以执行清理 |
| 立即停止 | [取消或终止](#cancel-or-terminate) | 不再运行 |
| 停止一部分，然后继续 | [取消作用域](#cancellation-scopes) | 在作用域之后继续 |

无论哪种情况，已经在运行的活动都会在下一次[心跳](./heartbeats.md)时得知。它在其他系统中已经做过的事不会撤销。

## 请求取消 {#request-cancellation}

| SDK | 从客户端发出请求 |
| --- | --- |
| Go | `handle.RequestCancellation(ctx, client.CancellationOptions{Reason: "...", CleanupTimeout: 5 * time.Minute})` |
| PHP | `$client->workflowHandle($id)->requestCancellation('...', 300)` |
| Python | `await client.get_workflow_handle(id).request_cancellation(reason="...", cleanup_timeout_seconds=300)` |
| Rust | `client.request_workflow_cancellation(id, CooperativeCancellationOptions::new().reason("...").cleanup_timeout_seconds(300))` |
| TypeScript | `await client.handle(id).requestCancellation('...', { cleanupTimeoutSeconds: 300 })` |

工作流会在它正在等待的步骤上，以错误的形式收到该请求。请捕获它，执行清理，然后再次抛出。每个示例都会在配送被取消时释放预留的库存：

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

</TabItem>
<TabItem value="rust" label="Rust">

```rust
use durable_workflow::{json, Error, Worker};

pub fn register(worker: &mut Worker) {
    worker.register_workflow("orders.ship-order", |ctx, input| async move {
        let order_id = input.get(0).cloned().unwrap_or_default();
        match ctx.activity("orders.ship", json!([order_id.clone()])).await {
            Err(Error::CooperativeCancellationRequested(request)) => {
                let _shield = ctx.cancellation_shield()?;
                ctx.activity("inventory.release", json!([order_id])).await?;
                Err(Error::CooperativeCancellationRequested(request))
            }
            other => other,
        }
    });
}
```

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

</TabItem>
</Tabs>

之后，无论清理返回什么，工作流都以 `cancelled` 结束。

**在 Worker 上启用此功能。** Go 和 TypeScript 的 Worker 始终支持。其他 Worker 需要一项设置：

| SDK | 设置 |
| --- | --- |
| PHP | 在 Worker 上设置 `enableCooperativeCancellation: true`。请至少运行两个 Worker 进程，因为一个进程同一时间只能运行一个任务。 |
| Python | 在 Worker 上设置 `capabilities=["cooperative_cancellation"]` |
| Rust | 在 Worker 上设置 `.cooperative_cancellation(true)` |

### 清理可以做什么 {#cleanup-steps}

- **清理有时间限制**，默认 10 分钟，最长一小时。时间一到，Server 就会结束工作流。再次请求取消不会延长时间。
- **可以使用**活动、本地活动、定时器、副作用、Memo、搜索属性、版本标记，以及发给其他工作流的信号。
- **不能使用**新的子工作流、并行组或竞速、等待信号或条件，以及新的作用域。Server 会拒绝这样的步骤，剩余的清理也会丢失。如果清理需要用到其中某一项，请把相关工作放进一个作用域，改为取消该作用域。

[Saga](./sagas.md) 会自动以这种方式运行补偿步骤。

### 正在运行的活动会怎样 {#activity-policies}

每个活动的选项中都有一个取消策略：

| 策略 | 活动 | 工作流 |
| --- | --- | --- |
| `try_cancel`（默认） | 收到停止请求 | 立即开始清理 |
| `wait_cancellation_completed` | 收到停止请求 | 等到活动停止后再开始清理 |
| `abandon` | 继续运行 | 立即开始清理 |

只有当运行该活动的每个 Worker 都启用了协作式取消时，才能使用 `wait_cancellation_completed`。否则没有谁会确认停止，清理也会丢失。子工作流有[自己的策略](./child-workflows.md#child-cancellation-policy)。

:::caution 包含等待的竞速

如果工作流正在等待一个组或一场竞速，而其中包含条件、信号或子工作流，它就收不到该请求。时间限制一到，Server 会直接结束工作流，不执行清理。

要在期限内等待某个条件，请为条件设置[时间限制](./condition-waits.md#wait-with-a-time-limit)，而不是让它与定时器竞速。这样请求就能送达。

不要等待一组条件，而是等待一个检查所有条件的条件。其他竞速需要用作用域包起来，并把清理放在屏蔽中，如[下面的示例](#cleanup-around-scope)所示。这在 PHP 和 Python 中可行；在 TypeScript 中，不含子工作流时可行；在 Rust 中，包含条件的竞速只有在工作流收到信号之前才可行。Go 不支持在作用域中竞速。

:::

## 立即取消或终止 {#cancel-or-terminate}

两者都会立即结束工作流及其未完成的活动和定时器。工作流代码不再运行，`finally` 和补偿步骤也不例外。唯一的区别是状态：`cancelled` 或 `terminated`。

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

</TabItem>
</Tabs>

CLI 提供 `dw workflow:cancel` 和 `dw workflow:terminate`，Waterline 为两者都提供了按钮。请写明原因，它会显示在历史中。

已经结束的工作流会返回 `run_not_active`。它的子工作流会怎样，取决于各自的[父关闭策略](./child-workflows.md#parent-close-policy)。

## 只取消一部分 {#cancellation-scopes}

作用域把一组步骤放在一起，你可以整体取消它们，而工作流继续运行。这样就能表达“停止配送，但完成订单”。

| | 打开作用域 | 取消作用域 |
| --- | --- | --- |
| Go | `workflow.WithCancellationScope(ctx, opts, body)` | `scope.Cancel(ctx, workflow.ScopeCancelOptions{Reason: reason})` |
| PHP | `$context->cancellationScope($body)` | `$scope->cancel($reason)` |
| Python | `yield from ctx.cancellation_scope(body)` | `yield scope.cancel(reason)` |
| Rust | `ctx.cancellation_scope(false, body)` | `scope.cancel(Some(reason))?` |
| TypeScript | `ctx.cancellationScope(body)` | `scope.cancel(reason)` |

- 工作流在作用域内等待的步骤会以错误的形式收到取消。请在作用域之外捕获它，然后继续。
- 不要在已取消的作用域内启动新步骤。请在作用域之后执行清理。
- 已取消的作用域必须在 30 秒内结束。如果你的 Worker 可能离线更久，请给 `cancel` 传入更长的清理时间限制。超过这个限制，工作流就会卡住。
- 取消一个作用域也会取消其内部的作用域，但受屏蔽的作用域除外。
- 更新处理器可以取消工作流正在其中等待的作用域。

**使用作用域之前**，请按上文所述，在该任务队列的每个 Worker 上启用协作式取消。无法运行作用域的 Worker 会让任务失败，工作流则会等待能够运行它的 Worker。

### 在作用域内取消整个工作流时 {#cleanup-around-scope}

这时会出现两个错误：一个在作用域内的步骤上，另一个在作用域之后的下一个步骤上。如果不加防备，第二个错误会在清理开始之前就将其打断。屏蔽可以把它挡住：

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
	var shipment string
	err := workflow.WithCancellationScope(ctx, workflow.CancellationScopeOptions{}, func(ctx workflow.Context, _ *workflow.CancellationScope) error {
		var err error
		shipment, err = workflow.CallActivity(ctx, ShipOrder, order)
		return err
	})
	var cancelled *workflow.CancellationError
	if errors.As(err, &cancelled) {
		_, cleanupErr := workflow.CallActivity(ctx, ReleaseStock, order)
		var second *workflow.CancellationError
		if errors.As(cleanupErr, &second) && second.ScopeID == "" {
			// The run's own cancellation arrived before the call started. Make it again.
			_, cleanupErr = workflow.CallActivity(ctx, ReleaseStock, order)
		}
		return "", errors.Join(err, cleanupErr)
	}
	return shipment, err
}
```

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
            return $context->cancellationScope(
                static fn (): string => $context->activity('orders.ship', [$orderId]),
            );
        } catch (WorkflowCancelled $request) {
            $context->cancellationShield(
                static fn () => $context->activity('inventory.release', [$orderId]),
            );

            throw $request;
        }
    }
}
```

</TabItem>
<TabItem value="python" label="Python">

```python
from durable_workflow import workflow
from durable_workflow.errors import WorkflowCancelled


@workflow.defn(name="orders.ship-order")
class ShipOrder:
    def run(self, ctx, order_id):
        def ship():
            return (yield ctx.schedule_activity("orders.ship", [order_id]))

        try:
            return (yield from ctx.cancellation_scope(ship))
        except WorkflowCancelled:
            with ctx.cancellation_shield():
                yield ctx.schedule_activity("inventory.release", [order_id])
            raise
```

</TabItem>
<TabItem value="rust" label="Rust">

```rust
use durable_workflow::{json, Error, Worker};

pub fn register(worker: &mut Worker) {
    worker.register_workflow("orders.ship-order", |ctx, input| async move {
        let order_id = input.get(0).cloned().unwrap_or_default();
        let shipped = ctx
            .cancellation_scope(false, |scope| {
                let order_id = order_id.clone();
                async move { scope.activity("orders.ship", json!([order_id])).await }
            })
            .await;
        match shipped {
            Err(error @ Error::CancellationScopeRequested(_)) => {
                let _shield = ctx.cancellation_shield()?;
                ctx.activity("inventory.release", json!([order_id])).await?;
                Err(error)
            }
            other => other,
        }
    });
}
```

</TabItem>
<TabItem value="typescript" label="TypeScript">

```ts title="ship-order-scope.ts"
import { CancelledError, defineActivity, defineWorkflow } from '@durable-workflow/sdk/workflow';

const ship = defineActivity<[orderId: string], string>('orders.ship');
const releaseStock = defineActivity<[orderId: string], string>('inventory.release');

export const shipOrder = defineWorkflow('orders.ship-order', async (ctx, orderId: string) => {
  try {
    return await ctx.cancellationScope((scope) => scope.activity(ship, orderId));
  } catch (error) {
    if (error instanceof CancelledError) {
      await ctx.cancellationShield(() => ctx.activity(releaseStock, orderId));
    }
    throw error;
  }
});
```

</TabItem>
</Tabs>

Go 没有用于此目的的屏蔽。示例中，如果第一次清理调用被打断，就再调用一次。

## 查看已取消的工作流 {#status-and-history}

`dw debug workflow <workflow-id>` 和 Waterline 会显示取消了什么、哪些活动确认了取消，以及清理的结果如何。请在历史中查找 `CooperativeCancellationRequested` 和 `CooperativeCancellationDelivered`。如果没有第二个事件，说明清理没有运行。
