---
sidebar_position: 2
title: 能力索引
description: Durable Workflow 面向 Go、PHP、Python、Rust 和 TypeScript 的服务模式渠道、SDK 最低版本、协议契约和能力索引。
tags:
  - capabilities
  - compatibility
  - polyglot
keywords:
  - Durable Workflow 能力
  - Go PHP Python Rust TypeScript SDK
  - Go SDK v1
  - 工作流引擎功能矩阵
  - 确切的功能最低版本
---

# 能力索引 {#capability-index}

本页是 Durable Workflow 的能力索引。Durable Workflow 以服务模式运行：自托管 Server 管理持久状态，任何受支持语言编写的 Worker 都通过 HTTP 连接到它。

## 受支持的可安装渠道 {#supported-installable-channels}

产物的确切标识由软件包注册表和发布元数据规定，本能力摘要不另行维护。

| 接口或组件 | 受支持渠道 | 在本索引中的角色 |
| --- | --- | --- |
| Server | 稳定版（3.x） | 自托管原生运行时，提供 v2 控制平面和 Worker 协议。 |
| CLI | 稳定版（2.x） | 机器可读的运维和诊断客户端。 |
| Go SDK | 稳定版（v1） | 服务模式 `go.durable-workflow.com/sdk` 客户端及工作流和活动 Worker，面向自托管原生 Server。要求 Go 1.26 或 1.27。 |
| PHP SDK | 稳定版（3.x） | 服务模式客户端和 Worker，不依赖框架，提供 Laravel 和 Symfony 桥接。 |
| Python SDK | 稳定版（2.x） | 服务模式客户端和 Worker。 |
| Rust SDK | 稳定版（6.x） | 服务模式客户端和 Worker。 |
| TypeScript SDK | 稳定版（0.4） | 服务模式 `@durable-workflow/sdk` 客户端和工作流/活动 Worker。需要 Node.js 22.18 或更新版本、Bun 或 Deno；客户端也可在 Cloudflare Workers 和浏览器中运行。 |
| Waterline | 内置于 Server | 运维界面，自 3.52.1 起内置于 Server，默认关闭。`durableworkflow/waterline` 服务镜像已弃用，安全修复持续到 2027-06-30；参见[迁移指南](/docs/waterline-migration/)。 |

Go、PHP、Python、Rust 和 TypeScript 是五种稳定的第一方服务模式 SDK 语言。它们共享稳定的字符串类型名、同一套持久命令与历史模型、控制平面版本 `2`、Worker 协议主版本 `1` 以及公开负载封装。Rust 是工作流 SDK：它运行确定性工作流代码、活动和 Worker 服务，而不只是发起原始协议调用。Python 将工作流编写与命名空间、计划、Worker、队列、历史、修复及其他运维客户端接口结合在一起。

Go SDK 有自己的版本线，从 `v1.0.0` 开始。它使用相同的协议和负载格式，因此 Go Worker 可以与 PHP、Python 和 Rust Worker 交换输入和结果。下表每一行都说明了 Go SDK 的支持情况及其限制，[Go SDK 指南](/docs/polyglot/go/)则记录了它的 API。

TypeScript SDK 也有自己的版本线。它的工作流是重放的 `async` 函数，其 Worker 以 Worker 协议 `1.20` 注册，并与 Go、PHP、Python 和 Rust Worker 交换输入和结果。下表每一行都说明了它的支持情况及其限制，[TypeScript SDK 指南](/docs/polyglot/typescript/)则记录了它的 API。

下面的能力证据仅在所选运行时声明支持相应契约时适用。

PHP SDK 2.3.2、Python SDK 2.5.7 和 Rust SDK 3.5.0 默认使用 Worker 协议 `1.20`。默认 Worker 要求 Server 在主版本 `1` 内声明支持 `1.20` 或更新版本。每个 SDK 也支持显式选择 `1.19`，以连接较旧的兼容 Server。协作式取消要求 `1.20`，且必须显式启用该能力。兼容性由运行时发现结果和所选 SDK 的已发布元数据决定。参见[版本兼容性](/docs/compatibility/)和 [Worker 协议](/docs/polyglot/worker-protocol/)。

