---
sidebar_position: 3
title: Ваш другий workflow
description: "Продовжіть швидкий старт: повторні спроби, схвалення ззовні, перезапуск worker і безпечна зміна коду на Go, PHP, Python, Rust або TypeScript."
tags:
  - getting-started
  - Go
  - PHP
  - Python
  - Rust
  - TypeScript
---

import Tabs from '@theme/Tabs';
import TabItem from '@theme/TabItem';

# Ваш другий workflow {#your-second-workflow}

У [швидкому старті](./quickstart.md) workflow пройшов від початку до кінця без
перешкод. Ця сторінка показує, для чого workflow потрібні насправді: робота
зазнає збою й повторюється, рішення надходить ззовні, worker зупиняється
посередині, а код змінюється, поки запуски ще відкриті.

Приклад — замовлення. Workflow перевіряє наявність товару, чекає, доки хтось
схвалить замовлення, і відправляє його.

## Перед початком {#before-you-begin}

- Спершу пройдіть [швидкий старт](./quickstart.md), але пропустіть його останній
  крок, прибирання. Ця сторінка використовує його Server і теку проєкту.
- Встановіть [CLI](./polyglot/cli.mdx) і вкажіть йому адресу Server:

```bash
curl -fsSL https://durable-workflow.com/install.sh | sh
export DURABLE_WORKFLOW_SERVER_URL=http://localhost:8080
export DURABLE_WORKFLOW_AUTH_TOKEN=dev-token
```

Якщо інсталятор просить виконати ще один крок, зробіть це, перш ніж продовжувати.

## 1. Запустіть worker {#run-the-worker}

Ця програма — лише worker. Вона працює постійно й бере на себе роботу для
кожного замовлення.

<Tabs groupId="sdk-language">
<TabItem value="go" label="Go" default>

Збережіть це як `main.go`:

```go title="main.go"
package main

import (
	"context"
	"crypto/rand"
	"errors"
	"fmt"
	"log"
	"os"
	"os/signal"
	"syscall"
	"time"

	dw "go.durable-workflow.com/sdk"
	"go.durable-workflow.com/sdk/worker"
	"go.durable-workflow.com/sdk/workflow"
)

type Order struct {
	OrderID string `json:"order_id"`
}

type Approval struct {
	By string `json:"by"`
}

var (
	ProcessOrder = dw.Workflow[Order, string]("orders.process")
	CheckStock   = dw.Activity[Order, string]("orders.check-stock")
	Ship         = dw.Activity[Order, string]("orders.ship")
	Approve      = dw.Signal[Approval]("approve")
)

var options = workflow.ActivityOptions{
	StartToCloseTimeout: 30 * time.Second,
	RetryPolicy: &workflow.ActivityRetryPolicy{
		MaxAttempts: 5,
		Backoff:     []time.Duration{2 * time.Second},
	},
}

func processOrder(ctx workflow.Context, order Order) (string, error) {
	if _, err := workflow.CallActivityWithOptions(ctx, CheckStock, order, options); err != nil {
		return "", err
	}
	approval, err := workflow.AwaitSignal(ctx, Approve)
	if err != nil {
		return "", err
	}
	parcel, err := workflow.CallActivityWithOptions(ctx, Ship, order, options)
	if err != nil {
		return "", err
	}
	return fmt.Sprintf("%s, approved by %s", parcel, approval.By), nil
}

func checkStock(ctx context.Context, order Order) (string, error) {
	info, _ := worker.ActivityInfoFromContext(ctx)
	fmt.Printf("check stock for %s, attempt %d\n", order.OrderID, info.AttemptNumber)
	if info.AttemptNumber < 3 {
		return "", errors.New("the stock service doesn't answer")
	}
	return "in stock", nil
}

func ship(_ context.Context, order Order) (string, error) {
	fmt.Printf("ship %s\n", order.OrderID)
	return order.OrderID + " shipped", nil
}

func main() {
	var registry worker.Registry
	if err := errors.Join(
		worker.RegisterActivity(&registry, CheckStock, checkStock),
		worker.RegisterActivity(&registry, Ship, ship),
		worker.RegisterWorkflow(&registry, ProcessOrder, processOrder),
		// Tells the Server that this workflow accepts the signal.
		worker.RegisterSignal(&registry, ProcessOrder, Approve,
			func(workflow.Context, Approval) error { return nil }),
	); err != nil {
		log.Fatal(err)
	}

	ctx, stop := signal.NotifyContext(context.Background(), os.Interrupt, syscall.SIGTERM)
	defer stop()
	w := worker.New(&registry, worker.Config{
		Endpoint: "http://localhost:8080", Token: "dev-token",
		TaskQueue: "orders", WorkerID: "orders-" + rand.Text(),
	})
	fmt.Println("The worker is running. Stop it with Ctrl+C.")
	if err := w.Run(ctx); err != nil && ctx.Err() == nil {
		log.Fatal(err)
	}
}
```

