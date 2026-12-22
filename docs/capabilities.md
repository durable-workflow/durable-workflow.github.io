---
sidebar_position: 2
title: Capability Index
description: Durable Workflow service-mode channels, SDK floors, protocol contracts, and capability index for Go, PHP, Python, Rust, and TypeScript.
tags:
  - capabilities
  - compatibility
  - polyglot
keywords:
  - Durable Workflow capabilities
  - Go PHP Python Rust TypeScript SDK
  - Go SDK v1
  - workflow engine feature matrix
  - exact feature floors
---

# Capability Index

This is the capability index for Durable Workflow.
Durable Workflow runs in service mode: a self-hosted Server owns durable state,
and workers in any supported language connect to it over HTTP.

## Supported installable channels

Exact artifact identities belong to package registries and release metadata,
not this capability summary.

| Surface | Supported channel | Role in this index |
| --- | --- | --- |
| Server | Stable (3.x) | Self-hosted native runtime for the v2 control-plane and worker protocols. |
| CLI | Stable (2.x) | Machine-readable operator and diagnostic client. |
| Go SDK | Stable (v1) | Service-mode `go.durable-workflow.com/sdk` client and workflow/activity worker for a self-hosted native Server. Requires Go 1.26 or 1.27. |
| PHP SDK | Stable (3.x) | Service-mode client and worker, framework-neutral, with Laravel and Symfony bridges. |
| Python SDK | Stable (2.x) | Service-mode client and worker. |
| Rust SDK | Stable (6.x) | Service-mode client and worker. |
| TypeScript SDK | Stable (0.4) | Service-mode `@durable-workflow/sdk` client and workflow/activity worker. Requires Node.js 22.18 or newer, Bun, or Deno; the client also runs on Cloudflare Workers and in browsers. |
| Waterline | Built into the Server | Operator UI built into the Server from 3.52.1, off by default. The `durableworkflow/waterline` service image is deprecated, with security fixes until 2027-06-30; see the [migration guide](/docs/waterline-migration/). |

Go, PHP, Python, Rust, and TypeScript are the five stable first-party
service-mode SDK languages. They share stable string type names, one durable command/history
model, control plane version `2`, worker protocol major `1`, and the public
payload envelope. Rust is a workflow SDK: it runs deterministic workflow code,
activities, and worker services, not only raw protocol calls. Python combines
workflow authoring with namespace, schedule, worker, queue, history, repair,
and other operational client surfaces.

The Go SDK has its own version line, starting at `v1.0.0`. It uses the
same protocols and payload format, so a Go worker exchanges inputs and results
with PHP, Python, and Rust workers. Each row below states the Go SDK's support
and its limits, and the [Go SDK guide](/docs/polyglot/go/) documents its API.

The TypeScript SDK also has its own version line. Its workflows are replayed
`async` functions, its workers register with worker protocol `1.20`, and it
exchanges inputs and results with Go, PHP, Python, and Rust workers. Each row
below states its support and limits, and the
[TypeScript SDK guide](/docs/polyglot/typescript/) documents its API.

The capability evidence below
applies only where the selected runtime advertises the required contract.

PHP SDK 2.3.2, Python SDK 2.5.7 and Rust SDK 3.5.0 default to worker protocol
`1.20`. Default workers require a Server advertising `1.20` or newer within
major `1`. Each SDK also supports explicitly selecting `1.19` for an older
compatible Server. Cooperative cancellation requires `1.20` and its explicit
capability opt-in. Runtime discovery and the selected SDK's published metadata
decide compatibility. See [Version Compatibility](/docs/compatibility/) and
[Worker Protocol](/docs/polyglot/worker-protocol/).

## Existing embedded or v1 deployments {#existing-embedded-or-v1-deployments}

The embedded Laravel library (`durable-workflow/workflow`) and Workflow v1 are
not service-mode channels, and this index does not cover them. The library is
frozen: it gets security fixes but no new features, and nothing is removed for
existing users. To move an existing application to service mode, follow
[Move a Laravel app to service mode](/docs/laravel-adoption/). The
[embedded-to-Server runbook](/docs/polyglot/embedded-to-server/) covers the
Server-side steps, including importing eligible embedded runs.

