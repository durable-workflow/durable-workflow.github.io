---
sidebar_position: 3
title: Server 配置参考
description: Durable Workflow Server 环境变量、默认值、旧版别名及运行基础设施设置参考。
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

本页说明 Durable Workflow Server 镜像面向运维人员的 `DW_*` 环境变量契约。构建部署模板、检查生产配置，或将旧的 `WORKFLOW_*` / `ACTIVITY_*` 名称迁移到 v2 Server 契约时，请参考本页。当前 Server 是原生 3.x Server；[原生 Server 3.x](#native-server-3x) 列出它遵循、忽略或拒绝的设置。PHP Server 2.x 已冻结在 2.11.8。

PHP Server 2.11.8 仍未修补 11 月的 Laravel 安全公告问题。现有固定版本部署应遵循[有条件的暴露说明及 ingress/签名链接措施](./server.md#retired-php-server-security)；更改这些设置不会修补镜像。

PHP 2.x Server 还使用常规 Laravel 运行时设置，例如 `DB_*`、`REDIS_*`、`QUEUE_CONNECTION` 和 `CACHE_STORE`。这些变量属于部署基础设施，并非 Durable Workflow API 控制项，因此单独列出。

## 原生 Server 3.x {#native-server-3x}

本页的变量表记录 PHP Server 2.11.0 发布的 `DW_*` 契约，其用途说明描述的是 PHP 2.x。原生 3.x Server 读取相同的名称及相同的旧版别名，并通过启动审计为每个契约设置确定一种处置方式：

- **遵循：** 原生 Server 读取该设置并采用 PHP 中的含义。下文未列出的设置均被遵循。
- **忽略：** 原生 Server 接受该设置，但它不会改变客户端或运维人员可观察到的任何行为。
- **非默认值即拒绝：** 除非该设置未设置或保持 PHP 默认值，否则原生 Server 拒绝启动。启动错误会给出该设置、可接受的值以及原因。

原生 Server 只在进程启动时读取一次环境，并且不保留配置缓存。要更改设置，请重启或替换 Server 进程。与 PHP 的 `env:audit` 一样，原生审计会对未知的 `DW_*` 名称和旧名称发出警告；设置 `DW_ENV_AUDIT_STRICT=1` 后，这些警告会变为拒绝启动。

除非以下设置保持所列的值，否则原生 Server 拒绝启动：

| 原因 | 设置及接受的值 |
| --- | --- |
| 原生 Server 始终将运行固定到其记录的工作流定义 | `DW_V2_PIN_TO_RECORDED_FINGERPRINT`: 未设置或 `true` |
| 原生 Server 无法应用修改后的 Nexus 操作限制 | `DW_MAX_NEXUS_OPERATIONS_PER_CALLER`: 未设置或 `200`<br />`DW_MAX_OPERATION_NAME_LENGTH`: 未设置或 `256` |
| 原生 Server 无法应用修改后的指标序列限制 | `DW_METRICS_PROMETHEUS_ACTIVITY_SERIES_LIMIT`: 未设置或 `100`<br />`DW_METRICS_PROMETHEUS_TASK_QUEUE_SERIES_LIMIT`: 未设置或 `100`<br />`DW_METRICS_PROMETHEUS_WORKFLOW_SERIES_LIMIT`: 未设置或 `100`<br />`DW_METRICS_WORKFLOW_TASK_FAILURE_TYPE_LIMIT`: 未设置或 `20` |
| 原生 Server 无法应用修改后的待处理查询任务上限 | `DW_QUERY_TASK_MAX_PENDING_PER_QUEUE`: 未设置或 `1024` |
| 原生 Server 无法应用修改后的结构限制 | `DW_V2_LIMIT_COMMAND_BATCH_SIZE`: 未设置或 `1000` |
| 原生 Server 无法应用修改后的任务修复时序 | `DW_V2_TASK_REPAIR_FAILURE_BACKOFF_MAX_SECONDS`: 未设置或 `60`<br />`DW_V2_TASK_REPAIR_REDISPATCH_AFTER_SECONDS`: 未设置或 `3`<br />`DW_V2_TASK_REPAIR_SCAN_LIMIT`: 未设置或 `25` |
| 原生 Server 不转换改用 UTC 之前保存的调度时间戳 | `DW_V2_LEGACY_SCHEDULE_STORAGE_TIMEZONE`: 未设置或空 |
| 原生 Server 不公开包来源信息 | `DW_EXPOSE_PACKAGE_PROVENANCE`: 未设置或 `false` |
| 原生 Server 不报告多节点声明 | `DW_V2_MULTI_NODE`: 未设置或 `false` |
| 原生 Server 不运行 Workflow 1 工作流 | `DW_V1_ENABLED`: 未设置或 `false` |
| 原生 Server 不验证 Worker 集群兼容性 | `DW_V2_FLEET_VALIDATION_MODE`: 未设置或不为 `fail` |
| 原生 Server 只将任务交给轮询中的 Worker | `DW_TASK_DISPATCH_MODE`: 未设置或 `poll` |
| 原生 Server 没有外部执行器配置 | `DW_EXTERNAL_EXECUTOR_CONFIG_OVERLAY`: 未设置或为空<br />`DW_EXTERNAL_EXECUTOR_CONFIG_PATH`: 未设置或为空 |
| 原生 Server 没有 memo 迁移恢复模式 | `DW_WORKFLOW_MEMO_MIGRATION_RECOVERY`: 未设置或为空 |
| 原生 Server 没有命名空间持久化状态限制 | `DW_NAMESPACE_DURABLE_HARD_LIMITS`: 未设置或 `{}`<br />`DW_NAMESPACE_DURABLE_LIMITS`: 未设置或 `{}`<br />`DW_NAMESPACE_DURABLE_OVERRIDES`: 未设置或 `{}` |
| 原生 Server 没有命名空间请求准入限制 | `DW_NAMESPACE_ADMISSION_OVERRIDES`: 未设置或 `{}`<br />`DW_NAMESPACE_HARD_MAX_CONCURRENT_REQUESTS`: 未设置或为空<br />`DW_NAMESPACE_HARD_MAX_REQUESTS_PER_MINUTE`: 未设置或为空<br />`DW_NAMESPACE_MAX_CONCURRENT_REQUESTS`: 未设置或为空<br />`DW_NAMESPACE_MAX_REQUESTS_PER_MINUTE`: 未设置或为空 |
| 原生 Server 没有服务边界策略 | `DW_SERVICE_BOUNDARY_CROSS_NAMESPACE_DEFAULT`: 未设置或 `allow`<br />`DW_SERVICE_BOUNDARY_HARD_MAX_IN_FLIGHT`: 未设置或为空<br />`DW_SERVICE_BOUNDARY_HARD_RATE_LIMIT_PER_MINUTE`: 未设置或为空<br />`DW_SERVICE_BOUNDARY_MAX_IN_FLIGHT`: 未设置或为空<br />`DW_SERVICE_BOUNDARY_NAMESPACE_MAX_IN_FLIGHT`: 未设置或为空<br />`DW_SERVICE_BOUNDARY_NAMESPACE_OVERRIDES`: 未设置或 `{}`<br />`DW_SERVICE_BOUNDARY_NAMESPACE_RATE_LIMIT_PER_MINUTE`: 未设置或为空<br />`DW_SERVICE_BOUNDARY_RATE_LIMIT_PER_MINUTE`: 未设置或为空 |
| 原生 Server 没有任务准入限制 | `DW_ACTIVITY_TASK_MAX_ACTIVE_LEASES_PER_NAMESPACE`: 未设置、为空或不是正数<br />`DW_ACTIVITY_TASK_MAX_ACTIVE_LEASES_PER_QUEUE`: 未设置、为空或不是正数<br />`DW_ACTIVITY_TASK_MAX_DISPATCHES_PER_MINUTE`: 未设置、为空或不是正数<br />`DW_ACTIVITY_TASK_MAX_DISPATCHES_PER_MINUTE_PER_NAMESPACE`: 未设置、为空或不是正数<br />`DW_TASK_QUEUE_ADMISSION_OVERRIDES`: 未设置或 `{}`<br />`DW_WORKFLOW_TASK_MAX_ACTIVE_LEASES_PER_NAMESPACE`: 未设置、为空或不是正数<br />`DW_WORKFLOW_TASK_MAX_ACTIVE_LEASES_PER_QUEUE`: 未设置、为空或不是正数<br />`DW_WORKFLOW_TASK_MAX_DISPATCHES_PER_MINUTE`: 未设置、为空或不是正数<br />`DW_WORKFLOW_TASK_MAX_DISPATCHES_PER_MINUTE_PER_NAMESPACE`: 未设置、为空或不是正数 |
| 原生 Server 只实现一个 Worker 协议版本 | `DW_WORKER_PROTOCOL_VERSION`: 未设置或 `1.20` |
| 原生 Server 将工作流表保存在其唯一的数据库连接上 | `DW_STORAGE_CONNECTION`: 未设置、空或 `DB_CONNECTION` 的名称 |
| 原生 Server 从不信任转发的归属请求头 | `DW_TRUST_FORWARDED_ATTRIBUTION_HEADERS`: 未设置或 `false` |
| 原生 Server 只将运行固定到已注册的 Worker 构建 ID，没有 Server 级兼容性标记 | `DW_V2_COMPATIBILITY_HEARTBEAT_TTL`: 未设置或 `30`<br />`DW_V2_COMPATIBILITY_NAMESPACE`: 未设置或为空<br />`DW_V2_CURRENT_COMPATIBILITY`: 未设置或为空<br />`DW_V2_NAMESPACE`: 未设置或为空<br />`DW_V2_SUPPORTED_COMPATIBILITIES`: 未设置或为空 |
| 原生 Server 不报告载荷编解码器问题 | `DW_SERIALIZER`: 未设置、为空或 `avro` |
| 原生 Server 只作为独立 HTTP Server 进程运行 | `DW_MODE`: 未设置或 `service`<br />`DW_SERVER_PROCESS_CLASS`: 未设置或不是 `scheduler_node`、`worker_node` 之一<br />`DW_SERVER_TOPOLOGY_SHAPE`: 未设置或不是 `embedded`、`split_control_execution` 之一 |
| 对未指定命名空间的请求，原生 Server 使用 `default` | `DW_DEFAULT_NAMESPACE`: 未设置或 `default` |
| 原生 Server 只将外部载荷存储在本地磁盘上 | `DW_EXTERNAL_PAYLOAD_S3_BUCKET`: 未设置或为空 |
| 原生 Server 只支持自身的令牌认证 | `DW_AUTH_BACKWARD_COMPATIBLE`: 未设置或 `true`<br />`DW_AUTH_PROVIDER`: 未设置或为空<br />`DW_PRINCIPAL_TOKENS`: 未设置或为空 |

原生 Server 接受但忽略：`DW_ADMIN_SIGNATURE_KEY`、`DW_AUTH_METHOD_HEADER`、`DW_AUTH_STATUS_HEADER`、`DW_BOOTSTRAP_DELAY_SECONDS`、`DW_BOOTSTRAP_RETRIES`、`DW_CALLER_LABEL_HEADER`、`DW_CALLER_TYPE_HEADER`、`DW_DUE_TIMER_RECOVERY_SCAN_LIMIT`、`DW_EXPIRED_WORKFLOW_TASK_RECOVERY_TTL_SECONDS`、`DW_EXTERNAL_PAYLOAD_S3_ACCESS_KEY_ID`、`DW_EXTERNAL_PAYLOAD_S3_ENDPOINT`、`DW_EXTERNAL_PAYLOAD_S3_REGION`、`DW_EXTERNAL_PAYLOAD_S3_SECRET_ACCESS_KEY`、`DW_EXTERNAL_PAYLOAD_S3_SESSION_TOKEN`、`DW_EXTERNAL_PAYLOAD_S3_USE_PATH_STYLE_ENDPOINT`、`DW_MAX_HISTORY_EVENTS`、`DW_MAX_TASKS_PER_POLL`、`DW_OBSERVABILITY_BAGGAGE_ALLOWLIST`、`DW_OPERATOR_SIGNATURE_KEY`、`DW_PACKAGE_PROVENANCE_PATH`、`DW_POLLING_CACHE_PATH`、`DW_QUERY_TASK_POLL_MAX_CONCURRENT_PER_NAMESPACE`、`DW_SIGNATURE_KEY`、`DW_SQLITE_CLAIM_LOCK_TTL_SECONDS`、`DW_SQLITE_CLAIM_LOCK_WAIT_SECONDS`、`DW_V2_CACHE_VALIDATION_MODE`、`DW_V2_GUARDRAILS_BOOT`、`DW_V2_LIMIT_SEARCH_ATTRIBUTE_SIZE_BYTES`、`DW_V2_LIMIT_WARNING_THRESHOLD_PERCENT`、`DW_V2_TASK_DISPATCH_MODE`、`DW_V2_TENANCY_ENVIRONMENT`、`DW_V2_TENANCY_ORGANIZATION`、`DW_V2_TENANCY_PROJECT`、`DW_V2_UPDATE_WAIT_POLL_INTERVAL_MS`、`DW_V2_VALIDATE_CACHE_BACKEND`、`DW_WAKE_SIGNAL_TTL_SECONDS`、`DW_WORKER_LONG_POLL_MAX_CONCURRENT_PER_NAMESPACE`、`DW_WORKER_POLL_INTERVAL_MS`、`DW_WORKER_POLL_SIGNAL_CHECK_INTERVAL_MS`、`DW_WORKER_SIGNATURE_KEY`。

原生 Server 以不同于 PHP 2.x 的含义遵循以下设置：

- `DW_WORKER_LONG_POLL_MAX_CONCURRENT`：整个节点上保持中的工作流及活动轮询等待的上限。超出上限仍需等待的轮询会立即收到 `429 long_poll_capacity_exhausted` 和 `Retry-After: 1`。未设置时等待不受限制；`0` 拒绝所有等待。原生 Server 不会根据 `PHP_CLI_SERVER_WORKERS` 推导默认值。
- `DW_QUERY_TASK_POLL_MAX_CONCURRENT`：整个节点上保持中的查询任务及更新校验轮询等待的独立上限。未设置时等待不受限制。
- `DW_WORKER_LONG_POLL_RESERVED_HTTP_WORKERS`：Worker 轮询探测为健康检查、就绪检查和控制平面请求在请求池中保留的数据库连接数。未设置时不保留。
- `DW_V2_MATCHING_ROLE_QUEUE_WAKE`：设为 `false` 或 `0` 会关闭维护循环中恢复过期及孤立任务的修复环节。原生 Server 没有独立的修复进程，因此请保持未设置。
- `DW_V2_TASK_REPAIR_LOOP_THROTTLE_SECONDS`：受节流的任务修复环节之间的最小间隔秒数，由进程内所有范围共享。`0` 关闭节流。
- `DW_OBSERVABILITY_CONTEXT_ENABLED`：设为 `true` 或 `1` 时，在工作流启动、信号、更新和取消时接受调用方的 W3C `traceparent`，并在请求它的轮询中交付。
- `DW_COMPRESSION_ENABLED`：当请求的 `Accept-Encoding` 允许时，用 gzip 或 deflate 压缩 1024 字节及以上的 JSON 响应。

原生 Server 3.68.0 及更高版本读取 `DW_INVOCABLE_CARRIERS_PATH`，即 `durable-workflow.invocable-carriers.config` 文件的路径。该文件列出绑定到可调用载体（`invocable_http`）的服务调用可以访问的全部端点，不在其中的端点一律不可访问。原生 Server 在启动时读取该文件一次；文件无效时拒绝启动，并在消息中指明相关载体和违反的规则。它不是外部执行器配置：原生 Server 仍然拒绝 `DW_EXTERNAL_EXECUTOR_CONFIG_PATH` 和 `DW_EXTERNAL_EXECUTOR_CONFIG_OVERLAY`，这两个变量在 PHP 2.x 上用于将活动任务映射到载体。参见[服务调用可调用载体](./invocable-carrier.md#service-call-invocable-carriers)以及 Server 参考中的 [Invocable carriers](https://github.com/durable-workflow/server/blob/main/docs/server-reference.md#invocable-carriers)。

原生 3.9.1 支持基于运维方发布的本地观测、按需启用的存储准入。将 `DW_STORAGE_ADMISSION_FILE` 设置为该文件的绝对路径，将 `DW_STORAGE_ADMISSION_SOURCE` 设置为预期的来源标识；`DW_STORAGE_ADMISSION_MAX_AGE_SECONDS` 默认为 15（允许范围 1–300）。路径和来源都未设置时，该功能处于禁用状态。观测缺失、无效或过期时，新工作以 `503 storage_admission_unavailable` 被拒绝；观测为 `draining` 或 `fenced` 时，新工作以 `503 storage_pressure` 被拒绝。就绪检查同样返回 503，而数据库健康状态可能仍为 200。[已发布的 3.9.1 文件读取方验证](https://github.com/durable-workflow/server/issues/951#issuecomment-6853859351)验证了这些情况以及文件原子替换后的恢复。它们不验证物理配额测量。这是准入控制，不是写入隔离或字节预留。

原生 3.9.2 还要求已打开的观测文件描述符属于 root 或 Server 的有效 UID。属主不符时以 `storage_admission_unavailable` 失败关闭；属主、类型、模式和内容检查使用同一个描述符。运维方仍须提供可信的上级目录以及预期的只读容器映射：运行时不强制检查上级目录的属主。[已发布的 3.9.2 修正](https://github.com/durable-workflow/server/releases/tag/3.9.2#storage-admission-observation-ownership)并未确立物理采集器的验收，也没有增加排空期间的完成上传豁免。

原生 Server 没有服务器端任务队列租约上限或派发上限、预算组、命名空间请求准入、命名空间持久状态配额或按命名空间的保持中轮询上限，目前也没有对应的原生替代方案。它的保持中轮询上限是上文所述的整个节点上限。每个原生 Server 进程最多打开四个数据库连接。查询任务有固定上限：每个命名空间最多16个待处理或已租用的任务，超出后新查询会与 PHP 一样以 HTTP `429` 和 `query_task_queue_full` 被拒绝；该上限不可配置。要在原生 Server 上限制任务并发，请调整每个 SDK Worker 的执行槽数量和 Worker 数量。PHP 2.x 的控制项见[任务队列准入](/docs/polyglot/task-queue-admission)。

原生 Server 的身份验证与 PHP 2.x 有以下不同：

- `DW_AUTH_TOKEN` 为必需项。缺少它时原生 Server 拒绝启动；它对每个角色都接受该共享令牌，同时也接受任何按角色划分的令牌。
- `DW_AUTH_DRIVER` 只接受 `token`。原生 Server 拒绝 `signature`，发布镜像还会拒绝 `none`。签名密钥相关设置会被忽略。

原生 Server 还读取 PHP 契约之外的设置：

- `DW_BIND_ADDRESS`：监听地址。二进制文件默认为 `127.0.0.1:8080`；已发布镜像设置为 `0.0.0.0:8080`。
- `DW_RUST_MAINTENANCE_LOOP`：设为 `1` 或 `true` 时，会在进程内定时器与调度循环中加入修复过程（任务修复和活动超时）。已发布镜像设置为 `1`，因为它没有独立的调度器。
- `DW_RUST_EXPERIMENTAL`：仅没有发布版本的开发构建要求设为 `1`。发布镜像无需设置。
- `DW_UPGRADE_BACKUP_FINGERPRINT` 和 `DW_RUST_UPGRADE_QUEUE_*`：对 PHP 数据库执行单向 [原生接管](%%artifact.serverTakeoverRunbookUrl%%) 时的输入；该接管已在运行手册说明的范围内于已发布的 3.0.4 镜像上通过资格验证。
- `DW_V2_LIMIT_HISTORY_TRANSACTION_ROWS`（旧名称 `WORKFLOW_V2_LIMIT_HISTORY_TRANSACTION_ROWS`）：在加入 PHP 契约之前即已被遵循。
- 原生专有设置，例如 `DW_WORKER_LEASE_CREDENTIAL`、`DW_WORKER_REGISTRATION_RETENTION_SECONDS`、`DW_HTTP_ACCESS_LOG`、`DW_HTTP_BODY_READ_TIMEOUT_SECONDS`、`DW_TRANSITION_RUN_SNAPSHOT`，以及历史记录的警告和扇出阈值。[Server 环境变量参考](https://github.com/durable-workflow/server/blob/main/docs/server-reference.md#environment-variable-reference)列出了原生 Server 读取、拒绝或忽略的每项设置。
- `DW_VIEWER_TOKEN`：只读的 `viewer` 令牌。它必须与其他所有令牌都不同。
- `DW_WATERLINE_ENABLED`（默认 `false`）、`DW_WATERLINE_PATH`（默认 `/waterline`）、`DW_WATERLINE_COOKIE_SECURE`（默认 `true`）、`DW_WATERLINE_SESSION_TTL_SECONDS`（默认 `28800`）、`DW_WATERLINE_SESSION_IDLE_SECONDS`（默认 `1800`）、`DW_WATERLINE_ENV_NAME` 和 `DW_WATERLINE_ENV_COLOR`（旧名称 `WATERLINE_ENV_NAME` 和 `WATERLINE_ENV_COLOR`）：自 3.52.1 起用于[内置 Waterline UI](/docs/monitoring#built-in-waterline)。
- `DW_ACTIVITY_FAILURE_CAUSES_ENABLED`（默认 `false`，自 3.54.0 起）：`true` 或 `1` 会在远程活动失败报告中接受原因链，并通告 `activity_failure_cause_chain` 能力。除 `true`、`false`、`1` 或 `0` 之外的任何值都会导致拒绝启动。关闭后，已保留的原因链及其读取者限制仍然保留。推出顺序请参阅[活动失败原因链](/docs/failures-and-recovery#activity-failure-cause-chains)。
- Avro JSON 开关，默认均为 `false`：`DW_AVRO_JSON_ACTIVITY_ARGUMENTS_ENABLED`（自 3.43.0 起）、`DW_AVRO_JSON_SIGNAL_INPUT_ENABLED`（自 3.53.0 起）、`DW_AVRO_JSON_SELECTED_RUN_SIGNAL_INPUT_ENABLED` 和 `DW_AVRO_JSON_SIGNAL_WITH_START_INPUT_ENABLED`（自 3.54.0 起），以及自 3.55.0 起的 `DW_AVRO_JSON_ACTIVITY_WORKER_INPUT_ENABLED`、`DW_AVRO_JSON_WORKFLOW_WORKER_INPUT_ENABLED`、`DW_AVRO_JSON_WORKFLOW_TASK_RESPONSES_ENABLED`、`DW_AVRO_JSON_STRICT_ACTIVITY_WORKERS_ENABLED` 和 `DW_AVRO_JSON_STRICT_WORKFLOW_WORKERS_ENABLED`，以及自 3.56.0 起的 `DW_AVRO_JSON_UPDATE_INPUT_ENABLED` 和 `DW_AVRO_JSON_MESSAGE_STREAM_INPUT_ENABLED`。每个开关接受 `true`、`false`、`1` 或 `0`。任何其他值，或打开某个开关而未打开其依赖的开关，都会导致拒绝启动。[Avro JSON 与仅限严格 JSON 的 Worker](/docs/polyglot/avro-json-workers/) 说明了每个开关的作用和推出顺序。

## 配置变更何时生效 {#how-changes-take-effect}

原生 3.x 只在进程启动时读取环境；要应用变更，请重启或替换 Server 进程。本节其余内容描述 PHP 2.x。

已发布的 PHP Server 镜像在入口脚本中运行 `php artisan config:cache`。环境值在启动时解析并写入 Laravel 配置缓存。修改环境文件、编排器中的环境声明或挂载的配置文件，都不会使运行中的部署热加载配置。

使用新配置重启或替换所有受影响的进程，包括 HTTP API 副本、本地 Laravel 队列 Worker 和调度器。修改 SDK 客户端或 Worker 自身配置时，另行重启长期运行的 SDK Worker。API 重启成功并不会更新仍在运行的队列 Worker 或调度器。共享数据库与缓存的各角色应使用一致的预期配置。

滚动变更期间，每个节点执行自己已加载的限制。共享准入计数器无法让配置不同的节点自动采用相同限制，因此某个 API 副本接受的请求可能被另一个拒绝。需要一致切换限制时：

1. 暂停调用方提交新请求，并从入口移除受影响的 API 副本。让在途请求完成，按照各自的关闭时间预算正常停止队列与调度器角色。
2. 向所有受影响角色应用相同配置，然后重启或替换它们。让各容器入口脚本重建配置缓存。
3. 检查启动日志中的配置错误、确认就绪状态，并实际验证变更的限制，然后恢复入口流量和调用方提交。参阅[部署与就绪指南](/docs/deployment#readiness-contract)。

存储在数据库中的运维设置采用不同生命周期。以下修改成功后，后续操作即可使用新值，无需重启 Server：

| 设置 | 即时修改 | 范围与限制 |
| --- | --- | --- |
| 命名空间描述与保留 | [`PUT /api/namespaces/{namespace}`](/docs/polyglot/server-api-reference#namespace-and-storage)，或 [`dw namespace:update`](/docs/polyglot/cli-reference#namespace-and-search-attribute-commands) | 保留策略作用于后续清理。更改策略不能恢复已剪除的数据。参阅 [Server 保留设置](/docs/polyglot/server#retention)。 |
| 命名空间外部载荷存储策略 | [`PUT /api/namespaces/{namespace}/external-storage`](/docs/features/external-payload-storage#configuring-a-namespace) | 更改持久化的命名空间策略。提供方凭据、已配置的文件系统磁盘及其他进程配置仍需按照上述流程重启。保留对现有运行所引用对象的访问。 |
| 命名空间搜索属性定义 | [`POST` / `DELETE /api/search-attributes`](/docs/polyglot/server-api-reference#schedules-and-search-attributes) | 更新后续请求使用的注册信息，不改写工作流历史，也不替代环境配置的大小和数量限制。 |

除非文档明确说明某个控制平面操作会修改持久化状态，本页的 `DW_*` 默认值和上限都属于进程配置。Server 不会轮询配置文件的变化。

## 契约如何执行 {#how-the-contract-is-enforced}

Server 仓库在 `config/dw-contract.php` 中维护规范契约。原生 3.x 在启动时执行等效审计，详见[原生 Server 3.x](#native-server-3x)。在 PHP 2.x 上，容器启动时，`php artisan env:audit` 会对未知的 `DW_*` 变量或旧名称发出警告。如需让入口脚本直接失败而不是带警告启动，请设置 `DW_ENV_AUDIT_STRICT=1`。

```bash
DW_ENV_AUDIT_STRICT=1
DW_AUTH_DRIVER=token
DW_ADMIN_TOKEN="${DW_ADMIN_TOKEN}"
DW_OPERATOR_TOKEN="${DW_OPERATOR_TOKEN}"
DW_WORKER_TOKEN="${DW_WORKER_TOKEN}"
```

旧名称仅用于回退。新部署优先使用 `DW_*` 名称。即使 Server 仍接受旧值，也应将旧名称警告视为待完成的迁移工作。

## Server 标识与模式 {#server-identity-and-mode}

| 变量 | 默认值 | 用途 | 旧版别名 |
| --- | --- | --- | --- |
| `DW_MODE` | `service` | Server 模式：`service` 由外部 Worker 轮询；`embedded` 通过 Laravel 队列在本地分派。 | `WORKFLOW_SERVER_MODE` |
| `DW_SERVER_ID` | `gethostname()` | 用于租约归属和 Worker 注册的唯一 Server 实例标识。 | `WORKFLOW_SERVER_ID` |
| `DW_SERVER_TOPOLOGY_SHAPE` | `standalone_server` | 集群发现中通告的拓扑形态，例如 `embedded`、`standalone_server` 或 `split_control_execution`。 | `WORKFLOW_SERVER_TOPOLOGY_SHAPE` |
| `DW_SERVER_PROCESS_CLASS` | `server_http_node` | 节点在所选拓扑中通告的进程类别，例如 `server_http_node`、`worker_node` 或 `scheduler_node`。 | `WORKFLOW_SERVER_PROCESS_CLASS` |
| `DW_SERVER_KEY` | 容器启动时生成 | 可选的 Server 内部运行密钥；未设置时由 Docker 镜像自动生成。 | - |
| `DW_DEFAULT_NAMESPACE` | `default` | 请求省略命名空间请求头时使用的命名空间。 | `WORKFLOW_SERVER_DEFAULT_NAMESPACE` |
| `DW_TASK_DISPATCH_MODE` | 未设置 | 覆盖 `workflows.v2.task_dispatch_mode`；在 service 模式中，未指定其他值时默认为 `poll`。 | `WORKFLOW_V2_TASK_DISPATCH_MODE` |
| `DW_WORKFLOW_MEMO_MIGRATION_RECOVERY` | 未设置 | 用于未记录的 memo 重写的一次性 MySQL 恢复证明：`raw-json` 或 `envelope-prefix:<last-converted-id>`。 | `WORKFLOW_SERVER_WORKFLOW_MEMO_MIGRATION_RECOVERY` |
| `DW_EXTERNAL_EXECUTOR_CONFIG_PATH` | 未设置 | PHP 2.x：包含外部执行器处理程序映射的 `durable-workflow.external-executor.config` JSON 文件路径。设置该变量时，原生 3.x 拒绝启动；参见[原生 Server 3.x](#native-server-3x)。 | `WORKFLOW_SERVER_EXTERNAL_EXECUTOR_CONFIG_PATH` |
| `DW_EXTERNAL_EXECUTOR_CONFIG_OVERLAY` | 未设置 | PHP 2.x：在 Server 验证和发现之前应用的外部执行器配置文件中的覆盖层名称。设置该变量时，原生 3.x 拒绝启动；参见[原生 Server 3.x](#native-server-3x)。 | `WORKFLOW_SERVER_EXTERNAL_EXECUTOR_CONFIG_OVERLAY` |

## 身份验证 {#authentication}

| 变量 | 默认值 | 用途 | 旧版别名 |
| --- | --- | --- | --- |
| `DW_AUTH_PROVIDER` | 未设置 | PHP 2.x：可由 Laravel 解析、实现 `App\Contracts\AuthProvider` 的类。设置该变量时，原生 3.x 拒绝启动。 | `WORKFLOW_SERVER_AUTH_PROVIDER` |
| `DW_AUTH_DRIVER` | `token` | PHP 2.x 身份验证驱动：`none`、`token` 或 `signature`。原生 3.x 只接受 `token`。 | `WORKFLOW_SERVER_AUTH_DRIVER` |
| `DW_AUTH_TOKEN` | 未设置 | PHP 2.x：未配置角色令牌时使用的单个共享 Bearer 令牌。原生 3.x：必需，并对每个角色都接受。 | `WORKFLOW_SERVER_AUTH_TOKEN` |
| `DW_SIGNATURE_KEY` | 未设置 | PHP 2.x：未配置角色签名密钥时使用的共享 HMAC 签名密钥。原生 3.x 没有签名认证，会忽略此项。 | `WORKFLOW_SERVER_SIGNATURE_KEY` |
| `DW_WORKER_TOKEN` | 未设置 | 用于 Worker 注册、轮询、心跳和完成请求的 Bearer 令牌。 | `WORKFLOW_SERVER_WORKER_TOKEN` |
| `DW_OPERATOR_TOKEN` | 未设置 | 用于读取及运维控制平面操作的 Bearer 令牌。 | `WORKFLOW_SERVER_OPERATOR_TOKEN` |
| `DW_ADMIN_TOKEN` | 未设置 | 用于命名空间、保留设置及其他管理修改的 Bearer 令牌。 | `WORKFLOW_SERVER_ADMIN_TOKEN` |
| `DW_PRINCIPAL_TOKENS` | 未设置 | PHP 2.x：命名 Bearer 令牌主体的 JSON 映射。每个条目提供 `token`、`subject`、`roles`，以及可选的 `tenant`、`label` 和不含秘密的 `claims`。设置该变量时，原生 3.x 拒绝启动。 | `WORKFLOW_SERVER_PRINCIPAL_TOKENS` |
| `DW_WORKER_SIGNATURE_KEY` | 未设置 | 签名认证中用于 Worker 角色请求的 HMAC 密钥。 | `WORKFLOW_SERVER_WORKER_SIGNATURE_KEY` |
| `DW_OPERATOR_SIGNATURE_KEY` | 未设置 | 签名认证中用于运维角色请求的 HMAC 密钥。 | `WORKFLOW_SERVER_OPERATOR_SIGNATURE_KEY` |
| `DW_ADMIN_SIGNATURE_KEY` | 未设置 | 签名认证中用于管理员角色请求的 HMAC 密钥。 | `WORKFLOW_SERVER_ADMIN_SIGNATURE_KEY` |
| `DW_AUTH_BACKWARD_COMPATIBLE` | `true` | PHP 2.x：缺少角色凭据时，接受共享 `DW_AUTH_TOKEN` / `DW_SIGNATURE_KEY` 作为回退。原生 3.x 始终接受共享令牌，此项为 `false` 时拒绝启动。 | `WORKFLOW_SERVER_AUTH_BACKWARD_COMPATIBLE` |

生产环境应使用按角色划分的凭据。在 PHP 2.x 上，`DW_AUTH_DRIVER=none` 会让所有端点无需 Bearer 令牌或签名即可访问，因此仅适用于本地冒烟验证；原生发布镜像会拒绝该值。

审计记录需要稳定的操作者主体而不只是角色标签时，请使用 `DW_PRINCIPAL_TOKENS`。Server 根据匹配的令牌条目确定记录的主体，客户端不能通过请求载荷或请求头覆盖它。

## 命令归属 {#command-attribution}

这些设置允许受信任网关将调用方元数据保存在持久化命令历史中。除非 Server 位于会剥离不可信客户端请求头的网关之后，否则请保持 `DW_TRUST_FORWARDED_ATTRIBUTION_HEADERS=false`。

| 变量 | 默认值 | 用途 | 旧版别名 |
| --- | --- | --- | --- |
| `DW_TRUST_FORWARDED_ATTRIBUTION_HEADERS` | `false` | 将转发的调用方及认证请求头记录到工作流命令历史。 | `WORKFLOW_SERVER_TRUST_FORWARDED_ATTRIBUTION_HEADERS` |
| `DW_CALLER_TYPE_HEADER` | `X-Workflow-Caller-Type` | 携带转发调用方类型的请求头。 | `WORKFLOW_SERVER_CALLER_TYPE_HEADER` |
| `DW_CALLER_LABEL_HEADER` | `X-Workflow-Caller-Label` | 携带转发调用方标签的请求头。 | `WORKFLOW_SERVER_CALLER_LABEL_HEADER` |
| `DW_AUTH_STATUS_HEADER` | `X-Workflow-Auth-Status` | 携带转发认证状态的请求头。 | `WORKFLOW_SERVER_AUTH_STATUS_HEADER` |
| `DW_AUTH_METHOD_HEADER` | `X-Workflow-Auth-Method` | 携带转发认证方法的请求头。 | `WORKFLOW_SERVER_AUTH_METHOD_HEADER` |

## Worker 轮询与准入 {#worker-polling-and-admission}

这些值控制长轮询时序、唤醒协调、Server 端准入上限，以及有界的任务分派预算。

| 变量 | 默认值 | 用途 | 旧版别名 |
| --- | --- | --- | --- |
| `DW_WORKER_POLL_TIMEOUT` | `30` | 省略 `timeout_seconds` 时的默认等待。SDK 指定值会覆盖它，它不是 SDK 的最大等待。参见[完整超时预算](../deployment.md#worker-long-poll-timeout-budgets)。 | `WORKFLOW_SERVER_WORKER_POLL_TIMEOUT` |
| `DW_WORKER_POLL_INTERVAL_MS` | `1000` | 保持轮询期间内部扫描的间隔，单位为毫秒。 | `WORKFLOW_SERVER_WORKER_POLL_INTERVAL_MS` |
| `DW_WORKER_POLL_SIGNAL_CHECK_INTERVAL_MS` | `100` | 保持轮询期间检查唤醒信号的间隔，单位为毫秒。 | `WORKFLOW_SERVER_WORKER_POLL_SIGNAL_CHECK_INTERVAL_MS` |
| `DW_POLLING_CACHE_PATH` | `storage/framework/cache/server-polling/<APP_ENV>` | 使用文件轮询缓存时，存储 Worker 轮询协调状态的目录。 | `WORKFLOW_SERVER_POLLING_CACHE_PATH` |
| `DW_WAKE_SIGNAL_TTL_SECONDS` | `max(DW_WORKER_POLL_TIMEOUT + 5, 60)` | 用于提前结束等待中轮询的每队列唤醒信号 TTL。 | `WORKFLOW_SERVER_WAKE_SIGNAL_TTL_SECONDS` |
| `DW_WORKER_LONG_POLL_MAX_CONCURRENT` | 未设置；根据 `PHP_CLI_SERVER_WORKERS` 推导 | 此 Server 节点上工作流及活动长轮询等待的可选并发上限。查询任务轮询使用独立的等待预算。原生 3.x 将其作为整个节点的上限应用，且没有推导出的默认值；参见[原生 Server 3.x](#native-server-3x)。 | `WORKFLOW_SERVER_WORKER_LONG_POLL_MAX_CONCURRENT` |
| `DW_WORKER_LONG_POLL_RESERVED_HTTP_WORKERS` | `2` | 推导工作流及活动长轮询等待上限时，为健康检查和控制平面请求保留的 PHP CLI Server Worker 数量。原生 3.x 改为在请求池中保留数据库连接，默认不保留；参见[原生 Server 3.x](#native-server-3x)。 | `WORKFLOW_SERVER_WORKER_LONG_POLL_RESERVED_HTTP_WORKERS` |
| `DW_MAX_TASKS_PER_POLL` | `1` | 每次 Worker 轮询返回的最大任务数。 | `WORKFLOW_SERVER_MAX_TASKS_PER_POLL` |
| `DW_SQLITE_CLAIM_LOCK_TTL_SECONDS` | `10` | SQLite 快速入门后端保持基于缓存的 Worker 轮询领取门锁的秒数。 | `WORKFLOW_SERVER_SQLITE_CLAIM_LOCK_TTL_SECONDS` |
| `DW_SQLITE_CLAIM_LOCK_WAIT_SECONDS` | `5` | SQLite Worker 轮询领取在返回后端锁压力前等待缓存领取门的秒数。 | `WORKFLOW_SERVER_SQLITE_CLAIM_LOCK_WAIT_SECONDS` |
| `DW_WORKFLOW_TASK_MAX_ACTIVE_LEASES_PER_QUEUE` | 未设置 | 每个命名空间及任务队列的工作流任务有效租约上限。设为正数时，原生 3.x 拒绝启动；参见[原生 Server 3.x](#native-server-3x)。 | `WORKFLOW_SERVER_WORKFLOW_TASK_MAX_ACTIVE_LEASES_PER_QUEUE` |
| `DW_WORKFLOW_TASK_MAX_ACTIVE_LEASES_PER_NAMESPACE` | 未设置 | 一个命名空间内所有队列的工作流任务有效租约上限。设为正数时，原生 3.x 拒绝启动；参见[原生 Server 3.x](#native-server-3x)。 | `WORKFLOW_SERVER_WORKFLOW_TASK_MAX_ACTIVE_LEASES_PER_NAMESPACE` |
| `DW_WORKFLOW_TASK_MAX_DISPATCHES_PER_MINUTE` | 未设置 | 每个命名空间及任务队列每分钟分派的工作流任务上限。设为正数时，原生 3.x 拒绝启动；参见[原生 Server 3.x](#native-server-3x)。 | `WORKFLOW_SERVER_WORKFLOW_TASK_MAX_DISPATCHES_PER_MINUTE` |
| `DW_WORKFLOW_TASK_MAX_DISPATCHES_PER_MINUTE_PER_NAMESPACE` | 未设置 | 一个命名空间内所有队列每分钟分派的工作流任务上限。设为正数时，原生 3.x 拒绝启动；参见[原生 Server 3.x](#native-server-3x)。 | `WORKFLOW_SERVER_WORKFLOW_TASK_MAX_DISPATCHES_PER_MINUTE_PER_NAMESPACE` |
| `DW_ACTIVITY_TASK_MAX_ACTIVE_LEASES_PER_QUEUE` | 未设置 | 每个命名空间及任务队列的活动任务有效租约上限。设为正数时，原生 3.x 拒绝启动；参见[原生 Server 3.x](#native-server-3x)。 | `WORKFLOW_SERVER_ACTIVITY_TASK_MAX_ACTIVE_LEASES_PER_QUEUE` |
| `DW_ACTIVITY_TASK_MAX_ACTIVE_LEASES_PER_NAMESPACE` | 未设置 | 一个命名空间内所有队列的活动任务有效租约上限。设为正数时，原生 3.x 拒绝启动；参见[原生 Server 3.x](#native-server-3x)。 | `WORKFLOW_SERVER_ACTIVITY_TASK_MAX_ACTIVE_LEASES_PER_NAMESPACE` |
| `DW_ACTIVITY_TASK_MAX_DISPATCHES_PER_MINUTE` | 未设置 | 每个命名空间及任务队列每分钟分派的活动任务上限。设为正数时，原生 3.x 拒绝启动；参见[原生 Server 3.x](#native-server-3x)。 | `WORKFLOW_SERVER_ACTIVITY_TASK_MAX_DISPATCHES_PER_MINUTE` |
| `DW_ACTIVITY_TASK_MAX_DISPATCHES_PER_MINUTE_PER_NAMESPACE` | 未设置 | 一个命名空间内所有队列每分钟分派的活动任务上限。设为正数时，原生 3.x 拒绝启动；参见[原生 Server 3.x](#native-server-3x)。 | `WORKFLOW_SERVER_ACTIVITY_TASK_MAX_DISPATCHES_PER_MINUTE_PER_NAMESPACE` |
| `DW_TASK_QUEUE_ADMISSION_OVERRIDES` | `{}` | 有效租约、分派速率、命名空间上限和下游预算组的 JSON 覆盖，按 `namespace:task_queue`、`namespace:*`、`task_queue` 或 `*` 索引。除非未设置或为 `{}`，否则原生 3.x 拒绝启动；参见[原生 Server 3.x](#native-server-3x)。 | `WORKFLOW_SERVER_TASK_QUEUE_ADMISSION_OVERRIDES` |
| `DW_DUE_TIMER_RECOVERY_SCAN_LIMIT` | `5` | 每次 Worker 轮询恢复的到期 service 模式定时器任务最大数量。 | `WORKFLOW_SERVER_DUE_TIMER_RECOVERY_SCAN_LIMIT` |
| `DW_EXPIRED_WORKFLOW_TASK_RECOVERY_SCAN_LIMIT` | `5` | 每轮恢复的租约过期工作流任务最大数量。 | `WORKFLOW_SERVER_EXPIRED_WORKFLOW_TASK_RECOVERY_SCAN_LIMIT` |
| `DW_EXPIRED_WORKFLOW_TASK_RECOVERY_TTL_SECONDS` | `5` | 每个队列执行过期任务恢复的最短间隔，单位为秒。 | `WORKFLOW_SERVER_EXPIRED_WORKFLOW_TASK_RECOVERY_TTL_SECONDS` |

Sticky 执行没有独立的 Server 镜像环境变量。各 SDK 对 sticky 执行的支持情况参见[服务模式支持矩阵](/docs/polyglot/portable-worker-affinity/)。

准入覆盖示例：

```json
{
  "production:billing": {
    "workflow_tasks": {
      "max_active_leases": 50,
      "max_dispatches_per_minute": 600
    },
    "activity_tasks": {
      "max_active_leases": 200
    }
  },
  "production:*": {
    "workflow_tasks": {
      "max_active_leases_per_namespace": 500
    }
  }
}
```

## Worker 协议与查询传输 {#worker-protocol-and-query-transport}

| 变量 | 默认值 | 用途 | 旧版别名 |
| --- | --- | --- | --- |
| `DW_WORKER_PROTOCOL_VERSION` | `WorkerProtocolVersion::VERSION` | Worker 平面响应中通告的 Worker 协议版本。 | `WORKFLOW_SERVER_WORKER_PROTOCOL_VERSION` |
| `DW_HISTORY_PAGE_SIZE_DEFAULT` | `WorkerProtocolVersion::DEFAULT_HISTORY_PAGE_SIZE` | Worker 读取历史时的默认分页大小。 | `WORKFLOW_SERVER_HISTORY_PAGE_SIZE_DEFAULT` |
| `DW_HISTORY_PAGE_SIZE_MAX` | `WorkerProtocolVersion::MAX_HISTORY_PAGE_SIZE` | Worker 读取历史时允许的最大分页大小。 | `WORKFLOW_SERVER_HISTORY_PAGE_SIZE_MAX` |
| `DW_UPDATE_VALIDATION_TIMEOUT` | `10` | 控制平面等待接受前同步更新验证器结果的秒数。 | `WORKFLOW_SERVER_UPDATE_VALIDATION_TIMEOUT` |
| `DW_UPDATE_VALIDATION_LEASE_TIMEOUT` | `5` | 更新验证任务租约保持归属的秒数，之后替代的具备验证能力的 Worker 可重试。 | `WORKFLOW_SERVER_UPDATE_VALIDATION_LEASE_TIMEOUT` |
| `DW_QUERY_TASK_TIMEOUT` | `DW_WORKER_POLL_TIMEOUT` | 控制平面等待 Worker 查询任务响应的秒数。 | `WORKFLOW_SERVER_QUERY_TASK_TIMEOUT` |
| `DW_QUERY_TASK_LEASE_TIMEOUT` | `DW_WORKFLOW_TASK_TIMEOUT` | 分配给 Worker 的临时查询任务租约超时。 | `WORKFLOW_SERVER_QUERY_TASK_LEASE_TIMEOUT` |
| `DW_QUERY_TASK_TTL_SECONDS` | `180` | Server 清理前保留查询任务结果行的时间，单位为秒。 | `WORKFLOW_SERVER_QUERY_TASK_TTL_SECONDS` |
| `DW_QUERY_TASK_MAX_PENDING_PER_QUEUE` | `1024` | 每个命名空间及任务队列缓存中允许的待处理查询任务上限，超过后拒绝新查询。原生 3.x 拒绝 `1024` 以外的任何值，并改用自身固定的查询任务上限；参见[原生 Server 3.x](#native-server-3x)。 | `WORKFLOW_SERVER_QUERY_TASK_MAX_PENDING_PER_QUEUE` |
| `DW_QUERY_TASK_POLL_TIMEOUT` | `5` | 空闲查询任务 Worker 轮询在重新检查工作流任务压力和控制平面可用性之前等待的最大秒数。 | `WORKFLOW_SERVER_QUERY_TASK_POLL_TIMEOUT` |
| `DW_QUERY_TASK_POLL_MAX_CONCURRENT` | 未设置；根据 `PHP_CLI_SERVER_WORKERS` 推导 | 此 Server 节点上空闲查询任务长轮询等待的可选并发上限。进入空闲等待前，仍可立即领取待处理查询任务。原生 3.x 将其作为整个节点的上限应用，且没有推导出的默认值；参见[原生 Server 3.x](#native-server-3x)。 | `WORKFLOW_SERVER_QUERY_TASK_POLL_MAX_CONCURRENT` |
| `DW_WORKFLOW_TASK_TIMEOUT` | `60` | 工作流任务的默认租约超时，单位为秒。 | `WORKFLOW_TASK_TIMEOUT` |
| `DW_ACTIVITY_TASK_TIMEOUT` | `300` | 活动任务的默认租约超时，单位为秒。 | `ACTIVITY_TASK_TIMEOUT` |
| `DW_WORKER_STALE_AFTER_SECONDS` | `max(DW_WORKER_HEARTBEAT_INTERVAL_SECONDS * 3, 30)` | Worker 心跳后，其注册被视为过期所需的秒数。 | `WORKFLOW_SERVER_WORKER_STALE_AFTER_SECONDS` |
| `DW_WORKER_HEARTBEAT_INTERVAL_SECONDS` | `10` | Worker 注册及心跳确认中向 SDK 通告的心跳间隔，单位为秒。 | `WORKFLOW_SERVER_WORKER_HEARTBEAT_INTERVAL_SECONDS` |

## 限制、保留与指标 {#limits-retention-and-metrics}

这些设置限制请求边界和数据增长。如果应用经常接近这些值，应优先缩小载荷、使用外部载荷存储或 continue-as-new，而不是默认提高上限。

| 变量 | 默认值 | 用途 | 旧版别名 |
| --- | --- | --- | --- |
| `DW_METRICS_WORKFLOW_TASK_FAILURE_TYPE_LIMIT` | `20` | `dw_workflow_task_consecutive_failures` 报告的 `workflow_type` 序列上限，超出类型将汇总。 | `WORKFLOW_SERVER_METRICS_WORKFLOW_TASK_FAILURE_TYPE_LIMIT` |
| `DW_METRICS_PROMETHEUS_WORKFLOW_SERIES_LIMIT` | `100` | `/api/system/prometheus-metrics` 报告的工作流序列上限，超出序列将汇总。 | `WORKFLOW_SERVER_METRICS_PROMETHEUS_WORKFLOW_SERIES_LIMIT` |
| `DW_METRICS_PROMETHEUS_ACTIVITY_SERIES_LIMIT` | `100` | `/api/system/prometheus-metrics` 报告的活动序列上限，超出序列将汇总。 | `WORKFLOW_SERVER_METRICS_PROMETHEUS_ACTIVITY_SERIES_LIMIT` |
| `DW_METRICS_PROMETHEUS_TASK_QUEUE_SERIES_LIMIT` | `100` | `/api/system/prometheus-metrics` 报告的任务队列运行时序列上限，超出序列将汇总。 | `WORKFLOW_SERVER_METRICS_PROMETHEUS_TASK_QUEUE_SERIES_LIMIT` |
| `DW_MAX_HISTORY_EVENTS` | `50000` | 无任何效果。任何 Server 版本都不会读取它，每次运行的历史也没有上限。请使用 continue-as-new 限制较长的历史。 | `WORKFLOW_MAX_HISTORY_EVENTS` |
| `DW_HISTORY_RETENTION_DAYS` | `30` | 命名空间未覆盖时，已关闭运行历史的默认保留天数。 | `WORKFLOW_HISTORY_RETENTION_DAYS` |
| `DW_MAX_PAYLOAD_BYTES` | `2097152` | 单个载荷序列化后的最大字节数。 | `WORKFLOW_MAX_PAYLOAD_BYTES` |
| `DW_EXTERNAL_PAYLOAD_MAX_BYTES` | `67108864` | 经身份验证的外部载荷上传与获取传输所接受的最大编码字节数（64 MiB）。 | `WORKFLOW_SERVER_EXTERNAL_PAYLOAD_MAX_BYTES` |
| `DW_EXTERNAL_PAYLOAD_REQUEST_TIMEOUT` | `30` | Server 向客户端通告的上传与获取请求超时预算，单位为秒。 | `WORKFLOW_SERVER_EXTERNAL_PAYLOAD_REQUEST_TIMEOUT` |
| `DW_EXTERNAL_PAYLOAD_UPLOAD_EXPIRY` | `3600` | 已上传的外部载荷在不透明引用过期前可保持未认领状态的秒数。 | `WORKFLOW_SERVER_EXTERNAL_PAYLOAD_UPLOAD_EXPIRY` |
| `DW_MAX_MEMO_BYTES` | `262144` | 工作流 memo 序列化后的最大字节数。 | `WORKFLOW_MAX_MEMO_BYTES` |
| `DW_MAX_SEARCH_ATTRIBUTES` | `100` | 单个工作流的搜索属性最大数量。 | `WORKFLOW_MAX_SEARCH_ATTRIBUTES` |
| `DW_MAX_SEARCH_ATTRIBUTE_KEY_LENGTH` | `128` | 单个搜索属性键的最大字节长度。 | `WORKFLOW_MAX_SEARCH_ATTRIBUTE_KEY_LENGTH` |
| `DW_MAX_SEARCH_ATTRIBUTE_VALUE_BYTES` | `2048` | 单个搜索属性字符串值的最大字节数。 | `WORKFLOW_MAX_SEARCH_ATTRIBUTE_VALUE_BYTES` |
| `DW_MAX_OPERATION_NAME_LENGTH` | `256` | 信号、更新或查询名称的最大字节长度。 | `WORKFLOW_MAX_OPERATION_NAME_LENGTH` |
| `DW_MAX_PENDING_ACTIVITIES` | `2000` | 拒绝命令批次之前，每次运行允许的待处理活动上限。 | `WORKFLOW_MAX_PENDING_ACTIVITIES` |
| `DW_MAX_PENDING_CHILDREN` | `2000` | 拒绝命令批次之前，每次运行允许的待处理子工作流上限。 | `WORKFLOW_MAX_PENDING_CHILDREN` |
| `DW_MAX_NEXUS_OPERATIONS_PER_CALLER` | `200` | 操作历史接口向每个调用方返回的 Nexus 操作上限，之后客户端需分页。 | `WORKFLOW_MAX_NEXUS_OPERATIONS_PER_CALLER` |
| `DW_COMPRESSION_ENABLED` | `true` | 对超过最小大小阈值的 JSON 响应启用压缩。 | `WORKFLOW_SERVER_COMPRESSION_ENABLED` |

## Server 请求边界限制 {#server-request-boundary-limits}

使用独立 Server 时，在工作流任务、信号、更新或查询到达控制平面之前，HTTP 请求边界会应用另一组上限。超限请求会快速返回 `422 validation_failed`（整个请求体检查则返回 `413 payload_too_large`），使客户端获知拒绝原因，而 Server 不会向数据库写入任何行。

| 限制 | 默认值 | 配置键 | 约束对象 |
|---|---|---|---|
| 请求体大小 | 2 MiB | `server.limits.max_payload_bytes` | HTTP 请求体的总字节数；原生 Server 3.6.0 及以上的工作流任务完成请求除外（见下一行） |
| 工作流任务完成大小 | 32 MiB（请求体大小的 16 倍） | 由 `server.limits.max_payload_bytes` 推导 | 原生 Server 3.6.0 及以上：带命令完成工作流任务的请求。每个命令的参数仍须符合单个载荷上限 |
| memo 大小 | 256 KiB | `server.limits.max_memo_bytes` | `POST /workflows` 和 `POST /schedules` 中序列化的 memo |
| 搜索属性数量 | 100 | `server.limits.max_search_attributes` | 每个命名空间注册的自定义搜索属性数 |
| 搜索属性键长度 | 128 字节 | `server.limits.max_search_attribute_key_length` | 启动时单个搜索属性键的长度 |
| 搜索属性值大小 | 2 KiB | `server.limits.max_search_attribute_value_bytes` | 启动时的每个字符串值（以及数组值的每个元素） |
| 信号／更新／查询名称 | 256 字节 | `server.limits.max_operation_name_length` | 信号／更新／查询名称的 URL 路径段 |
| `workflow_id` 长度 | 128 字符 | 控制器验证器 | `POST /workflows` 中的工作流 ID |
| `workflow_type` / `task_queue` / `business_key` | 255 字符 | 控制器验证器 | `POST /workflows` 中的字符串字段 |
| `request_id` | 255 字符 | 控制器验证器 | 信号／更新／取消／终止操作的去重令牌 |
| `reason` | 1,000 字符 | 控制器验证器 | 取消／终止／归档操作的原因文本 |

PHP Server 2.x 的可配置限制请使用已记录的 `DW_*` 设置。控制器校验上限是固定的。Native Server 3.x 支持的设置见其[实现说明](#native-server-3x)。在 native 3.8.0 中，`DW_MAX_PAYLOAD_BYTES=0` 会将普通请求和工作流任务完成请求的上限设为零字节，拒绝非空请求体。操作名上限固定为 256 字节。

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

原生 Server 3.9.1 包含[已发布的修复](https://github.com/durable-workflow/server/releases/tag/3.9.1#other-changes)：在写入前返回针对具体字段的 `422 validation_failed` 拒绝，例如 `commands.0.activity_type`。原生 3.8.0 不会一致地校验这些字符上限；SQLite 可能静默保存过长的名称，其他后端则可能返回数据库错误。升级前请检查名称超过 191 个字符的已有 activity 类型和信号等待：使用这些名称的新命令现在会被拒绝。其余标识符的检查仍由 [Server #607](https://github.com/durable-workflow/server/issues/607) 跟踪。上述 HTTP 操作名的 256 字节上限是独立限制。

### 工作流任务完成大小 {#workflow-task-completion-size}

在原生 Server 3.6.0 及以上，带命令完成工作流任务的请求（`POST /api/worker/workflow-tasks/{id}/complete` 和 `POST /api/worker/activity-tasks/{id}/continuation/complete`）最多可达 `max_payload_bytes` 的 16 倍：默认 2 MiB 时为 32 MiB。该上限跟随 `DW_MAX_PAYLOAD_BYTES`，没有单独的设置。完成请求中每个命令的参数仍须符合单个载荷上限。PHP Server 2.x 和更早的原生版本与其他请求一样，将完成请求限制为一个载荷上限。

原生 3.9.1 在 cluster info 中通过 `limits.max_workflow_task_completion_bytes` 公布实际预算。它对两个完成路由都计量整个编码后 JSON 请求体，包括 envelope、元数据和命令。应使用该值，而不是按 Server 版本推断倍数或累加解码后的参数大小。单个值和普通路由的上限不变。此字段不会授予额外的外部 payload 上传权限或引用放置权限。

Rust SDK 4.16 完成规划器遵守公布的正整数上限，即使它低于普通上限。字段缺失时保留保守的回退行为；显式格式错误、null、零、负数或非整数值会在上传前拒绝完成规划。普通路由忽略此未使用的完成字段。

更大的完成请求会在记录任何内容之前以 `413 payload_too_large` 和 `limit_kind: workflow_task_completion_bytes` 被拒绝。重放该任务会生成相同的命令，因此重新发送完成请求会得到同样的拒绝。PHP SDK 3.17.0 及以上在收到这种类型化拒绝后不会重新发送完成请求：Worker 用一条 `fail_workflow` 命令让运行失败一次，其消息以 `Structural limit exceeded: workflow_task_completion_bytes:` 开头并给出两个大小，Server 以 `failure_category = structural_limit` 记录该失败。

Python SDK 2.17 和 Rust SDK 4.15 包含类型化拒绝处理。Server 3.8.0 的已发布 Python 验证在收到 HTTP 413 前遇到 `httpx.ReadError`，使 workflow 保持待定。原生 3.9.1 通过有界丢弃请求余下数据修复此响应路径：最多 64 MiB、最多两秒，然后返回原始拒绝并关闭连接。超出任一边界的上传仍可能遇到传输错误。

已发布的 Python SDK 2.17.1 与经过验证的原生 Server 3.9.1（linux/amd64、SQLite）现已通过[实际安装 Worker 的验证](https://github.com/durable-workflow/.github/issues/228#issuecomment-6853834512)：预算内 300 × 10 KB fan-out；过大的完成请求只产生一次类型化 413 和一次结构性失败，部分 activity 为零；随后同一 Worker 成功执行后续任务。此结果只验证这个确切的 Python/Server 组合。

[已发布 PHP SDK 3.18.1 / 原生 Server 3.9.1 的验证](https://github.com/durable-workflow/.github/issues/228#issuecomment-6855610551)（PHP 8.3.36、linux/amd64、SQLite）也通过了无外部存储的 300 × 10 KB、60 × 450 KB 完成请求仅产生一次类型化 413 和一次结构性失败且部分 activity 为零、随后同一 Worker 完成新工作的验证。此结果只验证这个确切的 PHP/Server 组合；Rust 4.16 的验证如下。共享 #228 的跨产品关闭和共享 #216 的请求键验收仍需分别处理。

要让完成请求保持在上限之内：

- 将大型扇出拆分为分布在多个工作流任务中的较小批次。
- 将工作移到子工作流中，或使用 continue-as-new。
- 外部 payload 存储仅用于受支持的 payload 位置。activity continuation 命令参数仍须 inline；activity/result 上传许可不授权在这些命令参数中放置引用。

#### Rust 命令规划 {#rust-completion-planning}

Rust SDK 4.16 使用 producer 公布的显式正整数完成预算。[已发布 4.16/native 3.9.1 的验证](https://github.com/durable-workflow/sdk-rust/pull/258#issuecomment-6854288671)（linux/amd64、SQLite）通过了无外部存储的 300 × 10 KB inline fan-out、过大的 60 × 450 KB 批次产生结构性失败且部分 activity 为零、随后同一 Worker 的后续任务成功。缺少显式字段时，旧 producer 继续使用保守的普通上限。更大的预算不授予新上传权限或引用位置权限；activity continuation 命令参数仍须 inline。这些验证不代表共享 #216 的请求键重试或原生超时清理已通过。

## Docker 初始化与来源信息 {#docker-bootstrap-and-provenance}

| 变量 | 默认值 | 用途 | 旧版别名 |
| --- | --- | --- | --- |
| `DW_EXPOSE_PACKAGE_PROVENANCE` | `false` | 在管理员的 `/api/cluster/info` 请求中包含 `package_provenance`。 | `WORKFLOW_SERVER_EXPOSE_PACKAGE_PROVENANCE` |
| `DW_PACKAGE_PROVENANCE_PATH` | `<base_path>/.package-provenance` | Docker 构建来源信息文件的绝对路径。 | `WORKFLOW_SERVER_PACKAGE_PROVENANCE_PATH` |
| `DW_SERVICE_BOUNDARY_CROSS_NAMESPACE_DEFAULT` | `allow` | 跨命名空间调用未匹配更具体规则时，服务调用边界采用的默认操作。 | `WORKFLOW_SERVER_SERVICE_BOUNDARY_CROSS_NAMESPACE_DEFAULT` |
| `DW_SERVICE_BOUNDARY_RATE_LIMIT_PER_MINUTE` | 未设置 | 服务调用边界的可选每分钟速率限制。 | `WORKFLOW_SERVER_SERVICE_BOUNDARY_RATE_LIMIT_PER_MINUTE` |
| `DW_SERVICE_BOUNDARY_MAX_IN_FLIGHT` | 未设置 | 服务调用边界的可选并发限制。 | `WORKFLOW_SERVER_SERVICE_BOUNDARY_MAX_IN_FLIGHT` |

## Docker 初始化 {#docker-bootstrap}

| 变量 | 默认值 | 用途 | 旧版别名 |
| --- | --- | --- | --- |
| `DW_ENV_AUDIT_STRICT` | `0` | 当 `env:audit` 发现未知或旧版 `DW_*` 变量时使容器启动失败。 | - |
| `DW_BOOTSTRAP_RETRIES` | `30` | 入口脚本放弃迁移和默认命名空间初始化前的尝试次数。 | `WORKFLOW_SERVER_BOOTSTRAP_RETRIES` |
| `DW_BOOTSTRAP_DELAY_SECONDS` | `2` | 初始化尝试之间的间隔秒数。 | `WORKFLOW_SERVER_BOOTSTRAP_DELAY_SECONDS` |

## Workflow 包设置 {#workflow-package-controls}

Server 镜像内置 `durable-workflow/workflow`，因此也提供包级 `DW_V2_*` 设置。这些设置应与执行同一工作流的 Worker 部署一致。

| 变量 | 默认值 | 用途 | 旧版别名 |
| --- | --- | --- | --- |
| `DW_V2_NAMESPACE` | 未设置 | 将工作流实例限定到一个命名空间。 | `WORKFLOW_V2_NAMESPACE` |
| `DW_V2_TENANCY_ORGANIZATION` | 未设置 | 在就绪、发现和运维接口中公开的包租户层级的可选组织部分。 | `WORKFLOW_V2_TENANCY_ORGANIZATION` |
| `DW_V2_TENANCY_PROJECT` | 未设置 | 在就绪、发现和运维接口中公开的包租户层级的可选项目部分。 | `WORKFLOW_V2_TENANCY_PROJECT` |
| `DW_V2_TENANCY_ENVIRONMENT` | 未设置 | 在就绪、发现和运维接口中公开的包租户层级的可选环境部分。 | `WORKFLOW_V2_TENANCY_ENVIRONMENT` |
| `DW_V2_CURRENT_COMPATIBILITY` | 未设置 | 此 Worker 通告的兼容性标记。 | `WORKFLOW_V2_CURRENT_COMPATIBILITY` |
| `DW_V2_SUPPORTED_COMPATIBILITIES` | 未设置 | 此 Worker 接受的逗号分隔兼容性标记，或 `*`。 | `WORKFLOW_V2_SUPPORTED_COMPATIBILITIES` |
| `DW_V2_COMPATIBILITY_NAMESPACE` | 未设置 | 独立 Worker 集群共享工作流数据库时使用的兼容性命名空间。 | `WORKFLOW_V2_COMPATIBILITY_NAMESPACE` |
| `DW_V2_COMPATIBILITY_HEARTBEAT_TTL` | `30` | Worker 兼容性心跳的有效秒数。 | `WORKFLOW_V2_COMPATIBILITY_HEARTBEAT_TTL` |
| `DW_V2_PIN_TO_RECORDED_FINGERPRINT` | `true` | 优先选择已记录的工作流定义；各运行时的回退边界见下文。 | `WORKFLOW_V2_PIN_TO_RECORDED_FINGERPRINT` |
| `DW_V2_CONTINUE_AS_NEW_EVENT_THRESHOLD` | `10000` | 包建议工作流作者执行 continue-as-new 的历史事件数量阈值。 | `WORKFLOW_V2_CONTINUE_AS_NEW_EVENT_THRESHOLD` |
| `DW_V2_CONTINUE_AS_NEW_SIZE_BYTES_THRESHOLD` | `5242880` | 包建议执行 continue-as-new 的序列化历史字节大小阈值。 | `WORKFLOW_V2_CONTINUE_AS_NEW_SIZE_BYTES_THRESHOLD` |
| `DW_V2_HISTORY_EXPORT_SIGNING_KEY` | 未设置 | 用于认证历史导出归档的可选 HMAC 密钥。 | `WORKFLOW_V2_HISTORY_EXPORT_SIGNING_KEY` |
| `DW_V2_HISTORY_EXPORT_SIGNING_KEY_ID` | 未设置 | 与签名历史导出一同记录的密钥标识。 | `WORKFLOW_V2_HISTORY_EXPORT_SIGNING_KEY_ID` |
| `DW_V2_UPDATE_WAIT_COMPLETION_TIMEOUT_SECONDS` | `10` | Server 等待更新到达终态的秒数。 | `WORKFLOW_V2_UPDATE_WAIT_COMPLETION_TIMEOUT_SECONDS` |
| `DW_V2_UPDATE_WAIT_POLL_INTERVAL_MS` | `50` | 轮询更新阶段的间隔，单位为毫秒。 | `WORKFLOW_V2_UPDATE_WAIT_POLL_INTERVAL_MS` |
| `DW_V2_GUARDRAILS_BOOT` | `warn` | 启动时的结构保护模式：`warn`、`fail` 或 `silent`。 | `WORKFLOW_V2_GUARDRAILS_BOOT` |
| `DW_V2_LIMIT_PENDING_ACTIVITIES` | `2000` | 包级待处理活动数量上限。 | `WORKFLOW_V2_LIMIT_PENDING_ACTIVITIES` |
| `DW_V2_LIMIT_PENDING_CHILDREN` | `1000` | 包级待处理子工作流数量上限。 | `WORKFLOW_V2_LIMIT_PENDING_CHILDREN` |
| `DW_V2_LIMIT_PENDING_TIMERS` | `2000` | 包级待处理定时器数量上限。 | `WORKFLOW_V2_LIMIT_PENDING_TIMERS` |
| `DW_V2_LIMIT_PENDING_SIGNALS` | `5000` | 包级待处理信号数量上限。 | `WORKFLOW_V2_LIMIT_PENDING_SIGNALS` |
| `DW_V2_LIMIT_PENDING_UPDATES` | `500` | 包级待处理更新数量上限。 | `WORKFLOW_V2_LIMIT_PENDING_UPDATES` |
| `DW_V2_LIMIT_COMMAND_BATCH_SIZE` | `1000` | 一次工作流任务完成所接受的最大命令数。 | `WORKFLOW_V2_LIMIT_COMMAND_BATCH_SIZE` |
| `DW_V2_LIMIT_PAYLOAD_SIZE_BYTES` | `2097152` | 包级单个载荷字节上限。 | `WORKFLOW_V2_LIMIT_PAYLOAD_SIZE_BYTES` |
| `DW_V2_LIMIT_MEMO_SIZE_BYTES` | `262144` | 包级工作流 memo 字节上限。 | `WORKFLOW_V2_LIMIT_MEMO_SIZE_BYTES` |
| `DW_V2_LIMIT_SEARCH_ATTRIBUTE_SIZE_BYTES` | `40960` | 包级搜索属性字节上限。 | `WORKFLOW_V2_LIMIT_SEARCH_ATTRIBUTE_SIZE_BYTES` |
| `DW_V2_LIMIT_HISTORY_TRANSACTION_SIZE` | `5000` | 包级历史事务事件数量上限。 | `WORKFLOW_V2_LIMIT_HISTORY_TRANSACTION_SIZE` |
| `DW_V2_LIMIT_WARNING_THRESHOLD_PERCENT` | `80` | 包发出警告时的结构限制使用百分比。 | `WORKFLOW_V2_LIMIT_WARNING_THRESHOLD_PERCENT` |
| `DW_V2_TASK_DISPATCH_MODE` | `queue` | 包级任务分派模式；Server 模式中通常由 `DW_TASK_DISPATCH_MODE` 覆盖。 | - |
| `DW_V2_MATCHING_ROLE_QUEUE_WAKE` | `true` | 队列 Worker 是否在每次 Looping 事件执行 Worker 内部匹配角色唤醒。若由专用 `php artisan workflow:v2:repair-pass --loop` 守护进程负责扫描，设为 `false` 可让纯执行节点退出广泛轮询唤醒。 | `WORKFLOW_V2_MATCHING_ROLE_QUEUE_WAKE` |
| `DW_V2_TASK_REPAIR_REDISPATCH_AFTER_SECONDS` | `3` | 修复重新分派孤立工作流任务前的秒数。 | `WORKFLOW_V2_TASK_REPAIR_REDISPATCH_AFTER_SECONDS` |
| `DW_V2_TASK_REPAIR_LOOP_THROTTLE_SECONDS` | `5` | 每个队列执行任务修复的最短间隔，单位为秒。 | `WORKFLOW_V2_TASK_REPAIR_LOOP_THROTTLE_SECONDS` |
| `DW_V2_TASK_REPAIR_SCAN_LIMIT` | `25` | 每轮任务修复检查的最大任务数。 | `WORKFLOW_V2_TASK_REPAIR_SCAN_LIMIT` |
| `DW_V2_TASK_REPAIR_FAILURE_BACKOFF_MAX_SECONDS` | `60` | 任务修复失败退避的最大秒数。 | `WORKFLOW_V2_TASK_REPAIR_FAILURE_BACKOFF_MAX_SECONDS` |
| `DW_V2_MULTI_NODE` | `false` | 声明多节点部署，以验证缓存后端是否支持跨节点协调。 | `WORKFLOW_V2_MULTI_NODE` |
| `DW_V2_VALIDATE_CACHE_BACKEND` | `true` | 启动时验证长轮询缓存后端。 | `WORKFLOW_V2_VALIDATE_CACHE_BACKEND` |
| `DW_V2_CACHE_VALIDATION_MODE` | `warn` | 缓存后端验证失败模式：`fail`、`warn` 或 `silent`。 | `WORKFLOW_V2_CACHE_VALIDATION_MODE` |
| `DW_V2_FLEET_VALIDATION_MODE` | `warn` | Worker 集群兼容性验证模式：`warn` 记录日志；`fail` 在没有兼容 Worker 时阻止分派并安全拒绝。 | `WORKFLOW_V2_FLEET_VALIDATION_MODE` |
| `DW_SERIALIZER` | `avro` | 载荷编解码器诊断输入；正式 v2 将新运行的载荷解析为 Avro。 | `WORKFLOW_SERIALIZER` |

**已发布的指纹优先选择。** Server 2.9.9 使指纹优先选择对服务模式 Worker 生效。启用固定时，只有不存在符合条件的已记录定义 Worker，且替换 Worker 声明 `workflow_entry_arguments_validation`，才能回退到更改后的定义。禁用固定后，源码优先选择会取消，但构建固定、命名空间/队列/类型隔离、注册标识和严格重放仍然保留。配套的入口保护已在 PHP SDK 2.5.4、Python SDK 2.6.2 和 Rust SDK 3.5.6 中引入。这些是相应功能的最低支持版本；请安装包含安全修复的当前稳定版本。不要仅因为旧运行时的配置含有同一键，就假定它具有此行为。请参阅[定义路由](./worker-compatibility-routing.md#definition-fingerprint-evolution)。

在 CI 与部署清单中使用 `DW_V2_GUARDRAILS_BOOT`。保留旧名称 `WORKFLOW_V2_GUARDRAILS_BOOT` 只是为了让 `env:audit` 提醒 alpha 时期的用户改名；Workflow 包不再将旧名称作为运行时回退值读取。

配置 `DW_V2_MATCHING_ROLE_QUEUE_WAKE` 或专用 `workflow:v2:repair-pass --loop` 守护进程时，请参阅[任务匹配与分派](/docs/polyglot/task-matching-dispatch)。这些设置改变就绪任务的发现位置，而不改变 Worker 协议本身的契约。

## 已发布 PHP Server 的其他配置 {#additional-published-php-controls}

本参考覆盖已发布 **PHP Server 2.11.0** 的配置契约，包括下列设置。请检查实际运行的镜像；独立选择的安装版本可能更旧。`unset` 表示未提供环境变量值，其效果取决于具体设置。默认值和旧别名来自[已发布契约](https://github.com/durable-workflow/server/blob/36d16273604755f3dd0743cab331cc7c62e51d8e/config/dw-contract.php)。文档构建会按此版本化契约快照检查全部语言。本参考不改变选定的安装版本组合。

### 命名空间 HTTP 准入 {#namespace-request-controls}

| 变量 | 默认值 | 用途 | 旧别名 |
| --- | --- | --- | --- |
| `DW_NAMESPACE_MAX_REQUESTS_PER_MINUTE` | `unset` | 每个命名空间每分钟控制面请求数的可选上限；未设置即无限制。设为非空值时，原生 3.x 拒绝启动；参见[原生 Server 3.x](#native-server-3x)。 | `WORKFLOW_SERVER_NAMESPACE_MAX_REQUESTS_PER_MINUTE` |
| `DW_NAMESPACE_MAX_CONCURRENT_REQUESTS` | `unset` | 每个命名空间并发控制面请求数的可选上限；未设置即无限制。设为非空值时，原生 3.x 拒绝启动；参见[原生 Server 3.x](#native-server-3x)。 | `WORKFLOW_SERVER_NAMESPACE_MAX_CONCURRENT_REQUESTS` |
| `DW_NAMESPACE_HARD_MAX_REQUESTS_PER_MINUTE` | `unset` | 不可绕过的每分钟请求硬上限，也约束命名空间覆盖值。设为非空值时，原生 3.x 拒绝启动；参见[原生 Server 3.x](#native-server-3x)。 | `WORKFLOW_SERVER_NAMESPACE_HARD_MAX_REQUESTS_PER_MINUTE` |
| `DW_NAMESPACE_HARD_MAX_CONCURRENT_REQUESTS` | `unset` | 不可绕过的并发请求硬上限，也约束命名空间覆盖值。设为非空值时，原生 3.x 拒绝启动；参见[原生 Server 3.x](#native-server-3x)。 | `WORKFLOW_SERVER_NAMESPACE_HARD_MAX_CONCURRENT_REQUESTS` |
| `DW_NAMESPACE_ADMISSION_OVERRIDES` | `{}` | 以命名空间为键的 JSON 对象，覆盖请求速率和并发数。除非未设置或为 `{}`，否则原生 3.x 拒绝启动；参见[原生 Server 3.x](#native-server-3x)。 | `WORKFLOW_SERVER_NAMESPACE_ADMISSION_OVERRIDES` |

[命名空间请求准入](./task-queue-admission.md#namespace-request-admission).

### 命名空间持久状态配额 {#namespace-durable-controls}

| 变量 | 默认值 | 用途 | 旧别名 |
| --- | --- | --- | --- |
| `DW_NAMESPACE_DURABLE_LIMITS` | `{}` | 命名空间持久行数默认配额 JSON。总量与 pending/open 限额相互独立；待处理任务只计算队列 ready 行，活动租约另有限额。空对象不限制。除非未设置或为 `{}`，否则原生 3.x 拒绝启动；参见[原生 Server 3.x](#native-server-3x)。 | `WORKFLOW_SERVER_NAMESPACE_DURABLE_LIMITS` |
| `DW_NAMESPACE_DURABLE_HARD_LIMITS` | `{}` | 不可绕过的持久行数硬上限 JSON，也约束命名空间覆盖值；空对象不增加运维硬上限。除非未设置或为 `{}`，否则原生 3.x 拒绝启动；参见[原生 Server 3.x](#native-server-3x)。 | `WORKFLOW_SERVER_NAMESPACE_DURABLE_HARD_LIMITS` |
| `DW_NAMESPACE_DURABLE_OVERRIDES` | `{}` | 按命名空间覆盖持久行数配额的 JSON；硬上限始终有效。除非未设置或为 `{}`，否则原生 3.x 拒绝启动；参见[原生 Server 3.x](#native-server-3x)。 | `WORKFLOW_SERVER_NAMESPACE_DURABLE_OVERRIDES` |

[命名空间持久状态配额](./task-queue-admission.md#namespace-durable-state).

### 外部 payload 配额与 S3 设置 {#external-payload-quotas-and-s3}

| 变量 | 默认值 | 用途 | 旧别名 |
| --- | --- | --- | --- |
| `DW_EXTERNAL_PAYLOAD_COMPLETION_MAX_BYTES` | `unset` | 一次持租约完成操作的不可变 upload slots 中不同字节的总量；未设置时使用 `DW_EXTERNAL_PAYLOAD_MAX_BYTES`。 | `WORKFLOW_SERVER_EXTERNAL_PAYLOAD_COMPLETION_MAX_BYTES` |
| `DW_EXTERNAL_PAYLOAD_MAX_BYTES_PER_NAMESPACE` | `unset` | 每个命名空间外部 payload 累计字节数上限；就绪和进行中对象都计入，未设置即无限制。 | `WORKFLOW_SERVER_EXTERNAL_PAYLOAD_MAX_BYTES_PER_NAMESPACE` |
| `DW_EXTERNAL_PAYLOAD_MAX_OBJECTS_PER_NAMESPACE` | `unset` | 每个命名空间外部 payload 对象数上限；就绪和进行中对象都计入，未设置即无限制。 | `WORKFLOW_SERVER_EXTERNAL_PAYLOAD_MAX_OBJECTS_PER_NAMESPACE` |
| `DW_EXTERNAL_PAYLOAD_HARD_MAX_BYTES_PER_NAMESPACE` | `unset` | 不可绕过的命名空间外部 payload 累计字节硬上限，也约束覆盖值。 | `WORKFLOW_SERVER_EXTERNAL_PAYLOAD_HARD_MAX_BYTES_PER_NAMESPACE` |
| `DW_EXTERNAL_PAYLOAD_HARD_MAX_OBJECTS_PER_NAMESPACE` | `unset` | 不可绕过的命名空间外部 payload 对象数硬上限，也约束覆盖值。 | `WORKFLOW_SERVER_EXTERNAL_PAYLOAD_HARD_MAX_OBJECTS_PER_NAMESPACE` |
| `DW_EXTERNAL_PAYLOAD_NAMESPACE_OVERRIDES` | `{}` | 以命名空间为键的 JSON 对象，覆盖 `max_bytes` 和 `max_objects` 配额。 | `WORKFLOW_SERVER_EXTERNAL_PAYLOAD_NAMESPACE_OVERRIDES` |
| `DW_EXTERNAL_PAYLOAD_S3_ACCESS_KEY_ID` | `unset` | PHP 2.x：其 S3 兼容外部 payload 磁盘的可选 access-key ID。原生 3.x 忽略此项，它只使用 `local` 驱动存储外部 payload。 | `WORKFLOW_SERVER_EXTERNAL_PAYLOAD_S3_ACCESS_KEY_ID` |
| `DW_EXTERNAL_PAYLOAD_S3_SECRET_ACCESS_KEY` | `unset` | PHP 2.x：其 S3 兼容外部 payload 磁盘的可选 secret access key。原生 3.x 忽略此项，它只使用 `local` 驱动存储外部 payload。 | `WORKFLOW_SERVER_EXTERNAL_PAYLOAD_S3_SECRET_ACCESS_KEY` |
| `DW_EXTERNAL_PAYLOAD_S3_SESSION_TOKEN` | `unset` | PHP 2.x：其 S3 兼容外部 payload 磁盘的可选 session token。原生 3.x 忽略此项，它只使用 `local` 驱动存储外部 payload。 | `WORKFLOW_SERVER_EXTERNAL_PAYLOAD_S3_SESSION_TOKEN` |
| `DW_EXTERNAL_PAYLOAD_S3_REGION` | `us-east-1` | PHP 2.x：其 S3 兼容外部 payload 磁盘的区域。原生 3.x 忽略此项，它只使用 `local` 驱动存储外部 payload。 | `WORKFLOW_SERVER_EXTERNAL_PAYLOAD_S3_REGION` |
| `DW_EXTERNAL_PAYLOAD_S3_BUCKET` | `unset` | PHP 2.x：其 S3 兼容外部 payload 磁盘的 bucket。原生 3.x 只使用 `local` 驱动存储外部 payload，除非此项未设置或为空，否则拒绝启动。 | `WORKFLOW_SERVER_EXTERNAL_PAYLOAD_S3_BUCKET` |
| `DW_EXTERNAL_PAYLOAD_S3_ENDPOINT` | `unset` | PHP 2.x：其 S3 兼容外部 payload 服务的可选 HTTPS endpoint。原生 3.x 忽略此项，它只使用 `local` 驱动存储外部 payload。 | `WORKFLOW_SERVER_EXTERNAL_PAYLOAD_S3_ENDPOINT` |
| `DW_EXTERNAL_PAYLOAD_S3_USE_PATH_STYLE_ENDPOINT` | `false` | PHP 2.x：在其 S3 兼容外部 payload 服务上使用 path-style bucket 寻址。原生 3.x 忽略此项，它只使用 `local` 驱动存储外部 payload。 | `WORKFLOW_SERVER_EXTERNAL_PAYLOAD_S3_USE_PATH_STYLE_ENDPOINT` |

### 调用方命名空间服务边界 {#service-caller-namespace-controls}

| 变量 | 默认值 | 用途 | 旧别名 |
| --- | --- | --- | --- |
| `DW_SERVICE_BOUNDARY_NAMESPACE_RATE_LIMIT_PER_MINUTE` | `unset` | 按调用方命名空间汇总、共享的每分钟服务调用数可选上限。 | `WORKFLOW_SERVER_SERVICE_BOUNDARY_NAMESPACE_RATE_LIMIT_PER_MINUTE` |
| `DW_SERVICE_BOUNDARY_NAMESPACE_MAX_IN_FLIGHT` | `unset` | 按调用方命名空间汇总、共享的进行中服务调用数可选上限。 | `WORKFLOW_SERVER_SERVICE_BOUNDARY_NAMESPACE_MAX_IN_FLIGHT` |
| `DW_SERVICE_BOUNDARY_HARD_RATE_LIMIT_PER_MINUTE` | `unset` | 不可绕过的每分钟硬上限，约束服务边界及调用方命名空间策略。 | `WORKFLOW_SERVER_SERVICE_BOUNDARY_HARD_RATE_LIMIT_PER_MINUTE` |
| `DW_SERVICE_BOUNDARY_HARD_MAX_IN_FLIGHT` | `unset` | 不可绕过的进行中调用数硬上限，约束服务边界及调用方命名空间策略。 | `WORKFLOW_SERVER_SERVICE_BOUNDARY_HARD_MAX_IN_FLIGHT` |
| `DW_SERVICE_BOUNDARY_NAMESPACE_OVERRIDES` | `{}` | 调用方命名空间的服务调用速率及进行中数量覆盖 JSON；硬上限仍有效。 | `WORKFLOW_SERVER_SERVICE_BOUNDARY_NAMESPACE_OVERRIDES` |

### 协调、存储与运行时 {#coordination-storage-and-runtime-controls}

| 变量 | 默认值 | 用途 | 旧别名 |
| --- | --- | --- | --- |
| `DW_OBSERVABILITY_CONTEXT_ENABLED` | `false` | 已安装可选 API 和 schema 时，启用受限 trace context 的持久化、传递及能力发现。 | - |
| `DW_OBSERVABILITY_BAGGAGE_ALLOWLIST` | `[]` | 允许出现在 run 来源中的 baggage 键 JSON 列表，默认为空。link 不携带 baggage。 | - |
| `DW_STORAGE_ADMISSION_FILE` | `unset` | 可选的本地只读存储压力观测文件；观测无效或过期时拒绝写入。 | - |
| `DW_STORAGE_ADMISSION_SOURCE` | `unset` | 准入观测中预期的存储资源标识。 | - |
| `DW_STORAGE_ADMISSION_MAX_AGE_SECONDS` | `15` | 存储观测的最大有效时间，单位秒，范围 1〜300。 | - |
| `DW_RUNTIME_CREDENTIALS_ENABLED` | `false` | 通过 admin API 启用由数据库持久保存、绑定命名空间的运行时 bearer 凭据。 | `WORKFLOW_SERVER_RUNTIME_CREDENTIALS_ENABLED` |
| `DW_WORKER_LONG_POLL_MAX_CONCURRENT_PER_NAMESPACE` | `unset` | 单个命名空间 workflow/activity 长轮询等待数的每节点上限，不超过全局 worker 等待上限；共享缓存权威状态不可用时拒绝。原生 3.x 会忽略此设置；参见[原生 Server 3.x](#native-server-3x)。 | `WORKFLOW_SERVER_WORKER_LONG_POLL_MAX_CONCURRENT_PER_NAMESPACE` |
| `DW_QUERY_TASK_POLL_MAX_CONCURRENT_PER_NAMESPACE` | `unset` | 单个命名空间 query-task 长轮询等待数的每节点上限，不超过全局 query 等待上限；共享缓存权威状态不可用时拒绝。原生 3.x 会忽略此设置；参见[原生 Server 3.x](#native-server-3x)。 | `WORKFLOW_SERVER_QUERY_TASK_POLL_MAX_CONCURRENT_PER_NAMESPACE` |
| `DW_V1_ENABLED` | `false` | 仅为有意保留 v1 状态而启用 embedded v1 迁移和队列排空；独立 Server 默认仅支持 v2。 | `WORKFLOW_V1_ENABLED` |

## 运行基础设施变量 {#runtime-infrastructure-variables}

运行基础设施变量属于框架及依赖项控制。Server 审计认识这些变量，因此不会发出警告，但它们不是稳定的 Durable Workflow API 配置项。原生 3.x 读取数据库分组，包括下文的 TLS 设置。它没有 Redis、缓存或 Laravel 队列，将日志写入标准错误输出，并且不读取 `LOG_CHANNEL` 或 `LOG_LEVEL`。

| 分组 | 变量 | 用途 |
| --- | --- | --- |
| 应用 | `APP_NAME`、`APP_ENV`、`APP_KEY`、`APP_DEBUG`、`APP_URL`、`APP_VERSION`、区域、时区、维护及加密设置 | Laravel 应用的运行时标识与启动行为。 |
| 日志 | `LOG_CHANNEL`、`LOG_LEVEL`、`LOG_STDERR_FORMATTER`、堆栈、每日、Slack 与 Papertrail 设置 | Laravel 日志输出位置、格式与保留。 |
| 数据库 | `DB_CONNECTION`、`DB_HOST`、`DB_PORT`、`DB_DATABASE`、`DB_USERNAME`、`DB_PASSWORD`、`DB_SOCKET`、`DB_URL`、`DB_SSLMODE`（`DB_SSL_MODE`）、`DB_SSLROOTCERT`（`DB_SSL_ROOT_CERT`）、`MYSQL_ATTR_SSL_CA`、字符集、排序规则及外键设置 | 存储工作流、命名空间、Worker 及投影表的 SQL 状态库。参见[数据库 TLS](#database-tls)。 |
| Redis、缓存与队列 | `REDIS_*`、`QUEUE_CONNECTION`、`QUEUE_FAILED_DRIVER`、`CACHE_STORE`、`CACHE_PREFIX`、`SESSION_*` | 队列 Worker、缓存锁、长轮询信号和 Web/会话运行时支持。 |
| 文件系统、邮件与广播 | `FILESYSTEM_DISK`、`MAIL_*`、`BROADCAST_*`、`PUSHER_*`、`AWS_*` | 部署特有功能使用的框架集成。 |
| 构建与运行时 | `MYSQL_VERSION`、`REDIS_VERSION`、`PHP_CLI_SERVER_WORKERS`、`VITE_APP_NAME`、`BCRYPT_ROUNDS` | Docker Compose 镜像及框架运行行为。 |

## 数据库 TLS {#database-tls}

原生 3.x 以与 PHP 2.x 相同的方式解析这些设置：相同的输入、别名、模式名称和拒绝规则。它只需配置一个 Server 进程，以及针对同一数据库运行的任何 `schema-upgrade` 或接管命令。在 PHP 2.x 上，为 API 服务器、队列 Worker、初始化/迁移任务和调度器配置相同的 TLS 设置。PostgreSQL 默认为 `prefer`；MySQL/MariaDB 未指定模式时保留原有连接默认值。这些默认值都不能保证经过身份验证的加密连接。

| `DB_SSLMODE` | PostgreSQL | MySQL / MariaDB |
| --- | --- | --- |
| `disable` | 不使用 TLS。 | 不使用 TLS；拒绝冲突的 TLS 选项。 |
| `allow`, `prefer` | 机会式 TLS，不保证加密或身份验证。 | 拒绝。 |
| `require` | 必须加密。 | 必须通过 mysqlnd 和 OpenSSL 加密。 |
| `verify-ca` | 必须加密并验证受信任的证书链。 | 拒绝：PDO mysqlnd 无法脱离主机名验证而单独验证证书链。 |
| `verify-full` | 必须加密、验证受信任的证书链并匹配主机名。 | 必须加密、验证受信任的证书链并匹配主机名。 |

`DB_SSL_MODE` 是 `DB_SSLMODE` 的别名，`DB_SSL_ROOT_CERT` 是 `DB_SSLROOTCERT`
的别名。验证证书时，应在 **每个角色**（包括迁移任务）中，将可读的 CA 文件挂载到
配置的路径。MySQL/MariaDB 显式使用 `verify-full` 时，也可用 `MYSQL_ATTR_SSL_CA`
提供 CA。规范变量、别名或 URL 设置冲突会阻止启动。必须使用 TLS 时，需要明确的
TCP 主机名，不能使用 Unix 套接字。MySQL/MariaDB 的显式 TLS 模式需要带有 mysqlnd
和 OpenSSL 的 PDO MySQL。

```dotenv
DB_CONNECTION=pgsql
DB_HOST=database.example.com
DB_SSLMODE=verify-full
DB_SSLROOTCERT=/run/database-ca/ca.pem
```

使用证书中的 DNS 主机名。Helm 部署应配置 `externalDatabase.sslMode` 和
`externalDatabase.tls.existingSecret` / `caKey`。安装或升级前先创建 Secret；
chart 会将其 CA 挂载到全部四个角色，包括初始化钩子。
环境设置更改后应重启常驻角色，因为启动时会缓存配置。

## 容器日志 {#container-logs}

原生 3.x 始终将日志写入标准错误输出。在 PHP 2.x 上，在 API、worker 和调度器容器中设置 `LOG_CHANNEL=stderr`，让 `docker logs` 或 `kubectl logs` 收集应用日志。已有发行版需显式设置。使用 `LOG_LEVEL` 选择最低严重级别。如需每行一条记录的 JSON，还应设置：

```dotenv
LOG_STDERR_FORMATTER="Monolog\Formatter\JsonFormatter"
```

配置会在启动时缓存，因此修改后应重启常驻进程。显式选择文件日志通道时，
需要自行提供存储和收集机制；Kubernetes 不会自动收集
`storage/logs/laravel.log`。`DW_LOG_FORMAT` 不是受支持的设置。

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
