---
sidebar_position: 7
title: History events
description: Every history event type Native Server records, when it is written, the payload members it carries and whether it gives the run a workflow task.
tags:
  - worker-protocol
  - external-workers
  - polyglot
keywords:
  - workflow history events
  - history event payload
  - recorded_at timestamp
  - worker replay history
---

# History events {#history-events}

A run's history is an ordered list of events. Workers replay it on every
workflow task, and the control plane serves it to operators and tools. This
page lists every event type Native Server records, when it is written, the
payload members it carries, and whether it gives the run a workflow task.
The [workflow task command reference](./workflow-task-commands.md) says which
command records which events.

Payload members are listed as Native writes them. A member marked optional is
left out when it has no value. New members can be added to any payload, so a
replayer should ignore members it does not know.

## Event types a worker doesn't know {#unknown-event-types}

A newer Server can record an event type that a worker doesn't know yet. The
worker passes over such an event and logs one line per type.

There is one exception. If the payload has one of these members, the event
belongs to a step, a scope or a wait of the workflow:
`sequence`, `workflow_sequence`, `operation_sequence`, `turn_sequence`,
`activity_execution_id`, `child_call_id`, `condition_wait_id`, `scope_id`,
`selection_group_id`, `service_call_id`, `signal_wait_id` or `timer_id`.
Passing over it could change what the workflow does, so the worker fails the
workflow task instead. The Server then offers the task again, and a worker that
knows the type can take it.

## Event envelopes {#event-envelopes}

The same stored event reaches a reader in one of two envelopes.

**Worker history.** Workflow task polls carry `history_events`, and
`POST /api/worker/workflow-tasks/{task_id}/history` serves the following
pages. Each event is:

| Member | Type | Meaning |
| --- | --- | --- |
| `id` | string | The event's ID. |
| `sequence` | integer | The event's position in the run's history, from 1. |
| `event_type` | string | One of the types on this page. |
| `payload` | object | The event's members. |
| `recorded_at` | string or null | RFC 3339 time with microseconds, such as `2026-12-20T10:15:30.123456Z`. Null for an imported event without a time. |
| `workflow_task_id` | string or null | The task the event was recorded under. |
| `workflow_command_id` | string or null | The command (start, signal, update, cancel and so on) the event belongs to. |
| `namespace` | string | The run's namespace. |

