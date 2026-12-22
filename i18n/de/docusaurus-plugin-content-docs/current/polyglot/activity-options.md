---
sidebar_position: 6
title: Aktivitätsoptionen in den SDKs
description: Task Queue, Wiederholungs- und Timeout-Optionen von Aktivitäten zwischen den SDKs für Go, PHP, Python, Rust und TypeScript zuordnen, mit Einheiten und dem Server-Feld, das jede Option setzt.
tags:
  - Go
  - PHP
  - Python
  - Rust
  - TypeScript
  - activities
keywords:
  - Aktivitätsoptionen
  - Wiederholungsrichtlinie
  - backoff_seconds
  - backoff_intervals
  - start_to_close_timeout
---

# Aktivitätsoptionen in den SDKs {#activity-options-across-sdks}

Ein Workflow in einer Sprache kann eine Aktivität aufrufen, die ein Worker in einer anderen
Sprache ausführt. Die SDKs für Go, PHP, Python, Rust und TypeScript benennen einige Aktivitätsoptionen
unterschiedlich und erwarten unterschiedliche Einheiten, aber jede Option setzt dasselbe Feld
des Befehls `schedule_activity`. Der Server wendet dieses Feld gleich an, egal welches SDK es
gesendet hat.

## Derselbe Aktivitätsaufruf in jedem SDK {#the-same-call}

Jeder der folgenden Aufrufe führt `payments.capture` auf der Queue `payments` aus. Er erlaubt
fünf Versuche mit Wartezeiten von 1, 2, 4 und 8 Sekunden zwischen den Wiederholungen,
wiederholt einen `CardDeclined`-Fehler nie und begrenzt einen Versuch auf 30 Sekunden und die
gesamte Aktivität auf 10 Minuten.

```go
receipt, err := workflow.CallActivityWithOptions(ctx, CapturePayment, CaptureInput{OrderID: orderID},
	workflow.ActivityOptions{
		TaskQueue:              "payments",
		StartToCloseTimeout:    30 * time.Second,
		ScheduleToCloseTimeout: 10 * time.Minute,
		RetryPolicy: &workflow.ActivityRetryPolicy{
			MaxAttempts:            5,
			Backoff:                []time.Duration{1 * time.Second, 2 * time.Second, 4 * time.Second, 8 * time.Second},
			NonRetryableErrorTypes: []string{"CardDeclined"},
		},
	})
```

In Go ist `CapturePayment` die typisierte Referenz
`dw.Activity[CaptureInput, string]("payments.capture")`.

```php
$receipt = $context->activity('payments.capture', [$orderId], [
    'queue' => 'payments',
    'start_to_close_timeout' => 30,
    'schedule_to_close_timeout' => '10 minutes',
    'retry_policy' => [
        'max_attempts' => 5,
        'backoff_seconds' => [1, 2, 4, 8],
        'non_retryable_error_types' => ['CardDeclined'],
    ],
]);
```

```python
from durable_workflow import ActivityRetryPolicy

receipt = yield ctx.schedule_activity(
    "payments.capture",
    [order_id],
    queue="payments",
    start_to_close_timeout=30,
    schedule_to_close_timeout=600,
    retry_policy=ActivityRetryPolicy(
        max_attempts=5,
        backoff_seconds=[1, 2, 4, 8],
        non_retryable_error_types=["CardDeclined"],
    ),
)
```

```rust
use std::time::Duration;

use durable_workflow::{ActivityOptions, ActivityRetryPolicy};

let receipt: String = ctx
    .activity_typed_with_options(
        "payments.capture",
        ActivityOptions::new()
            .task_queue("payments")
            .start_to_close_timeout(Duration::from_secs(30))
            .schedule_to_close_timeout(Duration::from_secs(10 * 60))
            .retry_policy(
                ActivityRetryPolicy::new(5)
                    .backoff_intervals([1, 2, 4, 8].map(Duration::from_secs))
                    .non_retryable_error_type("CardDeclined"),
            ),
        order_id,
    )
    .await?;
```