Запустіть програму:

```bash
go run .
```

</TabItem>
<TabItem value="php" label="PHP">

Збережіть це як `worker.php`:

```php title="worker.php"
<?php

declare(strict_types=1);

require __DIR__.'/vendor/autoload.php';

use DurableWorkflow\Attribute\Activity;
use DurableWorkflow\Attribute\Signal;
use DurableWorkflow\Attribute\Workflow;
use DurableWorkflow\Client;
use DurableWorkflow\Worker;
use DurableWorkflow\Worker\ActivityContext;
use DurableWorkflow\Worker\WorkflowContext;

final class ProcessOrder
{
    private const OPTIONS = [
        'start_to_close_timeout' => 30,
        'retry_policy' => ['max_attempts' => 5, 'backoff_seconds' => [2]],
    ];

    /** @param array{order_id: string} $order */
    #[Workflow('orders.process')]
    public function run(WorkflowContext $context, array $order): string
    {
        $context->activity('orders.check-stock', [$order], self::OPTIONS);

        $context->waitCondition(
            static fn (): bool => $context->signals('approve') !== [],
            key: 'order-approved',
        );
        [$approval] = $context->signals('approve')[0];

        $parcel = $context->activity('orders.ship', [$order], self::OPTIONS);

        return "{$parcel}, approved by {$approval['by']}";
    }

    /**
     * Tells the Server that this workflow accepts the signal.
     *
     * @param array{by: string} $approval
     */
    #[Signal('approve')]
    public function approve(array $approval): void
    {
    }
}

final class OrderActivities
{
    /** @param array{order_id: string} $order */
    #[Activity('orders.check-stock')]
    public function checkStock(ActivityContext $context, array $order): string
    {
        echo "check stock for {$order['order_id']}, attempt {$context->attemptNumber}\n";
        if ($context->attemptNumber < 3) {
            throw new RuntimeException("the stock service doesn't answer");
        }

        return 'in stock';
    }

    /** @param array{order_id: string} $order */
    #[Activity('orders.ship')]
    public function ship(ActivityContext $context, array $order): string
    {
        echo "ship {$order['order_id']}\n";

        return "{$order['order_id']} shipped";
    }
}

echo "The worker is running. Stop it with Ctrl+C.\n";
Worker::create(new Client('http://localhost:8080', token: 'dev-token'), 'orders')
    ->register(ProcessOrder::class, OrderActivities::class)
    ->run();
```

Запустіть програму:

```bash
php worker.php
```

</TabItem>
<TabItem value="python" label="Python">

Збережіть це як `worker.py`:

