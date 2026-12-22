---
sidebar_position: 15
title: バージョニング
description: 実行が開いている間にワークフローコードを変更する方法を、Durable Workflow Server が記録するパッチマーカーとバージョンマーカー、段階的パッチ、バージョン使用状況チェック、互換性のあるワークフローとアクティビティの引数とともに、Go、PHP、Python、Rust、TypeScript の SDK で説明します。
tags:
  - versioning
  - determinism
  - deployments
keywords:
  - ワークフローのバージョニング
  - patched
  - getVersion
---

import Tabs from '@theme/Tabs';
import TabItem from '@theme/TabItem';

# バージョニング {#versioning}

ワークフローは、コードが変わり続ける間も何か月も開いたままになることがあります。Worker は各実行を
その履歴からリプレイするため、新しいコードは、その履歴を記録したコードと同じ永続呼び出しを同じ
順序で行う必要があります。アクティビティ、タイマー、子ワークフロー、待機を追加、削除、並べ替え
する変更は、そのままでは、すでにその地点を過ぎたすべての実行のリプレイを失敗させます。

バージョンマーカーはこれを解決します。実行が初めて変更点に到達すると、どの分岐を通ったかを
記録します。リプレイ時、実行は改めて判断する代わりに記録された選択を読み取るため、古い実行は
古い経路を保ち、新しい実行は新しい経路を通ります。

## Server が記録するもの {#what-the-server-records}

変更点は、`change_id` と、整数値の `version`、`min_supported`、`max_supported` を含む
`record_version_marker` コマンドを送ります。変更 ID が空であるか、バージョンが整数でない場合、
Server はワークフロータスクの完了を拒否します。それ以外の場合は `VersionMarkerRecorded`
イベントを記録します。

どのバージョンを記録するかを決め、それに対してリプレイを確認するのは、Server ではなく Worker です。

- 初めて変更点に到達した実行は、サポートされている最新のバージョンを記録します。
- マーカーを記録した実行は、そのバージョンでリプレイされます。
- 変更点が存在する前にその地点を過ぎた実行にはマーカーがありません。そのような実行は既定の
  バージョン `-1` でリプレイされ、旧分岐が選ばれます。
- 記録されたバージョンがコードのサポート範囲外である場合、その実行のリプレイは失敗します。

論理的な変更ごとに一つの変更 ID を使い、別の変更に再利用しないでください。マーカーはその実行に
属します。continue-as-new で開始した実行は、マーカーのない状態で始まります。

## 変更にパッチを当てる {#patched}

`patched()` は一般的な形式です。新しい実行に対してはバージョン `1` を記録して true を返し、
変更点が存在する前にその地点を過ぎた実行に対しては false を返します。各例では、注文に課金する
前に不正チェックを追加します。

<Tabs groupId="sdk-language">
<TabItem value="go" label="Go" default>

```go
package orders

import (
	dw "go.durable-workflow.com/sdk"
	"go.durable-workflow.com/sdk/workflow"
)

type Order struct {
	ID string
}

var (
	CheckFraud = dw.Activity[Order, bool]("orders.check-fraud")
	Charge     = dw.Activity[Order, string]("orders.charge")
)

func processOrder(ctx workflow.Context, order Order) (string, error) {
	if workflow.Patched(ctx, "orders.fraud-check") {
		if _, err := workflow.CallActivity(ctx, CheckFraud, order); err != nil {
			return "", err
		}
	}
	return workflow.CallActivity(ctx, Charge, order)
}
```

</TabItem>
<TabItem value="php" label="PHP">

```php
<?php

use DurableWorkflow\Attribute\Workflow;
use DurableWorkflow\Worker\WorkflowContext;

final class ProcessOrderWorkflow
{
    #[Workflow('orders.process')]
    public function run(WorkflowContext $context, string $orderId): string
    {
        if ($context->patched('orders.fraud-check')) {
            $context->activity('orders.check-fraud', [$orderId]);
        }

        return $context->activity('orders.charge', [$orderId]);
    }
}
```

</TabItem>
<TabItem value="python" label="Python">

```python
from durable_workflow import workflow


@workflow.defn(name="orders.process")
class ProcessOrder:
    def run(self, ctx, order_id):
        if (yield ctx.patched("orders.fraud-check")):
            yield ctx.schedule_activity("orders.check-fraud", [order_id])
        return (yield ctx.schedule_activity("orders.charge", [order_id]))
```

</TabItem>
<TabItem value="rust" label="Rust">

```rust
use durable_workflow::{json, Worker};

pub fn register(worker: &mut Worker) {
    worker.register_workflow("orders.process", |ctx, input| async move {
        let order_id = input.get(0).cloned().unwrap_or_default();
        if ctx.patched("orders.fraud-check")? {
            ctx.activity("orders.check-fraud", json!([order_id.clone()])).await?;
        }
        ctx.activity("orders.charge", json!([order_id])).await
    });
}
```

