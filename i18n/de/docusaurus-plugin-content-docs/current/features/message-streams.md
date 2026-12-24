---
sidebar_position: 18
title: Nachrichtenströme
description: Hängen Sie auf dem Durable Workflow Server geordnete, deduplizierte Nachrichten an einen Workflow an und empfangen Sie sie im Workflow-Code für Go, PHP, Python, Rust und TypeScript in Stapeln, über Worker-Neustarts und Continue-as-new hinweg.
tags:
  - message-streams
  - workflows
  - continue-as-new
  - AI
keywords:
  - Nachrichtenströme
  - Workflow-Posteingang
  - geordnete Workflow-Nachrichten
  - wiederkehrende Workflow-Nachrichten
---

import Tabs from '@theme/Tabs';
import TabItem from '@theme/TabItem';

# Nachrichtenströme {#message-streams}

Ein Nachrichtenstrom ist ein benannter, geordneter Posteingang an einem
Workflow. Ein Produzent hängt Nachrichten an, jede mit ihrer eigenen
Nachrichten-ID, und der Workflow-Code empfängt sie der Reihe nach in Stapeln.
Der Server vergibt Positionen, verwirft Duplikate und merkt sich die Stelle
des Workflows im Strom, auch wenn der Workflow als neuer Lauf fortgesetzt
wird. Verwenden Sie einen Strom für eine wiederkehrende Folge von Eingaben,
etwa Chat-Beiträge, Ereignisse aus einem anderen System oder Antworten eines
Menschen. Verwenden Sie ein [Signal](./signals.md) für ein einzelnes Ereignis
und ein [Update](./updates.md), wenn der Sender ein Ergebnis braucht.

Nachrichtenströme tragen Eingaben in einen Workflow hinein. Um Ausgaben eines
Workflows an Leser zu veröffentlichen, verwenden Sie
[Workflow-Streams](../polyglot/workflow-streams.md).

## Was der Server aufzeichnet und ablehnt {#what-the-server-records-and-refuses}

Eine Nachricht wird mit
`POST /api/workflows/{workflowId}/message-streams/{streamName}/messages`
angehängt. Der Anfragetext enthält eine `message_id` und die Argumente der
Nachricht als `input`. Der Strom gehört zur Workflow-ID, nicht zu einem
einzelnen Lauf.

Nimmt der Server eine Nachricht an, dann:

- vergibt er ihr die nächste Position des Stroms, beginnend bei 1;
- zeichnet er sie in derselben Transaktion als Zustellung an den aktuellen
  Lauf des Workflows auf und weckt den Lauf;
- antwortet er mit `202`, `outcome: "accepted"`, der `position` und der
  `cursor_position` des Stroms.

Der Server führt den Cursor: die höchste Position, die der Workflow verbraucht
hat. Wenn der Workflow-Code einen Stapel empfängt, rückt der nächste Abschluss
des Workers den Cursor vor, und der Server zeichnet ein
`MessageCursorAdvanced`-Ereignis auf. Positionen, ausstehende Nachrichten, der
Cursor und eine offene Wartezeit sind Datenbankzeilen, daher überstehen sie
den Austausch von Workern und Neustarts des Servers.

Angehängte Nachrichten mit einer `message_id`, die im Strom bereits vorhanden
ist, werden nicht erneut zugestellt:

| Anhängen | Ergebnis |
| --- | --- |
| Gleiche `message_id`, gleicher Payload | `200`, `outcome: "duplicate"`, die ursprüngliche Position. Es wird nichts erneut zugestellt. |
| Gleiche `message_id`, anderer Payload | `409`, `reason: "message_identity_conflict"`, die ursprüngliche Position. |

Der Server lehnt das Anhängen ab, wenn:

