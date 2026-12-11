---
sidebar_position: 19
---

# タイムアウト {#timeouts}

:::caution Laravel 組み込みライブラリ

このページでは Laravel 組み込みライブラリ（`durable-workflow/workflow`）について説明します。このライブラリは凍結されており、セキュリティ修正は提供されますが、新機能は追加されません。新しいプロジェクトではサービスモードを使います。[Laravel アプリをサービスモードへ移行する](/docs/laravel-adoption/)を参照してください。

:::

ワークフローレベルのタイムアウトは、ワークフローを実行できる時間に上限を設けます。適用範囲は二つあります。

- **実行全体のタイムアウト**：continue-as-new を含む、ワークフローインスタンスの全実行にわたる合計経過時間を制限します。期限は開始時に一度計算され、その後も変わりません。
- **単一実行のタイムアウト**：一つの実行を制限します。新しい実行が始まるたびに、continue-as-new の場合も期限を再計算します。

どちらも任意で、組み合わせて使用できます。

## 設定 {#configuration}

ワークフロー開始時に `StartOptions` でタイムアウトを設定します。

```php
use Workflow\V2\StartOptions;
use Workflow\V2\WorkflowStub;

$workflow = WorkflowStub::make(MyWorkflow::class, 'order-123');

$workflow->start(
    $orderId,
    StartOptions::rejectDuplicate()
        ->withExecutionTimeout(7200)   // 2 hours across all runs
        ->withRunTimeout(3600),        // 1 hour per run
);
```

### 実行全体のタイムアウト {#execution-timeout}

実行全体のタイムアウトは、ワークフローインスタンス全体に適用されます。continue-as-new を使用しても、チェーン内のすべての実行で期限は同じです。

```php
StartOptions::rejectDuplicate()->withExecutionTimeout(86400); // 24 hours
```

タイムアウト値は `WorkflowInstance` モデルに保存され、計算した期限は各 `WorkflowRun` に固定されます。

### 単一実行のタイムアウト {#run-timeout}

単一実行のタイムアウトは一つの実行に適用されます。continue-as-new の新しい実行では、現在時刻に設定済みの実行タイムアウトを加えて新しい期限を計算します。

```php
StartOptions::rejectDuplicate()->withRunTimeout(1800); // 30 minutes per run
```

### 検証 {#validation}

タイムアウト値は 1 秒以上でなければなりません。ゼロまたは負の値を渡すと `LogicException` が発生します。

```php
// Throws LogicException: "Workflow v2 execution timeout must be at least 1 second."
StartOptions::rejectDuplicate()->withExecutionTimeout(0);
```

### コントロールプレーン {#control-plane}

コントロールプレーン経由でワークフローを開始するときにも設定できます。

```php
$controlPlane->start('my-app.order-workflow', 'order-123', [
    'execution_timeout_seconds' => 7200,
    'run_timeout_seconds' => 3600,
]);
```

`describe` のレスポンスには、タイムアウトと期限のフィールドが含まれます。

```php
$description = $controlPlane->describe('order-123');

$description['execution_timeout_seconds']; // 7200
$description['run']['run_timeout_seconds']; // 3600
$description['run']['execution_deadline_at']; // ISO 8601 timestamp
$description['run']['run_deadline_at'];       // ISO 8601 timestamp
```

### Waterline {#waterline}

タイムアウトが設定されていると、Waterline の実行詳細画面に期間と計算済みの期限が表示されます。

### 履歴 {#history}

設定されている場合、`WorkflowStarted` 履歴イベントのペイロードにタイムアウトと期限が含まれます。

```json
{
    "execution_timeout_seconds": 7200,
    "run_timeout_seconds": 3600,
    "execution_deadline_at": "2026-04-12T14:00:00+00:00",
    "run_deadline_at": "2026-04-12T13:00:00+00:00"
}
```

### Continue-as-new {#continue-as-new}

ワークフローが continue-as-new を行うと、次のようになります。

- **実行全体の期限**は、前の実行から変更せずに引き継ぎます。
- **単一実行のタイムアウト**値は引き継ぎますが、**単一実行の期限**は現在時刻から再計算します。

つまり、実行全体のタイムアウトは常に最初の開始から測定し、新しい各実行には単一実行の新しいタイムアウト枠が与えられます。

## 適用方法 {#enforcement}

