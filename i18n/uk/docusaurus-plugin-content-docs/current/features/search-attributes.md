---
sidebar_position: 10
title: Search attributes
description: Реєструйте типізовані search attributes на Durable Workflow Server, задавайте їх під час запуску або з коду workflow і фільтруйте за ними списки workflow у Go, PHP, Python, Rust і TypeScript.
tags:
  - visibility
  - search-attributes
keywords:
  - search attributes
  - visibility workflow
  - фільтрування workflow
---

import Tabs from '@theme/Tabs';
import TabItem from '@theme/TabItem';

# Search attributes {#search-attributes}

Search attributes — це типізовані пари ключ-значення в запуску workflow, які
індексує Server. Задавайте їх під час запуску workflow або з коду workflow в
міру просування запуску, а потім фільтруйте за ними списки workflow,
наприклад усі замовлення зі статусом `charged`. Використовуйте
[memo](./memo.md) для значень, які потрібно лише показувати, а не
фільтрувати, і [query](./queries.md), щоб поставити запущеному workflow
запитання.

Значення search attributes зберігаються й показуються як звичайний текст
будь-кому, хто може переглядати список workflow або описи workflow у
namespace. Не розміщуйте в них секрети, токени чи персональні дані.

## Реєстрація атрибутів {#registering-attributes}

Namespace зберігає список зареєстрованих атрибутів, кожен із типом.
`POST /api/search-attributes` з тілом на кшталт
`{"name": "OrderStatus", "type": "keyword"}` реєструє атрибут і потребує
токена адміністратора. `GET /api/search-attributes` повертає список
зареєстрованих і системних атрибутів, а `DELETE /api/search-attributes/{name}`
видаляє реєстрацію. [Команда CLI](../polyglot/cli-reference.md)
`dw search-attribute:create` робить те саме.

| Тип | Значення |
| --- | --- |
| `keyword` | Рядок до 255 символів, що порівнюється цілком. |
| `string` (або `text`) | Рядок до 2 048 символів. |
| `int` | Ціле число. |
| `float` (або `double`) | Число. |
| `bool` | `true` або `false`. |
| `datetime` | Позначка часу RFC 3339, що зберігається як момент часу в UTC. |
| `keyword_list` | Список рядків, кожен до 255 символів. |

Server відхиляє реєстрацію, коли:

| Відмова | Статус і `reason` |
| --- | --- |
| Назва не починається з літери, містить символи, відмінні від літер, цифр і `_`, або довша за 128 символів. | `422`, з `name` |
| Назва є системним атрибутом, як-от `WorkflowType`, `WorkflowId`, `Status` або `StartTime`, його псевдонімом або починається з `__`. | `409`, `name_reserved` |
| Назву вже зареєстровано. | `409`, `attribute_already_exists`, з наявним типом |
| Namespace уже має `DW_MAX_SEARCH_ATTRIBUTES` власних атрибутів (100). | `422`, `search_attribute_limit_reached` |

Зареєстрований ключ має містити значення свого типу, а запуск чи upsert з
неправильним типом відхиляється. Незареєстрований ключ однаково приймається,
і Server виводить його тип: булеве значення, ціле число, число, список рядків
або рядок, який є `keyword`, якщо він не довший за 255 символів і не містить
пробільних символів. Реєстрація одного атрибута не впливає на workflow, які
записують інші ключі.

У фільтрі списку можна використовувати лише зареєстровані атрибути.
Видалення реєстрації припиняє перевірку типу ключа й робить фільтри за ним
недійсними; збережені значення залишаються. Щоб змінити тип атрибута,
зареєструйте нову назву, записуйте її зі своїх workflow і фільтруйте за нею,
щойно запуски наздоженуть. Значення, збережене під старим типом, не
конвертується.

## Задавання атрибутів і фільтрування за ними {#set-attributes-and-filter-by-them}

Під час запуску клієнт передає search attributes разом із запитом на запуск.
З коду workflow команда upsert задає або видаляє ключі; worker надсилає її
разом з іншими командами task. Server об'єднує кожен upsert з атрибутами
запуску й записує подію `SearchAttributesUpserted`. Присвоєння ключу `null`
або порожнього рядка видаляє його. Replay читає записану подію й нічого не
надсилає повторно.

Кожен приклад реєструє `OrderStatus` як `keyword`, задає йому значення
`received` під час запуску, де SDK це дозволяє, оновлює його з коду workflow
до й після списання коштів і повертає список запусків, у яких він дорівнює
`charged`.

