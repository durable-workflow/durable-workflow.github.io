---
sidebar_position: 1
title: Signal
description: Надішліть повідомлення запущеному workflow, чекайте на нього в коді workflow, запустіть workflow і надішліть йому signal одним викликом, а також надішліть signal з одного workflow іншому, у Go, PHP, Python, Rust і TypeScript.
tags:
  - signals
  - human-in-the-loop
  - client
keywords:
  - signal workflow
  - signal-with-start
  - signal зовнішньому workflow
  - схвалення
---

import Tabs from '@theme/Tabs';
import TabItem from '@theme/TabItem';

# Signal {#signals}

Signal — це повідомлення запущеному workflow, наприклад схвалення або «платіж
надійшов». Відправник отримує відповідь, щойно Server записав signal. На
workflow він не чекає.

- Відправникові потрібен результат? Використовуйте [update](./updates.md).
- Багато повідомлень по черзі? Використовуйте [потік
  повідомлень](./message-streams.md).

## Очікування signal і його надсилання {#declare-wait-for-and-send-a-signal}

Workflow оголошує signal `approve` і чекає на нього. Клієнт його надсилає.

<Tabs groupId="sdk-language">
<TabItem value="go" label="Go" default>

```go
package orders

import (
	"context"

	dw "go.durable-workflow.com/sdk"
	"go.durable-workflow.com/sdk/client"
	"go.durable-workflow.com/sdk/worker"
	"go.durable-workflow.com/sdk/workflow"
)

type Order struct{ ID string }

type Approval struct{ By string }

var (
	ApproveOrder = dw.Workflow[Order, string]("orders.approval")
	Approve      = dw.Signal[Approval]("approve")
)

func Register(registry *worker.Registry) error {
	err := worker.RegisterWorkflow(registry, ApproveOrder, func(ctx workflow.Context, order Order) (string, error) {
		approval, err := workflow.AwaitSignal(ctx, Approve)
		if err != nil {
			return "", err
		}
		return order.ID + " approved by " + approval.By, nil
	})
	if err != nil {
		return err
	}
	// Declares the signal, so the Server admits it for this workflow type.
	return worker.RegisterSignal(registry, ApproveOrder, Approve, func(workflow.Context, Approval) error { return nil })
}

func SendApproval(ctx context.Context, sdk *client.Client) (client.SignalReceipt, error) {
	handle, err := client.SelectWorkflow[string](ctx, sdk, "order-1042")
	if err != nil {
		return client.SignalReceipt{}, err
	}
	return client.SignalWithRequestID(ctx, handle, Approve, Approval{By: "Ada"}, "approve-order-1042")
}
```

</TabItem>
<TabItem value="php" label="PHP">

```php
<?php

use DurableWorkflow\Attribute\Signal;
use DurableWorkflow\Attribute\Workflow;
use DurableWorkflow\Client;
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
        [$approvedBy] = $context->signals('approve')[0];

        return "{$orderId} approved by {$approvedBy}";
    }

    // Declares the signal and its argument for the Server. It is never called.
    #[Signal('approve')]
    public function approve(string $approvedBy): void
    {
    }
}

$client = new Client(
    baseUri: getenv('DURABLE_WORKFLOW_SERVER_URL'),
    token: getenv('DURABLE_WORKFLOW_AUTH_TOKEN'),
);

$receipt = $client->signalWorkflow(
    'order-1042',
    'approve',
    ['Ada'],
    requestId: 'approve-order-1042',
);
```

</TabItem>
<TabItem value="python" label="Python">

```python
from durable_workflow import Client, workflow


@workflow.defn(name="orders.approval")
class OrderApproval:
    def __init__(self) -> None:
        self.approved_by: str | None = None

    @workflow.signal("approve")
    def approve(self, approved_by: str) -> None:
        self.approved_by = approved_by

    def run(self, ctx: workflow.WorkflowContext, order_id: str):
        yield ctx.wait_condition(lambda: self.approved_by is not None, key="order-approved")
        return f"{order_id} approved by {self.approved_by}"


async def send_approval(client: Client) -> None:
    receipt = await client.signal_workflow(
        "order-1042", "approve", args=["Ada"], request_id="approve-order-1042",
    )
    print(receipt["outcome"])
```

