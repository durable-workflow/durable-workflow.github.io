---
sidebar_position: 19
title: タイムアウト
description: ワークフローの実行タイムアウトとランタイムアウト、期限によるクリーンアップ、ワークフロータスクのリース、アクティビティのタイムアウトを、Durable Workflow Server がどう記録して強制するかを、Go、PHP、Python、Rust、TypeScript の SDK の例とともに説明します。
tags:
  - timeouts
  - deadlines
  - activities
keywords:
  - ワークフローの実行タイムアウト
  - ワークフローのランタイムアウト
  - アクティビティのタイムアウト
---

import Tabs from '@theme/Tabs';
import TabItem from '@theme/TabItem';
import SdkSupport from '@site/src/components/SdkSupport';

# タイムアウト {#timeouts}

Server は 3 種類の期限を強制します。

- **ワークフローのタイムアウト**は、ワークフローが動作できる時間を、実行全体または各ランに
  ついて制限します。
- **ワークフロータスクのリース**は、一つの Worker が一つのワークフロータスクを保持できる時間を
  制限します。
- **アクティビティのタイムアウト**は、アクティビティが待機できる時間、実行できる時間、
  ハートビートなしで経過できる時間を制限します。

どの期限も Server の永続的な状態です。期限を設定したプロセスが終了しても期限は有効であり、
SDK や Worker が Server に代わって期限を強制することはありません。

## ワークフローのタイムアウト {#workflow-timeouts}

開始時には、任意のタイムアウトを二つ、整数秒で設定できます。

- **`execution_timeout_seconds`** は、すべてのランにわたるワークフロー全体の上限です。
  Server は実行の期限を開始時に一度だけ計算し、continue-as-new するすべてのランがそれを
  引き継ぎます。
- **`run_timeout_seconds`** は、一つのランの上限です。Server は、continue-as-new の後も含め、
  ランが始まるたびに新しいランの期限を計算します。

Server は各タイムアウトとして 1 から 3,153,600,000 秒までを受け付け、それ以外の値は `422` で
拒否します。タイムアウトがなければ、その種類の期限はランにありません。ただし、名前空間が
`max_workflow_execution_timeout_seconds` または `max_workflow_run_timeout_seconds` を設定して
いる場合は別です。名前空間の最大値は、省略されたタイムアウトを補い、それより大きいタイム
アウトを切り詰めます。その場合、開始のレスポンスと `WorkflowStarted` イベントには、要求値、
最大値、実効値を含む `workflow_timeout_limits` が含まれます。後で名前空間を変更しても、既存の
期限は動きません。describe はタイムアウトと両方の期限を表示します。子ワークフローも開始
オプションで同じ二つのタイムアウトを受け取り、その場合ランタイムアウトは実行タイムアウトを
超えられません。

### 開始時にワークフローのタイムアウトを設定する {#set-workflow-timeouts}

各例は、実行タイムアウト 24 時間、ランタイムアウト 1 時間で `orders.await-payment` を
開始します。

<Tabs groupId="sdk-language">
<TabItem value="go" label="Go" default>

```go
package orders

import (
	"context"
	"time"

	"go.durable-workflow.com/sdk/client"
)

func StartAwaitPayment(ctx context.Context, sdk *client.Client) error {
	_, err := sdk.StartNamed(ctx, "orders.await-payment", client.StartOptions{
		WorkflowID:       "order-42",
		TaskQueue:        "orders",
		ExecutionTimeout: 24 * time.Hour,
		RunTimeout:       time.Hour,
	}, "order-42")
	return err
}
```

各タイムアウトは秒単位の整数の `time.Duration` で、ゼロの場合は未設定のままになります。スケジュールの
`ScheduleAction` は、開始する実行の `ExecutionTimeout` と `RunTimeout` を設定します。
[スケジュール](./schedules.md)を参照してください。

</TabItem>
<TabItem value="php" label="PHP">

```php
<?php

use DurableWorkflow\Client;

function startAwaitPayment(Client $client): void
{
    $client->startWorkflow(
        workflowType: 'orders.await-payment',
        workflowId: 'order-42',
        taskQueue: 'orders',
        input: ['order-42'],
        executionTimeoutSeconds: 86_400,
        runTimeoutSeconds: 3_600,
    );
}
```

</TabItem>
<TabItem value="python" label="Python">

```python
from durable_workflow import Client


async def start_await_payment(client: Client) -> None:
    await client.start_workflow(
        workflow_type="orders.await-payment",
        task_queue="orders",
        workflow_id="order-42",
        input=["order-42"],
        execution_timeout_seconds=86_400,
        run_timeout_seconds=3_600,
    )
```

