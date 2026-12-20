---
sidebar_position: 6
title: Workflow-ID
description: Wie der Durable Workflow Server eine Workflow-Instanz und jeden ihrer Läufe identifiziert, welche Regeln für vom Aufrufer vergebene Workflow-IDs gelten und wie Sie die IDs in Workflow- und Aktivitätscode lesen.
tags:
  - authoring
  - workflow-start
keywords:
  - Workflow-ID
  - Lauf-ID
  - Workflow-Instanz-ID
---

import Tabs from '@theme/Tabs';
import TabItem from '@theme/TabItem';

# Workflow-ID {#workflow-id}

## Instanz-IDs und Lauf-IDs {#instance-ids-and-run-ids}

Der Server identifiziert einen Workflow mit zwei IDs, die unterschiedlich lange
leben:

- Die **Workflow-ID**, auch Instanz-ID genannt, ist das stabile öffentliche
  Handle. Der Aufrufer gibt sie beim Start an oder der Server erzeugt sie, und
  sie ändert sich während der gesamten Lebensdauer des Workflows nie, auch nicht
  über Continue-as-new hinweg.
- Die **Lauf-ID** identifiziert einen Lauf dieses Workflows. Der Server vergibt
  eine neue, wenn er einen Lauf anlegt: beim ersten Start und jedes Mal, wenn
  der Workflow als neuer Lauf fortgesetzt wird.

Behandeln Sie die Workflow-ID als das Handle, das Aufrufer aufbewahren.
Behandeln Sie eine Lauf-ID als Verweis auf einen einzelnen Lauf, nützlich für
Inspektion, Fehlersuche und Audit.

## Lebenszyklus der Lauf-ID {#run-id-lifecycle}

Eine Workflow-ID kann im Lauf der Zeit viele Läufe umfassen:

- Ein Start legt den ersten Lauf und seine Lauf-ID an.
- [Continue-as-new](/docs/features/continue-as-new) schließt den aktuellen Lauf
  mit dem Status `completed` und dem Abschlussgrund `continued` und startet
  unter derselben Workflow-ID einen neuen Lauf mit einer neuen Lauf-ID.

Anfragen lösen eine Workflow-ID zu ihrem aktuellen Lauf auf. Signale, Abfragen,
Updates, Abbruch und Beendigung, die an eine Workflow-ID gesendet werden,
erreichen den neuesten Lauf, sodass Aufrufer Lauf-IDs über Continue-as-new
hinweg nicht verfolgen müssen. Signale, Updates, Abbruch und Beendigung gibt es
außerdem in einer laufbezogenen Form,
`/api/workflows/{workflowId}/runs/{runId}/...`, die der Server ablehnt, wenn
dieser Lauf nicht mehr der aktuelle ist. Verwenden Sie diese Form oder die
Methoden eines SDK für einen ausgewählten Lauf, wenn ein Befehl keinen späteren
Lauf erreichen darf. Historie, Historienexport und die Describe-Route
akzeptieren eine explizite Lauf-ID, um einen einzelnen Lauf isoliert zu
untersuchen.

Die Lauf-ID an einem Historienereignis, einer Listenzeile oder einem Export
gehört immer zu dem Lauf, dem dieser Datensatz gehört. Erwarten Sie nicht, dass
eine Lauf-ID in der Historie eines älteren Laufs mit der aktuellen Lauf-ID des
Workflows übereinstimmt.

## Benutzerdefinierte Instanz-IDs {#user-defined-instance-ids}

Eine Workflow-ID ist 1 bis 128 Zeichen lang und verwendet nur ASCII-Buchstaben,
Ziffern, `.`, `_`, `-` und `:`. Sie darf nicht `.` oder `..` sein, sodass sie
immer ein einzelnes URL-Pfadsegment bleibt. Jede andere ID lehnt der Server mit
`422` ab, bevor er etwas anlegt.

Jeder SDK-Client verlangt die Workflow-ID als Startoption; siehe
[Workflows starten](./starting-workflows.md). Ein direkter HTTP-Aufrufer kann
`workflow_id` weglassen; der Server erzeugt dann eine ID und gibt sie in der
Startantwort zurück.