```python title="worker.py"
import asyncio

from durable_workflow import ActivityRetryPolicy, Client, Worker, activity, workflow

OPTIONS = {
    "start_to_close_timeout": 30,
    "retry_policy": ActivityRetryPolicy(max_attempts=5, backoff_seconds=[2]),
}


@workflow.defn(name="orders.process")
class ProcessOrder:
    def __init__(self) -> None:
        self.approval: dict | None = None

    @workflow.signal("approve")
    def approve(self, approval: dict) -> None:
        self.approval = approval

    def run(self, ctx: workflow.WorkflowContext, order: dict):
        yield ctx.schedule_activity("orders.check-stock", [order], **OPTIONS)
        yield ctx.wait_condition(lambda: self.approval is not None, key="order-approved")
        parcel = yield ctx.schedule_activity("orders.ship", [order], **OPTIONS)
        return f"{parcel}, approved by {self.approval['by']}"


@activity.defn(name="orders.check-stock")
async def check_stock(order: dict) -> str:
    attempt = activity.context().info.attempt_number
    print(f"check stock for {order['order_id']}, attempt {attempt}")
    if attempt < 3:
        raise RuntimeError("the stock service doesn't answer")
    return "in stock"


@activity.defn(name="orders.ship")
async def ship(order: dict) -> str:
    print(f"ship {order['order_id']}")
    return f"{order['order_id']} shipped"


async def main() -> None:
    async with Client("http://localhost:8080", token="dev-token") as client:
        worker = Worker(
            client,
            task_queue="orders",
            workflows=[ProcessOrder],
            activities=[check_stock, ship],
        )
        print("The worker is running. Stop it with Ctrl+C.")
        await worker.run()


asyncio.run(main())
```

Спершу активуйте віртуальне середовище: `. .venv/bin/activate`.

Запустіть програму:

```bash
python worker.py
```

</TabItem>
<TabItem value="rust" label="Rust">

Збережіть це як `src/main.rs`:

```rust title="src/main.rs"
use std::time::Duration;

use durable_workflow::{ActivityOptions, ActivityRetryPolicy, Client, Error, Result, Worker, json};

fn options() -> ActivityOptions {
    ActivityOptions::new()
        .start_to_close_timeout(Duration::from_secs(30))
        .retry_policy(ActivityRetryPolicy::new(5).backoff_intervals([Duration::from_secs(2)]))
}

#[tokio::main]
async fn main() -> Result<()> {
    let client = Client::builder("http://localhost:8080")
        .token(Some("dev-token".to_string()))
        .build()?;
    let mut worker = Worker::new(client, "orders");

    worker.register_workflow("orders.process", |ctx, input| async move {
        let order = input[0].clone();
        ctx.activity_with_options("orders.check-stock", options(), json!([order.clone()]))
            .await?;
        let approval = ctx.next_signal("approve").await?;
        let parcel = ctx
            .activity_with_options("orders.ship", options(), json!([order]))
            .await?;
        let by = approval[0]["by"].as_str().unwrap_or_default();
        Ok(json!(format!(
            "{}, approved by {by}",
            parcel.as_str().unwrap_or_default()
        )))
    });
    // Tells the Server that this workflow accepts the signal.
    worker.declare_workflow_signals("orders.process", &["approve"])?;

    worker.register_activity("orders.check-stock", |ctx, input| async move {
        let attempt = ctx.retry_info().attempt_number();
        let order_id = input[0]["order_id"].as_str().unwrap_or_default();
        println!("check stock for {order_id}, attempt {attempt}");
        if attempt < 3 {
            return Err(Error::activity_handler("the stock service doesn't answer"));
        }
        Ok(json!("in stock"))
    });
    worker.register_activity("orders.ship", |_ctx, input| async move {
        let order_id = input[0]["order_id"].as_str().unwrap_or_default();
        println!("ship {order_id}");
        Ok(json!(format!("{order_id} shipped")))
    });

    println!("The worker is running. Stop it with Ctrl+C.");
    worker.run_until(durable_workflow::stop_signal()).await?;
    Ok(())
}
```

Запустіть програму:

```bash
cargo run
```

</TabItem>
<TabItem value="typescript" label="TypeScript">

Збережіть це як `worker.ts`:

