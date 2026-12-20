---
sidebar_position: 3.5
title: Гарантії виконання та ідемпотентність
description: Що гарантує Durable Workflow Server щодо replay, повторних спроб, закінчення оренди, повторної доставки та історії рівно один раз, і за якими ідентифікаторами усувати дублікати зовнішніх ефектів.
tags:
  - constraints
  - idempotency
  - retries
  - replay
keywords:
  - гарантії виконання
  - ідемпотентність
  - replay
  - повторна доставка
  - закінчення оренди
  - щонайменше один раз
  - рівно один раз
---

import Tabs from '@theme/Tabs';
import TabItem from '@theme/TabItem';

# Гарантії виконання та ідемпотентність {#execution-guarantees-and-idempotency}

Server проводить чітку межу між **replay workflow** і **виконанням
activity**:

- Для коду workflow виконується replay із зафіксованої історії, і він має
  бути детермінованим.
- Код activity виконує побічні ефекти й запускається **щонайменше один раз**.
- Історія записує кожен зафіксований результат workflow та activity рівно
  один раз для його durable ідентифікатора, навіть коли транспорт доставив
  роботу більше одного разу.

Ці гарантії дають workflow змогу пережити перезапуски worker, закінчення
оренди, повторну доставку та поступові розгортання, не втрачаючи свого місця.

## Replay — це не повторна спроба {#replay-is-not-retry}

Workflow task відбудовує стан запуску, виконуючи replay його зафіксованої
історії, а потім вирішує, що робити далі. Replay знову виконує функцію
workflow, але **не** виконує activity знову, не надсилає signal-и повторно й
не повторює жодного ефекту, уже записаного в історії.

Саме тому код workflow має залишатися детермінованим. Перетинайте durable
межу за допомогою activity, [side effects](../features/side-effects.md),
безпечних для replay допоміжних засобів SDK і значень, які доставляють
signal-и, update та результати activity; див.
[Обмеження workflow](./workflow-constraints.md).

## Виконання activity відбувається щонайменше один раз {#activity-execution-is-at-least-once}

Activity — це частина системи з побічними ефектами, тож контракт тут інший:

- Server передає кожну спробу activity в оренду одному worker за раз, але
  прострочена оренда робить activity доступною для іншого worker.
- Worker може завершити зовнішню роботу, втратити оренду й повідомити про це
  із запізненням. Server відхиляє це запізніле повідомлення, але зовнішній
  ефект міг уже відбутися.
- Повторна спроба створює нову спробу для того самого логічного виконання
  activity.
- Втрачена відповідь може змусити worker виконати роботу, яку Server уже
  записав.

Тому виконання activity більше одного разу — це **нормальна поведінка, а не
ознака помилки**. Activity або віддалена система, яку вона викликає, має бути
безпечною для повторення.

Поради щодо написання коду див. в [Обмеженнях activity](./activity-constraints.md),
а про те, як Server повторює спроби та відновлюється, — у
[Збоях і відновленні](../failures-and-recovery.md).

## Що відбувається рівно один раз {#what-is-exactly-once}

Server **не** обіцяє, що worker побачить роботу з побічними ефектами лише
один раз. Він обіцяє, що зафіксована історія є авторитетною й не
повторюється для того самого durable ідентифікатора:

- Зафіксоване завершення workflow task записується один раз. Друге
  завершення того самого task відхиляється.
- Зафіксований результат activity записується один раз. Повідомлення від
  спроби, яка вже не утримує оренду, відхиляється.
- Replay зчитує ці зафіксовані факти й відбудовує з них стан workflow, а не
  виконує зовнішню роботу знову.

Цей поділ — основа ментальної моделі:

- **Транспорт і worker-и працюють за принципом щонайменше один раз.**
- **Зафіксована історія — рівно один раз для кожного durable ідентифікатора.**

## Закінчення оренди та повторна доставка {#lease-expiry-and-redelivery}

Закінчення оренди — це звичайний шлях відновлення:

- Забраний workflow task або activity task має власника оренди та час її
  закінчення.
- Якщо оренда закінчується до того, як worker надішле heartbeat або
  завершить роботу, task знову стає доступним.
- Тоді ту саму логічну роботу може забрати інший worker.

Повторна доставка не означає, що Server забув, що було зафіксовано. Вона
означає, що Server відновлюється після невизначеності на боці worker чи
мережі.

Коли ви бачите симптоми дубльованого виконання, поставте окремо два питання:

1. Чи відбувся зовнішній ефект більше одного разу?
2. Чи записала історія більше одного зафіксованого результату для того самого
   durable ідентифікатора?

