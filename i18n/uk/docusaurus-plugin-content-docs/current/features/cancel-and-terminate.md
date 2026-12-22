---
sidebar_position: 16
title: Скасування та примусове завершення
description: Закрийте запуск workflow як скасований або примусово завершений чи спершу запросіть кооперативне очищення, з правилами Durable Workflow Server, клієнтами та кодом workflow Go, PHP, Python, Rust і TypeScript SDK.
tags:
  - cancellation
  - termination
  - workflows
keywords:
  - скасувати workflow
  - примусово завершити workflow
  - кооперативне скасування
---

import Tabs from '@theme/Tabs';
import TabItem from '@theme/TabItem';

# Скасування та примусове завершення {#cancel-and-terminate}

Server пропонує три способи зупинити запущений workflow:

- **Cancel** одразу закриває запуск зі статусом `cancelled`.
- **Terminate** одразу закриває запуск зі статусом `terminated`.
- **Запит на скасування** залишає запуск відкритим і дає коду workflow змогу
  виконати очищення, перш ніж запуск закриється як `cancelled`, у межах
  дедлайну очищення.

Cancel і terminate ніколи не відновлюють виконання коду workflow: жоден блок
catch, блок `finally` чи компенсація не виконується. Використовуйте запит на
скасування, коли workflow має спершу відкотити виконану роботу.

## Що записує Server {#what-the-server-records}

Cancel і terminate — це durable команди на
`POST /api/workflows/{workflowId}/cancel` і `.../terminate`, які діють на
поточний запуск workflow. Необов'язкова причина `reason` завдовжки не більше
1 000 символів зберігається разом із командою та подіями історії. Коли Server
приймає команду, він закриває запуск в одній транзакції:

1. Записує команду й подію `CancelRequested` або `TerminateRequested` з
   причиною.
2. Скасовує відкриті workflow task-и запуску, його відкриті activity (з
   `ActivityCancelled`) і його очікувані timer-и (з `TimerCancelled`).
3. Записує невдачу з категорією `cancelled` або `terminated`, задає статус і
   причину закриття запуску як `cancelled` або `terminated` і додає кінцеву
   подію `WorkflowCancelled` або `WorkflowTerminated` з ідентифікатором
   невдачі та причиною.
4. Закриває очікувані update, застосовує parent-close policy кожного
   відкритого дочірнього workflow і повідомляє батьківському запуску результат
   через `ChildRunCancelled` або `ChildRunTerminated`.

Скасування виконання activity не відкочує того, що activity вже зробила в
іншій системі. Worker activity дізнається про нього під час свого наступного
heartbeat.

### Коли Server відмовляє {#when-the-server-refuses}

| Випадок | Відповідь |
| --- | --- |
| У просторі імен немає workflow з таким ідентифікатором | `404` з причиною `instance_not_found` |
| Поточний запуск уже закрито | `409` з `outcome: rejected_not_active` і `rejection_reason: run_not_active`; відмова все одно записується як команда |
| Команда для конкретного запуску називає запуск, який уже не є поточним | `409` з причиною `historical_run_command_rejected` |
| Причина довша за 1 000 символів | `422` з причиною `invalid_cancellation_reason` |

### Адресування одного запуску {#run-targeted-commands}

`POST /api/workflows/{workflowId}/runs/{runId}/cancel` і `.../terminate`
діють лише тоді, коли `runId` досі є поточним запуском. Використовуйте їх,
коли запуск міг продовжитися як новий (continue-as-new) після того, як ви
прочитали його ідентифікатор, щоб команда ніколи випадково не потрапила до
новішого запуску.

## Скасування або примусове завершення запуску {#cancel-or-terminate}

Кожен приклад закриває поточний запуск `order-42` із причиною.

<Tabs groupId="sdk-language">
<TabItem value="go" label="Go" default>

```go
package orders

import (
	"context"

	"go.durable-workflow.com/sdk/client"
)

func stopOrder(ctx context.Context, c *client.Client) error {
	handle, err := client.SelectWorkflow[any](ctx, c, "order-42")
	if err != nil {
		return err
	}
	_, err = handle.Cancel(ctx, client.CancelOptions{Reason: "Customer withdrew the order"})
	// or: _, err = handle.Terminate(ctx, client.TerminationOptions{Reason: "Duplicate order"})
	return err
}
```

Handle у Go вибирає один запуск, тож `Cancel` і `Terminate` адресують
конкретний запуск: `client.SelectWorkflow` визначає поточний запуск, а
`client.SelectRun` прив'язує відомий ідентифікатор запуску. Кожен із них
повертає квитанцію з `CommandID` команди.

</TabItem>
<TabItem value="php" label="PHP">

```php
<?php

use DurableWorkflow\Client;

function stopOrder(Client $client): void
{
    $handle = $client->workflowHandle('order-42');

    $handle->cancel('Customer withdrew the order');
    // or: $handle->terminate('Duplicate order');
}
```

Передайте ідентифікатор запуску другим аргументом `workflowHandle()` і
викличте `cancelSelectedRun()` або `terminateSelectedRun()`, щоб адресувати
цей запуск.

