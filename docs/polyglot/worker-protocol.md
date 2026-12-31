---
sidebar_position: 5
title: Worker Protocol
description: Implement the versioned worker-plane protocol for polling, leasing, history replay, heartbeats, completion, and external task results.
tags:
  - worker-protocol
  - external-workers
  - polyglot
keywords:
  - worker protocol
  - external worker polling
  - workflow task bridge
---

# Worker Protocol

Durable Workflow exposes a versioned worker protocol through two bridge contracts. These contracts define the complete set of verbs that external workers — including the standalone Durable Workflow server — use to poll, claim, execute, and complete workflow and activity tasks.

## Protocol Version

The protocol version is **1.20**. The protocol
follows semver-style numbering:

- **Major** bumps when a change is backwards-incompatible (new required fields, removed verbs, changed pagination semantics).
- **Minor** bumps for additive changes (new optional fields, new non-terminal command types).

A worker sends `X-Durable-Workflow-Protocol-Version: 1.20` with every request,
as all SDKs do. The Server refuses a missing header and any other version. Two
kinds of routes also take a later version: a worker that registered for
`workflow_task_turns` sends `1.24` on their routes, and `1.21` goes with a
`continue_as_new` that names a `target_build`.

A worker names its optional capabilities when it registers. The protocol version
doesn't turn them on. Every SDK names `cooperative_cancellation`, so that a cancelled
workflow can clean up.

You can retrieve the full protocol description programmatically:

```php
use Workflow\V2\Support\WorkerProtocolVersion;

$summary = WorkerProtocolVersion::describe();
// Returns version, verb lists, command types, and pagination defaults.
```

## Capability Discovery

The standalone server publishes worker-protocol capabilities in
`GET /api/cluster/info`, as two objects:

- `worker_protocol.server_capabilities` is the full set: every capability a
  worker can use or negotiate on this server. Read it before registering, to
  decide what to offer.
- `worker_protocol.answer_capabilities` is the object worker-plane responses
  echo as `server_capabilities`, including poll, heartbeat, complete, and fail
  responses, and a carried poll's answer. It's the same for every worker,
  whatever protocol version the worker sends.
  `worker_protocol.answer_capabilities_digest` is its digest.

A registration response carries what that registration negotiated, so it can
differ from both objects. For example, workflow task turns appear there only
for a worker that registered for them at protocol 1.24.

A worker can stop receiving that object on every answer. It sends
`X-Durable-Workflow-Server-Capabilities-Digest` on worker-plane requests, with
the digest of the capabilities it holds, or `none` before it holds any. Each
copy the worker already holds then comes back as the digest string: `sha256:`
and 64 lowercase hex digits. Capabilities that changed come back in full, with
a `digest` member. A request without the header gets the full object. An empty
poll falls from about 19 KB to under 200 bytes. A worker that gets a digest
string it can't resolve keeps the answer and uses
`worker_protocol.answer_capabilities` from `GET /api/cluster/info` in its
place. The rules, including how to resolve a
digest when requests overlap, are
`x-durable-workflow-server-capabilities-digest` in the
[worker protocol OpenAPI](/platform-protocol-specs/worker-protocol-api.openapi.yaml).

Read these fields before sending optional command fields:

- `supported_workflow_task_commands`: command types accepted by workflow-task completion.
- `poll_status`: poll responses carry a machine-readable status even when no
  task is leased, so a client doesn't have to infer queue state from
  `task: null`. See [Poll Response Status](#poll-response-status).
- `activity_retry_policy` and `activity_timeouts`: activity command retry and timeout options.
- `worker_session_verbs` and `worker_sessions`: worker-session lifecycle verbs,
  activity command fields, renewal behavior, failure detection, and terminal
  statuses. The worker-session runtime shape is specified by
  [`worker-sessions-runtime.schema.json`](/platform-protocol-specs/worker-sessions-runtime.schema.json).
- `child_workflow_retry_policy` and `child_workflow_timeouts`: child workflow retry and timeout options.
- `parent_close_policy`: child workflow parent-close policy support.
- `query_tasks`: server-routed workflow query tasks for external runtimes.
- `non_retryable_failures`: workflow and activity failure metadata support.

Before polling, each worker must register its namespace, task queue, runtime,
supported type keys, and local capacity through `POST /api/worker/register`.
The [Namespace, Auth, And Worker Registration](/docs/polyglot/namespace-auth-workers)
reference freezes that registration payload and the role-scoped auth contract.
For the broader ready-task discovery and lease-assignment contract behind these
verbs, see [How a task reaches a worker](/docs/polyglot/task-queue-admission#task-matching).
To run several activities on the same worker, see
[Worker sessions](/docs/features/worker-sessions/).

`runtime` is the name of the SDK the worker is built on: `go`, `php`, `python`,
`rust` or `typescript`, or `other` for a worker written without an SDK. Any worker can add `runtime_detail`, free text
of at most 128 characters:

```json
{"runtime": "other", "runtime_detail": "bash 5.2, curl, jq 1.7"}
```

Worker listings, task-queue details and Waterline show the text beside the
runtime. The Server doesn't interpret it, and refuses control, zero-width and
bidirectional-format characters. A worker wrote it, so escape it wherever you
display it. `GET /api/cluster/info` lists the accepted names as
`worker_protocol.worker_runtimes`. A Server that doesn't send that member
refuses `other` with `422`.

## Execution Semantics

Worker transport is at-least-once distributed coordination, not exactly-once
delivery:

- workflow-task replay rebuilds state from committed history; it is not
  workflow-level retry
- when an activity-task lease expires, the attempt is used up, and the Server
  schedules another only if the
  [retry policy](../defining-workflows/activities.md#options) allows it
- late completion or failure reports can be rejected as stale because their
  attempt is already closed

Use `activity_execution_id` as the default remote idempotency key when a
worker or carrier talks to another system. Reach for `activity_attempt_id`
only when the downstream system must distinguish separate tries of the same
logical activity execution.

Read [Execution Guarantees and Idempotency](/docs/constraints/execution-guarantees)
for the authoritative replay, retry, lease-expiry, redelivery, and
exactly-once durable-history contract behind these verbs.

## Workflow Task Bridge

The `WorkflowTaskBridge` contract defines how an external worker interacts with durable workflow tasks:

| Verb | Description |
|------|-------------|
| `poll` | Find ready workflow tasks matching queue and compatibility criteria |
| `claim` / `claimStatus` | Claim a specific task and acquire its lease, which ends at the response's `lease_expires_at` unless `heartbeat` extends it |
| `historyPayload` | Retrieve the full replay history for a claimed task |
| `historyPayloadPaginated` | Retrieve history in pages for large workflows |
| `execute` | Claim and execute a task in-process using the package executor |
| `complete` | Submit commands from an external worker to complete a task |
| `fail` | Record a task failure from an external worker |
| `heartbeat` | Extend the lease on a claimed task |

### Paginated History

For workflows with large histories, use `historyPayloadPaginated` to retrieve events in pages:

```php
use Workflow\V2\Contracts\WorkflowTaskBridge;

$bridge = app(WorkflowTaskBridge::class);

$afterSequence = 0;
$allEvents = [];

do {
    $page = $bridge->historyPayloadPaginated($taskId, $afterSequence, 500);
    $allEvents = array_merge($allEvents, $page['history_events']);
    $afterSequence = $page['next_after_sequence'] ?? $afterSequence;
} while ($page['has_more']);
```

The default page size is 500 events (matching `WorkerProtocolVersion::DEFAULT_HISTORY_PAGE_SIZE` and the `default_history_page_size` value the server publishes in its worker-protocol capabilities); the maximum is 1000. Servers can advertise a different effective default through the worker-protocol manifest, so prefer reading the published capability over hard-coding either number. The response includes `has_more` and `next_after_sequence` for cursor-based pagination. A page also ends at 8 MiB of payloads, but it always holds at least one event.

A worker's history can show one event differently from the run's own history.
Once the history a worker reads includes a signal's application, that
signal's `SignalReceived` event carries one more payload member,
`workflow_sequence`. It holds the sequence of the `SignalApplied` event that
applied the signal. The stored event never
changes, and the run history route and history export show it without the
member. Once present, the member never changes. A worker that compares a cached
`SignalReceived` with a fresh page must treat the two forms as the same event.
The rule is `x-durable-workflow-signal-received-late-sequence` in the
[worker protocol OpenAPI](/platform-protocol-specs/worker-protocol-api.openapi.yaml).

On Native Server, a history page can end with events recorded after the claim,
past the `last_history_sequence` that came with the task. The page then carries
the run's new `last_history_sequence`. A worker may use these events, and the
Server accepts commands that follow from them. Read pages until
`next_history_page_token` is `null`, and check that the sequences have no gap.

The run's next task can then announce a result that the worker has already
used. If such a task brings nothing new, end it with
[`WorkflowTaskWaitingForHistory`](#completion-heartbeat-and-fail-requests).
Only a worker that registered for `workflow_task_turns` gets pages that end
where its claim did.

### History Compression

For workflows with very large histories, the bridge or server can compress the history events payload to reduce transfer size. Compression is opt-in: the caller must request it via an `Accept-Encoding`-style parameter.

When the event count in a response exceeds the compression threshold (50 events), the bridge may return:

- `history_events`: `[]` (empty array, signalling events are in the compressed key)
- `history_events_compressed`: base64-encoded compressed payload
- `history_events_encoding`: the algorithm used (`gzip` or `deflate`)

The caller decompresses by decoding base64, inflating with the indicated algorithm, and JSON-decoding the result to recover the original `history_events` array.

```php
use Workflow\V2\Support\HistoryPayloadCompression;

// Compress a history payload for transfer (bridge/server side).
$compressed = HistoryPayloadCompression::compress($payload, 'gzip');

// Decompress on the worker side.
$original = HistoryPayloadCompression::decompress($compressed);
```

If the caller does not request compression, or the event count is below the threshold, the response contains the standard uncompressed `history_events` array.

### Long-Poll Semantics

Both `poll` verbs support an optional long-poll mode. When the caller includes a `timeout_seconds` parameter, the bridge or server holds the connection open for up to that duration waiting for a matching task to become ready, instead of returning an empty result immediately.

| Parameter | Default | Min | Max |
|-----------|---------|-----|-----|
| `timeout_seconds` | 30 | 1 | 60 |

Native Server accepts `timeout_seconds` from 0 to 60. `0` returns at once.
Without the parameter it waits `DW_WORKER_POLL_TIMEOUT` seconds, 30 by
default.

Behavior:

- If a task becomes ready during the wait, it is returned immediately.
- If the timeout expires with no task, the response keeps the normal poll
  envelope and returns `task: null` with `poll_status: "empty"`.
- The client should retry immediately on an empty long-poll response unless shutting down.
- HTTP-level timeouts on the transport should be set above 60 seconds to avoid premature disconnects.

Branch on `poll_status` before assuming an empty poll means idle capacity.
[Poll Response Status](#poll-response-status) lists every value.

```php
use Workflow\V2\Support\WorkerProtocolVersion;

$semantics = WorkerProtocolVersion::longPollSemantics();
// ['default_timeout_seconds' => 30, 'min_timeout_seconds' => 1, 'max_timeout_seconds' => 60]

// Clamp a caller-supplied timeout to the valid range.
$clamped = WorkerProtocolVersion::clampLongPollTimeout($userTimeout);
```

### Poll Response Status

The server keeps one poll-response contract across workflow-task,
activity-task, and query-task polling:

- `task`: the leased task payload, or `null` when the poll did not lease work.
- `poll_status`: the machine-readable outcome for the poll attempt.
- `protocol_version` and `server_capabilities`: the echoed worker-protocol
  manifest fields.

Workers should branch on `poll_status` before making route-specific
assumptions about `task`:

| `poll_status` | Typical HTTP status | Meaning |
| --- | --- | --- |
| `leased` | `200` | The server leased work and `task` contains the payload. |
| `empty` | `200` | No matching task was ready before the poll returned. A poll for activities also returns this while dispatch on the queue is paused. |
| `task_queue_changed` | `200` | Only for a worker registered with the `cross_kind_poll_wake` capability: other work arrived on the queue. Poll for each task kind again. |
| `workflow_task_pending` | `200` | Query polls only. A workflow task of the run has to be processed before the query. Poll for workflow tasks. |
| `workflow_task_leased` | `200` | Query polls only. A worker is processing a workflow task of the run, and the query waits for it. Poll again. |
| `stale_worker_registration` | `200` | The worker's registration was replaced, or the worker was silent for too long. See [Worker heartbeats](#worker-heartbeats). |
| `no_workflow_capability` | `200` | A workflow poll also asked for update validation tasks, but the worker registered no workflow types. |
| `draining` | `409` | The worker's build-id cohort is draining, so the server refuses to lease new work and returns `reason: "worker_draining"`. |
| `conflict` | `409` | The `poll_request_id` was already used for other task kinds. `reason` has the details. |
| `unsupported` | `409` | The poll asked for update validation tasks, but the worker didn't register that capability. |
| `long_poll_capacity_exhausted` | `429` | The Server already holds as many waiting polls as it allows. Wait for the time in `Retry-After`, then poll again. |
| `storage_pressure`, `storage_admission_unavailable` | `503` | The Server's storage is under pressure, or its state is unknown. Wait `retry_after_seconds`, then poll again with the same `poll_request_id`. |

Other refusals can come without `poll_status`, for example
`worker_not_registered` or `backend_unavailable`. Branch on `reason` then.

### Completion, Heartbeat, and Fail Requests

Workflow-task `complete`, `heartbeat`, and `fail` endpoints all require the
worker to echo two lease-identity fields from the poll or claim response:

| Field | Type | Description |
|------|------|-------------|
| `lease_owner` | string | Worker identity that holds the task lease. Must match the `lease_owner` returned from `poll` or `claim`. |
| `workflow_task_attempt` | integer ≥ 1 | Attempt number of the leased task. Must match the `workflow_task_attempt` returned from `poll` or `claim`. |

Stale attempts or wrong lease owners are rejected before any command is
applied, so an expired worker cannot commit replay commands against a
re-claimed task.

A workflow-task `complete` must carry at least one command; an empty
`commands` array is refused with `422`. When a task has nothing new to record,
such as a task with a signal whose handler schedules nothing or a
turn whose open waits are all still pending, end it with `fail` and
`failure.type: "WorkflowTaskWaitingForHistory"`:

```json
{
  "lease_owner": "py-worker-1",
  "workflow_task_attempt": 1,
  "registration_token": "<registration-token>",
  "failure": {
    "message": "No new commands",
    "type": "WorkflowTaskWaitingForHistory"
  }
}
```

Native Server answers with `outcome: "waiting_for_history"` and does not retry
the task. The run waits for its next durable wake. If the task applied an
update, complete it with the update's answer instead. Any other
failure type retries the workflow task with the next `workflow_task_attempt`.

Request endpoints and bodies:

- `POST /api/worker/workflow-tasks/{task_id}/complete` — requires `lease_owner`, `workflow_task_attempt`, and a non-empty `commands` array. See [Command Types](#command-types) for the command shapes.
- `POST /api/worker/workflow-tasks/{task_id}/heartbeat` — requires `lease_owner` and `workflow_task_attempt`. Returns the renewed lease expiry and current run status.
- `POST /api/worker/workflow-tasks/{task_id}/fail` — requires `lease_owner`, `workflow_task_attempt`, and a `failure` object containing `message` (required) plus optional `type` and `stack_trace`. If a signal's arguments don't fit the workflow, set `failure.reason` to `invalid_signal_arguments` and `failure.sequence` to the sequence of its `SignalReceived`. The Server then rejects the signal, and the run goes on without it. Do this only at the first read of the signal, and only if the workflow has recorded nothing since.

Example complete request:

```json
{
  "lease_owner": "py-worker-1",
  "workflow_task_attempt": 1,
  "commands": [
    { "type": "complete_workflow" }
  ]
}
```

Example heartbeat request:

```json
{
  "lease_owner": "py-worker-1",
  "workflow_task_attempt": 1
}
```

Example fail request:

```json
{
  "lease_owner": "py-worker-1",
  "workflow_task_attempt": 1,
  "failure": {
    "message": "Replay mismatch at event 7",
    "type": "DeterminismFailed"
  }
}
```

### Lease Registration Token

A lease owner and attempt number are visible to other workers, so they do not
prove which registration holds a lease. Worker registration returns a
`registration_token`, and the registration response advertises
`server_capabilities.lease_registration_token` with
`field: "registration_token"`. Send that token as `registration_token` on these
requests:

- every lease request: workflow-task, activity-task, query-task and
  update-validation completions, failures and heartbeats;
- lease renewal, and cancellation and cancellation-scope reports;
- workflow-task history and activity continuation history;
- the fleet heartbeat (`POST /api/worker/heartbeat`);
- worker-session create, heartbeat and close.

Every worker must send it. A missing or stale token is refused
with `409 lease_credential_mismatch` (worker sessions:
`409 stale_worker_registration`), and nothing changes. A worker that holds a
token deregisters through
`POST /api/worker/registrations/{worker_id}/deregister`. Registering again
rotates the token. A `worker_id` belongs to one live process, so never share it
between two running ones.

When a worker registers again:

- Its workflow tasks return to the queue at once.
- A running activity keeps its lease. Until the lease ends, the worker can report
  and renew the activity with the token that claimed it or with the new one. If
  the lease ends without a result, the [retry policy](../defining-workflows/activities.md#options) decides.

The SDKs send the token by themselves.

### Worker heartbeats {#worker-heartbeats}

A worker keeps its registration live with `POST /api/worker/heartbeat`:

```json
{
  "worker_id": "py-worker-1",
  "registration_token": "<registration-token>",
  "process_metrics": {
    "process_id": 4711,
    "host": "orders-7f9c",
    "process_started_at": "2026-12-22T08:00:00Z"
  }
}
```

`process_metrics` is optional, and the registration accepts it too. An invalid
value is refused with `422 invalid_worker_definition`.

| Member | Type | Meaning |
| --- | --- | --- |
| `process_id` | integer ≥ 0 | Identifies the process, together with the next two. |
| `host` | string, up to 255 characters | The host or pod name. |
| `process_started_at` | string, up to 64 characters | When the process started. |
| `cpu_percent`, `memory_bytes`, `process_uptime_seconds` | number ≥ 0 | Shown to operators. |

`GET /api/workers/{workerId}` shows what the worker last reported. The answer to
a heartbeat includes:

```json
{
  "worker_id": "py-worker-1",
  "acknowledged": true,
  "heartbeat_interval_seconds": 10,
  "stale_after_seconds": 30
}
```

- `heartbeat_interval_seconds`: how often to send a heartbeat. The registration
  response has it too.
- `stale_after_seconds`: how long a worker may be silent before its registration
  is stale. [`DW_WORKER_STALE_AFTER_SECONDS`](./server-config-reference.md) sets
  it.

**After a silence.** A poll that carries the current `registration_token` counts
as a heartbeat, so a worker can go on polling after an outage without
registering again. A poll without the token returns `task: null` with
`poll_status: "stale_worker_registration"` until the worker sends a heartbeat or
registers again.

**While a poll is open:**

| Event | Poll with `registration_token` | Poll without it |
| --- | --- | --- |
| The worker sends a heartbeat. | Stays open | Stays open |
| A heartbeat for the same `worker_id` names another process in `process_metrics`. | Stays open | Ends with `stale_worker_registration` |
| The same `worker_id` registers again. | Ends with `stale_worker_registration` | Ends with `stale_worker_registration` |

Send the token with every poll. When a poll that carries it ends with
`stale_worker_registration`, that registration is over, and the worker has to
register again. A heartbeat refused with `409 worker_registration_superseded`
means the same, but the worker then needs a new `worker_id`.

**After a 401 or 403,** the Server doesn't accept the worker's API token. If that happens
to its first request, the worker stops with an error. Later, it logs the error and tries
again, with growing delays. It stops when one kind of request, such as polls or heartbeats,
has been refused for 5 minutes. All SDKs do this, and the 5 minutes are a setting.

### Command Types

When completing a workflow task, the external worker submits a list of typed
commands. At most one terminal command is allowed per completion, and the
Server applies it after the others. The
[workflow task command reference](./workflow-task-commands.md) describes
every command's fields, refusals and the history it records.

| Type | Terminal | Required fields | Description |
|------|----------|-----------------|-------------|
| `schedule_activity` | no | `activity_type`, `arguments` | Schedule an activity task |
| `start_timer` | no | `delay_seconds` | Schedule a durable timer |
| `start_child_workflow` | no | `workflow_type`, `arguments` | Start a child workflow run |
| `open_signal_wait` | no | `signal_name` | Wait for a named signal, as a selection member |
| `open_condition_wait` | no | none | Wait for a condition, optionally with a timeout |
| `resolve_condition_wait` | no | `sequence` | End a condition wait whose condition is true |
| `cancel_selection_operation` | no | every field | Cancel the losing member of a selection |
| `complete_update` | no | `update_id`, `result` | Answer an applied update with its result |
| `fail_update` | no | `update_id`, `message` | Answer an applied update with a failure |
| `record_side_effect` | no | `result` | Record a deterministic side-effect result |
| `record_version_marker` | no | `change_id`, `version`, `min_supported`, `max_supported` | Record a versioning decision |
| `record_local_activity` | no | `activity_type`, `outcome`, `attempts` | Report a local activity and its attempts |
| `upsert_search_attributes` | no | `attributes` | Upsert indexed metadata on the run |
| `upsert_memo` | no | `entries` | Upsert non-indexed memo entries |
| `signal_external_workflow` | no | `workflow_id`, `signal_name`, `arguments` | Signal another workflow |
| `request_scope_cancellation` | no | `scope_id` | Cancel a cancellation scope |
| `start_service_operation` | no | `endpoint_name`, `service_name`, `operation_name`, `request_payload` | Call a service operation |
| `complete_workflow` | yes | `result` | Complete the run |
| `fail_workflow` | yes | `message` | Fail the run |
| `continue_as_new` | yes | none | Close the run and start the next one (optional `arguments`, `workflow_type`) |

The Server lists the commands it accepts in
`server_capabilities.supported_workflow_task_commands`. Parallel groups and
selections are described by fields on the member commands; see
[Parallel groups](./workflow-task-commands.md#parallel-groups).

`schedule_activity` accepts optional `queue`, `retry_policy`, `start_to_close_timeout`,
`schedule_to_start_timeout`, `schedule_to_close_timeout`, and
`heartbeat_timeout` fields. `retry_policy` uses `max_attempts`,
`backoff_seconds`, and `non_retryable_error_types`.

`max_attempts` counts total attempts, including the first one. Without it there
is no limit. Without `backoff_seconds` the delays are 1, 2, 4, 8, 16, 32, 64 and
then always 100 seconds. When `backoff_seconds` runs out, repeat its final entry. For `max_attempts: 5`
and `backoff_seconds: [1, 2]`, the four retry delays are `[1, 2, 2, 2]`
seconds. An empty list, `backoff_seconds: []`, requests immediate retries
(zero backoff), subject to the attempt and timeout limits.

The policy is recorded when the activity is scheduled. Keep its recorded
delays for that activity, including replay under a later SDK. Do not
recompute them from newer defaults.

`start_child_workflow` accepts optional `parent_close_policy`, `retry_policy`,
`execution_timeout_seconds`, and `run_timeout_seconds` fields.
`parent_close_policy` is one of `abandon`, `request_cancellation`, or
`terminate`. See [parent-close policy](/docs/features/child-workflows/#parent-close-policy).
Child retry policy uses the same `max_attempts`, `backoff_seconds`, and
`non_retryable_error_types` object shape as activities. Retry backoff applies
after a child run fails; invalid child start commands are protocol errors and
do not consume child retry attempts.

`complete_update` closes the applied update named by `update_id` after the
worker ran its handler. Its `result` uses the same `{codec, blob}`
envelope as workflow completion results. `fail_update` closes the
update as failed and accepts optional `exception_class`, `exception_type`, and
`non_retryable` fields in addition to the required `message`.

A workflow sees every signal that it takes before it
[closes](../features/signals.md#what-the-server-records-and-refuses). If such a signal
arrived after the task was handed out and the completion carries a terminal
command, Native Server defers the closure. The completion receipt still says
`outcome: "completed"` and `recorded: true`, but `run_status` stays open (for
example `"waiting"`), and `created_task_ids` names a new workflow task, whose
history applies the signal. The terminal command is not recorded in history. The
worker decides again on that task, and sends the
terminal command again if it still applies. Read `run_status`, not `outcome`,
to learn whether the run closed. `complete_workflow` and `continue_as_new` are
deferred this way; `fail_workflow` is not.

### Signals and updates in a workflow task {#signal-delivery-tasks}

The Server records a signal as `SignalReceived` and an update as
`UpdateAccepted` as soon as it accepts them. If the run takes the message and has
no workflow task open, the Server creates one. If a worker has the run's task,
the message waits for the next one.

When the Server hands out a workflow task, it first applies every signal and
update that arrived before, whatever woke the run. It records, in the order in
which they arrived:

- [`SignalApplied`](./history-events.md#signalapplied) for a signal. A signal
  that an open signal wait takes carries that wait's `signal_wait_id` and
  `sequence`. If the wait is a member of a selection, `SelectionResolved`
  follows.
- [`UpdateApplied`](./history-events.md#updateapplied) for an update, with its
  arguments and `sequence`, the workflow step that the update comes before.

The worker reads them in the task's history. The task has no other field that
names a signal or an update. The place of these events says when the workflow
saw the message: before the next step that the history records. Replay runs the
handlers there, in the same order, before the workflow goes on.

**Which signals a run takes.** A run takes a signal if a wait for it is open, if
any condition is open, or if the workflow declares a handler for it. The
declarations come from `workflow_command_contracts` in the worker registration. At
the start, they are `declared_signals` on the run's `WorkflowStarted` event. From
the first completion that the Server accepts, the declarations of the worker that
completed the last workflow task count. A worker that declares nothing for the
workflow type leaves them as they are.

These stay for a later task:

- a signal that nothing in the run takes yet;
- an update that the claiming worker has no handler for, and what arrived after
  it;
- what arrived after a time limit, while an earlier message can still end that
  wait in time;
- what is left after 200 messages; the next task gets them, in the same order;
- an update that arrived after the workflow was given its cancellation. It
  closes with the run.

**Answer every update.** An update with `UpdateApplied` and no
`UpdateCompleted` is open. The worker runs its handler and answers it with
[`complete_update`](./workflow-task-commands.md#complete_update) or
[`fail_update`](./workflow-task-commands.md#fail_update). The workflow goes on in
the same completion. If the worker dies or reports the task as failed, the next
worker finds the same updates applied and open.

If a cancel or terminate command closes the run while a workflow task is
leased, workflow-task `history`, `heartbeat`, `complete`, and `fail` calls keep
the worker-protocol envelope but reject with `reason: "run_closed"`. The
response also includes `can_continue: false`, `cancel_requested: true`, and a
concrete `stop_reason` such as `run_cancelled` or `run_terminated`, so workers
can distinguish cancellation observation from a generic lease error. The same
response includes `run_closed_reason` and `run_closed_at` from the durable run
record so workers can log the exact closure state that stopped the leased task.

Workflow-task poll responses include stable resume context copied from the
durable task payload:

| Field | Meaning |
|------|---------|
| `workflow_wait_kind` | The wait whose outcome woke the task: `activity`, `child`, `condition` or `timer`. `null` for a start, an ordinary replay, a signal and an update |
| `open_wait_id` | Stable wait identity such as `activity:{id}` or `timer:{id}` |
| `resume_source_kind` / `resume_source_id` | Durable source that woke the task, such as `activity_execution`, `timer`, or `child_workflow_run` |
| `workflow_command_id` | Control-plane command id that produced the task, when available |
| `activity_execution_id` / `activity_attempt_id` / `activity_type` | Activity identifiers when the task resumes after a completed or failed activity |
| `child_call_id` / `child_workflow_run_id` | Child wait identifiers when the task resolves a child workflow |
| `timer_id` / `condition_wait_id` | Timer and condition identifiers when the task resumes after a timer |
| `condition_key` / `condition_definition_fingerprint` | Stable condition label and predicate fingerprint when the condition wait recorded them |
| `workflow_sequence` / `workflow_event_type` | History sequence and event type for event-backed activity, child, and timer resolution tasks |

Fields that do not apply are `null`. A worker can use them to correlate the task
with the outcome that woke it. The history decides what the workflow does.

`started_at` is the time of the claim. Workflow time after a
[condition wait](./workflow-task-commands.md#resolve_condition_wait) is this
time.

### Check for a signal before you open a wait {#signal-before-wait}

The Server applies each signal once. If the workflow declares a handler for it
or waits for a condition, a signal can be applied before the workflow comes to
its wait for it. The Server doesn't connect an applied signal to a wait that
opens afterwards. That wait would stay open.

So before a worker sends `open_signal_wait`, it looks in the whole history for a
`SignalApplied` of that name that the workflow hasn't used yet. Before it sends a
selection, it looks for a signal that a member waits for. If there is one, the
workflow gets it, and the worker sends no wait. Replay has to come to the same
decision from the history.

A signal that has only `SignalReceived` is different. The worker opens the wait,
and the Server applies the signal to it when it hands out the next task.

### Read a message stream {#message-stream-signals}

A message of a [message stream](../features/message-streams.md) reaches the
worker as a signal named `__durable_workflow_message_stream`. The `schema` of
its argument says what it is:

| `schema` | Meaning |
| --- | --- |
| `durable-workflow.v2.message-stream.message` | A message, with its `position` in the stream `stream_name`. Like any signal, the workflow sees it from its `SignalApplied` on. |
| `durable-workflow.v2.message-stream.cursor` | The position that a run starts with after continue-as-new: `through_position` in the stream `stream_name`. **It counts from its `SignalReceived`.** In the run's first task it has no `SignalApplied` yet. |

The workflow reads the messages in the order of `position`. The completion
reports what it has read in `message_stream_cursors`, and a wait for the next
message in `message_stream_waits`, with `after_position`.

A worker that waits for the `SignalApplied` of the start position begins the new
run at 0. The Server refuses its completion with `422`: "The pending wait must
start after the durable stream cursor." The run then stands still.

### Evaluate conditions in every task {#condition-after-signal}

A signal or an update doesn't end a condition wait, because only the worker can
tell whether the condition is true. In every task, after the handlers have run,
the worker evaluates each open condition. It sends
[`resolve_condition_wait`](./workflow-task-commands.md#resolve_condition_wait)
for a true one and nothing for a false one. It never opens a wait again.

## Query Tasks

When a control-plane query targets a workflow whose code is owned by an
external runtime, the standalone server cannot replay that workflow in the PHP
process. Instead, it creates an ephemeral query task and waits for an active
query-capable worker on the workflow's task queue to execute it. This includes
remote PHP SDK workers whose workflow code is outside the Server process.

Query tasks are read-only. Workers replay the supplied history, invoke the
registered query handler, and then complete or fail the query task. They do not
write durable history events and they are not retried after the caller's
control-plane query times out.

| Endpoint | Description |
|----------|-------------|
| `POST /api/worker/query-tasks/poll` | Long-poll for a query task on a worker's registered task queue |
| `POST /api/worker/query-tasks/{query_task_id}/complete` | Submit the query result |
| `POST /api/worker/query-tasks/{query_task_id}/fail` | Reject or fail the query |

Poll request:

```json
{
  "worker_id": "py-worker-1",
  "task_queue": "orders"
}
```

Poll response:

```json
{
  "poll_status": "leased",
  "task": {
    "query_task_id": "01J...",
    "query_task_attempt": 1,
    "workflow_id": "order-123",
    "run_id": "01J...",
    "workflow_type": "order-processing",
    "query_name": "status",
    "payload_codec": "avro",
    "workflow_arguments": { "codec": "avro", "blob": "<base64-avro-bytes>" },
    "query_arguments": { "codec": "avro", "blob": "<base64-avro-bytes>" },
    "history_events": [],
    "task_queue": "orders",
    "lease_owner": "py-worker-1",
    "lease_expires_at": "2026-04-18T12:00:00.000000Z"
  },
  "protocol_version": "1.20",
  "server_capabilities": { "query_tasks": true }
}
```

`task` is `null` when the poll returns no lease. Use `poll_status` to
distinguish an ordinary empty wait from throttling or temporary queue
unavailability. The worker must echo `lease_owner` and `query_task_attempt` on
completion or failure; stale attempts and wrong lease owners are rejected.

Complete request:

```json
{
  "lease_owner": "py-worker-1",
  "query_task_attempt": 1,
  "result": { "status": "ready" },
  "result_envelope": { "codec": "avro", "blob": "<base64-avro-bytes>" }
}
```

Fail request:

```json
{
  "lease_owner": "py-worker-1",
  "query_task_attempt": 1,
  "failure": {
    "reason": "rejected_unknown_query",
    "message": "unknown query 'status'",
    "type": "QueryFailed"
  }
}
```

Use `reason: "rejected_unknown_query"` when the workflow type has no matching
query handler; the control-plane caller receives `404`. When the run's contract
declares queries (`declared_queries` on `WorkflowStarted`), Native Server
answers an undeclared query name itself with `404` and
`reason: "rejected_unknown_query"`, and creates no query task. Arguments that
do not match the declared query contract are refused with `422` and
`reason: "invalid_query_arguments"`. When the run declares no queries, every
query goes to a worker, which decides. Other worker-side
query failures should use `reason: "query_rejected"` and return `409`.
If no active worker can accept the query, the control plane returns
`query_worker_unavailable`; if no result arrives before the configured timeout,
it returns `query_worker_timeout`.

## Activity Task Bridge

The `ActivityTaskBridge` contract defines how an external worker interacts with activity tasks:

| Verb | Description |
|------|-------------|
| `poll` | Find ready activity tasks matching queue and compatibility criteria |
| `claim` / `claimStatus` | Claim a specific activity task with lease |
| `complete` | Record activity completion with a result |
| `fail` | Record activity failure, with optional codec-tagged `failure.details` |
| `status` | Check liveness and cancellation state without renewing the lease |
| `heartbeat` | Extend the lease and report optional progress |
| `renew-lease` | Extend the lease without reporting progress |

Activity heartbeat responses include `can_continue` and `cancel_requested`
fields, allowing long-running activities to respond to cancellation requests.
When a run-level cancel or terminate command stops a leased activity, heartbeat,
complete, and fail responses also include `run_closed_reason` and
`run_closed_at`.

`POST /api/worker/activity-tasks/{task_id}/heartbeat` carries the attempt
fence from the activity poll response, `lease_owner` and
`activity_attempt_id`, plus `registration_token` when registration returned
one. Put [progress snapshot](../features/heartbeats.md#progress-snapshots)
fields (`message`, `current`, `total`, `unit`, `details`) at the top level of
the body:

```json
{
  "lease_owner": "worker-1",
  "activity_attempt_id": "01J...",
  "registration_token": "<registration-token>",
  "message": "chunk 2",
  "current": 2,
  "total": 5
}
```

The Server refuses a `worker_id` field or a nested `progress` object
with `422` and `reason: "unsupported_request_field"`.

`POST /api/worker/activity-tasks/{task_id}/renew-lease` takes `lease_owner`,
`activity_attempt_id` and `registration_token`. A lease ends at
`lease_expires_at`: after five minutes by default, or after at most 60 seconds
if the worker took the activity in the cleanup of a cancelled run. Renew it before that while the activity runs.
Otherwise the Server starts the activity again.

`POST /api/worker/activity-tasks/{task_id}/fail` carries the same fence and
puts the failure in a `failure` object. Native Server reads only `failure`;
top-level `message`, `exception_type` or `non_retryable` members are ignored.

```json
{
  "lease_owner": "worker-1",
  "activity_attempt_id": "01J...",
  "registration_token": "<registration-token>",
  "failure": {
    "message": "card declined",
    "type": "CardDeclined",
    "non_retryable": true
  }
}
```

`failure.message` is required. The optional members are `type`, `class`,
`code` (integer), `stack_trace`, `non_retryable`, `retryable`, `kind`,
`timeout_type` (`schedule_to_start`, `start_to_close`, `schedule_to_close`,
`heartbeat` or `deadline_exceeded`), `cancelled`, `malformed_output`,
`details` (a `{codec, blob}` envelope), `diagnostics` and
`runtime_diagnostics`. A failure is retried under the activity's retry policy
unless `non_retryable` is `true` or its `type` or `class` is in the policy's
`non_retryable_error_types`.

## Payload Codecs

Every payload byte string that crosses the worker-protocol boundary is tagged with a **`payload_codec`** naming the format of the accompanying blob. v2 uses one language-neutral codec: **`avro`** — so any SDK (Go, PHP, Python, Rust, TypeScript) can encode and decode payloads without sharing a runtime or an app key. The running server advertises its codec support on `GET /api/cluster/info` under **`capabilities.payload_codecs`**.

### The `avro` codec

`avro` is the v2 typed-value codec. Every payload uses the fixed recursive
`durable_workflow.protocol.Value` schema and standard Avro single-object
framing. Its named branches preserve booleans, signed 64-bit integers, finite
doubles, bytes, UTF-8 strings, lists, and string-keyed maps without
workflow-specific schemas or a registry. See the
[Avro Value protocol](/docs/polyglot/avro-value-protocol/).

The Server can also exchange payloads with a worker as Avro
JSON, the same Value written as JSON: `{"codec":"avro-json","value":…}`. Each
surface is a separate switch that defaults off, and a strict worker is never
sent binary at all, so it needs no Avro library. See
[Write a worker without an SDK](/docs/polyglot/worker-without-sdk/).

### Wire Format: Payload Envelope

On fields that carry payload bytes (`arguments`, `result`, `payload`, etc.), the worker protocol surfaces the codec alongside the opaque string. Poll responses look like:

```json
{
  "task_id": "...",
  "payload_codec": "avro",
  "arguments": {
    "codec": "avro",
    "blob": "<base64-avro-bytes>"
  },
  "history_events": [ ... ]
}
```

The worker reads `payload_codec` and confirms it is `avro` before decoding. An unrecognised codec value is an error — the worker should not attempt to sniff or guess.

Activity completions send `result` as the same `{codec, blob}` envelope.
Activity failures may send structured diagnostic payloads under
`failure.details`; when present, `failure.details` is also a `{codec, blob}`
envelope. The server stores the details blob verbatim and records
`details_payload_codec` with the durable failure payload so non-PHP workers can
round-trip diagnostic data without PHP serialization.

The stable cross-language failure surface is `activity_type`,
`failure_category`, `exception_type`, `message`, `code`, `non_retryable`, and
codec-tagged `details`. Runtime fields such as exception class names, source
file paths, line numbers, and stack traces are diagnostics only. SDKs should
not expose those runtime fields in their default `exception_payload`; they may
surface them only when a worker or server explicitly records a `diagnostics` or
`runtime_diagnostics` envelope.

### Starting a Workflow

`POST /api/workflows` accepts `input` in two shapes:

1. **Plain JSON array** — the server adapts each JSON value to the fixed Avro
   Value schema. JSON input cannot express the bytes branch; clients that need
   bytes send an explicit Avro envelope.

   ```json
   { "workflow_type": "MyWorkflow", "input": ["hello", 42] }
   ```

2. **Explicit envelope** — for clients that already hold pre-encoded bytes:

   ```json
   {
     "workflow_type": "MyWorkflow",
     "input": { "codec": "avro", "blob": "<base64-avro-bytes>" }
   }
   ```

The server stores the blob verbatim and tags the run with the `avro` codec.

The codec is stored on the `WorkflowRun` and **propagates for the life of the run**: activity arguments, results, signal/update arguments, and child-workflow inputs are all Avro-encoded.

## Resolving the Bridges

Both bridges are registered in the Laravel container and can be resolved directly:

```php
use Workflow\V2\Contracts\WorkflowTaskBridge;
use Workflow\V2\Contracts\ActivityTaskBridge;

$workflowBridge = app(WorkflowTaskBridge::class);
$activityBridge = app(ActivityTaskBridge::class);
```

## Related Guides

- [Server](./server.md) documents the control-plane endpoints and deployment
  shape that host this protocol.
- [Write a worker without an SDK](./worker-without-sdk.md) lets `dw` write a small
  worker that you can take as a pattern for your language.
