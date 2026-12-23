---
sidebar_position: 3
title: Iniciar un workflow
description: Inicia un workflow desde Go, PHP, Python, Rust o TypeScript, elige su ID y decide qué pasa cuando ese ID ya está en uso.
tags:
  - client
  - workflow-id
keywords:
  - iniciar workflow
  - ID de workflow
  - ID de ejecución
  - inicio duplicado
---

import Tabs from '@theme/Tabs';
import TabItem from '@theme/TabItem';

# Iniciar un workflow {#starting-workflows}

Un cliente pide al Server que inicie un workflow de un tipo determinado en una
cola de tareas. La llamada termina en cuanto el Server lo ha registrado. Todavía
no hace falta que haya un worker en marcha.

## Ejemplo {#start-a-workflow}

Cada ejemplo inicia `orders.process` con el ID `order-1042` y espera el
resultado.

<Tabs groupId="sdk-language">
<TabItem value="go" label="Go" default>

```go
package orders

import (
	"context"
	"os"
	"time"

	dw "go.durable-workflow.com/sdk"
	"go.durable-workflow.com/sdk/client"
)

type Order struct {
	ID     string
	Amount int64
}

var ProcessOrder = dw.Workflow[Order, string]("orders.process")

func StartOrder(ctx context.Context) (string, error) {
	sdk, err := client.New(client.Config{
		Endpoint: os.Getenv("DURABLE_WORKFLOW_SERVER_URL"),
		Token:    os.Getenv("DURABLE_WORKFLOW_AUTH_TOKEN"),
	})
	if err != nil {
		return "", err
	}
	handle, err := client.Start(ctx, sdk, ProcessOrder, client.StartOptions{
		WorkflowID:       "order-1042",
		TaskQueue:        "orders",
		ExecutionTimeout: 24 * time.Hour,
		DuplicatePolicy:  client.DuplicatePolicyUseExisting,
		Memo:             map[string]any{"source": "checkout"},
	}, Order{ID: "1042", Amount: 1999})
	if err != nil {
		return "", err
	}
	return handle.Result(ctx)
}
```

</TabItem>
<TabItem value="php" label="PHP">

```php
<?php

use DurableWorkflow\Client;

$client = new Client(
    baseUri: getenv('DURABLE_WORKFLOW_SERVER_URL'),
    token: getenv('DURABLE_WORKFLOW_AUTH_TOKEN'),
);

$handle = $client->startWorkflow(
    workflowType: 'orders.process',
    workflowId: 'order-1042',
    taskQueue: 'orders',
    input: ['1042', 1999],
    executionTimeoutSeconds: 86400,
    duplicatePolicy: 'use-existing',
    memo: ['source' => 'checkout'],
);

$receipt = $handle->result(timeoutSeconds: 60);
```

</TabItem>
<TabItem value="python" label="Python">

```python
import asyncio
import os

from durable_workflow import Client


async def main():
    async with Client(
        os.environ["DURABLE_WORKFLOW_SERVER_URL"],
        token=os.environ["DURABLE_WORKFLOW_AUTH_TOKEN"],
    ) as client:
        handle = await client.start_workflow(
            workflow_type="orders.process",
            task_queue="orders",
            workflow_id="order-1042",
            input=["1042", 1999],
            execution_timeout_seconds=86400,
            duplicate_policy="use-existing",
            memo={"source": "checkout"},
        )
        receipt = await handle.result(timeout=60.0)
        print(receipt)


asyncio.run(main())
```

</TabItem>
<TabItem value="rust" label="Rust">

```rust
use durable_workflow::{
    json, Client, OpenRunPolicy, SearchAttributeUpdate, WorkflowResultOptions, WorkflowStartOptions,
};

#[tokio::main]
async fn main() -> Result<(), Box<dyn std::error::Error>> {
    let client = Client::builder(std::env::var("DURABLE_WORKFLOW_SERVER_URL")?)
        .token(std::env::var("DURABLE_WORKFLOW_AUTH_TOKEN").ok())
        .build()?;

    let receipt = client
        .start_workflow_with_duplicate_policy(
            "orders.process",
            "orders",
            "order-1042",
            WorkflowStartOptions::new()
                .execution_timeout_seconds(86_400)
                .memo("source", "checkout")
                .search_attributes(SearchAttributeUpdate::new().keyword("CustomerTier", "gold")?),
            OpenRunPolicy::UseExisting,
            json!(["1042", 1999]),
        )
        .await?;
    let result = receipt.workflow.result(WorkflowResultOptions::default()).await?;
    println!("{:?} {result}", receipt.outcome);
    Ok(())
}
```

