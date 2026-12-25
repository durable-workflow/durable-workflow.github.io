---
sidebar_position: 15
title: Change a Workflow While Runs Are Open
description: Deploy new workflow code without breaking the runs that are already open. What is safe, what needs a version marker, a replay test, and how to remove the old code, in Go, PHP, Python, Rust and TypeScript.
tags:
  - versioning
  - testing
  - deployments
keywords:
  - workflow versioning
  - change workflow input
  - patched
  - getVersion
  - staged patches
  - replay test
---

import Tabs from '@theme/Tabs';
import TabItem from '@theme/TabItem';

# Change a Workflow While Runs Are Open {#versioning}

A run can stay open for months. When a worker continues it, the worker runs your
workflow code again from the start and compares each step with the recorded
history. So new code must take the same steps, in the same order, as the code
that wrote the history. It also has to read the input and results that the old
code wrote, because nothing converts them.

A change can work for every new run and still stop the runs that are open.

A new version of the Server or an SDK matters to these runs too. Read
[Workflows that wait for months](../deployment.md#long-waits).

## What each change needs {#decide}

A step is an activity, a timer, a child workflow or a wait.

| Change | What to do |
| --- | --- |
| Add an input field, or an argument at the end | Give it a default. |
| Rename an input field | [Read both names](#example). |
| Remove an input field | Stop reading it. |
| Remove or reorder positional arguments | Don't. Recorded values would land in the wrong parameter. Leave the old argument in place and ignore it. |
| Change a field's type or unit | Add a field with a new name, and treat it as a rename. |
| Add a field to an activity's result | Read it with a default. |
| Add, remove, reorder or replace a step | [Use `patched()`](#example). |
| Change a step's options, such as a timer's delay, a timeout, a retry policy or a task queue | Just change them. A step that a run has already started keeps its old options. |
| Give a child workflow another workflow ID | Use `patched()`. |
| Change what you pass to an activity | In Go, use `patched()`. In the other SDKs, a run that already passed the step keeps its recorded result. |
| Change what an activity's input or result means | Add an activity with a new name, and choose between the two with `patched()`. |
| Rewrite most of the workflow | [Use a new workflow type](#new-type). |

An activity that waits for its next attempt keeps its old input too, and can run
on a new worker.

## Example: rename a field and add a step {#example}

Version 1 of this workflow took an order with an `amount` and charged it.
Version 2 calls the field `amount_cents`, and checks for fraud before it
charges. An open run has the old name in its input, and may have been charged
already.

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

`patched()` records its answer in the history. It returns true for new runs, and
false for a run that passed this point before the check existed. The answer
stays the same whenever the run is replayed. Use a new change ID, such as
`orders.fraud-check`, for every change.

Don't give the new field name a default such as `0`. An old order would then be
processed with an amount of zero, and nothing would report an error.

## Test the change with a recorded run {#test}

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

        // Throws NonDeterministicWorkflow when a step or its arguments differ from the recording.
        $result = (new Replayer($codec))->replay(
            fn (WorkflowContext $context, array $order) => (new ProcessOrderWorkflow())->run($context, $order),
            $export['history_events'],
            $codec->decodeEnvelope($export['payloads']['arguments']['data']),
            'orders',
        );

        // Replay doesn't compare the final result, so the test does.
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

    # Raises NonDeterministicReplayError when a step or its arguments differ from the recording.
    outcome = Replayer(workflows=[ProcessOrder]).replay(export)

    # Replay doesn't compare the final result, so the test does.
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
    // Compares each step, its arguments and the final result with the recording. Contacts no Server.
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
import { replay } from '@durable-workflow/sdk/testing';
import { processOrder } from './process-order.ts';

test('a recorded order still replays', async () => {
  const run = JSON.parse(await readFile('replay/order-1042.json', 'utf8'));

  // Compares each step, its arguments and the final result with the recording.
  const result = await replay(processOrder, run);
  assert.equal(result.outcome, 'completed', JSON.stringify(result));
});
```

</TabItem>
</Tabs>

To see it fail, remove the `patched()` check so that the fraud check always
runs. The test then reports that the workflow asked for `orders.check-fraud`
where the recording has `orders.charge`.

| SDK | A different step | Different activity arguments | A different final result | Accepts an open run |
| --- | --- | --- | --- | --- |
| Go | Yes | Yes | Yes | No |
| PHP | Yes | Yes | Your test compares it | Yes |
| Python | Yes | Yes | Your test compares it | Yes |
| Rust | Yes | Yes | Yes | Yes |
| TypeScript | Yes | Yes | Yes | Yes |

If the test reports arguments that you changed on purpose, name the activity, or
the signal that your workflow sends to another one. A running worker can compare
the arguments too. Only Go does it by default, and it blocks the run. To get a
warning instead:

| SDK | Accept a change in a test | Warn in a running worker |
| --- | --- | --- |
| Go | `worker.ReplayOptions{AcceptChangedArguments: []string{"orders.charge"}}` | `worker.Config{ChangedArguments: worker.ChangedArgumentsWarn}` |
| PHP | `acceptChangedArguments: ['orders.charge']` | `changedArguments: ChangedArguments::Warn` |
| Python | `Replayer(..., accept_changed_arguments=["orders.charge"])` | `Worker(..., changed_arguments="warn")` |
| Rust | `env.accept_changed_arguments(["orders.charge"])` | `worker.changed_arguments(ChangedArguments::Warn)` |
| TypeScript | `replay(processOrder, run, { acceptChangedArguments: ['orders.charge'] })` | `new Worker({ ..., changedArguments: 'warn' })` |

The worker then logs the step and goes on with the recorded result. Each SDK also
has the values "off" and "block". With "block", the [run stops](#blocked-run)
until the code fits again.

A recording covers only the path that run took. Keep one for each path your
open runs can be on. Before you go back to an older version, test that code with
recordings of the newer one.

## Deploy the change {#deploy-order}

During a deploy, old and new workers run side by side, and either can get any
run. So change the input in this order:

1. Deploy workers that read both the old and the new input.
2. When no old worker is left, start sending the new input.
3. Remove the code for the old input when no open run has it.

A new step has the same problem: an old worker can't continue a run that a new
worker has sent into the new branch. Either stop the old workers before you
start the new ones, or use a staged patch.

### Staged patches {#staged-patches}

With a staged patch, no run takes the new branch until you say so. The Server
allows it only when every running worker of the task queue knows the change.

Set `DW_WORKFLOW_TURN_ENROLLMENT=true` on every Server node first. Only runs that
start after that can take a staged patch.

1. **Name the change ID in the worker's settings,** and keep `patched()` in the
   workflow:

   | SDK | Setting |
   | --- | --- |
   | Go | `worker.Config{SupportedPatchIDs: []string{"orders.fraud-check"}}` |
   | PHP | `Worker::create($client, 'orders', supportedPatchIds: ['orders.fraud-check'])` |
   | Python | `Worker(client, task_queue="orders", supported_patch_ids=["orders.fraud-check"])` |
   | Rust | `Worker::new(client, "orders").supported_patch_ids(&["orders.fraud-check"])?` |
   | TypeScript | `new Worker({ taskQueue: 'orders', supportedPatchIds: ['orders.fraud-check'] })` |

2. **Register the change** for the task queue, with an operator token:

   ```bash
   curl -fsS -X POST "$DURABLE_WORKFLOW_SERVER_URL/api/task-queues/orders/staged-workflow-patches" \
     -H "Authorization: Bearer $DW_OPERATOR_TOKEN" \
     -H "X-Namespace: default" \
     -H "X-Durable-Workflow-Control-Plane-Version: 2" \
     -H "Content-Type: application/json" \
     -d '{"change_id": "orders.fraud-check"}'
   ```

3. **Deploy the new workers.** A `GET` on the same address shows the change as
   `unready` until every workflow worker of the queue names it. Then it shows
   `inactive`. All runs still take the old branch.
4. **Activate it:** send the same `POST` to
   `.../staged-workflow-patches/activate`. From now on, a run that reaches the
   change for the first time takes the new branch. You can't undo this.

If you go back to workers that don't know the change, new decisions take the old
branch again. Runs that already have a decision wait for a worker that knows it,
so keep one running until they finish.

## Remove the old branch {#check-version-usage}

First check that no open run needs it:

```bash
dw workflow:version-usage orders.process orders.fraud-check --min-version=1
```

The old branch can go when **legacy** and **unknown** are both zero. Unknown are
the runs without a recorded answer: they passed the change before it existed, or
haven't reached it yet.

| Where | How |
| --- | --- |
| Waterline | The **Version usage** page. |
| CLI | `dw workflow:version-usage <workflow-type> <change-id> --min-version=N`, with `--state`, `--limit`, `--namespace` and `--json`. |
| Server API | `GET /api/workflow-version-usage` |
| Go | `c.WorkflowVersionUsage(ctx, client.VersionUsageOptions{WorkflowType: "orders.process", ChangeID: "orders.fraud-check", MinVersion: 1})` |
| PHP | `$client->workflowVersionUsage('orders.process', 'orders.fraud-check', 1)` |
| Python | `await client.workflow_version_usage("orders.process", "orders.fraud-check", 1)` |
| Rust | `client.workflow_version_usage(VersionUsageOptions::new("orders.process", "orders.fraud-check", 1)).await?` |
| TypeScript | No client method; use the CLI or the Server API. |

### Replace `patched()` {#deprecate-patch}

Delete the old branch, and put `deprecatePatch()` where `patched()` was. It lets
the runs replay that have the answer in their history. You can remove it when
none of those runs is open, and leave it in place until then.

| SDK | Call |
| --- | --- |
| Go | `workflow.DeprecatePatch(ctx, "orders.fraud-check")` |
| PHP | `$context->deprecatePatch('orders.fraud-check');` |
| Python | `yield ctx.deprecate_patch("orders.fraud-check")` |
| Rust | `ctx.deprecate_patch("orders.fraud-check")?;` |
| TypeScript | `await ctx.deprecatePatch('orders.fraud-check');` |

For a staged patch, keep the change ID in the worker's settings as long as
`deprecatePatch()` is there.

### A change with several versions {#get-version}

When you change the same place again, `getVersion()` takes the oldest and the
newest version your code supports, and returns the one to run. New runs get the
newest. Runs that passed this point before the first change get `-1`.

| SDK | Call |
| --- | --- |
| Go | `version, err := workflow.GetVersion(ctx, "orders.pricing", workflow.DefaultVersion, 2)` |
| PHP | `$version = $context->getVersion('orders.pricing', -1, 2);` |
| Python | `version = yield ctx.get_version("orders.pricing", -1, 2)` |
| Rust | `let version = ctx.get_version("orders.pricing", -1, 2)?;` |
| TypeScript | `const version = await ctx.getVersion('orders.pricing', DEFAULT_VERSION, 2);` |

Keep a branch for every version between the two. To drop the oldest one, raise
the minimum after the same check, with `--min-version` set to the new minimum.

## Use a new workflow type {#new-type}

When most of the steps change, version markers make the code hard to follow.
Register a second workflow, such as `orders.process.v2`, next to the first one:

1. Deploy workers that register both types.
2. Start new runs with the new type.
3. Remove the old type when none of its runs are open.

A workflow that uses [continue-as-new](./continue-as-new.md) begins again with an
empty history. The new run has no version markers and takes the new branches, but
its input comes from the old code. Keep reading the old input until every
workflow has continued on the new code.

## When a run can't follow the new code {#blocked-run}

The run stops and stays open, with its history unchanged. Waterline shows "Replay
blocked". There and with `dw workflow:describe <workflow-id>` you see the place in the
code and when the next try is.

**What to do:** deploy code that can replay the run. That's the old code, or the
new code with a `patched()` call. The run then goes on by itself: the Server tries
it again and again, at most five minutes apart, and within about a minute after a
new worker has started. To try a run at once, use
`dw workflow:repair <workflow-id>`.

A signal that arrived while the run was blocked isn't lost. If the run waits with
a time limit, the signal counts if it arrived before the limit.

An exception in your workflow code is different, because it can end the run as
failed. In Python, for example, `order["amount_cents"]` raises `KeyError` for an
old order. The replay test catches this too. To run a failed run again from its
last good step, see [Redrive](../failures-and-recovery.md#redrive). It needs the
same workflow code, so do it before you deploy a change.
