---
sidebar_position: 6
title: 从 Laravel 工作流迁移（Rust）
description: 使用 durable-workflow-laravel crate 将 Laravel for Rust 工作流迁移到 Durable Workflow，并将每个工作流概念对应到 Durable Workflow 中的等价功能。
tags:
  - Rust
  - Laravel
  - migration
  - workers
keywords:
  - Laravel for Rust
  - laravel-rust
  - durable-workflow-laravel
  - Rust 工作流迁移
  - durable-workflow:work
---

# 从 Laravel 工作流迁移（Rust） {#coming-from-laravel-workflows-rust}

Laravel for Rust（`laravel-rust`）包含持久工作流。`#[workflow]` struct 的 `handle` 方法会把每个 `run.step` 记录到存储中，并从最后记录的步骤继续执行。这已能满足许多应用。本页面向的是你需要的不再只是一个队列上的一串步骤、等待和休眠的时候。例如子工作流、信号和查询、并行步骤、continue-as-new、活动心跳、版本控制、其他语言的 Worker，或者拥有独立历史和界面的运行时。

Durable Workflow 运行在同一个应用中。`durable-workflow-laravel` crate 提供一个服务提供者、一个可注入的 `DurableWorkflow` 入口、一个 `durable-workflow:work` 命令和一个测试 fake。在你逐个迁移工作流期间，两种工作流可以并行运行。

## 概念对照 {#concepts-side-by-side}

