---
sidebar_position: 13
title: セルフホストのデプロイ
description: サポートする Durable Workflow のセルフホスト経路と、出発点となる成果物を選びます。
---

# セルフホストのデプロイ {#self-hosting-deployments}

Durable Workflow は複数のセルフホスト構成に対応します。運用環境に合う最小の経路を選び、イメージ、DB、キャッシュ、認証、準備状態、アップグレードの契約を明示してください。

このガイドはスタンドアロン Server の配布形態を扱います。組み込み Laravel ライブラリで動作するアプリケーションを Server へ移すには、[Laravel アプリをサービスモードへ移行する](/docs/laravel-adoption/)に従ってください。

Server 3.52.1 以降には運用 UI の Waterline が含まれます。既定では無効です。Server に `DW_WATERLINE_ENABLED=true` を設定すると `/waterline` で提供されます。[Server に組み込まれた Waterline](/docs/monitoring/#built-in-waterline) を参照してください。独立した `durableworkflow/waterline` サービスイメージは非推奨で、セキュリティ修正は 2027-06-30 まで提供されます。[移行ガイド](/docs/waterline-migration/)に従って移行してください。

現在の Server はネイティブ 3.x Server（`%%artifact.serverDockerHubImage%%`）です。ノードごとに単一プロセスとして動作し、起動時にデータベーススキーマを自ら作成・確認し、タイマーとスケジュールの発火やメンテナンス処理も自ら実行します。そのため、ブートストラップジョブ、キュー Worker、スケジューラー、Redis はありません。PHP Server 2.x は 2.11.8 で凍結され、今後リリースはありません。

:::note 既存の PHP Server 2.x インストール

PHP Server 2.11.8 はサポート終了で、11月の Laravel アドバイザリに対して未修正です。このガイドはネイティブ Server のみを扱い、PHP 2.x スタックのインストールや運用はもう説明しません。バージョン固定の PHP 環境を移行するまでは、[条件付きの露出と ingress・署名リンク対策](./polyglot/server.md#retired-php-server-security)に従ってください。

既存の PHP 2.x インストールは、[ネイティブ引き継ぎ Runbook](%%artifact.serverTakeoverRunbookUrl%%) に従って `upgrade-takeover` でネイティブ Server へ移行できます。引き継ぎは、SQLite、MySQL 8.0、PostgreSQL 17 上で PHP 2.11.8 が書き込んだデータベースについて、公開 3.0.4 イメージ（arm64）で検証済みです。MariaDB、amd64、ほかの PHP リリース（スキーマ構成 2.8.0～2.11.8）のデータベースは、ソースビルドによる CI でのみカバーされています。引き継ぎは一方向で、事前のバックアップと PHP の停止が必要です。引き継げないデータベースや状態は拒否され、Runbook の[拒否一覧](%%artifact.serverTakeoverRunbookUrl%%#refusals)に各ケースがあります。まずバックアップから復元したコピーでリハーサルしてください。引き継ぎ後に PHP へ戻すことはできず、引き継ぎは 3.1.x 系で非推奨になる予定です。Kubernetes では、まだ PHP を実行している Helm リリースはチャート 5.x でネイティブ Server に移行してからチャート 6 へ更新します。[Kubernetes 用 Helm チャート](#helm-chart-for-kubernetes)を参照してください。

:::

## デプロイのサポートマトリクス {#deployment-support-matrix}

| 経路 | 出発点 | 対応する用途 | この経路が約束しないもの | 商用サポートの開始点 |
| --- | --- | --- | --- | --- |
| ローカル開発・社内非本番 | `%%artifact.serverImageEnv%%` を使う [`docker-compose.published.yml`](%%artifact.serverComposeSourceUrl%%) | 開発マシン一台、LAN デモ、共有ステージング、SDK・Worker 統合テスト | インターネット公開本番、永続バックアップ保証、厳密な秘密ローテーション、マルチノードフェイルオーバー | 開発スタックを本番手順書にする支援が必要 |
| 単一ノード本番 | 同じ [`docker-compose.published.yml`](%%artifact.serverComposeSourceUrl%%) に本番 env、MySQL・Server ストレージのボリューム、強固な共有トークンとロール別トークン、バックアップ、リバースプロキシ TLS、固定タグ・ダイジェストを設定 | 永続状態と単純な運用モデルを持つ VM、VPS、社内 Docker ホスト一台 | ホスト HA、自動 DB フェイルオーバー、マルチリージョン復旧、無停止の大規模トポロジー変更 | 本番でバックアップ、復元、認証、TLS、更新、復帰手順のレビューが必要 |
| 小規模クラスターデプロイ | [小規模クラスター契約](https://github.com/durable-workflow/server/blob/main/docs/small-cluster-validation.md)のとおり、ステートレスなロードバランサーの背後に `%%artifact.serverDockerHubImage%%` のネイティブレプリカを 2～3 個置き、共有の外部 MySQL または PostgreSQL データベース、Server の外部ペイロードオブジェクト用の共有ボリューム、独立してスケールする Worker を使う構成 | 1 ノードでは足りなくなったときの API と Worker の水平容量。[ローリングアップグレード契約](/docs/rolling-upgrades)に従い、ネイティブのマイナー系列内でレプリカを一つずつ置き換えること | SQLite のクラスタリング、複数ライターのアクティブ/アクティブ DB、スキーマのローリングアップグレード、セルフホストでの無人リージョンフェイルオーバー、「ファイブナイン」や「ダウンタイムゼロ」のような包括的 SLA、[リリース証拠ゲート](#release-evidence-status)通過前のセルフサービスでの単一リージョン HA フェイルオーバー | 複数ホストにわたるサイジング、障害ドメイン、ロールアウト、復旧の計画が必要な場合や、ゲート対象の単一リージョン HA 動作を主張したい場合。 |
| Kubernetes Helm チャート | `oci://ghcr.io/durable-workflow/charts/durable-workflow` の [Server 所有チャート](https://github.com/durable-workflow/server/tree/main/k8s/helm/durable-workflow)と外部 MySQL・PostgreSQL、ingress、秘密管理 | ネイティブ Server の再現可能な本番導入・更新。一つの Server Deployment と service、probe、policy をレンダリング。チャート 6.0.0 で `runtime=php` は削除されたため、PHP 2.x 導入はまずチャート 5.x でネイティブへ移行 | 永続化の同梱、プロバイダー管理インフラ、アクティブ/アクティブのマルチリージョン、独自 operator、[証拠ゲート](#release-evidence-status)通過前のセルフサービス HA | プロバイダー固有設計、容量、復旧、公開 values 契約外の変更が必要 |
| アクティブ/パッシブのマルチリージョン評価 | リージョンごとの検証済み単一ノード・小規模クラスター、アクティブから待機側への非同期 DB 複製、レビュー済み切替・復帰手順 | サポート主導の地域災害復旧設計評価と環境固有リハーサル | 実証済みセルフサービス契約、アクティブ/アクティブ、自動・無人リージョン切替、同期複製（RPO=0）、リージョン間アクティブ可視性・連合検索、エンジン強制の地域固定キュー | 本番で複製、切替、復帰、RPO、RTO に依存する前 |
| サポート主導のトポロジー | 環境に合わせてレビューした設計 | セルフホストのアクティブ/パッシブまたはアクティブ/アクティブのマルチリージョン、無人リージョンフェイルオーバー、ライター間の RPO=0 レプリケーション、独自のセキュリティとネットワーク、非公開 SLO、独自オーバーレイ、移行計画 | コピー＆ペーストによるセルフサービス運用 | トポロジー自体が製品リスクの一部であるため。 |

公開ディストリビューションは、ローカル開発、単一ノード本番環境、小規模クラスターに意図的に最適化しています。Helm チャートは、既に Kubernetes を運用しているチーム向けの Kubernetes 経路です。アクティブ/パッシブのマルチリージョンに関する資料はサポート主導の評価ガイドであり（[アクティブ/パッシブのマルチリージョン](#activepassive-multi-region)を参照）、実証済みのセルフサービス契約ではありません。単一リージョン HA フェイルオーバー（マネージド DB のフェイルオーバー、API ノードまたは Worker の喪失、リージョン内の全 API ノードの再起動）は、正確なリリースの証拠ゲートが閉じている間はサポート主導のままです（[単一リージョンの高可用性とフェイルオーバー](#single-region-high-availability-and-failover)を参照）。セルフホストのサーバーでは、アクティブ/アクティブのマルチリージョン、自動リージョンフェイルオーバー、プロバイダー固有のマネージド Kubernetes 検証は、データベース、ストレージ、ネットワーク、セキュリティ、実行プロセス、アップグレードの選択に依存するため、サポート主導のままです。公開 Helm チャートは、同じ運用者管理の境界内でのセルフサービスのパッケージング経路です。商用サポートモデルは[サポート境界](/docs/support)を参照してください。

## 本番復旧の成果物 {#production-recovery-deliverables}

「本番対応」とは、コンテナを起動するだけでなく、その構成の復旧パケットを公開することです。最新証拠をデプロイコマンドと同じ手順書に保ちます。

| 経路 | 最低限の公開復旧パケット |
| --- | --- |
| 単一ノード本番 | バックアップ周期、固定イメージ・ダイジェスト、env・設定スナップショットの場所、許容する最大復元遅れ、最新の復元成功リハーサル日時と検証証拠。 |
| 小規模クラスターデプロイ | 単一ノードのパケットに加え、API ノード、Worker ノード、共有ペイロードボリューム、共有データベースを失った場合の想定影響、復元後の Worker 再登録手順、現行リリースで文書化したローリングまたは全停止アップグレードの方針。 |
| Helm チャート | クラスターパケットに加え、チャート版、values リビジョン、イメージダイジェスト、ingress・秘密の担当、最新更新・復帰リハーサル。 |
| 単一リージョン HA の評価（証拠ゲートが閉じている間はサポート主導） | クラスターまたは Helm のパケットに加え、マネージド DB のフェイルオーバー、API ノードの喪失、Worker の喪失、全 API ノードの再起動のリハーサル証拠。いずれも[単一リージョン HA 契約](#single-region-high-availability-and-failover)で公開した復旧目標内に、確定済み書き込みを失わずに完了していること。 |
| アクティブ/パッシブのマルチリージョン評価（サポート主導） | リージョン別パケットに加え、複製・フェンシング設計、測定遅延、運用者所有 RPO/RTO、昇格・復帰手順、環境固有リハーサル。 |

要求時に出せない場合、文書化とリハーサルまでステージングと扱います。[運用者の運用範囲](/docs/operator-operating-envelope)が、復元順序、検証、リハーサル頻度を定めます。

## セキュリティ、データ、監査の方針 {#security-data-and-audit-posture}

多くのセキュリティ管理は運用環境から継承します。イメージタグ、移行計画、復旧証拠と同じパケットに次を公開します。

| 領域 | 正確なリリースの説明 |
| --- | --- |
| データ処理 | 引数、結果、履歴、メモ、検索属性、ラベル、コマンド文脈、監査行、例外文、運用注記は顧客データを含み得る。[ワークフロー ID](./defining-workflows/workflow-id.md#ids-are-visible-metadata)、属性、ラベルは見えるメタデータで、秘密保管先ではない。ID は平文でコーデック対象外。 |
| 暗号化 | 本番 HTTP は全て TLS。マイグレーションを含む Server の全ロールで [データベース TLS](./polyglot/server-config-reference.md#database-tls) も設定する。保存時暗号化は DB、オブジェクトストレージ、ファイルシステム、キュー、キャッシュ、秘密管理が担う。パッケージ・Server は各ペイロードフィールドを自動暗号化しない。 |
| コンプライアンス | OSS とセルフホストは管理機能・監査証拠を提供し、単独で認証にはならない。SOC 2、HIPAA、PCI、ISO、FedRAMP 等は自社プログラムの責任。 |
| 監査ログ | コマンド、スケジュール監査、エクスポートメタデータ、サービス呼出記録は永続証拠。追加構築なしに完全な SIEM、DLP、不変外部台帳、法的保全システムにはならない。 |
| サポート | 限定ロール認証、TLS、バックアップ、復元訓練、狭いセルフサービス構成は文書化済み。高度な ID、mTLS、プライベートネットワーク、独自ポリシー、プロバイダー準拠、独自構成レビューは明示がなければサポート主導。 |

ネットワークの方針も明示します。

- **Webhook 入口:** 公開 endpoint、認証、再送・冪等性、タイムアウト、ペイロード上限、信頼プロキシヘッダー設定、秘密更新計画を文書化。
- **Worker とバックエンド:** TLS 検証、Worker 限定認証、名前空間ヘッダーを使用。信頼できない網を越えるならプライベート接続・mTLS を使い、更新で Worker トークンに運用権限を与えない。
- **運用画面:** Waterline、Server 運用 API、CLI 自動化 endpoint、独自管理画面を、認証セッションまたは限定サービス認証の背後に置き、ブラウザー CSRF 保護とプロキシ・TLS 境界を文書化。

## 公開イメージ {#published-images}

セルフホストには公開イメージを使います。

- Docker Hub: `%%artifact.serverDockerHubImage%%`
- GitHub Container Registry: `%%artifact.serverGhcrImage%%`
- ダイジェスト固定: `durableworkflow/server@sha256:...` または `ghcr.io/durable-workflow/server@sha256:...`

可変タグはローカル実験だけに使います。本番 env は特定版・ダイジェストへ固定し、更新と復帰を監査可能にします。ネイティブリリースはメジャーバージョン 3 です。ローリングタグ `3` と `latest` は新しいネイティブリリースごとに移動し、`2` は最後の PHP 2.x リリースに留まります。

## ローカル開発と社内非本番 {#local-development-and-internal-non-production}

ソース不要のスタック（ネイティブ Server と MySQL）には公開イメージ Compose を使います。選択したリリースからファイルを取得し、`DW_SERVER_IMAGE` でイメージを固定します。

```bash
curl -fsSLO %%artifact.serverComposeUrl%%

export %%artifact.serverImageEnv%%
export DW_AUTH_TOKEN=dev-token

docker compose -f docker-compose.published.yml up -d --wait
```

`DW_AUTH_TOKEN` が設定されるまで Compose は起動を拒否します。このファイルは API を `127.0.0.1:8080` にのみ公開し、MySQL は公開しません。リモートアクセスには、`SERVER_BIND_ADDRESS` を保護されたプライベートインターフェースに設定します。

API、準備状態、クラスター検出、Worker 登録を検証します。

```bash
curl http://localhost:8080/api/health
curl http://localhost:8080/api/ready
curl -H "Authorization: Bearer $DW_AUTH_TOKEN" \
  http://localhost:8080/api/cluster/info

curl -X POST http://localhost:8080/api/worker/register \
  -H "Authorization: Bearer $DW_AUTH_TOKEN" \
  -H "Content-Type: application/json" \
  -H "X-Namespace: default" \
  -H "X-Durable-Workflow-Protocol-Version: 1.0" \
  -d '{"worker_id":"compose-worker","task_queue":"compose","runtime":"python"}'
```

開発・社内ステージング向けです。一つの共有トークン、既定パスワード、ローカルボリュームを使い、TLS もないため、本番のセキュリティ境界にはなりません。

## 単一ノード本番 {#single-node-production}

同じ Compose に、ソース管理外の本番設定を使います。

```env
%%artifact.serverImageEnv%%
SERVER_PORT=8080
# Loopback by default. Use a protected private interface for the reverse proxy.
SERVER_BIND_ADDRESS=127.0.0.1

DB_DATABASE=durable_workflow
DB_USERNAME=workflow
DB_PASSWORD=replace-with-random-password
DB_ROOT_PASSWORD=replace-with-random-root-password

DW_AUTH_DRIVER=token
# Required. Native accepts the shared token for every role; keep it secret.
DW_AUTH_TOKEN=replace-with-random-shared-token
DW_WORKER_TOKEN=replace-with-worker-token
DW_OPERATOR_TOKEN=replace-with-operator-token
DW_ADMIN_TOKEN=replace-with-admin-token
```

ネイティブ Server は `DW_AUTH_TOKEN` を必須とし、`DW_AUTH_BACKWARD_COMPATIBLE=false` では起動を拒否するため、共有トークンを無効にはできません。共有トークンは管理者トークンと同様に扱い、Worker とアプリケーションには権限の狭いロール別トークンを渡してください。

その env で開始します。

```bash
docker compose --env-file durable-workflow.prod.env \
  -f docker-compose.published.yml up -d --wait
```

本番サービスとして運用します。

- API の前にリバースプロキシを置き、TLS、公開ルーティング、リクエストログ、IP 許可リストを担わせる。
- MySQL を公開しない。
- Worker は `DW_WORKER_TOKEN`、アプリ・運用は `DW_OPERATOR_TOKEN`、名前空間・管理は `DW_ADMIN_TOKEN`。
- 毎更新前と定期的に MySQL をバックアップ。永続履歴の正しい情報源は MySQL。`server_storage` ボリュームは Server のローカル外部ペイロードオブジェクトを保持するため、MySQL と一緒にバックアップする。復旧ポイントには両方が必要。[セルフホストのバックアップと復元手順](https://github.com/durable-workflow/server/blob/main/docs/self-hosted-backup-and-restore.md)を参照。
- 復元用に正確な env、イメージ版・ダイジェスト、DB バックアップをまとめる。

更新順序:

1. MySQL と `server_storage` をバックアップし現在イメージを記録。
2. `DW_SERVER_IMAGE` だけ変更。
3. `docker compose --env-file durable-workflow.prod.env -f docker-compose.published.yml pull` で新イメージを pull。
4. `docker compose --env-file durable-workflow.prod.env -f docker-compose.published.yml up -d --wait` を実行。
5. 外部トラフィック前に `/api/ready`、`/api/cluster/info`、Worker 登録を確認。

ネイティブ Server は起動時にスキーマを確認します。ネイティブの同一マイナー系列内のパッチリリースはスキーマを維持するため、イメージの変更だけで済みます。リリースノートでスキーマ変更が告知されたリリースでは、データベースをバックアップし、全 Server を停止した状態で、イメージの `schema-upgrade` コマンドも実行する必要があります。最新のコマンド例は Server リファレンスの[公式イメージと Compose](https://github.com/durable-workflow/server/blob/main/docs/server-reference.md#official-image--compose)にあります。

### Server 3.10.0 への更新 {#native-schema-upgrade-3-10}

Native 3.10.0 は 3.9.x からの明示的な追加スキーマ更新を必要とします。

| バックエンド | 3.9.x からのスキーマ遷移 |
|---|---|
| SQLite | 13 → 14 |
| PostgreSQL | 14 → 15 |
| MariaDB | 14 → 15 |
| MySQL | 15 → 16 |

すべての Server レプリカを停止し、DB は稼働させたまま、DB と外部 payload ストレージをバックアップします。3.10.0 イメージを選び、その `schema-upgrade` を一度実行してから全レプリカを同じバージョンで再起動します。readiness、報告バージョン、Worker 登録を確認します。起動時に旧スキーマを自動更新しません。さらに古いバージョンでは途中の更新手順も必要です。[公開済み 3.10.0 更新手順](https://github.com/durable-workflow/server/releases/tag/3.10.0#upgrade-and-rollback)に Compose コマンドがあります。Worker protocol 1.20 と control plane 2 は変わりません。

null 許容のスケジュール要約は古い action 配列から埋め戻しません。既存スケジュールは、その更新を担う遷移が有効な要約を記録するまで unavailable のままです。[dispatch-summary の権威](./polyglot/server-api-reference.md#schedule-dispatch-summary)を参照してください。MySQL と MariaDB は中断した更新を再開し、SQLite と PostgreSQL はトランザクションで適用します。旧バイナリへ戻すには更新前の DB・ストレージのバックアップを復元します。新しいスキーマで古いバイナリを実行しないでください。

### Server 3.9.2 への更新 {#native-schema-upgrade-3-9}

native 3.8.x 以前からの更新では、すべてのバックエンドでスキーマ更新が必要です。Server 3.9.1 は空の `dw_command_intents` テーブルを追加します。

| バックエンド | 3.8.x からのスキーマ遷移 |
|---|---|
| SQLite | 12 → 13 |
| PostgreSQL | 13 → 14 |
| MariaDB | 13 → 14 |
| MySQL | 14 → 15 |

すべての Server レプリカを停止し、データベースは動かしたまま、データベースと Server ストレージをバックアップしてから、3.9.2 イメージを選んで取得します。そのイメージの `schema-upgrade` を 1 回実行した後、全レプリカを同じバージョンで再起動します。Server は起動時に既存スキーマを更新せず、古いスキーマでは `native_schema_upgrade_required` で拒否します。再起動後に readiness、報告バージョン、Worker 登録を確認してください。[検証済み 3.9.2 リリースの手順](https://github.com/durable-workflow/server/releases/tag/3.9.2#upgrade-and-rollback)に、ソースの checkout が不要な Compose コマンドがあります。

MySQL と MariaDB は中断後の更新を再開でき、SQLite と PostgreSQL はトランザクションでこのステップを適用します。3.8.x へのロールバックにはバックアップの復元が必要です。3.8.0 は更新済みデータベースを `native_schema_newer_than_binary` で拒否します。3.9.0 または 3.9.1 からは追加のスキーマ更新は不要です。レプリカを停止し、バックアップ後に新しいイメージを選択して再起動し、readiness、バージョン、Worker 登録を確認します。物理スキーマと既存のコマンド・intent 行は変わりません。3.9.1 に戻す場合は同じスキーマを使えますが、Unicode キー・レシートメタデータの不具合が戻り、観測ファイル所有者の強化が失われます。さらに古いバージョンでは、`schema-upgrade` が該当する [3.7 の JSON 再構築](#native-schema-upgrade-3-7)などの以前の手順も適用します。Worker protocol 1.20 と control plane 2 は変わりません。

### Server 3.8.0 へのアップグレード {#native-schema-upgrade-3-8}

Server 3.8.0 では、すべてのバックエンドで native スキーマのアップグレードが必要です。native 専用のテーブル `dw_task_queue_pauses` が 1 つ追加され、空の状態で作成されます。

| バックエンド | スキーマ |
|------------|---------|
| SQLite     | 11 → 12 |
| PostgreSQL | 12 → 13 |
| MariaDB    | 12 → 13 |
| MySQL      | 13 → 14 |

この手順はテーブルを作成するだけで、行は書き換えず、数秒で終わります。Server が起動時にスキーマをアップグレードすることはありません。以前のスキーマで起動した Server 3.8.0 は `native_schema_upgrade_required` で起動を拒否します。単一ノードの Compose デプロイでは次のようにします。

1. MySQL は稼働させたまま、Server を停止します。

   ```bash
   docker compose --env-file durable-workflow.prod.env \
     -f docker-compose.published.yml stop server
   ```
2. MySQL と `server_storage` をバックアップし、現在のイメージ参照を記録します。3.7.x へ戻る手段はこのバックアップだけです。
3. `DW_SERVER_IMAGE` を 3.8.0 イメージに変更し、pull してから `schema-upgrade` を一度実行します。

   ```bash
   docker compose --env-file durable-workflow.prod.env \
     -f docker-compose.published.yml pull server
   docker compose --env-file durable-workflow.prod.env \
     -f docker-compose.published.yml run --rm --no-deps server schema-upgrade
   ```

   MySQL で 3.7.x から上げると `"from_schema_version":13,"schema_version":14,"status":"upgraded"` を返します。最新のデータベースで再度実行すると `"status":"current"` を返します。
4. `docker compose --env-file durable-workflow.prod.env -f docker-compose.published.yml up -d --wait` で Server を起動し、`/api/ready`、`/api/cluster/info`（`version` が `3.8.0`）、Worker 登録を確認します。

1 つのデータベースを複数の Server で共有している場合は、手順 3 の前にすべての Server を停止し、その後すべてを 3.8.0 で起動します。MySQL と MariaDB では、中断したアップグレードは `schema-upgrade` を再実行すると再開します。SQLite と PostgreSQL は 1 つのトランザクションでアップグレードします。3.7.x へロールバックするにはバックアップが必要です。3.7.0 の Server はアップグレード済みのデータベースを `native_schema_newer_than_binary` で拒否します。ワーカープロトコルは `1.20`、コントロールプレーンはバージョン `2` のままです。

それより前のリリースから上げる場合、3.8.0 イメージの `schema-upgrade` は以前の手順もすべて同じ実行で適用します。MySQL で 3.5.x または 3.6.x（スキーマ 12）から上げる場合は [3.7.0 の JSON 再構築](#native-schema-upgrade-3-7) も含まれ、履歴 100 万行あたり約 2 分の停止時間がかかります。3.4.x 以前からの場合は [3.5.0 のスキーマ手順](#native-schema-upgrade-3-5) も含まれます。

MySQL、MariaDB、PostgreSQL では、各プール接続が最大 200 個のプリペアドステートメントをキャッシュするようになりました。MySQL では、すべてのクライアントのプリペアドステートメントがサーバー全体の `max_prepared_stmt_count`（デフォルト 16382）に数えられます。native ノードは 4 つのプール接続を持つため、`nodes × 4 × 200` と他のクライアントのステートメントの合計をこの上限内に収めてください。デフォルトの MySQL サーバーでは native ノード約 20 台までです。それ以上の場合は `max_prepared_stmt_count` を引き上げるか、`DW_NATIVE_DB_STATEMENT_CACHE_CAPACITY`（または `DB_URL` の `statement-cache-capacity`）でキャッシュを小さくします。値は 0 から 4095 までの整数です。無効な値や 2 つの異なる値が指定された Server は起動を拒否します。現在の使用量は `SHOW GLOBAL STATUS` の `Prepared_stmt_count` で確認できます。

Server 3.8.0 では、オペレーターが 1 つのタスクキューでアクティビティのディスパッチを一時停止・再開できるようになり、`capabilities.task_queue_activity_dispatch_pause` として通知されます（[3.8.0 リリース](https://github.com/durable-workflow/server/releases/tag/3.8.0) を参照）。native の redrive は、失敗したステップより前に記録されたサイドエフェクトとバージョンマーカーを、元のペイロードと時刻のまま再利用するようになりました。

### Server 3.7.0 へのアップグレード {#native-schema-upgrade-3-7}

Server 3.7.0 は MySQL の JSON ドキュメントを正確なテキストとして保存するため、double 値のすべての桁が保持されます。変更されるのは MySQL だけです。native スキーマが 12 から 13 に上がり、36 テーブルにある 75 個の `json` カラムが、`json_valid` チェックを強制する `LONGTEXT`（`utf8mb4_bin`）に変わります。`ALTER TABLE` はテーブルごとに 1 回実行されます。保存済みのドキュメントは、MySQL による以前の表現のまま残ります。MySQL スキーマ 12 で起動した Server 3.7.0 は `native_schema_upgrade_required` で起動を拒否します。

MariaDB と PostgreSQL はスキーマ 12、SQLite は 11 のままなので、これらの上にある 3.5.0 または 3.6.0 のデータベースはそのまま 3.7.0 で動作します。`DW_SERVER_IMAGE` だけを変更し、上記の更新順序に従ってください。3.6.0 へのロールバックはイメージの変更だけです。3.4.x 以前から上げる場合は、どのデータベースでも [3.5.0 のスキーマ手順](#native-schema-upgrade-3-5) が必要です。これは 3.7.0 イメージで実行してください。その `schema-upgrade` が以前の手順もまとめて適用します。

MySQL では、アップグレードの間ずっと Server が停止します。2 CPU、デフォルトのバッファプールの MySQL 8.0 で計測したところ、履歴 100 万行あたり約 2 分かかりました。単一ノードの Compose デプロイでは次のようにします。

1. MySQL は稼働させたまま、Server を停止します。

   ```bash
   docker compose --env-file durable-workflow.prod.env \
     -f docker-compose.published.yml stop server
   ```
2. MySQL と `server_storage` をバックアップし、現在のイメージ参照を記録します。MySQL で 3.6.0 へ戻る手段はこのバックアップだけです。
3. `DW_SERVER_IMAGE` を 3.7.0 イメージに変更し、pull してから `schema-upgrade` を一度実行します。

   ```bash
   docker compose --env-file durable-workflow.prod.env \
     -f docker-compose.published.yml pull server
   docker compose --env-file durable-workflow.prod.env \
     -f docker-compose.published.yml run --rm --no-deps server schema-upgrade
   ```

   MySQL では前後のスキーマバージョンを出力します。例: `"from_schema_version":12,"schema_version":13,"status":"upgraded"`。最新のデータベースで再度実行すると `"status":"current"` を返します。
4. `docker compose --env-file durable-workflow.prod.env -f docker-compose.published.yml up -d --wait` で Server を起動し、`/api/ready`、`/api/cluster/info`（`version` が `3.7.0`）、Worker 登録を確認します。

中断したアップグレードは、`schema-upgrade` を再実行するとテーブル単位で再開します。MySQL で 3.6.0 へロールバックするにはバックアップが必要です。3.6.0 の Server はアップグレード済みのデータベースを `native_schema_newer_than_binary` で拒否します。ワーカープロトコルは `1.20`、コントロールプレーンはバージョン `2` のままです。

Server 3.7.0 では native の redrive も変わります（[3.7.0 リリース](https://github.com/durable-workflow/server/releases/tag/3.7.0) を参照）。開始時に設定したメモと検索属性が後継実行に引き継がれ、`describe` が `actions.can_redrive` と `actions.redrive_blocked_reason` を報告します。

### Server 3.5.0 へのアップグレード {#native-schema-upgrade-3-5}

Server 3.5.0 は native 専用のテーブル `dw_run_command_contracts` を 1 つ追加します。native スキーマは MySQL、MariaDB、PostgreSQL で 11 から 12 に、SQLite で 10 から 11 に上がります。アップグレードはテーブルとそのインデックスを作成するだけで、行は書き換えません。Server 3.4.x のスキーマは 3.3.x と同じなので、3.3.x または 3.4.x からのスキーマ手順はこれだけです。以前のスキーマで起動した Server 3.5.0 は `native_schema_upgrade_required` で起動を拒否します。

単一ノードの Compose デプロイでは次のようにします。

1. MySQL は稼働させたまま、Server を停止します。

   ```bash
   docker compose --env-file durable-workflow.prod.env \
     -f docker-compose.published.yml stop server
   ```
2. MySQL と `server_storage` をバックアップし、現在のイメージ参照を記録します。3.4.x へ戻る手段はこのバックアップだけです。
3. `DW_SERVER_IMAGE` を 3.5.0 イメージに変更し、pull してから `schema-upgrade` を一度実行します。

   ```bash
   docker compose --env-file durable-workflow.prod.env \
     -f docker-compose.published.yml pull server
   docker compose --env-file durable-workflow.prod.env \
     -f docker-compose.published.yml run --rm --no-deps server schema-upgrade
   ```

   前後のスキーマバージョンを出力します。例: `"from_schema_version":11,"schema_version":12,"status":"upgraded"`。最新のデータベースで再度実行すると `"status":"current"` を返します。
4. `docker compose --env-file durable-workflow.prod.env -f docker-compose.published.yml up -d --wait` で Server を起動し、`/api/ready`、`/api/cluster/info`（`version` が `3.5.0`）、Worker 登録を確認します。

MySQL と MariaDB では、中断したアップグレードは `schema-upgrade` を再実行すると再開します。3.4.x へのロールバックにはバックアップが必要です。3.4.x の Server はアップグレード済みのデータベースを `native_schema_newer_than_binary` で拒否します。3.0.x から 3.2.x では、同じコマンドが次のセクションで説明する以前の手順も適用します。ワーカープロトコルは `1.20`、コントロールプレーンはバージョン `2` のままです。

実行中のワークフローに対する変更は [3.5.0 リリースノート](https://github.com/durable-workflow/server/releases/tag/3.5.0) にあります。ワーカー登録前に開始した実行への update は拒否されず、そのワーカーのコントラクトに結び付くようになりました。また、履歴サフィックス付きの sticky execution と、メンテナンスループによる期限切れ実行の毎分の削除が加わりました。

### Server 3.0.x から 3.3.2 へのアップグレード {#native-schema-upgrade-3-0-to-3-3}

以下は以前のスキーマ手順です。3.0.x から直接 3.5.0 に上げる場合は、手順 3 で 3.5.0 イメージを使用してください。その `schema-upgrade` がこれらの手順と 3.5.0 の手順をまとめて適用します。PostgreSQL のインデックス構築と MySQL での再開に関する以下の注意は引き続き当てはまります。

Server 3.3.2 は 3.0.x から 3 つのマイナーリリースをまたぎ、ネイティブのスキーマを変更します。MySQL、MariaDB、PostgreSQL では、バージョン 8（3.0.x と 3.1.0）から 10（3.2.0）を経て 11（3.3.0～3.3.2）へ移行します。SQLite では 8 から 10 へ移行します。Server が起動時にスキーマをアップグレードすることはありません。3.3.2 はバージョン 8 のデータベースで起動すると `native_schema_upgrade_required` で拒否するため、`DW_SERVER_IMAGE` を変更するだけでは新しい Server を起動できません。3.3.2 イメージの `schema-upgrade` コマンドは、バージョン 8 のデータベースを直接アップグレードします。[3.3.0 のアップグレードノート](https://github.com/durable-workflow/server/blob/3.3.2/docs/releases/3.3.0.md#upgrade)がこの手順を説明し、Helm チャートの[チャート 1.1.0 / Server 3.3.2 のノート](%%artifact.helmChartUpgradeUrl%%#chart-110--server-332-native)が、3.0.5 から 3.3.2 までのスキーマ手順とランタイムの変更を列挙しています。

単一ノードの Compose デプロイでは次のようにします。

1. MySQL は稼働させたまま、Server を停止します。

   ```bash
   docker compose --env-file durable-workflow.prod.env \
     -f docker-compose.published.yml stop server
   ```
2. MySQL と `server_storage` をバックアップし、現在のイメージ参照を記録します。3.0.x へ戻る手段はこのバックアップだけです。
3. `DW_SERVER_IMAGE` を 3.3.2 イメージに変更し、pull してから `schema-upgrade` を一度実行します。

   ```bash
   docker compose --env-file durable-workflow.prod.env \
     -f docker-compose.published.yml pull server
   docker compose --env-file durable-workflow.prod.env \
     -f docker-compose.published.yml run --rm --no-deps server schema-upgrade
   ```

   バックエンドと、アップグレード前後のスキーマバージョンを出力します。例: `"from_schema_version":8,"schema_version":11,"status":"upgraded"`。すでに最新のデータベースでは、スキーマの検証だけを行います。
4. `docker compose --env-file durable-workflow.prod.env -f docker-compose.published.yml up -d --wait` で Server を起動し、`/api/ready`、`/api/cluster/info`（`version` が `3.3.2`）、Worker 登録を確認します。

- **PostgreSQL:** バージョン 10 と 11 の手順は通常の `CREATE INDEX` でインデックスを作成するため、作成が終わるまで `workflow_tasks` への書き込みがブロックされます。`workflow_tasks` テーブルが大きい場合は、そのためのダウンタイムを計画してください。
- **MySQL と MariaDB:** これらでは DDL が単独でコミットされるため、アップグレードは完了までデータベースをアップグレード中としてマークし、その間はすべての Server が `native_schema_upgrade_incomplete` で拒否します。アップグレードが中断された場合は、`schema-upgrade` を再実行すると再開します。
- **ロールバックにはバックアップが必要です。** スキーマのダウングレードはありません。3.0.x の Server はアップグレード済みのデータベースを `native_schema_newer_than_binary` で拒否します。戻すには、手順 2 で取得したバックアップを復元し（それ以降に書き込まれた内容はすべて失われます）、その後 3.0.x イメージを起動してください。

Worker プロトコルは `1.20`、コントロールプレーンはバージョン `2` のままです。

## 小規模クラスター {#small-clustered-deployments}

2 台目のノードを追加する前に、[複数ノード構成のチェックリスト](./multi-node-checklist.md)を順に確認してください。

小規模クラスターは、単一ノードモデルを控えめに拡張したものです。ネイティブ Server の各レプリカは API とメンテナンスを一つのプロセスで実行するため、クラスターにはブートストラップジョブ、キュー Worker、スケジューラー、Redis がありません。セルフサービス契約は意図的に限定されており、Server リポジトリはその CI ハーネスとともに[小規模クラスター契約](https://github.com/durable-workflow/server/blob/main/docs/small-cluster-validation.md)に記録しています。

- ステートレスな L4 または L7 ロードバランサーの背後で、ネイティブ Server のレプリカを 2～3 個実行します。ヘルス、準備状態、クラスター検出、Worker 登録、ワークフロータスクのポーリングと完了は、スティッキーセッションなしで動作する必要があります。
- 永続履歴には、共有の外部 MySQL または PostgreSQL データベースを一つ使います。SQLite は単一ノード専用で、クラスターの永続化バックエンドではありません。
- 最初のレプリカを起動する前に、イメージの `schema-bootstrap` コマンドでスキーマを一度準備します。[`docker-compose.published.yml`](%%artifact.serverComposeSourceUrl%%) の `schema-plan` サービスと同じ手順です。レプリカは起動時にスキーマを確認し、アップグレードが必要なデータベースを拒否します。
- 各レプリカに、外部ペイロードオブジェクト用の同じ共有ボリュームを `/app/storage` として与え、データベースと一緒にバックアップします。
- 外部 SDK Worker は API ノードとは独立にスケールします。Worker は別のホストやプロセスで動かせますが、固定ノードではなく負荷分散された API エンドポイントに接続してください。
- ロードバランサーは `/api/health` だけでなく `GET /api/ready` に接続します。
- リリースごとにロールアウト方針を決めます。ネイティブのマイナー系列内のパッチリリースはスキーマを維持するため、[ローリングアップグレード契約](/docs/rolling-upgrades)に従ってレプリカを一つずつ置き換えられます。リリースノートでスキーマ変更が告知されたリリースは全停止アップグレードが必要です。全レプリカを停止し、データベースとペイロードボリュームをバックアップし、`schema-upgrade` を一度実行してから、新しいイメージでレプリカを起動します。
- データベースとペイロードボリュームを主要な障害ドメインとして扱います。Server コンテナは置き換え可能ですが、永続化レイヤーはそうではありません。

すべてのレプリカで、同じ認証トークン、同じイメージ、同じペイロードコーデック設定、同じデータベース接続、同じペイロードボリュームを使います。ログとペイロード検出がノードを区別できるよう、各レプリカに一意の `DW_SERVER_ID` を設定してください。

未対応の境界は明示されています。SQLite のクラスタリング、複数ライターのアクティブ/アクティブ DB、スキーマのローリングアップグレード、セルフホストでの無人リージョンフェイルオーバー、「ファイブナイン」や「ダウンタイムゼロ」のような包括的 SLA は、依存する前に個別の検証かサポート主導の設計が必要です。アクティブ/パッシブのマルチリージョンの資料もサポート主導の評価資料です。後述の[アクティブ/パッシブのマルチリージョン](#activepassive-multi-region)を参照してください。単一リージョン HA フェイルオーバー（マネージド DB のフェイルオーバー、API ノードまたは Worker の喪失、リージョン内の全 API ノードの再起動）は、リリース証拠ゲートを通過するまではサポート主導の評価契約です。エンジンの復旧目標、フェイルオーバー中の準備状態ルール、ゲートを開くのに必要な証拠は[単一リージョンの高可用性とフェイルオーバー](#single-region-high-availability-and-failover)を参照してください。

チームが VM、ネットワーク、データベース、共有ストレージ、バックアップ、ロードバランサーについて明確なモデルを既に持っていれば、この経路はセルフサービスです。それらの境界、容量、ロールアウト順序、復旧手順の判断に支援が必要な場合はサポート主導になります。

## Worker のロングポーリングのタイムアウト予算 {#worker-long-poll-timeout-budgets}

正常なポーリングでも、サーバーの待機が終わるまでデータが届かないことがあります。Worker の HTTP クライアント、送信プロキシ、サービスメッシュ、公開ロードバランサー、ingress、API 前の各リバースプロキシで、この無通信時間を許容してください。Worker のポーリングも共有 API ingress を通ります。matching ロールを分離しても、これらの経路は迂回しません。

| 予算 | 制限する範囲 |
| --- | --- |
| サーバーのポーリング時間 | タスクを待って空の応答を返すまでの時間。リクエストの `timeout_seconds` は `DW_WORKER_POLL_TIMEOUT` より優先されます。環境変数はフィールド省略時の既定値であり、SDK の上限ではありません。プロトコルの上限は 60 秒です。 |
| クライアントの接続 / プールタイムアウト | 接続の確立、またはプールからの取得。無通信のポーリング全体と同じ長さにする必要はありません。 |
| クライアントの読み取り / 全体タイムアウト | 応答バイトの待機、またはトランスポートが対応する場合の操作全体。サーバーの待機に接続、スケジュール、応答の余裕を加えます。読み取りタイムアウトは要求全体でなく、チャンク間の無通信時間の場合があります。 |
| 中継点の idle / upstream read / 要求タイムアウト | すべての経路の実行中要求の制限で、正常な待機と応答を許容します。要求間のアイドル接続 keepalive は別の制限です。 |
| 停止 / 呼び出し元の期限 | Worker の停止予算と呼び出し元やクエリの元の権限期限は厳密な上限です。その範囲内でキャンセルまたはドレインし、プロキシや再試行のためにクエリ期限を延長しないでください。 |

インストールした SDK の計算方法を確認してください。以下で検証した Python 版は、正の待機時間をサーバーに最大 60 秒として要求し、HTTP 各フェーズに少なくとも 5 秒を加えます。Worker の既定のポーリングは 35 秒で、通常は各 HTTP フェーズが 40 秒になります。中継点の読み取り制限が 30 秒だと、正常な既定ポーリングを切断する場合があります。PHP と Rust の既定値と再試行ポリシーはそれぞれ異なります。Python の余裕時間や gRPC keepalive 設定は共通ルールではありません。[PHP](https://php.durable-workflow.com/)、[Python](https://python.durable-workflow.com/)、[Rust](https://rust.durable-workflow.com/) SDK と[matching リファレンス](./polyglot/task-matching-dispatch.md)を参照してください。

PHP SDK **3.2.0** の通常の制御プレーン `Client` 呼び出しには、既定の HTTP 全体期限がありません。[PHP #203 の検証済みの制限](https://github.com/durable-workflow/sdk-php/issues/203)を参照し、有界の HTTP クライアントを設定して、呼び出し元の元の期限を保ってください。Worker のポーリングタイムアウトは、SDK のすべての要求の期限ではありません。

PHP SDK **3.4.0 以降**は SDK 所有のトランスポートによる通常の制御 HTTP 要求に**既定60秒の全体期限**を設けます。`0.001` 秒以上の有限値を `requestTimeoutSeconds` で設定できます。SDK 所有の要求のタイムアウトは `reason=request_timeout` と `status=0` を持ちます。SDK は1回だけ試行します。応答がタイムアウトしても変更は受理済みの可能性があるため、再送前に元の識別子と結果を確認してください。注入したクライアント/トランスポートは独自の方針を保ち、このオプションと併用できません。要求単位の制限は worker long-poll、payload 転送、workflow/呼び出し元の期限を置き換えません。`composer.lock` を確認してください。この最低バージョンは選択済みインストール構成を更新しません。[HTTP 設定](https://php.durable-workflow.com/getting-started/client-setup/)と[3.4.0 の通常インストール検証](https://github.com/durable-workflow/sdk-php/issues/203#issuecomment-6363909756)を参照してください。

### 検証済みの短いポーリング例 {#verified-poll-timeout-example}

独立した検証で、公開済み Python SDK **2.9.0**、PHP Server **2.11.0**、Nginx **1.30.5** と空のタスクキューを使いました。両ケースとも SDK の待機は **3 秒**、HTTPX の connect/read/write/pool は **8 秒**、呼び出し元の外側の期限は **10 秒**で固定しました。変更したのは Nginx の upstream 読み取りタイムアウトだけです。

| 中継点の設定 | 観測した応答 |
| --- | --- |
| `proxy_read_timeout 1s` | upstream の応答ヘッダーを待つ途中、約 1 秒で Nginx が HTTP **504** を返し、SDK は `ServerError` を報告しました。 |
| `proxy_read_timeout 8s` | 正常なポーリングが約 3 秒後に HTTP **200**、`task: null`、`poll_status: empty` で完了しました。 |

両ケースでサーバーの既定値は意図的に 1 秒にしましたが、要求の明示的な 3 秒が適用されました。最初の失敗を見るため、HTTP 試行は 1 回だけにしています。これは機能検証であり、容量や本番サイジングの結果ではありません。[#267 の検証記録](https://github.com/durable-workflow/durable-workflow.github.io/issues/267)に正確なイメージ、要求、プロキシログがあります。

Nginx では既存の Worker ポーリング用 location に適切な upstream 読み取り予算を設定します。次の 8 秒は、この 3 秒ポーリング例の値です。

```nginx
proxy_connect_timeout 2s;
proxy_read_timeout 8s;
```

[Nginx の `proxy_read_timeout` は upstream 読み取り間を測ります](https://nginx.org/en/docs/http/ngx_http_proxy_module.html#proxy_read_timeout)。[HTTPX は接続、読み取り、書き込み、プールを区別します](https://www.python-httpx.org/advanced/timeouts/)。各フェーズの 8 秒は全体の 8 秒期限ではありません。必要な場合は外側の期限も明示してください。他のプロキシやプロバイダーでは名称と意味が異なります。実際の SDK で経路全体を検証し、一つの ingress 設定を増やすだけで別の短い制限も直ったと判断しないでください。

### Worker を再起動する前に応答を診断する {#diagnose-poll-disconnects}

- **通常の空ポーリング：** runtime がタスクなしで成功応答を返します。検証した版の生の応答は `poll_status: empty` です。通常どおりポーリングを続けます。
- **中継点の切断：** トランスポート例外、接続リセット、プロキシの 502/504 がサーバーの正常待機終了前に起きる場合があります。SDK エラーと経過時間をプロキシ/upstream ログと照合します。readiness が正常で後続の要求が成功しても、中継点の設定が正しいとは限りません。
- **runtime が利用不可：** データベース、キャッシュ、受付の構造化された理由と readiness を確認します。ゲートウェイの HTML エラーは runtime の型付き拒否ではありません。
- **名前空間やポーリングの受付拒否：** HTTP 429 を含め、理由、名前空間/キュー、再試行間隔を確認します。idle 制限を増やしても容量や認可は改善しません。

Worker の再接続は、元のプロキシ設定が正常だった証拠ではありません。ポーリングとタスク完了が実際に継続しているか確認し、失敗が続く場合は種類、キュー、時刻、頻度を残してください。単発の切断だけでプロセスを再起動する必要はありません。Python クライアントは HTTP タイムアウトの再試行後に `poll_status: timeout` を合成する場合もあります。この値だけでは、runtime の空応答がプロキシを通過した証拠になりません。トランスポート再試行とアクティビティ再試行、実行期限、クエリの権限期限を区別してください。

## SQL 接続の予算 {#sql-connection-budgets}

API レプリカの追加や、[ローリング更新](/docs/rolling-upgrades)で旧・新プロセスを
同時稼働させる前に、データベースセッションの予算を決めます。CPU に余裕があっても
接続上限に達することがあります。これは書き込み・commit 遅延、HTTP リクエスト容量、
保持データの増加とは別の制約です。

### SQL を使う全プロセスを数える {#count-every-sql-owning-process}

ネイティブ 3.x Server のプロセスはデータベース接続を最大 4 本開き、`schema-bootstrap`、`schema-upgrade`、引き継ぎのコマンドは実行中にさらに 1 本開きます。レプリカ数が最大のとき（ロールアウトで古いレプリカを外す前に追加するレプリカを含む）にネイティブ Server レプリカ 1 個あたり 4 セッションを見込み、さらに次のクライアントを加えます。

| ロール | 数えるもの |
| --- | --- |
| Server レプリカ | 計画上最大の重なりの間、稼働中の新旧各レプリカにつき 4 セッション。 |
| スキーマと運用ツール | `schema-bootstrap`、`schema-upgrade`、引き継ぎ、バックアップ、監視、およびデプロイと重なり得る対話型 SQL クライアント。意図的に並行実行するコマンドは個別に数えます。 |
| SDK クライアントと Worker | サービスモードの Go、PHP、Python、Rust、TypeScript の SDK は HTTP を使うため、通常は Server のデータベースへの直接セッションはありません。アクティビティコードやほかのアプリケーションコードが実際にそのデータベースへ接続する場合だけ接続を加えます。 |

### 保守的なローリング更新の計算例 {#a-conservative-rolling-upgrade-example}

これは計画用の例であり、**測定した容量ではありません**。データベースのクライアントセッション上限が 120、ほかのアプリケーションが 10 セッション、復旧と管理のアクセス用に 15 セッションを予約すると仮定します。このデプロイに使えるのは 95 です。

| 最大の重なり | 計算 | 計画セッション数 |
| --- | --- | ---: |
| ロールアウト用の追加レプリカ 1 個を含む Server レプリカ | `(3 + 1) × 4` | 16 |
| スキーマコマンド | `1 × 1` | 1 |
| バックアップ、監視、そのほか承認済みツール | 明示的な割り当て | 4 |
| **デプロイ小計** | | **21** |
| デプロイの未割り当て余裕 | `95 − 21` | 74 |

固定プールによりネイティブ Server のセッション数は小さく保たれるため、レプリカ数そのものが上限を決めることはまれです。レプリカ数、ロールアウトの追加分、データベースを共有するツールを変えたら予算を再計算し、同じデータベースサーバー上のほかのアプリケーションも同じ上限に数えられることに注意してください。`max_connections` を上げる場合は、データベースのメモリと負荷の見直しも必要です。

### 予算を観測して守る {#observe-and-enforce-the-budget}

1. データベースの実効接続上限、外部クライアント、予約した復旧アクセスを記録します。API レプリカとプロセスの上限、ロールアウトの追加分を明示します。重なり合うレプリカ世代とツールも含めます。
2. 正確な公開イメージと設定を使った隔離コピーで、アイドル時、保持中のポーリング中、実際の作業の完了時、新旧が限定的に重なる間のセッション数を測定します。アイドルセッションと監視自体も含めます。PostgreSQL は `pg_stat_activity`、MySQL は `information_schema.PROCESSLIST` を提供します。適切に権限を絞った監視ロールを使い、SQL テキストやペイロードはエクスポートしないでください。
3. 観測したセッションを、アプリケーションユーザーとデータベースごとに、宣言したプロセスごとの割り当てと比較します。短いサンプルはその環境の前提を検証するだけで、飽和上限やあらゆる負荷での保証ではありません。
4. セッションの余裕を、接続拒否、トランザクションとコミットの遅延、ロック待ち、保持中の HTTP リクエスト、ストレージの増加とあわせて監視します。準備状態だけでは、ロールアウトに空き容量があることは証明できません。
5. 上限に近づいたら、追加分を減らすか、古い API または Worker のグループをドレインして退役させてから後継を起動します。復旧アクセスを確保し、スキーマコマンドは計画したアップグレード時間帯にだけ実行します。安全な重なりが取れない場合は、文書化された全停止アップグレードを使います。

ネイティブ Server は、タスクキューの受付制限が設定されていると起動を拒否します。`DW_WORKER_LONG_POLL_MAX_CONCURRENT` と `DW_QUERY_TASK_POLL_MAX_CONCURRENT` は、各ノードが保持するポーリングの数を制限します。プロセスあたり 4 接続の固定プールが SQL セッションの上限になります。SDK Worker のスロット数と Worker 数はタスクの並行性に合わせて決め、完了、ハートビート、運用者リクエスト、ヘルスチェック用の容量を残してください。

基準には、書き込み可能なデータベースへの直接エンドポイントを使います。接続プロキシは、正確な Server リリース、プールモード、プリペアドステートメント、トランザクション境界、セッション状態、ロックの設定で検証する必要があります。公開済みの PgBouncer 受け入れ検証は PHP Server 2.9.8 のみが対象です。プロキシに依存する前に、使うネイティブリリース、PgBouncer のバージョン、プールモードを検証してください。トラフィックを受け付ける前に、選んだエンドポイント経由でネイティブ Server に起動時のスキーマ確認をさせます。

`GET /api/ready` は、パラメーターをバインドしたデータベース読み取り（`bound_read_query`）と設定済みの準備状態チェックを実行します。書き込み容量は明示的に未検証のままです。TCP 接続、マイグレーション、準備状態の応答が成功しても、すべてのワークフロー SQL 操作やコミット容量は証明されません。リードレプリカで、クレームと永続的な状態遷移に使う正規のライターを置き換えてはいけません。

## Kubernetes 用 Helm チャート {#helm-chart-for-kubernetes}

Server リポジトリが[チャートソースとリリース手順](https://github.com/durable-workflow/server/tree/main/k8s/helm/durable-workflow)を所有します。OCI からインストールします。

```bash
helm install durable-workflow \
  %%artifact.helmChartRepository%% \
  --version %%artifact.helmChartVersion%% \
  --namespace durable-workflow --create-namespace \
  -f my-values.yaml
```

チャートはネイティブ Server を実行します。一つの Server Deployment で構成され、Worker、スケジューラー、マイグレーション Job、Redis はありません。values ファイルでは、外部の MySQL、MariaDB、PostgreSQL データベースを指定し、既存の Kubernetes Secret で `DW_AUTH_TOKEN` とロール別トークンを渡し、環境に合った ingress/TLS を設定してください。共有の `DW_AUTH_TOKEN` がないとチャートはレンダリングを拒否し、SQLite も拒否します。ネイティブ導入は既定で一つのレプリカを実行します。複数レプリカやオートスケーリングには、外部ペイロードオブジェクト用の ReadWriteMany ボリュームを `native.storage.existingClaim` で指定する必要があります。チャートは永続ストレージやプロバイダー管理のインフラを作成しません。再現可能なデプロイのため、Server イメージをダイジェストで固定してください。

チャート 6.0.0 で PHP 2.x ランタイムは削除されました。`runtime: php` と 2.x のイメージタグはレンダリングを拒否し、`runtime` が空のアップグレードはまだ PHP を実行しているリリースを拒否します。すでにネイティブで動作しているリリースは、values から `runtime` を削除するか `native` に設定して 6.0.0 へアップグレードします。まだ PHP を実行しているリリースは、ネイティブへ移行するまでチャート 5.x（`runtime: php` を持つ最後のチャートは 5.12.0）にとどまります。[PHP からネイティブへの移行ガイド](./polyglot/server.md)と[ネイティブ移行（テイクオーバー）手順書](%%artifact.serverTakeoverRunbookUrl%%)に従い、`runtime: native` を設定してから、チャート 6.0.0 へアップグレードしてください。チャートの[チャート 6.0.0 のノート](%%artifact.helmChartUpgradeUrl%%#chart-600--server-3530-native)も参照してください。

チャート 1.1.0 は既定のイメージを Server 3.0.5 から 3.3.2 に変更します。3.3.2 には 8 から 11 への[ネイティブスキーマのアップグレード](#native-schema-upgrade-3-0-to-3-3)が必要です。チャート 1.0.x からの通常の `helm upgrade` はイメージだけを変更するため、新しい Pod は `native_schema_upgrade_required` で起動を拒否します。チャートの[チャート 1.1.0 / Server 3.3.2 の手順](%%artifact.helmChartUpgradeUrl%%#chart-110--server-332-native)に従ってください。オートスケーリングを無効にして Server をゼロにスケールし、データベースをバックアップしてから、`native.schemaUpgrade.enabled=true` でチャート 1.1.0 にアップグレードします。その `pre-upgrade` フックは、新しい Pod の起動前に `schema-upgrade` を一度実行します。ただし実行するのは、Helm の `lookup` ですべての Server が停止していると確認できる場合だけです。Argo CD、Flux、`helm template` によるレンダリングではフックが拒否されるため、代わりにチャート README の手動 Job を使ってください。チャート 1.0.x のリビジョンへ `helm rollback` しても Server は戻りません。3.0.x はアップグレード済みのデータベースを拒否するためです。代わりにバックアップを復元してください。

Chart 1.2.0 はスキーマ変更なしでデフォルトイメージを Server 3.4.0 に変更するため、chart 1.1.0 からは通常の `helm upgrade` で十分です。native Pod には `preStop` のスリープ（`native.preStopSleepSeconds`、デフォルト 5）と 70 秒の終了猶予期間も追加されます。Chart 1.3.0 はデフォルトイメージを Server 3.5.0 に変更し、[スキーマの 11 から 12 へのアップグレード](#native-schema-upgrade-3-5) が必要です。Server をゼロにスケールし、データベースをバックアップしてから、`native.schemaUpgrade.enabled=true` を付けて `helm upgrade`（または手動 Job）を実行し、スケールを戻します。チャートの [Chart 1.3.0 / Server 3.5.0 の注意事項](%%artifact.helmChartUpgradeUrl%%#chart-130--server-350-native) を参照してください。chart 1.2.0 に戻すにはこのバックアップの復元が必要です。 Chart 1.4.0 はスキーマ変更なしで既定のイメージを Server 3.6.0 に変更するため、Chart 1.3.0 からは通常の `helm upgrade` で十分です。1.3.0 に戻すのもイメージの変更だけです。チャートの [Chart 1.4.0 / Server 3.6.0 の注記](%%artifact.helmChartUpgradeUrl%%#chart-140--server-360-native) を参照してください。Chart 1.5.0 は既定のイメージを Server 3.7.0 に変更します。MySQL では [スキーマの 12 から 13 へのアップグレード](#native-schema-upgrade-3-7) が必要です。Server をゼロにスケールし、データベースをバックアップしてから、`native.schemaUpgrade.enabled=true` を付けて `helm upgrade`（または手動 Job）を実行し、スケールを戻します。MySQL で Chart 1.4.0 に戻すにはこのバックアップの復元が必要です。MariaDB と PostgreSQL では通常の `helm upgrade` で十分で、戻すのもイメージの変更だけです。チャートの [Chart 1.5.0 / Server 3.7.0 の注記](%%artifact.helmChartUpgradeUrl%%#chart-150--server-370-native) を参照してください。Chart 1.6.0 は既定のイメージを Server 3.8.0 に変更し、すべてのバックエンドで [スキーマのアップグレード](#native-schema-upgrade-3-8) が必要です。Server をゼロにスケールし、データベースをバックアップしてから、`native.schemaUpgrade.enabled=true` を付けて `helm upgrade`（または手動 Job）を実行し、スケールを戻します。Chart 1.5.0 に戻すにはこのバックアップの復元が必要です。チャートはイメージをタグで固定します。変更管理下のインストールでは、`image.digest` にも 3.8.0 のマルチアーキテクチャインデックス `sha256:7988a23525d9e50e997a9f6f02e801300ed4f626de3cf6977033657ae7e9f58e` を設定してください。`durableworkflow/server:3.8.0` と `ghcr.io/durable-workflow/server:3.8.0` はどちらもこのダイジェストに解決されます。チャートの [Chart 1.6.0 / Server 3.8.0 の注記](%%artifact.helmChartUpgradeUrl%%#chart-160--server-380-native) を参照してください。

### チャートのリリースを選ぶ {#helm-chart-selection}

各チャートリリースは、テスト対象の Server イメージを `Chart.yaml` の `appVersion` に記録します。チャートと Server のバージョン番号は独立しています。選択した[互換な組み合わせ](./compatibility.md#last-qualified-reproducible-tuple)は、チャート **%%artifact.helmChartVersion%%** と Server **%%artifact.helmChartAppVersion%%** で、表やインストールコマンドと同じリリースメタデータに基づきます。[公開済み OCI/パッケージの検証記録](%%artifact.helmChartQualificationUrl%%)が確認するのはその組み合わせであり、新たな Kubernetes インストールではありません。

別の Server バージョンでは、候補の公開済みチャートの `Chart.yaml` を調べ（[選択済みチャートのソース](%%artifact.helmChartSourceUrl%%)を例として参照）、`appVersion` が目的の Server と一致するチャートの正確なバージョンを選んでください。選択したリリースの [UPGRADING ノート](%%artifact.helmChartUpgradeUrl%%)を、途中で通過するすべてのチャートバージョンについて確認してください。Server のバージョンからチャートのバージョンを推測したり、現在のソースから未公開チャートを選んだりしないでください。

`image.tag` の上書きはイメージを変更しますが、チャートに記録された `appVersion` は変わりません。その組み合わせ自体のレンダリング済みマニフェスト、bootstrap、ロールアウト、ランタイムを検証するまでは、カスタムのチャート/イメージ構成です。通常のデータベースバックアップとロールバック境界をアップグレード計画に含めてください。レンダリングの成功だけではデプロイの動作を証明できません。

公開履歴には例外があります。チャート 0.2.2 は、チャートのパッチ番号で Server のマイナーバージョンを跨ぎました。後の[公開済み訂正](https://github.com/durable-workflow/server/blob/2.11.0/k8s/helm/durable-workflow/docs/UPGRADING.md#chart-022--server-210)はこの例外を認め、明示されたマイナーバージョンの方針に戻しています。過去のバージョンは変更されません。この注記は後の Server/チャート構成を選択するものではありません。

## Kubernetes で SDK Worker を実行する {#sdk-workers-on-kubernetes}

アプリケーションの Worker は Server とは別にデプロイします。登録済みの Go、PHP、Python、Rust、TypeScript のハンドラーと、ロックした SDK 依存関係を含むイメージをビルドします。Worker プロセスが `SIGTERM` を受け取れるよう、exec 形式の entrypoint を使ってください。下のイメージは、そのビルドの不変のダイジェストに置き換えます。

同じクラスター内の Worker には、Server の Service の実際の名前、namespace、ポートを使います。上のインストールコマンドの Helm リリース（`durable-workflow` namespace の `durable-workflow`）は `http://durable-workflow-server.durable-workflow.svc.cluster.local:8080` を提供します。リリース名を変えると Service 名も変わります。クラスター外の Worker には、通常の証明書検証が通る ingress またはロードバランサーの到達可能な HTTPS URL が必要です。ロングポーリングとトランスポートの予算は[タイムアウトの指針](#worker-long-poll-timeout-budgets)に合わせてください。

既存の Worker 認証情報から、Worker Pod の Kubernetes 名前空間に Secret を作成します。トークンはマニフェストやイメージに含めないでください。Server の名前空間は製品上の別の境界であり、Kubernetes の名前空間とは異なります。

```bash
kubectl -n durable-workflow create secret generic orders-worker-auth --from-literal=token="$DW_WORKER_TOKEN"
```

これを `orders-worker.yaml` として保存します。Server URL、名前空間、タスクキュー、トークンには[すべての SDK で共通の環境変数名](./polyglot/sdk-environment.md)を使います。Python の `Client.from_env()` とフレームワーク連携機能はこれらを直接読み取ります。それ以外の場合は、entrypoint から SDK クライアントと Worker に渡します。同時に動作する各プロセスに固有の worker ID を与え、設定したキューのハンドラーを登録してください。

```yaml
apiVersion: apps/v1
kind: Deployment
metadata:
  name: orders-worker
  namespace: durable-workflow
spec:
  replicas: 2
  selector:
    matchLabels:
      app: orders-worker
  strategy:
    type: RollingUpdate
    rollingUpdate:
      maxUnavailable: 0
      maxSurge: 1
  template:
    metadata:
      labels:
        app: orders-worker
    spec:
      automountServiceAccountToken: false
      terminationGracePeriodSeconds: 75
      containers:
        - name: worker
          image: registry.example.com/acme/orders-worker:release-id
          env:
            - name: DURABLE_WORKFLOW_SERVER_URL
              value: http://durable-workflow-server.durable-workflow.svc.cluster.local:8080
            - name: DURABLE_WORKFLOW_NAMESPACE
              value: default
            - name: DURABLE_WORKFLOW_TASK_QUEUE
              value: orders
            - name: DURABLE_WORKFLOW_WORKER_ID
              valueFrom:
                fieldRef:
                  fieldPath: metadata.uid
            - name: DURABLE_WORKFLOW_WORKER_TOKEN
              valueFrom:
                secretKeyRef:
                  name: orders-worker-auth
                  key: token
          resources:
            requests:
              cpu: 100m
              memory: 128Mi
            limits:
              cpu: "1"
              memory: 512Mi
```

Deployment を適用し、ロールアウトの完了を待ちます。

```bash
kubectl apply -f orders-worker.yaml
kubectl -n durable-workflow rollout status deployment/orders-worker
```

レプリカ数とリソース値は出発点となる例であり、処理能力の保証ではありません。実際のタスク時間、メモリー使用量、下流サービスの制限、[Worker の受け入れ予算](./polyglot/task-queue-admission.md)に合わせて調整します。Deployment が利用可能になっても、SDK の登録や有用な処理の証明にはなりません。新鮮な Worker 登録と想定するビルド、キューを確認し、代表的なワークフローを開始して完了させてください。Kubernetes で実行するだけでは、SDK Worker に HTTP ヘルスエンドポイントは追加されません。アプリケーションに probe がある場合はそれを使い、Server のヘルスを Worker の liveness 検査に使わないでください。

### SDK Worker をゼロからスケールする {#sdk-workers-from-zero}

ネイティブ Server 3.14.0 以降では、レプリカ数がゼロの Worker Deployment を起動できます。`/api/cluster/info` が `capabilities.prometheus_text_metrics` を公開していることを確認します。専用の読み取り専用スクレイプトークンを Kubernetes Secret に保存し、`DW_METRICS_TOKEN` として設定します。Prometheus で `/metrics?namespace=default` をスクレイプし、SDK Worker の Deployment を対象にした KEDA の `ScaledObject` を適用します。`minReplicaCount: 0` と `activationThreshold: "0"` を指定し、レプリカ当たりのタスクスロット数に合わせてしきい値を設定します。[スクレイプと KEDA のマニフェスト](https://github.com/durable-workflow/server/tree/3.19.0/k8s/helm/examples/autoscaling)

```promql
(
  sum(dw_task_queue_dispatchable_tasks{namespace="default",task_queue="orders"})
  + sum(dw_task_queue_leased_tasks{namespace="default",task_queue="orders"})
)
or (vector(0) and on() up{job="durable-workflow-server"} == 1)
```

このクエリは対象の名前空間で正常なスクレイプターゲットを一つ使い、キューが空ならゼロを返します。名前空間、タスクキュー、`up` セレクターを実際の構成に合わせます。リース中のタスクがある間は Worker が動作を続けます。一時停止中のアクティビティはディスパッチの再開を待ちます。Worker ビルドを縮小する前にコホートの待機タスクを確認してください。[ビルド ID のロールアウトガイド](./polyglot/worker-build-id-rollout.md#pending-workflow-tasks-by-cohort)

### SIGTERM を届けて後処理を待つ {#sdk-worker-pod-shutdown}

| SDK | Worker プロセスの終了 |
| --- | --- |
| Go | `signal.NotifyContext(ctx, syscall.SIGTERM)` から得たコンテキストを `Worker.Run(ctx)` に渡し、戻るまで待ちます。Worker はポーリングを停止し、実行中のアクティビティに `ShutdownTimeout`（既定は 20 秒）の猶予を与えてから `worker.ErrWorkerShutdown` でキャンセルし、それらの報告を待ってから登録を解除します。[Go SDK の Worker](/docs/polyglot/go/#worker)を参照してください。 |
| PHP | `pcntl` をインストールし、管理対象の `Worker::run()` ループを使います。シグナルハンドラーが終了を要求し、実行中の同期タスクが区切りに達してから、管理対象の後処理と登録解除を行います。`tick()` を呼ぶ独自ループには、このライフサイクルはありません。[PHP の正常終了](https://php.durable-workflow.com/operate/graceful-shutdown/)を参照してください。 |
| Python | `SIGTERM` を同じ Worker の終了処理につなぎ、`Worker.stop()` と実行タスクの両方を await します。`shutdown_timeout` を明示的に設定してください。受け入れ済み処理は、この共通ドレイン期限を使います。await のキャンセルでは、実行中の同期スレッドを強制停止できません。停止を確認できない場合はエラーのままです。[プロセス分離とシグナル設定の例](https://python.durable-workflow.com/guides/separate-workers/)と[ライフサイクル契約](https://python.durable-workflow.com/reference/worker/)を使ってください。 |
| Rust | Unix の `SIGTERM` で完了する future を `Worker::run_until(...)` に渡し、その結果を await します。Ctrl-C だけを待つ future は Pod の終了シグナルを扱いません。非同期ハンドラーは実行権を譲る必要があり、ブロッキング処理には別の上限を設けます。[Worker::run_until](https://rust.durable-workflow.com/durable_workflow/struct.Worker.html#method.run_until)を参照してください。 |
| TypeScript | `SIGTERM` で中断される `AbortSignal` を `worker.run({ signal })` に渡し、await します。Worker はポーリングを停止し、実行中のアクティビティに `activityShutdownGraceMs`（既定は 10 秒）の猶予を与えてから、その `ctx.signal` を `worker_shutdown` で中断し、登録を解除します。[TypeScript SDK の Worker](/docs/polyglot/typescript/#worker) を参照してください。 |

`terminationGracePeriodSeconds` には、インストール済み SDK の poll、受け入れ済みタスクの終了、HTTP、セッション、登録の後処理に十分な時間を確保します。例の 75 秒は、アプリケーションの実際の上限に照らして確認してください。Kubernetes は `preStop` hook も同じ猶予時間に含め、期限後に残ったプロセスを強制停止します。sleep だけの hook は SDK にドレインを要求せず、期限も延長しません。[Kubernetes の Pod 終了フロー](https://kubernetes.io/docs/concepts/workloads/pods/pod-lifecycle/#pod-termination-flow)を参照してください。

アイドル時と、所要時間を制限した処理の実行中に終了をリハーサルしてください。後処理エラー、残った登録、強制終了は、不完全な停止として扱います。代替 Worker は、記録済みのリース、リトライ、期限に従って永続処理を続行します。停止によって中断されたアクティビティは試行を 1 回使ったことになるため、[リトライポリシー](./polyglot/activity-options.md#default-attempts)がなければ失敗します。Pod の停止はワークフローのキャンセルや外部副作用の取り消しにはなりません。ビルドを変更する前に、[Worker の build ID ロールアウト](./polyglot/worker-build-id-rollout.md)に従い、互換性、リプレイ、ロールバックの確認を維持してください。

## 単一リージョンの高可用性とフェイルオーバー {#single-region-high-availability-and-failover}

単一リージョン HA フェイルオーバーは現在、小規模クラスター構成と Helm チャートを前提にした、**未検証でサポート主導**の候補契約です。対象は、エンジンが**一つのリージョン内**で耐えるよう設計された障害です。マネージド DB のフェイルオーバー（RDS Multi-AZ、Aurora クラスターのフェイルオーバー、Cloud SQL HA、Patroni による昇格など）、API ノードの喪失、Worker の喪失、全 API ノードの再起動が含まれます。リージョン間のアクティブ/パッシブ復旧は別のサポート主導の評価です。後述の[アクティブ/パッシブのマルチリージョン](#activepassive-multi-region)を参照してください。

想定する契約（エンジンの動作、準備状態ルール、イベント別の復旧目標、スプリットブレイン防止ルール、リハーサルの受け入れテスト）は、workflow ライブラリの [`docs/deployment/ha-failover.md`](https://github.com/durable-workflow/workflow/blob/main/docs/deployment/ha-failover.md) とスタンドアロンサーバーの [`docs/ha-failover-validation.md`](https://github.com/durable-workflow/server/blob/main/docs/ha-failover-validation.md) にあります。この節はそれらの公開向けの要約です。

### リリース証拠の状態 {#release-evidence-status}

公開されたどの Server リリースにも、正確なリリースでの合格結果はリンクされていません。Server リポジトリはネイティブのリハーサルランナーを公開しており、その CI は公開イメージに対してランナーを実行しますが、リリース証拠としてここにリンクされた結果はまだありません。ネイティブの `GET /api/cluster/info` は `single_region_failover_contract: false` を返します。ランナーやシナリオマニフェストの存在、あるいは特定デプロイでのリハーサルを、公開イメージが完全なマトリクスに合格した証拠とみなさないでください。そのため、単一リージョン HA はサポート主導のままです。

セルフサービスの表現が認められるのは、ソースコードを使わない実行が、イメージ、ランナー、Compose トポロジーのすべてに文書化された正確な Server リリースを使い、`outcome: "pass"`、`runner_blocked: false`、すべての `phase_outcomes` が `status: "pass"`、すべての復旧境界の判定が合格で、公開[単一リージョンフェイルオーバーのシナリオマニフェスト](/platform-conformance/single-region-failover-scenarios.json)の必須シナリオすべての証拠を含む `single-region-failover-result.json` を公開した後だけです。その公開合格結果はこの状態の節からリンクされ、`%%artifact.serverDockerHubImage%%` と同じサーバーイメージを示している必要があります。これらの条件がすべて満たされるまで、以下の復旧境界は評価目標であり、公開イメージの検証済みの主張ではありません。

### 候補トポロジー {#candidate-topology}

想定する HA 契約は、デプロイが小規模クラスター構成または Helm チャートに一致し、運用者が次の三つのルールを守る場合に適用されます。

- **ワークフローデータベースの書き込み可能エンドポイントは常に一つ。** マネージドフェイルオーバー（RDS Multi-AZ、Aurora クラスターのフェイルオーバー、Cloud SQL HA、Patroni など）は、旧プライマリが再接続できるようになる前に隔離される場合に限り許可されます。隔離とは、書き込みユーザーの取り消し、`read_only=on` での降格、レプリケーションの切断、既知の正常なスナップショットからの復元です。接続プロキシは Server が使うデータベースのセマンティクスを維持し、そのモードと設定について正確なリリースで検証済みである必要があります。[SQL 接続の予算](#sql-connection-budgets)を参照してください。
- **共有ペイロードボリュームは一つ。** すべてのレプリカが外部ペイロードオブジェクト用に同じストレージをマウントし、その復旧ポイントはデータベースの復旧ポイントに合わせます。
- **すべてのレプリカで同じリリースを実行する。** 各レプリカが API と自身のメンテナンス処理を実行します。単一インスタンスとして維持すべき独立したスケジューラーはなく、複数のレプリカがメンテナンスを実行してもスケジュールが二重に発火しないようデータベースが防ぎます。

### イベント別の動作と復旧目標 {#per-event-behavior-and-recovery-targets}

想定するエンジン契約は、イベントの種類ごとに上限のある復旧目標を定めます。証拠ゲートが閉じている間、これらは公開イメージの保証ではありません。運用者が観測する復旧時間は、エンジンの目標にマネージドサービス自体の昇格遅延を加えたものです。

| イベント | 候補となるエンジン動作 | 復旧目標（基盤またはノードの復帰後） |
| --- | --- | --- |
| マネージド DB のフェイルオーバー | 書き込みはエラーを返し、黙ってバッファされません。読み取りもエラーを返します。`/api/ready` はすべての API ノードで失敗します。確定済みの作業は失われません。 | 接続プールの再接続 1 回、`task_repair` 1 周期（既定 3 秒）、実行中のポーラーに対するロングポーリングのタイムアウト 1 回（既定 30 秒、最大 60 秒）。 |
| API ノードの喪失（N 台中 1 台） | ロードバランサーが準備状態の間隔内で障害ノードを外します。そのノードへの実行中リクエストはロードバランサーで失敗し、クライアントが再試行します。 | ロードバランサーの準備状態の間隔（運用者が制御、通常 5～10 秒）。 |
| Worker の喪失 | 障害 Worker が保持していたタスクは、リースの期限切れまで停止します。その後、ワークフロータスクは再び提供され、アクティビティは[リトライポリシー](./polyglot/activity-options.md#default-attempts)が許す場合に次の試行を行います。ほかの Worker は自分のタスクのクレームを続けます。 | リースの期限切れ（アクティビティタスクは 5 分）と `task_repair` 1 周期。 |
| 全 API ノードの再起動 | 稼働ノードがない間、スケジュールの発火、アクティビティのタイムアウト適用、履歴の削除は停止します。ノードが戻ると永続状態から再開し、スケジュールは正確な実行回数を保ちます。 | オーケストレーターの再起動遅延とメンテナンス 1 周期。 |

### LB、準備状態、トラフィック切り替え {#load-balancer-readiness-and-traffic-shift-rules}

フェイルオーバー中にトラフィックを受け付けるかを判断するのは、API ノードの前にあるロードバランサーだけです。

- ロードバランサーは `/api/health` だけでなく **`GET /api/ready`** に接続します。`/api/health` はプロセスが HTTP を提供していることしか示しません。`/api/ready` はデータベース接続と設定済みの準備状態チェックを報告します。すべてのワークフロー SQL 操作を実行するわけではなく、書き込み容量も検証しません。データベース障害中は `/api/ready` が全ノードで正しく失敗します。ロードバランサーは、古い「最後に正常だった」一覧に戻るのではなく、この全ノード停止状態を許容しなければなりません（MUST）。
- チェック間隔は 5～10 秒、除外のしきい値は連続 2～3 回の失敗にします。
- スティッキーセッションを必須にしないでください。小規模クラスターのスモークテストは、外部 Worker が `server-a` でポーリングし `server-b` で完了できることを示しています。

基盤の復旧後に推奨する確認手順は、少なくとも一つのノードで `/api/ready` が 200 を返すのを待ち、管理者トークンを使ってロードバランサー経由で `/api/cluster/info` を取得してビルド識別情報を確認し、負荷分散エンドポイント経由で試験用 Worker の `POST /api/worker/register` を送り、その後に外部トラフィックを再開することです。

### 正確な成果物でリハーサルする {#run-the-exact-artifact-rehearsal}

Server リポジトリのネイティブリハーサルは、チェックアウトから製品コードをビルドせずに障害マトリクスを検証します。その Compose トポロジーは、MySQL データベース上で nginx エンドポイントの背後に二つのネイティブ API ノードを実行します。ランナーと Compose トポロジーはサーバーイメージと同じリリースタグのものでなければなりません。移動するデフォルトブランチのチェックアウトと任意のイメージを組み合わせないでください。Docker Engine、Docker Compose v2、Docker Buildx、Python 3.11 以降、`gh attestation verify` に対応した GitHub CLI、公開レジストリへのアクセスがあるクリーンなホストで、次を実行します。

<!-- docs-example id="single-region-failover-exact-release" -->
```bash
export DW_SERVER_RELEASE=%%artifact.serverGitTag%%
git clone --depth 1 --single-branch --branch "$DW_SERVER_RELEASE" \
  https://github.com/durable-workflow/server.git "server-$DW_SERVER_RELEASE"
cd "server-$DW_SERVER_RELEASE"
export DW_SERVER_IMAGE="durableworkflow/server:%%artifact.serverVersion%%"
scripts/conformance/single-region-failover-published-artifacts.sh \
  --result-dir ./failover-result
```

ランナーは具体的な公開サーバータグまたはダイジェストを要求し、イメージの署名付き来歴をリリースタグに照らして検証し、補助イメージをすべて取得し、すべての実行時イメージをリポジトリダイジェストに解決します。Compose の build セクション、製品ソースのバインドマウント、ローカルまたは移動するサーバー参照、PHP Server 2.x のイメージは拒否されます。

生成される `single-region-failover-result.json` は `durable-workflow.v2.single-region-failover.result` スキーマを使います。成果物とツールの正確なバージョン、正規化したトポロジー、準備状態の遷移、測定した復旧時間と境界判定、ワークフロー・実行・タスク・スケジュールの識別情報、そしてノード間の完了、API ノードの喪失、データベースの中断、Worker リースの喪失、全 API ノード再起動をまたぐスケジュールの継続性についての重複・欠落の検査を記録します。

結果が公開イメージに対するエンジンから見た中断と復旧を検証するのは、上記のリリース証拠ゲートを通過した場合だけです。失敗、部分的、またはランナーがブロックした結果は診断用の証拠であり、検証ではありません。基準結果が合格しても、ローカル MySQL コンテナの再起動がクラウドプロバイダーの昇格メカニズムの証拠になるわけではありません。マネージドサービスの HA を主張する前に、昇格、隔離、RPO、経過時間についてのプロバイダー側の証拠を基準結果とあわせて保管してください。

### 復旧パケットへの追加 {#recovery-packet-additions}

この契約を主張する小規模クラスターまたは Helm のデプロイは、（[Operator Operating Envelope](/docs/operator-operating-envelope) に従う）復旧パケットに、イベントの種類ごとのリハーサル証拠を追加しなければなりません（MUST）。

- 確定済み書き込みを失わず、上記の上限付き復旧時間内に完了したマネージド DB のフェイルオーバー
- 設定した準備状態の間隔内にロードバランサーが吸収し、確定済み書き込みを失わなかった API ノードの喪失
- リースの期限切れまで永続的な実行を保持し、設定した修復境界の後に再クレームし、ちょうど一回で完了した Worker の喪失
- スケジュールの二重発火がなく、どのスケジュールも `next_fire_at` から 1 周期を超えて未評価のままにならなかった全 API ノードの再起動

リリース証拠ゲートが閉じている間は、自前のリハーサルが合格しても、すべてのデプロイはサポート主導のままです。すべてのフェーズが合格した公開結果がゲートを開いた後でも、デプロイがこの契約のもとでセルフサービスになるのは、環境固有のリハーサル証拠を運用者の復旧パケットに記録し、Operator Operating Envelope が公開する周期で更新している場合だけです。

### 未対応 HA 主張との境界 {#boundary-against-unsupported-ha-claims}

単一リージョン HA 契約は意図的に限定されています。次の項目は**対象外**で、引き続きサポート主導の設計が必要です。トポロジー自体が製品リスクの一部だからです。

- 複数ライターのアクティブ/アクティブ DB トポロジー
- セルフホストのトポロジーにおけるアクティブ/パッシブのマルチリージョンと、自動または無人のリージョンフェイルオーバー（評価の指針は[次の節](#activepassive-multi-region)にあります）
- リージョン間の同期 DB レプリケーション（RPO=0）
- エンジンがルーティング軸として強制する、リージョン固定のタスクキュー
- 公開チャートのパッケージング契約を超える、プロバイダー固有のマネージド Kubernetes 検証
- 上記の上限付き復旧時間を超える、「ファイブナイン」や「ダウンタイムゼロ」のような包括的 SLA

この契約は*名前の付いたイベントでの上限付き復旧*であり、運用者のデータベース、ネットワーク、オーケストレーターの選択に依存する可用性の約束ではありません。セルフホストのデプロイに関するマーケティングや SLA の表現は、専用の検証なしにこの線を越えてはなりません（MUST NOT）。

## アクティブ/パッシブのマルチリージョン {#activepassive-multi-region}

アクティブ/パッシブのマルチリージョンは**サポート主導の評価ガイド**であり、サポート対象の運用範囲内で実証されたセルフサービス契約ではありません。この節は、本番で依存する前に、候補アーキテクチャをレビューし、サポートとともに環境固有のリハーサルを準備するために使ってください。各リージョンは引き続き文書化された単一ノード、小規模クラスター、Helm チャートの経路から始めますが、これらの単一リージョン契約は、リージョン間のレプリケーション、フェイルオーバー、フェイルバック、RPO、RTO、スプリットブレインの動作を確立するものではありません。より詳しい設計資料（データの権限、レプリケーションの前提、namespace・タスクキュー・Worker の動作、フェイルオーバーとフェイルバックの Runbook、隔離、一貫性と遅延のトレードオフ）は、workflow ライブラリの [`docs/deployment/multi-region.md`](https://github.com/durable-workflow/workflow/blob/main/docs/deployment/multi-region.md) とスタンドアロンサーバーの [`docs/multi-region-validation.md`](https://github.com/durable-workflow/server/blob/main/docs/multi-region-validation.md) にあります。ネイティブのマルチリージョンリハーサルはまだ公開されていません。

評価する候補構成:

- 検証済みの単一ノードまたは小規模クラスター契約を実行する**アクティブリージョン**。ロードバランサーの背後のネイティブ Server レプリカ、書き込み可能な永続データベースとしての共有外部 MySQL または PostgreSQL、共有ペイロードボリューム、外部 Worker で構成します。
- ワークフローデータベースとペイロードボリュームを非同期にレプリケートしたスタンバイを持ち、稼働中の Server がなく、昇格まで停止したままの Server と Worker のコンテナを 0 個以上準備した**スタンバイリージョン**。
- 運用者が明示的に行う**リージョンフェイルオーバー**。障害リージョンへの書き込みトラフィックを止め、公開 RPO に対するレプリケーションの状態を確認し、スタンバイデータベースを昇格させ、リリースが必要とする `schema-upgrade` を新しいプライマリで実行し、新しいアクティブリージョンで Server レプリカを起動し、Worker のエンドポイントを切り替え、外部トラフィックを切り替え、派生プロジェクションを再構築します。リージョン間の自動切り替えはありません。
- 元のリージョンが復旧したら同じ手順を逆向きに実行する**フェイルバック**。復旧したプライマリは、スタンバイとして再接続する前に隔離します（書き込みユーザーの取り消し、`read_only=on` での降格、レプリケーションの切断、既知の正常なスナップショットからの復元）。

データの権限とレプリケーションの前提:

- ワークフローデータベースは唯一の永続的な信頼できる情報源で、リージョンに結び付いています。どの時点でも書き込むリージョンはちょうど一つです。スタンバイリージョンのデータベースは昇格までリードレプリカです。目標復旧時点（RPO）は非同期レプリケーションの遅延、目標復旧時間（RTO）は運用者の Runbook の実行時間です。
- 外部ペイロードオブジェクトはリージョンのペイロードボリュームにあります。データベースと一緒にレプリケートし、昇格後に欠けているペイロードオブジェクトは RPO 内のデータ損失として扱います。
- 可視性はアクティブリージョンのデータベースから提供されます。先に昇格し、その後に読み取ります。

namespace、タスクキュー、Worker 登録の動作:

- namespace とタスクキューはワークフローデータベースに保存され、最後にレプリケートされたコミットの状態のまま昇格後も維持されます。エンジンはこれらをリージョンで分割しません。
- 新しいアクティブリージョンの Worker は、昇格後にローカルの API エンドポイントへ登録します。障害リージョンからの既存の登録はデータベースに残り、通常の Worker 期限切れの経路で失効します。
- ビルド ID のロールアウトとデプロイのライフサイクル状態はワークフローデータベースにあるため、フェイルオーバー後も維持されます。

平常時の一貫性と遅延のトレードオフ:

- ワークフローの開始、シグナル、更新はアクティブリージョンのデータベースにコミットされます。遅延はそのリージョンのコミット遅延で、フェイルオーバー中に権限を外している間は拒否されます。
- ワークフローとアクティビティのタスク配信は、アクティブリージョン内で単一リージョン契約に従います。
- スケジュールはアクティブリージョンの Server レプリカから発火し、稼働中のレプリカがない間は停止します。昇格後は永続的なスケジュール行から発火を再開します。
- 可視性の読み取りが read-after-write になるのはアクティブリージョン内だけです。エンジンはリージョン間の read-your-writes や RPO=0 を提供しません。

災害復旧の境界は明示されています。この候補設計はバックアップや証拠の代わりにはなりません。[Operator Operating Envelope](/docs/operator-operating-envelope) に記載された復旧パケットは引き続き必須で、レプリケーション遅延の SLO、昇格 Runbook の所要時間、最後に成功したフェイルオーバーリハーサルの日付、復旧したプライマリの隔離手順を加えます。

セルフホストのデプロイでは、アクティブ/パッシブとアクティブ/アクティブのマルチリージョン、自動リージョンフェイルオーバー、リージョン間の同期レプリケーション（RPO=0）、リージョン間のアクティブな可視性、エンジンが強制するルーティング軸としてのリージョン固定タスクキューは、トポロジー自体が製品リスクの一部であるため、引き続き[サポート主導](/docs/support)です。

## 準備状態の契約 {#readiness-contract}

ヘルスと準備状態の両方を使います。

- `GET /api/health`: HTTP を提供。
- `GET /api/ready`: DB 接続、マイグレーション、既定名前空間など設定された依存チェックを報告。すべてのワークフロー SQL 操作や書き込み余力を証明するものではありません。
- `GET /api/cluster/info`: 認証済みクライアントがビルド、両プロトコル、コーデック、機能を検出可能。
- `POST /api/worker/register`: 期待名前空間・キューへ認証可能。

`/api/health` だけでトラフィックを切り替えないでください。
