---
sidebar_position: 5
title: Rust SDK
description: Встановіть Rust SDK, запустіть worker і дізнайтеся, чим він відрізняється від інших мов.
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

# Rust SDK {#rust-sdk}

Якщо ви тільки починаєте, спершу пройдіть [швидкий
старт](/docs/quickstart/#choose-one-language) і [ваш другий
workflow](/docs/second-workflow/), обидва на Rust. На цій сторінці наведено
повний worker для справжнього сервісу й описано, що в Rust інакше. Повний
посібник, а також усі типи й методи містить [документація
Rust](https://rust.durable-workflow.com/).

Знаєте workflow з Laravel для Rust? Див. [Перехід з workflow Laravel
(Rust)](./rust-coming-from-laravel-workflows.md).

## Встановлення {#install}

```bash
%%artifact.rustCargoAddCommand%%
```

SDK потребує Rust 1.89 або новішого. Для прикладу нижче потрібні також `tokio` з
features `macros`, `rt-multi-thread` і `time` та `serde` з `derive`.

## Підключення й запуск worker {#worker}

Сам SDK не читає змінних середовища. Читайте їх у своїй програмі, використовуючи
[спільні для всіх SDK назви](./sdk-environment.md):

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

`cargo run` запускає worker, а `cargo run -- start` запускає замовлення й чекає
на його результат.

- **Типи:** `register_typed_workflow` і `register_typed_activity` перетворюють
  вхідні дані на ваші власні типи. Якщо записані вхідні дані не відповідають
  типу, запуск лишається відкритим і чекає на виправлений код.
- **Скільки виконується одночасно:** типово десять завдань workflow і десять
  activity.
- **Зупинка:** зі `stop_signal()` worker після SIGTERM або Ctrl+C не бере нових
  завдань і дає поточним 25 секунд на завершення. Дайте контейнеру трохи більше
  часу, перш ніж його буде примусово зупинено. З `run()` поточні activity
  обриваються.

## Що в Rust інакше {#differences}

### Код, що витримує replay {#rust-determinism-rules}

Після перезапуску worker виконує ваш workflow знову від початку, із записаними
результатами. При цьому він має пройти ті самі кроки в тому самому порядку. У
workflow пишіть:

| Замість | Це |
| --- | --- |
| `SystemTime::now()`, `Utc::now()` | `ctx.replay_now()` |
| `Uuid::new_v4()`, `rand` | `ctx.uuid_v4()`, `ctx.side_effect(…)` |
| `tokio::time::sleep` | `ctx.sleep(…)` |
| `tokio::join!`, `tokio::spawn` | `ctx.parallel(…)` |
| `tokio::select!` | `ctx.select(…)`, `ctx.select_keyed(…)` |
| цикл по `HashMap`, який запускає кроки | `BTreeMap` або відсортовані ключі |
| HTTP, файли, база даних | activity |

Перш ніж змінювати кроки workflow, який має відкриті запуски, прочитайте [Зміна
workflow, поки запуски відкриті](../features/versioning.md).

### Код, який блокує потік {#blocking-code}

Activity виконуються на Tokio. Довге обчислення або бібліотека, що блокує потік,
зупиняє інші завдання worker, а також його heartbeat. Виносьте такий код у
`tokio::task::spawn_blocking`, як у прикладі.

### Порожні списки з PHP {#empty-php-arrays}

PHP не розрізняє порожній список і порожню map. Якщо ваш тип `HashMap` або
`BTreeMap`, SDK приймає порожній список як порожню map.

### Старіший Server {#older-server}

SDK працює з версією 1.20 worker-протоколу. Для Server, який підтримує лише
1.19, задайте `WorkerProtocolVersion::V119` через `worker_protocol_version` у
builder клієнта.

## Більше в документації Rust {#more}

| Ви хочете дізнатися | Сторінка |
| --- | --- |
| Як надсилати signal та update і читати їх за допомогою власних типів | [Messages](https://rust.durable-workflow.com/durable_workflow/guide/messages/index.html) |
| Про повторні спроби й activity з кількома аргументами | [Activities](https://rust.durable-workflow.com/durable_workflow/guide/activities/index.html) |
| Про власні типи помилок і причини, які може прочитати workflow | [Errors](https://rust.durable-workflow.com/durable_workflow/guide/errors/index.html) |
| Про обмеження для worker | [Workers](https://rust.durable-workflow.com/durable_workflow/guide/workers/index.html#how-many-tasks-run-at-once) |
| Про журнали, метрики й код навколо кожного завдання | [Observing](https://rust.durable-workflow.com/durable_workflow/guide/observing/index.html) |
| Як знаходити запуски, читати їхню історію та керувати namespace | [Operations](https://rust.durable-workflow.com/durable_workflow/guide/operations/index.html) |
| Про час у workflow | [Versioning](https://rust.durable-workflow.com/durable_workflow/guide/versioning/index.html#the-time-in-a-workflow) |
| Як тестувати workflow без Server і виконувати replay записаних запусків | [Testing](https://rust.durable-workflow.com/durable_workflow/guide/testing/index.html) |

Те, що працює однаково в кожній мові, як-от signal, таймери й дочірні workflow,
описано в розділі [Створення workflow](../defining-workflows/workflows.md), з
прикладами на Rust.

## Оновлення зі старішої мажорної версії {#upgrade}

[З 5 на 6](https://github.com/durable-workflow/sdk-rust/blob/main/docs/migrate-5-to-6.md)
і [з 4 на 5](https://github.com/durable-workflow/sdk-rust/blob/main/docs/migrate-4-to-5.md).

## Спробуйте Sample App {#try-the-sample-app}

[`rust-axum`](https://github.com/durable-workflow/sample-app/tree/main/apps/rust-axum)
є застосунком на axum, а
[`rust-laravel`](https://github.com/durable-workflow/sample-app/tree/main/apps/rust-laravel)
є застосунком на Laravel for Rust. У клоні Sample App:

```bash
scripts/dev rust-axum
```
