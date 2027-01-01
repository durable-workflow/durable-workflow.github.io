---
sidebar_position: 4
title: Timer-и
description: Призупиняйте workflow на durable timer, який Durable Workflow Server записує й запускає, у Go, PHP, Python, Rust і TypeScript SDK, та читайте безпечний для replay час workflow.
tags:
  - timers
  - deterministic-time
  - waits
keywords:
  - durable timer-и
  - детермінований час
  - sleep у workflow
---

import Tabs from '@theme/Tabs';
import TabItem from '@theme/TabItem';

# Timer-и {#timers}

Durable timer призупиняє workflow на певний проміжок часу. Дедлайн зберігає
Server, тож очікування переживає перезапуски worker, перезапуски Server і
розгортання, а жоден worker не утримує task, поки воно триває. Використовуйте
timer для затримок, нагадувань, інтервалів опитування та дедлайнів.

## Що записує Server {#what-the-server-records}

Коли код workflow запускає timer, worker повертає команду `start_timer` з
полем `delay_seconds`. Потім Server:

- вимагає, щоб `delay_seconds` було невід'ємним цілим числом, а інакше
  відхиляє все завершення workflow task;
- записує подію `TimerScheduled` з ідентифікатором timer, його порядковим
  номером у запуску, затримкою та дедлайном `fire_at`, який він обчислює за
  власним годинником під час запису команди;
- щойно `fire_at` минає, записує `TimerFired` і дає запуску новий workflow
  task, тож workflow продовжує роботу після timer;
- записує `TimerCancelled` для timer, який ще очікує, коли запуск скасовано,
  припинено, він перевищив тайм-аут або продовжується як новий
  (continue-as-new).

Нульова затримка настає одразу. Timer, строк якого настав, стає придатним до
спрацювання; наскільки швидко виконається наступний workflow task, вирішують
доступність worker-ів і черга роботи. Тому timer гарантує, що workflow не
відновиться раніше, але не те, що він відновиться в точно визначену мить.

