---
title: Task Queues
description: How tasks reach your workers, how to limit what runs at the same time, and what to do when a task queue waits.
tags:
  - task-queues
  - workers
  - operations
keywords:
  - task queue
  - worker slots
  - concurrency limit
  - no active workers
---

# Task Queues {#task-queue-admission}

A task queue is a name, such as `orders`. A workflow or an activity is put into a
queue, and a worker takes tasks out of the queues you start it for. You don't create a
queue. It exists as soon as somebody uses its name.

Use one queue until you have a reason for a second one:

- **Another program or language runs the activity.** Give each its own queue.
- **An outside system can take only a few calls at once.** See
  [below](#retry-load-and-downstream-budgets).
- **Some work must not wait behind other work,** for example behind a nightly import.

For separate customers or environments, use
[namespaces](./namespace-auth-workers.md) instead.

## How a task reaches a worker {#task-matching}

A worker asks the Server for tasks of its queue. The Server gives it one that it can run:
the workflow or activity type must be registered in this worker, and its
[build ID](./worker-build-id-rollout.md) must fit. The worker keeps the task for a
limited time and extends that time while it works.

If the worker dies, the time runs out. A workflow task goes to another worker. An
activity gets another attempt unless its
[retry policy](../defining-workflows/activities.md#options) allows no more.

## Limit what runs at the same time {#worker-slots}

Each worker process has a number of slots for workflow tasks and for activities. When
they're all in use, tasks wait in the queue.

| SDK | Workflow tasks | Activities |
| --- | --- | --- |
| Go | `MaxConcurrentWorkflowTasks`, 10 | `MaxConcurrentActivityTasks`, 10 |
| PHP | One task at a time for each process, so start more processes | The same |
| Python | `max_concurrent_workflow_tasks`, 10 | `max_concurrent_activity_tasks`, 10 |
| Rust | `.max_concurrent_workflow_tasks()`, 10 | `.max_concurrent_activity_tasks()`, 10 |
| TypeScript | `maxConcurrentWorkflowTasks`, 4 | `maxConcurrentActivityTasks`, 8 |

More processes mean more slots. If a queue must not go above a limit, multiply the two.

## Protect an outside system {#retry-load-and-downstream-budgets}

A payment provider allows ten calls at once. Put the activity into a queue of its own,
`payments`, and start workers for it with ten slots in total. All workflows can use this
queue, and together they never make more than ten calls at once.

- **Slots limit calls at the same time, not calls per minute.** For that, use a rate
  limiter in the activity.
- **Waiting isn't a failure,** but the time limits for the activity's start and for the
  whole activity keep running.
- **A [local activity](../features/local-activities.md) ignores this limit,** because it
  runs in the workflow worker.

When the outside system is down, hold its activities, and let them go on later:

```bash
dw task-queue:pause-activities payments --reason='payment provider is down'
dw task-queue:resume-activities payments
```

## When tasks wait {#status-reference}

```bash
dw task-queue:describe payments
```

| Status | It means | Do this |
| --- | --- | --- |
| `accepting` | Workers have free slots | If a task still waits, check that a worker has registered its type |
| `saturated` | All slots are in use | Start more workers, or give them more slots |
| `no_slots` | The workers have no slots for this kind of task | Check the settings of the worker |
| `no_active_workers` | No worker asks for tasks of this queue | Start one, and compare the queue's name, the namespace and the Server's address |
| `full` | 16 [queries](../features/queries.md) are open. More wait for a place, and get `query_task_queue_full` if none becomes free in time | Send fewer queries, or start more workers |

`dw debug workflow <workflow-id>` says which queue and which type an open workflow is
waiting for.

## Move an activity to another queue {#recorded-activity-queues}

A queue is written down when a step is scheduled. So a change in your code applies only to
new steps. For those that are already waiting, keep a worker on the old queue:

1. Start workers for the new queue.
2. Deploy the workflow code that names the new queue.
3. Keep the old workers until `dw task-queue:retirement <old queue>` says that nothing
   needs them.

If you've stopped them too early, start one again for the old queue. Repairing the
workflow doesn't move the activity.
