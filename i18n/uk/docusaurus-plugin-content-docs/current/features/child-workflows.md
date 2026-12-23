---
sidebar_position: 9
title: Дочірні workflow
description: Запускайте дочірній workflow з коду workflow й чекайте на його результат, з правилами Durable Workflow Server щодо ідентичності дочірнього workflow, політик закриття батьківського workflow і скасування, а також Go, PHP, Python, Rust і TypeScript SDK.
tags:
  - child-workflows
  - workflows
  - composition
keywords:
  - дочірній workflow
  - політика закриття батьківського workflow
  - політика скасування дочірнього workflow
  - композиція workflow
---

import Tabs from '@theme/Tabs';
import TabItem from '@theme/TabItem';

# Дочірні workflow {#child-workflows}

Дочірній workflow — це запуск workflow, який інший workflow стартує зі свого
коду. Дочірній workflow має власні ідентифікатор workflow, ідентифікатор
запуску, історію й політику повторних спроб, і він може виконуватися в іншій
task queue та іншою мовою. Батьківський workflow чекає на результат
дочірнього так само, як на activity, а Server зберігає зв'язок між двома
запусками.

Використовуйте дочірній workflow, щоб розділити довгий процес на частини з
власною історією, виконати крок у worker, написаному іншою мовою, або
розподілити (fan-out) роботу, завелику для однієї історії.

## Що записує Server {#what-the-server-records}

Код workflow стартує дочірній workflow командою `start_child_workflow`. Вона
називає `workflow_type` дочірнього workflow і несе його `arguments`, а також
може додати `workflow_id`, `queue`, `parent_close_policy`,
`cancellation_policy`, `retry_policy`, `execution_timeout_seconds` і
`run_timeout_seconds`. Коли Server приймає команду, він:

- створює екземпляр дочірнього workflow і його перший запуск у просторі імен
  батьківського workflow, у названій черзі або, якщо її не названо, у черзі
  батьківського workflow. Дочірній workflow запуску, закріпленого за збіркою
  worker, зберігає це закріплення;
