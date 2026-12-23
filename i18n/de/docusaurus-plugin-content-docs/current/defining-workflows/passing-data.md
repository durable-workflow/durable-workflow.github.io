---
sidebar_position: 4
title: Daten übergeben
description: Übergeben Sie Argumente an Workflows und Aktivitäten und lesen Sie Ergebnisse zurück, mit dem gemeinsamen Avro-Payload-Format, seiner Größengrenze und Hinweisen darauf, was nicht in die Historie gehört.
tags:
  - authoring
  - payloads
keywords:
  - Workflow-Argumente
  - Aktivitätsargumente
  - Durable-Workflow-Payload
---

import Tabs from '@theme/Tabs';
import TabItem from '@theme/TabItem';

# Daten übergeben {#passing-data}

Workflows und Aktivitäten erhalten Argumente und geben Ergebnisse zurück. Jeder
Wert, der den Server durchläuft, etwa Startargumente, Aktivitätsargumente und
-ergebnisse, Signale, Abfragen und Updates, ist ein Payload: Das SDK kodiert
ihn, der Server speichert ihn in der Historie, und ein anderer Worker in einer
beliebigen Sprache dekodiert ihn.

## Was der Server speichert {#what-the-server-stores}

- **Ein Payload-Format.** Ein Payload ist ein Umschlag
  `{"codec": "avro", "blob": "..."}` um genau einen Wert des gemeinsamen
  [Avro-Value-Schemas](../polyglot/avro-value-protocol.md). Das Schema kennt
  Null, Boolean, 64-Bit-Integer, Double, Bytes, String, Liste und Map mit
  String-Schlüsseln. Es unterscheidet in jedem SDK `7` von `7.0` und Text von
  Bytes. Jeden anderen Codec lehnt der Server mit `unsupported_payload_codec`
  ab.
- **Argumente sind positionell.** Startargumente und Aktivitätsargumente sind
  eine einzige kodierte Liste. Jedes Element wird dem Workflow oder der
  Aktivität der Reihe nach als ein Argument übergeben. Ein Ergebnis ist ein
  einzelner Wert.
- **Keine Sprachobjekte.** Payloads enthalten niemals serialisierte
  PHP-Objekte, Python-Pickles, Go-Structs oder JavaScript-Klasseninstanzen. Ein
  SDK bildet seine eigenen Typen auf die gemeinsamen Wertarten ab und zurück.
- **Einmal aufgezeichnet.** Ein Wert wird in die Historie geschrieben, wenn er
  zum ersten Mal erzeugt wird. Replay liest ihn aus der Historie zurück; es
  fragt niemals erneut beim Erzeuger nach.

Der Server begrenzt die Größe eines Payloads standardmäßig auf 2 MiB
(`DW_V2_LIMIT_PAYLOAD_SIZE_BYTES`) und die Größe einer Anfrage auf
`DW_MAX_PAYLOAD_BYTES`. Siehe [Payload-Größe](../constraints/structural-limits.md#payload-size).

## Argumente übergeben und das Ergebnis lesen {#pass-arguments-and-read-the-result}

Jedes Beispiel übergibt dem Workflow eine Bestell-ID und eine Kunden-ID, reicht
sie an eine Aktivität weiter und liest das Ergebnis des Workflows über den
Client.

<Tabs groupId="sdk-language">
<TabItem value="go" label="Go" default>

Ein Go-Workflow oder eine Go-Aktivität nimmt eine Eingabe-Struct entgegen, die
als einzelnes Map-Argument übertragen wird, dessen Schlüssel aus ihren
`json`-Tags stammen.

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

`sdk.StartNamed(ctx, name, options, arguments...)` übergibt positionelle
Argumente an einen Workflow, der in einem anderen SDK geschrieben ist. Die
Wertzuordnung beschreibt [Pakete](https://go.durable-workflow.com/sdk/).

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

Ein PHP-String ist Text. Umschließen Sie Binärdaten mit
`AvroBinaryValue::fromBytes()` und senden Sie eine explizit leere Map mit
`AvroMapValue::fromPairs([])`; siehe das
[Avro-Value-Protokoll](../polyglot/avro-value-protocol.md#value-policy).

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

Welche Typen mit den anderen SDKs verlustfrei hin und zurück übertragen werden,
beschreibt [Payload-Codec](https://python.durable-workflow.com/guides/values/).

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

Ein an `ctx.activity_typed` übergebenes Tupel liefert dieselben Positionen;
siehe [Positionelle Aktivitätsargumente](https://rust.durable-workflow.com/durable_workflow/guide/activities/index.html#more-than-one-argument)
und [Payload-Umschlag](https://rust.durable-workflow.com/durable_workflow/struct.PayloadEnvelope.html).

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

`Date` und andere Klasseninstanzen werden mit einem `CodecError` abgelehnt;
senden Sie ein Datum als ISO-8601-String. Siehe [Payloads](../polyglot/typescript.md#payloads).

</TabItem>
</Tabs>

## Payloads klein halten {#keep-payloads-small}

Übergeben Sie kleine Werte. Statt ein großes Dokument zu übergeben, schreiben
Sie es in eine Datenbank, einen Cache oder einen Objektspeicher und übergeben
seinen Schlüssel oder Pfad. Die Aktivität, die die Daten benötigt, liest sie
mit diesem Schlüssel.

Wenn die Anwendung tatsächlich große Bytemengen durch die Historie
transportieren muss, etwa Dokumente, Medien oder Exporte, aktivieren Sie den
[externen Nutzlastspeicher](../features/external-payload-storage.md) für den
Namespace. Das SDK lädt Payloads oberhalb des Schwellenwerts des Namespace hoch
und zeichnet stattdessen eine überprüfbare Referenz in der Historie auf, wodurch
der Payload innerhalb der
[strukturellen Grenze `payload_size`](../constraints/structural-limits.md#payload-size)
bleibt.

## Bezeichner statt Datensätze übergeben {#pass-identifiers-not-records}

Übergeben Sie den Schlüssel eines Datenbankdatensatzes und laden Sie den
Datensatz in der Aktivität, die ihn verwendet, nicht im Workflow-Code.
Workflow-Code wird erneut abgespielt, und eine Abfrage, die bei einem späteren
Replay erneut läuft, kann andere Zeilen zurückgeben. Eine Aktivität läuft
einmal pro Versuch, und ihr Ergebnis wird aufgezeichnet.

Wenn die Aktivität nur wenige Felder benötigt, übergeben Sie nur diese Werte.
Die Historie bewahrt jedes Argument und jedes Ergebnis auf, und Betreiber
können sie lesen; übergeben Sie daher niemals Zugangsdaten oder andere
Geheimnisse. Um Geschäftswerte für den Server unlesbar zu halten, verwenden Sie
[Payload-Schutz](../polyglot/payload-protection.md).
