---
sidebar_position: 8
tags:
  - sample-app
  - Laravel
  - message-streams
  - Waterline
keywords:
  - sample app
  - Laravel consumer
  - AI workflow sample
  - Waterline dashboard
---

# Sample App

https://github.com/durable-workflow/sample-app

The Sample App holds standard applications, one for each language and
framework. Each app uses its language's Durable Workflow SDK against a
Durable Workflow Server, and every app implements the same order-approval
workflow, so you can compare them.

| App | Language | Framework |
| --- | --- | --- |
| [`go-laravel`](https://github.com/durable-workflow/sample-app/tree/main/apps/go-laravel) | Go | Laravel for Go |
| [`go-nethttp`](https://github.com/durable-workflow/sample-app/tree/main/apps/go-nethttp) | Go | `net/http` |
| [`php-laravel`](https://github.com/durable-workflow/sample-app/tree/main/apps/php-laravel) | PHP | Laravel, service mode |
| [`python-django`](https://github.com/durable-workflow/sample-app/tree/main/apps/python-django) | Python | Django |
| [`rust-axum`](https://github.com/durable-workflow/sample-app/tree/main/apps/rust-axum) | Rust | axum |
| [`rust-laravel`](https://github.com/durable-workflow/sample-app/tree/main/apps/rust-laravel) | Rust | Laravel for Rust |

Clone the repository or
[open it in GitHub Codespaces](https://codespaces.new/durable-workflow/sample-app?quickstart=1&ref=main),
then run an app with `scripts/dev`:

```bash
scripts/dev list           # the apps and their ports
scripts/dev python-django  # Server + Waterline, then the app and its worker
```

Each app's README lists the files to read first. The
[apps README](https://github.com/durable-workflow/sample-app/blob/main/apps/README.md)
describes the shared scenario and the contract every app implements. For a
first workflow in one SDK, use the
[Durable Workflow 2.0 Quickstart](/docs/quickstart/).

## Embedded Laravel gallery {#embedded-laravel-gallery}

The rest of this page documents the embedded Laravel gallery: a Laravel 13
application on the embedded Durable Workflow 2.0 engine. It was retired from
the repository's main branch, and these instructions use commit
[`181454c`](https://github.com/durable-workflow/sample-app/tree/181454c522448ea756ef1dc4e40137585f296ce2),
the last commit that contains it. The gallery no longer changes. The embedded
Laravel library it runs on is frozen: it gets security fixes but no new
features. To move an embedded application to service mode, follow
[Move a Laravel app to service mode](/docs/laravel-adoption/).

> Looking for the Laravel 12 / Durable Workflow 1.x version? It's preserved on the [`Laravel-12` branch](https://github.com/durable-workflow/sample-app/tree/Laravel-12). Older blog posts and tutorials that reference v1 patterns (e.g. `Workflow\Workflow`, `yield activity(...)`, `Workflow\Activity`) target that branch.

### Sample gallery

Each entry in the gallery names the pattern surface the sample teaches,
the workflow class that exercises it, the artisan command that runs it,
and the Waterline screen that proves the run committed.

| Pattern | Workflow class | Command | Waterline screen |
|---------|----------------|---------|------------------|
| Smallest deterministic v2 workflow | `App\Workflows\Simple\SimpleWorkflow` | `php artisan app:workflow` | Run list → run detail with two activity events and a `WorkflowCompleted` event |
| Durable elapsed-time measurement without replay drift | `App\Workflows\Elapsed\ElapsedTimeWorkflow` | `php artisan app:elapsed` | Run detail showing two `SideEffectRecorded` events for `sideEffect` clock reads bracketing a `TimerFired` event |
| Coordination across Laravel app boundaries | `App\Workflows\Microservice\MicroserviceWorkflow` | `php artisan app:microservice` | Run detail showing activity events with task-queue routing across the app and microservice workers |
| Browser automation with captured artifacts | `App\Workflows\Playwright\CheckConsoleErrorsWorkflow` | `php artisan app:playwright` | Run detail showing the Playwright activity, the FFmpeg activity, and the cleanup activity in order |
| Webhook-started workflow with a signal wait | `App\Workflows\Webhooks\WebhookWorkflow` | `php artisan app:webhook` | Run detail showing `WorkflowStarted` from the webhook ingress and a `SignalReceived` event for `ready` |
| AI activity loop with durable retry/validation | `App\Workflows\Prism\PrismWorkflow` | `php artisan app:prism` | Run detail showing repeated activity attempts and the `ActivityCompleted` that satisfies the validator |
| Signal-driven AI agent with saga compensation | `App\Workflows\Ai\AiWorkflow` | `php artisan app:ai` | Run detail showing a message-stream reference, update history, and the compensation activities recorded after a saga failure |
| Long-lived conversation with human approval and continue-as-new | `App\Workflows\Conversation\ConversationWorkflow` | `php artisan app:conversation` | Run list showing one run per generation; run detail showing `SignalReceived` events for `message` and `decision`, the model and reply activities, and a continued run |

The Waterline screen column names the events you should expect to see
in a healthy run; if your local run is missing one, that gap is the
fastest way to localize a worker-side or environment problem.

### Pattern-page cross-links

The pattern pages on this site link directly into the sample workflow
that exercises each surface. Use this table to jump from a pattern
page to the matching runnable workflow.

| Pattern page | Sample workflow |
|--------------|-----------------|
| [Sagas](/docs/features/sagas) | `App\Workflows\Ai\AiWorkflow` (`php artisan app:ai`) |
| [Signals](/docs/features/signals) | `App\Workflows\Webhooks\WebhookWorkflow` (`php artisan app:webhook`) |
| [Message Streams](/docs/features/message-streams) | `App\Workflows\Ai\AiWorkflow` (`php artisan app:ai`) |
| [Continue As New](/docs/features/continue-as-new) | `App\Workflows\Conversation\ConversationWorkflow` (`php artisan app:conversation`) |
| [Conversational Workflow Reference](/docs/conversational-workflows) | `App\Workflows\Conversation\ConversationWorkflow` (`php artisan app:conversation`) |
| [Child Workflows](/docs/features/child-workflows) | No dedicated gallery entry yet. Use the child-workflow guide. |
| [Side Effects](/docs/features/side-effects) | `App\Workflows\Elapsed\ElapsedTimeWorkflow` (`php artisan app:elapsed`) |
| [Webhooks](/docs/features/webhooks) | `App\Workflows\Webhooks\WebhookWorkflow` (`php artisan app:webhook`) |
| [MCP Workflows](/docs/mcp-workflows) | every gallery entry, exposed through `config/workflow_mcp.php` |

**Step 1**

Fork this repository. Push a branch to your fork that points at commit
`181454c`, then create a codespace on your fork from that branch.

```bash
git clone https://github.com/<your-account>/sample-app.git
cd sample-app
git push origin 181454c522448ea756ef1dc4e40137585f296ce2:refs/heads/embedded-laravel
```

![image](https://user-images.githubusercontent.com/1130888/233664377-f300ad50-5436-4bb8-b172-c52e12047264.png)

**Step 2**

Once the codespace has been created, wait for the codespace to build. This should take between 5 to 10 minutes.

**Step 3**

Once it is done. You will see the editor and the terminal at the bottom.

![image](https://user-images.githubusercontent.com/1130888/233665550-1a4f2098-2919-4108-ac9f-bef1a9f2f47c.png)

**Step 4**

Run composer install.

```bash
composer install
```

**Step 5**

Run the init command to setup the app, install extra dependencies and run the migrations.

```bash
php artisan app:init
```

The sample app's `php artisan migrate` path picks up the workflow and Waterline package migrations directly, so all tables and Waterline saved views are ready after the normal install.

**Step 6**

Start the queue worker. This will enable the processing of workflows and activities.

```bash
php artisan queue:work
```

In your own application, set the worker's job timeout as described in [Worker timeout](/docs/installation/#worker-timeout).

When you want to prove the repair loop itself without waiting for a busy queue worker to hit another `Looping` cycle, run one explicit recovery sweep from a second terminal:

```bash
php artisan workflow:v2:repair-pass
```

That command uses the same scan and backoff policy as the worker loop. It is useful after fixing a local queue/backend issue, while validating a lost-task scenario in the sample app, or when a low-traffic codespace would otherwise take a while to hit another loop pass. Add `--run-id=...` to limit the sweep to one or more selected runs during an experiment, or `--instance-id=...` when the whole instance should stay in scope.

**Step 7**

Create a new terminal window.

![image](https://user-images.githubusercontent.com/1130888/233666917-029247c7-9e6c-46de-b304-27473fd34517.png)

**Step 8**

Start the example workflow inside the new terminal window.

```bash
php artisan app:workflow
```

**Step 9**

You can view the waterline dashboard at https://[your-codespace-name]-80.preview.app.github.dev/waterline/dashboard.

![image](https://user-images.githubusercontent.com/1130888/233669600-3340ada6-5f73-4602-8d82-a81a9d43f883.png)

Waterline is the durable-state view. It answers whether a workflow started,
which run is current, which typed history events were committed, which waits
are open, and which operator actions are available. Worker-side telemetry is
separate: poll latency, task duration, exporter setup, custom application
metrics, and worker process errors come from the PHP worker logs or from the
SDK metrics endpoint of an external worker.

| Surface | Answers | Sample check |
| --- | --- | --- |
| Waterline and history export | Durable workflow status, history, retries, waits, signals, updates, failures, and operator actions | Open `/waterline/dashboard`, then export the selected run history |
| Worker logs | PHP queue worker process errors and application log lines | Tail `storage/logs/laravel.log` while `php artisan queue:work` is running |
| SDK metrics | External worker/client request counts, poll latency, and task duration | Scrape the SDK worker's Prometheus/OpenMetrics endpoint |

For a Python worker, install the Prometheus extra and expose the worker metrics
from that worker process:

```bash
pip install 'durable-workflow[prometheus]'
```

```python
from prometheus_client import start_http_server

from durable_workflow import Client, PrometheusMetrics, Worker

metrics = PrometheusMetrics()
start_http_server(9102)

async with Client("http://localhost:8080", token="secret", metrics=metrics) as client:
    worker = Worker(
        client,
        task_queue="default",
        workflows=[GreeterWorkflow],
        activities=[greet],
        metrics=metrics,
    )
    await worker.run()
```

Replace `GreeterWorkflow` and `greet` with the workflow and activity handlers
registered by that worker.

Scrape `:9102/metrics` for `durable_workflow_worker_*` and
`durable_workflow_client_*` series. Those metrics explain worker runtime
performance; Waterline remains the source of truth for the committed workflow
history.

Waterline's detail screen includes an "Export History" action for the selected run. When the detail screen is showing the instance's current run, that button uses the instance-scoped current-run export route; historical run detail keeps using the explicit `/runs/{runId}/history-export` path. You can also export the same replay/debug bundle from the sample app terminal:

```bash
php artisan workflow:v2:history-export {workflow-instance-id} --run-id={workflow-run-id} --output=storage/app/workflow-history/example.json --pretty
```

The export includes a SHA-256 integrity checksum. Set `DW_V2_HISTORY_EXPORT_SIGNING_KEY` and `DW_V2_HISTORY_EXPORT_SIGNING_KEY_ID` in the app environment when another system needs to verify the exported bundle with an HMAC signature.

The exported `selected_run` block includes `waits_projection_source`, `timeline_projection_source`, `timers_projection_source`, and `lineage_projection_source`. The exported `links` block also includes `projection_source`, and the `links.parents` / `links.children` sections come from the selected run's typed lineage history first, so child-workflow and continue-as-new relationships remain visible in the bundle even if mutable link rows have drifted during a local experiment. When a lineage row is surviving only through older mutable compatibility data, the bundle now marks that entry with `history_authority = mutable_open_fallback` and `diagnostic_only = true` instead of silently rehydrating extra link metadata during export.

### AI Workflow Message Streams

Repeated AI or human-input workflows should use the first-class v2 message
stream facade as their authoring pattern:

```php
$reply = $this->inbox('ai.assistant')->receiveOne();

$this->outbox('ai.assistant')->sendReference(
    targetInstanceId: $this->workflowId(),
    payloadReference: $storedReplyReference,
    correlationId: $requestId,
);
```

Keep app-owned payload storage for large request/response bodies, then pass
the stored reference through the stream. Do not teach new sample workflows to
write `workflow_messages`, `MessageStreamCursor`, or `MessageService` calls
directly. See [Message Streams](/docs/features/message-streams) for the
stable v2 inbox/outbox contract.

**Step 10**

Run the workflow and activity tests.

```bash
vendor/bin/phpunit
```

That's it! You can now create and test workflows.

### AI Client MCP Server

The sample app also exposes a Laravel MCP server at `/mcp/workflows`. This is the reference AI-client surface for Durable Workflow v2: it gives agents structured workflow discovery, start, status, output, recent typed history, and failure facts without requiring them to scrape Waterline.

For the detailed MCP endpoint and tool contract, see
[MCP Workflow Surface](/docs/mcp-workflows). For the broader AI-assisted
development contract, including v2 LLM manifests, CLI exit codes, Waterline
exports, and SDK references, see
[AI-assisted development](/docs/ai-assisted-development).

The MCP server is registered from `routes/ai.php` by the Laravel MCP package. The exposed workflow keys live in `config/workflow_mcp.php`; each entry can include the workflow class plus discovery metadata such as a description, credential requirements, and expected arguments.

Default tools:

| Tool | Purpose |
| --- | --- |
| `list_workflows` | Lists configured workflow keys, credential requirements, v2 status values, and optionally recent runs. |
| `start_workflow` | Starts a configured v2 workflow and returns `workflow_id`, `run_id`, status, business key, and command outcome. |
| `get_workflow_result` | Polls the current or selected run and returns status, output, visibility metadata, and latest failure summary. |
| `get_workflow_history` | Returns a bounded tail of typed v2 history events and latest durable failures for debugging. |
| `diagnose_workflow` | Classifies a selected run with structured facts, root cause, remediation, and next actions. |
| `repair_workflow` | Requests the built-in v2 repair command and returns a structured accepted, refused, or not-needed mutation result. |

A typical agent loop is:

```json
{"tool": "list_workflows", "arguments": {"show_recent": true, "limit": 5}}
{"tool": "start_workflow", "arguments": {"workflow": "simple", "business_key": "demo-001"}}
{"tool": "get_workflow_result", "arguments": {"workflow_id": "<workflow_id>"}}
{"tool": "get_workflow_history", "arguments": {"run_id": "<run_id>", "limit": 25}}
```

Use `simple` or `elapsed` for no-credential smoke tests. The `prism` workflow is intentionally exposed as an AI example, but it requires `OPENAI_API_KEY` before a worker can complete it.
