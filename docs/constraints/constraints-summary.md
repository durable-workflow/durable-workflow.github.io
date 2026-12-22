---
sidebar_position: 4
description: What workflow and activity code may do, in one table.
---

# Constraints Summary {#constraints-summary}

| Constraint | Workflow code | Activity code |
| --- | --- | --- |
| Network, file and database IO | Not allowed | Allowed |
| Mutable global or static state | Not allowed | Allowed |
| Random numbers and new UUIDs | Only through the SDK's replay-safe helpers or a side effect | Allowed |
| Reading the system clock | Only through the SDK's replay-safe clock, where it has one | Allowed |
| Sleeping the thread or blocking the event loop | Not allowed; use a durable timer | Allowed, within the activity's timeouts |
| Starting threads, goroutines or unawaited tasks | Not allowed; use the SDK's parallel and selection helpers | Allowed |
| Logging | Through the SDK's replay-aware logger, where it has one | Allowed |
| External side effects | Move them into activities | Allowed when safe to repeat |

Workflow code must be deterministic because the SDK rebuilds a workflow's
state by replaying its history: it runs the workflow function again, not its
activities. If the function makes different durable calls on replay, the SDK
can't match them to the recorded history and the workflow task fails. The
workflow function doesn't need to be idempotent; determinism is the replay
requirement.

Activities must be idempotent because the same activity can run more than once.
When an attempt fails, times out or loses its worker, the Server starts another
if the [retry policy](../polyglot/activity-options.md#default-attempts) allows it.
That is normal behavior, not an error. Making the activity or its
external target safe to repeat, with an idempotency key, a target named by
the workflow or an operation that is safe to repeat, keeps a second run from
producing a second effect.

See [Workflow Constraints](./workflow-constraints.md) for the replay-safe
helpers in each SDK, [Idempotent vs. Deterministic Workflows](/docs/constraints/idempotent-vs-deterministic/)
for examples that separate the two properties, and
[Execution Guarantees and Idempotency](./execution-guarantees.md) for the
contract behind those terms.
