---
sidebar_position: 10
description: How the Durable Workflow Server, task queues and workers run a workflow, record its history and replay it, from start to completion.
---

import Tabs from '@theme/Tabs';
import TabItem from '@theme/TabItem';
import ThemedImage from '@site/src/components/ThemedImage';

# How It Works {#how-it-works}

The Durable Workflow Server stores every workflow's history and hands work to
workers through task queues. Workers are your processes, written with the Go,
PHP, Python, Rust or TypeScript SDK. They poll the Server over HTTP, run
workflow and activity code, and report the results. The Server never runs your
code; your workers never write to the Server's database.

## The Server {#the-server}

The Server owns the durable state of every workflow:

- **History.** Each run has an ordered, append-only list of typed events, such
  as `WorkflowStarted`, `ActivityScheduled`, `ActivityCompleted`,
  `TimerFired`, `SignalReceived` and `WorkflowCompleted`. The Server stores it
  in its SQLite, PostgreSQL or MySQL database.
- **Tasks.** A workflow task asks a worker to decide what a run does next. An
  activity task asks a worker to run one activity attempt. Each task belongs to
  a task queue, and the Server leases it to one worker at a time.
- **Timers and deadlines.** The Server fires durable timers and enforces
  activity, run and execution timeouts itself, so they hold even when no
  worker is running.
- **Validation.** The Server checks every start, signal, update and
  workflow-task completion before recording it, and refuses work that would
  break a [structural limit](./constraints/structural-limits.md).

## Workers and task queues {#workers-and-task-queues}

A worker registers the workflow and activity types it can run and long-polls
one task queue. When a task is ready, the Server leases it to one polling
worker:

- For a **workflow task**, the worker receives the run's history, runs the
  workflow function against it, and completes the task with a list of
  commands, such as `schedule_activity`, `start_timer` or `complete_workflow`.
  The Server records the commands as history events in one transaction and
  creates the tasks they need.
- For an **activity task**, the worker runs the activity and completes the
  task with its result or failure. The Server records the outcome and creates
  a workflow task so the workflow can continue.

