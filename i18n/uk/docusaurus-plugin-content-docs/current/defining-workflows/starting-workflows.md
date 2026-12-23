---
sidebar_position: 3
title: Запуск workflow
description: Запустіть workflow з Go, PHP, Python, Rust або TypeScript, виберіть його ідентифікатор і вирішіть, що станеться, коли цей ідентифікатор уже використовується.
tags:
  - client
  - workflow-id
keywords:
  - запустити workflow
  - ідентифікатор workflow
  - ідентифікатор запуску
  - повторний запуск
---

import Tabs from '@theme/Tabs';
import TabItem from '@theme/TabItem';

# Запуск workflow {#starting-workflows}

Клієнт просить Server запустити workflow певного типу в task queue. Виклик
повертається, щойно Server це записав. Worker на цей момент ще може не
працювати.

## Приклад {#start-a-workflow}

Кожен приклад запускає `orders.process` з ідентифікатором `order-1042` і чекає
на результат.

<Tabs groupId="sdk-language">
<TabItem value="go" label="Go" default>

```go
package orders

import (
	"context"
	"os"
	"time"

	dw "go.durable-workflow.com/sdk"
	"go.durable-workflow.com/sdk/client"
)

type Order struct {
	ID     string
	Amount int64
}

var ProcessOrder = dw.Workflow[Order, string]("orders.process")

func StartOrder(ctx context.Context) (string, error) {
	sdk, err := client.New(client.Config{
		Endpoint: os.Getenv("DURABLE_WORKFLOW_SERVER_URL"),
		Token:    os.Getenv("DURABLE_WORKFLOW_AUTH_TOKEN"),
	})
	if err != nil {
		return "", err
	}
	handle, err := client.Start(ctx, sdk, ProcessOrder, client.StartOptions{
		WorkflowID:       "order-1042",
		TaskQueue:        "orders",
		ExecutionTimeout: 24 * time.Hour,
		DuplicatePolicy:  client.DuplicatePolicyUseExisting,
		Memo:             map[string]any{"source": "checkout"},
	}, Order{ID: "1042", Amount: 1999})
	if err != nil {
		return "", err
	}
	return handle.Result(ctx)
}
```

</TabItem>
<TabItem value="php" label="PHP">

```php
<?php

use DurableWorkflow\Client;

$client = new Client(
    baseUri: getenv('DURABLE_WORKFLOW_SERVER_URL'),
    token: getenv('DURABLE_WORKFLOW_AUTH_TOKEN'),
);

$handle = $client->startWorkflow(
    workflowType: 'orders.process',
    workflowId: 'order-1042',
    taskQueue: 'orders',
    input: ['1042', 1999],
    executionTimeoutSeconds: 86400,
    duplicatePolicy: 'use-existing',
    memo: ['source' => 'checkout'],
);

$receipt = $handle->result(timeoutSeconds: 60);
```

</TabItem>
<TabItem value="python" label="Python">

```python
import asyncio
import os

from durable_workflow import Client


async def main():
    async with Client(
        os.environ["DURABLE_WORKFLOW_SERVER_URL"],
        token=os.environ["DURABLE_WORKFLOW_AUTH_TOKEN"],
    ) as client:
        handle = await client.start_workflow(
            workflow_type="orders.process",
            task_queue="orders",
            workflow_id="order-1042",
            input=["1042", 1999],
            execution_timeout_seconds=86400,
            duplicate_policy="use-existing",
            memo={"source": "checkout"},
        )
        receipt = await handle.result(timeout=60.0)
        print(receipt)


asyncio.run(main())
```

</TabItem>
<TabItem value="rust" label="Rust">

```rust
use durable_workflow::{
    json, Client, OpenRunPolicy, SearchAttributeUpdate, WorkflowResultOptions, WorkflowStartOptions,
};

#[tokio::main]
async fn main() -> Result<(), Box<dyn std::error::Error>> {
    let client = Client::builder(std::env::var("DURABLE_WORKFLOW_SERVER_URL")?)
        .token(std::env::var("DURABLE_WORKFLOW_AUTH_TOKEN").ok())
        .build()?;

    let receipt = client
        .start_workflow_with_duplicate_policy(
            "orders.process",
            "orders",
            "order-1042",
            WorkflowStartOptions::new()
                .execution_timeout_seconds(86_400)
                .memo("source", "checkout")
                .search_attributes(SearchAttributeUpdate::new().keyword("CustomerTier", "gold")?),
            OpenRunPolicy::UseExisting,
            json!(["1042", 1999]),
        )
        .await?;
    let result = receipt.workflow.result(WorkflowResultOptions::default()).await?;
    println!("{:?} {result}", receipt.outcome);
    Ok(())
}
```

