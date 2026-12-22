---
sidebar_position: 22
title: アクティビティの実行モデル
description: Durable Workflow Server がアクティビティをどのようにスケジュールし、リースし、リトライし、記録するか、そしてローカルアクティビティ、Worker セッション、スティッキー実行が作業の実行場所をどう変えるかを、Go、PHP、Python、Rust、TypeScript の SDK で説明します。
tags:
  - activities
  - workers
  - execution
keywords:
  - アクティビティの実行モデル
  - アクティビティのリース
  - ローカルアクティビティ
  - Worker セッション
  - スティッキー実行
  - タスクのディスパッチ
---

import Tabs from '@theme/Tabs';
import TabItem from '@theme/TabItem';

# アクティビティの実行モデル {#activity-execution-model}

アクティビティは、HTTP 呼び出し、データベースへの書き込み、ファイルのアップロードなど、副作用を
伴う可能性のある作業の単位です。ワークフローコードがそれを要求し、Server がそれを永続的なタスクと
して保持し、Worker がリースのもとでそれを実行します。このページでは、通常のアクティビティが Server
の中をどう進むかをたどり、その後で、アクティビティの作業の実行場所を変える三つの方法、つまり
ローカルアクティビティ、Worker セッション、スティッキー実行について説明します。

## 通常のアクティビティ {#ordinary-activities}

通常のアクティビティは、次の段階を経ます。

1. ワークフローコードがアクティビティを呼び出します。Worker は、アクティビティ型、その引数、任意の
   タスクキュー、タイムアウト、リトライポリシー、キャンセルポリシーを含む `schedule_activity`
   コマンドを返します。
2. ワークフロータスクの完了を受け付けると、Server は `ActivityScheduled` を記録し、指定された
   キュー、またはワークフローのキューにアクティビティタスクを作成します。
3. そのキューをポーリングし、実行のビルドと互換性のある Worker が、タスクを取得します。Server は
   アクティビティタスクのタイムアウト（既定は 300 秒）の間その試行をリースし、`ActivityStarted` を
   記録して、引数、リトライポリシー、期限、アクティビティの識別情報を Worker に送ります。
4. Worker がアクティビティのコードを実行します。[ハートビート](./heartbeats.md)はリースを更新し、
   進捗を報告します。
5. Worker が試行を完了または失敗させます。Server は `ActivityCompleted` または `ActivityFailed` を
   記録し、実行にワークフロータスクを渡すため、ワークフローコードは結果またはエラーとともに再開
   します。

