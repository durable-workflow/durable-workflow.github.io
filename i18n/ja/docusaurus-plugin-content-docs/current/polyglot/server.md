---
sidebar_position: 2
title: Server
description: Durable Workflow 独立 Server のデプロイと設定。
tags:
  - server
  - control-plane
  - operations
  - polyglot
keywords:
  - Durable Workflow Server
  - 独立 Server
  - コントロールプレーン API
  - 複数言語のワークフロー
---

# Server {#server}

公開済みの Durable Workflow Server は、独立型のワークフローオーケストレーションサービスです。Server 3.x はネイティブ（Rust）実装で、単一プロセスとして動作し、言語に依存しない HTTP+JSON のコントロールプレーンと Worker プロトコルを提供します。実装言語はアプリケーション側の使用言語の条件ではありません。この境界の背後で組み込み PHP エンジンを実行していた PHP Server 2.x は 2.11.8 で凍結され、今後リリースはありません。

## PHP チーム専用ですか？ {#is-this-only-for-php-teams}

専用ではありません。[Go](./go.md)、PHP、Python、Rust、[TypeScript](./typescript.md) はいずれも公式 SDK です。Go、Python、Rust、TypeScript のいずれかだけを使うチームでも、公開 Server を基盤としてデプロイし、各言語の SDK でワークフローとアクティビティを実装して公開プロトコルで通信できます。アプリケーションに Laravel を組み込んだり、Laravel アプリケーションへ変更したりする必要はありません。

運用者は公開 Server イメージとそのデータベースをデプロイします。アプリケーションはその接続先に Go、PHP、Python、Rust、TypeScript Worker を接続します。オーケストレーション状態と公開コントロールプレーン・Worker 境界は Server が管理します。Laravel アプリケーションは PHP SDK の Laravel ブリッジを使います。それ以外の場所に Laravel を導入する必要はありません。

次が必要な場合に独立 Server を使用します。
- **複数言語のワークフロー**：Go、PHP、Python、Rust、TypeScript のワークフローとアクティビティ Worker で一つの永続 runtime を共有
- **マイクロサービスの調整**：異なる言語のサービスをオーケストレーション
- **集中管理 runtime**：複数アプリケーションで同じエンジンを共有
- **Laravel 以外の環境**：Laravel 外でも Durable Workflow を利用

現在、組み込み Laravel ライブラリまたは Workflow v1 を使っている場合は、[Laravel アプリをサービスモードへ移行する](/docs/laravel-adoption/)に従って既存アプリケーションと並行して Server を配置し、Worker を接続して新規開始だけを Server へ送ります。

Worker のビルド群を更新・ドレインする場合や、ロールバック中も長期実行を互換実行環境に固定したい場合は、[Worker の互換性とルーティング](/docs/polyglot/worker-compatibility-routing)を使ってください。

PHP Server 2.x が `GET /api/cluster/info` で公開するロール名、プロセスクラス、権限境界、障害ドメイン、移行経路は、[Server のロールトポロジー](/docs/polyglot/server-role-topology)を参照してください。ネイティブ 3.x Server は単一プロセスで動作し、トポロジーマニフェストを公開しません。

## クイックスタート {#quick-start}

### 公開イメージと SQLite {#published-image--sqlite}

ソースなしで最も簡単に動かす方法は公開 Docker イメージです。ネイティブイメージの既定は `/app/database/database.sqlite` の SQLite です。コンテナを置き換えてもデータベースが残るように、`/app/database` をボリュームにマウントします。

```bash
server_image=%%artifact.serverDockerHubImage%%
export DW_AUTH_TOKEN=dev-token

docker volume create durable-workflow-server-quickstart

docker rm -f durable-workflow-server >/dev/null 2>&1 || true
docker run -d --name durable-workflow-server \
  -p 127.0.0.1:8080:8080 \
  -v durable-workflow-server-quickstart:/app/database \
  -e DW_AUTH_TOKEN="$DW_AUTH_TOKEN" \
  "$server_image"

until curl -sf http://localhost:8080/api/ready >/dev/null; do sleep 1; done
curl http://localhost:8080/api/health
curl -H "Authorization: Bearer $DW_AUTH_TOKEN" \
  http://localhost:8080/api/cluster/info \
  | jq '{version, implementation}'
```

初回起動時に、Server はスキーマと `default` Namespace を作成します。SDK Worker が停止していても、同じプロセスが永続タイマーとスケジュールを発火し、アクティビティのタイムアウト適用を含むメンテナンス処理を実行します。ブートストラップコマンド、キュー Worker、スケジューラーはありません。`DW_AUTH_TOKEN` がないと Server は起動を拒否します。

API はループバックにのみ公開され、`dev-token` はこのローカル演習用です。リモートアクセスには独自認証情報、TLS、ネットワーク制御を設定した Compose を使用してください。

演習が終わったら、このコンテナとデータベースを削除します。

```bash
docker rm -f durable-workflow-server
docker volume rm durable-workflow-server-quickstart
```

### 公開イメージと Compose {#published-image--compose}

ソースなしで MySQL を使う構成には、公開 Compose アーティファクトを使用します。選択したリリースから取得し、イメージを固定します。

```bash
curl -fsSLO %%artifact.serverComposeUrl%%

export %%artifact.serverImageEnv%%
export DW_AUTH_TOKEN=dev-token

docker compose -f docker-compose.published.yml up -d --wait
curl -H "Authorization: Bearer $DW_AUTH_TOKEN" \
  http://localhost:8080/api/cluster/info \
  | jq '{version, implementation}'
```

