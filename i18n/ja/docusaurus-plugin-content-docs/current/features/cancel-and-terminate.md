---
sidebar_position: 16
title: キャンセルと強制終了
description: ワークフローの実行を cancelled または terminated として閉じる方法、あるいは先に協調的なクリーンアップを要求する方法を、Durable Workflow Server のルールと、Go、PHP、Python、Rust、TypeScript の SDK クライアントおよびワークフローコードで説明します。
tags:
  - cancellation
  - termination
  - workflows
keywords:
  - ワークフローのキャンセル
  - ワークフローの強制終了
  - 協調的キャンセル
---

import Tabs from '@theme/Tabs';
import TabItem from '@theme/TabItem';

# キャンセルと強制終了 {#cancel-and-terminate}

Server には、実行中のワークフローを止める方法が三つあります。

- **キャンセル**は、実行をただちにステータス `cancelled` で閉じます。
- **強制終了**は、実行をただちにステータス `terminated` で閉じます。
- **キャンセル要求**は実行を開いたままにし、実行が `cancelled` として閉じる前に、
  クリーンアップの期限内でワークフローコードにクリーンアップを実行させます。

キャンセルと強制終了がワークフローコードを再開することはありません。catch ブロック、
`finally` ブロック、補償はいずれも実行されません。ワークフローが先に作業を取り消す
必要がある場合は、キャンセル要求を使います。

## Server が記録するもの {#what-the-server-records}

キャンセルと強制終了は、`POST /api/workflows/{workflowId}/cancel` と `.../terminate`
に対する永続コマンドで、ワークフローの現在の実行に作用します。省略可能な `reason`
（最大 1,000 文字）は、コマンドと履歴イベントとともに保存されます。Server はコマンドを
受理すると、一つのトランザクションで実行を閉じます。

1. コマンドと、理由を含む `CancelRequested` または `TerminateRequested` イベントを
   記録します。
2. 実行の未完了のワークフロータスク、未完了のアクティビティ（`ActivityCancelled` を
   記録）、保留中のタイマー（`TimerCancelled` を記録）をキャンセルします。
3. カテゴリー `cancelled` または `terminated` の失敗を記録し、実行のステータスと
   クローズ理由を `cancelled` または `terminated` に設定し、失敗 ID と理由を含む
   終端イベント `WorkflowCancelled` または `WorkflowTerminated` を追加します。
4. 保留中の更新を閉じ、未完了の各子に親クローズポリシーを適用し、実行の親を
   `ChildRunCancelled` または `ChildRunTerminated` で解決します。

アクティビティの実行をキャンセルしても、そのアクティビティがすでに別のシステムで
行ったことは取り消されません。アクティビティの Worker は、次のハートビートでキャンセルを
知ります。

### Server が拒否する場合 {#when-the-server-refuses}

| ケース | レスポンス |
| --- | --- |
| 名前空間にその ID のワークフローがない | 理由 `instance_not_found` の `404` |
| 現在の実行がすでに閉じている | `outcome: rejected_not_active` と `rejection_reason: run_not_active` を含む `409`。拒否もコマンドとして記録されます |
| 実行を指定したコマンドが、もう現在のものではない実行を指している | 理由 `historical_run_command_rejected` の `409` |
| 理由が 1,000 文字を超えている | 理由 `invalid_cancellation_reason` の `422` |

### 一つの実行を対象にする {#run-targeted-commands}

`POST /api/workflows/{workflowId}/runs/{runId}/cancel` と `.../terminate` は、
`runId` がまだ現在の実行である場合にのみ作用します。ID を読み取った後に実行が新しい実行へ
継続した可能性がある場合に使うと、コマンドが誤ってより新しい実行に届くことはありません。

## 実行をキャンセルまたは強制終了する {#cancel-or-terminate}

各例では、`order-42` の現在の実行を理由付きで閉じます。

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

Go のハンドルは一つの実行を選択するため、`Cancel` と `Terminate` は実行を指定したものになります。
`client.SelectWorkflow` は現在の実行を解決し、`client.SelectRun` は既知の実行 ID を
結び付けます。どちらもコマンドの `CommandID` を含むレシートを返します。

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

その実行を対象にするには、`workflowHandle()` の第 2 引数に実行 ID を渡し、
`cancelSelectedRun()` または `terminateSelectedRun()` を呼び出します。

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

`cancel_workflow_run` と `terminate_workflow_run` は一つの実行を対象にします。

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

その実行を対象にするには、`client.handle()` の第 2 引数に実行 ID を渡します。

</TabItem>
</Tabs>

CLI にも同じコマンド `dw workflow:cancel` と `dw workflow:terminate` があります。

## クリーンアップ付きでキャンセルを要求する {#request-cancellation}

`POST /api/workflows/{workflowId}/runs/{runId}/request-cancellation` は、実行に
クリーンアップして停止するよう求めます。本文には `reason` と、1〜3,600 の
`cleanup_timeout_seconds`（既定は 600）を指定します。最初の要求は `202` を返します。
繰り返した要求は元の要求 ID と期限を含む `200` を返し、期限を延長しません。

