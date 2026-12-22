---
sidebar_position: 3
title: Server API 参考
description: Durable Workflow Server 控制平面、Worker 平面、命名空间、存储、计划及系统端点的 HTTP 参考。
tags:
  - server
  - API
  - reference
  - control-plane
keywords:
  - Durable Workflow Server API
  - 控制平面版本头
  - Worker 协议端点
  - 外部负载存储 API
---

# Server API 参考 {#server-api-reference}

独立 Server 提供带版本的 HTTP+JSON API。构建直接调用 Server 的 SDK、脚本、桥接适配器或运维操作手册时，请使用本页。部署和配置见 [Server 指南](/docs/polyglot/server)，调用 `dw` 命令时见 [CLI 命令参考](/docs/polyglot/cli-reference)。

## 请求头与版本管理 {#headers-and-versioning}

除非 Server 配置其他认证驱动，否则所有认证请求都使用 bearer 令牌：

```http
Authorization: Bearer <token>
X-Namespace: default
Content-Type: application/json
Accept: application/json
```

控制平面路由要求：

```http
X-Durable-Workflow-Control-Plane-Version: 2
```

Worker 平面路由要求：

```http
X-Durable-Workflow-Protocol-Version: 1.0
```

Server 通过 `GET /api/cluster/info` 公布受支持版本和机器可读契约。客户端应先在此发现版本，再启动长时间运行的自动化。缺失或不支持的控制平面版本默认拒绝，并返回 `missing_control_plane_version` 或 `unsupported_control_plane_version` 等具名原因。

验证、代码生成和偏移检查应使用规范性的[平台协议规范](/docs/platform-protocol-specs)目录，而非本自然语言参考。该目录链接控制平面 OpenAPI 文档、Worker 协议 OpenAPI 和 AsyncAPI 文档、`cluster_info` JSON Schema，以及相关历史、Waterline 和修复/可操作性模式。

## 发现与健康 {#discovery-and-health}

这些路由供负载均衡器、SDK 引导及兼容性检查使用。

| 方法 | 路径 | 认证 | 用途 |
| --- | --- | --- | --- |
| `GET` | `/api/health` | 否 | 存活探测：`status` 和一项数据库检查。 |
| `GET` | `/api/ready` | 否 | 就绪探测：`status` 以及决定它的各项数据库检查。 |
| `GET` | `/api/cluster/info` | 是 | Server 标识、支持的 SDK 范围、控制平面契约、Worker 协议契约、负载编解码器、限制及功能能力。 |

示例：

<!-- docs-example id="server.cluster-info.curl" -->
```bash
curl -sS "$DURABLE_WORKFLOW_SERVER_URL/api/cluster/info" \
  -H "Authorization: Bearer $DURABLE_WORKFLOW_AUTH_TOKEN" \
  -H "X-Namespace: default" | jq '.control_plane.version, .worker_protocol.version'
```

`/api/cluster/info` 有意不要求控制平面版本头，因为它就是公布受支持版本的端点。如何根据响应作出判断，参见[查询 Server 支持的功能](./discover-server-support.md)。

:::note PHP Server 2.x
本节其余部分介绍 PHP Server 2.x。原生 Server 3.x 不发送 `topology`、`coordination_health`、`checks.migrations` 或 `checks.workflow_v2`，也从不返回 `topology_role_unavailable`。
:::

### 公开拓扑摘要 {#public-topology-summary}

`GET /api/health` 和 `GET /api/ready` 都依据已实现的健康摘要契约返回顶层 `topology` 对象。在控制平面认证、命名空间解析或更全面的 `/api/cluster/info` 发现成功之前，需要识别哪个节点响应了探测时，请使用它。

公开摘要始终包含：

- `topology.schema`
- `topology.version`
- `topology.current_shape`
- `topology.current_process_class`
- `topology.current_roles`
- `topology.execution_mode`
- `topology.matching_role.queue_wake_enabled`
- `topology.matching_role.shape`
- `topology.matching_role.wake_owner`
- `topology.matching_role.task_dispatch_mode`
- `topology.matching_role.partition_primitives`
- `topology.matching_role.backpressure_model`
- `topology.matching_role.discovery_limits.poll_batch_cap`
- `topology.matching_role.discovery_limits.availability_ceiling_seconds`
- `topology.matching_role.discovery_limits.wake_signal_ttl_seconds`
- `topology.matching_role.discovery_limits.workflow_task_lease_seconds`
- `topology.matching_role.discovery_limits.activity_task_lease_seconds`

`topology.matching_role.discovery_limits` 是固定的匹配角色数值契约：`poll_batch_cap` 是每次轮询返回的就绪任务行最大批量；`availability_ceiling_seconds` 是应用到 `available_at` 的跨后端容差，使刚就绪的任务能承受亚秒级时间戳漂移；`wake_signal_ttl_seconds` 是默认 `CacheLongPollWakeStore` 信号 TTL；`workflow_task_lease_seconds` / `activity_task_lease_seconds` 是默认工作流和活动任务租约时长。收紧任何值都是协议级变更，因为 Worker 和下游工具将它们作为权威匹配角色契约读取；重命名字段也是协议级破坏性变更。

即使顶层就绪 `status` 为 `not_ready`，`/api/ready` 仍返回相同 `topology` 块，使探测在引导阻塞存在时仍能区分 `server_http_node`、`scheduler_node`、`matching_node` 和 `execution_node` 响应。

示例：

<!-- docs-example id="server.health.topology.curl" -->
```bash
curl -sS "$DURABLE_WORKFLOW_SERVER_URL/api/health" | jq '{
  status,
  topology: {
    schema: .topology.schema,
    version: .topology.version,
    current_shape: .topology.current_shape,
    current_process_class: .topology.current_process_class,
    current_roles: .topology.current_roles,
    execution_mode: .topology.execution_mode,
    matching_role: .topology.matching_role
  }
}'
```

### 就绪阻塞项 {#readiness-blockers}

`GET /api/ready` 返回顶层 `status` 及机器可读 `checks`。两项检查决定 Server 能否安全评估发布安全健康：

- `checks.migrations` 是引导和迁移准入检查。它公布 `repository_exists`、`pending_migrations`、`adoptable_migrations`、`blocking_migrations`、`missing_tables`、`operator_surface` 和 `readiness_contract`。
- `adoptable_migrations` 表示现有工作流表只需补登记迁移历史。Server 保持就绪并报告 `status: "warning"`，使运维人员能在下一次迁移轮次前安排登记。
- `blocking_migrations` 表示仍需发布安全迁移记录。Server 默认拒绝服务，返回 `status: "pending"` 及 `remediation` 字符串，不会假装集群已是当前版本。
- `operator_surface.available` 和 `operator_surface.required_tables` 告诉你 v2 运维接口是否具备启动后解释发布安全所需的持久表。
- `readiness_contract.version` 固定脚本解析这些就绪字段时应预期的安装和登记契约修订版。
- `checks.workflow_v2` 对应跨所有命名空间的发布安全结论。缺少就绪前提时，它报告 `status: "blocked"` 并添加 `blocked_by`、`message` 和 `remediation`，不会假装集群健康。

示例：

<!-- docs-example id="server.ready.blockers.curl" -->
```bash
curl -sS "$DURABLE_WORKFLOW_SERVER_URL/api/ready" | jq '{
  status,
  migrations: {
    status: .checks.migrations.status,
    adoptable_migrations: .checks.migrations.adoptable_migrations,
    blocking_migrations: (.checks.migrations.blocking_migrations | map(.migration)),
    missing_tables: .checks.migrations.missing_tables,
    operator_surface: .checks.migrations.operator_surface,
    readiness_contract: .checks.migrations.readiness_contract
  },
  workflow_v2: {
    status: .checks.workflow_v2.status,
    blocked_by: .checks.workflow_v2.blocked_by,
    remediation: .checks.workflow_v2.remediation
  }
}'
```

### 集群拓扑清单 {#cluster-topology-manifest}

`/api/cluster/info` 还按 `durable-workflow.v2.role-topology` 模式返回节点的 `topology` 清单。应通过此清单发现节点当前以 `standalone_server`、`embedded` 还是 `split_control_execution` 运行、拥有哪些角色，以及 Server 对 `matching_role`、`shape_assignments`、`authority_boundaries`、`failure_domains`、`scaling_boundaries` 和 `migration_path` 的预期。同一响应还公布该节点的实时发布安全状态。

按以下方式阅读清单：