ワークフローレベルのタイムアウトは、二つの時点で適用されます。

1. **ワークフロータスクの開始時**：各タスクはワークフローを実行する前に `deadlineExpired()` を確認します。期限を過ぎていれば、直ちにタイムアウトさせます。
2. **TaskWatchdog による検出**：watchdog は、実行全体または単一実行の期限を過ぎているのに開いたワークフロータスクがない、非終端の実行を走査します。見つかった場合は期限切れタスクを作成して配信し、次のタスク実行でタイムアウトを適用します。

タイムアウトが発生すると、エンジンは次の処理を行います。

- 現在のタスク以外の、開いている全タスク（アクティビティ、タイマー、ワークフロー）をキャンセルする
- 開いている全アクティビティ実行をキャンセルし、`ActivityCancelled` 履歴イベントを記録する
- 保留中の全タイマーをキャンセルし、`TimerCancelled` 履歴イベントを記録する
- `failure_category = timeout` と `WorkflowTimeoutException` を持つ `WorkflowFailure` を記録する
- `timeout_kind` が `execution_timeout` または `run_timeout` の終端 `WorkflowTimedOut` 履歴イベントを記録する
- 開いている子ワークフローに親終了ポリシーを適用する
- 子の実行であれば、親ワークフローへ通知する

失敗行の例外クラスは `Workflow\V2\Exceptions\WorkflowTimeoutException` です。プログラムで調べられるように、`timeout_kind` と期限のタイムスタンプを保持します。

### タイムアウトの結果とクリーンアップ {#timeout-outcome-and-cleanup}

既定のハードタイムアウトの方針では、ワークフローの期限に達すると、実行は状態 `failed`、`closed_reason = timed_out` で閉じます。終端の履歴イベントは `WorkflowTimedOut` です。runtime は `WorkflowTimeoutException` を失敗データとして記録します。この例外をワークフロー本体へ投げたり、クリーンアップのためにコードを再開したりは**しません**。エンジンが期限を適用したときは、ワークフローの `catch`、`finally`、登録済み Saga 補償処理は実行されません。

アクティビティの永続実行をキャンセルしても、外部での副作用が取り消されるわけではなく、コールバックが停止した証明にもなりません。すでに確定している可能性のある処理には、冪等な操作とアプリケーション側の照合・修復を使用してください。

