---
sidebar_position: 1
title: Workflows
description: Definieren Sie einen Workflow-Typ im Go-, PHP-, Python-, Rust- oder TypeScript-SDK, registrieren Sie ihn auf einem Worker und halten Sie seinen Code für den Durable Workflow Server Replay-sicher.
tags:
  - authoring
  - workflows
  - determinism
keywords:
  - Durable-Workflow-Definition
  - Workflow-Typname
  - deterministischer Workflow-Code
---

import Tabs from '@theme/Tabs';
import TabItem from '@theme/TabItem';

# Workflows {#workflows}

Ein Workflow ist dauerhafter Orchestrierungscode. Sie schreiben ihn mit einem
der SDKs für Go, PHP, Python, Rust oder TypeScript und führen ihn auf Ihrem
eigenen Worker aus. Der selbst gehostete Server führt niemals Workflow-Code
aus. Er speichert die Historie jedes Laufs, übergibt Workflow-Tasks an Worker,
die die Task-Queue des Laufs abfragen, und zeichnet die Befehle auf, die diese
Worker zurücksenden.

## Was der Server aufzeichnet {#what-the-server-records}

- **Einen Typnamen.** Jeder Workflow wird unter einem String-Typnamen von 1 bis
  255 Bytes registriert und gestartet, etwa `orders.process`. Die Historie
  speichert diesen Namen, niemals einen Klassen-, Funktions- oder Modulpfad.
  Ein in einem SDK geschriebener Workflow kann daher von jedem anderen SDK
  unter demselben Namen gestartet oder als Kind-Workflow aufgerufen werden.
- **Die Historie eines Laufs.** Das Starten eines Workflows zeichnet ein
  `WorkflowStarted`-Ereignis mit dem Typ, der Task-Queue und der kodierten
  Eingabe auf und erzeugt den ersten Workflow-Task. Jeder Workflow-Task, den
  der Worker abschließt, fügt die zurückgegebenen Befehle, etwa das Planen
  einer Aktivität oder das Starten eines Timers, als typisierte
  Historienereignisse hinzu.
- **Workflow-Tasks, kein Workflow-Code.** Ein Workflow-Task enthält die
  Historie des Laufs. Der Worker spielt die Workflow-Funktion gegen diese
  Historie bis zu ihrem nächsten dauerhaften Aufruf erneut ab und gibt dann die
  neuen Befehle zurück. Wenn eine Aktivität endet oder ein Timer auslöst,
  erzeugt der Server den nächsten Workflow-Task, und jeder Worker an der Queue,
  der den Typ registriert, kann ihn übernehmen.

Der Server lehnt den Abschluss eines Workflow-Tasks ab, der gegen seine Regeln
verstößt, zum Beispiel einen, der zu groß ist oder ein
[strukturelle Grenze](../constraints/structural-limits.md) überschreiten würde.
Ein abgelehnter Abschluss zeichnet nichts auf.

## Einen Workflow definieren und registrieren {#define-and-register}

Jedes Beispiel definiert einen Workflow `orders.process`, der eine Aktivität
`orders.charge` aufruft, und registriert dann beide auf einem Worker, der die
Task-Queue `orders` abfragt. Der Worker verbindet sich über die
[gemeinsamen Umgebungsvariablen](../polyglot/sdk-environment.md) mit dem Server.

<Tabs groupId="sdk-language">
<TabItem value="go" label="Go" default>

Ein Go-Workflow ist eine Funktion, die einen `workflow.Context` und eine
Eingabe-Struct entgegennimmt. Eine typisierte Referenz bindet den Wire-Namen an
die Go-Typen.