</TabItem>
<TabItem value="typescript" label="TypeScript">

```ts title="start.ts"
import { Client } from '@durable-workflow/sdk/client';

const client = new Client({
  endpoint: process.env.DURABLE_WORKFLOW_SERVER_URL ?? 'http://localhost:8080',
  token: process.env.DURABLE_WORKFLOW_AUTH_TOKEN,
});

const handle = await client.start('orders.process', {
  workflowId: 'order-1042',
  taskQueue: 'orders',
  args: ['1042', 1999],
  executionTimeoutSeconds: 86_400,
  duplicatePolicy: 'use-existing',
  memo: { source: 'checkout' },
});
console.log(handle.startOutcome, await handle.result());
```

</TabItem>
</Tabs>

Усі п'ять SDK приймають [memo](../features/memo.md), [search
attributes](../features/search-attributes.md) і
[тайм-аути](../features/timeouts.md) для всього workflow. Як запустити workflow
і надіслати йому signal одним викликом, див.
[Signal](../features/signals.md#signal-with-start).

## Вибір ідентифікатора workflow {#choosing-a-caller-supplied-id}

Назвіть ідентифікатор за тим, чого стосується workflow, наприклад `order-1042`.
Якщо програма не впевнена, чи дійшов запит на запуск, вона може надіслати його
ще раз, і другого workflow не з'явиться.

- Ідентифікатор має від 1 до 128 символів: літери ASCII, цифри, `.`, `_`, `-` і
  `:`.
- Він унікальний на всьому Server, а не лише у вашому namespace. Якщо кілька
  застосунків користуються одним Server, додайте на початку префікс.
- Він не є таємним. Він з'являється у Waterline, адресах, журналах і файлах
  експорту. Не додавайте до нього імен, адрес електронної пошти чи токенів.

## Коли ідентифікатор уже використовується {#duplicate-policy}

| Політика дублікатів | Workflow із цим ідентифікатором відкритий | Він уже завершився |
| --- | --- | --- |
| `fail` (типово) | Запит на запуск відхиляється. | Запит на запуск відхиляється. |
| `use-existing` | Ви отримуєте відкритий workflow. Ваші нові вхідні дані ігноруються. | Запит на запуск відхиляється. |

Після завершення workflow його ідентифікатор не звільняється. Візьміть новий,
наприклад `order-1042-retry`.

У відмові вказано `instance_already_started`. У Python це виняток
`WorkflowAlreadyStarted`. Інші SDK повідомляють причину від Server у своїй
звичайній помилці.

## Ідентифікатор workflow та ідентифікатор запуску {#instance-ids-and-run-ids}

Ідентифікатор workflow не змінюється протягом усього життя workflow. Один
workflow може мати кілька запусків, один за одним, бо
[continue-as-new](../features/continue-as-new.md) завершує запуск і починає
наступний. Кожному запуску Server дає власний ідентифікатор.

Якщо вказати лише ідентифікатор workflow, то signal, query, update і скасування
йдуть до найновішого запуску. Майже завжди це саме те, що потрібно.
Ідентифікатор запуску використовуйте, щоб переглянути один конкретний запуск.

Workflow та його activity можуть прочитати обидва:

| SDK | У workflow | В activity |
| --- | --- | --- |
| Go | `ctx.WorkflowID()`, `ctx.RunID()` | `worker.ActivityInfoFromContext(ctx)` `.WorkflowID`, `.RunID` |
| PHP | `$context->workflowId`, `$context->runId` | `$context->workflowId`, `$context->runId` |
| Python | `ctx.workflow_id`, `ctx.run_id` | `activity.context().info` `.workflow_id`, `.run_id` |
| Rust | `ctx.workflow_identity()?` `.workflow_id`, `.run_id` | `ctx.workflow_id()`, `ctx.run_id()` |
| TypeScript | `ctx.workflowId`, `ctx.runId` | `ctx.info.workflowId`, `ctx.info.runId` |

## Інші відмови {#what-the-server-records-and-refuses}

| Причина | Що робити |
| --- | --- |
| `workflow_id_reserved_in_namespace` | Ідентифікатор використовує інший namespace. Виберіть інший. |
| `task_queue_draining` | Усі worker-и цієї черги от-от зупиняться. Запустіть новий worker або спробуйте пізніше. |
| `payload_too_large` | Передайте ідентифікатор або посилання замість даних. Див. [Передавання даних](./passing-data.md). |
| Статус `422` | У відповіді названо поле з помилкою. |
