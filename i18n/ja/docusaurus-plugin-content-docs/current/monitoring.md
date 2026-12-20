---
sidebar_position: 12
tags:
  - observability
  - operations
  - Waterline
keywords:
  - Waterline
  - ワークフロー監視
  - 永続履歴
  - ランタイムテレメトリ
  - Waterline の操作可否
  - 診断専用の証拠
  - 修復状態
---

# 監視 {#monitoring}

Waterline には三つの形態があります。

- **Server に組み込み。** Server 3.52.1 以降では、`DW_WATERLINE_ENABLED=true` を設定すると Server 自身のポートから Waterline を提供します。[セルフホスト Server](./polyglot/server.md) で Waterline を使う方法はこれです。[Server への組み込み](#built-in-waterline)を参照してください。
- **サービスイメージ** `durableworkflow/waterline` は、PHP SDK を通じてスタンドアロン Server が所有する状態を読みます。Server 3.52.1 で**非推奨**となり、セキュリティ修正は 2027-06-30 まで提供されます。[移行ガイド](./waterline-migration.md)に従って組み込み UI へ移行してください。
- **Composer パッケージ**は既存の組み込み Laravel アプリケーション内で動作し、そのアプリケーションの永続状態をプロセス内で読みます。2.x パッケージは凍結されています。引き続きサポートされセキュリティ修正も提供されますが、新機能は追加されず、既存ユーザー向けの機能も削除されません。アプリケーションとその実行を Server へ移すには、[Laravel アプリをサービスモードへ移行する](./laravel-adoption.md)に従ってください。

組み込みパッケージとサービスイメージは、同じ Waterline UI と `/waterline/api/...` の運用者ルート群を公開します。Server に組み込まれた UI は、代わりに Server 自身の API を読みます。どの形態もランタイムの状態を統合しません。各ビューは、そのランタイムと名前空間が所有する実行に限られます。セルフホスト Server の運用では、Waterline を有効にするかどうかにかかわらず、ネイティブの API、CLI、SDK の運用インターフェースを使えます。それらのネイティブルートには [Server API リファレンス](./polyglot/server-api-reference.md)を、パッケージのルートとレスポンス契約には [Waterline 運用者 API リファレンス](./waterline-operator-api.md)を使ってください。

Durable Workflow には二つの可観測性プレーンがあります。

| プレーン | 正しい情報源 | 典型的な質問 |
| --- | --- | --- |
| 永続状態 | 所有するランタイムのワークフローデータベースと API、Waterline 投影、履歴エクスポート | 開始したか。現在の実行はどれか。どのシグナル、更新、タイマー、アクティビティ、リトライ、失敗がコミットされたか。今どの運用操作が安全か。 |
| Worker・ランタイムのテレメトリ | キュー Worker ログ、SDK メトリクス記録器、Prometheus/OpenMetrics エンドポイント、アプリケーショントレース | Worker はポーリングしているか。タスクに何秒かかるか。エクスポーターは設定済みか。カスタムメトリクスは Worker プロセス外へ送られたか。 |

Waterline は、意図的に Worker メトリクスを置き換えません。アクティビティや Worker コードでカスタムメトリクスを記録した場合は、Worker のテレメトリエンドポイントをスクレイプします。Waterline は、そのランタイムの信号を永続ワークフロー履歴と現在の実行状態に関連付けるために使います。

Worker・クライアントの設定も運用インターフェースと別です。名前空間を所有するランタイムへ接続する際は、言語ガイドとともに、[Go SDK API リファレンス](https://pkg.go.dev/go.durable-workflow.com/sdk)、生成済み [PHP SDK API リファレンス](https://php.durable-workflow.com/api/)、[Python SDK API リファレンス](https://python.durable-workflow.com/)、[Rust SDK API リファレンス](https://rust.durable-workflow.com/)を使用してください。

Worker テレメトリに繰り返しの取得、遅延完了の競合、停止したリースがある場合は、このガイドと[実行保証と冪等性](./constraints/execution-guarantees.md)を併読してください。この契約は、少なくとも一回の配送で生じる不確実性と、永続結果の重複を分離し、重複して見える証拠から誤った運用判断をしないようにします。

Go SDK は、共通のクライアントと Worker の計測項目を `metrics.Recorder` に報告します。別モジュールの `otel` は、それらを OpenTelemetry の meter に適合させます。[Go のメトリクスとログ](./polyglot/go.md#metrics)を参照してください。

Rust SDK **4.7.0 以降**は、差し替え可能なメトリクスレコーダーと任意の `metrics-prometheus` アダプターを提供します。既定は no-op で、スクレイプエンドポイントとエクスポーターのライフサイクルはアプリケーションが所有します。正確な名前、上限付きタグ、プロセス観測の制限については、[Rust のメトリクス設定と公開済みの例](./polyglot/rust.md#rust-sdk-metrics)を参照してください。

## OpenTelemetry によるトレース {#opentelemetry-tracing}

任意の OpenTelemetry トレースで、プロセスをまたぐアプリケーションリクエスト、ワークフロータスク、アクティビティ試行を関連付けます。実行を管理するランタイムに合った設定を選んでください。

### 既存の組み込み Laravel アプリケーション {#embedded-tracing}

アプリケーションログをワークフロー実行やアクティビティの試行に関連付けるには、
任意の[組み込みモードのトレース連携（英語）](https://github.com/durable-workflow/workflow/blob/main/docs/embedded-tracing.md)を設定します。
キュー Worker、再試行、復旧をまたいで W3C コンテキストを保持し、アプリケーションの
OpenTelemetry プロバイダーと Laravel ログチャネルを使用します。ガイドでは、
トレースの有効化、ログ tap の追加、スキーマ移行の実行、エクスポートの制限を説明します。
ロールアウト前に、Span の関係図とランタイム・SDK の機能対応表を確認してください。

同じ実行を Server でトレースするには、[Laravel アプリをサービスモードへ移行する](./laravel-adoption.md)に従ってアプリケーションをサービスモードへ移し、[サービスモードのトレース](#service-mode-tracing)に従ってください。

### サービスモードのトレース {#service-mode-tracing}

SDK のテレメトリーを有効にする前に、アプリケーションの provider、サンプリング、propagator、上限付きのエクスポートを設定してください。[Go のトレースガイド](./polyglot/go.md#tracing)、[PHP ガイド](https://php.durable-workflow.com/operate/tracing/)、[Python ガイド](https://python.durable-workflow.com/telemetry/)、[Rust API](https://rust.durable-workflow.com/durable_workflow/telemetry/)を参照してください（英語）。

| Runtime | 伝播の範囲 |
| --- | --- |
| Server | [`DW_OBSERVABILITY_CONTEXT_ENABLED=true`](./polyglot/server-config-reference.md#native-server-3x) を設定すると、Server はワークフローの開始、シグナル、更新、キャンセルで呼び出し元の W3C `traceparent` を受け付け、オプトインしたワークフローとアクティビティのポーリングでそれを配信します。`GET /api/cluster/info` の Worker capability で `observability_context` を通知します。`tracestate` や baggage は保持せず、認証が無効な場合は capability を通知しません。 |
| Go SDK | `otel` モジュール（`v0.4.0`）のトレースインターセプターによる、オプトインのタスク・試行 span。クライアントは明示的に渡された W3C trace parent（`tracecontext.WithTraceParent`）を転送し、アクティビティとワークフローのログには実行のトレース ID が含まれます。実験的な `worker.Config.StartWorkflowTrace` フックは、各ワークフロー取得のトレースコンテキストをアプリケーションのトレーサーに渡します。 |
| PHP、Python、Rust SDK | 任意のタスク・試行 span とスコープ付きログ相関。呼び出し元コンテキストの永続的な伝播には、Server が通知する正確な capability が必要です。欠落または不正な場合、タスクごとの独立したトレースになります。 |

trace、run、activity、attempt、request の ID は別々です。baggage は既定で空の許可リストに制限され、link には含まれません。provider と exporter はアプリケーションが管理します。突然の終了でテレメトリーが失われる場合があり、replay は exactly-once エクスポートを保証しません。業務結果の確認には永続履歴を使用してください。

## Waterline のビュー {#waterline-views}

### ダッシュボードビュー {#dashboard-view}

![Waterline ダッシュボード](https://raw.githubusercontent.com/durable-workflow/waterline/refs/heads/main/docs/screenshots/dashboard.png)

ダッシュボードは、実行中の総数、最近の実行カウンター、フリート全体のメトリクスを表示し、作業が流れているか、停止しているか、失敗しているかを一目で把握できます。

これらの事実に関するロールアウト・運用手順の契約には、[運用者の運用範囲](./operator-operating-envelope.md)を使ってください。トラフィックをブロックする診断と助言のみの診断、Waterline と Worker テレメトリ間のキューヘルスの分担、再構築・エクスポート・アーカイブ経路の検証方法を説明します。

### ワークフロービュー {#workflow-view}

![Waterline ワークフロー詳細](https://raw.githubusercontent.com/durable-workflow/waterline/refs/heads/main/docs/screenshots/workflow-detail.png)

ワークフロー詳細ビューは、一つの実行の永続タイムラインを表示します。発生したアクティビティ、シグナル、タイマー、子ワークフローを順番に示し、それぞれの入力、出力、時間を表示します。

## 停滞した実行 {#stuck-runs}

開いている実行にはそれぞれ、何を待っているかを示す `liveness_state` と、`liveness_reason` の説明文があります。どちらも実行詳細、一覧の行、履歴エクスポートに表示されます。

| 状態 | 意味 |
| --- | --- |
| `workflow_task_ready`, `activity_task_ready`, `timer_task_ready` | タスクがワーカーを待っています。 |
| `workflow_task_leased`, `activity_task_leased`, `timer_task_leased` | ワーカーがタスクを保持しています。 |
| `workflow_task_claim_failed`, `activity_task_claim_failed`, `timer_task_claim_failed` | ワーカーがタスクを取得しようとして拒否されました。たとえばバックエンド機能の検査によるものです。 |
| `workflow_task_waiting_for_compatible_worker`, `activity_task_waiting_for_compatible_worker`, `timer_task_waiting_for_compatible_worker` | この実行と互換性のある登録済みワーカーがありません。 |
| `timer_scheduled` | タイマーを待っています。 |
| `waiting_for_signal`, `waiting_for_condition`, `waiting_for_child` | シグナル、条件の変化、または子ワークフローを待っています。 |
| `activity_running_without_task` | アクティビティが開いたタスクなしで実行中です。作業が二重に実行されないよう、修復は待機します。 |
| `workflow_replay_blocked` | ワークフロータスクが記録済みの履歴をリプレイできません。たとえば互換性のないコード変更の後です。コードが直るまで実行は開いたままです。 |
| `repair_needed` | 実行を続ける信頼できる手段がありません。たとえばリースの期限切れ、ディスパッチの失敗、タスクの欠落の後です。ワーカーが失敗を繰り返すサービスモードのワークフロータスクも含みます。 |
| `closed` | 実行は終了しています。 |

### タスク問題フィルター {#task-problem-filter}

ワークフロータスクに問題がある実行は `task_problem = true` です。一覧は `task_problem`（Waterline の Task Problem）で絞り込めます。`task_problem_badge.code` で種類がわかります。

- `replay_blocked` (Task Failure): ワークフロータスクがリプレイできません。
- `active` (Task Problem): ワークフロータスクの作業が欠けている、再試行中、または現在配信できません。
- `history` (Task History): 実行は以前、ワークフロータスクの修復またはリプレイの回復を必要としました。

### メトリクスとヘルス {#stuck-run-metrics}

組み込みのオペレーターメトリクス（Waterline の統計の `operator_metrics`）は、問題のある各状態の開いている実行を数えます。終了した実行は数えません。

| フィールド | 意味 |
| --- | --- |
| `operator_metrics.runs.replay_blocked` | `workflow_replay_blocked` の開いている実行。 |
| `operator_metrics.runs.oldest_replay_blocked_at`, `operator_metrics.runs.max_replay_blocked_age_ms` | 最も古いリプレイ停止中の実行の最終更新時刻と、その経過時間。 |
| `operator_metrics.runs.repair_needed`, `operator_metrics.runs.oldest_repair_needed_at`, `operator_metrics.runs.max_repair_needed_age_ms` | `repair_needed` について同じもの。 |

助言用のヘルスチェック `replay_blocked_runs`（カテゴリ `correctness`）は、リプレイ停止中の開いている実行がある間 `warning` を報告します。

ネイティブ Server は 3.6.0 から `replay_blocked` と `replay_blocked_runs` チェックを報告します。

Workflow 2.27 以降、`operator_metrics.namespace_scope_refusals` は、アプリの名前空間の許可リストが過去 15 分間に拒否した作業を名前空間とパスごとに数えます。`job` はスキップされたキュー済みジョブを数えます。`repair`、`timeout`、`schedule_tick` は、許可リスト外の名前空間に 2 分を超えて残った修復候補、期限切れ、実行予定のスケジュールを数えます。助言的なヘルスチェック `namespace_scope_refusals` は拒否が続く間は警告し、最後の拒否から 15 分後に解除されます。カウントは既定のキャッシュストアに保存されるため、ヘルスを返す Web プロセスがワーカーのカウントを参照できるよう、共有ストア（Redis、データベース、Memcached）を使用してください。

### Server のワークフロータスク失敗 {#workflow-task-failure-metric}

Server は失敗したワークフロータスクを `GET /api/system/metrics` の `metrics.dw_workflow_task_consecutive_failures` で報告します。

- `max_consecutive_failures`: 名前空間内の失敗したワークフロータスクのうち最大の試行回数。最初の失敗を 1 と数えます。
- `failed_task_count`: 失敗したワークフロータスクの数。
- `by_workflow_type`: 最大 20 のワークフロー型。`max_consecutive_failures` の大きい順で、それぞれに `max_consecutive_failures` と `failed_task_count` があります。残りは `suppressed_workflow_type_count` と `suppressed_failed_task_count` に入ります。

`max_consecutive_failures` が上がり続けたらアラートを出してください。ワークフロータスクが完了せず、ワーカー上で失敗を繰り返しています。

### 修復 {#repair-stuck-runs}

- `workflow_replay_blocked`: 記録済みの履歴をリプレイできるワークフローコードをデプロイし（[バージョニング](./features/versioning.md)を参照）、その後実行を修復します。
- `repair_needed`: 実行を修復するか、修復パスに任せます（組み込みでは `workflow:v2:repair-pass`、Server では `dw system:repair-pass`）。Server は `POST /api/workflows/{workflowId}/runs/{runId}/repair` も受け付けます。

修復の内容は[障害と復旧](./failures-and-recovery.md)を参照してください。

### ネイティブ Server の実行デバッグ所見 {#native-run-debug-findings}

Waterline で対象の実行を開き、タイムラインで最後に記録されたイベントを確認します。CLI で実行の名前空間を選択し、`dw debug workflow <workflow-id> --run-id <run-id> --output=json` で同じ実行を調べます。`execution.liveness_state` は通常の待機状態を示し、`findings` は配信や復旧の問題の診断に使います。デバッグ出力が示す保留中の処理は件数に上限があります。

まず `diagnostic_status` を確認します。`waiting` では現在の待機と次の予定イベントを見て、シグナルやタイマーを待っているか確認します。`pending_work` では準備済みまたはリース済みのタスクとそのキューを確認します。`queue_backlog` では滞留時間と Worker の状態を確認します。`needs_attention` では修復の前に所見と直近の失敗を確認します。`running` または `terminal` ではタイムラインで直近の進捗または結果を確認します。

| 所見 | 意味と対処 |
| --- | --- |
| `no_active_pollers` | 処理が保留中で、実行のキューにアクティブなポーラーがありません。名前空間とキューを確認し、担当の Worker を起動します。 |
| `pending_workflow_type_unsupported` | 保留中のワークフロー型がアクティブなポーラーの登録にありません。大文字と小文字を含めて型名を確認し、報告されたキューに対応する Worker を登録します。 |
| `pending_activity_queue_without_active_pollers` | アクティビティ自体のキューにアクティブなポーラーがありません。そのキューにアクティビティ Worker を起動します。 |
| `pending_activity_type_unsupported` | アクティビティのキューで稼働中のポーラーは別の型を公開しています。そのキューに報告された型を登録します。 |
| `eligible_worker_slots_busy` | 対象タスクを処理できる全 Worker が、このタスク種別の空きスロットはゼロだと直近に報告しました。Waterline では詳細を開いて実行の診断を確認します。CLI では所見のキュー、型、Worker 数を確認します。処理中のタスクを調べ、滞留が続く場合は互換性のある Worker を追加します。 |
| `expired_leases` | キューに期限切れのリースがあります。修復する前に Worker の健全性、対象タスクのリースと失敗を確認します。 |
| `task_problem` | ワークフロータスクに現在の問題があります。保留中のタスクと最近の失敗を調べます。 |
| `task_recovery_history` | 過去のワークフロータスクの問題について復旧履歴があります。その履歴と現在の稼働状態を確認します。 |
| `repair_attention` | 実行に修復が必要です。欠落した処理や失敗した処理を確認し、上記の修復手順に従います。 |
| `workflow_replay_blocked` | ワークフロータスクが履歴をリプレイできません。互換性のあるコードを復元して対象の実行を修復します。 |
| `no_compatible_worker` | キューのアクティブな Worker が示していない互換性マーカーが必要です。そのマーカーに対応する Worker を復旧します。 |
| `no_update_capable_worker` | 準備済みタスクが受理済みの更新を運んでいますが、そのキューで実行の型を扱うアクティブな Worker のどれも受け取れません。`update_fleet_reason` が不足しているものを示します。`update_capability_missing`（どれも `workflow_updates` を示していない）、`protected_update_capability_missing`（どれも保護された更新引数を受け付けない）、`update_not_declared`（どれも更新の名前を宣言していない）です。更新ハンドラーを登録する Worker を起動します。Server 3.71.0 以降が報告します。 |
| `workflow_build_draining` | タスクに割り当て停止中のビルドが必要です。処理を受け付ける場合はビルドを再開し、互換 Worker のポーリングを確認します。 |
| `no_eligible_workflow_worker` | タスクのビルドと型に対応するアクティブな Worker がありません。対応する Worker を起動して登録とポーリングを確認します。 |
| `workflow_definition_routing_blocked` | 準備済みタスクに適格なワークフロー定義の経路がありません。実行のルーティング要件とキュー上の Worker が公開する定義を確認します。 |

この所見には適格な全 Worker の最新のスロット報告が必要です。報告が古い場合や欠けている場合、空き容量は不明です。PHP Server 2.x では `dw task-queue:describe <queue> --json` で `throttled` と上限に達したリース数または配信数を確認します。ネイティブ Server 3.x ではこれらのタスクを Worker の並行処理数で制御します。[キューの受付制御](./polyglot/task-queue-admission.md)

## Waterline のデプロイとアクセス {#waterline-deployment-and-access}

### Server への組み込み {#built-in-waterline}

Server 3.52.1 以降には Waterline が含まれます。既定では無効です。Server に次の設定を一つ加えると有効になります。

```dotenv
DW_WATERLINE_ENABLED=true
```

`https://<server>/waterline/` を開き、Server トークンでサインインします。`/ops/waterline` のような別の絶対パスで提供するには `DW_WATERLINE_PATH` を設定します。公開されているすべての Server イメージに UI が含まれており、バイナリの増加は約 283 KiB です。

- **サインイン。** 各利用者は `viewer`、`operator`、`admin` のいずれかのトークン、またはそれらのロールを持つランタイム認証情報を貼り付けます。Server はそれを `HttpOnly` のセッション Cookie と交換し、トークン自体は保存しません。viewer（`DW_VIEWER_TOKEN`）はすべてのページを読み、ワークフローのクエリを実行できます。変更には operator または admin ロールが必要です。Worker 用とメトリクス用の認証情報ではサインインできません。
- **セッション**の有効期間は最大 `DW_WATERLINE_SESSION_TTL_SECONDS`（既定 8 時間）で、`DW_WATERLINE_SESSION_IDLE_SECONDS`（既定 30 分）使われないと終了します。セッションは Server のデータベースに保存されるため、どのノードでも受け付けられます。
- **オリジン。** Waterline は専用のオリジンで提供し、TLS を終端してパスを変更せずに転送するプロキシの背後に置きます。開発マシンでブラウザーが平文の HTTP で接続する場合を除き、`DW_WATERLINE_COOKIE_SECURE=true` のままにしてください。
- **英語のみ。** 組み込み UI には英語以外のインターフェース言語はありません。
- **外部ホスト不要。** CDN などの外部ホストから何も読み込まないため、エアギャップ環境でも動作し、テレメトリも送信しません。

リバースプロキシやセッション API を含む動作の全体は [Server リファレンス（英語）](https://github.com/durable-workflow/server/blob/main/docs/server-reference.md#operator-ui-waterline)にあります。サービスイメージから移行するには、[Server の組み込み Waterline への移行](./waterline-migration.md)に従ってください。

### 既存の組み込み Laravel アプリケーション {#embedded-laravel}

組み込みワークフローライブラリで動作するアプリケーションは、凍結された Waterline Composer パッケージをその横にインストールし、マイグレーションを実行します。アプリケーションが[サービスモードへ移行](./laravel-adoption.md)した後は、代わりに [Server に組み込まれた Waterline](#built-in-waterline) を使ってください。完全なインストール・設定ガイドは [durable-workflow/waterline](https://github.com/durable-workflow/waterline) を参照してください。

組み込みモードは、ホストアプリのデータベース接続、ルートミドルウェア、認証ゲート、Workflow パッケージを使います。Laravel アプリ、そのキュー Worker、スケジューラー、マイグレーション、Waterline アセットを一つのデプロイ境界として運用します。[Waterline 運用者 API リファレンス](./waterline-operator-api.md#installation)に、現在の Composer コマンドとアセット公開手順があります。

### 組み込みモードの操作権限 {#embedded-waterline-operator-permissions}

この任意の制御には **Waterline 2.13.0** が必要です。ホストの閲覧 gate `viewWaterline` を維持してください。操作 gate は閲覧権限を付与しません。既定では組み込み Waterline を閲覧できるユーザーは操作も実行でき、新設定を省略した場合はその動作を保ちます。 `composer.lock` を確認してください。この機能の最低バージョンは別途選択されたインストール構成を更新せず、そのコマンドは制御を含まない旧パッケージを固定している場合があります。

すべての閲覧者による操作の書き込みを禁止するには、`config/waterline.php` に `'read_only' => true` を設定するか、キャッシュ再構築前にホスト設定を通じて `WATERLINE_READ_ONLY=true` を対応付けます。閲覧、履歴エクスポート、クエリ、個人の保存済みビューや設定には既存の認可が適用されます。ホストの workflow worker は停止せず、SDK/Server の直接利用権限も変わりません。

ホストユーザーごとに権限を分けるには、service provider で Laravel gate を定義し、制限する操作グループをすべて対応付けます。以下の能力名はホストアプリ独自のポリシーです。

```php
use Illuminate\Support\Facades\Gate;

Gate::define('waterline-messages', fn ($user) => $user->can('support-workflows'));
Gate::define('waterline-operations', fn ($user) => $user->can('operate-workflows'));
```

次の設定を `config/waterline.php` に統合します。

```php
'authorization' => [
    'gates' => [
        'messages' => 'waterline-messages',
        'repair' => 'waterline-operations',
        'cancel' => 'waterline-operations',
        'terminate' => 'waterline-operations',
        'archive' => 'waterline-operations',
        'schedules' => 'waterline-operations',
    ],
],
```

`messages` は signal と update、`schedules` は pause、resume、trigger、backfill、delete を対象とします。各 gate は現在のホストユーザーを受け取り、必要に応じて第二引数に HTTP request を受け取ります。null または省略した対応付けは既定の操作権限を維持します。設定済み gate は存在し、ユーザーを認可する必要があり、不正な設定は操作を拒否します。通常の Laravel のゲスト規則と `Gate::before` が適用されますが、全体の読み取り専用設定は管理者の例外より優先されます。namespace や runtime の操作制限を gate で回避できません。

ホストの解決済み設定をデプロイし、`php artisan config:cache` でキャッシュを再構築してください。環境変数だけの変更では、キャッシュ済み設定やリテラル設定は更新されません。検証済みパッケージをインストールし、通常の[インストール手順](./waterline-operator-api.md#installation)で対応する assets を公開します。拒否された書き込みは HTTP 403 と `reason=waterline_action_forbidden` または `reason=waterline_read_only`、`capability` を返します。UI は使用不可の実行操作を隠し、無効な操作やスケジュール操作を説明します。バックエンドは旧 URL と実行を厳密に指定する変更 URL も保護します。

### Waterline サービス {#waterline-service}

:::warning 非推奨

`durableworkflow/waterline` サービスイメージは Server 3.52.1 で非推奨になりました。セキュリティ修正は 2027-06-30 まで提供され、それ以降はサポート対象外です。代わりに [Server に組み込まれた Waterline](#built-in-waterline) を使い、すべての `WATERLINE_*` 設定の対応を示す[移行ガイド](./waterline-migration.md)に従ってください。組み込み Composer パッケージは非推奨ではありません。

:::

公開イメージは独自の PHP・Laravel ランタイムを含みます。コンテナホストに PHP、Composer、Workflow パッケージは不要で、スタンドアロン Server のデータベースには接続しません。

次の例は、ホストポート `8080` のループバックにバインドし、独自 UI 状態を名前付きボリュームへ永続化し、一つの Server 名前空間へ接続します。

```bash
export WATERLINE_SERVER_ENDPOINT=https://workflow.example.com
export WATERLINE_SERVER_TOKEN=replace-with-a-server-token

docker run --detach \
  --name waterline \
  --restart unless-stopped \
  --publish 127.0.0.1:8080:8080 \
  --volume waterline-data:/data \
  --env WATERLINE_SERVER_ENDPOINT \
  --env WATERLINE_SERVER_TOKEN \
  --env WATERLINE_NAMESPACE=orders \
  --env WATERLINE_ACCESS_MODE=read_only \
  --env WATERLINE_ALLOW_UNAUTHENTICATED=true \
  --env APP_URL=https://waterline.example.com \
  durableworkflow/waterline:%%artifact.waterlineVersion%%
```

イメージ 2.16.0 以降を使用してください。2.14.0 のイメージと、Docker Hub に公開されたものの告知されなかった 2.15.0 のイメージには、CVE-2026-118514 と CVE-2026-118516 の影響を受ける Symfony 7.4.21 が含まれます。組み込みの Waterline はアプリケーション自身の Symfony パッケージを使うため、そちらを更新してください。

`APP_URL` が示す URL の `/waterline` を開きます。イメージはコンテナポート `8080` で待ち受けます。内部ポートを意図的に変える場合だけ `PORT` を設定してください。`WATERLINE_PATH` は既定の `waterline` URL 接頭辞を変更します。リポジトリには同じ接続境界の [Docker Compose サービス定義](https://github.com/durable-workflow/waterline/blob/main/deploy/docker-compose.service.yml)もあります。

サービスモードには独立した二つの認証層があります。

1. `WATERLINE_SERVER_TOKEN` は、PHP SDK が `WATERLINE_SERVER_ENDPOINT` を呼び出す際の bearer 認証情報です。ワークフロー、Worker、キュー、スケジュールの観測には Server の operator ロールが必要で、Server ヘルス・運用メトリクスには admin ロールが必要な場合があります。
2. ブラウザーと Waterline API のアクセスは、デプロイの入口の境界です。自己完結型イメージにはホスト Laravel のユーザーディレクトリがありません。そのため `WATERLINE_ALLOW_UNAUTHENTICATED=true` は、認証リバースプロキシの背後、または上記ループバックのようなプライベートインターフェースだけで使います。周囲の認証境界が整うまでは `false` にしてください。

`WATERLINE_NAMESPACE` は、調査したい名前空間に合わせます。全 SDK リクエストに送信されます。既定の `WATERLINE_ACCESS_MODE=read_only` は Waterline 内の変更操作をブロックします。`operator` は、必要なコマンドを許可する Server トークンがある場合だけ使います。

`/data` ボリュームは Waterline 所有の保存済みビュー、表示設定、Laravel ランタイム状態を保持します。既定では `/data/waterline.sqlite` にファイルベースの SQLite データベースを持ちます。Server のワークフロー履歴は含みません。独自状態を MySQL・PostgreSQL に置く場合は `DATABASE_URL` または通常の `DB_*` 設定を使います。

#### ヘルスとメトリクス {#health-and-metrics}

問いに応じて次のプローブを使います。

| インターフェース | 証明すること |
| --- | --- |
| `GET /up` | Waterline HTTP プロセスが起動し、応答できる。イメージの Docker ヘルスチェックはこのルートを使います。 |
| `GET /waterline/api/v2/health` | PHP SDK を通じて、名前空間単位の Server ヘルス、Worker 登録、タスクキューの証拠を組み立てられる。 |
| `GET /waterline/api/stats` | Waterline が使うダッシュボード総数と Server 由来の運用概要。 |
| Server の `GET /api/system/health` と `GET /api/system/operator-metrics` | Waterline から独立したネイティブ Server のヘルス・運用契約。 |

`/waterline/api/stats` は運用 JSON として扱い、Prometheus のスクレイプ先にはしません。Worker SDK メトリクス、ログ、トレース、カスタムテレメトリは引き続き Worker プロセスから取得します。`/up` は正常でも Waterline ヘルスや stats が利用不可なら、Waterline プロセス故障よりも、Server 接続、権限、名前空間、SDK 機能の境界を調べます。

#### ワークフローの可視性と運用操作 {#workflow-visibility-and-operator-actions}

サービスモードでは、一覧、選択実行詳細、履歴エクスポート、スケジュール、Worker 状態、タスクキューの証拠、シグナル、更新、クエリ、修復、キャンセル、強制終了、アーカイブは、PHP SDK を通じて設定先のスタンドアロン Server から投影します。Waterline のルート形式は [Waterline 運用者 API リファレンス](./waterline-operator-api.md)、基礎となる Server 契約は [Server API リファレンス](./polyglot/server-api-reference.md)のままです。

Waterline が表示するのは、設定した名前空間と接続先 Server 所有の実行だけです。組み込み実行は組み込み Waterline から、Server 管理の実行はサービスデプロイまたはネイティブ Server インターフェースから見ます。Waterline のバックエンド変更では、実行の移行や統合は行いません。

#### トラブルシューティングの境界 {#troubleshooting-boundaries}

| 症状 | 確認する境界 |
| --- | --- |
| `/up` 提供前にコンテナが終了する | 必須の `WATERLINE_SERVER_ENDPOINT`、書き込み可能な `/data`、有効な `PORT`、DB 設定、範囲を絞った起動時マイグレーションログを確認。 |
| Server 由来のビューが `401`・`403` を返す | `WATERLINE_SERVER_TOKEN` と Server ロールを確認。Waterline の入口の拒否は、別のプロキシまたは `WATERLINE_ALLOW_UNAUTHENTICATED` の問題です。 |
| 変更ルートが `waterline_read_only` を返す | 読み取り専用を維持するか、明示的に `WATERLINE_ACCESS_MODE=operator` を設定。Server トークンにもコマンド権限が必要です。 |
| 期待するワークフローがない | `WATERLINE_NAMESPACE`、Server エンドポイント、開始を受理したランタイムを確認。他の名前空間や組み込みランタイムは検索しません。 |
| `/up` 成功でもヘルス・stats・ビューが機能利用不可を報告する | Server API・CLI で接続先を直接検証し、トークンロールと、公開 Waterline/PHP SDK 組み合わせが必要メソッドを持つかを確認。 |
| サービスカタログルートが `backend_capability_unavailable` を報告する | サービスモードは組み込みの名前空間横断サービスカタログを複製しません。接続先 Server のネイティブサービスエンドポイントと API を使います。 |
| Waterline にカスタムメトリクスがない | Worker のメトリクスエクスポーターを調査。Waterline は永続的な運用の事実を報告し、任意のプロセスメトリクスは扱いません。 |

### 環境バナー {#waterline-environment-banner}

Waterline の環境バナーで本番と非本番のタブを区別できます。Server に組み込まれた Waterline は `DW_WATERLINE_ENV_NAME` と `DW_WATERLINE_ENV_COLOR` を読み、色は `blue`、`green`、`orange`、`purple`、`red`、`yellow`、`neutral` のいずれかの名前で指定します。下記の十六進数値からこれらの名前への変換は[移行ガイド](./waterline-migration.md#environment-badge-colors)にあります。

以下の変数は組み込み Laravel と独立したサービスイメージの両方で使えます。

```dotenv
WATERLINE_ENV_NAME=production
WATERLINE_ENV_COLOR="#dc3545"
```

`WATERLINE_ENV_COLOR` は CSP に対応した固定パレットから色を選びます。

| 受け付ける値 | バナーの色 |
| --- | --- |
| `#0d6efd` または `#2563eb` | 青 |
| `#198754` または `#28a745` | 緑 |
| `#6f42c1` または `#7746ec` | 紫 |
| `#dc3545` | 赤 |
| `#fd7e14` | オレンジ |
| `#ffc107` | 黄 |

それ以外の値は、`#ff0000` のような有効な十六進数色も含めてニュートラルな灰色になります。目的の色には表の値を使ってください。

組み込み Laravel では `config/waterline.php` の解決済み `env_name` と `env_color` が優先されます。公開済みの設定は環境変数に基づく値を上書きできます。環境に基づく設定を変更したら、アプリケーションの通常のデプロイ手順で設定キャッシュを再構築してください。

```bash
php artisan config:cache
```

バナーが `.env` と異なる場合は Waterline の解決済み設定を確認します。再構築までキャッシュ値が適用されます。独立サービスモードでは Waterline のデプロイ環境を更新し、コンテナーを再作成または再デプロイして新しい値を読み込ませます。これらは Waterline の表示設定なので、前述の Waterline サービスに適用してください。

## 一覧・詳細 API {#list-and-detail-api}

Waterline の一覧ビュー（`/waterline/api/flows/{bucket}`）と選択実行詳細（`/waterline/api/flows/{id}`）は、独自ダッシュボードやスクリプトで直接利用できる型付き JSON 契約を返します。[Waterline 運用者 API リファレンス](./waterline-operator-api.md)は、エンドポイント一覧、選択実行のフィールド分類、履歴エクスポート、操作可否、スケジュール、保存済みビュー、設定、運用操作契約を記載します。

### 操作可否の契約 {#actionability-contract}

Waterline は一覧行、選択実行詳細、履歴エクスポートに、バージョン付きの操作可否契約を付けます。利用側は `actionability_contract.schema = waterline.actionability` と `actionability_contract.version = 1` を以下のフィールドの契約識別子として扱います。

実行単位の `actionability` は、選択実行を修復できるかを示します。

| フィールド | 意味 |
| --- | --- |
| `repair_state` | `repairable`、`blocked`、`not_needed`、`unknown` のいずれか。 |
| `repairable` | `repair_state = repairable` の真偽値による略記。 |
| `blocked_reason` | `repair_state = blocked` の場合の安定した理由コード。 |
| `status_bucket` | 実行単位の判断に使った Waterline バケット。 |
| `closed_reason` | 実行が終了している場合の永続的な終了理由。 |
| `task_problem` | 実行にタスク単位の問題を検出したか。 |
| `diagnostic_only_evidence` | 子の証拠行の少なくとも一つが参考情報であり、再開元ではない場合 true。 |

`activities`、`waits`、`timers`、`exceptions`、`logs`、タイムライン・エクスポートの各証拠行も、独自の `actionability` を持つ場合があります。

| フィールド | 意味 |
| --- | --- |
| `state` | 有効な修復元なら `actionable`、それ以外は `diagnostic_only`。 |
| `repair_source` | 修復可能な規範情報源に裏付けられた行だけ true。 |
| `diagnostic_only` | 再開元として使ってはいけない場合 true。 |
| `history_authority` | `typed_history`、`mutable_open_fallback`、`failure_row_fallback`、`unsupported_terminal_without_history` などの規範情報源。 |
| `history_unsupported_reason` | 未対応のフォールバック履歴の安定した理由コード。 |

自動化は、`actionability.repair_state`、`actionability.repairable`、行単位の `actionability.repair_source` に基づき、修復、再開、リプレイの操作を許可すべきです。`diagnostic_only = true` の行は、有用な失敗やフォールバックメタデータを含んでも、永続的な再開元にはなりません。`history_authority = unsupported_terminal_without_history` は診断証拠だけです。ブロック理由は説明しますが、安全に進捗を再構築する十分な型付き履歴を証明しません。

## Waterline からのコントロールプレーン操作 {#control-plane-actions-from-waterline}

運用者は詳細ビューから直接、キャンセル、強制終了、修復、アーカイブできます。各操作は同じ実行 ID への `POST` に対応し、結果状態付きの `200`、または現在状態で無効なら `409` を返します。

Server に組み込まれた Waterline は、サインイン中のセッションで各コマンドを Server に送ります。どのコマンドを表示するかはセッションのロールで決まり、Server はすべてのリクエストを検査します。

サービスイメージでは、Waterline は PHP SDK を通じてサポートするコマンドを転送します。変更には `WATERLINE_ACCESS_MODE=operator` と、コマンド権限を持つ Server 認証情報の両方が必要です。Waterline がなくても Server API・CLI を直接使用できます。

## 関連ガイド {#related-guides}

- [Server の組み込み Waterline への移行](./waterline-migration.md)は、非推奨のサービスイメージからの置き換えを説明します。
- [実行保証と冪等性](./constraints/execution-guarantees.md)は、運用証拠を形作るリプレイ、リトライ、リース期限切れ、永続結果の契約を説明します。
- [運用者の運用範囲](./operator-operating-envelope.md)は、ヘルス、キュー状態、再構築、エクスポート、アーカイブ、トポロジーの期待を一つの運用契約に結び付けます。
- [失敗と復旧](./failures-and-recovery.md)は、ダッシュボードの事実の背後にある、リトライ枯渇、リトライ不可の失敗、タイムアウト、修復の動作を説明します。
- [AI 支援による開発](./ai-assisted-development.md)は、状態診断時にエージェントが使うべき Server、Waterline、CLI、LLM 可読契約を示します。
