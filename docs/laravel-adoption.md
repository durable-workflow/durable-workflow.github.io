---
sidebar_position: 4
title: Move a Laravel App to Service Mode
description: Move a Laravel application from Workflow v1 or the embedded 2.0 library to service mode, with the PHP SDK's Laravel bridge and a self-hosted Server, including drain, cut-over and rollback.
tags:
  - laravel
  - migration
  - service-mode
keywords:
  - Laravel Durable Workflow migration
  - Laravel service mode
  - v1 to service mode
  - embedded to service mode
  - durable-workflow/sdk Laravel bridge
---

# Move a Laravel App to Service Mode

Laravel applications run Durable Workflow in service mode. A self-hosted
Server owns durable state, timers and task delivery. Your Laravel
application keeps its dependency injection, configuration, Artisan, logging,
events and test fakes, and uses the PHP SDK's Laravel bridge to start
workflows and run workers.

The embedded Laravel library (`durable-workflow/workflow`) ran the engine
inside the application. It is frozen: it gets security fixes but no new
features, and nothing is removed for existing users. This page moves an
existing application from that library, either Workflow v1 or the embedded
2.0 line, to service mode. Starting a new project? Follow the
[quickstart](/docs/quickstart/) and the [PHP SDK guide](/docs/polyglot/php/).

## Find your starting point {#starting-point}