実行は開いたままです。Server は次の永続的な待機の時点で要求をワークフローコードに届け、
実行が閉じるまではクリーンアップのコマンド、つまりアクティビティ、タイマー、ローカル
アクティビティ、副作用、ワークフローの完了または失敗だけを受け付けます。その後ワークフロー
コードが戻っても、再スローしても、失敗しても、実行は `cancelled` として閉じます。
先にクリーンアップの期限が過ぎた場合は、Server 自身が実行を `cancelled` として閉じます。
その後にキャンセルや強制終了を行っても、実行はただちに閉じます。

ワークフローを実行する Worker は協調的キャンセルをサポートしている必要があります。
Go、PHP、Python、Rust、TypeScript の SDK はサポートしており、PHP、Python、Rust の Worker
では明示的に有効にします。機能、子とアクティビティのポリシー、キャンセルスコープについては
[協調的キャンセル](../polyglot/cancellation.md)を参照してください。

| SDK | クライアントからの要求 |
| --- | --- |
| Go | `handle.RequestCancellation(ctx, client.CancellationOptions{Reason: "...", CleanupTimeout: 5 * time.Minute})` |
| PHP | `$client->workflowHandle($id)->requestCancellation('...', 300)` |
| Python | `await client.get_workflow_handle(id).request_cancellation(reason="...", cleanup_timeout_seconds=300)` |
| Rust | `client.request_workflow_cancellation(id, CooperativeCancellationOptions::new().reason("...").cleanup_timeout_seconds(300))` |
| TypeScript | `await client.handle(id).requestCancellation('...', { cleanupTimeoutSeconds: 300 })` |

## キャンセル要求後の保護されたクリーンアップ {#protected-cleanup}

ワークフローコードは、待機している永続呼び出しでエラーとして要求を受け取ります。それを
捕捉し、クリーンアップを実行してから、再スローします。各例では、出荷がキャンセルされたときに
確保済みの在庫を解放します。

クリーンアップですべてのステップを使えるわけではありません。並列グループや新しい子ワークフローなどは
拒否され、残りのクリーンアップは失われます。
[クリーンアップで使えるもの](../polyglot/cancellation.md#cleanup-steps)を参照してください。

ワークフローがキャンセルスコープ内で待機している間に実行がキャンセルされた場合、スコープの後で単にクリーンアップを呼び出しても開始されません。[スコープを使うときのクリーンアップ](../polyglot/cancellation.md#cleanup-around-scope)を参照してください。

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

`*workflow.CancellationError` は、要求 ID、理由、クリーンアップの期限を持ちます。
その後の永続呼び出しは、期限までは通常どおり実行されます。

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

`cancellationShield()` の中では、永続呼び出しは要求を再び受け取らずに実行されます。
Worker で協調的キャンセルを有効にしておく必要があります。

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

`WorkflowCancelled` は `BaseException` から派生しているため、`except Exception` が
誤って捕捉することはありません。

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

クリーンアップの呼び出しの間は、シールドのガードを生かしておきます。Worker は
`.cooperative_cancellation(true)` を指定してビルドする必要があります。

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

実行のキャンセルは、`scopeId` が `'root'` の `CancelledError` として届き、同時に
`ctx.signal` が中断されます。

</TabItem>
</Tabs>

シールドの中でもクリーンアップの期限は適用され、強制終了とワークフローのタイムアウトは
引き続き実行を閉じます。補償については[サーガ](./sagas.md)を、期限によって始まる
クリーンアップについては[タイムアウト](./timeouts.md#timeout-cleanup)を参照してください。

## ステータスと履歴 {#status-and-history}

どちらの結果も一覧のフィルターでは失敗として数えられます。区別するには、生のステータスと
クローズ理由を見ます。

| | キャンセル | 強制終了 |
| --- | --- | --- |
| 実行のステータスとクローズ理由 | `cancelled` | `terminated` |
| ステータスの区分 | `failed` | `failed` |
| 失敗カテゴリー | `cancelled` | `terminated` |
| 先にワークフローコードが実行されるか | いいえ | いいえ |
| 未完了のアクティビティとタイマー | キャンセルされる | キャンセルされる |
| 履歴 | `CancelRequested`、続いて `WorkflowCancelled` | `TerminateRequested`、続いて `WorkflowTerminated` |
| 親から見えるもの | `ChildRunCancelled` | `ChildRunTerminated` |

キャンセルされた実行の履歴は次のようになります。

```text
WorkflowStarted
... workflow progress ...
CancelRequested       reason, when supplied
ActivityCancelled     one per open activity
TimerCancelled        one per pending timer
WorkflowCancelled     failure_id, failure_category, closed_reason, reason
```

Waterline は実行の詳細ページでキャンセルと強制終了を提供し、各コマンドをその理由と結果とともに
表示します。キャンセルまたは強制終了された実行の結果を読み取ると、SDK のキャンセルまたは
強制終了のエラーが発生します。実行が再び開くことはありません。

組み込みの Laravel ライブラリでワークフローを実行している場合は、
[Laravel アプリをサービスモードへ移行する](/docs/laravel-adoption/)を参照してください。
