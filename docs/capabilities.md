---
sidebar_position: 2
title: 2.0 Capability Index
description: Durable Workflow 2.0 service-mode channels, SDK floors, protocol contracts, and capability index for Go, PHP, Python, and Rust.
tags:
  - capabilities
  - compatibility
  - polyglot
keywords:
  - Durable Workflow 2.0 capabilities
  - Go PHP Python Rust SDK
  - Go SDK preview
  - workflow engine feature matrix
  - exact feature floors
---

# Durable Workflow 2.0 Capability Index

This is the capability index for the stable Durable Workflow 2.0 release line.
Durable Workflow runs in service mode: a self-hosted Server owns durable state,
and workers in any supported language connect to it over HTTP.

## Supported installable channels

Exact artifact identities belong to package registries and release metadata,
not this capability summary.

| Surface | Supported channel | Role in this index |
| --- | --- | --- |
| Server | 2.0 stable | Self-hosted native runtime for the v2 control-plane and worker protocols. |
| CLI | 2.0 stable | Machine-readable operator and diagnostic client. |
| Go SDK | Preview `v0.34.0` | Service-mode `go.durable-workflow.com/sdk` client and workflow/activity worker for a self-hosted native Server. Not for production use. Requires Go 1.26 or 1.27. |
| PHP SDK | 2.0 stable | Service-mode client and worker, framework-neutral, with Laravel and Symfony bridges. |
| Python SDK | 2.0 stable | Service-mode client and worker. |
| Rust SDK | 2.0 stable | Service-mode client and worker. |
| Waterline | 2.0 stable | Operator UI built into the Server from 3.52.1, off by default. The `durableworkflow/waterline` service image is deprecated, with security fixes until 2027-06-30; see the [migration guide](/docs/waterline-migration/). |

PHP, Python, and Rust are the three stable first-party service-mode SDK
languages. They share stable string type names, one durable command/history
model, control plane version `2`, worker protocol major `1`, and the public
payload envelope. Rust is a workflow SDK: it runs deterministic workflow code,
activities, and worker services, not only raw protocol calls. Python combines
workflow authoring with namespace, schedule, worker, queue, history, repair,
and other operational client surfaces.

