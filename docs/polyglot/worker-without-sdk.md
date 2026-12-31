---
title: Write a Worker Without an SDK
description: Let dw write a small worker or client in Bash or Python, change one function, and run it where an SDK doesn't fit. Also what a worker in another language has to do.
tags:
  - workers
  - external-workers
  - polyglot
keywords:
  - bash worker
  - shell script worker
  - Avro JSON worker
  - worker without an SDK
---

# Write a Worker Without an SDK {#worker-without-sdk}

A cron job, a CI step or a small container sometimes has no room for an [SDK](../capabilities.md). `dw`
writes a script for these places. It speaks HTTP and JSON, and you change one function in it.

For everything else, use an SDK. A script can't do parallel steps, child workflows, updates, queries,
versioned changes, or cleanup after a cancellation.

## Let dw write it {#dw-scaffold}

This writes a worker for an activity, a worker for a workflow that calls it, and a client:

```bash
dw scaffold worker --kind=activity --type=greet --queue=demo
dw scaffold worker --kind=workflow --type=greeting --queue=demo
dw scaffold client --type=greeting --queue=demo
```

Start the Server and the workers, each in its own terminal:

```bash
dw server:start-dev
```

```bash
./greet-activity-worker.sh
```

```bash
./greeting-workflow-worker.sh
```

Then run the workflow:

```bash
./client.sh start hello-1 '["Ada"]'
./client.sh result hello-1     # "Hello, Ada!"
```

Bash scripts need curl and jq 1.7 or newer. With `--lang=python` you get Python scripts, which need Python
3.9 or newer and nothing else. The file `avro_json.sh` or `avro_json.py` beside them belongs to them, so
copy it too. `dw scaffold --help` lists the options.

