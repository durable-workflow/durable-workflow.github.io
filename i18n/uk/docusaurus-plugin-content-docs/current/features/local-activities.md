---
sidebar_position: 23
title: Локальні activity
description: Виконуйте коротку activity всередині worker workflow під час його workflow task зі спробами, повторними спробами й результатом, які Durable Workflow Server записує як звичайну історію activity, у Go, PHP, Python, Rust і TypeScript SDK.
tags:
  - activities
  - workers
  - execution
keywords:
  - локальні activity
  - localActivity
  - record_local_activity
  - activity в тому самому процесі
  - оренда workflow task
---

import Tabs from '@theme/Tabs';
import TabItem from '@theme/TabItem';
import SdkSupport from '@site/src/components/SdkSupport';

# Локальні activity {#local-activities}

Локальна activity виконується всередині worker workflow, поки він утримує
workflow task, а не проходить через task queue activity. Worker сам виконує
спроби й повідомляє про них разом із завершенням task. Server записує їх як
звичайну історію activity, тож replay, експорт історії та Waterline бачать
таку activity як будь-яку іншу, лише з позначкою «локальна».

Використовуйте локальну activity для короткої ідемпотентної роботи, яку worker
workflow може виконати сам, наприклад читання з кешу, швидкої перевірки або
виклику швидкого внутрішнього сервісу. Використовуйте звичайну
[activity](../defining-workflows/activities.md) для повільного введення-виведення,
роботи, що інтенсивно навантажує CPU, роботи, якій потрібні власні worker-и чи
черга, і всього, що має продовжувати виконуватися, якщо worker workflow буде
втрачено.

## Що записує Server {#what-the-server-records}

Локальна activity надходить до Server як команда `record_local_activity` у
завершенні workflow task. Команда містить тип activity, її аргументи,
налаштування повторних спроб і тайм-аутів, кожну спробу, яку виконав worker,
з її результатом і heartbeat-ами, а також остаточний результат або невдачу.
Server:

- вимагає, щоб команда перелічувала свої спроби;
- вимагає, щоб worker, який утримує task, зареєстрував можливість
  `local_activities` і позначив її як підтримувану у своєму маніфесті
  можливостей, інакше відхиляє з `409 worker_capability_not_supported`;
- відхиляє параметри, які мають сенс лише для activity в черзі: task queue,
  сесію worker і тайм-аут schedule-to-start;
- записує activity в тій самій транзакції, що й решту завершення:
  `ActivityScheduled`, `ActivityStarted`, по одному
  `ActivityHeartbeatRecorded` на кожен повідомлений heartbeat,
  `ActivityRetryScheduled` між спробами та одну завершальну подію:
  `ActivityCompleted`, `ActivityFailed`, `ActivityTimedOut` або
  `ActivityCancelled`. Кожна подія містить `execution_mode: local` і
  `local_activity: true`, а параметри виконання activity записують
  `execution_mode: local`;
- не створює activity task, тож жоден worker activity ніколи не опитує чергу
  заради неї.

Server обмежує кожну команду: щонайбільше 100 спроб, щонайбільше 1 000
heartbeat-ів на спробу й на команду, час спроби або heartbeat щонайбільше сім
днів, затримка між повторними спробами щонайбільше 86 400 секунд і подробиці
невдачі щонайбільше 64 KiB. Він відхиляє завершення, команда якого порушує ці
межі, і нічого з нього не записує.

Worker-и можуть також використовувати підготовлений шлях, який Server оголошує як `prepared_local_activities`. На
ньому Server допускає кожну спробу до запуску callback і записує її
heartbeat-и та результат у міру того, як вони відбуваються. Саме цим шляхом
іде локальна activity всередині області скасування або паралельної групи, якщо
SDK це підтримує.

Метрики оператора рахують локальні activity окремо від activity в черзі у
`activities.local`, `activities.local_open` і
`activities.local_attempts`. Server публікує контракт у
`GET /api/cluster/info` у
`worker_protocol.server_capabilities.local_activities`.

## Виклик локальної activity {#call-a-local-activity}

Кожен приклад перевіряє адресу локальною activity, яка дозволяє три спроби
тривалістю щонайбільше десять секунд кожна. Activity має бути зареєстрована на
тому самому worker, що й workflow.

<Tabs groupId="sdk-language">
<TabItem value="go" label="Go" default>

