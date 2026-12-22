---
sidebar_position: 22
title: Модель виконання activity
description: Як Durable Workflow Server планує, передає в оренду, повторює й записує activity та як локальні activity, сесії worker і sticky execution змінюють місце виконання роботи в Go, PHP, Python, Rust і TypeScript SDK.
tags:
  - activities
  - workers
  - execution
keywords:
  - модель виконання activity
  - оренда activity
  - локальні activity
  - сесії worker
  - sticky execution
  - диспетчеризація task-ів
---

import Tabs from '@theme/Tabs';
import TabItem from '@theme/TabItem';

# Модель виконання activity {#activity-execution-model}

Activity — це одиниця роботи, яка може мати побічні ефекти: HTTP-виклик,
запис у базу даних, завантаження файлу. Код workflow запитує її, Server
зберігає її як durable task, а worker виконує її в межах оренди. Ця сторінка
простежує шлях звичайної activity через Server, а потім описує три способи
змінити місце виконання роботи activity: локальні activity, сесії worker і
sticky execution.

## Звичайна activity {#ordinary-activities}

Звичайна activity проходить такі кроки:

1. Код workflow викликає activity. Worker повертає команду
   `schedule_activity` з типом activity, її аргументами, необов'язковою task
   queue, тайм-аутами, політикою повторних спроб і політикою скасування.
2. Коли Server приймає завершення workflow task, він записує
   `ActivityScheduled` і створює activity task у названій черзі або в черзі
   workflow.
3. Worker, який опитує цю чергу й сумісний зі збіркою запуску, бере task.
   Server передає спробу в оренду на тайм-аут activity task, типово 300
   секунд, записує `ActivityStarted` і надсилає worker аргументи, політику
   повторних спроб, дедлайни та ідентичність activity.
4. Worker виконує код activity. [Heartbeat-и](./heartbeats.md) поновлюють
   оренду й повідомляють про поступ.
5. Worker завершує спробу успіхом або невдачею. Server записує
   `ActivityCompleted` або `ActivityFailed` і дає запуску workflow task, тож
   код workflow відновлює виконання з результатом або помилкою.

