---
sidebar_position: 3
title: Server API リファレンス
description: Durable Workflow Server のコントロールプレーン、Worker プレーン、名前空間、ストレージ、スケジュール、システム各エンドポイントの HTTP リファレンス。
tags:
  - server
  - API
  - reference
  - control-plane
keywords:
  - Durable Workflow Server API
  - コントロールプレーンバージョンヘッダー
  - Worker プロトコルエンドポイント
  - 外部ペイロードストレージ API
---

# Server API リファレンス {#server-api-reference}

スタンドアロン Server はバージョン付き HTTP+JSON API を公開します。Server を直接呼ぶ SDK、スクリプト、ブリッジアダプター、運用手順書を作るときに、このページを使います。デプロイと設定は [Server ガイド](/docs/polyglot/server)、`dw` を呼ぶ場合は [CLI コマンドリファレンス](/docs/polyglot/cli-reference)を使ってください。

## ヘッダーとバージョニング {#headers-and-versioning}

Server に別の認証ドライバーが設定されていない限り、認証するすべてのリクエストは Bearer トークンを使います。

```http
Authorization: Bearer <token>
X-Namespace: default
Content-Type: application/json
Accept: application/json
```

コントロールプレーンルートには次が必要です。

```http
X-Durable-Workflow-Control-Plane-Version: 2
```

Worker プレーンルートには次が必要です。

```http
X-Durable-Workflow-Protocol-Version: 1.0
```

Server は `GET /api/cluster/info` から対応バージョンと機械可読契約を公開します。長時間動く自動化の開始前にそこでバージョンを検出するべきです。欠落または未対応のコントロールプレーンバージョンは、`missing_control_plane_version`、`unsupported_control_plane_version` など名前付き理由で安全側に失敗します。

検証、コード生成、ずれの検査には、この文章リファレンスではなく規範的な[プラットフォームプロトコル仕様](/docs/platform-protocol-specs)カタログを使います。コントロールプレーン OpenAPI、Worker プロトコルの OpenAPI と AsyncAPI、`cluster_info` JSON Schema、関連する履歴、Waterline、修復・対処可能性のスキーマへリンクしています。

## ディスカバリーとヘルス {#discovery-and-health}

ロードバランサー、SDK ブートストラップ、互換性検査は次のルートを使います。

| メソッド | パス | 認証 | 用途 |
| --- | --- | --- | --- |
| `GET` | `/api/health` | 不要 | 生存確認：`status` とデータベースの検査。 |
| `GET` | `/api/ready` | 不要 | 準備状態の確認：`status` と、それを決めるデータベースの検査。 |
| `GET` | `/api/cluster/info` | 必要 | Server ID、対応 SDK 範囲、コントロールプレーン・Worker プロトコル契約、ペイロードコーデック、制限、機能。 |

例:

<!-- docs-example id="server.cluster-info.curl" -->
```bash
curl -sS "$DURABLE_WORKFLOW_SERVER_URL/api/cluster/info" \
  -H "Authorization: Bearer $DURABLE_WORKFLOW_AUTH_TOKEN" \
  -H "X-Namespace: default" | jq '.control_plane.version, .worker_protocol.version'
```

`/api/cluster/info` は対応バージョンを広告するエンドポイントなので、意図的にコントロールプレーンバージョンヘッダーを要求しません。応答から判断する方法は、[Server の対応機能を調べる](./discover-server-support.md)を参照してください。

:::note PHP Server 2.x
この節の残りの部分は PHP Server 2.x について説明しています。ネイティブ Server 3.x は `topology`、`coordination_health`、`checks.migrations`、`checks.workflow_v2` を送信せず、`topology_role_unavailable` を返すこともありません。
:::

### 公開トポロジー概要 {#public-topology-summary}

`GET /api/health` と `GET /api/ready` は両方とも、実装済みのヘルス概要契約による最上位の `topology` オブジェクトを返します。コントロールプレーン認証、名前空間解決、広範な `/api/cluster/info` ディスカバリーが成功する前に、どのノードがプローブに答えたかを特定する場合に使います。

公開概要は必ず次を含みます。

- `topology.schema`
- `topology.version`
- `topology.current_shape`
- `topology.current_process_class`
- `topology.current_roles`
- `topology.execution_mode`
- `topology.matching_role.queue_wake_enabled`
- `topology.matching_role.shape`
- `topology.matching_role.wake_owner`
- `topology.matching_role.task_dispatch_mode`
- `topology.matching_role.partition_primitives`
- `topology.matching_role.backpressure_model`
- `topology.matching_role.discovery_limits.poll_batch_cap`
- `topology.matching_role.discovery_limits.availability_ceiling_seconds`
- `topology.matching_role.discovery_limits.wake_signal_ttl_seconds`
- `topology.matching_role.discovery_limits.workflow_task_lease_seconds`
- `topology.matching_role.discovery_limits.activity_task_lease_seconds`

`topology.matching_role.discovery_limits` は固定されたマッチングロールの数値契約です。`poll_batch_cap` はポーリング1回で返す実行可能タスク行の最大バッチ、`availability_ceiling_seconds` は利用可能になったばかりのタスクが1秒未満の時刻ずれを許容できるよう `available_at` に適用するバックエンド間の許容幅、`wake_signal_ttl_seconds` は既定の `CacheLongPollWakeStore` シグナル TTL、`workflow_task_lease_seconds` / `activity_task_lease_seconds` はワークフロー・アクティビティの既定タスクリース期間です。Worker と下流ツールはこれらをマッチングロールの正本契約として読むため、値を厳しくすることはプロトコルレベルの変更で、フィールド名の変更も破壊的変更です。

最上位の準備状態 `status` が `not_ready` でも `/api/ready` は同じ `topology` を返すため、ブートストラップの阻害要因がある間も `server_http_node`、`scheduler_node`、`matching_node`、`execution_node` の応答を区別できます。

例:

<!-- docs-example id="server.health.topology.curl" -->
```bash
curl -sS "$DURABLE_WORKFLOW_SERVER_URL/api/health" | jq '{
  status,
  topology: {
    schema: .topology.schema,
    version: .topology.version,
    current_shape: .topology.current_shape,
    current_process_class: .topology.current_process_class,
    current_roles: .topology.current_roles,
    execution_mode: .topology.execution_mode,
    matching_role: .topology.matching_role
  }
}'
```

### 準備状態の阻害要因 {#readiness-blockers}

`GET /api/ready` は最上位の `status` と機械可読の `checks` を返します。2つの検査が、Server がロールアウト安全性ヘルスを安全に評価できるかを定義します。

- `checks.migrations` はブートストラップ・移行の制限。`repository_exists`、`pending_migrations`、`adoptable_migrations`、`blocking_migrations`、`missing_tables`、`operator_surface`、`readiness_contract` を公開する。
- `adoptable_migrations` は、既存のワークフローテーブルに移行履歴の取り込みだけが必要なことを意味する。Server は準備完了を保ち `status: "warning"` を返し、運用担当者は次の移行処理前に取り込みを予定できる。
- `blocking_migrations` はロールアウト安全性の移行レコードがまだ必要なことを意味する。Server は最新の状態を装わず、`status: "pending"` と `remediation` 文字列で安全側に失敗する。
- `operator_surface.available` と `operator_surface.required_tables` は、起動後にロールアウト安全性を説明するための永続テーブルを v2 運用サーフェスが持つかを示す。
- `readiness_contract.version` は、スクリプトがこれらを解析する際に想定するインストール・取り込み契約リビジョンを固定する。
- `checks.workflow_v2` は全名前空間のロールアウト安全性判定を反映する。準備の前提が欠ける場合、健全な Worker 群を装わず `status: "blocked"` と `blocked_by`、`message`、`remediation` を返す。

例:

<!-- docs-example id="server.ready.blockers.curl" -->
```bash
curl -sS "$DURABLE_WORKFLOW_SERVER_URL/api/ready" | jq '{
  status,
  migrations: {
    status: .checks.migrations.status,
    adoptable_migrations: .checks.migrations.adoptable_migrations,
    blocking_migrations: (.checks.migrations.blocking_migrations | map(.migration)),
    missing_tables: .checks.migrations.missing_tables,
    operator_surface: .checks.migrations.operator_surface,
    readiness_contract: .checks.migrations.readiness_contract
  },
  workflow_v2: {
    status: .checks.workflow_v2.status,
    blocked_by: .checks.workflow_v2.blocked_by,
    remediation: .checks.workflow_v2.remediation
  }
}'
```

### クラスタートポロジーマニフェスト {#cluster-topology-manifest}

`/api/cluster/info` はスキーマ `durable-workflow.v2.role-topology` のノードの `topology` マニフェストも返します。ノードが現在 `standalone_server`、`embedded`、`split_control_execution` のどれとして動くか、所有するロール、Server が `matching_role`、`shape_assignments`、`authority_boundaries`、`failure_domains`、`scaling_boundaries`、`migration_path` に期待する内容を検出する、対応する方法です。同じレスポンスはそのノードのライブなロールアウト安全性状態も公開します。

次のように読みます。

