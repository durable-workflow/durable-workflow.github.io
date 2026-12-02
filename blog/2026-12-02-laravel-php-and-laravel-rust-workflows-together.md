---
slug: laravel-php-and-laravel-rust-workflows-together
title: "Laravel PHP and Laravel Rust Workflows, Side by Side"
description: "Your team is building a new service in Laravel for Rust, but the Laravel PHP app stays for another year. Here is what usually goes wrong when two apps in two languages share business processes, and how Durable Workflow handles each problem."
authors: [richard]
tags: [polyglot, laravel, rust, php, service-mode]
---

Your team is building the new service in Laravel for Rust. The Laravel PHP
application is not going away for a year. It owns the ledger, the customer
tables and the rules that nobody wants to port in one sprint. Until it is
retired, the two applications share business processes: an invoice is approved
in PHP and rendered in Rust, a month-end close runs in Rust and posts to the
PHP ledger.

Teams usually connect two such applications with HTTP calls between them, or
with jobs that one side dispatches and hopes the other side picks up. That
works until one side deploys during a call, or a request times out after the
write succeeded, or a payload changes shape. This post shows a different
approach. Both applications run workflows and activities on one Durable
Workflow runtime. A PHP workflow calls a Rust activity, a Rust workflow calls
a PHP activity, and the runtime keeps the state between them.

<!-- truncate -->

## The setup

Both applications connect to one Durable Workflow runtime: a
[self-hosted Server](/docs/polyglot/server/) or a
[Cloud namespace](/docs/polyglot/cloud-control-plane/). Each application runs
a worker that polls its own task queue:

| Application | Integration | Worker command | Task queue |
| --- | --- | --- | --- |
| Laravel PHP | PHP SDK Laravel bridge (`durable-workflow/sdk`) | `php artisan durable-workflow:worker` | `php-workers` |
| Laravel for Rust | `durable-workflow-laravel` crate | `cargo run -- durable-workflow:work` | `rust-workers` |

A workflow runs on its own application's queue. When it needs the other
application, it schedules an activity on the other application's queue by
name. The runtime records the call in the workflow's history, gives the task
to a worker that registered that activity type, and records the result. The
applications never call each other directly.

