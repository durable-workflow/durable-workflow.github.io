---
sidebar_position: 12
tags:
  - observability
  - operations
  - Waterline
keywords:
  - Waterline
  - workflow monitoring
  - durable history
  - runtime telemetry
  - waterline actionability
  - diagnostic only evidence
  - repair state
---

# Monitoring

[Waterline](https://github.com/durable-workflow/waterline) is the operator UI
and API for workflow state.

Waterline comes in three forms:

- **Built into the Server.** Server 3.52.1 and later serve Waterline from
  their own port when you set `DW_WATERLINE_ENABLED=true`. This is how to run
  Waterline with a [self-hosted Server](./polyglot/server.md). See
  [Built into the Server](#built-in-waterline).
- **The service image** `durableworkflow/waterline` reads state owned by a
  standalone Server through the PHP SDK. It is **deprecated** as of Server
  3.52.1 and gets security fixes until 2027-06-30. Move to the built-in UI
  with the [migration guide](./waterline-migration.md).
- **The Composer package** runs inside an existing embedded Laravel
  application and reads that application's durable state in process. The 2.x
  package is frozen: it stays supported and gets security fixes, but no new
  features, and nothing is removed for existing users. To move the application
  and its runs to the Server, follow
  [Move a Laravel app to service mode](./laravel-adoption.md).

The embedded package and the service image expose the same Waterline UI and
`/waterline/api/...` operator route families. The UI built into the Server
reads the Server's own API instead. None of the forms merge runtime state:
each view is limited to runs owned by its runtime and namespace. For
self-hosted Server operations, the native API, CLI, and SDK operator surfaces
remain available whether or not you turn Waterline on. Use the
[Server API Reference](./polyglot/server-api-reference.md) for those native
routes and the
[Waterline Operator API Reference](./waterline-operator-api.md) for the
package's routes and response contracts.

Durable Workflow has two observability planes:

| Plane | Source of truth | Typical questions |
| --- | --- | --- |
| Durable state | The owning runtime's workflow database and API, Waterline projections, and history export | Did the workflow start? Which run is current? Which signal, update, timer, activity, retry, or failure was committed? Which operator action is safe now? |
| Worker/runtime telemetry | Queue worker logs, SDK metrics recorders, Prometheus/OpenMetrics endpoints, and application traces | Are workers polling? How long do tasks take? Is an exporter configured? Did custom application metrics leave the worker process? |

Waterline intentionally does not replace worker metrics. If a custom metric
was recorded in activity or worker code, scrape the worker's telemetry
endpoint. Use Waterline to correlate that runtime signal with the durable
workflow history and current run state.

Worker and client setup also remains separate from the operator surface. Use
the [Go SDK API reference](https://pkg.go.dev/go.durable-workflow.com/sdk),
the generated [PHP SDK API reference](https://php.durable-workflow.com/api/),
[Python SDK API reference](https://python.durable-workflow.com/), or
[Rust SDK API reference](https://rust.durable-workflow.com/) alongside the
language guides when connecting application clients and workers to the runtime
that owns the namespace.

When worker telemetry shows repeated claims, late completion races, or stuck
leases, read [Execution Guarantees and Idempotency](./constraints/execution-guarantees.md)
alongside this guide. That contract separates at-least-once transport
uncertainty from duplicate durable outcomes so duplicate-looking evidence does
not turn into the wrong operational conclusion.

The Go SDK reports the same shared client and worker instruments to a `metrics.Recorder`, and its separate `otel` module adapts them to an OpenTelemetry meter. See [Go metrics and logging](./polyglot/go.md#metrics).

Rust SDK **4.7.0 or later** provides pluggable metrics recorders and an optional `metrics-prometheus` adapter. The default is no-op; applications own the scrape endpoint and exporter lifecycle. See [Rust metrics setup and the released example](./polyglot/rust.md#rust-sdk-metrics) for exact names, bounded tags and process-observation limits.

## OpenTelemetry tracing {#opentelemetry-tracing}

Connect application requests, workflow tasks and activity attempts across processes with optional OpenTelemetry tracing. Choose the setup for the runtime that owns your runs.

### Existing embedded Laravel applications {#embedded-tracing}

To correlate application logs with a workflow run and activity attempt, configure
the optional [embedded tracing integration](https://github.com/durable-workflow/workflow/blob/main/docs/embedded-tracing.md).
It persists W3C context across queue workers, retries and recovery and uses your
application's OpenTelemetry provider and Laravel log channels. Follow the guide
to enable tracing, add the log tap, run the schema migrations and configure
bounded exports. Review its span diagram and runtime/SDK capability matrix
before rollout.

To trace the same runs on the Server instead, move the application to service mode with [Move a Laravel app to service mode](./laravel-adoption.md), then follow [Service-mode tracing](#service-mode-tracing).

### Service-mode tracing

Configure the application's provider, sampling, propagators and bounded exporter before enabling SDK telemetry. Use the [Go tracing guide](./polyglot/go.md#tracing), [PHP tracing guide](https://php.durable-workflow.com/operate/tracing/), [Python telemetry guide](https://python.durable-workflow.com/telemetry/) or [Rust telemetry API](https://rust.durable-workflow.com/durable_workflow/telemetry/).

| Runtime | Propagation boundary |
| --- | --- |
| Server | With [`DW_OBSERVABILITY_CONTEXT_ENABLED=true`](./polyglot/server-config-reference.md#native-server-3x), the Server accepts a caller's W3C `traceparent` on workflow start, signal, update and cancellation, and delivers it on workflow and activity polls that opt in. It advertises `observability_context` in the worker capabilities of `GET /api/cluster/info`. It keeps no `tracestate` or baggage, and it doesn't advertise the capability when authentication is off. |
| Go SDK | Opt-in task/attempt spans through the `otel` module's tracing interceptor (`v0.4.0`). The client forwards an explicitly supplied W3C trace parent (`tracecontext.WithTraceParent`), activity and workflow logs carry the run's trace IDs, and the experimental `worker.Config.StartWorkflowTrace` hook passes each workflow claim's trace context to the application's tracer. |
| PHP, Python and Rust SDKs | Opt-in task/attempt spans and scoped log correlation. Durable caller propagation requires the exact advertised Server capability. Missing or malformed capability uses independent task traces. |

Trace IDs, durable run/activity/attempt IDs and application request IDs remain distinct. Baggage is allowlisted and empty by default; links carry no baggage. Providers and exporters remain application-owned. Abrupt termination can lose telemetry, and replay does not promise exactly-once export. Use durable history for business outcomes.

## Waterline views {#waterline-views}

### Dashboard View

![Waterline dashboard](https://raw.githubusercontent.com/durable-workflow/waterline/refs/heads/main/docs/screenshots/dashboard.png)

The dashboard shows running totals, recent-run counters, and fleet-wide
metrics so you can tell at a glance whether work is flowing, stalling, or
failing.

Use the [Operator Operating Envelope](./operator-operating-envelope.md) when
you need the rollout and runbook contract for those facts: which diagnostics
block traffic, which are advisory, how queue-health facts split between
Waterline and worker telemetry, and how to verify rebuild, export, and archive
paths.

### Workflow View

![Waterline workflow detail](https://raw.githubusercontent.com/durable-workflow/waterline/refs/heads/main/docs/screenshots/workflow-detail.png)

The workflow detail view shows the durable timeline for a single run: the
activities, signals, timers, and child workflows that happened in order,
each with its inputs, outputs, and timing.

## Stuck runs

Every open run has a `liveness_state` that says what it is waiting for, and a `liveness_reason` sentence. Both appear on run detail, list rows and history exports.

| State | Meaning |
| --- | --- |
| `workflow_task_ready`, `activity_task_ready`, `timer_task_ready` | A task is ready for a worker. |
| `workflow_task_leased`, `activity_task_leased`, `timer_task_leased` | A worker holds the task. |
| `workflow_task_claim_failed`, `activity_task_claim_failed`, `timer_task_claim_failed` | A worker tried to claim the task and was refused, for example by a backend capability check. |
| `workflow_task_waiting_for_compatible_worker`, `activity_task_waiting_for_compatible_worker`, `timer_task_waiting_for_compatible_worker` | No registered worker is compatible with the run. |
| `timer_scheduled` | Waiting for a timer. |
| `waiting_for_signal`, `waiting_for_condition`, `waiting_for_child` | Waiting for a signal, a condition change or a child workflow. |
| `activity_running_without_task` | An activity is running without an open task. Repair waits so the work is not run twice. |
| `workflow_replay_blocked` | The workflow task cannot replay the recorded history, for example after an incompatible code change. The run stays open until the code is fixed. |
| `repair_needed` | The run has no trusted way to continue, for example after an expired lease, a failed dispatch or a missing task. This includes service-mode workflow tasks that workers keep failing. |
| `closed` | The run is closed. |

### Task problem filter

Runs with workflow-task trouble have `task_problem = true`. Filter run lists on `task_problem` (Task Problem in Waterline). `task_problem_badge.code` says which kind:

- `replay_blocked` (Task Failure): the workflow task cannot replay.
- `active` (Task Problem): workflow-task work is missing, retrying or cannot be delivered right now.
- `history` (Task History): the run needed workflow-task repair or replay recovery earlier.

### Metrics and health {#stuck-run-metrics}

Embedded operator metrics (`operator_metrics` in Waterline stats) count open runs in each problem state. Closed runs are not counted.

| Field | Meaning |
| --- | --- |
| `operator_metrics.runs.replay_blocked` | Open runs in `workflow_replay_blocked`. |
| `operator_metrics.runs.oldest_replay_blocked_at`, `operator_metrics.runs.max_replay_blocked_age_ms` | The last update of the stalest replay-blocked run, and its age. |
| `operator_metrics.runs.repair_needed`, `operator_metrics.runs.oldest_repair_needed_at`, `operator_metrics.runs.max_repair_needed_age_ms` | The same for `repair_needed`. |

The advisory `replay_blocked_runs` health check (category `correctness`) reports `warning` while any open run is replay-blocked.

Native Server reports `replay_blocked` and the `replay_blocked_runs` check from 3.6.0.

From Workflow 2.27, `operator_metrics.namespace_scope_refusals` counts work the app's namespace allowlist refused in the last 15 minutes, by namespace and path. `job` counts skipped queued jobs. `repair`, `timeout` and `schedule_tick` count repair candidates, expired deadlines and due schedules left in a namespace outside the allowlist for more than two minutes. The advisory `namespace_scope_refusals` health check warns while refusals keep arriving and clears 15 minutes after the last one. The counts live in the default cache store, so use a shared store (Redis, database or Memcached) so that the web process serving health sees the workers' counts.

### Server workflow-task failures

Server reports failed workflow tasks in `GET /api/system/metrics` under `metrics.dw_workflow_task_consecutive_failures`:

- `max_consecutive_failures`: the highest attempt count among failed workflow tasks in the namespace. The first failure counts as one.
- `failed_task_count`: how many workflow tasks are failed.
- `by_workflow_type`: up to 20 workflow types, highest `max_consecutive_failures` first, each with its own `max_consecutive_failures` and `failed_task_count`. `suppressed_workflow_type_count` and `suppressed_failed_task_count` cover the rest.

Alert when `max_consecutive_failures` keeps rising: a workflow task keeps failing on workers instead of completing.

### Repair

- `workflow_replay_blocked`: deploy workflow code that can replay the recorded history (see [Versioning](./features/versioning.md)), then repair the run.
- `repair_needed`: repair the run, or let the repair pass do it (`workflow:v2:repair-pass` embedded, `dw system:repair-pass` on Server). Server also accepts `POST /api/workflows/{workflowId}/runs/{runId}/repair`.

See [Failures and Recovery](./failures-and-recovery.md) for what repair does.

### Native Server run debug findings {#native-run-debug-findings}

In Waterline, open the affected run and use its timeline to identify the last recorded event. Inspect that same run with `dw debug workflow <workflow-id> --run-id <run-id> --output=json`. Select its namespace in the CLI. Use `execution.liveness_state` to identify ordinary waits and `findings` to diagnose delivery or recovery problems. Debug output covers a bounded sample of pending work.

| `diagnostic_status` | What to inspect |
| --- | --- |
| `waiting` | Read the current wait and its next scheduled event. A signal or timer can leave a run idle until the expected trigger. |
| `pending_work` | Inspect ready or leased tasks and their queues. Use the findings to distinguish a worker, routing, or capacity problem. |
| `queue_backlog` | Check queue backlog age and worker health. Backlog by itself cannot identify why this run is idle. |
| `needs_attention` | Inspect the finding and recent failure before attempting a repair. |
| `running`, `terminal` | Check the timeline for recent progress or for the final outcome. |

| Finding | Meaning and next action |
| --- | --- |
| `no_active_pollers` | Work is pending and the run's queue has no active pollers. Check the namespace and queue, then start the worker that should poll it. |
| `pending_workflow_type_unsupported` | The pending workflow type is absent from active poller registrations. Check the exact case-sensitive type and register a worker for it on the reported queue. |
| `pending_activity_queue_without_active_pollers` | An activity's own queue has no active pollers. Start an activity worker on that queue. |
| `pending_activity_type_unsupported` | Active pollers on the activity's queue advertise other types. Register the reported activity type on that queue. |
| `eligible_worker_slots_busy` | Every eligible worker for a ready task recently reported zero free slots for that task kind. Inspect **Run diagnostics** under **Inspect full details** in Waterline, or the finding's task queue, type, and worker count in the CLI. Check in-flight work and add a compatible worker if the backlog persists. |
| `expired_leases` | The queue has expired leases. Check worker health and the affected tasks' lease and failure details before repair. |
| `task_problem` | The run has an active workflow-task problem. Inspect the pending task and its recent failures to identify the cause. |
| `task_recovery_history` | An earlier workflow-task problem has a recorded recovery history. Use it to explain a past interruption and check the current liveness state. |
| `repair_attention` | The run needs repair attention. Inspect the missing or failed work and follow the repair procedure above. |
| `workflow_replay_blocked` | A workflow task cannot replay its history. Restore compatible workflow code, then repair the selected run. |
| `no_compatible_worker` | The task requires a compatibility marker absent from active workers on its queue. Restore a compatible worker for the reported marker. |
| `no_update_capable_worker` | A ready task carries an accepted update, but no live worker for the run's type on its queue can take it. `update_fleet_reason` says what they lack: `update_capability_missing` (none lists `workflow_updates`), `protected_update_capability_missing` (none accepts protected update arguments), or `update_not_declared` (none declares the update's name). Start a worker that registers the update handler. Server 3.71.0 and later report it. |
| `workflow_build_draining` | The workflow task requires a drained build. Resume the build if it should receive work and ensure a compatible worker is polling. |
| `no_eligible_workflow_worker` | The workflow task has no active worker for its build and type. Start a matching worker and confirm registration and polling. |
| `workflow_definition_routing_blocked` | The ready task has no eligible workflow definition route. Check the run's routing requirements and the definitions advertised by workers on its queue. |

The busy-slots finding requires a fresh slot report from every eligible worker. An old or missing report leaves capacity unknown. To check a server-side dispatch cap on PHP Server 2.x, run `dw task-queue:describe <queue> --json` and look for `throttled` admission and the exhausted lease or dispatch limit. Native Server 3.x uses worker concurrency for these task kinds. [Task queue admission](./polyglot/task-queue-admission.md)

## Waterline deployment and access

### Built into the Server {#built-in-waterline}

Server 3.52.1 and later include Waterline. It is off by default. Turn it on
with one setting on the Server:

```dotenv
DW_WATERLINE_ENABLED=true
```

Open `https://<server>/waterline/` and sign in with a Server token. Set
`DW_WATERLINE_PATH` to serve it under another absolute path, such as
`/ops/waterline`. Every published Server image includes the UI; it adds about
283 KiB to the binary.

- **Sign-in.** Each person pastes a `viewer`, `operator` or `admin` token, or
  a runtime credential with one of those roles. The Server exchanges it for an
  `HttpOnly` session cookie and never stores the token. A viewer
  (`DW_VIEWER_TOKEN`) reads every page and runs workflow queries; changes need
  an operator or admin role. Worker and metrics credentials cannot sign in.
- **Sessions** last up to `DW_WATERLINE_SESSION_TTL_SECONDS` (default 8 hours)
  and end after `DW_WATERLINE_SESSION_IDLE_SECONDS` without use (default 30
  minutes). They are stored in the Server's database, so every node accepts
  them.
- **Origin.** Serve Waterline on an origin of its own, behind a proxy that
  terminates TLS and forwards the path unchanged. Keep
  `DW_WATERLINE_COOKIE_SECURE=true` unless browsers reach it over plain HTTP
  on a development machine.
- **English only.** The built-in UI has no other interface languages.
- **No outside hosts.** It loads nothing from a CDN or any other host, so it
  works on an air-gapped network, and it sends no telemetry.

The [Server reference](https://github.com/durable-workflow/server/blob/main/docs/server-reference.md#operator-ui-waterline)
covers the full behavior, including reverse proxies and the session API. To
move from the service image, follow
[Moving to the Server's built-in Waterline](./waterline-migration.md).

### Existing embedded Laravel applications {#embedded-laravel}

An application that runs the embedded workflow library installs the frozen
Waterline Composer package beside it and runs its migrations. After the
application [moves to service mode](./laravel-adoption.md), use
[Waterline built into the Server](#built-in-waterline) instead. See
[durable-workflow/waterline](https://github.com/durable-workflow/waterline)
for the full installation and configuration guide.

Embedded mode uses the host application's database connection, route
middleware, authentication gate, and workflow package. Continue to operate the
Laravel application, its queue workers, scheduler, migrations, and Waterline
assets as one deployment boundary. The
[Waterline Operator API Reference](./waterline-operator-api.md#installation)
includes the current Composer command and asset-publishing step.

### Embedded operator permissions {#embedded-waterline-operator-permissions}

These optional controls require **Waterline 2.13.0**. Keep the host's `viewWaterline` viewing gate: action gates grant no viewing access. By default, users who can view embedded Waterline can use its operator actions; the new settings are opt-in and preserve that behavior when unset. Check `composer.lock`: this feature minimum does not update the separately selected installation tuple, whose commands may still pin an older package without these controls.

To block operator writes for every viewer, set `'read_only' => true` in `config/waterline.php`, or map `WATERLINE_READ_ONLY=true` through the host configuration before rebuilding its cache. Viewing, history exports, queries and personal saved views/preferences keep their existing authorization. This does not stop the host's workflow workers or change direct SDK/Server permissions.

For separate host-user permissions, define Laravel gates in a service provider and map every action group you want to restrict. The application ability names below belong to your host policy:

```php
use Illuminate\Support\Facades\Gate;

Gate::define('waterline-messages', fn ($user) => $user->can('support-workflows'));
Gate::define('waterline-operations', fn ($user) => $user->can('operate-workflows'));
```

Merge this configuration into `config/waterline.php`:

```php
'authorization' => [
    'gates' => [
        'messages' => 'waterline-messages',
        'repair' => 'waterline-operations',
        'cancel' => 'waterline-operations',
        'terminate' => 'waterline-operations',
        'archive' => 'waterline-operations',
        'schedules' => 'waterline-operations',
    ],
],
```

`messages` covers signals and updates; `schedules` covers pause, resume, trigger, backfill and delete. Each gate receives the current host user and optionally the HTTP request as its second argument. A null or omitted mapping preserves default action access. A configured gate must exist and authorize the user; invalid settings refuse the action. Normal Laravel guest and `Gate::before` rules apply, but global read-only takes precedence even over administrator overrides. No gate bypasses namespace or runtime action restrictions.

Deploy the host's resolved configuration and rebuild its configuration cache with `php artisan config:cache`; an environment change alone does not update cached or literal settings. Install the qualified package and publish its matching assets through the ordinary [installation steps](./waterline-operator-api.md#installation). Denied writes return HTTP 403 with `reason=waterline_action_forbidden` or `reason=waterline_read_only` and a `capability`. The UI hides unavailable run controls and explains disabled actions/schedule controls; backend enforcement also covers legacy and exact-run mutation URLs.

These are **embedded host-user controls**. Service mode keeps `WATERLINE_ACCESS_MODE=read_only` and its upstream token permissions rather than Laravel host gates.

### Waterline service

:::warning Deprecated

The `durableworkflow/waterline` service image is deprecated as of Server
3.52.1. It gets security fixes until 2027-06-30 and is unsupported after that.
Use [Waterline built into the Server](#built-in-waterline) instead, and follow
the [migration guide](./waterline-migration.md), which maps every
`WATERLINE_*` setting. The embedded Composer package is not deprecated.

:::

The published image contains its own PHP and Laravel runtime. It does not need
PHP, Composer, or the workflow package on the container host, and it never
connects to the standalone server's database.

This example binds Waterline to loopback on host port `8080`, persists its own
UI state in a named volume, and connects it to one server namespace:

```bash
export WATERLINE_SERVER_ENDPOINT=https://workflow.example.com
export WATERLINE_SERVER_TOKEN=replace-with-a-server-token

docker run --detach \
  --name waterline \
  --restart unless-stopped \
  --publish 127.0.0.1:8080:8080 \
  --volume waterline-data:/data \
  --env WATERLINE_SERVER_ENDPOINT \
  --env WATERLINE_SERVER_TOKEN \
  --env WATERLINE_NAMESPACE=orders \
  --env WATERLINE_ACCESS_MODE=read_only \
  --env WATERLINE_ALLOW_UNAUTHENTICATED=true \
  --env APP_URL=https://waterline.example.com \
  durableworkflow/waterline:%%artifact.waterlineVersion%%
```

Run image 2.16.0 or later. The 2.14.0 image, and the 2.15.0 image that was
published to Docker Hub but never announced, ship Symfony 7.4.21, which is
affected by CVE-2026-118514 and CVE-2026-118516. An embedded Waterline uses
your application's own Symfony packages, so update them there.

Open `/waterline` through the URL represented by `APP_URL`. The image listens
on container port `8080`; set `PORT` only when you intentionally change that
internal port. `WATERLINE_PATH` changes the default `waterline` URL prefix.
The repository also publishes a
[Docker Compose service definition](https://github.com/durable-workflow/waterline/blob/main/deploy/docker-compose.service.yml)
with the same connection boundary.

Service mode has two independent authentication layers:

1. `WATERLINE_SERVER_TOKEN` is the bearer credential Waterline uses when the
   PHP SDK calls `WATERLINE_SERVER_ENDPOINT`. Workflow, worker, queue, and
   schedule observation needs a server operator role; server health and
   operator metrics may need an admin role.
2. Browser and Waterline API access is the deployment's front-door boundary.
   The self-contained image has no host Laravel user directory.
   `WATERLINE_ALLOW_UNAUTHENTICATED=true` therefore belongs only behind an
   authenticating reverse proxy or on a private interface such as the loopback
   binding above. Keep it `false` unless that surrounding authentication
   boundary is in place.

Set `WATERLINE_NAMESPACE` to the same namespace operators intend to inspect.
Waterline sends it on every SDK request. `WATERLINE_ACCESS_MODE=read_only` is
the default and blocks mutating actions in Waterline; use `operator` only with
a server token authorized for the required commands.

The `/data` volume holds Waterline-owned saved views, display preferences, and
Laravel runtime state. With the default settings it contains a file-backed
SQLite database at `/data/waterline.sqlite`. It never contains the server's
workflow history. Use `DATABASE_URL` or the ordinary `DB_*` settings when
Waterline's own state must live in MySQL or PostgreSQL.

#### Health and metrics

Use these probes for different questions:

| Surface | What it proves |
| --- | --- |
| `GET /up` | The Waterline HTTP process started and can answer requests. The image's Docker health check uses this route. |
| `GET /waterline/api/v2/health` | Waterline can assemble namespace-scoped server health, worker registration, and task-queue evidence through the PHP SDK. |
| `GET /waterline/api/stats` | Dashboard totals and the server-backed operator summary used by Waterline. |
| `GET /api/system/health` and `GET /api/system/operator-metrics` on the server | The native server health and operator contracts, independent of Waterline. |

Treat `/waterline/api/stats` as operator JSON, not as a Prometheus scrape
endpoint. Worker SDK metrics, logs, traces, and custom application telemetry
still come from worker processes. A healthy `/up` with an unavailable
Waterline health or stats response points to the server connection,
authorization, namespace, or SDK capability boundary rather than a failed
Waterline process.

#### Workflow visibility and operator actions

In service mode, list views, selected-run detail, history export, schedules,
worker status, task-queue evidence, signals, updates, queries, repair, cancel,
terminate, and archive are projected from the configured standalone server
through the PHP SDK. The Waterline route shapes remain the ones documented in
the [Waterline Operator API Reference](./waterline-operator-api.md); the
underlying server contracts remain documented in the
[Server API Reference](./polyglot/server-api-reference.md).

Waterline only shows the configured namespace and the runs owned by the
connected server. Embedded runs remain visible through their embedded
Waterline deployment, while server-managed runs remain visible through the
service deployment or the server's native surfaces. Changing the Waterline
backend does not migrate or combine runs.

#### Troubleshooting boundaries

| Symptom | Boundary to check |
| --- | --- |
| Container exits before serving `/up` | Check the required `WATERLINE_SERVER_ENDPOINT`, writable `/data`, valid `PORT`, database settings, and bounded startup migration logs. |
| Waterline returns `401` or `403` from a server-backed view | Check `WATERLINE_SERVER_TOKEN` and its server role. A Waterline front-door denial is a separate proxy or `WATERLINE_ALLOW_UNAUTHENTICATED` issue. |
| A mutating route returns `waterline_read_only` | Keep the deployment read-only or explicitly set `WATERLINE_ACCESS_MODE=operator`; the server token must still authorize the command. |
| Expected workflows are absent | Confirm `WATERLINE_NAMESPACE`, the server endpoint, and which runtime accepted the workflow start. Waterline does not search other namespaces or embedded runtimes. |
| `/up` passes but health, stats, or a view reports an unavailable capability | Verify the server endpoint directly with its API or CLI, then check token roles and that the published Waterline/PHP SDK tuple exposes the required method. |
| A service-catalog route reports `backend_capability_unavailable` | Service mode does not mirror Waterline's embedded cross-namespace service catalog. Use the connected server's native service endpoints and API for that capability. |
| A custom metric is missing from Waterline | Inspect the worker's metrics exporter. Waterline reports durable operator facts, not arbitrary process metrics. |

### Environment banner {#waterline-environment-banner}

Label production and non-production Waterline tabs with the environment banner. Waterline built into the Server reads `DW_WATERLINE_ENV_NAME` and `DW_WATERLINE_ENV_COLOR`, and the color is a name: `blue`, `green`, `orange`, `purple`, `red`, `yellow` or `neutral`. The [migration guide](./waterline-migration.md#environment-badge-colors) converts the hex values below to those names.

These variables work in embedded Laravel and the standalone service image:

```dotenv
WATERLINE_ENV_NAME=production
WATERLINE_ENV_COLOR="#dc3545"
```

`WATERLINE_ENV_COLOR` selects a fixed CSP-compatible palette:

| Accepted value | Banner color |
| --- | --- |
| `#0d6efd` or `#2563eb` | Blue |
| `#198754` or `#28a745` | Green |
| `#6f42c1` or `#7746ec` | Purple |
| `#dc3545` | Red |
| `#fd7e14` | Orange |
| `#ffc107` | Yellow |

Other values render neutral gray, including valid hex colors such as `#ff0000`. Use a listed palette value for the intended color.

In embedded Laravel, the resolved `env_name` and `env_color` keys in `config/waterline.php` are authoritative. A published configuration can override the environment-based values. After changing environment-based configuration, rebuild the host application's configuration cache through its normal deployment:

```bash
php artisan config:cache
```

Inspect the resolved Waterline configuration when the banner differs from `.env`; cached configuration remains in effect until rebuilt. In standalone service mode, update the Waterline deployment environment and recreate or redeploy the Waterline container so it loads the new values. These are Waterline display settings; apply them to the Waterline service described above.

## List and detail API

Waterline's list views (`/waterline/api/flows/{bucket}`) and selected-run
detail endpoint (`/waterline/api/flows/{id}`) return typed JSON contracts
that you can consume directly from your own dashboards or scripts. The
[Waterline Operator API Reference](./waterline-operator-api.md) documents the
endpoint list, selected-run field families, history export, actionability,
schedules, saved views, preferences, and operator-action contract.

### Actionability Contract

Waterline annotates list rows, selected-run detail responses, and history
exports with a versioned actionability contract. Consumers should treat
`actionability_contract.schema = waterline.actionability` and
`actionability_contract.version = 1` as the contract identifier for the fields
below.

Run-level `actionability` answers whether the selected run can be repaired:

| Field | Meaning |
| --- | --- |
| `repair_state` | One of `repairable`, `blocked`, `not_needed`, or `unknown`. |
| `repairable` | Boolean shorthand for `repair_state = repairable`. |
| `blocked_reason` | Stable reason code when `repair_state = blocked`. |
| `status_bucket` | The Waterline bucket that shaped the run-level decision. |
| `closed_reason` | Durable close reason when the run is closed. |
| `task_problem` | Whether Waterline saw a task-level problem on the run. |
| `diagnostic_only_evidence` | True when at least one child evidence row is informative but not a resume source. |

Evidence rows under `activities`, `waits`, `timers`, `exceptions`, `logs`, and
timeline/export entries can also include their own `actionability` block:

| Field | Meaning |
| --- | --- |
| `state` | `actionable` when the row is a valid repair source, otherwise `diagnostic_only`. |
| `repair_source` | True only for rows backed by a repairable source authority. |
| `diagnostic_only` | True when the row must not be used as a resume source. |
| `history_authority` | Source authority, such as `typed_history`, `mutable_open_fallback`, `failure_row_fallback`, or `unsupported_terminal_without_history`. |
| `history_unsupported_reason` | Stable reason code for unsupported fallback history. |

Automation should gate repair, resume, and replay affordances from
`actionability.repair_state`, `actionability.repairable`, and row-level
`actionability.repair_source`. A row with `diagnostic_only = true` is never a
durable resume source, even when it contains useful failure or fallback
metadata. Rows with `history_authority = unsupported_terminal_without_history`
are diagnostic evidence only; they explain why a run is blocked, but they do
not prove enough typed history to rebuild progress safely.

## Control-plane actions from Waterline

Operators can cancel, terminate, repair, and archive workflows directly
from the detail view. Each action maps to a `POST` on the same run id and
returns either `200` with the resulting state or `409` when the action is
not valid for the run's current state.

Waterline built into the Server sends each command to the Server with the
signed-in session. The session's role decides which commands it offers, and
the Server checks every request.

In the service image, Waterline forwards supported commands through the PHP SDK.
Both `WATERLINE_ACCESS_MODE=operator` and a server credential authorized for
the command are required for mutations. Operators can always use the server
API or CLI directly when Waterline is not deployed.

Customers do not configure a Waterline-to-Server credential for
the managed surface.

## Related Guides

- [Moving to the Server's built-in Waterline](./waterline-migration.md)
  replaces the deprecated service image.
- [Execution Guarantees and Idempotency](./constraints/execution-guarantees.md)
  explains the replay, retry, lease-expiry, and durable-outcome contract that
  shapes operator evidence.
- [Operator Operating Envelope](./operator-operating-envelope.md) ties health,
  queue state, rebuild, export, archive, and topology expectations into one
  operator contract.
- [Failures and Recovery](./failures-and-recovery.md) explains retry exhaustion,
  non-retryable failures, timeouts, and repair behavior behind the dashboard
  facts.
- [AI-Assisted Development](./ai-assisted-development.md) names the Server,
  Waterline, CLI, and LLM-readable contracts that agents should use when diagnosing
  workflow state.
