---
sidebar_position: 6
title: Workflow task commands
description: Every command a worker can send when it completes a workflow task on Native Server, with each field, its type, the refusals and the history it records.
tags:
  - worker-protocol
  - external-workers
  - polyglot
keywords:
  - workflow task commands
  - worker protocol command reference
  - parallel group metadata
  - selection member fields
---

# Workflow task commands {#workflow-task-commands}

A worker completes a workflow task with
`POST /api/worker/workflow-tasks/{task_id}/complete` and a list of commands.
This page describes every command Native Server accepts, field by field: what
each one records in history, what it creates and when it is refused. The
[Worker Protocol](./worker-protocol.md) page covers polling, leases and the
completion receipt. The [history event reference](./history-events.md)
describes each event these commands record.

The running Server lists the commands it accepts in
`server_capabilities.supported_workflow_task_commands`. Send only commands
from that list.

## How the Server reads a completion {#how-the-server-reads-a-completion}

Native Server checks the whole completion before it changes anything. A
refused completion records nothing, and the task stays leased to the worker,
which reports the failed task through the `fail` route.

Finished local activities are kept, so that none runs again: if a `409` or
`422` refuses a command, the Server records the commands up to the last
finished local activity before it. That ends the claim. The task is offered
again at once, and any further request for the old claim gets a `409` and
records nothing.

