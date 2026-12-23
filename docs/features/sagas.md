---
sidebar_position: 11
title: Sagas
description: Undo completed steps when a later step fails, with saga compensation in the Go, PHP, Python, Rust and TypeScript SDKs, and what the Durable Workflow Server records for it.
tags:
  - sagas
  - compensation
  - workflows
keywords:
  - saga pattern
  - compensation
  - compensating transactions
  - rollback
---

import Tabs from '@theme/Tabs';
import TabItem from '@theme/TabItem';

# Sagas {#sagas}

A saga is a business transaction made of several steps, each a separate
activity with its own effect in another system. Instead of one database
transaction, each completed step registers a compensation: an activity that
undoes it. When a later step fails, the workflow runs the compensations of
the completed steps in reverse order.

A trip booking is the usual example: reserve a flight, reserve a hotel,
charge the card. If the charge fails, cancel the hotel, then the flight.

## What the Server records {#what-the-server-records}

The Server has no saga command and no saga event. A saga is ordinary workflow
code:

- each forward step and each compensation is an activity, recorded with its
  own `ActivityScheduled`, `ActivityCompleted` or `ActivityFailed` events and
  retried under its own retry policy;
- the list of registered compensations lives in workflow memory. Replay
  rebuilds it from the workflow code and the recorded activity results, and
  reuses the results of compensations that already ran;
- if the workflow succeeds, no compensation runs and none is recorded.

Compensation runs only while workflow code runs. How the run stops decides
whether it gets the chance:

