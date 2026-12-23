---
sidebar_position: 4
title: Call Your Own HTTPS Endpoint
description: Let a workflow use an HTTP service or a serverless function, from an activity, or with a request that the Server sends by itself.
tags:
  - serverless
  - http
keywords:
  - invocable carrier
  - webhook
  - lambda
  - DW_INVOCABLE_CARRIERS_PATH
  - activity HTTP handler
---

# Call Your Own HTTPS Endpoint {#invocable-http-carrier}

**Usually, call it from an [activity](../defining-workflows/activities.md).** Your worker sends the
request with the HTTP client you know, keeps the credentials, and gets retries and timeouts from the
activity's options. Nothing on this page is necessary for that.

The rest of this page is for another case: **you don't want to run a worker for it,** for example
because the code is a serverless function. Then the Server sends the request itself.

## How it works {#service-call-invocable-carriers}

1. The operator of the Server lists the addresses that it may call.
2. You register the endpoint as a [service operation](./service-operations.md).
3. A workflow calls the operation, and waits for the result as for any other step.

A workflow can never choose the address. It only names the operation.

### 1. Allow the address {#allow-the-address}

Write a file, and set `DW_INVOCABLE_CARRIERS_PATH` on the Server to its path:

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

The Server sends the value of `DW_BILLING_CARRIER_TOKEN` as a bearer token. `namespaces` lists who may
use the endpoint. The address must be public and have a valid certificate. The
[Server reference](https://github.com/durable-workflow/server/blob/main/docs/server-reference.md#invocable-carriers)
has the settings for private addresses, signatures and size limits.

### 2. Register the operation {#register-the-operation}

Follow [Publish the target operation](./service-operations.md#publish-the-target-operation), with
these values in the last request:

```json
{
  "operation_name": "charge",
  "operation_mode": "sync",
  "handler_binding_kind": "invocable_http",
  "handler_binding": {"carrier": "billing-http", "handler": "billing.charge-card"},
  "deadline_policy": {"timeout_seconds": 60}
}
```

If the call fails with `invocable_carrier_unavailable`, the name in `carrier` isn't in the Server's
file, or the namespace isn't in its list.

### 3. Answer the request {#answer-the-request}

The request and the answer have a fixed form, with [Avro](./avro-value-protocol.md) values inside. The
Python SDK has a function for it:

```python
from durable_workflow import lambda_invocable_activity_handler


def charge_card(order: str, cents: int) -> str:
    return f"charged {cents} for {order}"


# AWS Lambda calls this for each request.
handler = lambda_invocable_activity_handler({"billing.charge-card": charge_card})
```

For another web framework, `handle_invocable_http_request` takes the body of the request and returns
the status, headers and body of the answer. See
[its reference](https://python.durable-workflow.com/reference/invocable/).

- **Check the token** before you call it. The function doesn't do that.
- **The same request can come twice,** when an answer gets lost. Use `task.idempotency_key` in the
  request to notice it.

In another language, the
[JSON schemas](../platform-protocol-specs.md) describe both forms.

## See also {#related-surfaces}

- [Call a workflow in another namespace](./service-operations.md)
- [Large values](../features/external-payload-storage.md)
