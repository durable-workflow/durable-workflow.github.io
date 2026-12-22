---
sidebar_position: 3
title: Iniciar workflows
description: Inicia un workflow en el Durable Workflow Server desde el cliente de Go, PHP, Python, Rust o TypeScript, con un ID de workflow, una cola de tareas, argumentos, una política de duplicados, memo, atributos de búsqueda y timeouts.
tags:
  - authoring
  - workflow-start
  - visibility
keywords:
  - iniciar workflow
  - política de duplicados de workflow
  - opciones de inicio de durable workflow
---

import Tabs from '@theme/Tabs';
import TabItem from '@theme/TabItem';

# Iniciar workflows {#starting-workflows}

Un cliente inicia un workflow pidiendo al Server que cree una ejecución de un
tipo de workflow registrado en una cola de tareas. El inicio responde en cuanto
el Server ha registrado la ejecución. No espera a ningún worker. Cualquier
worker que sondee la cola y registre el tipo ejecuta el workflow.

## Qué registra y qué rechaza el Server {#what-the-server-records-and-refuses}

Un inicio es `POST /api/workflows` en el
[plano de control](../polyglot/server-api-reference.md#workflow-control-plane).
Cuando se acepta, el Server, en una sola transacción:

- reserva el ID de workflow en el namespace, o genera uno cuando la petición no
  indica ninguno;
- crea la primera ejecución con un ID de ejecución nuevo y el estado `pending`;
- registra el comando de inicio y los eventos de historial `StartAccepted` y
  `WorkflowStarted`, con el tipo, la cola de tareas, los argumentos
  codificados, el memo, los atributos de búsqueda y los plazos;
- crea la primera tarea de workflow en la cola de tareas.

La respuesta lleva `workflow_id`, `run_id` y un `outcome`: `started_new`, o
`returned_existing_active` cuando la política de duplicados devolvió una
ejecución que ya estaba abierta.

El Server rechaza un inicio y no crea ninguna ejecución cuando:

| Rechazo | Estado y `reason` |
| --- | --- |
| El ID de workflow ya está en uso y la [política de duplicados](#duplicate-policy) rechaza el inicio. | `409`, `instance_already_started`. El rechazo también se registra como un evento `StartRejected` en la ejecución existente. |
| El ID de workflow está reservado en otro namespace. | `409`, `workflow_id_reserved_in_namespace` |
| Todos los workers activos de la cola de tareas están en drenaje. | `409`, `task_queue_draining` |
| Un campo no es válido, por ejemplo un ID de workflow que incumple las [reglas de ID](./workflow-id.md#user-defined-instance-ids), una política de duplicados desconocida o un valor de atributo de búsqueda que no coincide con su tipo registrado. | `422` con los campos que fallan |
| El cuerpo de la petición supera el límite de payload. | `413`, `payload_too_large` |

## Política de duplicados {#duplicate-policy}

`duplicate_policy` decide qué ocurre cuando el ID de workflow ya está en uso.
Ambas políticas crean una ejecución cuando el ID no está en uso.

| Política | El ID tiene una ejecución abierta | La ejecución del ID se ha cerrado |
| --- | --- | --- |
| `fail` (predeterminada) | Rechaza el inicio. | Rechaza el inicio. |
| `use-existing` | Devuelve la ejecución abierta sin iniciar otra. Sus argumentos originales siguen vigentes. | Rechaza el inicio. |

Ninguna política reabre una ejecución cerrada ni sustituye una ejecución. Usa
un ID de workflow nuevo para una ejecución nueva.

El Server registra cada uno de estos inicios en la ejecución existente: uno
rechazado, como
[`StartRejected`](../polyglot/history-events.md#startrejected), y uno al que
`use-existing` responde con la ejecución abierta, como un segundo
[`StartAccepted`](../polyglot/history-events.md#startaccepted). Ninguno de los
dos da a la ejecución una tarea de workflow.

:::note SDK de TypeScript anterior a la 0.4.6

Actualiza a la versión 0.4.7 o posterior. Hasta la 0.4.5 inclusive, un inicio
rechazado detiene la ejecución abierta: sus tareas de workflow fallan a partir
de ese momento. Hasta que actualices, usa `use-existing`, que no rechaza el
inicio mientras la ejecución está abierta.

Tras la actualización, las ejecuciones que se detuvieron mientras esperaban
continúan por sí solas. Las que tenían una tarea de workflow en curso cuando se
rechazó el inicio necesitan además `handle.repair()`.

:::

## Iniciar un workflow {#start-a-workflow}

Cada ejemplo inicia `orders.process` con el ID de workflow `order-1042` en la
cola de tareas `orders` y después espera el resultado.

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

`client.StartOptions` también acepta `RunTimeout` y `SearchAttributes`, y
`handle.StartOutcome` indica si el inicio creó una ejecución o devolvió una
abierta. Un inicio rechazado devuelve un `*client.Error` cuyo `Code` es la
`reason` del Server. `sdk.StartNamed` inicia
un workflow por nombre con argumentos posicionales. Consulta
[Opciones de inicio](../polyglot/go.md#start-options) en la guía del SDK de Go.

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

`startWorkflow()` también acepta `runTimeoutSeconds` y `searchAttributes`. Un
inicio rechazado lanza una `ServerException` cuyo `reason` es la razón del
Server. Consulta [Iniciar e inspeccionar un workflow](../polyglot/php.md#start-and-inspect-a-workflow).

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

`start_workflow()` también acepta `run_timeout_seconds` y `search_attributes`.
Un inicio duplicado rechazado lanza `WorkflowAlreadyStarted`. Consulta
[Operaciones de workflow](../polyglot/python.md#workflow-operations).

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

`Client::start_workflow` inicia con la política `fail` predeterminada del
Server, y `start_workflow_with_options` añade los timeouts de ejecución y de
run, el memo y los atributos de búsqueda. Un borrado de atributo de búsqueda se
rechaza antes de enviar el inicio. Un inicio rechazado devuelve `Error::Http` con el estado `409`. Consulta
[Iniciar con timeouts de workflow aplicados por el servidor](../polyglot/rust.md#start-with-server-enforced-workflow-timeouts).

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

`client.start()` acepta una referencia de `defineWorkflow` o un nombre de tipo,
y también `runTimeoutSeconds`, `businessKey` y `searchAttributes`. Un inicio
rechazado lanza un `ServerError` cuyo `reason` es la razón del Server. Consulta
[Iniciar un workflow con el cliente](../polyglot/typescript.md#client).

</TabItem>
</Tabs>

## Opciones de inicio por SDK {#start-options-by-sdk}

| Campo de inicio | Go | PHP | Python | Rust | TypeScript |
| --- | --- | --- | --- | --- | --- |
| `workflow_id`, `task_queue`, argumentos | Sí | Sí | Sí | Sí | Sí |
| `duplicate_policy` | Sí | Sí | Sí | Sí | Sí |
| `execution_timeout_seconds`, `run_timeout_seconds` | Sí | Sí | Sí | Sí | Sí |
| `memo` | Sí | Sí | Sí | Sí | Sí |
| `search_attributes` | Sí | Sí | Sí | Sí | Sí |
| `business_key` | No | No | No | No | Sí |

Todos los clientes de SDK exigen un ID de workflow. Quien llame directamente por
HTTP puede omitirlo y leer el ID generado en la respuesta. Consulta
[ID de workflow](./workflow-id.md) para saber cómo elegir uno,
[Pasar datos](./passing-data.md) para los argumentos, y
[Timeouts](../features/timeouts.md), [Memo](../features/memo.md) y
[Atributos de búsqueda](../features/search-attributes.md) para esos campos.

Para iniciar un workflow y entregarle una señal en una sola petición, usa
signal-with-start; consulta [Señales](../features/signals.md).
