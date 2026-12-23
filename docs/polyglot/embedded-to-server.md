---
sidebar_position: 1
title: Embedded to Server Migration
description: Move a Laravel embedded v2 deployment to the standalone Durable Workflow server.
---

# Embedded to Server Migration

This is the Server-side runbook for moving an embedded Laravel deployment
(`durable-workflow/workflow`) to the Server. The embedded library is frozen:
it gets security fixes but no new features.

Start with [Move from the Laravel package](/docs/laravel-adoption/). It
covers both starting points, Workflow v1 and embedded 2.0, and the
application changes: installing the PHP SDK and its Laravel bridge, porting
workflow and activity code, and the drain, cut-over and rollback plan. Use
this page for the Server-side detail: deploying the Server beside the
application, checking worker registration, routing new starts, and importing
eligible embedded 2.0 runs. A v1 application moves the same way, but its
existing v1 runs finish on v1: they cannot be imported.

The migration is an adoption path, not an in-place database move. The
standalone server owns new control-plane starts, durable history, schedules,
worker registrations, and task delivery over HTTP. Your application workers
continue to own workflow and activity code.

<div
  data-public-payload-codec-contract="avro-only"
  data-payload-codec="avro"
  data-authority-manifest="https://durable-workflow.github.io/sdk-neutrality-contract.json"
  data-legacy-v1-import-drain="internal">
  Durable Workflow has one public payload codec: <code data-payload-codec-field="codec">avro</code>.
  JSON is the HTTP document transport, not a durable payload codec. PHP-only v1
  readers remain internal to the import/drain path and cannot be selected for
  new v2 runs. See the <a href="/docs/polyglot/avro-value-protocol/">Avro Value protocol</a>.
</div>

This is a self-hosted migration guide.

## Current Boundary

Supported today:

- Start new workflows through the server control-plane API or CLI.
- Register Go, PHP, Python, Rust, TypeScript, or custom HTTP workers against the server.
- Poll and complete workflow and activity tasks through the worker protocol.
- Import embedded v2 runs into the Server, also runs that are still open. The
  Server refuses the ones it can't continue and names the reason.
- Export closed-run history bundles from embedded v2 or server v2 for audit,
  debugging, and archival handoff.
