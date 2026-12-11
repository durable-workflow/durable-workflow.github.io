---
sidebar_position: 4
title: Timers
description: Use durable timers and deterministic workflow time without depending on wall-clock process state.
tags:
  - timers
  - deterministic-time
  - waits
keywords:
  - durable timers
  - deterministic time
  - workflow now
---

import TimerSimulator from '@site/src/components/TimerSimulator';

# Timers

:::caution Embedded Laravel library

This page documents the embedded Laravel library (`durable-workflow/workflow`), which is frozen: it gets security fixes but no new features. New projects use service mode; see [Move a Laravel app to service mode](/docs/laravel-adoption/).

:::

The framework provides the ability to suspend the execution of a workflow and resume at a later time. These are durable timers, meaning they survive restarts and failures while remaining consistent with workflow replay semantics. This can be useful for implementing delays, retry logic, or timeouts.

To use timers, call `timer($duration)` within your workflow:

```php
use function Workflow\V2\timer;
use Workflow\V2\Workflow;

class MyWorkflow extends Workflow
{
    public function handle(): string
    {
        timer(30);

        return 'The workflow waited 30 seconds.';
    }
}
```

<TimerSimulator />

## Delay resolution

Durable timer delays resolve to whole seconds. Pass integer seconds such as
`timer(1)`. When using a PHP interval string or `CarbonInterval`, a positive
fractional duration is rounded up to the next second. A 100 ms interval therefore
becomes one second. `timer(0)` still fires inline.

Service-mode PHP workflows use `WorkflowContext::sleep()` and `deferTimer()`.
From PHP SDK 3.9.0 they accept the same strings and intervals with the same
rounding; see [PHP SDK durations](../polyglot/php.md#durations).

Becoming due makes a timer eligible to fire. Queue latency and worker load can
delay its actual processing, so this resolution is not an exact wake-up guarantee.
It does not reduce the precision of recorded timestamps. See
[testing](../testing.md#keeping-delay-tests-fast) for tests that avoid real waits.

Timer behavior:

- each `timer()` call creates a durable timer row plus typed `TimerScheduled`, `TimerFired`, and, when superseded, `TimerCancelled` history events
- delayed timers run through a dedicated timer task before the workflow task is resumed
- `timer(0)` fires inline during the workflow task and does not create a timer task
- replay and query paths treat typed `TimerScheduled`, `TimerFired`, and `TimerCancelled` history as authoritative for timer lifecycle, so pure timers stay blocked until the committed fire event arrives and selected-run detail can rebuild open, fired, or cancelled timer waits from history
- Waterline surfaces timer waits in run detail and dashboard payloads
- engine-level `cancel()` and `terminate()` commands supersede open timer waits durably, and late timer jobs no-op instead of reopening the run

Timers of any duration work with every Laravel queue driver, including Amazon SQS — the engine transparently chunks long delays over the driver's per-message limit.

`sideEffect()` is available for replay-safe snapshots such as randomness or one-time branch inputs.

## Reading deterministic time

Inside a workflow body, use `Workflow::now()` (or `Workflow\V2\now()`) instead of Laravel's `now()` helper or `Carbon::now()` when you need the current time:

```php
use function Workflow\V2\activity;
use function Workflow\V2\now;
use Workflow\V2\Workflow;

class DurationAwareWorkflow extends Workflow
{
    public function handle(string $name): array
    {
        $startedAt = Workflow::now();
        $greeting = activity(GreetingActivity::class, $name);
        $finishedAt = Workflow::now();

        return [
            'greeting' => $greeting,
            'took_ms' => $finishedAt->getTimestampMs() - $startedAt->getTimestampMs(),
        ];
    }
}
```

`Workflow::now()` advances as the executor replays history events — it returns `recorded_at` of the last activity completion, timer fire, signal receipt, condition resolution, or child workflow completion the replay has consumed. Before any event is consumed, it returns the run's `started_at`. Outside a workflow fiber (for example in an activity or a query method that forwards to a non-workflow helper), it falls back to wall-clock `now()`.

Using `Workflow::now()` keeps your workflow deterministic: two replays of the same history produce the same time values, even if wall-clock time has advanced between them.

Repeated reads between durable steps return the same value. A deadline loop around a durable timer therefore terminates, and the difference between reads after two durable steps is their recorded elapsed time. An inline step such as `sideEffect()` also moves `Workflow::now()` to its recorded time; the service-mode SDK clocks report that read as unavailable, so see [clock differences across SDKs](../polyglot/python.md#clock-differences-across-sdks) before porting such code.

Don't use workflow time to order emitted events: several events can carry the same value. Order them by [Workflow Stream offset](../polyglot/workflow-streams.md), [outbox sequence](./message-streams.md) or a workflow-local counter.