- `topology.current_shape`、`topology.current_process_class`、`topology.current_roles`、`topology.execution_mode` は実際に提供しているロール構成を示す。全 Worker 群ではなく応答ノードを説明する。
- `topology.role_vocabulary` は有効な v2 ロール名の固定リスト。
- `topology.matching_role.queue_wake_enabled`、`topology.matching_role.shape`、`topology.matching_role.wake_owner`、`topology.matching_role.task_dispatch_mode`、`topology.matching_role.partition_primitives`、`topology.matching_role.backpressure_model` は、広範な実行可能タスク検出が Worker 内か専用マッチング走査か、走査の所有プロセス、固定ルーティング軸、現在の v2 が強制する永続受け入れ境界を示す。
- `topology.matching_role.discovery_limits` は固定数値契約 `poll_batch_cap`、`availability_ceiling_seconds`、`wake_signal_ttl_seconds`、`workflow_task_lease_seconds`、`activity_task_lease_seconds` を公開する。文書化された契約との一致を検証するために使う。パッケージは `dw server:info`、運用メトリクススナップショット、名前空間スコープのヘルスに同じ識別子を出力する。
- `topology.role_catalog` と `topology.authority_surfaces` は、応答ノードで自動化が期待するインターフェース、永続書き込みサーフェス、読み取り経路にロール名を対応付ける。
- `topology.shape_assignments` は各対応構成の機械可読プロセスクラス一覧。応答ノードを文書化されたプロセスクラスに対応付ける際、現在のロールの組をこの表と比較する。
- `topology.supported_topologies` は製品が対応するデプロイの系統と、各系統が期待するノードクラスを要約する。
- `coordination_health` は Worker 群全体のロールアウト・互換性リスクを1つの機械可読ブロックに要約する。`status`、`http_status` に加え、移行不足やデータベース到達性など上流準備問題で評価がブロックされた場合、`blocked_by`、`message`、`remediation` を公開できる。
- `coordination_health.checks[]` は、`worker_compatibility`、`task_transport`、`routing_health`、`durable_resume_paths`、プロジェクション・スケジューラー検査と並び、固定された `activity_path` を必ず含む。`activity_path` は `task_transport` のアクティビティ側で、強制されないまま schedule-to-start、start-to-close、schedule-to-close、ハートビート期限が過ぎた実行（`timeout_overdue`、`oldest_timeout_overdue_at`、`max_timeout_overdue_age_ms`）と、継続する再試行バックログ（`retrying`、`oldest_retrying_started_at`、`max_retrying_age_ms`）を示す。検査名の変更はプロトコルレベルの変更。
- `coordination_health.routing_drains` は名前空間とキューを横断してドレイン中 build-id コホートを要約する。`queues_with_drains` と各キューの `build_ids` で、どのドレイン中 Worker から意図的にトラフィックを遠ざけているか確認できる。
- `execution_mode` は `local_queue_worker` の組み込み実行と `remote_worker_protocol` の Worker プロトコル実行を区別する。
- `split_control_execution` は対応する製品トポロジーであり、2つ目の Server 製品や別 API ではない。

例:

<!-- docs-example id="server.cluster-info.topology.curl" -->
```bash
curl -sS "$DURABLE_WORKFLOW_SERVER_URL/api/cluster/info" \
  -H "Authorization: Bearer $DURABLE_WORKFLOW_AUTH_TOKEN" \
  -H "X-Namespace: default" \
  | jq '{
    current_shape: .topology.current_shape,
    current_roles: .topology.current_roles,
    execution_mode: .topology.execution_mode,
    matching_role: .topology.matching_role,
    coordination_health: {
      status: .coordination_health.status,
      http_status: .coordination_health.http_status,
      blocked_by: .coordination_health.blocked_by,
      queues_with_drains: .coordination_health.routing_drains.queues_with_drains
    }
  }'
```

ロールの語彙と移行経路を含む概念上の契約は [Server ロールのトポロジー](/docs/polyglot/server-role-topology)を参照してください。

### 誤ったノードへのトポロジー拒否 {#wrong-node-topology-rejections}

認証されたホスト型ルートは、応答ノードがエンドポイントに必要な HTTP 制御サーフェスをホストしない場合、安全側に失敗します。この制限はロール・プロトコルバージョン検証後、名前空間解決の前に実行され、誤ったノードへの要求から名前空間の存在を漏らしません。

ブロック時、Server は `503`、`reason: "topology_role_unavailable"` と次を返します。

- `current_shape`: 応答ノードが広告したトポロジー構成。
- `current_process_class`: `scheduler_node`、`execution_node` など宣言されたプロセスクラス。
- `current_roles`: 実際にホストするロール。
- `required_roles`: エンドポイントに必要なホスト型ルートのロール。
- `missing_roles`: 応答ノードに欠けている `required_roles` の部分集合。

コントロールプレーンルートはこのペイロードをコントロールプレーンエンベロープで返します。Worker プロトコルルートは同じフィールドを Worker プロトコルエンベロープで返し、通常のバージョンヘッダーを保持します。

要求がスケジューラー専用ノードへ届いた場合の `GET /api/workflows` の誤ノード応答例:

```json
{
  "reason": "topology_role_unavailable",
  "message": "This node does not host the topology roles required for this endpoint.",
  "current_shape": "standalone_server",
  "current_process_class": "scheduler_node",
  "current_roles": ["scheduler"],
  "required_roles": ["api_ingress", "control_plane"],
  "missing_roles": ["api_ingress", "control_plane"]
}
```

現在の HTTP 制御サーフェスをホストしないノードでも、`GET /api/health`、`GET /api/ready`、認証付きの `GET /api/cluster/info` は生存確認とディスカバリーに利用できます。

### ワークフローブートストラップの制限 {#workflow-bootstrap-gate}

workflow v2 トラフィックを変更・提供する認証付きルートは、応答ノードの `checks.workflow_v2.status` が `blocked` の場合も安全側に失敗します。ロール・プロトコルバージョン検証後、名前空間解決前に実行され、ブロック中のロールアウトで送られた要求は名前空間の存在を観測しません。

制限にかかると、Server は `503`、`reason: "workflow_v2_blocked"` と次を返します。

- `blocked_by`: workflow v2 の安全な提供を妨げる、`migrations` などの上流準備阻害要因の順序付きリスト。
- `remediation`: 列挙した阻害要因を解消する短い運用向け手順。`/api/ready` の `checks.workflow_v2.remediation` と同じ内容。

ブートストラップ制限の対象ルート群:

- **ワークフローの開始と変更:** 開始、説明、コマンド、実行指定コマンドの全 `/api/workflows` ルート。たとえば `POST /api/workflows`、`POST /api/workflows/{workflowId}/signal/{signalName}`、`POST /api/workflows/{workflowId}/runs/{runId}/cancel`。
- **スケジュール変更:** `POST /api/schedules`、`PUT /api/schedules/{scheduleId}`、`DELETE /api/schedules/{scheduleId}`、`POST /api/schedules/{scheduleId}/pause`、`POST /api/schedules/{scheduleId}/resume`、`POST /api/schedules/{scheduleId}/trigger`、`POST /api/schedules/{scheduleId}/backfill`。
- **ブリッジアダプター:** `POST /api/bridge-adapters/webhook/{adapter}`。
- **Worker プロトコル:** 登録、ハートビート、ワークフロー・クエリ・アクティビティタスクの poll/complete/fail/heartbeat を含む、すべての `/api/worker` と `/api/worker/*` ルート。

スケジュールの**読み取り**は、復旧中に状態を検査できるよう意図的に除外します。`GET /api/schedules`、`GET /api/schedules/{scheduleId}`、`GET /api/schedules/{scheduleId}/history` は、他ルートがブロックされても提供し続けます。

コントロールプレーンルートは `X-Durable-Workflow-Control-Plane-Version` ヘッダーを含むコントロールプレーンエンベロープに制限ペイロードを返します。Worker プロトコルルートは同じ `reason`、`blocked_by`、`remediation` を Worker プロトコルエンベロープで返し、`X-Durable-Workflow-Protocol-Version` を保持します。Worker は単なる `503` からキュー状態を推測せず、機械可読の理由で分岐できます。

ロールアウト安全性の移行が不足する場合の `POST /api/workflows` 応答例:

```json
{
  "reason": "workflow_v2_blocked",
  "message": "This node is not ready to serve workflow v2 traffic until bootstrap blockers are cleared.",
  "blocked_by": ["migrations"],
  "remediation": "Restore database connectivity and migrate the workflow tables before relying on workflow v2 rollout-safety health."
}
```

`/api/worker/*` も同じペイロードを Worker プロトコルエンベロープで返すため、SDK は `reason` で分岐し、上流の阻害要因解消後に再試行できます。

### 名前空間スコープのシステムヘルス {#namespace-scoped-system-health}

`GET /api/system/health` は、1名前空間の認証付きロールアウト安全性・調整ヘルスサーフェスです。admin 認証と `X-Durable-Workflow-Control-Plane-Version: 2` が必要で、通常のコントロールプレーン要求規則で名前空間を解決し、評価した正確な名前空間と現在の `health` スナップショットを返します。

<!-- docs-example id="server.system-health.curl" -->
```bash
curl -sS "$DURABLE_WORKFLOW_SERVER_URL/api/system/health" \
  -H "Authorization: Bearer $DW_ADMIN_TOKEN" \
  -H "X-Namespace: orders-prod" \
  -H "X-Durable-Workflow-Control-Plane-Version: 2" \
  | jq '{namespace, status: .health.status, healthy: .health.healthy}'
```

ペイロードの解釈:

- `namespace`: ロールアウト・調整状態を評価した名前空間。
- `health.status` と `health.healthy`: その名前空間の最上位の機械可読ヘルス判定。
- `health.checks` と `health.categories`: 各サーフェスの準備、互換性、プロジェクション、調整の事実。
- `health.operator_metrics`: 同じスナップショットに含む現在の名前空間スコープのキュー、Worker、修復メトリクス。
- `health.structural_limits`: その名前空間に強制する有効な構造上限と関連診断。

## ワークフローのコントロールプレーン {#workflow-control-plane}

ワークフロールートはオペレーター・コントロールプレーンのルートです。operator または admin ロールと `X-Durable-Workflow-Control-Plane-Version: 2` が必要です。

