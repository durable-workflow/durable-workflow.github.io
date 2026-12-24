---
sidebar_position: 3
title: Ihr zweiter Workflow
description: Bauen Sie auf dem Schnellstart auf, mit Wiederholungen, einer Freigabe von außen, einem Worker-Neustart und einer sicheren Codeänderung, in Go, PHP, Python, Rust oder TypeScript.
tags:
  - getting-started
  - Go
  - PHP
  - Python
  - Rust
  - TypeScript
---

import Tabs from '@theme/Tabs';
import TabItem from '@theme/TabItem';

# Ihr zweiter Workflow {#your-second-workflow}

Im [Schnellstart](./quickstart.md) lief ein Workflow von Anfang bis Ende durch.
Diese Seite zeigt, wofür Sie einen Workflow einsetzen: für Arbeit, die
fehlschlägt und wiederholt wird, für eine Entscheidung von außen, für einen
Worker, der mittendrin stoppt, und für neuen Code, während noch Läufe offen sind.

Das Beispiel ist eine Bestellung. Der Workflow prüft den Bestand, wartet, bis
jemand die Bestellung freigibt, und versendet sie.

## Bevor Sie beginnen {#before-you-begin}

- Arbeiten Sie zuerst den [Schnellstart](./quickstart.md) durch, aber lassen Sie
  den letzten Schritt aus, das Aufräumen. Diese Seite verwendet seinen Server und
  seinen Projektordner.
- Installieren Sie die [CLI](./polyglot/cli.mdx) und geben Sie an, wo der Server
  läuft:

```bash
curl -fsSL https://durable-workflow.com/install.sh | sh
export DURABLE_WORKFLOW_SERVER_URL=http://localhost:8080
export DURABLE_WORKFLOW_AUTH_TOKEN=dev-token
```

Verlangt das Installationsprogramm noch einen Schritt, führen Sie ihn aus, bevor Sie weitermachen.

## 1. Den Worker starten {#run-the-worker}

Dieses Programm ist nur ein Worker. Es läuft dauerhaft und übernimmt die Arbeit
für alle Bestellungen.

<Tabs groupId="sdk-language">
<TabItem value="go" label="Go" default>

Speichern Sie das als `main.go`:

```go title="main.go"
package main

import (
	"context"
	"crypto/rand"
	"errors"
	"fmt"
	"log"
	"os"
	"os/signal"
	"syscall"
	"time"

	dw "go.durable-workflow.com/sdk"
	"go.durable-workflow.com/sdk/worker"
	"go.durable-workflow.com/sdk/workflow"
)

type Order struct {
	OrderID string `json:"order_id"`
}

type Approval struct {
	By string `json:"by"`
}

var (
	ProcessOrder = dw.Workflow[Order, string]("orders.process")
	CheckStock   = dw.Activity[Order, string]("orders.check-stock")
	Ship         = dw.Activity[Order, string]("orders.ship")
	Approve      = dw.Signal[Approval]("approve")
)

var options = workflow.ActivityOptions{
	StartToCloseTimeout: 30 * time.Second,
	RetryPolicy: &workflow.ActivityRetryPolicy{
		MaxAttempts: 5,
		Backoff:     []time.Duration{2 * time.Second},
	},
}

func processOrder(ctx workflow.Context, order Order) (string, error) {
	if _, err := workflow.CallActivityWithOptions(ctx, CheckStock, order, options); err != nil {
		return "", err
	}
	approval, err := workflow.AwaitSignal(ctx, Approve)
	if err != nil {
		return "", err
	}
	parcel, err := workflow.CallActivityWithOptions(ctx, Ship, order, options)
	if err != nil {
		return "", err
	}
	return fmt.Sprintf("%s, approved by %s", parcel, approval.By), nil
}

func checkStock(ctx context.Context, order Order) (string, error) {
	info, _ := worker.ActivityInfoFromContext(ctx)
	fmt.Printf("check stock for %s, attempt %d\n", order.OrderID, info.AttemptNumber)
	if info.AttemptNumber < 3 {
		return "", errors.New("the stock service doesn't answer")
	}
	return "in stock", nil
}

func ship(_ context.Context, order Order) (string, error) {
	fmt.Printf("ship %s\n", order.OrderID)
	return order.OrderID + " shipped", nil
}

func main() {
	var registry worker.Registry
	if err := errors.Join(
		worker.RegisterActivity(&registry, CheckStock, checkStock),
		worker.RegisterActivity(&registry, Ship, ship),
		worker.RegisterWorkflow(&registry, ProcessOrder, processOrder),
		// Tells the Server that this workflow accepts the signal.
		worker.RegisterSignal(&registry, ProcessOrder, Approve,
			func(workflow.Context, Approval) error { return nil }),
	); err != nil {
		log.Fatal(err)
	}

	ctx, stop := signal.NotifyContext(context.Background(), os.Interrupt, syscall.SIGTERM)
	defer stop()
	w := worker.New(&registry, worker.Config{
		Endpoint: "http://localhost:8080", Token: "dev-token",
		TaskQueue: "orders", WorkerID: "orders-" + rand.Text(),
	})
	fmt.Println("The worker is running. Stop it with Ctrl+C.")
	if err := w.Run(ctx); err != nil && ctx.Err() == nil {
		log.Fatal(err)
	}
}
```