</TabItem>
<TabItem value="rust" label="Rust">

```rust
use durable_workflow::{json, Client, Result, WorkflowStartOptions};

pub async fn start_await_payment(client: &Client) -> Result<()> {
    client
        .start_workflow_with_options(
            "orders.await-payment",
            "orders",
            "order-42",
            WorkflowStartOptions::new()
                .execution_timeout_seconds(86_400)
                .run_timeout_seconds(3_600),
            json!(["order-42"]),
        )
        .await?;
    Ok(())
}
```

タイムアウトを未設定のままにするには `0` を渡します。ローカルの `WorkflowResultOptions::timeout`
は呼び出し元の待機を止めるだけで、ランは変わりません。

</TabItem>
<TabItem value="typescript" label="TypeScript">

```ts title="start-await-payment.ts"
import { Client } from '@durable-workflow/sdk/client';

export async function startAwaitPayment(client: Client): Promise<void> {
  await client.start('orders.await-payment', {
    workflowId: 'order-42',
    taskQueue: 'orders',
    args: ['order-42'],
    executionTimeoutSeconds: 86_400,
    runTimeoutSeconds: 3_600,
  });
}
```

</TabItem>
</Tabs>

### 期限を過ぎたときに起こること {#timeout-outcome-and-cleanup}

実行またはランの期限を過ぎると、Server は一つのトランザクションでランを閉じます。

- ランの開いているワークフロータスク、開いているアクティビティ（`ActivityCancelled` を記録）、
  保留中のタイマー（`TimerCancelled` を記録）をキャンセルします。
- カテゴリー `timeout` の失敗を記録し、ランのステータスを `failed`、終了理由を `timed_out` に
  設定して、`timeout_kind` が `execution_timeout` または `run_timeout` である終端の
  `WorkflowTimedOut` イベントを追加します。
- 開いている各子ワークフローに親終了ポリシーを適用し、ラン自体が子であれば、その結果を親に
  記録して、親によるそのランの待機を終わらせます。

Server は、その前にワークフローコードを再開しません。Server が期限を強制するとき、ワークフローの
catch ブロック、`finally` ブロック、Saga の補償処理は実行されません。アクティビティの実行を
キャンセルしても、そのアクティビティがすでに行った作用は取り消されないため、アクティビティは
冪等に保ってください。

業務上の期限より前にクリーンアップを行う必要がある場合は、ワークフローコードでより短い永続
タイマーかタイムアウト付きの待機を使ってそこでクリーンアップを実行し、ワークフローの
タイムアウトは最後の安全策として残してください。[Saga](./sagas.md)を参照してください。
安全策の期限までに、アクティビティのリトライと Worker のスケジューリングのための時間を残して
ください。クライアントには、タイムアウトしたランは失敗した結果として見えます。たとえば Rust は、
理由が `execution_timeout` または `run_timeout` の `Error::WorkflowTimedOut` を返します。

## 期限によるクリーンアップ {#timeout-cleanup}

代わりに、`timeout_cleanup_seconds`（1 から 86,400）を指定して開始することで、ランは
タイムアウトの最後の部分をクリーンアップ用に予約できます。この猶予は既存のタイムアウトから
差し引かれ、タイムアウトの後に時間を追加することはありません。

