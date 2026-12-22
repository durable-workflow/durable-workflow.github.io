---
sidebar_position: 25
title: Sticky Execution
description: Let a worker keep a run's history in a bounded cache between workflow tasks, with the advisory affinity, replay modes and history suffixes the Durable Workflow Server records, in the Go, PHP, Python, Rust and TypeScript SDKs.
tags:
  - sticky-execution
  - replay
  - operations
keywords:
  - sticky execution
  - sticky replay cache
  - cold replay fallback
  - worker_id routing
  - sticky cache diagnostics
---

import Tabs from '@theme/Tabs';
import TabItem from '@theme/TabItem';

# Sticky Execution {#sticky-execution}

Sticky execution lets a worker keep a run's history in a bounded,
process-local cache after it completes a workflow task. When the same worker
claims the run's next task, the Server sends only the events recorded since,
and the worker replays from its cache instead of downloading the whole
history again.

Sticky execution saves transfer and decoding work. It changes nothing about
correctness: progress is committed only through durable history, and a
replay from the complete history, called a cold replay, is always valid.
Workflow code must give the same results with an empty cache.

## What the Server records {#what-the-server-records}

A worker that completes a workflow task can claim the run with a
`sticky_cache` object in its completion. The claim names the worker, the
workflow, the run and the worker's build, the TTL the worker wants, the last
history event the cache holds, and the worker's cache metrics. The Server:

- requires worker protocol `1.18` or newer, and refuses the completion with
  `409 portable_worker_affinity_protocol_floor_unavailable` otherwise;
- requires the worker to have registered the `sticky_execution` capability and
  marked it supported in its capability manifest, and refuses with
  `409 worker_capability_not_supported` otherwise;
- requires the claim to name exactly the worker that holds the task, the
  task's workflow and run, and the worker's registered build ID (or its SDK
  version when it registered no build ID), and refuses with
  `409 sticky_cache_identity_mismatch` otherwise;
- refuses a claim that reports a cached boundary from a worker that didn't
  register `sticky_history_suffix`, with `422 sticky_history_suffix_not_supported`;
- records the worker as the run's `sticky_worker_id` until `sticky_until`,
  the completion time plus the claimed TTL. A run that the completion closes
  or continues as new keeps no affinity;
- keeps the worker's reported cache metrics with its registration.

### Routing identity {#routing-identity}

Sticky affinity is advisory. It doesn't hold a ready task for its owner, give
the owner priority, or delay other workers. Ready workflow tasks are matched
as usual, by priority, availability and fairness, and the usual
compatibility, workflow type, queue, capacity and lease checks still apply.
Any eligible worker can claim the next task, including while the owner's
affinity is active and when the owner has no free workflow slots. Raising
the TTL doesn't create a longer reservation.

When a worker claims a workflow task, the Server records the replay it should
expect in the task's `sticky_replay_mode`:

| Replay mode | When |
| --- | --- |
| `sticky_hit_expected` | The run's sticky owner claimed the task before `sticky_until`. |
| `forced_cold_replay` | The run has an owner, but another worker claimed the task, or the affinity expired. |
| `cold_replay` | The run has no sticky owner. |

A `forced_cold_replay` is not a failure. It means the optimization didn't
apply to that task, which is normal during deployments, scaling and worker
restarts.

### History suffixes {#history-suffixes}

A worker that registers both `sticky_execution` and `sticky_history_suffix`
reports the last history event its cache holds with each completion. When
that worker claims the run's next task as `sticky_hit_expected`, the Server
sends only the events after that boundary, with `history_after_sequence` and
`history_last_sequence` in the task. On any other claim it sends the
complete history from the start. A worker whose cache doesn't end exactly
where the suffix starts discards the entry and reads the complete history.

## Turn on the cache {#turn-on-the-cache}

<Tabs groupId="sdk-language">
<TabItem value="go" label="Go" default>

```go
package orders

import "go.durable-workflow.com/sdk/worker"

func newWorker(registry *worker.Registry) *worker.Worker {
	return worker.New(registry, worker.Config{
		TaskQueue:       "orders",
		StickyExecution: true,
		StickyCacheSize: 200,
	})
}
```

