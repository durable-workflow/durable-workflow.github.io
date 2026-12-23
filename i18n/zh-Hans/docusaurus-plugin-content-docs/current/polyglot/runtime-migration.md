---
title: "在运行时之间迁移工作负载"
description: "在自托管 Server 部署之间排空现有运行并切换新启动。"
tags:
  - migration
  - operations
  - polyglot
---

# 在运行时之间迁移工作负载 {#moving-between-runtimes}

将新启动发送到目标，同时让现有运行在来源端完成。本流程适用于相互独立的 Server。历史导出用于保存证据，不能传输由 Server 创建的活动运行。受支持的 [embedded v2 导入](../laravel-adoption.md#from-embedded-v2)只接受符合条件的 embedded 来源。

## 选择目标 {#paths}

| 迁移方向 | 目标准备 |
| --- | --- |
| 自托管 Server 到另一个自托管 Server | 为目标部署独立的权威数据库、载荷存储和凭据。遵循[部署指南](../deployment.md)。 |
| PHP Server 2.x 到当前 Server | [从 PHP Server 2.x 迁移](#php-server-2)。 |

## 从 PHP Server 2.x 迁移 {#php-server-2}

PHP Server 2.x 止步于 2.11.8，不再获得安全修复。其镜像包含一个存在已知漏洞的 Laravel 版本。在完成迁移之前，请在它前面拦截所有 `/storage/*` 请求，并阅读[安全公告](https://github.com/durable-workflow/server/blob/3f21b754418ffea5e786f2bd48481a35c92ab1a2/docs/security/retired-php-server-2026-11-13.md)。

有两种方式：

- **等它自然结束。** 在它旁边启动当前 Server，把新工作流发送到当前 Server，等旧 Server 的最后一个运行结束后再停掉它。本页其余部分介绍的就是这种方式。
- **接管它的数据库。** Server 3.75.1 的 `upgrade-takeover` 接管 PHP Server 2.11.8 的数据库，其余步骤由当前 Server 的 `schema-upgrade` 完成。支持 SQLite、MySQL 8.0 和 PostgreSQL 17。请先停止所有 PHP 进程并做好备份，因为除了恢复备份之外没有退路。先在副本上演练。[接管指南](%%artifact.serverTakeoverRunbookUrl%%)提供了命令，并列出哪些情况会被拒绝。

当前 Server 没有 Redis、队列 Worker、调度器或 bootstrap 命令，也不接受 HMAC 签名。请改为给客户端和 Worker 配置[令牌](./server.md#authentication)。

### 会阻止启动的 Server 2.x 设置 {#settings-that-stop-the-start}

启动当前 Server 之前，请从环境中移除这些设置。只要其中某项的值不是默认值，Server 就会拒绝启动，并指出是哪项设置。[Server 参考](https://github.com/durable-workflow/server/blob/main/docs/server-reference.md#settings-native-refuses)列出了可接受的值。

| 范围 | 设置 |
| --- | --- |
| 进程角色 | `DW_MODE`, `DW_SERVER_PROCESS_CLASS`, `DW_SERVER_TOPOLOGY_SHAPE`, `DW_TASK_DISPATCH_MODE`, `DW_V2_MULTI_NODE` |
| 登录 | `DW_AUTH_DRIVER=signature`, `DW_AUTH_PROVIDER`, `DW_PRINCIPAL_TOKENS`, `DW_AUTH_BACKWARD_COMPATIBLE=false`, `DW_TRUST_FORWARDED_ATTRIBUTION_HEADERS` |
| 命名空间与协议 | `DW_DEFAULT_NAMESPACE`, `DW_WORKER_PROTOCOL_VERSION` |
| 活动处理器映射 | `DW_EXTERNAL_EXECUTOR_CONFIG_PATH`, `DW_EXTERNAL_EXECUTOR_CONFIG_OVERLAY` |
| 任务限制 | `DW_WORKFLOW_TASK_MAX_*`, `DW_ACTIVITY_TASK_MAX_*`, `DW_TASK_QUEUE_ADMISSION_OVERRIDES`, `DW_QUERY_TASK_MAX_PENDING_PER_QUEUE` |
| 命名空间限制 | `DW_NAMESPACE_MAX_*`, `DW_NAMESPACE_HARD_MAX_*`, `DW_NAMESPACE_ADMISSION_OVERRIDES`, `DW_NAMESPACE_DURABLE_*` |
| 服务限制 | `DW_SERVICE_BOUNDARY_*`, `DW_MAX_NEXUS_OPERATIONS_PER_CALLER`, `DW_MAX_OPERATION_NAME_LENGTH` |
| 存储 | `DW_EXTERNAL_PAYLOAD_S3_BUCKET`, `DW_STORAGE_CONNECTION`, `DW_SERIALIZER`, `DW_V2_LEGACY_SCHEDULE_STORAGE_TIMEZONE`, `DW_WORKFLOW_MEMO_MIGRATION_RECOVERY` |
| Worker 兼容性 | `DW_V2_NAMESPACE`, `DW_V2_CURRENT_COMPATIBILITY`, `DW_V2_SUPPORTED_COMPATIBILITIES`, `DW_V2_COMPATIBILITY_*`, `DW_V2_PIN_TO_RECORDED_FINGERPRINT`, `DW_V2_FLEET_VALIDATION_MODE` |
| 引擎与指标 | `DW_V1_ENABLED`, `DW_V2_LIMIT_COMMAND_BATCH_SIZE`, `DW_V2_TASK_REPAIR_REDISPATCH_AFTER_SECONDS`, `DW_V2_TASK_REPAIR_SCAN_LIMIT`, `DW_V2_TASK_REPAIR_FAILURE_BACKOFF_MAX_SECONDS`, `DW_METRICS_PROMETHEUS_*`, `DW_METRICS_WORKFLOW_TASK_FAILURE_TYPE_LIMIT`, `DW_EXPOSE_PACKAGE_PROVENANCE` |

### 迁移 PHP Server 2.x 映射 {#moving-a-php-server-2x-mapping}

启动原生 Server 前，请移除 `DW_EXTERNAL_EXECUTOR_CONFIG_PATH` 和 `DW_EXTERNAL_EXECUTOR_CONFIG_OVERLAY`。如需保留 HTTPS 端点，请将其迁移为服务调用载体：

- 将载体复制到载体文件中。载体和 `auth_refs` 使用与 `durable-workflow.external-executor.config` 相同的字段名。添加 `namespaces`，并直接在载体上设置 `auth_ref`，因为载体文件没有 `defaults`、`mappings` 或覆盖层。
- 使用 `env`、`token_file` 或 `hmac_sha256` 认证引用。原生 Server 拒绝 `profile`、`mtls` 和 `signed_headers`。
- 为每个原有映射发布一个服务操作。将映射的 `handler` 写入操作的 `handler_binding`，并在工作流中调用该操作，而不是调度活动。

端点仍然接收 `external-task-input` 封装并返回 `external-task-result` 封装。

### 迁移 Helm 发布 {#moving-a-helm-release}

Chart 5.12.0 是最后一个能通过 `runtime: php` 运行 PHP Server 2.x 的 Chart。请先在 Chart 5.x 上将该发布迁移到当前 Server，再升级到 Chart 6。

## 准备两个运行时 {#prepare}

记录每个来源的端点、命名空间、工作流实例 ID 和运行 ID、任务队列、工作流/活动类型以及对载荷存储的依赖。为自托管存储保留一条经过测试的恢复路径。核实目标端实际的版本和能力、角色凭据、Worker 注册及其声明的类型。

## 按小组切换新启动 {#cutover}

1. 在来源旁运行目标及其 worker。完成一个具有唯一标识的金丝雀运行，覆盖有代表性的活动与结果，并将其副作用与真实业务隔离。
2. 盘点所有启动来源：应用调用、计划、webhook/bridge 适配器和服务调用。为一个工作流系列选择切换点。协调暂停来源计划及在目标注册计划，避免两个运行时启动同一次计划触发。
3. 将该系列的新启动路由到目标。由应用记录接受每个工作流的端点和命名空间。在另一个运行时重用业务键不会提供跨运行时去重。
4. 继续将信号、审批、更新、查询、取消、结果及历史读取发送到拥有该运行的运行时。保留来源 worker、队列、定时器、凭据和载荷访问。更改客户端 URL 不会移动已接受的工作或其活动租约。
5. 迁移下一个系列前，检查结果和失败。如果传输问题导致启动结果不确定，应先在原运行时查明结果，再向其他运行时提交。永远不进入终态的长期运行尚未排空。

## 停用前保存证据 {#preserve-evidence}

导出需要保留的历史，包括所有必需的延续运行、原始载荷字节和编解码器。使用兼容的消费端检查完整性与一致性，并保留准确的生成端身份。[历史导出与重放指南](../testing.md#service-sdk-replay)说明了各项独立检查。审计导出不会使 Server 来源运行具备活动状态导入资格。

请从运行该工作流的系统导出。如果检查拒绝了某份导出，不要为了强行通过而更改数字或校验和；在所需证据不可用或无法验证期间，也不要销毁权威来源。

## 最后停用来源 {#retire-source}

检查所有相关命名空间及列表的全部页面，确认没有来源拥有的非终态运行。包括等待中的父子运行，以及剩余启动来源创建的运行。端点健康、第一页为空或指标不可用，都不能证明没有未完成工作。确认调用方、回调和 worker 不再依赖来源，且必需的归档可读。

停用会删除活动的运行时数据和凭据，它不是暂停/恢复。

## 回滚路由而不移动运行 {#rollback}

仅将未来的新启动切回健康且兼容的来源。目标已经接受的运行仍归目标所有，在终态之前需要目标 worker 及命令路由。保留两边的归属记录并防止重复启动。不要用旧来源存储覆盖较新的已接受状态，也不要恢复同一运行的第二个活动副本。
