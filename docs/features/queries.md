---
sidebar_position: 2
title: Queries
description: Read a workflow's state on the Durable Workflow Server without changing it, with query handlers in Go, PHP, Python, Rust and TypeScript and the Server's routing, timeout and refusal rules.
tags:
  - queries
  - visibility
keywords:
  - workflow query
  - query handler
  - read workflow state
---

import Tabs from '@theme/Tabs';
import TabItem from '@theme/TabItem';

# Queries {#queries}

A query asks a workflow run a named question and returns the answer. It
doesn't change the run and adds nothing to its history. Use a query to show a
run's progress, such as the stage of an order. Use a [signal](./signals.md) or
an [update](./updates.md) to change the run, and
[search attributes](./search-attributes.md) to find runs by a value.

## What the Server does with a query {#what-the-server-does-with-a-query}

A query is `POST /api/workflows/{workflowId}/query/{queryName}` on the
[control plane](../polyglot/server-api-reference.md#workflow-commands). It
addresses the current run. The run-targeted form,
`/api/workflows/{workflowId}/runs/{runId}/query/{queryName}`, addresses any
retained run, including one that has closed or that continued as new.

The Server doesn't run workflow code itself. It:

1. checks the name and arguments against the query contract recorded in the
   run's `WorkflowStarted` event;
2. places a short-lived query task on the run's task queue;
3. waits for a worker that advertises query support and can run that workflow
   type to replay the run's history and call the handler;
4. returns the handler's result as `result`, with the `workflow_id`, `run_id`
   and `query_name`.

A query reads history that the Server has already committed. A signal or update
that the Server accepted but the worker hasn't applied yet is not part of the
answer. Nothing is written to the run, so a query never appears in history and
never wakes the workflow.

The Server refuses or fails a query when:

| Refusal | Status and `reason` |
| --- | --- |
| No workflow, or no such run, exists in the namespace. | `404`, `instance_not_found` |
| The run declares queries, and not this one. | `404`, `rejected_unknown_query` |
| The arguments don't match the query's declared parameters. | `422`, `invalid_query_arguments`, with `validation_errors` |
| History retention pruned the run's history. | `409`, `query_history_unavailable` |
| No live worker for the run's task queue supports queries for this workflow. | `409`, `query_worker_unavailable` or `query_worker_incompatible` |
| No place for another open query became free before the query timeout. A namespace has 16 of them in each Server process. | `429`, `query_task_queue_full`; see [task queue admission](../polyglot/task-queue-admission.md) |
| No worker claimed the task, or the worker didn't answer, before the query timeout. | `504`, `query_task_not_claimed`, `query_worker_execution_timeout` or `query_worker_timeout` |
| The handler threw or returned an error. | `409`, the worker's failure reason, `query_rejected` by default, with its message |

The query timeout is `DW_QUERY_TASK_TIMEOUT` seconds, 45 by default. It counts
from the request, including any wait for a worker or for a place. While no
compatible worker is available, the Server keeps retrying until the timeout
before it answers `query_worker_unavailable`. See [Worker protocol and query
transport](../polyglot/server-config-reference.md#worker-protocol-and-query-transport).

## Answer a query {#answer-a-query}

Each example answers a `current-stage` query on the `orders.approval`
workflow and calls it from a client.

<Tabs groupId="sdk-language">
<TabItem value="go" label="Go" default>

```go
package orders

import (
	"context"
	"errors"

	dw "go.durable-workflow.com/sdk"
	"go.durable-workflow.com/sdk/client"
	"go.durable-workflow.com/sdk/worker"
	"go.durable-workflow.com/sdk/workflow"
)

type Order struct{ ID string }

type Approval struct{ By string }

type Stage struct{ Name string }

type stageKey struct{}

var (
	ApproveOrder = dw.Workflow[Order, string]("orders.approval")
	Approve      = dw.Signal[Approval]("approve")
	CurrentStage = dw.Query[dw.Unit, Stage]("current-stage")
)

func Register(registry *worker.Registry) error {
	return errors.Join(
		worker.RegisterWorkflow(registry, ApproveOrder, func(ctx workflow.Context, order Order) (string, error) {
			stage := &Stage{Name: "waiting-for-approval"}
			ctx = workflow.WithValue(ctx, stageKey{}, stage)
			approval, err := workflow.AwaitSignal(ctx, Approve)
			if err != nil {
				return "", err
			}
			stage.Name = "approved"
			return approval.By, nil
		}),
		worker.RegisterSignal(registry, ApproveOrder, Approve, nil),
		worker.RegisterQuery(registry, ApproveOrder, CurrentStage, func(ctx workflow.ReadOnlyContext, _ dw.Unit) (Stage, error) {
			stage, ok := ctx.Value(stageKey{}).(*Stage)
			if !ok {
				return Stage{Name: "starting"}, nil
			}
			return *stage, nil
		}),
	)
}

func ReadStage(ctx context.Context, sdk *client.Client) (Stage, error) {
	handle, err := client.SelectWorkflow[string](ctx, sdk, "order-1042")
	if err != nil {
		return Stage{}, err
	}
	return client.Query(ctx, handle, CurrentStage, dw.Unit{})
}
```

The handler gets a `workflow.ReadOnlyContext` with the values that the replayed
workflow put on its context. It can't call activities or wait. See
[Queries](https://go.durable-workflow.com/sdk/worker/#RegisterQuery) in the Go documentation.

</TabItem>
<TabItem value="php" label="PHP">

```php
<?php

use DurableWorkflow\Attribute\Query;
use DurableWorkflow\Attribute\Signal;
use DurableWorkflow\Attribute\Workflow;
use DurableWorkflow\Client;
use DurableWorkflow\Worker\QueryContext;
use DurableWorkflow\Worker\WorkflowContext;

final class OrderApprovalWorkflow
{
    #[Workflow('orders.approval')]
    public function run(WorkflowContext $context, string $orderId): string
    {
        $context->waitCondition(
            static fn (): bool => $context->signals('approve') !== [],
            key: 'order-approved',
        );

        return $context->signals('approve')[0][0];
    }

    #[Signal('approve')]
    public function approve(string $approvedBy): void
    {
    }

    // Reads the run's committed history and returns the answer.
    #[Query('current-stage')]
    public function currentStage(QueryContext $context): string
    {
        foreach ($context->events('SignalReceived') as $event) {
            if (($event['payload']['signal_name'] ?? null) === 'approve') {
                return 'approved';
            }
        }

        return 'waiting-for-approval';
    }
}

$client = new Client(
    baseUri: getenv('DURABLE_WORKFLOW_SERVER_URL'),
    token: getenv('DURABLE_WORKFLOW_AUTH_TOKEN'),
);

$stage = $client->queryWorkflow('order-1042', 'current-stage');
```

A `#[Query]` method runs on a new instance of the class, not on the state of
the replayed workflow. It gets a `QueryContext` with the run's ID and committed
history, and computes its answer from them. `Worker::registerQuery()` adds a
query handler without an attribute. See
[Query results with binary values](https://php.durable-workflow.com/build/messages/#return-bytes-from-a-query) in
the PHP documentation.

</TabItem>
<TabItem value="python" label="Python">

```python
from durable_workflow import Client, workflow


@workflow.defn(name="orders.approval")
class OrderApproval:
    def __init__(self) -> None:
        self.stage = "waiting-for-approval"
        self.approved_by: str | None = None

    @workflow.signal("approve")
    def approve(self, approved_by: str) -> None:
        self.approved_by = approved_by
        self.stage = "approved"

    # Runs against state rebuilt by replaying the run's history.
    @workflow.query("current-stage")
    def current_stage(self) -> str:
        return self.stage

    def run(self, ctx: workflow.WorkflowContext, order_id: str):
        yield ctx.wait_condition(lambda: self.approved_by is not None, key="order-approved")
        return self.approved_by


async def read_stage(client: Client) -> str:
    receipt = await client.query_workflow("order-1042", "current-stage")
    return receipt["result"]
```

A `@workflow.query` method runs on the workflow instance after the worker
replays the run, so it reads the same attributes as workflow code. It must not
change them. See
[Signals, Queries, and Updates](https://python.durable-workflow.com/guides/messages/)
in the Python SDK documentation.

</TabItem>
<TabItem value="rust" label="Rust">

```rust
use durable_workflow::{json, Client, QueryContext, Worker};

fn register(worker: &mut Worker) -> durable_workflow::Result<()> {
    worker.register_workflow("orders.approval", |ctx, _input| async move {
        let approval = ctx.next_signal("approve").await?;
        Ok(approval[0].clone())
    });
    worker.declare_workflow_signal::<(String,)>("orders.approval", "approve")?;
    // Runs against the run's replayed history and returns the answer.
    worker.register_query("orders.approval", "current-stage", |ctx: QueryContext, _args| async move {
        let stage = if ctx.signals("approve").is_empty() { "waiting-for-approval" } else { "approved" };
        Ok(json!(stage))
    });
    Ok(())
}

async fn read_stage(client: &Client) -> durable_workflow::Result<()> {
    let stage = client.query_workflow("order-1042", "current-stage", json!([])).await?;
    println!("{stage}");
    Ok(())
}
```

A `register_query` handler gets a `QueryContext` with the run's input, its
committed signals and its history. `register_replayed_query` instead replays the
workflow into a state value that the handler reads. See
[Workflow lists and history](https://rust.durable-workflow.com/durable_workflow/guide/operations/index.html#find-runs-and-read-their-history)
in the Rust documentation.

</TabItem>
<TabItem value="typescript" label="TypeScript">

```ts title="queries.ts"
import { Client } from '@durable-workflow/sdk/client';
import { defineQuery, defineSignal, defineWorkflow } from '@durable-workflow/sdk/workflow';

export const approve = defineSignal<[approvedBy: string]>('approve');
export const currentStage = defineQuery<[], string>('current-stage');

export const orderApproval = defineWorkflow(
  'orders.approval',
  async (ctx, orderId: string) => {
    let stage = 'waiting-for-approval';
    ctx.setQueryHandler(currentStage, () => stage);
    const [approvedBy] = await ctx.waitForSignal(approve);
    stage = 'approved';
    return approvedBy;
  },
  { signals: [approve], queries: [currentStage] },
);

const client = new Client({
  endpoint: process.env.DURABLE_WORKFLOW_SERVER_URL ?? 'http://localhost:8080',
  token: process.env.DURABLE_WORKFLOW_AUTH_TOKEN,
});
const stage = await client.handle<string>('order-1042').query(currentStage);
```

The handler reads the replayed workflow's variables and returns its answer
synchronously. It must not change state. A failed handler throws
`WorkflowQueryFailedError` in the client. See
[`ctx.setQueryHandler()`](https://typescript.durable-workflow.com/api/sdk/workflow/WorkflowContext/#setqueryhandler) in the TypeScript API reference.

</TabItem>
</Tabs>

## Query support by SDK {#query-support-by-sdk}

| Operation | Go | PHP | Python | Rust | TypeScript |
| --- | --- | --- | --- | --- | --- |
| Handler reads replayed workflow state | Yes, through context values | No; it reads committed history | Yes | With `register_replayed_query` | Yes |
| Handler reads committed history | No | `QueryContext` | No | `QueryContext` | No |
| Query a specific run | `client.SelectRun` | `runId` argument | No; the current run only | `query_workflow_run` | No; the current run only |

## Write a query handler {#write-a-query-handler}

- Keep the handler fast and free of side effects. It runs on a worker, during
  a short-lived task, possibly many times.
- A handler can't start activities, timers or other durable operations, and
  nothing it does is recorded.
- Return only what the caller needs. The answer travels in the
  [payload envelope](../polyglot/avro-value-protocol.md) like other values.
- Declare the query. When the run declares any query, the Server refuses names
  it doesn't declare. The declarations of the worker that completed the
  run's last workflow task count. So a query that a new worker adds is available
  once that worker has completed a task of the run.

A query reads the run through a worker. To filter or list many runs, record the
value as a [search attribute](./search-attributes.md) instead, and use
[Workflow Status](../defining-workflows/workflow-status.md) for a run's status.
