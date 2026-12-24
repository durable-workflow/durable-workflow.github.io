---
sidebar_position: 4
title: Execution Guarantees
description: What the Server records exactly once, which work can run twice, what happens when a worker is lost, and which ID to use as an idempotency key.
tags:
  - idempotency
  - retries
  - leases
keywords:
  - exactly once
  - at least once
  - idempotency key
  - lease expiry
---

# Execution Guarantees {#execution-guarantees-and-idempotency}

- **The history is exact.** Each result is recorded once. A second report for the
  same step is refused.
- **An activity can run more than once.** A worker can finish the work and be
  lost before it reports back. The next attempt then does the work again.

So your activities have to bear repetition, and the Server takes care of the rest.

## When a worker is lost {#lease-expiry-and-redelivery}

A worker holds a task only for a limited time, and renews it while it works. When
it stops doing that, the Server acts:

| The lost worker had | What happens |
| --- | --- |
| A workflow task | Another worker takes it and rebuilds the workflow from its history. This uses no retries. |
| An activity with attempts left | A new attempt starts after the retry delay. |
| An activity without attempts left | The activity fails with `lease_expired`. The workflow gets the error, and fails if it doesn't handle it. |

Without a retry policy an activity has [one attempt](../defining-workflows/activities.md#options),
so losing its worker fails it. A worker that signs off while it holds an activity
has the same effect, with `worker_deregistered`.

Give every running worker its own `worker_id`. If a second process
registers the same ID, the first one loses its workflow tasks, and an SDK's worker
stops with an error.

## Make an activity safe to repeat {#activity-execution-is-at-least-once}

- Pass the other system an idempotency key.
- Write to a place with a fixed name, such as a file named after the order.
- Use an upsert, or a table that remembers which IDs are done.
- Prefer "set to 5" over "add 1".

Some things can't be repeated safely, such as an email. Then decide which is
worse, sending it twice or not at all. To never send it twice, allow one attempt,
and handle the failure in the workflow.

**A failure doesn't mean that nothing happened.** A worker can charge a card and
crash before it reports back. The workflow sees a failed activity, and the card is
charged.

## Which ID to use {#default-idempotency-surfaces}

| ID | Names | Use it for |
| --- | --- | --- |
| Activity execution ID | One activity, the same for all its attempts | The usual idempotency key for another system |
| Activity attempt ID | One attempt | Only when the other system has to tell attempts apart |
| Your own key, such as an order ID | One thing in your business | When the work must not be repeated even if you [redrive](../failures-and-recovery.md#redrive) a failed run, because that gives the activity a new execution ID |
| Workflow ID | One workflow | [Not starting the same workflow twice](../defining-workflows/starting-workflows.md) |
| Request ID of a signal or update | One message | [Sending it again](../polyglot/server-api-reference.md#command-keys) after an uncertain answer |

[Activities](../defining-workflows/activities.md#idempotency-and-durable-identity)
shows how to read the IDs in each SDK.

[Local activities](../features/local-activities.md) can run again whatever their
retry policy says, when the worker is lost before the Server has recorded them.