| メソッド | パス | 用途 |
| --- | --- | --- |
| `GET` | `/api/workflows` | 名前空間内のワークフロー実行を、状態、型、可視性クエリ、`page_size`、`next_page_token` で一覧します。 |
| `POST` | `/api/workflows` | インスタンスを開始。 |
| `GET` | `/api/workflows/{workflowId}` | ワークフロー ID の現在の実行を説明。 |
| `GET` | `/api/workflows/{workflowId}/debug` | 停滞した実行調査のための範囲付き診断情報を返す。 |
| `GET` | `/api/workflows/{workflowId}/runs` | ワークフロー ID の実行を一覧。 |
| `GET` | `/api/workflows/{workflowId}/runs/{runId}` | 特定実行を説明。 |
| `GET` | `/api/workflows/{workflowId}/runs/{runId}/debug` | 選択実行の範囲付き診断情報を返す。 |
| `GET` | `/api/workflows/{workflowId}/runs/{runId}/history` | 履歴イベントをページ単位で読む。 |
| `GET` | `/api/workflows/{workflowId}/runs/{runId}/history/export` | 実行のアーカイブ用リプレイバンドルをエクスポート。 |

フィールド、型付き比較、引用符、優先順位、エラー、ページング例は[可視性クエリ言語](./visibility-query-language.md)を参照してください。この一覧の文法はワークフローの名前付きクエリハンドラーや schedule 一覧フィルターとは異なります。

開始要求は言語中立のコントロールプレーン構造を使います。

<!-- docs-example id="server.workflow-start.curl" -->
```bash
curl -sS -X POST "$DURABLE_WORKFLOW_SERVER_URL/api/workflows" \
  -H "Authorization: Bearer $DURABLE_WORKFLOW_AUTH_TOKEN" \
  -H "X-Namespace: default" \
  -H "X-Durable-Workflow-Control-Plane-Version: 2" \
  -H "Content-Type: application/json" \
  -d '{
    "workflow_type": "orders.fulfillment",
    "workflow_id": "order-1001",
    "task_queue": "orders",
    "input": ["order-1001"],
    "memo": {"source": "api-reference"},
    "search_attributes": {"CustomerId": "cust-42"},
    "duplicate_policy": "fail"
  }'
```

`duplicate_policy` に指定できる値は `fail` と `use-existing` だけです。
省略するか `null` を送信すると `fail` が選択されます。どちらのポリシーも、
ワークフロー ID が未使用であれば新しい実行を作成します。

| ポリシー | アクティブな実行がすでに存在する場合 | 既存の実行が終了している場合 |
| --- | --- | --- |
| `fail`（デフォルト） | 重複した開始要求を拒否します。 | 重複した開始要求を拒否します。 |
| `use-existing` | 新たに開始せず、既存の pending、running、waiting 状態の実行を返します。 | 重複した開始要求を拒否します。 |

どちらのポリシーも終了した実行を再開しません。新しい実行には新しい
ワークフロー ID を使用してください。`reject` は無効な値で、HTTP 422 が返されます。

### ワークフローコマンド {#workflow-commands}

Server は協調的な `request-cancellation` ルートも提供します。時間を制限したクリーンアップ契約と Worker 要件は[協調キャンセル](/docs/polyglot/cancellation/)を参照してください。

インスタンス対象コマンドは、ワークフロー ID の現在の実行を操作します。

| メソッド | パス | 用途 |
| --- | --- | --- |
| `POST` | `/api/workflows/{workflowId}/signal/{signalName}` | シグナル送信。 |
| `POST` | `/api/workflows/{workflowId}/query/{queryName}` | 読み取り専用クエリ実行。 |
| `POST` | `/api/workflows/{workflowId}/update/{updateName}` | 更新の送信または実行。 |
| `POST` | `/api/workflows/{workflowId}/cancel` | 即時にキャンセルとして閉じる。クリーンアップを再開しない。 |
| `POST` | `/api/workflows/{workflowId}/terminate` | 強制終了。 |
| `POST` | `/api/workflows/{workflowId}/repair` | 再試行可能な停滞状態の修復を要求。 |
| `POST` | `/api/workflows/{workflowId}/archive` | 閉じた実行をアーカイブ。 |

実行対象コマンドは、過去または誤った実行対象を明示的に拒否します。