Führen Sie es aus:

```bash
go run .
```

</TabItem>
<TabItem value="php" label="PHP">

Speichern Sie das als `worker.php`:

```php title="worker.php"
<?php

declare(strict_types=1);

require __DIR__.'/vendor/autoload.php';

use DurableWorkflow\Attribute\Activity;
use DurableWorkflow\Attribute\Signal;
use DurableWorkflow\Attribute\Workflow;
use DurableWorkflow\Client;
use DurableWorkflow\Worker;
use DurableWorkflow\Worker\ActivityContext;
use DurableWorkflow\Worker\WorkflowContext;

final class ProcessOrder
{
    private const OPTIONS = [
        'start_to_close_timeout' => 30,
        'retry_policy' => ['max_attempts' => 5, 'backoff_seconds' => [2]],
    ];

    /** @param array{order_id: string} $order */
    #[Workflow('orders.process')]
    public function run(WorkflowContext $context, array $order): string
    {
        $context->activity('orders.check-stock', [$order], self::OPTIONS);

        $context->waitCondition(
            static fn (): bool => $context->signals('approve') !== [],
            key: 'order-approved',
        );
        [$approval] = $context->signals('approve')[0];

        $parcel = $context->activity('orders.ship', [$order], self::OPTIONS);

        return "{$parcel}, approved by {$approval['by']}";
    }

    /**
     * Tells the Server that this workflow accepts the signal.
     *
     * @param array{by: string} $approval
     */
    #[Signal('approve')]
    public function approve(array $approval): void
    {
    }
}

final class OrderActivities
{
    /** @param array{order_id: string} $order */
    #[Activity('orders.check-stock')]
    public function checkStock(ActivityContext $context, array $order): string
    {
        echo "check stock for {$order['order_id']}, attempt {$context->attemptNumber}\n";
        if ($context->attemptNumber < 3) {
            throw new RuntimeException("the stock service doesn't answer");
        }

        return 'in stock';
    }

    /** @param array{order_id: string} $order */
    #[Activity('orders.ship')]
    public function ship(ActivityContext $context, array $order): string
    {
        echo "ship {$order['order_id']}\n";

        return "{$order['order_id']} shipped";
    }
}

echo "The worker is running. Stop it with Ctrl+C.\n";
Worker::create(new Client('http://localhost:8080', token: 'dev-token'), 'orders')
    ->register(ProcessOrder::class, OrderActivities::class)
    ->run();
```

Führen Sie es aus:

```bash
php worker.php
```

</TabItem>
<TabItem value="python" label="Python">

Speichern Sie das als `worker.py`:

