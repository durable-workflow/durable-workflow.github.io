---
sidebar_position: 25
title: Sticky execution
description: Дозвольте worker зберігати історію запуску в обмеженому кеші між workflow task з рекомендаційною прив'язкою, режимами replay і суфіксами історії, які записує Durable Workflow Server, у Go, PHP, Python, Rust і TypeScript SDK.
tags:
  - sticky-execution
  - replay
  - operations
keywords:
  - sticky execution
  - кеш sticky replay
  - запасний холодний replay
  - маршрутизація worker_id
  - діагностика sticky-кешу
---

import Tabs from '@theme/Tabs';
import TabItem from '@theme/TabItem';

# Sticky execution {#sticky-execution}

Sticky execution дозволяє worker зберігати історію запуску в обмеженому
локальному кеші процесу після того, як він завершив workflow task. Коли той
самий worker забирає наступний task цього запуску, Server надсилає лише
події, записані відтоді, і worker виконує replay зі свого кешу, а не
завантажує всю історію знову.

Sticky execution заощаджує передавання й декодування даних. На коректність
вона ніяк не впливає: прогрес фіксується лише через durable історію, а replay
з повної історії, який називають холодним replay, завжди коректний. Код
workflow мусить давати ті самі результати з порожнім кешем.

## Що записує Server {#what-the-server-records}

Worker, що завершує workflow task, може заявити права на запуск об'єктом
`sticky_cache` у своєму завершенні. Заява вказує worker, workflow, запуск і
збірку worker, бажаний для worker TTL, останню подію історії, яку містить
кеш, і метрики кешу worker. Server:

- вимагає протокол worker `1.18` або новіший, інакше відхиляє завершення з
  `409 portable_worker_affinity_protocol_floor_unavailable`;
- вимагає, щоб worker зареєстрував можливість `sticky_execution` і позначив
  її як підтримувану у своєму маніфесті можливостей, інакше відхиляє з
  `409 worker_capability_not_supported`;
- вимагає, щоб заява точно вказувала worker, який утримує task, workflow і
  запуск цього task та зареєстрований ID збірки worker (або версію його SDK,
  якщо він не зареєстрував ID збірки), інакше відхиляє з
  `409 sticky_cache_identity_mismatch`;
- відхиляє заяву, яка повідомляє межу кешу, від worker, що не зареєстрував
  `sticky_history_suffix`, з `422 sticky_history_suffix_not_supported`;
- записує worker як `sticky_worker_id` запуску до `sticky_until`, тобто часу
  завершення плюс заявлений TTL. Запуск, який це завершення закриває або
  продовжує як новий (continue-as-new), не зберігає прив'язки;
- зберігає повідомлені worker метрики кешу разом з його реєстрацією.

### Ідентичність маршрутизації {#routing-identity}

Sticky-прив'язка має рекомендаційний характер. Вона не утримує готовий task
для свого власника, не дає власнику пріоритету й не затримує інших worker-ів.
Готові workflow task зіставляються як зазвичай — за пріоритетом, доступністю
та справедливістю, і звичайні перевірки сумісності, типу workflow, черги,
потужності та оренди й далі діють. Будь-який придатний worker може забрати
наступний task, зокрема поки прив'язка власника активна і коли власник не має
вільних слотів workflow. Збільшення TTL не створює довшого резервування.

Коли worker забирає workflow task, Server записує в `sticky_replay_mode`
task, на який replay worker має очікувати:

| Режим replay | Коли |
| --- | --- |
| `sticky_hit_expected` | Sticky-власник запуску забрав task до `sticky_until`. |
| `forced_cold_replay` | Запуск має власника, але task забрав інший worker або прив'язка закінчилася. |
| `cold_replay` | Запуск не має sticky-власника. |

`forced_cold_replay` не є невдачею. Він означає, що оптимізація не
застосувалася до цього task, що нормально під час розгортань, масштабування
та перезапусків worker-ів.

### Суфікси історії {#history-suffixes}

Worker, що реєструє і `sticky_execution`, і `sticky_history_suffix`, з кожним
завершенням повідомляє останню подію історії, яку містить його кеш. Коли цей
worker забирає наступний task запуску як `sticky_hit_expected`, Server
надсилає лише події після цієї межі, з `history_after_sequence` і
`history_last_sequence` у task. За будь-якого іншого забирання він надсилає
повну історію від початку. Worker, чий кеш не закінчується точно там, де
починається суфікс, відкидає запис і читає повну історію.