| Ablehnung | Status und `reason` |
| --- | --- |
| Im Namespace kein Workflow mit dieser ID existiert. | `404`, `instance_not_found` |
| Der aktuelle Lauf des Workflows geschlossen ist. | `409`, `run_not_active` |
| Der Name des Stroms nicht aus 1 bis 128 Zeichen aus `A-Z`, `a-z`, `0-9`, `.`, `_`, `:` oder `-` besteht. | `422`, mit `stream_name` |
| Die `message_id` fehlt oder nicht aus 1 bis 191 Zeichen aus derselben Menge besteht. | `422`, mit `message_id` |
| Der Lauf bereits `pending_signal_count` nicht angewendete Signale hält, Nachrichten eingeschlossen, oder die Nachricht größer als `payload_size` ist. | `409`, `structural_limit_exceeded`, mit `limit_kind` (`pending_signal_count` oder `payload_size`), `current_value`, `configured_limit` und `message`. Siehe [strukturelle Grenzen](../constraints/structural-limits.md#pending-signals-and-updates) |

Nachrichten werden als Signale mit dem reservierten Namen
`__durable_workflow_message_stream` übertragen, daher zählt die Grenze für
ausstehende Signale sie mit, und ein Client kann diesen Namen nicht als
gewöhnliches Signal senden. Der Workflow-Code deklariert keine Ströme.

`GET /api/workflows/{workflowId}/message-streams` listet die Ströme des
Workflows auf, und `.../message-streams/{streamName}` zeigt einen davon. Jeder
Eintrag enthält `last_position`, `cursor_position`, `pending_count`, eine
gegebenenfalls offene Wartezeit, die Zähler für doppelte und fehlerhafte
Anhänge-Anfragen sowie das Ergebnis und die Nachrichten-ID des letzten
Anhängens. Diagnosedaten enthalten nie Payloads.

## Nachrichten anhängen und empfangen {#append-and-receive-messages}

Jedes Beispiel empfängt bis zu zehn Nachrichten aus dem Strom `order-events`
und hängt eine Nachricht mit der ID `order-event:77` an.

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

`workflow.ReceiveMessage` gibt eine einzelne Nachricht zurück. Jede
`workflow.Message` enthält die `MessageID`, die `Position` und den typisierten
`Input`. Ein Empfang benötigt einen Server, der `message_streams` ankündigt, und
einen Worker ohne Payload-`Protector`; andernfalls lässt er die Workflow-Task
mit `message_streams_unavailable` fehlschlagen. Siehe
[Nachrichtenströme](https://go.durable-workflow.com/sdk/workflow/#ReceiveMessage)
in der Go-Dokumentation.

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


`receiveOne()` gibt eine einzelne Nachricht zurück. Jede
`MessageStreamMessage` enthält `messageId`, `position` und `arguments`.
`appendMessage()` an einem Workflow-Handle hängt an den Workflow an, auf den
das Handle verweist. Siehe
[Message streams](https://php.durable-workflow.com/build/message-streams/) in
der Dokumentation des PHP SDK.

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


`receive()` ist ein Generator, daher ruft der Workflow-Code es mit
`yield from` auf. Jede `MessageStreamMessage` enthält `message_id`,
`position` und `arguments`. `append_message()` an einem Workflow-Handle hängt
an den Workflow an, auf den das Handle verweist.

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


`ctx.message_stream()` prüft den Namen des Stroms, und `receive(max_items)`
wartet auf die erste Nachricht. Jede Nachricht enthält `message_id`,
`position` und die Argumente. Siehe
[`MessageStream`](https://docs.rs/durable-workflow/latest/durable_workflow/struct.MessageStream.html)
in der Referenz des Rust SDK.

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

`ctx.messageStream()` prüft den Namen des Stroms, `receive(maxItems)` wartet
auf die erste Nachricht, und `receiveOne()` gibt eine einzelne Nachricht
zurück. Jede `MessageStreamMessage` enthält `messageId`, `position` und
`args`. Ein Empfang wird für sich allein erwartet: Er kann kein Mitglied von
`ctx.all()` oder `ctx.race()` sein. `handle.appendMessage(stream, messageId, ...args)`
gibt eine `MessageAppendReceipt` mit `outcome`, `position` und
`cursorPosition` zurück. Siehe
[`MessageStream`](https://typescript.durable-workflow.com/api/sdk/workflow/MessageStream/) in der TypeScript-API-Referenz.

</TabItem>
</Tabs>

## In Stapeln empfangen {#receive-in-batches}

Ein Empfang fordert zwischen 1 und 100 Nachrichten an:

- Wenn Nachrichten ausstehen, gibt er sie sofort zurück, bis zum Maximum, in
  der Reihenfolge ihrer Positionen.
- Wenn keine ausstehen, zeichnet der Worker eine Wartezeit auf, und der
  Workflow ruht, bis ihn das nächste Anhängen weckt. Dann gibt er zurück, was
  eingetroffen ist.
- Jede Nachricht wird genau einmal zurückgegeben. Ein Replay gibt dieselben
  Stapel aus der Historie zurück, daher sieht ein Ersatz-Worker dieselben
  Nachrichten an denselben Schritten.

Nachrichten, die eintreffen, während der Workflow eine Aktivität ausführt,
bleiben für den nächsten Empfang ausstehend. Wählen Sie eine Stapelgröße, die
die Historie und die Payloads jedes Workflow-Tasks klein hält.

## Continue-as-new {#continue-as-new}

Der Strom gehört zur Workflow-ID, daher hängen Produzenten über Läufe hinweg
weiter an dieselbe Route an. Wird ein Lauf als neuer Lauf fortgesetzt,
zeichnet der Server für jeden Strom, den der Lauf verbraucht hat, einen
Cursor-Checkpoint ohne Payloads auf und stellt die Nachrichten, die der Lauf
nicht verbraucht hatte, in der Reihenfolge ihrer Positionen dem neuen Lauf zu.
Verbrauchte Nachrichten bleiben in der Historie des alten Laufs. Der erste
Empfang des neuen Laufs gibt die nächste noch nicht verbrauchte Nachricht
zurück. Siehe [Als neuer Lauf fortsetzen](./continue-as-new.md).

Ein Workflow, der viele Nachrichten abarbeitet, sollte nach etwa 500 davon als
neuer Lauf fortsetzen; siehe
[Historienbudget](./continue-as-new.md#history-budget).

## Strom-Code sicher ändern {#stream-upgrades}

Der Name eines Stroms ist Teil des Vertrags zwischen dem Workflow und seinen
Produzenten:

- Behalten Sie den Namen eines Stroms bei, solange offene Läufe ihn lesen.
  Nachrichten, die unter einem neuen Namen angehängt werden, warten in einem
  Strom, den der alte Code nie liest.
- Halten Sie die Form der Nachrichten für jeden offenen Lauf lesbar. Fügen Sie
  einem Map-Argument optionale Felder hinzu, statt positionelle Argumente zu
  ändern, wie bei [Signal-Payloads](./signals.md#evolve-a-signal-payload).
- Ein Empfang ist ein aufgezeichneter Workflow-Schritt. Einen Empfang
  hinzuzufügen, zu entfernen oder zu verschieben, ändert das Replay offener
  Läufe; schützen Sie diese Änderung daher mit
  [Versionierung](./versioning.md).
- Testen Sie die Änderung vor dem Deployment gegen Historien, die der alte
  Code aufgezeichnet hat; siehe [Testen](../testing.md).

Bestehende eingebettete Laravel-Anwendungen wechseln mit [Vom Laravel-Paket
umsteigen](/docs/laravel-adoption/) zu diesen Aufrufen.
