---
slug: laravel-php-and-laravel-rust-workflows-together
title: "Laravel PHP and Laravel Rust Workflows, Side by Side"
description: "Run a Laravel PHP app and a Laravel for Rust app on one Durable Workflow runtime. A PHP workflow calls a Rust activity, a Rust workflow calls a PHP activity, and this post covers the mistakes that break that setup."
authors: [richard]
tags: [polyglot, laravel, rust, php, service-mode]
---

A common situation: a team has a Laravel PHP application that already runs
its business processes on Durable Workflow. A new service is being written in
Rust with Laravel for Rust. The PHP application is not going away this
quarter. It owns the ledger, the customer tables and years of rules that
nobody wants to port in one go. For months, the two applications have to call
each other.

Durable Workflow supports this directly. A workflow written in one language
can schedule an activity that a worker in the other language executes. This
post shows both directions with the two Laravel integrations: the PHP SDK's
Laravel bridge and the `durable-workflow-laravel` crate for Laravel for Rust.
It then covers the problems teams run into, and how to avoid each one.

<!-- truncate -->

## The shape of the system

Both applications connect to one Durable Workflow runtime. That is either a
[self-hosted Server](/docs/polyglot/server/) or a
[Cloud namespace](/docs/polyglot/cloud-control-plane/). Each application runs
its own worker, and each worker polls its own task queue:

| Application | Worker command | Task queue in this post |
| --- | --- | --- |
| Laravel PHP | `php artisan durable-workflow:worker` | `php-workers` |
| Laravel for Rust | `cargo artisan durable-workflow:work` | `rust-workers` |

A workflow runs on its own application's queue. When it needs code from the
other application, it schedules an activity onto the other application's queue
by name. The runtime records the call in the workflow's history, holds the
task until a worker that advertises that activity type claims it, and records
the result. Neither application calls the other over HTTP, and neither needs
the other's code.

Every value that crosses between them uses one fixed
[Avro value schema](/docs/polyglot/avro-value-protocol/). Avro is the only
payload codec in Durable Workflow 2.0, and every SDK refuses anything else with
`unsupported_payload_codec`. You do not configure a codec, and two SDKs cannot
disagree about one. The value *types* still need care, as described below.

## First: the PHP side must run in service mode

This is the first mistake teams make. The embedded `durable-workflow/workflow`
package runs workflow and activity tasks inside the Laravel deployment, on
Laravel queue workers. A Rust process cannot pick up those tasks. Workers in
other languages register, poll and complete work through the HTTP worker
protocol, and only service mode provides it. The
[deployment modes page](/docs/polyglot/deployment-modes/) says to choose
service mode when workers "are not all Laravel/PHP".

On the PHP side, service mode means the PHP SDK (`durable-workflow/sdk`) and
its Laravel bridge. Laravel still constructs your workflow and activity classes
through its container, and you still use Artisan, logging and test fakes. Read
the [Laravel adoption guide](/docs/laravel-adoption/) for the full
comparison. Three points matter for a legacy application:

- **The two runtimes can coexist.** The SDK installs beside the embedded
  package. You can keep existing embedded or 1.x workflows where they are and
  write only the cross-language workflows against the SDK.
- **Existing runs do not move.** There is no live migration of in-flight runs
  between embedded and service mode. 1.x history cannot be imported into a
  service runtime at all. Start new cross-language workflows in service mode
  and let the old runs finish where they started.
