---
sidebar_position: 2
title: Aktivitäten
description: Definieren Sie eine Aktivität, rufen Sie sie mit Wiederholungen und Zeitlimits aus einem Workflow auf, machen Sie sie gefahrlos wiederholbar und beenden Sie die Wiederholungen bei einem Fehler, der sich nicht beheben lässt, in Go, PHP, Python, Rust und TypeScript.
tags:
  - activities
  - retries
  - timeouts
keywords:
  - Aktivität definieren
  - Wiederholungsrichtlinie für Aktivitäten
  - Aktivitäts-Timeout
  - Idempotenzschlüssel
  - nicht wiederholbarer Fehler
---

import Tabs from '@theme/Tabs';
import TabItem from '@theme/TabItem';

# Aktivitäten {#activities}

Eine Aktivität ist ein Schritt, der etwas außerhalb des Workflows berührt, etwa
eine API-Anfrage, ein Schreibvorgang in der Datenbank oder eine E-Mail. Der
Server stellt sie in eine Task-Queue, ein Worker führt sie aus, und das Ergebnis
kommt in die Historie. Beim Replay bekommt der Workflow das aufgezeichnete
Ergebnis, und die Aktivität läuft nicht noch einmal.

## Eine Aktivität definieren und aufrufen {#define-and-call}

Jedes Beispiel definiert `orders.charge` und ruft die Aktivität über die Queue
`payments` auf. Erlaubt sind fünf Versuche mit 1, 2, 4 und 8 Sekunden Abstand
und 30 Sekunden für jeden Versuch.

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


</TabItem>
</Tabs>

Jeder Worker, der die Queue abfragt und die Aktivität kennt, kann sie ausführen,
in jeder der fünf Sprachen. Lassen Sie die Queue weg, um die des Workflows zu
verwenden.

## Wiederholungen und Zeitlimits {#options}

**Eine Aktivität wird wiederholt, bis sie gelingt.** Nach einem Fehler wartet der Server
1 Sekunde, dann 2, 4 und so weiter, höchstens 100 Sekunden. Dasselbe tut er, wenn der
Worker abstürzt. Setzen Sie einen Start-to-Close-Timeout, damit er einen verlorenen Worker
bemerkt.

Ihr Workflow sieht einen Fehler erst, wenn die Aktivität aufgibt. Legen Sie fest, wann das ist:

- **Sie darf nicht zweimal laufen,** etwa beim Versand einer E-Mail: Erlauben Sie 1 Versuch,
  und behandeln Sie den Fehler im Workflow.