</TabItem>
<TabItem value="typescript" label="TypeScript">

```ts title="process-order.ts"
import { defineActivity, defineWorkflow } from '@durable-workflow/sdk/workflow';

const checkFraud = defineActivity<[orderId: string], boolean>('orders.check-fraud');
const charge = defineActivity<[orderId: string], string>('orders.charge');

export const processOrder = defineWorkflow('orders.process', async (ctx, orderId: string) => {
  if (await ctx.patched('orders.fraud-check')) {
    await ctx.activity(checkFraud, orderId);
  }
  return await ctx.activity(charge, orderId);
});
```

</TabItem>
</Tabs>

実行は変更 ID に対する最初の判断を保つため、その実行内で同じ ID を使った後続の呼び出しは
同じ答えを返します。

## 範囲指定のバージョン {#get-version}

変更点が複数のバージョンを経る場合、`getVersion()` はコードがサポートする最も古いバージョンと
最も新しいバージョンを受け取り、実行すべきバージョンを返します。新しい実行は最新のバージョンを
記録し、マーカーのない実行は `-1` を受け取ります。

| SDK | 呼び出し |
| --- | --- |
| Go | `version, err := workflow.GetVersion(ctx, "orders.pricing", workflow.DefaultVersion, 2)` |
| PHP | `$version = $context->getVersion('orders.pricing', -1, 2);` |
| Python | `version = yield ctx.get_version("orders.pricing", -1, 2)` |
| Rust | `let version = ctx.get_version("orders.pricing", -1, 2)?;` |
| TypeScript | `const version = await ctx.getVersion('orders.pricing', DEFAULT_VERSION, 2);` |

