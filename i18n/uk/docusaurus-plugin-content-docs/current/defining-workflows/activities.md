---
sidebar_position: 2
title: Activity
description: Визначте activity, викличте її з workflow з повторними спробами й тайм-аутами, зробіть її безпечною для подвійного виконання та припиніть повторні спроби після невдачі, яку не виправити, у Go, PHP, Python, Rust і TypeScript.
tags:
  - activities
  - retries
  - timeouts
keywords:
  - визначити activity
  - політика повторних спроб activity
  - тайм-аут activity
  - ключ ідемпотентності
  - помилка без повторних спроб
---

import Tabs from '@theme/Tabs';
import TabItem from '@theme/TabItem';

# Activity {#activities}

Activity — це крок, який торкається чогось поза workflow, наприклад запиту до
API, запису в базу даних або електронного листа. Server ставить її в task queue,
worker її виконує, а результат потрапляє в історію. Під час replay workflow
отримує записаний результат, і activity не виконується знову.

## Визначення та виклик activity {#define-and-call}

Кожен приклад визначає `orders.charge` і викликає її в черзі `payments`.
Дозволено п'ять спроб із затримками 1, 2, 4 і 8 секунд між ними та 30 секунд на
кожну спробу.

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


</TabItem>
</Tabs>

Її може виконати будь-який worker, що опитує цю чергу й знає цю activity,
будь-якою з п'яти мов. Не вказуйте черги, щоб використати чергу самого workflow.

## Повторні спроби й тайм-аути {#options}

**Activity повторюється, доки не вдасться.** Після невдачі Server чекає 1 секунду, потім 2, 4
і так далі, щонайбільше 100 секунд. Так само він діє, коли worker аварійно завершується.
Задайте тайм-аут start-to-close, щоб він помітив втрату worker.

Ваш workflow бачить невдачу, лише коли activity здається. Скажіть, коли це має статися:

- **Її не можна виконувати двічі,** наприклад надсилання листа: дозвольте 1 спробу й обробіть
  невдачу у workflow.
