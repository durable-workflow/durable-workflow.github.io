---
sidebar_position: 6
title: Параметри activity у різних SDK
description: Зіставлення параметрів черги, повторних спроб і timeouts для activities у SDK для Go, PHP, Python, Rust і TypeScript, з одиницями виміру та полем Server, яке задає кожен параметр.
tags:
  - Go
  - PHP
  - Python
  - Rust
  - TypeScript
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
SDK для Go, PHP, Python, Rust і TypeScript по-різному називають деякі параметри activity й використовують різні
одиниці виміру, але кожен параметр задає те саме поле команди `schedule_activity`. Server
застосовує це поле однаково, незалежно від того, який SDK його надіслав.

## Той самий виклик activity в кожному SDK {#the-same-call}

Кожен виклик нижче запускає `payments.capture` у черзі `payments`. Він дозволяє п’ять спроб із
затримками 1, 2, 4 і 8 секунд перед повторними спробами, ніколи не повторює збій
`CardDeclined` і обмежує одну спробу 30 секундами, а всю activity — 10 хвилинами.

```go
receipt, err := workflow.CallActivityWithOptions(ctx, CapturePayment, CaptureInput{OrderID: orderID},
	workflow.ActivityOptions{
		TaskQueue:              "payments",
		StartToCloseTimeout:    30 * time.Second,
		ScheduleToCloseTimeout: 10 * time.Minute,
		RetryPolicy: &workflow.ActivityRetryPolicy{
			MaxAttempts:            5,
			Backoff:                []time.Duration{1 * time.Second, 2 * time.Second, 4 * time.Second, 8 * time.Second},
			NonRetryableErrorTypes: []string{"CardDeclined"},
		},
	})
```

У Go `CapturePayment` — це типізоване посилання
`dw.Activity[CaptureInput, string]("payments.capture")`.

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

```ts
import { defineActivity, defineWorkflow, withActivityOptions } from '@durable-workflow/sdk/workflow';

const capturePayment = defineActivity<[orderId: string], string>('payments.capture');

export const checkout = defineWorkflow('orders.checkout', async (ctx, orderId: string) => {
  const receipt = await ctx.activity(
    withActivityOptions(capturePayment, {
      taskQueue: 'payments',
      startToCloseTimeout: 30,
      scheduleToCloseTimeout: 600,
      retryPolicy: { maxAttempts: 5, backoffSeconds: [1, 2, 4, 8], nonRetryableErrorTypes: ['CardDeclined'] },
    }),
    orderId,
  );
  return receipt;
});
```

## Відповідність параметрів {#option-mapping}

