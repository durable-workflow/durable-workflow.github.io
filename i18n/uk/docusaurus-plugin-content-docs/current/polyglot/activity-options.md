---
sidebar_position: 6
title: Параметри activity у різних SDK
description: Зіставлення параметрів черги, повторних спроб і timeouts для activities у SDK для PHP, Rust і Python, з одиницями виміру та полем Server, яке задає кожен параметр.
tags:
  - PHP
  - Rust
  - Python
  - activities
keywords:
  - параметри activity
  - політика повторних спроб
  - backoff_seconds
  - backoff_intervals
  - start_to_close_timeout
---

# Параметри activity у різних SDK {#activity-options-across-sdks}

Workflow, написаний однією мовою, може викликати activity, яку виконує worker іншою мовою.
SDK для PHP, Rust і Python по-різному називають деякі параметри activity й використовують різні
одиниці виміру, але кожен параметр задає те саме поле команди `schedule_activity`. Server
застосовує це поле однаково, незалежно від того, який SDK його надіслав.

## Той самий виклик activity в кожному SDK {#the-same-call}

Кожен виклик нижче запускає `payments.capture` у черзі `payments`. Він дозволяє п’ять спроб із
затримками 1, 2, 4 і 8 секунд перед повторними спробами, ніколи не повторює збій
`CardDeclined` і обмежує одну спробу 30 секундами, а всю activity — 10 хвилинами.

```php
$receipt = $context->activity('payments.capture', [$orderId], [
    'queue' => 'payments',
    'start_to_close_timeout' => 30,
    'schedule_to_close_timeout' => '10 minutes',
    'retry_policy' => [
        'max_attempts' => 5,
        'backoff_seconds' => [1, 2, 4, 8],
        'non_retryable_error_types' => ['CardDeclined'],
    ],
]);
```

```rust
use std::time::Duration;

use durable_workflow::{ActivityOptions, ActivityRetryPolicy};

let receipt: String = ctx
    .activity_typed_with_options(
        "payments.capture",
        ActivityOptions::new()
            .task_queue("payments")
            .start_to_close_timeout(Duration::from_secs(30))
            .schedule_to_close_timeout(Duration::from_secs(10 * 60))
            .retry_policy(
                ActivityRetryPolicy::new(5)
                    .backoff_intervals([1, 2, 4, 8].map(Duration::from_secs))
                    .non_retryable_error_type("CardDeclined"),
            ),
        order_id,
    )
    .await?;
```

```python
from durable_workflow import ActivityRetryPolicy

receipt = yield ctx.schedule_activity(
    "payments.capture",
    [order_id],
    queue="payments",
    start_to_close_timeout=30,
    schedule_to_close_timeout=600,
    retry_policy=ActivityRetryPolicy(
        max_attempts=5,
        backoff_seconds=[1, 2, 4, 8],
        non_retryable_error_types=["CardDeclined"],
    ),
)
```

## Відповідність параметрів {#option-mapping}

