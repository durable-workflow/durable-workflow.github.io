---
title: Client and Worker Capabilities
description: Compare CLI, Go SDK, PHP SDK, Python SDK, Rust SDK, and TypeScript SDK client and worker capabilities.
---

# Client and Worker Capabilities

Choose a surface for what the process needs to do. The `dw` CLI and the
first-party Go, PHP, Python, Rust, and TypeScript SDKs share the v2 control-plane and worker
contracts, but their operator, client, and worker roles are not identical.

This all-client guide remains at the original
`/docs/polyglot/cli-python-parity/` route so existing links keep working.

## Capability comparison

| Capability | `dw` CLI | Go SDK | PHP SDK | Python SDK | Rust SDK | TypeScript SDK |
| --- | --- | --- | --- | --- | --- | --- |
| Workflow lifecycle | **Supported:** start, list, inspect, wait, cancel, terminate, and archive operator commands. [Commands](./cli-reference.md#workflow-commands) | **Partial:** start (typed or by name), select a run by workflow ID, describe, await results, cancel, and terminate through `client` and `Handle`. It lists workflows and runs with page iterators. It does not archive runs. [Client](./go.md#client) | **Supported:** start, describe, list, await results, cancel, terminate, and archive through `Client` and `WorkflowHandle`. [Lifecycle evidence](./php.md#lifecycle-updates-schedules-and-visibility) | **Supported:** start, list/describe, await results, cancel, terminate, and archive through the async client. [Workflow operations](./python.md#workflow-operations) | **Partial:** start, describe, await results, cancel, and terminate through `Client` and `WorkflowHandle`. It does not archive runs. [Terminal operations](./rust.md#cancel-terminate-and-handle-terminal-outcomes) | **Partial:** start, select a run by workflow ID, describe, await results, cancel, request cancellation, terminate, and read history through `Client` and `WorkflowHandle`, and list workflows. It does not archive runs. [Client](./typescript.md#client) |
| Signals | **Supported:** send by workflow ID or selected run. [Commands](./cli-reference.md#workflow-commands) | **Supported:** typed client sends, request keys with saved prepared retries, signal-with-start, workflow signal waits and handlers, and signals to other workflows from workflow code. [Signals](./go.md#signals) | **Supported:** client and handle send methods, signal-with-start, worker signal history, and signals to other workflows from workflow code. [PHP API](./php.md#lifecycle-updates-schedules-and-visibility) | **Supported:** async client sends, signal-with-start, workflow signal handlers, and signals to other workflows from workflow code. [Messages](./python.md#signals-queries-and-updates) | **Supported:** client and handle sends, signal-with-start, worker signal handling, and signals to other workflows from workflow code. [Rust API](https://rust.durable-workflow.com/) | **Supported:** handle sends with request keys, signal-with-start, workflow signal waits and handlers, and signals to other workflows from workflow code. [Signals](./typescript.md#signals) |
| Queries | **Supported:** execute a named read-only query with structured output. [Commands](./cli-reference.md#workflow-commands) | **Supported:** typed client queries and replayed worker query handlers on Native Server 3.30.0 or later. [Queries](./go.md#queries) | **Supported:** client and handle queries plus registered worker query handlers. [PHP API](./php.md#lifecycle-updates-schedules-and-visibility) | **Supported:** async client queries plus replayed worker query handlers. [Messages](./python.md#signals-queries-and-updates) | **Supported:** client queries and replayed worker query handlers when runtime discovery advertises query-task support. [Rust API](https://rust.durable-workflow.com/) | **Supported:** handle queries and replayed worker query handlers. [Queries](./typescript.md#queries) |
| Updates | **Supported:** submit and wait for accepted or completed outcomes. [Commands](./cli-reference.md#workflow-commands) | **Supported:** `client.StartUpdate`, prepared updates, `worker.RegisterUpdate`, and read-only validators through `worker.RegisterUpdateValidator`. [Updates](./go.md#updates) | **Supported:** `updateWorkflow`, `registerUpdate`, and, from 3.32.0, validators through `#[UpdateValidator]` or `Worker::registerUpdateValidator()`. [Update validators](./php.md#update-validators) | **Supported:** clients, workflow handlers, and synchronous declared validators when discovery advertises the pre-accept contract. Validator-bearing workers refuse unsupported runtimes. [Messages](./python.md#signals-queries-and-updates) | **Supported:** client, handle, Avro payloads, and registered worker update handlers and, from 4.25.0, validators through `Worker::register_update_validator`. [Updates](./rust.md#workflow-updates) | **Supported:** handle updates with request keys, worker update handlers that settle without awaiting durable calls, and declared validators when discovery advertises synchronous update validation. [Updates](./typescript.md#updates) |
| Schedules | **Supported:** complete schedule lifecycle, backfill, and audit history. [Commands](./cli-reference.md#schedule-commands) | **Supported:** complete schedule lifecycle, backfill, and audit history through `Client` and `ScheduleHandle` since 1.10.0. [Schedules](./go.md#schedules) | **Supported:** complete schedule lifecycle and listing through `Client`. [PHP API](./php.md#lifecycle-updates-schedules-and-visibility) | **Supported:** complete async schedule lifecycle and audit-history paging. [Schedules](./python.md#schedules) | **Supported:** complete schedule lifecycle, backfill, and audit history through `Client::create_schedule` and `ScheduleHandle` since 6.8.0. [Rust SDK](./rust.md) | **Partial:** create, list, describe, update, pause, resume, trigger, backfill, and delete through `Client` and `ScheduleHandle`; it does not read schedule audit history. [Client](./typescript.md#client) |
| Visibility | **Supported:** workflow/run search, workers, task queues, history, and diagnostic JSON. [Commands](./cli-reference.md#workflow-commands) | **Partial:** the Go client lists workflows and a workflow's runs with page iterators and describes a selected run. From 1.21.0 it also reads run history and Server discovery, and administers namespaces. It does not read workers or task queues; use the CLI or another SDK for those. [List workflows](./go.md#list-workflows), [run history](./go.md#run-history), [namespaces](./go.md#namespaces) | **Supported:** filtered workflow listing and lazy list/exact-run history iterators, namespaces, workers and task queues. [Pagination](./php.md#workflow-list-and-history-pages) | **Supported:** workflow, schedule, namespace, worker, queue, history, and search-attribute client surfaces, including lazy workflow-list and explicit-run history iterators. [Pagination](./python.md#workflow-list-and-history-pages) | **Partial:** filtered workflow listing, lazy list/exact-run history iterators and, from 6.9.0, namespace administration. It does not read workers or task queues. [Namespaces](./rust.md#namespaces), [Rust API](https://rust.durable-workflow.com/durable_workflow/struct.Client.html#method.iter_workflow_history) | **Partial:** lists workflows with a visibility query, describes a run and reads its history, reads worker sessions and, from 0.4.0, administers namespaces, but does not read workers or task queues. [List workflows](./typescript.md#list-workflows) |
| Worker execution | **Intentionally different:** low-level worker-protocol commands support diagnostics and conformance; `dw` is not an application worker runtime. [Worker commands](./cli-reference.md#worker-protocol-commands) | **Supported:** deterministic workflow, activity, local activity, query, update, and update-validation handlers through `worker`. [Go worker](./go.md#worker) | **Supported:** remote workflow, activity, local activity, query, update, and update-validation handlers through `durable-workflow/sdk`. [PHP worker](./php.md#run-a-remote-php-worker) | **Supported:** deterministic workflow, activity, local activity, query, update, and update-validation handlers. [Python worker](./python.md#worker) | **Supported:** native workflow, activity, local activity, query, update, and update-validation handlers. [Rust worker API](https://rust.durable-workflow.com/) | **Supported:** replayed workflow, activity, local activity, query, update, and update-validation handlers on Node.js, Bun, or Deno. [TypeScript worker](./typescript.md#worker) |

**Supported** means the named current release surface exposes the capability.
**Partial** means it exposes part of the capability and names what is missing.
**Intentionally different** identifies an intentional scope boundary. **Not supported** is
an explicit current gap, not a hidden promise. Runtime protocol discovery
remains authoritative when a capability depends on a negotiated worker
protocol.

## Evidence by product surface

### CLI

The [CLI overview](./cli.mdx) defines installation, profiles, structured
output, and exit behavior. The
[command reference](./cli-reference.md) is the complete operator surface,
including lifecycle, messages, schedules, visibility, and the low-level
worker-protocol commands that are intentionally not an SDK worker loop.

### Go SDK

The Go SDK's `client` package starts typed or named workflows, selects a run
by workflow ID, lists workflows and a workflow's runs, describes a run, waits
for its result, and sends signals, signal-with-start, queries, updates,
cancellation and termination. Prepared signals and updates can be saved and
retried from another process. The `worker` package runs workflow, activity,
query, update and update-validation handlers. The client manages schedules
and, from 1.21.0, reads run history and Server discovery and administers
namespaces. See the [Go SDK guide](./go.md) and the
[Go API reference](https://pkg.go.dev/go.durable-workflow.com/sdk).

### PHP SDK

The pinned PHP SDK exposes framework-neutral client and remote-worker APIs.
Its current public surface includes workflow lifecycle and result handles,
signals, queries, updates, schedules, workflow filtering/history, namespace,
worker, and task-queue visibility, plus registered workflow, activity, query,
update, and update-validation handlers. See the [PHP SDK guide](./php.md) and generated
[PHP API reference](https://php.durable-workflow.com/api/).

### Python SDK

The Python SDK combines an async control-plane client with deterministic
workflow and activity workers. Its guide publishes
[client operations](./python.md#client-api-reference),
[message handlers](./python.md#signals-queries-and-updates),
[worker execution](./python.md#worker), and
[schedule management](./python.md#schedules). The generated
[Python API reference](https://python.durable-workflow.com/) carries exact
signatures and result types.

### Rust SDK

The published Rust SDK exposes control-plane and selected-run lifecycle, signals, replayed queries, updates and native workflow/activity workers. `Client::iter_workflows` and `Client::iter_workflow_history` read lists and exact-run history lazily. Update APIs include `Client::update_workflow`, `WorkflowHandle::update`, `Worker::register_update` and their Avro-value variants, and `Worker::register_update_validator` declares validators. From 6.8.0, `Client::create_schedule` and `ScheduleHandle` manage schedules. From 6.9.0, `Client::create_namespace` and its companions administer namespaces. See the [Rust SDK guide](./rust.md) and generated [Rust API reference](https://rust.durable-workflow.com/).

### TypeScript SDK

The TypeScript SDK's `Client` starts workflows, lists them, signals them with
or without signal-with-start, appends to their message streams, queries and
updates them, describes a run, reads its result and history, cancels or
requests cancellation, terminates, redrives and repairs runs, and manages
schedules and namespaces. Its `Worker` runs workflows as replayed `async`
functions, with activities, local activities, worker sessions, queries,
updates, and update validators. The client also runs on Cloudflare Workers and
in browsers. Schedule audit history is not part of it. See
the [TypeScript SDK guide](./typescript.md) and the generated
[TypeScript API reference](https://typescript.durable-workflow.com/).

## Shared contract evidence

All six products target the same versioned HTTP+JSON control plane and public
payload envelope. Evidence is split by what it proves:

- the [Capability Index](/docs/capabilities/) records exact artifact floors
  and current breadth;
- the [Platform Conformance Suite](/docs/platform-conformance/) records
  cross-client and cross-worker runtime scenarios;
- CLI and Python repositories retain shared request fixtures for operations
  whose semantic request bodies are byte-for-byte compared today;
- Go, PHP, Rust, and TypeScript public API references and release tests establish the
  additional supported methods listed above.

The existence of a shared fixture in two repositories does not imply that
other SDKs lack the operation. Conversely, a common endpoint does not imply
that every product exposes the same operator or worker role.

## Adding or extending a client surface

When adding a new CLI or SDK operation:

1. Keep paths, methods, semantic fields, payload envelopes, and error outcomes
   language-neutral.
2. Add request and runtime evidence for every participating client or worker.
3. Document deliberately different syntax or role boundaries.
4. Mark unsupported products explicitly.
5. Treat language-specific serialization, file paths, class names, or error
   shapes as bugs in the public contract.