The PHP application joins through the PHP SDK's Laravel bridge. This is
Durable Workflow's [service mode](/docs/polyglot/deployment-modes/), in which
workers in any language connect to the runtime over its worker protocol.
Laravel still builds your workflow and activity classes through its container,
and Artisan, logging and test fakes work as before. The SDK installs beside
the code you already have, and existing workflows keep running where they
started. The [Laravel adoption guide](/docs/laravel-adoption/) covers that
transition. The bridge runs on PHP 8.2 or later with Laravel 12.72 or later,
or on PHP 8.3 or later with Laravel 13.41 or later; see the
[PHP SDK requirements](/docs/polyglot/php/#requirements).

Install each side:

```bash
# Laravel PHP application
composer require durable-workflow/sdk
php artisan vendor:publish --tag=durable-workflow-config

# Laravel for Rust application (the package is named `app`)
cargo new app
cd app
cargo add durable-workflow-laravel
cargo add durable-workflow --no-default-features
cargo add laravel-rust@=0.1.4 --rename laravel
cargo add serde --features derive
```

The Laravel for Rust application's package is named `app`, which is how
Laravel for Rust discovers its console commands, including the
`durable-workflow:work` command that this crate adds:

```toml
[package]
name = "app"
```

Both integrations read the same environment variables. Give each application
the same runtime URL and namespace, and its own task queue:

```bash
# Laravel PHP .env
DURABLE_WORKFLOW_RUNTIME_URL=http://127.0.0.1:8080
DURABLE_WORKFLOW_NAMESPACE=billing
DURABLE_WORKFLOW_TASK_QUEUE=php-workers

# Laravel for Rust .env
DURABLE_WORKFLOW_RUNTIME_URL=http://127.0.0.1:8080
DURABLE_WORKFLOW_NAMESPACE=billing
DURABLE_WORKFLOW_TASK_QUEUE=rust-workers
```

Web processes get `DURABLE_WORKFLOW_CLIENT_TOKEN`, and worker processes get
`DURABLE_WORKFLOW_WORKER_TOKEN`. Both integrations keep the worker credential
out of the application's client.

## A PHP workflow that calls a Rust activity

The PHP application owns invoicing. A person approves an invoice in the PHP
back office, and the Rust service renders the PDF.

```php
<?php

namespace App\Workflows;

use DurableWorkflow\Attribute\Signal;
use DurableWorkflow\Attribute\Workflow;
use DurableWorkflow\Worker\WorkflowContext;

final class InvoiceWorkflow
{
    #[Workflow('billing.invoice')]
    public function run(WorkflowContext $context, int $orderId, int $totalCents): array
    {
        $approved = $context->waitCondition(
            static fn (): bool => $context->signals('approve') !== [],
            key: 'invoice-approved',
            timeout: '3 days',
        );

        if (! $approved) {
            return ['order_id' => $orderId, 'status' => 'expired'];
        }

        $pdf = $context->activity(
            'billing.render_invoice_pdf',
            [['order_id' => $orderId, 'total_cents' => $totalCents]],
            [
                'queue' => 'rust-workers',
                'start_to_close_timeout' => '30 seconds',
                'retry_policy' => ['max_attempts' => 3, 'backoff_seconds' => [2, 10]],
            ],
        );

        return ['order_id' => $orderId, 'status' => 'rendered', 'pdf' => $pdf['path']];
    }

    #[Signal('approve')]
    public function approve(string $approvedBy): void
    {
    }
}
```

Add the class to `handlers` in `config/durable-workflow.php`. Start and signal
it through the injected `DurableWorkflow\Bridge\Laravel\LaravelWorkflowClientInterface`:

```php
$workflows->start(
    InvoiceWorkflow::class,
    [$order->id, $order->total_cents],
    workflowId: "invoice-{$order->id}",
);

// Later, from the approval controller:
$workflows->handle(InvoiceWorkflow::class, "invoice-{$order->id}")
    ->signal('approve', [$request->user()->email]);
```

The Rust application registers the activity in the provider's `worker`
callback:

```rust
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

An activity that needs a Laravel service runs its body in `app.scope(...)`.
The crate's
[example application](https://github.com/durable-workflow/sdk-rust/blob/main/integrations/laravel/tests/support/app.rs)
shows the pattern.

## A Rust workflow that calls PHP activities

The Rust service owns month-end billing. To close an invoice, it posts the
amount to the PHP ledger and then charges the customer from Rust. If the charge
fails, the ledger entry is reversed.

```rust
use std::time::Duration;

use durable_workflow::{ActivityOptions, ActivityRetryPolicy};
use serde::{Deserialize, Serialize};

#[derive(Serialize, Deserialize, laravel::validation::Validate)]
struct CloseInvoice {
    invoice_id: i64,
    customer_id: i64,
    total_cents: i64,
}

#[derive(Serialize)]
struct LedgerPosting {
    operation_key: String,
    customer_id: i64,
    total_cents: i64,
}

#[derive(Serialize, Deserialize)]
struct Posted {
    ledger_entry_id: i64,
}

#[derive(Serialize, Deserialize)]
struct Charged {
    idempotency_key: String,
}

fn php_ledger() -> ActivityOptions {
    ActivityOptions::new()
        .task_queue("php-workers")
        .start_to_close_timeout(Duration::from_secs(30))
        .retry_policy(
            ActivityRetryPolicy::new(5)
                .backoff_intervals([Duration::from_secs(5), Duration::from_secs(30)]),
        )
}

// Inside the provider's `worker(|mut worker, _app| { ... })` callback:
worker.register_typed_workflow("billing.close_invoice", |ctx, invoice: CloseInvoice| async move {
    let mut saga = ctx.saga();
    let outcome = async {
        let posted: Posted = ctx
            .activity_typed_with_options(
                "legacy.ledger.post_invoice",
                php_ledger(),
                LedgerPosting {
                    operation_key: format!("invoice-{}", invoice.invoice_id),
                    customer_id: invoice.customer_id,
                    total_cents: invoice.total_cents,
                },
            )
            .await?;
        saga.add_compensation_with_options("legacy.ledger.reverse_entry", php_ledger(), &posted)?;

        let charged: Charged = ctx
            .activity_typed_with_options(
                "payments.charge",
                ActivityOptions::new()
                    .task_queue("rust-workers")
                    .start_to_close_timeout(Duration::from_secs(30))
                    .retry_policy(ActivityRetryPolicy::new(3).non_retryable_error_type("CardDeclined")),
                &invoice,
            )
            .await?;
        Ok(charged)
    }
    .await;

    saga.finish(outcome).await
});

worker.register_typed_activity("payments.charge", |ctx, invoice: CloseInvoice| async move {
    let key = match ctx.activity_execution_id() {
        Some(id) => format!("billing:charge:{id}"),
        None => format!("billing:charge:invoice-{}", invoice.invoice_id),
    };
    // Call the payment provider with `key` as its idempotency key.
    Ok(Charged { idempotency_key: key })
});
```

The PHP application implements both ledger activities:

```php
<?php

namespace App\Activities;

use App\Models\LedgerEntry;
use DurableWorkflow\Attribute\Activity;
use DurableWorkflow\Worker\ActivityContext;

final class LedgerActivities
{
    #[Activity('legacy.ledger.post_invoice')]
    public function postInvoice(ActivityContext $context, array $posting): array
    {
        $entry = LedgerEntry::createOrFirst(
            ['operation_key' => $posting['operation_key']],
            [
                'customer_id' => $posting['customer_id'],
                'total_cents' => $posting['total_cents'],
            ],
        );

        return ['ledger_entry_id' => $entry->id];
    }

    #[Activity('legacy.ledger.reverse_entry')]
    public function reverseEntry(ActivityContext $context, array $posted): array
    {
        LedgerEntry::whereKey($posted['ledger_entry_id'])
            ->whereNull('reversed_at')
            ->update(['reversed_at' => now()]);

        return ['reversed_entry_id' => $posted['ledger_entry_id']];
    }
}
```

Add the class to `handlers`, and start the workflow from a Laravel for Rust
handler through `Inject<DurableWorkflow>`:

```rust
use durable_workflow_laravel::{DurableWorkflow, StartOptions};
use laravel::prelude::*;

async fn close_invoice(
    workflows: Inject<DurableWorkflow>,
    Json(invoice): Json<CloseInvoice>,
) -> laravel::Result<String> {
    let id = format!("close-invoice-{}", invoice.invoice_id);
    let workflow = workflows
        .start_with("billing.close_invoice", invoice, StartOptions::new().id(id))
        .await?;

    Ok(workflow.id().to_owned())
}
```

The ledger is an ordinary Eloquent model. The unique index on `operation_key`
is what makes the posting idempotent:

```php
// database/migrations/..._create_ledger_entries_table.php
Schema::create('ledger_entries', function (Blueprint $table) {
    $table->id();
    $table->string('operation_key')->unique();
    $table->unsignedBigInteger('customer_id');
    $table->bigInteger('total_cents');
    $table->timestamp('reversed_at')->nullable();
    $table->timestamps();
});
```

```php
// app/Models/LedgerEntry.php
namespace App\Models;

use Illuminate\Database\Eloquent\Model;

final class LedgerEntry extends Model
{
    protected $fillable = ['operation_key', 'customer_id', 'total_cents', 'reversed_at'];
}
```

Both directions follow the cross-language paths that the
[sample app's polyglot stack](https://github.com/durable-workflow/sample-app/tree/main/polyglot)
runs in CI against the published Server and SDKs, with a
[PHP worker](https://github.com/durable-workflow/sample-app/blob/main/polyglot/php_worker/worker.php)
and a [Rust worker](https://github.com/durable-workflow/sample-app/blob/main/polyglot/rust_worker/src/main.rs).
The two Laravel integrations configure and run the same SDK `Worker` types.

## What usually goes wrong, and how this setup handles it

### One app is down or deploying when the other needs it

With a direct HTTP call, a deploy of the PHP application fails the Rust
request in the middle of the process. Someone has to notice and rerun it. With
a fire-and-forget job, the work can be lost or run twice, and nobody knows
which.

Here, scheduling an activity writes a task to the runtime, not a request to
the other application. If no PHP worker is running when the Rust workflow
schedules `legacy.ledger.post_invoice`, the task waits on `php-workers`. When
a PHP worker that registered that type starts, it claims the task, runs it,
and the Rust workflow continues from the same line. The workflow's own worker
can also restart in the meantime. Its next worker replays the recorded history
and continues without running completed activities again.

The `start_to_close_timeout` and retry policy in the examples handle a worker
that dies during an attempt. The attempt ends at its deadline, and the retry
runs on a live worker with the same arguments. Durable timers, such as the
three-day approval window, keep running in the Server while every worker is
stopped.

The sample app tests these cases with the published packages. Its
[activity suites](https://github.com/durable-workflow/sample-app/blob/main/polyglot/activities/README.md)
run all nine PHP, Python and Rust directions. In one, workflows wait with an
activity that no running worker handles; new workers start, run each activity
once and complete the original workflow. In another, an activity worker is
killed with SIGKILL during an attempt, and the retry completes the original run.

### A failure halfway through leaves two databases inconsistent

When the PHP ledger has the entry but the Rust charge failed, a hand-written
integration needs a cleanup job, and someone has to know it exists.

The Rust workflow above uses a saga. Each compensation is registered only
after its forward step succeeds. `saga.finish(outcome)` returns the result on
success. On failure, it runs the registered compensations in reverse order and
then returns the original failure. A compensation is an ordinary activity, so
it can run in either language: here a Rust workflow compensates with a PHP
activity. The PHP SDK has the same feature through `$context->saga()->run(...)`
and `$saga->addCompensation(...)`, with the same activity options. Compensation
progress is recorded in history, so a worker restart during compensation
continues with the next step. See the
[PHP SDK saga guide](https://php.durable-workflow.com/build/workflows-activities/)
and the [Rust `Saga` reference](https://rust.durable-workflow.com/durable_workflow/struct.Saga.html).

### A retry charges the customer twice

Retries are what make the system resilient, and also what can write the same
row twice. An attempt can finish its write and then lose its worker before the
result is recorded.

Each activity call states its own retry policy: how many attempts, the delay
between them, and which failure types end retries immediately, such as
`CardDeclined` above. The Server refuses a result from an attempt that has
already been replaced, so the workflow's history records exactly one outcome.

For the write itself, both SDKs give the activity a stable identity:

- The ledger posting uses an **operation key** derived from workflow input,
  `invoice-{id}`. With a unique index and `createOrFirst()`, a second attempt
  finds the first attempt's row and returns the same entry.
- The charge uses the **activity execution ID**, which stays the same across
  retries of one activity. PHP exposes it as `$context->activityExecutionId`,
  and Rust as `ctx.activity_execution_id()`. The documented pattern falls back
  to a business key when the ID is not available, as the Rust activity does.

The sample app's external-effects suite runs this in every PHP, Python and Rust
direction: an activity commits an effect under an operation key, its worker is
killed, and the retry produces exactly one business effect. See
[logical activity identity](/docs/polyglot/php/#activity-identity) and its
[Rust equivalent](/docs/polyglot/rust/#activity-identity).

### The two apps disagree about the payload format

Between two applications, every message format is a contract that someone
writes and maintains: JSON shapes, field names, how dates and money are
encoded. In two languages, each side keeps its own copy.

Durable Workflow uses one [Avro value schema](/docs/polyglot/avro-value-protocol/)
for every workflow input, activity argument, result, signal and failure detail,
in every SDK. You do not write or register schemas between your applications.
The Rust struct and the PHP array are two views of the same value:

```rust
#[derive(Serialize, Deserialize)]
struct LedgerPosting {
    operation_key: String,   // PHP string
    customer_id: i64,        // PHP int
    total_cents: i64,        // PHP int
}
```

```php
['operation_key' => 'invoice-42', 'customer_id' => 7, 'total_cents' => 1999]
```

The schema has separate types for integers and doubles, text and bytes, and
lists and maps, so `7` stays an integer and a list stays a list in both
languages. Send money as integer cents, dates as ISO-8601 UTC strings, and enums
as their `->value`. Pass one struct, or one associative array, as each
activity's argument: a Rust typed handler takes exactly one request value. A
value the schema cannot carry, such as a PHP object or a map with integer keys,
is refused at the sender with a named error, for example
`unsupported_value_type` or `invalid_map_key`. Nothing is silently converted.
In Rust, field names match the struct as written, and Serde's `rename_all`
attribute maps them if the PHP side uses another style.

### A process waits for days, across both apps

Approvals, webhooks and payment settlements take hours or days. Without a
workflow engine, each application stores a status column and runs a scheduled
job to poll it.

The invoice workflow above waits with `waitCondition()` for an `approve` signal,
with a three-day timeout. While it waits, no worker holds the run in memory.
The Server keeps the wait and the timer, and the PHP controller's `signal()`
call resumes the run. Rust workflows have the same tools:

```rust
let decision = ctx
    .next_signal("decide")
    .timeout(Duration::from_secs(3 * 86_400))
    .await?;  // None when the three days pass

ctx.sleep(Duration::from_secs(86_400)).await?;
```

Register the signal name with `worker.declare_workflow_signals(...)`. The Rust
integration can also build a signed link that sends one signal to one run,
such as an "Approve" button in an email. See
[Coming from Laravel workflows (Rust)](/docs/polyglot/rust-coming-from-laravel-workflows/#send-a-signal-from-a-link).

### The two apps deploy on different days while processes are in flight

Each application deploys on its own schedule, and a three-day approval will
cross several deploys.

The runtime records every activity's arguments when it is scheduled and its
result when it completes. A deploy does not change either, so an in-flight run
replays against its own history. The
[versioning guide](/docs/features/versioning/#evolving-activity-arguments-and-results)
gives the rollout order, and it is the same in both languages: deploy the
reader of a value before the writer.

1. To add a field to an activity's input, make the activity accept it as
   optional (a Rust `Option` or `#[serde(default)]`, or
   `$posting['currency'] ?? 'USD'` in PHP), deploy that worker, then deploy the
   workflow that sends it.
