---
sidebar_position: 2
title: 安装 Server
description: 使用 SQLite、PostgreSQL 或 MySQL 启动 Durable Workflow Server，设置令牌和命名空间，开启网页，并解决启动时的问题。
tags:
  - server
  - docker
keywords:
  - durable workflow server
  - docker
  - postgresql
  - mysql
---

# 安装 Server {#server}

Server 保存工作流的状态，并把工作分发给你的 Worker。它是一个以容器镜像发布的单一程序，所有内容都存储在一个数据库中。

如果你还没有运行过工作流，请从[快速入门](/docs/quickstart/)开始。生产环境请阅读[在生产环境中运行 Server](../deployment.md)。

## 启动 {#quick-start}

| 你想要 | 使用 |
| --- | --- |
| 在自己的机器上试用 | [SQLite](#published-image--sqlite) |
| 使用 PostgreSQL 的 Server | [PostgreSQL](#published-image-postgresql) |
| 使用 MySQL 的 Server | [MySQL](#published-image-mysql) 或 [Compose 文件](#published-image--compose) |

在这些示例中，令牌是 `dev-token`，并且只能从你自己的机器通过 `http://localhost:8080` 访问 Server。

### 使用 SQLite {#published-image--sqlite}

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

数据库是卷中的一个文件，因此更换容器后仍会保留。

### 使用 PostgreSQL {#published-image-postgresql}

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

这也适用于 PostgreSQL 18。它的镜像把数据存放在别处，因此请改用 `-v durable-workflow-db:/var/lib/postgresql`。如果要使用已有的数据库，请省略第二条命令，并将各个 `DB_` 值设为你自己的值。

### 使用 MySQL {#published-image-mysql}

沿用 PostgreSQL 的命令，但改用下面的数据库，并为 Server 设置 `DB_CONNECTION=mysql`。如果之前试用过 PostgreSQL，请先[将其删除](#clean-up)，因为两者使用相同的名称：

```bash
docker run -d --name durable-workflow-db --network durable-workflow \
  -v durable-workflow-db:/var/lib/mysql \
  -e MYSQL_DATABASE=durable_workflow \
  -e MYSQL_USER=durable_workflow \
  -e MYSQL_PASSWORD=change-me \
  -e MYSQL_RANDOM_ROOT_PASSWORD=yes \
  mysql:8.4 --log-bin-trust-function-creators=1
```

最后一项设置是必需的，因为 Server 会在数据库中创建触发器。对于托管的 MySQL，请在其参数组中设置 `log_bin_trust_function_creators`。

### 使用 Compose {#published-image--compose}

以下命令会启动使用 MySQL 的 Server：

```bash
curl -fsSLO %%artifact.serverComposeUrl%%

export %%artifact.serverImageEnv%%
export DW_AUTH_TOKEN=dev-token

docker compose -f docker-compose.published.yml up -d --wait
```

### 全部删除 {#clean-up}

以下命令会删除这些示例中的 Server 和数据库，以及全部数据：

```bash
docker rm -f durable-workflow-server durable-workflow-db
docker volume rm -f durable-workflow-quickstart durable-workflow-db
docker network rm -f durable-workflow
```

## 设置 {#configuration}

所有设置都是环境变量。大多数安装需要的是以下几项：

| 设置 | 含义 |
| --- | --- |
| `DW_AUTH_TOKEN` | 必填。在你设置[各角色的令牌](#authentication)之前，可以执行任何操作的令牌 |
| `DB_CONNECTION` | `sqlite`、`mysql`、`mariadb` 或 `pgsql` |
| `DB_HOST`、`DB_PORT`、`DB_DATABASE`、`DB_USERNAME`、`DB_PASSWORD` | 你的数据库 |
| `DW_WATERLINE_ENABLED` | 设为 `true` 可开启[网页](#operator-ui-waterline) |
| `DW_HISTORY_RETENTION_DAYS` | 新命名空间保留已结束工作流的时长，不设置时为 30 天 |

全部设置见[配置参考](./server-config-reference.md)。

## 令牌 {#authentication}

每个客户端和 Worker 都以 `Authorization: Bearer <token>` 的形式发送令牌。`dw` 以及 Go、PHP 和 Python 的 SDK 从 `DURABLE_WORKFLOW_AUTH_TOKEN` 读取它，这些 SDK 的 Worker 会先查看 `DURABLE_WORKFLOW_WORKER_TOKEN`。在 Rust 和 TypeScript 中，由你的程序传入令牌。

如果只有 `DW_AUTH_TOKEN`，任何人都可以执行任何操作。在其他人使用 Server 之前，请[只给每个程序它需要的令牌](../deployment.md#security)：

```bash
DW_WORKER_TOKEN=worker-secret      # run tasks
DW_OPERATOR_TOKEN=operator-secret  # start, signal and cancel workflows
DW_ADMIN_TOKEN=admin-secret        # namespaces and settings
```

只要设置了其中任何一个，`DW_AUTH_TOKEN` 就不能再用来运行 Worker。

## 命名空间 {#namespaces}

命名空间将一个团队或应用的工作流与其他所有工作流分开。Server 会创建 `default`，除非你另行指定，否则一切都使用它。要再创建一个：

```bash
dw namespace:create production --description="Production workflows" --retention=90
export DURABLE_WORKFLOW_NAMESPACE=production
```

请在 Worker 或客户端使用它之前创建，否则 Server 会返回 `namespace_not_found`。详情见[命名空间和令牌](./namespace-auth-workers.md)。

## 网页 {#operator-ui-waterline}

Waterline 是 Server 的网页。它列出你的工作流，并显示运行的每一个步骤。请在启动 Server 时开启它：

```dotenv
DW_WATERLINE_ENABLED=true
```

然后打开 Server 地址下的 `/waterline/`，用 Server 的任一令牌登录。

在自己的机器上没有 HTTPS 时，还要设置 `DW_WATERLINE_COOKIE_SECURE=false`，否则某些浏览器会立即丢失登录状态。此时页面位于 `http://localhost:8080/waterline/`。更多设置见[监控](../monitoring.md#built-in-waterline)。

## 如果出现问题 {#troubleshooting}

先查看 Server 的日志，例如使用 `docker logs durable-workflow-server`。

| 问题 | 原因 |
| --- | --- |
| Server 首次启动时以 `native_child_checkpoint_trigger_privilege_required` 停止 | MySQL 还需要[一项设置](#published-image-mysql) |
| Server 以 `native_schema_upgrade_required` 停止 | 数据库来自旧版本。请[升级数据库结构](../deployment.md#upgrading) |
| Server 因无法识别数据库而停止 | 数据库来自 Server 2.x，或属于其他程序。参见[在运行时之间迁移工作负载](./runtime-migration.md#php-server-2) |
| 每个请求都返回 401 | 缺少令牌，或令牌与 Server 的不一致 |
| Worker 收到 403 | 你已设置某个[角色的令牌](#authentication)，但它仍在使用 `DW_AUTH_TOKEN` |
| 工作流没有开始运行 | 没有 Worker 监听它的任务队列。请将 `dw workflow:list` 中的队列与 `dw worker:list` 进行比较 |
| Worker 偶尔报告 502 或 504 | [代理](../deployment.md#worker-long-poll-timeout-budgets)过早关闭了它们的请求 |
