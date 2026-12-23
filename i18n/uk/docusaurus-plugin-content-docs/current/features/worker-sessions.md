---
sidebar_position: 24
title: Сесії worker
description: Виконуйте послідовність activity на одному worker, що утримує оренду сесії, заради пам'яті GPU, локальних файлів чи іншого локального стану процесу, з правилами оренди, допуску й втрати власника, які контролює Durable Workflow Server, у Go, PHP, Python, Rust і TypeScript SDK.
tags:
  - activities
  - workers
  - affinity
  - operations
keywords:
  - сесії worker
  - прив'язка activity
  - worker-и з GPU
  - worker-и з локальною файловою системою
  - сесії протоколу worker
---

import Tabs from '@theme/Tabs';
import TabItem from '@theme/TabItem';
import SdkSupport from '@site/src/components/SdkSupport';

# Сесії worker {#worker-sessions}

Сесія worker виконує послідовність activity на одному worker. Використовуйте
її, коли кілька кроків activity спільно використовують щось, що утримує один
процес: модель, завантажену в пам'ять GPU, файли, завантажені на локальний
диск, або відкрите з'єднання з пристроєм. Server передає сесію одному worker
за раз і, поки діє його оренда, пропонує activity сесії лише цьому worker.

Сесія не робить пам'ять процесу durable. Якщо worker, який її утримує, буде
втрачено, інший worker може перебрати сесію, і він мусить відтворити те, що
утримував утрачений worker.

## Що записує і контролює Server {#what-the-server-records-and-enforces}

Workflow вказує сесію для кожної activity, яка має виконуватися в ній.
Команда `schedule_activity` містить об'єкт `worker_session`, і Server записує
його разом із параметрами activity:

| Поле | Типово | Обмеження |
| --- | --- | --- |
| `session_id` | Обов'язкове | Непорожнє; унікальне в межах простору імен. |
| `queue` | Task queue activity | Має збігатися з чергою activity, якщо задано обидва. |
| `requirements` | Немає | Рядки можливостей, наприклад `gpu:nvidia-l4` або `fs:documents`. |
| `lease_seconds` | 120 | Щонайбільше 86 400. |
| `ttl_seconds` | 1 800 | Щонайбільше 2 592 000 (30 днів). |
| `max_concurrent_activities` | 1 | Щонайбільше 1 000. |
| `create_if_missing` | `true` | |
| `allow_reacquire_after_failure` | `true` | |

Server пропонує activity сесії лише тому worker, який:

- використовує протокол worker `1.8` або новіший;
- зареєстрував можливість `worker_sessions` і позначив її як підтримувану у
  своєму маніфесті можливостей;
- опитує task queue сесії;
- перелічує кожну з вимог сесії в `capabilities` своєї реєстрації;
- утримує сесію або може створити чи перебрати її.

Спочатку виконується маршрутизація черг, тож сесія ніколи не переносить
activity в іншу чергу. Кожна реєстрація worker також обмежує кількість сесій,
які він утримує одночасно, через `max_concurrent_worker_sessions`.

### Утримання сесії {#holding-a-session}

Оренду сесії в кожен момент утримує щонайбільше один worker. Server передає
оренду worker, коли виконується одна з умов:

- сесії з таким ID не існує, а `create_if_missing` має значення true. Перша
  допущена activity створює її;
- worker уже утримує її;
- оренда сесії закінчилася або її власника втрачено, а
  `allow_reacquire_after_failure` має значення true.

Worker також може сам створити сесію до опитування через
`POST /api/worker/sessions`. Server відхиляє такий запит з
`worker_not_registered` для worker, який не зареєструвався, і з
`session_queue_mismatch`, коли черга сесії не є чергою worker.

Оренда сесії не замінює власної оренди activity. Кожна спроба й надалі має
власний ID спроби, оренду, heartbeat-и, тайм-аути й результат, а запізнілий
результат від заміненої спроби відхиляється, як для будь-якої activity.

### Життєвий цикл {#lifecycle}

| Подія | Наслідок |
| --- | --- |
| Activity в сесії надсилає heartbeat | Поновлює оренду сесії та оренду спроби. |
| `POST /api/worker/sessions/{sessionId}/heartbeat` | Поновлює оренду сесії без activity. |
| `DELETE /api/worker/sessions/{sessionId}` | Закриває сесію. |
| Оренду не поновлено вчасно | Сесія стає `expired`. |
| Реєстрація власника застаріває або зникає | Сесія стає `orphaned`. |
| Минає абсолютний TTL | Сесія завершується з `ttl_expired`. |

