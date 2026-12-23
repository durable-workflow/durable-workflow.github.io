---
sidebar_position: 1
title: 組み込みから Server への移行
description: Laravel 組み込み v2 デプロイをスタンドアロンの Durable Workflow Server へ移行します。
---

# 組み込みから Server への移行 {#embedded-to-server-migration}

これは、Laravel 組み込みデプロイ（`durable-workflow/workflow`）を Server へ移行するための、Server 側の手順書です。組み込みライブラリは凍結されています。セキュリティ修正は提供されますが、新機能は追加されません。

まず [Laravel パッケージからの移行](/docs/laravel-adoption/)から始めてください。そのページでは、Workflow v1 と組み込み 2.0 という二つの出発点と、アプリケーション側の変更（PHP SDK と Laravel ブリッジのインストール、ワークフローとアクティビティのコードの移植、ドレイン・切り替え・ロールバックの計画）を扱います。このページは Server 側の詳細に使います。アプリケーションの隣への Server のデプロイ、Worker 登録の確認、新規開始のルーティング、対象となる組み込み 2.0 実行のインポートです。v1 アプリケーションも同じ方法で移行しますが、既存の v1 実行は v1 で完了させます。v1 実行はインポートできません。

この移行は採用経路であり、データベースをその場で移すものではありません。スタンドアロン Server は、新しいコントロールプレーンの開始、永続履歴、スケジュール、Worker 登録、HTTP によるタスク配信を所有します。アプリケーション Worker は引き続きワークフローとアクティビティのコードを所有します。

<div
  data-public-payload-codec-contract="avro-only"
  data-payload-codec="avro"
  data-authority-manifest="https://durable-workflow.github.io/sdk-neutrality-contract.json"
  data-legacy-v1-import-drain="internal">
  Durable Workflow の公開ペイロードコーデックは <code data-payload-codec-field="codec">avro</code> だけです。
  JSON は HTTP ドキュメントのトランスポートであり、永続ペイロードコーデックではありません。PHP 専用の v1 reader はインポート・既存実行完了の内部経路に残り、新しい v2 実行には選択できません。<a href="/docs/polyglot/avro-value-protocol/">Avro Value プロトコル</a>を参照してください。
</div>

これはセルフホスト向けの移行ガイドです。

## 現在の境界 {#current-boundary}

現在対応していること:

- Server のコントロールプレーン API または CLI から新しいワークフローを開始する。
- Go、PHP、Python、Rust、TypeScript、カスタム HTTP Worker を Server へ登録する。
- Worker プロトコルでワークフロータスクとアクティビティタスクをポーリングして完了する。
- 組み込み v2 の実行を、未終了のものも含めて Server へインポートする。Server は続行できない実行を拒否し、理由を示す。
- 監査、デバッグ、アーカイブの引き継ぎのため、組み込み v2 または Server v2 から閉じた実行の履歴バンドルをエクスポートする。
- Server 状態を読む Server API、CLI、SDK サーフェスで Server 管理ワークフローを観測するか、[Server に組み込まれた Waterline UI](/docs/monitoring#built-in-waterline)（3.52.1 以降）を有効にする。元の Laravel アプリ内の Waterline パッケージは、その組み込みランタイムの状態だけを引き続き読む。

現在、自動操作として対応しないこと:

- v1 実行を Server へ移す。
- PHP 以外の Worker で v1 履歴をリプレイする。

v1 実行が開始した場所で完了するよう切り替えを計画してください。組み込み v2 実行は、その場で完了を待つか、後述のインポート手順で移せます。

## デプロイモードの契約 {#deployment-mode-contract}

固定された組み込みとサービスの比較は[デプロイモード](/docs/polyglot/deployment-modes)を参照してください。この移行ガイドは、その共通契約に切り替え固有の4規則を追加します。

- 既存の組み込み実行は、開始した場所で実行を続ける。
- 新しい Server 管理実行は、最初の切り替えから安定した型キー、名前空間名、タスクキュー、Avro ペイロード契約を使う。
- シグナル、クエリ、更新、修復、キャンセル、終了、アーカイブは、対象実行を所有するランタイムへ引き続きルーティングする。
- 各 Waterline デプロイは、観測対象のランタイムと名前空間を向き続ける。組み込みと Server 管理の実行を統合しない。

## 切り替えの不変条件 {#cutover-invariants}

移行中は次の規則を維持します。

- Server を明示的なリモート依存先として設定する。Laravel アプリのローカル設定から推測せず、ベース URL、名前空間、タスクキュー、認証情報を直接設定する。
- 両ランタイムでワークフロー ID、対象実行の規則、ワークフロー・アクティビティ型キー、ペイロードコーデックタグ（`avro`）、互換性マーカーを安定させる。
- シグナル、クエリ、更新、修復、キャンセル、終了、アーカイブを対象実行の所有ランタイムへ送る。
- 実行をエクスポートする前に組み込みのキュー Worker を停止する。再び起動する前に、インポートした未終了の実行をすべて Laravel アプリケーション側で閉じる。
- 言語中立性を移行契約の一部として扱う。Server 管理ワークフローは PHP 専用クラス名や形式ではなく、安定した別名と固定の Avro Value スキーマを使う。

## フェーズ A: 組み込み v2 の準備 {#phase-a-prepare-embedded-v2}

Server をデプロイする前に、組み込みアプリで言語に依存しない契約を使います。切り替え中に変更するコード量を減らせます。

1. 安定したワークフロー型キーとアクティビティ型キーを定義します。

   ```php
   // config/workflows.php
   'v2' => [
       'types' => [
           'workflows' => [
               'orders.process' => App\Workflows\ProcessOrderWorkflow::class,
           ],
           'activities' => [
               'orders.reserve-inventory' => App\Activities\ReserveInventory::class,
               'orders.capture-payment' => App\Activities\CapturePayment::class,
           ],
       ],
   ],
   ```

2. すべての外部境界でそのキーを使います。

   Server クライアントは `workflow_type: "orders.process"` を送信し、Worker は同じ文字列で `supported_workflow_types` / `supported_activity_types` を登録します。PHP FQCN を永続的な公開契約として公開しないでください。

3. v2 Avro ペイロード契約を使います。

   ```php
   // config/workflows.php
   'serializer' => 'avro',
   ```

   新しい組み込みと Server 管理の v2 ワークフローには Avro が必須です。古い PHP reader は、旧 v1 実行の完了を待つ間、v1 インポート・完了経路の内部だけに保持できます。

4. 名前空間とタスクキューの名前を選びます。

   組み込みから Server への切り替えを通じて維持できる名前を選んでください。

   ```bash
   export DURABLE_WORKFLOW_NAMESPACE=production
   export DURABLE_WORKFLOW_TASK_QUEUE=orders
   ```

5. 互換性マーカーが必要か判断します。

   単一の Worker 群では互換性を未設定にできます。標準の v2 ロールアウト機構（カナリア、ドレイン、ロールバック、リプレイデバッグ）はすべて1つの安定した v2 契約内で動作します。「混在 Worker 群の v2」という採用経路はありません。組み込みから Server への切り替え中にビルド差異の期間が生じる場合は、切り替え前に `DW_V2_CURRENT_COMPATIBILITY` と `DW_V2_SUPPORTED_COMPATIBILITIES` を設定し、その期間に新ビルドが非互換ビルドの実行をクレームしないようにします。

## フェーズ B: 組み込みと並行して Server をデプロイする {#phase-b-deploy-the-server-beside-embedded}

アプリが既存の組み込み実行を処理する間、Laravel アプリの隣でスタンドアロン Server を動かします。[セルフホスト Server ガイド](/docs/polyglot/server/#published-image--compose)の説明に従い、公開イメージからデプロイしてください。ローカル開発では `DW_AUTH_TOKEN` を一つ設定するだけで十分です。共有環境ではロール別認証情報を使います。

```bash
DW_AUTH_DRIVER=token
DW_AUTH_TOKEN=shared-secret
DW_WORKER_TOKEN=worker-secret
DW_OPERATOR_TOKEN=operator-secret
DW_ADMIN_TOKEN=admin-secret
```

Server には `DW_AUTH_TOKEN` が必須です。このトークンは管理者トークンと同様に扱ってください。

ディスカバリーを検証し、名前空間を作成します。

```bash
export SERVER=http://localhost:8080
export ADMIN_TOKEN=admin-secret
export OPERATOR_TOKEN=operator-secret

curl "$SERVER/api/health"

curl "$SERVER/api/cluster/info" \
  -H "Authorization: Bearer $OPERATOR_TOKEN"

curl -X POST "$SERVER/api/namespaces" \
  -H "Authorization: Bearer $ADMIN_TOKEN" \
  -H "X-Durable-Workflow-Control-Plane-Version: 2" \
  -H "Content-Type: application/json" \
  -d '{"name":"production","description":"Production workflows","retention_days":30}'
```

Server は `X-Durable-Workflow-Control-Plane-Version: 2` のないコントロールプレーン要求を拒否します。Worker は別のヘッダー `X-Durable-Workflow-Protocol-Version: 1.0` を使います。

## フェーズ C: Worker を接続する {#phase-c-connect-workers}

Worker はポーリング前に登録する必要があります。登録はランタイム、タスクキュー、実行可能な型キーを広告します。Laravel アプリケーションでは、PHP SDK の Laravel ブリッジにある `php artisan durable-workflow:work` が登録とポーリングを代わりに行います。[Worker を実行する](/docs/laravel-adoption/#run-workers)を参照してください。以下のリクエストは、同じ登録をプロトコルのレベルで示したものです。

```bash
export WORKER_TOKEN=worker-secret

curl -X POST "$SERVER/api/worker/register" \
  -H "Authorization: Bearer $WORKER_TOKEN" \
  -H "X-Namespace: production" \
  -H "X-Durable-Workflow-Protocol-Version: 1.0" \
  -H "Content-Type: application/json" \
  -d '{
    "worker_id": "orders-php-1",
    "task_queue": "orders",
    "runtime": "php",
    "sdk_version": "<installed-sdk-version>",
    "supported_workflow_types": ["orders.process"],
    "supported_activity_types": [
      "orders.reserve-inventory",
      "orders.capture-payment"
    ],
    "max_concurrent_workflow_tasks": 10,
    "max_concurrent_activity_tasks": 50
  }'
```

次に、同じ名前空間とタスクキューで Worker を動かします。Go、Python、Rust、TypeScript の Worker は、それぞれの SDK を通じて同じように登録とポーリングを行います。カスタム Worker は [Worker プロトコル](/docs/polyglot/worker-protocol)を直接使えます。

切り替え前に可視性を確認します。

```bash
curl "$SERVER/api/workers" \
  -H "Authorization: Bearer $OPERATOR_TOKEN" \
  -H "X-Namespace: production" \
  -H "X-Durable-Workflow-Control-Plane-Version: 2"

curl "$SERVER/api/task-queues/orders" \
  -H "Authorization: Bearer $OPERATOR_TOKEN" \
  -H "X-Namespace: production" \
  -H "X-Durable-Workflow-Control-Plane-Version: 2"
```

## フェーズ D: 新しい開始を Server へ向ける {#phase-d-route-new-starts-to-the-server}

ワークフローファミリーを1つずつ切り替えます。古い実行が完了するまで、組み込みアプリとキュー Worker を動かし続けます。

最初に検証用のシャドーワークフローを開始します。

```bash
curl -X POST "$SERVER/api/workflows" \
  -H "Authorization: Bearer $OPERATOR_TOKEN" \
  -H "X-Namespace: production" \
  -H "X-Durable-Workflow-Control-Plane-Version: 2" \
  -H "Content-Type: application/json" \
  -d '{
    "workflow_id": "orders-shadow-1001",
    "workflow_type": "orders.process",
    "task_queue": "orders",
    "input": [{"order_id":"1001","mode":"shadow"}]
  }'
```

実行を監視します。

```bash
curl "$SERVER/api/workflows/orders-shadow-1001" \
  -H "Authorization: Bearer $OPERATOR_TOKEN" \
  -H "X-Namespace: production" \
  -H "X-Durable-Workflow-Control-Plane-Version: 2"
```

シャドー経路が動作したら、本番の呼び出し元を `WorkflowStub::start()` から PHP SDK クライアント（Laravel では `LaravelWorkflowClientInterface`）、CLI、または HTTP API へ移します。シグナル、クエリ、更新、キャンセル、終了は、開始したランタイムへ向けたままにします。組み込みで開始したワークフローには組み込みコマンド、Server で開始したワークフローには Server コントロールプレーンコマンドを送るべきです。

## フェーズ E: 適格な組み込み v2 実行をインポートする {#phase-e-import-eligible-embedded-v2-runs}

まもなく終わる実行は、そのままの場所で終わらせるのが最も簡単です。それ以外の実行は、Server が途中から引き継げます。シグナル、タイマー、アクティビティを待っている実行は、同じワークフロー ID と同じ履歴のまま Server 上で続きます。これには Server 3.75.0 以降が必要です。

インポートは、すべて成功するか、何も行われないかのどちらかです。Server はまず、その実行を続行できるかを確認します。続行できない場合はインポートを拒否し、理由を示し、何も保存しません。

### 1. Server 側の Worker を用意する {#1-have-a-worker-ready-on-the-server}

ワークフローとそのアクティビティは、移植を済ませ、組み込みアプリと同じ型キーで登録しておく必要があります（フェーズ A と C）。新しいコードは、古いコードと同じ手順を同じ順序で実行しなければなりません。

ワークフローに型キーを付ける前に開始した実行は、代わりにクラス名を持っています。移植したワークフローをその名前で登録します。

```php
#[Workflow('App\\Workflows\\ProcessOrderWorkflow')]
```

### 2. 組み込みのキュー Worker を停止し、実行をエクスポートする {#2-stop-the-embedded-queue-workers-and-export-the-run}

ワークフローとアクティビティを実行するキュー Worker を停止し、処理中の作業を終わらせます。その後、Laravel アプリケーションで各実行をエクスポートします。

```bash
php artisan workflow:v2:history-export order-201 \
  --output=storage/workflow-history/order-201.json
```

```text
Exported workflow history for run [01mafzetvgjrkzhp9teac9mgnq] to [storage/workflow-history/order-201.json].
```

データを伏せずにエクスポートしてください。Server は実際の入力と結果を必要とするため、伏せ字にしたバンドルを拒否します。

手順 5 が終わるまで、この実行にシグナル、更新、キャンセルを送らないでください。エクスポートしたファイルには含まれず、失われます。

### 3. インポートを試す {#3-try-the-import}

`dry_run=true` を付けると、Server はすべてを確認し、何も保存しません。`import_id` は、この移行のために自由に決める名前です。インポートした実行はこの名前を保持します。

```bash
curl -X POST "$SERVER/api/workflows/import/embedded-v2?dry_run=true&import_id=orders-cutover" \
  -H "Authorization: Bearer $ADMIN_TOKEN" \
  -H "X-Namespace: production" \
  -H "X-Durable-Workflow-Control-Plane-Version: 2" \
  -H "Content-Type: application/json" \
  --data-binary @storage/workflow-history/order-201.json
```

応答は、`"eligible": true` を含む `200` か、理由を含む `422` です。

```json
"eligibility": {
  "eligible": false,
  "errors": [
    {
      "rule": "open_run.condition_wait",
      "message": "The open run waits, or has waited, on a condition, and this Server can't continue such a run. Let the run finish in the source application, then import it."
    }
  ],
  "warnings": []
}
```

### 4. 実行をインポートする {#4-import-the-run}

同じリクエストを `dry_run=true` なしで送ります。

```bash
curl -X POST "$SERVER/api/workflows/import/embedded-v2?import_id=orders-cutover" \
  -H "Authorization: Bearer $ADMIN_TOKEN" \
  -H "X-Namespace: production" \
  -H "X-Durable-Workflow-Control-Plane-Version: 2" \
  -H "Content-Type: application/json" \
  --data-binary @storage/workflow-history/order-201.json
```

応答は `201` です。同じファイルをもう一度送ると、応答は `already_imported` を含む `200` になり、何も変わりません。

### 5. Laravel アプリケーション側の実行を閉じる {#5-close-the-run-in-the-laravel-application}

インポートしても、組み込み側のコピーは変わりません。この手順を行わないと、両方の側が実行を続け、アクティビティを二重に呼び出します。キュー Worker を再び起動する前に、インポートした実行のうち未終了だったものをすべて終了（terminate）させます。

```php
use Workflow\V2\WorkflowStub;

WorkflowStub::load('order-201')->terminate('Imported into the Server');
```

以後、この実行へのシグナル、クエリ、更新、キャンセルは Server へ送ります。

### 6. 実行が続いていることを確認する {#6-check-that-the-run-goes-on}

```bash
curl "$SERVER/api/workflows/order-201" \
  -H "Authorization: Bearer $OPERATOR_TOKEN" \
  -H "X-Namespace: production" \
  -H "X-Durable-Workflow-Control-Plane-Version: 2"
```

`status` は実行の現在の状態を示します。インポートした実行では、`engine_source` は `embedded_v2_import`、`import_id` は自分で決めた名前です。タイマーは元の時刻を保ちます。移行中にその時刻を過ぎた場合、ワークフローはすぐに続きます。

### Server が引き継がない実行 {#runs-that-the-server-doesnt-take-over}

次の実行は、Laravel アプリケーションで終わらせてください。実行が終われば、これらの制限はなくなり、履歴を残すためにインポートできます。

| 未終了の実行 | 応答の `rule` |
| --- | --- |
| 条件を待っている、または待ったことがある（クロージャを渡した `await`） | `open_run.condition_wait` |
| 子ワークフローを開始した、または自身が子ワークフローである | `open_run.child_workflow`, `open_run.child_of_parent` |
| 期限付きでシグナルを待っている、または待ったがシグナルが届かなかった | `open_run.signal_timeout` |
| `select()` で、複数のうち最初の結果を待つ | `open_run.selection` |
| アクティビティとタイマー以外を含む並列グループ、またはグループの中のグループがある | `open_run.group_member`, `open_run.nested_group` |
| ワークフロー全体に期限がある | `open_run.workflow_timeout` |
| キャンセル後の後始末をすでに行っている | `open_run.cancellation_delivered` |
| キャンセルされたタイマーがある | `open_run.timer_cancelled` |
| メッセージストリームを使う | `open_run.message_stream` |
| 受け付けた更新を、ワークフローがまだ適用していない | `open_run.update_not_applied` |
| 失敗したワークフロータスクまたはアクティビティタスクがある | `open_run.task_failed` |
| Worker の互換性マーカーに固定されている | `open_run.compatibility` |

次の場合は、自分で解決できます。

| 応答の `rule` | 対処 |
| --- | --- |
| `tasks.leased_task_present` | エクスポート時に、キュー Worker がまだタスクを処理していました。Worker を停止し、タスクが終わるのを待って、もう一度エクスポートします。 |
| `bundle.redacted_payloads` | データを伏せずに、もう一度エクスポートします。 |
| `bundle.integrity_failed` | エクスポート後にファイルが変更されました。もう一度エクスポートします。 |
| `workflow.non_terminal_not_current` | このワークフローには、より新しい実行があります。そちらをエクスポートします。 |
| `workflow.source_runtime_unsupported` | ファイルが Server または Workflow v1 のものです。インポートできるのは、組み込み 2.0 パッケージの実行だけです。 |

## フェーズ F: 多言語 Worker を追加する {#phase-f-add-polyglot-workers}

ワークフローファミリーが Server 経由で動くようになったら、同じ名前空間、タスクキュー、型キーを登録して Go、Python、Rust、TypeScript、カスタム Worker を追加します。公開 v2 ペイロードはすべて `avro` を使います。アクティビティの入出力は配列、オブジェクト、文字列、数値、真偽値、null といった言語に依存しないものに保ちます。

[Go](/docs/polyglot/go)、[Python](/docs/polyglot/python)、[Rust](/docs/polyglot/rust)、[TypeScript](/docs/polyglot/typescript) の各ガイドを使います。直接 HTTP を実装する場合は [Worker プロトコルリファレンス](/docs/polyglot/worker-protocol)を使ってください。

## 切り替えチェックリスト {#cutover-checklist}

- [ ] v1 実行は完了済み、または意図的に v1 エンジンに残している。
- [ ] 組み込み v2 は外部境界で PHP FQCN ではなく安定した型キーを使う。
- [ ] 新しい v2 ワークフローはすべて唯一の公開コーデック `avro` を使う。
- [ ] デプロイネットワークから Server の `/api/health` と `/api/cluster/info` が成功する。
- [ ] 対象の名前空間が Server に存在する。
- [ ] Worker は期待したタスクキューと対応型キーで登録する。
- [ ] シャドーワークフローが開始され、Worker にクレームされ、期待状態に達する。
- [ ] 運用担当者がワークフロー一覧、タスクキューの検査、Worker 登録の表示を行える。
- [ ] 古い組み込みの開始元は一時停止または移行され、同じビジネスキーが両ランタイムで開始されない。
- [ ] インポートする実行は、組み込みのキュー Worker を停止した状態でエクスポートされ、Server が `dry_run=true` で受け入れる。
- [ ] インポートした未終了の実行は、すべて Laravel アプリケーション側で終了（terminate）されている。
- [ ] インポートした実行は `engine_source: embedded_v2_import` と自分の `import_id` を示す。
- [ ] 保持だけが必要な閉じた旧実行は永続ストレージへエクスポート済み。

## トラブルシューティング {#troubleshooting}

| 症状 | 想定原因 | 対処 |
| --- | --- | --- |
| `missing_control_plane_version` | クライアントが v2 ヘッダーなしでコントロールプレーンルートを呼んだ | `X-Durable-Workflow-Control-Plane-Version: 2` を送る |
| `missing_protocol_version` | Worker が Worker プロトコルヘッダーなしで Worker ルートを呼んだ | `X-Durable-Workflow-Protocol-Version: 1.0` を送る |
| `namespace_not_found` | Server に名前空間が未作成 | `POST /api/namespaces` で作る |
| Worker のポーリングがタスクなしを返す | タスクキュー、型キー、名前空間、互換性マーカーの不一致 | ワークフロー開始ペイロード、Worker 登録、タスクキューの可視性を比較する |
| PHP 以外の Worker が v1 ペイロードをデコードできない | 実行に PHP ネイティブ v1 履歴が含まれる | 内部の PHP v1 インポート・完了経路に残し、v2 Worker へルーティングしない |
| 古いワークフローが Server のシグナル・クエリ・更新に反応しない | 組み込みモードで開始した実行 | 完了するまで組み込みアプリ経由でコマンドを送る |
| インポートの応答が `422` になる | Server がこの実行を続行できない、またはエクスポートが使えない | [フェーズ E](#phase-e-import-eligible-embedded-v2-runs) で `rule` を調べる |
| インポートした実行は表示されるが、何も起こらない | その実行の型を、そのタスクキューに登録した Worker がない | 実行の `workflow_type` と `task_queue` を `GET /api/workers` と比べる |
| インポート後にアクティビティが2回実行された | 組み込みのキュー Worker を再び起動したとき、組み込み側のコピーがまだ未終了だった | インポートした実行を Laravel アプリケーション側で終了（terminate）させる。[フェーズ E](#phase-e-import-eligible-embedded-v2-runs) を参照 |

## 関連ガイド {#related-guides}

- [Laravel パッケージからの移行](/docs/laravel-adoption/)
- [Server セットアップ](/docs/polyglot/server)
- [PHP SDK](/docs/polyglot/php)
- [SDK の環境変数](/docs/polyglot/sdk-environment)
- [Worker プロトコル](/docs/polyglot/worker-protocol)
