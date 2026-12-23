---
sidebar_position: 6
title: Coming from Laravel workflows (Rust)
description: Move Laravel for Rust workflows to Durable Workflow with the durable-workflow-laravel crate, and map each workflow concept to its Durable Workflow equivalent.
tags:
  - Rust
  - Laravel
  - migration
  - workers
keywords:
  - Laravel for Rust
  - laravel-rust
  - durable-workflow-laravel
  - Rust workflow migration
  - durable-workflow:work
---

# Coming from Laravel workflows (Rust) {#coming-from-laravel-workflows-rust}

Laravel for Rust (`laravel-rust`) includes durable workflows. A `#[workflow]` struct's
`handle` method records each `run.step` in a store and resumes from the last recorded step.
That covers many applications. This page is for the point where you need more than a sequence
of steps, waits and sleeps on one queue. Examples are child workflows, signals and queries,
parallel steps, continue-as-new, activity heartbeats, versioning, workers in other languages,
or a runtime with its own history and UI.

Durable Workflow runs in the same application. The `durable-workflow-laravel` crate adds a
service provider, an injectable `DurableWorkflow` entry point, a `durable-workflow:work`
command and a test fake. Both kinds of workflow can run side by side while you move them over
one at a time.

## Concepts side by side {#concepts-side-by-side}

