---
sidebar_position: 12
title: 取消工作流
description: 让正在运行的工作流先清理再停止，立即关闭它，或只取消其中一部分，适用于 Go、PHP、Python、Rust 和 TypeScript。
tags:
  - cancellation
  - cleanup
  - cancellation-scopes
keywords:
  - 取消工作流
  - 终止工作流
  - 取消作用域
  - 清理
---

import Tabs from '@theme/Tabs';
import TabItem from '@theme/TabItem';

# 取消工作流 {#cancel-and-terminate}

| 你想要 | 使用 | 工作流的代码 |
| --- | --- | --- |
| 让它撤销已做的工作，然后停止 | [取消](#cancel) | 收到一个错误，可以执行清理 |
| 立即停止 | [终止](#terminate) | 不再运行 |
| 停止一部分，然后继续 | [取消作用域](#cancellation-scopes) | 在作用域之后继续 |

无论哪种情况，已经在运行的活动都会在下一次[心跳](./heartbeats.md)时得知。它在其他系统中已经做过的事不会撤销。

## 取消 {#cancel}

| | 取消工作流 |
| --- | --- |
| Go | `handle.Cancel(ctx, client.CancelOptions{Reason: "...", CleanupTimeout: 5 * time.Minute})` |
| PHP | `$client->workflowHandle($id)->cancel('...', 300)` |
| Python | `await client.get_workflow_handle(id).cancel(reason="...", cleanup_timeout_seconds=300)` |
| Rust | `handle.cancel(CancelOptions::new().reason("...").cleanup_timeout(Duration::from_secs(300))).await?` |
| TypeScript | `await client.handle(id).cancel('...', { cleanupTimeoutSeconds: 300 })` |
| CLI | `dw workflow:cancel <workflow-id> --reason=... --cleanup-timeout=300` |

Waterline 也有对应的按钮。原因和时间限制都是可选的。建议写明原因，它会显示在历史中。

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
            $context->activity('inventory.release', [$orderId]);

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

之后，无论清理返回什么，工作流都会以 `cancelled` 结束。在此之前它仍处于打开状态，因此 `cancel` 通常会在工作流结束之前返回。

### 清理可以做什么 {#cleanup-steps}

- **清理有时间限制**，默认 10 分钟，最长一小时。时间一到，Server 就会结束工作流中所有仍未完成的内容，并将工作流关闭为 `cancelled`，原因为 `cleanup_timed_out`。再次取消不会延长时间。清理启动的子工作流遵循其[父关闭策略](./child-workflows.md#parent-close-policy)，默认会继续运行。
- **可以使用所有步骤**：工作流平时能用的步骤都可以用，只有 continue-as-new 除外。它会将工作流以 `cancelled` 结束，并且不会启动新的运行。
- **如果清理失败**，工作流仍以 `cancelled` 结束，原因为 `cleanup_failed`。错误会出现在它的最后一个事件、Waterline 和 API 的响应中。例如，您可以由此看到退款被拒绝。

[Saga](./sagas.md) 会自动以这种方式运行补偿步骤。

### 没有清理的情况 {#nothing-to-clean-up}

- **没有 Worker 在运行。** 工作流会一直打开，直到时间限制用完。它在 Waterline 中的页面和 `dw workflow:cancel` 的回复都会说明截止时间。如果不想等待，请[终止](#terminate)它。
- **还没有 Worker 领取该工作流**，或者它是单独启动的活动。此时没有什么需要清理，它会立即关闭。
- **工作流的历史超过 10,000 个事件。** 它无法再执行任何步骤，因此会立即关闭，并且不会运行清理。参见[历史预算](./continue-as-new.md#history-budget)。

### 正在运行的活动会怎样 {#activity-policies}

每个活动的选项中都有一个取消策略：

- **`try_cancel`（默认）：** 活动收到停止请求。工作流立即开始清理。
- **`wait_cancellation_completed`：** 活动收到停止请求。工作流等到活动停止后再开始清理。[等待有上限](#wait-limit)，因此即使活动的 Worker 丢失，清理也会执行。
- **`abandon`：** 活动继续运行。如果它还在等待 Worker，也照样会启动。工作流立即开始清理。

工作流正在等待的子工作流也会被取消，除非它的策略是 `abandon`。参见[取消策略](./child-workflows.md#child-cancellation-policy)。

### 工作流等待活动多久 {#wait-limit}

使用 `wait_cancellation_completed` 时，以下情况中最先发生的一个会结束等待：

- 活动已停止。
- 它的心跳超时、start-to-close 超时或 schedule-to-close 超时已到。
- 它的 Worker 已丢失，并且它的[租约](./heartbeats.md)已到期。
- 清理时间已过去三分之一。默认的 10 分钟对应 200 秒。至少为 15 秒，但绝不超过清理时间的一半。

**因此，工作流进行清理时，活动可能仍在运行。** 如果两者不能重叠，请让活动发送[心跳](./heartbeats.md)，并为它设置心跳超时。这样，只有当它的 Worker 没有响应，或者这三分之一的时间已过时，等待才会提前结束。

## 终止 {#terminate}

终止会立即关闭工作流及其未完成的活动和定时器。工作流代码不再运行，`finally` 和补偿步骤也不例外。正在进行的清理也会随之结束。状态为 `terminated`。

| | 终止工作流 |
| --- | --- |
| Go | `handle.Terminate(ctx, client.TerminationOptions{Reason: "..."})` |
| PHP | `$client->workflowHandle($id)->terminate('...')` |
| Python | `await client.get_workflow_handle(id).terminate(reason="...")` |
| Rust | `client.terminate_workflow(id, WorkflowCommandOptions::new().reason("..."))` |
| TypeScript | `await client.handle(id).terminate('...')` |
| CLI | `dw workflow:terminate <workflow-id> --reason=...` |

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
- 已取消的作用域中的子工作流有 30 秒的清理时间，除非你[给它们更多时间](#scope-time-limit)。
- 取消一个作用域也会取消其内部的作用域，但受屏蔽的作用域除外。
- 更新处理器可以取消工作流正在其中等待的作用域。

### 作用域的清理时间 {#scope-time-limit}

已取消的作用域有 30 秒的清理时间。它从某个 Worker 接手取消时开始计算，因此此前有多长时间没有 Worker 在运行并不重要。它限制两件事：

- **作用域中子工作流的清理。** 超过这段时间后，Server 会关闭该子工作流。
- **对使用 `wait_cancellation_completed` 的活动的等待。** 超过这段时间后，即使活动还没有停止，工作流也会继续。

你自己的清理步骤可以用更长的时间。如果子工作流或活动需要更多时间，请在取消作用域时指定，最长一小时：

| | 取消作用域并给出五分钟 |
| --- | --- |
| Go | `scope.Cancel(ctx, workflow.ScopeCancelOptions{Reason: reason, CleanupTimeout: 5 * time.Minute})` |
| PHP | `$scope->cancel($reason, cleanupTimeoutSeconds: 300)` |
| Python | `yield scope.cancel(reason, cleanup_timeout_seconds=300)` |
| Rust | `scope.cancel_with_cleanup_timeout(Some(reason), Duration::from_secs(300))?` |
| TypeScript | `scope.cancel(reason, { cleanupTimeoutSeconds: 300 })` |

**如果工作流在 `CancellationScopeRequested` 之后停住不动，** 并且历史记录中没有同一作用域的 `CancellationScopeDelivered`，说明还没有 Worker 接手这次取消。

### 在作用域内取消整个工作流时 {#cleanup-around-scope}

这时，作用域之后的代码只会收到一次错误，它同时代表作用域和工作流。请在那里进行清理，然后再次抛出该错误：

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
		if _, cleanupErr := workflow.CallActivity(ctx, ReleaseStock, order); cleanupErr != nil {
			return "", cleanupErr
		}
		return "", err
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
            $context->activity('inventory.release', [$orderId]);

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
      await ctx.activity(releaseStock, orderId);
    }
    throw error;
  }
});
```

</TabItem>
</Tabs>

**如果工作流在作用域被取消后还要继续，** 请先检查整个工作流是否已被取消。之后的步骤不会再告诉您：

| | 整个工作流已被取消 |
| --- | --- |
| Go | `cancelled.RunCancelled` |
| PHP | `$context->isCancellationRequested()` |
| Python | `ctx.is_cancellation_requested` |
| Rust | `ctx.is_cancellation_requested()` |
| TypeScript | `ctx.signal.aborted` |

如果作用域内的代码捕获了错误而没有再次抛出，作用域之后的下一个步骤会收到取消。

### 在作用域内清理 {#shield}

已取消的作用域不会启动新的步骤。如果清理必须位于作用域内，请把它放进屏蔽中：

| | 屏蔽 |
| --- | --- |
| Go | `workflow.WithCancellationScope(ctx, workflow.CancellationScopeOptions{Shielded: true}, body)` |
| PHP | `$context->cancellationShield($body)` |
| Python | `with ctx.cancellation_shield():` |
| Rust | `let _shield = ctx.cancellation_shield()?;` |
| TypeScript | `await ctx.cancellationShield(body)` |

### 如果屏蔽已经打开 {#open-shield}

如果工作流在屏蔽内时被取消，例如正在失败之后撤销各个步骤，那么屏蔽内的步骤会先执行完。对于屏蔽内还没有任何 Worker 启动的步骤：

- **在 Go 中，** 它可以随时启动。
- **在 PHP、Python、Rust 和 TypeScript 中，** 它会等到工作流对取消作出响应为止。这大约需要两秒，或者要等到有空闲的 Worker 来处理。

在 PHP、Python、Rust 和 TypeScript 中：

- **屏蔽外层作用域的取消**同样会等待。但如果工作流已经离开某个作用域，该作用域自己的 `cancel()` 会到达它的步骤，在屏蔽内也是如此。
- **屏蔽结束之后，** 取消会在工作流等待的下一个步骤处到达。它会停止其涵盖的所有未完成步骤，包括在屏蔽内启动的步骤。

如果某个步骤必须在屏蔽内立即启动，或者必须在屏蔽之后继续运行，请把它放进受屏蔽的作用域：

| | 受屏蔽的作用域 |
| --- | --- |
| PHP | `$context->cancellationScope($body, shieldParent: true)` |
| Python | `yield from ctx.cancellation_scope(body, shield_parent=True)` |
| Rust | `ctx.cancellation_scope(true, body).await` |
| TypeScript | `ctx.cancellationScope(body, { shieldParent: true })` |

## 查看已取消的工作流 {#status-and-history}

`dw debug workflow <workflow-id>` 和 Waterline 会显示取消了什么、哪些活动确认了取消，以及清理的结果如何。请在历史中查找 `CooperativeCancellationRequested` 和 `CooperativeCancellationDelivered`。如果没有第二个事件，说明清理没有运行。

**取消可能来得太晚。** 如果工作流在收到取消之前就已完成或失败，则以它自己的结局为准：运行为 `completed` 并带有结果，或为 `failed`。这时 `dw workflow:describe <workflow-id>` 会说明取消是何时、因何请求的。