</TabItem>
<TabItem value="typescript" label="TypeScript">

```ts title="start.ts"
import { Client } from '@durable-workflow/sdk/client';

const client = new Client({
  endpoint: process.env.DURABLE_WORKFLOW_SERVER_URL ?? 'http://localhost:8080',
  token: process.env.DURABLE_WORKFLOW_AUTH_TOKEN,
});

const handle = await client.start('orders.process', {
  workflowId: 'order-1042',
  taskQueue: 'orders',
  args: ['1042', 1999],
  executionTimeoutSeconds: 86_400,
  duplicatePolicy: 'use-existing',
  memo: { source: 'checkout' },
});
console.log(handle.startOutcome, await handle.result());
```

</TabItem>
</Tabs>

Los cinco SDK aceptan un [memo](../features/memo.md), [atributos de
búsqueda](../features/search-attributes.md) y [límites de
tiempo](../features/timeouts.md) para todo el workflow. Para iniciar un workflow
y enviarle una señal en una sola llamada, consulta
[Señales](../features/signals.md#signal-with-start).

## Elegir un ID de workflow {#choosing-a-caller-supplied-id}

Pon al ID el nombre de aquello de lo que trata el workflow, como `order-1042`.
Cuando tu programa no sepa si un inicio llegó, puede enviar otra vez el mismo
inicio sin que aparezca un segundo workflow.

- Un ID tiene de 1 a 128 caracteres: letras ASCII, dígitos, `.`, `_`, `-` y `:`.
- Es único en todo el Server, no solo en tu namespace. Si varias aplicaciones
  comparten un Server, ponle un prefijo.
- No es secreto. Aparece en Waterline, en direcciones, logs y exportaciones. No
  pongas en él nombres, direcciones de correo ni tokens.

## Cuando el ID ya está en uso {#duplicate-policy}

| Política de duplicados | Hay un workflow abierto con este ID | Ya ha terminado |
| --- | --- | --- |
| `fail` (predeterminada) | El inicio se rechaza. | El inicio se rechaza. |
| `use-existing` | Recibes el workflow abierto. Tu nueva entrada se ignora. | El inicio se rechaza. |

Un ID de workflow no vuelve a quedar libre cuando el workflow ha terminado. Usa
uno nuevo, como `order-1042-retry`.

El rechazo dice `instance_already_started`. En Python es la excepción
`WorkflowAlreadyStarted`. Los demás SDK comunican el motivo del Server en su
error habitual.

## ID de workflow e ID de ejecución {#instance-ids-and-run-ids}

El ID de workflow no cambia durante toda la vida de un workflow. Un workflow
puede tener varias ejecuciones, una tras otra, porque
[continue-as-new](../features/continue-as-new.md) termina una ejecución e inicia
la siguiente. El Server da a cada ejecución su propio ID.

Las señales, consultas, actualizaciones y cancelaciones van a la ejecución más
reciente cuando indicas solo el ID de workflow. Casi siempre es lo que quieres.
Usa un ID de ejecución para ver una ejecución concreta.

Un workflow y sus actividades pueden leer los dos:

| SDK | En un workflow | En una actividad |
| --- | --- | --- |
| Go | `ctx.WorkflowID()`, `ctx.RunID()` | `worker.ActivityInfoFromContext(ctx)` `.WorkflowID`, `.RunID` |
| PHP | `$context->workflowId`, `$context->runId` | `$context->workflowId`, `$context->runId` |
| Python | `ctx.workflow_id`, `ctx.run_id` | `activity.context().info` `.workflow_id`, `.run_id` |
| Rust | `ctx.workflow_identity()?` `.workflow_id`, `.run_id` | `ctx.workflow_id()`, `ctx.run_id()` |
| TypeScript | `ctx.workflowId`, `ctx.runId` | `ctx.info.workflowId`, `ctx.info.runId` |

## Otros rechazos {#what-the-server-records-and-refuses}

| Motivo | Qué hacer |
| --- | --- |
| `workflow_id_reserved_in_namespace` | Otro namespace usa el ID. Elige otro. |
| `task_queue_draining` | Todos los workers de la cola están a punto de detenerse. Arranca un worker nuevo o inténtalo más tarde. |
| `payload_too_large` | Pasa un ID o un enlace en lugar de los datos. Consulta [Pasar datos](./passing-data.md). |
| Estado `422` | La respuesta indica el campo incorrecto. |
