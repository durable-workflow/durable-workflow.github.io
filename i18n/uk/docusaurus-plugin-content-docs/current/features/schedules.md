---
sidebar_position: 20
title: Розклади
description: Запускайте workflow за розкладом cron або інтервалу, який зберігає й запускає Durable Workflow Server, з політиками перекриття, jitter, backfill і походженням із розкладу, з Go, PHP, Python, Rust і TypeScript SDK та CLI dw.
tags:
  - schedules
  - cron
  - workflows
keywords:
  - розклад workflow
  - workflow за cron
  - backfill розкладу
---

import Tabs from '@theme/Tabs';
import TabItem from '@theme/TabItem';

# Розклади {#schedules}

Розклад запускає workflow за повторюваним графіком. Це іменований durable
об'єкт у просторі імен: Server зберігає його, обчислює, коли настає наступне
спрацювання, і сам запускає кожен запуск. Щоб розклад спрацьовував, не
потрібно тримати увімкненим жоден worker чи демон cron, хоча для того, щоб
запущені запуски просувалися, task queue дії має опитувати worker.

## Що записує Server {#what-the-server-records}

`POST /api/schedules` створює розклад із таких частин:

- **специфікація (spec)**: один або кілька `cron_expressions`, один або кілька
  `intervals` чи і те, і те, а також IANA `timezone` для виразів cron.
  Специфікація без жодного з них відхиляється з `422 invalid_schedule_spec`, а
  некоректний вираз cron — з `422 invalid_cron_expression`;
- **дія (action)**: `workflow_type`, який треба запустити, його `task_queue`,
  його `input` і необов'язкові `execution_timeout_seconds` та
  `run_timeout_seconds` (щонайменше 1) для кожного запуску, який вона починає;
- необов'язкові налаштування: `schedule_id` завдовжки до 128 символів (Server
  згенерує його, якщо ви його не вкажете), `overlap_policy` (типово `skip`),
  `jitter_seconds` від 0 до 3 600, `max_runs`, `memo`, що копіюється в кожен
  розпочатий запуск, `note` завдовжки до 1 000 символів і `paused`.

Другий розклад із тим самим ідентифікатором у просторі імен відхиляється з
`409 schedule_already_exists`, а невідомий ідентифікатор повертає
`404 schedule_not_found`. `search_attributes` перевіряються за пошуковими атрибутами, зареєстрованими в
просторі імен, як під час запуску workflow, і копіюються в кожен запуск, який
стартує розклад. Оновлення з `search_attributes` замінює їх для наступних
запусків, а порожнє значення їх очищає. `query` списку розкладів може
фільтрувати за ними. Native Server до 3.71.0 відхиляє непорожні
`search_attributes` з `422 schedule_search_attributes_unavailable`.

