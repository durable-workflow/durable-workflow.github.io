---
sidebar_position: 6
title: Ідентифікатор workflow
description: Як Durable Workflow Server ідентифікує екземпляр workflow і кожен його запуск, правила для ідентифікаторів workflow, які задає клієнт, і як читати ідентифікатори в коді workflow та activity.
tags:
  - authoring
  - workflow-start
keywords:
  - ідентифікатор workflow
  - ідентифікатор запуску
  - ідентифікатор екземпляра workflow
---

import Tabs from '@theme/Tabs';
import TabItem from '@theme/TabItem';

# Ідентифікатор workflow {#workflow-id}

## Ідентифікатори екземплярів і запусків {#instance-ids-and-run-ids}

Server ідентифікує workflow двома ідентифікаторами з різним часом життя:

- **Ідентифікатор workflow**, який також називають ідентифікатором
  екземпляра, — це стабільний публічний дескриптор. Його задає клієнт під час
  запуску або генерує Server, і він ніколи не змінюється протягом усього
  життя workflow, зокрема під час continue-as-new.
- **Ідентифікатор запуску** визначає один запуск цього workflow. Server
  призначає новий, коли створює запуск: під час першого старту й щоразу, коли
  workflow продовжується як новий (continue-as-new).

Вважайте ідентифікатор workflow дескриптором, який зберігають клієнти.
Вважайте ідентифікатор запуску вказівником на один запуск, корисним для
перегляду, налагодження та аудиту.

## Життєвий цикл ідентифікатора запуску {#run-id-lifecycle}

Один ідентифікатор workflow з часом може охоплювати багато запусків:

- Старт створює перший запуск і його ідентифікатор запуску.
- [Continue-as-new](/docs/features/continue-as-new) закриває поточний запуск
  зі статусом `completed` і причиною закриття `continued` та стартує новий
  запуск з новим ідентифікатором запуску під тим самим ідентифікатором
  workflow.

Запити зіставляють ідентифікатор workflow з його поточним запуском. Signal-и,
query, update, скасування та примусове завершення, надіслані на
ідентифікатор workflow, потрапляють у найновіший запуск, тож клієнтам не
потрібно відстежувати ідентифікатори запусків під час continue-as-new.
Signal-и, update, скасування та примусове завершення також мають форму,
націлену на конкретний запуск,
`/api/workflows/{workflowId}/runs/{runId}/...`, яку Server відхиляє, коли цей
запуск уже не є поточним. Використовуйте її або методи SDK для вибраного
запуску, коли команда не повинна потрапити в пізніший запуск. Історія,
експорт історії та маршрут describe приймають явний ідентифікатор запуску,
щоб переглянути один запуск окремо.

Ідентифікатор запуску в події історії, рядку списку чи експорті завжди
належить запуску, якому належить цей запис. Не очікуйте, що ідентифікатор
запуску в історії старішого запуску збігатиметься з поточним ідентифікатором
запуску workflow.

## Ідентифікатори екземплярів, задані користувачем {#user-defined-instance-ids}

Ідентифікатор workflow має довжину від 1 до 128 символів і містить лише
літери ASCII, цифри, `.`, `_`, `-` і `:`. Він не може бути `.` чи `..`, тож
завжди залишається одним сегментом шляху URL. Будь-який інший ідентифікатор
Server відхиляє з `422`, нічого не створюючи.

Клієнт кожного SDK приймає ідентифікатор workflow як обов'язковий параметр
запуску; див. [Запуск workflow](./starting-workflows.md). Прямий
HTTP-клієнт може пропустити `workflow_id`, і тоді Server генерує його й
повертає у відповіді на запуск.

### Вибір ідентифікатора, який задає клієнт {#choosing-a-caller-supplied-id}

Обирайте ідентифікатор, що називає одну бізнес-операцію. Повторна спроба того
самого запуску має використовувати той самий ідентифікатор; інша операція
отримує новий. Додайте префікс типу workflow і, за потреби, непрозоре
посилання на tenant, щоб уникнути колізій між застосунками, які спільно
використовують Server. Наприклад, `order:tenant-7f2:01J9Z6K6Z2EPV5G0C3R8F4M9AN`
поєднує ці префікси з ідентифікатором, стійким до колізій.

Ідентифікатори workflow унікальні в межах усього Server, а не окремого
namespace: запуск з ідентифікатором, уже використаним в іншому namespace,
відхиляється з `workflow_id_reserved_in_namespace`. Префікс tenant — це
угода про іменування, а не межа авторизації; налаштуйте
[ізоляцію namespace](../polyglot/namespace-auth-workers.md) окремо.