У Go параметри — це поля `workflow.ActivityOptions`, а поля повторних спроб містить
`workflow.ActivityRetryPolicy`; їх передають у `workflow.CallActivityWithOptions` або
`workflow.PrepareActivityWithOptions`. У PHP параметри — це ключі масиву параметрів, який передається в `$context->activity()`. У
Python це іменовані аргументи `ctx.schedule_activity()`, а поля повторних спроб містить
`ActivityRetryPolicy`. У Rust це методи `ActivityOptions` і `ActivityRetryPolicy`, які
передаються в `ctx.activity_with_options` або `ctx.activity_typed_with_options`.
У TypeScript це поля `ActivityOptions`, а поля повторних спроб — у `retryPolicy`; їх задають
для посилання через `defineActivity(name, options)` або для одного виклику через
`withActivityOptions(reference, options)`.
Кожен параметр задає [поле `schedule_activity`](./worker-protocol.md#command-types) з
останнього стовпця.

| Параметр | Go | PHP | Python | Rust | TypeScript | Поле Server |
| --- | --- | --- | --- | --- | --- | --- |
| Черга завдань | `TaskQueue: "payments"` | `'queue' => 'payments'` | `queue="payments"` | `.task_queue("payments")` | `taskQueue: 'payments'` | `queue` |
| Спроби, включно з першою | `RetryPolicy: &workflow.ActivityRetryPolicy{MaxAttempts: 5}` | `'retry_policy' => ['max_attempts' => 5]` | `ActivityRetryPolicy(max_attempts=5)` | `ActivityRetryPolicy::new(5)` | `retryPolicy: { maxAttempts: 5 }` | `retry_policy.max_attempts` |
| Затримки перед повторними спробами | `Backoff: []time.Duration{..}` у `RetryPolicy`, цілі секунди | `'backoff_seconds' => [1, 2, 4]` у `retry_policy`, цілі секунди | `backoff_seconds=[1, 2, 4]`, цілі секунди, або `ActivityRetryPolicy.exponential(..)` | `.backoff_intervals([..])` зі значеннями `Duration` або `.exponential_backoff(initial, coefficient, maximum)` | `backoffSeconds: [1, 2, 4]` у `retryPolicy`, цілі секунди | `retry_policy.backoff_seconds` |
| Типи збоїв, які не повторюються | `NonRetryableErrorTypes: []string{..}` у `RetryPolicy` | `'non_retryable_error_types' => [..]` у `retry_policy` | `non_retryable_error_types=[..]` | `.non_retryable_error_types([..])` або `.non_retryable_error_type(..)` | `nonRetryableErrorTypes: [..]` у `retryPolicy` | `retry_policy.non_retryable_error_types` |
| Одна спроба від початку до завершення | `StartToCloseTimeout: 30 * time.Second` | `'start_to_close_timeout' => 30` | `start_to_close_timeout=30` | `.start_to_close_timeout(Duration)` | `startToCloseTimeout: 30` | `start_to_close_timeout` |
| Очікування в черзі до початку спроби | `ScheduleToStartTimeout: time.Minute` | `'schedule_to_start_timeout' => 60` | `schedule_to_start_timeout=60` | `.schedule_to_start_timeout(Duration)` | `scheduleToStartTimeout: 60` | `schedule_to_start_timeout` |
| Уся activity з усіма спробами | `ScheduleToCloseTimeout: 10 * time.Minute` | `'schedule_to_close_timeout' => 600` | `schedule_to_close_timeout=600` | `.schedule_to_close_timeout(Duration)` | `scheduleToCloseTimeout: 600` | `schedule_to_close_timeout` |
| Найдовша пауза між heartbeats | `HeartbeatTimeout: 15 * time.Second` | `'heartbeat_timeout' => 15` | `heartbeat_timeout=15` | `.heartbeat_timeout(Duration)` | `heartbeatTimeout: 15` | `heartbeat_timeout` |

Параметр черги називається `TaskQueue` у Go, `queue` у PHP і Python, `task_queue` у Rust та
`taskQueue` у TypeScript. Усі п’ять задають те саме поле `queue`. Порожній `TaskQueue` у Go використовує чергу workflow.

## Типова кількість спроб {#default-attempts}

**Без політики повторних спроб activity має одну спробу.** Якщо ви не задали політику, жоден із п’яти SDK
її не надсилає, і тоді Server дозволяє одну спробу.

Розпочату спробу витрачено, коли activity завершується невдачею, перевищує тайм-аут або втрачає свій worker.
Activity виконується знову, лише якщо спроби ще залишилися. Якщо їх немає, вона завершується невдачею, а
разом із нею й запуск, якщо workflow цю невдачу не обробляє.

Задавайте політику повторних спроб кожній activity, яку безпечно повторювати. Для тієї, яку повторювати
небезпечно, залиште ліміт 1 й обробляйте невдачу у workflow.

Політика, у якій не вказано кількість спроб, теж дозволяє одну. Виняток — Python, де
`ActivityRetryPolicy()` дозволяє три.

[Локальні activity](../features/local-activities.md#worker-loss-and-replay) мають таке саме типове значення, але
через втрату worker вони можуть виконатися знову, хоч би що казала політика.

## Типовий строк виконання віддалених активностей {#default-remote-activity-deadline}

Починаючи з Native Server 3.35.0, для нових віддалених активностей діє одногодинний строк від початку до завершення спроби, якщо не задано тайм-аут start-to-close, schedule-to-close або heartbeat. Тайм-аут schedule-to-start обмежує очікування в черзі й не скасовує цей типовий строк. Правило також діє для окремих віддалених активностей.

Під час створення або оновлення простору імен задайте додатне ціле число в `default_activity_start_to_close_timeout_seconds`. Значення `null` відновлює типові 3600 секунд. Сервер зберігає чинний строк під час планування та застосовує його до кожної спроби, включно з повторними. Раніше заплановані активності зберігають свою записану політику.

## Одиниці виміру {#units}

Server зберігає кожен timeout і кожну затримку перед повторною спробою в цілих секундах.

- У **Go** timeouts і елементи `Backoff` — це значення `time.Duration`, які мають бути цілими
  секундами; SDK відхиляє дробове значення, а не округлює його. Нульовий timeout залишає цей
  строк на розсуд Server. Нульове `MaxAttempts` у `RetryPolicy` означає одну спробу.
- У **PHP** timeouts приймають секунди як ціле чи дробове число, рядок на кшталт
  `'10 minutes'` або `DateInterval` чи `CarbonInterval`. Форми тривалості, відмінні від секунд,
  потребують PHP SDK 3.9.0 або новішого. Кожне значення округлюється вгору до цілих секунд, а
  timeout activity має становити щонайменше одну секунду. `backoff_seconds` містить цілі
  секунди.
- У **Python** timeouts — цілі секунди, щонайменше одна секунда. `backoff_seconds` містить
  цілі секунди. `ActivityRetryPolicy.exponential(..)` і поля `initial_interval_seconds` та
  `maximum_interval_seconds` приймають частки секунди, а кожна згенерована затримка
  округлюється вгору до цілих секунд.
- У **Rust** timeouts і затримки — це значення `std::time::Duration`. Кожне округлюється вгору
  до цілих секунд, тож `Duration::from_millis(100)` стає однією секундою. Timeout має бути
  більшим за нуль.
- У **TypeScript** timeouts і елементи `backoffSeconds` — цілі секунди. Timeout має бути
  додатним цілим числом, а затримка — невід’ємним цілим числом; будь-яке інше значення SDK
  відхиляє з `TypeError`, а не округлює.

`max_attempts` рахує всі спроби, включно з першою. Якщо повторних спроб більше, ніж затримок,
остання затримка повторюється: п’ять спроб із `backoff_seconds` `[1, 2]` чекають 1, 2, 2 і 2
секунди. Server зберігає політику, коли планує activity, і повторні спроби дотримуються цієї
збереженої політики, навіть якщо код workflow згодом зміниться.

## Класифікуйте помилку в різних SDK {#portable-activity-failures}

Закритий обліковий період є бізнес-помилкою. Повідомляйте той самий тип і текст помилки в кожному обробнику активностей у сервісному режимі. У цих прикладах воркер припиняє повторні спроби.

**Go**

```go
return "", &dw.ApplicationError{
	Type:         "ledger.period_closed",
	Message:      "The ledger period is closed.",
	NonRetryable: true,
}
```

**PHP**

```php
use DurableWorkflow\Exception\ActivityFailure;

throw ActivityFailure::nonRetryable('ledger.period_closed', 'The ledger period is closed.');
```

**Python**

```python
from durable_workflow import ActivityFailure

raise ActivityFailure("ledger.period_closed", "The ledger period is closed.", non_retryable=True)
```

**Rust**

```rust
use durable_workflow::ActivityError;

return Err(ActivityError::new("ledger.period_closed", "The ledger period is closed.")
    .non_retryable(true)
    .into());
```

**TypeScript**

```ts
import { ApplicationFailure } from '@durable-workflow/sdk';

throw ApplicationFailure.nonRetryable('The ledger period is closed.', 'ledger.period_closed');
```

Активність може повідомити той самий тип і залишити прапорець повторних спроб невстановленим. Щоб зупинити повторні спроби на рівні воркфлоу, додайте `ledger.period_closed` до `non_retryable_error_types`. Для віддалених і локальних активностей порівнюється повний тип з урахуванням регістру. Поля `exception_type` і `non_retryable` доступні в завершальній події історії `ActivityFailed`.

Перевірки з установленими SDK підтвердили повідомлений тип і одну спробу. [PHP і Rust](https://github.com/durable-workflow/.github/issues/530#issuecomment-7358919036) · [Python](https://github.com/durable-workflow/.github/issues/530#issuecomment-7357036617)

## Пов’язані сторінки {#related-pages}

- [Activity в Go SDK](./go.md#activities)
- [Тривалості в PHP SDK](./php.md#durations)
- [Python SDK](./python.md)
- [Затримки повторних спроб activity в Rust SDK](./rust.md#activity-retry-backoff)
- [Activities у TypeScript SDK](./typescript.md#activities)
- [Типи команд протоколу worker](./worker-protocol.md#command-types)
- [Реєстрація обробників інтеграції Laravel](./php.md#laravel-bridge-handlers), щоб PHP worker
  обслуговував activities, які викликають інші мови