- копіює поточні memo і search attributes батьківського workflow до
  дочірнього (див. [нижче](#child-metadata-inheritance));
- записує `ChildWorkflowScheduled` і `ChildRunStarted` в історію
  батьківського workflow з ідентифікатором дочірнього виклику, який
  залишається тим самим для цього виклику, навіть якщо дочірній workflow
  повторює спробу або продовжується як новий;
- записує `WorkflowStarted` дочірнього workflow, що називає батьківський
  запуск, і дає дочірньому workflow його перший workflow task.

Коли дочірній запуск закривається, Server записує `ChildRunCompleted`,
`ChildRunFailed`, `ChildRunCancelled` або `ChildRunTerminated` в історію
батьківського workflow і дає батьківському workflow workflow task, тож
очікування батьківського workflow на дочірній повертається. Якщо дочірній
workflow продовжується як новий, батьківський workflow стежить за ним до
його останнього запуску. Дочірній запуск, що завершився невдачею, стартує
знову згідно з його `retry_policy`, з тим самим дочірнім викликом, доки не
вичерпано спроби або невдача не є такою, що не підлягає повторній спробі.
`execution_timeout_seconds` обмежує все виконання дочірнього workflow,
охоплюючи повторні спроби й запуски continue-as-new, а `run_timeout_seconds`
обмежує кожен запуск; тайм-аут запуску не може перевищувати тайм-аут
виконання. Максимальні тайм-аути workflow простору імен діють і для дочірніх
workflow.

Server відхиляє все завершення workflow task і нічого з нього не записує,
коли:

- запитаний `workflow_id` не є URL-безпечним рядком завдовжки не більше 128
  символів або інший workflow у просторі імен уже використовує його
  (`409 child_workflow_id_unavailable`). Без `workflow_id` Server призначає
  ідентифікатор сам;
- політика, тайм-аут або затримка повторної спроби недійсні;
- запуск уже досяг свого ліміту очікуваних дочірніх workflow, типово 1 000
  (див. [Структурні обмеження](../constraints/structural-limits.md#pending-activities-children-and-timers));
- запуск виконує очищення після запиту на скасування, коли приймаються лише
  команди очищення (`422 cancellation_cleanup_command_not_available`; див.
  [Скасування та примусове завершення](./cancel-and-terminate.md#request-cancellation)).

Server записує явний ідентифікатор як `requested_child_id` у події
`ChildWorkflowScheduled`. Python і Rust SDK під час replay порівнюють його з
ідентифікатором у коді, тому додавання, вилучення чи зміна ідентифікатора
дочірнього workflow, який уже записано в історії, завершується невдачею з
`child_workflow_id_changed`. Захищайте таку зміну
[перевіркою версії](./versioning.md).

### Межа простору імен {#namespace-boundary}

Дочірній workflow завжди виконується в просторі імен свого батьківського
workflow. Вибір іншого типу workflow, мови чи task queue цього не змінює. Для
durable виклику операції, опублікованої в іншому просторі імен того самого
кластера, використовуйте [сервісну операцію](../polyglot/service-operations.md).

## Старт дочірнього workflow {#start-a-child-workflow}

Кожен приклад стартує дочірній workflow `shipping.parcel` у task queue
`shipping`, примусово завершує його, якщо батьківський workflow закриється
першим, і повертає результат дочірнього workflow.

<Tabs groupId="sdk-language">
<TabItem value="go" label="Go" default>

```go
package orders

import (
	dw "go.durable-workflow.com/sdk"
	"go.durable-workflow.com/sdk/workflow"
)

type Order struct {
	ID string
}

var ShipParcel = dw.Workflow[Order, string]("shipping.parcel")

func fulfilOrder(ctx workflow.Context, order Order) (string, error) {
	return workflow.CallChildWorkflowWithOptions(ctx, ShipParcel, order, workflow.ChildWorkflowOptions{
		WorkflowID:        "parcel-" + order.ID,
		TaskQueue:         "shipping",
		ParentClosePolicy: workflow.ParentCloseTerminate,
	})
}
```

`workflow.ChildWorkflowOptions` також приймає `CancellationPolicy`,
`RetryPolicy` (`*workflow.ChildWorkflowRetryPolicy`), `ExecutionTimeout`,
`RunTimeout` і `TimeoutCleanup`. Без `WorkflowID` ідентифікатор дочірнього
workflow призначає Server, а без `TaskQueue` дочірній workflow виконується в
черзі батьківського. Для недійсного ідентифікатора виклик повертає помилку ще до
будь-якого надсилання, а Server, який не оголошує `child_workflow_explicit_id`,
завершує workflow task невдачею з `child_workflow_explicit_id_unavailable`.
`workflow.CallChildWorkflow` стартує дочірній workflow з типовими параметрами.
Див. [Параметри дочірніх
workflow](https://go.durable-workflow.com/sdk/workflow/#ChildWorkflowOptions) у
документації Go.

</TabItem>
<TabItem value="php" label="PHP">

```php
<?php

use DurableWorkflow\Attribute\Workflow;
use DurableWorkflow\Worker\ParentClosePolicy;
use DurableWorkflow\Worker\WorkflowContext;

final class FulfilOrderWorkflow
{
    #[Workflow('orders.fulfil')]
    public function run(WorkflowContext $context, string $orderId): string
    {
        return $context->childWorkflow('shipping.parcel', [$orderId], [
            'workflow_id' => "parcel-{$orderId}",
            'queue' => 'shipping',
            'parent_close_policy' => ParentClosePolicy::Terminate,
        ]);
    }
}
```

Параметри також приймають `cancellation_policy`, `retry_policy`,
`execution_timeout_seconds` і `run_timeout_seconds`.
`$context->startChildWorkflow()` приймає ті самі параметри й повертає
`ChildWorkflowHandle`, щойно старт зафіксовано, тож батьківський workflow
може надіслати signal дочірньому або виконати іншу роботу, перш ніж викличе
`$handle->await()`.

</TabItem>
<TabItem value="python" label="Python">

```python
from durable_workflow import workflow


@workflow.defn(name="orders.fulfil")
class FulfilOrder:
    def run(self, ctx, order_id):
        return (yield ctx.start_child_workflow(
            "shipping.parcel",
            [order_id],
            workflow_id=f"parcel-{order_id}",
            task_queue="shipping",
            parent_close_policy="terminate",
        ))
```

`start_child_workflow` також приймає `cancellation_policy`, `retry_policy`
(`ChildWorkflowRetryPolicy`), `execution_timeout_seconds`,
`run_timeout_seconds` і `result_type`. Без `workflow_id` Server призначає
ідентифікатор дочірнього workflow сам. Недійсний ідентифікатор викликає
`ValueError` ще до надсилання будь-чого, а Server, який не оголошує
`child_workflow_explicit_id`, завершує workflow task невдачею з
`child_workflow_explicit_id_unavailable`.

</TabItem>
<TabItem value="rust" label="Rust">

```rust
use durable_workflow::{json, ChildWorkflowOptions, ParentClosePolicy, Worker};

pub fn register(worker: &mut Worker) {
    worker.register_workflow("orders.fulfil", |ctx, input| async move {
        let order_id = input[0].as_str().unwrap_or_default().to_string();
        let parcel = ctx
            .start_child_workflow(
                "shipping.parcel",
                ChildWorkflowOptions::new("shipping")
                    .workflow_id(format!("parcel-{order_id}"))
                    .parent_close_policy(ParentClosePolicy::Terminate),
                json!([order_id]),
            )
            .await?;
        Ok(parcel.result)
    });
}
```

`ChildWorkflowOptions` також задає `cancellation_policy`, `retry_policy`,
`execution_timeout_seconds` і `run_timeout_seconds`. Без `workflow_id`
Server призначає ідентифікатор дочірнього workflow сам. Результат містить
ідентифікатори workflow і запуску дочірнього workflow. Недійсний ідентифікатор
повертає `Error::InvalidChildWorkflowOptions` ще до надсилання будь-чого, а
Server, який не оголошує `child_workflow_explicit_id`, повертає
`Error::ChildWorkflowExplicitIdUnavailable`, що завершує workflow task
невдачею.

</TabItem>
<TabItem value="typescript" label="TypeScript">

```ts title="fulfil-order.ts"
import { defineWorkflow } from '@durable-workflow/sdk/workflow';

export const fulfilOrder = defineWorkflow('orders.fulfil', async (ctx, orderId: string) => {
  return await ctx.child<[string], string>('shipping.parcel', {
    args: [orderId],
    workflowId: `parcel-${orderId}`,
    taskQueue: 'shipping',
    parentClosePolicy: 'terminate',
  });
});
```

`ctx.child()` приймає визначення workflow або wire-назву. Параметри також
приймають `cancellationPolicy`, `retryPolicy`, `executionTimeoutSeconds`,
`runTimeoutSeconds` і `timeoutCleanupSeconds`. Дочірньому workflow з
`retryPolicy` потрібна можливість Server `child_workflow_retry_policy`, і без
неї SDK відхиляє його ще до того, як щось надіслати. Див.
[`ctx.child()`](https://typescript.durable-workflow.com/api/sdk/workflow/WorkflowContext/#child).

</TabItem>
</Tabs>

### Параметри дочірнього workflow за SDK {#child-options}

| Параметр | Go | PHP | Python | Rust | TypeScript |
| --- | --- | --- | --- | --- | --- |
| Ідентифікатор дочірнього workflow | `WorkflowID` | `workflow_id` | `workflow_id` | `.workflow_id()` | `workflowId` |
| Task queue | `TaskQueue` | `queue` | `task_queue` | `ChildWorkflowOptions::new(queue)` | `taskQueue` |
| Політика закриття батьківського workflow | `ParentClosePolicy` | `parent_close_policy` | `parent_close_policy` | `.parent_close_policy()` | `parentClosePolicy` |
| Політика скасування | `CancellationPolicy` | `cancellation_policy` | `cancellation_policy` | `.cancellation_policy()` | `cancellationPolicy` |
| Політика повторних спроб | `RetryPolicy` | `retry_policy` | `retry_policy` | `.retry_policy()` | `retryPolicy` |
| Тайм-аути виконання й запуску | `ExecutionTimeout`, `RunTimeout` | `execution_timeout_seconds`, `run_timeout_seconds` | `execution_timeout_seconds`, `run_timeout_seconds` | `.execution_timeout_seconds()`, `.run_timeout_seconds()` | `executionTimeoutSeconds`, `runTimeoutSeconds` |

Тривалості в Go — це значення `time.Duration` у цілих секундах.

### Коли дочірній workflow завершується невдачею {#child-failures}

Якщо дочірній workflow завершується невдачею, скасовується або примусово
завершується, очікування батьківського workflow викидає помилку, яку
батьківський workflow може перехопити й обробити, як невдачу activity:

| SDK | Помилка |
| --- | --- |
| Go | `*dw.ChildWorkflowError` |
| PHP | `DurableWorkflow\Exception\ChildWorkflowFailed` |
| Python | `ChildWorkflowFailed` з підкласами `ChildWorkflowCancelled` і `ChildWorkflowTerminated` |
| Rust | `Error::ChildWorkflowFailed` |
| TypeScript | `ChildWorkflowFailure` |

Помилка містить тип і повідомлення невдачі дочірнього workflow, тож
батьківський workflow може відрізнити `ApplicationFailure`, викинутий
дочірнім workflow іншою мовою, від скасування.

## Search attributes і memo {#child-metadata-inheritance}

Новий дочірній запуск починається з копій поточних search attributes і memo
батьківського workflow. Це знімок, зроблений під час старту дочірнього
workflow, а не живий зв'язок:

- дочірній workflow може оновлювати (upsert) скопійовані ключі або додавати
  власні, і значення батьківського workflow не змінюються;
- пізніші upsert у батьківському workflow не доходять до дочірнього;
- скопійований search attribute, який дочірній workflow ніколи не оновлює,
  залишається позначеним як успадкований від батьківського workflow.

Тому фільтр за скопійованим значенням, наприклад `customer=customer-42`,
відповідає і батьківському, і дочірньому workflow, доки обидва зберігають це
значення; див.
[фільтри списків для батьківських і дочірніх workflow](./search-attributes.md#parent-child-list-filters).

## Політика закриття батьківського workflow {#parent-close-policy}

Політика закриття батьківського workflow (parent-close policy) визначає, що
відбувається з дочірнім workflow, коли його батьківський запуск закривається,
поки дочірній ще відкритий. Політика задається для кожного дочірнього виклику
й записується разом із ним.

| Політика | Що відбувається з відкритим дочірнім workflow |
| --- | --- |
| `abandon` | Нічого. Дочірній workflow продовжує виконуватися самостійно. Це типова політика. |
| `request_cancellation` | Дочірній workflow отримує запит на кооперативне скасування й може виконати очищення. Запит використовує власний запит на скасування батьківського workflow з його кореневим ідентифікатором і дедлайном очищення, якщо батьківський workflow було скасовано саме так. Інакше Server записує `ParentCloseCancellationRequested` у батьківському workflow і дає дочірньому 600 секунд від закриття батьківського. |
| `request_cancel` | Дочірній workflow негайно скасовується й закривається як `cancelled`. Його код workflow не виконує очищення. |
| `terminate` | Дочірній workflow негайно примусово завершується. |

Server застосовує політику щоразу, коли батьківський запуск закривається:
коли він завершується успішно, завершується невдачею, перевищує тайм-аут,
скасовується або примусово завершується. Дочірній workflow, який уже
закрився, пропускається. Для кожного дочірнього workflow, на який він діє,
Server записує `ParentClosePolicyApplied` в історію батьківського workflow
або `ParentClosePolicyFailed`, якщо дочірній workflow відхилив команду.
Невдале застосування не змінює того, як закрився батьківський workflow.

`request_cancellation` потребує worker-ів, які підтримують кооперативне
скасування для дочірнього workflow; див. [Скасування
workflow](./cancel-and-terminate.md). Використовуйте `abandon` для дочірнього
workflow, чия робота має завершитися, що б не сталося з батьківським, наприклад
для сповіщення, а `request_cancellation` або `terminate` — для дочірнього
workflow, корисного лише своєму батьківському.

### Continue-as-new і відкриті дочірні workflow {#continue-as-new-and-open-children}

Продовження як нового (continue-as-new) не закриває workflow, тому не
застосовує політики закриття батьківського workflow. Натомість запуск, який
продовжується як новий, поки дочірні workflow під його наглядом ще відкриті,
передає їх новому запуску в тій самій транзакції:

- кожен дочірній workflow зберігає свій зв'язок, дочірній виклик, дедлайни
  та політику закриття батьківського workflow;
- коли останній запуск ланцюжка закривається, він застосовує політику
  кожного дочірнього workflow і записує `ParentClosePolicyApplied` або
  `ParentClosePolicyFailed` у власну історію. До попередніх, закритих
  запусків нічого не додається;
- переданий дочірній workflow, що завершився невдачею, усе одно повторює
  спроби згідно з записаною політикою повторних спроб, доки запуск ланцюжка
  наглядає за ним;
- новий запуск не має handle цих дочірніх workflow, і їхні результати до
  нього не доходять. Передавайте все, що потрібно наступному запуску, в його
  аргументах continue-as-new.

Див. [Continue As New](./continue-as-new.md#message-streams-and-children).

## Політика скасування {#child-cancellation-policy}

Політика скасування дочірнього workflow визначає, що відбувається з
дочірнім workflow, коли батьківський workflow скасовують кооперативно або
коли скасовують область скасування, що містить дочірній workflow, поки
батьківський чекає на дочірній:

| Політика | Що відбувається |
| --- | --- |
| `abandon` | Дочірній workflow продовжує виконуватися, а очікування батьківського workflow негайно повертає скасування. Це типова політика. |
| `try_cancel` | Server просить дочірній workflow скасуватися з тим самим кореневим запитом і дедлайном очищення, а очікування батьківського workflow негайно повертає скасування. |
| `wait_cancellation_completed` | Server просить дочірній workflow скасуватися й доставляє скасування батьківському workflow лише після того, як дочірній закрився. |

Політики, відмінні від `abandon`, і політика закриття батьківського workflow
`request_cancellation` потребують worker-ів, які узгодили кооперативне
скасування. Див. [Скасування workflow](./cancel-and-terminate.md) і [області
скасування](./cancel-and-terminate.md#cancellation-scopes).

## Паралельне виконання дочірніх workflow {#parallel-children}

Кожен SDK може стартувати кілька дочірніх workflow або дочірні workflow та
activity як одну паралельну групу й чекати на всіх, а також змагати дочірній
workflow із timer, signal або умовою. Див. [Конкурентність](./concurrency.md).

### Вартість широкого розгалуження {#fan-out-cost}

Кожне закриття дочірнього workflow записується в історію батьківського й
будить батьківський workflow через workflow task, а Server застосовує закриття
дочірніх workflow одного батьківського до батьківського запуску по одному.
Тому розгалуження на сотні дочірніх workflow змушує батьківський workflow
виконувати replay довгої історії та багато коротких workflow task-ів, і воно
наближається до типового ліміту в 1 000 очікуваних дочірніх workflow. Для
розгалужень такого розміру розділіть роботу:

- **Пакети:** стартуйте групу дочірніх workflow, дочекайтеся групи, а потім
  стартуйте наступну.
- **Дерево:** дозвольте кожному дочірньому workflow стартувати власні
  дочірні, щоб жоден батьківський workflow не наглядав одночасно більше ніж
  за кількома сотнями.