このスタックはネイティブ Server と MySQL で構成されます。`DW_AUTH_TOKEN` が設定されるまで Compose は起動を拒否します。本番用 env ファイル、バックアップ、アップグレードは [デプロイガイド](/docs/deployment#single-node-production)で説明しています。

3.9.x からを含む native 3.10.0 への更新では、再起動前に[明示的なスキーマ更新](../deployment.md#native-schema-upgrade-3-10)が必要です。さらに古いバージョンは途中の手順も必要です。DB と外部 payload ストレージをバックアップし、ロールバック時はそのバックアップを復元します。

### ポート {#ports}

| サービス | ポート | 用途 |
|---------|------|---------|
| Server API | 8080 | コントロールプレーンと Worker プロトコル。既定では `127.0.0.1` に公開（`SERVER_BIND_ADDRESS`、`SERVER_PORT`） |
| MySQL | 3306 | データベース。Compose ネットワーク内からのみ到達可能 |

## 設定 {#configuration}

Server は環境変数で設定します。主な値は下記のとおりです。運用者向け `DW_*` 契約の全体は [Server 設定リファレンス](/docs/polyglot/server-config-reference)を参照してください。

### データベース {#database}

```bash
DB_CONNECTION=mysql
DB_HOST=mysql
DB_PORT=3306
DB_DATABASE=workflow
DB_USERNAME=workflow
DB_PASSWORD=secret
```

宣言された基準は MySQL 8.0、PostgreSQL 13、SQLite 3.35 です。[データベース表](./database-support.md)は、この互換性宣言と正確なソーステスト、公開イメージの検証を区別します。ネイティブ Server は `DB_CONNECTION=sqlite`（既定）、`mysql`、`mariadb`、`pgsql` を受け付け、MySQL または PostgreSQL がまだ接続を受け付けない場合は待機します。

### 認証 {#authentication}

ネイティブ Server はトークン認証を使います。共有の `DW_AUTH_TOKEN` は必須です。これがないと Server は起動を拒否し、このトークンはすべてのロールで受け付けられます。

```bash
DW_AUTH_DRIVER=token
DW_AUTH_TOKEN=your-secret-token-here
```

すべてのリクエストに `Authorization: Bearer your-secret-token-here` が必要です。

最小権限のクライアントには、ロール別トークンを追加し、Worker とアプリケーションには権限の狭いトークンを渡します。共有トークンは管理者トークンと同様に秘密にしてください。ネイティブ Server は `DW_AUTH_BACKWARD_COMPATIBLE=false` を拒否するため、共有トークンを無効にはできません。

```bash
DW_AUTH_DRIVER=token
DW_AUTH_TOKEN=shared-secret
DW_WORKER_TOKEN=worker-secret
DW_OPERATOR_TOKEN=operator-secret
DW_ADMIN_TOKEN=admin-secret
```

Worker トークンは登録、ポーリング、ハートビート、完了を行えます。運用者トークンは開始、一覧、シグナル、クエリ、Update、修復、キャンセル、強制終了、アーカイブ、観測を行えます。管理者トークンは Namespace や保持管理などの管理エンドポイントを使用できます。

ネイティブ Server は `signature` ドライバーを拒否します。リリースイメージは、すべてのリクエストを管理者として受け入れてしまう `DW_AUTH_DRIVER=none` も拒否します。

### 保持 {#retention}

Server は Namespace の保持設定で、削除対象となる終了済み履歴を選びます。既定の有限保持期間は次で設定します。

```bash
DW_HISTORY_RETENTION_DAYS=30
```

各走査は Namespace の**現在の**設定を使います。期間の変更は、変更前に終了した履歴にも適用されます。更新日から各実行に新しい保持期間が始まるわけではありません。

| 設定変更 | 保持済みの終了実行への影響 |
| --- | --- |
| 有限保持の短縮 | 次の走査で古い実行が対象になります。 |
| 有限保持の延長 | 保持中の実行は対象から外れる場合があります。削除済み履歴は戻りません。 |
| `forever` へ変更 | 走査は何も選ばず、明示的な保持処理も除外します。 |
| `forever` から `bounded` へ | `retention_days` を指定し、既存の終了履歴もその期間で判定します。 |

例えば **10 月 19 日 12:00 UTC** に、**10 月 1 日 12:00 UTC** に終了した実行は 18 日経過しています。7 日の期間外で、90 日の期間内です。90 日から 7 日へ変えると直ちに対象になり、その後の処理で削除され得ます。選択条件は厳密な「より前」なので、境界時刻と完全に同じ終了時刻はその走査に含まれません。

#### 保持設定の変更を確認する {#review-a-retention-change}

保持期間を短縮する前に終了時刻を確認し、必要な履歴を保存します。重要な実行を[履歴エクスポート API](./server-api-reference.md#workflow-control-plane)で出力し、復旧可能なデータベースと外部ペイロードのバックアップを保持してください。Replay エクスポートには参照先オブジェクトも必要であり、データベースとストレージのバックアップの代わりにはなりません。

##### 保持設定の変更をプレビューして適用する {#preview-and-apply-a-retention-change}

ネイティブ Server 3.30.0 以降では、提案した保持ポリシーが有効になる前にその影響を確認し、そのプレビューがまだ有効な間だけ適用できます。どちらのルートにも管理者の認証情報が必要です。PHP Server 2.x と以前のネイティブリリースにはこれらのルートはありません。後述の `PUT /api/namespaces/{namespace}` は変わりません。引き続き計画も確認もなしにポリシーを直ちに有効にするため、既存のクライアントはそのまま動作します。

提案する `retention_mode` と `retention_days` を指定して計画を要求します。各フィールドは Namespace 更新と同じ規則に従い、省略したフィールドは現在の値を保ちます。任意の `scan_limit`（既定 1000、最大 10000）は各件数の上限です。任意の `hold_scan_limit`（既定 100、最大 1000）は、保持条件を確認する実行数の上限です。

```bash
curl -sS -X POST "$DURABLE_WORKFLOW_SERVER_URL/api/namespaces/orders-prod/retention-plan" \
  -H "Authorization: Bearer $DW_ADMIN_TOKEN" \
  -H "X-Durable-Workflow-Control-Plane-Version: 2" \
  -H "Content-Type: application/json" \
  -d '{"retention_mode":"bounded","retention_days":7}'
```

計画は何も書き込みません。ポリシーを変更せず、実行に印を付けず、ペイロードオブジェクトを取得せず、何も削除しません。適用する前に、`durable-workflow.v2.retention-plan.v1` の応答で次のフィールドを確認してください。

| フィールド | 示す内容 |
| --- | --- |
| `current_policy`、`proposed_policy` | 各ポリシーとその境界時刻。 |
| `retroactive` | 日数の短縮や `forever` から有限ポリシーへの変更など、現在のポリシーでは保持される終了済み実行が提案によって削除対象になる場合は `true`。 |
| `changes` | アーカイブされていない終了済み実行のうち、新たに削除対象になるもの（`newly_eligible`）、対象から外れるもの（`no_longer_eligible`）、引き続き対象のもの（`unchanged_eligible`）、引き続き保持されるもの（`unchanged_retained`）。それぞれ例として最大 5 件の実行を古い順に示します。 |
| `exclusions` | 提案した境界より古いアーカイブ済み実行（`archived`）、`forever` の提案で保持される終了済み実行（`forever`）、未終了の実行（`not_terminal`）。さらに、削除対象でも現時点では削除がスキップされる実行。原因は、放棄されたまま開いているアクティビティ（`detached_activity_hold`）、Server が解決できないペイロード参照（`external_payload_cleanup_unavailable`）、有効なオンラインバックアップの保持（`backup_hold`）です。 |
| `policy_revision`、`plan_revision` | 適用時に送り返す値。`policy_revision` は Namespace の現在のポリシーを識別します。`plan_revision` は計画をそのポリシーとこの提案そのものに結び付けます。 |

各件数には `count`、`lower_bound`、`complete` があります。走査上限に達した件数は `count: null` と `complete: false` になり、計画の `incomplete` 一覧にその名前が載ります。そのような件数は正確な値ではなく最小値として扱ってください。保持モードや日数の変更は必ず新しい `policy_revision` を生みます。説明の変更など、その他の Namespace 更新も `updated_at` を変えるため、通常は新しいリビジョンを生みますが、それは保存される精度の範囲に限られます。PostgreSQL と MySQL は `updated_at` を最も近い整数秒に丸め、MariaDB は秒未満を切り捨てます。そのため、直前の Namespace 書き込みと同じ秒が保存される更新では、リビジョンは変わりません。Server は SQLite の時刻をミリ秒付きで書き込みます。

計画はある時点の走査であり、削除対象の確定集合ではありません。1 つのスナップショットを読み、その時点だけを表します。次の保持処理までに、実行が終了する、境界を過ぎる、アーカイブされる、保持条件が付く・外れることがあり、ポリシー自体も変わり得ます。計画は、後の削除で消える実行の固定一覧ではありません。

計画を適用するには、同じ提案に計画の `policy_revision` と `plan_revision` を付けて送ります。削除は元に戻せないため、遡及的な提案には `"confirm_retroactive_pruning": true` も必要です。この例の 2 つのリビジョンは、実際の計画の値に置き換えてください。

```bash
curl -sS -X POST "$DURABLE_WORKFLOW_SERVER_URL/api/namespaces/orders-prod/retention-plan/apply" \
  -H "Authorization: Bearer $DW_ADMIN_TOKEN" \
  -H "X-Durable-Workflow-Control-Plane-Version: 2" \
  -H "Content-Type: application/json" \
  -d '{"retention_mode":"bounded","retention_days":7,"policy_revision":"sha256:…","plan_revision":"sha256:…","confirm_retroactive_pruning":true}'
```

確認とポリシー更新は 1 つの書き込みトランザクションで実行されるため、その間に他のポリシー変更が入ることはありません。次の場合、適用は何も変更せずに拒否されます。

| ステータスと理由 | 原因 | 次の操作 |
| --- | --- | --- |
| `409 retention_policy_revision_stale` | 計画の後に Namespace が変更されました。応答には現在の `policy_revision` が含まれます。 | 新しい計画を要求して確認します。 |
| `409 retention_plan_revision_mismatch` | 送信したポリシーが計画したポリシーと異なります。 | 計画したポリシーを送るか、先にこのポリシーの計画を作成します。 |
| `422 retention_pruning_confirmation_required` | 提案が遡及的で、`confirm_retroactive_pruning` が `true` ではありません。 | 新たに削除対象になる実行とバックアップを確認してから承認します。 |
| `422` 検証エラー、`422 invalid_namespace_definition` | リビジョンがないか、提案が Namespace 更新の規則に反しています。 | リクエストを修正し、提案が変わる場合は再度計画します。 |

受け付けられた適用は、スキーマ `durable-workflow.v2.retention-apply.v1` で応答します。`applied_at`、`retroactive`、`confirmed_retroactive_pruning`、`previous_policy` とその `previous_policy_revision`、適用された `policy` とその新しい `policy_revision` を返します。保持モードや日数を変える計画は、適用するとリビジョンが変わるため、2 回適用できません。現在のモードと日数を提案する計画はポリシーを変えませんが、`updated_at` は更新するため、その Namespace の他の未適用の計画が古くなることがあります。再度の適用は、保存された `updated_at` が変わっていない場合（PostgreSQL、MySQL、MariaDB では保存された秒が同じ場合）にだけ受け付けられ、同じポリシーを書き直します。それ以外の場合は古い計画として拒否されます。

適用で変わるのは Namespace のポリシーだけです。実行に印を付けたり、アーカイブしたり、削除したりはせず、猶予期間も始まりません。ポリシーは `applied_at` から有効です。その後の各保持処理は、その時点の境界より古い、アーカイブされていない終了済み実行を削除します。計画の後に終了した実行や境界を過ぎた実行も含まれる場合があり、その時点でアーカイブ済みまたは保持中の実行はスキップされます。

##### ポリシーを直接更新する {#update-the-retention-policy-directly}

計画を使わない場合は、管理者の認証情報で Namespace を更新します。新しいポリシーは直ちに有効になります。

```bash
curl -sS -X PUT "$DURABLE_WORKFLOW_SERVER_URL/api/namespaces/orders-prod" \
  -H "Authorization: Bearer $DW_ADMIN_TOKEN" \
  -H "X-Durable-Workflow-Control-Plane-Version: 2" \
  -H "Content-Type: application/json" \
  -d '{"retention_mode":"bounded","retention_days":7}'
```

`forever` には `{"retention_mode":"forever","retention_days":null}` を送ります。有限保持へ戻す場合は、1～365 日の明示的な期間が必要です。

現在の Namespace 設定と、件数上限付きの削除対象一覧を確認します。

```bash
curl -sS "$DURABLE_WORKFLOW_SERVER_URL/api/system/retention?limit=100" \
  -H "Authorization: Bearer $DW_ADMIN_TOKEN" \
  -H "X-Namespace: orders-prod" \
  -H "X-Durable-Workflow-Control-Plane-Version: 2"
```

`cutoff` は今回の走査の境界です。`expired_run_count` は全滞留数ではなく、`scan_limit` までの応答 ID 数です。`scan_pressure: true` は上限到達を示します。この読み取りは履歴を削除しません。

更新は削除のプレビューでも猶予期間でもありません。通常の Worker ハートビートも、変更後に小規模で頻度制限された削除を起動できます。毎分実行される Server のメンテナンスループや明示的なシステム処理も対象実行を扱います。ポリシー短縮**前に**バックアップと確認を行ってください。

#### 削除と保護 {#retention-cleanup-and-protections}

`run_ids` なしの `POST /api/system/retention/pass` は、現在の設定で期限切れの実行を上限まで選びます。`pruned`、`skipped`、`failed` と各実行の理由で、選択と削除完了を区別してください。

:::warning 実行 ID を指定すると経過日数の走査を迂回します

`run_ids` を指定すると、有限保持期間より新しいものも含め、指定した終了実行を直接対象にします。期限切れ一覧との積集合ではありません。対象ごとに破壊的操作として確認してください。通常の経過日数に基づく削除では `run_ids` を省略します。

:::

保持処理はアーカイブ済み実行と `forever` の Namespace を除外します。アーカイブは同じデータベースに履歴を保持するだけで、独立バックアップではありません。切り離したアクティビティの未完了など、他の保持条件でも削除が止まります。対象になっただけで削除済みと考えず、理由を確認してください。

1～365 日の有限保持を超える記録には、データベースに残すか、独立した検証済みエクスポートを管理するかを選びます。[長期履歴の手順](../retention.md#keeping-history-beyond-database-retention)は `CloseTime`、ページング、外部バイト、削除前の照合を説明しています。公開 API にアーカイブ解除はないため、アーカイブ済み実行は後から Server の保持処理で削除できません。

削除は履歴、関連詳細、削除可能な外部ペイロードを取り除きます。後から期間を延長しても復元できません。

履歴エクスポートは外部参照を保持しますが、そのオブジェクトの独立したコピーは作りません。native Server 3.0.3 以降では、`dw workflow:history-archive`（dw 2.13.0 以降、管理者資格情報が必要）が自己完結型の検証済みアーカイブを書き出します。アーカイブには、エクスポート、エクスポートが参照するすべての外部オブジェクトの正確なバイト、それらのダイジェストを記したマニフェスト、レシートが含まれます。アーカイブは、保持期間によって実行が削除された後も、Server やそのペイロードストアがなくても読み取れます。[履歴アーカイブのコマンド](./cli-reference.md#history-archives)と Server の[アーカイブ形式ガイド](https://github.com/durable-workflow/server/blob/main/docs/history-archives.md)を参照してください。native Server 3.30.0 が追加するのは、オフライン検証コマンド `durable-workflow-server history-archive verify` だけです。また、削除済み履歴の `history_complete` フラグを信頼せず拒否してください。既知の誤った完全性の問題は [Workflow #856](https://github.com/durable-workflow/workflow/issues/856) で未解決のままです。

### Namespace {#namespaces}

ネイティブ Server は、起動時にスキーマを作成するときに `default` Namespace も作成します。Namespace ヘッダーを省略したリクエストは `default` を使います。`DW_DEFAULT_NAMESPACE` に `default` 以外の値を設定すると、ネイティブ Server は起動を拒否します。PHP 2.x では、`server-bootstrap` コマンドがマイグレーションと Namespace の初期化を行い、ヘッダーを省略したリクエストが使う Namespace を `DW_DEFAULT_NAMESPACE` で変更できます。

```bash
DW_DEFAULT_NAMESPACE=default
```

API から Namespace を作成します。

```bash
curl -X POST http://localhost:8080/api/namespaces \
  -H "Authorization: Bearer $TOKEN" \
  -H "X-Durable-Workflow-Control-Plane-Version: 2" \
  -H "Content-Type: application/json" \
  -d '{
    "name": "production",
    "description": "Production workflows",
    "retention_days": 90
  }'
```

## ヘルスチェック {#health-checks}

ネイティブ Server は三つの検出エンドポイントを公開します。`GET /api/health` と `GET /api/ready` は認証情報が不要です。`GET /api/cluster/info` には Worker、オペレーター、管理者のいずれかのトークンが必要です。三つとも、コントロールプレーンのバージョンヘッダーは不要です。

### API の稼働確認 {#api-health}

```bash
curl http://localhost:8080/api/health
```

Server がデータベースに対して簡単なクエリを実行できる場合、`200 OK` を返します。

```json
{"status":"serving","checks":{"database":true}}
```

クエリが失敗すると、`"status":"degraded"` と `"database":false` を含む `503 Service Unavailable` を返します。データベース障害でこの確認は失敗するため、再起動を引き起こす liveness プローブには使わないでください。Helm チャートは TCP の liveness プローブを使い、readiness を `/api/ready` に割り当てています。

### 準備状態 {#readiness}

```bash
curl http://localhost:8080/api/ready
```

`/api/ready` はデプロイのゲートです。プロセス内のタイマー・メンテナンスループが動作して正常であり、Server がスキーマに必要なすべてのテーブルを読み取れる場合だけ `200 OK` を返します。

```json
{
  "status": "ready",
  "development": false,
  "checks": {
    "database": {
      "status": "ok",
      "mode": "schema_read",
      "write_capacity_verified": false,
      "tls": {
        "mode": null,
        "encrypted": null,
        "ca_verified": null,
        "hostname_verified": null,
        "evidence": "not_verified",
        "scope": "rust_to_configured_database_endpoint"
      }
    }
  },
  "qualification": "release"
}
```

それ以外の場合は、`"status":"not_ready"` と `checks.database.status: "failed"` を含む `503 Service Unavailable` を返し、`tls` ブロックは含みません。

- `checks.database.mode: "schema_read"` と `write_capacity_verified: false` は、準備確認がスキーマを読み取れることを証明するだけで、データベースの書き込み能力までは証明しないことを示します。
- `checks.database.tls` は、[データベース TLS](/docs/polyglot/server-config-reference#database-tls) 設定がこの接続に対して保証する内容を報告します。例は TLS が適用されない SQLite の場合です。
- 公開イメージでは `development` が `false`、`qualification` が `"release"` です。リリースバージョンを持たないソースビルドでは `true` と `"unpublished_execution_slice"` を報告します。

ネイティブにはマイグレーション確認、ロールアウト安全性の判定、初期化ゲートがありません。起動時にスキーマを作成または確認し、PHP 用または不明なデータベースに対しては、[ネイティブへの引き継ぎ](%%artifact.serverTakeoverRunbookUrl%%)を実行するまで起動を拒否します。

### Server の能力 {#server-capabilities}

```bash
curl http://localhost:8080/api/cluster/info \
  -H "Authorization: Bearer $TOKEN"
```

ビルド識別、能力フラグ、プロトコルのマニフェスト、制限値、そして `X-Namespace`（または `namespace` クエリパラメーター、どちらもなければ `default`）で指定した Namespace の検出情報を返します。3.5.0 イメージの出力を抜粋します。

```json
{
  "version": "3.5.0",
  "implementation": "rust",
  "development": false,
  "server_id": "2145ce2abb12",
  "default_namespace": "default",
  "supported_sdk_versions": {
    "php": ">=3.8.1,<4.0.0",
    "python": ">=2.13.0,<3.0.0",
    "rust": ">=4.10.3,<5.0.0",
    "cli": ">=2.0.0,<3.0.0"
  },
  "client_compatibility": {
    "schema": "durable-workflow.v2.client-compatibility",
    "version": 2,
    "authority": "protocol_manifests",
    "fail_closed": true,
    "...": "..."
  },
  "capabilities": {
    "workflow_tasks": true,
    "activity_tasks": true,
    "signals": true,
    "queries": true,
    "updates": true,
    "schedules": true,
    "child_workflow_start_turn": true,
    "condition_wait_occurrence_deadline": true,
    "timer_runtime_contract": false,
    "payload_codecs": ["avro"],
    "response_compression": []
  },
  "control_plane": {
    "version": "2",
    "request_contract": { "schema": "durable-workflow.v2.control-plane-request.contract", "version": 1, "...": "..." }
  },
  "worker_protocol": {
    "version": "1.20",
    "server_capabilities": {
      "supported_workflow_task_commands": ["schedule_activity", "start_timer", "complete_workflow", "..."],
      "query_tasks": true,
      "workflow_updates": true,
      "sticky_execution": { "supported": true, "...": "..." },
      "sticky_history_suffix": { "supported": true, "version": 1 },
      "activity_workflow_continuation": { "version": 1, "...": "..." },
      "...": "..."
    }
  },
  "namespace": { "name": "default", "exists": true, "status": "active", "...": "..." },
  "limits": { "max_payload_bytes": 2097152, "...": "..." },
  "structural_limits": { "...": "..." },
  "discovery": {
    "mode": "compatibility",
    "operator_metrics_path": "/api/system/operator-metrics",
    "task_repair_path": "/api/system/repair"
  },
  "native_unqualified": {
    "topology": "Native runs as one process role and publishes no topology manifest.",
    "...": "..."
  },
  "payload_codec": "avro",
  "qualified_for_php_takeover": false
}
```

クライアントコード向けの主なフィールドの注意点：

- ビルドバージョンは `server_version` ではなく `version` です。ネイティブ Server では `implementation` が `"rust"` です。
- API を呼び出す前に `control_plane.version` と `worker_protocol.version` を確認してください。ネイティブ 3.5.0 はコントロールプレーン `2` と Worker プロトコル `1.20` を提供し、`1.0` から `1.20` までの任意のプロトコルバージョンを送る Worker 要求を受け付けます。
- 3.5.0 以降、`worker_protocol.server_capabilities` は `sticky_execution` と `sticky_history_suffix` を示します。3.4.0 以降は `activity_workflow_continuation` も示します。3.31.2 以降、このオブジェクトは `supported_versions` に `2` を含み、`v2` メンバーも持ちます。PHP SDK 3.38.0 以降のワーカーは、Server がバージョン 2 を示している場合は既定でそれを使い、示していない場合は通常の方法でアクティビティを完了します。それより前の PHP SDK のワーカーは、自身でオプトインした場合だけこの機能を使います。5 ステップのワークフロー 200 件のベンチマークでは、バージョン 2 により中央値の所要時間が 27〜29% 短縮されました（[測定結果](https://github.com/durable-workflow/server/issues/1181#issuecomment-7236357754)）。
- ワークフロータスクのコマンドは `worker_protocol.server_capabilities.supported_workflow_task_commands` にあります。
- `false` の能力フラグは、ネイティブが提供しない機能や公開契約を示します。ネイティブは圧縮しない応答を送るため、`response_compression` は空です。
- `native_unqualified` は、PHP 2.x の応答のうちネイティブが含めない各メンバーを理由とともに列挙します。`topology` が含まれます。
- 3.1.0 以降、ネイティブは `supported_sdk_versions` と `client_compatibility` も提供し、CLI の `server:info` と `doctor` がこれらを読み取ります。`client_compatibility.authority` は `"protocol_manifests"` です。API を呼び出す前に、SDK の範囲ではなくプロトコルのマニフェストを確認してください。
- ペイロードコーデックは Avro だけです。`capabilities.payload_codecs` は正確に `["avro"]` です。
- `qualified_for_php_takeover` は常に `false` です。これは起動時にデータベースをテイクオーバーすることのない、実行中の Server を表すもので、`upgrade-takeover` がお使いのデータベースを受け入れるかどうかを示すものではありません。
- 応答には `auth_composition_contract`、`principal_attribution_contract`、`service_catalog_read_contract`、`message_streams_contract` のマニフェストも含まれます。
- `worker_protocol` に含まれるのは `version`、`server_capabilities`、そして 3.31.5 以降はデフォルトの Worker ヘッダー受け入れを記述する `negotiation` だけです。ネイティブは PHP 2.x の外部実行マニフェストをいずれも公開しません。`external_execution_surface_contract`、`external_task_input_contract`、`external_task_result_contract`、`invocable_carrier_contract`、`external_executor_config_contract` はなく、`capabilities.external_executor_config_contract` と `capabilities.invocable_carrier_contract` は `false` です。[外部実行サーフェス](/docs/polyglot/external-execution)を参照してください。

## Worker の接続 {#connecting-workers}

Worker が Server にポーリングして、ワークフローやアクティビティを実行します。API 全体は [Worker プロトコル](/docs/polyglot/worker-protocol)を、ルートのロール表、Namespace 解決、正確な登録ペイロードは [Namespace、認証、Worker 登録](/docs/polyglot/namespace-auth-workers)を参照してください。

### PHP Worker {#php-workers}

フレームワーク非依存の PHP アプリケーションやリモート Worker は、独立 Server 用 SDK を使います。Laravel は必要ありません。

<!-- docs-example id="server.php-sdk.install" -->
```bash
composer require %%artifact.phpSdkComposerPackage%%
```

クライアントを作り、Worker にワークフローやアクティビティの callable を登録します。

```php
use DurableWorkflow\Client;
use DurableWorkflow\Worker;
use DurableWorkflow\Worker\WorkflowContext;

$client = new Client(
    'http://localhost:8080',
    token: getenv('DURABLE_WORKFLOW_AUTH_TOKEN') ?: null,
    namespace: 'default',
);

$worker = new Worker($client, taskQueue: 'polyglot-php');
$worker->registerWorkflow(
    'invoice',
    static function (WorkflowContext $context, string $invoiceId): array {
        $context->activity('charge-card', [$invoiceId]);

        return ['invoice_id' => $invoiceId, 'status' => 'paid'];
    },
);
$worker->run();
```

クライアント、認証、ペイロード、Worker のライフサイクル、および Laravel アプリケーション向けの Laravel ブリッジは [PHP SDK ガイド](/docs/polyglot/php/)を参照してください。

### Python Worker {#python-workers}

Python Worker は `durable-workflow` SDK を使用します。

```bash
pip install %%artifact.pythonPackagePin%%
```

Worker の設定は [Python SDK](/docs/polyglot/python) ガイドを参照してください。

### その他の言語の Worker {#custom-language-workers}

どの言語でも、次の手順で Worker を実装できます。
1. `POST /api/worker/register` で登録
2. `POST /api/worker/workflow-tasks/poll`、`POST /api/worker/activity-tasks/poll`、`POST /api/worker/query-tasks/poll` でロングポーリング
3. `POST /api/worker/workflow-tasks/{id}/complete`、`POST /api/worker/activity-tasks/{id}/complete`、`POST /api/worker/query-tasks/{id}/complete` で完了

すべてのリクエストに次が必要です。
- `Authorization: Bearer $TOKEN`
- `X-Namespace: your-namespace`
- `X-Durable-Workflow-Protocol-Version: 1.0`

Server は Namespace の存在を検証します。Worker やクライアントを向ける前に `POST /api/namespaces` で登録してください。なければ `404`、`reason: "namespace_not_found"` を返します。

curl による手順は [Server README](https://github.com/durable-workflow/server#getting-started-end-to-end-workflow)を参照してください。

登録スロット、有効リース上限、毎分配信予算、クエリのバックプレッシャー調整は、[タスクキューの受付制限](/docs/polyglot/task-queue-admission)を参照してください。

## CLI {#cli}

[Durable Workflow CLI](/docs/polyglot/cli) は Server のシェルインターフェースです。

```bash
# Install — Linux and macOS
curl -fsSL https://durable-workflow.com/install.sh | sh

# Install — macOS (Homebrew alternative)
brew install durable-workflow/tap/dw

# Install — Windows (PowerShell)
# irm https://durable-workflow.com/install.ps1 | iex

# Configure
export DURABLE_WORKFLOW_SERVER_URL=http://localhost:8080
export DURABLE_WORKFLOW_AUTH_TOKEN=your-token
export DURABLE_WORKFLOW_NAMESPACE=default

# Use
dw server:health
dw workflow:list
dw workflow:start --type=my-workflow --input='["value"]'
dw workflow:start --type=my-workflow --input-file=input.json
```

プラットフォーム自動判定インストーラーとバイナリは [CLI のインストール](/docs/polyglot/cli#install)を参照してください。

タスクキューコマンドには、ワークフロー、アクティビティ、クエリの受付状態が含まれます。Worker 不在、スロット飽和、Server のリース・配信レート制限、クエリの溢れを区別できます。

## 運用 UI（Waterline） {#operator-ui-waterline}

Server 3.52.1 以降は、運用 UI の Waterline を Server 自身のポートから提供します。既定では無効です。次の設定一つで有効になります。

```dotenv
DW_WATERLINE_ENABLED=true
```

その後 `https://<server>/waterline/` を開き、`viewer`、`operator`、`admin` のいずれかのトークンでサインインします。`DW_WATERLINE_PATH` で別の絶対パスへ移せます。UI は英語のみで、他のホストから何も読み込まず、テレメトリも送信しません。サインイン、セッション、プロキシの概要は[監視](/docs/monitoring#built-in-waterline)にあります。

独立した `durableworkflow/waterline` サービスイメージは 3.52.1 で非推奨となり、セキュリティ修正は 2027-06-30 まで提供されます。[Server の組み込み Waterline への移行](/docs/waterline-migration/)に従って移行してください。

## デプロイ {#deployment}

本番トラフィックをデプロイする前に、[セルフホストのデプロイガイド](/docs/deployment)でサポート対象のトポロジーを選んでください。ガイドでは、ローカル開発、単一ノード本番環境、小規模クラスターデプロイ、Kubernetes 用 Helm チャート、サポート主導のトポロジーを区別しています。

セルフサービスの小規模クラスター契約は意図的に限定されています。ステートレスなロードバランサーの背後のネイティブ Server レプリカ 2～3 個、共有の外部 MySQL または PostgreSQL データベース、外部ペイロードオブジェクト用の共有ボリューム、独立してスケールする Worker です。各レプリカが API とメンテナンスを実行するため、Redis、キュー Worker、スケジューラーはありません。ネイティブのマイナー系列内では[ローリングアップグレード契約](/docs/rolling-upgrades)に従ってレプリカを一つずつ置き換え、`schema-upgrade` が必要なリリースでは全レプリカを停止します。SQLite のクラスタリング、アクティブ/アクティブのマルチリージョン、プロバイダー固有のフェイルオーバーは、個別に検証されるまでこの契約の対象外です。契約の全体は[小規模クラスター](/docs/deployment#small-clustered-deployments)の節にあり、Kubernetes は Helm チャートが扱います。[セルフホストガイド](/docs/deployment#activepassive-multi-region)のアクティブ/パッシブのマルチリージョン資料はサポート主導の評価ガイドであり、実証済みのセルフサービス契約ではありません。候補となる各リージョンは、文書化された単一リージョンまたは小規模クラスターの構成から始める必要があります。

セルフホストのサーバーデプロイでは、ソースツリーからのビルドではなく公開イメージから始めてください。

- Docker Hub: `%%artifact.serverDockerHubImage%%`
- GitHub Container Registry: `%%artifact.serverGhcrImage%%`
- 公開イメージを使う Compose: [`docker-compose.published.yml`](%%artifact.serverComposeSourceUrl%%)
- Helm チャート: `%%artifact.helmChartInstallIdentity%%`

本番デプロイでは、バージョンタグまたはイメージダイジェストを固定し、ロールに限定した認証情報を使い、トラフィックを受け付ける前にネイティブ Server に起動時のスキーマ確認をさせ、`/api/ready`、`/api/cluster/info`、Worker 登録で準備状態を確認します。`/api/health` だけを根拠に本番トラフィックを切り替えないでください。

## API リファレンス {#api-reference}

必須ヘッダー、ロール、Worker プロトコル、外部ペイロード保存、エラー理由を含む全エンドポイントの説明は [Server API リファレンス](/docs/polyglot/server-api-reference)を参照してください。

Server には三つの API 面があります。

### コントロールプレーン {#control-plane}

ワークフローの開始、詳細、シグナル、クエリ、Update、キャンセル、強制終了、および Namespace、キュー、スケジュール、検索属性、Worker を管理します。全要求に `X-Durable-Workflow-Control-Plane-Version: 2` が必要です。欠けると `missing_control_plane_version` で拒否します。

主なエンドポイント：

- `POST /api/workflows`：ワークフロー開始
- `GET /api/workflows/{id}`：詳細取得
- `POST /api/workflows/{id}/signal/{name}`：シグナル送信
- `POST /api/workflows/{id}/query/{name}`：クエリ実行
- `POST /api/workflows/{id}/update/{name}`：Update 実行
- `POST /api/workflows/{id}/cancel`：直ちにキャンセルとして終了
- `POST /api/workflows/{id}/terminate`：直ちに強制終了
- `GET /api/workflows/{id}/runs/{runId}/history`：履歴一覧
- `GET /api/workflows/{id}/runs/{runId}/history/export`：Replay バンドル出力
- `GET /api/namespaces`、`POST /api/namespaces`、`GET|PUT /api/namespaces/{namespace}`：Namespace 管理
- `GET /api/workers`、`GET|DELETE /api/workers/{id}`：Worker 群管理
- `GET /api/task-queues`、`GET /api/task-queues/{taskQueue}`：滞留、ポーラー、リース、受付状態
- `GET|POST /api/schedules`、`GET|PUT|DELETE /api/schedules/{id}`、`POST /api/schedules/{id}/{pause|resume|trigger|backfill}`：スケジュール管理
- `GET|POST|DELETE /api/search-attributes`：検索属性管理
- `GET|POST|PUT|DELETE /api/service-endpoints...`：管理者専用サービスカタログ、子サービス、操作バインディング、永続サービス呼び出しスナップショット
- `POST /api/system/repair/pass`、`POST /api/system/activity-timeouts/pass`、`POST /api/system/retention/pass`：運用処理

ワークフローのコントロール応答は、履歴一覧も含め、操作と応答契約のバージョンを識別する `control_plane` メタデータを含みます。履歴エクスポートだけはエンベロープで包まずにバンドルをそのまま返し、チェックサムと任意の署名が、クライアントが受け取る実体と一致するようにします。

検証失敗は HTTP 422 と `reason: validation_failed`、`errors`、`validation_errors` を返します。ワークフロー操作は `control_plane.reason` と `control_plane.validation_errors` にも反映します。現行の実行指定コマンドは URL の `run_id` を応答と `control_plane.run_id` に含め、インスタンス指定と実行指定を区別できます。

タスクキューの情報で、滞留増加、Worker の空き不足、Server の受付制限を区別します。`GET /api/task-queues` は各キューの概要、`GET /api/task-queues/{taskQueue}` は `pollers` と `current_leases` を含む詳細です。両方で `stats.approximate_backlog_count`、`stats.approximate_backlog_age_seconds`、種類別の `stats.workflow_tasks.*` と `stats.activity_tasks.*` が分かります。詳細の `admission` は Worker 容量不足とキュー・クエリ制限を区別します。全体の流入・配信レートは `operator_metrics.backlog.tasks_added_last_minute` と `operator_metrics.backlog.tasks_dispatched_last_minute`、同じキュー内の比較は `stats.tasks_added_last_minute` と `stats.tasks_dispatched_last_minute` を使います。

### Worker プロトコル {#worker-protocol}

Worker が登録、ポーリング、ハートビート、完了に使います。`X-Durable-Workflow-Protocol-Version: 1.0` が必要です。

主なエンドポイント：

- `POST /api/worker/register`：登録
- `POST /api/worker/workflow-tasks/poll`：ワークフロータスクのロングポーリング
- `POST /api/worker/workflow-tasks/{id}/complete`：ワークフロータスク完了
- `POST /api/worker/query-tasks/poll`：Server が送るクエリタスクのロングポーリング
- `POST /api/worker/query-tasks/{id}/complete`：クエリタスク完了
- `POST /api/worker/query-tasks/{id}/fail`：クエリタスク失敗・拒否
- `POST /api/worker/activity-tasks/poll`：アクティビティのロングポーリング
- `POST /api/worker/activity-tasks/{id}/complete`：アクティビティ完了

詳細は [Worker プロトコル](/docs/polyglot/worker-protocol)を参照してください。

### 検出（バージョン指定なし） {#discovery-unversioned}

`X-Durable-Workflow-Control-Plane-Version` が**不要**なのは、検出とヘルスのエンドポイントだけです。

- `GET /api/health`：データベースの稼働確認（認証不要）
- `GET /api/ready`：準備状態のゲート（認証不要）
- `GET /api/cluster/info`：Server 能力、プロトコルの版、唯一の Avro コーデック。クライアントは最初にこれで対応コントロールプレーンと Worker プロトコルを検出します。

## 問題の調査 {#troubleshooting}

### Worker がタスクを受け取らない {#workers-not-receiving-tasks}

**確認：**
1. Worker は登録済みですか？ `curl http://localhost:8080/api/workers -H "Authorization: Bearer $TOKEN" -H "X-Durable-Workflow-Control-Plane-Version: 2" -H "X-Namespace: default"`
2. 正しいタスクキューをポーリングしていますか？
3. 開始したワークフローのキューと一致しますか？
4. PHP 2.x のみ：キャッシュは Server 間で共有されていますか？

### ロングポーリングが直ちにタイムアウトする {#long-poll-connections-timing-out-immediately}

**確認：**
1. ロードバランサーのタイムアウトはロングポーリング（既定 60 秒）より長いですか？
2. PHP 2.x のみ：キャッシュはアトミックロックに対応していますか？ `php artisan workflow:v2:doctor --strict` で確認します。
3. PHP 2.x のみ：Server から Redis に到達できますか？

### データベース接続エラー {#database-connection-errors}

**確認：**
1. データベースのホストとポートは正しいですか？
2. 認証情報は有効ですか？
3. データベースは存在しますか？
4. ネイティブ：起動時に Server がスキーマ拒否をログに出していませんか？ [ネイティブ移行（テイクオーバー）](%%artifact.serverTakeoverRunbookUrl%%)を実行するまで、PHP のデータベースや不明なデータベースは拒否されます。PHP 2.x：マイグレーションは実行済みですか？ `php artisan migrate:status`

### 認証の失敗 {#auth-failures}

**確認：**
1. `DW_AUTH_DRIVER` はクライアントの認証方式に一致しますか？
2. Server とクライアントのトークン（PHP 2.x では HMAC 秘密）は一致しますか？
3. `Authorization: Bearer $TOKEN` または HMAC 署名ヘッダーがありますか？

## 関連情報 {#learn-more}

- [Worker プロトコル](/docs/polyglot/worker-protocol)：全 API 契約
- [Laravel アプリをサービスモードへ移行する](/docs/laravel-adoption/)：組み込みまたは v1 の Laravel アプリケーションを Server へ移行
- [Python SDK](/docs/polyglot/python)：Python Worker の実装
- [CLI](/docs/polyglot/cli)：コマンドライン
- [Server リポジトリ](https://github.com/durable-workflow/server)：ソース、Issue、リリース