Timer-и враховуються в межах ліміту очікуваних timer-ів запуску, типово 2 000;
див. [Структурні обмеження](../constraints/structural-limits.md#pending-activities-children-and-timers).
Під час replay worker зіставляє кожен timer із записаними для нього подіями.
Timer, який запуск уже почав, зберігає свою затримку, коли ви змінюєте її в коді.
Код, який видаляє timer, ламає replay запусків, що вже записали цей timer, тому
ховайте таку зміну за [маркером версії](./versioning.md).

## Запуск timer {#start-a-timer}

Кожен приклад чекає 24 години, а потім викликає activity `reminders.send`.

<Tabs groupId="sdk-language">
<TabItem value="go" label="Go" default>

```go
package reminders

import (
	"time"

	dw "go.durable-workflow.com/sdk"
	"go.durable-workflow.com/sdk/workflow"
)

type Reminder struct {
	UserID string
}

var SendReminder = dw.Activity[Reminder, string]("reminders.send")

func remindLater(ctx workflow.Context, input Reminder) (string, error) {
	if err := workflow.Sleep(ctx, 24*time.Hour); err != nil {
		return "", err
	}
	return workflow.CallActivity(ctx, SendReminder, input)
}
```

`workflow.Sleep` округлює тривалість вгору до цілих секунд. Одразу
повертайте його помилку: SDK використовує її, щоб призупинити workflow на
timer.

</TabItem>
<TabItem value="php" label="PHP">

```php
<?php

use DurableWorkflow\Attribute\Workflow;
use DurableWorkflow\Worker\WorkflowContext;

final class RemindLaterWorkflow
{
    #[Workflow('reminders.remind-later')]
    public function run(WorkflowContext $context, string $userId): string
    {
        $context->sleep('24 hours');

        return $context->activity('reminders.send', [$userId]);
    }
}
```

`sleep()` приймає секунди як `int` або `float`, рядок на кшталт
`'30 minutes'` або `DateInterval`. Див. [Тривалості в PHP SDK](https://php.durable-workflow.com/build/workflows-activities/#durations).

</TabItem>
<TabItem value="python" label="Python">

```python
from durable_workflow import workflow


@workflow.defn(name="reminders.remind-later")
class RemindLater:
    def run(self, ctx, user_id):
        yield ctx.sleep(24 * 60 * 60)
        return (yield ctx.schedule_activity("reminders.send", [user_id]))
```

`ctx.sleep(seconds)` приймає будь-яке число, також дробове.
`ctx.start_timer(seconds)` — той самий виклик.

</TabItem>
<TabItem value="rust" label="Rust">

```rust
use durable_workflow::{json, Worker};
use std::time::Duration;

pub fn register(worker: &mut Worker) {
    worker.register_workflow("reminders.remind-later", |ctx, input| async move {
        let user_id = input.get(0).cloned().unwrap_or_default();
        ctx.sleep(Duration::from_secs(24 * 60 * 60)).await?;
        ctx.activity("reminders.send", json!([user_id])).await
    });
}
```

`ctx.start_timer(duration)` — це той самий виклик під іншою назвою.

</TabItem>
<TabItem value="typescript" label="TypeScript">

```ts title="remind-later.ts"
import { defineActivity, defineWorkflow } from '@durable-workflow/sdk/workflow';

const sendReminder = defineActivity<[userId: string], string>('reminders.send');

export const remindLater = defineWorkflow('reminders.remind-later', async (ctx, userId: string) => {
  await ctx.sleep(24 * 60 * 60);
  return await ctx.activity(sendReminder, userId);
});
```

`ctx.sleep(seconds)` приймає будь-яке число, також дробове.

</TabItem>
</Tabs>

## Роздільність затримок {#delay-resolution}

Server зберігає затримки в цілих секундах. Кожен SDK перетворює свій тип
тривалості перед надсиланням команди:

| SDK | Допустима затримка | Перетворення |
| --- | --- | --- |
| Go | `time.Duration` | Округлюється вгору до наступної цілої секунди. Значення менше 0 вважається 0. |
| PHP | `int`, `float`, рядок тривалості, `DateInterval` | Округлюється вгору до наступної цілої секунди, тож `0.1` стає `1`. |
| Python | `int`, `float` | Округлюється вгору до наступної цілої секунди. Значення менше 0 вважається 0. |
| Rust | `std::time::Duration` | Округлюється вгору до наступної цілої секунди. |
| TypeScript | `number` | Округлюється вгору до наступної цілої секунди. Значення менше 0 вважається 0. |

Еквівалентні тривалості записують однакову історію, тож у PHP `'30 minutes'`
і `1800` проходять replay як той самий timer. Тести, які не повинні чекати
реальний час, можуть використовувати тестові інструменти SDK; див.
[Тестування](../testing.md).

Щоб чекати на signal або умову з дедлайном, поєднайте timer з очікуванням; див.
[Очікування умови](./condition-waits.md). Щоб влаштувати перегони timer з
activity або дочірнім workflow, див. [Конкурентне виконання](./concurrency.md).

## Читання часу workflow {#reading-deterministic-time}

Код workflow не повинен читати системний годинник, бо replay через кілька
годин побачив би інший час і міг би піти іншою гілкою. Використовуйте
безпечний для replay годинник SDK, який повертає ті самі значення під час
кожного replay:

| SDK | Безпечний для replay годинник |
| --- | --- |
| Go | `ctx.Now()` повертає час workflow, відтворений під час replay. |
| PHP | `$context->replayNow()` повертає час старту запуску, а потім записаний час завершення останнього очікування. |
| Python | `ctx.replay_now()` просувається так само, як у PHP; `ctx.now()` залишається на часі старту запуску. |
| Rust | `ctx.replay_now()` просувається так само, як у PHP. |
| TypeScript | `ctx.now()` просувається так само, як у PHP. |

Повторні читання між двома durable кроками повертають те саме значення, тож
цикл, який порівнює час workflow з дедлайном, завершується. Там, де годинники
Python і Rust не можуть довести час, наприклад одразу після side effect,
вони видають помилку замість того, щоб вгадувати; див.
[Безпечний для replay час workflow](https://rust.durable-workflow.com/durable_workflow/guide/versioning/index.html#the-time-in-a-workflow).
Годинники PHP і TypeScript у таких випадках зберігають своє останнє значення; див.
[`ctx.now()`](https://typescript.durable-workflow.com/api/sdk/workflow/WorkflowContext/#now).

Не використовуйте час workflow для впорядкування подій: кілька подій можуть
мати однаковий час. Упорядковуйте їх за зсувом у
[потоці workflow](../polyglot/workflow-streams.md) або за лічильником,
локальним для workflow.
