---
sidebar_position: 3
title: External Execution Surface
description: Use the carrier-neutral activity-grade external execution contract for bounded tasks, bridges, and AI-operable handlers.
tags:
  - external-execution
  - bridge-adapters
  - worker-protocol
  - AI
keywords:
  - external execution
  - bridge adapter
  - activity worker protocol
  - task result envelope
---

# External Execution Surface

Durable Workflow treats external execution as a contract-first product
surface, not as a shell convention or a single worker transport.

It is for durable, bounded work that can run outside a full workflow runtime:

- operator maintenance activities
- platform automation
- integration handoffs
- bridge adapters that start, signal, update, or hand off work
- script, daemon, HTTP, queue-backed, serverless, or agent-driven handlers

The primary wedge is operator, platform, and integration automation. AI agents
and scripts are important consumers because they need stable handles, but they
do not redefine the runtime boundary.

Run such work with an ordinary activity worker in the Go, PHP, Python, Rust or
TypeScript SDK. From release 3.68.0, the Server can also send service calls to
your own HTTPS endpoint through
[invocable carriers](./invocable-carrier.md#service-call-invocable-carriers).

## Boundary

External handlers may:

- execute one leased workflow or activity task
- heartbeat lease progress through the worker protocol
- return a structured success or failure envelope
- use a bridge adapter to start, signal, update, or hand off bounded work

External handlers must not:

- interpret workflow replay semantics
- own `ContinueAsNew` behavior
- apply signal, update, or query ordering rules outside the runtime contract
- mutate event history directly
- act as an unbounded workflow runtime

Those rules stay inside the server and real SDK runtimes. A carrier should only
move declared input and result envelopes across a transport boundary.

## Carrier Requirements

A valid carrier can be a poll-based CLI or daemon, an HTTP handler invocation,
a queue-backed worker, or a serverless invocation. The transport can differ,
but these requirements do not:

- emit the declared input schema
- accept the declared result schema
- preserve `task.id`, `task.attempt`, and `task.idempotency_key`
- map transport failures to a structured failure or malformed-output outcome
- resolve auth, TLS, profile, and environment inputs deterministically

Exit codes, stderr, process crashes, HTTP failures, queue visibility timeouts,
and serverless platform errors are transport facts. They only become workflow
facts after the carrier maps them to the declared result envelope or to
`malformed_output`.

## Bridge Adapters

Bridge adapters are bounded ingress or handoff surfaces. They can start,
signal, update, or hand off work, but they are not workflow runtimes and should
not hide replay or event-history behavior.

Every bridge adapter needs explicit machine outcomes for:

- unknown target
- auth failure
- malformed payload
- duplicate start
- unsupported routing
- accepted handoff
- rejected handoff

Use the same operator clarity as the rest of the control plane: stable status
codes, named `reason` values, and enough context for `dw`, Waterline, SDKs, and
agents to explain what happened without scraping prose.

The CLI exposes the webhook bridge surface directly:

```bash
dw bridge:webhook stripe \
  --action=start_workflow \
  --idempotency-key=stripe-event-1001 \
  --target='{"workflow_type":"orders.fulfillment","task_queue":"external-workflows","business_key":"order-1001"}' \
  --input='{"order_id":"order-1001"}' \
  --json
```

The JSON response follows the bridge-adapter outcome contract, including
`outcome`, `reason`, `control_plane_outcome`, `idempotency_key`, and the
redacted `target` summary.