- `topology.current_shape`、`topology.current_process_class`、`topology.current_roles` 和 `topology.execution_mode` 告诉你节点实际提供哪种角色形态。这些字段描述响应节点，不描述整个集群。
- `topology.role_vocabulary` 是合法 v2 角色名称的固定列表。
- `topology.matching_role.queue_wake_enabled`、`topology.matching_role.shape`、`topology.matching_role.wake_owner`、`topology.matching_role.task_dispatch_mode`、`topology.matching_role.partition_primitives` 和 `topology.matching_role.backpressure_model` 告诉你广泛的就绪任务发现是在 Worker 内执行还是通过专用匹配角色扫描执行、哪个进程负责扫描、哪些路由维度保持稳定，以及当前 v2 强制执行什么持久准入边界。
- `topology.matching_role.discovery_limits` 公布固定的匹配角色数值契约：`poll_batch_cap`、`availability_ceiling_seconds`、`wake_signal_ttl_seconds`、`workflow_task_lease_seconds` 和 `activity_task_lease_seconds`。用它们验证部署符合文档中的匹配角色契约；包在 `dw server:info`、运维指标快照和命名空间作用域健康接口中输出相同标识符。
- `topology.role_catalog` 和 `topology.authority_surfaces` 将角色名称映射到自动化在响应节点上应预期的接口、持久写入接口及读取路径。
- `topology.shape_assignments` 是每种受支持形态的机器可读进程类别清单。需要将响应节点映射到文档中的进程类别时，将当前角色组合与该表比较。
- `topology.supported_topologies` 汇总产品支持的部署族及每个族预期的节点类别。
- `coordination_health` 在一个机器可读块中汇总集群级发布和兼容性风险。除 `status` 和 `http_status` 外，当缺失迁移或数据库不可达等上游就绪问题阻塞发布安全评估时，还可公布 `blocked_by`、`message` 和 `remediation`。
- `coordination_health.checks[]` 始终包含固定的 `activity_path` 检查，与 `worker_compatibility`、`task_transport`、`routing_health`、`durable_resume_paths` 及投影/调度器检查并列。`activity_path` 是活动侧对应于 `task_transport` 的检查：它暴露从调度到启动、从启动到关闭、从调度到关闭或心跳截止时间已过却未被强制执行的活动（`timeout_overdue`、`oldest_timeout_overdue_at`、`max_timeout_overdue_age_ms`），以及持续的活动重试积压（`retrying`、`oldest_retrying_started_at`、`max_retrying_age_ms`）。重命名此检查属于协议级变更。
- `coordination_health.routing_drains` 汇总跨命名空间和队列正在排空的构建 ID 群组。用 `queues_with_drains` 和每队列的 `build_ids` 条目查看哪里有意让流量避开正在排空的 Worker。
- `execution_mode` 区分 `local_queue_worker` 嵌入式执行与 `remote_worker_protocol` Worker 协议执行。
- `split_control_execution` 是受支持的产品拓扑，不是第二个 Server 产品或另一套 API。

示例：

<!-- docs-example id="server.cluster-info.topology.curl" -->
```bash
curl -sS "$DURABLE_WORKFLOW_SERVER_URL/api/cluster/info" \
  -H "Authorization: Bearer $DURABLE_WORKFLOW_AUTH_TOKEN" \
  -H "X-Namespace: default" \
  | jq '{
    current_shape: .topology.current_shape,
    current_roles: .topology.current_roles,
    execution_mode: .topology.execution_mode,
    matching_role: .topology.matching_role,
    coordination_health: {
      status: .coordination_health.status,
      http_status: .coordination_health.http_status,
      blocked_by: .coordination_health.blocked_by,
      queues_with_drains: .coordination_health.routing_drains.queues_with_drains
    }
  }'
```

这些字段背后的概念契约，包括角色词汇和迁移路径，见 [Server 角色拓扑](/docs/polyglot/server-role-topology)。

### 错误节点拓扑拒绝 {#wrong-node-topology-rejections}

响应节点没有托管端点所需 HTTP 控制接口时，经过认证的托管路由默认拒绝。检查在角色和协议版本验证后、命名空间解析前执行，因此错误节点请求不会泄露命名空间是否存在。

检查阻塞请求时，Server 返回 `503` 和 `reason: "topology_role_unavailable"`，并包含：

- `current_shape`：响应节点公布的拓扑形态。
- `current_process_class`：响应节点声明的进程类别，例如 `scheduler_node` 或 `execution_node`。
- `current_roles`：节点实际托管的角色。
- `required_roles`：端点所需的托管路由角色。
- `missing_roles`：响应节点缺失的 `required_roles` 子集。

控制平面路由在控制平面封装中返回该负载。Worker 协议路由在 Worker 协议封装中返回相同字段，并保留正常的 Worker 协议版本头。

请求落到仅运行调度器的节点时，`GET /api/workflows` 的错误节点响应示例：

```json
{
  "reason": "topology_role_unavailable",
  "message": "This node does not host the topology roles required for this endpoint.",
  "current_shape": "standalone_server",
  "current_process_class": "scheduler_node",
  "current_roles": ["scheduler"],
  "required_roles": ["api_ingress", "control_plane"],
  "missing_roles": ["api_ingress", "control_plane"]
}
```

即使节点没有托管当前 HTTP 控制接口，`GET /api/health`、`GET /api/ready` 和经认证的 `GET /api/cluster/info` 仍可用于存活检查和发现。

### 工作流引导准入检查 {#workflow-bootstrap-gate}

响应节点的 `checks.workflow_v2.status` 为 `blocked` 时，变更或服务工作流 v2 流量的认证路由也默认拒绝。检查在角色和协议版本验证后、命名空间解析前执行，因此在发布受阻期间发送的请求永远不会观察到命名空间是否存在。

检查触发时，Server 返回 `503` 和 `reason: "workflow_v2_blocked"`，并包含：

- `blocked_by`：阻止工作流 v2 安全服务的有序上游就绪阻塞项列表（例如 `migrations`）。
- `remediation`：面向运维人员、用于清除所列阻塞项的简短说明，与 `/api/ready` 的 `checks.workflow_v2.remediation` 字段一致。

受引导检查约束的路由族包括：

- **工作流启动与变更**：启动、描述、命令及针对运行的命令组中的每个 `/api/workflows` 路由（例如 `POST /api/workflows`、`POST /api/workflows/{workflowId}/signal/{signalName}`、`POST /api/workflows/{workflowId}/runs/{runId}/cancel`）。
- **计划变更**：`POST /api/schedules`、`PUT /api/schedules/{scheduleId}`、`DELETE /api/schedules/{scheduleId}`、`POST /api/schedules/{scheduleId}/pause`、`POST /api/schedules/{scheduleId}/resume`、`POST /api/schedules/{scheduleId}/trigger` 和 `POST /api/schedules/{scheduleId}/backfill`。
- **桥接适配器**：`POST /api/bridge-adapters/webhook/{adapter}`。
- **Worker 协议**：每个 `/api/worker` 和 `/api/worker/*` 路由，包括注册、心跳，以及工作流任务、查询任务和活动任务的轮询/完成/失败/心跳操作。

计划**读取**被有意豁免，让运维人员在恢复期间仍可检查计划状态：引导检查阻塞其他路由时，`GET /api/schedules`、`GET /api/schedules/{scheduleId}` 和 `GET /api/schedules/{scheduleId}/history` 继续提供服务。

控制平面路由在控制平面封装中返回引导检查负载，并包含 `X-Durable-Workflow-Control-Plane-Version` 头。Worker 协议路由在 Worker 协议封装中返回相同 `reason`、`blocked_by` 和 `remediation` 字段，并保留 `X-Durable-Workflow-Protocol-Version` 头，使 Worker 根据机器可读原因分支，而非从单独的 `503` 推断队列状态。

缺少发布安全迁移时，`POST /api/workflows` 的引导检查响应示例：

```json
{
  "reason": "workflow_v2_blocked",
  "message": "This node is not ready to serve workflow v2 traffic until bootstrap blockers are cleared.",
  "blocked_by": ["migrations"],
  "remediation": "Restore database connectivity and migrate the workflow tables before relying on workflow v2 rollout-safety health."
}
```

`/api/worker/*` 路由在 Worker 协议封装中返回相同负载，使 Worker SDK 能继续根据 `reason` 分支，并在上游阻塞项清除后重试。

### 命名空间作用域的系统健康 {#namespace-scoped-system-health}

`GET /api/system/health` 是单个命名空间的认证发布安全与协调健康接口。它要求管理员认证及 `X-Durable-Workflow-Control-Plane-Version: 2`，按普通控制平面请求规则解析命名空间，并返回 Server 实际评估的命名空间及当前 `health` 快照：

<!-- docs-example id="server.system-health.curl" -->
```bash
curl -sS "$DURABLE_WORKFLOW_SERVER_URL/api/system/health" \
  -H "Authorization: Bearer $DW_ADMIN_TOKEN" \
  -H "X-Namespace: orders-prod" \
  -H "X-Durable-Workflow-Control-Plane-Version: 2" \
  | jq '{namespace, status: .health.status, healthy: .health.healthy}'
```

负载字段含义如下：

- `namespace`：已评估发布/协调状态的命名空间。
- `health.status` 和 `health.healthy`：该命名空间顶层机器可读健康结论。
- `health.checks` 和 `health.categories`：各接口的就绪、兼容性、投影及协调信息。
- `health.operator_metrics`：打包在同一快照中的当前命名空间作用域队列、Worker 和修复指标。
- `health.structural_limits`：Server 为该命名空间强制执行的有效结构限制及相关诊断。

