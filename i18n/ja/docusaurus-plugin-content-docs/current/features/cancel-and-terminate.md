---
sidebar_position: 12
title: ワークフローをキャンセルする
description: 実行中のワークフローをすぐに止める方法、先にクリーンアップをさせてから止める方法、一部だけをキャンセルする方法を、Go、PHP、Python、Rust、TypeScript で説明します。
tags:
  - cancellation
  - cleanup
  - cancellation-scopes
keywords:
  - ワークフローのキャンセル
  - ワークフローの強制終了
  - キャンセルの要求
  - キャンセルスコープ
  - クリーンアップ
---

import Tabs from '@theme/Tabs';
import TabItem from '@theme/TabItem';

# ワークフローをキャンセルする {#cancel-and-terminate}

| したいこと | 使うもの | ワークフローのコード |
| --- | --- | --- |
| 行ったことを元に戻させてから止める | [キャンセルを要求する](#request-cancellation) | エラーを受け取り、クリーンアップできます |
| 今すぐ止める | [キャンセルまたは強制終了](#cancel-or-terminate) | もう実行されません |
| 一部を止めて先に進む | [キャンセルスコープ](#cancellation-scopes) | スコープの後から続行します |

いずれの場合も、すでに実行中のアクティビティは次の[ハートビート](./heartbeats.md)でそれを知ります。別のシステムですでに行ったことは、そのまま残ります。

## キャンセルを要求する {#request-cancellation}

| SDK | クライアントからの要求 |
| --- | --- |
| Go | `handle.RequestCancellation(ctx, client.CancellationOptions{Reason: "...", CleanupTimeout: 5 * time.Minute})` |
| PHP | `$client->workflowHandle($id)->requestCancellation('...', 300)` |
| Python | `await client.get_workflow_handle(id).request_cancellation(reason="...", cleanup_timeout_seconds=300)` |
| Rust | `client.request_workflow_cancellation(id, CooperativeCancellationOptions::new().reason("...").cleanup_timeout_seconds(300))` |
| TypeScript | `await client.handle(id).requestCancellation('...', { cleanupTimeoutSeconds: 300 })` |

ワークフローは、待っているステップで要求をエラーとして受け取ります。それを捕捉し、クリーンアップを行い、もう一度投げてください。各例では、配送がキャンセルされたときに、確保していた在庫を解放します。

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

クリーンアップが何を返しても、ワークフローは `cancelled` として終了します。

**Worker で有効にしてください。** Go と TypeScript の Worker は常に対応しています。ほかの Worker には設定が必要です。

| SDK | 設定 |
| --- | --- |
| PHP | Worker に `enableCooperativeCancellation: true` を指定します。一つのプロセスは一度に一つのタスクしか処理しないため、Worker プロセスを少なくとも二つ動かしてください。 |
| Python | Worker に `capabilities=["cooperative_cancellation"]` を指定します |
| Rust | Worker に `.cooperative_cancellation(true)` を指定します |

### クリーンアップでできること {#cleanup-steps}

- **制限時間があります。** 指定しなければ 10 分、最長で 1 時間です。時間が過ぎると、Server がワークフローを終了します。もう一度要求しても延長されません。
- **使えるもの：** アクティビティ、ローカルアクティビティ、タイマー、副作用、メモ、検索属性、バージョンマーカー、ほかのワークフローへのシグナル。
- **使えないもの：** 新しい子ワークフロー、並列グループやレース、シグナルや条件の待機、新しいスコープ。Server はこうしたステップを拒否し、残りのクリーンアップは失われます。クリーンアップでこれらが必要な場合は、作業をスコープに入れ、代わりにそのスコープをキャンセルしてください。

[Saga](./sagas.md) は、自動的にこの方法で補償のステップを実行します。

### 実行中のアクティビティに起きること {#activity-policies}

各アクティビティのオプションには、キャンセルポリシーがあります。

| ポリシー | アクティビティ | ワークフロー |
| --- | --- | --- |
| `try_cancel`（既定） | 停止を求められます | すぐにクリーンアップを始めます |
| `wait_cancellation_completed` | 停止を求められます | アクティビティが止まるまで待ってから、クリーンアップを始めます |
| `abandon` | 続行します | すぐにクリーンアップを始めます |

`wait_cancellation_completed` は、このアクティビティを実行するすべての Worker で協調キャンセルが有効になっている場合にだけ使ってください。そうでなければ停止を確認するものがなく、クリーンアップは失われます。子ワークフローには[独自のポリシー](./child-workflows.md#child-cancellation-policy)があります。

:::caution 待機を含むレース

条件、シグナル、子ワークフローを含むグループやレースを待っているワークフローには、要求が届きません。制限時間が過ぎると、Server はクリーンアップなしでワークフローを終了します。

期限付きで条件を待つには、条件をタイマーと競わせるのではなく、条件に[制限時間](./condition-waits.md#wait-with-a-time-limit)を設定してください。そうすれば要求が届きます。

条件のグループを待つ代わりに、すべてを確認する 1 つの条件を待ってください。その他のレースは、[下の例](#cleanup-around-scope)のようにスコープで囲み、クリーンアップをシールドの中に置く必要があります。これは PHP と Python で機能し、TypeScript では子ワークフローを含まない場合に機能します。Rust では、条件を含むレースでこれが機能するのは、ワークフローがシグナルを受け取るまでです。Go ではスコープの中でレースを使えません。

:::

## すぐにキャンセルまたは強制終了する {#cancel-or-terminate}

どちらも、開いているアクティビティやタイマーごと、ワークフローをただちに終了します。`finally` も補償のステップも含め、コードはもう一切実行されません。違いはステータスが `cancelled` か `terminated` かだけです。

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

CLI には `dw workflow:cancel` と `dw workflow:terminate` があり、Waterline にはそれぞれのボタンがあります。理由を指定してください。理由は履歴に表示されます。

すでに終了したワークフローは `run_not_active` を返します。その子ワークフローがどうなるかは、それぞれの[親クローズポリシー](./child-workflows.md#parent-close-policy)で決まります。

## 一部だけをキャンセルする {#cancellation-scopes}

スコープは、ワークフローを続けたまままとめてキャンセルできるステップの集まりです。「配送は止めて、注文は完了させる」といったことを表せます。

| | スコープを開く | キャンセルする |
| --- | --- | --- |
| Go | `workflow.WithCancellationScope(ctx, opts, body)` | `scope.Cancel(ctx, workflow.ScopeCancelOptions{Reason: reason})` |
| PHP | `$context->cancellationScope($body)` | `$scope->cancel($reason)` |
| Python | `yield from ctx.cancellation_scope(body)` | `yield scope.cancel(reason)` |
| Rust | `ctx.cancellation_scope(false, body)` | `scope.cancel(Some(reason))?` |
| TypeScript | `ctx.cancellationScope(body)` | `scope.cancel(reason)` |

- ワークフローがスコープ内で待っているステップは、キャンセルをエラーとして受け取ります。スコープの外で捕捉して、先に進んでください。
- キャンセルされたスコープの中で新しいステップを始めないでください。クリーンアップはスコープの後で行います。
- キャンセルされたスコープは 30 秒以内に終了する必要があります。Worker がそれより長く不在になる可能性がある場合は、`cancel` に長めのクリーンアップ制限時間を指定してください。その時間を過ぎると、ワークフローは動かなくなります。
- スコープをキャンセルすると、中にあるスコープもキャンセルされます。ただし、シールドされたスコープは除きます。
- 更新ハンドラーから、ワークフローが待機しているスコープをキャンセルできます。

**スコープを使う前に**、上の説明のとおり、タスクキューのすべての Worker で協調キャンセルを有効にしてください。スコープを実行できない Worker はタスクを失敗させ、ワークフローは実行できる Worker を待ちます。

### スコープの中でワークフロー全体がキャンセルされた場合 {#cleanup-around-scope}

この場合、エラーは二つ届きます。一つはスコープ内のステップで、もう一つはスコープの次のステップです。対策をしないと、二つ目のエラーが、クリーンアップを始まる前に中断します。シールドを使うと、これを抑えられます。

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

Go には、このためのシールドがありません。例では、最初のクリーンアップ呼び出しが中断された場合に、もう一度呼び出しています。

## キャンセルされたワークフローを調べる {#status-and-history}

`dw debug workflow <workflow-id>` と Waterline では、何がキャンセルされたか、どのアクティビティがそれを確認したか、クリーンアップがどう終わったかがわかります。履歴では `CooperativeCancellationRequested` と `CooperativeCancellationDelivered` を探してください。後者がなければ、クリーンアップは実行されていません。
