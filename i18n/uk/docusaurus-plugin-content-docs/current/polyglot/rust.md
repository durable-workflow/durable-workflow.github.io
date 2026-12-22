---
sidebar_position: 5
title: Rust SDK
description: Встановлення офіційного Rust SDK, його crate, вихідний код і згенерована документація API.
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

Ця настанова описує загальнодоступну поверхню SDK. Для окремих типів
і методів переходьте до згенерованого довідника API.

Переходите з workflow у Laravel for Rust? Див. [Перехід з workflow Laravel
(Rust)](./rust-coming-from-laravel-workflows.md).

Оновлюєте Rust SDK 5? Див. [Перехід з Rust SDK 5 на 6](./rust-migrate-5-to-6.md). Якщо оновлюєте Rust SDK 4, спершу див. [Перехід з Rust SDK 4 на 5](./rust-migrate-4-to-5.md).

Офіційний Rust SDK надає написання workflow разом із протокольною сумісністю. Rust дає змогу створювати детерміновані workflows, activities та довготривалі
worker services з тією самою моделлю durable-виконання, що й PHP та Python. Асинхронний клієнт площини керування запускає executions, надсилає signals,
виконує queries та updates, скасовує, terminate й очікує результати.

[Початкова сторінка документації Rust](https://rust.durable-workflow.com/)
надає індекс SDK та загальні точки входу. Modules, structs, traits і methods
crate наведено у згенерованому
[довіднику Rust SDK API](https://rust.durable-workflow.com/durable_workflow/).

Rust SDK 4.12.0 також надає [`RawRequest`](https://rust.durable-workflow.com/durable_workflow/struct.RawRequest.html)
для інструментів, яким потрібно викликати маршрути Server і перевіряти точні
байти відповіді, заголовки та коди стану. Raw-запити виконують одну спробу.
У коді застосунку використовуйте типізовані методи клієнта.

Стабільний Rust SDK підтримує durable timers, дочірні workflows, retries
і timeouts activity, local activities, worker sessions, sticky execution, signals,
query handlers з replay, cancellation і termination, серверні deadlines
workflow, типізовані side effects, маркери версій, updates, сервісні операції,
schedules (з 6.8.0), адміністрування просторів імен (з 6.9.0)
та типізовані термінальні помилки й помилки replay.
Використовуйте [каталог можливостей](/docs/capabilities/),
а не припускайте однаковий набір можливостей у кожному SDK.

## Спробуйте Sample App {#try-the-sample-app}

Sample App має два застосунки на Rust:
[`rust-axum`](https://github.com/durable-workflow/sample-app/tree/main/apps/rust-axum) — застосунок на axum, і
[`rust-laravel`](https://github.com/durable-workflow/sample-app/tree/main/apps/rust-laravel) — застосунок на Laravel for Rust. Обидва
виконують свій workflow за допомогою Rust SDK. Клонуйте Sample App або
[відкрийте його в GitHub Codespaces](https://codespaces.new/durable-workflow/sample-app?quickstart=1&ref=main)
і виконайте:

<!-- docs-example id="sdk.rust.sample-app-rust-axum" -->
```bash
scripts/dev rust-axum
```

Команда запускає локальні Server і Waterline, а потім застосунок та його worker.
README застосунку перелічує файли, з яких варто почати читання, а
`scripts/dev test rust-axum` запускає на ньому спільний сценарій схвалення замовлення.
Для `rust-laravel` виконайте `scripts/dev rust-laravel`.

Для окремих прикладів SDK продовжіть із наявним у crate
[прикладом типізованих вхідних даних і результатів](https://github.com/durable-workflow/sdk-rust/blob/4b2440a5618ccc1c98960ea2e1e62127042c3590/examples/hello_world.rs),
[прикладом політики activity з retry, timeout, heartbeat і термінальними помилками](https://github.com/durable-workflow/sdk-rust/blob/4b2440a5618ccc1c98960ea2e1e62127042c3590/examples/activity_options.rs)
та [прикладом local activity](https://github.com/durable-workflow/sdk-rust/blob/3.1.0/examples/local_activities.rs).
Пакет, приклад репозиторію та згенерований довідник API нижче залишаються
прямими шляхами для тих, хто не використовує Sample App.

## Пакет та вихідний код {#package-and-source}

- [Crate на crates.io](https://crates.io/crates/durable-workflow)
- [Репозиторій вихідного коду](https://github.com/durable-workflow/sdk-rust)

Установіть Rust SDK з останнього успішно перевіреного набору.
Точна вимога генерується з того самого машиночитаного джерела,
що й quickstart Server:

<!-- docs-example id="rust.sdk.install" -->
```bash
%%artifact.rustCargoAddCommand%%
```

Або оголосіть ту саму перевірену вимогу безпосередньо в `Cargo.toml`:

```toml
[dependencies]
%%artifact.rustCargoRequirement%%
```

Crate потребує Rust 1.89 або новішого. Metadata пакета записує версію Server,
використану для перевірки цього випуску SDK, стандартну та мінімальну версії
worker-протоколу й площину керування 2. Сумісність із новішим Server
перевіряється окремо. Під час розгортання використовуйте protocol manifests
і можливості, оголошені `GET /api/cluster/info`.

Основний SDK не читає змінних середовища: передайте URL Server, облікові дані
й namespace у `Client::builder`. Застосунки, які читають ці значення із
середовища, мають використовувати [назви, спільні для всіх SDK](./sdk-environment.md).
[Інтеграція `durable-workflow-laravel`](./rust-coming-from-laravel-workflows.md)
читає ці назви починаючи з випуску 0.7.0.

Server узгоджує заголовки worker-протоколу в межах major `1`:
Server з `1.N` приймає заголовок worker `1.M` лише за `M <= N`.
Rust SDK 3.5.0 за замовчуванням надсилає
`X-Durable-Workflow-Protocol-Version: 1.20` і потребує Server,
який оголошує `1.20` або новішу версію. Для старішого сумісного Server
оберіть `WorkerProtocolVersion::V119` через налаштування
`worker_protocol_version` у builder клієнта. SDK 3.4.x за замовчуванням
використовує `1.19`. Явно ввімкнений профіль кооперативного скасування
потребує `1.20` і відхиляє явний вибір `1.19`.

Узгодження відхиляє невідповідність. Відсутній чи некоректний заголовок,
інший major або worker minor вище оголошеного Server відхиляються.
Версії випусків SDK та Server відстежуються незалежно. Їхня сумісність
визначається protocol manifests runtime.

## Оновлення до Rust SDK 4.13 {#upgrade-to-4-13}

- **Статичні токени.** Створення клієнта тепер відхиляє некоректний спільний, керувальний або worker статичний токен, зокрема в невикористаних чи замаскованих параметрах. Діагностика називає лише параметр. Перевірте налаштовані значення токенів перед оновленням. Порожні токени зберігають свій пріоритет.
- **Backoff локальних активностей.** Повторні спроби після кінця списку backoff повторюють останній запис замість негайної повторної спроби, як активності, заплановані Server.
- **Активності запуску.** `Client::get_run_activities` повертає типізовані метадані активностей і спроб, зокрема прогрес heartbeat.

Див. [журнал змін 4.13.0](https://github.com/durable-workflow/sdk-rust/blob/4.13.0/CHANGELOG.md).

## Читати збережені результати update {#read-update-outcome}

Rust SDK 4.15 додає `Client::update_outcome` і
`Client::update_outcome_receipt`, щоб читати прийнятий update за ID без
повторного надсилання. Ці методи потребують `capabilities.update_outcome_reads`
(native Server 3.6.0 або новіший). `update_outcome` повертає
`Error::UpdateStillPending`, якщо update ще не завершився. Завершений результат
null має вигляд `Ok(Value::Null)`. Підтвердження зберігають явний `update_status`.
Інтерфейс Rust описано в [API Client](https://rust.durable-workflow.com/durable_workflow/struct.Client.html#method.update_outcome).

Rust SDK 4.16 використовує явний бюджет Server `limits.max_workflow_task_completion_bytes` для планування завершень. Старіші producer без цього поля зберігають консервативну звичайну межу. Дивіться [планування завершень](./server-config-reference.md#rust-completion-planning) щодо кваліфікованої пари з native 3.9.1 та меж розміщення payload.

## Строки очікування умови та оновлення worker {#condition-wait-deadlines}

Rust SDK 4.11.2 відлічує тайм-аут для `wait_condition` поза групою від першого
відкриття очікування. Якщо після пробудження предикат залишається хибним,
очікування відкривається повторно з часом, що залишився, тому сторонні signal
не подовжують строк очікування. Очікування в групах `parallel` або `select`
і далі відкриваються повторно з тайм-аутом, заданим у коді, для сумісності з
PHP Server 2.11.8.

Worker із версією 4.11.1 або старішою відхиляють історії, у яких записано
коротший тайм-аут повторного відкриття. Під час поступового розгортання та
відкочування залишайте такі запуски на worker із версією 4.11.2 або новішою.
Див. [примітки щодо сумісності для тегу 4.11.2](https://github.com/durable-workflow/sdk-rust/blob/4.11.2/CHANGELOG.md#4112).

Rust SDK 4.12.0 також відтворює повторні відкриття, записані, поки очікування
умови ще було відкритим, зокрема групи умов `parallel` або `select`, які
пробуджує один signal на PHP Server 2.x. Кожен учасник споживає власне повторне
відкриття, навіть якщо між учасниками є timer. Тайм-аут, записаний до наступного
відкриття, і далі завершує це логічне очікування. Старіші worker можуть
відхиляти такі історії. Залишайте відповідні запуски на 4.12.0 або новішій
версії та перевіряйте відтворення з цільовим старішим worker перед
відкочуванням. Див.
[примітки щодо сумісності для тегу 4.12.0](https://github.com/durable-workflow/sdk-rust/blob/4.12.0/CHANGELOG.md#4120).

## Читання signals у порядку надходження {#next-signal}

Rust SDK 4.33.0 додає `ctx.next_signal(name)`. Він повертає найраніший signal із
цією назвою, який ще не повернув жоден попередній виклик `next_signal` у
запуску. Враховуються й signals, доставлені до виклику, наприклад схвалення,
надіслане під час виконання activity. Якщо жоден signal не очікує, виклик
відкриває durable очікування умови з ключем `next_signal:<name>` і
продовжується, коли signal надійде. Кожен очікуваний виклик повертає список
аргументів одного signal, тому цикл читає кожен signal із цією назвою один раз,
у порядку, в якому запуск їх отримав:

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

Який signal повертає виклик, залежить лише від історії запуску та порядку його
викликів `next_signal`, тому відтворення повертає ті самі значення. Виклик, у
якого минає `timeout`, повертає `None` і нічого не споживає, тому наступний
виклик повертає signal, що надійде пізніше.

`ctx.wait_signal` зберігає свою поведінку: він чекає лише на signal, доставлений
після відкриття очікування. Читайте кожну назву signal або через `next_signal`,
або через `wait_signal`, і очікуйте лише один виклик `next_signal` для кожної
назви водночас. `ctx.signals(name)` і далі повертає кожен signal із цією назвою,
який отримав запуск, для використання в предикатах `wait_condition!`.

### Перетворення аргументів сигналу під час відтворення {#signal-arguments-on-replay}

Методи читання сигналів повертають аргументи коду workflow. Для подальшої
десеріалізації використовуються типи застосунку. Розгортаючи новий worker,
збережіть сумісність перетворення з аргументами, уже записаними до історії.
Якщо workflow передає помилку перетворення під час відтворення, сервер може
призупинити запуск із причиною `recorded_commands_unconsumed`.
Запуск потрібно відновити, перш ніж сумісний worker зможе його продовжити.

### Читання типізованих аргументів сигналу {#typed-signal-readers}

Для цих методів потрібен Rust SDK версії 5.5.0 або новішої.

Використовуйте `ctx.wait_signal_as::<T>`, щоб чекати на сигнал, і
`ctx.signals_as::<T>`, щоб читати історію сигналів, зокрема в предикаті
умови. Обидва методи прив’язують повний список позиційних аргументів до типу.
Для одного логічного аргументу використовуйте `(bool,)`. Якщо worker не може
прив’язати записаний сигнал до запитаного типу, завдання повідомляє
`payload_type_mismatch` із номером записаної події. Сумісний worker може
продовжити запуск.

Під час відтворення очікування із задоволеною умовою використовується
записаний результат. Викликайте `ctx.signals_as::<T>` також після очікування,
щоб типізоване читання відбулося під час відтворення після задоволення умови.

## Списки workflow та повна історія запуску {#workflow-lists-and-history}

Ці API потребують Rust SDK **4.6.0 або новішого**. Перевіряйте `Cargo.lock`: окрема комбінація встановлення вище може вибрати старіший crate. [Перевірка звичайного встановлення](https://github.com/durable-workflow/sdk-rust/issues/122#issuecomment-6363352910) підтверджує три сторінки списку, шість сторінок історії, payload 128 KiB, експорт/replay і приклад лише для читання з опублікованим Server 2.11.0. Офлайн-тести потребують 4.5.0; ці методи та ітератори списку/історії — 4.6.0. Вибрана комбінація Server/SDK не змінюється.

`Client::list_workflows(WorkflowListOptions)` і `Client::get_workflow_history(workflow_id, run_id, WorkflowHistoryOptions)` повертають **одну сторінку**. Продовжуйте вручну з її непрозорим `next_page_token` або використовуйте ліниві ітератори для повного читання. Методи зберігають перевірку Server, фільтри й namespace; нових полів чи граматики query немає. Наприклад, знайдіть відкритий запуск за зареєстрованим keyword-атрибутом:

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

Фільтр Server `status=running` вибирає активний **status bucket**, зокрема сирі статуси `pending` і `waiting`. `WorkflowSummary` зберігає `status`, `status_bucket`, `is_terminal`, пошукові атрибути й невідомі метадані в `raw`. Атрибути не унікальні: фільтр може знайти і батька, і дітей, які успадкували значення. Обробляйте нуль, один і кілька результатів, як вище. Створіть клієнт у потрібному namespace до ітератора; namespace і фільтри незмінні між token.

Прочитайте весь вибраний запуск, не завантажуючи всі сторінки разом:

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

`iter_workflows(options)` видає `WorkflowSummary` через `next().await`. Обидва ітератори підтримують `into_stream()` для `futures_util::TryStreamExt`; закріпіть stream перед polling. Створення не виконує I/O; наступна сторінка завантажується після вичерпання поточної. Null/порожній token завершує обхід; порожня сторінка з token продовжується. Повторні/циклічні token повертають `Error::Pagination` з обмеженим станом token. Помилка сторінки зберігає початкову типізовану помилку, після чого ітератор завершується. Обробляйте помилку: часткове читання не є повним результатом. Збирання stream усе одно зберігає всі зібрані елементи.

Ітерація історії зберігає початкові workflow/run і перелічує доступні події: не переходить за continue-as-new і не підписується назавжди. Метадані подій і wire-envelope payload зберігаються. Для офлайн-replay використовуйте `Client::export_workflow_history` із `testing::WorkflowHistory::from_export`, а не часткову сторінку. Див. [офлайн-replay](#rust-replay-export).

Опублікований Server 2.11 типово повертає 50 рядків списку (максимум 200) і 100 подій історії (максимум 1 000) на сторінку. Розмір передається незмінним для перевірки Server. Зупиняйтеся, коли результатів достатньо, вибирайте доречний розмір і задавайте таймаут застосунку. Пагінація не додає snapshot isolation під час конкурентних змін. Див. [опублікований приклад читання](https://github.com/durable-workflow/sdk-rust/blob/4.6.0/examples/workflow_pagination.rs), [Client API](https://rust.durable-workflow.com/durable_workflow/struct.Client.html) і [типи пагінації](https://rust.durable-workflow.com/durable_workflow/pagination/index.html).

## Адміністрування namespaces {#namespaces}

Починаючи з версії 6.9.0, клієнт з обліковими даними `admin` створює, змінює
та видаляє namespaces, хоч який namespace використовує сам клієнт:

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

| Метод | Що робить |
| --- | --- |
| `list_namespaces`, `describe_namespace` | Читають конфігурацію. Достатньо облікових даних `operator`. |
| `create_namespace` | Створює namespace. `retention_days` дорівнює 30, якщо ви не задали інше. |
| `update_namespace` | Змінює задані вами параметри й залишає решту. `reset_default_activity_start_to_close_timeout` і методи `clear_…` повертають тайм-аут до типового значення Server. |
| `set_namespace_external_storage` | Замінює політику [зовнішнього сховища payload](../features/external-payload-storage.md). Native Server приймає драйвер `local`. |
| `delete_namespace` | Видаляє namespace разом з його workflows, історіями, schedules і збереженими payload та повертає кількості. Це не можна скасувати. |

`Error::is_namespace_already_exists` та `Error::is_namespace_not_found`
визначають поширені відмови. Ці методи не повторюють спроби. Див.
[Контракт namespace](./namespace-auth-workers.md#namespace-contract).

## Метрики та експорт Prometheus {#rust-sdk-metrics}

Ці API потребують Rust SDK **4.7.0 або новішого**. Перевіряйте `Cargo.lock`: окрема комбінація встановлення вище може вибрати старіший crate. [Перевірка звичайного встановлення](https://github.com/durable-workflow/sdk-rust/pull/131#issuecomment-6364178456) підтверджує чотири HTTP-перевірки, усі шість метрик справжнього worker з опублікованим Server 2.11.0 та приклад експорту. Мінімальна версія функції не змінює вибрану комбінацію.

Типовий recorder — **no-op**. Надайте `Arc<dyn metrics::MetricsRecorder>` з `increment(name, count, tags)` і `record(name, seconds, tags)`. Клієнт, його клони й нові worker успадковують recorder. `Worker::metrics_recorder` перевизначає спостереження poll/task worker, а клієнтські запити зберігають recorder клієнта. Callback мають бути швидкими й локально обробляти збої exporter. Паніки recorder з unwinding ізольовані від результатів SDK; блокування exporter чи аварійне завершення процесу цей hook не виправляє.

Кожне спостереження запиту клієнта, poll worker або отриманого task збільшує один лічильник на одиницю й записує одну невід’ємну монотонну тривалість у секундах. Шість стабільних назв:

| Лічильник | Гістограма тривалості |
| --- | --- |
| `durable_workflow_client_requests` | `durable_workflow_client_request_duration_seconds` |
| `durable_workflow_worker_polls` | `durable_workflow_worker_poll_duration_seconds` |
| `durable_workflow_worker_tasks` | `durable_workflow_worker_task_duration_seconds` |

Для наведених пар лічильник/тривалість: Ключі тегів клієнта — саме `method`, `route`, `plane`, `status_code`, `outcome`; worker — `task_kind`, `task_queue`, `outcome`. Перевірені шаблони маршрутів не містять ID, query string, payload чи credentials; невідомі шляхи мають `unknown`. Назви черг задає застосунок: використовуйте обмежений набір, а не чергу на кожен запуск.

Результати клієнта включають `ok`, `http_error`, `bridge_rejected`, `TransportError`, `TimeoutError`, `SdkError` і `pending` для скасованого future. `status_code` зберігає спостережений десятковий HTTP-статус, інакше `none`. Назви результатів винятків Rust не обов’язково збігаються з іншими SDK.

Одне клієнтське спостереження включає внутрішні повтори транспорту/storage admission та обробку відповіді/payload; окремі виклики застосунку чи worker рахуються окремо. Лінивий ітератор спостерігає кожну отриману сторінку. Poll worker включає керовані retry/backoff і розрізняє `task`, `empty`, `backpressure`, `error`. Результати task `completed`, `failed`, `expired` описують обробку dispatch, а не завершення workflow. Це спостереження процесу, не durable-лічильники, одиниці оплати чи schedule-to-start latency; аварійна втрата процесу може втратити останній зразок.

Rust SDK 4.16 додає сьомий інструмент `durable_workflow_worker_task_schedule_to_start_seconds` лише з тегами `task_kind` і `task_queue`. Він записує в секундах виміряну Server затримку від готовності до claim, коли producer оголошує `claimed_task_ready_age` і надає коректний `ready_age_ms`. Відсутні, некоректні чи непідтримувані дані не дають зразка; SDK ніколи не вигадує нуль. [Опубліковані контролі 4.16/native 3.9.1](https://github.com/durable-workflow/sdk-rust/pull/258#issuecomment-6854288671) (linux/amd64, SQLite) кваліфікують усі сім метрик, ready-age workflow/активностей і адаптер Prometheus.

Для офіційного Prometheus adapter увімкніть необов’язковий Cargo feature `metrics-prometheus`. Цей приклад використовує опублікований рецепт залежностей:

```toml
[dependencies]
durable-workflow = { version = "=4.7.0", features = ["metrics-prometheus"] }
tokio = { version = "1", features = ["macros", "rt-multi-thread"] }
```

Збережіть [опублікований приклад](https://github.com/durable-workflow/sdk-rust/blob/4.7.0/examples/metrics_prometheus.rs) як `examples/metrics_prometheus.rs`. Саме ці байти скомпільовані й виконані в перевірці звичайного встановлення; приклад друкує метрики health-запиту:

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

Запустіть із власним self-hosted Server:

```bash
DURABLE_WORKFLOW_SERVER_URL=http://localhost:8080 \
DURABLE_WORKFLOW_AUTH_TOKEN=your-token \
cargo run --features metrics-prometheus --example metrics_prometheus
```

`PrometheusMetrics::new()` володіє окремим registry на офіційному Prometheus Rust client 0.14. Видавайте байти `encode()` з маршруту метрик застосунку з `Content-Type: text/plain; version=0.0.4`. Adapter не створює listener чи глобальний registry. Застосунок відповідає за scrape-доступ/автентифікацію, мережеву доступність, ресурси й завершення. Лічильники отримують `_total`, гістограми — стандартні bucket/sum/count. `registry()` дозволяє власний збір і додаткові метрики.

Для OpenTelemetry реалізуйте recorder через наявний meter: лічильники з одиницею `1` і гістограми секунд `s` з точними назвами/тегами вище. Provider, aggregation, resource labels і життєвий цикл exporter належать застосунку. Це окремо від execution tracing. Див. [recorder API](https://rust.durable-workflow.com/durable_workflow/metrics/trait.MetricsRecorder.html), [Prometheus API](https://rust.durable-workflow.com/durable_workflow/metrics/struct.PrometheusMetrics.html) і [опублікований контракт](https://github.com/durable-workflow/sdk-rust/blob/4.7.0/README.md#client-and-worker-metrics).

## Перехоплювачі worker {#worker-interceptors}

Перехоплювачі worker доступні починаючи з Rust SDK 4.25.0. Вони один
раз додають наскрізну поведінку, як-от журнал аудиту, мітки метрик чи контекст
tenant, для кожного завдання, яке виконує worker. Реалізуйте `WorkerInterceptor` і
зареєструйте його через `Worker::interceptor` або кілька через `Worker::interceptors`.
Кожен hook типово передає виклик далі, тож реалізуйте лише потрібні hook;
`PassthroughWorkerInterceptor` є перехоплювачем, що нічого не робить. Форма hook
відповідає перехоплювачам [Python](./python.md#worker-interceptors) і
[PHP](./php.md#worker-interceptors) SDK.

Цей перехоплювач аудиту журналює результат кожного завдання workflow і кожну спробу activity:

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

[Приклад `audit_interceptor`](https://github.com/durable-workflow/sdk-rust/blob/main/examples/audit_interceptor.rs)
у репозиторії запускає той самий перехоплювач із самостійно розгорнутим Server.

| Hook | Що обгортає | Контекст | `next` |
| --- | --- | --- | --- |
| `execute_workflow_task` | одне завдання workflow, включно з replay | `WorkflowTaskInterceptorContext` | `next.run()` повертає `WorkflowTaskOutcome` лише для читання |
| `execute_activity` | одну спробу activity або local activity | `ActivityInterceptorContext` | `next.run(context)` повертає результат activity |
| `execute_query_task` | одне завдання query | `QueryTaskInterceptorContext` | `next.run()` повертає результат query або `QueryTaskFailure` |
| `execute_update_validation_task` | одне завдання валідації update | `UpdateValidationInterceptorContext` | `next.run()` повертає `UpdateValidationOutcome` лише для читання |

Контексти доступні лише для читання. Вони містять id worker, task queue, namespace
та ідентичність завдання: id завдання, id workflow, id run, тип workflow чи
activity, спробу, а для завдань workflow — довжину історії, trace carrier завдання
та стан replay. Контекст activity також надає декодовані аргументи, ознаку того, чи
є спроба local activity, і `ActivityContext`, який отримує обробник.
Контекст валідації update містить id та спробу завдання валідації, id workflow,
id run і тип workflow, назву update та trace carrier.

Перехоплювачі виконуються в порядку реєстрації. Перший зареєстрований є зовнішнім:
він виконується першим перед завданням і останнім після нього. Кожен hook має
викликати `next`, щоб продовжити ланцюжок; найглибший `next` запускає власну обробку
SDK. Помилки завдання повертаються назовні крізь кожен перехоплювач без змін, якщо
перехоплювач activity чи query навмисно їх не обробить. Перехоплювачі activity
можуть змінювати аргументи через `context.with_args(..)` і перетворювати результати,
а перехоплювачі activity та query можуть відповідати без виклику `next`.
Вбудовані span `ExecutionTelemetry` залишаються зовнішніми навколо всього ланцюжка.

Перехоплювачі завдань workflow не можуть змінити те, що записує workflow:

- `next.run()` не приймає вхідних даних, тож завдання завжди виконується таким,
  яким його отримано.
- Worker надсилає рівно ті команди, які створив workflow. Результат є поданням
  цих команд лише для читання.
- Якщо завдання завершується помилкою, worker повідомляє про цю помилку, навіть
  коли перехоплювач повертає `Ok`. Перехоплювачі бачать її як
  `Error::WorkflowTaskFailed` — опис лише для читання з `.kind()`, `.message()` і
  `.debug()`; worker зберігає початкову помилку.
- Помилка перехоплювача після успішного завдання або повернення без виконання
  `next` спричиняє збій завдання workflow з `Error::WorkflowTaskInterceptor`.
  Нічого не записується, і Server повторює завдання. Workflow не завершується помилкою.
- Перехоплювачі виконуються для кожного завдання workflow. `context.replay_state()`
  має значення `Replaying`, коли завдання перед новим виконанням повторно виконало
  команди, зафіксовані попередніми завданнями, і `Executing` для завдання без
  зафіксованої історії. Worker ніколи не надсилає повторно команди з replay, тож
  команди результату завжди нові для цього завдання: аудитуйте кожен успішний
  результат незалежно від стану replay.
- Якщо завдання завершується помилкою після того, як перехоплювач його спостеріг,
  його повторна спроба може повторити той самий результат; `context.attempt()`
  більше 1 позначає повторну спробу, тому робіть зовнішні записи аудиту
  ідемпотентними.

Перехоплювачі валідації update не можуть змінити те, чи буде update прийнято:

- `next.run()` не приймає вхідних даних, тому валідатор завжди працює із
  завданням у тому вигляді, в якому його отримано, а worker надсилає власне
  схвалення чи відхилення валідатора. Результат є поданням лише для читання:
  `is_approved()`, `is_rejected()`, `is_worker_failure()`, `reason()` та
  `rejection()`.
- Помилка перехоплювача, повернення чи збій без запуску `next` або переривання
  валідації на півдорозі змушують worker натомість повідомити
  `update_validation_worker_failed`. Update не приймається, а повторна спроба
  викликача з тим самим id запиту знову звертається до валідатора.

Офлайн-`WorkflowEnvironment` запускає перехоплювачі activity, зареєстровані на
worker, який він обгортає. У ньому немає завдань workflow чи query, тож ці hook там
не виконуються. Повний контракт перехоплювачів див. у
[README Rust SDK](https://github.com/durable-workflow/sdk-rust/blob/main/README.md#worker-interceptors).

## Паралельність завдань worker {#worker-task-concurrency}

Описані нижче обмежені лінії виконання потребують Rust SDK **4.3.1 або новішого**. Перевірте версію в `Cargo.lock`: наведена вище фіксація встановлення належить окремому кваліфікованому набору артефактів і може обирати старіший SDK. [Перевірка опублікованого пакета](https://github.com/durable-workflow/sdk-rust/issues/107#issuecomment-6360719863) підтверджує три налаштовані слоти, допуск четвертого виклику після звільнення слота і сім завершених workflow, зокрема з обробленою помилкою activity. Вимоги протоколу Server вище залишаються чинними.

`Worker::max_concurrent_workflow_tasks(...)` і `Worker::max_concurrent_activity_tasks(...)` мають типове значення **10** кожен. `run()` та `run_until()` використовують незалежні обмежені лінії workflow і віддалених activity. Значення **1** задає послідовне виконання в межах цього типу завдань. Наприклад, налаштуйте наявний клієнт перед реєстрацією обробників:

```rust
use durable_workflow::Worker;

let mut worker = Worker::new(client.clone(), "payments")
    .max_concurrent_workflow_tasks(1)
    .max_concurrent_activity_tasks(1);
```

Зареєструйте обробники workflow та activity, потім запускайте `run()` або `run_until()` як звичайно. Дві межі по одному все одно дозволяють одночасно виконувати завдання workflow та віддаленої activity. Query має окрему лінію опитування. Клони worker спільно використовують налаштовану місткість, зокрема для одночасних `run_once()`. Клонування не створює додаткового незалежного бюджету.

Доступність у heartbeat відповідає фактично взятим завданням, включно із завантаженням аргументів/історії, виконанням і підтвердженням результату. Порожнє довге опитування залишає місткість доступною. Успіх, помилка, відмова та скасування звільняють локальний слот. Inline local activity займає слот **завдання workflow** та оминає пул віддалених activity. Тому межа activity не обмежує окремо inline-виконання в різних workflow.

Обробники є async future у Tokio і повинні віддавати керування. Для блокувальної роботи використовуйте `tokio::task::spawn_blocking` або окремий процес із явними межами скасування та завершення. Більша паралельність не ізолює CPU і не робить від’єднаний потік скасовуваним. Перегляньте [Worker API](https://rust.durable-workflow.com/durable_workflow/struct.Worker.html) для встановленої версії SDK.

## Позиційні аргументи activity {#positional-activity-arguments}

Activity отримує впорядкований список аргументів. Позиції елементів
кортежу в Rust відповідають позиціям у масиві аргументів PHP. Обидва
виклики передають ідентифікатор замовлення та суму як два аргументи.

```rust
let receipt: String = context
    .activity_typed("orders.charge", ("order-42", 500_u64))
    .await?;
```

```php
$receipt = $context->activity('orders.charge', ['order-42', 500]);
```

Скористайтеся `Worker::register_typed_activity_args` із кортежем на зразок
`(String, u64)`, щоб прочитати обидва аргументи в Rust activity. У PHP
оголосіть ці два параметри після контексту activity.

Якщо єдиний аргумент є списком, передайте `(vec![12_u64, 34],)` у Rust
або `[[12, 34]]` у PHP. Наявний API `Worker::register_typed_activity`
може отримати цей список як `Vec<u64>`. Для позиційного API вкажіть
тип вхідних даних `(Vec<u64>,)`.

## Отримані бюджети retries для activity {#activity-retry-info}

Rust SDK **4.8.0 або новіший** надає `ActivityContext::retry_info()` в обробниках service activity. Перевірте встановлений crate у `Cargo.lock`: окремо вибрана версія встановлення вище може бути старішою. Повернений `ActivityRetryInfo` зберігає початковий `attempt_number()` та отриманий JSON `policy()`, включно з невідомими полями. Це незмінний snapshot цього виклику, незалежний від змінюваних полів сумісності контексту.

Використовуйте `attempt_limit()` і `is_last_configured_attempt()` для тлумачення отриманого бюджету:

| Отримана retry policy | `ActivityAttemptLimit` | Остання налаштована спроба |
| --- | --- | --- |
| Об’єкт із додатним цілим `max_attempts: n` | `Bounded(n)`, включно з першою спробою | `Some(true)`, коли початкова спроба досягає або перевищує `n`, інакше `Some(false)` |
| Об’єкт із `max_attempts: null` | `Unlimited` | `Some(false)` |
| Відсутня policy, кореневий null, відсутнє поле або невалідний ліміт | `Unknown` | `None` |

Helper також повертає `None` для невалідного нульового номера спроби. Типове планування runtime не доводить наявності отриманих метаданих: опублікований контроль Server 2.11.0 без явно заданої policy не містить snapshot, тому повертає `Unknown`, а не виведений `Bounded(1)`. `policy()` відрізняє відсутню policy від отриманого JSON null, не вважаючи жодне з них unlimited. [Перевірка звичайно встановленого пакета](https://github.com/durable-workflow/sdk-rust/issues/135#issuecomment-6366200791) охоплює цей контроль і наведений нижче приклад.

Для fallback останньої налаштованої спроби або сповіщення застосунку зареєструйте обробник у наявному Worker:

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

`Some(false)` не обіцяє нового виконання. Non-retryable failure, скасування, закриття workflow і сплив deadlines можуть завершити роботу до вичерпання налаштованого бюджету. Helper не змінює допуск retries і не надає додаткового часу.

Local activities та прямі виклики `testing::WorkflowEnvironment::run_activity` не мають отриманого snapshot сервера й повертають невідому policy. Нові тести `run_workflow` надають змодельований snapshot, записаний у їхній згенерованій історії. Ця семантика тестів не доводить, що розгорнутий Server передає policy. Див. [ActivityRetryInfo](https://rust.durable-workflow.com/durable_workflow/struct.ActivityRetryInfo.html) та [ActivityAttemptLimit](https://rust.durable-workflow.com/durable_workflow/enum.ActivityAttemptLimit.html).

## Стала ідентичність activity та ідемпотентність зовнішніх операцій {#activity-identity}

Rust SDK **4.9.0 або новіший** надає початкові отримані ідентифікатори через `ActivityContext`. Перевірте встановлений crate у `Cargo.lock`: окремо вибрана вище версія встановлення може бути старішою. Ці методи повертають незмінні значення `Option<&str>`, збережені з початкового claim, зокрема для activity у worker session.

| Метод | Ідентичність і застосування |
| --- | --- |
| `activity_execution_id()` | Одне логічне виконання activity протягом повторних спроб; використовуйте для дедуплікації зовнішньої операції. |
| `workflow_id()` | ID **екземпляра** workflow-власника для бізнес-кореляції. |
| `run_id()` | ID конкретного **run** workflow-власника для кореляції цього запуску. |

Сформуйте ключ для конкретної операції та передайте його ідемпотентному зовнішньому API або сталому журналу ефектів. Цей обробник лише створює ключ: він не списує платіж і не реалізує зовнішню дедуплікацію. Якщо ID activity відсутній, обробник відмовляє до будь-якого ефекту; застосунок натомість може надати власний явно сталий бізнес-ключ.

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

Якщо старіший Server не передає ці поля, вони залишаються `None`. Не замінюйте відсутній логічний ID activity ідентифікатором завдання чи спроби або номером спроби: під час повтору ключ зміниться. Inline local activities можуть отримувати справжні ID батьківських workflow/run, але не мають серверного ID виконання activity до запису команди сервером. Тести activity без Server не мають отриманої ідентичності claim.

Сталий ключ запобігає дублюванню ефектів лише тоді, коли зовнішня система його враховує. [Політика повторних спроб](./activity-options.md#default-attempts) однаково може виконати activity знову; цей API не робить зовнішню роботу exactly-once, не відновлює прогрес heartbeat і не реалізує відновлювані контрольні точки activity.

Див. [методи ідентичності ActivityContext](https://rust.durable-workflow.com/durable_workflow/struct.ActivityContext.html#method.activity_execution_id) та [перевірку звичайного встановлення 4.9.0](https://github.com/durable-workflow/sdk-rust/issues/139#issuecomment-6367230500) з ordinary/cooperative, local і worker-session контролями. Спільний контракт ідемпотентності описано в [гарантіях виконання](../constraints/execution-guarantees.md#service-activity-identity).

## Обмежені звіти про помилки {#bounded-failure-reports}

Ці межі потребують фактично встановленого **Rust SDK 4.10.1 або новішого**. Перевірте `Cargo.lock` worker: новіший client чи checkout не оновлює старіший вибраний worker. Межі стосуються вихідних звітів про помилки, а не вхідної історії чи сторонніх бізнес-payload.

| Поле або envelope | Максимум |
| --- | --- |
| UTF-8 message разом із маркером | 62 KiB |
| Stack, якщо підтримується | 128 KiB |
| Сумарні серіалізовані необов’язкові details, diagnostics і metadata | 64 KiB |
| Повне закодоване тіло запиту помилки | 1 MiB |

Ефективна межа message резервує2 KiB від початкових64 KiB для timeline-префіксів опублікованого Server. JSON escaping, маркери, ідентичність claim та всі інші поля входять до закодованого тіла. Нижча відома транспортна межа може додатково зменшити максимуми. Малі звіти зберігають початковий вміст.

Завеликий текст містить видимий маркер. Наявне `diagnostics.sdk_failure_truncation`, якщо схема його підтримує, записує початкові розміри в байтах та пропущені поля. Workflow/query-task схеми без diagnostics та прості повідомлення команд містять цю статистику в маркері message. Avro details лишаються цілим валідним envelope/runtime reference або повністю пропускаються з маркером; base 64 не обрізається до пошкодженого значення.

Початкові тип винятку, рішення про retry та обов’язкова ідентичність claim зберігаються. Низькорівневі consumers можуть використовувати `Client::fail_activity_task_with_failure` і `Client::fail_workflow_task_with_failure` з опублікованою схемою помилки. `Error::FailureReporting` явно відмовляє, якщо обов’язкові дані не вміщаються; він не визначає retry-результат застосунку й не вигадує коротшу ідентичність.

Локальні помилки обмежуються до того, як їх побачить workflow, включно з нормалізацією whitespace/NUL опублікованого Server. Фінальна перевірка запиту не переписує вже побачений локальний message чи інший бізнес-payload; якщо ці незмінні дані не вміщаються, reporting відмовляє.

Ці SDK-межі не доводять виправлення похідного summary-сховища Core, доставку іншого SDK чи оновлення образу Server. Старіші worker усе ще можуть не надіслати завелику помилку. Див. [політику опублікованого source](https://github.com/durable-workflow/sdk-rust/blob/dd58dd146f1337c3be24ad18fe65e3bb31d78b58/README.md#failure-report-limits) та [спільний довідник помилок](../failures-and-recovery.md#rust-failure-report-limits).

## Причини збоїв активностей {#activity-failure-causes}

Rust SDK **5.13.0** і новіші можуть повідомити, чому активність завершилася збоєм, за допомогою ланцюжка переносних причин. Розмістіть значення `FailureCause` у ланцюжку source під `ActivityError`, який повідомляє активність, починаючи з безпосередньої причини:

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

Код workflow читає їх через `ActivityFailure::causes()`, що повертає значення `ActivityFailureCause` з `failure_type` і `message`:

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

Воркер надсилає причини лише тоді, коли його відповідь на реєстрацію оголошує можливість `activity_failure_cause_chain`. Для цього потрібен нативний Server 3.54.0 або новіший з `DW_ACTIVITY_FAILURE_CAUSES_ENABLED=true`. Локальні активності ніколи не надсилають причин. Список закінчується на першій ланці, яка не є `FailureCause`, і на першій причині, що не вміщується в оголошені межі. Рядки ніколи не обрізаються й не скорочуються. Якщо Server відхиляє список, воркер записує відмову в журнал без тексту причин і ще раз повідомляє той самий збій без причин. Причини ніколи не змінюють повідомлений тип, деталі, позначку `non_retryable` чи рішення щодо повторної спроби.

Workflow-воркери реєструють `activity_failure_cause_chain_reader`. Оновіть їх, перш ніж вмикати налаштування Server. Запуск із збереженими причинами експортується лише як переносний конверт: `Client::export_portable_workflow_history(workflow_id, run_id, signing_key)` запитує й перевіряє його, а `WorkflowHistory::from_portable_export` відтворює. Для такого запуску `Client::export_workflow_history` отримує `409 history_export_portable_envelope_required`. Порядок розгортання описано в розділі [Ланцюжки причин збоїв активностей](../failures-and-recovery.md#activity-failure-cause-chains).

## Затримки повторних спроб activity {#activity-retry-backoff}

Починаючи з Native Server 3.35.0, для нових віддалених активностей без тайм-аутів start-to-close, schedule-to-close або heartbeat типовий строк спроби становить одну годину. Див. [параметр простору імен і правила строків виконання](./activity-options.md#default-remote-activity-deadline). Без політики повторних спроб активність має [одну спробу](./activity-options.md#default-attempts).

`ActivityRetryPolicy::new(max_attempts)` рахує загальну кількість спроб разом
із першою. У `exponential_backoff(initial, coefficient, maximum_interval)`
значення `None` не задає верхньої межі інтервалу. Передайте `Some(maximum)`,
щоб явно обмежити інтервали. Типова політика передбачає одну спробу
з порожнім списком затримок.

Для дев’яти спроб загалом початкова затримка в одну секунду, коефіцієнт два
та `None` кодують `1, 2, 4, 8, 16, 32, 64, 128` секунд для восьми повторних
спроб. Скінченний бюджет спроб і початковий строк schedule-to-close, якщо
його налаштовано, і далі обмежують повторні спроби. Арифметичне переповнення
або вихід за межі протоколу повертає `ActivityOptionsErrorKind::BackoffOverflow`
під час валідації.

Replay зберігає весь записаний список затримок і точно порівнює його разом
з іншими відомими полями політики. Зміна лише максимуму сумісна, якщо
закодований список залишається ідентичним. Максимум, що змінює список,
змінює політику, навіть якщо змінений елемент не використовувався. Додавання
межі в 60 секунд до прикладу змінює його список і може спричинити відмову
replay з `activity_retry_policy_mismatch`.

Див. [приклад політики повторних спроб Rust](https://github.com/durable-workflow/sdk-rust/blob/7325699d7f09e57293d66169541d26efdd484f82/README.md#activity-retry-policies)
та опублікований [API ActivityRetryPolicy](https://rust.durable-workflow.com/durable_workflow/struct.ActivityRetryPolicy.html#method.exponential_backoff).

## Локальні activity {#local-activities}

Rust SDK 3.1.0 додає inline local execution на workers із налаштуванням
`Worker::local_activities(true)`. Реєструйте callbacks звичайними
методами реєстрації activity, а потім викликайте local activity methods
контексту workflow. Конфігурацію retry та timeout наведено у
[виконуваному прикладі](https://github.com/durable-workflow/sdk-rust/blob/3.1.0/examples/local_activities.rs)
та [довіднику LocalActivityOptions](https://rust.durable-workflow.com/durable_workflow/struct.LocalActivityOptions.html).

Server записує термінальний результат для cold replay.
Незафіксовані локальні ефекти можуть повторитися після втрати worker
і мають бути ідемпотентними. Асинхронні callbacks мають передавати
керування Tokio. Блокувальна робота потребує окремого нагляду процесу.
Inline local execution та підготовлений кооперативний локальний нагляд
використовують окремі профілі worker.

## Сеанси worker {#worker-sessions}

Увімкніть `Worker::worker_sessions(true)` та оголосіть вимоги,
які задовольняє worker, через `capabilities(...)`.
Спрямовуйте віддалені activities через
`in_worker_session(WorkerSessionOptions::new(session_id))`.
Контекст activity надає спільний handle через `worker_session()`.
Явні handles підтримують `create()`, `renew()` та `close(reason)`
після реєстрації worker.

Обмежте кількість worker sessions через `max_concurrent_worker_sessions(...)`,
а одночасні activities session — через `max_concurrent_activities(...)`.
Явно поновлюйте idle handles. Heartbeats activity також поновлюють lease
власника, зберігаючи початковий абсолютний TTL. Асинхронний callback,
який передає керування Tokio, відкидається після локально визначеного
спливу lease чи TTL без потреби в application heartbeats.

Ресурси session живуть у процесі власника. Заміна має відбудувати їх.
Перервані зовнішні ефекти потребують ідемпотентності та attempt fencing.
Зафіксовані результати replay без повторного виконання callback.
Graceful shutdown закриває утримувані sessions перед deregistration.
Local activities не можуть використовувати session routing.

Підтримка sessions починається з Rust SDK 3.2.0.
Використовуйте Server 2.5.1 або новіший.
[Виконуваний приклад](https://github.com/durable-workflow/sdk-rust/blob/3.2.0/examples/worker_sessions.rs)
повторно використовує process-local cache у двох типізованих activities
та виводить його generation. Конфігурацію і методи життєвого циклу наведено
в [WorkerSessionOptions](https://rust.durable-workflow.com/durable_workflow/struct.WorkerSessionOptions.html)
та [WorkerSession](https://rust.durable-workflow.com/durable_workflow/struct.WorkerSession.html).

## Обмежений кеш sticky execution {#bounded-sticky-execution}

Увімкніть `Worker::sticky_cache(StickyCacheOptions::new(capacity))`, щоб
зберігати незмінну закодовану історію для наступного replay. Типово кеш
вимкнений. Задайте `max_history_bytes(...)` і `ttl(...)`, щоб обмежити
збережену історію та її час життя. Передбачте додаткову пам’ять для
декодування й replay.

Ключ кешу містить ідентичність workflow, run та збірки. Заміна worker,
спливання, витіснення або некоректний курсор історії повертає виконання
до повного replay стійкої історії. Термінальні workflow та зупинені workers
видаляють свої записи. Код workflow має правильно відтворюватися з порожнім кешем.

Підтримка починається з Rust SDK 3.4.0 та кваліфікованої базової версії Server.
Дивіться [довідник конфігурації](https://rust.durable-workflow.com/durable_workflow/struct.StickyCacheOptions.html),
[виконуваний приклад](https://github.com/durable-workflow/sdk-rust/blob/3.4.0/examples/sticky_execution.rs)
та [посібник переносної спорідненості workers](./portable-worker-affinity.md).

## Підготовка прикладу опублікованого репозиторію {#prepare-the-released-repository-example}

[Приклад `hello_world`](https://github.com/durable-workflow/sdk-rust/blob/4b2440a5618ccc1c98960ea2e1e62127042c3590/examples/hello_world.rs)
репозиторію реєструє Rust worker, починає workflow, надсилає signal,
виконує activity, повідомляє heartbeat activity й очікує завершеного результату. Оскільки приклад запускає клієнт застосунку та worker в одному процесі,
шлях нижче підключає його до самостійно розгорнутого Server.

Для відтворюваної вправи отримайте точний код crate, записаний
у перевіреному наборі. Значення нижче генерується з цього машиночитаного
джерела. Каталог прикладу абсолютний, щоб наступний крок
міг перейти до нього безпосередньо:

<!-- docs-example id="rust.sdk.repository-source" -->
```bash
export DURABLE_WORKFLOW_RUST_VERSION=%%artifact.rustSdkVersion%%
export DURABLE_WORKFLOW_RUST_EXAMPLE_DIR="$PWD/durable-workflow-rust-${DURABLE_WORKFLOW_RUST_VERSION}"
git clone --depth 1 --single-branch --branch "$DURABLE_WORKFLOW_RUST_VERSION" \
  https://github.com/durable-workflow/sdk-rust.git "$DURABLE_WORKFLOW_RUST_EXAMPLE_DIR"
```

## Запуск спільного прикладу з власним Server {#run-the-combined-example-with-self-hosted-server}

Незмінений `hello_world` приймає один токен для самостійно розгорнутого
Durable Workflow Server, чия політика автентифікації дозволяє
тим самим обліковим даним виконувати команди workflow і polling роботи:

<!-- docs-example id="rust.sdk.self-hosted" -->
```bash
cd "$DURABLE_WORKFLOW_RUST_EXAMPLE_DIR"
DURABLE_WORKFLOW_SERVER_URL=http://localhost:8080 \
DURABLE_WORKFLOW_AUTH_TOKEN=dev-token \
cargo run --example hello_world
```

Приклад використовує namespace `default`, підготовлений локальним quickstart
Server. Задайте `DURABLE_WORKFLOW_TASK_QUEUE`, щоб перевизначити стандартну чергу `rust-workers`.

## Запуск із серверними тайм-аутами workflow {#start-with-server-enforced-workflow-timeouts}

Rust SDK надає `WorkflowStartOptions` та `Client::start_workflow_with_options`
для deadlines workflow, які Server контролює навіть після завершення
процесу-ініціатора. Execution timeout охоплює весь екземпляр workflow,
включно з runs continue-as-new. Run timeout охоплює один run
і обчислюється заново на початку нового run.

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

`Client::start_workflow` залишає обидва тайм-аути невстановленими. Укажіть термін у цілих секундах або передайте `0`, щоб скинути параметр. Якщо встановлено обидва тайм-аути, тайм-аут запуску не може перевищувати тайм-аут виконання. SDK пропускає невстановлені тайм-аути в запиті. Сервер застосовує політику простору імен. Якщо відповідного обмеження немає, тайм-аут не обмежений. Дивіться [Тайм-аути](/docs/features/timeouts) щодо термінів і поведінки continue-as-new.

`WorkflowStartOptions` також задає memo нового run через `.memo(key, value)`
і його search attributes через `.search_attributes(update)` із типізованого
`SearchAttributeUpdate`. Кожне з них надсилається лише тоді, коли має запис,
тож describe або запит видимості бачить їх ще до першого workflow task run.
`Client::signal_with_start` приймає їх у `SignalWithStartOptions.start`. Видалення search attribute
не має сенсу під час запуску й відхиляється ще до надсилання будь-чого. Запуск,
який повертає наявний відкритий run, зберігає memo і search attributes цього run.

Це політика workflow, а не HTTP timeout чи timeout polling результату.
Зокрема, `WorkflowResultOptions::timeout` лише припиняє локальне очікування
виклику `result()`. Він не закриває, не скасовує й не змінює run workflow.
Ініціатор може перевірити повернену ідентичність та чекати знову.
Execution чи run deadline із `WorkflowStartOptions` є durable-станом Server.
Після його спливу Server закриває run із термінальним результатом `timed_out`.

## Детерміновані паралельні групи {#deterministic-parallel-groups}

`WorkflowContext::parallel` та його alias `join` поєднують activities,
дочірні workflows, timers, змішані та вкладені групи без нової команди Server.
Конструктори `ParallelOperation` відкладають кожен leaf
до визначення всього дерева:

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

Кожен leaf має спільну сталу ідентичність групи та повний шлях
від зовнішнього до внутрішнього рівня. Успішні результати зберігають
вкладену форму та порядок вхідних даних. `Error::ParallelFailed`
зберігає типізовану причину leaf, детермінований шлях учасника,
шлях групи та завершених сусідів. Незавершені й завершені історії
replay без повторного планування. Точні дублікати та пізні completions
не змінюють вибраного позиційного результату.

## Стійкий вибір першого завершення {#durable-first-completion-selection}

`WorkflowContext::select` та `select_keyed` одночасно починають двох
учасників, як-от activity, дочірній workflow, timer, signal, очікування умови
або групу дочірніх workflows, а потім продовжують із переможцем, записаним
runtime. Native Server допускає лише пари, які він перелічує в
`selection_member_pairs`, і відхиляє інші форми з
`development_selection_shape_unqualified`; див.
[пари вибору](../features/concurrency.md#selection-pairs):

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

`SelectionResult` зберігає сталий ключ/index, вид та ідентичність операції,
типізоване значення чи помилку й `DurableOperationHandle` кожного учасника.
Інші учасники продовжують виконання, доки workflow пізніше не очікує
`handle.await_result()` або `handle.cancel()`.
Future скасування повертає unit. Лише зафіксована історія
`SelectionOperationCancelled` доводить, що скасування перемогло.
Replay проходить запит без такого запису, а `await_result()`
повертає completion, який зафіксувався раніше.
Restart і replay використовують збереженого переможця.
Пізні чи повторні термінальні події не можуть його змінити.

## Сервісні операції {#service-operations}

Починаючи з версії 4.0.0, `ctx.call_nexus_service_with_options` викликає
операцію, яку namespace публікує в каталозі сервісів (Nexus), а
`ctx.call_nexus_service` викликає операцію у власному namespace workflow. Як
опублікувати операцію, див. у розділі
[Виклики сервісів між namespace](./service-operations.md). Replay повертає
записаний результат без повторного виклику:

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

Невдалий виклик повертає `Error::NexusOperationFailed`, чиї `status`,
`exception_type` і `message` описують збій, а `service_call_id` називає
виклик.

За замовчуванням виклик очікує результат. Коли `options.wait_for` має значення
`NexusWaitFor::Accepted`, він повертається, щойно виклик прийнято, а подальший
результат виклику до workflow не доходить. На Server, який не виконує сервісні
виклики, він повертає `Error::ServiceOperationsUnavailable` і нічого не
надсилає.

## Компенсація saga {#saga-compensation}

Реєструйте compensation лише після завершення відповідної forward activity,
потім передайте forward-результат до `Saga::finish`:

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

Оброблена помилка виконує наявну команду activity у зворотному порядку
реєстрації, по одній compensation. Компенсація зупиняється на першій помилці.
`Error::SagaCompensationFailed` зберігає обидві типізовані помилки,
тип compensation activity та порядок її реєстрації через restart і replay.
Термінальний `cancel_workflow` не відновлює код workflow для compensations.

## Детерміновані побічні ефекти та маркери версій {#deterministic-side-effects-and-version-markers}

Rust SDK записує невеликі недетерміновані значення через
`WorkflowContext::side_effect` та виводить детерміновані UUIDv4 через
`WorkflowContext::uuid_v4`. Cold replay декодує записане значення
замість повторного виклику callback. Змінений порядок, відсутні,
повторні чи несумісні з codec маркери повертають типізований
`Error::NonDeterministicReplay`.

Використовуйте `WorkflowContext::get_version(change_id, min_supported, max_supported)`,
щоб зберігати replay-сумісність старих і нових гілок workflow під час rollout.
Нові runs записують `max_supported`, а наявні використовують durable-маркер.
`patched(change_id)` надає булеву форму rollout,
а `deprecate_patch(change_id)` зберігає маркер після завершення старої гілки.
Спільну durable-семантику описано в
[side effects](/docs/features/side-effects/) та [версіюванні](/docs/features/versioning/).
Перш ніж підвищити `min_supported` або видалити гілку `patched()`,
скористайтеся [перевіркою використання версій](/docs/features/versioning/#check-version-usage),
щоб знайти відкриті запуски, які досі від неї залежать; починаючи з 6.8.0,
`Client::workflow_version_usage(VersionUsageOptions::new(workflow_type, change_id, min_version))`
читає її, по одній сторінці за виклик. Маркери, записані Rust SDK,
класифікуються так само, як маркери з інших SDK.

## Журналювання workflow з урахуванням replay {#workflow-logging}

Rust SDK 4.17.0 додає `ctx.logger().info("message")` для спостережень із коду workflow. Події надходять до наявного `tracing` subscriber застосунку з target `durable_workflow::workflow` та незмінними прив’язаними SDK полями `namespace`, `workflow_instance_id` і `workflow_run_id`. Налаштуйте subscriber хоста; SDK не встановлює глобальний subscriber.

Звичайні виклики журналювання виконуються знову, коли worker відновлює історію workflow. Logger workflow не видає повідомлень під час replay зафіксованого префікса, query/offline та завершених історій, зокрема після холодної заміни worker, а також поза активним викликом. Він може видавати повідомлення лише в новому виконанні після цього префікса з повною прив’язаною ідентичністю run. `ctx.replay_state()` спостерігає поточну межу спожитої історії, а не Boolean, зафіксований на початку task:

| `WorkflowReplayState` | Спостереження |
| --- | --- |
| `Replaying` | Відновлення зафіксованої історії або query; повідомлення workflow пригнічуються. |
| `Executing` | Нове виконання після зафіксованого префікса; повтор незафіксованої task може повторити повідомлення. |
| `Unavailable` | Поза цим викликом workflow або без можливості безпечно прочитати стан; повідомлення пригнічуються. |

Порядок довговічних команд має бути незалежним від цього стану спостереження й доставки журналу. Повідомлення незафіксованої спроби може повторитися після збою чи retry; logger не є outbox із гарантією exactly-once. Обробники застосунку мають бути обмеженими й неблокувальними, наприклад із власною чергою журналювання. Panic subscriber з розкручуванням стека ізольовано від результату workflow; переривання процесу та блокувальні обробники залишаються відповідальністю застосунку.

Дивіться [опублікований посібник журналювання](https://github.com/durable-workflow/sdk-rust/blob/4.17.0/README.md#workflow-logging), [API WorkflowLogger](https://rust.durable-workflow.com/durable_workflow/struct.WorkflowLogger.html) та [API WorkflowReplayState](https://rust.durable-workflow.com/durable_workflow/enum.WorkflowReplayState.html). [Registry-перевірки lifecycle/deadline](https://github.com/durable-workflow/sdk-rust/pull/269#issuecomment-6868388853) і [приймання журналювання з чотирма процесами](https://github.com/durable-workflow/sdk-rust/pull/269#issuecomment-6868494262) записано на вказаному кортежі native Server 3.10.0 linux/amd64. Інші binding та ширша кваліфікація replay/producer зберігають окремі межі.

## Безпечний для replay час workflow {#replay-safe-workflow-time}

`WorkflowContext::replay_now()` повертає безпечний для replay бізнес-час UTC як
`Result<DateTime<Utc>>`. На звичайному вході це початок run (для наступника redrive — початок початкового run) з `replay_clock`
завдання (Server 3.6.0 і новіші). Після кожного підтримуваного спожитого
стійкого кроку (activity, timer, дочірні workflow, перевірені групи) це записаний час цього кроку. Очікування умови, позначене для годинника
розв'язання v1, повертає свою записану мить розв'язання, коли його задовольняє
signal (Rust SDK 5.1.0 і новіші, із нативним Server 3.34.0 або Workflow 2.48.0).
Будь-яке інше задоволене очікування умови зберігає попереднє значення, а
очікування умови, що завершилося за тайм-аутом, повертає записаний час свого
timer тайм-ауту (Rust SDK 4.31.0 і новіші). Див.
[Очікування умов](./python.md#condition-wait-clock). Задоволене очікування
сигналу також зберігає попереднє значення (Rust SDK 4.32.0 і новіші), бо
Server записує `SignalApplied` лише тоді, коли завершується завдання workflow,
яке відновлює виконання. Раніші випуски відтворюють час `SignalApplied`, який
їхнє перше виконання не могло прочитати. Повторні читання між стійкими
кроками повертають те саме значення, а кожен replay повертає ті самі значення. Після `select()` або `select_keyed()` годинник повертає записаний час рішення вибору (Rust SDK 4.29.0 і новіші), навіть коли учасник, що програв, завершується пізніше. Упорядковуйте створені події за зміщенням потоку, послідовністю вихідної скриньки або локальним лічильником workflow, а не за цією часовою позначкою.

Якщо SDK не може довести час, він повертає `Error::ReplayClockUnavailable`. Це
стосується вбудованих і локальних операцій (побічні ефекти, маркери версій,
локальні activity, memo), які лишаються недоступними, доки Core не визначить
для них збережений час. Читання годинника одразу після такого кроку не
переноситься між runner і змішаними флотами; див.
[Читання годинника після вбудованих кроків не переносне](./python.md#inline-step-clock-reads).
Офлайн-replay передає носій через
`WorkflowHistory::replay_clock(carrier)`. Повний перелік, правило для query і
перевірок, стан випуску та примітку щодо оновлення див. у
[семантиці годинника для всіх SDK](./python.md#advancing-replay-clock).

## Правила детермінізму Rust {#rust-determinism-rules}

Replay має створювати ті самі durable-команди в тому самому порядку для записаного входу й історії. Звичайні колекції, годинники та примітиви конкурентності Rust не зберігають цей контракт автоматично:

| Шаблон у коді workflow | Durable-заміна |
| --- | --- |
| Планування під час обходу `HashMap` | Спочатку сортуйте ключі або використовуйте `BTreeMap`. |
| Системний годинник, `thread_rng` чи новий UUID | `ctx.replay_now()` для бізнес-часу; інші значення записуйте через `ctx.side_effect(...)` або використовуйте activity. |
| `tokio::time::sleep` чи `std::thread::sleep` | `ctx.sleep(...)` або `ctx.start_timer(...)`. |
| `tokio::select!` чи перегони звичайних future | `ctx.select(...)` або `ctx.select_keyed(...)`. |
| Невідстежувані конкурентні durable-виклики | `ctx.parallel(...)` зі стабільним порядком входів. |
| Мережа, файлова система чи змінний зовнішній I/O | Зареєстрована activity. |
| Зміна порядку наявних команд під час розгортання | Стабільна гілка `ctx.get_version(...)`, перевірена на записаній історії. |

Зовнішні ефекти activity все ще мають бути ідемпотентними; детермінізм не робить повторний платіж чи запис файлу безпечним. Див. [ідемпотентність і детермінізм](../constraints/idempotent-vs-deterministic.md).

## Офлайн-тести й replay {#offline-testing-and-replay}

Ці API потребують Rust SDK **4.5.0 або новішого**. Перевіряйте `Cargo.lock`: окрема комбінація встановлення вище може вибрати старіший crate без цих API. [Перевірка звичайного встановлення 4.5.0](https://github.com/durable-workflow/sdk-rust/issues/105#issuecomment-6362112580) підтверджує дванадцять перевірок без Server, цей скомпільований приклад і експорт/replay із реального Server 2.11.0. Вона не змінює вибрану комбінацію Server/SDK.

### Unit-тести activity і workflow {#rust-activity-workflow-tests}

`testing::WorkflowEnvironment` запускає зареєстровані workflow й activity у поточному процесі. Використовуйте `from_worker(worker)` для реєстрацій застосунку або реєструйте callback безпосередньо; `worker_mut()` надає звичайні типізовані API реєстрації. Mock задається явно: справжні callback activity виконують власний код, тому свідомо замінюйте зовнішні ефекти.

Для перевіреного рецепта використовуйте `durable-workflow = "=4.5.0"`, Tokio з `macros`, `rt-multi-thread` і `time`, а також `serde_json = "1"` для помічника експорту нижче. Збережіть опублікований приклад як `examples/workflow_testing.rs` і запустіть `cargo run --example workflow_testing`:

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

Прямий `run_activity` виконує одну спробу. Усередині `run_workflow` записана retry policy застосовується до передавання остаточної помилки коду workflow. Справжні чи mock-помилки віддалених/локальних activity використовують типізований `Error::ActivityFailed` із типом винятку, номером спроби та ознакою non-retryable; необроблена помилка workflow зберігає початковий варіант Rust. Heartbeat збираються локально. Коли JSON не зберігає початкове значення Avro, використовуйте варіанти `*_avro_value`.

### Replay експортованого запуску {#rust-replay-export}

Зареєструйте кандидатний workflow, а потім завантажте самодостатній JSON-bundle з `dw workflow:history-export` або `Client::export_workflow_history(workflow_id, run_id).await?`. Додайте цей помічник до прикладу вище; він використовує ті самі імпорти й очікує завершений fixture:

```rust
fn replay(env: WorkflowEnvironment) -> std::result::Result<(), Box<dyn std::error::Error>> {
let export = serde_json::from_slice(&std::fs::read("workflow-history.json")?)?;
let history = WorkflowHistory::from_export(export)?;
let report = env.replay(&history)?;
assert!(report.completed); // A running snapshot can remain durably pending.
Ok(())
}
```

Для сирої історії об’єднайте **всі сторінки** й використовуйте `WorkflowHistory::from_history("hello", original_input, response)`, надавши початкову task queue, якщо її немає. Збережіть початковий вхід і записані результати; видалені/редаговані payload, нерозв’язані зовнішні посилання та залишені page token відхиляються. Помічник експорту SDK завантажує payload за посиланнями. Сам replay не звертається до Server і не виконує callback activity.

Replay використовує декодування worker, side effect, version marker і записані результати select. Змінені чи переставлені команди повертають `Error::NonDeterministicReplay(ReplayFailure)` з `sequence`, `expected` і `actual`; перевірка встановленого пакета на реальному експорті знаходить змінену activity на послідовності 3. Нові команди за межами знімка теж відхиляються. Відкритий знімок може показати durable-очікування префікса замість завершення: перевіряйте очікуваний результат, а нові гілки тестуйте свіжим виконанням у процесі й інтеграційними тестами. Див. [опубліковані replay-тести](https://github.com/durable-workflow/sdk-rust/blob/4.5.0/tests/workflow_testing.rs).

### Межі виконання {#rust-test-execution-limits}

Затримки timer і retry пропускаються. Паралельні callback виконуються в порядку команд, тому середовище не тестує перегони планування чи продуктивність. Воно не моделює черги, lease чи розгортання. Callback activity мають віддавати керування; `max_steps(n)` обмежує durable-переходи, команди й спроби (типово 10 000), а `tokio::time::timeout` може обмежити час асинхронного callback.

Моделювання таймаутів activity, **нові перегони select**, signal, діти, service, session, continue-as-new і скасування потребують інтеграційних тестів; непідтримувані команди повертають `Error::Testing`. Записаний переможець select може відтворюватися, хоча нові перегони select не моделюються. Зберігайте тести на справжньому runtime для цих меж. Див. [testing API](https://rust.durable-workflow.com/durable_workflow/testing/index.html) та [опублікований контракт виконання](https://github.com/durable-workflow/sdk-rust/blob/4.5.0/README.md#testing-without-a-server).

## Сумісність входу та відновлення {#entry-compatibility-and-recovery}

**Підтримка в опублікованих випусках.** SDK Rust 3.5.6 запровадив наведений нижче захист входу, а Server 2.9.9 додав маршрутизацію та відновлення. Це мінімальні версії для цих можливостей. Установлюйте поточні стабільні випуски, щоб отримувати виправлення безпеки.

`Worker::register_typed_workflow` і типізовані адаптери зі станом десеріалізують записаний вхід до виклику handler застосунку або його фабрики стану. Несумісна форма входу повідомляє тип помилки task `WorkflowEntryArgumentsMismatch` і причину `workflow_entry_arguments_mismatch`, не надсилаючи `fail_workflow`. Локальна помилка SDK — `Error::HandlerType` для входу workflow: вона містить workflow й очікуваний Rust-тип, а не записане значення. Низькорівневі handler workflow не отримують нових перевірок Rust-сигнатури. Помилка, повернена handler застосунку після успішного входу, залишається звичайною помилкою workflow, навіть якщо її текст схожий на діагностику входу.

Керований worker автоматично оголошує `workflow_entry_arguments_validation`. Перевірений Server зберігає невдалий task заблокованим для replay і залишає оригінальний run нетермінальним. Старіші runtime можуть натомість повторювати task, тому самого SDK недостатньо для повного контракту відновлення.

Використайте `Client::describe_workflow_run(workflow_id, run_id)` для огляду оригіналу та debug endpoint вибраного run для причини task. Відновіть сумісне декодування входу й код перед викликом `Client::repair_workflow_run(workflow_id, run_id)` із [процедури відновлення](../failures-and-recovery.md#service-entry-recovery). Він повертає `repair_dispatched` або `repair_not_needed` і відхиляє run, який уже не є поточним, із `historical_run_command_rejected`. Збережіть початкові вхід, історію, namespace, queue, build і дедлайни; версіонуйте зміни durable-команд усередині сумісного handler і перевіряйте холодний replay. Див. [маршрутизацію визначень](./worker-compatibility-routing.md#definition-fingerprint-evolution).

## Скасування, примусове завершення та термінальні результати {#cancel-terminate-and-handle-terminal-outcomes}

У service mode `cancel_workflow` та `terminate_workflow` закривають run
негайно. Вони записують різні термінальні результати, але не просять код
workflow виконати cleanup. Для обмеженого cleanup workflow використовуйте
`request_cancellation()` із workers, які підтримують кооперацію.
Політики операцій, supervision та recovery описано в
[настанові кооперативного скасування](/docs/polyglot/cancellation). Щоб
скасувати частину workflow, поки run продовжує роботу, використайте
[область скасування](/docs/polyglot/cancellation#cancellation-scopes).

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

`cancel_workflow` і `terminate_workflow` рівня instance вибирають
поточний run на Server. Для безпеки вибраного run викликайте
`cancel_workflow_run` або `terminate_workflow_run` чи методи handle
`cancel_selected_run` і `terminate_selected_run`.
Якщо вибраний run застарів, `Error::WorkflowCommandRejected` надає
сталий reason `historical_run_command_rejected` разом із workflow ID,
run ID, областю цілі, HTTP status і тілом відповіді.

Успішний `WorkflowHandle::result` продовжує повертати декодоване
JSON-значення. Для решти результатів обробляйте типізовані термінальні
варіанти. Розгалужуйтеся за сталими полями reason та category,
а не за текстом відображення:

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

Кожен термінальний результат містить ідентичність workflow та run.
Він також зберігає публічний reason, категорію та ідентичність помилки,
тип і клас винятку, non-retryable стан, повідомлення та payload винятку,
якщо Server їх надає. Локальний deadline очікування має
reason `result_wait_timeout` і category `client_timeout`.
Серверний timeout є термінальним run `timed_out` зі сталим reason
`execution_timeout` або `run_timeout`.

Handles обох методів start зберігають вибраний `run_id`.
`WorkflowHandle::result` описує маршрут конкретного run, тому повторне
використання workflow ID для нового run не може непомітно повернути
новіший результат під час очікування. Зберігайте `outcome.workflow_id`
та `outcome.run_id` у логах, метриках і записах retry.
Використовуйте пошук рівня instance лише коли навмисно стежите за поточним run.

## Оновлення workflow {#workflow-updates}

Rust підтримує durable updates у ролях клієнта застосунку,
вибраного handle та написання worker. Використовуйте
`Client::update_workflow` чи `WorkflowHandle::update` для JSON-сумісних
значень, а відповідні `update_workflow_avro_value` чи `update_avro_value`
для явно типізованих Avro-значень.

Workers реєструють іменовані обробники через `Worker::register_update`.
Використовуйте `register_update_avro_value`, коли обробник безпосередньо
приймає та повертає Avro-значення. Update є durable-зміною workflow
з результатом. Він відрізняється від signals без очікування відповіді
та read-only queries із replay.

### Помилки вхідних даних і відтворення update {#update-input-and-replay-failures}

Ця поведінка діє з Rust SDK 5.4.0.

Якщо worker не може декодувати аргументи прийнятого update, цей update
завершується з `update_argument_decode_failed` і фіксованим повідомленням.
Запуск workflow триває. Клієнти можуть викликати
`Error::update_execution_failure()`, щоб отримати квитанцію про помилку
та ідентифікатори workflow, запуску, update і помилки. Обробник Avro, який
сам перетворює аргументи, може повернути `Error::UpdateArgumentDecode`,
якщо перетворення завершилося помилкою.

Без захисту payload Native Server під час надсилання відхиляє аргументи, які не відповідають контракту обробника цього запуску, з кодом `invalid_update_arguments`. Жоден worker не отримує такий update. Із захистом payload аргументи перевіряє worker.

У Native Server 3.35.0 квитанція про помилку update для клієнта містить повідомлення та ідентифікатор помилки. Тип винятку є лише в незахищеній події історії `UpdateCompleted`. Із захистом payload Native записує `ProtectedUpdateFailed` і повертає загальне повідомлення «Protected update execution failed.». У [Server #1508](https://github.com/durable-workflow/server/issues/1508) відстежується збереження фіксованого коду для захищених помилок.

Якщо worker не може декодувати вхідні дані або результат зафіксованого
update, задача workflow повідомляє `payload_type_mismatch` і номер події
в історії. Сумісний worker може продовжити той самий запуск. Під час
відтворення workflow читає зафіксовані аргументи через
`WorkflowContext::updates` або `updates_avro_value`. Обробники запускаються
лише для щойно отриманих update.

### Валідатори update {#update-validators}

Починаючи з Rust SDK 4.25.0, worker може відхилити update ще до його прийняття.
Зареєструйте валідатор через `Worker::register_update_validator` після
обробника update з тим самим іменем:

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

`register_update_validator_avro_value` приймає значення Avro. Валідатор із
відновленим станом, `register_replayed_update_validator::<S>`, читає від'єднану
копію відновленого стану workflow; він має використовувати той самий тип стану,
що й відновлений workflow. Worker оголошує валідатор, відхиляє реєстрацію, якщо
Server не оголошує синхронну валідацію update, і опитує задачі workflow та
валідації update разом. Для кожної задачі валідації він виконує лише валідатор:

- `Ok(())` схвалює update, і Server його приймає.
- `UpdateRejection` відхиляє його з `update_validator_rejected`, повідомленням,
  типом і помилками валідації. Update ніколи не приймається, і його обробник
  ніколи не виконується. Server записує відхилення лише як аудиторську подію
  `UpdateRejected`.
- Валідатор, що додає команду workflow, відхиляється з
  `UpdateValidatorCommandRefused`, а panic чи збій replay повідомляє
  `update_validation_worker_failed`.

На клієнті `Error::update_validator_rejection()` повертає повідомлення, помилки
валідації та ідентифікатори відхилення, а `Error::is_update_validation_failed()`
охоплює тайм-аути та збої worker. Звичайний невдалий update не відповідає жодному
з них. Валідатори ніколи не виконуються під час replay. Interceptor-и worker обгортають
задачі валідації update через `execute_update_validation_task`; вони бачать
рішення валідатора, але не можуть його змінити.

## Оболонка payload {#payload-envelope}

Вхідні дані workflow, signals, activities, queries та результати
використовують опублікований контракт `PayloadEnvelope`:
`codec` та закодований `blob`. Стандартний шлях SDK `avro`
використовує оголошену залежність `apache-avro` та закріплену версійовану
Value schema платформи. Не створюйте blob самостійно й не замінюйте
оболонку записом, специфічним для реалізації.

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

`start_workflow` та `start_workflow_with_options` автоматично
застосовують цю оболонку до серіалізовуваних вхідних даних.
Використовуйте публічні helpers лише коли програма має
безпосередньо обмінюватися оболонкою.

Якщо цільовий тип Serde є мапою, наприклад `BTreeMap` або `HashMap`, Rust може декодувати порожній масив PHP (`[]`) як порожню мапу, зокрема у вкладеному полі. Декодування непорожнього списку в мапу й далі завершується помилкою. Rust кодує порожню мапу як мапу Avro. Під час декодування в `serde_json::Value` різниця між `[]` і `{}` зберігається.

### Обмеження декодування {#avro-decode-limits}

Починаючи з 6.5.0, бінарний декодер Avro застосовує обмеження, спільні для всіх SDK Durable Workflow. Один payload декодується щонайбільше у 1 048 576 значень, причому кожне значення й кожен ключ map враховується один раз; інакше його відхиляють з `avro_value_limit_exceeded`. Блок масиву або map, що оголошує більше елементів, ніж залишилося байтів у payload, відхиляється з `avro_block_count_exceeds_input` ще до будь-якого виділення пам’яті, а вкладеність, як і раніше, обмежена 1 024 рівнями. Кожна відмова — це `Error::Codec`, повідомлення якого починається з її коду. `AvroDecodeLimits::new().with_max_values(n).with_max_depth(d)` будує обмеження, а `set_avro_decode_limits(...)` задає їх для всього процесу до запуску будь-якого клієнта чи worker. `with_max_depth` може лише зменшити обмеження вкладеності, наприклад до 64, а нижче обмеження також відхиляє payload, уже записані в історіях workflow.

## Heartbeat activity {#activity-heartbeats}

Для віддалених activities `ActivityContext::heartbeat(...).await` повертає `Result<ActivityHeartbeatResponse>`. Поширюйте помилки й перевіряйте `should_stop()` в успішній відповіді. Помилки прямих запитів охоплюють `Error::Transport` і типізовані відмови HTTP `Error::ActivityTaskRejected`. Завдання з кооперативним наглядом може натомість повернути `Error::ActivityExecutionAbandoned`, якщо heartbeat або перевірка повноважень зазнає збою. Припиняйте зовнішню роботу після втрати повноважень. Не припускайте, що callback завжди досягне коду очищення програми.

Перше вікно heartbeat починається під час отримання runtime повноважень на завдання, до його доставлення. Записаний heartbeat використовує час runtime, а не час отримання відповіді клієнтом. Виберіть періодичність із великим запасом у межах тайм-ауту, обмежуйте кожен крок роботи чи вводу-виводу та залишайте запас для пауз, затримки запитів і можливих транспортних повторів. Дотримуйтеся [порад щодо періодичності](../features/heartbeats.md#heartbeat-cadence-and-receipts). Автоматичний розклад чи групування heartbeat прогресу не гарантується.

За скасування звільняйте локальні ресурси процесу, якщо виконання ще дозволяє це, і швидко повертайте керування. Сталий стан відхиляє пізній completion і не дозволяє перетворити скасований чи terminated run на успіх. Керовані workers продовжують polling після остаточної відмови та після restart.

### Відновлення після підтвердженого heartbeat {#resume-activity-checkpoint}

Якщо воркер і Server підтримують версію 1 відновлення за heartbeat, heartbeat із даними програми може зберегти контрольну точку логічного виконання активності. На початку повторної спроби використовуйте `ctx.last_heartbeat_checkpoint()`, щоб прочитати сталий знімок і початковий час підтвердження. Підтримувана спроба без збережених даних повертає `Ok(None)`. Контекст без підтримки повідомляє `ActivityHeartbeatResumeUnavailable`.

Якщо підтвердження heartbeat втрачено, відновіть роботу зі стану, який зберіг Server. Політика повторних спроб і строки залишаються чинними. Використовуйте сталі ключі ідемпотентності та звіряйте підтвердження від постачальника перед повтором зовнішньої операції. Зовнішня операція фіксується окремо. [Повторні спроби активностей та ідемпотентність](../constraints/execution-guarantees.md#activity-execution-is-at-least-once). [Приклад контрольної точки в SDK](https://github.com/durable-workflow/sdk-rust/blob/4.25.0/README.md#acknowledged-activity-checkpoints).

Якщо зовнішня операція вимагає виключного володіння, налаштуйте постачальника відхиляти застарілі токени огородження.

Образи Server, автентифікацію та production-топологію описано в
[настанові налаштування Server](/docs/polyglot/server).