## 工作流控制平面 {#workflow-control-plane}

工作流路由是运维/控制平面路由，要求 operator 或 admin 角色及 `X-Durable-Workflow-Control-Plane-Version: 2`。

| 方法 | 路径 | 用途 |
| --- | --- | --- |
| `GET` | `/api/workflows` | 列出命名空间内的工作流运行，支持状态、类型、可见性查询、`page_size` 和 `next_page_token`。 |
| `POST` | `/api/workflows` | 启动工作流实例。 |
| `GET` | `/api/workflows/{workflowId}` | 描述某个工作流 ID 的当前运行。 |
| `GET` | `/api/workflows/{workflowId}/debug` | 返回有限诊断信息，用于调查卡住的运行。 |
| `GET` | `/api/workflows/{workflowId}/runs` | 列出某个工作流 ID 的运行。 |
| `GET` | `/api/workflows/{workflowId}/runs/{runId}` | 描述特定运行。 |
| `GET` | `/api/workflows/{workflowId}/runs/{runId}/debug` | 返回选定运行的有限诊断信息。 |
| `GET` | `/api/workflows/{workflowId}/runs/{runId}/history` | 分页读取运行历史事件。 |
| `GET` | `/api/workflows/{workflowId}/runs/{runId}/history/export` | 导出某次运行的归档重放包。 |

支持的字段、带类型比较、引号、优先级、错误和分页示例见[可见性查询语言](./visibility-query-language.md)。该列表语法不同于工作流的命名查询处理程序，也不同于 schedule 列表筛选器。

启动请求使用语言中立的控制平面结构：

<!-- docs-example id="server.workflow-start.curl" -->
```bash
curl -sS -X POST "$DURABLE_WORKFLOW_SERVER_URL/api/workflows" \
  -H "Authorization: Bearer $DURABLE_WORKFLOW_AUTH_TOKEN" \
  -H "X-Namespace: default" \
  -H "X-Durable-Workflow-Control-Plane-Version: 2" \
  -H "Content-Type: application/json" \
  -d '{
    "workflow_type": "orders.fulfillment",
    "workflow_id": "order-1001",
    "task_queue": "orders",
    "input": ["order-1001"],
    "memo": {"source": "api-reference"},
    "search_attributes": {"CustomerId": "cust-42"},
    "duplicate_policy": "fail"
  }'
```

`duplicate_policy` 只接受 `fail` 和 `use-existing`。省略该字段或发送 `null`
时使用 `fail`。工作流 ID 尚未使用时，两种策略都会创建一次运行。

| 策略 | 已存在活动运行 | 现有运行已关闭 |
| --- | --- | --- |
| `fail`（默认） | 拒绝重复启动。 | 拒绝重复启动。 |
| `use-existing` | 返回现有的 pending、running 或 waiting 状态运行，不再启动新运行。 | 拒绝重复启动。 |

两种策略都不会重新打开已关闭的运行。新的执行应使用新的工作流 ID。
`reject` 不是有效值，会返回 HTTP 422。

### 工作流命令 {#workflow-commands}

Server 也提供协作式 `request-cancellation` 路由。有时限清理契约及 Worker 要求见[协作式取消](/docs/polyglot/cancellation/)。

针对实例的命令路由操作某工作流 ID 的当前运行：

| 方法 | 路径 | 用途 |
| --- | --- | --- |
| `POST` | `/api/workflows/{workflowId}/signal/{signalName}` | 发送信号。 |
| `POST` | `/api/workflows/{workflowId}/query/{queryName}` | 执行只读查询。 |
| `POST` | `/api/workflows/{workflowId}/update/{updateName}` | 提交或执行更新。 |
| `POST` | `/api/workflows/{workflowId}/cancel` | 立即将运行关闭为已取消；不恢复工作流清理。 |
| `POST` | `/api/workflows/{workflowId}/terminate` | 强制终止。 |
| `POST` | `/api/workflows/{workflowId}/repair` | 请求 Server 修复可重试的卡住状态。 |
| `POST` | `/api/workflows/{workflowId}/archive` | 归档已关闭工作流运行。 |

针对运行的命令路由会明确拒绝历史或错误运行目标：

