---
sidebar_position: 10
description: Як Durable Workflow Server, task queue та worker-и виконують workflow, записують його історію й виконують replay від старту до завершення.
---

import Tabs from '@theme/Tabs';
import TabItem from '@theme/TabItem';
import ThemedImage from '@site/src/components/ThemedImage';

# Як це працює {#how-it-works}

Durable Workflow Server зберігає історію кожного workflow й передає роботу
worker-ам через task queue. Worker-и — це ваші процеси, написані за допомогою
Go, PHP, Python, Rust або TypeScript SDK. Вони опитують Server через HTTP,
виконують код workflow та activity й повідомляють результати. Server ніколи
не виконує ваш код; ваші worker-и ніколи не пишуть у базу даних Server.

## Server {#the-server}

Server володіє durable станом кожного workflow:

- **Історія.** Кожен запуск має впорядкований список типізованих подій, до
  якого можна лише додавати, наприклад `WorkflowStarted`, `ActivityScheduled`,
  `ActivityCompleted`, `TimerFired`, `SignalReceived` і `WorkflowCompleted`.
  Server зберігає її у своїй базі даних SQLite, PostgreSQL або MySQL.
- **Task-и.** Workflow task просить worker вирішити, що запуск робитиме далі.
  Activity task просить worker виконати одну спробу activity. Кожен task
  належить до task queue, і Server передає його в оренду одному worker за раз.
- **Timer-и та дедлайни.** Server сам запускає durable timer-и й контролює
  тайм-аути activity, запуску та виконання, тож вони діють навіть тоді, коли
  жоден worker не працює.
- **Перевірка.** Server перевіряє кожен запуск, signal, update і завершення
  workflow task перед записом і відхиляє роботу, яка порушила б
  [структурне обмеження](./constraints/structural-limits.md).

## Worker-и та task queue {#workers-and-task-queues}

Worker реєструє типи workflow та activity, які він може виконувати, і
виконує long-poll однієї task queue. Коли task готовий, Server передає його в
оренду одному з worker-ів, що опитують чергу:

- Для **workflow task** worker отримує історію запуску, виконує на ній
  функцію workflow і завершує task списком команд, наприклад
  `schedule_activity`, `start_timer` або `complete_workflow`. Server записує
  команди як події історії в одній транзакції та створює потрібні їм task-и.
- Для **activity task** worker виконує activity й завершує task її
  результатом або невдачею. Server записує результат і створює workflow task,
  щоб workflow міг продовжити роботу.

