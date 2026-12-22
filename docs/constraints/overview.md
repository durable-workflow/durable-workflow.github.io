---
sidebar_position: 1
description: Why workflow code must be deterministic and activity code must be idempotent, and what the Durable Workflow Server guarantees on each side of that boundary.
---

# Overview {#overview}

Workflows and activities sit on opposite sides of the durable boundary, and
carry different constraints. Workflow code is **replayed**; activity code is
**retried**. Those are different operations, and the rules follow from that
split. They are the same in every SDK, because they come from the Server's
protocol, not from any one language.

Start with [Idempotent vs. Deterministic Workflows](/docs/constraints/idempotent-vs-deterministic/)
for a direct comparison and examples that show why neither property implies
the other.

- **Workflow code must be deterministic.** Each workflow task gives a worker
  the run's history, and the SDK runs the workflow function again from the
  start against it. That happens on another worker, after a restart, after a
  deployment and throughout a long-running workflow. Replay calls the
  workflow function, not activities, so it must make the same durable calls in
  the same order every time it sees the same history. Don't read the clock,
  random numbers, live caches or the network in workflow code. Use the SDK's
  replay-safe helpers, [side effects](../features/side-effects.md) and
  activities instead; see [Workflow Constraints](./workflow-constraints.md).

- **Activity code must be idempotent.** The same logical activity can run more
  than once. A failure, a timeout or a lost worker uses up an attempt, and the
  Server starts another if the
  [retry policy](../polyglot/activity-options.md#default-attempts) allows it. That is
  normal behavior, not an error.
  The Server records at most one outcome for each activity, but an activity
  body can start more than once before the Server sees the winning report.
  Use the activity execution ID as an idempotency key, write to a target named
  by the workflow, or use an operation that is safe to repeat; see
  [Activity Constraints](./activity-constraints.md).

- **History records results; replay doesn't run side effects again.** The
  Server writes each durable step, such as a completed activity, a fired
  timer, a received signal or a recorded side effect, as a typed history
  event. Replay reads that history and hands the recorded results back to the
  workflow function; it does not schedule activities, timers or signals again.
  History events are recorded exactly once, even when the transport behind
  them delivered work more than once.

Together, determinism and idempotency let a workflow continue across
deployments, worker restarts and retries without losing its place and
without duplicating its external effects.

[Execution Guarantees and Idempotency](./execution-guarantees.md) states the
exact contract for replay, redelivery, lease expiry and exactly-once history.
[Structural Limits](./structural-limits.md) lists the size and count limits
the Server enforces on each run.