[リトライポリシー](../polyglot/activity-options.md#default-attempts)に試行回数が残っていれば、
リトライ可能な失敗、リースの期限切れ、schedule-to-close 以外のタイムアウトの場合は、代わりに `ActivityRetryScheduled` が
記録され、新しい試行はタスクキューでバックオフの時間が過ぎるのを待ちます。ポリシーがなければ、試行は
1 回だけです。
`ActivityTimedOut` はアクティビティを終わらせるタイムアウトを、`ActivityCancelled` はキャンセルを
記録します。リースが期限切れになった試行や、より新しい試行に置き換えられた試行からの完了や失敗は
拒否されるため、記録される結果は常に一つだけです。

キュー上の互換性のある Worker ならどれでもどの試行でも実行できるため、前の試行がすでに作業を終えた後で、
リトライが別のプロセス、ホスト、ビルドで行われることがあります。そのため、
リトライをまたいで変わらない論理的なアクティビティ実行 ID か、業務キーをキーにして、アクティビティを
冪等にしてください。
[実行保証](../constraints/execution-guarantees.md#activity-execution-is-at-least-once)、
[アクティビティオプション](../polyglot/activity-options.md)、
[タスクのマッチングとディスパッチ](../polyglot/task-matching-dispatch.md)を参照してください。

## アクティビティの作業が実行される場所 {#placement}

Server は、通常のモデルに対する三つの変更を提供しています。それぞれが Server と Worker の間の契約
です。それをサポートしていない Worker は、サポートしている Worker に作業を任せます。また、正しさが
特定のプロセスが動き続けることに依存することはありません。

| プリミティブ | 変わること | Go | PHP | Python | Rust | TypeScript |
| --- | --- | --- | --- | --- | --- | --- |
| [ローカルアクティビティ](./local-activities.md) | アクティビティは、アクティビティタスクなしで、ワークフロータスクの中で、それを保持している Worker 上で実行されます。 | 1.10.0 以降、Worker での明示的な有効化が必要 | 対応 | 対応 | 3.1.0 以降、Worker での明示的な有効化が必要 | 対応。キャンセルスコープとコンビネーターの外側に限ります |
| [Worker セッション](./worker-sessions.md) | 一連の通常のアクティビティが、セッションのリースを保持している一つの Worker 上で実行されます。 | 1.14.0 以降、Worker での明示的な有効化が必要 | 対応 | 対応 | 3.2.0 以降、Worker での明示的な有効化が必要 | 0.4.0 以降、Worker での明示的な有効化が必要 |
| [スティッキー実行](./sticky-execution.md) | Worker が、ワークフロータスクの間、実行のリプレイ状態をメモリに保持します。 | 1.13.0 以降、Worker での明示的な有効化が必要 | 対応 | 明示的に有効化するサイズ上限付きキャッシュ | 明示的に有効化するサイズ上限付きキャッシュ | 0.4.0 以降、既定で有効 |

各 SDK がネゴシエートするケイパビリティについては、
[ポータブルな Worker アフィニティ](../polyglot/portable-worker-affinity.md)の対応表を参照して
ください。

## 通常のアクティビティとローカルアクティビティ {#ordinary-and-local}

各例では、`orders.price` アクティビティを通常のアクティビティとして呼び出し、続いて
`orders.validate` をローカルアクティビティとして呼び出します。ローカルアクティビティは、ワークフローと
同じ Worker に登録されている必要があります。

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
	Price    = dw.Activity[Order, float64]("orders.price")
	Validate = dw.Activity[Order, bool]("orders.validate")
)

func priceOrder(ctx workflow.Context, order Order) (float64, error) {
	price, err := workflow.CallActivity(ctx, Price, order)
	if err != nil {
		return 0, err
	}
	if _, err := workflow.CallLocalActivity(ctx, Validate, order); err != nil {
		return 0, err
	}
	return price, nil
}
```

Worker は `worker.Config{LocalActivities: true}` で明示的に有効にします。
[Go のローカルアクティビティ](../polyglot/go.md#local-activities)を参照してください。

</TabItem>
<TabItem value="php" label="PHP">

```php
<?php

use DurableWorkflow\Attribute\Workflow;
use DurableWorkflow\Worker\WorkflowContext;

final class PriceOrderWorkflow
{
    #[Workflow('orders.price-order')]
    public function run(WorkflowContext $context, string $orderId): float
    {
        $price = $context->activity('orders.price', [$orderId]);
        $context->localActivity('orders.validate', [$orderId]);

        return $price;
    }
}
```

`localActivity()` は、第 3 引数としてリトライとタイムアウトのオプションを受け取りますが、タスク
キューは受け取りません。

</TabItem>
<TabItem value="python" label="Python">

```python
from durable_workflow import workflow


@workflow.defn(name="orders.price-order")
class PriceOrder:
    def run(self, ctx, order_id):
        price = yield ctx.schedule_activity("orders.price", [order_id])
        yield ctx.local_activity("orders.validate", [order_id])
        return price
```

`local_activity()` は、`retry_policy`、`start_to_close_timeout`、`schedule_to_close_timeout`、
`heartbeat_timeout`、`cancellation_policy` を受け取ります。

</TabItem>
<TabItem value="rust" label="Rust">

```rust
use durable_workflow::{json, Worker};

pub fn register(worker: &mut Worker) {
    worker.register_workflow("orders.price-order", |ctx, input| async move {
        let order_id = input.get(0).cloned().unwrap_or_default();
        let price = ctx.activity("orders.price", json!([order_id.clone()])).await?;
        ctx.local_activity("orders.validate", json!([order_id])).await?;
        Ok(price)
    });
}
```

Worker は `.local_activities(true)` で明示的に有効にします。
`local_activity_with_options()` は `LocalActivityOptions` を受け取ります。

</TabItem>
<TabItem value="typescript" label="TypeScript">

```ts title="price-order.ts"
import { defineActivity, defineWorkflow } from '@durable-workflow/sdk/workflow';

const price = defineActivity<[orderId: string], number>('orders.price');
const validate = defineActivity<[orderId: string], boolean>('orders.validate');

export const priceOrder = defineWorkflow('orders.price-order', async (ctx, orderId: string) => {
  const amount = await ctx.activity(price, orderId);
  await ctx.localActivity(validate, orderId);
  return amount;
});
```

ローカルアクティビティには Server の `local_activities` ケイパビリティが必要で、コンビネーターの
外側のルートスコープでしか実行できません。
[TypeScript のローカルアクティビティ](../polyglot/typescript.md#local-activities)を参照してください。

</TabItem>
</Tabs>

## ローカルアクティビティ {#local-activities}

ローカルアクティビティは、ワークフロータスクを保持している Worker 上で、それを保持している間に
実行されます。Worker は、結果と各試行をタスクの完了とともに `record_local_activity` コマンドとして
送り、Server は通常のアクティビティと同じアクティビティイベントを、`execution_mode: local` という
印を付けて記録します。後のワークフロータスクは、アクティビティを再実行せずに、記録済みの結果を
リプレイします。

アクティビティタスクも、タスクキューも、独立したリースもありません。Worker はアクティビティの
実行中にワークフロータスクのリースを更新し、リトライは Worker がタスクを保持している間に待機します。
Worker が完了前にタスクを失った場合、次の Worker がアクティビティを最初から再実行します。
ローカルアクティビティは、検証やキャッシュの読み取りのように、独自のキューや Worker 群を必要と
しない、短く冪等な作業にだけ使ってください。

## Worker セッション {#worker-sessions}

Worker セッションは、GPU、マウントされたボリューム、読み込み済みのモデルなど、そのプロセスに
ローカルなものを再利用しなければならない作業のために、一連の通常のアクティビティを一つの Worker に
固定します。Worker は名前付きのセッションをリースし、ハートビートで更新し、閉じます。Server は
セッションのアクティビティを、そのセッションのリースを保持している Worker にだけ、しかも
`worker_sessions` をサポートしている登録にだけ提供します。

セッション内の各アクティビティは、引き続き、独自のタスク、リース、タイムアウト、リトライ、
イベントを持つ通常のアクティビティです。セッションは、それを実行する Worker を制限するだけです。
[Worker セッション](./worker-sessions.md)を参照してください。

## スティッキー実行 {#sticky-execution}

スティッキー実行は、ワークフロータスクの間、実行のリプレイ状態を Worker のメモリ上で温かいまま
保ちます。ワークフロータスクの完了によって、その実行を一定期間その Worker のものとして確保できます。
ルーティングは変わりません。対象となるどの Worker でも実行の次のタスクを取得でき、取得結果は、
その実行をキャッシュから見つけるべきか、履歴からリプレイすべきかを Worker に伝えます。正しさは常に、
キャッシュミス、再起動、ドレイン、ロールアウトの後の履歴からのリプレイに基づいているため、
ワークフローコードは履歴の外に状態を保持してはいけません。
[スティッキー実行](./sticky-execution.md)を参照してください。

## プリミティブを選ぶ {#choosing-a-primitive}

- 決定的な分岐と計算は、ワークフローコードに置きます。
- ランダムな ID など、リトライ、タイムアウト、ハートビートを必要としない非決定的な値を記録するには、
  [副作用](./side-effects.md)を使います。
- 履歴にアクティビティとして現れるべきだが、キューのルーティングを必要としない、短くリトライ可能な
  作業には、ローカルアクティビティを使います。
- リモート呼び出し、遅い I/O、CPU 負荷の高い作業、専用の Worker 群、またはワークフローの Worker が
  失われても存続しなければならない作業には、通常の[アクティビティ](../defining-workflows/activities.md)を
  使います。
- 複数の通常のアクティビティを同じ Worker で実行しなければならない場合は、Worker セッションを
  使います。
