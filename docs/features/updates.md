---
sidebar_position: 3
title: Updates
description: Send an update to a running workflow on the Durable Workflow Server and get its result, with update handlers and validators in Go, PHP, Python, Rust and TypeScript and the Server's acceptance and refusal rules.
tags:
  - commands
  - updates
keywords:
  - workflow update
  - update validator
  - request response workflow
---

import Tabs from '@theme/Tabs';
import TabItem from '@theme/TabItem';
import SdkSupport from '@site/src/components/SdkSupport';

# Updates {#updates}

An update sends a named input to a running workflow and returns a result. The
Server records the update, a worker applies it to the run, and the caller can
wait for the handler's result or read it later. Use an update when the caller
needs to know that the workflow accepted and applied the input, such as adding
an item to an open order. Use a [signal](./signals.md) when a receipt is
enough, and a [query](./queries.md) to read state without changing it.

## What the Server records and refuses {#what-the-server-records-and-refuses}

An update is `POST /api/workflows/{workflowId}/update/{updateName}` on the
[control plane](../polyglot/server-api-reference.md#workflow-commands). It
addresses the current run. The run-targeted form,
`/api/workflows/{workflowId}/runs/{runId}/update/{updateName}`, is admitted only
while that run is current. The body carries:

| Field | Meaning |
| --- | --- |
| `input` | The update's arguments. |
| `request_id` | The [command key](#recover-after-an-uncertain-response). Required when the update has a validator. |
| `wait_for` | `accepted` (the default) answers once the update is recorded. `completed` also waits for the handler's result. |
| `wait_timeout_seconds` | How long a `completed` wait lasts, from 1 to 60 seconds. The default is `DW_V2_UPDATE_WAIT_COMPLETION_TIMEOUT_SECONDS`, 10 seconds. |

An update goes through these stages, each recorded in the run's history:

1. **Accepted.** The Server records the update command, an update record with
   status `accepted` and an `UpdateAccepted` event, in one transaction. The
   response carries the `update_id`.
2. **Applied.** The Server hands the update to a worker with the workflow's next
   task and records `UpdateApplied`. The worker runs the handler.
3. **Completed or failed.** The Server records `UpdateCompleted` with the
   handler's result, or the handler's failure. A failed handler fails only the
   update; the run stays open.

The response has `update_status` `accepted`, `completed`, `failed` or
`rejected`. A completed update answers `200` with `result`. An accepted update,
or a `completed` wait that timed out, answers `202`; read the outcome later
with `GET /api/workflows/{workflowId}/updates/{updateId}`, which takes the same
`wait_for` and `wait_timeout_seconds` query parameters. A failed update answers
`422` with the failure message and its type in `failure_type`.

The Server refuses an update when:

| Refusal | Status, `reason` and `outcome` |
| --- | --- |
| No workflow with that ID exists in the namespace. | `404`, `instance_not_found` |
| The request names a run that is no longer current. | `409`, `historical_run_command_rejected` |
| No worker has finished the run's first workflow task yet, also right after a continue-as-new. Nothing is recorded; send the update again. | `409`, `contract_pending`, with `retryable: true` |
| The current run has closed. | `409`, `run_not_active`, `rejected_not_active` |
| The run's recorded contract does not declare the update name. | `404`, `unknown_update`, `rejected_unknown_update` |
| The arguments don't match the update's declared parameters. | `422`, `invalid_update_arguments`, `rejected_invalid_arguments`, with `validation_errors` |
| The run already holds `pending_update_count` accepted updates, or the arguments are larger than `payload_size`. | `409`, `structural_limit_exceeded`; see [structural limits](../constraints/structural-limits.md#pending-signals-and-updates) |
| The update's validator refused it. | `422`, `update_validator_rejected`, `rejected_invalid_arguments`; see [validators](#validate-updates-before-acceptance) |
| The update has a validator and the request has no `request_id`. | `422`, `update_validation_request_id_required` |
| The `request_id` already names a different command. | `409`, `request_id_conflict` |

A rejected update gets status `rejected` and an `UpdateRejected` event. Replay
ignores that event, the handler never runs, and the workflow isn't woken.

An update accepted while the workflow task that completes the run is running
gets one delivery turn before the run closes, as a signal does. Its handler
runs and the caller gets its result. Updates still accepted but not applied
when a run fails, is cancelled or is terminated close as failed. When a run
continues as new, its accepted updates that the worker hasn't applied move to
the new run in command order.

## Handle and send an update {#handle-and-send-an-update}

Each example adds notes to an open order through an `add-note` update. The
validator refuses an empty note before the Server accepts it, and the client
sends the update with a request ID and waits for the result.

<Tabs groupId="sdk-language">
<TabItem value="go" label="Go" default>

```go
package orders

import (
	"context"
	"errors"
	"strings"

	dw "go.durable-workflow.com/sdk"
	"go.durable-workflow.com/sdk/client"
	"go.durable-workflow.com/sdk/worker"
	"go.durable-workflow.com/sdk/workflow"
)

type Order struct{ ID string }

type Note struct{ Text string }

type notesKey struct{}

var (
	CollectOrder = dw.Workflow[Order, []string]("orders.collect")
	AddNote      = dw.Update[Note, int]("add-note")
	CloseOrder   = dw.Signal[dw.Unit]("close")
)

func Register(registry *worker.Registry) error {
	return errors.Join(
		worker.RegisterWorkflow(registry, CollectOrder, func(ctx workflow.Context, order Order) ([]string, error) {
			notes := &[]string{}
			ctx = workflow.WithValue(ctx, notesKey{}, notes)
			if _, err := workflow.AwaitSignal(ctx, CloseOrder); err != nil {
				return nil, err
			}
			return *notes, nil
		}),
		worker.RegisterSignal(registry, CollectOrder, CloseOrder, nil),
		// Runs at the workflow's durable wait and returns the update's result.
		worker.RegisterUpdate(registry, CollectOrder, AddNote, func(ctx workflow.Context, note Note) (int, error) {
			notes := ctx.Value(notesKey{}).(*[]string)
			*notes = append(*notes, note.Text)
			return len(*notes), nil
		}),
		// Runs before the Server accepts the update. An error refuses it.
		worker.RegisterUpdateValidator(registry, CollectOrder, AddNote, func(_ workflow.ReadOnlyContext, note Note) error {
			if strings.TrimSpace(note.Text) == "" {
				return errors.New("note text is required")
			}
			return nil
		}),
	)
}

func AddGiftNote(ctx context.Context, sdk *client.Client) (int, error) {
	handle, err := client.SelectWorkflow[[]string](ctx, sdk, "order-1042")
	if err != nil {
		return 0, err
	}
	update, err := client.StartUpdate(ctx, handle, AddNote, Note{Text: "gift wrap"},
		client.UpdateOptions{RequestID: "order-1042-gift-note"})
	if err != nil {
		return 0, err
	}
	return update.Result(ctx)
}
```

The update handler gets the workflow's context values and can change them, but
can't start durable operations. `client.StartUpdate` returns once the update is
accepted, and `Result` waits for the outcome. See
[Updates](https://go.durable-workflow.com/sdk/client/#PrepareUpdate) in the Go documentation.

</TabItem>
<TabItem value="php" label="PHP">

```php
<?php

use DurableWorkflow\Attribute\Signal;
use DurableWorkflow\Attribute\Update;
use DurableWorkflow\Attribute\UpdateValidator;
use DurableWorkflow\Attribute\Workflow;
use DurableWorkflow\Client;
use DurableWorkflow\Worker\QueryContext;
use DurableWorkflow\Worker\WorkflowContext;

final class OrderNotesWorkflow
{
    #[Workflow('orders.collect')]
    public function run(WorkflowContext $context, string $orderId): array
    {
        $context->waitCondition(
            static fn (): bool => $context->signals('close') !== [],
            key: 'order-closed',
        );

        // Workflow code reads each accepted update's arguments from history.
        return array_map(static fn (array $arguments): string => $arguments[0], $context->updates('add-note'));
    }

    #[Signal('close')]
    public function close(): void
    {
    }

    // Runs once for a newly accepted update and returns its result.
    #[Update('add-note')]
    public function addNote(QueryContext $context, string $text): array
    {
        return ['note' => trim($text)];
    }

    // Runs before the Server accepts the update. Throwing refuses it.
    #[UpdateValidator('add-note')]
    public function validateAddNote(QueryContext $context, string $text): void
    {
        if (trim($text) === '') {
            throw new \InvalidArgumentException('Note text is required.');
        }
    }
}

$client = new Client(
    baseUri: getenv('DURABLE_WORKFLOW_SERVER_URL'),
    token: getenv('DURABLE_WORKFLOW_AUTH_TOKEN'),
);

$result = $client->updateWorkflow(
    'order-1042',
    'add-note',
    ['gift wrap'],
    requestId: 'order-1042-gift-note',
);
```

The `#[Update]` handler computes the update's result from a `QueryContext`.
Workflow code sees each accepted update's arguments through
`$context->updates()`. `updateWorkflow()` waits for completion by default, and
`updateOutcome()` reads a saved update later. See
[Update validators](https://php.durable-workflow.com/build/messages/#refuse-an-update-before-its-accepted) and
[Read an accepted update later](https://php.durable-workflow.com/build/messages/#apply-a-tracked-update) in
the PHP documentation.

</TabItem>
<TabItem value="python" label="Python">

```python
from durable_workflow import Client, workflow


@workflow.defn(name="orders.collect")
class OrderNotes:
    def __init__(self) -> None:
        self.notes: list[str] = []
        self.closed = False

    @workflow.signal("close")
    def close(self) -> None:
        self.closed = True

    # Changes the replayed state and returns the update's result.
    @workflow.update("add-note")
    def add_note(self, text: str) -> int:
        self.notes.append(text.strip())
        return len(self.notes)

    # Runs before the Server accepts the update. Raising refuses it.
    @add_note.validator
    def validate_add_note(self, text: str) -> None:
        if not text.strip():
            raise ValueError("note text is required")

    def run(self, ctx: workflow.WorkflowContext, order_id: str):
        yield ctx.wait_condition(lambda: self.closed, key="order-closed")
        return self.notes


async def add_gift_note(client: Client) -> int:
    receipt = await client.update_workflow(
        "order-1042",
        "add-note",
        args=["gift wrap"],
        wait_for="completed",
        request_id="order-1042-gift-note",
    )
    return receipt["result"]
```

The `@workflow.update` method changes the workflow instance's state, as a
signal method does, and returns the result. `update_workflow()` waits only for
acceptance unless you pass `wait_for="completed"`. See
[Signals, Queries, and Updates](https://python.durable-workflow.com/guides/messages/)
in the Python SDK documentation.

</TabItem>
<TabItem value="rust" label="Rust">

```rust
use durable_workflow::{json, wait_condition, Client, QueryContext, UpdateRejection, Value, Worker};

fn register(worker: &mut Worker) -> durable_workflow::Result<()> {
    worker.register_workflow("orders.collect", |ctx, _input| async move {
        let closed = ctx.clone();
        wait_condition!(ctx, "order-closed", move || Ok(!closed.signals("close")?.is_empty())).await?;
        // Workflow code reads each accepted update's arguments from history.
        let notes: Vec<Value> = ctx.updates("add-note")?.into_iter().map(|arguments| arguments[0].clone()).collect();
        Ok(json!(notes))
    });
    worker.declare_workflow_signal::<()>("orders.collect", "close")?;
    // Runs once for a newly accepted update and returns its result.
    worker.register_update("orders.collect", "add-note", |_ctx: QueryContext, args| async move {
        Ok(json!({"note": args[0]}))
    });
    // Runs before the Server accepts the update. A rejection refuses it.
    worker.register_update_validator("orders.collect", "add-note", |_ctx: QueryContext, args: Value| {
        if args[0].as_str().is_none_or(|text| text.trim().is_empty()) {
            return Err(UpdateRejection::new("note text is required").with_validation_error("text", "is required"));
        }
        Ok(())
    });
    Ok(())
}

async fn add_gift_note(client: &Client) -> durable_workflow::Result<()> {
    let result = client
        .update_workflow("order-1042", "add-note", ["gift wrap"], Some("order-1042-gift-note"))
        .await?;
    println!("{result}");
    Ok(())
}
```

The update handler computes the result from a `QueryContext`, and workflow
code reads accepted updates with `ctx.updates()`. `update_workflow()` waits for
completion; `update_workflow_receipt()` returns the receipt with the
`update_id`. See [Workflow updates](https://rust.durable-workflow.com/durable_workflow/guide/messages/index.html) and
[Update validators](https://rust.durable-workflow.com/durable_workflow/guide/messages/index.html#refuse-an-update-before-it-is-accepted) in the Rust documentation.

</TabItem>
<TabItem value="typescript" label="TypeScript">

```ts title="updates.ts"
import { Client } from '@durable-workflow/sdk/client';
import { defineSignal, defineUpdate, defineWorkflow } from '@durable-workflow/sdk/workflow';

export const addNote = defineUpdate<[text: string], number>('add-note');
export const closeOrder = defineSignal<[]>('close');

export const collectOrder = defineWorkflow(
  'orders.collect',
  async (ctx, orderId: string) => {
    const notes: string[] = [];
    ctx.setUpdateHandler(
      addNote,
      (text) => {
        notes.push(text.trim());
        return notes.length;
      },
      {
        // Runs before the Server accepts the update. Throwing refuses it.
        validator: (text) => {
          if (text.trim() === '') {
            throw new Error('note text is required');
          }
        },
      },
    );
    await ctx.waitForSignal(closeOrder);
    return notes;
  },
  { signals: [closeOrder], updates: [addNote], updateValidators: [addNote] },
);

const client = new Client({
  endpoint: process.env.DURABLE_WORKFLOW_SERVER_URL ?? 'http://localhost:8080',
  token: process.env.DURABLE_WORKFLOW_AUTH_TOKEN,
});
const noteCount = await client
  .handle<string[]>('order-1042')
  .update(addNote, ['gift wrap'], { requestId: 'order-1042-gift-note' });
```

The handler changes the workflow's variables and returns the result. It can be
async but can't await a durable call. `handle.update()` waits for completion
and sends a random request ID when you don't pass one. See
[`ctx.setUpdateHandler()`](https://typescript.durable-workflow.com/api/sdk/workflow/WorkflowContext/#setupdatehandler) in the TypeScript API reference.

</TabItem>
</Tabs>

## Validate updates before acceptance {#validate-updates-before-acceptance}

Without a validator, an update that breaks a business rule is accepted, and
then its handler fails. The caller can't tell a bad request from a failed
operation. A validator refuses the request before the Server records it.

When a run's contract declares a validator for the update, the Server doesn't
admit the update directly. It:

1. checks the declared arguments and requires a `request_id`;
2. places an update-validation task on the run's task queue, and the caller
   waits up to `DW_UPDATE_VALIDATION_TIMEOUT` seconds (default 10);
3. lets a worker that advertises validation replay the run and call only the
   validator;
4. admits the update if the validator approves it, or records the rejection.

A validator reads the state rebuilt from committed history. An update that is
accepted but not yet applied isn't visible to it. It can't start durable
operations, and changes it makes to workflow state are discarded. Validators
aren't recorded in history and never run during replay, so they don't affect
determinism.

When no validation answer arrives, nothing is admitted:

| Problem | Status and `reason` |
| --- | --- |
| No live worker can validate the update. | `409`, `update_validator_worker_unavailable`, `update_validation_capability_unsupported` or `update_validator_worker_incompatible` |
| No worker claimed the task, or the worker didn't answer, in time. | `504`, `update_validation_task_not_claimed` or `update_validation_execution_timeout` |
| The validator failed for a reason other than a refusal. | `409`, `update_validation_failed` |

Retry these with the same request ID. After a `504` the validation goes on, and
the retry gets its answer, also one that came late. A rejected update keeps its
request ID: a retry with the same arguments returns the recorded rejection
without running the validator again. For other arguments, use a new request ID.

SDKs that author validators: <SdkSupport feature="update_validators" />.

| SDK | Validator |
| --- | --- |
| Go | `worker.RegisterUpdateValidator` |
| PHP | `#[UpdateValidator]` or `Worker::registerUpdateValidator()` |
| Python | `.validator` on the update handler, such as `@add_note.validator`, or `@workflow.update_validator` |
| Rust | `register_update_validator` |
| TypeScript | `validator` in `setUpdateHandler()`, listed in `updateValidators` |

## Recover after an uncertain response {#recover-after-an-uncertain-response}

Acceptance, the handler's result and an external business effect are separate
facts. A caller timeout can leave an accepted update still running, and a lost
response can hide a result that was already recorded. A later refusal of a new
update doesn't tell you the outcome of the original one.

Choose one request ID per logical update, such as `order-1042-gift-note`, and
save it with the workflow ID, the original run ID and the update name before
you send. After a lost response, send the same update again with the same key:

- The Server returns the original receipt, including its `update_id`, with
  `retained: true`, and records nothing. After the run closed or continued as
  new, the retry still returns the original update; it doesn't admit a new one
  in the new run.
- The same key with a different update name, arguments or run target is
  refused with `409` and `request_id_conflict`. Nothing is recorded.
- Keys are 1 to 255 Unicode characters, compared exactly. An update without a
  key is always a new update.

When you saved the `update_id`, read the outcome with
`GET /api/workflows/{workflowId}/runs/{runId}/updates/{updateId}` instead of
sending again. Each SDK has a call for it; see
[signal and update command keys](../polyglot/server-api-reference.md#command-keys).
The outcome stays readable while the run's details are retained. After
[history retention](../retention.md) prunes them, the key
is forgotten and the same request ID admits a new update. Missing evidence
leaves the outcome unknown; it doesn't mean the effect didn't happen.

### Protect the business effect {#protect-the-business-effect}

A request ID admits the update once. It doesn't make an external effect, such
as a payment, happen once:

1. Save an application operation key, such as `tenant-1:charge:invoice-123`,
   and its intent before you send the update. Reuse the key during recovery.
2. In the activity that applies the effect, use a unique constraint on that
   key, and store the effect's result in the same transaction. Return the
   stored result for a duplicate with the same intent, and refuse a different
   intent.
3. For an external provider, use its idempotency key or an outbox with
   reconciliation.
4. After an uncertain response, reconcile your operation record, the update's
   outcome and the provider's records before you act again.

See [Execution Guarantees](../constraints/execution-guarantees.md).
Existing embedded Laravel applications move to these calls with
[Move from the Laravel package](/docs/laravel-adoption/).