</TabItem>
<TabItem value="python" label="Python">

```python
from durable_workflow import Client


async def stop_order(client: Client) -> None:
    handle = client.get_workflow_handle("order-42")
    await handle.cancel(reason="Customer withdrew the order")
    # or: await handle.terminate(reason="Duplicate order")
```

</TabItem>
<TabItem value="rust" label="Rust">

```rust
use durable_workflow::{Client, Result, WorkflowCommandOptions};

pub async fn stop_order(client: &Client) -> Result<()> {
    client
        .cancel_workflow(
            "order-42",
            WorkflowCommandOptions::new().reason("Customer withdrew the order"),
        )
        .await?;
    // or: client.terminate_workflow("order-42", WorkflowCommandOptions::new().reason("Duplicate order"))
    Ok(())
}
```

`cancel_workflow_run` і `terminate_workflow_run` адресують один запуск.

</TabItem>
<TabItem value="typescript" label="TypeScript">

```ts title="stop-order.ts"
import { Client } from '@durable-workflow/sdk/client';

export async function stopOrder(client: Client): Promise<void> {
  const handle = client.handle('order-42');
  await handle.cancel('Customer withdrew the order');
  // or: await handle.terminate('Duplicate order');
}
```

Передайте ідентифікатор запуску другим аргументом `client.handle()`, щоб
адресувати цей запуск.

</TabItem>
</Tabs>

CLI має ті самі команди: `dw workflow:cancel` і `dw workflow:terminate`.

## Запит на скасування з очищенням {#request-cancellation}

`POST /api/workflows/{workflowId}/runs/{runId}/request-cancellation` просить
запуск виконати очищення й зупинитися. Тіло запиту приймає `reason` і
`cleanup_timeout_seconds` від 1 до 3 600, типово 600. Перший запит повертає
`202`; повторний повертає `200` з початковим ідентифікатором запиту й
дедлайном і не подовжує його.

Запуск залишається відкритим. Server доставляє запит коду workflow під час
його наступного durable очікування і до закриття запуску приймає лише команди
очищення: activity, timer-и, локальні activity, side effects, а також
завершення workflow успіхом або невдачею. Що б код workflow потім не зробив —
повернув значення, повторно викинув помилку чи завершився невдачею, — запуск
закривається як `cancelled`. Якщо дедлайн очищення мине раніше, Server сам
закриває запуск як `cancelled`. Пізніший cancel або terminate усе одно
закриває його негайно.

Worker-и, які виконують workflow, мають підтримувати кооперативне скасування:
Go, PHP, Python, Rust і TypeScript SDK його підтримують, причому worker-и PHP,
Python і Rust вмикають його явно. Див. [Кооперативне скасування](../polyglot/cancellation.md)
щодо можливості, політик для дочірніх workflow і activity та областей
скасування.

| SDK | Запит із клієнта |
| --- | --- |
| Go | `handle.RequestCancellation(ctx, client.CancellationOptions{Reason: "...", CleanupTimeout: 5 * time.Minute})` |
| PHP | `$client->workflowHandle($id)->requestCancellation('...', 300)` |
| Python | `await client.get_workflow_handle(id).request_cancellation(reason="...", cleanup_timeout_seconds=300)` |
| Rust | `client.request_workflow_cancellation(id, CooperativeCancellationOptions::new().reason("...").cleanup_timeout_seconds(300))` |
| TypeScript | `await client.handle(id).requestCancellation('...', { cleanupTimeoutSeconds: 300 })` |

## Захищене очищення після запиту на скасування {#protected-cleanup}

Код workflow отримує запит як помилку в durable виклику, на який він чекає.
Перехопіть її, виконайте очищення, а потім викиньте її повторно. Кожен приклад
звільняє зарезервований товар, коли доставку скасовано.

