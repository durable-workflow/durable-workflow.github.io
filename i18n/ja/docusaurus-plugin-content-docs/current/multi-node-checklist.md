---
sidebar_position: 13.5
title: 複数ノード構成のチェックリスト
description: Durable Workflow Server を 2 ノード以上で動かす前に確認すること。ペイロード用の共有ボリューム、スケジュールのスループット、ノードごとの制限などをまとめています。
tags:
  - server
  - deployment
  - operations
---

# 複数ノード構成のチェックリスト {#multi-node-checklist}

2 台目の Server ノードを動かす前に、このページを読んでください。ノードを増やすと、1 台が
停止しても API を提供し続けられます。スケジュールの開始が速くなることはありません。また、
すべてのノードからアクセスできるペイロード用ボリュームが一つ必要です。

1 台のノードで足りる場合は、[単一ノード構成](./deployment.md#single-node-production)のまま
使ってください。

## ノードを追加する前に {#before-you-add-a-node}

| 確認項目 | 満たさない場合 | 参照先 |
| --- | --- | --- |
| すべてのノードが、一つの外部 MySQL または PostgreSQL データベースを使っている。 | SQLite で動かせるのは 1 ノードだけです。 | [小規模クラスター](./deployment.md#small-clustered-deployments) |
| すべてのノードが、同じボリュームを `/app/storage` にマウントしている。 | 別のノードが保存した外部ペイロードを読み取れません。 | [ボリュームの確認](#check-the-payload-volume) |
| すべてのノードで、`DW_AUTH_TOKEN`、ロール別トークン、`DW_SERVER_KEY` が同じである。 | あるノードで使えるトークンが、別のノードでは失敗します。Server キーが異なると、あるノードがスケジュールの一覧に対して発行したページトークンを、別のノードが拒否します。 | [トークン](./polyglot/server-config-reference.md#authentication)、[Server キー](./polyglot/server-config-reference.md#server-identity-and-mode) |
| 各ノードに固有の `DW_SERVER_ID` がある。既定値はホスト名です。 | どのノードが応答したかを区別できません。 | [Server の設定](./polyglot/server-config-reference.md#server-identity-and-mode) |
| データベースが、アップグレード中に同時に動くノードも含めて、1 ノードあたり 4 接続を許可している。 | アップグレード中にノードがデータベースに接続できなくなります。 | [接続の予算](./deployment.md#sql-connection-budgets) |
| ロードバランサーが `GET /api/ready` を確認し、ロングポーリングを許容している。スティッキーセッションは不要です。 | データベースに接続できなくなったノードにトラフィックが届くか、待機中のポーリングが途中で切断されます。 | [ポーリングのタイムアウト](./deployment.md#worker-long-poll-timeout-budgets) |
| データベースのスキーマを変更するリリースへの対応を計画している。 | そうしたアップグレードではすべてのノードを停止するため、ノードを増やしてもダウンタイムは避けられません。 | [ローリングアップグレード](./rolling-upgrades.md) |

## ペイロード用ボリュームを確認する {#check-the-payload-volume}

Server は[外部ペイロード](./features/external-payload-storage.md)をファイルとして保存します。
ストレージドライバーは `local` だけです。Worker はロードバランサーを通じてどのノードにも
接続する可能性があるため、すべてのノードから同じファイルが見えなければなりません。使用する
プラットフォームでノード間のボリューム共有ができない場合は、1 ノードで動かしてください。

`dw storage:test` ではこれを確認できません。このコマンドがテストするのは応答したノードだけなので、
各ノードが別々のボリュームを使っていても、すべてのノードで成功します。一つのノードでファイルを
書き込み、ほかの各ノードでそのファイルを探してください。

```bash
docker exec server-a touch /app/storage/shared-check
docker exec server-b ls /app/storage/shared-check
docker exec server-a rm /app/storage/shared-check
```

2 番目のコマンドがファイルは存在しないと報告した場合、それらのノードはボリュームを共有して
いません。名前空間のストレージポリシーが `--uri` で別のディレクトリを指定している場合は、その
ディレクトリも確認してください。

共有ボリュームがないと、あるノードが保存したペイロードを別のノード経由で取得できません。別の
ノードは、`404` と `external_payload_not_found`、または `409` と
`external_payload_storage_binding_unavailable` を返します。

Kubernetes では、[Helm チャート](./deployment.md#helm-chart-for-kubernetes)は
`native.storage.existingClaim` を設定するまで、複数のレプリカでの実行を拒否します。指定する
PersistentVolumeClaim は `ReadWriteMany` アクセスを許可している必要があります。

## ノードを増やしても速くならないもの {#what-more-nodes-dont-speed-up}

**スケジュール**：すべてのノードが期限の来たスケジュールを探しますが、開始できるのは一度に
1 ノードだけです。Server 3.73.0 と PostgreSQL 17 を使った当社のテストでは、1 ノードで毎秒約 90 件、
3 ノードでは合計で毎秒約 54 件のスケジュールを開始しました。その場合も、各スケジュールは
発生回ごとに 1 回開始されました。多くのスケジュールの期限が同時に来る場合は、時刻をずらして
ください。[パスサイズとバースト](./features/schedules.md#pass-size-and-bursts)を参照して
ください。

**タイマー**：各ノードは、タイマーとスケジュールを同じループで処理します。ノードが期限の来た
多数のスケジュールを処理している間、そのノードが発火させるはずのタイマーは待たされます。

**Worker の起床**：新しい作業が届いたノードをポーリングしている Worker は、その作業をすぐに
受け取ります。それ以外のノードでは、ポーリングは次にデータベースを読み取るときに作業を
見つけます。通常は 250 ms 以内です。

## 各ノードが個別に数えるもの {#what-each-node-counts-for-itself}

次の制限はノード間で共有されないため、クラスター全体の合計はノード数に応じて増えます。

- **待機中のポーリング**：`DW_WORKER_LONG_POLL_MAX_CONCURRENT` と
  `DW_QUERY_TASK_POLL_MAX_CONCURRENT` は、1 ノードに対する制限です。
- **認証の失敗**：各ノードは、一つのクライアントアドレスからの失敗を数え、1 分間に 30 回に
  達すると、その後は `429` を返します。回数は `DW_AUTH_FAILURE_LIMIT` で変更できます。
  ロードバランサーの背後で動かす場合は、`DW_TRUSTED_PROXIES` にそのアドレスを設定してください。
  設定しないと、ノードからはロードバランサーしか見えないため、すべてのクライアントの失敗が
  まとめて数えられます。

## Server 全体で共有されるもの {#what-the-whole-server-shares}

ノードの数にかかわらず、一つのワークフロー ID は Server 全体で一つの名前空間に属します。別の
名前空間がすでにその ID を使っている場合、開始は `workflow_id_reserved_in_namespace` で拒否
されます。複数のチームで一つの Server を共有する場合は、チームごとに異なる接頭辞を ID に付けて
ください。
[呼び出し元が指定する ID の選び方](./defining-workflows/starting-workflows.md#choosing-a-caller-supplied-id)を
参照してください。

## 関連項目 {#see-also}

- [小規模クラスター](./deployment.md#small-clustered-deployments)
- [Server の対応機能を調べる](./polyglot/discover-server-support.md)
- [監視](./monitoring.md)
