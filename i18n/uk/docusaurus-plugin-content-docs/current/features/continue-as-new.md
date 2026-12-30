---
sidebar_position: 14
title: Continue As New
description: Закрийте тривалий запуск workflow і почніть новий запуск того самого workflow з новими аргументами; що Durable Workflow Server переносить далі та як стежити за бюджетом історії в Go, PHP, Python, Rust і TypeScript SDK.
tags:
  - continue-as-new
  - history
  - message-streams
  - workflows
keywords:
  - continue as new
  - тривалий workflow
  - розмір історії workflow
---

import Tabs from '@theme/Tabs';
import TabItem from '@theme/TabItem';

# Continue As New {#continue-as-new}

Кожна activity, timer, signal і update додає події до історії запуску, а
worker виконує replay усієї історії на кожному workflow task. Тому workflow,
який працює в циклі тижнями або обробляє необмежений потік повідомлень, має
час від часу завершувати свій запуск і продовжувати роботу в новому запуску зі
свіжою історією. Continue-as-new робить це одним атомарним кроком:
ідентифікатор workflow залишається тим самим, поточний запуск закривається, а
новий запуск починається з аргументами, які ви передаєте.

## Що записує Server {#what-the-server-records}

Worker повертає команду `continue_as_new` як останню команду workflow task.
Server відхиляє її з `409 continue_as_new_run_not_current`, якщо запуск уже не
є поточним запуском workflow. Інакше в одній транзакції він:

- закриває поточний запуск зі статусом `completed` і причиною закриття
  `continued` та записує `WorkflowContinuedAsNew` з ідентифікатором нового
  запуску;
- починає наступний запуск з наступним номером запуску й записує
  `WorkflowStarted` з `continued_from_run_id`. Команда може назвати інший тип
  workflow або task queue; без них новий запуск зберігає обидва. Без
  аргументів новий запуск повторно використовує аргументи попереднього;
- переносить memo та search attributes, зокрема upsert-и, зроблені під час
  запуску, бізнес-ключ, мітки видимості, дедлайн виконання, а для запуску,
  який почав schedule, — запис про спрацювання schedule. Дедлайн запуску
  відлічується знову від `run_timeout_seconds`;
- переносить до нового запуску signal-и, які надійшли, але ще не були
  застосовані, і update, які були прийняті, але не застосовані, у порядку їх
  отримання. Курсори [потоків повідомлень](./message-streams.md) теж
  переходять, тож новий запуск знає, які повідомлення вже спожито;
