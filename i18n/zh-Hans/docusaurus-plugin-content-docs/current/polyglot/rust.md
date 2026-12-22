---
sidebar_position: 5
title: Rust SDK
description: 安装第一方 Rust SDK，并查找其 crate、源码及生成的 API 文档。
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

从 Laravel for Rust 工作流迁移？请参阅[从 Laravel 工作流迁移（Rust）](./rust-coming-from-laravel-workflows.md)。

正在从 Rust SDK 5 升级？请参阅[从 Rust SDK 5 迁移到 6](./rust-migrate-5-to-6.md)。如果从 Rust SDK 4 升级，请先参阅[从 Rust SDK 4 迁移到 5](./rust-migrate-4-to-5.md)。

[Rust 文档首页](https://rust.durable-workflow.com/)提供 SDK 索引及常用入口。crate 模块、结构体、trait 和方法请继续查看生成的 [Rust SDK API 参考](https://rust.durable-workflow.com/durable_workflow/)。

Rust SDK 4.12.0 还提供 [`RawRequest`](https://rust.durable-workflow.com/durable_workflow/struct.RawRequest.html)，
供需要调用 Server 路由并检查响应的准确字节、标头和状态码的工具使用。
raw 请求只尝试一次。应用代码请使用类型化的客户端方法。

稳定版 Rust SDK 支持持久定时器、子工作流、活动重试和超时、本地活动、Worker 会话、粘性执行、信号、经重放的查询处理器、取消和终止、Server 强制执行的工作流截止时间、类型化副作用、版本标记、更新、服务操作、计划（自 6.8.0 起）、命名空间管理（自 6.9.0 起），以及类型化终态/重放失败。请使用 [能力索引](/docs/capabilities/)，不要假定每个 SDK 的功能覆盖范围完全一致。

## 试用 Sample App {#try-the-sample-app}

Sample App 包含两个 Rust 应用：axum 应用 [`rust-axum`](https://github.com/durable-workflow/sample-app/tree/main/apps/rust-axum)，以及 Laravel for Rust 应用 [`rust-laravel`](https://github.com/durable-workflow/sample-app/tree/main/apps/rust-laravel)。两者都通过 Rust SDK 运行工作流。克隆 Sample App，或[在 GitHub Codespaces 中打开它](https://codespaces.new/durable-workflow/sample-app?quickstart=1&ref=main)，然后运行：

<!-- docs-example id="sdk.rust.sample-app-rust-axum" -->
```bash
scripts/dev rust-axum
```

该命令先启动本地 Server 和 Waterline，再启动应用及其 Worker。应用的 README 列出了应先阅读的文件，`scripts/dev test rust-axum` 会针对该应用运行共享的订单审批场景。对于 `rust-laravel`，请运行 `scripts/dev rust-laravel`。

如需聚焦于 SDK 的示例，请继续查看 crate 现有的[类型化输入/输出示例](https://github.com/durable-workflow/sdk-rust/blob/4b2440a5618ccc1c98960ea2e1e62127042c3590/examples/hello_world.rs)、[重试、超时、心跳和终态失败活动策略示例](https://github.com/durable-workflow/sdk-rust/blob/4b2440a5618ccc1c98960ea2e1e62127042c3590/examples/activity_options.rs)，以及[本地活动示例](https://github.com/durable-workflow/sdk-rust/blob/3.1.0/examples/local_activities.rs)。对于不想使用 Sample App 的用户，下方包、仓库示例及生成的 API 参考仍是直接路径。

## 包与源码 {#package-and-source}

- [crates.io 上的 crate](https://crates.io/crates/durable-workflow)
- [源码仓库](https://github.com/durable-workflow/sdk-rust)

从最近一次通过资格验证的制品组合安装 Rust SDK。精确依赖约束由与 Server 快速入门相同的机器可读权威数据生成：

<!-- docs-example id="rust.sdk.install" -->
```bash
%%artifact.rustCargoAddCommand%%
```

或在 `Cargo.toml` 中直接声明相同的已验证依赖约束：

```toml
[dependencies]
%%artifact.rustCargoRequirement%%
```

crate 要求 Rust 1.89 或更新版本。包元数据记录用于验证该 SDK 发布的 Server 版本，以及 Worker 协议默认版本和最低版本、控制平面版本 2。与更新 Server 的兼容性单独验证。部署期间，请使用 `GET /api/cluster/info` 公布的协议清单及能力。

核心 SDK 不读取任何环境变量：请将 Server URL、凭据和命名空间传给 `Client::builder`。从环境中读取这些值的应用应使用[所有 SDK 共用的变量名](./sdk-environment.md)。[`durable-workflow-laravel` 集成](./rust-coming-from-laravel-workflows.md)从 0.7.0 版起读取这些变量名。

Server 在主版本 `1` 内协商 Worker 协议头：公布 `1.N` 的 Server 仅在 `M <= N` 时接受 Worker 头 `1.M`。Rust SDK 3.5.0 默认使用 `X-Durable-Workflow-Protocol-Version: 1.20`，要求 Server 公布 `1.20` 或更新版本。对于较旧但兼容的 Server，可通过客户端构建器的 `worker_protocol_version` 设置选择 `WorkerProtocolVersion::V119`。SDK 3.4.x 默认使用 `1.19`。可选启用的协作式取消配置要求 `1.20`，并拒绝显式选择 `1.19`。

协商默认拒绝不合规请求。缺失或格式错误的头、不同主版本，或高于 Server 公布次版本的 Worker 次版本都会被拒绝。SDK 和 Server 发布版本独立跟踪，由运行时协议清单决定兼容性。

## 升级到 Rust SDK 4.13 {#upgrade-to-4-13}

- **静态令牌。** 构造客户端时现在会拒绝格式错误的共享、控制或 worker 静态令牌，包括未使用或被屏蔽的选项。诊断只给出选项名称。升级前请检查已配置的令牌值。空令牌保持原有优先级。
- **本地活动的退避。** 超出退避列表末尾的重试会重复最后一项，而不是立即重试，与 Server 调度的活动一致。
- **运行的活动。** `Client::get_run_activities` 返回类型化的活动和尝试元数据，包括 heartbeat 进度。

参见 [4.13.0 变更日志](https://github.com/durable-workflow/sdk-rust/blob/4.13.0/CHANGELOG.md)。

## 读取保留的更新结果 {#read-update-outcome}

Rust SDK 4.15 新增 `Client::update_outcome` 和 `Client::update_outcome_receipt`，用于按 ID 读取已接受的更新，不重新提交。这些方法要求 `capabilities.update_outcome_reads`（native Server 3.6.0 及更高版本）。`update_outcome` 对尚未完成的更新返回 `Error::UpdateStillPending`。已完成的 null 结果为 `Ok(Value::Null)`。回执保留明确的 `update_status`。Rust 接口见 [Client API](https://rust.durable-workflow.com/durable_workflow/struct.Client.html#method.update_outcome)。

Rust SDK 4.16 使用 Server 显式提供的 `limits.max_workflow_task_completion_bytes` 预算规划完成请求。没有该字段的旧 producer 继续使用保守的普通上限。经过验证的 native 3.9.1 组合及 payload 位置限制见[完成规划](./server-config-reference.md#rust-completion-planning)。

## 条件等待期限与 Worker 升级 {#condition-wait-deadlines}

Rust SDK 4.11.2 从未分组的 `wait_condition` 首次打开时开始计算超时。
如果唤醒时谓词仍为假，等待会以剩余时间重新打开，因此无关信号不会延长
等待期限。为兼容 PHP Server 2.11.8，`parallel` 或 `select` 组中的等待
仍使用代码中原先指定的超时重新打开。

使用 4.11.1 或更早版本的 Worker 会拒绝重开超时缩短的历史。在滚动部署
和回滚期间，请继续使用 4.11.2 或更高版本的 Worker 处理这些运行。参阅
[4.11.2 标签中的兼容性说明](https://github.com/durable-workflow/sdk-rust/blob/4.11.2/CHANGELOG.md#4112)。

Rust SDK 4.12.0 还可重放条件等待仍打开时记录的重复打开，包括在 PHP
Server 2.x 上被同一个信号唤醒的 `parallel` 或 `select` 条件组。即使成员
之间夹有定时器，每个成员也会消费自己的重新打开。若在下一次打开之前已
记录超时，该逻辑等待仍会结束。旧版 Worker 可能拒绝这些历史。请继续使用
4.12.0 或更高版本处理受影响的运行，并在回退之前使用计划采用的旧版 Worker
测试重放。参阅
[4.12.0 标签中的兼容性说明](https://github.com/durable-workflow/sdk-rust/blob/4.12.0/CHANGELOG.md#4120)。

## 按到达顺序读取信号 {#next-signal}

Rust SDK 4.33.0 新增了 `ctx.next_signal(name)`。它返回该名称下最早的、且尚未被该运行中之前的 `next_signal` 调用返回过的信号。调用之前送达的信号也算在内，例如活动仍在运行时发送的审批。如果没有等待中的信号，该调用会打开一个键为 `next_signal:<name>` 的持久条件等待，并在信号到达时恢复。每次 await 的调用返回一个信号的参数列表，因此循环会按运行收到的顺序，将该名称的每个信号各读取一次：

```rust
use durable_workflow::{json, Worker};
use std::time::Duration;

fn register(worker: &mut Worker) -> durable_workflow::Result<()> {
    worker.register_workflow("expenses.approve", |ctx, _input| async move {
        let mut approvals = 0;
        while approvals < 2 {
            match ctx
                .next_signal("vote")
                .timeout(Duration::from_secs(5 * 86_400))
                .await?
            {
                Some(vote) if vote.first() == Some(&json!(true)) => approvals += 1,
                Some(_) => return Ok(json!("rejected")),
                None => return Ok(json!("expired")),
            }
        }
        Ok(json!("approved"))
    });
    worker.declare_workflow_signals("expenses.approve", &["vote"])
}
```

调用返回哪个信号只取决于运行的历史及其 `next_signal` 调用的顺序，因此重放会返回相同的值。`timeout` 到期的调用返回 `None`，且不消费任何信号，因此下一次调用会返回之后到达的信号。

`ctx.wait_signal` 的行为保持不变：它只等待在等待开始之后送达的信号。每个信号名称只能用 `next_signal` 或 `wait_signal` 之一读取，并且每个名称同一时间只 await 一个 `next_signal` 调用。`ctx.signals(name)` 仍返回该运行收到的所有同名信号，供 `wait_condition!` 谓词使用。

### 重放时转换信号参数 {#signal-arguments-on-replay}

信号读取方法会将参数返回给工作流代码。后续反序列化使用应用的类型。部署新的 Worker
时，请确保转换仍兼容已经写入历史的参数。如果工作流在重放过程中传播转换错误，Server 可能会以
`recorded_commands_unconsumed` 为原因暂停本次运行。
兼容的 Worker 必须等到这次运行修复后才能恢复执行。

### 读取带类型的信号参数 {#typed-signal-readers}

这些方法需要 Rust SDK 5.5.0 或更高版本。

使用 `ctx.wait_signal_as::<T>` 等待信号，使用 `ctx.signals_as::<T>`
读取信号历史记录，也可以在条件谓词中读取。两个方法都会绑定完整的位置参数列表。对于单个布尔参数，请使用 `(bool,)`。如果 Worker
无法将已记录的信号绑定到请求的类型，任务会在该事件的序列号处报告 `payload_type_mismatch`，兼容的 Worker 可以恢复运行。

重放时会使用已满足的条件等待的记录结果。请在等待结束后也调用 `ctx.signals_as::<T>`，这样条件满足后再次重放时，仍会执行带类型的读取。

## 工作流列表与完整运行历史 {#workflow-lists-and-history}

这些 API 要求 Rust SDK **4.6.0 或更新版本**；请检查 `Cargo.lock`，因为上面的独立安装组合可能选择更旧的 crate。[普通安装包验收](https://github.com/durable-workflow/sdk-rust/issues/122#issuecomment-6363352910)已用发布的 Server 2.11.0 验证三页列表、六页历史、128 KiB payload、导出/replay 和只读示例。离线测试辅助 API 要求 4.5.0；这里的列表/历史方法和迭代器要求 4.6.0。这不改变所选 Server/SDK 组合。

`Client::list_workflows(WorkflowListOptions)` 与 `Client::get_workflow_history(workflow_id, run_id, WorkflowHistoryOptions)` 每次返回**一页**。可用不透明的 `next_page_token` 手动继续，也可用惰性迭代器完整读取。这些方法保留 Server 的验证、筛选和 namespace 范围，不增加查询字段或语法。例如，通过已注册的 keyword 属性寻找未结束的运行：

```rust
use durable_workflow::WorkflowListOptions;
async fn find(client: durable_workflow::Client) -> durable_workflow::Result<()> {
let mut matches = client.iter_workflows(
    WorkflowListOptions::new()
        .workflow_type("payments")
        .status("running")
        .query("OrderRef = 'order-42'")
        .page_size(2),
);
match (matches.next().await?, matches.next().await?) {
    (Some(run), None) => println!("open run: {} / {}", run.workflow_id, run.run_id),
    (None, _) => println!("no open run"),
    _ => println!("multiple open runs; refine the query"),
}
Ok(())
}
```

Server 的 `status=running` 筛选选择活跃的 **status bucket**，包含原始状态为 `pending` 或 `waiting` 的运行。`WorkflowSummary` 保留 `status`、`status_bucket`、`is_terminal`、搜索属性及 `raw` 中的未知元数据。搜索属性不保证唯一：筛选可能同时返回父运行及继承该值的子运行。请像上例一样处理零个、一个和多个匹配。先用目标 namespace 创建客户端，再构造迭代器；各 token 之间保留相同 namespace 和筛选条件。

无需一次加载所有页面即可读取选定运行的完整历史：

```rust
use durable_workflow::WorkflowHistoryOptions;
async fn audit(client: durable_workflow::Client) -> durable_workflow::Result<()> {
let mut events = client.iter_workflow_history(
    "payment-42", "selected-run-id", WorkflowHistoryOptions::new().page_size(100),
);
while let Some(event) = events.next().await? {
    println!("{}", event.event_type);
}
Ok(())
}
```

`iter_workflows(options)` 通过 `next().await` 逐项提供 `WorkflowSummary`。两个迭代器都支持用于 `futures_util::TryStreamExt` 的 `into_stream()`；轮询前需固定返回的 stream。构造时不执行 I/O，当前页耗尽后才请求下一页。null/空 token 表示结束；带 token 的空页会继续。重复或循环 token 返回 `Error::Pagination`，token 状态有界。页面失败保留原始类型化错误，随后该迭代器结束。必须处理错误，不能把部分读取当成完整结果。收集 stream 仍会存储所有收集到的项目。

历史迭代固定原始 workflow/run 身份，枚举可用事件，不追随 continue-as-new，也不无限订阅。事件元数据和 payload 线协议封装保持不变。离线 replay 请用 `Client::export_workflow_history` 与 `testing::WorkflowHistory::from_export`，不要传入部分历史页。参见[离线 replay](#rust-replay-export)。

发布的 Server 2.11 默认每页 50 条列表记录（最多 200）和 100 条历史事件（最多 1,000）。页大小原样传给 Server 验证。结果足够时提前停止，选择适当页大小并设置应用超时。运行并发变化时，分页不增加快照隔离。参见[发布的只读示例](https://github.com/durable-workflow/sdk-rust/blob/4.6.0/examples/workflow_pagination.rs)、[Client API](https://rust.durable-workflow.com/durable_workflow/struct.Client.html) 和[分页类型](https://rust.durable-workflow.com/durable_workflow/pagination/index.html)。

## 管理命名空间 {#namespaces}

从版本 6.9.0 起，使用 `admin` 凭据的客户端可以创建、修改和删除命名空间，无论客户端自身使用哪个命名空间：

```rust
use durable_workflow::{Client, CreateNamespaceOptions, NamespaceUpdate};

async fn provision(client: &Client) -> durable_workflow::Result<()> {
    let created = client
        .create_namespace(
            "billing",
            CreateNamespaceOptions::new()
                .description("Invoices and refunds")
                .retention_days(14)
                .max_workflow_run_timeout_seconds(86_400),
        )
        .await;
    match created {
        Err(error) if !error.is_namespace_already_exists() => return Err(error),
        _ => {}
    }

    client
        .update_namespace(
            "billing",
            NamespaceUpdate::new()
                .retention_days(30)
                .clear_max_workflow_run_timeout(),
        )
        .await?;
    Ok(())
}
```

| 方法 | 作用 |
| --- | --- |
| `list_namespaces`、`describe_namespace` | 读取配置。`operator` 凭据即可。 |
| `create_namespace` | 创建命名空间。除非另行设置，`retention_days` 为 30。 |
| `update_namespace` | 修改你设置的项，其余保持不变。`reset_default_activity_start_to_close_timeout` 和各个 `clear_…` 方法将超时恢复为 Server 的默认值。 |
| `set_namespace_external_storage` | 替换[外部负载存储](../features/external-payload-storage.md)策略。Native Server 接受 `local` 驱动。 |
| `delete_namespace` | 删除命名空间及其工作流、历史、计划和已存储的负载，并返回数量。此操作无法撤销。 |

`Error::is_namespace_already_exists` 和 `Error::is_namespace_not_found` 用于识别常见的拒绝情形。这些方法不会重试。参见[命名空间契约](./namespace-auth-workers.md#namespace-contract)。

## 指标与 Prometheus 导出 {#rust-sdk-metrics}

这些 API 要求 Rust SDK **4.7.0 或更新版本**。请检查 `Cargo.lock`：上方独立安装组合可能选择旧 crate。[普通安装验收](https://github.com/durable-workflow/sdk-rust/pull/131#issuecomment-6364178456)已验证四项 HTTP 控制、真实 worker 与发布的 Server 2.11.0 产生的全部六项指标，以及导出示例。此最低版本不改变所选组合。

默认 recorder 是 **no-op**。提供实现 `increment(name, count, tags)` 和 `record(name, seconds, tags)` 的 `Arc<dyn metrics::MetricsRecorder>`。客户端、其克隆以及新建 worker 继承该 recorder。`Worker::metrics_recorder` 覆盖 worker 的 poll/task 观测，客户端请求仍使用客户端 recorder。回调必须快速，并在本地处理 exporter 故障。采用 unwinding 的 recorder panic 与 SDK 结果隔离；此 hook 无法修复阻塞 exporter 或进程中止。

每次观测客户端请求、worker poll 或已领取任务的处理时，计数器加一，并记录一次以秒为单位、非负的单调时长。六个稳定名称如下：

| 计数器 | 时长直方图 |
| --- | --- |
| `durable_workflow_client_requests` | `durable_workflow_client_request_duration_seconds` |
| `durable_workflow_worker_polls` | `durable_workflow_worker_poll_duration_seconds` |
| `durable_workflow_worker_tasks` | `durable_workflow_worker_task_duration_seconds` |

对于上述计数器/耗时组合，客户端标签键恰为 `method`、`route`、`plane`、`status_code`、`outcome`；worker 键为 `task_kind`、`task_queue`、`outcome`。经审查的路由占位符不含 ID、查询串、payload 或凭据；未知路径使用 `unknown`。队列名由应用控制，应使用有限集合，不要为每次运行创建队列名。

客户端结果包括 `ok`、`http_error`、`bridge_rejected`、`TransportError`、`TimeoutError`、`SdkError`，取消的 future 使用 `pending`。`status_code` 保留观测到的十进制 HTTP 状态，否则为 `none`。Rust 异常结果名称不必与其他 SDK 相同。

一次客户端观测包含内部传输/storage admission 重试及响应/payload 处理；应用或 worker 管理的独立调用分别计量。惰性迭代器按所请求的每页观测。worker poll 包含管理的 retry/backoff，区分 `task`、`empty`、`backpressure`、`error`。任务结果 `completed`、`failed`、`expired` 描述任务处理，不表示工作流终态。这是进程观测，不是持久计数、计费单位或 schedule-to-start 延迟；进程突然丢失可能遗漏最终样本。

Rust SDK 4.16 添加第七个指标 `durable_workflow_worker_task_schedule_to_start_seconds`，仅带 `task_kind` 和 `task_queue` 标签。当 producer 公布 `claimed_task_ready_age` 并提供有效的 `ready_age_ms` 时，它以秒记录 Server 计量的“可执行到 claim”延迟。数据缺失、无效或不受支持时不产生样本；SDK 不会编造零值。[已发布 4.16/native 3.9.1 的验证](https://github.com/durable-workflow/sdk-rust/pull/258#issuecomment-6854288671)（linux/amd64、SQLite）验证了全部七个指标、workflow/activity ready-age 观测和 Prometheus 适配器。

使用官方 Prometheus 适配器时，启用可选 Cargo feature `metrics-prometheus`。示例采用已发布的依赖配置：

```toml
[dependencies]
durable-workflow = { version = "=4.7.0", features = ["metrics-prometheus"] }
tokio = { version = "1", features = ["macros", "rt-multi-thread"] }
```

将[已发布示例](https://github.com/durable-workflow/sdk-rust/blob/4.7.0/examples/metrics_prometheus.rs)保存为 `examples/metrics_prometheus.rs`。这些完全相同的源码字节已通过普通安装编译和运行验收；示例打印健康请求的指标：

```rust
//! Preview application-owned Prometheus export; serve `encode()` from your HTTP metrics route.
use durable_workflow::{metrics::PrometheusMetrics, Client};
use std::sync::Arc;

#[tokio::main]
async fn main() -> Result<(), Box<dyn std::error::Error>> {
    let recorder = Arc::new(PrometheusMetrics::new()?);
    let client = Client::builder(std::env::var("DURABLE_WORKFLOW_SERVER_URL")?)
        .token(std::env::var("DURABLE_WORKFLOW_AUTH_TOKEN").ok())
        .metrics_recorder(recorder.clone())
        .build()?;
    client.health().await?;
    // Workers inherit this client recorder; Worker::metrics_recorder overrides
    // only worker poll/task observations. Applications own the scrape endpoint.
    print!("{}", String::from_utf8(recorder.encode()?)?);
    Ok(())
}
```

针对自托管 Server 运行：

```bash
DURABLE_WORKFLOW_SERVER_URL=http://localhost:8080 \
DURABLE_WORKFLOW_AUTH_TOKEN=your-token \
cargo run --features metrics-prometheus --example metrics_prometheus
```

`PrometheusMetrics::new()` 拥有基于官方 Prometheus Rust client 0.14 的专用 registry。由应用的指标路由返回 `encode()` 字节，设置 `Content-Type: text/plain; version=0.0.4`。适配器不创建监听器或全局 registry。应用负责 scrape 访问/认证、网络暴露、资源和关闭。计数器导出附加 `_total`，直方图使用标准 bucket/sum/count 序列。`registry()` 支持应用自行采集及添加指标。

使用 OpenTelemetry 指标时，通过现有 meter 实现 recorder：计数器单位为 `1`，直方图单位为秒 `s`，名称和标签严格使用上述值。provider、聚合、资源标签及 exporter 生命周期由应用负责。它与执行 tracing 独立。参见 [recorder API](https://rust.durable-workflow.com/durable_workflow/metrics/trait.MetricsRecorder.html)、[Prometheus API](https://rust.durable-workflow.com/durable_workflow/metrics/struct.PrometheusMetrics.html) 和[发布的指标契约](https://github.com/durable-workflow/sdk-rust/blob/4.7.0/README.md#client-and-worker-metrics)。

## Worker 拦截器 {#worker-interceptors}

Worker 拦截器从 Rust SDK 4.25.0 开始提供。它们为 Worker 运行的每个任务统一添加审计日志、指标标签或租户上下文等横切行为。实现 `WorkerInterceptor`，并通过 `Worker::interceptor` 注册，或通过 `Worker::interceptors` 注册多个。每个钩子默认直接传递调用，因此只需实现所需的钩子；`PassthroughWorkerInterceptor` 是不执行任何操作的拦截器。钩子的形式与 [Python](./python.md#worker-interceptors) 和 [PHP](./php.md#worker-interceptors) SDK 拦截器一致。

下面的审计拦截器会记录每个工作流任务的结果和每次活动尝试：

```rust
use durable_workflow::interceptors::{
    ActivityInterceptorContext, ActivityNext, InterceptorFuture,
    WorkflowTaskInterceptorContext, WorkflowTaskNext, WorkflowTaskOutcome,
};
use durable_workflow::{AvroValue, Result, Worker, WorkerInterceptor};

struct AuditLog;

impl WorkerInterceptor for AuditLog {
    fn execute_workflow_task<'a>(
        &'a self,
        context: &'a WorkflowTaskInterceptorContext,
        next: WorkflowTaskNext<'a>,
    ) -> InterceptorFuture<'a, Result<WorkflowTaskOutcome>> {
        Box::pin(async move {
            let outcome = next.run().await;
            match &outcome {
                // The commands are new for this task even when it replayed
                // history first. A retry of a failed task has attempt > 1.
                Ok(outcome) => tracing::info!(
                    workflow_id = context.workflow_id(),
                    task_id = context.task_id(),
                    attempt = context.attempt(),
                    commands = outcome.commands().len(),
                    "workflow task completed"
                ),
                Err(error) => tracing::warn!(%error, "workflow task failed"),
            }
            outcome
        })
    }

    fn execute_activity(
        &self,
        context: ActivityInterceptorContext,
        next: ActivityNext,
    ) -> InterceptorFuture<'_, Result<AvroValue>> {
        Box::pin(async move {
            let activity_type = context.activity_type().to_owned();
            let attempt = context.attempt();
            let result = next.run(context).await;
            tracing::info!(%activity_type, attempt, ok = result.is_ok(), "activity attempt");
            result
        })
    }
}

let worker = Worker::new(client, "orders").interceptor(AuditLog);
```

仓库中的 [`audit_interceptor` 示例](https://github.com/durable-workflow/sdk-rust/blob/main/examples/audit_interceptor.rs)针对自托管 Server 运行同一个拦截器。

| 钩子 | 包裹范围 | 上下文 | `next` |
| --- | --- | --- | --- |
| `execute_workflow_task` | 一个工作流任务，包括重放 | `WorkflowTaskInterceptorContext` | `next.run()` 返回只读的 `WorkflowTaskOutcome` |
| `execute_activity` | 一次活动或本地活动尝试 | `ActivityInterceptorContext` | `next.run(context)` 返回活动结果 |
| `execute_query_task` | 一个查询任务 | `QueryTaskInterceptorContext` | `next.run()` 返回查询结果或 `QueryTaskFailure` |
| `execute_update_validation_task` | 一个更新验证任务 | `UpdateValidationInterceptorContext` | `next.run()` 返回只读的 `UpdateValidationOutcome` |

上下文是只读的。它们携带 Worker ID、任务队列、命名空间以及任务标识：任务 ID、工作流 ID、运行 ID、工作流或活动类型、尝试次数；对于工作流任务，还包括历史长度、任务的追踪载体和重放状态。活动上下文还提供已解码的参数、该尝试是否为本地活动，以及处理器收到的 `ActivityContext`。更新验证上下文携带验证任务的 ID 和尝试次数、工作流 ID、运行 ID、工作流类型、更新名称以及追踪载体。

拦截器按注册顺序运行。最先注册的拦截器位于最外层：它在任务之前最先运行，在任务之后最后运行。每个钩子都必须调用 `next` 继续链；最内层的 `next` 运行 SDK 自身的处理逻辑。任务产生的错误会原样穿过每个拦截器向外传递，除非某个活动或查询拦截器有意处理它。活动拦截器可以通过 `context.with_args(..)` 修改参数并转换结果，活动和查询拦截器也可以不调用 `next` 直接作答。内置的 `ExecutionTelemetry` span 始终位于整个链的最外层。

工作流任务拦截器无法改变工作流记录的内容：

- `next.run()` 不接受输入，因此任务始终按收到的内容运行。
- Worker 准确提交工作流生成的命令。结果是这些命令的只读视图。
- 如果任务失败，即使拦截器返回 `Ok`，Worker 也会报告该失败。拦截器看到的是 `Error::WorkflowTaskFailed`，这是一个只读描述，提供 `.kind()`、`.message()` 和 `.debug()`；Worker 保留原始错误。
- 任务成功后拦截器返回错误，或未运行 `next` 就返回，会使工作流任务以 `Error::WorkflowTaskInterceptor` 失败。不会记录任何内容，Server 会重试该任务。工作流本身不会失败。
- 拦截器在每个工作流任务上运行。当任务在新的执行之前重新运行了之前任务已提交的命令时，`context.replay_state()` 为 `Replaying`；对于没有已提交历史的任务，则为 `Executing`。Worker 绝不会重新提交重放的命令，因此结果中的命令对该任务而言始终是新的：无论重放状态如何，都应审计每个成功的结果。
- 如果任务在拦截器观察到它之后失败，其重试可能重复同一个结果；`context.attempt()` 大于 1 表示重试，因此外部审计写入应保持幂等。

更新验证拦截器无法改变更新是否被接受：

- `next.run()` 不接受输入，因此验证器始终按收到的任务运行，Worker 发送验证器自身的批准或拒绝。结果是只读视图：`is_approved()`、`is_rejected()`、`is_worker_failure()`、`reason()` 和 `rejection()`。
- 拦截器返回错误、未运行 `next` 就返回或失败，或者中途丢弃验证，都会使 Worker 改为报告 `update_validation_worker_failed`。更新不会被接受，调用方使用相同请求 ID 重试时会再次询问验证器。

离线 `WorkflowEnvironment` 会运行在其包装的 Worker 上注册的活动拦截器。它没有工作流任务或查询任务，因此这些钩子不会在那里运行。完整的拦截器契约见 [Rust SDK README](https://github.com/durable-workflow/sdk-rust/blob/main/README.md#worker-interceptors)。

## Worker 任务并发 {#worker-task-concurrency}

以下有界执行通道需要 Rust SDK **4.3.1 或更高版本**。使用前检查 `Cargo.lock` 中的版本：上方的安装固定版本属于另一组已验证构件，可能选择较旧的 SDK。[已发布包验收](https://github.com/durable-workflow/sdk-rust/issues/107#issuecomment-6360719863)验证了三个配置槽位、释放槽位后第四次回调才被接纳，以及七个完成的工作流，其中包括已处理的活动失败。前述 Server 协议要求仍然适用。

`Worker::max_concurrent_workflow_tasks(...)` 和 `Worker::max_concurrent_activity_tasks(...)` 的默认值各为 **10**。`run()` 和 `run_until()` 为工作流与远程活动使用独立的有界通道。设为 **1** 可使该类任务串行执行。例如，在注册应用处理函数前配置现有客户端：

```rust
use durable_workflow::Worker;

let mut worker = Worker::new(client.clone(), "payments")
    .max_concurrent_workflow_tasks(1)
    .max_concurrent_activity_tasks(1);
```

注册工作流和活动处理函数后，照常启动 `run()` 或 `run_until()`。两个限制都设为一时，仍允许一个工作流任务与一个远程活动任务同时执行。查询保留独立轮询通道。Worker 克隆共享配置容量，包括同时调用 `run_once()`；克隆不会创建另一份独立配额。

心跳报告的可用容量以实际已领取任务为准，包括输入/历史加载、回调执行和结果确认。空长轮询保留可用容量。成功、失败、拒绝和取消都会释放本地槽位。内联本地活动占用其**工作流任务**槽位，不经过远程活动池，因此活动限制不会单独约束跨工作流的内联执行。

处理函数作为 Tokio async future 执行，必须让出执行权。阻塞工作应使用 `tokio::task::spawn_blocking` 或独立进程，并设置明确的取消和关闭边界。提高并发不会隔离 CPU，也不会使脱离管理的线程可取消。参见已安装 SDK 的 [Worker API](https://rust.durable-workflow.com/durable_workflow/struct.Worker.html)。

## 活动的位置参数 {#positional-activity-arguments}

活动接收有序参数列表。Rust 元组与 PHP 参数数组中的元素按位置一一对应。
下面两种调用都将订单 ID 和金额作为两个参数传递。

```rust
let receipt: String = context
    .activity_typed("orders.charge", ("order-42", 500_u64))
    .await?;
```

```php
$receipt = $context->activity('orders.charge', ['order-42', 500]);
```

在 Rust 活动中，使用 `Worker::register_typed_activity_args` 注册接收
`(String, u64)` 等元组的处理程序，即可读取两个参数。在 PHP 中，在活动
上下文之后声明这两个参数。

若唯一的参数本身是列表，Rust 使用 `(vec![12_u64, 34],)`，PHP 使用
`[[12, 34]]`。现有的 `Worker::register_typed_activity` API 可以用
`Vec<u64>` 接收该列表。使用位置参数 API 时，输入类型为 `(Vec<u64>,)`。

## 活动收到的重试预算 {#activity-retry-info}

Rust SDK **4.8.0 或更新版本**在服务模式活动处理函数中提供 `ActivityContext::retry_info()`。请检查 `Cargo.lock` 中实际安装的 crate：上方独立选择的安装版本可能更旧。返回的 `ActivityRetryInfo` 保留原始 `attempt_number()` 和收到的 `policy()` JSON，包括未知字段。这是本次调用的不可变快照，不受上下文中可变兼容字段影响。

使用 `attempt_limit()` 和 `is_last_configured_attempt()` 解释收到的预算：

| 收到的重试策略 | `ActivityAttemptLimit` | 配置的最后一次尝试 |
| --- | --- | --- |
| 含正整数 `max_attempts: n` 的对象 | `Bounded(n)`，包括首次尝试 | 原始尝试编号达到或超过 `n` 时为 `Some(true)`，否则为 `Some(false)` |
| 含 `max_attempts: null` 的对象 | `Unlimited` | `Some(false)` |
| 策略省略、根 null、字段缺失或无效上限 | `Unknown` | `None` |

对于无效的零尝试编号，辅助方法也返回 `None`。运行时的调度默认值不能证明收到的元数据：已发布 Server 2.11.0 的未编写策略对照会省略快照，因此报告 `Unknown`，而非推断为 `Bounded(1)`。`policy()` 区分策略省略与收到 JSON null，但不会将任一情况视为无限重试。 [正常安装验收](https://github.com/durable-workflow/sdk-rust/issues/135#issuecomment-6366200791)包含此对照和下方示例。

若要在配置的最后一次尝试中选择回退或记录应用告警，请在现有 Worker 上注册处理函数：

```rust
use durable_workflow::{json, Worker};

pub fn register_charge(worker: &mut Worker) {
    worker.register_activity("charge", |ctx, _| async move {
        let retry = ctx.retry_info();
        if retry.is_last_configured_attempt() == Some(true) {
            // Select a final-attempt fallback or record an application alert.
        }
        Ok(json!({"attempt": retry.attempt_number()}))
    });
}
```

`Some(false)` 不保证还有下一次执行。不可重试失败、取消、工作流关闭或期限耗尽都可能在用完配置预算前结束工作。该辅助方法不会改变重试准入，也不会额外延长期限。

本地活动和直接调用 `testing::WorkflowEnvironment::run_activity` 没有收到的 Server 快照，会报告未知策略。新的 `run_workflow` 测试公开其生成历史中记录的模型快照。这些测试语义不能证明已部署 Server 会发送策略。参见 [ActivityRetryInfo](https://rust.durable-workflow.com/durable_workflow/struct.ActivityRetryInfo.html) 和 [ActivityAttemptLimit](https://rust.durable-workflow.com/durable_workflow/enum.ActivityAttemptLimit.html)。

## 稳定的活动标识与外部操作幂等性 {#activity-identity}

Rust SDK **4.9.0 或更新版本**通过 `ActivityContext` 提供最初收到的标识。请检查 `Cargo.lock` 中实际安装的 crate；上方独立选择的安装版本可能更旧。这些方法返回从原始 claim 保存的不可变 `Option<&str>`，也适用于 worker session 活动。

| 方法 | 标识及用途 |
| --- | --- |
| `activity_execution_id()` | 跨重试保持同一逻辑活动执行的标识；用于外部操作去重。 |
| `workflow_id()` | 所属工作流的**实例** ID；用于业务关联。 |
| `run_id()` | 所属工作流的 **run** ID；用于关联这一次运行。 |

为特定操作生成键，并传给支持幂等性的外部 API 或持久化副作用账本。此处理函数只生成键，不执行扣款，也不实现外部去重。如果缺少活动标识，它会在任何副作用发生前拒绝；应用也可以显式提供自己的稳定业务键。

```rust
use durable_workflow::{json, ActivityError, Worker};

pub fn register_charge(worker: &mut Worker) {
    worker.register_activity("charge", |ctx, _| async move {
        let execution_id = ctx.activity_execution_id().ok_or_else(|| {
            ActivityError::new("MissingActivityIdentity", "Server activity identity is required")
                .non_retryable(true)
        })?;
        // Pass this key to an idempotent downstream API or durable effect ledger.
        let key = format!("payments:charge:{execution_id}");
        Ok(json!({
            "idempotency_key": key,
            "workflow_id": ctx.workflow_id(),
            "run_id": ctx.run_id(),
        }))
    });
}
```

旧 Server 省略这些字段时，它们保持为 `None`。不要用每次尝试的 task ID、attempt ID 或尝试次数代替缺失的逻辑活动 ID，否则重试时键会改变。内联本地活动可以收到真实的父工作流/run ID，但在 Server 记录其命令前，没有 Server 活动执行 ID。不使用 Server 的活动测试也没有收到的 claim 标识。

只有外部系统遵守此键时，稳定键才能用于防止重复副作用。[重试策略](./activity-options.md#default-attempts)仍可能让活动再次运行；此 API 不会使外部操作恰好一次，不会恢复 heartbeat 进度，也不提供可恢复的活动检查点。

请参阅 [ActivityContext 标识方法](https://rust.durable-workflow.com/durable_workflow/struct.ActivityContext.html#method.activity_execution_id)及包含 ordinary/cooperative、本地和 worker-session 验证的[正常安装 4.9.0 记录](https://github.com/durable-workflow/sdk-rust/issues/139#issuecomment-6367230500)。共享幂等性契约见[执行保证](../constraints/execution-guarantees.md#service-activity-identity)。

## 有界失败报告 {#bounded-failure-reports}

这些报告上限要求**实际安装 Rust SDK 4.10.1 或更新版本**。应检查 worker 的 `Cargo.lock`；新 client 或源码 checkout 不会更新旧 worker。限制针对发出的失败报告，不针对收到的历史或其他业务 payload。

| 字段或 envelope | 最大值 |
| --- | --- |
| 包含标记的 UTF-8 message | 62 KiB |
| 受支持的 stack | 128 KiB |
| 可选 details、diagnostics、metadata 合计序列化结果 | 64 KiB |
| 完整编码后的失败请求 body | 1 MiB |

有效 message 上限从原64 KiB预算中预留2 KiB，供已发布 Server 的 timeline 前缀使用。JSON 转义、截断标记、claim 标识和所有其他字段均计入编码后的 body。已知更低的传输上限可进一步降低这些最大值。小报告保留原始内容。

过大的文本带可见标记。schema 支持时，已有 `diagnostics.sdk_failure_truncation` 记录原始字节数和省略字段。没有 diagnostics 的 workflow/query-task schema 及普通命令 message 将这些统计放在 message 标记中。Avro details 保持为完整有效 envelope/runtime reference，或整体省略并标记，不会把 base64 切成损坏值。

原异常 type、retry 决定和必需 claim 标识保持不变。低层 consumer 可使用已发布 failure schema 及 `Client::fail_activity_task_with_failure`、`Client::fail_workflow_task_with_failure`。必需数据放不下时，`Error::FailureReporting` 显式拒绝；它不决定应用的重试结果，也不伪造更短的标识。

本地失败在 workflow 代码观察前受到限制，包括已发布 Server 的空白/NUL 规范化。最终请求检查不重写已经观察到的本地 message 或其他业务 payload；这些固定输入放不下时，报告会被拒绝。

这些 SDK 限制不能证明 Core 派生 summary 存储已修复、其他 SDK 已交付或 Server 镜像已采用。旧 worker 仍可能无法报告过大的失败。请参阅[已发布源码策略](https://github.com/durable-workflow/sdk-rust/blob/dd58dd146f1337c3be24ad18fe65e3bb31d78b58/README.md#failure-report-limits)和[共享失败指南](../failures-and-recovery.md#rust-failure-report-limits)。

## 活动失败原因 {#activity-failure-causes}

Rust SDK **5.13.0** 及更高版本可以用一条可移植原因链报告活动失败的原因。把 `FailureCause` 值放进活动所报告的 `ActivityError` 之下的 source 链中，直接原因在前：

```rust
use durable_workflow::{ActivityError, Error, FailureCause};

fn ledger_failure() -> Error {
    ActivityError::new("ledger.limit_exceeded", "The ledger limit was exceeded")
        .with_source(
            FailureCause::new("ledger.storage_busy", "Storage busy")
                .with_source(FailureCause::new("ledger.connection_reset", "Connection reset")),
        )
        .into()
}
```

工作流代码使用 `ActivityFailure::causes()` 读取它们，该方法返回带有 `failure_type` 和 `message` 的 `ActivityFailureCause` 值：

```rust
match ctx.activity("ledger.post", json!([entry])).await {
    Err(Error::ActivityFailed(failure)) => {
        for cause in failure.causes() {
            tracing::info!(cause_type = cause.failure_type, message = cause.message, "activity failure cause");
        }
    }
    other => { /* handle the result or another error */ }
}
```

只有当 worker 的注册响应通告了 `activity_failure_cause_chain` 能力时，worker 才会发送原因。这需要启用 `DW_ACTIVITY_FAILURE_CAUSES_ENABLED=true` 的原生 Server 3.54.0 或更高版本。本地活动从不发送原因。列表在第一个不是 `FailureCause` 的环节处结束，也在第一个超出通告限制的原因处结束。字符串从不被修剪或截断。如果 Server 拒绝该列表，worker 会记录拒绝（不含原因文本），并不带原因再报告一次同一个失败。原因从不改变所报告的类型、详情、`non_retryable` 标志或重试决定。

工作流 worker 会注册 `activity_failure_cause_chain_reader`。请在开启 Server 设置之前升级它们。保留原因的运行只能以可移植信封导出：`Client::export_portable_workflow_history(workflow_id, run_id, signing_key)` 会请求并校验它，`WorkflowHistory::from_portable_export` 会重放它。对于这样的运行，`Client::export_workflow_history` 会收到 `409 history_export_portable_envelope_required`。 推出顺序请参阅[活动失败原因链](../failures-and-recovery.md#activity-failure-cause-chains)。

## 活动重试退避 {#activity-retry-backoff}

从 Native Server 3.35.0 开始，未设置 start-to-close、schedule-to-close 或心跳超时的新远程活动，每次尝试的默认期限为一小时。请参阅[命名空间设置和期限规则](./activity-options.md#default-remote-activity-deadline)。没有重试策略时，活动只有[一次尝试](./activity-options.md#default-attempts)。

`ActivityRetryPolicy::new(max_attempts)` 计算包括首次尝试在内的总尝试次数。
对于 `exponential_backoff(initial, coefficient, maximum_interval)`，传入 `None`
表示不设置间隔上限。请传入 `Some(maximum)` 来显式限制间隔。默认策略仍为一次尝试
和空的退避列表。

总共九次尝试、初始延迟一秒、系数为二并传入 `None` 时，八次重试编码的延迟为
`1, 2, 4, 8, 16, 32, 64, 128` 秒。有限的尝试次数预算和原始 schedule-to-close
期限（如果已配置）仍然约束重试。算术溢出或超出协议范围会在验证时返回
`ActivityOptionsErrorKind::BackoffOverflow`。

重放保留完整的已记录延迟列表，并将它和其他已知策略字段进行精确比较。仅更改最大值时，
只要编码后的列表保持相同，就仍然兼容。如果最大值改变了列表，即使改变的条目未曾使用，
也是策略变更。为该示例添加 60 秒上限会改变其列表，可能以
`activity_retry_policy_mismatch` 拒绝重放。

请参阅 [Rust 重试策略示例](https://github.com/durable-workflow/sdk-rust/blob/7325699d7f09e57293d66169541d26efdd484f82/README.md#activity-retry-policies)
和已发布的 [ActivityRetryPolicy API](https://rust.durable-workflow.com/durable_workflow/struct.ActivityRetryPolicy.html#method.exponential_backoff)。

## 本地活动 {#local-activities}

Rust SDK 3.1.0 在配置了 `Worker::local_activities(true)` 的 Worker 上增加内联本地执行。使用普通活动注册方法注册回调，然后使用工作流上下文的本地活动方法。重试和超时配置见[可运行示例](https://github.com/durable-workflow/sdk-rust/blob/3.1.0/examples/local_activities.rs)及 [LocalActivityOptions 参考](https://rust.durable-workflow.com/durable_workflow/struct.LocalActivityOptions.html)。

Server 记录终态结果以供冷重放。Worker 丢失后，未提交的本地副作用可能再次执行，必须具有幂等性。异步回调必须让出执行权给 Tokio。阻塞工作需要独立进程监督。内联本地执行和已准备的协作式本地监督使用独立 Worker 配置。

## Worker 会话 {#worker-sessions}

启用 `Worker::worker_sessions(true)`，并用 `capabilities(...)` 声明 Worker 满足的要求。使用 `in_worker_session(WorkerSessionOptions::new(session_id))` 路由远程活动。活动上下文通过 `worker_session()` 提供共享句柄。Worker 注册后，显式句柄支持 `create()`、`renew()` 和 `close(reason)`。

使用 `max_concurrent_worker_sessions(...)` 限制 Worker 会话数，用 `max_concurrent_activities(...)` 限制会话活动并发数。显式续租空闲句柄。活动心跳也会续租持有者租约，同时保留原始绝对 TTL。异步回调让出执行权给 Tokio 后，如果本地观察到租约或 TTL 到期，就会被丢弃，无需依赖应用心跳。

会话资源存在于持有者进程中。替代进程必须重建它们，中断的外部副作用需要幂等性和尝试隔离。已提交结果重放时不重新运行回调。优雅关闭会先关闭持有的会话，再注销。本地活动不能使用会话路由。

会话支持始于 Rust SDK 3.2.0。请使用 Server 2.5.1 或更新版本。[可运行示例](https://github.com/durable-workflow/sdk-rust/blob/3.2.0/examples/worker_sessions.rs) 在两个类型化活动之间复用进程内缓存，并输出其代次。配置和生命周期方法见 [WorkerSessionOptions](https://rust.durable-workflow.com/durable_workflow/struct.WorkerSessionOptions.html) 和 [WorkerSession](https://rust.durable-workflow.com/durable_workflow/struct.WorkerSession.html)。

## 有界粘性执行 {#bounded-sticky-execution}

启用 `Worker::sticky_cache(StickyCacheOptions::new(capacity))`，保留不可变的编码历史以供后续重放。缓存默认禁用。设置 `max_history_bytes(...)` 和 `ttl(...)` 限制保留历史及生命周期。为解码和重放预留额外内存。

缓存使用工作流、运行和构建标识。Worker 替换、过期、驱逐或无效历史游标都会回退到完整持久历史。终态工作流和停止的 Worker 丢弃其缓存条目。工作流代码必须能在空缓存下正确重放。

支持始于 Rust SDK 3.4.0 及已通过资格验证的 Server 基线。参见[配置参考](https://rust.durable-workflow.com/durable_workflow/struct.StickyCacheOptions.html)、[可运行示例](https://github.com/durable-workflow/sdk-rust/blob/3.4.0/examples/sticky_execution.rs)和[可移植 Worker 亲和性指南](./portable-worker-affinity.md)。

## 准备已发布的仓库示例 {#prepare-the-released-repository-example}

为获得可重复的源码练习，请获取已验证组合记录的精确 crate 源码。下方值由该机器可读权威数据生成。示例目录是绝对路径，因此下一步可以直接进入：

<!-- docs-example id="rust.sdk.repository-source" -->
```bash
export DURABLE_WORKFLOW_RUST_VERSION=%%artifact.rustSdkVersion%%
export DURABLE_WORKFLOW_RUST_EXAMPLE_DIR="$PWD/durable-workflow-rust-${DURABLE_WORKFLOW_RUST_VERSION}"
git clone --depth 1 --single-branch --branch "$DURABLE_WORKFLOW_RUST_VERSION" \
  https://github.com/durable-workflow/sdk-rust.git "$DURABLE_WORKFLOW_RUST_EXAMPLE_DIR"
```

## 使用自托管 Server 运行组合示例 {#run-the-combined-example-with-self-hosted-server}

未经修改的 `hello_world` 示例接受一个令牌，用于连接认证策略允许同一凭据发送工作流命令和轮询工作的自托管 Durable Workflow Server：

<!-- docs-example id="rust.sdk.self-hosted" -->
```bash
cd "$DURABLE_WORKFLOW_RUST_EXAMPLE_DIR"
DURABLE_WORKFLOW_SERVER_URL=http://localhost:8080 \
DURABLE_WORKFLOW_AUTH_TOKEN=dev-token \
cargo run --example hello_world
```

## 使用 Server 强制执行的工作流超时启动 {#start-with-server-enforced-workflow-timeouts}

Rust SDK 提供 `WorkflowStartOptions` 和 `Client::start_workflow_with_options`，用于设置即使启动进程退出后也由 Server 强制执行的工作流截止时间。执行超时覆盖整个工作流实例，包括继续为新运行；运行超时只覆盖单次运行，并在新运行开始时重新计算。

<!-- docs-example id="rust.workflow-start-timeouts" -->
```rust
use durable_workflow::{json, Client, Result, WorkflowStartOptions};

async fn start(client: &Client) -> Result<()> {
    let handle = client.start_workflow_with_options(
        "orders.await-payment",
        "orders",
        "order-42",
        WorkflowStartOptions::new()
            .execution_timeout_seconds(300)
            .run_timeout_seconds(30),
        json!([{"order_id": "order-42"}]),
    ).await?;

    println!("workflow={} run={:?}", handle.workflow_id, handle.run_id);
    Ok(())
}
```

`Client::start_workflow` 默认不设置这两个超时。若要指定截止时间，请使用整数秒。传入 `0` 可清除对应设置。同时设置二者时，运行超时不能超过执行超时。SDK 会在请求中省略未设置的超时，服务器会应用命名空间策略。若无适用的限制，则该超时没有期限。截止时间和继续为新运行的行为见[超时](/docs/features/timeouts)。

`WorkflowStartOptions` 还可以通过 `.memo(key, value)` 设置新运行的 memo，并通过 `.search_attributes(update)` 使用带类型的 `SearchAttributeUpdate` 设置其搜索属性。二者仅在有条目时才会发送，因此描述或可见性查询在运行的第一个工作流任务之前就能看到它们。`Client::signal_with_start` 通过 `SignalWithStartOptions.start` 接收它们。删除搜索属性在启动时没有意义，会在发送任何内容之前被拒绝。返回已有打开运行的启动会保留该运行的 memo 和搜索属性。

这些是工作流策略，不是 HTTP 或结果轮询超时。尤其是 `WorkflowResultOptions::timeout` 仅停止本地 `result()` 调用等待。它不会关闭、取消或以其他方式更改工作流运行。调用方可以检查返回标识并再次等待。通过 `WorkflowStartOptions` 配置的执行或运行截止时间是持久 Server 状态；到期时，Server 以终态 `timed_out` 结果关闭运行。

## 确定性并行组 {#deterministic-parallel-groups}

`WorkflowContext::parallel` 及其 `join` 别名组合活动、子工作流、定时器、混合组和嵌套组，不增加新的 Server 命令。`ParallelOperation` 的构造函数延迟每个叶子操作，直到知道完整树结构：

```rust
use durable_workflow::{json, ChildWorkflowOptions, ParallelOperation};
use std::time::Duration;

let results = ctx.parallel(vec![
    ParallelOperation::activity("load-profile", json!(["customer-42"])),
    ParallelOperation::group(vec![
        ParallelOperation::child_workflow(
            "quote-shipping",
            ChildWorkflowOptions::new("shipping-workers"),
            json!(["customer-42"]),
        ),
        ParallelOperation::timer(Duration::from_secs(1)),
    ]),
]).await?;
```

每个叶子都携带共享的稳定组标识及完整的从外到内路径。成功结果保留嵌套输入结构和顺序。`Error::ParallelFailed` 保留类型化叶子原因、确定性成员路径、组路径及已完成同级成员。待处理及已完成历史重放时不会重新调度；完全重复和迟到完成不会改变选定的位置结果。

## 持久首次完成选择 {#durable-first-completion-selection}

`WorkflowContext::select` 和 `select_keyed` 一起启动两个成员，例如活动、子工作流、定时器、信号、条件等待或一组子工作流，然后从运行时记录的胜出项处恢复。Native Server 只接纳它在 `selection_member_pairs` 中列出的组合，并以 `development_selection_shape_unqualified` 拒绝其他形态；参见[选择组合](../features/concurrency.md#selection-pairs)：

```rust
use durable_workflow::{json, ParallelOperation, SelectionKey};
use std::time::Duration;

let selected = ctx.select_keyed(vec![
    ("resolver", ParallelOperation::activity("resolve-request", json!([request_id]))),
    ("deadline", ParallelOperation::timer(Duration::from_secs(2))),
]).await?;

if selected.key == SelectionKey::Name("deadline".to_string()) {
    if let Some(resolver) = selected.handle(&SelectionKey::Name("resolver".to_string())) {
        resolver.cancel().await?;
    }
}
```

`SelectionResult` 保留稳定键/索引、操作种类和标识、类型化值或失败，以及每个成员的 `DurableOperationHandle`。未胜出操作继续运行，除非工作流代码随后等待 `handle.await_result()` 或等待 `handle.cancel()`。取消 future 解析为 unit；只有已提交的 `SelectionOperationCancelled` 历史证明取消胜出。重放会越过未有对应记录的请求；先提交完成时，`await_result()` 仍返回该完成结果。重启和重放消费持久化的胜出项；后续或重复终态事件不能更改它。

## 服务操作 {#service-operations}

从版本 4.0.0 起，`ctx.call_nexus_service_with_options` 调用某个命名空间在服务目录（Nexus）中发布的操作，`ctx.call_nexus_service` 则调用工作流自身命名空间中的操作。如何发布操作请参见[跨命名空间服务调用](./service-operations.md)。重放会返回已记录的结果，而不会再次调用：

```rust
use durable_workflow::{NexusServiceOptions, Value, WorkflowContext};

async fn bill(ctx: WorkflowContext, order: Value) -> durable_workflow::Result<Value> {
    let mut options = NexusServiceOptions::new();
    options.target_namespace = Some("billing".into());
    let reply = ctx
        .call_nexus_service_with_options("billing", "invoices", "create", options, order)
        .await?;
    reply.result.deserialize()
}
```

调用失败时返回 `Error::NexusOperationFailed`，其 `status`、`exception_type` 和 `message` 描述失败情况，`service_call_id` 标识该次调用。

调用默认等待结果。将 `options.wait_for` 设为 `NexusWaitFor::Accepted` 后，调用一经接纳即返回，其后续结果不会传达给工作流。在不运行服务调用的 Server 上，它返回 `Error::ServiceOperationsUnavailable`，且不发送任何内容。

## Saga 补偿 {#saga-compensation}

仅在相应正向活动完成后注册补偿，再将正向结果传给 `Saga::finish`：

```rust
let mut saga = ctx.saga();
let outcome = async {
    let flight = ctx.activity("trip.reserve-flight", json!([])).await?;
    saga.add_compensation("trip.cancel-flight", json!([flight]))?;

    let hotel = ctx.activity("trip.reserve-hotel", json!([])).await?;
    saga.add_compensation("trip.cancel-hotel", json!([hotel]))?;

    ctx.activity("trip.charge", json!([])).await?;
    Ok(json!({"status": "booked"}))
}.await;

saga.finish(outcome).await
```

已处理的失败使用现有活动命令，按注册顺序逆序执行，每次一个补偿。补偿在首次失败时停止。`Error::SagaCompensationFailed` 在重启和重放期间保留两个类型化错误、补偿活动类型及其注册顺序。终态 `cancel_workflow` 不会恢复工作流代码执行补偿。

## 确定性副作用与版本标记 {#deterministic-side-effects-and-version-markers}

Rust SDK 使用 `WorkflowContext::side_effect` 记录小型非确定性值，并使用 `WorkflowContext::uuid_v4` 派生确定性 UUIDv4 值。冷重放解码已记录值，不再次调用回调；标记顺序变化、缺失、重复或编解码器不兼容时返回类型化 `Error::NonDeterministicReplay`。

使用 `WorkflowContext::get_version(change_id, min_supported, max_supported)`，在发布期间保持新旧工作流分支重放兼容。新运行记录 `max_supported`；现有运行复用持久标记。`patched(change_id)` 提供布尔形式的发布控制；旧分支排空后，`deprecate_patch(change_id)` 保留标记。共享持久语义见[副作用](/docs/features/side-effects/)和[版本管理](/docs/features/versioning/)。提高 `min_supported` 或删除 `patched()` 分支之前，使用[版本使用检查](/docs/features/versioning/#check-version-usage)找出仍依赖它的未关闭运行；自 6.8.0 起，`Client::workflow_version_usage(VersionUsageOptions::new(workflow_type, change_id, min_version))` 可以读取该信息，每次调用读取一页。Rust SDK 记录的标记与其他 SDK 的标记按相同方式分类。

## 感知重放的 workflow 日志 {#workflow-logging}

Rust SDK 4.17.0 添加 `ctx.logger().info("message")`，用于 workflow 代码中的观测。它通过应用已有的 `tracing` subscriber 发送事件，使用 target `durable_workflow::workflow`，以及由 SDK 绑定的不可变字段 `namespace`、`workflow_instance_id` 和 `workflow_run_id`。请配置主机 subscriber；SDK 不安装全局 subscriber。

worker 重建 workflow 历史时，普通日志调用会再次执行。workflow logger 在已提交前缀、query/offline 和已完成历史的重放期间保持静默，包括 worker 冷替换后；在活动调用之外也保持静默。它只能在前缀之后的新执行中、且有完整绑定的 run identity 时发送日志。`ctx.replay_state()` 观测已消费历史的实时边界，而不是 task 开始时固定的布尔值：

| `WorkflowReplayState` | 观测 |
| --- | --- |
| `Replaying` | 正在重建已提交历史或 query；抑制 workflow 日志。 |
| `Executing` | 已提交前缀之后的新执行；未提交 task 的重试可能重复日志。 |
| `Unavailable` | 在本次 workflow 调用之外，或无法安全读取状态；抑制日志。 |

持久命令顺序应独立于该观测状态及日志投递。未提交尝试的日志可能在崩溃或 retry 后重复，因此 logger 不是 exactly-once outbox。应用 handler 应有界且非阻塞，例如使用应用自行管理的日志队列。会展开栈的 subscriber panic 与 workflow 结果隔离；进程 abort 和阻塞 handler 仍由应用负责。

参见[已发布日志指南](https://github.com/durable-workflow/sdk-rust/blob/4.17.0/README.md#workflow-logging)、[WorkflowLogger API](https://rust.durable-workflow.com/durable_workflow/struct.WorkflowLogger.html) 和 [WorkflowReplayState API](https://rust.durable-workflow.com/durable_workflow/enum.WorkflowReplayState.html)。[registry lifecycle/deadline 控制](https://github.com/durable-workflow/sdk-rust/pull/269#issuecomment-6868388853)与[四进程日志验收](https://github.com/durable-workflow/sdk-rust/pull/269#issuecomment-6868494262)记录于明确指定的 native Server 3.10.0 linux/amd64 组合。其他 binding 以及更广泛的 replay/producer 验收各自保留范围。

## 对重放安全的工作流时间 {#replay-safe-workflow-time}

`WorkflowContext::replay_now()` 以 `Result<DateTime<Utc>>` 返回对重放安全的
UTC 业务时间。在普通入口处，它是任务 `replay_clock`（Server 3.6.0 及更高版本）
中的运行开始时间（对重新驱动的后继运行而言，是原始运行的开始时间）。在每个受支持的已消费持久步骤（活动、定时器、子工作流、
经过验证的组）之后，它是该步骤的记录时间。标记为使用 v1 解析时钟的条件等待
在被信号满足时，返回其记录的解析时刻（Rust SDK 5.1.0 及更高版本，并搭配原生
Server 3.34.0 或 Workflow 2.48.0）。其他任何已满足的条件等待都会保留之前的值，
超时的条件等待返回其超时定时器的记录时间（Rust SDK 4.31.0 及更高版本）。参见
[条件等待](./python.md#condition-wait-clock)。已满足的信号等待也会保留之前的值
（Rust SDK 4.32.0 及更高版本），因为 Server 只有在恢复执行的工作流任务完成时才记录
`SignalApplied`。更早的版本会重放 `SignalApplied` 的时间，而它们的首次执行无法读取
该时间。在持久步骤之间重复
读取会返回同一个值，每次重放都会返回相同的值。在 `select()` 或 `select_keyed()` 之后，时钟返回已记录的选择决定时间（Rust SDK 4.29.0 及更高版本），即使落选成员稍后才完成也是如此。请按流偏移量、发件箱序列或工作流本地计数器排列发出的事件，而不要按此时间戳排序。

当 SDK 无法证明时间时，它返回 `Error::ReplayClockUnavailable`。这包括内联和本地
操作（副作用、版本标记、本地活动、备忘录），在 Core 为其定义持久化时间之前，
它们保持不可用。紧接在这类步骤之后的时钟读取在不同运行器之间或混合集群中不可
移植；参见[内联步骤之后的时钟读取不可移植](./python.md#inline-step-clock-reads)。
离线重放可通过 `WorkflowHistory::replay_clock(carrier)` 提供
载体。完整列表、查询和验证规则、发布状态以及升级说明，请参见
[跨 SDK 的时钟语义](./python.md#advancing-replay-clock)。

## Rust 确定性规则 {#rust-determinism-rules}

对于已记录的输入和历史，重放必须按相同顺序生成相同的持久命令。Rust 常规集合、时钟和并发原语不会自动保持这一约定：

| 工作流代码中的模式 | 持久替代方式 |
| --- | --- |
| 遍历 `HashMap` 时调度 | 先对键排序，或使用 `BTreeMap`。 |
| 读取系统时钟、`thread_rng` 或新 UUID | 业务时间使用 `ctx.replay_now()`；其他值用 `ctx.side_effect(...)` 记录，或使用活动。 |
| `tokio::time::sleep` 或 `std::thread::sleep` | `ctx.sleep(...)` 或 `ctx.start_timer(...)`。 |
| `tokio::select!` 或普通 future 竞争 | `ctx.select(...)` 或 `ctx.select_keyed(...)`。 |
| 未跟踪的并发持久调用 | 使用输入顺序稳定的 `ctx.parallel(...)`。 |
| 网络、文件系统或可变外部 I/O | 已注册的活动。 |
| 部署时更改既有命令顺序 | 使用稳定的 `ctx.get_version(...)` 分支，并用记录的历史测试。 |

活动的外部副作用仍需幂等；确定性不会让重复付款或文件写入变得安全。参见[幂等与确定性](../constraints/idempotent-vs-deterministic.md)。

## 离线测试与重放 {#offline-testing-and-replay}

这些 API 需要 Rust SDK **4.5.0 或更新版本**。请检查 `Cargo.lock`：上方独立的安装组合可能选择没有这些 API 的旧 crate。[4.5.0 常规安装验证](https://github.com/durable-workflow/sdk-rust/issues/105#issuecomment-6362112580)确认了十二项无需 Server 的检查、本编译示例和真实 Server 2.11.0 的导出/重放。它不会提升当前选择的 Server/SDK 组合。

### 活动与工作流单元测试 {#rust-activity-workflow-tests}

`testing::WorkflowEnvironment` 在当前进程执行已注册的工作流和活动。通过 `from_worker(worker)` 复用应用注册，或直接注册回调；`worker_mut()` 提供常规类型化注册 API。Mock 必须显式指定：真实活动回调会执行自己的代码，因此应主动替换外部副作用。

已验证方案使用 `durable-workflow = "=4.5.0"`、启用 `macros`、`rt-multi-thread` 和 `time` 的 Tokio，以及供下方导出辅助函数使用的 `serde_json = "1"`。把发布示例保存为 `examples/workflow_testing.rs`，执行 `cargo run --example workflow_testing`：

```rust
//! Run with `cargo run --example workflow_testing`; no Server is required.
use durable_workflow::{
    json,
    testing::{WorkflowEnvironment, WorkflowHistory},
    Result,
};

#[tokio::main]
async fn main() -> Result<()> {
    let mut env = WorkflowEnvironment::new()?;
    env.register_activity("greet", |_, args| async move {
        Ok(json!(format!(
            "Hello, {}!",
            args[0].as_str().unwrap_or("friend")
        )))
    });
    env.register_workflow("hello", |ctx, args| async move {
        ctx.activity("greet", args).await
    });

    // An activity unit test executes the real callback and argument adapters.
    assert_eq!(
        env.run_activity("greet", "Ada").await?,
        json!("Hello, Ada!")
    );
    // A workflow unit test may replace activity callbacks explicitly.
    env.mock_activity("greet", |_, args| async move {
        Ok(json!({"greeting_for":args[0]}))
    });
    assert_eq!(
        env.run_workflow("hello", "Ada").await?,
        json!({"greeting_for":"Ada"})
    );

    // Replay executes the same registered workflow without running activities.
    // In a deployment test, read the JSON produced by dw workflow:history-export
    // or Client::export_workflow_history instead of this captured test history.
    let history = WorkflowHistory::from_export(env.last_history().unwrap().export())?;
    assert!(env.replay(&history)?.completed);
    println!("activity, workflow and offline replay passed");
    Ok(())
}
```

直接调用 `run_activity` 执行一次尝试。在 `run_workflow` 内，已记录的重试策略会在终态失败交给工作流代码之前应用。真实或模拟的远程/本地活动失败使用类型化的 `Error::ActivityFailed`，包含异常类型、尝试编号和不可重试标记；未捕获的工作流错误保留原始 Rust 变体。心跳在本地收集。若 JSON 无法保留原始 Avro 值，应使用 `*_avro_value` 变体。

### 重放导出的运行 {#rust-replay-export}

注册候选工作流，再加载 `dw workflow:history-export` 或 `Client::export_workflow_history(workflow_id, run_id).await?` 生成的自包含 JSON 包。把此辅助函数加入上方示例；它复用那些导入，并期望已完成的测试运行：

```rust
fn replay(env: WorkflowEnvironment) -> std::result::Result<(), Box<dyn std::error::Error>> {
let export = serde_json::from_slice(&std::fs::read("workflow-history.json")?)?;
let history = WorkflowHistory::from_export(export)?;
let report = env.replay(&history)?;
assert!(report.completed); // A running snapshot can remain durably pending.
Ok(())
}
```

对于原始历史，应合并**所有分页**，使用 `WorkflowHistory::from_history("hello", original_input, response)`，并在缺失时提供原始任务队列。保留原始输入和已记录结果；被裁剪/隐藏的载荷、未解析的外部引用以及剩余分页令牌会被拒绝。SDK 导出辅助函数会在下载时解析载荷引用。重放本身不会联系 Server，也不会执行活动回调。

重放使用 Worker 的解码、副作用、版本标记和已记录 select 结果处理路径。更改或重排命令会返回 `Error::NonDeterministicReplay(ReplayFailure)`，包含 `sequence`、`expected`、`actual`；已安装包的真实导出检查在序列 3 发现更改的活动。超出快照的新命令也会失败。未结束的快照可能显示持久等待的历史前缀，而不是完成：应断言预期结果，并用新的进程内执行与集成测试覆盖新分支。参见[已发布重放检查](https://github.com/durable-workflow/sdk-rust/blob/4.5.0/tests/workflow_testing.rs)。

### 执行限制 {#rust-test-execution-limits}

定时器和重试等待会被跳过。并行回调按命令顺序执行，因此此环境不能测试调度竞争或性能。它不模拟队列、租约或部署行为。活动回调必须让出执行权；`max_steps(n)` 限制持久执行轮次、命令和尝试次数（默认 10,000），而 `tokio::time::timeout` 可限制异步回调时间。

活动超时模拟、**新的 select 竞争**、信号、子工作流、服务、会话、continue-as-new 和取消需要集成测试；不支持的命令返回 `Error::Testing`。已有记录中的 select 胜出者可以重放，但新的 select 竞争不会被模拟。应保留真实运行时测试来验证这些边界。参见[测试 API](https://rust.durable-workflow.com/durable_workflow/testing/index.html)和[已发布执行约定](https://github.com/durable-workflow/sdk-rust/blob/4.5.0/README.md#testing-without-a-server)。

## 入口兼容性与恢复 {#entry-compatibility-and-recovery}

**已发布支持。** Rust SDK 3.5.6 引入了下述入口保护，Server 2.9.9 提供了配套的路由和恢复支持。这些是相应功能的最低支持版本；请安装当前稳定版本以获取安全修复。

`Worker::register_typed_workflow` 和类型化有状态适配器会先反序列化已记录输入，再调用应用处理器或其状态工厂。输入结构不兼容时，会报告任务失败类型 `WorkflowEntryArgumentsMismatch` 和原因 `workflow_entry_arguments_mismatch`，不会提交 `fail_workflow`。SDK 对工作流输入产生的本地错误为 `Error::HandlerType`，包含工作流和预期 Rust 类型，而不是已记录值。原始工作流处理器不会获得新的 Rust 签名检查。成功进入的应用处理器返回的错误仍是普通工作流失败，即使其文本看起来像入口诊断也不例外。

托管 Worker 会自动声明 `workflow_entry_arguments_validation`。经过验证的 Server 会将失败任务保留为重放受阻状态，并让原运行保持非终态。较旧的运行时可能重试任务，因此仅 SDK 本身不能确立完整恢复契约。

使用 `Client::describe_workflow_run(workflow_id, run_id)` 检查原运行，通过指定运行的调试端点查看任务原因。恢复兼容的输入解码和代码之后，再按照[恢复流程](../failures-and-recovery.md#service-entry-recovery)调用 `Client::repair_workflow_run(workflow_id, run_id)`。它返回 `repair_dispatched` 或 `repair_not_needed`，并以 `historical_run_command_rejected` 拒绝不再是当前运行的运行。保留原输入、历史、命名空间、队列、构建和截止时间；在兼容处理器内部对持久命令变更进行版本分支，并验证冷重放。请参阅[定义路由](./worker-compatibility-routing.md#definition-fingerprint-evolution)。

## 取消、终止及处理终态结果 {#cancel-terminate-and-handle-terminal-outcomes}

服务模式的 `cancel_workflow` 和 `terminate_workflow` 都立即关闭运行。两者记录不同终态结果，但都不会要求工作流代码执行清理。需要有时限的工作流清理时，请配合协作 Worker 使用 `request_cancellation()`。操作策略、监督和恢复见[协作式取消指南](/docs/polyglot/cancellation)。如需在运行继续的同时取消工作流的一部分，请使用[取消作用域](/docs/polyglot/cancellation#cancellation-scopes)。

```rust
use durable_workflow::{Client, WorkflowCommandOptions};

# async fn cancel(client: &Client) -> durable_workflow::Result<()> {
client.cancel_workflow(
    "order-42",
    WorkflowCommandOptions::new()
        .reason("customer withdrew the order")
        .request_id("cancel-order-42"),
).await?;
# Ok(())
# }
```

面向实例的 `cancel_workflow` 和 `terminate_workflow` 在 Server 上解析当前运行。为保障选定运行安全，请调用 `cancel_workflow_run` 或 `terminate_workflow_run`，或使用句柄的 `cancel_selected_run` 和 `terminate_selected_run` 方法。如果选定运行已过时，`Error::WorkflowCommandRejected` 提供稳定的 `historical_run_command_rejected` 原因，以及工作流 ID、运行 ID、目标作用域、HTTP 状态和响应体。

成功的 `WorkflowHandle::result` 调用仍返回解码后的 JSON 值。其他所有结果都应匹配类型化终态变体。根据稳定的原因和类别字段分支处理，不依赖显示文本：

<!-- docs-example id="rust.typed-workflow-timeouts" -->
```rust
use durable_workflow::{Error, WorkflowHandle, WorkflowResultOptions};

# async fn wait(handle: WorkflowHandle) -> durable_workflow::Result<()> {
match handle.result(WorkflowResultOptions::default()).await {
    Ok(value) => println!("completed: {value}"),
    Err(Error::WorkflowCancelled(outcome)) => {
        println!("cancelled {:?}: {}", outcome.run_id, outcome.reason);
    }
    Err(Error::WorkflowTerminated(outcome)) => {
        println!("terminated: {}", outcome.reason);
    }
    Err(Error::WorkflowFailed(outcome)) => {
        println!("failure {:?}: {:?}", outcome.failure_id, outcome.exception_class);
    }
    Err(Error::WorkflowTimedOut(outcome)) => match (
        outcome.reason.as_str(),
        outcome.failure_category.as_deref(),
    ) {
        ("result_wait_timeout", Some("client_timeout")) => {
            println!(
                "caller deadline for {} / {:?}; the run may still be open",
                outcome.workflow_id, outcome.run_id,
            );
        }
        ("execution_timeout" | "run_timeout", category) => {
            println!(
                "server timeout for {} / {:?}: reason={} category={:?}",
                outcome.workflow_id, outcome.run_id, outcome.reason, category,
            );
        }
        (reason, category) => {
            println!("other typed timeout: reason={reason} category={category:?}");
        }
    }
    Err(error) => return Err(error),
}
# Ok(())
# }
```

每个终态结果都携带工作流和运行标识。如果 Server 提供，还保留公开原因、失败类别和标识、异常类型和类、不可重试状态、消息及异常负载。本地等待截止时间的原因为 `result_wait_timeout`，类别为 `client_timeout`；Server 超时是终态 `timed_out` 运行，其稳定原因为 `execution_timeout` 或 `run_timeout`。

任一启动方法返回的句柄都会保留选定的 `run_id`。`WorkflowHandle::result` 描述该运行专属路由，因此即使复用相同工作流 ID 创建更新运行，等待也不会悄悄报告新运行结果。在日志、指标及重试记录中同时保留 `outcome.workflow_id` 和 `outcome.run_id`；只有明确需要跟随当前运行时，才使用实例级查询。

## 工作流更新 {#workflow-updates}

Rust 在应用客户端、选定句柄及 Worker 编写角色中均支持持久更新。JSON 兼容值使用 `Client::update_workflow` 或 `WorkflowHandle::update`，显式类型化 Avro 值使用对应的 `update_workflow_avro_value` 或 `update_avro_value` 方法。

Worker 用 `Worker::register_update` 注册具名处理器；处理器直接消费和返回 Avro 值时，使用 `register_update_avro_value`。更新是持久的、带结果的工作流变更，区别于发送后无需等待的信号和只读的经重放查询。

### 更新输入和重放失败 {#update-input-and-replay-failures}

此行为适用于 Rust SDK 5.4.0 及更高版本。

如果 Worker 无法解码已接受更新的参数，该更新会以
`update_argument_decode_failed` 和固定消息失败。工作流运行会继续。
客户端可以调用 `Error::update_execution_failure()` 读取失败回执，获取
工作流、运行、更新和失败的标识符。自行绑定参数的 Avro 更新处理器可以在
绑定失败时返回 `Error::UpdateArgumentDecode`。

未启用载荷保护时，如果参数不符合该次运行的处理器约定，Native Server 会在提交时以 `invalid_update_arguments` 拒绝这些参数。Worker 不会领取该更新。启用载荷保护时，由 Worker 检查参数。

在 Native Server 3.35.0 中，调用方收到的更新失败回执包含失败消息和 ID。异常类型只出现在未受保护的 `UpdateCompleted` 历史事件中。启用载荷保护后，Native 会记录 `ProtectedUpdateFailed`，并返回通用消息“Protected update execution failed.”。[Server #1508](https://github.com/durable-workflow/server/issues/1508) 跟踪为受保护的失败保留固定代码的工作。

如果 Worker 无法解码已持久化更新的输入或结果，工作流任务会报告
`payload_type_mismatch` 和历史事件的序列号。兼容的 Worker 可以恢复同一次运行。
重放时，工作流通过 `WorkflowContext::updates` 或 `updates_avro_value` 读取
已持久化的参数。更新处理器只处理刚领取的更新。

### 更新验证器 {#update-validators}

从 Rust SDK 4.25.0 起，Worker 可以在接受更新之前拒绝它。在同名的更新处理程序之后，使用 `Worker::register_update_validator` 注册验证器：

```rust,ignore
worker.register_update("orders", "approve", |_ctx, args| async move { Ok(args) });
worker.register_update_validator("orders", "approve", |_ctx: QueryContext, args: Value| {
    if args[0].as_u64() == Some(0) {
        return Err(UpdateRejection::new("amount must be positive")
            .with_validation_error("amount", "must be positive"));
    }
    Ok(())
});
```

`register_update_validator_avro_value` 接收 Avro 值。基于重放状态的验证器 `register_replayed_update_validator::<S>` 读取工作流重放状态的一份分离副本；它必须使用与被重放工作流相同的状态类型。Worker 会声明验证器，在 Server 未声明同步更新验证时拒绝注册，并同时轮询工作流任务和更新验证任务。对每个验证任务，它只运行验证器：

- `Ok(())` 批准更新，Server 随后接受它。
- `UpdateRejection` 以 `update_validator_rejected`、消息、类型和验证错误拒绝更新。更新永远不会被接受，其处理程序也永远不会运行。Server 只把拒绝记录为审计事件 `UpdateRejected`。
- 添加工作流命令的验证器会被 `UpdateValidatorCommandRefused` 拒绝；panic 或重放失败会报告 `update_validation_worker_failed`。

在客户端，`Error::update_validator_rejection()` 返回拒绝的消息、验证错误和 ID，`Error::is_update_validation_failed()` 涵盖超时和 Worker 失败。普通的失败更新不匹配这两者中的任何一个。验证器从不在重放期间运行。Worker 拦截器通过 `execute_update_validation_task` 包裹更新验证任务，能看到验证器的决定，但无法更改。

## 负载封装 {#payload-envelope}

工作流输入、信号、活动、查询及结果使用已发布的 `PayloadEnvelope` 契约：`codec` 加编码后的 `blob`。SDK 默认的 `avro` 路径使用其声明的 `apache-avro` 依赖及平台固定的带版本 Value 模式；不要手工拼装 blob，也不要用实现专有记录替换封装。

<!-- docs-example id="rust.avro-payload-envelope" -->
```rust
use durable_workflow::{decode_payload, json, PayloadEnvelope, Result, Value};

fn round_trip() -> Result<()> {
    let envelope = PayloadEnvelope::avro(&json!({"order_id": "order-42"}))?;
    assert_eq!(envelope.codec, "avro");

    let decoded: Value = decode_payload(&envelope)?;
    assert_eq!(decoded["order_id"], "order-42");
    Ok(())
}
```

`start_workflow` 和 `start_workflow_with_options` 自动将此封装应用到其可序列化输入。仅在程序需要直接交换封装时使用公开辅助函数。

当目标 Serde 类型为 `BTreeMap` 或 `HashMap` 等映射类型时，Rust 可以将 PHP 空数组 (`[]`) 解码为空映射，嵌套字段也适用。非空列表仍无法解码为映射。Rust 将空映射编码为 Avro 映射。解码为 `serde_json::Value` 时，`[]` 与 `{}` 仍可区分。

### 解码限制 {#avro-decode-limits}

从 6.5.0 起，二进制 Avro 解码器执行所有 Durable Workflow SDK 共享的限制。一个负载最多解码出 1,048,576 个值，每个值和每个映射键各计一次；超出时以 `avro_value_limit_exceeded` 拒绝。数组或映射块声明的条目数多于负载中剩余字节数时，会在分配任何内存之前以 `avro_block_count_exceeds_input` 拒绝；嵌套上限仍为 1,024 层。每次拒绝都是 `Error::Codec`，其消息以对应的代码开头。`AvroDecodeLimits::new().with_max_values(n).with_max_depth(d)` 构建限制，`set_avro_decode_limits(...)` 在任何客户端或 Worker 运行之前为整个进程设置限制。`with_max_depth` 只能降低嵌套上限，例如降到 64，而更低的限制也会拒绝工作流历史中已记录的负载。

## 活动心跳 {#activity-heartbeats}

对于远程活动，`ActivityContext::heartbeat(...).await` 返回 `Result<ActivityHeartbeatResponse>`。请传播错误，并在成功响应上检查 `should_stop()`。直接请求故障包括 `Error::Transport` 和类型化 HTTP 拒绝 `Error::ActivityTaskRejected`。协作监督下的任务在心跳或所有权检查失败时，可能返回 `Error::ActivityExecutionAbandoned`。失去权限后请停止外部工作。不要假定回调总能执行到应用清理代码。

第一个心跳窗口从运行时领取任务开始，早于任务交付。已记录心跳使用其运行时时间，而不是调用方的接收时间。选择在配置超时内留足余量的节奏，限制每个工作或 I/O 步骤，并为执行暂停、请求延迟及可能的传输重试预留时间。请遵循[发送节奏建议](../features/heartbeats.md#heartbeat-cadence-and-receipts)。不保证自动进度心跳或批量发送计划。

取消时，如执行条件仍允许，请释放进程内资源并及时返回。持久状态会拒绝迟到的完成，不能将已取消或已终止的运行变为成功。受管理的 Worker 在该明确拒绝后及重启后继续轮询。

### 从已确认的心跳恢复 {#resume-activity-checkpoint}

当工作进程和 Server 都支持第 1 版心跳恢复协议时，带有应用详情的心跳可以为逻辑活动执行提交检查点。重试开始时，用 `ctx.last_heartbeat_checkpoint()` 读取固定的快照及原始确认时间。支持该协议但没有已记录详情的尝试返回 `Ok(None)`。不支持的上下文报告 `ActivityHeartbeatResumeUnavailable`。

如果心跳确认丢失，请从 Server 实际提交的状态恢复。活动的重试策略和截止时间仍然适用。重复外部操作前，请使用稳定的幂等键并核对服务提供方的回执。外部操作有独立的提交边界。 [活动重试与幂等性](../constraints/execution-guarantees.md#activity-execution-is-at-least-once). [SDK 检查点示例](https://github.com/durable-workflow/sdk-rust/blob/4.25.0/README.md#acknowledged-activity-checkpoints).

如果外部操作要求独占所有权，请让服务提供方拒绝过期的隔离令牌（fencing token）。

Server 镜像、认证及生产拓扑请继续查看 [Server 设置指南](/docs/polyglot/server)。