2. To add a field to a result, make the workflow accept results with and
   without it, deploy that, then deploy the activity that returns it.
3. To change what a call does, register a new activity type and choose it with
   `patched()` at the call site. In-flight runs keep the old path and new runs
   take the new one:

```php
$type = $context->patched('ledger-v2') ? 'legacy.ledger.post_invoice_v2' : 'legacy.ledger.post_invoice';
```

```rust
let activity = if ctx.patched("ledger-v2")? { "legacy.ledger.post_invoice_v2" } else { "legacy.ledger.post_invoice" };
```

Replay also checks itself. If deployed Rust workflow code would schedule a
different activity type, queue or retry policy than the history records, the
SDK stops that workflow task with a named replay error, such as
`activity_task_queue_mismatch`. The PHP SDK raises `NonDeterministicWorkflow`
when recorded operations change. Neither continues on a diverged path. See
[failures and recovery](/docs/failures-and-recovery/).

### Nobody can tell where a cross-app process is stuck

With HTTP between two applications, a stuck process means reading two sets of
logs and lining up timestamps.

Here, one run has one history, whichever language ran each step. The Rust
workflow's history holds the PHP ledger posting, the Rust charge and any
compensation, in order, with their arguments, results, attempts and failures.
Cloud includes Managed Waterline for browsing runs. A self-hosted Server can
have Waterline deployed beside it in service mode, as the sample app's
polyglot stack does. For a run that is waiting, the Server's debug view names
the reason:

