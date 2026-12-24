---
sidebar_position: 2.2
title: Черги чи workflow
description: Коли вистачає черги завдань на кшталт Sidekiq, Celery, BullMQ чи SQS, за якими ознаками видно, що процес її переріс, і що змінюється після переходу на durable workflow.
tags:
  - concepts
  - queues
  - workflows
keywords:
  - черга фонових завдань чи рушій workflow
  - альтернатива Sidekiq Celery BullMQ SQS
  - багатокрокові фонові завдання
  - частковий збій у черзі завдань
  - оркестрація чи хореографія workflow
---

import Tabs from '@theme/Tabs';
import TabItem from '@theme/TabItem';

# Черги чи workflow {#queues-vs-workflows}

Черга завдань виконує роботу пізніше, на іншій машині, і пробує ще раз, якщо
щось пішло не так. Durable workflow пам'ятає, до якого місця дійшов процес із
кількох кроків, і продовжує звідти після збою, розгортання чи довгого очікування.

**Залиште чергу**, якщо кожне завдання самодостатнє. **Беріть workflow**, якщо
вам важливий увесь процес і ви вже пишете код, щоб пам'ятати, на якому етапі кожен
із них.

Багато команд користуються і тим, і тим. Чергу, яка справляється, замінювати не
треба.

## Коли черга — правильний вибір {#when-a-queue-is-enough}

Залишайтеся з чергою, якщо більшість із цього правда:

- **Одне завдання — один ефект.** Надіслати лист, змінити розмір зображення,
  оновити кеш, доставити webhook.
- **Повний повтор нічого не псує.** Якщо виконати все завдання ще раз, результат
  буде той самий.
- **Результату ніхто не чекає.** Жоден наступний крок не залежить від того, що
  повернуло завдання.
- **Пропускна здатність важливіша за історію.** Workflow записує кожен крок у базу
  даних, тому крок коштує дорожче, ніж повідомлення в черзі.

