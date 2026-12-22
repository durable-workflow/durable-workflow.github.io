---
sidebar_position: 2
title: Aktivitäten
description: Definieren Sie Aktivitäten für Seiteneffekte, rufen Sie sie aus Workflow-Code mit Wiederholungen, Timeouts und Task-Queue-Routing auf und nutzen Sie ihre dauerhafte Identität für Idempotenz.
tags:
  - authoring
  - activities
  - retries
keywords:
  - Durable-Workflow-Aktivität
  - Aktivitätsoptionen
  - Aktivitätsausführungs-ID
---

import Tabs from '@theme/Tabs';
import TabItem from '@theme/TabItem';

# Aktivitäten {#activities}

Eine Aktivität ist eine Arbeitseinheit mit Seiteneffekten, etwa eine
API-Anfrage, ein Datenbank-Schreibvorgang oder eine E-Mail. Aktivitäten laufen
wie Workflows auf Ihren Workern, werden aber nicht erneut abgespielt. Der
Server plant sie, wiederholt sie, setzt ihre Fristen durch und zeichnet ihr
Ergebnis in der Historie des Workflows auf.

:::note Vertrag für dauerhafte Ausführung
Eine gewöhnliche Aktivität ist ein Task in einer Task-Queue, den jeder Worker
übernehmen kann, der ihren Typ registriert. [Lokale Aktivitäten](/docs/features/local-activities)
führen eine kurze Aktivität während des Workflow-Tasks im Workflow-Worker aus
und zeichnen trotzdem Aktivitätshistorie auf. [Worker-Sitzungen](/docs/features/worker-sessions)
halten mehrere Aktivitätsaufrufe auf einem Worker. [Sticky Execution](/docs/features/sticky-execution)
ist eine Replay-Optimierung, kein Korrektheitsvertrag. Die genauen Verträge
beschreibt das [Ausführungsmodell für Aktivitäten](/docs/features/activity-execution-model).
:::

## Was der Server aufzeichnet {#what-the-server-records}

Wenn Workflow-Code eine Aktivität aufruft, gibt der Worker einen
`schedule_activity`-Befehl zurück. Der Server dann:

- zeichnet ein `ActivityScheduled`-Ereignis auf und erzeugt eine
  **Aktivitätsausführung** mit einer stabilen `activity_execution_id`;
- legt einen Aktivitäts-Task in die `queue` des Befehls oder, wenn der Aufruf
  keine nennt, in die Task-Queue des Workflows;
- erzeugt jedes Mal, wenn ein Worker den Task übernimmt, einen **Versuch** mit
  eigener `activity_attempt_id` und verleast den Versuch an diesen Worker;
- zeichnet die Wiederholungsrichtlinie und die Timeouts mit dem Befehl auf,
  wiederholt einen fehlgeschlagenen Versuch nach dieser aufgezeichneten
  Richtlinie und lässt einen Versuch fehlschlagen, dessen Frist abläuft;
- zeichnet `ActivityCompleted` oder `ActivityFailed` genau einmal auf und weckt
  den Workflow mit einem neuen Workflow-Task.

