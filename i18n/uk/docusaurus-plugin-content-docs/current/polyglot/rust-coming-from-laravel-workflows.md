---
sidebar_position: 6
title: Перехід з workflow Laravel (Rust)
description: Перенесіть workflow з Laravel for Rust у Durable Workflow за допомогою crate durable-workflow-laravel і зіставте кожне поняття workflow з його відповідником у Durable Workflow.
tags:
  - Rust
  - Laravel
  - migration
  - workers
keywords:
  - Laravel for Rust
  - laravel-rust
  - durable-workflow-laravel
  - міграція workflow на Rust
  - durable-workflow:work
---

# Перехід з workflow Laravel (Rust) {#coming-from-laravel-workflows-rust}

Laravel for Rust (`laravel-rust`) містить durable workflows. Метод `handle` у struct
`#[workflow]` записує кожен `run.step` у сховище й продовжує роботу з останнього записаного
кроку. Цього достатньо для багатьох застосунків. Ця сторінка для моменту, коли потрібно більше,
ніж послідовність кроків, очікувань і пауз в одній черзі. Наприклад, child workflows, signals і
queries, паралельні кроки, continue-as-new, heartbeats для activity, версіонування, workers
іншими мовами або runtime із власною історією та інтерфейсом.

Durable Workflow працює в тому самому застосунку. Crate `durable-workflow-laravel` додає
service provider, точку входу `DurableWorkflow`, яку можна інжектувати, команду
`durable-workflow:work` і fake для тестів. Обидва види workflow можуть працювати поруч, поки ви
переносите їх по одному.

## Поняття поруч {#concepts-side-by-side}

