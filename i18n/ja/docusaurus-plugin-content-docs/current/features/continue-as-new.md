---
sidebar_position: 14
title: 新しい実行への継続
description: 長時間実行されるワークフローの実行を閉じ、同じワークフローの新しい実行を新しい引数で開始する方法、Durable Workflow Server が引き継ぐもの、履歴の使用量上限を監視する方法を、Go、PHP、Python、Rust、TypeScript の SDK で説明します。
tags:
  - continue-as-new
  - history
  - message-streams
  - workflows
keywords:
  - 新しい実行への継続
  - 長時間実行ワークフロー
  - ワークフロー履歴のサイズ
---

import Tabs from '@theme/Tabs';
import TabItem from '@theme/TabItem';

# 新しい実行への継続 {#continue-as-new}

アクティビティ、タイマー、シグナル、更新はいずれも実行の履歴にイベントを追加し、Worker は
ワークフロータスクのたびに履歴全体をリプレイします。そのため、何週間もループするワークフローや、
際限のないメッセージのストリームを処理するワークフローは、ときどき実行を終え、新しい履歴を持つ
新しい実行で続行するべきです。Continue-as-new はこれを一つのアトミックな手順で行います。
ワークフロー ID は同じままで、現在の実行が閉じ、渡した引数で新しい実行が始まります。

## Server が記録するもの {#what-the-server-records}

Worker は、ワークフロータスクの最後のコマンドとして `continue_as_new` コマンドを返します。
その実行がもうワークフローの現在の実行でない場合、Server はそれを
`409 continue_as_new_run_not_current` で拒否します。それ以外の場合、Server は一つの
トランザクションで次のことを行います。

- 現在の実行をステータス `completed`、クローズ理由 `continued` で閉じ、新しい実行の ID を
  含む `WorkflowContinuedAsNew` を記録します。
- 次の実行番号で次の実行を開始し、`continued_from_run_id` を含む `WorkflowStarted` を
  記録します。コマンドは別のワークフロー型やタスクキューを指定できます。指定しない場合、
  新しい実行は両方を引き継ぎます。引数を指定しない場合、新しい実行は前の実行の引数を
  再利用します。
- メモと検索属性（実行中に行った upsert を含む）、ビジネスキー、可視性ラベル、実行全体の
  期限を引き継ぎ、スケジュールが開始した実行の場合はスケジュールのトリガー記録も引き継ぎます。
  ランの期限は `run_timeout_seconds` から改めて始まります。
- 到着したがまだ適用されていないシグナルと、受理されたがまだ適用されていない更新を、受信順に
  新しい実行へ移します。[メッセージストリーム](./message-streams.md)のカーソルも移るため、
  新しい実行はどのメッセージが消費済みかを把握できます。
