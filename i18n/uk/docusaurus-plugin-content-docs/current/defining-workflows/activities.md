---
sidebar_position: 2
title: Activity
description: Визначайте activity для побічних ефектів, викликайте їх із коду workflow з повторними спробами, тайм-аутами й маршрутизацією task queue та використовуйте їхню durable ідентичність для ідемпотентності.
tags:
  - authoring
  - activities
  - retries
keywords:
  - activity durable workflow
  - параметри activity
  - ідентифікатор виконання activity
---

import Tabs from '@theme/Tabs';
import TabItem from '@theme/TabItem';

# Activity {#activities}

Activity — це одиниця роботи з побічними ефектами, наприклад запит до API,
запис у базу даних або електронний лист. Activity виконуються на ваших
worker-ах, як і workflow, але для них не виконується replay. Server планує їх,
повторює спроби, контролює їхні дедлайни та записує їхній результат в історію
workflow.

:::note Контракт durable виконання
Звичайна activity — це task у task queue, який може забрати будь-який worker,
що реєструє її тип. [Локальні activity](/docs/features/local-activities)
виконують коротку activity всередині worker workflow під час workflow task і
все одно записують історію activity. [Сесії worker](/docs/features/worker-sessions)
утримують кілька викликів activity на одному worker. [Sticky execution](/docs/features/sticky-execution)
— це оптимізація replay, а не контракт коректності. Точні контракти описано в
[Моделі виконання activity](/docs/features/activity-execution-model).
:::

## Що записує Server {#what-the-server-records}

Коли код workflow викликає activity, worker повертає команду
`schedule_activity`. Потім Server:

- записує подію `ActivityScheduled` і створює **виконання activity** зі
  стабільним `activity_execution_id`;
- ставить activity task у `queue` команди або в task queue workflow, якщо
  виклик її не вказує;
- створює одну **спробу** з власним `activity_attempt_id` щоразу, коли worker
  забирає task, і передає цю спробу в оренду (lease) цьому worker;
- записує політику повторних спроб і тайм-аути разом із командою, повторює
  невдалу спробу за цією записаною політикою та завершує невдачею спробу, чий
  дедлайн минув;
- один раз записує `ActivityCompleted` або `ActivityFailed` і пробуджує
  workflow новим workflow task.

