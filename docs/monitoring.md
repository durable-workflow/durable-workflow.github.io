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
  - repair state
---

# Monitoring

[Waterline](#built-in-waterline) is the Server's web page for workflow state. It
is part of the Server, and you turn it on with `DW_WATERLINE_ENABLED=true`. The
[CLI](./polyglot/cli.mdx) and the
[Server API](./polyglot/server-api-reference.md) show the same facts, whether or
not Waterline is on.

Durable Workflow has two observability planes:

| Plane | Source of truth | Typical questions |
| --- | --- | --- |
| Durable state | The Server's API and Waterline, and the history export | Did the workflow start? Which run is current? Which signal, update, timer, activity, retry, or failure was committed? Which operator action is safe now? |
| Worker/runtime telemetry | Queue worker logs, SDK metrics recorders, Prometheus/OpenMetrics endpoints, and application traces | Are workers polling? How long do tasks take? Is an exporter configured? Did custom application metrics leave the worker process? |

Waterline intentionally does not replace worker metrics. If a custom metric
was recorded in activity or worker code, scrape the worker's telemetry
endpoint. Use Waterline to correlate that runtime signal with the durable
workflow history and current run state.

Worker and client setup also remains separate from the operator surface. Use
the [Go SDK API reference](https://pkg.go.dev/go.durable-workflow.com/sdk),
the generated [PHP SDK API reference](https://php.durable-workflow.com/api/),
[Python SDK API reference](https://python.durable-workflow.com/),
[Rust SDK API reference](https://rust.durable-workflow.com/), or
[TypeScript SDK API reference](https://typescript.durable-workflow.com/) alongside the
language guides when connecting application clients and workers to the runtime
that owns the namespace.

When worker telemetry shows repeated claims, late completion races, or stuck
leases, read [Execution Guarantees and Idempotency](./constraints/execution-guarantees.md)
alongside this guide. That contract separates at-least-once transport
uncertainty from duplicate durable outcomes so duplicate-looking evidence does
not turn into the wrong operational conclusion.

The Go SDK reports the same shared client and worker instruments to a `metrics.Recorder`, and its separate `otel` module adapts them to an OpenTelemetry meter. See [Go metrics and logging](https://go.durable-workflow.com/sdk/metrics/#Recorder).

The Rust SDK provides pluggable metrics recorders and an optional `metrics-prometheus` adapter. The default is no-op; applications own the scrape endpoint and exporter lifecycle. See [Rust metrics setup and the released example](https://rust.durable-workflow.com/durable_workflow/guide/observing/index.html#metrics) for exact names, bounded tags and process-observation limits.

## OpenTelemetry tracing {#opentelemetry-tracing}

Connect application requests, workflow tasks and activity attempts across processes with optional OpenTelemetry tracing. Choose the setup for the runtime that owns your runs.

### Set up tracing

Configure the application's provider, sampling, propagators and bounded exporter before enabling SDK telemetry. Use the [Go tracing guide](https://go.durable-workflow.com/sdk/otel/), [PHP tracing guide](https://php.durable-workflow.com/operate/tracing/), [Python telemetry guide](https://python.durable-workflow.com/telemetry/) or [Rust telemetry API](https://rust.durable-workflow.com/durable_workflow/telemetry/).

| Runtime | Propagation boundary |
| --- | --- |
| Server | With [`DW_OBSERVABILITY_CONTEXT_ENABLED=true`](./polyglot/server-config-reference.md#native-server-3x), the Server accepts a caller's W3C `traceparent` on workflow start, signal, update and cancellation, and delivers it on workflow and activity polls that opt in. It advertises `observability_context` in the worker capabilities of `GET /api/cluster/info`. It keeps no `tracestate` or baggage, and it doesn't advertise the capability when authentication is off. |
| Go SDK | Opt-in task/attempt spans through the `otel` module's tracing interceptor. The client forwards an explicitly supplied W3C trace parent (`tracecontext.WithTraceParent`), activity and workflow logs carry the run's trace IDs, and the experimental `worker.Config.StartWorkflowTrace` hook passes each workflow claim's trace context to the application's tracer. |
| PHP, Python and Rust SDKs | Opt-in task/attempt spans and scoped log correlation. Durable caller propagation requires the exact advertised Server capability. Missing or malformed capability uses independent task traces. |

Trace IDs, durable run/activity/attempt IDs and application request IDs remain distinct. Baggage is allowlisted and empty by default; links carry no baggage. Providers and exporters remain application-owned. Abrupt termination can lose telemetry, and replay does not promise exactly-once export. Use durable history for business outcomes.

## Waterline views {#waterline-views}

### Dashboard View

![Waterline dashboard](https://raw.githubusercontent.com/durable-workflow/waterline/refs/heads/main/docs/screenshots/dashboard.png)

The dashboard shows running totals, recent-run counters, and fleet-wide
metrics so you can tell at a glance whether work is flowing, stalling, or
failing.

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
| `workflow_task_claim_failed`, `activity_task_claim_failed`, `timer_task_claim_failed` | The Server [couldn't hand the task to a worker](#hand-out-failed). |
| `workflow_task_waiting_for_compatible_worker`, `activity_task_waiting_for_compatible_worker`, `timer_task_waiting_for_compatible_worker` | No registered worker is compatible with the run. |
| `timer_scheduled` | Waiting for a timer. |
| `waiting_for_signal`, `waiting_for_condition`, `waiting_for_child` | Waiting for a signal, a condition change or a child workflow. |
| `waiting_for_unknown` | Nothing is open that the Server knows of, for example because a TypeScript workflow waits for a promise of its own. A signal or an update continues the run. |
| `activity_running_without_task` | An activity is running without an open task. Repair waits so the work is not run twice. |
| `workflow_replay_blocked` | The workflow's code doesn't fit the run: it [can't replay the history](./features/versioning.md#blocked-run), or it [asks for something invalid](#invalid-step). The Server tries again by itself. |
| `repair_needed` | The run has no trusted way to continue, for example after an expired lease, a failed dispatch or a missing task. This includes workflow tasks that workers keep failing. |
| `closed` | The run is closed. |

### A task that the Server can't hand out {#hand-out-failed}

If something that is stored for a workflow can't be read, the Server can't give its task
to a worker. The other workflows go on. The Server tries the task again by itself, at
most five minutes apart. `dw workflow:describe <workflow-id>` and Waterline say what is
wrong and when the next try is.

**What to do:** if it stays this way, end the workflow with
`dw workflow:terminate <workflow-id>`.

In the Server API, the run's `task_attention` says the same, with the `reason`
`task_hand_out_failed`. Runs whose code doesn't fit have `workflow_replay_blocked`
there, and runs whose workers keep losing the task have `workflow_task_lease_lost`.
`GET /api/workflows?task_attention=true` lists them all.

### A workflow whose code asks for something invalid {#invalid-step}

An activity with a time limit of 0, for example, or a text in a search attribute of the
type `int`. No repeat can make such a step valid. The workflow doesn't fail: it stands still
and says which field is wrong and why. `dw workflow:describe <workflow-id>` and Waterline show
it, and in the Server API it's the `message` in `task_attention`:

> The run_timeout_seconds of the child workflow "shipping.parcel" must be a whole number of at least 1. It is 0.

**What to do:** correct the code and deploy it. The workflow goes on from where it is. The
Server tries again by itself, at most five minutes apart. To try at once, use
`dw workflow:repair <workflow-id>`. Local activities that had finished before the invalid step
don't run again.

You see the same in two more cases:

- **A worker can't read a recorded value,** for example a signal whose type has changed.
- **The same task has failed five times in a row with the same error.** The SDK may have refused
  an invalid step itself, or a service that the workflow needs is away.

**A name can't begin or end with a space.** That goes for activity types, child workflow types,
condition keys, change IDs such as `patched("fix ")`, the names of a service operation, and the
name and IDs of a signal to another workflow.

### Task problem filter

Runs with workflow-task trouble have `task_problem = true`. Filter run lists on `task_problem` (Task Problem in Waterline). `task_problem_badge.code` says which kind:

- `replay_blocked` (Task Failure): the workflow's code doesn't fit the run.
- `active` (Task Problem): workflow-task work is missing, retrying or cannot be delivered right now.
- `history` (Task History): the run needed workflow-task repair or replay recovery earlier.

### Metrics and health {#stuck-run-metrics}

`dw system:operator-metrics` counts the open runs in each problem state. Closed runs are not counted.

| Field | Meaning |
| --- | --- |
| `operator_metrics.runs.replay_blocked` | Open runs in `workflow_replay_blocked`. |
| `operator_metrics.runs.oldest_replay_blocked_at`, `operator_metrics.runs.max_replay_blocked_age_ms` | Since when the longest blocked run has been blocked, and for how long. |
| `operator_metrics.runs.repair_needed`, `operator_metrics.runs.oldest_repair_needed_at`, `operator_metrics.runs.max_repair_needed_age_ms` | The same for `repair_needed`. |

The advisory `replay_blocked_runs` health check (category `correctness`) reports `warning` while any open run is replay-blocked.

### Server workflow-task failures

Server reports failed workflow tasks in `GET /api/system/metrics` under `metrics.dw_workflow_task_consecutive_failures`:

- `max_consecutive_failures`: the highest attempt count among failed workflow tasks in the namespace. The first failure counts as one.
- `failed_task_count`: how many workflow tasks are failed.
- `by_workflow_type`: up to 20 workflow types, highest `max_consecutive_failures` first, each with its own `max_consecutive_failures` and `failed_task_count`. `suppressed_workflow_type_count` and `suppressed_failed_task_count` cover the rest.

Alert when `max_consecutive_failures` keeps rising: a workflow task keeps failing on workers instead of completing.

### Repair

- `workflow_replay_blocked`: deploy workflow code that can replay the recorded history (see [Versioning](./features/versioning.md)), or correct the [invalid step](#invalid-step), and the run goes on by itself. A repair tries it at once.
- `repair_needed`: repair the run, or let the repair pass do it (`dw system:repair-pass`). Server also accepts `POST /api/workflows/{workflowId}/runs/{runId}/repair`.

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
| `workflow_replay_blocked` | The workflow's code can't replay the history, or it asks for [something invalid](#invalid-step). Deploy code that fits. The run then goes on by itself. |
| `no_compatible_worker` | The task requires a compatibility marker absent from active workers on its queue. Restore a compatible worker for the reported marker. |
| `no_update_capable_worker` | A ready task carries an accepted update, but no live worker for the run's type on its queue can take it. `update_fleet_reason` says what they lack: `update_capability_missing` (none lists `workflow_updates`), `protected_update_capability_missing` (none accepts protected update arguments), or `update_not_declared` (none declares the update's name). Start a worker that registers the update handler. |
| `workflow_build_draining` | The workflow task requires a drained build. Resume the build if it should receive work and ensure a compatible worker is polling. |
| `no_eligible_workflow_worker` | The workflow task has no active worker for its build and type. Start a matching worker and confirm registration and polling. |
| `workflow_definition_routing_blocked` | The ready task has no eligible workflow definition route. Check the run's routing requirements and the definitions advertised by workers on its queue. |

The busy-slots finding requires a fresh slot report from every eligible worker. An old or missing report leaves capacity unknown. See [Task queue admission](./polyglot/task-queue-admission.md).

## Waterline deployment and access

### Built into the Server {#built-in-waterline}

Waterline is part of the Server, and off by default. Turn it on
with one setting:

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
  terminates TLS and forwards the path unchanged. On
  `http://localhost` it works without HTTPS.
- **English only.** The built-in UI has no other interface languages.
- **No outside hosts.** It loads nothing from a CDN or any other host, so it
  works on an air-gapped network, and it sends no telemetry.

The [Server reference](https://github.com/durable-workflow/server/blob/main/docs/server-reference.md#operator-ui-waterline)
covers the full behavior, including reverse proxies and the session API.

### Environment banner {#waterline-environment-banner}

Give production its own color, so that nobody mistakes it for a test system:

```dotenv
DW_WATERLINE_ENV_NAME=production
DW_WATERLINE_ENV_COLOR=red
```

The color is `blue`, `green`, `orange`, `purple`, `red`, `yellow` or `neutral`.

### From the Waterline image {#from-the-image}

`durableworkflow/waterline` is a container of its own, from the time before Waterline was part of the
Server. It gets security fixes until 30 June 2027. Both can run side by side while you change over:

1. Set `DW_WATERLINE_ENABLED=true` on the Server.
2. Give people their own token in place of the shared `WATERLINE_SERVER_TOKEN`: `DW_VIEWER_TOKEN` for
   looking, `DW_OPERATOR_TOKEN` for changing something. Nobody gets in without one.
3. Send the hostname people know to the Server. Don't let the proxy remove `/waterline` from the path.
4. Stop the container, and delete its database and its `WATERLINE_*` settings.

These settings have a new name. All others are gone:

| Image | Server |
| --- | --- |
| `WATERLINE_PATH=waterline` | `DW_WATERLINE_PATH=/waterline`, with the slash |
| `WATERLINE_ENV_NAME` | `DW_WATERLINE_ENV_NAME` |
| `WATERLINE_ENV_COLOR` | `DW_WATERLINE_ENV_COLOR`, with a name from the list above, not a number like `#dc3545` |
| `WATERLINE_WORKER_STALE_AFTER_SECONDS` | `DW_WORKER_STALE_AFTER_SECONDS` |

Saved views stay behind. A list's address now contains its filters, so bookmark it. Scripts that read
`/waterline/api/` use the [Server's API](./polyglot/server-api-reference.md#waterline) with a token instead.

If your Laravel application includes the Waterline package, nothing changes for you.

## Control-plane actions from Waterline

Operators can cancel, terminate, repair, and archive workflows directly
from the detail view. When an action isn't valid for the run's
current state, the Server refuses it with `409`.

Waterline built into the Server sends each command to the Server with the
signed-in session. The session's role decides which commands it offers, and
the Server checks every request.

[What Waterline uses](./polyglot/server-api-reference.md#waterline) lists the route
behind each page.

## Related Guides

- [Execution Guarantees and Idempotency](./constraints/execution-guarantees.md)
  explains the replay, retry, lease-expiry, and durable-outcome contract that
  shapes operator evidence.
- [Failures and Recovery](./failures-and-recovery.md) explains retry exhaustion,
  non-retryable failures, timeouts, and repair behavior behind the dashboard
  facts.
- [Use Durable Workflow with a coding agent](./agent-operating-loop.md) shows the commands that an agent
  needs to find out why a workflow is stuck.