| Laravel for Rust | Durable Workflow | Примітки |
| --- | --- | --- |
| `#[workflow] impl Checkout { async fn handle(self, run: &Run) }` | `worker.register_typed_workflow("orders.checkout", checkout)` | Тіло workflow відтворюється з історії Server, тому воно має бути детермінованим. |
| `run.step("charge card", work)` | `ctx.activity_typed("orders.charge", input)` | Activity виконується на будь-якому worker, що опитує її task queue, з власною політикою повторів і timeouts (`ActivityOptions`). |
| `Step::tries` / `Step::backoff` / `Step::timeout` | `ActivityOptions::retry_policy`, `start_to_close_timeout`, `schedule_to_close_timeout`, `heartbeat_timeout` | Activities можуть повідомляти прогрес через heartbeat і продовжувати з checkpoint. |
| `run.sleep(3.days())` | `ctx.sleep(Duration::from_secs(3 * 86_400))` | Durable timer, який зберігає Server. |
| `run.wait_for::<T>(token)` і `workflow::resume(token, value)` | Signal: `workflows.signal(id, "approve", value)`, а у workflow `ctx.next_signal("approve")` | Signals адресуються за ID workflow та назвою, а не за токеном. |
| `run.inbox_for::<T>(token)` і `Inbox::next` | `ctx.next_signal(name)` у циклі або потік повідомлень (`ctx.message_stream(name)`) | Кожен виклик повертає наступний signal у порядку надходження, зокрема signals, надіслані до того, як workflow дійшов до виклику. |
| `Wait::resume_url` | `DurableWorkflow::signal_url(id, run_id, name, value, expires)` і `signal_url::routes` | Підписане посилання для одного signal до одного запуску. `GET` просить підтвердження, а `POST` надсилає signal один раз. |
| `webhook_url` | Маршрут у вашому застосунку, який викликає `DurableWorkflow::signal` або `update` | Ви обираєте URL, його автентифікацію та валідацію. |
| `Wait::timeout(5.days())` | `ctx.next_signal("approve").timeout(Duration::from_secs(5 * 86_400))` | Повертає `None`, коли минає строк, як і Laravel. |
| `workflow::cancel(run_id)` | `workflows.cancel(id, Some("reason"))` | Також доступні cooperative cancellation scopes. |
| `workflow::find(run_id)` / `RunInfo` | `client.describe_workflow(id)`, історія запуску та Waterline | |
| `OnboardUser { .. }.start().await` | `workflows.start("users.onboard", input).await` | Запускає у налаштованій task queue зі згенерованим ID, якщо `StartOptions` не задають інше. |
| `workflow::fake()` і `assert_started` | `DurableWorkflow::fake(&app)` і `assert_workflow_started` | Див. [Тестування з fake](#test-with-the-fake). |
| `laravel queue:work` виконує кроки | `laravel durable-workflow:work` | Workers опитують Server. Вашій базі даних не потрібні таблиці workflow. |

### Очікування схвалення {#waiting-for-an-approval}

Workflow у Laravel чекає на токен і продовжується за URL:

```rust
let decision = run.wait::<Decision>();
let approve = decision.resume_url(Decision::Approved)?.to_string();
run.step("email the manager", email(approve)).await?;
let decision = decision.timeout(3.days()).await?;
```

У Durable Workflow workflow чекає на signal, а звичайний маршрут його надсилає:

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

### Signals, що надходять до очікування {#signals-before-the-wait}

`ctx.next_signal` також повертає signal, що надійшов до того, як workflow дійшов до виклику,
як-от схвалення, поки ще виконується activity надсилання листа. Як і Laravel inbox, кожен
виклик повертає наступний signal із цією назвою в порядку надходження, а виклик, у якого минув
тайм-аут, нічого не споживає. Токен Laravel зберігає значення лише після того, як запуск його
зайняв. Запуск Durable Workflow зберігає кожен signal, надісланий йому, поки він відкритий.

`ctx.wait_signal` робить те саме без тайм-ауту, починаючи з Rust SDK 6.11.1. Читайте кожну назву signal або через `next_signal`, або через `wait_signal`.
`ctx.next_signal` потребує Rust SDK 4.33.0 або новішого.

### Надсилання рішення з посилання в листі {#send-a-signal-from-a-link}

`DurableWorkflow::signal_url` замінює `resume_url`. Він створює підписане посилання, яке
надсилає один signal із фіксованими аргументами до одного запуску, доки посилання не спливе:

```rust
let approve = workflows
    .signal_url(workflow.id(), run_id, "decide", Decision::Approved, 3.days())?
    .build()?;
```

Реєструйте `durable_workflow_laravel::signal_url::routes` поза групами, яким потрібні сесія або
CSRF-токен, бо підпис і є авторизацією. Laravel підписує ID workflow, ID запуску, назву signal,
аргументи, ID запиту та строк дії за допомогою `APP_KEY`, тому змінене або прострочене посилання
отримує `403`.

- `GET` посилання показує сторінку підтвердження й нічого не надсилає, тож поштові сканери, які
  відкривають посилання, нічого не схвалюють. Кнопка на сторінці надсилає POST на посилання, і
  це надсилає signal.
- Кожен POST одного посилання містить той самий ID запиту, тому Server записує signal один раз.
  Отже, signal URLs потребують Server, який дедуплікує ID запитів
  (`capabilities.command_request_keys`, нативний Server 3.9.0 і новіші). З будь-яким іншим
  Server POST відхиляється з `501 Not Implemented` і нічого не надсилає.
  `workflows.signal_urls_supported()` повідомляє, який випадок застосовується.
- Уже використане посилання й далі відповідає `202 Accepted`, навіть після закриття запуску,
  бо Server повертає збережену квитанцію для його ID запиту. Невикористане посилання відповідає
  `410 Gone`, щойно запуск завершився або продовжився як новий.
- Будь-хто з посиланням може надіслати signal, доки воно не спливе, і може прочитати його
  аргументи. Обирайте короткий строк дії й не кладіть секрети в аргументи, які обмежені 2 KiB
  JSON.
- Параметр запиту `signature` у посиланні є обліковими даними. Приховуйте його в журналах
  доступу зворотного проксі й балансувальника навантаження. Інтеграція ніколи не записує його в
  журнал.
- Маршрути дозволяють 30 запитів на хвилину для однієї IP-адреси клієнта (для одного
  користувача, якщо він увійшов у систему). За балансувальником навантаження або проксі
  налаштуйте довірені проксі Laravel (`MiddlewareConfig::trust_proxies`), щоб ліміт рахував
  кожного клієнта, а не проксі.

## Що ви отримуєте {#what-you-gain}

- **Child workflows** із власною історією, повторами, політиками закриття батьківського workflow
  і скасуванням.
- **Signals, queries та updates**. Надсилайте дані, читайте поточний стан і змінюйте стан із
  перевіреним і підтвердженим результатом.
- **Паралельні кроки** з `ctx.parallel`, `join` і `select`, з політикою помилок для кожної
  групи, а також sagas із компенсацією.
- **Continue-as-new** для довготривалих і циклічних workflows, з бюджетами розміру історії.
- **Heartbeats і підтверджені checkpoints** для довгих activities.
- **Версіонування** з `ctx.patched` і replay-тестами (`durable_workflow::testing`) перед
  розгортанням зміненого коду workflow.
- **Патерни inbox і outbox**. Потоки повідомлень передають вхідні повідомлення по порядку, а
  побічні ефекти записуються один раз.
- **Поліглотні workers**. Той самий workflow може викликати activities, написані на Go, PHP, Python,
  Rust або TypeScript, бо payloads використовують одну схему значень Avro.

## Встановлення {#install}

Додайте Durable Workflow до свого застосунку Laravel для Rust.

```sh
cargo add durable-workflow-laravel
```

Інтеграція реекспортує основний SDK як `durable_workflow_laravel::durable_workflow`. Застосунок, створений командою `laravel new --rust`, уже містить Laravel для Rust і Serde з `derive`. Інтеграція 0.9.0 потребує Laravel для Rust 0.4.0. Змініть вимогу до версії фреймворку з `0.3` на `=0.4.0` і збережіть увімкнені можливості застосунку. Якщо ви створили застосунок вручну, додайте потрібні залежності.

```sh
cargo add laravel-rust@=0.4.0 --rename laravel
cargo add serde --features derive
```

Увімкніть додаткові можливості основного SDK через інтеграцію. Виберіть `payload-protection`, `telemetry` або `metrics-prometheus`. Наприклад, виконайте `cargo add durable-workflow-laravel --features payload-protection`.

## Реєстрація provider {#register-the-provider}

Імпортуйте поширені типи робочих процесів, активностей і обробників із прелюдії інтеграції. Зареєструйте `DurableWorkflowServiceProvider` і додайте робочі процеси та активності в його функції `worker`.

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

`register_typed_laravel_activity` виконує кожну спробу в контексті застосунку Laravel. Активність може використовувати `laravel::resolve`, базу даних і конфігурацію. Для динамічного обробника JSON використовуйте `register_laravel_activity`. Помилка `laravel::Error` перетворюється на `LaravelActivityError` із дозволеним повтором і фіксованим повідомленням `Laravel activity failed`. Поверніть `ActivityError`, щоб задати публічний тип, повідомлення й ознаку повтору. Якщо воркер втрачає право виконувати активність, SDK обробляє цю спробу за звичайними правилами.

Налаштуйте з'єднання через [змінні середовища, спільні для всіх SDK](./sdk-environment.md):
`DURABLE_WORKFLOW_SERVER_URL`, `DURABLE_WORKFLOW_NAMESPACE`, `DURABLE_WORKFLOW_TASK_QUEUE`
і змінні облікових даних `DURABLE_WORKFLOW_AUTH_TOKEN`, `DURABLE_WORKFLOW_CLIENT_TOKEN`
та `DURABLE_WORKFLOW_WORKER_TOKEN`. Інтеграція 0.7.0 і новіші читають ці назви.
Інтеграція 0.8.0 і новіші також читають `DURABLE_WORKFLOW_AVRO_JSON`, що вмикає для обох клієнтів
і worker payload у форматі Avro JSON там, де Server їх оголошує. Ці параметри утворюють
секцію `DurableWorkflowConfig`. Клієнт застосунку ніколи не отримує токен worker, тому
вебпроцес може працювати без облікових даних worker.
[README crate](https://github.com/durable-workflow/sdk-rust/tree/main/integrations/laravel)
перелічує кожен параметр і його типове значення.

## Локальна розробка {#local-development}

Запустіть сервер для розробки в одному терміналі.

```sh
dw server:start-dev
```

Запустіть застосунок Laravel і його worker в окремих терміналах.

```sh
laravel durable-workflow:work
```

Якщо встановлено `APP_ENV=local`, а сервер доступний за адресою зворотної петлі,
інтеграція використовує облікові дані для розробки, коли не задано жодного з трьох
параметрів облікових даних Durable Workflow. Для віддаленого сервера налаштуйте
`DURABLE_WORKFLOW_SERVER_URL` і облікові дані кожного процесу. Помилка автентифікації
вказує сервер, простір імен і параметр, який слід перевірити.

## Запуск worker {#run-a-worker}

Під час розробки запускайте worker через CLI `laravel`:

```sh
laravel durable-workflow:work
laravel durable-workflow:work --queue orders --poll-timeout 10 --worker-id web-1
```

Без CLI `laravel` запустіть його через Cargo: `cargo run -- durable-workflow:work`. У
production передайте команду release-бінарнику, названому за вашим проєктом:
`./example-app durable-workflow:work`.

Команда створює worker з обліковими даними worker, виконує callbacks `worker` і опитує Server.
Ctrl+C або SIGTERM зупиняє worker після поточних завдань. Команда не запускається без
зареєстрованих workflows чи activities або коли назву обробника зареєстровано двічі.

Provider сам реєструє `durable-workflow:work`, тому команда доступна за будь-якої назви
вашого crate. З власними функціями `#[command]`, наприклад командою, що запускає workflows, усе
інакше: Laravel for Rust знаходить їх лише в бібліотечному crate застосунку з назвою `app`.
Застосунок, створений через `laravel new`, уже має цю назву. Якщо ваша бібліотека називається
інакше, задайте `name = "app"` у розділі `[lib]` файлу `Cargo.toml` або напишіть ці команди як
структури команд і зареєструйте їх через `commands.add`.

## Запуск workflows і взаємодія з ними {#start-and-interact}

Обробники отримують `Inject<DurableWorkflow>`:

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

`start` використовує налаштовану task queue і згенерований ID workflow, наприклад
`orders-checkout-<uuid>`. `start_with` приймає `StartOptions` для ID, task queue і timeouts.
Обидва повертають `WorkflowInstance`, який надсилає signals, queries та updates, скасовує і
чекає на типізований результат через `result::<T>()`. `DurableWorkflow::workflow(id)`
повертає `WorkflowInstance` для наявного ID workflow. Очікування результату працює як з
екземпляром від `start`, так і з екземпляром від `workflow(id)`.
`DurableWorkflow::client()` повертає клієнт SDK для всього іншого.

Поза обробником, наприклад у job або запланованому завданні, отримайте ту саму точку входу
через `durable_workflow_laravel::workflows()`:

```rust
durable_workflow_laravel::workflows()
    .await?
    .signal("order-42", "approve", ())
    .await?;
```

## Тестування з fake {#test-with-the-fake}

`DurableWorkflow::fake(&app)` підміняє сервіс у контейнері на fake і повертає його. Підмініть
сервіс до запитів або команд, які його використовують:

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

Fake записує запуски, signals, queries, updates, очікування результатів і скасування. Він
відповідає на queries, updates і запити результатів значеннями, заданими через
`set_query_result`, `set_update_result` і `set_workflow_result`. Його перевірки:
`assert_workflow_started`, `assert_workflow_started_with`, `assert_workflow_started_where`,
`assert_workflow_started_times`, `assert_workflow_not_started`, `assert_nothing_started`,
`assert_signal_sent`, `assert_signal_sent_with`, `assert_signal_not_sent`,
`assert_query_requested`, `assert_query_requested_with`, `assert_update_requested`,
`assert_update_requested_with`, `assert_result_requested` і `assert_cancel_requested`. Кожна
перевірка повертає fake, тому перевірки можна об'єднувати в ланцюжок.

Сам код workflow тестуйте з `durable_workflow_laravel::durable_workflow::testing::WorkflowEnvironment`, який виконує
workflows і activities без Server і відтворює записані історії. Див.
[Офлайн-тести та replay](https://rust.durable-workflow.com/durable_workflow/guide/testing/index.html).

## Перенесення workflow {#move-a-workflow-over}

1. Зареєструйте версію для Durable Workflow під новим типом workflow і спрямуйте на неї нові
   запуски.
2. Дочекайтеся завершення запусків Laravel, що вже виконуються. Обидва види працюють поруч.
3. Замініть closures `run.step` на activities, `run.sleep` на `ctx.sleep`, а токени й URL
   продовження на signals і власні маршрути.
4. Перенесіть тести з `workflow::fake()` на `DurableWorkflow::fake(&app)`.

## Довідка {#reference}

- [Посібник з Rust SDK](./rust.md)
- [Параметри activity у різних SDK](../defining-workflows/activities.md#options)
- [Довідник Rust API](https://rust.durable-workflow.com/)
- [Вихідний код і README `durable-workflow-laravel`](https://github.com/durable-workflow/sdk-rust/tree/main/integrations/laravel)
