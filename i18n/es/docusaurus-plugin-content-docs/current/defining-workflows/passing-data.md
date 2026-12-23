---
sidebar_position: 4
title: Pasar datos
description: Pasa argumentos a workflows y actividades y lee los resultados, con el formato de payload Avro compartido, su límite de tamaño y lo que debe quedar fuera del historial.
tags:
  - authoring
  - payloads
keywords:
  - argumentos de workflow
  - argumentos de actividad
  - payload de durable workflow
---

import Tabs from '@theme/Tabs';
import TabItem from '@theme/TabItem';

# Pasar datos {#passing-data}

Los workflows y las actividades reciben argumentos y devuelven resultados. Cada
valor que pasa por el Server, como los argumentos de inicio, los argumentos y
resultados de actividades, las señales, las consultas y las actualizaciones, es
un payload: el SDK lo codifica, el Server lo almacena en el historial y otro
worker, en cualquier lenguaje, lo decodifica.

## Qué almacena el Server {#what-the-server-stores}

- **Un único formato de payload.** Un payload es un sobre
  `{"codec": "avro", "blob": "..."}` alrededor de un valor del
  [esquema Avro Value](../polyglot/avro-value-protocol.md) compartido. El
  esquema tiene null, booleano, entero de 64 bits, double, bytes, cadena, lista
  y mapa con claves de cadena. Mantiene `7` distinto de `7.0` y el texto
  distinto de los bytes en todos los SDK. El Server rechaza cualquier otro códec
  con `unsupported_payload_codec`.
- **Los argumentos son posicionales.** Los argumentos de inicio y los de
  actividad son una sola lista codificada. Cada elemento se pasa al workflow o a
  la actividad como un argumento, en orden. Un resultado es un único valor.
- **Sin objetos del lenguaje.** Los payloads nunca llevan objetos PHP
  serializados, pickles de Python, structs de Go ni instancias de clases de
  JavaScript. Cada SDK traduce sus propios tipos a los tipos de valor
  compartidos y viceversa.
- **Se registra una vez.** Un valor se escribe en el historial cuando se
  produce por primera vez. El replay lo vuelve a leer del historial; nunca se lo
  pide de nuevo a quien lo produjo.

