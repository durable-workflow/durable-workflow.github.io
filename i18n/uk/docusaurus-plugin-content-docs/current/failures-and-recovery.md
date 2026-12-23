---
sidebar_position: 11
title: Помилки й відновлення
description: Як Durable Workflow Server записує невдачі activity, повторні спроби, тайм-аути й невдачі workflow task, як кожен SDK повідомляє про них коду workflow і як відновлюватися за допомогою repair і redrive.
tags:
  - failures
  - recovery
  - operations
keywords:
  - невдачі workflow
  - виняток без повторних спроб
  - відновлення workflow
  - redrive
  - repair
---

import Tabs from '@theme/Tabs';
import TabItem from '@theme/TabItem';

# Помилки й відновлення {#failures-and-recovery}

Перш ніж розбиратися з невдачею, пам'ятайте контракт виконання:

- workflow task відновлюються через replay зафіксованої історії;
- activity виконується знову, лише поки її політика повторних спроб має
  невикористані спроби, а
  [без політики спроба одна](./defining-workflows/activities.md#options);
- закінчення оренди не є доказом того, що попередній worker так і не виконав
  побічного ефекту.

[Гарантії виконання й ідемпотентність](./constraints/execution-guarantees.md)
описують точну семантику повторних спроб, повторної доставки й durable
результатів.

## Що записує Server {#what-the-server-records}

Server розрізняє невдачі за місцем, де вони відбуваються, і кожен вид
по-різному впливає на запуск:

| Невдача | Що записує Server | Вплив на запуск |
| --- | --- | --- |
| Спроба activity зазнає невдачі, і її політика повторних спроб дозволяє ще одну | `ActivityRetryScheduled` і нову спробу після затримки | Жодного. Workflow і далі чекає на ту саму activity. |
| Остання дозволена спроба зазнає невдачі або невдача не підлягає повторним спробам | `ActivityFailed` з типом невдачі, повідомленням, ознакою `non_retryable` і `failure_category` | Код workflow отримує невдачу й може її обробити. |
| Тайм-аут activity | `ActivityTimedOut` з її `timeout_kind` | Те саме, що й невдача, після повторних спроб. |
| Worker втрачено, поки він виконує activity | Те саме, що й для невдалої спроби, з `failure_reason: lease_expired` | Жодного, якщо спроби залишилися. Інакше код workflow отримує невдачу. |
| Код workflow викидає або повертає помилку, яку не обробляє | `WorkflowFailed` | Запуск закривається як `failed`. |
| Worker не може виконати workflow task, наприклад тому, що код більше не відповідає історії | Невдалий workflow task, часто позначений `replay_blocked` | Запуск залишається відкритим. Розгорніть код, який може виконати його replay, а потім [відновіть запуск](./features/versioning.md#blocked-run). |
| Минає дедлайн виконання або запуску | `WorkflowTimedOut` з `timeout_kind` `execution_timeout` або `run_timeout` | Запуск закривається як `failed` з `closed_reason: timed_out`. |
| Структурне обмеження зупиняє запуск | `WorkflowFailed` з невдачею через структурне обмеження | Запуск закривається як `failed`. |

Невдалий запуск ніколи не відкривається знову, і Server ніколи сам не
повторює весь workflow. Щоб продовжити роботу, виконайте
[redrive](#redrive) невдалого запуску або почніть новий.

## Обробка винятків {#handling-exceptions}

Невдача activity доходить до коду workflow лише після того, як вичерпано її
політику повторних спроб, або одразу, якщо невдача не підлягає повторним
спробам. Кожен приклад перехоплює невдачу activity `orders.charge` і
розгалужується за її переносним типом.

<Tabs groupId="sdk-language">
<TabItem value="go" label="Go" default>

```go
package orders

import (
	dw "go.durable-workflow.com/sdk"
	"go.durable-workflow.com/sdk/workflow"
)

var Charge = dw.Activity[string, string]("orders.charge")

func chargeOrder(ctx workflow.Context, orderID string) (string, error) {
	receipt, err := workflow.CallActivity(ctx, Charge, orderID)
	if dw.IsApplicationErrorType(err, "payments.card_declined") {
		return "declined", nil
	}
	return receipt, err
}
```

Невдача activity — це `*dw.ActivityError`. Її `Cause` — це
`*dw.ApplicationError`, який повернула activity, з `Type`, `Message`, ознакою
`NonRetryable` і `Details`; `TimeoutKind` задано для тайм-ауту, а `Causes`
містить ланцюжок причин. Невдача дочірнього workflow — це
`*dw.ChildWorkflowError`. Див.
[Помилки](https://go.durable-workflow.com/sdk/#ActivityError) у документації Go.

</TabItem>
<TabItem value="php" label="PHP">

```php
<?php

use DurableWorkflow\Attribute\Workflow;
use DurableWorkflow\Exception\ActivityFailed;
use DurableWorkflow\Worker\WorkflowContext;

final class ChargeOrderWorkflow
{
    #[Workflow('orders.charge-order')]
    public function run(WorkflowContext $context, string $orderId): string
    {
        try {
            return $context->activity('orders.charge', [$orderId]);
        } catch (ActivityFailed $failure) {
            if ($failure->failureType === 'payments.card_declined') {
                return 'declined';
            }

            throw $failure;
        }
    }
}
```

Невдача activity — це `ActivityFailed` з `activityType`, `failureType`,
`nonRetryable` і `causes()`; тайм-аут — це `ActivityTimedOut` з його
`ActivityTimeoutKind`. Невдача дочірнього workflow — це `ChildWorkflowFailed`.
Виклики клієнта викидають `WorkflowFailed`, `WorkflowCancelled`,
`WorkflowTerminated` або `WorkflowTimedOut` для закритого запуску та
`ServerException` або `TransportException` для відхиленого чи невдалого
запиту.

</TabItem>
<TabItem value="python" label="Python">

```python
from durable_workflow import ActivityFailed, workflow


@workflow.defn(name="orders.charge-order")
class ChargeOrder:
    def run(self, ctx, order_id):
        try:
            return (yield ctx.schedule_activity("orders.charge", [order_id]))
        except ActivityFailed as failure:
            if failure.exception_type == "payments.card_declined":
                return "declined"
            raise
```

Невдача activity — це `ActivityFailed` з `activity_type`, `exception_type`,
`non_retryable`, `failure_category` і `causes`. `ActivityCancelled` і
`WorkflowCancelled` походять від `BaseException`, тож широкий
`except Exception` не поглинає скасування. Виклики клієнта викидають
`WorkflowFailed` для невдалого запуску. Див.
[Обробку помилок](https://python.durable-workflow.com/guides/errors/) у документації Python
SDK.

</TabItem>
<TabItem value="rust" label="Rust">

```rust
use durable_workflow::{Error, Worker, json};

pub fn configure(mut worker: Worker) -> Worker {
    worker.register_workflow("orders.charge-order", |ctx, input| async move {
        match ctx.activity("orders.charge", input).await {
            Err(Error::ActivityFailed(failure))
                if failure.exception_type.as_deref() == Some("payments.card_declined") =>
            {
                Ok(json!("declined"))
            }
            result => result,
        }
    });
    worker
}
```

Невдача activity — це `Error::ActivityFailed` з `ActivityFailure`, який містить
`exception_type`, `non_retryable`, `timeout_kind`, `failure_category` і
`causes()`. Результати закриття workflow — це `Error::WorkflowFailed`,
`Error::WorkflowCancelled`, `Error::WorkflowTerminated` і
`Error::WorkflowTimedOut`. Див. [Причини невдач
activity](https://rust.durable-workflow.com/durable_workflow/guide/errors/index.html#tell-the-workflow-the-cause)
у документації Rust.

</TabItem>
<TabItem value="typescript" label="TypeScript">

```ts title="charge-order.ts"
import { ActivityFailure, defineActivity, defineWorkflow } from '@durable-workflow/sdk/workflow';

const charge = defineActivity<[orderId: string], string>('orders.charge', { startToCloseTimeout: 30 });

export const chargeOrder = defineWorkflow('orders.charge-order', async (ctx, orderId: string) => {
  try {
    return await ctx.activity(charge, orderId);
  } catch (error) {
    if (error instanceof ActivityFailure && error.failureType === 'payments.card_declined') {
      return 'declined';
    }
    throw error;
  }
});
```

Невдача activity — це `ActivityFailure` з `activityType`, `failureType`,
`nonRetryable`, `details` і `timeoutKind`. Невдача дочірнього workflow — це
`ChildWorkflowFailure`, а скасована область викидає `CancelledError`. Див.
[`WorkflowFailedError`](https://typescript.durable-workflow.com/api/sdk/client/WorkflowFailedError/) у довіднику TypeScript API.

</TabItem>
</Tabs>

Activity повідомляє, що невдача не підлягає повторним спробам, викидаючи
невдачу застосунку свого SDK з увімкненою ознакою non-retryable, або workflow
може вказати тип невдачі в `non_retryable_error_types` activity. Див.
[Класифікацію невдач у різних SDK](./defining-workflows/activities.md#portable-activity-failures),
щоб дізнатися про бік activity в кожному SDK.

## Повторні спроби activity {#activity-retries}

Server зберігає політику повторних спроб кожної activity, зафіксовану на
момент її планування: `max_attempts`, затримки `backoff_seconds` між
спробами та `non_retryable_error_types` разом із тайм-аутами activity.
Пізніше розгортання не змінює політики activity, яку вже заплановано.
Durable затримки повторних спроб мають роздільність в одну секунду, а
повторна спроба стає придатною після своєї затримки, тож затримка черги й
навантаження на worker-и можуть почати її пізніше. Типові значення й назви
параметрів кожного SDK описано в
[Параметрах activity](./defining-workflows/activities.md#options).

Для спільного бюджету спроб між workflow і чергами поєднуйте обмеження
повторних спроб зі
[слотами worker і запобіжником застосунку](./polyglot/task-queue-admission.md#retry-load-and-downstream-budgets).

### Ідентичність виконання activity та ідемпотентність {#activity-execution-identity}

Невдача, тайм-аут або втрата worker щоразу витрачає спробу, і Server починає
ще одну, поки це дозволяє політика повторних спроб. Попередня спроба могла вже
зробити свою роботу, а її звіт може надійти із запізненням.

- `activity_execution_id` ідентифікує логічну activity в усіх повторних
  спробах. Використовуйте його як типовий ключ ідемпотентності для зовнішніх
  ефектів. Після [redrive](#redrive) activity отримує новий ідентифікатор.
- `activity_attempt_id` ідентифікує одну спробу. Використовуйте його лише
  тоді, коли подальша система мусить розрізняти спроби.
- Server відхиляє завершення або невдачу від заміненої спроби. Таке
  відхилення не означає, що зовнішній ефект спроби не відбувся.

Розслідуючи запізніле завершення, довіряйте історії Server щодо того, яка
спроба перемогла, і перевіряйте зовнішню систему за ключем ідемпотентності,
перш ніж щось повторювати вручну.

## Тайм-аути workflow {#workflow-timeout-enforcement}

Запуск, стартований із тайм-аутом виконання або тайм-аутом запуску,
записує дедлайн. Дедлайн виконання охоплює весь workflow, зокрема через
continue-as-new; дедлайн запуску починається знову з кожним запуском. Коли
дедлайн минає, Server закриває запуск в одній транзакції: скасовує відкриті
activity і timer-и з `ActivityCancelled` і `TimerCancelled`, записує невдачу
через тайм-аут і подію `WorkflowTimedOut`, переводить запуск у `failed` з
`closed_reason: timed_out` і сповіщає батьківський workflow, що чекає. Запуск,
який на момент дедлайну чекає на activity або timer, закриває прохід
обслуговування Server. Див. [Тайм-аути](./features/timeouts.md).

## Процес відновлення {#recovery-process}

Спершу перевірте durable статус запуску й політику повторних спроб activity,
що зазнає невдачі. Невдача activity, яка вичерпала свої спроби, вже дійшла до
коду workflow, і якщо код workflow її не обробив, запуск закрито.
Розгортання виправлення не відкриває його знову.

Виправити код, поки запуск чекає, можна лише доти, доки activity ще має
спробу й час. Для запуску, що досі чекає на activity, яка підлягає повторним
спробам:

1. Знайдіть activity, що зазнає невдачі, і її помилку в історії запуску та
   журналах worker.
2. Усуньте причину й розгорніть виправлені worker-и.
3. Дайте наступній придатній повторній спробі виконатися на виправленому
   worker. Repair відновлює втрачене транспортування task; він не додає
   спроб.
4. Перевіряйте durable результат у Waterline, експорті історії або API
   Server, а не за рядком журналу одного worker.

Для закритого невдалого запуску збережіть його історію та звірте його
зовнішні ефекти, перш ніж вирішувати, що робити. Використовуйте
[redrive](#redrive), коли запуск завершила неперехоплена невдача activity або
структурне обмеження, а визначення workflow не змінилося; інакше почніть
новий workflow.

## Repair {#repair}

Repair відновлює запуск, чиє транспортування task втрачено або чий workflow
task заблоковано, не змінюючи його історії. Надішліть
`POST /api/workflows/{workflowId}/repair` для поточного запуску або
`POST /api/workflows/{workflowId}/runs/{runId}/repair` для вибраного запуску
з необов'язковим `request_id`. Для відкритого запуску Server:

- повторює workflow task, заблокований для replay, щоб виправлений worker міг
  його забрати, і відповідає `repair_dispatched`;
- знову надсилає task, коли запуску він потрібен, і відповідає
  `repair_dispatched`;
- в інших випадках записує `repair_not_needed`.

Якщо ви відкотили розгортання, відновіть заблоковані запуски. Самі вони далі не
підуть. Див. [Коли запуск не може продовжитися з новим
кодом](./features/versioning.md#blocked-run).

Repair закритого запуску записується як відхилений з `run_not_active`, а
маршрут вибраного запуску відхиляє запуск, який не є поточним, з
`409 historical_run_command_rejected`.

Прохід обслуговування Server також щохвилини виконує repair: знову надсилає
прострочені task, повертає workflow task, чия оренда закінчилася, вирішує долю
activity із простроченою орендою за їхньою політикою повторних спроб, створює
відсутній workflow task, закриває запуски, чий дедлайн минув, і контролює
дедлайни activity. `GET /api/system/repair` показує політику та поточних кандидатів,
а `POST /api/system/repair/pass` одразу запускає прохід.

| Інтерфейс | Виклик |
| --- | --- |
| CLI | `dw workflow:repair <workflow-id>` |
| Go SDK | `handle.Repair(ctx)` для запуску, який вибирає handle; повертає `client.RepairReceipt`, чий `Outcome` — `client.RepairDispatched` або `client.RepairNotNeeded` |
| PHP SDK | `Client::repairWorkflow($workflowId, $runId)` |
| Python SDK | `await client.repair_workflow(workflow_id)`, для поточного запуску |
| Rust SDK | `client.repair_workflow(workflow_id)` для поточного запуску, `client.repair_workflow_run(workflow_id, run_id)` для вибраного запуску |
| TypeScript SDK | `handle.repair()` для запуску, який вибирає handle, або для поточного запуску, коли handle не має ID запуску; повертає `RepairReceipt`, чий `outcome` — `repair_dispatched` або `repair_not_needed` |

## Відмова входу та відновлення {#service-entry-recovery}

Коли worker не може декодувати записані вхідні дані запуску в параметри
workflow, він повідомляє `workflow_entry_arguments_mismatch` ще до того, як
виконається будь-який код workflow. Server зберігає невдалий workflow task як
`replay_blocked` з `replay_blocked_reason: worker_reported_replay_failure` і
не створює ще однієї спроби. Запуск залишається відкритим, а його вхідні
дані, історія й дедлайни не змінюються. Помилка, яку викинув код workflow,
що таки стартував, — це інше: вона може призвести до невдачі запуску.

Щоб відновитися:

1. Прочитайте запуск через `GET /api/workflows/{workflowId}/runs/{runId}/debug`.
   Переконайтеся, що `latest_workflow_task_failure.reason` має значення
   `workflow_entry_arguments_mismatch` і що запуск досі відкритий.
2. Розгорніть код, який приймає записані аргументи. Збережіть ID workflow і
   запуску, простір імен, чергу, сумісність збірки, історію та дедлайни.
   Ніколи не редагуйте збережені вхідні дані.
3. Переконайтеся, що придатний worker виконує виправлений код; див. [Коли запуск
   не може продовжитися з новим кодом](./features/versioning.md#blocked-run).
4. Виконайте [repair](#repair) вибраного запуску.
5. Перевірте, що запуск продовжується зі своїми записаними вхідними даними
   й записує свій результат один раз. Якщо новий код усе одно відхиляє вхідні
   дані, прочитайте нову відмову, а не виконуйте repair знову.

Див. [Коли запуск не може продовжитися з новим
кодом](./features/versioning.md#blocked-run).

## Redrive невдалого запуску {#redrive}

Redrive продовжує невдалий запуск у новому запуску того самого екземпляра
workflow. Новий запуск повторно використовує записані результати кроків, які
завершилися до невдачі, і знову виконує решту workflow. Використовуйте його
після того, як усунете причину, щоб завершена робота, наприклад платіж або
електронний лист, не повторювалася.

Невдалий запуск залишається закритим і незмінним. Новий запуск, який
називають наступником, отримує наступний номер запуску й стає поточним
запуском екземпляра. Його `continued_from_run_id` вказує невдалий запуск, а
його подія `WorkflowStarted` записує `recovery_kind: redrive` і
`resume_step_sequence` — крок, з якого продовжується виконання.

Наступник виконує replay коду workflow від початку:

- Activity, локальна activity або дочірній workflow, які завершилися в
  невдалому запуску, зокрема після повторних спроб, повертають свій записаний
  результат без повторного виконання.
- Побічний ефект або маркер версії перед невдалим кроком повертає своє
  записане значення.
- Простий timer, що спрацював перед невдалим кроком, записується як такий,
  що спрацював, і на нього більше не чекають.
- Для signal, на який чекав workflow, і невдачі activity, яку він перехопив,
  replay виконується так, як їх записано.
- Якщо запуск завершила невдача або тайм-аут activity, цю activity знову
  планують як нове виконання activity зі свіжими спробами за політикою
  повторних спроб workflow.
- Якщо запуск завершило структурне обмеження, наступник продовжує з кроку, до
  якого код workflow так і не дійшов.
- Memo й search attributes переносяться: і задані під час старту запуску, і
  записані кодом workflow перед невдалим кроком.
- Наступник зберігає дедлайн виконання невдалого запуску. Його тайм-аут
  запуску починається знову.
- Кожен повторно використаний крок містить `reused_from_run_id` і
  `reused_recorded_at`, тож для наступника можна знову виконати redrive, а
  кожен крок повторно використовується один раз.

### Запит на redrive {#request-a-redrive}

Надішліть `POST /api/workflows/{workflowId}/runs/{runId}/redrive` з
необов'язковим `request_id` довжиною щонайбільше 191 символ. Прийнятий
redrive повертає ID запуску наступника та `resume_step_sequence`. Відхилений
redrive повертає `reason` і нічого не змінює. Redrive запуску, для якого
redrive уже виконано, повертає наявного наступника. `request_id`, який
використав попередній redrive того самого екземпляра, відхиляється з
`request_id_already_used`. Форма для CLI —
`dw workflow:redrive <workflow-id> <run-id> --request-id <id>`.

<Tabs groupId="sdk-language">
<TabItem value="go" label="Go" default>

```go
package orders

import (
	"context"

	"go.durable-workflow.com/sdk/client"
)

func redrive(ctx context.Context, sdk *client.Client, workflowID, failedRunID string) (string, error) {
	failed, err := client.SelectRun[string](sdk, workflowID, failedRunID)
	if err != nil {
		return "", err
	}
	successor, _, err := failed.Redrive(ctx, client.RedriveOptions{RequestID: "incident-42"})
	if err != nil {
		return "", err
	}
	return successor.RunID, nil
}
```

Server порівнює визначення за ревізією, тож запуск мусить стартувати з workflow,
зареєстрованого з `worker.WorkflowRegistrationOptions.Revision`, а worker-и в
його черзі мають і далі реєструвати цю ревізію. Див.
[Redrive](https://go.durable-workflow.com/sdk/client/#Handle.Redrive) у
документації Go.

</TabItem>
<TabItem value="php" label="PHP">

```php
<?php

use DurableWorkflow\Client;

function redrive(Client $client, string $workflowId, string $failedRunId): string
{
    $result = $client->redriveWorkflow($workflowId, $failedRunId, 'incident-42');

    return $result['run_id'];
}
```

PHP worker-и автоматично повідомляють відбиток визначення для кожного
workflow.

</TabItem>
<TabItem value="python" label="Python">

```python
async def redrive(client, workflow_id, failed_run_id):
    result = await client.redrive_workflow(workflow_id, failed_run_id, request_id="incident-42")
    return result.run_id
```

`handle.redrive(request_id=...)` виконує redrive запуску, який вибирає
дескриптор. Python worker-и автоматично повідомляють відбиток визначення для
кожного workflow.

</TabItem>
<TabItem value="rust" label="Rust">

```rust
use durable_workflow::{Client, Result};

pub async fn redrive(client: &Client, workflow_id: &str, failed_run_id: &str) -> Result<String> {
    let result = client
        .redrive_workflow_run(workflow_id, failed_run_id, Some("incident-42"))
        .await?;
    Ok(result.run_id)
}
```

`handle.redrive(request_id)` виконує redrive запуску, який вибирає
дескриптор. Викликайте `Worker::set_workflow_definition_sources()` для
кожного workflow, для якого хочете виконувати redrive; workflow,
зареєстрований без ідентичності джерела, усе одно виконується, але Server
відмовляється виконувати для нього redrive.

</TabItem>
<TabItem value="typescript" label="TypeScript">

```ts title="redrive.ts"
import type { Client } from '@durable-workflow/sdk/client';

export async function redrive(client: Client, workflowId: string, failedRunId: string): Promise<string> {
  const receipt = await client.handle(workflowId, failedRunId).redrive({ requestId: 'incident-42' });
  return receipt.runId;
}
```

Server порівнює визначення за revision, тож запуск має стартувати з workflow,
визначеного через `defineWorkflow(name, run, { revision })`, а worker-и в його
черзі мають і далі реєструвати цю revision. Workflow, визначений без revision,
усе одно виконується, але Server відмовляється виконувати для нього redrive.
Див. [`handle.redrive()`](https://typescript.durable-workflow.com/api/sdk/client/WorkflowHandle/#redrive) у довіднику TypeScript API.

</TabItem>
</Tabs>

### Redrive з виправленим кодом workflow {#redrive-corrected-definition}

Redrive виконує наступника на тому самому визначенні workflow, що й невдалий
запуск. Коли код workflow викинув помилку, той самий код викинув би її знову
на тому самому кроці, тож Server відхиляє redrive з
`workflow_code_failure_requires_corrected_definition`. Коли worker-и в черзі
запуску повідомляють інший відбиток визначення, ніж записаний під час старту,
він відхиляє з `workflow_definition_unavailable_or_changed`. Server не має
параметра для redrive на зміненому коді workflow.

Виправте код activity, конфігурацію або подальші системи, а потім виконайте
redrive. Для виправлення, яке мусить змінити код workflow, збережіть історію
невдалого запуску, звірте його ефекти й почніть новий workflow на
виправленому коді.

### Коли для невдалого запуску можливий redrive {#redrive-eligibility}

Server приймає redrive, коли виконуються всі ці умови:

- запуск є поточним запуском екземпляра, а його статус — `failed`;
- запуск завершила невдача або тайм-аут activity, які не перехопив код
  workflow, або структурне обмеження. Невдача коду workflow або тайм-аут
  workflow відхиляються;
- для кожного кроку перед невдалим кроком наступник може виконати replay за
  його записом: завершена activity, локальна activity або дочірній workflow,
  окремо чи в завершеній паралельній групі; невдача activity, яку перехопив код
  workflow; побічний ефект; маркер версії; upsert memo або search attribute;
  signal, на який чекав workflow; або простий timer, що спрацював;
- невдала activity не належала до паралельної групи, а запуск не має
  батьківського workflow;
- дедлайн виконання не минув;
- відбиток визначення workflow, записаний під час старту, збігається з тим,
  який повідомляють worker-и в черзі запуску.

Відмова вказує перше правило, яке не виконалося:

| Причина | Значення |
| --- | --- |
| `run_not_failed` | Запуск не перебуває в стані `failed`. |
| `source_run_not_current` | Існує новіший запуск екземпляра. |
| `workflow_code_failure_requires_corrected_definition` | Код workflow викинув помилку, тож той самий код викинув би її знову. |
| `unrecorded_failure_boundary` | Невдача запуску не вказує activity, яка її спричинила, тож Server не знає, який крок виконати знову. SDK для PHP, Rust і TypeScript не вказують activity, час якої вичерпано, а локальну activity не вказує жоден SDK. |
| `unsupported_parallel_group` | Невдала activity належала до паралельної групи. Worker-и запускають учасників групи разом, тож наступник, у якому записано лише частину з них, чекав би вічно. Крім того, Go SDK не виконує replay завершеної групи з невдалого запуску. |
| `unsupported_history`, `unsupported_timer` | Історія до невдачі має крок, який redrive не може скопіювати: очікування умови, скасований timer або activity, вибір, виклик сервісу або timer в області скасування чи паралельній групі. Те, що вони повертають, залежить від подій навколо них. SDK для PHP і Python чекають на signal через умови. |
| `service_redrive_history_not_qualified` | Кроки перед невдачею містять застосований update. Його обробник виконався між двома кроками, а redrive не зберігає цю позицію. |
| `unsupported_child_outcome`, `unsupported_open_child` | Виклик дочірнього workflow завершився невдачею, був скасований чи примусово завершений або ще був відкритим. |
| `workflow_definition_unavailable_or_changed` | Відбиток визначення не записано, або worker-и тепер повідомляють інший. |
| `unsupported_source_metadata`, `unsupported_source_link_or_payload` | Запуск є дочірнім для іншого workflow, і батьківський workflow уже отримав його невдачу. Другу причину також повертають, коли вхідних даних запуску вже немає в зовнішньому сховищі payload. |
| `unsupported_pending_signal`, `unsupported_pending_update` | Запуск прийняв signal або update, який код workflow ще не обробив. Наступник не може його перебрати. |
| `unsupported_local_activity` | Запуск має локальну activity в паралельній групі або області скасування. З worker-ами Go відхиляється будь-яка локальна activity, бо Go SDK не виконує replay таких activity з невдалого запуску. |
| `external_activity_payload_not_supported`, `external_signal_payload_not_supported`, `external_update_payload_not_supported` | Payload, який не є результатом, наприклад аргументи signal, зберігається в зовнішньому сховищі payload. Політика зберігання могла б видалити його, поки він ще потрібен наступнику. |
| `external_activity_result_not_supported`, `external_side_effect_result_not_supported` | Результат зберігається в зовнішньому сховищі, яким Server не керує. |
| `missing_activity_result`, `unavailable_activity_result` | Результат завершеної activity відсутній, його неможливо декодувати або його вже немає в зовнішньому сховищі payload. |
| `unsupported_visibility_metadata` | Код workflow записав memo або search attribute на кроці, який наступник не використав би повторно. |
| `invalid_activity_retry_history` | Спроби повторюваної activity не утворюють однієї узгодженої послідовності повторних спроб. |
| `execution_deadline_elapsed` | Дедлайн виконання минув. |
| `redrive_turn_projection_not_qualified` | Server не може відтворити ходи workflow, для яких наступник виконує replay. |
| `request_id_already_used` | `request_id` уже використано для іншого redrive цього екземпляра. |
| `invalid_request_id` | `request_id` довший за 191 символ. |
| `already_redriven` | Повідомляється в подробицях запуску для запуску, для якого redrive уже виконано. Запит на redrive для нього повертає наявного наступника. |
| `run_not_found`, `instance_not_found` | Запуску або екземпляра не існує в просторі імен. |

Інші причини повідомляють про історію без очікуваної форми, наприклад
`invalid_history`, `events_after_failure`, `missing_start`,
`activity_sequence_gap` і `invalid_failed_step`. Експортуйте історію запуску
й перегляньте її, перш ніж вирішувати, як відновлюватися.

### Як перевірити, чи можливий redrive для запуску {#redrive-check}

Опис запуску показує `can_redrive` і `redrive_blocked_reason` в `actions`, а
подробиці запуску у Waterline відображають їх. Вони походять із тієї самої
перевірки, яку застосовує redrive, з тією різницею, що опис лише перевіряє,
що відбиток записано; запит на redrive також порівнює його з поточним
відбитком worker-ів.

### Історія релізів {#redrive-earlier-releases}

Native Server 3.7.0 переносить memo й search attributes часу старту до
наступника та повідомляє `can_redrive`. 3.8.0 повторно використовує побічні
ефекти й маркери версій, а 3.11.0 — прості timer-и, що спрацювали. Починаючи з
3.54.0, Server повторно використовує activity з повторними спробами, тож для
запуску, невдала activity якого вичерпала свої повторні спроби, можна виконати
redrive, і він приймає невдачі через структурні обмеження. Починаючи з 3.74.0,
він також повторно використовує локальні activity, дочірні workflow, signal, на
які чекав workflow, перехоплені невдачі activity, паралельні групи, upsert memo
й search attributes та результати в зовнішньому сховищі payload, а тайм-аут
activity приймає як невдалий крок.

## Повторні спроби на рівні workflow {#workflow-level-retry}

Server не повторює невдалий workflow сам. Політики повторних спроб activity
обробляють тимчасові невдачі на правильному рівні, replay відновлює workflow
task після втрати worker, [continue-as-new](./features/continue-as-new.md)
навмисно перезапускає довготривалий workflow, [repair](#repair) відновлює
втрачене транспортування task, а [redrive](#redrive) продовжує невдалий
запуск, коли ви про це просите. Якщо вашому застосунку потрібні повторні
спроби на рівні workflow, обробіть невдачу activity в коді workflow або
нехай код, який стартував workflow, стартує новий.

## Обмеження звітів про невдачі {#failure-report-limits}

SDK обмежують звіти про невдачі, які надсилають, щоб завелике повідомлення
або стек не змусили Server відхилити звіт. Початковий тип, рішення щодо
повторної спроби та ідентичність спроби залишаються незмінними.

### PHP {#php-failure-report-limits}

PHP SDK 3.5.0 і новіші обмежують повідомлення до 62 KiB UTF-8, стеки до 128 KiB,
сукупні необов'язкові метадані до 64 KiB, а весь закодований звіт до 1 MiB,
включно з маркерами обрізання. Див. [Обмежені звіти про
невдачі](https://php.durable-workflow.com/build/failures-retries/#bound-failure-diagnostics)
у документації PHP.

### Python {#python-failure-report-limits}

Python SDK 2.11.0 і новіші застосовують ті самі обмеження. Див.
[Обмежені звіти про невдачі](https://python.durable-workflow.com/reference/worker/#bounded-failure-reports) у
документації Python SDK.

### Rust {#rust-failure-report-limits}

Rust SDK 4.10.1 і новіші застосовують ті самі обмеження або нижче обмеження
транспорту, якщо воно відоме. Див. [Обмежені звіти про
невдачі](https://rust.durable-workflow.com/durable_workflow/guide/errors/index.html#long-error-messages)
у документації Rust.

## Ланцюжки причин невдач activity {#activity-failure-cause-chains}

Невдача activity може містити ланцюжок причин: упорядкований список до
восьми переносних причин, кожна з яких має написані застосунком `type` і
`message`, починаючи з безпосередньої причини. Наприклад,
`ledger.limit_exceeded` може повідомити, що його спричинила
`ledger.storage_busy`, яку спричинила `ledger.connection_reset`. Код
workflow у кожному SDK, що читає причини, бачить той самий список, і він
зберігається під час експорту, імпорту й холодного replay.

Причини мають описовий характер. Повторні спроби визначають тип верхнього
рівня, повідомлення, подробиці та ознака non-retryable; зазначення типу
причини в `non_retryable_error_types` не має жодного ефекту. Надсилаються
лише типи й повідомлення, ніколи не назви класів, трасування стека чи
розташування у вихідному коді.

Ланцюжкам причин потрібен native Server 3.54.0 або новіший з
`DW_ACTIVITY_FAILURE_CAUSES_ENABLED=true`. Типово налаштування вимкнено, воно
приймає `true`, `false`, `1` або `0` і не дає запуститися з будь-яким іншим
значенням. Поки воно вимкнене, Server ігнорує список причин і нічого не
оголошує, тож виробники їх не надсилають.

| SDK | Реліз | Виробник | Читач |
| --- | --- | --- | --- |
| Go | v1.0.0 і новіші | [`dw.FailureCause`](https://go.durable-workflow.com/sdk/#FailureCause) | `ActivityError.Causes` |
| PHP | 3.53.0 і новіші | [`FailureCause`](https://php.durable-workflow.com/build/failures-retries/#say-why-an-activity-failed) | `ActivityFailed::causes()` |
| Python | 2.45.0 і новіші | [`FailureCause`](https://python.durable-workflow.com/guides/errors/#tell-it-the-cause) | `ActivityFailed.causes` |
| Rust | 5.13.0 і новіші | [`FailureCause`](https://rust.durable-workflow.com/durable_workflow/guide/errors/index.html#tell-the-workflow-the-cause) | `ActivityFailure::causes()` |
| TypeScript | 0.6.0 і новіші | [`FailureCause`](https://typescript.durable-workflow.com/api/sdk/worker/FailureCause/) | `ActivityFailure.causes` |

### Розгортання ланцюжків причин {#cause-chain-rollout}

Запуск, що містить ланцюжок причин, потрапляє лише до worker-ів workflow,
які можуть його прочитати. Такі worker-и реєструють можливість
`activity_failure_cause_chain_reader`. Розгортайте в такому порядку:

1. Оновіть кожен worker workflow у черзі до наведеного вище релізу SDK, щоб
   кожен із них реєструвався як читач.
2. Задайте `DW_ACTIVITY_FAILURE_CAUSES_ENABLED=true` і перезапустіть Server.
3. Випустіть код activity, який будує ланцюжки причин.

Поки налаштування ввімкнене, Server оголошує можливість
`activity_failure_cause_chain`, і worker-и activity надсилають причини лише
тоді, коли бачать її. Список, що порушує обмеження, відхиляється з
`422 invalid_activity_failure_causes`. Черга, у якій ще є worker workflow без
можливості читача, відхиляє його з
`409 activity_failure_causes_reader_unavailable`. Жодна з цих відмов не
записує невдачу. Потім SDK ще раз повідомляють ту саму невдачу без причин,
тож результат і повторні спроби activity не змінюються.

Пізніше вимкнення налаштування зупиняє нові ланцюжки причин, але зберігає ті,
що вже збережено. Запуск, що містить ланцюжок, і далі потрапляє лише до
worker-ів-читачів — для workflow task, сторінок історії, query та перевірки
update.

### Експорт запуску з причинами {#cause-chain-export}

Запуск, що зберігає ланцюжок причин, експортується лише в переносному
конверті історії,
`GET /api/workflows/{workflow_id}/runs/{run_id}/history/export?schema=durable-workflow.portable.history-export&schema_version=1`.
Його контрольна сума цілісності покриває текст причин. Виклик переносного
експорту кожного SDK запитує й перевіряє його, а засоби replay SDK його
приймають. Звичайний експорт пакета такого запуску відхиляється з
`409 history_export_portable_envelope_required`, тож причина ніколи не
відкидається непомітно. Server імпортує конверт через
`POST /api/workflows/import/history` лише тоді, коли налаштування ввімкнене.

[Контракт Server](https://github.com/durable-workflow/server/blob/main/docs/contracts/activity-failure-cause-chain.md)
наводить точні обмеження, правила відмов і формат конверта.

## Пов'язані посібники {#related-guides}

- [Гарантії виконання й ідемпотентність](./constraints/execution-guarantees.md)
- [Тестування](./testing.md)
- [Моніторинг](./monitoring.md)
