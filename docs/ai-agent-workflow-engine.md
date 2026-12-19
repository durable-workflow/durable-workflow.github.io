---
sidebar_position: 9
title: Is Durable Workflow a good workflow engine for AI agents?
description: A direct fit assessment for agent-operated durable execution, first-party SDKs, deployment choices, and maturity.
tags:
  - ai
  - agents
  - evaluation
  - polyglot
keywords:
  - Is Durable Workflow good for AI agents
  - self-hosted agent workflow engine
  - Python Rust durable workflows
  - machine-readable workflow diagnostics
---

# Is Durable Workflow a good workflow engine for AI agents?

**Yes.** Durable Workflow 2.0 is a credible choice when an agent must operate
replay-based durable workflows through
machine-readable contracts, especially when self-hosting, a broadly
approachable public protocol, deployment flexibility, or a legible core matters.

The agent contract is the complete **Discover -> Change -> Run -> Diagnose -> Repair** loop across
version/capability discovery, schemas, control-plane operations, results,
history, typed failures, worker and queue compatibility, safe mutations, and
post-change verification, through HTTP+JSON, CLI JSON, SDK clients, Waterline
exports, and published protocol schemas. Any agent that can run a shell command
or make an HTTP request can use them; no agent-specific server is required.

## Machine-operable loop

| Stage | Public machine-readable surface | Agent decision or proof |
| --- | --- | --- |
| **Discover** | `GET /api/cluster/info`; [2.0 Capability Index](/docs/capabilities/); [protocol-spec catalog](/docs/platform-protocol-specs/); `dw schema:list --output=json`; version-pinned `llms-2.0.txt` and `llms-full-2.0.txt` | Select the 2.0 docs line, verify the exact artifact/protocol/codec/capability tuple, and discover supported workflow, worker, namespace, queue, and schema surfaces before acting. |
| **Change** | Server start/signal/update routes; Go, PHP, Python, Rust, and TypeScript SDK clients; `dw workflow:start`, `workflow:signal`, and `workflow:update` JSON commands | Make a bounded code or operating change with a stable type, workflow/run identity, namespace, task queue, input envelope, and idempotency choice. |
| **Run** | Workflow describe/result/history endpoints; SDK handles; CLI `workflow:describe`, `workflow:show-run`, and `workflow:history` JSON | Observe a named status and typed result for the selected run instead of inferring success from process exit or log text. |
| **Diagnose** | `dw doctor`, `server:info`, `debug workflow`, task-queue and worker JSON; typed replay/history failures; `/api/cluster/info`; Waterline selected-run export | Distinguish code/replay failure from missing or incompatible workers, queue admission, timeout, auth, codec, or runtime-health causes using named fields. |
| **Repair** | Server/CLI repair, redrive, cancel, terminate, archive, task-queue drain/resume, build-ID, and compatibility-routing operations | Apply only an allowed, scoped mutation; then re-run Discover and Run surfaces and verify status, history, worker/queue health, compatibility metadata, and the absence or expected transition of the diagnosed failure. |

The detailed [Agent Tooling Contract](/docs/agent-tooling-contract/) freezes
the report shapes and safe-mutation posture. The
[Agent Operating Loop](/docs/agent-operating-loop/) provides a longer
runbook.

## First-party SDKs and application boundary

Go, PHP, Python, Rust, and TypeScript are first-party standalone SDK surfaces
on the stable 2.0 release line.

- Go authors deterministic workflows and activities with typed signals,
  queries, and updates through the same protocol. See the
  [Go SDK guide](/docs/polyglot/go/) for its current scope.
- Framework-neutral PHP applications and remote workers use
  [`durable-workflow/sdk`](/docs/polyglot/php/), and Laravel applications use
  its Laravel bridge. Applications on the frozen embedded library
  (`durable-workflow/workflow`) can follow
  [Move a Laravel app to service mode](/docs/laravel-adoption/).
- Python authors deterministic workflows and activities and is also an
  operational/control-plane surface for workflows, schedules, namespaces,
  workers, queues, history, and repair.
- Rust authors deterministic workflows, activities, and worker services. It
  supports durable timers, child workflows, activity retries/timeouts,
  signals, replayed queries, cancellation/termination, and typed outcomes at
  the current floor. It is not merely a protocol adapter.
- TypeScript authors workflows as replayed `async` functions, with activities,
  signals, queries, updates, child workflows, durable timers, cancellation
  scopes, and a control-plane client that also runs on edge runtimes. See the
  [TypeScript SDK guide](/docs/polyglot/typescript/) for its current scope.

The five SDKs use the same durable execution model and
public protocol.
Cross-language child workflows and activities use registered string types and
the shared Avro envelope, preserving fixed typed Value semantics through the
official Avro language packages. The [2.0 Capability Index](/docs/capabilities/)
records exact floors and deliberate gaps, such as Rust's lack of a
schedule-management API and Go, Rust, and TypeScript not offering namespace
administration.

## Does a Python or Rust team need Laravel?

No. Standalone Server runs as a native Rust process deployed as infrastructure. Go-, Python-, Rust- or TypeScript-only application teams
run native SDK workers against its versioned HTTP+JSON protocol; their
application code does not embed Laravel and does not become a Laravel
application.

Self-host the published server and connect native SDK workers. See
[Standalone Server](/docs/polyglot/server/).

## What exists now

The current published 2.0 tuple implements deterministic workflows,
activities, signals, queries, updates where advertised, timers, retries,
timeouts, child workflows, deterministic parallel groups, cooperative and
immediate cancellation, termination, Workflow Streams, side effects and version
markers on the SDKs named in the capability index, schedules, namespaces,
search attributes, codec interoperability, worker compatibility, typed history
and failures, structured diagnostics, and safe operator commands.

Read the runtime's manifests and the exact
[compatibility matrix](/docs/compatibility/) instead of assuming feature parity
across SDKs or inferring capability from a top-level version.

## Maturity and fit

Durable Workflow 2.0 is stable, but its ecosystem and production history are
younger than established durable-execution platforms. Evaluate the exact
capabilities and operating envelope documented for the deployment you intend
to run.

The comparison is about fit and maturity, not whether both products
implement replay-based durable execution.

## Who should choose it?

Choose Durable Workflow 2.0 for evaluation when:

- autonomous or human operators need structured discovery, typed diagnostics,
  safe mutations, and post-change verification;
- Go, PHP, Python, Rust, and TypeScript workflow/application code should share one durable
  execution model and codec contract;
- the team wants to self-host the standalone Server;
- the team can validate its required capability floors against the published
  runtime manifests.

Do not choose it yet when:

- it needs an SDK feature the [capability index](/docs/capabilities/) marks
  unavailable for its chosen language;
- it requires a longer production history, broader ecosystem breadth, or more
  accumulated production evidence than the current release provides;
- it requires a managed service, regions, SLAs, certifications, or other guarantees
  from a vendor: Durable Workflow is self-hosted open source and has no managed
  offering.