## Capability and SDK floors

Every row describes service mode: a self-hosted Server owns the runtime, and
first-party SDK workers run the workflow and activity code.
The SDK column deliberately records differences; a blank or limited SDK is not
implied to have parity.

| Capability | Current contract and first-party floor | Evidence |
| --- | --- | --- |
| Workflows | Remote Go, PHP, Python, Rust, and TypeScript workers author deterministic workflows. Go, PHP, Python, and Rust workflow code reads its workflow ID and run ID, a replay-safe clock, and a replay-aware logger. TypeScript workflow code reads its workflow ID and run ID and has a replay-aware logger, but no replay-safe clock. | [Go SDK](/docs/polyglot/go/#workflows), [PHP SDK](/docs/polyglot/php/), [Python SDK](/docs/polyglot/python/), [Rust SDK](/docs/polyglot/rust/), [TypeScript SDK](/docs/polyglot/typescript/#identity-and-logging) |
| Activities and services | All five service-mode SDKs author activities. Go, Rust, and TypeScript workflows and activities run in first-party worker services; Python and PHP also expose first-party control/service clients. | [Activity options across SDKs](/docs/polyglot/activity-options/), [Go SDK activities](/docs/polyglot/go/#activities), [PHP SDK](/docs/polyglot/php/), [TypeScript SDK activities](/docs/polyglot/typescript/#activities), [External execution](/docs/polyglot/external-execution/) |
| Cross-namespace service calls | Go SDK 1.15.0 and later, PHP SDK, Python SDK, and Rust SDK 4.0.0 and later author durable registered service operations with completion or admission-only waiting and recorded results. PHP service-mode target namespace currently uses the array `namespace` option. The TypeScript SDK does not author service calls. | [Shared catalog and SDK support](/docs/polyglot/service-operations/), [Go SDK service operations](/docs/polyglot/go/#service-operations), [Rust SDK service operations](/docs/polyglot/rust/#service-operations) |
| Signals | Durable, asynchronous mutation is available to Go, PHP, Python, Rust, and TypeScript workflow surfaces at their current floors. Go clients send signals, with request keys and prepared retries, and signal-with-start; Go workflows wait for signals and signal other workflows. TypeScript clients send signals, with request keys, and signal-with-start; TypeScript workflows wait for and handle signals and signal other workflows. PHP, Python, and Rust clients also send signal-with-start, and their workflows also signal other workflows. | [Signals](/docs/features/signals/), [Go SDK signals](/docs/polyglot/go/#signals), [TypeScript SDK signals](/docs/polyglot/typescript/#signals), [Workflow signals](/docs/polyglot/workflow-signals/), [Python SDK](/docs/polyglot/python/), [Rust SDK](/docs/polyglot/rust/) |
| Message streams | Self-hosted Server keeps ordered, deduplicated inbound message streams for each workflow instance, with a Server-owned cursor that continue-as-new carries to the next run. Go (`workflow.ReceiveMessages()`), PHP (`WorkflowContext::messageStream()`), Python (`ctx.message_stream()`), Rust (`ctx.message_stream()`), and TypeScript (`ctx.messageStream()`) workflows receive messages in batches, and their clients append them. | [Message Streams](/docs/features/message-streams/), [Go SDK](/docs/polyglot/go/#message-streams), [TypeScript SDK](/docs/polyglot/typescript/#message-streams) |
| Queries | Read-only replay queries are supported. Go, PHP, Python, Rust, and TypeScript expose query handlers/clients; Rust replayed query tasks require worker protocol `1.8` or newer, and Go queries require Native Server 3.30.0 or later. | [Queries](/docs/features/queries/), [Go SDK queries](/docs/polyglot/go/#queries), [TypeScript SDK queries](/docs/polyglot/typescript/#queries), [PHP SDK](/docs/polyglot/php/), [Python SDK](/docs/polyglot/python/), [Rust SDK](/docs/polyglot/rust/) |
| Updates | Go, PHP, Python, Rust, and TypeScript expose client and worker-handler update surfaces. Go `worker.RegisterUpdateValidator`, Python declared validators, and TypeScript `updateValidators` use synchronous pre-accept validation when Server discovery advertises that exact contract: acceptance follows approval, while rejection, worker loss, timeout, and fenced completion fail explicitly. PHP SDK 3.32.0 and later (`#[UpdateValidator]`) and Rust SDK 4.25.0 and later (`Worker::register_update_validator`) also author validators. TypeScript update handlers must settle without awaiting a durable call. | [Updates](/docs/features/updates/), [Go SDK updates](/docs/polyglot/go/#updates), [TypeScript SDK updates](/docs/polyglot/typescript/#updates), [Python SDK](/docs/polyglot/python/), [Rust SDK](/docs/polyglot/rust/#workflow-updates) |
| Timers | Service-runtime-backed durable timers replay in Go, PHP, Python, Rust, and TypeScript. Go and TypeScript timers take whole seconds. All five open durable condition waits with an optional timeout. | [Timers](/docs/features/timers/), [Condition waits](/docs/features/condition-waits/), [Go SDK workflows](/docs/polyglot/go/#workflows), [PHP SDK durations](/docs/polyglot/php/#durations), [Rust SDK](/docs/polyglot/rust/), [TypeScript SDK timers](/docs/polyglot/typescript/#timers) |
| Retries | Durable activity retry policy is recorded with the command. Go, PHP, Python, Rust, and TypeScript expose activity retry options at the current floors. | [Activity options across SDKs](/docs/polyglot/activity-options/), [Go SDK activities](/docs/polyglot/go/#activities), [Python SDK](/docs/polyglot/python/), [Rust SDK](/docs/polyglot/rust/) |
| Timeouts | Service-mode runtimes in self-hosted Server enforce activity and workflow timeout families. All five SDKs set activity timeouts, and all five also set workflow execution and run timeouts at start; a Go schedule action can set them too. Go, PHP, Python, Rust, and TypeScript workers support deadline-triggered timeout cleanup. The Go (from 1.20.0), PHP (from 3.63.0), Python (from 2.56.0), Rust (from 6.8.0), and TypeScript (from 0.3.0) SDKs set `timeout_cleanup_seconds` on starts and child starts. | [Timeouts](/docs/features/timeouts/), [Activity options across SDKs](/docs/polyglot/activity-options/), [Go SDK activities](/docs/polyglot/go/#activities), [Rust SDK](/docs/polyglot/rust/), [PHP SDK timeout cleanup and history budget](/docs/polyglot/php/#timeout-cleanup-and-history-budget) |
| Continue-as-new | Go, PHP, Python, Rust, and TypeScript continue a run as new with fresh history. All five can change the workflow type and task queue, and all five can move the chain to the promoted build. All five expose the Server's history budget to workflow code; Go SDK 1.20.0, PHP SDK 3.63.0, Python SDK 2.56.0, and TypeScript SDK 0.3.0 record the reading so it is replay-safe. | [Continue as new](/docs/features/continue-as-new/), [Worker build-ID rollout](/docs/polyglot/worker-build-id-rollout/#move-a-chain-at-its-next-continuation), [PHP SDK timeout cleanup and history budget](/docs/polyglot/php/#timeout-cleanup-and-history-budget) |
| Child workflows | Go, PHP, Python, Rust, and TypeScript start and await durable children. Cross-language type identity is a stable string and child payloads use the shared envelope. All five set a child workflow ID, task queue, execution and run timeouts, cancellation and parent-close policies, and a child retry policy. | [Child workflows](/docs/features/child-workflows/#child-options), [Go SDK child workflow options](/docs/polyglot/go/#child-options), [TypeScript SDK child workflows](/docs/polyglot/typescript/#child-workflows), [Python SDK](/docs/polyglot/python/), [Rust SDK](/docs/polyglot/rust/) |
| Deterministic parallel composition | PHP `all()`/`parallel()`, Python nested list-yield, and Rust `WorkflowContext::parallel()`/`join()` schedule activity, child-workflow, timer, mixed, and nested groups through ordinary commands. All three publish the shared group identity/path metadata and restore results in nested input order. Go 1.11.0 `workflow.Parallel` and `workflow.All` group activities, child workflows, and timers, mixed and nested, and return results in input order. Condition waits group only with each other. Groups of activities or timers accept updates and cancellation delivery; groups with a child accept updates only; groups of condition waits accept neither. TypeScript `ctx.all()` and `ctx.allSettled()` group activities, child workflows, timers, and condition waits in member order; each member makes exactly one durable call, and the SDK refuses `Promise.all()` over durable calls. PHP, Python, and Rust workers that opt in to `parallel_group_policies`, and Go and TypeScript workers, use the `cancel_remaining` and `settle` failure policies; Go takes them with `workflow.ParallelWithOptions`, `workflow.ParallelSettled`, `workflow.AllWithOptions`, and `workflow.AllSettled`. | [Go SDK](/docs/polyglot/go/#parallel-groups), [TypeScript SDK](/docs/polyglot/typescript/#parallel-groups), [Python SDK](/docs/polyglot/python/#fan-out), [Rust SDK](/docs/polyglot/rust/#deterministic-parallel-groups) |
| <span id="durable-first-completion-selection-capability">Durable first-completion selection</span> | Native Server admits two-member selections from the pairs it lists in `selection_member_pairs` and persists one winner; the loser continues and keeps an await/cancel handle. Go `workflow.Select` races any listed pair: an activity and a timer (Native Server 3.49.0 or later), a child workflow and a signal, or two signals (Go 1.11.0), a child workflow or child group with a condition, or a child group with a signal (Go 1.12.0), and a child workflow or child group with a timer, or a timer with a condition (Go 1.17.0, Native Server 3.67.0 or later). `CancelLosers` cancels a losing activity or timer, and only an activity and timer selection accepts cancellation delivery. Rust `select()`/`select_keyed()` can build every listed pair; PHP and Python `select()` build the pairs without a signal-wait member. PHP, Python, and Rust leave the pair check to the Server, which refuses other shapes. TypeScript `ctx.race()` and `ctx.any()` select between two single-call members from the listed pairs, and `cancelLosers()` cancels a losing activity or timer. | [Go SDK](/docs/polyglot/go/#selection), [TypeScript SDK](/docs/polyglot/typescript/#parallel-groups), [PHP SDK](/docs/polyglot/php/#first-completion-selection), [Python SDK](/docs/polyglot/python/#first-completion-selection), [Rust SDK](/docs/polyglot/rust/#durable-first-completion-selection) |
| Saga compensation | Go `workflow.Saga`, PHP `WorkflowContext::saga()`, Python `WorkflowContext.saga()`, Rust `WorkflowContext::saga()`, and TypeScript `ctx.saga()` register durable compensations after forward success and unwind them one at a time in reverse order. All five stop at the first compensation failure and preserve the initiating plus compensation failures; Go also offers an opt-in continue-on-error policy. No helper runs compensations in parallel. | [Sagas](/docs/features/sagas/), [Go SDK](/docs/polyglot/go/#saga-compensation), [Python SDK](/docs/polyglot/python/#saga-compensation), [Rust SDK](/docs/polyglot/rust/#saga-compensation), [TypeScript SDK](/docs/polyglot/typescript/#sagas) |
| Cancellation | Service-mode Go, PHP, Python, Rust, and TypeScript support cooperative cancellation requests with one root identity, an immutable deadline, and bounded cleanup on explicitly enabled workers. Immediate terminal cancellation remains available with selected-run safety and typed outcomes in the Go, PHP, Python, Rust, and TypeScript clients and the CLI. Go workers need Native Server 3.42.0 or later, and Go groups of condition waits do not receive cancellation. TypeScript workers declare cooperative cancellation without an opt-in, and its cancellation scopes need the Server's `cancellation_scopes` capability. | [Service-mode cancellation](/docs/polyglot/cancellation/), [Go SDK](/docs/polyglot/go/#cancellation), [TypeScript SDK](/docs/polyglot/typescript/#cancellation), [Rust SDK](/docs/polyglot/rust/) |
| Termination | Termination closes a run immediately with a distinct terminal outcome; it is exposed through Self-hosted Server runtimes, CLI, Go, PHP, Python, Rust, and TypeScript control surfaces. | [Server API](/docs/polyglot/server-api-reference/), [CLI reference](/docs/polyglot/cli-reference/), [Go SDK](/docs/polyglot/go/#cancellation) |
| Side effects | Go, PHP, Python, Rust, and TypeScript record a non-deterministic value in history and return the recorded value on replay. A callback can run again if its workflow task fails before the Server records it. Go also records random integers and UUIDs, and Rust UUIDs. | [Side effects](/docs/features/side-effects/), [Go SDK workflows](/docs/polyglot/go/#workflows), [TypeScript SDK](/docs/polyglot/typescript/#versioning), [Python SDK](/docs/polyglot/python/), [Rust SDK](/docs/polyglot/rust/) |
| Workflow Streams | Go (from 1.11.0), PHP, Python, and Rust expose typed list, describe, offset subscription/resume, append, close, and error operations for Server-owned run-scoped output streams. All four author replay-safe emits from a durable command identity; Go emits need Native Server 3.62.0 or later. Python resolves external payloads with its configured storage driver; Go, PHP, and Rust preserve opaque references. The TypeScript SDK does not expose Workflow Streams. | [Workflow Streams](/docs/polyglot/workflow-streams/), [exact SDK matrix](/workflow-stream-capabilities.json), [runtime scenarios](/platform-conformance/workflow-stream-runtime-scenarios.json) |
| Version markers | Go, PHP, Python, Rust, and TypeScript expose durable version markers for compatible code evolution. Go uses `workflow.Patched`, `workflow.GetVersion`, and `workflow.DeprecatePatch`. PHP, Python, and Rust expose `patched`, `getVersion`, and `deprecatePatch`. TypeScript uses `ctx.patched()`, `ctx.getVersion()`, and `ctx.deprecatePatch()`. Go, PHP, Python, Rust, and TypeScript (from 0.4.0) workers declare staged patches. The Go, PHP, Python (from 2.56.0), and Rust (from 6.8.0) clients, the CLI, and the Server API read version usage. | [Versioning](/docs/features/versioning/), [Staged patches](/docs/polyglot/staged-patches/), [Worker build-ID rollout](/docs/polyglot/worker-build-id-rollout/), [Go SDK workflows](/docs/polyglot/go/#workflows), [TypeScript SDK](/docs/polyglot/typescript/#versioning), [Python SDK](/docs/polyglot/python/), [Rust SDK](/docs/polyglot/rust/) |
| Deterministic replay | Go, PHP, Python, Rust, and TypeScript workflow workers reconstruct decisions from durable history and report typed non-determinism rather than re-running external work. All five also replay exported histories offline: Go with `worker.ReplayExport`, PHP and Python with their `Replayer`, Rust with `WorkflowEnvironment::replay()` and TypeScript with `replay()` from `@durable-workflow/sdk/testing`. | [Testing](/docs/testing/#service-sdk-replay), [Worker protocol](/docs/polyglot/worker-protocol/), [Platform conformance](/docs/platform-conformance/), [Go SDK replay](/docs/polyglot/go/#replay), [TypeScript SDK replay](/docs/polyglot/typescript/#replay), [Rust SDK](/docs/polyglot/rust/#offline-testing-and-replay) |
| Testing | Go runs a workflow in process with activity fakes and a virtual clock, and its `workflowtest` module starts a development Server for each test. PHP provides a worker test harness and a client fake, and Python and Rust provide in-process workflow environments. TypeScript provides offline replay but no in-process runner. Tests in any SDK can run against `dw server:start-dev`. | [Testing](/docs/testing/) |
| Schedules | Self-hosted Server runtimes own durable schedules. Go (since 1.10.0), PHP, Python, Rust (since 6.8.0), TypeScript, and CLI expose schedule operations. TypeScript does not read schedule audit history. Native Server 3.71.0 and later copy schedule search attributes onto the runs a schedule starts; earlier releases refuse them. Go, PHP, Python, Rust, and TypeScript workflow code reads the schedule origin. | [Schedules](/docs/features/schedules/), [CLI reference](/docs/polyglot/cli-reference/), [Go SDK](/docs/polyglot/go/#schedules), [Python SDK](/docs/polyglot/python/#schedules) |
| Namespaces | Service-mode runtimes are namespace-scoped. The Go (from 1.21.0), PHP, Python, Rust (from 6.9.0), and TypeScript (from 0.4.0) clients and the CLI list, describe, create, update, and delete namespaces. | [Namespace, auth, and workers](/docs/polyglot/namespace-auth-workers/), [Server API](/docs/polyglot/server-api-reference/) |
| Search attributes | Self-hosted Server runtimes index typed search attributes. PHP and Python register them, set them at start and from workflow code, and filter workflow lists by them. Go sets them at start and from workflow code with `workflow.UpsertSearchAttributes`, and filters workflow lists with a visibility query, but does not register them. Rust sets them at start and from workflow code, and filters lists. TypeScript sets them at start and from workflow code with `ctx.upsertSearchAttributes()`, and filters workflow lists with a visibility query. CLI and operator APIs expose registration and filtering. | [Search Attributes](/docs/features/search-attributes/), [Visibility query language](/docs/polyglot/visibility-query-language/), [Python SDK](/docs/polyglot/python/#search-attributes) |
| Memo | Self-hosted Server runtimes store an unindexed memo on each run, merged by upserts and inherited by continue-as-new and child workflows. Go, PHP, Python, Rust, and TypeScript set it at start and from workflow code; Go also sets it on the runs a schedule starts, and reads it with `client.Description.Memo()`. | [Memo](/docs/features/memo/) |
| Worker compatibility | SDKs register runtime, SDK version, build ID, supported types, protocol version, and capacity; the server publishes accepted versions and routing facts. The Go SDK registers its runtime, SDK version, optional build ID, supported types, workflow definition fingerprints, protocol version, and slot capacity. The TypeScript SDK registers runtime `typescript`, its SDK version, an optional build ID, supported types with their declared signals, queries, and updates, workflow definition fingerprints for workflows defined with a revision, and its protocol version. | [Compatibility](/docs/compatibility/), [Worker compatibility and routing](/docs/polyglot/worker-compatibility-routing/) |
| Local activities | Available in Go SDK 1.10.0 and Rust SDK 3.1.0 with explicit worker opt-in, and on every PHP and Python worker. Go SDK 1.13.0 also runs them in cancellation scopes and parallel groups. The TypeScript SDK runs them without an opt-in, outside cancellation scopes and combinators. | [Local activities](/docs/features/local-activities/), [Service-mode support matrix](/docs/polyglot/portable-worker-affinity/) |
| Worker sessions | Available in Go SDK 1.14.0 and Rust SDK 3.2.0 with explicit worker opt-in, and on every PHP and Python worker. PHP SDK 3.63.0 workers declare the requirement capabilities they satisfy with `sessionCapabilities`; earlier PHP workers hold only sessions without requirements. TypeScript SDK 0.4.0 provides them with explicit worker opt-in. | [Worker sessions](/docs/features/worker-sessions/), [Service-mode support matrix](/docs/polyglot/portable-worker-affinity/), [Python SDK](/docs/polyglot/python/#worker-sessions) |
| Sticky execution | On by default on every PHP worker. Go (from 1.13.0), Python and Rust also provide optional bounded history caches with explicit worker opt-in. TypeScript (from 0.4.0) keeps warm runs in a bounded process-local cache, on by default. Every worker must retain correct cold replay behavior. | [Sticky execution](/docs/features/sticky-execution/), [Service-mode support matrix](/docs/polyglot/portable-worker-affinity/) |
| External payload storage | The Server stores encoded values above a namespace's threshold on its local filesystem, keeps opaque references in history, and serves the bytes through an authenticated, namespace-bound transport. Go, PHP, Python, Rust, and TypeScript fetch and verify references. PHP, Python, and Rust upload automatically when the namespace enables storage; Go and TypeScript upload when the client or worker opts in. | [External payload storage](/docs/features/external-payload-storage/), [Server API](/docs/polyglot/server-api-reference/#runtime-external-payload-transport) |
| Repair and redrive | The Server repairs an open run's lost or blocked workflow task, and redrives a failed run into a successor that reuses its completed activities, side effects, version markers, and fired timers. The Go, PHP, Python, Rust, and TypeScript clients redrive and repair; TypeScript workers report a definition fingerprint only for a workflow defined with a revision, so only those runs can be redriven. The CLI does both. | [Failures and recovery](/docs/failures-and-recovery/#redrive), [TypeScript SDK](/docs/polyglot/typescript/#redrive-and-repair) |
| Codec interoperability | Go, PHP, Python, Rust, and TypeScript use the public `codec` + `blob` envelope and one fixed recursive Avro Value schema. Named branches preserve integers versus doubles, text versus bytes, booleans versus integers, and lists versus maps. Go's codec is hand-written and checked against the shared golden vectors. TypeScript's codec has no dependencies and passes the shared payload conformance fixtures. | [Avro Value protocol](/docs/polyglot/avro-value-protocol/), [Worker protocol](/docs/polyglot/worker-protocol/), [Go SDK packages](/docs/polyglot/go/#packages), [Rust SDK](/docs/polyglot/rust/) |
| Diagnostics | The Server, CLI, SDK clients, and Waterline expose run history, task and worker state, and typed failures. The Go client lists workflows and a workflow's runs, describes a run and reads its result and, from 1.21.0, its history. The TypeScript client lists workflows, describes a run and reads its result and history. | [Monitoring](/docs/monitoring/), [CLI reference](/docs/polyglot/cli-reference/), [Waterline operator API](/docs/waterline-operator-api/) |
| Agent tooling | Discover -> Change -> Run -> Diagnose -> Repair is available through public manifests, schemas, HTTP operations, CLI JSON, SDK clients, typed history/diagnostics, and safe mutations. The Go client covers run, list, describe, message, cancel, terminate, and repair operations and, from 1.21.0, discovery and history reads. | [Agent tooling contract](/docs/agent-tooling-contract/), [Agent operating loop](/docs/agent-operating-loop/) |

## Payload interoperability boundary

Cross-language workflow and activity calls do not pass serialized PHP objects,
Python pickles, or Rust implementation types. They pass registered string type
names and a public payload envelope. With `avro`, the PHP, Python, and Rust
SDKs use the official language implementation, the Go SDK uses its own codec
checked against the shared golden vectors, the TypeScript SDK uses its own
dependency-free codec checked against the shared payload fixtures, and all five
use the same fixed Value schema; decoded
maps, lists, strings, bytes, integers, doubles, booleans, and nulls preserve
their primitive type. A
language-specific class is reconstructed only inside its owning SDK.

That contract applies to workflow input and result, child workflows, activity
input and result, signals, queries, updates, and external execution. Deployments
must still verify the codecs advertised by `GET /api/cluster/info` before
admitting a worker.

## Release and maturity boundary

The platform contracts indexed here are the stable product surface.
Use the [AI-agent evaluator](/docs/ai-agent-workflow-engine/) for a concise
fit decision.
