---
sidebar_position: 10
title: 並行実行
description: アクティビティ、子ワークフロー、タイマーを並列グループで実行する方法や、二つを競わせて最初に終わったほうで続行する方法を、Durable Workflow Server のグループと選択のルール、そして Go、PHP、Python、Rust、TypeScript の SDK で説明します。
tags:
  - concurrency
  - parallel
  - selection
keywords:
  - 並列アクティビティ
  - ファンアウトとファンイン
  - 最初の完了の選択
  - 永続的な競争
---

import Tabs from '@theme/Tabs';
import TabItem from '@theme/TabItem';

# 並行実行 {#concurrency}

ワークフローコードは一つのスレッドで実行されますが、そのコードが行う永続呼び出しは同時に実行
できます。各 SDK には、そのためのコンビネーターが二つあります。

- **並列グループ**は、複数のアクティビティ、子ワークフロー、タイマー、条件待機をまとめて開始し、
  そのすべてが終わったとき、または最初の失敗の時点で再開します。
- **選択**は、そのうちの二つをまとめて開始し、最初に終わったほうで再開します。もう一方は、
  ワークフローコードがそれを待つかキャンセルするまで実行を続けます。

永続呼び出しに対して goroutine、`Promise.all`、`asyncio.gather` などの言語そのものの並行処理を
使うのは、リプレイ安全ではありません。呼び出しが履歴に届く順序がタイミングに依存してしまうためです。
代わりに SDK のコンビネーターを使ってください。TypeScript SDK は、永続呼び出しに対する
`Promise.all` を拒否します。

## Server が記録するもの {#what-the-server-records}

コンビネーターは、自身のすべての呼び出しを、通常の `schedule_activity`、`start_child_workflow`、
`start_timer`、`open_condition_wait` コマンドとして、一回のワークフロータスクの完了で送ります。
各コマンドはグループのメタデータ、つまり `parallel_group_id`、`parallel_group_kind`、
`parallel_group_base_sequence`、`parallel_group_size`、`parallel_group_index` を運び、グループが
入れ子になっている場合は、最も外側のグループから最も内側のグループまでの `parallel_group_path` も
運びます。Server はこのメタデータを各呼び出しのイベントに記録するため、履歴、リプレイ、Waterline は
どの呼び出しがまとまっているかを把握できます。

**並列グループ**について、Server は次のことを行います。

- 新しいグループのすべてのメンバーが同じ完了に含まれていることを求め、グループのメタデータが
  不完全または不整合な場合は、`422 development_parallel_group_unqualified` で完了を拒否します。
- アクティビティ、タイマー、子ワークフロー、条件のメンバー、混合グループ、入れ子のグループを
  受け付けます。
- すべてのメンバーが終わったとき、またはメンバーが失敗したときはグループの失敗ポリシーに従って、
  ワークフローを起こします。

| 失敗ポリシー | メンバーが失敗したとき |
| --- | --- |
| ポリシーなし、または `propagate` | ワークフローは最初に記録された失敗とともに起こされます。他のメンバーは実行を続けます。 |
| `cancel_remaining` | Server は開いているメンバーをキャンセルし、その後で最初の失敗とともにワークフローを起こします。キャンセルポリシーが `abandon` のアクティビティや子ワークフローは、実行を続けます。キャンセルポリシーが `wait_cancellation_completed` のメンバーは、このようなグループに参加できません。 |
| `settle` | ワークフローは、すべてのメンバーに結果が出た時点で起こされ、各メンバーの結果または失敗をメンバー順に受け取ります。 |

明示的なポリシーは `parallel_group_policy` に記録され、グループの識別情報の一部になるため、
リプレイでも保持されます。Server は、そのポリシーを登録した Worker（`parallel_group_policies`）
からのものだけを受け付け、それ以外の場合は完了を拒否します。

**選択**について、Server は次のことを行います。