- **Повторна спроба не допоможе,** наприклад з відхиленою карткою:
  [позначте помилку як таку, що не підлягає повторним спробам](#portable-activity-failures).
- **Результат згодом стає непотрібним:** обмежте кількість спроб або час на всю activity.

| Параметр | Go | PHP | Python | Rust | TypeScript |
| --- | --- | --- | --- | --- | --- |
| Черга | `TaskQueue: "payments"` | `'queue' => 'payments'` | `queue="payments"` | `.task_queue("payments")` | `taskQueue: 'payments'` |
| Кількість спроб разом із першою | `RetryPolicy: &workflow.ActivityRetryPolicy{MaxAttempts: 5}` | `'retry_policy' => ['max_attempts' => 5]` | `ActivityRetryPolicy(max_attempts=5)` | `ActivityRetryPolicy::new(5)` | `retryPolicy: { maxAttempts: 5 }` |
| Затримки між спробами | `Backoff: []time.Duration{..}` у `RetryPolicy`, цілі секунди | `'backoff_seconds' => [1, 2, 4]` у `retry_policy`, цілі секунди | `backoff_seconds=[1, 2, 4]`, цілі секунди, або `ActivityRetryPolicy.exponential(..)` | `.backoff_intervals([..])` зі значеннями `Duration` або `.exponential_backoff(initial, coefficient, maximum)` | `backoffSeconds: [1, 2, 4]` у `retryPolicy`, цілі секунди |
| Типи невдач без повторних спроб | `NonRetryableErrorTypes: []string{..}` у `RetryPolicy` | `'non_retryable_error_types' => [..]` у `retry_policy` | `non_retryable_error_types=[..]` | `.non_retryable_error_types([..])` або `.non_retryable_error_type(..)` | `nonRetryableErrorTypes: [..]` у `retryPolicy` |
| Одна спроба від початку до кінця | `StartToCloseTimeout: 30 * time.Second` | `'start_to_close_timeout' => 30` | `start_to_close_timeout=30` | `.start_to_close_timeout(Duration)` | `startToCloseTimeout: 30` |
| Очікування в черзі до початку спроби | `ScheduleToStartTimeout: time.Minute` | `'schedule_to_start_timeout' => 60` | `schedule_to_start_timeout=60` | `.schedule_to_start_timeout(Duration)` | `scheduleToStartTimeout: 60` |
| Уся activity з усіма спробами | `ScheduleToCloseTimeout: 10 * time.Minute` | `'schedule_to_close_timeout' => 600` | `schedule_to_close_timeout=600` | `.schedule_to_close_timeout(Duration)` | `scheduleToCloseTimeout: 600` |
| Найдовший проміжок між heartbeat | `HeartbeatTimeout: 15 * time.Second` | `'heartbeat_timeout' => 15` | `heartbeat_timeout=15` | `.heartbeat_timeout(Duration)` | `heartbeatTimeout: 15` |

- **Одиниці:** Server рахує цілими секундами. Go і TypeScript не приймають
  дробових значень, інші SDK округлюють угору.
- **Затримок менше, ніж повторних спроб:** остання затримка повторюється.
- **Тайм-аут не задано:** кожна спроба отримує одну годину. Namespace може мати
  власне значення, `default_activity_start_to_close_timeout_seconds`.
- **Політика без кількості спроб** не має обмеження, але `ActivityRetryPolicy` у Python
  дозволяє три.
- **Політика без затримок** чекає, як описано вище. Порожній список повторює одразу.
- **Activity зберігає параметри, з якими її запущено,** навіть якщо потім ви
  зміните код.

Activity, що триває кілька хвилин, має надсилати
[heartbeat](../features/heartbeats.md). Тоді Server помічає втрату worker за
лічені секунди. Усі тайм-аути та їхню взаємодію описано в розділі
[Тайм-аути](../features/timeouts.md#activity-timeouts).

## Як зробити подвійне виконання безпечним {#idempotency-and-durable-identity}

Спроба може закінчити роботу й бути втраченою, перш ніж повідомить про
результат. Тоді наступна спроба виконує цю роботу знову. Передайте іншій системі
**ідентифікатор виконання** як ключ ідемпотентності. Він однаковий для всіх
спроб однієї activity:

| SDK | Ідентифікатор виконання | Ідентифікатор і номер спроби | Workflow і запуск, яким вона належить |
| --- | --- | --- | --- |
| Go | `worker.ActivityInfoFromContext(ctx)` `.ExecutionID` | `.AttemptID`, `.AttemptNumber` | `.WorkflowID`, `.RunID` |
| PHP | `$context->activityExecutionId` | `$context->activityAttemptId`, `$context->attemptNumber` | `$context->workflowId`, `$context->runId` |
| Python | `activity.context().info.activity_execution_id` | `.activity_attempt_id`, `.attempt_number` | `.workflow_id`, `.run_id` |
| Rust | `ctx.activity_execution_id()` | `ctx.activity_attempt_id`, `ctx.attempt_number` | `ctx.workflow_id()`, `ctx.run_id()` |
| TypeScript | `ctx.info.activityExecutionId` | `ctx.info.activityAttemptId`, `ctx.info.attemptNumber` | `ctx.info.workflowId`, `ctx.info.runId` |

Що виконується один раз, а що може виконатися двічі, пояснюють [Гарантії
виконання](../constraints/execution-guarantees.md).

## Припинення повторних спроб {#portable-activity-failures}

Деякі невдачі не зникають після ще однієї спроби. Дайте такій невдачі тип і
позначте її як непридатну для повторних спроб:

<Tabs groupId="sdk-language">
<TabItem value="go" label="Go" default>

```go
return "", &dw.ApplicationError{
	Type:         "ledger.period_closed",
	Message:      "The ledger period is closed.",
	NonRetryable: true,
}
```

</TabItem>
<TabItem value="php" label="PHP">

```php
use DurableWorkflow\Exception\ActivityFailure;

throw ActivityFailure::nonRetryable('ledger.period_closed', 'The ledger period is closed.');
```

</TabItem>
<TabItem value="python" label="Python">

```python
from durable_workflow import ActivityFailure

raise ActivityFailure("ledger.period_closed", "The ledger period is closed.", non_retryable=True)
```

</TabItem>
<TabItem value="rust" label="Rust">

```rust
use durable_workflow::ActivityError;

return Err(ActivityError::new("ledger.period_closed", "The ledger period is closed.")
    .non_retryable(true)
    .into());
```

</TabItem>
<TabItem value="typescript" label="TypeScript">

```ts
import { ApplicationFailure } from '@durable-workflow/sdk';

throw ApplicationFailure.nonRetryable('The ledger period is closed.', 'ledger.period_closed');
```

</TabItem>
</Tabs>

Це може вирішити й workflow. Додайте тип до політики повторних спроб, як у рядку
«Типи невдач без повторних спроб» вище. Тип має точно збігатися. Як workflow
обробляє помилку, показує сторінка [Помилки й
відновлення](../failures-and-recovery.md).

## Який різновид activity обрати {#choosing-a-primitive}

| Вам потрібно | Використовуйте |
| --- | --- |
| Віддалений виклик, повільна робота або окремі worker-и | Activity, як на цій сторінці |
| Щось коротке, без task queue | [Локальну activity](../features/local-activities.md) |
| Кілька activity на одній машині, заради файлу або GPU | [Сесію worker](../features/worker-sessions.md) |
| Лише випадкове значення або новий ідентифікатор | [Side effect](../features/side-effects.md) |