- Observe server-managed workflows through the server API, CLI, and SDK
  surfaces that read server state, or turn on the
  [Waterline UI built into the Server](/docs/monitoring#built-in-waterline)
  (3.52.1 and later). The Waterline package in the original Laravel app
  continues to read only that embedded runtime's state.

Not supported as an automatic operation today:

- Moving v1 runs into the server.
- Replaying v1 history with non-PHP workers.

Plan the cutover so v1 runs drain where they started. Embedded v2 runs may
either drain in place or move through the import workflow below.

## Deployment Mode Contract

For the frozen embedded-vs-service comparison, see
[Deployment Modes](/docs/polyglot/deployment-modes). This migration guide
adds four cutover-specific rules on top of that shared contract:

- Existing embedded runs keep executing where they started.
- New server-managed runs use stable type keys, namespace names, task queues,
  and the Avro payload contract from the first cutover.
- Signals, queries, updates, repair, cancel, terminate, and archive must keep routing
  to the runtime that owns the target run.
- Each Waterline deployment must keep targeting the runtime and namespace it
  is intended to observe; it does not merge embedded and server-managed runs.

## Cutover Invariants

Keep these rules true throughout the migration:

- Configure the server as an explicit remote dependency: set the base URL,
  namespace, task queue, and auth material directly instead of inferring them
  from Laravel app-local settings.
- Keep workflow ids, run-targeting rules, workflow/activity type keys, payload
  codec tag (`avro`), and compatibility markers stable across both runtimes.
- Route signals, queries, updates, repair, cancel, terminate, and archive to the same
  runtime that owns the target run.
- Stop the embedded queue workers before you export a run, and close every
  imported open run in the Laravel application before you start them again.
- Treat language neutrality as part of the migration contract: server-managed
  workflows use stable aliases and the fixed Avro Value schema, not PHP-only
  class names or payload formats.

## Phase A: Prepare Embedded v2

Before deploying the server, make the embedded app use language-neutral
contracts. This reduces the amount of code that changes during cutover.

1. Define stable workflow and activity type keys.

   ```php
   // config/workflows.php
   'v2' => [
       'types' => [
           'workflows' => [
               'orders.process' => App\Workflows\ProcessOrderWorkflow::class,
           ],
           'activities' => [
               'orders.reserve-inventory' => App\Activities\ReserveInventory::class,
               'orders.capture-payment' => App\Activities\CapturePayment::class,
           ],
       ],
   ],
   ```

2. Use those keys at every external boundary.

   Server clients send `workflow_type: "orders.process"`, and workers register
   `supported_workflow_types` / `supported_activity_types` with those same
   strings. Do not expose PHP FQCNs as the durable public contract.

3. Use the v2 Avro payload contract.

   ```php
   // config/workflows.php
   'serializer' => 'avro',
   ```

   Avro is mandatory for new embedded and server-managed v2 workflows. A
   legacy PHP reader may be retained only inside the v1 import/drain path while
   old v1 runs finish.

4. Pick namespace and task queue names.

   Choose names you can keep stable throughout the embedded-to-Server cutover:

   ```bash
   export DURABLE_WORKFLOW_NAMESPACE=production
   export DURABLE_WORKFLOW_TASK_QUEUE=orders
   ```

5. Decide whether compatibility markers are needed.

   A single-fleet deployment can leave compatibility unset. The standard
   v2 rollout mechanics (canary, drain, rollback, replay-debug) all
   operate inside one stable v2 contract — there is no "mixed-fleet v2"
   adoption lane. If a build-skew window does open during the embedded
   to server cutover, set `DW_V2_CURRENT_COMPATIBILITY` and
   `DW_V2_SUPPORTED_COMPATIBILITIES` before the cutover so a new build
   does not claim runs from an incompatible build during that window.

## Phase B: Deploy the Server Beside Embedded

Run the standalone Server beside the Laravel app while the app continues
handling existing embedded runs. Deploy it from the published image, as
described in the [self-hosted Server guide](/docs/polyglot/server/#published-image--compose).
For local development a single `DW_AUTH_TOKEN` is enough. For shared
environments, use role-scoped credentials:

```bash
DW_AUTH_DRIVER=token
DW_AUTH_TOKEN=shared-secret
DW_WORKER_TOKEN=worker-secret
DW_OPERATOR_TOKEN=operator-secret
DW_ADMIN_TOKEN=admin-secret
```

The Server requires `DW_AUTH_TOKEN`. Treat it like the admin token.

Verify discovery and create the namespace:

```bash
export SERVER=http://localhost:8080
export ADMIN_TOKEN=admin-secret
export OPERATOR_TOKEN=operator-secret

curl "$SERVER/api/health"

curl "$SERVER/api/cluster/info" \
  -H "Authorization: Bearer $OPERATOR_TOKEN"

curl -X POST "$SERVER/api/namespaces" \
  -H "Authorization: Bearer $ADMIN_TOKEN" \
  -H "X-Durable-Workflow-Control-Plane-Version: 2" \
  -H "Content-Type: application/json" \
  -d '{"name":"production","description":"Production workflows","retention_days":30}'
```

The server rejects control-plane requests without
`X-Durable-Workflow-Control-Plane-Version: 2`; workers use the separate
`X-Durable-Workflow-Protocol-Version: 1.0` header.

## Phase C: Connect Workers

Workers must register before polling. The registration advertises runtime,
task queue, and the type keys the worker can execute. In a Laravel application,
`php artisan durable-workflow:work` from the PHP SDK's Laravel bridge
registers and polls for you; see
[run workers](/docs/laravel-adoption/#run-workers). The request
below shows the same registration at the protocol level.

```bash
export WORKER_TOKEN=worker-secret

curl -X POST "$SERVER/api/worker/register" \
  -H "Authorization: Bearer $WORKER_TOKEN" \
  -H "X-Namespace: production" \
  -H "X-Durable-Workflow-Protocol-Version: 1.0" \
  -H "Content-Type: application/json" \
  -d '{
    "worker_id": "orders-php-1",
    "task_queue": "orders",
    "runtime": "php",
    "sdk_version": "<installed-sdk-version>",
    "supported_workflow_types": ["orders.process"],
    "supported_activity_types": [
      "orders.reserve-inventory",
      "orders.capture-payment"
    ],
    "max_concurrent_workflow_tasks": 10,
    "max_concurrent_activity_tasks": 50
  }'
```

Then run workers for the same namespace and task queue. Go, Python, Rust and
TypeScript workers register and poll in the same way through their SDKs. Custom workers can use the
[Worker Protocol](/docs/polyglot/worker-protocol) directly.

Check visibility before cutover:

```bash
curl "$SERVER/api/workers" \
  -H "Authorization: Bearer $OPERATOR_TOKEN" \
  -H "X-Namespace: production" \
  -H "X-Durable-Workflow-Control-Plane-Version: 2"

curl "$SERVER/api/task-queues/orders" \
  -H "Authorization: Bearer $OPERATOR_TOKEN" \
  -H "X-Namespace: production" \
  -H "X-Durable-Workflow-Control-Plane-Version: 2"
```

## Phase D: Route New Starts to the Server

Cut over one workflow family at a time. Keep the embedded app and queue workers
running for old runs until they drain.

Start a shadow workflow first:

```bash
curl -X POST "$SERVER/api/workflows" \
  -H "Authorization: Bearer $OPERATOR_TOKEN" \
  -H "X-Namespace: production" \
  -H "X-Durable-Workflow-Control-Plane-Version: 2" \
  -H "Content-Type: application/json" \
  -d '{
    "workflow_id": "orders-shadow-1001",
    "workflow_type": "orders.process",
    "task_queue": "orders",
    "input": [{"order_id":"1001","mode":"shadow"}]
  }'
```

Watch the run:

```bash
curl "$SERVER/api/workflows/orders-shadow-1001" \
  -H "Authorization: Bearer $OPERATOR_TOKEN" \
  -H "X-Namespace: production" \
  -H "X-Durable-Workflow-Control-Plane-Version: 2"
```

After the shadow path works, move the production caller from
`WorkflowStub::start()` to the PHP SDK client
(`LaravelWorkflowClientInterface` in Laravel), the CLI, or the HTTP API. Leave
signals, queries, updates, cancel, and terminate routed to the same runtime that
started the workflow. A workflow started embedded should receive embedded
commands; a workflow started on the server should receive server control-plane
commands.

## Phase E: Import Eligible Embedded v2 Runs

Runs that finish soon are easiest to leave where they are. For the others, the
Server can take over a run in the middle: a run that waits for a signal, a timer
or an activity goes on there, with the same workflow id and the same history.
This needs Server 3.75.0 or later.

An import is all or nothing. The Server first checks whether it can continue the
run. If it can't, it refuses the import, names the reason and stores nothing.

### 1. Have a worker ready on the Server

The workflow and its activities must already be ported and registered under the
same type keys as in the embedded app (Phases A and C). The new code must take
the same steps in the same order as the old code did.

A run that started before its workflow had a type key carries the class name
instead. Register the ported workflow under that name:

```php
#[Workflow('App\\Workflows\\ProcessOrderWorkflow')]
```

### 2. Stop the embedded queue workers and export the run

Stop the queue workers that run workflows and activities, and let them finish
what they are doing. Then export each run in the Laravel application:

```bash
php artisan workflow:v2:history-export order-201 \
  --output=storage/workflow-history/order-201.json
```

```text
Exported workflow history for run [01mafzetvgjrkzhp9teac9mgnq] to [storage/workflow-history/order-201.json].
```

Export without redaction. The Server refuses redacted bundles, because it needs
the real inputs and results.

Until step 5 is done, don't send the run any signals, updates or cancellations. The
exported file wouldn't contain them, so they would be lost.

### 3. Try the import

With `dry_run=true`, the Server checks everything and stores nothing. The
`import_id` is a name of your choice for this migration. An imported run keeps it.

```bash
curl -X POST "$SERVER/api/workflows/import/embedded-v2?dry_run=true&import_id=orders-cutover" \
  -H "Authorization: Bearer $ADMIN_TOKEN" \
  -H "X-Namespace: production" \
  -H "X-Durable-Workflow-Control-Plane-Version: 2" \
  -H "Content-Type: application/json" \
  --data-binary @storage/workflow-history/order-201.json
```

The answer is `200` with `"eligible": true`, or `422` with the reasons:

```json
"eligibility": {
  "eligible": false,
  "errors": [
    {
      "rule": "open_run.condition_wait",
      "message": "The open run waits, or has waited, on a condition, and this Server can't continue such a run. Let the run finish in the source application, then import it."
    }
  ],
  "warnings": []
}
```

### 4. Import the run

Send the same request without `dry_run=true`:

```bash
curl -X POST "$SERVER/api/workflows/import/embedded-v2?import_id=orders-cutover" \
  -H "Authorization: Bearer $ADMIN_TOKEN" \
  -H "X-Namespace: production" \
  -H "X-Durable-Workflow-Control-Plane-Version: 2" \
  -H "Content-Type: application/json" \
  --data-binary @storage/workflow-history/order-201.json
```

The answer is `201`. If you send the same file again, the answer is `200` with
`already_imported`, and nothing changes.

### 5. Close the run in the Laravel application

The import doesn't change the embedded copy. Without this step, both sides
would continue the run and call its activities twice. Before you start the queue
workers again, terminate every imported run that was still open:

```php
use Workflow\V2\WorkflowStub;

WorkflowStub::load('order-201')->terminate('Imported into the Server');
```

From now on, send the run's signals, queries, updates and cancellations to the
Server.

### 6. Check that the run goes on

```bash
curl "$SERVER/api/workflows/order-201" \
  -H "Authorization: Bearer $OPERATOR_TOKEN" \
  -H "X-Namespace: production" \
  -H "X-Durable-Workflow-Control-Plane-Version: 2"
```

`status` shows where the run stands. For an imported run,
`engine_source` is `embedded_v2_import`, and `import_id` is the name you chose.
A timer keeps its original time. If it passed during the move, the workflow goes
on at once.

### Runs that the Server doesn't take over

Let these runs finish in the Laravel application. Once a run has ended, these
limits no longer apply, and you can import it to keep its history.

| The open run | `rule` in the answer |
| --- | --- |
| waits, or has waited, for a condition (`await` with a closure) | `open_run.condition_wait` |
| has started a child workflow, or is one | `open_run.child_workflow`, `open_run.child_of_parent` |
| waits for a signal with a timeout, or has waited for one in vain | `open_run.signal_timeout` |
| uses `select()` to wait for the first of several results | `open_run.selection` |
| has a parallel group with members other than activities and timers, or a group inside a group | `open_run.group_member`, `open_run.nested_group` |
| has a timeout for the whole workflow | `open_run.workflow_timeout` |
| is already cleaning up after a cancellation | `open_run.cancellation_delivered` |
| has a cancelled timer | `open_run.timer_cancelled` |
| uses a message stream | `open_run.message_stream` |
| has accepted an update that the workflow hasn't applied yet | `open_run.update_not_applied` |
| has a failed workflow or activity task | `open_run.task_failed` |
| is pinned to a worker compatibility marker | `open_run.compatibility` |

These you can solve yourself:

| `rule` in the answer | What to do |
| --- | --- |
| `tasks.leased_task_present` | A queue worker still had a task when you exported. Stop the workers, wait until the task is finished, and export again. |
| `bundle.redacted_payloads` | Export again without redaction. |
| `bundle.integrity_failed` | The file was changed after the export. Export again. |
| `workflow.non_terminal_not_current` | The workflow has a newer run. Export that one. |
| `workflow.source_runtime_unsupported` | The file comes from a Server or from Workflow v1. Only runs of the embedded 2.0 package can be imported. |

## Phase F: Add Polyglot Workers

Once a workflow family runs through the server, add Go, Python, Rust, TypeScript, or custom workers by
registering the same namespace, task queue, and type keys. Every public v2
payload uses `avro`; keep activity inputs and outputs language-neutral: arrays,
objects, strings, numbers, booleans, and nulls.

Use the guide for [Go](/docs/polyglot/go), [Python](/docs/polyglot/python),
[Rust](/docs/polyglot/rust) or [TypeScript](/docs/polyglot/typescript). For direct
HTTP implementations, use [the worker protocol reference](/docs/polyglot/worker-protocol).

## Cutover Checklist

- [ ] v1 runs are drained or intentionally left on the v1 engine.
- [ ] Embedded v2 uses stable type keys, not PHP FQCNs, at external boundaries.
- [ ] Every new v2 workflow uses the sole public `avro` codec.
- [ ] Server `/api/health` and `/api/cluster/info` pass from the deployment
  network.
- [ ] Target namespace exists on the server.
- [ ] Workers register with the expected task queue and supported type keys.
- [ ] A shadow workflow starts, is claimed by a worker, and reaches the expected
  state.
- [ ] Operators can list workflows, inspect task queues, and view worker
  registrations.
- [ ] Old embedded starters are paused or moved so duplicate business keys do
  not start in both runtimes.
- [ ] Runs to import were exported while the embedded queue workers were stopped,
  and the Server accepts them with `dry_run=true`.
- [ ] Every imported open run is terminated in the Laravel application.
- [ ] Imported runs show `engine_source: embedded_v2_import` and your `import_id`.
- [ ] Closed old runs that only need retention are exported to durable storage.

## Troubleshooting

| Symptom | Likely cause | Fix |
| --- | --- | --- |
| `missing_control_plane_version` | Client called a control-plane route without the v2 header | Send `X-Durable-Workflow-Control-Plane-Version: 2` |
| `missing_protocol_version` | Worker called a worker route without the worker protocol header | Send `X-Durable-Workflow-Protocol-Version: 1.0` |
| `namespace_not_found` | The namespace has not been created on the server | Create it with `POST /api/namespaces` |
| Worker polls return no task | Task queue, type key, namespace, or compatibility marker does not match | Compare workflow start payload, worker registration, and task queue visibility |
| A v1 payload cannot be decoded by a non-PHP worker | The run contains PHP-native v1 history | Keep the run on the internal PHP v1 import/drain path; do not route it to a v2 worker |
| Old workflow does not respond to server signal/query/update | The run was started in embedded mode | Send commands through the embedded app until that run finishes |
| Import answers `422` | The Server can't continue this run, or the export isn't usable | Look up the `rule` in [Phase E](#phase-e-import-eligible-embedded-v2-runs) |
| An imported run is visible, but nothing happens | No worker has registered the run's type on its task queue | Compare `workflow_type` and `task_queue` of the run with `GET /api/workers` |
| An activity ran twice after an import | The embedded copy was still open when its queue workers started again | Terminate the imported run in the Laravel application, see [Phase E](#phase-e-import-eligible-embedded-v2-runs) |

## Related Guides

- [Move from the Laravel package](/docs/laravel-adoption/)
- [Server setup](/docs/polyglot/server)
- [PHP SDK](/docs/polyglot/php)
- [SDK environment variables](/docs/polyglot/sdk-environment)
- [Worker protocol](/docs/polyglot/worker-protocol)
