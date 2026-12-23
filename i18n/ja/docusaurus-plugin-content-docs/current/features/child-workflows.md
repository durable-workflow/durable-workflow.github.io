---
sidebar_position: 9
title: 子ワークフロー
description: ワークフローコードから子ワークフローを開始してその結果を待つ方法を、子の識別子、親クローズポリシー、キャンセルポリシーに関する Durable Workflow Server のルールと、Go、PHP、Python、Rust、TypeScript の SDK で説明します。
tags:
  - child-workflows
  - workflows
  - composition
keywords:
  - 子ワークフロー
  - 親クローズポリシー
  - 子のキャンセルポリシー
  - ワークフローの合成
---

import Tabs from '@theme/Tabs';
import TabItem from '@theme/TabItem';

# 子ワークフロー {#child-workflows}

子ワークフローは、別のワークフローが自身のコードから開始するワークフローの実行です。子は
独自のワークフロー ID、実行 ID、履歴、リトライポリシーを持ち、別のタスクキューや別の言語で
実行できます。親はアクティビティを待つのと同じように子の結果を待ち、Server は二つの実行の
間のリンクを保持します。

子ワークフローは、長いプロセスをそれぞれ独自の履歴を持つ部分に分割する場合、別の言語で
書かれた Worker でステップを実行する場合、一つの履歴には大きすぎる作業をファンアウトする
場合に使います。

## Server が記録するもの {#what-the-server-records}

ワークフローコードは `start_child_workflow` コマンドで子を開始します。このコマンドは子の
`workflow_type` を指定して `arguments` を運び、さらに `workflow_id`、`queue`、
`parent_close_policy`、`cancellation_policy`、`retry_policy`、`execution_timeout_seconds`、
`run_timeout_seconds` を追加できます。コマンドを受け付けると、Server は次のことを行います。

- 子のワークフローインスタンスと最初の実行を、親の名前空間に、指定されたキュー上に作成します。
  キューの指定がない場合は親のキュー上に作成します。Worker のビルドに固定された実行の子は、
  その固定を引き継ぎます。
