---
title: Cross-namespace service calls
description: Publish a service operation and call it durably from another namespace.
---

import SdkSupport from '@site/src/components/SdkSupport';

# Cross-namespace service calls {#cross-namespace-service-calls}

A service operation, also called a Nexus operation, is the supported durable
call between namespaces in one Durable Workflow cluster. It is addressed by
the target namespace and an endpoint/service/operation triple. A child workflow
or ordinary signal stays within its namespace. Neither a queue name nor a
different language changes that rule.

## Choose a supported authoring surface {#choose-a-supported-authoring-surface}

Support in workflow code: <SdkSupport feature="service_calls" />.

| Caller | Published surface | Target namespace |
| --- | --- | --- |
| Go SDK | On Native Server 3.64.0 or later: `workflow.CallServiceOperation(...)` ([Go SDK #295](https://github.com/durable-workflow/sdk-go/issues/295)) | `workflow.ServiceOperationOptions{Namespace: "billing"}` |
| PHP SDK | `WorkflowContext::serviceOperation()` | Array option `['namespace' => 'billing']` |
| Python SDK | `yield context.call_nexus_service(...)` | Keyword `target_namespace='billing'` |
| Rust SDK | `ctx.call_nexus_service_with_options(...)` | `options.target_namespace = Some("billing".into())` on a `NexusServiceOptions::new()` ([Rust documentation](https://rust.durable-workflow.com/durable_workflow/struct.NexusServiceOptions.html)) |
| TypeScript SDK | From 0.6.0: `ctx.serviceOperation(...)` ([TypeScript API reference](https://typescript.durable-workflow.com/api/sdk/workflow/WorkflowContext/#serviceoperation)) | Option `namespace: 'billing'` |

:::note Invocable carriers
The Server runs service calls written in workflow code from release
3.64.0. From release 3.68.0 it also runs operations bound to an invocable
carrier (`invocable_http`): it sends the call to a carrier that the
operator lists in the file named by `DW_INVOCABLE_CARRIERS_PATH`, and the
carrier's result completes or fails the call. Workflow input never supplies
an endpoint. The binding names a configured carrier, and that carrier must
list the call's target namespace. A call whose binding names no configured
carrier, including every carrier call on an earlier release, fails at once
with `invocable_carrier_unavailable`, which the workflow can catch. See
[Invocable carriers](https://github.com/durable-workflow/server/blob/main/docs/server-reference.md#invocable-carriers)
in the Server reference for the carrier file, its outbound safety rules and
its limits.
:::

:::note Request payloads stored by reference
From release 3.68.0, a service call can pass a request payload stored by
reference (`{codec, external_payload}`). A workflow or activity target gets
a copy in its own namespace's storage when its policy stores a value that
size by reference, and the bytes inline otherwise. Signal, update and query
targets and invocable carriers always get the bytes inline. Earlier releases
fail such a call with `external_request_payload_unsupported`.
:::

Use the [Go documentation](https://go.durable-workflow.com/sdk/workflow/#CallServiceOperation) for the typed call, the
[PHP SDK service-call example](https://php.durable-workflow.com/build/workflows-activities/)
for its straight-line worker API, or the [Python workflow reference](https://python.durable-workflow.com/reference/workflow/)
for generator-based authoring. Discover the connected runtime's advertised
service-operation contract before deploying a caller. A client management API
alone does not prove workflow-worker support.

The PHP SDK's array option is currently the cross-namespace authoring path.
An equivalent typed option is tracked in [PHP SDK #193](https://github.com/durable-workflow/sdk-php/issues/193).

## Publish the target operation {#publish-the-target-operation}

The target namespace owns the endpoint, service, operation and handler worker.
Create the namespace first and run a worker that registers the target workflow
type on its selected queue. The following catalog uses target namespace
`billing`, workflow type `billing.invoice` and queue `billing`.

Catalog mutations require an admin credential. The runtime enforces caller
authority separately when a leased workflow emits its service command.

```bash
curl --fail-with-body -X POST "$DURABLE_WORKFLOW_SERVER_URL/api/service-endpoints" \
  -H "Authorization: Bearer $DW_ADMIN_TOKEN" \
  -H "X-Namespace: billing" \
  -H "X-Durable-Workflow-Control-Plane-Version: 2" \
  -H "Content-Type: application/json" \
  -d '{"endpoint_name":"billing"}'

curl --fail-with-body -X POST "$DURABLE_WORKFLOW_SERVER_URL/api/service-endpoints/billing/services" \
  -H "Authorization: Bearer $DW_ADMIN_TOKEN" \
  -H "X-Namespace: billing" \
  -H "X-Durable-Workflow-Control-Plane-Version: 2" \
  -H "Content-Type: application/json" \
  -d '{"service_name":"invoices"}'

curl --fail-with-body -X POST "$DURABLE_WORKFLOW_SERVER_URL/api/service-endpoints/billing/services/invoices/operations" \
  -H "Authorization: Bearer $DW_ADMIN_TOKEN" \
  -H "X-Namespace: billing" \
  -H "X-Durable-Workflow-Control-Plane-Version: 2" \
  -H "Content-Type: application/json" \
  -d '{"operation_name":"create","operation_mode":"sync","handler_binding_kind":"start_workflow","handler_target_reference":"billing.invoice","handler_binding":{"workflow_type":"billing.invoice","queue":"billing"},"deadline_policy":{"timeout_seconds":30}}'
```

The catalog names are normalized to lowercase. Endpoint and service records
organize the operation; they do not replace its real handler. Keep a compatible
worker available in the target namespace. Registration does not prove that work
has executed.

## Waiting and recorded results {#waiting-and-recorded-results}

The PHP SDK defaults to `mode_override=sync` and `wait_for=completed`. Python
uses `mode='sync'` and `wait_for='completed'`. Both suspend until the service
reaches a durable terminal outcome and replay that recorded result or typed
failure at the original call. A pending or started call is not a successful
business result.

For admission-only behavior, PHP uses `wait_for='accepted'` or
`mode_override='async'`; Python supports `wait_for='accepted'` or
`mode='async'` and the `start_nexus_operation()` helper. TypeScript has
`ctx.startServiceOperation()`. Preserve the returned
call id for inspection. A later completion does not replace the caller's
original recorded admission. Choose completion waiting when workflow decisions
need the target result.

Bound service execution with the catalog's `deadline_policy`, as above. It
accepts exactly one positive integer `timeout_seconds` or an offset-bearing
RFC3339 `deadline_at`. The runtime records one `call_deadline_at` from original
acceptance. Replay, retries and later catalog edits cannot reset it. A null
policy does not create a new service deadline.

Do not use the caller's `wait_timeout_seconds` as an execution timeout. A
one-second waiting option with no catalog deadline can still deliver a target
that completes after three seconds. Inspect the original call and linked
target after a timeout; expiration does not prove that external effects did
not happen, and target cancellation is a separate policy.

## Failures, retries and idempotency {#failures-retries-and-idempotency}

PHP exposes terminal service outcomes through `ServiceOperationFailed`;
Python raises `NexusOperationFailed` at the yield point. TypeScript throws
`ServiceOperationFailure`. Keep typed failure
details and the call id when handling an error. Expected business failures may
be handled by workflow code; unexpected ones can remain workflow failures.

The runtime owns the recorded service retry policy. Do not add a second HTTP
retry loop inside workflow code. PHP and Python derive stable keys for normal
workflow calls. If the application supplies a key, keep the same target,
request and intended operation for retries and replay. A new key is a new
business request, not recovery of a lost acknowledgment.

Keep target namespace, catalog triple, payload and waiting options stable for
open histories. Use a workflow version branch when that durable intent changes.

## Enforce the namespace boundary {#enforce-the-namespace-boundary}

The cross-namespace default is `allow`. Authentication, role checks, other
boundary policies and namespace authorization still
apply. Caller identity comes from the leased workflow; application input cannot
impersonate a different caller namespace.

You can't turn that default to `deny`. To refuse callers from other namespaces, list them in `deny_callers`, or list the only
admitted callers in `allow_callers`, in the operation's `boundary_policy`.
The lists apply to callers in the target's own namespace too, so an allow
list must name it. For an operation in `orders-prod` that admits only its own
namespace and `billing-prod`:

```json
{"allow_callers": ["orders-prod", "billing-prod"]}
```

The policy refuses the call before handler dispatch, with
`caller_namespace_denied` or `caller_namespace_not_allowed`. Same-namespace
calls and other boundary policies still need their own review. Do not treat a
caller list as a replacement for credentials or tenant ACLs.

## Inspect the original call {#inspect-the-original-call}

Use the [service-call detail and catalog API](./server-api-reference.md#service-catalog-admin-apis)
or [CLI service-call inspection](./cli-reference.md#service-call-describe).
Keep the caller workflow/run and target service-call ids together. Read-only
inspection does not request another execution. Reuse the original id when
checking a lost response or worker replacement.
