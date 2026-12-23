---
sidebar_position: 19
title: Тайм-аути
description: Тайм-аути виконання та запуску workflow, очищення за дедлайном, оренда workflow task і тайм-аути activity в тому вигляді, як Durable Workflow Server їх записує та контролює, з прикладами для Go, PHP, Python, Rust і TypeScript SDK.
tags:
  - timeouts
  - deadlines
  - activities
keywords:
  - тайм-аут виконання workflow
  - тайм-аут запуску workflow
  - тайм-аут activity
---

import Tabs from '@theme/Tabs';
import TabItem from '@theme/TabItem';
import SdkSupport from '@site/src/components/SdkSupport';

# Тайм-аути {#timeouts}

Server контролює три види дедлайнів:

- **Тайм-аути workflow** обмежують, як довго може тривати workflow: усе
  виконання або кожен запуск.
- **Оренда workflow task** обмежує, як довго один worker може утримувати
  один workflow task.
- **Тайм-аути activity** обмежують, як довго activity може чекати,
  виконуватися або обходитися без heartbeat.

Кожен дедлайн є durable станом Server. Він діє й після завершення процесу,
який його задав, і жоден SDK чи worker не контролює його замість Server.

## Тайм-аути workflow {#workflow-timeouts}

Старт може задати два необов'язкові тайм-аути в цілих секундах:

- **`execution_timeout_seconds`** обмежує весь workflow, охоплюючи всі
  запуски. Server обчислює дедлайн виконання один раз, під час старту, і
  кожен запуск, що продовжується як новий (continue-as-new), зберігає його.
- **`run_timeout_seconds`** обмежує один запуск. Server обчислює новий
  дедлайн запуску щоразу, коли починається запуск, зокрема після
  continue-as-new.

Server приймає кожен тайм-аут від 1 до 3 153 600 000 секунд і відхиляє будь-яке
інше значення з `422`. Без тайм-ауту запуск не має дедлайну цього виду, якщо
простір імен не задає `max_workflow_execution_timeout_seconds` або
`max_workflow_run_timeout_seconds`. Максимум простору імен підставляється
замість пропущеного тайм-ауту й обрізає більший, і тоді відповідь на старт і
подія `WorkflowStarted` містять `workflow_timeout_limits` із запитаним,
максимальним і фактичним значеннями. Пізніша зміна простору імен не пересуває
наявних дедлайнів. Describe показує тайм-аути й обидва дедлайни. Дочірні
workflow приймають ті самі два тайм-аути у своїх параметрах старту, де
тайм-аут запуску не може перевищувати тайм-аут виконання.

### Задання тайм-аутів workflow під час старту {#set-workflow-timeouts}

Кожен приклад запускає `orders.await-payment` з 24-годинним тайм-аутом
виконання та одногодинним тайм-аутом запуску.

<Tabs groupId="sdk-language">
<TabItem value="go" label="Go" default>

```go
package orders

import (
	"context"
	"time"

	"go.durable-workflow.com/sdk/client"
)

func StartAwaitPayment(ctx context.Context, sdk *client.Client) error {
	_, err := sdk.StartNamed(ctx, "orders.await-payment", client.StartOptions{
		WorkflowID:       "order-42",
		TaskQueue:        "orders",
		ExecutionTimeout: 24 * time.Hour,
		RunTimeout:       time.Hour,
	}, "order-42")
	return err
}
```

Кожен тайм-аут — це `time.Duration` у цілих секундах; нуль залишає його
незаданим. `ScheduleAction` розкладу задає `ExecutionTimeout` і `RunTimeout`
для запусків, які він стартує; див. [Розклади](./schedules.md).

</TabItem>
<TabItem value="php" label="PHP">

```php
<?php

use DurableWorkflow\Client;

function startAwaitPayment(Client $client): void
{
    $client->startWorkflow(
        workflowType: 'orders.await-payment',
        workflowId: 'order-42',
        taskQueue: 'orders',
        input: ['order-42'],
        executionTimeoutSeconds: 86_400,
        runTimeoutSeconds: 3_600,
    );
}
```

</TabItem>
<TabItem value="python" label="Python">

```python
from durable_workflow import Client


async def start_await_payment(client: Client) -> None:
    await client.start_workflow(
        workflow_type="orders.await-payment",
        task_queue="orders",
        workflow_id="order-42",
        input=["order-42"],
        execution_timeout_seconds=86_400,
        run_timeout_seconds=3_600,
    )
```

