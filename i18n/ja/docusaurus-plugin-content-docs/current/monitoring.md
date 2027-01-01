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
  - 修復状態
---

# 監視 {#monitoring}

[Waterline](#built-in-waterline) は、ワークフローの状態を確認するための Server の Web ページです。Server に含まれており、`DW_WATERLINE_ENABLED=true` で有効にします。[CLI](./polyglot/cli.mdx) と [Server API](./polyglot/server-api-reference.md) では、Waterline を有効にしているかどうかにかかわらず、同じ情報を確認できます。

Durable Workflow には二つの可観測性プレーンがあります。

| プレーン | 正しい情報源 | 典型的な質問 |
| --- | --- | --- |
| 永続状態 | Server の API と Waterline、履歴エクスポート | 開始したか。現在の実行はどれか。どのシグナル、更新、タイマー、アクティビティ、リトライ、失敗がコミットされたか。今どの運用操作が安全か。 |
| Worker・ランタイムのテレメトリ | キュー Worker ログ、SDK メトリクス記録器、Prometheus/OpenMetrics エンドポイント、アプリケーショントレース | Worker はポーリングしているか。タスクに何秒かかるか。エクスポーターは設定済みか。カスタムメトリクスは Worker プロセス外へ送られたか。 |

Waterline は、意図的に Worker メトリクスを置き換えません。アクティビティや Worker コードでカスタムメトリクスを記録した場合は、Worker のテレメトリエンドポイントをスクレイプします。Waterline は、そのランタイムの信号を永続ワークフロー履歴と現在の実行状態に関連付けるために使います。

Worker・クライアントの設定も運用インターフェースと別です。名前空間を所有するランタイムへ接続する際は、言語ガイドとともに、[Go SDK API リファレンス](https://pkg.go.dev/go.durable-workflow.com/sdk)、生成済み [PHP SDK API リファレンス](https://php.durable-workflow.com/api/)、[Python SDK API リファレンス](https://python.durable-workflow.com/)、[Rust SDK API リファレンス](https://rust.durable-workflow.com/)、[TypeScript SDK API リファレンス](https://typescript.durable-workflow.com/)を使用してください。

Worker テレメトリに繰り返しの取得、遅延完了の競合、停止したリースがある場合は、このガイドと[実行保証と冪等性](./constraints/execution-guarantees.md)を併読してください。この契約は、少なくとも一回の配送で生じる不確実性と、永続結果の重複を分離し、重複して見える証拠から誤った運用判断をしないようにします。

Go SDK は、共通のクライアントと Worker の計測項目を `metrics.Recorder` に報告します。別モジュールの `otel` は、それらを OpenTelemetry の meter に適合させます。[Go のメトリクスとログ](https://go.durable-workflow.com/sdk/metrics/#Recorder)を参照してください。

Rust SDK は、差し替え可能なメトリクスレコーダーと任意の `metrics-prometheus` アダプターを提供します。既定は no-op で、スクレイプエンドポイントとエクスポーターのライフサイクルはアプリケーションが所有します。正確な名前、上限付きタグ、プロセス観測の制限については、[Rust のメトリクス設定と公開済みの例](https://rust.durable-workflow.com/durable_workflow/guide/observing/index.html#metrics)を参照してください。

## OpenTelemetry によるトレース {#opentelemetry-tracing}

任意の OpenTelemetry トレースで、プロセスをまたぐアプリケーションリクエスト、ワークフロータスク、アクティビティ試行を関連付けます。実行を管理するランタイムに合った設定を選んでください。

### トレースの設定 {#set-up-tracing}

SDK のテレメトリーを有効にする前に、アプリケーションの provider、サンプリング、propagator、上限付きのエクスポートを設定してください。[Go のトレースガイド](https://go.durable-workflow.com/sdk/otel/)、[PHP ガイド](https://php.durable-workflow.com/operate/tracing/)、[Python ガイド](https://python.durable-workflow.com/telemetry/)、[Rust API](https://rust.durable-workflow.com/durable_workflow/telemetry/)を参照してください（英語）。

| Runtime | 伝播の範囲 |
| --- | --- |
| Server | [`DW_OBSERVABILITY_CONTEXT_ENABLED=true`](./polyglot/server-config-reference.md#native-server-3x) を設定すると、Server はワークフローの開始、シグナル、更新、キャンセルで呼び出し元の W3C `traceparent` を受け付け、オプトインしたワークフローとアクティビティのポーリングでそれを配信します。`GET /api/cluster/info` の Worker capability で `observability_context` を通知します。`tracestate` や baggage は保持せず、認証が無効な場合は capability を通知しません。 |
| Go SDK | `otel` モジュールのトレースインターセプターによる、オプトインのタスク・試行 span。クライアントは明示的に渡された W3C trace parent（`tracecontext.WithTraceParent`）を転送し、アクティビティとワークフローのログには実行のトレース ID が含まれます。実験的な `worker.Config.StartWorkflowTrace` フックは、各ワークフロー取得のトレースコンテキストをアプリケーションのトレーサーに渡します。 |
| PHP、Python、Rust SDK | 任意のタスク・試行 span とスコープ付きログ相関。呼び出し元コンテキストの永続的な伝播には、Server が通知する正確な capability が必要です。欠落または不正な場合、タスクごとの独立したトレースになります。 |

trace、run、activity、attempt、request の ID は別々です。baggage は既定で空の許可リストに制限され、link には含まれません。provider と exporter はアプリケーションが管理します。突然の終了でテレメトリーが失われる場合があり、replay は exactly-once エクスポートを保証しません。業務結果の確認には永続履歴を使用してください。

## Waterline のビュー {#waterline-views}

### ダッシュボードビュー {#dashboard-view}

![Waterline ダッシュボード](https://raw.githubusercontent.com/durable-workflow/waterline/refs/heads/main/docs/screenshots/dashboard.png)

ダッシュボードは、実行中の総数、最近の実行カウンター、フリート全体のメトリクスを表示し、作業が流れているか、停止しているか、失敗しているかを一目で把握できます。

### ワークフロービュー {#workflow-view}

![Waterline ワークフロー詳細](https://raw.githubusercontent.com/durable-workflow/waterline/refs/heads/main/docs/screenshots/workflow-detail.png)

ワークフロー詳細ビューは、一つの実行の永続タイムラインを表示します。発生したアクティビティ、シグナル、タイマー、子ワークフローを順番に示し、それぞれの入力、出力、時間を表示します。

## 停滞した実行 {#stuck-runs}

開いている実行にはそれぞれ、何を待っているかを示す `liveness_state` と、`liveness_reason` の説明文があります。どちらも実行詳細、一覧の行、履歴エクスポートに表示されます。

| 状態 | 意味 |
| --- | --- |
| `workflow_task_ready`, `activity_task_ready`, `timer_task_ready` | タスクがワーカーを待っています。 |
| `workflow_task_leased`, `activity_task_leased`, `timer_task_leased` | ワーカーがタスクを保持しています。 |
| `workflow_task_claim_failed`, `activity_task_claim_failed`, `timer_task_claim_failed` | Server が[タスクをワーカーに渡せませんでした](#hand-out-failed)。 |
| `workflow_task_waiting_for_compatible_worker`, `activity_task_waiting_for_compatible_worker`, `timer_task_waiting_for_compatible_worker` | この実行と互換性のある登録済みワーカーがありません。 |
| `timer_scheduled` | タイマーを待っています。 |
| `waiting_for_signal`, `waiting_for_condition`, `waiting_for_child` | シグナル、条件の変化、または子ワークフローを待っています。 |
| `waiting_for_unknown` | Server が把握している未完了のものはありません。たとえば、TypeScript のワークフローが自身の Promise を待っている場合です。シグナルまたはアップデートで実行が続きます。 |
| `activity_running_without_task` | アクティビティが開いたタスクなしで実行中です。作業が二重に実行されないよう、修復は待機します。 |
| `workflow_replay_blocked` | ワークフローのコードが実行に合っていません。[履歴をリプレイできない](./features/versioning.md#blocked-run)か、[無効なものを求めています](#invalid-step)。Server が自動的に再び試します。 |
| `repair_needed` | 実行を続ける信頼できる手段がありません。たとえばリースの期限切れ、ディスパッチの失敗、タスクの欠落の後です。ワーカーが失敗を繰り返すワークフロータスクも含みます。 |
| `closed` | 実行は終了しています。 |

### Server が渡せないタスク {#hand-out-failed}

ワークフローのために保存されたデータの一部が読めないと、Server はそのタスクをワーカーに渡せません。ほかのワークフローは続行します。Server は長くても 5 分おきに、自動的にもう一度試します。何が問題で、次にいつ試すかは、`dw workflow:describe <workflow-id>` と Waterline に表示されます。

**対処方法:** この状態が続く場合は、`dw workflow:terminate <workflow-id>` でワークフローを終了します。

Server API では、実行の `task_attention` に同じ内容があり、`reason` は `task_hand_out_failed` です。コードが合わない実行では `workflow_replay_blocked`、ワーカーがタスクを何度も失う実行では `workflow_task_lease_lost` になります。`GET /api/workflows?task_attention=true` で、これらをすべて一覧できます。

### コードが無効なものを求めるワークフロー {#invalid-step}

たとえば、制限時間が 0 のアクティビティや、`int` 型の検索属性に入れたテキストです。このようなステップは、何度繰り返しても有効になりません。ワークフローは失敗せず、止まったまま、どのフィールドがなぜ間違っているかを示します。`dw workflow:describe <workflow-id>` と Waterline に表示され、Server API では `task_attention` の `message` に入ります。

> The run_timeout_seconds of the child workflow "shipping.parcel" must be a whole number of at least 1. It is 0.

**対処方法:** コードを直してデプロイします。ワークフローは今の位置から続きます。Server は長くても 5 分おきに、自動的にもう一度試します。すぐに試すには `dw workflow:repair <workflow-id>` を使います。無効なステップより前に終わっていたローカルアクティビティは、もう一度実行されません。

次の二つの場合も、同じ表示になります。

- **ワーカーが記録済みの値を読めない。** たとえば、型が変わったシグナルです。
- **同じタスクが 5 回続けて失敗した。** エラーの内容は問いません。SDK 自身が無効なステップを拒否したか、ワークフローに必要なサービスが利用できない可能性があります。

**名前の先頭と末尾には空白を置けません。** これは、アクティビティ型、子ワークフロー型、条件キー、`patched("fix ")` のような変更 ID、サービスオペレーションの名前、ほかのワークフローへのシグナルの名前と ID に当てはまります。

### タスク問題フィルター {#task-problem-filter}

ワークフロータスクに問題がある実行は `task_problem = true` です。一覧は `task_problem`（Waterline の Task Problem）で絞り込めます。`task_problem_badge.code` で種類がわかります。

- `replay_blocked` (Task Failure): ワークフローのコードが実行に合っていません。
- `active` (Task Problem): ワークフロータスクの作業が欠けている、再試行中、または現在配信できません。
- `history` (Task History): 実行は以前、ワークフロータスクの修復またはリプレイの回復を必要としました。

### メトリクスとヘルス {#stuck-run-metrics}

`dw system:operator-metrics` は、問題のある各状態の開いている実行を数えます。終了した実行は数えません。

| フィールド | 意味 |
| --- | --- |
| `operator_metrics.runs.replay_blocked` | `workflow_replay_blocked` の開いている実行。 |
| `operator_metrics.runs.oldest_replay_blocked_at`, `operator_metrics.runs.max_replay_blocked_age_ms` | 最も長くブロックされている実行がブロックされた時刻と、その経過時間。 |
| `operator_metrics.runs.repair_needed`, `operator_metrics.runs.oldest_repair_needed_at`, `operator_metrics.runs.max_repair_needed_age_ms` | `repair_needed` について同じもの。 |

助言用のヘルスチェック `replay_blocked_runs`（カテゴリ `correctness`）は、リプレイ停止中の開いている実行がある間 `warning` を報告します。

### Server のワークフロータスク失敗 {#server-workflow-task-failures}

Server は失敗したワークフロータスクを `GET /api/system/metrics` の `metrics.dw_workflow_task_consecutive_failures` で報告します。

- `max_consecutive_failures`: 名前空間内の失敗したワークフロータスクのうち最大の試行回数。最初の失敗を 1 と数えます。
- `failed_task_count`: 失敗したワークフロータスクの数。
- `by_workflow_type`: 最大 20 のワークフロー型。`max_consecutive_failures` の大きい順で、それぞれに `max_consecutive_failures` と `failed_task_count` があります。残りは `suppressed_workflow_type_count` と `suppressed_failed_task_count` に入ります。

`max_consecutive_failures` が上がり続けたらアラートを出してください。ワークフロータスクが完了せず、ワーカー上で失敗を繰り返しています。

### 修復 {#repair}

- `workflow_replay_blocked`: 記録済みの履歴をリプレイできるワークフローコードをデプロイするか（[バージョニング](./features/versioning.md)を参照）、[無効なステップ](#invalid-step)を直します。実行は自動的に再開します。修復するとすぐに試します。
- `repair_needed`: 実行を修復するか、修復パスに任せます（`dw system:repair-pass`）。Server は `POST /api/workflows/{workflowId}/runs/{runId}/repair` も受け付けます。

修復の内容は[障害と復旧](./failures-and-recovery.md)を参照してください。

### ネイティブ Server の実行デバッグ所見 {#native-run-debug-findings}

Waterline で対象の実行を開き、タイムラインで最後に記録されたイベントを確認します。CLI で実行の名前空間を選択し、`dw debug workflow <workflow-id> --run-id <run-id> --output=json` で同じ実行を調べます。`execution.liveness_state` は通常の待機状態を示し、`findings` は配信や復旧の問題の診断に使います。デバッグ出力が示す保留中の処理は件数に上限があります。

| `diagnostic_status` | 確認すること |
| --- | --- |
| `waiting` | 現在の待機と、次に予定されているイベントを確認します。シグナルやタイマーを待つ実行は、それが来るまで動かないことがあります。 |
| `pending_work` | 準備済みまたはリース済みのタスクと、そのキューを調べます。所見を使って、Worker、ルーティング、容量のどの問題かを見分けます。 |
| `queue_backlog` | キューの滞留時間と Worker の状態を確認します。滞留だけでは、この実行が動かない理由は特定できません。 |
| `needs_attention` | 修復を試みる前に、所見と直近の失敗を調べます。 |
| `running`、`terminal` | タイムラインで直近の進捗、または最終的な結果を確認します。 |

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
| `workflow_replay_blocked` | ワークフローのコードが履歴をリプレイできないか、[無効なもの](#invalid-step)を求めています。合うコードをデプロイすると、実行は自動的に再開します。 |
| `no_compatible_worker` | キューのアクティブな Worker が示していない互換性マーカーが必要です。そのマーカーに対応する Worker を復旧します。 |
| `no_update_capable_worker` | 準備済みタスクが受理済みの更新を運んでいますが、そのキューで実行の型を扱うアクティブな Worker のどれも受け取れません。`update_fleet_reason` が不足しているものを示します。`update_capability_missing`（どれも `workflow_updates` を示していない）、`protected_update_capability_missing`（どれも保護された更新引数を受け付けない）、`update_not_declared`（どれも更新の名前を宣言していない）です。更新ハンドラーを登録する Worker を起動します。 |
| `workflow_build_draining` | タスクに割り当て停止中のビルドが必要です。処理を受け付ける場合はビルドを再開し、互換 Worker のポーリングを確認します。 |
| `no_eligible_workflow_worker` | タスクのビルドと型に対応するアクティブな Worker がありません。対応する Worker を起動して登録とポーリングを確認します。 |
| `workflow_definition_routing_blocked` | 準備済みタスクに適格なワークフロー定義の経路がありません。実行のルーティング要件とキュー上の Worker が公開する定義を確認します。 |

空きスロットなしの所見には、適格な全 Worker の最新のスロット報告が必要です。報告が古い場合や欠けている場合、空き容量は不明です。[タスクキューの受け入れ制御](./polyglot/task-queue-admission.md)を参照してください。

## Waterline のデプロイとアクセス {#waterline-deployment-and-access}

### Server への組み込み {#built-in-waterline}

Waterline は Server に含まれており、既定では無効です。次の設定を一つ加えると有効になります。

```dotenv
DW_WATERLINE_ENABLED=true
```

`https://<server>/waterline/` を開き、Server トークンでサインインします。`/ops/waterline` のような別の絶対パスで提供するには `DW_WATERLINE_PATH` を設定します。公開されているすべての Server イメージに UI が含まれており、バイナリの増加は約 283 KiB です。

- **サインイン。** 各利用者は `viewer`、`operator`、`admin` のいずれかのトークン、またはそれらのロールを持つランタイム認証情報を貼り付けます。Server はそれを `HttpOnly` のセッション Cookie と交換し、トークン自体は保存しません。viewer（`DW_VIEWER_TOKEN`）はすべてのページを読み、ワークフローのクエリを実行できます。変更には operator または admin ロールが必要です。Worker 用とメトリクス用の認証情報ではサインインできません。
- **セッション**の有効期間は最大 `DW_WATERLINE_SESSION_TTL_SECONDS`（既定 8 時間）で、`DW_WATERLINE_SESSION_IDLE_SECONDS`（既定 30 分）使われないと終了します。セッションは Server のデータベースに保存されるため、どのノードでも受け付けられます。
- **オリジン。** Waterline は専用のオリジンで提供し、TLS を終端してパスを変更せずに転送するプロキシの背後に置きます。`http://localhost` では HTTPS なしで使えます。
- **英語のみ。** 組み込み UI には英語以外のインターフェース言語はありません。
- **外部ホスト不要。** CDN などの外部ホストから何も読み込まないため、エアギャップ環境でも動作し、テレメトリも送信しません。

リバースプロキシやセッション API を含む動作の全体は [Server リファレンス（英語）](https://github.com/durable-workflow/server/blob/main/docs/server-reference.md#operator-ui-waterline)にあります。

### 環境バナー {#waterline-environment-banner}

本番環境には専用の色を付けて、テスト環境と取り違えないようにします。

```dotenv
DW_WATERLINE_ENV_NAME=production
DW_WATERLINE_ENV_COLOR=red
```

色は `blue`、`green`、`orange`、`purple`、`red`、`yellow`、`neutral` のいずれかです。

### Waterline イメージからの移行 {#from-the-image}

`durableworkflow/waterline` は、Waterline が Server の一部になる前からある独立したコンテナです。セキュリティ修正は 2027 年 6 月 30 日まで提供されます。切り替えの間は、両方を並行して動かせます。

1. Server に `DW_WATERLINE_ENABLED=true` を設定します。
2. 共有の `WATERLINE_SERVER_TOKEN` の代わりに、各自に専用のトークンを渡します。閲覧には `DW_VIEWER_TOKEN`、変更には `DW_OPERATOR_TOKEN` を使います。トークンがなければ誰も入れません。
3. 利用者が知っているホスト名を Server に向けます。プロキシがパスから `/waterline` を取り除かないようにしてください。
4. コンテナを停止し、そのデータベースと `WATERLINE_*` の設定を削除します。

次の設定は名前が変わりました。ほかの設定はすべてなくなりました。

| イメージ | Server |
| --- | --- |
| `WATERLINE_PATH=waterline` | `DW_WATERLINE_PATH=/waterline`（スラッシュ付き） |
| `WATERLINE_ENV_NAME` | `DW_WATERLINE_ENV_NAME` |
| `WATERLINE_ENV_COLOR` | `DW_WATERLINE_ENV_COLOR`（値は `#dc3545` のような数値ではなく、上の一覧にある名前） |
| `WATERLINE_WORKER_STALE_AFTER_SECONDS` | `DW_WORKER_STALE_AFTER_SECONDS` |

保存済みのビューは引き継がれません。一覧のアドレスにフィルターが含まれるようになったので、ブックマークしてください。`/waterline/api/` を読み取るスクリプトは、代わりにトークンを付けて [Server の API](./polyglot/server-api-reference.md#waterline) を使います。

Laravel アプリケーションに Waterline パッケージを組み込んでいる場合、変更は必要ありません。

## Waterline からのコントロールプレーン操作 {#control-plane-actions-from-waterline}

運用者は詳細ビューから直接、キャンセル、強制終了、修復、アーカイブできます。実行の現在の状態で行えない操作は、Server が `409` で拒否します。

Server に組み込まれた Waterline は、サインイン中のセッションで各コマンドを Server に送ります。どのコマンドを表示するかはセッションのロールで決まり、Server はすべてのリクエストを検査します。

各ページに対応するルートは、[Waterline が使うルート](./polyglot/server-api-reference.md#waterline)にまとめてあります。

## 関連ガイド {#related-guides}

- [実行保証と冪等性](./constraints/execution-guarantees.md)は、運用証拠を形作るリプレイ、リトライ、リース期限切れ、永続結果の契約を説明します。
- [失敗と復旧](./failures-and-recovery.md)は、ダッシュボードの事実の背後にある、リトライ枯渇、リトライ不可の失敗、タイムアウト、修復の動作を説明します。
- [コーディングエージェントで Durable Workflow を使う](./agent-operating-loop.md)では、ワークフローが止まっている理由をエージェントが調べるためのコマンドを紹介しています。
