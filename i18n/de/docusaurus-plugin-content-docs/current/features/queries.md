---
sidebar_position: 2
title: Abfragen
description: Lesen Sie den Zustand eines Workflows auf dem Durable Workflow Server, ohne ihn zu ändern, mit Abfrage-Handlern in Go, PHP, Python, Rust und TypeScript sowie den Regeln des Servers für Routing, Timeouts und Ablehnungen.
tags:
  - queries
  - visibility
keywords:
  - Workflow-Abfrage
  - Abfrage-Handler
  - Workflow-Zustand lesen
---

import Tabs from '@theme/Tabs';
import TabItem from '@theme/TabItem';

# Abfragen {#queries}

Eine Abfrage stellt einem Workflow-Lauf eine benannte Frage und gibt die
Antwort zurück. Sie ändert den Lauf nicht und fügt seiner Historie nichts
hinzu. Verwenden Sie eine Abfrage, um den Fortschritt eines Laufs anzuzeigen,
etwa die Phase einer Bestellung. Verwenden Sie ein [Signal](./signals.md) oder
ein [Update](./updates.md), um den Lauf zu ändern, und
[Suchattribute](./search-attributes.md), um Läufe anhand eines Werts zu finden.

## Was der Server mit einer Abfrage macht {#what-the-server-does-with-a-query}