Ідемпотентне проєктування activity вирішує перше. Друге — це контракт Server.

## Типові точки ідемпотентності {#default-idempotency-surfaces}

Ці ідентифікатори — стабільні місця для усунення дублікатів роботи:

| Ідентифікатор | Що він позначає | Типове використання |
| --- | --- | --- |
| `workflow_id` | Один екземпляр workflow | Обробка дубльованих запусків та ідентичність на рівні бізнесу; див. [Ідентифікатор workflow](../defining-workflows/workflow-id.md) |
| `run_id` | Один запуск цього workflow | Вибір одного запуску для describe, історії, експорту чи діагностики |
| `request_id` signal і update | Одна команда клієнта | Повторна спроба signal чи update без подвійної доставки; див. [ключі команд](../polyglot/server-api-reference.md#command-keys) |
| `activity_execution_id` | Одна логічна activity в усіх її повторних спробах | Типовий ключ ідемпотентності для зовнішнього ефекту |
| `activity_attempt_id` | Одна спроба цієї activity | Кореляція, коли віддалена система має розрізняти спроби |
| `schedule_id` | Один розклад | Усунення дублікатів, пов'язаних із володінням розкладом і його тригерами |

Якщо сумніваєтеся, використовуйте `activity_execution_id` як ключ
ідемпотентності для зовнішньої операції. Використовуйте
`activity_attempt_id` лише тоді, коли зовнішня система має розрізняти кожну
спробу.

### Ідентичність activity в кожному SDK {#service-activity-identity}

Кожен SDK надає коду activity ідентичність із task, який він забрав.
Зберігайте ідентифікатор виконання між повторними спробами. Коли Server не
передав поле, SDK повідомляє, що воно відсутнє; ніколи не підставляйте
замість нього ідентифікатор task, спроби чи сесії. Ці значення — публічні
метадані, а не доказ оренди, і вони не роблять зовнішній ефект рівно
одноразовим. Подальшим системам однаково потрібні ідемпотентні API, різні
ключі для різних ефектів і спосіб звіряти результати.

| SDK | Ідентифікатор виконання | Workflow і запуск-власник | Посібник |
| --- | --- | --- | --- |
| Go | `worker.ActivityInfoFromContext(ctx)` `.ExecutionID` | `.RunID`; Go SDK не надає activity ідентифікатор workflow | [Activity](../polyglot/go.md#activities) |
| PHP | `$context->activityExecutionId` | `$context->workflowId`, `$context->runId` | [Ідентичність логічного виконання activity](../polyglot/php.md#activity-identity) |
| Python | `activity.context().info.activity_execution_id` | `.workflow_id`, `.run_id` | [Ідентичність логічного виконання activity](../polyglot/python.md#activity-identity) |
| Rust | `ctx.activity_execution_id()` | `ctx.workflow_id()`, `ctx.run_id()` | [Стабільна ідентичність activity](../polyglot/rust.md#activity-identity) |
| TypeScript | `ctx.info.activityExecutionId` | `ctx.info.workflowId`, `ctx.info.runId` | [Activity](../polyglot/typescript.md#activities) |

TypeScript SDK також надає `ctx.info.idempotencyKey`, який залишається
незмінним між повторними спробами й дорівнює `null` для локальної activity.
Кожен приклад передає ідентифікатор виконання платіжному API як ключ
ідемпотентності.

<Tabs groupId="sdk-language">
<TabItem value="go" label="Go" default>

```go
package payments

import (
	"context"
	"errors"

	"go.durable-workflow.com/sdk/worker"
)

type Charge struct {
	OrderID string
	Amount  int64
}

type Gateway interface {
	Charge(ctx context.Context, charge Charge, idempotencyKey string) (string, error)
}

func chargeCard(gateway Gateway) func(context.Context, Charge) (string, error) {
	return func(ctx context.Context, charge Charge) (string, error) {
		info, ok := worker.ActivityInfoFromContext(ctx)
		if !ok || info.ExecutionID == "" {
			return "", errors.New("activity execution ID is missing")
		}
		return gateway.Charge(ctx, charge, info.ExecutionID)
	}
}
```

</TabItem>
<TabItem value="php" label="PHP">

```php
<?php

use DurableWorkflow\Attribute\Activity;
use DurableWorkflow\Worker\ActivityContext;

final class PaymentActivities
{
    public function __construct(private readonly PaymentGateway $gateway)
    {
    }

    #[Activity('payments.charge')]
    public function charge(ActivityContext $context, string $orderId, int $amount): string
    {
        $key = $context->activityExecutionId
            ?? throw new \RuntimeException('activity execution ID is missing');

        return $this->gateway->charge($orderId, $amount, idempotencyKey: $key);
    }
}
```

</TabItem>
<TabItem value="python" label="Python">

```python
from durable_workflow import activity

from .gateway import gateway


@activity.defn(name="payments.charge")
async def charge(order_id: str, amount: int) -> str:
    key = activity.context().info.activity_execution_id
    if key is None:
        raise RuntimeError("activity execution ID is missing")
    return await gateway.charge(order_id, amount, idempotency_key=key)
```

</TabItem>
<TabItem value="rust" label="Rust">

```rust
use durable_workflow::{ActivityError, Worker};

pub fn register(worker: &mut Worker) {
    worker.register_typed_activity_args(
        "payments.charge",
        |ctx, (order_id, amount): (String, u64)| async move {
            let key = ctx.activity_execution_id().ok_or_else(|| {
                ActivityError::new("MissingActivityIdentity", "activity execution ID is missing")
                    .non_retryable(true)
            })?;
            crate::gateway::charge(&order_id, amount, key).await
        },
    );
}
```

</TabItem>
<TabItem value="typescript" label="TypeScript">

```ts title="charge.ts"
import { implementActivity } from '@durable-workflow/sdk/worker';
import { defineActivity } from '@durable-workflow/sdk/workflow';

declare function chargeGateway(orderId: string, amount: number, idempotencyKey: string): Promise<string>;

export const charge = defineActivity<[orderId: string, amount: number], string>('payments.charge');

export const chargeActivity = implementActivity(charge, async (ctx, orderId, amount) => {
  return chargeGateway(orderId, amount, ctx.info.activityExecutionId);
});
```

</TabItem>
</Tabs>

## Що розробники мають зробити ідемпотентним {#what-developers-must-make-idempotent}

Вам **не** потрібно робити replay workflow ідемпотентним. SDK обробляє replay,
відбудовуючи стан із зафіксованої історії.

Вам **потрібно** зробити безпечними для повторення зовнішні ефекти, зокрема:

- платіжні виклики або виставлення рахунків
- електронні листи, SMS і webhook-и
- записи в іншу базу даних чи сервіс
- створення або завантаження файлів
- будь-яку команду, що створює чи змінює стан поза історією workflow

Поширені підходи:

- Передавайте віддаленому API ключ ідемпотентності.
- Пишіть у ціль, яку називає workflow, наприклад у відомий ключ об'єкта.
- Використовуйте upsert або транзакцію з ключем за durable ідентифікатором.
- Зробіть дію природно повторюваною, щоб другий виклик нічого не змінював.

## Поради для операторів {#operator-guidance}

Під час діагностики запуску у Waterline, CLI чи журналах Server:

- Вважайте повторну спробу activity після закінчення оренди очікуваною, доки
  записаний результат activity не покаже інше.
- Вважайте відхилене запізніле завершення чи невдачу гонкою, яку Server
  розв'язав, а не доказом того, що віддалений ефект ніколи не відбувся.
- Вважайте replay workflow task відновленням, а не повторною спробою на рівні
  workflow.
- Вважайте відсутність сумісних worker-ів, завислі оренди чи повторне
  відновлення операційними сигналами для розслідування, а не причиною
  очікувати, що workflow знову виконає побічні ефекти.

Найважливіша відмінність — між **невизначеністю транспорту** та **durable
результатом**. Server повідомляє про обидва, тож ви можете їх розрізнити.

## Пов'язані посібники {#related-guides}

- [Огляд](./overview.md) знайомить із поділом на workflow та activity.
- [Обмеження workflow](./workflow-constraints.md) описує правила написання
  детермінованого коду.
- [Обмеження activity](./activity-constraints.md) описує безпеку побічних
  ефектів і техніки ідемпотентності.
- [Збої та відновлення](../failures-and-recovery.md) описує повторні спроби,
  контроль тайм-аутів і відновлення.
- [Модель виконання activity](../features/activity-execution-model.md)
  пояснює, як поєднуються activity в черзі, локальні activity, сесії worker і
  sticky execution.
- [Локальні activity](../features/local-activities.md) пояснює спроби
  локальних activity, heartbeat-и workflow task, повторні спроби й холодний
  replay.
- [Sticky execution](../features/sticky-execution.md) пояснює sticky-кеші
  replay і чому холодний replay залишається запасним варіантом, що гарантує
  коректність.