The Go SDK `v0.34.0` is a preview for development and evaluation. It uses the
same protocols and payload format, so a Go worker exchanges inputs and results
with PHP, Python, and Rust workers. The [Go SDK guide](/docs/polyglot/go/)
covers what it supports today and what it does not provide yet; the rows below
do not cover it.
[Preview qualification](https://github.com/durable-workflow/sdk-go/issues/1#issuecomment-7388055739).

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

| Capability | Current 2.0 contract and first-party floor | Explicit 2.0 evidence |
| --- | --- | --- |
| Workflows | Remote PHP, Python, and Rust workers author deterministic workflows. | [PHP SDK](/docs/polyglot/php/), [Python SDK](/docs/polyglot/python/), [Rust SDK](/docs/polyglot/rust/) |
| Activities and services | All three service-mode SDKs author activities. Rust workflows and activities run in first-party worker services; Python and PHP also expose first-party control/service clients. | [Activity options across SDKs](/docs/polyglot/activity-options/), [PHP SDK](/docs/polyglot/php/), [External execution](/docs/polyglot/external-execution/) |
| Cross-namespace service calls | PHP SDK and Python SDK author durable registered service operations with completion or admission-only waiting and recorded results. PHP service-mode target namespace currently uses the array `namespace` option. Authored Rust calls are unavailable pending [sdk-rust #86](https://github.com/durable-workflow/sdk-rust/issues/86). | [Shared catalog and SDK support](/docs/polyglot/service-operations/) |
| Signals | Durable, asynchronous mutation is available to PHP, Python, and Rust workflow surfaces at their current floors. | [Workflow signals](/docs/polyglot/workflow-signals/), [Python SDK](/docs/polyglot/python/), [Rust SDK](/docs/polyglot/rust/) |
| Queries | Read-only replay queries are supported. PHP, Python, and Rust expose query handlers/clients; Rust replayed query tasks require worker protocol `1.8` or newer. | [PHP SDK](/docs/polyglot/php/), [Python SDK](/docs/polyglot/python/), [Rust SDK](/docs/polyglot/rust/) |
| Updates | PHP, Python, and Rust expose client and worker-handler update surfaces. Python declared validators use synchronous pre-accept validation when Server discovery advertises that exact contract: acceptance follows approval, while rejection, worker loss, timeout, and fenced completion fail explicitly. PHP and Rust do not expose validator authoring and declare no validators. | [Python SDK](/docs/polyglot/python/), [Rust SDK](/docs/polyglot/rust/#workflow-updates) |
| Timers | Service-runtime-backed durable timers replay in PHP, Python, and Rust. | [PHP SDK durations](/docs/polyglot/php/#durations), [Rust SDK](/docs/polyglot/rust/) |
| Retries | Durable activity retry policy is recorded with the command. PHP, Python, and Rust expose activity retry options at the current floors. | [Activity options across SDKs](/docs/polyglot/activity-options/), [Python SDK](/docs/polyglot/python/), [Rust SDK](/docs/polyglot/rust/) |
| Timeouts | Service-mode runtimes in self-hosted Server enforce activity and workflow timeout families. Rust includes activity options and workflow execution/run start deadlines. | [Activity options across SDKs](/docs/polyglot/activity-options/), [Rust SDK](/docs/polyglot/rust/) |
| Child workflows | PHP, Python, and Rust start and await durable children. Cross-language type identity is a stable string and child payloads use the shared envelope. | [Python SDK](/docs/polyglot/python/), [Rust SDK](/docs/polyglot/rust/) |
| Deterministic parallel composition | PHP `all()`/`parallel()`, Python nested list-yield, and Rust `WorkflowContext::parallel()`/`join()` schedule activity, child-workflow, timer, mixed, and nested groups through ordinary commands. All three publish the shared group identity/path metadata and restore results in nested input order. | [Python SDK](/docs/polyglot/python/#fan-out), [Rust SDK](/docs/polyglot/rust/#deterministic-parallel-groups) |
| <span id="durable-first-completion-selection-capability">Durable first-completion selection</span> | The PHP, Python, and Rust service SDKs start independent activity, child-workflow, timer, external-input wait, and nested-group members. One winner is persisted with stable member identity; non-winners continue and retain await/cancel handles. | [PHP SDK](/docs/polyglot/php/#first-completion-selection), [Python SDK](/docs/polyglot/python/#first-completion-selection), [Rust SDK](/docs/polyglot/rust/#durable-first-completion-selection) |
| Saga compensation | PHP's Saga helpers, Python `WorkflowContext.saga()`, and Rust `WorkflowContext::saga()` register durable compensations after forward success and unwind sequentially in reverse order by default. Python and Rust stop at the first compensation failure and preserve the initiating plus compensation failures; PHP additionally exposes opt-in parallel and continue-on-error policies. | [Python SDK](/docs/polyglot/python/#saga-compensation), [Rust SDK](/docs/polyglot/rust/#saga-compensation) |
| Cancellation | Service-mode PHP, Python, and Rust support cooperative cancellation requests with one root identity, an immutable deadline, and bounded cleanup on explicitly enabled workers. Immediate terminal cancellation remains available with selected-run safety and typed outcomes. | [Service-mode cancellation](/docs/polyglot/cancellation/), [Rust SDK](/docs/polyglot/rust/) |
| Termination | Termination closes a run immediately with a distinct terminal outcome; it is exposed through Self-hosted Server runtimes, CLI, PHP, Python, and Rust control surfaces. | [Server API](/docs/polyglot/server-api-reference/), [CLI reference](/docs/polyglot/cli-reference/) |
| Side effects | PHP, Python, and Rust record non-deterministic values exactly once and decode the recorded value on replay. | [Python SDK](/docs/polyglot/python/), [Rust SDK](/docs/polyglot/rust/) |
| Workflow Streams | PHP, Python, and Rust expose typed list, describe, offset subscription/resume, append, close, and error operations for Server-owned run-scoped output streams. All three author replay-safe emits from a durable command identity. Python resolves external payloads with its configured storage driver; PHP and Rust preserve opaque references. | [Workflow Streams](/docs/polyglot/workflow-streams/), [exact SDK matrix](/workflow-stream-capabilities.json), [runtime scenarios](/platform-conformance/workflow-stream-runtime-scenarios.json) |
| Version markers | PHP, Python, and Rust expose durable version markers for compatible code evolution. | [Worker build-ID rollout](/docs/polyglot/worker-build-id-rollout/), [Python SDK](/docs/polyglot/python/), [Rust SDK](/docs/polyglot/rust/) |
| Deterministic replay | PHP, Python, and Rust workflow workers reconstruct decisions from durable history and report typed non-determinism rather than re-running external work. | [Worker protocol](/docs/polyglot/worker-protocol/), [Platform conformance](/docs/platform-conformance/), [Rust SDK](/docs/polyglot/rust/) |
| Schedules | Self-hosted Server runtimes own durable schedules. PHP, Python, and CLI expose schedule operations. Rust does not claim a schedule-management API. | [CLI reference](/docs/polyglot/cli-reference/), [Python SDK](/docs/polyglot/python/#schedules) |
| Namespaces | Service-mode runtimes are namespace-scoped. PHP/Python clients and CLI manage namespaces where the selected runtime exposes that operation; Rust workers/clients target a namespace but do not claim namespace administration at the current floor. | [Namespace, auth, and workers](/docs/polyglot/namespace-auth-workers/), [Server API](/docs/polyglot/server-api-reference/) |
| Search attributes | Self-hosted Server runtimes index typed search attributes. PHP and Python expose authoring/control surfaces; CLI and operator APIs expose structured discovery and filtering. | [Visibility query language](/docs/polyglot/visibility-query-language/), [Python SDK](/docs/polyglot/python/#search-attributes) |
| Worker compatibility | SDKs register runtime, SDK version, build ID, supported types, protocol version, and capacity; the server publishes accepted versions and routing facts. | [Compatibility](/docs/compatibility/), [Worker compatibility and routing](/docs/polyglot/worker-compatibility-routing/) |
| Local activities | Available in the PHP and Python service SDKs, and Rust SDK 3.1.0 with explicit worker opt-in. | [Service-mode support matrix](/docs/polyglot/portable-worker-affinity/) |
| Worker sessions | Available in the PHP and Python service SDKs, and Rust SDK 3.2.0 with explicit worker opt-in. | [Service-mode support matrix](/docs/polyglot/portable-worker-affinity/), [Python SDK](/docs/polyglot/python/#worker-sessions) |
| Sticky execution | Available in the PHP service SDK. Python and Rust also provide optional bounded history caches with explicit worker opt-in. Every worker must retain correct cold replay behavior. | [Service-mode support matrix](/docs/polyglot/portable-worker-affinity/) |
| Codec interoperability | PHP, Python, and Rust use the public `codec` + `blob` envelope and one fixed recursive Avro Value schema. Named branches preserve integers versus doubles, text versus bytes, booleans versus integers, and lists versus maps. | [Avro Value protocol](/docs/polyglot/avro-value-protocol/), [Worker protocol](/docs/polyglot/worker-protocol/), [Rust SDK](/docs/polyglot/rust/) |
| Diagnostics | The Server, CLI, SDK clients, and Waterline expose run history, task and worker state, and typed failures. | [Monitoring](/docs/monitoring/), [CLI reference](/docs/polyglot/cli-reference/), [Waterline operator API](/docs/waterline-operator-api/) |
| Agent tooling | Discover -> Change -> Run -> Diagnose -> Repair is available through public manifests, schemas, HTTP operations, CLI JSON, SDK clients, typed history/diagnostics, and safe mutations. MCP is one optional interface, not the definition. | [Agent tooling contract](/docs/agent-tooling-contract/), [Agent operating loop](/docs/agent-operating-loop/) |

## Payload interoperability boundary

Cross-language workflow and activity calls do not pass serialized PHP objects,
Python pickles, or Rust implementation types. They pass registered string type
names and a public payload envelope. With `avro`, each first-party SDK uses the
official language implementation and the same fixed Value schema; decoded
maps, lists, strings, bytes, integers, doubles, booleans, and nulls preserve
their primitive type. A
language-specific class is reconstructed only inside its owning SDK.

That contract applies to workflow input and result, child workflows, activity
input and result, signals, queries, updates, and external execution. Deployments
must still verify the codecs advertised by `GET /api/cluster/info` before
admitting a worker.

## Release and maturity boundary

The platform contracts indexed here are the stable 2.0 product surface.
Use the [AI-agent evaluator](/docs/ai-agent-workflow-engine/) for a concise
fit decision.
