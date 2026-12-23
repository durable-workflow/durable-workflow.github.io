---
sidebar_position: 4
title: Передавання даних
description: Передавайте аргументи у workflow та activity й читайте результати, використовуючи спільний формат payload Avro, його обмеження розміру та знаючи, що не варто зберігати в історії.
tags:
  - authoring
  - payloads
keywords:
  - аргументи workflow
  - аргументи activity
  - payload durable workflow
---

import Tabs from '@theme/Tabs';
import TabItem from '@theme/TabItem';

# Передавання даних {#passing-data}

Workflow та activity отримують аргументи й повертають результати. Кожне
значення, що проходить через Server, наприклад аргументи запуску, аргументи й
результати activity, signal-и, query та update, є payload: SDK кодує його,
Server зберігає в історії, а інший worker будь-якою мовою декодує його.

## Що зберігає Server {#what-the-server-stores}

- **Один формат payload.** Payload — це обгортка
  `{"codec": "avro", "blob": "..."}` навколо одного значення спільної
  [схеми Avro Value](../polyglot/avro-value-protocol.md). Схема містить null,
  boolean, 64-бітне ціле число, double, байти, рядок, список і мапу з
  рядковими ключами. Вона розрізняє `7` і `7.0`, а також текст і байти в
  кожному SDK. Будь-який інший codec Server відхиляє з
  `unsupported_payload_codec`.
- **Аргументи позиційні.** Аргументи запуску та аргументи activity — це один
  закодований список. Кожен елемент передається у workflow або activity як
  окремий аргумент, по порядку. Результат — одне значення.
- **Жодних об'єктів мови.** Payload ніколи не містить серіалізованих об'єктів
  PHP, pickle-об'єктів Python, структур Go чи екземплярів класів JavaScript.
  SDK зіставляє власні типи зі спільними видами значень і навпаки.
- **Записується один раз.** Значення записується в історію, коли його вперше
  створено. Replay читає його з історії; він ніколи не звертається повторно до
  того, хто його створив.