</TabItem>
<TabItem value="rust" label="Rust">

```rust
use durable_workflow::{json, Client, Result, WorkflowStartOptions};

pub async fn start_await_payment(client: &Client) -> Result<()> {
    client
        .start_workflow_with_options(
            "orders.await-payment",
            "orders",
            "order-42",
            WorkflowStartOptions::new()
                .execution_timeout_seconds(86_400)
                .run_timeout_seconds(3_600),
            json!(["order-42"]),
        )
        .await?;
    Ok(())
}
```

Передайте `0`, щоб залишити тайм-аут незаданим. Локальний
`WorkflowResultOptions::timeout` лише припиняє очікування на боці того, хто
викликає; він не змінює запуск.

</TabItem>
<TabItem value="typescript" label="TypeScript">

```ts title="start-await-payment.ts"
import { Client } from '@durable-workflow/sdk/client';

export async function startAwaitPayment(client: Client): Promise<void> {
  await client.start('orders.await-payment', {
    workflowId: 'order-42',
    taskQueue: 'orders',
    args: ['order-42'],
    executionTimeoutSeconds: 86_400,
    runTimeoutSeconds: 3_600,
  });
}
```

</TabItem>
</Tabs>

### Що відбувається, коли минає дедлайн {#timeout-outcome-and-cleanup}

Коли минає дедлайн виконання або запуску, Server закриває запуск в одній
транзакції:

- скасовує відкриті workflow task-и запуску, відкриті activity (з
  `ActivityCancelled`) і очікувані timer-и (з `TimerCancelled`);
- записує невдачу з категорією `timeout`, встановлює статус запуску `failed`
  із причиною закриття `timed_out` і додає термінальну подію
  `WorkflowTimedOut`, чий `timeout_kind` має значення `execution_timeout` або
  `run_timeout`;
- застосовує політику закриття батьківського workflow до кожного відкритого
  дочірнього, а якщо запуск сам є дочірнім, записує результат у його
  батьківський workflow, тож очікування батьківського workflow на нього
  завершується.

Server не відновлює спершу код workflow. Блоки catch, блоки `finally` і
компенсації saga у workflow не виконуються, коли Server застосовує дедлайн.
Скасування виконання activity не скасовує ефекту, який вона вже спричинила,
тож тримайте activity ідемпотентними.

Коли очищення має відбутися до бізнес-дедлайну, використовуйте коротший
durable timer або очікування з тайм-аутом у коді workflow, виконайте там
очищення, а тайм-аут workflow залиште останнім запобіжником; див.
[Saga](./sagas.md). Залиште до запобіжника час на повторні спроби activity і
планування worker. Клієнти бачать запуск, що перевищив тайм-аут, як невдалий
результат; Rust, наприклад, повертає `Error::WorkflowTimedOut` з причиною
`execution_timeout` або `run_timeout`.

## Очищення за дедлайном {#timeout-cleanup}

Натомість запуск може зарезервувати останню частину свого тайм-ауту для
очищення, якщо стартує з `timeout_cleanup_seconds` (від 1 до 86 400). Цей
резерв береться з наявного тайм-ауту й ніколи не додає часу після нього:

- Старт потребує тайм-ауту виконання або запуску, а резерв має бути меншим за
  кожен заданий тайм-аут. З `execution_timeout_seconds: 3600` і
  `timeout_cleanup_seconds: 300` робота отримує 55 хвилин, а очищення —
  останні 5. Обирайте значно більше за 60 секунд: деякі версії SDK
  [можуть втратити коротше очищення](./cancel-and-terminate.md#cleanup-steps).
- Server приймає старт, лише коли живий worker у task queue оголошує
  можливість `timeout_cleanup`. Інакше він відхиляє старт з
  `422 timeout_cleanup_not_supported` і нічого не записує.
- Коли worker помічає робочий дедлайн, Server записує
  `WorkflowTimeoutCleanupStarted`, і workflow отримує переривання
  кооперативного скасування свого SDK з причиною `timeout` на наступному
  нерозв'язаному durable очікуванні. Тоді код workflow може виконати
  компенсацію всередині cancellation shield.
- Запуск усе одно закривається як `failed` з причиною закриття `timed_out` і
  термінальною подією `WorkflowTimedOut`. Об'єкт `timeout_cleanup` у цій події
  та `run.timeout_cleanup` у describe записують результат очищення:
  `completed`, `failed`, `expired` (сам тайм-аут минув раніше, ніж
  завершилося очищення) або `preempted` (його перервали негайне скасування чи
  припинення).

`completed` означає, що код workflow повернув значення або повторно кинув
переривання до дедлайну очищення. Це не доводить, що код очищення
виконався: якщо очікування, на якому був заблокований workflow, уже
розв'язалося, код може повернути значення, не отримавши переривання. Робіть
компенсацію ідемпотентною й виконуйте її на кожному шляху, який може
повернути значення після робочого дедлайну.

Worker-и оголошують `timeout_cleanup`, коли ввімкнено кооперативне скасування:
Go SDK 1.20.0 і новіші, PHP SDK 3.32.0 і новіші, Python SDK 2.24.0 і новіші
та Rust SDK 4.25.0 і новіші. Worker-и TypeScript SDK 0.3.0 і новіших, що
виконують workflows, оголошують її без явного ввімкнення. Під час прийняття старту
перевіряється лише те, що її підтримує щонайменше один живий worker у
черзі, тож оновіть кожен worker у черзі, перш ніж запускати там запуски з
`timeout_cleanup_seconds`.

Усі п'ять SDK задають цей запас часу під час старту, signal-with-start і
старту дочірнього workflow: <SdkSupport feature="timeout_cleanup_on_start" />. Кожен із них перевіряє запас часу перед
надсиланням і повідомляє про відмову `422` власною помилкою:

| SDK | Старт і signal-with-start | Дочірній workflow | Відмова `422` |
| --- | --- | --- | --- |
| Go | `client.StartOptions.TimeoutCleanup` у `client.Start`, `StartNamed` і `client.SignalWithStart` | `workflow.ChildWorkflowOptions.TimeoutCleanup` | `*client.Error`, чий `Code` — `timeout_cleanup_not_supported` |
| PHP | `timeoutCleanupSeconds` у `startWorkflow()` і `signalWithStart()` | параметр дочірнього workflow `timeout_cleanup_seconds` | `TimeoutCleanupNotSupported` |
| Python | `timeout_cleanup_seconds=` у `start_workflow()`, `signal_with_start()` і `prepare_signal_with_start()` | `ctx.start_child_workflow(..., timeout_cleanup_seconds=...)` | `TimeoutCleanupNotSupported` з `task_queue` |
| Rust | `WorkflowStartOptions::timeout_cleanup_seconds` | `ChildWorkflowOptions::timeout_cleanup_seconds` | `Error::TimeoutCleanupNotSupported` з чергою завдань |
| TypeScript | `timeoutCleanupSeconds` у `client.start()` і `client.signalWithStart()` | параметр `timeoutCleanupSeconds` у `ctx.child()` | `TimeoutCleanupNotSupportedError` з `taskQueue` |

У Go очікування workflow повертає `*workflow.CancellationError`, чий `Cause` —
`workflow.CancellationTimeout`:

```go
_, err := sdk.StartNamed(ctx, "orders.await-payment", client.StartOptions{
	WorkflowID:     "order-42",
	TaskQueue:      "orders",
	RunTimeout:     time.Hour,
	TimeoutCleanup: 5 * time.Minute,
}, "order-42")

// In the workflow:
err := workflow.Sleep(ctx, 24*time.Hour)
var cancelled *workflow.CancellationError
if errors.As(err, &cancelled) && cancelled.Cause == workflow.CancellationTimeout {
	_, _ = workflow.CallActivity(ctx, ReleaseHold, orderID)
	return "", err
}
```

Клієнт Go також відхиляє цей запас часу з `timeout_cleanup_unavailable`, коли
Server не оголошує `timeout_cleanup`; див. [Параметри
запуску](https://go.durable-workflow.com/sdk/client/#StartOptions) у
документації Go. Для PHP див. [Очищення за тайм-аутом і бюджет
історії](https://php.durable-workflow.com/build/failures-retries/#reserve-cleanup-time-before-a-timeout). У TypeScript
очікування workflow відхиляється з `CancelledError`, у якого `cancellationCause`
дорівнює `'timeout'`; див. [`timeoutCleanupSeconds`](https://typescript.durable-workflow.com/api/sdk/client/StartWorkflowOptions/#timeoutcleanupseconds) у довіднику TypeScript API.

## Оренда workflow task {#workflow-task-lease}

Workflow task — це один хід worker: worker виконує replay історії й повертає
команди. Це не весь workflow, і очікування на timer, activity або signal не
утримує жодного workflow task. Server передає кожен workflow task в оренду
одному worker на `DW_WORKFLOW_TASK_TIMEOUT` секунд, типово 60; див.
[Довідник конфігурації Server](../polyglot/server-config-reference.md).

### Heartbeat-и workflow task {#workflow-task-heartbeats}

Worker поновлює довгий workflow task за допомогою
`POST /api/worker/workflow-tasks/{task_id}/heartbeat`. Перед поновленням
Server перевіряє task, спробу та власника оренди, і поновлення ніколи не
пересуває дедлайн запуску, виконання чи activity. Heartbeat-и реєстрації
worker підтримують реєстрацію worker актуальною, але не поновлюють оренду
task-ів, а heartbeat activity повідомляє лише про поступ activity. Тримайте
код workflow коротким: виносьте повільне введення-виведення та обчислення в
activity.

### Закінчення оренди {#workflow-task-lease-expiry}

Коли оренда закінчується раніше, ніж worker завершить task, прохід
відновлення Server знімає захоплення task і пропонує його знову, тож інший
worker може виконати replay історії й продовжити. Завершення від старого
worker відхиляється, щойно його захоплення зникає. Закінчення оренди не
зупиняє старий процес, не відкриває знову закритий запуск, не додає
бізнесових повторних спроб і не скидає дедлайн.

## Тайм-аути activity {#activity-timeouts}

Кожна команда `schedule_activity` може містити чотири тайм-аути в цілих
секундах, не менше 1. Server записує їх разом з activity і сам їх
контролює:

| Тайм-аут | Що обмежує | Після закінчення |
| --- | --- | --- |
| Schedule-to-start | Час від планування або від моменту, коли повторна спроба стає доступною, до захоплення спроби worker-ом. | Повторна спроба, поки спроби залишаються. |
| Start-to-close | Одна спроба, від захоплення до результату. Кожна спроба отримує новий дедлайн. | Повторна спроба, поки спроби залишаються. |
| Schedule-to-close | Уся activity в усіх спробах. Задається один раз і ніколи не скидається. | Завжди термінальний, навіть якщо спроби залишилися. |
| Heartbeat | Найдовший проміжок між heartbeat-ами від спроби, що виконується. | Повторна спроба, поки спроби залишаються. |

Activity має [типово одну спробу](../defining-workflows/activities.md#options),
тож без політики повторних спроб перший тайм-аут остаточний.

В одному виклику тайм-аут heartbeat не може перевищувати тайм-аут
start-to-close, а ні тайм-аут start-to-close, ні тайм-аут schedule-to-start не
можуть перевищувати тайм-аут schedule-to-close; інакше Server відхиляє
завершення. У Native Server 3.35.0 і новіших activity, яка не задає жодного з
тайм-аутів start-to-close, schedule-to-close і heartbeat, отримує
[типовий дедлайн в одну годину](../defining-workflows/activities.md#options).

Коли минає дедлайн, Server закриває спробу. Він планує повторну спробу за
записаною політикою повторних спроб activity або записує термінальну подію
`ActivityTimedOut` з `timeout_kind`, що має значення `schedule_to_start`,
`start_to_close`, `schedule_to_close` або `heartbeat`, записує невдачу з
категорією `timeout` і пробуджує workflow. Закриття спроби не зупиняє код
activity: worker дізнається про нього на наступному heartbeat, а код, який
ніколи не надсилає heartbeat, виконується, доки не поверне результат.

### Тайм-аут schedule-to-start {#schedule-to-start-timeout}

Використовуйте його, щоб помітити, що жоден worker не обслуговує чергу
activity. Повторна спроба отримує нове вікно schedule-to-start, відлічене від
моменту, коли повторна спроба стає доступною.

### Тайм-аут start-to-close {#start-to-close-timeout}

Задайте його трохи більшим за найдовший час, який має тривати одна спроба.
Тоді повільна спроба завершується невдачею й повторюється, а не утримує
activity нескінченно.

### Тайм-аут schedule-to-close {#schedule-to-close-timeout}

Використовуйте його, щоб обмежити загальну вартість нестабільної activity
незалежно від її політики повторних спроб.

### Тайм-аут heartbeat {#heartbeat-timeout}

Перший дедлайн heartbeat починається, коли Server передає спробу в оренду.
Кожен прийнятий heartbeat встановлює наступний дедлайн як час, коли Server
його записує, плюс тайм-аут; він не додається до попереднього дедлайну.
Надсилайте heartbeat-и із запасом у межах вікна, щоб урахувати доставку,
паузи й затримку запитів. Heartbeat від спроби, яка вже прострочена або
замінена, відхиляється й не повертає оренду. Див. [Heartbeat](./heartbeats.md).

### Задання тайм-аутів activity {#set-activity-timeouts}

Кожен приклад викликає `reports.build` з усіма чотирма тайм-аутами та трьома
спробами.

<Tabs groupId="sdk-language">
<TabItem value="go" label="Go" default>

```go
package reports

import (
	"time"

	dw "go.durable-workflow.com/sdk"
	"go.durable-workflow.com/sdk/workflow"
)

type Report struct {
	ID string
}

var BuildReport = dw.Activity[Report, string]("reports.build")

func buildReport(ctx workflow.Context, input Report) (string, error) {
	return workflow.CallActivityWithOptions(ctx, BuildReport, input, workflow.ActivityOptions{
		ScheduleToStartTimeout: 30 * time.Second,
		StartToCloseTimeout:    5 * time.Minute,
		ScheduleToCloseTimeout: 10 * time.Minute,
		HeartbeatTimeout:       15 * time.Second,
		RetryPolicy:            &workflow.ActivityRetryPolicy{MaxAttempts: 3},
	})
}
```

</TabItem>
<TabItem value="php" label="PHP">

```php
<?php

use DurableWorkflow\Attribute\Workflow;
use DurableWorkflow\Worker\WorkflowContext;

final class BuildReportWorkflow
{
    #[Workflow('reports.build-report')]
    public function run(WorkflowContext $context, string $reportId): string
    {
        return $context->activity('reports.build', [$reportId], [
            'schedule_to_start_timeout' => 30,
            'start_to_close_timeout' => '5 minutes',
            'schedule_to_close_timeout' => '10 minutes',
            'heartbeat_timeout' => 15,
            'retry_policy' => ['max_attempts' => 3],
        ]);
    }
}
```

</TabItem>
<TabItem value="python" label="Python">

```python
from durable_workflow import ActivityRetryPolicy, workflow


@workflow.defn(name="reports.build-report")
class BuildReport:
    def run(self, ctx, report_id):
        return (yield ctx.schedule_activity(
            "reports.build",
            [report_id],
            schedule_to_start_timeout=30,
            start_to_close_timeout=300,
            schedule_to_close_timeout=600,
            heartbeat_timeout=15,
            retry_policy=ActivityRetryPolicy(max_attempts=3),
        ))
```

</TabItem>
<TabItem value="rust" label="Rust">

```rust
use durable_workflow::{json, ActivityOptions, ActivityRetryPolicy, Worker};
use std::time::Duration;

pub fn register(worker: &mut Worker) {
    worker.register_workflow("reports.build-report", |ctx, input| async move {
        let report_id = input.get(0).cloned().unwrap_or_default();
        let options = ActivityOptions::new()
            .schedule_to_start_timeout(Duration::from_secs(30))
            .start_to_close_timeout(Duration::from_secs(300))
            .schedule_to_close_timeout(Duration::from_secs(600))
            .heartbeat_timeout(Duration::from_secs(15))
            .retry_policy(ActivityRetryPolicy::new(3));
        ctx.activity_with_options("reports.build", options, json!([report_id])).await
    });
}
```

</TabItem>
<TabItem value="typescript" label="TypeScript">

```ts title="build-report.ts"
import { defineActivity, defineWorkflow } from '@durable-workflow/sdk/workflow';

const build = defineActivity<[reportId: string], string>('reports.build', {
  scheduleToStartTimeout: 30,
  startToCloseTimeout: 300,
  scheduleToCloseTimeout: 600,
  heartbeatTimeout: 15,
  retryPolicy: { maxAttempts: 3 },
});

export const buildReport = defineWorkflow('reports.build-report', async (ctx, reportId: string) => {
  return await ctx.activity(build, reportId);
});
```

</TabItem>
</Tabs>

[Параметри activity у різних SDK](../defining-workflows/activities.md#options) зіставляє
кожен параметр, його одиниці виміру та поле Server. Обмеження на payload,
історію та незавершену роботу — це окремий контракт; див.
[Структурні обмеження](../constraints/structural-limits.md).
