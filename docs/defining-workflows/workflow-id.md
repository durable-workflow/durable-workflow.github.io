---
sidebar_position: 6
title: Workflow ID
description: How the Durable Workflow Server identifies a workflow instance and each of its runs, the rules for caller-supplied workflow IDs, and how to read the IDs in workflow and activity code.
tags:
  - authoring
  - workflow-start
keywords:
  - workflow id
  - run id
  - workflow instance id
---

import Tabs from '@theme/Tabs';
import TabItem from '@theme/TabItem';

# Workflow ID {#workflow-id}

## Instance IDs and run IDs {#instance-ids-and-run-ids}

The Server identifies a workflow with two IDs that have different lifetimes:

- The **workflow ID**, also called the instance ID, is the stable public
  handle. The caller supplies it at start, or the Server generates it, and it
  never changes for the life of the workflow, including across
  continue-as-new.
- The **run ID** identifies one run of that workflow. The Server assigns a new
  one when it creates a run: on the first start, and each time the workflow
  continues as new.

Treat the workflow ID as the handle that callers keep. Treat a run ID as a
pointer to one run, useful for inspection, debugging and audit.

## Run ID lifecycle {#run-id-lifecycle}

One workflow ID can span many runs over time:

- A start creates the first run and its run ID.
- [Continue-as-new](/docs/features/continue-as-new) closes the current run
  with status `completed` and closed reason `continued`, and starts a new run
  with a new run ID under the same workflow ID.

Requests resolve a workflow ID to its current run. Signals, queries, updates,
cancellation and termination sent to a workflow ID reach the newest run, so
callers don't need to track run IDs across continue-as-new. Signals, updates,
cancellation and termination also have a run-targeted form,
`/api/workflows/{workflowId}/runs/{runId}/...`, which the Server refuses when
that run is no longer the current one. Use it, or an SDK's selected-run
methods, when a command must not reach a later run. History, history export and the
describe route accept an explicit run ID to inspect one run in isolation.

The run ID on a history event, a list row or an export always belongs to the
run that owns that record. Don't expect a run ID on an older run's history to
match the workflow's current run ID.

## User-defined instance IDs {#user-defined-instance-ids}

A workflow ID is 1 to 128 characters long and uses only ASCII letters, digits,
`.`, `_`, `-` and `:`. It can't be `.` or `..`, so it always stays one URL path
segment. The Server refuses any other ID with `422` before creating anything.

Every SDK client takes the workflow ID as a required start option; see
[Starting Workflows](./starting-workflows.md). A direct HTTP caller can omit
`workflow_id`, and the Server then generates one and returns it in the start
response.

### Choosing a caller-supplied ID {#choosing-a-caller-supplied-id}

Choose an ID that names one business operation. Retrying the same start
should reuse that ID; a different operation gets a new ID. Include a
workflow-type prefix and, when needed, an opaque tenant reference to avoid
collisions between applications that share a Server. For example,
`order:tenant-7f2:01J9Z6K6Z2EPV5G0C3R8F4M9AN` combines those prefixes with a
collision-resistant identifier.

Workflow IDs are unique across the whole Server, not per namespace: a start
with an ID already used in another namespace is refused with
`workflow_id_reserved_in_namespace`. A tenant prefix is a naming convention,
not an authorization boundary; configure
[namespace isolation](../polyglot/namespace-auth-workers.md) separately.

