---
sidebar_position: 3
title: Server 配置参考
description: Durable Workflow Server 环境变量、默认值、旧名称及数据库设置参考。
tags:
  - server
  - config
  - reference
  - operations
keywords:
  - Durable Workflow Server 配置
  - DW 环境变量
  - Server 环境审计
  - 工作流 Server 环境
---

# Server 配置参考 {#server-config-reference}

本页列出 Durable Workflow Server 面向运维人员的 `DW_*` 环境变量。构建部署模板或检查生产配置时，请参考本页。Server 还会读取[运行时基础设施变量](#runtime-infrastructure-variables)中的数据库变量。

## Server 如何读取设置 {#native-server-3x}

Server 只在进程启动时读取一次环境，并且不保留配置缓存。要更改设置，请重启或替换 Server 进程。遇到无法遵循的设置时，Server 会中止启动，并在启动错误中指出该设置、可接受的值和原因。

Server 3.68.0 及更高版本读取 `DW_INVOCABLE_CARRIERS_PATH`，即 `durable-workflow.invocable-carriers.config` 文件的路径。该文件列出绑定到可调用载体（`invocable_http`）的服务调用可以访问的全部端点，不在其中的端点一律不可访问。Server 在启动时读取该文件一次；文件无效时拒绝启动，并在消息中指明相关载体和违反的规则。参见[服务调用可调用载体](./invocable-carrier.md#service-call-invocable-carriers)以及 Server 参考中的 [Invocable carriers](https://github.com/durable-workflow/server/blob/main/docs/server-reference.md#invocable-carriers)。

原生 3.9.1 支持基于运维方发布的本地观测、按需启用的存储准入。将 `DW_STORAGE_ADMISSION_FILE` 设置为该文件的绝对路径，将 `DW_STORAGE_ADMISSION_SOURCE` 设置为预期的来源标识；`DW_STORAGE_ADMISSION_MAX_AGE_SECONDS` 默认为 15（允许范围 1–300）。路径和来源都未设置时，该功能处于禁用状态。观测缺失、无效或过期时，新工作以 `503 storage_admission_unavailable` 被拒绝；观测为 `draining` 或 `fenced` 时，新工作以 `503 storage_pressure` 被拒绝。就绪检查同样返回 503，而数据库健康状态可能仍为 200。[已发布的 3.9.1 文件读取方验证](https://github.com/durable-workflow/server/issues/951#issuecomment-6853859351)验证了这些情况以及文件原子替换后的恢复。它们不验证物理配额测量。这是准入控制，不是写入隔离或字节预留。

原生 3.9.2 还要求已打开的观测文件描述符属于 root 或 Server 的有效 UID。属主不符时以 `storage_admission_unavailable` 失败关闭；属主、类型、模式和内容检查使用同一个描述符。运维方仍须提供可信的上级目录以及预期的只读容器映射：运行时不强制检查上级目录的属主。[已发布的 3.9.2 修正](https://github.com/durable-workflow/server/releases/tag/3.9.2#storage-admission-observation-ownership)并未确立物理采集器的验收，也没有增加排空期间的完成上传豁免。

每个 Server 进程最多打开四个数据库连接。查询任务有固定上限：每个命名空间最多 16 个待处理或已租用的任务，超出后新查询会以 HTTP `429` 和 `query_task_queue_full` 被拒绝。要限制任务并发，请调整每个 SDK Worker 的执行槽数量和 Worker 数量。参见[任务队列准入](/docs/polyglot/task-queue-admission)。

Server 还会读取以下设置：

- `DW_BIND_ADDRESS`：监听地址。二进制文件默认为 `127.0.0.1:8080`；已发布镜像设置为 `0.0.0.0:8080`。
- `DW_RUST_MAINTENANCE_LOOP`：设为 `1` 或 `true` 时，会在进程内定时器与调度循环中加入修复过程（任务修复和活动超时）。已发布镜像设置为 `1`，因为它没有独立的调度器。
- `DW_RUST_EXPERIMENTAL`：仅没有发布版本的开发构建要求设为 `1`。发布镜像无需设置。
- `DW_V2_LIMIT_HISTORY_TRANSACTION_ROWS`（旧名称 `WORKFLOW_V2_LIMIT_HISTORY_TRANSACTION_ROWS`）：一次工作流任务完成在单个事务中最多可以写入的行数。
- `DW_WORKER_LEASE_CREDENTIAL`、`DW_WORKER_REGISTRATION_RETENTION_SECONDS`、`DW_HTTP_ACCESS_LOG`、`DW_HTTP_BODY_READ_TIMEOUT_SECONDS`、`DW_TRANSITION_RUN_SNAPSHOT`，以及历史记录的警告和扇出阈值。[Server 环境变量参考](https://github.com/durable-workflow/server/blob/main/docs/server-reference.md#environment-variable-reference)介绍了这些设置和其他所有设置。
- `DW_VIEWER_TOKEN`：只读的 `viewer` 令牌。它必须与其他所有令牌都不同。
- `DW_WATERLINE_ENABLED`（默认 `false`）、`DW_WATERLINE_PATH`（默认 `/waterline`）、`DW_WATERLINE_COOKIE_SECURE`（默认 `true`）、`DW_WATERLINE_SESSION_TTL_SECONDS`（默认 `28800`）、`DW_WATERLINE_SESSION_IDLE_SECONDS`（默认 `1800`）、`DW_WATERLINE_ENV_NAME` 和 `DW_WATERLINE_ENV_COLOR`（旧名称 `WATERLINE_ENV_NAME` 和 `WATERLINE_ENV_COLOR`）：自 3.52.1 起用于[内置 Waterline UI](/docs/monitoring#built-in-waterline)。
- `DW_ACTIVITY_FAILURE_CAUSES_ENABLED`（默认 `false`，自 3.54.0 起）：`true` 或 `1` 会在远程活动失败报告中接受原因链，并通告 `activity_failure_cause_chain` 能力。除 `true`、`false`、`1` 或 `0` 之外的任何值都会导致拒绝启动。关闭后，已保留的原因链及其读取者限制仍然保留。推出顺序请参阅[活动失败原因链](/docs/failures-and-recovery#activity-failure-cause-chains)。
- Avro JSON 开关，默认均为 `false`：`DW_AVRO_JSON_ACTIVITY_ARGUMENTS_ENABLED`（自 3.43.0 起）、`DW_AVRO_JSON_SIGNAL_INPUT_ENABLED`（自 3.53.0 起）、`DW_AVRO_JSON_SELECTED_RUN_SIGNAL_INPUT_ENABLED` 和 `DW_AVRO_JSON_SIGNAL_WITH_START_INPUT_ENABLED`（自 3.54.0 起），以及自 3.55.0 起的 `DW_AVRO_JSON_ACTIVITY_WORKER_INPUT_ENABLED`、`DW_AVRO_JSON_WORKFLOW_WORKER_INPUT_ENABLED`、`DW_AVRO_JSON_WORKFLOW_TASK_RESPONSES_ENABLED`、`DW_AVRO_JSON_STRICT_ACTIVITY_WORKERS_ENABLED` 和 `DW_AVRO_JSON_STRICT_WORKFLOW_WORKERS_ENABLED`，以及自 3.56.0 起的 `DW_AVRO_JSON_UPDATE_INPUT_ENABLED` 和 `DW_AVRO_JSON_MESSAGE_STREAM_INPUT_ENABLED`。每个开关接受 `true`、`false`、`1` 或 `0`。任何其他值，或打开某个开关而未打开其依赖的开关，都会导致拒绝启动。[Avro JSON 与仅限严格 JSON 的 Worker](/docs/polyglot/avro-json-workers/) 说明了每个开关的作用和推出顺序。

## 配置变更何时生效 {#how-changes-take-effect}

滚动变更期间，每个副本执行自己启动时的设置，因此某个 API 副本接受的请求可能被另一个拒绝。需要一致切换限制时：

1. 暂停调用方提交新请求，并从入口移除受影响的 API 副本。让在途请求完成。
2. 向每个副本应用相同配置，然后重启或替换它们。
3. 检查启动日志中的配置错误、确认就绪状态，并实际验证变更的限制，然后恢复入口流量和调用方提交。参阅[部署与就绪指南](/docs/deployment#readiness-contract)。

存储在数据库中的运维设置采用不同生命周期。以下修改成功后，后续操作即可使用新值，无需重启 Server：

| 设置 | 即时修改 | 范围与限制 |
| --- | --- | --- |
| 命名空间描述与保留 | [`PUT /api/namespaces/{namespace}`](/docs/polyglot/server-api-reference#namespace-and-storage)，或 [`dw namespace:update`](/docs/polyglot/cli-reference#namespace-and-search-attribute-commands) | 保留策略作用于后续清理。更改策略不能恢复已剪除的数据。参阅 [Server 保留设置](/docs/polyglot/server#retention)。 |
| 命名空间外部载荷存储策略 | [`PUT /api/namespaces/{namespace}/external-storage`](/docs/features/external-payload-storage#configuring-a-namespace) | 更改持久化的命名空间策略。进程配置仍需按照上述流程重启。保留对现有运行所引用对象的访问。 |
| 命名空间搜索属性定义 | [`POST` / `DELETE /api/search-attributes`](/docs/polyglot/server-api-reference#schedules-and-search-attributes) | 更新后续请求使用的注册信息，不改写工作流历史，也不替代环境配置的大小和数量限制。 |

除非文档明确说明某个控制平面操作会修改持久化状态，本页的 `DW_*` 默认值和上限都属于进程配置。Server 不会轮询配置文件的变化。

## 契约如何执行 {#how-the-contract-is-enforced}

启动时，Server 会对未知的 `DW_*` 变量或旧名称发出警告。如需让它拒绝启动而不是带警告启动，请设置 `DW_ENV_AUDIT_STRICT=1`。

```bash
DW_ENV_AUDIT_STRICT=1
DW_AUTH_DRIVER=token
DW_AUTH_TOKEN="${DW_AUTH_TOKEN}"
DW_ADMIN_TOKEN="${DW_ADMIN_TOKEN}"
DW_OPERATOR_TOKEN="${DW_OPERATOR_TOKEN}"
DW_WORKER_TOKEN="${DW_WORKER_TOKEN}"
```

旧名称仅用于回退。新部署优先使用 `DW_*` 名称。即使 Server 仍接受旧值，也应将旧名称警告视为待完成的迁移工作。

## Server 标识与模式 {#server-identity-and-mode}

| 变量 | 默认值 | 用途 | 旧版别名 |
| --- | --- | --- | --- |
| `DW_SERVER_ID` | 主机名 | 此 Server 进程的标识，在集群发现中以 `server_id` 报告。请为每个副本设置各自的值。 | `WORKFLOW_SERVER_ID` |
| `DW_SERVER_KEY` | 未设置 | 用于签名计划列表继续令牌的密钥。未设置时，Server 依次使用 `APP_KEY` 和 `DW_AUTH_TOKEN`。请为所有副本设置相同的值。 | - |

## 身份验证 {#authentication}

| 变量 | 默认值 | 用途 | 旧版别名 |
| --- | --- | --- | --- |
| `DW_AUTH_DRIVER` | `token` | 只接受 `token`。开发构建还接受 `none`，它会将每个请求都作为管理员放行。 | `WORKFLOW_SERVER_AUTH_DRIVER` |
| `DW_AUTH_TOKEN` | 必需 | 必需的共享 Bearer 令牌。未设置角色令牌时，它拥有全部权限。一旦设置了角色令牌，它就作为管理员令牌使用，不能再访问 Worker 路由。 | `WORKFLOW_SERVER_AUTH_TOKEN` |
| `DW_WORKER_TOKEN` | 未设置 | 用于 Worker 注册、轮询、心跳和完成请求的 Bearer 令牌。 | `WORKFLOW_SERVER_WORKER_TOKEN` |
| `DW_OPERATOR_TOKEN` | 未设置 | 用于读取及运维控制平面操作的 Bearer 令牌。 | `WORKFLOW_SERVER_OPERATOR_TOKEN` |
| `DW_ADMIN_TOKEN` | 未设置 | 用于命名空间、保留设置及其他管理修改的 Bearer 令牌。 | `WORKFLOW_SERVER_ADMIN_TOKEN` |

生产环境请使用角色限定凭据。

## Worker 轮询与准入 {#worker-polling-and-admission}

这些值控制长轮询时序，以及一个节点保持的轮询数量。

| 变量 | 默认值 | 用途 | 旧版别名 |
| --- | --- | --- | --- |
| `DW_WORKER_POLL_TIMEOUT` | `30` | 省略 `timeout_seconds` 时的默认等待。SDK 指定值会覆盖它，它不是 SDK 的最大等待。参见[完整超时预算](../deployment.md#worker-long-poll-timeout-budgets)。 | `WORKFLOW_SERVER_WORKER_POLL_TIMEOUT` |
| `DW_WORKER_LONG_POLL_MAX_CONCURRENT` | 未设置 | 整个节点上保持等待的工作流和活动轮询上限。超出上限仍需等待的轮询会立即收到 `429 long_poll_capacity_exhausted` 和 `Retry-After: 1`。未设置时，等待数量不受限制。`0` 拒绝所有等待。查询任务轮询有单独的上限。 | `WORKFLOW_SERVER_WORKER_LONG_POLL_MAX_CONCURRENT` |
| `DW_WORKER_LONG_POLL_RESERVED_HTTP_WORKERS` | 未设置 | Worker 轮询探测在请求池中为健康检查、就绪检查和控制平面请求留出的数据库连接数。未设置时不保留。 | `WORKFLOW_SERVER_WORKER_LONG_POLL_RESERVED_HTTP_WORKERS` |
| `DW_EXPIRED_WORKFLOW_TASK_RECOVERY_SCAN_LIMIT` | `5` | 对于每个失联的 Worker，一次轮询探测最多恢复多少个租给它的工作流任务，至少为 1。 | `WORKFLOW_SERVER_EXPIRED_WORKFLOW_TASK_RECOVERY_SCAN_LIMIT` |

Sticky 执行没有独立的 Server 镜像环境变量。各 SDK 对 sticky 执行的支持情况参见[服务模式支持矩阵](/docs/polyglot/portable-worker-affinity/)。

## Worker 协议与查询传输 {#worker-protocol-and-query-transport}

| 变量 | 默认值 | 用途 | 旧版别名 |
| --- | --- | --- | --- |
| `DW_HISTORY_PAGE_SIZE_DEFAULT` | `500` | Worker 读取历史时的默认分页大小。 | `WORKFLOW_SERVER_HISTORY_PAGE_SIZE_DEFAULT` |
| `DW_HISTORY_PAGE_SIZE_MAX` | `1000` | Worker 读取历史时允许的最大分页大小。每页包含 1 到 1000 个事件。 | `WORKFLOW_SERVER_HISTORY_PAGE_SIZE_MAX` |
| `DW_UPDATE_VALIDATION_TIMEOUT` | `10` | 控制平面等待接受前同步更新验证器结果的秒数。 | `WORKFLOW_SERVER_UPDATE_VALIDATION_TIMEOUT` |
| `DW_UPDATE_VALIDATION_LEASE_TIMEOUT` | `5` | 更新验证任务租约保持归属的秒数，之后替代的具备验证能力的 Worker 可重试。 | `WORKFLOW_SERVER_UPDATE_VALIDATION_LEASE_TIMEOUT` |
| `DW_QUERY_TASK_TIMEOUT` | `min(max(DW_WORKER_POLL_TIMEOUT + 15, 40), 55)` | 控制平面等待 Worker 查询任务响应的秒数。 | `WORKFLOW_SERVER_QUERY_TASK_TIMEOUT` |
| `DW_QUERY_TASK_LEASE_TIMEOUT` | `DW_WORKFLOW_TASK_TIMEOUT` | 分配给 Worker 的查询任务租约超时，至少 1 秒。租约不会超过原始查询的截止时间。 | `WORKFLOW_SERVER_QUERY_TASK_LEASE_TIMEOUT` |
| `DW_QUERY_TASK_TTL_SECONDS` | `180` | Server 保留查询任务结果行的最短时间，单位为秒。如果查询超时和租约超时需要，会保留更久。 | `WORKFLOW_SERVER_QUERY_TASK_TTL_SECONDS` |
| `DW_QUERY_TASK_POLL_TIMEOUT` | `5` | 每个空闲的查询任务 Worker 轮询等待的最大秒数。 | `WORKFLOW_SERVER_QUERY_TASK_POLL_TIMEOUT` |
| `DW_QUERY_TASK_POLL_MAX_CONCURRENT` | 未设置 | 整个节点上保持等待的查询任务和更新验证轮询上限，与 `DW_WORKER_LONG_POLL_MAX_CONCURRENT` 分开计算。轮询进入等待之前，仍会先领取待处理的查询任务。未设置时，等待数量不受限制。 | `WORKFLOW_SERVER_QUERY_TASK_POLL_MAX_CONCURRENT` |
| `DW_WORKFLOW_TASK_TIMEOUT` | `60` | 工作流任务的默认租约超时，单位为秒。 | `WORKFLOW_TASK_TIMEOUT` |
| `DW_ACTIVITY_TASK_TIMEOUT` | `300` | 活动任务的默认租约超时，为 1 到 86400 秒之间的整数。其他任何值都会导致拒绝启动。 | `ACTIVITY_TASK_TIMEOUT` |
| `DW_WORKER_STALE_AFTER_SECONDS` | `max(DW_WORKER_HEARTBEAT_INTERVAL_SECONDS * 3, 30)` | Worker 心跳后，其注册被视为过期所需的秒数。 | `WORKFLOW_SERVER_WORKER_STALE_AFTER_SECONDS` |
| `DW_WORKER_HEARTBEAT_INTERVAL_SECONDS` | `10` | Worker 注册及心跳确认中向 SDK 通告的心跳间隔，单位为秒。 | `WORKFLOW_SERVER_WORKER_HEARTBEAT_INTERVAL_SECONDS` |

## 限制、保留与指标 {#limits-retention-and-metrics}

这些设置限制请求边界和数据增长。如果应用经常接近这些值，应优先缩小载荷、使用外部载荷存储或 continue-as-new，而不是默认提高上限。

| 变量 | 默认值 | 用途 | 旧版别名 |
| --- | --- | --- | --- |
| `DW_HISTORY_RETENTION_DAYS` | `30` | 命名空间未覆盖时，已关闭运行历史的默认保留天数，为 1 到 365 之间的整数。其他任何值都会导致拒绝启动。 | `WORKFLOW_HISTORY_RETENTION_DAYS` |
| `DW_MAX_PAYLOAD_BYTES` | `2097152` | 单个载荷序列化后的最大字节数。 | `WORKFLOW_MAX_PAYLOAD_BYTES` |
| `DW_EXTERNAL_PAYLOAD_MAX_BYTES` | `67108864` | 经身份验证的外部载荷上传与获取传输所接受的最大编码字节数（64 MiB）。 | `WORKFLOW_SERVER_EXTERNAL_PAYLOAD_MAX_BYTES` |
| `DW_EXTERNAL_PAYLOAD_REQUEST_TIMEOUT` | `30` | Server 向客户端通告的上传与获取请求超时预算，单位为秒。 | `WORKFLOW_SERVER_EXTERNAL_PAYLOAD_REQUEST_TIMEOUT` |
| `DW_EXTERNAL_PAYLOAD_UPLOAD_EXPIRY` | `3600` | 已上传的外部载荷在不透明引用过期前可保持未认领状态的秒数。 | `WORKFLOW_SERVER_EXTERNAL_PAYLOAD_UPLOAD_EXPIRY` |
| `DW_MAX_MEMO_BYTES` | `262144` | 计划 memo 序列化后的最大字节数。工作流运行的 memo 由 `DW_V2_LIMIT_MEMO_SIZE_BYTES` 限制。 | `WORKFLOW_MAX_MEMO_BYTES` |
| `DW_MAX_SEARCH_ATTRIBUTES` | `100` | 单个工作流的搜索属性最大数量。 | `WORKFLOW_MAX_SEARCH_ATTRIBUTES` |
| `DW_MAX_SEARCH_ATTRIBUTE_KEY_LENGTH` | `128` | 单个搜索属性键的最大字节长度。 | `WORKFLOW_MAX_SEARCH_ATTRIBUTE_KEY_LENGTH` |
| `DW_MAX_SEARCH_ATTRIBUTE_VALUE_BYTES` | `2048` | 单个搜索属性字符串值的最大字节数。 | `WORKFLOW_MAX_SEARCH_ATTRIBUTE_VALUE_BYTES` |
| `DW_MAX_PENDING_ACTIVITIES` | `2000` | 在集群发现中以 `limits.max_pending_activities` 通告。Server 实际执行的上限是 `DW_V2_LIMIT_PENDING_ACTIVITIES`。 | `WORKFLOW_MAX_PENDING_ACTIVITIES` |
| `DW_MAX_PENDING_CHILDREN` | `2000` | 在集群发现中以 `limits.max_pending_children` 通告。Server 实际执行的上限是 `DW_V2_LIMIT_PENDING_CHILDREN`。 | `WORKFLOW_MAX_PENDING_CHILDREN` |
| `DW_COMPRESSION_ENABLED` | `true` | 当请求的 `Accept-Encoding` 允许时，用 gzip 或 deflate 压缩 1024 字节及以上的 JSON 响应。 | `WORKFLOW_SERVER_COMPRESSION_ENABLED` |

## Server 请求边界限制 {#server-request-boundary-limits}

使用独立 Server 时，在工作流任务、信号、更新或查询到达控制平面之前，HTTP 请求边界会应用另一组上限。超限请求会快速返回 `422 validation_failed`（整个请求体检查则返回 `413 payload_too_large`），使客户端获知拒绝原因，而 Server 不会向数据库写入任何行。

| 限制 | 默认值 | 设置 | 约束对象 |
|---|---|---|---|
| 请求体大小 | 2 MiB | `DW_MAX_PAYLOAD_BYTES` | HTTP 请求体的总字节数；工作流任务完成请求除外（见下一行） |
| 工作流任务完成大小 | 32 MiB（请求体大小的 16 倍） | 由 `DW_MAX_PAYLOAD_BYTES` 推导 | 带命令完成工作流任务的请求。每个命令的参数仍须符合单个载荷上限 |
| memo 大小 | 256 KiB | 计划使用 `DW_MAX_MEMO_BYTES`，运行使用 `DW_V2_LIMIT_MEMO_SIZE_BYTES` | `POST /workflows` 和 `POST /schedules` 中序列化的 memo |
| 搜索属性数量 | 100 | `DW_MAX_SEARCH_ATTRIBUTES` | 每个命名空间注册的自定义搜索属性数 |
| 搜索属性键长度 | 128 字节 | `DW_MAX_SEARCH_ATTRIBUTE_KEY_LENGTH` | 启动时单个搜索属性键的长度 |
| 搜索属性值大小 | 2 KiB | `DW_MAX_SEARCH_ATTRIBUTE_VALUE_BYTES` | 启动时的每个字符串值（以及数组值的每个元素） |
| 信号／更新／查询名称 | 256 字节 | 固定 | 信号／更新／查询名称的 URL 路径段 |
| `workflow_id` 长度 | 128 字符 | 固定 | `POST /workflows` 中的工作流 ID |
| `workflow_type` / `task_queue` / `business_key` | 255 字符 | 固定 | `POST /workflows` 中的字符串字段 |
| `request_id` | 255 字符 | 固定 | 信号／更新／取消／终止操作的去重令牌 |
| `reason` | 1,000 字符 | 固定 | 取消／终止／归档操作的原因文本 |

`DW_MAX_PAYLOAD_BYTES=0` 会将普通请求和工作流任务完成请求的上限设为零字节，因此 Server 会拒绝非空请求体。

原生 3.9.2 在信号和更新命令键的整个受理路径上应用现有的 255 Unicode 码点上限。255 字符的多字节 `request_id` 可被接受，256 字符则不经受理即被拒绝。这修复了 [3.9.1 按 UTF-8 字节数拒绝的问题](https://github.com/durable-workflow/server/issues/934#issuecomment-6853943056)。重试键是请求体中的 `request_id`；HTTP `X-Request-Id` 头不是命令键。

3.9.2 的新键控信号和已接受更新回执返回字面 `request_id`，并标明 `retained:false`、`intent_verified:true`。保留回执返回该键及 `retained:true`，保留原始命令、run、更新的标识。现代意图证明标明 `intent_verified:true`；兼容的意图记录引入前的旧式读取标明 `intent_verified:false`。无键和 bridge 回执保持原状。冲突与歧义拒绝以及支持它们的客户端版本，见[已发布修正](https://github.com/durable-workflow/server/releases/tag/3.9.2#command-keys-and-receipts)和[信号与更新命令键](./server-api-reference.md#command-keys)。

当前配置值发布在 `GET /api/cluster/info` 响应的 `limits` 下，客户端可在运行时发现这些限制：

```json
{
  "limits": {
    "max_payload_bytes": 2097152,
    "max_memo_bytes": 262144,
    "max_search_attributes": 100,
    "max_search_attribute_key_length": 128,
    "max_search_attribute_value_bytes": 2048,
    "max_operation_name_length": 256,
    "max_pending_activities": 2000,
    "max_pending_children": 2000
  }
}
```

验证错误通过标准控制平面错误信封返回，包含 `reason: "validation_failed"` 和以出错字段（`signal_name`、`update_name`、`query_name`、`search_attributes`、`memo` 等）为键的 `validation_errors` 映射。载荷大小超限使用 `reason: "payload_too_large"` 和 `413` 状态码。

### 原生 worker 命令的名称和 ID {#native-worker-command-name-limits}

表中列出存储的字符数上限。下述 runtime 字节检查也仍然适用。workflow ID 一行是启动 API 的独立限制；子调用字段的上限比其他命令更严格。

| 字段 | 最大字符数 | 范围 |
|---|---|---|
| `workflow_id` | 128 | `POST /api/workflows` |
| `activity_type` | 191 | activity 命令 |
| `signal_name` | 191 | `open_signal_wait` |
| `condition_key` / `condition_definition_fingerprint` | 191 | `open_condition_wait` |
| `connection` | 255 | worker 命令 |
| `queue` | 255 | 除 `start_child_workflow` 外的 worker 命令 |
| `workflow_type` | 255 | `continue_as_new` |
| `workflow_type` / `queue` | 191 | `start_child_workflow` |

原生 3.8.0 和 3.9.1 都仍有 UTF-8 字节检查。`activity_type`、`open_signal_wait.signal_name`、显式指定的 `schedule_activity.queue` 以及 `continue_as_new.workflow_type` / `queue` 使用解析器的 255 字节上限（`422 invalid_request`）。子调用的 `workflow_type` 和 `queue` 还受到 191 字节检查，可能返回 `422 unsupported_child_options`。例如，由 128 个 `é` 组成的 activity 类型占 256 字节，即使只有 128 个字符也会被拒绝。新的字符数检查不会取消这些字节检查。

过长的名称会在写入任何内容之前收到 `422 validation_failed`，并指明字段，例如 `commands.0.activity_type`。上述 HTTP 操作名的 256 字节上限是独立限制。

### 工作流任务完成大小 {#workflow-task-completion-size}

带命令完成工作流任务的请求（`POST /api/worker/workflow-tasks/{id}/complete` 和 `POST /api/worker/activity-tasks/{id}/continuation/complete`）最多可达 `DW_MAX_PAYLOAD_BYTES` 的 16 倍：默认 2 MiB 时为 32 MiB。该上限没有单独的设置。完成请求中每个命令的参数仍须符合单个载荷上限。

集群信息以 `limits.max_workflow_task_completion_bytes` 提供该预算。它统计整个编码后的请求体，包括封装和元数据。请直接使用这个值，不要自行计算。

更大的完成请求会在记录任何内容之前以 `413 payload_too_large` 和 `limit_kind: workflow_task_completion_bytes` 被拒绝。重放该任务会生成相同的命令，因此重新发送完成请求会得到同样的拒绝。PHP、Python 和 Rust Worker 不会重新发送：它们只会让运行失败一次，失败消息以 `Structural limit exceeded: workflow_task_completion_bytes:` 开头并给出两个大小，Server 以 `failure_category = structural_limit` 记录该失败。

要让完成请求保持在上限之内：

- 将大型扇出拆分为分布在多个工作流任务中的较小批次。
- 将工作移到子工作流中，或使用 continue-as-new。
- 外部 payload 存储仅用于受支持的 payload 位置。activity continuation 命令参数仍须 inline；activity/result 上传许可不授权在这些命令参数中放置引用。

## 启动审计 {#startup-audit}

| 变量 | 默认值 | 用途 | 旧版别名 |
| --- | --- | --- | --- |
| `DW_ENV_AUDIT_STRICT` | `0` | 设为 `1` 时，如果审计发现未知的 `DW_*` 名称或旧名称，则拒绝启动。 | - |

## 工作流引擎设置 {#workflow-engine-settings}

工作流引擎的这些设置使用 `DW_V2_*` 前缀。

| 变量 | 默认值 | 用途 | 旧版别名 |
| --- | --- | --- | --- |
| `DW_V2_CONTINUE_AS_NEW_EVENT_THRESHOLD` | `10000` | 达到该历史事件数量时，建议执行 continue-as-new。 | `WORKFLOW_V2_CONTINUE_AS_NEW_EVENT_THRESHOLD` |
| `DW_V2_CONTINUE_AS_NEW_SIZE_BYTES_THRESHOLD` | `5242880` | 序列化历史达到该字节数时，建议执行 continue-as-new。 | `WORKFLOW_V2_CONTINUE_AS_NEW_SIZE_BYTES_THRESHOLD` |
| `DW_V2_HISTORY_EXPORT_SIGNING_KEY` | 未设置 | 用于认证历史导出归档的可选 HMAC 密钥。 | `WORKFLOW_V2_HISTORY_EXPORT_SIGNING_KEY` |
| `DW_V2_HISTORY_EXPORT_SIGNING_KEY_ID` | 未设置 | 与签名历史导出一同记录的密钥标识。 | `WORKFLOW_V2_HISTORY_EXPORT_SIGNING_KEY_ID` |
| `DW_V2_UPDATE_WAIT_COMPLETION_TIMEOUT_SECONDS` | `10` | 请求省略 `wait_timeout_seconds` 时，Server 等待更新到达终态的秒数。大于 60 的值按 60 处理。 | `WORKFLOW_V2_UPDATE_WAIT_COMPLETION_TIMEOUT_SECONDS` |
| `DW_V2_LIMIT_PENDING_ACTIVITIES` | `2000` | 一个运行可拥有的待处理或执行中活动数量。 | `WORKFLOW_V2_LIMIT_PENDING_ACTIVITIES` |
| `DW_V2_LIMIT_PENDING_CHILDREN` | `1000` | 一个运行可拥有的未关闭子工作流数量。 | `WORKFLOW_V2_LIMIT_PENDING_CHILDREN` |
| `DW_V2_LIMIT_PENDING_TIMERS` | `2000` | 一个运行可拥有的待处理定时器数量。 | `WORKFLOW_V2_LIMIT_PENDING_TIMERS` |
| `DW_V2_LIMIT_PENDING_SIGNALS` | `5000` | 一个运行可拥有的已接收信号数量。 | `WORKFLOW_V2_LIMIT_PENDING_SIGNALS` |
| `DW_V2_LIMIT_PENDING_UPDATES` | `500` | 一个运行可拥有的已接受更新数量。 | `WORKFLOW_V2_LIMIT_PENDING_UPDATES` |
| `DW_V2_LIMIT_PAYLOAD_SIZE_BYTES` | `2097152` | 单个序列化载荷的字节数。 | `WORKFLOW_V2_LIMIT_PAYLOAD_SIZE_BYTES` |
| `DW_V2_LIMIT_MEMO_SIZE_BYTES` | `262144` | 工作流运行 memo 的字节数。 | `WORKFLOW_V2_LIMIT_MEMO_SIZE_BYTES` |
| `DW_V2_LIMIT_HISTORY_TRANSACTION_SIZE` | `5000` | 一次工作流任务完成可写入的历史事件数量。 | `WORKFLOW_V2_LIMIT_HISTORY_TRANSACTION_SIZE` |
| `DW_V2_LIMIT_HISTORY_TRANSACTION_BYTES` | `134217728` | 一次工作流任务完成可写入的历史字节数。`0` 关闭该限制。未设置时，它是完成大小上限的四倍，且不低于 16 MiB。 | `WORKFLOW_V2_LIMIT_HISTORY_TRANSACTION_BYTES` |
| `DW_V2_MATCHING_ROLE_QUEUE_WAKE` | `true` | `false` 或 `0` 会关闭维护循环中的修复轮次，该轮次负责恢复过期和孤立的任务。Server 没有单独的修复进程，因此请不要设置它。 | `WORKFLOW_V2_MATCHING_ROLE_QUEUE_WAKE` |
| `DW_V2_TASK_REPAIR_LOOP_THROTTLE_SECONDS` | `5` | 受节流的任务修复轮次之间的最短间隔，单位为秒，由进程内的所有范围共用。`0` 禁用节流。 | `WORKFLOW_V2_TASK_REPAIR_LOOP_THROTTLE_SECONDS` |

## 外部载荷配额 {#external-payload-quotas-and-s3}

| 变量 | 默认值 | 用途 | 旧别名 |
| --- | --- | --- | --- |
| `DW_EXTERNAL_PAYLOAD_COMPLETION_MAX_BYTES` | `unset` | 一次持租约完成操作的不可变 upload slots 中不同字节的总量；未设置时使用 `DW_EXTERNAL_PAYLOAD_MAX_BYTES`。 | `WORKFLOW_SERVER_EXTERNAL_PAYLOAD_COMPLETION_MAX_BYTES` |
| `DW_EXTERNAL_PAYLOAD_MAX_BYTES_PER_NAMESPACE` | `unset` | 每个命名空间外部 payload 累计字节数上限；就绪和进行中对象都计入，未设置即无限制。 | `WORKFLOW_SERVER_EXTERNAL_PAYLOAD_MAX_BYTES_PER_NAMESPACE` |
| `DW_EXTERNAL_PAYLOAD_MAX_OBJECTS_PER_NAMESPACE` | `unset` | 每个命名空间外部 payload 对象数上限；就绪和进行中对象都计入，未设置即无限制。 | `WORKFLOW_SERVER_EXTERNAL_PAYLOAD_MAX_OBJECTS_PER_NAMESPACE` |
| `DW_EXTERNAL_PAYLOAD_HARD_MAX_BYTES_PER_NAMESPACE` | `unset` | 不可绕过的命名空间外部 payload 累计字节硬上限，也约束覆盖值。 | `WORKFLOW_SERVER_EXTERNAL_PAYLOAD_HARD_MAX_BYTES_PER_NAMESPACE` |
| `DW_EXTERNAL_PAYLOAD_HARD_MAX_OBJECTS_PER_NAMESPACE` | `unset` | 不可绕过的命名空间外部 payload 对象数硬上限，也约束覆盖值。 | `WORKFLOW_SERVER_EXTERNAL_PAYLOAD_HARD_MAX_OBJECTS_PER_NAMESPACE` |
| `DW_EXTERNAL_PAYLOAD_NAMESPACE_OVERRIDES` | `{}` | 以命名空间为键的 JSON 对象，覆盖 `max_bytes` 和 `max_objects` 配额。 | `WORKFLOW_SERVER_EXTERNAL_PAYLOAD_NAMESPACE_OVERRIDES` |

## 协调、存储与运行时 {#coordination-storage-and-runtime-controls}

| 变量 | 默认值 | 用途 | 旧别名 |
| --- | --- | --- | --- |
| `DW_OBSERVABILITY_CONTEXT_ENABLED` | `false` | `true` 或 `1` 会在工作流启动、信号、更新和取消时接受调用方的 W3C `traceparent`，并在已选择启用的轮询中传递它。 | - |
| `DW_STORAGE_ADMISSION_FILE` | `unset` | 可选的本地只读存储压力观测文件；观测无效或过期时拒绝写入。 | - |
| `DW_STORAGE_ADMISSION_SOURCE` | `unset` | 准入观测中预期的存储资源标识。 | - |
| `DW_STORAGE_ADMISSION_MAX_AGE_SECONDS` | `15` | 存储观测的最大有效时间，单位秒，范围 1〜300。 | - |
| `DW_RUNTIME_CREDENTIALS_ENABLED` | `false` | 通过 admin API 启用由数据库持久保存、绑定命名空间的运行时 bearer 凭据。 | `WORKFLOW_SERVER_RUNTIME_CREDENTIALS_ENABLED` |

## 运行基础设施变量 {#runtime-infrastructure-variables}

除 `DW_*` 设置外，Server 还会读取以下变量。

| 分组 | 变量 | 用途 |
| --- | --- | --- |
| 应用 | `APP_KEY` | 未设置 `DW_SERVER_KEY` 时，用于签名计划列表继续令牌。 |
| 数据库 | `DB_CONNECTION`、`DB_HOST`、`DB_PORT`、`DB_DATABASE`、`DB_USERNAME`、`DB_PASSWORD`、`DB_SOCKET`、`DB_URL`、`DB_SSLMODE`（`DB_SSL_MODE`）、`DB_SSLROOTCERT`（`DB_SSL_ROOT_CERT`）、`MYSQL_ATTR_SSL_CA` | Server 的数据库连接。参见[数据库 TLS](#database-tls)。 |

## 数据库 TLS {#database-tls}

请在每个 Server 副本以及使用同一数据库的每条 schema 命令（`schema-bootstrap`、`schema-upgrade`、`schema-check`）上设置这些变量。PostgreSQL 默认为 `prefer`。MySQL 和 MariaDB 未指定模式时保留原有连接默认值。这些默认值都不能保证经过身份验证的加密连接。

| `DB_SSLMODE` | PostgreSQL | MySQL / MariaDB |
| --- | --- | --- |
| `disable` | 不使用 TLS。 | 不使用 TLS；拒绝冲突的 TLS 选项。 |
| `allow`, `prefer` | 机会式 TLS，不保证加密或身份验证。 | 拒绝。 |
| `require` | 必须加密。 | 必须加密。 |
| `verify-ca` | 必须加密并验证受信任的证书链。 | 拒绝：Server 不提供不含主机名验证的证书链验证。 |
| `verify-full` | 必须加密、验证受信任的证书链并匹配主机名。 | 必须加密、验证受信任的证书链并匹配主机名。 |

`DB_SSL_MODE` 是 `DB_SSLMODE` 的别名，`DB_SSL_ROOT_CERT` 是 `DB_SSLROOTCERT` 的别名。验证证书时，应在每个 Server 容器中，将可读的 CA 文件挂载到配置的路径。MySQL/MariaDB 显式使用 `verify-full` 时，也可用 `MYSQL_ATTR_SSL_CA` 提供 CA。规范变量、别名或 URL 设置冲突会阻止启动。必须使用 TLS 时，需要明确的 TCP 主机名，不能使用 Unix 套接字。

```dotenv
DB_CONNECTION=pgsql
DB_HOST=database.example.com
DB_SSLMODE=verify-full
DB_SSLROOTCERT=/run/database-ca/ca.pem
```

使用证书中的 DNS 主机名。Helm 部署应配置 `externalDatabase.sslMode` 和 `externalDatabase.tls.existingSecret` / `caKey`。安装或升级前先创建 Secret。Chart 会将其 CA 挂载到 Server Pod 和 schema 升级钩子中。

## 容器日志 {#container-logs}

Server 将日志写入标准错误输出，因此可以用 `docker logs` 或 `kubectl logs` 收集。

## 迁移说明 {#migration-notes}

迁移旧部署时，先改用公开名称，并将旧名称设为未设置。若两者同时存在，运维人员应以 `DW_*` 值为准，并移除旧名称。

```bash
# Before
WORKFLOW_SERVER_AUTH_DRIVER=token
WORKFLOW_SERVER_OPERATOR_TOKEN=operator-secret

# After
DW_AUTH_DRIVER=token
DW_OPERATOR_TOKEN=operator-secret
```

迁移后以 `DW_ENV_AUDIT_STRICT=1` 启动 Server 镜像，检查拼写错误、过时别名和从旧运行手册复制的设置。