```ts title="worker.ts"
import { implementActivity, Worker } from '@durable-workflow/sdk/worker';
import { defineActivity, defineSignal, defineWorkflow, withActivityOptions } from '@durable-workflow/sdk/workflow';

type Order = { order_id: string };

const options = { startToCloseTimeout: 30, retryPolicy: { maxAttempts: 5, backoffSeconds: [2] } };
const checkStock = defineActivity<[order: Order], string>('orders.check-stock');
const ship = defineActivity<[order: Order], string>('orders.ship');
const approve = defineSignal<[approval: { by: string }]>('approve');

const processOrder = defineWorkflow(
  'orders.process',
  async (ctx, order: Order) => {
    await ctx.activity(withActivityOptions(checkStock, options), order);
    const [approval] = await ctx.waitForSignal(approve);
    const parcel = await ctx.activity(withActivityOptions(ship, options), order);
    return `${parcel}, approved by ${approval.by}`;
  },
  { signals: [approve] },
);

const worker = new Worker({
  endpoint: 'http://localhost:8080',
  token: 'dev-token',
  taskQueue: 'orders',
  workflows: [processOrder],
  activities: [
    implementActivity(checkStock, (ctx, order) => {
      console.log(`check stock for ${order.order_id}, attempt ${ctx.info.attemptNumber}`);
      if (ctx.info.attemptNumber < 3) throw new Error("the stock service doesn't answer");
      return 'in stock';
    }),
    implementActivity(ship, (_ctx, order) => {
      console.log(`ship ${order.order_id}`);
      return `${order.order_id} shipped`;
    }),
  ],
});

const stop = new AbortController();
process.once('SIGINT', () => stop.abort());
console.log('The worker is running. Stop it with Ctrl+C.');
await worker.run({ signal: stop.signal });
```

Запустіть програму:

```bash
node worker.ts
```

</TabItem>
</Tabs>

Залиште її працювати, а наступні кроки виконуйте в другому терміналі. Задайте в
ньому ті самі дві змінні, що й вище.

## 2. Створіть замовлення {#start-an-order}

```bash
dw workflow:start --type=orders.process --task-queue=orders \
  --workflow-id=order-1 --input='[{"order_id":"order-1"}]'
```

`--input` — це список аргументів workflow. Черга завдань з’єднує workflow з
вашим worker, тому назва в обох має бути однакова.

Worker показує, як повторюється activity, що зазнає збою:

```text
check stock for order-1, attempt 1
check stock for order-1, attempt 2
check stock for order-1, attempt 3
```

Програма навмисно провалює перші дві спроби, тому worker також записує в журнал дві
помилки. Параметри в коді дозволяють п’ять спроб з інтервалом у дві секунди й дають
кожній 30 секунд. Після останньої спроби помилка дійшла б до вашого workflow, а
workflow, який її не обробляє, завершується збоєм.

## 3. Перезапустіть worker, поки замовлення чекає {#restart-the-worker}

Тепер замовлення чекає на схвалення:

```bash
dw workflow:describe order-1
```

Зупиніть worker через Ctrl+C і знову запустіть його тією самою командою.
Замовлення нікуди не зникло, бо його стан зберігає Server. Наявність товару
worker теж не перевіряє вдруге: цей результат уже записано.

Якщо worker зупиняється під час виконання activity, Server знову видасть її
worker, коли минуть її 30 секунд. Для цього потрібна політика повторних спроб:
без неї activity вже використала свою єдину спробу.

## 4. Схваліть замовлення {#approve-the-order}

```bash
dw workflow:signal order-1 approve --input='[{"by":"Ada"}]'
dw workflow:describe order-1
```