```bash
curl -fsS "$DW_SERVER_URL/api/workflows/$WORKFLOW_ID/runs/$RUN_ID/debug" \
  -H "Authorization: Bearer $DW_OPERATOR_TOKEN" \
  -H "X-Durable-Workflow-Control-Plane-Version: 2" \
  -H "X-Namespace: $DW_NAMESPACE"
```

A pending activity with no worker on its queue is reported as
`pending_activity_queue_without_active_pollers`. A queue whose workers do not
register that activity type is reported as `pending_activity_type_unsupported`,
with each active worker's ID, runtime (`php` or `rust`) and registered types.
The PHP worker also prints its queue and registered types when it starts,
and the Rust worker prints its queue. See
[recorded queue diagnostics](/docs/polyglot/task-matching-dispatch/#recorded-queue-diagnostics).

## Run both apps against one local Server

Start a Server with Docker. The [quickstart](/docs/quickstart/) has the current
image pin:

```bash
export DW_AUTH_TOKEN=dev-token
docker run -d --name durable-workflow-server \
  -p 127.0.0.1:8080:8080 \
  -v durable-workflow-dev:/app/database \
  -e DW_AUTH_TOKEN="$DW_AUTH_TOKEN" \
  durableworkflow/server:3.33.2
until curl -sf http://localhost:8080/api/ready >/dev/null; do sleep 1; done
```

The Server creates the `default` namespace on first start. Use
`DURABLE_WORKFLOW_NAMESPACE=default` locally, then run one worker from each
application in its own terminal. Locally, `DURABLE_WORKFLOW_TOKEN` can serve
as both the client and worker credential:

```bash
# Laravel PHP application
DURABLE_WORKFLOW_NAMESPACE=default DURABLE_WORKFLOW_TOKEN=dev-token \
  php artisan durable-workflow:worker

# Laravel for Rust application
DURABLE_WORKFLOW_NAMESPACE=default DURABLE_WORKFLOW_TOKEN=dev-token \
  cargo run -- durable-workflow:work
```

For a fuller reference, the sample app's
[polyglot Compose file](https://github.com/durable-workflow/sample-app/blob/main/polyglot/docker-compose.yml)
runs the native Server on MySQL with PHP, Python and Rust workers on their own
queues and a Waterline service. `scripts/polyglot.sh` starts it and runs a PHP
workflow that calls a Python activity and then a Rust activity.

## Read next

- [Deployment Modes](/docs/polyglot/deployment-modes/) and the
  [Laravel adoption guide](/docs/laravel-adoption/)
- [Coming from Laravel workflows (Rust)](/docs/polyglot/rust-coming-from-laravel-workflows/)
  and the [`durable-workflow-laravel` README](https://github.com/durable-workflow/sdk-rust/tree/main/integrations/laravel)
- [Avro value protocol](/docs/polyglot/avro-value-protocol/)
- [Versioning](/docs/features/versioning/)
