---
sidebar_position: 8
title: Heartbeats
description: Report that a long-running activity attempt is alive, renew its lease, record progress and learn about cancellation, with the Durable Workflow Server's heartbeat rules and the Go, PHP, Python, Rust and TypeScript SDKs.
tags:
  - activities
  - heartbeats
  - timeouts
keywords:
  - activity heartbeat
  - heartbeat timeout
  - activity progress
  - activity lease
---

import Tabs from '@theme/Tabs';
import TabItem from '@theme/TabItem';

# Heartbeats {#heartbeats}

A heartbeat is a call that a running activity makes to tell the Server its
attempt is still alive. It renews the attempt's lease, resets the heartbeat
timeout, records optional progress, and returns whether the attempt should
stop. Heartbeat from any activity that runs longer than a few seconds, and
give it a heartbeat timeout, so that a crashed or stuck worker is noticed
quickly instead of at the end of a long start-to-close timeout. The attempt is
then used up, so set a
[retry policy](../defining-workflows/activities.md#options) if another worker
should take over.

## What the Server records {#what-the-server-records}

An activity worker heartbeats with
`POST /api/worker/activity-tasks/{task_id}/heartbeat`. The body carries the
claim's attempt fence (`lease_owner` and `activity_attempt_id`), plus
`registration_token` when the worker's registration returned one, and the
optional progress fields described [below](#progress-snapshots). The Server
refuses any other field with `422 unsupported_request_field`.

For a heartbeat from the attempt that currently holds the activity, the
Server, in one transaction:

- sets the attempt's last heartbeat time;
- renews the attempt's lease and its task's lease for the activity task
  timeout, 300 seconds by default (`DW_ACTIVITY_TASK_TIMEOUT`). While the run
  is cleaning up after a cancellation request, each renewal lasts at most 10
  seconds and never runs past the cleanup deadline;
- moves the heartbeat deadline to the time it records the heartbeat plus
  the activity's `heartbeat_timeout`;
- records an `ActivityHeartbeatRecorded` event with the attempt, the
  heartbeat time, the new lease expiry and the progress;
- answers with `can_continue: true`, `cancel_requested: false`,
  `heartbeat_recorded: true`, `lease_expires_at` and `last_heartbeat_at`.

A heartbeat never moves the start-to-close or schedule-to-close deadline, so
an attempt can't run longer by heartbeating. Every accepted heartbeat adds an
event to the run's history, so heartbeat on a fixed cadence rather than in a
tight loop.

When the attempt can't continue, the Server records nothing and answers with
`can_continue: false` and a `reason`. `cancel_requested` is `true` when the
activity should stop because of a cancellation, for example with reason
`run_cancelled`, `run_terminated`, `activity_cancelled` or `task_cancelled`.
A closed run, a closed or replaced attempt and an expired lease give reasons
such as `run_closed`, `attempt_closed`, `stale_attempt` and `lease_expired`.
A heartbeat from a lease owner that no longer holds the attempt is refused
with `409`, for example `lease_owner_mismatch` or `stale_attempt`. A late
heartbeat never wins back a lease that expired.

## Send heartbeats {#send-heartbeats}

Each example imports a list of chunks, heartbeats after each chunk with the
progress so far, and stops when the Server says the attempt can't continue.

<Tabs groupId="sdk-language">
<TabItem value="go" label="Go" default>

```go
package imports

import (
	"context"

	"go.durable-workflow.com/sdk/worker"
)

type ImportInput struct {
	Chunks []string
}

func storeChunk(ctx context.Context, chunk string) error {
	// Write the chunk to the destination, idempotently.
	return nil
}

func importChunks(ctx context.Context, input ImportInput) (int, error) {
	total := float64(len(input.Chunks))
	for index, chunk := range input.Chunks {
		if err := storeChunk(ctx, chunk); err != nil {
			return 0, err
		}
		done := float64(index + 1)
		if err := worker.RecordActivityHeartbeat(ctx, worker.ActivityProgress{
			Message: "importing",
			Current: &done,
			Total:   &total,
			Unit:    "chunks",
		}); err != nil {
			return 0, err
		}
	}
	return len(input.Chunks), nil
}
```

`worker.RecordActivityHeartbeat` waits for the Server's answer. When the
Server cancels the attempt, the activity's context ends and
`context.Cause(ctx)` is `worker.ErrActivityCancelled`; pass `ctx` to the
calls the activity makes so they stop too. See
[Go activities](https://go.durable-workflow.com/sdk/worker/#RecordActivityHeartbeat).

</TabItem>
<TabItem value="php" label="PHP">

```php
<?php

use DurableWorkflow\Attribute\Activity;
use DurableWorkflow\Worker\ActivityContext;

final class ImportActivities
{
    #[Activity('imports.import-chunks')]
    public function importChunks(ActivityContext $context, array $chunks): int
    {
        foreach ($chunks as $index => $chunk) {
            $this->storeChunk($chunk);
            $context->heartbeat(['chunks_done' => $index + 1, 'chunks_total' => count($chunks)]);
        }

        return count($chunks);
    }

    private function storeChunk(string $chunk): void
    {
        // Write the chunk to the destination, idempotently.
    }
}
```

`heartbeat()` sends its array as the progress `details`. It throws
`ActivityCancelled` when the Server answers that the attempt must stop; let it
propagate. See [PHP activity heartbeats](https://php.durable-workflow.com/build/failures-retries/#heartbeat-long-attempts).

</TabItem>
<TabItem value="python" label="Python">

```python
from durable_workflow import activity


async def store_chunk(chunk):
    """Write the chunk to the destination, idempotently."""


@activity.defn(name="imports.import-chunks")
async def import_chunks(chunks):
    ctx = activity.context()
    for index, chunk in enumerate(chunks):
        await store_chunk(chunk)
        await ctx.heartbeat({"chunks_done": index + 1, "chunks_total": len(chunks)})
    return len(chunks)
```

`heartbeat()` sends its dictionary as the progress `details`. It raises
`ActivityCancelled` on a cancellation and `ActivityWorkerLost` when the
attempt lost its authority; let both propagate. A synchronous activity uses
`ctx.heartbeat_sync()`. See
[Python heartbeat requests](https://python.durable-workflow.com/guides/activities/#long-activities).

</TabItem>
<TabItem value="rust" label="Rust">

```rust
use durable_workflow::{json, ActivityError, Value, Worker};

async fn store_chunk(_chunk: &Value) -> durable_workflow::Result<()> {
    // Write the chunk to the destination, idempotently.
    Ok(())
}

pub fn register(worker: &mut Worker) {
    worker.register_activity("imports.import-chunks", |ctx, input| async move {
        let chunks = input.get(0).and_then(Value::as_array).cloned().unwrap_or_default();
        for (index, chunk) in chunks.iter().enumerate() {
            store_chunk(chunk).await?;
            let response = ctx
                .heartbeat(json!({"chunks_done": index + 1, "chunks_total": chunks.len()}))
                .await?;
            if response.should_stop() {
                return Err(ActivityError::new("ImportStopped", "the Server stopped this attempt").into());
            }
        }
        Ok(json!(chunks.len()))
    });
}
```

`heartbeat()` sends its value as the progress `details` and returns the
Server's answer. `should_stop()` is true when the answer has
`cancel_requested` or `can_continue: false`. See
[Rust activity heartbeats](https://rust.durable-workflow.com/durable_workflow/guide/activities/index.html#go-on-where-the-last-attempt-stopped).

</TabItem>
<TabItem value="typescript" label="TypeScript">

```ts title="import-chunks.ts"
import { defineActivity } from '@durable-workflow/sdk/workflow';
import { implementActivity } from '@durable-workflow/sdk/worker';

export const importChunks = defineActivity<[chunks: string[]], number>('imports.import-chunks', {
  startToCloseTimeout: 3_600,
  heartbeatTimeout: 30,
  retryPolicy: { maxAttempts: 5, backoffSeconds: [1, 5, 30] },
});

async function storeChunk(chunk: string, signal: AbortSignal): Promise<void> {
  // Write the chunk to the destination, idempotently, and stop when signal aborts.
  signal.throwIfAborted();
}

export const importChunksActivity = implementActivity(importChunks, async (ctx, chunks) => {
  for (const [index, chunk] of chunks.entries()) {
    await storeChunk(chunk, ctx.signal);
    await ctx.heartbeat({ message: 'importing', current: index + 1, total: chunks.length, unit: 'chunks' });
    ctx.signal.throwIfAborted();
  }
  return chunks.length;
});
```

When the Server answers that the attempt must stop, `ctx.signal` aborts with
an `ActivityStopped` reason. See
[`ctx.heartbeat()`](https://typescript.durable-workflow.com/api/sdk/worker/ActivityContext/#heartbeat).

</TabItem>
</Tabs>

## Choose a cadence {#heartbeat-cadence-and-receipts}

The first heartbeat deadline starts when the Server leases the attempt,
before the worker receives the task and before activity code runs. Each
accepted heartbeat sets the next deadline to the time the Server recorded it
plus `heartbeat_timeout`. Sending the request or receiving its response
doesn't start a new window, so request latency, transport retries and
pauses in the worker all use up the window. If no heartbeat arrives in time,
the Server times the attempt out with kind `heartbeat` and retries it under
the activity's retry policy; see
[Heartbeat timeout](./timeouts.md#heartbeat-timeout).

Choose a cadence well inside the timeout and bound the work between two
heartbeats. With a 30-second timeout, a heartbeat every 10 seconds can work
if each chunk of work, plus the request and its retries, fits in the time
left. Measure those delays and leave margin. There is no automatic progress
heartbeat or batching: the activity sends each heartbeat itself.
Worker-registration heartbeats and workflow-task heartbeats don't keep an
activity alive.

An activity learns about a cancellation from a heartbeat's answer, so one
that never heartbeats runs until it returns, and the Server then refuses its
late result. A single blocking call needs a helper that heartbeats while it runs;
give the call its own deadline and stop the helper when the call returns.
Python workers can follow the
[helper-thread recipe](https://python.durable-workflow.com/guides/activities/#one-long-blocking-call).

## Progress snapshots {#progress-snapshots}

A heartbeat can carry a progress snapshot at the top level of its body. The
Server checks each field it receives:

| Field | Type |
| --- | --- |
| `message` | String |
| `current` | Finite number |
| `total` | Finite number |
| `unit` | String |
| `details` | JSON object or array |

Any other value is refused with `422 invalid_heartbeat_progress`. The Server
stores the snapshot on `ActivityHeartbeatRecorded` under `progress`, and
Waterline and history exports show the latest one for the activity and its
attempt.

The Go SDK's `worker.ActivityProgress` and the TypeScript SDK's heartbeat
options set all five fields. The PHP, Python and Rust SDKs send what you pass
to `heartbeat()` as `details`. Keep snapshots small and meant for people, such
as `2 of 5 chunks`; a heartbeat is not a log stream.

## Resume from the last heartbeat {#acknowledged-checkpoint}

A retried attempt can continue where the previous one stopped. When a worker
declares the `activity_heartbeat_resume` capability, the Server includes
`last_heartbeat_details` and `last_heartbeat_at` in the claim of every retry
attempt: the `details` of the newest heartbeat any earlier attempt of the
same activity recorded.

| SDK | Read the last heartbeat on a retry |
| --- | --- |
| Go | `worker.LastActivityHeartbeat(ctx)`, which returns nil without a recorded heartbeat, and `worker.ErrActivityHeartbeatResumeUnavailable` where the claim can't carry one, such as in a local activity |
| PHP | `$context->lastHeartbeatCheckpoint()`, which returns `null` without a recorded heartbeat |
| Python | `ctx.last_heartbeat_checkpoint()`, which returns `None` without a recorded heartbeat |
| Rust | `ctx.last_heartbeat_checkpoint()`, which returns `Ok(None)` without a recorded heartbeat |
| TypeScript | `ctx.lastHeartbeatCheckpoint()`, which returns `null` without a recorded heartbeat and throws `ActivityHeartbeatResumeUnavailable` where the claim can't carry one, such as in a local activity |

A heartbeat whose answer the worker never received may or may not have been
recorded, so resume from what the claim says, not from what the previous
attempt believed it sent. The heartbeat details record only the activity's
own progress: an external operation has its own commit point, so reuse a stable
idempotency key and check the provider's receipt before repeating it. When
an external operation needs exclusive ownership, have the provider reject
stale fencing tokens. See
[activity retries and idempotency](../constraints/execution-guarantees.md#activity-execution-is-at-least-once).
