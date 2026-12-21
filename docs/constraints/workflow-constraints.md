---
sidebar_position: 2
description: The determinism rules for workflow code in the Go, PHP, Python, Rust and TypeScript SDKs, the replay-safe helpers that replace clocks, randomness and IO, and replay-aware logging.
---

import Tabs from '@theme/Tabs';
import TabItem from '@theme/TabItem';

# Workflow Constraints {#workflow-constraints}

Each workflow task gives a worker the run's history, and the SDK runs the
workflow function again from the start, matching each durable call it makes
against the recorded events. The workflow function must make the same durable
calls, in the same order, every time it sees the same history. When it
doesn't, the SDK can't match the history, the workflow task fails, and the
Server records the failure and retries the task instead of recording new
commands.

So workflow code must not depend on anything that can change between runs of
the same history:

- **The clock.** Use the SDK's replay-safe clock where it has one, pass the
  time in as an argument, or record it with a
  [side effect](../features/side-effects.md). Wait with durable timers, never
  by sleeping the thread.
- **Randomness and new IDs.** Use the SDK's replay-safe helpers or a side
  effect.
- **IO and live state.** Network calls, files, databases, caches,
  environment variables, the current user and mutable global state belong in
  activities. Pass the values the workflow needs as arguments, or read them in
  an activity.
- **Concurrency.** Run durable calls concurrently only through the SDK's
  parallel and selection helpers. Threads, goroutines and ordinary promise
  races finish in an order that depends on timing.
- **Unordered iteration.** Sort a map's keys before scheduling work from it.
- **Code changes.** Changing the durable calls a running workflow makes needs
  a [version marker](../features/versioning.md).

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
time; see [Replay-safe workflow time](../polyglot/php.md#replay-safe-workflow-time).

</TabItem>
<TabItem value="python" label="Python">

| Instead of | Use |
| --- | --- |
| `datetime.now()`, `time.time()` | `ctx.replay_now()`; `ctx.now()` is the run's fixed start time |
| `time.sleep()`, `asyncio.sleep()` | `yield ctx.start_timer()` |
| `random.random()`, `uuid.uuid4()` | `ctx.random()`, `ctx.uuid4()`, `ctx.uuid7()` |
| Direct HTTP, file or database calls | `yield ctx.schedule_activity()` |
| Threads or tasks | `ctx.parallel()`, `ctx.select()`, or yielding a list of commands |

See [Determinism Rules](../polyglot/python.md#determinism-rules).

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

[Replay tests](../testing.md) against recorded histories catch what these
rules and tools miss.

## Logging from workflow code {#workflow-logging}

The SDK replays a workflow from its history on every workflow task, so an
ordinary log call in workflow code writes again on every task. A workflow
with 50 steps logs its first line 50 times. Use the SDK's replay-aware logger
instead. It writes only when the code runs for the first time.

| SDK | Replay-aware logger |
| --- | --- |
| Go | `ctx.Logger()` returns the worker's `*slog.Logger` with the run and task identity, and drops records during replay. See [Metrics and logging](../polyglot/go.md#metrics). |
| PHP | `$context->logger()` writes through the worker's PSR-3 logger, with the run's identity, after the Server accepts the workflow task. See [Replay-aware workflow logging](../polyglot/php.md#workflow-logging). |
| Python | `ctx.logger` is silent during replay, and adds no run identity. See [Replay-Aware Logging](../polyglot/python.md#replay-aware-logging). |
| Rust | `ctx.logger()` writes to the application's `tracing` subscriber with the run's identity. See [Replay-aware workflow logging](../polyglot/rust.md#workflow-logging). |
| TypeScript | `ctx.logger` writes to the worker's `logger` with the run's identity, and drops records during replay. See [Workflow identity and logging](../polyglot/typescript.md#identity-and-logging). |

Logging is a process observation, not a durable effect. Keep workflow
decisions independent of replay state and log delivery. A replay-aware logger
is not an exactly-once outbox: a worker that dies between the Server
accepting the task and the write loses those lines, and the Rust logger can
repeat a message from an attempt that was never committed. Put durable
business effects behind an activity.
