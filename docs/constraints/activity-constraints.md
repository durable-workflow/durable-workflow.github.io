---
sidebar_position: 3
description: Why activity code must be safe to repeat, which identifiers to deduplicate external effects with, and what not to assume about activity attempts.
---

# Activity Constraints {#activity-constraints}

Activities are where a workflow crosses the durable boundary into IO and side
effects. They are not replayed like workflow code, but the same logical activity
**can run more than once**. When an attempt fails, times out or loses its worker,
the Server starts another if the
[retry policy](../polyglot/activity-options.md#default-attempts) allows it. Even a
single attempt can do its work and be lost before it reports back.

That is normal behavior, not an error path. If an activity creates a charge,
sends an email, writes to another system or changes an external resource, the
operation must be safe to repeat.

## What This Means In Practice {#what-this-means-in-practice}

- Each logical activity has one `activity_execution_id`, the same across all of
  its retries.
- Each attempt also gets its own `activity_attempt_id` and an attempt number.
- A worker can finish external work, lose its lease and report late. The Server
  refuses the late report because that attempt is already closed, but the
  remote effect may still have happened.
- Activity code may use IO, the clock, randomness and mutable process state.
  Workflow code may not. Keep that boundary clear.

## Preferred Idempotency Patterns {#preferred-idempotency-patterns}

Many external APIs accept an `Idempotency-Key`. Pass the activity's durable
identity when the remote service supports one:

- Use the activity execution ID when the remote system should treat retries
  as the same logical request.
- Use the attempt ID only when the remote system must tell separate tries of
  the same logical work apart.

Every SDK gives activity code these values; see
[Activity identity in each SDK](./execution-guarantees.md#service-activity-identity).

Other good patterns:

- Write to an external resource named by the workflow, or by a natural key.
- Use upserts or deduplication tables keyed by a durable identifier.
- Make the operation naturally idempotent, so the second call changes nothing.

Many operations are naturally idempotent. Encoding a video twice still gives
the same video. Deleting the same file twice does nothing the second time.

Some operations are not idempotent, but a duplicate may still be the safer
failure. If you can't tell whether an email left the provider, a duplicate
email may be better than silently dropping the notification. Make that
trade-off deliberately.

## What Not To Assume {#what-not-to-assume}

- Don't assume one activity only ever runs on one worker.
- Don't assume a retry means the previous external effect failed.
- Don't assume a refused late completion means the activity never ran.
- Don't move side effects into workflow code to avoid retries; that only
  turns an idempotency problem into a determinism bug.

Bound each attempt with a start-to-close timeout, and heartbeat long attempts
so the Server notices a lost worker sooner; see
[Activity options across SDKs](../polyglot/activity-options.md) and
[Heartbeats](../features/heartbeats.md).

See [Execution Guarantees and Idempotency](./execution-guarantees.md) for the
full contract and [Failures and Recovery](../failures-and-recovery.md) for how
the Server retries and recovers.