返された値で分岐し、最小値から最大値までのすべてのバージョンに分岐を残します。バージョンを
追加するには、最大値を上げてその分岐を追加します。最も古い分岐を削除するには、
[バージョン使用状況チェック](#check-version-usage)でそれを必要とする未完了の実行がないことを
確認した後で、最小値を上げます。その後、記録されたバージョンが新しい最小値より低い実行は
リプレイに失敗します。

## 旧分岐を削除する {#deprecate-patch}

旧分岐を通りうる未完了の実行がなくなったら、旧分岐を削除し、`patched()` の呼び出しを同じ位置で
`deprecatePatch()` に置き換えます。この呼び出しは、マーカーを記録した実行のためにマーカーを
その位置に残し、新しい実行も引き続きマーカーを記録するため、整理の前後どちらの履歴も
リプレイできます。そのマーカーを持つ未完了の実行がなくなったら、呼び出し自体を削除します。

| SDK | 呼び出し |
| --- | --- |
| Go | `workflow.DeprecatePatch(ctx, "orders.fraud-check")` |
| PHP | `$context->deprecatePatch('orders.fraud-check');` |
| Python | `yield ctx.deprecate_patch("orders.fraud-check")` |
| Rust | `ctx.deprecate_patch("orders.fraud-check")?;` |
| TypeScript | `await ctx.deprecatePatch('orders.fraud-check');` |

## 実行が新しいコードに付いていけない場合 {#blocked-run}

Worker が手元のコードで実行をリプレイできないと、その実行は止まります。履歴は残りますが、
古いコードに戻しても、ひとりでに再開することはありません。Waterline には「Replay blocked」と、
コード内の該当箇所が表示されます。

1. 実行をリプレイできるコードをデプロイします。古いコードか、`patched()` の呼び出しを加えた
   新しいコードです。
2. ブロックされた実行ごとに `dw workflow:repair <workflow-id>` を実行します。Server 3.74.0 は、期限付きで待機している実行に対してこれを拒否します。その場合は、代わりにシグナルをもう一度送ってください。

これは、待機の期限が過ぎる前に行ってください。期限が過ぎると、実行がブロックされている間に
シグナルが期限内に届いていても、ワークフローは「タイムアウト」の経路に進みます。

## ローリングデプロイ向けの段階的パッチ {#staged-patches}

ローリングデプロイの間は、古い Worker と新しい Worker が同じキューをポーリングします。単純な
`patched()` の呼び出しでは、最初の新しい Worker が新分岐を記録し、その実行の次のタスクを
受け取った古い Worker はそれをリプレイできません。段階的パッチはこの隙間をなくします。Worker は
自分がリプレイできる変更 ID を宣言し、新しい判断は運用者が変更を有効化するまで旧分岐を保ち、
記録済みのパッチをリプレイできない Worker は、リプレイできる Worker にタスクを引き渡します。

段階的パッチには、`DW_WORKFLOW_TURN_ENROLLMENT=true` を設定した Native Server 3.37.0 以降と、
プロトコル 1.24 の Worker が必要です。Go、PHP、Python、Rust、TypeScript（0.4.0 以降）の Worker は
サポートするパッチ ID を宣言します。[段階的パッチ](../polyglot/staged-patches.md)では、
ライフサイクル（ステージ、ロールアウト、有効化、廃止、削除）、ロールバック、例を説明しています。

## 分岐を廃止する前に未完了の実行を確認する {#check-version-usage}

最小バージョンを上げる前、または `patched()` の旧分岐を削除する前に、まだそれに依存している
未完了の実行を見つけます。一つのワークフロー型、一つの変更 ID、残したい最小バージョンを指定して
問い合わせます。`patched()` の変更点では、最小値に `1` を使います。

未完了の実行はすべて、次の三つの状態のいずれかになります。

- **legacy**（旧）: 最小値より低いバージョンを記録しているため、削除したい分岐を通って
  リプレイされます。
- **current**（現行）: 最小値以上のバージョンを記録しています。
- **unknown**（不明）: この変更 ID のマーカーを記録していない（`marker_absent`）か、履歴が
  利用できない（`history_unavailable`）または無効（`history_invalid`）です。

変更点が存在する前に始まった実行は、マーカーを記録せずに旧分岐でリプレイされるため、legacy では
なく **unknown** として表示されます。まだ変更点に到達していない実行も unknown であり、旧
バージョンを記録する可能性がまだあります。旧経路を通りうる新規開始を止めた後、
**legacy と unknown がどちらも 0** になったときにだけ分岐を廃止してください。

件数は、状態フィルターやページ制限を適用する前のすべての未完了の実行を対象とし、閉じた実行は
含みません。どの SDK がマーカーを記録したかに関係なく、答えは同じです。結果は実行 ID 順に
ページ分割されます。何かを変更した後は、問い合わせをやり直してください。

| 場所 | 方法 |
| --- | --- |
| Waterline | **Version usage** ページ。 |
| CLI | `dw workflow:version-usage <workflow-type> <change-id> --min-version=N`。`--state`、`--limit`、`--namespace`、`--json` も指定できます。 |
| Server API | Server 3.12.0 以降の `GET /api/workflow-version-usage`。この Server は `capabilities.workflow_version_usage` を通知します。 |
| Go | `c.WorkflowVersionUsage(ctx, client.VersionUsageOptions{WorkflowType: "orders.process", ChangeID: "orders.fraud-check", MinVersion: 1})` |
| PHP | `$client->workflowVersionUsage('orders.process', 'orders.fraud-check', 1)` |
| Python | `await client.workflow_version_usage("orders.process", "orders.fraud-check", 1)`（2.56.0 から） |
| Rust | `client.workflow_version_usage(VersionUsageOptions::new("orders.process", "orders.fraud-check", 1)).await?`（6.8.0 から） |
| TypeScript | クライアントメソッドはありません。CLI または Server API を使います。 |

古い Server はこのチェックを利用不可として報告し、空の結果を返すことはありません。このチェックは
ライブの観測結果であり、デプロイを止める仕組みではありません。

## ビルド変更前のリプレイ {#replay-before-changing-builds}

新しいビルドを昇格する前に、代表的な未完了の履歴と最近閉じた履歴を、そのビルドの正確なコードに
対してリプレイします。ロールバックの前には、新しいビルドが書いた履歴を古いビルドに対して
リプレイします。[リプレイテストのゲート](../testing.md#replay-before-deployment)に従ってください。
互換性のあるビルドコホートや定義フィンガープリントは、リプレイの互換性を証明するものでは
ありません。

[Worker のビルド ID ロールアウト](../polyglot/worker-build-id-rollout.md)では、ビルドコホート、
昇格、ドレイン、長く続くチェーンを次の
[continue-as-new](./continue-as-new.md#continue-on-a-promoted-build) で新しいビルドへ移す方法を
説明しています。

## 記録済みのエントリ引数を進化させる {#evolving-recorded-entry-arguments}

実行は開始時に記録された引数を保持し、デプロイによってそれが書き換えられることはありません。
リプレイ時、Worker は記録済みの値を現在のワークフローのエントリポイントに
**ワークフローコードが実行される前に**結び付けるため、本体の中の `patched()` 分岐では互換性のない
シグネチャを救えません。

| エントリの変更 | `[7]` で記録された実行への影響 |
| --- | --- |
| 既定値付きの省略可能な末尾引数を追加する | 古い引数はそのまま結び付き、新しい引数は既定値を受け取ります。 |
| 必須の末尾引数を追加する | 古い実行にはその値がありません。 |
| 先頭側の引数を挿入、削除、並べ替えする | 記録済みの値が誤ったパラメーターに入ります。 |
| 整数から文字列へなど、引数の型を変更する | 記録済みの整数は文字列になりません。 |
| Rust で入力型に必須フィールドを追加する | 記録済みの入力がデコードできません。代わりに省略可能なフィールドか、Serde の既定値を持つフィールドを追加します。 |

追加的で省略可能な末尾引数を使うか、入力の契約が異なる場合は新しいワークフロー型を使うことを
推奨します。永続的な待機の後のコールドリプレイを含め、実際の実行に保存された入力を新しい定義に
対してテストしてください。

[ワークフローの入力を安全に変更する](./changing-workflow-input.md)に、各 SDK のリプレイテストを含む
完全な例があります。

### サービスモードのエントリ保護 {#service-sdk-entry-safeguard}

PHP、Python、Rust の SDK は、ワークフローコードが実行される前に記録済みのエントリ引数を確認
します。互換性のない入力は、`failure_reason: workflow_entry_arguments_mismatch` で
**ワークフロータスク**を失敗させます。Worker は `fail_workflow` を送らないため、**実行**は
入力、履歴、ビルドの固定、期限が変わらないまま開いた状態を保ちます。PHP は必須の位置引数と
その宣言された型を確認します。Python は引数の数と既定値を確認し、型注釈は強制しません。Rust の
型付きアダプターは入力がデコードできることを確認します。Go と TypeScript の SDK はこの理由を
報告しません。

実行のデバッグレスポンスで `latest_workflow_task_failure.reason` を確認し、元の入力を受け付ける
コードに戻してから、[サービスモードのエントリ拒否と復旧](../failures-and-recovery.md#service-entry-recovery)に
従ってください。入力を置き換えたり、履歴を変更したり、期限をリセットしたりしないでください。
結び付けに成功した後に例外を投げるアプリケーションコードは、通常どおり実行を失敗させます。
置き換え用の Worker を安全にルーティングするには、
[エントリ検証の Worker 機能](../polyglot/worker-compatibility-routing.md#definition-fingerprint-evolution)も
使います。

## アクティビティの引数と結果を進化させる {#evolving-activity-arguments-and-results}

アクティビティには保存された契約が二つあります。スケジュール時に記録された引数と、完了時に
記録された結果です。デプロイはどちらも移行しません。保留中の試行やリトライは元の引数を受け取り、
それを取得した Worker（古いビルドの Worker の場合もあります）で実行されます。リプレイ時、
ワークフローコードはアクティビティを再実行せずに記録済みの結果を受け取ります。アクティビティの型と
位置の一致はスキーマの確認ではないため、ペイロードの形が変わると、リプレイエラーなしに
アプリケーションコードが失敗することがあります。

### 省略可能な入力を追加する {#additive-activity-input}

既存の位置引数とその意味を保ち、新しい入力は既定値付きの省略可能な末尾引数（PHP、Python、
TypeScript）または入力構造体の省略可能なフィールド（Go、Rust）として追加します。既定値は欠けている
値を補いますが、互換性のない記録済みの値を変換したり、並べ替えられた引数を修復したりはしません。
アクティビティは冪等に保ってください。リトライはデプロイの後に実行されることがあります。

### フォールバックで古い結果を読み取る {#additive-activity-result}

新しい結果にフィールドが追加される場合でも、ワークフローコードはそのフィールドを持たない古い
記録済みの結果を受け付ける必要があります。既定の通貨など、古いビジネス上の意味を保つ
フォールバックでフィールドを読み取り、クエリを含め、まだリプレイされうるすべての履歴のために
フォールバックを残します。新しい形を出力する書き手より先に、互換性のある読み手をデプロイします。

### 契約が異なる場合は新しい型を使う {#incompatible-activity-contract}

フィールド名の変更、表現の変更、意味の変更の場合は、古いアクティビティ型を登録したまま新しい型を
追加します。切り替えはスケジュールする呼び出しの位置で `patched()` の背後に置き、古い履歴は古い
アクティビティを保ち、新しい実行は新しい型をスケジュールするようにします。アクティビティ内の
分岐では、本体が実行される前に失敗する引数を修正できず、マーカーはすでに履歴にある結果を
書き換えません。

両方のデプロイ境界を実際のパッケージでテストします。古いコードでスケジュールして新しいコードで
アクティビティを実行し、次に古いアクティビティのコードで完了させて新しいワークフローコードで
リプレイします。[シグナルペイロードの進化のレシピ](./signals.md#evolve-a-signal-payload)も
確認してください。

組み込みの Laravel ライブラリでワークフローを実行している場合は、
[Laravel アプリをサービスモードへ移行する](/docs/laravel-adoption/)を参照してください。
