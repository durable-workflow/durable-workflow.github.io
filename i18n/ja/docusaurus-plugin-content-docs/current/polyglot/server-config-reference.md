---
sidebar_position: 3
title: Server 設定リファレンス
description: Durable Workflow Server の環境変数、既定値、従来の名前、データベース設定のリファレンス。
tags:
  - server
  - config
  - reference
  - operations
keywords:
  - Durable Workflow Server 設定
  - DW 環境変数
  - Server 環境監査
  - ワークフロー Server 環境
---

# Server 設定リファレンス {#server-config-reference}

このページは、Durable Workflow Server の運用者向け `DW_*` 環境変数の一覧です。デプロイ用テンプレートの作成や本番設定の確認に使用してください。Server は、[実行基盤の変数](#runtime-infrastructure-variables)に挙げたデータベース変数も読み込みます。

## Server が設定を読み込む方法 {#native-server-3x}

Server はプロセス起動時に一度だけ環境変数を読み込み、設定キャッシュを持ちません。設定を変更するには、Server プロセスを再起動または置換してください。Server が適用できない設定があると、起動は止まります。起動エラーには、設定名、受け付ける値、理由が示されます。

Server 3.68.0 以降は、`durable-workflow.invocable-carriers.config` ファイルのパスである `DW_INVOCABLE_CARRIERS_PATH` を読み込みます。このファイルには、呼び出し可能なキャリア（`invocable_http`）にバインドされたサービス呼び出しが到達してよいエンドポイントだけを列挙します。Server は起動時に一度だけこのファイルを読み込み、ファイルが無効な場合は、該当するキャリアと規則を示すメッセージを出して起動を拒否します。[サービス呼び出しの呼び出し可能なキャリア](./invocable-carrier.md#service-call-invocable-carriers)と、Server リファレンスの [Invocable carriers](https://github.com/durable-workflow/server/blob/main/docs/server-reference.md#invocable-carriers) を参照してください。

ネイティブ 3.9.1 は、運用者が公開するローカルの観測に基づく、オプトイン方式のストレージ受付制御をサポートします。`DW_STORAGE_ADMISSION_FILE` にそのファイルの絶対パスを、`DW_STORAGE_ADMISSION_SOURCE` に想定するソース識別子を設定します。`DW_STORAGE_ADMISSION_MAX_AGE_SECONDS` の既定値は 15 です（許容範囲は 1〜300）。パスとソースの両方が未設定の場合、この機能は無効です。観測が存在しない、無効、または古い場合、新しい処理は `503 storage_admission_unavailable` で拒否されます。観測が `draining` または `fenced` の場合は `503 storage_pressure` で拒否されます。readiness も 503 を返しますが、データベースのヘルスは 200 のままの場合があります。[公開済みの 3.9.1 ファイル読み取り側の検証](https://github.com/durable-workflow/server/issues/951#issuecomment-6853859351)は、これらのケースと、ファイルのアトミックな置き換え後の回復を確認しています。物理的なクォータ測定は検証対象外です。これは受付制御であり、書き込みフェンスやバイト予約ではありません。

ネイティブ 3.9.2 では、すでに開いた観測ファイルのディスクリプターが root または Server の実効 UID の所有であることも必須です。所有者が異なる場合は `storage_admission_unavailable` として安全側に失敗します。所有者・種類・モード・内容のチェックは同じディスクリプターを使います。運用者は引き続き、信頼できる親ディレクトリと、意図した読み取り専用のコンテナマッピングを用意する必要があります。ランタイムは親ディレクトリの所有権を強制しません。[公開済みの 3.9.2 の修正](https://github.com/durable-workflow/server/releases/tag/3.9.2#storage-admission-observation-ownership)は、物理的なコレクターの受け入れを確立するものではなく、ドレイン中の完了アップロードの許容も追加しません。

Server の各プロセスは最大 4 本のデータベース接続を開きます。クエリタスクには、名前空間ごとに保留中またはリース中 16 件という固定の上限があります。それを超える新規クエリは、HTTP `429` と `query_task_queue_full` で拒否されます。タスクの並行数を制限するには、各 SDK Worker のスロット数と Worker 数を調整してください。[タスクキューの受け入れ制御](/docs/polyglot/task-queue-admission)を参照してください。

Server は次の設定も読み込みます。

- `DW_BIND_ADDRESS`：待ち受けアドレス。バイナリの既定値は `127.0.0.1:8080` で、公開イメージは `0.0.0.0:8080` を設定します。
- `DW_RUST_MAINTENANCE_LOOP`：`1` または `true` で、プロセス内のタイマー・スケジュールループに修復処理（タスク修復とアクティビティのタイムアウト）を追加します。公開イメージには独立したスケジューラーがないため、`1` を設定しています。
- `DW_RUST_EXPERIMENTAL`：リリースバージョンを持たない開発ビルドでのみ `1` が必要です。リリースイメージでは不要です。
- `DW_V2_LIMIT_HISTORY_TRANSACTION_ROWS`（従来名 `WORKFLOW_V2_LIMIT_HISTORY_TRANSACTION_ROWS`）：一回のワークフロータスク完了が一つのトランザクションで書き込める行数の上限です。
- `DW_WORKER_LEASE_CREDENTIAL`、`DW_WORKER_REGISTRATION_RETENTION_SECONDS`、`DW_HTTP_ACCESS_LOG`、`DW_HTTP_BODY_READ_TIMEOUT_SECONDS`、`DW_TRANSITION_RUN_SNAPSHOT`、および履歴の警告とファンアウトのしきい値。これらとその他すべての設定は、[Server の環境変数リファレンス](https://github.com/durable-workflow/server/blob/main/docs/server-reference.md#environment-variable-reference)で説明しています。
- `DW_VIEWER_TOKEN`：読み取り専用の `viewer` トークンです。他のどのトークンとも異なる値にする必要があります。
- `DW_WATERLINE_ENABLED`（既定 `false`）、`DW_WATERLINE_PATH`（既定 `/waterline`）、`DW_WATERLINE_COOKIE_SECURE`（既定 `true`）、`DW_WATERLINE_SESSION_TTL_SECONDS`（既定 `28800`）、`DW_WATERLINE_SESSION_IDLE_SECONDS`（既定 `1800`）、`DW_WATERLINE_ENV_NAME` と `DW_WATERLINE_ENV_COLOR`（従来名 `WATERLINE_ENV_NAME` と `WATERLINE_ENV_COLOR`）：3.52.1 からの[組み込み Waterline UI](/docs/monitoring#built-in-waterline) の設定です。
- `DW_ACTIVITY_FAILURE_CAUSES_ENABLED`（既定 `false`、3.54.0 から）：`true` または `1` で、リモートアクティビティの失敗レポートに原因チェーンを受け入れ、`activity_failure_cause_chain` ケイパビリティを通知します。`true`、`false`、`1`、`0` 以外の値では起動を拒否します。オフにしても、保持済みのチェーンとそのリーダー制限は残ります。展開の順序は[アクティビティ失敗の原因チェーン](/docs/failures-and-recovery#activity-failure-cause-chains)を参照してください。
- Avro JSON のスイッチ（いずれも既定 `false`）：`DW_AVRO_JSON_ACTIVITY_ARGUMENTS_ENABLED`（3.43.0 から）、`DW_AVRO_JSON_SIGNAL_INPUT_ENABLED`（3.53.0 から）、`DW_AVRO_JSON_SELECTED_RUN_SIGNAL_INPUT_ENABLED` と `DW_AVRO_JSON_SIGNAL_WITH_START_INPUT_ENABLED`（3.54.0 から）、および 3.55.0 からの `DW_AVRO_JSON_ACTIVITY_WORKER_INPUT_ENABLED`、`DW_AVRO_JSON_WORKFLOW_WORKER_INPUT_ENABLED`、`DW_AVRO_JSON_WORKFLOW_TASK_RESPONSES_ENABLED`、`DW_AVRO_JSON_STRICT_ACTIVITY_WORKERS_ENABLED`、`DW_AVRO_JSON_STRICT_WORKFLOW_WORKERS_ENABLED`、さらに 3.56.0 からの `DW_AVRO_JSON_UPDATE_INPUT_ENABLED` と `DW_AVRO_JSON_MESSAGE_STREAM_INPUT_ENABLED`。いずれも `true`、`false`、`1`、`0` を受け付けます。それ以外の値、または必要なスイッチがオフのままオンにしたスイッチがあると、起動を拒否します。各スイッチの内容と展開の順序は [Avro JSON Worker と JSON 専用の strict Worker](/docs/polyglot/avro-json-workers/) を参照してください。

## 変更が反映されるタイミング {#how-changes-take-effect}

ローリング変更中は、各レプリカが起動時の設定を適用します。そのため、同じリクエストが、ある API レプリカでは受け付けられ、別のレプリカでは拒否される場合があります。制限を一貫して切り替える必要がある場合は、次の手順を使用します。

1. 呼び出し元からの新規送信を一時停止し、対象 API レプリカを入口のルーティングから外します。処理中のリクエストは完了させます。
2. すべてのレプリカに同じ設定を適用し、再起動または置換します。
3. 起動ログの設定エラー、準備状態、変更した制限の動作を確認してから、入口と呼び出し元の送信を再開します。[デプロイと準備状態のガイド](/docs/deployment#readiness-contract)を参照してください。

データベースに保存される運用設定は、別のライフサイクルに従います。以下の変更が成功すると、Server を再起動せずに、その後の操作で新しい値を使用できます。

| 設定 | 即時変更 | 範囲と制限 |
| --- | --- | --- |
| Namespace の説明と保持 | [`PUT /api/namespaces/{namespace}`](/docs/polyglot/server-api-reference#namespace-and-storage)、または [`dw namespace:update`](/docs/polyglot/cli-reference#namespace-and-search-attribute-commands) | 保持ポリシーはその後の保持処理に適用されます。変更しても削除済みのデータは戻りません。[Server の保持設定](/docs/polyglot/server#retention)を参照してください。 |
| Namespace の外部ペイロード保存ポリシー | [`PUT /api/namespaces/{namespace}/external-storage`](/docs/features/external-payload-storage#configuring-a-namespace) | 保存済みの Namespace ポリシーを変更します。プロセス設定の変更には、引き続き上記の再起動が必要です。既存実行が参照するオブジェクトへのアクセスを維持してください。 |
| Namespace の検索属性定義 | [`POST` / `DELETE /api/search-attributes`](/docs/polyglot/server-api-reference#schedules-and-search-attributes) | 後続リクエストが使用する登録情報を更新します。ワークフロー履歴を書き換えたり、環境変数によるサイズ・個数制限を置き換えたりはしません。 |

このリファレンスの `DW_*` の既定値と上限は、保存済み状態を変更する明示的なコントロールプレーン操作が文書化されている場合を除き、プロセス設定です。Server は設定ファイルの変更をポーリングしません。

## 契約の適用方法 {#how-the-contract-is-enforced}

Server は起動時に、未知の `DW_*` 変数や従来の名前を検出すると警告します。警告を出して起動する代わりに起動を拒否させるには、`DW_ENV_AUDIT_STRICT=1` を設定します。

```bash
DW_ENV_AUDIT_STRICT=1
DW_AUTH_DRIVER=token
DW_AUTH_TOKEN="${DW_AUTH_TOKEN}"
DW_ADMIN_TOKEN="${DW_ADMIN_TOKEN}"
DW_OPERATOR_TOKEN="${DW_OPERATOR_TOKEN}"
DW_WORKER_TOKEN="${DW_WORKER_TOKEN}"
```

従来の名前はフォールバック専用です。新しいデプロイでは常に `DW_*` 名を使ってください。Server が従来の値を引き続き使用できる場合でも、警告は解消すべき移行作業として扱います。

## Server の識別情報とモード {#server-identity-and-mode}

| 変数 | 既定値 | 用途 | 従来の別名 |
| --- | --- | --- | --- |
| `DW_SERVER_ID` | ホスト名 | この Server プロセスの識別子。クラスターのディスカバリーで `server_id` として報告されます。レプリカごとに別の値を設定してください。 | `WORKFLOW_SERVER_ID` |
| `DW_SERVER_KEY` | 未設定 | スケジュール一覧の継続トークンに署名する鍵。未設定の場合、Server は `APP_KEY`、次に `DW_AUTH_TOKEN` を使います。すべてのレプリカに同じ値を設定してください。 | - |

## 認証 {#authentication}

| 変数 | 既定値 | 用途 | 従来の別名 |
| --- | --- | --- | --- |
| `DW_AUTH_DRIVER` | `token` | `token` だけを受け付けます。開発ビルドは `none` も受け付けますが、その場合すべてのリクエストを管理者として受け入れます。 | `WORKFLOW_SERVER_AUTH_DRIVER` |
| `DW_AUTH_TOKEN` | 必須 | 必須の共有 Bearer トークン。ロール別トークンがなければ、すべての権限を持ちます。ロール別トークンを一つでも設定すると管理者トークンとして働き、Worker のルートには使えなくなります。 | `WORKFLOW_SERVER_AUTH_TOKEN` |
| `DW_WORKER_TOKEN` | 未設定 | Worker の登録、ポーリング、ハートビート、完了用 Bearer トークン。 | `WORKFLOW_SERVER_WORKER_TOKEN` |
| `DW_OPERATOR_TOKEN` | 未設定 | 読み取りおよび運用者向けコントロールプレーン操作用 Bearer トークン。 | `WORKFLOW_SERVER_OPERATOR_TOKEN` |
| `DW_ADMIN_TOKEN` | 未設定 | Namespace、保持設定などの管理変更用 Bearer トークン。 | `WORKFLOW_SERVER_ADMIN_TOKEN` |

本番環境では、ロール別の認証情報を使用してください。

## Worker のポーリングと受付制限 {#worker-polling-and-admission}

これらの値は、ロングポーリングの時間と、ノードが保持するポーリングの数を制御します。

| 変数 | 既定値 | 用途 | 従来の別名 |
| --- | --- | --- | --- |
| `DW_WORKER_POLL_TIMEOUT` | `30` | 要求が `timeout_seconds` を省略した場合の既定待機時間。SDK の指定が優先され、SDK の上限ではありません。[経路全体のタイムアウト予算](../deployment.md#worker-long-poll-timeout-budgets)を参照してください。 | `WORKFLOW_SERVER_WORKER_POLL_TIMEOUT` |
| `DW_WORKER_LONG_POLL_MAX_CONCURRENT` | 未設定 | ワークフローとアクティビティのポーリングを待機させておく数の、ノード全体の上限。上限を超えて待機することになるポーリングには、`429 long_poll_capacity_exhausted` と `Retry-After: 1` を直ちに返します。未設定なら無制限です。`0` はすべての待機を拒否します。クエリタスクのポーリングには別の上限があります。 | `WORKFLOW_SERVER_WORKER_LONG_POLL_MAX_CONCURRENT` |
| `DW_WORKER_LONG_POLL_RESERVED_HTTP_WORKERS` | 未設定 | リクエストプールのデータベース接続のうち、Worker のポーリングによる確認が使わず、ヘルス、準備状態、コントロールプレーンのリクエスト用に空けておく数。未設定なら確保しません。 | `WORKFLOW_SERVER_WORKER_LONG_POLL_RESERVED_HTTP_WORKERS` |
| `DW_EXPIRED_WORKFLOW_TASK_RECOVERY_SCAN_LIMIT` | `5` | 一回のポーリング確認で、応答のない Worker 一つにつき回収する、リース済みワークフロータスク数の上限。1 以上。 | `WORKFLOW_SERVER_EXPIRED_WORKFLOW_TASK_RECOVERY_SCAN_LIMIT` |

Sticky 実行には Server イメージ専用の環境変数はありません。各 SDK の Sticky 実行については、[サービスモードの対応表](/docs/polyglot/portable-worker-affinity/)を参照してください。

## Worker プロトコルとクエリ転送 {#worker-protocol-and-query-transport}

| 変数 | 既定値 | 用途 | 従来の別名 |
| --- | --- | --- | --- |
| `DW_HISTORY_PAGE_SIZE_DEFAULT` | `500` | Worker による履歴読み取りの既定ページサイズ。 | `WORKFLOW_SERVER_HISTORY_PAGE_SIZE_DEFAULT` |
| `DW_HISTORY_PAGE_SIZE_MAX` | `1000` | Worker による履歴読み取りで受け付けるページサイズの上限。どのページも 1～1000 個のイベントを含みます。 | `WORKFLOW_SERVER_HISTORY_PAGE_SIZE_MAX` |
| `DW_UPDATE_VALIDATION_TIMEOUT` | `10` | 受け付け前の同期 Update バリデーターの結果を、コントロールプレーンが待つ秒数。 | `WORKFLOW_SERVER_UPDATE_VALIDATION_TIMEOUT` |
| `DW_UPDATE_VALIDATION_LEASE_TIMEOUT` | `5` | Update 検証タスクのリースが維持され、代わりの検証対応 Worker が再試行できるようになるまでの秒数。 | `WORKFLOW_SERVER_UPDATE_VALIDATION_LEASE_TIMEOUT` |
| `DW_QUERY_TASK_TIMEOUT` | `min(max(DW_WORKER_POLL_TIMEOUT + 15, 40), 55)` | コントロールプレーンが Worker からのクエリタスク応答を待つ秒数。 | `WORKFLOW_SERVER_QUERY_TASK_TIMEOUT` |
| `DW_QUERY_TASK_LEASE_TIMEOUT` | `DW_WORKFLOW_TASK_TIMEOUT` | Worker に渡すクエリタスクのリースタイムアウト。1 秒以上。リースが元のクエリの期限を超えることはありません。 | `WORKFLOW_SERVER_QUERY_TASK_LEASE_TIMEOUT` |
| `DW_QUERY_TASK_TTL_SECONDS` | `180` | Server がクエリタスクの結果行を保持する最短の秒数。クエリのタイムアウトとリースタイムアウトの都合で必要な場合は、より長く保持します。 | `WORKFLOW_SERVER_QUERY_TASK_TTL_SECONDS` |
| `DW_QUERY_TASK_POLL_TIMEOUT` | `5` | アイドル状態の Worker によるクエリタスクのポーリングが、それぞれ待機する最大秒数。 | `WORKFLOW_SERVER_QUERY_TASK_POLL_TIMEOUT` |
| `DW_QUERY_TASK_POLL_MAX_CONCURRENT` | 未設定 | クエリタスクと更新検証のポーリングを待機させておく数の、ノード全体の上限。`DW_WORKER_LONG_POLL_MAX_CONCURRENT` とは別です。保留中のクエリタスクは、ポーリングが待機に入る前に取得されます。未設定なら無制限です。 | `WORKFLOW_SERVER_QUERY_TASK_POLL_MAX_CONCURRENT` |
| `DW_WORKFLOW_TASK_TIMEOUT` | `60` | ワークフロータスクの既定リースタイムアウト（秒）。 | `WORKFLOW_TASK_TIMEOUT` |
| `DW_ACTIVITY_TASK_TIMEOUT` | `300` | アクティビティタスクの既定リースタイムアウト。1～86400 秒の整数。それ以外の値では起動を拒否します。 | `ACTIVITY_TASK_TIMEOUT` |
| `DW_WORKER_STALE_AFTER_SECONDS` | `max(DW_WORKER_HEARTBEAT_INTERVAL_SECONDS * 3, 30)` | Worker のハートビート後、その登録が古いと見なされるまでの秒数。 | `WORKFLOW_SERVER_WORKER_STALE_AFTER_SECONDS` |
| `DW_WORKER_HEARTBEAT_INTERVAL_SECONDS` | `10` | Worker 登録とハートビート応答で SDK に通知する間隔（秒）。 | `WORKFLOW_SERVER_WORKER_HEARTBEAT_INTERVAL_SECONDS` |

## 制限、保持、メトリクス {#limits-retention-and-metrics}

これらはリクエスト境界とデータ増加を制御する設定です。アプリケーションが頻繁に上限へ近づく場合は、すぐに上限を引き上げるのではなく、ペイロードの縮小、外部ペイロード保存、continue-as-new を優先してください。

| 変数 | 既定値 | 用途 | 従来の別名 |
| --- | --- | --- | --- |
| `DW_HISTORY_RETENTION_DAYS` | `30` | Namespace に上書きがない場合、閉じた実行の履歴を保持する既定日数。1～365 の整数。それ以外の値では起動を拒否します。 | `WORKFLOW_HISTORY_RETENTION_DAYS` |
| `DW_MAX_PAYLOAD_BYTES` | `2097152` | 一つのペイロードのシリアライズ済みバイト数の上限。 | `WORKFLOW_MAX_PAYLOAD_BYTES` |
| `DW_EXTERNAL_PAYLOAD_MAX_BYTES` | `67108864` | 認証付き外部ペイロードのアップロード・取得で受け付けるエンコード済みサイズの上限（64 MiB）。 | `WORKFLOW_SERVER_EXTERNAL_PAYLOAD_MAX_BYTES` |
| `DW_EXTERNAL_PAYLOAD_REQUEST_TIMEOUT` | `30` | Server がクライアントに通知するアップロード・取得リクエストのタイムアウト予算（秒）。 | `WORKFLOW_SERVER_EXTERNAL_PAYLOAD_REQUEST_TIMEOUT` |
| `DW_EXTERNAL_PAYLOAD_UPLOAD_EXPIRY` | `3600` | アップロードされた外部ペイロードを、取得先未確定のまま不透明な参照が期限切れになるまで保持できる秒数。 | `WORKFLOW_SERVER_EXTERNAL_PAYLOAD_UPLOAD_EXPIRY` |
| `DW_MAX_MEMO_BYTES` | `262144` | スケジュールのメモのシリアライズ済みバイト数の上限。ワークフロー実行のメモは `DW_V2_LIMIT_MEMO_SIZE_BYTES` で制限します。 | `WORKFLOW_MAX_MEMO_BYTES` |
| `DW_MAX_SEARCH_ATTRIBUTES` | `100` | 一つのワークフローの検索属性数の上限。 | `WORKFLOW_MAX_SEARCH_ATTRIBUTES` |
| `DW_MAX_SEARCH_ATTRIBUTE_KEY_LENGTH` | `128` | 検索属性キー一つのバイト長の上限。 | `WORKFLOW_MAX_SEARCH_ATTRIBUTE_KEY_LENGTH` |
| `DW_MAX_SEARCH_ATTRIBUTE_VALUE_BYTES` | `2048` | 検索属性の文字列値一つのバイト数の上限。 | `WORKFLOW_MAX_SEARCH_ATTRIBUTE_VALUE_BYTES` |
| `DW_MAX_PENDING_ACTIVITIES` | `2000` | クラスターのディスカバリーで `limits.max_pending_activities` として通知される値。Server が実際に適用する上限は `DW_V2_LIMIT_PENDING_ACTIVITIES` です。 | `WORKFLOW_MAX_PENDING_ACTIVITIES` |
| `DW_MAX_PENDING_CHILDREN` | `2000` | クラスターのディスカバリーで `limits.max_pending_children` として通知される値。Server が実際に適用する上限は `DW_V2_LIMIT_PENDING_CHILDREN` です。 | `WORKFLOW_MAX_PENDING_CHILDREN` |
| `DW_COMPRESSION_ENABLED` | `true` | リクエストの `Accept-Encoding` が許可する場合、1024 バイト以上の JSON レスポンスを gzip または deflate で圧縮します。 | `WORKFLOW_SERVER_COMPRESSION_ENABLED` |

## Server のリクエスト境界の制限 {#server-request-boundary-limits}

独立 Server は、タスク、シグナル、更新、クエリがコントロールプレーンに達する前に HTTP 境界で別の上限を適用します。データベース行を書かずに `422 validation_failed`（本文全体は `413 payload_too_large`）で直ちに拒否し、原因を知らせます。

| 制限 | 既定値 | 設定 | 制限するもの |
|---|---|---|---|
| 本文サイズ | 2 MiB | `DW_MAX_PAYLOAD_BYTES` | HTTP 本文の総バイト数。ただしワークフロータスクの完了を除く（次の行） |
| ワークフロータスク完了サイズ | 32 MiB（本文サイズの 16 倍） | `DW_MAX_PAYLOAD_BYTES` から算出 | コマンド付きでワークフロータスクを完了するリクエスト。各コマンドの引数には引き続きペイロードごとの上限が適用される |
| メモサイズ | 256 KiB | スケジュールは `DW_MAX_MEMO_BYTES`、実行は `DW_V2_LIMIT_MEMO_SIZE_BYTES` | `POST /workflows` と `POST /schedules` のシリアライズ済みメモ |
| 検索属性数 | 100 | `DW_MAX_SEARCH_ATTRIBUTES` | 名前空間の登録済みカスタム属性数 |
| 検索属性キー長 | 128バイト | `DW_MAX_SEARCH_ATTRIBUTE_KEY_LENGTH` | 開始時の単一 SA キー長 |
| 検索属性値サイズ | 2 KiB | `DW_MAX_SEARCH_ATTRIBUTE_VALUE_BYTES` | 開始時の各文字列（配列は各要素） |
| シグナル・更新・クエリ名 | 256バイト | 固定 | 名前の URL パスセグメント |
| `workflow_id` 長 | 128文字 | 固定 | `POST /workflows` の ID |
| `workflow_type` / `task_queue` / `business_key` | 255文字 | 固定 | `POST /workflows` の文字列 |
| `request_id` | 255文字 | 固定 | シグナル・更新・キャンセル・強制終了の重複排除トークン |
| `reason` | 1,000文字 | 固定 | キャンセル・強制終了・アーカイブの理由 |

`DW_MAX_PAYLOAD_BYTES=0` は、通常のリクエストとワークフロータスクの完了に対して 0 バイトの上限を設定します。そのため、Server は空でない本文を拒否します。

Native 3.9.2 は Signal と Update のコマンドキーに対し、受理処理全体で既存の 255 Unicode コードポイント上限を適用します。255 文字のマルチバイト `request_id` は受理し、256 文字は受理せず拒否します。これは [3.9.1 の UTF-8 バイト数による拒否](https://github.com/durable-workflow/server/issues/934#issuecomment-6853943056)を修正します。再試行キーには body の `request_id` を使います。HTTP `X-Request-Id` ヘッダーはコマンドキーではありません。

3.9.2 の新規のキー付き Signal と受理済み Update のレシートは、リテラルの `request_id` を `retained:false`、`intent_verified:true` とともに返します。保持済みレシートはそのキーを `retained:true` とともに返し、元のコマンド・run・Update ID を保持します。現在の intent 証明は `intent_verified:true`、intent 導入前の互換 legacy 読み取りは `intent_verified:false` です。キーなしと bridge のレシートは従来どおりです。競合とあいまいさによる拒否、およびそれに対応するクライアントのリリースについては、[公開済み修正](https://github.com/durable-workflow/server/releases/tag/3.9.2#command-keys-and-receipts)と[Signal と Update のコマンドキー](./server-api-reference.md#command-keys)を参照してください。

`GET /api/cluster/info` の `limits` に現在値を公開し、クライアントが実行時に確認できます。

```json
{
  "limits": {
    "max_payload_bytes": 2097152,
    "max_memo_bytes": 262144,
    "max_search_attributes": 100,
    "max_search_attribute_key_length": 128,
    "max_search_attribute_value_bytes": 2048,
    "max_operation_name_length": 256,
    "max_pending_activities": 2000,
    "max_pending_children": 2000
  }
}
```

検証エラーは標準形式で `reason: "validation_failed"` と、該当フィールド（`signal_name`、`update_name`、`query_name`、`search_attributes`、`memo` など）をキーにした `validation_errors` を返します。サイズ拒否は `reason: "payload_too_large"` と `413` です。

### native ワーカーコマンドの名前と ID {#native-worker-command-name-limits}

表は保存先の文字数上限を示します。下記の runtime のバイト数チェックも適用されます。workflow ID の行は開始 API の別の上限です。子呼び出しのフィールドには、ほかのコマンドより厳しい上限があります。

| フィールド | 最大文字数 | 対象 |
|---|---|---|
| `workflow_id` | 128 | `POST /api/workflows` |
| `activity_type` | 191 | Activity コマンド |
| `signal_name` | 191 | `open_signal_wait` |
| `condition_key` / `condition_definition_fingerprint` | 191 | `open_condition_wait` |
| `connection` | 255 | ワーカーコマンド |
| `queue` | 255 | `start_child_workflow` 以外のワーカーコマンド |
| `workflow_type` | 255 | `continue_as_new` |
| `workflow_type` / `queue` | 191 | `start_child_workflow` |

native 3.8.0 と 3.9.1 にも、UTF-8 バイト数のチェックが残ります。`activity_type`、`open_signal_wait.signal_name`、明示的な `schedule_activity.queue`、`continue_as_new.workflow_type` / `queue` には、パーサーの 255 バイト上限があります（`422 invalid_request`）。子の `workflow_type` と `queue` には追加の 191 バイトチェックがあり、`422 unsupported_child_options` を返す場合があります。たとえば `é` を 128 個並べた Activity 型は 256 バイトとなり、128 文字しかなくても拒否されます。新しい文字数チェックは、これらのバイト数チェックを削除しません。

長すぎる名前には、何も書き込む前に、`commands.0.activity_type` などのフィールドを示す `422 validation_failed` を返します。上記の HTTP 操作名の 256 バイト上限は別の制限です。

### ワークフロータスク完了サイズ {#workflow-task-completion-size}

コマンド付きでワークフロータスクを完了するリクエスト（`POST /api/worker/workflow-tasks/{id}/complete` と `POST /api/worker/activity-tasks/{id}/continuation/complete`）は `DW_MAX_PAYLOAD_BYTES` の 16 倍まで許可されます。既定の 2 MiB なら 32 MiB です。専用の設定はありません。完了の中でも、各コマンドの引数には引き続きペイロードごとの上限が適用されます。

この予算は、クラスター情報の `limits.max_workflow_task_completion_bytes` で確認できます。エンベロープとメタデータを含む、エンコード済みのリクエスト本文全体が対象です。自分で計算せず、この値を使ってください。

それより大きい完了は、何も記録される前に `413 payload_too_large` と `limit_kind: workflow_task_completion_bytes` で拒否されます。タスクをリプレイしても同じコマンドが生成されるため、完了を再送しても同じ拒否になります。PHP、Python、Rust の Worker は再送しません。`Structural limit exceeded: workflow_task_completion_bytes:` で始まり両方のサイズを示すメッセージで実行を一度だけ失敗させ、Server はその失敗を `failure_category = structural_limit` として記録します。

完了を上限内に収めるには：

- 大きなファンアウトを、複数のワークフロータスクにまたがる小さなバッチに分割します。
- 処理を子ワークフローに移すか、continue-as-new を使います。
- 外部 payload ストレージは、対応している payload 配置にだけ使ってください。Activity continuation のコマンド引数は inline のままです。Activity や結果のアップロード許可は、その引数への参照配置を許可しません。

## 起動時の監査 {#startup-audit}

| 変数 | 既定値 | 用途 | 従来の別名 |
| --- | --- | --- | --- |
| `DW_ENV_AUDIT_STRICT` | `0` | `1` にすると、監査で未知の `DW_*` 名や従来の名前が見つかった場合に起動を拒否します。 | - |

## ワークフローエンジンの設定 {#workflow-engine-settings}

ワークフローエンジンの次の設定には、`DW_V2_*` の接頭辞が付きます。

| 変数 | 既定値 | 用途 | 従来の別名 |
| --- | --- | --- | --- |
| `DW_V2_CONTINUE_AS_NEW_EVENT_THRESHOLD` | `10000` | continue-as-new を推奨する履歴イベント数。 | `WORKFLOW_V2_CONTINUE_AS_NEW_EVENT_THRESHOLD` |
| `DW_V2_CONTINUE_AS_NEW_SIZE_BYTES_THRESHOLD` | `5242880` | continue-as-new を推奨する、シリアライズ済み履歴のバイト数。 | `WORKFLOW_V2_CONTINUE_AS_NEW_SIZE_BYTES_THRESHOLD` |
| `DW_V2_HISTORY_EXPORT_SIGNING_KEY` | 未設定 | 履歴エクスポートの認証に使用する任意の HMAC キー。 | `WORKFLOW_V2_HISTORY_EXPORT_SIGNING_KEY` |
| `DW_V2_HISTORY_EXPORT_SIGNING_KEY_ID` | 未設定 | 署名付き履歴エクスポートと一緒に記録するキー識別子。 | `WORKFLOW_V2_HISTORY_EXPORT_SIGNING_KEY_ID` |
| `DW_V2_UPDATE_WAIT_COMPLETION_TIMEOUT_SECONDS` | `10` | リクエストが `wait_timeout_seconds` を省略した場合に、更新が終端状態に達するまで Server が待つ秒数。60 を超える値は 60 として扱います。 | `WORKFLOW_V2_UPDATE_WAIT_COMPLETION_TIMEOUT_SECONDS` |
| `DW_V2_LIMIT_PENDING_ACTIVITIES` | `2000` | 一つの実行が保持できる、保留中または実行中のアクティビティ数。 | `WORKFLOW_V2_LIMIT_PENDING_ACTIVITIES` |
| `DW_V2_LIMIT_PENDING_CHILDREN` | `1000` | 一つの実行が保持できる、開いている子ワークフロー数。 | `WORKFLOW_V2_LIMIT_PENDING_CHILDREN` |
| `DW_V2_LIMIT_PENDING_TIMERS` | `2000` | 一つの実行が保持できる、保留中のタイマー数。 | `WORKFLOW_V2_LIMIT_PENDING_TIMERS` |
| `DW_V2_LIMIT_PENDING_SIGNALS` | `5000` | 一つの実行が保持できる、受信済みのシグナル数。 | `WORKFLOW_V2_LIMIT_PENDING_SIGNALS` |
| `DW_V2_LIMIT_PENDING_UPDATES` | `500` | 一つの実行が保持できる、受理済みの更新数。 | `WORKFLOW_V2_LIMIT_PENDING_UPDATES` |
| `DW_V2_LIMIT_PAYLOAD_SIZE_BYTES` | `2097152` | シリアライズ済みペイロード一つのバイト数。 | `WORKFLOW_V2_LIMIT_PAYLOAD_SIZE_BYTES` |
| `DW_V2_LIMIT_MEMO_SIZE_BYTES` | `262144` | ワークフロー実行のメモのバイト数。 | `WORKFLOW_V2_LIMIT_MEMO_SIZE_BYTES` |
| `DW_V2_LIMIT_HISTORY_TRANSACTION_SIZE` | `5000` | 一回のワークフロータスク完了で書き込める履歴イベント数。 | `WORKFLOW_V2_LIMIT_HISTORY_TRANSACTION_SIZE` |
| `DW_V2_LIMIT_HISTORY_TRANSACTION_BYTES` | `134217728` | 一回のワークフロータスク完了で書き込める履歴のバイト数。`0` にすると制限を無効にします。未設定なら完了サイズ上限の 4 倍で、16 MiB を下回ることはありません。 | `WORKFLOW_V2_LIMIT_HISTORY_TRANSACTION_BYTES` |
| `DW_V2_MATCHING_ROLE_QUEUE_WAKE` | `true` | `false` または `0` にすると、メンテナンスループの修復処理が無効になります。この処理は、期限切れのタスクと孤立したタスクを回収します。Server には別の修復プロセスがないため、設定しないでください。 | `WORKFLOW_V2_MATCHING_ROLE_QUEUE_WAKE` |
| `DW_V2_TASK_REPAIR_LOOP_THROTTLE_SECONDS` | `5` | 間引きの対象となるタスク修復処理の最小間隔（秒）。プロセス内のすべての範囲で共有します。`0` にすると間引きを無効にします。 | `WORKFLOW_V2_TASK_REPAIR_LOOP_THROTTLE_SECONDS` |

## 外部ペイロードのクォータ {#external-payload-quotas-and-s3}

| 変数 | 既定値 | 目的 | 旧名 |
| --- | --- | --- | --- |
| `DW_EXTERNAL_PAYLOAD_COMPLETION_MAX_BYTES` | `unset` | lease 付き completion の不変 upload slots 全体での異なるバイト数。未設定なら `DW_EXTERNAL_PAYLOAD_MAX_BYTES` を使います。 | `WORKFLOW_SERVER_EXTERNAL_PAYLOAD_COMPLETION_MAX_BYTES` |
| `DW_EXTERNAL_PAYLOAD_MAX_BYTES_PER_NAMESPACE` | `unset` | namespace の外部 payload の累積バイト上限。準備済みと処理中のオブジェクトを数え、未設定なら無制限です。 | `WORKFLOW_SERVER_EXTERNAL_PAYLOAD_MAX_BYTES_PER_NAMESPACE` |
| `DW_EXTERNAL_PAYLOAD_MAX_OBJECTS_PER_NAMESPACE` | `unset` | namespace の外部 payload のオブジェクト数上限。準備済みと処理中を数え、未設定なら無制限です。 | `WORKFLOW_SERVER_EXTERNAL_PAYLOAD_MAX_OBJECTS_PER_NAMESPACE` |
| `DW_EXTERNAL_PAYLOAD_HARD_MAX_BYTES_PER_NAMESPACE` | `unset` | namespace の上書きにも適用される、外部 payload の累積バイト数の hard limit。 | `WORKFLOW_SERVER_EXTERNAL_PAYLOAD_HARD_MAX_BYTES_PER_NAMESPACE` |
| `DW_EXTERNAL_PAYLOAD_HARD_MAX_OBJECTS_PER_NAMESPACE` | `unset` | namespace の上書きにも適用される、外部 payload のオブジェクト数の hard limit。 | `WORKFLOW_SERVER_EXTERNAL_PAYLOAD_HARD_MAX_OBJECTS_PER_NAMESPACE` |
| `DW_EXTERNAL_PAYLOAD_NAMESPACE_OVERRIDES` | `{}` | namespace をキーに `max_bytes` と `max_objects` のクォータを上書きする JSON。 | `WORKFLOW_SERVER_EXTERNAL_PAYLOAD_NAMESPACE_OVERRIDES` |

## 調整、ストレージ、ランタイム {#coordination-storage-and-runtime-controls}

| 変数 | 既定値 | 目的 | 旧名 |
| --- | --- | --- | --- |
| `DW_OBSERVABILITY_CONTEXT_ENABLED` | `false` | `true` または `1` にすると、ワークフローの開始、シグナル、更新、キャンセルで呼び出し元の W3C `traceparent` を受け付け、オプトインしたポーリングで渡します。 | - |
| `DW_STORAGE_ADMISSION_FILE` | `unset` | ストレージ逼迫の観測を読む任意のローカル読み取り専用ファイル。無効または古い観測は書き込みを拒否します。 | - |
| `DW_STORAGE_ADMISSION_SOURCE` | `unset` | 受付判断用の観測に含まれるストレージリソースの想定識別子。 | - |
| `DW_STORAGE_ADMISSION_MAX_AGE_SECONDS` | `15` | ストレージ観測の最大経過秒数。1〜300秒です。 | - |
| `DW_RUNTIME_CREDENTIALS_ENABLED` | `false` | データベースに永続化され namespace に束縛された runtime bearer 認証情報を admin API で管理できるようにします。 | `WORKFLOW_SERVER_RUNTIME_CREDENTIALS_ENABLED` |

## 実行基盤の変数 {#runtime-infrastructure-variables}

Server は、`DW_*` の設定のほかに次の変数を読み込みます。

| 分類 | 変数 | 用途 |
| --- | --- | --- |
| アプリケーション | `APP_KEY` | `DW_SERVER_KEY` が未設定の場合に、スケジュール一覧の継続トークンに署名します。 |
| データベース | `DB_CONNECTION`、`DB_HOST`、`DB_PORT`、`DB_DATABASE`、`DB_USERNAME`、`DB_PASSWORD`、`DB_SOCKET`、`DB_URL`、`DB_SSLMODE`（`DB_SSL_MODE`）、`DB_SSLROOTCERT`（`DB_SSL_ROOT_CERT`）、`MYSQL_ATTR_SSL_CA` | Server のデータベース接続。[データベース TLS](#database-tls) を参照。 |

## データベース TLS {#database-tls}

同じデータベースを使うすべての Server レプリカとすべてのスキーマコマンド（`schema-bootstrap`、`schema-upgrade`、`schema-check`）に、これらを設定してください。PostgreSQL の既定値は `prefer` です。MySQL と MariaDB は、モード未指定時にはそれぞれの既定の接続設定を使います。いずれの既定値も、認証された暗号化接続を保証しません。

| `DB_SSLMODE` | PostgreSQL | MySQL / MariaDB |
| --- | --- | --- |
| `disable` | TLS なし。 | TLS なし。矛盾する TLS オプションは拒否。 |
| `allow`, `prefer` | 暗号化・接続先の識別を保証しない日和見的 TLS。 | 拒否。 |
| `require` | 暗号化必須。 | 暗号化必須。 |
| `verify-ca` | 暗号化と信頼できる証明書チェーンが必須。 | 拒否。Server は、ホスト名の検証を伴わないチェーンだけの検証を提供しない。 |
| `verify-full` | 暗号化、信頼できるチェーン、ホスト名の一致が必須。 | 暗号化、信頼できるチェーン、ホスト名の一致が必須。 |

`DB_SSL_MODE` は `DB_SSLMODE`、`DB_SSL_ROOT_CERT` は `DB_SSLROOTCERT` の別名です。証明書を検証する場合、すべての Server コンテナに、指定パスで読み取れる CA バンドルをマウントしてください。MySQL/MariaDB の明示的な `verify-full` では `MYSQL_ATTR_SSL_CA` も CA を指定できます。正規名・別名・URL の設定が矛盾すると起動を拒否します。必須 TLS は明示的な TCP ホスト名を必要とし、Unix ソケットは拒否されます。

```dotenv
DB_CONNECTION=pgsql
DB_HOST=database.example.com
DB_SSLMODE=verify-full
DB_SSLROOTCERT=/run/database-ca/ca.pem
```

証明書の DNS ホスト名を使ってください。Helm では `externalDatabase.sslMode` と `externalDatabase.tls.existingSecret` / `caKey` を設定します。インストール・アップグレード前に Secret を作成してください。チャートは、Server の Pod とスキーマ更新フックに CA をマウントします。

## コンテナのログ {#container-logs}

Server はログを標準エラーに書き込むため、`docker logs` または `kubectl logs` で収集できます。

## 移行時の注意事項 {#migration-notes}

古いデプロイを移行する場合は、まず公開名へ変更し、旧名は未設定にします。両方が設定されている場合、運用時は `DW_*` の値を基準として考え、旧名を削除してください。

```bash
# Before
WORKFLOW_SERVER_AUTH_DRIVER=token
WORKFLOW_SERVER_OPERATOR_TOKEN=operator-secret

# After
DW_AUTH_DRIVER=token
DW_OPERATOR_TOKEN=operator-secret
```

移行後は `DW_ENV_AUDIT_STRICT=1` で Server イメージを起動し、変数の誤記、古いエイリアス、旧手順書からコピーされた設定を検出してください。
