---
sidebar_position: 1
title: Señales
description: Envía un mensaje a un workflow en curso, espéralo en el código de workflow, inicia un workflow y envíale una señal en una sola llamada, y envía señales de un workflow a otro, en Go, PHP, Python, Rust y TypeScript.
tags:
  - signals
  - human-in-the-loop
  - client
keywords:
  - señal de workflow
  - signal-with-start
  - señal a un workflow externo
  - aprobación
---

import Tabs from '@theme/Tabs';
import TabItem from '@theme/TabItem';

# Señales {#signals}

Una señal es un mensaje a un workflow en curso, como una aprobación o «ha
llegado el pago». Quien la envía recibe una respuesta en cuanto el Server la ha
registrado. No espera al workflow.

- ¿Quien la envía necesita un resultado? Usa una [actualización](./updates.md).
- ¿Muchos mensajes en orden? Usa un [flujo de mensajes](./message-streams.md).

## Esperar una señal y enviarla {#declare-wait-for-and-send-a-signal}

El workflow declara la señal `approve` y la espera. Un cliente la envía.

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

- **Una señal no se pierde cuando el workflow está ocupado.** El Server la
  guarda, y el workflow la recibe en su siguiente espera. Las señales llegan en
  el orden en que las recibió el Server.
- **Para esperar con un límite de tiempo,** o para algo más que una señal,
  consulta [Esperar una condición](./condition-waits.md).
- **En Go, PHP, Python y TypeScript, un manejador también puede cambiar el
  estado del workflow** cada vez que llega una señal. Las [guías de los
  SDK](../quickstart.md) muestran cómo.

## Enviarla dos veces sin causar daño {#retry-with-the-same-command-key}

Cuando se pierde la respuesta a una señal, no puedes saber si la señal llegó. Da
a la señal un ID de solicitud, como en los ejemplos, y guárdalo antes de
enviarla. Después envía la misma señal otra vez con el mismo ID. El Server la
registra una sola vez y te devuelve la primera respuesta, marcada como
`retained`.

El mismo ID con otro contenido se rechaza con `request_id_conflict`.

## Iniciar y enviar una señal en una sola llamada {#signal-with-start}

Tienes un evento de un pedido y no sabes si su workflow ya está en marcha. Una
sola llamada inicia el workflow si hace falta y entrega la señal:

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

- **No hay ningún workflow con este ID:** se inicia, con la entrada que has
  dado.
- **Hay uno abierto:** recibe la señal. Tu entrada se ignora.
- **Hay uno que ha terminado:** la llamada se rechaza con `run_not_active`. Para
  iniciar en ese caso una ejecución nueva, pon la política de ejecuciones
  cerradas en `start_new_run`.

Con dos llamadas separadas, el workflow podría terminar entre una y otra, y la
señal se perdería.

## Enviar una señal a otro workflow {#signal-another-workflow}

Un workflow puede enviar una señal a otro directamente, sin una actividad. El
Server entrega la señal una sola vez, también cuando se hace el replay del
workflow que la envía:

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

El resultado dice si se entregó la señal. Si no, el destino no existe
(`target_not_found`), ha terminado (`target_closed`) o no acepta esta señal
(`rejected`). Eso no es un error que detenga tu workflow, así que compruébalo.

Esto funciona dentro de un namespace. Para llegar a otro, usa una [operación de
servicio](../polyglot/service-operations.md).

## Cuando se rechaza una señal {#what-the-server-records-and-refuses}

| Motivo | Qué significa |
| --- | --- |
| `instance_not_found` | No hay ningún workflow con este ID en el namespace. |
| `run_not_active` | El workflow ha terminado. |
| `unknown_signal` | El workflow no declara esta señal. Cuenta el código del worker que completó la última tarea de workflow de la ejecución. |
| `invalid_signal_arguments` | El número o los tipos de los argumentos son incorrectos. |
| `structural_limit_exceeded` | Hay demasiadas señales esperando, o esta es demasiado grande. Consulta [Límites estructurales](../constraints/structural-limits.md#pending-signals-and-updates). |

El Server no puede comprobar los argumentos cifrados. Si no encajan, el worker lo
descubre al leer la señal. El Server la registra entonces como `SignalRejected`, y el
workflow continúa como si no hubiera llegado.

Un workflow que termina con normalidad recibe antes todas las señales que no ha
visto. Si falla o se cancela, las señales que no ha visto se registran como
`SignalRejected`. Tras [continue-as-new](./continue-as-new.md), pasan a la nueva
ejecución.

Un workflow que procesa muchas señales debería continuar como nueva ejecución
después de unas 500; consulta
[Presupuesto de historial](./continue-as-new.md#history-budget).

## Cambiar el contenido de una señal {#evolve-a-signal-payload}

Los workflows abiertos tienen señales antiguas en su historial, y el código
nuevo las vuelve a leer. Envía un solo mapa en lugar de varios argumentos, y
limítate a añadirle campos. Para otro significado, usa un nombre de señal nuevo.

## Quién puede enviar una señal {#sender-identity-and-authorization}

Para enviar una señal hace falta un token con el rol `operator` o `admin`. El
Server registra qué token se usó. Un nombre dentro de la señal, como
`approvedBy`, es solo un dato. Comprueba en tu propia aplicación quién puede
aprobar, antes de enviar la señal.
