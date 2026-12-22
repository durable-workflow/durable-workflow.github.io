---
sidebar_position: 2
description: Правила детермінованості для коду workflow у Go, PHP, Python, Rust і TypeScript SDK, безпечні для replay допоміжні засоби, що замінюють годинники, випадковість та IO, і журналювання з урахуванням replay.
---

import Tabs from '@theme/Tabs';
import TabItem from '@theme/TabItem';

# Обмеження workflow {#workflow-constraints}

Кожен workflow task передає worker історію запуску, і SDK знову виконує
функцію workflow від початку, зіставляючи кожен durable виклик, який вона
робить, із записаними подіями. Функція workflow має робити ті самі durable
виклики в тому самому порядку щоразу, коли бачить ту саму історію. Якщо цього
не відбувається, SDK не може зіставити історію, workflow task завершується
невдачею, а Server записує невдачу й повторює task замість того, щоб
записувати нові команди.

Тож код workflow не повинен залежати ні від чого, що може змінитися між
виконаннями тієї самої історії:

- **Годинник.** Використовуйте безпечний для replay годинник SDK, якщо він є,
  передавайте час як аргумент або записуйте його за допомогою
  [side effect](../features/side-effects.md). Чекайте за допомогою durable
  timer-ів, ніколи не присипляйте потік.
- **Випадковість і нові ідентифікатори.** Використовуйте безпечні для replay
  допоміжні засоби SDK або side effect.
- **IO та живий стан.** Мережеві виклики, файли, бази даних, кеші, змінні
  середовища, поточний користувач і змінний глобальний стан належать до
  activity. Передавайте значення, потрібні workflow, як аргументи або читайте
  їх в activity.
- **Конкурентність.** Виконуйте durable виклики конкурентно лише через
  допоміжні засоби SDK для паралельного виконання та вибору. Потоки,
  goroutine та звичайні перегони promise завершуються в порядку, що залежить
  від таймінгу.
- **Невпорядкована ітерація.** Сортуйте ключі мапи, перш ніж планувати на її
  основі роботу.
- **Зміни коду.** Зміна durable викликів, які робить запущений workflow,
  потребує [маркера версії](../features/versioning.md).

<Tabs groupId="sdk-language">
<TabItem value="go" label="Go" default>

| Замість | Використовуйте |
| --- | --- |
| `time.Now()` | `ctx.Now()` |
| `time.Sleep`, `time.After` | `workflow.Sleep` |
| `math/rand`, новий UUID | `workflow.RandomInt64`, `workflow.RandomUUID`, `workflow.SideEffect` |
| Goroutine, канали, `select` | `workflow.Parallel`, `workflow.All`, `workflow.Select` |
| Перебір мапи для планування роботи | Відсортовані ключі |

