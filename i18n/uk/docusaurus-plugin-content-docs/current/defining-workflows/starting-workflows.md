---
sidebar_position: 3
title: Запуск workflow
description: Запускайте workflow на Durable Workflow Server з клієнта Go, PHP, Python, Rust або TypeScript, задаючи ідентифікатор workflow, task queue, аргументи, політику дублікатів, memo, search attributes і тайм-аути.
tags:
  - authoring
  - workflow-start
  - visibility
keywords:
  - запуск workflow
  - політика дублікатів workflow
  - параметри запуску durable workflow
---

import Tabs from '@theme/Tabs';
import TabItem from '@theme/TabItem';

# Запуск workflow {#starting-workflows}

Клієнт запускає workflow, просячи Server створити запуск зареєстрованого типу
workflow у task queue. Запуск повертається, щойно Server записав запуск. Він
не чекає на worker. Workflow виконує будь-який worker, що опитує цю чергу та
реєструє цей тип.

## Що Server записує та відхиляє {#what-the-server-records-and-refuses}

Запуск — це `POST /api/workflows` у
[control plane](../polyglot/server-api-reference.md#workflow-control-plane).
Коли запит прийнято, Server в одній транзакції:

- резервує ідентифікатор workflow у namespace або генерує його, якщо запит
  його не вказує;
- створює перший запуск з новим ідентифікатором запуску та статусом `pending`;
- записує команду запуску та події історії `StartAccepted` і
  `WorkflowStarted` з типом, task queue, закодованими аргументами, memo,
  search attributes і дедлайнами;
- створює перший workflow task у task queue.

Відповідь містить `workflow_id`, `run_id` і `outcome`: `started_new` або
`returned_existing_active`, коли політика дублікатів повернула вже відкритий
запуск.

Server відхиляє запуск і не створює запуску, коли:

| Відмова | Статус і `reason` |
| --- | --- |
| Ідентифікатор workflow уже використовується, і [політика дублікатів](#duplicate-policy) відхиляє запуск. | `409`, `instance_already_started`. Відмова також записується як подія `StartRejected` в наявному запуску. |
| Ідентифікатор workflow зарезервовано в іншому namespace. | `409`, `workflow_id_reserved_in_namespace` |
| Кожен активний worker у task queue перебуває в режимі drain. | `409`, `task_queue_draining` |
| Поле недійсне, наприклад ідентифікатор workflow, що порушує [правила для ідентифікаторів](./workflow-id.md#user-defined-instance-ids), невідома політика дублікатів або значення search attribute, яке не відповідає його зареєстрованому типу. | `422` з полями, що не пройшли перевірку |
| Тіло запиту більше за обмеження розміру payload. | `413`, `payload_too_large` |

## Політика дублікатів {#duplicate-policy}

`duplicate_policy` визначає, що відбувається, коли ідентифікатор workflow уже
використовується. Обидві політики створюють запуск, коли ідентифікатор вільний.

| Політика | Ідентифікатор має відкритий запуск | Запуск з цим ідентифікатором закрито |
| --- | --- | --- |
| `fail` (типово) | Відхилити запуск. | Відхилити запуск. |
| `use-existing` | Повернути відкритий запуск, не запускаючи іншого. Його початкові аргументи залишаються чинними. | Відхилити запуск. |

Жодна політика не відкриває закритий запуск повторно й не замінює запуск. Для
нового виконання використовуйте новий ідентифікатор workflow.

Server записує такий запуск у наявному запуску: відхилений — як
[`StartRejected`](../polyglot/history-events.md#startrejected), а той, на який
`use-existing` відповідає відкритим запуском, — як другий
[`StartAccepted`](../polyglot/history-events.md#startaccepted). Жодна з цих подій
не дає запуску workflow task.

:::note TypeScript SDK до версії 0.4.6

Оновіться до версії 0.4.7 або новішої. У версіях до 0.4.5 включно відхилений запуск
зупиняє вже відкритий: відтоді його workflow task завершуються помилкою. До
оновлення використовуйте `use-existing`: ця політика не відхиляє запуск, доки
попередній відкритий.

Після оновлення запуски, що зупинилися під час очікування, продовжуються самі.
Тим, чий workflow task виконувався, коли новий запуск було відхилено,
потрібен ще й `handle.repair()`.

:::

## Запуск workflow {#start-a-workflow}

Кожен приклад запускає `orders.process` з ідентифікатором workflow
`order-1042` у task queue `orders`, а потім чекає на результат.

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

`client.StartOptions` також приймає `RunTimeout` і `SearchAttributes`, а
`handle.StartOutcome` повідомляє, чи запуск створив run, чи повернув відкритий.
Відхилений запуск повертає `*client.Error`, чий `Code` — це `reason` від
Server. `sdk.StartNamed` запускає workflow за
назвою з позиційними аргументами. Див.
[Параметри запуску](../polyglot/go.md#start-options) у посібнику з Go SDK.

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

`startWorkflow()` також приймає `runTimeoutSeconds` і `searchAttributes`.
Відхилений запуск викидає `ServerException`, чий `reason` — це причина від
Server. Див. [Запуск і перегляд workflow](../polyglot/php.md#start-and-inspect-a-workflow).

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

`start_workflow()` також приймає `run_timeout_seconds` і `search_attributes`.
Відхилений запуск-дублікат викидає `WorkflowAlreadyStarted`. Див.
[Операції з workflow](../polyglot/python.md#workflow-operations).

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

`Client::start_workflow` запускає з типовою політикою Server `fail`, а
`start_workflow_with_options` додає тайм-аути виконання та запуску, memo
і search attributes. Видалення search attribute відхиляється ще до надсилання
запуску. Відхилений запуск повертає `Error::Http` зі статусом `409`. Див.
[Запуск із тайм-аутами workflow, які контролює Server](../polyglot/rust.md#start-with-server-enforced-workflow-timeouts).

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

`client.start()` приймає посилання `defineWorkflow` або назву типу, а також
`runTimeoutSeconds`, `businessKey` і `searchAttributes`. Відхилений запуск
викидає `ServerError`, чий `reason` — це причина від Server. Див.
[Запуск workflow за допомогою клієнта](../polyglot/typescript.md#client).

</TabItem>
</Tabs>

## Параметри запуску за SDK {#start-options-by-sdk}

| Поле запуску | Go | PHP | Python | Rust | TypeScript |
| --- | --- | --- | --- | --- | --- |
| `workflow_id`, `task_queue`, аргументи | Так | Так | Так | Так | Так |
| `duplicate_policy` | Так | Так | Так | Так | Так |
| `execution_timeout_seconds`, `run_timeout_seconds` | Так | Так | Так | Так | Так |
| `memo` | Так | Так | Так | Так | Так |
| `search_attributes` | Так | Так | Так | Так | Так |
| `business_key` | Ні | Ні | Ні | Ні | Так |

Клієнт кожного SDK вимагає ідентифікатор workflow. Прямий HTTP-клієнт може
його пропустити й прочитати згенерований ідентифікатор із відповіді. Як його
обрати, описано в [Ідентифікаторі workflow](./workflow-id.md), про аргументи —
у [Передаванні даних](./passing-data.md), а про відповідні поля — у
[Тайм-аутах](../features/timeouts.md), [Memo](../features/memo.md) і
[Search attributes](../features/search-attributes.md).

Щоб запустити workflow і доставити йому signal одним запитом, використовуйте
signal-with-start; див. [Signal](../features/signals.md).
