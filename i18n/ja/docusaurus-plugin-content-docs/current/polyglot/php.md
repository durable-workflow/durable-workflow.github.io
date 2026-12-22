---
sidebar_position: 9
title: PHP SDK
tags:
  - php
  - sdk
  - workers
  - polyglot
keywords:
  - sample-app
  - Durable Workflow PHP SDK
  - PHP リモート Worker
  - PHP スタンドアロン Server クライアント
---

# PHP SDK {#php-sdk}

## Sample App を試す {#try-the-sample-app}

Sample App の [`php-laravel`](https://github.com/durable-workflow/sample-app/tree/main/apps/php-laravel) アプリは、PHP SDK を使ってサービスモードでワークフローを実行する標準的な Laravel アプリケーションです。Sample App をクローンするか、[GitHub Codespaces で開き](https://codespaces.new/durable-workflow/sample-app?quickstart=1&ref=main)、次を実行します。

<!-- docs-example id="sdk.php.sample-app-php-laravel" -->
```bash
scripts/dev php-laravel
```

このコマンドはローカルの Server と Waterline を起動し、続いてアプリとその Worker を起動します。アプリの README に最初に読むべきファイルが載っており、`scripts/dev test php-laravel` は共通の注文承認シナリオをアプリに対して実行します。

Sample App を使わず既存プロジェクトへ SDK を追加したい利用者には、以下のパッケージ所有のクイックスタートと API リファレンスが直接の経路です。

段階的なオンボーディング、フレームワークごとの手順、テスト、デプロイ、トラブルシューティングには、執筆された [PHP 開発者ポータル](https://php.durable-workflow.com/)を使います。正確なコンストラクターシグネチャ、戻り値の型、例外クラスには、別の[生成 API リファレンス](https://php.durable-workflow.com/api/)を使います。ポータルの[機械可読契約](https://php.durable-workflow.com/quickstart-contract.json)は、パッケージ、ランタイム形式、ロール認証情報、同梱ソースファイル、期待結果、公開成果物のスモークテストを、1つのテスト済み経路として特定します。

組み込み Laravel ライブラリ（`durable-workflow/workflow`）または Workflow v1 からアプリケーションを移行する場合は、[Laravel アプリをサービスモードへ移行する](/docs/laravel-adoption/)に従ってください。

## 要件 {#requirements}

- フレームワーク非依存の SDK は PHP 8.1 以降
- PHP SDK 3.51.0 以降の Laravel サービスモードブリッジは、PHP 8.2 以降と 12.x の Laravel 12.77.0 以降、または PHP 8.3 以降と 13.x の Laravel 13.46.0 以降

## インストール {#install}

現在公開されている PHP SDK をインストールします。以下の正確な要件は、レジストリで更新された公開成果物の正本から生成し、Composer は解決したパッケージを `composer.lock` に記録します。

<!-- docs-example id="php.sdk.install" -->
```bash
composer require %%artifact.publishedPhpSdkComposerPackage%%
```

SDK は公開ペイロードエンベロープに公式の `apache/avro` Composer パッケージを使います。本番依存関係グラフに Laravel、Illuminate、`durable-workflow/workflow`、`durable-workflow/server` は含みません。

3.61.0 以降、バイナリ Avro デコーダーは、すべての Durable Workflow SDK が共有する上限を適用します。
1 つのペイロードがデコードされる値は最大 1,048,576 個で、各値と各マップキーを 1 回ずつ数えます。
これを超えると `avro_value_limit_exceeded` で拒否されます。ペイロードの残りバイト数より多い要素数を
宣言する配列またはマップのブロックは、何も割り当てる前に `avro_block_count_exceeds_input` で拒否され、
ネストの上限は引き続き 1,024 段です。拒否はすべて `CodecException` で、メッセージはそのコードで始まります。
`new AvroPayloadCodec(maxValues: ..., maxDepth: ...)` を `Client(codec: ...)` として渡すと上限を設定できます。
`maxDepth` はネストの上限を下げることしかできず、たとえば 64 にできます。上限を下げると、すでに
ワークフロー履歴に記録されたペイロードも拒否されます。

## ワークフローの開始と検査 {#start-and-inspect-a-workflow}

SDK 所有のクイックスタートは、空の Composer プロジェクトを作成し、属性付きのワークフローとアクティビティを1つずつ定義し、Worker を起動し、一意なワークフローを開始して結果を待ちます。同じ同梱 `bootstrap.php`、`worker.php`、`client.php` をパッケージからインストールし、保護された公開成果物のスモークテストで実行するため、このページは2つ目のコード一覧を管理しません。

ランタイムの接続値だけを選びます。

| ランタイム | `Client` へ渡す値 | SDK リクエストパスの動作 |
| --- | --- | --- |
| セルフホスト Server | `http://localhost:8080` などのオリジンのみ | `/api` を1つ追加する。呼び出し元は `/api` を付けない。 |

正確なコマンドと確認できるソースは[テスト済み PHP 手順](https://php.durable-workflow.com/)を開いてください。クライアント操作は `DURABLE_WORKFLOW_CLIENT_TOKEN` を読み、Worker のポーリングは `DURABLE_WORKFLOW_WORKER_TOKEN` を読みます。ガイドは両認証情報を別プロセスに保持し、値を表示もコミットもしません。

`Worker::register()` は同じソースファイル内の `#[Workflow]` と `#[Activity]` ハンドラーを検出します。callable を起点とするコード向けに、直接 `registerWorkflow()` / `registerActivity()` を使う代替経路も記載しています。同梱ファイルを独立したプロジェクト、SDK チェックアウト、インストール済みパッケージ、または Composer の `vendor/` の隣に置くプレイグラウンド・コンテナで実行するとき、ブートストラップがオートローダーパスの選択を利用者から取り除きます。

`WorkflowHandle` は continue-as-new 遷移後の現在の実行を追跡します。操作を特定の1実行に固定して保護する必要がある場合は、選択実行用メソッドを使います。

## ライフサイクル、更新、スケジュール、可視性 {#lifecycle-updates-schedules-and-visibility}

現在の公開クライアントは、選択した実行の結果処理より広い範囲を持ちます。

- `WorkflowHandle` は `describe`、`result`、`signal`、`query`、`cancel`、`terminate` と、実行固有の安全性のための選択実行版を公開します。
- `Client` は Server のフィルタリングとページングを持つ `listWorkflows`、`workflowHistory`、`updateWorkflow`、`cancelWorkflow`、`terminateWorkflow` を公開します。
- `requestCancellation()` は協調する Worker に時間を制限したクリーンアップを要求します。既存の `cancel()` と `cancelWorkflow()` は実行を即時に閉じます。記述と復旧の契約は[協調キャンセル](/docs/polyglot/cancellation)を参照してください。ワークフローコードは、[キャンセルスコープ](/docs/polyglot/cancellation#cancellation-scopes)で自身の一部をキャンセルします。
- スケジュールメソッドは作成、説明、一覧、更新、一時停止、再開、トリガー、バックフィル、削除を網羅します。
- 運用上の可視性には `listNamespaces`、`listWorkers`、`listTaskQueues` と対応する説明メソッドを含みます。

リモート Worker は `registerWorkflow`、`registerActivity`、`registerQuery`、`registerUpdate` でワークフロー、アクティビティ、クエリ、更新のハンドラーを登録します。完全なパラメーターと戻り値の型は、生成された [PHP SDK API リファレンス](https://php.durable-workflow.com/api/)を使ってください。

## 更新バリデーター {#update-validators}

PHP SDK 3.32.0 以降では、ワークフローは更新を受理前に拒否できます。ワークフロークラスのメソッドに、`#[Update]` ハンドラーと並べて `#[UpdateValidator]` を付けます。低レベルの形式は `Worker::registerUpdateValidator($workflowType, $updateName, $callable)` で、`registerUpdate()` の後に呼び出します。

```php
use DurableWorkflow\Attribute\Update;
use DurableWorkflow\Attribute\UpdateValidator;
use DurableWorkflow\Worker\QueryContext;

final class OrderWorkflow
{
    #[Update('approve')]
    public function approve(QueryContext $context, int $amount): int
    {
        return $amount;
    }

    #[UpdateValidator('approve')]
    public function validateApprove(QueryContext $context, int $amount): void
    {
        if ($amount <= 0) {
            throw new \DomainException('The amount must be positive.');
        }
    }
}
```

バリデーターは、実行の確定済み履歴を持つ `QueryContext` と、それに続く更新の引数を受け取ります。Worker はバリデーターを Server に通知し、ワークフロータスクと更新検証タスクをまとめてポーリングします。Server が同期的な更新検証を通知しない場合、登録は `update_validation_tasks_unavailable` で拒否されます。各検証タスクで、Worker はバリデーターだけを実行します。

- 通常どおり戻ると更新を承認し、Server がそれを受理します。
- 例外を投げるか `false` を返すと、`update_validator_rejected`、例外のメッセージとクラス、例外の `errors()` メソッドが返すフィールドエラーで更新を拒否します。更新は受理されず、ハンドラーも実行されません。Server は拒否を監査イベント `UpdateRejected` としてだけ記録します。
- 永続的な処理をスケジュールしようとすると `UpdateValidatorCommandRefused` で拒否され、更新も拒否されます。

クライアントでは、`updateWorkflow()` が `UpdateFailed` を投げます。`rejectedByValidator()` でバリデーターによる拒否を判別でき、`validationErrors()` がそのフィールドエラーを返します。`validationFailed()` は、Server が時間内に判断を得られなかった場合に true です。何も受理されていないので、同じリクエスト ID で再試行してください。

バリデーターはリプレイ中に実行されません。各検証は自分のタスクより前に確定した履歴だけを見るため、同時に実行される 2 つの検証が、本来は片方だけが通るべきチェックを両方とも通ることがあります。バリデーターを持つ Worker は持ち越しのワークフローポーリングを使いません。Worker のインターセプターは `executeUpdateValidation()` を通じて更新検証タスクをラップし、バリデーターの判定は見えますが、変更はできません。

## リプレイ対応のワークフローロギング {#workflow-logging}

Worker はワークフロータスクごとに履歴からワークフローをリプレイするため、ワークフローコード内の通常のログ呼び出しは完了したステップごとに繰り返されます。PHP SDK 3.32.0 以降には `$context->logger()` があります。これは PSR-3 ロガーを返し、`Worker` に渡したロガー（名前付き引数 `logger`）を通じて、コードが実行の確定済み履歴を越えて動くときだけ書き込みます。

```php
use DurableWorkflow\Worker\WorkflowContext;

function approve(WorkflowContext $context, string $orderId): string
{
    $context->logger()->info('Approval started', ['order_id' => $orderId]);
    $decision = $context->activity('review', [$orderId]);
    $context->logger()->info('Review finished', ['decision' => $decision]);

    return $decision;
}
```

各行には `namespace`、`workflow_type`、`workflow_id`、`workflow_run_id` が含まれます。`$context->replayState()` は `WorkflowReplayState::Replaying`、`Executing`、`Unavailable` のいずれかを返し、`isReplaying()` はその真偽値版です。診断にだけ使い、これをもとにワークフローコマンドを選ばないでください。

行が書き込まれるのは、Worker がコードを実行したワークフロータスクを送信し、Server がそれを受理した後だけです。置き換えられたリプレイ、Server が辞退した投機的リプレイ、拒否された完了は何も書き込みません。ステップを記録せずに保留中の子ワークフローまたは操作のハンドルで待機するコードは、その待機を抜けたタスクで一度だけログを書きます。side effect のクロージャー内の `logger()` 呼び出しは何も書き込みません。

Server の受理から書き込みまでの間に Worker が停止すると、それらの行は失われます。これはプロセスのロガーであり、業務効果のための outbox ではありません。ログハンドラーは高速かつ非ブロッキングに保ってください。ネットワークを待つハンドラーは Worker を止め、タスクのリースを失わせることがあります。ロガーの失敗は捕捉され、ワークフローのコマンドを変えることはありません。

## アクティビティの再試行コンテキストと所属する実行 {#activity-retry-context}

Native Server 3.35.0 以降では、start-to-close、schedule-to-close、ハートビートのタイムアウトがない新規リモートアクティビティに、試行ごとに 1 時間の期限が適用されます。[名前空間の設定と期限のルール](./activity-options.md#default-remote-activity-deadline)を参照してください。リトライポリシーがなければ、アクティビティの[試行は 1 回](./activity-options.md#default-attempts)です。

PHP SDK **3.6.1 以降**では、サービスモードのアクティビティで `$context->retryInfo`、`$context->workflowId`、`$context->runId` を参照できます。回数制限のあるポリシーの最後の設定済み試行は、`$context->retryInfo->isLastConfiguredAttempt() === true` で判定します。`attemptNumber` は、受信した元の試行番号を保持します。

再試行スナップショットは、次の 3 つを区別します。`policyProvided === false` はクレームにポリシーが含まれていない状態、ルート値として渡された `null` は不明な旧形式のポリシー、明示的な `max_attempts: null` を含むオブジェクトは無制限の試行を意味します。`maxAttempts()` が `null` を返すだけでは、無制限とは判断できません。SDK はデフォルトの試行回数を補いません。キャンセル、再試行不能な失敗、ワークフローの終了、期限切れにより、回数を使い切る前に実行が終了することがあります。

ワークフロー ID と実行 ID は、元の所属先の実行を識別します。旧形式で欠落している ID は `null` のままです。ローカルアクティビティは既知の親 ID を保持しますが、リモート用の再試行ポリシーは引き継ぎません。所属先のワークフローにシグナルを送る際は両方の ID を必須とし、`runId` を指定して対象を固定し、再試行間で同じ業務イベントの安定したリクエスト ID を再利用してください。

業務イベントに対するシグナル処理は冪等にしてください。安定したリクエスト ID だけでは、シグナルが一度だけ受け付けられる保証にはなりません。

PHP SDK ガイドの[最終試行の判定と自身の実行へのシグナル送信の完全な例](https://php.durable-workflow.com/build/workflows-activities/)を参照してください。

## アクティビティの論理実行 ID {#activity-identity}

PHP SDK **3.10.0 以降**は、アクティビティ claim で受け取った読み取り専用の nullable な `ActivityContext::activityExecutionId` を公開します。リトライを通じた論理アクティビティを識別します。`workflowId` と `runId` は所有ワークフローのインスタンスと実行を、`activityAttemptId` は試行を識別します。論理実行 ID がない場合、タスク、試行、セッションの ID で代用しないでください。

SDK は受信した空でない文字列をそのまま保持します。省略、null、空文字列、文字列以外の値は `null` になります。使えない場合はアプリケーションが管理するビジネスキーを使います。[SDK のサービスキー例](https://php.durable-workflow.com/build/workflows-activities/#inspect-retry-budget-and-the-owning-workflow)にフォールバックを、[プロパティリファレンス](https://php.durable-workflow.com/api/classes/DurableWorkflow-Worker-ActivityContext.html#property_activityExecutionId)に公開 API を示しています。キーをアプリケーションと効果の範囲に限定し、異なる効果には異なるキーを使い、不確かな結果を宛先と照合してください。ID は公開メタデータであり、claim の権限や外部効果の厳密な一度限りの保証ではありません。

通常のリモート callback と協調監視されるリモート callback は実際の claim フィールドを読みます。セッション callback は claim に含まれる場合だけ公開します。Server の admission がない inline-local と Server-free callback の実行 ID は、親 workflow/run ID が既知でも `null` です。過去の prepared-local ソースは検証済み admission ID を渡しますが、そのソース動作は native prepared-local 対応を示しません。これらはソースとデータフローの境界であり、全モードでインストール済み環境のリトライを観測した結果ではありません。

## アクティビティのハートビート {#activity-heartbeats}

リモートアクティビティでは、上限を設けた処理の途中で、設定されたハートビートのタイムアウトより十分前に `ActivityContext::heartbeat($details)` を呼び出します。最初の期間はランタイムのタスク取得から始まり、PHP がタスクを受信した時点からではありません。リクエストの遅延、中断、通信の再試行も期間を消費します。[送信間隔の指針](../features/heartbeats.md#heartbeat-cadence-and-receipts)に従ってください。

このメソッドは `void` を返します。直接ハンドラーの経路では、停止を求める応答は `ActivityCancelled` を発生させます。`Client::heartbeatActivityTask()` の HTTP や通信の障害は `ServerException` として現れます。協調的な監督下の Worker は、ハートビートや所有権の確認に失敗すると、アクティビティコードに通常の応答を渡さずにコールバックを停止または放棄する場合があります。後始末が必ず実行されると考えたり、権限喪失のエラーを抑制したり、権限を失ってから成功を送信したりしないでください。

### 確認済みハートビートから再開する {#resume-activity-checkpoint}

ワーカーと Server がハートビート再開のバージョン 1 に対応している場合、アプリケーションの詳細を含むハートビートで、論理アクティビティ実行のチェックポイントを保存できます。再試行の開始時に、`$context->lastHeartbeatCheckpoint()` で固定されたスナップショットと元の確認時刻を読み取ります。対応する試行に保存済みの詳細がなければ `null` が返ります。未対応のコンテキストでは `ActivityHeartbeatResumeUnavailable` が報告されます。

応答が失われたときは、Server が保存した状態から再開します。再試行ポリシーと期限は引き続き適用されます。外部操作を繰り返す前に、安定した冪等性キーを使用し、サービス提供元の処理結果を照合してください。外部操作は別に確定します。 [アクティビティの再試行と冪等性](../constraints/execution-guarantees.md#activity-execution-is-at-least-once). [SDK のチェックポイントの例](https://github.com/durable-workflow/sdk-php/blob/3.33.0/docs/sdk-reference.md#resume-an-activity-from-its-last-acknowledged-heartbeat).

外部操作に排他的な実行権限が必要な場合は、サービス提供元で古いフェンシングトークンを拒否してください。

## リモート PHP Worker の実行 {#run-a-remote-php-worker}

ワークフローハンドラーは、管理された Fiber 内で直線的なコードとして実行する通常の callable です。`WorkflowContext::activity()` などの操作を直接呼びます。SDK は永続的な判断で Fiber を中断し、リプレイでは外部アクティビティを繰り返さず記録済みの結果を返します。ワークフローを Generator として宣言したり、`WorkflowContext` コマンドを yield したりしないでください。Generator の結果は拒否されます。管理された Worker はワークフロー型名とアクティビティ型名を登録し、公開 Worker プロトコルをポーリングし、ハートビートし、タスクを完了または失敗させ、`pcntl` が利用可能なら正常終了を処理します。

### 最初の完了の選択 {#first-completion-selection}

`WorkflowContext::select()` を使うと、アクティビティ、子ワークフロー、タイマー、条件待機、子ワークフローのグループなど、独立した二つのメンバーを開始し、最初に永続コミットされた勝者から再開できます。Native Server は `selection_member_pairs` に挙げる組み合わせだけを受け付け、それ以外の形は拒否します。[選択の組み合わせ](../features/concurrency.md#selection-pairs)を参照してください。返された `SelectionResult` には、安定したメンバーキーと ID、および各メンバーのハンドルが入ります。

```php
$selected = $ctx->select([
    'resolver' => fn () => $ctx->activity('resolve-request', [$requestId]),
    'deadline' => fn () => $ctx->sleep(2),
]);

if ($selected->key === 'deadline') {
    $selected->handles['resolver']->cancel();
}
```

選択は非勝者をキャンセルしません。最終結果を消費するにはハンドルの `await()`、明示的なキャンセルを記録するには `cancel()` を呼びます。コールド Worker または完了済み履歴のリプレイは、重複や後続の入力・終了イベントが別の順で届いても、記録した勝者を消費します。`cancel()` は void を返し、終了結果を報告しません。キャンセルが勝ったことを証明するのは `SelectionOperationCancelled` 履歴だけです。リプレイは印のないキャンセル要求を越えて進み、操作が先に完了していた場合、`await()` は引き続きその結果を返します。

### 期間指定 {#durations}

PHP SDK 3.9.0 以降、ワークフローのタイマーとタイムアウトは期間の文字列と
インターバルを受け付けます。`sleep()`、`deferTimer()`、`waitCondition()` と `deferCondition()` の
`timeout`、アクティビティのタイムアウトオプション、子ワークフローの
`execution_timeout_seconds` と `run_timeout_seconds` オプション、サービス操作の
`wait_timeout_seconds` オプションには、int または float の秒数、`'30 minutes'` のような文字列、
`DateInterval` または `CarbonInterval` を指定できます。

```php
use Carbon\CarbonInterval;

$verified = $ctx->waitCondition(
    static fn (): bool => $ctx->signals('verify') !== [],
    key: 'email-verified',
    timeout: '30 minutes',
);

$ctx->sleep(CarbonInterval::hours(2));

$receipt = $ctx->activity('payments.capture', [$orderId], [
    'start_to_close_timeout' => '30 seconds',
    'schedule_to_close_timeout' => '10 minutes',
]);
```

各値は一度だけ整数秒へ切り上げて変換されます。そのため `'30 minutes'`、`1800`、
`CarbonInterval::minutes(30)` は同じ履歴を記録します。文字列は組み込み Laravel ライブラリの `timer()` と `await()` と
まったく同じように変換されるため、サービスモードへ移行しても期間はそのまま引き継がれます。SDK は `'PT30M'` のような ISO 8601 文字列（代わりに
`new DateInterval('PT30M')` を渡してください）、負の値、月またはそれより長い暦単位の端数、
整数部が 15 桁を超える部分、解析できないテキストを拒否します。`'30'` のような数値文字列は従来の意味を保ちます。
タイマーと条件タイムアウトでは整数秒に切り上げられ、アクティビティと子ワークフローのオプションでは
そのまま渡されます。タイマー、条件待機、`wait_timeout_seconds` では 0 の期間も有効ですが、アクティビティと子ワークフローの
タイムアウトは 1 秒以上が必要です。それ以前の SDK リリースは秒数のみを受け付けます。PHP SDK 3.9.0 では `nesbot/carbon`
が期間の解析用に必須の依存関係として追加されました。PHP SDK 3.52.0 以降は Carbon 3.15.2 以降（`^3.15.2`）を必要とし、
Carbon 2 のサポートを終了しました。Carbon 2 には
[GHSA-5m4p-gmwq-gpww](https://github.com/advisories/GHSA-5m4p-gmwq-gpww) と
[GHSA-2v85-79j8-g549](https://github.com/advisories/GHSA-2v85-79j8-g549) の修正がないためです。
アプリケーションのほかの依存関係が Carbon を 2.x に固定している場合は、SDK を更新する前に Carbon 3 へ移行してください。
ミリ秒やマイクロ秒の部分を含む非常に大きな期間文字列は、Carbon 3 と Carbon 2 で異なる整数秒に変換されることがあります。
Carbon 2 で記録された履歴を Carbon 3 の Worker でリプレイする前に、それらの期間を確認するか、整数の秒数に切り替えてください。
すべての単位は [PHP SDK の期間指定リファレンス](https://php.durable-workflow.com/build/workflows-activities/#durations)に記載されています。

## リプレイ安全なワークフロー時刻 {#replay-safe-workflow-time}

`WorkflowContext::replayNow()` は、リプレイ安全な UTC のビジネス時刻を
`DateTimeImmutable` として返します。通常のエントリーでは、タスクの
`replay_clock`（Server 3.6.0 以降）に含まれる実行の開始時刻（再駆動の後続実行では元の実行の開始時刻）です。サポートされる
消費済み永続ステップ（アクティビティ、タイマー、子ワークフロー、
検証済みグループ）の後は、そのステップの記録時刻です。v1 解決時計の対象として
マークされた条件待機は、シグナルによって満たされると、記録された解決時刻を返します
（PHP SDK 3.39.0 以降。ネイティブ Server 3.34.0 または Workflow 2.48.0 が必要です）。
その他の満たされた条件待機は前の値を保ち、タイムアウトした条件待機はそのタイムアウト
タイマーの記録時刻を返します（PHP SDK 3.37.0 以降）。
[条件待機](./python.md#condition-wait-clock)を参照してください。永続ステップの間で繰り返し
読み取っても同じ値が返り、どのリプレイでも同じ値が返ります。`select()` の後は、記録された選択決定の時刻を返します（PHP SDK 3.36.0 以降）。選ばれなかった要素が後で完了しても変わりません。発行するイベントは、このタイムスタンプではなく、ストリームのオフセット、送信ボックスのシーケンス、またはワークフローローカルのカウンターで順序付けてください。

SDK が時刻を証明できない場合は
`DurableWorkflow\Exception\ReplayClockUnavailable` を送出します。これには
サイドエフェクト、バージョンマーカー、ローカルアクティビティが含まれ、Core が
永続化された時刻を定義するまで利用できません。こうしたステップの直後の時計の
読み取りは、ランナー間や混在フリートで移植可能ではありません
（[インラインステップ直後の時計の読み取りは移植可能ではない](./python.md#inline-step-clock-reads)を参照）。
クエリハンドラーと更新ハンドラーは
履歴のスナップショットを読み、ワークフロー本体を再構築しません。完全な一覧、
リリース状況、アップグレードの注意点は
[SDK 共通の時計セマンティクス](./python.md#advancing-replay-clock)を参照してください。

## タイムアウト時のクリーンアップと履歴の使用量上限 {#timeout-cleanup-and-history-budget}

PHP SDK 3.63.0 以降は、開始時に
[期限によるクリーンアップ](../features/timeouts.md#timeout-cleanup)を設定します。
`Client::startWorkflow()`、`signalWithStart()`、`prepareSignalWithStart()` は
`timeoutCleanupSeconds` を受け取り、設定した場合だけ送信します。子は
`timeout_cleanup_seconds` オプションを秒数または任意の期間形式で受け取ります。SDK は、
1 から 86,400 秒の範囲外の猶予や、設定した各タイムアウトより短くない猶予を、リクエストを
送る前に拒否します。キュー上の稼働中の Worker がタイムアウト時のクリーンアップを広告して
いない場合、開始は `DurableWorkflow\Exception\TimeoutCleanupNotSupported` を送出します。
これは Server の `422 timeout_cleanup_not_supported` に対応し、キューは `$taskQueue` に
入ります。PHP Worker は `enableCooperativeCancellation: true` で実行するときに
タイムアウト時のクリーンアップを広告します。

```php
$client->startWorkflow('orders.process', $orderId, 'orders',
    executionTimeoutSeconds: 3600,
    timeoutCleanupSeconds: 120,
);
```

`WorkflowContext::historyBudget()` は、現在のワークフロータスクに対する Server の
[履歴の使用量上限](../features/continue-as-new.md#history-budget)を返します。
`eventCount`、`sizeBytes`、`fanOut`、`pressure`、`pressureDimensions`、
`continueAsNewRecommended` です。最初の実行は読み取り値をサイドエフェクトとして履歴に記録し、
すべてのリプレイは記録済みの値を返します。そのため、推奨に従って continue-as-new するループは、
どのリプレイでも同じ反復で継続します。呼び出しごとにイベントが一つ記録されます。

## エントリの互換性と復旧 {#entry-compatibility-and-recovery}

**公開済みのサポートです。** PHP SDK 2.5.4 で以下のエントリ保護が導入され、Server 2.9.9 でルーティングと復旧がサポートされました。これらは機能の最小対応バージョンです。セキュリティ修正を含む最新の安定版をインストールしてください。

管理対象 Worker は、ハンドラーの Fiber に入る前に記録済みの位置引数を確認します。必須引数の不足や宣言された PHP 型との不整合は `DurableWorkflow\Exception\WorkflowEntryArgumentsMismatch` を発生させ、タスク理由 `workflow_entry_arguments_mismatch` を報告します。省略可能な引数の既定値は入力が省略された場合だけ適用され、互換性のない記録済み値を置き換えません。進入に成功した後の `TypeError` は引き続きアプリケーションの失敗です。

Worker は `workflow_entry_arguments_validation` を自動的に通知します。対応する Server 機能があれば、拒否されたタスクはリプレイがブロックされ、元の実行は非終端のままです。古いランタイムは失敗したタスクを再試行する場合があるため、SDK のアップグレードだけでは復旧契約全体は成立しません。

`Client::describeWorkflow($workflowId, $runId)` と実行指定のデバッグエンドポイントで元の実行を調べます。互換コードに戻してから `Client::repairWorkflow($workflowId, $runId)` を呼び、入力、履歴、ルーティング識別情報、期限を変えずに同じ実行が再開することを確認してください。この失敗をワークフロー本体で捕捉したり、互換性のないコードに対して修復を繰り返したりしてはいけません。[サービスモードの復旧手順](../failures-and-recovery.md#service-entry-recovery)と[定義ルーティング](./worker-compatibility-routing.md#definition-fingerprint-evolution)を参照してください。

## Laravel と Symfony のブリッジ {#laravel-and-symfony-bridges}

PHP SDK 3.51.0 以降、Laravel ブリッジは Server URL、認証情報、名前空間、タスクキューを[すべての SDK で共通の環境変数](./sdk-environment.md)から読み取ります。

既存の Laravel アプリケーションを Workflow v1 または組み込みライブラリからこのブリッジへ移行するには、ドレインとロールバックを含めて [Laravel アプリをサービスモードへ移行する](/docs/laravel-adoption/)に従ってください。

### Laravel ブリッジのハンドラーを登録する {#laravel-bridge-handlers}

Laravel のサービスモード Worker が処理するのは、`config/durable-workflow.php` の `handlers` に列挙したクラスだけです。列挙した各クラスをコンテナから解決し、その `#[Workflow]` メソッドと `#[Activity]` メソッドを登録します。アプリケーション内の属性付きクラスを探すことはしないため、列挙されていないクラスは処理されず、Worker も警告を出しません。新しいワークフローやアクティビティのクラスは、同じ変更の中でリストに追加してください。

```php
// config/durable-workflow.php
'handlers' => [
    App\Workflows\OrderWorkflow::class,
    App\Activities\OrderActivities::class,
],
```

`php artisan durable-workflow:worker` は Server への登録が済むと、処理するワークフロー型とアクティビティ型を出力します。

```text
Registered and polling: runtime=localhost:8080 namespace=default queue=php-workers workflows=[orders.process] activities=[orders.charge, orders.refund] credential_role=worker.
```

デプロイに必要なすべての型が `workflows=[...]` または `activities=[...]` に含まれていることを確認してください。Rust や Python のワークフローが呼び出すアクティビティも対象です。Worker は同じ値を `worker.registered_and_polling` としてログにも記録し、ログのコンテキストに `workflow_types` と `activity_types` を含めるため、デプロイ時のチェックでログから読み取れます。`handlers` のリストが空の場合、Worker は起動しません。PHP、Python、Rust のワークフローが同じアクティビティに渡すオプションの対応は、[SDK 間のアクティビティオプション](./activity-options.md)を参照してください。

## Worker インターセプター {#worker-interceptors}

Worker インターセプターは PHP SDK 3.32.0 以降で利用できます。順序付きの `interceptors` を `Worker::create()`（または `Worker` コンストラクター）に渡すと、監査ログ、メトリクスタグ、テナントコンテキスト、トレースを各ハンドラーではなく、すべてのタスクの前後に一度だけ追加できます。各インターセプターは `DurableWorkflow\Worker\Interceptor\WorkerInterceptor` を実装します。必要なフックだけを実装するには `PassthroughWorkerInterceptor` を継承します。フックの形は [Python](./python.md#worker-interceptors) と [Rust](./rust.md#worker-interceptors) の SDK インターセプターと同じです。

次の監査インターセプターは、すべてのワークフロータスクの結果とアクティビティ試行をログに記録します。

```php
use DurableWorkflow\Worker;
use DurableWorkflow\Worker\Interceptor\ActivityInterceptorContext;
use DurableWorkflow\Worker\Interceptor\PassthroughWorkerInterceptor;
use DurableWorkflow\Worker\Interceptor\WorkflowTaskInterceptorContext;
use DurableWorkflow\Worker\Interceptor\WorkflowTaskOutcome;
use Psr\Log\LoggerInterface;

final class AuditInterceptor extends PassthroughWorkerInterceptor
{
    public function __construct(private readonly LoggerInterface $audit)
    {
    }

    public function executeWorkflowTask(WorkflowTaskInterceptorContext $context, callable $next): WorkflowTaskOutcome
    {
        $outcome = $next($context);
        $this->audit->info('workflow task', [
            'workflow_id' => $context->workflowId,
            'workflow_type' => $context->workflowType,
            'attempt' => $context->workflowTaskAttempt,
            'replayed_history' => $context->replaying,
            'commands' => $outcome->commandTypes(),
        ]);

        return $outcome;
    }

    public function executeActivity(ActivityInterceptorContext $context, callable $next): mixed
    {
        $this->audit->info('activity started', [
            'activity_type' => $context->activityType,
            'attempt' => $context->attemptNumber,
            'workflow_id' => $context->workflowId,
        ]);
        try {
            return $next($context);
        } finally {
            $this->audit->info('activity finished', ['activity_type' => $context->activityType]);
        }
    }
}

$worker = Worker::create($client, 'orders', container: $container,
    interceptors: [AuditInterceptor::class]);
```

| フック | コンテキスト | `$next` の戻り値 |
| --- | --- | --- |
| `executeWorkflowTask($context, $next)` | `workerId`, `taskQueue`, `namespace`, `task`, `taskId`, `workflowType`, `workflowId`, `runId`, `workflowTaskAttempt`, `historyLength`, `replaying`（`replayState()` も）, `updateId`, `observabilitySupported` | コマンドのコピーを持つ `WorkflowTaskOutcome` |
| `executeActivity($context, $next)` | `workerId`, `taskQueue`, `namespace`, `task`, `activityType`, `arguments`, `attemptNumber`, `taskId`, `activityAttemptId`, `workflowId`, `runId`, `local`, `activityContext`, `observabilitySupported` | アクティビティの結果 |
| `executeQueryTask($context, $next)` | `workerId`, `taskQueue`, `namespace`, `task`, `taskId`, `workflowType`, `queryName`, `workflowId`, `runId`, `arguments`, `queryContext`, `observabilitySupported` | クエリの結果 |
| `executeUpdateValidation($context, $next)` | `workerId`, `taskQueue`, `namespace`, `task`, `taskId`, `workflowType`, `updateName`, `workflowId`, `runId`, `arguments`, `queryContext`, `observabilitySupported` | `approved`、`reason`、`message`、`failureType`、`validationErrors` を持つ `UpdateValidationOutcome` |

インターセプターは列挙した順に実行されます。最初のインターセプターが最も外側のラッパーで、タスクの前では最初に、タスクの後では最後に実行されます。各フックはチェーンを続けるために `$next($context)` を呼び出します。トレースが設定されている場合、組み込みの Worker スパンが最も外側に留まるため、インターセプターはアクティブなタスクスパンの内側で実行されます。

ワークフロータスクのインターセプターは決定性を壊せません。

- `executeWorkflowTask` は、1つのワークフロータスクのコマンドを生成するワークフローコードを、タスク試行ごとに一度ラップします。それ以前のワークフロータスクがすでにコマンドを記録している場合、`replaying` は `true` になり、ワークフローコードはまずそのコミット済みの部分を再実行しています。結果には、このタスクが追加するコマンドだけが含まれます。リプレイされたコマンドが再送信されることはありません。
- `replayState()` は同じ情報を、`WorkflowContext::replayState()` が使う `WorkflowReplayState`（`Replaying` または `Executing`）として返します。
- 再試行された試行（`workflowTaskAttempt > 1`）では、タスクが失敗した結果が繰り返される可能性があるため、外部への監査書き込みは冪等にしてください。
- Update タスク（`updateId` が設定されたもの）は、ワークフロー本体を再実行せずに、コミット済みの状態に対して Update ハンドラーを実行します。このタスクでは、`replaying` はそれ以前のコマンドが存在することを示すだけです。
- Worker は、ワークフローコードが生成したコマンドをそのまま送信します。結果はコピーです。別の結果を返したり、別のコンテキストを `$next` に渡したりしても、何も変わりません。
- ワークフローコードからの失敗は、インターセプターがそれを捕捉して正常に戻った場合でも、そのまま Worker に届きます。
- インターセプターが例外をスローすると、ワークフロータスクは失敗します。何も記録されず、Server がタスクを再試行します。`$next` を呼ばなかったり、複数回呼び出したりすると、タスクは `WorkflowTaskInterceptorViolation` で失敗します。

Update 検証インターセプター（`executeUpdateValidation()`）は、Server が Update を受理する前に行われる、Update のバリデーターの実行をラップします。インターセプターは判定を読み取り専用の `UpdateValidationOutcome` として参照できますが、判定、Update の引数、バリデーターが読む履歴は変更できません。バリデーターは常に Worker が持つタスクのコピーを使って独自の Fiber 内で読み取り専用で実行され、Worker はバリデーター自身の判定で応答します。インターセプターが例外をスローした場合、または `$next` を呼ばなかったり複数回呼び出したりした場合（`UpdateValidationInterceptorViolation`）、タスクには `update_validation_worker_failed` で応答します。そのため Update は受理されず、呼び出し元は再試行できます。

アクティビティとクエリのインターセプターは、`$context->withArguments(...)` で引数を変更でき、戻り値も変更できます。アクティビティの結果は一度だけ記録され、クエリは何も記録しないためです。アクティビティの例外は、いずれかのインターセプターが処理しない限り、すべてのインターセプターを通過します。アクティビティのインターセプターはリモートアクティビティとローカルアクティビティの両方をラップし、`local` で両者を区別できます。協調的キャンセルを使う場合、リモート、協調的ローカル、準備済みローカルの各アクティビティのコールバックとそのインターセプターはアクティビティの子プロセスで実行されるため、そこでのメモリの変更は Worker プロセスに反映されません。

### コンテナとフレームワークの設定 {#worker-interceptor-configuration}

インターセプターのインスタンスまたはクラス名を渡します。クラス名は、属性付きハンドラーと同じ方法で、Worker に渡された PSR-11 コンテナから解決されます。コンテナがない場合、クラス名のコンストラクターには必須の引数があってはなりません。

Laravel と Symfony のサービスモードでは、インターセプタークラスを `worker.interceptors` に列挙します。これらはその順序でフレームワークのコンテナから解決されます。

```php
// config/durable-workflow.php
'worker' => [
    'interceptors' => [App\Durable\AuditInterceptor::class],
],
```

```yaml
# config/packages/durable_workflow.yaml
durable_workflow:
  worker:
    interceptors:
      - App\Durable\AuditInterceptor
```

インターセプターの完全な契約は [PHP SDK リファレンス](https://github.com/durable-workflow/sdk-php/blob/main/docs/sdk-reference.md#worker-interceptors)にあります。

## バイナリ値を含む Query 結果 {#query-binary-results}

PHP SDK 3.18.2 は、入れ子の `AvroBinaryValue` バイトを含む正当な Avro 結果の Query 完了を修正します。`result_envelope` が引き続き正規の結果です。SDK は JSON にエンコードできない場合だけ任意のプレーン `result` 表現を省略し、通常の JSON 互換の結果ではその表現を保持します。

[公開済み PHP 3.18.2 / native Server 3.9.1 のインストール後検証](https://github.com/durable-workflow/sdk-php/pull/415#issuecomment-6858062312)（PHP 8.3.36、linux/amd64、SQLite）では、実際の Worker で入れ子のバイナリバイト、通常の JSON、符号付きゼロ、`null` を往復させ、Workflow 完了と正常な Worker 登録解除を確認しています。これは互換性を保つ Query 修正であり、capability の追加や、リクエストキー全体・timeout-cleanup の対応を意味しません。[PHP Query ガイド](https://php.durable-workflow.com/build/messages/#register-a-read-only-query)を参照してください。

## 受理済み Update を後から読む {#read-an-update-outcome}

選択中の PHP SDK %%artifact.publishedPhpSdkVersion%% は、保持された Update を安定した ID で読み取り、再度受理させずに結果を取得できます。`Client::updateOutcome($workflowId, $updateId)` の既定値は `waitFor: 'completed'` です。保留中は `UpdateStillPending` を投げ、完了した結果は正当に `null` になり得ます。`updateOutcomeReceipt()` の既定値は `waitFor: 'accepted'` で、Server のレシートを返すため、`update_status` と `wait_timed_out` を完了結果と分けて確認できます。

これらの GET 読み取りには `update_outcome_reads` capability（native Server 3.6.0 以降）が必要です。非対応なら SDK は `LogicException` を投げ、Update を再送しません。最初の `updateWorkflow()` が保留中の例外には呼び出し元のリクエスト ID が残ります。保留中の GET 読み取りでも `updateId` は保持されますが、元のリクエストキーが不明な場合があります。そのとき `$pending->requestId` は `''`（不明）です。その Update ID で読み取りを続け、空、推測値、内部ハッシュのキーを元のリクエスト ID として送信しないでください。

[公開済み PHP ガイド](https://php.durable-workflow.com/build/messages/#apply-a-tracked-update)にハンドラーとクライアントの手順があります。[インストール済み PHP 3.18.1 / native Server 3.9.1 の検証](https://github.com/durable-workflow/sdk-php/pull/411#issuecomment-6855609359)は、2 回目の Update 受理なしで保留から完了 null への読み取りと、[完了サイズの処理](./server-config-reference.md#workflow-task-completion-size)を確認しています。この証拠は共有 #216 のリクエストキー全体の検証や native timeout-cleanup 対応を意味しません。

### 更新の入力エラーとリプレイエラー {#update-input-and-replay-failures}

PHP SDK 3.44.0 以降では、割り当てられた更新の引数をデコードまたはバインドできないワーカーは、ハンドラーを呼び出す前に固定メッセージ付きの `update_argument_decode_failed` を報告します。更新は失敗し、ワークフローの実行は続行します。リプレイ中に履歴に確定した更新の引数を読み取れないと、ワークフロータスクは履歴イベントのシーケンス番号とともに `payload_type_mismatch` で失敗します。互換性のあるワーカーが同じ実行を再開できます。PHP は `updates()` で記録済みの更新を読み取り、ハンドラーを再実行しません。

ペイロード保護を使わない場合、Native Server は実行に登録されたハンドラーの契約に合わない引数を送信時に `invalid_update_arguments` で拒否します。その更新はワーカーに割り当てられません。ペイロード保護を使う場合は、ワーカーが引数を検査します。

Native Server 3.35.0 では、呼び出し元に返る更新失敗のレシートに失敗メッセージと ID が含まれます。例外タイプは、保護されていない更新の履歴イベント `UpdateCompleted` にのみ記録されます。ペイロード保護を使うと、Native は `ProtectedUpdateFailed` を記録し、汎用メッセージ「Protected update execution failed.」を返します。[Server #1508](https://github.com/durable-workflow/server/issues/1508) では、保護された失敗に固定コードを保持する作業を追跡しています。

## PHP SDK 3.12 から 3.14 へのアップグレード {#upgrade-to-3-12-through-3-14}

PHP `^8.1`、Laravel ブリッジの下限、ワーカープロトコル `1.20`、コントロールプレーン `2` は 3.11 から変わりません。デプロイ前に次の動作の変更を確認してください。

- **待機より長くかかる update。** 3.13 以降、`waitFor: 'completed'` の待機が update の完了前に終わると、`Client::updateWorkflow()` と `WorkflowHandle::update()` は `UpdateStillPending` を投げます。以前のリリースは Server の受領を update の結果であるかのように返していました。待機を続けるには `$pending->requestId` を付けて update を再度呼び出します。update が二重に適用されることはありません。
- **古くなったワーカー登録。** 3.13 以降、`Worker::run()` は `stale_worker_registration` の後に停止せず再登録します。フェンスされたワーカーが保持していたタスクは完了されずに破棄されます。Server はワークフロータスクを再び提供し、アクティビティには[リトライポリシー](./activity-options.md#default-attempts)が許す場合に次の試行を与えます。復旧のたびに `worker.reregistered` をログに記録し、`durable_workflow_worker_reregistrations` を増やします。以前の動作を保つには `stopOnStaleRegistration: true` を渡します。
- **ローカルアクティビティのバックオフ。** 3.13 以降、`backoff_seconds` の項目数より多くリトライするローカルアクティビティは、すぐにリトライせず最後の遅延を繰り返します。Server がスケジュールするアクティビティと同じ動作です。
- **ネイティブ Server でのグループ内の条件待機。** ネイティブ Server は `all()` や `parallel()` 内の条件待機やシグナル待機をまだ受け付けません。3.13.1 以降、ワーカーは終了せず、そのワークフロータスクを `grouped_condition_wait_unsupported` で失敗させて動作を続けます。条件はグループの外で待機してください。

これらのリリースの新機能:

- **sticky 履歴サフィックス（3.14）。** ワーカーは `sticky_history_suffix` を示します。Server 3.5.0 以降では、実行の履歴をすでに保持しているワーカーは、キャッシュしたシーケンスより後のイベントだけを受け取ります。キャッシュした履歴に正確に続かないサフィックスは破棄され、完全な履歴を取得します。古い Server は引き続き完全な履歴を送ります。
- **スケジュールの起点（3.13）。** `WorkflowContext::scheduleOrigin()` は、実行を開始したスケジュール発火のスケジュール ID、発生時刻、トリガー番号を返します。通常の開始では `null` です。リプレイでも同じ値になります。Server 3.5.0 以降、continue-as-new で続く実行はスケジュールの起点を保持します。
- **アクティビティ継続（3.12）。** Server が `activity_workflow_continuation` を示す場合（ネイティブ Server 3.4.0 以降）、`Worker` コンストラクターに `enableActivityContinuation: true` を渡すと、成功したアクティビティ結果と次のワークフローコマンドをまとめて送信します。デフォルトは `false` です。現在、有効にするとスループットが低下します。負荷をかけたベンチマークでは、有効にするとワークフローが 24〜49% 遅くなり、データベーストランザクションが 2 倍になりました（[測定](https://github.com/durable-workflow/server/issues/1078)）。有効にする場合は 3.12.1 以降を使い、Server をダウングレードしたり古い Server ノードを追加したりする前に、それらのワーカーをドレインまたは無効化してください。PHP SDK 3.38.0 以降では、このオプションを省略すると、Server がネゴシエートした場合はアクティビティ継続バージョン 2 を使い、それ以外は通常の完了を使います。無効にするには `false` を渡してください（[ワーカーガイド](https://github.com/durable-workflow/sdk-php/blob/main/docs/portal/build/workers.md#activity-continuations)）。

完全な一覧は [3.14.0 の変更履歴](https://github.com/durable-workflow/sdk-php/blob/3.14.0/CHANGELOG.md) を参照してください。

## PHP SDK 3.10 と 3.11 へのアップグレード {#upgrade-to-3-10-and-3-11}

デプロイ前に [PHP SDK アップグレードガイド](https://github.com/durable-workflow/sdk-php/blob/3.11.0/docs/portal/operate/upgrading.md)を読んでください。待機系やオートスケーリングのプールを含め、タスクキューから処理を受け取る可能性のあるすべての Worker をまとめてアップグレードします。

- **Laravel ブリッジ。** 3.10 以降、Laravel サービスモードブリッジは Workflow 2.21 に合わせ、PHP `^8.2` とパッチ適用済みの Laravel `^12.69.0|^13.30.0` が必要です。Laravel 10 と 11 はサポート対象外になりました。provider は、未対応または不明なフレームワークと PHP のバージョンを、何かを登録する前に拒否します。基本 SDK は PHP `^8.1` と Symfony 6.4/7/8 のサポートを維持します。
- **条件フィンガープリント。** 3.10 以降、新しい条件待機は v2（`dwphp2:sha256:`）の述語フィンガープリントを記録します。古い Worker はこれを拒否するため、v2 の待機が存在する状態で Worker を 3.10 未満へロールバックするとリプレイが失敗する場合があります。置き換え後の Worker が起動する前に古い Worker を停止またはドレインし、PHP ソースをアトミックにデプロイして、OPcache を使う Worker を含むすべての長時間稼働 Worker を再起動してください。v2 の待機をリプレイする Worker には PHP の tokenizer が必要です。既存の v1 の待機では、引き続きソース行の完全一致が必要です。
- **静的資格情報。** 3.10 以降、静的資格情報は与えられたとおりに検証されます。不正な UTF-8、前後端の Unicode 空白、埋め込まれた制御文字は、トリムや無視をされずにエラーになります。アップグレード前に、共有、クライアント、Worker、フレームワークのプロセス間受け渡しの各値を確認してください。
- **発生期限（occurrence deadline）。** 3.11 では、Server が `condition_wait_occurrence_deadline` を通知する場合（ネイティブ Server 3.3.0 以降）、新しいトップレベルの条件待機は誤った起床（false wake）をまたいで最初の期限を維持します。この機能がない場合、Worker は従来と同じコマンドを送信します。グループ化された条件待機はまだオプトインしません。古い Server では、Server をアップグレードする前に、そのキューのすべての Worker を 3.11 にアップグレードしてください。すでにこの機能を通知している Server では、3.11 の Worker がキューを消費する前に、古い Worker をすべてドレインまたは停止してください。期限が固定された待機が存在するようになったら、そのキューの Worker を 3.11 未満へロールバックしないでください。

PHP SDK 3.10 では `WorkflowContext::startChildWorkflow()` も追加されました。これは子ワークフローの開始がコミットされた時点で `ChildWorkflowHandle` を返し、`child_workflow_start_turn` を通知するランタイムが必要です。その他の追加点は、`ActivityContext::activityExecutionId`、`upsertSearchAttributes()` の任意の型付き宣言、遅延評価されるワークフロー一覧と履歴のイテレーター、既定値が `false` の Worker オプション `enableCompletionPipelining` です。完了に相乗りするポーリングは、ランタイムがそれを通知する場合にのみ使われます。完全な一覧は [3.11.0 の変更履歴](https://github.com/durable-workflow/sdk-php/blob/3.11.0/CHANGELOG.md)を参照してください。

## プロトコルとリリースの境界 {#protocol-and-release-boundary}

SDK は、対応する Server 範囲、Worker プロトコルバージョン、コントロールプレーンバージョン、ペイロードコーデックを Composer メタデータで宣言します。Server も `GET /api/cluster/info` から受け入れるプロトコルとコーデックの集合を公開します。Server のパッチバージョンから互換性を推測せず、デプロイ時にランタイムディスカバリーを確認してください。

PHP SDK は Laravel パッケージとは独立にバージョン管理します。実行可能な例には正確な公開済みバージョン指定を維持し、SDK のアップグレード時はリリースノートを評価してください。互換性はパッケージのバージョン番号の一致ではなく、SDK の宣言した契約に従います。

## 関連リファレンス {#related-references}

- [スタンドアロン Server](/docs/polyglot/server/)
- [デプロイモード](/docs/polyglot/deployment-modes/)
- [Worker プロトコル](/docs/polyglot/worker-protocol/)
- [機能インデックス](/docs/capabilities/)
- [PHP 開発者ポータル](https://php.durable-workflow.com/)
- [PHP API リファレンス](https://php.durable-workflow.com/api/)
- [PHP 実行可能クイックスタート契約](https://php.durable-workflow.com/quickstart-contract.json)
- [PHP SDK ソース](https://github.com/durable-workflow/sdk-php)

## バージョン分岐上の未完了実行 {#workflow-version-usage}

PHP SDK 3.19.0 以降は `Client::workflowVersionUsage($workflowType, $changeId, $minVersion, $state, $limit, $cursor)` を提供します。未完了実行の型付きページを返し、legacy、current、unknown の各実行件数、各実行の状態、記録済みバージョン、unknown の理由、不透明な `nextCursor` を含みます。`capabilities.workflow_version_usage` を通知する Server（Server 3.12.0 以降）が必要です。古い Server では、使用状況リクエストを送信する前に `ServerCapabilityUnavailable` が送出されます。バージョン分岐を廃止する前の[バージョン使用状況チェック](/docs/features/versioning/#check-version-usage)に使ってください。

## ワークフロー一覧と履歴のページ {#workflow-list-and-history-pages}

公開されている次の呼び出しは、自動的な全件取得ではなく**1ページ**を返します：`Client::listWorkflows(...)` / `Client::workflowHistory(...)`。返された不透明な token で続け、namespace、フィルター、選択した workflow/run を維持してください。最後の null/空 token で終了し、ページのエラーを明示的に処理します。部分的なページは replay bundle ではありません。オフライン replay には SDK の履歴エクスポート API を使います。[公開 PHP 3.2.0 クライアントのソース](https://github.com/durable-workflow/sdk-php/blob/3.2.0/src/Client.php)がページの引数を定義しています。

PHP SDK 3.10.0 以降では `Client::iterateWorkflows()` と `Client::iterateWorkflowHistory()` も提供されます。これらは、不透明なカーソル、namespace、フィルターを維持しながら、ワークフロー一覧全体または特定の実行の履歴全体を 1 ページずつ遅延して読み取ります。後続ページのエラーは呼び出し元へ伝播し、不正な継続 token や token の循環は、途中で切り詰めたりループしたりせずに拒否されます。[公開 PHP 3.11.0 クライアントのソース](https://github.com/durable-workflow/sdk-php/blob/3.11.0/src/Client.php)を参照してください。

レジストリから通常インストールしたPHP SDK **3.18.2** とネイティブServer **3.8.0** の観測では、フィルタに一致する5件のworkflowを2件ずつの一覧3ページで取得し、元のrunの全3イベントを2件ずつの履歴2ページで取得しました。遅延作成と最初の要素の取得、別の型の除外、Workerの登録解除も確認しています。[インストール済みパッケージの検証結果](https://github.com/durable-workflow/sdk-php/pull/425#issuecomment-6941089985)と[PHPクライアントガイド](https://php.durable-workflow.com/getting-started/client-setup/)を参照してください。この証拠は指定された組み合わせだけに適用され、別の言語実装やruntimeを認定するものではありません。

## 障害レポートのサイズ制限 {#bounded-failure-reports}

PHP SDK **3.5.0** から、送信する障害レポートにサイズ制限が加わりました。既定値は、**メッセージが UTF-8 で 62 KiB**、**スタックが 128 KiB**、**シリアライズ後の任意の詳細と診断情報が合計 64 KiB**、**JSON でエンコードした本文全体が 1 MiB** です。本文の上限には、マーカー、JSON エスケープ、リースの識別情報、バッチ内のほかのコマンドも含まれます。設定またはトランスポートが宣言した上限がより小さい場合は、その値が優先されます。障害の型、クラス、コード、リトライポリシー、リースの識別情報は保持されます。

`withFailureReportLimit()` は、リクエスト全体の上限を 1〜1,048,576 バイトの範囲で引き下げた新しいクライアントを返します。返されたインスタンスを使用してください。トランスポートがより小さい上限を宣言している場合は、その値も適用されます。

```php
<?php

use DurableWorkflow\Client;

$client = (new Client(
    baseUri: 'https://workflow.example.com',
    controlToken: 'operator-token',
    workerToken: 'worker-token',
))->withFailureReportLimit(512 * 1024);
```

短縮されたフィールドには、見える切り詰めマーカーと元のバイト数が付けられます。Avro の詳細は全体を保持するか、全体を省略します。必須のエンベロープを表現できない場合は、HTTP 送信前に `DurableWorkflow\Exception\FailureReportRefused` が発生します。ローカル障害はワークフローコードが参照する前に正規化されるため、初回実行とコールドリプレイは保存された同じメッセージを参照します。一度参照したローカルメッセージは、最終的なバッチサイズ調整でも変更されません。

## アクティビティ失敗の原因 {#activity-failure-causes}

PHP SDK **3.53.0** 以降では、アクティビティが失敗した理由をポータブルな原因のチェーンで報告できます。`FailureCause` 例外を `previous` を通して `ActivityFailure` の下に、直接の原因から順にチェーンします。

```php
use DurableWorkflow\Exception\ActivityFailure;
use DurableWorkflow\Exception\FailureCause;

throw new ActivityFailure('ledger.limit_exceeded', 'The ledger limit was exceeded', 7,
    previous: new FailureCause('ledger.storage_busy', 'Storage busy.',
        new FailureCause('ledger.connection_reset', 'Connection reset.')));
```

ワークフローコードは `ActivityFailed::causes()` で読み取ります。これは `failureType` と `message` を持つ `ActivityFailureCause` オブジェクトを返します。

```php
use DurableWorkflow\Exception\ActivityFailed;

$reasons = [];
try {
    $context->activity('ledger.post', [$entry]);
} catch (ActivityFailed $failure) {
    foreach ($failure->causes() as $cause) {
        $reasons[] = $cause->failureType.': '.$cause->message;
    }
}
```

Worker は、Server が `activity_failure_cause_chain` ケイパビリティを通知した場合にだけ原因を送信します。これには `DW_ACTIVITY_FAILURE_CAUSES_ENABLED=true` を設定したネイティブ Server 3.54.0 以降が必要です。ペイロード保護を使う場合は送信しません。リストは、`FailureCause` でない最初のリンクと、通知された上限に収まらない最初の原因で終わります。文字列が切り詰められたり省略されたりすることはありません。Server がリストを拒否した場合、Worker は `worker.activity_failure_causes_refused` をログに記録し、同じ失敗を原因なしでもう一度報告します。原因によって、報告される型、詳細、再試行の判断が変わることはありません。

ワークフローワーカーは `activity_failure_cause_chain_reader` を登録します。Server の設定をオンにする前に更新してください。原因を保持する実行はポータブルエンベロープとしてのみエクスポートされます。`Client::exportPortableWorkflowHistory($workflowId, $runId)` がこれを要求して検証し、`Replayer::replayPortableHistory()` がリプレイします。 展開の順序は[アクティビティ失敗の原因チェーン](../failures-and-recovery.md#activity-failure-cause-chains)を参照してください。
