---
sidebar_position: 5
title: Rust SDK
description: 安装 Rust SDK，运行 Worker，并了解它与其他语言的不同之处。
tags:
  - Rust
  - SDK
  - workers
  - polyglot
keywords:
  - sample-app
  - Rust SDK
  - durable-workflow crate
  - Rust Worker
  - crates.io
---

# Rust SDK {#rust-sdk}

如果你是新手，请先用 Rust 完成[快速入门](/docs/quickstart/#choose-one-language)和[你的第二个工作流](/docs/second-workflow/)。本页提供一个可用于实际服务的完整 Worker，并说明 Rust 的不同之处。完整的指南以及所有类型和方法，请参阅 [Rust 文档](https://rust.durable-workflow.com/)。

熟悉 Laravel for Rust 的工作流？请参阅[从 Laravel 工作流迁移（Rust）](./rust-coming-from-laravel-workflows.md)。

## 安装 {#install}

```bash
%%artifact.rustCargoAddCommand%%
```

该 SDK 需要 Rust 1.89 或更高版本。下面的示例还需要启用了 `macros`、`rt-multi-thread` 和 `time` 这几个 feature 的 `tokio`，以及启用了 `derive` 的 `serde`。

## 连接并运行 Worker {#worker}

SDK 本身不会读取环境变量。请在程序中读取，并使用[所有 SDK 共用的变量名](./sdk-environment.md)：

```rust title="src/main.rs"
use std::{env, time::Duration};

use durable_workflow::{
    ActivityOptions, ActivityRetryPolicy, Client, Error, Result, Worker, WorkflowResultOptions,
    WorkflowStartOptions, json,
};
use serde::{Deserialize, Serialize};

#[derive(Serialize, Deserialize)]
struct Order {
    order_id: String,
}

#[tokio::main]
async fn main() -> Result<()> {
    let url = env::var("DURABLE_WORKFLOW_SERVER_URL")
        .unwrap_or_else(|_| "http://localhost:8080".to_string());
    let namespace =
        env::var("DURABLE_WORKFLOW_NAMESPACE").unwrap_or_else(|_| "default".to_string());
    let client = Client::builder(url)
        .token(env::var("DURABLE_WORKFLOW_AUTH_TOKEN").ok())
        .namespace(namespace)
        .build()?;

    if env::args().nth(1).as_deref() == Some("start") {
        let handle = client
            .start_workflow_with_options(
                "orders.process",
                "orders",
                "order-1042",
                WorkflowStartOptions::new().execution_timeout_seconds(3600),
                json!([{"order_id": "order-1042"}]),
            )
            .await?;
        let result = handle.result(WorkflowResultOptions::default()).await?;
        println!("{result}");
        return Ok(());
    }

    let mut worker = Worker::new(client, "orders");
    worker.register_typed_workflow("orders.process", |ctx, order: Order| async move {
        let options = ActivityOptions::new()
            .start_to_close_timeout(Duration::from_secs(30))
            .retry_policy(
                ActivityRetryPolicy::new(5).backoff_intervals([Duration::from_secs(2)]),
            );
        ctx.activity_with_options("orders.ship", options, json!([order]))
            .await
    });
    worker.register_typed_activity("orders.ship", |_ctx, order: Order| async move {
        let label = tokio::task::spawn_blocking(move || format!("label for {}", order.order_id))
            .await
            .map_err(|error| Error::activity_handler(error.to_string()))?;
        Ok(label)
    });
    worker.run_until(durable_workflow::stop_signal()).await
}
```

`cargo run` 启动 Worker，`cargo run -- start` 启动一个订单并等待其结果。

- **类型：** `register_typed_workflow` 和 `register_typed_activity` 会将输入转换为你自己的类型。如果记录的输入与类型不符，运行会保持打开，等待代码修正。
- **同时运行的数量：** 默认为十个工作流任务和十个活动。
- **停止：** 使用 `stop_signal()` 时，Worker 在收到 SIGTERM 或 Ctrl+C 后不再接收新任务，并给正在执行的任务 25 秒来完成。请为容器留出稍长一些的时间，再强制终止它。使用 `run()` 时，正在执行的活动会被中断。

## Rust 的不同之处 {#differences}

### 可以重放的代码 {#rust-determinism-rules}

重启后，Worker 会使用已记录的结果，从头开始重新运行你的工作流。此时，它必须按相同的顺序执行相同的步骤。在工作流中，请这样写：

| 不要使用 | 请使用 |
| --- | --- |
| `SystemTime::now()`, `Utc::now()` | `ctx.replay_now()` |
| `Uuid::new_v4()`, `rand` | `ctx.uuid_v4()`, `ctx.side_effect(…)` |
| `tokio::time::sleep` | `ctx.sleep(…)` |
| `tokio::join!`, `tokio::spawn` | `ctx.parallel(…)` |
| `tokio::select!` | `ctx.select(…)`, `ctx.select_keyed(…)` |
| 遍历 `HashMap` 并启动步骤的循环 | `BTreeMap`，或排好序的键 |
| HTTP、文件、数据库 | 活动 |

如果工作流有未关闭的运行，在更改其步骤之前，请阅读[在运行未关闭时修改工作流](../features/versioning.md)。

### 阻塞线程的代码 {#blocking-code}

活动在 Tokio 上运行。耗时较长的计算或会阻塞的库会使 Worker 的其他任务停下来，心跳也会停止。请像示例那样，将其放入 `tokio::task::spawn_blocking`。

### 来自 PHP 的空列表 {#empty-php-arrays}

PHP 无法区分空列表和空映射。如果你的类型是 `HashMap` 或 `BTreeMap`，SDK 会将空列表当作空映射接受。

### 较旧的 Server {#older-server}

SDK 使用 1.20 版的 Worker 协议。如果 Server 只支持 1.19，请在客户端构建器上通过 `worker_protocol_version` 设置 `WorkerProtocolVersion::V119`。

## Rust 文档中的更多内容 {#more}

| 你想了解 | 页面 |
| --- | --- |
| 如何发送信号和更新，并用自己的类型读取 | [Messages](https://rust.durable-workflow.com/durable_workflow/guide/messages/index.html) |
| 重试，以及带多个参数的活动 | [Activities](https://rust.durable-workflow.com/durable_workflow/guide/activities/index.html) |
| 自定义错误类型，以及工作流可以读取的原因 | [Errors](https://rust.durable-workflow.com/durable_workflow/guide/errors/index.html) |
| Worker 的限制 | [Workers](https://rust.durable-workflow.com/durable_workflow/guide/workers/index.html#how-many-tasks-run-at-once) |
| 日志、指标，以及在每个任务前后运行的代码 | [Observing](https://rust.durable-workflow.com/durable_workflow/guide/observing/index.html) |
| 如何查找运行、读取其历史并管理命名空间 | [Operations](https://rust.durable-workflow.com/durable_workflow/guide/operations/index.html) |
| 工作流中的时间 | [Versioning](https://rust.durable-workflow.com/durable_workflow/guide/versioning/index.html#the-time-in-a-workflow) |
| 如何在没有 Server 的情况下测试工作流，以及重放已记录的运行 | [Testing](https://rust.durable-workflow.com/durable_workflow/guide/testing/index.html) |

信号、定时器和子工作流等在各种语言中用法相同的功能，参见[编写工作流](../defining-workflows/workflows.md)，其中附有 Rust 示例。

## 从较旧的主版本升级 {#upgrade}

[从 5 升级到 6](https://github.com/durable-workflow/sdk-rust/blob/main/docs/migrate-5-to-6.md)和[从 4 升级到 5](https://github.com/durable-workflow/sdk-rust/blob/main/docs/migrate-4-to-5.md)。

## 试用 Sample App {#try-the-sample-app}

[`rust-axum`](https://github.com/durable-workflow/sample-app/tree/main/apps/rust-axum) 是一个 axum 应用，[`rust-laravel`](https://github.com/durable-workflow/sample-app/tree/main/apps/rust-laravel) 是一个 Laravel for Rust 应用。在 Sample App 的克隆目录中运行：

```bash
scripts/dev rust-axum
```