In worker history, payload values (`arguments`, `result`, `output`, `value`,
`command.payload`, `activity.arguments`, `activity.result` and
`exception.details`) are always
[payload envelopes](./avro-value-protocol.md), `{"codec": "avro", "blob": ...}`,
or [external payload references](./server-api-reference.md#external-payload-reference-envelope).

**Control-plane history.** `GET /api/workflows/{workflow_id}/runs/{run_id}/history`
answers `{workflow_id, run_id, events, next_page_token}`, and each event is:

| Member | Type | Meaning |
| --- | --- | --- |
| `sequence` | integer | The event's position. |
| `event_type` | string | The event type. |
| `timestamp` | string or null | The same time worker history calls `recorded_at`. |
| `principal` | object or null | `{type, id, label}` of the caller whose command the event records. |
| `payload` | object | The event's members. |

Control-plane history has no `id`, `workflow_task_id`, `workflow_command_id`
or `namespace`. For the next page, send the
`next_page_token` of the answer back as a query parameter of the same name.

**Schedule history.** Schedule lifecycle events are not in any run's history.
`GET /api/schedules/{schedule_id}/history` serves them as
`{schedule_id, namespace, events, next_cursor, has_more}`, each event with
`id, sequence, event_type, payload, workflow_instance_id, workflow_run_id,
recorded_at`. `ScheduleTriggered` is written to both: the schedule's history
and the history of the run it started.

### Snapshots {#snapshots}

Some payloads also carry snapshots, which readers use for display. Replay
does not need them.

- `task`: the workflow, activity or timer task the event was recorded under,
  with `id`, `type`, `status`, `attempt_count`, `repair_count`, `queue`,
  `connection` and, when set, the lease and dispatch times.
- `command`: the control-plane command the event records, with `id`,
  `sequence`, `type`, `status`, `outcome`, the `payload` envelope when the
  command carried input, and the caller's `principal_*`, `request_*` and
  `correlation_id` members.

### The late `workflow_sequence` member {#late-workflow-sequence}

In worker history, a `SignalReceived` event whose signal has been applied
carries one more payload member, `workflow_sequence`: the sequence of the
`SignalApplied` event that applied it. The
member appears once the history a worker reads contains that application,
and never changes after that. The stored event itself never changes, so
control-plane history and history export show it without the member. A
worker that compares a cached `SignalReceived` with a fresh page treats the
two forms as one event. See
[Paginated History](./worker-protocol.md#paginated-history).

### Workflow tasks {#wakes}

"Gives the run a workflow task" below means the Server creates a workflow
task for the run, or joins an existing ready one. Events written while a
workflow task completes are part of that turn and give no task of their own.

Inside an `all` [parallel group](./workflow-task-commands.md#parallel-groups),
a member's closing event gives a task only when the group is decided. A
member's event carries the group fields `parallel_group_id`,
`parallel_group_kind`, `parallel_group_mode`,
`parallel_group_base_sequence`, `parallel_group_size`,
`parallel_group_index`, `parallel_group_path` and, when set,
`parallel_group_policy` and the `selection_member_*` fields. These are
called the group fields below.

## Start and close {#start-and-close}

### `StartAccepted` {#startaccepted}

Written when a start request is accepted: a new run starts, a
`use_existing` start returns the active run, or a run is redriven.

Payload: `workflow_instance_id`, `workflow_run_id`, `workflow_type`,
`workflow_class`, `workflow_command_id`, `memo`, `business_key`,
`visibility_labels`, `search_attributes` and `outcome` (`started_new`,
`returned_existing_active` or `redriven`). A returned run also has
`rejection_reason: null`. No workflow task of its own.

### `StartRejected` {#startrejected}

Written on the existing run when a start with the same workflow ID is refused
as a duplicate.

Payload: the `StartAccepted` members with `outcome: "rejected_duplicate"` and
`rejection_reason: "instance_already_started"`.

Gives no workflow task.

`StartRejected` and a second `StartAccepted` are not steps, and replay passes
over both. They can appear anywhere in an open run's history, also between the
events of one step. A start refused after the run has closed adds a
`StartRejected` behind the closing event.

### `WorkflowStarted` {#workflowstarted}

Written as a run's first event, with its first workflow task.

Payload: `workflow_instance_id`, `workflow_run_id`, `workflow_type`,
`workflow_class`, `workflow_command_id` and, when set, `memo`,
`business_key`, `search_attributes`, `visibility_labels`, `compatibility`,
`execution_timeout_seconds`, `run_timeout_seconds`, `execution_deadline_at`,
`run_deadline_at`, `workflow_timeout_limits`, `timeout_cleanup`
(`{allowance_seconds, work_deadlines}`) and
`workflow_definition_fingerprint`.

When the run's workers registered a command contract, the run's contract is
recorded here: `declared_signals`, `declared_signal_contracts`,
`declared_queries`, `declared_query_contracts`, `declared_updates`,
`declared_update_contracts`, `declared_update_validators`,
`declared_entry_method`, `declared_entry_mode` and
`declared_entry_declaring_class`. See
[Signals and updates in a workflow task](./worker-protocol.md#signal-delivery-tasks).

A child run adds `parent_workflow_instance_id`, `parent_workflow_run_id`,
`parent_sequence`, `workflow_link_id`, `child_call_id`, `retry_policy` and
`timeout_policy`; a retried child adds `retry_attempt` and
`retry_of_child_workflow_run_id`. A continued run adds
`continued_from_run_id`, `workflow_link_id` and optional `build_transition`.
A redriven run adds `continued_from_run_id`, `resume_step_sequence`,
`recovery_kind: "redrive"` and `replayed_started_at`.

### `WorkflowCompleted` {#workflowcompleted}

Written by [`complete_workflow`](./workflow-task-commands.md#complete_workflow).
Closes the run.

Payload: `output` (envelope), `payload_codec: "avro"`, and `command` with
`type: "complete_workflow"`, `source: "worker_protocol"` and the worker's
principal.

If the run's cancellation [came too late](../features/cancel-and-terminate.md#status-and-history),
`cancellation_too_late` has its `request_id`, `requested_at` and `reason`.

### `WorkflowFailed` {#workflowfailed}

Written by [`fail_workflow`](./workflow-task-commands.md#fail_workflow).
Closes the run.

Payload: `failure_id`, `source_kind: "workflow_run"`, `source_id`,
`failure_category`, `non_retryable`, `exception_type`, `exception_class`,
`message`, `exception`, and the worker attribution `command` with
`type: "fail_workflow"`. Optional: `failed_step_sequence` with
`failed_step_kind: "activity"`.

If the run's cancellation [came too late](../features/cancel-and-terminate.md#status-and-history),
`cancellation_too_late` has its `request_id`, `requested_at` and `reason`.

### `WorkflowContinuedAsNew` {#workflowcontinuedasnew}

Written by [`continue_as_new`](./workflow-task-commands.md#continue_as_new).
Closes the run; the next run starts with its own `WorkflowStarted`.

Payload: `sequence`, `continued_to_run_id`, `continued_to_run_number`,
`workflow_link_id`, `closed_reason: "continued"` and optional
`build_transition`.

### `WorkflowTimedOut` {#workflowtimedout}

Written when the run's execution or run deadline passes: on the run's next
worker call after the deadline, by the background sweep for runs with
[timeout cleanup](../features/cancel-and-terminate.md), or when timeout cleanup ends. Closes
the run.

Payload: `failure_id`, `timeout_kind` (`execution_timeout` or
`run_timeout`), `failure_category: "timeout"`, `message`, `exception_type: "workflow_timed_out"`,
`execution_deadline_at`, `run_deadline_at` and optional `timeout_cleanup`
and `cancellation_cleanup`.

### `WorkflowTimeoutCleanupStarted` {#workflowtimeoutcleanupstarted}

Written when a run with a timeout cleanup allowance reaches its work
deadline. The run gets a cancellation request and cleanup time instead of
closing at once.

Payload: `workflow_command_id`, `timeout_kind`, `work_deadline_at`,
`cleanup_deadline_at`, `hard_deadline_at` and `detected_at`.

### `CancelRequested` {#cancelrequested}

Written when a cancelled run has nothing to clean up: no worker has picked it
up yet, or it's an activity that was started on its own. `WorkflowCancelled`
follows at once.

Payload: `workflow_command_id`, `workflow_instance_id`, `workflow_run_id`,
`command_type: "cancel"` and optional `reason`.

### `WorkflowCancelled` {#workflowcancelled}

Written when the run closes as cancelled: right after `CancelRequested`, or
when the cleanup has ended. Closes the run.

Payload: `workflow_instance_id`, `workflow_run_id`, `failure_id`,
`failure_category`, `closed_reason`, `exception_type: "workflow_cancelled"`,
`message` and optional `reason`. `closed_reason` is `cancelled`,
`cleanup_timed_out` when the time limit was over, or `cleanup_failed` when the
cleanup ended with an error. A close after a cleanup adds
`cancellation_cleanup` with `request_id`, `outcome` (`completed`,
`deadline_expired`, `failed`, `not_delivered` or `unavailable`),
`cleanup_deadline_at`, `delivery_history_event_id`, `delivery_sequence` and
`finished_at`. With the outcome `failed`, it also has `failure` with the
error's `type` and `message` and, if an activity caused it,
`activity_execution_id`, `activity_type` and `sequence`.

### `TerminateRequested` {#terminaterequested}

Written by `POST /api/workflows/{workflow_id}/terminate`, or by a parent's
`terminate` parent-close policy. `WorkflowTerminated` follows at once.

Payload: `workflow_command_id`, `workflow_instance_id`, `workflow_run_id`,
`command_type: "terminate"` and optional `reason`.

### `WorkflowTerminated` {#workflowterminated}

Written right after `TerminateRequested`. Closes the run with no cleanup.

Payload: `workflow_instance_id`, `workflow_run_id`, `failure_id`,
`failure_category`, `closed_reason: "terminated"`, `exception_type: "workflow_terminated"`,
`message` and optional `reason`.

### `ArchiveRequested` {#archiverequested}

Written by `POST /api/workflows/{workflow_id}/runs/{run_id}/archive` on a
closed run.

Payload: `workflow_command_id`, `workflow_instance_id`, `workflow_run_id`,
`command_type: "archive"`, `outcome` (`archived` or `archive_not_needed`)
and optional `reason`.

### `WorkflowArchived` {#workflowarchived}

Written after `ArchiveRequested` when the run was not already archived.

Payload: `workflow_instance_id`, `workflow_run_id`, `archive_command_id` and
optional `reason`.

### `RepairRequested` {#repairrequested}

Written by a repair request, or when a worker shuts down and its leased task
is repaired.

Payload: `workflow_command_id`, `workflow_instance_id`, `workflow_run_id`,
`command_type: "repair"`, `outcome` (`repair_dispatched` or
`repair_not_needed`), `liveness_state`, `wait_kind`, `task_id` and
`task_type`.

## Cooperative cancellation {#cooperative-cancellation}

See [Cooperative cancellation](../features/cancel-and-terminate.md).

### `CooperativeCancellationRequested` {#cooperativecancellationrequested}

Written by `POST /api/workflows/{workflow_id}/cancel`, by a parent's
cancellation or close reaching a child, by a schedule with `cancel_other`, or
when timeout cleanup starts.
Gives the run a workflow task.

Payload: `workflow_command_id`, `workflow_instance_id`, `workflow_run_id`,
`command_type: "request_cancellation"`, `cleanup_deadline_at`, optional
`reason`, and `cancellation`: the cancellation context with `schema`,
`request_id`, `root_request_id`, `root_workflow_instance_id`,
`root_workflow_run_id`, `parent_request_id`, `reason`, `requester`,
`source`, `requested_at`, `cleanup_deadline_at`, `lineage` and, for a
timeout, `cause`.

### `CooperativeCancellationDelivered` {#cooperativecancellationdelivered}

Written by `POST /api/worker/workflow-tasks/{task_id}/deliver-cancellation`,
when the worker delivers the cancellation to an awaited operation, or where the error
of a cancelled scope leaves the outermost scope (`call_kind: "cancellation_scope"`).

Payload: `workflow_command_id`, `workflow_run_id`, `sequence`, `call_kind`,
`cancellation` and optional `sequence_span`, `operation_sequence` and
`operation_sequence_span`.

### `ParentCloseCancellationRequested` {#parentclosecancellationrequested}

Written once on a closing parent that had no cancellation request of its
own, before it applies `request_cancellation` parent-close policies.

Payload: `parent_terminal_history_event_id`, `parent_terminal_event_type`
and `cancellation` with `source: "parent_close_policy"`.

### `ParentClosePolicyApplied` {#parentclosepolicyapplied}

Written on a parent that closed by completing, failing, cancellation,
termination or timeout, once for each open child whose parent-close policy
was applied. Continue-as-new applies no policy.

Payload: `child_instance_id`, `child_run_id`, `policy` and `reason`. With
`request_cancellation`, also `request_id` and `cancellation`.

### `ParentClosePolicyFailed` {#parentclosepolicyfailed}

Written instead of `ParentClosePolicyApplied` when the policy could not be
applied.

Payload: `child_instance_id`, `child_run_id`, `policy`, `reason` and
`error`. With `request_cancellation`, also `request_id`,
`request_diagnostics` and `cancellation: null`.

## Cancellation scopes {#cancellation-scopes}

See [Cancellation scope routes](./workflow-task-commands.md#cancellation-scope-routes).
Each payload's `schema` names its version.

### `CancellationScopeOpened` {#cancellationscopeopened}

Written by the `cancellation-scopes/open` route. A repeated request records
nothing.

Payload: `schema: "durable-workflow.cancellation-scope/v1"`,
`workflow_run_id`, `sequence`, `scope_id`, `parent_scope_id` (`root` by
default) and `shield_parent`.

### `ScopeCancellationRequested` {#scopecancellationrequested}

Written by
[`request_scope_cancellation`](./workflow-task-commands.md#request_scope_cancellation)
as the command's step.

Payload: `schema: "durable-workflow.scope-cancellation-request/v1"`,
`workflow_run_id`, `sequence`, `scope_id`, `request_outcome` (`accepted` or
`existing`), `request_id`, `request_history_event_id`, `reason`,
`cleanup_timeout_seconds` and, if an update's handler asked, `update_id`. An `accepted` request gives the run a workflow
task when it has none open.

### `CancellationScopeRequested` {#cancellationscoperequested}

Written for each scope a cancellation reaches: the scope a
`request_scope_cancellation` names, the unshielded scopes inside a scope
being prepared, the scopes inside the root when the run gets a cooperative
cancellation request, and the scopes reached by timeout cleanup.

Payload: `schema: "durable-workflow.cancellation-scope-request/v1"`,
`workflow_run_id`, `scope_id`, `parent_scope_id` (null for a direct request),
`request_id`, `cancellation` and, if the workflow cancelled this scope or one
around it, `cleanup_timeout_seconds`. Gives the run a workflow task with
`resume_source_kind: "cancellation_scope_request"` when it has none ready or
leased.

### `CancellationScopeRequestConflicted` {#cancellationscoperequestconflicted}

Written when a scope that already has a cancellation request inherits one
from a different root request. The first request stays in force.

Payload: `schema`, `workflow_run_id`, `scope_id`, `parent_scope_id`,
`reason: "cancellation_root_conflict"`, `accepted_cancellation` and
`incoming_cancellation`.

### `CancellationScopeDeliveryPrepared` {#cancellationscopedeliveryprepared}

Written by the `cancellation-scopes/prepare` route. It fixes the members the
delivery will cancel.

Payload: `schema: "durable-workflow.cancellation-scope-preparation/v5"`,
`workflow_run_id`, `scope_id`, `request_id`, `cancellation`, `sequence`,
`call_kind`, `sequence_span`, `operation_sequence`,
`operation_sequence_span`, `authority_deadline_at`, `cleanup_ends_at` if the
worker [asked for it](./workflow-task-commands.md#cancellation-scope-routes),
and the member lists
`activity_members`, `timer_members`, `wait_members`, `child_members` and
`descendant_members`.

### `CancellationScopeDelivered` {#cancellationscopedelivered}

Written by the `cancellation-scopes/deliver` route, after the members'
cancellation events.

Payload: the preparation's members without the member lists, with
`schema: "durable-workflow.cancellation-scope-delivery/v1"` and
`preparation_history_event_id`.

## Activities {#activities}

Activity events share an activity payload: `activity_execution_id`,
`activity_type`, `activity_class`, `sequence` and an `activity` object with
`id`, `idempotency_key`, `sequence`, `type`, `class`, `activity_type`,
`status`, `attempt_count`, `attempt_id`, `queue`, `payload_codec`,
`closed_at`, `exception`, `local_activity` and, when set, `arguments`,
`retry_policy`, `cancellation_policy`, `cancellation_scope_id`,
`worker_session`, `started_at`, `last_heartbeat_at` and the deadlines. The
group fields are added for a group member. Events from
[`record_local_activity`](./workflow-task-commands.md#record_local_activity)
also carry `execution_mode: "local"`, `local_activity: true` and
`workflow_task_id`.

### `ActivityScheduled` {#activityscheduled}

Written by
[`schedule_activity`](./workflow-task-commands.md#schedule_activity), by a
standalone activity start, and for a local activity. Creates an activity
task, not a workflow task.

Payload: the activity payload, and optional
`grouped_workflow_turn_inputs_required: true`.

### `ActivityStarted` {#activitystarted}

Written when an attempt starts: an activity poll leases it, or the
`admit` route admits it.

Payload: the activity payload with `status: "running"`, plus
`activity_attempt_id` and `attempt_number`.

### `ActivityHeartbeatRecorded` {#activityheartbeatrecorded}

Written for every accepted activity heartbeat. A refused heartbeat records
nothing.

Payload: the activity payload, `activity_attempt_id`, `attempt_number`,
`heartbeat_at`, `lease_expires_at`, `progress` (`message`, `unit`,
`current`, `total` and `details`, each optional) and `activity_attempt`
(`id`, `attempt_number`, `status`, `task_id`, `lease_owner`,
`last_heartbeat_at`, `lease_expires_at`, `started_at`).

### `ActivityRetryScheduled` {#activityretryscheduled}

Written when an attempt fails or times out and the retry policy allows
another. A retry of an ordinary activity creates a new activity task, not a
workflow task.

History holds the first ten attempts of an activity and the last. The last
`ActivityStarted` names the attempts between them in `attempts_not_recorded`
(`first`, `last`), and the event that ends the activity has the last error in
`last_failure` (`attempt`, `kind`, `type`, `message`, `at`).

Payload: the activity payload, `activity_attempt_id`, `retry_task_id`,
`retry_of_task_id`, `retry_available_at`, `retry_backoff_seconds`,
`retry_after_attempt_id`, `retry_after_attempt`, `max_attempts`,
`retry_policy`, `exception_type`, `exception_class`, `message`, `code`,
`exception` and `activity_attempt`. A timeout adds `timeout_kind`; a lost
lease adds `failure_reason`, `lease_expires_at`, `lease_owner` and
`retry_reason`.

### `ActivityCompleted` {#activitycompleted}

Written when an activity worker reports a result, or a local activity
completes. Gives the run a workflow task.

Payload: the activity payload with `status: "completed"`,
`activity_attempt_id`, `attempt_number`, `result` (envelope) and
`payload_codec: "avro"`.

### `ActivityFailed` {#activityfailed}

Written when an attempt fails and no retry follows: a non-retryable failure,
the last attempt, a result over a structural limit, or a lost lease. Gives
the run a workflow task.

Payload: the activity payload, `activity_attempt_id`, `attempt_number`,
`failure_id`, `failure_category` (`activity`, `structural_limit` or
`internal`), `non_retryable`, `exception_type`, `exception_class`,
`message`, `code` and `exception`, with optional `exception.causes`.

If the activity's worker was lost, `failure_reason` is `lease_expired` or
`worker_deregistered`, and `exception_type` is `activity_lease_expired`.
For a local activity, `exception_type` is `interrupted`.

### `ActivityTimedOut` {#activitytimedout}

Written when an activity timeout fires and no retry follows. Gives the run a
workflow task.

Payload: the activity payload, `activity_attempt_id`, `attempt_number`,
`failure_id`, `failure_category: "timeout"`, `timeout_kind`
(`schedule_to_start`, `start_to_close`, `schedule_to_close` or
`heartbeat`), `message`, `exception_type: "activity_timed_out"`, `schedule_deadline_at`,
`close_deadline_at`, `schedule_to_close_deadline_at` and
`heartbeat_deadline_at`.

### `ActivityCancelled` {#activitycancelled}

Written when an open activity is cancelled: the run is cancelled,
terminated, times out or closes itself, a cooperative cancellation is
delivered to it, a `cancel_remaining` group or
[`cancel_selection_operation`](./workflow-task-commands.md#cancel_selection_operation)
cancels it, or a cancellation scope delivery reaches it. No workflow task of
its own.

Payload: the activity payload with `status: "cancelled"`,
`activity_attempt_id`, `attempt_number`, `cancelled_at`, `activity_attempt`
and, by cause, `workflow_command_id`, `cancellation_reason` (`run_closed`
for a self-close), `cancellation_scope` or `parallel_group_cancellation`.

### `ActivityCancellationAcknowledged` {#activitycancellationacknowledged}

Written when an activity worker acknowledges a cancellation with
`POST /api/worker/activity-tasks/{task_id}/acknowledge-cancellation`, or
reports a result after the attempt was cancelled. A held cancellation
delivery that waited for it can then proceed.

Payload: `sequence`, `activity_execution_id`, `activity_attempt_id`,
`lease_owner`, `cancellation_history_event_id`, `request_id`,
`root_request_id`, `cleanup_deadline_at`, `callback_state: "stopped"`,
`evidence_source`, `acknowledged_at`, `cleanup_ends_at` and
`received_after_deadline`, which is measured against `cleanup_ends_at`.

`evidence_source` says why the wait ended:

- **The activity has stopped:** `activity_worker`, `activity_result` or `workflow_worker`.
- **Nobody confirmed the stop,** so the activity may still be running: `lease_expired`,
  `heartbeat_timeout`, `start_to_close_timeout`, `schedule_to_close_timeout` or `wait_limit`. See
  [How long the workflow waits](../features/cancel-and-terminate.md#wait-limit).

## Timers {#timers}

### `TimerScheduled` {#timerscheduled}

Written by [`start_timer`](./workflow-task-commands.md#start_timer), and for
the timeout of a signal or condition wait. Creates a timer, not a workflow
task.

Payload: `timer_id`, `sequence`, `delay_seconds`, `fire_at` and, when set,
`cancellation_scope_id`, `cancellation_cleanup` and the group fields. A wait
timeout adds `timer_kind` (`signal_timeout` or `condition_timeout`) and the
wait's identity members.

### `TimerFired` {#timerfired}

Written when a timer comes due, or at once for a wait timeout of `0`. Gives
the run a workflow task.

Payload: `timer_id`, `sequence`, `delay_seconds`, `fire_at`, `fired_at` and,
for a wait timeout, `timer_kind`, `signal_wait_id`, `signal_name` and the
wait's identity members, plus the group fields.

### `TimerCancelled` {#timercancelled}

Written when an open timer is cancelled: its wait was satisfied or got its
signal, a `cancel_remaining` group or `cancel_selection_operation` cancelled
it, the run closed or was cancelled, terminated or timed out, or a
cancellation scope delivery reached it.

Payload: `timer_id`, `sequence`, `delay_seconds`, `fire_at`, `cancelled_at`
and, when set, `timer_kind`, the wait's identity members, the group fields,
`parallel_group_cancellation` and `cancellation_scope`.

## Signals {#signals}

### `SignalReceived` {#signalreceived}

Written when the run accepts a signal: from the control plane, from
[`signal_external_workflow`](./workflow-task-commands.md#signal_external_workflow),
or carried to the next run by continue-as-new. A signal refused at
admission records nothing. Whether a workflow task follows is described in
[Signals and updates in a workflow task](./worker-protocol.md#signal-delivery-tasks).

Payload: `workflow_command_id`, `signal_id`, `workflow_instance_id`,
`workflow_run_id`, `signal_name`, `signal_wait_id`, `arguments` (envelope)
and `payload_codec`. In worker history, also the late
[`workflow_sequence`](#late-workflow-sequence).

### `SignalApplied` {#signalapplied}

Written when the Server hands out a workflow task, for each signal that arrived
before and that the run takes. See
[Signals and updates in a workflow task](./worker-protocol.md#signal-delivery-tasks).

Payload: `workflow_command_id`, `signal_id` and `signal_name`. For a signal
that an open signal wait takes, also `signal_wait_id`, `sequence` and the group
fields. The arguments are in the `SignalReceived` with the same `signal_id`.

### `SignalRejected` {#signalrejected}

Written for a signal that the workflow doesn't get. There are two cases:

- **The run closed before it applied the signal.** `rejection_reason` is
  `run_closed_before_signal_applied`, and `terminal_reason` is `completed`,
  `continued`, `failed`, `cancelled`, `terminated` or `timed_out`.
- **A worker reported that the signal doesn't fit the workflow.**
  `rejection_reason` is `invalid_signal_arguments`, and
  `withdrawn_history_sequences` lists the events that no longer count. A replay
  leaves them out.

A signal refused at admission is not recorded here.

Payload: `workflow_command_id`, `signal_id`, `signal_name`,
`signal_wait_id`, `command_sequence`, `rejection_reason`, and
`terminal_reason` or `withdrawn_history_sequences`.

### `SignalWaitOpened` {#signalwaitopened}

Written by [`open_signal_wait`](./workflow-task-commands.md#open_signal_wait).

Payload: `signal_name`, `signal_wait_id`, `sequence` and, when set,
`timeout_seconds`, `cancellation_scope_id` and the group fields.

### `SignalWaitCancelled` {#signalwaitcancelled}

Written when a cancellation scope delivery cancels an open signal wait.

Payload: `signal_name`, `signal_wait_id`, `sequence`, `timeout_seconds`,
optional `timer_id`, `cancelled_at` and `cancellation_scope`
(`schema: "durable-workflow.scoped-wait-cancellation/v1"`,
`workflow_run_id`, `scope_id`, `request_id`, `request_history_event_id`,
`preparation_history_event_id`, `cancellation`, `authority_deadline_at`).

### `ExternalSignalRequested` {#externalsignalrequested}

Written by
[`signal_external_workflow`](./workflow-task-commands.md#signal_external_workflow).

Payload: `sequence`, `target_workflow_instance_id`,
`target_workflow_run_id`, `signal_name`, `arguments` (envelope),
`payload_codec: "avro"` and `request_id`.

### `ExternalSignalDelivered` {#externalsignaldelivered}

Written in the same completion when the target accepted the signal. Gives
the sender a workflow task.

Payload: `sequence`, `target_workflow_instance_id`,
`target_workflow_run_id`, `signal_name`, `request_id`,
`outcome: "delivered"`, `target_command_id`, `target_signal_id` and
`retained`.

### `ExternalSignalFailed` {#externalsignalfailed}

Written in the same completion when the target did not accept the signal.
Gives the sender a workflow task.

Payload: the `ExternalSignalDelivered` identity members, `outcome`
(`rejected`, `target_not_found` or `target_closed`), `reason` (for example
`self_target`, `instance_not_found`, `run_not_found`, `run_not_active` or
`runtime_reserved_signal`), `message` and `target_command_id`.

### `MessageCursorAdvanced` {#messagecursoradvanced}

Written when the Server hands out a workflow task that applies signals or
updates, when a completion advances a workflow stream cursor, and when a
closing run settles a pending update.

Payload: `stream_key` (`instance:{workflow_id}` for signals and updates, the
stream name for a workflow stream), `previous_position` and `new_position`.

## Updates {#updates}

### `UpdateAccepted` {#updateaccepted}

Written when the run accepts an update, or carried to the next run by
continue-as-new. The run gets a workflow task if it has none open. The next
task that the Server hands out applies the update.

Payload: `workflow_command_id`, `update_id`, `workflow_instance_id`,
`workflow_run_id`, `update_name`, `arguments` (envelope) and optional
`request_id`.

### `UpdateRejected` {#updaterejected}

Written when an update is refused: the run is closed, the update name is
not declared, its arguments are invalid, a structural limit is reached, or
its validator rejects it.

Payload: `workflow_command_id`, `update_id`, `workflow_instance_id`,
`workflow_run_id`, `update_name`, `arguments` and optional
`validation_errors`.

### `UpdateApplied` {#updateapplied}

Written when the Server hands out a workflow task, for each update that
arrived before. See
[Signals and updates in a workflow task](./worker-protocol.md#signal-delivery-tasks).

Payload: `workflow_command_id`, `update_id`, `workflow_instance_id`,
`workflow_run_id`, `update_name`, `arguments` (envelope) and `sequence`, the
workflow step that the update comes before.

### `UpdateCompleted` {#updatecompleted}

Written by [`complete_update`](./workflow-task-commands.md#complete_update)
with `result` (envelope), by
[`fail_update`](./workflow-task-commands.md#fail_update) with the failure,
and when a run closes with an update still pending.

Payload: `workflow_command_id`, `update_id`, `workflow_instance_id`,
`workflow_run_id`, `update_name`, `sequence` and, by case, `result`, or
`failure_id`, `failure_category`, `non_retryable`, `exception_type`,
`exception_class`, `message`, `code` and `exception`. An update closed with
its run has no `sequence`, and carries `failure_category: "application"`,
`non_retryable: true` and `terminal_reason`.

## Waits and selections {#waits-and-selections}

### `ConditionWaitOpened` {#conditionwaitopened}

Written by
[`open_condition_wait`](./workflow-task-commands.md#open_condition_wait).

Payload: `condition_wait_id`, `sequence` and, when set, `condition_key`,
`condition_definition_fingerprint`, `timeout_seconds`, `cancellation_scope_id`
and the group fields.

### `ConditionWaitSatisfied` {#conditionwaitsatisfied}

Written by
[`resolve_condition_wait`](./workflow-task-commands.md#resolve_condition_wait).
The timer of the wait's time limit is cancelled.

Payload: `condition_wait_id`, `sequence`, `history_sequence`, `resolved_at`
and, when set, `condition_key`, `condition_definition_fingerprint`,
`timer_id`, `timeout_seconds` and the group fields.

- `history_sequence` is the last event of the history that the worker had when
  it decided.
- `resolved_at` is the `started_at` of its workflow task. Workflow time after
  the wait is this time.

In a history from Server 3.76.0, this event can also stand after a signal that
left the condition false. A `ConditionWaitOpened` with the same
`condition_wait_occurrence_id` follows. That wait stayed open.

### `ConditionWaitTimedOut` {#conditionwaittimedout}

The Server no longer writes this event. Server 3.76.0 wrote it for some waits
whose time limit had passed. A time limit that passes shows as `TimerFired`
with `timer_kind: "condition_timeout"`.

### `ConditionWaitCancelled` {#conditionwaitcancelled}

Written when a cancellation scope delivery or a `cancel_remaining` group
cancels an open condition wait.

Payload: the wait's identity members, `sequence`, `timeout_seconds`,
optional `timer_id`, the group fields, and `cancelled_at` with
`cancellation_scope` for a scope, or `parallel_group_cancellation`
(`schema: "durable-workflow.parallel-group-cancellation/v1"`,
`policy: "cancel_remaining"`, `failure_event_sequence`,
`failed_member_index`) for a group.

### `SelectionResolved` {#selectionresolved}

Written when the first member of a
[selection](./workflow-task-commands.md#selections) closes. Gives the run a
workflow task. If a condition wins, or a signal that the Server applies as it
hands out a task, the workflow goes on in that task.

Payload: `selection_group_id`, `selection_group_base_sequence`,
`selection_group_size`, `member_key`, `member_index`,
`member_base_sequence`, `member_size`, `operation_kind`,
`operation_identity`, `outcome` (`completed` or `failed`),
`resolution_event_id` and `resolution_event_type`.

### `SelectionCandidateReady` {#selectioncandidateready}

The Server no longer writes this event. Server 3.76.0 wrote it when a child or
a timer closed while the selection's other member, a condition wait, was still
open.

### `SelectionOperationCancelled` {#selectionoperationcancelled}

Written by
[`cancel_selection_operation`](./workflow-task-commands.md#cancel_selection_operation),
after the loser's `ActivityCancelled` or `TimerCancelled`.

Payload: `selection_group_id`, `member_key`, `member_index`,
`member_base_sequence`, `member_size: 1`, `operation_kind`,
`operation_identity` and `cancelled_at`.

## Child workflows {#child-workflows}

Child events in the parent share `sequence`, `workflow_link_id`,
`child_call_id`, `child_workflow_instance_id`, `child_workflow_run_id`,
`child_workflow_class`, `child_workflow_type` and the group fields.

### `ChildWorkflowScheduled` {#childworkflowscheduled}

Written by
[`start_child_workflow`](./workflow-task-commands.md#start_child_workflow).

Payload: the shared child members, `parent_close_policy`,
`cancellation_policy`, `retry_policy`, `timeout_policy` and, when set,
`cancellation_scope_id` and `requested_child_id`.

### `ChildRunStarted` {#childrunstarted}

Written when a child run starts: with `ChildWorkflowScheduled`, when a
failed child is retried, and when a child continues as new. A child started
with `await: "started"` gives the parent a workflow task.

Payload: the shared child members, `child_run_number`, `parent_close_policy`
and, when set, `timeout_policy`, `execution_timeout_seconds`,
`run_timeout_seconds`, `execution_deadline_at`, `run_deadline_at`,
`retry_backoff_seconds`, `retry_attempt` and
`retry_of_child_workflow_run_id`.

### `ChildWorkflowAwaited` {#childworkflowawaited}

Written when a completion carries `selection_handle` for a child selection
member.

Payload: `selection_handle`.

### `ChildRunCompleted` {#childruncompleted}

Written in the parent when a child run completes. Gives the parent a
workflow task.

Payload: the shared child members, `child_run_number`, `child_status`,
`closed_reason`, `closed_at`, `output` and `result` (both envelopes) and
`payload_codec: "avro"`.

### `ChildRunFailed` {#childrunfailed}

Written in the parent when a child run fails or times out and its retry
policy allows no retry. Gives the parent a workflow task.

Payload: the shared child members, `child_run_number`, `child_status`,
`closed_reason` (`timed_out` for a timeout), `closed_at`, `failure_id`,
`failure_category`, `exception_class`, `message` and, when set,
`non_retryable`, `exception_type` and `exception`.

### `ChildRunCancelled` {#childruncancelled}

Written in the parent when a child run is cancelled. Gives the parent a
workflow task.

Payload: as `ChildRunFailed`.
`closed_reason` is the child's own, for example `cleanup_failed`.

### `ChildRunTerminated` {#childrunterminated}

Written in the parent when a child run is terminated. Gives the parent a
workflow task.

Payload: as `ChildRunFailed`.

### `ChildCancellationRequested` {#childcancellationrequested}

Written in the parent when a cancellation is passed to a child: by the
`deliver-cancellation` route, by a `cancel_remaining` group, or by a
cancellation scope delivery.

Payload: `sequence`, `policy`, `parent_request_id`, `root_request_id`,
`cleanup_deadline_at`, `child_workflow_instance_id`,
`child_workflow_run_id`, `child_request_id`, `child_root_request_id`,
`child_cleanup_deadline_at`, `request_outcome` (`accepted`, `abandoned` or
`already_terminal`), `rejection_reason` and, by cause,
`parallel_group_cancellation` or `cancellation_scope`.

### `ChildCancellationResolved` {#childcancellationresolved}

Written instead of `ChildCancellationRequested` when the child had already
closed.

Payload: the `ChildCancellationRequested` request members, `child_status`
(`completed`, `failed`, `cancelled` or `terminated`),
`child_terminal_history_event_id`, `child_terminal_event_type`, `reason`
and, for a scope, `cancellation_scope`.

## Service operations {#service-operations}

See [Service operations](./service-operations.md). Service call payloads
share `sequence`, `service_call_id`, `workflow_instance_id`,
`workflow_run_id`, `caller_workflow_instance_id`, `caller_workflow_run_id`,
`caller_sdk_language`, `endpoint_name`, `service_name`, `operation_name`,
`service_sdk_language`, `request_payload`, `response_payload`,
`payload_codec: "avro"`, `operation_mode`, `wait_for`, `status`, `outcome`,
`resolved_binding_kind`, `resolved_target_reference`, the
`linked_workflow_*` members, `service_call` and
`response_or_failure_surface`. A closing event carries the same `sequence`
as the call's `ServiceCallStarted`.

### `ServiceCallStarted` {#servicecallstarted}

Written by
[`start_service_operation`](./workflow-task-commands.md#start_service_operation)
when the call is admitted.

### `ServiceCallCompleted` {#servicecallcompleted}

Written in the caller run when the call completes. Gives the caller a
workflow task.

### `ServiceCallFailed` {#servicecallfailed}

Written when the call is refused at admission, or in the caller run when it
fails later. A later failure gives the caller a workflow task. Adds
`exception_type`, `exception_class`, `message`, `code` and `exception`.

### `ServiceCallCancelled` {#servicecallcancelled}

Written in the caller run when the call is cancelled. Gives the caller a
workflow task. Adds the same failure members as `ServiceCallFailed`.

## Markers and metadata {#markers-and-metadata}

### `SideEffectRecorded` {#sideeffectrecorded}

Written by
[`record_side_effect`](./workflow-task-commands.md#record_side_effect).

Payload: `sequence` and `result` (envelope).

### `VersionMarkerRecorded` {#versionmarkerrecorded}

Written by
[`record_version_marker`](./workflow-task-commands.md#record_version_marker).

Payload: `sequence`, `change_id`, `version`, `min_supported`,
`max_supported` and, for a staged patch, `staged_workflow_patch: true`.

### `SearchAttributesUpserted` {#searchattributesupserted}

Written by
[`upsert_search_attributes`](./workflow-task-commands.md#upsert_search_attributes).

Payload: `sequence`, `attributes`, `attribute_types` and `merged`. An empty
object is written as `[]`.

### `MemoUpserted` {#memoupserted}

Written by [`upsert_memo`](./workflow-task-commands.md#upsert_memo).

Payload: `sequence`, `entries` and `merged`.

### `SdkBehaviorFlagsActivated` {#sdkbehaviorflagsactivated}

Written when a completion's `sdk_behavior_flags` adds flags the run did not
have. See [SDK behavior flags](./server-api-reference.md#sdk-behavior-flags).

Payload: `schema_version: 1`, `turn_sequence`,
`effective_history_sequence` and `added_sdk_behavior_flags`.

### `FailureHandled` {#failurehandled}

Native Server never writes this event. It appears only in history imported
from the PHP package, where it marks a failure that workflow code caught.
Replayers should accept it and skip it.

## Schedules {#schedules}

These events are in schedule history, not run history, except
`ScheduleTriggered`. Each payload also carries `schedule`, a snapshot with
`id`, `schedule_id`, `status`, `overlap_policy`, `fires_count`,
`skipped_trigger_count` and, when set, `namespace`, `next_fire_at`,
`last_fired_at`, `paused_at`, `deleted_at`, `last_skipped_at`,
`last_skip_reason`, `latest_workflow_instance_id` and `note`. A change made
through the API adds `command_context`.

### `ScheduleCreated` {#schedulecreated}

Written when a schedule is created. Payload: `spec`, `action`,
`overlap_policy` and `next_fire_at`.

### `ScheduleUpdated` {#scheduleupdated}

Written when a schedule changes. Payload: `changed_fields`, `spec`,
`action`, `overlap_policy` and `next_fire_at`.

### `SchedulePaused` {#schedulepaused}

Written when a schedule is paused. Payload: `paused_at` and optional
`reason`.

### `ScheduleResumed` {#scheduleresumed}

Written when a schedule is resumed. Payload: `next_fire_at`.

### `ScheduleDeleted` {#scheduledeleted}

Written when a schedule is deleted, or when it runs out of runs. Payload:
`reason` (`deleted` or `max_runs_exhausted`) and `deleted_at`.

### `ScheduleTriggered` {#scheduletriggered}

Written when a schedule fires. In schedule history, the payload has
`workflow_instance_id`, `workflow_run_id`, `outcome`,
`effective_overlap_policy`, `trigger_number` and optional
`occurrence_time`. The started run's history also gets one, with
`schedule_id`, `schedule_ulid`, `overlap_policy`, `trigger_number` and
optional `cron_expression`, `timezone` and `occurrence_time`, and keeps it
across continue-as-new.

### `ScheduleTriggerSkipped` {#scheduletriggerskipped}

Written when the overlap policy skips a fire. Payload: `reason`,
`skipped_trigger_count` and `last_skipped_at`.

## Imported history {#imported-history}

Runs imported from the PHP package can also hold `ActivityOutcomeRejected`
and `ServiceOperationScheduled`. Native Server keeps them as imported and
never writes them itself.

## Related pages {#related-pages}

- [Workflow task commands](./workflow-task-commands.md): the commands that
  record these events.
- [Worker Protocol](./worker-protocol.md): polling, history pages and the
  resume context on each task.
- [Worker protocol OpenAPI](/platform-protocol-specs/worker-protocol-api.openapi.yaml)
  and [control-plane OpenAPI](/platform-protocol-specs/control-plane-api.openapi.yaml):
  the event envelope schemas.