## Увімкнення кешу {#turn-on-the-cache}

<Tabs groupId="sdk-language">
<TabItem value="go" label="Go" default>

```go
package orders

import "go.durable-workflow.com/sdk/worker"

func newWorker(registry *worker.Registry) *worker.Worker {
	return worker.New(registry, worker.Config{
		TaskQueue:       "orders",
		StickyExecution: true,
		StickyCacheSize: 200,
	})
}
```

Go SDK 1.13.0 і новіші, на Server, який оголошує `sticky_execution` і
`sticky_history_suffix`; на іншому Server worker записує це в журнал і
працює без кешу. `StickyCacheSize` обмежує кеш кількістю запусків (типово
100, першими витісняються ті, що використовувалися найдавніше), кеш
зберігає щонайбільше 16 MiB історії, а запис закінчується через 300 секунд.
Див. [Sticky execution](../polyglot/go.md#sticky-execution) у посібнику з
Go SDK.

</TabItem>
<TabItem value="php" label="PHP">

```php
<?php

use DurableWorkflow\Client;
use DurableWorkflow\Worker;

function ordersWorker(Client $client): Worker
{
    return new Worker(
        $client,
        'orders',
        stickyCacheCapacity: 200,
        stickyCacheTtlSeconds: 300,
    );
}
```

Кожен PHP worker зберігає sticky-кеш і реєструє `sticky_execution` та
`sticky_history_suffix`. Типово кеш зберігає 100 запусків протягом 300 секунд;
обидва значення мають бути додатними. `Worker::stickyCacheMetrics()` повертає
його лічильники `hit`, `miss`, `eviction` і `forced_cold_replay`.

</TabItem>
<TabItem value="python" label="Python">

```python
from durable_workflow import Worker


def orders_worker(client, workflows, activities):
    return Worker(
        client,
        task_queue="orders",
        workflows=workflows,
        activities=activities,
        sticky_cache_capacity=200,
        sticky_cache_max_bytes=16 * 1024 * 1024,
        sticky_cache_ttl_seconds=300,
    )
```

Типово кеш вимкнено; `sticky_cache_capacity`, більше за нуль, вмикає його.
Він зберігає закодовану історію, обмежену кількістю запусків, загальним
обсягом у байтах і TTL, тож передбачте додаткову пам'ять для декодування й
replay. Див.
[посібник зі sticky execution для Python](https://python.durable-workflow.com/guides/sticky-execution/).

</TabItem>
<TabItem value="rust" label="Rust">

```rust
use durable_workflow::{Result, StickyCacheOptions, Worker};
use std::time::Duration;

pub fn configure(worker: Worker) -> Result<Worker> {
    worker.sticky_cache(
        StickyCacheOptions::new(200)
            .max_history_bytes(16 * 1024 * 1024)
            .ttl(Duration::from_secs(300)),
    )
}
```

Rust SDK 3.4.0 і новіші. Типово кеш вимкнено. Він зберігає закодовану
історію, а не живі екземпляри workflow, і кожен replay декодує свіжий
знімок. `Worker::sticky_cache_metrics()` повертає його лічильники. Див.
[Обмежений sticky execution](../polyglot/rust.md#bounded-sticky-execution) у
посібнику з Rust SDK.

</TabItem>
<TabItem value="typescript" label="TypeScript">

```ts title="sticky-worker.ts"
import { type ActivityImplementation, Worker } from '@durable-workflow/sdk/worker';
import type { WorkflowDefinition } from '@durable-workflow/sdk/workflow';

export function ordersWorker(
  workflows: WorkflowDefinition<readonly never[], unknown>[],
  activities: ActivityImplementation<readonly never[], unknown>[],
): Worker {
  return new Worker({
    endpoint: 'http://localhost:8080',
    token: process.env.DW_WORKER_TOKEN,
    taskQueue: 'orders',
    workflows,
    activities,
    stickyCacheSize: 200,
    stickyCacheTtlSeconds: 300,
  });
}
```

TypeScript SDK 0.4.0 і новіші. Sticky execution типово увімкнено, зі 100
запусками й TTL 300 секунд; `stickyCacheSize: 0` вимикає його. Worker
зберігає в пам'яті сам workflow, що виконується, тож прогрітий task продовжує
його лише з новими подіями. Історії, які він зберігає для цих запусків,
обмежено приблизно 16 MiB на worker. Див.
[Запуск worker](../polyglot/typescript.md#worker) у посібнику з TypeScript SDK.

</TabItem>
</Tabs>

Ключем запису кешу є ID workflow, ID запуску та ID збірки. Коли запис
відсутній, витіснений, закінчився або не відповідає task, worker виконує
replay повної історії.

## Розгортання, drain і rollout {#deployments-drain-and-rollout}

Worker-и на заміну не успадковують кешів, тож rollout збільшує кількість
`forced_cold_replay`, доки нові worker-и не прогріють власні кеші. Давайте
кожному процесу worker унікальний ID worker, щоб діагностика могла відрізнити
старого власника кешу від нового процесу. Worker у стані drain перестає
забирати нові task, а інші worker-и виконують холодний replay його запусків,
не чекаючи, поки закінчиться його прив'язка.

Сумісність збірок і маршрутизація за визначенням workflow і далі вирішують,
чи може worker виконувати workflow task. Sticky execution ніколи не
спрямовує запуск до коду, який не може виконати його replay; див.
[Маршрутизацію за сумісністю worker](../polyglot/worker-compatibility-routing.md).

## Метрики та діагностика {#metrics-and-diagnostics}

Метрики оператора показують sticky execution простору імен у
`sticky_execution`:

| Метрика | Значення |
| --- | --- |
| `active_sticky_runs` | Відкриті запуски, чия прив'язка не закінчилася. |
| `ready_sticky_tasks` | Готові workflow task цих запусків. Вони не утримуються для своїх власників. |
| `leased_sticky_tasks` | Орендовані workflow task, забрані із записаною прив'язкою. |
| `hit_expected_last_minute` | Забирання з позначкою `sticky_hit_expected` за останню хвилину. |
| `forced_cold_replay_last_minute`, `miss_last_minute` | Забирання з позначкою `forced_cold_replay` за останню хвилину. |
| `cold_replay_last_minute` | Забирання з позначкою `cold_replay` за останню хвилину. |
| `hit_rate_last_minute`, `miss_rate_last_minute` | Очікувані влучання та примусові холодні replay як частка від їхньої суми. |
| `capacity_pressure_tasks` | Те саме число, що й `ready_sticky_tasks`. |

Низька частка влучань може бути наслідком того, що task забирають інші
worker-и, закінчення TTL, заміни worker-ів або витіснення з кешу. Порівняйте
ID worker-ів, які забирають task, і метрики кешу, які повідомляють worker-и,
перш ніж змінювати TTL чи розмір кешу. Висока частка примусових холодних
replay означає, що кеш не заощаджує роботу, а не що щось не так.

## Код, безпечний для replay {#replay-safe-code}

Код workflow мусить поводитися однаково з прогрітим кешем і під час
холодного replay. Ухвалюйте рішення лише на основі durable історії: вхідних
даних, результатів activity, timer-ів, signal-ів, update, побічних ефектів і
маркерів версій. Не покладайтеся на мінливі глобальні змінні, локальні файли,
відкриті сокети, ідентичність об'єктів, випадкові значення або системний
годинник. Прогрітий кеш може випадково зберегти такий стан для одного task, а
потім втратити його на наступному. Див.
[Обмеження workflow](../constraints/workflow-constraints.md) і
[Побічні ефекти](./side-effects.md).

## Підтримка в SDK {#support-by-sdk}

| SDK | Sticky execution |
| --- | --- |
| Go | 1.13.0 і новіші, з `worker.Config.StickyExecution`. |
| PHP | Кожен worker, з налаштовуваними розміром і TTL. |
| Python | Із `sticky_cache_capacity`, більшим за нуль. |
| Rust | 3.4.0 і новіші, з `Worker::sticky_cache(...)`. |
| TypeScript | 0.4.0 і новіші, якщо `stickyCacheSize` не дорівнює 0. |

Див. [Переносну прив'язку worker](../polyglot/portable-worker-affinity.md),
щоб дізнатися, як worker-и оголошують цю можливість.
