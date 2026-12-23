---
sidebar_position: 9
title: Testing
description: Test workflows without a Server, with a development Server, and by replaying recorded runs before you deploy, in Go, PHP, Python, Rust and TypeScript.
tags:
  - testing
  - replay
  - operations
keywords:
  - workflow testing
  - replay testing
  - history export
  - development server
  - nondeterminism
---

import Tabs from '@theme/Tabs';
import TabItem from '@theme/TabItem';

# Testing {#testing}

There are three kinds of tests, and each finds other mistakes:

1. **[Without a Server.](#test-without-a-server)** Check the branches and the
   result of a workflow in milliseconds, with fakes for its activities.
2. **[With a development Server.](#test-against-a-development-server)** Run your
   real worker, for what the first kind can't do.
3. **[Replay.](#replay-before-deployment)** Before you deploy changed workflow
   code, check that the runs that are open can go on with it.

## Test without a Server {#test-without-a-server}

Each example tests the same workflow. It charges an order with the activity
`orders.charge` and returns the receipt.

<Tabs groupId="sdk-language">
<TabItem value="go" label="Go" default>

```go
package orders

import (
	"context"
	"testing"
	"time"

	dw "go.durable-workflow.com/sdk"
	"go.durable-workflow.com/sdk/worker"
	"go.durable-workflow.com/sdk/workflow"
)

type Order struct {
	ID     string
	Amount int
}

var (
	ChargeOrder = dw.Workflow[Order, string]("orders.charge-order")
	Charge      = dw.Activity[Order, string]("orders.charge")
)

func chargeOrder(ctx workflow.Context, order Order) (string, error) {
	return workflow.CallActivity(ctx, Charge, order)
}

func TestChargeOrder(t *testing.T) {
	var registry worker.Registry
	if err := worker.RegisterWorkflow(&registry, ChargeOrder, chargeOrder); err != nil {
		t.Fatal(err)
	}
	fakeCharge := func(_ context.Context, order Order) (string, error) {
		return "receipt-" + order.ID, nil
	}
	if err := worker.RegisterActivity(&registry, Charge, fakeCharge); err != nil {
		t.Fatal(err)
	}
	start := time.Date(2026, 12, 1, 9, 0, 0, 0, time.UTC)
	run, err := worker.RunWorkflowInProcess(t.Context(), &registry, ChargeOrder, Order{ID: "1042", Amount: 4200}, start)
	if err != nil {
		t.Fatal(err)
	}
	if run.Result != "receipt-1042" {
		t.Fatalf("result = %q", run.Result)
	}
	if err := worker.ReplayExport(t.Context(), &registry, run.History); err != nil {
		t.Fatal(err)
	}
}
```

The test has its own clock, so a timer of a day takes no time. Say in the call what
happens and when: with
`worker.InProcessSignal(Approve, Approval{By: "ada"}, time.Hour)` as the last
argument, the signal arrives after an hour of the workflow's time.
`worker.InProcessCancellation` cancels the run, and `worker.InProcessChild` gives
the result of a child. If nothing ends a wait, the error says what the workflow
waits for.

The last lines replay the run, which finds code that
[can't be replayed](./polyglot/go.md#replay-safe-code). Give each parallel test its
own `Registry`. All options are in the
[Go documentation](https://go.durable-workflow.com/sdk/worker/#RunWorkflowInProcess).

</TabItem>
<TabItem value="php" label="PHP">

```php
<?php

use DurableWorkflow\Attribute\Activity;
use DurableWorkflow\Attribute\Workflow;
use DurableWorkflow\Client;
use DurableWorkflow\Testing\InMemoryTransport;
use DurableWorkflow\Testing\WorkerTestHarness;
use DurableWorkflow\Worker;
use DurableWorkflow\Worker\ActivityContext;
use DurableWorkflow\Worker\WorkflowContext;
use PHPUnit\Framework\TestCase;

final class ChargeOrder
{
    #[Workflow('orders.charge-order')]
    public function run(WorkflowContext $context, string $orderId, int $amount): string
    {
        return $context->activity('orders.charge', [$orderId, $amount]);
    }
}

final class PaymentActivities
{
    #[Activity('orders.charge')]
    public function charge(ActivityContext $context, string $orderId, int $amount): string
    {
        return "receipt-{$orderId}";
    }
}

final class ChargeOrderTest extends TestCase
{
    public function testChargesTheOrder(): void
    {
        $client = new Client('http://test', transport: new InMemoryTransport());
        $harness = new WorkerTestHarness(
            Worker::create($client, 'orders')->register(ChargeOrder::class, PaymentActivities::class),
        );

        $harness->assertWorkflowEmits('orders.charge-order', 'schedule_activity', ['1042', 4200]);
        self::assertSame('receipt-1042', $harness->runActivity('orders.charge', ['1042', 4200]));
    }
}
```

`assertWorkflowEmits()` checks the next step that the workflow takes. To check a
later step, pass the history up to there to `runWorkflow()`. `runActivity()`,
`runQuery()` and `runUpdate()` call those methods directly. To test the code that
starts workflows and sends signals, use `WorkflowClientFake`. See
[Testing](https://php.durable-workflow.com/build/testing/) in the PHP
documentation.

</TabItem>
<TabItem value="python" label="Python">

```python
from durable_workflow import workflow
from durable_workflow.testing import WorkflowEnvironment


@workflow.defn(name="orders.charge-order")
class ChargeOrder:
    def run(self, ctx, order_id, amount):
        return (yield ctx.schedule_activity("orders.charge", [order_id, amount]))


def test_charge_order():
    env = WorkflowEnvironment()
    env.register_activity("orders.charge", lambda order_id, amount: "receipt-" + order_id)
    assert env.execute_workflow(ChargeOrder, "1042", 4200) == "receipt-1042"
```

The test has its own clock, so a timer of a day takes no time. Say before the run
what happens and when: with `env.signal("approve", ["ada"], after=3600)`, the
signal arrives after an hour of the workflow's time. `env.cancel(after=60)`
cancels the run, and `env.register_child_workflow_result` sets the result of a
child. If nothing ends a wait, the error says what the workflow waits for. See
[Testing](https://python.durable-workflow.com/guides/testing/#without-a-server) in the Python SDK documentation.

</TabItem>
<TabItem value="rust" label="Rust">

```rust
use durable_workflow::{Result, json, testing::{WorkflowEnvironment, WorkflowHistory}};

#[tokio::test]
async fn charges_the_order() -> Result<()> {
    let mut env = WorkflowEnvironment::new()?;
    env.register_workflow("orders.charge-order", |ctx, input| async move {
        ctx.activity("orders.charge", input).await
    });
    env.mock_activity("orders.charge", |_, input| async move {
        Ok(json!(format!("receipt-{}", input[0].as_str().unwrap_or_default())))
    });

    assert_eq!(env.run_workflow("orders.charge-order", json!(["1042", 4200])).await?, json!("receipt-1042"));

    let history = WorkflowHistory::from_export(env.last_history().unwrap().export())?;
    assert!(env.replay(&history)?.completed);
    Ok(())
}
```

The test has its own clock, so a timer of a day takes no time. Say before the run
what happens and when: with
`env.signal_after(Duration::from_secs(3600), "approve", json!(["ada"]))?`, the
signal arrives after an hour of the workflow's time. `env.cancel_after` cancels
the run, and `env.mock_child_workflow` gives the result of a child. If nothing ends
a wait, the error says what the workflow waits for. The last lines of the example
replay the run, which finds code that
[can't be replayed](./polyglot/rust.md#rust-determinism-rules).

`WorkflowEnvironment::from_worker(worker)` takes over the workflows and activities
of your worker. See
[Testing](https://rust.durable-workflow.com/durable_workflow/guide/testing/index.html)
in the Rust documentation.

</TabItem>
<TabItem value="typescript" label="TypeScript">

```ts title="charge-order.test.ts"
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { WorkflowTestEnvironment } from '@durable-workflow/sdk/testing';
import { defineActivity, defineWorkflow } from '@durable-workflow/sdk/workflow';

const charge = defineActivity<[orderId: string, amount: number], string>('orders.charge');
const chargeOrder = defineWorkflow('orders.charge-order', async (ctx, orderId: string, amount: number) => ctx.activity(charge, orderId, amount));

test('charges the order', async () => {
  const env = new WorkflowTestEnvironment();
  env.mockActivity(charge, (_ctx, orderId) => `receipt-${orderId}`);
  const handle = await env.start(chargeOrder, { args: ['1042', 4200] });
  assert.equal(await handle.result(), 'receipt-1042');
});
```

`WorkflowTestEnvironment` runs a workflow and its child workflows in one process
and skips timer and retry delays. The handle sends signals, queries, updates and
cancellations. An activity without an implementation or a mock fails the test. See
[`WorkflowTestEnvironment`](https://typescript.durable-workflow.com/api/sdk/testing/WorkflowTestEnvironment/) in the
TypeScript API reference.

</TabItem>
</Tabs>

## Test with a development Server {#test-against-a-development-server}

Some things need a Server: queries, updates, the time limits of activities, worker
sessions, the cancellation of a scope, and workers in different languages that work
together.

`dw server:start-dev` starts one without Docker. Start it once for all tests, point
your client and your worker at it, and stop it at the end:

```bash
dw server:start-dev --port=0 --data-dir="$(mktemp -d)"
```

With `--port=0` it takes a free port and prints the address. The token is
`dev-token`. With a new data directory each time, the tests don't see older runs.
[All options](./polyglot/cli.mdx#server-start-dev)

In Go, the module `workflowtest` does this for you and starts a Server for each
test. The Go guide has [a complete test](./polyglot/go.md#testing).

## Replay before deployment or rollback {#replay-before-deployment}

Replay runs your new workflow code against the recorded history of a run. No
activity runs. If the code takes another step than the recorded one, the test
fails and names the step. In production, that run would stop at this step until you
deploy code that fits. How you change code without this is under
[Versioning](./features/versioning.md).

### Collect histories {#collect-histories}

Export runs from your Server:

```bash
dw workflow:history-export "$WORKFLOW_ID" "$RUN_ID" --output-file="replay/$RUN_ID.json"
```

Choose runs that went different ways: with a retry, a signal, a time limit that
passed. Replay checks only the steps that these runs took. Keep the files with your
tests, and run the replay in CI. Before you roll back, replay runs of the new code
with the old code too.

- The Go SDK replays only closed runs.
- A run whose history [retention](./retention.md#export-before-pruning) has
  deleted can't be replayed. Its export says `history_complete: false`.
- If an activity failed with a list of causes, the run needs
  [another export format](./failures-and-recovery.md#cause-chain-export).
- If you keep large payloads in [external storage](./features/external-payload-storage.md),
  the replay needs access to them.

### Replay with each SDK {#service-sdk-replay}

<Tabs groupId="sdk-language">
<TabItem value="go" label="Go" default>

```go
package orders

import (
	"os"
	"testing"

	"go.durable-workflow.com/sdk/worker"
)

func TestReplayRecordedRuns(t *testing.T) {
	var registry worker.Registry
	if err := worker.RegisterWorkflow(&registry, ChargeOrder, chargeOrder); err != nil {
		t.Fatal(err)
	}
	if err := worker.ReplayDirectory(t.Context(), &registry, os.DirFS("replay")); err != nil {
		t.Fatal(err)
	}
}
```

`worker.ReplayDirectory` replays every file in the directory. If a step differs, the
error is a `*worker.ShapeMismatch` with the recorded step, the new step and the line
in your code. For a run that continued as new, use
[`worker.ReplayContinuation`](https://go.durable-workflow.com/sdk/worker/#ReplayContinuation).

</TabItem>
<TabItem value="php" label="PHP">

```php
<?php

use DurableWorkflow\Codec\AvroPayloadCodec;
use DurableWorkflow\Exception\NonDeterministicWorkflow;
use DurableWorkflow\Worker;
use DurableWorkflow\Worker\Replayer;
use DurableWorkflow\Worker\ReplayResult;

function replayRecordedRun(Worker $worker, string $exportPath): ReplayResult
{
    $export = json_decode(file_get_contents($exportPath), true);
    $codec = new AvroPayloadCodec();

    try {
        return (new Replayer($codec))->replay(
            $worker->registeredHandler('workflow', 'orders.charge-order'),
            $export['history_events'],
            $codec->decodeEnvelope($export['payloads']['arguments']['data']),
            $worker->taskQueue,
        );
    } catch (NonDeterministicWorkflow $divergence) {
        throw new RuntimeException('Replay diverged: '.$divergence->getMessage(), previous: $divergence);
    }
}
```

Use the payload codec of your application. If a step differs, you get a
`NonDeterministicWorkflow`, and its `workflowSource()` names the file and the line.
`Replayer::replayPortableHistory()` takes the export of
`Client::exportPortableWorkflowHistory()` and also checks that it is unchanged. See
[Testing](https://php.durable-workflow.com/build/testing/) in the PHP
documentation.

</TabItem>
<TabItem value="python" label="Python">

```python
import json
from pathlib import Path

from durable_workflow import Replayer


def test_replay_recorded_runs():
    replayer = Replayer(workflows=[ChargeOrder])
    for path in sorted(Path("replay").glob("*.json")):
        replayer.replay(json.loads(path.read_text()))
```

If a step differs, you get a `NonDeterministicReplayError`. `verify_replay()` returns
a report instead, with the function, the file and the line. See
[Replay testing against production history](https://python.durable-workflow.com/guides/testing/#replay-a-recorded-run)
in the Python SDK documentation.

</TabItem>
<TabItem value="rust" label="Rust">

```rust
use durable_workflow::testing::{WorkflowEnvironment, WorkflowHistory};

pub fn replay_recorded_run(env: &WorkflowEnvironment, path: &str) -> Result<(), Box<dyn std::error::Error>> {
    let export = serde_json::from_slice(&std::fs::read(path)?)?;
    let history = WorkflowHistory::from_export(export)?;
    let report = env.replay(&history)?;
    assert!(report.completed);
    Ok(())
}
```

If a step differs, you get an `Error::NonDeterministicReplay` with the step, what was
recorded and what your code does now. For the export of a run that is still open,
`report.completed` is `false`, so leave out that line. See
[Testing](https://rust.durable-workflow.com/durable_workflow/guide/testing/index.html)
in the Rust documentation.

</TabItem>
<TabItem value="typescript" label="TypeScript">

```ts title="replay-charge-order.ts"
import { readFile } from 'node:fs/promises';
import { replay } from '@durable-workflow/sdk/testing';
import { defineActivity, defineWorkflow } from '@durable-workflow/sdk/workflow';

const charge = defineActivity<[orderId: string, amount: number], string>('orders.charge', {
  startToCloseTimeout: 30,
});

export const chargeOrder = defineWorkflow('orders.charge-order', async (ctx, orderId: string, amount: number) => {
  return await ctx.activity(charge, orderId, amount);
});

const run = JSON.parse(await readFile('replay/order-1042.json', 'utf8'));
const result = await replay(chargeOrder, run);
if (result.outcome === 'nondeterminism') {
  throw new Error(result.nondeterminism.message);
}
```

If a step differs, `outcome` is `nondeterminism`, and the message names the recorded
step. `replay()` also takes what `WorkflowHandle.history()` returns. See
[`replay()`](https://typescript.durable-workflow.com/api/sdk/testing/) in the TypeScript API reference.

</TabItem>
</Tabs>

## Keep tests with delays fast {#keeping-delay-tests-fast}

Without a Server, timers and the pauses between retries take no time. A development
Server really waits, and always whole seconds: 100 ms become one second. So make
the delay an input or a setting of your workflow, and keep it short in the test.
Changing the clock in your test process doesn't change the clock of the Server.

## See also {#see-also}

- [Failures and Recovery](./failures-and-recovery.md)
- [Versioning](./features/versioning.md)
- [Deploy workers and Servers without stopping](./polyglot/worker-build-id-rollout.md)
