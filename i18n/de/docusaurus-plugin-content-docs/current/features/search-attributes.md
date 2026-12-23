---
sidebar_position: 10
title: Suchattribute
description: Registrieren Sie typisierte Suchattribute auf dem Durable Workflow Server, setzen Sie sie beim Start oder aus dem Workflow-Code, und filtern Sie Workflow-Listen danach, in Go, PHP, Python, Rust und TypeScript.
tags:
  - visibility
  - search-attributes
keywords:
  - Suchattribute
  - Workflow-Sichtbarkeit
  - Workflows filtern
---

import Tabs from '@theme/Tabs';
import TabItem from '@theme/TabItem';

# Suchattribute {#search-attributes}

Suchattribute sind typisierte Schlüssel-Wert-Paare an einem Workflow-Lauf, die
der Server indiziert. Setzen Sie sie beim Start eines Workflows oder im Verlauf
des Laufs aus dem Workflow-Code, und filtern Sie dann Workflow-Listen danach,
etwa nach jeder Bestellung, deren Status `charged` ist. Verwenden Sie
[Memo](./memo.md) für Werte, die nur angezeigt, nicht gefiltert werden müssen,
und eine [Abfrage](./queries.md), um einem laufenden Workflow eine Frage zu
stellen.

Werte von Suchattributen werden als Klartext gespeichert und jedem angezeigt,
der im Namespace Workflows auflisten oder beschreiben darf. Legen Sie keine
Geheimnisse, Tokens oder personenbezogenen Daten darin ab.

## Attribute registrieren {#registering-attributes}

Ein Namespace führt eine Liste registrierter Attribute, jedes mit einem Typ.
`POST /api/search-attributes` mit einem Anfragetext wie
`{"name": "OrderStatus", "type": "keyword"}` registriert eines und erfordert
ein Admin-Token. `GET /api/search-attributes` listet die registrierten und die
Systemattribute auf, und `DELETE /api/search-attributes/{name}` entfernt eine
Registrierung. Der [CLI-Befehl](../polyglot/cli-reference.md)
`dw search-attribute:create` tut dasselbe.

| Typ | Werte |
| --- | --- |
| `keyword` | Eine Zeichenkette mit bis zu 255 Zeichen, die als Ganzes verglichen wird. |
| `string` (oder `text`) | Eine Zeichenkette mit bis zu 2.048 Zeichen. |
| `int` | Eine ganze Zahl. |
| `float` (oder `double`) | Eine Zahl. |
| `bool` | `true` oder `false`. |
| `datetime` | Ein Zeitstempel nach RFC 3339, gespeichert als UTC-Zeitpunkt. |
| `keyword_list` | Eine Liste von Zeichenketten mit jeweils bis zu 255 Zeichen. |

Der Server lehnt eine Registrierung ab, wenn:

| Ablehnung | Status und `reason` |
| --- | --- |
| Der Name nicht mit einem Buchstaben beginnt, andere Zeichen als Buchstaben, Ziffern und `_` verwendet oder länger als 128 Zeichen ist. | `422`, mit `name` |
| Der Name ein Systemattribut ist, etwa `WorkflowType`, `WorkflowId`, `Status` oder `StartTime`, ein Alias eines solchen ist oder mit `__` beginnt. | `409`, `name_reserved` |
| Der Name bereits registriert ist. | `409`, `attribute_already_exists`, mit dem bestehenden Typ |
| Der Namespace bereits `DW_MAX_SEARCH_ATTRIBUTES` benutzerdefinierte Attribute (100) hat. | `422`, `search_attribute_limit_reached` |

Ein registrierter Schlüssel muss einen Wert seines Typs tragen, und ein Start
oder Upsert mit falschem Typ wird abgelehnt. Ein nicht registrierter Schlüssel
wird trotzdem angenommen, und der Server leitet seinen Typ ab: einen
Wahrheitswert, eine ganze Zahl, eine Zahl, eine Liste von Zeichenketten oder
eine Zeichenkette, die ein `keyword` ist, sofern sie nicht länger als 255
Zeichen ist und keine Leerraumzeichen enthält. Die Registrierung eines Attributs
wirkt sich nicht auf Workflows aus, die andere Schlüssel schreiben.

Nur registrierte Attribute können in einem Listenfilter verwendet werden. Das
Löschen einer Registrierung beendet die Typprüfung des Schlüssels und macht
Filter darauf ungültig; gespeicherte Werte bleiben erhalten. Um den Typ eines
Attributs zu ändern, registrieren Sie einen neuen Namen, schreiben Sie ihn aus
Ihren Workflows, und filtern Sie danach, sobald die Läufe aufgeholt haben. Ein
unter dem alten Typ gespeicherter Wert wird nicht umgewandelt.

## Attribute setzen und danach filtern {#set-attributes-and-filter-by-them}