Go SDK 1.13.0 and later, on a Server that advertises `sticky_execution` and
`sticky_history_suffix`; on another Server the worker logs that and runs
without the cache. `StickyCacheSize` bounds the cache by runs (100 by
default, least recently used first), the cache keeps at most 16 MiB of
history, and an entry expires after 300 seconds. See
[Sticky execution](../polyglot/go.md#sticky-execution) in the Go SDK guide.

</TabItem>
<TabItem value="php" label="PHP">

```php
<?php

use DurableWorkflow\Client;
use DurableWorkflow\Worker;

function ordersWorker(Client $client): Worker
{
    return new Worker(
        $client,
        'orders',
        stickyCacheCapacity: 200,
        stickyCacheTtlSeconds: 300,
    );
}
```

Every PHP worker keeps a sticky cache and registers `sticky_execution` and
`sticky_history_suffix`. The cache holds 100 runs for 300 seconds by default;
both values must be positive. `Worker::stickyCacheMetrics()` returns its
`hit`, `miss`, `eviction` and `forced_cold_replay` counts.

</TabItem>
<TabItem value="python" label="Python">

```python
from durable_workflow import Worker


def orders_worker(client, workflows, activities):
    return Worker(
        client,
        task_queue="orders",
        workflows=workflows,
        activities=activities,
        sticky_cache_capacity=200,
        sticky_cache_max_bytes=16 * 1024 * 1024,
        sticky_cache_ttl_seconds=300,
    )
```

The cache is off by default; a `sticky_cache_capacity` above zero turns it
on. It stores encoded history, bounded by run count, total bytes and TTL,
so allow extra memory for decoding and replay. See the
[Python sticky execution guide](https://python.durable-workflow.com/guides/sticky-execution/).

</TabItem>
<TabItem value="rust" label="Rust">

```rust
use durable_workflow::{Result, StickyCacheOptions, Worker};
use std::time::Duration;

pub fn configure(worker: Worker) -> Result<Worker> {
    worker.sticky_cache(
        StickyCacheOptions::new(200)
            .max_history_bytes(16 * 1024 * 1024)
            .ttl(Duration::from_secs(300)),
    )
}
```

Rust SDK 3.4.0 and later. The cache is off by default. It holds encoded
history, not live workflow instances, and each replay decodes a fresh
snapshot. `Worker::sticky_cache_metrics()` returns its counts. See
[Bounded sticky execution](../polyglot/rust.md#bounded-sticky-execution) in
the Rust SDK guide.

</TabItem>
<TabItem value="typescript" label="TypeScript">

```ts title="sticky-worker.ts"
import { type ActivityImplementation, Worker } from '@durable-workflow/sdk/worker';
import type { WorkflowDefinition } from '@durable-workflow/sdk/workflow';

export function ordersWorker(
  workflows: WorkflowDefinition<readonly never[], unknown>[],
  activities: ActivityImplementation<readonly never[], unknown>[],
): Worker {
  return new Worker({
    endpoint: 'http://localhost:8080',
    token: process.env.DW_WORKER_TOKEN,
    taskQueue: 'orders',
    workflows,
    activities,
    stickyCacheSize: 200,
    stickyCacheTtlSeconds: 300,
  });
}
```

TypeScript SDK 0.4.0 and later. Sticky execution is on by default, with 100
runs and a TTL of 300 seconds; `stickyCacheSize: 0` turns it off. The worker
keeps the running workflow itself in memory, so a warm task continues it with
only the new events. The histories it keeps for those runs are bounded at
about 16 MiB per worker. See
[Run a worker](../polyglot/typescript.md#worker) in the TypeScript SDK guide.

</TabItem>
</Tabs>

A cache entry is keyed by workflow ID, run ID and build ID. When an entry is
missing, evicted, expired or doesn't match the task, the worker replays the
complete history.

## Deployments, drain and rollout {#deployments-drain-and-rollout}

Replacement workers don't inherit caches, so a rollout raises
`forced_cold_replay` until the new workers warm their own. Give each worker
process a unique worker ID, so that diagnostics can tell an old cache owner
from a new process. A draining worker stops claiming new tasks, and other
workers replay its runs cold without waiting for its affinity to expire.

Build compatibility and workflow definition routing still decide whether a
worker may run a workflow task. Sticky execution never routes a run to code
that can't replay it; see
[Worker Compatibility Routing](../polyglot/worker-compatibility-routing.md).

## Metrics and diagnostics {#metrics-and-diagnostics}

Operator metrics report the namespace's sticky execution under
`sticky_execution`:

| Metric | Meaning |
| --- | --- |
| `active_sticky_runs` | Open runs whose affinity hasn't expired. |
| `ready_sticky_tasks` | Ready workflow tasks of those runs. They are not held for their owners. |
| `leased_sticky_tasks` | Leased workflow tasks claimed with a recorded affinity. |
| `hit_expected_last_minute` | Claims labelled `sticky_hit_expected` in the last minute. |
| `forced_cold_replay_last_minute`, `miss_last_minute` | Claims labelled `forced_cold_replay` in the last minute. |
| `cold_replay_last_minute` | Claims labelled `cold_replay` in the last minute. |
| `hit_rate_last_minute`, `miss_rate_last_minute` | Expected hits and forced cold replays as a share of both. |
| `capacity_pressure_tasks` | The same count as `ready_sticky_tasks`. |

A low hit rate can come from other workers claiming tasks, TTL expiry,
worker replacement or cache eviction. Compare the claiming worker IDs and the
cache metrics workers report before changing a TTL or cache size. A high
forced cold replay rate means the cache isn't saving work, not that anything
is wrong.

## Replay-safe code {#replay-safe-code}

Workflow code must behave the same with a warm cache and with a cold replay.
Base decisions on durable history only: inputs, activity results, timers,
signals, updates, side effects and version markers. Don't rely on mutable
globals, local files, open sockets, object identity, random values or the
system clock. A warm cache might preserve such state by accident for one
task, then lose it on the next. See
[Workflow Constraints](../constraints/workflow-constraints.md) and
[Side Effects](./side-effects.md).

## Support by SDK {#support-by-sdk}

| SDK | Sticky execution |
| --- | --- |
| Go | 1.13.0 and later, with `worker.Config.StickyExecution`. |
| PHP | Every worker, with a configurable size and TTL. |
| Python | With `sticky_cache_capacity` above zero. |
| Rust | 3.4.0 and later, with `Worker::sticky_cache(...)`. |
| TypeScript | 0.4.0 and later, unless `stickyCacheSize` is 0. |

See [Portable Worker Affinity](../polyglot/portable-worker-affinity.md) for
how workers declare the capability.