- 開始には実行タイムアウトまたはランタイムアウトが必要で、猶予は設定された各タイムアウトより
  短くなければなりません。`execution_timeout_seconds: 3600` と `timeout_cleanup_seconds: 300` の
  場合、作業には 55 分、クリーンアップには最後の 5 分が割り当てられます。60 秒より十分に長く
  してください。一部の SDK バージョンでは、
  [それより短いクリーンアップが失われることがあります](./cancel-and-terminate.md#cleanup-steps)。
- Server が開始を受け付けるのは、タスクキュー上の稼働中の Worker が `timeout_cleanup`
  ケイパビリティを広告している場合だけです。そうでなければ `422 timeout_cleanup_not_supported`
  で拒否し、何も書き込みません。
- Worker が作業期限を検出すると、Server は `WorkflowTimeoutCleanupStarted` を記録し、
  ワークフローは次の未解決の永続待機で、その SDK の協調キャンセルの割り込みを原因 `timeout`
  付きで受け取ります。その後、ワークフローコードはキャンセルシールドの中で補償処理を実行
  できます。
- ランは引き続き、終了理由 `timed_out` の `failed` として、終端の `WorkflowTimedOut` とともに
  閉じます。そのイベントの `timeout_cleanup` オブジェクトと、describe の `run.timeout_cleanup`
  が、クリーンアップの結果を記録します。結果は `completed`、`failed`、`expired`（クリーン
  アップが終わる前にタイムアウト自体が経過した）、`preempted`（即時のキャンセルまたは強制終了
  によって中断された）のいずれかです。

`completed` は、ワークフローコードがクリーンアップ期限より前に戻ったか、割り込みを再スロー
したことを意味します。クリーンアップコードが実行されたことを証明するものではありません。
ワークフローがブロックしていた待機がすでに解決済みだった場合、コードは割り込みを受け取らずに
戻ることがあります。補償処理は冪等にし、作業期限の後に戻りうるすべての経路で実行してください。

Worker は、協調キャンセルが有効なときに `timeout_cleanup` を広告します。対象は Go SDK 1.20.0
以降、PHP SDK 3.32.0 以降、Python SDK 2.24.0 以降、Rust SDK 4.25.0 以降です。ワークフローを実行する
TypeScript SDK 0.3.0 以降の Worker は、オプトインなしでこれを広告します。受け付け時の確認は、キュー上の稼働中の Worker のうち少なくとも一つが対応している
ことだけなので、`timeout_cleanup_seconds` を指定したランをキューで開始する前に、そのキューの
すべての Worker をアップグレードしてください。

五つの SDK すべてが、開始、シグナル付き開始、子の開始でこの猶予を設定します：<SdkSupport feature="timeout_cleanup_on_start" />。いずれも
送信前に猶予を確認し、`422` の拒否をそれぞれ独自のエラーで報告します。

| SDK | 開始とシグナル付き開始 | 子 | `422` の拒否 |
| --- | --- | --- | --- |
| Go | `client.Start`、`StartNamed`、`client.SignalWithStart` の `client.StartOptions.TimeoutCleanup` | `workflow.ChildWorkflowOptions.TimeoutCleanup` | `Code` が `timeout_cleanup_not_supported` である `*client.Error` |
| PHP | `startWorkflow()` と `signalWithStart()` の `timeoutCleanupSeconds` | 子の `timeout_cleanup_seconds` オプション | `TimeoutCleanupNotSupported` |
| Python | `start_workflow()`、`signal_with_start()`、`prepare_signal_with_start()` の `timeout_cleanup_seconds=` | `ctx.start_child_workflow(..., timeout_cleanup_seconds=...)` | `TimeoutCleanupNotSupported`（`task_queue` 付き） |
| Rust | `WorkflowStartOptions::timeout_cleanup_seconds` | `ChildWorkflowOptions::timeout_cleanup_seconds` | `Error::TimeoutCleanupNotSupported`（タスクキュー付き） |
| TypeScript | `client.start()` と `client.signalWithStart()` の `timeoutCleanupSeconds` | `ctx.child()` の `timeoutCleanupSeconds` オプション | `TimeoutCleanupNotSupportedError`（`taskQueue` 付き） |

Go では、ワークフローの待機は、`Cause` が `workflow.CancellationTimeout` である
`*workflow.CancellationError` を返します。

```go
_, err := sdk.StartNamed(ctx, "orders.await-payment", client.StartOptions{
	WorkflowID:     "order-42",
	TaskQueue:      "orders",
	RunTimeout:     time.Hour,
	TimeoutCleanup: 5 * time.Minute,
}, "order-42")

// In the workflow:
err := workflow.Sleep(ctx, 24*time.Hour)
var cancelled *workflow.CancellationError
if errors.As(err, &cancelled) && cancelled.Cause == workflow.CancellationTimeout {
	_, _ = workflow.CallActivity(ctx, ReleaseHold, orderID)
	return "", err
}
```

Server が `timeout_cleanup` を広告していない場合、Go クライアントはこの猶予を
`timeout_cleanup_unavailable` でも拒否します。Go ドキュメントの
[開始オプション](https://go.durable-workflow.com/sdk/client/#StartOptions)を参照してください。
PHP については[タイムアウト時のクリーンアップと履歴の使用量上限](https://php.durable-workflow.com/build/failures-retries/#reserve-cleanup-time-before-a-timeout)を参照してください。
TypeScript では、ワークフローの await は、`cancellationCause` が `'timeout'` である
`CancelledError` で reject されます。TypeScript API リファレンスの
[`timeoutCleanupSeconds`](https://typescript.durable-workflow.com/api/sdk/client/StartWorkflowOptions/#timeoutcleanupseconds)を参照してください。

## ワークフロータスクのリース {#workflow-task-lease}

ワークフロータスクは Worker の 1 回のターンです。Worker は履歴をリプレイしてコマンドを返します。
ワークフロー全体ではなく、タイマー、アクティビティ、シグナルを待つ間はワークフロータスクを
保持しません。Server は各ワークフロータスクを、`DW_WORKFLOW_TASK_TIMEOUT` 秒（既定で 60）の間、
一つの Worker にリースします。[Server 設定リファレンス](../polyglot/server-config-reference.md)を
参照してください。

### ワークフロータスクのハートビート {#workflow-task-heartbeats}

Worker は、長いワークフロータスクを
`POST /api/worker/workflow-tasks/{task_id}/heartbeat` で更新します。Server は更新する前に
タスク、試行、リースの所有者を確認し、更新によってラン、実行、アクティビティの期限が動くことは
ありません。Worker 登録のハートビートは Worker の登録を新しく保ちますが、タスクのリースは
更新しません。また、アクティビティのハートビートはアクティビティの進捗を報告するだけです。
ワークフローコードは短く保ち、遅い IO や計算はアクティビティに置いてください。

### リースの期限切れ {#workflow-task-lease-expiry}

Worker がタスクを完了する前にリースが期限切れになると、Server の修復処理がクレームを解除して
タスクを再び提供するため、別の Worker が履歴をリプレイして続行できます。古い Worker の完了は、
そのクレームがなくなった時点で拒否されます。期限切れによって古いプロセスが止まることはなく、
閉じたランが再び開かれたり、業務上のリトライが追加されたり、期限がリセットされたりすることも
ありません。

## アクティビティのタイムアウト {#activity-timeouts}

各 `schedule_activity` コマンドは、1 以上の整数秒で四つのタイムアウトを運べます。Server は
それらをアクティビティとともに記録し、自ら強制します。

| タイムアウト | 制限する範囲 | 期限切れ時 |
| --- | --- | --- |
| Schedule-to-start | スケジュールされた時点、またはリトライが利用可能になった時点から、Worker が試行をクレームするまでの時間。 | 試行回数が残っていればリトライします。 |
| Start-to-close | クレームから結果までの一回の試行。各試行に新しい期限が与えられます。 | 試行回数が残っていればリトライします。 |
| Schedule-to-close | すべての試行にわたるアクティビティ全体。一度だけ設定され、リセットされません。 | 試行回数が残っていても、常に終端です。 |
| Heartbeat | 実行中の試行から届くハートビートの最大間隔。 | 試行回数が残っていればリトライします。 |

アクティビティの試行は[既定で 1 回](../defining-workflows/activities.md#options)なので、リトライ
ポリシーがなければ、最初のタイムアウトで終わりになります。

一つの呼び出しでは、ハートビートタイムアウトは start-to-close タイムアウトを超えられず、
start-to-close タイムアウトと schedule-to-start タイムアウトはいずれも schedule-to-close
タイムアウトを超えられません。そうでなければ Server は完了を拒否します。Native Server 3.35.0
以降では、start-to-close、schedule-to-close、ハートビートのいずれも設定しないアクティビティに
[1 時間の既定の期限](../defining-workflows/activities.md#options)が
与えられます。

期限を過ぎると、Server は試行を閉じます。アクティビティの記録済みリトライポリシーに従って
リトライをスケジュールするか、`timeout_kind` が `schedule_to_start`、`start_to_close`、
`schedule_to_close`、`heartbeat` のいずれかである終端の `ActivityTimedOut` イベントを記録し、
カテゴリー `timeout` の失敗を記録して、ワークフローを起こします。試行を閉じても
アクティビティのコードは止まりません。Worker は次のハートビートでそれを知り、ハートビートを
送らないコードは戻るまで実行され続けます。

### Schedule-to-start タイムアウト {#schedule-to-start-timeout}

アクティビティのキューを処理している Worker がいないことに気付くために使います。リトライには、
そのリトライが利用可能になった時点から測る新しい schedule-to-start の枠が与えられます。

### Start-to-close タイムアウト {#start-to-close-timeout}

一回の試行にかかるべき最長時間より少し長めに設定します。そうすれば、遅い試行はアクティビティを
いつまでも保持せずに、失敗してリトライします。

### Schedule-to-close タイムアウト {#schedule-to-close-timeout}

リトライポリシーにかかわらず、不安定なアクティビティの総コストを制限するために使います。

### ハートビートタイムアウト {#heartbeat-timeout}

最初のハートビート期限は、Server が試行をリースした時点から始まります。受け付けられた各
ハートビートは、Server がそれを記録した時刻にタイムアウトを加えた時刻を次の期限とします。
前の期限に加算するわけではありません。配信、一時停止、リクエストの遅延を考慮して、ハート
ビートは枠内に十分余裕を持って送ってください。期限切れになった試行や置き換えられた試行からの
ハートビートは拒否され、リースを取り戻すことはありません。[ハートビート](./heartbeats.md)を
参照してください。

### アクティビティのタイムアウトを設定する {#set-activity-timeouts}

各例は、四つのタイムアウトすべてと 3 回の試行を指定して `reports.build` を呼び出します。

<Tabs groupId="sdk-language">
<TabItem value="go" label="Go" default>

```go
package reports

import (
	"time"

	dw "go.durable-workflow.com/sdk"
	"go.durable-workflow.com/sdk/workflow"
)

type Report struct {
	ID string
}

var BuildReport = dw.Activity[Report, string]("reports.build")

func buildReport(ctx workflow.Context, input Report) (string, error) {
	return workflow.CallActivityWithOptions(ctx, BuildReport, input, workflow.ActivityOptions{
		ScheduleToStartTimeout: 30 * time.Second,
		StartToCloseTimeout:    5 * time.Minute,
		ScheduleToCloseTimeout: 10 * time.Minute,
		HeartbeatTimeout:       15 * time.Second,
		RetryPolicy:            &workflow.ActivityRetryPolicy{MaxAttempts: 3},
	})
}
```

</TabItem>
<TabItem value="php" label="PHP">

```php
<?php

use DurableWorkflow\Attribute\Workflow;
use DurableWorkflow\Worker\WorkflowContext;

final class BuildReportWorkflow
{
    #[Workflow('reports.build-report')]
    public function run(WorkflowContext $context, string $reportId): string
    {
        return $context->activity('reports.build', [$reportId], [
            'schedule_to_start_timeout' => 30,
            'start_to_close_timeout' => '5 minutes',
            'schedule_to_close_timeout' => '10 minutes',
            'heartbeat_timeout' => 15,
            'retry_policy' => ['max_attempts' => 3],
        ]);
    }
}
```

</TabItem>
<TabItem value="python" label="Python">

```python
from durable_workflow import ActivityRetryPolicy, workflow


@workflow.defn(name="reports.build-report")
class BuildReport:
    def run(self, ctx, report_id):
        return (yield ctx.schedule_activity(
            "reports.build",
            [report_id],
            schedule_to_start_timeout=30,
            start_to_close_timeout=300,
            schedule_to_close_timeout=600,
            heartbeat_timeout=15,
            retry_policy=ActivityRetryPolicy(max_attempts=3),
        ))
```

</TabItem>
<TabItem value="rust" label="Rust">

```rust
use durable_workflow::{json, ActivityOptions, ActivityRetryPolicy, Worker};
use std::time::Duration;

pub fn register(worker: &mut Worker) {
    worker.register_workflow("reports.build-report", |ctx, input| async move {
        let report_id = input.get(0).cloned().unwrap_or_default();
        let options = ActivityOptions::new()
            .schedule_to_start_timeout(Duration::from_secs(30))
            .start_to_close_timeout(Duration::from_secs(300))
            .schedule_to_close_timeout(Duration::from_secs(600))
            .heartbeat_timeout(Duration::from_secs(15))
            .retry_policy(ActivityRetryPolicy::new(3));
        ctx.activity_with_options("reports.build", options, json!([report_id])).await
    });
}
```

</TabItem>
<TabItem value="typescript" label="TypeScript">

```ts title="build-report.ts"
import { defineActivity, defineWorkflow } from '@durable-workflow/sdk/workflow';

const build = defineActivity<[reportId: string], string>('reports.build', {
  scheduleToStartTimeout: 30,
  startToCloseTimeout: 300,
  scheduleToCloseTimeout: 600,
  heartbeatTimeout: 15,
  retryPolicy: { maxAttempts: 3 },
});

export const buildReport = defineWorkflow('reports.build-report', async (ctx, reportId: string) => {
  return await ctx.activity(build, reportId);
});
```

</TabItem>
</Tabs>

[SDK 間のアクティビティオプション](../defining-workflows/activities.md#options)では、各オプション、その単位、
対応する Server のフィールドを対応付けています。ペイロード、履歴、保留中の作業に関する上限は
別の契約です。[構造上の制限](../constraints/structural-limits.md)を参照してください。
