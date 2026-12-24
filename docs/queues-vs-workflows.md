---
sidebar_position: 2.2
title: Queues vs. Workflows
description: When a job queue such as Sidekiq, Celery, BullMQ or SQS is the right tool, the signs that a process has outgrown it, and what changes when you move it to a durable workflow.
tags:
  - concepts
  - queues
  - workflows
keywords:
  - background job queue vs workflow engine
  - Sidekiq Celery BullMQ SQS alternative
  - multi-step background jobs
  - job queue partial failure
  - workflow orchestration vs choreography
---

import Tabs from '@theme/Tabs';
import TabItem from '@theme/TabItem';

# Queues vs. workflows {#queues-vs-workflows}

A job queue runs a piece of work later, on another machine, and tries again if
it fails. A durable workflow remembers how far a process with several steps has
got, and carries on from there after a crash, a deploy or a long wait.

**Keep the queue** when each job stands on its own. **Use a workflow** when you
care about the whole process, and you're writing code to remember where each
one is up to.

Many teams run both. You don't have to replace a queue that works.

## When a queue is the right tool {#when-a-queue-is-enough}

Stay with your queue when most of these are true:

- **One job, one effect.** Send an email, resize an image, refresh a cache,
  deliver a webhook.
- **A full retry is harmless.** Running the whole job again gives the same
  result.
- **Nobody waits on the outcome.** No later step depends on what the job
  returned.
- **You need volume more than history.** A workflow records each step in a
  database, so a step costs more than pushing a message.

