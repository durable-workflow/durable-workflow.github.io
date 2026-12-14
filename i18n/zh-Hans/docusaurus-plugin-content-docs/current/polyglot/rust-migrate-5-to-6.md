---
title: 从 Rust SDK 5 迁移到 6
description: 针对 Rust SDK 6 中的 Rust 1.89、装箱的 Error 负载、TransportError、非穷尽类型和选项构建器，更新 Rust SDK 5 代码。
---

Rust SDK 6.0.0 调整了部分公共类型的形态，使后续的 6.x 版本无需再发布新的主版本就能扩展它们。它不会改变工作流的重放方式、写入的负载或发送给 Server 的内容。6.0.0 的 Worker 可以重放 5.x 写入的历史，5.x 也可以重放 6.0.0 写入的历史，因此在滚动升级期间两者可以在同一集群中运行。

将 `durable-workflow` 更新到主版本 6，然后按代码的需要进行以下修改。编译器会指出每一处需要修改的地方。

## Rust 1.89 或更高版本 {#rust-189-or-newer}

最低支持的 Rust 版本为 1.89。`msrv-1-86` feature 已移除。如果清单中写有 `features = ["msrv-1-86"]`，请将其删除。SDK 不再强制应用使用 `uuid`、`icu_*`、`yoke-derive` 或 `bon` 的精确版本。

## 装箱的 `Error` 负载 {#boxed-error-payloads}

`durable_workflow::Error` 现在为 120 字节而不是 440 字节，因此返回 SDK `Result` 的函数不再触发 Clippy 的 `result_large_err` lint。以下变体持有一个 `Box`，其中的负载类型与之前相同：

- `ActivityFailed`、`ActivityTaskRejected`、`CancellationScopeRequested`、`ChildWorkflowFailed` 和 `CooperativeCancellationRequested`；
- `PayloadTypeMismatch`、`Protocol`、`QueryFailed` 和 `UpdateStillPending`；
- `WorkflowCancelled`、`WorkflowCommandRejected`、`WorkflowFailed`、`WorkflowTerminated` 和 `WorkflowTimedOut`；
- `WorkflowTaskCompletionTooLarge` 和 `WorkflowTaskHistoryLimitExceeded`。

`UnrecognizedUpdateOutcome::receipt` 的类型为 `Box<serde_json::Value>`。

匹配变体并通过绑定读取字段的代码无需修改即可编译：

```rust
match error {
    Error::ActivityFailed(failure) => eprintln!("{}", failure.reason),
    _ => {}
}
```

| 版本 5 | 版本 6 |
| --- | --- |
| 用 `Error::WorkflowFailed(outcome)` 构建错误 | `Error::WorkflowFailed(Box::new(outcome))` |
| 用 `let failure: ActivityFailure = failure;` 移出负载 | `let failure: ActivityFailure = *failure;` |
| `Error::ActivityFailed(ActivityFailure { kind, .. })` | `Error::ActivityFailed(failure)`，然后使用 `failure.kind` |

如果你只是因为本 SDK 才允许 `clippy::result_large_err`，现在可以重新启用该 lint。

## `Error::Transport` 携带 `TransportError` {#error-transport-carries-transporterror}

`Error::Transport` 持有 `durable_workflow::TransportError` 而不是 `reqwest::Error`，因此 HTTP 客户端不再是 SDK API 的一部分。`TransportError` 保留了 `is_timeout()`、`is_connect()`、`is_request()`、`is_body()` 和 `is_decode()`，并新增了 `status()`（类型为 `Option<u16>`）和 `url()`（类型为 `Option<&str>`）。它显示 HTTP 客户端的消息，其 `source()` 是该错误自身的原因（例如连接失败），因此错误链打印器只会显示每条消息一次。将 `error.source()` 向下转换为 `reqwest::Error` 的代码应改为调用上述方法。

`From<reqwest::Error> for durable_workflow::Error` 已移除。如果你自己的代码通过 `?` 将 `reqwest::Error` 转换为 SDK 的错误，请改为将其转换为应用自身的错误类型。

## 非穷尽类型 {#non-exhaustive-types}

会随 Server 新增字段或种类而扩展的类型现在标记为 `#[non_exhaustive]`。

- **枚举。** SDK 外部的 `match` 需要一个通配分支。这涵盖 Server 会扩展的种类、结果和模式，例如 `ActivityFailureKind`、`ChildWorkflowFailureKind`、`WorkflowTerminalKind`、`ParentClosePolicy`、`WorkerPollOutcome`、`SearchAttributeValue`、`WorkflowCommandKind`、`NexusOperationMode` 和 `NexusWaitFor`。
- **SDK 返回的任务、结果和失败。** 照常读取它们的字段。在结构体模式中添加 `..`。例如 `WorkflowTask`、`ActivityTask`、`QueryTask`、`WorkflowDescription`、`HistoryEvent`、`ActivityFailure`、`WorkflowTerminalOutcome` 以及各个 `Poll*Response` 类型。如需在自己的测试中构造桩对象，请使用 `WorkflowTask::new`、`ActivityTask::new`、`QueryTask::new`、`ActivityFailure::new` 或 `CancellationRequest::new`，然后为其余字段赋值。
- **选项。** 使用 `new()` 或 `Default::default()` 及其构建器方法创建选项，或为其字段赋值，而不要编写结构体字面量。这适用于 `ActivityOptions`、`ActivityRetryPolicy`、`ChildWorkflowOptions`、`ChildWorkflowRetryPolicy`、`ContinueAsNewOptions`、`CooperativeCancellationOptions`、`LocalActivityOptions`、`NexusServiceOptions`、`WorkerRetryPolicy`、`WorkflowCommandOptions`、`WorkflowResultOptions` 和 `WorkflowStartOptions`。

```rust
// Version 5
let wait = WorkflowResultOptions {
    poll_interval: Duration::from_millis(100),
    timeout: Duration::from_secs(10),
};

// Version 6
let wait = WorkflowResultOptions::new()
    .poll_interval(Duration::from_millis(100))
    .timeout(Duration::from_secs(10));
```

`AvroValue`、`ConditionWaitResult`、`SelectionKey`、`ParallelSettledResult` 以及由你自己构建的输入类型（例如 `PayloadEnvelope` 和 `ActivityError`）仍然是穷尽的。

## Laravel 集成 0.8.0 {#laravel-integration-080}

`durable-workflow-laravel` 0.8.0 需要 `durable-workflow` 6。

- `DurableWorkflowConfig::avro_json` 从 `DURABLE_WORKFLOW_AVRO_JSON` 读取，默认关闭，它让两个客户端和 Worker 在 Server 通告支持的地方选择启用 Avro JSON 负载。
- `DurableWorkflowConfig` 是 `#[non_exhaustive]`。请从 `DurableWorkflowConfig::default()` 或 `DurableWorkflowConfig::from_env` 开始，然后为字段赋值。
- `Error::Runtime::sdk_error` 的类型为 `Box<durable_workflow::Error>`。`Error::sdk()` 仍返回 `Option<&durable_workflow::Error>`。
