---
sidebar_position: 12
title: Скасування workflow
description: Зупиніть запущений workflow одразу або дайте йому спершу виконати очищення, а також скасуйте лише його частину, у Go, PHP, Python, Rust і TypeScript.
tags:
  - cancellation
  - cleanup
  - cancellation-scopes
keywords:
  - скасувати workflow
  - примусово завершити workflow
  - запит на скасування
  - область скасування
  - очищення
---

import Tabs from '@theme/Tabs';
import TabItem from '@theme/TabItem';

# Скасування workflow {#cancel-and-terminate}

| Ви хочете | Використовуйте | Код workflow |
| --- | --- | --- |
| Дати йому відкотити зроблене, а потім зупинитися | [Запит на скасування](#request-cancellation) | Отримує помилку й може виконати очищення |
| Зупинити його зараз | [Скасування або примусове завершення](#cancel-or-terminate) | Більше не виконується |
| Зупинити одну частину й продовжити | [Область скасування](#cancellation-scopes) | Продовжується після області |

У кожному з цих випадків activity, яка вже виконується, дізнається про це під
час наступного [heartbeat](./heartbeats.md). Те, що вона зробила в іншій
системі, залишається зробленим.

## Запит на скасування {#request-cancellation}

| SDK | Запит від клієнта |
| --- | --- |
| Go | `handle.RequestCancellation(ctx, client.CancellationOptions{Reason: "...", CleanupTimeout: 5 * time.Minute})` |
| PHP | `$client->workflowHandle($id)->requestCancellation('...', 300)` |
| Python | `await client.get_workflow_handle(id).request_cancellation(reason="...", cleanup_timeout_seconds=300)` |
| Rust | `client.request_workflow_cancellation(id, CooperativeCancellationOptions::new().reason("...").cleanup_timeout_seconds(300))` |
| TypeScript | `await client.handle(id).requestCancellation('...', { cleanupTimeoutSeconds: 300 })` |

Workflow отримує запит як помилку на кроці, на який він чекає. Перехопіть її,
виконайте очищення й викиньте її знову. Кожен приклад звільняє зарезервований
товар, коли доставку скасовано:

<Tabs groupId="sdk-language">
<TabItem value="go" label="Go" default>

```go
package shipping

import (
	"errors"

	dw "go.durable-workflow.com/sdk"
	"go.durable-workflow.com/sdk/workflow"
)

type Order struct {
	ID string
}

var (
	ShipOrder    = dw.Activity[Order, string]("orders.ship")
	ReleaseStock = dw.Activity[Order, string]("inventory.release")
)

func shipOrder(ctx workflow.Context, order Order) (string, error) {
	result, err := workflow.CallActivity(ctx, ShipOrder, order)
	var cancelled *workflow.CancellationError
	if errors.As(err, &cancelled) {
		if _, cleanupErr := workflow.CallActivity(ctx, ReleaseStock, order); cleanupErr != nil {
			return "", cleanupErr
		}
		return "", err
	}
	return result, err
}
```

</TabItem>
<TabItem value="php" label="PHP">

```php
<?php

use DurableWorkflow\Attribute\Workflow;
use DurableWorkflow\Exception\WorkflowCancelled;
use DurableWorkflow\Worker\WorkflowContext;

final class ShipOrderWorkflow
{
    #[Workflow('orders.ship-order')]
    public function run(WorkflowContext $context, string $orderId): string
    {
        try {
            return $context->activity('orders.ship', [$orderId]);
        } catch (WorkflowCancelled $request) {
            $context->cancellationShield(
                static fn () => $context->activity('inventory.release', [$orderId]),
            );

            throw $request;
        }
    }
}
```

</TabItem>
<TabItem value="python" label="Python">

```python
from durable_workflow import workflow
from durable_workflow.errors import WorkflowCancelled


@workflow.defn(name="orders.ship-order")
class ShipOrder:
    def run(self, ctx, order_id):
        try:
            return (yield ctx.schedule_activity("orders.ship", [order_id]))
        except WorkflowCancelled:
            with ctx.cancellation_shield():
                yield ctx.schedule_activity("inventory.release", [order_id])
            raise
```

</TabItem>
<TabItem value="rust" label="Rust">

```rust
use durable_workflow::{json, Error, Worker};

pub fn register(worker: &mut Worker) {
    worker.register_workflow("orders.ship-order", |ctx, input| async move {
        let order_id = input.get(0).cloned().unwrap_or_default();
        match ctx.activity("orders.ship", json!([order_id.clone()])).await {
            Err(Error::CooperativeCancellationRequested(request)) => {
                let _shield = ctx.cancellation_shield()?;
                ctx.activity("inventory.release", json!([order_id])).await?;
                Err(Error::CooperativeCancellationRequested(request))
            }
            other => other,
        }
    });
}
```

</TabItem>
<TabItem value="typescript" label="TypeScript">

```ts title="ship-order.ts"
import { CancelledError, defineActivity, defineWorkflow } from '@durable-workflow/sdk/workflow';

const ship = defineActivity<[orderId: string], string>('orders.ship');
const releaseStock = defineActivity<[orderId: string], string>('inventory.release');

export const shipOrder = defineWorkflow('orders.ship-order', async (ctx, orderId: string) => {
  try {
    return await ctx.activity(ship, orderId);
  } catch (error) {
    if (error instanceof CancelledError) {
      await ctx.activity(releaseStock, orderId);
    }
    throw error;
  }
});
```

</TabItem>
</Tabs>

Після цього workflow завершується як `cancelled`, хоч би що повернуло очищення.

**Увімкніть це у worker-ах.** Worker-и на Go і TypeScript завжди це вміють.
Іншим потрібне налаштування:

| SDK | Налаштування |
| --- | --- |
| PHP | `enableCooperativeCancellation: true` для worker. Запустіть щонайменше два процеси worker, бо один процес виконує лише один task за раз. |
| Python | `capabilities=["cooperative_cancellation"]` для worker |
| Rust | `.cooperative_cancellation(true)` на worker |

### Що може робити очищення {#cleanup-steps}

- **Воно має обмеження часу,** 10 хвилин, якщо не задати інше, і щонайбільше
  годину. Коли час вийшов, Server завершує workflow. Повторний запит його не
  продовжує.
- **Воно може використовувати** activity, локальні activity, timer, side effect,
  memo, search attributes, маркери версій і signal до інших workflow.
- **Воно не може використовувати** новий дочірній workflow, паралельну групу чи
  перегони, очікування signal або умови та нову область. Server відхиляє такий
  крок, і решта очищення втрачається. Якщо вашому очищенню потрібне щось із
  цього, помістіть роботу в область і скасуйте натомість цю область.

[Saga](./sagas.md) сама виконує свої кроки компенсації саме так.

### Що відбувається з activity, яка виконується {#activity-policies}

Кожна activity має у своїх параметрах політику скасування:

| Політика | Activity | Workflow |
| --- | --- | --- |
| `try_cancel` (типово) | Отримує прохання зупинитися | Одразу починає очищення |
| `wait_cancellation_completed` | Отримує прохання зупинитися | Чекає, доки activity зупиниться, а потім починає очищення |
| `abandon` | Продовжується | Одразу починає очищення |

Використовуйте `wait_cancellation_completed`, лише коли кооперативне скасування
ввімкнено на кожному worker, що виконує цю activity. Інакше ніхто не підтвердить
зупинку, і очищення буде втрачено. Дочірні workflow мають [власні
політики](./child-workflows.md#child-cancellation-policy).

:::caution Перегони з очікуванням усередині

Workflow, який чекає на групу або перегони з умовою, signal чи дочірнім workflow
усередині, не отримує запиту. Коли час вийде, Server завершить його без
очищення.

Щоб чекати на умову з терміном, задайте умові
[обмеження часу](./condition-waits.md#wait-with-a-time-limit), а не влаштовуйте їй перегони з
timer. Тоді запит надійде.

Замість групи умов чекайте на одну умову, яка перевіряє їх усі. Будь-які інші перегони потребують
області навколо них і очищення під щитом, як у [прикладі нижче](#cleanup-around-scope). Це працює в PHP
і Python, а в TypeScript — без дочірніх workflow. У Rust перегони з умовою можуть це лише доти, доки
workflow не отримає signal. У Go перегони всередині області неможливі.

:::

## Негайне скасування або примусове завершення {#cancel-or-terminate}

Обидва способи негайно завершують workflow разом із його відкритими activity і
timer. Його код більше не виконується, ні `finally`, ні кроки компенсації.
Різниця лише у статусі: `cancelled` або `terminated`.

<Tabs groupId="sdk-language">
<TabItem value="go" label="Go" default>

```go
package orders

import (
	"context"

	"go.durable-workflow.com/sdk/client"
)

func stopOrder(ctx context.Context, c *client.Client) error {
	handle, err := client.SelectWorkflow[any](ctx, c, "order-42")
	if err != nil {
		return err
	}
	_, err = handle.Cancel(ctx, client.CancelOptions{Reason: "Customer withdrew the order"})
	// or: _, err = handle.Terminate(ctx, client.TerminationOptions{Reason: "Duplicate order"})
	return err
}
```

</TabItem>
<TabItem value="php" label="PHP">

```php
<?php

use DurableWorkflow\Client;

function stopOrder(Client $client): void
{
    $handle = $client->workflowHandle('order-42');

    $handle->cancel('Customer withdrew the order');
    // or: $handle->terminate('Duplicate order');
}
```

</TabItem>
<TabItem value="python" label="Python">

```python
from durable_workflow import Client


async def stop_order(client: Client) -> None:
    handle = client.get_workflow_handle("order-42")
    await handle.cancel(reason="Customer withdrew the order")
    # or: await handle.terminate(reason="Duplicate order")
```

</TabItem>
<TabItem value="rust" label="Rust">

```rust
use durable_workflow::{Client, Result, WorkflowCommandOptions};

pub async fn stop_order(client: &Client) -> Result<()> {
    client
        .cancel_workflow(
            "order-42",
            WorkflowCommandOptions::new().reason("Customer withdrew the order"),
        )
        .await?;
    // or: client.terminate_workflow("order-42", WorkflowCommandOptions::new().reason("Duplicate order"))
    Ok(())
}
```

</TabItem>
<TabItem value="typescript" label="TypeScript">

```ts title="stop-order.ts"
import { Client } from '@durable-workflow/sdk/client';

export async function stopOrder(client: Client): Promise<void> {
  const handle = client.handle('order-42');
  await handle.cancel('Customer withdrew the order');
  // or: await handle.terminate('Duplicate order');
}
```

</TabItem>
</Tabs>

CLI має `dw workflow:cancel` і `dw workflow:terminate`, а Waterline має кнопки
для обох дій. Вкажіть причину. Її видно в історії.

Workflow, який уже завершився, відповідає `run_not_active`. Що станеться з його
дочірніми workflow, залежить від їхньої [політики закриття батьківського
workflow](./child-workflows.md#parent-close-policy).

## Скасування лише частини {#cancellation-scopes}

Область об'єднує кроки, які можна скасувати разом, поки workflow триває далі.
Так можна сказати «зупини доставку, але заверши замовлення».

| | Відкрити область | Скасувати її |
| --- | --- | --- |
| Go | `workflow.WithCancellationScope(ctx, opts, body)` | `scope.Cancel(ctx, workflow.ScopeCancelOptions{Reason: reason})` |
| PHP | `$context->cancellationScope($body)` | `$scope->cancel($reason)` |
| Python | `yield from ctx.cancellation_scope(body)` | `yield scope.cancel(reason)` |
| Rust | `ctx.cancellation_scope(false, body)` | `scope.cancel(Some(reason))?` |
| TypeScript | `ctx.cancellationScope(body)` | `scope.cancel(reason)` |

- Крок, на який workflow чекає в області, отримує скасування як помилку.
  Перехопіть її за межами області й продовжуйте.
- Не починайте нових кроків у скасованій області. Очищення виконуйте після неї.
- Скасована область має 30 секунд, щоб завершитися. Якщо ваші worker-и можуть
  бути недоступні довше, передайте `cancel` довший час на очищення. Коли він
  мине, workflow застрягне.
- Скасування області скасовує й області всередині неї, крім захищених.
- Обробник update може скасувати область, у якій чекає workflow.

**Перш ніж використовувати області,** увімкніть кооперативне скасування на
кожному worker цієї task queue, як описано вище. Worker, що не вміє виконувати
області, завершує task невдачею, і workflow чекає на той, що вміє.

### Коли весь workflow скасовано всередині області {#cleanup-around-scope}

Тоді надходять дві помилки: одна на кроці в області, друга на наступному кроці
після неї. Якщо цього не врахувати, друга перерве ваше очищення ще до його
початку. Її стримує щит:

<Tabs groupId="sdk-language">
<TabItem value="go" label="Go" default>

```go
package shipping

import (
	"errors"

	dw "go.durable-workflow.com/sdk"
	"go.durable-workflow.com/sdk/workflow"
)

type Order struct {
	ID string
}

var (
	ShipOrder    = dw.Activity[Order, string]("orders.ship")
	ReleaseStock = dw.Activity[Order, string]("inventory.release")
)

func shipOrder(ctx workflow.Context, order Order) (string, error) {
	var shipment string
	err := workflow.WithCancellationScope(ctx, workflow.CancellationScopeOptions{}, func(ctx workflow.Context, _ *workflow.CancellationScope) error {
		var err error
		shipment, err = workflow.CallActivity(ctx, ShipOrder, order)
		return err
	})
	var cancelled *workflow.CancellationError
	if errors.As(err, &cancelled) {
		_, cleanupErr := workflow.CallActivity(ctx, ReleaseStock, order)
		var second *workflow.CancellationError
		if errors.As(cleanupErr, &second) && second.ScopeID == "" {
			// The run's own cancellation arrived before the call started. Make it again.
			_, cleanupErr = workflow.CallActivity(ctx, ReleaseStock, order)
		}
		return "", errors.Join(err, cleanupErr)
	}
	return shipment, err
}
```

</TabItem>
<TabItem value="php" label="PHP">

```php
<?php

use DurableWorkflow\Attribute\Workflow;
use DurableWorkflow\Exception\WorkflowCancelled;
use DurableWorkflow\Worker\WorkflowContext;

final class ShipOrderWorkflow
{
    #[Workflow('orders.ship-order')]
    public function run(WorkflowContext $context, string $orderId): string
    {
        try {
            return $context->cancellationScope(
                static fn (): string => $context->activity('orders.ship', [$orderId]),
            );
        } catch (WorkflowCancelled $request) {
            $context->cancellationShield(
                static fn () => $context->activity('inventory.release', [$orderId]),
            );

            throw $request;
        }
    }
}
```

</TabItem>
<TabItem value="python" label="Python">

```python
from durable_workflow import workflow
from durable_workflow.errors import WorkflowCancelled


@workflow.defn(name="orders.ship-order")
class ShipOrder:
    def run(self, ctx, order_id):
        def ship():
            return (yield ctx.schedule_activity("orders.ship", [order_id]))

        try:
            return (yield from ctx.cancellation_scope(ship))
        except WorkflowCancelled:
            with ctx.cancellation_shield():
                yield ctx.schedule_activity("inventory.release", [order_id])
            raise
```

</TabItem>
<TabItem value="rust" label="Rust">

```rust
use durable_workflow::{json, Error, Worker};

pub fn register(worker: &mut Worker) {
    worker.register_workflow("orders.ship-order", |ctx, input| async move {
        let order_id = input.get(0).cloned().unwrap_or_default();
        let shipped = ctx
            .cancellation_scope(false, |scope| {
                let order_id = order_id.clone();
                async move { scope.activity("orders.ship", json!([order_id])).await }
            })
            .await;
        match shipped {
            Err(error @ Error::CancellationScopeRequested(_)) => {
                let _shield = ctx.cancellation_shield()?;
                ctx.activity("inventory.release", json!([order_id])).await?;
                Err(error)
            }
            other => other,
        }
    });
}
```

</TabItem>
<TabItem value="typescript" label="TypeScript">

```ts title="ship-order-scope.ts"
import { CancelledError, defineActivity, defineWorkflow } from '@durable-workflow/sdk/workflow';

const ship = defineActivity<[orderId: string], string>('orders.ship');
const releaseStock = defineActivity<[orderId: string], string>('inventory.release');

export const shipOrder = defineWorkflow('orders.ship-order', async (ctx, orderId: string) => {
  try {
    return await ctx.cancellationScope((scope) => scope.activity(ship, orderId));
  } catch (error) {
    if (error instanceof CancelledError) {
      await ctx.cancellationShield(() => ctx.activity(releaseStock, orderId));
    }
    throw error;
  }
});
```

</TabItem>
</Tabs>

Go не має для цього щита. У прикладі виклик очищення повторюється, якщо перший
було перервано.

## Перегляд скасованого workflow {#status-and-history}

`dw debug workflow <workflow-id>` і Waterline показують, що було скасовано, які
activity це підтвердили та чим закінчилося очищення. В історії шукайте
`CooperativeCancellationRequested` і `CooperativeCancellationDelivered`. Якщо
другої події немає, очищення не виконувалося.