アプリケーションの期限に応じたクリーンアップが必要なら、より短い永続タイマーやタイムアウト付きの待機を使い、ワークフローコードで[終了前に補償](./sagas.md#deadline-driven-compensation)を行ってください。単一実行または実行全体の期限までに、アクティビティの再試行、Worker のスケジュール、クリーンアップの時間を残します。エンジンのタイムアウトは最後の安全上限です。Worker の遅延により、補償が完了する前にその上限へ達することもあります。

即時の `cancel()` と `terminate()` も、ワークフローのクリーンアップ猶予なしで実行を閉じます。別の操作である協調的 `requestCancellation()` は、実行が有効な間に、対応 Worker へ上限付きのクリーンアップ機会を渡せます。ワークフローのタイムアウトが自動で協調的キャンセル要求になることはなく、キャンセルシールドも実行全体または単一実行の期限を延長しません。[キャンセルと強制終了](./cancel-and-terminate.md)、[協調的キャンセル](../polyglot/cancellation.md)を参照してください。

## 期限による実験的なタイムアウトクリーンアップ {#timeout-cleanup}

**実験的。** embedded queue worker は Workflow 2.29.0 以降でこのオプションをサポートし、embedded の poll mode の開始はこれを拒否します。service mode では、下記のとおり native Server 3.30.0 以降で対応 worker と組み合わせてサポートされます。このオプションは[安定性レベル](../compatibility.md#stability-levels)の `experimental` サーフェスで、後方互換性はまだ約束されていません。オプションを有効にしない run は上記の既定のハードタイムアウトを維持します。

embedded mode で有効化する前に、Workflow 2.29.0 以降をインストールし、アプリケーションの migration を実行し、互換性のある embedded queue worker を配置してください。新しい migration は `workflow_runs.timeout_cleanup_work_deadline_at` を追加しますが、既存の run でオプションを有効にはしません。migration の完了前に有効化しないでください。

```bash
php artisan migrate
```

run の開始時に、既存のハードタイムアウトの有限な一部を予約します。

```php
use Workflow\V2\StartOptions;
use Workflow\V2\WorkflowStub;

WorkflowStub::make(MyWorkflow::class, 'order-123')->start(
    $orderId,
    StartOptions::rejectDuplicate()
        ->withExecutionTimeout(70)
        ->withTimeoutCleanup(10),
);
```

`withTimeoutCleanup()` は `withExecutionTimeout()` または `withRunTimeout()` の後に連結してください。先に呼ぶとハードタイムアウトが未設定のため例外になります。コンストラクターでは `timeoutCleanupSeconds:` も使えます。予約は 1–86400 秒で、execution または run timeout が必要であり、設定されたすべてのハードタイムアウトより短くなければなりません。`null` は既定の方針を維持します。

この例では通常の作業に 60 秒、クリーンアップに元の 70 秒のハード上限内の最後の 10 秒を使えます。予約は上限後の時間を追加しません。両方のハード期限が適用される場合は、早い方がクリーンアップを制限します。検出の遅れ、再試行、worker 交代、lease 更新で期限は延びません。continue-as-new と redrive は受け付け済みの予約と元の execution の時計を引き継ぎ、各 run は自分の時計を導出します。

worker が作業期限を検出すると、run は一度だけクリーンアップに入り、`WorkflowTimeoutCleanupStarted` を記録します。ハード期限までにどの worker も検出しなかった場合、このイベントは書き込まれず、`expired` の結果には `started_at` がありません。互換性のあるコードは、次の未解決の永続的な待機で、`cause: timeout` を持つ `WorkflowCancellationRequestedException` のサブタイプ `WorkflowTimeoutCleanupRequested` を受け取ります。この割り込みを処理して、登録した saga 補償や保護されたクリーンアップを実行してください。`compensate()` は cancellation shield を使いますが、shield はハード上限を延長しません。[Sagas](./sagas.md#deadline-driven-compensation)を参照してください。

クリーンアップには独立した `timeout_cleanup.outcome` があります。

| 結果 | 意味 |
|---|---|
| `completed` | workflow コードがクリーンアップ期限前に戻ったか、タイムアウト割り込みを再スローしました。クリーンアップコードが実行されたことの証明にはなりません。戻り値は業務結果になりません。 |
| `failed` | クリーンアップが別の例外を送出し、`failure_id` がクリーンアップの失敗を参照します。 |
| `expired` | クリーンアップの完了前にハード上限に達しました。実行できる worker がいなかった場合も含みます。 |
| `preempted` | 即時の `cancel()` または `terminate()`、あるいはクリーンアップ期限より前のハード期限がクリーンアップを中断し、優先した結果が終端となります。 |

embedded mode でも service mode でも、`completed` はクリーンアップコードが実行されたことを証明しません。割り込みは、クリーンアップ開始時点で結果がまだ履歴になかった次の永続的な待機（activity、timer、child、signal、condition、selection）で配信され、side effect や `cancellationShield()` の内部では配信されません。workflow がブロックしている待機がすでに解決済みだった場合（発火済みの timer や完了済みの activity など）、workflow コードは割り込みを受け取らずに return でき、結果はやはり `completed` になります。このとき履歴には `WorkflowTimeoutCleanupStarted` があり、その後に `CooperativeCancellationDelivered` がありません。必ず実行すべき補償は冪等にし、割り込みハンドラーだけでなく、作業期限後に return しうるすべての経路で実行してください。たとえば workflow の時刻を run の受け付け時の期限と比較します。

クリーンアップの完了、失敗、期限切れのいずれでも、業務状態は `failed`、`closed_reason = timed_out`、`WorkflowTimedOut` です。補償が成功しても、タイムアウトが workflow の成功には変わりません。クリーンアップが早く完了すると run はすぐに閉じますが、タイムアウトのメッセージには元のハード期限の時刻が記載されます。

クリーンアップ結果は履歴で確認してください。終端イベント `WorkflowTimedOut`、`WorkflowTerminated`、`WorkflowCancelled` の `timeout_cleanup` ペイロードが正式な記録で、`php artisan workflow:v2:history-export` の出力にも含まれます。Workflow 2.40.0 以降と native Server 3.30.0 以降では、describe は記録されたクリーンアップ状態を `run.timeout_cleanup` で返し、run detail と Waterline が読む bounded run observation はトップレベルの `timeout_cleanup` で返します。クリーンアップ中は `outcome: running` と `cause: timeout`、タイムアウトの種類、検出時刻、作業期限、クリーンアップ期限を示します。終了後は終端の結果を示し、`failed` の場合は `failure_id` も含みます。クリーンアップが記録されていない場合、このフィールドは省略されます。一覧ビューにはまだクリーンアップ状態が表示されないため、run detail を開いてください。

不在または遅延した worker は外部クリーンアップの効果を保証できません。補償を冪等にし、効果が不明な場合はアプリケーションで照合してください。

embedded mode では、bridge worker は有効化された run を claim できません。claim はリースを取得せずに `timeout_cleanup_not_supported` を返します。

**service mode。** native Server 3.30.0 以降は、service の開始と `start_child_workflow` コマンドで `timeout_cleanup_seconds` を embedded の割り当てと同じ制限で受け付け、`timeout_cleanup: {supported: true, version: 1}` を広告します。有効化された開始は、タスクキュー上の live worker がこの capability を広告している場合にのみ受け付けます。それ以外の場合は `422 timeout_cleanup_not_supported` を返して何も書き込まず、通常のハードタイムアウトにフォールバックすることもありません。協調的キャンセルを有効にした worker は、PHP SDK 3.31.0（下記のより厳密なマーカー規則は 3.32.0）、Python SDK 2.24.0、Rust SDK 4.25.0 以降でこの capability を広告します。workflow コードは SDK の協調的キャンセル割り込みを `cause: timeout` 付きで受け取ります。[協調的キャンセル](../polyglot/cancellation.md)を参照してください。

SDK 作成者向け: service worker は、捕捉されなかった、または再送出されたクリーンアップ割り込みを `fail_workflow.failure.interruption: "timeout_cleanup"` で報告します。対象は、run のルートのタイムアウト要求（親要求もスコープもない）に対して worker が配信した割り込みだけです。アプリケーションが作成した割り込みやラップされた割り込みを含め、それ以外はすべて `failed` として記録されます。Server がマーカーを受け付けるのは、run のエンジン所有のタイムアウト要求が有効な間だけで、`timeout_cleanup` をネゴシエートした claim からのものに限られます。Workflow 2.42.0 はこの規則を[ポータブル契約](https://github.com/durable-workflow/workflow/blob/main/docs/architecture/timeout-cleanup.md)に記載しています。

**混在キュー。** 受け付け時には、タスクキュー上の live worker のうち少なくとも 1 つが `timeout_cleanup` を広告していることだけを確認し、キュー上のどの worker もクリーンアップのターンを claim できます。Server は capability を広告していない worker からのマーカーを拒否するため、そこで割り込みが外に出ると `failed` または `expired` として記録されます。しかし、そのような worker は割り込みを一切配信しない可能性があります。その workflow コードが return すると、クリーンアップが実行されていなくても run はクリーンアップを `completed` として記録します。キューで有効化された run を開始する前に、そのキューのすべての worker を、協調的キャンセルを有効にした対応 SDK にアップグレードしてください。

## ワークフロータスクのリース {#workflow-task-lease}

ワークフロータスクは、確定済み履歴をリプレイして永続的なコマンドを生成する、Workerの1回の処理です。ワークフロー全体ではありません。永続的なタイマー、キュー経由のアクティビティ、シグナルを待つ間、同じタスクを保持し続けることはありません。後のタスクがrunを再開します。

| デプロイ形態 | デフォルトの秒数 | 設定 |
| --- | --- | --- |
| 組み込みLaravel | `300` | `DW_V2_WORKFLOW_TASK_LEASE_SECONDS` |
| Server | `60` | `DW_WORKFLOW_TASK_TIMEOUT` |

組み込みの設定は `workflows.v2.workflow_task_lease_seconds` に対応します。Serverは起動時に独自の設定をこのパッケージキーへ反映するため、ServerではServer側の設定を使用してください。これはランタイムの設定であり、`StartOptions` や開始ごとのアクティビティタイムアウトではありません。[設定の公開](../configuration/publishing-config.md#workflow-task-lease-v2)と[Server設定リファレンス](../polyglot/server-config-reference.md#worker-protocol-and-query-transport)を参照してください。

### ハートビートと実行 {#workflow-task-heartbeats}

サービスモードのWorkerはタスクハートビートで、実行中のワークフロータスクの所有権を更新します。Serverはタスク、試行、リース所有者を検証します。確認済みの更新では、有効なリース期間を使い、適用されるキャンセル後のクリーンアップ制限を守ります。元のrun期限、実行期限、アクティビティタイムアウトは変更しません。Worker登録のハートビートは登録情報を最新に保ちます。登録が古くなると、タスクのリースが切れる前でもServer上の取得権限を失う場合があります。このハートビートはタスクのリースを更新しません。キュー経由のアクティビティのハートビートは進捗を示すもので、ワークフロータスクの更新の代わりにはなりません。

同期的な組み込みワークフローのコードは、ブロック中に定期的な更新を行えません。コードは決定的で短く保ち、長いI/OやCPU処理はアクティビティに移してください。リースはプロセスやCPUの実行時間を強制的に打ち切る制限ではありません。

組み込みローカルアクティビティは、実行元のワークフロータスクを保持します。元のアクティビティ試行とワークフロータスクの所有権が有効な間は、`$this->heartbeat()` でそのリースも更新できます。

### リースの期限切れ {#workflow-task-lease-expiry}

未完了の所有権が期限切れになると、回復の対象になります。Matching/watchdogまたはrepairが古い所有権を解除して再配送し、互換Workerが確定済み履歴をリプレイします。回復には、稼働中の回復プロセス、利用可能なデータベース、適格なWorkerが必要です。期限切れは古いプロセスを終了せず、即時の再配送も保証しません。Serverでは期限切れまたは置き換え済みの所有権で新しいコマンドを送信できません。更新の拒否は実行権限の喪失として扱ってください。

Repairは閉じたrunを開き直さず、業務上の追加リトライを与えず、元の期限もリセットしません。一方、アクティビティの `startToCloseTimeout` は、記録済みのリトライポリシーに従って1回の試行を制限します。runタイムアウトと実行タイムアウトはワークフローの存続期間を制限し、タスクの更新やリプレイで延長されません。

## アクティビティのタイムアウト {#activity-timeouts}

Native Server のリモートアクティビティについては、[試行ごとのデフォルト期限と名前空間の設定](../polyglot/activity-options.md#default-remote-activity-deadline)を参照してください。

アクティビティのタイムアウトは、個別のアクティビティ実行時間を制限します。四つの範囲があります。

- **スケジュールから開始まで**：スケジュールから最初の Worker 取得までを制限します。アクティビティが `Pending` の間に適用します。
- **開始から完了まで**：Worker の取得から完了までを制限します。再試行ごとにリセットします。
- **スケジュールから完了まで**：全再試行を通じた、スケジュールから完了までの合計経過時間を制限します。期限全体を過ぎているため再試行では解決せず、常に終端になります。
- **ハートビート**：ハートビート間の時間を制限します。`$this->heartbeat()` を呼ぶ長時間アクティビティは、設定間隔内のハートビートが必要で、なければ応答していないと見なされます。

すべて任意で、組み合わせて使用できます。アクティビティを呼び出すときに `ActivityOptions` で設定します。

```php
use function Workflow\V2\activity;
use Workflow\V2\Support\ActivityOptions;

$result = activity(
    LongRunningActivity::class,
    new ActivityOptions(
        scheduleToStartTimeout: 30,     // must be claimed within 30s
        startToCloseTimeout: 300,       // each attempt has 5 minutes
        scheduleToCloseTimeout: 600,    // total 10 minutes across all retries
        heartbeatTimeout: 15,           // heartbeat well before this 15-second window expires
        maxAttempts: 3,
    ),
    $input,
);
```

サービスモードでは、PHP SDK 3.9.0 以降、アクティビティのタイムアウトと、子ワークフローの実行全体および単一実行のタイムアウトに、秒数に加えて `'5 minutes'` のような文字列、`DateInterval`、`CarbonInterval` を指定できます。これらのタイムアウトは 1 秒以上でなければなりません。[PHP SDK の期間指定](../polyglot/php.md#durations)を参照してください。

サービスモードでは、アクティビティの試行を閉じても SDK のアプリケーションコードは強制停止されません。Python SDK 2.9.0 は次のハートビートで拒否を通知します。ハートビートを送らないコードは戻るまで実行を続ける可能性があり、物理スレッドのスロットは終了まで占有されます。[Python のハートビート拒否とコールバック終了](../polyglot/python.md#heartbeat-refusals-and-callback-exit)を参照してください。

### スケジュールから開始までのタイムアウト {#schedule-to-start-timeout}

期限はアクティビティをスケジュールした時点で計算します。期限までに Worker が取得しなければ、`TaskWatchdog` がタイムアウトを適用します。試行回数が残っていれば、固定済みのバックオフで新しいタスクをスケジュールし、その実行可能時刻から開始待ち期限を再計算します。各再試行には新しい時間枠が与えられます。`scheduleToStartTimeout` が未設定なら、再試行時にこの期限を消去します。すべての試行が尽きると、終端の `ActivityTimedOut` 履歴を記録してワークフローを起こします。

### 開始から完了までのタイムアウト {#start-to-close-timeout}

期限は Worker がアクティビティタスクを取得したときに計算し、再試行ごとに新しい開始から完了までの期限を設定します。期限までに完了しなければ、その試行を閉じます。再試行が残っていれば、実行を `Pending` に戻し、設定されていれば開始待ち期限をリセットするので、再試行タスクが直ちに再タイムアウトするのを防ぎます。すべての試行が尽きると、終端のタイムアウトを記録します。

### スケジュールから完了までのタイムアウト {#schedule-to-close-timeout}

期限はスケジュール時に一度計算し、リセットしません。過ぎると、再試行が残っていても許容合計時間を超えているため、直ちに終端の失敗にします。試行ごとの制限内で無制限に再試行しかねない、不安定なアクティビティの総コストを制限するのに便利です。

### ハートビートのタイムアウト {#heartbeat-timeout}

キューに入ったアクティビティでは、最初の期限はランタイムの取得時点から始まり、タスクの配信やユーザーコードの実行より前です。受理された各ハートビートは、ランタイムが記録した時刻に設定済みのタイムアウトを加えて期限を設定します。前の期限に時間を追加するわけではなく、呼び出し元が応答を受信した時点で新しい期間が始まるわけでもありません。配信、上限を設けた処理、実行の中断、リクエストの遅延、通信の再試行に余裕を確保してください。期間が切れる十分前にハートビートを送信します。期限切れまたは置換済みの試行は、遅いハートビートを送っても権限を取り戻せません。再試行が残っていれば、設定済みの開始待ち期限をリセットして新しい試行をスケジュールします。なければ終端のタイムアウトを記録します。

期限を延ばしても履歴は増えません。ハートビートが `ActivityHeartbeatRecorded` イベントを書き込むのは進捗が変わったときだけで、記録間隔ごとに最大 1 回です。そのため、このタイムアウトに必要な頻度でハートビートできます。[ハートビート](./heartbeats.md)を参照してください。

```php
use Workflow\V2\Activity;

class LongRunningActivity extends Activity
{
    public function handle($input)
    {
        foreach ($items as $item) {
            $this->heartbeat(['processed' => $count]);
            // ... process item ...
        }
    }
}
```

### 適用方法 {#enforcement-1}

アクティビティのタイムアウトは、各 Worker ループで `TaskWatchdog` が適用します。watchdog は期限カラムを過ぎた実行を走査し、`ActivityTimeoutEnforcer` に処理を渡します。各適用で次を記録します。

- `timeout_kind` が `schedule_to_start`、`start_to_close`、`schedule_to_close`、`heartbeat` のいずれかである、終端の `ActivityTimedOut` 履歴イベント
- `failure_category = timeout`、`propagation_kind = timeout` の `WorkflowFailure` 行
- 親ワークフローを起こし、失敗を観測させる再開タスク

Waterline のアクティビティ詳細には、設定済みの全タイムアウトを含む再試行ポリシーが表示されます。タイムラインのアクティビティタイムアウトイベントには、その種類が表示されます。

### 未対応の範囲 {#what-is-not-yet-covered}

次は計画中で、まだ実装されていません。

- ワークフローレベルの再試行ポリシー

### 構造上の制限 {#structural-limits}

ペイロードサイズ、保留中の並列処理数、メタデータサイズの上限には、型付きの構造制限エラーをエンジンが適用します。契約、設定、失敗分類の全体は[構造上の制限](../constraints/structural-limits.md)を参照してください。