```go
package orders

import (
	"context"
	"os"

	dw "go.durable-workflow.com/sdk"
	"go.durable-workflow.com/sdk/worker"
	"go.durable-workflow.com/sdk/workflow"
)

type Order struct {
	ID     string
	Amount int64
}

var (
	ProcessOrder = dw.Workflow[Order, string]("orders.process")
	Charge       = dw.Activity[Order, string]("orders.charge")
)

func processOrder(ctx workflow.Context, order Order) (string, error) {
	return workflow.CallActivity(ctx, Charge, order)
}

func charge(_ context.Context, order Order) (string, error) {
	return "receipt-" + order.ID, nil
}

func Run(ctx context.Context) error {
	var registry worker.Registry
	if err := worker.RegisterWorkflow(&registry, ProcessOrder, processOrder); err != nil {
		return err
	}
	if err := worker.RegisterActivity(&registry, Charge, charge); err != nil {
		return err
	}
	w := worker.New(&registry, worker.Config{
		Endpoint:  os.Getenv("DURABLE_WORKFLOW_SERVER_URL"),
		Token:     os.Getenv("DURABLE_WORKFLOW_AUTH_TOKEN"),
		TaskQueue: "orders",
	})
	return w.Run(ctx)
}
```

Siehe [Workflows](https://go.durable-workflow.com/sdk/workflow/) in der
Go-Dokumentation.

</TabItem>
<TabItem value="php" label="PHP">

Ein PHP-Workflow ist eine mit `#[Workflow]` markierte Methode. Ihr erster
Parameter ist der `WorkflowContext`; die übrigen Parameter erhalten die
Argumente des Workflows in ihrer Reihenfolge.

```php
<?php

use DurableWorkflow\Attribute\Activity;
use DurableWorkflow\Attribute\Workflow;
use DurableWorkflow\Client;
use DurableWorkflow\Worker;
use DurableWorkflow\Worker\ActivityContext;
use DurableWorkflow\Worker\WorkflowContext;

final class OrderWorkflow
{
    #[Workflow('orders.process')]
    public function run(WorkflowContext $context, string $orderId, int $amount): string
    {
        return $context->activity('orders.charge', [$orderId, $amount]);
    }
}

final class OrderActivities
{
    #[Activity('orders.charge')]
    public function charge(ActivityContext $context, string $orderId, int $amount): string
    {
        return "receipt-{$orderId}";
    }
}

$client = new Client(
    baseUri: getenv('DURABLE_WORKFLOW_SERVER_URL'),
    token: getenv('DURABLE_WORKFLOW_AUTH_TOKEN'),
);

Worker::create($client, 'orders')
    ->register(OrderWorkflow::class, OrderActivities::class)
    ->run();
```

`Worker::registerWorkflow()` und `registerActivity()` registrieren stattdessen
ein Callable unter einem Typnamen. Näheres steht in der
PHP-Dokumentation für [Laravel](https://php.durable-workflow.com/frameworks/laravel/#choose-an-explicit-list-of-classes) und [Symfony](https://php.durable-workflow.com/frameworks/symfony/).

</TabItem>
<TabItem value="python" label="Python">

Ein Python-Workflow ist eine mit `@workflow.defn` dekorierte Klasse. Ihre
Methode `run` ist ein Generator: Sie gibt jeden dauerhaften Befehl per `yield`
aus und erhält das Ergebnis des Befehls.

```python
import asyncio
import os

from durable_workflow import Client, Worker, activity, workflow


@workflow.defn(name="orders.process")
class OrderWorkflow:
    def run(self, ctx, order_id, amount):
        return (yield ctx.schedule_activity("orders.charge", [order_id, amount]))


@activity.defn(name="orders.charge")
async def charge(order_id: str, amount: int) -> str:
    return f"receipt-{order_id}"


async def main():
    async with Client(
        os.environ["DURABLE_WORKFLOW_SERVER_URL"],
        token=os.environ["DURABLE_WORKFLOW_AUTH_TOKEN"],
    ) as client:
        worker = Worker(
            client,
            task_queue="orders",
            workflows=[OrderWorkflow],
            activities=[charge],
        )
        await worker.run()


asyncio.run(main())
```

`async def run` wird nicht unterstützt. Siehe
[Workflows definieren](https://python.durable-workflow.com/guides/workflows/) in
der Dokumentation des Python SDK.

</TabItem>
<TabItem value="rust" label="Rust">

Ein Rust-Workflow ist eine asynchrone Closure, die unter ihrem Typnamen
registriert wird. Sie erhält einen `WorkflowContext` und die Argumente des
Workflows als JSON-Array.

```rust
use durable_workflow::{json, Client, Worker};

#[tokio::main]
async fn main() -> Result<(), Box<dyn std::error::Error>> {
    let client = Client::builder(std::env::var("DURABLE_WORKFLOW_SERVER_URL")?)
        .token(std::env::var("DURABLE_WORKFLOW_AUTH_TOKEN").ok())
        .build()?;
    let mut worker = Worker::new(client, "orders");

    worker.register_workflow("orders.process", |ctx, input| async move {
        ctx.activity("orders.charge", input).await
    });
    worker.register_activity("orders.charge", |_ctx, arguments| async move {
        let order_id = arguments.get(0).and_then(|value| value.as_str()).unwrap_or_default();
        Ok(json!(format!("receipt-{order_id}")))
    });

    worker.run().await?;
    Ok(())
}
```

`Worker::register_typed_workflow` und `register_typed_activity_args` dekodieren
Argumente in Rust-Typen. Siehe die
[Rust-Dokumentation](https://rust.durable-workflow.com/durable_workflow/guide/activities/index.html#more-than-one-argument).

</TabItem>
<TabItem value="typescript" label="TypeScript">

Ein TypeScript-Workflow ist eine `async`-Funktion, die einen `WorkflowContext`
und die Argumente des Workflows entgegennimmt. `defineWorkflow` gibt ihr einen
Wire-Namen.

```ts title="workflows.ts"
import { defineActivity, defineWorkflow } from '@durable-workflow/sdk/workflow';

export const charge = defineActivity<[orderId: string, amount: number], string>('orders.charge');

export const processOrder = defineWorkflow('orders.process', async (ctx, orderId: string, amount: number) => {
  return ctx.activity(charge, orderId, amount);
});
```

```ts title="worker.ts"
import { implementActivity, Worker } from '@durable-workflow/sdk/worker';
import { charge, processOrder } from './workflows.ts';

const worker = new Worker({
  endpoint: process.env.DURABLE_WORKFLOW_SERVER_URL ?? 'http://localhost:8080',
  token: process.env.DURABLE_WORKFLOW_AUTH_TOKEN,
  taskQueue: 'orders',
  workflows: [processOrder],
  activities: [implementActivity(charge, (_ctx, orderId, _amount) => `receipt-${orderId}`)],
});

await worker.run();
```

Siehe [Workflows und Aktivitäten definieren](../polyglot/typescript.md#define)
im TypeScript-SDK-Leitfaden.

</TabItem>
</Tabs>

Ein Worker registriert beim Start die Typnamen, die er bedient. Ein Lauf wartet
in seiner Task-Queue, bis ein Worker, der seinen Typ registriert, diese Queue
abfragt.

## Workflow-Code Replay-sicher halten {#replay-safe}

Der Worker spielt einen Workflow bei jedem Workflow-Task vom Beginn seiner
Historie an erneut ab, und jeder Worker kann den nächsten Task übernehmen.
Workflow-Code muss daher bei derselben Historie jedes Mal dieselben dauerhaften
Aufrufe in derselben Reihenfolge ausführen:

- Rufen Sie externe Systeme aus [Aktivitäten](./activities.md) auf, nicht aus
  dem Workflow.
- Warten Sie mit den dauerhaften Timern und Bedingungswartevorgängen des SDK,
  nicht mit dem Sleep der Programmiersprache.
- Lesen Sie Zeit, Zufallswerte und IDs über die Replay-sicheren Hilfsfunktionen
  des SDK oder einen [Seiteneffekt](../features/side-effects.md).

[Workflow-Einschränkungen](../constraints/workflow-constraints.md) listet die
Regeln und Hilfsfunktionen für jedes SDK auf, und
[Funktionsweise](../how-it-works.md) zeigt einen Lauf von Anfang bis Ende.

Wenn Sie Workflows mit der eingebetteten Laravel-Bibliothek ausführen, siehe
[Vom Laravel-Paket umsteigen](/docs/laravel-adoption/).
