---
sidebar_position: 15
title: Versioning
description: Change workflow code while runs are open, with patch and version markers that the Durable Workflow Server records, staged patches, the version-usage check, and compatible workflow and activity arguments, in the Go, PHP, Python, Rust and TypeScript SDKs.
tags:
  - versioning
  - determinism
  - deployments
keywords:
  - workflow versioning
  - patched
  - getVersion
---

import Tabs from '@theme/Tabs';
import TabItem from '@theme/TabItem';

# Versioning {#versioning}

Workflows can stay open for months while their code keeps changing. A worker
replays each run from its history, so new code must make the same durable
calls, in the same order, as the code that recorded that history. A change
that adds, removes or reorders an activity, timer, child workflow or wait
would otherwise fail replay of every run that is already past it.

A version marker solves this. The first time a run reaches a change point, it
records which branch it took. On replay, the run reads the recorded choice
instead of deciding again, so old runs keep their old path and new runs take
the new one.

## What the Server records {#what-the-server-records}

A change point sends a `record_version_marker` command with a `change_id`
and integer `version`, `min_supported` and `max_supported` values. The
Server refuses the workflow task completion if the change ID is blank or a
version isn't an integer. Otherwise it records a `VersionMarkerRecorded`
event.

The worker, not the Server, decides which version to record and checks
replay against it:

- A run that reaches a change point for the first time records the newest
  supported version.
- A run that recorded a marker replays with that version.
- A run that passed the change point before it existed has no marker. It
  replays with the default version, `-1`, which selects the legacy branch.
- A recorded version outside the code's supported range fails replay of that
  run.

Keep one change ID per logical change, and never reuse it for a different
change. A marker belongs to its run: a run started by continue-as-new begins
with no markers.

## Patch a change {#patched}

`patched()` is the common form: it records version `1` for new runs and
returns true for them, and returns false for runs that passed the change
point before it existed. Each example adds a fraud check before an order is
charged.

<Tabs groupId="sdk-language">
<TabItem value="go" label="Go" default>

```go
package orders

import (
	dw "go.durable-workflow.com/sdk"
	"go.durable-workflow.com/sdk/workflow"
)

type Order struct {
	ID string
}

var (
	CheckFraud = dw.Activity[Order, bool]("orders.check-fraud")
	Charge     = dw.Activity[Order, string]("orders.charge")
)

func processOrder(ctx workflow.Context, order Order) (string, error) {
	if workflow.Patched(ctx, "orders.fraud-check") {
		if _, err := workflow.CallActivity(ctx, CheckFraud, order); err != nil {
			return "", err
		}
	}
	return workflow.CallActivity(ctx, Charge, order)
}
```

</TabItem>
<TabItem value="php" label="PHP">

```php
<?php

use DurableWorkflow\Attribute\Workflow;
use DurableWorkflow\Worker\WorkflowContext;

final class ProcessOrderWorkflow
{
    #[Workflow('orders.process')]
    public function run(WorkflowContext $context, string $orderId): string
    {
        if ($context->patched('orders.fraud-check')) {
            $context->activity('orders.check-fraud', [$orderId]);
        }

        return $context->activity('orders.charge', [$orderId]);
    }
}
```

</TabItem>
<TabItem value="python" label="Python">

```python
from durable_workflow import workflow


@workflow.defn(name="orders.process")
class ProcessOrder:
    def run(self, ctx, order_id):
        if (yield ctx.patched("orders.fraud-check")):
            yield ctx.schedule_activity("orders.check-fraud", [order_id])
        return (yield ctx.schedule_activity("orders.charge", [order_id]))
```

</TabItem>
<TabItem value="rust" label="Rust">

```rust
use durable_workflow::{json, Worker};

pub fn register(worker: &mut Worker) {
    worker.register_workflow("orders.process", |ctx, input| async move {
        let order_id = input.get(0).cloned().unwrap_or_default();
        if ctx.patched("orders.fraud-check")? {
            ctx.activity("orders.check-fraud", json!([order_id.clone()])).await?;
        }
        ctx.activity("orders.charge", json!([order_id])).await
    });
}
```

</TabItem>
<TabItem value="typescript" label="TypeScript">

```ts title="process-order.ts"
import { defineActivity, defineWorkflow } from '@durable-workflow/sdk/workflow';

const checkFraud = defineActivity<[orderId: string], boolean>('orders.check-fraud');
const charge = defineActivity<[orderId: string], string>('orders.charge');

export const processOrder = defineWorkflow('orders.process', async (ctx, orderId: string) => {
  if (await ctx.patched('orders.fraud-check')) {
    await ctx.activity(checkFraud, orderId);
  }
  return await ctx.activity(charge, orderId);
});
```

</TabItem>
</Tabs>

A run keeps its first decision for a change ID, so later calls with the same
ID in that run return the same answer.

## Ranged versions {#get-version}