Beim Start übergibt ein Client Suchattribute mit der Startanfrage. Aus dem
Workflow-Code setzt oder entfernt ein Upsert-Befehl Schlüssel; der Worker
sendet ihn zusammen mit den anderen Befehlen des Tasks. Der Server führt jeden
Upsert mit den Attributen des Laufs zusammen und zeichnet ein
`SearchAttributesUpserted`-Ereignis auf. Einen Schlüssel auf `null` oder auf
eine leere Zeichenkette zu setzen, entfernt ihn. Ein Replay liest das
aufgezeichnete Ereignis und sendet nichts erneut.

Jedes Beispiel registriert `OrderStatus` als `keyword`, setzt es beim Start
auf `received`, wo das SDK das kann, aktualisiert es im Workflow-Code rund um
eine Belastung und listet die Läufe auf, in denen es `charged` ist.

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
	if err := workflow.UpsertSearchAttributes(ctx, workflow.SearchAttributeKeyword("OrderStatus", "charging")); err != nil {
		return "", err
	}
	receipt, err := workflow.CallActivity(ctx, Charge, order)
	if err != nil {
		return "", err
	}
	if err := workflow.UpsertSearchAttributes(ctx, workflow.SearchAttributeKeyword("OrderStatus", "charged")); err != nil {
		return "", err
	}
	return receipt, nil
}

func StartOrder(ctx context.Context, sdk *client.Client) error {
	_, err := client.Start(ctx, sdk, ProcessOrder, client.StartOptions{
		WorkflowID:       "order-1042",
		TaskQueue:        "orders",
		SearchAttributes: map[string]any{"OrderStatus": "received"},
	}, Order{ID: "1042"})
	return err
}

func ChargedOrders(ctx context.Context, sdk *client.Client) error {
	page, err := sdk.ListWorkflows(ctx, client.ListOptions{Query: `OrderStatus = "charged"`})
	if err != nil {
		return err
	}
	for _, run := range page.Workflows {
		fmt.Println(run.WorkflowID, run.RunID)
	}
	return nil
}
```


Ein Go-Client setzt Suchattribute beim Start mit
`client.StartOptions.SearchAttributes` und filtert Workflow-Listen mit
`ListOptions.Query` danach. Im Workflow-Code nimmt
`workflow.UpsertSearchAttributes` typisierte Konstruktoren wie
`workflow.SearchAttributeKeyword` und `workflow.SearchAttributeDatetime`, und
`workflow.RemoveSearchAttribute` entfernt einen Schlüssel.
`description.SearchAttributes()` gibt die aktuellen Attribute des Laufs zurück.
Das Go SDK registriert keine Suchattribute; verwenden Sie den Client eines
anderen SDK, die CLI oder die HTTP-API, um `OrderStatus` zu registrieren. Siehe
[Memo und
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
        $context->upsertSearchAttributes(['OrderStatus' => 'charging'], ['OrderStatus' => 'keyword']);
        $receipt = $context->activity('orders.charge', [$orderId]);
        $context->upsertSearchAttributes(['OrderStatus' => 'charged'], ['OrderStatus' => 'keyword']);

        return $receipt;
    }
}

$client = new Client(
    baseUri: getenv('DURABLE_WORKFLOW_SERVER_URL'),
    token: getenv('DURABLE_WORKFLOW_AUTH_TOKEN'),
);

$client->createSearchAttribute('OrderStatus', 'keyword');
$client->startWorkflow(
    workflowType: 'orders.process',
    workflowId: 'order-1042',
    taskQueue: 'orders',
    input: ['1042'],
    searchAttributes: ['OrderStatus' => 'received'],
);
$page = $client->listWorkflows(query: "OrderStatus = 'charged'");
```