- **The bridge has version floors.** The Laravel bridge in PHP SDK 3.10 and
  later needs Laravel 12.72 or later in 12.x, or Laravel 13.41 or later in
  13.x. An older application can still run the framework-neutral
  `DurableWorkflow\Worker` from the same package, which needs PHP 8.1, in its
  own process. See the [PHP SDK requirements](/docs/polyglot/php/#requirements).

One naming trap: in service mode, `DURABLE_WORKFLOW_TASK_QUEUE` names a task
queue on the Durable Workflow runtime. It is not a Laravel queue connection,
and the `$queue` property on embedded workflow classes has no effect on it.

## Configure both applications

Install the PHP SDK in the Laravel application:

```bash
composer require durable-workflow/sdk
php artisan vendor:publish --tag=durable-workflow-config
```

Install the Rust integration in the Laravel for Rust application:

```bash
cargo add durable-workflow-laravel
cargo add durable-workflow --no-default-features
cargo add laravel-rust@=0.1.4 --rename laravel
```

The `durable-workflow-laravel` crate pins `laravel-rust` exactly because
Laravel for Rust is still 0.1.x, and it requires Rust 1.99 or later. Its
[README](https://github.com/durable-workflow/sdk-rust/tree/main/integrations/laravel)
lists every setting.

Both integrations read the same environment variable names, but their
defaults differ:

| Setting | Variable | PHP bridge default | Rust crate default |
| --- | --- | --- | --- |
| Runtime URL | `DURABLE_WORKFLOW_RUNTIME_URL` | `http://localhost:8080` | `http://localhost:8080` |
| Namespace | `DURABLE_WORKFLOW_NAMESPACE` | `default` | `default` |
| Task queue | `DURABLE_WORKFLOW_TASK_QUEUE` | `php-workers` | `rust-workers` |

The PHP defaults come from the bridge's published `config/durable-workflow.php`.
The Rust defaults come from the crate's `DurableWorkflowConfig`. Set all three
explicitly in both applications. A namespace is a hard boundary: two workers
in different namespaces never see each other's tasks, even on queues with the
same name.

## Direction 1: a PHP workflow calls a Rust activity

The PHP application owns an invoicing workflow. Rendering the invoice PDF has
moved to the Rust service.

The PHP workflow is an ordinary attributed class. The only cross-language
detail is the `queue` option on the activity call:

```php
<?php

namespace App\Workflows;

use DurableWorkflow\Attribute\Workflow;
use DurableWorkflow\Exception\ActivityFailed;
use DurableWorkflow\Worker\WorkflowContext;

final class InvoiceWorkflow
{
    #[Workflow('billing.invoice')]
    public function run(WorkflowContext $context, int $orderId, int $totalCents): array
    {
        try {
            $pdf = $context->activity(
                'billing.render_invoice_pdf',
                // One argument: an associative array. See "Send one value".
                [['order_id' => $orderId, 'total_cents' => $totalCents]],
                [
                    'queue' => 'rust-workers',
                    'schedule_to_start_timeout' => 600,
                    'start_to_close_timeout' => 30,
                    'retry_policy' => [
                        'max_attempts' => 3,
                        'backoff_seconds' => [2, 10],
                    ],
                ],
            );
        } catch (ActivityFailed $failure) {
            if ($failure->failureType === 'InvoiceRejected') {
                return ['order_id' => $orderId, 'status' => 'rejected'];
            }

            throw $failure;
        }

        return ['order_id' => $orderId, 'status' => 'rendered', 'pdf' => $pdf['path']];
    }
}
```

List the class in `config/durable-workflow.php` under `handlers`, and start it
through an injected `LaravelWorkflowClientInterface`, as in the
[Laravel adoption guide](/docs/laravel-adoption/#php-sdk-service-mode-in-laravel):

```php
$workflows->start(
    InvoiceWorkflow::class,
    [$order->id, $order->total_cents],
    workflowId: "invoice-{$order->id}",
);
```

The Rust application registers the activity in the provider's `worker`
callback:

```rust
use durable_workflow::{ActivityError, Error};
use durable_workflow_laravel::DurableWorkflowServiceProvider;
use serde::{Deserialize, Serialize};

#[derive(Deserialize)]
struct RenderInvoice {
    order_id: i64,
    total_cents: i64,
}

#[derive(Serialize)]
struct RenderedInvoice {
    path: String,
}

fn main() -> std::process::ExitCode {
    laravel::Application::configure()
        .with_providers(|providers| {
            providers.add(DurableWorkflowServiceProvider::new().worker(|mut worker, _app| {
                worker.register_typed_activity(
                    "billing.render_invoice_pdf",
                    |_ctx, request: RenderInvoice| async move {
                        if request.total_cents < 0 {
                            return Err(Error::from(
                                ActivityError::new("InvoiceRejected", "negative invoice total")
                                    .non_retryable(true),
                            ));
                        }
                        // Render and store the PDF here.
                        Ok(RenderedInvoice {
                            path: format!("invoices/{}.pdf", request.order_id),
                        })
                    },
                );
                Ok(worker)
            }));
        })
        .run()
}
```

The Rust worker must run with `DURABLE_WORKFLOW_TASK_QUEUE=rust-workers`. If
the activity needs a Laravel service, run its body inside `app.scope(...)`,
because SDK tasks run outside Laravel's request context. The crate's
[example application](https://github.com/durable-workflow/sdk-rust/blob/main/integrations/laravel/tests/support/app.rs)
shows the pattern.

## Direction 2: a Rust workflow calls a PHP activity

The Rust service now owns month-end billing. The ledger is still in the PHP
application's database, and the PHP code that posts to it has years of rules
in it. The Rust workflow calls it:

```rust
use std::time::Duration;

use durable_workflow::{ActivityOptions, ActivityRetryPolicy};
use serde::{Deserialize, Serialize};

#[derive(Serialize, Deserialize)]
struct CloseInvoice {
    invoice_id: i64,
    customer_id: i64,
    total_cents: i64,
}

#[derive(Serialize)]
struct PostInvoice {
    operation_key: String,
    customer_id: i64,
    total_cents: i64,
}

#[derive(Serialize, Deserialize)]
struct Posted {
    ledger_entry_id: i64,
}

// Inside the same `worker(|mut worker, _app| { ... })` callback:
worker.register_typed_workflow("billing.close_invoice", |ctx, invoice: CloseInvoice| async move {
    let posted: Posted = ctx
        .activity_typed_with_options(
            "legacy.ledger.post_invoice",
            ActivityOptions::new()
                .task_queue("php-workers")
                .schedule_to_start_timeout(Duration::from_secs(600))
                .start_to_close_timeout(Duration::from_secs(30))
                .retry_policy(
                    ActivityRetryPolicy::new(5)
                        .backoff_intervals([Duration::from_secs(5), Duration::from_secs(30)])
                        .non_retryable_error_type("App\\Exceptions\\LedgerPeriodClosed"),
                ),
            PostInvoice {
                // Derived from workflow input, so it is the same on every replay and retry.
                operation_key: format!("invoice-{}", invoice.invoice_id),
                customer_id: invoice.customer_id,
                total_cents: invoice.total_cents,
            },
        )
        .await?;

    Ok(posted)
});
```

Start it from a Laravel for Rust handler through the injected
`Inject<DurableWorkflow>` entry point, where `invoice` is a `CloseInvoice`:

```rust
let id = format!("close-invoice-{}", invoice.invoice_id);
workflows
    .start_with("billing.close_invoice", invoice, StartOptions::new().id(id))
    .await?;
```

On the PHP side, the activity is an attributed method on a class that Laravel
constructs:

```php
<?php

namespace App\Activities;

use App\Models\LedgerEntry;
use DurableWorkflow\Attribute\Activity;
use DurableWorkflow\Worker\ActivityContext;

final class LedgerActivities
{
    #[Activity('legacy.ledger.post_invoice')]
    public function postInvoice(ActivityContext $context, array $invoice): array
    {
        // ledger_entries.operation_key has a unique index.
        $entry = LedgerEntry::createOrFirst(
            ['operation_key' => $invoice['operation_key']],
            [
                'customer_id' => $invoice['customer_id'],
                'total_cents' => $invoice['total_cents'],
            ],
        );

        return ['ledger_entry_id' => $entry->id];
    }
}
```

Add `App\Activities\LedgerActivities::class` to `handlers` and run the PHP
worker with `DURABLE_WORKFLOW_TASK_QUEUE=php-workers`.

These two directions match the cross-language paths that the
[sample app's polyglot stack](https://github.com/durable-workflow/sample-app/tree/main/polyglot)
runs in CI against the published Server and SDKs. The
[PHP worker](https://github.com/durable-workflow/sample-app/blob/main/polyglot/php_worker/worker.php)
and [Rust worker](https://github.com/durable-workflow/sample-app/blob/main/polyglot/rust_worker/src/main.rs)
there use the plain SDK workers. The two Laravel integrations configure and
run the same `Worker` types.

## The footguns

### 1. The activity goes to the wrong queue and waits

If you leave out the queue, an activity is scheduled on the **workflow's**
task queue. A PHP workflow on `php-workers` that calls
`billing.render_invoice_pdf` without `'queue' => 'rust-workers'` puts the task
on `php-workers`. The PHP worker there does not advertise that type, and the
Rust worker is polling a different queue. Nothing fails. The activity waits.

The Server gives an activity task only to a worker on the same namespace and
queue that advertised that **exact** activity type. Workflow tasks are matched
by type in the same way. The run's debug view names the cause. Two findings
are `pending_activity_queue_without_active_pollers` and
`pending_activity_type_unsupported`. The Server's message for an unmatched
workflow says that type matching is "exact and case-sensitive":

```bash
curl -fsS "$DW_SERVER_URL/api/workflows/$WORKFLOW_ID/runs/$RUN_ID/debug" \
  -H "Authorization: Bearer $DW_OPERATOR_TOKEN" \
  -H "X-Durable-Workflow-Control-Plane-Version: 2" \
  -H "X-Namespace: $DW_NAMESPACE"
```

Two habits prevent this:

- **Always pass the queue on a cross-language call**: `'queue' => ...` in PHP
  and `ActivityOptions::new().task_queue(...)` in Rust. Do not rely on two
  applications agreeing about a default.
- **Set a `schedule_to_start_timeout` on cross-language calls.** Without one,
  a task with no matching worker waits indefinitely. With one, it ends as an
  `ActivityTimedOut` failure that the workflow can handle. Make the timeout
  longer than a normal deploy of the other application, so a rolling restart
  does not trigger it.

Changing a queue later has its own rule. The queue is recorded when the
activity is scheduled, and existing activities keep it through retries and
repair. Keep workers on the old queue until that work is finished. See
[recorded activity queues](/docs/polyglot/task-matching-dispatch/#recorded-activity-queues).

Sharing one queue across both languages also works, because matching is by
type. The sample app's `polyglot-to-rust` queue has a PHP workflow worker and
a Rust activity worker. Separate queues are still easier to scale, and easier
to understand at 3 a.m.

### 2. The activity name does not match exactly

Activity type names are compared as exact strings. Rust registers the name you
pass to `register_typed_activity`. PHP takes it from the attribute, and the
attribute's name is **optional**. `#[Activity]` without an argument registers
the activity under the bare method name, such as `postInvoice` or `run`.
`#[Workflow('...')]` requires a name, so this mistake only happens with
activities.

- Always name PHP activities explicitly.
- Use stable, dotted, language-neutral names such as
  `legacy.ledger.post_invoice`. Do not use PHP class names, which the
  [deployment modes page](/docs/polyglot/deployment-modes/) warns against as a
  cross-runtime contract.
- Check what each worker actually registered. The PHP worker prints
  `Registered and polling: ... queue=... workflows=[...] activities=[...]` at
  startup. The Rust `durable-workflow:work` command refuses to start with no
  handlers, or with a handler name registered twice.

### 3. Send one value, not a list of arguments

PHP passes activity arguments as a positional list. The PHP SDK calls your
activity method with the context followed by those arguments. A Rust typed
handler takes **exactly one** request value. A PHP call such as
`$context->activity('billing.render_invoice_pdf', [$orderId, $totalCents])`
sends two arguments. The Rust SDK refuses it with "typed handlers accept one
request value, but the task carried 2 arguments". It reports that as a
non-retryable `ActivityCodecError`, so it fails immediately instead of
retrying.

The Rust side has a matching edge case. When a Rust workflow passes a value
that serializes to a list, such as a `Vec`, an array or a tuple, that list
becomes the argument list. Any other value becomes a single argument.

The rule that avoids both problems: **always send one struct, which arrives
as one associative array**. In PHP, wrap it in the argument list:
`[['order_id' => ..., 'total_cents' => ...]]`. In Rust, pass a struct. The
sample app does the same in both directions. The PHP worker sends `[$request]`
and the Rust worker reads the first argument.

### 4. Values that do not survive the trip

The Avro value schema has separate branches for null, boolean, 64-bit integer,
double, bytes, string, list and string-keyed map. That keeps `7` separate from
`7.0` and a list separate from a map, which is correct. It also exposes PHP's
loose types:

| What you send | What arrives | Fix |
| --- | --- | --- |
| PHP `float`, including the result of `round()` or `/` | Avro double. A Rust `i64` or `u64` field rejects it; an `f64` field accepts it. | Send money as integer cents. Use `intdiv()` or an `(int)` cast before sending. |
| PHP `[]` | An empty **list**. A Rust `HashMap` or `BTreeMap` field fails to decode. | Make the Rust field a `Vec`, an `Option`, or send `AvroMapValue::fromPairs([])` from PHP. |
| Empty Rust map | A `DurableWorkflow\Codec\AvroMapValue` object, not a PHP array. Type hints such as `array $tags` fail. | Do not send empty maps to PHP, or handle `AvroMapValue`. |
| Rust map with numeric-looking keys such as `"42"` | An `AvroMapValue`, because a PHP array would turn the key into an integer. | Key maps with non-numeric strings, or send a list of records. |
| PHP array that is not a list, such as the result of `array_filter()` or `[1 => 'a']` | Refused: `invalid_map_key: Avro Value maps require string keys`. | Re-index with `array_values()`. |
| PHP string with invalid UTF-8, for example from a `latin1` column | Refused: `invalid_utf8_string`. | Convert the encoding, or send binary with `AvroBinaryValue::fromBytes()`. |
| PHP enum, Carbon date, Eloquent model or other object | Refused: `unsupported_value_type: adapt ... before Avro encoding`. | Send `$enum->value`, an ISO-8601 UTC string or epoch seconds, and model IDs. |
| Rust `u64` above `i64::MAX` | Refused: `integer_overflow`. | Use `i64`, or a string for identifiers that can be larger. |
| `null` and `Option::None` | Both become Avro null. | None needed. |

These behaviors come from the
[PHP codec](https://github.com/durable-workflow/sdk-php/blob/main/src/Codec/AvroPayloadCodec.php)
and the [Avro value protocol](/docs/polyglot/avro-value-protocol/), which
requires explicit adapters for dates, enums, decimals and domain objects. Two
Serde defaults matter on the Rust side. Field names are used exactly as
written, so `total_cents` in Rust must be `total_cents` in PHP. Add
`#[serde(rename_all = "camelCase")]` if the PHP side uses camelCase. Unknown
fields are ignored, which helps when you add fields later.

When a value has the wrong type, the failure depends on which side reads it.
A Rust typed activity that cannot decode its input fails with a non-retryable
`ActivityCodecError` before its body runs. A PHP method parameter of the wrong
type fails with `TypeError` when PHP calls it.

### 5. Retries are off unless you turn them on

In service mode, an activity with no retry policy gets **one attempt**. The
Server treats a missing `max_attempts` as 1, and the
[Rust SDK guide](/docs/polyglot/rust/#activity-retry-backoff) and the PHP
guidance say the same. This catches legacy teams because 1.x Laravel Workflow
activities default to `$tries = PHP_INT_MAX`. Code written for that package
assumed it would retry until it succeeded.

Set a policy on every cross-language call, as in both examples above. Then
decide which failures should stop retrying. The two languages report failures
differently:

- **A Rust activity** can declare its own failure non-retryable:
  `ActivityError::new("InvoiceRejected", "...").non_retryable(true)`. The type
  string you pass arrives in PHP as `$failure->failureType`, with
  `$failure->nonRetryable` set.
- **A PHP activity** reports the exception's fully qualified class name as the
  failure type, for example `App\Exceptions\LedgerPeriodClosed`, and marks it
  retryable. To stop retries, list that exact class name in the caller's
  `non_retryable_error_types`, as the Rust workflow above does. The Server
  compares it exactly, so a short class name does not match.

In a Rust workflow, a failed activity returns
`Err(Error::ActivityFailed(failure))`. `failure.exception_type`,
`failure.non_retryable` and `failure.timeout_kind` tell you what happened.

### 6. No timeouts unless you set them

All four activity timeouts are optional: schedule-to-start, start-to-close,
schedule-to-close and heartbeat. None is applied by default. Closing an
attempt also does not stop the code that is running it. Set
`start_to_close_timeout` on every cross-language call. Add
`schedule_to_close_timeout` when the total time across retries matters.

For long activities, set a `heartbeat_timeout` and heartbeat well inside it:
`$context->heartbeat(['processed' => $count])` in PHP, and
`ctx.heartbeat(json!({"processed": count})).await?` in Rust. The Rust SDK
checks locally that the heartbeat timeout is not longer than start-to-close,
and that start-to-close is not longer than schedule-to-close. See
[activity timeouts](/docs/features/timeouts/).

### 7. Changing a contract while runs are in flight

This one hurts most over a long coexistence, because both applications deploy
on their own schedules. Two facts from the
[versioning guide](/docs/features/versioning/#evolving-activity-arguments-and-results)
drive the deploy order:

- **Arguments are recorded when an activity is scheduled.** A retry, or a task
  that is still pending, receives the original arguments, even after the
  workflow code has changed.
- **Results are recorded when an activity completes.** On replay, the workflow
  receives the recorded result without running the activity again.

So deploy **readers before writers**:

1. **New field in the activity input.** Make it optional on the reading side
   first. In Rust, use an `Option` field or `#[serde(default)]`. In PHP, use
   `$invoice['currency'] ?? 'USD'`. Deploy that worker. Then deploy the
   workflow that sends the field.
2. **New field in the activity result.** Make the workflow accept results with
   and without it. Deploy that. Then deploy the activity that returns it.
3. **Renamed field, changed meaning or different representation.** Do not
   change the existing type. Register a new activity type, keep the old one
   registered, and use `patched()` or `getVersion()` at the call site so that
   old runs keep calling the old type. Both SDKs have these methods:
   `$context->patched('ledger-v2')` and `ctx.patched("ledger-v2")?`.
4. **New activity type.** Deploy the worker that registers it and confirm it
   appears in the startup output before the workflow that calls it goes live.
   The `schedule_to_start_timeout` from footgun 1 limits the cost of getting
   this order wrong.

The options on an activity call are part of the history too. The Rust SDK
refuses to replay a run if the activity type, queue, retry policy or timeouts
of an already recorded call have changed. It reports
`recorded_command_detail_mismatch`, `activity_task_queue_mismatch` or
`activity_retry_policy_mismatch`. The PHP SDK documents that changing "the
sequence, type, and details of context operations" can raise
`NonDeterministicWorkflow`. Put changes to those options behind `patched()`
as well.

### 8. Activities that write to the legacy database run at least once

Activity execution is at least once. A worker can finish the write and then
crash before reporting completion. A lost acknowledgement or a timed-out
attempt can also lead to a retry. The Server fences off stale attempts, so a
late completion from an old attempt is refused. That protects the workflow's
history. It does not protect your `ledger_entries` table.

The PHP activity above handles this with an **operation key** from the
workflow input, a unique index and `createOrFirst()`. A second attempt finds
the row the first one wrote and returns the same entry. Two rules apply:

- Derive the key from workflow input or another recorded value. Never create a
  random UUID in workflow code. It would differ on replay, and generating it in
  the activity would differ on each retry.
- `$context->activityExecutionId` (PHP SDK 3.10 and later) stays the same
  across retries of one activity. Use it as a fallback key when there is no
  business key. It is `null` in some execution modes, so check for that. See
  [logical activity identity](/docs/polyglot/php/#activity-identity).

The sample app's
[activity recovery suite](https://github.com/durable-workflow/sample-app/blob/main/polyglot/activities/README.md)
tests this case in all nine PHP, Python and Rust directions. Each activity
commits an effect under a unique operation key, then its worker is killed
with SIGKILL. The test requires exactly one business effect after the retry.

## Local development: one Server, two workers

Run one Server and point both applications at it. With Docker:

```bash
export DW_AUTH_TOKEN=dev-token
docker run -d --name durable-workflow-server \
  -p 127.0.0.1:8080:8080 \
  -v durable-workflow-dev:/app/database \
  -e DW_AUTH_TOKEN="$DW_AUTH_TOKEN" \
  durableworkflow/server:3.33.2
until curl -sf http://localhost:8080/api/ready >/dev/null; do sleep 1; done
```

The [quickstart](/docs/quickstart/) always has the current image pin. Then run
one worker from each application, in separate terminals:

```bash
# Laravel PHP application
DURABLE_WORKFLOW_RUNTIME_URL=http://127.0.0.1:8080 \
DURABLE_WORKFLOW_NAMESPACE=default \
DURABLE_WORKFLOW_TASK_QUEUE=php-workers \
DURABLE_WORKFLOW_TOKEN=dev-token \
  php artisan durable-workflow:worker

# Laravel for Rust application
DURABLE_WORKFLOW_RUNTIME_URL=http://127.0.0.1:8080 \
DURABLE_WORKFLOW_NAMESPACE=default \
DURABLE_WORKFLOW_TASK_QUEUE=rust-workers \
DURABLE_WORKFLOW_TOKEN=dev-token \
  cargo artisan durable-workflow:work
```

The commands differ by one word, `worker` in PHP and `work` in Rust. That
small difference will cost someone a few minutes.

`DURABLE_WORKFLOW_TOKEN` is a single credential for both the client and the
worker role. That is fine locally. In production, give web processes
`DURABLE_WORKFLOW_CLIENT_TOKEN` and worker processes
`DURABLE_WORKFLOW_WORKER_TOKEN`. Both integrations keep the worker credential
out of the application client.

For a fuller reference topology, the sample app's
[polyglot Compose file](https://github.com/durable-workflow/sample-app/blob/main/polyglot/docker-compose.yml)
runs the native Server on MySQL with PHP, Python and Rust workers, each on its
own queue. `scripts/polyglot.sh` starts it and runs a PHP workflow that calls
a Python activity and then a Rust activity.

## A checklist for the coexistence period

- The PHP side runs cross-language workflows in service mode. Old embedded or
  1.x runs finish where they started.
- Both applications set the runtime URL, namespace and task queue explicitly.
- Every cross-language activity call names its queue, retry policy,
  start-to-close timeout and schedule-to-start timeout.
- Every PHP `#[Activity]` has an explicit, dotted name.
- Every payload is one struct or associative array, with integer money,
  string dates, enum values and no empty maps.
- Every activity that writes to the legacy database uses a recorded
  operation key and a unique index.
- Deploys go readers first, then writers, with `patched()` around any change
  to an already scheduled call.

## Read next

- [Deployment Modes](/docs/polyglot/deployment-modes/) and the
  [Laravel adoption guide](/docs/laravel-adoption/), for embedded and service
  mode.
- [Coming from Laravel workflows (Rust)](/docs/polyglot/rust-coming-from-laravel-workflows/),
  for the `durable-workflow-laravel` crate.
- [Avro value protocol](/docs/polyglot/avro-value-protocol/), for the value
  rules behind footgun 4.
- [Versioning](/docs/features/versioning/), for changing workflows and
  activities while runs are in flight.
