---
sidebar_position: 1
title: Signale
description: Senden Sie eine Nachricht an einen laufenden Workflow, warten Sie im Workflow-Code darauf, starten Sie einen Workflow und senden Sie ihm im selben Aufruf ein Signal, und signalisieren Sie einen Workflow aus einem anderen, in Go, PHP, Python, Rust und TypeScript.
tags:
  - signals
  - human-in-the-loop
  - client
keywords:
  - Workflow-Signal
  - Signal-with-start
  - externen Workflow signalisieren
  - Freigabe
---

import Tabs from '@theme/Tabs';
import TabItem from '@theme/TabItem';

# Signale {#signals}

Ein Signal ist eine Nachricht an einen laufenden Workflow, etwa eine Freigabe
oder „die Zahlung ist eingegangen“. Der Absender bekommt eine Antwort, sobald
der Server das Signal aufgezeichnet hat. Auf den Workflow wartet er nicht.

- Braucht der Absender ein Ergebnis? Verwenden Sie ein [Update](./updates.md).
- Viele Nachrichten in fester Reihenfolge? Verwenden Sie einen
  [Nachrichtenstrom](./message-streams.md).

## Auf ein Signal warten und es senden {#declare-wait-for-and-send-a-signal}

Der Workflow deklariert das Signal `approve` und wartet darauf. Ein Client
sendet es.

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

- **Ein Signal geht nicht verloren, wenn der Workflow beschäftigt ist.** Der
  Server bewahrt es auf, und der Workflow bekommt es beim nächsten Warten.
  Signale kommen in der Reihenfolge an, in der der Server sie erhalten hat.
- **Wenn Sie mit einem Zeitlimit warten wollen** oder auf mehr als ein einzelnes
  Signal, lesen Sie [Auf eine Bedingung warten](./condition-waits.md).
- **In Go, PHP, Python und TypeScript kann auch ein Handler den Zustand des
  Workflows ändern,** sobald ein Signal eintrifft. Wie das geht, zeigen die
  [SDK-Leitfäden](../quickstart.md).

## Ohne Schaden zweimal senden {#retry-with-the-same-command-key}

Geht die Antwort auf ein Signal verloren, können Sie nicht wissen, ob es
angekommen ist. Geben Sie dem Signal wie in den Beispielen eine Request-ID und
speichern Sie sie vor dem Senden. Senden Sie dann dasselbe Signal mit derselben
ID noch einmal. Der Server zeichnet es einmal auf und gibt Ihnen die erste
Antwort noch einmal, als `retained` markiert.

Dieselbe ID mit anderem Inhalt wird mit `request_id_conflict` abgelehnt.

## Mit einem Aufruf starten und signalisieren {#signal-with-start}

Sie haben ein Ereignis zu einer Bestellung und wissen nicht, ob ihr Workflow
schon läuft. Ein einziger Aufruf startet den Workflow bei Bedarf und stellt das
Signal zu:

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

- **Kein Workflow mit dieser ID:** Er startet mit der Eingabe, die Sie angegeben
  haben.
- **Ein offener Workflow:** Er bekommt das Signal. Ihre Eingabe wird ignoriert.
- **Ein beendeter Workflow:** Der Aufruf wird mit `run_not_active` abgelehnt.
  Soll in diesem Fall ein neuer Lauf starten, setzen Sie die Richtlinie für
  geschlossene Läufe auf `start_new_run`.

Bei zwei getrennten Aufrufen könnte der Workflow dazwischen enden, und das
Signal wäre verloren.

## Einem anderen Workflow ein Signal senden {#signal-another-workflow}

Ein Workflow kann einem anderen direkt ein Signal senden, ohne Aktivität. Der
Server stellt das Signal einmal zu, auch beim Replay des sendenden Workflows:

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

Das Ergebnis sagt, ob das Signal zugestellt wurde. Wenn nicht, gibt es das Ziel
nicht (`target_not_found`), es ist beendet (`target_closed`), oder es nimmt
dieses Signal nicht an (`rejected`). Das ist kein Fehler, der Ihren Workflow
anhält. Prüfen Sie das Ergebnis also.

Das funktioniert innerhalb eines Namespace. Einen anderen erreichen Sie mit
einer [Service-Operation](../polyglot/service-operations.md).

## Wenn ein Signal abgelehnt wird {#what-the-server-records-and-refuses}

| Grund | Was er bedeutet |
| --- | --- |
| `instance_not_found` | Im Namespace gibt es keinen Workflow mit dieser ID. |
| `run_not_active` | Der Workflow ist beendet. |
| `unknown_signal` | Der Workflow deklariert dieses Signal nicht. Es zählt der Code des Workers, der den letzten Workflow-Task des Laufs abgeschlossen hat. |
| `invalid_signal_arguments` | Anzahl oder Typen der Argumente stimmen nicht. |
| `structural_limit_exceeded` | Zu viele Signale warten, oder dieses ist zu groß. Siehe [Strukturelle Grenzen](../constraints/structural-limits.md#pending-signals-and-updates). |

Verschlüsselte Argumente kann der Server nicht prüfen. Passen sie nicht, merkt es der
Worker, wenn er das Signal liest. Der Server zeichnet es dann als `SignalRejected`
auf, und der Workflow geht weiter, als wäre es nicht gekommen.

Endet ein Workflow normal, bekommt er vorher noch jedes Signal, das er nicht
gesehen hat. Schlägt er fehl oder wird er abgebrochen, werden solche Signale als
`SignalRejected` aufgezeichnet. Nach [Continue-as-new](./continue-as-new.md)
gehen sie an den neuen Lauf.

Ein Workflow, der viele Signale abarbeitet, sollte nach etwa 500 davon als neuer
Lauf fortsetzen; siehe [Historienbudget](./continue-as-new.md#history-budget).

## Den Inhalt eines Signals ändern {#evolve-a-signal-payload}

Offene Workflows haben alte Signale in ihrer Historie, und neuer Code liest sie
erneut. Senden Sie eine Map statt mehrerer Argumente, und fügen Sie ihr nur
Felder hinzu. Für eine andere Bedeutung verwenden Sie einen neuen Signalnamen.

## Wer ein Signal senden darf {#sender-identity-and-authorization}

Zum Senden braucht man ein Token mit der Rolle `operator` oder `admin`. Der
Server zeichnet auf, welches Token verwendet wurde. Ein Name im Signal wie
`approvedBy` ist nur ein Datenfeld. Prüfen Sie in Ihrer eigenen Anwendung, wer
freigeben darf, bevor Sie das Signal senden.