До того ж черги вміють більше, ніж окремі завдання. [Batches у Sidekiq](https://github.com/sidekiq/sidekiq/wiki/Batches)
(функція Sidekiq Pro) запускають callback, коли завершується набір завдань,
[canvas у Celery](https://docs.celeryq.dev/en/stable/userguide/canvas.html)
будує ланцюжки, групи й chord-и, а
[flows у BullMQ](https://docs.bullmq.io/guide/flows/) змушують батьківське завдання
чекати на дочірні. Якщо ваш процес — це незмінний ланцюжок або розгалуження з одним
callback, цього може цілком вистачити.

## Ознаки, що ви її переросли {#tipping-points}

| Що ви помічаєте | Чого бракує | Куди далі |
| --- | --- | --- |
| Повторна спроба знову виконує кроки, які вже вдалися | Запису про кожен завершений крок | [Часткові збої](#partial-failures) |
| Є колонка `status` і cron-завдання, яке її перебирає | Процесу, який прокидається сам | [Колонки статусу й cron](#status-and-cron) |
| Завдання цілими днями сплять, опитують щось або знову ставлять себе в чергу | Очікування, яке не займає worker | [Довгі очікування та схвалення](#long-waits) |
| Функція не вкладається у відведений час | Роботи, не прив'язаної до одного виклику | [Ліміти часу в serverless](#serverless-timeouts) |
| Ніхто не може сказати, чому зависло замовлення | Одного місця, де видно весь процес | [Хореографія та оркестрація](#choreography-vs-orchestration) |

### Часткові збої {#partial-failures}

Завдання списує гроші з картки, резервує товар і замовляє кур'єра. Сервіс складу
лежить, тож завдання завершується помилкою, і черга запускає його з початку. Гроші
списуються ще раз.

Розробники черг цього не приховують. [Sidekiq](https://github.com/sidekiq/sidekiq/wiki/Best-Practices)
виконує завдання щонайменше один раз і просить робити його ідемпотентним.
[BullMQ](https://docs.bullmq.io/patterns/idempotent-jobs) радить робити завдання
якомога атомарнішими й простішими.
[Стандартні черги Amazon SQS](https://docs.aws.amazon.com/AWSSimpleQueueService/latest/SQSDeveloperGuide/standard-queues-at-least-once-delivery.html)
можуть доставити повідомлення більше одного разу.

Тож ви розбиваєте завдання на частини або зберігаєте номер кроку й пропускаєте вже
зроблене. У документації BullMQ другий підхід описано як
[process step jobs](https://docs.bullmq.io/patterns/process-step-jobs): завдання
тримає поточний крок у власних даних і за ним вирішує, що робити. Для двох-трьох
кроків це чудово працює. Далі ви вже підтримуєте власний маленький рушій workflow.

Workflow сам зберігає кожен завершений крок. Повторюється лише той крок, що не
вдався, і не більше разів, ніж ви дозволили.

### Колонки статусу й cron {#status-and-cron}

У таблиці `orders` з'являється колонка `status`. Потім `status_changed_at`, `attempts`
і `locked_by`. Одне cron-завдання шукає рядки, які надто довго лишаються `pending`.
Друге підбирає ті, що пропустило перше.

Тепер процес живе десь між цими запитами, і кожне нове правило додає ще один. У
workflow очікування й дедлайн — це рядки коду поруч із кроком, якого вони стосуються.
Див. [Замість колонки статусу й cron-завдання](./workflow-patterns.md#status-column-and-cron).

### Довгі очікування та схвалення {#long-waits}

«Нагадати через три дні, якщо не відповіли» — складна задача для черги, бо
повідомлення має десь зберігатися весь цей час:

- [Документація Celery](https://docs.celeryq.dev/en/stable/userguide/calling.html#eta-and-countdown)
  не рекомендує `eta` і `countdown` для далекого майбутнього, бо worker-и одразу
  забирають такі завдання й тримають їх у пам'яті.
- [Таймери повідомлень SQS](https://docs.aws.amazon.com/AWSSimpleQueueService/latest/SQSDeveloperGuide/sqs-message-timers.html)
  відкладають повідомлення на хвилини, а не на дні. Для довших термінів AWS радить
  EventBridge Scheduler.
- [Sidekiq](https://github.com/sidekiq/sidekiq/wiki/Scheduled-Jobs) і
  [BullMQ](https://docs.bullmq.io/guide/jobs/delayed) можуть запланувати завдання на
  потім, але умову «якщо не відповіли» все одно пишете ви.

Workflow чекає на [durable timer](./features/timers.md), на
[signal](./features/signals.md) або на те, що
[станеться раніше](./features/condition-waits.md#wait-with-a-time-limit). Очікування тримає Server, а не worker.
Див. [Схвалення з дедлайном](./workflow-patterns.md#approval-with-deadline).

### Ліміти часу в serverless {#serverless-timeouts}

Serverless-функція має максимальний час виконання. В
[AWS Lambda](https://docs.aws.amazon.com/lambda/latest/dg/configuration-timeout.html)
тайм-аут задаєте ви, але не більший за встановлену межу. Довшу роботу доводиться
різати на частини, які потім мають якось знайти одна одну.

Із workflow функція запускає процес і одразу завершується. Див.
[Робота, яку функція не встигає завершити](./workflow-patterns.md#serverless-timeout).
Якщо ви хочете лишатися повністю в межах AWS, подивіться також на Lambda durable
functions і Step Functions: про обидва варіанти йдеться в
[порівнянні рушіїв](./comparing-workflow-engines.md#cloud-state-machines).

### Хореографія та оркестрація {#choreography-vs-orchestration}

У **хореографії** кожен сервіс реагує на події та публікує власні. Білінг отримує
`order.placed` і надсилає `payment.captured`; склад отримує цю подію й надсилає
`stock.reserved`. Сервіси лишаються незалежними, і це добре, коли вони справді
незалежні: аналітика, пошуковий індекс і сповіщення можуть реагувати на замовлення,
а замовленню до них байдуже.

Складніше стає, коли кроки залежать один від одного. Процес існує лише як сума
підписок, тому щоб відповісти на запитання «що відбувається після оплати?» або «чому
це замовлення зупинилося?», треба читати код кількох сервісів.

В **оркестрації** один workflow викликає кожен крок і вирішує, що робити далі.
Порядок кроків описано в одній функції, а кожен запуск має одну історію. Ціна цього:
workflow знає про кожен крок, який викликає.

Підходи можна поєднувати: оркеструйте кроки, які мають бути узгоджені, а для всіх
інших публікуйте події.

## Різниця на прикладі {#example}

У цьому замовленні три кроки: списати гроші, зарезервувати товар і відправити.
Першого разу склад «недоступний», тож `orders.reserve` один раз завершується
помилкою. Якби все це було одним завданням у черзі, повторна спроба знову списала б
гроші з клієнта. Тут повторюється лише резервування.

Запустіть локальний Server і встановіть SDK, як показано у
[швидкому старті](./quickstart.md#start-the-local-server), а потім виконайте одну з
цих програм. Кожен приклад містить workflow, його activity, worker і клієнт
в одній програмі, а для PHP — у двох.

<Tabs groupId="sdk-language">
<TabItem value="go" label="Go" default>

```go
package main

import (
	"context"
	"crypto/rand"
	"errors"
	"fmt"
	"log"
	"sync/atomic"
	"time"

	dw "go.durable-workflow.com/sdk"
	"go.durable-workflow.com/sdk/client"
	"go.durable-workflow.com/sdk/worker"
	"go.durable-workflow.com/sdk/workflow"
)

type Order struct {
	ID string `json:"id"`
}

var (
	FulfillOrder = dw.Workflow[Order, string]("orders.fulfill")
	Charge       = dw.Activity[Order, string]("orders.charge")
	Reserve      = dw.Activity[Order, string]("orders.reserve")
	Ship         = dw.Activity[Order, string]("orders.ship")

	charges, reservations, shipments atomic.Int32
)

func fulfillOrder(ctx workflow.Context, order Order) (string, error) {
	retry := workflow.ActivityOptions{RetryPolicy: &workflow.ActivityRetryPolicy{
		MaxAttempts: 5, Backoff: []time.Duration{time.Second},
	}}
	if _, err := workflow.CallActivityWithOptions(ctx, Charge, order, retry); err != nil {
		return "", err
	}
	if _, err := workflow.CallActivityWithOptions(ctx, Reserve, order, retry); err != nil {
		return "", err
	}
	return workflow.CallActivityWithOptions(ctx, Ship, order, retry)
}

func charge(_ context.Context, order Order) (string, error) {
	charges.Add(1)
	return "payment-" + order.ID, nil
}

func reserve(_ context.Context, order Order) (string, error) {
	if reservations.Add(1) == 1 {
		return "", errors.New("the warehouse is offline")
	}
	return "stock-" + order.ID, nil
}

func ship(_ context.Context, order Order) (string, error) {
	shipments.Add(1)
	return "parcel-" + order.ID, nil
}

func main() {
	ctx, cancel := context.WithTimeout(context.Background(), time.Minute)
	defer cancel()
	const endpoint, token, queue = "http://localhost:8080", "dev-token", "orders-go"

	var registry worker.Registry
	if err := errors.Join(
		worker.RegisterWorkflow(&registry, FulfillOrder, fulfillOrder),
		worker.RegisterActivity(&registry, Charge, charge),
		worker.RegisterActivity(&registry, Reserve, reserve),
		worker.RegisterActivity(&registry, Ship, ship),
	); err != nil {
		log.Fatal(err)
	}
	w := worker.New(&registry, worker.Config{
		Endpoint: endpoint, Token: token, TaskQueue: queue, WorkerID: "orders-" + rand.Text(),
	})
	go func() {
		if err := w.Run(ctx); err != nil && ctx.Err() == nil {
			log.Print(err)
		}
	}()
	defer w.Stop(context.Background())

	sdk, err := client.New(client.Config{Endpoint: endpoint, Token: token})
	if err != nil {
		log.Fatal(err)
	}
	handle, err := client.Start(ctx, sdk, FulfillOrder, client.StartOptions{
		WorkflowID: "order-" + rand.Text()[:8], TaskQueue: queue,
	}, Order{ID: "1042"})
	if err != nil {
		log.Fatal(err)
	}
	result, err := handle.Result(ctx)
	if err != nil {
		log.Fatal(err)
	}
	fmt.Printf("%s: charged %d, reserved %d, shipped %d\n",
		result, charges.Load(), reservations.Load(), shipments.Load())
}
```

</TabItem>
<TabItem value="php" label="PHP">

Worker і клієнт — це окремі програми. Збережіть worker як `worker.php`:

```php
<?php

declare(strict_types=1);

require __DIR__.'/vendor/autoload.php';

use DurableWorkflow\Client;
use DurableWorkflow\Worker;
use DurableWorkflow\Worker\ActivityContext;
use DurableWorkflow\Worker\WorkflowContext;

$client = new Client('http://localhost:8080', token: 'dev-token');
$worker = new Worker($client, 'orders-php');

$worker->registerWorkflow(
    'orders.fulfill',
    static function (WorkflowContext $context, string $orderId): string {
        $retry = ['retry_policy' => ['max_attempts' => 5, 'backoff_seconds' => [1]]];
        $context->activity('orders.charge', [$orderId], $retry);
        $context->activity('orders.reserve', [$orderId], $retry);

        return $context->activity('orders.ship', [$orderId], $retry);
    },
);

$worker->registerActivity('orders.charge', static function (ActivityContext $context, string $orderId): string {
    echo "charge {$orderId}\n";

    return "payment-{$orderId}";
});

$reservations = 0;
$worker->registerActivity('orders.reserve', static function (ActivityContext $context, string $orderId) use (&$reservations): string {
    echo "reserve {$orderId}\n";
    if (++$reservations === 1) {
        throw new RuntimeException('the warehouse is offline');
    }

    return "stock-{$orderId}";
});

$worker->registerActivity('orders.ship', static function (ActivityContext $context, string $orderId): string {
    echo "ship {$orderId}\n";

    return "parcel-{$orderId}";
});

$worker->run();
```

Збережіть клієнт як `start.php` і запустіть його, поки працює `php worker.php`:

```php
<?php

declare(strict_types=1);

require __DIR__.'/vendor/autoload.php';

use DurableWorkflow\Client;

$client = new Client('http://localhost:8080', token: 'dev-token');
$handle = $client->startWorkflow(
    workflowType: 'orders.fulfill',
    workflowId: 'order-'.bin2hex(random_bytes(4)),
    taskQueue: 'orders-php',
    input: ['1042'],
);

echo $handle->result(timeoutSeconds: 60)."\n";
```

Worker виведе `charge` один раз, `reserve` двічі й `ship` один раз.

</TabItem>
<TabItem value="python" label="Python">

```python
import asyncio
import uuid
from collections import Counter

from durable_workflow import ActivityRetryPolicy, Client, Worker, activity, workflow

calls = Counter()


@activity.defn(name="orders.charge")
async def charge(order_id: str) -> str:
    calls["charged"] += 1
    return f"payment-{order_id}"


@activity.defn(name="orders.reserve")
async def reserve(order_id: str) -> str:
    calls["reserved"] += 1
    if calls["reserved"] == 1:
        raise RuntimeError("the warehouse is offline")
    return f"stock-{order_id}"


@activity.defn(name="orders.ship")
async def ship(order_id: str) -> str:
    calls["shipped"] += 1
    return f"parcel-{order_id}"


@workflow.defn(name="orders.fulfill")
class FulfillOrder:
    def run(self, ctx, order_id):
        retry = ActivityRetryPolicy(max_attempts=5, backoff_seconds=[1])
        yield ctx.schedule_activity("orders.charge", [order_id], retry_policy=retry)
        yield ctx.schedule_activity("orders.reserve", [order_id], retry_policy=retry)
        return (yield ctx.schedule_activity("orders.ship", [order_id], retry_policy=retry))


async def main():
    workflow_id = f"order-{uuid.uuid4().hex[:8]}"
    async with Client("http://localhost:8080", token="dev-token") as client:
        handle = await client.start_workflow(
            workflow_type="orders.fulfill",
            task_queue="orders-python",
            workflow_id=workflow_id,
            input=["1042"],
        )
        worker = Worker(
            client,
            task_queue="orders-python",
            workflows=[FulfillOrder],
            activities=[charge, reserve, ship],
        )
        await worker.run_until(workflow_id=workflow_id, timeout=60.0)
        print(await handle.result(timeout=10.0), dict(calls))


asyncio.run(main())
```

</TabItem>
<TabItem value="rust" label="Rust">

```rust
use std::sync::atomic::{AtomicU32, Ordering::SeqCst};
use std::time::{Duration, SystemTime, UNIX_EPOCH};

use durable_workflow::{
    json, ActivityError, ActivityOptions, ActivityRetryPolicy, Client, Result, Worker,
    WorkflowResultOptions,
};

static CHARGES: AtomicU32 = AtomicU32::new(0);
static RESERVATIONS: AtomicU32 = AtomicU32::new(0);
static SHIPMENTS: AtomicU32 = AtomicU32::new(0);

#[tokio::main]
async fn main() -> Result<()> {
    let client = Client::builder("http://localhost:8080")
        .token(Some("dev-token".to_string()))
        .build()?;
    let mut worker = Worker::new(client.clone(), "orders-rust");

    worker.register_workflow("orders.fulfill", |ctx, order| async move {
        let retry = ActivityOptions::new().retry_policy(
            ActivityRetryPolicy::new(5).backoff_intervals([Duration::from_secs(1)]),
        );
        ctx.activity_with_options("orders.charge", retry.clone(), order.clone()).await?;
        ctx.activity_with_options("orders.reserve", retry.clone(), order.clone()).await?;
        ctx.activity_with_options("orders.ship", retry, order).await
    });
    worker.register_activity("orders.charge", |_ctx, _order| async move {
        CHARGES.fetch_add(1, SeqCst);
        Ok(json!("payment-1042"))
    });
    worker.register_activity("orders.reserve", |_ctx, _order| async move {
        if RESERVATIONS.fetch_add(1, SeqCst) == 0 {
            return Err(ActivityError::new("Offline", "the warehouse is offline").into());
        }
        Ok(json!("stock-1042"))
    });
    worker.register_activity("orders.ship", |_ctx, _order| async move {
        SHIPMENTS.fetch_add(1, SeqCst);
        Ok(json!("parcel-1042"))
    });
    worker.register().await?;

    let suffix = SystemTime::now().duration_since(UNIX_EPOCH).unwrap_or_default().as_millis();
    let handle = client
        .start_workflow("orders.fulfill", "orders-rust", &format!("order-{suffix}"), json!(["1042"]))
        .await?;
    let watcher = handle.clone();
    worker
        .run_until(async move {
            while !watcher.describe().await.is_ok_and(|run| run.is_terminal()) {
                tokio::time::sleep(Duration::from_millis(500)).await;
            }
        })
        .await?;

    println!(
        "{}: charged {}, reserved {}, shipped {}",
        handle.result(WorkflowResultOptions::default()).await?,
        CHARGES.load(SeqCst),
        RESERVATIONS.load(SeqCst),
        SHIPMENTS.load(SeqCst),
    );
    Ok(())
}
```

</TabItem>
<TabItem value="typescript" label="TypeScript">

```ts title="fulfill-order.ts"
import { Client } from '@durable-workflow/sdk/client';
import { implementActivity, Worker } from '@durable-workflow/sdk/worker';
import { defineActivity, defineWorkflow } from '@durable-workflow/sdk/workflow';

const retry = { retryPolicy: { maxAttempts: 5, backoffSeconds: [1] } };
const charge = defineActivity<[orderId: string], string>('orders.charge', retry);
const reserve = defineActivity<[orderId: string], string>('orders.reserve', retry);
const ship = defineActivity<[orderId: string], string>('orders.ship', retry);

const fulfillOrder = defineWorkflow('orders.fulfill', async (ctx, orderId: string) => {
  await ctx.activity(charge, orderId);
  await ctx.activity(reserve, orderId);
  return ctx.activity(ship, orderId);
});

const calls = { charged: 0, reserved: 0, shipped: 0 };
const connection = { endpoint: 'http://localhost:8080', token: 'dev-token' };
const taskQueue = 'orders-typescript';

const worker = new Worker({
  ...connection,
  taskQueue,
  workflows: [fulfillOrder],
  activities: [
    implementActivity(charge, (_ctx, orderId) => {
      calls.charged += 1;
      return `payment-${orderId}`;
    }),
    implementActivity(reserve, (_ctx, orderId) => {
      calls.reserved += 1;
      if (calls.reserved === 1) throw new Error('the warehouse is offline');
      return `stock-${orderId}`;
    }),
    implementActivity(ship, (_ctx, orderId) => {
      calls.shipped += 1;
      return `parcel-${orderId}`;
    }),
  ],
});
const stop = new AbortController();
const running = worker.run({ signal: stop.signal });

try {
  const handle = await new Client(connection).start(fulfillOrder, {
    workflowId: `order-${crypto.randomUUID().slice(0, 8)}`,
    taskQueue,
    args: ['1042'],
  });
  console.log(await handle.result({ timeoutMs: 60_000 }), calls);
} finally {
  stop.abort();
  await running;
}
```

</TabItem>
</Tabs>

**Очікуваний результат:** `parcel-1042`, одне списання, дві спроби резервування й
одне відправлення. Списання не повторюється, бо Server уже записав його результат.

Якщо зупинити програму на півдорозі, її замовлення лишиться відкритим на Server.
Worker наступного запуску програми завершить і його, тож лічильники врахують обидва
замовлення.

## Чого workflow не зробить за вас {#what-stays-your-job}

- **Activity все одно мають бути ідемпотентними.** Якщо worker спише гроші
  й упаде, не встигнувши про це повідомити, наведена вище політика повторних спроб
  передасть списання іншому worker.
  [Без політики](./defining-workflows/activities.md#options) activity натомість
  завершиться невдачею, хоча гроші вже списано. Передавайте платіжному провайдеру
  [ідентифікатор виконання activity](./constraints/execution-guarantees.md#default-idempotency-surfaces)
  як ключ ідемпотентності.
- **Код workflow має бути детермінованим.** SDK виконує його replay, щоб відновити
  стан, тому годинникам, випадковим значенням і мережевим викликам місце в activity.
  Див. [Обмеження workflow](./constraints/workflow-constraints.md).
- **У вас з'являється ще один сервіс.** [Server](./polyglot/server.md) і його базу
  даних треба розгортати, оновлювати й робити їхні резервні копії.
- **Код слід змінювати обережно.** Для вже відкритих запусків replay виконується на
  вашому новому коді. Див. [Керування версіями](./features/versioning.md).

## Переносьте процеси по одному {#move-one-process}

1. **Почніть із процесу, який завдає найбільше клопоту.** Зазвичай у нього є колонка
   статусу, cron-завдання для завислих рядків і окрема інструкція для чергових.
   Завдання з одного кроку залиште в черзі.
2. **Зробіть його кроки activity.** Тіло кожного завдання здебільшого переноситься
   без змін.
3. **Опишіть порядок кроків як workflow.** Дайте кожному запуску ID із ваших власних
   даних, наприклад `order-1042`. Тоді другий старт уже відкритого процесу буде
   [відхилено або зведено до наявного запуску](./defining-workflows/starting-workflows.md#instance-ids-and-run-ids), і
   дубліката не виникне.
4. **Спрямовуйте туди лише нову роботу.** Workflow може запускати ваш вебзастосунок
   або наявне завдання з черги. Старі завдання нехай завершуються там, де є.
5. **Видаліть cron-завдання**, коли закриється останній старий рядок.

## Що далі {#next-steps}

- [Шаблони workflow](./workflow-patterns.md): схвалення, цикли агентів, таблиці
  статусів, saga й передавання роботи із serverless-функцій.
- [Порівняння рушіїв workflow](./comparing-workflow-engines.md): де Durable Workflow
  доречний, а де краще взяти щось інше.
- [Швидкий старт](./quickstart.md): запустіть свій перший workflow.
