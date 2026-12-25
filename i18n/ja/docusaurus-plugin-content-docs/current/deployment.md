---
title: 本番環境で Server を運用する
description: 1 台のマシン、複数のマシン、または Kubernetes に本番用の Server をインストールし、トークン、HTTPS、バックアップ、アップグレードを整えます。
tags:
  - deployment
  - operations
  - kubernetes
  - docker
keywords:
  - 本番環境
  - docker compose
  - helm
  - バックアップ
  - アップグレード
---

import Tabs from '@theme/Tabs';
import TabItem from '@theme/TabItem';

# 本番環境で Server を運用する {#self-hosting-deployments}

Server は一つのプログラムと一つのデータベースで構成されます。スケジューラー、キュー、Redis は必要ありません。テーブルは最初の起動時に自動で作成されます。Worker は、Server に接続する別のプログラムです。

どこで動かすかを選びます。

| 環境 | 使うもの |
| --- | --- |
| マシン 1 台 | MySQL を使う [Docker Compose](#single-node-production)。最初はこれが一般的です |
| Kubernetes | [Helm チャート](#helm-chart-for-kubernetes)と自分で用意したデータベース |
| マシン複数台（1 台が止まっても API を維持したい場合） | ロードバランサーの後ろに置いた[複数の Server](#small-clustered-deployments) |

自分のマシンで Server を試すだけなら、[Server のページ](./polyglot/server.md)にもっと短いコマンドがあります。

## データベースを選ぶ {#database}

| データベース | テスト済みのバージョン | 適した用途 |
| --- | --- | --- |
| SQLite | 組み込み | Server 1 台での試用 |
| PostgreSQL | 17 と 18 | 本番環境 |
| MySQL | 8.0 と 8.4 | 本番環境 |
| MariaDB | 10.11 | すでに運用している場合。先に自分の負荷でテストしてください |

提供元がまだ保守しているバージョンを選んでください。TiDB、Vitess、PlanetScale などの分散データベースはテストしていません。

## 1 台のマシン {#single-node-production}

1. Compose ファイルをダウンロードします。

   ```bash
   curl -fsSLO %%artifact.serverComposeUrl%%
   ```

2. 設定を `durable-workflow.prod.env` として、ソース管理の対象外に保存します。`replace` で始まる値は、たとえば `openssl rand -hex 32` の出力にすべて置き換えます。

   ```env
   %%artifact.serverImageEnv%%

   DB_DATABASE=durable_workflow
   DB_USERNAME=workflow
   DB_PASSWORD=replace-with-random-password
   DB_ROOT_PASSWORD=replace-with-random-root-password

   DW_AUTH_TOKEN=replace-with-random-shared-token
   DW_WORKER_TOKEN=replace-with-worker-token
   DW_OPERATOR_TOKEN=replace-with-operator-token
   DW_ADMIN_TOKEN=replace-with-admin-token
   ```

3. 起動します。

   ```bash
   docker compose --env-file durable-workflow.prod.env \
     -f docker-compose.published.yml up -d --wait
   ```

4. 応答することを確認します。

   ```bash
   curl http://localhost:8080/api/ready
   ```

Server は `127.0.0.1:8080` でのみ待ち受け、MySQL には外部から接続できません。ほかの人が使い始める前に、次の二つの節の作業を済ませてください。

## トークンと HTTPS {#security}

- **Server の前に HTTPS のリバースプロキシを置いてください。** Server 自体に HTTPS の機能はありません。プロキシには、Worker の[長いリクエスト](#worker-long-poll-timeout-budgets)に十分な時間を設定します。
- **各プログラムには、必要なトークンだけを渡してください。**

  | トークン | 用途 |
  | --- | --- |
  | `DW_WORKER_TOKEN` | Worker |
  | `DW_OPERATOR_TOKEN` | アプリケーション、`dw`、そしてワークフローの開始、シグナル送信、キャンセルをする人 |
  | `DW_ADMIN_TOKEN` | 名前空間と設定 |
  | `DW_AUTH_TOKEN` | 誰にも渡しません。管理者トークンでできることがすべてできるため、秘密にしてください |

- **データベースが別のマシンにある場合は、接続を暗号化してください。** [データベース TLS](./polyglot/server-config-reference.md#database-tls) を参照してください。
- **引数、結果、エラーメッセージはそのまま保存されます。** 個人データを含む場合は、[SDK で暗号化し](./polyglot/payload-protection.md)、終了したワークフローを[保持する](./retention.md)期間を設定してください。ワークフロー ID と検索属性は暗号化されません。

## バックアップ {#backups}

次の二つを一緒にバックアップします。アップグレードの前と、定期的に行ってください。

- **データベース。** すべてのワークフローが入っています。
- **ボリューム `server_storage`。** `/app/storage` にマウントされています。[大きな値](./features/external-payload-storage.md)をデータベースの外に保存する場合は、ここに入ります。

設定ファイルとイメージのバージョンも、バックアップと一緒に保管してください。すべての手順は[バックアップと復元の手順](https://github.com/durable-workflow/server/blob/main/docs/self-hosted-backup-and-restore.md)にあります。必要になる前に、一度復元を試しておいてください。

## Server をアップグレードする {#upgrading}

現在のバージョンから新しいバージョンまでの、すべての[リリースノート](https://github.com/durable-workflow/server/releases)を読んでください。データベーススキーマが変わるかどうかが書かれています。Server 3.77.1 には[新しい Worker](./compatibility.md#runtime-protocol-compatibility) も必要です。Server 3.79.0 の後は、[Worker もアップグレード](./compatibility.md#after-server-3-79)してください。

**スキーマが変わらない場合：** バックアップを取り、設定の `DW_SERVER_IMAGE` を変更して、次を実行します。

```bash
docker compose --env-file durable-workflow.prod.env \
  -f docker-compose.published.yml up -d --wait
```

Server が複数ある場合は、[1 台ずつ置き換えます](./polyglot/worker-build-id-rollout.md#replace-servers)。

**スキーマが変わる場合：** すべての Server を止める必要があります。

1. データベースは動かしたまま、Server を止めます。

   ```bash
   docker compose --env-file durable-workflow.prod.env \
     -f docker-compose.published.yml stop server
   ```

2. バックアップを取ります。古い Server は新しいスキーマを拒否するため、元に戻す手段はこれだけです。
3. 設定の `DW_SERVER_IMAGE` を変更し、上と同じように Server を起動します。スキーマは Server が自分でアップグレードします。

開いている実行がなければ、途中のバージョンは飛ばせます。3.59.0 より前のバージョンだけは、先に [Server 3.75.1 での手順](https://github.com/durable-workflow/server/blob/main/docs/upgrading.md#from-358-or-older)が必要です。

## 何か月も待つワークフロー {#long-waits}

ワークフローが何週間も何か月も待つ場合は、Server または SDK を新しいマイナーバージョンに上げる前に、古い実行がないか確認してください。

**開いている実行は、次のマイナーバージョンへのアップグレード後も続きます。** たとえば 3.77 から 3.78 です。これはどの SDK でも同じです。二つ前のマイナーバージョンで始まった実行は、エラーで止まることがあります。3.77.1 から 3.77.2 のようなパッチバージョンは数えません。

そこで、前回マイナーバージョンを上げたときより前に始まった実行を探します。その時刻を入れて、Namespace ごとに実行してください。

```bash
dw workflow:list --status=running --query='StartTime < "2026-12-24T18:00:00Z"'
```

一覧が空なら、アップグレードします。空でなければ、方法は二つあります。

- **これらの実行が終わるまで、アップグレードを待ちます。**
- **Continue-as-new で新しい実行に引き継ぎます。** 新しい実行は、いま使っているバージョンが書く新しい履歴を持つため、次のアップグレード後も続きます。

二つ目の方法には、ワークフロー側の準備が必要です。日時とシグナルの、先に来たほうを待つようにし、シグナルが届いたら [Continue-as-new](./features/continue-as-new.md) を行います。引数には日数ではなく日時を渡してください。そのうえで、一覧の実行にシグナルを送ります。

```bash
dw batch:signal renew --manifest=renew.jsonl \
  --query='StartTime < "2026-12-24T18:00:00Z"'
```

最初のコマンドをもう一度実行します。まだ実行が表示される場合は、新しいマニフェストファイルを指定してシグナルを送り直してください。一覧が空になれば、アップグレードできます。

### アップグレード後に実行が止まった場合 {#stopped-after-upgrade}

実行は開いたままで、エラーは Worker のログと [Waterline](./monitoring.md#built-in-waterline) で確認できます。Worker は各ステップを履歴と比較するため、別の経路に進まずに止まります。以前使っていた SDK のバージョンに戻すと、実行は止まったところから続きます。これは、Server がそのバージョンを受け入れる間に限ります。

## Kubernetes {#helm-chart-for-kubernetes}

チャートの外にデータベースが必要です。また、Secret が二つ必要です。一つは `DB_USERNAME` と `DB_PASSWORD`、もう一つは[トークン](#security)用です。

```bash
helm install durable-workflow \
  %%artifact.helmChartRepository%% \
  --version %%artifact.helmChartVersion%% \
  --namespace durable-workflow --create-namespace \
  -f my-values.yaml
```

完全な `my-values.yaml` は[チャートの README](https://github.com/durable-workflow/server/tree/main/k8s/helm/durable-workflow) にあります。次の点を知っておいてください。

- チャート %%artifact.helmChartVersion%% は Server %%artifact.helmChartAppVersion%% をインストールします。二つのバージョン番号は別々です。
- 既定では Server が 1 台動きます。増やす場合、チャートは複数の Pod が使えるボリューム（`ReadWriteMany`）を求めます。
- アップグレードの前に、間にあるすべてのチャートバージョンの[アップグレードノート](%%artifact.helmChartUpgradeUrl%%)を読んでください。スキーマが変わる場合は、Server を 0 台にスケールし、バックアップを取り、`native.schemaUpgrade.enabled=true` を付けてアップグレードします。

### Kubernetes で Worker を動かす {#sdk-workers-on-kubernetes}

Worker は、自分のイメージを使う通常の Deployment です。先に Secret を作成します。

```bash
kubectl -n durable-workflow create secret generic orders-worker-auth --from-literal=token="$DW_WORKER_TOKEN"
```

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

Go、PHP、Python の SDK は、[これらの変数](./polyglot/sdk-environment.md)を自動で読み取ります。Rust と TypeScript では、プログラムの中で読み取ります。Worker には HTTP ポートがないため、ヘルスチェックもありません。動いているかどうかは `dw task-queue:describe orders` で確認します。

### 作業を失わずに Worker を止める {#sdk-worker-pod-shutdown}

Docker と Kubernetes は SIGTERM を送り、しばらく待ってからコンテナを強制終了します。シグナルを受けた Worker は新しいタスクを求めず、実行中のタスクをローカルアクティビティも含めて終わらせます。すでにその Worker へ向かっていたタスクは失われません。その Worker が実行するか、別の Worker が受け取ります。

| SDK | すること | 終わらせるための時間（既定値） |
| --- | --- | --- |
| Go | `signal.NotifyContext(ctx, syscall.SIGTERM)` のコンテキストを `Run` に渡します | 20 秒 |
| PHP | 何もしません。`pcntl` 拡張がインストールされている必要があります | アクティビティが終わるまで |
| Python | 何もしません。`await worker.run()` が処理します | 30 秒 |
| Rust | `worker.run_until(stop_signal())` | 25 秒 |
| TypeScript | SIGTERM で中止される `AbortSignal` を `run({ signal })` に渡します | 25 秒 |

- **コンテナには Worker より長い時間を与えてください。** Docker は 10 秒後、Kubernetes は 30 秒後にコンテナを強制終了します。Compose ファイルで `stop_grace_period` を設定するか、上の例のように `terminationGracePeriodSeconds` を設定します。
- プログラムはシェルを介さず、直接起動してください。そうしないとシグナルが届きません：`ENTRYPOINT ["python", "worker.py"]`
- この時間より長くかかるアクティビティは打ち切られ、その後[再び実行されます](./defining-workflows/activities.md#options)。

### Worker を 0 までスケールする {#sdk-workers-from-zero}

KEDA を使うと、タスクが届いたときに Worker を起動できます。Server に `DW_METRICS_TOKEN` を設定し、Prometheus が `/metrics?namespace=default` を読めるようにして、次のクエリでスケールします。

```promql
(
  sum(dw_task_queue_dispatchable_tasks{namespace="default",task_queue="orders"})
  + sum(dw_task_queue_leased_tasks{namespace="default",task_queue="orders"})
)
or (vector(0) and on() up{job="durable-workflow-server"} == 1)
```

必要なものはすべて[サンプルファイル](https://github.com/durable-workflow/server/tree/main/k8s/helm/examples/autoscaling)にあります。

## 複数の Server {#small-clustered-deployments}

Server を増やすと、1 台が止まっても API を維持できます。個々のワークフローが速くなるわけではなく、[スケジュール](./features/schedules.md#pass-size-and-bursts)の開始も速くなりません。

| すべての Server に必要なもの | ないとどうなるか |
| --- | --- |
| 同じ PostgreSQL または MySQL データベース。SQLite は Server 1 台でのみ使えます | 作業を分担できません |
| `/app/storage` の同じボリューム | ほかの Server が保存した大きな値を読めません |
| 同じトークンと同じ `DW_SERVER_KEY` | トークンがある Server では通り、別の Server では失敗します |
| それぞれ固有の `DW_SERVER_ID`（既定ではホスト名） | どの Server が応答したのか分かりません |
| `GET /api/ready` を確認するロードバランサー | データベースを失った Server にもリクエストが届きます |
| 1 台につき 4 本の[データベース接続](#sql-connection-budgets) | 接続できない Server が出ます |

ロードバランサーは、各リクエストをどの Server に送ってもかまいません。最初の Server を起動する前に、スキーマを作成してください。コマンド `schema-bootstrap` を指定して、イメージを一度実行します。

**ボリュームは自分で確認してください。** `dw storage:test` がテストするのは、応答した Server だけです。

```bash
docker exec server-a touch /app/storage/shared-check
docker exec server-b ls /app/storage/shared-check
docker exec server-a rm /app/storage/shared-check
```

次の上限は Server ごとに数えるため、合計は台数とともに増えます：`DW_WORKER_LONG_POLL_MAX_CONCURRENT`、`DW_QUERY_TASK_POLL_MAX_CONCURRENT`、`DW_AUTH_FAILURE_LIMIT`。`DW_TRUSTED_PROXIES` にはロードバランサーを設定してください。設定しないと、サインイン失敗の回数がすべてのクライアントで合算されます。

この構成は 2 台と 3 台の Server でテストしています。データベース自体のフェイルオーバー中は `/api/ready` が失敗し、復旧するまでクライアントにはエラーが返ります。**完全なフェイルオーバーのテストは公開していません。** 頼る前に、自分の環境で予行演習をしてください。一つのインストールを複数のリージョンで同時に動かすことはできません。さらに進んだ計画については、[サポート](./support.md)に相談できます。

## プロキシのタイムアウト {#worker-long-poll-timeout-budgets}

作業がないとき、Worker が作業を求めるリクエストは最長 60 秒間開いたままになります。プロキシ、ロードバランサー、ファイアウォールがそれより早く閉じると、Worker のログに 502 や 504 のエラーが出て、タスクの開始が遅れます。

**経路上のすべての箇所で、データのない状態を少なくとも 75 秒は許可してください。** Nginx の場合：

```nginx
proxy_read_timeout 75s;
```

## データベース接続 {#sql-connection-budgets}

各 Server が開く接続は最大 4 本です。Server を 1 台ずつ置き換えている間は、1 台多く動きます。バックアップなどのツールにも接続が必要です。Worker とクライアントはデータベースに接続しません。

Server と PostgreSQL の間に PgBouncer などのコネクションプーラーを置くと、トランザクションやプリペアドステートメントが壊れることがあります。直接接続するか、使うプーラーとそのモードを先にテストしてください。

## ヘルスチェック {#readiness-contract}

| アドレス | 用途 |
| --- | --- |
| `GET /api/ready` | ロードバランサー用、および新しい Server の準備を待つため。データベースを読めて、スキーマが合っていれば 200 を返します |
| `GET /api/health` | 手早い確認用。データベースがなくなると失敗するので、これを理由に Server を再起動しないでください |

どちらもトークンは不要です。メトリクスとアラートについては、[監視](./monitoring.md)を参照してください。
