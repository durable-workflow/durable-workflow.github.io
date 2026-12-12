---
sidebar_position: 15
title: ローリングアップグレード
description: ライブトラフィックを停止せずに、Durable Workflow Server のネイティブレプリカと Worker をセルフサービスで順次アップグレードします。
tags:
  - operations
  - upgrades
  - rollouts
  - rollback
keywords:
  - ローリングアップグレード
  - 順次更新の安全性
  - Worker のドレイン
  - スキーマのフェンシング
  - 準備状態の契約
  - ロールバック手順
---

# ローリングアップグレード {#rolling-upgrades}

## ビルド変更前のリプレイ {#replay-before-changing-builds}

候補を昇格する前に、代表的な実行中および最近終了した履歴を、その候補の正確なアプリケーションコードでリプレイします。ロールバック前には、新しいビルドが書き込んだ履歴を古いアーティファクトでリプレイしてください。[リプレイの判定](./testing.md#replay-before-deployment)に従います。ルーティング先の互換コホートや整合性確認の成功だけでは、リプレイ互換性を証明できません。

デプロイをオフラインにせずにネイティブ Server のレプリカや Worker を置き換えたいときは、ローリングアップグレードを行います。この契約は、[セルフホストのデプロイ](/docs/deployment)ガイドの小規模クラスター構成と Helm チャートを対象とします。ロードバランサーの背後の 2 個以上のネイティブ Server レプリカ、共有の外部 MySQL または PostgreSQL データベース、共有ペイロードボリューム、独立してスケールする Worker で構成します。

このページのすべての保証が満たされる場合、ローリングアップグレードはサポートされます。その範囲外では、デプロイガイドの全停止アップグレードを使ってください。

## ここでいうローリングアップグレード {#what-rolling-upgrade-means-here}

**ローリングアップグレード**は、残りのフリートがトラフィックを処理し続ける間に、プロセスを一つずつドレインしてから停止し、置き換えます。デプロイ全体としてはダウンタイムがゼロになり、新旧のプロセスが共存する重なりの期間は限定されます。

この契約は二種類のプロセスを対象とし、それぞれに独自のロールアウト方針があります。

- **Server レプリカ**: ネイティブ Server のプロセス。各レプリカが HTTP API を提供し、自身のメンテナンス処理を実行するため、別途アップグレードするスケジューラー、キュー Worker、ブートストラッププロセスはありません。
- **Worker**: Worker プレーンをポーリングし、アクティビティとワークフローのタスクを実行する SDK プロセス。

Server レプリカと Worker は独立にアップグレードします。

## 共存できるバージョン差のルール {#compatible-version-skew-rules}

ローリングアップグレードの重なりの期間とは、複数の Server イメージまたは Worker ビルドが稼働している時間です。この期間は、この節のすべてのルールを満たす必要があります。

### サーバーイメージ {#server-image}

- **同じネイティブのマイナー系列のみ。** ネイティブのマイナー系列内のパッチリリースはスキーマを維持するため、そのレプリカは一緒に一つのデータベースを処理できます。リリースノートでスキーマ変更が告知されたリリースには `schema-upgrade` が必要で、すべての Server を停止しなければなりません。そのリリースでは全停止アップグレードを使ってください。レプリカは、スキーマがバイナリと一致しないデータベースを `native_schema_upgrade_required` または `native_schema_newer_than_binary` で拒否します。
- **隣接するコントロールプレーンと Worker プロトコルのバージョン。** 各レプリカは、サポートする `control_plane.version` と `worker_protocol.version` を `GET /api/cluster/info` で公開します。新しいイメージのサポート範囲は、稼働中のすべての旧レプリカの範囲と重なる必要があります。ロールアウト前に範囲を確認し、重ならなければ中止します。
- **同じ設定。** 認証トークン、ペイロードコーデック、データベース接続、ペイロードボリュームを新旧のレプリカで同一に保ちます。

### Worker SDK とビルド識別情報 {#worker-sdk-and-build-identity}

- **Worker はすべてのビルドにラベルを付ける。** ローリングアップグレードに参加し得るすべての Worker は、安定した `build_id` を付けて `POST /api/worker/register` で登録する必要があります。バージョンなしのコホート（`build_id: null`）はロールアウト前の既定値です。最初の移行は [Worker のビルド ID ロールアウトガイド](/docs/polyglot/worker-build-id-rollout)で説明しています。
- **元のルーティングを維持し、変更した定義を検証する。** 実行は、`WorkflowStarted` に記録されたビルドの割り当てとフィンガープリントを保持します。ネイティブ Server は常に、記録された定義を持つ適格な Worker を優先します。そのような Worker が残っていない場合、`workflow_entry_arguments_validation` を持つ代替 Worker が、元の namespace、キュー、型、ビルド、リプレイの保護のもとでクレームできます。SDK は引き続き元の入力を検証し、確定済みのコマンドをリプレイする必要があります。[定義によるルーティング](./polyglot/worker-compatibility-routing.md#definition-fingerprint-evolution)と[エントリーの互換性](./features/versioning.md#service-sdk-entry-safeguard)に従い、新しい経路が検証されるまでロールバック用の成果物を保持してください。

## 共存期間のドレインと受付 {#drain-and-admission-during-the-overlap-window}

Worker の重なりの期間を短く保つため、新しい Worker が参加するにつれて古いコホートをドレインします。[Worker のビルド ID ロールアウト](/docs/polyglot/worker-build-id-rollout)の手順を使います。

```bash
dw task-queue:drain orders-critical --build-id orders-worker-2026-04-21-z9
```

コホートの `drain_intent` は `draining` に変わります。そのビルドの Worker は実行中の作業を終えますが、新しいタスクのクレームはやめます。古い Worker プロセスを停止する前に、コホートの `active_worker_count` と `draining_worker_count` が 0 になるのを待ってください。

必要な互換性に対応する稼働中の Worker がない準備済みタスクは保持され、バックログ指標 `compatibility_blocked_runs` に数えられ、ヘルスチェック `worker_compatibility` が警告を報告します。ルーティングの安全性が黙ってタスク損失になることはなく、ルーティングのドレイン後も少なくとも一回の実行保証が適用されます。

## 準備状態と切り替え {#readiness-and-cutover}

レプリカにトラフィックを流すタイミングは、ライブネスプローブだけでなく準備状態の契約で判断します。

- `GET /api/health` は、プロセスが HTTP を提供していることを示します。
- `GET /api/ready` は、プロセスがデータベースを使え、スキーマがバイナリと一致することを示します。
- `GET /api/cluster/info` は、認証済みクライアントがビルド識別情報、コントロールプレーンのプロトコル、Worker プロトコル、ペイロードコーデック、サーバーの機能を確認できることを示します。
- `POST /api/worker/register` は、Worker が想定した namespace とタスクキューで認証できることを示します。

Server レプリカの切り替え手順:

1. レプリカをロードバランサーのローテーションから外します。
2. 実行中の HTTP リクエストをドレインします。多くのクライアントは接続リセット時に再試行し、長時間の接続（Worker のロングポーリング）は残りのフリートに再接続します。
3. 古いコンテナを停止し、新しいイメージで新しいコンテナを起動します。
4. `GET /api/ready` が 200 を返し、`GET /api/cluster/info` が新しいビルド識別情報を示すまで待ちます。
5. レプリカをローテーションに戻します。

一度に一つのレプリカずつ繰り返します。前のレプリカがローテーションに戻り、問題なくトラフィックを処理するまで、次のレプリカはアップグレードしないでください。Kubernetes では、`maxUnavailable: 0` を使った Helm チャートのローリング更新が同じ順序に従います。

Worker の切り替えはコホート単位です。

1. 新しい `build_id` で新しい Worker コホートを起動します。
2. `dw task-queue:build-ids <queue> --json` で、両方のコホートが `rollout_status: "active"` と 0 以外の `active_worker_count` を報告することを確認します。
3. `dw task-queue:drain` で古いコホートをドレインします。
4. 古いコホートの `active_worker_count` と `draining_worker_count` が 0 になるのを待ちます。
5. 古い Worker プロセスを停止します。

## ロールバック {#rollback}

始める前にロールバックを計画します。

- **レプリカのロールバック。** ネイティブのマイナー系列内ではスキーマが変わらないため、ロールバックはイメージの入れ替えです。同じ切り替え手順で、新しいレプリカを一つずつ以前のイメージに置き換えます。
- **スキーマのロールバック。** スキーマのダウングレードはありません。全停止の `schema-upgrade` の後で元に戻すには、その前に取得したバックアップを復元します。その後に書き込まれた内容はすべて失われます。
- **Worker のロールバック。** 以前ドレインしたコホートを再開し、問題のあるコホートをドレインし、既知の正常なビルドを再びスケールアップします。

  ```bash
  dw task-queue:resume orders-critical --build-id orders-worker-2026-04-21-z9
  dw task-queue:drain  orders-critical --build-id orders-worker-2026-04-22
  ```

  再開すると `drain_intent` と `drained_at` がクリアされ、再開した `build_id` でハートビートを送る Worker は次のポーリングで `active` に戻ります。どちらの呼び出しも冪等です。

## 運用者による検証 {#operator-verification}

ロールアウトの各段階は、ログではなく運用者向けのサーフェスで確認します。

| 質問 | サーフェス |
| --- | --- |
| 新しいレプリカは準備できているか | `GET /api/ready` が 200 を返し、`GET /api/cluster/info` が新しいビルドを報告する。 |
| 互換性は健全か | `GET /api/system/operator-metrics` の `workers.active_workers` と `workers.active_workers_supporting_required` が、必要な互換性マーカーに対応する 0 以外の Worker 数で一致する。 |
| Worker のドレインは進んでいるか | `dw task-queue:build-ids <queue> --json` で、ドレイン中のコホートの `active_worker_count` と `draining_worker_count` が減っている。 |
| ルーティングは安全か | `GET /api/system/operator-metrics` の `backlog.compatibility_blocked_runs` が 0 付近にとどまり、ヘルスチェック `worker_compatibility` が `warning` ではない。 |
| スケジュールは遅れていないか | `GET /api/system/operator-metrics` の `schedules.missed` が 0。 |
| 停滞した実行が溜まっていないか | `GET /api/system/operator-metrics` の `runs.repair_needed` がロールアウト前の基準値付近にとどまる。 |

`dw system:operator-metrics --json` は、同じ運用者指標のスナップショットをコンソールに表示します。サーバー API と CLI は [Operator Operating Envelope](/docs/operator-operating-envelope) に記載されています。

## 失敗モードと対応 {#failure-modes-and-what-to-do}

| 症状 | 考えられる原因 | 対応 |
| --- | --- | --- |
| 新しいレプリカが `native_schema_upgrade_required` で `GET /api/ready` に失敗する | 新しいリリースがスキーマを変更する | そのレプリカを古いイメージに戻し、`schema-upgrade` を伴う全停止アップグレードを計画する。 |
| ロールアウト中にヘルスチェック `worker_compatibility` が `warning` を報告する | 必要な互換性マーカーに対応する稼働中の Worker がない | 対応する `build_id` の Worker を追加で起動する。ロールバックが適切なら、ドレインしたコホートを再開する。 |
| `backlog.compatibility_blocked_runs` が増える | 稼働中のどの Worker もサポートしないマーカーのタスクがキューにある | 上と同じ。タスクは保持され、互換性のある Worker がハートビートを送ると自動的に再配信される。 |
| `dw task-queue:drain` は成功したが Worker がタスクのクレームを続ける | Worker プロセスがドレイン後にハートビートを送っていない | ハートビート 1 周期待つ。コホートが稼働のままなら、ドレインの意図を反映させるため Worker プロセスを再起動する。 |

この一覧にない症状の場合は、ロールアウトを失敗として扱います。新しいプロセスの追加をやめ、起動した新しいコホートをドレインし、以前のビルドを復元してから調査を続けてください。

## 関連リファレンス {#related-references}

- [セルフホストのデプロイ](/docs/deployment): この契約が前提とするデプロイ構成と、全停止のスキーマアップグレード。
- [Worker のビルド ID ロールアウト](/docs/polyglot/worker-build-id-rollout): コホート単位のドレインと再開の呼び出し。
- [Operator Operating Envelope](/docs/operator-operating-envelope): ロールアウトのシグナルとあわせて運用者が参照する、診断、キュー、再構築の契約。
- [サーバー API リファレンス](/docs/polyglot/server-api-reference): ロールアウトの各段階の確認に使う、準備状態、クラスター情報、運用者指標のエンドポイント。
