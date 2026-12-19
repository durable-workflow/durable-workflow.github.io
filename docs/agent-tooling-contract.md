---
sidebar_position: 9.3
title: Agent Tooling Contract
description: Treat the Server HTTP API, dw CLI JSON, Server diagnostics, Waterline exports, and SDK fixtures as one machine-operable Durable Workflow contract.
tags:
  - ai
  - agents
  - operations
keywords:
  - durable workflow agent tooling
  - ai tooling contract
  - agent workflow diagnostics
  - machine readable workflow operations
---

# Agent Tooling Contract

Durable Workflow keeps AI-assisted operation boring by exposing Server facts
through stable contracts. A tool should not infer workflow state from HTML,
parse logs as the source of truth, or guess which SDK behavior matches a CLI
command. It should read the docs version, discover the Server, call documented
operations, and report named facts.

This page defines the contract shape that agents, scripts, SDKs, and any tool
built on top of them should preserve.

## Contract Layers

| Layer | Stable handle | Contract expectation |
| --- | --- | --- |
| Docs retrieval | Canonical `llms.txt` and `llms-full.txt` track the stable 2.0 documentation. `llms-2.0.txt` and `llms-full-2.0.txt` are pinned aliases for the same release line. | Use canonical URLs for 2.0 product work. Pin `-1.x.txt` when a URL must name the archived 1.x line, or `-2.0.txt` when a consumer requires an explicit major-version URL. |
| Server discovery | `GET /api/cluster/info`, `dw server:info --output=json`, `dw doctor --output=json` | Version, protocol and capability manifests, auth, and client compatibility are named fields. |
| Workflow operations | Server HTTP control-plane routes; `dw` JSON commands; Go, PHP, Python, Rust, and TypeScript SDK clients | Every client reports workflow id, run id, namespace, task queue, command status, and named failure fields without scraping a UI. |
| Diagnostics | `dw debug workflow --output=json`, `dw workflow:history --output=json`, `dw task-queue:describe --output=json` | Stuck-run, history, task-queue, worker, and compatibility facts are machine-readable and bounded. |
| Durable evidence | Waterline selected-run detail and history export | Replay, waits, timers, lineage, projection source, integrity checks, durable failures, and operator actionability come from typed state. |
| Cross-language parity | Shared request fixtures and SDK tests | Shared control-plane operations keep their request shape aligned across the CLI and SDKs. |

Each layer should be usable on its own. Together, they give an agent enough
context to make a small change, prove it, and explain the result.

## Tool Design {#mcp-tool-design}

A tool built for agents on top of the Server, such as a wrapper script or an
application's own agent integration, should expose Durable Workflow concepts
directly:

- Use product nouns such as workflow, run, task queue, schedule, history,
  failure, worker, namespace, and compatibility.
- Return stable identifiers and named status fields instead of prose-only
  summaries.
- Include bounded arrays and previews for history, failures, and payloads so a
  client can inspect them without downloading an unbounded trace.
- Separate discovery from mutation. A client should be able to ask what exists
  and what it may do before starting or commanding a workflow.
- Route mutations through the documented Server operations, such as
  `workflow:repair`, so their refusals stay structured.
- Use the narrowest Server role that fits: `viewer` for inspection, `operator`
  for commands.
- Never include secret values, customer-specific hostnames, or account-specific
  credentials in tool descriptions or result metadata.

Results should cite durable workflow facts that a human can reproduce through
`dw`, Waterline, or an SDK.

## Command And SDK Parity

Automation should be able to move between clients without semantic drift:

| Operation family | Required parity signal |
| --- | --- |
| start, signal, update, query, repair, cancel, terminate, archive | CLI and SDK request bodies match the documented control-plane shape. |
| history, describe, list, result | Responses preserve stable identifiers, status names, timestamps, and failure fields. |
| task queues and workers | Capacity, leases, slots, compatibility, and worker ids remain structured facts. |
| external execution | Input and result envelopes stay language-neutral and carry named bridge outcomes. |

When adding a CLI command or SDK method for a control-plane action, prefer a
shared fixture or documented JSON example that another client can assert
against. Human-friendly tables can exist, but JSON or JSONL is the automation
contract.

## Diagnosis Report Shape

When a tool explains a failed or stuck run, the report should include:

- docs version and source page used
- Server version
- command or SDK method called
- workflow id, run id, namespace, and task queue
- current status and latest durable failure summary
- recent typed history event names
- pending waits, timers, tasks, or external activity leases
- worker and task-queue compatibility facts when available
- named exit code, HTTP status, validation error, or blocked reason
- whether a repair was requested, and whether it was dispatched, refused, or
  not needed

That shape keeps reports portable across Server deployments and every SDK.

## Diagnose And Repair {#root-cause-and-remediation}

Use the `dw` CLI JSON contract and the Server HTTP control-plane routes to
inspect and repair a run:

```bash
dw debug workflow <workflow-id> --output=json
dw workflow:history <workflow-id> <run-id> --output=json
dw workflow:repair <workflow-id> --output=json
dw system:repair-status --output=json
dw system:repair-pass --output=json
```

Those commands are the supported contract for inspection, safe mutation,
diagnostics, and repair automation. Diagnose before repairing, and after a
repair re-read the run's status and history to confirm the expected transition.

## Guardrails For Agents

Give agents permission to automate ceremony, not to bypass the durable model:

- Keep workflow orchestration deterministic.
- Put I/O, randomness, external API calls, and credentials in activities or
  external handlers.
- Use signals, updates, queries, schedules, timers, and message streams instead
  of ad hoc state tables for workflow control.
- Treat Waterline history export as evidence, not as a mutation API.
- Treat Server database tables and internal routes as implementation details
  unless the public docs explicitly name them.

The invariant remains human-readable: workflows record durable decisions,
activities perform fallible work, and replay must be able to explain what
happened. The tooling contract gives agents stable handles for the rest.

## Related Pages

- [AI-Assisted Development](./ai-assisted-development.md)
- [Agent Operating Loop](./agent-operating-loop.md)
- [Client and Worker Capabilities](./polyglot/cli-python-parity.md)
- [Server HTTP API Reference](./polyglot/server-api-reference.md)
- [Monitoring](./monitoring.md)
