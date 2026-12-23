---
sidebar_position: 5
title: Rust SDK
description: Installieren Sie das Rust SDK, starten Sie einen Worker, und lesen Sie, was anders ist als in den anderen Sprachen.
tags:
  - Rust
  - SDK
  - workers
  - polyglot
keywords:
  - sample-app
  - Rust SDK
  - durable-workflow-Crate
  - Rust-Worker
  - crates.io
---

# Rust SDK {#rust-sdk}

Wenn Sie neu sind, arbeiten Sie zuerst den
[Schnellstart](/docs/quickstart/#choose-one-language) und [Ihren zweiten
Workflow](/docs/second-workflow/) durch, beide in Rust. Diese Seite enthält
einen vollständigen Worker für einen echten Dienst und erklärt, was in Rust
anders ist. Die [Rust-Dokumentation](https://rust.durable-workflow.com/) enthält
den ganzen Leitfaden und alle Typen und Methoden.

Sie kennen Workflows aus Laravel für Rust? Lesen Sie [Von Laravel-Workflows umsteigen
(Rust)](./rust-coming-from-laravel-workflows.md).

## Installieren {#install}

```bash
%%artifact.rustCargoAddCommand%%
```

Das SDK braucht Rust 1.89 oder neuer. Das Beispiel unten braucht außerdem
`tokio` mit den Features `macros`, `rt-multi-thread` und `time` sowie `serde`
mit `derive`.

## Verbinden und einen Worker starten {#worker}

Das SDK liest von sich aus keine Umgebungsvariablen. Lesen Sie sie in Ihrem
Programm, mit den [Namen, die alle SDKs verwenden](./sdk-environment.md):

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

`cargo run` startet den Worker, `cargo run -- start` startet eine Bestellung und
wartet auf ihr Ergebnis.

- **Typen:** `register_typed_workflow` und `register_typed_activity` wandeln die
  Eingabe in Ihre eigenen Typen um. Passt eine aufgezeichnete Eingabe nicht zum
  Typ, bleibt der Lauf offen und wartet auf korrigierten Code.
- **Wie viel gleichzeitig läuft:** standardmäßig zehn Workflow-Tasks und zehn
  Aktivitäten.
- **Beenden:** Mit `stop_signal()` nimmt der Worker bei SIGTERM oder Strg+C
  keine neuen Tasks mehr an und lässt den laufenden 25 Sekunden Zeit, fertig zu
  werden. Geben Sie Ihrem Container etwas mehr Zeit, bevor er zwangsweise
  beendet wird. Mit `run()` werden laufende Aktivitäten abgebrochen.

## Was in Rust anders ist {#differences}

### Code, der einen Replay verträgt {#rust-determinism-rules}

Nach einem Neustart führt der Worker Ihren Workflow noch einmal von vorn aus,
mit den aufgezeichneten Ergebnissen. Dabei muss er dieselben Schritte in
derselben Reihenfolge machen. Schreiben Sie in einem Workflow:

| Statt | So |
| --- | --- |
| `SystemTime::now()`, `Utc::now()` | `ctx.replay_now()` |
| `Uuid::new_v4()`, `rand` | `ctx.uuid_v4()`, `ctx.side_effect(…)` |
| `tokio::time::sleep` | `ctx.sleep(…)` |
| `tokio::join!`, `tokio::spawn` | `ctx.parallel(…)` |
| `tokio::select!` | `ctx.select(…)`, `ctx.select_keyed(…)` |
| einer Schleife über eine `HashMap`, die Schritte startet | eine `BTreeMap` oder sortierte Schlüssel |
| HTTP, Dateien, einer Datenbank | eine Aktivität |

Bevor Sie die Schritte eines Workflows ändern, der offene Läufe hat, lesen Sie
[Einen Workflow ändern, während Läufe offen sind](../features/versioning.md).

### Code, der einen Thread blockiert {#blocking-code}

Aktivitäten laufen auf Tokio. Eine lange Berechnung oder eine blockierende
Bibliothek hält die anderen Tasks des Workers auf, und auch seine Heartbeats.
Lagern Sie sie wie im Beispiel in `tokio::task::spawn_blocking` aus.

### Leere Listen aus PHP {#empty-php-arrays}

PHP kann eine leere Liste nicht von einer leeren Map unterscheiden. Ist Ihr Typ
eine `HashMap` oder `BTreeMap`, nimmt das SDK eine leere Liste als leere Map an.

### Ein älterer Server {#older-server}

Das SDK spricht Version 1.20 des Worker-Protokolls. Für einen Server, der nur
1.19 anbietet, setzen Sie im Client-Builder mit `worker_protocol_version` den
Wert `WorkerProtocolVersion::V119`.

## Mehr in der Rust-Dokumentation {#more}

| Sie möchten wissen | Seite |
| --- | --- |
| Wie Sie Signale und Updates senden und mit eigenen Typen lesen | [Messages](https://rust.durable-workflow.com/durable_workflow/guide/messages/index.html) |
| Wiederholungen und Aktivitäten mit mehr als einem Argument | [Activities](https://rust.durable-workflow.com/durable_workflow/guide/activities/index.html) |
| Eigene Fehlertypen und Ursachen, die ein Workflow lesen kann | [Errors](https://rust.durable-workflow.com/durable_workflow/guide/errors/index.html) |
| Grenzen für einen Worker | [Workers](https://rust.durable-workflow.com/durable_workflow/guide/workers/index.html#how-many-tasks-run-at-once) |
| Protokolle, Metriken und eigener Code rund um jeden Task | [Observing](https://rust.durable-workflow.com/durable_workflow/guide/observing/index.html) |
| Wie Sie Läufe finden, ihre Historie lesen und Namespaces verwalten | [Operations](https://rust.durable-workflow.com/durable_workflow/guide/operations/index.html) |
| Die Zeit in einem Workflow | [Versioning](https://rust.durable-workflow.com/durable_workflow/guide/versioning/index.html#the-time-in-a-workflow) |
| Wie Sie Workflows ohne Server testen und aufgezeichnete Läufe erneut abspielen | [Testing](https://rust.durable-workflow.com/durable_workflow/guide/testing/index.html) |

Was in jeder Sprache gleich funktioniert, etwa Signale, Timer und
Kind-Workflows, steht unter [Workflows
erstellen](../defining-workflows/workflows.md), mit Beispielen in Rust.

## Von einer älteren Hauptversion umsteigen {#upgrade}

[Von 5 auf 6](https://github.com/durable-workflow/sdk-rust/blob/main/docs/migrate-5-to-6.md)
und [von 4 auf 5](https://github.com/durable-workflow/sdk-rust/blob/main/docs/migrate-4-to-5.md).

## Die Sample App ausprobieren {#try-the-sample-app}

[`rust-axum`](https://github.com/durable-workflow/sample-app/tree/main/apps/rust-axum)
ist eine Anwendung mit axum,
[`rust-laravel`](https://github.com/durable-workflow/sample-app/tree/main/apps/rust-laravel)
eine mit Laravel for Rust. In einem Klon der Sample App:

```bash
scripts/dev rust-axum
```
