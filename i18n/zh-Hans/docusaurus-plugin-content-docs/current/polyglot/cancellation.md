---
title: 协作式取消
description: 请求在限定时间内清理工作流、其子工作流及活动。
---

import Tabs from '@theme/Tabs';
import TabItem from '@theme/TabItem';

# 协作式取消 {#cooperative-cancellation}

协作式取消要求 Worker 显式启用协作。使用前，请检查运行时发现结果以及 SDK 的能力支持。

## 请求清理 {#request-cleanup}

使用 PHP SDK 的 `requestCancellation()`、Python 或 Rust 的 `request_cancellation()`，或 Server 的 `request-cancellation` 路由。工作流代码处理请求并执行清理时，运行保持活动状态。清理成功后，运行以 `Cancelled` 结束。

```http
POST /api/workflows/{workflowId}/runs/{runId}/request-cancellation
X-Durable-Workflow-Control-Plane-Version: 2
Authorization: Bearer <operator-token>
X-Namespace: <namespace>
Content-Type: application/json

{"reason":"Order withdrawn","cleanup_timeout_seconds":300}
```

选定的运行必须仍是当前运行。首次接受请求时返回 HTTP 202。重复请求返回 HTTP 200，并包含原始请求标识和截止时间。修改重复请求的超时不会延长清理时间预算。

不可变的取消上下文提供请求 ID 和根请求 ID、原因、请求者、来源、原始请求时间、截止时间以及有序的沿袭链。工作流代码在已记录的交付边界接收它。此前已完成的调用正常重放。确定性的 `deadline()` 和 `remaining()` 辅助方法使清理在重启后能够作出相同决定。

现有的 `cancel()` 会立即关闭运行，不会恢复工作流清理。`terminate()` 也会立即关闭运行，结果为 `Terminated`。

## 给清理留出足够的时间 {#cleanup-time}

时间从发出请求时开始计算。Server 的默认值是 600 秒。如果自行设置，请像上面的示例那样，设置得明显大于 60 秒。在某些 SDK 版本中，时间更短可能会丢失整个清理：

| SDK 版本 | 60 秒或更短 | 超过 60 秒 |
| --- | --- | --- |
| Go v1.21.2 | 清理可能丢失 | 清理可能推迟约 60 秒才开始 |
| PHP 3.63.3 | 清理可能丢失 | 未测量 |
| Python 2.56.4 | 清理可能丢失 | 清理同样可能丢失 |
| TypeScript 0.4.5 至 0.4.7 | 清理可能丢失 | 清理可能推迟约 60 秒才开始 |
| TypeScript 0.1.1、0.2.0 和 0.4.4 | 清理可能丢失 | 清理同样可能丢失 |

以上结果均在 Server 3.74.0 上测得。Go v1.21.3、PHP 3.64.0、Python 2.56.5、Rust 6.9.2 和 TypeScript 0.4.8 会在几秒内完成清理。其他版本未经测量。

当请求在工作流任务运行期间到达，而该任务随后以等待信号、条件、子工作流、组或选择结束时，就会发生这种情况。以等待活动或定时器结束的任务不受影响。Server 会拒绝该任务，以便先交付取消。这些版本没有正确交还被拒绝的任务。在清理只是推迟开始的版本中，运行会在 60 秒后租约结束时得到下一个任务。在其他版本中，运行不会再得到任务，或者每个新任务都会再次失败。在 PHP 3.64.0、Python 2.56.5 和 Rust 6.9.2 中，如果被拒绝的任务以等待组或选择结束，清理会在第一个步骤之后停止。