- **Ein weiterer Versuch hilft nicht,** etwa bei einer abgelehnten Karte:
  [Markieren Sie den Fehler als nicht wiederholbar](#portable-activity-failures).
- **Das Ergebnis ist nach einer Weile nutzlos:** Begrenzen Sie die Versuche oder die Zeit für
  die ganze Aktivität.

| Option | Go | PHP | Python | Rust | TypeScript |
| --- | --- | --- | --- | --- | --- |
| Task-Queue | `TaskQueue: "payments"` | `'queue' => 'payments'` | `queue="payments"` | `.task_queue("payments")` | `taskQueue: 'payments'` |
| Versuche, einschließlich des ersten | `RetryPolicy: &workflow.ActivityRetryPolicy{MaxAttempts: 5}` | `'retry_policy' => ['max_attempts' => 5]` | `ActivityRetryPolicy(max_attempts=5)` | `ActivityRetryPolicy::new(5)` | `retryPolicy: { maxAttempts: 5 }` |
| Wiederholungsabstände | `Backoff: []time.Duration{..}` in `RetryPolicy`, ganze Sekunden | `'backoff_seconds' => [1, 2, 4]` in `retry_policy`, ganze Sekunden | `backoff_seconds=[1, 2, 4]`, ganze Sekunden, oder `ActivityRetryPolicy.exponential(..)` | `.backoff_intervals([..])` mit `Duration`-Werten oder `.exponential_backoff(initial, coefficient, maximum)` | `backoffSeconds: [1, 2, 4]` in `retryPolicy`, ganze Sekunden |
| Fehlertypen ohne Wiederholung | `NonRetryableErrorTypes: []string{..}` in `RetryPolicy` | `'non_retryable_error_types' => [..]` in `retry_policy` | `non_retryable_error_types=[..]` | `.non_retryable_error_types([..])` oder `.non_retryable_error_type(..)` | `nonRetryableErrorTypes: [..]` in `retryPolicy` |
| Ein Versuch, von Anfang bis Ende | `StartToCloseTimeout: 30 * time.Second` | `'start_to_close_timeout' => 30` | `start_to_close_timeout=30` | `.start_to_close_timeout(Duration)` | `startToCloseTimeout: 30` |
| Wartezeit in der Queue, bevor ein Versuch beginnt | `ScheduleToStartTimeout: time.Minute` | `'schedule_to_start_timeout' => 60` | `schedule_to_start_timeout=60` | `.schedule_to_start_timeout(Duration)` | `scheduleToStartTimeout: 60` |
| Die ganze Aktivität, über alle Versuche | `ScheduleToCloseTimeout: 10 * time.Minute` | `'schedule_to_close_timeout' => 600` | `schedule_to_close_timeout=600` | `.schedule_to_close_timeout(Duration)` | `scheduleToCloseTimeout: 600` |
| Längster Abstand zwischen Heartbeats | `HeartbeatTimeout: 15 * time.Second` | `'heartbeat_timeout' => 15` | `heartbeat_timeout=15` | `.heartbeat_timeout(Duration)` | `heartbeatTimeout: 15` |

- **Einheiten:** Der Server zählt ganze Sekunden. Go und TypeScript lehnen
  Bruchteile ab, die anderen SDKs runden auf.
- **Weniger Abstände als Wiederholungen:** Der letzte Abstand gilt weiter.
- **Kein Zeitlimit gesetzt:** Jeder Versuch bekommt eine Stunde. Ein Namespace
  kann einen eigenen Wert haben,
  `default_activity_start_to_close_timeout_seconds`.
- **Eine Richtlinie ohne Anzahl der Versuche** hat kein Limit, aber `ActivityRetryPolicy` in
  Python erlaubt drei.
- **Eine Richtlinie ohne Abstände** wartet wie oben. Bei einer leeren Liste folgt der nächste
  Versuch sofort.
- **Eine Aktivität behält die Optionen, mit denen sie gestartet wurde,** auch
  wenn Sie den Code danach ändern.

Eine Aktivität, die minutenlang läuft, sollte
[Heartbeats](../features/heartbeats.md) senden. Dann bemerkt der Server einen
verlorenen Worker innerhalb von Sekunden. Alle Zeitlimits und ihr Zusammenspiel
beschreibt [Timeouts](../features/timeouts.md#activity-timeouts).

## Damit ein zweiter Durchlauf nicht schadet {#idempotency-and-durable-identity}

Ein Versuch kann seine Arbeit erledigen und verloren gehen, bevor er das
Ergebnis meldet. Der nächste Versuch macht die Arbeit dann noch einmal.
Übergeben Sie dem anderen System die **Ausführungs-ID** als Idempotenzschlüssel.
Sie bleibt für alle Versuche einer Aktivität gleich:

| SDK | Ausführungs-ID | Versuchs-ID und Versuchsnummer | Zugehöriger Workflow und Lauf |
| --- | --- | --- | --- |
| Go | `worker.ActivityInfoFromContext(ctx)` `.ExecutionID` | `.AttemptID`, `.AttemptNumber` | `.WorkflowID`, `.RunID` |
| PHP | `$context->activityExecutionId` | `$context->activityAttemptId`, `$context->attemptNumber` | `$context->workflowId`, `$context->runId` |
| Python | `activity.context().info.activity_execution_id` | `.activity_attempt_id`, `.attempt_number` | `.workflow_id`, `.run_id` |
| Rust | `ctx.activity_execution_id()` | `ctx.activity_attempt_id`, `ctx.attempt_number` | `ctx.workflow_id()`, `ctx.run_id()` |
| TypeScript | `ctx.info.activityExecutionId` | `ctx.info.activityAttemptId`, `ctx.info.attemptNumber` | `ctx.info.workflowId`, `ctx.info.runId` |

Was einmal läuft und was zweimal laufen kann, steht unter
[Ausführungsgarantien](../constraints/execution-guarantees.md).

## Wiederholungen beenden {#portable-activity-failures}

Manche Fehler verschwinden auch beim nächsten Versuch nicht. Geben Sie einem
solchen Fehler einen Typ und markieren Sie ihn als nicht wiederholbar:

<Tabs groupId="sdk-language">
<TabItem value="go" label="Go" default>

```go
return "", &dw.ApplicationError{
	Type:         "ledger.period_closed",
	Message:      "The ledger period is closed.",
	NonRetryable: true,
}
```

</TabItem>
<TabItem value="php" label="PHP">

```php
use DurableWorkflow\Exception\ActivityFailure;

throw ActivityFailure::nonRetryable('ledger.period_closed', 'The ledger period is closed.');
```

</TabItem>
<TabItem value="python" label="Python">

```python
from durable_workflow import ActivityFailure

raise ActivityFailure("ledger.period_closed", "The ledger period is closed.", non_retryable=True)
```

</TabItem>
<TabItem value="rust" label="Rust">

```rust
use durable_workflow::ActivityError;

return Err(ActivityError::new("ledger.period_closed", "The ledger period is closed.")
    .non_retryable(true)
    .into());
```

</TabItem>
<TabItem value="typescript" label="TypeScript">

```ts
import { ApplicationFailure } from '@durable-workflow/sdk';

throw ApplicationFailure.nonRetryable('The ledger period is closed.', 'ledger.period_closed');
```

</TabItem>
</Tabs>

Auch der Workflow kann das entscheiden. Führen Sie den Typ in der
Wiederholungsrichtlinie auf, siehe oben die Zeile „Fehlertypen ohne
Wiederholung“. Der Typ muss exakt übereinstimmen. Wie ein Workflow den Fehler
behandelt, zeigt [Fehler und Wiederherstellung](../failures-and-recovery.md).

## Welche Art von Aktivität {#choosing-a-primitive}

| Sie brauchen | Verwenden Sie |
| --- | --- |
| Einen entfernten Aufruf, langsame Arbeit oder eigene Worker | Eine Aktivität wie auf dieser Seite |
| Etwas Kurzes ohne Task-Queue | Eine [lokale Aktivität](../features/local-activities.md) |
| Mehrere Aktivitäten auf derselben Maschine, für eine Datei oder eine GPU | Eine [Worker-Sitzung](../features/worker-sessions.md) |
| Nur einen Zufallswert oder eine neue ID | Einen [Seiteneffekt](../features/side-effects.md) |