If a `422` names only fields of `commands`, no repeat can make them valid. The
Server then [marks the run as blocked](../monitoring.md#invalid-step) with the text of the
refusal, and the next try comes after a growing pause.

1. **Field rules.** The Server checks the top-level fields and each command's
   field types and bounds. A failure is `422` with
   `reason: "validation_failed"` and an `errors` object keyed by field, for
   example `commands.0.delay_seconds`. Integer fields also accept a string of
   digits, such as `"7"`.
2. **Field scope.** A field that belongs to another command is refused with
   `422`, for example `timeout_seconds` on `schedule_activity` or
   `retry_policy` on `start_timer`. The message names the command that takes
   it.
3. **Payloads.** Each payload field must hold one complete Avro value, as a
   `{"codec": "avro", "blob": "<base64>"}` envelope with no other members, or
   where noted as the bare base64 blob. A codec other than `avro` is
   `422 unsupported_payload_codec`. An empty or oversized blob (over 2 MiB) is
   `422 invalid_payload_envelope`. A verified
   [external payload reference](./server-api-reference.md#external-payload-reference-envelope)
   may stand in for a large payload.
4. **Each command.** An unknown `type` is `422 unsupported_workflow_command`.
   Each command then runs its own checks, described below. A member a command
   does not take is ignored, apart from the members each section names as
   refused with `422 unsupported_request_field`.
5. **The batch.** At most one terminal command (`complete_workflow`,
   `fail_workflow` or `continue_as_new`) may appear, anywhere in the list.
   Two are `409 invalid_commands`. The Server applies the other commands in
   list order and the terminal command last.

The cleanup of a cancelled run may carry every command. `continue_as_new`
closes the run as `cancelled` there and starts no new run.

A cancellation can also be requested while a worker runs a task without
knowing of it. If the completion then carries a step that the cancellation
should reach first, such as a parallel group, a child workflow or a wait that
stays open, the Server ends the claim. The answer is `409 task_not_leased`
with `refused_reason: "cancellation_requested"`, and the task is offered again
at once with the cancellation. The worker drops the task and reports no
failure for it. See
[cooperative cancellation](../features/cancel-and-terminate.md).

### Step sequences {#step-sequences}

Most commands record a step, and each step takes the run's next step
sequence in list order: activities, timers, children, waits, side effects,
version markers, search attribute and memo upserts, external signals, scope
cancellation requests and service calls. Replay matches each step to history by
its sequence, recorded as `sequence` on the step's event.
`resolve_condition_wait`, `cancel_selection_operation`, `complete_update` and
`fail_update` take no sequence.

### Top-level fields {#top-level-fields}

| Field | Type | Required | Meaning |
| --- | --- | --- | --- |
| `lease_owner` | string | yes | The lease owner from the poll or claim. |
| `workflow_task_attempt` | integer ≥ 1 | yes | The attempt from the poll or claim. |
| `registration_token` | string | when registration returned one | See [Lease Registration Token](./worker-protocol.md#lease-registration-token). |
| `commands` | array | yes | At least one command, except as noted below. |
| `sticky_cache` | object | no | `worker_id`, `workflow_id`, `run_id`, `build_id`, `ttl_seconds` (1 to 3600) and optional `history_last_sequence` and `metrics` (`hit`, `miss`, `eviction`, `forced_cold_replay`). Needs the `sticky_execution` capability. |
| `continuation_tail` | object | no | `{"version": 1}` asks for the history tail with the receipt. Needs `sticky_cache.history_last_sequence`. |
| `selection_handle` | object | no | The await state of a child or child-group selection member. See [Selections](#selections). |
| `activity_poll`, `workflow_poll` | object | no | A poll carried on the completion. Their capabilities are `workflow_task_completion_activity_poll` and `workflow_task_completion_workflow_poll`. |
| `message_stream_cursors`, `message_stream_waits` | array | no | Message stream cursor advances and waits. |
| `sdk_behavior_flags` | array of strings | no | New [SDK behavior flags](./server-api-reference.md#sdk-behavior-flags) to activate. |

`commands` may be empty only when the body carries `sdk_behavior_flags`.
Otherwise an empty list is refused with `422`. A turn with nothing to record
ends with a
[waiting-for-history failure](./worker-protocol.md#completion-heartbeat-and-fail-requests)
instead.

Sending the same body again returns the first receipt with `recorded: false`
and `reason: "already_completed"`, and records nothing.

## Command summary {#command-summary}

| Command | Terminal | Records |
| --- | --- | --- |
| [`schedule_activity`](#schedule_activity) | no | `ActivityScheduled`, and an activity task |
| [`start_timer`](#start_timer) | no | `TimerScheduled`, and a timer |
| [`start_child_workflow`](#start_child_workflow) | no | `ChildWorkflowScheduled` and `ChildRunStarted`, and the child run |
| [`open_signal_wait`](#open_signal_wait) | no | `SignalWaitOpened`, and its timeout timer |
| [`open_condition_wait`](#open_condition_wait) | no | `ConditionWaitOpened`, and its timeout timer |
| [`resolve_condition_wait`](#resolve_condition_wait) | no | `ConditionWaitSatisfied`, and `SelectionResolved` for a selection |
| [`cancel_selection_operation`](#cancel_selection_operation) | no | `ActivityCancelled` or `TimerCancelled`, then `SelectionOperationCancelled` |
| [`complete_update`](#complete_update) | no | `UpdateCompleted` with the result |
| [`fail_update`](#fail_update) | no | `UpdateCompleted` with the failure |
| [`record_side_effect`](#record_side_effect) | no | `SideEffectRecorded` |
| [`record_version_marker`](#record_version_marker) | no | `VersionMarkerRecorded` |
| [`record_local_activity`](#record_local_activity) | no | The local activity's `Activity*` events |
| [`upsert_search_attributes`](#upsert_search_attributes) | no | `SearchAttributesUpserted` |
| [`upsert_memo`](#upsert_memo) | no | `MemoUpserted` |
| [`signal_external_workflow`](#signal_external_workflow) | no | `ExternalSignalRequested`, then `ExternalSignalDelivered` or `ExternalSignalFailed` |
| [`request_scope_cancellation`](#request_scope_cancellation) | no | `ScopeCancellationRequested` and `CancellationScopeRequested` |
| [`start_service_operation`](#start_service_operation) | no | `ServiceCallStarted` or `ServiceCallFailed` |
| [`complete_workflow`](#complete_workflow) | yes | `WorkflowCompleted` |
| [`fail_workflow`](#fail_workflow) | yes | `WorkflowFailed` |
| [`continue_as_new`](#continue_as_new) | yes | `WorkflowContinuedAsNew`, and the next run |

## Commands {#commands}

### `schedule_activity` {#schedule_activity}

Schedules an activity. The Server records `ActivityScheduled` and creates the
activity's first task on its queue.

| Field | Type | Required | Meaning |
| --- | --- | --- | --- |
| `activity_type` | string, up to 191 characters | yes | The activity type workers advertise. |
| `arguments` | payload envelope or bare blob | yes | The activity's argument list. |
| `queue` | string, up to 255 characters | no | Task queue. Defaults to the worker session's queue, then the run's queue. |
| `connection` | string, up to 255 characters | no | Connection name. Defaults to the worker session's. |
| `retry_policy` | object | no | `max_attempts` (integer ≥ 1, counts the first attempt, no limit when missing or `null`), `backoff_seconds` (up to 1000 integers ≥ 0, default 1, 2, 4 and so on up to 100) and `non_retryable_error_types` (up to 1000 strings of 1 to 255 characters). Other members are ignored. A bad policy is `422 invalid_activity_retry_policy`. |
| `start_to_close_timeout` | integer seconds ≥ 1 | no | Limit for one attempt. |
| `schedule_to_start_timeout` | integer seconds ≥ 1 | no | Limit for the queue wait before an attempt starts. |
| `schedule_to_close_timeout` | integer seconds ≥ 1 | no | Limit for the whole execution, retries included. |
| `heartbeat_timeout` | integer seconds ≥ 1 | no | Longest gap between heartbeats. |
| `worker_session` | object | no | Pins attempts to a worker session: `session_id`, `connection`, `queue`, `requirements`, `lease_seconds`, `ttl_seconds`, `max_concurrent_activities`, `create_if_missing`, `allow_reacquire_after_failure`. See [Worker sessions](../features/worker-sessions.md). |
| `cancellation_policy` | `try_cancel`, `wait_cancellation_completed` or `abandon` | no | How an awaiting workflow handles the activity's cancellation. Needs a claim from a cooperative worker; otherwise `409 activity_cancellation_policy_not_supported`. `abandon` also needs `schedule_to_close_timeout`. |
| `cancellation_scope_id` | string | no | See [Cancellation scope membership](#cancellation-scope-membership). |
| group and selection fields | | no | See [Parallel groups](#parallel-groups) and [Selections](#selections). |

The timeouts must nest: `heartbeat_timeout` ≤ `start_to_close_timeout` ≤
`schedule_to_close_timeout`, and `schedule_to_start_timeout` ≤
`schedule_to_close_timeout`. A timeout that is not a positive integer is
`422 invalid_activity_timeout`. `payload_codec` is refused with
`422 unsupported_request_field`, and `input` with a `422` that names
`arguments`. Too many pending activities in the run is
`409 structural_limit_exceeded`.

### `start_timer` {#start_timer}

Starts a durable timer. The Server records `TimerScheduled` with the timer's
`timer_id` and `fire_at`. When the timer fires, it records `TimerFired` and
creates a workflow task.

| Field | Type | Required | Meaning |
| --- | --- | --- | --- |
| `delay_seconds` | integer ≥ 0 | yes | Delay. Inside a selection it must be at least 1. |
| `cancellation_scope_id` | string | no | See [Cancellation scope membership](#cancellation-scope-membership). |
| `cancellation_cleanup` | object | with a shielded scoped timer | `scope_id`, `request_id` and `delivery_history_event_id`: the scope request and delivery the cleanup timer belongs to. Allowed only with `cancellation_scope_id`. A timer that would fire after the cleanup deadline is refused. |
| group and selection fields | | no | See [Parallel groups](#parallel-groups) and [Selections](#selections). |

A delay that is negative, or too large to compute a fire time from, is
`422 invalid_timer_delay`. `cancellation_cleanup` without
`cancellation_scope_id` is `422 unsupported_request_field`. Too many pending
timers is `409 structural_limit_exceeded`.

### `start_child_workflow` {#start_child_workflow}

Starts a child workflow run. The Server records `ChildWorkflowScheduled` and
`ChildRunStarted` in the parent, `WorkflowStarted` in the child, and creates
the child's first workflow task.

| Field | Type | Required | Meaning |
| --- | --- | --- | --- |
| `workflow_type` | string, up to 191 characters | yes | The child's workflow type. |
| `arguments` | payload envelope or bare blob | yes | The child's argument list. |
| `workflow_id` | URL-safe string, up to 128 characters | no | The child's workflow ID. One already in use is `409 child_workflow_id_unavailable`. |
| `queue` | string, up to 191 characters | no | The child's task queue. Defaults to the parent's. |
| `payload_codec` | `avro` | no | Any other value is `422 invalid_child_payload_codec`. |
| `parent_close_policy` | `abandon`, `request_cancellation` or `terminate` | no | What happens to the child when the parent closes. Default `abandon`. |
| `cancellation_policy` | `try_cancel`, `wait_cancellation_completed` or `abandon` | no | How the parent's cancellation reaches the child. Default `abandon`. The SDKs send `try_cancel` if the program names no policy. |
| `retry_policy` | object | no | The same shape as on `schedule_activity`. Retries follow a failed child run. |
| `execution_timeout_seconds` | integer ≥ 1 | no | Limit for the child's whole execution. |
| `run_timeout_seconds` | integer ≥ 1 | no | Limit for one child run. Must not exceed `execution_timeout_seconds`. |
| `timeout_cleanup_seconds` | integer ≥ 1 | no | The child's own [timeout cleanup](../features/cancel-and-terminate.md) allowance. |
| `await` | `result` or `started` | no | `result`, the default, gives the parent its next turn when the child resolves. `started` gives it a turn as soon as the start commits. |
| `cancellation_scope_id` | string | no | See [Cancellation scope membership](#cancellation-scope-membership). |
| group and selection fields | | no | See [Parallel groups](#parallel-groups) and [Selections](#selections). |

`parent_close_policy: "request_cancellation"`, or a `cancellation_policy`
other than `abandon`, needs a claim from a cooperative worker; otherwise `409 child_cancellation_policy_not_supported`. A bad
`queue` or `workflow_type` is `422 unsupported_child_options`, a bad timeout
`422 invalid_child_timeout`, and `await: "started"` inside a parallel group
`422 development_parallel_group_unqualified`. `connection` is refused with
`422 unsupported_request_field`. Too many pending children is
`409 structural_limit_exceeded`.

### `open_signal_wait` {#open_signal_wait}

Waits for a named signal. The Server records `SignalWaitOpened` with a
`signal_wait_id`. With a timeout, it also records `TimerScheduled` with
`timer_kind: "signal_timeout"`. A signal of that name then creates a workflow
task; see [Signals and updates in a workflow task](./worker-protocol.md#signal-delivery-tasks).

| Field | Type | Required | Meaning |
| --- | --- | --- | --- |
| `signal_name` | string, up to 191 characters | yes | The signal to wait for. |
| `timeout_seconds` | integer ≥ 0 | no | Timeout. `0` fires at once: `TimerFired` is recorded in the same completion and a workflow task follows. Inside a selection it must be at least 1. |
| `cancellation_scope_id` | string | no | See [Cancellation scope membership](#cancellation-scope-membership). |
| selection fields | | no | A signal wait can be a selection member, not a parallel-group member. See [Selections](#selections). |

If the run already holds a received, unapplied signal of that name, the wait
takes that signal's wait identity, so it resolves with that signal, and no
timeout timer is scheduled. A bad timeout is `422 invalid_signal_timeout`.

A signal that is already applied doesn't resolve a new wait. Before a worker
sends this command, it has to check whether the workflow already has the
signal; see
[Check for a signal before you open a wait](./worker-protocol.md#signal-before-wait).

### `open_condition_wait` {#open_condition_wait}

Waits until workflow code finds its condition true, optionally with a time
limit. The Server records `ConditionWaitOpened` with a `condition_wait_id`
and, with a limit, `TimerScheduled` with `timer_kind: "condition_timeout"`.

| Field | Type | Required | Meaning |
| --- | --- | --- | --- |
| `condition_key` | string, up to 191 characters | no | A stable label for the condition. |
| `condition_definition_fingerprint` | string, up to 191 characters | no | A fingerprint of the predicate's definition. |
| `timeout_seconds` | integer ≥ 0 | no | Time limit. Nothing restarts it. Inside a selection it must be at least 1. |
| `cancellation_scope_id` | string | no | See [Cancellation scope membership](#cancellation-scope-membership). |
| group and selection fields | | no | See [Parallel groups](#parallel-groups) and [Selections](#selections). |

A wait opens once and ends once. In every workflow task, the worker first runs
the handlers of the signals and updates in the history, and then evaluates each
condition that is still open:

- **True:** it sends [`resolve_condition_wait`](#resolve_condition_wait).
- **False:** it sends nothing. The wait stays open, with its time limit.

If the condition is already true when the workflow comes to it, the worker
opens the wait and resolves it in the same completion.

What is recorded first ends the wait: its condition (`ConditionWaitSatisfied`),
its time limit (`TimerFired` with `timer_kind: "condition_timeout"`), another
member of its selection (`SelectionResolved`) or a cancellation. A signal or an
update that arrived before the time limit is evaluated first. A bad limit is
`422 invalid_condition_timeout`.

### `resolve_condition_wait` {#resolve_condition_wait}

Ends an open condition wait whose condition is true. It takes no step sequence
of its own.

| Field | Type | Required | Meaning |
| --- | --- | --- | --- |
| `sequence` | integer ≥ 1 | yes | The `sequence` of the wait's `ConditionWaitOpened`. A wait that the same completion opens is named by the sequence it gets. |

The Server records `ConditionWaitSatisfied`, cancels the time limit and decides
the wait's selection, if it has one. The workflow goes on in the same task, and
its next steps follow in the same completion. The Server creates no task for
the end of a condition.

If several conditions of a selection are true, name the first one in member
order. If one of them is true when the selection begins, open and resolve only
that condition, without the selection fields. No other member starts then.

| Refusal | Meaning |
| --- | --- |
| `409 condition_wait_ended` | The wait ended after the worker claimed the task. Nothing is recorded, and the task is offered again with the new history. |
| `409 condition_wait_not_open` | The wait wasn't open in the worker's history, or the completion names it twice. |
| `422 invalid_condition_wait_sequence` | The command names no sequence. |

### `cancel_selection_operation` {#cancel_selection_operation}

Cancels the losing activity or timer of a two-member selection after the
other member won. It takes no step sequence. Every field except
`operation_identity` is required.

| Field | Type | Meaning |
| --- | --- | --- |
| `selection_group_id` | `select-calls:<base>:<size>` | The selection. |
| `member_key` | non-empty string or integer ≥ 0 | The losing member's key. |
| `member_index` | `0` or `1` | The losing member. |
| `member_base_sequence` | integer | The selection's first sequence for member 0, its last for member 1. |
| `member_size` | `1` | |
| `operation_kind` | `activity` or `timer` | The loser's kind. |
| `operation_identity` | string | The loser's activity execution ID or timer ID. Leave it out if the same completion starts the loser. |

The Server requires a recorded `SelectionResolved` whose winner is the other
member, and a loser whose kind the winner can cancel: a timer loses to an
activity, a child, a group of children or a condition wait, and an activity
loses to a timer. Otherwise the command is
`409 selection_cancellation_member_mismatch`. A bad shape is
`422 invalid_selection_cancellation`. A loser still open is cancelled with
`ActivityCancelled` or `TimerCancelled`, then
`SelectionOperationCancelled` is recorded. A loser that already closed keeps
its outcome, and nothing is recorded.

### `complete_update` {#complete_update}

Answers an update that is applied and still open. The Server records
`UpdateCompleted` with the result. A caller waiting with
`wait_for: "completed"` gets the result.

| Field | Type | Required | Meaning |
| --- | --- | --- | --- |
| `update_id` | string, up to 255 characters | yes | The `update_id` of the `UpdateApplied` event. |
| `result` | payload envelope or bare blob | yes | The handler's result. A protected update needs a protected result (`422 protected_update_result_required`). |

A completion answers every open update, before its other commands and in the
order of the updates. The workflow then goes on in the same completion. If a
handler cancels a scope, `request_scope_cancellation` stands directly before
that update's answer and names it in `update_id`, and the completion ends with the answers.

| Refusal | Meaning |
| --- | --- |
| `409 update_not_answered` | An applied update has no answer. Only a completion with `fail_workflow` may leave one open. |
| `409 invalid_commands` | The update isn't applied and open, or the completion answers it twice. |

Neither records anything, and the worker keeps its task. `payload_codec` is
refused with `422 unsupported_request_field`.

### `fail_update` {#fail_update}

Fails an update that is applied and still open. The Server records
`UpdateCompleted` with the failure fields; there is no separate failure
event.

| Field | Type | Required | Meaning |
| --- | --- | --- | --- |
| `update_id` | string | yes | The `update_id` of the `UpdateApplied` event. |
| `message` | string | yes | The failure message. |
| `exception_class` | string, up to 255 characters | no | The class your code raised. |
| `exception_type` | string, up to 255 characters | no | A language-neutral failure type. |
| `non_retryable` | boolean | no | |

A bad shape is `422 invalid_update_failure`. The `409` refusals of
`complete_update` apply too.

### `record_side_effect` {#record_side_effect}

Records a value workflow code computed once, so replay returns it. The Server
records `SideEffectRecorded` with `result`.

| Field | Type | Required | Meaning |
| --- | --- | --- | --- |
| `result` | payload envelope or bare blob | yes | The value. |
| `payload_codec` | `avro` | no | |
| `workflow_stream` | object | no | A [workflow stream](./workflow-streams.md) directive that commits with the side effect. |

A `workflow_stream` directive has `operation` (`append`, `close` or `error`),
`stream_name`, `command_identity`, `command_ordinal` and, by operation,
`items` (up to 100, each with `payload` or `payload_reference`,
`payload_codec`, `idempotency_key`, `item_type` and `content_type`),
`max_pending_items` (1 to 10,000), `error_reason` and `retention_seconds`
(1 to 2,592,000). Its refusals are `422 invalid_workflow_stream_command`,
`429 stream_full`, `409 stream_closed`, `409 stream_errored` and
`404 stream_not_found`.

### `record_version_marker` {#record_version_marker}

Records a versioning decision for a change. The Server records
`VersionMarkerRecorded`.

| Field | Type | Required | Meaning |
| --- | --- | --- | --- |
| `change_id` | non-empty string | yes | The change. |
| `version` | integer | yes | The chosen version. |
| `min_supported` | integer | yes | The oldest version the code supports. |
| `max_supported` | integer | yes | The newest version the code supports. |

A version outside `min_supported` to `max_supported`, or a minimum above the
maximum, is `409 invalid_commands`. A field that belongs to another command
is refused. A marker for a
[staged patch](../features/versioning.md#staged-patches) can also be refused with
`409 staged_workflow_patch_already_recorded`,
`staged_workflow_patch_unready` or `staged_workflow_patch_marker_mismatch`.

### `record_local_activity` {#record_local_activity}

Reports a local activity the worker ran inside this workflow task, with every
attempt. The Server records the activity's whole lifecycle in one batch:
`ActivityScheduled`, then for each attempt `ActivityStarted`, its
`ActivityHeartbeatRecorded` events and, between attempts,
`ActivityRetryScheduled`, then `ActivityCompleted`, `ActivityFailed`,
`ActivityTimedOut` or `ActivityCancelled`. Each carries
`execution_mode: "local"`. No activity task is created.

It needs a registration whose `capability_manifest` lists
`local_activities` with `supported: true`. The Server's
`server_capabilities.local_activities` describes the accepted shape and its
limits.

| Field | Type | Required | Meaning |
| --- | --- | --- | --- |
| `activity_type` | string | yes | The activity type. |
| `outcome` | `completed`, `failed`, `timed_out` or `cancelled` | yes | The final outcome. |
| `attempts` | array of 1 to 100 attempt reports | yes | Contiguous `attempt_number` from 1. The last attempt's outcome matches `outcome`; earlier ones are `failed` or `timed_out`. |
| `arguments` | payload envelope or bare blob | no | The argument list. |
| `result` | payload envelope or bare blob | with `completed` | The result. |
| `message` | string | unless `completed` | The failure message. |
| `exception_type` | string, up to 255 characters | no | |
| `non_retryable` | boolean | no, not with `completed` | |
| `timeout_kind` | `start_to_close`, `schedule_to_close` or `heartbeat` | with `timed_out` | |
| `failure_details` | Avro envelope | no, only with `failed` | Inline failure details, recorded under `exception.details`. |
| `retry_policy`, `start_to_close_timeout`, `schedule_to_close_timeout`, `heartbeat_timeout` | as on `schedule_activity` | no | `max_attempts` bounds `attempts`; it defaults to 1. |
| `payload_codec` | `avro` | no | |
| `execution_mode` | `local` | no | |
| `cancellation_scope_id` | string | no | See [Cancellation scope membership](#cancellation-scope-membership). |

An attempt report has `attempt_number` and `outcome`, and optional
`attempt_id`, `duration_ms`, `message`, `exception_type`, `non_retryable`,
`timeout_kind`, `retry_reason` (`failure`, `timeout` or `cold_replay`),
`backoff_seconds` and `heartbeats` (each with `details` and `elapsed_ms`; at
most 1000 in all). An unknown member inside an attempt,
heartbeat or retry policy is refused. Parallel-group fields are refused. A
missing capability is `409 worker_capability_not_supported`.

### `upsert_search_attributes` {#upsert_search_attributes}

Sets or removes indexed search attributes on the run. The Server records
`SearchAttributesUpserted` with the change and the `merged` result.

| Field | Type | Required | Meaning |
| --- | --- | --- | --- |
| `attributes` | object | yes | Key to value. A `null` value removes the key. Keys start with a letter and hold letters, digits and `_`. |
| `attribute_types` | object | no | Key to `string`, `keyword`, `keyword_list`, `int`, `float`, `bool` or `datetime`. Each key must also be in `attributes`. |

A run holds at most 100 attributes and 65,536 bytes of them. The worker's
registration must list the `typed_search_attributes` capability; otherwise
`409 workflow_metadata_capability_not_advertised`. A value that does not
match its type is `422 invalid_commands`.

### `upsert_memo` {#upsert_memo}

Sets or removes non-indexed memo entries. The Server records `MemoUpserted`
with the change and the `merged` memo. Native Server advertises the command,
and `server_capabilities.workflow_memo_updates` with its limits, only where
memo updates are available; elsewhere it is `409
workflow_memo_updates_unavailable`.

| Field | Type | Required | Meaning |
| --- | --- | --- | --- |
| `entries` | Avro envelope | yes | A non-empty map of key to value. A `null` value removes the key. Keys match `^(?!-?[0-9]+$)[A-Za-z0-9_.:-]{1,64}$`. A bare blob is refused. |

It needs the worker capability `memo_upserts`. A memo holds
at most 100 keys, 10,240 bytes per value and 65,536 bytes in all. The
refusals are `422 workflow_memo_validation_failed` and
`422 structural_limit_exceeded` with `limit_kind: "memo_size"`.

### `signal_external_workflow` {#signal_external_workflow}

Signals another workflow in the same namespace. The Server admits the signal
on the target in the same transaction, records `ExternalSignalRequested`
and then `ExternalSignalDelivered` or `ExternalSignalFailed`, and gives the
sender a turn to read the outcome. See
[Signal another workflow](../features/signals.md#signal-another-workflow).

| Field | Type | Required | Meaning |
| --- | --- | --- | --- |
| `workflow_id` | string, up to 191 characters | yes | The target workflow. |
| `run_id` | string, up to 191 characters | no | A specific target run. |
| `signal_name` | string, up to 191 characters | yes | The signal. |
| `arguments` | Avro envelope | yes | The signal's argument list. A bare blob is refused. |

A target problem is an outcome, not a refusal: `ExternalSignalFailed`
records `outcome` `rejected`, `target_not_found` or `target_closed` with a
`reason`. Shape refusals are `422`: `invalid_signal_external_target`,
`invalid_signal_name`, `invalid_signal_arguments` and, for any other member,
`unsupported_request_field`.

### `request_scope_cancellation` {#request_scope_cancellation}

Cancels a cancellation scope opened earlier in the run. The Server records
`ScopeCancellationRequested` as the step and `CancellationScopeRequested` for
the scope, or `CancellationScopeRequestConflicted`. When the request is new
and the run has no open workflow task, a workflow task follows with
`resume_source_kind: "cancellation_scope_request"`.

| Field | Type | Required | Meaning |
| --- | --- | --- | --- |
| `scope_id` | string, up to 255 characters | yes | The scope, from the `open` route's answer. |
| `reason` | string, up to 1000 characters | no | |
| `cleanup_timeout_seconds` | integer, 1 to 3600 | no | Cleanup budget. Default 30. |
| `update_id` | string | no | The update whose handler asks. It has to be applied and still open; otherwise `409 scope_cancellation_update_not_open`. |

It needs a claim from a cooperative worker; otherwise
`409 cancellation_scope_membership_unavailable` with `unavailable` naming
what is missing. `root` is `409 root_scope_requires_run_cancellation`; cancel
the run instead. A scope not opened before this batch is
`409 operation_scope_not_recorded`. Any other member is
`422 invalid_scope_cancellation_request`.

### `start_service_operation` {#start_service_operation}

Calls a [service operation](./service-operations.md). The Server admits the
call in the same completion and records `ServiceCallStarted`, or
`ServiceCallFailed` when the boundary, target or handler refuses it. When
the call closes, the caller run records `ServiceCallCompleted`,
`ServiceCallFailed` or `ServiceCallCancelled` at the same sequence.

| Field | Type | Required | Meaning |
| --- | --- | --- | --- |
| `endpoint_name`, `service_name`, `operation_name` | string, up to 191 characters | yes | The operation. |
| `request_payload` | payload envelope or bare blob | yes | The request. |
| `namespace` | string | no | The target namespace. |
| `caller_namespace` | string | no | Must be the run's namespace. |
| `service_call_id`, `idempotency_key`, `business_key`, `request_payload_reference` | string, up to 191 characters | no | |
| `target_workflow_instance_id`, `target_workflow_run_id` | string, up to 191 characters | no | A specific target run. |
| `connection`, `queue` | string | no | |
| `duplicate_start_policy` | `reject_duplicate` or `return_existing_active` | no | |
| `mode_override` | `sync` or `async` | no | |
| `wait_for` | `accepted` or `completed` | no | |
| `wait_timeout_seconds` | integer, 0 to 60 | no | |
| `labels`, `memo`, `search_attributes`, `metadata` | object | no | |

`principal_subject`, `principal_method`, `principal_roles`,
`principal_tenant` and `principal_claims` are refused; the Server records the
authenticated worker. A call without an authenticated worker, or across
tenants, is `403 service_operation_forbidden`.

### `complete_workflow` {#complete_workflow}

Completes the run. The Server records `WorkflowCompleted` with the result as
`output`, cancels the run's open activities and timers, closes pending
updates and applies [parent-close policies](../features/cancel-and-terminate.md) to its
children.

| Field | Type | Required | Meaning |
| --- | --- | --- | --- |
| `result` | payload envelope or bare blob | yes | The workflow's result. |

`payload_codec` is refused with `422 unsupported_request_field`; the codec is
always `avro`. If a signal that the run takes arrived after the task was handed
out, the Server defers the close: it records nothing terminal, keeps the run open
and creates another task.
See [Command Types](./worker-protocol.md#command-types). A run with a
cancellation request closes as cancelled instead.

### `fail_workflow` {#fail_workflow}

Fails the run. The Server records `WorkflowFailed`. A run with a
cancellation request closes as cancelled, and a run in
[timeout cleanup](../features/cancel-and-terminate.md) closes as timed out. An undelivered
signal does not defer this close.

| Field | Type | Required | Meaning |
| --- | --- | --- | --- |
| `message` | string | yes, unless `exception.message` is set | The failure message. |
| `exception_class` | string, up to 255 characters | no | The class your code raised. |
| `exception_type` | string | no | A language-neutral failure type. |
| `non_retryable` | boolean | no | |
| `exception` | object | no | A structured failure: `class`, `type`, `message` and other members. |
| `failed_step_sequence` | integer ≥ 1 | with `failed_activity_execution_id` | The activity step whose uncaught failure failed the run. |
| `failed_activity_execution_id` | string | with `failed_step_sequence` | |
| `failure` | object | no | `{"interruption": "timeout_cleanup"}` ends a run's timeout cleanup. `{"interruption": "cancellation"}` says that the delivered cancellation itself ended the workflow. Without it, a run that was asked to cancel closes with the reason `cleanup_failed`. Leave it out if a step of the cleanup failed. |

The refusals are `422 invalid_workflow_failure`,
`422 invalid_activity_failure_identity`,
`422 invalid_workflow_failure_interruption`,
`409 cancellation_interruption_not_active`,
`409 timeout_cleanup_interruption_not_active` and
`409 timeout_cleanup_not_supported`.

### `continue_as_new` {#continue_as_new}

Closes the run and starts the next run of the same workflow ID. The Server
records `WorkflowContinuedAsNew` in the closing run and `WorkflowStarted` in
the next, and moves the memo, search attributes, child links and the
unapplied signals sent to the workflow ID across. See [Continue-As-New](../features/continue-as-new.md).

| Field | Type | Required | Meaning |
| --- | --- | --- | --- |
| `arguments` | payload envelope or bare blob | no | The next run's arguments. Absent or `null` keeps the current run's. |
| `workflow_type` | string, up to 255 characters | no | Default: the run's type. |
| `queue` | string, up to 255 characters | no | Default: the run's queue. |
| `target_build` | `inherited` or `promoted` | no | Needs protocol 1.21 and a registration that declares `continue_as_new_target_build`. |

An undelivered signal defers this close as it does for `complete_workflow`.
The refusals are `422 invalid_target_build`,
`422 unsupported_target_build`, `409 promoted_build_unavailable` (retryable),
`409 continue_as_new_run_not_current` and `409 run_sequence_exhausted`.
`payload_codec` is refused with `422 unsupported_request_field`.

## Parallel groups {#parallel-groups}

A parallel group is a set of leaf commands that workflow code awaits
together, such as `all()` over activities. `schedule_activity`,
`start_timer`, `start_child_workflow` and `open_condition_wait` can be group
members. These fields describe membership. Each is flat on the command, and
`parallel_group_path` repeats them as frames, outermost first:

| Field | Type | Meaning |
| --- | --- | --- |
| `parallel_group_id` | string | `<prefix>:<base>:<size>`, described below. |
| `parallel_group_kind` | `activity`, `timer`, `child`, `condition` or `mixed` | The member kind, or `mixed`. |
| `parallel_group_mode` | `all` or `select` | Default `all`. |
| `parallel_group_base_sequence` | integer ≥ 1 | The step sequence of the group's first member. |
| `parallel_group_size` | integer, 1 to 1000 | The number of members. |
| `parallel_group_index` | integer, 0 to size − 1 | This member's position. |
| `parallel_group_policy` | `propagate`, `cancel_remaining` or `settle` | Optional failure policy of an `all` group. |
| `parallel_group_path` | array of frames | Every enclosing group, outermost first. Each frame has the fields above. |

The ID prefix follows from the mode and kind: `select-calls` for a
selection, `parallel-activities` for activities, `parallel-children` for
children, `parallel-timers` for timers, and `parallel-calls` for `mixed` and
`condition`. For example, three activities at sequences 4 to 6 are
`parallel-activities:4:3` with indexes 0 to 2.

The Server refuses a group with `422 validation_failed` unless:

- a command with any group field has complete flat fields and a non-empty
  `parallel_group_path`;
- every frame is complete and valid, and the innermost frame equals the flat
  fields, policy included;
- `parallel_group_base_sequence + parallel_group_index` is the member's own
  step sequence in every frame, and a nested frame lies inside its parent;
- every member of a new group is in the same completion. A reopened condition
  wait with an occurrence ID is the only exception.

A member at the wrong sequence is `409 parallel_sequence_mismatch`. Other
shape problems are `422 development_parallel_group_unqualified`. Group
fields on any other command are refused.

Every member event records the flat fields and the path. An `all` group gives
the run its next workflow task once every member has closed, or when a member
fails under `propagate`. With `cancel_remaining`, the first failure cancels
the open siblings (`ActivityCancelled`, `TimerCancelled`,
`ConditionWaitCancelled`, `ChildCancellationRequested`). With `settle`, the
group waits for every member whatever their outcome. Combining
`cancel_remaining` with `cancellation_policy: "wait_cancellation_completed"`
is `422 parallel_group_wait_cancellation_unqualified`.

A policy needs the Server's `parallel_group_policies` capability, which lists
the policies it runs, and a worker registration with the flat capability
`parallel_group_policies` and the manifest entry
`{"supported": true, "version": 1, "policies": [...]}`. A policy either side
does not support is `409 parallel_group_policy_not_supported` with
`unsupported_by` set to `server` or `worker`.

## Selections {#selections}

A selection is a group in `select` mode with exactly two members: workflow
code takes whichever resolves first. Its ID is `select-calls:<base>:2`. Each
member also carries:

| Field | Type | Meaning |
| --- | --- | --- |
| `selection_member_key` | non-empty string or integer ≥ 0 | The member's key. The two keys differ. |
| `selection_member_index` | `0` or `1` | The member's position. |
| `selection_member_base_sequence` | integer | The member's first step sequence, inside the selection. |
| `selection_member_size` | integer ≥ 1 | The member's step count: 1, or a child group's size. |
| `selection_member_kind` | `activity`, `child`, `timer`, `signal`, `condition` or `group` | The member's kind. |

A member that is one command has `selection_member_size: 1`, a kind matching
the command, and a path with one frame equal to its flat fields. A `group`
member is an `all` group of children inside the selection: its flat fields
describe the inner child group, without `selection_member_*`, and its path has
the selection frame and the child group frame. The selection's
`parallel_group_kind` is `mixed`, or `signal` when both members are signal
waits. A selection carries no `parallel_group_policy`.

The Server advertises the member pairs it accepts in
`server_capabilities.selection_member_pairs`, a list of two-element lists.
Native Server accepts activity and timer, child and signal, child and
condition, group and signal, group and condition, signal and signal, child
and timer, group and timer, and timer and condition, in either order. Both
members arrive in the same completion, member 0 first, and a completion holds
at most one new selection. Timers and waits in a selection need a timeout of
at least 1 second. Other shapes are
`422 development_selection_shape_unqualified`, and a member at the wrong
sequence is `409 selection_sequence_mismatch`. A run with a cancellation
request refuses new groups and selections.

When a member closes first, the Server records `SelectionResolved` with the
winning `member_key`, `member_index`, `operation_kind`, `operation_identity`,
`outcome` and the `resolution_event_id` and `resolution_event_type` of the
event that decided it, and gives the run its next workflow task. When a child
or timer closes while a receipt-ordered condition member is still open, it
records `SelectionCandidateReady` instead, and the worker decides with
[`resolve_condition_wait`](#resolve_condition_wait). Cancel the loser with
[`cancel_selection_operation`](#cancel_selection_operation).

`selection_handle` on the completion reports a child or child-group member's
await state. It has exactly `selection_group_id`, `operation_identity`,
`member_base_sequence`, `member_size`, `await_position` and `status`
(`waiting` or `resumed`), and the Server records `ChildWorkflowAwaited` with
it. A malformed handle, a `waiting` handle with a terminal command, or a
`resumed` handle without its `waiting` record is
`422 invalid_child_selection_await`.

## Cancellation scope membership {#cancellation-scope-membership}

`cancellation_scope_id` puts a `schedule_activity`, `start_timer`,
`start_child_workflow`, `open_signal_wait` or `open_condition_wait` in a
cancellation scope the run opened earlier. Without it, the operation belongs
to the run's root scope. The Server advertises
`server_capabilities.cancellation_scopes`.

The refusals are `409` with `recorded: false` and `reason`
`cancellation_scope_membership_unavailable` (with `unavailable` naming the
missing capability), `invalid_cancellation_scope_command` (the
field on any other command), `operation_scope_not_recorded`,
`operation_scope_cancellation_prepared` or
`operation_cancellation_delivery_reserved`. A shielded cleanup timer whose
`cancellation_cleanup` does not match the recorded request and delivery is
`409 cancellation_scope_cleanup_authority_mismatch`.

The scope ID is recorded on the member's events: `ActivityScheduled`,
`TimerScheduled`, `ChildWorkflowScheduled`, `ChildRunStarted`,
`SignalWaitOpened` and `ConditionWaitOpened`.

### Cancellation scope routes {#cancellation-scope-routes}

Scopes are opened and their cancellation delivered through four routes under
`POST /api/worker/workflow-tasks/{task_id}/cancellation-scopes/`, each with
the task's `lease_owner`, `workflow_task_attempt` and `registration_token`.

| Route | Body | Records |
| --- | --- | --- |
| `open` | `sequence` (the next step sequence), optional `parent_scope_id` (default `root`) and `shield_parent` (boolean) | `CancellationScopeOpened`. The answer carries the new `scope_id`. Repeating the request returns the recorded scope. |
| `prepare` | `scope_id`, `request_id`, `sequence`, `call_kind` (`activity`, `local_activity`, `timer`, `condition`, `signal`, `child`, `parallel` or `selection_handle`), optional `sequence_span` (default 1), `operation_sequence` and `operation_sequence_span` | `CancellationScopeDeliveryPrepared`, with the scope's members. |
| `deliver` | The same fields as `prepare` | `CancellationScopeDelivered`, and the members' cancellations: `ActivityCancelled`, `TimerCancelled`, `SignalWaitCancelled`, `ConditionWaitCancelled`, `ChildCancellationRequested`. Without a preparation it is refused with `cancellation_scope_delivery_not_prepared`. |
| `checkpoint` | A completion body plus `checkpoint_id` (up to 255 characters) and `start_sequence` | Applies the commands under the same claim, without ending it. It takes `record_local_activity`, and a wait only together with a `resolve_condition_wait`. Terminal commands, `cancel_selection_operation`, `request_scope_cancellation`, `signal_external_workflow`, `start_service_operation` and `start_child_workflow` with `await: "started"` are refused. |

A delivery that waits for an activity to acknowledge its stop answers with
`cancellation_scope_activity_stop_not_acknowledged` until the activity worker
calls `POST /api/worker/activity-tasks/{task_id}/acknowledge-cancellation`
or reports its result, or until the scope's cleanup time is over.

**A delivery is never too late.** The cleanup time starts with `prepare` and
lasts for the `cleanup_timeout_seconds` in `CancellationScopeRequested`. It
limits neither the delivery nor the steps of the cleanup. To learn its end, send
`accepts_cleanup_ends_at: true` with `prepare` and `deliver`. The end is then
`cleanup_ends_at` in both answers and in `CancellationScopeDelivered`. Read it
from the event, so that a replay finds the same time. `authority_deadline_at`
isn't the end: it is the run's own deadline, or one year if it has none. A Server
that works this way advertises `cancellation_scopes.late_delivery`.

## Related pages {#related-pages}

- [Worker Protocol](./worker-protocol.md): polling, leases, completion and
  the resume context on each task.
- [History event reference](./history-events.md): every event type and its
  payload.
- [Worker protocol OpenAPI](/platform-protocol-specs/worker-protocol-api.openapi.yaml):
  the machine-readable request and response schemas.
