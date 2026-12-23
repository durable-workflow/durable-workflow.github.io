---
sidebar_position: 11
title: Memo
description: Додавайте до запуску workflow на Durable Workflow Server memo з неіндексованими значеннями, задавайте його під час запуску або з коду workflow і читайте його в Go, PHP, Python, Rust і TypeScript.
tags:
  - visibility
  - memo
keywords:
  - memo workflow
  - метадані workflow
  - upsert memo
---

import Tabs from '@theme/Tabs';
import TabItem from '@theme/TabItem';

# Memo {#memo}

Memo — це мапа значень, прикріплена до запуску workflow. Server зберігає його
й повертає під час опису workflow, але не індексує. Використовуйте memo для
контексту, який читають люди та інструменти, як-от звідки надійшло замовлення
чи на якому воно етапі. Для значень, за якими ви фільтруєте списки workflow,
використовуйте [search attributes](./search-attributes.md).

Значення memo, як і search attributes, бачить кожен, хто може описувати
workflow у namespace. Не розміщуйте в них секрети чи токени. Також не
ухвалюйте рішень у workflow на основі значень memo; передавайте такі дані як
вхідні або читайте їх в activity.

## Що Server записує та відхиляє {#what-the-server-records-and-refuses}

Клієнт може передати memo разом із запитом на запуск. Код workflow змінює
його командою upsert, яку worker надсилає разом з іншими командами task.
Server об'єднує кожен upsert з memo запуску:

- Ключ зі значенням задає цей ключ.
- Ключ із `null` видаляє його.
- Ключі, яких upsert не називає, залишаються без змін.

Кожен upsert записує подію `MemoUpserted` із записами, які він змінив. Replay
читає записану подію й нічого не надсилає повторно. Опис workflow повертає
об'єднану мапу як `memo`. Значенням memo може бути будь-яке значення payload,
зокрема вкладені мапи та списки.

Перед будь-яким записом Server перевіряє memo, який залишився б у запуску
після цього запису:

| Правило | Відмова |
| --- | --- |
| Ключі мають довжину від 1 до 64 символів із літер, цифр, `_`, `.`, `:` або `-` і не є числом, як-от `42`. Правило застосовується до ключів верхнього рівня. | `422`, `workflow_memo_validation_failed` |
| Щонайбільше 100 ключів, кожне значення до 10 240 байтів у закодованому вигляді та 65 536 байтів загалом. | `422`, `workflow_memo_validation_failed` |
| Закодована мапа не більша за обмеження `memo_size` Server. | `422`, `structural_limit_exceeded`, `limit_kind: "memo_size"` |