У Native Server 3.35.0 і новіших activity, яка не задає жодного з тайм-аутів
start-to-close, schedule-to-close і heartbeat, отримує
[типовий дедлайн в одну годину](../polyglot/activity-options.md#default-remote-activity-deadline).
Server відхиляє запізніле завершення від уже закритої спроби, наприклад тому,
що строк її оренди минув.

## Визначення та виклик activity {#define-and-call}

Кожен приклад визначає `orders.charge` і викликає її з workflow у черзі
`payments` з п'ятьма спробами, затримками між повторами 1, 2, 4 і 8 секунд та
обмеженням 30 секунд на кожну спробу.

<Tabs groupId="sdk-language">
<TabItem value="go" label="Go" default>

```go
package orders

import (
	"context"
	"time"

	dw "go.durable-workflow.com/sdk"
	"go.durable-workflow.com/sdk/worker"
	"go.durable-workflow.com/sdk/workflow"
)

type ChargeInput struct {
	OrderID string
	Amount  int64
}

var Charge = dw.Activity[ChargeInput, string]("orders.charge")

func charge(ctx context.Context, input ChargeInput) (string, error) {
	worker.ActivityLogger(ctx).Info("charging", "order", input.OrderID)
	return "receipt-" + input.OrderID, nil
}

func chargeOrder(ctx workflow.Context, input ChargeInput) (string, error) {
	return workflow.CallActivityWithOptions(ctx, Charge, input, workflow.ActivityOptions{
		TaskQueue:           "payments",
		StartToCloseTimeout: 30 * time.Second,
		RetryPolicy: &workflow.ActivityRetryPolicy{
			MaxAttempts: 5,
			Backoff:     []time.Duration{1 * time.Second, 2 * time.Second, 4 * time.Second, 8 * time.Second},
		},
	})
}
```

Зареєструйте функцію за допомогою `worker.RegisterActivity(&registry, Charge, charge)`.
Див. [Activity](../polyglot/go.md#activities) у посібнику з Go SDK.

</TabItem>
<TabItem value="php" label="PHP">

```php
<?php

use DurableWorkflow\Attribute\Activity;
use DurableWorkflow\Attribute\Workflow;
use DurableWorkflow\Worker\ActivityContext;
use DurableWorkflow\Worker\WorkflowContext;

final class PaymentActivities
{
    #[Activity('orders.charge')]
    public function charge(ActivityContext $context, string $orderId, int $amount): string
    {
        return "receipt-{$orderId}";
    }
}

final class ChargeOrderWorkflow
{
    #[Workflow('orders.charge-order')]
    public function run(WorkflowContext $context, string $orderId, int $amount): string
    {
        return $context->activity('orders.charge', [$orderId, $amount], [
            'queue' => 'payments',
            'start_to_close_timeout' => 30,
            'retry_policy' => [
                'max_attempts' => 5,
                'backoff_seconds' => [1, 2, 4, 8],
            ],
        ]);
    }
}
```

Див. [Контекст повторних спроб activity і запуск-власник](../polyglot/php.md#activity-retry-context)
у посібнику з PHP SDK.

</TabItem>
<TabItem value="python" label="Python">

```python
from durable_workflow import ActivityRetryPolicy, activity, workflow


@activity.defn(name="orders.charge")
async def charge(order_id: str, amount: int) -> str:
    return f"receipt-{order_id}"


@workflow.defn(name="orders.charge-order")
class ChargeOrderWorkflow:
    def run(self, ctx, order_id, amount):
        return (yield ctx.schedule_activity(
            "orders.charge",
            [order_id, amount],
            queue="payments",
            start_to_close_timeout=30,
            retry_policy=ActivityRetryPolicy(max_attempts=5, backoff_seconds=[1, 2, 4, 8]),
        ))
```

Див. [Визначення activity](../polyglot/python.md#defining-activities) у
посібнику з Python SDK.

</TabItem>
<TabItem value="rust" label="Rust">

```rust
use std::time::Duration;

use durable_workflow::{ActivityOptions, ActivityRetryPolicy, Worker};

pub fn register(worker: &mut Worker) {
    worker.register_typed_activity_args(
        "orders.charge",
        |_ctx, (order_id, _amount): (String, u64)| async move {
            Ok(format!("receipt-{order_id}"))
        },
    );

    worker.register_workflow("orders.charge-order", |ctx, input| async move {
        ctx.activity_with_options(
            "orders.charge",
            ActivityOptions::new()
                .task_queue("payments")
                .start_to_close_timeout(Duration::from_secs(30))
                .retry_policy(
                    ActivityRetryPolicy::new(5).backoff_intervals([1, 2, 4, 8].map(Duration::from_secs)),
                ),
            input,
        )
        .await
    });
}
```

Див. [Позиційні аргументи activity](../polyglot/rust.md#positional-activity-arguments)
і [Затримки повторних спроб activity](../polyglot/rust.md#activity-retry-backoff) у
посібнику з Rust SDK.

</TabItem>
<TabItem value="typescript" label="TypeScript">

```ts title="charge.ts"
import { implementActivity } from '@durable-workflow/sdk/worker';
import { defineActivity, defineWorkflow, withActivityOptions } from '@durable-workflow/sdk/workflow';

export const charge = defineActivity<[orderId: string, amount: number], string>('orders.charge');

export const chargeActivity = implementActivity(charge, async (_ctx, orderId, _amount) => `receipt-${orderId}`);

export const chargeOrder = defineWorkflow('orders.charge-order', async (ctx, orderId: string, amount: number) => {
  return ctx.activity(
    withActivityOptions(charge, {
      taskQueue: 'payments',
      startToCloseTimeout: 30,
      retryPolicy: { maxAttempts: 5, backoffSeconds: [1, 2, 4, 8] },
    }),
    orderId,
    amount,
  );
});
```

Параметри також можна задати один раз на посиланні за допомогою
`defineActivity(name, options)`. Див. [Activity](../polyglot/typescript.md#activities)
у посібнику з TypeScript SDK.

</TabItem>
</Tabs>

[Параметри activity у різних SDK](../polyglot/activity-options.md) зіставляє
кожен параметр, його одиницю виміру та поле Server, яке він задає.

## Ідемпотентність і durable ідентичність {#idempotency-and-durable-identity}

Та сама логічна activity може виконатися більше одного разу. Коли спроба
завершується невдачею, перевищує тайм-аут або втрачає свій worker, Server
починає ще одну, якщо це дозволяє
[політика повторних спроб](../polyglot/activity-options.md#default-attempts). Без
політики спроба лише одна, але й вона може зробити свою роботу й загубитися,
перш ніж повідомить про результат. Тому ефект має бути безпечним для
повторення. Кожна спроба несе ідентичність, яку призначив Server:

- **Ідентифікатор виконання activity** позначає одну логічну activity в усіх
  її повторних спробах. Використовуйте його як ключ ідемпотентності для
  віддаленої системи.
- **Ідентифікатор спроби** позначає одну спробу. Використовуйте його лише
  тоді, коли віддалена система має розрізняти спроби.
- **Номер спроби** рахує спроби, починаючи з 1.

| SDK | Ідентифікатор виконання | Ідентифікатор і номер спроби | Workflow і запуск-власник |
| --- | --- | --- | --- |
| Go | `worker.ActivityInfoFromContext(ctx)` `.ExecutionID` | `.AttemptID`, `.AttemptNumber` | `.WorkflowID`, `.RunID` |
| PHP | `$context->activityExecutionId` | `$context->activityAttemptId`, `$context->attemptNumber` | `$context->workflowId`, `$context->runId` |
| Python | `activity.context().info.activity_execution_id` | `.activity_attempt_id`, `.attempt_number` | `.workflow_id`, `.run_id` |
| Rust | `ctx.activity_execution_id()` | `ctx.activity_attempt_id`, `ctx.attempt_number` | `ctx.workflow_id()`, `ctx.run_id()` |
| TypeScript | `ctx.info.activityExecutionId` | `ctx.info.activityAttemptId`, `ctx.info.attemptNumber` | `ctx.info.workflowId`, `ctx.info.runId` |

Worker може завершити віддалену роботу, втратити оренду й повідомити про це
із запізненням. Тоді Server відхиляє запізніле повідомлення, бо цю спробу вже
закрито, але віддалений ефект при цьому міг уже відбутися. Див.
[Гарантії виконання та ідемпотентність](/docs/constraints/execution-guarantees),
[Heartbeat](/docs/features/heartbeats) і
[Збої та відновлення](/docs/failures-and-recovery).

## Локальні activity і side effects {#local-activities-and-side-effects}

[Локальна activity](/docs/features/local-activities) виконує коротку
ідемпотентну activity всередині worker workflow під час workflow task. Вона
все одно записує історію activity, повторні спроби й тайм-аути, але не
використовує task queue і тайм-аут schedule-to-start, бо activity task не
створюється.

Щоб записати безпечне для replay значення, наприклад випадковий ідентифікатор,
без виконання activity, використовуйте натомість
[side effect](/docs/features/side-effects).
