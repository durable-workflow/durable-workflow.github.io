---
sidebar_position: 14
title: Continue As New
description: Close a long-running workflow run and start a fresh run of the same workflow with new arguments, what the Durable Workflow Server carries forward, and how to watch the history budget, in the Go, PHP, Python, Rust and TypeScript SDKs.
tags:
  - continue-as-new
  - history
  - message-streams
  - workflows
keywords:
  - continue as new
  - long-running workflow
  - workflow history size
---

import Tabs from '@theme/Tabs';
import TabItem from '@theme/TabItem';

# Continue As New {#continue-as-new}

Every activity, timer, signal and update adds events to a run's history, and
a worker replays the whole history on each workflow task. A workflow that
loops for weeks, or handles an unbounded stream of messages, should therefore
end its run from time to time and continue in a new run with a fresh history.
Continue-as-new does that in one atomic step: the workflow ID stays the same,
the current run closes, and a new run starts with the arguments you pass.

## What the Server records {#what-the-server-records}

The worker returns a `continue_as_new` command as the last command of a
workflow task. The Server refuses it with `409 continue_as_new_run_not_current`
if the run is no longer the workflow's current run. Otherwise, in one
transaction, it:

- closes the current run with status `completed` and closed reason
  `continued`, and records `WorkflowContinuedAsNew` with the new run's ID;
- starts the next run with the next run number, recording `WorkflowStarted`
  with `continued_from_run_id`. The command may name another workflow type or
  task queue; without one, the new run keeps both. Without arguments, the new
  run reuses its predecessor's arguments;
- carries forward the memo and search attributes, including upserts made
  during the run, the business key, visibility labels, the execution
  deadline and, for a run a schedule started, the schedule's trigger record.
  The run deadline starts again from `run_timeout_seconds`;
- moves signals that arrived but weren't yet applied, and updates that were
  accepted but not applied, to the new run in the order they were received.
  [Message stream](./message-streams.md) cursors move too, so the new run
  knows which messages were consumed;
