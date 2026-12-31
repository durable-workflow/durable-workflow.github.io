---
sidebar_position: 1
title: Signaux
description: Envoyer un message à un workflow en cours, l’attendre dans le code de workflow, démarrer un workflow et lui envoyer un signal en un seul appel, et envoyer un signal d’un workflow à un autre, en Go, PHP, Python, Rust et TypeScript.
tags:
  - signals
  - human-in-the-loop
  - client
keywords:
  - signal de workflow
  - signal-with-start
  - signal vers un workflow externe
  - approbation
---

import Tabs from '@theme/Tabs';
import TabItem from '@theme/TabItem';

# Signaux {#signals}

Un signal est un message à un workflow en cours, comme une approbation ou « le
paiement est arrivé ». L’expéditeur reçoit une réponse dès que le Server l’a
enregistré. Il n’attend pas le workflow.

- L’expéditeur a besoin d’un résultat ? Utilisez une [mise à
  jour](./updates.md).
- Beaucoup de messages, dans l’ordre ? Utilisez un [flux de
  messages](./message-streams.md).

## Attendre un signal et l’envoyer {#declare-wait-for-and-send-a-signal}

Le workflow déclare le signal `approve` et l’attend. Un client l’envoie.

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

- **Un signal n’est pas perdu quand le workflow est occupé.** Le Server le
  garde, et le workflow le reçoit à sa prochaine attente. Les signaux arrivent
  dans l’ordre où le Server les a reçus.
- **Pour attendre avec une limite de temps,** ou pour attendre autre chose qu’un
  seul signal, consultez [Attendre une condition](./condition-waits.md).
- **En Go, PHP, Python et TypeScript, un gestionnaire peut aussi modifier l’état
  du workflow** à chaque arrivée d’un signal. Les [guides des
  SDK](../quickstart.md) montrent comment faire.

## L’envoyer deux fois sans dommage {#retry-with-the-same-command-key}

Quand la réponse à un signal se perd, vous ne pouvez pas savoir s’il est arrivé.
Donnez au signal un identifiant de requête, comme dans les exemples, et
sauvegardez-le avant l’envoi. Renvoyez ensuite le même signal avec le même
identifiant. Le Server l’enregistre une seule fois et vous redonne la première
réponse, marquée `retained`.

Le même identifiant avec un autre contenu est refusé avec `request_id_conflict`.

## Démarrer et envoyer un signal en un seul appel {#signal-with-start}

Vous avez un événement pour une commande et ne savez pas si son workflow est
déjà en cours. Un seul appel démarre le workflow si nécessaire et remet le
signal :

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

- **Aucun workflow avec cet identifiant :** il démarre, avec l’entrée que vous
  avez donnée.
- **Un workflow ouvert :** il reçoit le signal. Votre entrée est ignorée.
- **Un workflow terminé :** l’appel est refusé avec `run_not_active`. Pour
  démarrer une nouvelle exécution dans ce cas, réglez la politique des
  exécutions closes sur `start_new_run`.

Avec deux appels séparés, le workflow pourrait se terminer entre les deux, et le
signal serait perdu.

## Envoyer un signal à un autre workflow {#signal-another-workflow}

Un workflow peut envoyer directement un signal à un autre, sans activité. Le
Server remet le signal une seule fois, y compris quand le workflow expéditeur
est rejoué :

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

Le résultat indique si le signal a été remis. Sinon, la cible n’existe pas
(`target_not_found`), est terminée (`target_closed`) ou n’accepte pas ce signal
(`rejected`). Ce n’est pas une erreur qui arrête votre workflow ; vérifiez donc
le résultat.

Cela fonctionne à l’intérieur d’un espace de noms. Pour en atteindre un autre,
utilisez une [opération de service](../polyglot/service-operations.md).

## Quand un signal est refusé {#what-the-server-records-and-refuses}

| Raison | Ce que cela signifie |
| --- | --- |
| `instance_not_found` | Aucun workflow ne porte cet identifiant dans l’espace de noms. |
| `run_not_active` | Le workflow est terminé. |
| `unknown_signal` | Le workflow ne déclare pas ce signal. C’est le code du worker qui a terminé la dernière tâche de workflow de l’exécution qui compte. |
| `invalid_signal_arguments` | Le nombre ou les types des arguments sont incorrects. |
| `structural_limit_exceeded` | Trop de signaux sont en attente, ou celui-ci est trop volumineux. Consultez [Limites structurelles](../constraints/structural-limits.md#pending-signals-and-updates). |

Le Server ne peut pas vérifier les arguments chiffrés. S’ils ne conviennent pas, le
worker le découvre en lisant le signal. Le Server l’enregistre alors comme
`SignalRejected`, et le workflow continue comme s’il n’était pas arrivé.

Un workflow qui se termine normalement reçoit d’abord tous les signaux qu’il n’a
pas vus. S’il échoue ou est annulé, les signaux qu’il n’a pas vus sont
enregistrés comme `SignalRejected`. Après
[continue-as-new](./continue-as-new.md), ils vont à la nouvelle exécution.

Un workflow qui traite beaucoup de signaux devrait continuer comme nouvelle
exécution après environ 500 signaux ; consultez
[Budget d’historique](./continue-as-new.md#history-budget).

## Modifier le contenu d’un signal {#evolve-a-signal-payload}

Les workflows ouverts ont d’anciens signaux dans leur historique, et le nouveau
code les relit. Envoyez une seule map plutôt que plusieurs arguments, et
contentez-vous d’y ajouter des champs. Pour un autre sens, utilisez un nouveau
nom de signal.

## Qui peut envoyer un signal {#sender-identity-and-authorization}

Pour envoyer un signal, il faut un jeton avec le rôle `operator` ou `admin`. Le
Server enregistre quel jeton a été utilisé. Un nom dans le signal, comme
`approvedBy`, n’est qu’une donnée. Vérifiez qui a le droit d’approuver dans
votre propre application, avant d’envoyer le signal.
