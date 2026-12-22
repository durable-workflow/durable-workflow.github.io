---
sidebar_position: 6
title: Activity options across SDKs
description: Map activity task queue, retry and timeout options between the Go, PHP, Python, Rust and TypeScript SDKs, with their units and the Server field each one sets.
tags:
  - Go
  - PHP
  - Python
  - Rust
  - TypeScript
  - activities
keywords:
  - activity options
  - retry policy
  - backoff_seconds
  - backoff_intervals
  - start_to_close_timeout
---

# Activity options across SDKs {#activity-options-across-sdks}

A workflow written in one language can call an activity that a worker in another language runs.
The Go, PHP, Python, Rust and TypeScript SDKs name some activity options differently and take different units,
but each option sets the same field of the `schedule_activity` command. The Server applies that
field the same way whichever SDK sent it.

## The same activity call in each SDK {#the-same-call}

Each call below runs `payments.capture` on the `payments` queue. It allows five attempts with
retry delays of 1, 2, 4 and 8 seconds, never retries a `CardDeclined` failure, and limits one
attempt to 30 seconds and the whole activity to 10 minutes.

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

In Go, `CapturePayment` is the typed reference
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

## Option mapping {#option-mapping}

Go options are fields of `workflow.ActivityOptions`, with the retry fields on
`workflow.ActivityRetryPolicy`, passed to `workflow.CallActivityWithOptions` or
`workflow.PrepareActivityWithOptions`. PHP options are keys of the options array passed to `$context->activity()`. Python options are
keyword arguments of `ctx.schedule_activity()`, with the retry fields on `ActivityRetryPolicy`.
Rust options are `ActivityOptions` and `ActivityRetryPolicy` methods, passed to
`ctx.activity_with_options` or `ctx.activity_typed_with_options`. TypeScript options are
`ActivityOptions` fields, with the retry fields in `retryPolicy`, set on the reference with
`defineActivity(name, options)` or for one call with `withActivityOptions(reference, options)`.
Every option sets
the [`schedule_activity` field](./worker-protocol.md#command-types) in the last column.

| Option | Go | PHP | Python | Rust | TypeScript | Server field |
| --- | --- | --- | --- | --- | --- | --- |
| Task queue | `TaskQueue: "payments"` | `'queue' => 'payments'` | `queue="payments"` | `.task_queue("payments")` | `taskQueue: 'payments'` | `queue` |
| Attempts, including the first | `RetryPolicy: &workflow.ActivityRetryPolicy{MaxAttempts: 5}` | `'retry_policy' => ['max_attempts' => 5]` | `ActivityRetryPolicy(max_attempts=5)` | `ActivityRetryPolicy::new(5)` | `retryPolicy: { maxAttempts: 5 }` | `retry_policy.max_attempts` |
| Retry delays | `Backoff: []time.Duration{..}` in `RetryPolicy`, whole seconds | `'backoff_seconds' => [1, 2, 4]` in `retry_policy`, whole seconds | `backoff_seconds=[1, 2, 4]`, whole seconds, or `ActivityRetryPolicy.exponential(..)` | `.backoff_intervals([..])` with `Duration` values, or `.exponential_backoff(initial, coefficient, maximum)` | `backoffSeconds: [1, 2, 4]` in `retryPolicy`, whole seconds | `retry_policy.backoff_seconds` |
| Failure types that are not retried | `NonRetryableErrorTypes: []string{..}` in `RetryPolicy` | `'non_retryable_error_types' => [..]` in `retry_policy` | `non_retryable_error_types=[..]` | `.non_retryable_error_types([..])` or `.non_retryable_error_type(..)` | `nonRetryableErrorTypes: [..]` in `retryPolicy` | `retry_policy.non_retryable_error_types` |
| One attempt, from start to finish | `StartToCloseTimeout: 30 * time.Second` | `'start_to_close_timeout' => 30` | `start_to_close_timeout=30` | `.start_to_close_timeout(Duration)` | `startToCloseTimeout: 30` | `start_to_close_timeout` |
| Wait in the queue before an attempt starts | `ScheduleToStartTimeout: time.Minute` | `'schedule_to_start_timeout' => 60` | `schedule_to_start_timeout=60` | `.schedule_to_start_timeout(Duration)` | `scheduleToStartTimeout: 60` | `schedule_to_start_timeout` |
| The whole activity, across all attempts | `ScheduleToCloseTimeout: 10 * time.Minute` | `'schedule_to_close_timeout' => 600` | `schedule_to_close_timeout=600` | `.schedule_to_close_timeout(Duration)` | `scheduleToCloseTimeout: 600` | `schedule_to_close_timeout` |
| Longest gap between heartbeats | `HeartbeatTimeout: 15 * time.Second` | `'heartbeat_timeout' => 15` | `heartbeat_timeout=15` | `.heartbeat_timeout(Duration)` | `heartbeatTimeout: 15` | `heartbeat_timeout` |

The queue option is named `TaskQueue` in Go, `queue` in PHP and Python, `task_queue` in Rust and
`taskQueue` in TypeScript. All five set the same `queue` field. An empty Go `TaskQueue` uses the workflow's queue.

## Default attempts {#default-attempts}

**Without a retry policy, an activity gets one attempt.** All five SDKs send no policy when you don't
set one, and the Server then allows one attempt.

A started attempt is used up when the activity fails, times out or loses its worker. The activity runs
again only if attempts remain. With none left it fails, and the run fails too unless the workflow
handles the failure.

Set a retry policy on every activity that is safe to repeat. For one that isn't, keep the limit at 1 and
handle the failure in the workflow.

A policy that leaves out the number of attempts also allows one, except in Python, where
`ActivityRetryPolicy()` allows three.

[Local activities](../features/local-activities.md#worker-loss-and-replay) have the same default, but a
lost worker can make them run again whatever the policy says.

## Default deadline for remote activities {#default-remote-activity-deadline}

Starting with Native Server 3.35.0, newly scheduled remote activities get a one-hour start-to-close timeout when they omit the start-to-close, schedule-to-close and heartbeat timeouts. A schedule-to-start timeout controls queue wait and still leaves this default in effect. The rule also applies to standalone remote activities.

Set `default_activity_start_to_close_timeout_seconds` to a positive integer when creating or updating a namespace. Pass `null` to restore 3,600 seconds. The Server records the effective timeout at scheduling and uses it for each attempt, including retries. Activities already scheduled keep their recorded policy.

## Units {#units}

The Server records every timeout and retry delay in whole seconds.

- **Go** timeouts and `Backoff` entries are `time.Duration` values that must be whole seconds; the
  SDK refuses a fractional value rather than rounding it. A zero timeout leaves that deadline to
  the Server. A zero `MaxAttempts` in a `RetryPolicy` means one attempt.
- **PHP** timeouts take seconds as an integer or float, a string such as `'10 minutes'`, or a
  `DateInterval` or `CarbonInterval`. Duration forms other than seconds need PHP SDK 3.9.0 or
  later. Each value is rounded up to whole seconds, and an activity timeout must be at least one
  second. `backoff_seconds` lists whole seconds.
- **Python** timeouts are integer seconds and must be at least one second. `backoff_seconds`
  lists whole seconds. `ActivityRetryPolicy.exponential(..)` and the
  `initial_interval_seconds` and `maximum_interval_seconds` fields accept fractional seconds,
  and each generated delay is rounded up to whole seconds.
- **Rust** timeouts and retry delays are `std::time::Duration` values. Each one is rounded up to
  whole seconds, so `Duration::from_millis(100)` becomes one second. A timeout must be greater
  than zero.
- **TypeScript** timeouts and `backoffSeconds` entries are whole seconds. A timeout must be a
  positive integer and a delay a non-negative integer; the SDK refuses any other value with a
  `TypeError` rather than rounding it.

`max_attempts` counts every attempt, including the first. When there are more retries than
delays, the last delay repeats, so five attempts with `backoff_seconds` `[1, 2]` wait 1, 2, 2 and
2 seconds. The Server records the policy when it schedules the activity, and retries keep that
recorded policy even after the workflow code changes.

## Classify a failure across SDKs {#portable-activity-failures}

A closed ledger period is a business failure. Report the same type and message in each service-mode activity handler. These examples tell the worker to stop retrying.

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

An activity can also report the same type with its retry flag unset. To stop retries from the workflow, list `ledger.period_closed` in `non_retryable_error_types`. The match uses the complete, case-sensitive type in both remote and local activities. Inspect `exception_type` and `non_retryable` on the terminal `ActivityFailed` history event.

The installed checks confirmed the reported type and a single attempt. [PHP and Rust](https://github.com/durable-workflow/.github/issues/530#issuecomment-7358919036) · [Python](https://github.com/durable-workflow/.github/issues/530#issuecomment-7357036617)

## Related pages {#related-pages}

- [Go SDK activities](./go.md#activities)
- [PHP SDK durations](./php.md#durations)
- [Python SDK](./python.md)
- [Rust SDK activity retry backoff](./rust.md#activity-retry-backoff)
- [TypeScript SDK activities](./typescript.md#activities)
- [Worker protocol command types](./worker-protocol.md#command-types)
- [Laravel bridge handler registration](./php.md#laravel-bridge-handlers), so that the PHP worker
  serves the activities other languages call