- hands open child workflows to the new run, which supervises them; see
  [Continue-as-new and open children](./child-workflows.md#continue-as-new-and-open-children);
- cancels the closing run's open activities and pending timers, and closes
  updates it applied but never completed.

Each run keeps its own history. `GET /api/workflows/{workflowId}` follows the
current run, and run lists show the whole chain.

## Continue as new {#using-continue-as-new}

Each example syncs a feed one page at a time. After 100 pages it continues as
new with the current cursor, so no run's history grows past a few hundred
events.

<Tabs groupId="sdk-language">
<TabItem value="go" label="Go" default>

```go
package feeds

import (
	dw "go.durable-workflow.com/sdk"
	"go.durable-workflow.com/sdk/workflow"
)

type Feed struct {
	Cursor string
}

var FetchPage = dw.Activity[Feed, Feed]("feeds.fetch-page")

func syncFeed(ctx workflow.Context, feed Feed) (string, error) {
	for range 100 {
		next, err := workflow.CallActivity(ctx, FetchPage, feed)
		if err != nil {
			return "", err
		}
		if next.Cursor == "" {
			return "done", nil
		}
		feed = next
	}
	return "", workflow.ContinueAsNew(ctx, feed)
}
```

Return the error from `workflow.ContinueAsNew`. To change the next run's
type, queue or build, return `workflow.ContinueAsNewWithOptions` with a
`workflow.ContinueAsNewOptions{WorkflowType, TaskQueue, TargetBuild}`. Empty
fields keep the current run's type and queue.

</TabItem>
<TabItem value="php" label="PHP">

```php
<?php

use DurableWorkflow\Attribute\Workflow;
use DurableWorkflow\Worker\WorkflowContext;

final class SyncFeedWorkflow
{
    #[Workflow('feeds.sync')]
    public function run(WorkflowContext $context, string $cursor = ''): string
    {
        for ($page = 0; $page < 100; $page++) {
            $cursor = $context->activity('feeds.fetch-page', [$cursor]);

            if ($cursor === '') {
                return 'done';
            }
        }

        $context->continueAsNew([$cursor]);
    }
}
```

`continueAsNew()` never returns. Its named arguments `workflowType`,
`taskQueue` and `targetBuild` override the next run's type, queue and build.

</TabItem>
<TabItem value="python" label="Python">

```python
from durable_workflow import workflow


@workflow.defn(name="feeds.sync")
class SyncFeed:
    def run(self, ctx, cursor=""):
        for _ in range(100):
            cursor = yield ctx.schedule_activity("feeds.fetch-page", [cursor])
            if cursor == "":
                return "done"
        return ctx.continue_as_new(cursor)
```

Return or yield the command. The keyword arguments `workflow_type`,
`task_queue` and `target_build` override the next run's type, queue and build.

</TabItem>
<TabItem value="rust" label="Rust">

```rust
use durable_workflow::{json, Value, Worker};

pub fn register(worker: &mut Worker) {
    worker.register_workflow("feeds.sync", |ctx, input| async move {
        let mut cursor = input.get(0).and_then(Value::as_str).unwrap_or("").to_owned();
        for _ in 0..100 {
            let next = ctx.activity("feeds.fetch-page", json!([cursor])).await?;
            cursor = next.as_str().unwrap_or("").to_owned();
            if cursor.is_empty() {
                return Ok(json!("done"));
            }
        }
        ctx.continue_as_new(json!([cursor]))
    });
}
```

Return the result of `ctx.continue_as_new()`. Use
`continue_as_new_with_options()` to change the type or queue, and
`continue_as_new_with_target()` to select the build.

</TabItem>
<TabItem value="typescript" label="TypeScript">

```ts title="sync-feed.ts"
import { defineActivity, defineWorkflow } from '@durable-workflow/sdk/workflow';

const fetchPage = defineActivity<[cursor: string], string>('feeds.fetch-page');

export const syncFeed = defineWorkflow('feeds.sync', async (ctx, start: string = '') => {
  let cursor = start;
  for (let page = 0; page < 100; page++) {
    cursor = await ctx.activity(fetchPage, cursor);
    if (cursor === '') {
      return 'done';
    }
  }
  return ctx.continueAsNew([cursor]);
});
```

The second argument takes `workflowType`, `taskQueue` and `targetBuild`.

</TabItem>
</Tabs>

Pass the next run everything it needs as arguments: a continued run starts
with an empty history and no local state. Keep the arguments small; large
state belongs in your own storage, with its key in the arguments.

## Continue on a promoted build {#continue-on-a-promoted-build}

A continued run keeps its predecessor's build pin by default. At a
continue-as-new boundary, a workflow can ask to move to the build that is
promoted for its namespace, queue and type, so that a long-lived chain picks
up new code without replaying old history on it. The worker and Server must
negotiate the `continue_as_new_target_build` capability on worker protocol
1.21.

| SDK | Target the promoted build |
| --- | --- |
| Go | `return "", workflow.ContinueAsNewWithOptions(ctx, workflow.ContinueAsNewOptions{TargetBuild: workflow.ContinueAsNewTargetBuildPromoted}, feed)` |
| PHP | `$context->continueAsNew([$cursor], targetBuild: ContinueAsNewTargetBuild::Promoted)` |
| Python | `return ctx.continue_as_new(cursor, target_build="promoted")` |
| Rust | `ctx.continue_as_new_with_target(ContinueAsNewOptions::new(), ContinueAsNewTarget::Promoted, json!([cursor]))` |
| TypeScript | `return ctx.continueAsNew([cursor], { targetBuild: 'promoted' });` |

The promoted build must accept the arguments you pass. If no promoted build
serves the type, the Server refuses the command, the current run stays open,
and the worker reports `promoted_build_unavailable` through the workflow
task's retry path. See
[Workflows that never end](../polyglot/worker-build-id-rollout.md#move-a-chain-at-its-next-continuation).

## History budget {#history-budget}

A run stops at 10,000 history events. When a workflow task begins with more
than that, the Server refuses every further step, and also completing and
continuing as new. The run then stays open until you cancel or terminate it,
and no cleanup runs. Large histories also make every workflow task slower to load and replay.

Run detail reports
`history_event_count`, `history_size_bytes`, `history_fan_out` and
`history_budget_pressure`. The pressure becomes `approaching` at 4,000
events, 4 MiB of history or a fan-out of 160, and continue-as-new is
recommended at 5,000 events, 5 MiB or a fan-out of 200, whichever comes
first. Waterline flags runs under pressure.

The Server's recommendation only informs: the run continues as new when your
workflow code does it. Use the way of the examples: count in workflow code and
continue after a fixed number, chosen so that one run stays well below 10,000 events.

**A workflow that works off many messages should continue as new after about
500 of them.** Each message adds several events:

| What the workflow does for each message | Events |
| --- | --- |
| Wait for a signal | 4 to 5 |
| Read from a message stream | 5 to 6 |
| Wait with a condition and a time limit until a signal handler has run | 7 |
| Wait with a condition and a time limit until an update handler has run | 8 |
| Call an activity as well | 3 more |

Messages that the workflow hasn't read yet go to the new run.

The Rust SDK also exposes the Server's figures for the current workflow
task: `ctx.history_budget()` returns the event count, size, pressure and a
`continue_as_new_recommended` flag. The figures describe the whole history
at the time of the task, so on replay an earlier step sees the later total.
Read them only at a point where the decision can't change on replay, such as
once at the start of the run.

The Go, PHP, Python and TypeScript SDKs record the reading instead. Each
returns the same figures for the current task, records them in history as a
`durable-workflow.history-budget` side effect, and returns the recorded value
on every replay. A loop can check
the number of events at each iteration and still continue at the same point on
replay. Each call records one event, and a replay that finds a different side
effect where a reading was recorded fails as nondeterministic.

| SDK | Read the budget | Continue when |
| --- | --- | --- |
| Go | `budget, err := workflow.GetHistoryBudget(ctx)` | `budget.EventCount >= 5000` |
| PHP | `$context->historyBudget()` | `eventCount >= 5000` |
| Python | `budget = yield ctx.history_budget()` | `budget.event_count >= 5000` |
| TypeScript | `const budget = await ctx.historyBudget();` | `budget.eventCount >= 5000` |

In Go:

```go
budget, err := workflow.GetHistoryBudget(ctx)
if err != nil {
	return "", err
}
if budget.EventCount >= 5000 {
	return "", workflow.ContinueAsNew(ctx, feed)
}
```

The `workflow.HistoryBudget` has the `EventCount`, `SizeBytes` and `FanOut`
of the history when the workflow task began, its `Pressure`
(`workflow.HistoryBudgetOK`, `workflow.HistoryBudgetApproaching` or
`workflow.HistoryBudgetContinueAsNew`), the `PressureDimensions` behind it and
`ContinueAsNewRecommended`. A recorded side effect that isn't a reading fails
Go replay with `history_budget_record_mismatch`.

The TypeScript `HistoryBudget` has the same figures: `eventCount`,
`sizeBytes`, `fanOut`, `pressure` (`'ok'`, `'approaching'` or
`'continue_as_new_recommended'`), `pressureDimensions` and
`continueAsNewRecommended`. A recorded side effect that isn't a budget reading
at that position fails replay as nondeterministic.

## Message streams and open children {#message-streams-and-children}

For long-lived assistant or human-input loops, a
[message stream](./message-streams.md) keeps unconsumed messages across
continue-as-new: they move to the new run with the cursor, and consumed
messages stay on the closed run as history. Open children keep running under
the new run, and the chain's final run applies their parent-close policy.
