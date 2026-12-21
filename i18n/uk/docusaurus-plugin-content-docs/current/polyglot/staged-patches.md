---
sidebar_position: 6
title: Поетапні патчі
description: Розгорніть патч workflow на всіх worker, перш ніж будь-який запуск обере нову гілку, а потім активуйте, виведіть з ужитку й видаліть його.
tags: [Go, PHP, Python, Rust, TypeScript, versioning, rollouts, operations]
keywords: [поетапні патчі, staged patches, поетапні патчі workflow, поступове розгортання, patched, deprecate patch, керування версіями workflow, активація патча]
---

import Tabs from '@theme/Tabs';
import TabItem from '@theme/TabItem';

# Поетапні патчі {#staged-patches}

Поетапний патч дає змогу розгортанню засвоїти зміну workflow ще до того, як
будь-який запуск її застосує. Ви випускаєте код, що містить обидві гілки,
чекаєте, доки кожен worker у черзі завдань зможе відтворити нову гілку, а потім
активуєте її однією дією оператора.

Ця сторінка стосується сервісного режиму: Native Server із worker на Go, PHP,
Python, Rust або TypeScript. Про ідентифікатори змін, маркери та перевірку використання
версій див. [Керування версіями](../features/versioning.md).

## Навіщо поетапно впроваджувати патч {#why-stage}

Під час поступового розгортання старі й нові worker опитують ту саму чергу
завдань. Зі звичайним викликом `patched()` перший новий worker, що дійде до
точки зміни, записує нову гілку. Якщо наступне завдання цього запуску візьме
старий worker, він не зможе відтворити гілку, якої в нього немає, тож завдання
завершиться помилкою replay. Відкат має ту саму проблему у зворотному напрямку.

Поетапний патч усуває це вікно:

- Нова гілка обирається лише після того, як кожен живий worker workflow у черзі
  оголосить, що підтримує зміну.
- Активація — це явний крок оператора, що фіксується в аудиті й відокремлений
  від розгортання.
- Worker, який не може відтворити записаний патч, звільняє завдання для
  сумісного worker. Запуск залишається відкритим; його не надсилають на
  відновлення replay.

## Вимоги {#requirements}