У PHP параметри — це ключі масиву параметрів, який передається в `$context->activity()`. У
Rust це методи `ActivityOptions` і `ActivityRetryPolicy`, які передаються в
`ctx.activity_with_options` або `ctx.activity_typed_with_options`. У Python це іменовані
аргументи `ctx.schedule_activity()`, а поля повторних спроб містить `ActivityRetryPolicy`.
Кожен параметр задає [поле `schedule_activity`](./worker-protocol.md#command-types) з
останнього стовпця.

| Параметр | PHP | Rust | Python | Поле Server |
| --- | --- | --- | --- | --- |
| Черга завдань | `'queue' => 'payments'` | `.task_queue("payments")` | `queue="payments"` | `queue` |
| Спроби, включно з першою | `'retry_policy' => ['max_attempts' => 5]` | `ActivityRetryPolicy::new(5)` | `ActivityRetryPolicy(max_attempts=5)` | `retry_policy.max_attempts` |
| Затримки перед повторними спробами | `'backoff_seconds' => [1, 2, 4]` у `retry_policy`, цілі секунди | `.backoff_intervals([..])` зі значеннями `Duration` або `.exponential_backoff(initial, coefficient, maximum)` | `backoff_seconds=[1, 2, 4]`, цілі секунди, або `ActivityRetryPolicy.exponential(..)` | `retry_policy.backoff_seconds` |
| Типи збоїв, які не повторюються | `'non_retryable_error_types' => [..]` у `retry_policy` | `.non_retryable_error_types([..])` або `.non_retryable_error_type(..)` | `non_retryable_error_types=[..]` | `retry_policy.non_retryable_error_types` |
| Одна спроба від початку до завершення | `'start_to_close_timeout' => 30` | `.start_to_close_timeout(Duration)` | `start_to_close_timeout=30` | `start_to_close_timeout` |
| Очікування в черзі до початку спроби | `'schedule_to_start_timeout' => 60` | `.schedule_to_start_timeout(Duration)` | `schedule_to_start_timeout=60` | `schedule_to_start_timeout` |
| Уся activity з усіма спробами | `'schedule_to_close_timeout' => 600` | `.schedule_to_close_timeout(Duration)` | `schedule_to_close_timeout=600` | `schedule_to_close_timeout` |
| Найдовша пауза між heartbeats | `'heartbeat_timeout' => 15` | `.heartbeat_timeout(Duration)` | `heartbeat_timeout=15` | `heartbeat_timeout` |

Параметр черги називається `queue` у PHP і Python та `task_queue` у Rust. Усі три задають те
саме поле `queue`.

## Типовий строк виконання віддалених активностей {#default-remote-activity-deadline}

Починаючи з Native Server 3.35.0, для нових віддалених активностей діє одногодинний строк від початку до завершення спроби, якщо не задано тайм-аут start-to-close, schedule-to-close або heartbeat. Тайм-аут schedule-to-start обмежує очікування в черзі й не скасовує цей типовий строк. Правило також діє для окремих віддалених активностей.

Під час створення або оновлення простору імен задайте додатне ціле число в `default_activity_start_to_close_timeout_seconds`. Значення `null` відновлює типові 3600 секунд. Сервер зберігає чинний строк під час планування та застосовує його до кожної спроби, включно з повторними. Раніше заплановані активності зберігають свою записану політику.

## Одиниці виміру {#units}

Server зберігає кожен timeout і кожну затримку перед повторною спробою в цілих секундах.

- У **PHP** timeouts приймають секунди як ціле чи дробове число, рядок на кшталт
  `'10 minutes'` або `DateInterval` чи `CarbonInterval`. Форми тривалості, відмінні від секунд,
  потребують PHP SDK 3.9.0 або новішого. Кожне значення округлюється вгору до цілих секунд, а
  timeout activity має становити щонайменше одну секунду. `backoff_seconds` містить цілі
  секунди.
- У **Rust** timeouts і затримки — це значення `std::time::Duration`. Кожне округлюється вгору
  до цілих секунд, тож `Duration::from_millis(100)` стає однією секундою. Timeout має бути
  більшим за нуль.
- У **Python** timeouts — цілі секунди, щонайменше одна секунда. `backoff_seconds` містить
  цілі секунди. `ActivityRetryPolicy.exponential(..)` і поля `initial_interval_seconds` та
  `maximum_interval_seconds` приймають частки секунди, а кожна згенерована затримка
  округлюється вгору до цілих секунд.

`max_attempts` рахує всі спроби, включно з першою. Якщо повторних спроб більше, ніж затримок,
остання затримка повторюється: п’ять спроб із `backoff_seconds` `[1, 2]` чекають 1, 2, 2 і 2
секунди. Server зберігає політику, коли планує activity, і повторні спроби дотримуються цієї
збереженої політики, навіть якщо код workflow згодом зміниться.

## Класифікуйте помилку в різних SDK {#portable-activity-failures}

Закритий обліковий період є бізнес-помилкою. Повідомляйте той самий тип і текст помилки в кожному обробнику активностей у сервісному режимі. У цих прикладах воркер припиняє повторні спроби.

**PHP**

```php
use DurableWorkflow\Exception\ActivityFailure;

throw ActivityFailure::nonRetryable('ledger.period_closed', 'The ledger period is closed.');
```

**Rust**

```rust
use durable_workflow::ActivityError;

return Err(ActivityError::new("ledger.period_closed", "The ledger period is closed.")
    .non_retryable(true)
    .into());
```

**Python**

```python
from durable_workflow import ActivityFailure

raise ActivityFailure("ledger.period_closed", "The ledger period is closed.", non_retryable=True)
```

Активність може повідомити той самий тип і залишити прапорець повторних спроб невстановленим. Щоб зупинити повторні спроби на рівні воркфлоу, додайте `ledger.period_closed` до `non_retryable_error_types`. Для віддалених і локальних активностей порівнюється повний тип з урахуванням регістру. Поля `exception_type` і `non_retryable` доступні в завершальній події історії `ActivityFailed`.

Перевірки з установленими SDK підтвердили повідомлений тип і одну спробу. [PHP і Rust](https://github.com/durable-workflow/.github/issues/530#issuecomment-7358919036) · [Python](https://github.com/durable-workflow/.github/issues/530#issuecomment-7357036617)

## Пов’язані сторінки {#related-pages}

- [Тривалості в PHP SDK](./php.md#durations)
- [Затримки повторних спроб activity в Rust SDK](./rust.md#activity-retry-backoff)
- [Python SDK](./python.md)
- [Типи команд протоколу worker](./worker-protocol.md#command-types)
- [Реєстрація обробників інтеграції Laravel](./php.md#laravel-bridge-handlers), щоб PHP worker
  обслуговував activities, які викликають інші мови