Відхилений запуск нічого не записує. Через відхилений upsert Server відхиляє
завершення workflow task, яке його містить, тож жодна з команд цього task не
записується, і запуск залишається там, де був, доки worker не надішле дійсне
завершення. Див. [Розмір memo](../constraints/structural-limits.md#memo-size).

Коли запуск продовжується як новий, новий запуск стартує з memo старого
запуску. Дочірній workflow стартує з memo та search attributes свого
батьківського workflow, а повторна спроба дочірнього workflow їх зберігає.
Див. [Search attributes і memo](./child-workflows.md#child-metadata-inheritance).

## Задавання та читання memo {#set-and-read-a-memo}

Кожен приклад запускає `orders.process` з memo `source`, де SDK це дозволяє,
змінює memo з коду workflow до й після списання коштів і читає його.

<Tabs groupId="sdk-language">
<TabItem value="go" label="Go" default>

```go
package orders

import (
	"context"
	"fmt"

	dw "go.durable-workflow.com/sdk"
	"go.durable-workflow.com/sdk/client"
	"go.durable-workflow.com/sdk/workflow"
)

type Order struct {
	ID string
}

var (
	ProcessOrder = dw.Workflow[Order, string]("orders.process")
	Charge       = dw.Activity[Order, string]("orders.charge")
)

func processOrder(ctx workflow.Context, order Order) (string, error) {
	lines := []map[string]any{{"sku": "sku-1", "quantity": 2}}
	if err := workflow.UpsertMemo(ctx, map[string]any{"stage": "charging", "lines": lines}); err != nil {
		return "", err
	}
	receipt, err := workflow.CallActivity(ctx, Charge, order)
	if err != nil {
		return "", err
	}
	// A nil value removes the key; other keys stay as they are.
	if err := workflow.UpsertMemo(ctx, map[string]any{"stage": "charged", "lines": nil}); err != nil {
		return "", err
	}
	return receipt, nil
}

func StartOrder(ctx context.Context, sdk *client.Client) error {
	handle, err := client.Start(ctx, sdk, ProcessOrder, client.StartOptions{
		WorkflowID: "order-1042",
		TaskQueue:  "orders",
		Memo:       map[string]any{"source": "checkout"},
	}, Order{ID: "1042"})
	if err != nil {
		return err
	}
	description, err := handle.Describe(ctx)
	if err != nil {
		return err
	}
	fmt.Println(description.Memo())
	return nil
}
```

`client.StartOptions.Memo` задає memo під час запуску, а розклад, створений із
`client.ScheduleOptions.Memo`, копіює свій memo в кожен запуск, який він
стартує. `workflow.UpsertMemo` входить до завершення workflow task, а replay
завершується невдачею з `memo_update_mismatch`, коли код виконує upsert іншого
memo. `description.Memo()` повертає об’єднаний memo. Див. [Memo і search
attributes](https://go.durable-workflow.com/sdk/workflow/#UpsertMemo) у
документації Go.

</TabItem>
<TabItem value="php" label="PHP">

```php
<?php

use DurableWorkflow\Attribute\Workflow;
use DurableWorkflow\Client;
use DurableWorkflow\Worker\WorkflowContext;

final class OrderWorkflow
{
    #[Workflow('orders.process')]
    public function run(WorkflowContext $context, string $orderId): string
    {
        $context->upsertMemo(['stage' => 'charging', 'lines' => [['sku' => 'sku-1', 'quantity' => 2]]]);
        $receipt = $context->activity('orders.charge', [$orderId]);
        // A null value removes the key; other keys stay as they are.
        $context->upsertMemo(['stage' => 'charged', 'lines' => null]);

        return $receipt;
    }
}

$client = new Client(
    baseUri: getenv('DURABLE_WORKFLOW_SERVER_URL'),
    token: getenv('DURABLE_WORKFLOW_AUTH_TOKEN'),
);

$client->startWorkflow(
    workflowType: 'orders.process',
    workflowId: 'order-1042',
    taskQueue: 'orders',
    input: ['1042'],
    memo: ['source' => 'checkout'],
);
$memo = $client->describeWorkflow('order-1042')->memo;
```

`describeWorkflow()` повертає об'єднаний memo. Див. [Що може клієнт](https://php.durable-workflow.com/getting-started/client-setup/#what-the-client-can-do)
у документації PHP.

</TabItem>
<TabItem value="python" label="Python">

```python
from durable_workflow import Client, workflow


@workflow.defn(name="orders.process")
class OrderProcess:
    def run(self, ctx: workflow.WorkflowContext, order_id: str):
        yield ctx.upsert_memo({"stage": "charging", "lines": [{"sku": "sku-1", "quantity": 2}]})
        receipt = yield ctx.schedule_activity("orders.charge", [order_id])
        # A None value removes the key; other keys stay as they are.
        yield ctx.upsert_memo({"stage": "charged", "lines": None})
        return receipt


async def main(client: Client) -> None:
    await client.start_workflow(
        workflow_type="orders.process",
        task_queue="orders",
        workflow_id="order-1042",
        input=["1042"],
        memo={"source": "checkout"},
    )
    description = await client.describe_workflow("order-1042")
    print(description.memo)
```

`ctx.upsert_memo()` — це команда, яку код workflow передає через `yield`.
Інші команди workflow описано в розділі
[Signal-и, query та update](../polyglot/python.md#signals-queries-and-updates)
посібника з Python SDK.

</TabItem>
<TabItem value="rust" label="Rust">

```rust
use durable_workflow::{json, Client, Worker};

fn register(worker: &mut Worker) {
    worker.register_workflow("orders.process", |ctx, input| async move {
        ctx.upsert_memo(json!({"stage": "charging", "lines": [{"sku": "sku-1", "quantity": 2}]}))?;
        let receipt = ctx.activity("orders.charge", input).await?;
        // A null value removes the key; other keys stay as they are.
        ctx.upsert_memo(json!({"stage": "charged", "lines": null}))?;
        Ok(receipt)
    });
}

async fn read_memo(client: &Client) -> durable_workflow::Result<()> {
    let description = client.describe_workflow("order-1042").await?;
    println!("{:?}", description.raw.get("memo"));
    Ok(())
}
```

`WorkflowStartOptions::memo(key, value)` задає запис memo під час запуску через
`start_workflow_with_options` або signal-with-start. Опис workflow містить memo
у своїх сирих (raw) полях. Див. [Списки workflow та повна історія
запуску](https://rust.durable-workflow.com/durable_workflow/guide/operations/index.html#find-runs-and-read-their-history)
у документації Rust.

</TabItem>
<TabItem value="typescript" label="TypeScript">

```ts title="memo.ts"
import { Client } from '@durable-workflow/sdk/client';
import { defineActivity, defineWorkflow } from '@durable-workflow/sdk/workflow';

export const charge = defineActivity<[orderId: string], string>('orders.charge');

export const processOrder = defineWorkflow('orders.process', async (ctx, orderId: string) => {
  ctx.upsertMemo({ stage: 'charging', lines: [{ sku: 'sku-1', quantity: 2 }] });
  const receipt = await ctx.activity(charge, orderId);
  // A null value removes the key; other keys stay as they are.
  ctx.upsertMemo({ stage: 'charged', lines: null });
  return receipt;
});

const client = new Client({
  endpoint: process.env.DURABLE_WORKFLOW_SERVER_URL ?? 'http://localhost:8080',
  token: process.env.DURABLE_WORKFLOW_AUTH_TOKEN,
});
const handle = await client.start(processOrder, {
  workflowId: 'order-1042',
  taskQueue: 'orders',
  args: ['1042'],
  memo: { source: 'checkout' },
});
console.log((await handle.describe()).raw['memo']);
```

Опис workflow містить memo у своїх сирих (raw) полях. Див.
[Побічні ефекти, версіонування та метадані](../polyglot/typescript.md#versioning)
у посібнику з TypeScript SDK.

</TabItem>
</Tabs>

## Підтримка memo за SDK {#memo-support-by-sdk}

| Операція | Go | PHP | Python | Rust | TypeScript |
| --- | --- | --- | --- | --- | --- |
| Задавання під час запуску | Так | Так | Так | Так | Так |
| Upsert з коду workflow | Так | Так | Так | Так | Так |
| Читання з опису | `Memo()` | `memo` | `memo` | Сирі поля | Сирі поля |

## Memo і search attributes {#memo-vs-search-attributes}

| | Memo | Search attributes |
| --- | --- | --- |
| Значення | Будь-яке значення payload, зокрема вкладені мапи | Типізовані скаляри та списки keyword |
| Індексуються для фільтрів списків | Ні | Так, якщо зареєстровані |
| Обмеження | 100 ключів, 10 240 байтів на значення, 65 536 байтів загалом | 100 атрибутів, 65 536 байтів загалом |
| Історія | `MemoUpserted` на кожен upsert | `SearchAttributesUpserted` на кожен upsert |

Кожен upsert додає подію історії, тож upsert у циклі збільшує історію.
Виконуйте upsert, коли значення змінюється, а не на кожній ітерації.
