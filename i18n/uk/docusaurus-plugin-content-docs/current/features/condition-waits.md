---
sidebar_position: 6
title: Очікування умов
description: Чекайте, доки предикат над станом workflow не стане істинним, з необов'язковим durable тайм-аутом, у Go, PHP, Python, Rust і TypeScript SDK, і дізнайтеся, як Durable Workflow Server записує очікування.
tags:
  - waits
  - signals
  - timers
keywords:
  - очікування умови
  - await condition
  - тайм-аут очікування умови
---

import Tabs from '@theme/Tabs';
import TabItem from '@theme/TabItem';

# Очікування умов {#condition-waits}

Очікування умови призупиняє workflow, доки предикат над його власним станом
не стане істинним. Обробники signal і update змінюють цей стан, і workflow
продовжує роботу, щойно предикат стає істинним або минає необов'язковий
тайм-аут. Використовуйте його, коли поступ залежить від стану workflow, а не
від одного конкретного повідомлення. Щоб дочекатися наступного signal з певною
назвою, див. [Signal](./signals.md).

## Що записує Server {#what-the-server-records}

Server ніколи не виконує предикат. Worker обчислює його на кожному workflow
task, а Server записує очікування, щоб воно пережило перезапуски worker:

- Коли предикат хибний, worker повертає команду `open_condition_wait`. Вона
  містить `condition_key` і відбиток (fingerprint) предиката, кожен довжиною
  не більше 191 символу, а також необов'язковий `timeout_seconds`. Server
  записує `ConditionWaitOpened`.
- Тайм-аут має бути невід'ємним цілим числом секунд; інакше Server відхиляє
  все завершення. За наявності тайм-ауту Server також планує timer тайм-ауту
  умови. Нуль спрацьовує одразу, а відсутність тайм-ауту означає, що
  очікування не має дедлайну.
- Signal або update, який застосовує запуск, розв'язує відкрите очікування,
  скасовує його timer і дає запуску новий workflow task, на якому worker
  знову обчислює предикат. Якщо timer спрацьовує першим, очікування
  розв'язується як таке, що перевищило тайм-аут, і workflow продовжує роботу
  зі значенням `false`.
- Якщо після пробудження предикат досі хибний, worker знову відкриває
  очікування під тим самим ідентифікатором входження, лише з часом, що
  залишився до першого дедлайну, тож сторонні signal-и ніколи його не
  подовжують. Повторне відкриття входження, яке ще відкрите, нічого нового не
  записує.

Під час replay worker зіставляє кожне очікування за його ключем і відбитком.
Змінюйте відбиток щоразу, коли змінюється зміст предиката, щоб replay
старішого запуску відхиляв новий предикат, а не йшов іншою гілкою.

## Очікування умови {#wait-for-a-condition}

Кожен приклад чекає до години на signal `orders.approve`, а потім повертає,
чи замовлення схвалено.

<Tabs groupId="sdk-language">
<TabItem value="go" label="Go" default>

```go
package approvals

import (
	"time"

	dw "go.durable-workflow.com/sdk"
	"go.durable-workflow.com/sdk/worker"
	"go.durable-workflow.com/sdk/workflow"
)

type Order struct {
	ID string
}

type Approval struct {
	By string
}

var (
	AwaitApproval = dw.Workflow[Order, string]("orders.await-approval")
	Approve       = dw.Signal[Approval]("orders.approve")
)

type approvalKey struct{}

func awaitApproval(ctx workflow.Context, order Order) (string, error) {
	approvedBy := ""
	ctx = workflow.WithValue(ctx, approvalKey{}, &approvedBy)
	approved, err := workflow.AwaitCondition(ctx, workflow.ConditionOptions{
		Key: "orders.approved", Revision: "r1", Timeout: time.Hour,
	}, func() bool { return approvedBy != "" })
	if err != nil {
		return "", err
	}
	if !approved {
		return order.ID + " timed out", nil
	}
	return order.ID + " approved by " + approvedBy, nil
}

func applyApproval(ctx workflow.Context, input Approval) error {
	*ctx.Value(approvalKey{}).(*string) = input.By
	return nil
}

func Register(registry *worker.Registry) error {
	if err := worker.RegisterWorkflow(registry, AwaitApproval, awaitApproval); err != nil {
		return err
	}
	return worker.RegisterSignal(registry, AwaitApproval, Approve, applyApproval)
}
```

`ConditionOptions` потребує `Key` і `Revision`; змінюйте ревізію, коли
змінюється зміст предиката. Тайм-аут — ціле число секунд.

</TabItem>
<TabItem value="php" label="PHP">