预留时间较短的[截止时间触发的清理](../features/timeouts.md#timeout-cleanup)也可能以同样的方式丢失。

要找出丢失清理的运行，请查找已关闭、有 `CooperativeCancellationRequested` 事件但没有 `CooperativeCancellationDelivered` 的运行。

## 清理可以使用的步骤 {#cleanup-steps}

已取消运行的清理只能使用部分步骤。Server 3.75.0 接受的步骤比早期版本更多：

| 已取消运行的清理中的步骤 | Server 3.75.0 | Server 3.74.0 及更早版本 |
| --- | --- | --- |
| 活动、本地活动、定时器、副作用 | 可用 | 可用 |
| 等待在请求之前启动且不随运行一起取消的子工作流 | 可用 | 可用 |
| Memo、搜索属性、版本标记、向另一个工作流发送信号 | 可用 | 被拒绝 |
| 新的取消作用域，包括被屏蔽的作用域 | 在运行自身的取消到达之前可用，例如在[作用域之后的清理](#cleanup-around-scope)中 | 被拒绝 |
| 新的子工作流 | 被拒绝 | 被拒绝 |
| 并行组或选择，例如让活动与定时器竞争 | 被拒绝 | 被拒绝 |
| 等待条件或信号 | 被拒绝 | 被拒绝 |

**一个步骤被拒绝后，其余的清理都会丢失。** Server 会拒绝该工作流任务的每次尝试，因此后面的清理步骤都不会运行。清理时间用完后，Server 将运行关闭为 `cancelled`，清理结果为 `deadline_expired`。

要避免这种情况：

- **逐个执行步骤。** 如果 SDK 可以启动活动而不等待它，可以先启动多个活动，再逐一等待。它们不需要组也会同时运行。
- **为活动设置超时，** 而不是让它与定时器竞争。
- **如果清理需要更多步骤，请取消作用域，而不是取消运行。** 取消[作用域](#cancellation-scopes)之后，以上步骤都可以使用。在作用域中执行工作，并在信号或更新处理器中取消该作用域。这样运行会以已完成（而非已取消）状态关闭，除非工作流使其失败。

从发出请求到工作流的下一次等待之间，也可能出现同样的步骤。Server 3.75.0 在此处接受这些步骤。在 3.74.0 及更早版本上，memo、搜索属性、版本标记、向另一个工作流发送信号和新的作用域在此处会被拒绝，工作流永远不会收到取消。要在此处打开作用域，还需要 Go 1.21.3、Rust 6.9.3 或 TypeScript 0.4.5，或更高版本。PHP 和 Python 无需为此升级。

## 使用作用域时的清理 {#cleanup-around-scope}

当工作流正在[取消作用域](#cancellation-scopes)中等待时，如果运行被取消，就会有两个取消到达。作用域内的等待会收到作用域的取消。作用域之外的下一个步骤会收到运行本身的取消。因此，在所有 SDK 中，作用域之后的普通清理调用会在开始之前就被中断。如果不捕获该错误，其余的清理就不会执行。运行仍会以清理结果 `completed` 关闭。

请在清理期间暂缓第二个取消。每个示例都会在发货被取消时释放已预留的库存：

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

Go SDK 无法暂缓第二个取消。如果第一个清理调用返回 `ScopeID` 为空的 `*workflow.CancellationError`，请再次发起该调用。之后的步骤会正常运行。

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

创建 Worker 时请设置 `enableCooperativeCancellation: true`，并至少运行两个 Worker 进程。一个 PHP Worker 进程一次只处理一个任务，因此只有一个进程时，在活动结束之前无法开始清理。

worker 在被停止时（例如部署时），会先完成正在运行的活动。第二个信号会立即中断该活动，达到 `shutdownTimeoutSeconds` 上限时也是如此。该次尝试会计为失败，因此请为活动设置重试策略，并确保活动可以安全地重复执行。

不要在同一个 PHP 工作流中同时使用本地活动和取消作用域。运行会卡住，本地活动还可能执行多次。请改用普通活动。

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

创建 Worker 时请设置 `capabilities=["cooperative_cancellation"]`。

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

请以 `.cooperative_cancellation(true)` 构建 Worker，并在执行清理调用期间保持屏蔽守卫存活。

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

`cancellationShield()` 需要 TypeScript 0.5.0 或更高版本。使用 0.4.8 或 0.4.9 时，请改用 [Saga](../features/sagas.md) 进行清理。使用 0.4.5 至 0.4.7 时，在作用域中被取消的运行可能会卡住，直到其清理时间用完。

</TabItem>
</Tabs>

## 选择操作策略 {#choose-operation-policies}

| 策略 | 子工作流 | 远程活动 | 本地活动 |
| --- | --- | --- | --- |
| TryCancel | 请求子工作流清理，并继续父工作流清理 | 请求停止回调，并继续工作流清理 | 停止受监督的回调，并继续清理 |
| WaitCancellationCompleted | 等待子工作流已记录的终态结果 | 等待原始回调的持久化停止回执 | 等待原始回调的持久化停止回执后再继续 |
| Abandon | 让子工作流独立运行 | 让活动在原有的有限总超时内独立运行 | 在准入前拒绝 |

父工作流关闭有单独的策略。`RequestCancellation` 发送协作请求，保留原始取消沿袭链及有限的截止时间。`RequestCancel` 保留原有的立即取消行为。

每个协作的子工作流继承根请求标识和清理时间预算。子工作流可以获得更早的截止时间，但不能扩大预算。被放弃的操作有独立的生命周期，不纳入这次清理等待。

## 监督与恢复 {#supervision-and-recovery}

支持协作的 Worker 独立于应用活动心跳观察取消。PHP 使用受监督的回调进程。Python 监督异步和同步回调。Rust 监督异步回调 future。脱离监督的工作及下游服务需要自行实现取消和幂等行为。

清理可以使用取消屏蔽来执行持久化活动和定时器；请参阅[清理可以使用的步骤](#cleanup-steps)。屏蔽保留原始截止时间。如果 Worker 退出，替代 Worker 会先重放相同的交付边界及已完成的清理调用，再继续执行。截止时间到期或终止会撤销剩余的执行权限。

PHP、Python、Rust 和 TypeScript SDK 中的 Saga 补偿会自动在取消屏蔽内运行。

旧活动尝试被隔离后，不能再发布结果。已被外部系统接受的副作用仍需要应用幂等性或对账处理。

## 取消作用域 {#cancellation-scopes}

取消作用域将活动、定时器和子工作流归为一组，使工作流代码可以在运行继续的同时一并取消它们。作用域需要协作 Worker，以及通告 `server_capabilities.cancellation_scopes` 版本 1 的 Server，即 Native Server 3.58.0 及更高版本。SDK 在 Worker 注册时读取该能力。

:::warning 请先配置好队列的所有 Worker

在部署使用取消作用域的工作流之前，请为其任务队列上的所有 Worker 采用相同的设置，并启用协作取消。无法运行作用域的 Worker 会使打开作用域的任务失败，并在日志中记录原因。Server 会重试该任务，当能够运行作用域的 Worker 领取它时，运行会继续。

这需要 Go v1.22.0、PHP 3.65.2、Python 2.57.0、Rust 6.10.0 或 TypeScript 0.5.2，或更高版本。在 Go、PHP、Python 和 Rust 的更早版本中，即使没有任何失败，工作流也会在那里收到错误。随后，Saga 会执行补偿，错误处理程序会走错误路径。

:::

| | Go | PHP | Python | Rust |
| --- | --- | --- | --- | --- |
| 打开作用域 | `workflow.WithCancellationScope(ctx, opts, body)` | `$context->cancellationScope($body)` | `yield from ctx.cancellation_scope(body)` | `ctx.cancellation_scope(shield_parent, body)` 或 `ctx.open_cancellation_scope(shield_parent)` |
| 取消作用域 | `scope.Cancel(ctx, workflow.ScopeCancelOptions{Reason: reason})` | `$scope->cancel($reason)` | `yield scope.cancel(reason)` | `scope.cancel(Some(reason))?` |
| 屏蔽作用域 | `workflow.CancellationScopeOptions{Shielded: true}` | `shieldParent: true` | `shield_parent=True` | `shield_parent: true` |
| 正在等待的调用收到 | 设置了 `ScopeID` 的 `*workflow.CancellationError` | 带有 `ScopedCancellationContext` 的 `WorkflowCancelled` | `CancellationScopeCancelled` | `Error::CancellationScopeRequested` |

- 在作用域中启动的活动、定时器和子工作流是该作用域的成员。取消作用域会在工作流任务完成时记录一条 `request_scope_cancellation` 命令，此时不会抛出任何错误。可选的清理超时为 1 秒到 1 小时，默认 30 秒。
- 在之后的工作流任务中，工作流正在等待的作用域调用会收到取消。Server 隔离该作用域的活动和定时器，并按各子工作流的取消策略请求其取消。使用 `WaitCancellationCompleted` 的子工作流会推迟交付，直到其关闭。捕获作用域取消即可在作用域之后继续执行。
- 历史记录请求及其交付，因此重放会在同一调用处抛出取消。
- 作用域可以嵌套。取消一个作用域会传递到其未屏蔽的内层作用域。被屏蔽的作用域既不受父作用域取消的影响，也不受运行取消的影响，因此其成员会运行至完成。
- 作用域的取消交付之后，该作用域中不会再开始新的步骤。其中后续的每个步骤都会立即收到同一个取消。被屏蔽的步骤仍会运行：它属于最近的、未被取消的外层作用域，或属于该运行。因此，请在作用域之后或在屏蔽中执行清理。这需要 Go v1.22.0、PHP 3.65.2、Python 2.57.0、Rust 6.10.0 或 TypeScript 0.5.3，或更高版本。在 Go、PHP、Python 和 Rust 的更早版本中，这样的步骤可能使运行卡住。
- 如果循环忽略取消并继续在作用域中开始步骤，其工作流任务会在 1,000 个这样的步骤之后失败。错误会指明该作用域。
- 运行取消仍会传递到每个未屏蔽的作用域。在 Server 3.75.0 上，请求取消运行之后，在工作流收到取消之前，仍可以打开作用域。如果该作用域未被屏蔽，它会立即接收该请求。在更早的 Server 上，请求之后不会再打开新的作用域。
- 作用域属于单次运行：通过 continue-as-new 继续的运行开始时没有任何作用域。
- 在 Native 3.67.0 及更高版本上，当 Server 在 `cancellation_scopes.activity_cancellation_policies` 中列出 `abandon` 时，Go 1.17.0、PHP 3.62.0、Python 2.54.0 和 Rust 6.6.0 中作用域内的活动可以使用 `Abandon`。作用域的取消会让该活动继续运行，直到其完成或超过其 schedule-to-close 超时，其结果照常记录。之后对它的等待，只有在历史于作用域的取消交付之前已记录该结果时，才会返回该结果。
- 在 Native 3.63.0 及更高版本上，Go 1.14.0、PHP 3.60.0、Python 2.51.0 和 Rust 6.4.0 中的信号等待和条件等待可以加入作用域。PHP 和 Python 没有单独的信号等待，因此只有其条件等待会加入。PHP 工作流通过基于 `signals()` 的条件等待信号。Go 1.13.0 还会通过 Native 的预备路径在作用域中运行本地活动。各 SDK 会记录各自的支持情况。
- 更新处理器可以取消工作流正在其中等待的作用域：在 Go 中通过 `workflow.CurrentCancellationScope(ctx).Cancel`，在 PHP 3.59.0 及更高版本中通过 `QueryContext::requestScopeCancellation()`，在 Python 2.53.0 及更高版本中通过 `ctx.request_scope_cancellation()`，在 Rust 6.3.0 及更高版本中通过 `QueryContext::request_scope_cancellation`。

如果 Server 不具备该能力，打开作用域会以 `cancellation_scope_execution_not_supported` 失败，且不会记录任何内容。工作流任务会因该错误而失败，工作流代码不会收到它。在 Go v1.22.0、PHP 3.65.2、Python 2.57.0 和 Rust 6.10.0 之前的版本中，工作流代码会收到该错误。

每个 SDK 各自说明其限制。在 Go 中，作用域的成员一次运行一个，作用域内会拒绝 `Parallel`、`All` 和 `Select`。在 PHP 中，由 Server 决定选择可以配对哪些成员，并在 `selection_member_pairs` 中列出。在 Native 3.67.0 及更高版本上，PHP 3.62.0 还会将一个定时器与一个子工作流、一组子工作流或一个条件等待配对。在 Python 中，作用域内的选择将一个活动与一个定时器配对，或将一个子工作流与一个条件等待配对。在 Native 3.67.0 及更高版本上，Python 2.54.0 还会将一个定时器与一个子工作流、一组子工作流或一个条件等待配对。在 Native 3.63.0 之前，条件等待必须在作用域打开之前发起，且选择成员的句柄不会收到取消。在 Rust 中，与 PHP 一样，由 Server 决定选择可以配对哪些成员。在 Native 3.67.0 及更高版本上，Rust 6.6.0 还会将一个定时器与一个子工作流、一组子工作流或一个条件等待配对。参见 [Go 指南](/docs/polyglot/go#cancellation-scopes)、[PHP](https://php.durable-workflow.com/)、[Python](https://python.durable-workflow.com/) 和 [Rust](https://rust.durable-workflow.com/) SDK 站点，以及各 SDK 的 README。

## 检查取消级联 {#inspect-the-cascade}

运行诊断提供 `cancellation_cascade`，其中包含根请求、参与运行、活动尝试、策略、停止回执、截止时间及清理结果。CLI 和 Waterline 展示相同的视图。

生命周期区分 `requested`、`delivered`、`cleaning_up`、`cancelled`、`deadline_expired` 和 `terminated`。视图不完整时会指出哪些内容无法验证，不会把缺少回执当作成功证明。

如果活动中的 Worker 认领不兼容，请求会返回明确的能力拒绝，不会记录部分取消。升级注册信息不会升级已经发出的认领。

## 发布边界 {#release-boundary}

受支持的发布范围包括整次运行请求、子工作流及活动策略、有时限的屏蔽清理、恢复和级联检查。

[取消作用域](#cancellation-scopes)需要 Native Server 3.58.0 或更高版本，以及包含该功能的 SDK 发布版本：Go v1.7.0、PHP 3.58.0、Python 2.50.0 或 Rust 6.1.0 及更高版本。

精确的请求、回执和能力结构见 [Worker 协议规范](/platform-protocol-specs/worker-protocol-api.openapi.yaml)。各语言的编写指南位于 [Go 指南](/docs/polyglot/go)以及 [PHP](https://php.durable-workflow.com/)、[Python](https://python.durable-workflow.com/) 和 [Rust](https://rust.durable-workflow.com/) SDK 站点。
