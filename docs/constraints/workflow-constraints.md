---
sidebar_position: 2
title: Rules for Workflow Code
description: What workflow code may and may not do, why, and what to use instead of the clock, random values, threads and ordinary logging, in Go, PHP, Python, Rust and TypeScript.
tags:
  - determinism
  - replay
  - logging
keywords:
  - deterministic workflow
  - workflow constraints
  - replay-safe clock
  - workflow logging
---

import Tabs from '@theme/Tabs';
import TabItem from '@theme/TabItem';

# Rules for Workflow Code {#workflow-constraints}

A workflow survives a crash because the worker can rebuild it. It runs your
workflow function again from the start, and hands it the recorded result of every
step that is done. For that, the function has to take the same steps in the same
order each time. It must be **deterministic**.

Activities have a different rule. They don't run again when a workflow is
rebuilt, but after a failure one can run a second time. So they must be
[safe to repeat](./execution-guarantees.md).

| | Workflow code | Activity code |
| --- | --- | --- |
| Network, files, databases | No | Yes |
| The clock, random values, new IDs | Only through the SDK | Yes |
| Waiting | Only with the SDK's timers | Yes, within the activity's time limits |
| Threads, goroutines, unawaited tasks | No, use the SDK's parallel calls | Yes |
| Global state that changes, environment variables | No | Yes |
| Logging | Through the SDK's logger | Yes |

## What to use instead {#replacements}

<Tabs groupId="sdk-language">
<TabItem value="go" label="Go" default>

| Instead of | Use |
| --- | --- |
| `time.Now()` | `ctx.Now()` |
| `time.Sleep`, `time.After` | `workflow.Sleep` |
| `math/rand`, a new UUID | `workflow.RandomInt64`, `workflow.RandomUUID`, `workflow.SideEffect` |
| Goroutines, channels, `select` | `workflow.Parallel`, `workflow.All`, `workflow.Select` |
| Ranging over a map to schedule work | Sorted keys |

The [`workflowcheck` analyzer](../polyglot/go.md#workflowcheck) finds clock
reads, random values, map iteration, goroutines, channels and common IO in
workflow functions.

</TabItem>
<TabItem value="php" label="PHP">

| Instead of | Use |
| --- | --- |
| `time()`, `new DateTimeImmutable()` | `$context->replayNow()` |
| `sleep()`, `usleep()` | `$context->sleep()` |
| `random_int()`, `uniqid()` | `$context->sideEffect()` |
| Direct HTTP, database or cache calls | `$context->activity()` |
| Concurrent durable calls | `$context->all()`, `$context->select()` |

`replayNow()` throws `ReplayClockUnavailable` where the SDK can't prove the
time; see [Replay-safe workflow time](https://php.durable-workflow.com/build/workflows-activities/#read-replay-safe-workflow-time).

</TabItem>
<TabItem value="python" label="Python">

| Instead of | Use |
| --- | --- |
| `datetime.now()`, `time.time()` | `ctx.replay_now()`; `ctx.now()` is the run's fixed start time |
| `time.sleep()`, `asyncio.sleep()` | `yield ctx.start_timer()` |
| `random.random()`, `uuid.uuid4()` | `ctx.random()`, `ctx.uuid4()`, `ctx.uuid7()` |
| Direct HTTP, file or database calls | `yield ctx.schedule_activity()` |
| Threads or tasks | `ctx.parallel()`, `ctx.select()`, or yielding a list of commands |

See [Determinism Rules](../polyglot/python.md#replay-safe-code).

</TabItem>
<TabItem value="rust" label="Rust">

| Instead of | Use |
| --- | --- |
| `SystemTime::now()` | `ctx.replay_now()` |
| `tokio::time::sleep` | `ctx.sleep()`, `ctx.start_timer()` |
| `thread_rng`, a new UUID | `ctx.uuid_v4()`, `ctx.side_effect()` |
| `tokio::select!`, `tokio::spawn` | `ctx.select()`, `ctx.parallel()` |
| Iterating a `HashMap` to schedule work | A `BTreeMap` or sorted keys |

See [Rust determinism rules](../polyglot/rust.md#rust-determinism-rules).

</TabItem>
<TabItem value="typescript" label="TypeScript">

| Instead of | Use |
| --- | --- |
| `Date.now()`, `new Date()` | Not provided: the TypeScript SDK has no replay-safe clock. Pass the time in, or record it with `ctx.sideEffect()`. |
| `setTimeout` | `ctx.sleep()`, `ctx.condition()` |
| `Math.random()`, `crypto.randomUUID()` | `ctx.sideEffect()` |
| `Promise.all()`, `Promise.race()` over durable calls | `ctx.all()`, `ctx.race()`, `ctx.any()`, `ctx.allSettled()` |

The worker refuses a task that waits on two or more durable calls through
`Promise.all()` or `Promise.race()` with `ungrouped_concurrent_await`. Workflow
code runs without a sandbox; see [Define workflows and activities](../polyglot/typescript.md#define).

</TabItem>
</Tabs>

Pass in what the workflow needs to know as input, or read it in an activity.
When you change the steps of a workflow that has open runs, see
[Change a workflow while runs are open](../features/versioning.md).

A worker that can't match the code with the history doesn't guess. The run stops
and stays open until you [deploy code that fits](../features/versioning.md#blocked-run).
[Replay tests](../testing.md) find such code before you deploy it.

## Logging {#workflow-logging}

An ordinary log call writes its line again each time the workflow is rebuilt. The
SDK's logger writes it only the first time:

| SDK | Replay-aware logger |
| --- | --- |
| Go | `ctx.Logger()` returns the worker's `*slog.Logger` with the run and task identity, and drops records during replay. See [Metrics and logging](https://go.durable-workflow.com/sdk/metrics/#Recorder). |
| PHP | `$context->logger()` writes through the worker's PSR-3 logger, with the run's identity, after the Server accepts the workflow task. See [Replay-aware workflow logging](https://php.durable-workflow.com/build/workflows-activities/#log-from-workflow-code). |
| Python | `ctx.logger` is silent during replay, and adds no run identity. See [Replay-Aware Logging](https://python.durable-workflow.com/guides/observing/#log-from-a-workflow). |
| Rust | `ctx.logger()` writes to the application's `tracing` subscriber with the run's identity. See [Replay-aware workflow logging](https://rust.durable-workflow.com/durable_workflow/guide/observing/index.html#log-from-a-workflow). |
| TypeScript | `ctx.logger` writes to the worker's `logger` with the run's identity, and drops records during replay. See [Workflow identity and logging](../polyglot/typescript.md#identity-and-logging). |

A line can still be missing or appear twice when a worker crashes. If something
has to happen exactly when the workflow gets there, put it into an activity.
