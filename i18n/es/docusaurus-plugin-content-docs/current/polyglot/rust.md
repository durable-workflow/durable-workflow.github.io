---
sidebar_position: 5
title: SDK de Rust
description: Instala el SDK de Rust, ejecuta un worker y descubre qué cambia respecto a los demás lenguajes.
tags:
  - Rust
  - SDK
  - workers
  - polyglot
keywords:
  - sample-app
  - SDK de Rust
  - crate durable-workflow
  - worker Rust
  - crates.io
---

# SDK de Rust {#rust-sdk}

Si estás empezando, haz primero el [Inicio
rápido](/docs/quickstart/#choose-one-language) y [Tu segundo
workflow](/docs/second-workflow/), ambos en Rust. Esta página contiene un worker
completo para un servicio real y explica qué es diferente en Rust. La
[documentación de Rust](https://rust.durable-workflow.com/) contiene la guía
completa y todos los tipos y métodos.

¿Conoces los workflows de Laravel para Rust? Consulta [Migrar desde los workflows de
Laravel (Rust)](./rust-coming-from-laravel-workflows.md).

## Instalar {#install}

```bash
%%artifact.rustCargoAddCommand%%
```

El SDK necesita Rust 1.89 o posterior. El ejemplo de abajo necesita además
`tokio` con las features `macros`, `rt-multi-thread` y `time`, y `serde` con
`derive`.

## Conectar y ejecutar un worker {#worker}

El SDK no lee variables de entorno por sí mismo. Léelas en tu programa, con los
[nombres que usan todos los SDK](./sdk-environment.md):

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

`cargo run` inicia el worker, y `cargo run -- start` inicia un pedido y espera
su resultado.

- **Tipos:** `register_typed_workflow` y `register_typed_activity` convierten la
  entrada en tus propios tipos. Si una entrada registrada no encaja en el tipo,
  la ejecución queda abierta y espera a que corrijas el código.
- **Cuánto se ejecuta a la vez:** diez tareas de workflow y diez actividades de
  forma predeterminada.
- **Parada:** con `stop_signal()`, el worker deja de aceptar tareas nuevas al
  recibir SIGTERM o Ctrl+C y da 25 segundos a las que están en curso para
  terminar. Deja a tu contenedor un poco más de tiempo antes de forzar su
  cierre. Con `run()`, las actividades en curso se interrumpen.

## Qué es diferente en Rust {#differences}

### Código que admite replay {#rust-determinism-rules}

Después de un reinicio, el worker vuelve a ejecutar tu workflow desde el
principio, con los resultados registrados. Entonces debe dar los mismos pasos en
el mismo orden. En un workflow, escribe:

| En lugar de | Esto |
| --- | --- |
| `SystemTime::now()`, `Utc::now()` | `ctx.replay_now()` |
| `Uuid::new_v4()`, `rand` | `ctx.uuid_v4()`, `ctx.side_effect(…)` |
| `tokio::time::sleep` | `ctx.sleep(…)` |
| `tokio::join!`, `tokio::spawn` | `ctx.parallel(…)` |
| `tokio::select!` | `ctx.select(…)`, `ctx.select_keyed(…)` |
| un bucle sobre un `HashMap` que inicia pasos | un `BTreeMap` o claves ordenadas |
| HTTP, archivos, una base de datos | una actividad |

Antes de cambiar los pasos de un workflow que tiene ejecuciones abiertas, lee
[Cambiar un workflow con ejecuciones abiertas](../features/versioning.md).

### Código que bloquea un hilo {#blocking-code}

Las actividades se ejecutan en Tokio. Un cálculo largo o una biblioteca
bloqueante detiene las demás tareas del worker, y también sus heartbeats. Ponlo
en `tokio::task::spawn_blocking`, como en el ejemplo.

### Listas vacías desde PHP {#empty-php-arrays}

PHP no distingue una lista vacía de un mapa vacío. Si tu tipo es un `HashMap` o
un `BTreeMap`, el SDK acepta una lista vacía como mapa vacío.

### Un Server más antiguo {#older-server}

El SDK habla la versión 1.20 del protocolo de workers. Para un Server que solo
ofrece la 1.19, define `WorkerProtocolVersion::V119` con
`worker_protocol_version` en el builder del cliente.

## Más en la documentación de Rust {#more}

| Quieres saber | Página |
| --- | --- |
| Cómo enviar señales y actualizaciones, y leerlas con tus propios tipos | [Messages](https://rust.durable-workflow.com/durable_workflow/guide/messages/index.html) |
| Reintentos y actividades con más de un argumento | [Activities](https://rust.durable-workflow.com/durable_workflow/guide/activities/index.html) |
| Tus propios tipos de error y causas que un workflow puede leer | [Errors](https://rust.durable-workflow.com/durable_workflow/guide/errors/index.html) |
| Límites para un worker | [Workers](https://rust.durable-workflow.com/durable_workflow/guide/workers/index.html#how-many-tasks-run-at-once) |
| Logs, métricas y código alrededor de cada tarea | [Observing](https://rust.durable-workflow.com/durable_workflow/guide/observing/index.html) |
| Cómo buscar ejecuciones, leer su historial y gestionar namespaces | [Operations](https://rust.durable-workflow.com/durable_workflow/guide/operations/index.html) |
| El tiempo en un workflow | [Versioning](https://rust.durable-workflow.com/durable_workflow/guide/versioning/index.html#the-time-in-a-workflow) |
| Cómo probar workflows sin un Server y hacer replay de ejecuciones registradas | [Testing](https://rust.durable-workflow.com/durable_workflow/guide/testing/index.html) |

Lo que funciona igual en todos los lenguajes, como las señales, los
temporizadores y los workflows hijos, está en [Crear
workflows](../defining-workflows/workflows.md), con ejemplos en Rust.

## Actualizar desde una versión principal anterior {#upgrade}

[De la 5 a la 6](https://github.com/durable-workflow/sdk-rust/blob/main/docs/migrate-5-to-6.md)
y [de la 4 a la 5](https://github.com/durable-workflow/sdk-rust/blob/main/docs/migrate-4-to-5.md).

## Probar la Sample App {#try-the-sample-app}

[`rust-axum`](https://github.com/durable-workflow/sample-app/tree/main/apps/rust-axum)
es una aplicación con axum, y
[`rust-laravel`](https://github.com/durable-workflow/sample-app/tree/main/apps/rust-laravel),
una con Laravel for Rust. En un clon de la Sample App:

```bash
scripts/dev rust-axum
```