| Laravel for Rust | Durable Workflow | Notes |
| --- | --- | --- |
| `#[workflow] impl Checkout { async fn handle(self, run: &Run) }` | `worker.register_typed_workflow("orders.checkout", checkout)` | The workflow body is replayed from the Server's history, so it must be deterministic. |
| `run.step("charge card", work)` | `ctx.activity_typed("orders.charge", input)` | An activity runs on any worker polling its task queue, with its own retry policy and timeouts (`ActivityOptions`). |
| `Step::tries` / `Step::backoff` / `Step::timeout` | `ActivityOptions::retry_policy`, `start_to_close_timeout`, `schedule_to_close_timeout`, `heartbeat_timeout` | Activities can heartbeat progress and resume from a checkpoint. |
| `run.sleep(3.days())` | `ctx.sleep(Duration::from_secs(3 * 86_400))` | A durable timer kept by the Server. |
| `run.wait_for::<T>(token)` and `workflow::resume(token, value)` | A signal: `workflows.signal(id, "approve", value)` and, in the workflow, `ctx.next_signal("approve")` | Signals are addressed by workflow ID and name, not by a token. |
| `run.inbox_for::<T>(token)` and `Inbox::next` | `ctx.next_signal(name)` in a loop, or a message stream (`ctx.message_stream(name)`) | Each call returns the next signal in arrival order, including signals sent before the workflow reached it. |
| `Wait::resume_url` | `DurableWorkflow::signal_url(id, run_id, name, value, expires)` and `signal_url::routes` | A signed link for one signal to one run. `GET` asks for confirmation, and `POST` sends the signal once. |
| `webhook_url` | A route in your application that calls `DurableWorkflow::signal` or `update` | You choose the URL, its authentication and its validation. |
| `Wait::timeout(5.days())` | `ctx.next_signal("approve").timeout(Duration::from_secs(5 * 86_400))` | Returns `None` when the deadline passes, as Laravel does. |
| `workflow::cancel(run_id)` | `workflows.cancel(id, Some("reason"))` | Cooperative cancellation scopes are available too. |
| `workflow::find(run_id)` / `RunInfo` | `client.describe_workflow(id)`, run history and Waterline | |
| `OnboardUser { .. }.start().await` | `workflows.start("users.onboard", input).await` | Starts on the configured task queue with a generated ID, unless `StartOptions` set them. |
| `workflow::fake()` and `assert_started` | `DurableWorkflow::fake(&app)` and `assert_workflow_started` | See [Test with the fake](#test-with-the-fake). |
| `laravel queue:work` runs the advances | `laravel durable-workflow:work` | Workers poll the Server. Your database needs no workflow tables. |

### Waiting for an approval {#waiting-for-an-approval}

A Laravel workflow waits for a token and resumes from a URL:

```rust
let decision = run.wait::<Decision>();
let approve = decision.resume_url(Decision::Approved)?.to_string();
run.step("email the manager", email(approve)).await?;
let decision = decision.timeout(3.days()).await?;
```

In Durable Workflow the workflow waits for a signal, and an ordinary route sends it:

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

### Signals that arrive before the wait {#signals-before-the-wait}

`ctx.next_signal` also returns a signal that arrived before the workflow reached the call, as an
approval can while the email activity still runs. Like a Laravel inbox, each call returns the
next signal with that name in arrival order, and a call that times out consumes nothing. A
Laravel token keeps values only after a run has claimed it. A Durable Workflow run keeps every
signal sent to it while it is open.

`ctx.wait_signal` does the same without a timeout, from Rust SDK 6.11.1. Read
each signal name with either `next_signal` or `wait_signal`. `ctx.next_signal` requires Rust
SDK 4.33.0 or later.

### Send the decision from an email link {#send-a-signal-from-a-link}

`DurableWorkflow::signal_url` takes the place of `resume_url`. It builds a signed link that sends
one signal with fixed arguments to one run, until it expires:

```rust
let approve = workflows
    .signal_url(workflow.id(), run_id, "decide", Decision::Approved, 3.days())?
    .build()?;
```

Register `durable_workflow_laravel::signal_url::routes` outside groups that need a session or
CSRF token, because the signature is the authorization. Laravel signs the workflow ID, run ID,
signal name, arguments, request ID and expiry with `APP_KEY`, so a changed or expired link gets
`403`.

- A `GET` of the link shows a confirmation page and sends nothing, so mail scanners that open
  links don't approve anything. The page's button posts the link, which sends the signal.
- Every post of one link carries the same request ID, so the Server records the signal once.
  Signal URLs therefore need a Server that deduplicates request IDs
  (`capabilities.command_request_keys`, native Server 3.9.0 and later). Against any other
  Server, a post is refused with `501 Not Implemented` and sends nothing.
  `workflows.signal_urls_supported()` reports which case applies.
- A link that was already used keeps answering `202 Accepted`, even after the run closes,
  because the Server returns the stored receipt for its request ID. An unused link answers
  `410 Gone` once the run has finished or continued as new.
- Anyone with the link can send the signal until it expires and can read its arguments. Choose a
  short expiry, and put no secrets in the arguments, which are limited to 2 KiB of JSON.
- The link's `signature` query parameter is the credential. Redact it in reverse-proxy and
  load-balancer access logs. The integration never logs it.
- The routes allow 30 requests a minute per client IP address (per user for signed-in users).
  Behind a load balancer or proxy, configure Laravel's trusted proxies
  (`MiddlewareConfig::trust_proxies`) so the limit counts each client, not the proxy.

## What you gain {#what-you-gain}

- **Child workflows** with their own history, retries, parent-close policies and cancellation.
- **Signals, queries and updates**. Send data in, read live state out, and change state with a
  validated, acknowledged result.
- **Parallel steps** with `ctx.parallel`, `join` and `select`, with a failure policy per group,
  and sagas with compensation.
- **Continue-as-new** for long-running and looping workflows, with history-size budgets.
- **Heartbeats and acknowledged checkpoints** for long activities.
- **Versioning** with `ctx.patched` and replay tests (`durable_workflow::testing`) before you
  deploy changed workflow code.
- **Inbox and outbox patterns**. Message streams carry ordered inbound messages, and side
  effects are recorded once.
- **Polyglot workers**. The same workflow can call activities written in Go, PHP, Python, Rust or TypeScript,
  because payloads use one Avro value schema.

## Install {#install}

Add Durable Workflow to your Laravel for Rust application.

```sh
cargo add durable-workflow-laravel
```

The integration re-exports the core SDK as `durable_workflow_laravel::durable_workflow`. An application scaffolded with `laravel new --rust` already has Laravel for Rust and Serde with `derive`. Integration 0.9.0 requires Laravel for Rust 0.4.0. Update a `0.3` framework requirement to `=0.4.0` and keep your app’s enabled features. For an app created by hand, add the framework dependencies if needed.

```sh
cargo add laravel-rust@=0.4.0 --rename laravel
cargo add serde --features derive
```

Enable optional core features through the integration. Choose `payload-protection`, `telemetry` or `metrics-prometheus`. For example, run `cargo add durable-workflow-laravel --features payload-protection`.

## Register the provider {#register-the-provider}

Import the common workflow, activity and handler types from the integration prelude. Register `DurableWorkflowServiceProvider` and add your workflows and activities in its `worker` callback.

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

`register_typed_laravel_activity` runs each attempt in a Laravel application scope. The activity can use `laravel::resolve`, the database and config. Use `register_laravel_activity` for a dynamic JSON handler. A `laravel::Error` becomes a retryable `LaravelActivityError` with the fixed message `Laravel activity failed`. Return an `ActivityError` to choose its public type, message and retry marker. An SDK error for a lost activity claim keeps the SDK's existing settlement.

Configure the connection with the [environment variables shared by every SDK](./sdk-environment.md):
`DURABLE_WORKFLOW_SERVER_URL`, `DURABLE_WORKFLOW_NAMESPACE`, `DURABLE_WORKFLOW_TASK_QUEUE`
and the credential variables `DURABLE_WORKFLOW_AUTH_TOKEN`, `DURABLE_WORKFLOW_CLIENT_TOKEN`
and `DURABLE_WORKFLOW_WORKER_TOKEN`. Integration 0.7.0 and later read these names.
Integration 0.8.0 and later also read `DURABLE_WORKFLOW_AVRO_JSON`, which opts both clients
and the worker in to Avro JSON payloads where the Server advertises them. The
settings form the `DurableWorkflowConfig` section. The application's client never receives the worker token, so
a web process can run without the worker credential. The
[crate README](https://github.com/durable-workflow/sdk-rust/tree/main/integrations/laravel)
lists every setting and its default.

## Local development {#local-development}

Start the development Server in one terminal.

```sh
dw server:start-dev
```

Run your Laravel application and start its worker in a separate terminal.

```sh
laravel durable-workflow:work
```

With `APP_ENV=local` and a loopback runtime, the integration uses the Server's development
credential when all three Durable Workflow credential settings are absent. For a remote
runtime, set `DURABLE_WORKFLOW_SERVER_URL` and the credential for each process. An
authentication error names the runtime, namespace and credential setting to check.

## Run a worker {#run-a-worker}

Run the worker with the `laravel` CLI during development:

```sh
laravel durable-workflow:work
laravel durable-workflow:work --queue orders --poll-timeout 10 --worker-id web-1
```

Without the `laravel` CLI, run it through Cargo with `cargo run -- durable-workflow:work`. In
production, give the command to the release binary, which is named after your project:
`./example-app durable-workflow:work`.

The command builds a worker with the worker credential, runs the `worker` callbacks and polls
the Server. Ctrl+C or SIGTERM stops the worker after its current tasks. The command refuses to
start without registered workflows or activities, or with a handler name registered twice.

The service provider registers `durable-workflow:work` itself, so the command is available
whatever your crate is called. Your own `#[command]` functions, such as a command that starts
workflows, are different: Laravel for Rust discovers them only in the application's library
crate named `app`. An application created with `laravel new` already uses that name. If your
library has another name, set `name = "app"` under `[lib]` in `Cargo.toml`, or write those
commands as command structs and register them with `commands.add`.

## Start and interact with workflows {#start-and-interact}

Handlers take `Inject<DurableWorkflow>`:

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

`start` uses the configured task queue and a generated workflow ID such as
`orders-checkout-<uuid>`. `start_with` takes `StartOptions` for the ID, the task queue and
timeouts. Both return a `WorkflowInstance`, which signals, queries, updates, cancels and waits
for the typed result with `result::<T>()`. `DurableWorkflow::workflow(id)` returns a
`WorkflowInstance` for an existing workflow ID. Waiting for a result works both on the instance
from `start` and on one from `workflow(id)`. `DurableWorkflow::client()` returns the SDK client
for everything else.

Outside a handler, such as in a job or a scheduled task, resolve the same entry point with
`durable_workflow_laravel::workflows()`:

```rust
durable_workflow_laravel::workflows()
    .await?
    .signal("order-42", "approve", ())
    .await?;
```

## Test with the fake {#test-with-the-fake}

`DurableWorkflow::fake(&app)` swaps a fake into the container and returns it. Swap the fake in
before the requests or commands that use the service:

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

The fake records starts, signals, queries, updates, result waits and cancellations. It answers
queries, updates and results with values set by `set_query_result`, `set_update_result` and
`set_workflow_result`. Its assertions are `assert_workflow_started`,
`assert_workflow_started_with`, `assert_workflow_started_where`, `assert_workflow_started_times`,
`assert_workflow_not_started`, `assert_nothing_started`, `assert_signal_sent`,
`assert_signal_sent_with`, `assert_signal_not_sent`, `assert_query_requested`,
`assert_query_requested_with`, `assert_update_requested`, `assert_update_requested_with`,
`assert_result_requested` and `assert_cancel_requested`. Each assertion returns the fake, so
assertions chain.

Test workflow code itself with `durable_workflow_laravel::durable_workflow::testing::WorkflowEnvironment`, which runs
workflows and activities without a Server and replays recorded histories. See
[Offline tests and replay](https://rust.durable-workflow.com/durable_workflow/guide/testing/index.html).

## Move a workflow over {#move-a-workflow-over}

1. Register the Durable Workflow version under a new workflow type and route new starts to it.
2. Let the Laravel runs that are in progress finish. Both kinds run side by side.
3. Replace `run.step` closures with activities, `run.sleep` with `ctx.sleep`, and tokens and
   resume URLs with signals and your own routes.
4. Move the tests from `workflow::fake()` to `DurableWorkflow::fake(&app)`.

## Reference {#reference}

- [Rust SDK guide](./rust.md)
- [Activity options across SDKs](../defining-workflows/activities.md#options)
- [Rust API reference](https://rust.durable-workflow.com/)
- [`durable-workflow-laravel` source and README](https://github.com/durable-workflow/sdk-rust/tree/main/integrations/laravel)
