---
title: 協調キャンセル
description: ワークフロー、その子、アクティビティ全体に、時間を制限したクリーンアップを要求します。
---

import Tabs from '@theme/Tabs';
import TabItem from '@theme/TabItem';

# 協調キャンセル {#cooperative-cancellation}

協調キャンセルには、協調を明示的に有効にした Worker が必要です。使用前にランタイムのディスカバリーと SDK の機能対応を確認してください。

## クリーンアップを要求する {#request-cleanup}

PHP SDK では `requestCancellation()`、Python または Rust では `request_cancellation()`、あるいは Server の `request-cancellation` ルートを使います。ワークフローコードが要求を処理してクリーンアップする間、実行は有効なままです。クリーンアップに成功すると実行は `Cancelled` で終了します。

```http
POST /api/workflows/{workflowId}/runs/{runId}/request-cancellation
X-Durable-Workflow-Control-Plane-Version: 2
Authorization: Bearer <operator-token>
X-Namespace: <namespace>
Content-Type: application/json

{"reason":"Order withdrawn","cleanup_timeout_seconds":300}
```

選択した実行は、引き続き現在の実行である必要があります。最初に受理した要求は HTTP 202 を返します。重複要求は、元の要求 ID と期限を伴う HTTP 200 を返します。重複要求のタイムアウトを変更しても、クリーンアップに使える時間枠は延長されません。

不変のキャンセルコンテキストは、要求とルートの ID、理由、要求者、ソース、元の要求時刻、期限、順序付きの系譜を公開します。ワークフローコードは、記録された配信境界でこれを受け取ります。それ以前に完了した呼び出しは通常どおりリプレイします。決定的な `deadline()` と `remaining()` ヘルパーにより、再起動後もクリーンアップは同じ判断を行えます。

既存の `cancel()` は実行を即時に閉じ、ワークフローのクリーンアップを再開しません。`terminate()` も即時に閉じ、結果は `Terminated` になります。

## クリーンアップに十分な時間を与える {#cleanup-time}

時間は要求の時点から数えます。Server の既定値は 600 秒です。自分で設定する場合は、上の例のように 60 秒より十分に長くしてください。一部の SDK バージョンでは、それより短いとクリーンアップ全体が失われることがあります。

| SDK バージョン | 60 秒以下 | 60 秒より長い |
| --- | --- | --- |
| Go v1.21.2 | クリーンアップが失われることがあります | クリーンアップの開始が約 60 秒遅れることがあります |
| PHP 3.63.3 | クリーンアップが失われることがあります | 測定していません |
| Python 2.56.4 | クリーンアップが失われることがあります | この場合もクリーンアップが失われることがあります |
| TypeScript 0.4.5 から 0.4.7 | クリーンアップが失われることがあります | クリーンアップの開始が約 60 秒遅れることがあります |
| TypeScript 0.1.1、0.2.0、0.4.4 | クリーンアップが失われることがあります | この場合もクリーンアップが失われることがあります |

これらの結果は Server 3.74.0 で測定したものです。Go v1.21.3、PHP 3.64.0、Python 2.56.5、Rust 6.9.2、TypeScript 0.4.8 は数秒以内にクリーンアップを終えます。その他のバージョンは測定していません。

これは、ワークフロータスクの実行中に要求が届き、そのタスクがシグナル、条件、子ワークフロー、グループ、選択のいずれかの待機で終わる場合に起こります。アクティビティやタイマーの待機で終わるタスクは影響を受けません。Server は、先にキャンセルを配信するためにそのタスクを拒否します。これらのバージョンは、拒否されたタスクを正しく返しません。クリーンアップの開始が遅れるだけのバージョンでは、60 秒後にリースが終わると、実行は次のタスクを受け取ります。その他のバージョンでは、実行は次のタスクを受け取れないか、受け取ったタスクが毎回失敗します。PHP 3.64.0、Python 2.56.5、Rust 6.9.2 では、拒否されたタスクがグループまたは選択の待機で終わっていた場合、クリーンアップは最初のステップの後で止まります。