Якщо [політика повторних спроб](../polyglot/activity-options.md#default-attempts)
ще має спроби, то невдача, що підлягає повторній спробі, прострочена оренда чи
тайм-аут (крім schedule-to-close) натомість записують `ActivityRetryScheduled`, і нова спроба вичікує
свою затримку в task queue. Без політики спроба лише одна. `ActivityTimedOut` записує тайм-аут, що завершує
activity, а `ActivityCancelled` — скасування. Завершення успіхом або
невдачею від спроби, чия оренда минула або яку замінила новіша спроба,
відхиляється, тож записується лише один результат.

Будь-який сумісний worker у черзі може виконати будь-яку спробу, тож
повторна спроба може потрапити до іншого процесу, хоста чи збірки вже після
того, як попередня спроба зробила свою роботу. Тому робіть activity
ідемпотентною з ключем за її логічним ідентифікатором виконання activity, який залишається тим самим
між повторними спробами, або за бізнес-ключем. Див.
[Гарантії виконання](../constraints/execution-guarantees.md#activity-execution-is-at-least-once),
[Параметри activity](../polyglot/activity-options.md) і
[Зіставлення й диспетчеризація завдань](../polyglot/task-matching-dispatch.md).

## Де виконується робота activity {#placement}

Server пропонує три зміни звичайної моделі. Кожна з них є контрактом між
Server і worker: worker, який її не підтримує, залишає роботу worker, що її
підтримує, і коректність ніколи не залежить від того, чи продовжує працювати
певний процес.

| Примітив | Що змінюється | Go | PHP | Python | Rust | TypeScript |
| --- | --- | --- | --- | --- | --- | --- |
| [Локальні activity](./local-activities.md) | Activity виконується всередині workflow task, на worker, який його утримує, без activity task. | 1.10.0 і новіші, з явним увімкненням на worker | Так | Так | 3.1.0 і новіші, з явним увімкненням на worker | Так, поза областями скасування й комбінаторами |
| [Сесії worker](./worker-sessions.md) | Послідовність звичайних activity виконується на одному worker, який утримує оренду сесії. | 1.14.0 і новіші, з явним увімкненням на worker | Так | Так | 3.2.0 і новіші, з явним увімкненням на worker | 0.4.0 і новіші, з явним увімкненням на worker |
| [Sticky execution](./sticky-execution.md) | Worker зберігає стан replay запуску в пам'яті між workflow task-ами. | 1.13.0 і новіші, з явним увімкненням на worker | Так | Обмежений кеш, що вмикається явно | Обмежений кеш, що вмикається явно | 0.4.0 і новіші, типово увімкнено |

Див. матрицю підтримки [Переносимої спорідненості worker](../polyglot/portable-worker-affinity.md)
щодо можливостей, які узгоджує кожен SDK.

## Звичайні та локальні activity {#ordinary-and-local}

Кожен приклад викликає activity `orders.price` як звичайну activity, а потім
викликає `orders.validate` як локальну activity. Локальну activity має бути
зареєстровано на тому самому worker, що й workflow.

<Tabs groupId="sdk-language">
<TabItem value="go" label="Go" default>

```go
package orders

import (
	dw "go.durable-workflow.com/sdk"
	"go.durable-workflow.com/sdk/workflow"
)

type Order struct {
	ID string
}

var (
	Price    = dw.Activity[Order, float64]("orders.price")
	Validate = dw.Activity[Order, bool]("orders.validate")
)

func priceOrder(ctx workflow.Context, order Order) (float64, error) {
	price, err := workflow.CallActivity(ctx, Price, order)
	if err != nil {
		return 0, err
	}
	if _, err := workflow.CallLocalActivity(ctx, Validate, order); err != nil {
		return 0, err
	}
	return price, nil
}
```

Worker вмикає це явно через `worker.Config{LocalActivities: true}`. Див.
[Локальні activity в Go](../polyglot/go.md#local-activities).

</TabItem>
<TabItem value="php" label="PHP">

```php
<?php

use DurableWorkflow\Attribute\Workflow;
use DurableWorkflow\Worker\WorkflowContext;

final class PriceOrderWorkflow
{
    #[Workflow('orders.price-order')]
    public function run(WorkflowContext $context, string $orderId): float
    {
        $price = $context->activity('orders.price', [$orderId]);
        $context->localActivity('orders.validate', [$orderId]);

        return $price;
    }
}
```

`localActivity()` приймає параметри повторних спроб і тайм-аутів третім
аргументом, але не task queue.

</TabItem>
<TabItem value="python" label="Python">

```python
from durable_workflow import workflow


@workflow.defn(name="orders.price-order")
class PriceOrder:
    def run(self, ctx, order_id):
        price = yield ctx.schedule_activity("orders.price", [order_id])
        yield ctx.local_activity("orders.validate", [order_id])
        return price
```

`local_activity()` приймає `retry_policy`, `start_to_close_timeout`,
`schedule_to_close_timeout`, `heartbeat_timeout` і `cancellation_policy`.

</TabItem>
<TabItem value="rust" label="Rust">

```rust
use durable_workflow::{json, Worker};

pub fn register(worker: &mut Worker) {
    worker.register_workflow("orders.price-order", |ctx, input| async move {
        let order_id = input.get(0).cloned().unwrap_or_default();
        let price = ctx.activity("orders.price", json!([order_id.clone()])).await?;
        ctx.local_activity("orders.validate", json!([order_id])).await?;
        Ok(price)
    });
}
```

Worker вмикає це явно через `.local_activities(true)`.
`local_activity_with_options()` приймає `LocalActivityOptions`.

</TabItem>
<TabItem value="typescript" label="TypeScript">

```ts title="price-order.ts"
import { defineActivity, defineWorkflow } from '@durable-workflow/sdk/workflow';

const price = defineActivity<[orderId: string], number>('orders.price');
const validate = defineActivity<[orderId: string], boolean>('orders.validate');

export const priceOrder = defineWorkflow('orders.price-order', async (ctx, orderId: string) => {
  const amount = await ctx.activity(price, orderId);
  await ctx.localActivity(validate, orderId);
  return amount;
});
```

Локальна activity потребує можливості Server `local_activities` і
виконується лише в кореневій області, поза комбінаторами. Див.
[Локальні activity в TypeScript](../polyglot/typescript.md#local-activities).

</TabItem>
</Tabs>

## Локальні activity {#local-activities}

Локальна activity виконується на worker, який утримує workflow task, поки
він його утримує. Worker надсилає результат і кожну спробу разом із
завершенням task як команду `record_local_activity`, а Server записує ті
самі події activity, що й для звичайної activity, з позначкою
`execution_mode: local`. Пізніший workflow task виконує replay записаного
результату, не виконуючи activity знову.

Немає ні activity task, ні task queue, ні окремої оренди: worker поновлює
оренду workflow task, поки activity виконується, а повторні спроби чекають,
поки він утримує task. Якщо worker втрачає task до його завершення,
наступний worker виконує activity знову з початку. Використовуйте локальні
activity лише для короткої ідемпотентної роботи, як-от перевірка чи читання
з кешу, якій не потрібні власна черга чи парк worker-ів.

## Сесії worker {#worker-sessions}

Сесія worker закріплює послідовність звичайних activity за одним worker для
роботи, яка має повторно використовувати щось локальне для цього процесу,
наприклад GPU, змонтований том чи завантажену модель. Worker бере в оренду
іменовану сесію, поновлює її heartbeat-ами й закриває її. Server пропонує
activity сесії лише worker, який утримує оренду сесії, і лише реєстрації, що
підтримує `worker_sessions`.

Кожна activity в сесії залишається звичайною activity з власними task,
орендою, тайм-аутами, повторними спробами й подіями. Сесія лише обмежує, який
worker її виконує. Див. [Сесії worker](./worker-sessions.md).

## Sticky execution {#sticky-execution}

Sticky execution тримає стан replay запуску «теплим» у пам'яті worker між
workflow task-ами. Завершення workflow task може на деякий час закріпити
запуск за цим worker. Маршрутизація не змінюється: будь-який придатний
worker може взяти наступний task запуску, а claim повідомляє worker, чи має
він знайти запуск у своєму кеші, чи виконати його replay з історії.
Коректність завжди спирається на replay з історії після промаху кешу,
перезапуску, drain чи розгортання, тож код workflow не повинен зберігати стан
поза історією. Див. [Sticky execution](./sticky-execution.md).

## Вибір примітиву {#choosing-a-primitive}

- Розміщуйте детерміновані розгалуження й обчислення в коді workflow.
- Використовуйте [side effect](./side-effects.md), щоб записати
  недетерміноване значення, наприклад випадковий ідентифікатор, якому не
  потрібні повторні спроби, тайм-аут чи heartbeat.
- Використовуйте локальну activity для короткої роботи з повторними
  спробами, яка має з'являтися в історії як activity, але не потребує
  маршрутизації через чергу.
- Використовуйте звичайну [activity](../defining-workflows/activities.md) для
  віддалених викликів, повільного вводу-виводу, роботи з великим
  навантаженням на CPU, виділених парків worker-ів або роботи, яка має
  пережити втрату worker workflow.
- Використовуйте сесію worker, коли кілька звичайних activity мають
  виконуватися на тому самому worker.
