---
sidebar_position: 1
title: Embedded to Server Migration
description: Move a Laravel embedded v2 deployment to the standalone Durable Workflow server.
---

# Embedded to Server Migration

This is the Server-side runbook for moving an embedded Laravel deployment
(`durable-workflow/workflow`) to service mode. The embedded library is frozen:
it gets security fixes but no new features.

Start with [Move a Laravel app to service mode](/docs/laravel-adoption/). It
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
- Import eligible embedded v2 history-export bundles into the server as
  server-managed workflow state.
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
- Before importing an embedded run, pause embedded workers long enough to export
  a quiesced bundle with no leased workflow/activity task and no running
  activity attempt.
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
DW_WORKER_TOKEN=worker-secret
DW_OPERATOR_TOKEN=operator-secret
DW_ADMIN_TOKEN=admin-secret
```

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
`php artisan durable-workflow:worker` from the PHP SDK's Laravel bridge
registers and polls for you; see
[run service-mode workers](/docs/laravel-adoption/#run-workers). The request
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

Then run workers in server mode for the same namespace and task queue. Go,
Python and Rust workers follow the same registration and poll contract through
their SDKs. Custom workers can use the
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

:::warning Check what a run is waiting for before you import it

On Server 3.73.0 and earlier, the import accepts some open runs that the Server then can't continue.

- You can import completed runs, and open runs that are waiting only for a signal or a timer.
- If a run has a scheduled activity or needs updates, let it finish on the source application. After the import, the activity never runs, and the PHP worker that receives it exits, again after every restart. The Server refuses every update to an imported run.
- The import is an HTTP request, `POST /api/workflows/import/embedded-v2`, not an Artisan command.

:::

Use history export as the import format. The embedded runtime remains the source
of truth for the bundle; the server verifies it, writes durable rows inside one
transaction, and rebuilds server projections from those rows.

Eligibility:

- The bundle schema must be `durable-workflow.v2.history-export` with
  `schema_version: 2`.
- The source run must be embedded v2 and the export must carry
  `workflow.source_runtime: "embedded"`. v1 history remains out of scope.
- A non-terminal run must be the current embedded run.
- A terminal run must have `history_complete: true`.
- Redacted bundles are rejected.
- Leased workflow tasks, leased activity tasks, and running activity attempts
  are rejected. Pause workers or let leases expire, then export again.

Import source-of-truth rules:

- `history_events` are copied as the authoritative replay and audit log.
- Workflow identity, payloads, commands, signals, updates, tasks, activity
  executions, timers, failures, and lineage links are reconstructed from the
  bundle.
- Server summary, wait, timer, timeline, and lineage projections are rebuilt
  after import. Projection rows are not the import authority.
- Pending workflow tasks remain claimable by compatible server workers.
- Pending activity executions and ready activity tasks remain claimable by
  compatible server activity workers.
- Pending timers keep their `fire_at` timestamp and are visible to server timer
  repair/recovery.

Failure and rollback:

- Import is all-or-nothing in one database transaction.
- If the process exits or validation fails before commit, no partial run state
  remains on the server.
- Retrying the same bundle is idempotent by `run_id` and `dedupe_key`.
- If a different server run already owns the same `run_id`, import is rejected.

Visibility and audit:

- Imported runs expose `engine_source: embedded_v2_import` in server list/detail
  views.
- The durable run row records `import_source=embedded_v2`, `import_id`,
  `import_dedupe_key`, `import_contract_version`, and `imported_at`.

Operator workflow:

For embedded v2 runs:

```bash
php artisan workflow:v2:history-export order-123 \
  --output=storage/workflow-history/order-123.json \
  --pretty
```

Dry-run the import on the server:

```bash
curl -X POST "$SERVER/api/workflows/import/embedded-v2?dry_run=true&import_id=orders-cutover-2026-05-05" \
  -H "Authorization: Bearer $ADMIN_TOKEN" \
  -H "X-Namespace: production" \
  -H "X-Durable-Workflow-Control-Plane-Version: 2" \
  -H "Content-Type: application/json" \
  --data-binary @storage/workflow-history/order-123.json
```

Import the bundle:

```bash
curl -X POST "$SERVER/api/workflows/import/embedded-v2?import_id=orders-cutover-2026-05-05" \
  -H "Authorization: Bearer $ADMIN_TOKEN" \
  -H "X-Namespace: production" \
  -H "X-Durable-Workflow-Control-Plane-Version: 2" \
  -H "Content-Type: application/json" \
  --data-binary @storage/workflow-history/order-123.json
```

For server-managed runs that you only need to preserve or audit:

```bash
curl "$SERVER/api/workflows/order-123/runs/$RUN_ID/history/export" \
  -H "Authorization: Bearer $OPERATOR_TOKEN" \
  -H "X-Namespace: production" \
  -H "X-Durable-Workflow-Control-Plane-Version: 2" \
  > order-123-history.json
```

Archive terminal server runs after export when you want to keep them out of
retention pruning:

```bash
curl -X POST "$SERVER/api/workflows/order-123/archive" \
  -H "Authorization: Bearer $OPERATOR_TOKEN" \
  -H "X-Namespace: production" \
  -H "X-Durable-Workflow-Control-Plane-Version: 2" \
  -H "Content-Type: application/json" \
  -d '{"reason":"history exported to archive storage"}'
```

## Phase F: Add Polyglot Workers

Once a workflow family runs through the server, add Go, Python, Rust, or custom workers by
registering the same namespace, task queue, and type keys. Every public v2
payload uses `avro`; keep activity inputs and outputs language-neutral: arrays,
objects, strings, numbers, booleans, and nulls.

Use [the Go SDK guide](/docs/polyglot/go), [the Python SDK guide](/docs/polyglot/python) or
[the Rust SDK guide](/docs/polyglot/rust). For direct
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
- [ ] Embedded v2 runs selected for import are exported from a quiesced embedded
  runtime and pass `POST /api/workflows/import/embedded-v2?dry_run=true`.
- [ ] Imported runs show `engine_source: embedded_v2_import` and the expected
  `import_id` in server detail/list surfaces.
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
| Import rejects `tasks.leased_task_present` | The embedded export captured a leased task | Pause embedded workers, wait for leases to release or complete, then export again |
| Import returns `already_imported` | The same `run_id` and `dedupe_key` are already present on the server | Treat the retry as successful and inspect the server run |
| Imported run is visible but not claimed | Worker type key, task queue, namespace, or compatibility marker does not match the imported row | Compare the import report, run detail, and worker registration |

## Related Guides

- [Move a Laravel app to service mode](/docs/laravel-adoption/)
- [Server setup](/docs/polyglot/server)
- [PHP SDK](/docs/polyglot/php)
- [SDK environment variables](/docs/polyglot/sdk-environment)
- [Worker protocol](/docs/polyglot/worker-protocol)