</TabItem>
<TabItem value="rust" label="Rust">

```rust
use durable_workflow::{json, Client, Worker};

fn register(worker: &mut Worker) -> durable_workflow::Result<()> {
    worker.register_workflow("orders.approval", |ctx, input| async move {
        let order_id = input[0].as_str().unwrap_or_default().to_owned();
        // Returns the next "approve" signal, including one sent before this call.
        let approval = ctx.next_signal("approve").await?;
        let approved_by = approval[0].as_str().unwrap_or_default().to_owned();
        Ok(json!(format!("{order_id} approved by {approved_by}")))
    });
    // Declares the signal, so the Server admits it for this workflow type.
    worker.declare_workflow_signals("orders.approval", &["approve"])
}

async fn send_approval(client: &Client) -> durable_workflow::Result<()> {
    let receipt = client
        .signal_workflow_with_request_id("order-1042", "approve", ["Ada"], "approve-order-1042")
        .await?;
    println!("{}", receipt["outcome"]);
    Ok(())
}
```

</TabItem>
<TabItem value="typescript" label="TypeScript">

```ts title="signals.ts"
import { Client } from '@durable-workflow/sdk/client';
import { defineSignal, defineWorkflow } from '@durable-workflow/sdk/workflow';

export const approve = defineSignal<[approvedBy: string]>('approve');

export const orderApproval = defineWorkflow(
  'orders.approval',
  async (ctx, orderId: string) => {
    const [approvedBy] = await ctx.waitForSignal(approve);
    return `${orderId} approved by ${approvedBy}`;
  },
  { signals: [approve] },
);

const client = new Client({
  endpoint: process.env.DURABLE_WORKFLOW_SERVER_URL ?? 'http://localhost:8080',
  token: process.env.DURABLE_WORKFLOW_AUTH_TOKEN,
});
await client.handle<string>('order-1042').signalWithOptions(approve, ['Ada'], {
  requestId: 'approve-order-1042',
});
```

</TabItem>
</Tabs>

- **Signal не губиться, коли workflow зайнятий.** Server зберігає його, і
  workflow отримує його під час наступного очікування. Signal-и надходять у тому
  порядку, у якому їх отримав Server.
- **Щоб чекати з обмеженням часу** або на щось більше, ніж один signal, див.
  [Очікування умови](./condition-waits.md).
- **У Go, PHP, Python і TypeScript стан workflow може змінювати й обробник**
  щоразу, коли надходить signal. Як це зробити, показують [посібники з
  SDK](../quickstart.md).

## Подвійне надсилання без шкоди {#retry-with-the-same-command-key}

Коли відповідь на signal губиться, неможливо знати, чи він дійшов. Дайте signal
ідентифікатор запиту, як у прикладах, і збережіть його перед надсиланням. Потім
надішліть той самий signal ще раз із тим самим ідентифікатором. Server записує
його один раз і знову повертає вам першу відповідь, позначену `retained`.

Той самий ідентифікатор з іншим вмістом відхиляється з `request_id_conflict`.

## Запуск і signal одним викликом {#signal-with-start}

У вас є подія щодо замовлення, і ви не знаєте, чи його workflow уже запущено.
Один виклик за потреби запускає workflow і доставляє signal:

<Tabs groupId="sdk-language">
<TabItem value="go" label="Go" default>

```go
handle, receipt, err := client.SignalWithStart(ctx, sdk, OrderEntity,
	client.SignalWithStartOptions{
		StartOptions: client.StartOptions{WorkflowID: "order-42", TaskQueue: "orders"},
		RequestID:    "order-42-revision-2",
	},
	OrderInput{OrderID: "order-42"}, // input for a run this call starts
	Changed, Revision{Number: 2},    // signal and its input
)
var refused *client.Error
if errors.As(err, &refused) {
	refused.Code // For example "run_not_active". Nothing was written.
}
receipt.StartOutcome // client.StartOutcomeStartedNew or client.StartOutcomeReturnedExistingActive
```

</TabItem>
<TabItem value="php" label="PHP">

