---
sidebar_position: 14
tags:
  - continue-as-new
  - history
  - message-streams
  - workflows
keywords:
  - continue as new
  - workflow history growth
  - run handoff
  - message stream handoff
---

# Continue As New

:::caution Embedded Laravel library

This page documents the embedded Laravel library (`durable-workflow/workflow`), which is frozen: it gets security fixes but no new features. New projects use service mode; see [Move a Laravel app to service mode](/docs/laravel-adoption/).

:::

The **Continue As New** pattern allows a running workflow to restart itself with new arguments.
This is useful when you need to:

* Prevent unbounded workflow history growth.
* Model iterative loops or recursive workflows.
* Split long-running workflows into smaller, manageable executions while preserving continuity.

## Using `continueAsNew`

To restart a workflow as new, call the helper function `continueAsNew(...)` from within the workflow’s `handle()` method. `continueAsNew()` is a first-class run transition.

```php
use function Workflow\V2\activity;
use function Workflow\V2\continueAsNew;
use Workflow\V2\Workflow;

class CounterWorkflow extends Workflow
{
    public function handle(int $count = 0, int $max = 3)
    {
        $result = activity(CountActivity::class, $count);

        if ($count >= $max) {
            return [
                'count' => $result,
                'workflow_id' => $this->workflowId(),
                'run_id' => $this->runId(),
            ];
        }

        return continueAsNew($count + 1, $max);
    }
}
```

In this example:

* The workflow executes an activity each iteration.
* If the maximum count has not been reached, it continues as new with incremented arguments.
* The final result is returned only when the loop completes.

When a workflow continues as new:

- The instance id stays stable across the chain; `WorkflowStub::runId()` moves forward to the newest run.
- The continued run closes as `completed` / `continued` and the next run starts immediately with a fresh run id.
- Instance-scoped signals, queries, updates, and operator commands resolve the newest durable run. Explicit run-targeted commands remain bound to their selected run.

Core 2.7.0 and compatible Servers preserve received instance-scoped signals whose
handler is declared by the run's command contract and which the old run has not
applied. They transfer with pending accepted updates in
their original command order. Signal and command IDs, argument bytes and receipt
times stay unchanged. An already applied signal is not delivered again to the
successor. Keep business state needed by the next run in the arguments you pass
to `continueAsNew()`; arbitrary local state is not copied automatically.