Ab Native Server 3.35.0 erhält eine Aktivität, die weder den
Start-to-Close-, den Schedule-to-Close- noch den Heartbeat-Timeout setzt, eine
[Standardfrist von einer Stunde](../polyglot/activity-options.md#default-remote-activity-deadline).
Der Server lehnt einen verspäteten Abschluss ab, wenn der Versuch bereits
geschlossen ist, zum Beispiel weil seine Lease abgelaufen ist.

## Eine Aktivität definieren und aufrufen {#define-and-call}

Jedes Beispiel definiert `orders.charge` und ruft die Aktivität aus einem
Workflow in der Queue `payments` auf, mit fünf Versuchen, Wiederholungsabständen
von 1, 2, 4 und 8 Sekunden und einem Limit von 30 Sekunden pro Versuch.

<Tabs groupId="sdk-language">
<TabItem value="go" label="Go" default>

```go
package orders

import (
	"context"
	"time"

	dw "go.durable-workflow.com/sdk"
	"go.durable-workflow.com/sdk/worker"
	"go.durable-workflow.com/sdk/workflow"
)

type ChargeInput struct {
	OrderID string
	Amount  int64
}

var Charge = dw.Activity[ChargeInput, string]("orders.charge")

func charge(ctx context.Context, input ChargeInput) (string, error) {
	worker.ActivityLogger(ctx).Info("charging", "order", input.OrderID)
	return "receipt-" + input.OrderID, nil
}

func chargeOrder(ctx workflow.Context, input ChargeInput) (string, error) {
	return workflow.CallActivityWithOptions(ctx, Charge, input, workflow.ActivityOptions{
		TaskQueue:           "payments",
		StartToCloseTimeout: 30 * time.Second,
		RetryPolicy: &workflow.ActivityRetryPolicy{
			MaxAttempts: 5,
			Backoff:     []time.Duration{1 * time.Second, 2 * time.Second, 4 * time.Second, 8 * time.Second},
		},
	})
}
```

Registrieren Sie die Funktion mit `worker.RegisterActivity(&registry, Charge, charge)`.
Siehe [Aktivitäten](../polyglot/go.md#activities) im Go-SDK-Leitfaden.

</TabItem>
<TabItem value="php" label="PHP">

```php
<?php

use DurableWorkflow\Attribute\Activity;
use DurableWorkflow\Attribute\Workflow;
use DurableWorkflow\Worker\ActivityContext;
use DurableWorkflow\Worker\WorkflowContext;

final class PaymentActivities
{
    #[Activity('orders.charge')]
    public function charge(ActivityContext $context, string $orderId, int $amount): string
    {
        return "receipt-{$orderId}";
    }
}

final class ChargeOrderWorkflow
{
    #[Workflow('orders.charge-order')]
    public function run(WorkflowContext $context, string $orderId, int $amount): string
    {
        return $context->activity('orders.charge', [$orderId, $amount], [
            'queue' => 'payments',
            'start_to_close_timeout' => 30,
            'retry_policy' => [
                'max_attempts' => 5,
                'backoff_seconds' => [1, 2, 4, 8],
            ],
        ]);
    }
}
```

Siehe [Wiederholungskontext und zugehöriger Lauf von Aktivitäten](../polyglot/php.md#activity-retry-context)
im PHP-SDK-Leitfaden.

</TabItem>
<TabItem value="python" label="Python">

```python
from durable_workflow import ActivityRetryPolicy, activity, workflow


@activity.defn(name="orders.charge")
async def charge(order_id: str, amount: int) -> str:
    return f"receipt-{order_id}"


@workflow.defn(name="orders.charge-order")
class ChargeOrderWorkflow:
    def run(self, ctx, order_id, amount):
        return (yield ctx.schedule_activity(
            "orders.charge",
            [order_id, amount],
            queue="payments",
            start_to_close_timeout=30,
            retry_policy=ActivityRetryPolicy(max_attempts=5, backoff_seconds=[1, 2, 4, 8]),
        ))
```

Siehe [Aktivitäten definieren](../polyglot/python.md#defining-activities) im
Python-SDK-Leitfaden.

</TabItem>
<TabItem value="rust" label="Rust">

```rust
use std::time::Duration;

use durable_workflow::{ActivityOptions, ActivityRetryPolicy, Worker};

pub fn register(worker: &mut Worker) {
    worker.register_typed_activity_args(
        "orders.charge",
        |_ctx, (order_id, _amount): (String, u64)| async move {
            Ok(format!("receipt-{order_id}"))
        },
    );

    worker.register_workflow("orders.charge-order", |ctx, input| async move {
        ctx.activity_with_options(
            "orders.charge",
            ActivityOptions::new()
                .task_queue("payments")
                .start_to_close_timeout(Duration::from_secs(30))
                .retry_policy(
                    ActivityRetryPolicy::new(5).backoff_intervals([1, 2, 4, 8].map(Duration::from_secs)),
                ),
            input,
        )
        .await
    });
}
```

Siehe [Positionelle Aktivitätsargumente](../polyglot/rust.md#positional-activity-arguments)
und [Backoff bei Aktivitätswiederholungen](../polyglot/rust.md#activity-retry-backoff)
im Rust-SDK-Leitfaden.

</TabItem>
<TabItem value="typescript" label="TypeScript">

```ts title="charge.ts"
import { implementActivity } from '@durable-workflow/sdk/worker';
import { defineActivity, defineWorkflow, withActivityOptions } from '@durable-workflow/sdk/workflow';

export const charge = defineActivity<[orderId: string, amount: number], string>('orders.charge');

export const chargeActivity = implementActivity(charge, async (_ctx, orderId, _amount) => `receipt-${orderId}`);

export const chargeOrder = defineWorkflow('orders.charge-order', async (ctx, orderId: string, amount: number) => {
  return ctx.activity(
    withActivityOptions(charge, {
      taskQueue: 'payments',
      startToCloseTimeout: 30,
      retryPolicy: { maxAttempts: 5, backoffSeconds: [1, 2, 4, 8] },
    }),
    orderId,
    amount,
  );
});
```

Optionen lassen sich auch einmalig an der Referenz mit
`defineActivity(name, options)` setzen. Siehe [Aktivitäten](../polyglot/typescript.md#activities)
im TypeScript-SDK-Leitfaden.

</TabItem>
</Tabs>

[Aktivitätsoptionen in den SDKs](../polyglot/activity-options.md) ordnet
jede Option, ihre Einheit und das Server-Feld zu, das sie setzt.

## Idempotenz und dauerhafte Identität {#idempotency-and-durable-identity}

Dieselbe logische Aktivität kann mehr als einmal laufen. Wenn ein Versuch
fehlschlägt, einen Timeout überschreitet oder seinen Worker verliert, startet
der Server einen weiteren, sofern die
[Wiederholungsrichtlinie](../polyglot/activity-options.md#default-attempts) das
erlaubt. Ohne Richtlinie gibt es einen Versuch, aber auch dieser eine kann seine
Arbeit erledigen und verloren gehen, bevor er sich zurückmeldet. Daher muss die
Wirkung gefahrlos wiederholbar sein.
Jeder Versuch trägt die Identität, die der Server vergeben hat:

- Die **Aktivitätsausführungs-ID** benennt eine logische Aktivität über alle
  ihre Wiederholungen hinweg. Verwenden Sie sie als Idempotenzschlüssel für ein
  entferntes System.
- Die **Versuchs-ID** benennt einen einzelnen Versuch. Verwenden Sie sie nur,
  wenn das entfernte System Versuche unterscheiden muss.
- Die **Versuchsnummer** zählt die Versuche, beginnend bei 1.

| SDK | Ausführungs-ID | Versuchs-ID und -nummer | Zugehöriger Workflow und Lauf |
| --- | --- | --- | --- |
| Go | `worker.ActivityInfoFromContext(ctx)` `.ExecutionID` | `.AttemptID`, `.AttemptNumber` | `.WorkflowID`, `.RunID` |
| PHP | `$context->activityExecutionId` | `$context->activityAttemptId`, `$context->attemptNumber` | `$context->workflowId`, `$context->runId` |
| Python | `activity.context().info.activity_execution_id` | `.activity_attempt_id`, `.attempt_number` | `.workflow_id`, `.run_id` |
| Rust | `ctx.activity_execution_id()` | `ctx.activity_attempt_id`, `ctx.attempt_number` | `ctx.workflow_id()`, `ctx.run_id()` |
| TypeScript | `ctx.info.activityExecutionId` | `ctx.info.activityAttemptId`, `ctx.info.attemptNumber` | `ctx.info.workflowId`, `ctx.info.runId` |

Ein Worker kann die entfernte Arbeit abschließen, seine Lease verlieren und
verspätet berichten. Der Server lehnt den verspäteten Bericht dann ab, weil
dieser Versuch bereits geschlossen ist, die entfernte Wirkung kann
aber dennoch eingetreten sein. Siehe
[Ausführungsgarantien und Idempotenz](/docs/constraints/execution-guarantees),
[Heartbeats](/docs/features/heartbeats) und
[Fehler und Wiederherstellung](/docs/failures-and-recovery).

## Lokale Aktivitäten und Seiteneffekte {#local-activities-and-side-effects}

Eine [lokale Aktivität](/docs/features/local-activities) führt eine kurze,
idempotente Aktivität während des Workflow-Tasks im Workflow-Worker aus. Sie
zeichnet weiterhin Aktivitätshistorie, Wiederholungen und Timeouts auf,
verwendet aber keine Task-Queue und keinen Schedule-to-Start-Timeout, weil kein
Aktivitäts-Task erzeugt wird.

Um einen Replay-sicheren Wert aufzuzeichnen, ohne eine Aktivität auszuführen,
etwa eine zufällige ID, verwenden Sie stattdessen einen
[Seiteneffekt](/docs/features/side-effects).