<Tabs groupId="sdk-language">
<TabItem value="go" label="Go" default>

```go
package orders

import (
	"context"
	"fmt"

	dw "go.durable-workflow.com/sdk"
	"go.durable-workflow.com/sdk/client"
	"go.durable-workflow.com/sdk/workflow"
)

type Order struct {
	ID string
}

var (
	ProcessOrder = dw.Workflow[Order, string]("orders.process")
	Charge       = dw.Activity[Order, string]("orders.charge")
)

func processOrder(ctx workflow.Context, order Order) (string, error) {
	if err := workflow.UpsertSearchAttributes(ctx, workflow.SearchAttributeKeyword("OrderStatus", "charging")); err != nil {
		return "", err
	}
	receipt, err := workflow.CallActivity(ctx, Charge, order)
	if err != nil {
		return "", err
	}
	if err := workflow.UpsertSearchAttributes(ctx, workflow.SearchAttributeKeyword("OrderStatus", "charged")); err != nil {
		return "", err
	}
	return receipt, nil
}

func StartOrder(ctx context.Context, sdk *client.Client) error {
	_, err := client.Start(ctx, sdk, ProcessOrder, client.StartOptions{
		WorkflowID:       "order-1042",
		TaskQueue:        "orders",
		SearchAttributes: map[string]any{"OrderStatus": "received"},
	}, Order{ID: "1042"})
	return err
}

func ChargedOrders(ctx context.Context, sdk *client.Client) error {
	page, err := sdk.ListWorkflows(ctx, client.ListOptions{Query: `OrderStatus = "charged"`})
	if err != nil {
		return err
	}
	for _, run := range page.Workflows {
		fmt.Println(run.WorkflowID, run.RunID)
	}
	return nil
}
```

