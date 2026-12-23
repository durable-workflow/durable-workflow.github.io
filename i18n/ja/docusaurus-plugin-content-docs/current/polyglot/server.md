---
sidebar_position: 2
title: Server をインストールする
description: SQLite、PostgreSQL、MySQL のいずれかで Durable Workflow Server を起動し、トークンと名前空間を設定し、Web ページを有効にし、起動時の問題を解決します。
tags:
  - server
  - docker
keywords:
  - durable workflow server
  - docker
  - postgresql
  - mysql
---

# Server をインストールする {#server}

Server はワークフローの状態を保持し、Worker に作業を渡します。コンテナイメージとして公開されている一つのプログラムで、すべてを一つのデータベースに保存します。

まだワークフローを実行したことがない場合は、[クイックスタート](/docs/quickstart/)から始めてください。本番環境については[本番環境で Server を運用する](../deployment.md)を読んでください。

## 起動する {#quick-start}

| したいこと | 使うもの |
| --- | --- |
| 自分のマシンで試す | [SQLite](#published-image--sqlite) |
| PostgreSQL で Server を動かす | [PostgreSQL](#published-image-postgresql) |
| MySQL で Server を動かす | [MySQL](#published-image-mysql) または [Compose ファイル](#published-image--compose) |

以下の例では、トークンは `dev-token` です。Server には自分のマシンからのみ、`http://localhost:8080` で接続できます。

### SQLite を使う {#published-image--sqlite}

```bash
docker rm -f durable-workflow-server >/dev/null 2>&1 || true
docker run -d --name durable-workflow-server \
  -p 127.0.0.1:8080:8080 \
  -v durable-workflow-quickstart:/app/database \
  -e DW_AUTH_TOKEN=dev-token \
  %%artifact.serverDockerHubImage%%

until curl -sf http://localhost:8080/api/ready >/dev/null; do sleep 1; done
echo "The Server is ready."
```

データベースはボリューム内の一つのファイルなので、コンテナを作り直しても残ります。

### PostgreSQL を使う {#published-image-postgresql}

```bash
docker network create durable-workflow

docker run -d --name durable-workflow-db --network durable-workflow \
  -v durable-workflow-db:/var/lib/postgresql/data \
  -e POSTGRES_DB=durable_workflow \
  -e POSTGRES_USER=durable_workflow \
  -e POSTGRES_PASSWORD=change-me \
  postgres:17

docker run -d --name durable-workflow-server --network durable-workflow \
  -p 127.0.0.1:8080:8080 \
  -e DW_AUTH_TOKEN=dev-token \
  -e DB_CONNECTION=pgsql \
  -e DB_HOST=durable-workflow-db \
  -e DB_DATABASE=durable_workflow \
  -e DB_USERNAME=durable_workflow \
  -e DB_PASSWORD=change-me \
  %%artifact.serverDockerHubImage%%

until curl -sf http://localhost:8080/api/ready >/dev/null; do sleep 1; done
echo "The Server is ready."
```

PostgreSQL 18 でも動きます。そのイメージはデータを別の場所に置くため、`-v durable-workflow-db:/var/lib/postgresql` を使ってください。すでにあるデータベースを使う場合は、二つ目のコマンドを省き、`DB_` で始まる値を自分のものにします。

### MySQL を使う {#published-image-mysql}

PostgreSQL のコマンドのうち、データベースを次のものに替え、Server には `DB_CONNECTION=mysql` を指定します。先に PostgreSQL を試した場合は、どちらも同じ名前を使うため、まず[削除してください](#clean-up)。

```bash
docker run -d --name durable-workflow-db --network durable-workflow \
  -v durable-workflow-db:/var/lib/mysql \
  -e MYSQL_DATABASE=durable_workflow \
  -e MYSQL_USER=durable_workflow \
  -e MYSQL_PASSWORD=change-me \
  -e MYSQL_RANDOM_ROOT_PASSWORD=yes \
  mysql:8.4 --log-bin-trust-function-creators=1
```

最後の設定が必要なのは、Server がデータベースにトリガーを作成するためです。マネージド MySQL では、パラメーターグループで `log_bin_trust_function_creators` を設定します。

### Compose を使う {#published-image--compose}

次のコマンドで、Server が MySQL とともに起動します。

```bash
curl -fsSLO %%artifact.serverComposeUrl%%

export %%artifact.serverImageEnv%%
export DW_AUTH_TOKEN=dev-token

docker compose -f docker-compose.published.yml up -d --wait
```

### 削除する {#clean-up}

次のコマンドは、上の例の Server とデータベースを、すべてのデータとともに削除します。

```bash
docker rm -f durable-workflow-server durable-workflow-db
docker volume rm -f durable-workflow-quickstart durable-workflow-db
docker network rm -f durable-workflow
```

## 設定 {#configuration}

設定はすべて環境変数です。ほとんどの環境で必要なのは次のものです。

| 設定 | 意味 |
| --- | --- |
| `DW_AUTH_TOKEN` | 必須。[ロールごとのトークン](#authentication)を設定するまでは、すべての操作ができるトークン |
| `DB_CONNECTION` | `sqlite`、`mysql`、`mariadb`、`pgsql` のいずれか |
| `DB_HOST`, `DB_PORT`, `DB_DATABASE`, `DB_USERNAME`, `DB_PASSWORD` | 使用するデータベース |
| `DW_WATERLINE_ENABLED` | `true` にすると [Web ページ](#operator-ui-waterline)が有効になります |
| `DW_HISTORY_RETENTION_DAYS` | 新しい名前空間が終了したワークフローを保持する期間。設定しない場合は 30 日 |

すべての設定は[設定リファレンス](./server-config-reference.md)にあります。

## トークン {#authentication}

クライアントと Worker は、トークンを `Authorization: Bearer <token>` として送ります。`dw` と、Go、PHP、Python の SDK は、`DURABLE_WORKFLOW_AUTH_TOKEN` からトークンを読み取ります。これらの SDK の Worker は、先に `DURABLE_WORKFLOW_WORKER_TOKEN` を確認します。Rust と TypeScript では、プログラムからトークンを渡します。

`DW_AUTH_TOKEN` だけでは、誰でも何でもできてしまいます。ほかの人が Server を使い始める前に、各プログラムに[必要なトークンだけ](../deployment.md#security)を渡してください。

```bash
DW_WORKER_TOKEN=worker-secret      # run tasks
DW_OPERATOR_TOKEN=operator-secret  # start, signal and cancel workflows
DW_ADMIN_TOKEN=admin-secret        # namespaces and settings
```

このうち一つでも設定すると、`DW_AUTH_TOKEN` では Worker を動かせなくなります。

## 名前空間 {#namespaces}

名前空間は、あるチームやアプリケーションのワークフローを、ほかのすべてから分けます。Server は `default` を作成し、特に指定しない限りすべてがこれを使います。別の名前空間を作るには、次のようにします。

```bash
dw namespace:create production --description="Production workflows" --retention=90
export DURABLE_WORKFLOW_NAMESPACE=production
```

Worker やクライアントが使う前に作成してください。そうしないと、Server は `namespace_not_found` を返します。詳しくは[名前空間とトークン](./namespace-auth-workers.md)を参照してください。

## Web ページ {#operator-ui-waterline}

Waterline は Server の Web ページです。ワークフローの一覧と、実行のすべてのステップを表示します。Server の起動時に有効にします。

```dotenv
DW_WATERLINE_ENABLED=true
```

次に、Server のアドレスの `/waterline/` を開き、Server のトークンの一つでサインインします。

HTTPS のない自分のマシンでは、`DW_WATERLINE_COOKIE_SECURE=false` も設定してください。設定しないと、ブラウザーによってはサインインがすぐに無効になります。ページは `http://localhost:8080/waterline/` にあります。そのほかの設定は[監視](../monitoring.md#built-in-waterline)にあります。

## うまく動かない場合 {#troubleshooting}

まず Server のログを確認します。たとえば `docker logs durable-workflow-server` を使います。

| 問題 | 理由 |
| --- | --- |
| 最初の起動時に、Server が `native_child_checkpoint_trigger_privilege_required` で止まる | MySQL に[設定がもう一つ](#published-image-mysql)必要です |
| `native_schema_upgrade_required` で止まる | データベースが古いバージョンのものです。[スキーマをアップグレードしてください](../deployment.md#upgrading) |
| データベースを認識できずに止まる | データベースが Server 2.x のものか、別の用途のものです。[ランタイム間でワークロードを移す](./runtime-migration.md#php-server-2)を参照してください |
| すべてのリクエストに 401 が返る | トークンがないか、Server のトークンと違います |
| Worker に 403 が返る | [ロールごとのトークン](#authentication)のいずれかを設定したのに、Worker が `DW_AUTH_TOKEN` を使っています |
| ワークフローが動き始めない | そのタスクキューを待ち受ける Worker がありません。`dw workflow:list` のキューと `dw worker:list` を見比べてください |
| Worker がときどき 502 や 504 を報告する | [プロキシ](../deployment.md#worker-long-poll-timeout-budgets)がリクエストを早く閉じすぎています |
