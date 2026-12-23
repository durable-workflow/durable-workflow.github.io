---
sidebar_position: 11
title: Memo
description: Hängen Sie auf dem Durable Workflow Server ein Memo mit nicht indizierten Werten an einen Workflow-Lauf, setzen Sie es beim Start oder aus dem Workflow-Code, und lesen Sie es wieder aus, in Go, PHP, Python, Rust und TypeScript.
tags:
  - visibility
  - memo
keywords:
  - Workflow-Memo
  - Workflow-Metadaten
  - Memo-Upsert
---

import Tabs from '@theme/Tabs';
import TabItem from '@theme/TabItem';

# Memo {#memo}

Ein Memo ist eine Map von Werten, die an einen Workflow-Lauf angehängt ist. Der
Server speichert sie und gibt sie zurück, wenn Sie den Workflow beschreiben,
indiziert sie aber nicht. Verwenden Sie ein Memo für Kontext, den Menschen und
Werkzeuge lesen, etwa woher eine Bestellung kam oder in welcher Phase sie sich
gerade befindet. Verwenden Sie [Suchattribute](./search-attributes.md) für
Werte, nach denen Sie Workflow-Listen filtern.

Memo-Werte sind wie Suchattribute für jeden sichtbar, der im Namespace
Workflows beschreiben darf. Legen Sie keine Geheimnisse oder Tokens darin ab.
Stützen Sie auch keine Workflow-Entscheidungen auf Memo-Werte; übergeben Sie
solche Daten als Eingabe oder lesen Sie sie in einer Aktivität.

## Was der Server aufzeichnet und ablehnt {#what-the-server-records-and-refuses}

Ein Client kann mit der Startanfrage ein Memo übergeben. Der Workflow-Code
ändert es mit einem Upsert-Befehl, den der Worker zusammen mit den anderen
Befehlen des Tasks sendet. Der Server führt jeden Upsert mit dem Memo des Laufs
zusammen:

- Ein Schlüssel mit einem Wert setzt diesen Schlüssel.
- Ein Schlüssel mit `null` entfernt ihn.
- Schlüssel, die der Upsert nicht nennt, bleiben unverändert.

Jeder Upsert zeichnet ein `MemoUpserted`-Ereignis mit den geänderten Einträgen
auf. Ein Replay liest das aufgezeichnete Ereignis und sendet nichts erneut.
Das Beschreiben des Workflows liefert die zusammengeführte Map als `memo`. Ein
Memo-Wert kann jeder Payload-Wert sein, auch verschachtelte Maps und Listen.

Der Server prüft das Memo, das der Schreibvorgang am Lauf hinterlassen würde,
bevor er etwas schreibt:

| Regel | Ablehnung |
| --- | --- |
| Schlüssel bestehen aus 1 bis 64 Zeichen aus Buchstaben, Ziffern, `_`, `.`, `:` oder `-` und sind keine Zahl wie `42`. Die Regel gilt für Schlüssel auf oberster Ebene. | `422`, `workflow_memo_validation_failed` |
| Höchstens 100 Schlüssel, jeder Wert kodiert höchstens 10.240 Bytes und insgesamt 65.536 Bytes. | `422`, `workflow_memo_validation_failed` |
| Die kodierte Map ist nicht größer als die Grenze `memo_size` des Servers. | `422`, `structural_limit_exceeded`, `limit_kind: "memo_size"` |

Ein abgelehnter Start schreibt nichts. Bei einem abgelehnten Upsert lehnt der
Server den Workflow-Task-Abschluss ab, der ihn enthält, sodass keiner der
Befehle dieses Tasks aufgezeichnet wird und der Lauf bleibt, wo er war, bis ein
Worker einen gültigen Abschluss sendet. Siehe
[Memo-Größe](../constraints/structural-limits.md#memo-size).

Wird ein Lauf als neuer Lauf fortgesetzt, startet der neue Lauf mit dem Memo
des alten Laufs. Ein Kind-Workflow startet mit dem Memo und den Suchattributen
seines Eltern-Workflows, und eine Wiederholung eines Kind-Workflows behält sie.
Siehe [Suchattribute und Memo](./child-workflows.md#child-metadata-inheritance).

## Ein Memo setzen und lesen {#set-and-read-a-memo}

Jedes Beispiel startet `orders.process` mit einem Memo `source`, wo das SDK das
kann, ändert das Memo im Workflow-Code rund um eine Belastung und liest es
wieder aus.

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

`client.StartOptions.Memo` setzt das Memo beim Start, und ein Zeitplan, der mit
`client.ScheduleOptions.Memo` angelegt wurde, kopiert sein Memo in jeden Lauf,
den er startet. `workflow.UpsertMemo` wird Teil des Abschlusses der
Workflow-Task, und das Replay schlägt mit `memo_update_mismatch` fehl, wenn der
Code ein anderes Memo upsertet. `description.Memo()` gibt das zusammengeführte
Memo zurück. Siehe [Memo und
Suchattribute](https://go.durable-workflow.com/sdk/workflow/#UpsertMemo) in der
Go-Dokumentation.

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


`describeWorkflow()` gibt das zusammengeführte Memo zurück. Siehe [Was der Client kann](https://php.durable-workflow.com/getting-started/client-setup/#what-the-client-can-do)
in der PHP-Dokumentation.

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


`ctx.upsert_memo()` ist ein Befehl, den der Workflow-Code mit `yield`
übergibt. Die anderen Workflow-Befehle beschreibt
[Signale, Abfragen und Updates](../polyglot/python.md#signals-queries-and-updates)
im Python-SDK-Leitfaden.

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


`WorkflowStartOptions::memo(key, value)` setzt einen Memo-Eintrag beim Start,
über `start_workflow_with_options` oder Signal-with-Start. Die
Workflow-Beschreibung enthält das Memo in ihren Rohfeldern. Siehe
[Workflow-Listen und vollständiger
Laufverlauf](https://rust.durable-workflow.com/durable_workflow/guide/operations/index.html#find-runs-and-read-their-history)
in der Rust-Dokumentation.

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


Die Workflow-Beschreibung enthält das Memo in ihren Rohfeldern. Siehe
[Seiteneffekte, Versionierung und Metadaten](../polyglot/typescript.md#versioning)
im TypeScript-SDK-Leitfaden.

</TabItem>
</Tabs>

## Memo-Unterstützung nach SDK {#memo-support-by-sdk}

| Operation | Go | PHP | Python | Rust | TypeScript |
| --- | --- | --- | --- | --- | --- |
| Beim Start setzen | Ja | Ja | Ja | Ja | Ja |
| Upsert aus dem Workflow-Code | Ja | Ja | Ja | Ja | Ja |
| Aus der Beschreibung lesen | `Memo()` | `memo` | `memo` | Rohfelder | Rohfelder |

## Memo und Suchattribute {#memo-vs-search-attributes}

| | Memo | Suchattribute |
| --- | --- | --- |
| Werte | Jeder Payload-Wert, auch verschachtelte Maps | Typisierte Skalare und Keyword-Listen |
| Für Listenfilter indiziert | Nein | Ja, wenn registriert |
| Grenzen | 100 Schlüssel, 10.240 Bytes pro Wert, insgesamt 65.536 Bytes | 100 Attribute, insgesamt 65.536 Bytes |
| Historie | `MemoUpserted` pro Upsert | `SearchAttributesUpserted` pro Upsert |

Jeder Upsert fügt ein Historienereignis hinzu, daher lässt ein Upsert in einer
Schleife die Historie wachsen. Upserten Sie, wenn sich ein Wert ändert, nicht
bei jedem Schleifendurchlauf.
