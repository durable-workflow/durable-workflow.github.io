---
sidebar_position: 1
description: Run the self-hosted Durable Workflow Server and complete your first workflow with a first-party SDK.
tags:
  - concepts
  - getting-started
  - workflows
keywords:
  - durable workflow
  - polyglot workflow engine
  - AI agent workflow engine
  - durable orchestration
  - v2 workflow concepts
---

import PythonPackageReleaseLink from '@site/src/components/PythonPackageReleaseLink';

# Introduction

Some work takes several steps, and longer than one request. A payment goes
through and the next call fails. An approval takes three days. An agent stops
on turn 14. A deploy lands in the middle.

Durable Workflow remembers how far that work has got. You write the steps as
ordinary code in Go, PHP, Python, Rust, or TypeScript. A Server you host records
each finished step, so after a crash or a restart the work carries on from
there. This is called *durable execution*.

New here? Take the [Quickstart](/docs/quickstart/) and run your first workflow.

## Start from your problem {#start-from-your-problem}

- **Your job queue is getting complicated:**
  [Queues vs. workflows](./queues-vs-workflows.md) shows when a queue is enough and
  when it isn't.
- **You have a specific problem:** [Workflow patterns](./workflow-patterns.md) has
  code for approvals, AI agents, status columns, rollbacks and serverless timeouts.
- **You're choosing a tool:** [Compare workflow engines](./comparing-workflow-engines.md)
  covers Temporal, Airflow, Camunda and others, and when to pick them instead.
- **You're looking something up:** go to the [Capability Index](/docs/capabilities/).

## Self-hosted Server

Applications and workers connect to a **[self-hosted Server](/docs/polyglot/server/)**
through first-party SDKs. Your team deploys, secures, scales, backs up, and
upgrades the runtime. The Server includes Waterline, the operator UI, from
3.52.1; it is off until you turn it on.

The Server exposes a versioned HTTP+JSON control plane, worker protocol,
namespace model, and language-neutral payload envelope.

## Choose an SDK

- **[Go SDK](/docs/polyglot/go/):** author deterministic workflows
  and activities in Go against the same public worker protocol.
- **[PHP SDK](/docs/polyglot/php/):** install `durable-workflow/sdk` in a
  framework-neutral PHP application or remote worker.
- **[Python SDK](/docs/polyglot/python/):** author deterministic workflows
  and activities and use the async control-plane client. The
  <PythonPackageReleaseLink authority="qualified">stable Python
  release</PythonPackageReleaseLink> is listed in the same machine-readable
  stable release manifest as the Server quickstart.
- **[Rust SDK](/docs/polyglot/rust/):** author deterministic workflows and
  activities and run native worker services.
- **[TypeScript SDK](/docs/polyglot/typescript/):** author workflows as
  replayed `async` functions and run workers on Node.js, Bun, or Deno. The
  client also runs on Cloudflare Workers and in browsers.

All first-party SDKs implement the same public service boundary.
The [Client and Worker Capabilities](/docs/polyglot/cli-python-parity/)
guide makes supported and intentionally different client and worker surfaces
explicit.

## Your first completed workflow

The [Quickstart](/docs/quickstart/) states the goal, prerequisites, time, and
expected outcome up front. It keeps Go, PHP, Python, Rust, and TypeScript equally available
while showing one runnable language path at a time.

## How Durable Workflow fits together

A Durable Workflow deployment has three parts:

- **The runtime** owns durable state, command and history recording, task
  matching, timers, schedules, namespaces, and authenticated protocols.
- **Application workers** run workflow and activity code through the
  [Go](/docs/polyglot/go/), PHP, Python, Rust, or TypeScript SDK. They can deploy
  with an application or as independent services and scale separately from
  the runtime.
- **Clients and operational tools** start, inspect, and command the same
  runtime-owned state through SDK clients, the `dw` CLI, HTTP APIs,
  machine-readable schemas, Waterline, and agent interfaces.

## One public durable-execution contract

The first-party SDKs share registered string workflow and activity type names
and a public payload envelope. The envelope identifies its codec and carries
portable values instead of PHP serialization, Python pickles, or Rust
implementation types.

Workflow workers reconstruct decisions from durable command and history
records. Activity and child-workflow input and results can cross language
boundaries when workers advertise the same public codec and register matching
type names. Consult the [Capability Index](/docs/capabilities/) and runtime
discovery before depending on a specific SDK surface.

## Learn from the matching examples

Use the [Quickstart](/docs/quickstart/) and the [Go](/docs/polyglot/go/),
[PHP](/docs/polyglot/php/), [Python](/docs/polyglot/python/),
[Rust](/docs/polyglot/rust/), or [TypeScript](/docs/polyglot/typescript/) SDK
guide to run end-to-end examples.

## Agent-operable by contract

Human operators and autonomous agents use the same machine-readable contract.
The testable loop is **Discover -> Change -> Run -> Diagnose -> Repair**:
version and capability manifests, explicit workflow commands, structured
results, typed history and worker/queue diagnostics, safe mutations, and
post-change verification. See the
[Agent Operating Loop](/docs/agent-operating-loop/) and the direct
[AI-agent evaluator](/docs/ai-agent-workflow-engine/).

## Do you need a workflow?

You probably need a workflow if:

- The process spans minutes, hours, or days
- You need to wait for a human approval step
- You need to wait for a webhook or other external event
- You need to pause and continue later without keeping a process running
- You need to be able to restart after a crash without causing bugs or duplicating work

If your task is "run five queued jobs in order and bail on the first failure,"
a job chain is usually a better fit. Durable Workflow is for cases where the
next step depends on an external event, a wait, or a decision that cannot be
known up front.