```python title="worker.py"
import asyncio

from durable_workflow import ActivityRetryPolicy, Client, Worker, activity, workflow

OPTIONS = {
    "start_to_close_timeout": 30,
    "retry_policy": ActivityRetryPolicy(max_attempts=5, backoff_seconds=[2]),
}


@workflow.defn(name="orders.process")
class ProcessOrder:
    def __init__(self) -> None:
        self.approval: dict | None = None

    @workflow.signal("approve")
    def approve(self, approval: dict) -> None:
        self.approval = approval

    def run(self, ctx: workflow.WorkflowContext, order: dict):
        yield ctx.schedule_activity("orders.check-stock", [order], **OPTIONS)
        yield ctx.wait_condition(lambda: self.approval is not None, key="order-approved")
        parcel = yield ctx.schedule_activity("orders.ship", [order], **OPTIONS)
        return f"{parcel}, approved by {self.approval['by']}"


@activity.defn(name="orders.check-stock")
async def check_stock(order: dict) -> str:
    attempt = activity.context().info.attempt_number
    print(f"check stock for {order['order_id']}, attempt {attempt}")
    if attempt < 3:
        raise RuntimeError("the stock service doesn't answer")
    return "in stock"


@activity.defn(name="orders.ship")
async def ship(order: dict) -> str:
    print(f"ship {order['order_id']}")
    return f"{order['order_id']} shipped"


async def main() -> None:
    async with Client("http://localhost:8080", token="dev-token") as client:
        worker = Worker(
            client,
            task_queue="orders",
            workflows=[ProcessOrder],
            activities=[check_stock, ship],
        )
        print("The worker is running. Stop it with Ctrl+C.")
        await worker.run()


asyncio.run(main())
```

Aktivieren Sie zuerst die virtuelle Umgebung: `. .venv/bin/activate`.

Führen Sie es aus:

```bash
python worker.py
```

</TabItem>
<TabItem value="rust" label="Rust">

Speichern Sie das als `src/main.rs`:

```rust title="src/main.rs"
use std::time::Duration;

use durable_workflow::{ActivityOptions, ActivityRetryPolicy, Client, Error, Result, Worker, json};

fn options() -> ActivityOptions {
    ActivityOptions::new()
        .start_to_close_timeout(Duration::from_secs(30))
        .retry_policy(ActivityRetryPolicy::new(5).backoff_intervals([Duration::from_secs(2)]))
}

#[tokio::main]
async fn main() -> Result<()> {
    let client = Client::builder("http://localhost:8080")
        .token(Some("dev-token".to_string()))
        .build()?;
    let mut worker = Worker::new(client, "orders");

    worker.register_workflow("orders.process", |ctx, input| async move {
        let order = input[0].clone();
        ctx.activity_with_options("orders.check-stock", options(), json!([order.clone()]))
            .await?;
        let approval = ctx.next_signal("approve").await?;
        let parcel = ctx
            .activity_with_options("orders.ship", options(), json!([order]))
            .await?;
        let by = approval[0]["by"].as_str().unwrap_or_default();
        Ok(json!(format!(
            "{}, approved by {by}",
            parcel.as_str().unwrap_or_default()
        )))
    });
    // Tells the Server that this workflow accepts the signal.
    worker.declare_workflow_signals("orders.process", &["approve"])?;

    worker.register_activity("orders.check-stock", |ctx, input| async move {
        let attempt = ctx.retry_info().attempt_number();
        let order_id = input[0]["order_id"].as_str().unwrap_or_default();
        println!("check stock for {order_id}, attempt {attempt}");
        if attempt < 3 {
            return Err(Error::activity_handler("the stock service doesn't answer"));
        }
        Ok(json!("in stock"))
    });
    worker.register_activity("orders.ship", |_ctx, input| async move {
        let order_id = input[0]["order_id"].as_str().unwrap_or_default();
        println!("ship {order_id}");
        Ok(json!(format!("{order_id} shipped")))
    });

    println!("The worker is running. Stop it with Ctrl+C.");
    worker.run_until(durable_workflow::stop_signal()).await?;
    Ok(())
}
```

Führen Sie es aus:

```bash
cargo run
```

</TabItem>
<TabItem value="typescript" label="TypeScript">

Speichern Sie das als `worker.ts`:

```ts title="worker.ts"
import { implementActivity, Worker } from '@durable-workflow/sdk/worker';
import { defineActivity, defineSignal, defineWorkflow, withActivityOptions } from '@durable-workflow/sdk/workflow';

type Order = { order_id: string };

const options = { startToCloseTimeout: 30, retryPolicy: { maxAttempts: 5, backoffSeconds: [2] } };
const checkStock = defineActivity<[order: Order], string>('orders.check-stock');
const ship = defineActivity<[order: Order], string>('orders.ship');
const approve = defineSignal<[approval: { by: string }]>('approve');

const processOrder = defineWorkflow(
  'orders.process',
  async (ctx, order: Order) => {
    await ctx.activity(withActivityOptions(checkStock, options), order);
    const [approval] = await ctx.waitForSignal(approve);
    const parcel = await ctx.activity(withActivityOptions(ship, options), order);
    return `${parcel}, approved by ${approval.by}`;
  },
  { signals: [approve] },
);

const worker = new Worker({
  endpoint: 'http://localhost:8080',
  token: 'dev-token',
  taskQueue: 'orders',
  workflows: [processOrder],
  activities: [
    implementActivity(checkStock, (ctx, order) => {
      console.log(`check stock for ${order.order_id}, attempt ${ctx.info.attemptNumber}`);
      if (ctx.info.attemptNumber < 3) throw new Error("the stock service doesn't answer");
      return 'in stock';
    }),
    implementActivity(ship, (_ctx, order) => {
      console.log(`ship ${order.order_id}`);
      return `${order.order_id} shipped`;
    }),
  ],
});

const stop = new AbortController();
process.once('SIGINT', () => stop.abort());
console.log('The worker is running. Stop it with Ctrl+C.');
await worker.run({ signal: stop.signal });
```

Führen Sie es aus:

```bash
node worker.ts
```

</TabItem>
</Tabs>

Lassen Sie den Worker laufen und verwenden Sie für die nächsten Schritte ein
zweites Terminal. Setzen Sie die beiden Variablen von oben auch dort.

## 2. Eine Bestellung starten {#start-an-order}

```bash
dw workflow:start --type=orders.process --task-queue=orders \
  --workflow-id=order-1 --input='[{"order_id":"order-1"}]'
```

`--input` ist die Liste der Argumente des Workflows. Die Task-Queue verbindet den
Workflow mit Ihrem Worker, deshalb müssen beide denselben Namen verwenden.

Der Worker zeigt, wie eine fehlschlagende Aktivität wiederholt wird:

```text
check stock for order-1, attempt 1
check stock for order-1, attempt 2
check stock for order-1, attempt 3
```

Das Programm lässt die ersten beiden Versuche fehlschlagen, deshalb protokolliert der
Worker auch zwei Fehler. Die Optionen im Code erlauben fünf Versuche im Abstand von
zwei Sekunden und geben jedem 30 Sekunden. Nach dem letzten Versuch käme der Fehler in
Ihrem Workflow an, und ein Workflow, der ihn nicht behandelt, schlägt fehl.

## 3. Den Worker neu starten, während die Bestellung wartet {#restart-the-worker}

Die Bestellung wartet jetzt auf ihre Freigabe:

```bash
dw workflow:describe order-1
```

Stoppen Sie den Worker mit Strg+C und starten Sie ihn mit demselben Befehl neu.
Die Bestellung ist noch da, denn ihr Zustand liegt auf dem Server. Der Worker
prüft auch den Bestand nicht noch einmal, weil dieses Ergebnis schon
aufgezeichnet ist.

Lief eine Aktivität, als ihr Worker ausfiel, geht sie nach Ablauf ihrer 30
Sekunden erneut an einen Worker. Dafür braucht es die Wiederholungsrichtlinie:
Ohne sie hat die Aktivität ihren einzigen Versuch verbraucht.

## 4. Die Bestellung freigeben {#approve-the-order}

```bash
dw workflow:signal order-1 approve --input='[{"by":"Ada"}]'
dw workflow:describe order-1
```

