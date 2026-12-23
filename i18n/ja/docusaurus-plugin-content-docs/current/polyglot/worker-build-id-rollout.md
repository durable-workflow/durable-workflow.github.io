---
title: 停止せずに Worker と Server をデプロイする
description: ワークフローが開いている間に Worker と Server を順に置き換え、ビルド ID で古い実行を古い Worker のコードに残し、問題があれば元に戻します。
tags:
  - deployment
  - upgrades
  - workers
  - operations
keywords:
  - ローリングアップグレード
  - ビルド ID
  - ロールバック
  - Worker のドレイン
---

# 停止せずに Worker と Server をデプロイする {#worker-build-id-rollout}

ワークフローは何日も開いていることがあるため、古いコードで始まったものが常に残っています。その終了を待つ必要はありません。Worker と Server は別々に置き換えます。新しい Worker が新しいバージョンの SDK を使う場合は、[先に Server をアップグレードしてください](../compatibility.md#runtime-protocol-compatibility)。

## Worker を置き換える {#replace-workers}

必要な手順は、変更の内容によって決まります。

| 新しいコードは | 対処 |
| --- | --- |
| 古いコードの実行を続けられる | Worker を順に置き換えます |
| 続けられない | 古い実行が古い Worker に残るように、[各バージョンにビルド ID を付けます](#build-ids) |

**どうすれば分かりますか？** デプロイする前に、記録した実行を新しいコードでリプレイします。[記録した実行で変更をテストする](../features/versioning.md#test)を参照してください。[バージョンマーカー](../features/versioning.md)を付けた変更なら古い実行を続けられるので、ビルド ID は必要ありません。

続けられる場合の手順：

1. 古い Worker と並べて、新しいコードの Worker を起動します。
2. 古い Worker を SIGTERM で順に止めます。SDK は新しいタスクを受け取らず、実行中のタスクを終わらせます。
3. 古い実行が続いていることを確認します。ブロックされている場合は、`dw debug workflow <workflow-id>` と Waterline にリプレイの失敗が表示されます。

Worker が時間内に終えられなかったものは、別の Worker が引き継ぎます。アクティビティが再び実行されるのは、[リトライポリシー](../defining-workflows/activities.md#options)が次の試行を許す場合だけです。

## 古い実行を古い Worker に残す {#build-ids}

各バージョンの Worker に、たとえばリリース名をビルド ID として付けます。すると実行は、リトライや子ワークフローも含めて、始まったときのビルドに留まります。

| SDK | 設定 |
| --- | --- |
| Go | `worker.Config` の `BuildID` |
| PHP | `Worker` の `buildId` |
| Python | `Worker` の `build_id` |
| Rust | `Worker` の `.build_id()` |
| TypeScript | `Worker` の `buildId` |

新しいバージョンは次のようにデプロイします。

1. **新しい Worker を起動します。** 古いものと並べて、新しいビルド ID を付けます。両方が見えることを確認します。

   ```bash
   dw task-queue:build-ids orders
   ```

2. **新しい実行を新しいビルドに送ります。**

   ```bash
   dw task-queue:promote orders --build-id orders-v2
   ```

3. **古い実行が終わるまで、古い Worker を動かしておきます。** まだ必要とするものがあるかを Server に確認します。待っているだけの実行も数えられます。

   ```bash
   dw task-queue:retirement orders --build-id orders-v1
   ```

4. 何も残っていなければ、**古いビルドを廃止し**、その後で Worker を止めます。ビルドを必要とする実行がある間、Server は廃止を拒否します。

   ```bash
   dw task-queue:retire orders --build-id orders-v1
   ```

手順 2 を省かないでください。複数のビルドがアクティブで、どれも選ばれていない場合、新しい実行にはビルド ID が付かず、どの Worker でも受け取れます。Server は、実行の一定の割合だけをあるビルドに送ることはできません。少数の実行でビルドを試すには、専用のタスクキューを使ってください。

### ビルド ID のない Worker {#first-cutover-unversioned-to-versioned}

ビルド ID なしで始まった実行は、どの Worker にも結び付いていません。新しい Worker もその実行を受け取り、リプレイできなければ実行はブロックされます。そのため、まず今動いているコードにビルド ID を付けます。

1. 同じコードとビルド ID `orders-v1` で Worker を起動し、新しい実行をそのビルドに送り、ビルド ID のない Worker を止めます。
2. それ以前の実行が終わるのを待つか、次のバージョンが[それらを続けられる](../features/versioning.md)ようにします。`--build-id orders-v1` の代わりに `--unversioned` を指定すると、該当する実行を確認できます。

   ```bash
   dw task-queue:retirement orders --unversioned
   ```

3. それ以降は、上の手順に従います。

### 終わらないワークフロー {#move-a-chain-at-its-next-continuation}

[continue-as-new](../features/continue-as-new.md) で続くワークフローも、古いビルドに留まります。その時点で選択中のビルドに移すには、continue-as-new の呼び出しで指定します。新しいコードは、古いコードが渡す引数を理解できなければなりません。

## 古い Worker に戻す {#roll-back-a-bad-build}

1. 古い Worker がもう動いていなければ、再び起動します。
2. 新しい実行を古い Worker に送り、問題のあるビルドを止めます。

   ```bash
   dw task-queue:promote orders --build-id orders-v1
   dw task-queue:drain orders --build-id orders-v2
   ```

3. 問題のあるビルドで始まった実行は、そこに留まって待ちます。コードを直し、同じビルド ID でデプロイして、`dw task-queue:resume orders --build-id orders-v2` で停止を解除します。または、それらの実行をキャンセルします。

`drain` は緊急停止です。このビルドの Worker はすぐにタスクを受け取れなくなり、ほかの Worker が引き継ぐこともありません。通常のデプロイでは使わないでください。

ビルド ID を使っていない場合は、古い Worker を起動し、新しい Worker を止めます。すでに新しいステップを行った実行は、正しいコードに戻るまで[ブロックされます](../features/versioning.md#blocked-run)。戻すと自動的に再開します。

## Server を置き換える {#replace-servers}

ロードバランサーの後ろにある 2 台以上の Server と、一つの MySQL または PostgreSQL データベースが必要です。**先にリリースノートを読んでください。** 新しいデータベーススキーマが告知されている場合は、アップグレードのためにすべての Server を止める必要があります。[Server をアップグレードする](../deployment.md#upgrading)を参照してください。それ以外の場合は、1 台ずつ次の手順を行います。

1. ロードバランサーから外します。
2. 停止し、同じ設定で新しいバージョンを起動します。
3. `GET /api/ready` が 200 を返すまで待ちます。これで、データベーススキーマがこのバージョンに合っていることも確認できます。
4. ロードバランサーに戻します。

Worker は自動的に別の Server に接続します。[Helm チャート](../deployment.md#helm-chart-for-kubernetes)で 2 台以上の Server を動かしている場合、この四つの手順は自動で行われます。

元に戻すには、古いバージョンで同じ手順を行います。新しいスキーマへのアップグレード後は、それができません。アップグレード前のバックアップを復元する必要があります。

## 何かが待っているとき {#pending-workflow-tasks-by-cohort}

`dw task-queue:build-ids <queue>` は、各ビルドを Worker と待機中のタスクとともに一覧表示します。

| 表示 | 意味 | 対処 |
| --- | --- | --- |
| `no_compatible_worker` | Worker のないビルドをタスクが待っています | まったく同じビルド ID の Worker を起動します |
| `draining` | 誰かがこのビルドを止めました | 意図したものでなければ `dw task-queue:resume` を実行します |
| `stale_only` | このビルドの Worker からの報告が途絶えています | Worker プロセスを調べます |
| Server が `native_schema_upgrade_required` と応答する | このバージョンには新しいスキーマが必要です | 古いバージョンに戻し、すべての Server を止めて行うアップグレードを計画します |

どの Worker も受け取れないタスクは、失われるのではなく待機します。ただし、ワークフローの制限時間は進み続けます。

これらのコマンドが使うルートは [API リファレンス](./server-api-reference.md)にあります。
