---
title: "ランタイム間でワークロードを移す"
description: "既存の実行をドレインし、セルフホスト Server のデプロイ間で新規開始を移します。"
tags:
  - migration
  - operations
  - polyglot
---

# ランタイム間でワークロードを移す {#moving-between-runtimes}

既存の実行は移行元で完了させ、新規開始を移行先に送ります。この手順は独立した Server 間の移行を対象とします。履歴のエクスポートは証跡の保存であり、Server で開始した実行を稼働状態のまま転送する機能ではありません。対応する [embedded v2 インポート](../laravel-adoption.md#from-embedded-v2)は、条件を満たす embedded の移行元だけを受け付けます。

## 移行先を選ぶ {#paths}

| 移行 | 移行先の準備 |
| --- | --- |
| セルフホスト Server から別のセルフホスト Server | 独自の正本データベース、ペイロードストレージ、認証情報で移行先をデプロイします。[デプロイガイド](../deployment.md)に従ってください。 |
| PHP Server 2.x から現在の Server | [PHP Server 2.x から移行する](#php-server-2)。 |

## PHP Server 2.x から移行する {#php-server-2}

PHP Server 2.x は 2.11.8 で終了し、セキュリティ修正はありません。イメージには既知の脆弱性がある Laravel のバージョンが含まれています。移行が済むまでは、手前で `/storage/*` へのリクエストをすべて遮断し、[セキュリティ通知](https://github.com/durable-workflow/server/blob/3f21b754418ffea5e786f2bd48481a35c92ab1a2/docs/security/retired-php-server-2026-11-13.md)を読んでください。

方法は二つあります。

- **自然に終わらせる。** 現在の Server を並べて起動し、新しいワークフローをそちらへ送り、最後の実行が終わったら古い Server を停止します。このページの残りで、この方法を説明します。
- **データベースを引き継ぐ。** Server 3.75.1 の `upgrade-takeover` が PHP Server 2.11.8 のデータベースを引き継ぎ、残りは現在の Server の `schema-upgrade` が行います。SQLite、MySQL 8.0、PostgreSQL 17 に対応します。バックアップの復元以外に戻す方法はないため、先にすべての PHP プロセスを停止してバックアップを取ってください。まずコピーでリハーサルします。コマンドと、拒否される条件の一覧は[引き継ぎガイド](%%artifact.serverTakeoverRunbookUrl%%)にあります。

現在の Server には Redis、キュー Worker、スケジューラー、ブートストラップコマンドがなく、HMAC 署名も受け付けません。代わりに、クライアントと Worker に[トークン](./server.md#authentication)を設定してください。

### 起動を止める Server 2.x の設定 {#settings-that-stop-the-start}

現在の Server を起動する前に、次の設定を環境から外してください。いずれかに既定値以外の値があると、Server はその設定名を示して起動を拒否します。受け付ける値の一覧は [Server リファレンス](https://github.com/durable-workflow/server/blob/main/docs/server-reference.md#settings-native-refuses)にあります。

| 分野 | 設定 |
| --- | --- |
| プロセスのロール | `DW_MODE`、`DW_SERVER_PROCESS_CLASS`、`DW_SERVER_TOPOLOGY_SHAPE`、`DW_TASK_DISPATCH_MODE`、`DW_V2_MULTI_NODE` |
| 認証 | `DW_AUTH_DRIVER=signature`、`DW_AUTH_PROVIDER`、`DW_PRINCIPAL_TOKENS`、`DW_AUTH_BACKWARD_COMPATIBLE=false`、`DW_TRUST_FORWARDED_ATTRIBUTION_HEADERS` |
| 名前空間とプロトコル | `DW_DEFAULT_NAMESPACE`、`DW_WORKER_PROTOCOL_VERSION` |
| アクティビティハンドラーのマッピング | `DW_EXTERNAL_EXECUTOR_CONFIG_PATH`、`DW_EXTERNAL_EXECUTOR_CONFIG_OVERLAY` |
| タスクの上限 | `DW_WORKFLOW_TASK_MAX_*`、`DW_ACTIVITY_TASK_MAX_*`、`DW_TASK_QUEUE_ADMISSION_OVERRIDES`、`DW_QUERY_TASK_MAX_PENDING_PER_QUEUE` |
| 名前空間の上限 | `DW_NAMESPACE_MAX_*`、`DW_NAMESPACE_HARD_MAX_*`、`DW_NAMESPACE_ADMISSION_OVERRIDES`、`DW_NAMESPACE_DURABLE_*` |
| サービスの上限 | `DW_SERVICE_BOUNDARY_*`、`DW_MAX_NEXUS_OPERATIONS_PER_CALLER`、`DW_MAX_OPERATION_NAME_LENGTH` |
| ストレージ | `DW_EXTERNAL_PAYLOAD_S3_BUCKET`、`DW_STORAGE_CONNECTION`、`DW_SERIALIZER`、`DW_V2_LEGACY_SCHEDULE_STORAGE_TIMEZONE`、`DW_WORKFLOW_MEMO_MIGRATION_RECOVERY` |
| Worker の互換性 | `DW_V2_NAMESPACE`、`DW_V2_CURRENT_COMPATIBILITY`、`DW_V2_SUPPORTED_COMPATIBILITIES`、`DW_V2_COMPATIBILITY_*`、`DW_V2_PIN_TO_RECORDED_FINGERPRINT`、`DW_V2_FLEET_VALIDATION_MODE` |
| エンジンとメトリクス | `DW_V1_ENABLED`、`DW_V2_LIMIT_COMMAND_BATCH_SIZE`、`DW_V2_TASK_REPAIR_REDISPATCH_AFTER_SECONDS`、`DW_V2_TASK_REPAIR_SCAN_LIMIT`、`DW_V2_TASK_REPAIR_FAILURE_BACKOFF_MAX_SECONDS`、`DW_METRICS_PROMETHEUS_*`、`DW_METRICS_WORKFLOW_TASK_FAILURE_TYPE_LIMIT`、`DW_EXPOSE_PACKAGE_PROVENANCE` |

### PHP Server 2.x のマッピングを移行する {#moving-a-php-server-2x-mapping}

ネイティブ Server を起動する前に、`DW_EXTERNAL_EXECUTOR_CONFIG_PATH` と `DW_EXTERNAL_EXECUTOR_CONFIG_OVERLAY` の設定を外してください。HTTPS エンドポイントを使い続けるには、サービス呼び出しのキャリアへ移します。

- キャリアをキャリアファイルにコピーします。キャリアと `auth_refs` は `durable-workflow.external-executor.config` と同じフィールド名を使います。キャリアファイルには `defaults`、`mappings`、オーバーレイがないため、`namespaces` を追加し、`auth_ref` はキャリア自体に設定します。
- `env`、`token_file`、`hmac_sha256` のいずれかの認証参照を使います。ネイティブ Server は `profile`、`mtls`、`signed_headers` を拒否します。
- 以前のマッピングごとにサービス操作を公開します。マッピングの `handler` を操作の `handler_binding` に入れ、ワークフローではアクティビティをスケジュールする代わりにその操作を呼び出します。

エンドポイントは引き続き `external-task-input` エンベロープを受け取り、`external-task-result` エンベロープを返します。

### Helm リリースを移行する {#moving-a-helm-release}

PHP Server 2.x を `runtime: php` で実行できる最後のチャートは 5.12.0 です。まずチャート 5.x でリリースを現在の Server に移し、その後チャート 6 へアップグレードしてください。

## 両方のランタイムを準備する {#prepare}

移行元のエンドポイント、名前空間、ワークフローのインスタンス ID と実行 ID、タスクキュー、ワークフロー型とアクティビティ型、ペイロードストアへの依存をすべて記録します。セルフホストのストレージについては、テスト済みの復旧手段を維持してください。移行先の実際のリリースと機能、ロール別の認証情報、Worker の登録と通知された型を確認します。

## 新規開始を小さな単位で切り替える {#cutover}

1. 移行元と並行して移行先とワーカーを起動します。一意の ID を持つカナリア実行で、代表的なアクティビティと結果まで完了させます。実際の業務に影響しないよう副作用を隔離してください。
2. アプリケーション呼び出し、スケジュール、webhook/bridge アダプター、サービス呼び出しなど、開始元をすべて把握します。ワークフローの1系統について切り替え時点を決めます。スケジュールの一時停止と移行先への登録を調整し、同じ予定を両方のランタイムで開始しないようにします。
3. その系統の新規開始を移行先に送ります。各ワークフローを受理したエンドポイントと名前空間をアプリケーション側で記録します。別のランタイムで同じ業務キーを使っても、ランタイム間の重複排除にはなりません。
4. シグナル、承認、更新、クエリ、キャンセル、結果と履歴の読み取りは、実行を所有するランタイムに送り続けます。移行元のワーカー、キュー、タイマー、認証情報、ペイロードへのアクセスを維持します。クライアントの URL を変えても、受理済みの処理やアクティビティのリースは移りません。
5. 次の系統に進む前に結果と失敗を確認します。通信の問題で開始結果が不明な場合は、別のランタイムへ送信する前に元のランタイムで結果を確認します。終端状態にならない長期間の実行は、ドレインできていません。

## 廃止する前に証跡を保存する {#preserve-evidence}

必要な継続実行すべて、元のペイロードバイト列、コーデックを含め、保持する必要がある履歴をエクスポートします。互換性のある読み取り側で完全性と整合性を確認し、正確な生成側の識別情報を保存します。[履歴エクスポートとリプレイのガイド](../testing.md#service-sdk-replay)で、それぞれの確認を説明しています。監査用エクスポートによって、Server の実行を稼働状態でインポートできるようにはなりません。

エクスポートは、ワークフローを実行したシステムから取得します。チェックでエクスポートが拒否されても、受け入れさせるために数値やチェックサムを書き換えないでください。必要な証跡が手に入らない、または検証できない間は、正本である移行元を破棄しないでください。

## 移行元は最後に廃止する {#retire-source}

対象の名前空間すべてと一覧の全ページを確認し、移行元が所有する非終端の実行が残っていないことを確かめます。待機中の親子や、残った開始元が作る実行も対象です。正常なエンドポイント、空の最初のページ、取得不能なメトリクスだけでは、未完了の処理がない証明にはなりません。呼び出し元、コールバック、ワーカーに依存が残っておらず、必要なアーカイブを読めることを確認してください。

デプロビジョニングは、稼働中のランタイムデータと認証情報を削除します。一時停止と再開ではありません。

## 実行を移さずルーティングを戻す {#rollback}

今後の新規開始を戻す場合は、正常で互換性のある移行元だけを使います。移行先がすでに受理した実行は引き続き移行先が所有し、終端状態になるまでそのワーカーとコマンドのルーティングが必要です。両方の所有記録を保ち、重複した開始を防いでください。新しく受理した状態に古い移行元のストレージを上書きしたり、同じ実行の2つ目の稼働コピーを再開したりしてはいけません。