El Server limita el tamaño de un payload a 2 MiB de forma predeterminada
(`DW_V2_LIMIT_PAYLOAD_SIZE_BYTES`) y el tamaño de una petición a
`DW_MAX_PAYLOAD_BYTES`. Consulta [Tamaño de payload](../constraints/structural-limits.md#payload-size).

## Pasar argumentos y leer el resultado {#pass-arguments-and-read-the-result}

Cada ejemplo pasa un ID de pedido y un ID de cliente al workflow, los reenvía a
una actividad y lee el resultado del workflow desde el cliente.

<Tabs groupId="sdk-language">
<TabItem value="go" label="Go" default>

Un workflow o una actividad de Go recibe una estructura de entrada, que viaja
como un único argumento de tipo mapa con las claves de sus etiquetas `json`.

```go
package orders

import (
	"context"

	dw "go.durable-workflow.com/sdk"
	"go.durable-workflow.com/sdk/client"
	"go.durable-workflow.com/sdk/workflow"
)

type Greet struct {
	OrderID    string `json:"order_id"`
	CustomerID int64  `json:"customer_id"`
}

var (
	GreetCustomer = dw.Workflow[Greet, string]("orders.greet")
	BuildGreeting = dw.Activity[Greet, string]("orders.build-greeting")
)

func greetCustomer(ctx workflow.Context, input Greet) (string, error) {
	return workflow.CallActivity(ctx, BuildGreeting, input)
}

func StartGreeting(ctx context.Context, sdk *client.Client) (string, error) {
	handle, err := client.Start(ctx, sdk, GreetCustomer, client.StartOptions{
		WorkflowID: "greet-1042",
		TaskQueue:  "orders",
	}, Greet{OrderID: "1042", CustomerID: 7})
	if err != nil {
		return "", err
	}
	return handle.Result(ctx)
}
```

`sdk.StartNamed(ctx, name, options, arguments...)` pasa argumentos posicionales
a un workflow escrito en otro SDK. Consulta [Paquetes](https://go.durable-workflow.com/sdk/)
para la correspondencia de valores.

</TabItem>
<TabItem value="php" label="PHP">

```php
<?php

use DurableWorkflow\Attribute\Workflow;
use DurableWorkflow\Client;
use DurableWorkflow\Worker\WorkflowContext;

final class GreetWorkflow
{
    #[Workflow('orders.greet')]
    public function run(WorkflowContext $context, string $orderId, int $customerId): string
    {
        return $context->activity('orders.build-greeting', [$orderId, $customerId]);
    }
}

$client = new Client(
    baseUri: getenv('DURABLE_WORKFLOW_SERVER_URL'),
    token: getenv('DURABLE_WORKFLOW_AUTH_TOKEN'),
);

$handle = $client->startWorkflow(
    workflowType: 'orders.greet',
    workflowId: 'greet-1042',
    taskQueue: 'orders',
    input: ['1042', 7],
);

$greeting = $handle->result(timeoutSeconds: 30);
```

Una cadena de PHP es texto. Envuelve los datos binarios con
`AvroBinaryValue::fromBytes()` y envía un mapa vacío explícito con
`AvroMapValue::fromPairs([])`; consulta el
[protocolo Avro Value](../polyglot/avro-value-protocol.md#value-policy).

</TabItem>
<TabItem value="python" label="Python">

```python
from durable_workflow import Client, workflow


@workflow.defn(name="orders.greet")
class GreetWorkflow:
    def run(self, ctx, order_id, customer_id):
        return (yield ctx.schedule_activity("orders.build-greeting", [order_id, customer_id]))


async def start_greeting(client: Client) -> str:
    handle = await client.start_workflow(
        workflow_type="orders.greet",
        task_queue="orders",
        workflow_id="greet-1042",
        input=["1042", 7],
    )
    return await handle.result(timeout=30.0)
```

Consulta [Códec de payload](https://python.durable-workflow.com/guides/values/) para los tipos
que hacen el viaje de ida y vuelta con los demás SDK.

</TabItem>
<TabItem value="rust" label="Rust">

```rust
use durable_workflow::{json, Client, Value, Worker, WorkflowResultOptions};

pub fn register(worker: &mut Worker) {
    worker.register_workflow("orders.greet", |ctx, input| async move {
        // `input` is the argument list: ["1042", 7].
        ctx.activity("orders.build-greeting", input).await
    });
}

pub async fn start_greeting(client: &Client) -> durable_workflow::Result<Value> {
    let handle = client
        .start_workflow("orders.greet", "orders", "greet-1042", json!(["1042", 7]))
        .await?;
    handle.result(WorkflowResultOptions::default()).await
}
```

Una tupla pasada a `ctx.activity_typed` aporta las mismas posiciones; consulta
[Argumentos posicionales de actividad](https://rust.durable-workflow.com/durable_workflow/guide/activities/index.html#more-than-one-argument)
y [Sobre del payload](https://rust.durable-workflow.com/durable_workflow/struct.PayloadEnvelope.html).

</TabItem>
<TabItem value="typescript" label="TypeScript">

```ts title="greet.ts"
import { Client } from '@durable-workflow/sdk/client';
import { defineActivity, defineWorkflow } from '@durable-workflow/sdk/workflow';

const buildGreeting = defineActivity<[orderId: string, customerId: number], string>('orders.build-greeting');

export const greet = defineWorkflow('orders.greet', async (ctx, orderId: string, customerId: number) => {
  return ctx.activity(buildGreeting, orderId, customerId);
});

export async function startGreeting(client: Client): Promise<string> {
  const handle = await client.start(greet, { workflowId: 'greet-1042', taskQueue: 'orders', args: ['1042', 7] });
  return handle.result();
}
```

`Date` y otras instancias de clase se rechazan con un `CodecError`; envía una
fecha como cadena ISO 8601. Consulta [Payloads](../polyglot/typescript.md#payloads).

</TabItem>
</Tabs>

## Mantener los payloads pequeños {#keep-payloads-small}

Pasa valores pequeños. En lugar de pasar un documento grande, escríbelo en una
base de datos, una caché o un almacén de objetos y pasa su clave o su ruta. La
actividad que necesita los datos los lee con esa clave.

Cuando la aplicación realmente necesite llevar bytes grandes a través del
historial, como documentos, contenido multimedia o exportaciones, activa el
[almacenamiento externo de payloads](../features/external-payload-storage.md)
en el namespace. El SDK sube los payloads que superan el umbral del namespace y
registra en su lugar una referencia verificable en el historial, lo que mantiene
el payload dentro del [límite estructural `payload_size`](../constraints/structural-limits.md#payload-size).

## Pasar identificadores, no registros {#pass-identifiers-not-records}

Pasa la clave de un registro de base de datos y carga el registro dentro de la
actividad que lo usa, no en el código de workflow. El código de workflow se
reproduce con replay, y una consulta que vuelve a ejecutarse en un replay
posterior puede devolver filas distintas. Una actividad se ejecuta una vez por
intento y su resultado queda registrado.

Si la actividad solo necesita unos pocos campos, pasa solo esos valores. El
historial guarda cada argumento y cada resultado, y los operadores pueden
leerlos, así que nunca pases credenciales ni otros secretos. Para que los
valores de negocio sean ilegibles para el Server, usa la
[protección de payloads](../polyglot/payload-protection.md).
