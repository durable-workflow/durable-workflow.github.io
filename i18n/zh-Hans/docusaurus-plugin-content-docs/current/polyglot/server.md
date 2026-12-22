---
sidebar_position: 2
title: Server
description: 部署和配置 Durable Workflow 独立 Server。
tags:
  - server
  - control-plane
  - operations
  - polyglot
keywords:
  - Durable Workflow Server
  - 独立 Server
  - 控制平面 API
  - 多语言工作流
---

# Server {#server}

Server 保存工作流的状态，并把工作分配给你的 Worker。它是一个以容器镜像发布的程序，所有内容都存储在一个数据库中。客户端和 Worker 通过 HTTP 与它通信，可以使用 [Go](./go.md)、[PHP](./php.md)、[Python](./python.md)、[Rust](./rust.md)、[TypeScript](./typescript.md)，也可以任意混用。

如果还没有运行过工作流，请从[快速入门](/docs/quickstart/)开始。要从 Laravel 包 `durable-workflow/workflow` 迁移，请阅读[将 Laravel 应用迁移到服务模式](/docs/laravel-adoption/)。要从 PHP Server 2.x 迁移，请阅读[在运行时之间迁移工作负载](./runtime-migration.md#php-server-2)。

## 快速开始 {#quick-start}

| 你的需求 | 使用 |
| --- | --- |
| 在自己的机器上试用 | [SQLite](#published-image--sqlite) |
| 使用 PostgreSQL 的 Server | [PostgreSQL](#published-image-postgresql) |
| 使用 MySQL 的 Server | [MySQL](#published-image-mysql)，或 [Compose 文件](#published-image--compose) |
| 生产环境 | [部署指南](/docs/deployment/) |

首次启动时，Server 会创建自己的表和 `default` 命名空间。没有 `DW_AUTH_TOKEN`，它不会启动。客户端和 Worker 会发送该令牌。在这些示例中，令牌为 `dev-token`，并且只能从你自己的机器访问 Server。

### 已发布镜像与 SQLite {#published-image--sqlite}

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

数据库是卷中的一个文件，因此更换容器后仍会保留。如果一分钟后 Server 仍未就绪，可以用 `docker logs durable-workflow-server` 查看原因。

### 已发布镜像与 PostgreSQL {#published-image-postgresql}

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

这同样适用于 PostgreSQL 18。它的镜像把数据保存在另一个位置，因此请改用 `-v durable-workflow-db:/var/lib/postgresql`。要使用已有的数据库，请省略第二条命令，并将各个 `DB_` 值改为你自己的值。

### 已发布镜像与 MySQL {#published-image-mysql}

使用 PostgreSQL 的那组命令，但数据库换成下面这个，并为 Server 设置 `DB_CONNECTION=mysql`：

```bash
docker run -d --name durable-workflow-db --network durable-workflow \
  -v durable-workflow-db:/var/lib/mysql \
  -e MYSQL_DATABASE=durable_workflow \
  -e MYSQL_USER=durable_workflow \
  -e MYSQL_PASSWORD=change-me \
  -e MYSQL_RANDOM_ROOT_PASSWORD=yes \
  mysql:8.4 --log-bin-trust-function-creators=1
```

Server 会在数据库中创建触发器。当 MySQL 写入二进制日志时（MySQL 8 默认如此），普通用户只有在设置了 `log_bin_trust_function_creators=1` 时才能这样做。没有该设置，Server 会在首次启动时停止，并报告 `native_child_checkpoint_trigger_privilege_required`。在托管 MySQL 上，请在其参数组中设置 `log_bin_trust_function_creators`。

### 已发布镜像与 Compose {#published-image--compose}

已发布的 Compose 文件会启动 Server 和 MySQL 8.0：

```bash
curl -fsSLO %%artifact.serverComposeUrl%%

export %%artifact.serverImageEnv%%
export DW_AUTH_TOKEN=dev-token

docker compose -f docker-compose.published.yml up -d --wait
```

生产环境的设置、备份和升级见[部署指南](/docs/deployment#single-node-production)。升级现有 Server 之前，请阅读 [schema 升级](../deployment.md#native-schema-upgrade-3-10)。

### 清理 {#clean-up}

以下命令会删除这些示例中的 Server 和数据库，包括所有数据：

```bash
docker rm -f durable-workflow-server durable-workflow-db
docker volume rm -f durable-workflow-quickstart durable-workflow-db
docker network rm -f durable-workflow
```

### 端口 {#ports}

| 服务 | 端口 | 用途 |
|---------|------|---------|
| Server API 与 Waterline | 8080 | 供客户端、Worker 和网页使用。Compose 文件将其发布在 `127.0.0.1` 上（`SERVER_BIND_ADDRESS`、`SERVER_PORT`） |
| 数据库 | 3306 或 5432 | 在上述示例中，仅可从 Docker 网络内访问 |

## 配置 {#configuration}

Server 使用环境变量配置。下面汇总主要设置。面向运维人员的全部 `DW_*` 设置见 [Server 配置参考](/docs/polyglot/server-config-reference)。

### 数据库 {#database}

```bash
DB_CONNECTION=mysql
DB_HOST=mysql
DB_PORT=3306
DB_DATABASE=workflow
DB_USERNAME=workflow
DB_PASSWORD=secret
```

`DB_CONNECTION` 可以是 `sqlite`（默认）、`mysql`、`mariadb` 或 `pgsql`。只有当数据库不使用常规端口时才需要 `DB_PORT`。如果数据库尚未接受连接，Server 会等待。支持的版本见[数据库兼容性](./database-support.md)。

### 身份验证 {#authentication}

原生 Server 使用令牌认证。必须设置共享的 `DW_AUTH_TOKEN`，否则 Server 会拒绝启动。只要它是唯一的令牌，它就能执行所有操作。

```bash
DW_AUTH_DRIVER=token
DW_AUTH_TOKEN=your-secret-token-here
```

所有请求必须发送 `Authorization: Bearer your-secret-token-here`。

如需为客户端实现最小权限，请添加角色令牌，并为 Worker 和应用分配权限更窄的令牌。此时共享令牌作为管理员令牌使用，不能轮询任务。请对它保密。

```bash
DW_AUTH_DRIVER=token
DW_AUTH_TOKEN=shared-secret
DW_WORKER_TOKEN=worker-secret
DW_OPERATOR_TOKEN=operator-secret
DW_ADMIN_TOKEN=admin-secret
```

Worker 令牌允许注册、轮询、心跳和完成工作。运维令牌允许启动、列出、查询、更新、修复、取消、终止、归档和观察工作流，并向其发送信号。管理员令牌可访问命名空间、保留管理等管理端点。

发布镜像拒绝 `DW_AUTH_DRIVER=none`，因为它会将每个请求都作为管理员放行。

### 历史保留 {#retention}

Server 根据命名空间保留策略选择待清理的已关闭运行历史。默认有界时长通过以下值配置：

```bash
DW_HISTORY_RETENTION_DAYS=30
```

每次扫描使用命名空间的**当前**策略。更改时长也影响变更前已关闭的历史，不会从更新日起为每次运行重新计算保留期。

| 策略变化 | 对保留的关闭运行的影响 |
| --- | --- |
| 缩短有界保留 | 较早的运行可能在下次扫描时符合清理条件。 |
| 延长有界保留 | 仍保留的运行可能不再符合清理条件，已清理的历史不会恢复。 |
| 改为 `forever` | 扫描不会选中任何运行，显式执行的保留清理也会跳过它们。 |
| 从 `forever` 改回 `bounded` | 必须提供 `retention_days`，已有关闭历史按此时长判断。 |

例如在 **10 月 19 日 12:00 UTC**，**10 月 1 日 12:00 UTC** 关闭的运行已存在 18 天，超出 7 天窗口但仍在 90 天窗口内。从 90 天改为 7 天会立即使其符合条件，后续清理可处理它。扫描只选择严格早于截止时间关闭的运行，恰好在截止时刻关闭的运行不会被这次扫描选中。

#### 检查保留策略变更 {#review-a-retention-change}

缩短保留期前，应检查关闭时间并保存所需历史。通过[历史导出 API](./server-api-reference.md#workflow-control-plane)导出重要运行，并保留可恢复的数据库及外部载荷备份。重放导出必须保留引用的载荷对象，不能替代数据库和存储备份。

##### 预览并应用保留策略变更 {#preview-and-apply-a-retention-change}

原生 Server 3.30.0 及更高版本可以在拟议策略生效前展示其影响，并且只在该预览仍然有效时应用它。两个路由都需要管理员凭据。下文介绍的 `PUT /api/namespaces/{namespace}` 保持不变。它仍会立即激活策略，不需要计划或确认，因此现有客户端可以继续工作。

使用拟议的 `retention_mode` 和 `retention_days` 请求计划。这些字段遵循命名空间更新的规则，省略的字段保持当前值。可选的 `scan_limit`（默认 1000，最多 10000）限制每项计数。可选的 `hold_scan_limit`（默认 100，最多 1000）限制检查保留约束的运行数量。

```bash
curl -sS -X POST "$DURABLE_WORKFLOW_SERVER_URL/api/namespaces/orders-prod/retention-plan" \
  -H "Authorization: Bearer $DW_ADMIN_TOKEN" \
  -H "X-Durable-Workflow-Control-Plane-Version: 2" \
  -H "Content-Type: application/json" \
  -d '{"retention_mode":"bounded","retention_days":7}'
```

计划不写入任何内容。它不更改策略，不标记运行，不获取载荷对象，也不清理任何内容。应用计划前，请检查 `durable-workflow.v2.retention-plan.v1` 响应中的以下字段：

| 字段 | 含义 |
| --- | --- |
| `current_policy`、`proposed_policy` | 每个策略及其截止时间。 |
| `retroactive` | 当拟议策略使当前策略保留的已关闭运行变为可清理时为 `true`，例如缩短天数，或用有界策略替换 `forever`。 |
| `changes` | 已关闭且未归档的运行中，变为可清理的（`newly_eligible`）、不再可清理的（`no_longer_eligible`）、仍可清理的（`unchanged_eligible`）和仍被保留的（`unchanged_retained`）。每组按从旧到新列出最多五个示例运行。 |
| `exclusions` | 早于拟议截止时间的已归档运行（`archived`）、`forever` 拟议策略保留的已关闭运行（`forever`）以及未关闭的运行（`not_terminal`）。还包括可清理但当前清理会跳过的运行，原因是仍未结束的被放弃活动（`detached_activity_hold`）、Server 无法处理的载荷引用（`external_payload_cleanup_unavailable`）或有效的在线备份保留约束（`backup_hold`）。 |
| `policy_revision`、`plan_revision` | 应用计划时必须回传的值。`policy_revision` 标识命名空间的当前策略。`plan_revision` 将计划绑定到该策略和这一确切的拟议策略。 |

每项计数都包含 `count`、`lower_bound` 和 `complete`。达到扫描上限的计数为 `count: null` 和 `complete: false`，并会列在计划的 `incomplete` 列表中。应将此类计数视为最小值，而非精确数字。任何保留模式或天数的变更都会产生新的 `policy_revision`。其他命名空间更新（例如修改描述）也会改变 `updated_at`，因此通常会产生新的修订值，但仅限于存储精度。PostgreSQL 和 MySQL 将 `updated_at` 四舍五入到最接近的整秒，MariaDB 则截断到秒，因此存储的秒值与上一次命名空间写入相同的更新不会改变修订值。Server 写入 SQLite 的时间带有毫秒。

计划是某一时刻的扫描，而不是删除集合。它读取一个快照，只描述那一刻。在下一次保留清理之前，运行可能关闭、超过截止时间、被归档，或获得和失去保留约束，策略本身也可能改变。计划不是之后清理将删除的运行的固定列表。

要应用计划，请发送相同的拟议策略，并附上计划的 `policy_revision` 和 `plan_revision`。由于清理不可逆，追溯性的拟议策略还需要 `"confirm_retroactive_pruning": true`。请将此示例中的两个修订值替换为你的计划中的值：

```bash
curl -sS -X POST "$DURABLE_WORKFLOW_SERVER_URL/api/namespaces/orders-prod/retention-plan/apply" \
  -H "Authorization: Bearer $DW_ADMIN_TOKEN" \
  -H "X-Durable-Workflow-Control-Plane-Version: 2" \
  -H "Content-Type: application/json" \
  -d '{"retention_mode":"bounded","retention_days":7,"policy_revision":"sha256:…","plan_revision":"sha256:…","confirm_retroactive_pruning":true}'
```

检查和策略更新在同一个写事务中执行，因此其间不会插入其他策略变更。出现以下情况时，Server 会拒绝应用该计划，且不做任何更改：

| 状态和原因 | 起因 | 下一步 |
| --- | --- | --- |
| `409 retention_policy_revision_stale` | 计划之后命名空间已更改。响应包含当前的 `policy_revision`。 | 请求并检查新的计划。 |
| `409 retention_plan_revision_mismatch` | 发送的策略不是计划中的策略。 | 发送计划中的策略，或先为此策略生成计划。 |
| `422 retention_pruning_confirmation_required` | 拟议策略具有追溯性，且 `confirm_retroactive_pruning` 不为 `true`。 | 检查新变为可清理的运行和备份，然后确认。 |
| `422` 验证错误、`422 invalid_namespace_definition` | 缺少修订值，或拟议策略违反命名空间更新的规则。 | 更正请求，若拟议策略改变则重新生成计划。 |

计划应用成功后，响应使用 schema `durable-workflow.v2.retention-apply.v1`，其中包含 `applied_at`、`retroactive`、`confirmed_retroactive_pruning`、`previous_policy` 及其 `previous_policy_revision`，以及已应用的 `policy` 及其新的 `policy_revision`。更改保留模式或天数的计划不能应用两次，因为应用它会改变修订值。提议当前模式和天数的计划不会改变策略，但仍会更新 `updated_at`，这可能使该命名空间的其他待应用计划过期。只有在存储的 `updated_at` 未改变时（在 PostgreSQL、MySQL 和 MariaDB 上即存储的秒值相同），再次应用才会被接受，并重写相同的策略。否则会因过期而被拒绝。

应用计划只会更改命名空间的策略，不会标记、归档或清理任何运行，也不会开始宽限期。策略从 `applied_at` 起生效。之后每次保留清理都会删除早于当时截止时间的已关闭、未归档运行。这可能包括计划之后才关闭或超过期限的运行，并会跳过当时已归档或受保留约束的运行。

##### 直接更新策略 {#update-the-retention-policy-directly}

不使用计划时，使用管理员凭据更新命名空间。新策略立即生效：

```bash
curl -sS -X PUT "$DURABLE_WORKFLOW_SERVER_URL/api/namespaces/orders-prod" \
  -H "Authorization: Bearer $DW_ADMIN_TOKEN" \
  -H "X-Durable-Workflow-Control-Plane-Version: 2" \
  -H "Content-Type: application/json" \
  -d '{"retention_mode":"bounded","retention_days":7}'
```

`forever` 应发送 `{"retention_mode":"forever","retention_days":null}`。恢复有界保留必须显式指定 1 至 365 天的时长。

查看当前命名空间策略，以及符合清理条件的运行列表（数量有上限）：

```bash
curl -sS "$DURABLE_WORKFLOW_SERVER_URL/api/system/retention?limit=100" \
  -H "Authorization: Bearer $DW_ADMIN_TOKEN" \
  -H "X-Namespace: orders-prod" \
  -H "X-Durable-Workflow-Control-Plane-Version: 2"
```

`cutoff` 描述当前扫描边界。`expired_run_count` 统计返回的 ID，最多 `scan_limit`，不是整个积压数量。`scan_pressure: true` 表示已达到上限。此读取不删除历史。

更新不是清理预览，也没有宽限期。策略改变后，普通 Worker 心跳即可触发小规模、受节流的保留清理。Server 每分钟运行一次的维护循环和显式系统操作也可处理符合条件的运行。必须在缩短策略**之前**备份并检查。

#### 清理与保护 {#retention-cleanup-and-protections}

不带 `run_ids` 的 `POST /api/system/retention/pass` 按当前策略选择到期运行，最多达到限制。检查响应的 `pruned`、`skipped`、`failed` 以及每个运行的原因，以区分被选中与实际已删除。

:::warning 显式指定运行 ID 会绕过时间检查

指定 `run_ids` 会直接选中这些已关闭的运行，包括关闭时间仍在当前有界保留期内的运行。Server 不会检查它们是否已到期。删除无法撤销，因此请逐一确认每个运行；按时间进行常规清理时，请省略 `run_ids`。

:::

保留清理跳过已归档运行与配置为 `forever` 的命名空间。归档只在同一数据库保留历史，并非独立备份。仍未结束的被放弃活动等其他保留约束也可能阻止删除。应检查返回原因，不要假定选中就已删除。

如果记录的保留时间需要超过有界保留期（1 至 365 天），请选择在数据库中保留历史，或维护独立的已验证导出。[长期历史流程](../retention.md#keeping-history-beyond-database-retention)说明 `CloseTime` 选择、分页、外部字节和清理前对账。已发布 API 无取消归档操作，因此归档运行以后也不能通过 Server 保留清理删除。

历史导出保留外部引用，而不是对象的独立副本。在原生 Server 3.0.3 或更高版本上，`dw workflow:history-archive`（dw 2.13.0 或更高版本、管理员凭据）可写出自包含且经过验证的归档。归档包含导出、导出所引用的每个外部对象的确切字节、记录这些对象摘要的清单以及回执。保留策略清理该运行之后，或在没有 Server 及其载荷存储的情况下，归档仍可读取。参见[历史归档命令](./cli-reference.md#history-archives)和 Server 的[归档格式指南](https://github.com/durable-workflow/server/blob/main/docs/history-archives.md)。原生 Server 3.30.0 仅新增离线验证命令 `durable-workflow-server history-archive verify`。还应拒绝已清理的历史，不要信任其 `history_complete` 标记；已知的错误完整性问题仍在 [Workflow #856](https://github.com/durable-workflow/workflow/issues/856) 中保持未解决状态。

清理移除历史、相关明细及符合条件的外部载荷，之后延长策略无法恢复。

### 命名空间 {#namespaces}

原生 Server 在启动时创建数据库模式的同时创建 `default` 命名空间，省略命名空间请求头的请求使用 `default`。

通过 API 创建命名空间：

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

## 健康检查 {#health-checks}

原生 Server 公开三个发现端点。`GET /api/health` 和 `GET /api/ready` 无需凭据；`GET /api/cluster/info` 需要 Worker、运维或管理员令牌。三者都不要求控制平面版本请求头。

### API 健康状态 {#api-health}

```bash
curl http://localhost:8080/api/health
```

Server 能够对其数据库执行一条简单查询时，返回 `200 OK`：

```json
{"status":"serving","checks":{"database":true}}
```

该查询失败时，返回 `503 Service Unavailable`，并带有 `"status":"degraded"` 与 `"database":false`。由于数据库故障会使此检查失败，请勿将其用作会触发重启的存活探针。Helm chart 使用 TCP 存活探针，并将就绪探针放在 `/api/ready` 上。

### 就绪状态 {#readiness}

```bash
curl http://localhost:8080/api/ready
```

`/api/ready` 是部署准入检查。只有当进程内定时器与维护循环正在运行且健康，并且 Server 能读取其 schema 所需的每张表时，才返回 `200 OK`：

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

否则返回 `503 Service Unavailable`，带有 `"status":"not_ready"` 与 `checks.database.status: "failed"`，且不含 `tls` 块。

- `checks.database.mode: "schema_read"` 与 `write_capacity_verified: false` 表示就绪检查只证明 schema 可读，并不证明数据库具备写入能力。
- `checks.database.tls` 报告 [数据库 TLS](/docs/polyglot/server-config-reference#database-tls) 设置对该连接所做的保证。示例使用 SQLite，不涉及 TLS。
- 在已发布镜像上，`development` 为 `false`，`qualification` 为 `"release"`。没有发布版本的源码构建则报告 `true` 和 `"unpublished_execution_slice"`。

Server 在启动时创建或检查自身 schema，遇到它不认识的数据库时会拒绝启动。

### Server 能力 {#server-capabilities}

```bash
curl http://localhost:8080/api/cluster/info \
  -H "Authorization: Bearer $TOKEN"
```

返回构建标识、能力标志、协议清单、限制，以及由 `X-Namespace`（或 `namespace` 查询参数，否则为 `default`）指定的命名空间的发现信息。以下为节选输出：

```json
{
  "version": "3.74.0",
  "implementation": "rust",
  "default_namespace": "default",
  "supported_sdk_versions": {
    "go": ">=1.0.0,<2.0.0",
    "php": ">=3.8.1,<4.0.0",
    "python": ">=2.13.0,<3.0.0",
    "rust": ">=4.10.3,<7.0.0",
    "typescript": ">=0.1.1,<1.0.0",
    "cli": ">=2.0.0,<3.0.0"
  },
  "capabilities": {
    "workflow_tasks": true,
    "signals": true,
    "schedules": true,
    "payload_codecs": ["avro"],
    "response_compression": ["gzip", "deflate"],
    "...": "..."
  },
  "control_plane": { "version": "2", "...": "..." },
  "worker_protocol": {
    "version": "1.20",
    "server_capabilities": { "query_tasks": true, "workflow_updates": true, "...": "..." },
    "...": "..."
  },
  "namespace": { "name": "default", "exists": true, "status": "active", "...": "..." },
  "limits": { "max_payload_bytes": 2097152, "...": "..." },
  "...": "..."
}
```

SDK 会替你读取这些信息。如果你自己编写客户端：

- Server 的版本是 `version`。不要根据它做判断，而应根据 `control_plane.version`、`worker_protocol.version` 和能力标志。
- Server 接受协议版本从 `1.0` 到 `worker_protocol.version` 所示版本的 Worker 请求。
- 值为 `false` 的能力，表示此 Server 不具备该能力。
- `worker_protocol.server_capabilities.supported_workflow_task_commands` 列出完成工作流任务时可以使用的命令。
- 载荷始终为 Avro。

## 连接 Worker {#connecting-workers}

Worker 轮询 Server 获取任务，执行工作流代码或活动。完整契约见 [Worker 协议](/docs/polyglot/worker-protocol)。路由角色矩阵、命名空间查找规则及准确注册载荷见[命名空间、认证与 Worker 注册](/docs/polyglot/namespace-auth-workers)。

### PHP Worker {#php-workers}

框架中立的 PHP 应用和远程 Worker 使用独立 Server SDK，不需要 Laravel：

<!-- docs-example id="server.php-sdk.install" -->
```bash
composer require %%artifact.phpSdkComposerPackage%%
```

创建客户端，并向 Worker 注册工作流或活动 callable：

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

客户端、认证、载荷、Worker 生命周期，以及面向 Laravel 应用的 Laravel 桥接，见 [PHP SDK 指南](/docs/polyglot/php/)。

### Python Worker {#python-workers}

Python Worker 使用 `durable-workflow` SDK：

```bash
pip install %%artifact.pythonPackagePin%%
```

Worker 设置见 [Python SDK](/docs/polyglot/python) 指南。

### 自定义语言 Worker {#custom-language-workers}

任何语言都可以按以下步骤实现 Worker：
1. 使用 `POST /api/worker/register` 注册
2. 使用 `POST /api/worker/workflow-tasks/poll`、`POST /api/worker/activity-tasks/poll` 或 `POST /api/worker/query-tasks/poll` 长轮询任务
3. 使用 `POST /api/worker/workflow-tasks/{id}/complete`、`POST /api/worker/activity-tasks/{id}/complete` 或 `POST /api/worker/query-tasks/{id}/complete` 完成任务

所有请求都需要：
- `Authorization: Bearer $TOKEN`
- `X-Namespace: your-namespace`
- `X-Durable-Workflow-Protocol-Version: 1.0`

Server 验证命名空间是否存在。连接 Worker 或客户端之前，先用 `POST /api/namespaces` 注册，否则返回 `404` 和 `reason: "namespace_not_found"`。

curl 操作流程见 [Server README](https://github.com/durable-workflow/server#getting-started-end-to-end-workflow)。

要了解 Worker 是否有空闲槽位，或要减少同时运行的任务数，请参阅[任务队列准入](/docs/polyglot/task-queue-admission)。

## CLI {#cli}

[Durable Workflow CLI](/docs/polyglot/cli) 提供 Server 的 shell 接口：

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

自动识别平台的安装器与直接二进制下载见 [CLI 安装页](/docs/polyglot/cli#install)。

任务队列命令包含工作流任务、活动任务和查询任务的准入状态。它们可以显示是缺少 Worker、槽位已全部占用，还是等待中的查询过多。

## 操作界面（Waterline） {#operator-ui-waterline}

Waterline 是 Server 的网页。它列出你的工作流，并展示一次运行的每一步。它默认关闭，请在启动 Server 时启用：

```dotenv
DW_WATERLINE_ENABLED=true
```

然后在 Server 自己的地址下打开 `/waterline/`，例如 `https://server.example.com/waterline/`，使用 `viewer`、`operator` 或 `admin` 令牌登录，也可以使用 `DW_AUTH_TOKEN`。Waterline 关闭时，该地址只会返回 `Invalid or missing authentication token.`

在自己的机器上不使用 HTTPS 时，还要设置 `DW_WATERLINE_COOKIE_SECURE=false`，否则某些浏览器会丢弃登录状态。然后打开 `http://localhost:8080/waterline/`。

`DW_WATERLINE_PATH` 可将该页面移到另一个绝对路径。它仅提供英文，不从其他主机加载任何内容，也不发送遥测数据。会话和代理见[监控](/docs/monitoring#built-in-waterline)。

单独的 `durableworkflow/waterline` 服务镜像自 3.52.1 起已弃用，安全修复持续到 2027-06-30。请按照[迁移到 Server 内置的 Waterline](/docs/waterline-migration/)从它迁移。

## 部署 {#deployment}

在部署生产流量之前，请使用[自托管部署指南](/docs/deployment)选择受支持的拓扑。该指南区分本地开发、单节点生产环境、小型集群部署、适用于 Kubernetes 的 Helm chart 以及由支持主导的拓扑。

自助的小型集群契约有意保持精简：无状态负载均衡器后的 2–3 个原生 Server 副本、一个共享的外部 MySQL 或 PostgreSQL 数据库、一个存放外部 payload 对象的共享卷，以及独立扩缩的 Worker。每个副本都运行 API 及其维护任务，因此没有 Redis、队列 Worker 或调度器。在同一原生次版本系列内，请按照[滚动升级契约](/docs/rolling-upgrades)逐个替换副本；对于需要 `schema-upgrade` 的版本，请停止所有副本。SQLite 集群、主主多区域以及特定提供商的故障转移在单独验证之前不在此契约范围内。[小型集群部署](/docs/deployment#small-clustered-deployments)一节包含完整契约，Kubernetes 则由 Helm chart 覆盖。[自托管指南](/docs/deployment#activepassive-multi-region)中的主备多区域资料是由支持主导的评估指南，而不是经过验证的自助契约；每个候选区域仍必须从文档中的单区域或小型集群形态开始。

对于自托管服务器部署，请从已发布镜像开始，而不是从源码树构建：

- Docker Hub：`%%artifact.serverDockerHubImage%%`
- GitHub Container Registry：`%%artifact.serverGhcrImage%%`
- 使用已发布镜像的 Compose：[`docker-compose.published.yml`](%%artifact.serverComposeSourceUrl%%)
- Helm chart：`%%artifact.helmChartInstallIdentity%%`

生产部署应固定版本标签或镜像摘要，使用按角色限定权限的凭据，在提供流量之前让原生 Server 在启动时检查其 schema，并通过 `/api/ready`、`/api/cluster/info` 和 Worker 注册证明就绪。不要仅凭 `/api/health` 切换生产流量。

## API 参考 {#api-reference}

完整逐端点说明，包括必需请求头、角色、Worker 协议路由、外部载荷存储路由及错误原因名，参阅 [Server API 参考](/docs/polyglot/server-api-reference)。

Server 提供三个 API 接口类别：

### 控制平面 {#control-plane}

启动、描述、发送信号、查询、更新、取消和终止工作流，并管理命名空间、任务队列、调度、搜索属性和 Worker。每个控制平面请求必须包含 `X-Durable-Workflow-Control-Plane-Version: 2`，缺失则以 `missing_control_plane_version` 拒绝。

主要端点：
- `POST /api/workflows`：启动工作流
- `GET /api/workflows/{id}`：描述工作流
- `POST /api/workflows/{id}/signal/{name}`：发送信号
- `POST /api/workflows/{id}/query/{name}`：执行查询
- `POST /api/workflows/{id}/update/{name}`：执行更新
- `POST /api/workflows/{id}/cancel`：立即以取消状态关闭
- `POST /api/workflows/{id}/terminate`：立即终止
- `GET /api/workflows/{id}/runs/{runId}/history`：列出历史事件
- `GET /api/workflows/{id}/runs/{runId}/history/export`：导出重放包
- `GET /api/namespaces`、`POST /api/namespaces`、`GET|PUT /api/namespaces/{namespace}`：命名空间管理
- `GET /api/workers`、`GET|DELETE /api/workers/{id}`：Worker 集群管理
- `GET /api/task-queues`、`GET /api/task-queues/{taskQueue}`：队列积压、轮询者、租约和准入可见性
- `GET|POST /api/schedules`、`GET|PUT|DELETE /api/schedules/{id}`、`POST /api/schedules/{id}/{pause|resume|trigger|backfill}`：调度管理
- `GET|POST|DELETE /api/search-attributes`：搜索属性管理
- `GET|POST|PUT|DELETE /api/service-endpoints...`：管理员专用服务目录端点、嵌套服务、操作绑定和持久服务调用快照
- `POST /api/system/repair/pass`、`POST /api/system/activity-timeouts/pass`、`POST /api/system/retention/pass`：运维清理轮次

工作流控制平面响应（包括历史列表）包含嵌套 `control_plane` 元数据，标识操作与响应契约版本。历史导出刻意不包裹此信封，直接返回重放包，使完整性校验和及可选签名覆盖客户端接收的准确产物。

验证失败返回 HTTP 422、`reason: validation_failed`、`errors` 与 `validation_errors`。工作流操作也将原因与明细投影到 `control_plane.reason` 及 `control_plane.validation_errors`。当前按运行命令在响应和 `control_plane.run_id` 返回 URL 的 `run_id`，以区分实例级和显式选定运行命令。

任务队列可见性用于判断落后是因为持久化积压增长，还是 Worker 缺少空闲槽位。`GET /api/task-queues` 返回每队列摘要，`GET /api/task-queues/{taskQueue}` 展开 `pollers` 与 `current_leases`。两者均提供 `stats.approximate_backlog_count`、`stats.approximate_backlog_age_seconds` 以及按类型的 `stats.workflow_tasks.*` / `stats.activity_tasks.*` 就绪与租约计数。详情还包括 `admission` 对象，自动化可据此判断 Worker 或查询任务是否已达上限。集群级持久流入与分派率见 `operator_metrics.backlog.tasks_added_last_minute` 和 `operator_metrics.backlog.tasks_dispatched_last_minute`，单队列对比使用 `stats.tasks_added_last_minute` 与 `stats.tasks_dispatched_last_minute`。

### Worker 协议 {#worker-protocol}

Worker 注册、轮询、发送心跳并完成任务，需要 `X-Durable-Workflow-Protocol-Version: 1.0`。

主要端点：
- `POST /api/worker/register`：注册 Worker
- `POST /api/worker/workflow-tasks/poll`：长轮询工作流任务
- `POST /api/worker/workflow-tasks/{id}/complete`：完成工作流任务
- `POST /api/worker/query-tasks/poll`：长轮询 Server 路由的工作流查询任务
- `POST /api/worker/query-tasks/{id}/complete`：完成查询任务
- `POST /api/worker/query-tasks/{id}/fail`：失败或拒绝查询任务
- `POST /api/worker/activity-tasks/poll`：长轮询活动任务
- `POST /api/worker/activity-tasks/{id}/complete`：完成活动任务

详见 [Worker 协议](/docs/polyglot/worker-protocol)。

### 发现（无版本） {#discovery-unversioned}

唯一**无需** `X-Durable-Workflow-Control-Plane-Version` 的端点是发现和健康探针：

- `GET /api/health`：数据库存活检查（无需认证）
- `GET /api/ready`：就绪准入门（无需认证）
- `GET /api/cluster/info`：Server 能力、协议版本和唯一 Avro 载荷编解码器。客户端应先访问此端点，发现支持的控制平面与 Worker 协议版本。

## 故障排查 {#troubleshooting}

### Worker 未收到任务 {#workers-not-receiving-tasks}

**检查：**
1. Worker 已注册？ `curl http://localhost:8080/api/workers -H "Authorization: Bearer $TOKEN" -H "X-Durable-Workflow-Control-Plane-Version: 2" -H "X-Namespace: default"`
2. Worker 是否轮询正确任务队列？
3. 工作流是否使用匹配的任务队列启动？

### 长轮询连接立即超时 {#long-poll-connections-timing-out-immediately}

**检查：**
1. 代理或负载均衡器的超时是否长于 Worker 的轮询时间？参见[超时预算](../deployment.md#worker-long-poll-timeout-budgets)。

### 数据库连接错误 {#database-connection-errors}

**检查：**
1. 数据库主机和端口正确吗？
2. 凭据有效吗？
3. 数据库存在吗？
4. Server 是否记录了 `native_child_checkpoint_trigger_privilege_required`？如果是，MySQL 还需要[一项设置](#published-image-mysql)。
5. Server 启动时是否记录了数据库模式拒绝？它会拒绝自己不认识的数据库。如果数据库来自 Server 2.x，请参阅[在运行时之间迁移工作负载](./runtime-migration.md#php-server-2)。

### 身份验证失败 {#auth-failures}

**检查：**
1. `DW_AUTH_DRIVER` 与客户端认证方式匹配吗？
2. Server 与客户端的令牌是否相同？
3. 是否发送认证请求头？`Authorization: Bearer $TOKEN`

## 了解更多 {#learn-more}

- [Worker 协议参考](/docs/polyglot/worker-protocol)：完整 Worker API 契约
- [将 Laravel 应用迁移到服务模式](/docs/laravel-adoption/)：将嵌入式或 v1 Laravel 应用迁移到 Server
- [Python SDK](/docs/polyglot/python)：构建 Python Worker
- [CLI](/docs/polyglot/cli)：命令行接口
- [Server 仓库](https://github.com/durable-workflow/server)：源码、问题和发布
