---
sidebar_position: 3
title: Server Config Reference
description: Reference for Durable Workflow server environment variables, defaults, older names, and database settings.
tags:
  - server
  - config
  - reference
  - operations
keywords:
  - Durable Workflow server config
  - DW environment variables
  - server env audit
  - workflow server environment
---

# Server Config Reference

This page lists the operator-facing `DW_*` environment variables of the Durable
Workflow Server. Use it when you build deployment templates or review a
production configuration. The Server also reads the database variables under
[Runtime Infrastructure Variables](#runtime-infrastructure-variables).

## How The Server Reads Its Settings {#native-server-3x}

The Server reads its environment once when the process starts and keeps no
configuration cache. To change a setting, restart or replace the Server
process. A setting that the Server can't honor stops the start. The startup
error names the setting, the accepted value and the reason.

Server 3.68.0 and later reads `DW_INVOCABLE_CARRIERS_PATH`, the path to a
`durable-workflow.invocable-carriers.config` file. The file lists the only
endpoints that service calls bound to an invocable carrier (`invocable_http`)
may reach. The Server reads it once at startup, and an invalid file refuses
startup with a message naming the carrier and the rule. See
[service-call invocable carriers](./invocable-carrier.md#service-call-invocable-carriers)
and [Invocable carriers](https://github.com/durable-workflow/server/blob/main/docs/server-reference.md#invocable-carriers)
in the Server reference.

Native 3.9.1 supports opt-in storage admission from an operator-published local
observation. Set `DW_STORAGE_ADMISSION_FILE` to its absolute path and
`DW_STORAGE_ADMISSION_SOURCE` to the expected source identity;
`DW_STORAGE_ADMISSION_MAX_AGE_SECONDS` defaults to 15 (allowed range 1–300).
With both path and source unset it is disabled. Missing, invalid or stale
observations refuse new work with `503 storage_admission_unavailable`;
`draining` or `fenced` observations refuse it with `503 storage_pressure`.
Readiness also returns 503 while database health can remain 200. The
[published 3.9.1 file-consumer controls](https://github.com/durable-workflow/server/issues/951#issuecomment-6853859351)
verify these cases and recovery after atomic file replacement. They do not
qualify physical quota measurement. This is admission control, not a write
fence or byte reservation.

Native 3.9.2 additionally requires the already-opened observation descriptor to
belong to root or the effective Server UID. A foreign owner fails closed as
`storage_admission_unavailable`; the owner/type/mode/content checks use the same
descriptor. Operators must still provide trusted ancestors and the intended
read-only container mapping: the runtime does not enforce ancestor ownership.
The [published 3.9.2 correction](https://github.com/durable-workflow/server/releases/tag/3.9.2#storage-admission-observation-ownership)
does not establish physical collector acceptance and adds no draining
completion-upload allowance.

Each Server process opens at most four database connections. Query tasks have a
fixed bound of 16 pending or leased tasks per namespace. Beyond it, new queries
are refused with HTTP `429` and `query_task_queue_full`. To bound task
concurrency, size each SDK worker's slots and the number of workers. See
[Task queue admission](/docs/polyglot/task-queue-admission).

The Server also reads these settings:

- `DW_BIND_ADDRESS`: the listen address. The binary defaults to
  `127.0.0.1:8080`; the published image sets `0.0.0.0:8080`.
- `DW_RUST_MAINTENANCE_LOOP`: `1` or `true` adds the repair pass (task repair
  and activity timeouts) to the in-process timer and schedule loop. The
  published image sets `1`, because it has no separate scheduler.
- `DW_RUST_EXPERIMENTAL`: required as `1` only by development builds without a
  release version. Release images do not need it.
- `DW_V2_LIMIT_HISTORY_TRANSACTION_ROWS` (older name
  `WORKFLOW_V2_LIMIT_HISTORY_TRANSACTION_ROWS`): the most rows that one
  workflow-task completion may write in one transaction.
- `DW_WORKER_LEASE_CREDENTIAL`,
  `DW_WORKER_REGISTRATION_RETENTION_SECONDS`, `DW_HTTP_ACCESS_LOG`,
  `DW_HTTP_BODY_READ_TIMEOUT_SECONDS`, `DW_TRANSITION_RUN_SNAPSHOT` and the
  history warning and fan-out thresholds. The
  [Server environment variable reference](https://github.com/durable-workflow/server/blob/main/docs/server-reference.md#environment-variable-reference)
  describes them and every other setting.
- `DW_VIEWER_TOKEN`: a read-only `viewer` token. It must differ from every
  other token.
- `DW_WATERLINE_ENABLED` (default `false`), `DW_WATERLINE_PATH` (default
  `/waterline`), `DW_WATERLINE_COOKIE_SECURE` (default `true`),
  `DW_WATERLINE_SESSION_TTL_SECONDS` (default `28800`),
  `DW_WATERLINE_SESSION_IDLE_SECONDS` (default `1800`),
  `DW_WATERLINE_ENV_NAME` and `DW_WATERLINE_ENV_COLOR` (older names
  `WATERLINE_ENV_NAME` and `WATERLINE_ENV_COLOR`): the
  [built-in Waterline UI](/docs/monitoring#built-in-waterline), from 3.52.1.
- `DW_ACTIVITY_FAILURE_CAUSES_ENABLED` (default `false`, from 3.54.0): `true`
  or `1` admits a cause chain on remote activity failure reports and
  advertises the `activity_failure_cause_chain` capability. Any value other
  than `true`, `false`, `1` or `0` refuses startup. Turning it off keeps retained
  chains and their reader restriction. See
  [Activity failure cause chains](/docs/failures-and-recovery#activity-failure-cause-chains)
  for the rollout order.
- The Avro JSON switches, each `false` by default:
  `DW_AVRO_JSON_ACTIVITY_ARGUMENTS_ENABLED` (from 3.43.0),
  `DW_AVRO_JSON_SIGNAL_INPUT_ENABLED` (from 3.53.0),
  `DW_AVRO_JSON_SELECTED_RUN_SIGNAL_INPUT_ENABLED` and
  `DW_AVRO_JSON_SIGNAL_WITH_START_INPUT_ENABLED` (from 3.54.0), and from 3.55.0
  `DW_AVRO_JSON_ACTIVITY_WORKER_INPUT_ENABLED`,
  `DW_AVRO_JSON_WORKFLOW_WORKER_INPUT_ENABLED`,
  `DW_AVRO_JSON_WORKFLOW_TASK_RESPONSES_ENABLED`,
  `DW_AVRO_JSON_STRICT_ACTIVITY_WORKERS_ENABLED` and
  `DW_AVRO_JSON_STRICT_WORKFLOW_WORKERS_ENABLED`, and from 3.56.0
  `DW_AVRO_JSON_UPDATE_INPUT_ENABLED` and
  `DW_AVRO_JSON_MESSAGE_STREAM_INPUT_ENABLED`. Each accepts `true`,
  `false`, `1` or `0`. Any other value, or a switch on without the switches it
  requires, refuses startup.
  [Avro JSON and strict JSON-only workers](/docs/polyglot/avro-json-workers/)
  gives what each one does and the rollout order.

## How Changes Take Effect

During a rolling change, each replica enforces the settings it started with, so
a request can be accepted on one API replica and refused on another. For a
limit change that must take effect consistently:

1. Pause new caller submissions and drain affected API replicas from ingress.
   Let in-flight requests finish.
2. Apply the same configuration to every replica and restart or replace them.
3. Check startup logs for configuration errors, verify readiness and exercise
   the changed limit before restoring ingress and caller submissions. See the
   [deployment and readiness guide](/docs/deployment#readiness-contract).

Database-backed operator settings have a different lifecycle. Successful
mutations below are available to subsequent operations without restarting
Server:

| Setting | Live mutation | Scope and limits |
| --- | --- | --- |
| Namespace description and retention | [`PUT /api/namespaces/{namespace}`](/docs/polyglot/server-api-reference#namespace-and-storage), or [`dw namespace:update`](/docs/polyglot/cli-reference#namespace-and-search-attribute-commands) | Retention policy governs later retention passes. Changing it does not restore already-pruned data. See [Server retention](/docs/polyglot/server#retention). |
| Namespace external payload storage policy | [`PUT /api/namespaces/{namespace}/external-storage`](/docs/features/external-payload-storage#configuring-a-namespace) | Changes the stored namespace policy. Process configuration still requires the restart procedure above. Preserve access to objects referenced by existing runs. |
| Namespace search attribute definitions | [`POST` / `DELETE /api/search-attributes`](/docs/polyglot/server-api-reference#schedules-and-search-attributes) | Updates the registration used by subsequent requests. It does not rewrite workflow history or replace environment-configured size and count limits. |

The `DW_*` defaults and caps in this reference remain process configuration
unless a documented control-plane operation explicitly changes stored state.
Server does not poll configuration files for changes.

## How The Contract Is Enforced

At startup the Server warns when it sees unknown `DW_*` variables or older
names. Set `DW_ENV_AUDIT_STRICT=1` when you want it to refuse the start instead
of booting with warnings.

```bash
DW_ENV_AUDIT_STRICT=1
DW_AUTH_DRIVER=token
DW_AUTH_TOKEN="${DW_AUTH_TOKEN}"
DW_ADMIN_TOKEN="${DW_ADMIN_TOKEN}"
DW_OPERATOR_TOKEN="${DW_OPERATOR_TOKEN}"
DW_WORKER_TOKEN="${DW_WORKER_TOKEN}"
```

Legacy names are fallback-only. Prefer the `DW_*` name in every new
deployment, and treat a legacy warning as migration debt even when the server
still honors the value.

## Server Identity And Mode

| Variable | Default | Purpose | Legacy alias |
| --- | --- | --- | --- |
| `DW_SERVER_ID` | the host name | Identifier of this Server process, reported as `server_id` in cluster discovery. Give each replica its own. | `WORKFLOW_SERVER_ID` |
| `DW_SERVER_KEY` | unset | Key that signs schedule list continuation tokens. Unset, the Server uses `APP_KEY`, then `DW_AUTH_TOKEN`. Give every replica the same value. | - |

## Authentication

| Variable | Default | Purpose | Legacy alias |
| --- | --- | --- | --- |
| `DW_AUTH_DRIVER` | `token` | Only `token` is accepted. Development builds also accept `none`, which admits every request as an administrator. | `WORKFLOW_SERVER_AUTH_DRIVER` |
| `DW_AUTH_TOKEN` | required | Required shared bearer token. With no role token set it has full access. Once a role token is set it acts as an admin token and no longer reaches the worker routes. | `WORKFLOW_SERVER_AUTH_TOKEN` |
| `DW_WORKER_TOKEN` | unset | Bearer token for worker registration, polling, heartbeats, and completions. | `WORKFLOW_SERVER_WORKER_TOKEN` |
| `DW_OPERATOR_TOKEN` | unset | Bearer token for read and operator control-plane actions. | `WORKFLOW_SERVER_OPERATOR_TOKEN` |
| `DW_ADMIN_TOKEN` | unset | Bearer token for namespace, retention, and other administrative mutations. | `WORKFLOW_SERVER_ADMIN_TOKEN` |

Use role-scoped credentials for production.

## Worker Polling And Admission

These values control long-poll timing and the number of polls that a node holds.

| Variable | Default | Purpose | Legacy alias |
| --- | --- | --- | --- |
| `DW_WORKER_POLL_TIMEOUT` | `30` | Default wait when a poll request omits `timeout_seconds`. SDK-supplied waits override it; this is not their maximum. See [end-to-end timeout budgets](../deployment.md#worker-long-poll-timeout-budgets). | `WORKFLOW_SERVER_WORKER_POLL_TIMEOUT` |
| `DW_WORKER_LONG_POLL_MAX_CONCURRENT` | unset | Node-wide cap on held workflow and activity poll waits. A poll that would wait past it is answered at once with `429 long_poll_capacity_exhausted` and `Retry-After: 1`. Unset, waits are unbounded. `0` refuses every wait. Query-task polls have their own cap. | `WORKFLOW_SERVER_WORKER_LONG_POLL_MAX_CONCURRENT` |
| `DW_WORKER_LONG_POLL_RESERVED_HTTP_WORKERS` | unset | Database connections in the request pool that worker poll probes leave free for health, readiness and control-plane requests. Unset, none are reserved. | `WORKFLOW_SERVER_WORKER_LONG_POLL_RESERVED_HTTP_WORKERS` |
| `DW_EXPIRED_WORKFLOW_TASK_RECOVERY_SCAN_LIMIT` | `5` | Most workflow tasks leased to each stale worker that one poll probe recovers, at least 1. | `WORKFLOW_SERVER_EXPIRED_WORKFLOW_TASK_RECOVERY_SCAN_LIMIT` |

Sticky execution has no standalone server-image environment variables. See the
[service-mode support matrix](/docs/polyglot/portable-worker-affinity/) for
sticky execution in each SDK.

## Worker Protocol And Query Transport

| Variable | Default | Purpose | Legacy alias |
| --- | --- | --- | --- |
| `DW_HISTORY_PAGE_SIZE_DEFAULT` | `500` | Default page size for worker history reads. | `WORKFLOW_SERVER_HISTORY_PAGE_SIZE_DEFAULT` |
| `DW_HISTORY_PAGE_SIZE_MAX` | `1000` | Maximum page size honored on worker history reads. Every page holds 1 to 1000 events. | `WORKFLOW_SERVER_HISTORY_PAGE_SIZE_MAX` |
| `DW_UPDATE_VALIDATION_TIMEOUT` | `10` | Seconds the control plane waits for a synchronous pre-accept update validator result. | `WORKFLOW_SERVER_UPDATE_VALIDATION_TIMEOUT` |
| `DW_UPDATE_VALIDATION_LEASE_TIMEOUT` | `5` | Seconds an update-validation task lease remains owned before a replacement validator-capable worker may retry it. | `WORKFLOW_SERVER_UPDATE_VALIDATION_LEASE_TIMEOUT` |
| `DW_QUERY_TASK_TIMEOUT` | `min(max(DW_WORKER_POLL_TIMEOUT + 15, 40), 55)` | Seconds the control plane waits for a query task response from the worker. | `WORKFLOW_SERVER_QUERY_TASK_TIMEOUT` |
| `DW_QUERY_TASK_LEASE_TIMEOUT` | `DW_WORKFLOW_TASK_TIMEOUT` | Lease timeout for query tasks handed to workers, at least 1 second. A lease never outlasts the original query deadline. | `WORKFLOW_SERVER_QUERY_TASK_LEASE_TIMEOUT` |
| `DW_QUERY_TASK_TTL_SECONDS` | `180` | Minimum time in seconds that the Server keeps query-task result rows. It keeps them longer when the query timeout and lease timeout need it. | `WORKFLOW_SERVER_QUERY_TASK_TTL_SECONDS` |
| `DW_QUERY_TASK_POLL_TIMEOUT` | `5` | Maximum seconds each idle query-task worker poll waits. | `WORKFLOW_SERVER_QUERY_TASK_POLL_TIMEOUT` |
| `DW_QUERY_TASK_POLL_MAX_CONCURRENT` | unset | Node-wide cap on held query-task and update-validation poll waits, separate from `DW_WORKER_LONG_POLL_MAX_CONCURRENT`. A pending query task is still claimed before a poll waits. Unset, waits are unbounded. | `WORKFLOW_SERVER_QUERY_TASK_POLL_MAX_CONCURRENT` |
| `DW_WORKFLOW_TASK_TIMEOUT` | `60` | Default workflow-task lease timeout in seconds. | `WORKFLOW_TASK_TIMEOUT` |
| `DW_ACTIVITY_TASK_TIMEOUT` | `300` | Default activity-task lease timeout, an integer from 1 to 86400 seconds. Any other value refuses startup. | `ACTIVITY_TASK_TIMEOUT` |
| `DW_WORKER_STALE_AFTER_SECONDS` | `max(DW_WORKER_HEARTBEAT_INTERVAL_SECONDS * 3, 30)` | Seconds after a worker heartbeat before the worker registration is stale. | `WORKFLOW_SERVER_WORKER_STALE_AFTER_SECONDS` |
| `DW_WORKER_HEARTBEAT_INTERVAL_SECONDS` | `10` | Cadence in seconds advertised to SDKs in worker register and heartbeat acknowledgements. | `WORKFLOW_SERVER_WORKER_HEARTBEAT_INTERVAL_SECONDS` |

## Limits, Retention, And Metrics

These settings are request-boundary and bounded-growth controls. If an
application regularly approaches these values, prefer smaller payloads,
external payload storage, or continue-as-new rather than raising the limits by
default.

| Variable | Default | Purpose | Legacy alias |
| --- | --- | --- | --- |
| `DW_HISTORY_RETENTION_DAYS` | `30` | Default number of days closed-run history is retained when a namespace does not override it, an integer from 1 to 365. Any other value refuses startup. | `WORKFLOW_HISTORY_RETENTION_DAYS` |
| `DW_MAX_PAYLOAD_BYTES` | `2097152` | Maximum serialized bytes for one payload. | `WORKFLOW_MAX_PAYLOAD_BYTES` |
| `DW_EXTERNAL_PAYLOAD_MAX_BYTES` | `67108864` | Maximum encoded size in bytes (64 MiB) accepted by the authenticated external-payload upload and fetch transport. | `WORKFLOW_SERVER_EXTERNAL_PAYLOAD_MAX_BYTES` |
| `DW_EXTERNAL_PAYLOAD_REQUEST_TIMEOUT` | `30` | Client-facing upload and fetch request-timeout budget advertised by the server, in seconds. | `WORKFLOW_SERVER_EXTERNAL_PAYLOAD_REQUEST_TIMEOUT` |
| `DW_EXTERNAL_PAYLOAD_UPLOAD_EXPIRY` | `3600` | Seconds an uploaded external payload may remain unclaimed before its opaque reference expires. | `WORKFLOW_SERVER_EXTERNAL_PAYLOAD_UPLOAD_EXPIRY` |
| `DW_MAX_MEMO_BYTES` | `262144` | Maximum serialized bytes for a schedule memo. `DW_V2_LIMIT_MEMO_SIZE_BYTES` bounds the memo of a workflow run. | `WORKFLOW_MAX_MEMO_BYTES` |
| `DW_MAX_SEARCH_ATTRIBUTES` | `100` | Maximum number of search attributes on one workflow. | `WORKFLOW_MAX_SEARCH_ATTRIBUTES` |
| `DW_MAX_SEARCH_ATTRIBUTE_KEY_LENGTH` | `128` | Maximum byte length for one search-attribute key. | `WORKFLOW_MAX_SEARCH_ATTRIBUTE_KEY_LENGTH` |
| `DW_MAX_SEARCH_ATTRIBUTE_VALUE_BYTES` | `2048` | Maximum byte size for one search-attribute string value. | `WORKFLOW_MAX_SEARCH_ATTRIBUTE_VALUE_BYTES` |
| `DW_MAX_PENDING_ACTIVITIES` | `2000` | Advertised as `limits.max_pending_activities` in cluster discovery. `DW_V2_LIMIT_PENDING_ACTIVITIES` is the cap that the Server enforces. | `WORKFLOW_MAX_PENDING_ACTIVITIES` |
| `DW_MAX_PENDING_CHILDREN` | `2000` | Advertised as `limits.max_pending_children` in cluster discovery. `DW_V2_LIMIT_PENDING_CHILDREN` is the cap that the Server enforces. | `WORKFLOW_MAX_PENDING_CHILDREN` |
| `DW_COMPRESSION_ENABLED` | `true` | Compress JSON responses of 1024 bytes or more with gzip or deflate when the request's `Accept-Encoding` allows it. | `WORKFLOW_SERVER_COMPRESSION_ENABLED` |

## Server request-boundary limits {#server-request-boundary-limits}

When using the standalone server, a separate set of caps is enforced at the HTTP request boundary before a workflow task, signal, update, or query ever reaches the control plane. These limits fail fast with a `422 validation_failed` (or `413 payload_too_large` for whole-body checks) response so clients learn the rejection reason without the server writing any row to the database.

| Limit | Default | Setting | What it caps |
|---|---|---|---|
| Body size | 2 MiB | `DW_MAX_PAYLOAD_BYTES` | Total HTTP request body bytes, except a workflow-task completion (next row) |
| Workflow-task completion size | 32 MiB (16 × body size) | derived from `DW_MAX_PAYLOAD_BYTES` | A request that completes a workflow task with commands. Each command's arguments still meet the per-payload limit |
| Memo size | 256 KiB | `DW_MAX_MEMO_BYTES` for schedules, `DW_V2_LIMIT_MEMO_SIZE_BYTES` for runs | Serialized memo on `POST /workflows` and `POST /schedules` |
| Search-attribute count | 100 | `DW_MAX_SEARCH_ATTRIBUTES` | Registered custom search attributes per namespace |
| Search-attribute key length | 128 bytes | `DW_MAX_SEARCH_ATTRIBUTE_KEY_LENGTH` | Length of a single SA key on start |
| Search-attribute value size | 2 KiB | `DW_MAX_SEARCH_ATTRIBUTE_VALUE_BYTES` | Each string value (and each element of an array value) on start |
| Signal / update / query name | 256 bytes | fixed | URL path segment for signal/update/query names |
| `workflow_id` length | 128 chars | fixed | Workflow ID on `POST /workflows` |
| `workflow_type` / `task_queue` / `business_key` | 255 chars | fixed | String fields on `POST /workflows` |
| `request_id` | 255 chars | fixed | Deduplication token on signals/updates/cancel/terminate |
| `reason` | 1,000 chars | fixed | Reason text on cancel/terminate/archive |

`DW_MAX_PAYLOAD_BYTES=0` sets a zero-byte ceiling for ordinary requests and
workflow-task completions, so the Server rejects nonempty bodies.

Native 3.9.2 applies the existing 255 Unicode code-point limit to signal and
update command keys throughout admission. A 255-character multibyte
`request_id` is accepted; 256 characters are refused without admission. This
corrects the [3.9.1 UTF-8 byte-count refusal](https://github.com/durable-workflow/server/issues/934#issuecomment-6853943056).
Use the body `request_id` as the retry key; the HTTP `X-Request-Id` header is
not a command key.

Fresh keyed signal and accepted update receipts in 3.9.2 echo the literal
`request_id` with `retained:false` and `intent_verified:true`. Retained receipts
echo that key with `retained:true` and preserve the original command, run and
update identities. Modern intent proof reports `intent_verified:true`;
compatible pre-intent legacy readback reports `intent_verified:false`.
Unkeyed and bridge receipts keep their existing behavior. See the
[published correction](https://github.com/durable-workflow/server/releases/tag/3.9.2#command-keys-and-receipts)
and [signal and update command keys](./server-api-reference.md#command-keys)
for conflict and ambiguity refusals and the client releases that support them.

The currently-configured values are published under `limits` on the `GET /api/cluster/info` response, so clients can discover them at runtime:

```json
{
  "limits": {
    "max_payload_bytes": 2097152,
    "max_memo_bytes": 262144,
    "max_search_attributes": 100,
    "max_search_attribute_key_length": 128,
    "max_search_attribute_value_bytes": 2048,
    "max_operation_name_length": 256,
    "max_pending_activities": 2000,
    "max_pending_children": 2000
  }
}
```

Validation errors are returned in the standard control-plane error envelope with `reason: "validation_failed"` and a `validation_errors` map keyed by the offending field (`signal_name`, `update_name`, `query_name`, `search_attributes`, `memo`, and so on). Payload-size rejections use `reason: "payload_too_large"` and the `413` status code.

### Native worker-command names and IDs {#native-worker-command-name-limits}

The table lists storage-character bounds. Existing runtime byte guards also
apply, as explained below. The workflow-ID row is the separate start API
limit; child-call fields have stricter bounds than other commands.

| Field | Maximum characters | Scope |
|---|---|---|
| `workflow_id` | 128 | `POST /api/workflows` |
| `activity_type` | 191 | Activity commands |
| `signal_name` | 191 | `open_signal_wait` |
| `condition_key` / `condition_definition_fingerprint` | 191 | `open_condition_wait` |
| `connection` | 255 | Worker commands |
| `queue` | 255 | Worker commands except `start_child_workflow` |
| `workflow_type` | 255 | `continue_as_new` |
| `workflow_type` / `queue` | 191 | `start_child_workflow` |

Native 3.8.0 and 3.9.1 also retain UTF-8 byte checks.
`activity_type`, `open_signal_wait.signal_name`, an explicit
`schedule_activity.queue`, and `continue_as_new.workflow_type` / `queue`
use a 255-byte parser ceiling (`422 invalid_request`). Child `workflow_type`
and `queue` have an additional 191-byte guard that can return
`422 unsupported_child_options`. For example, an activity type containing
128 copies of `é` is 256 bytes and is refused despite having only 128
characters. The new character checks do not remove these byte guards.

Native Server 3.9.1 includes the [published correction](https://github.com/durable-workflow/server/releases/tag/3.9.1#other-changes):
field-specific `422 validation_failed` refusals, such as
`commands.0.activity_type`, before writes. Native 3.8.0 did not consistently
validate these character bounds; SQLite could silently store over-long names
while other backends could return database errors. Review existing activity
types and signal waits longer than 191 characters before upgrading: new
commands using those names are now refused. The remaining identifier sweep is
tracked in [Server #607](https://github.com/durable-workflow/server/issues/607).
The 256-byte HTTP operation-name ceiling above is a separate boundary.

### Workflow-task completion size {#workflow-task-completion-size}

On native Server 3.6.0 and later, a request that completes a workflow task
with commands (`POST /api/worker/workflow-tasks/{id}/complete` and
`POST /api/worker/activity-tasks/{id}/continuation/complete`) may be up to 16
times `max_payload_bytes`: 32 MiB with the default 2 MiB. It follows
`DW_MAX_PAYLOAD_BYTES` and has no setting of its own. Each command's arguments
still meet the per-payload limit inside the completion. Earlier
releases cap a completion at one payload limit, like any other request.

Native 3.9.1 advertises the actual budget as
`limits.max_workflow_task_completion_bytes` in cluster info. It measures the
complete encoded JSON request body, including envelopes, metadata and commands,
for both completion routes. Use that advertised value rather than inferring a
multiplier from the Server version or summing decoded arguments. Per-value and
ordinary-route limits remain unchanged. The field grants no additional external
payload upload or reference-placement authority.

Rust SDK 4.16 completion planning honors a positive advertised cap even below
the ordinary limit. An absent field preserves the conservative fallback; an explicitly
malformed, null, zero, negative or non-integer value refuses completion planning
before upload. Ordinary routes ignore this unused completion field.

A larger completion is refused with `413 payload_too_large` and
`limit_kind: workflow_task_completion_bytes` before anything is recorded.
Replaying the task produces the same commands, so sending the completion again
gets the same refusal. When PHP SDK 3.17.0 or later receives this typed refusal, it does not resend
the completion: the worker fails the run once with a `fail_workflow` command whose message starts
`Structural limit exceeded: workflow_task_completion_bytes:` and names both
sizes, and the Server records the failure with
`failure_category = structural_limit`.

Python SDK 2.17 and Rust SDK 4.15 include handling for the typed refusal.
On Server 3.8.0, a published Python control hit `httpx.ReadError` before receiving
HTTP 413 and left the workflow pending. Native 3.9.1 corrects that response
path with bounded request discard: at most 64 MiB of remaining upload data for
at most two seconds before returning the original refusal and closing the
connection. Uploads beyond either bound may still encounter transport errors.
Published Python SDK 2.17.1 with qualified native Server 3.9.1
(linux/amd64, SQLite) now passes the
[actual installed-worker controls](https://github.com/durable-workflow/.github/issues/228#issuecomment-6853834512):
300 × 10 KB within-cap fan-out, one typed 413 and one structural failure with
zero partial activities for an oversized completion, then a successful task on
the same worker. This qualifies that exact Python/Server tuple.

[Published PHP SDK 3.18.1 / native Server 3.9.1 controls](https://github.com/durable-workflow/.github/issues/228#issuecomment-6855610551)
(PHP 8.3.36, linux/amd64, SQLite) also pass 300 × 10 KB without external storage,
one typed 413 and one structural failure with zero partial activities for a
60 × 450 KB completion, then fresh work on the same Worker. This qualifies that
exact PHP/Server tuple; Rust 4.16 is qualified below. Cross-product closure under
shared #228 and request-key acceptance under shared #216 remain separate.

To keep a completion within the limit:

- Split a large fan-out into smaller batches across workflow tasks.
- Move work into child workflows, or continue as new.
- Use external payload storage only for supported payload placements.
  Activity-continuation command arguments remain inline; an activity/result
  upload allowance does not authorize references in those command arguments.

#### Rust command planning {#rust-completion-planning}

Rust SDK 4.16 uses the positive explicit completion budget advertised by the
producer. The [published 4.16/native 3.9.1 controls](https://github.com/durable-workflow/sdk-rust/pull/258#issuecomment-6854288671)
(linux/amd64, SQLite) pass 300 × 10 KB inline fan-out without external storage,
an oversized 60 × 450 KB batch failing structurally with zero partial activities,
and a successful follow-up on the same worker. Without the explicit field,
older producers keep the conservative ordinary cap. The larger budget grants
no new upload or reference-placement authority; activity-continuation command
arguments remain inline. These controls do not qualify request-key retries
under shared #216 or native timeout cleanup.

## Startup Audit

| Variable | Default | Purpose | Legacy alias |
| --- | --- | --- | --- |
| `DW_ENV_AUDIT_STRICT` | `0` | `1` makes startup refuse when the audit finds unknown `DW_*` names or older names. | - |

## Workflow Engine Settings

These settings of the workflow engine use the `DW_V2_*` prefix.

| Variable | Default | Purpose | Legacy alias |
| --- | --- | --- | --- |
| `DW_V2_CONTINUE_AS_NEW_EVENT_THRESHOLD` | `10000` | History event count at which continue-as-new is recommended. | `WORKFLOW_V2_CONTINUE_AS_NEW_EVENT_THRESHOLD` |
| `DW_V2_CONTINUE_AS_NEW_SIZE_BYTES_THRESHOLD` | `5242880` | Serialized-history byte count at which continue-as-new is recommended. | `WORKFLOW_V2_CONTINUE_AS_NEW_SIZE_BYTES_THRESHOLD` |
| `DW_V2_HISTORY_EXPORT_SIGNING_KEY` | unset | Optional HMAC key for authenticating history export archives. | `WORKFLOW_V2_HISTORY_EXPORT_SIGNING_KEY` |
| `DW_V2_HISTORY_EXPORT_SIGNING_KEY_ID` | unset | Key identifier recorded alongside signed history exports. | `WORKFLOW_V2_HISTORY_EXPORT_SIGNING_KEY_ID` |
| `DW_V2_UPDATE_WAIT_COMPLETION_TIMEOUT_SECONDS` | `10` | Seconds the Server waits for an update to reach a terminal stage when the request omits `wait_timeout_seconds`. Values above 60 are treated as 60. | `WORKFLOW_V2_UPDATE_WAIT_COMPLETION_TIMEOUT_SECONDS` |
| `DW_V2_LIMIT_PENDING_ACTIVITIES` | `2000` | Pending or running activities a run may hold. | `WORKFLOW_V2_LIMIT_PENDING_ACTIVITIES` |
| `DW_V2_LIMIT_PENDING_CHILDREN` | `1000` | Open child workflows a run may hold. | `WORKFLOW_V2_LIMIT_PENDING_CHILDREN` |
| `DW_V2_LIMIT_PENDING_TIMERS` | `2000` | Pending timers a run may hold. | `WORKFLOW_V2_LIMIT_PENDING_TIMERS` |
| `DW_V2_LIMIT_PENDING_SIGNALS` | `5000` | Received signals a run may hold. | `WORKFLOW_V2_LIMIT_PENDING_SIGNALS` |
| `DW_V2_LIMIT_PENDING_UPDATES` | `500` | Accepted updates a run may hold. | `WORKFLOW_V2_LIMIT_PENDING_UPDATES` |
| `DW_V2_LIMIT_PAYLOAD_SIZE_BYTES` | `2097152` | Bytes of one serialized payload. | `WORKFLOW_V2_LIMIT_PAYLOAD_SIZE_BYTES` |
| `DW_V2_LIMIT_MEMO_SIZE_BYTES` | `262144` | Bytes of a workflow run's memo. | `WORKFLOW_V2_LIMIT_MEMO_SIZE_BYTES` |
| `DW_V2_LIMIT_HISTORY_TRANSACTION_SIZE` | `5000` | History events one workflow-task completion may write. | `WORKFLOW_V2_LIMIT_HISTORY_TRANSACTION_SIZE` |
| `DW_V2_LIMIT_HISTORY_TRANSACTION_BYTES` | `134217728` | History bytes that one workflow-task completion may write. `0` turns the limit off. Unset, it is four times the completion size limit and never below 16 MiB. | `WORKFLOW_V2_LIMIT_HISTORY_TRANSACTION_BYTES` |
| `DW_V2_MATCHING_ROLE_QUEUE_WAKE` | `true` | `false` or `0` turns off the maintenance loop's repair pass, which recovers expired and orphaned tasks. The Server has no separate repair process, so leave it unset. | `WORKFLOW_V2_MATCHING_ROLE_QUEUE_WAKE` |
| `DW_V2_TASK_REPAIR_LOOP_THROTTLE_SECONDS` | `5` | Minimum seconds between throttled task-repair passes, shared by every scope in the process. `0` disables the throttle. | `WORKFLOW_V2_TASK_REPAIR_LOOP_THROTTLE_SECONDS` |

## External Payload Quotas {#external-payload-quotas-and-s3}

| Variable | Default | Purpose | Legacy alias |
| --- | --- | --- | --- |
| `DW_EXTERNAL_PAYLOAD_COMPLETION_MAX_BYTES` | `unset` | Distinct bytes allowed across immutable upload slots for one leased completion; unset uses DW_EXTERNAL_PAYLOAD_MAX_BYTES. | `WORKFLOW_SERVER_EXTERNAL_PAYLOAD_COMPLETION_MAX_BYTES` |
| `DW_EXTERNAL_PAYLOAD_MAX_BYTES_PER_NAMESPACE` | `unset` | Optional cumulative external-payload byte cap for each namespace. Ready and in-progress objects count toward the cap; unset means unlimited. | `WORKFLOW_SERVER_EXTERNAL_PAYLOAD_MAX_BYTES_PER_NAMESPACE` |
| `DW_EXTERNAL_PAYLOAD_MAX_OBJECTS_PER_NAMESPACE` | `unset` | Optional external-payload object-count cap for each namespace. Ready and in-progress objects count toward the cap; unset means unlimited. | `WORKFLOW_SERVER_EXTERNAL_PAYLOAD_MAX_OBJECTS_PER_NAMESPACE` |
| `DW_EXTERNAL_PAYLOAD_HARD_MAX_BYTES_PER_NAMESPACE` | `unset` | Non-bypassable cumulative external-payload byte ceiling for each namespace, including namespace overrides. | `WORKFLOW_SERVER_EXTERNAL_PAYLOAD_HARD_MAX_BYTES_PER_NAMESPACE` |
| `DW_EXTERNAL_PAYLOAD_HARD_MAX_OBJECTS_PER_NAMESPACE` | `unset` | Non-bypassable external-payload object-count ceiling for each namespace, including namespace overrides. | `WORKFLOW_SERVER_EXTERNAL_PAYLOAD_HARD_MAX_OBJECTS_PER_NAMESPACE` |
| `DW_EXTERNAL_PAYLOAD_NAMESPACE_OVERRIDES` | `{}` | JSON object keyed by namespace with optional max_bytes and max_objects external-payload quota overrides. | `WORKFLOW_SERVER_EXTERNAL_PAYLOAD_NAMESPACE_OVERRIDES` |

## Coordination, Storage And Runtime {#coordination-storage-and-runtime-controls}

| Variable | Default | Purpose | Legacy alias |
| --- | --- | --- | --- |
| `DW_OBSERVABILITY_CONTEXT_ENABLED` | `false` | `true` or `1` accepts a caller's W3C `traceparent` on workflow start, signal, update and cancellation and delivers it on opted-in polls. | - |
| `DW_STORAGE_ADMISSION_FILE` | `unset` | Optional read-only local storage-pressure observation file; invalid or stale observations fence writes. | - |
| `DW_STORAGE_ADMISSION_SOURCE` | `unset` | Expected storage resource identity in the admission observation. | - |
| `DW_STORAGE_ADMISSION_MAX_AGE_SECONDS` | `15` | Maximum age of a storage observation in seconds (1-300). | - |
| `DW_RUNTIME_CREDENTIALS_ENABLED` | `false` | Enable durable, database-backed, namespace-bound runtime bearer credentials managed through the admin API. | `WORKFLOW_SERVER_RUNTIME_CREDENTIALS_ENABLED` |

## Runtime Infrastructure Variables

The Server reads these variables besides its `DW_*` settings.

| Group | Variables | Use |
| --- | --- | --- |
| Application | `APP_KEY` | Signs schedule list continuation tokens when `DW_SERVER_KEY` is unset. |
| Database | `DB_CONNECTION`, `DB_HOST`, `DB_PORT`, `DB_DATABASE`, `DB_USERNAME`, `DB_PASSWORD`, `DB_SOCKET`, `DB_URL`, `DB_SSLMODE` (`DB_SSL_MODE`), `DB_SSLROOTCERT` (`DB_SSL_ROOT_CERT`), `MYSQL_ATTR_SSL_CA` | The Server's database connection. See [database TLS](#database-tls). |

## Database TLS {#database-tls}

Set these on every Server replica and on every schema command
(`schema-bootstrap`, `schema-upgrade`, `schema-check`) that uses the same
database. PostgreSQL defaults to `prefer`. MySQL and MariaDB keep their
connection defaults when no mode is set. Neither default guarantees an
authenticated encrypted connection.

| `DB_SSLMODE` | PostgreSQL | MySQL / MariaDB |
| --- | --- | --- |
| `disable` | No TLS. | No TLS; conflicting TLS options are refused. |
| `allow`, `prefer` | Opportunistic TLS without an encryption or identity guarantee. | Refused. |
| `require` | Encryption required. | Encryption required. |
| `verify-ca` | Encryption and a trusted certificate chain required. | Refused: the Server doesn't offer chain verification without hostname verification. |
| `verify-full` | Encryption, trusted chain and matching hostname required. | Encryption, trusted chain and matching hostname required. |

`DB_SSL_MODE` aliases `DB_SSLMODE`; `DB_SSL_ROOT_CERT` aliases
`DB_SSLROOTCERT`. For certificate verification, mount a readable CA bundle at
the configured path in every Server container. `MYSQL_ATTR_SSL_CA`
can supply the CA for explicit MySQL/MariaDB `verify-full`. Conflicting
canonical, alias or URL settings refuse startup. Required TLS needs an explicit
TCP hostname, and Unix sockets are refused.

```dotenv
DB_CONNECTION=pgsql
DB_HOST=database.example.com
DB_SSLMODE=verify-full
DB_SSLROOTCERT=/run/database-ca/ca.pem
```

Use the certificate's DNS hostname. With Helm, configure
`externalDatabase.sslMode` and `externalDatabase.tls.existingSecret` / `caKey`.
Create the Secret before installation or upgrade. The chart mounts its CA in the
Server pods and in the schema-upgrade hook.

## Container logs

The Server writes its logs to standard error, so `docker logs` or `kubectl logs`
can collect them.

## Migration Notes

When migrating an older deployment, change the public name first and leave the
legacy name unset. If both are present, the `DW_*` value is the value operators
should reason about, and the legacy name should be removed.

```bash
# Before
WORKFLOW_SERVER_AUTH_DRIVER=token
WORKFLOW_SERVER_OPERATOR_TOKEN=operator-secret

# After
DW_AUTH_DRIVER=token
DW_OPERATOR_TOKEN=operator-secret
```

Run the server image with `DW_ENV_AUDIT_STRICT=1` after migration to catch
misspelled variables, stale aliases, and settings copied from older runbooks.