| Starting point | How to recognize it | Runs in progress | Details |
| --- | --- | --- | --- |
| Workflow v1 | `durable-workflow/workflow` 1.x. Workflows extend `Workflow\Workflow` and `yield` from an `execute()` generator. | Finish on v1. v1 history cannot be imported into the Server. | [From Workflow v1](#from-v1) |
| Embedded 2.0 | `durable-workflow/workflow` 2.x. Workflows extend `Workflow\V2\Workflow` and implement `handle()`. | Finish in place, or import eligible runs into the Server. | [From embedded 2.0](#from-embedded-v2) |

Both paths reach the same destination and share the steps below. Only the
code changes and the handling of runs in progress differ.

## What changes {#what-changes}

| Concern | Before: v1 or embedded 2.0 | After: service mode |
| --- | --- | --- |
| Runtime owner | The Laravel application runs the engine, history, timers and replay. | Your team operates a self-hosted Server. Laravel runs clients and workers, not the runtime. |
| Composer package | `durable-workflow/workflow` | `durable-workflow/sdk`. It does not depend on `durable-workflow/workflow`. |
| Processes | Web and CLI processes plus Laravel queue workers or Horizon. | Web and CLI processes plus `php artisan durable-workflow:worker`, and the Server. |
| State and queues | Workflow rows in the application database; workflow, activity and timer jobs in Laravel queues. | History and task state in Server persistence. `DURABLE_WORKFLOW_TASK_QUEUE` names a Server task queue, not a Laravel queue connection. Your database needs no workflow tables. |
| Workflow and activity identity | PHP class names (v1), or aliases under `workflows.v2.types` (embedded 2.0). | String type keys such as `#[Workflow('orders.fulfill')]`, which workers in any language can serve. |
| Operator UI | The Waterline Composer package inside the application. | [Waterline built into the Server](/docs/monitoring/#built-in-waterline) from 3.52.1, off until you turn it on. |

## Requirements {#requirements}

The Laravel bridge in PHP SDK 3.51.0 and later needs Laravel 12.77.0 or later
in 12.x with PHP 8.2 or later, or Laravel 13.46.0 or later in 13.x with PHP
8.3 or later. See the [PHP SDK requirements](/docs/polyglot/php/#requirements)
and [published Laravel support](/docs/compatibility/#laravel-support). An older
v1 application may need a framework upgrade first. Keep its v1 runtime and
open runs intact during that upgrade.

## 1. Start a Server {#start-a-server}

For development, start the [local Server from the quickstart](/docs/quickstart/#2-start-the-local-server).
For shared environments, deploy the [self-hosted Server](/docs/polyglot/server/)
with role credentials, TLS and backups, and create the namespace the
application will use, for example with `dw namespace:create production`. Run
the Server beside the existing application: nothing in the application changes
yet.

## 2. Install the PHP SDK and the Laravel bridge {#install-the-sdk}

Install the SDK in the same application. It uses the `DurableWorkflow\`
namespace, so it installs beside `durable-workflow/workflow` and both runtimes
can serve their own runs during the transition:

<!-- docs-example id="laravel.adoption.service.install" -->
```bash
composer require %%artifact.publishedPhpSdkComposerPackage%%
```

Supported Laravel versions auto-discover the provider. On an unsupported or
unknown Laravel or PHP version, the provider refuses before registering any
configuration, clients or workers. Publish the package configuration with
`php artisan vendor:publish --tag=durable-workflow-config`, then list the
attributed handler classes:

<!-- docs-example id="laravel.adoption.service.config" -->
```php
<?php

return [
    'runtime_url' => env('DURABLE_WORKFLOW_SERVER_URL', 'http://localhost:8080'),
    'namespace' => env('DURABLE_WORKFLOW_NAMESPACE', 'production'),
    'task_queue' => env('DURABLE_WORKFLOW_TASK_QUEUE', 'orders'),
    'handlers' => [
        App\Workflows\FulfillOrderWorkflow::class,
        App\Activities\ReserveInventoryActivity::class,
    ],
    'poll_timeout_seconds' => 5,
];
```

The bridge reads the [environment variables shared by every SDK](/docs/polyglot/sdk-environment/):

| Variable | Set it to |
| --- | --- |
| `DURABLE_WORKFLOW_SERVER_URL` | The Server's base URL, such as `https://workflow.example.com`. |
| `DURABLE_WORKFLOW_NAMESPACE` | The namespace you created. |
| `DURABLE_WORKFLOW_TASK_QUEUE` | The default task queue for workers and new starts. |
| `DURABLE_WORKFLOW_CLIENT_TOKEN` | The credential for web, CLI and queue processes that start and inspect workflows. |
| `DURABLE_WORKFLOW_WORKER_TOKEN` | The credential for `durable-workflow:worker` processes. |
| `DURABLE_WORKFLOW_AUTH_TOKEN` | One credential for both roles, when it is intentionally authorized for both. |

For the local Server, `DURABLE_WORKFLOW_SERVER_URL=http://localhost:8080` and
`DURABLE_WORKFLOW_AUTH_TOKEN=dev-token` are enough. An application whose
`config/durable-workflow.php` was published by an earlier SDK release keeps
reading the names it was published with; republish it.

## 3. Port workflow and activity code {#port-the-code}

Write the service-mode classes beside the old ones, for example under a new
`App\Durable` namespace. Keep the old classes until every run that started on
the old runtime has finished, because those runs still replay them.

| Before | After: PHP SDK |
| --- | --- |
| A workflow class extends `Workflow\Workflow` (v1) or `Workflow\V2\Workflow` (embedded 2.0). | A plain class with a `#[Workflow('type.key')]` method that receives a `WorkflowContext`. |
| `yield activity(ReserveInventoryActivity::class, $id)` (v1) or `activity(...)` (embedded 2.0). | `$context->activity('orders.reserve', [$id])`, addressed by type key. |
| An activity extends `Activity`, with `execute()` (v1) or `handle()` (embedded 2.0). | A plain class with an `#[Activity('type.key')]` method that receives an `ActivityContext`. Laravel constructs it, so dependencies use the constructor. |
| `WorkflowStub::make(...)->start(...)` | Inject `LaravelWorkflowClientInterface` and call `start()`. |
| `$connection`, `$queue` or `WorkflowOptions` select a Laravel queue. | The `task_queue` setting or `DURABLE_WORKFLOW_TASK_QUEUE` selects a Server task queue. |
| `'30 minutes'` strings in `timer()` and `await()`. | The same strings, `DateInterval` and `CarbonInterval`, from PHP SDK 3.9.0. Rewrite ISO 8601 strings as `new DateInterval(...)`. See [durations](/docs/polyglot/php/#durations). |
| `WorkflowStub::fake()` | `DurableWorkflow::fake()` for application code, and the SDK's worker test harness for handlers. |

Choose type keys deliberately. From v1, pick a stable string for each workflow
and activity class. From embedded 2.0, reuse the aliases under
`workflows.v2.types` so the type keys stay the same. Signals, queries,
updates, child workflows, side effects and sagas are covered in the
[PHP SDK guide](/docs/polyglot/php/).

The example below reserves inventory for `orders.fulfill`. Inventory
reservation and any business event consumer must be idempotent, because an
activity can run more than once after a retry or a lost completion
acknowledgement. Expand the code you are starting from to compare it with the
service-mode version.

<details>
<summary>Before: Workflow v1 code</summary>

<!-- docs-example id="laravel.adoption.v1.handlers" -->
```php
<?php

use App\Contracts\InventoryGateway;
use App\Contracts\OrderPolicy;
use App\Events\InventoryReserved;
use Illuminate\Contracts\Events\Dispatcher;
use Psr\Log\LoggerInterface;
use Workflow\Activity;
use Workflow\Workflow;
use Workflow\WorkflowOptions;
use Workflow\WorkflowStub;
use function Workflow\activity;

final class FulfillOrderWorkflow extends Workflow
{
    public function execute(string $orderId): \Generator
    {
        return yield activity(ReserveInventoryActivity::class, $orderId);
    }
}

final class ReserveInventoryActivity extends Activity
{
    public function execute(
        OrderPolicy $orders,
        InventoryGateway $inventory,
        LoggerInterface $logger,
        Dispatcher $events,
        string $orderId,
    ): array {
        $orders->assertFulfillable($orderId);
        $reservation = $inventory->reserve($orderId);
        $logger->info('Inventory reserved', ['order_id' => $orderId]);
        $events->dispatch(new InventoryReserved($orderId));

        return $reservation;
    }
}

final class StartOrderFulfillment
{
    public function __construct(private readonly LoggerInterface $logger)
    {
    }

    public function start(string $orderId): void
    {
        $workflow = WorkflowStub::make(FulfillOrderWorkflow::class);
        $workflow->start($orderId, new WorkflowOptions('redis', 'orders'));
        $this->logger->info('Order workflow started', ['order_id' => $orderId]);
    }
}
```

</details>

<details>
<summary>Before: embedded 2.0 code</summary>

<!-- docs-example id="laravel.adoption.v2-embedded.handlers" -->
```php
<?php

use App\Contracts\InventoryGateway;
use App\Contracts\OrderPolicy;
use App\Events\InventoryReserved;
use Illuminate\Contracts\Events\Dispatcher;
use Psr\Log\LoggerInterface;
use Workflow\V2\Activity;
use Workflow\V2\Workflow;
use Workflow\V2\WorkflowStub;
use function Workflow\V2\activity;

final class FulfillOrderWorkflow extends Workflow
{
    public ?string $connection = 'redis';
    public ?string $queue = 'orders';

    public function __construct(private readonly OrderPolicy $orders)
    {
    }

    public function handle(string $orderId): array
    {
        $this->orders->assertFulfillable($orderId);

        return activity(ReserveInventoryActivity::class, $orderId);
    }
}

final class ReserveInventoryActivity extends Activity
{
    public ?string $connection = 'redis';
    public ?string $queue = 'orders';

    public function __construct(
        private readonly OrderPolicy $orders,
        private readonly InventoryGateway $inventory,
        private readonly LoggerInterface $logger,
        private readonly Dispatcher $events,
    ) {
    }

    public function handle(string $orderId): array
    {
        $this->orders->assertFulfillable($orderId);
        $reservation = $this->inventory->reserve($orderId);
        $this->logger->info('Inventory reserved', ['order_id' => $orderId]);
        $this->events->dispatch(new InventoryReserved($orderId));

        return $reservation;
    }
}

final class StartOrderFulfillment
{
    public function __construct(private readonly LoggerInterface $logger)
    {
    }

    public function start(string $orderId): void
    {
        WorkflowStub::make(FulfillOrderWorkflow::class, "order-{$orderId}")
            ->start($orderId);
        $this->logger->info('Order workflow started', ['order_id' => $orderId]);
    }
}
```

</details>

The service-mode workflow and activity use string type keys. Laravel
constructs both classes, so their dependencies use ordinary constructors.
Keep anything a replayed workflow reads deterministic and config-backed;
database, network, clock and other side effects belong in activities:

<!-- docs-example id="laravel.adoption.service.handlers" -->
```php
<?php

use App\Contracts\InventoryGateway;
use App\Contracts\OrderPolicy;
use App\Events\InventoryReserved;
use DurableWorkflow\Attribute\Activity;
use DurableWorkflow\Attribute\Workflow;
use DurableWorkflow\Worker\ActivityContext;
use DurableWorkflow\Worker\WorkflowContext;
use Illuminate\Contracts\Events\Dispatcher;
use Psr\Log\LoggerInterface;

final class FulfillOrderWorkflow
{
    public function __construct(private readonly OrderPolicy $orders)
    {
    }

    #[Workflow('orders.fulfill')]
    public function run(WorkflowContext $context, string $orderId): array
    {
        $this->orders->assertFulfillable($orderId);

        return $context->activity('orders.reserve', [$orderId]);
    }
}

final class ReserveInventoryActivity
{
    public function __construct(
        private readonly OrderPolicy $orders,
        private readonly InventoryGateway $inventory,
        private readonly LoggerInterface $logger,
        private readonly Dispatcher $events,
    ) {
    }

    #[Activity('orders.reserve')]
    public function run(ActivityContext $context, string $orderId): array
    {
        $this->orders->assertFulfillable($orderId);
        $reservation = $this->inventory->reserve($orderId);
        $this->logger->info('Inventory reserved', ['order_id' => $orderId]);
        $this->events->dispatch(new InventoryReserved($orderId));

        return $reservation;
    }
}
```

Application code injects the Laravel-native SDK interface instead of reaching
through a facade or assembling a transport client. The attributed class
supplies the workflow type, and published configuration supplies the default
task queue:

<!-- docs-example id="laravel.adoption.service.client" -->
```php
<?php

use DurableWorkflow\Bridge\Laravel\LaravelWorkflowClientInterface;
use DurableWorkflow\WorkflowHandleInterface;

final class StartOrderFulfillment
{
    public function __construct(
        private readonly LaravelWorkflowClientInterface $workflows,
    ) {
    }

    public function start(string $orderId): WorkflowHandleInterface
    {
        return $this->workflows->start(
            FulfillOrderWorkflow::class,
            [$orderId],
            workflowId: "order-{$orderId}",
        );
    }

    public function handle(string $orderId): WorkflowHandleInterface
    {
        return $this->workflows->handle(
            FulfillOrderWorkflow::class,
            "order-{$orderId}",
        );
    }
}
```

The shipped facade fake replaces the same injected interface used by
application code:

<!-- docs-example id="laravel.adoption.service.fake" -->
```php
<?php

use DurableWorkflow\Bridge\Laravel\Facades\DurableWorkflow;

$workflows = DurableWorkflow::fake()
    ->setWorkflowResult('order-1001', ['status' => 'fulfilled']);

app(StartOrderFulfillment::class)->start('1001');
$result = app(StartOrderFulfillment::class)->handle('1001')->result();

$this->assertSame(['status' => 'fulfilled'], $result);
$workflows->assertWorkflowStarted(
    FulfillOrderWorkflow::class,
    ['1001'],
    workflowId: 'order-1001',
);
$workflows->assertResultRequested('order-1001');
```

Use the SDK's worker test harness when testing workflow and activity handler
commands; the client fake does not execute remote worker code.

## 4. Run service-mode workers {#run-workers}

After publishing the configuration, cache only non-secret settings. Start the
worker with only its worker-role credential:

<!-- docs-example id="laravel.adoption.service.worker" -->
```bash
php artisan vendor:publish --tag=durable-workflow-config
env -u DURABLE_WORKFLOW_AUTH_TOKEN \
  -u DURABLE_WORKFLOW_CLIENT_TOKEN \
  -u DURABLE_WORKFLOW_WORKER_TOKEN \
  DURABLE_WORKFLOW_SERVER_URL="$SERVER_URL" \
  DURABLE_WORKFLOW_NAMESPACE=production \
  DURABLE_WORKFLOW_TASK_QUEUE=orders \
  php artisan config:cache
env -u DURABLE_WORKFLOW_CLIENT_TOKEN \
  DURABLE_WORKFLOW_WORKER_TOKEN="$WORKER_SECRET" \
  php artisan durable-workflow:worker
```

With no `--queue` override, the Artisan worker polls the configured `orders`
task queue. Its registered-and-polling diagnostic names the runtime, namespace,
queue, attributed workflow and activity types, and worker credential role
before normal polling begins. Check that every type the application needs is
listed.

The worker writes lifecycle, retry, handler-failure and shutdown diagnostics
through Laravel's PSR logger and dispatches
`DurableWorkflow\Bridge\Event\WorkerDiagnosticEvent` through Laravel events.

Keep the old Laravel queue workers running beside it: they still own every
run that started on the old runtime.

## 5. Drain, cut over, and roll back {#drain-cut-over-roll-back}

Changing a Composer requirement does not move an in-flight workflow, its
history, a delayed timer, an activity retry, or a ready or reserved queue job.
Treat the old runtime and the Server as separate durable systems throughout
the transition.

### 1. Establish the recovery cut

Before changing traffic:

- Inventory the v1 or embedded database connection, every configured workflow and
  activity queue, queue backend account/region/prefix, cache locks, and the
  secret-manager reference for the original `APP_KEY`.
- Block new starts and message ingress long enough to quiesce the source. Stop
  every worker after its current job boundary; `queue:restart` alone is not a
  quiesce when a supervisor immediately replaces the process.
- Either drain all source runs, or capture an application-consistent recovery
  cut containing SQL plus every ready, delayed, and reserved queue job. A
  database-only backup does not recreate queue-backed timers, retries, or
  activities.
- Record which runtime owns each nonterminal workflow ID. Signals, queries,
  updates, cancellation, termination, repair, and result reads must continue to
  follow that ownership record.

### 2. Apply the rule for your starting point

#### From Workflow v1 {#from-v1}

- **Runs in progress** finish on v1. Keep the v1 package, its tables, the
  Laravel queue consumers and queue state, and the original `APP_KEY`, until
  every v1 run is terminal. The Server cannot import v1 history, and non-PHP
  workers cannot replay it.
- **New runs** start through the PHP SDK client once a canary passes.
- **Roll back** by pointing new starts back at the v1 starter: the v1 runtime is
  still intact. Runs that already started on the Server stay there; let their
  workers finish them or cancel them. Do not restore SQL over newer queue state.

#### From embedded 2.0 {#from-embedded-v2}

- **Runs in progress** finish in place on the embedded runtime, or move to the
  Server through the supported export, dry-run and atomic import of an eligible,
  quiesced run. Follow
  [importing eligible embedded runs](/docs/polyglot/embedded-to-server/#phase-e-import-eligible-embedded-v2-runs).
  The import rejects redacted history, leased tasks, running activity attempts
  and other unsafe snapshots. History export on its own is audit data; only the
  validated import creates Server-owned state.
- **New runs** start through the PHP SDK client after Server discovery, the
  namespace, worker registration and the task queue checks pass.
- **Roll back** by pointing new starts back at the embedded starter. A failed
  import writes no partial run. After a committed import, the Server owns that
  run; do not resume the embedded copy.

### 3. Prove service mode before switching traffic

1. Configure one namespace, task queue, and stable workflow/activity type set.
2. Start the Server and its SDK workers beside the old runtime.
3. Verify Server discovery, role credentials, worker
   registration, advertised type keys, task-queue visibility, and Laravel
   diagnostics.
4. Send a uniquely identified shadow/canary order and wait for a terminal
   result in the destination's operator surface.
5. Switch new starts one workflow family at a time. Prevent the same business
   key from starting in both runtimes.
6. Keep source workers, queue state, credentials, logs/events, and the old
   operator surface until every source-owned run is terminal or has completed a
   supported self-hosted import.

### 4. Retire the old runtime

When every run owned by the old runtime is terminal or has been imported,
stop its queue workers, then remove `durable-workflow/workflow`, the old
workflow and activity classes, and the Waterline Composer package. Keep a
backup of the old workflow tables for as long as your audit policy requires
before dropping them. Retiring a package, queue, table, secret or Waterline
deployment is the last step, never the cut-over mechanism.

## Workers in other languages {#other-languages}

Once a workflow family runs on the Server, workers in Go, Python, Rust or TypeScript can
serve the same namespace, task queue and type keys as your Laravel workers.
Keep activity inputs and outputs language-neutral: arrays, objects, strings,
numbers, booleans and nulls. Laravel for Go and Laravel for Rust applications
have their own integrations: see the [Laravel Go integration](/docs/polyglot/go/#laravel-go)
and [Coming from Laravel workflows (Rust)](/docs/polyglot/rust-coming-from-laravel-workflows/).

## Related guides {#related-guides}

- [PHP SDK](/docs/polyglot/php/) and its [Laravel bridge handlers](/docs/polyglot/php/#laravel-bridge-handlers)
- [Self-hosted Server](/docs/polyglot/server/)
- [SDK environment variables](/docs/polyglot/sdk-environment/)
- [Embedded to Server migration](/docs/polyglot/embedded-to-server/): the
  Server-side runbook, including importing eligible embedded runs
- [Moving between service-mode runtimes](/docs/polyglot/runtime-migration/)
- [Workflow v1 documentation](https://github.com/durable-workflow/workflow/tree/1.x), for the code you are
  moving from