A run-targeted signal is never retargeted. If it cannot be applied before its
run closes, it gets the explicit rejected disposition described under
[signal acceptance and closure](./signals.md#acceptance-and-closure).
Missing legacy declarations do not authorize handoff; those signals close
explicitly on the predecessor.

Long-lived loops can shed history without inventing a new public workflow id every time the run rolls forward.

From Workflow 2.28, activities and timers the closing run never awaited are cancelled when it continues as new; children are handed to the continued run instead. See [Losers when the run closes](./concurrency.md#selection-losers-at-close).

## Continue on a promoted build {#continue-on-a-promoted-build}

Use `continueAsNewWithTarget('promoted', ...)` at a point where the next run
can start on the promoted build. Its history starts fresh. Pass the state it
needs as arguments and keep those arguments compatible with the promoted
build's workflow signature and payload codec. Use `continueAsNew()` to keep
the current run's compatibility marker.

```php
use function Workflow\V2\continueAsNewWithTarget;

return continueAsNewWithTarget('promoted', $nextState);
```

After upgrading and running the package migrations, set
`DW_V2_CONTINUE_AS_NEW_TARGET_BUILD=true` and set
`DW_V2_PROMOTED_COMPATIBILITY` to the chosen marker on every embedded worker,
including workers still processing the old build's runs. Configure each
worker's served namespaces and declare the workflow type in
`workflows.v2.types.workflows`. A Laravel queue worker on the promoted build
must have a fresh heartbeat for the exact namespace, queue and workflow type.

If no worker qualifies, admission leaves the current run open and creates
no successor. The worker records `promoted_build_unavailable` and retries under
the original workflow task's retry policy. Waterline shows the current refusal
and any scheduled retry. After admission succeeds, both run histories and
Waterline's lineage show the recorded source and destination markers.

## History Budget {#history-budget}

Workflow code can observe its current history length and a continue-as-new suggestion flag through explicit runtime context. This lets long-lived loops hand off deliberately before they hit history-budget cliffs.

In Workflow 2.26 and later, use `shouldContinueAsNewAtStep()` and `historyBudgetAtStep()`. They count only the history recorded before the current workflow step, so the same line returns the same answer on every replay. A loop that checks the budget on each iteration continues as new once, at the first iteration that crosses the threshold.

The older methods read the whole current history. Inside a loop, an earlier iteration can see a later total on replay and take a different branch than it took the first time. They are unchanged, so runs that already decided with them keep replaying.

```php
use function Workflow\V2\activity;
use function Workflow\V2\continueAsNew;
use Workflow\V2\Workflow;

class PollingWorkflow extends Workflow
{
    public function handle(int $iteration = 0)
    {
        $result = activity(PollActivity::class);

        if ($this->shouldContinueAsNew()) {
            return continueAsNew($iteration + 1);
        }

        return ['result' => $result, 'iteration' => $iteration];
    }
}
```

### Available methods

| Method | Return type | Description |
| --- | --- | --- |
| `$this->historyLength()` | `int` | Number of history events in the current run |
| `$this->historySize()` | `int` | Total size of history events in bytes |
| `$this->shouldContinueAsNew()` | `bool` | `true` when the run exceeds the configured event count or byte size budget |
| `$this->historyBudgetAtStep()` | `array` | The budget as of the current step: `history_event_count`, `history_size_bytes`, `history_fan_out`, `continue_as_new_recommended`, `pressure`, `pressure_dimensions` and `observation` (`step_prefix.v1`). Workflow 2.26 and later. |
| `$this->shouldContinueAsNewAtStep()` | `bool` | `continue_as_new_recommended` from `historyBudgetAtStep()`. Use it in loops. Workflow 2.26 and later. |

### Configuration

The continue-as-new recommendation thresholds are configurable:

```php
// config/workflows.php
'v2' => [
    'history_budget' => [
        'continue_as_new_event_threshold' => 10000,
        'continue_as_new_size_bytes_threshold' => 5242880, // 5 MB
    ],
],
```

`shouldContinueAsNew()` and `shouldContinueAsNewAtStep()` return `true` when either threshold is crossed. Run summaries also track `history_event_count`, `history_size_bytes`, and `continue_as_new_recommended` so Waterline can flag long-lived runs in fleet views.

## Metadata Carry-Forward

When a workflow continues as new, the new run inherits the previous run's metadata automatically:

| Metadata | Carry-forward behavior |
| --- | --- |
| Search attributes | Full merged map carries forward, including mid-run upserts |
| Memo | Full merged map carries forward, including mid-run upserts |
| Visibility labels | Carried forward as-is (set once at start time) |
| Business key | Carried forward as-is |
| Compatibility marker | Inherited by default. A [promoted-build continuation](#continue-on-a-promoted-build) selects the successor's marker at admission. |
| Message cursor position | Carried forward so the new run knows which inbound messages were already consumed through [Message Streams](./message-streams.md) |

The new run starts with the inherited metadata and can continue upserting search attributes and memo from there. This means a long-lived polling workflow can accumulate metadata across generations without losing state when it sheds history.

```php
use function Workflow\V2\{activity, continueAsNew, upsertMemo, upsertSearchAttributes};
use Workflow\V2\Workflow;

class PollingWorkflow extends Workflow
{
    public function handle(int $iteration = 0)
    {
        $result = activity(PollActivity::class);

        upsertSearchAttributes(['iteration' => (string) $iteration, 'status' => 'polling']);
        upsertMemo(['last_result' => $result, 'iteration' => $iteration]);

        if ($this->shouldContinueAsNew()) {
            // The new run inherits all search attributes and memo
            return continueAsNew($iteration + 1);
        }

        return ['result' => $result, 'iteration' => $iteration];
    }
}
```

A parent that continues as new while child workflows it started are still open hands them to the continued run. See [Continue-as-new and open children](./child-workflows.md#continue-as-new-and-open-children).

For long-lived human-input or assistant loops, prefer the first-class
`$this->inbox()` / `$this->outbox()` [Message Streams](./message-streams.md)
facade. Pending stream messages and the cursor position move to the continued
run, while consumed messages remain on the original run as history evidence.
Workflow 2.20.1 and earlier left pending stream messages on the closed run
([workflow#1018](https://github.com/durable-workflow/workflow/issues/1018),
fixed in 2.20.2); see [Message Streams](./message-streams.md#continue-as-new).
