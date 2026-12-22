---
sidebar_position: 2
title: 部署模式
description: 以服务模式配合自托管 Server 运行 Durable Workflow，并了解嵌入式 Laravel 部署迁移到服务模式时会发生哪些变化。
tags:
  - deployment
  - server
  - laravel
  - polyglot
keywords:
  - Durable Workflow 部署模式
  - 服务模式
  - 从内嵌模式迁移
---

# 部署模式 {#deployment-modes}

Durable Workflow 以服务模式运行：应用和 Worker 通过 SDK 连接到[自托管 Server](/docs/polyglot/server/)，由 Server 管理持久状态。自 3.52.1 起，Server 内置操作界面 Waterline。使用 `DW_WATERLINE_ENABLED=true` 启用它。

嵌入式 Laravel 库（`durable-workflow/workflow`）曾让 Laravel 应用直接管理运行时，现已冻结：它只获得安全修复，不再添加新功能。要将现有应用从 Workflow v1 或嵌入式库迁移出来的 Laravel 团队，应按照[将 Laravel 应用迁移到服务模式](/docs/laravel-adoption/)操作，其中包括已发布的 PHP SDK 桥接及其 Laravel 测试 fake。

## 选择服务模式运行时 {#choose-a-service-mode-runtime}

| 运行时选择 | 谁运维持久状态 | 团队需要运行什么 | 从这里开始 |
| --- | --- | --- | --- |
| 自托管 Server | 团队自行部署、保护、扩容、备份和升级 Server 及其持久存储。 | Server、应用客户端，以及 Go、PHP、Python、Rust 或 TypeScript Worker。需要时，启用 Server 内置的 Waterline UI。 | [自托管 Server](/docs/polyglot/server/) |

## 嵌入式部署迁移时会发生哪些变化 {#same-durable-model-different-boundary}

嵌入式库和服务模式使用同一个 v2 内核。现有嵌入式部署迁移到服务模式时，改变的是内核周围的托管、认证和传输边界。服务模式通过 HTTP+JSON 控制平面和 Worker 接口提供同一内核，无需强制使用 gRPC，也没有第二套执行机制。

| 接口或职责 | 内嵌模式 | 服务模式 | 两种模式中的稳定契约 |
| --- | --- | --- | --- |
| 持久工作流模型 | Laravel 应用直接托管包，在应用运行时内写入工作流状态。 | 自托管 Server 在服务 API 之后保存工作流状态。 | 工作流 ID、运行 ID、类型化历史、命令结果、重试、修复语义和历史导出遵循相同的 v2 契约。 |
| 控制平面 | 应用代码或应用内部操作工具发起启动和命令。 | 通过 Server API、CLI 或 SDK，使用 HTTP+JSON、明确的认证和协议头发起启动和命令。不依赖框架的 PHP 调用方使用 `durable-workflow/sdk` 中的 `DurableWorkflow\Client`。 | 重复启动策略、运行目标、命令 ID 和命名结果保持一致。后续命令必须发往接受启动的运行时。 |
| Worker 传输 | Laravel 队列 Worker 在应用部署内执行工作流和活动任务。 | Worker 通过 HTTP+JSON Worker 协议注册、长轮询、发送心跳并完成工作。PHP 远程 Worker 使用 `durable-workflow/sdk` 中的 `DurableWorkflow\Worker`。 | 任务租约、兼容性标记、重放语义和活动重试策略保持一致。 |
| 默认任务派发 | 通常在应用进程内将任务派发到 Laravel 队列。 | 服务运行时使用轮询派发，让外部 Worker 通过 HTTP 发现工作。自托管 Server 运维人员可以显式覆盖这个默认值。 | 就绪、已租用、修复的生命周期和持久任务模型保持一致。 |
| 工作流和活动类型键 | PHP 别名可以解析为应用内的本地类。 | Worker 注册时声明支持的类型键。 | 公开类型键应稳定且与语言无关。不要将 PHP 全限定类名或镜像 PHP 占位类型作为公开契约。 |
| 操作工具 | Waterline 内嵌包或应用内部工具在进程内读取 Laravel 应用的持久状态。 | 使用 `DW_WATERLINE_ENABLED=true` 启用内置于 Server（3.52.1 及更高版本）的 Waterline UI。 | 搜索属性、memo、运行状态、队列诊断和历史导出等可见性信息，都是所属运行时内的持久事实。Waterline 不合并多个运行时或命名空间。 |
| 认证与租户边界 | 应用使用 Laravel 宿主为路由和会话提供的认证。 | 命名空间选择和 Server 认证令牌是必需的 API 边界。 | 模式切换时，命名空间名称、任务队列、兼容性标记和固定 Avro 载荷契约应保持稳定。 |
| 运行时发现 | 应用可以在进程内或通过应用配置解析服务。 | Worker 和客户端必须指向明确的远程基础 URL。 | 两种模式都不应依赖共享 `APP_URL`、`APP_KEY`、localhost 假设或同容器发现。 |
| 迁移边界 | 现有内嵌运行在原运行时继续执行。 | 新的运行在目标 Server 上启动。 | 不会在模式之间自动实时迁移执行中的运行。导出用于审计和调试，不能用来导入执行中的状态。 |