```php
<?php

use DurableWorkflow\Attribute\Signal;
use DurableWorkflow\Attribute\Workflow;
use DurableWorkflow\Worker\WorkflowContext;

final class AwaitApprovalWorkflow
{
    #[Workflow('orders.await-approval')]
    public function run(WorkflowContext $context, string $orderId): string
    {
        $approved = $context->waitCondition(
            static fn (): bool => $context->signals('orders.approve') !== [],
            key: 'orders.approved',
            timeout: '1 hour',
        );

        return $approved ? "{$orderId} approved" : "{$orderId} timed out";
    }

    #[Signal('orders.approve')]
    public function approve(): void
    {
        // Declares the signal; run() reads the recorded signals.
    }
}
```

SDK обчислює відбиток за вихідним кодом предиката, тож редагування замикання
змінює відбиток.

</TabItem>
<TabItem value="python" label="Python">

```python
from durable_workflow import workflow


@workflow.defn(name="orders.await-approval")
class AwaitApproval:
    def __init__(self) -> None:
        self.approved_by = None

    @workflow.signal("orders.approve")
    def approve(self, by: str) -> None:
        self.approved_by = by

    def run(self, ctx, order_id):
        approved = yield ctx.wait_condition(
            lambda: self.approved_by is not None,
            key="orders.approved",
            timeout=3600,
        )
        if not approved:
            return f"{order_id} timed out"
        return f"{order_id} approved by {self.approved_by}"
```

SDK обчислює відбиток за модулем, кваліфікованою назвою та вихідним кодом
предиката, тож редагування lambda змінює відбиток.

</TabItem>
<TabItem value="rust" label="Rust">

```rust
use durable_workflow::{json, wait_condition, ConditionWaitResult, Worker};
use std::time::Duration;

pub fn register(worker: &mut Worker) -> durable_workflow::Result<()> {
    worker.register_workflow("orders.await-approval", |ctx, _input| async move {
        let signals = ctx.clone();
        let outcome = wait_condition!(
            ctx,
            "orders.approved",
            timeout: Duration::from_secs(3600),
            move || Ok(!signals.signals("orders.approve")?.is_empty()),
        )
        .await?;
        Ok(json!(match outcome {
            ConditionWaitResult::Satisfied => "approved",
            ConditionWaitResult::TimedOut => "timed out",
        }))
    });
    worker.declare_workflow_signals("orders.await-approval", &["orders.approve"])
}
```

`wait_condition!` обчислює відбиток за шляхом модуля в місці виклику та
токенами предиката. Щоб ідентичність залишалася стабільною під час
переміщення модулів, передайте `ConditionWaitOptions::new(key, identity)` у
`ctx.wait_condition()` і змінюйте ідентичність, коли змінюється предикат.

</TabItem>
<TabItem value="typescript" label="TypeScript">

```ts title="await-approval.ts"
import { defineSignal, defineWorkflow } from '@durable-workflow/sdk/workflow';

export const approve = defineSignal<[by: string]>('orders.approve');

export const awaitApproval = defineWorkflow(
  'orders.await-approval',
  async (ctx, orderId: string) => {
    let approvedBy: string | null = null;
    ctx.setSignalHandler(approve, (by) => {
      approvedBy = by;
    });
    const approved = await ctx.condition('orders.approved', () => approvedBy !== null, { timeout: 3600 });
    return approved ? `${orderId} approved by ${approvedBy}` : `${orderId} timed out`;
  },
  { signals: [approve] },
);
```

Ключ ідентифікує очікування, а не вихідний код предиката. Передавайте нове
значення параметра `revision`, коли змінюється зміст предиката.

</TabItem>
</Tabs>

## Правила для предикатів {#predicate-rules}

- Читайте лише той стан workflow, що надійшов із durable вхідних даних:
  аргументи, signal-и, update-и та результати activity й дочірніх workflow.
- Не викликайте з предиката activity, timer-и чи інші durable операції й не
  читайте в ньому годинник, випадкові значення або зовнішній стан.
- Дайте кожному логічному очікуванню власний стабільний ключ. Два очікування
  можуть мати спільний ключ, але окремий ключ робить історію та Waterline
  зрозумілішими.
- Викликайте очікування умов лише з коду workflow, ніколи з activity.

Якщо очікування має дедлайн, тримайте worker запущеним: інакше дедлайн може
випередити signal або update, навіть якщо той надійшов вчасно. Див. [Signal +
Timer](./signal+timer.md).

Очікування умови з тайм-аутом — це форма signal-очікування з дедлайном; див.
[Signal + Timer](./signal+timer.md). Щоб змінювати предикат між
розгортаннями, див. [Керування версіями](./versioning.md).
