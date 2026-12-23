---
sidebar_position: 9
title: Child Workflows
description: Start a child workflow from workflow code and wait for its result, with the Durable Workflow Server's rules for child identity, parent-close and cancellation policies, and the Go, PHP, Python, Rust and TypeScript SDKs.
tags:
  - child-workflows
  - workflows
  - composition
keywords:
  - child workflow
  - parent-close policy
  - child cancellation policy
  - workflow composition
---

import Tabs from '@theme/Tabs';
import TabItem from '@theme/TabItem';

# Child Workflows {#child-workflows}

A child workflow is a workflow run that another workflow starts from its own
code. The child has its own workflow ID, run ID, history and retry policy,
and it can run on another task queue and in another language. The parent
waits for the child's result as it waits for an activity, and the Server
keeps the link between the two runs.

Use a child workflow to split a long process into parts with their own
history, to run a step in a worker written in another language, or to fan
out work that is too large for one history.

## What the Server records {#what-the-server-records}

Workflow code starts a child with a `start_child_workflow` command. It names
the child's `workflow_type` and carries its `arguments`, and it can add a
`workflow_id`, a `queue`, a `parent_close_policy`, a `cancellation_policy`, a
`retry_policy`, an `execution_timeout_seconds` and a `run_timeout_seconds`.
When it accepts the command, the Server:

- creates the child's workflow instance and first run in the parent's
  namespace, on the named queue or, without one, on the parent's queue. A
  child of a run pinned to a worker build keeps that pin;
