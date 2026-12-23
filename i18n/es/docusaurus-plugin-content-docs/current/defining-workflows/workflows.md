---
sidebar_position: 1
title: Workflows
description: Define un tipo de workflow en el SDK de Go, PHP, Python, Rust o TypeScript, regístralo en un worker y mantén su código seguro ante el replay para el Durable Workflow Server.
tags:
  - authoring
  - workflows
  - determinism
keywords:
  - definición de workflow de durable workflow
  - nombre de tipo de workflow
  - código determinista de workflow
---

import Tabs from '@theme/Tabs';
import TabItem from '@theme/TabItem';

# Workflows {#workflows}

Un workflow es código de orquestación durable. Lo escribes con cualquiera de los
SDK de Go, PHP, Python, Rust o TypeScript y lo ejecutas en tu propio worker. El
Server autoalojado nunca ejecuta código de workflow. Almacena el historial de
cada ejecución, entrega las tareas de workflow a los workers que sondean la cola
de tareas de la ejecución y registra los comandos que esos workers devuelven.

## Qué registra el Server {#what-the-server-records}

- **Un nombre de tipo.** Cada workflow se registra e inicia con un nombre de
  tipo en forma de cadena de 1 a 255 bytes, como `orders.process`. El historial
  almacena este nombre, nunca una ruta de clase, función o módulo. Por eso, un
  workflow escrito en un SDK puede iniciarse, o llamarse como hijo, desde
  cualquier otro SDK con el mismo nombre.
- **El historial de una ejecución.** Al iniciar un workflow se registra un
  evento `WorkflowStarted` con el tipo, la cola de tareas y la entrada
  codificada, y se crea la primera tarea de workflow. Cada tarea de workflow que
  el worker completa añade los comandos que devolvió, como programar una
  actividad o iniciar un temporizador, como eventos tipados del historial.
- **Tareas de workflow, no código de workflow.** Una tarea de workflow lleva el
  historial de la ejecución. El worker hace el replay de la función de workflow
  contra ese historial hasta su siguiente llamada durable y después devuelve los
  comandos nuevos. Cuando una actividad termina o un temporizador vence, el
  Server crea la siguiente tarea de workflow, y cualquier worker de la cola que
  registre el tipo puede tomarla.

El Server rechaza una finalización de tarea de workflow que incumpla sus reglas,
por ejemplo una demasiado grande o que superaría un
[límite estructural](../constraints/structural-limits.md). Una finalización
rechazada no registra nada.

## Definir y registrar un workflow {#define-and-register}

Cada ejemplo define un workflow `orders.process` que llama a una actividad
`orders.charge` y después registra ambos en un worker que sondea la cola de
tareas `orders`. El worker se conecta al Server con las
[variables de entorno compartidas](../polyglot/sdk-environment.md).

<Tabs groupId="sdk-language">
<TabItem value="go" label="Go" default>

Un workflow de Go es una función que recibe un `workflow.Context` y una
estructura de entrada. Una referencia tipada vincula el nombre de transporte con
los tipos de Go.

```go
package orders

import (
	"context"
	"os"

	dw "go.durable-workflow.com/sdk"
	"go.durable-workflow.com/sdk/worker"
	"go.durable-workflow.com/sdk/workflow"
)

type Order struct {
	ID     string
	Amount int64
}

var (
	ProcessOrder = dw.Workflow[Order, string]("orders.process")
	Charge       = dw.Activity[Order, string]("orders.charge")
)

func processOrder(ctx workflow.Context, order Order) (string, error) {
	return workflow.CallActivity(ctx, Charge, order)
}

func charge(_ context.Context, order Order) (string, error) {
	return "receipt-" + order.ID, nil
}

func Run(ctx context.Context) error {
	var registry worker.Registry
	if err := worker.RegisterWorkflow(&registry, ProcessOrder, processOrder); err != nil {
		return err
	}
	if err := worker.RegisterActivity(&registry, Charge, charge); err != nil {
		return err
	}
	w := worker.New(&registry, worker.Config{
		Endpoint:  os.Getenv("DURABLE_WORKFLOW_SERVER_URL"),
		Token:     os.Getenv("DURABLE_WORKFLOW_AUTH_TOKEN"),
		TaskQueue: "orders",
	})
	return w.Run(ctx)
}
```

