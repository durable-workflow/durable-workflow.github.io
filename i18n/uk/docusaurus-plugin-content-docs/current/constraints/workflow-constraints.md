---
sidebar_position: 2
title: Правила для коду workflow
description: Що коду workflow можна, а чого не можна, чому так і що використовувати замість годинника, випадкових значень, потоків і звичайного журналювання в Go, PHP, Python, Rust і TypeScript.
tags:
  - determinism
  - replay
  - logging
keywords:
  - детермінований workflow
  - обмеження workflow
  - безпечний для replay годинник
  - журналювання workflow
---

import Tabs from '@theme/Tabs';
import TabItem from '@theme/TabItem';

# Правила для коду workflow {#workflow-constraints}

Workflow переживає аварійне завершення, бо worker може його відбудувати. Worker
знову виконує вашу функцію workflow із самого початку й передає їй записаний
результат кожного завершеного кроку. Для цього функція має щоразу виконувати ті
самі кроки в тому самому порядку. Вона має бути **детермінованою**.

Для activity діє інше правило. Вони не виконуються знову, коли workflow
відбудовується, але після невдачі activity може виконатися вдруге. Тому вони
мають бути [безпечними для повторення](./execution-guarantees.md).

| | Код workflow | Код activity |
| --- | --- | --- |
| Мережа, файли, бази даних | Ні | Так |
| Годинник, випадкові значення, нові ідентифікатори | Лише через SDK | Так |
| Очікування | Лише за допомогою timer-ів SDK | Так, у межах тайм-аутів activity |
| Потоки, горутини, завдання без await | Ні, використовуйте паралельні виклики SDK | Так |
| Змінний глобальний стан, змінні середовища | Ні | Так |
| Журналювання | Через логер SDK | Так |

## Що використовувати натомість {#replacements}

<Tabs groupId="sdk-language">
<TabItem value="go" label="Go" default>

| Замість | Використовуйте |
| --- | --- |
| `time.Now()` | `ctx.Now()` |
| `time.Sleep`, `time.After` | `workflow.Sleep` |
| `math/rand`, новий UUID | `workflow.RandomInt64`, `workflow.RandomUUID`, `workflow.SideEffect` |
| Горутини, канали, `select` | `workflow.Parallel`, `workflow.All`, `workflow.Select` |
| Обхід map для планування роботи | Відсортовані ключі |