```php
use DurableWorkflow\Exception\SignalWithStartFailed;

try {
    $receipt = $client->signalWithStart(
        'orders.entity',      // workflow type
        'order-42',           // workflow ID
        'orders',             // task queue
        'changed',            // signal name
        [2],                  // signal arguments
        input: ['order-42'],  // input for a run this call starts
        requestId: 'order-42-revision-2',
    );
    $receipt['start_outcome']; // "started_new" or "returned_existing_active"
} catch (SignalWithStartFailed $failed) {
    $failed->reason(); // For example "run_not_active". Nothing was written.
}
```

</TabItem>
<TabItem value="python" label="Python">

```python
from durable_workflow.errors import SignalWithStartFailed

try:
    receipt = await client.signal_with_start(
        "order-42",
        "changed",
        workflow_type="orders.entity",
        task_queue="orders",
        input=["order-42"],
        signal_args=[2],
        request_id="order-42-revision-2",
    )
    receipt["start_outcome"]  # "started_new" or "returned_existing_active"
except SignalWithStartFailed as failed:
    failed.reason  # For example "run_not_active". Nothing was written.
```

</TabItem>
<TabItem value="rust" label="Rust">

```rust
use durable_workflow::{json, SignalWithStartOptions};

match client
    .signal_with_start(
        "orders.entity",
        "orders",
        "order-42",
        "changed",
        json!(["order-42"]),
        json!([2]),
        SignalWithStartOptions::new().request_id("order-42-revision-2"),
    )
    .await
{
    Ok(receipt) => println!("{}", receipt["start_outcome"]),
    // For example Some("run_not_active"). Nothing was written.
    Err(error) => println!("{:?}", error.signal_with_start_refusal()),
}
```

</TabItem>
<TabItem value="typescript" label="TypeScript">

```ts
import { Client, defineSignal, ServerError } from '@durable-workflow/sdk';

const client = new Client({ endpoint: 'http://localhost:8080', token: process.env.DW_OPERATOR_TOKEN });
const changed = defineSignal<[revision: number]>('changed');

try {
  const { handle, receipt } = await client.signalWithStart('orders.entity', changed, {
    workflowId: 'order-42',
    taskQueue: 'orders',
    args: ['order-42'], // input for a run this call starts
    signalArgs: [2],
    requestId: 'order-42-revision-2',
  });
  console.log(receipt.startOutcome, handle.runId); // "started_new" or "returned_existing_active"
} catch (error) {
  if (!(error instanceof ServerError)) throw error;
  console.log(error.reason); // For example "run_not_active". Nothing was written.
}
```

</TabItem>
</Tabs>

- **Workflow із цим ідентифікатором немає:** він запускається з вхідними даними,
  які ви передали.
- **Є відкритий workflow:** він отримує signal. Ваші вхідні дані ігноруються.
- **Workflow уже завершився:** виклик відхиляється з `run_not_active`. Щоб у
  цьому випадку почати новий запуск, встановіть для політики закритих запусків
  значення `start_new_run`.

За двох окремих викликів workflow міг би завершитися між ними, і signal було б
втрачено.

## Signal іншому workflow {#signal-another-workflow}

Workflow може надіслати signal іншому напряму, без activity. Server доставляє
signal один раз, навіть коли для workflow-відправника виконується replay:

<Tabs groupId="sdk-language">
<TabItem value="go" label="Go" default>

```go
func approver(ctx workflow.Context, input ApproverInput) (string, error) {
	err := workflow.SignalExternalWorkflow(ctx, input.OrderID, "", Approve, Approval{By: "Ada"})
	var failed *workflow.ExternalSignalError
	if errors.As(err, &failed) {
		// target_not_found, target_closed or rejected, with a reason
		return "skipped: " + string(failed.Outcome) + " " + failed.Reason, nil
	}
	if err != nil {
		return "", err
	}
	return "delivered", nil
}
```

</TabItem>
<TabItem value="php" label="PHP">

```php
use DurableWorkflow\Attribute\Workflow;
use DurableWorkflow\Worker\WorkflowContext;

final class ApproverWorkflow
{
    #[Workflow('orders.approver')]
    public function run(WorkflowContext $context, string $orderId): array
    {
        $result = $context->signalExternalWorkflow($orderId, 'approve', ['Ada']);

        if (! $result->delivered()) {
            // target_not_found, target_closed or rejected, with a reason
            return ['skipped' => $result->outcome->value, 'reason' => $result->reason];
        }

        return ['delivered_to' => $result->targetRunId];
    }
}
```