Worker надсилає heartbeat-и для довгих task-ів. Якщо закінчується оренда
workflow task, Server пропонує його іншому worker. Якщо закінчується оренда
activity, цю спробу витрачено, і Server планує ще одну, лише якщо це дозволяє
[політика повторних спроб](./polyglot/activity-options.md#default-attempts). Контракт
протоколу описано в [Протоколі worker](./polyglot/worker-protocol.md).

## Replay {#replay}

Workflow — це не довготривалий процес. Між task-ами жоден worker не тримає
його в пам'яті. Кожен workflow task виконує replay запуску з його історії:
SDK виконує функцію workflow від початку, і кожен durable виклик, на який
історія вже має відповідь, одразу повертає записаний результат. Коли функція
доходить до виклику, на який історія ще не відповіла, SDK надсилає його до
Server як нову команду, і workflow task завершується.

Саме replay дає workflow змогу пережити перезапуски worker, розгортання та
збої машин, не втрачаючи свого місця. Саме через нього код workflow має бути
[детермінованим](./constraints/workflow-constraints.md): replay має робити ті
самі виклики в тому самому порядку. Worker може зберігати стан запуску в
пам'яті між task-ами як оптимізацію, яку називають
[sticky execution](./features/sticky-execution.md), але холодний replay
завжди дає той самий результат.

## Приклад {#example}

Цей workflow резервує товар, а потім списує кошти з клієнта.

<Tabs groupId="sdk-language">
<TabItem value="go" label="Go" default>

```go
package orders

import (
	dw "go.durable-workflow.com/sdk"
	"go.durable-workflow.com/sdk/workflow"
)

type Order struct {
	ID     string
	Amount int64
}

var (
	ProcessOrder = dw.Workflow[Order, string]("orders.process")
	Reserve      = dw.Activity[Order, string]("orders.reserve")
	Charge       = dw.Activity[Order, string]("orders.charge")
)

func processOrder(ctx workflow.Context, order Order) (string, error) {
	if _, err := workflow.CallActivity(ctx, Reserve, order); err != nil {
		return "", err
	}
	return workflow.CallActivity(ctx, Charge, order)
}
```

</TabItem>
<TabItem value="php" label="PHP">

```php
<?php

use DurableWorkflow\Attribute\Workflow;
use DurableWorkflow\Worker\WorkflowContext;

final class OrderWorkflow
{
    #[Workflow('orders.process')]
    public function run(WorkflowContext $context, string $orderId, int $amount): string
    {
        $context->activity('orders.reserve', [$orderId]);

        return $context->activity('orders.charge', [$orderId, $amount]);
    }
}
```

</TabItem>
<TabItem value="python" label="Python">

```python
from durable_workflow import workflow


@workflow.defn(name="orders.process")
class OrderWorkflow:
    def run(self, ctx, order_id, amount):
        yield ctx.schedule_activity("orders.reserve", [order_id])
        return (yield ctx.schedule_activity("orders.charge", [order_id, amount]))
```

</TabItem>
<TabItem value="rust" label="Rust">

```rust
use durable_workflow::{json, Worker};

pub fn register(worker: &mut Worker) {
    worker.register_workflow("orders.process", |ctx, input| async move {
        let order_id = input.get(0).cloned().unwrap_or_default();
        ctx.activity("orders.reserve", json!([order_id])).await?;
        ctx.activity("orders.charge", input).await
    });
}
```

</TabItem>
<TabItem value="typescript" label="TypeScript">

```ts title="process-order.ts"
import { defineActivity, defineWorkflow } from '@durable-workflow/sdk/workflow';

const reserve = defineActivity<[orderId: string], string>('orders.reserve');
const charge = defineActivity<[orderId: string, amount: number], string>('orders.charge');

export const processOrder = defineWorkflow('orders.process', async (ctx, orderId: string, amount: number) => {
  await ctx.activity(reserve, orderId);
  return ctx.activity(charge, orderId, amount);
});
```

</TabItem>
</Tabs>

## Послідовність {#sequence}

<ThemedImage
  lightSrc="https://mermaid.ink/img/pako:eNqtk8FugzAMhl_FyrndA3CYhNh5Fw5ckKoscUvUkDDHaVdVffclpVRlTJM2jQuR_f32bwfOQnmNogAR8D2iU_hi5I5k3zpIzyCJjTKDdAwVyACVNeh4maxzskY6IC2TTU42nvZb649wTIfvqDJTpWJzMHyaUdX6-bkuIHCiwZNGCk8DeYUhjEC9TkRVXEW5x8boFVB06T0CzVhh8NbeIWAZ9g_6prhG4Gi4g84E9nSaqZXvB4uMyYnqUEeLGznZvbkiDHkHo6x8aHoHvzQti5-kU8fRUyKi5T8OtI2JnE316lNhny4MEkg4WJnceeAOweEHg44k3yyCktb-dg-qk7RbruF6KXNmdS_3b4MtbE6nzVSwdWIFokfqpdH54z9nZSvS7D22KdAKjVuZty1ad8mwjOzrk1MpyRSTbREHLXn6XW7hyydtwRxk?type=png"
  darkSrc="https://mermaid.ink/img/pako:eNqtk8FugzAMhl_FyrndA3CYhNh5Fw5ckKoscUvUkDAnaVdVffc5pVRlTJM2jQuR_f32bwfOQnmNogAR8D2hU_hi5I5k3zrgZ5AUjTKDdBEqkAEqa9DFZbLOyRrpgLRMNjnZeNpvrT_CkQ_fUWWmShXNwcTTjKrWz891ASEyDZ40UngayCsMYQTqNRNVcRXlHhujV0DJ8XsEmrHC4K29QxBl2D_om-IagaOJHXQmRE-nmVr5frAYkZ2oDnWyuJGT3ZsrwpB3MMrKh6Z38EvTsvhJOnUcPTGRbPzjQNvE5GyqV8-FPV8YMEg4WMnuPMQOweFHBJ1IvlkEJa397R5UJ2m3XMP1UubM6l7u3wZb2JxOm6lg68QKRI_US6Pzx3_Oylbw7D22HGiFlrRvResumZQp-vrkFGciJfYs0qBlnP6VW_jyCQ5BGyE?type=png"
  lightLink="https://mermaid.live/edit#pako:eNqtk8FugzAMhl_FyrndA3CYhNh5Fw5ckKoscUvUkDDHaVdVffclpVRlTJM2jQuR_f32bwfOQnmNogAR8D2iU_hi5I5k3zpIzyCJjTKDdAwVyACVNeh4maxzskY6IC2TTU42nvZb649wTIfvqDJTpWJzMHyaUdX6-bkuIHCiwZNGCk8DeYUhjEC9TkRVXEW5x8boFVB06T0CzVhh8NbeIWAZ9g_6prhG4Gi4g84E9nSaqZXvB4uMyYnqUEeLGznZvbkiDHkHo6x8aHoHvzQti5-kU8fRUyKi5T8OtI2JnE316lNhny4MEkg4WJnceeAOweEHg44k3yyCktb-dg-qk7RbruF6KXNmdS_3b4MtbE6nzVSwdWIFokfqpdH54z9nZSvS7D22KdAKjVuZty1ad8mwjOzrk1MpyRSTbREHLXn6XW7hyydtwRxk"
  darkLink="https://mermaid.live/edit#pako:eNqtk8FugzAMhl_FyrndA3CYhNh5Fw5ckKoscUvUkDAnaVdVffc5pVRlTJM2jQuR_f32bwfOQnmNogAR8D2hU_hi5I5k3zrgZ5AUjTKDdBEqkAEqa9DFZbLOyRrpgLRMNjnZeNpvrT_CkQ_fUWWmShXNwcTTjKrWz891ASEyDZ40UngayCsMYQTqNRNVcRXlHhujV0DJ8XsEmrHC4K29QxBl2D_om-IagaOJHXQmRE-nmVr5frAYkZ2oDnWyuJGT3ZsrwpB3MMrKh6Z38EvTsvhJOnUcPTGRbPzjQNvE5GyqV8-FPV8YMEg4WMnuPMQOweFHBJ1IvlkEJa397R5UJ2m3XMP1UubM6l7u3wZb2JxOm6lg68QKRI_US6Pzx3_Oylbw7D22HGiFlrRvResumZQp-vrkFGciJfYs0qBlnP6VW_jyCQ5BGyE"
  alt="Діаграма послідовності: клієнт запускає orders.process; worker workflow отримує workflow task і планує orders.reserve; worker activity виконує її; worker workflow виконує replay історії та планує orders.charge; після її завершення worker workflow знову виконує replay і завершує workflow."
/>

1. Клієнт запускає `orders.process`. Server записує `WorkflowStarted`,
   створює перший workflow task і повертає ідентифікатор workflow та
   ідентифікатор запуску.
2. Worker workflow опитує task queue й отримує task з історією запуску.
   Функція workflow доходить до `orders.reserve`, на яку історія ще не
   відповіла, тож worker завершує task командою `schedule_activity`. Server
   записує `ActivityScheduled` і створює activity task.
3. Worker activity опитує чергу, виконує `orders.reserve` і завершує task.
   Server записує `ActivityCompleted` і створює workflow task.
4. Worker workflow отримує task з повною історією та виконує replay функції
   від початку. `orders.reserve` повертає свій записаний результат без
   повторного виконання, і функція доходить до `orders.charge`. Worker
   планує її, і worker activity виконує її, як і раніше.
5. Останній workflow task виконує replay обох записаних результатів, функція
   повертає значення, і worker завершує task командою `complete_workflow`.
   Server записує `WorkflowCompleted`, і запуск закривається.

Той самий процес worker може опитувати як workflow task-и, так і activity
task-и; на діаграмі вони показані окремо, бо Server може передати кожен task
іншому worker.

## Гарантії виконання {#execution-guarantees}

- **Для коду workflow виконується replay.** Повторна доставка workflow task
  відбудовує стан з історії й знову виконує детермінований код workflow.
  Replay не повторює зовнішніх ефектів.
- **Activity можуть виконуватися більше одного разу.** Скільки спроб має
  activity, визначає політика повторних спроб:
  [одну, якщо ви не задали більше](./polyglot/activity-options.md#default-attempts).
- **Ідентичність activity є durable.** `activity_execution_id` позначає одну
  логічну activity в усіх повторних спробах, а `activity_attempt_id` — одну
  спробу. Використовуйте `activity_execution_id` як типовий ключ
  ідемпотентності для віддалених систем.

Повний контракт описано в [Гарантіях виконання та ідемпотентності](./constraints/execution-guarantees.md),
[Моделі виконання activity](./features/activity-execution-model.md) і
[Збоях і відновленні](./failures-and-recovery.md).