[Аналізатор `workflowcheck`](../polyglot/go.md#workflowcheck) знаходить у
функціях workflow звернення до годинника, випадкові значення, обхід map,
горутини, канали та типові операції введення-виведення.

</TabItem>
<TabItem value="php" label="PHP">

| Замість | Використовуйте |
| --- | --- |
| `time()`, `new DateTimeImmutable()` | `$context->replayNow()` |
| `sleep()`, `usleep()` | `$context->sleep()` |
| `random_int()`, `uniqid()` | `$context->sideEffect()` |
| Прямі виклики HTTP, бази даних або кешу | `$context->activity()` |
| Одночасні durable виклики | `$context->all()`, `$context->select()` |

`replayNow()` викидає `ReplayClockUnavailable`, коли SDK не може підтвердити
час; див. [Безпечний для replay час
workflow](https://php.durable-workflow.com/build/workflows-activities/#read-replay-safe-workflow-time).

</TabItem>
<TabItem value="python" label="Python">

| Замість | Використовуйте |
| --- | --- |
| `datetime.now()`, `time.time()` | `ctx.replay_now()`; `ctx.now()` — це незмінний час початку запуску |
| `time.sleep()`, `asyncio.sleep()` | `yield ctx.start_timer()` |
| `random.random()`, `uuid.uuid4()` | `ctx.random()`, `ctx.uuid4()`, `ctx.uuid7()` |
| Прямі виклики HTTP, файлів або бази даних | `yield ctx.schedule_activity()` |
| Потоки або завдання | `ctx.parallel()`, `ctx.select()` або yield зі списком команд |

Див. [Правила детермінізму](../polyglot/python.md#replay-safe-code).

</TabItem>
<TabItem value="rust" label="Rust">

| Замість | Використовуйте |
| --- | --- |
| `SystemTime::now()` | `ctx.replay_now()` |
| `tokio::time::sleep` | `ctx.sleep()`, `ctx.start_timer()` |
| `thread_rng`, новий UUID | `ctx.uuid_v4()`, `ctx.side_effect()` |
| `tokio::select!`, `tokio::spawn` | `ctx.select()`, `ctx.parallel()` |
| Обхід `HashMap` для планування роботи | `BTreeMap` або відсортовані ключі |

Див. [Правила детермінізму Rust](../polyglot/rust.md#rust-determinism-rules).

</TabItem>
<TabItem value="typescript" label="TypeScript">

| Замість | Використовуйте |
| --- | --- |
| `Date.now()`, `new Date()` | Немає: TypeScript SDK не має безпечного для replay годинника. Передайте час як вхідні дані або запишіть його за допомогою `ctx.sideEffect()`. |
| `setTimeout` | `ctx.sleep()`, `ctx.condition()` |
| `Math.random()`, `crypto.randomUUID()` | `ctx.sideEffect()` |
| `Promise.all()`, `Promise.race()` для durable викликів | `ctx.all()`, `ctx.race()`, `ctx.any()`, `ctx.allSettled()` |

Task, який чекає на два або більше durable викликів через `Promise.all()` чи
`Promise.race()`, worker відхиляє з `ungrouped_concurrent_await`. Код workflow
працює без пісочниці; див. [Визначення workflows і
activities](../polyglot/typescript.md#define).

</TabItem>
</Tabs>

Те, що workflow має знати, передайте як вхідні дані або прочитайте в activity.
Коли змінюєте кроки workflow, який має відкриті запуски, див. [Зміна workflow,
поки запуски відкриті](../features/versioning.md).

Якщо worker не може узгодити код з історією, він не вгадує. Запуск зупиняється й
залишається відкритим, доки ви не [розгорнете код, який
підходить](../features/versioning.md#blocked-run). [Тести replay](../testing.md)
знаходять такий код ще до розгортання.

## Журналювання {#workflow-logging}

Звичайний виклик журналу записує свій рядок щоразу, коли workflow
відбудовується. Логер SDK записує його лише першого разу:

| SDK | Логер, що враховує replay |
| --- | --- |
| Go | `ctx.Logger()` повертає `*slog.Logger` worker з ідентичністю запуску й task і відкидає записи під час replay. Див. [Метрики та журналювання](https://go.durable-workflow.com/sdk/metrics/#Recorder). |
| PHP | `$context->logger()` пише через логер PSR-3 worker, з ідентичністю запуску, після того як Server прийняв workflow task. Див. [Логування workflow з урахуванням replay](https://php.durable-workflow.com/build/workflows-activities/#log-from-workflow-code). |
| Python | `ctx.logger` мовчить під час replay і не додає ідентичності запуску. Див. [Журналювання з урахуванням replay](https://python.durable-workflow.com/guides/observing/#log-from-a-workflow). |
| Rust | `ctx.logger()` пише в підписника `tracing` застосунку з ідентичністю запуску. Див. [Журналювання workflow з урахуванням replay](https://rust.durable-workflow.com/durable_workflow/guide/observing/index.html#log-from-a-workflow). |
| TypeScript | `ctx.logger` пише в `logger` worker з ідентичністю запуску й відкидає записи під час replay. Див. [Ідентичність workflow і журналювання](../polyglot/typescript.md#identity-and-logging). |

Коли worker аварійно завершується, рядок усе ж може бракувати або з'явитися
двічі. Якщо щось має статися саме тоді, коли workflow доходить до цього місця,
винесіть це в activity.