Das zweite Argument von `upsertSearchAttributes()` deklariert den Typ jedes
Werts. `describeWorkflow()` gibt die `searchAttributes` des Laufs zurück, und
`listSearchAttributes()` und `deleteSearchAttribute()` verwalten
Registrierungen. Siehe [Was der Client kann](https://php.durable-workflow.com/getting-started/client-setup/#what-the-client-can-do)
in der PHP-Dokumentation.

</TabItem>
<TabItem value="python" label="Python">

```python
from durable_workflow import Client, workflow


@workflow.defn(name="orders.process")
class OrderProcess:
    def run(self, ctx: workflow.WorkflowContext, order_id: str):
        yield ctx.upsert_search_attributes({"OrderStatus": "charging"})
        receipt = yield ctx.schedule_activity("orders.charge", [order_id])
        yield ctx.upsert_search_attributes({"OrderStatus": "charged"})
        return receipt


async def main(client: Client) -> None:
    await client.create_search_attribute("OrderStatus", "keyword")
    await client.start_workflow(
        workflow_type="orders.process",
        task_queue="orders",
        workflow_id="order-1042",
        input=["1042"],
        search_attributes={"OrderStatus": "received"},
    )
    page = await client.list_workflows(query="OrderStatus = 'charged'")
    for run in page.executions:
        print(run.workflow_id)
```


`ctx.upsert_search_attributes()` ist ein Befehl, den der Workflow-Code mit
`yield` übergibt. `describe_workflow()` gibt die `search_attributes` des Laufs
zurück. Siehe [Suchattribute](https://python.durable-workflow.com/guides/client/#list-workflows) in
der Dokumentation des Python SDK.

</TabItem>
<TabItem value="rust" label="Rust">

```rust
use durable_workflow::{Client, SearchAttributeUpdate, Worker, WorkflowListOptions};

fn register(worker: &mut Worker) {
    worker.register_workflow("orders.process", |ctx, input| async move {
        ctx.upsert_search_attributes(SearchAttributeUpdate::new().keyword("OrderStatus", "charging")?)?;
        let receipt = ctx.activity("orders.charge", input).await?;
        ctx.upsert_search_attributes(SearchAttributeUpdate::new().keyword("OrderStatus", "charged")?)?;
        Ok(receipt)
    });
}

async fn charged_orders(client: &Client) -> durable_workflow::Result<()> {
    let page = client
        .list_workflows(WorkflowListOptions::new().query("OrderStatus = 'charged'"))
        .await?;
    for run in page.workflows {
        println!("{} {}", run.workflow_id, run.run_id);
    }
    Ok(())
}
```


`SearchAttributeUpdate` setzt typisierte Werte mit `keyword`, `string`, `int`,
`float`, `bool`, `datetime` und `keyword_list` und entfernt Schlüssel mit
`delete`. `WorkflowStartOptions::search_attributes(update)` setzt sie beim
Start, wobei ein `delete` abgelehnt wird, bevor etwas gesendet wird. Das Rust
SDK registriert sie nicht. Siehe [Workflow-Listen und vollständiger
Laufverlauf](https://rust.durable-workflow.com/durable_workflow/guide/operations/index.html#find-runs-and-read-their-history)
in der Rust-Dokumentation.

</TabItem>
<TabItem value="typescript" label="TypeScript">

```ts title="search-attributes.ts"
import { Client } from '@durable-workflow/sdk/client';
import { defineActivity, defineWorkflow } from '@durable-workflow/sdk/workflow';

export const charge = defineActivity<[orderId: string], string>('orders.charge');

export const processOrder = defineWorkflow('orders.process', async (ctx, orderId: string) => {
  ctx.upsertSearchAttributes({ OrderStatus: 'charging' }, { OrderStatus: 'keyword' });
  const receipt = await ctx.activity(charge, orderId);
  ctx.upsertSearchAttributes({ OrderStatus: 'charged' }, { OrderStatus: 'keyword' });
  return receipt;
});

const client = new Client({
  endpoint: process.env.DURABLE_WORKFLOW_SERVER_URL ?? 'http://localhost:8080',
  token: process.env.DURABLE_WORKFLOW_AUTH_TOKEN,
});
await client.start(processOrder, {
  workflowId: 'order-1042',
  taskQueue: 'orders',
  args: ['1042'],
  searchAttributes: { OrderStatus: 'received' },
});

const charged = await client.listWorkflows({ query: 'OrderStatus = "charged"' });
console.log(charged.workflows.map((run) => run.workflowId));
```


Das TypeScript SDK setzt Suchattribute beim Start und aus dem Workflow-Code
und filtert Workflow-Listen danach mit `client.listWorkflows()` oder
`client.workflows()`. Es registriert keine Attribute. Verwenden Sie dafür den
Client eines anderen SDK, die CLI oder die HTTP-API. Siehe
[`ctx.upsertSearchAttributes()`](https://typescript.durable-workflow.com/api/sdk/workflow/WorkflowContext/#upsertsearchattributes)
und [`client.listWorkflows()`](https://typescript.durable-workflow.com/api/sdk/client/Client/#listworkflows) in der TypeScript-API-Referenz.

</TabItem>
</Tabs>

## Unterstützung für Suchattribute nach SDK {#search-attribute-support-by-sdk}

| Operation | Go | PHP | Python | Rust | TypeScript |
| --- | --- | --- | --- | --- | --- |
| Definitionen registrieren, auflisten und löschen | Nein | Ja | Ja | Nein | Nein |
| Beim Start setzen | Ja | Ja | Ja | Ja | Ja |
| Upsert aus dem Workflow-Code | Ja | Ja | Ja | Ja | Ja |
| Workflow-Listen filtern | Ja | Ja | Ja | Ja | Ja |

## Grenzen und Ablehnungen {#limits-and-refusals}

Der Server prüft Attribute, bevor er etwas schreibt:

- Ein Lauf hält höchstens 100 Attribute mit insgesamt 65.536 Bytes.
  Zeichenketten sind auf 2.048 Zeichen begrenzt, Keywords und Listenelemente
  auf 255. Siehe
  [Größe von Suchattributen](../constraints/structural-limits.md#search-attribute-size).
- Schlüssel in einem Upsert bestehen aus 1 bis 64 Zeichen aus Buchstaben,
  Ziffern, `_`, `.`, `:` oder `-` und sind keine Zahl. Schlüssel, die Filter
  verwenden, müssen außerdem gültige Registrierungsnamen sein; verwenden Sie
  also Buchstaben, Ziffern und `_`, beginnend mit einem Buchstaben.
- Ein ungültiger Start wird mit `422` und den fehlerhaften Feldern abgelehnt.
- Bei einem ungültigen Upsert lehnt der Server den Workflow-Task-Abschluss,
  der ihn enthält, mit `422` und dem fehlerhaften Befehlsfeld ab. Keiner der
  Befehle dieses Tasks wird aufgezeichnet, und der Lauf bleibt, wo er war, bis
  ein Worker einen gültigen Abschluss sendet.
- Jeder Upsert fügt ein `SearchAttributesUpserted`-Ereignis hinzu, daher lässt
  ein Upsert in einer Schleife die Historie wachsen.

## Sichtbarkeit und Filterung {#visibility-and-filtering}

Das Beschreiben eines Workflows liefert seine `search_attributes`, und jeder
Upsert erscheint in der Historie des Laufs und im Historienexport. Zum Filtern
übergeben Sie eine Abfrage an `GET /api/workflows?query=...`, etwa
`OrderStatus = "charged" AND StartTime >= "2026-11-14T00:00:00Z"`. Die
[Visibility-Abfragesprache](../polyglot/visibility-query-language.md) nennt die
Operatoren, die jeder Typ unterstützt, die Regeln für Anführungszeichen und die
Paginierung.

### Listenfilter für Eltern- und Kind-Workflows {#parent-child-list-filters}

Ein Kind-Workflow startet mit den Suchattributen und dem Memo seines
Eltern-Workflows und kann dann eigene upserten; siehe
[Suchattribute und Memo](./child-workflows.md#child-metadata-inheritance).
Ein Filter auf ein geerbtes Attribut trifft auf den Eltern-Workflow und auf
jeden Kind-Workflow zu, der den Wert noch trägt. Es gibt kein eingebautes
Prädikat nur für Wurzel- oder nur für Kind-Workflows: `ParentWorkflowId`,
`RootWorkflowId` und `IsChildWorkflow` sind keine Abfragefelder, und die
Registrierung eines Attributs mit einem solchen Namen befüllt es nicht. Um
Eltern- von Kind-Workflows zu unterscheiden, lassen Sie den Kind-Workflow einen
eigenen Wert upserten, etwa `IsChild = true`, oder lesen Sie den
Eltern-Workflow des Laufs aus seiner Beschreibung.

## Datums- und Zeitwerte {#repair-datetime-search-attributes}

Der Server speichert einen `datetime`-Wert als UTC-Zeitpunkt mit
Mikrosekundengenauigkeit: `2026-10-08T12:34:56.123456+02:00` wird als
`2026-10-08T10:34:56.123456Z` gespeichert. Senden Sie Zeitstempel mit einem
expliziten Offset oder `Z`; ein Zeitstempel ohne Offset wird als UTC gelesen.
Filter vergleichen Zeitpunkte, daher werden Werte, die mit unterschiedlichen
Offsets geschrieben wurden, korrekt verglichen.

## Continue-as-new {#continue-as-new}

Wird ein Lauf als neuer Lauf fortgesetzt, startet der neue Lauf mit den
Suchattributen und dem Memo des alten Laufs und kann von dort aus upserten.
Auch eine Wiederholung eines Kind-Workflows behält sie. Siehe
[Als neuer Lauf fortsetzen](./continue-as-new.md).

## Suchattribute und Memo {#search-attributes-vs-memo}

| | Suchattribute | Memo |
| --- | --- | --- |
| Setzen | Beim Start und aus dem Workflow-Code | Beim Start und aus dem Workflow-Code |
| Werte | Typisierte Skalare und Keyword-Listen | Jeder Payload-Wert |
| Für Listenfilter indiziert | Ja, wenn registriert | Nein |
| Historie | `SearchAttributesUpserted` pro Upsert | `MemoUpserted` pro Upsert |

Für strukturierte Werte, die nur angezeigt werden müssen, verwenden Sie
[Memo](./memo.md). Bestehende eingebettete Laravel-Anwendungen wechseln mit [Vom
Laravel-Paket umsteigen](/docs/laravel-adoption/) zu diesen Aufrufen.