## 现有的嵌入式或 v1 部署 {#existing-embedded-or-v1-deployments}

嵌入式 Laravel 库（`durable-workflow/workflow`）和 Workflow v1 不属于服务模式渠道，本索引不涵盖它们。该库已冻结：只获得安全修复，不再增加新功能，也不会为现有用户移除任何内容。要将现有应用迁移到服务模式，请按照[将 Laravel 应用迁移到服务模式](/docs/laravel-adoption/)操作。[嵌入式到 Server 运维手册](/docs/polyglot/embedded-to-server/)介绍 Server 端的步骤，包括导入符合条件的嵌入式运行。

## 能力与 SDK 最低版本 {#capability-and-sdk-floors}

每一行都描述服务模式：自托管 Server 管理运行时，第一方 SDK Worker 运行工作流和活动代码。SDK 一栏会刻意记录差异；某个 SDK 留空或标注受限，并不意味着它具备同等能力。

| 能力 | 当前契约与官方最低要求 | 证据 |
| --- | --- | --- |
| 工作流 | Go、PHP、Python、Rust 和 TypeScript 远程 Worker 可编写确定性工作流。Go、PHP、Python 和 Rust 工作流代码可以读取其工作流 ID 和运行 ID、重放安全的时钟，以及感知重放的日志记录器。TypeScript 工作流代码可以读取其工作流 ID 和运行 ID，并有感知重放的日志记录器，但没有重放安全的时钟。 | [Go SDK](/docs/polyglot/go/#workflows)、[PHP SDK](/docs/polyglot/php/)、[Python SDK](/docs/polyglot/python/)、[Rust SDK](/docs/polyglot/rust/)、[TypeScript SDK](/docs/polyglot/typescript/#identity-and-logging) |
| 活动与服务 | 五个服务模式 SDK 都支持编写活动。Go、Rust 和 TypeScript 工作流和活动在官方 Worker 服务中运行；Python 和 PHP 也提供官方控制与服务客户端。 | [各 SDK 的活动选项](/docs/polyglot/activity-options/)、[Go SDK 活动](/docs/polyglot/go/#activities)、[PHP SDK](/docs/polyglot/php/)、[TypeScript SDK 活动](/docs/polyglot/typescript/#activities)、[外部执行](/docs/polyglot/external-execution/) |
| 跨命名空间服务调用 | Go SDK 1.15.0 及更高版本、PHP SDK、Python SDK 以及 Rust SDK 4.0.0 及更高版本可编写持久的已注册服务操作，等待完成或仅等待接纳，并保留记录的结果。PHP 服务模式目前通过数组 `namespace` 选项指定目标命名空间。TypeScript SDK 不编写服务调用。 | [共享目录及 SDK 支持](/docs/polyglot/service-operations/)、[Go SDK 服务操作](/docs/polyglot/go/#service-operations)、[Rust SDK 服务操作](/docs/polyglot/rust/#service-operations) |
| 信号 | Go、PHP、Python、Rust 和 TypeScript 工作流接口在当前最低版本中支持持久异步变更。Go 客户端可发送信号（支持请求键和预备重试）并执行 signal-with-start；Go 工作流可等待信号，并向其他工作流发送信号。TypeScript 客户端可发送信号（支持请求键）并执行 signal-with-start；TypeScript 工作流可等待并处理信号，并向其他工作流发送信号。PHP、Python 和 Rust 客户端也可执行 signal-with-start，其工作流也可向其他工作流发送信号。 | [信号](/docs/features/signals/)、[Go SDK 信号](/docs/polyglot/go/#signals)、[TypeScript SDK 信号](/docs/polyglot/typescript/#signals)、[工作流信号](/docs/polyglot/workflow-signals/)、[Python SDK](/docs/polyglot/python/)、[Rust SDK](/docs/polyglot/rust/) |
| 消息流 | 自托管 Server 为每个工作流实例保存有序且去重的入站消息流，并由 Server 持有游标，continue-as-new 会把该游标带到下一次运行。Go（`workflow.ReceiveMessages()`）、PHP（`WorkflowContext::messageStream()`）、Python（`ctx.message_stream()`）、Rust（`ctx.message_stream()`）和 TypeScript（`ctx.messageStream()`）工作流分批接收消息，它们的客户端负责追加消息。 | [消息流](/docs/features/message-streams/)、[Go SDK](/docs/polyglot/go/#message-streams)、[TypeScript SDK](/docs/polyglot/typescript/#message-streams) |
| 查询 | 支持只读重放查询。Go、PHP、Python、Rust 和 TypeScript 提供查询处理器与客户端；Rust 重放查询任务要求 Worker 协议 `1.8` 或更新版本，Go 查询要求 Native Server 3.30.0 或更高版本。 | [查询](/docs/features/queries/)、[Go SDK 查询](/docs/polyglot/go/#queries)、[TypeScript SDK 查询](/docs/polyglot/typescript/#queries)、[PHP SDK](/docs/polyglot/php/)、[Python SDK](/docs/polyglot/python/)、[Rust SDK](/docs/polyglot/rust/) |
| 更新 | Go、PHP、Python、Rust 和 TypeScript 提供客户端及 Worker 处理器的更新接口。当 Server 发现结果声明支持确切的接受前契约时，Go `worker.RegisterUpdateValidator`、Python 声明的验证器和 TypeScript `updateValidators` 执行同步接受前验证：批准后才接受，拒绝、Worker 丢失、超时和被隔离的完成均明确失败。PHP SDK 3.32.0 及更高版本（`#[UpdateValidator]`）和 Rust SDK 4.25.0 及更高版本（`Worker::register_update_validator`）也可以编写验证器。TypeScript 更新处理器必须在不 await 持久调用的情况下完成。 | [更新](/docs/features/updates/)、[Go SDK 更新](/docs/polyglot/go/#updates)、[TypeScript SDK 更新](/docs/polyglot/typescript/#updates)、[Python SDK](/docs/polyglot/python/)、[Rust SDK](/docs/polyglot/rust/#workflow-updates) |
| 定时器 | Go、PHP、Python、Rust 和 TypeScript 支持由服务运行时管理、可重放的持久定时器。Go 和 TypeScript 定时器以整秒为单位。这五种 SDK 都可以发起带可选超时的持久条件等待。 | [定时器](/docs/features/timers/)、[条件等待](/docs/features/condition-waits/)、[Go SDK 工作流](/docs/polyglot/go/#workflows)、[PHP SDK 时长](/docs/polyglot/php/#durations)、[Rust SDK](/docs/polyglot/rust/)、[TypeScript SDK 定时器](/docs/polyglot/typescript/#timers) |
| 重试 | 持久活动重试策略随命令记录。Go、PHP、Python、Rust 和 TypeScript 在当前最低版本中提供活动重试选项。 | [各 SDK 的活动选项](/docs/polyglot/activity-options/)、[Go SDK 活动](/docs/polyglot/go/#activities)、[Python SDK](/docs/polyglot/python/)、[Rust SDK](/docs/polyglot/rust/) |
| 超时 | 自托管 Server 中的服务模式运行时强制执行活动和工作流的各类超时。全部五种 SDK 都可设置活动超时，并且全部五种还可在启动时设置工作流执行超时和运行超时；Go 的计划动作也可以设置它们。Go、PHP、Python、Rust 和 TypeScript Worker 支持由截止时间触发的超时清理。Go（自 1.20.0 起）、PHP（自 3.63.0 起）、Python（自 2.56.0 起）、Rust（自 6.8.0 起）和 TypeScript（自 0.3.0 起）SDK 会在启动和子工作流启动时设置 `timeout_cleanup_seconds`。 | [超时](/docs/features/timeouts/)、[各 SDK 的活动选项](/docs/polyglot/activity-options/)、[Go SDK 活动](/docs/polyglot/go/#activities)、[Rust SDK](/docs/polyglot/rust/)、[PHP SDK 超时清理与历史预算](/docs/polyglot/php/#timeout-cleanup-and-history-budget) |
| 继续为新运行 | Go、PHP、Python、Rust 和 TypeScript 可以把运行继续为一个拥有全新历史的新运行。全部五种都可以更改工作流类型和任务队列，并且全部五种都可以把链迁移到已提升的构建。全部五种都向工作流代码暴露 Server 的历史预算；Go SDK 1.20.0、PHP SDK 3.63.0、Python SDK 2.56.0 和 TypeScript SDK 0.3.0 会记录读取到的值，因此它对重放安全。 | [继续为新运行](/docs/features/continue-as-new/)、[Worker build-ID 发布](/docs/polyglot/worker-build-id-rollout/#move-a-chain-at-its-next-continuation)、[PHP SDK 超时清理与历史预算](/docs/polyglot/php/#timeout-cleanup-and-history-budget) |
| 子工作流 | Go、PHP、Python、Rust 和 TypeScript 可启动并等待持久子工作流。跨语言类型标识是稳定字符串，子工作流负载使用共享封装。全部五种都可设置子工作流 ID、任务队列、执行超时和运行超时、取消策略和父工作流关闭策略，以及子工作流重试策略。 | [子工作流](/docs/features/child-workflows/#child-options)、[Go SDK 子工作流选项](/docs/polyglot/go/#child-options)、[TypeScript SDK 子工作流](/docs/polyglot/typescript/#child-workflows)、[Python SDK](/docs/polyglot/python/)、[Rust SDK](/docs/polyglot/rust/) |
| 确定性并行组合 | PHP `all()`/`parallel()`、Python 嵌套列表 yield 和 Rust `WorkflowContext::parallel()`/`join()` 通过普通命令调度活动、子工作流、定时器、混合组和嵌套组。三者均发布共享的组标识和路径元数据，并按嵌套输入顺序恢复结果。Go 1.11.0 的 `workflow.Parallel` 和 `workflow.All` 可将活动、子工作流和定时器分为一组，支持混合组和嵌套组，并按输入顺序返回结果。条件等待只能与条件等待成组。活动或定时器组接受更新和取消传递；包含子工作流的组只接受更新；条件等待组两者都不接受。TypeScript `ctx.all()` 和 `ctx.allSettled()` 按成员顺序将活动、子工作流、定时器和条件等待分为一组；每个成员恰好发起一次持久调用，SDK 会拒绝对持久调用使用 `Promise.all()`。显式启用 `parallel_group_policies` 的 PHP、Python 和 Rust Worker 以及 Go 和 TypeScript Worker 可使用 `cancel_remaining` 和 `settle` 失败策略；Go 通过 `workflow.ParallelWithOptions`、`workflow.ParallelSettled`、`workflow.AllWithOptions` 和 `workflow.AllSettled` 使用这些策略。 | [Go SDK](/docs/polyglot/go/#parallel-groups)、[TypeScript SDK](/docs/polyglot/typescript/#parallel-groups)、[Python SDK](/docs/polyglot/python/#fan-out)、[Rust SDK](/docs/polyglot/rust/#deterministic-parallel-groups) |
| <span id="durable-first-completion-selection-capability">持久的首个完成项选择</span> | Native Server 接纳由其在 `selection_member_pairs` 中列出的组合构成的双成员选择，并持久化一个胜出项；落败成员继续运行，并保留等待和取消句柄。Go `workflow.Select` 可让任何已列出的组合竞争：活动和定时器（Native Server 3.49.0 或更高版本）、子工作流和信号，或两个信号（Go 1.11.0），子工作流或子工作流组与条件，或子工作流组与信号（Go 1.12.0），以及子工作流或子工作流组与定时器，或定时器与条件（Go 1.17.0、Native Server 3.67.0 或更高版本）。`CancelLosers` 会取消落败的活动或定时器，且只有活动和定时器的选择接受取消传递。Rust `select()`/`select_keyed()` 可构建所有已列出的组合；PHP 和 Python 的 `select()` 可构建不含信号等待成员的组合。PHP、Python 和 Rust 把组合检查交给 Server，由 Server 拒绝其他形态。TypeScript `ctx.race()` 和 `ctx.any()` 从已列出的组合中选择两个单调用成员，`cancelLosers()` 会取消落败的活动或定时器。 | [Go SDK](/docs/polyglot/go/#selection)、[TypeScript SDK](/docs/polyglot/typescript/#parallel-groups)、[PHP SDK](/docs/polyglot/php/#first-completion-selection)、[Python SDK](/docs/polyglot/python/#first-completion-selection)、[Rust SDK](/docs/polyglot/rust/#durable-first-completion-selection) |
| Saga 补偿 | Go `workflow.Saga`、PHP `WorkflowContext::saga()`、Python `WorkflowContext.saga()`、Rust `WorkflowContext::saga()` 和 TypeScript `ctx.saga()` 在正向操作成功后注册持久补偿，并按逆序逐个展开。五者都在首次补偿失败时停止，并保留原始失败及补偿失败；Go 还提供可选择启用的出错后继续策略。没有任何辅助工具会并行运行补偿。 | [Saga](/docs/features/sagas/)、[Go SDK](/docs/polyglot/go/#saga-compensation)、[Python SDK](/docs/polyglot/python/#saga-compensation)、[Rust SDK](/docs/polyglot/rust/#saga-compensation)、[TypeScript SDK](/docs/polyglot/typescript/#sagas) |
| 取消 | Go、PHP、Python、Rust 和 TypeScript 服务模式支持协作式取消请求，在显式启用的 Worker 上使用同一根标识、不可变截止时间和有界清理。Go、PHP、Python、Rust 和 TypeScript 客户端以及 CLI 仍可立即取消并进入终态，同时保留所选运行安全性和类型化结果。Go Worker 需要 Native Server 3.42.0 或更高版本，且 Go 的条件等待组不会接收取消。TypeScript Worker 无需显式启用即可声明协作式取消，其取消作用域需要 Server 的 `cancellation_scopes` 能力。 | [服务模式取消](/docs/polyglot/cancellation/)、[Go SDK](/docs/polyglot/go/#cancellation)、[TypeScript SDK](/docs/polyglot/typescript/#cancellation)、[Rust SDK](/docs/polyglot/rust/) |
| 终止 | 终止会立即关闭运行，并产生独立的终态结果；自托管 Server 运行时、CLI 以及 Go、PHP、Python、Rust 和 TypeScript 控制接口均提供该操作。 | [Server API](/docs/polyglot/server-api-reference/)、[CLI 参考](/docs/polyglot/cli-reference/)、[Go SDK](/docs/polyglot/go/#cancellation) |
| 副作用 | Go、PHP、Python、Rust 和 TypeScript 把非确定性值记录到历史中，并在重放时返回已记录的值。如果回调所在的工作流任务在 Server 记录该值之前失败，回调可能再次运行。Go 还会记录随机整数和 UUID，Rust 还会记录 UUID。 | [副作用](/docs/features/side-effects/)、[Go SDK 工作流](/docs/polyglot/go/#workflows)、[TypeScript SDK](/docs/polyglot/typescript/#versioning)、[Python SDK](/docs/polyglot/python/)、[Rust SDK](/docs/polyglot/rust/) |
| 工作流输出流 | Go（自 1.11.0 起）、PHP、Python 和 Rust 为 Server 管理、限定到单次运行的输出流提供类型化列表、详情、按偏移量订阅与恢复、追加、关闭和错误操作。四者都从持久命令标识发出可安全重放的输出；Go 的输出需要 Native Server 3.62.0 或更高版本。Python 使用配置的存储驱动解析外部负载；Go、PHP 和 Rust 保留不透明引用。TypeScript SDK 不提供工作流输出流。 | [工作流输出流](/docs/polyglot/workflow-streams/)、[确切的 SDK 矩阵](/workflow-stream-capabilities.json)、[运行时场景](/platform-conformance/workflow-stream-runtime-scenarios.json) |
| 版本标记 | Go、PHP、Python、Rust 和 TypeScript 提供持久版本标记，用于兼容的代码演进。Go 使用 `workflow.Patched`、`workflow.GetVersion` 和 `workflow.DeprecatePatch`。PHP、Python 和 Rust 提供 `patched`、`getVersion` 和 `deprecatePatch`。TypeScript 使用 `ctx.patched()`、`ctx.getVersion()` 和 `ctx.deprecatePatch()`。Go、PHP、Python、Rust 和 TypeScript（自 0.4.0 起）Worker 声明分阶段补丁。Go、PHP、Python（自 2.56.0 起）和 Rust（自 6.8.0 起）客户端、CLI 以及 Server API 可以读取版本使用情况。 | [版本管理](/docs/features/versioning/)、[暂存补丁](/docs/polyglot/staged-patches/)、[Worker build-ID 发布](/docs/polyglot/worker-build-id-rollout/)、[Go SDK 工作流](/docs/polyglot/go/#workflows)、[TypeScript SDK](/docs/polyglot/typescript/#versioning)、[Python SDK](/docs/polyglot/python/)、[Rust SDK](/docs/polyglot/rust/) |
| 确定性重放 | Go、PHP、Python、Rust 和 TypeScript 工作流 Worker 从持久历史重建决策，并报告类型化的非确定性问题，不会重新执行外部工作。这五个 SDK 还都可以离线重放导出的历史：Go 使用 `worker.ReplayExport`，PHP 和 Python 使用各自的 `Replayer`，Rust 使用 `WorkflowEnvironment::replay()`，TypeScript 则使用 `@durable-workflow/sdk/testing` 中的 `replay()`。 | [测试](/docs/testing/#service-sdk-replay)、[Worker 协议](/docs/polyglot/worker-protocol/)、[平台一致性](/docs/platform-conformance/)、[Go SDK 重放](/docs/polyglot/go/#replay)、[TypeScript SDK 重放](/docs/polyglot/typescript/#replay)、[Rust SDK](/docs/polyglot/rust/#offline-testing-and-replay) |
| 测试 | Go 可以在进程内用活动伪造和虚拟时钟运行工作流，其 `workflowtest` 模块会为每个测试启动一个开发 Server。PHP 提供 Worker 测试工具和客户端伪造，Python 和 Rust 提供进程内工作流环境。TypeScript 提供离线重放，但没有进程内运行器。任何 SDK 都可以针对 `dw server:start-dev` 进行测试。 | [测试](/docs/testing/) |
| 计划 | 自托管 Server 运行时管理持久计划。Go（自 1.10.0 起）、PHP、Python、Rust（自 6.8.0 起）、TypeScript 和 CLI 提供计划操作。TypeScript 不读取计划审计历史。Native Server 3.71.0 及更高版本会把计划的搜索属性复制到它启动的运行上；更早的版本会拒绝它们。Go、PHP、Python、Rust 和 TypeScript 工作流代码可以读取计划来源。 | [调度](/docs/features/schedules/)、[CLI 参考](/docs/polyglot/cli-reference/)、[Go SDK](/docs/polyglot/go/#schedules)、[Python SDK](/docs/polyglot/python/#schedules) |
| 命名空间 | 服务模式运行时按命名空间隔离。Go（自 1.21.0 起）、PHP、Python、Rust（自 6.9.0 起）和 TypeScript（自 0.4.0 起）客户端以及 CLI 可以列出、查看、创建、更新和删除命名空间。 | [命名空间、认证与 Worker](/docs/polyglot/namespace-auth-workers/)、[Server API](/docs/polyglot/server-api-reference/) |
| 搜索属性 | 自托管 Server 运行时为类型化搜索属性建立索引。PHP 和 Python 可以注册搜索属性，在启动时和工作流代码中设置它们，并按它们筛选工作流列表。Go 可在启动时以及在工作流代码中通过 `workflow.UpsertSearchAttributes` 设置搜索属性，并通过可见性查询筛选工作流列表，但不注册搜索属性。Rust 可在启动时和工作流代码中设置搜索属性，并且可以筛选列表。TypeScript 在启动时以及在工作流代码中通过 `ctx.upsertSearchAttributes()` 设置搜索属性，并通过可见性查询筛选工作流列表。CLI 和运维 API 提供注册和筛选。 | [搜索属性](/docs/features/search-attributes/)、[可见性查询语言](/docs/polyglot/visibility-query-language/)、[Python SDK](/docs/polyglot/python/#search-attributes) |
| Memo | 自托管 Server 运行时在每次运行上存储一个不建索引的 memo，它通过 upsert 合并，并由 continue-as-new 和子工作流继承。Go、PHP、Python、Rust 和 TypeScript 在启动时和工作流代码中设置它；Go 还会在计划启动的运行上设置它，并通过 `client.Description.Memo()` 读取它。 | [Memo](/docs/features/memo/) |
| Worker 兼容性 | SDK 注册运行时、SDK 版本、构建 ID、支持的类型、协议版本和容量；服务器发布已接受版本和路由事实。Go SDK 注册其运行时、SDK 版本、可选的构建 ID、支持的类型、工作流定义指纹、协议版本和槽位容量。TypeScript SDK 注册运行时 `typescript`、其 SDK 版本、可选的构建 ID、支持的类型及其声明的信号、查询和更新、以修订版本定义的工作流的工作流定义指纹，以及其协议版本。 | [兼容性](/docs/compatibility/)、[Worker 兼容性与路由](/docs/polyglot/worker-compatibility-routing/) |
| 本地活动 | Go SDK 1.10.0 和 Rust SDK 3.1.0 均支持，需在 Worker 上显式启用；每个 PHP 和 Python Worker 也都支持。Go SDK 1.13.0 还可在取消作用域和并行组中运行它们。TypeScript SDK 无需显式启用即可运行它们，但仅限取消作用域和组合器之外。 | [本地活动](/docs/features/local-activities/)、[服务模式支持矩阵](/docs/polyglot/portable-worker-affinity/) |
| Worker 会话 | Go SDK 1.14.0 和 Rust SDK 3.2.0 均支持，需在 Worker 上显式启用，每个 PHP 和 Python Worker 也都支持。PHP SDK 3.63.0 Worker 通过 `sessionCapabilities` 声明其能满足的要求能力；更早的 PHP Worker 只能持有不带要求的会话。TypeScript SDK 0.4.0 提供 Worker 会话，需在 Worker 上显式启用。 | [Worker 会话](/docs/features/worker-sessions/)、[服务模式支持矩阵](/docs/polyglot/portable-worker-affinity/)、[Python SDK](/docs/polyglot/python/#worker-sessions) |
| 粘性执行 | 每个 PHP Worker 默认开启。Go（自 1.13.0 起）、Python 和 Rust 也提供可选的有界历史缓存，需要在 Worker 上显式启用。TypeScript（自 0.4.0 起）将热运行保留在有界的进程本地缓存中，默认开启。每个 Worker 都必须保持正确的冷重放行为。 | [粘性执行](/docs/features/sticky-execution/)、[服务模式支持矩阵](/docs/polyglot/portable-worker-affinity/) |
| 外部载荷存储 | Server 把超过命名空间阈值的编码值存储在其本地文件系统上，在历史中保留不透明引用，并通过经过身份验证且绑定命名空间的传输提供这些字节。Go、PHP、Python、Rust 和 TypeScript 都会获取并验证引用。命名空间启用存储时，PHP、Python 和 Rust 会自动上传；Go 和 TypeScript 则在客户端或 Worker 选择启用时上传。 | [外部载荷存储](/docs/features/external-payload-storage/)、[Server API](/docs/polyglot/server-api-reference/#runtime-external-payload-transport) |
| 修复与 redrive | Server 会修复打开运行中丢失或被阻塞的工作流任务，并把失败的运行 redrive 到一个后继运行中，后继运行复用其已完成的活动、副作用、版本标记和已触发的定时器。Go、PHP、Python、Rust 和 TypeScript 客户端可以执行 redrive 和修复；TypeScript Worker 只为以修订版本定义的工作流报告定义指纹，因此只有这些运行可以 redrive。CLI 两者都支持。 | [故障与恢复](/docs/failures-and-recovery/#redrive)、[TypeScript SDK](/docs/polyglot/typescript/#redrive-and-repair) |
| 编解码器互操作 | Go、PHP、Python、Rust 和 TypeScript 使用公开的 `codec` + `blob` 封装和同一个固定递归 Avro Value schema。具名分支保留整数与双精度浮点数、文本与字节、布尔值与整数，以及列表与映射的区别。Go 的编解码器是手写实现，并通过共享黄金向量进行校验。TypeScript 的编解码器没有依赖项，并通过共享负载一致性测试数据。 | [Avro Value 协议](/docs/polyglot/avro-value-protocol/)、[Worker 协议](/docs/polyglot/worker-protocol/)、[Go SDK 包](/docs/polyglot/go/#packages)、[Rust SDK](/docs/polyglot/rust/) |
| 诊断 | Server、CLI、SDK 客户端和 Waterline 提供运行历史、任务和 Worker 状态以及类型化失败信息。Go 客户端可以列出工作流及某个工作流的运行、查看运行详情并读取其结果，自 1.21.0 起还可以读取其历史。TypeScript 客户端可以列出工作流、查看运行详情并读取其结果和历史。 | [监控](/docs/monitoring/)、[CLI 参考](/docs/polyglot/cli-reference/)、[Waterline 运维 API](/docs/waterline-operator-api/) |
| 代理工具 | 公开清单、schema、HTTP 操作、CLI JSON、SDK 客户端、类型化历史和诊断以及安全变更，支持发现 → 修改 → 运行 → 诊断 → 修复循环。Go 客户端自 1.21.0 起涵盖发现和历史读取，并涵盖运行、列出、查看详情、消息、取消、终止和修复操作。 | [代理工具契约](/docs/agent-tooling-contract/)、[代理操作循环](/docs/agent-operating-loop/) |

## 负载互操作边界 {#payload-interoperability-boundary}

跨语言工作流和活动调用不会传递序列化 PHP 对象、Python pickle 或 Rust 实现类型，而是传递已注册的字符串类型名和公开负载封装。使用 `avro` 时，PHP、Python 和 Rust SDK 采用该语言的官方实现，Go SDK 使用自己的编解码器并通过共享黄金向量进行校验，TypeScript SDK 使用自己的无依赖编解码器并通过共享负载测试数据进行校验，五者都使用同一固定 Value schema；解码后的映射、列表、字符串、字节、整数、双精度浮点数、布尔值和 null 保留其基本类型。语言专用的类仅在所属 SDK 内重建。

该契约适用于工作流输入和结果、子工作流、活动输入和结果、信号、查询、更新以及外部执行。部署仍必须在准许 Worker 加入前，验证 `GET /api/cluster/info` 声明的编解码器。

## 发布与成熟度边界 {#release-and-maturity-boundary}

本索引中的平台契约是稳定版产品接口。需要简短的适用性判断时，请使用 [AI 代理评估指南](/docs/ai-agent-workflow-engine/)。
