---
sidebar_position: 2
title: Consultas
description: Lee el estado de un workflow en el Durable Workflow Server sin cambiarlo, con manejadores de consulta en Go, PHP, Python, Rust y TypeScript y las reglas de enrutamiento, timeout y rechazo del Server.
tags:
  - queries
  - visibility
keywords:
  - consulta de workflow
  - manejador de consulta
  - leer el estado del workflow
---

import Tabs from '@theme/Tabs';
import TabItem from '@theme/TabItem';

# Consultas {#queries}

Una consulta hace una pregunta con nombre a una ejecución de workflow y devuelve
la respuesta. No cambia la ejecución y no añade nada a su historial. Usa una
consulta para mostrar el progreso de una ejecución, como la etapa de un pedido.
Usa una [señal](./signals.md) o una [actualización](./updates.md) para cambiar
la ejecución, y [atributos de búsqueda](./search-attributes.md) para encontrar
ejecuciones por un valor.

## Qué hace el Server con una consulta {#what-the-server-does-with-a-query}

Una consulta es `POST /api/workflows/{workflowId}/query/{queryName}` en el
[plano de control](../polyglot/server-api-reference.md#workflow-commands). Se
dirige a la ejecución actual. La forma dirigida a una ejecución,
`/api/workflows/{workflowId}/runs/{runId}/query/{queryName}`, se dirige a
cualquier ejecución conservada, incluida una que se ha cerrado o que continuó
como nueva.

El Server no ejecuta él mismo el código de workflow. El Server:

1. comprueba el nombre y los argumentos contra el contrato de consultas
   registrado en el evento `WorkflowStarted` de la ejecución;
2. coloca una tarea de consulta de corta duración en la cola de tareas de la
   ejecución;
3. espera a que un worker que anuncie soporte de consultas y pueda ejecutar ese
   tipo de workflow reproduzca el historial de la ejecución y llame al manejador;
4. devuelve el resultado del manejador como `result`, con el `workflow_id`, el
   `run_id` y el `query_name`.

Una consulta lee el historial que el Server ya ha confirmado. Una señal o una
actualización que el Server ha aceptado pero que el worker aún no ha aplicado
no forma parte de la respuesta. No se escribe nada en la ejecución, así que una
consulta nunca aparece en el historial y nunca despierta al workflow.

El Server rechaza o hace fallar una consulta cuando:

| Rechazo | Estado y `reason` |
| --- | --- |
| El workflow, o la ejecución indicada, no existe en el namespace. | `404`, `instance_not_found` |
| La ejecución declara consultas, pero no esta. | `404`, `rejected_unknown_query` |
| Los argumentos no coinciden con los parámetros declarados de la consulta. | `422`, `invalid_query_arguments`, con `validation_errors` |
| La retención del historial ha podado el historial de la ejecución. | `409`, `query_history_unavailable` |
| Ningún worker activo de la cola de tareas de la ejecución admite consultas para este workflow. | `409`, `query_worker_unavailable` o `query_worker_incompatible` |
| No quedó libre ningún lugar para otra consulta abierta antes del timeout de la consulta. Un namespace tiene 16 en cada proceso del Server. | `429`, `query_task_queue_full`; consulta la [admisión en colas de tareas](../polyglot/task-queue-admission.md) |
| Ningún worker reclamó la tarea, o el worker no respondió, antes del timeout de la consulta. | `504`, `query_task_not_claimed`, `query_worker_execution_timeout` o `query_worker_timeout` |
| El manejador lanzó o devolvió un error. | `409`, el motivo de fallo del worker, `query_rejected` de forma predeterminada, con su mensaje |

El timeout de la consulta es `DW_QUERY_TASK_TIMEOUT` segundos, 45 de forma
predeterminada. Cuenta desde la petición e incluye la espera de un worker o de un
lugar. Mientras no haya ningún
worker compatible disponible, el Server sigue reintentando hasta el timeout
antes de responder `query_worker_unavailable`. Consulta
[Protocolo de worker y transporte de consultas](../polyglot/server-config-reference.md#worker-protocol-and-query-transport).

## Responder a una consulta {#answer-a-query}

Cada ejemplo responde a una consulta `current-stage` en el workflow
`orders.approval` y la llama desde un cliente.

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

El manejador recibe un `workflow.ReadOnlyContext` con los valores que el
workflow reproducido puso en su contexto. No puede llamar a actividades ni
esperar. Consulta
[Consultas](https://go.durable-workflow.com/sdk/worker/#RegisterQuery) en la
documentación de Go.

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

Un método `#[Query]` se ejecuta en una instancia nueva de la clase, no sobre el
estado del workflow reproducido. Recibe un `QueryContext` con el ID de la
ejecución y el historial confirmado, y calcula su respuesta a partir de ellos.
`Worker::registerQuery()` añade un manejador de consulta sin atributo. Consulta
[Resultados de consulta con valores
binarios](https://php.durable-workflow.com/build/messages/#return-bytes-from-a-query)
en la documentación de PHP.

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

Un método `@workflow.query` se ejecuta sobre la instancia del workflow después
de que el worker reproduzca la ejecución, así que lee los mismos atributos que
el código de workflow. No debe cambiarlos. Consulta
[Señales, consultas y actualizaciones](https://python.durable-workflow.com/guides/messages/)
en la documentación del SDK de Python.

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

Un manejador de `register_query` recibe un `QueryContext` con la entrada de la
ejecución, sus señales confirmadas y su historial. `register_replayed_query`, en
cambio, reproduce el workflow hasta obtener un valor de estado que lee el
manejador. Consulta [Listados de workflows e historial completo de
ejecuciones](https://rust.durable-workflow.com/durable_workflow/guide/operations/index.html#find-runs-and-read-their-history)
en la documentación de Rust.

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

El manejador lee las variables del workflow reproducido y devuelve su respuesta
de forma síncrona. No debe cambiar el estado. Un manejador que falla lanza
`WorkflowQueryFailedError` en el cliente. Consulta
[`ctx.setQueryHandler()`](https://typescript.durable-workflow.com/api/sdk/workflow/WorkflowContext/#setqueryhandler) en la referencia de la API de TypeScript.

</TabItem>
</Tabs>

## Soporte de consultas por SDK {#query-support-by-sdk}

| Operación | Go | PHP | Python | Rust | TypeScript |
| --- | --- | --- | --- | --- | --- |
| El manejador lee el estado del workflow reproducido | Sí, mediante valores de contexto | No; lee el historial confirmado | Sí | Con `register_replayed_query` | Sí |
| El manejador lee el historial confirmado | No | `QueryContext` | No | `QueryContext` | No |
| Consultar una ejecución concreta | `client.SelectRun` | Argumento `runId` | No; solo la ejecución actual | `query_workflow_run` | No; solo la ejecución actual |

## Escribir un manejador de consulta {#write-a-query-handler}

- Mantén el manejador rápido y sin efectos secundarios. Se ejecuta en un worker,
  durante una tarea de corta duración, posiblemente muchas veces.
- Un manejador no puede iniciar actividades, temporizadores ni otras operaciones
  durables, y no se registra nada de lo que hace.
- Devuelve solo lo que necesita quien llama. La respuesta viaja en el
  [sobre de payload](../polyglot/avro-value-protocol.md) como los demás valores.
- Declara la consulta. Cuando la ejecución declara alguna consulta, el Server
  rechaza los nombres que no declara. Cuentan las declaraciones del worker que
  completó la última tarea de workflow de la ejecución. Así, una consulta que añade
  un worker nuevo está disponible en cuanto ese worker completa una tarea de la ejecución.

Una consulta lee la ejecución a través de un worker. Para filtrar o listar
muchas ejecuciones, registra el valor como un
[atributo de búsqueda](./search-attributes.md), y usa
[Estado del workflow](../defining-workflows/workflow-status.md) para el estado
de una ejecución.
