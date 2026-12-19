---
sidebar_position: 2
title: Deployment Modes
description: Run Durable Workflow in service mode with a self-hosted Server, and see what changes when an embedded Laravel deployment moves to it.
tags:
  - deployment
  - server
  - laravel
  - polyglot
keywords:
  - Durable Workflow deployment modes
  - service mode
  - move from embedded mode
---

# Deployment Modes

Durable Workflow runs in service mode: applications and workers connect
through SDKs to a [self-hosted Server](/docs/polyglot/server/), which owns
durable state. The Server includes Waterline, the operator UI, from 3.52.1.
Turn it on with `DW_WATERLINE_ENABLED=true`.

The embedded Laravel library (`durable-workflow/workflow`), where a Laravel
application owned the runtime directly, is frozen: it gets security fixes but
no new features. Laravel teams moving an existing application, from Workflow
v1 or the embedded library, should follow
[Move a Laravel app to service mode](/docs/laravel-adoption/), including the
shipped PHP SDK bridge and its Laravel test fake.

## Choose a service-mode runtime

| Runtime choice | Who operates durable state | What your team runs | Start here |
| --- | --- | --- | --- |
| Self-hosted Server | Your team deploys, secures, scales, backs up, and upgrades the Server and its persistence. | Server plus application clients and Go, PHP, Python, Rust, or TypeScript workers. If wanted, turn on the Server's built-in Waterline UI. | [Self-hosted Server](/docs/polyglot/server/) |

Both choices use the same client and worker model. The difference is runtime
operations and credentials, not workflow authoring.

## What changes when an embedded deployment moves {#same-durable-model-different-boundary}

The embedded library and service mode keep one v2 kernel. What changes when an
existing embedded deployment moves to service mode is the hosting, auth, and
transport boundary around it.
Service mode keeps the same kernel behind HTTP+JSON control-plane and worker
surfaces; there is no mandatory gRPC and no second engine.

| Surface | Embedded mode | Service mode | Stable in both modes |
| --- | --- | --- | --- |
| Durable workflow model | A Laravel app hosts the package directly and writes workflow state inside the app runtime. | A self-hosted Server owns workflow state behind the service API. | Workflow ids, run ids, typed history, command outcomes, retries, repair semantics, and history export remain the same v2 contract. |
| Control plane | Starts and commands come from app code, `WorkflowStub`, or app-local operator tooling. | Starts and commands go through the server API, CLI, or SDKs over HTTP+JSON with explicit auth and protocol headers. Framework-neutral PHP callers use `DurableWorkflow\Client` from `durable-workflow/sdk`. | Duplicate-start policy, run targeting, command ids, and named outcomes stay the same. Route follow-up commands to the runtime that accepted the start. |
| Worker transport | Laravel queue workers execute workflow and activity tasks inside the app deployment. | Workers register, long-poll, heartbeat, and complete work over the HTTP+JSON worker protocol. PHP remote workers use `DurableWorkflow\Worker` from `durable-workflow/sdk`. | Task leases, compatibility markers, replay semantics, and at-least-once activity execution stay the same. |
| Task dispatch default | Tasks are normally dispatched to the Laravel queue in-process with the application. | The service runtime uses poll dispatch so external workers discover work over HTTP. Self-hosted Server operators can explicitly override that default. | The ready/leased/repair lifecycle and durable task model stay the same. |
| Workflow and activity type keys | PHP aliases can resolve to local classes inside the app. | Workers advertise supported type keys during registration. | Public type keys should stay stable and language-neutral. Do not make PHP FQCNs or mirrored PHP placeholder types the public contract. |
| Operator surface | The embedded Waterline package or app-local tooling reads the Laravel app's durable state in process. | Turn on the Waterline UI built into the Server (3.52.1 and later) with `DW_WATERLINE_ENABLED=true`. | Visibility facts such as search attributes, memos, run status, queue diagnostics, and history export are durable facts within the runtime that owns the run. Waterline does not combine runtimes or namespaces. |
| Auth and tenancy boundary | App auth is whatever the Laravel host exposes around its own routes and sessions. | Namespace selection and server auth tokens or signatures are mandatory API boundaries. | Namespace names, task queues, compatibility markers, and the fixed Avro payload contract should stay stable across a cutover. |
| Runtime discovery | The app can resolve services in-process or through app-local configuration. | Workers and clients must target an explicit remote base URL. | Do not couple either mode to shared `APP_URL`, `APP_KEY`, localhost assumptions, or same-container discovery. |
| Migration boundary | Existing embedded runs keep executing where they started. | New runs start on the destination Server. | There is no automatic live migration of in-flight runs between modes. Export is for audit/debugging, not for importing live state. |

## Get started with service mode {#get-started}

- One Server can serve multiple applications and teams.
- Workers, control-plane callers, and operators can use any supported
  language.
- Namespaces and auth tokens give an explicit remote boundary between clients
  and the workflow engine.
- API ingress, matching/dispatch, and workers scale independently within the
  supported [server role topology](/docs/polyglot/server-role-topology).
- Waterline, built into the Server, is the operator UI for Server-owned
  namespaces.

Start with the [quickstart](/docs/quickstart/), then
[Server](/docs/polyglot/server/) and
[Self-Hosting Deployments](/docs/deployment/). Then choose the
[Go SDK](/docs/polyglot/go/), [PHP SDK](/docs/polyglot/php/),
[Python SDK](/docs/polyglot/python/), or
[Rust SDK](/docs/polyglot/rust/). Self-hosted operators can use the
[Server API Reference](/docs/polyglot/server-api-reference/) and
[Monitoring](/docs/monitoring#built-in-waterline) when turning on the
built-in Waterline UI.

## Migration tooling to self-hosted service mode

The supported path from embedded mode to service mode is staged adoption, not a
live handoff of in-flight state:

- Use [Move a Laravel app to service mode](/docs/laravel-adoption/) for the
  application changes, and
  [Embedded to Server Migration](/docs/polyglot/embedded-to-server) for the
  Server-side cutover.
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

- [Move a Laravel app to service mode](/docs/laravel-adoption/)
- [Server](/docs/polyglot/server)
- [PHP SDK](/docs/polyglot/php)
- [Embedded to Server Migration](/docs/polyglot/embedded-to-server)
- [Server Role Topology](/docs/polyglot/server-role-topology)
- [Server Config Reference](/docs/polyglot/server-config-reference)
