---
sidebar_position: 11
title: Failures and Recovery
description: How the Durable Workflow Server records activity failures, retries, timeouts and workflow task failures, how each SDK reports them to workflow code, and how to recover with repair and redrive.
tags:
  - failures
  - recovery
  - operations
keywords:
  - workflow failures
  - non retryable exception
  - workflow recovery
  - redrive
  - repair
---

import Tabs from '@theme/Tabs';
import TabItem from '@theme/TabItem';

# Failures and Recovery {#failures-and-recovery}

Before you triage a failure, keep the execution contract in mind:

- workflow tasks recover by replaying committed history;
- an activity runs again only while its retry policy has attempts left, and
  [without a policy it gets one](./defining-workflows/activities.md#options);
- an expired lease isn't proof that the previous worker never ran the side
  effect.

[Execution Guarantees and Idempotency](./constraints/execution-guarantees.md)
gives the precise semantics behind retries, redelivery and durable outcomes.

## What the Server records {#what-the-server-records}

The Server distinguishes failures by where they happen, and each kind has a
different effect on the run:

| Failure | What the Server records | Effect on the run |
| --- | --- | --- |
| An activity attempt fails and its retry policy allows another | `ActivityRetryScheduled`, and a new attempt after the backoff | None. The workflow keeps waiting on the same activity. |
| The last allowed attempt fails, or a failure is non-retryable | `ActivityFailed` with the failure's type, message, `non_retryable` flag and `failure_category` | Workflow code receives the failure and can handle it. |
| An activity times out | `ActivityTimedOut` with its `timeout_kind` | The same as a failure, after retries. |
| A worker is lost while it runs an activity | The same as a failed attempt, with `failure_reason: lease_expired` | None if attempts remain. Otherwise workflow code receives the failure. |
| Workflow code throws or returns an error it doesn't handle | `WorkflowFailed` | The run closes as `failed`. |
| A worker can't run the workflow task, for example because code no longer matches history | A failed workflow task, often marked `replay_blocked` | The run stays open. Deploy code that can replay it, then [repair the run](./features/versioning.md#blocked-run). |
| The execution or run deadline passes | `WorkflowTimedOut` with `timeout_kind` `execution_timeout` or `run_timeout` | The run closes as `failed` with `closed_reason: timed_out`. |
| A structural limit stops the run | `WorkflowFailed` with a structural-limit failure | The run closes as `failed`. |

A failed run never reopens and the Server never retries a whole workflow
on its own. To continue the work, [redrive](#redrive) the failed run or start
a new one.

## Handling exceptions {#handling-exceptions}

An activity failure reaches workflow code only after its retry policy is
exhausted, or at once when the failure is non-retryable. Each example
catches the failure of an `orders.charge` activity and branches on its
portable type.

<Tabs groupId="sdk-language">
<TabItem value="go" label="Go" default>

```go
package orders

import (
	dw "go.durable-workflow.com/sdk"
	"go.durable-workflow.com/sdk/workflow"
)

var Charge = dw.Activity[string, string]("orders.charge")

func chargeOrder(ctx workflow.Context, orderID string) (string, error) {
	receipt, err := workflow.CallActivity(ctx, Charge, orderID)
	if dw.IsApplicationErrorType(err, "payments.card_declined") {
		return "declined", nil
	}
	return receipt, err
}
```

An activity failure is a `*dw.ActivityError`. Its `Cause` is the
`*dw.ApplicationError` the activity returned, with its `Type`, `Message`,
`NonRetryable` flag and `Details`; `TimeoutKind` is set for a timeout and
`Causes` holds a cause chain. A child workflow failure is a
`*dw.ChildWorkflowError`. See [Errors](https://go.durable-workflow.com/sdk/#ActivityError) in the Go documentation.

</TabItem>
<TabItem value="php" label="PHP">

```php
<?php

use DurableWorkflow\Attribute\Workflow;
use DurableWorkflow\Exception\ActivityFailed;
use DurableWorkflow\Worker\WorkflowContext;

final class ChargeOrderWorkflow
{
    #[Workflow('orders.charge-order')]
    public function run(WorkflowContext $context, string $orderId): string
    {
        try {
            return $context->activity('orders.charge', [$orderId]);
        } catch (ActivityFailed $failure) {
            if ($failure->failureType === 'payments.card_declined') {
                return 'declined';
            }

            throw $failure;
        }
    }
}
```

An activity failure is an `ActivityFailed` with `activityType`,
`failureType`, `nonRetryable` and `causes()`; a timeout is an
`ActivityTimedOut` with its `ActivityTimeoutKind`. A child workflow failure is
a `ChildWorkflowFailed`. Client calls throw `WorkflowFailed`,
`WorkflowCancelled`, `WorkflowTerminated` or `WorkflowTimedOut` for a closed
run, and `ServerException` or `TransportException` for a refused or failed
request.

</TabItem>
<TabItem value="python" label="Python">

```python
from durable_workflow import ActivityFailed, workflow


@workflow.defn(name="orders.charge-order")
class ChargeOrder:
    def run(self, ctx, order_id):
        try:
            return (yield ctx.schedule_activity("orders.charge", [order_id]))
        except ActivityFailed as failure:
            if failure.exception_type == "payments.card_declined":
                return "declined"
            raise
```

An activity failure is an `ActivityFailed` with `activity_type`,
`exception_type`, `non_retryable`, `failure_category` and `causes`.
`ActivityCancelled` and `WorkflowCancelled` derive from `BaseException`, so a
broad `except Exception` doesn't swallow a cancellation. Client calls raise
`WorkflowFailed` for a failed run. See
[Error Handling](https://python.durable-workflow.com/guides/errors/) in the Python SDK
documentation.

</TabItem>
<TabItem value="rust" label="Rust">

```rust
use durable_workflow::{Error, Worker, json};

pub fn configure(mut worker: Worker) -> Worker {
    worker.register_workflow("orders.charge-order", |ctx, input| async move {
        match ctx.activity("orders.charge", input).await {
            Err(Error::ActivityFailed(failure))
                if failure.exception_type.as_deref() == Some("payments.card_declined") =>
            {
                Ok(json!("declined"))
            }
            result => result,
        }
    });
    worker
}
```

An activity failure is `Error::ActivityFailed` with an `ActivityFailure`
that carries `exception_type`, `non_retryable`, `timeout_kind`,
`failure_category` and `causes()`. A workflow's closed outcomes are
`Error::WorkflowFailed`, `Error::WorkflowCancelled`,
`Error::WorkflowTerminated` and `Error::WorkflowTimedOut`. See
[Activity failure causes](https://rust.durable-workflow.com/durable_workflow/guide/errors/index.html#tell-the-workflow-the-cause) in the
Rust documentation.

</TabItem>
<TabItem value="typescript" label="TypeScript">

```ts title="charge-order.ts"
import { ActivityFailure, defineActivity, defineWorkflow } from '@durable-workflow/sdk/workflow';

const charge = defineActivity<[orderId: string], string>('orders.charge', { startToCloseTimeout: 30 });

export const chargeOrder = defineWorkflow('orders.charge-order', async (ctx, orderId: string) => {
  try {
    return await ctx.activity(charge, orderId);
  } catch (error) {
    if (error instanceof ActivityFailure && error.failureType === 'payments.card_declined') {
      return 'declined';
    }
    throw error;
  }
});
```

An activity failure is an `ActivityFailure` with `activityType`,
`failureType`, `nonRetryable`, `details` and `timeoutKind`. A child workflow
failure is a `ChildWorkflowFailure`, and a cancelled scope throws
`CancelledError`. See [`WorkflowFailedError`](https://typescript.durable-workflow.com/api/sdk/client/WorkflowFailedError/) in the
TypeScript API reference.

</TabItem>
</Tabs>

An activity reports a failure as non-retryable by throwing its SDK's
application failure with the non-retryable flag set, or a workflow can list
the failure's type in the activity's `non_retryable_error_types`. See
[Classify a failure across SDKs](./defining-workflows/activities.md#portable-activity-failures)
for the activity side in each SDK.

## Activity retries {#activity-retries}

The Server holds each activity's retry policy, snapshotted when the activity
is scheduled: `max_attempts`, the `backoff_seconds` between attempts and the
`non_retryable_error_types`, together with the activity's timeouts. A later
deployment doesn't change the policy of an activity that is already
scheduled. Durable retry delays have whole-second resolution, and a retry
becomes eligible after its delay, so queue latency and worker load can start
it later. See [Activity Options](./defining-workflows/activities.md#options) for each
SDK's defaults and option names.

For a shared attempt budget across workflows and queues, combine retry
limits with [worker slots and an application breaker](./polyglot/task-queue-admission.md#retry-load-and-downstream-budgets).

### Activity execution identity and idempotency {#activity-execution-identity}

A failure, a timeout and a lost worker each use up an attempt, and the Server
starts another while the retry policy allows it. The earlier attempt may have
done its work already, and its report can arrive late.

- `activity_execution_id` identifies the logical activity across retries. A
  [redrive](#redrive) gives the activity a new one. Use it as the default
  idempotency key for external effects.
- `activity_attempt_id` identifies one attempt. Use it only when a downstream
  system must tell attempts apart.
- The Server refuses a completion or failure from a superseded attempt. That
  refusal doesn't mean the attempt's external effect didn't happen.

When you investigate a late completion, trust the Server's history for which
attempt won, and check the external system by its idempotency key before you
retry anything by hand.

## Workflow timeouts {#workflow-timeout-enforcement}

A run started with an execution timeout or a run timeout records a deadline.
The execution deadline covers the whole workflow, across continue-as-new;
the run deadline starts again with each run. When a deadline passes, the
Server closes the run in one transaction: it cancels open activities and
timers with `ActivityCancelled` and `TimerCancelled`, records a timeout
failure and a `WorkflowTimedOut` event, sets the run to `failed` with
`closed_reason: timed_out`, and notifies a waiting parent. A run that waits on
an activity or a timer when its deadline passes is closed by the Server's
maintenance pass. See [Timeouts](./features/timeouts.md).

## Recovery process {#recovery-process}

First inspect the run's durable status and the failing activity's retry
policy. An activity failure that exhausted its attempts has already reached
workflow code, and if workflow code didn't handle it, the run is closed.
Deploying a fix doesn't reopen it.

You can fix code while a run waits only while its activity still has an
attempt and time left. For a run that is still waiting on a retryable
activity:

1. Find the failing activity and its error in the run's history and the
   worker's logs.
2. Fix the cause and deploy the fixed workers.
3. Let the next eligible retry run on a fixed worker. Repair recovers lost
   task transport; it doesn't add attempts.
4. Check the durable outcome in Waterline, the history export or the Server
   API rather than one worker's log line.

For a closed failed run, keep its history and reconcile its external effects
before you decide what to do. Use [redrive](#redrive) when an uncaught
activity failure or a structural limit ended the run and the workflow
definition hasn't changed; otherwise start a new workflow.

## Repair {#repair}

Repair recovers a run whose task transport was lost or whose workflow task is
blocked, without changing its history. Send
`POST /api/workflows/{workflowId}/repair` for the current run, or
`POST /api/workflows/{workflowId}/runs/{runId}/repair` for a selected run,
with an optional `request_id`. For an open run the Server:

- retries a workflow task that is replay-blocked, so a fixed worker can claim
  it, and answers `repair_dispatched`;
- dispatches the task again when the run needs one, and answers
  `repair_dispatched`;
- records `repair_not_needed` otherwise.

After a rolled-back deploy, repair the blocked runs. They don't go on by
themselves. See [When a run can't follow the new code](./features/versioning.md#blocked-run).

A repair of a closed run is recorded as rejected with `run_not_active`, and
the selected-run route refuses a run that isn't the current one with
`409 historical_run_command_rejected`.

The Server's maintenance pass also runs repair every minute: it dispatches
overdue tasks again, returns expired workflow task leases, settles expired
activity leases by their retry policy, creates a missing workflow task,
closes runs whose deadline passed and enforces activity deadlines.
`GET /api/system/repair` shows the policy and the current candidates, and
`POST /api/system/repair/pass` runs a pass at once.

| Surface | Call |
| --- | --- |
| CLI | `dw workflow:repair <workflow-id>` |
| Go SDK | `handle.Repair(ctx)` for the run the handle selects, returning a `client.RepairReceipt` whose `Outcome` is `client.RepairDispatched` or `client.RepairNotNeeded` |
| PHP SDK | `Client::repairWorkflow($workflowId, $runId)` |
| Python SDK | `await client.repair_workflow(workflow_id)`, for the current run |
| Rust SDK | `client.repair_workflow(workflow_id)` for the current run, `client.repair_workflow_run(workflow_id, run_id)` for a selected run |
| TypeScript SDK | `handle.repair()` for the run the handle selects, or the current run when the handle has no run ID, returning a `RepairReceipt` whose `outcome` is `repair_dispatched` or `repair_not_needed` |

## Service entry refusal and recovery {#service-entry-recovery}

When a worker can't decode a run's recorded input into the workflow's
parameters, it reports `workflow_entry_arguments_mismatch` before any
workflow code runs. The Server keeps the failed workflow task as
`replay_blocked`, with `replay_blocked_reason: worker_reported_replay_failure`,
and doesn't create another attempt. The run stays open, with its input,
history and deadlines unchanged. An error thrown by workflow code that did
start is different: it can fail the run.

To recover:

1. Read the run with `GET /api/workflows/{workflowId}/runs/{runId}/debug`.
   Confirm that `latest_workflow_task_failure.reason` is
   `workflow_entry_arguments_mismatch` and that the run is still open.
2. Deploy code that accepts the recorded arguments. Keep the workflow and run
   IDs, namespace, queue, build compatibility, history and deadlines. Never
   edit stored input.
3. Confirm that an eligible worker runs the fixed code; see
   [When a run can't follow the new code](./features/versioning.md#blocked-run).
4. [Repair](#repair) the selected run.
5. Check that the run resumes with its recorded input and records its outcome
   once. If the new code still refuses the input, read the new refusal rather
   than repairing again.

See [When a run can't follow the new code](./features/versioning.md#blocked-run).

## Redrive a failed run {#redrive}

Redrive continues a failed run in a new run of the same workflow instance.
The new run reuses the recorded results of the steps that completed before
the failure and runs the rest of the workflow again. Use it after you fix the
cause, so that completed work such as a payment or an email isn't repeated.

The failed run stays closed and unchanged. The new run, called the
successor, gets the next run number and becomes the instance's current run.
Its `continued_from_run_id` names the failed run, and its `WorkflowStarted`
event records `recovery_kind: redrive` and `resume_step_sequence`, the step
where execution resumes.

The successor replays workflow code from the start:

- An activity, local activity or child workflow that completed in the failed
  run, including one that completed after retries, returns its recorded result
  without running again.
- A side effect or version marker before the failed step returns its
  recorded value.
- A plain timer that fired before the failed step is recorded as fired, and
  isn't waited for again.
- A signal the workflow waited for, and an activity failure it caught, are
  replayed as recorded.
- If an activity's failure or timeout ended the run, that activity is scheduled
  again as a new activity execution, with fresh attempts under the workflow's
  retry policy.
- If a structural limit ended the run, the successor resumes at the step
  workflow code never reached.
- Memos and search attributes carry over, both the ones set when the run
  started and the ones workflow code wrote before the failed step.
- The successor keeps the failed run's execution deadline. Its run timeout
  starts again.
- Each reused step carries `reused_from_run_id` and `reused_recorded_at`, so a
  successor can be redriven again and each step is reused once.

### Request a redrive {#request-a-redrive}

Send `POST /api/workflows/{workflowId}/runs/{runId}/redrive` with an optional
`request_id` of at most 191 characters. An accepted redrive returns the
successor's run ID and `resume_step_sequence`. A refused redrive returns a
`reason` and changes nothing. Redriving a run that was already redriven
returns the existing successor. A `request_id` that an earlier redrive of the
same instance used is refused with `request_id_already_used`. The CLI form is
`dw workflow:redrive <workflow-id> <run-id> --request-id <id>`.

<Tabs groupId="sdk-language">
<TabItem value="go" label="Go" default>

```go
package orders

import (
	"context"

	"go.durable-workflow.com/sdk/client"
)

func redrive(ctx context.Context, sdk *client.Client, workflowID, failedRunID string) (string, error) {
	failed, err := client.SelectRun[string](sdk, workflowID, failedRunID)
	if err != nil {
		return "", err
	}
	successor, _, err := failed.Redrive(ctx, client.RedriveOptions{RequestID: "incident-42"})
	if err != nil {
		return "", err
	}
	return successor.RunID, nil
}
```

The Server compares definitions by revision, so the run must have started
from a workflow registered with `worker.WorkflowRegistrationOptions.Revision`,
and the workers on its queue must still register that revision. See
[Redrive](https://go.durable-workflow.com/sdk/client/#Handle.Redrive) in the Go documentation.

</TabItem>
<TabItem value="php" label="PHP">

```php
<?php

use DurableWorkflow\Client;

function redrive(Client $client, string $workflowId, string $failedRunId): string
{
    $result = $client->redriveWorkflow($workflowId, $failedRunId, 'incident-42');

    return $result['run_id'];
}
```

PHP workers report a definition fingerprint for each workflow automatically.

</TabItem>
<TabItem value="python" label="Python">

```python
async def redrive(client, workflow_id, failed_run_id):
    result = await client.redrive_workflow(workflow_id, failed_run_id, request_id="incident-42")
    return result.run_id
```

`handle.redrive(request_id=...)` redrives the run a handle selects. Python
workers report a definition fingerprint for each workflow automatically.

</TabItem>
<TabItem value="rust" label="Rust">

```rust
use durable_workflow::{Client, Result};

pub async fn redrive(client: &Client, workflow_id: &str, failed_run_id: &str) -> Result<String> {
    let result = client
        .redrive_workflow_run(workflow_id, failed_run_id, Some("incident-42"))
        .await?;
    Ok(result.run_id)
}
```

`handle.redrive(request_id)` redrives the run a handle selects. Call
`Worker::set_workflow_definition_sources()` for each workflow you want to
redrive; a workflow registered without source identity still runs, but the
Server refuses to redrive it.

</TabItem>
<TabItem value="typescript" label="TypeScript">

```ts title="redrive.ts"
import type { Client } from '@durable-workflow/sdk/client';

export async function redrive(client: Client, workflowId: string, failedRunId: string): Promise<string> {
  const receipt = await client.handle(workflowId, failedRunId).redrive({ requestId: 'incident-42' });
  return receipt.runId;
}
```

The Server compares definitions by revision, so the run must have started
from a workflow defined with `defineWorkflow(name, run, { revision })`, and
the workers on its queue must still register that revision. A workflow
defined without a revision still runs, but the Server refuses to redrive it.
See [`handle.redrive()`](https://typescript.durable-workflow.com/api/sdk/client/WorkflowHandle/#redrive) in the
TypeScript API reference.

</TabItem>
</Tabs>

### Redrive onto corrected workflow code {#redrive-corrected-definition}

Redrive runs the successor on the same workflow definition as the failed
run. When workflow code threw, the same code would throw again at the same
step, so the Server refuses the redrive with
`workflow_code_failure_requires_corrected_definition`. When the workers on
the run's queue report a different definition fingerprint than the one
recorded at start, it refuses with `workflow_definition_unavailable_or_changed`.
The Server has no option to redrive onto changed workflow code.

Fix activity code, configuration or downstream systems, then redrive. For a
fix that must change workflow code, keep the failed run's history, reconcile
its effects and start a new workflow on the fixed code.

### When a failed run can be redriven {#redrive-eligibility}

The Server accepts a redrive when all of these are true:

- the run is the instance's current run and its status is `failed`;
- an activity failure or timeout that workflow code didn't catch, or a
  structural limit, ended the run. A workflow-code failure or a workflow
  timeout is refused;
- every step before the failed step is one the successor can replay from its
  record: a completed activity, local activity or child workflow, alone or in a
  finished parallel group; an activity failure that workflow code caught; a
  side effect; a version marker; a memo or search-attribute upsert; a signal
  the workflow waited for; or a fired plain timer;
- the failed activity wasn't in a parallel group, and the run has no parent
  workflow;
- the execution deadline hasn't passed;
- the workflow definition fingerprint recorded at start matches the one the
  workers on the run's queue report.

A refusal names the first rule that failed:

| Reason | Meaning |
| --- | --- |
| `run_not_failed` | The run isn't in the `failed` state. |
| `source_run_not_current` | A newer run of the instance exists. |
| `workflow_code_failure_requires_corrected_definition` | Workflow code threw, so the same code would throw again. |
| `unrecorded_failure_boundary` | The run's failure doesn't name the activity that caused it, so the Server can't tell which step to run again. The PHP, Rust and TypeScript SDKs don't name an activity that timed out, and no SDK names a local activity. |
| `unsupported_parallel_group` | The failed activity was in a parallel group. Workers start a group's members together, so a successor with only some of them recorded would wait forever. The Go SDK also doesn't replay a finished group from a failed run. |
| `unsupported_history`, `unsupported_timer` | The history before the failure has a step redrive can't copy: a condition wait, a cancelled timer or activity, a selection, a service call, or a timer in a cancellation scope or parallel group. What these return depends on what else happened around them. The PHP and Python SDKs wait for signals through conditions. |
| `service_redrive_history_not_qualified` | The steps before the failure include an applied update. Its handler ran between two steps, and a redrive doesn't keep that position. |
| `unsupported_child_outcome`, `unsupported_open_child` | A child workflow call failed, or was cancelled, terminated or still open. |
| `workflow_definition_unavailable_or_changed` | No definition fingerprint was recorded, or the workers now report a different one. |
| `unsupported_source_metadata`, `unsupported_source_link_or_payload` | The run is a child of another workflow, and the parent already received its failure. The second reason is also returned when the run's input is no longer in external payload storage. |
| `unsupported_pending_signal`, `unsupported_pending_update` | The run had accepted a signal or update that workflow code hadn't handled yet. The successor can't take it over. |
| `unsupported_local_activity` | The run has a local activity in a parallel group or cancellation scope. With Go workers, any local activity is refused, because the Go SDK doesn't replay one from a failed run. |
| `external_activity_payload_not_supported`, `external_signal_payload_not_supported`, `external_update_payload_not_supported` | A payload other than a result, such as a signal's arguments, is in external payload storage. Retention could delete it while the successor still needs it. |
| `external_activity_result_not_supported`, `external_side_effect_result_not_supported` | A result is in external storage that the Server doesn't manage. |
| `missing_activity_result`, `unavailable_activity_result` | A completed activity result is missing, can't be decoded, or is no longer in external payload storage. |
| `unsupported_visibility_metadata` | Workflow code wrote a memo or search attribute at a step the successor wouldn't reuse. |
| `invalid_activity_retry_history` | A retried activity's attempts don't form one consistent retry sequence. |
| `execution_deadline_elapsed` | The execution deadline has passed. |
| `redrive_turn_projection_not_qualified` | The Server can't rebuild the workflow turns the successor replays. |
| `request_id_already_used` | The `request_id` was used for another redrive of the instance. |
| `invalid_request_id` | The `request_id` is longer than 191 characters. |
| `already_redriven` | Reported by run detail for a run that was already redriven. A redrive request for it returns the existing successor. |
| `run_not_found`, `instance_not_found` | The run or instance doesn't exist in the namespace. |

Other reasons report a history without the expected shape, such as
`invalid_history`, `events_after_failure`, `missing_start`,
`activity_sequence_gap` and `invalid_failed_step`. Export the run's history
and inspect it before you decide how to recover.

### Check whether a run can be redriven {#redrive-check}

The run's description reports `can_redrive` and `redrive_blocked_reason`
under `actions`, and Waterline's run detail shows them. They come from the
same check redrive applies, except that the description only checks that a
fingerprint was recorded; the redrive request also compares it with the
workers' current fingerprint.

### Release history {#redrive-earlier-releases}

Native Server 3.7.0 carries start-time memos and search attributes to the
successor and reports `can_redrive`. 3.8.0 reuses side effects and version
markers, and 3.11.0 reuses fired plain timers. From 3.54.0, the Server reuses
retried activities, so a run whose failed activity exhausted its retries can be
redriven, and it accepts structural-limit failures. From 3.74.0, it also reuses
local activities, child workflows, waited-for signals, caught activity
failures, parallel groups, memo and search-attribute upserts and results in
external payload storage, and accepts an activity timeout as the failed step.

## Workflow-level retry {#workflow-level-retry}

The Server doesn't retry a failed workflow on its own. Activity retry
policies handle transient failures at the right level, replay recovers
workflow tasks after worker loss, [continue-as-new](./features/continue-as-new.md)
restarts a long-lived workflow on purpose, [repair](#repair) recovers lost
task transport and [redrive](#redrive) continues a failed run when you ask.
If your application needs workflow-level retry, handle the activity failure
in workflow code, or have the code that started the workflow start a new
one.

## Failure report limits {#failure-report-limits}

SDKs bound the failure reports they send, so that an oversized message or
stack can't make the Server refuse the report. The original type, retry
decision and attempt identity stay intact.

### PHP {#php-failure-report-limits}

PHP SDK 3.5.0 and later bound messages to 62 KiB of UTF-8, stacks to
128 KiB, combined optional metadata to 64 KiB and the whole encoded report to
1 MiB, including truncation markers. See
[Bounded failure reports](https://php.durable-workflow.com/build/failures-retries/#bound-failure-diagnostics) in the
PHP documentation.

### Python {#python-failure-report-limits}

Python SDK 2.11.0 and later apply the same bounds. See
[Bounded failure reports](https://python.durable-workflow.com/reference/worker/#bounded-failure-reports) in
the Python SDK documentation.

### Rust {#rust-failure-report-limits}

Rust SDK 4.10.1 and later apply the same bounds, or a lower transport limit
when one is known. See
[Bounded failure reports](https://rust.durable-workflow.com/durable_workflow/guide/errors/index.html#long-error-messages) in the
Rust documentation.

## Activity failure cause chains {#activity-failure-cause-chains}

An activity failure can carry a cause chain: an ordered list of up to eight
portable causes, each an application-authored `type` and `message`,
immediate cause first. For example, `ledger.limit_exceeded` can report that
it was caused by `ledger.storage_busy`, which was caused by
`ledger.connection_reset`. Workflow code in each SDK that reads causes sees
the same list, and it survives export, import and cold replay.

Causes are descriptive. The top-level type, message, details and
non-retryable flag decide retries; listing a cause's type in
`non_retryable_error_types` has no effect. Only types and messages are sent,
never class names, stack traces or source locations.

Cause chains need native Server 3.54.0 or later with
`DW_ACTIVITY_FAILURE_CAUSES_ENABLED=true`. The setting is off by default,
accepts `true`, `false`, `1` or `0`, and refuses startup with any other value.
While it is off, the Server ignores a cause list and advertises nothing, so
producers send none.

| SDK | Release | Producer | Reader |
| --- | --- | --- | --- |
| Go | v1.0.0 and later | [`dw.FailureCause`](https://go.durable-workflow.com/sdk/#FailureCause) | `ActivityError.Causes` |
| PHP | 3.53.0 and later | [`FailureCause`](https://php.durable-workflow.com/build/failures-retries/#say-why-an-activity-failed) | `ActivityFailed::causes()` |
| Python | 2.45.0 and later | [`FailureCause`](https://python.durable-workflow.com/guides/errors/#tell-it-the-cause) | `ActivityFailed.causes` |
| Rust | 5.13.0 and later | [`FailureCause`](https://rust.durable-workflow.com/durable_workflow/guide/errors/index.html#tell-the-workflow-the-cause) | `ActivityFailure::causes()` |
| TypeScript | 0.6.0 and later | [`FailureCause`](https://typescript.durable-workflow.com/api/sdk/worker/FailureCause/) | `ActivityFailure.causes` |

### Roll out cause chains {#cause-chain-rollout}

A run that holds a cause chain goes only to workflow workers that can read
it. These workers register the `activity_failure_cause_chain_reader`
capability. Roll out in this order:

1. Upgrade every workflow worker on the queue to an SDK release above, so
   that each registers as a reader.
2. Set `DW_ACTIVITY_FAILURE_CAUSES_ENABLED=true` and restart the Server.
3. Release the activity code that chains causes.

While the setting is on, the Server advertises the
`activity_failure_cause_chain` capability, and activity workers send causes
only when they see it. A list that breaks the bounds is refused with
`422 invalid_activity_failure_causes`. A queue that still has a workflow
worker without the reader capability refuses it with
`409 activity_failure_causes_reader_unavailable`. Neither refusal records the
failure. The SDKs then report the same failure once more without causes, so
the activity's outcome and retries don't change.

Turning the setting off later stops new cause chains but keeps the ones
already retained. A run that holds a chain still goes only to reader workers,
for workflow tasks, history pages, queries and update validation.

### Export a run with causes {#cause-chain-export}

A run that retains a cause chain exports only in the portable history
envelope,
`GET /api/workflows/{workflow_id}/runs/{run_id}/history/export?schema=durable-workflow.portable.history-export&schema_version=1`.
Its integrity checksum covers the cause text. Each SDK's portable export call
requests and verifies it, and the SDK replayers accept it. An ordinary bundle
export of such a run is refused with
`409 history_export_portable_envelope_required`, so a cause is never silently
dropped. The Server imports the envelope with `POST /api/workflows/import/history`
only while the setting is on.

The [Server contract](https://github.com/durable-workflow/server/blob/main/docs/contracts/activity-failure-cause-chain.md)
gives the exact bounds, refusal rules and envelope format.

## Related guides {#related-guides}

- [Execution Guarantees and Idempotency](./constraints/execution-guarantees.md)
- [Testing](./testing.md)
- [Monitoring](./monitoring.md)