| Laravel for Rust | Durable Workflow | 说明 |
| --- | --- | --- |
| `#[workflow] impl Checkout { async fn handle(self, run: &Run) }` | `worker.register_typed_workflow("orders.checkout", checkout)` | 工作流主体会根据 Server 的历史重放，因此必须是确定性的。 |
| `run.step("charge card", work)` | `ctx.activity_typed("orders.charge", input)` | 活动在任何轮询其任务队列的 Worker 上运行，并拥有自己的重试策略和超时（`ActivityOptions`）。 |
| `Step::tries` / `Step::backoff` / `Step::timeout` | `ActivityOptions::retry_policy`、`start_to_close_timeout`、`schedule_to_close_timeout`、`heartbeat_timeout` | 活动可以通过心跳报告进度，并从检查点继续。 |
| `run.sleep(3.days())` | `ctx.sleep(Duration::from_secs(3 * 86_400))` | 由 Server 保存的持久定时器。 |
| `run.wait_for::<T>(token)` 和 `workflow::resume(token, value)` | 信号：发送 `workflows.signal(id, "approve", value)`，并在工作流中调用 `ctx.next_signal("approve")` | 信号按工作流 ID 和名称寻址，而不是按令牌寻址。 |
| `run.inbox_for::<T>(token)` 和 `Inbox::next` | 在循环中调用 `ctx.next_signal(name)`，或消息流（`ctx.message_stream(name)`） | 每次调用按到达顺序返回下一个信号，包括工作流到达该调用之前发送的信号。 |
| `Wait::resume_url` | `DurableWorkflow::signal_url(id, run_id, name, value, expires)` 和 `signal_url::routes` | 向一个运行发送一个信号的签名链接。`GET` 请求确认，`POST` 只发送一次信号。 |
| `webhook_url` | 应用中调用 `DurableWorkflow::signal` 或 `update` 的路由 | URL、认证方式和校验都由你决定。 |
| `Wait::timeout(5.days())` | `ctx.next_signal("approve").timeout(Duration::from_secs(5 * 86_400))` | 截止时间过后返回 `None`，与 Laravel 一致。 |
| `workflow::cancel(run_id)` | `workflows.cancel(id, Some("reason"))` | 也可以使用协作式取消作用域。 |
| `workflow::find(run_id)` / `RunInfo` | `client.describe_workflow(id)`、运行历史和 Waterline | |
| `OnboardUser { .. }.start().await` | `workflows.start("users.onboard", input).await` | 除非 `StartOptions` 另有指定，否则在配置的任务队列上以生成的 ID 启动。 |
| `workflow::fake()` 和 `assert_started` | `DurableWorkflow::fake(&app)` 和 `assert_workflow_started` | 请参阅[使用 fake 测试](#test-with-the-fake)。 |
| `laravel queue:work` 推进执行 | `laravel durable-workflow:work` | Worker 轮询 Server。数据库不需要工作流表。 |

### 等待审批 {#waiting-for-an-approval}

Laravel 工作流等待一个令牌，并通过 URL 继续执行：

```rust
let decision = run.wait::<Decision>();
let approve = decision.resume_url(Decision::Approved)?.to_string();
run.step("email the manager", email(approve)).await?;
let decision = decision.timeout(3.days()).await?;
```

在 Durable Workflow 中，工作流等待信号，由普通路由发送该信号：

```rust
worker.register_typed_workflow("expenses.approve", |ctx, expense: Expense| async move {
    ctx.activity_typed::<_, ()>("expenses.email_manager", expense.clone()).await?;

    let decision = ctx
        .next_signal("decide")
        .timeout(Duration::from_secs(3 * 86_400))
        .await?;

    Ok(decision.is_none())
});
worker.declare_workflow_signals("expenses.approve", &["decide"])?;
```

```rust
async fn decide(
    workflows: Inject<DurableWorkflow>,
    Params(id): Params<String>,
    Json(decision): Json<Decision>,
) -> laravel::Result<StatusCode> {
    workflows.signal(&id, "decide", decision).await?;

    Ok(StatusCode::ACCEPTED)
}
```

### 在等待开始前到达的信号 {#signals-before-the-wait}

`ctx.next_signal` 也会返回在工作流到达该调用之前就已到达的信号，例如邮件活动仍在运行时就收到了审批。与 Laravel inbox 一样，每次调用按到达顺序返回该名称的下一个信号，超时的调用不会消费任何信号。Laravel 令牌只有在运行认领它之后才保留值。Durable Workflow 运行在打开期间会保留发送给它的每个信号。

从 Rust SDK 6.11.1 起，`ctx.wait_signal` 的行为与之相同，只是没有超时。每个信号名称只能用 `next_signal` 或 `wait_signal` 之一读取。`ctx.next_signal` 要求 Rust SDK 4.33.0 或更高版本。

### 通过邮件链接发送决定 {#send-a-signal-from-a-link}

`DurableWorkflow::signal_url` 取代 `resume_url`。它生成一个签名链接，在过期之前向一个运行发送一个带固定参数的信号：

```rust
let approve = workflows
    .signal_url(workflow.id(), run_id, "decide", Decision::Approved, 3.days())?
    .build()?;
```

请在需要会话或 CSRF 令牌的路由组之外注册 `durable_workflow_laravel::signal_url::routes`，因为签名本身就是授权。Laravel 使用 `APP_KEY` 对工作流 ID、运行 ID、信号名称、参数、请求 ID 和过期时间签名，因此被改动或已过期的链接会得到 `403`。

- 对链接发起 `GET` 会显示确认页面，不发送任何内容，因此打开链接的邮件扫描器不会批准任何事情。页面上的按钮向该链接发起 POST，从而发送信号。
- 同一链接的每次 POST 都带有相同的请求 ID，因此 Server 只记录一次信号。所以，信号 URL 需要能对请求 ID 去重的 Server（`capabilities.command_request_keys`，原生 Server 3.9.0 及更高版本）。对于其他 Server，POST 会以 `501 Not Implemented` 被拒绝，不发送任何内容。`workflows.signal_urls_supported()` 会报告属于哪种情况。
- 已经用过的链接会继续返回 `202 Accepted`，即使运行已关闭也是如此，因为 Server 会返回该请求 ID 已存储的回执。未使用的链接在运行结束或以新运行继续之后会返回 `410 Gone`。
- 任何拿到链接的人都可以在过期前发送该信号，并能读取其参数。请选择较短的过期时间，不要在参数中放入机密信息，参数限制为 2 KiB 的 JSON。
- 链接的 `signature` 查询参数就是凭据。请在反向代理和负载均衡器的访问日志中将其脱敏。本集成从不记录它。
- 这些路由对每个客户端 IP 地址允许每分钟 30 次请求（已登录用户按用户计算）。在负载均衡器或代理之后，请配置 Laravel 的受信任代理（`MiddlewareConfig::trust_proxies`），使限制按每个客户端而不是按代理计算。

## 你将获得 {#what-you-gain}

- **子工作流**，拥有独立的历史、重试、父工作流关闭策略和取消。
- **信号、查询和更新**。向工作流发送数据，读取当前状态，并以经过校验和确认的结果修改状态。
- **并行步骤**，使用 `ctx.parallel`、`join` 和 `select`，每组可设置失败策略，并支持带补偿的 saga。
- **continue-as-new**，用于长时间运行和循环的工作流，并带有历史大小预算。
- **心跳和已确认的检查点**，用于长时间运行的活动。
- **版本控制**，在部署修改后的工作流代码之前使用 `ctx.patched` 和重放测试（`durable_workflow::testing`）。
- **inbox 和 outbox 模式**。消息流按顺序传递入站消息，副作用只记录一次。
- **多语言 Worker**。由于负载使用同一个 Avro 值模式，同一个工作流可以调用用 Go、PHP、Python、Rust 或 TypeScript 编写的活动。

## 安装 {#install}

将 Durable Workflow 添加到 Laravel for Rust 应用。

```sh
cargo add durable-workflow-laravel
```

集成以 `durable_workflow_laravel::durable_workflow` 的名称重新导出核心 SDK。通过 `laravel new --rust` 创建的应用已经包含 Laravel for Rust 和启用了 `derive` 的 Serde。集成 0.9.0 需要 Laravel for Rust 0.4.0。如果应用的框架版本要求为 `0.3`，请改为 `=0.4.0`，并保留应用中已启用的特性。对于手动创建的应用，请按需添加依赖。

```sh
cargo add laravel-rust@=0.4.0 --rename laravel
cargo add serde --features derive
```

可通过集成启用核心 SDK 的可选特性。请选择 `payload-protection`、`telemetry` 或 `metrics-prometheus`。例如，运行 `cargo add durable-workflow-laravel --features payload-protection`。

## 注册服务提供者 {#register-the-provider}

从集成的 prelude 导入工作流、活动和处理函数的常用类型。注册 `DurableWorkflowServiceProvider`，然后在其 `worker` 回调中添加工作流和活动。

```rust
use durable_workflow_laravel::prelude::*;

async fn charge(_ctx: ActivityContext, order_id: u64) -> laravel::Result<String> {
    Ok(format!("charged order {order_id}"))
}

fn main() -> std::process::ExitCode {
    laravel::Application::configure()
        .with_providers(|providers| {
            providers.add(DurableWorkflowServiceProvider::new().worker(|mut worker, app| {
                worker.register_typed_workflow("orders.checkout", |ctx, order_id: u64| async move {
                    ctx.activity_typed::<_, String>("orders.charge", order_id).await
                });
                worker.register_typed_laravel_activity("orders.charge", app, charge);
                Ok(worker)
            }));
        })
        .run()
}
```

`register_typed_laravel_activity` 在 Laravel 应用作用域内执行每次尝试。活动可以使用 `laravel::resolve`、数据库和配置。对于动态 JSON 处理函数，使用 `register_laravel_activity`。`laravel::Error` 会转换为允许重试的 `LaravelActivityError`，消息固定为 `Laravel activity failed`。返回 `ActivityError` 可以指定公开的类型、消息和重试标志。 工作进程失去活动执行权时，SDK 仍按其原有规则处理这次尝试。

使用[所有 SDK 共用的环境变量](./sdk-environment.md)配置连接：`DURABLE_WORKFLOW_SERVER_URL`、`DURABLE_WORKFLOW_NAMESPACE`、`DURABLE_WORKFLOW_TASK_QUEUE` 以及凭据变量 `DURABLE_WORKFLOW_AUTH_TOKEN`、`DURABLE_WORKFLOW_CLIENT_TOKEN` 和 `DURABLE_WORKFLOW_WORKER_TOKEN`。集成 0.7.0 及更高版本读取这些变量名。集成 0.8.0 及更高版本还读取 `DURABLE_WORKFLOW_AVRO_JSON`，它让两个客户端和 Worker 在 Server 通告支持的地方选择启用 Avro JSON 负载。这些设置组成 `DurableWorkflowConfig` 配置节。应用的客户端永远不会收到 Worker 令牌，因此 Web 进程可以在没有 Worker 凭据的情况下运行。[crate 的 README](https://github.com/durable-workflow/sdk-rust/tree/main/integrations/laravel) 列出了每项设置及其默认值。

## 本地开发 {#local-development}

在一个终端中启动开发服务器。

```sh
dw server:start-dev
```

运行 Laravel 应用，并在另一个终端启动 Worker。

```sh
laravel durable-workflow:work
```

当 `APP_ENV=local` 且连接地址是环回地址时，如果未设置任何一项 Durable Workflow
凭据配置，集成会使用服务器的开发凭据。连接远程服务器时，请设置
`DURABLE_WORKFLOW_SERVER_URL` 和每个进程所需的凭据。身份验证失败时，错误会
指出服务器、命名空间以及需要检查的凭据配置。

## 运行 Worker {#run-a-worker}

开发时，使用 `laravel` CLI 运行 Worker：

```sh
laravel durable-workflow:work
laravel durable-workflow:work --queue orders --poll-timeout 10 --worker-id web-1
```

没有 `laravel` CLI 时，通过 Cargo 运行：`cargo run -- durable-workflow:work`。在生产环境中，把命令传给以项目名称命名的发布二进制文件：`./example-app durable-workflow:work`。

该命令使用 Worker 凭据创建 Worker，运行 `worker` 回调并轮询 Server。Ctrl+C 或 SIGTERM 会在当前任务完成后停止 Worker。如果没有注册任何工作流或活动，或者某个处理器名称注册了两次，命令会拒绝启动。

`durable-workflow:work` 由服务提供者自行注册，因此无论 crate 叫什么名字，该命令都可用。你自己编写的 `#[command]` 函数（例如启动工作流的命令）则不同：Laravel for Rust 只会在名为 `app` 的应用库 crate 中发现它们。用 `laravel new` 创建的应用已经使用这个名称。如果你的库使用其他名称，请在 `Cargo.toml` 的 `[lib]` 中设置 `name = "app"`，或者把这些命令写成命令结构体，再用 `commands.add` 注册。

## 启动工作流并与之交互 {#start-and-interact}

处理器接收 `Inject<DurableWorkflow>`：

```rust
use durable_workflow_laravel::{DurableWorkflow, StartOptions};
use laravel::prelude::*;

async fn checkout(workflows: Inject<DurableWorkflow>, Params(order_id): Params<u64>) -> laravel::Result<String> {
    let workflow = workflows
        .start_with("orders.checkout", order_id, StartOptions::new().id(format!("order-{order_id}")))
        .await?;

    Ok(workflow.id().to_owned())
}

async fn approve(workflows: Inject<DurableWorkflow>, Params(id): Params<String>) -> laravel::Result<()> {
    workflows.signal(&id, "approve", ()).await?;
    let status: String = workflows.query(&id, "status", ()).await?;
    let note: String = workflows.update(&id, "note", "gift wrap").await?;

    Ok(())
}

async fn receipt(workflows: Inject<DurableWorkflow>, Params(id): Params<String>) -> laravel::Result<String> {
    let receipt: String = workflows.workflow(id).result().await?;

    Ok(receipt)
}
```

`start` 使用配置的任务队列和生成的工作流 ID，例如 `orders-checkout-<uuid>`。`start_with` 接收 `StartOptions`，用于指定 ID、任务队列和超时。两者都返回 `WorkflowInstance`，它可以发送信号、查询、更新、取消，并通过 `result::<T>()` 等待类型化结果。`DurableWorkflow::workflow(id)` 为现有工作流 ID 返回 `WorkflowInstance`。无论实例来自 `start` 还是来自 `workflow(id)`，都可以等待结果。其他操作请使用 `DurableWorkflow::client()` 返回的 SDK 客户端。

在处理器之外，例如在 job 或计划任务中，使用 `durable_workflow_laravel::workflows()` 解析同一个入口：

```rust
durable_workflow_laravel::workflows()
    .await?
    .signal("order-42", "approve", ())
    .await?;
```

## 使用 fake 测试 {#test-with-the-fake}

`DurableWorkflow::fake(&app)` 将容器中的服务替换为 fake 并返回该 fake。请在使用该服务的请求或命令之前完成替换：

```rust
use durable_workflow_laravel::prelude::{DurableWorkflow, json};
use laravel::testing::prelude::*;


#[laravel::test]
async fn checkout_starts_the_workflow(app: Application) {
    let workflows = DurableWorkflow::fake(&app);
    workflows.set_query_result("order-42", "status", "approved");

    app.post("/api/orders/42/checkout").await.assert_ok();

    workflows
        .assert_workflow_started_with("orders.checkout", json!(42))
        .assert_workflow_started_where("orders.checkout", |started| started.workflow_id == "order-42");
}
```

fake 会记录启动、信号、查询、更新、结果等待和取消。它使用 `set_query_result`、`set_update_result` 和 `set_workflow_result` 设置的值响应查询、更新和结果请求。它的断言包括 `assert_workflow_started`、`assert_workflow_started_with`、`assert_workflow_started_where`、`assert_workflow_started_times`、`assert_workflow_not_started`、`assert_nothing_started`、`assert_signal_sent`、`assert_signal_sent_with`、`assert_signal_not_sent`、`assert_query_requested`、`assert_query_requested_with`、`assert_update_requested`、`assert_update_requested_with`、`assert_result_requested` 和 `assert_cancel_requested`。每个断言都返回 fake，因此断言可以链式调用。

使用 `durable_workflow_laravel::durable_workflow::testing::WorkflowEnvironment` 测试工作流代码本身。它无需 Server 即可运行工作流和活动，并能重放记录的历史。请参阅[离线测试与重放](https://rust.durable-workflow.com/durable_workflow/guide/testing/index.html)。

## 迁移一个工作流 {#move-a-workflow-over}

1. 以新的工作流类型注册 Durable Workflow 版本，并将新的启动请求路由到该类型。
2. 让正在进行的 Laravel 运行完成。两种工作流并行运行。
3. 将 `run.step` 闭包替换为活动，将 `run.sleep` 替换为 `ctx.sleep`，将令牌和恢复 URL 替换为信号和你自己的路由。
4. 将测试从 `workflow::fake()` 迁移到 `DurableWorkflow::fake(&app)`。

## 参考 {#reference}

- [Rust SDK 指南](./rust.md)
- [各 SDK 的活动选项](../defining-workflows/activities.md#options)
- [Rust API 参考](https://rust.durable-workflow.com/)
- [`durable-workflow-laravel` 源代码和 README](https://github.com/durable-workflow/sdk-rust/tree/main/integrations/laravel)