The scripts connect to `dw server:start-dev`. For another Server, set `DURABLE_WORKFLOW_SERVER_URL`,
`DURABLE_WORKFLOW_AUTH_TOKEN` and `DURABLE_WORKFLOW_NAMESPACE`, and [turn on its JSON settings](#server-settings).

## Change the function {#handle}

**An activity's `handle()`** gets the arguments as a JSON array in `$1` and prints the result as JSON. When
a command in it fails, the activity fails, with the error output as the message. In Python, it gets and
returns values, and an exception makes the activity fail.

**A workflow's `handle()`** gets `{"arguments": [...], "results": [...]}` in `$1`, with one result for each
step that is done. It answers with the next step:

| Step | Its result, for the next call |
| --- | --- |
| `{"activity": "charge", "arguments": [25]}` | What the activity returned |
| `{"signal": "approval"}` | The arguments of the signal, for example `[true]` |
| `{"signal": "approval", "timeout_seconds": 300}` | The same, or `null` when the time is over |
| `{"sleep_seconds": 60}` | `null` |
| `{"complete": value}` or `{"fail": "message"}` | The workflow ends |

This workflow charges an order once somebody approves it. Write the scripts for it:

```bash
mkdir approval && cd approval
dw scaffold worker --kind=workflow --type=approval --queue=approvals
dw scaffold worker --kind=activity --type=charge --queue=approvals
dw scaffold client --type=approval --queue=approvals
```

Put this function into `approval-workflow-worker.sh`:

```bash
handle() {
  jq -c '.arguments[0] as $order | .results as $results
    | if ($results | length) == 0 then {signal: "approval", timeout_seconds: 300}
      elif $results[0] != [true] then {complete: "not approved"}
      elif ($results | length) == 1 then {activity: "charge", arguments: [$order]}
      else {complete: $results[1]} end' <<<"$1"
}
```

Start both workers. Then start an order and approve it:

```bash
./client.sh start order-1 '[25]'
./client.sh signal order-1 approval '[true]'
./client.sh result order-1     # "Hello, 25!", from the example activity
```

The worker calls `handle()` again for steps that are done, to check that they are the same. So decide
only from `$1`, and leave slow work such as HTTP requests to activities. A signal that comes before its
step isn't lost, and a wait goes on when the worker starts again.

## Good to know {#good-to-know}

- **Retries.** An activity is tried until it succeeds, or gives up with `give_up` (Python: `GiveUp`). For work
  that must not happen twice, such as a payment, add `"retry_policy": {"max_attempts": 1}` to its step.
- **Changed steps.** An open run keeps the steps it began with. If `handle()` now gives another one, the
  worker says which step it is and stops working on this run. Put the old step back, or use a new workflow type.
- **Cancellation.** The worker ends the run at once. An activity that is running finishes, but its result is dropped.
- **Numbers.** `7` is a whole number and `7.0` a decimal one. jq drops the `.0` when it calculates. Write
  `jq "$AVRO_JSON .[0] / 2 | double"` to keep it. The function `double` is in `avro_json.sh`.
- **Bytes** are written as `{"$type": "bytes", "base64": "AP8="}`.
- **Large values** in [external storage](../features/external-payload-storage.md) can't be read by these
  scripts. They stop and say so. Keep a worker with an SDK on the same queue, and it takes such tasks.

## Server settings {#server-settings}

`dw server:start-dev` has these settings on. On any other Server they are off, and a script names the
one it misses. Set them to `true` for what you use:

| You run | Settings |
| --- | --- |
| Activity workers | `DW_AVRO_JSON_ACTIVITY_ARGUMENTS_ENABLED`, `DW_AVRO_JSON_ACTIVITY_WORKER_INPUT_ENABLED`, `DW_AVRO_JSON_STRICT_ACTIVITY_WORKERS_ENABLED` |
| Workflow workers | `DW_AVRO_JSON_WORKFLOW_WORKER_INPUT_ENABLED`, `DW_AVRO_JSON_WORKFLOW_TASK_RESPONSES_ENABLED`, `DW_AVRO_JSON_STRICT_WORKFLOW_WORKERS_ENABLED` |
| `client.sh signal` | `DW_AVRO_JSON_SIGNAL_INPUT_ENABLED` |
| `client.sh update` | `DW_AVRO_JSON_UPDATE_INPUT_ENABLED` |
| `client.sh message` | `DW_AVRO_JSON_MESSAGE_STREAM_INPUT_ENABLED` |

With several Servers, set them on all of them before you start the first script. The Server must have a
[token](./server.md#authentication). It refuses these scripts when it runs without one.

## A worker in another language {#another-language}

The generated Python worker is a complete example in two files, together about 400 lines. Take it as the
pattern. The [worker protocol](./worker-protocol.md) describes each request. What matters for a worker that reads only JSON:

1. **Register as strict,** with `avro_json_strict_v1` in `capabilities`. Activity workers add
   `avro_json_activity_arguments_v2` and `activity_delivery_release_v1`. Workflow workers add
   `avro_json_workflow_task_responses_v2`.
2. **Check the answer** each time you register. Ask for tasks only if it has `avro_json_strict` with the
   same capability.
3. **Send `registration_token`** from this answer with every request.
4. **Admit an activity** with `/admit` before you run it.
5. **Renew its lease** every five seconds with `/renew-lease` while it runs, beside your code. In the
   cleanup of a cancelled run, a lease lasts at most 60 seconds, and less if the cleanup ends sooner. Without the renewal, the Server starts the
   activity again while it is still running. Send `/heartbeat` too if the workflow set a heartbeat timeout.
6. **Read every page of the history,** until `next_history_page_token` is `null`.
7. **Keep the order of a map's members,** when you read and when you write. Don't sort them.

A value looks like this, with one name for each type:

```json
{"codec": "avro-json", "value": {"value": {"durable_workflow.protocol.StringValue": {"string": "Ada"}}}}
```

The [value format](./avro-value-protocol.md) lists the types. The Server never sends such a worker a value
that it can't read. The task then waits for a worker with an SDK, and the
[contract](https://github.com/durable-workflow/server/blob/main/docs/contracts/avro-json-strict-mode.md)
lists every reason.

## JSON in the SDKs {#first-party-sdks}

SDKs send binary values. To see readable values in a proxy or a log, turn on JSON in the SDK and the
settings above on the Server. Nothing that is stored changes, so you can turn it off at any time.

| SDK | Option |
| --- | --- |
| Go | `AvroJSON: true` in `client.Config` and `worker.Config` |
| PHP | `avroJson: true` of the `Client` |
| Python | `avro_json=True` of the `Client` |
| Rust | `.avro_json(true)` on `Client::builder` |
| TypeScript | `avroJson: true` of the `Client` and the `Worker` |