- `server_capabilities.selection_member_pairs` に列挙された組み合わせ（[後述](#selection-pairs)を
  参照）のうち、ちょうど二つのメンバーだけを受け付け、それ以外の形は
  `422 development_selection_shape_unqualified` で拒否します。
- 成功か失敗かにかかわらず、最初に終わったメンバーについて、実行のロックを保持している間に
  `SelectionResolved` を記録します。後から届いた結果や重複した結果がこれを置き換えることはできず、
  リプレイは記録済みの勝者を使います。
- 敗れたメンバーは実行を続けたままにします。ワークフローコードは後でそれを待つことも、敗れた
  アクティビティやタイマーをキャンセルすることもでき、Server はそのキャンセルを
  `SelectionOperationCancelled` として記録します。

どのメンバーも、実行の保留中のアクティビティ、子、タイマーの上限に数えられます。
[構造上の制限](../constraints/structural-limits.md#pending-activities-children-and-timers)を
参照してください。

## 呼び出しを並列に実行する {#parallel-groups}

各例では、二つの配送業者に同時に配送の見積もりを依頼し、安いほうを返します。

<Tabs groupId="sdk-language">
<TabItem value="go" label="Go" default>

```go
package shipping

import (
	dw "go.durable-workflow.com/sdk"
	"go.durable-workflow.com/sdk/workflow"
)

type QuoteInput struct {
	Carrier string
	OrderID string
}

var Quote = dw.Activity[QuoteInput, float64]("shipping.quote")

func cheapestQuote(ctx workflow.Context, orderID string) (float64, error) {
	quotes, err := workflow.Parallel(ctx,
		func(ctx workflow.Context) (float64, error) {
			return workflow.CallActivity(ctx, Quote, QuoteInput{Carrier: "ups", OrderID: orderID})
		},
		func(ctx workflow.Context) (float64, error) {
			return workflow.CallActivity(ctx, Quote, QuoteInput{Carrier: "dhl", OrderID: orderID})
		},
	)
	if err != nil {
		return 0, err
	}
	return min(quotes[0], quotes[1]), nil
}
```

各ブランチは、ブランチのコンテキストを使って一つの永続呼び出しを行います。アクティビティ、子
ワークフロー、タイマー、条件待機、入れ子の `workflow.Parallel` のいずれかです。条件待機は条件待機
同士でしかグループにできません。`workflow.All` は、準備済みの future に対して同じことを行います。
[Go の並列グループ](https://go.durable-workflow.com/sdk/workflow/#Parallel)を参照してください。

</TabItem>
<TabItem value="php" label="PHP">

```php
<?php

use DurableWorkflow\Attribute\Workflow;
use DurableWorkflow\Worker\WorkflowContext;

final class CheapestQuoteWorkflow
{
    #[Workflow('shipping.cheapest-quote')]
    public function run(WorkflowContext $context, string $orderId): float
    {
        [$ups, $dhl] = $context->all([
            fn () => $context->activity('shipping.quote', ['ups', $orderId]),
            fn () => $context->activity('shipping.quote', ['dhl', $orderId]),
        ]);

        return min($ups, $dhl);
    }
}
```

`all()`（別名 `parallel()`）の中では、各クロージャーの `activity()`、`childWorkflow()`、`sleep()`、
`waitCondition()` の呼び出しは実行されずに取り込まれ、入れ子の `all()` は結果の中でもその形を
保ちます。一つのグループが保持できる呼び出しは最大 1,000 です。

</TabItem>
<TabItem value="python" label="Python">

```python
from durable_workflow import workflow


@workflow.defn(name="shipping.cheapest-quote")
class CheapestQuote:
    def run(self, ctx, order_id):
        ups, dhl = yield [
            ctx.schedule_activity("shipping.quote", ["ups", order_id]),
            ctx.schedule_activity("shipping.quote", ["dhl", order_id]),
        ]
        return min(ups, dhl)
```

コマンドのリストを yield すると、それらを一つのグループとして実行します。入れ子のリストは入れ子の
グループになり、同じ形で結果を返します。
[Python のファンアウト](https://python.durable-workflow.com/guides/workflows/#several-steps-at-once)を参照してください。

</TabItem>
<TabItem value="rust" label="Rust">

```rust
use durable_workflow::{json, ParallelOperation, ParallelResult, Value, Worker};

pub fn register(worker: &mut Worker) {
    worker.register_workflow("shipping.cheapest-quote", |ctx, input| async move {
        let order_id = input.get(0).cloned().unwrap_or_default();
        let quotes = ctx
            .parallel(vec![
                ParallelOperation::activity("shipping.quote", json!(["ups", order_id.clone()])),
                ParallelOperation::activity("shipping.quote", json!(["dhl", order_id])),
            ])
            .await?;
        let cheapest = quotes
            .iter()
            .filter_map(|quote| match quote {
                ParallelResult::Activity(price) => price.as_f64(),
                _ => None,
            })
            .fold(f64::INFINITY, f64::min);
        Ok(Value::from(cheapest))
    });
}
```

`ParallelOperation` には、`child_workflow`、`timer`、`condition`、`group` のコンストラクターも
あります。`ctx.join()` は別名です。失敗すると、失敗したメンバーのパスと完了した兄弟を含む
`Error::ParallelFailed` が返されます。
[Rust の並列グループ](https://rust.durable-workflow.com/durable_workflow/guide/parallel/index.html)を参照してください。

</TabItem>
<TabItem value="typescript" label="TypeScript">

```ts title="cheapest-quote.ts"
import { defineActivity, defineWorkflow } from '@durable-workflow/sdk/workflow';

const quote = defineActivity<[carrier: string, orderId: string], number>('shipping.quote');

export const cheapestQuote = defineWorkflow('shipping.cheapest-quote', async (ctx, orderId: string) => {
  const [ups, dhl] = await ctx.all([ctx.activity(quote, 'ups', orderId), (m) => m.activity(quote, 'dhl', orderId)]);
  return Math.min(ups, dhl);
});
```

メンバーは、同じスコープで行う永続呼び出し、または `m` を通じてちょうど一つの永続呼び出しを行う
ブランチ `(m) => ...` です。二つ目の呼び出しを行うブランチは `group_member_extra_call` で拒否
されます。[`ctx.all()`](https://typescript.durable-workflow.com/api/sdk/workflow/WorkflowContext/#all)を参照してください。

</TabItem>
</Tabs>

### 失敗ポリシーを選ぶ {#failure-policy}

| SDK | `cancel_remaining` | `settle` | Worker の設定 |
| --- | --- | --- | --- |
| Go | `workflow.ParallelWithOptions(ctx, workflow.ParallelOptions{FailurePolicy: workflow.ParallelCancelRemaining}, branches...)` | `workflow.ParallelSettled(ctx, branches...)`。メンバーごとに `workflow.ParallelOutcome` を返します | 不要です。Worker は Server が公開する各ポリシーを登録します。 |
| PHP | `$context->all($calls, failurePolicy: 'cancel_remaining')` | `$context->all($calls, failurePolicy: 'settle')`。メンバーごとに `ParallelOutcome` を返します | 不要です。Worker は三つのポリシーをすべて登録します。 |
| Python | `ctx.parallel(calls, on_failure="cancel_remaining")` | `ctx.parallel(calls, on_failure="settle")`。メンバーごとに `ParallelOutcome` を返します | 不要です。Worker は三つのポリシーをすべて登録します。 |
| Rust | `ctx.parallel_cancel_remaining(calls)` | `ctx.parallel_settled(calls)` | Worker の `.parallel_group_policies([...])` |
| TypeScript | `ctx.all(members, { onFailure: 'cancel_remaining' })` | `ctx.allSettled(members)`。`PromiseSettledResult` の値を返します | 不要です。Worker は三つのポリシーをすべて登録します。 |

Go の `workflow.AllWithOptions` と `workflow.AllSettled` は、準備済みの Future に対して同じ
ポリシーを受け取ります。ポリシーを指定しない Go のグループ、または
`workflow.ParallelPropagate` を指定したグループは、最初の失敗を返し、他のメンバーは
実行を続けたままになります。[Go の失敗ポリシー](https://go.durable-workflow.com/sdk/workflow/#ParallelFailurePolicy)を
参照してください。

## 最初に終わったものを待つ {#selection}

各例では注文を出荷しますが、1 時間で諦めます。出荷のアクティビティをタイマーと競わせ、タイマーが
勝った場合、ワークフローはアクティビティをキャンセルします。

<Tabs groupId="sdk-language">
<TabItem value="go" label="Go" default>

```go
package shipping

import (
	"time"

	dw "go.durable-workflow.com/sdk"
	"go.durable-workflow.com/sdk/workflow"
)

var Ship = dw.Activity[string, string]("shipping.ship")

func shipWithDeadline(ctx workflow.Context, orderID string) (string, error) {
	shipment, err := workflow.PrepareActivity(Ship, orderID)
	if err != nil {
		return "", err
	}
	deadline := workflow.PrepareTimer(time.Hour)
	selection, err := workflow.Select(ctx, shipment, deadline)
	if err != nil {
		return "", err
	}
	if selection.Index() == 1 {
		if err := selection.CancelLosers(); err != nil {
			return "", err
		}
		return "timed out", nil
	}
	return shipment.Get(ctx)
}
```

`Index()` は勝者の位置です。勝者の結果は、その勝者自身の `Get` で読み取ります。`CancelLosers()` は、
敗れたアクティビティまたはタイマーをキャンセルします。
[Go の選択](../polyglot/go.md#selection)を参照してください。

</TabItem>
<TabItem value="php" label="PHP">

```php
<?php

use DurableWorkflow\Attribute\Workflow;
use DurableWorkflow\Worker\WorkflowContext;

final class ShipWithDeadlineWorkflow
{
    #[Workflow('shipping.ship-with-deadline')]
    public function run(WorkflowContext $context, string $orderId): string
    {
        $selected = $context->select([
            'shipped' => fn () => $context->activity('shipping.ship', [$orderId]),
            'deadline' => fn () => $context->sleep(3600),
        ]);

        if ($selected->key === 'deadline') {
            $selected->handles['shipped']->cancel();

            return 'timed out';
        }

        return $selected->result();
    }
}
```

`select()` は、勝者のキー、その結果または失敗、メンバーごとのハンドルを含む `SelectionResult` を
返します。敗者を待つにはそのハンドルで `await()` を、キャンセルするには `cancel()` を呼び出します。

</TabItem>
<TabItem value="python" label="Python">

```python
from durable_workflow import workflow


@workflow.defn(name="shipping.ship-with-deadline")
class ShipWithDeadline:
    def run(self, ctx, order_id):
        selected = yield ctx.select({
            "shipped": ctx.schedule_activity("shipping.ship", [order_id]),
            "deadline": ctx.start_timer(3600),
        })
        if selected.key == "deadline":
            yield selected.handles["shipped"].cancel()
            return "timed out"
        return selected.result()
```

`yield handle.await_result()` は敗者を待ち、`yield handle.cancel()` は敗者をキャンセルします。

</TabItem>
<TabItem value="rust" label="Rust">

```rust
use durable_workflow::{json, ParallelOperation, ParallelResult, SelectionKey, Value, Worker};
use std::time::Duration;

pub fn register(worker: &mut Worker) {
    worker.register_workflow("shipping.ship-with-deadline", |ctx, input| async move {
        let order_id = input.get(0).cloned().unwrap_or_default();
        let selected = ctx
            .select_keyed(vec![
                ("shipped", ParallelOperation::activity("shipping.ship", json!([order_id]))),
                ("deadline", ParallelOperation::timer(Duration::from_secs(3600))),
            ])
            .await?;
        if selected.key == SelectionKey::Name("deadline".to_string()) {
            if let Some(shipment) = selected.handle(&SelectionKey::Name("shipped".to_string())) {
                shipment.cancel().await?;
            }
            return Ok(json!("timed out"));
        }
        match selected.into_result()? {
            ParallelResult::Activity(tracking) => Ok(tracking),
            _ => Ok(Value::Null),
        }
    });
}
```

`handle.await_result()` は敗者を待ち、`handle.cancel()` は敗者をキャンセルします。
[Rust の選択](https://rust.durable-workflow.com/durable_workflow/guide/parallel/index.html#the-first-of-two)を参照してください。

</TabItem>
<TabItem value="typescript" label="TypeScript">

```ts title="ship-with-deadline.ts"
import { defineActivity, defineWorkflow } from '@durable-workflow/sdk/workflow';

const ship = defineActivity<[orderId: string], string>('shipping.ship');

export const shipWithDeadline = defineWorkflow('shipping.ship-with-deadline', async (ctx, orderId: string) => {
  const selection = await ctx.race({ shipped: ctx.activity(ship, orderId), deadline: ctx.sleep(3_600) });
  if (selection.key === 'deadline') {
    await selection.cancelLosers();
    return 'timed out';
  }
  return String(selection.value);
});
```

`ctx.race()` は、最初に終わったメンバーで確定します。`ctx.any()` は、最初に成功したメンバーで確定し、
記録された勝者が失敗していた場合はもう一方のメンバーを待ちます。どちらも、何かを送る前に、その
組み合わせを Server のリストと照合します。

</TabItem>
</Tabs>

### Server が受け付ける組み合わせ {#selection-pairs}

Server は九つの組み合わせを受け付けます。順序はどちらでもかまいません。子グループとは、
一つのメンバーとして使う、子ワークフローの並列グループです。

| 組み合わせ | Go | PHP と Python | Rust | TypeScript |
| --- | --- | --- | --- | --- |
| アクティビティとタイマー | 対応 | 対応 | 対応 | 対応 |
| 子とシグナル | 対応 | 提供されていません | 対応 | 対応 |
| 子と条件 | 対応 | 対応 | 対応 | 対応 |
| 子グループとシグナル | 対応 | 提供されていません | 対応 | 提供されていません |
| 子グループと条件 | 対応 | 対応 | 対応 | 提供されていません |
| 名前の異なる二つのシグナル | 対応 | 提供されていません | 対応 | 対応 |
| 子とタイマー | 対応 | 対応 | 対応 | 対応 |
| 子グループとタイマー | 対応 | 対応 | 対応 | 提供されていません |
| タイマーと条件 | 対応 | 対応 | 対応 | 対応 |

PHP と Python の SDK にはシグナル待機のメンバーがありません。代わりに、シグナルの状態に対する条件を
待ってください。TypeScript のメンバーは単一の永続呼び出しなので、子グループは使えません。Go と
TypeScript は、列挙されていない組み合わせを何かが開始する前に拒否します。PHP、Python、Rust は確認を
Server に任せ、Server が完了を拒否します。

敗れた子、子グループ、シグナル待機は実行を続けます。子はその親クローズポリシーに従い、シグナル待機は
同じシグナルに対する後続の待機が次のシグナルを受け取るまで続きます。

**個別にキャンセルできるのは、敗れたアクティビティまたはタイマーだけです。** 子、子グループ、シグナル待機では、例にあるキャンセルの呼び出しは失敗し、何も送信されません。Python と TypeScript では、ワークフローがエラーを捕捉してもワークフロータスクが失敗し、実行は修正されたコードを待ちます。更新ハンドラーの中では、その更新だけが失敗します。PHP、Python、Rust、TypeScript で子または子グループを停止するには、レースを[スコープ](./cancel-and-terminate.md#cancellation-scopes)の中で実行し、そのスコープをキャンセルしてください。Python と Rust では、その後で敗者のハンドルを待ってください。

期限付きの承認にレースは必要ありません。条件に[制限時間](./condition-waits.md#wait-with-a-time-limit)を設定してください。

### 実行が閉じるときの敗者 {#selection-losers-at-close}

敗れたアクティビティまたはタイマーがまだ開いている間にワークフローコードが完了、失敗、または
continue-as-new すると、Server は同じトランザクションの中で、終端イベントより前にそれをキャンセル
します。アクティビティは `ActivityCancelled` と `cancellation_reason: run_closed` で、タイマーは
`TimerCancelled` でキャンセルされます。終端イベントの後には何も追加されず、キャンセルされた
アクティビティから遅れて届いた結果は拒否されます。ワークフローはこれらのキャンセルを一度も見て
いないため、リプレイはこれらを無視します。ワークフローが敗者の作用を必要とする場合は、ワークフローが戻る前に
敗者を待ってください。

`abandon` キャンセルポリシーでスケジュールされたアクティビティが実行を続けるのは、キャンセル要求の
後に実行が閉じる場合だけです。それ以外の形で実行が閉じる場合は、Server はそのアクティビティも
キャンセルします。開いている子ワークフローは、その
[親クローズポリシー](./child-workflows.md#parent-close-policy)に従います。

## 大規模なファンアウトを制限する {#bounded-fan-out}

グループの呼び出しを同時にいくつ実行するかを制限するヘルパーは、どの SDK にもありません。多数の
項目を処理するには、数百の呼び出しからなるグループを開始してそれを待ち、それから次のグループを
開始するか、各バッチを[子ワークフロー](./child-workflows.md#fan-out-cost)に移します。各グループは
保留中のアクティビティ、子、タイマーの上限に収め、履歴が長くなったら
[Continue As New](./continue-as-new.md)を使ってください。