Ідентифікатор не скасовує
[політику дублікатів](./starting-workflows.md#duplicate-policy). Типова
політика, `fail`, відхиляє другий запуск. `use-existing` повертає відкритий
запуск, не стартуючи іншого й не замінюючи його аргументи. Ідентифікатор,
чий запуск закрито, залишається зарезервованим за обох політик, і запуск
іншого типу workflow його не звільняє.

### Ідентифікатори — це видимі метадані {#ids-are-visible-metadata}

Ідентифікатори workflow відображаються відкритим текстом у Waterline, URL,
виводі CLI, журналах, експортах історії та базі даних. Кодування Avro їх не
приховує, а [захист payload](../polyglot/payload-protection.md) запечатує
бізнес-значення, а не ідентифікатори. Використовуйте непрозорі посилання
замість адрес електронної пошти, імен, токенів доступу чи інших персональних
або секретних даних. Ідентифікатор, який неможливо вгадати, не замінює
авторизацію.

## Читання ідентифікаторів у коді workflow та activity {#read-the-ids}

Код workflow читає ідентифікатори запуску, який він виконує; під час replay
вони залишаються тими самими. Код activity читає ідентифікатори запуску, який
її запланував.

<Tabs groupId="sdk-language">
<TabItem value="go" label="Go" default>

```go
package orders

import (
	"context"

	dw "go.durable-workflow.com/sdk"
	"go.durable-workflow.com/sdk/worker"
	"go.durable-workflow.com/sdk/workflow"
)

type Order struct {
	ID string
}

type Receipt struct {
	OrderID    string
	WorkflowID string
	RunID      string
}

var RecordReceipt = dw.Activity[Receipt, string]("orders.record-receipt")

func receiptWorkflow(ctx workflow.Context, input Order) (string, error) {
	return workflow.CallActivity(ctx, RecordReceipt, Receipt{
		OrderID:    input.ID,
		WorkflowID: ctx.WorkflowID(),
		RunID:      ctx.RunID(),
	})
}

func recordReceipt(ctx context.Context, input Receipt) (string, error) {
	info, ok := worker.ActivityInfoFromContext(ctx)
	if !ok {
		return "", nil
	}
	// info.WorkflowID and info.RunID name the run that scheduled this activity.
	return info.RunID + ":" + input.OrderID, nil
}
```

Код workflow читає `ctx.WorkflowID()` і `ctx.RunID()`, а обробники query та
update читають ті самі методи на `workflow.ReadOnlyContext`. Activity читає
`WorkflowID` і `RunID` з `worker.ActivityInfoFromContext`; `WorkflowID`
порожній, коли Server його не передає. Див.
[Workflow](../polyglot/go.md#workflows) у посібнику з Go SDK.

</TabItem>
<TabItem value="php" label="PHP">

```php
<?php

use DurableWorkflow\Attribute\Activity;
use DurableWorkflow\Attribute\Workflow;
use DurableWorkflow\Worker\ActivityContext;
use DurableWorkflow\Worker\WorkflowContext;

final class ReceiptWorkflow
{
    #[Workflow('orders.receipt')]
    public function run(WorkflowContext $context, string $orderId): string
    {
        return $context->activity('orders.record-receipt', [
            $orderId,
            $context->workflowId,
            $context->runId,
        ]);
    }
}

final class ReceiptActivities
{
    #[Activity('orders.record-receipt')]
    public function record(ActivityContext $context, string $orderId, string $workflowId, string $runId): string
    {
        // $context->workflowId and $context->runId name the run that scheduled this activity.
        return "{$context->runId}:{$orderId}";
    }
}
```

</TabItem>
<TabItem value="python" label="Python">

```python
from durable_workflow import activity, workflow


@workflow.defn(name="orders.receipt")
class ReceiptWorkflow:
    def run(self, ctx, order_id):
        identity = {"workflow_id": ctx.workflow_id, "run_id": ctx.run_id}
        return (yield ctx.schedule_activity("orders.record-receipt", [order_id, identity]))


@activity.defn(name="orders.record-receipt")
async def record_receipt(order_id: str, identity: dict) -> str:
    info = activity.context().info
    return f"{info.run_id}:{order_id}"
```

Див. [Ідентичність поточного workflow](../polyglot/python.md#workflow-identity).

</TabItem>
<TabItem value="rust" label="Rust">

```rust
use durable_workflow::{json, Worker};

pub fn register(worker: &mut Worker) {
    worker.register_workflow("orders.receipt", |ctx, input| async move {
        let identity = ctx.workflow_identity()?;
        let order_id = input.get(0).cloned().unwrap_or_default();
        ctx.activity(
            "orders.record-receipt",
            json!([order_id, identity.workflow_id, identity.run_id]),
        )
        .await
    });

    worker.register_activity("orders.record-receipt", |ctx, arguments| async move {
        let order_id = arguments.get(0).and_then(|value| value.as_str()).unwrap_or_default();
        Ok(json!(format!("{}:{order_id}", ctx.run_id().unwrap_or_default())))
    });
}
```

`workflow_identity()` повертає необов'язкові поля `workflow_id` і `run_id`.
В activity `ctx.workflow_id()` і `ctx.run_id()` повертають `None`, коли
старіша версія Server їх не передала.

</TabItem>
<TabItem value="typescript" label="TypeScript">

TypeScript SDK не надає коду workflow жодного з ідентифікаторів. Activity
читає обидва з `ctx.info`. Коли коду workflow потрібен ідентифікатор
workflow, передайте його як аргумент під час запуску workflow.

```ts title="receipt.ts"
import { implementActivity } from '@durable-workflow/sdk/worker';
import { defineActivity } from '@durable-workflow/sdk/workflow';

export const recordReceipt = defineActivity<[orderId: string], string>('orders.record-receipt');

export const recordReceiptActivity = implementActivity(recordReceipt, (ctx, orderId) => {
  return `${ctx.info.workflowId ?? 'unknown'}/${ctx.info.runId ?? 'unknown'}:${orderId}`;
});
```

</TabItem>
</Tabs>

На клієнті запуск повертає дескриптор (handle), який містить обидва
ідентифікатори, а кожен SDK може створити дескриптор для наявного
ідентифікатора workflow; див.
[Статус workflow](./workflow-status.md#read-a-runs-status).