Очищення може використовувати не всі кроки. Паралельна група, новий дочірній workflow і
деякі інші відхиляються, а решта очищення втрачається. Див.
[Що може використовувати очищення](../polyglot/cancellation.md#cleanup-steps).

Якщо запуск скасовано, поки workflow чекає в області скасування, звичайний
виклик очищення після області ніколи не починається. Див.
[Очищення під час роботи з областю](../polyglot/cancellation.md#cleanup-around-scope).

<Tabs groupId="sdk-language">
<TabItem value="go" label="Go" default>

```go
package shipping

import (
	"errors"

	dw "go.durable-workflow.com/sdk"
	"go.durable-workflow.com/sdk/workflow"
)

type Order struct {
	ID string
}

var (
	ShipOrder    = dw.Activity[Order, string]("orders.ship")
	ReleaseStock = dw.Activity[Order, string]("inventory.release")
)

func shipOrder(ctx workflow.Context, order Order) (string, error) {
	result, err := workflow.CallActivity(ctx, ShipOrder, order)
	var cancelled *workflow.CancellationError
	if errors.As(err, &cancelled) {
		if _, cleanupErr := workflow.CallActivity(ctx, ReleaseStock, order); cleanupErr != nil {
			return "", cleanupErr
		}
		return "", err
	}
	return result, err
}
```

`*workflow.CancellationError` містить ідентифікатор запиту, причину та
дедлайн очищення. Durable виклики після неї виконуються звичайно до настання
дедлайну.

</TabItem>
<TabItem value="php" label="PHP">

```php
<?php

use DurableWorkflow\Attribute\Workflow;
use DurableWorkflow\Exception\WorkflowCancelled;
use DurableWorkflow\Worker\WorkflowContext;

final class ShipOrderWorkflow
{
    #[Workflow('orders.ship-order')]
    public function run(WorkflowContext $context, string $orderId): string
    {
        try {
            return $context->activity('orders.ship', [$orderId]);
        } catch (WorkflowCancelled $request) {
            $context->cancellationShield(
                static fn () => $context->activity('inventory.release', [$orderId]),
            );

            throw $request;
        }
    }
}
```

Усередині `cancellationShield()` durable виклики виконуються, а не отримують
запит повторно. Worker має вмикати кооперативне скасування.

</TabItem>
<TabItem value="python" label="Python">

```python
from durable_workflow import workflow
from durable_workflow.errors import WorkflowCancelled


@workflow.defn(name="orders.ship-order")
class ShipOrder:
    def run(self, ctx, order_id):
        try:
            return (yield ctx.schedule_activity("orders.ship", [order_id]))
        except WorkflowCancelled:
            with ctx.cancellation_shield():
                yield ctx.schedule_activity("inventory.release", [order_id])
            raise
```

`WorkflowCancelled` походить від `BaseException`, тому `except Exception` не
перехоплює його випадково.

</TabItem>
<TabItem value="rust" label="Rust">

```rust
use durable_workflow::{json, Error, Worker};

pub fn register(worker: &mut Worker) {
    worker.register_workflow("orders.ship-order", |ctx, input| async move {
        let order_id = input.get(0).cloned().unwrap_or_default();
        match ctx.activity("orders.ship", json!([order_id.clone()])).await {
            Err(Error::WorkflowCancellationRequested(request)) => {
                let _shield = ctx.cancellation_shield()?;
                ctx.activity("inventory.release", json!([order_id])).await?;
                Err(Error::WorkflowCancellationRequested(request))
            }
            other => other,
        }
    });
}
```

Тримайте guard щита живим на час викликів очищення. Worker має бути зібраний
із `.cooperative_cancellation(true)`.

</TabItem>
<TabItem value="typescript" label="TypeScript">

```ts title="ship-order.ts"
import { CancelledError, defineActivity, defineWorkflow } from '@durable-workflow/sdk/workflow';

const ship = defineActivity<[orderId: string], string>('orders.ship');
const releaseStock = defineActivity<[orderId: string], string>('inventory.release');

export const shipOrder = defineWorkflow('orders.ship-order', async (ctx, orderId: string) => {
  try {
    return await ctx.activity(ship, orderId);
  } catch (error) {
    if (error instanceof CancelledError) {
      await ctx.activity(releaseStock, orderId);
    }
    throw error;
  }
});
```

Скасування запуску надходить як `CancelledError`, чий `scopeId` дорівнює
`'root'`, і водночас спрацьовує abort для `ctx.signal`.

</TabItem>
</Tabs>

Дедлайн очищення діє і всередині щита, а terminate і тайм-аути workflow
так само закривають запуск. Див. [Sagas](./sagas.md) щодо компенсації та
[Тайм-аути](./timeouts.md#timeout-cleanup) щодо очищення, яке запускає
дедлайн.

## Статус та історія {#status-and-history}

Обидва результати вважаються невдачами у фільтрах списків; відрізняють їх
необроблений статус і причина закриття:

| | Cancel | Terminate |
| --- | --- | --- |
| Статус і причина закриття запуску | `cancelled` | `terminated` |
| Категорія статусу | `failed` | `failed` |
| Категорія невдачі | `cancelled` | `terminated` |
| Код workflow виконується спершу | Ні | Ні |
| Відкриті activity і timer-и | Скасовуються | Скасовуються |
| Історія | `CancelRequested`, потім `WorkflowCancelled` | `TerminateRequested`, потім `WorkflowTerminated` |
| Батьківський workflow бачить | `ChildRunCancelled` | `ChildRunTerminated` |

Історія скасованого запуску виглядає так:

```text
WorkflowStarted
... workflow progress ...
CancelRequested       reason, when supplied
ActivityCancelled     one per open activity
TimerCancelled        one per pending timer
WorkflowCancelled     failure_id, failure_category, closed_reason, reason
```

Waterline пропонує cancel і terminate на сторінці деталей запуску й показує
кожну команду з її причиною та результатом. Читання результату скасованого або
примусово завершеного запуску викидає помилку скасування або примусового
завершення відповідного SDK; запуск при цьому знову не відкривається.

Якщо ви запускаєте workflow за допомогою вбудованої бібліотеки Laravel, див.
[Перенесення застосунку Laravel у сервісний режим](/docs/laravel-adoption/).