猶予が短い[期限によるクリーンアップ](../features/timeouts.md#timeout-cleanup)も、同じように失われることがあります。

クリーンアップが失われた実行を見つけるには、`CooperativeCancellationRequested` イベントがあり、`CooperativeCancellationDelivered` がない、閉じた実行を探します。

## クリーンアップで使えるもの {#cleanup-steps}

キャンセルされた実行のクリーンアップで使えるステップは一部だけです。Server 3.75.0 は、以前のバージョンより多くのステップを受け付けます。

| キャンセルされた実行のクリーンアップ内のステップ | Server 3.75.0 | Server 3.74.0 以前 |
| --- | --- | --- |
| アクティビティ、ローカルアクティビティ、タイマー、副作用 | 使えます | 使えます |
| 要求より前に開始され、実行と一緒にキャンセルされない子ワークフローの待機 | 使えます | 使えます |
| メモ、検索属性、バージョンマーカー、別のワークフローへのシグナル | 使えます | 拒否されます |
| 新しいキャンセルスコープ（シールドされたスコープも含む） | 実行自体のキャンセルが届くまで使えます（[スコープの後のクリーンアップ](#cleanup-around-scope)など） | 拒否されます |
| 新しい子ワークフロー | 拒否されます | 拒否されます |
| 並列グループまたは選択（アクティビティとタイマーの競争など） | 拒否されます | 拒否されます |
| 条件またはシグナルの待機 | 拒否されます | 拒否されます |

**ステップが拒否されると、残りのクリーンアップは失われます。** Server はワークフロータスクの試行をすべて拒否するため、それより後のクリーンアップのステップは実行されません。クリーンアップの時間が過ぎると、Server は実行を `cancelled` として閉じ、クリーンアップの結果は `deadline_expired` になります。

これを避けるには、次のようにします。

- **ステップを順番に実行します。** 使用する SDK がアクティビティを待たずに開始できる場合は、複数を開始してから、それぞれを待機します。グループがなくても同時に実行されます。
- **タイマーと競争させる代わりに、アクティビティにタイムアウトを設定します。**
- **クリーンアップでほかのステップが必要な場合は、実行ではなくスコープをキャンセルします。** [スコープ](#cancellation-scopes)をキャンセルした後は、これらのステップをすべて使えます。処理をスコープ内で行い、シグナルまたは更新のハンドラーからスコープをキャンセルします。その場合、ワークフローが実行を失敗させない限り、実行はキャンセルではなく完了として閉じます。

同じステップは、要求からワークフローの次の待機までの間にも現れることがあります。Server 3.75.0 はそこでもこれらを受け付けます。3.74.0 以前では、メモ、検索属性、バージョンマーカー、別のワークフローへのシグナル、新しいスコープがそこで拒否され、ワークフローがキャンセルを受け取ることはありません。そこでスコープを開くには、Go 1.21.3、Rust 6.9.3、TypeScript 0.4.5 のいずれか、またはそれ以降のバージョンも必要です。PHP と Python ではそのためのアップグレードは不要です。

## スコープを使うときのクリーンアップ {#cleanup-around-scope}

ワークフローが[キャンセルスコープ](#cancellation-scopes)内で待機している間に実行がキャンセルされると、キャンセルが 2 つ届きます。スコープ内の待機は、スコープのキャンセルを受け取ります。スコープの外の次のステップは、実行自体のキャンセルを受け取ります。そのため、どの SDK でも、スコープの後で単にクリーンアップを呼び出すと、その呼び出しは開始前に中断されます。このエラーを捕捉しないと、残りのクリーンアップは実行されません。それでも、実行はクリーンアップの結果 `completed` で閉じます。

クリーンアップの間は、2 つ目のキャンセルを保留します。各例では、出荷がキャンセルされたときに確保済みの在庫を解放します。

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

Go SDK では、2 つ目のキャンセルを保留できません。最初のクリーンアップ呼び出しが、`ScopeID` が空の `*workflow.CancellationError` を返した場合は、同じ呼び出しをもう一度行います。その後のステップは通常どおり実行されます。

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

Worker は `enableCooperativeCancellation: true` を指定して作成し、Worker プロセスを 2 つ以上実行します。PHP の Worker プロセスは一度に 1 つのタスクしか処理しないため、プロセスが 1 つだけでは、アクティビティが終わるまでクリーンアップを開始できません。

デプロイなどで停止されたワーカーは、実行中のアクティビティを先に完了させます。2 回目のシグナル、または上限の `shutdownTimeoutSeconds` に達した場合は、アクティビティをすぐに中断します。その試行は失敗として扱われるため、アクティビティにはリトライポリシーを設定し、繰り返しても安全な処理にしてください。

同じ PHP ワークフローでローカルアクティビティとキャンセルスコープを併用しないでください。実行が止まったままになり、ローカルアクティビティが何度も実行されることがあります。代わりに通常のアクティビティを使ってください。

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

Worker は `capabilities=["cooperative_cancellation"]` を指定して作成します。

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

Worker は `.cooperative_cancellation(true)` を指定してビルドし、クリーンアップの呼び出しの間はシールドのガードを生かしておきます。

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

`cancellationShield()` には TypeScript 0.5.0 以降が必要です。0.4.8 または 0.4.9 では、代わりに[サーガ](../features/sagas.md)でクリーンアップを行います。0.4.5 から 0.4.7 では、スコープ内でキャンセルされた実行が、クリーンアップの時間が過ぎるまで停止したままになることがあります。

</TabItem>
</Tabs>

## 操作のポリシーを選ぶ {#choose-operation-policies}

| ポリシー | 子ワークフロー | リモートアクティビティ | ローカルアクティビティ |
| --- | --- | --- | --- |
| TryCancel | 子のクリーンアップを要求し、親のクリーンアップを続ける | コールバック停止を要求し、ワークフローのクリーンアップを続ける | 監督対象のコールバックを停止し、クリーンアップを続ける |
| WaitCancellationCompleted | 子の記録済み終了結果を待つ | 元のコールバックの永続的な停止受領記録を待つ | 元のコールバックの永続的な停止受領記録が得られるまで待ち合わせる |
| Abandon | 子を独立したまま残す | 元の有限な合計タイムアウトの下でアクティビティを独立したまま残す | 受け入れ前に拒否される |

親を閉じる際のポリシーは別にあります。`RequestCancellation` は、元のキャンセルの系譜と制限付きの期限で協調要求を送ります。`RequestCancel` は従来の即時キャンセル動作を維持します。

協調する各子は、ルート要求 ID とクリーンアップの時間枠を継承します。子の期限は短くできますが、時間枠は拡大できません。放棄した操作は独立した寿命を持ち、そのクリーンアップで待ち合わせる対象から外れます。

## 監督と復旧 {#supervision-and-recovery}

協調する Worker は、アプリケーションのアクティビティハートビートと独立してキャンセルを監視します。PHP は監督対象のコールバックプロセスを使います。Python は非同期と同期のコールバックを監督します。Rust は非同期コールバックの Future を監督します。切り離した処理と下流サービスには、独自のキャンセルと冪等性の動作が必要です。

クリーンアップはキャンセルシールドを使って、永続アクティビティとタイマーを実行できます。[クリーンアップで使えるもの](#cleanup-steps)を参照してください。シールドは元の期限を維持します。Worker が停止した場合、代替 Worker は同じ配信境界と完了済みのクリーンアップ呼び出しをリプレイしてから再開します。期限切れや終了は、残っている実行権限を取り消します。

PHP、Python、Rust、TypeScript の SDK の Saga 補償は自動的にシールドの中で実行されます。

フェンシング済みの古いアクティビティ試行は結果を公開できません。すでに受理された外部副作用には、引き続きアプリケーションの冪等性または整合処理が必要です。

## キャンセルスコープ {#cancellation-scopes}

キャンセルスコープは、アクティビティ、タイマー、子ワークフローをまとめ、実行を続けたままワークフローコードからそれらを一括でキャンセルできるようにします。スコープには、協調する Worker と、`server_capabilities.cancellation_scopes` のバージョン 1 を通知する Server（Native Server 3.58.0 以降）が必要です。SDK は Worker の登録時にこの機能を読み取ります。

:::warning 先にキューのすべての Worker を設定してください

キャンセルスコープを使うワークフローをデプロイする前に、そのタスクキューのすべての Worker を同じ設定にし、協調キャンセルを有効にしてください。スコープを実行できない Worker は、スコープを開くタスクを失敗させ、理由をログに出力します。Server はタスクを再試行し、スコープを実行できる Worker がタスクを受け取ると実行が続きます。

これには Go v1.22.0、PHP 3.65.2、Python 2.57.0、Rust 6.10.0、TypeScript 0.5.2 以降が必要です。Go、PHP、Python、Rust のそれより前のバージョンでは、何も失敗していないのに、ワークフローがそこでエラーを受け取ります。その場合、サガは補償を実行し、エラーハンドラーはエラー用の処理に進みます。

:::

| | Go | PHP | Python | Rust |
| --- | --- | --- | --- | --- |
| スコープを開く | `workflow.WithCancellationScope(ctx, opts, body)` | `$context->cancellationScope($body)` | `yield from ctx.cancellation_scope(body)` | `ctx.cancellation_scope(shield_parent, body)` または `ctx.open_cancellation_scope(shield_parent)` |
| キャンセルする | `scope.Cancel(ctx, workflow.ScopeCancelOptions{Reason: reason})` | `$scope->cancel($reason)` | `yield scope.cancel(reason)` | `scope.cancel(Some(reason))?` |
| シールドする | `workflow.CancellationScopeOptions{Shielded: true}` | `shieldParent: true` | `shield_parent=True` | `shield_parent: true` |
| 待機中の呼び出しが受け取るもの | `ScopeID` が設定された `*workflow.CancellationError` | `ScopedCancellationContext` を伴う `WorkflowCancelled` | `CancellationScopeCancelled` | `Error::CancellationScopeRequested` |

- スコープ内で開始したアクティビティ、タイマー、子ワークフローは、そのスコープのメンバーです。スコープをキャンセルすると、ワークフロータスクの完了時に `request_scope_cancellation` コマンドが記録されます。その時点では何も送出されません。任意のクリーンアップタイムアウトは 1 秒から 1 時間で、既定は 30 秒です。
- 後続のワークフロータスクで、ワークフローが待機しているスコープの呼び出しがキャンセルを受け取ります。Server はスコープのアクティビティとタイマーをフェンスし、各子ワークフローにそのキャンセルポリシーに従ってキャンセルを要求します。`WaitCancellationCompleted` の子は、閉じるまで配信を保留します。スコープの後も処理を続けるには、スコープのキャンセルを捕捉します。
- 履歴は要求とその配信を記録するため、リプレイは同じ呼び出しでキャンセルを送出します。
- スコープはネストできます。スコープをキャンセルすると、シールドされていない内側のスコープにも届きます。シールドされたスコープには、親のキャンセルも実行のキャンセルも届かないため、そのメンバーは完了まで実行されます。
- スコープのキャンセルが配信された後は、そのスコープで新しいステップは開始されません。それ以降のステップは、すぐに同じキャンセルを受け取ります。シールドされたステップは実行されます。そのステップは、キャンセルされていない最も近い外側のスコープ、または実行に属します。そのため、クリーンアップはスコープの後か、シールドの中で行ってください。これには Go v1.22.0、PHP 3.65.2、Python 2.57.0、Rust 6.10.0、TypeScript 0.5.3 以降が必要です。Go、PHP、Python、Rust のそれより前のバージョンでは、このようなステップによって実行が止まったままになることがあります。
- キャンセルを無視してスコープ内でステップを開始し続けるループがあると、1,000 ステップを超えたところでワークフロータスクが失敗します。エラーにはスコープが示されます。
- 実行のキャンセルは、引き続きシールドされていないすべてのスコープに届きます。Server 3.75.0 では、実行のキャンセルが要求された後も、ワークフローがそれを受け取るまではスコープを開けます。シールドされていないスコープは、要求をすぐに引き継ぎます。それより前の Server では、要求後に新しいスコープは開きません。
- スコープは一つの実行に属し、continue-as-new による後続実行はスコープのない状態で始まります。
- Native 3.67.0 以降では、Server が `cancellation_scopes.activity_cancellation_policies` に `abandon` を挙げている場合、Go 1.17.0、PHP 3.62.0、Python 2.54.0、Rust 6.6.0 でスコープ内のアクティビティが `Abandon` を使えます。スコープのキャンセル後も、アクティビティは完了するか schedule-to-close タイムアウトを過ぎるまで実行を続け、その結果は通常どおり記録されます。後でそのアクティビティを待機したときにその結果が返るのは、スコープのキャンセルが配信される前に履歴がその結果を記録していた場合だけです。
- Native 3.63.0 以降では、Go 1.14.0、PHP 3.60.0、Python 2.51.0、Rust 6.4.0 でシグナル待機と条件待機がスコープに参加します。PHP と Python には独立したシグナル待機がないため、参加するのは条件待機だけです。PHP のワークフローは、`signals()` に対する条件でシグナルを待機します。Go 1.13.0 は、Native の準備済みパスでローカルアクティビティもスコープ内で実行します。対応状況は各 SDK のドキュメントを参照してください。
- 更新ハンドラーは、ワークフローが待機しているスコープをキャンセルできます。Go では `workflow.CurrentCancellationScope(ctx).Cancel` で、PHP 3.59.0 以降では `QueryContext::requestScopeCancellation()` で、Python 2.53.0 以降では `ctx.request_scope_cancellation()` で、Rust 6.3.0 以降では `QueryContext::request_scope_cancellation` で行います。

この機能を持たない Server に対してスコープを開くと、`cancellation_scope_execution_not_supported` で失敗し、何も記録されません。ワークフロータスクはそのエラーで失敗し、ワークフローコードはエラーを受け取りません。Go v1.22.0、PHP 3.65.2、Python 2.57.0、Rust 6.10.0 より前のバージョンでは、ワークフローコードがエラーを受け取ります。

制限は SDK ごとに文書化されています。Go では、スコープのメンバーは一度に一つずつ実行され、スコープ内では `Parallel`、`All`、`Select` が拒否されます。PHP では、選択がどのメンバーを組み合わせられるかを Server が決め、`selection_member_pairs` に挙げます。Native 3.67.0 以降の PHP 3.62.0 では、タイマーと子ワークフロー、子のグループ、または条件待機の組み合わせも可能です。Python では、スコープ内の選択は、アクティビティとタイマー、または子ワークフローと条件待機を組み合わせます。Native 3.67.0 以降の Python 2.54.0 では、タイマーと子ワークフロー、子のグループ、または条件待機の組み合わせも可能です。Native 3.63.0 より前では、条件待機はスコープを開く前に行う必要があり、また、選択のメンバーのハンドルはキャンセルを受け取りません。Rust では、PHP と同じく、選択がどのメンバーを組み合わせられるかを Server が決めます。Native 3.67.0 以降の Rust 6.6.0 では、タイマーと子ワークフロー、子のグループ、または条件待機の組み合わせも可能です。[Go ガイド](/docs/polyglot/go#cancellation-scopes)、[PHP](https://php.durable-workflow.com/)、[Python](https://python.durable-workflow.com/)、[Rust](https://rust.durable-workflow.com/) の SDK サイト、各 SDK の README を参照してください。

## カスケードを検査する {#inspect-the-cascade}

実行の診断は `cancellation_cascade` を公開し、ルート要求、参加する実行、アクティビティの試行、ポリシー、停止受領記録、期限、クリーンアップ結果を含みます。CLI と Waterline は同じ情報を表示します。

ライフサイクルは `requested`、`delivered`、`cleaning_up`、`cancelled`、`deadline_expired`、`terminated` を区別します。不完全なビューでは、受領記録の欠落を成功の証拠とせず、検証できない項目を示します。

互換性のない有効な Worker クレームに対する要求は、部分的なキャンセルを記録せず、明示的な機能拒否を返します。登録をアップグレードしても、すでに発行したクレームはアップグレードされません。

## リリースの境界 {#release-boundary}

実行全体への要求、子とアクティビティのポリシー、期限付きのシールドされたクリーンアップ、復旧、カスケードの検査がサポート対象のリリースを構成します。

[キャンセルスコープ](#cancellation-scopes)には、Native Server 3.58.0 以降と、スコープを含む SDK リリース（Go v1.7.0、PHP 3.58.0、Python 2.50.0、Rust 6.1.0 以降）が必要です。

要求、受領記録、機能の正確な構造は[Worker プロトコル仕様](/platform-protocol-specs/worker-protocol-api.openapi.yaml)を参照してください。言語ごとの記述ガイドは [Go ガイド](/docs/polyglot/go)と、[PHP](https://php.durable-workflow.com/)、[Python](https://python.durable-workflow.com/)、[Rust](https://rust.durable-workflow.com/) の SDK サイトにあります。
