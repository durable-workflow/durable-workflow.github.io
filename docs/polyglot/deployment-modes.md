---
sidebar_position: 2
title: Deployment Modes
description: Run a self-hosted Server or embed the runtime in Laravel.
tags:
  - deployment
  - server
  - laravel
  - polyglot
keywords:
  - Durable Workflow deployment modes
  - embedded mode
  - service mode
---

# Deployment Modes

Durable Workflow v2 has two deployment modes:

- **Service mode:** applications and workers connect through SDKs to a
  [self-hosted Server](/docs/polyglot/server/).
- **Embedded mode:** a Laravel application installs
  `durable-workflow/workflow` and owns the runtime directly.

The Server includes Waterline, the operator UI, from 3.52.0. Turn it on with
`DW_WATERLINE_ENABLED=true`. Embedded applications install the Waterline
Composer package instead.

Use this page when deciding which shape should own a workflow fleet, planning a
cutover between them, or documenting which parts of the product contract must
stay identical across both.

Laravel teams should use the focused
[Laravel adoption and runtime transition guide](/docs/laravel-adoption/)
for the v1-to-v2 and embedded-to-service paths, including the shipped PHP SDK
bridge and its Laravel test fake.

## Choose a service-mode runtime

| Runtime choice | Who operates durable state | What your team runs | Start here |
| --- | --- | --- | --- |
| Self-hosted Server | Your team deploys, secures, scales, backs up, and upgrades the Server and its persistence. | Server plus application clients and PHP, Python, or Rust workers. If wanted, turn on the Server's built-in Waterline UI. | [Self-hosted Server](/docs/polyglot/server/) |

Both choices use the same client and worker model. The difference is runtime
operations and credentials, not workflow authoring.

## Same durable model, different boundary

Embedded mode and service mode keep one v2 kernel. What changes is the hosting,
auth, and transport boundary around it.
Service mode keeps the same kernel behind HTTP+JSON control-plane and worker
surfaces; there is no mandatory gRPC and no second engine.

| Surface | Embedded mode | Service mode | Stable in both modes |
| --- | --- | --- | --- |
| Durable workflow model | A Laravel app hosts the package directly and writes workflow state inside the app runtime. | A self-hosted Server owns workflow state behind the service API. | Workflow ids, run ids, typed history, command outcomes, retries, repair semantics, and history export remain the same v2 contract. |
| Control plane | Starts and commands come from app code, `WorkflowStub`, or app-local operator tooling. | Starts and commands go through the server API, CLI, or SDKs over HTTP+JSON with explicit auth and protocol headers. Framework-neutral PHP callers use `DurableWorkflow\Client` from `durable-workflow/sdk`. | Duplicate-start policy, run targeting, command ids, and named outcomes stay the same. Route follow-up commands to the runtime that accepted the start. |
| Worker transport | Laravel queue workers execute workflow and activity tasks inside the app deployment. | Workers register, long-poll, heartbeat, and complete work over the HTTP+JSON worker protocol. PHP remote workers use `DurableWorkflow\Worker` from `durable-workflow/sdk`. | Task leases, compatibility markers, replay semantics, and at-least-once activity execution stay the same. |
| Task dispatch default | Tasks are normally dispatched to the Laravel queue in-process with the application. | The service runtime uses poll dispatch so external workers discover work over HTTP. Self-hosted Server operators can explicitly override that default. | The ready/leased/repair lifecycle and durable task model stay the same. |
| Workflow and activity type keys | PHP aliases can resolve to local classes inside the app. | Workers advertise supported type keys during registration. | Public type keys should stay stable and language-neutral. Do not make PHP FQCNs or mirrored PHP placeholder types the public contract. |
| Operator surface | The embedded Waterline package or app-local tooling reads the Laravel app's durable state in process. | Turn on the Waterline UI built into the Server (3.52.0 and later) with `DW_WATERLINE_ENABLED=true`. | Visibility facts such as search attributes, memos, run status, queue diagnostics, and history export are durable facts within the runtime that owns the run. Waterline does not combine runtimes or namespaces. |
| Auth and tenancy boundary | App auth is whatever the Laravel host exposes around its own routes and sessions. | Namespace selection and server auth tokens or signatures are mandatory API boundaries. | Namespace names, task queues, compatibility markers, and the fixed Avro payload contract should stay stable across a cutover. |
| Runtime discovery | The app can resolve services in-process or through app-local configuration. | Workers and clients must target an explicit remote base URL. | Do not couple either mode to shared `APP_URL`, `APP_KEY`, localhost assumptions, or same-container discovery. |
| Migration boundary | Existing embedded runs keep executing where they started. | New runs start on the destination Server. | There is no automatic live migration of in-flight runs between modes. Export is for audit/debugging, not for importing live state. |