Queues also go further than single jobs. [Sidekiq batches](https://github.com/sidekiq/sidekiq/wiki/Batches)
(a Sidekiq Pro feature) run a callback when a set of jobs finishes,
[Celery's canvas](https://docs.celeryq.dev/en/stable/userguide/canvas.html)
builds chains, groups and chords, and
[BullMQ flows](https://docs.bullmq.io/guide/flows/) make a parent job wait for its
children. If your process is a fixed chain or a fan-out with one callback, one of
these may be all you need.

## Signs you've outgrown it {#tipping-points}

| What you notice | What's missing | Read next |
| --- | --- | --- |
| A retry repeats steps that already worked | A record of each finished step | [Partial failures](#partial-failures) |
| A `status` column, and a cron job that sweeps it | A process that wakes itself up | [Status columns and sweepers](#status-and-cron) |
| Jobs that sleep, poll or re-enqueue themselves for days | A wait that holds no worker | [Long waits and approvals](#long-waits) |
| A function that runs out of time | Work that isn't tied to one invocation | [Serverless time limits](#serverless-timeouts) |
| Nobody can say why an order is stuck | One place that holds the whole process | [Choreography and orchestration](#choreography-vs-orchestration) |

### Partial failures {#partial-failures}

A job charges a card, reserves stock and books a courier. The stock service is
down, so the job fails, and the queue retries it from the top. Now the charge
runs again.

Queues are open about this. [Sidekiq](https://github.com/sidekiq/sidekiq/wiki/Best-Practices)
runs a job at least once and asks you to make it idempotent.
[BullMQ](https://docs.bullmq.io/patterns/idempotent-jobs) recommends jobs that are
as atomic and simple as possible.
[Amazon SQS standard queues](https://docs.aws.amazon.com/AWSSimpleQueueService/latest/SQSDeveloperGuide/standard-queues-at-least-once-delivery.html)
can deliver a message more than once.

So you split the job, or you save a step number and skip what's done. BullMQ
documents that second approach as
[process step jobs](https://docs.bullmq.io/patterns/process-step-jobs): the job
keeps its current step in its own data and switches on it. That works well for two
or three steps. After that you're maintaining a small workflow engine.

A workflow saves each finished step for you. A retry repeats only the step that
failed, up to the limit you set.

### Status columns and sweepers {#status-and-cron}

An `orders` table gets a `status` column. Then `status_changed_at`, `attempts` and
`locked_by`. A cron job looks for rows that have been `pending` too long. A second
one finds the rows the first one missed.

The process now lives in the gaps between those queries, and each new rule adds
another. In a workflow, the wait and the deadline are lines of code next to the
step they belong to. See
[Replace a status column and its cron job](./workflow-patterns.md#status-column-and-cron).

### Long waits and approvals {#long-waits}

"Remind them in three days unless they've replied" is hard for a queue, because
the message has to live somewhere until then:

- [Celery's documentation](https://docs.celeryq.dev/en/stable/userguide/calling.html#eta-and-countdown)
  says `eta` and `countdown` aren't recommended for the distant future, because
  workers fetch those tasks at once and hold them in memory.
- [SQS message timers](https://docs.aws.amazon.com/AWSSimpleQueueService/latest/SQSDeveloperGuide/sqs-message-timers.html)
  delay a message by minutes, not days. AWS points to EventBridge Scheduler for
  longer schedules.
- [Sidekiq](https://github.com/sidekiq/sidekiq/wiki/Scheduled-Jobs) and
  [BullMQ](https://docs.bullmq.io/guide/jobs/delayed) can schedule a job for later,
  but the "unless they've replied" part is still yours to write.

A workflow waits on a [durable timer](./features/timers.md) or a
[signal](./features/signals.md), or on whichever
[comes first](./features/condition-waits.md#wait-with-a-time-limit). The Server holds the wait, so no worker
does. See [Approvals with a deadline](./workflow-patterns.md#approval-with-deadline).

### Serverless time limits {#serverless-timeouts}

A serverless function has a maximum run time. On
[AWS Lambda](https://docs.aws.amazon.com/lambda/latest/dg/configuration-timeout.html)
you set the timeout, up to a fixed limit. Work that runs longer has to be cut into
pieces that find each other again.

With a workflow, the function starts the process and returns. See
[Hand off work a function can't finish](./workflow-patterns.md#serverless-timeout).
If you want to stay entirely inside AWS, look at Lambda durable functions and Step
Functions too; the
[comparison guide](./comparing-workflow-engines.md#cloud-state-machines) covers both.

### Choreography and orchestration {#choreography-vs-orchestration}

In **choreography**, each service reacts to events and publishes its own. Billing
hears `order.placed` and emits `payment.captured`; the warehouse hears that and
emits `stock.reserved`. Services stay independent, and that's a good fit when they
really are: analytics, search indexing and notifications can all react to an order
without the order caring.

It gets harder when the steps depend on each other. The process exists only as the
sum of its subscriptions, so "what happens after payment?" and "why did this order
stop?" mean reading several codebases.

In **orchestration**, one workflow calls each step and decides what comes next. The
order of steps is in one function, and each run has one history. The price is that
the workflow knows about every step it calls.

You can mix them: orchestrate the steps that must agree, and publish events for
everyone else.

## See the difference {#example}

This order has three steps: charge, reserve and ship. The warehouse is "offline"
the first time, so `orders.reserve` fails once. In a single queue job, the retry
would charge the customer again. Here only the reservation is retried.

Start the local Server and install an SDK as the
[Quickstart](./quickstart.md#start-the-local-server) shows, then run one of these.
Each example has the workflow, its activities, a worker and a client in one program, or in
two for PHP.

<Tabs groupId="sdk-language">
<TabItem value="go" label="Go" default>

```go
package main

import (
	"context"
	"crypto/rand"
	"errors"
	"fmt"
	"log"
	"sync/atomic"
	"time"

	dw "go.durable-workflow.com/sdk"
	"go.durable-workflow.com/sdk/client"
	"go.durable-workflow.com/sdk/worker"
	"go.durable-workflow.com/sdk/workflow"
)

type Order struct {
	ID string `json:"id"`
}

var (
	FulfillOrder = dw.Workflow[Order, string]("orders.fulfill")
	Charge       = dw.Activity[Order, string]("orders.charge")
	Reserve      = dw.Activity[Order, string]("orders.reserve")
	Ship         = dw.Activity[Order, string]("orders.ship")

	charges, reservations, shipments atomic.Int32
)

func fulfillOrder(ctx workflow.Context, order Order) (string, error) {
	retry := workflow.ActivityOptions{RetryPolicy: &workflow.ActivityRetryPolicy{
		MaxAttempts: 5, Backoff: []time.Duration{time.Second},
	}}
	if _, err := workflow.CallActivityWithOptions(ctx, Charge, order, retry); err != nil {
		return "", err
	}
	if _, err := workflow.CallActivityWithOptions(ctx, Reserve, order, retry); err != nil {
		return "", err
	}
	return workflow.CallActivityWithOptions(ctx, Ship, order, retry)
}

func charge(_ context.Context, order Order) (string, error) {
	charges.Add(1)
	return "payment-" + order.ID, nil
}

func reserve(_ context.Context, order Order) (string, error) {
	if reservations.Add(1) == 1 {
		return "", errors.New("the warehouse is offline")
	}
	return "stock-" + order.ID, nil
}

func ship(_ context.Context, order Order) (string, error) {
	shipments.Add(1)
	return "parcel-" + order.ID, nil
}

func main() {
	ctx, cancel := context.WithTimeout(context.Background(), time.Minute)
	defer cancel()
	const endpoint, token, queue = "http://localhost:8080", "dev-token", "orders-go"

	var registry worker.Registry
	if err := errors.Join(
		worker.RegisterWorkflow(&registry, FulfillOrder, fulfillOrder),
		worker.RegisterActivity(&registry, Charge, charge),
		worker.RegisterActivity(&registry, Reserve, reserve),
		worker.RegisterActivity(&registry, Ship, ship),
	); err != nil {
		log.Fatal(err)
	}
	w := worker.New(&registry, worker.Config{
		Endpoint: endpoint, Token: token, TaskQueue: queue, WorkerID: "orders-" + rand.Text(),
	})
	go func() {
		if err := w.Run(ctx); err != nil && ctx.Err() == nil {
			log.Print(err)
		}
	}()
	defer w.Stop(context.Background())

	sdk, err := client.New(client.Config{Endpoint: endpoint, Token: token})
	if err != nil {
		log.Fatal(err)
	}
	handle, err := client.Start(ctx, sdk, FulfillOrder, client.StartOptions{
		WorkflowID: "order-" + rand.Text()[:8], TaskQueue: queue,
	}, Order{ID: "1042"})
	if err != nil {
		log.Fatal(err)
	}
	result, err := handle.Result(ctx)
	if err != nil {
		log.Fatal(err)
	}
	fmt.Printf("%s: charged %d, reserved %d, shipped %d\n",
		result, charges.Load(), reservations.Load(), shipments.Load())
}
```

</TabItem>
<TabItem value="php" label="PHP">

The worker and the client are separate programs. Save the worker as `worker.php`:

```php
<?php

declare(strict_types=1);

require __DIR__.'/vendor/autoload.php';

use DurableWorkflow\Client;
use DurableWorkflow\Worker;
use DurableWorkflow\Worker\ActivityContext;
use DurableWorkflow\Worker\WorkflowContext;

$client = new Client('http://localhost:8080', token: 'dev-token');
$worker = new Worker($client, 'orders-php');

$worker->registerWorkflow(
    'orders.fulfill',
    static function (WorkflowContext $context, string $orderId): string {
        $retry = ['retry_policy' => ['max_attempts' => 5, 'backoff_seconds' => [1]]];
        $context->activity('orders.charge', [$orderId], $retry);
        $context->activity('orders.reserve', [$orderId], $retry);

        return $context->activity('orders.ship', [$orderId], $retry);
    },
);

$worker->registerActivity('orders.charge', static function (ActivityContext $context, string $orderId): string {
    echo "charge {$orderId}\n";

    return "payment-{$orderId}";
});

$reservations = 0;
$worker->registerActivity('orders.reserve', static function (ActivityContext $context, string $orderId) use (&$reservations): string {
    echo "reserve {$orderId}\n";
    if (++$reservations === 1) {
        throw new RuntimeException('the warehouse is offline');
    }

    return "stock-{$orderId}";
});

$worker->registerActivity('orders.ship', static function (ActivityContext $context, string $orderId): string {
    echo "ship {$orderId}\n";

    return "parcel-{$orderId}";
});

$worker->run();
```

Save the client as `start.php`, and run it while `php worker.php` is running:

```php
<?php

declare(strict_types=1);

require __DIR__.'/vendor/autoload.php';

use DurableWorkflow\Client;

$client = new Client('http://localhost:8080', token: 'dev-token');
$handle = $client->startWorkflow(
    workflowType: 'orders.fulfill',
    workflowId: 'order-'.bin2hex(random_bytes(4)),
    taskQueue: 'orders-php',
    input: ['1042'],
);

echo $handle->result(timeoutSeconds: 60)."\n";
```

The worker prints `charge` once, `reserve` twice and `ship` once.

</TabItem>
<TabItem value="python" label="Python">

```python
import asyncio
import uuid
from collections import Counter

from durable_workflow import ActivityRetryPolicy, Client, Worker, activity, workflow

calls = Counter()


@activity.defn(name="orders.charge")
async def charge(order_id: str) -> str:
    calls["charged"] += 1
    return f"payment-{order_id}"


@activity.defn(name="orders.reserve")
async def reserve(order_id: str) -> str:
    calls["reserved"] += 1
    if calls["reserved"] == 1:
        raise RuntimeError("the warehouse is offline")
    return f"stock-{order_id}"


@activity.defn(name="orders.ship")
async def ship(order_id: str) -> str:
    calls["shipped"] += 1
    return f"parcel-{order_id}"


@workflow.defn(name="orders.fulfill")
class FulfillOrder:
    def run(self, ctx, order_id):
        retry = ActivityRetryPolicy(max_attempts=5, backoff_seconds=[1])
        yield ctx.schedule_activity("orders.charge", [order_id], retry_policy=retry)
        yield ctx.schedule_activity("orders.reserve", [order_id], retry_policy=retry)
        return (yield ctx.schedule_activity("orders.ship", [order_id], retry_policy=retry))


async def main():
    workflow_id = f"order-{uuid.uuid4().hex[:8]}"
    async with Client("http://localhost:8080", token="dev-token") as client:
        handle = await client.start_workflow(
            workflow_type="orders.fulfill",
            task_queue="orders-python",
            workflow_id=workflow_id,
            input=["1042"],
        )
        worker = Worker(
            client,
            task_queue="orders-python",
            workflows=[FulfillOrder],
            activities=[charge, reserve, ship],
        )
        await worker.run_until(workflow_id=workflow_id, timeout=60.0)
        print(await handle.result(timeout=10.0), dict(calls))


asyncio.run(main())
```

</TabItem>
<TabItem value="rust" label="Rust">

```rust
use std::sync::atomic::{AtomicU32, Ordering::SeqCst};
use std::time::{Duration, SystemTime, UNIX_EPOCH};

use durable_workflow::{
    json, ActivityError, ActivityOptions, ActivityRetryPolicy, Client, Result, Worker,
    WorkflowResultOptions,
};

static CHARGES: AtomicU32 = AtomicU32::new(0);
static RESERVATIONS: AtomicU32 = AtomicU32::new(0);
static SHIPMENTS: AtomicU32 = AtomicU32::new(0);

#[tokio::main]
async fn main() -> Result<()> {
    let client = Client::builder("http://localhost:8080")
        .token(Some("dev-token".to_string()))
        .build()?;
    let mut worker = Worker::new(client.clone(), "orders-rust");

    worker.register_workflow("orders.fulfill", |ctx, order| async move {
        let retry = ActivityOptions::new().retry_policy(
            ActivityRetryPolicy::new(5).backoff_intervals([Duration::from_secs(1)]),
        );
        ctx.activity_with_options("orders.charge", retry.clone(), order.clone()).await?;
        ctx.activity_with_options("orders.reserve", retry.clone(), order.clone()).await?;
        ctx.activity_with_options("orders.ship", retry, order).await
    });
    worker.register_activity("orders.charge", |_ctx, _order| async move {
        CHARGES.fetch_add(1, SeqCst);
        Ok(json!("payment-1042"))
    });
    worker.register_activity("orders.reserve", |_ctx, _order| async move {
        if RESERVATIONS.fetch_add(1, SeqCst) == 0 {
            return Err(ActivityError::new("Offline", "the warehouse is offline").into());
        }
        Ok(json!("stock-1042"))
    });
    worker.register_activity("orders.ship", |_ctx, _order| async move {
        SHIPMENTS.fetch_add(1, SeqCst);
        Ok(json!("parcel-1042"))
    });
    worker.register().await?;

    let suffix = SystemTime::now().duration_since(UNIX_EPOCH).unwrap_or_default().as_millis();
    let handle = client
        .start_workflow("orders.fulfill", "orders-rust", &format!("order-{suffix}"), json!(["1042"]))
        .await?;
    let watcher = handle.clone();
    worker
        .run_until(async move {
            while !watcher.describe().await.is_ok_and(|run| run.is_terminal()) {
                tokio::time::sleep(Duration::from_millis(500)).await;
            }
        })
        .await?;

    println!(
        "{}: charged {}, reserved {}, shipped {}",
        handle.result(WorkflowResultOptions::default()).await?,
        CHARGES.load(SeqCst),
        RESERVATIONS.load(SeqCst),
        SHIPMENTS.load(SeqCst),
    );
    Ok(())
}
```

</TabItem>
<TabItem value="typescript" label="TypeScript">

```ts title="fulfill-order.ts"
import { Client } from '@durable-workflow/sdk/client';
import { implementActivity, Worker } from '@durable-workflow/sdk/worker';
import { defineActivity, defineWorkflow } from '@durable-workflow/sdk/workflow';

const retry = { retryPolicy: { maxAttempts: 5, backoffSeconds: [1] } };
const charge = defineActivity<[orderId: string], string>('orders.charge', retry);
const reserve = defineActivity<[orderId: string], string>('orders.reserve', retry);
const ship = defineActivity<[orderId: string], string>('orders.ship', retry);

const fulfillOrder = defineWorkflow('orders.fulfill', async (ctx, orderId: string) => {
  await ctx.activity(charge, orderId);
  await ctx.activity(reserve, orderId);
  return ctx.activity(ship, orderId);
});

const calls = { charged: 0, reserved: 0, shipped: 0 };
const connection = { endpoint: 'http://localhost:8080', token: 'dev-token' };
const taskQueue = 'orders-typescript';

const worker = new Worker({
  ...connection,
  taskQueue,
  workflows: [fulfillOrder],
  activities: [
    implementActivity(charge, (_ctx, orderId) => {
      calls.charged += 1;
      return `payment-${orderId}`;
    }),
    implementActivity(reserve, (_ctx, orderId) => {
      calls.reserved += 1;
      if (calls.reserved === 1) throw new Error('the warehouse is offline');
      return `stock-${orderId}`;
    }),
    implementActivity(ship, (_ctx, orderId) => {
      calls.shipped += 1;
      return `parcel-${orderId}`;
    }),
  ],
});
const stop = new AbortController();
const running = worker.run({ signal: stop.signal });

try {
  const handle = await new Client(connection).start(fulfillOrder, {
    workflowId: `order-${crypto.randomUUID().slice(0, 8)}`,
    taskQueue,
    args: ['1042'],
  });
  console.log(await handle.result({ timeoutMs: 60_000 }), calls);
} finally {
  stop.abort();
  await running;
}
```

</TabItem>
</Tabs>

**Expected result:** `parcel-1042`, with one charge, two reservation attempts and
one shipment. The charge isn't repeated, because the Server had already recorded
its result.

If you stop the program halfway, its order stays open on the Server. The next time you
run it, the worker finishes that order too, and the counts then include both.

## What a workflow doesn't fix {#what-stays-your-job}

- **Activities still need to be idempotent.** If a worker charges the card and dies
  before it reports back, the retry policy above hands the charge to another worker.
  [Without a policy](./defining-workflows/activities.md#options), the activity
  fails instead, although the card was charged. Pass the
  [activity execution ID](./constraints/execution-guarantees.md#default-idempotency-surfaces)
  to the payment provider as an idempotency key.
- **Workflow code must be deterministic.** The SDK replays it to rebuild its state,
  so clocks, random values and network calls belong in activities. See
  [Workflow constraints](./constraints/workflow-constraints.md).
- **You run one more service.** The [Server](./polyglot/server.md) and its database
  need deploying, backing up and upgrading.
- **Code changes need care.** Runs that are already open replay against your new
  code. See [Versioning](./features/versioning.md).

## Move one process at a time {#move-one-process}

1. **Pick the process that hurts.** Look for the one with a status column, a
   sweeper and a page in the runbook. Leave single-step jobs on the queue.
2. **Turn its steps into activities.** The body of each job usually moves over
   unchanged.
3. **Write the order of the steps as a workflow.** Give each run an ID from your
   own data, such as `order-1042`, so that a second start of an open process is
   [refused or reused](./defining-workflows/starting-workflows.md#instance-ids-and-run-ids) instead of duplicated.
4. **Send only new work to it.** Your web app or an existing queue job can start
   the workflow. Let the old jobs finish where they are.
5. **Delete the sweeper** once the last old row is closed.

## Next steps {#next-steps}

- [Workflow patterns](./workflow-patterns.md): approvals, agent loops, status
  tables, sagas and serverless handoffs.
- [Compare workflow engines](./comparing-workflow-engines.md): where Durable
  Workflow fits, and when to choose something else.
- [Quickstart](./quickstart.md): run your first workflow.