- copies the parent's current memo and search attributes to the child (see
  [below](#child-metadata-inheritance));
- records `ChildWorkflowScheduled` and `ChildRunStarted` in the parent's
  history, with a child call ID that stays the same for this call even if the
  child retries or continues as new;
- records the child's `WorkflowStarted` naming the parent run, and gives the
  child its first workflow task.

When the child run closes, the Server records `ChildRunCompleted`,
`ChildRunFailed`, `ChildRunCancelled` or `ChildRunTerminated` in the parent's
history and gives the parent a workflow task, so the parent's wait on the
child returns. If the child continues as new, the parent follows it to its
latest run. A child run that fails is started again under its
`retry_policy`, with the same child call, until its attempts are spent or the
failure is non-retryable. `execution_timeout_seconds` caps the whole child
execution across retries and continue-as-new runs, and `run_timeout_seconds`
caps each run; the run timeout can't exceed the execution timeout. A
namespace's maximum workflow timeouts apply to children too.

The Server refuses the whole workflow task completion, and records nothing
from it, when:

- the requested `workflow_id` isn't a URL-safe string of at most 128
  characters, or another workflow in the namespace already uses it
  (`409 child_workflow_id_unavailable`). Without a `workflow_id`, the Server
  assigns one;
- a policy, timeout or retry backoff is invalid;
- the run already holds its pending-children limit, 1,000 by default (see
  [Structural Limits](../constraints/structural-limits.md#pending-activities-children-and-timers));
- the run is cleaning up after a cancellation request, when only cleanup
  commands are accepted (`422 cancellation_cleanup_command_not_available`;
  see [Cancel and Terminate](./cancel-and-terminate.md#request-cancellation)).

The Server records an explicit ID as `requested_child_id` on the
`ChildWorkflowScheduled` event. The Python and Rust SDKs compare it with the
code's ID on replay, so adding, removing or changing the ID of a child that
history already records fails with `child_workflow_id_changed`. Guard such a
change with a [version check](./versioning.md).

### Namespace boundary {#namespace-boundary}

A child always runs in its parent's namespace. Choosing another workflow
type, language or task queue doesn't change that. For a durable call to an
operation published in another namespace of the same cluster, use a
[service operation](../polyglot/service-operations.md).

## Start a child workflow {#start-a-child-workflow}

Each example starts a `shipping.parcel` child on the `shipping` task queue,
terminates it if the parent closes first, and returns the child's result.

<Tabs groupId="sdk-language">
<TabItem value="go" label="Go" default>

```go
package orders

import (
	dw "go.durable-workflow.com/sdk"
	"go.durable-workflow.com/sdk/workflow"
)

type Order struct {
	ID string
}

var ShipParcel = dw.Workflow[Order, string]("shipping.parcel")

func fulfilOrder(ctx workflow.Context, order Order) (string, error) {
	return workflow.CallChildWorkflowWithOptions(ctx, ShipParcel, order, workflow.ChildWorkflowOptions{
		WorkflowID:        "parcel-" + order.ID,
		TaskQueue:         "shipping",
		ParentClosePolicy: workflow.ParentCloseTerminate,
	})
}
```

`workflow.ChildWorkflowOptions` also takes `CancellationPolicy`,
`RetryPolicy` (a `*workflow.ChildWorkflowRetryPolicy`), `ExecutionTimeout`,
`RunTimeout` and `TimeoutCleanup`. Without `WorkflowID`, the Server assigns
the child's ID, and without `TaskQueue` the child runs on the parent's queue.
The call returns an error for an invalid ID before anything is sent, and a
Server that doesn't advertise `child_workflow_explicit_id` fails the workflow
task with `child_workflow_explicit_id_unavailable`. `workflow.CallChildWorkflow` starts
a child with the default options. See
[Child workflow options](https://go.durable-workflow.com/sdk/workflow/#ChildWorkflowOptions) in the Go documentation.

</TabItem>
<TabItem value="php" label="PHP">

```php
<?php

use DurableWorkflow\Attribute\Workflow;
use DurableWorkflow\Worker\ParentClosePolicy;
use DurableWorkflow\Worker\WorkflowContext;

final class FulfilOrderWorkflow
{
    #[Workflow('orders.fulfil')]
    public function run(WorkflowContext $context, string $orderId): string
    {
        return $context->childWorkflow('shipping.parcel', [$orderId], [
            'workflow_id' => "parcel-{$orderId}",
            'queue' => 'shipping',
            'parent_close_policy' => ParentClosePolicy::Terminate,
        ]);
    }
}
```

The options also take `cancellation_policy`, `retry_policy`,
`execution_timeout_seconds` and `run_timeout_seconds`.
`$context->startChildWorkflow()` takes the same options and returns a
`ChildWorkflowHandle` as soon as the start commits, so the parent can signal
the child or do other work before it calls `$handle->await()`.

</TabItem>
<TabItem value="python" label="Python">

```python
from durable_workflow import workflow


@workflow.defn(name="orders.fulfil")
class FulfilOrder:
    def run(self, ctx, order_id):
        return (yield ctx.start_child_workflow(
            "shipping.parcel",
            [order_id],
            workflow_id=f"parcel-{order_id}",
            task_queue="shipping",
            parent_close_policy="terminate",
        ))
```

`start_child_workflow` also takes `cancellation_policy`, `retry_policy` (a
`ChildWorkflowRetryPolicy`), `execution_timeout_seconds`,
`run_timeout_seconds` and `result_type`. Without `workflow_id`, the Server
assigns the child's ID. An invalid ID raises `ValueError` before anything is
sent, and a Server that doesn't advertise `child_workflow_explicit_id` fails
the workflow task with `child_workflow_explicit_id_unavailable`.

</TabItem>
<TabItem value="rust" label="Rust">

```rust
use durable_workflow::{json, ChildWorkflowOptions, ParentClosePolicy, Worker};

pub fn register(worker: &mut Worker) {
    worker.register_workflow("orders.fulfil", |ctx, input| async move {
        let order_id = input[0].as_str().unwrap_or_default().to_string();
        let parcel = ctx
            .start_child_workflow(
                "shipping.parcel",
                ChildWorkflowOptions::new("shipping")
                    .workflow_id(format!("parcel-{order_id}"))
                    .parent_close_policy(ParentClosePolicy::Terminate),
                json!([order_id]),
            )
            .await?;
        Ok(parcel.result)
    });
}
```

`ChildWorkflowOptions` also sets `cancellation_policy`, `retry_policy`,
`execution_timeout_seconds` and `run_timeout_seconds`. Without `workflow_id`,
the Server assigns the child's ID. The result carries the child's workflow and
run IDs. An invalid ID returns `Error::InvalidChildWorkflowOptions` before
anything is sent, and a Server that doesn't advertise
`child_workflow_explicit_id` returns
`Error::ChildWorkflowExplicitIdUnavailable`, which fails the workflow task.

</TabItem>
<TabItem value="typescript" label="TypeScript">

```ts title="fulfil-order.ts"
import { defineWorkflow } from '@durable-workflow/sdk/workflow';

export const fulfilOrder = defineWorkflow('orders.fulfil', async (ctx, orderId: string) => {
  return await ctx.child<[string], string>('shipping.parcel', {
    args: [orderId],
    workflowId: `parcel-${orderId}`,
    taskQueue: 'shipping',
    parentClosePolicy: 'terminate',
  });
});
```

`ctx.child()` takes a workflow definition or a wire name. The options also
take `cancellationPolicy`, `retryPolicy`, `executionTimeoutSeconds`,
`runTimeoutSeconds` and `timeoutCleanupSeconds`. A child with a
`retryPolicy` needs the Server's `child_workflow_retry_policy` capability,
and the SDK refuses it before sending anything without one. See
[`ctx.child()`](https://typescript.durable-workflow.com/api/sdk/workflow/WorkflowContext/#child).

</TabItem>
</Tabs>

### Child options by SDK {#child-options}

| Option | Go | PHP | Python | Rust | TypeScript |
| --- | --- | --- | --- | --- | --- |
| Child workflow ID | `WorkflowID` | `workflow_id` | `workflow_id` | `.workflow_id()` | `workflowId` |
| Task queue | `TaskQueue` | `queue` | `task_queue` | `ChildWorkflowOptions::new(queue)` | `taskQueue` |
| Parent-close policy | `ParentClosePolicy` | `parent_close_policy` | `parent_close_policy` | `.parent_close_policy()` | `parentClosePolicy` |
| Cancellation policy | `CancellationPolicy` | `cancellation_policy` | `cancellation_policy` | `.cancellation_policy()` | `cancellationPolicy` |
| Retry policy | `RetryPolicy` | `retry_policy` | `retry_policy` | `.retry_policy()` | `retryPolicy` |
| Execution and run timeouts | `ExecutionTimeout`, `RunTimeout` | `execution_timeout_seconds`, `run_timeout_seconds` | `execution_timeout_seconds`, `run_timeout_seconds` | `.execution_timeout_seconds()`, `.run_timeout_seconds()` | `executionTimeoutSeconds`, `runTimeoutSeconds` |

Go durations are `time.Duration` values of whole seconds.

### When the child fails {#child-failures}

A child that fails, is cancelled or is terminated makes the parent's wait
raise an error, which the parent can catch and handle like an activity
failure:

| SDK | Error |
| --- | --- |
| Go | `*dw.ChildWorkflowError` |
| PHP | `DurableWorkflow\Exception\ChildWorkflowFailed` |
| Python | `ChildWorkflowFailed`, with the subclasses `ChildWorkflowCancelled` and `ChildWorkflowTerminated` |
| Rust | `Error::ChildWorkflowFailed` |
| TypeScript | `ChildWorkflowFailure` |

The error carries the child's failure type and message, so a parent can tell
an `ApplicationFailure` thrown by a child in another language from a
cancellation.

## Search attributes and memo {#child-metadata-inheritance}

A new child run starts with copies of its parent's current search attributes
and memo. This is a snapshot taken when the child starts, not a live link:

- the child can upsert copied keys or add its own, and the parent's values
  don't change;
- later upserts in the parent don't reach the child;
- a copied search attribute that the child never upserts stays marked as
  inherited from the parent.

A filter on a copied value, such as `customer=customer-42`, therefore matches
both the parent and the child while both keep that value; see
[parent/child list filters](./search-attributes.md#parent-child-list-filters).

## Parent-close policy {#parent-close-policy}

A child's parent-close policy decides what happens to the child when its
parent run closes while the child is still open. The policy is set per child
call and recorded with it.

| Policy | What happens to an open child |
| --- | --- |
| `abandon` | Nothing. The child keeps running on its own. This is the default. |
| `request_cancellation` | The child receives a cooperative cancellation request and can clean up. The request uses the parent's own cancellation request, with its root ID and cleanup deadline, if the parent was cancelled that way. Otherwise the Server records `ParentCloseCancellationRequested` in the parent and gives the child 600 seconds from the parent's close. |
| `request_cancel` | The child is cancelled at once and closes as `cancelled`. Its workflow code doesn't run cleanup. |
| `terminate` | The child is terminated at once. |

The Server applies the policy whenever the parent run closes: when it
completes, fails, times out, is cancelled or is terminated. A child that has
already closed is skipped. For each child it acts on, the Server records
`ParentClosePolicyApplied` in the parent's history, or
`ParentClosePolicyFailed` if the child refused the command. A failed
enforcement doesn't change how the parent closed.

`request_cancellation` needs workers that support cooperative cancellation
for the child; see [Cancel a Workflow](./cancel-and-terminate.md).
Use `abandon` for a child whose work must finish whatever happens to the
parent, such as a notification, and `request_cancellation` or `terminate` for
a child that is only useful to its parent.

### Continue-as-new and open children {#continue-as-new-and-open-children}

Continuing as new doesn't close the workflow, so it doesn't apply
parent-close policies. Instead, a run that continues as new while children
it supervises are still open hands them to the new run, in the same
transaction:

- each child keeps its link, child call, deadlines and parent-close policy;
- when the chain's final run closes, it applies each child's policy and
  records `ParentClosePolicyApplied` or `ParentClosePolicyFailed` in its own
  history. Nothing is added to the earlier, closed runs;
- a handed-over child that fails is still retried under its recorded retry
  policy while a run of the chain supervises it;
- the new run has no handle on these children, and their results don't
  reach it. Pass anything the next run needs in its continue-as-new
  arguments.

See [Continue As New](./continue-as-new.md#message-streams-and-children).

## Cancellation policy {#child-cancellation-policy}

A child's cancellation policy decides what happens to the child when the
parent is cancelled cooperatively, or when a cancellation scope that holds
the child is cancelled, while the parent waits on the child:

| Policy | What happens |
| --- | --- |
| `abandon` | The child keeps running, and the parent's wait returns the cancellation at once. This is the default. |
| `try_cancel` | The Server asks the child to cancel, under the same root request and cleanup deadline, and the parent's wait returns the cancellation at once. |
| `wait_cancellation_completed` | The Server asks the child to cancel and delivers the cancellation to the parent only after the child has closed. |

Policies other than `abandon`, and the `request_cancellation` parent-close
policy, need workers that negotiated cooperative cancellation. See
[Cancel a Workflow](./cancel-and-terminate.md) and
[cancellation scopes](./cancel-and-terminate.md#cancellation-scopes).

## Run children in parallel {#parallel-children}

Every SDK can start several children, or children and activities, as one
parallel group and wait for all of them, and race a child against a timer, a
signal or a condition. See [Concurrency](./concurrency.md).

### Cost of wide fan-out {#fan-out-cost}

Each child close is recorded in the parent's history and wakes the parent
with a workflow task, and the Server applies the closes of one parent's
children to the parent run one at a time. A fan-out of hundreds of children therefore makes the parent
replay a long history and run many short workflow tasks, and it approaches
the default limit of 1,000 pending children. For fan-outs of that size, split
the work:

- **Batches:** start a group of children, wait for the group, then start the
  next group.
- **A tree:** let each child start its own children, so no single parent
  supervises more than a few hundred at once.
