---
sidebar_position: 10
title: Concurrency
description: Run activities, child workflows and timers in parallel groups, or race two of them and continue with the first to finish, with the Durable Workflow Server's group and selection rules and the Go, PHP, Python, Rust and TypeScript SDKs.
tags:
  - concurrency
  - parallel
  - selection
keywords:
  - parallel activities
  - fan-out fan-in
  - first-completion selection
  - durable race
---

import Tabs from '@theme/Tabs';
import TabItem from '@theme/TabItem';

# Concurrency {#concurrency}

Workflow code runs on one thread, but the durable calls it makes can run at
the same time. Each SDK has two combinators for that:

- a **parallel group** starts several activities, child workflows, timers or
  condition waits together and resumes when all of them have finished, or at
  the first failure;
- a **selection** starts two of them together and resumes with the first one
  to finish, leaving the other running until workflow code awaits or cancels
  it.

Plain language concurrency, such as goroutines, `Promise.all` or
`asyncio.gather` over durable calls, isn't replay-safe: the order in which
the calls reach history would depend on timing. Use the SDK's combinators
instead; the TypeScript SDK refuses `Promise.all` over durable calls.

## What the Server records {#what-the-server-records}

A combinator sends all of its calls in one workflow task completion, as
ordinary `schedule_activity`, `start_child_workflow`, `start_timer` and
`open_condition_wait` commands. Each command carries the group's metadata:
`parallel_group_id`, `parallel_group_kind`, `parallel_group_base_sequence`,
`parallel_group_size` and `parallel_group_index`, plus a
`parallel_group_path` from the outermost group to the innermost when groups
nest. The Server records the metadata on each call's events, so history,
replay and Waterline see which calls belong together.

For a **parallel group**, the Server:

- requires every member of a new group in the same completion, and refuses
  the completion with `422 development_parallel_group_unqualified` when a
  group's metadata is incomplete or inconsistent;
- admits activity, timer, child workflow and condition members, mixed
  groups, and nested groups;
- wakes the workflow when every member has finished, or by the group's
  failure policy when a member fails:

| Failure policy | When a member fails |
| --- | --- |
| No policy, or `propagate` | The workflow wakes with the first recorded failure. The other members keep running. |
| `cancel_remaining` | The Server cancels the open members, then wakes the workflow with the first failure. An activity or child workflow with the cancellation policy `abandon` keeps running. A member whose cancellation policy is `wait_cancellation_completed` can't join such a group. |
| `settle` | The workflow wakes once every member has an outcome, and gets each member's result or failure in member order. |

An explicit policy is recorded in `parallel_group_policy` and is part of the
group's identity, so replay keeps it. The Server accepts it only from a
worker that registered that policy (`parallel_group_policies`), and refuses
the completion otherwise.

For a **selection**, the Server:

- admits exactly two members, from the pairs it lists in
  `server_capabilities.selection_member_pairs` (see
  [below](#selection-pairs)), and refuses any other shape with
  `422 development_selection_shape_unqualified`;
- records `SelectionResolved` for the first member to finish, success or
  failure, while it holds the run's lock. Later or duplicate outcomes can't
  replace it, and replay uses the recorded winner;
- leaves the losing member running. Workflow code can await it later, or
  cancel an activity or timer loser, which the Server records as
  `SelectionOperationCancelled`.

Every member counts against the run's pending activity, child and timer
limits; see
[Structural Limits](../constraints/structural-limits.md#pending-activities-children-and-timers).

## Run calls in parallel {#parallel-groups}

Each example asks two carriers for a shipping quote at the same time and
returns the cheaper one.

<Tabs groupId="sdk-language">
<TabItem value="go" label="Go" default>

```go
package shipping

import (
	dw "go.durable-workflow.com/sdk"
	"go.durable-workflow.com/sdk/workflow"
)

type QuoteInput struct {
	Carrier string
	OrderID string
}

var Quote = dw.Activity[QuoteInput, float64]("shipping.quote")

func cheapestQuote(ctx workflow.Context, orderID string) (float64, error) {
	quotes, err := workflow.Parallel(ctx,
		func(ctx workflow.Context) (float64, error) {
			return workflow.CallActivity(ctx, Quote, QuoteInput{Carrier: "ups", OrderID: orderID})
		},
		func(ctx workflow.Context) (float64, error) {
			return workflow.CallActivity(ctx, Quote, QuoteInput{Carrier: "dhl", OrderID: orderID})
		},
	)
	if err != nil {
		return 0, err
	}
	return min(quotes[0], quotes[1]), nil
}
```

Each branch makes one durable call with the branch context: an activity, a
child workflow, a timer, a condition wait or a nested `workflow.Parallel`.
Condition waits group only with each other. `workflow.All` does the same for
prepared futures. See [Go parallel groups](https://go.durable-workflow.com/sdk/workflow/#Parallel).

</TabItem>
<TabItem value="php" label="PHP">

```php
<?php

use DurableWorkflow\Attribute\Workflow;
use DurableWorkflow\Worker\WorkflowContext;

final class CheapestQuoteWorkflow
{
    #[Workflow('shipping.cheapest-quote')]
    public function run(WorkflowContext $context, string $orderId): float
    {
        [$ups, $dhl] = $context->all([
            fn () => $context->activity('shipping.quote', ['ups', $orderId]),
            fn () => $context->activity('shipping.quote', ['dhl', $orderId]),
        ]);

        return min($ups, $dhl);
    }
}
```

Inside `all()` (alias `parallel()`), each closure's `activity()`,
`childWorkflow()`, `sleep()` or `waitCondition()` call is captured instead of
run, and a nested `all()` keeps its shape in the results. A group holds at
most 1,000 calls.

</TabItem>
<TabItem value="python" label="Python">

```python
from durable_workflow import workflow


@workflow.defn(name="shipping.cheapest-quote")
class CheapestQuote:
    def run(self, ctx, order_id):
        ups, dhl = yield [
            ctx.schedule_activity("shipping.quote", ["ups", order_id]),
            ctx.schedule_activity("shipping.quote", ["dhl", order_id]),
        ]
        return min(ups, dhl)
```

Yield a list of commands to run them as one group; nested lists become
nested groups and return results in the same shape. See
[Python fan-out](https://python.durable-workflow.com/guides/workflows/#several-steps-at-once).

</TabItem>
<TabItem value="rust" label="Rust">

```rust
use durable_workflow::{json, ParallelOperation, ParallelResult, Value, Worker};

pub fn register(worker: &mut Worker) {
    worker.register_workflow("shipping.cheapest-quote", |ctx, input| async move {
        let order_id = input.get(0).cloned().unwrap_or_default();
        let quotes = ctx
            .parallel(vec![
                ParallelOperation::activity("shipping.quote", json!(["ups", order_id.clone()])),
                ParallelOperation::activity("shipping.quote", json!(["dhl", order_id])),
            ])
            .await?;
        let cheapest = quotes
            .iter()
            .filter_map(|quote| match quote {
                ParallelResult::Activity(price) => price.as_f64(),
                _ => None,
            })
            .fold(f64::INFINITY, f64::min);
        Ok(Value::from(cheapest))
    });
}
```

`ParallelOperation` also has `child_workflow`, `timer`, `condition` and
`group` constructors; `ctx.join()` is an alias. A failure returns
`Error::ParallelFailed` with the failed member's path and the siblings that
completed. See
[Rust parallel groups](https://rust.durable-workflow.com/durable_workflow/guide/parallel/index.html).

</TabItem>
<TabItem value="typescript" label="TypeScript">

```ts title="cheapest-quote.ts"
import { defineActivity, defineWorkflow } from '@durable-workflow/sdk/workflow';

const quote = defineActivity<[carrier: string, orderId: string], number>('shipping.quote');

export const cheapestQuote = defineWorkflow('shipping.cheapest-quote', async (ctx, orderId: string) => {
  const [ups, dhl] = await ctx.all([ctx.activity(quote, 'ups', orderId), (m) => m.activity(quote, 'dhl', orderId)]);
  return Math.min(ups, dhl);
});
```

A member is a durable call made in the same scope, or a branch `(m) => ...`
that makes exactly one durable call through `m`. A branch that makes a
second call is refused with `group_member_extra_call`. See
[`ctx.all()`](https://typescript.durable-workflow.com/api/sdk/workflow/WorkflowContext/#all).

</TabItem>
</Tabs>

### Choose a failure policy {#failure-policy}

| SDK | `cancel_remaining` | `settle` | Worker setup |
| --- | --- | --- | --- |
| Go | `workflow.ParallelWithOptions(ctx, workflow.ParallelOptions{FailurePolicy: workflow.ParallelCancelRemaining}, branches...)` | `workflow.ParallelSettled(ctx, branches...)`, which returns a `workflow.ParallelOutcome` per member | None. The worker registers each policy the Server advertises. |
| PHP | `$context->all($calls, failurePolicy: 'cancel_remaining')` | `$context->all($calls, failurePolicy: 'settle')`, which returns a `ParallelOutcome` per member | None. The worker registers all three policies. |
| Python | `ctx.parallel(calls, on_failure="cancel_remaining")` | `ctx.parallel(calls, on_failure="settle")`, which returns a `ParallelOutcome` per member | None. The worker registers all three policies. |
| Rust | `ctx.parallel_cancel_remaining(calls)` | `ctx.parallel_settled(calls)` | `.parallel_group_policies([...])` on the worker |
| TypeScript | `ctx.all(members, { onFailure: 'cancel_remaining' })` | `ctx.allSettled(members)`, which returns `PromiseSettledResult` values | None. The worker registers all three policies. |

Go's `workflow.AllWithOptions` and `workflow.AllSettled` take the same
policies for prepared futures. A Go group without a policy, or with
`workflow.ParallelPropagate`, returns the first failure and leaves the other
members running. See
[Go failure policies](https://go.durable-workflow.com/sdk/workflow/#ParallelFailurePolicy).

## Wait for the first to finish {#selection}

Each example ships an order but gives up after an hour: the shipping
activity races a timer. If the timer wins, the workflow cancels the activity.

<Tabs groupId="sdk-language">
<TabItem value="go" label="Go" default>

```go
package shipping

import (
	"time"

	dw "go.durable-workflow.com/sdk"
	"go.durable-workflow.com/sdk/workflow"
)

var Ship = dw.Activity[string, string]("shipping.ship")

func shipWithDeadline(ctx workflow.Context, orderID string) (string, error) {
	shipment, err := workflow.PrepareActivity(Ship, orderID)
	if err != nil {
		return "", err
	}
	deadline := workflow.PrepareTimer(time.Hour)
	selection, err := workflow.Select(ctx, shipment, deadline)
	if err != nil {
		return "", err
	}
	if selection.Index() == 1 {
		if err := selection.CancelLosers(); err != nil {
			return "", err
		}
		return "timed out", nil
	}
	return shipment.Get(ctx)
}
```

`Index()` is the winner's position. Read the winner's result with its own
`Get`. `CancelLosers()` cancels a losing activity or timer. See
[Go selection](../polyglot/go.md#selection).

</TabItem>
<TabItem value="php" label="PHP">

```php
<?php

use DurableWorkflow\Attribute\Workflow;
use DurableWorkflow\Worker\WorkflowContext;

final class ShipWithDeadlineWorkflow
{
    #[Workflow('shipping.ship-with-deadline')]
    public function run(WorkflowContext $context, string $orderId): string
    {
        $selected = $context->select([
            'shipped' => fn () => $context->activity('shipping.ship', [$orderId]),
            'deadline' => fn () => $context->sleep(3600),
        ]);

        if ($selected->key === 'deadline') {
            $selected->handles['shipped']->cancel();

            return 'timed out';
        }

        return $selected->result();
    }
}
```

`select()` returns a `SelectionResult` with the winner's key, its result or
failure, and a handle per member. Call `await()` on a loser's handle to wait
for it, or `cancel()` to cancel it.

</TabItem>
<TabItem value="python" label="Python">

```python
from durable_workflow import workflow


@workflow.defn(name="shipping.ship-with-deadline")
class ShipWithDeadline:
    def run(self, ctx, order_id):
        selected = yield ctx.select({
            "shipped": ctx.schedule_activity("shipping.ship", [order_id]),
            "deadline": ctx.start_timer(3600),
        })
        if selected.key == "deadline":
            yield selected.handles["shipped"].cancel()
            return "timed out"
        return selected.result()
```

`yield handle.await_result()` waits for a loser, and `yield handle.cancel()`
cancels it.

</TabItem>
<TabItem value="rust" label="Rust">

```rust
use durable_workflow::{json, ParallelOperation, ParallelResult, SelectionKey, Value, Worker};
use std::time::Duration;

pub fn register(worker: &mut Worker) {
    worker.register_workflow("shipping.ship-with-deadline", |ctx, input| async move {
        let order_id = input.get(0).cloned().unwrap_or_default();
        let selected = ctx
            .select_keyed(vec![
                ("shipped", ParallelOperation::activity("shipping.ship", json!([order_id]))),
                ("deadline", ParallelOperation::timer(Duration::from_secs(3600))),
            ])
            .await?;
        if selected.key == SelectionKey::Name("deadline".to_string()) {
            if let Some(shipment) = selected.handle(&SelectionKey::Name("shipped".to_string())) {
                shipment.cancel().await?;
            }
            return Ok(json!("timed out"));
        }
        match selected.into_result()? {
            ParallelResult::Activity(tracking) => Ok(tracking),
            _ => Ok(Value::Null),
        }
    });
}
```

`handle.await_result()` waits for a loser, and `handle.cancel()` cancels it.
See [Rust selection](https://rust.durable-workflow.com/durable_workflow/guide/parallel/index.html#the-first-of-two).

</TabItem>
<TabItem value="typescript" label="TypeScript">

```ts title="ship-with-deadline.ts"
import { defineActivity, defineWorkflow } from '@durable-workflow/sdk/workflow';

const ship = defineActivity<[orderId: string], string>('shipping.ship');

export const shipWithDeadline = defineWorkflow('shipping.ship-with-deadline', async (ctx, orderId: string) => {
  const selection = await ctx.race({ shipped: ctx.activity(ship, orderId), deadline: ctx.sleep(3_600) });
  if (selection.key === 'deadline') {
    await selection.cancelLosers();
    return 'timed out';
  }
  return String(selection.value);
});
```

`ctx.race()` settles with the first member to finish. `ctx.any()` settles
with the first to succeed, awaiting the other member when the recorded
winner failed. Both check the pair against the Server's list before they
send anything.

</TabItem>
</Tabs>

### Pairs the Server accepts {#selection-pairs}

The Server accepts nine pairs, in either order. A child group is a
parallel group of child workflows used as one member.

| Pair | Go | PHP and Python | Rust | TypeScript |
| --- | --- | --- | --- | --- |
| Activity and timer | Yes | Yes | Yes | Yes |
| Child and signal | Yes | Not provided | Yes | Yes |
| Child and condition | Yes | Yes | Yes | Yes |
| Child group and signal | Yes | Not provided | Yes | Not provided |
| Child group and condition | Yes | Yes | Yes | Not provided |
| Two signals with different names | Yes | Not provided | Yes | Yes |
| Child and timer | Yes | Yes | Yes | Yes |
| Child group and timer | Yes | Yes | Yes | Not provided |
| Timer and condition | Yes | Yes | Yes | Yes |

The PHP and Python SDKs have no signal-wait member; wait on a condition over
the signal's state instead. TypeScript members are single durable calls, so
it can't use a child group. Go and TypeScript refuse an unlisted pair before
anything starts. PHP, Python and Rust leave the check to the Server, which
refuses the completion.

A losing child, child group or signal wait keeps running: the child under its
parent-close policy, and the signal wait until a later wait for the same
signal receives the next signal.

**Only a losing activity or timer can be cancelled on its own.** For a child, a
child group or a signal wait, the cancel call from the examples fails and
nothing is sent. In Python and TypeScript, that fails the workflow task, even if the
workflow catches the error, and the run waits for corrected code. In an update handler, only that update fails.
To stop a child or a child group in PHP, Python, Rust and TypeScript, run the race in a [cancellation scope](./cancel-and-terminate.md#cancellation-scopes)
and cancel the scope. In Python and Rust, await the loser's handle after that.

For an approval with a deadline you don't need a race. Give the condition a
[time limit](./condition-waits.md#wait-with-a-time-limit).

### Losers when the run closes {#selection-losers-at-close}

When workflow code completes, fails or continues as new while a losing
activity or timer is still open, the Server cancels it in the same
transaction, before the terminal event: the activity with `ActivityCancelled`
and `cancellation_reason: run_closed`, the timer with `TimerCancelled`.
Nothing is appended after the terminal event, a late result from the
cancelled activity is refused, and replay ignores these cancellations because
the workflow never saw them. If the workflow needs a loser's effect, await
the loser before the workflow returns.

An activity scheduled with the `abandon` cancellation policy keeps running
only when the run closes after a cancellation request; on any other close the
Server cancels it too. Open child workflows
follow their [parent-close policy](./child-workflows.md#parent-close-policy).

## Bound wide fan-out {#bounded-fan-out}

No SDK has a helper that limits how many calls of a group run at once. To
process many items, start a group of a few hundred calls, wait for it, then
start the next group, or move each batch into a
[child workflow](./child-workflows.md#fan-out-cost). Keep each group inside
the pending activity, child and timer limits, and use
[Continue As New](./continue-as-new.md) when the history grows long.