Eine Abfrage ist `POST /api/workflows/{workflowId}/query/{queryName}` auf der
[Control Plane](../polyglot/server-api-reference.md#workflow-commands). Sie
richtet sich an den aktuellen Lauf. Die laufbezogene Form,
`/api/workflows/{workflowId}/runs/{runId}/query/{queryName}`, richtet sich an
jeden aufbewahrten Lauf, auch an einen, der geschlossen ist oder als neuer
Lauf fortgesetzt wurde.

Der Server führt selbst keinen Workflow-Code aus. Er:

1. prüft Name und Argumente gegen den Abfragevertrag, der im
   `WorkflowStarted`-Ereignis des Laufs aufgezeichnet ist;
2. stellt einen kurzlebigen Abfrage-Task in die Task-Queue des Laufs;
3. wartet darauf, dass ein Worker, der Abfrageunterstützung ankündigt und
   diesen Workflow-Typ ausführen kann, die Historie des Laufs erneut abspielt
   und den Handler aufruft;
4. gibt das Ergebnis des Handlers als `result` zurück, zusammen mit
   `workflow_id`, `run_id` und `query_name`.

Eine Abfrage liest Historie, die der Server bereits festgeschrieben hat. Ein
Signal oder Update, das der Server angenommen, der Worker aber noch nicht
angewendet hat, ist nicht Teil der Antwort. In den Lauf wird nichts
geschrieben, daher erscheint eine Abfrage nie in der Historie und weckt den
Workflow nie auf.

Der Server lehnt eine Abfrage ab oder lässt sie fehlschlagen, wenn:

| Ablehnung | Status und `reason` |
| --- | --- |
| Im Namespace kein solcher Workflow oder kein solcher Lauf existiert. | `404`, `instance_not_found` |
| Der Lauf Abfragen deklariert, diese aber nicht. | `404`, `rejected_unknown_query` |
| Die Argumente nicht zu den deklarierten Parametern der Abfrage passen. | `422`, `invalid_query_arguments`, mit `validation_errors` |
| Die Historienaufbewahrung die Historie des Laufs bereinigt hat. | `409`, `query_history_unavailable` |
| Kein aktiver Worker der Task-Queue des Laufs Abfragen für diesen Workflow unterstützt. | `409`, `query_worker_unavailable` oder `query_worker_incompatible` |
| Bis zum Abfrage-Timeout kein Platz für eine weitere offene Abfrage frei wird. Ein Namespace hat 16 davon in jedem Server-Prozess. | `429`, `query_task_queue_full`; siehe [Task-Warteschlangenzulassung](../polyglot/task-queue-admission.md) |
| Vor dem Abfrage-Timeout kein Worker den Task übernommen oder der Worker nicht geantwortet hat. | `504`, `query_task_not_claimed`, `query_worker_execution_timeout` oder `query_worker_timeout` |
| Der Handler eine Ausnahme geworfen oder einen Fehler zurückgegeben hat. | `409`, der Fehlergrund des Workers, standardmäßig `query_rejected`, mit seiner Meldung |

Das Abfrage-Timeout beträgt `DW_QUERY_TASK_TIMEOUT` Sekunden, standardmäßig 45.
Es zählt ab der Anfrage, auch während sie auf einen Worker oder einen Platz
wartet. Solange kein kompatibler Worker
verfügbar ist, versucht der Server es bis zum Timeout erneut, bevor er mit
`query_worker_unavailable` antwortet. Siehe
[Worker-Protokoll und Abfragetransport](../polyglot/server-config-reference.md#worker-protocol-and-query-transport).

## Eine Abfrage beantworten {#answer-a-query}

Jedes Beispiel beantwortet eine Abfrage `current-stage` am Workflow
`orders.approval` und ruft sie von einem Client aus auf.

<Tabs groupId="sdk-language">
<TabItem value="go" label="Go" default>

```go
package orders

import (
	"context"
	"errors"

	dw "go.durable-workflow.com/sdk"
	"go.durable-workflow.com/sdk/client"
	"go.durable-workflow.com/sdk/worker"
	"go.durable-workflow.com/sdk/workflow"
)

type Order struct{ ID string }

type Approval struct{ By string }

type Stage struct{ Name string }

type stageKey struct{}

var (
	ApproveOrder = dw.Workflow[Order, string]("orders.approval")
	Approve      = dw.Signal[Approval]("approve")
	CurrentStage = dw.Query[dw.Unit, Stage]("current-stage")
)

func Register(registry *worker.Registry) error {
	return errors.Join(
		worker.RegisterWorkflow(registry, ApproveOrder, func(ctx workflow.Context, order Order) (string, error) {
			stage := &Stage{Name: "waiting-for-approval"}
			ctx = workflow.WithValue(ctx, stageKey{}, stage)
			approval, err := workflow.AwaitSignal(ctx, Approve)
			if err != nil {
				return "", err
			}
			stage.Name = "approved"
			return approval.By, nil
		}),
		worker.RegisterSignal(registry, ApproveOrder, Approve, nil),
		worker.RegisterQuery(registry, ApproveOrder, CurrentStage, func(ctx workflow.ReadOnlyContext, _ dw.Unit) (Stage, error) {
			stage, ok := ctx.Value(stageKey{}).(*Stage)
			if !ok {
				return Stage{Name: "starting"}, nil
			}
			return *stage, nil
		}),
	)
}

func ReadStage(ctx context.Context, sdk *client.Client) (Stage, error) {
	handle, err := client.SelectWorkflow[string](ctx, sdk, "order-1042")
	if err != nil {
		return Stage{}, err
	}
	return client.Query(ctx, handle, CurrentStage, dw.Unit{})
}
```


Der Handler erhält einen `workflow.ReadOnlyContext` mit den Werten, die der
erneut abgespielte Workflow in seinen Kontext gelegt hat. Er kann keine
Aktivitäten aufrufen und nicht warten. Siehe
[Abfragen](https://go.durable-workflow.com/sdk/worker/#RegisterQuery) in der
Go-Dokumentation.

</TabItem>
<TabItem value="php" label="PHP">

```php
<?php

use DurableWorkflow\Attribute\Query;
use DurableWorkflow\Attribute\Signal;
use DurableWorkflow\Attribute\Workflow;
use DurableWorkflow\Client;
use DurableWorkflow\Worker\QueryContext;
use DurableWorkflow\Worker\WorkflowContext;

final class OrderApprovalWorkflow
{
    #[Workflow('orders.approval')]
    public function run(WorkflowContext $context, string $orderId): string
    {
        $context->waitCondition(
            static fn (): bool => $context->signals('approve') !== [],
            key: 'order-approved',
        );

        return $context->signals('approve')[0][0];
    }

    #[Signal('approve')]
    public function approve(string $approvedBy): void
    {
    }

    // Reads the run's committed history and returns the answer.
    #[Query('current-stage')]
    public function currentStage(QueryContext $context): string
    {
        foreach ($context->events('SignalReceived') as $event) {
            if (($event['payload']['signal_name'] ?? null) === 'approve') {
                return 'approved';
            }
        }

        return 'waiting-for-approval';
    }
}

$client = new Client(
    baseUri: getenv('DURABLE_WORKFLOW_SERVER_URL'),
    token: getenv('DURABLE_WORKFLOW_AUTH_TOKEN'),
);

$stage = $client->queryWorkflow('order-1042', 'current-stage');
```


Eine `#[Query]`-Methode läuft auf einer neuen Instanz der Klasse, nicht auf dem
Zustand des erneut abgespielten Workflows. Sie erhält einen `QueryContext` mit
der ID des Laufs und seiner festgeschriebenen Historie und berechnet ihre
Antwort daraus. `Worker::registerQuery()` fügt einen Abfrage-Handler ohne
Attribut hinzu. Siehe [Query-Ergebnisse mit
Binärwerten](https://php.durable-workflow.com/build/messages/#return-bytes-from-a-query)
in der PHP-Dokumentation.

</TabItem>
<TabItem value="python" label="Python">

```python
from durable_workflow import Client, workflow


@workflow.defn(name="orders.approval")
class OrderApproval:
    def __init__(self) -> None:
        self.stage = "waiting-for-approval"
        self.approved_by: str | None = None

    @workflow.signal("approve")
    def approve(self, approved_by: str) -> None:
        self.approved_by = approved_by
        self.stage = "approved"

    # Runs against state rebuilt by replaying the run's history.
    @workflow.query("current-stage")
    def current_stage(self) -> str:
        return self.stage

    def run(self, ctx: workflow.WorkflowContext, order_id: str):
        yield ctx.wait_condition(lambda: self.approved_by is not None, key="order-approved")
        return self.approved_by


async def read_stage(client: Client) -> str:
    receipt = await client.query_workflow("order-1042", "current-stage")
    return receipt["result"]
```


Eine `@workflow.query`-Methode läuft auf der Workflow-Instanz, nachdem der
Worker den Lauf erneut abgespielt hat, und liest daher dieselben Attribute wie
der Workflow-Code. Sie darf sie nicht ändern. Siehe
[Signale, Abfragen und Updates](https://python.durable-workflow.com/guides/messages/)
in der Dokumentation des Python SDK.

</TabItem>
<TabItem value="rust" label="Rust">

```rust
use durable_workflow::{json, Client, QueryContext, Worker};

fn register(worker: &mut Worker) -> durable_workflow::Result<()> {
    worker.register_workflow("orders.approval", |ctx, _input| async move {
        let approval = ctx.next_signal("approve").await?;
        Ok(approval[0].clone())
    });
    worker.declare_workflow_signal::<(String,)>("orders.approval", "approve")?;
    // Runs against the run's replayed history and returns the answer.
    worker.register_query("orders.approval", "current-stage", |ctx: QueryContext, _args| async move {
        let stage = if ctx.signals("approve").is_empty() { "waiting-for-approval" } else { "approved" };
        Ok(json!(stage))
    });
    Ok(())
}

async fn read_stage(client: &Client) -> durable_workflow::Result<()> {
    let stage = client.query_workflow("order-1042", "current-stage", json!([])).await?;
    println!("{stage}");
    Ok(())
}
```


Ein `register_query`-Handler erhält einen `QueryContext` mit der Eingabe des
Laufs, seinen festgeschriebenen Signalen und seiner Historie.
`register_replayed_query` spielt den Workflow stattdessen in einen Zustandswert
ab, den der Handler liest. Siehe [Workflow-Listen und vollständiger
Laufverlauf](https://rust.durable-workflow.com/durable_workflow/guide/operations/index.html#find-runs-and-read-their-history)
in der Rust-Dokumentation.

</TabItem>
<TabItem value="typescript" label="TypeScript">

```ts title="queries.ts"
import { Client } from '@durable-workflow/sdk/client';
import { defineQuery, defineSignal, defineWorkflow } from '@durable-workflow/sdk/workflow';

export const approve = defineSignal<[approvedBy: string]>('approve');
export const currentStage = defineQuery<[], string>('current-stage');

export const orderApproval = defineWorkflow(
  'orders.approval',
  async (ctx, orderId: string) => {
    let stage = 'waiting-for-approval';
    ctx.setQueryHandler(currentStage, () => stage);
    const [approvedBy] = await ctx.waitForSignal(approve);
    stage = 'approved';
    return approvedBy;
  },
  { signals: [approve], queries: [currentStage] },
);

const client = new Client({
  endpoint: process.env.DURABLE_WORKFLOW_SERVER_URL ?? 'http://localhost:8080',
  token: process.env.DURABLE_WORKFLOW_AUTH_TOKEN,
});
const stage = await client.handle<string>('order-1042').query(currentStage);
```


Der Handler liest die Variablen des erneut abgespielten Workflows und gibt
seine Antwort synchron zurück. Er darf keinen Zustand ändern. Ein
fehlgeschlagener Handler wirft im Client `WorkflowQueryFailedError`. Siehe
[`ctx.setQueryHandler()`](https://typescript.durable-workflow.com/api/sdk/workflow/WorkflowContext/#setqueryhandler) in der TypeScript-API-Referenz.

</TabItem>
</Tabs>

## Abfrageunterstützung nach SDK {#query-support-by-sdk}

| Operation | Go | PHP | Python | Rust | TypeScript |
| --- | --- | --- | --- | --- | --- |
| Handler liest den Zustand des erneut abgespielten Workflows | Ja, über Kontextwerte | Nein; er liest die festgeschriebene Historie | Ja | Mit `register_replayed_query` | Ja |
| Handler liest die festgeschriebene Historie | Nein | `QueryContext` | Nein | `QueryContext` | Nein |
| Einen bestimmten Lauf abfragen | `client.SelectRun` | Argument `runId` | Nein; nur den aktuellen Lauf | `query_workflow_run` | Nein; nur den aktuellen Lauf |

## Einen Abfrage-Handler schreiben {#write-a-query-handler}

- Halten Sie den Handler schnell und frei von Seiteneffekten. Er läuft auf
  einem Worker, während eines kurzlebigen Tasks, möglicherweise viele Male.
- Ein Handler kann keine Aktivitäten, Timer oder anderen dauerhaften
  Operationen starten, und nichts, was er tut, wird aufgezeichnet.
- Geben Sie nur zurück, was der Aufrufer braucht. Die Antwort wird wie andere
  Werte in der [Payload-Hülle](../polyglot/avro-value-protocol.md)
  übertragen.
- Deklarieren Sie die Abfrage. Sobald der Lauf irgendeine Abfrage deklariert,
  lehnt der Server Namen ab, die er nicht deklariert. Es zählen die
  Deklarationen des Workers, der den letzten Workflow-Task des Laufs abgeschlossen
  hat. Eine Abfrage, die ein neuer Worker hinzufügt, ist also verfügbar, sobald
  dieser Worker einen Task des Laufs abgeschlossen hat.

Eine Abfrage liest den Lauf über einen Worker. Um viele Läufe zu filtern oder
aufzulisten, zeichnen Sie den Wert stattdessen als
[Suchattribut](./search-attributes.md) auf, und verwenden Sie für den Status
eines Laufs [Workflow-Status](../defining-workflows/workflow-status.md).