Клієнт Go задає search attributes під час запуску за допомогою
`client.StartOptions.SearchAttributes` і фільтрує за ними списки workflow за
допомогою `ListOptions.Query`. У коді workflow `workflow.UpsertSearchAttributes`
приймає типізовані конструктори, як-от `workflow.SearchAttributeKeyword` і
`workflow.SearchAttributeDatetime`, а `workflow.RemoveSearchAttribute` видаляє
ключ. `description.SearchAttributes()` повертає поточні атрибути запуску. Go SDK
не реєструє search attributes; щоб зареєструвати `OrderStatus`, використовуйте
клієнт іншого SDK, CLI або HTTP API. Див. [Memo і search
attributes](https://go.durable-workflow.com/sdk/workflow/#UpsertMemo) у
документації Go.

</TabItem>
<TabItem value="php" label="PHP">

```php
<?php

use DurableWorkflow\Attribute\Workflow;
use DurableWorkflow\Client;
use DurableWorkflow\Worker\WorkflowContext;

final class OrderWorkflow
{
    #[Workflow('orders.process')]
    public function run(WorkflowContext $context, string $orderId): string
    {
        $context->upsertSearchAttributes(['OrderStatus' => 'charging'], ['OrderStatus' => 'keyword']);
        $receipt = $context->activity('orders.charge', [$orderId]);
        $context->upsertSearchAttributes(['OrderStatus' => 'charged'], ['OrderStatus' => 'keyword']);

        return $receipt;
    }
}

$client = new Client(
    baseUri: getenv('DURABLE_WORKFLOW_SERVER_URL'),
    token: getenv('DURABLE_WORKFLOW_AUTH_TOKEN'),
);

$client->createSearchAttribute('OrderStatus', 'keyword');
$client->startWorkflow(
    workflowType: 'orders.process',
    workflowId: 'order-1042',
    taskQueue: 'orders',
    input: ['1042'],
    searchAttributes: ['OrderStatus' => 'received'],
);
$page = $client->listWorkflows(query: "OrderStatus = 'charged'");
```

Другий аргумент `upsertSearchAttributes()` оголошує тип кожного значення.
`describeWorkflow()` повертає `searchAttributes` запуску, а
`listSearchAttributes()` і `deleteSearchAttribute()` керують реєстраціями. Див.
[Що може клієнт](https://php.durable-workflow.com/getting-started/client-setup/#what-the-client-can-do)
у документації PHP.

</TabItem>
<TabItem value="python" label="Python">

```python
from durable_workflow import Client, workflow


@workflow.defn(name="orders.process")
class OrderProcess:
    def run(self, ctx: workflow.WorkflowContext, order_id: str):
        yield ctx.upsert_search_attributes({"OrderStatus": "charging"})
        receipt = yield ctx.schedule_activity("orders.charge", [order_id])
        yield ctx.upsert_search_attributes({"OrderStatus": "charged"})
        return receipt


async def main(client: Client) -> None:
    await client.create_search_attribute("OrderStatus", "keyword")
    await client.start_workflow(
        workflow_type="orders.process",
        task_queue="orders",
        workflow_id="order-1042",
        input=["1042"],
        search_attributes={"OrderStatus": "received"},
    )
    page = await client.list_workflows(query="OrderStatus = 'charged'")
    for run in page.executions:
        print(run.workflow_id)
```

`ctx.upsert_search_attributes()` — це команда, яку код workflow передає через
`yield`. `describe_workflow()` повертає `search_attributes` запуску. Див.
[Search attributes](https://python.durable-workflow.com/guides/client/#list-workflows) у документації Python SDK.

</TabItem>
<TabItem value="rust" label="Rust">

```rust
use durable_workflow::{Client, SearchAttributeUpdate, Worker, WorkflowListOptions};

fn register(worker: &mut Worker) {
    worker.register_workflow("orders.process", |ctx, input| async move {
        ctx.upsert_search_attributes(SearchAttributeUpdate::new().keyword("OrderStatus", "charging")?)?;
        let receipt = ctx.activity("orders.charge", input).await?;
        ctx.upsert_search_attributes(SearchAttributeUpdate::new().keyword("OrderStatus", "charged")?)?;
        Ok(receipt)
    });
}

async fn charged_orders(client: &Client) -> durable_workflow::Result<()> {
    let page = client
        .list_workflows(WorkflowListOptions::new().query("OrderStatus = 'charged'"))
        .await?;
    for run in page.workflows {
        println!("{} {}", run.workflow_id, run.run_id);
    }
    Ok(())
}
```

`SearchAttributeUpdate` задає типізовані значення через `keyword`, `string`,
`int`, `float`, `bool`, `datetime` і `keyword_list` та видаляє ключі через
`delete`. `WorkflowStartOptions::search_attributes(update)` задає їх під час
запуску, де `delete` відхиляється ще до надсилання будь-чого. Rust SDK не
реєструє їх. Див. [Списки workflow та повна історія
запуску](https://rust.durable-workflow.com/durable_workflow/guide/operations/index.html#find-runs-and-read-their-history)
у документації Rust.

</TabItem>
<TabItem value="typescript" label="TypeScript">

```ts title="search-attributes.ts"
import { Client } from '@durable-workflow/sdk/client';
import { defineActivity, defineWorkflow } from '@durable-workflow/sdk/workflow';

export const charge = defineActivity<[orderId: string], string>('orders.charge');

export const processOrder = defineWorkflow('orders.process', async (ctx, orderId: string) => {
  ctx.upsertSearchAttributes({ OrderStatus: 'charging' }, { OrderStatus: 'keyword' });
  const receipt = await ctx.activity(charge, orderId);
  ctx.upsertSearchAttributes({ OrderStatus: 'charged' }, { OrderStatus: 'keyword' });
  return receipt;
});

const client = new Client({
  endpoint: process.env.DURABLE_WORKFLOW_SERVER_URL ?? 'http://localhost:8080',
  token: process.env.DURABLE_WORKFLOW_AUTH_TOKEN,
});
await client.start(processOrder, {
  workflowId: 'order-1042',
  taskQueue: 'orders',
  args: ['1042'],
  searchAttributes: { OrderStatus: 'received' },
});

const charged = await client.listWorkflows({ query: 'OrderStatus = "charged"' });
console.log(charged.workflows.map((run) => run.workflowId));
```

TypeScript SDK задає search attributes під час запуску й з коду workflow, а
також фільтрує за ними списки workflow через `client.listWorkflows()` або
`client.workflows()`. Він не реєструє атрибути. Для цього використовуйте
клієнт іншого SDK, CLI або HTTP API. Див.
[`ctx.upsertSearchAttributes()`](https://typescript.durable-workflow.com/api/sdk/workflow/WorkflowContext/#upsertsearchattributes)
і [`client.listWorkflows()`](https://typescript.durable-workflow.com/api/sdk/client/Client/#listworkflows) у довіднику TypeScript API.

</TabItem>
</Tabs>

## Підтримка search attributes за SDK {#search-attribute-support-by-sdk}

| Операція | Go | PHP | Python | Rust | TypeScript |
| --- | --- | --- | --- | --- | --- |
| Реєстрація, перелік і видалення визначень | Ні | Так | Так | Ні | Ні |
| Задавання під час запуску | Так | Так | Так | Так | Так |
| Upsert з коду workflow | Так | Так | Так | Так | Так |
| Фільтрування списків workflow | Так | Так | Так | Так | Так |

## Обмеження та відмови {#limits-and-refusals}

Server перевіряє атрибути до того, як щось записати:

- Запуск утримує щонайбільше 100 атрибутів загальним обсягом до 65 536
  байтів. Рядки обмежено 2 048 символами, а keyword і елементи списків —
  255. Див.
  [Розмір search attributes](../constraints/structural-limits.md#search-attribute-size).
- Ключі в upsert мають довжину від 1 до 64 символів із літер, цифр, `_`, `.`,
  `:` або `-` і не є числом. Ключі, які використовують фільтри, також мають
  бути дійсними назвами для реєстрації, тож використовуйте літери, цифри й
  `_`, починаючи з літери.
- Недійсний запуск відхиляється з `422` і полями, що не пройшли перевірку.
- Через недійсний upsert Server відхиляє завершення workflow task, яке його
  містить, з `422` і полем команди, що не пройшло перевірку. Жодна з команд
  цього task не записується, і запуск залишається там, де був, доки worker не
  надішле дійсне завершення.
- Кожен upsert додає подію `SearchAttributesUpserted`, тож upsert у циклі
  збільшує історію.

## Visibility і фільтрування {#visibility-and-filtering}

Опис workflow повертає його `search_attributes`, а кожен upsert з'являється в
історії запуску та в експорті історії. Щоб фільтрувати, передайте запит у
`GET /api/workflows?query=...`, наприклад
`OrderStatus = "charged" AND StartTime >= "2026-11-14T00:00:00Z"`.
[Мова запитів visibility](../polyglot/visibility-query-language.md) перелічує
оператори, які підтримує кожен тип, правила взяття в лапки та пагінацію.

### Фільтри списків для батьківських і дочірніх workflow {#parent-child-list-filters}

Дочірній workflow стартує з search attributes і memo свого батьківського
workflow, а потім може виконувати upsert власних; див.
[Search attributes і memo](./child-workflows.md#child-metadata-inheritance).
Фільтр за успадкованим атрибутом відповідає батьківському workflow і кожному
дочірньому, який досі містить це значення. Вбудованого предиката «лише
кореневі» чи «лише дочірні» немає: `ParentWorkflowId`, `RootWorkflowId` і
`IsChildWorkflow` не є полями запиту, а реєстрація атрибута з такою назвою не
заповнює його. Щоб відрізнити батьківські workflow від дочірніх, нехай
дочірній workflow виконує upsert власного значення, як-от `IsChild = true`,
або читайте батьківський workflow запуску з його опису.

## Значення datetime {#repair-datetime-search-attributes}

Server зберігає значення `datetime` як момент часу в UTC з точністю до
мікросекунд: `2026-10-08T12:34:56.123456+02:00` зберігається як
`2026-10-08T10:34:56.123456Z`. Надсилайте позначки часу з явним зсувом або
`Z`; позначка часу без них читається як UTC. Фільтри порівнюють моменти часу,
тож значення, записані з різними зсувами, порівнюються правильно.

## Continue-as-new {#continue-as-new}

Коли запуск продовжується як новий, новий запуск стартує із search attributes
і memo старого запуску й може виконувати upsert, починаючи з них. Повторна
спроба дочірнього workflow також їх зберігає. Див.
[Continue-As-New](./continue-as-new.md).

## Search attributes і memo {#search-attributes-vs-memo}

| | Search attributes | Memo |
| --- | --- | --- |
| Задавання | Під час запуску та з коду workflow | Під час запуску та з коду workflow |
| Значення | Типізовані скаляри та списки keyword | Будь-яке значення payload |
| Індексуються для фільтрів списків | Так, якщо зареєстровані | Ні |
| Історія | `SearchAttributesUpserted` на кожен upsert | `MemoUpserted` на кожен upsert |

Для структурованих значень, які потрібно лише показувати, використовуйте
[memo](./memo.md). Наявні вбудовані застосунки Laravel переходять на ці виклики
за допомогою [Перехід із пакета Laravel](/docs/laravel-adoption/).
