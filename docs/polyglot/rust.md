---
sidebar_position: 5
title: Rust SDK
description: Install the first-party Rust SDK and find its crate, source, and generated API documentation.
tags:
  - Rust
  - SDK
  - workers
  - polyglot
keywords:
  - sample-app
  - Rust SDK
  - durable-workflow crate
  - Rust worker
  - crates.io
---

# Rust SDK

New to Durable Workflow? Do the [Quickstart](/docs/quickstart/#choose-one-language)
first. It starts a Server and runs a complete Rust program in a few minutes.
[Your second workflow](/docs/second-workflow/) then adds retries, a signal, a
worker restart and a code change.

Use this guide for the general-access SDK surface, then continue to the
generated API reference for individual types and methods.

Coming from Laravel for Rust workflows? See [Coming from Laravel workflows
(Rust)](./rust-coming-from-laravel-workflows.md).

Upgrading from Rust SDK 5? See [Migrate from Rust SDK 5 to 6](./rust-migrate-5-to-6.md). From Rust SDK 4, first see [Migrate from Rust SDK 4 to 5](./rust-migrate-4-to-5.md).

The first-party Rust SDK is a workflow-authoring surface, not only a protocol
compatibility client. Rust authors deterministic workflows, activities, and
long-running worker services against the same durable execution model used by
PHP and Python. The async control-plane client starts, signals, queries,
updates, cancels, terminates, and awaits executions; the worker runtime replays
workflow history, runs workflow/activity/update handlers, reports worker and
activity heartbeats, and exchanges language-neutral payloads with a self-hosted
Server.

The [Rust documentation landing page](https://rust.durable-workflow.com/)
provides the SDK index and general entry points. For crate modules, structs,
traits, and methods, continue to the generated [Rust SDK API
reference](https://rust.durable-workflow.com/durable_workflow/).

Rust SDK 4.12.0 also provides [`RawRequest`](https://rust.durable-workflow.com/durable_workflow/struct.RawRequest.html)
for tools that need to call Server routes and inspect exact response bytes,
headers and status codes. Raw requests make one attempt. Use typed client
methods for application code.

The stable Rust SDK supports durable
timers, child workflows, activity retries and timeouts, local activities, worker sessions, sticky execution, signals, replayed query
handlers, cancellation and termination, server-enforced workflow deadlines,
typed side effects, version markers, updates, service operations,
schedules (from 6.8.0), namespace administration (from 6.9.0), and
typed terminal/replay failures. Use the
[Capability Index](/docs/capabilities/) instead of assuming every SDK
has identical feature breadth.

## Try the Sample App

The Sample App has two Rust apps:
[`rust-axum`](https://github.com/durable-workflow/sample-app/tree/main/apps/rust-axum), an axum app, and
[`rust-laravel`](https://github.com/durable-workflow/sample-app/tree/main/apps/rust-laravel), a Laravel for Rust app. Both
run their workflow with the Rust SDK. Clone the Sample App or
[open it in GitHub Codespaces](https://codespaces.new/durable-workflow/sample-app?quickstart=1&ref=main)
and run:

<!-- docs-example id="sdk.rust.sample-app-rust-axum" -->
```bash
scripts/dev rust-axum
```

The command starts a local Server and Waterline, then the app and its worker.
The app's README lists the files to read first, and
`scripts/dev test rust-axum` runs the shared order-approval scenario against it.
For `rust-laravel`, run `scripts/dev rust-laravel`.

For focused SDK examples, continue to the crate's existing [typed input/output
example](https://github.com/durable-workflow/sdk-rust/blob/4b2440a5618ccc1c98960ea2e1e62127042c3590/examples/hello_world.rs),
[retry, timeout, heartbeat, and terminal-failure activity policy
example](https://github.com/durable-workflow/sdk-rust/blob/4b2440a5618ccc1c98960ea2e1e62127042c3590/examples/activity_options.rs)
and [local activity example](https://github.com/durable-workflow/sdk-rust/blob/3.1.0/examples/local_activities.rs).
The package,
repository example, and generated API reference below remain the direct paths
for users who do not want Sample App.

## Package and source

- [Crate on crates.io](https://crates.io/crates/durable-workflow)
- [Source repository](https://github.com/durable-workflow/sdk-rust)

Install the Rust SDK from the last passing qualified tuple. The exact requirement
is generated from the same machine-readable authority as the Server quickstart:

<!-- docs-example id="rust.sdk.install" -->
```bash
%%artifact.rustCargoAddCommand%%
```

Or declare the same qualified requirement directly in `Cargo.toml`:

```toml
[dependencies]
%%artifact.rustCargoRequirement%%
```

The crate requires Rust 1.89 or newer. Its package metadata records the Server
version used to qualify that SDK release, plus the worker protocol default and
minimum and control plane 2. Compatibility with a newer Server is verified
separately. During deployment, use the protocol manifests and capabilities
advertised by `GET /api/cluster/info`.

The core SDK reads no environment variables: pass the Server URL, credentials
and namespace to `Client::builder`. Applications that read them from the
environment should use the [names shared by every SDK](./sdk-environment.md).
The [`durable-workflow-laravel` integration](./rust-coming-from-laravel-workflows.md)
reads those names from release 0.7.0.

Server negotiates worker-protocol headers within major `1`: a server
advertising `1.N` accepts a worker header `1.M` only when `M <= N`. Rust SDK
3.5.0 defaults to `X-Durable-Workflow-Protocol-Version: 1.20` and requires a
server advertising `1.20` or newer. For an older compatible Server, select
`WorkerProtocolVersion::V119` through the client builder's
`worker_protocol_version` setting. SDK 3.4.x uses `1.19` by default.
The opt-in cooperative cancellation profile requires `1.20` and refuses an
explicit `1.19` selection.

Negotiation fails closed. A missing or malformed header, a different major,
or a worker minor newer than the server's advertised minor is rejected. The
SDK and Server release versions are tracked independently. Their runtime
protocol manifests determine compatibility.

## Upgrade to Rust SDK 4.13 {#upgrade-to-4-13}

- **Static tokens.** Client construction now rejects a malformed shared,
  control or worker static token, including unused or masked options. The
  diagnostic names only the option. Check configured token values before
  upgrading. Empty tokens keep their existing precedence.
- **Local activity backoff.** Retries past the end of the backoff list repeat
  the final entry instead of retrying immediately, as Server-scheduled
  activities do.
- **Run activities.** `Client::get_run_activities` returns typed activity and
  attempt metadata, including heartbeat progress.

See the [4.13.0 changelog](https://github.com/durable-workflow/sdk-rust/blob/4.13.0/CHANGELOG.md).

## Read retained update outcomes {#read-update-outcome}

Rust SDK 4.15 adds `Client::update_outcome` and
`Client::update_outcome_receipt` to read an accepted update by ID without
submitting it again. These methods require `capabilities.update_outcome_reads`
(native Server 3.6.0 or later). `update_outcome` returns
`Error::UpdateStillPending` for an unfinished update. A completed null result
is `Ok(Value::Null)`. Receipt reads preserve the explicit `update_status`.
See the [Client API](https://rust.durable-workflow.com/durable_workflow/struct.Client.html#method.update_outcome)
for the Rust interface.

Rust SDK 4.16 uses the Server's explicit
`limits.max_workflow_task_completion_bytes` budget for completion planning.
Older producers without that field keep the conservative ordinary cap. See
[completion planning](./server-config-reference.md#rust-completion-planning)
for the qualified native 3.9.1 tuple and payload-placement limits.

## Condition wait deadlines and worker upgrades {#condition-wait-deadlines}

Rust SDK 4.11.2 measures an ungrouped `wait_condition` timeout from its first
open. When a wake finds the predicate still false, the wait reopens with its
remaining time, so unrelated signals do not extend its deadline. Waits in
`parallel` or `select` groups still reopen with the authored timeout for
compatibility with PHP Server 2.11.8.

Workers on 4.11.1 or earlier refuse histories that record a shorter reopen
timeout. Keep those runs on workers using 4.11.2 or later during rolling
deployments and rollback. See the
[tagged 4.11.2 compatibility notes](https://github.com/durable-workflow/sdk-rust/blob/4.11.2/CHANGELOG.md#4112).

Rust SDK 4.12.0 also replays repeated opens recorded while a condition wait
was still open, including `parallel` or `select` condition groups woken by one
signal on PHP Server 2.x. Each member consumes its own reopen, even with a
timer between members. A timeout recorded before the next open still ends
that logical wait. Earlier workers can refuse these histories. Keep affected
runs on 4.12.0 or later, and test replay with the intended older worker before rollback. See
the [tagged 4.12.0 compatibility notes](https://github.com/durable-workflow/sdk-rust/blob/4.12.0/CHANGELOG.md#4120).

## Read signals in arrival order {#next-signal}

Rust SDK 4.33.0 adds `ctx.next_signal(name)`. It returns the earliest signal
with that name that no earlier `next_signal` call in the run has returned.
Signals delivered before the call count, for example an approval sent while an
activity still runs. If none is waiting, the call opens a durable condition
wait keyed `next_signal:<name>` and resumes when one arrives. Each awaited call
returns one signal's argument list, so a loop reads every signal of that name
once, in the order the run received them:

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

Which signal a call returns depends only on the run's history and the order of
its `next_signal` calls, so replay returns the same values. A call whose
`timeout` passes returns `None` and consumes nothing, so the next call returns
the signal that arrives later.

`ctx.wait_signal` keeps its behavior: it waits only for a signal delivered
after the wait opens. Read each signal name with either `next_signal` or
`wait_signal`, and await one `next_signal` call per name at a time.
`ctx.signals(name)` still returns every signal the run has received with that
name, for use in `wait_condition!` predicates.

### Signal argument conversion on replay {#signal-arguments-on-replay}

Signal readers return arguments to workflow code. Further deserialization
uses the application's types. When deploying a new worker, keep that
conversion compatible with arguments already recorded in history. If the
workflow propagates a conversion error during replay, the Server can park the
run with `recorded_commands_unconsumed`.
The run needs repair before a compatible worker can resume it.

### Read typed signal arguments {#typed-signal-readers}

These readers require Rust SDK 5.5.0 or later.

Use `ctx.wait_signal_as::<T>` to wait for a signal and `ctx.signals_as::<T>`
to read signal history, including from a condition predicate. Both bind the
full positional argument list. For one boolean argument, use `(bool,)`. If a
worker cannot bind a recorded signal to the requested type, the task reports
`payload_type_mismatch` at the recorded event sequence and a compatible
worker can resume the run.

Replay uses the recorded result of a satisfied condition wait. Call
`ctx.signals_as::<T>` after the wait as well, so the typed read runs on
replay after the condition has been satisfied.

## Workflow lists and complete run history {#workflow-lists-and-history}

These APIs require Rust SDK **4.6.0 or later**; check `Cargo.lock` because the separate installation tuple above may select an older crate. The [normal installed-package acceptance](https://github.com/durable-workflow/sdk-rust/issues/122#issuecomment-6363352910) verifies three list pages, six history pages, a 128 KiB payload, export/replay and the read-only example against published Server 2.11.0. Offline testing helpers require 4.5.0; these listing/history methods and iterators require 4.6.0. This does not change the selected Server/SDK tuple.

`Client::list_workflows(WorkflowListOptions)` and `Client::get_workflow_history(workflow_id, run_id, WorkflowHistoryOptions)` each return **one page**. Resume manually with its opaque `next_page_token`, or use lazy iterators for complete reads. The methods preserve Server validation, filters and namespace scope; they add no query fields or grammar. For example, find an open run using a registered keyword search attribute:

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

The Server's `status=running` filter selects the active **status bucket**, including raw `pending` and `waiting` statuses. `WorkflowSummary` preserves `status`, `status_bucket`, `is_terminal`, search attributes and unknown metadata in `raw`. Search attributes are not unique: a filter may match both a parent and children that inherited its value. Handle zero, one and multiple matches as above. Create the client in the intended namespace before constructing the iterator; namespace and filters stay fixed across every token.

Read an entire selected run without loading every page at once:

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

`iter_workflows(options)` yields each `WorkflowSummary` through `next().await`. Both iterators support `into_stream()` for `futures_util::TryStreamExt`; pin the returned stream before polling. Construction performs no I/O; the next page is fetched only after the current page is exhausted. A null/empty token ends iteration; an empty page with a token is followed. Repeated or cyclic tokens return `Error::Pagination` with bounded token state. A page failure preserves the original typed error, then that iterator ends. Handle the error: a partial read is not a complete result. Collecting a stream still stores every collected item.

History iteration keeps the original workflow/run identity and enumerates available events; it neither follows continue-as-new nor subscribes indefinitely. Event metadata and payload wire envelopes are retained. For offline replay use `Client::export_workflow_history` with `testing::WorkflowHistory::from_export`, rather than passing a partial history page. See [offline replay](#rust-replay-export).

Published Server 2.11 uses 50 list rows by default (maximum 200) and 100 history events (maximum 1,000) per page. Page sizes pass unchanged to Server validation. Stop early when enough results are available, choose a suitable page size and apply an application timeout. Pagination adds no snapshot isolation while runs change concurrently. See the [released read-only example](https://github.com/durable-workflow/sdk-rust/blob/4.6.0/examples/workflow_pagination.rs), [Client API](https://rust.durable-workflow.com/durable_workflow/struct.Client.html) and [pagination types](https://rust.durable-workflow.com/durable_workflow/pagination/index.html).

## Administer namespaces {#namespaces}

From version 6.9.0, a client with an `admin` credential creates, changes and
deletes namespaces, whichever namespace the client itself uses:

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

| Method | What it does |
| --- | --- |
| `list_namespaces`, `describe_namespace` | Read the configuration. An `operator` credential is enough. |
| `create_namespace` | Creates a namespace. `retention_days` is 30 unless you set it. |
| `update_namespace` | Changes the settings you set and leaves the others. `reset_default_activity_start_to_close_timeout` and the `clear_…` methods return a timeout to the Server's default. |
| `set_namespace_external_storage` | Replaces the [external payload storage](../features/external-payload-storage.md) policy. Native Server accepts the `local` driver. |
| `delete_namespace` | Deletes the namespace with its workflows, histories, schedules and stored payloads, and returns the counts. It can't be undone. |

`Error::is_namespace_already_exists` and `Error::is_namespace_not_found` name
the common refusals. The methods don't retry. See
[Namespace contract](./namespace-auth-workers.md#namespace-contract).

## Metrics and Prometheus export {#rust-sdk-metrics}

These APIs require Rust SDK **4.7.0 or later**. Check `Cargo.lock`: the separate installation tuple above may select an older crate. The [normal installed acceptance](https://github.com/durable-workflow/sdk-rust/pull/131#issuecomment-6364178456) verifies four HTTP controls, all six metrics from a real published Server 2.11.0 worker, and the released exporter example. This feature minimum does not promote the selected tuple.

The default recorder is a **no-op**. Supply an `Arc<dyn metrics::MetricsRecorder>` implementing `increment(name, count, tags)` and `record(name, seconds, tags)`. The client, its clones and newly constructed workers inherit that recorder. `Worker::metrics_recorder` overrides worker poll/task observations; client request observations keep the client recorder. Callbacks must be fast and handle exporter failures locally. Unwinding recorder panics are isolated from SDK results; blocking exporters or process aborts cannot be repaired by this hook.

Each observed client request, worker poll or claimed-task dispatch increments one counter by one and records one nonnegative monotonic duration in seconds. The six stable recorder names are:

| Counter | Duration histogram |
| --- | --- |
| `durable_workflow_client_requests` | `durable_workflow_client_request_duration_seconds` |
| `durable_workflow_worker_polls` | `durable_workflow_worker_poll_duration_seconds` |
| `durable_workflow_worker_tasks` | `durable_workflow_worker_task_duration_seconds` |

For the counter/duration pairs above, client tag keys are exactly `method`, `route`, `plane`, `status_code`, `outcome`; worker keys are `task_kind`, `task_queue`, `outcome`. Reviewed route placeholders omit IDs, query strings, payloads and credentials; unknown paths use `unknown`. Queue names are application-controlled: use a bounded set, not one queue per run.

Client outcomes include `ok`, `http_error`, `bridge_rejected`, `TransportError`, `TimeoutError`, `SdkError` and `pending` for a cancelled future. `status_code` keeps an observed decimal HTTP status, otherwise `none`. Rust exception outcome names need not match another SDK’s names.

One client observation includes internal transport/storage-admission retries and response/payload handling; application/worker-managed calls are separate observations. A lazy iterator observes each fetched page. Worker polls include managed retry/backoff and distinguish `task`, `empty`, `backpressure`, `error`. Task outcomes `completed`, `failed`, `expired` describe dispatch processing, not the workflow’s terminal state. These are process observations, not durable counts, billing units or schedule-to-start latency; abrupt process loss can omit a final sample.

Rust SDK 4.16 adds the seventh instrument,
`durable_workflow_worker_task_schedule_to_start_seconds`, with only
`task_kind` and `task_queue` tags. It records Server-measured eligibility-to-claim
delay in seconds when the producer advertises `claimed_task_ready_age` and
supplies valid `ready_age_ms`. Missing, invalid or unsupported data produces no
sample; the SDK never invents a zero. The
[published 4.16/native 3.9.1 controls](https://github.com/durable-workflow/sdk-rust/pull/258#issuecomment-6854288671)
(linux/amd64, SQLite) qualify all seven metrics, workflow/activity ready-age
observations and the Prometheus adapter.

For the official Prometheus adapter, enable the optional `metrics-prometheus` Cargo feature. This example uses the exact released dependency recipe:

```toml
[dependencies]
durable-workflow = { version = "=4.7.0", features = ["metrics-prometheus"] }
tokio = { version = "1", features = ["macros", "rt-multi-thread"] }
```

Save the [released example](https://github.com/durable-workflow/sdk-rust/blob/4.7.0/examples/metrics_prometheus.rs) as `examples/metrics_prometheus.rs`. These exact source bytes were compiled and run in the normal installed-package acceptance; the example prints health-request metrics:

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

Run it against your self-hosted Server:

```bash
DURABLE_WORKFLOW_SERVER_URL=http://localhost:8080 \
DURABLE_WORKFLOW_AUTH_TOKEN=your-token \
cargo run --features metrics-prometheus --example metrics_prometheus
```

`PrometheusMetrics::new()` owns a dedicated registry backed by the official Prometheus Rust client 0.14. Serve `encode()` bytes from your application’s metrics route with `Content-Type: text/plain; version=0.0.4`. The adapter creates no listener or global registry. Your application owns scrape access/authentication, network exposure, resources and shutdown. Counter exports append `_total`; histograms use standard bucket/sum/count series. `registry()` allows application-owned collection and additional metrics.

For OpenTelemetry metrics, implement the recorder using your existing meter: count-unit (`1`) counters and second-unit (`s`) histograms with the exact names/tags above. Provider, aggregation, resource labels and exporter lifecycle remain application-owned. This is separate from execution tracing. See the [recorder API](https://rust.durable-workflow.com/durable_workflow/metrics/trait.MetricsRecorder.html), [Prometheus adapter API](https://rust.durable-workflow.com/durable_workflow/metrics/struct.PrometheusMetrics.html) and [released metrics contract](https://github.com/durable-workflow/sdk-rust/blob/4.7.0/README.md#client-and-worker-metrics).

## Worker interceptors {#worker-interceptors}

Worker interceptors are available in Rust SDK 4.25.0 and later. They add
cross-cutting behaviour, such as audit logging, metric tags or tenant context,
once for every task a worker runs. Implement `WorkerInterceptor` and register it
with `Worker::interceptor`, or several with `Worker::interceptors`. Every hook
defaults to passing the call on, so implement only the hooks you need;
`PassthroughWorkerInterceptor` is a no-op interceptor. The hook shape matches
the [Python](./python.md#worker-interceptors) and
[PHP](./php.md#worker-interceptors) SDK interceptors.

This audit interceptor logs every workflow task outcome and activity attempt:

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

The repository's
[`audit_interceptor` example](https://github.com/durable-workflow/sdk-rust/blob/main/examples/audit_interceptor.rs)
runs the same interceptor against a self-hosted Server.

| Hook | Runs around | Context | `next` |
| --- | --- | --- | --- |
| `execute_workflow_task` | one workflow task, including replay | `WorkflowTaskInterceptorContext` | `next.run()` returns a read-only `WorkflowTaskOutcome` |
| `execute_activity` | one activity or local activity attempt | `ActivityInterceptorContext` | `next.run(context)` returns the activity result |
| `execute_query_task` | one query task | `QueryTaskInterceptorContext` | `next.run()` returns the query result or `QueryTaskFailure` |
| `execute_update_validation_task` | one update-validation task | `UpdateValidationInterceptorContext` | `next.run()` returns a read-only `UpdateValidationOutcome` |

Contexts are read-only. They carry the worker id, task queue, namespace and the
task's identity: task id, workflow id, run id, workflow or activity type,
attempt and, for workflow tasks, history length, the task's trace carrier and
replay state. An activity context also exposes the decoded arguments, whether
the attempt is a local activity, and the `ActivityContext` the handler receives.
An update-validation context carries the validation task id and attempt, the
workflow id, run id and type, the update name and the trace carrier.

Interceptors run in registration order. The first one registered is the
outermost: it runs first before the task and last after it. Each hook must call
`next` to continue the chain; the innermost `next` runs the SDK's own handling.
Errors from the task pass back out through every interceptor unchanged unless
an activity or query interceptor deliberately handles them. Activity
interceptors can change arguments with `context.with_args(..)` and transform
results, and activity and query interceptors may answer without calling `next`.
Built-in `ExecutionTelemetry` spans stay outermost around the whole chain.

Workflow-task interceptors cannot change what a workflow records:

- `next.run()` takes no input, so the task always runs as received.
- The worker submits exactly the commands the workflow produced. The outcome is
  a read-only view of them.
- If the task fails, the worker reports that failure even when an interceptor
  returns `Ok`. Interceptors see it as `Error::WorkflowTaskFailed`, a read-only
  description with `.kind()`, `.message()` and `.debug()`; the worker keeps the
  original error.
- An interceptor error after the task succeeded, or returning without running
  `next`, fails the workflow task with `Error::WorkflowTaskInterceptor`. Nothing
  is recorded and the Server retries the task. The workflow does not fail.
- Interceptors run on every workflow task. `context.replay_state()` is
  `Replaying` when the task re-ran commands committed by earlier tasks before
  new execution, and `Executing` for a task with no committed history. The
  worker never resubmits replayed commands, so an outcome's commands are always
  new for that task: audit every successful outcome, whatever the replay state.
- If a task fails after an interceptor observed it, its retry can repeat the
  same outcome; `context.attempt()` above 1 identifies a retry, so make external
  audit writes idempotent.

Update-validation interceptors cannot change whether an update is accepted:

- `next.run()` takes no input, so the validator always runs on the task as
  received, and the worker sends the validator's own approval or rejection.
  The outcome is a read-only view: `is_approved()`, `is_rejected()`,
  `is_worker_failure()`, `reason()` and `rejection()`.
- An interceptor error, returning or failing without running `next`, or
  dropping the validation partway makes the worker report
  `update_validation_worker_failed` instead. The update is not accepted, and
  the caller's retry with the same request id asks the validator again.

The offline `WorkflowEnvironment` runs activity interceptors registered on the
worker it wraps. It has no workflow or query tasks, so those hooks do not run
there. See the
[Rust SDK README](https://github.com/durable-workflow/sdk-rust/blob/main/README.md#worker-interceptors)
for the full interceptor contract.

## Worker task concurrency {#worker-task-concurrency}

The bounded worker lanes below require Rust SDK **4.3.1 or newer**. Check the crate in `Cargo.lock` before using them: the installation pin above belongs to a separate qualified artifact tuple and may select an older SDK. The [published-package acceptance](https://github.com/durable-workflow/sdk-rust/issues/107#issuecomment-6360719863) verifies three configured slots, a fourth callback admitted after a slot is released, and seven completed workflows including a handled activity failure. This guide does not change the Server protocol requirements above.

`Worker::max_concurrent_workflow_tasks(...)` and `Worker::max_concurrent_activity_tasks(...)` each default to **10**. `run()` and `run_until()` use independent bounded workflow and remote-activity lanes. Set a limit to **1** for serial execution within that task family. For example, configure an existing client before registering your application handlers:

```rust
use durable_workflow::Worker;

let mut worker = Worker::new(client.clone(), "payments")
    .max_concurrent_workflow_tasks(1)
    .max_concurrent_activity_tasks(1);
```

Register the workflow and activity handlers, then start `run()` or `run_until()` as usual. Setting both limits to one still permits a workflow task and a remote activity task to run at the same time. Queries keep a separate polling lane. Worker clones share the configured capacity, including simultaneous `run_once()` calls; cloning does not create another independent allowance.

Heartbeat availability follows actual claimed tasks, including input/history loading, callback execution and settlement. An empty long poll leaves capacity available. Success, failure, refusal and cancellation release the local slot. Inline local activities occupy their **workflow-task** slot and bypass the remote-activity pool, so the activity limit does not separately cap inline local execution across workflows.

Handlers are async futures on Tokio and must yield for other work to progress. Use `tokio::task::spawn_blocking` or a separate process for blocking work, with an explicit cancellation and shutdown boundary. Raising concurrency does not provide CPU isolation or make a detached thread cancellable. See the [Worker API](https://rust.durable-workflow.com/durable_workflow/struct.Worker.html) for the installed SDK's controls.

## Positional activity arguments {#positional-activity-arguments}

An activity receives an ordered list of arguments. A Rust tuple supplies
the same positions as the PHP argument array. Both calls below pass the
order ID and the amount as two arguments.

```rust
let receipt: String = context
    .activity_typed("orders.charge", ("order-42", 500_u64))
    .await?;
```

```php
$receipt = $context->activity('orders.charge', ['order-42', 500]);
```

Use `Worker::register_typed_activity_args` with a tuple such as `(String, u64)`
to read both arguments in a Rust activity. In PHP, declare those two
parameters after the activity context.

For one argument whose value is a list, pass `(vec![12_u64, 34],)` in Rust
or `[[12, 34]]` in PHP. The existing `Worker::register_typed_activity`
API can receive that list as `Vec<u64>`. With the positional API, declare
the input as `(Vec<u64>,)`.

## Received activity retry budgets {#activity-retry-info}

Rust SDK **4.8.0 or newer** exposes `ActivityContext::retry_info()` in service activity handlers. Check the installed crate in `Cargo.lock`: the separately selected installation pin above can be older. The returned `ActivityRetryInfo` preserves the original `attempt_number()` and received `policy()` JSON, including unknown fields. It is an immutable snapshot of this invocation, independent of mutable compatibility fields on the context.

Use `attempt_limit()` and `is_last_configured_attempt()` to interpret the received budget:

| Received retry policy | `ActivityAttemptLimit` | Final configured attempt |
| --- | --- | --- |
| Object with positive integer `max_attempts: n` | `Bounded(n)`, including the first attempt | `Some(true)` once the original attempt reaches or exceeds `n`, otherwise `Some(false)` |
| Object with `max_attempts: null` | `Unlimited` | `Some(false)` |
| Omitted policy, root null, missing field or invalid limit | `Unknown` | `None` |

The helper also returns `None` for an invalid zero attempt number. A runtime's scheduling default does not establish received metadata: the published Server 2.11.0 no-authored-policy control omits the snapshot and therefore reports `Unknown`, not an inferred `Bounded(1)`. `policy()` distinguishes an omitted policy from a received JSON null without treating either as unlimited. The [normal installed acceptance](https://github.com/durable-workflow/sdk-rust/issues/135#issuecomment-6366200791) includes this control and the recipe below.

For a final-configured-attempt fallback or application alert, register a handler on your existing Worker:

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

`Some(false)` is not a promise of another execution. Non-retryable failure, cancellation, workflow closure and elapsed deadlines can end work before its configured budget is used. The helper does not change retry admission or grant extra time.

Local activities and direct `testing::WorkflowEnvironment::run_activity` calls have no received Server snapshot and report unknown policy. Fresh `run_workflow` tests expose the modeled snapshot recorded in their generated history. These test semantics do not prove a deployed Server sends a policy. See [ActivityRetryInfo](https://rust.durable-workflow.com/durable_workflow/struct.ActivityRetryInfo.html) and [ActivityAttemptLimit](https://rust.durable-workflow.com/durable_workflow/enum.ActivityAttemptLimit.html).

## Stable activity identity and downstream idempotency {#activity-identity}

Rust SDK **4.9.0 or newer** exposes the original received identity through `ActivityContext`. Check the installed crate in `Cargo.lock`; the separately selected installation pin above can be older. These accessors return immutable `Option<&str>` values captured from the original claim, including worker-session activities.

| Accessor | Identity and use |
| --- | --- |
| `activity_execution_id()` | One logical activity execution across retries; use it to deduplicate an external operation. |
| `workflow_id()` | The owning workflow **instance** ID; use it for business correlation. |
| `run_id()` | The owning workflow **run** ID; use it to correlate this particular run. |

Derive a key for a particular operation and pass it to an idempotent downstream API or durable effect ledger. This handler only constructs the key: it does not charge a payment or implement downstream deduplication. It refuses missing activity identity before any effect; an application can instead supply its own explicitly stable business key.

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

When an older Server omits these fields, they remain `None`. Never replace a missing logical activity ID with a per-attempt task ID, attempt ID or attempt number: that would produce a different key on retry. Inline local activities can receive real parent workflow/run IDs, but have no Server activity execution ID before the Server records their command. Server-free activity tests have no received claim identity.

A stable key makes duplicate effects preventable only when the downstream system honors that key. The [retry policy](./activity-options.md#default-attempts) can still run the activity again; this API does not make external work exactly-once, restore heartbeat progress or implement resumable activity checkpoints.

See [ActivityContext identity accessors](https://rust.durable-workflow.com/durable_workflow/struct.ActivityContext.html#method.activity_execution_id) and the [normal installed 4.9.0 receipt](https://github.com/durable-workflow/sdk-rust/issues/139#issuecomment-6367230500) for ordinary/cooperative, local and worker-session controls. See [execution guarantees](../constraints/execution-guarantees.md#service-activity-identity) for the shared idempotency contract.

## Bounded failure reports {#bounded-failure-reports}

These reporting limits require an actually installed **Rust SDK 4.10.1 or newer**. Check the worker’s `Cargo.lock`; a newer client or source checkout does not update an older selected worker. The limits apply to outgoing failure reporting, not incoming history or unrelated business payloads.

| Field or envelope | Maximum |
| --- | --- |
| UTF-8 message, including its marker | 62 KiB |
| Stack where supported | 128 KiB |
| Combined serialized optional details, diagnostics and metadata | 64 KiB |
| Complete encoded failure request body | 1 MiB |

The effective message cap reserves 2 KiB below the original 64 KiB budget for published Server timeline prefixes. JSON escaping, truncation markers, claim identity and all other fields count toward the encoded body. A lower known transport cap can reduce these maxima further. Small reports retain their original content.

Oversized text carries a visible marker. Existing `diagnostics.sdk_failure_truncation`, where the schema supports it, records original byte sizes and omitted fields. Workflow/query-task schemas without diagnostics and plain command messages carry those statistics in the message marker. Avro details remain a complete valid envelope/runtime reference or are omitted whole and marked; base 64 is never cut into a corrupt value.

The original exception type, retry decision and required claim identity are preserved. Low-level consumers can use `Client::fail_activity_task_with_failure` and `Client::fail_workflow_task_with_failure` with the published failure schema. `Error::FailureReporting` explicitly refuses a report whose mandatory data cannot fit; it does not decide the application’s retry outcome or fabricate a smaller identity.

Local failures are bounded before workflow code observes them, including the published Server’s whitespace/NUL normalization. The final request check does not rewrite an already observed local message or another business payload; reporting refuses if those fixed inputs cannot fit.

These SDK reporting bounds do not establish a Core derived-summary storage fix, another SDK’s delivery or Server image adoption. Older workers can still fail to report an oversized failure. See the [published-source policy](https://github.com/durable-workflow/sdk-rust/blob/dd58dd146f1337c3be24ad18fe65e3bb31d78b58/README.md#failure-report-limits) and [shared failure guidance](../failures-and-recovery.md#rust-failure-report-limits).

## Activity failure causes {#activity-failure-causes}

Rust SDK **5.13.0** and later can report why an activity failed with a chain of portable causes. Put `FailureCause` values in the source chain below the `ActivityError` the activity reports, immediate cause first:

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

Workflow code reads them with `ActivityFailure::causes()`, which returns `ActivityFailureCause` values with `failure_type` and `message`:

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

The worker sends causes only when its registration response advertises the `activity_failure_cause_chain` capability, which needs native Server 3.54.0 or later with `DW_ACTIVITY_FAILURE_CAUSES_ENABLED=true`. Local activities never send causes. The list stops at the first link that is not a `FailureCause`, and at the first cause that does not fit the advertised bounds. Strings are never trimmed or truncated. If the Server refuses the list, the worker logs the refusal without the cause text and reports the same failure once more without causes. Causes never change the reported type, details, `non_retryable` flag or retry decision.

Workflow workers register `activity_failure_cause_chain_reader`. Upgrade them before turning the Server setting on. A run that retains causes exports only as the portable envelope: `Client::export_portable_workflow_history(workflow_id, run_id, signing_key)` requests and verifies it, and `WorkflowHistory::from_portable_export` replays it. `Client::export_workflow_history` gets `409 history_export_portable_envelope_required` for such a run. See [Activity failure cause chains](../failures-and-recovery.md#activity-failure-cause-chains) for the rollout order.

## Activity retry backoff {#activity-retry-backoff}

On Native Server 3.35.0 and later, newly scheduled remote activities without a start-to-close, schedule-to-close or heartbeat timeout have a one-hour default attempt deadline. See the [namespace setting and deadline rules](./activity-options.md#default-remote-activity-deadline). Without a retry policy, an activity gets [one attempt](./activity-options.md#default-attempts).

`ActivityRetryPolicy::new(max_attempts)` counts total attempts, including the
first. With `exponential_backoff(initial, coefficient, maximum_interval)`,
passing `None` selects no interval cap. Pass `Some(maximum)` to cap the
intervals explicitly. The default policy remains one attempt with an empty
backoff list.

For nine total attempts, an initial one-second delay, coefficient two and
`None` encode `1, 2, 4, 8, 16, 32, 64, 128` seconds for the eight retries.
The finite attempt budget and original schedule-to-close deadline, when
configured, still bound retries. Arithmetic or protocol overflow returns
`ActivityOptionsErrorKind::BackoffOverflow` during validation.

Replay preserves the complete recorded delay list and compares it and the
other known policy fields exactly. Changing only the maximum is compatible
when the encoded list stays identical. A maximum that changes the list is a
policy change, even if a changed entry was unused. Adding a 60-second cap to
the example changes its list and can refuse replay with
`activity_retry_policy_mismatch`.

See the [Rust retry policy recipe](https://github.com/durable-workflow/sdk-rust/blob/7325699d7f09e57293d66169541d26efdd484f82/README.md#activity-retry-policies)
and the published [ActivityRetryPolicy API](https://rust.durable-workflow.com/durable_workflow/struct.ActivityRetryPolicy.html#method.exponential_backoff).

## Local activities

Rust SDK 3.1.0 adds inline local execution on workers configured with
`Worker::local_activities(true)`. Register callbacks with the ordinary activity
registration methods, then use the workflow context's local activity methods.
See the [runnable example](https://github.com/durable-workflow/sdk-rust/blob/3.1.0/examples/local_activities.rs)
and [LocalActivityOptions reference](https://rust.durable-workflow.com/durable_workflow/struct.LocalActivityOptions.html)
for retry and timeout configuration.

Server records the terminal result for cold replay. Uncommitted local effects
can execute again after worker loss and must be idempotent. Async callbacks
must yield to Tokio. Blocking work needs separate process supervision.
Inline local execution and prepared cooperative local supervision use separate
worker profiles.

## Worker sessions

Enable `Worker::worker_sessions(true)` and declare the requirements your worker
satisfies with `capabilities(...)`. Route remote activities with
`in_worker_session(WorkerSessionOptions::new(session_id))`. The activity context
provides the shared handle through `worker_session()`. Explicit handles support
`create()`, `renew()` and `close(reason)` after worker registration.

Bound worker session count with `max_concurrent_worker_sessions(...)` and session
activity concurrency with `max_concurrent_activities(...)`. Renew idle handles
explicitly. Activity heartbeats also renew the holder lease, preserving the
original absolute TTL. An async callback that yields to Tokio is dropped when
its locally observed lease or TTL expires without requiring application heartbeats.

Session resources live in the holder process. A replacement must rebuild them,
and interrupted external effects need idempotency and attempt fencing. Committed
results replay without rerunning the callback. Graceful shutdown closes held
sessions before deregistration. Local activities cannot use session routing.

Session support starts with Rust SDK 3.2.0. Use Server 2.5.1 or newer. The
[runnable example](https://github.com/durable-workflow/sdk-rust/blob/3.2.0/examples/worker_sessions.rs)
reuses a process-local cache across two typed activities and prints its generation.
See [WorkerSessionOptions](https://rust.durable-workflow.com/durable_workflow/struct.WorkerSessionOptions.html)
and [WorkerSession](https://rust.durable-workflow.com/durable_workflow/struct.WorkerSession.html)
for configuration and lifecycle methods.

## Bounded sticky execution

Enable `Worker::sticky_cache(StickyCacheOptions::new(capacity))` to retain
immutable encoded history for subsequent replay. The cache is disabled by
default. Set `max_history_bytes(...)` and `ttl(...)` to bound retained history
and its lifetime. Allow additional memory for decoding and replay.

The cache uses workflow, run and build identity. Worker replacement, expiry,
eviction or an invalid history cursor falls back to complete durable history.
Terminal workflows and stopped workers discard their entries. Workflow code
must replay correctly with an empty cache.

Support starts with Rust SDK 3.4.0 and the qualified Server baseline. See the
[configuration reference](https://rust.durable-workflow.com/durable_workflow/struct.StickyCacheOptions.html),
[runnable example](https://github.com/durable-workflow/sdk-rust/blob/3.4.0/examples/sticky_execution.rs)
and [portable worker-affinity guide](./portable-worker-affinity.md).

## Prepare the released repository example

The repository's
[`hello_world` example](https://github.com/durable-workflow/sdk-rust/blob/4b2440a5618ccc1c98960ea2e1e62127042c3590/examples/hello_world.rs)
registers a Rust worker, starts a workflow, sends a signal, runs an activity,
reports an activity heartbeat, and waits for the completed result. Because that
example runs the application client and worker in one process, the path
below connects it to a self-hosted Server.

For a reproducible source exercise, obtain the exact crate source recorded by
the qualified tuple. The value below is generated from that machine-readable
authority. The example directory is absolute so the next step can enter
it directly:

<!-- docs-example id="rust.sdk.repository-source" -->
```bash
export DURABLE_WORKFLOW_RUST_VERSION=%%artifact.rustSdkVersion%%
export DURABLE_WORKFLOW_RUST_EXAMPLE_DIR="$PWD/durable-workflow-rust-${DURABLE_WORKFLOW_RUST_VERSION}"
git clone --depth 1 --single-branch --branch "$DURABLE_WORKFLOW_RUST_VERSION" \
  https://github.com/durable-workflow/sdk-rust.git "$DURABLE_WORKFLOW_RUST_EXAMPLE_DIR"
```

## Run the combined example with self-hosted Server

The unmodified `hello_world` example accepts one token for a self-hosted
Durable Workflow Server whose authentication policy allows the same credential
to make workflow commands and poll for work:

<!-- docs-example id="rust.sdk.self-hosted" -->
```bash
cd "$DURABLE_WORKFLOW_RUST_EXAMPLE_DIR"
DURABLE_WORKFLOW_SERVER_URL=http://localhost:8080 \
DURABLE_WORKFLOW_AUTH_TOKEN=dev-token \
cargo run --example hello_world
```

The example uses the `default` namespace provisioned by the local Server
quickstart. Use `DURABLE_WORKFLOW_TASK_QUEUE` to override its default
`rust-workers` task queue.

## Start with server-enforced workflow timeouts

The Rust SDK provides `WorkflowStartOptions` and
`Client::start_workflow_with_options` for workflow deadlines that the server
enforces even after the starting process exits. Execution timeout covers the
whole workflow instance, including continue-as-new runs; run timeout covers one
run and is recomputed when a new run begins.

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

`Client::start_workflow` leaves both timeouts unset. Use whole seconds to set a deadline, or pass `0` to clear that option. When both timeouts are set, the run timeout cannot exceed the execution timeout. The SDK omits unset timeouts. The server applies its policy for the namespace, and a timeout with no applicable limit is unbounded. See [Timeouts](/docs/features/timeouts) for deadline and continue-as-new behavior.

`WorkflowStartOptions` also sets the new run's memo with `.memo(key, value)`
and its search attributes with `.search_attributes(update)`, from a typed
`SearchAttributeUpdate`. Each is sent only when it has an entry, so a describe
or a visibility query sees them before the run's first workflow task.
`Client::signal_with_start` takes them in `SignalWithStartOptions.start`. A search-attribute delete
has no meaning at start and is refused before anything is sent. A start that
returns an existing open run keeps that run's memo and search attributes.

These are workflow policy, not HTTP or result-polling timeouts. In particular,
`WorkflowResultOptions::timeout` only stops the local `result()` call from
waiting. It does not close, cancel, or otherwise change the workflow run. The
caller can inspect the returned identity and wait again. An execution or run
deadline configured with `WorkflowStartOptions` is durable server state; when
it expires, the server closes the run with a terminal `timed_out` outcome.

## Deterministic parallel groups

`WorkflowContext::parallel` and its `join` alias compose activities, child
workflows, timers, mixed groups, and nested groups without adding a new Server
command. Constructors on `ParallelOperation` defer every leaf until the entire
tree is known:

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

Every leaf carries the shared stable group identity plus its complete
outer-to-inner path. Successful results retain nested input shape and order.
`Error::ParallelFailed` preserves the typed leaf cause, deterministic member
path, group path, and completed siblings. Pending and completed histories replay
without rescheduling; exact duplicates and late completions do not change the
chosen positional outcome.

## Durable first-completion selection

`WorkflowContext::select` and `select_keyed` start two members together, such
as an activity, a child workflow, a timer, a signal, a condition wait or a
group of child workflows, then resume from the winner recorded by the runtime.
Native Server admits only the pairs it lists in `selection_member_pairs` and
refuses other shapes with `development_selection_shape_unqualified`; see
[selection pairs](../features/concurrency.md#selection-pairs):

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

`SelectionResult` preserves the stable key/index, operation kind and identity,
typed value or failure, and a `DurableOperationHandle` for every member. A loser
continues unless workflow code later awaits `handle.await_result()` or awaits
`handle.cancel()`. The cancellation future resolves to unit; only committed
`SelectionOperationCancelled` history proves cancellation won. Replay advances
past an unmarked request, and `await_result()` still returns a completion that
committed first. Restart and replay consume the persisted winner; later or
duplicate terminal events cannot change it.

## Service operations {#service-operations}

From version 4.0.0, `ctx.call_nexus_service_with_options` calls an operation
that a namespace publishes in the service catalog (Nexus), and
`ctx.call_nexus_service` calls one in the workflow's own namespace. See
[Cross-namespace service calls](./service-operations.md) for publishing one.
Replay returns the recorded outcome without calling again:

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

A failed call returns `Error::NexusOperationFailed`, whose `status`,
`exception_type` and `message` describe the failure and whose
`service_call_id` names the call.

The call waits for the result by default. With `options.wait_for` set to
`NexusWaitFor::Accepted`, it returns once the call is admitted, and the call's
later outcome doesn't reach the workflow. On a Server that doesn't run service
calls, it returns `Error::ServiceOperationsUnavailable` and sends nothing.

## Saga compensation

Register a compensation only after the corresponding forward activity has
completed, then give the forward result to `Saga::finish`:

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

Handled failure runs the existing activity command in
reverse registration order, one compensation at a time. Compensation stops at
its first failure. `Error::SagaCompensationFailed` preserves both typed errors,
the compensation activity type, and its registration order through restart and
replay.
Terminal `cancel_workflow` does not resume workflow code to run compensations.

## Deterministic side effects and version markers

The Rust SDK records small non-deterministic values
with `WorkflowContext::side_effect` and derives deterministic UUIDv4 values
with `WorkflowContext::uuid_v4`. A cold replay decodes the recorded value
instead of invoking the callback again; reordered, missing, duplicate, or
codec-incompatible markers return a typed `Error::NonDeterministicReplay`.

Use `WorkflowContext::get_version(change_id, min_supported, max_supported)` to
keep old and new workflow branches replay-compatible during a rollout. New
runs record `max_supported`; existing runs reuse the durable marker.
`patched(change_id)` provides the boolean rollout form, and
`deprecate_patch(change_id)` preserves the marker after the legacy branch has
drained. See [Side Effects](/docs/features/side-effects/) and
[Versioning](/docs/features/versioning/) for the shared durable semantics.
Before raising `min_supported` or removing a `patched()` branch, use the
[version-usage check](/docs/features/versioning/#check-version-usage) to find
open runs that still depend on it; from 6.8.0,
`Client::workflow_version_usage(VersionUsageOptions::new(workflow_type, change_id, min_version))`
reads it, one page per call. Markers recorded by the Rust SDK are classified
the same way as markers from other SDKs.

## Replay-aware workflow logging {#workflow-logging}

Rust SDK 4.17.0 adds `ctx.logger().info("message")` for observations from workflow code. It routes to the application's existing `tracing` subscriber using target `durable_workflow::workflow`, with SDK-bound immutable `namespace`, `workflow_instance_id` and `workflow_run_id` fields. Configure the host subscriber; the SDK installs no global subscriber.

Ordinary log calls execute again as a worker reconstructs workflow history. The workflow logger stays quiet for committed-prefix, query/offline and completed-history replay, including cold worker replacement, and outside an active invocation. It can emit only in new execution beyond that prefix with a complete bound run identity. `ctx.replay_state()` observes that live consumed-history boundary rather than a Boolean fixed when the task starts:

| `WorkflowReplayState` | Observation |
| --- | --- |
| `Replaying` | Reconstructing committed history or a query; workflow logs are suppressed. |
| `Executing` | New execution beyond the committed prefix; an uncommitted task retry can repeat logs. |
| `Unavailable` | Outside this workflow invocation, or the state cannot be read safely; workflow logs are suppressed. |

Keep durable command order independent of this observation state and log delivery. A log from an uncommitted attempt can repeat after a crash or retry, so the logger is not an exactly-once outbox. Keep application handlers bounded and nonblocking, for example with an application-owned logging queue. Unwinding subscriber panics are isolated from the workflow result; process aborts and blocking handlers remain application responsibilities.

See the [published logging guide](https://github.com/durable-workflow/sdk-rust/blob/4.17.0/README.md#workflow-logging), [WorkflowLogger API](https://rust.durable-workflow.com/durable_workflow/struct.WorkflowLogger.html) and [WorkflowReplayState API](https://rust.durable-workflow.com/durable_workflow/enum.WorkflowReplayState.html). [Registry lifecycle/deadline controls](https://github.com/durable-workflow/sdk-rust/pull/269#issuecomment-6868388853) and [four-process logging acceptance](https://github.com/durable-workflow/sdk-rust/pull/269#issuecomment-6868494262) were recorded on the named native Server 3.10.0 linux/amd64 tuple. Other bindings and broader replay/producer qualification retain their own scope.

## Replay-safe workflow time {#replay-safe-workflow-time}

`WorkflowContext::replay_now()` returns replay-safe UTC business time as
`Result<DateTime<Utc>>`. At ordinary entry it is the run's start (for a redrive successor, the original run's start) from the task's `replay_clock` (Server 3.6.0 and later). After each supported consumed
durable step (activities, timers, child workflows, validated groups) it is that
step's recorded time. A condition wait marked for the v1 resolution clock
returns its recorded resolution instant when a signal satisfies it (Rust SDK
5.1.0 and later, with native Server 3.34.0 or Workflow 2.48.0). Any other
satisfied condition wait keeps the previous value, and a condition wait that
times out returns its timeout timer's recorded time (Rust SDK 4.31.0 and
later). See [Condition waits](./python.md#condition-wait-clock).
A satisfied signal wait also keeps the previous value (Rust SDK 4.32.0 and
later), because the Server records `SignalApplied` only when the resuming
workflow task completes. Earlier releases replay the `SignalApplied` time, which
their first execution could not read. Repeated reads between
durable steps return the same value, and every replay returns the same values.
After `select()` or `select_keyed()`, the clock returns the recorded selection
decision's time (Rust SDK 4.29.0 and later), even when a losing member finishes
later. Order emitted events by stream offset, outbox sequence or a
workflow-local counter, not by this timestamp.

Where the SDK cannot prove the time, it returns `Error::ReplayClockUnavailable`.
That includes inline and local operations (side effects, version markers, local
activities, memos), which stay unavailable until Core defines a persisted time
for them. A clock read right after such a step is not portable across runners or
mixed fleets; see
[Clock reads after inline steps are not portable](./python.md#inline-step-clock-reads).
Offline replay supplies a carrier with
`WorkflowHistory::replay_clock(carrier)`. See the
[cross-SDK clock semantics](./python.md#advancing-replay-clock) for the full
list, the query and validation rule, release status and the upgrade note.

## Rust determinism rules {#rust-determinism-rules}

A replay must produce the same durable commands in the same order for the recorded input and history. Rust's ordinary collections, clocks and concurrency primitives do not automatically preserve that contract:

| Pattern in workflow code | Durable replacement |
| --- | --- |
| Scheduling while iterating a `HashMap` | Sort keys first or use a `BTreeMap`. |
| System-clock reads, `thread_rng` or a new UUID | `ctx.replay_now()` for business time; record other values with `ctx.side_effect(...)`, or use an activity. |
| `tokio::time::sleep` or `std::thread::sleep` | `ctx.sleep(...)` or `ctx.start_timer(...)`. |
| `tokio::select!` or racing ordinary futures | `ctx.select(...)` or `ctx.select_keyed(...)`. |
| Untracked concurrent durable calls | `ctx.parallel(...)` with stable input ordering. |
| Network, filesystem or mutable external I/O | A registered activity. |
| Changing existing command order on deployment | A stable `ctx.get_version(...)` branch, tested against recorded history. |

Activities still need idempotent external effects; determinism does not make a repeated payment or file write safe. See [idempotency versus determinism](../constraints/idempotent-vs-deterministic.md).

## Offline tests and replay {#offline-testing-and-replay}

These APIs require Rust SDK **4.5.0 or newer**. Check `Cargo.lock`: the separate installation tuple above may select an older crate without them. The [normal installed 4.5.0 receipt](https://github.com/durable-workflow/sdk-rust/issues/105#issuecomment-6362112580) verifies twelve Server-free controls, this compiled example and a real Server 2.11.0 export/replay. It does not promote a new Server/SDK tuple.

### Activity and workflow unit tests {#rust-activity-workflow-tests}

`testing::WorkflowEnvironment` runs registered workflows and activities in the current process. Use `from_worker(worker)` to reuse the application's registrations, or register callbacks directly; `worker_mut()` exposes the normal typed registration APIs. Mocks are explicit: real activity callbacks execute their own code, so replace external effects deliberately.

Use `durable-workflow = "=4.5.0"` for the qualified recipe, Tokio with `macros`, `rt-multi-thread` and `time`, and `serde_json = "1"` for the export helper below. Save the released example as `examples/workflow_testing.rs` and run `cargo run --example workflow_testing`:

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

Direct `run_activity` executes one attempt. Within `run_workflow`, recorded retry policy applies before a terminal failure reaches workflow code. Real or mocked remote/local activity failures use typed `Error::ActivityFailed`, with exception type, attempt number and non-retryable metadata; an uncaught workflow error keeps its original Rust variant. Heartbeats are captured locally. Use the `*_avro_value` variants when JSON cannot preserve the original Avro value.

### Replay an exported run {#rust-replay-export}

Register the candidate workflow, then load a self-contained JSON bundle from `dw workflow:history-export` or `Client::export_workflow_history(workflow_id, run_id).await?`. Add this helper to the example above; it uses those imports and expects a completed fixture:

```rust
fn replay(env: WorkflowEnvironment) -> std::result::Result<(), Box<dyn std::error::Error>> {
let export = serde_json::from_slice(&std::fs::read("workflow-history.json")?)?;
let history = WorkflowHistory::from_export(export)?;
let report = env.replay(&history)?;
assert!(report.completed); // A running snapshot can remain durably pending.
Ok(())
}
```

For raw history, combine **all pages** and use `WorkflowHistory::from_history("hello", original_input, response)`, supplying the original task queue when absent. Keep original input and recorded results; pruned/redacted payloads, unresolved external references and remaining page tokens are refused. The SDK export helper resolves payload references while downloading. Replay itself contacts no Server and runs no activity callbacks.

Replay uses the worker's decoding, side-effect, version-marker and recorded select-resolution paths. Changed or reordered commands return `Error::NonDeterministicReplay(ReplayFailure)` with `sequence`, `expected` and `actual`; the installed real-export control finds a changed activity at sequence 3. New commands beyond the snapshot also fail. An open snapshot may report a durably pending prefix rather than completion: assert the expected outcome, and use fresh in-process execution plus integration tests for new branches. See the [released replay controls](https://github.com/durable-workflow/sdk-rust/blob/4.5.0/tests/workflow_testing.rs).

### Execution limits {#rust-test-execution-limits}

Timer and retry delays are skipped. Parallel callbacks run in command order, so this environment does not test scheduling races or performance. It does not simulate queues, leases or deployment behavior. Activity callbacks must yield; `max_steps(n)` bounds durable turns, commands and attempts (default 10,000), while `tokio::time::timeout` can bound asynchronous callback time.

Activity-timeout simulation, **new select races**, signals, children, services, sessions, continue-as-new and cancellation need integration tests; unsupported commands return `Error::Testing`. A recorded select winner can replay even though a new select race is not simulated. Keep live-runtime tests for those boundaries. See the [testing API](https://rust.durable-workflow.com/durable_workflow/testing/index.html) and [released execution contract](https://github.com/durable-workflow/sdk-rust/blob/4.5.0/README.md#testing-without-a-server).

## Entry compatibility and recovery {#entry-compatibility-and-recovery}

**Released support.** Rust SDK 3.5.6 introduced the entry safeguard below, with routing and recovery support in Server 2.9.9. These are minimum feature versions; install current stable releases for security fixes.

`Worker::register_typed_workflow` and the typed stateful adapters deserialize recorded input before invoking the application handler or its state factory. An incompatible input shape reports task failure type `WorkflowEntryArgumentsMismatch` and reason `workflow_entry_arguments_mismatch`, without submitting `fail_workflow`. The SDK's local error is `Error::HandlerType` for workflow input, with the workflow and expected Rust type rather than the recorded value. Raw workflow handlers are not given new Rust signature checks. An error returned by a successfully entered application handler remains an ordinary workflow failure, even if its text resembles the entry diagnostic.

The managed worker automatically advertises `workflow_entry_arguments_validation`. A qualified Server retains the failed task as replay-blocked and leaves the original run nonterminal. Older runtimes may retry the task instead, so the SDK alone does not establish the complete recovery contract.

Use `Client::describe_workflow_run(workflow_id, run_id)` to inspect the original and the selected-run debug endpoint for the task reason. Restore compatible input decoding and code before calling `Client::repair_workflow_run(workflow_id, run_id)` in the [recovery procedure](../failures-and-recovery.md#service-entry-recovery). It returns `repair_dispatched` or `repair_not_needed`, and refuses a run that is no longer current with `historical_run_command_rejected`. Keep original input, history, namespace, queue, build and deadlines; version durable-command changes inside a compatible handler and qualify cold replay. See [definition routing](./worker-compatibility-routing.md#definition-fingerprint-evolution).

## Cancel, terminate, and handle terminal outcomes

Service-mode `cancel_workflow` and `terminate_workflow` both close the run
immediately. They record distinct terminal outcomes, but neither asks workflow
code to run cleanup. Use `request_cancellation()` with cooperating workers for
bounded workflow cleanup. See the
[cooperative cancellation guide](/docs/polyglot/cancellation) for operation
policies, supervision and recovery. To cancel part of a workflow while the run
keeps going, use a
[cancellation scope](/docs/polyglot/cancellation#cancellation-scopes).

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

Instance-targeted `cancel_workflow` and `terminate_workflow` resolve the
current run on the server. For selected-run safety, call
`cancel_workflow_run` or `terminate_workflow_run`, or use a handle's
`cancel_selected_run` and `terminate_selected_run` methods. If a selected run
is stale, `Error::WorkflowCommandRejected` exposes the stable
`historical_run_command_rejected` reason together with workflow ID, run ID,
target scope, HTTP status, and the response body.

Successful `WorkflowHandle::result` calls continue to return the decoded JSON
value. Match the typed terminal variants for every other outcome. Branch on
the stable reason and category fields instead of display text:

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

Each terminal outcome carries workflow and run identity. It also retains the
public reason, failure category and identity, exception type and class,
non-retryable state, message, and exception payload when the server supplies
them. A local wait deadline has reason `result_wait_timeout` and category
`client_timeout`; a server timeout is a terminal `timed_out` run whose stable
reason is `execution_timeout` or `run_timeout`.

Handles returned by either start method retain the selected `run_id`.
`WorkflowHandle::result` describes that run-specific route, so reusing the same
workflow ID for a newer run cannot make a wait silently report the newer run's
outcome. Preserve both `outcome.workflow_id` and `outcome.run_id` in logs,
metrics, and retry records; use instance-level lookups only when following the
current run is intentional.

## Workflow updates

Rust supports durable updates across application-client, selected-handle, and
worker-authoring roles. Use `Client::update_workflow` or
`WorkflowHandle::update` for JSON-compatible values, and the matching
`update_workflow_avro_value` or `update_avro_value` methods for explicitly
typed Avro values.

Workers register named handlers with `Worker::register_update`; use
`register_update_avro_value` when the handler consumes and returns Avro values
directly. An update is a durable, result-bearing workflow mutation. It is
separate from fire-and-forget signals and read-only replayed queries.

### Update input and replay failures {#update-input-and-replay-failures}

This behavior applies to Rust SDK 5.4.0 and later.

If the worker cannot decode the arguments of an accepted update, it fails that
update with `update_argument_decode_failed` and a fixed message. The workflow
run continues. Clients can call `Error::update_execution_failure()` to read the
failure receipt and its workflow, run, update, and failure IDs. When an Avro
update handler binds its own arguments, it can return
`Error::UpdateArgumentDecode` for a failed binding.

Without payload protection, Native Server refuses arguments that do not match
the run's handler contract at submission with `invalid_update_arguments`. The
worker never claims that update. With payload protection, the worker checks
the arguments.

On Native Server 3.35.0, the caller's failed update receipt carries a failure
message and ID. The exception type appears in the unprotected
`UpdateCompleted` history event only. With payload protection, Native records
`ProtectedUpdateFailed` and returns the generic message “Protected update
execution failed.” [Server #1508](https://github.com/durable-workflow/server/issues/1508)
tracks preserving the fixed code for protected failures.

If a worker cannot decode a committed update's input or result, the workflow
task reports `payload_type_mismatch` and the history event sequence. A
compatible worker can resume the same run. During replay, the workflow reads
committed arguments through `WorkflowContext::updates` or
`updates_avro_value`. Update handlers run only for newly claimed updates.

### Update validators {#update-validators}

Rust SDK 4.25.0 and later let a worker refuse an update before it is
accepted. Register a validator with `Worker::register_update_validator`, after
the update handler of the same name:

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

`register_update_validator_avro_value` takes Avro values. A replayed-state validator,
`register_replayed_update_validator::<S>`, reads a detached copy of the
workflow's replayed state; it must use the same state type as the replayed
workflow. The worker advertises the validator, refuses registration when the
Server doesn't advertise synchronous update validation, and polls workflow and
update-validation tasks together. For each validation task, it runs only the
validator:

- `Ok(())` approves the update and the Server accepts it.
- An `UpdateRejection` rejects it with `update_validator_rejected`, the
  message, type and validation errors. The update is never accepted and its
  handler never runs. The Server records the rejection only as an
  `UpdateRejected` audit event.
- A validator that adds a workflow command is refused with
  `UpdateValidatorCommandRefused`, and a panic or replay failure reports
  `update_validation_worker_failed`.

On the client, `Error::update_validator_rejection()` returns the rejection's
message, validation errors and IDs, and `Error::is_update_validation_failed()`
covers timeouts and worker failures. An ordinary failed update matches neither.
Validators never run during replay. Worker interceptors wrap update validation
tasks through `execute_update_validation_task`; they see the validator's decision
but can't change it.

## Payload envelope

Workflow input, signals, activities, queries, and results use the published
`PayloadEnvelope` contract: a `codec` plus encoded `blob`. The SDK's default
`avro` path uses its declared `apache-avro` dependency and the platform's
fixed versioned Value schema; do not hand-roll the blob or replace the envelope
with an implementation-specific record.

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

`start_workflow` and `start_workflow_with_options` apply this envelope
automatically to their serializable input. Use the public helpers only when a
program needs to exchange an envelope directly.

When the requested Serde type is a map such as `BTreeMap` or `HashMap`, Rust can decode an empty PHP array (`[]`) as an empty map, including in a nested field. A nonempty list still fails to decode into a map. Rust encodes an empty map as an Avro map, and decoding to `serde_json::Value` preserves the distinction between `[]` and `{}`.

### Decode limits {#avro-decode-limits}

From 6.5.0, the binary Avro decoder enforces the limits that every Durable Workflow SDK shares. One payload decodes to at most 1,048,576 values, counting each value and each map key once, or it is refused with `avro_value_limit_exceeded`. An array or map block that declares more items than the bytes left in the payload is refused with `avro_block_count_exceeds_input` before anything is allocated, and nesting stays capped at 1,024 levels. Every refusal is an `Error::Codec` whose message starts with its code. `AvroDecodeLimits::new().with_max_values(n).with_max_depth(d)` builds the limits, and `set_avro_decode_limits(...)` sets them for the whole process before any client or worker runs. `with_max_depth` can only lower the nesting cap, for example to 64, and a lower limit also refuses payloads already recorded in workflow histories.

## Activity heartbeats {#activity-heartbeats}

For remote activities, `ActivityContext::heartbeat(...).await` returns a `Result<ActivityHeartbeatResponse>`. Propagate errors and inspect `should_stop()` on a successful response. Direct request failures include `Error::Transport` and typed `Error::ActivityTaskRejected` HTTP refusals. A cooperatively supervised claim can instead return `Error::ActivityExecutionAbandoned` when heartbeat or ownership checks fail. Stop external work after losing authority. Do not assume a callback always reaches application cleanup code.

The first heartbeat window starts at runtime claim, before task delivery. A recorded heartbeat uses its runtime timestamp, not the caller's receipt time. Choose a cadence well inside the configured timeout, bound each work/I/O step and allow for scheduling, request latency and any transport retries. Follow the [cadence guidance](../features/heartbeats.md#heartbeat-cadence-and-receipts). No automatic progress-heartbeat or batching schedule is promised.

On cancellation, release process-local resources when execution still permits it and return promptly. A late completion is rejected by durable state and cannot turn a cancelled or terminated run into success. Managed workers continue polling after that definitive rejection and restart.

### Resume from an acknowledged heartbeat {#resume-activity-checkpoint}

When the worker and Server support heartbeat resume version 1, a heartbeat with application details can commit a checkpoint for the logical activity execution. At the start of a retry, use `ctx.last_heartbeat_checkpoint()` to read the fixed snapshot and its original acknowledgement time. A supported claim with no recorded details returns `Ok(None)`. A context without the contract reports `ActivityHeartbeatResumeUnavailable`.

If a heartbeat acknowledgement is lost, resume from what Server committed. Activity retry policy and deadlines still apply. Use stable idempotency keys and check the provider’s receipt before repeating an external operation. The external operation has its own commit boundary. [Activity retries and idempotency](../constraints/execution-guarantees.md#activity-execution-is-at-least-once). [SDK checkpoint example](https://github.com/durable-workflow/sdk-rust/blob/4.25.0/README.md#acknowledged-activity-checkpoints).

When an external operation requires exclusive ownership, have the provider reject stale fencing tokens.

For server images, authentication, and production topology, continue with the
[server setup guide](/docs/polyglot/server).
