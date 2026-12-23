---
sidebar_position: 5
title: Rust SDK
description: Install the Rust SDK, run a worker, and see what's different from the other languages.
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

If you're new, do the [Quickstart](/docs/quickstart/#choose-one-language) and
[Your second workflow](/docs/second-workflow/) first, both in Rust. This page has a complete worker for a
real service, and what's different in Rust. The [Rust documentation](https://rust.durable-workflow.com/)
has the full guide and every type and method.

You know workflows from Laravel for Rust? See [Coming from Laravel workflows](./rust-coming-from-laravel-workflows.md).

## Install

```bash
%%artifact.rustCargoAddCommand%%
```

The SDK needs Rust 1.89 or newer. The example below also needs `tokio` with the features `macros`,
`rt-multi-thread` and `time`, and `serde` with `derive`.

## Connect, and run a worker {#worker}

The SDK reads no environment variables by itself. Read them in your program, with the
[names that every SDK uses](./sdk-environment.md):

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

`cargo run` starts the worker, `cargo run -- start` starts an order and waits for its result.

- **Types:** `register_typed_workflow` and `register_typed_activity` turn the input into your own types. If
  recorded input doesn't fit the type, the run stays open and waits for corrected code.
- **How much runs at once:** ten workflow tasks and ten activities by default.
- **Stopping:** with `stop_signal()`, the worker takes no new tasks on SIGTERM or Ctrl+C and gives the running
  ones 25 seconds to finish. Give your container a little longer before it is killed. With `run()`, running
  activities are cut off.

## What's different in Rust {#differences}

### Code that can be replayed {#rust-determinism-rules}

After a restart, the worker runs your workflow again from the beginning, with the recorded results. It must
then take the same steps in the same order. In a workflow, write:

| Instead of | This |
| --- | --- |
| `SystemTime::now()`, `Utc::now()` | `ctx.replay_now()` |
| `Uuid::new_v4()`, `rand` | `ctx.uuid_v4()`, `ctx.side_effect(…)` |
| `tokio::time::sleep` | `ctx.sleep(…)` |
| `tokio::join!`, `tokio::spawn` | `ctx.parallel(…)` |
| `tokio::select!` | `ctx.select(…)`, `ctx.select_keyed(…)` |
| a loop over a `HashMap` that starts steps | a `BTreeMap`, or sorted keys |
| HTTP, files, a database | an activity |

Before you change the steps of a workflow that has open runs, read [Versioning](../features/versioning.md).

### Code that blocks a thread {#blocking-code}

Activities run on Tokio. A long calculation or a blocking library stops the other tasks of the worker, and
its heartbeats too. Put it into `tokio::task::spawn_blocking`, as in the example.

### Empty lists from PHP {#empty-php-arrays}

PHP can't tell an empty list from an empty map. If your type is a `HashMap` or `BTreeMap`, the SDK accepts an
empty list as an empty map.

### An older Server {#older-server}

The SDK speaks version 1.20 of the worker protocol. For a Server that offers only 1.19, set
`WorkerProtocolVersion::V119` with `worker_protocol_version` on the client builder.

## More in the Rust documentation {#more}

| You want to know | Page |
| --- | --- |
| Send signals and updates, and read them with your own types | [Messages](https://rust.durable-workflow.com/durable_workflow/guide/messages/index.html) |
| Retries, and activities with more than one argument | [Activities](https://rust.durable-workflow.com/durable_workflow/guide/activities/index.html) |
| Your own error types, and causes a workflow can read | [Errors](https://rust.durable-workflow.com/durable_workflow/guide/errors/index.html) |
| Limits for a worker | [Workers](https://rust.durable-workflow.com/durable_workflow/guide/workers/index.html#how-many-tasks-run-at-once) |
| Logs, metrics, and code around every task | [Observing](https://rust.durable-workflow.com/durable_workflow/guide/observing/index.html) |
| Find runs, read their history, manage namespaces | [Operations](https://rust.durable-workflow.com/durable_workflow/guide/operations/index.html) |
| The time in a workflow | [Versioning](https://rust.durable-workflow.com/durable_workflow/guide/versioning/index.html#the-time-in-a-workflow) |
| Test workflows without a Server, and replay recorded runs | [Testing](https://rust.durable-workflow.com/durable_workflow/guide/testing/index.html) |

What works the same in every language, such as signals, timers and child workflows, is under
[Building workflows](../defining-workflows/workflows.md), with Rust examples.

## Upgrade from an older major version {#upgrade}

[From 5 to 6](https://github.com/durable-workflow/sdk-rust/blob/main/docs/migrate-5-to-6.md) and
[from 4 to 5](https://github.com/durable-workflow/sdk-rust/blob/main/docs/migrate-4-to-5.md).

## Try the Sample App

[`rust-axum`](https://github.com/durable-workflow/sample-app/tree/main/apps/rust-axum) is an axum app, and
[`rust-laravel`](https://github.com/durable-workflow/sample-app/tree/main/apps/rust-laravel) a Laravel for Rust
app. In a clone of the Sample App:

```bash
scripts/dev rust-axum
```
