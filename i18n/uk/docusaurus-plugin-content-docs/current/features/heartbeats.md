---
sidebar_position: 8
title: Heartbeat
description: Повідомляйте, що спроба довготривалої activity жива, поновлюйте її оренду, записуйте поступ і дізнавайтеся про скасування, з правилами heartbeat Durable Workflow Server та Go, PHP, Python, Rust і TypeScript SDK.
tags:
  - activities
  - heartbeats
  - timeouts
keywords:
  - heartbeat activity
  - тайм-аут heartbeat
  - поступ activity
  - оренда activity
---

import Tabs from '@theme/Tabs';
import TabItem from '@theme/TabItem';

# Heartbeat {#heartbeats}

Heartbeat — це виклик, яким activity, що виконується, повідомляє Server, що
її спроба досі жива. Він поновлює оренду спроби, скидає тайм-аут heartbeat,
записує необов'язковий поступ і повертає, чи має спроба зупинитися.
Надсилайте heartbeat-и з кожної activity, що виконується довше кількох
секунд, і задавайте їй тайм-аут heartbeat, щоб збій або зависання worker
помічалися швидко, а не наприкінці довгого тайм-ауту start-to-close. Спробу
тоді витрачено, тож задайте
[політику повторних спроб](../defining-workflows/activities.md#options), якщо
роботу має перебрати інший worker.

## Що записує Server {#what-the-server-records}

Worker activity надсилає heartbeat через
`POST /api/worker/activity-tasks/{task_id}/heartbeat`. Тіло містить fence
спроби з claim (`lease_owner` і `activity_attempt_id`), а також
`registration_token`, якщо реєстрація worker його повернула, і необов'язкові
поля поступу, описані [нижче](#progress-snapshots). Будь-яке інше поле Server
відхиляє з `422 unsupported_request_field`.

Для heartbeat від спроби, яка наразі утримує activity, Server в одній
транзакції:

- задає час останнього heartbeat спроби;
- поновлює оренду спроби та оренду її task на тайм-аут activity task, типово
  300 секунд (`DW_ACTIVITY_TASK_TIMEOUT`). Поки запуск виконує очищення після
  запиту на скасування, кожне поновлення триває не більше 10 секунд і ніколи
  не виходить за дедлайн очищення;
- переносить дедлайн heartbeat на час, коли він записує heartbeat, плюс
  `heartbeat_timeout` activity;
- записує подію `ActivityHeartbeatRecorded` зі спробою, часом heartbeat,
  новим часом закінчення оренди та поступом;
- відповідає з `can_continue: true`, `cancel_requested: false`,
  `heartbeat_recorded: true`, `lease_expires_at` і `last_heartbeat_at`.

Heartbeat ніколи не пересуває дедлайн start-to-close чи schedule-to-close,
тож спроба не може виконуватися довше завдяки heartbeat-ам. Кожен прийнятий
heartbeat додає подію в історію запуску, тому надсилайте heartbeat-и з
фіксованою періодичністю, а не в щільному циклі.

Коли спроба не може продовжуватися, Server нічого не записує й відповідає з
`can_continue: false` і `reason`. `cancel_requested` має значення `true`,
коли activity має зупинитися через скасування, наприклад із причиною
`run_cancelled`, `run_terminated`, `activity_cancelled` або `task_cancelled`.
Закритий запуск, закрита або замінена спроба та прострочена оренда дають
причини на кшталт `run_closed`, `attempt_closed`, `stale_attempt` і
`lease_expired`. Heartbeat від власника оренди, який більше не утримує
спробу, відхиляється з `409`, наприклад `lease_owner_mismatch` або
`stale_attempt`. Пізній heartbeat ніколи не повертає прострочену оренду.

## Надсилання heartbeat-ів {#send-heartbeats}

Кожен приклад імпортує список частин, надсилає heartbeat після кожної
частини з поточним поступом і зупиняється, коли Server повідомляє, що спроба
не може продовжуватися.

<Tabs groupId="sdk-language">
<TabItem value="go" label="Go" default>

```go
package imports

import (
	"context"

	"go.durable-workflow.com/sdk/worker"
)

type ImportInput struct {
	Chunks []string
}

func storeChunk(ctx context.Context, chunk string) error {
	// Write the chunk to the destination, idempotently.
	return nil
}

func importChunks(ctx context.Context, input ImportInput) (int, error) {
	total := float64(len(input.Chunks))
	for index, chunk := range input.Chunks {
		if err := storeChunk(ctx, chunk); err != nil {
			return 0, err
		}
		done := float64(index + 1)
		if err := worker.RecordActivityHeartbeat(ctx, worker.ActivityProgress{
			Message: "importing",
			Current: &done,
			Total:   &total,
			Unit:    "chunks",
		}); err != nil {
			return 0, err
		}
	}
	return len(input.Chunks), nil
}
```

`worker.RecordActivityHeartbeat` чекає на відповідь Server. Коли Server
скасовує спробу, контекст activity завершується, а `context.Cause(ctx)`
дорівнює `worker.ErrActivityCancelled`; передавайте `ctx` у виклики, які
робить activity, щоб вони теж зупинилися. Див.
[Activity в Go](https://go.durable-workflow.com/sdk/worker/#RecordActivityHeartbeat).

</TabItem>
<TabItem value="php" label="PHP">

```php
<?php

use DurableWorkflow\Attribute\Activity;
use DurableWorkflow\Worker\ActivityContext;

final class ImportActivities
{
    #[Activity('imports.import-chunks')]
    public function importChunks(ActivityContext $context, array $chunks): int
    {
        foreach ($chunks as $index => $chunk) {
            $this->storeChunk($chunk);
            $context->heartbeat(['chunks_done' => $index + 1, 'chunks_total' => count($chunks)]);
        }

        return count($chunks);
    }

    private function storeChunk(string $chunk): void
    {
        // Write the chunk to the destination, idempotently.
    }
}
```

`heartbeat()` надсилає свій масив як `details` поступу. Він викидає
`ActivityCancelled`, коли Server відповідає, що спроба має зупинитися; дайте
винятку поширитися. Див.
[Heartbeat-и activity в PHP](https://php.durable-workflow.com/build/failures-retries/#heartbeat-long-attempts).

</TabItem>
<TabItem value="python" label="Python">

```python
from durable_workflow import activity


async def store_chunk(chunk):
    """Write the chunk to the destination, idempotently."""


@activity.defn(name="imports.import-chunks")
async def import_chunks(chunks):
    ctx = activity.context()
    for index, chunk in enumerate(chunks):
        await store_chunk(chunk)
        await ctx.heartbeat({"chunks_done": index + 1, "chunks_total": len(chunks)})
    return len(chunks)
```

`heartbeat()` надсилає свій словник як `details` поступу. Він викидає
`ActivityCancelled` у разі скасування та `ActivityWorkerLost`, коли спроба
втратила свої повноваження; дайте обом поширитися. Синхронна activity
використовує `ctx.heartbeat_sync()`. Див.
[Запити heartbeat у Python](https://python.durable-workflow.com/guides/activities/#long-activities).

</TabItem>
<TabItem value="rust" label="Rust">

```rust
use durable_workflow::{json, ActivityError, Value, Worker};

async fn store_chunk(_chunk: &Value) -> durable_workflow::Result<()> {
    // Write the chunk to the destination, idempotently.
    Ok(())
}

pub fn register(worker: &mut Worker) {
    worker.register_activity("imports.import-chunks", |ctx, input| async move {
        let chunks = input.get(0).and_then(Value::as_array).cloned().unwrap_or_default();
        for (index, chunk) in chunks.iter().enumerate() {
            store_chunk(chunk).await?;
            let response = ctx
                .heartbeat(json!({"chunks_done": index + 1, "chunks_total": chunks.len()}))
                .await?;
            if response.should_stop() {
                return Err(ActivityError::new("ImportStopped", "the Server stopped this attempt").into());
            }
        }
        Ok(json!(chunks.len()))
    });
}
```

`heartbeat()` надсилає своє значення як `details` поступу й повертає
відповідь Server. `should_stop()` має значення true, коли відповідь містить
`cancel_requested` або `can_continue: false`. Див.
[Heartbeat-и activity в Rust](https://rust.durable-workflow.com/durable_workflow/guide/activities/index.html#go-on-where-the-last-attempt-stopped).

</TabItem>
<TabItem value="typescript" label="TypeScript">

```ts title="import-chunks.ts"
import { defineActivity } from '@durable-workflow/sdk/workflow';
import { implementActivity } from '@durable-workflow/sdk/worker';

export const importChunks = defineActivity<[chunks: string[]], number>('imports.import-chunks', {
  startToCloseTimeout: 3_600,
  heartbeatTimeout: 30,
  retryPolicy: { maxAttempts: 5, backoffSeconds: [1, 5, 30] },
});

async function storeChunk(chunk: string, signal: AbortSignal): Promise<void> {
  // Write the chunk to the destination, idempotently, and stop when signal aborts.
  signal.throwIfAborted();
}

export const importChunksActivity = implementActivity(importChunks, async (ctx, chunks) => {
  for (const [index, chunk] of chunks.entries()) {
    await storeChunk(chunk, ctx.signal);
    await ctx.heartbeat({ message: 'importing', current: index + 1, total: chunks.length, unit: 'chunks' });
    ctx.signal.throwIfAborted();
  }
  return chunks.length;
});
```

Коли Server відповідає, що спроба має зупинитися, `ctx.signal` виконує abort
із причиною `ActivityStopped`. Див.
[`ctx.heartbeat()`](https://typescript.durable-workflow.com/api/sdk/worker/ActivityContext/#heartbeat).

</TabItem>
</Tabs>

## Вибір періодичності {#heartbeat-cadence-and-receipts}

Перший дедлайн heartbeat починається, коли Server передає спробу в оренду, ще
до того, як worker отримає task, і до того, як виконається код activity.
Кожен прийнятий heartbeat встановлює наступний дедлайн як час, коли Server
його записав, плюс `heartbeat_timeout`. Надсилання запиту чи отримання
відповіді не починає нового вікна, тож затримка запиту, повторні спроби
транспорту й паузи в worker витрачають вікно. Якщо heartbeat не надходить
вчасно, Server завершує спробу за тайм-аутом виду `heartbeat` і повторює її
згідно з політикою повторних спроб activity; див.
[Тайм-аут heartbeat](./timeouts.md#heartbeat-timeout).

Обирайте періодичність із запасом у межах тайм-ауту й обмежуйте роботу між
двома heartbeat-ами. З 30-секундним тайм-аутом heartbeat кожні 10 секунд
може спрацювати, якщо кожна частина роботи разом із запитом і його
повторними спробами вміщується в залишок часу. Виміряйте ці затримки й
залиште запас. Автоматичного heartbeat поступу чи пакетування немає: activity
надсилає кожен heartbeat сама. Heartbeat-и реєстрації worker і heartbeat-и
workflow task не підтримують activity живою.

Activity дізнається про скасування з відповіді на heartbeat, тож activity,
яка ніколи не надсилає heartbeat, виконується, доки не поверне результат, а
потім Server відхиляє її пізній результат. Одному блокувальному виклику
потрібен помічник, який надсилає heartbeat-и під час його виконання; дайте
виклику власний дедлайн і зупиніть помічника, коли виклик повернеться.
Worker-и Python можуть скористатися
[рецептом із допоміжним потоком](https://python.durable-workflow.com/guides/activities/#one-long-blocking-call).

## Знімки поступу {#progress-snapshots}

Heartbeat може містити знімок поступу на верхньому рівні свого тіла. Server
перевіряє кожне отримане поле:

| Поле | Тип |
| --- | --- |
| `message` | Рядок |
| `current` | Скінченне число |
| `total` | Скінченне число |
| `unit` | Рядок |
| `details` | Об'єкт або масив JSON |

Будь-яке інше значення відхиляється з `422 invalid_heartbeat_progress`.
Server зберігає знімок в `ActivityHeartbeatRecorded` у полі `progress`, а
Waterline та експорт історії показують останній знімок для activity та її
спроби.

`worker.ActivityProgress` Go SDK і параметри heartbeat TypeScript SDK задають
усі п'ять полів. PHP, Python і Rust SDK надсилають те, що ви передаєте в
`heartbeat()`, як `details`. Тримайте знімки малими й призначеними для
людей, наприклад `2 of 5 chunks`; heartbeat — це не потік журналу.

## Відновлення з останнього heartbeat {#acknowledged-checkpoint}

Повторна спроба може продовжити з місця, де зупинилася попередня. Коли worker
оголошує можливість `activity_heartbeat_resume`, Server додає
`last_heartbeat_details` і `last_heartbeat_at` у claim кожної повторної
спроби: `details` найновішого heartbeat, який записала будь-яка попередня
спроба тієї самої activity.

| SDK | Читання останнього heartbeat під час повторної спроби |
| --- | --- |
| Go | `worker.LastActivityHeartbeat(ctx)`, що повертає nil, якщо heartbeat не записано, і `worker.ErrActivityHeartbeatResumeUnavailable`, коли claim не може його передати, наприклад у local activity |
| PHP | `$context->lastHeartbeatCheckpoint()`, що повертає `null`, якщо heartbeat не записано |
| Python | `ctx.last_heartbeat_checkpoint()`, що повертає `None`, якщо heartbeat не записано |
| Rust | `ctx.last_heartbeat_checkpoint()`, що повертає `Ok(None)`, якщо heartbeat не записано |
| TypeScript | `ctx.lastHeartbeatCheckpoint()`, що повертає `null`, якщо heartbeat не записано, і викидає `ActivityHeartbeatResumeUnavailable`, коли claim не може його передати, наприклад у local activity |

Heartbeat, відповіді на який worker так і не отримав, міг бути записаний, а
міг і ні, тому відновлюйтеся з того, що вказано в claim, а не з того, що
попередня спроба вважала надісланим. Деталі heartbeat записують лише власний
поступ activity: зовнішня операція має власну точку фіксації, тож повторно
використовуйте стабільний ключ ідемпотентності й перевіряйте квитанцію
постачальника, перш ніж повторювати операцію. Коли зовнішня операція
потребує виключного володіння, нехай постачальник відхиляє застарілі
fencing-токени. Див.
[повторні спроби та ідемпотентність activity](../constraints/execution-guarantees.md#activity-execution-is-at-least-once).