When a change point goes through several versions, `getVersion()` takes the
oldest and newest version the code supports and returns the one to run. New
runs record the newest; runs without a marker get `-1`.

| SDK | Call |
| --- | --- |
| Go | `version, err := workflow.GetVersion(ctx, "orders.pricing", workflow.DefaultVersion, 2)` |
| PHP | `$version = $context->getVersion('orders.pricing', -1, 2);` |
| Python | `version = yield ctx.get_version("orders.pricing", -1, 2)` |
| Rust | `let version = ctx.get_version("orders.pricing", -1, 2)?;` |
| TypeScript | `const version = await ctx.getVersion('orders.pricing', DEFAULT_VERSION, 2);` |

Branch on the returned value and keep a branch for every version between the
minimum and the maximum. To add a version, raise the maximum and add its
branch. To drop the oldest branch, raise the minimum, after the
[version-usage check](#check-version-usage) shows no open run still needs it.
A run whose recorded version is below the new minimum then fails replay.

## Remove the legacy branch {#deprecate-patch}

Once no open run can take the legacy branch, delete it and replace the
`patched()` call with `deprecatePatch()` at the same position. The call
keeps the marker in place for runs that recorded it, and new runs still
record it, so histories on both sides of the cleanup replay. Remove the
call itself once no open run has that marker.

| SDK | Call |
| --- | --- |
| Go | `workflow.DeprecatePatch(ctx, "orders.fraud-check")` |
| PHP | `$context->deprecatePatch('orders.fraud-check');` |
| Python | `yield ctx.deprecate_patch("orders.fraud-check")` |
| Rust | `ctx.deprecate_patch("orders.fraud-check")?;` |
| TypeScript | `await ctx.deprecatePatch('orders.fraud-check');` |

## When a run can't follow the new code {#blocked-run}

A run stops when a worker can't replay it with the code it has. It keeps its history,
but it doesn't go on by itself, not even after you have gone back to the old
code. Waterline shows "Replay blocked" and the place in the code.

1. Deploy code that can replay the run: the old code, or the new code with a
   `patched()` call.
2. Run `dw workflow:repair <workflow-id>` for each blocked run. Server 3.74.0
   refuses this for a run that waits with a time limit. Send its signal a second
   time instead.

Do this before the time limit of a wait is over. When it's over, the workflow
takes the way for "timed out", even if the signal arrived in time while the run
was blocked.

## Staged patches for rolling deploys {#staged-patches}

During a rolling deploy, old and new workers poll the same queue. With a plain
`patched()` call, the first new worker records the new branch, and an old
worker that takes the run's next task can't replay it. A staged patch closes
that window: workers declare the change IDs they can replay, new decisions
keep the legacy branch until an operator activates the change, and a worker
that can't replay a recorded patch hands the task to one that can.

Staged patches need Native Server 3.37.0 or later with
`DW_WORKFLOW_TURN_ENROLLMENT=true`, and workers on protocol 1.24. Go, PHP,
Python, Rust and TypeScript (0.4.0 and later) workers declare supported patch
IDs. [Staged Patches](../polyglot/staged-patches.md) covers the lifecycle
(stage, roll out, activate, deprecate and remove), rollback, and examples.

## Check open runs before retiring a branch {#check-version-usage}

Before you raise a minimum version or delete a `patched()` legacy branch,
find the open runs that still depend on it. Ask for one workflow type, one
change ID and the minimum version you want to keep. For a `patched()` change
point, use a minimum of `1`.

Every open run lands in one of three states:

- **legacy:** it recorded a version below the minimum, so it would replay
  through the branch you want to remove.
- **current:** it recorded a version at or above the minimum.
- **unknown:** it recorded no marker for this change ID (`marker_absent`),
  or its history is unavailable (`history_unavailable`) or invalid
  (`history_invalid`).

A run that started before the change point existed replays the legacy branch
without recording a marker, so it shows as **unknown**, not legacy. A run
that hasn't reached the change point yet is unknown too, and can still
record the legacy version. Retire a branch only when **legacy and unknown are
both zero**, after you have stopped new starts that could still take the old
path.

The counts cover every open run, before any state filter or page limit, and
don't include closed runs. The answer is the same whichever SDK recorded the
markers. Results are paged by run ID; restart the query after you change
anything.

| Where | How |
| --- | --- |
| Waterline | The **Version usage** page. |
| CLI | `dw workflow:version-usage <workflow-type> <change-id> --min-version=N`, with `--state`, `--limit`, `--namespace` and `--json`. |
| Server API | `GET /api/workflow-version-usage` on Server 3.12.0 or later, which advertises `capabilities.workflow_version_usage`. |
| Go | `c.WorkflowVersionUsage(ctx, client.VersionUsageOptions{WorkflowType: "orders.process", ChangeID: "orders.fraud-check", MinVersion: 1})` |
| PHP | `$client->workflowVersionUsage('orders.process', 'orders.fraud-check', 1)` |
| Python | `await client.workflow_version_usage("orders.process", "orders.fraud-check", 1)`, from 2.56.0 |
| Rust | `client.workflow_version_usage(VersionUsageOptions::new("orders.process", "orders.fraud-check", 1)).await?`, from 6.8.0 |
| TypeScript | No client method; use the CLI or the Server API. |

An older Server reports the check as unavailable; it never returns an empty
result. The check is a live observation, not a deployment fence.

## Replay before changing builds {#replay-before-changing-builds}

Before you promote a new build, replay representative open and recently
closed histories against its exact code. Before a rollback, replay histories
written by the newer build against the older one. Follow the
[replay testing gate](../testing.md#replay-before-deployment). A compatible
build cohort or a definition fingerprint doesn't prove replay compatibility.

[Worker Build ID Rollout](../polyglot/worker-build-id-rollout.md) covers
build cohorts, promotion, draining and moving a long-lived chain to a new
build at its next [continue-as-new](./continue-as-new.md#continue-on-a-promoted-build).

## Evolving recorded entry arguments {#evolving-recorded-entry-arguments}

A run keeps the arguments recorded when it started, and a deployment doesn't
rewrite them. On replay, the worker binds those recorded values to today's
workflow entry point **before any workflow code runs**, so a `patched()`
branch inside the body can't rescue an incompatible signature.

| Entry change | Effect on a run recorded with `[7]` |
| --- | --- |
| Add an optional trailing argument with a default | The old argument still binds; the new one takes its default. |
| Add a required trailing argument | The old run has no value for it. |
| Insert, remove or reorder leading arguments | Recorded values move into the wrong parameter. |
| Change an argument's type, such as integer to string | The recorded integer doesn't become a string. |
| In Rust, add a required field to the input type | The recorded input doesn't decode. Add an optional field or one with a Serde default instead. |

Prefer an additive, optional trailing argument, or a new workflow type for a
different input contract. Test the stored inputs of real runs against the new
definition, including a cold replay after a durable wait.

[Change Workflow Input Safely](./changing-workflow-input.md) has a worked
example with a replay test for each SDK.

### Service entry safeguard {#service-sdk-entry-safeguard}

The PHP, Python and Rust SDKs check recorded entry arguments before workflow
code runs. Incompatible input fails the **workflow task** with
`failure_reason: workflow_entry_arguments_mismatch`; the worker doesn't send
`fail_workflow`, so the **run** stays open with its input, history, build pin
and deadlines unchanged. PHP checks required positional arguments and their
declared types. Python checks arity and defaults; annotations aren't
enforced. Rust's typed adapters check that the input decodes. The Go and
TypeScript SDKs don't report this reason.

Inspect `latest_workflow_task_failure.reason` in the run's debug response,
restore code that accepts the original input, then follow
[Service entry refusal and recovery](../failures-and-recovery.md#service-entry-recovery).
Don't replace input, alter history or reset a deadline. Application code that
binds successfully and then throws still fails the run as usual. Safe routing
of replacement workers also uses the
[entry-validation worker capability](../polyglot/worker-compatibility-routing.md#definition-fingerprint-evolution).

## Evolving activity arguments and results {#evolving-activity-arguments-and-results}

An activity has two stored contracts: the arguments recorded when it was
scheduled and the result recorded when it completed. A deployment migrates
neither. A pending attempt or retry receives the original arguments and runs
on whichever worker claims it, possibly one on the older build. On replay,
workflow code receives the recorded result without running the activity
again. Matching the activity's type and position isn't a schema check, so a
changed payload shape can fail application code without a replay error.

### Add optional input {#additive-activity-input}

Keep existing positional arguments and their meaning, and add new input as an
optional trailing argument with a default (PHP, Python, TypeScript) or an
optional field of the input struct (Go, Rust). A default fills a missing value; it doesn't
convert an incompatible recorded value or repair a reordered argument. Keep
the activity idempotent: a retry can run after the deployment.

### Read older results with a fallback {#additive-activity-result}

When a new result adds a field, workflow code must still accept older
recorded results without it. Read the field with a fallback that keeps the old
business meaning, such as a default currency, and keep the fallback for every
history that can still be replayed, including queries. Deploy compatible
readers before writers that emit the new shape.

### Use a new type for a different contract {#incompatible-activity-contract}

For a renamed field, a different representation or a changed meaning, keep
the old activity type registered and add a new one. Put the switch behind
`patched()` at the scheduling call, so old histories keep their old activity
and new runs schedule the new type. A branch inside the activity can't fix
arguments that fail before its body runs, and a marker doesn't rewrite
results already in history.

Test both deployment boundaries against the real packages: schedule with old
code and run the activity with new code, then complete with old activity code
and replay with new workflow code. Review the
[signal payload evolution recipe](./signals.md#evolve-a-signal-payload) too.

If you run workflows with the embedded Laravel library, see
[Move a Laravel app to service mode](/docs/laravel-adoption/).
