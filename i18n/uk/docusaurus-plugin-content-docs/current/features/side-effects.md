---
sidebar_position: 7
title: Side effects
description: Записуйте невелике недетерміноване значення один раз в історію workflow, щоб кожен replay бачив те саме значення, у Go, PHP, Python, Rust і TypeScript SDK.
tags:
  - side-effects
  - determinism
  - history
keywords:
  - side effect у workflow
  - недетерміноване значення
  - безпечне для replay випадкове значення
---

import Tabs from '@theme/Tabs';
import TabItem from '@theme/TabItem';

# Side effects {#side-effects}

Side effect виконує короткий фрагмент недетермінованого коду у workflow і
записує його результат в історію. Під час replay worker повертає записане
значення замість повторного виконання коду, тож workflow щоразу йде тією
самою гілкою. Використовуйте його для невеликих локальних значень:
випадкового токена, прочитаної локальної конфігурації або знімка поточного
часу.

## Що записує Server {#what-the-server-records}

Worker виконує callback і повертає команду `record_side_effect`, чий `result`
— це закодоване значення. Server записує подію `SideEffectRecorded` з
результатом і порядковим номером side effect у запуску. Значення
враховується в обмеженнях на payload, як і будь-який інший payload; див.
[Структурні обмеження](../constraints/structural-limits.md).

Callback виконується на worker під час workflow task. Доки Server не прийме
завершення цього task, нічого не записується. Якщо worker аварійно
завершиться або task зазнає невдачі раніше, наступна спроба знову виконає
callback і може отримати інше значення. Щойно подію записано, кожен replay,
query і валідатор update читають її й ніколи не виконують callback.

## Запис side effect {#record-a-side-effect}

Кожен приклад один раз читає регіон оформлення замовлення для розгортання,
коли запуск уперше доходить до цієї точки, і передає його в activity.
Пізніша зміна середовища не змінює регіон у запусках, які вже його записали.

<Tabs groupId="sdk-language">
<TabItem value="go" label="Go" default>

```go
package checkout

import (
	"os"

	dw "go.durable-workflow.com/sdk"
	"go.durable-workflow.com/sdk/workflow"
)

type Checkout struct {
	OrderID string
	Region  string
}

var Submit = dw.Activity[Checkout, string]("checkout.submit")

func checkout(ctx workflow.Context, input Checkout) (string, error) {
	region, err := workflow.SideEffect(ctx, func() (string, error) {
		return os.Getenv("CHECKOUT_REGION"), nil
	})
	if err != nil {
		return "", err
	}
	input.Region = region
	return workflow.CallActivity(ctx, Submit, input)
}
```

Для випадкових значень `workflow.RandomInt64` і `workflow.RandomUUID`
записують side effect за вас.

</TabItem>
<TabItem value="php" label="PHP">

```php
<?php

use DurableWorkflow\Attribute\Workflow;
use DurableWorkflow\Worker\WorkflowContext;

final class CheckoutWorkflow
{
    #[Workflow('checkout.run')]
    public function run(WorkflowContext $context, string $orderId): string
    {
        $region = $context->sideEffect(
            static fn (): string => (string) getenv('CHECKOUT_REGION'),
        );

        return $context->activity('checkout.submit', [$orderId, $region]);
    }
}
```

</TabItem>
<TabItem value="python" label="Python">

```python
import os

from durable_workflow import workflow


@workflow.defn(name="checkout.run")
class Checkout:
    def run(self, ctx, order_id):
        region = yield ctx.side_effect(lambda: os.environ.get("CHECKOUT_REGION", ""))
        return (yield ctx.schedule_activity("checkout.submit", [order_id, region]))
```

Для випадкових значень `ctx.random()`, `ctx.uuid4()` і `ctx.uuid7()`
ініціалізуються від запуску й не потребують side effect.

</TabItem>
<TabItem value="rust" label="Rust">

```rust
use durable_workflow::{json, Worker};

pub fn register(worker: &mut Worker) {
    worker.register_workflow("checkout.run", |ctx, input| async move {
        let order_id = input.get(0).cloned().unwrap_or_default();
        let region: String =
            ctx.side_effect(|| std::env::var("CHECKOUT_REGION").unwrap_or_default())?;
        ctx.activity("checkout.submit", json!([order_id, region])).await
    });
}
```

`ctx.uuid_v4()` записує UUID як side effect за вас.

</TabItem>
<TabItem value="typescript" label="TypeScript">

```ts title="checkout.ts"
import { defineActivity, defineWorkflow } from '@durable-workflow/sdk/workflow';

const submit = defineActivity<[orderId: string, region: string], string>('checkout.submit');

export const checkout = defineWorkflow('checkout.run', async (ctx, orderId: string) => {
  const region = await ctx.sideEffect(() => process.env['CHECKOUT_REGION'] ?? '');
  return await ctx.activity(submit, orderId, region);
});
```

Callback має повертати своє значення синхронно.

</TabItem>
</Tabs>

## Коли натомість використовувати activity {#when-to-use-an-activity}

Side effect не має політики повторних спроб, тайм-ауту й heartbeat, і він
утримує workflow task, поки виконується. Використовуйте
[activity](../defining-workflows/activities.md) для всього, що може зазнати
невдачі або потребує часу:

| Робота | Що використовувати |
| --- | --- |
| Згенерувати випадковий токен або ідентифікатор | Side effect або допоміжну функцію SDK для випадкових значень |
| Прочитати локальну конфігурацію в момент ухвалення рішення | Side effect |
| Викликати зовнішній API | Activity |
| Записати в базу даних або надіслати повідомлення | Activity |
| Обчислити щось повільне або таке, що може кинути виняток | Activity |

## Правила для side effects {#side-effect-rules}

- **Жодних зовнішніх записів.** Callback може виконатися більше одного разу,
  перш ніж його результат буде записано, тож він не повинен нічого змінювати
  за межами workflow.
- **Жодних durable викликів.** Не запускайте всередині callback activity,
  timer-и, дочірні workflow чи очікування.
- **Невеликі значення.** Результат зберігається в історії й читається під час
  кожного replay.
- **Навмисно заморожене значення.** Записане значення ніколи не змінюється для
  цього запуску. Щоб стежити за значенням, яке змінюється протягом життя
  запуску, використовуйте signal або activity.

[Обмеження workflow](../constraints/workflow-constraints.md) перелічує
безпечні для replay допоміжні засоби кожного SDK для часу, випадкових значень
та ідентифікаторів.
