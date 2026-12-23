---
sidebar_position: 1
title: Workflow
description: Визначте тип workflow у Go, PHP, Python, Rust або TypeScript SDK, зареєструйте його на worker і зберігайте його код безпечним для replay на Durable Workflow Server.
tags:
  - authoring
  - workflows
  - determinism
keywords:
  - визначення durable workflow
  - назва типу workflow
  - детермінований код workflow
---

import Tabs from '@theme/Tabs';
import TabItem from '@theme/TabItem';

# Workflow {#workflows}

Workflow — це durable код оркестрації. Ви пишете його за допомогою будь-якого з
SDK для Go, PHP, Python, Rust або TypeScript і запускаєте на власному worker.
Self-hosted Server ніколи не виконує код workflow. Він зберігає історію кожного
запуску, передає workflow task-и worker-ам, які опитують task queue запуску, і
записує команди, які ці worker-и надсилають у відповідь.

## Що записує Server {#what-the-server-records}

- **Назву типу.** Кожен workflow реєструється та запускається під рядковою
  назвою типу завдовжки від 1 до 255 байтів, наприклад `orders.process`.
  Історія зберігає цю назву, а не шлях до класу, функції чи модуля. Тому
  workflow, написаний в одному SDK, можна запустити або викликати як дочірній
  з будь-якого іншого SDK за тією самою назвою.
- **Історію запуску.** Запуск workflow записує подію `WorkflowStarted` з типом,
  task queue та закодованими вхідними даними і створює перший workflow task.
  Кожен workflow task, який завершує worker, додає повернуті ним команди,
  наприклад планування activity або запуск timer, як типізовані події історії.
- **Workflow task-и, а не код workflow.** Workflow task містить історію
  запуску. Worker виконує replay функції workflow на цій історії до її
  наступного durable виклику, а потім повертає нові команди. Коли activity
  завершується або спрацьовує timer, Server створює наступний workflow task, і
  його може взяти будь-який worker у черзі, що реєструє цей тип.

Server відхиляє завершення workflow task, яке порушує його правила, наприклад
завелике або таке, що перевищило б
[структурне обмеження](../constraints/structural-limits.md). Відхилене
завершення нічого не записує.

## Визначення та реєстрація workflow {#define-and-register}

Кожен приклад визначає workflow `orders.process`, який викликає activity
`orders.charge`, а потім реєструє обидва на worker, що опитує task queue
`orders`. Worker підключається до Server за допомогою
[спільних змінних середовища](../polyglot/sdk-environment.md).

<Tabs groupId="sdk-language">
<TabItem value="go" label="Go" default>

Workflow у Go — це функція, яка приймає `workflow.Context` і одну структуру
вхідних даних. Типізоване посилання пов'язує назву в протоколі з типами Go.

```go
package orders

import (
	"context"
	"os"

	dw "go.durable-workflow.com/sdk"
	"go.durable-workflow.com/sdk/worker"
	"go.durable-workflow.com/sdk/workflow"
)

type Order struct {
	ID     string
	Amount int64
}

var (
	ProcessOrder = dw.Workflow[Order, string]("orders.process")
	Charge       = dw.Activity[Order, string]("orders.charge")
)

func processOrder(ctx workflow.Context, order Order) (string, error) {
	return workflow.CallActivity(ctx, Charge, order)
}

func charge(_ context.Context, order Order) (string, error) {
	return "receipt-" + order.ID, nil
}

func Run(ctx context.Context) error {
	var registry worker.Registry
	if err := worker.RegisterWorkflow(&registry, ProcessOrder, processOrder); err != nil {
		return err
	}
	if err := worker.RegisterActivity(&registry, Charge, charge); err != nil {
		return err
	}
	w := worker.New(&registry, worker.Config{
		Endpoint:  os.Getenv("DURABLE_WORKFLOW_SERVER_URL"),
		Token:     os.Getenv("DURABLE_WORKFLOW_AUTH_TOKEN"),
		TaskQueue: "orders",
	})
	return w.Run(ctx)
}
```

