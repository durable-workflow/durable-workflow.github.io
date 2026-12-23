---
sidebar_position: 6
title: Очікування умови
description: Дайте workflow чекати, доки щось не справдиться, наприклад схвалення, з обмеженням часу або без нього, у Go, PHP, Python, Rust і TypeScript.
tags:
  - waits
  - signals
  - timers
  - human-in-the-loop
keywords:
  - очікування умови
  - signal з тайм-аутом
  - тайм-аут схвалення
  - очікування з дедлайном
---

import Tabs from '@theme/Tabs';
import TabItem from '@theme/TabItem';

# Очікування умови {#condition-waits}

Workflow часто чекає на щось ззовні, наприклад на схвалення. Поки очікування
відкрите, воно нічого не коштує: жоден worker не зайнятий, і воно переживає
перезапуски worker і Server.

Ви задаєте для очікування умову, зазвичай перевірку того, що змінили
[signal](./signals.md) і [update](./updates.md). Workflow іде далі, коли умова
справджується або коли вийшов час. Результат показує, що саме з цих двох
сталося.

## Очікування схвалення протягом 24 годин {#wait-with-a-time-limit}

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
з `Timeout`, а стан, який читає предикат, змінюйте в обробнику signal.
`AwaitCondition` повертає `false`, коли дедлайн настає раніше. `Timeout`
задається в цілих секундах. Див.
[Signals](https://go.durable-workflow.com/sdk/workflow/#AwaitSignal) у
документації Go.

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

`waitCondition()` повертає `false`, коли дедлайн настає раніше. Тайм-аут приймає
секунди, рядок тривалості, як-от `'24 hours'`, або `DateInterval`. Див.
[Тривалості](https://php.durable-workflow.com/build/workflows-activities/#durations)
у документації PHP.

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

`ctx.wait_condition()` дає `False`, коли дедлайн настає раніше. Тайм-аут
задається в секундах. Див. [Очікування
умов](https://python.durable-workflow.com/guides/workflows/#the-time) у документації Python SDK.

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
            Some(arguments) => {
                let approved_by = arguments[0].as_str().unwrap_or_default();
                Ok(json!(format!("{order_id} approved by {approved_by}")))
            }
            None => Ok(json!(format!("{order_id} timed out"))),
        }
    });
    worker.declare_workflow_signals("orders.approval", &["approve"])
}
```

`next_signal(...).timeout(...)` повертає `None`, коли дедлайн настає раніше. Для
предиката `wait_condition!(ctx, "key", timeout: ..., predicate)` повертає
`ConditionWaitResult::TimedOut`. Див. [Строки очікування
умови](https://rust.durable-workflow.com/durable_workflow/struct.WorkflowContext.html#method.wait_condition)
у документації Rust.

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

`ctx.waitForSignal()` з `timeout` дає `null`, коли дедлайн настає раніше.
`ctx.condition(key, predicate, { timeout })` дає `false`. Обидва тайм-аути
задаються в цілих секундах. Див. [`ctx.condition()`](https://typescript.durable-workflow.com/api/sdk/workflow/WorkflowContext/#condition) у довіднику TypeScript API.

</TabItem>
</Tabs>

Не задавайте обмеження часу, щоб чекати стільки, скільки потрібно. Обмеження
часу задаються в цілих секундах.

## Що перемагає, коли стається і те, і те {#which-input-wins}

Вирішує перший запис в історії:

- Перемагає signal або update, який дійшов до Server до закінчення часу, навіть
  якщо тоді не працював жоден worker. У такому разі очікування лишається
  відкритим і після закінчення часу, доки worker не повернеться.
  Це діє від Server 3.75.1.
- Signal, що надійшов пізніше, не змінює результату. Server усе одно його
  записує, і workflow може прочитати його під час пізнішого очікування.

Signal, після якого умова не справджується, не продовжує обмеження часу.

## Правила для умови {#predicate-rules}

- Читайте лише власний стан workflow: його вхідні дані, signal, update і
  результати його кроків.
- Не починайте в ній кроків і не читайте годинника, випадкових значень чи
  будь-чого поза workflow.
- Дайте кожному очікуванню власний ключ, наприклад `order-approved`. Коли
  змінюєте зміст умови, використовуйте новий ключ за `patched()`. Див. [Зміна
  workflow, поки запуски відкриті](./versioning.md).

## Очікування іншого {#choose-a-wait}

| Чекати на | Використовуйте |
| --- | --- |
| Один signal, хоч би що в ньому було | [Signal](./signals.md) |
| Певний проміжок часу | [Timer-и](./timers.md) |
| Перший із кількох кроків, наприклад activity або timer | [Очікування першого завершення](./concurrency.md#selection) |
| Щось, про що треба запитувати знову й знову | [Опитування зовнішньої системи](../polyglot/polling-patterns.md) |

В історії очікування має вигляд `ConditionWaitOpened` з timer, а потім
`ConditionWaitSatisfied` або `TimerFired` і `ConditionWaitTimedOut`.
