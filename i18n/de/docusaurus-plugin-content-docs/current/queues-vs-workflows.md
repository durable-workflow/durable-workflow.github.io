---
sidebar_position: 2.2
title: Queues und Workflows im Vergleich
description: Wann eine Job-Queue wie Sidekiq, Celery, BullMQ oder SQS das richtige Werkzeug ist, woran Sie erkennen, dass ein Prozess ihr entwachsen ist, und was sich mit einem dauerhaften Workflow ändert.
tags:
  - concepts
  - queues
  - workflows
keywords:
  - Hintergrundjobs Queue oder Workflow-Engine
  - Alternative zu Sidekiq Celery BullMQ SQS
  - mehrstufige Hintergrundjobs
  - Teilausfall in der Job-Queue
  - Workflow Orchestrierung und Choreografie
---

import Tabs from '@theme/Tabs';
import TabItem from '@theme/TabItem';

# Queues und Workflows im Vergleich {#queues-vs-workflows}

Eine Job-Queue führt eine Aufgabe später und auf einem anderen Rechner aus und versucht es bei einem Fehler erneut. Ein dauerhafter Workflow merkt sich, wie weit ein Prozess mit mehreren Schritten gekommen ist, und macht nach einem Absturz, einem Deployment oder einer langen Wartezeit an dieser Stelle weiter.

**Bleiben Sie bei der Queue**, wenn jeder Job für sich allein steht. **Nehmen Sie einen Workflow**, wenn es Ihnen um den ganzen Prozess geht und Sie schon Code schreiben, der sich merkt, wie weit jeder einzelne ist.

Viele Teams nutzen beides. Eine Queue, die funktioniert, müssen Sie nicht ersetzen.

## Wann eine Queue das richtige Werkzeug ist {#when-a-queue-is-enough}

Bleiben Sie bei Ihrer Queue, wenn das meiste davon zutrifft:

- **Ein Job, eine Wirkung.** Eine E-Mail senden, ein Bild verkleinern, einen Cache aktualisieren, einen Webhook zustellen.
- **Eine komplette Wiederholung schadet nicht.** Läuft der ganze Job noch einmal, kommt dasselbe heraus.
- **Niemand wartet auf das Ergebnis.** Kein späterer Schritt hängt davon ab, was der Job zurückgegeben hat.
- **Durchsatz ist Ihnen wichtiger als Historie.** Ein Workflow schreibt jeden Schritt in eine Datenbank. Ein Schritt kostet daher mehr als eine Nachricht in der Queue.