```ts
import { defineActivity, defineWorkflow, withActivityOptions } from '@durable-workflow/sdk/workflow';

const capturePayment = defineActivity<[orderId: string], string>('payments.capture');

export const checkout = defineWorkflow('orders.checkout', async (ctx, orderId: string) => {
  const receipt = await ctx.activity(
    withActivityOptions(capturePayment, {
      taskQueue: 'payments',
      startToCloseTimeout: 30,
      scheduleToCloseTimeout: 600,
      retryPolicy: { maxAttempts: 5, backoffSeconds: [1, 2, 4, 8], nonRetryableErrorTypes: ['CardDeclined'] },
    }),
    orderId,
  );
  return receipt;
});
```

## Zuordnung der Optionen {#option-mapping}

In Go sind die Optionen Felder von `workflow.ActivityOptions`, die Wiederholungsfelder liegen auf
`workflow.ActivityRetryPolicy`, und sie werden an `workflow.CallActivityWithOptions` oder
`workflow.PrepareActivityWithOptions` übergeben. In PHP sind die Optionen Schlüssel des Options-Arrays, das an `$context->activity()` übergeben
wird. In Python sind es Schlüsselwortargumente von `ctx.schedule_activity()`, die
Wiederholungsfelder liegen auf `ActivityRetryPolicy`. In Rust sind es Methoden von
`ActivityOptions` und `ActivityRetryPolicy`, die an `ctx.activity_with_options` oder
`ctx.activity_typed_with_options` übergeben werden. TypeScript-Optionen sind Felder von
`ActivityOptions`, mit den Wiederholungsfeldern in `retryPolicy`. Sie werden an der Referenz mit
`defineActivity(name, options)` oder für einen Aufruf mit `withActivityOptions(reference, options)`
gesetzt. Jede Option setzt das
[Feld von `schedule_activity`](./worker-protocol.md#command-types) in der letzten Spalte.

| Option | Go | PHP | Python | Rust | TypeScript | Server-Feld |
| --- | --- | --- | --- | --- | --- | --- |
| Task Queue | `TaskQueue: "payments"` | `'queue' => 'payments'` | `queue="payments"` | `.task_queue("payments")` | `taskQueue: 'payments'` | `queue` |
| Versuche, einschließlich des ersten | `RetryPolicy: &workflow.ActivityRetryPolicy{MaxAttempts: 5}` | `'retry_policy' => ['max_attempts' => 5]` | `ActivityRetryPolicy(max_attempts=5)` | `ActivityRetryPolicy::new(5)` | `retryPolicy: { maxAttempts: 5 }` | `retry_policy.max_attempts` |
| Wartezeiten vor Wiederholungen | `Backoff: []time.Duration{..}` in `RetryPolicy`, ganze Sekunden | `'backoff_seconds' => [1, 2, 4]` in `retry_policy`, ganze Sekunden | `backoff_seconds=[1, 2, 4]`, ganze Sekunden, oder `ActivityRetryPolicy.exponential(..)` | `.backoff_intervals([..])` mit `Duration`-Werten oder `.exponential_backoff(initial, coefficient, maximum)` | `backoffSeconds: [1, 2, 4]` in `retryPolicy`, ganze Sekunden | `retry_policy.backoff_seconds` |
| Fehlertypen, die nicht wiederholt werden | `NonRetryableErrorTypes: []string{..}` in `RetryPolicy` | `'non_retryable_error_types' => [..]` in `retry_policy` | `non_retryable_error_types=[..]` | `.non_retryable_error_types([..])` oder `.non_retryable_error_type(..)` | `nonRetryableErrorTypes: [..]` in `retryPolicy` | `retry_policy.non_retryable_error_types` |
| Ein Versuch, vom Start bis zum Ende | `StartToCloseTimeout: 30 * time.Second` | `'start_to_close_timeout' => 30` | `start_to_close_timeout=30` | `.start_to_close_timeout(Duration)` | `startToCloseTimeout: 30` | `start_to_close_timeout` |
| Wartezeit in der Queue, bevor ein Versuch startet | `ScheduleToStartTimeout: time.Minute` | `'schedule_to_start_timeout' => 60` | `schedule_to_start_timeout=60` | `.schedule_to_start_timeout(Duration)` | `scheduleToStartTimeout: 60` | `schedule_to_start_timeout` |
| Die gesamte Aktivität über alle Versuche | `ScheduleToCloseTimeout: 10 * time.Minute` | `'schedule_to_close_timeout' => 600` | `schedule_to_close_timeout=600` | `.schedule_to_close_timeout(Duration)` | `scheduleToCloseTimeout: 600` | `schedule_to_close_timeout` |
| Längste Pause zwischen Heartbeats | `HeartbeatTimeout: 15 * time.Second` | `'heartbeat_timeout' => 15` | `heartbeat_timeout=15` | `.heartbeat_timeout(Duration)` | `heartbeatTimeout: 15` | `heartbeat_timeout` |

Die Queue-Option heißt in Go `TaskQueue`, in PHP und Python `queue`, in Rust `task_queue` und
in TypeScript `taskQueue`. Alle fünf setzen dasselbe Feld `queue`. Eine leere Go-`TaskQueue` verwendet die Queue des Workflows.

## Standardanzahl der Versuche {#default-attempts}

**Ohne Wiederholungsrichtlinie bekommt eine Aktivität einen Versuch.** Alle fünf SDKs senden keine
Richtlinie, wenn Sie keine festlegen, und der Server erlaubt dann einen Versuch.

Ein gestarteter Versuch ist verbraucht, wenn die Aktivität fehlschlägt, einen Timeout überschreitet
oder ihren Worker verliert. Die Aktivität läuft nur dann erneut, wenn noch Versuche übrig sind. Ist
keiner mehr übrig, schlägt sie fehl, und mit ihr der Lauf, sofern der Workflow den Fehlschlag nicht
behandelt.

Legen Sie für jede Aktivität, die gefahrlos wiederholbar ist, eine Wiederholungsrichtlinie fest. Ist
eine Aktivität das nicht, belassen Sie die Grenze bei 1 und behandeln Sie den Fehlschlag im Workflow.

Auch eine Richtlinie ohne Angabe der Versuchsanzahl erlaubt einen Versuch, außer in Python: Dort
erlaubt `ActivityRetryPolicy()` drei.

Für [lokale Aktivitäten](../features/local-activities.md#worker-loss-and-replay) gilt derselbe
Standard, aber durch einen verlorenen Worker können sie unabhängig von der Richtlinie erneut laufen.

## Standardzeitlimit für Remote-Aktivitäten {#default-remote-activity-deadline}

Seit Native Server 3.35.0 erhalten neu geplante Remote-Aktivitäten ein Start-to-close-Zeitlimit von einer Stunde, wenn kein Start-to-close-, Schedule-to-close- oder Heartbeat-Zeitlimit angegeben ist. Ein Schedule-to-start-Zeitlimit begrenzt die Wartezeit in der Warteschlange und lässt diesen Standardwert bestehen. Die Regel gilt auch für eigenständige Remote-Aktivitäten.

Setzen Sie `default_activity_start_to_close_timeout_seconds` beim Anlegen oder Aktualisieren eines Namespace auf eine positive Ganzzahl. Mit `null` stellen Sie den Standardwert von 3.600 Sekunden wieder her. Der Server speichert das wirksame Zeitlimit bei der Planung und verwendet es für jeden Versuch, einschließlich Wiederholungen. Bereits geplante Aktivitäten behalten ihre gespeicherte Richtlinie.

## Einheiten {#units}

Der Server speichert jeden Timeout und jede Wartezeit vor einer Wiederholung in ganzen Sekunden.

- **Go**-Timeouts und `Backoff`-Einträge sind `time.Duration`-Werte, die ganze Sekunden sein
  müssen; das SDK lehnt einen Bruchteilwert ab, statt ihn zu runden. Ein Timeout von null überlässt
  diese Frist dem Server. Ein `MaxAttempts` von null in einer `RetryPolicy` bedeutet einen Versuch.
- **PHP**-Timeouts nehmen Sekunden als Integer oder Float, eine Zeichenkette wie
  `'10 minutes'` oder ein `DateInterval` bzw. `CarbonInterval` an. Andere Dauerformen als
  Sekunden setzen PHP SDK 3.9.0 oder neuer voraus. Jeder Wert wird auf ganze Sekunden
  aufgerundet, und ein Aktivitäts-Timeout muss mindestens eine Sekunde betragen.
  `backoff_seconds` enthält ganze Sekunden.
- **Python**-Timeouts sind ganze Sekunden und müssen mindestens eine Sekunde betragen.
  `backoff_seconds` enthält ganze Sekunden. `ActivityRetryPolicy.exponential(..)` sowie die
  Felder `initial_interval_seconds` und `maximum_interval_seconds` akzeptieren Sekundenbruchteile,
  und jede erzeugte Wartezeit wird auf ganze Sekunden aufgerundet.
- **Rust**-Timeouts und -Wartezeiten sind `std::time::Duration`-Werte. Jeder wird auf ganze
  Sekunden aufgerundet, sodass `Duration::from_millis(100)` zu einer Sekunde wird. Ein Timeout
  muss größer als null sein.
- **TypeScript**-Timeouts und `backoffSeconds`-Einträge sind ganze Sekunden. Ein Timeout muss
  eine positive ganze Zahl sein und eine Wartezeit eine nicht negative ganze Zahl; jeden anderen
  Wert lehnt das SDK mit einem `TypeError` ab, statt ihn zu runden.

`max_attempts` zählt jeden Versuch, einschließlich des ersten. Gibt es mehr Wiederholungen als
Wartezeiten, wiederholt sich die letzte Wartezeit: Fünf Versuche mit `backoff_seconds` `[1, 2]`
warten 1, 2, 2 und 2 Sekunden. Der Server speichert die Richtlinie, wenn er die Aktivität
einplant, und Wiederholungen behalten diese gespeicherte Richtlinie, auch wenn sich der
Workflow-Code später ändert.

## Fehler SDK-übergreifend klassifizieren {#portable-activity-failures}

Eine geschlossene Buchungsperiode ist ein fachlicher Fehler. Melden Sie in allen Activity-Handlern im Service-Modus denselben Typ und dieselbe Meldung. In diesen Beispielen beendet der Worker die Wiederholungsversuche.

**Go**

```go
return "", &dw.ApplicationError{
	Type:         "ledger.period_closed",
	Message:      "The ledger period is closed.",
	NonRetryable: true,
}
```

**PHP**

```php
use DurableWorkflow\Exception\ActivityFailure;

throw ActivityFailure::nonRetryable('ledger.period_closed', 'The ledger period is closed.');
```

**Python**

```python
from durable_workflow import ActivityFailure

raise ActivityFailure("ledger.period_closed", "The ledger period is closed.", non_retryable=True)
```

**Rust**

```rust
use durable_workflow::ActivityError;

return Err(ActivityError::new("ledger.period_closed", "The ledger period is closed.")
    .non_retryable(true)
    .into());
```

**TypeScript**

```ts
import { ApplicationFailure } from '@durable-workflow/sdk';

throw ApplicationFailure.nonRetryable('The ledger period is closed.', 'ledger.period_closed');
```

Eine Activity kann denselben Typ auch ohne gesetztes Flag melden. Wenn der Workflow die Wiederholungsversuche beenden soll, tragen Sie `ledger.period_closed` in `non_retryable_error_types` ein. Bei entfernten und lokalen Activities wird der vollständige Typ unter Beachtung der Groß- und Kleinschreibung verglichen. Die Felder `exception_type` und `non_retryable` stehen im abschließenden History-Ereignis `ActivityFailed`.

Die Tests mit installierten SDKs bestätigten den gemeldeten Typ und genau einen Versuch. [PHP und Rust](https://github.com/durable-workflow/.github/issues/530#issuecomment-7358919036) · [Python](https://github.com/durable-workflow/.github/issues/530#issuecomment-7357036617)

## Verwandte Seiten {#related-pages}

- [Aktivitäten im Go SDK](./go.md#activities)
- [Dauerangaben im PHP SDK](./php.md#durations)
- [Python SDK](./python.md)
- [Wartezeiten bei Aktivitätswiederholungen im Rust SDK](./rust.md#activity-retry-backoff)
- [TypeScript-SDK-Aktivitäten](./typescript.md#activities)
- [Befehlstypen im Worker-Protokoll](./worker-protocol.md#command-types)
- [Handler der Laravel-Brücke registrieren](./php.md#laravel-bridge-handlers), damit der
  PHP-Worker die Aktivitäten bedient, die andere Sprachen aufrufen
