---
sidebar_position: 18
title: Flujos de mensajes
description: Añade mensajes ordenados y deduplicados a un workflow en el Durable Workflow Server y recíbelos por lotes desde el código de workflow de Go, PHP, Python, Rust y TypeScript, a través de reinicios de workers y de continue-as-new.
tags:
  - message-streams
  - workflows
  - continue-as-new
  - AI
keywords:
  - flujos de mensajes
  - bandeja de entrada de workflow
  - mensajes ordenados de workflow
  - mensajes repetidos de workflow
---

import Tabs from '@theme/Tabs';
import TabItem from '@theme/TabItem';

# Flujos de mensajes {#message-streams}

Un flujo de mensajes es una bandeja de entrada ordenada y con nombre en un
workflow. Un productor añade mensajes, cada uno con su propio ID de mensaje, y
el código de workflow los recibe en orden, por lotes. El Server asigna las
posiciones, descarta los duplicados y guarda la posición del workflow en el
flujo, incluso cuando el workflow continúa como nuevo. Usa un flujo para una
serie repetida de entradas, como los turnos de un chat, los eventos de otro
sistema o las respuestas de una persona. Usa una [señal](./signals.md) para un
único evento y una [actualización](./updates.md) cuando el emisor necesita un
resultado.

Los flujos de mensajes llevan entradas a un workflow. Para publicar la salida de
un workflow hacia sus lectores, usa los
[flujos de salida de workflows](../polyglot/workflow-streams.md).

## Qué registra y qué rechaza el Server {#what-the-server-records-and-refuses}

Un mensaje se añade con
`POST /api/workflows/{workflowId}/message-streams/{streamName}/messages`. El
cuerpo lleva un `message_id` y los argumentos del mensaje como `input`. El
flujo pertenece al ID de workflow, no a una ejecución concreta.

Cuando el Server acepta un mensaje:

- le asigna la siguiente posición del flujo, empezando por 1;
- lo registra como una entrega a la ejecución actual del workflow, en la misma
  transacción, y despierta la ejecución;
- responde `202` con `outcome: "accepted"`, la `position` y el
  `cursor_position` del flujo.

El Server guarda el cursor: la posición más alta que el workflow ha consumido.
Cuando el código de workflow recibe un lote, la siguiente finalización del
worker avanza el cursor y el Server registra un evento `MessageCursorAdvanced`.
Las posiciones, los mensajes pendientes, el cursor y una espera abierta son
filas de la base de datos, así que sobreviven al reemplazo de workers y a los
reinicios del Server.

Los mensajes añadidos con un `message_id` que ya está en el flujo no se vuelven
a entregar:

| Mensaje añadido | Resultado |
| --- | --- |
| Mismo `message_id`, mismo payload | `200`, `outcome: "duplicate"`, la posición original. No se vuelve a entregar nada. |
| Mismo `message_id`, payload distinto | `409`, `reason: "message_identity_conflict"`, la posición original. |

El Server rechaza un mensaje cuando:

| Rechazo | Estado y `reason` |
| --- | --- |
| No existe ningún workflow con ese ID en el namespace. | `404`, `instance_not_found` |
| La ejecución actual del workflow se ha cerrado. | `409`, `run_not_active` |
| El nombre del flujo no tiene de 1 a 128 caracteres de `A-Z`, `a-z`, `0-9`, `.`, `_`, `:` o `-`. | `422`, con `stream_name` |
| Falta el `message_id`, o no tiene de 1 a 191 caracteres del mismo conjunto. | `422`, con `message_id` |
| La ejecución ya tiene `pending_signal_count` señales sin aplicar, mensajes incluidos, o el mensaje supera `payload_size`. | `409`, `structural_limit_exceeded`, con `limit_kind` (`pending_signal_count` o `payload_size`), `current_value`, `configured_limit` y `message`. Consulta los [límites estructurales](../constraints/structural-limits.md#pending-signals-and-updates) |

Los mensajes viajan como señales con el nombre reservado
`__durable_workflow_message_stream`, así que el límite de señales pendientes los
cuenta y un cliente no puede enviar ese nombre como una señal ordinaria. El
código de workflow no declara los flujos.

`GET /api/workflows/{workflowId}/message-streams` lista los flujos del
workflow, y `.../message-streams/{streamName}` muestra uno. Cada entrada lleva
`last_position`, `cursor_position`, `pending_count`, la espera abierta si la
hay, los recuentos de mensajes duplicados y mal formados, y el resultado y el ID
de mensaje del último mensaje añadido. Los diagnósticos nunca incluyen
payloads.

## Añadir y recibir mensajes {#append-and-receive-messages}

Cada ejemplo recibe hasta diez mensajes del flujo `order-events` y añade un
mensaje con el ID `order-event:77`.

<Tabs groupId="sdk-language">
<TabItem value="go" label="Go" default>

```go
package orders

import (
	"context"

	dw "go.durable-workflow.com/sdk"
	"go.durable-workflow.com/sdk/client"
	"go.durable-workflow.com/sdk/workflow"
)

type OrderEvent struct {
	SKU      string `json:"sku"`
	Quantity int    `json:"quantity"`
}

type Received struct {
	MessageID string `json:"message_id"`
	Position  int64  `json:"position"`
}

var OrderEvents = dw.MessageStream[OrderEvent]("order-events")

var OrderInbox = dw.Workflow[dw.Unit, []Received]("orders.message-inbox")

func orderInbox(ctx workflow.Context, _ dw.Unit) ([]Received, error) {
	// Waits for at least one message, then returns up to ten in position order.
	messages, err := workflow.ReceiveMessages(ctx, OrderEvents, 10)
	if err != nil {
		return nil, err
	}
	received := make([]Received, 0, len(messages))
	for _, message := range messages {
		received = append(received, Received{MessageID: message.MessageID, Position: message.Position})
	}
	return received, nil
}

func appendEvent(ctx context.Context, sdk *client.Client) error {
	handle, err := client.SelectWorkflow[[]Received](ctx, sdk, "order-1042")
	if err != nil {
		return err
	}
	appended, err := client.AppendMessage(ctx, handle, OrderEvents, "order-event:77", OrderEvent{SKU: "sku-1", Quantity: 2})
	if err != nil {
		return err
	}
	_ = appended.Position // appended.Duplicate is true for a repeated message ID
	return nil
}
```

`workflow.ReceiveMessage` devuelve un único mensaje. Cada `workflow.Message`
tiene el `MessageID`, la `Position` y el `Input` tipado. Una recepción necesita
un Server que anuncie `message_streams` y un worker sin un `Protector` de
payloads; de lo contrario, hace fallar la tarea de workflow con
`message_streams_unavailable`. Consulta [Flujos de
mensajes](https://go.durable-workflow.com/sdk/workflow/#ReceiveMessage) en la
documentación de Go.

</TabItem>
<TabItem value="php" label="PHP">

```php
<?php

use DurableWorkflow\Attribute\Workflow;
use DurableWorkflow\Client;
use DurableWorkflow\Worker\MessageStreamMessage;
use DurableWorkflow\Worker\WorkflowContext;

final class OrderInboxWorkflow
{
    #[Workflow('orders.message-inbox')]
    public function run(WorkflowContext $context): array
    {
        // Waits for at least one message, then returns up to ten in position order.
        $messages = $context->messageStream('order-events')->receive(maxItems: 10);

        return array_map(
            static fn (MessageStreamMessage $message): array => [
                'message_id' => $message->messageId,
                'position' => $message->position,
            ],
            $messages,
        );
    }
}

$client = new Client(
    baseUri: getenv('DURABLE_WORKFLOW_SERVER_URL'),
    token: getenv('DURABLE_WORKFLOW_AUTH_TOKEN'),
);

$receipt = $client->appendMessageStream(
    'order-1042',
    'order-events',
    'order-event:77',
    [['sku' => 'sku-1', 'quantity' => 2]],
);
```

`receiveOne()` devuelve un único mensaje. Cada `MessageStreamMessage` tiene el
`messageId`, la `position` y los `arguments`. El método `appendMessage()` de un
handle de workflow añade mensajes al workflow al que se dirige. Consulta
[Flujos de mensajes](https://php.durable-workflow.com/build/message-streams/)
en la documentación del SDK de PHP.

</TabItem>
<TabItem value="python" label="Python">

```python
from durable_workflow import Client, workflow


@workflow.defn(name="orders.message-inbox")
class OrderInbox:
    def run(self, ctx: workflow.WorkflowContext):
        # Waits for at least one message, then returns up to ten in position order.
        messages = yield from ctx.message_stream("order-events").receive(10)
        return [{"message_id": m.message_id, "position": m.position} for m in messages]


async def append(client: Client) -> None:
    receipt = await client.append_message_stream(
        "order-1042", "order-events", "order-event:77", args=[{"sku": "sku-1", "quantity": 2}],
    )
    print(receipt["outcome"], receipt["position"])
```

`receive()` es un generador, así que el código de workflow lo llama con
`yield from`. Cada `MessageStreamMessage` tiene el `message_id`, la `position`
y los `arguments`. El método `append_message()` de un handle de workflow añade
mensajes al workflow al que se dirige.

</TabItem>
<TabItem value="rust" label="Rust">

```rust
use durable_workflow::{json, Client, Worker};

fn register(worker: &mut Worker) {
    worker.register_workflow("orders.message-inbox", |ctx, _input| async move {
        let stream = ctx.message_stream("order-events")?;
        // Waits for at least one message, then returns up to ten in position order.
        let messages = stream.receive(10).await?;
        let received: Vec<_> = messages
            .iter()
            .map(|message| json!({"message_id": message.message_id, "position": message.position}))
            .collect();
        Ok(json!(received))
    });
}

async fn append(client: &Client) -> durable_workflow::Result<()> {
    let receipt = client
        .append_message_stream("order-1042", "order-events", "order-event:77", json!([{"sku": "sku-1", "quantity": 2}]))
        .await?;
    println!("{} {}", receipt["outcome"], receipt["position"]);
    Ok(())
}
```

`ctx.message_stream()` comprueba el nombre del flujo, y `receive(max_items)`
espera el primer mensaje. Cada mensaje tiene el `message_id`, la `position` y
los argumentos. Consulta
[`MessageStream`](https://docs.rs/durable-workflow/latest/durable_workflow/struct.MessageStream.html)
en la referencia del SDK de Rust.

</TabItem>
<TabItem value="typescript" label="TypeScript">

```ts title="message-inbox.ts"
import type { Client } from '@durable-workflow/sdk/client';
import { defineWorkflow } from '@durable-workflow/sdk/workflow';

export const orderInbox = defineWorkflow('orders.message-inbox', async (ctx) => {
  // Waits for at least one message, then returns up to ten in position order.
  const messages = await ctx.messageStream('order-events').receive(10);
  return messages.map((message) => ({ messageId: message.messageId, position: message.position }));
});

export async function append(client: Client): Promise<void> {
  const receipt = await client.handle('order-1042').appendMessage('order-events', 'order-event:77', { sku: 'sku-1', quantity: 2 });
  console.log(receipt.outcome, receipt.position); // receipt.duplicate is true for a repeated message ID
}
```

`ctx.messageStream()` comprueba el nombre del flujo, `receive(maxItems)` espera
el primer mensaje y `receiveOne()` devuelve un único mensaje. Cada
`MessageStreamMessage` tiene el `messageId`, la `position` y los `args`. Una
recepción se espera por sí sola: no puede ser miembro de `ctx.all()` ni de
`ctx.race()`. `handle.appendMessage(stream, messageId, ...args)` devuelve un
`MessageAppendReceipt` con el `outcome`, la `position` y la `cursorPosition`.
Consulta [`MessageStream`](https://typescript.durable-workflow.com/api/sdk/workflow/MessageStream/) en la referencia de la API de TypeScript.

</TabItem>
</Tabs>

## Recibir por lotes {#receive-in-batches}

Una recepción pide entre 1 y 100 mensajes:

- Cuando hay mensajes pendientes, los devuelve de inmediato, hasta el máximo,
  en orden de posición.
- Cuando no hay ninguno pendiente, el worker registra una espera y el workflow
  duerme hasta que el siguiente mensaje añadido lo despierta. Entonces devuelve
  lo que ha llegado.
- Cada mensaje se devuelve una sola vez. El replay devuelve los mismos lotes a
  partir del historial, así que un worker de reemplazo ve los mismos mensajes en
  los mismos pasos.

Los mensajes que llegan mientras el workflow ejecuta una actividad quedan
pendientes para la siguiente recepción. Elige un tamaño de lote que mantenga
pequeños el historial y los payloads de cada tarea de workflow.

## Continue-as-new {#continue-as-new}

El flujo pertenece al ID de workflow, así que los productores siguen añadiendo
mensajes a la misma ruta de una ejecución a otra. Cuando una ejecución continúa
como nueva, el Server registra un punto de control del cursor, sin payloads,
para cada flujo que consumió la ejecución, y entrega a la nueva ejecución los
mensajes que la ejecución no había consumido, en orden de posición. Los
mensajes consumidos se quedan en el historial de la ejecución anterior. La
primera recepción de la nueva ejecución devuelve el siguiente mensaje sin
consumir. Consulta [Continue-As-New](./continue-as-new.md).

Un workflow que procesa muchos mensajes debería continuar como nueva ejecución
después de unos 500; consulta
[Presupuesto de historial](./continue-as-new.md#history-budget).

## Cambiar el código de los flujos con seguridad {#stream-upgrades}

El nombre de un flujo forma parte del contrato del workflow con sus productores:

- Mantén el nombre de un flujo mientras lo lean ejecuciones abiertas. Los
  mensajes añadidos con un nombre nuevo esperan en un flujo que el código
  antiguo nunca lee.
- Mantén la forma del mensaje legible para todas las ejecuciones abiertas.
  Añade campos opcionales a un argumento de tipo mapa en lugar de cambiar los
  argumentos posicionales, como con los
  [payloads de señal](./signals.md#evolve-a-signal-payload).
- Una recepción es un paso de workflow registrado. Añadir, quitar o mover una
  recepción cambia el replay de las ejecuciones abiertas, así que protege ese
  cambio con [Versionado](./versioning.md).
- Prueba el cambio contra historiales registrados por el código antiguo antes
  de desplegar; consulta [Pruebas](../testing.md).

Las aplicaciones Laravel integradas existentes pasan a estas llamadas con
[Migrar desde el paquete de Laravel](/docs/laravel-adoption/).