- 未完了の子ワークフローを新しい実行に引き渡し、新しい実行がそれらを監督します。
  [Continue-as-new と未完了の子](./child-workflows.md#continue-as-new-and-open-children)を
  参照してください。
- 閉じる実行の未完了のアクティビティと保留中のタイマーをキャンセルし、適用したものの
  完了しなかった更新を閉じます。

各実行はそれぞれ独自の履歴を持ちます。`GET /api/workflows/{workflowId}` は現在の実行を
たどり、実行の一覧にはチェーン全体が表示されます。

## 新しい実行へ継続する {#using-continue-as-new}

各例では、フィードを 1 ページずつ同期します。100 ページ後に現在のカーソルを渡して新しい実行へ
継続するため、どの実行の履歴も数百イベントを超えて大きくなりません。

<Tabs groupId="sdk-language">
<TabItem value="go" label="Go" default>

```go
package feeds

import (
	dw "go.durable-workflow.com/sdk"
	"go.durable-workflow.com/sdk/workflow"
)

type Feed struct {
	Cursor string
}

var FetchPage = dw.Activity[Feed, Feed]("feeds.fetch-page")

func syncFeed(ctx workflow.Context, feed Feed) (string, error) {
	for range 100 {
		next, err := workflow.CallActivity(ctx, FetchPage, feed)
		if err != nil {
			return "", err
		}
		if next.Cursor == "" {
			return "done", nil
		}
		feed = next
	}
	return "", workflow.ContinueAsNew(ctx, feed)
}
```

`workflow.ContinueAsNew` のエラーを返します。次の実行の型、キュー、ビルドを変更するには、
`workflow.ContinueAsNewOptions{WorkflowType, TaskQueue, TargetBuild}` を指定した
`workflow.ContinueAsNewWithOptions` を返します。空のフィールドは現在の実行の型とキューを
引き継ぎます。

</TabItem>
<TabItem value="php" label="PHP">

```php
<?php

use DurableWorkflow\Attribute\Workflow;
use DurableWorkflow\Worker\WorkflowContext;

final class SyncFeedWorkflow
{
    #[Workflow('feeds.sync')]
    public function run(WorkflowContext $context, string $cursor = ''): string
    {
        for ($page = 0; $page < 100; $page++) {
            $cursor = $context->activity('feeds.fetch-page', [$cursor]);

            if ($cursor === '') {
                return 'done';
            }
        }

        $context->continueAsNew([$cursor]);
    }
}
```

`continueAsNew()` から戻ることはありません。名前付き引数 `workflowType`、`taskQueue`、
`targetBuild` は、次の実行の型、キュー、ビルドを上書きします。

</TabItem>
<TabItem value="python" label="Python">

```python
from durable_workflow import workflow


@workflow.defn(name="feeds.sync")
class SyncFeed:
    def run(self, ctx, cursor=""):
        for _ in range(100):
            cursor = yield ctx.schedule_activity("feeds.fetch-page", [cursor])
            if cursor == "":
                return "done"
        return ctx.continue_as_new(cursor)
```

コマンドを return または yield します。キーワード引数 `workflow_type`、`task_queue`、
`target_build` は、次の実行の型、キュー、ビルドを上書きします。

</TabItem>
<TabItem value="rust" label="Rust">

```rust
use durable_workflow::{json, Value, Worker};

pub fn register(worker: &mut Worker) {
    worker.register_workflow("feeds.sync", |ctx, input| async move {
        let mut cursor = input.get(0).and_then(Value::as_str).unwrap_or("").to_owned();
        for _ in 0..100 {
            let next = ctx.activity("feeds.fetch-page", json!([cursor])).await?;
            cursor = next.as_str().unwrap_or("").to_owned();
            if cursor.is_empty() {
                return Ok(json!("done"));
            }
        }
        ctx.continue_as_new(json!([cursor]))
    });
}
```

`ctx.continue_as_new()` の結果を返します。型やキューを変更するには
`continue_as_new_with_options()` を、ビルドを選択するには `continue_as_new_with_target()`
を使います。

</TabItem>
<TabItem value="typescript" label="TypeScript">

```ts title="sync-feed.ts"
import { defineActivity, defineWorkflow } from '@durable-workflow/sdk/workflow';

const fetchPage = defineActivity<[cursor: string], string>('feeds.fetch-page');

export const syncFeed = defineWorkflow('feeds.sync', async (ctx, start: string = '') => {
  let cursor = start;
  for (let page = 0; page < 100; page++) {
    cursor = await ctx.activity(fetchPage, cursor);
    if (cursor === '') {
      return 'done';
    }
  }
  return ctx.continueAsNew([cursor]);
});
```

第 2 引数には `workflowType`、`taskQueue`、`targetBuild` を指定できます。

</TabItem>
</Tabs>

次の実行に必要なものはすべて引数として渡します。継続した実行は、空の履歴とローカル状態なしで
始まります。引数は小さく保ちます。大きな状態は自分のストレージに置き、そのキーを引数に
含めます。

## 昇格したビルドで続行する {#continue-on-a-promoted-build}

継続した実行は、既定では前の実行のビルドの固定を引き継ぎます。Continue-as-new の境界で、
ワークフローは自分の名前空間、キュー、型に対して昇格しているビルドへの移動を求めることが
できます。これにより、長く続くチェーンが古い履歴を新しいコードでリプレイすることなく新しい
コードを取り込めます。Worker と Server は、Worker プロトコル 1.21 で
`continue_as_new_target_build` 機能をネゴシエートしている必要があります。

| SDK | 昇格したビルドを対象にする |
| --- | --- |
| Go | `return "", workflow.ContinueAsNewWithOptions(ctx, workflow.ContinueAsNewOptions{TargetBuild: workflow.ContinueAsNewTargetBuildPromoted}, feed)` |
| PHP | `$context->continueAsNew([$cursor], targetBuild: ContinueAsNewTargetBuild::Promoted)` |
| Python | `return ctx.continue_as_new(cursor, target_build="promoted")` |
| Rust | `ctx.continue_as_new_with_target(ContinueAsNewOptions::new(), ContinueAsNewTarget::Promoted, json!([cursor]))` |
| TypeScript | `return ctx.continueAsNew([cursor], { targetBuild: 'promoted' });` |

昇格したビルドは、渡した引数を受け付ける必要があります。その型を提供する昇格したビルドがない
場合、Server はコマンドを拒否し、現在の実行は開いたままとなり、Worker はワークフロータスクの
リトライ経路を通じて `promoted_build_unavailable` を報告します。
[終わらないワークフロー](../polyglot/worker-build-id-rollout.md#move-a-chain-at-its-next-continuation)を
参照してください。

## 履歴の使用量上限 {#history-budget}

実行は履歴が 10,000 イベントになると先へ進めなくなります。ワークフロータスクがそれより多い
イベントで始まると、Server はそれ以降のステップをすべて拒否し、完了と新しい実行への継続も
拒否します。その実行は、キャンセルするか
`terminate` で終了させるまで開いたままになり、クリーンアップは実行されません。また、履歴が大きいと、
すべてのワークフロータスクの読み込みとリプレイが遅くなります。

実行の詳細は `history_event_count`、`history_size_bytes`、
`history_fan_out`、`history_budget_pressure` を報告します。逼迫度は、4,000 イベント、
4 MiB の履歴、160 のファンアウトのいずれかで `approaching` になり、5,000 イベント、5 MiB、
200 のファンアウトのうち最初に達したもので continue-as-new が推奨されます。Waterline は
逼迫している実行に印を付けます。

Server の推奨は通知にすぎず、実行が継続されるのはワークフローコードがそうしたときだけです。例で示した方法を使って
ください。ワークフローコードで回数を数え、一つの実行が 10,000 イベントを十分に下回るように
選んだ一定回数の後で継続します。

**多くのメッセージを処理するワークフローは、およそ 500 件ごとに新しい実行へ継続してください。**
メッセージごとに複数のイベントが加わります。

| ワークフローがメッセージごとに行うこと | イベント数 |
| --- | --- |
| シグナルを待つ | 4～5 |
| メッセージストリームから読む | 5～6 |
| シグナルハンドラーが実行されるまで、条件と制限時間を付けて待つ | 7 |
| アップデートハンドラーが実行されるまで、条件と制限時間を付けて待つ | 8 |
| さらにアクティビティを呼び出す | さらに 3 |

ワークフローがまだ読んでいないメッセージは、新しい実行に送られます。

Rust SDK は、現在のワークフロータスクに対する Server の数値も公開しています。
`ctx.history_budget()` は、イベント数、サイズ、逼迫度、`continue_as_new_recommended`
フラグを返します。これらの数値はタスク時点の履歴全体を表すため、リプレイ時には前のステップでも
後の合計が見えます。実行の開始時に一度だけ読み取るなど、リプレイで判断が変わりえない時点でのみ
読み取ってください。

Go、PHP、Python、TypeScript の SDK は、
代わりに読み取り値を記録します。いずれも現在のタスクについて同じ数値を返し、それを `durable-workflow.history-budget`
サイドエフェクトとして履歴に記録し、すべてのリプレイで記録済みの値を返します。ループは反復ごとに
イベント数を確認しても、リプレイ時に同じ時点で継続できます。呼び出しごとにイベントが一つ記録され、
読み取り値が記録された位置で別のサイドエフェクトを見つけたリプレイは非決定的として失敗します。

| SDK | 使用量上限の読み取り | 継続する条件 |
| --- | --- | --- |
| Go | `budget, err := workflow.GetHistoryBudget(ctx)` | `budget.EventCount >= 5000` |
| PHP | `$context->historyBudget()` | `eventCount >= 5000` |
| Python | `budget = yield ctx.history_budget()` | `budget.event_count >= 5000` |
| TypeScript | `const budget = await ctx.historyBudget();` | `budget.eventCount >= 5000` |

Go の場合:

```go
budget, err := workflow.GetHistoryBudget(ctx)
if err != nil {
	return "", err
}
if budget.EventCount >= 5000 {
	return "", workflow.ContinueAsNew(ctx, feed)
}
```

`workflow.HistoryBudget` には、ワークフロータスクの開始時点での履歴の `EventCount`、`SizeBytes`、
`FanOut`、その `Pressure`（`workflow.HistoryBudgetOK`、`workflow.HistoryBudgetApproaching`、
`workflow.HistoryBudgetContinueAsNew` のいずれか）、その根拠となる `PressureDimensions`、
`ContinueAsNewRecommended` が含まれます。読み取り値ではない記録済みのサイドエフェクトがあると、
Go のリプレイは `history_budget_record_mismatch` で失敗します。

TypeScript の `HistoryBudget` にも同じ数値があります。`eventCount`、`sizeBytes`、`fanOut`、
`pressure`（`'ok'`、`'approaching'`、`'continue_as_new_recommended'` のいずれか）、
`pressureDimensions`、`continueAsNewRecommended` です。その位置にある記録済みのサイドエフェクトが
使用量上限の読み取り値でない場合、リプレイは非決定的として失敗します。

## メッセージストリームと未完了の子 {#message-streams-and-children}

長く続くアシスタントや人間の入力のループでは、[メッセージストリーム](./message-streams.md)が
continue-as-new をまたいで未消費のメッセージを保持します。未消費のメッセージはカーソルとともに
新しい実行へ移り、消費済みのメッセージは閉じた実行に履歴として残ります。未完了の子は新しい
実行の下で実行を続け、チェーンの最後の実行がそれらの親クローズポリシーを適用します。
