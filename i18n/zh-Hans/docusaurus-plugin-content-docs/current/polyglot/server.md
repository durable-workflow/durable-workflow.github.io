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

已发布的 Durable Workflow Server 是独立的工作流编排服务。Server 3.x 是原生（Rust）实现，以单个进程运行，公开语言中立的 HTTP+JSON 控制平面和 Worker 协议。实现语言不是应用语言要求。PHP Server 2.x 在此边界之后运行嵌入式 PHP 引擎，已冻结在 2.11.8，不再发布新版本。

## 只适用于 PHP 团队吗？ {#is-this-only-for-php-teams}

不是。[Go](./go.md)、PHP、Python、Rust 和 [TypeScript](./typescript.md) 都有第一方 SDK。仅使用 Go、Python、Rust 或 TypeScript 的团队可将已发布的独立 Server 部署为基础设施，以各自 SDK 编写工作流和活动，通过公开协议通信。应用无需嵌入 Laravel，也不会因此变成 Laravel 应用。

运维部署已发布的 Server 镜像及其数据库。应用团队运行 Go、PHP、Python、Rust 或 TypeScript Worker 连接该端点。Server 拥有编排状态及公开控制平面/Worker 边界。Laravel 应用使用 PHP SDK 的 Laravel 桥接；其他地方都无需安装 Laravel。

需要以下能力时可使用独立 Server：
- **多语言工作流**：Go、PHP、Python、Rust 和 TypeScript 工作流及活动 Worker 共享同一持久化运行时
- **微服务编排**：编排不同语言编写的服务
- **集中式工作流运行时**：多个应用共享一个工作流引擎
- **非 Laravel 环境**：在 Laravel 之外使用 Durable Workflow

如果目前在运行嵌入式 Laravel 库或 Workflow v1，请按照[将 Laravel 应用迁移到服务模式](/docs/laravel-adoption/)在现有应用旁部署 Server、连接 Worker，并仅将新的工作流启动路由到 Server。

滚动发布 Worker 构建群、排空旧构建群，或回滚时保持长期运行固定在兼容执行器上，请参考 [Worker 兼容性与路由](/docs/polyglot/worker-compatibility-routing)。

需要 PHP Server 2.x 从 `GET /api/cluster/info` 公开的角色词汇、进程类别、权限边界、故障域或迁移路径时，参阅 [Server 角色拓扑](/docs/polyglot/server-role-topology)。原生 3.x Server 以单一进程运行，不公开拓扑清单。

## 快速开始 {#quick-start}

### 已发布镜像与 SQLite {#published-image--sqlite}

无需源码运行 Server 的最快方式是已发布的 Docker 镜像。原生镜像默认使用 `/app/database/database.sqlite` 处的 SQLite；将 `/app/database` 挂载到卷上，使数据库在替换容器后仍得以保留：

```bash
server_image=%%artifact.serverDockerHubImage%%
export DW_AUTH_TOKEN=dev-token

docker volume create durable-workflow-server-quickstart

docker rm -f durable-workflow-server >/dev/null 2>&1 || true
docker run -d --name durable-workflow-server \
  -p 127.0.0.1:8080:8080 \
  -v durable-workflow-server-quickstart:/app/database \
  -e DW_AUTH_TOKEN="$DW_AUTH_TOKEN" \
  "$server_image"

until curl -sf http://localhost:8080/api/ready >/dev/null; do sleep 1; done
curl http://localhost:8080/api/health
curl -H "Authorization: Bearer $DW_AUTH_TOKEN" \
  http://localhost:8080/api/cluster/info \
  | jq '{version, implementation}'
```

首次启动时，Server 会创建数据库模式和 `default` 命名空间。即使 SDK Worker 已停止，同一进程也会触发持久定时器和计划，并执行维护任务，包括活动超时处理。无需 bootstrap 命令、队列 Worker 或调度器。未设置 `DW_AUTH_TOKEN` 时，Server 会拒绝启动。

