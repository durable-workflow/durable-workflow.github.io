---
sidebar_position: 6
title: Task Queue Admission
description: Size worker slots, limit held polls and read why a task queue is waiting on the Server.
tags:
  - admission
  - operations
  - task-queues
  - bounded-growth
keywords:
  - task queue admission
  - worker slots
  - bounded worker queues
---

# Task Queue Admission

Task queue admission keeps one queue, tenant, or downstream dependency from consuming the whole worker fleet. It has three parts:

- worker registrations advertise local workflow and activity slots
- each Server node can limit how many worker polls it holds open
- query tasks have a bounded pending queue so synchronous reads fail fast instead of growing without limit

Admission sits on top of the matching contract. Read
[Task Matching and Dispatch](/docs/polyglot/task-matching-dispatch) for
how ready work is discovered and leased.

## How The Budget Is Applied

Workflow and activity polling starts with the workers that are currently registered for a namespace and task queue. Each worker advertises `max_concurrent_workflow_tasks` and `max_concurrent_activity_tasks`; the Server adds up the active, non-stale workers to get the queue's registered slot capacity. The number of slots and workers is what limits how many tasks run at once. The Server has no lease limit or dispatch rate limit of its own.

`DW_WORKER_LONG_POLL_MAX_CONCURRENT` limits the workflow and activity polls that one node holds open, and `DW_QUERY_TASK_POLL_MAX_CONCURRENT` limits its query-task polls. A poll that would have to wait past the limit gets HTTP `429` with `long_poll_capacity_exhausted` and `Retry-After: 1`. Without a value there is no limit. See the [configuration reference](./server-config-reference.md#native-server-3x).

The Server holds a query until a worker answers it. A namespace can have 16 pending or leased query tasks. Further queries get HTTP `429` with `query_task_queue_full`.

## Retry load and downstream budgets {#retry-load-and-downstream-budgets}

First attempts and retries both take a worker slot. When all slots are busy, eligible work waits. Waiting doesn't fail the activity, but schedule-to-start and schedule-to-close clocks and workflow deadlines keep running, so waiting can exhaust a timeout.

To protect a rate-limited API, put its activities on their own task queue and give the workers of that queue few activity slots. Slots limit how many calls run at once, not how many run per minute. One activity attempt may also make several HTTP calls if your activity or HTTP client retries internally, so bound those calls separately.

Combine the slots with bounded activity attempts and backoff. This Python SDK 2.9.0 example assumes your application supplies an asynchronous shared breaker and payment client through `myapp.payments`; configure bounded I/O and stable downstream idempotency in that client. Register `charge` on the `payments` worker in `production`, and register `PaymentWorkflow` on its workflow worker:

```python
from durable_workflow import NonRetryableError, activity, workflow
from myapp.payments import breaker, payment_api

@activity.defn(name="payments.charge")
async def charge(order):
    if await breaker.is_open("payment-api"):
        raise NonRetryableError("payment-api breaker is open")
    return await payment_api.charge(order, idempotency_key=order["id"])

@workflow.defn(name="payments.order")
class PaymentWorkflow:
    def run(self, ctx, order):
        return (yield ctx.schedule_activity(
            "payments.charge", [order], queue="payments",
            retry_policy={"max_attempts": 3, "backoff_seconds": [2, 5]},
            start_to_close_timeout=10,
            schedule_to_start_timeout=30,
            schedule_to_close_timeout=90,
        ))
```

An open application breaker raises `NonRetryableError` before the payment call; ordinary retryable payment failures may use at most three attempts with the authored backoff. The original timeout budgets can expire before all three attempts occur. Workflow code can catch the final activity failure when business logic requires it; an uncaught final failure can close the workflow. Choose an overall workflow deadline separately.

Keep protected downstream calls in **ordinary queued activities**. A [local activity](../features/local-activities.md) runs inside the workflow worker and doesn't use the activity queue, so the slots of that queue don't limit it.

## Worker Slot Registration

To give Python workflow and activity handlers independent process resources,
use the [separate worker processes example](https://python.durable-workflow.com/guides/separate-workers/).
Choose the registered handler lists to separate roles. Keep both concurrency
values positive.

Python workers expose local semaphores through `Worker(...)` and send the same values during registration:

```python
worker = Worker(
    client,
    task_queue="payments",
    workflows=[PaymentWorkflow],
    activities=[charge_card, send_receipt],
    max_concurrent_workflow_tasks=8,
    max_concurrent_activity_tasks=12,
)
```

For custom HTTP workers, send the slot fields to `POST /api/worker/register`:

```json
{
  "worker_id": "payments-python-1",
  "task_queue": "payments",
  "runtime": "python",
  "supported_workflow_types": ["payments.PaymentWorkflow"],
  "supported_activity_types": ["payments.charge_card", "payments.send_receipt"],
  "max_concurrent_workflow_tasks": 8,
  "max_concurrent_activity_tasks": 12
}
```

Worker slots describe what active workers can currently process. More workers mean more slots, so plan the slots per process and the number of processes together when a queue needs a ceiling.

## Inspect Admission

Use the CLI when debugging:

```bash
dw task-queue:list
dw task-queue:describe payments
dw task-queue:describe payments --json | jq '.admission'
```

The server exposes the same data through:

- `GET /api/task-queues`
- `GET /api/task-queues/{name}`

An admission payload has three sections. This example leaves out the `server_*` fields, whose limits are always `null`:

```json
{
  "workflow_tasks": {
    "status": "accepting",
    "active_worker_count": 3,
    "configured_slot_count": 24,
    "leased_count": 8,
    "ready_count": 0,
    "available_slot_count": 16,
    "budget_source": "worker_registration.max_concurrent_workflow_tasks"
  },
  "activity_tasks": {
    "status": "saturated",
    "active_worker_count": 3,
    "configured_slot_count": 36,
    "leased_count": 36,
    "ready_count": 5,
    "available_slot_count": 0,
    "budget_source": "worker_registration.max_concurrent_activity_tasks"
  },
  "query_tasks": {
    "status": "accepting",
    "max_pending_per_queue": 16,
    "approximate_pending_count": 7,
    "remaining_pending_capacity": 9,
    "lock_supported": true,
    "budget_source": "server.query_tasks.max_pending_per_queue"
  }
}
```

## Status Reference

| Section | Status | Meaning |
|---------|--------|---------|
| Workflow/activity | `accepting` | Active workers have available slots. |
| Workflow/activity | `saturated` | Registered worker slots are all leased. |
| Workflow/activity | `no_slots` | Active workers registered zero slots for that task kind. |
| Workflow/activity | `no_active_workers` | No active, non-stale worker is polling that queue. |
| Query | `accepting` | The pending query-task queue has remaining capacity. |
| Query | `full` | The namespace has 16 pending or leased query tasks. New queries return HTTP `429`. |

## Tuning Pattern

1. Start with worker slots sized to the process: CPU-bound workflow tasks are usually lower than I/O-heavy activity tasks.
2. Give work that calls a rate-limited API or a shared database its own task queue and few activity slots.
3. Inspect `dw task-queue:describe <queue>` during load. `saturated` means add worker capacity or lower workflow fan-out. `no_active_workers` means the queue has no healthy poller.
4. Hold new activity work with `dw task-queue:pause-activities <queue>` while a dependency is down, and release it with `dw task-queue:resume-activities <queue>`.

## Related Guides

- [Server](/docs/polyglot/server)
- [CLI](/docs/polyglot/cli)
- [Python SDK](/docs/polyglot/python)
- [Worker Protocol](/docs/polyglot/worker-protocol)