- передає відкриті дочірні workflow новому запуску, який наглядає за ними; див.
  [Continue-as-new і відкриті дочірні workflow](./child-workflows.md#continue-as-new-and-open-children);
- скасовує відкриті activity та очікувані timer-и запуску, що закривається, і
  закриває update, які він застосував, але так і не завершив.

Кожен запуск зберігає власну історію. `GET /api/workflows/{workflowId}` стежить
за поточним запуском, а списки запусків показують увесь ланцюжок.

## Продовження як новий запуск {#using-continue-as-new}

Кожен приклад синхронізує стрічку по одній сторінці. Після 100 сторінок він
продовжується як новий запуск з поточним курсором, тож історія жодного запуску
не перевищує кількох сотень подій.

<Tabs groupId="sdk-language">
<TabItem value="go" label="Go" default>

```go
package feeds

import (
	dw "go.durable-workflow.com/sdk"
	"go.durable-workflow.com/sdk/workflow"
)

type Feed struct {
	Cursor string
}

var FetchPage = dw.Activity[Feed, Feed]("feeds.fetch-page")

func syncFeed(ctx workflow.Context, feed Feed) (string, error) {
	for range 100 {
		next, err := workflow.CallActivity(ctx, FetchPage, feed)
		if err != nil {
			return "", err
		}
		if next.Cursor == "" {
			return "done", nil
		}
		feed = next
	}
	return "", workflow.ContinueAsNew(ctx, feed)
}
```

Повертайте помилку з `workflow.ContinueAsNew`. Щоб змінити тип, чергу або
збірку наступного запуску, повертайте `workflow.ContinueAsNewWithOptions` з
`workflow.ContinueAsNewOptions{WorkflowType, TaskQueue, TargetBuild}`. Порожні
поля зберігають тип і чергу поточного запуску.

</TabItem>
<TabItem value="php" label="PHP">

```php
<?php

use DurableWorkflow\Attribute\Workflow;
use DurableWorkflow\Worker\WorkflowContext;

final class SyncFeedWorkflow
{
    #[Workflow('feeds.sync')]
    public function run(WorkflowContext $context, string $cursor = ''): string
    {
        for ($page = 0; $page < 100; $page++) {
            $cursor = $context->activity('feeds.fetch-page', [$cursor]);

            if ($cursor === '') {
                return 'done';
            }
        }

        $context->continueAsNew([$cursor]);
    }
}
```

`continueAsNew()` ніколи не повертає керування. Його іменовані аргументи
`workflowType`, `taskQueue` і `targetBuild` перевизначають тип, чергу та
збірку наступного запуску.

</TabItem>
<TabItem value="python" label="Python">

```python
from durable_workflow import workflow


@workflow.defn(name="feeds.sync")
class SyncFeed:
    def run(self, ctx, cursor=""):
        for _ in range(100):
            cursor = yield ctx.schedule_activity("feeds.fetch-page", [cursor])
            if cursor == "":
                return "done"
        return ctx.continue_as_new(cursor)
```

Поверніть команду або передайте її через yield. Іменовані аргументи
`workflow_type`, `task_queue` і `target_build` перевизначають тип, чергу та
збірку наступного запуску.

</TabItem>
<TabItem value="rust" label="Rust">

```rust
use durable_workflow::{json, Value, Worker};

pub fn register(worker: &mut Worker) {
    worker.register_workflow("feeds.sync", |ctx, input| async move {
        let mut cursor = input.get(0).and_then(Value::as_str).unwrap_or("").to_owned();
        for _ in 0..100 {
            let next = ctx.activity("feeds.fetch-page", json!([cursor])).await?;
            cursor = next.as_str().unwrap_or("").to_owned();
            if cursor.is_empty() {
                return Ok(json!("done"));
            }
        }
        ctx.continue_as_new(json!([cursor]))
    });
}
```

Повертайте результат `ctx.continue_as_new()`. Використовуйте
`continue_as_new_with_options()`, щоб змінити тип або чергу, і
`continue_as_new_with_target()`, щоб вибрати збірку.

</TabItem>
<TabItem value="typescript" label="TypeScript">

```ts title="sync-feed.ts"
import { defineActivity, defineWorkflow } from '@durable-workflow/sdk/workflow';

const fetchPage = defineActivity<[cursor: string], string>('feeds.fetch-page');

export const syncFeed = defineWorkflow('feeds.sync', async (ctx, start: string = '') => {
  let cursor = start;
  for (let page = 0; page < 100; page++) {
    cursor = await ctx.activity(fetchPage, cursor);
    if (cursor === '') {
      return 'done';
    }
  }
  return ctx.continueAsNew([cursor]);
});
```

Другий аргумент приймає `workflowType`, `taskQueue` і `targetBuild`.

</TabItem>
</Tabs>

Передавайте наступному запуску все потрібне як аргументи: продовжений запуск
починається з порожньою історією та без локального стану. Тримайте аргументи
невеликими; великий стан має зберігатися у вашому власному сховищі, а в
аргументах — лише його ключ.

## Продовження на просунутій збірці {#continue-on-a-promoted-build}

Типово продовжений запуск зберігає прив'язку до збірки попереднього запуску.
На межі continue-as-new workflow може попросити перейти на збірку, просунуту
для його простору імен, черги й типу, щоб довготривалий ланцюжок отримав новий
код без replay старої історії на ньому. Worker і Server мають узгодити
можливість `continue_as_new_target_build` у протоколі worker 1.21.

| SDK | Перехід на просунуту збірку |
| --- | --- |
| Go | `return "", workflow.ContinueAsNewWithOptions(ctx, workflow.ContinueAsNewOptions{TargetBuild: workflow.ContinueAsNewTargetBuildPromoted}, feed)` |
| PHP | `$context->continueAsNew([$cursor], targetBuild: ContinueAsNewTargetBuild::Promoted)` |
| Python | `return ctx.continue_as_new(cursor, target_build="promoted")` |
| Rust | `ctx.continue_as_new_with_target(ContinueAsNewOptions::new(), ContinueAsNewTarget::Promoted, json!([cursor]))` |
| TypeScript | `return ctx.continueAsNew([cursor], { targetBuild: 'promoted' });` |

Просунута збірка має приймати аргументи, які ви передаєте. Якщо тип не обслуговує жодна просунута збірка,
Server відхиляє команду, поточний запуск залишається відкритим, а worker повідомляє
`promoted_build_unavailable` через шлях повторних спроб workflow task. Див. [Workflow, які ніколи не
завершуються](../polyglot/worker-build-id-rollout.md#move-a-chain-at-its-next-continuation).

## Бюджет історії {#history-budget}

Запуск зупиняється на 10 000 подій в історії. Коли workflow task починається з
більшою кількістю, Server відхиляє кожен наступний крок, а також завершення й
continue-as-new. Тоді запуск залишається відкритим, доки ви не скасуєте його або не
зупините через `terminate`, і очищення не виконується. Велика історія також сповільнює завантаження та replay кожного
workflow task.

Деталі запуску повідомляють
`history_event_count`, `history_size_bytes`, `history_fan_out` і
`history_budget_pressure`. Тиск стає `approaching` на 4 000 подій, 4 MiB
історії або fan-out 160, а continue-as-new рекомендовано на 5 000 подій,
5 MiB або fan-out 200 — залежно від того, що настане раніше. Waterline
позначає запуски під тиском.

Рекомендація Server лише інформує: запуск продовжується як новий, коли це робить ваш
код workflow. Робіть так, як у прикладах: рахуйте в коді workflow і продовжуйте після фіксованої
кількості, вибраної так, щоб один запуск залишався значно нижче 10 000 подій.

**Workflow, який опрацьовує багато повідомлень, має виконувати continue-as-new
приблизно після 500 з них.** Кожне повідомлення додає кілька подій:

| Що workflow робить для кожного повідомлення | Події |
| --- | --- |
| Чекає на signal | 4–5 |
| Читає з потоку повідомлень | 5–6 |
| Чекає з умовою та обмеженням часу, доки виконається обробник signal | 7 |
| Чекає з умовою та обмеженням часу, доки виконається обробник update | 8 |
| Додатково викликає activity | ще 3 |

Повідомлення, яких workflow ще не прочитав, переходять до нового запуску.

Rust SDK також надає показники Server для поточного workflow task:
`ctx.history_budget()` повертає кількість подій, розмір, тиск і прапорець
`continue_as_new_recommended`. Показники описують усю історію на момент task,
тож під час replay ранній крок бачить пізніший підсумок. Читайте їх лише в
точці, де рішення не може змінитися під час replay, наприклад один раз на
початку запуску.

SDK для Go, PHP, Python і TypeScript натомість записують зчитане значення.
Кожен із них повертає ті самі показники для поточного task, записує їх в
історію як side effect `durable-workflow.history-budget` і під час кожного
replay повертає записане значення. Цикл може перевіряти кількість подій на кожній
ітерації й однаково продовжити в тій самій точці під час replay. Кожен виклик
записує одну подію, а replay, який знаходить інший side effect там, де було
записано зчитане значення, завершується помилкою недетермінованості.

| SDK | Як прочитати бюджет | Коли продовжувати |
| --- | --- | --- |
| Go | `budget, err := workflow.GetHistoryBudget(ctx)` | `budget.EventCount >= 5000` |
| PHP | `$context->historyBudget()` | `eventCount >= 5000` |
| Python | `budget = yield ctx.history_budget()` | `budget.event_count >= 5000` |
| TypeScript | `const budget = await ctx.historyBudget();` | `budget.eventCount >= 5000` |

У Go:

```go
budget, err := workflow.GetHistoryBudget(ctx)
if err != nil {
	return "", err
}
if budget.EventCount >= 5000 {
	return "", workflow.ContinueAsNew(ctx, feed)
}
```

`workflow.HistoryBudget` містить `EventCount`, `SizeBytes` і `FanOut`
історії на момент початку workflow task, її `Pressure`
(`workflow.HistoryBudgetOK`, `workflow.HistoryBudgetApproaching` або
`workflow.HistoryBudgetContinueAsNew`), `PressureDimensions`, що за ним стоять,
і `ContinueAsNewRecommended`. Записаний side effect, який не є зчитаним
значенням бюджету, завершує replay у Go невдачею з
`history_budget_record_mismatch`.

TypeScript `HistoryBudget` містить ті самі показники: `eventCount`,
`sizeBytes`, `fanOut`, `pressure` (`'ok'`, `'approaching'` або
`'continue_as_new_recommended'`), `pressureDimensions` і
`continueAsNewRecommended`. Записаний side effect, який не є зчитаним
значенням бюджету в цій позиції, завершує replay помилкою
недетермінованості.

## Потоки повідомлень і відкриті дочірні workflow {#message-streams-and-children}

Для довготривалих циклів асистента або введення від людини
[потік повідомлень](./message-streams.md) зберігає неспожиті повідомлення під
час continue-as-new: вони переходять до нового запуску разом із курсором, а
спожиті повідомлення залишаються в закритому запуску як історія. Відкриті
дочірні workflow продовжують працювати під новим запуском, а останній запуск
ланцюжка застосовує їхню parent-close policy.