- Native Server із `DW_WORKFLOW_TURN_ENROLLMENT=true` на кожному вузлі, що
  обслуговує запити. Підтримка вперше з’явилася в Server 3.37.0. Оновіть схему
  та кожен обслуговуючий вузол, перш ніж вмикати підключення; див. примітки
  Server щодо
  [поетапних патчів workflow](https://github.com/durable-workflow/server/blob/3.53.0/docs/native-crate.md#staged-workflow-patches).
- Worker, які узгоджують протокол worker 1.24 і оголошують ідентифікатори
  патчів, що їх підтримують. Підтримка вперше з’явилася в Go SDK v0.3.0, PHP SDK
  3.47.0, Python SDK 2.40.0, Rust SDK 5.8.0 і TypeScript SDK 0.4.0. Приклади на
  цій сторінці використовують Go SDK v1.0.0, PHP SDK 3.52.0, Python SDK 2.44,
  Rust SDK 5.12.1 і TypeScript SDK 0.4.0.
- Токен `operator` або `admin` для запитів на підготовку та активацію.

Поетапний патч можуть застосувати лише запуски, що використовують логічні ходи
workflow (workflow turns). Новий запуск підключається до них, коли підключення
ввімкнено, принаймні один живий worker workflow обслуговує чергу і кожен живий
worker workflow у ній підтримує ходи workflow. Запуск, що стартує в порожній
або змішаній черзі, зберігає старіший формат історії впродовж усього життя, і
поетапний патч у ньому завжди обирає стару гілку.

## Оголошення та розгалуження {#declare-and-branch}

Ідентифікатор зміни стає поетапним патчем, коли worker перелічує його серед
ідентифікаторів патчів, які підтримує. Залиште обидві гілки у workflow і
викликайте `patched()` з тим самим ідентифікатором. Використовуйте булеву форму
`patched()`, а не `getVersion()`, оскільки поетапний патч завжди використовує
діапазон від `-1` до `1`.

<Tabs groupId="sdk-language">
<TabItem value="go" label="Go" default>

```go
package orders

import (
	dw "go.durable-workflow.com/sdk"
	"go.durable-workflow.com/sdk/worker"
	"go.durable-workflow.com/sdk/workflow"
)

const PricingPatch = "pricing-v2"

type Order struct {
	ID string
}

var (
	ProcessOrder = dw.Workflow[Order, string]("orders.process")
	PriceV1      = dw.Activity[Order, string]("orders.price-v1")
	PriceV2      = dw.Activity[Order, string]("orders.price-v2")
)

func processOrder(ctx workflow.Context, order Order) (string, error) {
	if workflow.Patched(ctx, PricingPatch) {
		return workflow.CallActivity(ctx, PriceV2, order)
	}
	return workflow.CallActivity(ctx, PriceV1, order)
}

func NewWorker(endpoint, token string) (*worker.Worker, error) {
	var registry worker.Registry
	if err := worker.RegisterWorkflow(&registry, ProcessOrder, processOrder); err != nil {
		return nil, err
	}
	return worker.New(&registry, worker.Config{
		Endpoint:          endpoint,
		Token:             token,
		TaskQueue:         "orders",
		SupportedPatchIDs: []string{PricingPatch},
	}), nil
}
```

</TabItem>
<TabItem value="php" label="PHP">

```php
<?php

use DurableWorkflow\Attribute\Workflow;
use DurableWorkflow\Client;
use DurableWorkflow\Worker;
use DurableWorkflow\Worker\WorkflowContext;

final class OrderWorkflow
{
    public const PRICING_PATCH = 'pricing-v2';

    #[Workflow('orders.process')]
    public function run(WorkflowContext $context, string $orderId): string
    {
        if ($context->patched(self::PRICING_PATCH)) {
            return $context->activity('orders.price-v2', [$orderId]);
        }

        return $context->activity('orders.price-v1', [$orderId]);
    }
}

$client = new Client(
    baseUri: getenv('DURABLE_WORKFLOW_SERVER_URL'),
    token: getenv('DURABLE_WORKFLOW_AUTH_TOKEN'),
);

Worker::create($client, 'orders', supportedPatchIds: [OrderWorkflow::PRICING_PATCH])
    ->register(OrderWorkflow::class)
    ->run();
```

</TabItem>
<TabItem value="python" label="Python">

```python
import asyncio
import os

from durable_workflow import Client, Worker, workflow

PRICING_PATCH = "pricing-v2"


@workflow.defn(name="orders.process")
class OrderWorkflow:
    def run(self, ctx, order_id):
        if (yield ctx.patched(PRICING_PATCH)):
            return (yield ctx.schedule_activity("orders.price-v2", [order_id]))
        return (yield ctx.schedule_activity("orders.price-v1", [order_id]))


async def main():
    async with Client(
        os.environ["DURABLE_WORKFLOW_SERVER_URL"],
        token=os.environ["DURABLE_WORKFLOW_AUTH_TOKEN"],
    ) as client:
        worker = Worker(
            client,
            task_queue="orders",
            workflows=[OrderWorkflow],
            supported_patch_ids=[PRICING_PATCH],
        )
        await worker.run()


asyncio.run(main())
```

</TabItem>
<TabItem value="rust" label="Rust">

```rust
use durable_workflow::{Client, Worker};

const PRICING_PATCH: &str = "pricing-v2";

#[tokio::main]
async fn main() -> Result<(), Box<dyn std::error::Error>> {
    let client = Client::builder(std::env::var("DURABLE_WORKFLOW_SERVER_URL")?)
        .token(std::env::var("DURABLE_WORKFLOW_AUTH_TOKEN").ok())
        .build()?;
    let mut worker = Worker::new(client, "orders").supported_patch_ids(&[PRICING_PATCH])?;
    worker.register_workflow("orders.process", |ctx, input| async move {
        if ctx.patched(PRICING_PATCH)? {
            ctx.activity("orders.price-v2", input).await
        } else {
            ctx.activity("orders.price-v1", input).await
        }
    });
    worker.run().await?;
    Ok(())
}
```

</TabItem>
<TabItem value="typescript" label="TypeScript">

```ts title="staged.ts"
import { Worker } from '@durable-workflow/sdk/worker';
import { defineActivity, defineWorkflow } from '@durable-workflow/sdk/workflow';

const PRICING_PATCH = 'pricing-v2';
const priceV1 = defineActivity<[orderId: string], string>('orders.price-v1');
const priceV2 = defineActivity<[orderId: string], string>('orders.price-v2');

const processOrder = defineWorkflow('orders.process', async (ctx, orderId: string) => {
  if (await ctx.patched(PRICING_PATCH)) {
    return ctx.activity(priceV2, orderId);
  }
  return ctx.activity(priceV1, orderId);
});

const worker = new Worker({
  endpoint: process.env.DURABLE_WORKFLOW_SERVER_URL ?? 'http://localhost:8080',
  token: process.env.DURABLE_WORKFLOW_AUTH_TOKEN,
  taskQueue: 'orders',
  workflows: [processOrder],
  supportedPatchIds: [PRICING_PATCH],
});

await worker.run();
```

</TabItem>
</Tabs>

Ідентифікатори змін порівнюються точно. Вони не можуть бути порожніми, а також
починатися чи закінчуватися пробільним символом або символом NUL. Порожній
список (`[]string{}` у Go) підключає worker до ходів workflow ще до того, як він
підтримуватиме будь-який патч. Якщо параметр не вказати, залишається звичайна
реєстрація. На Server, який не узгоджує поетапні патчі, як-от Native до 3.37.0,
оголошений патч обирає стару гілку й нічого не записує. Версії PHP SDK до
3.52.1 натомість повертаються там до звичайного `patched()`, тож не покладайтеся
з ними на оголошений патч.

## Життєвий цикл {#lifecycle}

| Крок | Що ви робите | Стан черги | Запуск, що вперше доходить до точки зміни |
| --- | --- | --- | --- |
| 1. Підготовка | Зареєструйте ідентифікатор зміни в черзі. | `unready` | Обирає стару гілку й нічого не записує. |
| 2. Розгортання | Розгорніть worker, які оголошують ідентифікатор. Замініть або зупиніть решту. | `unready`, поки будь-якому живому worker бракує ідентифікатора, потім `inactive` | `unready`: як вище. `inactive`: записує версію `-1` і обирає стару гілку. |
| 3. Активація | Активуйте зміну в черзі. | `active` | Записує версію `1` і обирає нову гілку. |
| 4. Виведення з ужитку | Замініть `patched()` на `deprecatePatch()` і видаліть стару гілку. | `active` | Записує версію `1`. |
| 5. Видалення | Видаліть виклик і оголошення, коли жодна історія їх більше не потребує. | | Точки зміни більше не існує. |

На кожному кроці запуск, який уже має рішення, зберігає його:

- Записаний маркер визначає гілку під час кожного replay незалежно від
  поточного стану черги. Запуск, що записав `-1`, залишається на старій гілці
  після активації.
- Запуск, чия зафіксована історія пройшла точку зміни без маркера, обрав стару
  гілку. Replay залишає його на ній, зокрема після активації та коли запуск
  знову доходить до того самого ідентифікатора зміни.
- Запуск ухвалює одне рішення для кожного ідентифікатора зміни. Наступні виклики
  `patched()` з тим самим ідентифікатором повертають першу відповідь.
- Стан черги фіксується, коли worker отримує завдання. Завдання, отримане
  безпосередньо перед активацією, усе ще ухвалює рішення як `inactive`;
  наступне отримання бачить `active`.

### 1. Підготуйте зміну {#stage}

Підготовка реєструє ідентифікатор зміни для одного namespace і черги завдань.
Для жодного запуску поки нічого не змінюється.

```bash
curl -fsS -X POST "$DURABLE_WORKFLOW_SERVER_URL/api/task-queues/orders/staged-workflow-patches" \
  -H "Authorization: Bearer $DW_OPERATOR_TOKEN" \
  -H "X-Namespace: orders-prod" \
  -H "X-Durable-Workflow-Control-Plane-Version: 2" \
  -H "Content-Type: application/json" \
  -d '{"change_id": "pricing-v2"}'
```

Відповідь містить `outcome` зі значенням `staged` (або `already_staged`, якщо ви
повторите запит) і патч з його `state`. Поки підключення вимкнено, запит
відхиляється з `409 workflow_turn_enrollment_disabled`.

### 2. Розгорніть worker, які його оголошують {#roll-out}

Розгорніть збірку, що містить обидві гілки й оголошує ідентифікатор. Старі й
нові worker можуть працювати поруч. Поки будь-якому живому worker workflow у
черзі бракує ідентифікатора, патч залишається `unready`, а нові рішення
обирають стару гілку без запису маркера.

Стежте за станом:

```bash
curl -fsS "$DURABLE_WORKFLOW_SERVER_URL/api/task-queues/orders/staged-workflow-patches" \
  -H "Authorization: Bearer $DW_OPERATOR_TOKEN" \
  -H "X-Namespace: orders-prod" \
  -H "X-Durable-Workflow-Control-Plane-Version: 2"
```

Кожен запис у `patches` містить `change_id`, `state` (`unready`, `inactive` або
`active`), постійний прапорець `active`, а також те, хто і коли підготував та
активував патч.

Патч стає `inactive`, коли принаймні один живий worker workflow обслуговує
чергу і кожен живий worker workflow оголошує ідентифікатор. Worker лише для
activity не враховуються. Зайнятий worker усе одно враховується. Worker, який
зупинився без скасування реєстрації, враховується, доки його heartbeat не
застаріє. Поки патч `inactive`, нове рішення записує `-1`, тож старий вибір
цього запуску стає стійким ще до будь-якої активації.

### 3. Активуйте {#activate}

```bash
curl -fsS -X POST "$DURABLE_WORKFLOW_SERVER_URL/api/task-queues/orders/staged-workflow-patches/activate" \
  -H "Authorization: Bearer $DW_OPERATOR_TOKEN" \
  -H "X-Namespace: orders-prod" \
  -H "X-Durable-Workflow-Control-Plane-Version: 2" \
  -H "Content-Type: application/json" \
  -d '{"change_id": "pricing-v2"}'
```

Server перевіряє готовність у тій самій транзакції. Він відхиляє запит із
`409 staged_workflow_patch_unready`, якщо немає жодного живого worker workflow
або будь-якому живому worker workflow бракує ідентифікатора, і з
`404 staged_workflow_patch_not_found` для ідентифікатора, який не було
підготовлено. Повторний запит отримує відповідь `already_active`.

Після активації нові отримання бачать `active`, і запуск, що вперше доходить до
точки зміни, записує `1` та обирає нову гілку. Активація постійна. Server
записує оператора й час.

### 4. Виведіть стару гілку з ужитку {#deprecate}

Перш ніж видалити стару гілку, виконайте
[перевірку використання версій](../features/versioning.md#check-version-usage) з
мінімальною версією `1`:

```bash
dw workflow:version-usage orders.process pricing-v2 --min-version=1 --namespace=orders-prod
```

Продовжуйте лише тоді, коли **legacy** і **unknown** обидва дорівнюють нулю.
Legacy враховує відкриті запуски, що записали `-1`. Unknown охоплює запуски, які
обрали стару гілку без маркера, і запуски, що ще не дійшли до точки зміни.

Потім замініть `patched()` на `deprecatePatch()` у тому самому місці з тим самим
ідентифікатором і видаліть стару гілку. Залиште ідентифікатор серед
ідентифікаторів патчів, які підтримує worker: він і далі потрібен worker для
replay запусків, що записали маркер.

<Tabs groupId="sdk-language">
<TabItem value="go" label="Go">

```go
func processOrder(ctx workflow.Context, order Order) (string, error) {
	workflow.DeprecatePatch(ctx, PricingPatch)
	return workflow.CallActivity(ctx, PriceV2, order)
}
```

</TabItem>
<TabItem value="php" label="PHP">

```php
#[Workflow('orders.process')]
public function run(WorkflowContext $context, string $orderId): string
{
    $context->deprecatePatch(self::PRICING_PATCH);

    return $context->activity('orders.price-v2', [$orderId]);
}
```

</TabItem>
<TabItem value="python" label="Python">

```python
@workflow.defn(name="orders.process")
class OrderWorkflow:
    def run(self, ctx, order_id):
        yield ctx.deprecate_patch(PRICING_PATCH)
        return (yield ctx.schedule_activity("orders.price-v2", [order_id]))
```

</TabItem>
<TabItem value="rust" label="Rust">

```rust
worker.register_workflow("orders.process", |ctx, input| async move {
    ctx.deprecate_patch(PRICING_PATCH)?;
    ctx.activity("orders.price-v2", input).await
});
```

</TabItem>
<TabItem value="typescript" label="TypeScript">

```ts title="staged-deprecated.ts"
import { defineActivity, defineWorkflow } from '@durable-workflow/sdk/workflow';

const PRICING_PATCH = 'pricing-v2';
const priceV2 = defineActivity<[orderId: string], string>('orders.price-v2');

export const processOrder = defineWorkflow('orders.process', async (ctx, orderId: string) => {
  await ctx.deprecatePatch(PRICING_PATCH);
  return ctx.activity(priceV2, orderId);
});
```

</TabItem>
</Tabs>

`deprecatePatch()` зберігає точку зміни у workflow, тож записані маркери й далі
відповідають викликові. Він не повертає рішення щодо гілки.

### 5. Видаліть виклик {#remove}

Видаляйте виклик `deprecatePatch()` та ідентифікатор із підтримуваних
ідентифікаторів патчів лише тоді, коли жоден відкритий запуск і жодна історія,
яку ви досі відтворюєте, не містить маркера для нього. Це стосується query,
офлайн-тестів replay та експортованих історій. Worker, який не оголошує
ідентифікатор, звільняє будь-яке завдання, історія якого містить маркер
поетапного патча для нього. Більшість workflow можуть залишати `deprecatePatch()`
необмежено довго.

Server зберігає підготовлену зміну в черзі. Не використовуйте цей ідентифікатор
зміни повторно для іншої зміни.

## Відкат {#roll-back}

Зберігайте підтримку ходів workflow у кожній збірці, до якої можете
відкотитися. Запускам, що використовують ходи workflow, потрібен worker, який
їх підтримує. Збірка для відкату, що підключається з порожнім списком патчів,
може брати звичайну роботу з черги, поки збірка, яка оголошує патч, обробляє
запуски, що його записали.

**До активації.** Відкочуйтеся вільно. Живий worker без ідентифікатора знову
робить патч `unready`, тож нові рішення обирають стару гілку без маркера.
Запускам, що записали `-1`, потрібен worker, який оголошує ідентифікатор.
Worker, якому бракує ідентифікатора, звільняє таке завдання з причиною
`unsupported_workflow_patch`, і завдання чекає, доки poll не виконає сумісний
worker. Залиште принаймні одного worker, що оголошує ідентифікатор, доки ці
запуски не завершаться.

**Після активації.** Активацію неможливо скасувати. Відкат до worker, яким
бракує ідентифікатора, робить патч `unready`: нові рішення знову обирають стару
гілку, а запускам, що записали `1` або `-1`, і далі потрібен worker, який
оголошує ідентифікатор. Щойно кожен живий worker знову його оголосить, нові
рішення обиратимуть нову гілку, оскільки активація залишається чинною.
Зберігайте стару гілку в кожній збірці, доки не виведете її з ужитку, бо
рішення в стані unready досі її використовують. Якщо помилкова сама нова гілка,
виправляйте вперед: використайте новий ідентифікатор зміни, який ви підготуєте
й активуєте так само.

**Припинення підключення нових запусків.** Значення
`DW_WORKFLOW_TURN_ENROLLMENT=false` на обслуговуючих вузлах зупиняє підключення
нових запусків і відхиляє запити на підготовку та активацію. Запуски, що
стартують, поки підключення вимкнено, використовують старіший формат історії,
тож обирають стару гілку. Відстежувані запуски зберігають свої записані рішення
й і далі потребують сумісних worker.

Звільнене завдання ніколи не стає помилкою replay. Справжня розбіжність історії,
як-от змінений код workflow, і далі проходить звичайний шлях
[помилок replay та відновлення](../failures-and-recovery.md).

## Пов’язане {#related}

- [Керування версіями](../features/versioning.md): ідентифікатори змін, маркери
  та перевірка використання версій.
- [Сумісність і маршрутизація воркерів](./worker-compatibility-routing.md)
- [Розгортання збірок воркерів](./worker-build-id-rollout.md)
- [Контракт поетапних патчів workflow](https://github.com/durable-workflow/workflow/blob/main/docs/architecture/staged-workflow-patches.md)