API 绑定回环地址，`dev-token` 只用于此本地练习。远程访问应使用带自有凭据、TLS 和网络访问控制的 Compose 部署。

练习结束后删除此本地容器和数据库：

```bash
docker rm -f durable-workflow-server
docker volume rm durable-workflow-server-quickstart
```

### 已发布镜像与 Compose {#published-image--compose}

需要由 MySQL 支持的、无需源码的栈时，使用已发布的 Compose 制品。从所选发布获取该文件并固定镜像：

```bash
curl -fsSLO %%artifact.serverComposeUrl%%

export %%artifact.serverImageEnv%%
export DW_AUTH_TOKEN=dev-token

docker compose -f docker-compose.published.yml up -d --wait
curl -H "Authorization: Bearer $DW_AUTH_TOKEN" \
  http://localhost:8080/api/cluster/info \
  | jq '{version, implementation}'
```

该栈包含原生 Server 和 MySQL。未设置 `DW_AUTH_TOKEN` 时，Compose 会拒绝启动。生产 env 文件、备份和升级见[部署指南](/docs/deployment#single-node-production)。

升级到 native 3.10.0（包括从 3.9.x）必须在重启前[显式升级 schema](../deployment.md#native-schema-upgrade-3-10)。更早版本还需中间步骤。请备份数据库和外部 payload 存储；回退会恢复此备份。

### 端口 {#ports}

| 服务 | 端口 | 用途 |
|---------|------|---------|
| Server API | 8080 | 控制平面与 Worker 协议端点，默认在 `127.0.0.1` 上发布（`SERVER_BIND_ADDRESS`、`SERVER_PORT`） |
| MySQL | 3306 | 数据库，仅可在 Compose 网络内访问 |

## 配置 {#configuration}

Server 使用环境变量配置。以下汇总主要设置，完整运维 `DW_*` 契约见 [Server 配置参考](/docs/polyglot/server-config-reference)。

### 数据库 {#database}

```bash
DB_CONNECTION=mysql
DB_HOST=mysql
DB_PORT=3306
DB_DATABASE=workflow
DB_USERNAME=workflow
DB_PASSWORD=secret
```

声明的基线为 MySQL 8.0、PostgreSQL 13 和 SQLite 3.35。[数据库表](./database-support.md)区分这些兼容性声明、确切源码测试与已发布镜像验证。原生 Server 接受 `DB_CONNECTION=sqlite`（默认）、`mysql`、`mariadb` 或 `pgsql`，并等待尚未接受连接的 MySQL 或 PostgreSQL 数据库。

### 身份验证 {#authentication}

原生 Server 使用令牌认证。必须设置共享 `DW_AUTH_TOKEN`：未设置时 Server 会拒绝启动，且该令牌对所有角色均有效。

```bash
DW_AUTH_DRIVER=token
DW_AUTH_TOKEN=your-secret-token-here
```

所有请求必须发送 `Authorization: Bearer your-secret-token-here`。

如需为客户端实现最小权限，请添加角色令牌，并为 Worker 和应用分配权限更窄的令牌。请像对待管理员令牌一样对共享令牌保密；原生 Server 拒绝 `DW_AUTH_BACKWARD_COMPATIBLE=false`，因此无法禁用共享令牌。

```bash
DW_AUTH_DRIVER=token
DW_AUTH_TOKEN=shared-secret
DW_WORKER_TOKEN=worker-secret
DW_OPERATOR_TOKEN=operator-secret
DW_ADMIN_TOKEN=admin-secret
```

Worker 令牌允许注册、轮询、心跳和完成工作。运维令牌允许启动、列出、发送信号、查询、更新、修复、取消、终止、归档和观察工作流。管理员令牌可访问命名空间、保留管理等管理端点。

原生 Server 拒绝 `signature` 驱动。发布镜像也拒绝 `DW_AUTH_DRIVER=none`，因为它会将每个请求都作为管理员放行。

### 保留 {#retention}

Server 根据命名空间保留策略选择待清理的已关闭运行历史。默认有界时长通过以下值配置：

```bash
DW_HISTORY_RETENTION_DAYS=30
```

每次扫描使用命名空间的**当前**策略。更改时长也影响变更前已关闭的历史，不会从更新日起为每次运行重新计算保留期。

| 策略变化 | 对保留的关闭运行的影响 |
| --- | --- |
| 缩短有界保留 | 旧运行可在下次扫描时符合条件。 |
| 延长有界保留 | 仍保留的运行可能不再符合条件，已清理历史不会恢复。 |
| 改为 `forever` | 扫描不选择运行，显式保留清理也跳过。 |
| 从 `forever` 改回 `bounded` | 必须提供 `retention_days`，已有关闭历史按此时长判断。 |

例如在 **10 月 19 日 12:00 UTC**，**10 月 1 日 12:00 UTC** 关闭的运行已存在 18 天，超出 7 天窗口但仍在 90 天窗口内。从 90 天改为 7 天会立即使其符合条件，后续清理可处理它。扫描采用严格早于比较，恰好处于截止时刻的运行不在该次选择中。

#### 检查保留策略变更 {#review-a-retention-change}

缩短保留期前，应检查关闭时间并保存所需历史。通过[历史导出 API](./server-api-reference.md#workflow-control-plane)导出重要运行，并保留可恢复的数据库及外部载荷备份。重放导出必须保留引用的载荷对象，不能替代数据库和存储备份。

##### 预览并应用保留策略变更 {#preview-and-apply-a-retention-change}

原生 Server 3.30.0 及更高版本可以在拟议策略生效前展示其影响，并且只在该预览仍然有效时应用它。两个路由都需要管理员凭据。PHP Server 2.x 和更早的原生版本不提供这些路由。下文介绍的 `PUT /api/namespaces/{namespace}` 保持不变。它仍会立即激活策略，不需要计划或确认，因此现有客户端可以继续工作。

使用拟议的 `retention_mode` 和 `retention_days` 请求计划。这些字段遵循命名空间更新的规则，省略的字段保持当前值。可选的 `scan_limit`（默认 1000，最多 10000）限制每项计数。可选的 `hold_scan_limit`（默认 100，最多 1000）限制检查保留约束的运行数量。

```bash
curl -sS -X POST "$DURABLE_WORKFLOW_SERVER_URL/api/namespaces/orders-prod/retention-plan" \
  -H "Authorization: Bearer $DW_ADMIN_TOKEN" \
  -H "X-Durable-Workflow-Control-Plane-Version: 2" \
  -H "Content-Type: application/json" \
  -d '{"retention_mode":"bounded","retention_days":7}'
```

计划不写入任何内容。它不更改策略，不标记运行，不获取载荷对象，也不清理任何内容。应用前，请检查 `durable-workflow.v2.retention-plan.v1` 响应中的以下字段：

| 字段 | 含义 |
| --- | --- |
| `current_policy`、`proposed_policy` | 每个策略及其截止时间。 |
| `retroactive` | 当拟议策略使当前策略保留的已关闭运行变为可清理时为 `true`，例如缩短天数，或用有界策略替换 `forever`。 |
| `changes` | 已关闭且未归档的运行中，变为可清理的（`newly_eligible`）、不再可清理的（`no_longer_eligible`）、仍可清理的（`unchanged_eligible`）和仍被保留的（`unchanged_retained`）。每组按从旧到新列出最多五个示例运行。 |
| `exclusions` | 早于拟议截止时间的已归档运行（`archived`）、`forever` 拟议策略保留的已关闭运行（`forever`）以及未关闭的运行（`not_terminal`）。还包括可清理但当前清理会跳过的运行，原因是仍未结束的被放弃活动（`detached_activity_hold`）、Server 无法处理的载荷引用（`external_payload_cleanup_unavailable`）或有效的在线备份保留约束（`backup_hold`）。 |
| `policy_revision`、`plan_revision` | 应用时必须回传的值。`policy_revision` 标识命名空间的当前策略。`plan_revision` 将计划绑定到该策略和这一确切的拟议策略。 |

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

检查和策略更新在同一个写事务中执行，因此其间不会插入其他策略变更。出现以下情况时，应用会被拒绝，且不做任何更改：

| 状态和原因 | 起因 | 下一步 |
| --- | --- | --- |
| `409 retention_policy_revision_stale` | 计划之后命名空间已更改。响应包含当前的 `policy_revision`。 | 请求并检查新的计划。 |
| `409 retention_plan_revision_mismatch` | 发送的策略不是计划中的策略。 | 发送计划中的策略，或先为此策略生成计划。 |
| `422 retention_pruning_confirmation_required` | 拟议策略具有追溯性，且 `confirm_retroactive_pruning` 不为 `true`。 | 检查新变为可清理的运行和备份，然后确认。 |
| `422` 验证错误、`422 invalid_namespace_definition` | 缺少修订值，或拟议策略违反命名空间更新的规则。 | 更正请求，若拟议策略改变则重新生成计划。 |

被接受的应用以 `durable-workflow.v2.retention-apply.v1` 模式响应。它报告 `applied_at`、`retroactive`、`confirmed_retroactive_pruning`、`previous_policy` 及其 `previous_policy_revision`，以及已应用的 `policy` 及其新的 `policy_revision`。更改保留模式或天数的计划不能应用两次，因为应用它会改变修订值。提议当前模式和天数的计划不会改变策略，但仍会更新 `updated_at`，这可能使该命名空间的其他待应用计划过期。只有在存储的 `updated_at` 未改变时（在 PostgreSQL、MySQL 和 MariaDB 上即存储的秒值相同），再次应用才会被接受，并重写相同的策略。否则会因过期而被拒绝。

应用只更改命名空间的策略。它不标记、不归档也不清理任何运行，也不会开始宽限期。策略从 `applied_at` 起生效。之后每次保留清理都会删除早于当时截止时间的已关闭、未归档运行。这可能包括计划之后才关闭或超过期限的运行，并会跳过当时已归档或受保留约束的运行。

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

检查当前命名空间策略及有界的符合清理条件运行列表：

```bash
curl -sS "$DURABLE_WORKFLOW_SERVER_URL/api/system/retention?limit=100" \
  -H "Authorization: Bearer $DW_ADMIN_TOKEN" \
  -H "X-Namespace: orders-prod" \
  -H "X-Durable-Workflow-Control-Plane-Version: 2"
```

`cutoff` 描述当前扫描边界。`expired_run_count` 统计返回的 ID，最多 `scan_limit`，不是整个积压数量。`scan_pressure: true` 表示已达到上限。此读取不删除历史。

更新不是清理预览，也没有宽限期。策略改变后，普通 Worker 心跳即可触发小规模、受节流的保留清理。Server 每分钟运行一次的维护循环和显式系统操作也可处理符合条件的运行。必须在缩短策略**之前**备份并检查。

#### 清理与保护 {#retention-cleanup-and-protections}

不带 `run_ids` 的 `POST /api/system/retention/pass` 按当前策略选择到期运行，最多达到限制。检查响应的 `pruned`、`skipped`、`failed` 及逐运行原因，区分入选与实际删除完成。

:::warning 显式运行 ID 绕过年龄扫描

指定 `run_ids` 会直接定位这些已关闭运行，包括比当前有界保留窗口更年轻的运行，并不是与到期列表取交集。应把每个目标当作破坏性操作检查；普通按年龄清理请省略 `run_ids`。

:::

保留清理跳过已归档运行与配置为 `forever` 的命名空间。归档只在同一数据库保留历史，并非独立备份。未完成的分离活动等其他保留约束也可阻止删除。应检查返回原因，不要假定选中就已删除。

记录需要超过 1 至 365 天有界窗口时，应选择在数据库保留历史，或维护独立的已验证导出。[长期历史流程](../retention.md#keeping-history-beyond-database-retention)说明 `CloseTime` 选择、分页、外部字节和清理前对账。已发布 API 无取消归档操作，因此归档运行以后也不能通过 Server 保留清理删除。

清理移除历史、相关明细及符合条件的外部载荷，之后延长策略无法恢复。

历史导出保留外部引用，而不是对象的独立副本。在 native Server 3.0.3 或更高版本上，`dw workflow:history-archive`（dw 2.13.0 或更高版本、管理员凭据）可写出自包含且经过验证的归档。归档包含导出、导出所引用的每个外部对象的确切字节、记录这些对象摘要的清单以及回执。保留策略清理该运行之后，或在没有 Server 及其载荷存储的情况下，归档仍可读取。参见[历史归档命令](./cli-reference.md#history-archives)和 Server 的[归档格式指南](https://github.com/durable-workflow/server/blob/main/docs/history-archives.md)。native Server 3.30.0 仅新增离线验证命令 `durable-workflow-server history-archive verify`。还应拒绝已清理的历史，不要信任其 `history_complete` 标记；已知的错误完整性问题仍在 [Workflow #856](https://github.com/durable-workflow/workflow/issues/856) 中保持未解决状态。

### 命名空间 {#namespaces}

原生 Server 在启动时创建数据库模式的同时创建 `default` 命名空间，省略命名空间请求头的请求使用 `default`。如果 `DW_DEFAULT_NAMESPACE` 设为 `default` 以外的值，原生 Server 会拒绝启动。在 PHP 2.x 上，`server-bootstrap` 命令执行迁移并初始化命名空间，`DW_DEFAULT_NAMESPACE` 可更改请求省略该请求头时采用的命名空间：

```bash
DW_DEFAULT_NAMESPACE=default
```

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

`/api/ready` 是部署准入门。只有当进程内定时器与维护循环正在运行且健康，并且 Server 能读取其 schema 所需的每张表时，才返回 `200 OK`：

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

原生 Server 没有迁移检查、发布安全判断或引导准入门。它在启动时创建或检查自身 schema；在 [原生接管](%%artifact.serverTakeoverRunbookUrl%%) 执行之前，它拒绝针对 PHP 数据库或未知数据库启动。

### Server 能力 {#server-capabilities}

```bash
curl http://localhost:8080/api/cluster/info \
  -H "Authorization: Bearer $TOKEN"
```

返回构建标识、能力标志、协议清单、限制，以及由 `X-Namespace`（或 `namespace` 查询参数，否则为 `default`）指定的命名空间的发现信息。以下为 3.5.0 镜像的节选输出：

```json
{
  "version": "3.5.0",
  "implementation": "rust",
  "development": false,
  "server_id": "2145ce2abb12",
  "default_namespace": "default",
  "supported_sdk_versions": {
    "php": ">=3.8.1,<4.0.0",
    "python": ">=2.13.0,<3.0.0",
    "rust": ">=4.10.3,<5.0.0",
    "cli": ">=2.0.0,<3.0.0"
  },
  "client_compatibility": {
    "schema": "durable-workflow.v2.client-compatibility",
    "version": 2,
    "authority": "protocol_manifests",
    "fail_closed": true,
    "...": "..."
  },
  "capabilities": {
    "workflow_tasks": true,
    "activity_tasks": true,
    "signals": true,
    "queries": true,
    "updates": true,
    "schedules": true,
    "child_workflow_start_turn": true,
    "condition_wait_occurrence_deadline": true,
    "timer_runtime_contract": false,
    "payload_codecs": ["avro"],
    "response_compression": []
  },
  "control_plane": {
    "version": "2",
    "request_contract": { "schema": "durable-workflow.v2.control-plane-request.contract", "version": 1, "...": "..." }
  },
  "worker_protocol": {
    "version": "1.20",
    "server_capabilities": {
      "supported_workflow_task_commands": ["schedule_activity", "start_timer", "complete_workflow", "..."],
      "query_tasks": true,
      "workflow_updates": true,
      "sticky_execution": { "supported": true, "...": "..." },
      "sticky_history_suffix": { "supported": true, "version": 1 },
      "activity_workflow_continuation": { "version": 1, "...": "..." },
      "...": "..."
    }
  },
  "namespace": { "name": "default", "exists": true, "status": "active", "...": "..." },
  "limits": { "max_payload_bytes": 2097152, "...": "..." },
  "structural_limits": { "...": "..." },
  "discovery": {
    "mode": "compatibility",
    "operator_metrics_path": "/api/system/operator-metrics",
    "task_repair_path": "/api/system/repair"
  },
  "native_unqualified": {
    "topology": "Native runs as one process role and publishes no topology manifest.",
    "...": "..."
  },
  "payload_codec": "avro",
  "qualified_for_php_takeover": false
}
```

面向客户端代码的关键字段说明：

- 构建版本是 `version`，而不是 `server_version`。在原生 Server 上，`implementation` 为 `"rust"`。
- 调用 API 之前，请检查 `control_plane.version` 和 `worker_protocol.version`。原生 3.5.0 提供控制平面 `2` 与 Worker 协议 `1.20`，并接受发送 `1.0` 至 `1.20` 之间任一协议版本的 Worker 请求。
- 自 3.5.0 起，`worker_protocol.server_capabilities` 声明 `sticky_execution` 和 `sticky_history_suffix`。自 3.4.0 起还声明 `activity_workflow_continuation`。自 3.31.2 起，该对象还在 `supported_versions` 中包含 `2`，并带有 `v2` 成员。PHP SDK 3.38.0 及更高版本的 worker 在 Server 声明版本 2 时默认使用它，否则以普通方式完成 activity。更早版本的 PHP SDK worker 只有在自行启用后才会使用该能力。在我们对 200 个五步 workflow 的基准测试中，版本 2 将中位总耗时缩短了 27–29%（[测量结果](https://github.com/durable-workflow/server/issues/1181#issuecomment-7236357754)）。
- 工作流任务命令位于 `worker_protocol.server_capabilities.supported_workflow_task_commands`。
- 值为 `false` 的能力标志表示原生 Server 不提供的功能或已发布契约。`response_compression` 为空，因为原生 Server 发送未压缩的响应。
- `native_unqualified` 列出原生 Server 省略的每个 PHP 2.x 响应成员及其原因，其中包括 `topology`。
- 自 3.1.0 起，原生 Server 也提供 `supported_sdk_versions` 和 `client_compatibility`，CLI 的 `server:info` 和 `doctor` 会读取它们。`client_compatibility.authority` 为 `"protocol_manifests"`：调用 API 之前，请检查协议清单，而不是 SDK 版本范围。
- 唯一的载荷编解码器是 Avro：`capabilities.payload_codecs` 恰好为 `["avro"]`。
- `qualified_for_php_takeover` 始终为 `false`。它描述的是正在运行的 Server（启动时从不接管数据库），而不是表示 `upgrade-takeover` 是否会接受某个数据库。
- 响应还携带 `auth_composition_contract`、`principal_attribution_contract`、`service_catalog_read_contract` 和 `message_streams_contract` 清单。
- `worker_protocol` 只包含 `version`、`server_capabilities`，以及从 3.31.5 起描述默认 Worker 请求头准入的 `negotiation`。原生 Server 不公开 PHP 2.x 的任何外部执行清单：没有 `external_execution_surface_contract`、`external_task_input_contract`、`external_task_result_contract`、`invocable_carrier_contract` 或 `external_executor_config_contract`，并且 `capabilities.external_executor_config_contract` 和 `capabilities.invocable_carrier_contract` 为 `false`。参见[外部执行接口](/docs/polyglot/external-execution)。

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

调整 Worker 注册槽位、Server 有效租约上限、每分钟分派预算和查询任务背压，请参阅[任务队列准入](/docs/polyglot/task-queue-admission)。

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

任务队列命令包含工作流任务、活动任务和查询任务的准入状态，可区分缺少 Worker、槽位饱和、Server 有效租约或分派速率节流，以及查询溢出。

## 操作界面（Waterline） {#operator-ui-waterline}

Server 3.52.1 及更高版本从自己的端口提供操作界面 Waterline。它默认关闭，用一个设置即可启用：

```dotenv
DW_WATERLINE_ENABLED=true
```

然后打开 `https://<server>/waterline/`，使用 `viewer`、`operator` 或 `admin` 令牌登录。`DW_WATERLINE_PATH` 可将其移到另一个绝对路径。该 UI 仅提供英文，不从其他主机加载任何内容，也不发送遥测数据。[监控](/docs/monitoring#built-in-waterline)概述了登录、会话和代理。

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

任务队列可见性用于判断落后是因为持久化积压增长、Worker 缺少空闲槽位，还是 Server 准入限制。`GET /api/task-queues` 返回每队列摘要，`GET /api/task-queues/{taskQueue}` 展开 `pollers` 与 `current_leases`。两者均提供 `stats.approximate_backlog_count`、`stats.approximate_backlog_age_seconds` 以及按类型的 `stats.workflow_tasks.*` / `stats.activity_tasks.*` 就绪与租约计数。详情还包括 `admission`，便于区分 Worker 容量压力与 Server 队列/查询节流。集群级流入与分派率见 `operator_metrics.backlog.tasks_added_last_minute` 和 `operator_metrics.backlog.tasks_dispatched_last_minute`，单队列对比使用 `stats.tasks_added_last_minute` 与 `stats.tasks_dispatched_last_minute`。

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
4. 仅 PHP 2.x：Server 实例之间是否共享缓存后端？

### 长轮询连接立即超时 {#long-poll-connections-timing-out-immediately}

**检查：**
1. 负载均衡超时是否高于长轮询超时（默认 60 秒）？
2. 仅 PHP 2.x：缓存驱动是否支持原子锁？用 `php artisan workflow:v2:doctor --strict` 验证。
3. 仅 PHP 2.x：Server 能否连接 Redis？

### 数据库连接错误 {#database-connection-errors}

**检查：**
1. 数据库主机和端口正确吗？
2. 凭据有效吗？
3. 数据库存在吗？
4. 原生：Server 启动时是否记录了数据库模式拒绝？在完成[原生接管](%%artifact.serverTakeoverRunbookUrl%%)之前，它会拒绝 PHP 或未知数据库。PHP 2.x：是否执行迁移？ `php artisan migrate:status`

### 身份验证失败 {#auth-failures}

**检查：**
1. `DW_AUTH_DRIVER` 与客户端认证方式匹配吗？
2. Server 与客户端的令牌（在 PHP 2.x 上也可能是 HMAC 密钥）是否相同？
3. 是否发送 `Authorization: Bearer $TOKEN` 或 HMAC 签名请求头？

## 了解更多 {#learn-more}

- [Worker 协议参考](/docs/polyglot/worker-protocol)：完整 Worker API 契约
- [将 Laravel 应用迁移到服务模式](/docs/laravel-adoption/)：将嵌入式或 v1 Laravel 应用迁移到 Server
- [Python SDK](/docs/polyglot/python)：构建 Python Worker
- [CLI](/docs/polyglot/cli)：命令行接口
- [Server 仓库](https://github.com/durable-workflow/server)：源码、问题和发布
