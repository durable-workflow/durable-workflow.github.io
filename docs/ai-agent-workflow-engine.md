---
sidebar_position: 9
title: Is Durable Workflow a good workflow engine for AI agents?
description: What Durable Workflow does for AI agents that take many turns, wait for people or must survive a crash, and when to choose something else.
tags:
  - ai
  - agents
  - evaluation
  - polyglot
keywords:
  - Is Durable Workflow good for AI agents
  - workflow engine for AI agents
  - self-hosted agent workflow engine
  - durable AI agent
---

# Is Durable Workflow a good workflow engine for AI agents?

**Yes, if your agent takes many steps and you want to host everything yourself.** An agent that answers
within one request doesn't need it.

## What it solves {#what-exists-now}

| Problem | With Durable Workflow |
| --- | --- |
| The agent stops on turn 14, and all model calls before it are lost and paid for | Each answer of the model is recorded. After a crash, the agent goes on with turn 15 |
| A model or a tool fails now and then | Each call has its own [retries and time limits](./defining-workflows/activities.md#options) |
| Somebody has to approve a step | The agent waits for a [signal](./features/signals.md), for minutes or weeks, and no process has to stay up |
| The user writes while the agent is working | [Message streams](./features/message-streams.md) keep the order, and nothing gets lost |
| The user wants to see the answer as it's written | [Workflow streams](./polyglot/workflow-streams.md) pass on each part. The TypeScript SDK doesn't have them |
| Nobody knows why the agent did something | Every step is in the [history](./monitoring.md#built-in-waterline), with its input and result |

[AI agent loops that resume](./workflow-patterns.md#ai-agent-loop) has the code. You write the loop in
Go, PHP, Python, Rust or TypeScript, and call the model with the library that you already use.

A coding agent can also **operate** your workflows, see
[Use Durable Workflow with a coding agent](./agent-operating-loop.md).

## When to choose something else {#who-should-choose-it}

- **You want a hosted service.** There's no managed cloud and no service-level agreement. You run the
  Server yourself, as one program with a database.
- **You need an agent framework.** Durable Workflow has no prompts, model clients or memory. It runs
  the loop that you write, also around a framework.
- **You need many ready integrations or a long record in production.** The project is younger than
  others. [Compare workflow engines](./comparing-workflow-engines.md) names them.

## Try it {#try-it}

The [Quickstart](/docs/quickstart/) takes a few minutes and needs no account and no API key.
