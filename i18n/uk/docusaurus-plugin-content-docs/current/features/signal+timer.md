---
sidebar_position: 5
title: Signal + Timer
description: Чекайте на signal або умову з дедлайном на Durable Workflow Server і дізнайтеся, які вхідні дані перемагають, коли signal і timer змагаються, у Go, PHP, Python, Rust і TypeScript.
tags:
  - signals
  - timers
  - human-in-the-loop
keywords:
  - signal з тайм-аутом
  - очікування з дедлайном
  - тайм-аут схвалення
---

import Tabs from '@theme/Tabs';
import TabItem from '@theme/TabItem';

# Signal + Timer {#signal-timer}

Workflow часто чекає на зовнішні вхідні дані, як-от схвалення, але має рухатися
далі, якщо вони не надійшли вчасно. Очікування з тайм-аутом завершується одним
із двох способів: першими надходять вхідні дані або першим минає дедлайн. Код
workflow отримує значення, яке повідомляє, що саме сталося, а replay завжди
отримує ту саму відповідь.

## Що записує Server {#what-the-server-records}

Очікування з тайм-аутом — це одна команда workflow, яку Server записує як два
пов'язані факти:

- запис очікування та подію відкриття: `SignalWaitOpened` для очікування на
  іменований signal або `ConditionWaitOpened` для очікування на предикат, із
  ключем умови та тайм-аутом у секундах;
- timer виду `signal_timeout` або `condition_timeout` з подією
  `TimerScheduled` і часом спрацювання.

Потім очікування розв'язується один раз:

| Результат | Історія |
| --- | --- |
| Signal надходить або предикат стає істинним до дедлайну. | `SignalApplied` або `ConditionWaitSatisfied`. Server скасовує timer і записує `TimerCancelled`. |
| Першим минає дедлайн. | `TimerFired`, а потім `ConditionWaitTimedOut` для очікування умови. |

:::caution Тримайте worker запущеним, поки очікування має дедлайн

Якщо від надходження signal або update й аж до дедлайну не працює жоден
worker, workflow піде гілкою тайм-ауту, хоча signal чи update надійшов вчасно.
Доки це не виправлено в Server, обирайте дедлайни, довші за час, протягом якого
ваші worker-и можуть не працювати.

:::

