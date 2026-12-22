---
sidebar_position: 1
title: Signals
description: Send a signal to a running workflow on the Durable Workflow Server, and declare, wait for and handle it in Go, PHP, Python, Rust and TypeScript workflow code.
tags:
  - commands
  - signals
  - human-in-the-loop
keywords:
  - workflow signals
  - signal command
  - human in the loop workflow
---

import Tabs from '@theme/Tabs';
import TabItem from '@theme/TabItem';

# Signals {#signals}

A signal delivers a named input to a running workflow. The caller gets an
answer as soon as the Server has recorded the signal; it does not wait for
workflow code to act on it. Use signals for external events, such as an
approval, a cancelled order or a finished external job. Use an
[update](./updates.md) when the caller needs a result, and a
[message stream](./message-streams.md) for a repeated, ordered series of
inputs.

## What the Server records and refuses {#what-the-server-records-and-refuses}

A signal is `POST /api/workflows/{workflowId}/signal/{signalName}` on the
[control plane](../polyglot/server-api-reference.md#workflow-commands). It
addresses the workflow's current run. The run-targeted form,
`/api/workflows/{workflowId}/runs/{runId}/signal/{signalName}`, is admitted
only while that run is current.

When the Server accepts a signal, it records, in one transaction:

- a signal command with its arguments, its command sequence and the
  authenticated principal;
- a signal record with status `received`;
- a `SignalReceived` event in the run's history.

The response has `outcome: "signal_received"` and the `command_id`. This
confirms that the signal is durable. It does not confirm that workflow code has
processed it.

The Server refuses a signal when:

| Refusal | Status and `reason` |
| --- | --- |
| No workflow with that ID exists in the namespace. | `404`, `instance_not_found` |
| The request names a run that is no longer current. | `409`, `historical_run_command_rejected` |
| The current run has closed. | `409`, `run_not_active` |
| The run's recorded contract does not declare the signal name. | `404`, `unknown_signal` |
| The arguments do not match the signal's declared parameters. | `422`, `invalid_signal_arguments`, with `validation_errors` |
| The run already holds `pending_signal_count` unapplied signals, or the arguments are larger than `payload_size`. | `409`, `structural_limit_exceeded`; see [structural limits](../constraints/structural-limits.md#pending-signals-and-updates) |
| The name is `__durable_workflow_message_stream`, which the [message stream](./message-streams.md) transport uses. | `422`, `runtime_reserved_signal` |
| The name is empty, longer than 255 bytes or contains a control character. | `422`, with the failing field |
| The `request_id` already names a different command. | `409`, `request_id_conflict`; see [command keys](#retry-with-the-same-command-key) |

A refused signal adds no history event. The closed-run, unknown-signal and
invalid-argument refusals are kept as rejected commands, with `outcome` set to
`rejected_not_active`, `rejected_unknown_signal` or
`rejected_invalid_arguments`. A limit refusal is kept as a rejected command
with the reason `structural_limit_exceeded`.

A worker declares the signal names of each workflow type when it registers.
The Server records that contract in the run's `WorkflowStarted` event, so a run
keeps the declarations it started with. A run that started before any worker
declared its contract admits every signal name.

## Declare, wait for and send a signal {#declare-wait-for-and-send-a-signal}

Each example declares an `approve` signal on the `orders.approval` workflow,
waits for it in workflow code, and sends it from a client with a request ID.

<Tabs groupId="sdk-language">
<TabItem value="go" label="Go" default>

```go
package orders

import (
	"context"

	dw "go.durable-workflow.com/sdk"
	"go.durable-workflow.com/sdk/client"
	"go.durable-workflow.com/sdk/worker"
	"go.durable-workflow.com/sdk/workflow"
)

type Order struct{ ID string }

type Approval struct{ By string }

var (
	ApproveOrder = dw.Workflow[Order, string]("orders.approval")
	Approve      = dw.Signal[Approval]("approve")
)

func Register(registry *worker.Registry) error {
	err := worker.RegisterWorkflow(registry, ApproveOrder, func(ctx workflow.Context, order Order) (string, error) {
		approval, err := workflow.AwaitSignal(ctx, Approve)
		if err != nil {
			return "", err
		}
		return order.ID + " approved by " + approval.By, nil
	})
	if err != nil {
		return err
	}
	// Declares the signal, so the Server admits it for this workflow type.
	return worker.RegisterSignal(registry, ApproveOrder, Approve, func(workflow.Context, Approval) error { return nil })
}

func SendApproval(ctx context.Context, sdk *client.Client) (client.SignalReceipt, error) {
	handle, err := client.SelectWorkflow[string](ctx, sdk, "order-1042")
	if err != nil {
		return client.SignalReceipt{}, err
	}
	return client.SignalWithRequestID(ctx, handle, Approve, Approval{By: "Ada"}, "approve-order-1042")
}
```

`workflow.AwaitSignal` returns the next input of the signal, including one that
arrived earlier. A signal's input is a struct. `client.Signal` sends a signal
without a request ID, and `client.PrepareSignal` saves a keyed signal so that
another process can retry it. See [Signals](../polyglot/go.md#signals) in the Go
SDK guide.

</TabItem>
<TabItem value="php" label="PHP">

```php
<?php

use DurableWorkflow\Attribute\Signal;
use DurableWorkflow\Attribute\Workflow;
use DurableWorkflow\Client;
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
        [$approvedBy] = $context->signals('approve')[0];

        return "{$orderId} approved by {$approvedBy}";
    }

    // Declares the signal and its argument for the Server. It is never called.
    #[Signal('approve')]
    public function approve(string $approvedBy): void
    {
    }
}

$client = new Client(
    baseUri: getenv('DURABLE_WORKFLOW_SERVER_URL'),
    token: getenv('DURABLE_WORKFLOW_AUTH_TOKEN'),
);

$receipt = $client->signalWorkflow(
    'order-1042',
    'approve',
    ['Ada'],
    requestId: 'approve-order-1042',
);
```

A `#[Signal]` method declares the signal's name and parameters. Workflow code
reads the arguments of the signals the run has applied with
`$context->signals()`, in arrival order. `Worker::declareSignal()` declares a
signal for a workflow registered with `registerWorkflow()`. See
[Lifecycle, updates, schedules, and visibility](../polyglot/php.md#lifecycle-updates-schedules-and-visibility)
in the PHP SDK guide.

</TabItem>
<TabItem value="python" label="Python">

```python
from durable_workflow import Client, workflow


@workflow.defn(name="orders.approval")
class OrderApproval:
    def __init__(self) -> None:
        self.approved_by: str | None = None

    @workflow.signal("approve")
    def approve(self, approved_by: str) -> None:
        self.approved_by = approved_by

    def run(self, ctx: workflow.WorkflowContext, order_id: str):
        yield ctx.wait_condition(lambda: self.approved_by is not None, key="order-approved")
        return f"{order_id} approved by {self.approved_by}"


async def send_approval(client: Client) -> None:
    receipt = await client.signal_workflow(
        "order-1042", "approve", args=["Ada"], request_id="approve-order-1042",
    )
    print(receipt["outcome"])
```

A `@workflow.signal` method runs on every replay, in history order, and changes
the workflow's in-memory state. It must be synchronous and must not schedule
durable work. `handle.signal()` sends the same request from a workflow handle.
See [Signals, Queries, and Updates](../polyglot/python.md#signals-queries-and-updates)
in the Python SDK guide.

</TabItem>
<TabItem value="rust" label="Rust">

```rust
use durable_workflow::{json, Client, Worker};

fn register(worker: &mut Worker) -> durable_workflow::Result<()> {
    worker.register_workflow("orders.approval", |ctx, input| async move {
        let order_id = input[0].as_str().unwrap_or_default().to_owned();
        // Returns the next "approve" signal, including one sent before this call.
        let approval = ctx.next_signal("approve").await?;
        let approved_by = approval[0].as_str().unwrap_or_default().to_owned();
        Ok(json!(format!("{order_id} approved by {approved_by}")))
    });
    // Declares the signal, so the Server admits it for this workflow type.
    worker.declare_workflow_signals("orders.approval", &["approve"])
}

async fn send_approval(client: &Client) -> durable_workflow::Result<()> {
    let receipt = client
        .signal_workflow_with_request_id("order-1042", "approve", ["Ada"], "approve-order-1042")
        .await?;
    println!("{}", receipt["outcome"]);
    Ok(())
}
```

`ctx.next_signal()` returns each signal of a name once, in arrival order.
`ctx.wait_signal()` waits only for a signal sent after the wait opens, and
`ctx.signals()` returns every signal of a name for a `wait_condition!`
predicate. See [Read signals in arrival order](../polyglot/rust.md#next-signal)
in the Rust SDK guide.

</TabItem>
<TabItem value="typescript" label="TypeScript">

```ts title="signals.ts"
import { Client } from '@durable-workflow/sdk/client';
import { defineSignal, defineWorkflow } from '@durable-workflow/sdk/workflow';

export const approve = defineSignal<[approvedBy: string]>('approve');

export const orderApproval = defineWorkflow(
  'orders.approval',
  async (ctx, orderId: string) => {
    const [approvedBy] = await ctx.waitForSignal(approve);
    return `${orderId} approved by ${approvedBy}`;
  },
  { signals: [approve] },
);

const client = new Client({
  endpoint: process.env.DURABLE_WORKFLOW_SERVER_URL ?? 'http://localhost:8080',
  token: process.env.DURABLE_WORKFLOW_AUTH_TOKEN,
});
await client.handle<string>('order-1042').signal(approve, 'Ada');
```

`ctx.setSignalHandler()` handles each signal of a name that arrives outside a
`waitForSignal()` wait. `handle.signal()` sends a random request ID, and
`handle.signalWithOptions()` takes your own, so a retry with the same key
records the signal once. See [Signals](../polyglot/typescript.md#signals)
in the TypeScript SDK guide.

</TabItem>
</Tabs>

If a wait has a deadline, keep a worker running: a signal that arrives in time
can still lose. See [Signal + Timer](./signal+timer.md).

## Signal support by SDK {#signal-support-by-sdk}

| Operation | Go | PHP | Python | Rust | TypeScript |
| --- | --- | --- | --- | --- | --- |
| Declare a signal | `worker.RegisterSignal` | `#[Signal]`, `declareSignal()` | `@workflow.signal` | `declare_workflow_signals` | `signals` in `defineWorkflow` |
| Wait in workflow code | `AwaitSignal`, `AwaitCondition` | `waitCondition()` over `signals()` | `wait_condition()` | `next_signal`, `wait_signal`, `wait_condition!` | `waitForSignal()`, `condition()` |
| Handler that changes state | For `AwaitCondition` waits | No; code reads `signals()` | `@workflow.signal` | No; code reads `signals()` | `setSignalHandler()` |
| Send with a request ID | Yes | Yes | Yes | Yes | Yes |
| [Signal-with-start](#signal-with-start) | Yes | Yes | Yes | Yes | Yes |
| [Signal another workflow](#signal-another-workflow) | Yes | Yes | Yes | Yes | Yes |

## Delivery, closure and continue-as-new {#acceptance-and-closure}

The Server keeps an accepted signal until workflow code takes it. A signal that
arrives while the workflow waits for an activity, a timer or a child workflow
stays pending, and the SDK hands it to the next signal wait or handler. Signals
of one run are delivered in the order the Server accepted them.

### When a signal starts a workflow task {#when-a-signal-starts-a-workflow-task}

A signal gets its own workflow task only when the run has no workflow task
ready or running and the signal can move the run forward: the run waits in a
condition wait whose timeout has not fired, waits for that signal by name, or
declares that signal in its workflow contract. Otherwise the signal waits for
the run's next task, for example the one that follows an activity result.
External workers find the exact rules, and the task's resume fields, in
[When a signal creates a workflow task](../polyglot/worker-protocol.md#signal-delivery-tasks).

A run doesn't close on a completion while a signal it received has not had a
delivery turn. The Server keeps the run open and gives the worker a new task
with that signal, and workflow code decides again. A signal still unapplied
when the run closes, for example after a failure, a cancellation or a timeout,
gets status `rejected`, reason `run_closed_before_signal_applied` and a
`SignalRejected` history event. The earlier `signal_received` receipt stays
valid. Use an [update](./updates.md) when the caller needs to know that the
workflow applied the input.

When a run continues as new, the received signals it has not applied move to
the new run in their original order, with their arguments, if they were sent to
the workflow ID and the run declares them. A signal sent to a specific run ID
stays with that run. See [Continue-As-New](./continue-as-new.md).

## Start and signal in one operation {#signal-with-start}

Signal-with-start starts the workflow, or reuses its open run, and records the
signal on that run in one Server transaction. A separate start followed by a
signal leaves a gap in which the run can close and the signal is refused. It
needs Native Server 3.15.0 or later. Go, PHP, Python, Rust and TypeScript
clients provide it; see
[Signal-with-start](../polyglot/workflow-signals.md#signal-with-start) for the
calls, the duplicate and closed-run policies and the refusals.

## Signal another workflow {#signal-another-workflow}

Go, PHP, Python, Rust and TypeScript workflow code can signal another
workflow in its namespace with a workflow command. The sender's history records
the request and its outcome, and replay never sends the signal again. See
[Signal another workflow](../polyglot/workflow-signals.md#signal-another-workflow).

## Namespace boundary {#namespace-boundary}

A signal targets a workflow in the client's namespace. Changing a workflow ID
or task queue does not reach another namespace. Use a
[service operation](../polyglot/service-operations.md) for work published in
another namespace.

## Evolve a signal payload {#evolve-a-signal-payload}

Signal arguments are recorded in history, and replay reads them again with the
current workflow code. Keep code able to read every shape that open runs have
recorded:

- Send one map argument when the payload will grow, and add a field such as
  `schema_version`. A newer sender can add an optional key, and an older reader
  ignores it. Don't use an ignored key for anything that changes authorization
  or business behavior.
- Keep required fields and their meaning stable. Decide whether a missing key
  and an explicit null mean the same thing.
- The Server checks only the declared parameters: their number and outer
  types. It does not validate fields inside a map. Workflow code checks
  those, and can return or record a refusal of its own.
- A run keeps the signal declarations recorded when it started. A worker that
  declares a new top-level parameter does not change what an open run admits.
  Add a key inside the existing map instead, or give the change a new signal
  name.

Arguments use the shared [Avro Value envelope](../polyglot/avro-value-protocol.md),
so a map that a PHP client sends reads the same in a Go, Python, Rust or
TypeScript workflow. An application version field is not a schema registry.
For changes to workflow code itself, see [Versioning](./versioning.md).

## After an uncertain response {#after-an-uncertain-response}

A timeout or a lost response can happen after the Server accepted a signal. A
later `run_not_active` or `instance_not_found` answer describes the later
request, not the original one. Checking the status before sending also leaves a
gap in which the run can close or continue as new.

Keep the original workflow ID, signal name, arguments and request ID while you
investigate. Don't start a replacement workflow only because a retry was
refused.

### Retry with the same command key {#retry-with-the-same-command-key}

A request ID makes the retry itself safe. Choose one key per logical signal,
such as `approve-order-1042`, and save it with your operation record before you
send. After a lost response, send the same signal again with the same key, name,
arguments and target:

- The Server returns the original receipt with `retained: true` and records
  nothing. This also works after the run closed or continued as new, for as
  long as the original command is retained.
- The same key with a different name, arguments or run target is refused with
  `409` and `request_id_conflict`. Nothing is recorded.
- Keys are 1 to 255 Unicode characters, compared exactly. A signal without a
  key is always a new signal.

See [signal and update command keys](../polyglot/server-api-reference.md#command-keys)
for the full contract and each SDK's call. A request ID admits the signal once.
It does not make the activities that the signal triggers run once; give those
their own [idempotency](../constraints/idempotent-vs-deterministic.md).

## Sender identity and authorization {#sender-identity-and-authorization}

The signal routes require an `operator` or `admin` credential. The Server
records the authenticated principal on the signal command, separately from the
arguments. An argument such as `approvedBy` is application data, not proof of
who sent the signal. Enforce your business rule, such as who may approve an
order, in a trusted gateway before it forwards the signal, and derive actor
fields from that gateway's authenticated user. See
[Signal authorization and attribution](../polyglot/namespace-auth-workers.md#signal-authorization-and-attribution).

## Related pages {#related-pages}

- [Signal + Timer](./signal+timer.md) waits for a signal with a deadline.
- [Condition Waits](./condition-waits.md) wait for a predicate over workflow
  state.
- [Debounce and coalesce revisions](./debouncing.md) handles bursts of signals.
- Existing embedded Laravel applications move to these calls with
  [Move a Laravel app to service mode](/docs/laravel-adoption/).
