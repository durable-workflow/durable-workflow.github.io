---
sidebar_position: 2
title: Query
description: Читайте стан workflow на Durable Workflow Server, не змінюючи його, за допомогою обробників query у Go, PHP, Python, Rust і TypeScript, а також правила маршрутизації, тайм-аутів і відмов Server.
tags:
  - queries
  - visibility
keywords:
  - query workflow
  - обробник query
  - читання стану workflow
---

import Tabs from '@theme/Tabs';
import TabItem from '@theme/TabItem';

# Query {#queries}

Query ставить запуску workflow іменоване запитання й повертає відповідь. Він
не змінює запуск і нічого не додає до його історії. Використовуйте query, щоб
показати прогрес запуску, наприклад етап замовлення. Щоб змінити запуск,
використовуйте [signal](./signals.md) або [update](./updates.md), а щоб
знаходити запуски за значенням — [search attributes](./search-attributes.md).

## Що Server робить із query {#what-the-server-does-with-a-query}

Query — це `POST /api/workflows/{workflowId}/query/{queryName}` у
[control plane](../polyglot/server-api-reference.md#workflow-commands). Він
адресований поточному запуску. Форма з адресою запуску,
`/api/workflows/{workflowId}/runs/{runId}/query/{queryName}`, адресує будь-який
збережений запуск, зокрема закритий або той, що продовжився як новий.

Server сам не виконує код workflow. Він:

1. перевіряє назву й аргументи щодо контракту query, записаного в події
   `WorkflowStarted` запуску;
2. ставить короткочасний query task у task queue запуску;
3. чекає на worker, який оголошує підтримку query й може виконувати цей тип
   workflow, щоб той відтворив (replay) історію запуску й викликав обробник;
4. повертає результат обробника як `result` разом із `workflow_id`, `run_id`
   і `query_name`.

Query читає історію, яку Server уже зафіксував. Signal чи update, які Server
прийняв, але worker ще не застосував, не входять у відповідь. У запуск нічого
не записується, тож query ніколи не з'являється в історії й ніколи не будить
workflow.

Server відхиляє query або завершує його невдачею, коли:

| Відмова | Статус і `reason` |
| --- | --- |
| У namespace немає такого workflow або такого запуску. | `404`, `instance_not_found` |
| Запуск оголошує query, але не цей. | `404`, `rejected_unknown_query` |
| Аргументи не відповідають оголошеним параметрам query. | `422`, `invalid_query_arguments`, з `validation_errors` |
| Утримання історії (retention) видалило історію запуску. | `409`, `query_history_unavailable` |
| Жоден активний worker для task queue запуску не підтримує query для цього workflow. | `409`, `query_worker_unavailable` або `query_worker_incompatible` |
| До тайм-ауту query не звільнилося місце для ще одного відкритого query. Namespace має 16 таких місць у кожному процесі Server. | `429`, `query_task_queue_full`; див. [допуск до task queue](../polyglot/task-queue-admission.md) |
| Жоден worker не забрав task або worker не відповів до завершення тайм-ауту query. | `504`, `query_task_not_claimed`, `query_worker_execution_timeout` або `query_worker_timeout` |
| Обробник викинув виняток або повернув помилку. | `409`, причина невдачі від worker, типово `query_rejected`, з її повідомленням |

Тайм-аут query становить `DW_QUERY_TASK_TIMEOUT` секунд, типово 45. Він
рахується від запиту разом з очікуванням worker або місця. Поки сумісного worker немає, Server повторює
спроби до завершення тайм-ауту, а потім відповідає `query_worker_unavailable`.
Див.
[Протокол worker і транспорт query](../polyglot/server-config-reference.md#worker-protocol-and-query-transport).

## Відповідь на query {#answer-a-query}

Кожен приклад відповідає на query `current-stage` у workflow
`orders.approval` і викликає його з клієнта.

<Tabs groupId="sdk-language">
<TabItem value="go" label="Go" default>

```go
package orders

import (
	"context"
	"errors"

	dw "go.durable-workflow.com/sdk"
	"go.durable-workflow.com/sdk/client"
	"go.durable-workflow.com/sdk/worker"
	"go.durable-workflow.com/sdk/workflow"
)

type Order struct{ ID string }

type Approval struct{ By string }

type Stage struct{ Name string }

type stageKey struct{}

var (
	ApproveOrder = dw.Workflow[Order, string]("orders.approval")
	Approve      = dw.Signal[Approval]("approve")
	CurrentStage = dw.Query[dw.Unit, Stage]("current-stage")
)

func Register(registry *worker.Registry) error {
	return errors.Join(
		worker.RegisterWorkflow(registry, ApproveOrder, func(ctx workflow.Context, order Order) (string, error) {
			stage := &Stage{Name: "waiting-for-approval"}
			ctx = workflow.WithValue(ctx, stageKey{}, stage)
			approval, err := workflow.AwaitSignal(ctx, Approve)
			if err != nil {
				return "", err
			}
			stage.Name = "approved"
			return approval.By, nil
		}),
		worker.RegisterSignal(registry, ApproveOrder, Approve, nil),
		worker.RegisterQuery(registry, ApproveOrder, CurrentStage, func(ctx workflow.ReadOnlyContext, _ dw.Unit) (Stage, error) {
			stage, ok := ctx.Value(stageKey{}).(*Stage)
			if !ok {
				return Stage{Name: "starting"}, nil
			}
			return *stage, nil
		}),
	)
}

func ReadStage(ctx context.Context, sdk *client.Client) (Stage, error) {
	handle, err := client.SelectWorkflow[string](ctx, sdk, "order-1042")
	if err != nil {
		return Stage{}, err
	}
	return client.Query(ctx, handle, CurrentStage, dw.Unit{})
}
```

Обробник отримує `workflow.ReadOnlyContext` зі значеннями, які відтворений
workflow поклав у свій контекст. Він не може викликати activity чи чекати. Див.
[Query](https://go.durable-workflow.com/sdk/worker/#RegisterQuery) у
документації Go.

</TabItem>
<TabItem value="php" label="PHP">

```php
<?php

use DurableWorkflow\Attribute\Query;
use DurableWorkflow\Attribute\Signal;
use DurableWorkflow\Attribute\Workflow;
use DurableWorkflow\Client;
use DurableWorkflow\Worker\QueryContext;
use DurableWorkflow\Worker\WorkflowContext;

final class OrderApprovalWorkflow
{
    #[Workflow('orders.approval')]
    public function run(WorkflowContext $context, string $orderId): string
    {
        $context->waitCondition(
            static fn (): bool => $context->signals('approve') !== [],
            key: 'order-approved',
        );

        return $context->signals('approve')[0][0];
    }

    #[Signal('approve')]
    public function approve(string $approvedBy): void
    {
    }

    // Reads the run's committed history and returns the answer.
    #[Query('current-stage')]
    public function currentStage(QueryContext $context): string
    {
        foreach ($context->events('SignalReceived') as $event) {
            if (($event['payload']['signal_name'] ?? null) === 'approve') {
                return 'approved';
            }
        }

        return 'waiting-for-approval';
    }
}

$client = new Client(
    baseUri: getenv('DURABLE_WORKFLOW_SERVER_URL'),
    token: getenv('DURABLE_WORKFLOW_AUTH_TOKEN'),
);

$stage = $client->queryWorkflow('order-1042', 'current-stage');
```

Метод `#[Query]` виконується на новому екземплярі класу, а не на стані
відтвореного workflow. Він отримує `QueryContext` з ідентифікатором запуску та
зафіксованою історією й обчислює відповідь на їхній основі.
`Worker::registerQuery()` додає обробник query без атрибута. Див. [Результати
query з бінарними
значеннями](https://php.durable-workflow.com/build/messages/#return-bytes-from-a-query)
у документації PHP.

</TabItem>
<TabItem value="python" label="Python">

```python
from durable_workflow import Client, workflow


@workflow.defn(name="orders.approval")
class OrderApproval:
    def __init__(self) -> None:
        self.stage = "waiting-for-approval"
        self.approved_by: str | None = None

    @workflow.signal("approve")
    def approve(self, approved_by: str) -> None:
        self.approved_by = approved_by
        self.stage = "approved"

    # Runs against state rebuilt by replaying the run's history.
    @workflow.query("current-stage")
    def current_stage(self) -> str:
        return self.stage

    def run(self, ctx: workflow.WorkflowContext, order_id: str):
        yield ctx.wait_condition(lambda: self.approved_by is not None, key="order-approved")
        return self.approved_by


async def read_stage(client: Client) -> str:
    receipt = await client.query_workflow("order-1042", "current-stage")
    return receipt["result"]
```

Метод `@workflow.query` виконується на екземплярі workflow після того, як
worker відтворить запуск, тож він читає ті самі атрибути, що й код workflow.
Він не повинен їх змінювати. Див.
[Signal-и, query та update](https://python.durable-workflow.com/guides/messages/)
у документації Python SDK.

</TabItem>
<TabItem value="rust" label="Rust">

```rust
use durable_workflow::{json, Client, QueryContext, Worker};

fn register(worker: &mut Worker) -> durable_workflow::Result<()> {
    worker.register_workflow("orders.approval", |ctx, _input| async move {
        let approval = ctx.next_signal("approve").await?;
        Ok(approval[0].clone())
    });
    worker.declare_workflow_signal::<(String,)>("orders.approval", "approve")?;
    // Runs against the run's replayed history and returns the answer.
    worker.register_query("orders.approval", "current-stage", |ctx: QueryContext, _args| async move {
        let stage = if ctx.signals("approve").is_empty() { "waiting-for-approval" } else { "approved" };
        Ok(json!(stage))
    });
    Ok(())
}

async fn read_stage(client: &Client) -> durable_workflow::Result<()> {
    let stage = client.query_workflow("order-1042", "current-stage", json!([])).await?;
    println!("{stage}");
    Ok(())
}
```

Обробник `register_query` отримує `QueryContext` із вхідними даними запуску,
його зафіксованими signal-ами та історією. Натомість `register_replayed_query`
відтворює workflow у значення стану, яке читає обробник. Див. [Списки workflow
та повна історія
запуску](https://rust.durable-workflow.com/durable_workflow/guide/operations/index.html#find-runs-and-read-their-history)
у документації Rust.

</TabItem>
<TabItem value="typescript" label="TypeScript">

```ts title="queries.ts"
import { Client } from '@durable-workflow/sdk/client';
import { defineQuery, defineSignal, defineWorkflow } from '@durable-workflow/sdk/workflow';

export const approve = defineSignal<[approvedBy: string]>('approve');
export const currentStage = defineQuery<[], string>('current-stage');

export const orderApproval = defineWorkflow(
  'orders.approval',
  async (ctx, orderId: string) => {
    let stage = 'waiting-for-approval';
    ctx.setQueryHandler(currentStage, () => stage);
    const [approvedBy] = await ctx.waitForSignal(approve);
    stage = 'approved';
    return approvedBy;
  },
  { signals: [approve], queries: [currentStage] },
);

const client = new Client({
  endpoint: process.env.DURABLE_WORKFLOW_SERVER_URL ?? 'http://localhost:8080',
  token: process.env.DURABLE_WORKFLOW_AUTH_TOKEN,
});
const stage = await client.handle<string>('order-1042').query(currentStage);
```

Обробник читає змінні відтвореного workflow і повертає відповідь синхронно.
Він не повинен змінювати стан. Обробник, що завершився невдачею, викидає в
клієнті `WorkflowQueryFailedError`. Див.
[`ctx.setQueryHandler()`](https://typescript.durable-workflow.com/api/sdk/workflow/WorkflowContext/#setqueryhandler) у довіднику TypeScript API.

</TabItem>
</Tabs>

## Підтримка query за SDK {#query-support-by-sdk}

| Операція | Go | PHP | Python | Rust | TypeScript |
| --- | --- | --- | --- | --- | --- |
| Обробник читає відтворений стан workflow | Так, через значення контексту | Ні; він читає зафіксовану історію | Так | З `register_replayed_query` | Так |
| Обробник читає зафіксовану історію | Ні | `QueryContext` | Ні | `QueryContext` | Ні |
| Query до конкретного запуску | `client.SelectRun` | аргумент `runId` | Ні; лише поточний запуск | `query_workflow_run` | Ні; лише поточний запуск |

## Написання обробника query {#write-a-query-handler}

- Обробник має бути швидким і без побічних ефектів. Він виконується на worker
  під час короткочасного task, можливо, багато разів.
- Обробник не може запускати activity, timer-и чи інші durable операції, і
  нічого з того, що він робить, не записується.
- Повертайте лише те, що потрібно викликачеві. Відповідь передається в
  [конверті payload](../polyglot/avro-value-protocol.md), як і інші значення.
- Оголошуйте query. Коли запуск оголошує хоча б один query, Server відхиляє
  назви, яких він не оголошує. Враховуються оголошення воркера, який завершив
  останній workflow task запуску. Тож query, який додає новий worker, стає
  доступним, щойно цей worker завершить task запуску.

Query читає запуск через worker. Щоб фільтрувати чи перелічувати багато
запусків, натомість записуйте значення як
[search attribute](./search-attributes.md), а для статусу запуску
використовуйте [Статус workflow](../defining-workflows/workflow-status.md).
