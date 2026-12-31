---
sidebar_position: 1
title: Sinais
description: Envie uma mensagem a um workflow em execução, espere por ela no código de workflow, inicie um workflow e envie um sinal a ele em uma única chamada, e envie sinais de um workflow a outro, em Go, PHP, Python, Rust e TypeScript.
tags:
  - signals
  - human-in-the-loop
  - client
keywords:
  - sinal de workflow
  - signal-with-start
  - sinal para workflow externo
  - aprovação
---

import Tabs from '@theme/Tabs';
import TabItem from '@theme/TabItem';

# Sinais {#signals}

Um sinal é uma mensagem a um workflow em execução, como uma aprovação ou “o
pagamento chegou”. Quem envia recebe uma resposta assim que o Server registra o
sinal. Não é preciso esperar pelo workflow.

- Quem envia precisa de um resultado? Use uma [atualização](./updates.md).
- Muitas mensagens em ordem? Use um [fluxo de mensagens](./message-streams.md).

## Espere por um sinal e envie-o {#declare-wait-for-and-send-a-signal}

O workflow declara o sinal `approve` e espera por ele. Um cliente o envia.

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

- **Um sinal não se perde quando o workflow está ocupado.** O Server o guarda, e
  o workflow o recebe na próxima espera. Os sinais chegam na ordem em que o
  Server os recebeu.
- **Para esperar com um limite de tempo,** ou por algo mais que um único sinal,
  consulte [Esperar por uma condição](./condition-waits.md).
- **Em Go, PHP, Python e TypeScript, um handler também pode mudar o estado do
  workflow** sempre que um sinal chega. Os [guias dos SDKs](../quickstart.md)
  mostram como.

## Envie duas vezes sem causar problemas {#retry-with-the-same-command-key}

Quando a resposta a um sinal se perde, você não tem como saber se ele chegou. Dê
ao sinal um ID de requisição, como nos exemplos, e salve-o antes de enviar.
Depois envie o mesmo sinal de novo com o mesmo ID. O Server o registra uma única
vez e devolve de novo a primeira resposta, marcada como `retained`.

O mesmo ID com outro conteúdo é recusado com `request_id_conflict`.

## Inicie e envie um sinal em uma única chamada {#signal-with-start}

Você tem um evento de um pedido e não sabe se o workflow dele já está rodando.
Uma única chamada inicia o workflow, se necessário, e entrega o sinal:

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

- **Nenhum workflow com este ID:** ele é iniciado, com a entrada que você
  passou.
- **Um workflow aberto:** ele recebe o sinal. Sua entrada é ignorada.
- **Um workflow que já terminou:** a chamada é recusada com `run_not_active`.
  Para iniciar uma nova execução nesse caso, defina a política de execução
  fechada como `start_new_run`.

Com duas chamadas separadas, o workflow poderia terminar entre uma e outra, e o
sinal se perderia.

## Envie um sinal a outro workflow {#signal-another-workflow}

Um workflow pode enviar um sinal diretamente a outro, sem uma atividade. O
Server entrega o sinal uma única vez, mesmo quando o workflow que o envia passa
por replay:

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

O resultado diz se o sinal foi entregue. Se não foi, o destino não existe
(`target_not_found`), já terminou (`target_closed`) ou não aceita este sinal
(`rejected`). Isso não é um erro que para o seu workflow, então verifique o
resultado.

Isso funciona dentro de um namespace. Para alcançar outro, use uma [operação de
serviço](../polyglot/service-operations.md).

## Quando um sinal é recusado {#what-the-server-records-and-refuses}

| Motivo | O que significa |
| --- | --- |
| `instance_not_found` | Não há nenhum workflow com este ID no namespace. |
| `run_not_active` | O workflow já terminou. |
| `unknown_signal` | O workflow não declara este sinal. Vale o código do worker que concluiu a última tarefa de workflow da execução. |
| `invalid_signal_arguments` | O número ou os tipos dos argumentos estão errados. |
| `structural_limit_exceeded` | Há sinais demais esperando, ou este é grande demais. Consulte [Limites estruturais](../constraints/structural-limits.md#pending-signals-and-updates). |

O Server não consegue verificar argumentos criptografados. Se eles não servirem, o
worker descobre isso ao ler o sinal. O Server então o registra como `SignalRejected`,
e o workflow continua como se ele não tivesse chegado.

Um workflow que termina normalmente recebe antes todos os sinais que ainda não
viu. Se ele falha ou é cancelado, os sinais que não viu são registrados como
`SignalRejected`. Depois de um [continue-as-new](./continue-as-new.md), eles vão
para a nova execução.

Um workflow que processa muitos sinais deve continuar como novo depois de cerca de
500 deles; consulte
[Orçamento de histórico](./continue-as-new.md#history-budget).

## Altere o conteúdo de um sinal {#evolve-a-signal-payload}

Os workflows abertos têm sinais antigos no histórico, e o código novo os lê de
novo. Envie um único map em vez de vários argumentos, e apenas acrescente campos
a ele. Para um significado diferente, use um novo nome de sinal.

## Quem pode enviar um sinal {#sender-identity-and-authorization}

Para enviar um sinal é preciso um token com o papel `operator` ou `admin`. O
Server registra qual token foi usado. Um nome dentro do sinal, como
`approvedBy`, é só um dado. Verifique quem pode aprovar na sua própria
aplicação, antes de enviar o sinal.
