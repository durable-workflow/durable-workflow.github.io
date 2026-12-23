---
sidebar_position: 11
title: 障害と復旧
description: Durable Workflow Server がアクティビティの失敗、リトライ、タイムアウト、ワークフロータスクの失敗をどのように記録し、各 SDK がそれをワークフローコードにどう報告するか、そして修復と redrive によってどう復旧するかを説明します。
tags:
  - failures
  - recovery
  - operations
keywords:
  - ワークフローの失敗
  - リトライ不可の例外
  - ワークフローの復旧
  - redrive
  - 修復
---

import Tabs from '@theme/Tabs';
import TabItem from '@theme/TabItem';

# 障害と復旧 {#failures-and-recovery}

失敗を切り分ける前に、実行の契約を念頭に置いてください。

- ワークフロータスクは、コミット済みの履歴をリプレイすることで復旧します。
- アクティビティが再び実行されるのは、リトライポリシーに試行回数が残っている間だけです。
  [ポリシーがなければ試行は 1 回](./defining-workflows/activities.md#options)です。
- リースが期限切れになっても、前の Worker が副作用を実行しなかったことの証明にはなりません。

リトライ、再配信、永続的な結果の背後にある正確な意味論については、
[実行保証と冪等性](./constraints/execution-guarantees.md)を参照してください。

## Server が記録するもの {#what-the-server-records}

Server は失敗を発生した場所によって区別し、種類ごとにランへの影響が異なります。

| 失敗 | Server が記録するもの | ランへの影響 |
| --- | --- | --- |
| アクティビティの試行が失敗し、リトライポリシーが次の試行を許している | `ActivityRetryScheduled` と、バックオフ後の新しい試行 | なし。ワークフローは同じアクティビティを待ち続けます。 |
| 許された最後の試行が失敗した、または失敗がリトライ不可である | 失敗の型、メッセージ、`non_retryable` フラグ、`failure_category` を含む `ActivityFailed` | ワークフローコードが失敗を受け取り、処理できます。 |
| アクティビティがタイムアウトした | `timeout_kind` を含む `ActivityTimedOut` | リトライの後、失敗と同じ扱いになります。 |
| アクティビティの実行中に Worker が失われた | 失敗した試行と同じ。`failure_reason: lease_expired` を含みます | 試行回数が残っていれば、なし。残っていなければ、ワークフローコードが失敗を受け取ります。 |
| ワークフローコードが処理しない例外を投げる、またはエラーを返す | `WorkflowFailed` | ランは `failed` として閉じます。 |
| コードが履歴と一致しなくなったなどの理由で、Worker がワークフロータスクを実行できない | 失敗したワークフロータスク。多くの場合 `replay_blocked` の印が付きます | ランは開いたままです。リプレイできるコードをデプロイしてから、[ランを修復](./features/versioning.md#blocked-run)します。 |
| 実行またはランの期限を過ぎた | `timeout_kind` が `execution_timeout` または `run_timeout` の `WorkflowTimedOut` | ランは `closed_reason: timed_out` で `failed` として閉じます。 |
| 構造上の制限によってランが停止した | 構造上の制限による失敗を含む `WorkflowFailed` | ランは `failed` として閉じます。 |

失敗したランが再び開くことはなく、Server が自らワークフロー全体をリトライすることもありません。
作業を続けるには、失敗したランを [redrive](#redrive) するか、新しいランを開始してください。

## 例外の処理 {#handling-exceptions}

アクティビティの失敗がワークフローコードに届くのは、リトライポリシーを使い切った後か、失敗が
リトライ不可の場合はただちにです。各例は、`orders.charge` アクティビティの失敗を捕捉し、その
ポータブルな型で分岐します。

<Tabs groupId="sdk-language">
<TabItem value="go" label="Go" default>

```go
package orders

import (
	dw "go.durable-workflow.com/sdk"
	"go.durable-workflow.com/sdk/workflow"
)

var Charge = dw.Activity[string, string]("orders.charge")

func chargeOrder(ctx workflow.Context, orderID string) (string, error) {
	receipt, err := workflow.CallActivity(ctx, Charge, orderID)
	if dw.IsApplicationErrorType(err, "payments.card_declined") {
		return "declined", nil
	}
	return receipt, err
}
```

アクティビティの失敗は `*dw.ActivityError` です。その `Cause` はアクティビティが返した
`*dw.ApplicationError` で、`Type`、`Message`、`NonRetryable` フラグ、`Details` を持ちます。
タイムアウトの場合は `TimeoutKind` が設定され、`Causes` は原因チェーンを保持します。子ワークフローの
失敗は `*dw.ChildWorkflowError` です。Go ドキュメントの[エラー](https://go.durable-workflow.com/sdk/#ActivityError)を参照して
ください。

</TabItem>
<TabItem value="php" label="PHP">

```php
<?php

use DurableWorkflow\Attribute\Workflow;
use DurableWorkflow\Exception\ActivityFailed;
use DurableWorkflow\Worker\WorkflowContext;

final class ChargeOrderWorkflow
{
    #[Workflow('orders.charge-order')]
    public function run(WorkflowContext $context, string $orderId): string
    {
        try {
            return $context->activity('orders.charge', [$orderId]);
        } catch (ActivityFailed $failure) {
            if ($failure->failureType === 'payments.card_declined') {
                return 'declined';
            }

            throw $failure;
        }
    }
}
```

アクティビティの失敗は、`activityType`、`failureType`、`nonRetryable`、`causes()` を持つ
`ActivityFailed` です。タイムアウトは、その `ActivityTimeoutKind` を持つ `ActivityTimedOut` です。
子ワークフローの失敗は `ChildWorkflowFailed` です。クライアントの呼び出しは、閉じたランに対しては
`WorkflowFailed`、`WorkflowCancelled`、`WorkflowTerminated`、`WorkflowTimedOut` を、拒否または失敗した
リクエストに対しては `ServerException` または `TransportException` を投げます。

</TabItem>
<TabItem value="python" label="Python">

```python
from durable_workflow import ActivityFailed, workflow


@workflow.defn(name="orders.charge-order")
class ChargeOrder:
    def run(self, ctx, order_id):
        try:
            return (yield ctx.schedule_activity("orders.charge", [order_id]))
        except ActivityFailed as failure:
            if failure.exception_type == "payments.card_declined":
                return "declined"
            raise
```

アクティビティの失敗は、`activity_type`、`exception_type`、`non_retryable`、`failure_category`、
`causes` を持つ `ActivityFailed` です。`ActivityCancelled` と `WorkflowCancelled` は `BaseException`
から派生しているため、広い `except Exception` がキャンセルを握りつぶすことはありません。クライアントの
呼び出しは、失敗したランに対して `WorkflowFailed` を送出します。Python SDK ドキュメントの
[エラー処理](https://python.durable-workflow.com/guides/errors/)を参照してください。

</TabItem>
<TabItem value="rust" label="Rust">

```rust
use durable_workflow::{Error, Worker, json};

pub fn configure(mut worker: Worker) -> Worker {
    worker.register_workflow("orders.charge-order", |ctx, input| async move {
        match ctx.activity("orders.charge", input).await {
            Err(Error::ActivityFailed(failure))
                if failure.exception_type.as_deref() == Some("payments.card_declined") =>
            {
                Ok(json!("declined"))
            }
            result => result,
        }
    });
    worker
}
```

アクティビティの失敗は `Error::ActivityFailed` で、`exception_type`、`non_retryable`、
`timeout_kind`、`failure_category`、`causes()` を持つ `ActivityFailure` を含みます。ワークフローの
閉じた結果は、`Error::WorkflowFailed`、`Error::WorkflowCancelled`、`Error::WorkflowTerminated`、
`Error::WorkflowTimedOut` です。Rust ドキュメントの
[アクティビティの失敗の原因](https://rust.durable-workflow.com/durable_workflow/guide/errors/index.html#tell-the-workflow-the-cause)を参照してください。

</TabItem>
<TabItem value="typescript" label="TypeScript">

```ts title="charge-order.ts"
import { ActivityFailure, defineActivity, defineWorkflow } from '@durable-workflow/sdk/workflow';

const charge = defineActivity<[orderId: string], string>('orders.charge', { startToCloseTimeout: 30 });

export const chargeOrder = defineWorkflow('orders.charge-order', async (ctx, orderId: string) => {
  try {
    return await ctx.activity(charge, orderId);
  } catch (error) {
    if (error instanceof ActivityFailure && error.failureType === 'payments.card_declined') {
      return 'declined';
    }
    throw error;
  }
});
```

アクティビティの失敗は、`activityType`、`failureType`、`nonRetryable`、`details`、`timeoutKind` を
持つ `ActivityFailure` です。子ワークフローの失敗は `ChildWorkflowFailure` で、キャンセルされた
スコープは `CancelledError` を投げます。TypeScript API リファレンスの[`WorkflowFailedError`](https://typescript.durable-workflow.com/api/sdk/client/WorkflowFailedError/)を
参照してください。

</TabItem>
</Tabs>

アクティビティは、リトライ不可のフラグを設定した SDK のアプリケーション失敗を投げることで、失敗を
リトライ不可として報告します。また、ワークフローがアクティビティの `non_retryable_error_types` に
失敗の型を列挙することもできます。各 SDK のアクティビティ側については
[SDK 間で失敗を分類する](./defining-workflows/activities.md#portable-activity-failures)を参照してください。

## アクティビティのリトライ {#activity-retries}

Server は、アクティビティのスケジュール時にスナップショットした各アクティビティのリトライポリシー、
つまり `max_attempts`、試行間の `backoff_seconds`、`non_retryable_error_types` を、アクティビティの
タイムアウトとともに保持します。後のデプロイによって、すでにスケジュールされたアクティビティの
ポリシーが変わることはありません。永続的なリトライの遅延は秒単位の分解能を持ち、リトライは遅延の後に
実行可能になるため、キューのレイテンシや Worker の負荷によって開始が遅れることがあります。各 SDK の
既定値とオプション名については[SDK 間のアクティビティオプション](./defining-workflows/activities.md#options)を
参照してください。

ワークフローとキューをまたいで試行の予算を共有するには、リトライの上限と
[Worker スロットおよびアプリケーションのブレーカー](./polyglot/task-queue-admission.md#retry-load-and-downstream-budgets)を
組み合わせてください。

### アクティビティ実行の識別情報と冪等性 {#activity-execution-identity}

失敗、タイムアウト、Worker の喪失はそれぞれ試行を 1 回使い、Server はリトライポリシーが許す間、次の
試行を開始します。前の試行がすでに作業を終えていることもあり、その報告が遅れて届くこともあります。

- `activity_execution_id` は、リトライをまたいで論理的なアクティビティを識別します。
  [redrive](#redrive) すると、アクティビティには新しい ID が与えられます。外部への作用に対する既定の
  冪等キーとして使ってください。
- `activity_attempt_id` は一回の試行を識別します。下流のシステムが試行を区別しなければならない場合に
  だけ使ってください。
- Server は、置き換えられた試行からの完了または失敗を拒否します。この拒否は、その試行の外部への作用が
  起きなかったことを意味しません。

遅れた完了を調査するときは、どの試行が勝ったかについては Server の履歴を信頼し、手動で何かをリトライ
する前に、冪等キーで外部システムを確認してください。

## ワークフローのタイムアウト {#workflow-timeout-enforcement}

実行タイムアウトまたはランタイムアウトを指定して開始したランは、期限を記録します。実行の期限は
continue-as-new をまたいでワークフロー全体に適用され、ランの期限はランごとに新たに始まります。期限を
過ぎると、Server は一つのトランザクションでランを閉じます。開いているアクティビティとタイマーを
`ActivityCancelled` と `TimerCancelled` でキャンセルし、タイムアウトの失敗と `WorkflowTimedOut`
イベントを記録し、ランを `closed_reason: timed_out` で `failed` に設定し、待機している親に通知します。
期限を過ぎたときにアクティビティやタイマーを待っているランは、Server のメンテナンスパスによって
閉じられます。[タイムアウト](./features/timeouts.md)を参照してください。

## 復旧の手順 {#recovery-process}

まず、ランの永続的なステータスと、失敗しているアクティビティのリトライポリシーを確認します。試行を
使い切ったアクティビティの失敗はすでにワークフローコードに届いており、ワークフローコードがそれを
処理しなかった場合、ランは閉じています。修正をデプロイしても、ランが再び開くことはありません。

ランが待っている間にコードを修正できるのは、そのアクティビティにまだ試行と時間が残っている間だけです。
リトライ可能なアクティビティをまだ待っているランの場合は、次のようにします。

1. ランの履歴と Worker のログから、失敗しているアクティビティとそのエラーを見つけます。
2. 原因を修正し、修正した Worker をデプロイします。
3. 次に実行可能になったリトライを、修正した Worker で実行させます。修復は失われたタスクの配送を
   復旧するものであり、試行を追加するものではありません。
4. 一つの Worker のログ行ではなく、Waterline、履歴のエクスポート、Server API で永続的な結果を確認
   します。

閉じた失敗したランについては、何をするかを決める前に、その履歴を保持し、外部への作用を照合して
ください。捕捉されなかったアクティビティの失敗または構造上の制限によってランが終了し、ワーク
フロー定義が変わっていない場合は [redrive](#redrive) を使い、そうでなければ新しいワークフローを
開始してください。

## 修復 {#repair}

修復は、タスクの配送が失われたランや、ワークフロータスクがブロックされたランを、その履歴を変えずに
復旧します。現在のランには `POST /api/workflows/{workflowId}/repair` を、選択したランには
`POST /api/workflows/{workflowId}/runs/{runId}/repair` を、任意の `request_id` とともに送ります。
開いているランに対して、Server は次のことを行います。

- リプレイがブロックされたワークフロータスクをリトライして、修正した Worker が取得できるようにし、
  `repair_dispatched` を返します。
- ランにタスクが必要な場合はタスクを再びディスパッチし、`repair_dispatched` を返します。
- それ以外の場合は `repair_not_needed` を記録します。

デプロイを元に戻した後は、ブロックされたランを修復してください。ひとりでに再開することはありません。
[実行が新しいコードに付いていけない場合](./features/versioning.md#blocked-run)を参照してください。

閉じたランの修復は `run_not_active` で拒否として記録され、選択したランのルートは、現在のランでない
ランを `409 historical_run_command_rejected` で拒否します。

Server のメンテナンスパスも 1 分ごとに修復を実行します。期限を過ぎたタスクを再びディスパッチし、
期限切れになったワークフロータスクのリースを戻し、期限切れになったアクティビティのリースをリトライ
ポリシーに従って処理し、欠けているワークフロータスクを作成し、期限を過ぎたランを閉じ、アクティビティの
期限を強制します。`GET /api/system/repair` はポリシーと現在の候補を表示し、
`POST /api/system/repair/pass` はパスをすぐに一回実行します。

| インターフェース | 呼び出し |
| --- | --- |
| CLI | `dw workflow:repair <workflow-id>` |
| Go SDK | `handle.Repair(ctx)`（ハンドルが選択したランが対象）。`Outcome` が `client.RepairDispatched` または `client.RepairNotNeeded` の `client.RepairReceipt` を返します |
| PHP SDK | `Client::repairWorkflow($workflowId, $runId)` |
| Python SDK | `await client.repair_workflow(workflow_id)`（現在のランが対象） |
| Rust SDK | `client.repair_workflow(workflow_id)`（現在のランが対象）、`client.repair_workflow_run(workflow_id, run_id)`（選択したランが対象） |
| TypeScript SDK | `handle.repair()`（ハンドルが選択したラン、またはハンドルにラン ID がない場合は現在のランが対象）。`outcome` が `repair_dispatched` または `repair_not_needed` の `RepairReceipt` を返します |

## サービスのエントリの拒否と復旧 {#service-entry-recovery}

Worker が、ランの記録済みの入力をワークフローのパラメーターにデコードできない場合、ワークフロー
コードが実行される前に `workflow_entry_arguments_mismatch` を報告します。Server は、失敗した
ワークフロータスクを `replay_blocked_reason: worker_reported_replay_failure` とともに
`replay_blocked` として保持し、次の試行を作成しません。ランは開いたままで、その入力、履歴、期限は
変わりません。実際に開始したワークフローコードが投げたエラーはこれとは異なり、ランを失敗させることが
あります。

復旧するには次のようにします。

1. `GET /api/workflows/{workflowId}/runs/{runId}/debug` でランを読み取ります。
   `latest_workflow_task_failure.reason` が `workflow_entry_arguments_mismatch` であり、ランがまだ
   開いていることを確認します。
2. 記録済みの引数を受け付けるコードをデプロイします。ワークフロー ID とラン ID、名前空間、キュー、
   ビルドの互換性、履歴、期限はそのままにします。保存された入力を編集してはいけません。
3. 条件を満たす Worker が修正したコードを実行していることを確認します。
   [実行が新しいコードに付いていけない場合](./features/versioning.md#blocked-run)を
   参照してください。
4. 選択したランを[修復](#repair)します。
5. ランが記録済みの入力で再開し、その結果を一度だけ記録することを確認します。新しいコードがまだ入力を
   拒否する場合は、もう一度修復するのではなく、新しい拒否の内容を読んでください。

[実行が新しいコードに付いていけない場合](./features/versioning.md#blocked-run)を参照してください。

## 失敗したランを redrive する {#redrive}

redrive は、失敗したランを、同じワークフローインスタンスの新しいランで続けます。新しいランは、失敗の
前に完了したステップの記録済みの結果を再利用し、ワークフローの残りの部分を再び実行します。原因を
修正した後に使うと、支払いやメールの送信のような完了済みの作業が繰り返されません。

失敗したランは閉じたまま変更されません。後継と呼ばれる新しいランは、次のラン番号を受け取り、
インスタンスの現在のランになります。その `continued_from_run_id` は失敗したランを示し、その
`WorkflowStarted` イベントは `recovery_kind: redrive` と、実行が再開するステップである
`resume_step_sequence` を記録します。

後継は、ワークフローコードを先頭からリプレイします。

- 失敗したランで完了したアクティビティ、ローカルアクティビティ、子ワークフローは、
  リトライの後に完了したものも含め、再実行されずに記録済みの結果を返します。
- 失敗したステップより前の副作用やバージョンマーカーは、記録済みの値を返します。
- 失敗したステップより前に発火した通常のタイマーは発火済みとして記録され、再び待つことはありません。
- ワークフローが待機したシグナルと、ワークフローが捕捉したアクティビティの失敗は、
  記録されたとおりにリプレイされます。
- アクティビティの失敗またはタイムアウトによってランが終了した場合、
  そのアクティビティは新しいアクティビティ実行として再びスケジュールされ、
  ワークフローのリトライポリシーのもとで新たに試行されます。
- 構造上の制限によってランが終了した場合、後継は、ワークフローコードが到達しなかったステップから
  再開します。
- メモと検索属性は、ランの開始時に設定されたものも、
  失敗したステップより前にワークフローコードが書き込んだものも引き継がれます。
- 後継は、失敗したランの実行の期限を引き継ぎます。ランタイムアウトは新たに始まります。
- 再利用された各ステップは `reused_from_run_id` と `reused_recorded_at` を持つため、後継を再び redrive
  でき、各ステップは一度だけ再利用されます。

### redrive を要求する {#request-a-redrive}

`POST /api/workflows/{workflowId}/runs/{runId}/redrive` を、191 文字以内の任意の `request_id` と
ともに送ります。受け付けられた redrive は、後継のラン ID と `resume_step_sequence` を返します。拒否
された redrive は `reason` を返し、何も変更しません。すでに redrive されたランを redrive すると、
既存の後継が返されます。同じインスタンスの以前の redrive で使われた `request_id` は
`request_id_already_used` で拒否されます。CLI では
`dw workflow:redrive <workflow-id> <run-id> --request-id <id>` です。

<Tabs groupId="sdk-language">
<TabItem value="go" label="Go" default>

```go
package orders

import (
	"context"

	"go.durable-workflow.com/sdk/client"
)

func redrive(ctx context.Context, sdk *client.Client, workflowID, failedRunID string) (string, error) {
	failed, err := client.SelectRun[string](sdk, workflowID, failedRunID)
	if err != nil {
		return "", err
	}
	successor, _, err := failed.Redrive(ctx, client.RedriveOptions{RequestID: "incident-42"})
	if err != nil {
		return "", err
	}
	return successor.RunID, nil
}
```

Server はリビジョンで定義を比較するため、ランは `worker.WorkflowRegistrationOptions.Revision` を
指定して登録したワークフローから開始されている必要があり、そのキューの Worker がまだそのリビジョンを
登録している必要があります。Go ドキュメントの [redrive](https://go.durable-workflow.com/sdk/client/#Handle.Redrive) を参照してください。

</TabItem>
<TabItem value="php" label="PHP">

```php
<?php

use DurableWorkflow\Client;

function redrive(Client $client, string $workflowId, string $failedRunId): string
{
    $result = $client->redriveWorkflow($workflowId, $failedRunId, 'incident-42');

    return $result['run_id'];
}
```

PHP Worker は、各ワークフローの定義フィンガープリントを自動的に報告します。

</TabItem>
<TabItem value="python" label="Python">

```python
async def redrive(client, workflow_id, failed_run_id):
    result = await client.redrive_workflow(workflow_id, failed_run_id, request_id="incident-42")
    return result.run_id
```

`handle.redrive(request_id=...)` は、ハンドルが選択しているランを redrive します。Python Worker は、
各ワークフローの定義フィンガープリントを自動的に報告します。

</TabItem>
<TabItem value="rust" label="Rust">

```rust
use durable_workflow::{Client, Result};

pub async fn redrive(client: &Client, workflow_id: &str, failed_run_id: &str) -> Result<String> {
    let result = client
        .redrive_workflow_run(workflow_id, failed_run_id, Some("incident-42"))
        .await?;
    Ok(result.run_id)
}
```

`handle.redrive(request_id)` は、ハンドルが選択しているランを redrive します。redrive したい各
ワークフローに対して `Worker::set_workflow_definition_sources()` を呼び出してください。ソースの
識別情報なしで登録されたワークフローも実行はされますが、Server はその redrive を拒否します。

</TabItem>
<TabItem value="typescript" label="TypeScript">

```ts title="redrive.ts"
import type { Client } from '@durable-workflow/sdk/client';

export async function redrive(client: Client, workflowId: string, failedRunId: string): Promise<string> {
  const receipt = await client.handle(workflowId, failedRunId).redrive({ requestId: 'incident-42' });
  return receipt.runId;
}
```

Server はリビジョンで定義を比較するため、ランは `defineWorkflow(name, run, { revision })` で
定義したワークフローから開始されている必要があり、そのキューの Worker がまだそのリビジョンを
登録している必要があります。リビジョンなしで定義したワークフローも実行はできますが、Server は
その redrive を拒否します。TypeScript API リファレンスの
[`handle.redrive()`](https://typescript.durable-workflow.com/api/sdk/client/WorkflowHandle/#redrive)を参照してください。

</TabItem>
</Tabs>

### 修正したワークフローコードへの redrive {#redrive-corrected-definition}

redrive は、失敗したランと同じワークフロー定義で後継を実行します。ワークフローコードが例外を投げた
場合、同じコードは同じステップで再び例外を投げるため、Server は redrive を
`workflow_code_failure_requires_corrected_definition` で拒否します。ランのキューの Worker が、開始時に
記録されたものとは異なる定義フィンガープリントを報告する場合は、
`workflow_definition_unavailable_or_changed` で拒否します。Server には、変更されたワークフローコードに
redrive するオプションはありません。

アクティビティのコード、設定、下流のシステムを修正してから redrive してください。ワークフローコードの
変更が必要な修正の場合は、失敗したランの履歴を保持し、その作用を照合して、修正したコードで新しい
ワークフローを開始してください。

### 失敗したランを redrive できる条件 {#redrive-eligibility}

Server は、次のすべてに当てはまる場合に redrive を受け付けます。

- ランがインスタンスの現在のランであり、そのステータスが `failed` である。
- ワークフローコードが捕捉しなかったアクティビティの失敗やタイムアウト、
  または構造上の制限によってランが終了した。
  ワークフローコードの失敗やワークフローのタイムアウトは拒否されます。
- 失敗したステップより前のすべてのステップを、後継が記録からリプレイできる。対象は、
  単独または終了した並列グループ内で完了したアクティビティ、ローカルアクティビティ、子ワークフロー、
  ワークフローコードが捕捉したアクティビティの失敗、副作用、バージョンマーカー、メモまたは検索属性の upsert、
  ワークフローが待機したシグナル、発火した通常のタイマーです。
- 失敗したアクティビティが並列グループに属しておらず、ランに親ワークフローがない。
- 実行の期限を過ぎていない。
- 開始時に記録されたワークフロー定義のフィンガープリントが、ランのキューの Worker が報告するものと
  一致する。

拒否は、最初に満たされなかったルールを示します。

| 理由 | 意味 |
| --- | --- |
| `run_not_failed` | ランが `failed` 状態ではありません。 |
| `source_run_not_current` | インスタンスに、より新しいランが存在します。 |
| `workflow_code_failure_requires_corrected_definition` | ワークフローコードが例外を投げたため、同じコードは再び例外を投げます。 |
| `unrecorded_failure_boundary` | ランの失敗が、原因となったアクティビティを示していないため、Server はどのステップを再実行すべきか判断できません。PHP、Rust、TypeScript の SDK は、タイムアウトしたアクティビティを示しません。ローカルアクティビティを示す SDK はありません。 |
| `unsupported_parallel_group` | 失敗したアクティビティが並列グループに属していました。Worker はグループのメンバーをまとめて開始するため、一部のメンバーだけが記録された後継は永久に待ち続けます。また、Go SDK は、失敗したランの終了済みグループをリプレイしません。 |
| `unsupported_history`、`unsupported_timer` | 失敗の前の履歴に、redrive がコピーできないステップがあります。条件の待機、キャンセルされたタイマーやアクティビティ、選択、サービス呼び出し、キャンセルスコープまたは並列グループ内のタイマーです。これらが返す値は、その前後で起きたことに左右されます。PHP と Python の SDK は、条件を使ってシグナルを待機します。 |
| `service_redrive_history_not_qualified` | 失敗の前のステップに、適用された更新が含まれています。更新のハンドラーは二つのステップの間で実行されており、redrive はその位置を保持しません。 |
| `unsupported_child_outcome`、`unsupported_open_child` | 子ワークフローの呼び出しが、失敗、キャンセル、強制終了されたか、まだ開いていました。 |
| `workflow_definition_unavailable_or_changed` | 定義フィンガープリントが記録されていないか、Worker が現在は異なるものを報告しています。 |
| `unsupported_source_metadata`、`unsupported_source_link_or_payload` | ランが別のワークフローの子であり、親はすでにその失敗を受け取っています。二つ目の理由は、ランの入力が外部ペイロードストレージに残っていない場合にも返されます。 |
| `unsupported_pending_signal`、`unsupported_pending_update` | ランが受け付けたシグナルまたは更新を、ワークフローコードがまだ処理していませんでした。後継はそれを引き継げません。 |
| `unsupported_local_activity` | ランに、並列グループまたはキャンセルスコープ内のローカルアクティビティがあります。Go の Worker では、Go SDK が失敗したランのローカルアクティビティをリプレイしないため、ローカルアクティビティはすべて拒否されます。 |
| `external_activity_payload_not_supported`、`external_signal_payload_not_supported`、`external_update_payload_not_supported` | シグナルの引数など、結果以外のペイロードが外部ペイロードストレージにあります。後継がまだ必要としているうちに、保持処理が削除するおそれがあります。 |
| `external_activity_result_not_supported`、`external_side_effect_result_not_supported` | 結果が、Server の管理していない外部ストレージにあります。 |
| `missing_activity_result`、`unavailable_activity_result` | 完了したアクティビティの結果が存在しないか、デコードできないか、外部ペイロードストレージに残っていません。 |
| `unsupported_visibility_metadata` | 後継が再利用しないステップで、ワークフローコードがメモまたは検索属性を書き込みました。 |
| `invalid_activity_retry_history` | リトライされたアクティビティの試行が、一貫した一つのリトライの系列になっていません。 |
| `execution_deadline_elapsed` | 実行の期限を過ぎています。 |
| `redrive_turn_projection_not_qualified` | 後継がリプレイするワークフローのターンを、Server が再構築できません。 |
| `request_id_already_used` | その `request_id` は、インスタンスの別の redrive で使われました。 |
| `invalid_request_id` | `request_id` が 191 文字を超えています。 |
| `already_redriven` | すでに redrive されたランについて、ランの詳細が報告します。そのランへの redrive リクエストは既存の後継を返します。 |
| `run_not_found`、`instance_not_found` | ランまたはインスタンスが名前空間に存在しません。 |

その他の理由は、`invalid_history`、`events_after_failure`、`missing_start`、
`activity_sequence_gap`、`invalid_failed_step` など、想定された形になっていない履歴を報告します。
どのように復旧するかを決める前に、ランの履歴をエクスポートして調べてください。

### ランを redrive できるか確認する {#redrive-check}

ランの describe は `actions` の下に `can_redrive` と `redrive_blocked_reason` を報告し、Waterline の
ランの詳細にもそれが表示されます。これらは redrive が適用するのと同じ確認から得られますが、describe は
フィンガープリントが記録されていることだけを確認します。redrive のリクエストでは、さらにそれを Worker の
現在のフィンガープリントと比較します。

### リリース履歴 {#redrive-earlier-releases}

Native Server 3.7.0 は、開始時のメモと検索属性を後継に引き継ぎ、`can_redrive` を報告します。3.8.0 は
副作用とバージョンマーカーを再利用し、3.11.0 は発火した通常のタイマーを再利用します。3.54.0 からは、
Server がリトライされたアクティビティを再利用するため、失敗したアクティビティがリトライを使い切った
ランも redrive でき、構造上の制限による失敗も受け付けます。
3.74.0 からは、ローカルアクティビティ、子ワークフロー、待機したシグナル、捕捉したアクティビティの失敗、
並列グループ、メモと検索属性の upsert、外部ペイロードストレージの結果も再利用し、
アクティビティのタイムアウトも失敗したステップとして受け付けます。

## ワークフロー単位のリトライ {#workflow-level-retry}

Server は、失敗したワークフローを自らリトライしません。アクティビティのリトライポリシーは一時的な
失敗を適切なレベルで処理し、リプレイは Worker の喪失後にワークフロータスクを復旧し、
[continue-as-new](./features/continue-as-new.md) は長期間動くワークフローを意図的に再開始し、
[修復](#repair)は失われたタスクの配送を復旧し、[redrive](#redrive) は求めに応じて失敗したランを
続けます。アプリケーションにワークフロー単位のリトライが必要な場合は、ワークフローコードで
アクティビティの失敗を処理するか、ワークフローを開始したコードに新しいワークフローを開始させて
ください。

## 失敗レポートの上限 {#failure-report-limits}

SDK は、大きすぎるメッセージやスタックによって Server がレポートを拒否することのないよう、送信する
失敗レポートに上限を設けます。元の型、リトライの判断、試行の識別情報はそのまま保たれます。

### PHP {#php-failure-report-limits}

PHP SDK 3.5.0 以降は、切り詰めの印を含めて、メッセージを UTF-8 で 62 KiB、スタックを 128 KiB、任意の
メタデータの合計を 64 KiB、エンコードされたレポート全体を 1 MiB に制限します。PHP ドキュメントの
[障害レポートのサイズ制限](https://php.durable-workflow.com/build/failures-retries/#bound-failure-diagnostics)を参照してください。

### Python {#python-failure-report-limits}

Python SDK 2.11.0 以降も同じ上限を適用します。Python SDK ドキュメントの
[障害レポートのサイズ制限](https://python.durable-workflow.com/reference/worker/#bounded-failure-reports)を参照してください。

### Rust {#rust-failure-report-limits}

Rust SDK 4.10.1 以降も同じ上限を適用し、より低い転送上限がわかっている場合はそれを適用します。Rust ドキュメントの[上限付きの失敗レポート](https://rust.durable-workflow.com/durable_workflow/guide/errors/index.html#long-error-messages)を参照してください。

## アクティビティの失敗の原因チェーン {#activity-failure-cause-chains}

アクティビティの失敗は原因チェーンを持つことができます。これは最大八つのポータブルな原因を順に並べた
リストで、各原因はアプリケーションが記述した `type` と `message` からなり、直接の原因が先頭に来ます。
たとえば `ledger.limit_exceeded` は、その原因が `ledger.storage_busy` であり、さらにその原因が
`ledger.connection_reset` であることを報告できます。原因を読み取る各 SDK のワークフローコードは同じ
リストを見ることができ、このリストはエクスポート、インポート、コールドリプレイを経ても保たれます。

原因は説明のためのものです。リトライを決めるのは最上位の型、メッセージ、詳細、リトライ不可のフラグで
あり、原因の型を `non_retryable_error_types` に列挙しても効果はありません。送信されるのは型と
メッセージだけで、クラス名、スタックトレース、ソースの位置が送られることはありません。

原因チェーンには、`DW_ACTIVITY_FAILURE_CAUSES_ENABLED=true` を設定した native Server 3.54.0 以降が
必要です。この設定は既定で無効で、`true`、`false`、`1`、`0` を受け付け、それ以外の値では起動を拒否
します。無効の間、Server は原因のリストを無視して何も通知しないため、生成側は原因を送りません。

| SDK | リリース | 生成側 | 読み取り側 |
| --- | --- | --- | --- |
| Go | v1.0.0 以降 | [`dw.FailureCause`](https://go.durable-workflow.com/sdk/#FailureCause) | `ActivityError.Causes` |
| PHP | 3.53.0 以降 | [`FailureCause`](https://php.durable-workflow.com/build/failures-retries/#say-why-an-activity-failed) | `ActivityFailed::causes()` |
| Python | 2.45.0 以降 | [`FailureCause`](https://python.durable-workflow.com/guides/errors/#tell-it-the-cause) | `ActivityFailed.causes` |
| Rust | 5.13.0 以降 | [`FailureCause`](https://rust.durable-workflow.com/durable_workflow/guide/errors/index.html#tell-the-workflow-the-cause) | `ActivityFailure::causes()` |
| TypeScript | 0.6.0 以降 | [`FailureCause`](https://typescript.durable-workflow.com/api/sdk/worker/FailureCause/) | `ActivityFailure.causes` |

### 原因チェーンをロールアウトする {#cause-chain-rollout}

原因チェーンを保持するランは、それを読み取れるワークフロー Worker にだけ渡されます。これらの Worker は
`activity_failure_cause_chain_reader` ケイパビリティを登録します。次の順序でロールアウトしてください。

1. キュー上のすべてのワークフロー Worker を上記の SDK リリースにアップグレードし、それぞれが読み取り側
   として登録されるようにします。
2. `DW_ACTIVITY_FAILURE_CAUSES_ENABLED=true` を設定し、Server を再起動します。
3. 原因を連鎖させるアクティビティのコードをリリースします。

この設定が有効な間、Server は `activity_failure_cause_chain` ケイパビリティを通知し、アクティビティ
Worker はそれを確認した場合にだけ原因を送ります。上限を超えるリストは
`422 invalid_activity_failure_causes` で拒否されます。読み取り側のケイパビリティを持たないワークフロー
Worker がまだいるキューは、`409 activity_failure_causes_reader_unavailable` で拒否します。どちらの拒否
でも失敗は記録されません。その後 SDK は同じ失敗を原因なしでもう一度報告するため、アクティビティの
結果とリトライは変わりません。

後で設定を無効にすると、新しい原因チェーンは止まりますが、すでに保持されているものは残ります。
チェーンを保持するランは、ワークフロータスク、履歴のページ、クエリ、更新の検証について、引き続き
読み取り側の Worker にだけ渡されます。

### 原因を含めてランをエクスポートする {#cause-chain-export}

原因チェーンを保持するランは、ポータブル履歴エンベロープ
`GET /api/workflows/{workflow_id}/runs/{run_id}/history/export?schema=durable-workflow.portable.history-export&schema_version=1`
でのみエクスポートされます。その整合性のチェックサムは原因のテキストも対象とします。各 SDK の
ポータブルエクスポートの呼び出しはこれを要求して検証し、SDK のリプレイヤーはこれを受け付けます。
そのようなランを通常のバンドルとしてエクスポートしようとすると
`409 history_export_portable_envelope_required` で拒否されるため、原因が黙って失われることはありません。
Server がエンベロープを `POST /api/workflows/import/history` でインポートするのは、設定が有効な間だけ
です。

正確な上限、拒否のルール、エンベロープの形式については
[Server の契約](https://github.com/durable-workflow/server/blob/main/docs/contracts/activity-failure-cause-chain.md)を
参照してください。

## 関連ガイド {#related-guides}

- [実行保証と冪等性](./constraints/execution-guarantees.md)
- [テスト](./testing.md)
- [監視](./monitoring.md)
