---
sidebar_position: 11
title: Memo
description: Adjunta a una ejecución de workflow en el Durable Workflow Server un memo de valores no indexados, fíjalo al iniciar o desde el código de workflow y vuelve a leerlo, en Go, PHP, Python, Rust y TypeScript.
tags:
  - visibility
  - memo
keywords:
  - memo de workflow
  - metadatos de workflow
  - upsert de memo
---

import Tabs from '@theme/Tabs';
import TabItem from '@theme/TabItem';

# Memo {#memo}

Un memo es un mapa de valores adjunto a una ejecución de workflow. El Server lo
guarda y lo devuelve cuando describes el workflow, pero no lo indexa. Usa un
memo para el contexto que leen las personas y las herramientas, como el origen
de un pedido o su etapa actual. Usa
[atributos de búsqueda](./search-attributes.md) para los valores por los que
filtras los listados de workflows.

Los valores del memo son visibles para cualquiera que pueda describir workflows
en el namespace, igual que los atributos de búsqueda. No pongas en ellos
secretos ni tokens. Tampoco bases las decisiones del workflow en valores del
memo; pasa esos datos como entrada o léelos en una actividad.

## Qué registra y qué rechaza el Server {#what-the-server-records-and-refuses}

Un cliente puede pasar un memo con la petición de inicio. El código de workflow
lo cambia con un comando de upsert, que el worker envía con los demás comandos
de la tarea. El Server fusiona cada upsert con el memo de la ejecución:

- Una clave con un valor fija esa clave.
- Una clave con `null` la elimina.
- Las claves que el upsert no nombra se quedan como estaban.

Cada upsert registra un evento `MemoUpserted` con las entradas que cambió. El
replay lee el evento registrado y no vuelve a enviar nada. Describir el workflow
devuelve el mapa fusionado como `memo`. Un valor del memo puede ser cualquier
valor de payload, incluidos mapas y listas anidados.

El Server comprueba el memo que dejaría la escritura en la ejecución antes de
escribir nada:

| Regla | Rechazo |
| --- | --- |
| Las claves tienen de 1 a 64 caracteres de letras, dígitos, `_`, `.`, `:` o `-`, y no son un número como `42`. La regla se aplica a las claves de nivel superior. | `422`, `workflow_memo_validation_failed` |
| Como máximo 100 claves, cada valor de hasta 10.240 bytes una vez codificado y 65.536 bytes en total. | `422`, `workflow_memo_validation_failed` |
| El mapa codificado no supera el límite `memo_size` del Server. | `422`, `structural_limit_exceeded`, `limit_kind: "memo_size"` |