- 親の現在の memo と検索属性を子にコピーします（[後述](#child-metadata-inheritance)を
  参照）。
- 親の履歴に `ChildWorkflowScheduled` と `ChildRunStarted` を記録します。これには子呼び出し
  ID が含まれ、子がリトライしたり continue-as-new したりしても、この呼び出しについては同じ
  ままです。
- 親の実行を示す子の `WorkflowStarted` を記録し、子に最初のワークフロータスクを渡します。

子の実行が閉じると、Server は親の履歴に `ChildRunCompleted`、`ChildRunFailed`、
`ChildRunCancelled`、`ChildRunTerminated` のいずれかを記録し、親にワークフロータスクを
渡すため、親による子の待機が戻ります。子が continue-as-new した場合、親はその最新の実行を
追跡します。失敗した子の実行は、試行回数を使い切るか失敗がリトライ不可になるまで、
`retry_policy` に従って同じ子呼び出しのまま再び開始されます。`execution_timeout_seconds` は
リトライと continue-as-new によるランをまたいだ子の実行全体を、`run_timeout_seconds` は
各ランを制限します。ランタイムアウトは実行タイムアウトを超えられません。名前空間の
ワークフロータイムアウトの最大値は子にも適用されます。

次の場合、Server はワークフロータスクの完了全体を拒否し、そこから何も記録しません。

- 要求された `workflow_id` が 128 文字以下の URL セーフな文字列でない場合、または名前空間内の
  別のワークフローがすでにそれを使っている場合（`409 child_workflow_id_unavailable`）。
  `workflow_id` がなければ、Server が割り当てます。
- ポリシー、タイムアウト、リトライのバックオフが無効な場合。
- 実行がすでに保留中の子の上限（既定は 1,000）に達している場合（
  [構造上の制限](../constraints/structural-limits.md#pending-activities-children-and-timers)を
  参照）。
- 実行がキャンセル要求の後のクリーンアップ中で、クリーンアップのコマンドしか受け付けない場合
  （`422 cancellation_cleanup_command_not_available`。
  [キャンセルと強制終了](./cancel-and-terminate.md#request-cancellation)を参照）。

Server は明示的な ID を `ChildWorkflowScheduled` イベントの `requested_child_id` として記録します。
Python と Rust の SDK はリプレイ時にこれをコードの ID と比較するため、履歴にすでに記録されている子の
ID を追加、削除、変更すると `child_workflow_id_changed` で失敗します。このような変更は
[バージョンチェック](./versioning.md)で保護してください。

### 名前空間の境界 {#namespace-boundary}

子は常に親の名前空間で実行されます。別のワークフロー型、言語、タスクキューを選んでも、
これは変わりません。同じクラスターの別の名前空間で公開された操作を永続的に呼び出すには、
[サービス操作](../polyglot/service-operations.md)を使います。

## 子ワークフローを開始する {#start-a-child-workflow}

各例では、`shipping` タスクキュー上で `shipping.parcel` の子を開始し、親が先に閉じた場合は
それを強制終了し、子の結果を返します。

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

var ShipParcel = dw.Workflow[Order, string]("shipping.parcel")

func fulfilOrder(ctx workflow.Context, order Order) (string, error) {
	return workflow.CallChildWorkflowWithOptions(ctx, ShipParcel, order, workflow.ChildWorkflowOptions{
		WorkflowID:        "parcel-" + order.ID,
		TaskQueue:         "shipping",
		ParentClosePolicy: workflow.ParentCloseTerminate,
	})
}
```

`workflow.ChildWorkflowOptions` は `CancellationPolicy`、
`RetryPolicy`（`*workflow.ChildWorkflowRetryPolicy`）、`ExecutionTimeout`、
`RunTimeout`、`TimeoutCleanup` も受け取ります。`WorkflowID` を指定しない場合は Server が
子の ID を割り当て、`TaskQueue` を指定しない場合は子は親のキューで実行されます。
無効な ID に対しては、何かを送信する前に呼び出しがエラーを返します。また、
`child_workflow_explicit_id` を公開していない Server は、ワークフロータスクを
`child_workflow_explicit_id_unavailable` で失敗させます。`workflow.CallChildWorkflow` は
既定のオプションで子を開始します。Go ドキュメントの
[子ワークフローのオプション](https://go.durable-workflow.com/sdk/workflow/#ChildWorkflowOptions)を参照してください。

</TabItem>
<TabItem value="php" label="PHP">

```php
<?php

use DurableWorkflow\Attribute\Workflow;
use DurableWorkflow\Worker\ParentClosePolicy;
use DurableWorkflow\Worker\WorkflowContext;

final class FulfilOrderWorkflow
{
    #[Workflow('orders.fulfil')]
    public function run(WorkflowContext $context, string $orderId): string
    {
        return $context->childWorkflow('shipping.parcel', [$orderId], [
            'workflow_id' => "parcel-{$orderId}",
            'queue' => 'shipping',
            'parent_close_policy' => ParentClosePolicy::Terminate,
        ]);
    }
}
```

オプションには `cancellation_policy`、`retry_policy`、`execution_timeout_seconds`、
`run_timeout_seconds` も指定できます。`$context->startChildWorkflow()` は同じオプションを
受け取り、開始がコミットされるとすぐに `ChildWorkflowHandle` を返すため、親は
`$handle->await()` を呼び出す前に、子にシグナルを送ったり別の作業をしたりできます。

</TabItem>
<TabItem value="python" label="Python">

```python
from durable_workflow import workflow


@workflow.defn(name="orders.fulfil")
class FulfilOrder:
    def run(self, ctx, order_id):
        return (yield ctx.start_child_workflow(
            "shipping.parcel",
            [order_id],
            workflow_id=f"parcel-{order_id}",
            task_queue="shipping",
            parent_close_policy="terminate",
        ))
```

`start_child_workflow` は `cancellation_policy`、`retry_policy`
（`ChildWorkflowRetryPolicy`）、`execution_timeout_seconds`、`run_timeout_seconds`、
`result_type` も受け取ります。`workflow_id` を指定しない場合は、Server が子の ID を割り当てます。
無効な ID は何かが送信される前に `ValueError` を送出し、`child_workflow_explicit_id` を
公開していない Server では、ワークフロータスクが `child_workflow_explicit_id_unavailable` で失敗します。

</TabItem>
<TabItem value="rust" label="Rust">

```rust
use durable_workflow::{json, ChildWorkflowOptions, ParentClosePolicy, Worker};

pub fn register(worker: &mut Worker) {
    worker.register_workflow("orders.fulfil", |ctx, input| async move {
        let order_id = input[0].as_str().unwrap_or_default().to_string();
        let parcel = ctx
            .start_child_workflow(
                "shipping.parcel",
                ChildWorkflowOptions::new("shipping")
                    .workflow_id(format!("parcel-{order_id}"))
                    .parent_close_policy(ParentClosePolicy::Terminate),
                json!([order_id]),
            )
            .await?;
        Ok(parcel.result)
    });
}
```

`ChildWorkflowOptions` では `cancellation_policy`、`retry_policy`、
`execution_timeout_seconds`、`run_timeout_seconds` も設定できます。`workflow_id` を指定しない場合は、
Server が子の ID を割り当てます。結果には子のワークフロー ID と実行 ID が含まれます。無効な ID は
何かが送信される前に `Error::InvalidChildWorkflowOptions` を返し、`child_workflow_explicit_id` を
公開していない Server では `Error::ChildWorkflowExplicitIdUnavailable` を返し、ワークフロータスクが
失敗します。

</TabItem>
<TabItem value="typescript" label="TypeScript">

```ts title="fulfil-order.ts"
import { defineWorkflow } from '@durable-workflow/sdk/workflow';

export const fulfilOrder = defineWorkflow('orders.fulfil', async (ctx, orderId: string) => {
  return await ctx.child<[string], string>('shipping.parcel', {
    args: [orderId],
    workflowId: `parcel-${orderId}`,
    taskQueue: 'shipping',
    parentClosePolicy: 'terminate',
  });
});
```

`ctx.child()` は、ワークフロー定義またはワイヤー上の名前を受け取ります。オプションには
`cancellationPolicy`、`retryPolicy`、`executionTimeoutSeconds`、`runTimeoutSeconds`、
`timeoutCleanupSeconds` も指定できます。`retryPolicy` を指定した子には Server の
`child_workflow_retry_policy` ケイパビリティが必要で、それがない場合 SDK は何も送信する前に拒否します。
[`ctx.child()`](https://typescript.durable-workflow.com/api/sdk/workflow/WorkflowContext/#child)を参照してください。

</TabItem>
</Tabs>

### SDK ごとの子のオプション {#child-options}

| オプション | Go | PHP | Python | Rust | TypeScript |
| --- | --- | --- | --- | --- | --- |
| 子のワークフロー ID | `WorkflowID` | `workflow_id` | `workflow_id` | `.workflow_id()` | `workflowId` |
| タスクキュー | `TaskQueue` | `queue` | `task_queue` | `ChildWorkflowOptions::new(queue)` | `taskQueue` |
| 親クローズポリシー | `ParentClosePolicy` | `parent_close_policy` | `parent_close_policy` | `.parent_close_policy()` | `parentClosePolicy` |
| キャンセルポリシー | `CancellationPolicy` | `cancellation_policy` | `cancellation_policy` | `.cancellation_policy()` | `cancellationPolicy` |
| リトライポリシー | `RetryPolicy` | `retry_policy` | `retry_policy` | `.retry_policy()` | `retryPolicy` |
| 実行タイムアウトとランタイムアウト | `ExecutionTimeout`、`RunTimeout` | `execution_timeout_seconds`、`run_timeout_seconds` | `execution_timeout_seconds`、`run_timeout_seconds` | `.execution_timeout_seconds()`、`.run_timeout_seconds()` | `executionTimeoutSeconds`、`runTimeoutSeconds` |

Go の期間は秒単位の整数値の `time.Duration` です。

### 子が失敗した場合 {#child-failures}

子が失敗した場合、キャンセルされた場合、強制終了された場合、親の待機はエラーを発生させます。
親はアクティビティの失敗と同じように、それを捕捉して処理できます。

| SDK | エラー |
| --- | --- |
| Go | `*dw.ChildWorkflowError` |
| PHP | `DurableWorkflow\Exception\ChildWorkflowFailed` |
| Python | `ChildWorkflowFailed`。サブクラスとして `ChildWorkflowCancelled` と `ChildWorkflowTerminated` があります |
| Rust | `Error::ChildWorkflowFailed` |
| TypeScript | `ChildWorkflowFailure` |

エラーには子の失敗の型とメッセージが含まれるため、親は、別の言語の子がスローした
`ApplicationFailure` とキャンセルとを区別できます。

## 検索属性と memo {#child-metadata-inheritance}

新しい子の実行は、親の現在の検索属性と memo のコピーを持って開始します。これは子の開始時に
取得されるスナップショットであり、常時連動するリンクではありません。

- 子はコピーされたキーを upsert したり独自のキーを追加したりでき、親の値は変わりません。
- 後から親で行った upsert は子に届きません。
- 子が一度も upsert しないコピー済みの検索属性は、親から継承したものとしてマークされたままです。

そのため、`customer=customer-42` のようなコピー済みの値に対するフィルターは、親と子の両方が
その値を保持している間は両方に一致します。
[親子の一覧フィルター](./search-attributes.md#parent-child-list-filters)を参照してください。

## 親クローズポリシー {#parent-close-policy}

子の親クローズポリシーは、子がまだ開いている間に親の実行が閉じたとき、子に何が起こるかを
決めます。ポリシーは子の呼び出しごとに設定され、その呼び出しとともに記録されます。

| ポリシー | 開いている子に起こること |
| --- | --- |
| `abandon` | 何も起こりません。子はそのまま単独で実行を続けます。これが既定です。 |
| `request_cancellation` | 子は協調的なキャンセル要求を受け取り、クリーンアップできます。親がキャンセル要求によってキャンセルされた場合、この要求には親自身のキャンセル要求が、そのルート ID とクリーンアップの期限とともに使われます。それ以外の場合、Server は親に `ParentCloseCancellationRequested` を記録し、親が閉じた時点から 600 秒を子に与えます。 |
| `request_cancel` | 子はただちにキャンセルされ、`cancelled` として閉じます。そのワークフローコードはクリーンアップを実行しません。 |
| `terminate` | 子はただちに強制終了されます。 |

Server は、親の実行が閉じるたびに、つまり完了、失敗、タイムアウト、キャンセル、強制終了の
いずれの場合にもポリシーを適用します。すでに閉じている子はスキップされます。Server は、
作用した子ごとに親の履歴へ `ParentClosePolicyApplied` を記録し、子がコマンドを拒否した場合は
`ParentClosePolicyFailed` を記録します。適用に失敗しても、親の閉じ方は変わりません。

`request_cancellation` には、子について協調的キャンセルをサポートする Worker が必要です。
[ワークフローをキャンセルする](./cancel-and-terminate.md)を参照してください。通知のように、親に何が
起きても作業を終える必要がある子には `abandon` を使い、親にとってしか役に立たない子には
`request_cancellation` または `terminate` を使います。

### continue-as-new と開いている子 {#continue-as-new-and-open-children}

continue-as-new はワークフローを閉じないため、親クローズポリシーを適用しません。代わりに、
監督している子がまだ開いている間に continue-as-new した実行は、同じトランザクションで
それらの子を新しい実行に引き渡します。

- 各子は、リンク、子呼び出し、期限、親クローズポリシーを保持します。
- チェーンの最後の実行が閉じるとき、その実行が各子のポリシーを適用し、自身の履歴に
  `ParentClosePolicyApplied` または `ParentClosePolicyFailed` を記録します。それより前の、
  すでに閉じた実行には何も追加されません。
- 引き渡された子が失敗した場合も、チェーンのいずれかの実行が監督している間は、記録済みの
  リトライポリシーに従ってリトライされます。
- 新しい実行はこれらの子のハンドルを持たず、子の結果も新しい実行には届きません。次の実行が
  必要とするものは、continue-as-new の引数で渡してください。

[Continue As New](./continue-as-new.md#message-streams-and-children)を参照してください。

## キャンセルポリシー {#child-cancellation-policy}

子のキャンセルポリシーは、親が子を待っている間に、親が協調的にキャンセルされたとき、または
子を含むキャンセルスコープがキャンセルされたときに、子に何が起こるかを決めます。

| ポリシー | 起こること |
| --- | --- |
| `abandon` | 子は実行を続け、親の待機はただちにキャンセルを返します。これが既定です。 |
| `try_cancel` | Server は同じルート要求とクリーンアップの期限のもとで子にキャンセルを求め、親の待機はただちにキャンセルを返します。 |
| `wait_cancellation_completed` | Server は子にキャンセルを求め、子が閉じた後にはじめて親にキャンセルを届けます。 |

`abandon` 以外のポリシーと、親クローズポリシー `request_cancellation` には、協調的キャンセルを
ネゴシエートした Worker が必要です。[ワークフローをキャンセルする](./cancel-and-terminate.md)と
[キャンセルスコープ](./cancel-and-terminate.md#cancellation-scopes)を参照してください。

## 子を並列に実行する {#parallel-children}

どの SDK でも、複数の子、または子とアクティビティを一つの並列グループとして開始して、その
すべてを待つことができ、子をタイマー、シグナル、条件と競わせることもできます。
[並行実行](./concurrency.md)を参照してください。

### 大規模なファンアウトのコスト {#fan-out-cost}

子が閉じるたびに、それは親の履歴に記録され、ワークフロータスクで親を起こします。また、Server は一つの
親の子が閉じる処理を、親の実行に一つずつ適用します。そのため、数百の子へのファンアウトでは、
親は長い履歴をリプレイし、多数の短いワークフロータスクを実行することになり、保留中の子の
既定の上限 1,000 にも近づきます。その規模のファンアウトでは、作業を分割してください。

- **バッチ:** 子のグループを開始し、そのグループを待ってから、次のグループを開始します。
- **ツリー:** 各子に自身の子を開始させ、一つの親が同時に監督する子が数百を超えないようにします。
