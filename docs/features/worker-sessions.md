---
sidebar_position: 24
title: Worker Sessions
description: Run a series of activities on one worker that holds a session lease, for GPU memory, local files or other process-local state, with the lease, admission and holder-loss rules the Durable Workflow Server enforces, in the Go, PHP, Python, Rust and TypeScript SDKs.
tags:
  - activities
  - workers
  - affinity
  - operations
keywords:
  - worker sessions
  - activity affinity
  - gpu workers
  - filesystem local workers
  - worker protocol sessions
---

import Tabs from '@theme/Tabs';
import TabItem from '@theme/TabItem';
import SdkSupport from '@site/src/components/SdkSupport';

# Worker Sessions {#worker-sessions}

A worker session runs a series of activities on one worker. Use one when
several activity steps share something a single process holds: a model loaded
into GPU memory, files downloaded to a local disk, or an open connection to a
device. The Server gives the session to one worker at a time and offers the
session's activities only to that worker while its lease holds.

A session doesn't make process memory durable. If the worker that holds it
stops or is lost, another worker can take the session over, and it must
rebuild what the first one held.

## What the Server records and enforces {#what-the-server-records-and-enforces}

A workflow names a session on each activity that must run in it. The
`schedule_activity` command carries a `worker_session` object, and the Server
records it with the activity's options:

| Field | Default | Bound |
| --- | --- | --- |
| `session_id` | Required | Non-empty; unique in the namespace. |
| `queue` | The activity's task queue | Must match the activity's queue when both are set. |
| `requirements` | None | Capability strings, such as `gpu:nvidia-l4` or `fs:documents`. |
| `lease_seconds` | 120 | At most 86,400. |
| `ttl_seconds` | 1,800 | At most 2,592,000 (30 days). |
| `max_concurrent_activities` | 1 | At most 1,000. |
| `create_if_missing` | `true` | |
| `allow_reacquire_after_failure` | `true` | |

The Server offers a session's activity only to a worker that:

- registered the `worker_sessions` capability and marked it supported in its
  capability manifest;
- polls the session's task queue;
- lists every one of the session's requirements in its registration
  `capabilities`;
- holds the session, or can create or take it over.

Queue routing comes first, so a session never moves an activity to another
queue. Each worker registration also caps the sessions it holds at once with
`max_concurrent_worker_sessions`.

### Holding a session {#holding-a-session}

At most one worker holds a session lease at a time. The Server gives the
lease to a worker when one of these is true:

- no session with that ID exists and `create_if_missing` is true. The first
  admitted activity creates it;
- the worker already holds it;
- the session's lease expired or its holder was lost, and
  `allow_reacquire_after_failure` is true.

A worker can also create the session itself before it polls, with
`POST /api/worker/sessions`. The Server refuses that request with
`worker_not_registered` for a worker that hasn't registered, and with
`session_queue_mismatch` when the session's queue isn't the worker's.

The session lease doesn't replace the activity's own lease. Each attempt
still has its own attempt ID, lease, heartbeats, timeouts and outcome, and a
late result from a superseded attempt is refused as for any activity.

### Lifecycle {#lifecycle}

| Event | Effect |
| --- | --- |
| An activity in the session heartbeats | Renews the session lease and the attempt lease. |
| `POST /api/worker/sessions/{sessionId}/heartbeat` | Renews the session lease without an activity. |
| `DELETE /api/worker/sessions/{sessionId}` | Closes the session. |
| `DELETE` with `"reason": "worker_shutdown"` | The session becomes `orphaned`, and another worker can take it over at once. If `allow_reacquire_after_failure` is false, it closes for good. |
| The lease isn't renewed in time | The session becomes `expired`. |
| The holder's registration goes stale or disappears | The session becomes `orphaned`. |
| The absolute TTL passes | The session ends with `ttl_expired`. |

Closing a session and reaching its TTL end that session ID for good: a later
activity in it never starts, and ends at its schedule-to-start or
schedule-to-close timeout. Give session activities one of those timeouts,
and use a new session ID for new work. An expired or orphaned session can be
taken over when `allow_reacquire_after_failure` is true. The new holder keeps
the session's original TTL; renewing a lease never extends it.

The Server checks a session's lease and TTL when it reads the session, so a
status changes on the next read after the deadline passes, not exactly at
it.

When the Server can't give a worker a session, it answers with one of these
reasons:

| Reason | Meaning |
| --- | --- |
| `session_requirements_not_met` | The worker's capabilities don't cover the session's requirements. |
| `session_owned_by_another_worker` | Another worker holds a live lease. |
| `session_missing` | No session exists and `create_if_missing` is false. |
| `session_closed` | The session was closed and can't be reopened. |
| `session_reacquire_disallowed` | The holder was lost and `allow_reacquire_after_failure` is false. |
| `session_activity_limit_exceeded` | The session already runs `max_concurrent_activities` attempts. |
| `worker_session_limit_exceeded` | The worker already holds `max_concurrent_worker_sessions` sessions. |
| `session_not_found`, `session_not_active`, `session_owner_mismatch` | A heartbeat names a missing session, one that isn't active, or one another worker holds. |