Un inicio rechazado no escribe nada. Un upsert rechazado hace que el Server
rechace la finalización de la tarea de workflow que lo lleva, así que no se
registra ninguno de los comandos de esa tarea y la ejecución se queda donde
estaba hasta que un worker envía una finalización válida. Consulta
[Tamaño del memo](../constraints/structural-limits.md#memo-size).

Cuando una ejecución continúa como nueva, la nueva ejecución empieza con el memo
de la ejecución anterior. Un workflow hijo empieza con el memo y los atributos
de búsqueda de su padre, y un reintento de un hijo los conserva. Consulta
[Atributos de búsqueda y memo](./child-workflows.md#child-metadata-inheritance).

## Fijar y leer un memo {#set-and-read-a-memo}

Cada ejemplo inicia `orders.process` con un memo `source` cuando el SDK lo
permite, cambia el memo desde el código de workflow alrededor de un cobro y
vuelve a leerlo.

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
	lines := []map[string]any{{"sku": "sku-1", "quantity": 2}}
	if err := workflow.UpsertMemo(ctx, map[string]any{"stage": "charging", "lines": lines}); err != nil {
		return "", err
	}
	receipt, err := workflow.CallActivity(ctx, Charge, order)
	if err != nil {
		return "", err
	}
	// A nil value removes the key; other keys stay as they are.
	if err := workflow.UpsertMemo(ctx, map[string]any{"stage": "charged", "lines": nil}); err != nil {
		return "", err
	}
	return receipt, nil
}

func StartOrder(ctx context.Context, sdk *client.Client) error {
	handle, err := client.Start(ctx, sdk, ProcessOrder, client.StartOptions{
		WorkflowID: "order-1042",
		TaskQueue:  "orders",
		Memo:       map[string]any{"source": "checkout"},
	}, Order{ID: "1042"})
	if err != nil {
		return err
	}
	description, err := handle.Describe(ctx)
	if err != nil {
		return err
	}
	fmt.Println(description.Memo())
	return nil
}
```

`client.StartOptions.Memo` fija el memo al iniciar, y una programación creada
con `client.ScheduleOptions.Memo` copia su memo en cada ejecución que inicia.
`workflow.UpsertMemo` se une a la finalización de la tarea de workflow, y el
replay falla con `memo_update_mismatch` cuando el código hace upsert de un memo
distinto. `description.Memo()` devuelve el memo fusionado. Consulta [Memo y
atributos de búsqueda](https://go.durable-workflow.com/sdk/workflow/#UpsertMemo)
en la documentación de Go.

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
        $context->upsertMemo(['stage' => 'charging', 'lines' => [['sku' => 'sku-1', 'quantity' => 2]]]);
        $receipt = $context->activity('orders.charge', [$orderId]);
        // A null value removes the key; other keys stay as they are.
        $context->upsertMemo(['stage' => 'charged', 'lines' => null]);

        return $receipt;
    }
}

$client = new Client(
    baseUri: getenv('DURABLE_WORKFLOW_SERVER_URL'),
    token: getenv('DURABLE_WORKFLOW_AUTH_TOKEN'),
);

$client->startWorkflow(
    workflowType: 'orders.process',
    workflowId: 'order-1042',
    taskQueue: 'orders',
    input: ['1042'],
    memo: ['source' => 'checkout'],
);
$memo = $client->describeWorkflow('order-1042')->memo;
```

`describeWorkflow()` devuelve el memo fusionado. Consulta [Qué puede hacer el cliente](https://php.durable-workflow.com/getting-started/client-setup/#what-the-client-can-do)
en la documentación de PHP.

</TabItem>
<TabItem value="python" label="Python">

```python
from durable_workflow import Client, workflow


@workflow.defn(name="orders.process")
class OrderProcess:
    def run(self, ctx: workflow.WorkflowContext, order_id: str):
        yield ctx.upsert_memo({"stage": "charging", "lines": [{"sku": "sku-1", "quantity": 2}]})
        receipt = yield ctx.schedule_activity("orders.charge", [order_id])
        # A None value removes the key; other keys stay as they are.
        yield ctx.upsert_memo({"stage": "charged", "lines": None})
        return receipt


async def main(client: Client) -> None:
    await client.start_workflow(
        workflow_type="orders.process",
        task_queue="orders",
        workflow_id="order-1042",
        input=["1042"],
        memo={"source": "checkout"},
    )
    description = await client.describe_workflow("order-1042")
    print(description.memo)
```

`ctx.upsert_memo()` es un comando que el código de workflow produce con
`yield`. Consulta
[Señales, consultas y actualizaciones](../polyglot/python.md#signals-queries-and-updates)
en la guía del SDK de Python para los demás comandos de workflow.

</TabItem>
<TabItem value="rust" label="Rust">

```rust
use durable_workflow::{json, Client, Worker};

fn register(worker: &mut Worker) {
    worker.register_workflow("orders.process", |ctx, input| async move {
        ctx.upsert_memo(json!({"stage": "charging", "lines": [{"sku": "sku-1", "quantity": 2}]}))?;
        let receipt = ctx.activity("orders.charge", input).await?;
        // A null value removes the key; other keys stay as they are.
        ctx.upsert_memo(json!({"stage": "charged", "lines": null}))?;
        Ok(receipt)
    });
}

async fn read_memo(client: &Client) -> durable_workflow::Result<()> {
    let description = client.describe_workflow("order-1042").await?;
    println!("{:?}", description.raw.get("memo"));
    Ok(())
}
```

`WorkflowStartOptions::memo(key, value)` fija una entrada del memo al iniciar,
mediante `start_workflow_with_options` o signal-with-start. La descripción del
workflow lleva el memo en sus campos sin procesar. Consulta [Listados de
workflows e historial completo de
ejecuciones](https://rust.durable-workflow.com/durable_workflow/guide/operations/index.html#find-runs-and-read-their-history)
en la documentación de Rust.

</TabItem>
<TabItem value="typescript" label="TypeScript">

```ts title="memo.ts"
import { Client } from '@durable-workflow/sdk/client';
import { defineActivity, defineWorkflow } from '@durable-workflow/sdk/workflow';

export const charge = defineActivity<[orderId: string], string>('orders.charge');

export const processOrder = defineWorkflow('orders.process', async (ctx, orderId: string) => {
  ctx.upsertMemo({ stage: 'charging', lines: [{ sku: 'sku-1', quantity: 2 }] });
  const receipt = await ctx.activity(charge, orderId);
  // A null value removes the key; other keys stay as they are.
  ctx.upsertMemo({ stage: 'charged', lines: null });
  return receipt;
});

const client = new Client({
  endpoint: process.env.DURABLE_WORKFLOW_SERVER_URL ?? 'http://localhost:8080',
  token: process.env.DURABLE_WORKFLOW_AUTH_TOKEN,
});
const handle = await client.start(processOrder, {
  workflowId: 'order-1042',
  taskQueue: 'orders',
  args: ['1042'],
  memo: { source: 'checkout' },
});
console.log((await handle.describe()).raw['memo']);
```

La descripción del workflow lleva el memo en sus campos sin procesar. Consulta
[Efectos secundarios, versionado y metadatos](../polyglot/typescript.md#versioning)
en la guía del SDK de TypeScript.

</TabItem>
</Tabs>

## Soporte del memo por SDK {#memo-support-by-sdk}

| Operación | Go | PHP | Python | Rust | TypeScript |
| --- | --- | --- | --- | --- | --- |
| Fijar al iniciar | Sí | Sí | Sí | Sí | Sí |
| Upsert desde el código de workflow | Sí | Sí | Sí | Sí | Sí |
| Leer de la descripción | `Memo()` | `memo` | `memo` | Campos sin procesar | Campos sin procesar |

## Memo y atributos de búsqueda {#memo-vs-search-attributes}

| | Memo | Atributos de búsqueda |
| --- | --- | --- |
| Valores | Cualquier valor de payload, incluidos mapas anidados | Escalares tipados y listas de keywords |
| Indexados para filtros de listado | No | Sí, cuando están registrados |
| Límites | 100 claves, 10.240 bytes por valor, 65.536 bytes en total | 100 atributos, 65.536 bytes en total |
| Historial | `MemoUpserted` por upsert | `SearchAttributesUpserted` por upsert |

Cada upsert añade un evento de historial, así que hacer upserts en un bucle hace
crecer el historial. Haz upsert cuando cambie un valor, no en cada iteración.