| 方法 | 路径 | 用途 |
| --- | --- | --- |
| `POST` | `/api/workflows/{workflowId}/runs/{runId}/signal/{signalName}` | 仅在选定运行仍为当前运行时发送信号。 |
| `POST` | `/api/workflows/{workflowId}/runs/{runId}/query/{queryName}` | 对选定运行执行查询。 |
| `POST` | `/api/workflows/{workflowId}/runs/{runId}/update/{updateName}` | 仅在选定运行仍为当前运行时提交或执行更新。 |
| `POST` | `/api/workflows/{workflowId}/runs/{runId}/cancel` | 仅在选定运行仍为当前运行时取消。 |
| `POST` | `/api/workflows/{workflowId}/runs/{runId}/terminate` | 仅在选定运行仍为当前运行时终止。 |
| `POST` | `/api/workflows/{workflowId}/runs/{runId}/repair` | 仅在选定运行仍为当前运行时修复。 |
| `POST` | `/api/workflows/{workflowId}/runs/{runId}/redrive` | 对所选的失败运行执行 redrive：启动一个复用其已完成步骤的后继运行。已经 redrive 过的运行会返回现有的后继运行，已用于另一次 redrive 的 `request_id` 会被拒绝。拒绝时返回 `reason`。参见 [对失败的运行执行 redrive](../failures-and-recovery.md#redrive)。 |
| `POST` | `/api/workflows/{workflowId}/runs/{runId}/archive` | 仅在选定运行为当前运行且已关闭时归档。 |

### 信号、查询与更新请求体 {#command-request-bodies}

信号、查询和更新路由接受一个 JSON 对象。原生 Server 读取以下成员，并忽略其他成员：

| 成员 | 信号 | 查询 | 更新 | 值 |
| --- | --- | --- | --- | --- |
| `input` | 是 | 是 | 是 | 参数，见下文。缺失、`null` 或为空表示没有参数。 |
| `request_id` | 是 | 否 | 是 | [命令键](#command-keys)：最多 255 个字符的字符串。以 `dw-bridge:` 开头（不区分大小写）的键会以 `422` 拒绝。 |
| `wait_for` | 否 | 否 | 是 | `accepted` 或 `completed`。 |
| `wait_timeout_seconds` | 否 | 否 | 是 | 1 到 60 的整数：调用等待 `wait_for` 的时长。 |
| `dry_run` | 是 | 否 | 否 | `true` 会以 `501` 和 `reason: "signal_dry_run_unavailable"` 拒绝，且不记录任何内容。 |

`input` 采用以下形式之一：

- **位置参数组成的 JSON 列表。** Server 将每个元素编码为 Avro 值：JSON 整数为 `long`，带小数部分的数字为 `double`，数组为列表，对象为字符串键映射。纯 JSON 无法表示字节。
- **不是封装的 JSON 对象。** 其成员值按文档顺序作为位置参数。
- **Avro 封装** `{"codec": "avro", "blob": "<base64>"}`，其 Value 为参数列表。用于字节，或你自行编码的值。
- **Avro JSON 封装** `{"codec": "avro-json", "value": …}`，用于 `GET /api/cluster/info` 公布了 Avro JSON 入口成员的路由。参见 [Avro JSON 与仅限严格 JSON 的 Worker](./avro-json-workers.md)。
- **运行时外部负载引用**（见下文），用于超过命名空间外部负载阈值的参数。

```json
{
  "input": ["Ada"],
  "request_id": "approve-order-1042"
}
```

更新还会以 `422` 拒绝旧的 `wait_policy` 成员。外围 HTTP 文档是 JSON，但 Server 将每个参数存储为 Avro 值。`arguments` 和 `idempotency_key` 不是这些请求体的成员；Server 会忽略它们。

### 信号与更新命令键 {#command-keys}

信号或更新请求体中的 `request_id` 是工作流实例上的命令键。原生 Server 3.9.2 及更高版本应用此契约，并在 `GET /api/cluster/info` 中以 `capabilities.command_request_keys` 公布。`X-Request-Id` 和 `X-Correlation-Id` 请求头仅用于关联。不带请求体 `request_id` 的请求始终是新命令。

- **相同意图。** 使用相同键、操作、名称、类型化参数和运行目标的重试会返回原始回执，且不写入任何内容。回执保留原始的 `command_id`、`run_id`，对于更新还保留 `update_id`，并带有 `retained: true` 和 `intent_verified: true`。全新准入报告 `retained: false`。Server 在检查运行之前先查找回执，因此在运行关闭或继续为新运行之后的重试仍能拿到它。类型化值按原样精确比较：`1`、`1.0` 和 `"1"` 互不相同，而映射的键顺序无关紧要。
- **不同意图。** 相同键配合不同的名称、参数或运行目标会被拒绝，返回 `409`、`reason: "request_id_conflict"` 和 `outcome: "rejected_request_id_conflict"`。`retained_command_id` 指出原始命令，`conflict` 列出不同的部分（`name`、`arguments` 或 `target_or_arguments`）。不会写入任何内容，该键仍保留其原始回执。绝不要原样重发此请求：发送原始输入以读取回执，或为新输入使用新键。
- **有歧义的键。** 若键与 Server 无法安全选定的旧版保留标识匹配，会被拒绝，返回 `409`、`reason: "request_id_ambiguous"` 和 `retryable: false`。例如，看起来像另一个键哈希令牌的原始旧版键，以及在不区分大小写的数据库上仅大小写不同的键。不会写入任何内容，也不会选定任何回执。在以新键发送该输入之前，请先在工作流历史中检查原始命令。
- **旧版回执。** 在 Server 记录意图之前准入的命令，当键、名称和任何显式运行目标都匹配时，读回为 `retained: true` 且 `intent_verified: false`。它是原始准入记录，不能证明本次重试的参数与之匹配。
- **键格式。** 键的长度为 1 到 255 个 Unicode 字符，不透明且区分大小写，不做规范化。空键或更长的键会被拒绝，不予准入。
- **生命周期。** 被拒绝的信号（例如 `run_not_active`）不会占用其键。键的有效期与其命令被保留的时间相同。当保留策略清理某个运行的详细信息后，之后使用该键的请求就是新命令。

在 3.9.0 之前，重复的信号键会记录第二个信号，而以更改后参数重试的更新会返回原始回执。

官方客户端在发送之前选择或生成键，因此键在响应丢失后依然存在：

| 客户端 | 提供键 | 拒绝 |
| --- | --- | --- |
| Go SDK 1.0.0+ | `client.SignalWithRequestID()` 和 `client.PrepareSignal()` 接受一个键；`client.Signal()` 不发送键。`client.StartUpdate()` 和 `client.PrepareUpdate()` 上的 `UpdateOptions.RequestID`。否则 `StartUpdate()` 每次调用生成一个 `sdk-go-update-…` 键。 | `*client.Error`，其 `Code` 为 `request_id_conflict` 或 `request_id_ambiguous`。`*client.UpdateRequestError` 保留该更新的 `RequestID`。 |
| PHP SDK 3.17.0+ | `Client::signalWorkflow()`、`updateWorkflow()` 和 `updateWorkflowReceipt()` 的 `requestId` 参数，或句柄 `signal()` 和 `update()` 的同名参数。否则每次调用使用一个 `sdk-php-signal-…` 或 `sdk-php-update-…` 键。 | `SignalFailed` 或 `UpdateFailed`：`isRequestIdConflict()`，配合 `conflict()` 和 `retainedCommandId()`；从 PHP SDK 3.21.0 起提供 `isRequestIdAmbiguous()` |
| Python SDK 2.19.1+ | `Client.signal_workflow()`、`update_workflow()`、`handle.signal()` 和 `handle.update()` 上的 `request_id=`。否则每次调用使用一个 `sdk-python-signal-…` 或 `sdk-python-update-…` 键。 | `SignalFailed` 或 `UpdateFailed`，其 `reason` 为 `request_id_conflict` 或 `request_id_ambiguous`，另带 `request_id` 和 `details` |
| Rust SDK 4.20.0+ | `Client::signal_workflow_with_request_id()`、`update_workflow()`、`update_workflow_receipt()` 以及对应的 `WorkflowHandle` 方法。`Client::generate_signal_request_id()` 和 `generate_update_request_id()` 可预先返回一个键。 | `Error::request_id_conflict()` 和 `Error::request_id_ambiguous()` |
| TypeScript SDK 0.1.1+ | `handle.update()`、`client.signalWithStart()` 以及（从 0.2.0 起）`handle.signalWithOptions()` 选项中的 `requestId`。否则每次调用使用一个 `sdk-typescript-…` 键。0.2.0 之前，`handle.signal()` 不发送键。 | `reason` 为 `request_id_conflict` 或 `request_id_ambiguous` 的 `ServerError` |
| CLI 2.11.0+ | `workflow:signal` 和 `workflow:update` 上的 `--request-id`。否则每次调用使用一个 `cli-signal-…` 或 `cli-update-…` 键。 | `request_id_conflict` 以退出码 `9` 退出，`request_id_ambiguous` 以退出码 `10` 退出 |

Go、PHP、Rust、TypeScript 和 CLI 每个信号或更新只发送一次，从不自行重发。Python 的传输重试策略会以相同的键重发。生成的键只存在于该次调用中，因此当重试需要在进程重启后继续时，请保存你自己的键。使用相同的键和相同的输入重试：

```php
use DurableWorkflow\Exception\SignalFailed;

try {
    $receipt = $client->signalWorkflow('order-123', 'approve', ['Grace'], requestId: 'approve-order-123');
} catch (SignalFailed $failed) {
    if (!$failed->isRequestIdConflict() && !$failed->isRequestIdAmbiguous()) {
        throw $failed; // Retry a transport failure with $failed->requestId().
    }
    // Nothing was recorded. Don't resend unchanged.
}
```

```python
from durable_workflow.errors import SignalFailed

try:
    receipt = await client.signal_workflow(
        "order-123", "approve", args=["Grace"], request_id="approve-order-123",
    )
except SignalFailed as failed:
    if failed.reason not in ("request_id_conflict", "request_id_ambiguous"):
        raise  # Retry a transport failure with failed.request_id.
    # Nothing was recorded. Don't resend unchanged.
```

```rust
let request_id = durable_workflow::Client::generate_update_request_id();
// Save request_id with your operation record before sending.
match client
    .update_workflow_receipt("order-123", "mark-ready", [true], Some(request_id.as_str()))
    .await
{
    Ok(receipt) if receipt["intent_verified"] == false => {
        // A legacy receipt: the original update, not a verified match.
    }
    Ok(receipt) => println!("update {}", receipt["update_id"]),
    Err(error) if error.is_request_id_conflict() || error.is_request_id_ambiguous() => {
        // Nothing was recorded. Don't resend unchanged.
    }
    Err(error) => return Err(error), // Retry a transport failure with request_id.
}
```

```bash
dw workflow:signal order-123 approve --input='["Grace"]' --request-id=approve-order-123
```

对于保留的回执，CLI 会打印 `Retained: yes`。从 CLI 2.11.0 起，旧版回执会打印
`Intent Verified: no (legacy receipt; the Server did not compare this command's intent with it)`。
命令键只保证信号或更新被准入一次，并不能让工作流的活动效果恰好发生一次，因此对外部效果仍需保持应用层幂等性。

### 原生已触发定时器重驱动与重放时钟 {#native-redrive-timers}

:::note 原生 Server 3.11.0 起可用

原生 Server [3.11.0](https://github.com/durable-workflow/server/releases/tag/3.11.0) 接受已完成的简单定时器，并写入本节所述的重放时钟。更早的原生版本以 `unsupported_history` 拒绝已触发定时器。

:::

对于其他条件合格、在活动处失败的运行，新源码接受失败之前已完成的简单定时器。其唯一的步骤必须恰好包含一对按顺序排列的 `TimerScheduled` / `TimerFired`，且源 `timer_id` 相同。后继运行用一个新的共享定时器 ID 写入这对事件，不创建定时器行或任务，并从失败活动处恢复，不再等待该定时器。源历史保持不变。

复用的 `TimerFired` 在 `reused_from_run_id` 中指向直接前驱。其 `reused_recorded_at` 在重复重驱动中保留原始定时器事件时刻。复用活动和标记在首次写入回退时钟时也保留全部可用小数精度。初始重放锚点来自持久化的源运行开始时刻，通过 `replayed_started_at` 传递；已消费步骤使用各自事件时间作为权威。重复重驱动保留已记录时钟字符串和已有初始锚点。旧生产者省略的小数部分无法重建。截止时间格式不变。

| 拒绝原因 | 新源码保留的定时器边界 |
| --- | --- |
| `unsupported_timer` | scope、并行组、取消清理、条件或信号超时定时器不属于简单定时器范围。 |
| `incomplete_timer_step` | 定时器步骤缺少事件、事件逆序或重复，或源定时器 ID 缺失、不是字符串或不匹配。 |

已取消定时器仍为 `unsupported_history`。步骤冲突、缺口和无效失败边界继续使用现有明确拒绝。重驱动复用的其他步骤和所有拒绝原因见[失败的运行何时可以 redrive](../failures-and-recovery.md#redrive-eligibility)。Describe 与重驱动共享结构资格；请求重驱动时仍执行现有 Worker 指纹比较。

[实际 PHP/Python/Rust 冷 Worker 验证组](https://github.com/durable-workflow/server/issues/980#issuecomment-6865541932)必须在冷替换和重复重驱动期间保持相同工作流定义/指纹。它将完整精度解析的 UTC 时刻与实际观察到的、含非零小数部分的源 `TimerFired` 比较，保留源历史，并检查原始回调次数、新定时器标识以及没有重复定时器工作。仅显示整秒不能证明该精度；不得改写已安装环境的历史来制造结果。使用受控时间戳的源码测试是独立证据。

使用已发布 SDK 的已安装冷 worker 回执已在原生 Server 3.11.0 上通过：PHP SDK 3.18.3、Python SDK 2.17.2 和 Rust SDK 4.18.0（[Server #980](https://github.com/durable-workflow/server/issues/980)）。Server 以毫秒精度存储这些时钟。[Core 的精度/参考后续工作](https://github.com/durable-workflow/workflow/issues/992)在 [Server #980](https://github.com/durable-workflow/server/issues/980) 下单独跟踪。该变更不会给未声明支持的 SDK 增加普通入口时钟支持；未修改的 SDK 无须仅为版本号对齐而发布。协议、OpenAPI 和目录结构不变。

## 启动独立活动 {#standalone-activities}

独立活动直接在 SDK Worker 上执行。原生 Server 从 3.14.0 起支持以下重复启动策略。使用 `POST /api/activities` 启动已注册类型的活动。`GET /api/activities` 列出任务，`GET /api/activities/{activity_id}` 查看当前执行。轮询此路由直到进入终止状态，即可读取结果或失败信息。

```bash
curl -X POST "$SERVER/api/activities" \
  -H "Authorization: Bearer $OPERATOR_TOKEN" \
  -H "Content-Type: application/json" \
  -H "X-Namespace: default" \
  -H "X-Durable-Workflow-Control-Plane-Version: 2" \
  -d '{
    "activity_id": "invoice-42",
    "activity_type": "billing.send_invoice",
    "task_queue": "billing",
    "input": ["invoice-42"],
    "duplicate_policy": "use-existing"
  }'
```

新建执行返回 HTTP 201。ID 仍处于活动状态时，默认的 `fail` 策略返回 HTTP 409 和 `activity_already_started`。使用同一 ID 和 `use-existing` 重试会返回 HTTP 200 及原有的运行 ID 和执行 ID。原来的输入与活动类型保持不变。对于已经结束的 ID，两种策略都会启动新的运行。每项不同的任务都应使用唯一 ID。

请求大小默认上限为 2 MiB。超出上限返回 HTTP 413 `payload_too_large`。对于大输入，请使用命名空间的外部负载存储。存储准入、队列排空和 Server 保留策略仍然适用。未知的活动 ID 返回 HTTP 404。[字段、截止时间和保留规则](https://github.com/durable-workflow/server/blob/3.19.0/docs/server-reference.md#standalone-activities)

## 命名空间与存储 {#namespace-and-storage}

命名空间路由要求 operator 或 admin 角色。变更命名空间及外部存储的路由要求 admin 角色。

| 方法 | 路径 | 用途 |
| --- | --- | --- |
| `GET` | `/api/namespaces` | 列出命名空间。 |
| `POST` | `/api/namespaces` | 创建命名空间。 |
| `GET` | `/api/namespaces/{namespace}` | 描述命名空间保留期、元数据及存储策略。 |
| `PUT` | `/api/namespaces/{namespace}` | 更新命名空间元数据或保留期。 |
| `POST` | `/api/namespaces/{namespace}/retention-plan` | 预览拟议的保留策略而不应用。原生 Server 3.30.0 及更高版本。 |
| `POST` | `/api/namespaces/{namespace}/retention-plan/apply` | 仅在计划仍然有效时应用计划中的保留策略。原生 Server 3.30.0 及更高版本。 |
| `PUT` | `/api/namespaces/{namespace}/external-storage` | 配置命名空间外部负载存储策略。 |
| `POST` | `/api/storage/test` | 通过配置的外部存储驱动，往返测试小型和大型负载。 |

保留计划和应用路由要求 admin 角色。计划不写入任何内容。应用会拒绝过期或不匹配的计划，并要求对追溯清理进行明确确认。`PUT /api/namespaces/{namespace}` 仍会立即激活保留策略。操作流程、响应字段和拒绝情况见[预览并应用保留策略变更](./server.md#preview-and-apply-a-retention-change)。

外部负载存储策略允许大型负载封装携带稳定引用，代替原始字节。Server 使用 `local` 驱动存储这些负载，存放在策略的 `config.uri` 指定的文件系统目录中。指定其他驱动（例如 `s3`、`gcs` 或 `azure`）的策略会被拒绝，返回 `422 development_external_storage_driver_unqualified`。

### 外部负载引用封装 {#external-payload-reference-envelope}

Server 接受**运行时引用**，不接受嵌入式存储辅助函数使用的提供商 URI 引用。包含 `external_storage` 的请求会以 HTTP `422` 和 `external_payload_unsupported` 拒绝。不要把 `file://`、`s3://`、`gs://` 或 `azure://` 提供商引用复制到 Server 请求中。

运行时负载封装仅包含 `codec` 和 `external_payload`：

```json
{
  "codec": "avro",
  "external_payload": {
    "schema": "durable-workflow.v2.runtime-external-payload-reference.v1",
    "reference_id": "ep_01ARZ3NDEKTSV4RRFFQ69G5FAV",
    "codec": "avro",
    "size_bytes": 1048576,
    "sha256": "0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef"
  }
}
```

以上 ID 和哈希仅作示例。请原样使用实际上传返回的引用。嵌套引用恰好包含五个字段：

| 字段 | 必需 | 含义 |
| --- | --- | --- |
| `schema` | 是 | `durable-workflow.v2.runtime-external-payload-reference.v1`。 |
| `reference_id` | 是 | Server 不透明 ID：`ep_` 加26个大写 ULID 字符，不是提供商 URI。 |
| `codec` | 是 | `avro`，与外层封装一致。 |
| `size_bytes` | 是 | 上传编码字节的非负整数大小。 |
| `sha256` | 是 | 同一字节序列的 SHA-256，以小写十六进制返回。 |

### 运行时外部负载传输 {#runtime-external-payload-transport}

通过 `GET /api/cluster/info` 发现 `namespace.external_payload_storage.transport`。其模式为 `durable-workflow.v2.runtime-external-payload-transport.v1`，版本为 `1`。仅当命名空间存储状态为 `available` 时使用声明的上传、获取路由与限制。Server 掌管存储，不返回存储位置。完整契约（第 2 版）发布为 [`external-payload-transport.openapi.yaml`](/platform-protocol-specs/external-payload-transport.openapi.yaml)。

| 方法 | 路径 | 结果 |
| --- | --- | --- |
| `POST` | `/api/external-payloads/v1` | 上传受限的编码字节。`201` 返回模式 `durable-workflow.v2.runtime-external-payload-upload.v1`、`transport_version: 1` 和 `reference`。 |
| `GET` | `/api/external-payloads/v1/{referenceId}` | 获取并验证引用的编码字节。`200` 返回 `application/octet-stream`。 |

两条路由均使用带有 `worker`、`operator` 或 `admin` 角色的普通运行时凭据和 `X-Namespace`。两者均要求 `X-Durable-Workflow-Payload-Codec`、`X-Durable-Workflow-Payload-Size` 和 `X-Durable-Workflow-Payload-SHA256`。上传还要求 `Content-Type: application/octet-stream`。跨命名空间查询返回未找到，不泄露其他命名空间的对象是否存在。持有 ID 不代表拥有访问权或工作流完成权限。

上传内容是**官方 Avro 封装中 base64 `blob` 字符串的 UTF-8 字节**，不能添加换行。它既不是解码后的二进制 Avro，也不是业务 JSON。长度和 SHA-256 必须针对这些准确字节计算。例如，安装 Python SDK 后：

```bash
python - <<'PY'
from pathlib import Path
from durable_workflow.serializer import encode

Path("payload.avro.txt").write_bytes(
    encode([{"message": "large value", "optional": None}]).encode("utf-8")
)
PY

PAYLOAD_SIZE=$(wc -c < payload.avro.txt | tr -d ' ')
PAYLOAD_SHA256=$(sha256sum payload.avro.txt | cut -d ' ' -f 1)

curl --fail-with-body -sS -X POST "$DURABLE_WORKFLOW_SERVER_URL/api/external-payloads/v1" \
  -H "Authorization: Bearer $DURABLE_WORKFLOW_AUTH_TOKEN" \
  -H "X-Namespace: billing" \
  -H "Content-Type: application/octet-stream" \
  -H "X-Durable-Workflow-Payload-Codec: avro" \
  -H "X-Durable-Workflow-Payload-Size: $PAYLOAD_SIZE" \
  -H "X-Durable-Workflow-Payload-SHA256: $PAYLOAD_SHA256" \
  --data-binary @payload.avro.txt > upload.json

REFERENCE_ID=$(jq -r '.reference.reference_id' upload.json)
curl --fail-with-body -sS "$DURABLE_WORKFLOW_SERVER_URL/api/external-payloads/v1/$REFERENCE_ID" \
  -H "Authorization: Bearer $DURABLE_WORKFLOW_AUTH_TOKEN" \
  -H "X-Namespace: billing" \
  -H "X-Durable-Workflow-Payload-Codec: avro" \
  -H "X-Durable-Workflow-Payload-Size: $PAYLOAD_SIZE" \
  -H "X-Durable-Workflow-Payload-SHA256: $PAYLOAD_SHA256" \
  -o fetched.avro.txt
cmp payload.avro.txt fetched.avro.txt
```

上传会在提交引用前验证字节完整性，但不会执行工作流，也不证明这些字节构成有效业务负载。第一个经过验证且携带状态的请求会认领引用；负载验证和普通请求、命名空间、任务尝试、租约检查仍然有效。Worker 完成上传应使用官方 SDK 及其发现的完成上下文，不要在直接客户端中自行构造租约许可。

从传输清单读取 `limits.max_payload_bytes`、`request_timeout_seconds` 和 `abandoned_upload_expiry_seconds`。命名空间字节和对象配额、普通请求限制、完成上传限制也同样适用。按阈值选择时，大小恰等于阈值的值保持内联。SDK 外置更大的值，也可能为满足聚合请求限制而额外外置其他值。

| 结果 | HTTP 状态 | 操作 |
| --- | --- | --- |
| 引用缺失或过期，或命名空间未知 | `404` / `410` | 恢复所需对象，或修正引用或命名空间。不要把缺失值解码成 `null`。 |
| 未授权 | `401` / `403` | 修正凭据、角色或命名空间授权。 |
| 不支持的封装或完整性不符 | `415` / `422` | 修正编解码器、字段、大小、哈希或编码字节。 |
| 负载过大 | `413` | 减小编码值或使用允许的更大策略。 |
| 存储拒绝了 Server 的访问 | `424` | `external_payload_storage_access_denied`。修正 Server 身份的存储权限；提前重试无济于事。 |
| 命名空间配额、上传额度或完成预算耗尽 | `429` | 检查容量，仅在原操作预算内重试。 |
| 存储不可用，或存储准入被拒绝 | `503` | 恢复存储可用性，或等待 `storage_pressure` 或 `storage_admission_unavailable` 拒绝解除，然后在同一预算内重试。 |
| 过期或冲突的完成 | `409` | 不要伪造任务身份或更换租约后重试。 |

Server 管理保留，没有客户端删除路由。缓存淘汰不能删除底层对象。未认领上传可能过期；保留所有者、共享对象、存储故障和备份保留会影响清理。含有引用的历史导出不是包含引用字节的自包含备份。

### 各模式的外部负载支持 {#external-payload-support-by-mode}

| 客户端或 Worker | 存储路径 | 提供商凭据 |
| --- | --- | --- |
| Go SDK | 通过已验证引用自动获取运行时载荷；在客户端或 Worker 上设置 `OffloadLargePayloads` 时上传。 | Server。 |
| PHP SDK | 自动发现的运行时上传、获取及不透明引用。 | Server。 |
| Python SDK | 自动发现的运行时上传、获取及不透明引用。 | Server。 |
| Rust SDK | 自动发现的运行时上传、获取及不透明引用。 | Server。 |
| TypeScript SDK | 通过已验证引用自动获取运行时负载；开启 `externalPayloads` 卸载时上传。 | Server。 |
| 直接 HTTP | 显式运行时上传、获取，并把返回引用放入受支持的负载字段。 | Server。 |

所有 SDK 行都要求有一个可用且兼容的运行时传输。SDK 中的提供商驱动辅助工具服务于应用自有的存储。它们的存在并不会让提供商封装成为 Server 支持的入口格式。

包含命名空间解析、角色凭据和 Worker 注册字段的完整请求权限契约见[命名空间、身份验证与 Worker 注册](/docs/polyglot/namespace-auth-workers)。

## 服务目录管理 API {#service-catalog-admin-apis}

服务目录路由是经过认证的管理员控制平面路由。它们与其余托管控制平面采用相同的命名空间解析、拓扑角色准入检查及 `X-Durable-Workflow-Control-Plane-Version: 2` 要求。

使用这组路由为跨命名空间服务目录注册命名空间作用域的端点、服务和操作元数据。输入名称不区分大小写，响应和查找中规范化为小写。

| 方法 | 路径 | 用途 |
| --- | --- | --- |
| `GET` | `/api/service-endpoints` | 列出当前命名空间的服务端点。 |
| `POST` | `/api/service-endpoints` | 创建服务端点。 |
| `GET` | `/api/service-endpoints/{endpointName}` | 描述一个端点。 |
| `PUT` | `/api/service-endpoints/{endpointName}` | 更新端点描述或元数据。 |
| `DELETE` | `/api/service-endpoints/{endpointName}` | 删除未使用的端点。 |
| `GET` | `/api/service-endpoints/{endpointName}/services` | 列出某端点下注册的服务。 |
| `POST` | `/api/service-endpoints/{endpointName}/services` | 在某端点下创建服务。 |
| `GET` | `/api/service-endpoints/{endpointName}/services/{serviceName}` | 描述一个服务。 |
| `PUT` | `/api/service-endpoints/{endpointName}/services/{serviceName}` | 更新服务描述或元数据。 |
| `DELETE` | `/api/service-endpoints/{endpointName}/services/{serviceName}` | 删除未使用的服务。 |
| `GET` | `/api/service-endpoints/{endpointName}/services/{serviceName}/operations` | 列出某服务下注册的操作。 |
| `POST` | `/api/service-endpoints/{endpointName}/services/{serviceName}/operations` | 创建操作绑定。 |
| `GET` | `/api/service-endpoints/{endpointName}/services/{serviceName}/operations/{operationName}` | 描述一个操作。 |
| `GET` | `/api/service-endpoints/{endpointName}/services/{serviceName}/operations/{operationName}/service-calls/{serviceCallId}` | 描述一个持久服务调用快照。 |
| `PUT` | `/api/service-endpoints/{endpointName}/services/{serviceName}/operations/{operationName}` | 更新操作绑定。 |
| `DELETE` | `/api/service-endpoints/{endpointName}/services/{serviceName}/operations/{operationName}` | 删除未使用的操作。 |

响应集合使用 `service_endpoints`、`services` 或 `operations` 数组。单个资源包含稳定的小写名称、元数据及时间戳：

- 端点返回 `id`、`namespace`、`endpoint_name`、`description`、`metadata`、`created_at` 和 `updated_at`。
- 服务增加 `endpoint_id` 和 `service_name`。
- 操作增加 `service_id`、`operation_name`、`operation_mode`、`handler_binding_kind`、`handler_target_reference`、`handler_binding`、`deadline_policy`、`idempotency_policy`、`cancellation_policy`、`retry_policy`、`boundary_policy` 和 `metadata`。
- 服务调用快照增加 `caller_namespace`、调用方及关联工作流 ID、`status`、`resolved_binding_kind`、`resolved_target_reference`、负载引用、策略快照，以及 `accepted_at`、`started_at`、`completed_at`、`failed_at` 和 `cancelled_at` 等生命周期时间戳。

操作创建/更新请求与响应使用相同 JSON 字段名。`operation_mode` 为 `sync` 或 `async`。`handler_binding_kind` 是 `start_workflow`、`signal_workflow`、`update_workflow`、`query_workflow`、`activity_execution` 或 `invocable_http` 之一。新操作必须提供 `handler_target_reference` 或非空 `handler_binding` 负载。

嵌套服务调用详情还提供 `service_call_attempts`、`retry_attempt_count`、原始 `call_deadline_at`、类型化失败元数据及保留的 Avro `result_envelope`。已接受或已启动调用不是终态。等待完成的工作流调用方根据关联工作流的实际结果或终态失败/取消解析，同时保留原始调用标识和截止时间。

使用 [CLI 服务调用检查](./cli-reference.md#service-call-inspection)或 Waterline 服务目录检查该原始调用。检查不会请求另一次服务执行。

依赖项仍存在时，删除路由默认拒绝，返回 HTTP `409` 及具名原因，例如 `endpoint_has_services`、`service_has_operations` 或 `operation_has_service_calls`。

## 桥接适配器 {#bridge-adapters}

桥接适配器是有限入口端点。它们不执行工作流代码，而是将事件交给控制平面并返回具名结果。

| 方法 | 路径 | 用途 |
| --- | --- | --- |
| `POST` | `/api/bridge-adapters/webhook/{adapter}` | 从 webhook 形式的事件启动、发送信号或更新工作流。 |

示例：

```bash
curl -sS -X POST "$DURABLE_WORKFLOW_SERVER_URL/api/bridge-adapters/webhook/stripe" \
  -H "Authorization: Bearer $DURABLE_WORKFLOW_AUTH_TOKEN" \
  -H "X-Namespace: default" \
  -H "X-Durable-Workflow-Control-Plane-Version: 2" \
  -H "Content-Type: application/json" \
  -d '{
    "action": "start_workflow",
    "idempotency_key": "evt_1001",
    "target": {
      "workflow_type": "orders.fulfillment",
      "task_queue": "orders",
      "business_key": "order-1001"
    },
    "input": {"order_id": "order-1001"}
  }'
```

使用 `outcome`、`reason`、`idempotency_key` 和 `control_plane_outcome` 等响应字段，不要仅根据 HTTP 状态推断行为。

## Worker 协议 {#worker-protocol}

Worker 路由要求 worker 角色及 `X-Durable-Workflow-Protocol-Version: 1.0`。SDK Worker 在内部使用这些端点；自定义语言 Worker 可实现相同协议。

| 方法 | 路径 | 用途 |
| --- | --- | --- |
| `POST` | `/api/worker/register` | 注册 Worker 标识、任务队列、支持的工作流/活动类型、容量、运行时及构建元数据。 |
| `POST` | `/api/worker/heartbeat` | 刷新 Worker 集群可见性及兼容性信息。 |
| `POST` | `/api/worker/workflow-tasks/poll` | 长轮询工作流任务。 |
| `POST` | `/api/worker/workflow-tasks/{taskId}/history` | 获取已租用工作流任务的分页任务历史。 |
| `POST` | `/api/worker/workflow-tasks/{taskId}/heartbeat` | 为已租用工作流任务发送心跳。 |
| `POST` | `/api/worker/workflow-tasks/{taskId}/complete` | 使用命令完成工作流任务。 |
| `POST` | `/api/worker/workflow-tasks/{taskId}/fail` | 报告工作流任务失败。 |
| `POST` | `/api/worker/query-tasks/poll` | 长轮询 Server 路由的查询任务。 |
| `POST` | `/api/worker/query-tasks/{queryTaskId}/complete` | 完成查询任务。 |
| `POST` | `/api/worker/query-tasks/{queryTaskId}/fail` | 报告查询任务失败或拒绝查询任务。 |
| `POST` | `/api/worker/activity-tasks/poll` | 长轮询活动任务。 |
| `POST` | `/api/worker/activity-tasks/{taskId}/heartbeat` | 为已租用活动任务发送心跳。 |
| `POST` | `/api/worker/activity-tasks/{taskId}/complete` | 完成活动任务。 |
| `POST` | `/api/worker/activity-tasks/{taskId}/fail` | 报告活动任务失败。 |

Worker 应将租约 ID、尝试、任务 ID 和心跳端点视为 Server 签发的不透明值。过时租约或错误任务 ID 会返回具名 Worker 协议错误，不会悄悄完成工作。

当 `worker_protocol.server_capabilities.poll_status` 为 `true` 时，每个工作流任务、活动任务和查询任务轮询响应都携带机器可读的 `poll_status` 字段。应先根据它分支，再检查路由专属负载字段：

| `poll_status` | 典型 HTTP 状态 | 含义 |
| --- | --- | --- |
| `leased` | `200` | Server 已租出任务，`task` 包含任务负载。 |
| `empty` | `200` | 轮询返回前没有匹配的就绪任务。 |
| `throttled` | `200` | 队列可见，但租约或派发准入限制阻止本次轮询获得新任务。 |
| `unavailable` | `503` 或 `200` | Server 无法安全协调队列轮询路径，返回类型化不可用结果，而不是悄悄表现为空队列。 |
| `draining` | `409` | 已注册 Worker 群组正在排空，因此 Server 拒绝租出新工作，并返回 `reason: "worker_draining"`。 |

### SDK 行为标志 {#sdk-behavior-flags}

SDK 行为标志会在运行历史中记录：SDK 从某个逻辑工作流轮次起更改了一条运行时排序规则。此后重放遵循已记录的标志，而不是 Worker 的当前代码，因此修复永远不会改变已有历史的含义。

**读取方。** 当 Worker 在 Worker 协议 1.24 下于注册的 `capability_manifest` 中与 `workflow_task_turns` 一同提供 `sdk_behavior_flags_reader`，且注册响应予以确认时，该 Worker 即可读取标志。带标志的工作流任务、查询或更新校验只会发往这样的注册。读取方随 Go SDK v0.18.0、PHP SDK 3.54.0、Python SDK 2.46.0 和 Rust SDK 5.14.0 提供。

**何时可以写入标志。** 3.56.0 及更早的 Server 版本会持久化、重放、导出和导入标志，但拒绝所有提议。之后的版本接受提议，并在 `worker_protocol.server_capabilities` 中公布 `sdk_behavior_flags_authoring`，与读取方能力分开。注册响应只会在读取方确认旁携带它。Server 仅在以下情况下记录提议：

- 提议随推进型工作流任务完成到达，而不是随检查点到达；
- 领取的任务是一个逻辑工作流轮次，即该运行使用受跟踪的轮次；
- 任务由该 Worker 的存活注册领取，且该注册已确认读取方。

完成请求携带 `sdk_behavior_flags`，即标志 ID 列表。Server 在该轮次内记录 `SdkBehaviorFlagsActivated`，并将其作为 `sdk_behavior_flags_activation` 返回；标志从下一轮次起生效。其他任何领取都会收到 `409` 及 `reason: "sdk_behavior_flags_reader_required"`，且不写入任何内容。

**生命周期。** 每个 SDK 引入自己的标志：

1. 在服务该队列的每个 SDK 版本中发布并验证读取方。
2. 将队列上的每个 Worker 升级到包含读取方的版本。
3. 仅在发现接口公布 `sdk_behavior_flags_authoring` 期间提议该标志。目前没有已发布的 SDK 会提议标志。
4. 要停用某个标志，请停止提议它，但只要保留的历史仍可能选择任一路径，就保留两条重放路径。永远不要复用标志 ID。

## 集群与任务队列可见性 {#fleet-and-task-queue-visibility}

这些路由提供 Worker 集群和队列准入的运维诊断，属于控制平面路由。

| 方法 | 路径 | 用途 |
| --- | --- | --- |
| `GET` | `/api/workers` | 列出已注册 Worker。 |
| `GET` | `/api/workers/{workerId}` | 描述一个 Worker。 |
| `DELETE` | `/api/workers/{workerId}` | 注销一个 Worker。 |
| `GET` | `/api/task-queues` | 列出任务队列及准入状态。 |
| `GET` | `/api/task-queues/{taskQueue}` | 描述某队列的工作流/活动/查询容量。 |
| `GET` | `/api/task-queues/{taskQueue}/build-ids` | 列出某队列观察到的构建 ID。 |
| `POST` | `/api/task-queues/{taskQueue}/build-ids/drain` | 将构建 ID 群组标记为排空，使其停止认领新任务。 |
| `POST` | `/api/task-queues/{taskQueue}/build-ids/resume` | 清除之前的排空，使群组能再次认领新任务。 |

使用任务队列响应区分缺少 Worker、Worker 槽位饱和、活动租约上限、派发预算和查询任务背压。排空和恢复接受 JSON 体 `{"build_id": "..."}`（无版本群组使用 `{"build_id": null}`），具有幂等性，并在群组上持久化运维意图，使 Worker 移除后发布状态仍如实反映情况。Worker 心跳一旦观察到 `drain_intent: "draining"`，Worker 轮询路由就返回 HTTP `409`、`poll_status: "draining"` 和 `reason: "worker_draining"`，不再租出新任务。完整的无版本到有版本切换、金丝雀、排空和回滚生命周期见 [Worker 构建 ID 发布](/docs/polyglot/worker-build-id-rollout)。

## 计划与搜索属性 {#schedules-and-search-attributes}

计划路由属于控制平面路由。

| 方法 | 路径 | 用途 |
| --- | --- | --- |
| `GET` | `/api/schedules` | 列出计划。 |
| `POST` | `/api/schedules` | 创建计划。 |
| `GET` | `/api/schedules/{scheduleId}` | 描述一个计划。 |
| `PUT` | `/api/schedules/{scheduleId}` | 更新计划规范、动作、注释、memo 或搜索属性。 |
| `DELETE` | `/api/schedules/{scheduleId}` | 删除计划。 |
| `POST` | `/api/schedules/{scheduleId}/pause` | 暂停后续触发。 |
| `POST` | `/api/schedules/{scheduleId}/resume` | 恢复已暂停计划。 |
| `POST` | `/api/schedules/{scheduleId}/trigger` | 立即触发计划。 |
| `POST` | `/api/schedules/{scheduleId}/backfill` | 补跑某个时间窗口。 |
| `GET` | `/api/search-attributes` | 列出已注册搜索属性。 |
| `POST` | `/api/search-attributes` | 注册搜索属性。 |
| `DELETE` | `/api/search-attributes/{name}` | 删除搜索属性。 |

搜索属性名称和类型是命名空间搜索契约的一部分。避免在运维仪表盘或指标标签中使用高基数属性。

### 调度派发摘要的权威 {#schedule-dispatch-summary}

已发布的原生 Server 3.10.0 为调度列表项和 describe 响应添加完整的 `dispatch_summary`，包含 `version: 1`、`state`、`last_outcome`、`buffered_actions_count`。旧 producer 省略该字段；空列表不代表支持。应检查完整字段，而不是根据版本推断。[标签固定的调度契约](https://github.com/durable-workflow/server/blob/3.10.0/docs/server-reference.md#schedules)定义确切结构。

| 状态 | 最近结果 | 当前缓冲数量 |
|---|---|---|
| `known` | 完整记录的派发 | 0 到 9007199254740991 的整数 |
| `never` | `null`，仅新建时确立 | `0` |
| `unavailable` | `null`，包括旧数据或无效的已存储权威 | `null` |

已知结果为 `started`、`buffered`、`skipped`、`failed`，保留完整结果 ID、记录时间、原因以及适用的 workflow/run 标识。当前缓冲数量独立：之后清空缓冲仍可保留 buffered 结果而数量为零。最新 workflow 的执行状态也独立；Started 派发可能指向后来 Failed 的 workflow。

每个摘要最多为 4096 个序列化 UTF-8 字节。转换若无法记录完整契约，则存储 unavailable 权威，不截断原因，也不改变调度操作。缺失、null、部分或不支持的数据均不是 v1 权威。有效 unavailable 摘要覆盖旧证据。后续 describe 拥有整个摘要，包括缺失或 null；切勿逐字段与旧列表结果合并。schema 升级不会从旧数组重建权威。有界列表页读取不需要每行单独 describe。这是 producer 行为；Waterline 已发布 consumer 与可见刷新验收仍需单独验证。

### 计划列表筛选与继续读取 {#schedule-list-filters}

`GET /api/schedules` 读取请求所属的命名空间。[常规发布 PHP Server 的验证](https://github.com/durable-workflow/durable-workflow.github.io/issues/402#issuecomment-6370122227)已确认组合筛选和继续读取行为。以下查询参数使用正常的 URL 编码发送：

| 参数 | 允许的值 |
| --- | --- |
| `status` | `active` 或 `paused`。 |
| `workflow_type` | 非空工作流类型，最多255个字符。仅空白字符无效。 |
| `query` | 非空可见性表达式，最多2048个字符。 |
| `page_size` | 1至200的整数，默认50。 |
| `next_page_token` | 非空的不透明令牌，最多8192个字符。 |

状态、工作流类型和查询条件通过 `AND` 组合。计划可见性查询支持以 `AND` 连接的等值条件，例如 `Region = "eu" AND TaskQueue = "orders"`。内置字段为 `ScheduleId`、`Status`、`WorkflowType`、`TaskQueue` 和 `Note`。其他字段必须是在请求命名空间中注册的搜索属性，字面量必须符合其类型。对 `keyword_list` 属性的等值条件检查元素是否包含在列表中。`OR`、`NOT`、`IN`、`LIKE` 和范围比较等操作不受支持，会返回 `422`。

响应包含 `namespace`、`schedules`、当前页的 `schedule_count` 和 `next_page_token`。仅在返回令牌时继续读取。使用相同的命名空间、状态、工作流类型和查询，将令牌原样传回。令牌绑定解析后的筛选条件。分页读取的是不断变化的数据，并非快照。若游标已被删除或不再符合筛选条件，需要不带令牌重新遍历。

| HTTP / 原因 | 下一步 |
| --- | --- |
| `422` / `unsupported_schedule_list_filter` | 删除不支持的参数名。 |
| `422` / `validation_failed` | 修正字段验证错误。 |
| `422` / `unsupported_schedule_visibility_field` | 使用内置字段或此命名空间中已注册的属性。 |
| `422` / `unsupported_schedule_visibility_predicate` | 使用以 `AND` 连接的等值条件。 |
| `400` / `malformed_schedule_page_token` | 原样使用返回的令牌，或不带令牌重新开始。 |
| `403` / `schedule_page_token_namespace_mismatch` | 使用原命名空间，或在目标命名空间中重新开始。 |
| `409` / `schedule_page_token_filter_mismatch` | 更改筛选条件后，不带令牌重新开始。 |
| `409` / `stale_schedule_page_token` | 对当前筛选结果不带令牌重新遍历。 |

[CLI 计划筛选与分页示例](/docs/polyglot/cli-reference#schedule-list-filters)使用同一契约。列表拒绝响应包含相关 `field` 和验证详情。重试前请检查拒绝原因。

## 系统操作 {#system-operations}

系统路由要求 admin 角色。它们是显式运维轮次；自动化应优先读取状态路由，再调用执行轮次路由。

| 方法 | 路径 | 用途 |
| --- | --- | --- |
| `GET` | `/api/system/health` | 返回命名空间作用域的发布安全与协调健康快照，嵌套在 `health` 下。 |
| `GET` | `/api/system/metrics` | 返回有限 JSON 指标。 |
| `GET` | `/api/system/operator-metrics` | 返回命名空间作用域的运行、任务、积压、修复、Worker 及结构限制运维指标快照。 |
| `GET` | `/api/system/repair` | 检查工作流修复积压。 |
| `POST` | `/api/system/repair/pass` | 运行一次工作流修复轮次。 |
| `GET` | `/api/system/activity-timeouts` | 检查活动超时积压。 |
| `POST` | `/api/system/activity-timeouts/pass` | 运行一次活动超时强制执行轮次。 |
| `GET` | `/api/system/retention` | 检查保留期清理积压。 |
| `POST` | `/api/system/retention/pass` | 运行一次保留期清理轮次。 |

对于保留期，状态路由读取当前命名空间策略，并返回符合条件运行的有限列表。策略变化也影响现有已关闭历史。未过滤的轮次选择过期运行；显式 `run_ids` 直接定位已关闭运行，不应用有界年龄过滤。永久保留和已归档运行保护仍适用。更改策略或运行清理前，请审查[保留过程及备份步骤](./server.md#retention)。

`/api/system/health` 是判断某命名空间是否健康到可以继续接收流量的最快方式。它返回 `{namespace, health}`，其中 `health` 包含分类的发布安全检查、嵌套 `health.operator_metrics` 快照，以及健康接口使用的结构限制摘要。

需要原始积压数量、兼容性阻塞年龄、Worker 集群详情或健康摘要背后的其他运维指标时，`/api/system/operator-metrics` 是 `/api/cluster/info` 的命名空间作用域配套接口。

`/api/system/metrics` 是 JSON 运维接口，不是 Prometheus 抓取端点。指标名称和维度受 Server 有界增长策略限制。

## 错误契约 {#error-contract}

错误响应使用 HTTP 状态码及具名机器可读原因。客户端应根据 `reason` 或嵌套的控制平面/Worker 协议原因字段分支，不依赖自然语言消息。

常见状态：

| 状态 | 含义 |
| --- | --- |
| `400` | 缺失或不支持的协议/版本头、格式错误查询，或不支持的路由方法。 |
| `401` | 缺失或无效认证。 |
| `403` | 已认证令牌缺少所需角色。 |
| `404` | 找不到命名空间、工作流、运行、计划、Worker 或搜索属性。 |
| `409` | 重复或冲突，例如工作流已启动、运行目标无效，或复用了[命令键](#command-keys)（`request_id_conflict` 或 `request_id_ambiguous`）。 |
| `422` | 验证失败；响应包含字段级验证细节。 |
| `429` | 准入或任务队列容量已满。 |
| `503` | 请求到达未托管所需拓扑角色的节点。托管路由返回 `reason: "topology_role_unavailable"` 及 `current_shape`、`current_process_class`、`current_roles`、`required_roles` 和 `missing_roles`。工作流 v2 引导被阻塞时，相同状态配合 `reason: "workflow_v2_blocked"`、`blocked_by` 和 `remediation`，适用于工作流启动/变更、计划变更、桥接适配器及 Worker 协议路由；计划读取路由（`GET /api/schedules`、`GET /api/schedules/{scheduleId}`、`GET /api/schedules/{scheduleId}/history`）仍可用，使运维人员能在恢复期间检查计划状态。 |
| `500` | Server 失败。仅当操作幂等或具有幂等键时才视为可重试。 |

验证响应包含 `reason: "validation_failed"` 及 `errors` 或 `validation_errors`。工作流命令响应还将验证和操作细节投影到嵌套的 `control_plane` 对象。

## 另请参阅 {#see-also}

- [Server 指南](/docs/polyglot/server)
- [命名空间、认证与 Worker 注册](/docs/polyglot/namespace-auth-workers)
- [Worker 协议](/docs/polyglot/worker-protocol)
- [任务队列准入](/docs/polyglot/task-queue-admission)
- [外部执行](/docs/polyglot/external-execution)
- [CLI 命令参考](/docs/polyglot/cli-reference)
