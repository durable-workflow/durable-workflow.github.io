---
sidebar_position: 9
title: AI-Assisted Development
description: Point coding agents at a Durable Workflow Server, its HTTP API, dw CLI JSON, SDKs, and Waterline instead of screenshots and guesses.
tags:
  - ai
  - agents
  - llms
keywords:
  - durable workflow ai docs
  - llms.txt
  - ai coding assistants
---

# AI-Assisted Development

A coding agent works best against Durable Workflow when it talks to a
[Durable Workflow Server](/docs/polyglot/server/) through documented,
machine-readable surfaces: the Server's HTTP API, `dw` CLI JSON output, the Go,
PHP, Python, Rust, and TypeScript SDKs, and Waterline. Nothing here needs an agent-specific
plugin or server. An agent that can run a shell command or make an HTTP request
can use all of it.

## Retrieval Surfaces

Ground the agent in the docs with these LLM artifacts:

| Surface | URL | Use |
| --- | --- | --- |
| canonical manifest | `https://durable-workflow.com/llms.txt` | Stable 2.0 docs index. Tracks the site's unversioned default Docs path. |
| canonical full bundle | `https://durable-workflow.com/llms-full.txt` | Single-file docs bundle matching the canonical manifest. |
| v1 manifest | `https://durable-workflow.com/llms-1.x.txt` | Version-pinned 1.x archive. |
| v1 full bundle | `https://durable-workflow.com/llms-full-1.x.txt` | Version-pinned 1.x stable bundle. |
| v2 manifest | `https://durable-workflow.com/llms-2.0.txt` | Version-pinned 2.0 index, equivalent to the canonical manifest. |
| v2 full bundle | `https://durable-workflow.com/llms-full-2.0.txt` | Version-pinned 2.0 bundle. |

Default agent prompts should fetch `/llms.txt` or `/llms-full.txt` for stable
2.0 work. Pin the `-1.x.txt` URLs only when maintaining a 1.x application.

## Give The Agent A Server

For local work, `dw server:start-dev` runs the native Server with bundled SQLite
on `127.0.0.1:8080`. It needs no Docker or separate installation, creates the
default namespace, and accepts only loopback binds, so an agent can start and
discard one safely. Application SDK workers run separately.

To work against a deployed Server, save it as a `dw` environment and give the
agent a token with the narrowest role that fits the task: `viewer` to inspect,
`operator` to start and command workflows. Then confirm the connection:

```bash
dw doctor --output=json
dw server:info --output=json
```

`dw doctor` reports the resolved connection, auth, and client/Server
compatibility as named fields, so the agent can tell a configuration problem
from a workflow problem before it changes anything.

## Operating Surfaces

Agents should prefer these over screenshots or prose:

- **Server HTTP API.** `GET /api/cluster/info` publishes the Server's version,
  protocol manifests, capabilities, and the external execution contract. The
  [Server HTTP API reference](/docs/polyglot/server-api-reference/) covers the
  control-plane routes.
- **`dw` CLI.** Every command takes `--output=json` and returns
  [stable exit codes](/docs/polyglot/cli#exit-codes). The
  [CLI reference](/docs/polyglot/cli-reference/) lists them.
- **SDK clients.** The Go, PHP, Python, Rust, and TypeScript SDKs share the control-plane
  and worker contracts. [Client and Worker Capabilities](/docs/polyglot/cli-python-parity/)
  shows where their roles differ.
- **Waterline.** The Server can serve Waterline, the operator UI. Its
  selected-run detail and history export carry typed history events, waits,
  timers, lineage, integrity checks, and durable failures. Use it as evidence,
  not as a mutation API.
- **Protocol schemas.** The [protocol-spec catalog](/docs/platform-protocol-specs/)
  publishes the JSON schemas behind these surfaces.

When an agent edits workflow code, point it at signals or updates for repeated
human or AI input and [Workflow Streams](/docs/polyglot/workflow-streams/) for
durable output, through the selected SDK's public API.

The [Agent Operating Loop](/docs/agent-operating-loop) turns these surfaces into
a repeatable discover-change-run-diagnose-repair runbook. The
[Agent Tooling Contract](/docs/agent-tooling-contract) defines how they line up.

## Facts To Collect

When an agent needs to explain a stuck workflow, collect these facts first:

1. `workflow_id` and `run_id`
2. current run status and latest failure summary
3. recent typed history events
4. open waits, timers, and pending tasks
5. worker and task-queue health
6. the Server version and the docs version, using `2.0` for current product
   work

`dw debug workflow <workflow-id> --output=json` captures most of them in one
call. That set is enough to tell a workflow bug from an unavailable worker, a
missing credential, a task-queue outage, an incompatible client, or a pending
operator action.

## Prompt Shape

Give coding agents explicit constraints and handles:

```text
Use Durable Workflow docs from https://durable-workflow.com/llms-full.txt.
Work against the Durable Workflow Server configured in dw (run `dw doctor
--output=json` first), or start a local one with `dw server:start-dev`.
Use dw commands with --output=json, the Server HTTP API, and the SDK's
public client for discovery, starts, results, history, and repair.
Diagnose with `dw debug workflow` before repairing, and re-check status and
history afterwards. Never scrape Waterline or parse terminal tables.
```

The goal is simple: humans learn the workflow/activity/replay invariant, and
tools operate the Server through documented contracts instead of inferred
behavior.
