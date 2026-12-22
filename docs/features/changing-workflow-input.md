---
sidebar_position: 15.5
title: Change Workflow Input Safely
description: Add, rename or remove workflow input, steps and activity results while runs are open. What is safe, what needs a version marker, what needs a new workflow type, and a replay test for Go, PHP, Python, Rust and TypeScript.
tags:
  - versioning
  - payloads
  - testing
keywords:
  - change workflow input
  - schema evolution
  - rename a workflow argument
  - patched
  - replay test
---

import Tabs from '@theme/Tabs';
import TabItem from '@theme/TabItem';

# Change Workflow Input Safely {#change-workflow-input-safely}

A run keeps the input it started with and the result of every step it
finished. When you deploy new code, nothing converts that data. The new code
has to read what the old code wrote.

So a change can work for every new run and still break the runs that are
already open.

## What each change needs {#decide}

A step is an activity, a timer, a child workflow or a wait.

| Change | What to do |
| --- | --- |
| Add an input field, or an argument at the end | Give it a default. |
| Rename an input field | [Read both names](#example). |
| Remove an input field | Stop reading it. Open runs still have it, and that does no harm. |
| Remove or reorder positional arguments | Don't. Recorded values would land in the wrong parameter. Leave the old argument in place and ignore it. |
| Change a field's type or unit | Add a field with a new name, and treat it as a rename. |
| Add a field to an activity's result | Read it with a default. |
| Add, remove, reorder or replace a step | [Use `patched()`](#example). |
| Change how long a timer waits | Use `patched()`. |
| Change what you pass to an activity | In Go, use `patched()`. In the other SDKs, a run that already passed the step keeps its recorded result. |
| Give the input a different meaning, or rewrite most of the workflow | [Use a new workflow type](#new-type). |

## Example: rename a field and add a step {#example}

Version 1 of this workflow took an order with an `amount` and charged it.
Version 2 calls the field `amount_cents`, and checks for fraud before it
charges. A run that is already open has the old name in its input, and may have
been charged already.

The code reads both names. The new step is behind `patched()`, which returns
false for a run that passed this point before the step existed.

<Tabs groupId="sdk-language">
<TabItem value="go" label="Go" default>

```go title="process_order.go"
package orders

import (
	dw "go.durable-workflow.com/sdk"
	"go.durable-workflow.com/sdk/workflow"
)

type Order struct {
	ID          string `json:"id"`
	AmountCents *int   `json:"amount_cents,omitempty"`
	Amount      *int   `json:"amount,omitempty"` // the old name, in recorded runs
}

type Charge struct {
	OrderID string `json:"order_id"`
	Cents   int    `json:"cents"`
}

type Receipt struct {
	Number string `json:"number"`
	Cents  int    `json:"cents"`
}

var (
	ProcessOrder = dw.Workflow[Order, Receipt]("orders.process")
	checkFraud   = dw.Activity[Charge, bool]("orders.check-fraud")
	charge       = dw.Activity[Charge, string]("orders.charge")
)

func processOrder(ctx workflow.Context, order Order) (Receipt, error) {
	cents := order.AmountCents
	if cents == nil {
		cents = order.Amount
	}
	payment := Charge{OrderID: order.ID, Cents: *cents}

	if workflow.Patched(ctx, "orders.fraud-check") {
		if _, err := workflow.CallActivity(ctx, checkFraud, payment); err != nil {
			return Receipt{}, err
		}
	}
	number, err := workflow.CallActivity(ctx, charge, payment)
	if err != nil {
		return Receipt{}, err
	}
	return Receipt{Number: number, Cents: payment.Cents}, nil
}
```

A pointer shows whether a field was there. A plain `int` would read a missing
field as `0`.

</TabItem>
<TabItem value="php" label="PHP">

```php title="src/ProcessOrderWorkflow.php"
<?php

use DurableWorkflow\Attribute\Workflow;
use DurableWorkflow\Worker\WorkflowContext;

final class ProcessOrderWorkflow
{
    #[Workflow('orders.process')]
    public function run(WorkflowContext $context, array $order): array
    {
        // Recorded runs have the old name, 'amount'.
        $payment = [
            'order_id' => $order['id'],
            'cents' => $order['amount_cents'] ?? $order['amount'],
        ];

        if ($context->patched('orders.fraud-check')) {
            $context->activity('orders.check-fraud', [$payment]);
        }
        $number = $context->activity('orders.charge', [$payment]);

        return ['number' => $number, 'cents' => $payment['cents']];
    }
}
```

</TabItem>
<TabItem value="python" label="Python">

```python title="process_order.py"
from durable_workflow import workflow


@workflow.defn(name="orders.process")
class ProcessOrder:
    def run(self, ctx, order):
        # Recorded runs have the old name, "amount".
        cents = order["amount_cents"] if "amount_cents" in order else order["amount"]
        payment = {"order_id": order["id"], "cents": cents}

        if (yield ctx.patched("orders.fraud-check")):
            yield ctx.schedule_activity("orders.check-fraud", [payment])
        number = yield ctx.schedule_activity("orders.charge", [payment])
        return {"number": number, "cents": cents}
```

</TabItem>
<TabItem value="rust" label="Rust">

```rust title="src/lib.rs"
use durable_workflow::{json, Error, Worker};
use serde::{Deserialize, Serialize};

#[derive(Deserialize)]
struct Order {
    id: String,
    #[serde(alias = "amount")] // the old name, in recorded runs
    amount_cents: i64,
}

#[derive(Serialize)]
struct Receipt {
    number: String,
    cents: i64,
}

pub fn register(worker: &mut Worker) {
    worker.register_typed_workflow("orders.process", |ctx, order: Order| async move {
        let payment = json!([{ "order_id": order.id, "cents": order.amount_cents }]);

        if ctx.patched("orders.fraud-check")? {
            ctx.activity("orders.check-fraud", payment.clone()).await?;
        }
        let number: String = ctx.activity_typed("orders.charge", payment).await?;
        Ok::<_, Error>(Receipt { number, cents: order.amount_cents })
    });
}
```

</TabItem>
<TabItem value="typescript" label="TypeScript">

```ts title="process-order.ts"
import { defineActivity, defineWorkflow } from '@durable-workflow/sdk/workflow';

// Recorded runs have the old name, `amount`.
type Order = { id: string; amount_cents: number } | { id: string; amount: number };
type Payment = { order_id: string; cents: number };

const checkFraud = defineActivity<[payment: Payment], boolean>('orders.check-fraud');
const charge = defineActivity<[payment: Payment], string>('orders.charge');

export const processOrder = defineWorkflow('orders.process', async (ctx, order: Order) => {
  const cents = 'amount_cents' in order ? order.amount_cents : order.amount;
  const payment = { order_id: order.id, cents };

  if (await ctx.patched('orders.fraud-check')) {
    await ctx.activity(checkFraud, payment);
  }
  const number = await ctx.activity(charge, payment);
  return { number, cents };
});
```

</TabItem>
</Tabs>

Don't give the new name a default such as `0`. An old order would then be
processed with an amount of zero, and nothing would report an error.

[Versioning](./versioning.md) has the full reference: changes with several
versions, removing an old branch, and rolling deploys.

## Test it with a recorded run {#test}

Save a run that version 1 completed:

```bash
dw workflow:history-export "$WORKFLOW_ID" "$RUN_ID" --output-file=replay/order-1042.json
```

This test runs the new code against that recording. It needs no Server and
calls no activities.

<Tabs groupId="sdk-language">
<TabItem value="go" label="Go" default>

```go title="process_order_test.go"
package orders

import (
	"os"
	"testing"

	"go.durable-workflow.com/sdk/worker"
)

func TestRecordedOrderStillReplays(t *testing.T) {
	var registry worker.Registry
	if err := worker.RegisterWorkflow(&registry, ProcessOrder, processOrder); err != nil {
		t.Fatal(err)
	}
	export, err := os.ReadFile("replay/order-1042.json")
	if err != nil {
		t.Fatal(err)
	}
	// Compares each step, its arguments and the final result with the recording.
	if err := worker.ReplayExport(t.Context(), &registry, export); err != nil {
		t.Fatal(err)
	}
}
```

</TabItem>
<TabItem value="php" label="PHP">

```php title="tests/ProcessOrderReplayTest.php"
<?php

use DurableWorkflow\Codec\AvroPayloadCodec;
use DurableWorkflow\Worker\Replayer;
use DurableWorkflow\Worker\WorkflowContext;
use PHPUnit\Framework\TestCase;

final class ProcessOrderReplayTest extends TestCase
{
    public function test_a_recorded_order_still_replays(): void
    {
        $export = json_decode(file_get_contents('replay/order-1042.json'), true);
        $codec = new AvroPayloadCodec();

        // Throws NonDeterministicWorkflow when a step differs from the recording.
        $result = (new Replayer($codec))->replay(
            fn (WorkflowContext $context, array $order) => (new ProcessOrderWorkflow())->run($context, $order),
            $export['history_events'],
            $codec->decodeEnvelope($export['payloads']['arguments']['data']),
            'orders',
        );

        // Replay doesn't compare the values, so the test does.
        $this->assertSame(
            ['number' => 'receipt-1', 'cents' => 4200],
            $codec->decodeEnvelope($result->commands[0]['result']),
        );
    }
}
```

</TabItem>
<TabItem value="python" label="Python">

```python title="test_process_order.py"
import json
from pathlib import Path

from durable_workflow import Replayer

from process_order import ProcessOrder


def test_a_recorded_order_still_replays():
    export = json.loads(Path("replay/order-1042.json").read_text())

    # Raises NonDeterministicReplayError when a step differs from the recording.
    outcome = Replayer(workflows=[ProcessOrder]).replay(export)

    # Replay doesn't compare the values, so the test does.
    assert outcome.commands[0].result == {"number": "receipt-1", "cents": 4200}
```

</TabItem>
<TabItem value="rust" label="Rust">

```rust title="tests/replay.rs"
use durable_workflow::testing::{WorkflowEnvironment, WorkflowHistory};
use durable_workflow::{Client, Worker};

#[test]
fn a_recorded_order_still_replays() -> Result<(), Box<dyn std::error::Error>> {
    let mut worker = Worker::new(Client::new("http://localhost:8080")?, "orders");
    orders::register(&mut worker);

    let export = serde_json::from_slice(&std::fs::read("replay/order-1042.json")?)?;
    // Compares each step and the final result with the recording. Contacts no Server.
    let report = WorkflowEnvironment::from_worker(worker).replay(&WorkflowHistory::from_export(export)?)?;
    assert!(report.completed);
    Ok(())
}
```

</TabItem>
<TabItem value="typescript" label="TypeScript">

```ts title="process-order.test.ts"
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { test } from 'node:test';
import { fromEnvelope } from '@durable-workflow/sdk';
import { type HistoryEvent, replay } from '@durable-workflow/sdk/testing';
import { processOrder } from './process-order.ts';

test('a recorded order still replays', async () => {
  const run = JSON.parse(await readFile('replay/order-1042.json', 'utf8'));
  // An export calls the field `type`; replay() reads `event_type`.
  const events: HistoryEvent[] = run.history_events.map((event: { type: string }) => ({
    ...event,
    event_type: event.type,
  }));

  // Compares each step and the final result with the recording.
  const result = await replay(processOrder, events, {
    input: [{ id: '1042', amount: 4200 }],
    decodePayload: (payload) => fromEnvelope(payload),
  });
  assert.equal(result.outcome, 'completed', JSON.stringify(result));
});
```

</TabItem>
</Tabs>

To see it fail, remove the `patched()` check so that the fraud check always
runs. The test then reports that the workflow asked for `orders.check-fraud`
where the recording has `orders.charge`. It also fails if you read only the
new name and default it to `0`.

### What the test catches {#what-replay-catches}

| SDK | A different step | Different activity arguments | A different final result | Accepts an open run |
| --- | --- | --- | --- | --- |
| Go | Yes | Yes | Yes | No |
| PHP | Yes | No | Your test compares it | Yes |
| Python | Yes | No | Your test compares it | Yes |
| Rust | Yes | No | Yes | Yes |
| TypeScript | Yes | No | Yes | Yes |

An open run has no final result to compare, so the test covers only the steps
it has taken. A wrong value that never reaches the final result passes in every
SDK but Go. Check those values in a
[test with fake activities](../testing.md#test-without-a-server) that starts
from the old input.

A recording covers only the path that run took. Keep one for each path your
open runs can be on.

## Use a new workflow type {#new-type}

When the input means something different, or most of the steps change, markers
make the code hard to follow. Register a second workflow, such as
`orders.process.v2`, next to the first one:

1. Deploy workers that register both types.
2. Start new runs with the new type.
3. Remove the old type when none of its runs are open.

## Deploy in this order {#deploy-order}

During a deploy, old and new workers run side by side, and an old worker can
get a run that was started with the new input.

1. Deploy workers that read both the old and the new input.
2. When no old worker is left, start sending the new input.
3. Remove the code for the old input when no open run has it.

A new step behind `patched()` has the same problem: an old worker can't
continue a run that took the new branch.
[Staged patches](../polyglot/staged-patches.md) solve that.

## Continue-as-new and redrive {#continue-as-new-and-redrive}

**[Continue-as-new](./continue-as-new.md)** starts a run with an empty history.
The old version markers are gone, so the new run takes the new branches. Its
input was written by the code that ran before it. Keep reading the old input
until every chain has continued on the new code.

**[Redrive](../failures-and-recovery.md#redrive)** reuses the recorded steps of
a failed run, and needs the same workflow code. After you deploy changed workflow
code, the Server refuses the redrive with
`workflow_definition_unavailable_or_changed`. Redrive failed runs before you
deploy the change. Changing only activity code
doesn't prevent a redrive.

## If a change breaks open runs {#recover}

A run whose history no longer matches the code isn't lost. It stays open with
its input and history unchanged, but makes no progress. To get it moving:

1. Deploy code that can read the run, such as the previous version.
2. [Repair](../failures-and-recovery.md#repair) the run, so the Server tries
   again:

   ```bash
   dw workflow:repair "$WORKFLOW_ID"
   ```

An exception in your workflow code is different: it can fail the run for
good. Neither a repair nor a redrive brings that run back. In Python, for example,
`order["amount_cents"]` raises `KeyError` for an old order. The replay test
catches this too.