Закриття сесії та досягнення її TTL назавжди завершують цей ID сесії: пізніша
activity у ній ніколи не стартує і завершується за своїм тайм-аутом
schedule-to-start або schedule-to-close. Задавайте activity сесії один із цих
тайм-аутів і використовуйте новий ID сесії для нової роботи. Сесію, оренда
якої закінчилася, або осиротілу сесію можна перебрати, коли
`allow_reacquire_after_failure` має значення true. Новий власник зберігає
початковий TTL сесії; поновлення оренди ніколи його не подовжує.

Server перевіряє оренду й TTL сесії, коли читає сесію, тож статус змінюється
під час наступного читання після того, як минув дедлайн, а не точно в цей
момент.

Коли Server не може передати worker сесію, він відповідає з однією з таких
причин:

| Причина | Значення |
| --- | --- |
| `worker_sessions_unavailable` | Worker використовує протокол, старіший за `1.8`. |
| `session_requirements_not_met` | Можливості worker не покривають вимог сесії. |
| `session_owned_by_another_worker` | Чинну оренду утримує інший worker. |
| `session_missing` | Сесії не існує, а `create_if_missing` має значення false. |
| `session_closed` | Сесію закрито, і її не можна відкрити знову. |
| `session_reacquire_disallowed` | Власника втрачено, а `allow_reacquire_after_failure` має значення false. |
| `session_activity_limit_exceeded` | Сесія вже виконує `max_concurrent_activities` спроб. |
| `worker_session_limit_exceeded` | Worker уже утримує `max_concurrent_worker_sessions` сесій. |
| `session_not_found`, `session_not_active`, `session_owner_mismatch` | Heartbeat вказує сесію, якої немає, яка не активна або яку утримує інший worker. |

### Скасування та зупинка {#cancellation-and-shutdown}

Скасування workflow доходить до activity в сесії через відповідь на її
heartbeat, як і для будь-якої activity; утримання сесії ніколи не дозволяє
activity його ігнорувати. Worker має закрити сесії, які він утримує, перш ніж
зупинитися. Activity, які ще виконуються, завершуються, зазнають невдачі,
скасовуються або закінчуються за власними орендами спроб.

## Виконання activity в сесії {#run-activities-in-a-session}

Кожен приклад завантажує документ і перетворює його на тому самому worker.
Workflow використовує одну сесію на запуск, тож новий запуск ніколи повторно
не використовує ID сесії, який закрив попередній запуск.

<Tabs groupId="sdk-language">
<TabItem value="go" label="Go" default>

```go
package documents

import (
	"time"

	dw "go.durable-workflow.com/sdk"
	"go.durable-workflow.com/sdk/worker"
	"go.durable-workflow.com/sdk/workflow"
)

type Job struct {
	ID  string
	URL string
}

var (
	Download = dw.Activity[Job, string]("documents.download")
	Convert  = dw.Activity[string, string]("documents.convert")
)

func convertDocument(ctx workflow.Context, job Job) (string, error) {
	options := workflow.ActivityOptions{
		StartToCloseTimeout:    time.Minute,
		ScheduleToStartTimeout: 5 * time.Minute,
		WorkerSession: &workflow.WorkerSessionOptions{
			ID:           "documents:" + job.ID,
			Requirements: []string{"fs:documents"},
		},
	}
	path, err := workflow.CallActivityWithOptions(ctx, Download, job, options)
	if err != nil {
		return "", err
	}
	return workflow.CallActivityWithOptions(ctx, Convert, path, options)
}

func newWorker(registry *worker.Registry) *worker.Worker {
	return worker.New(registry, worker.Config{
		TaskQueue:           "documents",
		WorkerSessions:      true,
		SessionCapabilities: []string{"fs:documents"},
	})
}
```

