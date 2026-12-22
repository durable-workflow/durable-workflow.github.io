---
title: Avro JSON and strict JSON-only workers
sidebar_label: Avro JSON workers
description: Run a lightweight worker that reads and writes Avro JSON instead of binary Avro, and a strict worker that is never sent binary at all.
tags:
  - worker-protocol
  - external-workers
  - polyglot
keywords:
  - Avro JSON worker
  - JSON-only worker
  - strict worker
  - worker without an Avro library
---

# Avro JSON and strict JSON-only workers

Every payload in Durable Workflow is a value of the fixed
[Avro Value schema](/docs/polyglot/avro-value-protocol/). The first-party SDKs
send and receive it as binary Avro, `{"codec":"avro","blob":"…"}`, unless they
[opt in to Avro JSON](#first-party-sdks). A
lightweight worker, such as a script in a language without an Avro library, can
use the same values written as Avro JSON instead:

```json
{"codec": "avro-json", "value": {"value": {"durable_workflow.protocol.StringValue": {"string": "Ada"}}}}
```

Native Server 3.55.0 and later serve two kinds of such workers:

- An **opted-in worker** asks for Avro JSON and writes Avro JSON. The Server
  sends binary whenever a response cannot be converted, so this worker must
  still be able to decode binary Avro.
- A **strict worker** is never sent binary Avro. The Server sends it Avro JSON,
  or it sends nothing and leaves the task for a worker that reads binary. A
  strict worker needs no Avro library at all.

Storage, history, exports and replay stay binary in both cases. The Server
converts at the HTTP boundary and stores the same bytes an SDK would have
written, with every map in the order its writer sent it. See
[Map order](#map-order).

## Generate a script with `dw scaffold` {#dw-scaffold}

The quickest way to a strict worker is to let `dw` 2.39.0 or later write it, in
bash or in Python with only the standard library:

```bash
dw scaffold worker --lang=python --kind=activity --type=greet --queue=demo
dw scaffold worker --lang=bash --kind=workflow --type=greeting --queue=demo
dw scaffold client --lang=python --type=greeting --queue=demo
```

You edit one function, `handle()`. The rest of the script follows the rules on
this page: it registers as a strict worker, checks the confirmation each time
it registers, renews its lease while an activity runs, and waits longer each
time it has to register again. The scripts need Native Server 3.74.0 or later
with the settings below on, as they are in `dw server:start-dev`. A script names
any setting that's off. See
[Workers and clients without an SDK](/docs/polyglot/cli-reference/#scaffold)
for every option.

Read on to write a worker in another language, or to see why the scripts do
what they do.

## Switches and capabilities

Each switch is a Native startup setting. Each defaults to off and accepts
`true`, `false`, `1` or `0`. Any other value refuses startup, and so does a
switch that is on without the switches it requires.

| Setting | Since | What it turns on | Requires |
| --- | --- | --- | --- |
| `DW_AVRO_JSON_ACTIVITY_ARGUMENTS_ENABLED` | 3.43.0 | Activity `task.arguments` as Avro JSON on a provisional activity poll. | — |
| `DW_AVRO_JSON_ACTIVITY_WORKER_INPUT_ENABLED` | 3.55.0 | Avro JSON in an activity worker's writes: the completion `result`, the failure's `failure.details` and heartbeat `details`. | — |
| `DW_AVRO_JSON_STRICT_ACTIVITY_WORKERS_ENABLED` | 3.55.0 | Strict activity workers. | Both activity switches above |
| `DW_AVRO_JSON_WORKFLOW_WORKER_INPUT_ENABLED` | 3.55.0 | Avro JSON in every payload a workflow worker writes: workflow-task completion and checkpoint commands, the activity continuation's result and commands, and the query `result_envelope`. | — |
| `DW_AVRO_JSON_WORKFLOW_TASK_RESPONSES_ENABLED` | 3.55.0 | Every payload of a workflow-task response as Avro JSON: polls, history pages, query and update-validation tasks, carried polls and continuation history. | `DW_AVRO_JSON_WORKFLOW_WORKER_INPUT_ENABLED` |
| `DW_AVRO_JSON_STRICT_WORKFLOW_WORKERS_ENABLED` | 3.55.0 | Strict workflow workers. | Both workflow switches above |

A worker opts in with flat flags in the `capabilities` array of
`POST /api/worker/register`:

| Flag | Meaning |
| --- | --- |
| `avro_json_activity_arguments_v2` | Send activity arguments as Avro JSON, with every map in stored order. Used together with `activity_delivery_release_v1`, the provisional-delivery contract. |
| `avro_json_workflow_task_responses_v2` | Send workflow-task responses as Avro JSON, with every map in stored order. |
| `avro_json_activity_arguments_v1`, `avro_json_workflow_task_responses_v1` | The same projections, from Servers that predate version 2. |
| `avro_json_strict_v1` | Never send this worker binary Avro. |

The writes need no flag: with an input switch on, the Server accepts an
`avro-json` envelope in those members from any authenticated worker. With the
switch on and authentication enforced, cluster discovery
(`GET /api/cluster/info`) advertises `avro_json_activity_worker_input_v1` and
`avro_json_workflow_worker_input_v1` under `capabilities`, and the
`avro_json_activity_arguments` and `avro_json_workflow_task_responses`
descriptors under `worker_protocol.server_capabilities`. A Server that
advertises version 2 also advertises version 1, and a worker lists a version
2 flag only when its descriptor is advertised. Strict mode has no discovery
member. Its registration reply is the only answer a worker relies on.

### Client input

Other switches admit Avro JSON from clients that send signals, updates and
stream messages. They are independent of the worker switches and of each
other.

| Setting | Since | Route and member | Discovery member |
| --- | --- | --- | --- |
| `DW_AVRO_JSON_SIGNAL_INPUT_ENABLED` | 3.53.0 | `input` on `POST /api/workflows/{id}/signal/{name}` | `avro_json_signal_input_v1` |
| `DW_AVRO_JSON_SELECTED_RUN_SIGNAL_INPUT_ENABLED` | 3.54.0 | `input` on `POST /api/workflows/{id}/runs/{runId}/signal/{name}` | `avro_json_selected_run_signal_input_v1` |
| `DW_AVRO_JSON_SIGNAL_WITH_START_INPUT_ENABLED` | 3.54.0 | `signal_input` on `POST /api/workflows/{id}/signal-with-start/{name}`. The start `input` stays binary. | `avro_json_signal_with_start_input_v1` |
| `DW_AVRO_JSON_UPDATE_INPUT_ENABLED` | 3.56.0 | `input` on `POST /api/workflows/{id}/update/{name}` and `POST /api/workflows/{id}/runs/{runId}/update/{name}` | `avro_json_update_input_v1` |
| `DW_AVRO_JSON_MESSAGE_STREAM_INPUT_ENABLED` | 3.56.0 | `input` on `POST /api/workflows/{id}/message-streams/{stream}/messages` | `avro_json_message_stream_input_v1` |

Each discovery member appears under `capabilities` only while its switch is
on and authentication is enforced. Without it, send binary Avro on that route.
The caller must authenticate as an operator or admin. The `none` auth driver
gets `403 avro_json_requires_identity`.

- **Keys.** Signals and updates need a `request_id`. A stream message is
  keyed by its `message_id`.
- **Refusals.** Malformed, duplicate-name and repeated-member input is
  refused with `422` before anything is written.
- **Retries.** Signals and updates compare typed values, so a retry in either
  encoding, in any map order, returns the original receipt. A stream message
  compares the stored bytes: Avro JSON and binary with the same map order are
  the same message, but the same map in another order under the same
  `message_id` is `409 message_identity_conflict`, in either encoding.
- **Signal-with-start.** The key covers the signal name, the typed signal
  arguments and the workflow type, never the start input. A retry with
  another start input returns the original receipts, and the run keeps its
  first input. Use a new `request_id` for a different start.

## Map order

A map's stored order is the order its writer sent, in either encoding. A
binary blob is stored as sent. Avro JSON is stored with each map's entries in
the order of the JSON object's members, at every depth. Every Avro JSON
response writes each map's members in the order of the stored binary's
entries.

So a workflow that records a side effect or a local-activity result
`{"b": 1, "a": 2}` reads `b` first on every replay, through a binary worker
or an Avro JSON worker. A run can move between the two, in a mixed fleet or
after a rollback, and its maps keep one order.

- **Reading.** Keep the members in the order received. Python's `json`
  module and PHP's `json_decode` do. A worker that converts Avro JSON back to
  binary writes the members in that order and gets the stored bytes back.
- **Writing.** Send the members in your map's order. Don't sort them.
- **Version 2.** The `avro_json_workflow_task_responses_v2` and
  `avro_json_activity_arguments_v2` descriptors are the Server's promise of
  this order, both ways. Register the version 2 flags when they are
  advertised. Servers up to Native 3.56.0 wrote Avro JSON input in UTF-8 key
  order, so on those Servers a worker whose maps keep insertion order should
  write the values it reads back in process, such as side-effect and
  local-activity results, as binary.
- **Plain JSON.** The order holds for payload envelopes. The plain JSON
  `output` of `GET /api/workflows/{id}` shows a map's keys sorted.
- **Retries.** A retry must send its maps in the first request's order:
  stream messages and workflow-task completions compare the stored bytes.

## Three gates

A worker is sent Avro JSON, or treated as strict, only when all three gates
hold:

1. **The Server switch** for that surface is on.
2. **The worker authenticates** with a worker, operator or admin credential.
   Under the `none` auth driver nothing is converted, and a strict
   registration is refused.
3. **The registration row stores the flag** for the current incarnation, and
   the request carries that registration's `registration_token` in its JSON
   body. A request without the token is answered in binary, and a strict
   worker's poll without it is refused.

Nothing else creates this authority: no request header, discovery result,
saved poll receipt or capabilities digest.

## Registering a strict worker

The flags a strict registration needs depend on what it runs:

| Registration lists | Flags |
| --- | --- |
| Activity types only | `avro_json_strict_v1`, `avro_json_activity_arguments_v2` (or `_v1`), `activity_delivery_release_v1` |
| Workflow types only | `avro_json_strict_v1`, `avro_json_workflow_task_responses_v2` (or `_v1`) |
| Both | All four, and both strict switches on |

A Server that predates version 2 refuses a strict registration that lists
only the version 2 flags with `missing_capability`, so the worker never polls
a Server that may sort its maps.

A strict registration is accepted only when the Server can keep its promise
for every route that kind of worker uses. Otherwise the Server answers `409`
with `reason: "avro_json_strict_unavailable"`, writes no registration, and
names the condition in `detail`:

| `detail` | Condition |
| --- | --- |
| `strict_switch_off` | The strict switch the registration needs is off. |
| `identity_required` | The `none` auth driver is in use. |
| `workflow_phase_reserved` | The registration lists workflow types and only the activity strict switch is on. |
| `missing_capability` | A flag from the table above is missing. |
| `task_delivery_offers_unsupported` | The flags include `task_delivery_offers`. Offers deliver binary. |
| `worker_sessions_unsupported` | The capability manifest declares `worker_sessions` supported. Session delivery has no Avro JSON form. |

An accepted registration reply carries the strict confirmation. With only
the activity strict switch on, it is:

```json
{"avro_json_strict": {"capability": "avro_json_strict_v1", "version": 1, "phase": "activity"}}
```

With the workflow strict switch on, it is version 2. `phase` is `workflow`
when the registration lists workflow types, otherwise `activity`, and
`phases` lists every phase this Server serves:

```json
{"avro_json_strict": {"capability": "avro_json_strict_v1", "version": 2, "phase": "workflow", "phases": ["activity", "workflow"]}}
```

**Do not poll unless the reply carries this confirmation**, with `capability`
equal to `avro_json_strict_v1`. Check it on every registration, including a
re-registration after a Server restart or a rolling deployment. The reply's
`capabilities` list is not a confirmation: every Server echoes the flags it
stored, including an older Server that has never heard of strict mode and
would send binary. An older Server sends no `avro_json_strict` member, so a
worker that follows this rule stops before any binary payload can arrive.

## What a strict worker can expect

**Never binary.** Every payload in every answer is
`{"codec":"avro-json","value":…}`. A worker should still read `codec` on each
payload. If one is ever binary, for example after a downgrade, it must not
decode it. Test `codec`, not the presence of a `blob` key, because a map in
your own data can have a key with that name. The worker releases an activity
delivery with `POST /api/worker/activity-tasks/{task_id}/release`, which needs
no payload, and stops polling.

**Declines, not failures.** A task the strict worker cannot read is not
delivered to it. The Server returns the delivery to the queue with no attempt
spent, and the task stays pending and ready for any binary-capable worker on
the same queue. Strict mode never fails, retries, times out or drops user
work. A task's ordinary deadlines still apply, as they would to a task no
worker polls.

- A **transient** decline (codec contention, an authority read that times out,
  a registration replaced during encoding) leaves the task unmarked. A later
  poll may deliver it.
- A **deterministic** decline marks the task strict-ineligible with a reason.
  Later strict polls skip it before claiming, so it is not offered to a strict
  worker again. A budget mark records the bounds it was measured against.
  After an operator raises them, strict workers are offered the task again,
  and it is marked again if it still does not fit.

**Held polls.** A declined poll does not answer at once. It claims again,
skipping marked tasks, until it delivers a task or its own wait
(`timeout_seconds`, or the Server default) ends. After a transient decline it
waits briefly before claiming again. An empty answer is an ordinary empty
poll, never a signal to poll again immediately.

**Workflow tasks are checked at claim.** Before a strict workflow worker
leases a workflow task, the Server reads the run's whole history and checks
that every payload converts within the bounds. A strict worker therefore
never holds a lease whose later history page it cannot read. Query and
update-validation tasks are checked the same way, with their own arguments.
One it cannot read is skipped without a mark and is answered by a
binary-capable worker, or ends at its own deadline.

**Visible marks.** A strict-ineligible task shows in three places:

- **Describe.** An activity's entry in
  `GET /api/workflows/{id}/runs/{runId}/activities` carries
  `"avro_json_strict": {"eligible": false, "reason": "…"}`. A run's ready
  workflow task shows in `GET /api/workflows/{id}/runs/{runId}` as
  `"avro_json_strict": {"workflow_task": {"eligible": false, "reason": "…", "task_id": "…"}}`.
- **Task-queue diagnostics.** `GET /api/task-queues/{name}` carries
  `avro_json_strict` with `ineligible_ready_activity_tasks`,
  `ineligible_ready_workflow_tasks` and a count per reason.
- **Metric.** `GET /metrics` carries
  `dw_avro_json_strict_declines_total{reason}`, which counts every decline,
  transient (`reason="transient"`) or deterministic.

| `reason` | Cause | What raises the limit |
| --- | --- | --- |
| `arguments_not_inline` | The task's arguments are an external payload reference or another non-inline envelope. | — |
| `arguments_not_value` | The arguments are not one complete inline Value, for example a protected frame. | — |
| `arguments_over_budget` | The arguments' binary or Avro JSON envelope exceeds the inline bound, or the response exceeds `DW_MAX_PAYLOAD_BYTES`. | `DW_V2_LIMIT_PAYLOAD_SIZE_BYTES` or `DW_MAX_PAYLOAD_BYTES` |
| `response_over_budget` | The response fits `DW_MAX_PAYLOAD_BYTES`, but not the room left after the worker's capabilities-digest headers. For a workflow task, its first page, shortened to one event, still does not fit. | `DW_MAX_PAYLOAD_BYTES`, or smaller digest headers |
| `history_not_inline` | A payload in the run's history is an external reference or another non-inline envelope. | — |
| `history_not_value` | A history payload is not one complete inline Value, for example a protected frame. | — |
| `history_over_budget` | A history payload or one history event exceeds the inline bound or the history page budget. | `DW_V2_LIMIT_PAYLOAD_SIZE_BYTES` or `DW_MAX_PAYLOAD_BYTES` |
| `transient` | Only in the metric: a decline a later poll may not repeat. | — |

The difference between the two budget reasons matters when you size limits.
`arguments_over_budget` means the payload itself is too large as Avro JSON.
`response_over_budget` means the payload fits, and only the whole answer,
with the worker's own digest headers, does not.

**Other routes.**

- Offers and worker sessions are refused at registration. A claim for a strict
  registration that does not come from its own strict poll, such as a carried
  activity poll on a completion, is refused with
  `409 avro_json_strict_route_unsupported`.
- A strict worker's `…/history` page that cannot be sent as Avro JSON is
  refused with `503 avro_json_strict_unavailable`
  (`detail: "projection_unavailable"`). Retry the page.
- A completion is committed first. If its carried workflow poll cannot be
  converted, the task is returned to the queue and the reply comes without
  `workflow_poll`. Poll as usual.
- An activity continuation whose resumed workflow task the strict worker
  cannot read declines with `reason: "avro_json_projection"`, and the activity
  result is recorded as usual. Continuation history that cannot be converted
  answers `eligible: false` with the same reason. Admitting an activity
  records `ActivityStarted`, so before a version 2 continuation a strict
  worker reads `history_through_sequence` and `history_last_event_id` from
  the continuation history.

Keep at least one binary-capable worker on every queue that strict workers
serve. If a queue has only strict workers, a marked task waits, visibly, until
a binary-capable worker polls or an operator raises the limits.

## Rollout and rollback

Roll out in dependency order:

1. Upgrade every Server node to Native 3.55.0 or later, with every switch off.
2. Turn on the input switches, `DW_AVRO_JSON_ACTIVITY_WORKER_INPUT_ENABLED`
   and `DW_AVRO_JSON_WORKFLOW_WORKER_INPUT_ENABLED`. A worker that reads Avro
   JSON must be able to write it.
3. Turn on the response switches, `DW_AVRO_JSON_ACTIVITY_ARGUMENTS_ENABLED`
   and `DW_AVRO_JSON_WORKFLOW_TASK_RESPONSES_ENABLED`. Opted-in workers now
   receive Avro JSON, with binary fallback.
4. Turn on the strict switches, `DW_AVRO_JSON_STRICT_ACTIVITY_WORKERS_ENABLED`
   and `DW_AVRO_JSON_STRICT_WORKFLOW_WORKERS_ENABLED`.
5. Start the strict workers, with a binary-capable worker still on each
   queue.

Each step is a restart with the new environment. Startup refuses a switch
whose requirements are off, so a step cannot be taken out of order on one
node. On a cluster, finish a step on every node before the next: a strict
poll that reaches a node with its switch off is refused with
`strict_switch_off`, and nothing binary is sent.

Roll back in the reverse order, restarting on the same database:

1. Turn the strict switches off. A stored strict registration's polls are
   refused with `409 avro_json_strict_unavailable` (`strict_switch_off`)
   before any claim, and a new one is refused at registration. Marks stay on
   their tasks and are ignored: binary workers claim every task, marked or
   not.
2. Turn the response switches off. Opted-in workers receive binary again.
3. Stop the workers that write Avro JSON, then turn the input switches off.
   With an input switch off, an `avro-json` envelope in its members is refused
   with `422` and writes nothing.

No rows need converting in either direction. A Server older than 3.55.0 sends
no strict confirmation, so a strict worker that checks it never polls one.

## First-party SDKs

The SDKs write and read binary Avro by default. Each one can opt in to Avro
JSON on the routes a Server advertises. Use these releases or later:

| SDK | Release | Option |
| --- | --- | --- |
| Go | v1.4.0 | `client.Config{AvroJSON: true}` for a client, and `worker.Config{AvroJSON: true}` for a worker |
| PHP | 3.57.0 | `new Client(..., avroJson: true)`. A `Worker` uses its client's setting. The Laravel bridge reads `DURABLE_WORKFLOW_AVRO_JSON`, and the Symfony bundle reads `durable_workflow.avro_json`. |
| Python | 2.49.0 | `Client(..., avro_json=True)`. A `Worker` uses its client's setting. |
| Rust | 5.16.0 | `Client::builder(url).avro_json(true)`. A `Worker` uses its client's setting. |
| TypeScript | 0.1.1 | `avroJson: true` in the options of a `Client` or a `Worker` |

The option first shipped in Go v1.1.0, PHP 3.55.0, Python 2.47.0 and Rust
5.15.0. PHP 3.55.0 and Python 2.47.0 sort the maps of the workflow-task
responses they read as Avro JSON, and PHP 3.55.1 and Python 2.47.1 read those
responses as binary. Upgrade before you turn on
`DW_AVRO_JSON_WORKFLOW_TASK_RESPONSES_ENABLED`.

An SDK that has opted in does four things:

- **Reads discovery.** It sends Avro JSON only on a route whose member is
  advertised: signals and updates with a `request_id`, the signal-with-start
  `signal_input`, stream appends, and a worker's writes. Start input and query
  arguments have no switch, so they stay binary. Protected payloads and
  external references are never converted. The PHP and Python SDKs also keep
  side-effect and local-activity results binary, because workflow code has
  already read those values in their own key order.
- **Asks for Avro JSON responses in stored order.** Each SDK registers
  `avro_json_workflow_task_responses_v2` when the Server advertises it, which
  Native 3.57.0 and later do
  ([Server #1794](https://github.com/durable-workflow/server/issues/1794)). It
  converts every Avro JSON payload it receives back to binary in the order the
  members arrived, so it holds the stored bytes, as a binary worker does,
  before workflow code, replay or history checks see them
  ([Map order](#map-order)). Servers up to Native 3.56.0 advertise only version
  1 and stored Avro JSON input in sorted key order. There the PHP and Python
  SDKs, whose maps keep insertion order, register nothing and read binary. The
  Go and Rust SDKs, whose maps are always sorted, register
  `avro_json_workflow_task_responses_v1` instead.
- **Asks for Avro JSON activity arguments.** Activity arguments arrive as Avro
  JSON only on a provisional activity poll, so this needs provisional activity
  delivery (`activity_delivery_release_v1`). Every SDK worker with activities
  negotiates it by default, whether or not the option is on: Go from v1.4.0,
  PHP from 3.57.0 and Python from 2.49.0, as Rust already did. The worker
  admits each delivery before the activity runs. A worker that is shutting down
  releases a delivery it hasn't started, and an unanswered reservation expires
  on the Server; either way the next worker runs it as attempt 1, with no
  failure or retry recorded. With the option on, the SDK then registers
  `avro_json_activity_arguments_v2` where the Server advertises it, which
  Native 3.57.0 and later do with `DW_AVRO_JSON_ACTIVITY_ARGUMENTS_ENABLED`
  set. It converts the arguments back to binary in member order before the
  activity reads them. On Servers that advertise only version 1, the Go and
  Rust SDKs register `avro_json_activity_arguments_v1` and the PHP and Python
  SDKs register nothing. An activity reads the same values as on a binary
  worker. In PHP and Python, `{"b":1,"a":2}` reaches the activity as `b, a`.
  Go and Rust maps have no member order of their own.
- **Falls back to binary on its own.** If a payload can't be converted
  locally, the SDK sends binary. If a Server answers `422` with
  `unsupported_payload_codec`, for example a node whose switch is still off
  during a rolling deployment, the SDK resends the same request once as binary
  under the same key or lease. That `422` wrote nothing, so the resend is the
  first write. The route then stays binary until the SDK reads discovery
  again.

SDK workers are opted-in workers, never strict workers. They keep their binary
codec, so the Server's binary fallback always reaches them. Strict mode is for
workers without an Avro library, like the example below.

Results, histories and exports are the same whether an SDK has opted in or
not, so turning the option on or off needs no migration and doesn't affect
replay.

## Example: standard-library Python workers

This shorter version of what [`dw scaffold`](#dw-scaffold) writes shows the
requests a strict worker makes. It leaves out lease renewal, retries after a
lost connection and clean shutdown, so use the generated scripts for real work.

These workers use only the Python standard library: no `avro` or `fastavro`
module. The activity worker runs `greet`. The workflow worker runs `greeting`,
which schedules `greet` with the workflow's input and completes with the
activity's result. Neither ever receives binary Avro. They register the version
2 flags, so they need Native Server 3.57.0 or later.

Start a Server with every switch on. The published image stores its data in
SQLite inside the container:

```bash
docker run --rm -p 8080:8080 \
  -e DW_AUTH_TOKEN=dev-token \
  -e DW_AVRO_JSON_ACTIVITY_ARGUMENTS_ENABLED=true \
  -e DW_AVRO_JSON_ACTIVITY_WORKER_INPUT_ENABLED=true \
  -e DW_AVRO_JSON_STRICT_ACTIVITY_WORKERS_ENABLED=true \
  -e DW_AVRO_JSON_WORKFLOW_WORKER_INPUT_ENABLED=true \
  -e DW_AVRO_JSON_WORKFLOW_TASK_RESPONSES_ENABLED=true \
  -e DW_AVRO_JSON_STRICT_WORKFLOW_WORKERS_ENABLED=true \
  %%artifact.serverDockerHubImage%%
```

Save the shared helpers as `strict_json.py`. They convert between Python
values and Avro JSON, and register a worker only when the Server confirms
strict mode:

```python
"""Avro JSON helpers and a strict worker's HTTP client, standard library only."""
import http.client
import json
import os
import time
import urllib.parse
import uuid

SERVER = urllib.parse.urlparse(os.environ.get("DW_SERVER_URL", "http://localhost:8080"))
TOKEN = os.environ["DW_AUTH_TOKEN"]
QUEUE = os.environ.get("DW_TASK_QUEUE", "json-only")
P = "durable_workflow.protocol."


def call(path, body):
    """POST a worker-protocol request and return (status, answer)."""
    connection = http.client.HTTPConnection(SERVER.hostname, SERVER.port or 80, timeout=60)
    connection.request("POST", path, body=json.dumps(body), headers={
        "authorization": "Bearer " + TOKEN, "content-type": "application/json",
        "accept": "application/json", "x-namespace": "default",
        "x-durable-workflow-protocol-version": "1.20"})
    response = connection.getresponse()
    raw = response.read().decode()
    return response.status, (json.loads(raw) if raw else None)


def register(body, phase):
    """Register, and refuse to poll without the strict confirmation."""
    # Strict workers declare no worker sessions: their delivery is binary.
    body["capability_manifest"] = {feature: {"supported": False, "minimum_protocol_version": "1.18"}
                                   for feature in ("local_activities", "worker_sessions", "sticky_execution")}
    status, answer = call("/api/worker/register", body)
    assert status == 201, (status, answer)
    confirmation = answer.get("avro_json_strict") or {}
    if confirmation.get("capability") != "avro_json_strict_v1" or confirmation.get("phase") != phase:
        raise SystemExit(f"no strict confirmation, so no poll: {answer}")
    return answer["registration_token"]


def poll(kind, registration, token):
    """Poll once and return (task, token). A stale registration registers again,
    which checks the strict confirmation again."""
    status, answer = call(f"/api/worker/{kind}-tasks/poll", {
        "worker_id": registration["worker_id"], "task_queue": QUEUE, "timeout_seconds": 30,
        "poll_request_id": str(uuid.uuid4()), "registration_token": token})
    assert status == 200, (status, answer)
    if answer.get("poll_status") == "stale_worker_registration":
        time.sleep(5)
        return None, register(registration, kind)
    return answer.get("task"), token


def binary_payloads(node):
    """Paths of binary Avro payloads in an answer. A strict worker gets none."""
    found = []
    if isinstance(node, dict):
        if node.get("codec") == "avro":
            return ["$"]
        for key, value in node.items():
            # The Server describes its features under this key, and some of the
            # descriptions name the codec "avro". They aren't payloads.
            if key != "server_capabilities":
                found += [f"{key}.{path}" for path in binary_payloads(value)]
    elif isinstance(node, list):
        for index, value in enumerate(node):
            found += [f"{index}.{path}" for path in binary_payloads(value)]
    return found


def decode(envelope):
    """An {"codec":"avro-json","value":...} envelope as a Python value."""
    assert envelope["codec"] == "avro-json", envelope
    return _from_datum(envelope["value"])


def _from_datum(datum):
    inner = datum["value"]
    if inner is None:
        return None
    (branch, record), = inner.items()
    kind = branch[len(P):]
    if kind == "BooleanValue":
        return record["boolean"]
    if kind == "LongValue":
        return int(record["long"])
    if kind == "DoubleValue":
        return float(record["double"])
    if kind == "StringValue":
        return record["string"]
    if kind == "BytesValue":
        return record["bytes"].encode("latin-1")
    if kind == "ArrayValue":
        return [_from_datum(item) for item in record["items"]]
    if kind == "MapValue":
        return {key: _from_datum(item) for key, item in record["entries"].items()}
    raise ValueError(f"unknown Value branch {branch}")


def encode(value):
    """A Python value as an {"codec":"avro-json","value":...} envelope."""
    return {"codec": "avro-json", "value": _to_datum(value)}


def _to_datum(value):
    if value is None:
        return {"value": None}
    if isinstance(value, bool):
        return {"value": {P + "BooleanValue": {"boolean": value}}}
    if isinstance(value, int):
        return {"value": {P + "LongValue": {"long": value}}}
    if isinstance(value, float):
        return {"value": {P + "DoubleValue": {"double": value}}}
    if isinstance(value, str):
        return {"value": {P + "StringValue": {"string": value}}}
    if isinstance(value, bytes):
        return {"value": {P + "BytesValue": {"bytes": value.decode("latin-1")}}}
    if isinstance(value, (list, tuple)):
        return {"value": {P + "ArrayValue": {"items": [_to_datum(item) for item in value]}}}
    if isinstance(value, dict):
        return {"value": {P + "MapValue": {"entries": {str(key): _to_datum(item) for key, item in value.items()}}}}
    raise TypeError(f"{type(value).__name__} has no Value branch")
```

Save the activity worker as `activity_worker.py`:

```python
"""A strict activity worker: it never receives binary Avro."""
import uuid

from strict_json import QUEUE, binary_payloads, call, decode, encode, poll, register

registration = {
    # One ID per process. Two processes that share one take each other's work.
    "worker_id": f"json-only-activities-{uuid.uuid4()}", "task_queue": QUEUE, "runtime": "python",
    "supported_workflow_types": [], "supported_activity_types": ["greet"],
    "capabilities": ["avro_json_strict_v1", "avro_json_activity_arguments_v2", "activity_delivery_release_v1"],
}
token = register(registration, phase="activity")
print("registered for greet", flush=True)

while True:
    task, token = poll("activity", registration, token)
    if not task:
        continue  # an empty answer is an ordinary empty poll
    path = f"/api/worker/activity-tasks/{task['task_id']}"
    fence = {"lease_owner": task["lease_owner"], "activity_attempt_id": task["activity_attempt_id"],
             "registration_token": token}
    if binary_payloads(task):
        # Never decode binary: release the delivery and stop polling.
        call(path + "/release", fence)
        raise SystemExit("binary payload: released and stopped")
    status, admitted = call(path + "/admit", fence)
    assert status == 200, (status, admitted)
    name, = decode(task["arguments"])
    status, done = call(path + "/complete", {**fence, "result": encode(f"Hello, {name}!")})
    assert status == 200 and done["recorded"], (status, done)
    print("completed", task["activity_type"], "for", name, flush=True)
```

Save the workflow worker as `workflow_worker.py`:

```python
"""A strict workflow worker: it reads and writes Avro JSON only."""
import uuid

from strict_json import QUEUE, binary_payloads, call, poll, register

registration = {
    "worker_id": f"json-only-workflows-{uuid.uuid4()}", "task_queue": QUEUE, "runtime": "python",
    "supported_workflow_types": ["greeting"], "supported_activity_types": [],
    "capabilities": ["avro_json_strict_v1", "avro_json_workflow_task_responses_v2"],
}
token = register(registration, phase="workflow")
print("registered for greeting", flush=True)


def history(task):
    """Every history event of the task, following the page token."""
    events, page_token = list(task.get("history_events", [])), task.get("next_history_page_token")
    while page_token:
        status, page = call(f"/api/worker/workflow-tasks/{task['task_id']}/history", {
            "lease_owner": task["lease_owner"], "workflow_task_attempt": task["workflow_task_attempt"],
            "next_history_page_token": page_token, "registration_token": token})
        assert status == 200 and not binary_payloads(page), (status, page)
        events += page["history_events"]
        page_token = page.get("next_history_page_token")
    return events


while True:
    task, token = poll("workflow", registration, token)
    if not task:
        continue
    assert not binary_payloads(task), "a strict worker is never sent binary"
    completed = [event for event in history(task) if event["event_type"] == "ActivityCompleted"]
    if completed:
        # The activity's result is already an Avro JSON envelope: return it.
        commands = [{"type": "complete_workflow", "result": completed[-1]["payload"]["result"]}]
    else:
        # The workflow's arguments are already Avro JSON: pass them on.
        commands = [{"type": "schedule_activity", "activity_type": "greet", "arguments": task["arguments"]}]
    status, done = call(f"/api/worker/workflow-tasks/{task['task_id']}/complete", {
        "lease_owner": task["lease_owner"], "workflow_task_attempt": task["workflow_task_attempt"],
        "commands": commands, "registration_token": token})
    assert status == 200 and done["recorded"], (status, done)
    print("completed", task["workflow_id"], "with", commands[0]["type"], flush=True)
```

Run each worker in its own terminal, in the directory that holds the three
files:

```bash
export DW_AUTH_TOKEN=dev-token
python3 activity_worker.py
```

```bash
export DW_AUTH_TOKEN=dev-token
python3 workflow_worker.py
```

`DW_SERVER_URL` (default `http://localhost:8080`) and `DW_TASK_QUEUE`
(default `json-only`) select another Server or queue. Start a workflow and
read its result:

```bash
curl -sS -X POST http://localhost:8080/api/workflows \
  -H 'Authorization: Bearer dev-token' \
  -H 'X-Durable-Workflow-Control-Plane-Version: 2' \
  -H 'Content-Type: application/json' \
  -d '{"workflow_id":"hello-ada","workflow_type":"greeting","task_queue":"json-only","input":["Ada"]}'

curl -sS http://localhost:8080/api/workflows/hello-ada \
  -H 'Authorization: Bearer dev-token' \
  -H 'X-Durable-Workflow-Control-Plane-Version: 2'
```

The run's `status` is `completed` and its `output` is `Hello, Ada!`. The
workers print:

```text
registered for greet
completed greet for Ada
```

```text
registered for greeting
completed hello-ada with schedule_activity
completed hello-ada with complete_workflow
```

A real workflow worker replays the whole history on every task, as an SDK
does. This one only looks for the activity's result, which is enough for a
two-step workflow.

## Contracts

The Server repository holds the normative contracts:

- [Avro JSON strict mode](https://github.com/durable-workflow/server/blob/main/docs/contracts/avro-json-strict-mode.md)
- [Avro JSON arguments on provisional activity polls](https://github.com/durable-workflow/server/blob/main/docs/contracts/avro-json-activity-poll.md)
- [Avro JSON workflow-task responses](https://github.com/durable-workflow/server/blob/main/docs/contracts/avro-json-workflow-task-responses.md)
- [Avro JSON ingress](https://github.com/durable-workflow/server/blob/main/docs/contracts/avro-json-ingress.md), for worker, signal, update and stream input

## Related guides

- [Worker Protocol](/docs/polyglot/worker-protocol/) defines the polls,
  leases and completions these workers use.
- [Avro Value protocol](/docs/polyglot/avro-value-protocol/) defines the
  Value schema that both encodings carry.
- [Server Config Reference](/docs/polyglot/server-config-reference/#native-server-3x)
  lists every Native setting.