| How the run stops | Compensation |
| --- | --- |
| An activity or child workflow fails | Workflow code catches the failure and compensates. |
| A cancellation request | Workflow code receives the request at its next durable call and can compensate before the cleanup deadline. Activities are cleanup commands, so the Server accepts them; it refuses new child workflows. See [Cancel and Terminate](./cancel-and-terminate.md#request-cancellation). |
| An immediate cancel or terminate | The run closes at once. Workflow code doesn't run, so nothing is compensated. |
| A workflow execution or run timeout | The run closes at once, unless the run started with a [timeout-cleanup allowance](./timeouts.md#timeout-cleanup). |

## Saga helpers by SDK {#saga-helpers}

| SDK | Helper | Order and failures |
| --- | --- | --- |
| Go | `workflow.NewSaga(workflow.SagaOptions{})`, `saga.AddCompensation(name, fn)`, `saga.Compensate(ctx, err)` | Reverse order, one at a time. Stops at the first compensation failure and returns a `*workflow.SagaCompensationError`; `SagaOptions{ContinueOnError: true}` runs the rest and reports every failure. |
| PHP | `$context->saga()`, `$saga->addCompensation($activity, $args, $options)`, `$saga->run($forward)` or `$saga->compensate($failure)` | Reverse order, one at a time, inside a cancellation shield. Stops at the first compensation failure with `SagaCompensationFailed`. |
| Python | `ctx.saga()`, `saga.add_compensation(activity, args, ...)`, `yield from saga.run(forward)` or `yield from saga.compensate(failure)` | Reverse order, one at a time, inside a cancellation shield. Stops at the first compensation failure with `SagaCompensationFailed`. |
| Rust | `ctx.saga()`, `saga.add_compensation(activity, args)`, `saga.finish(outcome)` or `saga.compensate(error)` | Reverse order, one at a time, inside a cancellation shield. Stops at the first compensation failure with `Error::SagaCompensationFailed`. |
| TypeScript | `ctx.saga()`, `saga.addCompensation(activity, ...args)` or `saga.addCompensation(name, fn)`, `saga.run(forward)` or `saga.compensate(failure)` | Reverse order, one at a time, inside a cancellation shield. Stops at the first compensation failure with `SagaCompensationFailed`. |

The PHP, Python and Rust helpers take a compensation as an activity type with
its arguments and options. The Go helper takes a function, so a compensation
can be any workflow code, such as an activity call or a child workflow. The
TypeScript helper takes either an activity reference with its arguments or a
named function. Every
failure type the helpers raise keeps both the failure that started the
compensation and the compensation's own failure, with the compensation's
registration order. No helper runs compensations in parallel.

## Compensate a failed booking {#compensate-a-failed-booking}

Each example reserves a flight and a hotel and charges the card. A
compensation is registered after its forward step succeeds, so a failed
charge cancels the hotel and then the flight, and the workflow then fails
with the charge's failure.

<Tabs groupId="sdk-language">
<TabItem value="go" label="Go" default>

```go
package trips

import (
	dw "go.durable-workflow.com/sdk"
	"go.durable-workflow.com/sdk/workflow"
)

type Trip struct {
	ID string
}

var (
	ReserveFlight = dw.Activity[Trip, string]("trip.reserve-flight")
	CancelFlight  = dw.Activity[string, string]("trip.cancel-flight")
	ReserveHotel  = dw.Activity[Trip, string]("trip.reserve-hotel")
	CancelHotel   = dw.Activity[string, string]("trip.cancel-hotel")
	ChargeCard    = dw.Activity[Trip, string]("trip.charge")
)

func bookTrip(ctx workflow.Context, trip Trip) (string, error) {
	saga := workflow.NewSaga(workflow.SagaOptions{})

	flight, err := workflow.CallActivity(ctx, ReserveFlight, trip)
	if err != nil {
		return "", saga.Compensate(ctx, err)
	}
	saga.AddCompensation("cancel-flight", func(ctx workflow.Context) error {
		_, err := workflow.CallActivity(ctx, CancelFlight, flight)
		return err
	})

	hotel, err := workflow.CallActivity(ctx, ReserveHotel, trip)
	if err != nil {
		return "", saga.Compensate(ctx, err)
	}
	saga.AddCompensation("cancel-hotel", func(ctx workflow.Context) error {
		_, err := workflow.CallActivity(ctx, CancelHotel, hotel)
		return err
	})

	if _, err := workflow.CallActivity(ctx, ChargeCard, trip); err != nil {
		return "", saga.Compensate(ctx, err)
	}
	return "booked", nil
}
```

`Compensate` returns the initiating failure when every compensation
succeeds, so the run fails with it. To compensate after a cancellation
request, pass the `*workflow.CancellationError` to `Compensate`; returning
its result closes the run as cancelled. See
[Go saga compensation](https://go.durable-workflow.com/sdk/workflow/#Saga).

</TabItem>
<TabItem value="php" label="PHP">

```php
<?php

use DurableWorkflow\Attribute\Workflow;
use DurableWorkflow\Worker\Saga;
use DurableWorkflow\Worker\WorkflowContext;

final class BookTripWorkflow
{
    #[Workflow('trip.book')]
    public function run(WorkflowContext $context, string $tripId): string
    {
        return $context->saga()->run(function (Saga $saga) use ($context, $tripId): string {
            $flight = $context->activity('trip.reserve-flight', [$tripId]);
            $saga->addCompensation('trip.cancel-flight', [$flight]);

            $hotel = $context->activity('trip.reserve-hotel', [$tripId]);
            $saga->addCompensation('trip.cancel-hotel', [$hotel]);

            $context->activity('trip.charge', [$tripId]);

            return 'booked';
        });
    }
}
```

`run()` compensates any failure thrown by the forward function, including a
cancellation request, then rethrows it. Call `$saga->compensate($failure)`
yourself when you catch the failure in your own `try` block.

Use PHP SDK 3.65.2 or later. In 3.38.0 to 3.65.0, a saga could run its
compensation although nothing had failed, when a local activity or a
cancellation scope came after an activity. The
[3.65.1 release notes](https://github.com/durable-workflow/sdk-php/releases/tag/3.65.1)
say how to find affected runs and what to check. Before you upgrade
from an older version, finish or terminate open runs that use cancellation scopes.

Give all workers of a task queue the same settings, and turn
`enableCooperativeCancellation` on everywhere before you deploy a workflow with
cancellation scopes. A worker without it can't run the scope, so the workflow task
fails until a worker with the setting takes it.

A worker that is stopped, for example on a deployment, finishes its running activity
first. A second signal ends the activity at once, and so does the limit
`shutdownTimeoutSeconds`. That attempt then counts as failed, so give activities a
retry policy and make them safe to repeat.

</TabItem>
<TabItem value="python" label="Python">

```python
from durable_workflow import workflow


@workflow.defn(name="trip.book")
class BookTrip:
    def run(self, ctx, trip_id):
        def forward(saga):
            flight = yield ctx.schedule_activity("trip.reserve-flight", [trip_id])
            saga.add_compensation("trip.cancel-flight", [flight])

            hotel = yield ctx.schedule_activity("trip.reserve-hotel", [trip_id])
            saga.add_compensation("trip.cancel-hotel", [hotel])

            yield ctx.schedule_activity("trip.charge", [trip_id])
            return "booked"

        return (yield from ctx.saga().run(forward))
```

`run()` compensates an ordinary failure or a cancellation request, then
re-raises it. `add_compensation()` also takes the activity's `queue`,
`retry_policy` and timeouts.

</TabItem>
<TabItem value="rust" label="Rust">

```rust
use durable_workflow::{json, Worker};

pub fn register(worker: &mut Worker) {
    worker.register_workflow("trip.book", |ctx, input| async move {
        let trip_id = input.get(0).cloned().unwrap_or_default();
        let mut saga = ctx.saga();
        let outcome = async {
            let flight = ctx.activity("trip.reserve-flight", json!([trip_id.clone()])).await?;
            saga.add_compensation("trip.cancel-flight", json!([flight]))?;

            let hotel = ctx.activity("trip.reserve-hotel", json!([trip_id.clone()])).await?;
            saga.add_compensation("trip.cancel-hotel", json!([hotel]))?;

            ctx.activity("trip.charge", json!([trip_id])).await?;
            Ok(json!("booked"))
        }
        .await;

        saga.finish(outcome).await
    });
}
```

`finish()` returns a successful outcome unchanged, or compensates and returns
the failure. `add_compensation_with_options()` sets the compensation
activity's options.

</TabItem>
<TabItem value="typescript" label="TypeScript">

```ts title="book-trip.ts"
import { defineActivity, defineWorkflow } from '@durable-workflow/sdk/workflow';

const reserveFlight = defineActivity<[tripId: string], string>('trip.reserve-flight');
const cancelFlight = defineActivity<[flightId: string], string>('trip.cancel-flight');
const reserveHotel = defineActivity<[tripId: string], string>('trip.reserve-hotel');
const cancelHotel = defineActivity<[hotelId: string], string>('trip.cancel-hotel');
const charge = defineActivity<[tripId: string], string>('trip.charge');

export const bookTrip = defineWorkflow('trip.book', async (ctx, tripId: string) => {
  return await ctx.saga().run(async (saga) => {
    const flight = await ctx.activity(reserveFlight, tripId);
    saga.addCompensation(cancelFlight, flight);

    const hotel = await ctx.activity(reserveHotel, tripId);
    saga.addCompensation(cancelHotel, hotel);

    await ctx.activity(charge, tripId);
    return 'booked';
  });
});
```

`run()` compensates any failure thrown by the forward function, including a
`CancelledError` from a cancellation request, then rethrows it. Call
`saga.compensate(failure)` yourself when you catch the failure in your own
`try` block. `addCompensation(name, fn)` registers a function that receives
the workflow context and makes its own durable calls, such as a child
workflow. See [`Saga`](https://typescript.durable-workflow.com/api/sdk/workflow/Saga/) in the TypeScript API
reference.

</TabItem>
</Tabs>

## Order and compensation failures {#compensation-ordering}

Compensations run in reverse registration order, one at a time, because a
later step often depends on an earlier one: release the seat assignment
before you cancel the flight it belongs to.

A compensation can fail. Its activity retries under its own retry policy
first; if it still fails, the Go, PHP, Python, Rust and TypeScript helpers
stop and raise a compensation failure that names the failed compensation and
keeps the original failure. The remaining, earlier compensations don't run, and the
workflow fails with that error unless it catches it. Go's `ContinueOnError`
option runs the remaining compensations and reports every failure. Give
compensation activities a generous retry policy, and keep them idempotent so
that a retry, or a replay after a worker restart, is safe.

## Forward steps with an uncertain outcome {#uncertain-forward-outcomes}

The helpers register a compensation after its forward step returns. A forward
step can take effect in the other system and still fail from the workflow's
point of view, for example when it times out after the provider committed, or
when its last attempt was lost.
Such a step registers no compensation, so the saga doesn't undo it.

Handle that case at the activity boundary:

- give each forward activity a stable idempotency key, such as the
  [logical activity execution ID](../constraints/execution-guarantees.md#default-idempotency-surfaces)
  or a business key, so that retries don't repeat the effect;
- when a forward step fails after it may have taken effect, catch the failure
  and call an activity that looks the effect up by that key and undoes it if
  it exists, before you compensate the earlier steps.

## Compensate before a deadline {#deadline-driven-compensation}

A workflow timeout closes the run without resuming workflow code, so a
saga doesn't run when the Server enforces the deadline. When a business
deadline should undo completed work, enforce it in workflow code instead: wait
with a timer or a timed [condition wait](./condition-waits.md) shorter than
the workflow timeout, compensate when it expires, and return a business
result such as `expired`. Leave the workflow timeout as the final backstop,
with enough time for the compensation activities and their retries.

A run started with a [timeout-cleanup allowance](./timeouts.md#timeout-cleanup)
instead receives a cancellation-style interruption when its work deadline
passes, and can compensate in the time left.

## Compensate after the run has closed {#compensation-after-the-run-closes}

A saga only compensates inside the run that registered it. Neither the
Server nor the SDKs keep compensation obligations after a run completes, so a
request to undo the work that arrives later, such as an order cancelled days
after its shipment workflow completed, needs its own workflow:

1. Have the forward workflow return what a later compensation needs, such
   as the reservation and charge IDs.
2. Start a compensating workflow when the request arrives, with a workflow ID
   derived from the business key, such as `refund-order-1042`, so that a
   repeated request is refused as a duplicate instead of compensating twice.
   See [Workflow IDs](../defining-workflows/starting-workflows.md#instance-ids-and-run-ids).
3. In that workflow, run the compensation activities in reverse order, each
   idempotent and keyed by the business ID.

A cancellation that may arrive while the forward workflow is still running
can be sent as a [cancellation request](./cancel-and-terminate.md#request-cancellation)
first; if the run has already closed, start the compensating workflow
instead.
