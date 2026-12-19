---
sidebar_position: 9.1
title: Agent Operating Loop
description: A runbook for AI agents to discover, change, run, diagnose, and repair workflows on a Durable Workflow Server.
tags:
  - ai
  - agents
  - operations
keywords:
  - durable workflow agent loop
  - ai workflow debugging
  - waterline history export
  - dw json output
---

# Agent Operating Loop

Durable Workflow is easiest for agents to operate when every step has a stable
handle on the Server. The loop below starts with the same invariant a human
learns, then uses machine-readable contracts for discovery, execution,
diagnosis, and repair.

## 1. Use The Right Docs Line

For stable 2.0 work, use the canonical bundle. It tracks the same unversioned
default Docs path human readers reach from the public site:

```text
https://durable-workflow.com/llms-full.txt
```

Use the version-specific 2.0 bundle when the URL itself must name the current
major line:

```text
https://durable-workflow.com/llms-full-2.0.txt
```

Use the explicit 1.x pin only when maintaining a 1.x application:

```text
https://durable-workflow.com/llms-full-1.x.txt
```

## 2. Discover The Server {#2-discover-the-local-workflow-surface}

Connect to a Server first. For local work, `dw server:start-dev` runs one on
`127.0.0.1:8080` with no other setup. Then read what it offers:

```bash
dw doctor --output=json
dw server:info --output=json
dw workflow:list --output=json
dw task-queue:list --output=json
```

These return the Server version, protocol and capability manifests, namespace
context, workflow visibility, and task-queue health. `GET /api/cluster/info`
returns the same discovery facts over HTTP. Check the
[capability index](./capabilities.md) for the SDK in use before relying on a
feature.

## 3. Make The Smallest Change

When editing workflow code, preserve the durable boundary:

- keep orchestration decisions in workflow code
- put I/O, randomness, network calls, and external credentials in activities
- use signals, updates, queries, timers, and message streams instead of ad hoc
  tables or queue jobs
- keep repeated human or AI input on signals or updates, and durable output on
  [Workflow Streams](./polyglot/workflow-streams.md)

That boundary matters more than the language. The Go, PHP, Python, Rust, and
TypeScript SDKs, `dw`, and external workers all describe the same control-plane
operations.

When no source edit is required, the "change" step can be an explicit operating
choice: pick the workflow type and task queue, give the start a stable
`--workflow-id` so a retry cannot start a second run, or send the signal or
update input the workflow is waiting for, with a `--request-id`.

## 4. Run Through Structured Handles

Use the most specific handle available for the task:

| Task | Preferred handle |
| --- | --- |
| Start or command a workflow | `dw workflow:start`, `dw workflow:signal`, `dw workflow:update`, or the SDK client |
| Wait for an outcome | `dw workflow:describe <id> --output=json`, `dw workflow:update --wait=completed`, or the SDK handle |
| Check compatibility | `dw server:info --output=json` and `/api/cluster/info` |
| Inspect queue health | `dw task-queue:describe <queue> --output=json` |
| Compare client and worker surfaces | [Client and Worker Capabilities](./polyglot/cli-python-parity.md) |
| Implement a worker in another language | [Worker Protocol](./polyglot/worker-protocol.md) |
| Implement an external handler | [External Execution Surface](./polyglot/external-execution.md) |

Prefer JSON or JSONL outputs for agent loops. Terminal tables are for humans.

## 5. Diagnose Before Repairing

Collect facts before changing code or replaying commands:

```bash
dw doctor --output=json
dw debug workflow <workflow-id> --output=json
dw workflow:history <workflow-id> <run-id> --output=json
dw task-queue:describe <queue> --output=json
```

`dw debug workflow` captures execution state, pending workflow and activity
tasks, task-queue backlog and pollers, recent failures, and compatibility
metadata in one call. If Waterline is enabled on the Server, its selected-run
history export adds waits, timers, lineage, projection source metadata, and
integrity checks.

Those facts let an agent tell a workflow bug from an unavailable worker, a
missing credential, a task-queue outage, an incompatible client, or a pending
operator action. Repair only when the facts point at stuck task state rather
than code or missing input:

```bash
dw workflow:repair <workflow-id> --output=json
```

## 6. Report With Contracts

Agent reports should cite stable facts, not screenshots:

- docs version and LLM bundle used
- Server version from `server:info` or `/api/cluster/info`
- workflow id, run id, namespace, and task queue
- command or SDK method called
- JSON status, exit code, or named failure reason
- whether a repair was requested, and its outcome
- recent typed history events and latest durable failure

That report shape is the same for a local development Server and a production
deployment, whichever SDK the workers use.

## 7. Verify The Change {#7-published-proof}

After a change or repair, run discovery and the run handles again. Confirm the
run's status and history moved as expected, the worker and task-queue facts are
healthy, and the diagnosed failure is gone or changed as predicted. Report what
was verified, not only what was attempted.

## Related Pages

- [AI-Assisted Development](./ai-assisted-development.md)
- [Agent Tooling Contract](./agent-tooling-contract.md)
- [Standalone Server](./polyglot/server.md)
- [CLI Command Reference](./polyglot/cli-reference.md)
- [Worker Protocol](./polyglot/worker-protocol.md)
- [External Execution Surface](./polyglot/external-execution.md)