Server типово обмежує розмір одного payload до 2 MiB
(`DW_V2_LIMIT_PAYLOAD_SIZE_BYTES`), а розмір одного запиту — до
`DW_MAX_PAYLOAD_BYTES`. Див. [Розмір payload](../constraints/structural-limits.md#payload-size).

## Передавання аргументів і читання результату {#pass-arguments-and-read-the-result}

Кожен приклад передає у workflow ідентифікатор замовлення й ідентифікатор
клієнта, передає їх далі в activity і читає результат workflow з клієнта.

<Tabs groupId="sdk-language">
<TabItem value="go" label="Go" default>

Workflow або activity у Go приймає одну структуру вхідних даних, яка
передається як один аргумент-мапа з ключами за її тегами `json`.

```go
package orders

import (
	"context"

	dw "go.durable-workflow.com/sdk"
	"go.durable-workflow.com/sdk/client"
	"go.durable-workflow.com/sdk/workflow"
)

type Greet struct {
	OrderID    string `json:"order_id"`
	CustomerID int64  `json:"customer_id"`
}

var (
	GreetCustomer = dw.Workflow[Greet, string]("orders.greet")
	BuildGreeting = dw.Activity[Greet, string]("orders.build-greeting")
)

func greetCustomer(ctx workflow.Context, input Greet) (string, error) {
	return workflow.CallActivity(ctx, BuildGreeting, input)
}

func StartGreeting(ctx context.Context, sdk *client.Client) (string, error) {
	handle, err := client.Start(ctx, sdk, GreetCustomer, client.StartOptions{
		WorkflowID: "greet-1042",
		TaskQueue:  "orders",
	}, Greet{OrderID: "1042", CustomerID: 7})
	if err != nil {
		return "", err
	}
	return handle.Result(ctx)
}
```

`sdk.StartNamed(ctx, name, options, arguments...)` передає позиційні
аргументи у workflow, написаний в іншому SDK. Зіставлення значень описано в
розділі [Пакети](https://go.durable-workflow.com/sdk/).

</TabItem>
<TabItem value="php" label="PHP">

```php
<?php

use DurableWorkflow\Attribute\Workflow;
use DurableWorkflow\Client;
use DurableWorkflow\Worker\WorkflowContext;

final class GreetWorkflow
{
    #[Workflow('orders.greet')]
    public function run(WorkflowContext $context, string $orderId, int $customerId): string
    {
        return $context->activity('orders.build-greeting', [$orderId, $customerId]);
    }
}

$client = new Client(
    baseUri: getenv('DURABLE_WORKFLOW_SERVER_URL'),
    token: getenv('DURABLE_WORKFLOW_AUTH_TOKEN'),
);

$handle = $client->startWorkflow(
    workflowType: 'orders.greet',
    workflowId: 'greet-1042',
    taskQueue: 'orders',
    input: ['1042', 7],
);

$greeting = $handle->result(timeoutSeconds: 30);
```

Рядок PHP — це текст. Обгортайте двійкові дані за допомогою
`AvroBinaryValue::fromBytes()`, а явну порожню мапу надсилайте через
`AvroMapValue::fromPairs([])`; див.
[протокол Avro Value](../polyglot/avro-value-protocol.md#value-policy).

</TabItem>
<TabItem value="python" label="Python">

```python
from durable_workflow import Client, workflow


@workflow.defn(name="orders.greet")
class GreetWorkflow:
    def run(self, ctx, order_id, customer_id):
        return (yield ctx.schedule_activity("orders.build-greeting", [order_id, customer_id]))


async def start_greeting(client: Client) -> str:
    handle = await client.start_workflow(
        workflow_type="orders.greet",
        task_queue="orders",
        workflow_id="greet-1042",
        input=["1042", 7],
    )
    return await handle.result(timeout=30.0)
```

Типи, які без втрат проходять туди й назад з іншими SDK, описано в розділі
[Payload codec](https://python.durable-workflow.com/guides/values/).

</TabItem>
<TabItem value="rust" label="Rust">

```rust
use durable_workflow::{json, Client, Value, Worker, WorkflowResultOptions};

pub fn register(worker: &mut Worker) {
    worker.register_workflow("orders.greet", |ctx, input| async move {
        // `input` is the argument list: ["1042", 7].
        ctx.activity("orders.build-greeting", input).await
    });
}

pub async fn start_greeting(client: &Client) -> durable_workflow::Result<Value> {
    let handle = client
        .start_workflow("orders.greet", "orders", "greet-1042", json!(["1042", 7]))
        .await?;
    handle.result(WorkflowResultOptions::default()).await
}
```

Кортеж, переданий у `ctx.activity_typed`, задає ті самі позиції; див.
[Позиційні аргументи activity](https://rust.durable-workflow.com/durable_workflow/guide/activities/index.html#more-than-one-argument)
і [Обгортка payload](https://rust.durable-workflow.com/durable_workflow/struct.PayloadEnvelope.html).

</TabItem>
<TabItem value="typescript" label="TypeScript">

```ts title="greet.ts"
import { Client } from '@durable-workflow/sdk/client';
import { defineActivity, defineWorkflow } from '@durable-workflow/sdk/workflow';

const buildGreeting = defineActivity<[orderId: string, customerId: number], string>('orders.build-greeting');

export const greet = defineWorkflow('orders.greet', async (ctx, orderId: string, customerId: number) => {
  return ctx.activity(buildGreeting, orderId, customerId);
});

export async function startGreeting(client: Client): Promise<string> {
  const handle = await client.start(greet, { workflowId: 'greet-1042', taskQueue: 'orders', args: ['1042', 7] });
  return handle.result();
}
```

`Date` та інші екземпляри класів відхиляються з `CodecError`; надсилайте дату
як рядок ISO 8601. Див. [Payload](../polyglot/typescript.md#payloads).

</TabItem>
</Tabs>

## Невеликі payload {#keep-payloads-small}

Передавайте невеликі значення. Замість того щоб передавати великий документ,
запишіть його в базу даних, кеш або об'єктне сховище й передайте його ключ чи
шлях. Activity, якій потрібні ці дані, прочитає їх за цим ключем.

Коли застосунку справді потрібно проносити через історію великі обсяги байтів,
наприклад документи, медіафайли чи експорти, увімкніть для namespace
[Зовнішнє сховище payload](../features/external-payload-storage.md). SDK
завантажує payload, що перевищують поріг namespace, і натомість записує в
історію посилання, яке можна перевірити, завдяки чому payload залишається в
межах [структурного обмеження `payload_size`](../constraints/structural-limits.md#payload-size).

## Передавайте ідентифікатори, а не записи {#pass-identifiers-not-records}

Передавайте ключ запису бази даних і завантажуйте запис усередині activity,
яка його використовує, а не в коді workflow. Для коду workflow виконується
replay, і запит, що виконується знову під час пізнішого replay, може
повернути інші рядки. Activity виконується один раз за спробу, і її результат
записується.

Якщо activity потрібні лише кілька полів, передавайте тільки ці значення.
Історія зберігає кожен аргумент і результат, і оператори можуть їх читати,
тому ніколи не передавайте облікові дані чи інші секрети. Щоб бізнес-значення
залишалися нечитабельними для Server, використовуйте
[захист payload](../polyglot/payload-protection.md).