Потрібен Native 3.62.0 або новіший. Задайте `WorkerSessions` для worker activity
і для worker workflow. Activity може закрити свою сесію через
`worker.CloseWorkerSession(ctx)`, а activity, що виконується і втратила сесію,
зупиняється з причиною, яка відповідає `worker.ErrWorkerSessionLost`. Див.
[Сесії worker](https://go.durable-workflow.com/sdk/worker/#CloseWorkerSession) у
документації Go.

</TabItem>
<TabItem value="php" label="PHP">

```php
<?php

use DurableWorkflow\Attribute\Workflow;
use DurableWorkflow\Worker\WorkerSessionOptions;
use DurableWorkflow\Worker\WorkflowContext;

final class ConvertDocumentWorkflow
{
    #[Workflow('documents.convert-document')]
    public function run(WorkflowContext $context, string $jobId, string $url): string
    {
        $session = new WorkerSessionOptions(sessionId: 'documents:'.$jobId);
        $options = [
            'start_to_close_timeout' => 60,
            'schedule_to_start_timeout' => 300,
            'worker_session' => $session->toWire(),
        ];

        $path = $context->activity('documents.download', [$jobId, $url], $options);

        return $context->activity('documents.convert', [$path], $options);
    }
}
```

Кожен PHP worker підтримує сесії worker. Workflow передає масив `toWire()`
сесії як параметр activity `worker_session`.
`Worker::workerSession($options)` повертає дескриптор із `create()`,
`renew()` і `close($reason)` для явних викликів життєвого циклу.

Починаючи з PHP SDK 3.63.0, PHP worker перелічує вимоги, які він може
задовольнити, у `sessionCapabilities`, наприклад
`new Worker($client, 'documents', sessionCapabilities: ['gpu:nvidia-l4'])`.
Тоді він може утримувати сесії, усі `requirements` яких є в цьому списку.
`maxConcurrentWorkerSessions` обмежує кількість сесій, які він утримує
одночасно, і типово дорівнює 10. Раніші PHP worker-и не реєструють
можливостей для вимог, тож утримують лише сесії без `requirements`. Мости
Laravel і Symfony читають `worker.session_capabilities` і
`worker.max_concurrent_worker_sessions`.

</TabItem>
<TabItem value="python" label="Python">

```python
from durable_workflow import Worker, WorkerSessionOptions, workflow


@workflow.defn(name="documents.convert-document")
class ConvertDocument:
    def run(self, ctx, job_id, url):
        session = WorkerSessionOptions(
            session_id="documents:" + job_id,
            requirements=("fs:documents",),
        )
        options = dict(
            worker_session=session,
            start_to_close_timeout=60,
            schedule_to_start_timeout=300,
        )
        path = yield ctx.schedule_activity("documents.download", [job_id, url], **options)
        return (yield ctx.schedule_activity("documents.convert", [path], **options))


def build_worker(client, activities):
    return Worker(
        client,
        task_queue="documents",
        workflows=[ConvertDocument],
        activities=activities,
        capabilities=["fs:documents"],
    )
```

Кожен Python worker підтримує сесії worker; `capabilities` перелічує вимоги,
які він задовольняє, а `max_concurrent_worker_sessions` обмежує кількість
сесій, які він утримує (типово 10). `worker.worker_session(options)` повертає
дескриптор із `create()`, `renew()` і `close(reason)`. Див.
[Сесії worker](https://python.durable-workflow.com/guides/activities/#keep-activities-on-one-worker) у документації Python
SDK, де є рецепт відтворення локального ресурсу після втрати власника.

</TabItem>
<TabItem value="rust" label="Rust">

```rust
use durable_workflow::{Worker, WorkerSessionOptions, json};

pub fn configure(worker: Worker) -> Worker {
    let mut worker = worker.worker_sessions(true).capabilities(["fs:documents"]);
    worker.register_workflow("documents.convert-document", |ctx, input| async move {
        let job_id = input.get(0).and_then(|value| value.as_str()).unwrap_or_default().to_owned();
        let session = WorkerSessionOptions::new(format!("documents:{job_id}"))
            .requirements(["fs:documents"]);
        let path = ctx
            .activity("documents.download", input.clone())
            .in_worker_session(session.clone())
            .await?;
        ctx.activity("documents.convert", json!([path]))
            .in_worker_session(session)
            .await
    });
    worker
}
```

Worker вмикає сесії через `Worker::worker_sessions(true)` і перелічує вимоги,
які він задовольняє, через `capabilities(...)`. Усередині activity
`ctx.worker_session()` повертає дескриптор сесії. Локальні activity не можуть
використовувати маршрутизацію сесій. Див. [Сесії
worker](https://rust.durable-workflow.com/durable_workflow/struct.WorkerSessionOptions.html)
у документації Rust.

</TabItem>
<TabItem value="typescript" label="TypeScript">

```ts title="documents.ts"
import { type ActivityImplementation, Worker } from '@durable-workflow/sdk/worker';
import { defineActivity, defineWorkflow, withActivityOptions } from '@durable-workflow/sdk/workflow';

export const download = defineActivity<[jobId: string, url: string], string>('documents.download');
export const convert = defineActivity<[path: string], string>('documents.convert');

export const convertDocument = defineWorkflow('documents.convert-document', async (ctx, jobId: string, url: string) => {
  const options = {
    startToCloseTimeout: 60,
    scheduleToStartTimeout: 300,
    workerSession: { id: `documents:${jobId}`, requirements: ['fs:documents'] },
  };
  const path = await ctx.activity(withActivityOptions(download, options), jobId, url);
  return ctx.activity(withActivityOptions(convert, options), path);
});

export function buildWorker(activities: ActivityImplementation<readonly never[], unknown>[]): Worker {
  return new Worker({
    endpoint: 'http://localhost:8080',
    token: process.env.DW_WORKER_TOKEN,
    taskQueue: 'documents',
    workflows: [convertDocument],
    activities,
    workerSessions: { capabilities: ['fs:documents'] },
  });
}
```

Worker вмикає сесії через `workerSessions`:
`capabilities` перелічує вимоги, які він задовольняє, а
`maxConcurrentSessions` обмежує кількість сесій, які він утримує (типово 10).
Worker, який лише виконує workflow, потребує `workerSessions: true`. Усередині
activity `ctx.closeWorkerSession(reason)` закриває сесію. Локальні activity не
можуть використовувати маршрутизацію сесій. Див.
[`WorkerSessionOptions`](https://typescript.durable-workflow.com/api/sdk/workflow/WorkerSessionOptions/) у довіднику TypeScript API.

</TabItem>
</Tabs>

## Відтворення стану після втрати власника {#rebuild-state-after-holder-loss}

Коли власник зникає посеред послідовності, activity, що виконувалися,
поводяться як будь-які інші: їхні оренди закінчуються, Server планує ще одну
спробу, якщо це дозволяє їхня
[політика повторних спроб](../defining-workflows/activities.md#options), а
інакше завершує їх невдачею, і запізнілі результати відхиляються. Уже зафіксовані результати відтворюються
під час replay без повторного виконання activity. Потім новий власник
перебирає сесію й виконує решту activity.

Пишіть activity сесії так, щоб кожна з них могла відтворити локальний ресурс
із durable вхідних даних, наприклад ID завдання або URL, коли його немає.
Використовуйте ключі ідемпотентності для зовнішніх ефектів, які могла почати
перервана спроба.

## Перегляд сесій {#inspect-sessions}

`GET /api/worker-sessions` перелічує сесії простору імен з їхнім статусом
(`active`, `closed`, `expired`, `failed` або `orphaned`), власником, чергою,
вимогами, дедлайнами оренди й TTL і причиною невдачі, а
`GET /api/worker-sessions/{sessionId}` описує одну сесію. Server оголошує
контракт сесій у `GET /api/cluster/info` у
`worker_protocol.server_capabilities.worker_sessions` і публікує його як
[`worker-sessions-runtime.schema.json`](/platform-protocol-specs/worker-sessions-runtime.schema.json).

## Підтримка в SDK {#support-by-sdk}

<SdkSupport features="worker_sessions" />

Щоб утримувати сесії, які мають `requirements`, worker PHP потребує SDK 3.63.0
або новішого.

## Коли обирати сесію worker {#choose-a-worker-session}

Віддавайте перевагу звичайним activity, коли кроки незалежні, і одній більшій
activity, коли вся операція є одним атомарним побічним ефектом. Використовуйте
сесію лише тоді, коли кілька кроків activity мають спільно використовувати
локальний ресурс worker, а workflow може дозволити собі відтворити його після
втрати worker. Інші різновиди описано в розділі [Який різновид activity
обрати](../defining-workflows/activities.md#choosing-a-primitive).