[Аналізатор `workflowcheck`](../polyglot/go.md#workflowcheck) знаходить у
функціях workflow читання годинника, випадкові значення, ітерацію мап,
goroutine, канали та поширені операції IO.

</TabItem>
<TabItem value="php" label="PHP">

| Замість | Використовуйте |
| --- | --- |
| `time()`, `new DateTimeImmutable()` | `$context->replayNow()` |
| `sleep()`, `usleep()` | `$context->sleep()` |
| `random_int()`, `uniqid()` | `$context->sideEffect()` |
| Прямі виклики HTTP, бази даних чи кешу | `$context->activity()` |
| Конкурентні durable виклики | `$context->all()`, `$context->select()` |

`replayNow()` викидає `ReplayClockUnavailable` там, де SDK не може довести
час; див. [Безпечний для replay час workflow](../polyglot/php.md#replay-safe-workflow-time).

</TabItem>
<TabItem value="python" label="Python">

| Замість | Використовуйте |
| --- | --- |
| `datetime.now()`, `time.time()` | `ctx.replay_now()`; `ctx.now()` — фіксований час старту запуску |
| `time.sleep()`, `asyncio.sleep()` | `yield ctx.start_timer()` |
| `random.random()`, `uuid.uuid4()` | `ctx.random()`, `ctx.uuid4()`, `ctx.uuid7()` |
| Прямі виклики HTTP, файлів чи бази даних | `yield ctx.schedule_activity()` |
| Потоки або task-и | `ctx.parallel()`, `ctx.select()` або yield списку команд |

Див. [Правила детермінованості](../polyglot/python.md#determinism-rules).

</TabItem>
<TabItem value="rust" label="Rust">

| Замість | Використовуйте |
| --- | --- |
| `SystemTime::now()` | `ctx.replay_now()` |
| `tokio::time::sleep` | `ctx.sleep()`, `ctx.start_timer()` |
| `thread_rng`, новий UUID | `ctx.uuid_v4()`, `ctx.side_effect()` |
| `tokio::select!`, `tokio::spawn` | `ctx.select()`, `ctx.parallel()` |
| Ітерація `HashMap` для планування роботи | `BTreeMap` або відсортовані ключі |

Див. [Правила детермінованості для Rust](../polyglot/rust.md#rust-determinism-rules).

</TabItem>
<TabItem value="typescript" label="TypeScript">

| Замість | Використовуйте |
| --- | --- |
| `Date.now()`, `new Date()` | Не надається: TypeScript SDK не має безпечного для replay годинника. Передавайте час у вхідних даних або записуйте його за допомогою `ctx.sideEffect()`. |
| `setTimeout` | `ctx.sleep()`, `ctx.condition()` |
| `Math.random()`, `crypto.randomUUID()` | `ctx.sideEffect()` |
| `Promise.all()`, `Promise.race()` над durable викликами | `ctx.all()`, `ctx.race()`, `ctx.any()`, `ctx.allSettled()` |

Worker відхиляє з `ungrouped_concurrent_await` task, який чекає на два чи
більше durable викликів через `Promise.all()` або `Promise.race()`. Код
workflow виконується без пісочниці; див.
[Визначення workflow та activity](../polyglot/typescript.md#define).

</TabItem>
</Tabs>

[Тести replay](../testing.md) на записаних історіях виявляють те, що
пропускають ці правила та інструменти.

## Журналювання з коду workflow {#workflow-logging}

SDK виконує replay workflow з його історії на кожному workflow task, тож
звичайний виклик журналювання в коді workflow записує повідомлення знову на
кожному task. Workflow із 50 кроками запише свій перший рядок 50 разів.
Натомість використовуйте журнал SDK з урахуванням replay. Він пише лише тоді,
коли код виконується вперше.

| SDK | Журнал з урахуванням replay |
| --- | --- |
| Go | `ctx.Logger()` повертає `*slog.Logger` worker з ідентичністю запуску та task і відкидає записи під час replay. Див. [Метрики та журналювання](../polyglot/go.md#metrics). |
| PHP | `$context->logger()` пише через PSR-3 журнал worker з ідентичністю запуску після того, як Server прийме workflow task. Див. [Журналювання workflow з урахуванням replay](../polyglot/php.md#workflow-logging). |
| Python | `ctx.logger` мовчить під час replay і не додає ідентичності запуску. Див. [Журналювання з урахуванням replay](../polyglot/python.md#replay-aware-logging). |
| Rust | `ctx.logger()` пише в підписника `tracing` застосунку з ідентичністю запуску. Див. [Журналювання workflow з урахуванням replay](../polyglot/rust.md#workflow-logging). |
| TypeScript | `ctx.logger` пише в `logger` worker з ідентичністю запуску й відкидає записи під час replay. Див. [Ідентичність workflow і журналювання](../polyglot/typescript.md#identity-and-logging). |

Журналювання — це спостереження за процесом, а не durable ефект. Тримайте
рішення workflow незалежними від стану replay і доставки журналів. Журнал з
урахуванням replay — це не outbox з доставкою рівно один раз: worker, який
завершився аварійно між прийняттям task сервером Server і записом, втрачає ці
рядки, а журнал Rust може повторити повідомлення зі спроби, яку так і не
було зафіксовано. Розміщуйте durable бізнес-ефекти за activity.
