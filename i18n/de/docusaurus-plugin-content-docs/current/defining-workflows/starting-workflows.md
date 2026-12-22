---
sidebar_position: 3
title: Workflows starten
description: Starten Sie einen Workflow auf dem Durable Workflow Server über den Go-, PHP-, Python-, Rust- oder TypeScript-Client, mit Workflow-ID, Task-Queue, Argumenten, Duplikatrichtlinie, Memo, Suchattributen und Timeouts.
tags:
  - authoring
  - workflow-start
  - visibility
keywords:
  - Workflow starten
  - Duplikatrichtlinie für Workflows
  - Startoptionen für Durable Workflow
---

import Tabs from '@theme/Tabs';
import TabItem from '@theme/TabItem';

# Workflows starten {#starting-workflows}

Ein Client startet einen Workflow, indem er den Server bittet, einen Lauf eines
registrierten Workflow-Typs in einer Task-Queue anzulegen. Der Start kehrt
zurück, sobald der Server den Lauf aufgezeichnet hat. Er wartet nicht auf einen
Worker. Jeder Worker, der die Queue abfragt und den Typ registriert, führt den
Workflow aus.

## Was der Server aufzeichnet und ablehnt {#what-the-server-records-and-refuses}

Ein Start ist `POST /api/workflows` auf der
[Control Plane](../polyglot/server-api-reference.md#workflow-control-plane).
Wird er angenommen, führt der Server in einer Transaktion Folgendes aus:

- Er reserviert die Workflow-ID im Namespace oder erzeugt eine, wenn die
  Anfrage keine nennt.
- Er legt den ersten Lauf mit einer neuen Lauf-ID und dem Status `pending` an.
- Er zeichnet den Startbefehl sowie die Historienereignisse `StartAccepted` und
  `WorkflowStarted` mit Typ, Task-Queue, kodierten Argumenten, Memo,
  Suchattributen und Fristen auf.
- Er erzeugt den ersten Workflow-Task in der Task-Queue.

Die Antwort enthält `workflow_id`, `run_id` und ein `outcome`: `started_new`
oder `returned_existing_active`, wenn die Duplikatrichtlinie einen bereits
offenen Lauf zurückgegeben hat.

Der Server lehnt einen Start ab und legt keinen Lauf an, wenn:

| Ablehnung | Status und `reason` |
| --- | --- |
| Die Workflow-ID bereits verwendet wird und die [Duplikatrichtlinie](#duplicate-policy) den Start ablehnt. | `409`, `instance_already_started`. Die Ablehnung wird zusätzlich als `StartRejected`-Ereignis am bestehenden Lauf aufgezeichnet. |
| Die Workflow-ID in einem anderen Namespace reserviert ist. | `409`, `workflow_id_reserved_in_namespace` |
| Jeder aktive Worker an der Task-Queue sich im Drain befindet. | `409`, `task_queue_draining` |
| Ein Feld ungültig ist, zum Beispiel eine Workflow-ID, die gegen die [ID-Regeln](./workflow-id.md#user-defined-instance-ids) verstößt, eine unbekannte Duplikatrichtlinie oder ein Suchattributwert, der nicht zu seinem registrierten Typ passt. | `422` mit den fehlerhaften Feldern |
| Der Anfragetext größer als das Payload-Limit ist. | `413`, `payload_too_large` |

## Duplikatrichtlinie {#duplicate-policy}

`duplicate_policy` legt fest, was geschieht, wenn die Workflow-ID bereits
verwendet wird. Beide Richtlinien legen einen Lauf an, wenn die ID unbenutzt
ist.

| Richtlinie | Die ID hat einen offenen Lauf | Der Lauf der ID ist geschlossen |
| --- | --- | --- |
| `fail` (Standard) | Start ablehnen. | Start ablehnen. |
| `use-existing` | Den offenen Lauf zurückgeben, ohne einen weiteren zu starten. Seine ursprünglichen Argumente bleiben wirksam. | Start ablehnen. |

Keine der beiden Richtlinien öffnet einen geschlossenen Lauf erneut oder
ersetzt einen Lauf. Verwenden Sie für eine neue Ausführung eine neue
Workflow-ID.

Der Server zeichnet einen solchen Start am bestehenden Lauf auf: einen
abgelehnten als
[`StartRejected`](../polyglot/history-events.md#startrejected) und einen, den
`use-existing` mit dem offenen Lauf beantwortet, als zweites
[`StartAccepted`](../polyglot/history-events.md#startaccepted). Keines der beiden
gibt dem Lauf einen Workflow-Task.

:::note TypeScript-SDK vor 0.4.6

Aktualisieren Sie auf 0.4.7 oder neuer. Bis einschließlich 0.4.5 hält ein
abgelehnter Start den offenen Lauf an: Seine Workflow-Tasks schlagen von da an
fehl. Verwenden Sie bis zur Aktualisierung `use-existing`. Damit wird der Start
nicht abgelehnt, solange der Lauf offen ist.

Nach der Aktualisierung gehen Läufe, die beim Warten angehalten wurden, von
selbst weiter. Läufe, deren Workflow-Task gerade ausgeführt wurde, als der Start
abgelehnt wurde, brauchen zusätzlich `handle.repair()`.

:::

## Einen Workflow starten {#start-a-workflow}

Jedes Beispiel startet `orders.process` mit der Workflow-ID `order-1042` in der
Task-Queue `orders` und wartet dann auf das Ergebnis.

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

`client.StartOptions` nimmt außerdem `RunTimeout` und `SearchAttributes`
entgegen, und `handle.StartOutcome` meldet, ob der Start einen Lauf erstellt
oder einen offenen Lauf zurückgegeben hat. Ein abgelehnter Start gibt einen
`*client.Error` zurück, dessen `Code` der `reason` des Servers ist.
`sdk.StartNamed` startet einen Workflow per Name mit positionellen Argumenten.
Siehe [Startoptionen](../polyglot/go.md#start-options) im Go-SDK-Leitfaden.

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

`startWorkflow()` nimmt außerdem `runTimeoutSeconds` und `searchAttributes`
entgegen. Ein abgelehnter Start wirft eine `ServerException`, deren `reason`
der Grund des Servers ist. Siehe [Einen Workflow starten und untersuchen](../polyglot/php.md#start-and-inspect-a-workflow).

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

`start_workflow()` nimmt außerdem `run_timeout_seconds` und `search_attributes`
entgegen. Ein abgelehnter doppelter Start löst `WorkflowAlreadyStarted` aus.
Siehe [Workflow-Operationen](../polyglot/python.md#workflow-operations).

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

`Client::start_workflow` startet mit der Standardrichtlinie `fail` des Servers,
und `start_workflow_with_options` ergänzt die Ausführungs- und Lauf-Timeouts,
das Memo und die Suchattribute. Das Löschen eines Suchattributs wird abgelehnt,
bevor der Start gesendet wird. Ein abgelehnter Start gibt `Error::Http` mit dem
Status `409` zurück. Siehe
[Mit vom Server durchgesetzten Workflow-Timeouts starten](../polyglot/rust.md#start-with-server-enforced-workflow-timeouts).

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

`client.start()` nimmt eine `defineWorkflow`-Referenz oder einen Typnamen
entgegen, außerdem `runTimeoutSeconds`, `businessKey` und `searchAttributes`.
Ein abgelehnter Start wirft einen `ServerError`, dessen `reason` der Grund des
Servers ist. Siehe [Einen Workflow mit dem Client starten](../polyglot/typescript.md#client).

</TabItem>
</Tabs>

## Startoptionen nach SDK {#start-options-by-sdk}

| Startfeld | Go | PHP | Python | Rust | TypeScript |
| --- | --- | --- | --- | --- | --- |
| `workflow_id`, `task_queue`, Argumente | Ja | Ja | Ja | Ja | Ja |
| `duplicate_policy` | Ja | Ja | Ja | Ja | Ja |
| `execution_timeout_seconds`, `run_timeout_seconds` | Ja | Ja | Ja | Ja | Ja |
| `memo` | Ja | Ja | Ja | Ja | Ja |
| `search_attributes` | Ja | Ja | Ja | Ja | Ja |
| `business_key` | Nein | Nein | Nein | Nein | Ja |

Jeder SDK-Client verlangt eine Workflow-ID. Ein direkter HTTP-Aufrufer kann sie
weglassen und die erzeugte ID aus der Antwort lesen. Wie Sie eine ID wählen,
beschreibt [Workflow-ID](./workflow-id.md); Argumente behandelt
[Daten übergeben](./passing-data.md), und die übrigen Felder beschreiben
[Zeitlimits](../features/timeouts.md), [Memo](../features/memo.md) und
[Suchattribute](../features/search-attributes.md).

Um einen Workflow zu starten und ihm in einer Anfrage ein Signal zuzustellen,
verwenden Sie Signal-with-Start; siehe [Signale](../features/signals.md).