Signal, що надходить після дедлайну, однаково приймається й записується, як
описано в [Signal](./signals.md#what-the-server-records-and-refuses). Він не
змінює записаного результату. Код workflow може прочитати його під час
пізнішого очікування.

Тайм-аути задаються цілими секундами. Дедлайн переживає перезапуски worker і
Server, бо це рядок durable timer; див. [Timer-и](./timers.md).

## Які вхідні дані перемагають {#which-input-wins}

Server упорядковує вхідні дані за їхньою позицією в історії, а не за тим, коли
worker їх обчислив:

- Signal, записаний до події `TimerFired` цього очікування, може задовольнити
  очікування, навіть якщо worker застосує його після спрацювання timer.
- Signal, записаний після `TimerFired`, не може задовольнити це очікування.
- Коли предикат можуть задовольнити кілька вхідних даних, перемагають перші
  в історії.

Для такого впорядкування потрібен Native Server 3.27.0 або новіший з
увімкненим упорядкованим створенням очікувань (ordered wait authoring), а
також PHP SDK 3.29.0, Python SDK 2.23.1 або Rust SDK 4.24.0 чи новіші. На
self-hosted Server упорядковане створення очікувань спочатку вимкнене.
Інструкцію з розгортання та правила оновлення див. у
[Упорядкуванні умов із тайм-аутом](../polyglot/workflow-signals.md#timed-condition-order).

## Очікування схвалення протягом 24 годин {#wait-for-approval-for-24-hours}

Кожен приклад чекає до 24 годин на signal `approve` і повертає інший
результат, коли першим минає дедлайн.

<Tabs groupId="sdk-language">
<TabItem value="go" label="Go" default>

```go
package orders

import (
	"errors"
	"time"

	dw "go.durable-workflow.com/sdk"
	"go.durable-workflow.com/sdk/worker"
	"go.durable-workflow.com/sdk/workflow"
)

type Order struct{ ID string }

type Approval struct{ By string }

type approvedByKey struct{}

var (
	ApproveOrder = dw.Workflow[Order, string]("orders.approval")
	Approve      = dw.Signal[Approval]("approve")
)

func Register(registry *worker.Registry) error {
	return errors.Join(
		worker.RegisterWorkflow(registry, ApproveOrder, func(ctx workflow.Context, order Order) (string, error) {
			approvedBy := new(string)
			ctx = workflow.WithValue(ctx, approvedByKey{}, approvedBy)
			approved, err := workflow.AwaitCondition(ctx, workflow.ConditionOptions{
				Key: "order-approved", Revision: "v1", Timeout: 24 * time.Hour,
			}, func() bool { return *approvedBy != "" })
			if err != nil {
				return "", err
			}
			if !approved {
				return order.ID + " timed out", nil
			}
			return order.ID + " approved by " + *approvedBy, nil
		}),
		// The handler runs inside AwaitCondition, with the workflow's values.
		worker.RegisterSignal(registry, ApproveOrder, Approve, func(ctx workflow.Context, input Approval) error {
			*ctx.Value(approvedByKey{}).(*string) = input.By
			return nil
		}),
	)
}
```

`workflow.AwaitSignal` не має дедлайну. Використовуйте `workflow.AwaitCondition`
з `Timeout` і дозвольте обробнику signal змінювати стан, який читає предикат.
`AwaitCondition` повертає `false`, коли перемагає дедлайн. `Timeout` задається
цілими секундами. Див. [Signal-и](../polyglot/go.md#signals) у посібнику з Go
SDK.

</TabItem>
<TabItem value="php" label="PHP">

```php
<?php

use DurableWorkflow\Attribute\Signal;
use DurableWorkflow\Attribute\Workflow;
use DurableWorkflow\Worker\WorkflowContext;

final class OrderApprovalWorkflow
{
    #[Workflow('orders.approval')]
    public function run(WorkflowContext $context, string $orderId): string
    {
        $approved = $context->waitCondition(
            static fn (): bool => $context->signals('approve') !== [],
            key: 'order-approved',
            timeout: '24 hours',
        );
        if (!$approved) {
            return "{$orderId} timed out";
        }
        [$approvedBy] = $context->signals('approve')[0];

        return "{$orderId} approved by {$approvedBy}";
    }

    #[Signal('approve')]
    public function approve(string $approvedBy): void
    {
    }
}
```

`waitCondition()` повертає `false`, коли перемагає дедлайн. Тайм-аут приймає
секунди, рядок тривалості, як-от `'24 hours'`, або `DateInterval`. Див.
[Тривалості](../polyglot/php.md#durations) у посібнику з PHP SDK.

</TabItem>
<TabItem value="python" label="Python">

```python
from durable_workflow import workflow


@workflow.defn(name="orders.approval")
class OrderApproval:
    def __init__(self) -> None:
        self.approved_by: str | None = None

    @workflow.signal("approve")
    def approve(self, approved_by: str) -> None:
        self.approved_by = approved_by

    def run(self, ctx: workflow.WorkflowContext, order_id: str):
        approved = yield ctx.wait_condition(
            lambda: self.approved_by is not None, key="order-approved", timeout=24 * 3600,
        )
        if not approved:
            return f"{order_id} timed out"
        return f"{order_id} approved by {self.approved_by}"
```

`ctx.wait_condition()` повертає (yield) `False`, коли перемагає дедлайн.
Тайм-аут задається в секундах. Див.
[Годинник очікування умов](../polyglot/python.md#condition-wait-clock)
у посібнику з Python SDK.

</TabItem>
<TabItem value="rust" label="Rust">

```rust
use durable_workflow::{json, Worker};
use std::time::Duration;

fn register(worker: &mut Worker) -> durable_workflow::Result<()> {
    worker.register_workflow("orders.approval", |ctx, input| async move {
        let order_id = input[0].as_str().unwrap_or_default().to_owned();
        let approval = ctx
            .next_signal("approve")
            .timeout(Duration::from_secs(24 * 3600))
            .await?;
        match approval {
            Some(arguments) => Ok(json!(format!("{order_id} approved by {}", arguments[0]))),
            None => Ok(json!(format!("{order_id} timed out"))),
        }
    });
    worker.declare_workflow_signals("orders.approval", &["approve"])
}
```

`next_signal(...).timeout(...)` повертає `None`, коли перемагає дедлайн. Для
предиката `wait_condition!(ctx, "key", timeout: ..., predicate)` повертає
`ConditionWaitResult::TimedOut`. Див.
[Дедлайни очікування умов](../polyglot/rust.md#condition-wait-deadlines) у
посібнику з Rust SDK.

</TabItem>
<TabItem value="typescript" label="TypeScript">

```ts title="signal-timer.ts"
import { defineSignal, defineWorkflow } from '@durable-workflow/sdk/workflow';

export const approve = defineSignal<[approvedBy: string]>('approve');

export const orderApproval = defineWorkflow(
  'orders.approval',
  async (ctx, orderId: string) => {
    const approval = await ctx.waitForSignal(approve, { timeout: 24 * 60 * 60 });
    if (approval === null) {
      return `${orderId} timed out`;
    }
    return `${orderId} approved by ${approval[0]}`;
  },
  { signals: [approve] },
);
```

`ctx.waitForSignal()` з `timeout` розв'язується в `null`, коли перемагає
дедлайн. `ctx.condition(key, predicate, { timeout })` розв'язується в `false`.
Обидва тайм-аути задаються цілими секундами. Див.
[Timer-и](../polyglot/typescript.md#timers) у посібнику з TypeScript SDK.

</TabItem>
</Tabs>

## Вибір очікування {#choose-a-wait}

| Очікування на | Що використовувати |
| --- | --- |
| Один іменований signal | Go `AwaitCondition` з обробником signal, PHP `waitCondition()` над `signals()`, Python `wait_condition()`, Rust `next_signal(...).timeout(...)`, TypeScript `waitForSignal(..., { timeout })` |
| Стан, який змінюють кілька signal-ів або update | Очікування умови з тайм-аутом у кожному SDK; див. [Очікування умов](./condition-waits.md) |
| Signal, timer, activity чи дочірній workflow — що завершиться першим | Вибір за першим завершенням; пари для кожного SDK див. в [Індексі можливостей](../capabilities.md) |

Дайте кожному очікуванню умови стабільний ключ, як-от `order-approved`. Replay
звіряє ключ з історією, тож пізніше розгортання не зможе повторно використати
той самий крок для іншого предиката. Змінюйте ключ або його ревізію, коли
змінюється значення предиката; див. [Версіонування](./versioning.md).