## 服务模式入门 {#get-started}

- 一个 Server 可以服务多个应用和团队。
- Worker、控制平面调用方和运维人员可以使用任何受支持的语言。
- 命名空间和认证令牌在客户端与工作流机制之间提供明确的远程边界。
- Server 节点和 Worker 可以各自独立扩容。
- 内置于 Server 的 Waterline 是 Server 管理的命名空间的操作界面。

从[快速入门](/docs/quickstart/)开始，然后阅读 [Server](/docs/polyglot/server/) 和[自托管部署](/docs/deployment/)，再选择 [Go SDK](/docs/polyglot/go/)、[PHP SDK](/docs/polyglot/php/)、[Python SDK](/docs/polyglot/python/)、[Rust SDK](/docs/polyglot/rust/) 或 [TypeScript SDK](/docs/polyglot/typescript/)。启用内置 Waterline UI 时，自托管运维人员可以参考 [Server API 参考](/docs/polyglot/server-api-reference/)和[监控](/docs/monitoring#built-in-waterline)。

## 迁移到自托管服务模式的工具 {#migration-tooling-to-self-hosted-service-mode}

从内嵌模式迁移到服务模式采用分阶段切换，不会实时移交执行中的状态：

- 按照[将 Laravel 应用迁移到服务模式](/docs/laravel-adoption/)完成应用侧的修改，并按照[内嵌到 Server 迁移](/docs/polyglot/embedded-to-server)完成 Server 侧的切换。
- 切换流量前，使用 `GET /api/cluster/info` 确认目标 Server 的构建和能力契约。
- 使用 `POST /api/worker/register` 和 Worker 协议，证明外部 Worker 能执行选定的稳定类型键。
- 切换生产流量前，使用 `GET /api/system/operator-metrics`、`dw worker:list` 或 Waterline 操作视图，确认 Worker 注册及兼容 Worker 的覆盖情况。
- 用 Server 自动化替换应用内控制平面调用时，参考[客户端与 Worker 能力](/docs/polyglot/cli-python-parity/)。
- 使用 Waterline 或 Server 原生的历史导出作为审计证据。现有运行在其来源运行时上完成。

迁移必须遵守三条规则：

1. 现有运行留在启动它们的运行时。
2. 新的 Server 托管运行从首次切换起就使用稳定的类型键、命名空间名称、任务队列和固定 Avro 载荷契约。
3. 信号、查询、更新、修复、取消、终止和归档，必须发送到管理目标运行的运行时。

## 相关参考 {#related-references}

[在运行时之间迁移工作负载](/docs/polyglot/runtime-migration/)说明如何排空来源，并将新启动路由到目标 Server。

- [将 Laravel 应用迁移到服务模式](/docs/laravel-adoption/)
- [Server](/docs/polyglot/server)
- [PHP SDK](/docs/polyglot/php)
- [内嵌到 Server 迁移](/docs/polyglot/embedded-to-server)
- [Server 配置参考](/docs/polyglot/server-config-reference)