### Eine vom Aufrufer vergebene ID wählen {#choosing-a-caller-supplied-id}

Wählen Sie eine ID, die genau einen Geschäftsvorgang benennt. Ein wiederholter
Versuch desselben Starts sollte diese ID wiederverwenden; ein anderer Vorgang
erhält eine neue ID. Fügen Sie ein Präfix für den Workflow-Typ und bei Bedarf
eine undurchsichtige Mandantenreferenz hinzu, um Kollisionen zwischen
Anwendungen zu vermeiden, die sich einen Server teilen. Zum Beispiel kombiniert
`order:tenant-7f2:01J9Z6K6Z2EPV5G0C3R8F4M9AN` diese Präfixe mit einem
kollisionsresistenten Bezeichner.

Workflow-IDs sind auf dem gesamten Server eindeutig, nicht pro Namespace: Ein
Start mit einer ID, die bereits in einem anderen Namespace verwendet wird, wird
mit `workflow_id_reserved_in_namespace` abgelehnt. Ein Mandantenpräfix ist eine
Namenskonvention, keine Autorisierungsgrenze; konfigurieren Sie die
[Namespace-Isolation](../polyglot/namespace-auth-workers.md) separat.

Die ID setzt die [Duplikatrichtlinie](./starting-workflows.md#duplicate-policy)
nicht außer Kraft. Der Standard `fail` lehnt einen zweiten Start ab.
`use-existing` gibt den offenen Lauf zurück, ohne einen weiteren zu starten
oder seine Argumente zu ersetzen. Eine ID, deren Lauf geschlossen ist, bleibt
unter beiden Richtlinien reserviert, und das Starten eines anderen
Workflow-Typs gibt sie nicht frei.

### IDs sind sichtbare Metadaten {#ids-are-visible-metadata}

Workflow-IDs erscheinen im Klartext in Waterline, URLs, CLI-Ausgaben, Logs,
Historienexporten und der Datenbank. Die Avro-Kodierung verbirgt sie nicht, und
[Payload-Schutz](../polyglot/payload-protection.md) versiegelt Geschäftswerte,
keine IDs. Verwenden Sie undurchsichtige Referenzen statt E-Mail-Adressen,
Namen, Zugriffstoken oder anderer personenbezogener oder geheimer Daten. Eine
nicht erratbare ID ersetzt keine Autorisierung.

## Die IDs in Workflow- und Aktivitätscode lesen {#read-the-ids}

Workflow-Code liest die IDs des Laufs, den er ausführt; sie bleiben während des
Replays gleich. Aktivitätscode liest die IDs des Laufs, der ihn geplant hat.

<Tabs groupId="sdk-language">
<TabItem value="go" label="Go" default>

```go
package orders

import (
	"context"

	dw "go.durable-workflow.com/sdk"
	"go.durable-workflow.com/sdk/worker"
	"go.durable-workflow.com/sdk/workflow"
)

type Order struct {
	ID string
}

type Receipt struct {
	OrderID    string
	WorkflowID string
	RunID      string
}

var RecordReceipt = dw.Activity[Receipt, string]("orders.record-receipt")

func receiptWorkflow(ctx workflow.Context, input Order) (string, error) {
	return workflow.CallActivity(ctx, RecordReceipt, Receipt{
		OrderID:    input.ID,
		WorkflowID: ctx.WorkflowID(),
		RunID:      ctx.RunID(),
	})
}

func recordReceipt(ctx context.Context, input Receipt) (string, error) {
	info, ok := worker.ActivityInfoFromContext(ctx)
	if !ok {
		return "", nil
	}
	// info.WorkflowID and info.RunID name the run that scheduled this activity.
	return info.RunID + ":" + input.OrderID, nil
}
```

Workflow-Code liest `ctx.WorkflowID()` und `ctx.RunID()`, und Abfrage- und
Update-Handler lesen dieselben Methoden an `workflow.ReadOnlyContext`. Eine
Aktivität liest `WorkflowID` und `RunID` aus `worker.ActivityInfoFromContext`;
`WorkflowID` ist leer, wenn der Server sie weglässt. Siehe
[Workflows](../polyglot/go.md#workflows) im Go-SDK-Leitfaden.

</TabItem>
<TabItem value="php" label="PHP">

```php
<?php

use DurableWorkflow\Attribute\Activity;
use DurableWorkflow\Attribute\Workflow;
use DurableWorkflow\Worker\ActivityContext;
use DurableWorkflow\Worker\WorkflowContext;

final class ReceiptWorkflow
{
    #[Workflow('orders.receipt')]
    public function run(WorkflowContext $context, string $orderId): string
    {
        return $context->activity('orders.record-receipt', [
            $orderId,
            $context->workflowId,
            $context->runId,
        ]);
    }
}

final class ReceiptActivities
{
    #[Activity('orders.record-receipt')]
    public function record(ActivityContext $context, string $orderId, string $workflowId, string $runId): string
    {
        // $context->workflowId and $context->runId name the run that scheduled this activity.
        return "{$context->runId}:{$orderId}";
    }
}
```

</TabItem>
<TabItem value="python" label="Python">

```python
from durable_workflow import activity, workflow


@workflow.defn(name="orders.receipt")
class ReceiptWorkflow:
    def run(self, ctx, order_id):
        identity = {"workflow_id": ctx.workflow_id, "run_id": ctx.run_id}
        return (yield ctx.schedule_activity("orders.record-receipt", [order_id, identity]))


@activity.defn(name="orders.record-receipt")
async def record_receipt(order_id: str, identity: dict) -> str:
    info = activity.context().info
    return f"{info.run_id}:{order_id}"
```

Siehe [Identität des aktuellen Workflows](../polyglot/python.md#workflow-identity).

</TabItem>
<TabItem value="rust" label="Rust">

```rust
use durable_workflow::{json, Worker};

pub fn register(worker: &mut Worker) {
    worker.register_workflow("orders.receipt", |ctx, input| async move {
        let identity = ctx.workflow_identity()?;
        let order_id = input.get(0).cloned().unwrap_or_default();
        ctx.activity(
            "orders.record-receipt",
            json!([order_id, identity.workflow_id, identity.run_id]),
        )
        .await
    });

    worker.register_activity("orders.record-receipt", |ctx, arguments| async move {
        let order_id = arguments.get(0).and_then(|value| value.as_str()).unwrap_or_default();
        Ok(json!(format!("{}:{order_id}", ctx.run_id().unwrap_or_default())))
    });
}
```

`workflow_identity()` gibt die optionalen Felder `workflow_id` und `run_id`
zurück. In einer Aktivität geben `ctx.workflow_id()` und `ctx.run_id()` `None`
zurück, wenn ein älterer Server sie weggelassen hat.

</TabItem>
<TabItem value="typescript" label="TypeScript">

Das TypeScript-SDK stellt Workflow-Code keine der beiden IDs bereit. Eine
Aktivität liest beide aus `ctx.info`. Wenn Workflow-Code die Workflow-ID
benötigt, übergeben Sie sie beim Start des Workflows als Argument.

```ts title="receipt.ts"
import { implementActivity } from '@durable-workflow/sdk/worker';
import { defineActivity } from '@durable-workflow/sdk/workflow';

export const recordReceipt = defineActivity<[orderId: string], string>('orders.record-receipt');

export const recordReceiptActivity = implementActivity(recordReceipt, (ctx, orderId) => {
  return `${ctx.info.workflowId ?? 'unknown'}/${ctx.info.runId ?? 'unknown'}:${orderId}`;
});
```

</TabItem>
</Tabs>

Auf Client-Seite gibt ein Start ein Handle zurück, das beide IDs enthält, und
jedes SDK kann ein Handle für eine bestehende Workflow-ID erzeugen; siehe
[Workflow-Status](./workflow-status.md#read-a-runs-status).