| メソッド | パス | 用途 |
| --- | --- | --- |
| `POST` | `/api/workflows/{workflowId}/runs/{runId}/signal/{signalName}` | 選択実行が現在の実行の場合だけシグナルを送信。 |
| `POST` | `/api/workflows/{workflowId}/runs/{runId}/query/{queryName}` | 選択実行に対してクエリを実行。 |
| `POST` | `/api/workflows/{workflowId}/runs/{runId}/update/{updateName}` | 選択実行が現在の場合だけ更新を送信・実行。 |
| `POST` | `/api/workflows/{workflowId}/runs/{runId}/cancel` | 選択実行が現在の場合だけキャンセル。 |
| `POST` | `/api/workflows/{workflowId}/runs/{runId}/terminate` | 選択実行が現在の場合だけ終了。 |
| `POST` | `/api/workflows/{workflowId}/runs/{runId}/repair` | 選択実行が現在の場合だけ修復。 |
| `POST` | `/api/workflows/{workflowId}/runs/{runId}/redrive` | 選択した失敗済みの実行を redrive します。完了したステップを再利用する後継実行を開始します。すでに redrive された実行は既存の後継実行を返し、別の redrive ですでに使われた `request_id` は拒否されます。拒否された場合は `reason` を返します。[失敗した実行を redrive する](../failures-and-recovery.md#redrive) を参照してください。 |
| `POST` | `/api/workflows/{workflowId}/runs/{runId}/archive` | 選択実行が現在かつ閉じている場合だけアーカイブ。 |

### シグナル、クエリ、更新のリクエスト本文 {#command-request-bodies}

シグナル、クエリ、更新のルートは1つの JSON オブジェクトを受け取ります。Native Server は次のメンバーを読み、それ以外は無視します。

| メンバー | シグナル | クエリ | 更新 | 値 |
| --- | --- | --- | --- | --- |
| `input` | はい | はい | はい | 引数。下記を参照。なし、`null`、空のいずれも引数なしを意味する。 |
| `request_id` | はい | いいえ | はい | [コマンドキー](#command-keys)。最大255文字の文字列。大文字小文字を問わず `dw-bridge:` で始まるキーは `422` で拒否される。 |
| `wait_for` | いいえ | いいえ | はい | `accepted` または `completed`。 |
| `wait_timeout_seconds` | いいえ | いいえ | はい | 1〜60 の整数。呼び出しが `wait_for` を待つ時間。 |
| `dry_run` | はい | いいえ | いいえ | `true` は `501` と `reason: "signal_dry_run_unavailable"` で拒否され、何も記録されない。 |

`input` は次のいずれかの形式を取ります。

- **位置引数の JSON リスト。** Server は各要素を Avro 値にエンコードします。JSON の整数は `long`、小数部を持つ数値は `double`、配列はリスト、オブジェクトは文字列キーのマップになります。通常の JSON ではバイト列を表現できません。
- **エンベロープではない JSON オブジェクト。** そのメンバーの値が、ドキュメント内の順序で位置引数になります。
- **Avro エンベロープ** `{"codec": "avro", "blob": "<base64>"}`。その Value は引数のリストです。バイト列や自分でエンコードした値に使います。
- **Avro JSON エンベロープ** `{"codec": "avro-json", "value": …}`。`GET /api/cluster/info` が Avro JSON 受信メンバーを通知しているルートで使えます。[Avro JSON Worker と JSON 専用の strict Worker](./avro-json-workers.md)を参照してください。
- **ランタイム外部ペイロード参照**（下記）。名前空間の外部ペイロードしきい値を超える引数に使います。

```json
{
  "input": ["Ada"],
  "request_id": "approve-order-1042"
}
```

更新は古い `wait_policy` メンバーも `422` で拒否します。外側の HTTP 文書は JSON ですが、Server はすべての引数を Avro 値として保存します。`arguments` と `idempotency_key` はこれらの本文のメンバーではなく、Server は無視します。

### シグナルと更新のコマンドキー {#command-keys}

シグナルまたは更新の本文にある `request_id` は、ワークフローインスタンス上のコマンドキーです。native Server 3.9.2 以降はこの契約を適用し、`GET /api/cluster/info` の `capabilities.command_request_keys` として通知します。`X-Request-Id` と `X-Correlation-Id` ヘッダーは相関情報にすぎません。本文に `request_id` がないリクエストは常に新しいコマンドです。

- **同じ意図。** 同じキー、操作、名前、型付き引数、実行対象での再試行は、元の受領記録を返し、何も書き込みません。受領記録は元の `command_id`、`run_id`、および更新の場合は `update_id` を保持し、`retained: true` と `intent_verified: true` を伴います。新規の受理では `retained: false` を返します。Server は実行を確認する前に受領記録を探すため、実行が終了した後や continue-as-new した後の再試行でも受領記録を取得できます。型付きの値は厳密に比較されます。`1`、`1.0`、`"1"` は異なる値として扱われますが、マップのキーの順序は問いません。
- **異なる意図。** 同じキーで名前、引数、実行対象のいずれかが異なる場合は、`409`、`reason: "request_id_conflict"`、`outcome: "rejected_request_id_conflict"` で拒否されます。`retained_command_id` は元のコマンドを示し、`conflict` は異なる部分（`name`、`arguments`、`target_or_arguments`）を列挙します。何も書き込まれず、キーは元の受領記録を保持し続けます。このリクエストを変更せずに再送しないでください。受領記録を読むには元の入力を送り、新しい入力には新しいキーを使います。
- **あいまいなキー。** Server が安全に選択できないレガシーの保持済み識別情報に一致するキーは、`409`、`reason: "request_id_ambiguous"`、`retryable: false` で拒否されます。たとえば、別のキーのハッシュ化トークンのように見える生のレガシーキーや、大文字小文字を区別しないデータベース上で大文字小文字だけが異なるキーです。何も書き込まれず、受領記録も選択されません。新しいキーで入力を送る前に、ワークフロー履歴で元のコマンドを調べてください。
- **レガシーの受領記録。** Server が意図を記録する前に受理されたコマンドは、キー、名前、および明示的な実行対象があればそれが一致する場合に、`retained: true` と `intent_verified: false` として読み戻されます。これは元の受理であり、この再試行の引数が一致する証明ではありません。
- **キーの形式。** キーは 1〜255 文字の Unicode 文字列で、不透明かつ大文字小文字を区別し、正規化されません。空のキーやそれより長いキーは、受理されずに拒否されます。
- **有効期間。** `run_not_active` などで拒否されたシグナルは、そのキーを予約しません。キーはそのコマンドが保持されている間だけ有効です。保持期間の処理で実行の詳細が削除されると、後でそのキーを使ったリクエストは新しいコマンドになります。

3.9.0 より前では、シグナルキーを繰り返すと2つ目のシグナルが記録され、引数を変えて再試行した更新は元の受領記録を返していました。

公式クライアントは送信前にキーを選択または生成するため、応答を失ってもキーは残ります。

| クライアント | キーの指定 | 拒否 |
| --- | --- | --- |
| Go SDK 1.0.0+ | `client.SignalWithRequestID()` と `client.PrepareSignal()` はキーを受け取り、`client.Signal()` はキーを送らない。`client.StartUpdate()` と `client.PrepareUpdate()` では `UpdateOptions.RequestID`。指定しない場合、`StartUpdate()` は呼び出しごとに `sdk-go-update-…` のキーを1つ生成。 | `Code` が `request_id_conflict` または `request_id_ambiguous` の `*client.Error`。`*client.UpdateRequestError` は更新の `RequestID` を保持する |
| PHP SDK 3.17.0+ | `Client::signalWorkflow()`、`updateWorkflow()`、`updateWorkflowReceipt()`、またはハンドルの `signal()` と `update()` の `requestId` 引数。指定しない場合は呼び出しごとに `sdk-php-signal-…` または `sdk-php-update-…` のキーを1つ生成。 | `SignalFailed` または `UpdateFailed`: `conflict()` と `retainedCommandId()` を伴う `isRequestIdConflict()`。PHP SDK 3.21.0 からは `isRequestIdAmbiguous()` |
| Python SDK 2.19.1+ | `Client.signal_workflow()`、`update_workflow()`、`handle.signal()`、`handle.update()` の `request_id=`。指定しない場合は呼び出しごとに `sdk-python-signal-…` または `sdk-python-update-…` のキーを1つ生成。 | `reason` が `request_id_conflict` または `request_id_ambiguous` の `SignalFailed` または `UpdateFailed`。`request_id` と `details` を含む |
| Rust SDK 4.20.0+ | `Client::signal_workflow_with_request_id()`、`update_workflow()`、`update_workflow_receipt()` と、対応する `WorkflowHandle` のメソッド。`Client::generate_signal_request_id()` と `generate_update_request_id()` は事前にキーを返す。 | `Error::request_id_conflict()` と `Error::request_id_ambiguous()` |
| TypeScript SDK 0.1.1+ | `handle.update()`、`client.signalWithStart()`、および 0.2.0 以降の `handle.signalWithOptions()` のオプションの `requestId`。指定しない場合は呼び出しごとに `sdk-typescript-…` キーを一つ使う。0.2.0 より前では `handle.signal()` はキーを送らない。 | `reason` が `request_id_conflict` または `request_id_ambiguous` の `ServerError` |
| CLI 2.11.0+ | `workflow:signal` と `workflow:update` の `--request-id`。指定しない場合は呼び出しごとに `cli-signal-…` または `cli-update-…` のキーを1つ生成。 | `request_id_conflict` は終了コード `9`、`request_id_ambiguous` は `10` |

Go、PHP、Rust、TypeScript、CLI は、各シグナルや更新を一度だけ送り、自動で再送することはありません。Python のトランスポート再試行ポリシーは同じキーで再送します。生成されたキーはその呼び出しの中にしか存在しないため、プロセスの再起動後も再試行を続ける必要がある場合は、自分のキーを保存してください。再試行は同じキーと同じ入力で行います。

```php
use DurableWorkflow\Exception\SignalFailed;

try {
    $receipt = $client->signalWorkflow('order-123', 'approve', ['Grace'], requestId: 'approve-order-123');
} catch (SignalFailed $failed) {
    if (!$failed->isRequestIdConflict() && !$failed->isRequestIdAmbiguous()) {
        throw $failed; // Retry a transport failure with $failed->requestId().
    }
    // Nothing was recorded. Don't resend unchanged.
}
```

```python
from durable_workflow.errors import SignalFailed

try:
    receipt = await client.signal_workflow(
        "order-123", "approve", args=["Grace"], request_id="approve-order-123",
    )
except SignalFailed as failed:
    if failed.reason not in ("request_id_conflict", "request_id_ambiguous"):
        raise  # Retry a transport failure with failed.request_id.
    # Nothing was recorded. Don't resend unchanged.
```

```rust
let request_id = durable_workflow::Client::generate_update_request_id();
// Save request_id with your operation record before sending.
match client
    .update_workflow_receipt("order-123", "mark-ready", [true], Some(request_id.as_str()))
    .await
{
    Ok(receipt) if receipt["intent_verified"] == false => {
        // A legacy receipt: the original update, not a verified match.
    }
    Ok(receipt) => println!("update {}", receipt["update_id"]),
    Err(error) if error.is_request_id_conflict() || error.is_request_id_ambiguous() => {
        // Nothing was recorded. Don't resend unchanged.
    }
    Err(error) => return Err(error), // Retry a transport failure with request_id.
}
```

```bash
dw workflow:signal order-123 approve --input='["Grace"]' --request-id=approve-order-123
```

CLI は保持済みの受領記録に対して `Retained: yes` と表示します。CLI 2.11.0 からは、レガシーの受領記録に対して
`Intent Verified: no (legacy receipt; the Server did not compare this command's intent with it)`
と表示します。コマンドキーはシグナルや更新を一度だけ受理させます。ワークフローのアクティビティによる作用を厳密に1回にするものではないため、外部への作用にはアプリケーション側の冪等性を維持してください。

### 発火済みタイマーの native redrive とリプレイクロック {#native-redrive-timers}

:::note native Server 3.11.0 から利用可能

native Server [3.11.0](https://github.com/durable-workflow/server/releases/tag/3.11.0) は、完了した単純タイマーを受け入れ、このセクションで説明するリプレイクロックを書き込みます。以前の native リリースは、発火済みタイマーを `unsupported_history` で拒否します。

:::

他の条件を満たし、アクティビティで失敗した実行では、新しいソースはその失敗前に完了した単純タイマーを受け入れます。一意のステップに、元の `timer_id` が一致する順序どおりの `TimerScheduled` / `TimerFired` が正確に一組必要です。後続実行は新しい共通タイマー ID でペアを書き込み、タイマー行やタイマータスクを作らず、再度タイマーを待たずに失敗したアクティビティから再開します。元の履歴は変更されません。

再利用した `TimerFired` の `reused_from_run_id` は直接の前実行を指します。`reused_recorded_at` は繰り返しの redrive でも元のタイマーイベント時刻を保持します。再利用アクティビティやマーカーも、フォールバッククロックを初めて書く際に利用可能な小数精度をすべて保持します。初期リプレイアンカーは永続化した元実行の開始時刻で、`replayed_started_at` として引き継がれます。消費したステップはイベント時刻を基準にします。繰り返しの redrive は記録済みクロック文字列と既存の初期アンカーを保持します。古い producer が省略した小数部は復元できません。期限の書式は変わりません。

| 拒否 | 新しいソースが保持するタイマーの境界 |
| --- | --- |
| `unsupported_timer` | scope、並列グループ、キャンセル cleanup、条件、シグナルタイムアウトのタイマーは単純タイマーの対象外です。 |
| `incomplete_timer_step` | ステップのイベント不足、逆順、重複、または元タイマー ID の不在、文字列以外、不一致があります。 |

キャンセル済みタイマーは引き続き `unsupported_history` です。ステップの衝突、欠落、無効な失敗境界は既存の明示的な拒否を維持します。redrive が再利用するほかのステップとすべての拒否は、[失敗したランを redrive できる条件](../failures-and-recovery.md#redrive-eligibility)に記載しています。Describe と redrive は構造上の適格性を共有し、redrive リクエスト時には既存の Worker フィンガープリント比較も適用します。

[実際の PHP/Python/Rust コールド Worker コホート](https://github.com/durable-workflow/server/issues/980#issuecomment-6865541932)は、コールド置換と繰り返し redrive で同じワークフロー定義/フィンガープリントを維持する必要があります。非ゼロ小数部を持つ元の `TimerFired` の観測時刻と、完全精度で解析した UTC 時点を比較し、元履歴を保持して元の callback 数、新しいタイマー ID、タイマー処理の再実行がないことを確認します。秒単位の表示では精度を検証できず、その結果を作るためにインストール済み環境の履歴を書き換えてはいけません。制御した時刻を使うソーステストは別の証拠です。

公開済み SDK をインストールしたコールドワーカーの記録は、native Server 3.11.0 に対して PHP SDK 3.18.3、Python SDK 2.17.2、Rust SDK 4.18.0 のすべてで成功しています（[Server #980](https://github.com/durable-workflow/server/issues/980)）。Server はこれらのクロックをミリ秒精度で保存します。[Core の精度/参照の追跡](https://github.com/durable-workflow/workflow/issues/992)は [Server #980](https://github.com/durable-workflow/server/issues/980) の下で別扱いです。この変更は通常エントリーのクロック対応を宣言しない SDK にその対応を追加しません。変更のない SDK は番号合わせだけのリリースを必要としません。プロトコル、OpenAPI、カタログの形は変わりません。

## スタンドアロンアクティビティを開始する {#standalone-activities}

スタンドアロンアクティビティは SDK Worker 上で直接実行されます。ネイティブ Server 3.14.0 以降は以下の重複ポリシーを受け付けます。登録済みの型を指定して `POST /api/activities` で開始します。`GET /api/activities` でジョブを一覧表示し、`GET /api/activities/{activity_id}` で現在の実行を確認できます。このルートをポーリングし、終了状態で結果または失敗を確認します。

```bash
curl -X POST "$SERVER/api/activities" \
  -H "Authorization: Bearer $OPERATOR_TOKEN" \
  -H "Content-Type: application/json" \
  -H "X-Namespace: default" \
  -H "X-Durable-Workflow-Control-Plane-Version: 2" \
  -d '{
    "activity_id": "invoice-42",
    "activity_type": "billing.send_invoice",
    "task_queue": "billing",
    "input": ["invoice-42"],
    "duplicate_policy": "use-existing"
  }'
```

新しい実行は HTTP 201 を返します。実行中の ID に対して既定の `fail` は HTTP 409 と `activity_already_started` を返します。同じ ID と `use-existing` で再試行すると HTTP 200 と既存のラン ID および実行 ID が返ります。元の入力と型が保持されます。終了済みの ID はどちらのポリシーでも新しいランを開始します。別のジョブには一意の ID を使用してください。

リクエストの既定上限は 2 MiB です。上限を超えると HTTP 413 `payload_too_large` が返ります。大きな入力には名前空間の外部ペイロードストレージを使用します。ストレージの受け入れ制御、キューのドレインおよび Server の保持ポリシーが適用されます。不明な ID は HTTP 404 を返します。[フィールド、期限、保持](https://github.com/durable-workflow/server/blob/3.19.0/docs/server-reference.md#standalone-activities)

## 名前空間とストレージ {#namespace-and-storage}

名前空間ルートは operator または admin ロールが必要です。名前空間と外部ストレージの変更には admin ロールが必要です。

| メソッド | パス | 用途 |
| --- | --- | --- |
| `GET` | `/api/namespaces` | 名前空間を一覧。 |
| `POST` | `/api/namespaces` | 名前空間を作成。 |
| `GET` | `/api/namespaces/{namespace}` | 保持、メタデータ、ストレージポリシーを説明。 |
| `PUT` | `/api/namespaces/{namespace}` | メタデータ・保持を更新。 |
| `POST` | `/api/namespaces/{namespace}/retention-plan` | 提案した保持ポリシーを適用せずにプレビュー。ネイティブ Server 3.30.0 以降。 |
| `POST` | `/api/namespaces/{namespace}/retention-plan/apply` | 計画がまだ有効な間だけ、計画した保持ポリシーを適用。ネイティブ Server 3.30.0 以降。 |
| `PUT` | `/api/namespaces/{namespace}/external-storage` | 外部ペイロードストレージポリシーを設定。 |
| `POST` | `/api/storage/test` | 設定済みドライバーで小・大のペイロードを書いて読み戻す。 |

保持計画と適用のルートには admin ロールが必要です。計画は何も書き込みません。適用は古い計画や一致しない計画を拒否し、遡及的な削除には明示的な承認を求めます。`PUT /api/namespaces/{namespace}` は引き続き保持ポリシーを直ちに有効にします。手順、応答フィールド、拒否の詳細は[保持設定の変更をプレビューして適用する](./server.md#preview-and-apply-a-retention-change)を参照してください。

外部ペイロードストレージポリシーは、大きいペイロードエンベロープに生バイト列ではなく安定した参照を持たせます。Server はそれらを `local` ドライバーで、ポリシーの `config.uri` が指定するファイルシステムのディレクトリに保存します。`s3`、`gcs`、`azure` などほかのドライバーを指定するポリシーは、`422 development_external_storage_driver_unqualified` で拒否されます。

### 外部ペイロード参照エンベロープ {#external-payload-reference-envelope}

Server は**ランタイム参照**を受け付けます。組み込みストレージのヘルパーが使うプロバイダー URI 参照とは異なります。`external_storage` を含むリクエストは HTTP `422`、`external_payload_unsupported` で拒否されます。`file://`、`s3://`、`gs://`、`azure://` のプロバイダー参照を Server リクエストへコピーしないでください。

ランタイムのエンベロープは `codec` と `external_payload` だけを持ちます。

```json
{
  "codec": "avro",
  "external_payload": {
    "schema": "durable-workflow.v2.runtime-external-payload-reference.v1",
    "reference_id": "ep_01ARZ3NDEKTSV4RRFFQ69G5FAV",
    "codec": "avro",
    "size_bytes": 1048576,
    "sha256": "0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef"
  }
}
```

上の ID とハッシュは説明用です。実際のアップロードで返された参照を変更せず使ってください。入れ子の参照には次の5フィールドだけがあります。

| フィールド | 必須 | 意味 |
| --- | --- | --- |
| `schema` | はい | `durable-workflow.v2.runtime-external-payload-reference.v1`。 |
| `reference_id` | はい | 不透明な Server ID。`ep_` と26文字の大文字 ULID で構成されます。プロバイダー URI ではありません。 |
| `codec` | はい | 外側のエンベロープと同じ `avro`。 |
| `size_bytes` | はい | アップロードしたエンコード済みバイトの非負整数サイズ。 |
| `sha256` | はい | 同じバイトの SHA-256。小文字の16進数で返されます。 |

### ランタイム外部ペイロード転送 {#runtime-external-payload-transport}

`GET /api/cluster/info` から `namespace.external_payload_storage.transport` を検出します。スキーマは `durable-workflow.v2.runtime-external-payload-transport.v1`、バージョンは `1` です。名前空間ストレージの状態が `available` のときだけ、公開された経路と上限を使います。Server がストレージを所有し、ストレージの保存場所は返しません。完全な契約（バージョン 2）は [`external-payload-transport.openapi.yaml`](/platform-protocol-specs/external-payload-transport.openapi.yaml) として公開されています。

| メソッド | パス | 結果 |
| --- | --- | --- |
| `POST` | `/api/external-payloads/v1` | 上限内のエンコード済みバイトをアップロードします。`201` は `durable-workflow.v2.runtime-external-payload-upload.v1` スキーマ、`transport_version: 1`、`reference` を返します。 |
| `GET` | `/api/external-payloads/v1/{referenceId}` | 参照されたエンコード済みバイトを取得、検証します。`200` は `application/octet-stream` を返します。 |

両方の経路は `worker`、`operator`、`admin` ロールの通常のランタイム認証情報と `X-Namespace` を使います。いずれも `X-Durable-Workflow-Payload-Codec`、`X-Durable-Workflow-Payload-Size`、`X-Durable-Workflow-Payload-SHA256` が必要です。アップロードには `Content-Type: application/octet-stream` も必要です。別の名前空間を検索すると、そのオブジェクトの存在を明かさず見つからないと返します。ID の所持は、アクセス権やワークフロー完了権限を与えません。

アップロードするのは、**公式 Avro エンベロープの base64 `blob` 文字列の UTF-8 バイト**です。末尾に改行を追加しません。デコード済みバイナリ Avro や業務 JSON ではありません。長さと SHA-256 は、その正確なバイト列から求めてください。Python SDK をインストールした後の例です。

```bash
python - <<'PY'
from pathlib import Path
from durable_workflow.serializer import encode

Path("payload.avro.txt").write_bytes(
    encode([{"message": "large value", "optional": None}]).encode("utf-8")
)
PY

PAYLOAD_SIZE=$(wc -c < payload.avro.txt | tr -d ' ')
PAYLOAD_SHA256=$(sha256sum payload.avro.txt | cut -d ' ' -f 1)

curl --fail-with-body -sS -X POST "$DURABLE_WORKFLOW_SERVER_URL/api/external-payloads/v1" \
  -H "Authorization: Bearer $DURABLE_WORKFLOW_AUTH_TOKEN" \
  -H "X-Namespace: billing" \
  -H "Content-Type: application/octet-stream" \
  -H "X-Durable-Workflow-Payload-Codec: avro" \
  -H "X-Durable-Workflow-Payload-Size: $PAYLOAD_SIZE" \
  -H "X-Durable-Workflow-Payload-SHA256: $PAYLOAD_SHA256" \
  --data-binary @payload.avro.txt > upload.json

REFERENCE_ID=$(jq -r '.reference.reference_id' upload.json)
curl --fail-with-body -sS "$DURABLE_WORKFLOW_SERVER_URL/api/external-payloads/v1/$REFERENCE_ID" \
  -H "Authorization: Bearer $DURABLE_WORKFLOW_AUTH_TOKEN" \
  -H "X-Namespace: billing" \
  -H "X-Durable-Workflow-Payload-Codec: avro" \
  -H "X-Durable-Workflow-Payload-Size: $PAYLOAD_SIZE" \
  -H "X-Durable-Workflow-Payload-SHA256: $PAYLOAD_SHA256" \
  -o fetched.avro.txt
cmp payload.avro.txt fetched.avro.txt
```

アップロードは参照の記録前にバイトの整合性を検証します。ワークフローを実行したり、有効な業務ペイロードであることを証明したりはしません。検証済みの最初の状態を伴うリクエストが参照を確保します。ペイロード検証と、通常のリクエスト、名前空間、タスク試行、リースの検証は継続します。Worker の完了アップロードには、直接クライアントでリース許可を作り出さず、公式 SDK と検出された完了コンテキストを使ってください。

転送マニフェストから `limits.max_payload_bytes`、`request_timeout_seconds`、`abandoned_upload_expiry_seconds` を読み取ります。名前空間のバイト数・オブジェクト数クォータ、通常のリクエスト上限、完了アップロード上限も適用されます。しきい値による選択では、等しいサイズの値はインラインのままです。SDK はより大きい値を外部化し、リクエスト全体を収めるため追加の値を外部化する場合もあります。

| 結果 | HTTP ステータス | 対応 |
| --- | --- | --- |
| 参照がない、期限切れ、または名前空間が不明 | `404` / `410` | 必要なオブジェクトを復元するか、参照または名前空間を修正します。欠落を `null` としてデコードしないでください。 |
| 権限なし | `401` / `403` | 認証情報、ロール、名前空間の許可を修正します。 |
| 未対応エンベロープ、整合性不一致 | `415` / `422` | コーデック、フィールド、サイズ、ハッシュ、エンコード済みバイトを修正します。 |
| ペイロードが大きすぎる | `413` | エンコード値を小さくするか、許可された大きいポリシーを使います。 |
| ストレージが Server のアクセスを拒否 | `424` | `external_payload_storage_access_denied`。Server の識別情報に対するストレージの権限を修正します。早めに再試行しても解決しません。 |
| 名前空間のクォータ、アップロード許容量、完了の予算を消費 | `429` | 容量を確認し、元の操作予算内だけで再試行します。 |
| ストレージ利用不可、またはストレージの受け入れを拒否 | `503` | ストレージの可用性を回復するか、`storage_pressure` または `storage_admission_unavailable` による拒否が解消するのを待ってから、同じ予算内で再試行します。 |
| 古い完了、または競合した完了 | `409` | タスクの同一性を捏造したり新しいリースに変えたりして再試行しないでください。 |

保持は Server が管理します。クライアント削除経路はありません。キャッシュの破棄で保存オブジェクトを削除してはいけません。未確保のアップロードは期限切れになる場合があります。保持中の所有者、共有オブジェクト、ストレージ障害、バックアップ保留がクリーンアップに影響します。参照入りの履歴エクスポートは、参照バイトを含む自己完結型バックアップではありません。

### モード別の外部ペイロード対応 {#external-payload-support-by-mode}

| クライアントまたは Worker | 保存経路 | プロバイダー認証情報 |
| --- | --- | --- |
| Go SDK | 検証済み参照によるランタイムの自動取得。クライアントまたは Worker で `OffloadLargePayloads` を設定した場合はアップロード。 | Server。 |
| PHP SDK | 自動検出したランタイムアップロード・取得と不透明参照。 | Server。 |
| Python SDK | 自動検出したランタイムアップロード・取得と不透明参照。 | Server。 |
| Rust SDK | 自動検出したランタイムアップロード・取得と不透明参照。 | Server。 |
| TypeScript SDK | 検証済み参照によるランタイムの自動取得。`externalPayloads` のオフロードを有効にした場合はアップロード。 | Server。 |
| 直接 HTTP | 明示的なランタイムアップロード・取得と、対応ペイロード欄に渡す返却参照。 | Server。 |

すべての SDK の行は、利用可能で互換性のあるランタイム転送を必要とします。SDK のプロバイダードライバーヘルパーは、アプリケーションが所有するストレージ向けです。それらが利用できても、プロバイダーエンベロープが Server の受け付ける入力形式になるわけではありません。

名前空間の解決、ロール別認証情報、Worker 登録フィールドを含む完全な要求権限契約は、[名前空間、認証、Worker 登録](/docs/polyglot/namespace-auth-workers)を参照してください。

## サービスカタログ管理 API {#service-catalog-admin-apis}

サービスカタログルートは認証付き admin コントロールプレーンルートです。ほかのホスト型コントロールプレーンと同じ名前空間解決、トポロジーロール制限、`X-Durable-Workflow-Control-Plane-Version: 2` 要件を使います。

このルート群は、名前空間を横断するサービスカタログに、名前空間スコープのエンドポイント、サービス、操作メタデータを登録します。入力名は大文字小文字を区別せず、レスポンスと検索では小文字に正規化します。

| メソッド | パス | 用途 |
| --- | --- | --- |
| `GET` | `/api/service-endpoints` | 現在の名前空間のサービスエンドポイントを一覧。 |
| `POST` | `/api/service-endpoints` | サービスエンドポイントを作成。 |
| `GET` | `/api/service-endpoints/{endpointName}` | 1エンドポイントを説明。 |
| `PUT` | `/api/service-endpoints/{endpointName}` | 説明・メタデータを更新。 |
| `DELETE` | `/api/service-endpoints/{endpointName}` | 未使用エンドポイントを削除。 |
| `GET` | `/api/service-endpoints/{endpointName}/services` | エンドポイント配下の登録サービスを一覧。 |
| `POST` | `/api/service-endpoints/{endpointName}/services` | エンドポイント配下にサービスを作成。 |
| `GET` | `/api/service-endpoints/{endpointName}/services/{serviceName}` | 1サービスを説明。 |
| `PUT` | `/api/service-endpoints/{endpointName}/services/{serviceName}` | サービスの説明・メタデータを更新。 |
| `DELETE` | `/api/service-endpoints/{endpointName}/services/{serviceName}` | 未使用サービスを削除。 |
| `GET` | `/api/service-endpoints/{endpointName}/services/{serviceName}/operations` | サービス配下の登録操作を一覧。 |
| `POST` | `/api/service-endpoints/{endpointName}/services/{serviceName}/operations` | 操作バインディングを作成。 |
| `GET` | `/api/service-endpoints/{endpointName}/services/{serviceName}/operations/{operationName}` | 1操作を説明。 |
| `GET` | `/api/service-endpoints/{endpointName}/services/{serviceName}/operations/{operationName}/service-calls/{serviceCallId}` | 永続サービス呼び出しのスナップショットを1件説明。 |
| `PUT` | `/api/service-endpoints/{endpointName}/services/{serviceName}/operations/{operationName}` | 操作バインディングを更新。 |
| `DELETE` | `/api/service-endpoints/{endpointName}/services/{serviceName}/operations/{operationName}` | 未使用操作を削除。 |

レスポンスのコレクションは `service_endpoints`、`services`、`operations` 配列を使います。個別リソースは安定した小文字名、メタデータ、タイムスタンプを含みます。

- エンドポイントは `id`、`namespace`、`endpoint_name`、`description`、`metadata`、`created_at`、`updated_at` を返す。
- サービスは `endpoint_id` と `service_name` を加える。
- 操作は `service_id`、`operation_name`、`operation_mode`、`handler_binding_kind`、`handler_target_reference`、`handler_binding`、`deadline_policy`、`idempotency_policy`、`cancellation_policy`、`retry_policy`、`boundary_policy`、`metadata` を加える。
- サービス呼び出しスナップショットは `caller_namespace`、呼び出し元とリンク先のワークフロー ID、`status`、`resolved_binding_kind`、`resolved_target_reference`、ペイロード参照、ポリシースナップショット、`accepted_at`、`started_at`、`completed_at`、`failed_at`、`cancelled_at` などのライフサイクル時刻を加える。

操作の作成・更新要求はレスポンスと同じ JSON フィールド名を使います。`operation_mode` は `sync` または `async`。`handler_binding_kind` は `start_workflow`、`signal_workflow`、`update_workflow`、`query_workflow`、`activity_execution`、`invocable_http` のいずれかです。新しい操作には `handler_target_reference` または空でない `handler_binding` ペイロードが必要です。

ネストしたサービス呼び出し詳細は `service_call_attempts`、`retry_attempt_count`、元の `call_deadline_at`、型付き失敗メタデータ、保持された Avro `result_envelope` も公開します。受理済み・開始済み呼び出しは未終了です。完了を待つワークフロー呼び出し元は、元の呼び出し ID と期限を維持しつつ、リンク先ワークフローの実際の結果または終了失敗・キャンセルで解決します。

元の呼び出しの検査には [CLI サービス呼び出し検査](./cli-reference.md#service-call-inspection)、または Waterline のサービスカタログを使います。検査は別のサービス実行を要求しません。

依存先が残っている場合、削除は HTTP `409` と `endpoint_has_services`、`service_has_operations`、`operation_has_service_calls` など名前付き理由で安全側に失敗します。

## ブリッジアダプター {#bridge-adapters}

ブリッジアダプターは範囲を制限した入口エンドポイントです。ワークフローコードを実行せず、イベントをコントロールプレーンへ引き渡し、名前付き結果を返します。

| メソッド | パス | 用途 |
| --- | --- | --- |
| `POST` | `/api/bridge-adapters/webhook/{adapter}` | Webhook 形式イベントからワークフローを開始、シグナル、更新。 |

例:

```bash
curl -sS -X POST "$DURABLE_WORKFLOW_SERVER_URL/api/bridge-adapters/webhook/stripe" \
  -H "Authorization: Bearer $DURABLE_WORKFLOW_AUTH_TOKEN" \
  -H "X-Namespace: default" \
  -H "X-Durable-Workflow-Control-Plane-Version: 2" \
  -H "Content-Type: application/json" \
  -d '{
    "action": "start_workflow",
    "idempotency_key": "evt_1001",
    "target": {
      "workflow_type": "orders.fulfillment",
      "task_queue": "orders",
      "business_key": "order-1001"
    },
    "input": {"order_id": "order-1001"}
  }'
```

HTTP 状態だけから動作を推測せず、`outcome`、`reason`、`idempotency_key`、`control_plane_outcome` などレスポンスフィールドを使います。

## Worker プロトコル {#worker-protocol}

Worker ルートは worker ロールと `X-Durable-Workflow-Protocol-Version: 1.0` が必要です。SDK Worker は内部でこれらを使い、カスタム言語 Worker も同じプロトコルを実装できます。

| メソッド | パス | 用途 |
| --- | --- | --- |
| `POST` | `/api/worker/register` | Worker ID、タスクキュー、対応ワークフロー・アクティビティ型、容量、ランタイム、ビルドメタデータを登録。 |
| `POST` | `/api/worker/heartbeat` | Worker 群の可視性と互換性情報を更新。 |
| `POST` | `/api/worker/workflow-tasks/poll` | ワークフロータスクをロングポーリング。 |
| `POST` | `/api/worker/workflow-tasks/{taskId}/history` | リース済みワークフロータスクのページ分割履歴を取得。 |
| `POST` | `/api/worker/workflow-tasks/{taskId}/heartbeat` | リース済みワークフロータスクをハートビート。 |
| `POST` | `/api/worker/workflow-tasks/{taskId}/complete` | コマンドでワークフロータスクを完了。 |
| `POST` | `/api/worker/workflow-tasks/{taskId}/fail` | ワークフロータスクを失敗にする。 |
| `POST` | `/api/worker/query-tasks/poll` | Server がルーティングするクエリタスクをロングポーリング。 |
| `POST` | `/api/worker/query-tasks/{queryTaskId}/complete` | クエリタスクを完了。 |
| `POST` | `/api/worker/query-tasks/{queryTaskId}/fail` | クエリタスクを失敗または拒否。 |
| `POST` | `/api/worker/activity-tasks/poll` | アクティビティタスクをロングポーリング。 |
| `POST` | `/api/worker/activity-tasks/{taskId}/heartbeat` | リース済みアクティビティタスクをハートビート。 |
| `POST` | `/api/worker/activity-tasks/{taskId}/complete` | アクティビティタスクを完了。 |
| `POST` | `/api/worker/activity-tasks/{taskId}/fail` | アクティビティタスクを失敗にする。 |

Worker はリース ID、試行、タスク ID、ハートビートエンドポイントを、Server が発行した不透明な値として扱うべきです。古いリースや誤ったタスク ID は、黙って完了するのではなく名前付き Worker プロトコルエラーを返します。

`worker_protocol.server_capabilities.poll_status` が `true` の場合、すべてのワークフロー・アクティビティ・クエリタスクポーリングレスポンスは機械可読 `poll_status` を持ちます。ルート固有ペイロードを検査する前の最初の分岐点として使います。

| `poll_status` | 典型的 HTTP ステータス | 意味 |
| --- | --- | --- |
| `leased` | `200` | リースに成功し、`task` にタスクペイロードが入る。 |
| `empty` | `200` | ポーリング終了前に一致するタスクは実行可能にならなかった。 |
| `throttled` | `200` | キューは可視だが、リース・ディスパッチの受け入れ上限が新しいタスクを保留した。 |
| `unavailable` | `503` または `200` | Server はキューのポーリング経路を安全に調整できず、空を装わずに型付き利用不能結果を返した。 |
| `draining` | `409` | 登録済み Worker コホートがドレイン中で、新規リースを拒否し `reason: "worker_draining"` を返す。 |

### SDK 動作フラグ {#sdk-behavior-flags}

SDK 動作フラグは、SDK がある論理的なワークフローターン以降のランタイム順序規則を変更したことを、実行の履歴に記録します。リプレイは Worker の現在のコードではなく記録済みのフラグに従うため、修正によって既存の履歴の意味が変わることはありません。

**リーダー。** Worker がフラグを読むのは、Worker プロトコル 1.24 で登録の `capability_manifest` に `workflow_task_turns` と並べて `sdk_behavior_flags_reader` を提示し、登録レスポンスがそれを承認した場合です。フラグ付きのワークフロータスク、クエリ、更新の検証は、そのような登録にだけ送られます。リーダーは Go SDK v0.18.0、PHP SDK 3.54.0、Python SDK 2.46.0、Rust SDK 5.14.0 で提供されています。

**オーサリングが利用できる条件。** 3.56.0 までの Server リリースはフラグを永続化、リプレイ、エクスポート、インポートしますが、すべての提案を拒否します。それ以降のリリースは提案を受け入れ、リーダー機能とは別に `worker_protocol.server_capabilities` で `sdk_behavior_flags_authoring` を公開します。登録レスポンスがこれを含むのは、リーダーの承認と並ぶ場合だけです。Server が提案を記録するのは次の場合だけです。

- チェックポイントではなく、前進するワークフロータスク完了で届いた。
- 取得したタスクが論理的なワークフローターンであり、実行が追跡対象のターンを使っている。
- タスクを取得したのが Worker の稼働中の登録で、その登録がリーダーを承認している。

完了はフラグ ID の一覧である `sdk_behavior_flags` を持ちます。Server はそのターン内で `SdkBehaviorFlagsActivated` を記録し、`sdk_behavior_flags_activation` として返します。フラグは次のターンから適用されます。それ以外の取得には `reason: "sdk_behavior_flags_reader_required"` 付きの `409` が返り、何も書き込まれません。

**ライフサイクル。** 各 SDK は独自のフラグを導入します。

1. キューを処理するすべての SDK リリースでリーダーを出荷し、検証します。
2. キュー上のすべての Worker をリーダー対応リリースにアップグレードします。
3. ディスカバリーが `sdk_behavior_flags_authoring` を公開している間だけフラグを提案します。現在、フラグを提案する公開済み SDK はありません。
4. フラグを廃止するには提案をやめますが、保持された履歴がどちらかを選択しうる間は両方のリプレイ経路を残します。フラグ ID は決して再利用しません。

## Worker 群とタスクキューの可視性 {#fleet-and-task-queue-visibility}

次のコントロールプレーンルートは Worker 群とキュー受け入れの運用診断を公開します。

| メソッド | パス | 用途 |
| --- | --- | --- |
| `GET` | `/api/workers` | 登録済み Worker を一覧。 |
| `GET` | `/api/workers/{workerId}` | 1 Worker を説明。 |
| `DELETE` | `/api/workers/{workerId}` | 1 Worker の登録解除。 |
| `GET` | `/api/task-queues` | タスクキューと受け入れ状態を一覧。 |
| `GET` | `/api/task-queues/{taskQueue}` | キューのワークフロー・アクティビティ・クエリ容量を説明。 |
| `GET` | `/api/task-queues/{taskQueue}/build-ids` | キューで観測したビルド ID を一覧。 |
| `POST` | `/api/task-queues/{taskQueue}/build-ids/drain` | コホートをドレイン中とし新規クレームを止める。 |
| `POST` | `/api/task-queues/{taskQueue}/build-ids/resume` | 以前のドレインを消去し新規クレームを再開する。 |

タスクキューレスポンスで、Worker 不在、Worker スロット飽和、有効リース上限、ディスパッチ上限、クエリタスクのバックプレッシャーを区別します。ドレインと再開は JSON 本文 `{"build_id": "..."}`（バージョンなしは `{"build_id": null}`）を受け入れ、冪等で、コホートに運用担当者の意図を永続化します。Worker 削除後もロールアウト状態を正確に保ちます。Worker ハートビートが `drain_intent: "draining"` を観測すると、ポーリングは新規リースを渡さず、HTTP `409`、`poll_status: "draining"`、`reason: "worker_draining"` を返します。バージョンなしからバージョン付きへの切り替え、カナリア、ドレイン、ロールバックの全手順は [Worker Build-Id のロールアウト](/docs/polyglot/worker-build-id-rollout)を参照してください。

## スケジュールと検索属性 {#schedules-and-search-attributes}

スケジュールルートはコントロールプレーンルートです。

| メソッド | パス | 用途 |
| --- | --- | --- |
| `GET` | `/api/schedules` | スケジュールを一覧。 |
| `POST` | `/api/schedules` | スケジュールを作成。 |
| `GET` | `/api/schedules/{scheduleId}` | 1スケジュールを説明。 |
| `PUT` | `/api/schedules/{scheduleId}` | 仕様、アクション、注記、メモ、検索属性を更新。 |
| `DELETE` | `/api/schedules/{scheduleId}` | スケジュールを削除。 |
| `POST` | `/api/schedules/{scheduleId}/pause` | 今後の発火を一時停止。 |
| `POST` | `/api/schedules/{scheduleId}/resume` | 一時停止から再開。 |
| `POST` | `/api/schedules/{scheduleId}/trigger` | 即時発火。 |
| `POST` | `/api/schedules/{scheduleId}/backfill` | 時間帯をバックフィル。 |
| `GET` | `/api/search-attributes` | 登録済み検索属性を一覧。 |
| `POST` | `/api/search-attributes` | 検索属性を登録。 |
| `DELETE` | `/api/search-attributes/{name}` | 検索属性を削除。 |

検索属性名と型は名前空間検索契約の一部です。運用ダッシュボードやメトリクスラベルに、値の種類が多い高カーディナリティ属性を使うのは避けてください。

### スケジュール dispatch-summary の権威 {#schedule-dispatch-summary}

公開済み native Server 3.10.0 は、スケジュール一覧項目と describe 応答に `version: 1`、`state`、`last_outcome`、`buffered_actions_count` を持つ完全な `dispatch_summary` を追加します。古い producer は省略します。空の一覧では対応を証明できません。バージョンから推測せず、フィールド全体を確認してください。[タグ固定のスケジュール契約](https://github.com/durable-workflow/server/blob/3.10.0/docs/server-reference.md#schedules)に正確な形式があります。

| 状態 | 直近の結果 | 現在のバッファ件数 |
|---|---|---|
| `known` | 完全に記録された dispatch | 0 から 9007199254740991 の整数 |
| `never` | `null`、新規作成時のみ確定 | `0` |
| `unavailable` | `null`、旧データや不正な保存済み権威を含む | `null` |

既知の結果は `started`、`buffered`、`skipped`、`failed` で、完全な結果 ID、記録時刻、理由、該当する workflow/run ID を含みます。現在のバッファ件数は別です。後で排出されても、記録済み buffered 結果と件数ゼロが共存できます。最新 workflow の実行状態も別で、Started の dispatch が後で Failed になった workflow を指す場合があります。

要約はシリアライズ後の UTF-8 で 4096 バイト以下です。遷移が完全な契約を記録できなければ、理由を切り詰めたりスケジュール処理を変更したりせず unavailable の権威を保存します。欠落、null、部分的、未対応のデータは v1 の権威ではありません。有効な unavailable 要約は旧証拠より優先されます。後の describe が欠落や null も含む要約全体を所有し、古い一覧の各フィールドと結合してはいけません。スキーマ更新は旧配列から権威を再構築しません。サイズを制限した一覧ページの読み取りでは、行ごとの describe は不要です。これは producer の動作で、Waterline の公開済み consumer と画面更新の検証は別です。

### スケジュール一覧のフィルターと継続 {#schedule-list-filters}

`GET /api/schedules` はリクエストの名前空間を読み取ります。[通常の公開 PHP Server の検証](https://github.com/durable-workflow/durable-workflow.github.io/issues/402#issuecomment-6370122227)で、フィルターの組み合わせと継続取得を確認しています。次のクエリパラメーターを通常の URL エンコードで送信します。

| パラメーター | 受け付ける値 |
| --- | --- |
| `status` | `active` または `paused`。 |
| `workflow_type` | 空でないワークフロー型。最大255文字。空白のみは無効です。 |
| `query` | 空でない可視性クエリ。最大2048文字。 |
| `page_size` | 1〜200の整数。既定は50。 |
| `next_page_token` | 空でない不透明なトークン。最大8192文字。 |

ステータス、ワークフロー型、クエリ条件は `AND` で結合されます。スケジュールの可視性クエリは、`Region = "eu" AND TaskQueue = "orders"` のように、等値条件を `AND` で結合する構文に対応します。組み込みフィールドは `ScheduleId`、`Status`、`WorkflowType`、`TaskQueue`、`Note` です。それ以外はリクエストの名前空間に登録された検索属性であり、リテラルがその型に一致する必要があります。`keyword_list` 属性の等値条件は要素の包含を調べます。`OR`、`NOT`、`IN`、`LIKE`、範囲比較などは対応しておらず、`422` を返します。

レスポンスには `namespace`、`schedules`、このページの `schedule_count`、`next_page_token` が含まれます。トークンが返された場合だけ継続します。同じ名前空間、ステータス、ワークフロー型、クエリを指定し、トークンを変更せずに返してください。トークンは解析済みのフィルターの組み合わせに結び付いています。ページ取得は変化するデータを読み取り、スナップショットではありません。カーソルが削除された場合やフィルターに一致しなくなった場合は、トークンなしで最初から取得する必要があります。

| HTTP / 理由 | 次の操作 |
| --- | --- |
| `422` / `unsupported_schedule_list_filter` | 未対応のパラメーター名を削除してください。 |
| `422` / `validation_failed` | フィールドの検証エラーを修正してください。 |
| `422` / `unsupported_schedule_visibility_field` | 組み込みフィールドか、この名前空間に登録された属性を使用してください。 |
| `422` / `unsupported_schedule_visibility_predicate` | 等値条件を `AND` で結合してください。 |
| `400` / `malformed_schedule_page_token` | 返されたトークンを変更せずに使用するか、トークンなしで最初から取得してください。 |
| `403` / `schedule_page_token_namespace_mismatch` | 元の名前空間を使うか、目的の名前空間で最初から取得してください。 |
| `409` / `schedule_page_token_filter_mismatch` | フィルターを変更した後は、トークンなしで最初から取得してください。 |
| `409` / `stale_schedule_page_token` | 現在の絞り込み結果をトークンなしで最初から取得してください。 |

[CLI のスケジュール絞り込みとページ取得の例](/docs/polyglot/cli-reference#schedule-list-filters)も同じ契約に従います。一覧取得の拒否には、対象の `field` と検証の詳細が含まれます。再試行の前に理由を確認してください。

## システム操作 {#system-operations}

システムルートには admin ロールが必要です。明示的な運用処理であり、自動化では pass の前に status ルートを使ってください。

| メソッド | パス | 用途 |
| --- | --- | --- |
| `GET` | `/api/system/health` | 名前空間のロールアウト安全性・調整ヘルスを `health` 内に返す。 |
| `GET` | `/api/system/metrics` | 範囲を制限した JSON メトリクスを返す。 |
| `GET` | `/api/system/operator-metrics` | 実行、タスク、バックログ、修復、Worker、構造上限の名前空間スコープ運用メトリクスを返す。 |
| `GET` | `/api/system/repair` | ワークフロー修復バックログを検査。 |
| `POST` | `/api/system/repair/pass` | 修復処理を1回実行。 |
| `GET` | `/api/system/activity-timeouts` | アクティビティタイムアウトのバックログを検査。 |
| `POST` | `/api/system/activity-timeouts/pass` | タイムアウト強制処理を1回実行。 |
| `GET` | `/api/system/retention` | 保持期限による清掃バックログを検査。 |
| `POST` | `/api/system/retention/pass` | 保持期限の削除処理を1回実行。 |

保持では status ルートが現在の名前空間ポリシーを読み、上限付きの適格実行リストを返します。ポリシー変更は既存の閉じた履歴にも影響します。無指定の pass は期限切れを選び、明示 `run_ids` は経過時間の制限フィルターなしで閉じた実行を直接対象にします。永久保持とアーカイブ済み実行の保護は引き続き適用されます。ポリシー変更や清掃前に[保持手順とバックアップ手順](./server.md#retention)を確認してください。

`/api/system/health` は、1名前空間がトラフィックを受け続けられるほど健全かを知る最短経路です。`{namespace, health}` を返し、`health` は分類したロールアウト安全性検査、ネストした `health.operator_metrics`、ヘルスサーフェスが使う構造上限概要を含みます。

`/api/system/operator-metrics` は、生のバックログ件数、互換性ブロックの経過時間、Worker 群の詳細、要約ヘルスの基となるその他の運用メトリクスが必要なときの、名前空間スコープの `/api/cluster/info` 対応サーフェスです。

`/api/system/metrics` は JSON 運用サーフェスであり、Prometheus スクレイプエンドポイントではありません。メトリクス名と次元は Server の増加制限ポリシーで制限します。

## エラー契約 {#error-contract}

エラーレスポンスは HTTP 状態コードと名前付きの機械可読理由を使います。クライアントは文章メッセージではなく、`reason` またはネストしたコントロールプレーン・Worker プロトコルの理由フィールドで分岐するべきです。

一般的な状態:

| 状態 | 意味 |
| --- | --- |
| `400` | プロトコル・バージョンヘッダーの欠落・未対応、不正クエリ、未対応のルートメソッド。 |
| `401` | 認証の欠落または不正。 |
| `403` | 認証済みトークンに必要ロールがない。 |
| `404` | 名前空間、ワークフロー、実行、スケジュール、Worker、検索属性が見つからない。 |
| `409` | 開始済みワークフロー、不正な実行対象、再利用された[コマンドキー](#command-keys)（`request_id_conflict` または `request_id_ambiguous`）など、重複・競合。 |
| `422` | 検証失敗。フィールド単位の詳細を含む。 |
| `429` | 受け入れ容量またはタスクキュー容量が満杯。 |
| `503` | 必要なトポロジーロールをホストしないノードへ届いた。ホスト型ルートは `reason: "topology_role_unavailable"` と `current_shape`、`current_process_class`、`current_roles`、`required_roles`、`missing_roles` を返す。同じ状態で `reason: "workflow_v2_blocked"`、`blocked_by`、`remediation` がある場合、workflow v2 ブートストラップがブロック中のワークフロー開始・変更、スケジュール変更、ブリッジアダプター、Worker プロトコルを対象とする。復旧中の検査のため、スケジュール読み取り（`GET /api/schedules`、`GET /api/schedules/{scheduleId}`、`GET /api/schedules/{scheduleId}/history`）は利用可能。 |
| `500` | Server 失敗。操作が冪等または冪等性キーを持つ場合だけ再試行可能と扱う。 |

検証レスポンスは `reason: "validation_failed"` と `errors` または `validation_errors` を含みます。ワークフローコマンドレスポンスは、ネストした `control_plane` オブジェクトにも検証・操作詳細を射影します。

## 関連項目 {#see-also}

- [Server ガイド](/docs/polyglot/server)
- [名前空間、認証、Worker 登録](/docs/polyglot/namespace-auth-workers)
- [Worker プロトコル](/docs/polyglot/worker-protocol)
- [タスクキューの受け入れ](/docs/polyglot/task-queue-admission)
- [外部実行](/docs/polyglot/external-execution)
- [CLI コマンドリファレンス](/docs/polyglot/cli-reference)
