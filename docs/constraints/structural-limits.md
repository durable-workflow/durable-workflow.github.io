---
sidebar_position: 5
description: The per-run limits the Durable Workflow Server enforces on pending work, payloads, memo, search attributes, history transactions and request size, their settings, and how each refusal is reported.
---

# Structural Limits {#structural-limits}

Structural limits cap what one workflow run can hold or write at once. They
protect the Server from unbounded fan-out, oversized payloads and metadata
bloat. The Server checks each limit where the work enters, before it records
anything, and reports a refusal with a machine-readable limit kind, the
current value and the configured limit.

## Limits and settings {#limits-and-settings}

| Limit kind | Default | Setting | What it caps |
| --- | --- | --- | --- |
| `pending_activity_count` | 2,000 | `DW_V2_LIMIT_PENDING_ACTIVITIES` | Pending or running activities on one run |
| `pending_child_count` | 1,000 | `DW_V2_LIMIT_PENDING_CHILDREN` | Open child workflows on one run |
| `pending_timer_count` | 2,000 | `DW_V2_LIMIT_PENDING_TIMERS` | Pending timers on one run |
| `pending_signal_count` | 5,000 | `DW_V2_LIMIT_PENDING_SIGNALS` | Received signals the run has not applied yet |
| `pending_update_count` | 500 | `DW_V2_LIMIT_PENDING_UPDATES` | Accepted updates the run has not closed yet |
| `payload_size` | 2 MiB | `DW_V2_LIMIT_PAYLOAD_SIZE_BYTES` | One serialized payload |
| Payload nesting | 1,024 levels | Fixed | Lists and maps inside one another in one payload |
| `memo_size` | 256 KiB | `DW_V2_LIMIT_MEMO_SIZE_BYTES` | A run's encoded memo map |
| `history_transaction_size` | 5,000 events | `DW_V2_LIMIT_HISTORY_TRANSACTION_SIZE` | History events one workflow-task completion writes |
| `history_transaction_bytes` | 128 MiB | `DW_V2_LIMIT_HISTORY_TRANSACTION_BYTES` | History bytes one workflow-task completion writes; the default is four times the completion size limit |
| `history_transaction_rows` | 20,000 | `DW_V2_LIMIT_HISTORY_TRANSACTION_ROWS` | Rows one workflow-task completion writes |
| Parallel group size | 1,000 | Fixed | Members of one parallel group |

A value of `0` or below turns that limit off. Memo and search attributes also have
the fixed caps below.

