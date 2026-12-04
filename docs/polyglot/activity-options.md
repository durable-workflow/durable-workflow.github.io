---
sidebar_position: 6
title: Activity options across SDKs
description: Map activity task queue, retry and timeout options between the PHP, Rust and Python SDKs, with their units and the Server field each one sets.
tags:
  - PHP
  - Rust
  - Python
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
The PHP, Rust and Python SDKs name some activity options differently and take different units,
but each option sets the same field of the `schedule_activity` command. The Server applies that
field the same way whichever SDK sent it.

## The same activity call in each SDK {#the-same-call}

Each call below runs `payments.capture` on the `payments` queue. It allows five attempts with
retry delays of 1, 2, 4 and 8 seconds, never retries a `CardDeclined` failure, and limits one
attempt to 30 seconds and the whole activity to 10 minutes.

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

## Option mapping {#option-mapping}

PHP options are keys of the options array passed to `$context->activity()`. Rust options are
`ActivityOptions` and `ActivityRetryPolicy` methods, passed to `ctx.activity_with_options` or
`ctx.activity_typed_with_options`. Python options are keyword arguments of
`ctx.schedule_activity()`, with the retry fields on `ActivityRetryPolicy`. Every option sets
the [`schedule_activity` field](./worker-protocol.md#command-types) in the last column.

| Option | PHP | Rust | Python | Server field |
| --- | --- | --- | --- | --- |
| Task queue | `'queue' => 'payments'` | `.task_queue("payments")` | `queue="payments"` | `queue` |
| Attempts, including the first | `'retry_policy' => ['max_attempts' => 5]` | `ActivityRetryPolicy::new(5)` | `ActivityRetryPolicy(max_attempts=5)` | `retry_policy.max_attempts` |
| Retry delays | `'backoff_seconds' => [1, 2, 4]` in `retry_policy`, whole seconds | `.backoff_intervals([..])` with `Duration` values, or `.exponential_backoff(initial, coefficient, maximum)` | `backoff_seconds=[1, 2, 4]`, whole seconds, or `ActivityRetryPolicy.exponential(..)` | `retry_policy.backoff_seconds` |
| Failure types that are not retried | `'non_retryable_error_types' => [..]` in `retry_policy` | `.non_retryable_error_types([..])` or `.non_retryable_error_type(..)` | `non_retryable_error_types=[..]` | `retry_policy.non_retryable_error_types` |
| One attempt, from start to finish | `'start_to_close_timeout' => 30` | `.start_to_close_timeout(Duration)` | `start_to_close_timeout=30` | `start_to_close_timeout` |
| Wait in the queue before an attempt starts | `'schedule_to_start_timeout' => 60` | `.schedule_to_start_timeout(Duration)` | `schedule_to_start_timeout=60` | `schedule_to_start_timeout` |
| The whole activity, across all attempts | `'schedule_to_close_timeout' => 600` | `.schedule_to_close_timeout(Duration)` | `schedule_to_close_timeout=600` | `schedule_to_close_timeout` |
| Longest gap between heartbeats | `'heartbeat_timeout' => 15` | `.heartbeat_timeout(Duration)` | `heartbeat_timeout=15` | `heartbeat_timeout` |

The queue option is named `queue` in PHP and Python and `task_queue` in Rust. All three set the
same `queue` field.

## Default deadline for remote activities {#default-remote-activity-deadline}

Starting with Native Server 3.35.0, newly scheduled remote activities get a one-hour start-to-close timeout when they omit the start-to-close, schedule-to-close and heartbeat timeouts. A schedule-to-start timeout controls queue wait and still leaves this default in effect. The rule also applies to standalone remote activities.

Set `default_activity_start_to_close_timeout_seconds` to a positive integer when creating or updating a namespace. Pass `null` to restore 3,600 seconds. The Server records the effective timeout at scheduling and uses it for each attempt, including retries. Activities already scheduled keep their recorded policy.

## Units {#units}

The Server records every timeout and retry delay in whole seconds.

- **PHP** timeouts take seconds as an integer or float, a string such as `'10 minutes'`, or a
  `DateInterval` or `CarbonInterval`. Duration forms other than seconds need PHP SDK 3.9.0 or
  later. Each value is rounded up to whole seconds, and an activity timeout must be at least one
  second. `backoff_seconds` lists whole seconds.
- **Rust** timeouts and retry delays are `std::time::Duration` values. Each one is rounded up to
  whole seconds, so `Duration::from_millis(100)` becomes one second. A timeout must be greater
  than zero.
- **Python** timeouts are integer seconds and must be at least one second. `backoff_seconds`
  lists whole seconds. `ActivityRetryPolicy.exponential(..)` and the
  `initial_interval_seconds` and `maximum_interval_seconds` fields accept fractional seconds,
  and each generated delay is rounded up to whole seconds.

`max_attempts` counts every attempt, including the first. When there are more retries than
delays, the last delay repeats, so five attempts with `backoff_seconds` `[1, 2]` wait 1, 2, 2 and
2 seconds. The Server records the policy when it schedules the activity, and retries keep that
recorded policy even after the workflow code changes.

## Classify a failure across SDKs {#portable-activity-failures}

A closed ledger period is a business failure. Report the same type and message in each service-mode activity handler. These examples tell the worker to stop retrying.

**PHP**

```php
use DurableWorkflow\Exception\ActivityFailure;

throw ActivityFailure::nonRetryable('ledger.period_closed', 'The ledger period is closed.');
```

**Rust**

```rust
use durable_workflow::ActivityError;

return Err(ActivityError::new("ledger.period_closed", "The ledger period is closed.")
    .non_retryable(true)
    .into());
```

**Python**

```python
from durable_workflow import ActivityFailure

raise ActivityFailure("ledger.period_closed", "The ledger period is closed.", non_retryable=True)
```

An activity can also report the same type with its retry flag unset. To stop retries from the workflow, list `ledger.period_closed` in `non_retryable_error_types`. The match uses the complete, case-sensitive type in both remote and local activities. Inspect `exception_type` and `non_retryable` on the terminal `ActivityFailed` history event.

The installed checks confirmed the reported type and a single attempt. [PHP and Rust](https://github.com/durable-workflow/.github/issues/530#issuecomment-7358919036) · [Python](https://github.com/durable-workflow/.github/issues/530#issuecomment-7357036617)

## Related pages {#related-pages}

- [PHP SDK durations](./php.md#durations)
- [Rust SDK activity retry backoff](./rust.md#activity-retry-backoff)
- [Python SDK](./python.md)
- [Worker protocol command types](./worker-protocol.md#command-types)
- [Laravel bridge handler registration](./php.md#laravel-bridge-handlers), so that the PHP worker
  serves the activities other languages call