Queues können auch mehr als einzelne Jobs. [Sidekiq-Batches](https://github.com/sidekiq/sidekiq/wiki/Batches) (eine Funktion von Sidekiq Pro) rufen einen Callback auf, wenn eine Gruppe von Jobs fertig ist. Mit [Celery Canvas](https://docs.celeryq.dev/en/stable/userguide/canvas.html) bauen Sie Chains, Groups und Chords. In [BullMQ Flows](https://docs.bullmq.io/guide/flows/) wartet ein Eltern-Job auf seine Kinder. Ist Ihr Prozess eine feste Kette oder ein Fan-out mit einem Callback, reicht Ihnen vielleicht schon eines davon.

## Woran Sie merken, dass die Queue nicht mehr reicht {#tipping-points}

| Was Ihnen auffällt | Was fehlt | Weiterlesen |
| --- | --- | --- |
| Eine Wiederholung führt Schritte noch einmal aus, die schon geklappt haben | Eine Aufzeichnung jedes abgeschlossenen Schritts | [Teilausfälle](#partial-failures) |
| Eine Spalte `status` und ein Cronjob, der sie abklappert | Ein Prozess, der von selbst aufwacht | [Statusspalten und Aufräumjobs](#status-and-cron) |
| Jobs, die tagelang schlafen, pollen oder sich selbst wieder einreihen | Eine Wartezeit, die keinen Worker belegt | [Lange Wartezeiten und Freigaben](#long-waits) |
| Eine Funktion, der die Zeit ausgeht | Arbeit, die nicht an einem einzigen Aufruf hängt | [Zeitlimits bei Serverless](#serverless-timeouts) |
| Niemand kann sagen, warum eine Bestellung hängt | Ein Ort, an dem der ganze Prozess steht | [Choreografie und Orchestrierung](#choreography-vs-orchestration) |

### Teilausfälle {#partial-failures}

Ein Job belastet eine Karte, reserviert Ware und beauftragt einen Kurier. Der Lagerdienst ist nicht erreichbar, also schlägt der Job fehl, und die Queue startet ihn wieder von vorn. Jetzt wird die Karte noch einmal belastet.

Queues machen daraus kein Geheimnis. [Sidekiq](https://github.com/sidekiq/sidekiq/wiki/Best-Practices) führt einen Job mindestens einmal aus und fordert Sie auf, ihn idempotent zu machen. [BullMQ](https://docs.bullmq.io/patterns/idempotent-jobs) empfiehlt Jobs, die so atomar und einfach wie möglich sind. [Standard-Queues von Amazon SQS](https://docs.aws.amazon.com/AWSSimpleQueueService/latest/SQSDeveloperGuide/standard-queues-at-least-once-delivery.html) können eine Nachricht mehr als einmal zustellen.

Also teilen Sie den Job auf, oder Sie speichern eine Schrittnummer und überspringen, was schon erledigt ist. BullMQ beschreibt diesen zweiten Ansatz als [Process Step Jobs](https://docs.bullmq.io/patterns/process-step-jobs): Der Job hält seinen aktuellen Schritt in den eigenen Daten fest und verzweigt danach. Für zwei oder drei Schritte funktioniert das gut. Danach pflegen Sie eine kleine Workflow-Engine.

Ein Workflow speichert jeden abgeschlossenen Schritt für Sie. Wiederholt wird nur der Schritt, der fehlgeschlagen ist, und zwar höchstens so oft, wie Sie es festlegen.

### Statusspalten und Aufräumjobs {#status-and-cron}

Eine Tabelle `orders` bekommt eine Spalte `status`. Dann kommen `status_changed_at`, `attempts` und `locked_by` dazu. Ein Cronjob sucht Zeilen, die zu lange auf `pending` stehen. Ein zweiter findet die Zeilen, die der erste übersehen hat.

Der Prozess steckt jetzt in den Lücken zwischen diesen Abfragen, und jede neue Regel bringt eine weitere Abfrage mit. In einem Workflow sind Wartezeit und Frist Codezeilen direkt neben dem Schritt, zu dem sie gehören. Siehe [Eine Statusspalte und ihren Cronjob ersetzen](./workflow-patterns.md#status-column-and-cron).

### Lange Wartezeiten und Freigaben {#long-waits}

„In drei Tagen erinnern, falls bis dahin keine Antwort da ist“ fällt einer Queue schwer, denn die Nachricht muss bis dahin irgendwo liegen:

- Die [Celery-Dokumentation](https://docs.celeryq.dev/en/stable/userguide/calling.html#eta-and-countdown) rät für weit entfernte Zeitpunkte von `eta` und `countdown` ab, weil Worker diese Tasks sofort abholen und im Speicher halten.
- [Nachrichten-Timer in SQS](https://docs.aws.amazon.com/AWSSimpleQueueService/latest/SQSDeveloperGuide/sqs-message-timers.html) verzögern eine Nachricht um Minuten, nicht um Tage. Für längere Zeiträume verweist AWS auf EventBridge Scheduler.
- [Sidekiq](https://github.com/sidekiq/sidekiq/wiki/Scheduled-Jobs) und [BullMQ](https://docs.bullmq.io/guide/jobs/delayed) können einen Job für später einplanen, aber das „falls bis dahin keine Antwort da ist“ müssen Sie weiterhin selbst schreiben.

Ein Workflow wartet auf einen [dauerhaften Timer](./features/timers.md), auf ein [Signal](./features/signals.md) oder auf das, was von beiden [zuerst eintritt](./features/condition-waits.md#wait-with-a-time-limit). Das Warten übernimmt der Server, es belegt also keinen Worker. Siehe [Freigaben mit Frist](./workflow-patterns.md#approval-with-deadline).

### Zeitlimits bei Serverless {#serverless-timeouts}

Eine Serverless-Funktion darf nur eine bestimmte Zeit laufen. Bei [AWS Lambda](https://docs.aws.amazon.com/lambda/latest/dg/configuration-timeout.html) stellen Sie den Timeout selbst ein, bis zu einer festen Obergrenze. Arbeit, die länger dauert, müssen Sie in Stücke schneiden, die später wieder zueinanderfinden.

Mit einem Workflow startet die Funktion den Prozess und kehrt zurück. Siehe [Arbeit abgeben, die eine Funktion nicht schafft](./workflow-patterns.md#serverless-timeout). Wenn Sie ganz bei AWS bleiben möchten, sehen Sie sich auch Lambda durable functions und Step Functions an; der [Vergleich der Engines](./comparing-workflow-engines.md#cloud-state-machines) behandelt beide.

### Choreografie und Orchestrierung {#choreography-vs-orchestration}

Bei der **Choreografie** reagiert jeder Dienst auf Ereignisse und veröffentlicht eigene. Die Abrechnung empfängt `order.placed` und sendet `payment.captured`; das Lager empfängt das und sendet `stock.reserved`. Die Dienste bleiben unabhängig, und das passt gut, wenn sie es wirklich sind: Analyse, Suchindex und Benachrichtigungen können alle auf eine Bestellung reagieren, ohne dass die Bestellung davon wissen muss.

Schwieriger wird es, wenn die Schritte voneinander abhängen. Der Prozess existiert dann nur als Summe seiner Abonnements. Wer wissen will, was nach der Zahlung passiert oder warum diese Bestellung stehen geblieben ist, muss mehrere Codebasen lesen.

Bei der **Orchestrierung** ruft ein Workflow jeden Schritt auf und entscheidet, was als Nächstes kommt. Die Reihenfolge der Schritte steht in einer Funktion, und jeder Lauf hat eine Historie. Der Preis dafür: Der Workflow kennt jeden Schritt, den er aufruft.

Sie können beides mischen: Orchestrieren Sie die Schritte, die zusammenpassen müssen, und veröffentlichen Sie Ereignisse für alle anderen.

## Der Unterschied am Beispiel {#example}

Diese Bestellung hat drei Schritte: belasten, reservieren und versenden. Beim ersten Mal ist das Lager „offline“, deshalb schlägt `orders.reserve` einmal fehl. In einem einzelnen Queue-Job würde die Wiederholung die Karte noch einmal belasten. Hier wird nur die Reservierung wiederholt.

Starten Sie den lokalen Server und installieren Sie ein SDK, wie es der [Schnellstart](./quickstart.md#start-the-local-server) zeigt. Führen Sie dann eines dieser Beispiele aus. Jedes Beispiel enthält den Workflow, seine Aktivitäten, einen Worker und einen Client in einem Programm, bei PHP in zwei.

<Tabs groupId="sdk-language">
<TabItem value="go" label="Go" default>

```go
package main

import (
	"context"
	"crypto/rand"
	"errors"
	"fmt"
	"log"
	"sync/atomic"
	"time"

	dw "go.durable-workflow.com/sdk"
	"go.durable-workflow.com/sdk/client"
	"go.durable-workflow.com/sdk/worker"
	"go.durable-workflow.com/sdk/workflow"
)

type Order struct {
	ID string `json:"id"`
}

var (
	FulfillOrder = dw.Workflow[Order, string]("orders.fulfill")
	Charge       = dw.Activity[Order, string]("orders.charge")
	Reserve      = dw.Activity[Order, string]("orders.reserve")
	Ship         = dw.Activity[Order, string]("orders.ship")

	charges, reservations, shipments atomic.Int32
)

func fulfillOrder(ctx workflow.Context, order Order) (string, error) {
	retry := workflow.ActivityOptions{RetryPolicy: &workflow.ActivityRetryPolicy{
		MaxAttempts: 5, Backoff: []time.Duration{time.Second},
	}}
	if _, err := workflow.CallActivityWithOptions(ctx, Charge, order, retry); err != nil {
		return "", err
	}
	if _, err := workflow.CallActivityWithOptions(ctx, Reserve, order, retry); err != nil {
		return "", err
	}
	return workflow.CallActivityWithOptions(ctx, Ship, order, retry)
}

func charge(_ context.Context, order Order) (string, error) {
	charges.Add(1)
	return "payment-" + order.ID, nil
}

func reserve(_ context.Context, order Order) (string, error) {
	if reservations.Add(1) == 1 {
		return "", errors.New("the warehouse is offline")
	}
	return "stock-" + order.ID, nil
}

func ship(_ context.Context, order Order) (string, error) {
	shipments.Add(1)
	return "parcel-" + order.ID, nil
}

func main() {
	ctx, cancel := context.WithTimeout(context.Background(), time.Minute)
	defer cancel()
	const endpoint, token, queue = "http://localhost:8080", "dev-token", "orders-go"

	var registry worker.Registry
	if err := errors.Join(
		worker.RegisterWorkflow(&registry, FulfillOrder, fulfillOrder),
		worker.RegisterActivity(&registry, Charge, charge),
		worker.RegisterActivity(&registry, Reserve, reserve),
		worker.RegisterActivity(&registry, Ship, ship),
	); err != nil {
		log.Fatal(err)
	}
	w := worker.New(&registry, worker.Config{
		Endpoint: endpoint, Token: token, TaskQueue: queue, WorkerID: "orders-" + rand.Text(),
	})
	go func() {
		if err := w.Run(ctx); err != nil && ctx.Err() == nil {
			log.Print(err)
		}
	}()
	defer w.Stop(context.Background())

	sdk, err := client.New(client.Config{Endpoint: endpoint, Token: token})
	if err != nil {
		log.Fatal(err)
	}
	handle, err := client.Start(ctx, sdk, FulfillOrder, client.StartOptions{
		WorkflowID: "order-" + rand.Text()[:8], TaskQueue: queue,
	}, Order{ID: "1042"})
	if err != nil {
		log.Fatal(err)
	}
	result, err := handle.Result(ctx)
	if err != nil {
		log.Fatal(err)
	}
	fmt.Printf("%s: charged %d, reserved %d, shipped %d\n",
		result, charges.Load(), reservations.Load(), shipments.Load())
}
```

</TabItem>
<TabItem value="php" label="PHP">

Worker und Client sind getrennte Programme. Speichern Sie den Worker als `worker.php`:

```php
<?php

declare(strict_types=1);

require __DIR__.'/vendor/autoload.php';

use DurableWorkflow\Client;
use DurableWorkflow\Worker;
use DurableWorkflow\Worker\ActivityContext;
use DurableWorkflow\Worker\WorkflowContext;

$client = new Client('http://localhost:8080', token: 'dev-token');
$worker = new Worker($client, 'orders-php');

$worker->registerWorkflow(
    'orders.fulfill',
    static function (WorkflowContext $context, string $orderId): string {
        $retry = ['retry_policy' => ['max_attempts' => 5, 'backoff_seconds' => [1]]];
        $context->activity('orders.charge', [$orderId], $retry);
        $context->activity('orders.reserve', [$orderId], $retry);

        return $context->activity('orders.ship', [$orderId], $retry);
    },
);

$worker->registerActivity('orders.charge', static function (ActivityContext $context, string $orderId): string {
    echo "charge {$orderId}\n";

    return "payment-{$orderId}";
});

$reservations = 0;
$worker->registerActivity('orders.reserve', static function (ActivityContext $context, string $orderId) use (&$reservations): string {
    echo "reserve {$orderId}\n";
    if (++$reservations === 1) {
        throw new RuntimeException('the warehouse is offline');
    }

    return "stock-{$orderId}";
});

$worker->registerActivity('orders.ship', static function (ActivityContext $context, string $orderId): string {
    echo "ship {$orderId}\n";

    return "parcel-{$orderId}";
});

$worker->run();
```

Speichern Sie den Client als `start.php` und führen Sie ihn aus, während `php worker.php` läuft:

```php
<?php

declare(strict_types=1);

require __DIR__.'/vendor/autoload.php';

use DurableWorkflow\Client;

$client = new Client('http://localhost:8080', token: 'dev-token');
$handle = $client->startWorkflow(
    workflowType: 'orders.fulfill',
    workflowId: 'order-'.bin2hex(random_bytes(4)),
    taskQueue: 'orders-php',
    input: ['1042'],
);

echo $handle->result(timeoutSeconds: 60)."\n";
```

Der Worker gibt einmal `charge`, zweimal `reserve` und einmal `ship` aus.

</TabItem>
<TabItem value="python" label="Python">

```python
import asyncio
import uuid
from collections import Counter

from durable_workflow import ActivityRetryPolicy, Client, Worker, activity, workflow

calls = Counter()


@activity.defn(name="orders.charge")
async def charge(order_id: str) -> str:
    calls["charged"] += 1
    return f"payment-{order_id}"


@activity.defn(name="orders.reserve")
async def reserve(order_id: str) -> str:
    calls["reserved"] += 1
    if calls["reserved"] == 1:
        raise RuntimeError("the warehouse is offline")
    return f"stock-{order_id}"


@activity.defn(name="orders.ship")
async def ship(order_id: str) -> str:
    calls["shipped"] += 1
    return f"parcel-{order_id}"


@workflow.defn(name="orders.fulfill")
class FulfillOrder:
    def run(self, ctx, order_id):
        retry = ActivityRetryPolicy(max_attempts=5, backoff_seconds=[1])
        yield ctx.schedule_activity("orders.charge", [order_id], retry_policy=retry)
        yield ctx.schedule_activity("orders.reserve", [order_id], retry_policy=retry)
        return (yield ctx.schedule_activity("orders.ship", [order_id], retry_policy=retry))


async def main():
    workflow_id = f"order-{uuid.uuid4().hex[:8]}"
    async with Client("http://localhost:8080", token="dev-token") as client:
        handle = await client.start_workflow(
            workflow_type="orders.fulfill",
            task_queue="orders-python",
            workflow_id=workflow_id,
            input=["1042"],
        )
        worker = Worker(
            client,
            task_queue="orders-python",
            workflows=[FulfillOrder],
            activities=[charge, reserve, ship],
        )
        await worker.run_until(workflow_id=workflow_id, timeout=60.0)
        print(await handle.result(timeout=10.0), dict(calls))


asyncio.run(main())
```

</TabItem>
<TabItem value="rust" label="Rust">

```rust
use std::sync::atomic::{AtomicU32, Ordering::SeqCst};
use std::time::{Duration, SystemTime, UNIX_EPOCH};

use durable_workflow::{
    json, ActivityError, ActivityOptions, ActivityRetryPolicy, Client, Result, Worker,
    WorkflowResultOptions,
};

static CHARGES: AtomicU32 = AtomicU32::new(0);
static RESERVATIONS: AtomicU32 = AtomicU32::new(0);
static SHIPMENTS: AtomicU32 = AtomicU32::new(0);

#[tokio::main]
async fn main() -> Result<()> {
    let client = Client::builder("http://localhost:8080")
        .token(Some("dev-token".to_string()))
        .build()?;
    let mut worker = Worker::new(client.clone(), "orders-rust");

    worker.register_workflow("orders.fulfill", |ctx, order| async move {
        let retry = ActivityOptions::new().retry_policy(
            ActivityRetryPolicy::new(5).backoff_intervals([Duration::from_secs(1)]),
        );
        ctx.activity_with_options("orders.charge", retry.clone(), order.clone()).await?;
        ctx.activity_with_options("orders.reserve", retry.clone(), order.clone()).await?;
        ctx.activity_with_options("orders.ship", retry, order).await
    });
    worker.register_activity("orders.charge", |_ctx, _order| async move {
        CHARGES.fetch_add(1, SeqCst);
        Ok(json!("payment-1042"))
    });
    worker.register_activity("orders.reserve", |_ctx, _order| async move {
        if RESERVATIONS.fetch_add(1, SeqCst) == 0 {
            return Err(ActivityError::new("Offline", "the warehouse is offline").into());
        }
        Ok(json!("stock-1042"))
    });
    worker.register_activity("orders.ship", |_ctx, _order| async move {
        SHIPMENTS.fetch_add(1, SeqCst);
        Ok(json!("parcel-1042"))
    });
    worker.register().await?;

    let suffix = SystemTime::now().duration_since(UNIX_EPOCH).unwrap_or_default().as_millis();
    let handle = client
        .start_workflow("orders.fulfill", "orders-rust", &format!("order-{suffix}"), json!(["1042"]))
        .await?;
    let watcher = handle.clone();
    worker
        .run_until(async move {
            while !watcher.describe().await.is_ok_and(|run| run.is_terminal()) {
                tokio::time::sleep(Duration::from_millis(500)).await;
            }
        })
        .await?;

    println!(
        "{}: charged {}, reserved {}, shipped {}",
        handle.result(WorkflowResultOptions::default()).await?,
        CHARGES.load(SeqCst),
        RESERVATIONS.load(SeqCst),
        SHIPMENTS.load(SeqCst),
    );
    Ok(())
}
```

</TabItem>
<TabItem value="typescript" label="TypeScript">

```ts title="fulfill-order.ts"
import { Client } from '@durable-workflow/sdk/client';
import { implementActivity, Worker } from '@durable-workflow/sdk/worker';
import { defineActivity, defineWorkflow } from '@durable-workflow/sdk/workflow';

const retry = { retryPolicy: { maxAttempts: 5, backoffSeconds: [1] } };
const charge = defineActivity<[orderId: string], string>('orders.charge', retry);
const reserve = defineActivity<[orderId: string], string>('orders.reserve', retry);
const ship = defineActivity<[orderId: string], string>('orders.ship', retry);

const fulfillOrder = defineWorkflow('orders.fulfill', async (ctx, orderId: string) => {
  await ctx.activity(charge, orderId);
  await ctx.activity(reserve, orderId);
  return ctx.activity(ship, orderId);
});

const calls = { charged: 0, reserved: 0, shipped: 0 };
const connection = { endpoint: 'http://localhost:8080', token: 'dev-token' };
const taskQueue = 'orders-typescript';

const worker = new Worker({
  ...connection,
  taskQueue,
  workflows: [fulfillOrder],
  activities: [
    implementActivity(charge, (_ctx, orderId) => {
      calls.charged += 1;
      return `payment-${orderId}`;
    }),
    implementActivity(reserve, (_ctx, orderId) => {
      calls.reserved += 1;
      if (calls.reserved === 1) throw new Error('the warehouse is offline');
      return `stock-${orderId}`;
    }),
    implementActivity(ship, (_ctx, orderId) => {
      calls.shipped += 1;
      return `parcel-${orderId}`;
    }),
  ],
});
const stop = new AbortController();
const running = worker.run({ signal: stop.signal });

try {
  const handle = await new Client(connection).start(fulfillOrder, {
    workflowId: `order-${crypto.randomUUID().slice(0, 8)}`,
    taskQueue,
    args: ['1042'],
  });
  console.log(await handle.result({ timeoutMs: 60_000 }), calls);
} finally {
  stop.abort();
  await running;
}
```

</TabItem>
</Tabs>

**Erwartetes Ergebnis:** `parcel-1042` mit einer Belastung, zwei Reservierungsversuchen und einem Versand. Die Belastung wird nicht wiederholt, weil der Server ihr Ergebnis schon aufgezeichnet hatte.

Wenn Sie das Programm mittendrin stoppen, bleibt seine Bestellung auf dem Server offen. Der Worker des nächsten Durchgangs schließt dann auch diese Bestellung ab, und die Zähler enthalten beide.

## Was ein Workflow Ihnen nicht abnimmt {#what-stays-your-job}

- **Aktivitäten müssen weiterhin idempotent sein.** Belastet ein Worker die Karte und stirbt, bevor er das Ergebnis meldet, übergibt die Wiederholungsrichtlinie oben die Belastung an einen anderen Worker. [Ohne Richtlinie](./defining-workflows/activities.md#options) schlägt die Aktivität stattdessen fehl, obwohl die Karte belastet wurde. Übergeben Sie dem Zahlungsanbieter die [Aktivitätsausführungs-ID](./constraints/execution-guarantees.md#default-idempotency-surfaces) als Idempotenzschlüssel.
- **Workflow-Code muss deterministisch sein.** Das SDK spielt ihn erneut ab, um seinen Zustand wiederherzustellen. Uhrzeiten, Zufallswerte und Netzwerkaufrufe gehören deshalb in Aktivitäten. Siehe [Workflow-Einschränkungen](./constraints/workflow-constraints.md).
- **Sie betreiben einen Dienst mehr.** Den [Server](./polyglot/server.md) und seine Datenbank müssen Sie bereitstellen, sichern und aktualisieren.
- **Codeänderungen brauchen Sorgfalt.** Läufe, die schon offen sind, werden mit Ihrem neuen Code erneut abgespielt. Siehe [Versionierung](./features/versioning.md).

## Einen Prozess nach dem anderen umstellen {#move-one-process}

1. **Beginnen Sie mit dem Prozess, der am meisten Ärger macht.** Meist hat er eine Statusspalte, einen Aufräumjob und einen eigenen Abschnitt im Runbook. Jobs mit nur einem Schritt bleiben in der Queue.
2. **Machen Sie aus seinen Schritten Aktivitäten.** Den Inhalt der einzelnen Jobs können Sie meist unverändert übernehmen.
3. **Schreiben Sie die Reihenfolge der Schritte als Workflow.** Geben Sie jedem Lauf eine ID aus Ihren eigenen Daten, etwa `order-1042`. Wird ein offener Prozess dann ein zweites Mal gestartet, wird der Start [abgelehnt oder der offene Lauf wiederverwendet](./defining-workflows/starting-workflows.md#instance-ids-and-run-ids), und es entsteht kein Duplikat.
4. **Schicken Sie nur neue Arbeit dorthin.** Ihre Webanwendung oder ein vorhandener Queue-Job kann den Workflow starten. Die alten Jobs laufen dort zu Ende, wo sie sind.
5. **Löschen Sie den Aufräumjob**, sobald die letzte alte Zeile abgeschlossen ist.

## Nächste Schritte {#next-steps}

- [Workflow-Muster](./workflow-patterns.md): Freigaben, Agentenschleifen, Statustabellen, Sagas und die Übergabe aus Serverless-Funktionen.
- [Workflow-Engines im Vergleich](./comparing-workflow-engines.md): wo Durable Workflow hineinpasst und wann Sie besser etwas anderes wählen.
- [Schnellstart](./quickstart.md): Führen Sie Ihren ersten Workflow aus.