A run has no fixed limit on history events, but every step of a long run takes
longer. The Server recommends [continue-as-new](../features/continue-as-new.md) at 5,000
events (`DW_V2_CONTINUE_AS_NEW_EVENT_THRESHOLD`) or at 5 MiB of history
(`DW_V2_CONTINUE_AS_NEW_SIZE_BYTES_THRESHOLD`). It's best to continue after a fixed
number of steps; see [History budget](../features/continue-as-new.md#history-budget).

## Enforcement {#enforcement}

### Pending activities, children and timers {#pending-activities-children-and-timers}

When a workflow-task completion would schedule an activity, child workflow or
timer while the run already holds the limit, the Server refuses the whole
completion with `422`, `reason: "structural_limit_exceeded"`, `limit_kind`,
`current_value` and `configured_limit`. Nothing from that completion is
recorded. Replaying the task produces the same commands, so the refusal
repeats: keep fan-out bounded, for example by processing items in batches and
waiting for each batch before scheduling the next, or by moving work into
child workflows.

### Pending signals and updates {#pending-signals-and-updates}

A signal sent to a run that already holds `pending_signal_count` received
signals is refused with `409` and `reason: "structural_limit_exceeded"`. An
update sent to a run that holds `pending_update_count` accepted updates is
rejected with `structural_limit_exceeded`, `structural_limit_kind`,
`structural_limit_value` and `structural_limit_configured`. The run stays
open, and the caller can retry once the workflow has caught up.

A rejected signal or update sent with a `request_id` keeps that rejection:
reusing the key returns the original rejection, even after capacity frees up.
Use a new key for a new attempt. See
[command keys](../polyglot/server-api-reference.md#command-keys).

Keep fewer than about 4,900 [stream messages](../features/message-streams.md) waiting for
one run. A Go workflow can read all of them in one task and writes an event for each, and
one completion can write at most 5,000 events (`history_transaction_size`).

### Payload size {#payload-size}

`payload_size` caps one serialized payload, 2 MiB by default:

- A signal whose arguments are over the limit is refused with `409` and
  `structural_limit_exceeded`, and an update is rejected with
  `structural_limit_exceeded`.
- An activity result over the limit fails the activity without a retry, with
  `failure_category = structural_limit`.
- Every request body is also capped by `DW_MAX_PAYLOAD_BYTES`, so a start or a
  command argument larger than that is refused at the
  [request boundary](#server-request-boundary-limits).

To stay within the limit, store large data elsewhere and pass a reference,
as [Passing Data](../defining-workflows/passing-data.md#keep-payloads-small)
describes, or enable
[External Payload Storage](../features/external-payload-storage.md) on the
namespace. The SDK then uploads payloads over the namespace's threshold and
records a verifiable reference envelope in history, so the limit measures the
reference, not the bytes.

### Memo size {#memo-size}

A run's memo has fixed caps: at most 100 keys, each value up to 10,240 bytes
when encoded, and 65,536 bytes in total. `memo_size` measures the encoded map,
keys included, and can only tighten the total. At its 256 KiB default the
fixed total applies first.
A value may nest at most 24 lists and maps.

A start, or an `upsert_memo` command from workflow code, is checked against
the memo the write would leave on the run, before anything is written. A memo
over `memo_size` is refused with `422`, `reason: "structural_limit_exceeded"`
and `limit_kind: "memo_size"`; one that breaks a fixed cap is refused with
`422` and `workflow_memo_validation_failed`. See [Memo](../features/memo.md).

### History transaction size {#history-transaction-size}

One workflow-task completion writes the history events, bytes and rows of all
its commands in one transaction. A completion over any history-transaction
limit is refused with `409`, `reason: "history_transaction_limit_exceeded"`,
`limit_kind`, `current_value` and `configured_limit`, and nothing from it is
recorded. Events read during replay don't count; only new events do.

This catches a workflow that schedules thousands of operations in one task.
Process large batches in bounded chunks, so each chunk is recorded by a
separate workflow task.

### Search attribute size {#search-attribute-size}

Search attributes have fixed caps: at most 100 attributes on a run, string
values up to 2,048 characters, keyword and keyword-list values up to 255
characters, and 65,536 bytes in total. On a start, each key is limited to
`DW_MAX_SEARCH_ATTRIBUTE_KEY_LENGTH` bytes (128) and each string value to
`DW_MAX_SEARCH_ATTRIBUTE_VALUE_BYTES` (2,048). A namespace can register at
most `DW_MAX_SEARCH_ATTRIBUTES` custom attributes (100).

A start or an `upsert_search_attributes` command is checked before anything is
written, and an invalid value is refused with `422` and the failing fields.
See [Search Attributes](../features/search-attributes.md).

## What happens to a run at a limit {#failure-taxonomy}

The run stays open. If the Server refuses a workflow task's steps because of a limit,
the worker reports the task as failed, with the limit and what the task needed. The
Server tries it again by itself, and [the run says what is wrong](../monitoring.md#invalid-step).
Every try needs just as much, so correct the workflow's code, for example with smaller
batches. The run then goes on from where it is.

An activity result over the payload limit is different: it fails the activity, with
`failure_category = structural_limit`, and the workflow receives it like any other
activity failure.

## Server request-boundary limits {#server-request-boundary-limits}

The Server also caps each HTTP request before any of the checks above. A body
over `DW_MAX_PAYLOAD_BYTES` (2 MiB) is refused with `413` and
`reason: "payload_too_large"`, and field bounds such as the
[128-character workflow ID](../defining-workflows/starting-workflows.md#choosing-a-caller-supplied-id)
are refused with `422`. The current values are published under `limits` in
`GET /api/cluster/info`. See the
[Server request reference](../polyglot/server-config-reference.md#server-request-boundary-limits)
and the [worker-command field bounds](../polyglot/server-config-reference.md#native-worker-command-name-limits).

### Workflow-task completion size {#workflow-task-completion-size}

A workflow-task completion may be 16 times `DW_MAX_PAYLOAD_BYTES`, 32 MiB by
default, and the Server advertises the exact value as
`limits.max_workflow_task_completion_bytes`. A larger completion is refused
with `413` and `limit_kind: "workflow_task_completion_bytes"` before anything
is recorded. Each command's arguments still meet the per-payload limit. See
[Workflow-task completion size](../polyglot/server-config-reference.md#workflow-task-completion-size)
for how to stay within it.