The ID does not override the
[duplicate policy](./starting-workflows.md#duplicate-policy). The default,
`fail`, refuses a second start. `use-existing` returns the open run without
starting another or replacing its arguments. An ID whose run has closed stays
reserved under both policies, and starting a different workflow type does not
free it.

### IDs are visible metadata {#ids-are-visible-metadata}

Workflow IDs appear in plaintext in Waterline, URLs, CLI output, logs, history
exports and the database. The Avro encoding does not hide them, and
[payload protection](../polyglot/payload-protection.md) seals business values,
not IDs. Use opaque references instead of email addresses, names, access
tokens or other personal or secret data. An unguessable ID does not replace
authorization.

## Read the IDs in workflow and activity code {#read-the-ids}

Workflow code reads the IDs of the run it is executing; they stay the same
during replay. Activity code reads the IDs of the run that scheduled it.

<Tabs groupId="sdk-language">
<TabItem value="go" label="Go" default>

```go
package orders

import (
	"context"

	dw "go.durable-workflow.com/sdk"
	"go.durable-workflow.com/sdk/worker"
	"go.durable-workflow.com/sdk/workflow"
)

type Order struct {
	ID string
}

type Receipt struct {
	OrderID    string
	WorkflowID string
	RunID      string
}

var RecordReceipt = dw.Activity[Receipt, string]("orders.record-receipt")

func receiptWorkflow(ctx workflow.Context, input Order) (string, error) {
	return workflow.CallActivity(ctx, RecordReceipt, Receipt{
		OrderID:    input.ID,
		WorkflowID: ctx.WorkflowID(),
		RunID:      ctx.RunID(),
	})
}

func recordReceipt(ctx context.Context, input Receipt) (string, error) {
	info, ok := worker.ActivityInfoFromContext(ctx)
	if !ok {
		return "", nil
	}
	// info.WorkflowID and info.RunID name the run that scheduled this activity.
	return info.RunID + ":" + input.OrderID, nil
}
```

Workflow code reads `ctx.WorkflowID()` and `ctx.RunID()`, and query and update
handlers read the same methods on `workflow.ReadOnlyContext`. An activity
reads `WorkflowID` and `RunID` from `worker.ActivityInfoFromContext`;
`WorkflowID` is empty when the Server omits it. See
[Workflows](../polyglot/go.md#workflows) in the Go SDK guide.

</TabItem>
<TabItem value="php" label="PHP">

```php
<?php

use DurableWorkflow\Attribute\Activity;
use DurableWorkflow\Attribute\Workflow;
use DurableWorkflow\Worker\ActivityContext;
use DurableWorkflow\Worker\WorkflowContext;

final class ReceiptWorkflow
{
    #[Workflow('orders.receipt')]
    public function run(WorkflowContext $context, string $orderId): string
    {
        return $context->activity('orders.record-receipt', [
            $orderId,
            $context->workflowId,
            $context->runId,
        ]);
    }
}

final class ReceiptActivities
{
    #[Activity('orders.record-receipt')]
    public function record(ActivityContext $context, string $orderId, string $workflowId, string $runId): string
    {
        // $context->workflowId and $context->runId name the run that scheduled this activity.
        return "{$context->runId}:{$orderId}";
    }
}
```

</TabItem>
<TabItem value="python" label="Python">

```python
from durable_workflow import activity, workflow


@workflow.defn(name="orders.receipt")
class ReceiptWorkflow:
    def run(self, ctx, order_id):
        identity = {"workflow_id": ctx.workflow_id, "run_id": ctx.run_id}
        return (yield ctx.schedule_activity("orders.record-receipt", [order_id, identity]))


@activity.defn(name="orders.record-receipt")
async def record_receipt(order_id: str, identity: dict) -> str:
    info = activity.context().info
    return f"{info.run_id}:{order_id}"
```

See [Current workflow identity](../polyglot/python.md#workflow-identity).

</TabItem>
<TabItem value="rust" label="Rust">

```rust
use durable_workflow::{json, Worker};

pub fn register(worker: &mut Worker) {
    worker.register_workflow("orders.receipt", |ctx, input| async move {
        let identity = ctx.workflow_identity()?;
        let order_id = input.get(0).cloned().unwrap_or_default();
        ctx.activity(
            "orders.record-receipt",
            json!([order_id, identity.workflow_id, identity.run_id]),
        )
        .await
    });

    worker.register_activity("orders.record-receipt", |ctx, arguments| async move {
        let order_id = arguments.get(0).and_then(|value| value.as_str()).unwrap_or_default();
        Ok(json!(format!("{}:{order_id}", ctx.run_id().unwrap_or_default())))
    });
}
```

`workflow_identity()` returns optional `workflow_id` and `run_id` fields.
In an activity, `ctx.workflow_id()` and `ctx.run_id()` return `None` when an
older Server omitted them.

</TabItem>
<TabItem value="typescript" label="TypeScript">

The TypeScript SDK exposes neither ID to workflow code. An activity reads both
from `ctx.info`. When workflow code needs the workflow ID, pass it as an
argument when you start the workflow.

```ts title="receipt.ts"
import { implementActivity } from '@durable-workflow/sdk/worker';
import { defineActivity } from '@durable-workflow/sdk/workflow';

export const recordReceipt = defineActivity<[orderId: string], string>('orders.record-receipt');

export const recordReceiptActivity = implementActivity(recordReceipt, (ctx, orderId) => {
  return `${ctx.info.workflowId ?? 'unknown'}/${ctx.info.runId ?? 'unknown'}:${orderId}`;
});
```

</TabItem>
</Tabs>

From a client, a start returns a handle that holds both IDs, and each SDK can
build a handle for an existing workflow ID; see
[Workflow Status](./workflow-status.md#read-a-runs-status).
