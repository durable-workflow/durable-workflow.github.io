---
sidebar_position: 3
title: Einen Workflow starten
description: Starten Sie einen Workflow aus Go, PHP, Python, Rust oder TypeScript, wählen Sie seine ID und legen Sie fest, was geschieht, wenn die ID schon verwendet wird.
tags:
  - client
  - workflow-id
keywords:
  - Workflow starten
  - Workflow-ID
  - Lauf-ID
  - doppelter Start
---

import Tabs from '@theme/Tabs';
import TabItem from '@theme/TabItem';

# Einen Workflow starten {#starting-workflows}

Ein Client bittet den Server, einen Workflow eines bestimmten Typs in einer
Task-Queue zu starten. Der Aufruf kehrt zurück, sobald der Server den Start
aufgezeichnet hat. Dafür muss noch kein Worker laufen.

## Beispiel {#start-a-workflow}

Jedes Beispiel startet `orders.process` mit der ID `order-1042` und wartet auf
das Ergebnis.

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

</TabItem>
</Tabs>

Alle fünf SDKs nehmen ein [Memo](../features/memo.md),
[Suchattribute](../features/search-attributes.md) und
[Zeitlimits](../features/timeouts.md) für den ganzen Workflow entgegen. Wie Sie
einen Workflow mit einem einzigen Aufruf starten und ihm ein Signal senden,
steht unter [Signale](../features/signals.md#signal-with-start).

## Eine Workflow-ID wählen {#choosing-a-caller-supplied-id}

Benennen Sie die ID nach der Sache, um die es im Workflow geht, etwa
`order-1042`. Weiß Ihr Programm nicht, ob ein Start angekommen ist, kann es
denselben Start noch einmal senden, ohne dass ein zweiter Workflow entsteht.

- Eine ID hat 1 bis 128 Zeichen: ASCII-Buchstaben, Ziffern, `.`, `_`, `-` und
  `:`.
- Sie ist auf dem ganzen Server eindeutig, nicht nur in Ihrem Namespace. Teilen
  sich mehrere Anwendungen einen Server, stellen Sie ein Präfix voran.
- Sie ist nicht geheim. Sie erscheint in Waterline, in Adressen, Logs und
  Exporten. Namen, E-Mail-Adressen und Tokens gehören nicht hinein.

## Wenn die ID schon verwendet wird {#duplicate-policy}

| Duplikatrichtlinie | Ein Workflow mit dieser ID ist offen | Er ist beendet |
| --- | --- | --- |
| `fail` (Standard) | Der Start wird abgelehnt. | Der Start wird abgelehnt. |
| `use-existing` | Sie bekommen den offenen Workflow. Ihre neue Eingabe wird ignoriert. | Der Start wird abgelehnt. |

Eine Workflow-ID wird nicht wieder frei, wenn der Workflow beendet ist.
Verwenden Sie eine neue, etwa `order-1042-retry`.

Die Ablehnung nennt `instance_already_started`. In Python ist es die Exception
`WorkflowAlreadyStarted`. Die anderen SDKs melden den Grund des Servers in ihrem
üblichen Fehler.

## Workflow-ID und Lauf-ID {#instance-ids-and-run-ids}

Die Workflow-ID bleibt während der ganzen Lebensdauer eines Workflows gleich.
Ein Workflow kann nacheinander mehrere Läufe haben, denn
[Continue-as-new](../features/continue-as-new.md) beendet einen Lauf und startet
den nächsten. Der Server gibt jedem Lauf eine eigene Lauf-ID.

Signale, Abfragen, Updates und Abbrüche gehen an den neuesten Lauf, wenn Sie nur
die Workflow-ID angeben. Das ist fast immer das, was Sie wollen. Mit einer
Lauf-ID sehen Sie sich einen bestimmten Lauf an.

Ein Workflow und seine Aktivitäten können beide auslesen:

| SDK | In einem Workflow | In einer Aktivität |
| --- | --- | --- |
| Go | `ctx.WorkflowID()`, `ctx.RunID()` | `worker.ActivityInfoFromContext(ctx)` `.WorkflowID`, `.RunID` |
| PHP | `$context->workflowId`, `$context->runId` | `$context->workflowId`, `$context->runId` |
| Python | `ctx.workflow_id`, `ctx.run_id` | `activity.context().info` `.workflow_id`, `.run_id` |
| Rust | `ctx.workflow_identity()?` `.workflow_id`, `.run_id` | `ctx.workflow_id()`, `ctx.run_id()` |
| TypeScript | `ctx.workflowId`, `ctx.runId` | `ctx.info.workflowId`, `ctx.info.runId` |

## Weitere Ablehnungen {#what-the-server-records-and-refuses}

| Grund | Was Sie tun |
| --- | --- |
| `workflow_id_reserved_in_namespace` | Ein anderer Namespace verwendet die ID. Wählen Sie eine andere. |
| `task_queue_draining` | Alle Worker der Queue sind dabei, sich zu beenden. Starten Sie einen neuen Worker oder versuchen Sie es später noch einmal. |
| `payload_too_large` | Übergeben Sie statt der Daten eine ID oder einen Link. Siehe [Daten übergeben](./passing-data.md). |
| Status `422` | Die Antwort nennt das fehlerhafte Feld. |