</TabItem>
<TabItem value="python" label="Python">

```python
from durable_workflow import workflow


@workflow.defn(name="orders.approver")
class Approver:
    def run(self, ctx: workflow.WorkflowContext, order_id: str):
        result = yield ctx.signal_external_workflow(order_id, "approve", ["Ada"])
        if not result.delivered:
            # target_not_found, target_closed or rejected, with a reason
            return {"skipped": result.outcome, "reason": result.reason}
        return {"delivered_to": result.target_run_id}
```

</TabItem>
<TabItem value="rust" label="Rust">

```rust
use durable_workflow::{json, ExternalSignalOutcome};

worker.register_workflow("orders.approver", |ctx, input| async move {
    let order_id = input[0].as_str().unwrap_or_default().to_owned();
    let result = ctx
        .signal_external_workflow(order_id, "approve", json!(["Ada"]))
        .await?;
    match result.outcome {
        ExternalSignalOutcome::Delivered => Ok(json!({"delivered_to": result.target_run_id})),
        // target_not_found, target_closed or rejected, with a reason
        _ => Ok(json!({"skipped": result.outcome.as_str(), "reason": result.reason})),
    }
});
```

</TabItem>
<TabItem value="typescript" label="TypeScript">

```ts
import { defineSignal, defineWorkflow } from '@durable-workflow/sdk/workflow';

const approve = defineSignal<[by: string]>('approve');

export const approver = defineWorkflow('orders.approver', async (ctx, orderId: string) => {
  const result = await ctx.signalExternalWorkflow(orderId, approve, 'Ada');
  if (!result.delivered) {
    // target_not_found, target_closed or rejected, with a reason
    return { skipped: result.outcome, reason: result.reason };
  }
  return { deliveredTo: result.targetRunId };
});
```

</TabItem>
</Tabs>

Результат показує, чи signal доставлено. Якщо ні, то адресата не існує
(`target_not_found`), він завершився (`target_closed`) або не приймає цього
signal (`rejected`). Це не помилка, яка зупиняє ваш workflow, тож перевіряйте
результат.

Це працює в межах одного namespace. Щоб дістатися іншого, використовуйте
[операцію сервісу](../polyglot/service-operations.md).

## Коли signal відхилено {#what-the-server-records-and-refuses}

| Причина | Що вона означає |
| --- | --- |
| `instance_not_found` | У namespace немає workflow з таким ідентифікатором. |
| `run_not_active` | Workflow завершився. |
| `unknown_signal` | Workflow не оголошує цей signal. Враховується код воркера, який завершив останній workflow task запуску. |
| `invalid_signal_arguments` | Кількість або типи аргументів неправильні. |
| `structural_limit_exceeded` | Забагато signal-ів очікують, або цей завеликий. Див. [Структурні обмеження](../constraints/structural-limits.md#pending-signals-and-updates). |

Server не може перевірити зашифровані аргументи. Якщо вони не підходять, воркер виявляє
це, коли читає signal. Тоді Server записує його як `SignalRejected`, і workflow
продовжується так, ніби signal не надходив.

Workflow, який завершується нормально, спершу отримує кожен signal, якого ще не
бачив. Якщо він зазнає невдачі або його скасовано, signal-и, яких він не бачив,
записуються як `SignalRejected`. Після [continue-as-new](./continue-as-new.md)
вони переходять до нового запуску.

Workflow, який опрацьовує багато signal-ів, має виконувати continue-as-new приблизно
після 500 з них; див. [Бюджет історії](./continue-as-new.md#history-budget).

## Зміна вмісту signal {#evolve-a-signal-payload}

Відкриті workflow мають в історії старі signal-и, і новий код читає їх знову.
Надсилайте одну map замість кількох аргументів і лише додавайте до неї поля. Для
іншого значення використовуйте нову назву signal.

## Хто може надсилати signal {#sender-identity-and-authorization}

Для надсилання потрібен токен із роллю `operator` або `admin`. Server записує,
який токен використано. Ім'я всередині signal, наприклад `approvedBy`, — це лише
дані. Перевіряйте, хто може схвалювати, у власному застосунку, перш ніж
надсилати signal.