Кожна зміна життєвого циклу записується у власний потік аудиту розкладу, а
кожен запуск, який починає розклад, записує подію `ScheduleTriggered`; див.
[Історія](#history-event-types).

## Створення розкладу {#creating-a-schedule}

Кожен приклад створює `nightly-report`, який запускає `reports.daily` у черзі
`reports` о 02:00 за нью-йоркським часом, пропускає ніч, якщо попередній запуск
ще відкритий, і розподіляє старт у межах п'яти хвилин.

<Tabs groupId="sdk-language">
<TabItem value="go" label="Go" default>

```go
package reports

import (
	"context"
	"time"

	dw "go.durable-workflow.com/sdk"
	"go.durable-workflow.com/sdk/client"
)

type Report struct {
	Kind string
}

var DailyReport = dw.Workflow[Report, string]("reports.daily")

func createNightlyReport(ctx context.Context, c *client.Client) error {
	action, err := client.ScheduleWorkflow(DailyReport, "reports", Report{Kind: "nightly"})
	if err != nil {
		return err
	}
	_, err = c.CreateSchedule(ctx, client.ScheduleOptions{
		ID: "nightly-report",
		Spec: client.ScheduleSpec{
			CronExpressions: []string{"0 2 * * *"},
			Timezone:        "America/New_York",
		},
		Action:        action,
		OverlapPolicy: client.ScheduleOverlapSkip,
		Jitter:        5 * time.Minute,
	})
	return err
}
```

`c.Schedule(id)` повертає handle наявного розкладу з `Describe`, `Update`,
`Pause`, `Resume`, `Trigger`, `Backfill`, `History` і `Delete`.

</TabItem>
<TabItem value="php" label="PHP">

```php
<?php

use DurableWorkflow\Client;
use DurableWorkflow\Model\ScheduleAction;
use DurableWorkflow\Model\ScheduleSpec;

function createNightlyReport(Client $client): void
{
    $client->createSchedule(
        spec: new ScheduleSpec(
            cronExpressions: ['0 2 * * *'],
            timezone: 'America/New_York',
        ),
        action: new ScheduleAction(
            workflowType: 'reports.daily',
            taskQueue: 'reports',
            input: ['nightly'],
        ),
        scheduleId: 'nightly-report',
        overlapPolicy: 'skip',
        jitterSeconds: 300,
    );
}
```

`createSchedule()` повертає `ScheduleHandle`; `$client->scheduleHandle($id)`
повертає handle наявного розкладу.

</TabItem>
<TabItem value="python" label="Python">

```python
from durable_workflow import Client, ScheduleAction, ScheduleSpec


async def create_nightly_report(client: Client) -> None:
    await client.create_schedule(
        schedule_id="nightly-report",
        spec=ScheduleSpec(cron_expressions=["0 2 * * *"], timezone="America/New_York"),
        action=ScheduleAction(
            workflow_type="reports.daily",
            task_queue="reports",
            input=["nightly"],
        ),
        overlap_policy="skip",
        jitter_seconds=300,
    )
```

`client.get_schedule_handle(schedule_id)` повертає handle наявного розкладу.

</TabItem>
<TabItem value="rust" label="Rust">

Починаючи з Rust SDK 6.8.0, `Client::create_schedule` створює розклад і
повертає `ScheduleHandle`, який описує, оновлює, призупиняє, відновлює,
запускає, виконує backfill, читає історію та видаляє його.
`Client::schedule_handle` звертається до наявного розкладу, а
`Client::list_schedules` посторінково перебирає розклади; див.
[Rust SDK](https://rust.durable-workflow.com/).

```rust
use durable_workflow::{
    Client, ScheduleAction, ScheduleOptions, ScheduleOverlapPolicy, ScheduleSpec,
};

let schedule = client
    .create_schedule(
        ScheduleOptions::new(
            ScheduleSpec::new().cron("0 2 * * *").timezone("America/New_York"),
            ScheduleAction::new("reports.daily", serde_json::json!([]))?
                .task_queue("reports"),
        )
        .schedule_id("nightly-report")
        .overlap_policy(ScheduleOverlapPolicy::Skip)
        .jitter_seconds(300),
    )
    .await?;
```

</TabItem>
<TabItem value="typescript" label="TypeScript">

```ts title="create-nightly-report.ts"
import { Client } from '@durable-workflow/sdk/client';

export async function createNightlyReport(client: Client): Promise<void> {
  await client.createSchedule({
    scheduleId: 'nightly-report',
    spec: { cronExpressions: ['0 2 * * *'], timezone: 'America/New_York' },
    action: { workflow: 'reports.daily', taskQueue: 'reports', args: ['nightly'] },
    overlapPolicy: 'skip',
    jitterSeconds: 300,
  });
}
```

`client.scheduleHandle(id)` повертає handle наявного розкладу. Його
`history()` проходить історію аудиту розкладу, навіть після видалення
розкладу.

</TabItem>
</Tabs>

CLI `dw` керує тими самими розкладами за допомогою `dw schedule:create`,
`list`, `describe`, `update`, `pause`, `resume`, `trigger`, `backfill` і
`delete`; див. [довідник CLI](../polyglot/cli-reference.md).

## Специфікації {#specs}

### Вирази cron і часові пояси {#time-zones-and-daylight-saving-time}

Вирази cron обирають місцевий час у `timezone` розкладу. Переведення
годинника підпорядковується таким правилам:

- Коли поле годин обирає конкретні години, місцевий час, який повторюється
  під час переведення годинника назад, спрацьовує один раз — під час першого
  настання. У Нью-Йорку `30 1 * * *` того дня спрацьовує о 01:30 EDT.
- Місцевий час, пропущений під час переведення годинника вперед, спрацьовує
  один раз, зсунутий на розмір пропуску. Нью-йоркський `30 2 * * *` того дня
  спрацьовує о 03:30.
- Поле годин, яке обирає кожну годину, наприклад `*`, `*/1`, `0-23` або
  `@hourly`, зберігає поведінку за фактично минулим часом протягом повторюваної
  години, тож `*/15 * * * *` і далі спрацьовує кожні 15 реальних хвилин.

Використовуйте `UTC`, щоб уникнути переведення місцевого годинника, або
інтервал, коли фіксована тривалість важливіша за місцевий час.

### Інтервали {#interval-based-schedules}

Інтервал спрацьовує через кожну фіксовану тривалість, вирівняну за епохою Unix
плюс необов'язкове зміщення. Server зберігає обидва значення як тривалості
ISO 8601, наприклад `PT30M` або `P1D`. Погодинний інтервал зі зміщенням у
п'ять хвилин спрацьовує о `:05` кожної години.

| SDK | Інтервал |
| --- | --- |
| Go | `client.ScheduleInterval{Every: time.Hour, Offset: 5 * time.Minute}` |
| PHP | `['every' => 'PT1H', 'offset' => 'PT5M']` |
| Python | `{"every": "PT1H", "offset": "PT5M"}` |
| TypeScript | `{ everySeconds: 3600, offsetSeconds: 300 }` |
| CLI | `--interval=PT1H` |

Специфікація з кількома виразами cron та інтервалами спрацьовує в найближчий
майбутній момент серед усіх них.

## Політики перекриття {#overlap-policies}

Коли розклад спрацьовує, поки запуск, який він почав останнім, ще відкритий,
політика перекриття визначає, що станеться:

| Політика | Поведінка |
| --- | --- |
| `skip` | Не починати запуск; записати пропуск. Типова поведінка. |
| `buffer_one` | Відкласти один старт, доки відкритий запуск не закриється; подальші спрацювання пропускаються як `buffer_full`. |
| `buffer_all` | Відкладати кожен старт і виконувати їх один за одним у міру закриття кожного запуску. |
| `cancel_other` | Скасувати відкритий запуск, а потім почати новий. |
| `terminate_other` | Примусово завершити відкритий запуск, а потім почати новий. |
| `allow_all` | Почати новий запуск у будь-якому разі. |

`cancel_other` і `terminate_other` одразу закривають відкритий запуск із
причиною "Schedule overlap: cancel_other policy applied." (або
`terminate_other`); див. [Скасування та примусове завершення](./cancel-and-terminate.md).
Клієнт Go називає політики `client.ScheduleOverlapSkip`,
`ScheduleOverlapBufferOne` тощо; інші клієнти приймають рядки.

## Керування розкладом {#managing-schedules}

| Операція | Маршрут | Дія |
| --- | --- | --- |
| Опис | `GET /api/schedules/{id}` | Специфікація, дія, політики, статус, час наступного спрацювання, останні дії та лічильники. |
| Список | `GET /api/schedules` | Фільтрує за `status`, `workflow_type` і `query`, типово 50 на сторінку, щонайбільше 200. |
| Оновлення | `PUT /api/schedules/{id}` | Замінює надіслані поля. Уже розпочаті запуски зберігають свої налаштування. |
| Призупинення | `POST /api/schedules/{id}/pause` | Зупиняє спрацювання, з необов'язковою приміткою. |
| Відновлення | `POST /api/schedules/{id}/resume` | Обчислює час наступного спрацювання від поточного моменту. Спрацювання, пропущені під час призупинення, не виконуються; за потреби виконайте для них backfill. |
| Ручний запуск | `POST /api/schedules/{id}/trigger` | Спрацьовує один раз зараз, з необов'язковою політикою перекриття для цього спрацювання. |
| Backfill | `POST /api/schedules/{id}/backfill` | Спрацьовує для кожного настання між часом початку й часом завершення. |
| Історія | `GET /api/schedules/{id}/history` | Потік аудиту розкладу. |
| Видалення | `DELETE /api/schedules/{id}` | Зупиняє розклад. Розпочаті ним запуски продовжують працювати. |

## Коли розклад спрацьовує {#triggering-schedules}

### Політика пропущених спрацювань {#missed-fire-policy}

Спрацювання в реальному часі використовують підхід **спрацювати один раз, а
потім продовжити**. Якщо Server не працював або не встигав протягом одного чи
кількох моментів спрацювання, наступний прохід починає один запуск для
простроченого моменту, записує цей момент як його `occurrence_time` і
обчислює час наступного спрацювання від поточного годинника. Проміжні
настання пропускаються. Використовуйте [backfill](#backfill), коли має бути
виконане кожне пропущене настання.

### Розмір проходу та сплески {#pass-size-and-bursts}

Кожен процес Server виконує цикл обслуговування: він чекає 250 мс, потім
обробляє до 100 відкладених стартів і запускає до 100 розкладів, час яких
настав, починаючи з найстарішого `next_fire_at`. Розмір пакета фіксований.
Проходи розкладів серіалізуються між вузлами Server, тож додавання вузлів не
збільшує пропускну здатність. Сплеск із `N` розкладів, час яких настав
одночасно, спрацьовує протягом `ceil(N / 100)` проходів у порядку настання
строку.

Старт, який Server відхилив, записується як невдача, і розклад переходить до
свого наступного настання. Розклад, специфікацію якого неможливо обчислити,
залишається таким, що очікує спрацювання, і повторюється на кожному проході.
Налаштуйте сповіщення за операторськими метриками `schedules.missed`,
`schedules.oldest_overdue_at` і `schedules.max_overdue_ms`, а також за
зростанням `schedules.failures_total`.

### Jitter {#jitter}

Розклади з однаковим виразом cron спрацьовують в одну й ту саму мить. Задайте
`jitter_seconds`, щоб відкласти кожне спрацювання на випадковий проміжок від 0
до вказаної кількості секунд. Затримка вибирається заново щоразу, коли
обчислюється час наступного спрацювання: після спрацювання, відновлення або
оновлення. Backfill ігнорує jitter і використовує точні моменти настання.

### Максимальна кількість запусків {#max-runs}

З `max_runs` розклад веде зворотний відлік стартів, що залишилися. Після
останнього Server видаляє розклад і записує `ScheduleDeleted` з причиною
`max_runs_exhausted`.

### Пропуски {#skip-tracking}

Спрацювання, яке не починає жодного запуску, записує `ScheduleTriggerSkipped`
із причиною: `overlap_policy_skip`, `buffer_full`, `status_not_triggerable`
(розклад призупинено або видалено), `remaining_actions_exhausted` або
`already_fired_occurrence` (запуск для цього настання вже розпочато). Опис
показує кількість пропусків і причину останнього пропуску.

## Backfill {#backfill}

Backfill починає запуск для кожного настання специфікації в минулому вікні,
наприклад після призупинення, збою або запізнілого створення. Кожне настання
використовує свій точний час без jitter. Політика перекриття застосовується до
кожного настання, за винятком того, що `buffer_one` і `buffer_all` діють як
`allow_all`, бо backfill має запустити кожне настання, а не ставити його в
чергу. Ви можете передати політику для всього backfill. Вікно з понад 10 000
настань відхиляється з `422 backfill_range_too_large`, а backfill зупиняється,
коли вичерпується `max_runs`.

| SDK | Backfill |
| --- | --- |
| Go | `handle.Backfill(ctx, start, end, client.ScheduleOverlapAllowAll)` |
| PHP | `$handle->backfill('2026-11-01T00:00:00Z', '2026-11-04T00:00:00Z')` |
| Python | `await handle.backfill(start_time="2026-11-01T00:00:00Z", end_time="2026-11-04T00:00:00Z")` |
| TypeScript | `await handle.backfill(start, end)` зі значеннями `Date` |
| CLI | `dw schedule:backfill nightly-report --start-time=... --end-time=...` |

## Ідентифікатори запусків {#run-ids}

Запуск, розпочатий для настання — спрацюванням у реальному часі, backfill або
відкладеним стартом, — отримує детермінований ідентифікатор workflow:

```text
schedule.ns:{namespace hash}:{schedule ID length}:{schedule ID}:backfill:{occurrence}
```

- `{namespace hash}` — це перші 32 шістнадцяткові символи SHA-256 простору
  імен.
- `{schedule ID length}` — це довжина ідентифікатора розкладу в байтах.
- `{occurrence}` — це час настання в секундах Unix. Суфікс має вигляд
  `backfill` для кожного настання, а не лише для backfill.
- Якщо весь ідентифікатор був би довшим за 191 символ або ідентифікатор
  розкладу містить символ поза `[A-Za-z0-9._:-]`, частина
  `{schedule ID length}:{schedule ID}` стає
  `h:{SHA-256 of the schedule ID}`.

Наприклад, розклад `nightly` у просторі імен `default`, що спрацьовує
2026-11-18 о 09:00 UTC, починає
`schedule.ns:37a8eec1ce19687d132fe29051dca629:7:nightly:backfill:1794992400`.
Оскільки ідентифікатор виводиться з настання, те саме настання ніколи не
запускається двічі. Ручний запуск не має настання й отримує згенерований
ідентифікатор.

## Читання настання в коді workflow {#reading-the-occurrence}

Розклад передає однакові вхідні дані кожному запуску. Щоб дізнатися, яке
настання представляє запуск, читайте походження з розкладу в коді workflow.
Воно береться з власної події `ScheduleTriggered` запуску, тож однакове під
час кожного replay і не зміщується через jitter, затримки Server або
відкладені старти. Час настання порожній для ручного запуску, а походження
порожнє для запуску, який не почав жоден розклад.

| SDK | Походження з розкладу |
| --- | --- |
| Go | `origin, ok := workflow.ScheduleOriginOf(ctx)`, з `ScheduleID`, `OccurrenceTime` і `TriggerNumber` |
| PHP | `$context->scheduleOrigin()` повертає `ScheduleOrigin` з `scheduleId`, `occurrenceTime` і `triggerNumber` або `null` |
| Python | `ctx.schedule_origin` має `schedule_id`, `occurrence_time` і `trigger_number` або дорівнює `None` |
| Rust | `ctx.schedule_origin()?` повертає `Option<ScheduleOrigin>` з `schedule_id`, `occurrence_time` і `trigger_number` |
| TypeScript | `ctx.scheduleOrigin()` повертає `ScheduleOrigin` зі `scheduleId`, `occurrenceTime` і `triggerNumber` або `null` |

Наприклад, щоденний звіт може охоплювати 24 години перед своїм часом
настання, тож backfill трьох минулих півночей створює три різні звіти, хоча
всі три запуски починаються зараз. Запуск, який продовжується як новий
(continue-as-new), зберігає своє походження: Server копіює подію
`ScheduleTriggered` до нового запуску.

## Історія {#history-event-types}

Запуск, який починає розклад, записує `ScheduleTriggered` з `schedule_id`,
`overlap_policy`, `trigger_number`, `cron_expression`, `timezone` і
`occurrence_time`.

Потік аудиту розкладу, який читають через маршрут історії, записує кожну
зміну життєвого циклу з порядковим номером, що починається з 1:

| Подія | Коли |
| --- | --- |
| `ScheduleCreated` | Розклад створено. |
| `SchedulePaused`, `ScheduleResumed` | Його призупинено або відновлено. |
| `ScheduleUpdated` | Змінилися його специфікація, дія або політики. |
| `ScheduleTriggered` | Він почав запуск. |
| `ScheduleTriggerSkipped` | Спрацювання не почало жодного запуску. |
| `ScheduleDeleted` | Його видалено, або вичерпано `max_runs`. |

Розклади належать до одного простору імен: той самий ідентифікатор розкладу в
двох просторах імен позначає два розклади, і їхні запуски отримують різні
ідентифікатори.
