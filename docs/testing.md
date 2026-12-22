---
sidebar_position: 9
title: Testing
description: Test Durable Workflow code without a Server, against a local development Server, and by replaying exported histories before a deployment, with the test tools of the Go, PHP, Python, Rust and TypeScript SDKs.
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

Test workflow code at three levels:

1. **Without a Server.** Run a workflow in process with fake activities, to
   check its branches and results quickly.
2. **Against a development Server.** Run real workers against a local Server,
   to check what the Server records, accepts and refuses.
3. **By replay.** Replay histories exported from real runs against candidate
   code before you deploy it or roll it back, to prove that the new code makes
   the same decisions for runs that already exist.

Each level catches problems the others miss. An in-process run doesn't
exercise the Server's protocol checks, and replay covers only the paths that
recorded runs actually took.

## Test without a Server {#test-without-a-server}

Each example tests the same workflow, which charges an order through an
`orders.charge` activity and returns the receipt.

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

`worker.RunWorkflowInProcess` runs the workflow through the worker's replay
engine with a virtual clock, so timers complete at once. It supports
successful activities with default options, successful local activities and
sequential timers; any other command returns an error with the history
recorded so far. `run.History` is a history export that `worker.ReplayExport`
accepts. Give each parallel test its own `Registry`. See
[Test workflows in process](https://go.durable-workflow.com/sdk/worker/#RunWorkflowInProcess) in the Go documentation, and run [`workflowcheck`](./polyglot/go.md#workflowcheck) in CI to find
replay-unsafe calls.

</TabItem>
<TabItem value="php" label="PHP">

```php
<?php

use DurableWorkflow\Client;
use DurableWorkflow\Testing\InMemoryTransport;
use DurableWorkflow\Testing\WorkerTestHarness;
use DurableWorkflow\Worker;
use PHPUnit\Framework\TestCase;

final class ChargeOrderWorkflowTest extends TestCase
{
    public function testChargesTheOrder(): void
    {
        $client = new Client('http://durable-workflow.test', transport: new InMemoryTransport());
        $worker = (new Worker($client, 'orders'))
            ->register(ChargeOrderWorkflow::class, PaymentActivities::class);
        $harness = new WorkerTestHarness($worker);

        $harness->assertWorkflowEmits('orders.charge-order', 'schedule_activity', ['1042', 4200]);
        $harness->assertActivityResult('orders.charge', 'receipt-1042', ['1042', 4200]);
    }
}
```

`WorkerTestHarness` runs a registered worker's handlers without polling a
Server. `runWorkflow()` runs one workflow task against the history you pass
and returns the commands it would send; `runActivity()`, `runQuery()` and
`runUpdate()` call those handlers directly, and each has an `assert…`
counterpart. `WorkflowClientFake` records the starts, signals and updates
that application code sends through a client. See the
[PHP testing guide](https://php.durable-workflow.com/build/testing/).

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

`WorkflowEnvironment` drives a workflow to completion in one process. It
resolves activities and child workflows from the results or functions you
register, fires timers and side effects at once, delivers queued signals and
follows continue-as-new. An activity without a registered result raises
`KeyError`, so a missing fixture fails loudly. `env.runs` keeps each run's
history for further assertions. See
[Testing](./polyglot/python.md#testing) in the Python SDK guide.

</TabItem>
<TabItem value="rust" label="Rust">

```rust
use durable_workflow::{Result, json, testing::{WorkflowEnvironment, WorkflowHistory}};

pub async fn test_charge_order() -> Result<()> {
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

`testing::WorkflowEnvironment` runs registered workflows and activities in
the current process, with no Server. `run_activity()` runs one activity
attempt, `mock_activity()` replaces an activity explicitly, and
`run_workflow()` runs a workflow to completion, skipping timer and retry
delays. `from_worker(worker)` reuses an application's registrations. Signals,
children, worker sessions, continue-as-new and cancellation need integration
tests; the environment returns `Error::Testing` for them. See
[Offline tests and replay](./polyglot/rust.md#offline-testing-and-replay) in
the Rust SDK guide.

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
[Test workflows in process](./polyglot/typescript.md#in-process-tests) in the
TypeScript SDK guide.

</TabItem>
</Tabs>

## Test against a development Server {#test-against-a-development-server}

`dw server:start-dev` runs a local Server with a bundled SQLite database and
needs no Docker or separate installation. Start one per test run, point the
SDK's client and worker at it, and stop it afterwards:

```bash
dw server:start-dev --port=0 --data-dir=./workflow-test-data --token-file=./dev.token
```

`--port=0` picks a free port and prints the endpoint. Use a fresh data
directory per run, so tests don't see each other's workflows. See
[`dw server:start-dev`](./polyglot/cli-reference.md#local-development-server)
for its options.

A development Server tests what an in-process run can't: protocol and
capability checks, task leases and retries, timers on the Server's clock,
signals, updates, child workflows, worker sessions, external payload storage
and history export.

In Go, the `workflowtest` module (`go.durable-workflow.com/sdk/workflowtest`
v1.19.16) starts that Server for each test. It downloads and verifies the
pinned CLI 2.39.0 on first use, whose Server is Native Server 3.74.0, and
gives each test a free loopback port, its own data directory and a fresh
token:

```go
package orders

import (
	"testing"

	"go.durable-workflow.com/sdk/client"
	"go.durable-workflow.com/sdk/workflowtest"
)

func TestChargeOrderOnServer(t *testing.T) {
	server := workflowtest.StartDevServer(t)
	sdk, err := client.New(client.Config{Endpoint: server.Endpoint(), Token: server.Token()})
	if err != nil {
		t.Fatal(err)
	}
	_ = sdk // Start a worker and the workflow, then check the result.
}
```

`server.ExportHistory(ctx, workflowID, runID)` returns the run's history
export for `worker.ReplayExport`, and `server.Restart(t)` restarts the Server
in place, with the same address and data. See
[Test with a development server](./polyglot/go.md#testing) in the Go SDK
guide.

## Replay before deployment or rollback {#replay-before-deployment}

Replay runs candidate workflow code against a recorded history, without
running any activity. If the code makes a different decision than the one
recorded, such as calling another activity or calling them in another order,
replay reports nondeterminism at that step. A run in production would fail
its next workflow task in the same way. See
[Workflow Constraints](./constraints/workflow-constraints.md) for the rules
that keep code deterministic, and [Versioning](./features/versioning.md) for
changing code that open runs still replay.

### Collect histories {#collect-histories}

Export representative runs from the Server:

```bash
dw workflow:history-export "$WORKFLOW_ID" "$RUN_ID" --output-file="replay/$RUN_ID.json"
```

`GET /api/workflows/{workflowId}/runs/{runId}/history/export` returns the
same bundle. Pick open and recently closed runs that cover the activity,
retry, signal, update, child workflow, timer and version-marker paths the
candidate may meet, and keep each generation of a run that continued as new.
The Go SDK replays only closed runs.

Use complete histories. The Server marks an export of a pruned run with
`history_complete: false` and `workflow.details_state: pruned`, and such an
export can't be replayed. A run that holds an activity failure cause chain
exports only in the portable history envelope; see
[Export a run with causes](./failures-and-recovery.md#cause-chain-export). An
export keeps external payload references, so replay needs the referenced
objects too; see [Retention and Archive](./retention.md#export-before-pruning).

Run replay in CI with the exact build you will deploy, and without production
credentials. Before a rollback, replay histories that the newer build wrote
against the older build too. A passing replay covers only the recorded paths
and the recorded prefix of an open run, not branches no run has taken yet.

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

`worker.ReplayDirectory` replays every export in a directory,
`worker.ReplayExport` replays one, and `worker.ReplayContinuation` replays a
run that continued as new. A divergence is reported as a
`*worker.ShapeMismatch` with the recorded and authored commands, the history
sequence and the source line. See
[Replay](https://go.durable-workflow.com/sdk/worker/#ReplayDirectory) in the Go documentation.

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

`Replayer::replay()` takes the export's history events, the original input
and the queue. `Replayer::replayPortableHistory()` takes a closed run that
`Client::exportPortableWorkflowHistory()` exported, and also verifies it.
Construct the `Replayer` with the application's payload codec. A divergence throws `NonDeterministicWorkflow`, whose
`workflowSource()` names the authored method, file and line. See the
[PHP testing guide](https://php.durable-workflow.com/build/testing/).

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

`Replayer.replay()` verifies a portable history export and replays it, or
takes raw history events with the original start input. A divergence raises
`NonDeterministicReplayError`. `verify_replay()` returns a report instead,
with the authored function, file and line of a divergence. See
[Replay testing against production history](./polyglot/python.md#replay-testing-against-production-history)
in the Python SDK guide.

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

`WorkflowEnvironment::replay` runs the registered workflow against the
export without calling activities. A divergence returns
`Error::NonDeterministicReplay` with the step's sequence and the expected and
actual commands. An open run's export can report a pending prefix instead of
completion; assert the outcome you expect. See
[Replay an exported run](./polyglot/rust.md#rust-replay-export) in the Rust
SDK guide.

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

`replay()` runs a workflow definition against an exported run, with no Server and
no worker, and returns the steps the code would send next. An `outcome` of
`nondeterminism` names the sequence and recorded event the code no longer
matches. `replay()` also takes the events that `WorkflowHandle.history()`
returns. See
[Replay tests](./polyglot/typescript.md#replay) in the TypeScript SDK guide.

</TabItem>
</Tabs>

## Keeping delay tests fast {#keeping-delay-tests-fast}

Timer delays and retry backoff on the Server use whole seconds, so a
fractional delay doesn't make a test faster: an SDK that accepts 100 ms
rounds it up to one second.

- In-process runners don't wait. Go's virtual clock completes timers at
  once, Python's `WorkflowEnvironment` fires timers immediately, and Rust's
  `WorkflowEnvironment` skips timer and retry delays.
- A development Server waits in real time. Make the delay a workflow input
  or setting, keep it short in integration tests, and keep a separate test of
  the real schedule.
- Keep retry budgets finite. A zero-second backoff in a test exercises the
  retry outcomes without waiting.
- Changing a test process's clock doesn't change the Server's clock.

## See also {#see-also}

- [Failures and Recovery](./failures-and-recovery.md)
- [Versioning](./features/versioning.md)
- [Deploy workers and Servers without stopping](./polyglot/worker-build-id-rollout.md)
