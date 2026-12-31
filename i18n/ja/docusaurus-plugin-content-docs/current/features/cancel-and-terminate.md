---
sidebar_position: 12
title: ワークフローをキャンセルする
description: 実行中のワークフローにクリーンアップをさせてから止める方法、すぐに終了する方法、一部だけをキャンセルする方法を、Go、PHP、Python、Rust、TypeScript で説明します。
tags:
  - cancellation
  - cleanup
  - cancellation-scopes
keywords:
  - ワークフローのキャンセル
  - ワークフローの強制終了
  - キャンセルスコープ
  - クリーンアップ
---

import Tabs from '@theme/Tabs';
import TabItem from '@theme/TabItem';

# ワークフローをキャンセルする {#cancel-and-terminate}

| したいこと | 使うもの | ワークフローのコード |
| --- | --- | --- |
| 行ったことを元に戻させてから止める | [キャンセル](#cancel) | エラーを受け取り、クリーンアップできます |
| 今すぐ止める | [強制終了](#terminate) | もう実行されません |
| 一部を止めて先に進む | [キャンセルスコープ](#cancellation-scopes) | スコープの後から続行します |

いずれの場合も、すでに実行中のアクティビティは次の[ハートビート](./heartbeats.md)でそれを知ります。別のシステムですでに行ったことは、そのまま残ります。

## キャンセルする {#cancel}

| | ワークフローをキャンセルする |
| --- | --- |
| Go | `handle.Cancel(ctx, client.CancelOptions{Reason: "...", CleanupTimeout: 5 * time.Minute})` |
| PHP | `$client->workflowHandle($id)->cancel('...', 300)` |
| Python | `await client.get_workflow_handle(id).cancel(reason="...", cleanup_timeout_seconds=300)` |
| Rust | `handle.cancel(CancelOptions::new().reason("...").cleanup_timeout(Duration::from_secs(300))).await?` |
| TypeScript | `await client.handle(id).cancel('...', { cleanupTimeoutSeconds: 300 })` |
| CLI | `dw workflow:cancel <workflow-id> --reason=... --cleanup-timeout=300` |

Waterline にはそのためのボタンがあります。理由と制限時間は省略できます。理由は履歴に表示されるので、指定してください。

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

クリーンアップが何を返しても、ワークフローは `cancelled` として終了します。それまでは開いたままなので、通常 `cancel` はワークフローが終了する前に戻ります。

### クリーンアップでできること {#cleanup-steps}

- **制限時間があります。** 指定しなければ 10 分、最長で 1 時間です。時間が過ぎると、Server はワークフローの中でまだ開いているものをすべて終了し、ワークフローを `cancelled` として閉じ、理由を `cleanup_timed_out` とします。もう一度キャンセルしても延長されません。クリーンアップが開始した子ワークフローは[親クローズポリシー](./child-workflows.md#parent-close-policy)に従い、既定ではそのまま続きます。
- **すべてのステップを使えます。** ワークフローがふだん使えるステップのうち、使えないのは continue-as-new だけです。continue-as-new はワークフローを `cancelled` として終了し、新しい実行は始まりません。
- **失敗した場合**も、ワークフローは `cancelled` として終了し、理由は `cleanup_failed` になります。エラーは最後のイベント、Waterline、API の応答に示されます。たとえば、返金が拒否されたことがこれで分かります。

[Saga](./sagas.md) は、自動的にこの方法で補償のステップを実行します。

### クリーンアップが行われない場合 {#nothing-to-clean-up}

- **Worker が動いていない場合。** ワークフローは制限時間が過ぎるまで開いたままです。いつまでかは、Waterline のページと `dw workflow:cancel` の応答で分かります。待ちたくない場合は[強制終了](#terminate)してください。
- **まだどの Worker もワークフローを受け取っていない場合**、または単独で開始されたアクティビティの場合。クリーンアップするものがないため、すぐに閉じます。

### 実行中のアクティビティに起きること {#activity-policies}

各アクティビティのオプションには、キャンセルポリシーがあります。

- **`try_cancel`（既定）：** アクティビティは停止を求められます。ワークフローはすぐにクリーンアップを始めます。
- **`wait_cancellation_completed`：** アクティビティは停止を求められます。ワークフローはアクティビティが止まるまで待ってから、クリーンアップを始めます。[待機には上限がある](#wait-limit)ため、アクティビティの Worker が失われた場合もクリーンアップは実行されます。
- **`abandon`：** アクティビティは続行します。まだ Worker を待っている場合も、そのまま開始されます。ワークフローはすぐにクリーンアップを始めます。

ワークフローが待っている子ワークフローも、ポリシーが `abandon` でない限りキャンセルされます。[キャンセルポリシー](./child-workflows.md#child-cancellation-policy)を参照してください。

### ワークフローがアクティビティを待つ時間 {#wait-limit}

`wait_cancellation_completed` では、次のうち最初に起きたことで待機が終わります。

- アクティビティが止まった。
- ハートビートタイムアウト、start-to-close タイムアウト、schedule-to-close タイムアウトのいずれかが過ぎた。
- Worker が失われ、[リース](./heartbeats.md)が切れた。
- クリーンアップ時間の 3 分の 1 が過ぎた。既定の 10 分なら 200 秒です。最短で 15 秒ですが、クリーンアップ時間の半分を超えることはありません。

**そのため、ワークフローがクリーンアップしている間も、アクティビティがまだ動いていることがあります。** 両者が重なってはならない場合は、アクティビティから[ハートビート](./heartbeats.md)を送り、ハートビートタイムアウトを設定してください。そうすれば、待機が早く終わるのは、Worker からの連絡が途絶えたときか、この 3 分の 1 の時間が過ぎたときだけです。

## 強制終了する {#terminate}

強制終了は、開いているアクティビティやタイマーごと、ワークフローをただちに閉じます。`finally` も補償のステップも含め、コードはもう一切実行されません。実行中のクリーンアップもそこで終わります。ステータスは `terminated` です。

| | ワークフローを強制終了する |
| --- | --- |
| Go | `handle.Terminate(ctx, client.TerminationOptions{Reason: "..."})` |
| PHP | `$client->workflowHandle($id)->terminate('...')` |
| Python | `await client.get_workflow_handle(id).terminate(reason="...")` |
| Rust | `client.terminate_workflow(id, WorkflowCommandOptions::new().reason("..."))` |
| TypeScript | `await client.handle(id).terminate('...')` |
| CLI | `dw workflow:terminate <workflow-id> --reason=...` |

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

- ワークフローがスコープ内で待っているステップは、キャンセルをエラーとして受け取ります。スコープの外で捕捉して、先に進んでください。スコープ内でまだ完了していないほかのステップも、どこで待つかにかかわらず同じエラーで終わります。すでに終わったステップの結果やエラーは変わりません。
- キャンセルされたスコープの中で新しいステップを始めないでください。クリーンアップはスコープの後で行います。
- キャンセルされたスコープ内の子ワークフローは、[もっと長い時間を指定](#scope-time-limit)しない限り、30 秒以内にクリーンアップを終える必要があります。
- スコープをキャンセルすると、中にあるスコープもキャンセルされます。ただし、シールドされたスコープは除きます。
- 更新ハンドラーから、ワークフローが待機しているスコープをキャンセルできます。

### スコープのクリーンアップ時間 {#scope-time-limit}

キャンセルされたスコープのクリーンアップ時間は 30 秒です。Worker がキャンセルを引き受けた時点から数えるので、それまで Worker がどれだけ長く動いていなくても問題ありません。この時間が制限するのは次の二つです。

- **スコープ内の子ワークフローのクリーンアップ。** この時間を過ぎると、Server が子を閉じます。
- **`wait_cancellation_completed` のアクティビティを待つ時間。** この時間を過ぎると、アクティビティが止まっていなくても、ワークフローは先へ進みます。

ワークフロー自身のクリーンアップのステップは、これより長くかかってもかまいません。子やアクティビティにもっと時間が必要な場合は、スコープをキャンセルするときに、最長 1 時間まで指定してください。

| | 5 分を指定してスコープをキャンセルする |
| --- | --- |
| Go | `scope.Cancel(ctx, workflow.ScopeCancelOptions{Reason: reason, CleanupTimeout: 5 * time.Minute})` |
| PHP | `$scope->cancel($reason, cleanupTimeoutSeconds: 300)` |
| Python | `yield scope.cancel(reason, cleanup_timeout_seconds=300)` |
| Rust | `scope.cancel_with_cleanup_timeout(Some(reason), Duration::from_secs(300))?` |
| TypeScript | `scope.cancel(reason, { cleanupTimeoutSeconds: 300 })` |

**ワークフローが `CancellationScopeRequested` の後で止まったまま**で、履歴に同じスコープの `CancellationScopeDelivered` がない場合、まだどの Worker もキャンセルを引き受けていません。

### スコープの中でワークフロー全体がキャンセルされた場合 {#cleanup-around-scope}

この場合、スコープの後のコードは、スコープとワークフローの両方についてのエラーを一度だけ受け取ります。そこでクリーンアップし、エラーをもう一度投げてください。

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

**キャンセルされたスコープの後もワークフローが先へ進む場合は、** まずワークフロー全体がキャンセルされたかどうかを確認してください。後のステップがそれを知らせることはありません。

| | ワークフロー全体がキャンセルされた |
| --- | --- |
| Go | `cancelled.RunCancelled` |
| PHP | `$context->isCancellationRequested()` |
| Python | `ctx.is_cancellation_requested` |
| Rust | `ctx.is_cancellation_requested()` |
| TypeScript | `ctx.signal.aborted` |

スコープ内のコードがエラーを捕捉し、もう一度投げない場合は、スコープの次のステップがキャンセルを受け取ります。

### スコープの中でクリーンアップする {#shield}

キャンセルされたスコープは、新しいステップを開始しません。クリーンアップをスコープの中に置く必要がある場合は、シールドに入れてください。

| | シールド |
| --- | --- |
| Go | `workflow.WithCancellationScope(ctx, workflow.CancellationScopeOptions{Shielded: true}, body)` |
| PHP | `$context->cancellationShield($body)` |
| Python | `with ctx.cancellation_shield():` |
| Rust | `let _shield = ctx.cancellation_shield()?;` |
| TypeScript | `await ctx.cancellationShield(body)` |

### シールドがすでに開いている場合 {#open-shield}

ワークフローがシールドの中にいる間にキャンセルされると、まずシールド内のステップが最後まで実行されます。たとえば、失敗の後でステップを取り消している間です。シールド内の、まだどの Worker も開始していないステップは次のようになります。

- **Go では、** いつでも開始できます。
- **PHP、Python、Rust、TypeScript では、** ワークフローがキャンセルに応答するまで待ちます。約 2 秒、または応答する Worker が空くまでかかります。

PHP、Python、Rust、TypeScript では、次の点も当てはまります。

- **シールドの外側にあるスコープのキャンセル**も待ちます。ただし、ワークフローがすでにスコープを出ている場合は、そのスコープ自身の `cancel()` が、シールドの中でもそのステップに届きます。
- **シールドの後で、** キャンセルはワークフローが次に待つステップに届きます。シールド内で開始したものも含めて、対象となる未完了のステップをすべて停止します。そのステップがクリーンアップの最初のステップである場合、クリーンアップは始まりません。そのため、クリーンアップは専用のシールドに入れてください。

ステップをシールド内ですぐに開始する必要がある場合や、シールドの後も続ける必要がある場合は、シールドされたスコープに入れてください。

| | シールドされたスコープ |
| --- | --- |
| PHP | `$context->cancellationScope($body, shieldParent: true)` |
| Python | `yield from ctx.cancellation_scope(body, shield_parent=True)` |
| Rust | `ctx.cancellation_scope(true, body).await` |
| TypeScript | `ctx.cancellationScope(body, { shieldParent: true })` |

## キャンセルされたワークフローを調べる {#status-and-history}

`dw debug workflow <workflow-id>` と Waterline では、何がキャンセルされたか、どのアクティビティがそれを確認したか、クリーンアップがどう終わったかがわかります。履歴では `CooperativeCancellationRequested` と `CooperativeCancellationDelivered` を探してください。後者がなければ、クリーンアップは実行されていません。

**キャンセルが間に合わないことがあります。** ワークフローがキャンセルを受け取る前に完了または失敗した場合は、ワークフロー自身の終わり方が有効です。実行は結果を持つ `completed` か、`failed` になります。その場合、`dw workflow:describe <workflow-id>` で、キャンセルがいつ、なぜ要求されたかがわかります。
