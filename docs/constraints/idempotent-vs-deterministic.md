---
sidebar_position: 2
title: "Idempotency vs. Determinism"
sidebar_label: Idempotent vs. deterministic
description: In Durable Workflow, determinism keeps orchestration replay-safe while idempotency makes retried activity effects safe.
slug: /constraints/idempotent-vs-deterministic
canonical_path: /docs/constraints/idempotent-vs-deterministic/
image: /img/idempotent-vs-deterministic.png
tags:
  - constraints
  - determinism
  - idempotency
  - replay
keywords:
  - idempotent vs deterministic
  - idempotency vs determinism
  - deterministic vs idempotent
  - deterministic workflow
  - idempotent activity
---

# Idempotent vs. Deterministic Workflows: What's the Difference? {#idempotent-vs-deterministic-workflows-whats-the-difference}

**Deterministic behavior makes the same decisions when it is given the same inputs and history. Idempotent behavior has the same intended effect whether an operation runs once or several times.** Determinism makes one execution predictable; idempotency makes repeated executions safe. Neither property implies the other.

| Question | Deterministic | Idempotent |
| --- | --- | --- |
| What stays the same? | The decisions made from the same inputs and history | The intended external effect after one or many calls |
| Why does Durable Workflow need it? | Replay must reconstruct the same workflow path | Repeated attempts must not duplicate side effects |
| Where does it belong? | Workflow and orchestration code | Activities and the systems they call |
| Does it prohibit IO or randomness? | Yes, inside replayed workflow code unless the result is recorded | No; an activity may use IO, time, or randomness and still make its effect safe to repeat |

## The Properties Are Independent {#the-properties-are-independent}

### Deterministic but not idempotent {#deterministic-but-not-idempotent}

Consider an operation that increments a counter:

```text
increment(counter):
    counter.value = counter.value + 1
```

Given the same starting counter value, this operation always makes the same calculation, so it is deterministic. It is not idempotent: calling it twice increments the counter twice, while calling it once increments it once.

### Idempotent but not deterministic {#idempotent-but-not-deterministic}

Now consider an activity that sets an order to a known state but uses randomized backoff while contacting the service:

```text
archive(order_id):
    wait(random_backoff())
    PUT /orders/{order_id}/status {"status": "archived"}
```

The timing and number of internal attempts can differ, so this implementation is not deterministic. The operation can still be idempotent: after one successful call or several, the order is archived. The response, latency, and internal path do not have to be identical; the intended external effect does.

## Why Workflow Code Must Be Deterministic {#why-workflow-code-must-be-deterministic}

Each workflow task gives a worker the run's committed history, and the SDK rebuilds orchestration state by replaying it. With the same workflow input and the same history, workflow code must schedule the same activities, timers, and waits in the same order. A wall-clock read, random value, live database query, or network response inside the workflow body can choose a different branch during replay and make the new decisions disagree with history.

Move those operations into activities, or use a workflow helper that records the value in history. Replay then returns the recorded activity or side-effect result instead of performing the external operation again. Determinism does not require every activity invocation to produce a universal, timeless answer; it requires replayed orchestration to make decisions that agree with its recorded history.

See [Workflow Constraints](./workflow-constraints.md) for the authoring rules and [How It Works](../how-it-works.md) for the replay model.

For Rust-specific `HashMap`, clock, randomness and future-ordering rules, see the [durable replacements](../polyglot/rust.md#rust-determinism-rules). Rust SDK 4.5.0 adds [Server-free activity/workflow tests and recorded-history replay](../polyglot/rust.md#offline-testing-and-replay); retain integration tests for its documented execution limits.

## Why Activities and Side Effects Must Be Idempotent {#why-activities-and-side-effects-must-be-idempotent}

Activities cross the durable boundary into databases, payment APIs, email providers, object storage, and other systems. The Server can run them again after a failure, a timeout or a lost worker, as far as their [retry policy](../polyglot/activity-options.md#default-attempts) allows. A worker may even complete the external change and then fail before the Server receives its report.

Design the activity's intended effect so another attempt is safe:

- send a stable idempotency key to the remote API
- upsert by a durable business identifier or the activity execution ID
- write to a deterministic object or resource name
- use a naturally idempotent operation such as setting a value or deleting a known resource

An idempotency key does not make activity code deterministic, and it does not prevent another attempt from starting. It lets the external system recognize that repeated attempts represent the same logical operation.

See [Activity Constraints](./activity-constraints.md), [Activity Execution Model](../features/activity-execution-model.md), and [Execution Guarantees and Idempotency](./execution-guarantees.md) for the retry, redelivery, and durable-history contracts.

## One Boundary, Across Every SDK {#one-boundary-across-every-sdk}

The same design applies whether the worker is written in Go, PHP, Python, Rust, or TypeScript:

1. Keep orchestration replay-safe: given the same input and history, issue the same durable commands.
2. Put network calls, clocks, randomness, and mutable external state behind an activity boundary.
3. Give each side-effecting activity a stable identity that the target system can deduplicate.

The language syntax changes. The determinism-versus-idempotency boundary does not.
