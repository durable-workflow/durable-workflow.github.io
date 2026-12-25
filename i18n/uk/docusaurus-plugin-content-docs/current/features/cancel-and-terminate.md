---
sidebar_position: 12
title: Скасування workflow
description: Дайте запущеному workflow виконати очищення й зупинитися, закрийте його одразу або скасуйте лише його частину, у Go, PHP, Python, Rust і TypeScript.
tags:
  - cancellation
  - cleanup
  - cancellation-scopes
keywords:
  - скасувати workflow
  - примусово завершити workflow
  - область скасування
  - очищення
---

import Tabs from '@theme/Tabs';
import TabItem from '@theme/TabItem';

# Скасування workflow {#cancel-and-terminate}

| Ви хочете | Використовуйте | Код workflow |
| --- | --- | --- |
| Дати йому відкотити зроблене, а потім зупинитися | [Скасування](#cancel) | Отримує помилку й може виконати очищення |
| Зупинити його зараз | [Примусове завершення](#terminate) | Більше не виконується |
| Зупинити одну частину й продовжити | [Область скасування](#cancellation-scopes) | Продовжується після області |

У кожному з цих випадків activity, яка вже виконується, дізнається про це під
час наступного [heartbeat](./heartbeats.md). Те, що вона зробила в іншій
системі, залишається зробленим.

## Скасування {#cancel}

| | Скасувати workflow |
| --- | --- |
| Go | `handle.Cancel(ctx, client.CancelOptions{Reason: "...", CleanupTimeout: 5 * time.Minute})` |
| PHP | `$client->workflowHandle($id)->cancel('...', 300)` |
| Python | `await client.get_workflow_handle(id).cancel(reason="...", cleanup_timeout_seconds=300)` |
| Rust | `handle.cancel(CancelOptions::new().reason("...").cleanup_timeout(Duration::from_secs(300))).await?` |
| TypeScript | `await client.handle(id).cancel('...', { cleanupTimeoutSeconds: 300 })` |
| CLI | `dw workflow:cancel <workflow-id> --reason=... --cleanup-timeout=300` |

У Waterline для цього є кнопка. Причина й обмеження часу необовʼязкові. Вкажіть
причину: її видно в історії.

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

Після цього workflow завершується як `cancelled`, хоч би що повернуло очищення. До
того часу він відкритий, тож `cancel` зазвичай повертається раніше, ніж workflow
завершиться.

### Що може робити очищення {#cleanup-steps}

- **Після [області скасування](#cancellation-scopes) йому потрібен щит.** Якщо workflow
  скасовано, поки він чекає всередині області, наступний крок після неї отримує скасування
  вдруге. Без щита це перший крок вашого очищення, і він ніколи не починається.
  [Подивіться, як це написати](#cleanup-around-scope).
- **Воно має обмеження часу,** 10 хвилин, якщо не задати інше, і щонайбільше
  годину. Коли час вийшов, Server завершує все, що у workflow ще відкрите, і закриває
  його як `cancelled` із причиною `cleanup_timed_out`. Повторне скасування його не
  продовжує. Дочірній workflow, який запустило очищення, дотримується своєї
  [політики закриття батьківського workflow](./child-workflows.md#parent-close-policy) і типово
  працює далі.
- **Воно може використовувати будь-який крок,** доступний workflow в інший час, крім
  continue-as-new. Він завершує workflow як `cancelled`, і новий запуск не починається.
  Після [області скасування](#cancellation-scopes) не використовуйте continue-as-new у щиті:
  починається новий запуск, і він знову отримує скасування.
- **Якщо воно зазнає невдачі,** workflow усе одно завершується як `cancelled`, із причиною
  `cleanup_failed`. Помилка є в його останній події, у Waterline і у відповіді API. Так ви
  бачите, наприклад, що повернення коштів відхилено.

[Saga](./sagas.md) сама виконує свої кроки компенсації саме так.
У Go викликайте `Compensate` в області зі щитом, якщо workflow використовує область
скасування.

### Коли очищення немає {#nothing-to-clean-up}

- **Жоден worker не працює.** Workflow залишається відкритим, доки не вийде час. Його
  сторінка у Waterline і відповідь `dw workflow:cancel` кажуть, до якого часу.
  [Завершіть його примусово](#terminate), якщо не хочете чекати.
- **Жоден worker ще не взяв цей workflow,** або це activity, запущена окремо. Тоді
  очищати нічого, і він закривається одразу.
- **Workflow має понад 10 000 подій в історії.** Він не може зробити наступний крок,
  тому закривається одразу, без очищення. Див.
  [Бюджет історії](./continue-as-new.md#history-budget).

### Що відбувається з activity, яка виконується {#activity-policies}

Кожна activity має у своїх параметрах політику скасування:

- **`try_cancel` (типово):** Activity отримує прохання зупинитися. Workflow одразу починає очищення.
- **`wait_cancellation_completed`:** Activity отримує прохання зупинитися. Workflow чекає, доки activity зупиниться, а потім починає очищення. Власні тайм-аути activity не завершують це очікування: якщо її worker аварійно завершився, workflow чекає, доки вийде його [обмеження часу](#cleanup-steps), і закривається без очищення. Використовуйте `try_cancel`, якщо очищення має виконатися за будь-яких умов.
- **`abandon`:** Activity продовжується. Якщо вона ще чекає на worker, то все одно запуститься. Workflow одразу починає очищення.

Дочірній workflow, на який чекає workflow, теж скасовується, якщо він не має політики
`abandon`. Див. [Політика скасування](./child-workflows.md#child-cancellation-policy).
У TypeScript типовою є `abandon`.

## Примусове завершення {#terminate}

Примусове завершення одразу закриває workflow разом із його відкритими activity і
timer. Його код більше не виконується: ні `finally`, ні кроки компенсації. Очищення,
яке ще триває, теж припиняється. Статус буде `terminated`.

| | Примусово завершити workflow |
| --- | --- |
| Go | `handle.Terminate(ctx, client.TerminationOptions{Reason: "..."})` |
| PHP | `$client->workflowHandle($id)->terminate('...')` |
| Python | `await client.get_workflow_handle(id).terminate(reason="...")` |
| Rust | `client.terminate_workflow(id, WorkflowCommandOptions::new().reason("..."))` |
| TypeScript | `await client.handle(id).terminate('...')` |
| CLI | `dw workflow:terminate <workflow-id> --reason=...` |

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
- Дочірні workflow у скасованій області мають 30 секунд на очищення, якщо ви не
  [дасте їм більше часу](#scope-time-limit).
- Скасування області скасовує й області всередині неї, крім захищених.
- Обробник update може скасувати область, у якій чекає workflow.

### Час очищення області {#scope-time-limit}

Скасована область має час очищення 30 секунд. Він починається, коли worker береться за
скасування, тож не має значення, як довго до того не працював жоден worker. Він обмежує дві речі:

- **Очищення дочірнього workflow в області.** Після цього часу Server закриває дочірній workflow.
- **Очікування activity з `wait_cancellation_completed`.** Після цього часу workflow продовжується,
  навіть якщо activity ще не зупинилася.

Кроки вашого власного очищення можуть тривати довше. Якщо дочірньому workflow або activity
потрібно більше часу, задайте його під час скасування області, до однієї години:

| | Скасувати область з п'ятьма хвилинами |
| --- | --- |
| Go | `scope.Cancel(ctx, workflow.ScopeCancelOptions{Reason: reason, CleanupTimeout: 5 * time.Minute})` |
| PHP | `$scope->cancel($reason, cleanupTimeoutSeconds: 300)` |
| Python | `yield scope.cancel(reason, cleanup_timeout_seconds=300)` |
| Rust | `scope.cancel_with_cleanup_timeout(Some(reason), Duration::from_secs(300))?` |
| TypeScript | `scope.cancel(reason, { cleanupTimeoutSeconds: 300 })` |

- **У TypeScript виходьте зі скасованої області, щойно щит у ній завершиться,**
  через `return` або `throw`. Якщо код продовжить роботу в області, скасування
  надійде лише після наступного кроку, навіть якщо ви дали області більше часу.
- **Якщо workflow стоїть після `CancellationScopeRequested`,** а в його історії немає
  `CancellationScopeDelivered` для тієї самої області, жоден worker ще не взявся за скасування.

### Коли весь workflow скасовано всередині області {#cleanup-around-scope}

Тоді надходять дві помилки: одна на кроці в області, друга на наступному кроці
після неї. **Тому очищення після області потребує щита.** Без нього друга помилка зупиняє
очищення ще до його початку, а workflow усе одно повідомляє, що його очищення `completed`.
Зі щитом очищення виконується:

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
		shield := workflow.CancellationScopeOptions{Shielded: true}
		cleanupErr := workflow.WithCancellationScope(ctx, shield, func(ctx workflow.Context, _ *workflow.CancellationScope) error {
			_, err := workflow.CallActivity(ctx, ReleaseStock, order)
			return err
		})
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

У щиті всередині області запускайте кроки через `ctx`, а не через область. Крок області
скасовується разом із нею, навіть у щиті.

</TabItem>
</Tabs>

У Go щит — це друга область із `Shielded: true`.

### Якщо щит уже відкритий {#open-shield}

Якщо workflow скасовують, поки він у щиті, наприклад поки він відкочує свої кроки після помилки,
кроки в щиті спершу завершуються. Крок у щиті, який ще не запустив жоден worker:

- **У Go** може запуститися будь-коли.
- **У PHP, Python, Rust і TypeScript** чекає, доки workflow відповість на скасування. Це триває
  близько двох секунд або доти, доки для цього не звільниться worker.

Якщо крок має запуститися там одразу, помістіть його в захищену область:

| | Захищена область |
| --- | --- |
| PHP | `$context->cancellationScope($body, shieldParent: true)` |
| Python | `yield from ctx.cancellation_scope(body, shield_parent=True)` |
| Rust | `ctx.cancellation_scope(true, body).await` |
| TypeScript | `ctx.cancellationScope(body, { shieldParent: true })` |

## Перегляд скасованого workflow {#status-and-history}

`dw debug workflow <workflow-id>` і Waterline показують, що було скасовано, які
activity це підтвердили та чим закінчилося очищення. В історії шукайте
`CooperativeCancellationRequested` і `CooperativeCancellationDelivered`. Якщо
другої події немає, очищення не виконувалося.

**Скасування може надійти запізно.** Якщо workflow завершується або зазнає невдачі раніше, ніж
отримає скасування, важить його власне завершення: run має стан `completed` з результатом або
`failed`. Тоді `dw workflow:describe <workflow-id>` показує, коли й чому просили про скасування.
