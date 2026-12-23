---
sidebar_position: 9.1
title: Use Durable Workflow with a Coding Agent
description: Give a coding agent the documentation, a local Server and the dw command, so that it can write, run, debug and repair workflows by itself.
tags:
  - ai
  - agents
  - operations
keywords:
  - durable workflow agent
  - ai workflow debugging
  - llms.txt
  - dw json output
---

# Use Durable Workflow with a Coding Agent {#agent-operating-loop}

A coding agent can write, start and repair workflows by itself. It needs three things: the
documentation, a Server, and the `dw` command. There's no plugin to install.

## Set it up {#prompt-shape}

1. [Install `dw`](./polyglot/cli.mdx#install) on the machine where the agent works.
2. Put this into the agent's instructions, for example into `AGENTS.md` or `CLAUDE.md`:

   ```text
   This project uses Durable Workflow.
   Documentation: https://durable-workflow.com/llms.txt lists all pages,
   https://durable-workflow.com/llms-full.txt has them in one file.

   - Start a local Server with `dw server:start-dev`. Connect `dw` to it once:
     `dw env:set local --server=http://127.0.0.1:8080 --token=dev-token --make-default`
   - Use `dw` with --output=json. Don't parse its tables or the web page.
   - Workflow code must do the same on every replay. Network calls, files, random
     values and the time belong in activities.
   - Give every start a --workflow-id, so that a second try can't start a second run.
   - When a workflow is stuck, run `dw debug workflow <workflow-id> --output=json`
     before you change or repair anything.
   - After a change, run the workflow again with a new --workflow-id, and check its
     status and history.
   ```

The Server from `dw server:start-dev` can only be reached from this machine. If you run one there too,
give the agent its own with `--data-dir=./agent-data --port=8081`, and use this port in the `env:set`
line. Your activities still do what they do anywhere, so let the agent use test accounts.

## Let it work on a real Server {#2-discover-the-local-workflow-surface}

Give the agent its own token with the smallest role that is enough:

| Role | The agent can |
| --- | --- |
| `viewer` | Look at workflows, history and queues |
| `operator` | Also start, signal, cancel and repair workflows |

`dw doctor --output=json` tells whether the address, the token and the versions fit. Arguments,
results and error messages can contain personal data, and the agent can read them.

## What it uses {#4-run-through-structured-handles}

| Task | Command |
| --- | --- |
| Start a workflow | `dw workflow:start --type=order --task-queue=orders --workflow-id=order-1042 --output=json` |
| See its status and result | `dw workflow:describe order-1042 --output=json` |
| Answer a waiting workflow | `dw workflow:signal order-1042 approve --output=json` |
| Find out why it's stuck | `dw debug workflow order-1042 --output=json` |
| See every step | `dw workflow:history order-1042 --output=json` |
| See whether workers are there | `dw task-queue:describe orders --output=json` |
| Try a blocked step again, after the code is fixed | `dw workflow:repair order-1042 --output=json` |

All commands have fixed [exit codes](./polyglot/cli.mdx#exit-codes). The
[HTTP API](./polyglot/server-api-reference.md) can do the same.

## When the agent reports a problem {#6-report-with-contracts}

Ask for facts that you can check: the workflow ID and run ID, the status, the last error, whether a
worker listens on the queue, the versions of Server and SDK, and what it changed. With the IDs, you
find the same run in [Waterline](./monitoring.md#built-in-waterline).

## Build your own agent tools {#mcp-tool-design}

If you wrap Durable Workflow in tools for an agent, for example in an MCP server:

- Keep looking and changing apart, in separate tools with separate tokens.
- Return the IDs and statuses as the Server names them.
- Limit how much history a tool returns.
- Never put a token into a description or a result.

To run an agent **as** a workflow, so that it survives a crash between two turns, see
[Workflow patterns](./workflow-patterns.md).