```go
package addresses

import (
	"time"

	dw "go.durable-workflow.com/sdk"
	"go.durable-workflow.com/sdk/worker"
	"go.durable-workflow.com/sdk/workflow"
)

type Address struct {
	Street string
	City   string
}

var Validate = dw.Activity[Address, bool]("addresses.validate")

func checkAddress(ctx workflow.Context, address Address) (bool, error) {
	return workflow.CallLocalActivityWithOptions(ctx, Validate, address, workflow.LocalActivityOptions{
		StartToCloseTimeout: 10 * time.Second,
		RetryPolicy:         &workflow.ActivityRetryPolicy{MaxAttempts: 3},
	})
}

func newWorker(registry *worker.Registry) *worker.Worker {
	return worker.New(registry, worker.Config{TaskQueue: "addresses", LocalActivities: true})
}
```

Worker вмикає їх через `worker.Config.LocalActivities`, а реєстрація
завершується невдачею з `local_activities_unavailable` на Server, який їх не
оголошує. Локальна activity також може виконуватися в області скасування або в
гілці `workflow.Parallel` через підготовлений шлях. Worker із `Protector` для
payload відхиляє локальні activity. Див. [Локальні
activity](https://go.durable-workflow.com/sdk/workflow/#CallLocalActivity) у
документації Go.

</TabItem>
<TabItem value="php" label="PHP">

```php
<?php

use DurableWorkflow\Attribute\Workflow;
use DurableWorkflow\Worker\WorkflowContext;

final class CheckAddressWorkflow
{
    #[Workflow('addresses.check')]
    public function run(WorkflowContext $context, array $address): bool
    {
        return $context->localActivity('addresses.validate', [$address], [
            'start_to_close_timeout' => 10,
            'retry_policy' => ['max_attempts' => 3],
        ]);
    }
}
```

Кожен PHP worker підтримує локальні activity; вмикати нічого не потрібно.
`localActivity()` приймає `retry_policy`, `start_to_close_timeout`,
`schedule_to_close_timeout` і `heartbeat_timeout` та викидає
`InvalidArgumentException` для будь-якого іншого параметра. Worker, створений
з `activityProcesses: true` і `enablePreparedLocalActivities: true`,
використовує підготовлений шлях, який також дозволяє `cancellation_policy`.
Вмикайте або вимикайте цей параметр, лише коли немає відкритих run.

**Без `enablePreparedLocalActivities` локальна activity не може виконуватися у відкритій області
скасування.** Run там зупиняється.
Використовуйте натомість звичайну activity або виконайте локальну після області. У скасованій
області очищення може мати локальну в [щиті](./cancel-and-terminate.md#shield).

</TabItem>
<TabItem value="python" label="Python">

```python
from durable_workflow import workflow


@workflow.defn(name="addresses.check")
class CheckAddress:
    def run(self, ctx, address):
        return (yield ctx.local_activity(
            "addresses.validate",
            [address],
            start_to_close_timeout=10,
            retry_policy={"max_attempts": 3},
        ))
```

Кожен Python worker, що виконує workflow, підтримує локальні activity;
вмикати нічого не потрібно. `ctx.local_activity()` приймає `retry_policy`,
`start_to_close_timeout`, `schedule_to_close_timeout`, `heartbeat_timeout` і,
на підготовленому шляху, `cancellation_policy`. Workflow, який вимагає
захисту payload, не може її викликати.

</TabItem>
<TabItem value="rust" label="Rust">

```rust
use durable_workflow::{ActivityRetryPolicy, LocalActivityOptions, Worker, json};
use std::time::Duration;

pub fn configure(worker: Worker) -> Worker {
    let mut worker = worker.local_activities(true);
    worker.register_workflow("addresses.check", |ctx, input| async move {
        let address = input.get(0).cloned().unwrap_or_default();
        ctx.local_activity_with_options(
            "addresses.validate",
            LocalActivityOptions::new()
                .retry_policy(ActivityRetryPolicy::new(3))
                .start_to_close_timeout(Duration::from_secs(10)),
            json!([address]),
        )
        .await
    });
    worker
}
```

Worker вмикає їх через `Worker::local_activities(true)` і реєструє activity
звичайними методами реєстрації. Асинхронні callback-и мають поступатися
керуванням Tokio. Див. [Локальні
activity](https://rust.durable-workflow.com/durable_workflow/struct.LocalActivityOptions.html)
у документації Rust.

</TabItem>
<TabItem value="typescript" label="TypeScript">

```ts title="check-address.ts"
import { defineActivity, defineWorkflow } from '@durable-workflow/sdk/workflow';

interface Address {
  street: string;
  city: string;
}

const validate = defineActivity<[address: Address], boolean>('addresses.validate', {
  startToCloseTimeout: 10,
  retryPolicy: { maxAttempts: 3 },
});

export const checkAddress = defineWorkflow('addresses.check', async (ctx, address: Address) => {
  return await ctx.localActivity(validate, address);
});
```

Worker, що виконує workflow, підтримує локальні activity; вмикати нічого не
потрібно. Локальна activity виконується лише в кореневій області та поза
`ctx.all()` й іншими комбінаторами, а її посилання не може задавати
`taskQueue`, `scheduleToStartTimeout` або політику скасування `abandon`. Див.
[`ctx.localActivity()`](https://typescript.durable-workflow.com/api/sdk/workflow/WorkflowContext/#localactivity) у довіднику TypeScript API.

</TabItem>
</Tabs>

## Повторні спроби, тайм-аути та heartbeat-и {#retries-timeouts-and-heartbeats}

Worker виконує кожну спробу, поки утримує workflow task, і поновлює оренду
task, поки триває спроба. Тайм-аути означають те саме, що й для activity в
черзі:

| Тайм-аут | Обмежує |
| --- | --- |
| `start_to_close_timeout` | Одну спробу. Якщо тайм-аут не задано, усі п'ять SDK дають спробі одну годину. |
| `schedule_to_close_timeout` | Усі спроби разом із затримками між ними. |
| `heartbeat_timeout` | Проміжок між двома heartbeat-ами під час спроби. |

На відміну від звичайної activity, локальна activity має одну спробу, якщо її
політика повторних спроб не задає більше, бо кожна повторна спроба змушує workflow
task чекати. Політика дозволяє щонайбільше 100 спроб. Невдача, що вичерпала
спроби, надходить до коду workflow як звичайна невдача activity відповідного SDK,
так само як для activity в черзі; див. [Помилки й
відновлення](../failures-and-recovery.md#handling-exceptions).

На вбудованому шляху worker вичікує затримку кожної повторної спроби, поки
утримує workflow task, тож увесь розклад повторних спроб має вміститися в
один workflow task. Робіть локальні activity короткими, а їхні розклади
повторних спроб невеликими й використовуйте activity в черзі для довгих
розкладів.

## Втрата worker і replay {#worker-loss-and-replay}

Replay читає записану завершальну подію й повертає її результат або невдачу.
Він ніколи не виконує завершену локальну activity повторно.

Результат стає durable лише тоді, коли Server фіксує завершення. Якщо worker
буде втрачено раніше або він втратить оренду task під час виконання спроби,
він нічого не повідомить. Оренда workflow task закінчується, інший worker
забирає task, виконує replay історії й знову виконує локальну activity з
першої спроби. Робіть локальні activity безпечними для повторення, наприклад
передаючи ключ ідемпотентності системі, яку вони викликають.

Worker, який ви зупиняєте, наприклад під час розгортання, спершу завершує свої локальні
activity. На це він має [стільки ж часу](../deployment.md#sdk-worker-pod-shutdown), як і на
звичайні activity.

На підготовленому шляху спроба, яку втрачений worker залишив виконуватися,
записується як перервана, щойно закінчується її оренда, і повторюється, якщо
спроби ще залишилися.

## Вибір між локальною activity та activity в черзі {#choose-local-or-queued}

| Потреба | Використовуйте |
| --- | --- |
| Швидкий ідемпотентний крок, який worker workflow може виконати сам | Локальну activity |
| Повільне введення-виведення, робота з інтенсивним навантаженням на CPU або довгий розклад повторних спроб | [Activity](../defining-workflows/activities.md) в черзі |
| Власний парк worker-ів, task queue або обмеження частоти | Activity в черзі з [допуском task queue](../polyglot/task-queue-admission.md) |
| Кілька кроків activity на одному worker, що утримує локальний ресурс | [Сесію worker](./worker-sessions.md) |
| Записане значення без повторних спроб, тайм-аутів і heartbeat-ів | [Побічний ефект](./side-effects.md) |

## Підтримка в SDK {#support-by-sdk}

<SdkSupport features="local_activities" />

- **Go:** локальні activity виконуються також в областях
  скасування й паралельних групах.
- **PHP:** `enablePreparedLocalActivities` вмикає підготовлений шлях.
- **TypeScript:** локальні activity виконуються в кореневій області, поза
  комбінаторами.

Коли варто використовувати локальну activity, див. [Який різновид activity
обрати](../defining-workflows/activities.md#choosing-a-primitive).