Consulta [Workflows](https://go.durable-workflow.com/sdk/workflow/) en la documentación
de Go.

</TabItem>
<TabItem value="php" label="PHP">

Un workflow de PHP es un método marcado con `#[Workflow]`. Su primer parámetro
es el `WorkflowContext`; los parámetros restantes reciben los argumentos del
workflow en orden.

```php
<?php

use DurableWorkflow\Attribute\Activity;
use DurableWorkflow\Attribute\Workflow;
use DurableWorkflow\Client;
use DurableWorkflow\Worker;
use DurableWorkflow\Worker\ActivityContext;
use DurableWorkflow\Worker\WorkflowContext;

final class OrderWorkflow
{
    #[Workflow('orders.process')]
    public function run(WorkflowContext $context, string $orderId, int $amount): string
    {
        return $context->activity('orders.charge', [$orderId, $amount]);
    }
}

final class OrderActivities
{
    #[Activity('orders.charge')]
    public function charge(ActivityContext $context, string $orderId, int $amount): string
    {
        return "receipt-{$orderId}";
    }
}

$client = new Client(
    baseUri: getenv('DURABLE_WORKFLOW_SERVER_URL'),
    token: getenv('DURABLE_WORKFLOW_AUTH_TOKEN'),
);

Worker::create($client, 'orders')
    ->register(OrderWorkflow::class, OrderActivities::class)
    ->run();
```

`Worker::registerWorkflow()` y `registerActivity()` registran en su lugar un
callable con un nombre de tipo. Consulta la documentación
de PHP para [Laravel](https://php.durable-workflow.com/frameworks/laravel/#choose-an-explicit-list-of-classes) y [Symfony](https://php.durable-workflow.com/frameworks/symfony/).

</TabItem>
<TabItem value="python" label="Python">

Un workflow de Python es una clase decorada con `@workflow.defn`. Su método
`run` es un generador: hace `yield` de cada comando durable y recibe el
resultado del comando.

```python
import asyncio
import os

from durable_workflow import Client, Worker, activity, workflow


@workflow.defn(name="orders.process")
class OrderWorkflow:
    def run(self, ctx, order_id, amount):
        return (yield ctx.schedule_activity("orders.charge", [order_id, amount]))


@activity.defn(name="orders.charge")
async def charge(order_id: str, amount: int) -> str:
    return f"receipt-{order_id}"


async def main():
    async with Client(
        os.environ["DURABLE_WORKFLOW_SERVER_URL"],
        token=os.environ["DURABLE_WORKFLOW_AUTH_TOKEN"],
    ) as client:
        worker = Worker(
            client,
            task_queue="orders",
            workflows=[OrderWorkflow],
            activities=[charge],
        )
        await worker.run()


asyncio.run(main())
```

`async def run` no está soportado. Consulta
[Definir workflows](https://python.durable-workflow.com/guides/workflows/) en la documentación del
SDK de Python.

</TabItem>
<TabItem value="rust" label="Rust">

Un workflow de Rust es un closure asíncrono registrado con su nombre de tipo.
Recibe un `WorkflowContext` y los argumentos del workflow como un array JSON.

```rust
use durable_workflow::{json, Client, Worker};

#[tokio::main]
async fn main() -> Result<(), Box<dyn std::error::Error>> {
    let client = Client::builder(std::env::var("DURABLE_WORKFLOW_SERVER_URL")?)
        .token(std::env::var("DURABLE_WORKFLOW_AUTH_TOKEN").ok())
        .build()?;
    let mut worker = Worker::new(client, "orders");

    worker.register_workflow("orders.process", |ctx, input| async move {
        ctx.activity("orders.charge", input).await
    });
    worker.register_activity("orders.charge", |_ctx, arguments| async move {
        let order_id = arguments.get(0).and_then(|value| value.as_str()).unwrap_or_default();
        Ok(json!(format!("receipt-{order_id}")))
    });

    worker.run().await?;
    Ok(())
}
```

`Worker::register_typed_workflow` y `register_typed_activity_args` decodifican
los argumentos en tipos de Rust. Consulta la [documentación de
Rust](https://rust.durable-workflow.com/durable_workflow/guide/activities/index.html#more-than-one-argument).

</TabItem>
<TabItem value="typescript" label="TypeScript">

Un workflow de TypeScript es una función `async` que recibe un
`WorkflowContext` y los argumentos del workflow. `defineWorkflow` le asigna un
nombre de transporte.

```ts title="workflows.ts"
import { defineActivity, defineWorkflow } from '@durable-workflow/sdk/workflow';

export const charge = defineActivity<[orderId: string, amount: number], string>('orders.charge');

export const processOrder = defineWorkflow('orders.process', async (ctx, orderId: string, amount: number) => {
  return ctx.activity(charge, orderId, amount);
});
```

```ts title="worker.ts"
import { implementActivity, Worker } from '@durable-workflow/sdk/worker';
import { charge, processOrder } from './workflows.ts';

const worker = new Worker({
  endpoint: process.env.DURABLE_WORKFLOW_SERVER_URL ?? 'http://localhost:8080',
  token: process.env.DURABLE_WORKFLOW_AUTH_TOKEN,
  taskQueue: 'orders',
  workflows: [processOrder],
  activities: [implementActivity(charge, (_ctx, orderId, _amount) => `receipt-${orderId}`)],
});

await worker.run();
```

Consulta [Definir workflows y actividades](../polyglot/typescript.md#define) en
la guía del SDK de TypeScript.

</TabItem>
</Tabs>

Un worker registra los nombres de tipo que atiende cuando arranca. Una ejecución
espera en su cola de tareas hasta que un worker que registra su tipo sondea esa
cola.

## Mantener el código de workflow seguro ante el replay {#replay-safe}

El worker hace el replay de un workflow desde el inicio de su historial en cada
tarea de workflow, y cualquier worker puede tomar la siguiente tarea. Por eso,
el código de workflow debe hacer las mismas llamadas durables en el mismo orden
cada vez que ve el mismo historial:

- Llama a sistemas externos desde [actividades](./activities.md), no desde el
  workflow.
- Espera con los temporizadores durables y las esperas de condición del SDK, no
  con el sleep del lenguaje.
- Lee la hora, los valores aleatorios y los ID mediante los helpers seguros ante
  el replay del SDK o un [efecto secundario](../features/side-effects.md).

[Restricciones de workflows](../constraints/workflow-constraints.md) enumera las
reglas y los helpers de cada SDK, y [Cómo funciona](../how-it-works.md) muestra
una ejecución de principio a fin.

Si ejecutas workflows con la biblioteca Laravel integrada, consulta [Migrar
desde el paquete de Laravel](/docs/laravel-adoption/).