Worker виводить `ship order-1`. Замовлення завершено, а його результат —
`order-1 shipped, approved by Ada`. У
[Waterline](http://localhost:8080/waterline/) видно кожен крок разом із двома
невдалими спробами.

Ваша власна програма надсилає signal через свій SDK. Див.
[Signal](./features/signals.md).

## 5. Змініть код, поки замовлення чекає {#change-the-code}

Створіть друге замовлення й залиште його чекати на схвалення:

```bash
dw workflow:start --type=orders.process --task-queue=orders \
  --workflow-id=order-2 --input='[{"order_id":"order-2"}]'
```

Нехай нові замовлення перед схваленням роблять паузу на п’ять секунд. Щоб
продовжити відкритий запуск, worker знову проходить ваш код із записаними
результатами. Тому `order-2` має натрапити на ті самі кроки, що й раніше. Про це
дбає `patched`: для нових запусків він повертає true, а для запуску, який уже
пройшов це місце, — false.

<Tabs groupId="sdk-language">
<TabItem value="go" label="Go" default>

Додайте це над рядком із `workflow.AwaitSignal`:

```go
if workflow.Patched(ctx, "pause-before-approval") {
	if err := workflow.Sleep(ctx, 5*time.Second); err != nil {
		return "", err
	}
}
```

</TabItem>
<TabItem value="php" label="PHP">

Додайте це над рядком із `$context->waitCondition`:

```php
if ($context->patched('pause-before-approval')) {
    $context->sleep(5);
}
```

</TabItem>
<TabItem value="python" label="Python">

Додайте це над рядком із `ctx.wait_condition`:

```python
if (yield ctx.patched("pause-before-approval")):
    yield ctx.sleep(5)
```

</TabItem>
<TabItem value="rust" label="Rust">

Додайте це над рядком із `ctx.next_signal`:

```rust
if ctx.patched("pause-before-approval")? {
    ctx.sleep(Duration::from_secs(5)).await?;
}
```

</TabItem>
<TabItem value="typescript" label="TypeScript">

Додайте це над рядком із `ctx.waitForSignal`:

```js
if (await ctx.patched('pause-before-approval')) {
  await ctx.sleep(5);
}
```

</TabItem>
</Tabs>

Перезапустіть worker, схваліть `order-2` і створіть `order-3`:

```bash
dw workflow:signal order-2 approve --input='[{"by":"Ada"}]'
dw workflow:start --type=orders.process --task-queue=orders \
  --workflow-id=order-3 --input='[{"order_id":"order-3"}]'
```

`order-2` відправляється без паузи. `order-3` спершу робить паузу, а потім чекає
на власне схвалення.

Якщо забути про `patched`, `order-2` зупиниться там, де код більше не збігається
з історією. Waterline покаже «Replay blocked» і місце у вашому коді. Виправте код
або поверніться до старого й перезапустіть worker. Далі запуск продовжиться сам,
щонайбільше за хвилину. Щоб спробувати одразу, виконайте
`dw workflow:repair order-2`.

Signal, що надійде тим часом, не втратиться. Правила для більших змін описано на сторінці
[Керування версіями](./features/versioning.md).

## Якщо щось не рухається {#when-something-does-not-move}

```bash
dw debug workflow order-2
```

Команда показує, на що чекає запуск. Вона також знаходить найпоширеніші причини:
жоден worker не працює, worker використовує іншу чергу завдань або тип має іншу
назву.

## Наступні кроки {#next-steps}

- [Параметри activity](./defining-workflows/activities.md#options): усі тайм-аути й
  налаштування повторних спроб.
- [Помилки й відновлення](./failures-and-recovery.md): що відбувається, коли щось
  ламається, і як обробити це в коді.
- [Обмеження workflow](./constraints/workflow-constraints.md): чого не можна
  робити в коді workflow, наприклад читати годинник.
- Посібник для вашої мови: [Go](./polyglot/go.md), [PHP](./polyglot/php.md),
  [Python](./polyglot/python.md), [Rust](./polyglot/rust.md),
  [TypeScript](./polyglot/typescript.md).
- Коли закінчите, видаліть Server
  [командами прибирання](./quickstart.md#clean-up).