## Choose Embedded Mode When

- Your Laravel application owns workflow authoring, worker execution, and
  operator access in one deployment.
- The app's existing queue and auth model is the right boundary for workflow
  operations.
- You want the smallest self-contained runtime and do not need a
  language-neutral worker protocol.
- Your operators can use Waterline or host-app tooling as the primary workflow
  surface.

Start with [Embedded Installation](/docs/installation/).

## Choose Service Mode When

- Multiple applications or teams should share one workflow runtime.
- Workers, control-plane callers, or operators are not all Laravel/PHP.
- You need an explicit remote auth and namespace boundary between clients and
  the workflow engine.
- You want to scale API ingress, matching/dispatch, and workers independently
  within the supported
  [server role topology](/docs/polyglot/server-role-topology).
- You want Waterline, built into the Server, as the operator UI for
  Server-owned namespaces.

For self-hosting, start with [Server](/docs/polyglot/server/) and
[Self-Hosting Deployments](/docs/deployment/). Then choose the
[PHP SDK](/docs/polyglot/php/),
[Python SDK](/docs/polyglot/python/), or
[Rust SDK](/docs/polyglot/rust/). Self-hosted operators can use the
[Server API Reference](/docs/polyglot/server-api-reference/) and
[Monitoring](/docs/monitoring#built-in-waterline) when turning on the
built-in Waterline UI.

## Migration tooling to self-hosted service mode

The supported path from embedded mode to service mode is staged adoption, not a
live handoff of in-flight state:

- Use [Embedded to Server Migration](/docs/polyglot/embedded-to-server) for
  the step-by-step cutover.
- Use `GET /api/cluster/info` to confirm the target server build, topology, and
  capability contract before switching traffic.
- Use `POST /api/worker/register` plus the worker protocol to prove external
  workers can serve the stable type keys you chose.
- Use `GET /api/system/operator-metrics`, `dw worker:list`, or Waterline
  operator views to verify worker registration and compatible fleet coverage
  before shifting production traffic.
- Use
  [Client and Worker Capabilities](/docs/polyglot/cli-python-parity/)
  when replacing app-local control-plane calls with server-backed automation.
- Use Waterline or server-native history export for audit evidence. Existing
  runs finish on their source runtime.

Three migration rules are non-negotiable:

1. Existing runs stay on the runtime where they started.
2. New server-managed runs use stable type keys, namespace names, task queues,
   and the fixed Avro payload contract from the first cutover.
3. Signals, queries, updates, repair, cancel, terminate, and archive must go to the
   runtime that owns the target run.

## Related References

[Moving between runtimes](/docs/polyglot/runtime-migration/) covers draining the source and routing new starts to a destination Server.

- [Installation](/docs/installation)
- [Server](/docs/polyglot/server)
- [PHP SDK](/docs/polyglot/php)
- [Embedded to Server Migration](/docs/polyglot/embedded-to-server)
- [Server Role Topology](/docs/polyglot/server-role-topology)
- [Server Config Reference](/docs/polyglot/server-config-reference)