Див. [Workflow](https://go.durable-workflow.com/sdk/workflow/) у документації Go.

</TabItem>
<TabItem value="php" label="PHP">

Workflow у PHP — це метод, позначений `#[Workflow]`. Його перший параметр —
`WorkflowContext`; решта параметрів отримують аргументи workflow по порядку.

```php
<?php

use DurableWorkflow\Attribute\Activity;
use DurableWorkflow\Attribute\Workflow;
use DurableWorkflow\Client;
use DurableWorkflow\Worker;
use DurableWorkflow\Worker\ActivityContext;
use DurableWorkflow\Worker\WorkflowContext;

final class OrderWorkflow
{
    #[Workflow('orders.process')]
    public function run(WorkflowContext $context, string $orderId, int $amount): string
    {
        return $context->activity('orders.charge', [$orderId, $amount]);
    }
}

final class OrderActivities
{
    #[Activity('orders.charge')]
    public function charge(ActivityContext $context, string $orderId, int $amount): string
    {
        return "receipt-{$orderId}";
    }
}

$client = new Client(
    baseUri: getenv('DURABLE_WORKFLOW_SERVER_URL'),
    token: getenv('DURABLE_WORKFLOW_AUTH_TOKEN'),
);

Worker::create($client, 'orders')
    ->register(OrderWorkflow::class, OrderActivities::class)
    ->run();
```

Натомість `Worker::registerWorkflow()` і `registerActivity()` реєструють
callable під назвою типу. Див. документацію
PHP для [Laravel](https://php.durable-workflow.com/frameworks/laravel/#choose-an-explicit-list-of-classes) і [Symfony](https://php.durable-workflow.com/frameworks/symfony/).

</TabItem>
<TabItem value="python" label="Python">

Workflow у Python — це клас із декоратором `@workflow.defn`. Його метод `run`
є генератором: він видає (yield) кожну durable команду й отримує результат
цієї команди.

```python
import asyncio
import os

from durable_workflow import Client, Worker, activity, workflow


@workflow.defn(name="orders.process")
class OrderWorkflow:
    def run(self, ctx, order_id, amount):
        return (yield ctx.schedule_activity("orders.charge", [order_id, amount]))


@activity.defn(name="orders.charge")
async def charge(order_id: str, amount: int) -> str:
    return f"receipt-{order_id}"


async def main():
    async with Client(
        os.environ["DURABLE_WORKFLOW_SERVER_URL"],
        token=os.environ["DURABLE_WORKFLOW_AUTH_TOKEN"],
    ) as client:
        worker = Worker(
            client,
            task_queue="orders",
            workflows=[OrderWorkflow],
            activities=[charge],
        )
        await worker.run()


asyncio.run(main())
```

`async def run` не підтримується. Див.
[Визначення workflow](https://python.durable-workflow.com/guides/workflows/) у документації Python SDK.

</TabItem>
<TabItem value="rust" label="Rust">

Workflow у Rust — це асинхронне замикання, зареєстроване під назвою свого типу.
Воно отримує `WorkflowContext` і аргументи workflow як масив JSON.

```rust
use durable_workflow::{json, Client, Worker};

#[tokio::main]
async fn main() -> Result<(), Box<dyn std::error::Error>> {
    let client = Client::builder(std::env::var("DURABLE_WORKFLOW_SERVER_URL")?)
        .token(std::env::var("DURABLE_WORKFLOW_AUTH_TOKEN").ok())
        .build()?;
    let mut worker = Worker::new(client, "orders");

    worker.register_workflow("orders.process", |ctx, input| async move {
        ctx.activity("orders.charge", input).await
    });
    worker.register_activity("orders.charge", |_ctx, arguments| async move {
        let order_id = arguments.get(0).and_then(|value| value.as_str()).unwrap_or_default();
        Ok(json!(format!("receipt-{order_id}")))
    });

    worker.run().await?;
    Ok(())
}
```

`Worker::register_typed_workflow` і `register_typed_activity_args` декодують
аргументи в типи Rust. Див. [документацію
Rust](https://rust.durable-workflow.com/durable_workflow/guide/activities/index.html#more-than-one-argument).

</TabItem>
<TabItem value="typescript" label="TypeScript">

Workflow у TypeScript — це `async` функція, яка приймає `WorkflowContext` і
аргументи workflow. `defineWorkflow` дає їй назву в протоколі.

```ts title="workflows.ts"
import { defineActivity, defineWorkflow } from '@durable-workflow/sdk/workflow';

export const charge = defineActivity<[orderId: string, amount: number], string>('orders.charge');

export const processOrder = defineWorkflow('orders.process', async (ctx, orderId: string, amount: number) => {
  return ctx.activity(charge, orderId, amount);
});
```

```ts title="worker.ts"
import { implementActivity, Worker } from '@durable-workflow/sdk/worker';
import { charge, processOrder } from './workflows.ts';

const worker = new Worker({
  endpoint: process.env.DURABLE_WORKFLOW_SERVER_URL ?? 'http://localhost:8080',
  token: process.env.DURABLE_WORKFLOW_AUTH_TOKEN,
  taskQueue: 'orders',
  workflows: [processOrder],
  activities: [implementActivity(charge, (_ctx, orderId, _amount) => `receipt-${orderId}`)],
});

await worker.run();
```

Див. [Визначення workflow та activity](../polyglot/typescript.md#define) у
посібнику з TypeScript SDK.

</TabItem>
</Tabs>

Під час запуску worker реєструє назви типів, які він обслуговує. Запуск
workflow чекає у своїй task queue, доки цю чергу не почне опитувати worker,
що реєструє його тип.

## Безпечний для replay код workflow {#replay-safe}

Worker виконує replay workflow від початку його історії на кожному workflow
task, і наступний task може взяти будь-який worker. Тому код workflow має
робити ті самі durable виклики в тому самому порядку щоразу, коли бачить ту
саму історію:

- Звертайтеся до зовнішніх систем з [activity](./activities.md), а не з
  workflow.
- Чекайте за допомогою durable timer-ів і очікувань умов SDK, а не за
  допомогою sleep мови програмування.
- Читайте час, випадкові значення та ідентифікатори через безпечні для replay
  допоміжні засоби SDK або через [side effect](../features/side-effects.md).

[Обмеження workflow](../constraints/workflow-constraints.md) перелічує правила
та допоміжні засоби для кожного SDK, а [Як це працює](../how-it-works.md)
показує запуск від початку до кінця.

Якщо ви запускаєте workflow за допомогою вбудованої бібліотеки Laravel, див.
[Перехід із пакета Laravel](/docs/laravel-adoption/).