A worker heartbeats long tasks. If the lease on a workflow task expires, the
Server offers the task to another worker. If the lease on an activity expires,
that attempt is used up, and the Server schedules another only if the
[retry policy](./polyglot/activity-options.md#default-attempts) allows it. See the
[Worker Protocol](./polyglot/worker-protocol.md) for the wire contract.

## Replay {#replay}

A workflow is not a long-running process. Between tasks, no worker holds it in
memory. Each workflow task replays the run from its history: the SDK runs the
workflow function from the start, and each durable call that history already
answers returns its recorded result immediately. When the function reaches a
call that history has not answered, the SDK sends it to the Server as a new
command, and the workflow task ends.

Replay is what lets a workflow survive worker restarts, deployments and
machine failures without losing its place. It is also why workflow code must
be [deterministic](./constraints/workflow-constraints.md): replay must make the
same calls in the same order. A worker can keep a run's state in memory
between tasks as an optimization, called
[sticky execution](./features/sticky-execution.md), but a cold replay always
gives the same result.

## Example {#example}

This workflow reserves stock, then charges the customer.

<Tabs groupId="sdk-language">
<TabItem value="go" label="Go" default>

```go
package orders

import (
	dw "go.durable-workflow.com/sdk"
	"go.durable-workflow.com/sdk/workflow"
)

type Order struct {
	ID     string
	Amount int64
}

var (
	ProcessOrder = dw.Workflow[Order, string]("orders.process")
	Reserve      = dw.Activity[Order, string]("orders.reserve")
	Charge       = dw.Activity[Order, string]("orders.charge")
)

func processOrder(ctx workflow.Context, order Order) (string, error) {
	if _, err := workflow.CallActivity(ctx, Reserve, order); err != nil {
		return "", err
	}
	return workflow.CallActivity(ctx, Charge, order)
}
```

</TabItem>
<TabItem value="php" label="PHP">

```php
<?php

use DurableWorkflow\Attribute\Workflow;
use DurableWorkflow\Worker\WorkflowContext;

final class OrderWorkflow
{
    #[Workflow('orders.process')]
    public function run(WorkflowContext $context, string $orderId, int $amount): string
    {
        $context->activity('orders.reserve', [$orderId]);

        return $context->activity('orders.charge', [$orderId, $amount]);
    }
}
```

</TabItem>
<TabItem value="python" label="Python">

```python
from durable_workflow import workflow


@workflow.defn(name="orders.process")
class OrderWorkflow:
    def run(self, ctx, order_id, amount):
        yield ctx.schedule_activity("orders.reserve", [order_id])
        return (yield ctx.schedule_activity("orders.charge", [order_id, amount]))
```

</TabItem>
<TabItem value="rust" label="Rust">

```rust
use durable_workflow::{json, Worker};

pub fn register(worker: &mut Worker) {
    worker.register_workflow("orders.process", |ctx, input| async move {
        let order_id = input.get(0).cloned().unwrap_or_default();
        ctx.activity("orders.reserve", json!([order_id])).await?;
        ctx.activity("orders.charge", input).await
    });
}
```

</TabItem>
<TabItem value="typescript" label="TypeScript">

```ts title="process-order.ts"
import { defineActivity, defineWorkflow } from '@durable-workflow/sdk/workflow';

const reserve = defineActivity<[orderId: string], string>('orders.reserve');
const charge = defineActivity<[orderId: string, amount: number], string>('orders.charge');

export const processOrder = defineWorkflow('orders.process', async (ctx, orderId: string, amount: number) => {
  await ctx.activity(reserve, orderId);
  return ctx.activity(charge, orderId, amount);
});
```

</TabItem>
</Tabs>

## Sequence {#sequence}

<ThemedImage
  lightSrc="https://mermaid.ink/img/pako:eNqtk8FugzAMhl_FyrndA3CYhNh5Fw5ckKoscUvUkDDHaVdVffclpVRlTJM2jQuR_f32bwfOQnmNogAR8D2iU_hi5I5k3zpIzyCJjTKDdAwVyACVNeh4maxzskY6IC2TTU42nvZb649wTIfvqDJTpWJzMHyaUdX6-bkuIHCiwZNGCk8DeYUhjEC9TkRVXEW5x8boFVB06T0CzVhh8NbeIWAZ9g_6prhG4Gi4g84E9nSaqZXvB4uMyYnqUEeLGznZvbkiDHkHo6x8aHoHvzQti5-kU8fRUyKi5T8OtI2JnE316lNhny4MEkg4WJnceeAOweEHg44k3yyCktb-dg-qk7RbruF6KXNmdS_3b4MtbE6nzVSwdWIFokfqpdH54z9nZSvS7D22KdAKjVuZty1ad8mwjOzrk1MpyRSTbREHLXn6XW7hyydtwRxk?type=png"
  darkSrc="https://mermaid.ink/img/pako:eNqtk8FugzAMhl_FyrndA3CYhNh5Fw5ckKoscUvUkDAnaVdVffc5pVRlTJM2jQuR_f32bwfOQnmNogAR8D2hU_hi5I5k3zrgZ5AUjTKDdBEqkAEqa9DFZbLOyRrpgLRMNjnZeNpvrT_CkQ_fUWWmShXNwcTTjKrWz891ASEyDZ40UngayCsMYQTqNRNVcRXlHhujV0DJ8XsEmrHC4K29QxBl2D_om-IagaOJHXQmRE-nmVr5frAYkZ2oDnWyuJGT3ZsrwpB3MMrKh6Z38EvTsvhJOnUcPTGRbPzjQNvE5GyqV8-FPV8YMEg4WMnuPMQOweFHBJ1IvlkEJa397R5UJ2m3XMP1UubM6l7u3wZb2JxOm6lg68QKRI_US6Pzx3_Oylbw7D22HGiFlrRvResumZQp-vrkFGciJfYs0qBlnP6VW_jyCQ5BGyE?type=png"
  lightLink="https://mermaid.live/edit#pako:eNqtk8FugzAMhl_FyrndA3CYhNh5Fw5ckKoscUvUkDDHaVdVffclpVRlTJM2jQuR_f32bwfOQnmNogAR8D2iU_hi5I5k3zpIzyCJjTKDdAwVyACVNeh4maxzskY6IC2TTU42nvZb649wTIfvqDJTpWJzMHyaUdX6-bkuIHCiwZNGCk8DeYUhjEC9TkRVXEW5x8boFVB06T0CzVhh8NbeIWAZ9g_6prhG4Gi4g84E9nSaqZXvB4uMyYnqUEeLGznZvbkiDHkHo6x8aHoHvzQti5-kU8fRUyKi5T8OtI2JnE316lNhny4MEkg4WJnceeAOweEHg44k3yyCktb-dg-qk7RbruF6KXNmdS_3b4MtbE6nzVSwdWIFokfqpdH54z9nZSvS7D22KdAKjVuZty1ad8mwjOzrk1MpyRSTbREHLXn6XW7hyydtwRxk"
  darkLink="https://mermaid.live/edit#pako:eNqtk8FugzAMhl_FyrndA3CYhNh5Fw5ckKoscUvUkDAnaVdVffc5pVRlTJM2jQuR_f32bwfOQnmNogAR8D2hU_hi5I5k3zrgZ5AUjTKDdBEqkAEqa9DFZbLOyRrpgLRMNjnZeNpvrT_CkQ_fUWWmShXNwcTTjKrWz891ASEyDZ40UngayCsMYQTqNRNVcRXlHhujV0DJ8XsEmrHC4K29QxBl2D_om-IagaOJHXQmRE-nmVr5frAYkZ2oDnWyuJGT3ZsrwpB3MMrKh6Z38EvTsvhJOnUcPTGRbPzjQNvE5GyqV8-FPV8YMEg4WMnuPMQOweFHBJ1IvlkEJa397R5UJ2m3XMP1UubM6l7u3wZb2JxOm6lg68QKRI_US6Pzx3_Oylbw7D22HGiFlrRvResumZQp-vrkFGciJfYs0qBlnP6VW_jyCQ5BGyE"
  alt="Sequence diagram: a client starts orders.process; the workflow worker polls a workflow task and schedules orders.reserve; an activity worker runs it; the workflow worker replays the history and schedules orders.charge; after it completes, the workflow worker replays again and completes the workflow."
/>

1. A client starts `orders.process`. The Server records `WorkflowStarted`,
   creates the first workflow task and returns the workflow ID and run ID.
2. A workflow worker polls the task queue and receives the task with the
   run's history. The workflow function reaches `orders.reserve`, which
   history has not answered, so the worker completes the task with a
   `schedule_activity` command. The Server records `ActivityScheduled` and
   creates an activity task.
3. An activity worker polls, runs `orders.reserve` and completes the task. The
   Server records `ActivityCompleted` and creates a workflow task.
4. A workflow worker receives the task with the full history and replays the
   function from the start. `orders.reserve` returns its recorded result
   without running again, and the function reaches `orders.charge`. The worker
   schedules it, and an activity worker runs it as before.
5. The last workflow task replays both recorded results, the function
   returns, and the worker completes the task with `complete_workflow`. The
   Server records `WorkflowCompleted` and the run closes.

The same worker process can poll for both workflow and activity tasks; the
diagram shows them separately because the Server may hand each task to a
different worker.

## Execution guarantees {#execution-guarantees}

- **Workflow code is replayed.** Delivering a workflow task again rebuilds
  state from history and runs the deterministic workflow code again. Replay
  doesn't repeat external effects.
- **Activities can run more than once.** The retry policy sets how many attempts
  an activity gets: [one, unless you set more](./polyglot/activity-options.md#default-attempts).
- **Activity identity is durable.** `activity_execution_id` names one logical
  activity across retries, and `activity_attempt_id` names one try. Use
  `activity_execution_id` as the default idempotency key for remote systems.

See [Execution Guarantees and Idempotency](./constraints/execution-guarantees.md),
the [Activity Execution Model](./features/activity-execution-model.md) and
[Failures and Recovery](./failures-and-recovery.md) for the full contract.