### Cancellation and shutdown {#cancellation-and-shutdown}

Workflow cancellation reaches an activity in a session through its heartbeat
response, as for any activity; holding a session never lets an activity
ignore it. When a worker stops, its SDK closes its
sessions with the reason `worker_shutdown`, so that another worker can take
them over at once.
Activities that are still running finish, fail, are cancelled or expire under
their own attempt leases.

## Run activities in a session {#run-activities-in-a-session}

Each example downloads a document and converts it on the same worker. The
workflow uses one session per run, so a new run never reuses a session ID
that an earlier run closed.

<Tabs groupId="sdk-language">
<TabItem value="go" label="Go" default>

```go
package documents

import (
	"time"

	dw "go.durable-workflow.com/sdk"
	"go.durable-workflow.com/sdk/worker"
	"go.durable-workflow.com/sdk/workflow"
)

type Job struct {
	ID  string
	URL string
}

var (
	Download = dw.Activity[Job, string]("documents.download")
	Convert  = dw.Activity[string, string]("documents.convert")
)

func convertDocument(ctx workflow.Context, job Job) (string, error) {
	options := workflow.ActivityOptions{
		StartToCloseTimeout:    time.Minute,
		ScheduleToStartTimeout: 5 * time.Minute,
		WorkerSession: &workflow.WorkerSessionOptions{
			ID:           "documents:" + job.ID,
			Requirements: []string{"fs:documents"},
		},
	}
	path, err := workflow.CallActivityWithOptions(ctx, Download, job, options)
	if err != nil {
		return "", err
	}
	return workflow.CallActivityWithOptions(ctx, Convert, path, options)
}

func newWorker(registry *worker.Registry) *worker.Worker {
	return worker.New(registry, worker.Config{
		TaskQueue:           "documents",
		WorkerSessions:      true,
		SessionCapabilities: []string{"fs:documents"},
	})
}
```

