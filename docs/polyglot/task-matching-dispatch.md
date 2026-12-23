---
sidebar_position: 6
title: Task Matching and Dispatch
description: Understand how Durable Workflow turns ready durable tasks into worker assignments over long polls.
tags:
  - worker-protocol
  - task-queues
  - operations
  - dispatch
keywords:
  - task matching
  - task dispatch
  - matching role
  - ready task discovery
---

# Task Matching and Dispatch

Use this guide when you need to reason about how Durable Workflow finds ready
work and assigns it to compatible workers. This is the contract behind
workflow-task polls and activity-task polls.

The core idea is that Durable Workflow separates two concerns:

- durable history and task state stay in the database
- task matching decides which live worker gets the next eligible task

## What the matching role does

The matching role is responsible for:

- discovering ready workflow and activity tasks
- narrowing the eligible set by namespace, connection, queue, and
  compatibility family
- surfacing tasks to one worker at a time
- converting a successful claim into a lease with expiry
- preserving the task when a claim fails, and a workflow task when its lease
  expires or its worker disappears
- applying the [retry policy](../defining-workflows/activities.md#options) when an
  activity's lease expires: a new attempt if one remains, a failure otherwise
- making wake and backlog state visible to operators

Matching does not replace durable history, workflow replay, or task execution.
It decides who gets a chance to execute next.

## In-server HTTP matching

Workers reach the matching contract through the worker protocol:

- `POST /api/worker/workflow-tasks/poll`
- `POST /api/worker/activity-tasks/poll`

Every Server node does the matching itself. There is no separate matching
process to run.

## Ready-task discovery

The matching role looks for durable tasks that are actually ready to run now:

- the task kind matches the poller (`workflow` or `activity`)
- the task is in `ready` state
- the task's `available_at` has arrived
- namespace, queue, connection, and compatibility filters still match
- activity polls also require a matching advertised activity type

Long-poll wakeups are an acceleration path, not the correctness path. If the
wake signal is delayed or missing, the task still becomes visible through
durable polling. A wake failure should raise latency, not strand work.

## Claim, lease, and backpressure

Matching only offers an opportunity. Ownership starts when one worker
successfully claims the task and receives a lease.

That lease gives Durable Workflow its backpressure behavior:

- one worker owns the task until the lease is renewed, completed, released, or
  expired
- a failed or stale worker does not permanently trap the task
- a workflow task is delivered again after its lease expires; an activity gets
  another attempt only if its retry policy allows one
- incompatible workers do not steal the lease; they get an explicit rejection

Because work is lease-based, queue pressure shows up as backlog, stale leases,
or repeated redelivery instead of as hidden in-memory loss.

## Queue partitioning

The main partitioning primitives are:

- **namespace** for tenant or environment boundaries
- **connection** and **queue** for work-routing boundaries
- **compatibility family** for compatibility-marker routing safety
- **activity type filters** for workers that only execute selected activities

Use separate queues when you want stronger isolation, independent worker pools,
or different downstream budgets. Use compatibility families when the same
queue must stay live across a rollout or rollback without letting in-flight
work drift to incompatible executors.

## Recorded activity queues {#recorded-activity-queues}

An activity's resolved connection and queue are stored when it is scheduled. A change to an activity class, `ActivityOptions`, PHP SDK activity options or Python `schedule_activity(..., queue=...)` affects newly scheduled activities. Existing executions keep their recorded queue through retries and repair. A worker registering on a new queue does not move old work. Existing workflow runs keep their own workflow queue too.

### Change routing with an overlap window {#change-recorded-routing}

1. Start workers for the new queue in the correct namespace. Verify their activity types, positive activity slots and build compatibility. Keep the old workflow and activity pools available.
2. Deploy the new routing for new work. Preserve compatible code for existing runs and respect their build pins. A new queue is not a migration of recorded executions.
3. Inspect affected runs and both queues. Account for pending and leased activities, future retry availability, passive open runs, children and continuation chains that still need old workers. A zero ready-task count does not cover these dependencies.
4. Retire old workers only after you have accounted for those dependencies and stopped new work from creating them. Current snapshots are not an atomic retirement guard. If you cannot establish this, keep the old pool available. [Server #519](https://github.com/durable-workflow/server/issues/519) owns the guarded inventory and retirement capability.

### Inspect and recover stranded work {#recorded-queue-diagnostics}

Use an operator credential and the same namespace as the affected run. Set the origin, namespace, old queue and selected workflow/run IDs explicitly:

```bash
curl -fsS "$DW_SERVER_URL/api/task-queues/$OLD_QUEUE" \
  -H "Authorization: Bearer $DW_OPERATOR_TOKEN" \
  -H "X-Durable-Workflow-Control-Plane-Version: 2" \
  -H "X-Namespace: $DW_NAMESPACE"
curl -fsS "$DW_SERVER_URL/api/workflows/$WORKFLOW_ID/runs/$RUN_ID/debug" \
  -H "Authorization: Bearer $DW_OPERATOR_TOKEN" \
  -H "X-Durable-Workflow-Control-Plane-Version: 2" \
  -H "X-Namespace: $DW_NAMESPACE"
```

Queue visibility reports `admission.activity_tasks.status: no_active_workers` when no active, non-stale worker is registered on that queue. The run debug response includes `pending_activities[].queue`, `activity_task_queues` and findings such as `pending_activity_queue_without_active_pollers`. If workers are present but do not advertise the required activity type, look for `pending_activity_type_unsupported`. Registration alone does not prove a worker is making progress.

The debug response is a bounded run snapshot, not a complete queue inventory. It includes at most 25 pending activities. Queue counters and empty snapshots cannot prove that concurrent or future work has no dependency on the old pool.

Restore a compatible worker on the **recorded** queue, with the required activity type and available slots, before its deadlines expire. Repair or restarting a worker does not change that queue or extend the original total deadline. If the work is no longer wanted, deliberately cancel the affected run and reconcile any external effects. Do not edit stored queue fields as a migration procedure.

A finite schedule-to-start timeout can expire while an activity waits for a worker. Schedule-to-close bounds the whole activity execution, including retry delays. These bounds apply only when configured. Deadline enforcement does not move the activity to a live queue, and an already terminal timeout is not revived by restoring workers. See [activity and workflow timeouts](../features/timeouts.md).

## What operators should watch

Use these surfaces together:

- task-queue visibility for ready depth and active slots
- worker fleet visibility for active vs stale pollers on each queue
- `dw system:operator-metrics --json` or `/api/system/operator-metrics` for
  live backlog, repair, worker, and health counters
- health and Waterline diagnostics for unhealthy tasks, stale leases, and
  compatible-worker gaps
- rolling-upgrade checks when an overlap window is live and matching must
  block unsafe claims

If the oldest ready-task age grows while compatible workers are available, the
matching path is not making forward progress quickly enough. If ready tasks are
preserved but no compatible worker can claim them, that is a compatibility
problem, not a matching-loss problem.

## Related references

- [Worker Protocol](/docs/polyglot/worker-protocol) for poll, heartbeat,
  complete, and fail verbs
- [Task Queue Admission](/docs/polyglot/task-queue-admission) for
  worker slots and poll limits on top of matching
- [Rolling Upgrades](/docs/rolling-upgrades) for rollout procedure when
  matching and compatibility are both in play
- [Server Config Reference](/docs/polyglot/server-config-reference) for poll
  timing