Der Worker gibt `ship order-1` aus. Die Bestellung ist abgeschlossen, und ihre
Ausgabe ist `order-1 shipped, approved by Ada`. In
[Waterline](http://localhost:8080/waterline/) sehen Sie jeden Schritt, auch die
beiden fehlgeschlagenen Versuche.

Ihr eigenes Programm sendet Signale mit seinem SDK. Siehe
[Signale](./features/signals.md).

## 5. Den Code ändern, während eine Bestellung wartet {#change-the-code}

Starten Sie eine zweite Bestellung und lassen Sie sie auf ihre Freigabe warten:

```bash
dw workflow:start --type=orders.process --task-queue=orders \
  --workflow-id=order-2 --input='[{"order_id":"order-2"}]'
```

Neue Bestellungen sollen vor der Freigabe fünf Sekunden pausieren. Ein Worker
setzt einen offenen Lauf fort, indem er Ihren Code mit den aufgezeichneten
Ergebnissen noch einmal durchläuft. `order-2` muss also dieselben Schritte
vorfinden wie zuvor. Darum kümmert sich `patched`: Es ist wahr für neue Läufe und
falsch für einen Lauf, der diese Stelle schon hinter sich hat.

<Tabs groupId="sdk-language">
<TabItem value="go" label="Go" default>

Fügen Sie das über der Zeile mit `workflow.AwaitSignal` ein:

```go
if workflow.Patched(ctx, "pause-before-approval") {
	if err := workflow.Sleep(ctx, 5*time.Second); err != nil {
		return "", err
	}
}
```

</TabItem>
<TabItem value="php" label="PHP">

Fügen Sie das über der Zeile mit `$context->waitCondition` ein:

```php
if ($context->patched('pause-before-approval')) {
    $context->sleep(5);
}
```

</TabItem>
<TabItem value="python" label="Python">

Fügen Sie das über der Zeile mit `ctx.wait_condition` ein:

```python
if (yield ctx.patched("pause-before-approval")):
    yield ctx.sleep(5)
```

</TabItem>
<TabItem value="rust" label="Rust">

Fügen Sie das über der Zeile mit `ctx.next_signal` ein:

```rust
if ctx.patched("pause-before-approval")? {
    ctx.sleep(Duration::from_secs(5)).await?;
}
```

</TabItem>
<TabItem value="typescript" label="TypeScript">

Fügen Sie das über der Zeile mit `ctx.waitForSignal` ein:

```js
if (await ctx.patched('pause-before-approval')) {
  await ctx.sleep(5);
}
```

</TabItem>
</Tabs>

Starten Sie den Worker neu, geben Sie `order-2` frei und starten Sie `order-3`:

```bash
dw workflow:signal order-2 approve --input='[{"by":"Ada"}]'
dw workflow:start --type=orders.process --task-queue=orders \
  --workflow-id=order-3 --input='[{"order_id":"order-3"}]'
```

`order-2` wird ohne Pause versendet. `order-3` pausiert zuerst und wartet dann auf
ihre eigene Freigabe.

Wenn Sie `patched` vergessen, bleibt `order-2` dort stehen, wo der Code nicht mehr
passt. Waterline zeigt „Replay blocked“ und die Stelle in Ihrem Code an.
Korrigieren Sie den Code oder kehren Sie zum alten zurück, und starten Sie den Worker
neu. Der Lauf geht dann von selbst weiter, spätestens nach einer Minute. Um es
sofort zu versuchen, führen Sie `dw workflow:repair order-2` aus.

Ein Signal, das in der Zwischenzeit eintrifft, geht nicht verloren. Die Regeln für
größere Änderungen stehen unter [Versionierung](./features/versioning.md).

## Wenn etwas nicht vorankommt {#when-something-does-not-move}

```bash
dw debug workflow order-2
```

Das zeigt, worauf der Lauf wartet. Es findet auch die häufigsten Ursachen: Es
läuft kein Worker, der Worker verwendet eine andere Task-Queue, oder der Typ hat
einen anderen Namen.

## Nächste Schritte {#next-steps}

- [Aktivitätsoptionen](./defining-workflows/activities.md#options): alle Timeouts und
  Einstellungen für Wiederholungen.
- [Fehler und Wiederherstellung](./failures-and-recovery.md): was passiert, wenn
  etwas ausfällt, und wie Sie im Code damit umgehen.
- [Workflow-Einschränkungen](./constraints/workflow-constraints.md): was
  Workflow-Code nicht darf, zum Beispiel die Uhr lesen.
- Der Leitfaden für Ihre Sprache: [Go](./polyglot/go.md),
  [PHP](./polyglot/php.md), [Python](./polyglot/python.md),
  [Rust](./polyglot/rust.md), [TypeScript](./polyglot/typescript.md).
- Wenn Sie fertig sind, entfernen Sie den Server mit den
  [Befehlen zum Aufräumen](./quickstart.md#clean-up).
