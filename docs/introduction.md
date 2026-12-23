---
sidebar_position: 1
description: What Durable Workflow is, what you run, and where to begin.
tags:
  - concepts
  - getting-started
  - workflows
keywords:
  - durable workflow
  - polyglot workflow engine
  - AI agent workflow engine
  - durable orchestration
---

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
- **You want to know if your language can do it:** see
  [What each SDK supports](./capabilities.md).

## What you run {#self-hosted-server}

- **[The Server](./polyglot/server.md).** One program with a database. It records the steps, keeps
  the timers and hands out the work. You can turn on a web page that shows every workflow.
- **Your workers.** Programs that you write with an SDK and run where you like. They execute the
  steps, and connect to the Server over HTTP.
- **Your application.** It starts workflows and asks for their results, with the same SDK.

There's no other service, and no cloud account. [How it works](./how-it-works.md) shows what
happens between them.

## Choose your language {#choose-an-sdk}

[Go](./polyglot/go.md), [PHP](./polyglot/php.md), [Python](./polyglot/python.md),
[Rust](./polyglot/rust.md) or [TypeScript](./polyglot/typescript.md). You can mix them: a workflow
in one language can call activities in another.

## When you don't need it {#do-you-need-a-workflow}

If your task is "run five jobs in order and stop at the first failure", a job queue does that with
less. Durable Workflow is for work that waits for people or other systems, takes longer than a
process lives, or must not lose its place after a crash.
