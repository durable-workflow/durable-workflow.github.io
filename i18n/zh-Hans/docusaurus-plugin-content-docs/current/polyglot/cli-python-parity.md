---
title: 客户端与 Worker 能力
description: 比较 CLI、Go SDK、PHP SDK、Python SDK、Rust SDK 和 TypeScript SDK 的客户端与 Worker 能力。
---

# 客户端与 Worker 能力 {#client-and-worker-capabilities}

根据进程需要执行的任务选择接口。`dw` CLI 与第一方 Go、PHP、Python、Rust 和 TypeScript SDK 共享 v2 控制平面及 Worker 契约，但其运维、客户端和 Worker 角色并不相同。

这份覆盖所有客户端的指南保留原有的 `/docs/polyglot/cli-python-parity/` 路由，使现有链接继续有效。

## 能力比较 {#capability-comparison}

| 能力 | `dw` CLI | Go SDK | PHP SDK | Python SDK | Rust SDK | TypeScript SDK |
| --- | --- | --- | --- | --- | --- | --- |
| 工作流生命周期 | **支持**：启动、列出、检查、等待、取消、终止及归档运维命令。[命令](./cli-reference.md#workflow-commands) | **部分支持**：通过 `client` 和 `Handle` 启动（类型化或按名称）、按工作流 ID 选择运行、描述、等待结果、取消及终止。可通过分页迭代器列出工作流和运行。不支持归档运行。[客户端](./go.md#client) | **支持**：通过 `Client` 和 `WorkflowHandle` 启动、描述、列出、等待结果、取消、终止及归档。[生命周期证据](./php.md#lifecycle-updates-schedules-and-visibility) | **支持**：通过异步客户端启动、列出/描述、等待结果、取消、终止及归档。[工作流操作](./python.md#workflow-operations) | **部分支持**：通过 `Client` 和 `WorkflowHandle` 启动、描述、等待结果、取消及终止。不支持归档运行。[终态操作](./rust.md#cancel-terminate-and-handle-terminal-outcomes) | **部分支持**：通过 `Client` 和 `WorkflowHandle` 启动、按工作流 ID 选择运行、描述、等待结果、取消、请求取消、终止及读取历史，并可列出工作流。不支持归档运行。[客户端](./typescript.md#client) |
| 信号 | **支持**：按工作流 ID 或选定运行发送。[命令](./cli-reference.md#workflow-commands) | **支持**：类型化客户端发送、请求键及保存的预备重试、signal-with-start、工作流信号等待和处理器，以及从工作流代码向其他工作流发送信号。[信号](./go.md#signals) | **支持**：客户端与句柄发送方法、signal-with-start、Worker 信号历史，以及从工作流代码向其他工作流发送信号。[PHP API](./php.md#lifecycle-updates-schedules-and-visibility) | **支持**：异步客户端发送、signal-with-start、工作流信号处理器，以及从工作流代码向其他工作流发送信号。[消息](./python.md#signals-queries-and-updates) | **支持**：客户端与句柄发送、signal-with-start、Worker 信号处理，以及从工作流代码向其他工作流发送信号。[Rust API](https://rust.durable-workflow.com/) | **支持**：带请求键的句柄发送、signal-with-start、工作流信号等待和处理器，以及从工作流代码向其他工作流发送信号。[信号](./typescript.md#signals) |
| 查询 | **支持**：执行具名只读查询并输出结构化结果。[命令](./cli-reference.md#workflow-commands) | **支持**：在 Native Server 3.30.0 或更高版本上支持类型化客户端查询及经重放的 Worker 查询处理器。[查询](./go.md#queries) | **支持**：客户端与句柄查询，以及已注册的 Worker 查询处理器。[PHP API](./php.md#lifecycle-updates-schedules-and-visibility) | **支持**：异步客户端查询，以及经重放的 Worker 查询处理器。[消息](./python.md#signals-queries-and-updates) | **支持**：当运行时发现公布查询任务支持时，支持客户端查询及经重放的 Worker 查询处理器。[Rust API](https://rust.durable-workflow.com/) | **支持**：句柄查询及经重放的 Worker 查询处理器。[查询](./typescript.md#queries) |
| 更新 | **支持**：提交并等待已接受或已完成的结果。[命令](./cli-reference.md#workflow-commands) | **支持**：`client.StartUpdate`、预备更新、`worker.RegisterUpdate`，以及通过 `worker.RegisterUpdateValidator` 提供的只读验证器。[更新](./go.md#updates) | **支持**：`updateWorkflow`、`registerUpdate`，以及自 3.32.0 起通过 `#[UpdateValidator]` 或 `Worker::registerUpdateValidator()` 提供的验证器。[更新验证器](./php.md#update-validators) | **支持**：当发现结果公布接受前契约时，支持客户端、工作流处理器及同步声明的验证器。带验证器的 Worker 会拒绝不支持的运行时。[消息](./python.md#signals-queries-and-updates) | **支持**：客户端、句柄、Avro 载荷、已注册的 Worker 更新处理器，以及自 4.25.0 起通过 `Worker::register_update_validator` 提供的验证器。[更新](./rust.md#workflow-updates) | **支持**：带请求键的句柄更新、不 await 持久调用即可完成的 Worker 更新处理器，以及在发现结果声明同步更新验证时使用的已声明验证器。[更新](./typescript.md#updates) |
| 调度 | **支持**：完整调度生命周期、补跑及审计历史。[命令](./cli-reference.md#schedule-commands) | **支持**：自 1.10.0 起通过 `Client` 和 `ScheduleHandle` 提供完整的计划生命周期、回填和审计历史。[计划](./go.md#schedules) | **支持**：通过 `Client` 管理完整调度生命周期并列出调度。[PHP API](./php.md#lifecycle-updates-schedules-and-visibility) | **支持**：完整异步调度生命周期及审计历史分页。[调度](./python.md#schedules) | **支持**：自 6.8.0 起，通过 `Client::create_schedule` 和 `ScheduleHandle` 提供完整调度生命周期、回填及审计历史。[Rust SDK](./rust.md) | **部分支持**：通过 `Client` 和 `ScheduleHandle` 创建、列出、描述、更新、暂停、恢复、触发、补跑和删除调度；不读取调度审计历史。[客户端](./typescript.md#client) |
| 可观测性 | **支持**：工作流/运行搜索、Worker、任务队列、历史及诊断 JSON。[命令](./cli-reference.md#workflow-commands) | **部分支持**：Go 客户端可以通过分页迭代器列出工作流及某个工作流的运行，并描述一个选定的运行。自 1.21.0 起，它还可以读取运行历史和 Server 发现信息，并管理命名空间。它不能读取 Worker 或任务队列；这些操作请使用 CLI 或其他 SDK。[列出工作流](./go.md#list-workflows)、[运行历史](./go.md#run-history)、[命名空间](./go.md#namespaces) | **支持**：按条件筛选工作流列表、惰性读取列表及指定运行历史的迭代器、命名空间、Worker 和任务队列。[分页](./php.md#workflow-list-and-history-pages) | **支持**：工作流、调度、命名空间、Worker、队列、历史及搜索属性客户端接口，包括工作流列表和显式运行历史的惰性迭代器。[分页](./python.md#workflow-list-and-history-pages) | **部分支持**：按条件筛选工作流列表，惰性读取列表和指定运行历史的迭代器，以及自 6.9.0 起的命名空间管理。不能读取 Worker 或任务队列。[命名空间](./rust.md#namespaces)、[Rust API](https://rust.durable-workflow.com/durable_workflow/struct.Client.html#method.iter_workflow_history) | **部分支持**：可通过可见性查询列出工作流、描述运行并读取其历史，还可读取 Worker 会话，并自 0.4.0 起管理命名空间，但不能读取 Worker 或任务队列。[列出工作流](./typescript.md#list-workflows) |
| Worker 执行 | **有意区分**：底层 Worker 协议命令用于诊断和一致性验证；`dw` 不是应用 Worker 运行时。[Worker 命令](./cli-reference.md#worker-protocol-commands) | **支持**：通过 `worker` 提供确定性工作流、活动、本地活动、查询、更新及更新验证处理器。[Go Worker](./go.md#worker) | **支持**：通过 `durable-workflow/sdk` 提供远程工作流、活动、本地活动、查询、更新及更新验证处理器。[PHP Worker](./php.md#run-a-remote-php-worker) | **支持**：确定性工作流、活动、本地活动、查询、更新及更新验证处理器。[Python Worker](./python.md#worker) | **支持**：原生工作流、活动、本地活动、查询、更新及更新验证处理器。[Rust Worker API](https://rust.durable-workflow.com/) | **支持**：在 Node.js、Bun 或 Deno 上运行经重放的工作流、活动、本地活动、查询、更新及更新验证处理器。[TypeScript Worker](./typescript.md#worker) |

**支持**表示所列当前发布版本的接口提供该能力。**部分支持**表示提供该能力的一部分，并指明缺少的内容。**有意区分**表示有意设置的范围边界。**不支持**表示明确的当前缺口，不是隐藏承诺。当能力依赖协商的 Worker 协议时，以运行时协议发现为准。

## 各产品接口的证据 {#evidence-by-product-surface}

### CLI {#cli}

[CLI 概览](./cli.mdx) 定义安装、配置档、结构化输出及退出行为。[命令参考](./cli-reference.md) 是完整的运维接口，包括生命周期、消息、调度、可观测性，以及有意区别于 SDK Worker 循环的底层 Worker 协议命令。

### Go SDK {#go-sdk}

Go SDK 的 `client` 包可启动类型化或具名工作流、按工作流 ID 选择运行、列出工作流及某个工作流的运行、描述运行、等待其结果，并发送信号、signal-with-start、查询、更新、取消和终止。预备的信号和更新可以保存下来，并从另一个进程重试。`worker` 包运行工作流、活动、查询、更新及更新验证处理器。客户端可以管理调度，并自 1.21.0 起读取运行历史和 Server 发现信息以及管理命名空间。参见 [Go SDK 指南](./go.md)与 [Go API 参考](https://pkg.go.dev/go.durable-workflow.com/sdk)。

### PHP SDK {#php-sdk}

固定版本的 PHP SDK 提供框架无关的客户端与远程 Worker API。其当前公开接口包括工作流生命周期及结果句柄、信号、查询、更新、调度、工作流过滤/历史、命名空间、Worker 和任务队列可观测性，以及已注册的工作流、活动、查询、更新和更新验证处理器。参见 [PHP SDK 指南](./php.md) 与生成的 [PHP API 参考](https://php.durable-workflow.com/api/)。

### Python SDK {#python-sdk}

Python SDK 将异步控制平面客户端与确定性工作流及活动 Worker 结合。其指南提供[客户端操作](./python.md#client-api-reference)、[消息处理器](./python.md#signals-queries-and-updates)、[Worker 执行](./python.md#worker) 和[调度管理](./python.md#schedules)。生成的 [Python API 参考](https://python.durable-workflow.com/) 包含精确签名和结果类型。

### Rust SDK {#rust-sdk}

已发布的 Rust SDK 提供控制平面和选定运行的生命周期操作、信号、经重放的查询、更新，以及原生工作流和活动 Worker。`Client::iter_workflows` 和 `Client::iter_workflow_history` 惰性读取列表及指定运行的历史。更新 API 包括 `Client::update_workflow`、`WorkflowHandle::update`、`Worker::register_update` 及其 Avro 值变体；`Worker::register_update_validator` 用于声明验证器。自 6.8.0 起，`Client::create_schedule` 和 `ScheduleHandle` 可以管理调度。自 6.9.0 起，`Client::create_namespace` 及其配套方法可以管理命名空间。参见 [Rust SDK 指南](./rust.md)与生成的 [Rust API 参考](https://rust.durable-workflow.com/)。

### TypeScript SDK {#typescript-sdk}

TypeScript SDK 的 `Client` 可启动工作流、列出工作流、以普通方式或通过 signal-with-start 发送信号、向其消息流追加消息、查询和更新工作流、描述运行、读取其结果和历史、取消或请求取消、终止、对运行执行 redrive 和修复，以及管理调度和命名空间。其 `Worker` 以重放的 `async` 函数运行工作流，并支持活动、本地活动、Worker 会话、查询、更新和更新验证器。客户端也可在 Cloudflare Workers 和浏览器中运行。它不包括调度审计历史。参见 [TypeScript SDK 指南](./typescript.md)和生成的 [TypeScript API 参考](https://typescript.durable-workflow.com/)。

## 共享契约证据 {#shared-contract-evidence}

六个产品都面向相同的带版本 HTTP+JSON 控制平面及公开载荷信封。证据按其证明内容划分：

- [能力索引](/docs/capabilities/) 记录精确的制品最低版本及当前覆盖范围；
- [平台一致性套件](/docs/platform-conformance/) 记录跨客户端、跨 Worker 的运行时场景；
- CLI 和 Python 仓库保留共享请求样例，针对目前按字节比较语义请求体的操作；
- Go、PHP、Rust 和 TypeScript 公开 API 参考及发布测试证明上方所列的其他受支持方法。

两个仓库存在共享样例，不代表其他 SDK 缺少该操作。反过来，共同的端点也不代表每个产品提供相同的运维或 Worker 角色。

## 添加或扩展客户端接口 {#adding-or-extending-a-client-surface}

新增 CLI 或 SDK 操作时：

1. 保持路径、方法、语义字段、载荷信封及错误结果与语言无关。
2. 为每个参与的客户端或 Worker 添加请求与运行时证据。
3. 记录有意不同的语法或角色边界。
4. 明确标记不受支持的产品。
5. 将语言专属的序列化、文件路径、类名或错误结构视为公开契约中的缺陷。