Set `WorkerSessions` on the activity worker and
on the workflow worker. An activity can close its
session with `worker.CloseWorkerSession(ctx)`, and a running activity whose
session is lost stops with a cause that matches `worker.ErrWorkerSessionLost`.
See [Worker sessions](https://go.durable-workflow.com/sdk/worker/#CloseWorkerSession) in the Go documentation.

</TabItem>
<TabItem value="php" label="PHP">

```php
<?php

use DurableWorkflow\Attribute\Workflow;
use DurableWorkflow\Worker\WorkerSessionOptions;
use DurableWorkflow\Worker\WorkflowContext;

final class ConvertDocumentWorkflow
{
    #[Workflow('documents.convert-document')]
    public function run(WorkflowContext $context, string $jobId, string $url): string
    {
        $session = new WorkerSessionOptions(sessionId: 'documents:'.$jobId);
        $options = [
            'start_to_close_timeout' => 60,
            'schedule_to_start_timeout' => 300,
            'worker_session' => $session->toWire(),
        ];

        $path = $context->activity('documents.download', [$jobId, $url], $options);

        return $context->activity('documents.convert', [$path], $options);
    }
}
```

Every PHP worker supports worker sessions. A workflow passes the session's
`toWire()` array as the activity's `worker_session` option.
`Worker::workerSession($options)` returns a handle with `create()`,
`renew()` and `close($reason)` for explicit lifecycle calls.

A PHP worker lists the requirements it can satisfy with
`sessionCapabilities`, for example
`new Worker($client, 'documents', sessionCapabilities: ['gpu:nvidia-l4'])`. It
can then hold sessions whose `requirements` are all in that list.
`maxConcurrentWorkerSessions` caps the sessions it holds at once, and defaults
to 10. Earlier PHP workers register no requirement capabilities, so they hold
only sessions without `requirements`. The Laravel and Symfony bridges read
`worker.session_capabilities` and `worker.max_concurrent_worker_sessions`.

</TabItem>
<TabItem value="python" label="Python">

```python
from durable_workflow import Worker, WorkerSessionOptions, workflow


@workflow.defn(name="documents.convert-document")
class ConvertDocument:
    def run(self, ctx, job_id, url):
        session = WorkerSessionOptions(
            session_id="documents:" + job_id,
            requirements=("fs:documents",),
        )
        options = dict(
            worker_session=session,
            start_to_close_timeout=60,
            schedule_to_start_timeout=300,
        )
        path = yield ctx.schedule_activity("documents.download", [job_id, url], **options)
        return (yield ctx.schedule_activity("documents.convert", [path], **options))


def build_worker(client, activities):
    return Worker(
        client,
        task_queue="documents",
        workflows=[ConvertDocument],
        activities=activities,
        capabilities=["fs:documents"],
    )
```

Every Python worker supports worker sessions; `capabilities` lists the
requirements it satisfies and `max_concurrent_worker_sessions` caps the
sessions it holds (10 by default). `worker.worker_session(options)` returns a
handle with `create()`, `renew()` and `close(reason)`. See
[Worker sessions](https://python.durable-workflow.com/guides/activities/#keep-activities-on-one-worker) in the Python SDK
documentation for a recipe that rebuilds the local resource after holder loss.

</TabItem>
<TabItem value="rust" label="Rust">

```rust
use durable_workflow::{Worker, WorkerSessionOptions, json};

pub fn configure(worker: Worker) -> Worker {
    let mut worker = worker.worker_sessions(true).capabilities(["fs:documents"]);
    worker.register_workflow("documents.convert-document", |ctx, input| async move {
        let job_id = input.get(0).and_then(|value| value.as_str()).unwrap_or_default().to_owned();
        let session = WorkerSessionOptions::new(format!("documents:{job_id}"))
            .requirements(["fs:documents"]);
        let path = ctx
            .activity("documents.download", input.clone())
            .in_worker_session(session.clone())
            .await?;
        ctx.activity("documents.convert", json!([path]))
            .in_worker_session(session)
            .await
    });
    worker
}
```

The worker opts in with
`Worker::worker_sessions(true)` and lists the requirements it satisfies with
`capabilities(...)`. Inside an activity, `ctx.worker_session()` returns the
session's handle. Local activities can't use session routing. See
[Worker sessions](https://rust.durable-workflow.com/durable_workflow/struct.WorkerSessionOptions.html) in the Rust documentation.

</TabItem>
<TabItem value="typescript" label="TypeScript">

```ts title="documents.ts"
import { type ActivityImplementation, Worker } from '@durable-workflow/sdk/worker';
import { defineActivity, defineWorkflow, withActivityOptions } from '@durable-workflow/sdk/workflow';

export const download = defineActivity<[jobId: string, url: string], string>('documents.download');
export const convert = defineActivity<[path: string], string>('documents.convert');

export const convertDocument = defineWorkflow('documents.convert-document', async (ctx, jobId: string, url: string) => {
  const options = {
    startToCloseTimeout: 60,
    scheduleToStartTimeout: 300,
    workerSession: { id: `documents:${jobId}`, requirements: ['fs:documents'] },
  };
  const path = await ctx.activity(withActivityOptions(download, options), jobId, url);
  return ctx.activity(withActivityOptions(convert, options), path);
});

export function buildWorker(activities: ActivityImplementation<readonly never[], unknown>[]): Worker {
  return new Worker({
    endpoint: 'http://localhost:8080',
    token: process.env.DW_WORKER_TOKEN,
    taskQueue: 'documents',
    workflows: [convertDocument],
    activities,
    workerSessions: { capabilities: ['fs:documents'] },
  });
}
```

The worker opts in with `workerSessions`:
`capabilities` lists the requirements it satisfies, and
`maxConcurrentSessions` caps the sessions it holds (10 by default). A worker
that only runs the workflow needs `workerSessions: true`. Inside an activity,
`ctx.closeWorkerSession(reason)` closes the session. Local activities can't
use session routing. See
[`WorkerSessionOptions`](https://typescript.durable-workflow.com/api/sdk/workflow/WorkerSessionOptions/) in the TypeScript
API reference.

</TabItem>
</Tabs>

## Rebuild state after holder loss {#rebuild-state-after-holder-loss}

When the holder disappears mid-sequence, activities that were running behave
like any others: their leases expire, the Server schedules another attempt if
their [retry policy](../defining-workflows/activities.md#options) allows one
and fails them otherwise, and late results are refused. Results
already committed replay without running the activity again. A new holder
then takes over the session and runs the remaining activities.

Write session activities so that each one can rebuild the local resource
from durable input, such as the job ID or a URL, when it isn't present. Use
idempotency keys for external effects that an interrupted attempt might have
started.

## Inspect sessions {#inspect-sessions}

`GET /api/worker-sessions` lists the namespace's sessions with their status
(`active`, `closed`, `expired`, `failed` or `orphaned`), holder, queue,
requirements, lease and TTL deadlines and failure reason, and
`GET /api/worker-sessions/{sessionId}` describes one. The Server advertises
the session contract in `GET /api/cluster/info` under
`worker_protocol.server_capabilities.worker_sessions`, and publishes it as
[`worker-sessions-runtime.schema.json`](/platform-protocol-specs/worker-sessions-runtime.schema.json).

## Support by SDK {#support-by-sdk}

<SdkSupport features="worker_sessions" />

## Choose a worker session {#choose-a-worker-session}

Prefer ordinary activities when the steps are independent, and one larger
activity when the whole operation is one atomic side effect. Use a session
only when several activity steps must share a worker-local resource and the
workflow can afford to rebuild it after a worker is lost. See
[Which kind of activity](../defining-workflows/activities.md#choosing-a-primitive)
for the other kinds.
