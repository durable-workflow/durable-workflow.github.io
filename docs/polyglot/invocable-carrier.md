---
sidebar_position: 4
title: Invocable HTTP Carrier
description: Send a service call from the Server to your own HTTPS endpoint, or call your HTTP service from an ordinary activity worker.
tags:
  - external-execution
  - invocable-carrier
  - worker-protocol
keywords:
  - invocable carrier
  - invocable_http
  - DW_INVOCABLE_CARRIERS_PATH
  - activity HTTP handler
  - external-task input envelope
  - external-task result envelope
---

# Invocable HTTP Carrier

## Service-call invocable carriers {#service-call-invocable-carriers}

From release 3.68.0, the Server sends requests to invocable carriers
itself, for **service calls**: cross-namespace service operations whose
catalog binding is `handler_binding_kind: invocable_http`. The operator lists
the only endpoints the Server may reach in a
`durable-workflow.invocable-carriers.config` file, named by
`DW_INVOCABLE_CARRIERS_PATH`. Each carrier lists the target namespaces that
may use it:

```json
{
  "schema": "durable-workflow.invocable-carriers.config",
  "version": 1,
  "auth_refs": {
    "billing-token": {"type": "env", "env": "DW_BILLING_CARRIER_TOKEN"}
  },
  "carriers": {
    "billing-http": {
      "type": "invocable_http",
      "url": "https://carrier.example.com/run",
      "namespaces": ["billing"],
      "auth_ref": "billing-token",
      "timeout_seconds": 30,
      "retry_policy": {"max_attempts": 3, "backoff_seconds": [1, 5]}
    }
  }
}
```

The target namespace publishes an operation whose `handler_binding` names the
carrier, for example
`{"carrier": "billing-http", "handler": "billing.reconcile-ledger"}`.
Workflow code or a client then calls that operation. After the call is
admitted, the Server sends the carrier a `POST` with an `external-task-input`
`activity_task` envelope, and the carrier's `external-task-result` envelope
completes or fails the call. Workflow input never supplies an endpoint.

On releases before 3.68.0, or when the binding names no configured carrier, a
call from workflow code fails with `invocable_carrier_unavailable`, and a
client call stays `accepted`. Read
[Invocable carriers](https://github.com/durable-workflow/server/blob/main/docs/server-reference.md#invocable-carriers)
in the Server reference for the target, TLS, secret, delivery and limit rules,
and [Cross-namespace service calls](./service-operations.md) to publish an
operation and call it from Go, PHP, Python or Rust workflow code.

## An activity worker that calls your HTTP service {#activity-worker-that-calls-your-http-service}

To keep the work as an activity step in the workflow, run an ordinary activity
worker with the Go, PHP, Python, Rust or TypeScript SDK. Register an activity whose code
calls your HTTP service, and run the worker on the task queue the workflow
schedules the activity on. The worker polls the Server like any other worker,
the activity's own retry policy and timeouts apply, and the service's
credentials stay with the worker. See
[Activity options across SDKs](../defining-workflows/activities.md#options).

## Related Surfaces

- [Cross-namespace service calls](./service-operations.md) — publishing and
  calling the service operations that carriers run.
- [Invocable carriers](https://github.com/durable-workflow/server/blob/main/docs/server-reference.md#invocable-carriers)
  in the Server reference — the `DW_INVOCABLE_CARRIERS_PATH` file and
  its rules.
- [External Execution Surface](./external-execution.md) — the carrier-neutral
  product boundary that this carrier implements.
- [PHP Invocable Activity Handler](./invocable-php-handler.md) — the PHP
  helper an HTTPS endpoint uses to parse input envelopes, dispatch
  activity callables, and emit the structured result envelopes a carrier
  expects.
- [External Payload Storage](../features/external-payload-storage.md) — how
  oversized request or result payloads are offloaded to a configured driver
  and represented as a verifiable reference envelope inside the same input
  and result schemas the invocable carrier uses.
