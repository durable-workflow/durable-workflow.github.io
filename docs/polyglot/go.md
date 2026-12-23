---
sidebar_position: 6
title: Go SDK
description: Use the Go SDK for Durable Workflow, its typed workflow, activity, signal, query and update API, and what it supports today.
tags:
  - Go
  - SDK
  - workers
  - polyglot
keywords:
  - Go SDK
  - Durable Workflow Go
  - go.durable-workflow.com/sdk
  - Go worker
  - Go workflow client
---

# Go SDK

Go SDK `%%artifact.goModuleVersion%%` is the current stable release
([release notes](%%artifact.goReleaseUrl%%)). Upgrading from v0? [Upgrading to
v1](https://github.com/durable-workflow/sdk-go/blob/v1.0.0/docs/upgrading-to-v1.md)
lists the changes since v0.33.

The Go SDK writes workflows, activities and workers in Go against the
same durable execution model and public protocol as the other SDKs. Workflow
code is plain Go: one input struct, one result, a `workflow.Context`, and
errors returned to the caller. The SDK replays every workflow task from
history, checks it against the recorded commands, and reports drift as a
typed failure.

- Module path: `go.durable-workflow.com/sdk`
- Documentation site: [go.durable-workflow.com](https://go.durable-workflow.com/)
- Source: [durable-workflow/sdk-go](https://github.com/durable-workflow/sdk-go)
- Go versions: the two most recent major releases, Go 1.26 and Go 1.27
- Runtime: a self-hosted native Server, or `dw server:start-dev`, that
  advertises worker protocol `1.20`

Use [What each SDK supports](/docs/capabilities/) to compare SDKs. This page
covers only what the Go SDK supports today.

## Packages {#packages}

| Import path | Contents |
| --- | --- |
| `go.durable-workflow.com/sdk` | Typed references (`Workflow`, `Activity`, `Signal`, `Query`, `Update`), `Unit`, the portable errors (`ApplicationError`, `ActivityError`, `ChildWorkflowError`) and the typed strings `RunStatus`, `ClosedReason` and `TimeoutKind`. The package name is `durableworkflow`; the examples import it as `dw`. |
| `go.durable-workflow.com/sdk/workflow` | Replay-safe workflow operations, futures, parallel groups, selection and `workflow.Context`. |
| `go.durable-workflow.com/sdk/worker` | The registry, the managed `Worker`, activity helpers, the offline replayer and the in-process test runner. |
| `go.durable-workflow.com/sdk/worker/interop` | Experimental adapters that replay histories recorded by another SDK. |
| `go.durable-workflow.com/sdk/client` | Starting and selecting runs, describing them and reading their history, sending signals, queries, updates, cancellation and termination, reading and writing workflow streams, Server discovery, and administering schedules and namespaces. The client never imports worker code. |
| `go.durable-workflow.com/sdk/payload` | `Codec` and the `Protector` interface for payload protection. |
| `go.durable-workflow.com/sdk/avro` | The shared Avro `Value` codec and its Go value mapping. |
| `go.durable-workflow.com/sdk/metrics` | The `Recorder` interface, `NoopRecorder` and the shared metric names. |
| `go.durable-workflow.com/sdk/tracecontext` | Attaching a W3C trace parent to a client request. |

The core module depends only on the Go standard library. These separate
modules have their own versions:

| Module | Latest | Contents |
| --- | --- | --- |
| `go.durable-workflow.com/sdk/workflowtest` | `v1.19.16` | Starts an isolated development server for tests. |
| `go.durable-workflow.com/sdk/payloadcrypto` | `v0.3.0` | An XChaCha20-Poly1305 keyring for `payload.Codec`. |
| `go.durable-workflow.com/sdk/otel` | `v0.4.0` | Adapts an OpenTelemetry meter to `metrics.Recorder` and creates task and attempt spans. |
| `go.durable-workflow.com/sdk/analyzer` | `v0.2.0` | The `workflowcheck` vet analyzer for replay-unsafe workflow code. |
| `go.durable-workflow.com/sdk/integrations/laravel` | `v0.13.0` | The [Laravel Go integration](#laravel-go). |

Payloads use the shared Avro `Value` format, so a Go worker exchanges inputs
and results with PHP, Python, Rust and TypeScript workers. Structs encode as maps keyed by
their `json` struct tags, with the same field rules as `encoding/json`.
`avro.Marshal`, `avro.Unmarshal` and `avro.ValueOf` expose the same mapping.

From v1.16.0, the binary Avro decoder enforces the limits that every Durable
Workflow SDK shares. One payload decodes to at most 1,048,576 values, counting
each value and each map key once, or it is refused with
`avro_value_limit_exceeded`. An array or map block that declares more items
than the bytes left in the frame is refused with
`avro_block_count_exceeds_input` before anything is allocated, and nesting
stays capped at 1,024 levels. `avro.DecodeOptions{MaxValues, MaxDepth}` sets
the limits for one decode, and `payload.Codec.DecodeOptions` sets them for a
client, a worker or an offline replay. `MaxDepth` can only lower the nesting
cap, and a lower limit also refuses payloads already recorded in histories.

## Install {#install}

Install the published release from your Go module:

```sh
%%artifact.goGetCommand%%
```

## Run your first workflow {#run-from-source}

New to Durable Workflow? Do the [Quickstart](/docs/quickstart/#choose-one-language)
first. It starts a Server and runs a complete Go program in a few minutes.
[Your second workflow](/docs/second-workflow/) then adds retries, a signal, a
worker restart and a code change.

A Go worker needs a `WorkerID`. Give every process its own, and keep it when the
process restarts. Running two processes with the same ID at once doesn't work.

## Name workflows and activities {#typed-references}

Every workflow, activity, signal, query and update has an explicit wire name,
bound to its Go types through a typed reference. Names never come from Go
function symbols, so renaming a function does not change history. A workflow
or activity written in another SDK is called by the same name.

The SDK trims names using the Server’s rules before using them on the wire.

```go
package orders

import dw "go.durable-workflow.com/sdk"

type OrderInput struct {
	OrderID string
}

type ChargeInput struct {
	OrderID string
}

type Approval struct {
	Approved bool
}

var (
	ProcessOrder = dw.Workflow[OrderInput, string]("orders.process")
	ChargeCard   = dw.Activity[ChargeInput, string]("orders.charge")
	Approve      = dw.Signal[Approval]("orders.approve")
	Status       = dw.Query[dw.Unit, string]("orders.status")
	SetNote      = dw.Update[Note, string]("orders.set-note")
)

type Note struct {
	Text string
}
```

Each input is one struct. Use `dw.Unit` when an operation takes no input or
returns no result.

## Workflows {#workflows}

A workflow is a function that takes a `workflow.Context` and the input
struct. Durable operations are functions in the `workflow` package:

| Operation | Behavior |
| --- | --- |
| `workflow.CallActivity(ctx, ref, input)` | Schedules a remote activity and waits for its typed result. |
| `workflow.CallActivityWithOptions(ctx, ref, input, options)` | Sets the activity queue, deadlines, retry policy and cancellation policy for this call. |
| `workflow.CallChildWorkflow(ctx, ref, input)` | Starts a child on the parent's queue and waits for its typed result. |
| `workflow.CallChildWorkflowWithOptions(ctx, ref, input, options)` | Starts a child with a workflow ID, task queue, retry policy, timeouts, and cancellation and parent-close policies. See [Child workflow options](#child-options) and [Cancellation](#cancellation). |
| `workflow.CallServiceOperation(ctx, ref, input, options)` | Calls a service operation, usually one in another namespace, and waits for its typed result. See [Service operations](#service-operations). |
| `workflow.Sleep(ctx, duration)` | Waits on a durable timer. The duration is a positive whole number of seconds. |
| `workflow.AwaitSignal(ctx, ref)` | Waits for the next input of a signal. |
| `workflow.AwaitCondition(ctx, options, predicate)` | Waits until a predicate over workflow state is true, with an optional timeout. |
| `workflow.SideEffect(ctx, callback)` | Records a nondeterministic value once and reuses it on replay. |
| `workflow.RandomInt64(ctx)`, `workflow.RandomUUID(ctx)` | Records a random `int64` or a lowercase version 4 UUID as a side effect. |
| `workflow.Patched(ctx, changeID)` | Replays a recorded patch decision. Staged activation requires a Native Server that negotiates protocol 1.24. |
| `workflow.DeprecatePatch(ctx, changeID)` | Keeps the version marker at a patch site after the legacy branch is removed. |
| `workflow.GetVersion(ctx, changeID, minSupported, maxSupported)` | Returns the version of a change point: `maxSupported` the first time a run reaches it, the recorded version on replay, and `workflow.DefaultVersion` for a run that passed it before the marker existed. See [Ranged versions](../features/versioning.md#get-version). |
| `workflow.ContinueAsNew(ctx, input)` | Closes the run and starts a fresh run of the same workflow on the same queue. |
| `workflow.ContinueAsNewWithOptions(ctx, options, input)` | Continues as another workflow type, on another task queue, or on the queue's promoted build. See [Continue As New](../features/continue-as-new.md). |
| `workflow.GetHistoryBudget(ctx)` | Records the Server's history budget for the run as a side effect, so a loop can continue as new when the Server recommends it. See [History budget](../features/continue-as-new.md#history-budget). |
| `workflow.UpsertMemo(ctx, entries)`, `workflow.UpsertSearchAttributes(ctx, updates...)` | Merge entries into the run's memo or search attributes. See [Memo and search attributes](#memo-and-search-attributes). |
| `workflow.ReceiveMessages(ctx, ref, maxItems)`, `workflow.ReceiveMessage(ctx, ref)` | Wait for the next messages on an inbound message stream. See [Message streams](#message-streams). |
| `workflow.Parallel`, `workflow.All`, `workflow.Select` | Run a group of durable waits together. See [Parallel groups and futures](#parallel-groups) and [First-completion selection](#selection). |
| `workflow.AppendStream`, `workflow.CloseStream`, `workflow.FailStream` | Emit to the run's named output streams. See [Workflow streams](#workflow-streams). |
| `ctx.Now()` | Returns the replayed workflow time. |
| `ctx.Logger()` | Returns the worker's `*slog.Logger` with the run and task identity. It drops records while history replays. |
| `ctx.WorkflowID()` | Returns the ID of the workflow instance. Every run of the instance, including each continue-as-new successor, has the same workflow ID. |
| `ctx.RunID()` | Returns the ID of the executing run. A continue-as-new successor gets a new run ID. |
| `workflow.WithValue(ctx, key, value)` | Attaches a workflow-scoped value that signal, update and query handlers can read. |
| `ctx.ReadOnly()` | Returns a `workflow.ReadOnlyContext` with the same clock, values, workflow ID and run ID. |

`ctx.WorkflowID()` and `ctx.RunID()` come from the Server's task for the run,
so every replay of the run sees the same values. Query and update handlers
read them from the same methods on `workflow.ReadOnlyContext`. Both are empty
outside a workflow execution, for example in a context built by a unit test.

```go
package orders

import (
	"time"

	"go.durable-workflow.com/sdk/workflow"
)

func processOrder(ctx workflow.Context, input OrderInput) (string, error) {
	approval, err := workflow.AwaitSignal(ctx, Approve)
	if err != nil {
		return "", err
	}
	if !approval.Approved {
		return "rejected", nil
	}
	if err := workflow.Sleep(ctx, 30*time.Second); err != nil {
		return "", err
	}
	return workflow.CallActivityWithOptions(ctx, ChargeCard, ChargeInput{OrderID: input.OrderID},
		workflow.ActivityOptions{
			StartToCloseTimeout: 30 * time.Second,
			RetryPolicy: &workflow.ActivityRetryPolicy{
				MaxAttempts: 5,
				Backoff:     []time.Duration{2 * time.Second},
			},
		})
}
```

Give every activity a time limit and a retry policy, as above. Without a policy
it is tried once, and one failure or one lost worker ends the workflow. See
[Activity options](../defining-workflows/activities.md#options).

Return the error from every durable operation straight away. The SDK uses it
to suspend the workflow at the operation and resume it on the next task.

Workflow code must be deterministic. Read the time with `ctx.Now()`, generate
random values with `workflow.RandomInt64`, `workflow.RandomUUID` or
`workflow.SideEffect`, and do I/O in activities. Replay returns the recorded
value, but a workflow task that is retried before it commits can generate a
new one. Do not start goroutines, use channels or `select` across durable
operations, or read the wall clock. The worker owns the goroutines of each
workflow task and replays the task cold from history. The
[`workflowcheck` analyzer](#workflowcheck) finds common violations.

`AwaitCondition` takes a stable `Key`, a `Revision` that changes when the
predicate's replay behavior changes, and an optional whole-second `Timeout`.
It returns `false` when the timeout expires before the predicate becomes
true. Signal handlers registered with `worker.RegisterSignal` run before each
re-evaluation:

```go
type approvedKey struct{}

func waitForApproval(ctx workflow.Context, _ dw.Unit) (bool, error) {
	approved := false
	ctx = workflow.WithValue(ctx, approvedKey{}, &approved)
	return workflow.AwaitCondition(ctx, workflow.ConditionOptions{
		Key: "orders.approved", Revision: "r1", Timeout: time.Hour,
	}, func() bool { return approved })
}

func applyApproval(ctx workflow.Context, input Approval) error {
	*ctx.Value(approvedKey{}).(*bool) = input.Approved
	return nil
}
```

### Child workflow options {#child-options}

`workflow.ChildWorkflowOptions` sets the child's workflow ID, task queue,
retries and timeouts, as well as its cancellation and parent-close policies:

```go
receipt, err := workflow.CallChildWorkflowWithOptions(ctx, ChargeOrder, order,
	workflow.ChildWorkflowOptions{
		WorkflowID:       "charge-" + order.ID,
		TaskQueue:        "payments",
		RetryPolicy:      &workflow.ChildWorkflowRetryPolicy{MaxAttempts: 3, Backoff: []time.Duration{10 * time.Second}},
		ExecutionTimeout: time.Hour,
		RunTimeout:       10 * time.Minute,
		TimeoutCleanup:   time.Minute,
	})
```

- `WorkflowID` replaces the Server-assigned ID. It needs a Server that
  advertises `child_workflow_explicit_id`; otherwise the workflow task fails
  with `child_workflow_explicit_id_unavailable` before anything is sent. An ID
  that another workflow in the namespace holds, open or closed, makes the
  Server refuse the completion with `child_workflow_id_unavailable`, and the
  retried task meets the same conflict, so use IDs that are unique to the
  call.
- `TaskQueue` runs the child on another queue. Empty uses the parent's queue.
- `RetryPolicy` starts a new run of the child after a failed run, up to
  `MaxAttempts` runs, waiting the `Backoff` durations between runs. The parent
  sees only the last run's outcome.
- `ExecutionTimeout` bounds the child across retries and continue-as-new
  runs, and `RunTimeout` bounds each run. A child that times out fails the
  parent's call with a `*dw.ChildWorkflowError`.
- `TimeoutCleanup` reserves cleanup time before the child's hard timeout, as
  `client.StartOptions.TimeoutCleanup` does for a start. It needs a timeout
  and a Server that advertises `timeout_cleanup`; otherwise the workflow task
  fails with `timeout_cleanup_unavailable`.

The options apply to `workflow.PrepareChildWorkflowWithOptions` too, and so
to children in `workflow.Parallel`, `workflow.All` and `workflow.Select`. See
[Child Workflows](../features/child-workflows.md#child-options).

### Memo and search attributes {#memo-and-search-attributes}

Workflow code changes its run's memo with `workflow.UpsertMemo` and its search
attributes with `workflow.UpsertSearchAttributes`:

```go
if err := workflow.UpsertMemo(ctx, map[string]any{"stage": "shipped", "draft": nil}); err != nil {
	return "", err
}
if err := workflow.UpsertSearchAttributes(ctx,
	workflow.SearchAttributeKeyword("Stage", "shipped"),
	workflow.SearchAttributeDatetime("ShippedAt", ctx.Now()),
	workflow.RemoveSearchAttribute("Attempts"),
); err != nil {
	return "", err
}
```

Each upsert merges into what the run already has. A `nil` memo value and
`workflow.RemoveSearchAttribute` remove a key. Each search attribute names its
type with its constructor: `SearchAttributeString`, `SearchAttributeKeyword`,
`SearchAttributeKeywordList`, `SearchAttributeInt`, `SearchAttributeFloat`,
`SearchAttributeBool` or `SearchAttributeDatetime`. An upsert doesn't wait: it
joins the workflow task's completion and is recorded as `MemoUpserted` or
`SearchAttributesUpserted`. Replay compares each upsert with the recorded one
and fails with `memo_update_mismatch`, `search_attribute_value_mismatch` or
`search_attribute_type_mismatch` when they differ. The worker registers
`memo_upserts` and `typed_search_attributes` where the Server advertises them
(Native 3.71.0); without them an upsert fails the workflow task. Releases
before v1.20.0 can't replay a history with these events. See
[Memo](../features/memo.md) and
[Search Attributes](../features/search-attributes.md).

## Parallel groups and futures {#parallel-groups}

`workflow.Parallel` runs branches in authored order up to their durable waits,
waits until every wait completes, then resumes the branches and returns their
results in the same order. Use the branch context passed to each callback.

```go
results, err := workflow.Parallel(ctx,
	func(ctx workflow.Context) (string, error) {
		return workflow.CallActivity(ctx, ChargeCard, ChargeInput{OrderID: "1042"})
	},
	func(ctx workflow.Context) (string, error) {
		return workflow.CallActivity(ctx, ChargeCard, ChargeInput{OrderID: "1043"})
	},
)
```

Each branch may call one activity, call one child workflow, sleep once, await
one condition, call `workflow.Parallel` once to nest a group, or return
immediately. A group may mix activities, child workflows and timers, but
condition waits can't share a group with them. A nested group's waits join the
enclosing group, and its results return to the branch that called it. Activity
retries stay inside the group. The first recorded terminal activity or child
failure, a `*dw.ActivityError` or `*dw.ChildWorkflowError`, returns at once
without resuming the other branches, unless the group names another
[failure policy](#parallel-failure-policies).

A `*workflow.Future[T]` is a durable operation prepared in the current
workflow execution:

- `workflow.PrepareActivity(ref, input)` and
  `workflow.PrepareActivityWithOptions(ref, input, options)` snapshot an
  activity call.
- `workflow.PrepareChildWorkflow(ref, input)` and
  `workflow.PrepareChildWorkflowWithOptions(ref, input, options)` snapshot a
  child workflow call. The first `Get`, `All` or `Select` starts the child.
- `workflow.PrepareTimer(duration)` prepares a durable timer with the same
  rules as `Sleep`.
- `workflow.PrepareSignal(ref)` prepares a wait for the next input of a
  signal, for `Select`. Its `Get` waits as `AwaitSignal` does.
- `future.Get(ctx)` starts the operation and waits for it. Later calls return
  the same result or failure.
- `workflow.All(ctx, futures...)` starts the pending futures as one group and
  returns their results in input order. The futures may mix activities,
  child workflows and timers, with the same rules as `workflow.Parallel`. A
  terminal failure ends the group and is kept on each future.

```go
first, err := workflow.PrepareActivity(ChargeCard, ChargeInput{OrderID: "1042"})
if err != nil {
	return "", err
}
second, err := workflow.PrepareActivity(ChargeCard, ChargeInput{OrderID: "1043"})
if err != nil {
	return "", err
}
charges, err := workflow.All(ctx, first, second)
```

From version 1.11.0, groups can hold child workflows, mix activities, child
workflows and timers, and nest. A grouped child takes no explicit cancellation
policy. From version 1.6.0, a workflow with [update handlers](#updates) can
use groups of activities, child workflows or timers; an update runs at the
group, before the branches resume. A group of condition waits still can't be
used in a workflow that has update handlers. When a group of activities or
timers receives [cooperative cancellation](#cancellation), it returns the
`*workflow.CancellationError`. A group of condition waits, or a group that
holds a child workflow, can't receive cancellation.

### Failure policies {#parallel-failure-policies}

`workflow.ParallelWithOptions` and `workflow.AllWithOptions` take a
`workflow.ParallelOptions` with a `FailurePolicy`, and
`workflow.ParallelSettled` and `workflow.AllSettled` wait for every member:

```go
_, err := workflow.ParallelWithOptions(ctx,
	workflow.ParallelOptions{FailurePolicy: workflow.ParallelCancelRemaining},
	reserveStock, chargeCard, holdTimer)

outcomes, err := workflow.ParallelSettled(ctx, quoteUPS, quoteDHL, quoteFedEx)
for _, outcome := range outcomes {
	if outcome.Err == nil {
		best = min(best, outcome.Value)
	}
}
```

| Policy | When a member fails |
| --- | --- |
| None, or `workflow.ParallelPropagate` | The group returns the first recorded failure at once. The other members keep running. |
| `workflow.ParallelCancelRemaining` | The Server cancels the group's open activities and timers, then the group returns the first failure. Grouped children take no cancellation policy, so they keep running. |
| `workflow.ParallelSettle` | The group waits until every member has an outcome, and returns each member's result or error as a `workflow.ParallelOutcome`. |

An explicit policy is recorded with the group, and replay checks it, so
`ParallelPropagate` is recorded where a group without a policy isn't. The
worker registers each policy the Server advertises in
`parallel_group_policies`; a policy the worker didn't register fails the
workflow task with `parallel_group_policy_unavailable` before anything is
sent. A nested `workflow.Parallel` call takes the outermost group's policy
and can't name its own, and groups of condition waits take none. See
[Choose a failure policy](../features/concurrency.md#failure-policy).

## First-completion selection {#selection}

`workflow.Select(ctx, futures...)` starts its futures together and returns a
`workflow.Selection` once the Server records the first one to finish. An
activity retry keeps the selection open, and replay uses the recorded winner.

```go
charge, err := workflow.PrepareActivity(ChargeCard, ChargeInput{OrderID: input.OrderID})
if err != nil {
	return "", err
}
deadline := workflow.PrepareTimer(30 * time.Second)
selection, err := workflow.Select(ctx, charge, deadline)
if err != nil {
	return "", err
}
if selection.Index() == 1 { // the timer won
	if err := selection.CancelLosers(); err != nil {
		return "", err
	}
	return "timed out", nil
}
return charge.Get(ctx)
```

`Index()` is the winner's position in the call. Read the winner's result or
failure with its own `Get`. `Get` on a losing future returns
`workflow.ErrSelectionLost`, which is marked `Experimental:` because a later
release may let it wait for the loser's outcome. `CancelLosers()` cancels the
losers that are still open; a loser that already settled keeps its outcome.
`Select` takes `workflow.Awaitable` values, which only `*workflow.Future`
implements, so one call can mix result types.

`Select` takes two futures, in either order, from these pairs:

- an activity and a timer, which needs Native Server 3.49.0 or later
  (`activity_timer_selection`);
- a child workflow and a signal, from version 1.11.0;
- two signals with different names, from version 1.11.0;
- a child workflow or a child group and a condition, from version 1.12.0;
- a child group and a signal, from version 1.12.0;
- a child workflow or a child group and a timer, and a timer and a
  condition, from version 1.17.0. These need Native Server 3.67.0 or later,
  which lists them in `selection_member_pairs`. With an older Server, `Select`
  over one of them returns an error before anything starts.

`workflow.PrepareCondition(options, predicate)` returns a condition future.
Its `Get` works as `AwaitCondition` does: true when the predicate holds, false
when the timeout expires first. In a selection, a signal that leaves the
predicate false reopens the same wait with the rest of its timeout, and a
predicate that is already true wins at once.
`workflow.PrepareChildGroup(futures...)` groups child workflow futures into
one member. It wins when its last child completes, or at its first child
failure, and its `Get` returns the results in order.

```go
approval, err := workflow.PrepareCondition(workflow.ConditionOptions{Timeout: time.Hour}, func() bool { return state.approved })
if err != nil {
	return "", err
}
first, err := workflow.PrepareChildWorkflow(Review, ReviewInput{Reviewer: "a"})
if err != nil {
	return "", err
}
second, err := workflow.PrepareChildWorkflow(Review, ReviewInput{Reviewer: "b"})
if err != nil {
	return "", err
}
reviews, err := workflow.PrepareChildGroup(first, second)
if err != nil {
	return "", err
}
selection, err := workflow.Select(ctx, approval, reviews)
```

Other combinations return an error before anything starts. A losing child, or
the children of a losing group, keep running under their parent-close policy.
A losing signal wait stays open: the next `AwaitSignal` of that name receives
the signal's next input. A losing condition isn't evaluated again. A timer
that loses to a child, a group or a condition keeps running until
`CancelLosers` cancels it. `CancelLosers` cancels only activity and timer
losers, and returns an error when the loser is a child, a group, a signal or
a condition. From version
1.6.0, the workflow may have update handlers, except in a selection with a
condition member. An activity and timer selection that is waiting when the run
receives [cooperative cancellation](#cancellation) returns the
`*workflow.CancellationError`. A selection with a child, group, signal or
condition member can't receive cancellation.

## Activities {#activities}

On Native Server 3.35.0 and later, newly scheduled remote activities without a start-to-close, schedule-to-close or heartbeat timeout have a one-hour default attempt deadline. See the [namespace setting and deadline rules](../defining-workflows/activities.md#options). Without a retry policy, an activity gets [one attempt](../defining-workflows/activities.md#options).

An activity is an ordinary Go function that takes a `context.Context` and an
input struct. It can do I/O, call other services and block.

```go
func chargeCard(ctx context.Context, input ChargeInput) (string, error) {
	worker.ActivityLogger(ctx).Info("charging card", "order", input.OrderID)
	if err := worker.RecordActivityHeartbeat(ctx, worker.ActivityProgress{Message: "authorizing"}); err != nil {
		return "", err
	}
	return "charge-" + input.OrderID, nil
}
```

- **Heartbeats.** `worker.RecordActivityHeartbeat` reports progress and
  renews the task lease when the Server advertises lease renewal. The
  attempt's execution deadline stays fixed. It returns
  `worker.ErrActivityHeartbeatUnavailable` when the context has no heartbeat
  sender, for example outside an activity callback, and
  `worker.ErrActivityHeartbeatTooLarge` when the progress exceeds the
  advertised payload limit.
- **Resume from the last heartbeat.** `worker.LastActivityHeartbeat(ctx)`
  returns a `*worker.ActivityHeartbeatCheckpoint` with the `Details` and
  `RecordedAt` of the last heartbeat with details that an earlier attempt
  recorded, or nil on a first attempt. The worker declares
  `activity_heartbeat_resume` where the Server advertises it. Elsewhere, such
  as in a local activity, the call returns
  `worker.ErrActivityHeartbeatResumeUnavailable`. See
  [Resume from the last heartbeat](../features/heartbeats.md#acknowledged-checkpoint).
- **Cancellation and deadlines.** The activity context ends when the attempt
  stops. `context.Cause(ctx)` tells you why: `worker.ErrActivityCancelled`
  when the Server cancels the attempt, `worker.ErrActivityWorkerLost` when
  the Server refuses the worker's claim, `worker.ErrWorkerShutdown` when the
  worker stops, or a `*worker.ActivityTimeoutError` with the timeout `Kind`.
- **Attempt identity.** `worker.ActivityInfoFromContext(ctx)` returns the
  `TaskID`, `ExecutionID` (shared by retries), `AttemptID`, `AttemptNumber`,
  `WorkflowID`, `RunID` and `WorkerID` of the current attempt, for remote and
  local activities. `WorkflowID` and `RunID` name the workflow and run that
  scheduled the activity; `WorkflowID` is empty when the Server omits it. For
  example, `info.WorkflowID + "/" + info.ExecutionID` is a key for an external
  system that stays the same on every retry. `worker.ActivityLogger(ctx)`
  returns a logger with that identity.
- **Progress.** `worker.ActivityProgress` has optional `Message`, `Current`,
  `Total`, `Unit` and a JSON `Details` object or array. A zero value records a
  heartbeat without progress.

Set routing, deadlines and retries for one call with
`workflow.CallActivityWithOptions` or `workflow.PrepareActivityWithOptions`:

```go
receipt, err := workflow.CallActivityWithOptions(ctx, ChargeCard, ChargeInput{OrderID: input.OrderID},
	workflow.ActivityOptions{
		TaskQueue:              "payments",
		StartToCloseTimeout:    30 * time.Second,
		ScheduleToCloseTimeout: 10 * time.Minute,
		RetryPolicy: &workflow.ActivityRetryPolicy{
			MaxAttempts:            5,
			Backoff:                []time.Duration{1 * time.Second, 2 * time.Second, 4 * time.Second, 8 * time.Second},
			NonRetryableErrorTypes: []string{"CardDeclined"},
		},
	})
```

`ActivityOptions` also has `ScheduleToStartTimeout`, `HeartbeatTimeout` and
`CancellationPolicy`. An empty `TaskQueue` uses the workflow's queue, a zero
timeout leaves that deadline to the Server, and nonzero timeouts and backoff
entries must be whole seconds. `MaxAttempts` counts every attempt, and zero
means one. [Activity options across SDKs](../defining-workflows/activities.md#options) maps each
field to the other SDKs.

## Local activities {#local-activities}

A local activity runs inside the workflow task, on the worker that holds it,
instead of going through an activity queue. Use one for short work that does
not need its own queue or worker, such as a cache read or a quick validation.
The worker must opt in, and the activity must be registered on the same
worker:

```go
running := worker.New(&registry, worker.Config{TaskQueue: "orders", LocalActivities: true})

// In the workflow:
reserved, err := workflow.CallLocalActivityWithOptions(ctx, reserve, order, workflow.LocalActivityOptions{
	StartToCloseTimeout: 10 * time.Second,
	RetryPolicy:         &workflow.ActivityRetryPolicy{MaxAttempts: 3},
})
```

The worker runs every attempt inline and renews the workflow task's lease
while it runs. It sends the outcome and each attempt with the task's
completion. The Server records the same activity events a remote activity
gets, marked local, and a later task replays the outcome without running the
activity again. The outcome resolves in the same task, so a local activity
does not advance `ctx.Now()`.

- With no timeout set, an attempt gets a one-hour start-to-close timeout.
  `ScheduleToCloseTimeout` bounds all attempts and their backoff. A policy
  can allow at most 100 attempts.
- A failure reaches the workflow as `*dw.ActivityError`, as for a remote
  activity.
- If the claim ends while an activity runs, the worker reports nothing, and
  the Server gives the task to a worker that runs it again. Make local
  activities safe to repeat.
- Registration fails with `local_activities_unavailable` on a Server that
  does not advertise local activities.
- A worker with a payload `Protector` refuses local activities, and a
  `workflow.Select` can't hold one.

From version 1.13.0, a local activity can also run inside a
[cancellation scope](#cancellation-scopes) or a `workflow.Parallel` branch.
These use Native's prepared path. That needs a worker with cooperative
cancellation and a Server that advertises `prepared_local_activities`, and
`prepared_local_activity_groups` for `Parallel`.

- **Attempts.** The Server admits each attempt before its callback runs, and
  records its heartbeats and outcome as they happen. A retry ends the
  workflow task, and the next task runs the next attempt after its backoff.
  An attempt that a stopped or lost worker left running is recorded as
  interrupted once its lease runs out, and retried if attempts remain.
- **Cancellation.** `LocalActivityOptions.CancellationPolicy` sets what a
  scope's cancellation does to a running local activity.
  `workflow.ActivityCancellationTryCancel`, the default, cancels the
  callback's context without waiting. `workflow.ActivityCancellationWaitForStop`
  delivers the cancellation after the callback returns.
- **Order.** A scope or a `Parallel` group can't follow a root local activity
  in the same workflow task. Put a durable wait between them, or put the
  earlier activity in a scope.

## Worker sessions {#worker-sessions}

From version 1.14.0, a worker session runs a series of activities on one
worker. Use one for work that shares something a single process holds, such
as files on its disk or a model in its memory. Workers opt in, and list what
they offer:

```go
running := worker.New(&registry, worker.Config{
	TaskQueue:           "documents",
	WorkerSessions:      true,
	SessionCapabilities: []string{"fs:documents"},
})
```

The workflow names the session on each activity that must run there:

```go
session := &workflow.WorkerSessionOptions{
	ID:           "documents:" + job.ID, // one session per run
	Requirements: []string{"fs:documents"},
}
options := workflow.ActivityOptions{
	StartToCloseTimeout:    time.Minute,
	ScheduleToStartTimeout: 5 * time.Minute,
	WorkerSession:          session,
}
path, err := workflow.CallActivityWithOptions(ctx, download, job, options)
if err != nil {
	return "", err
}
// Runs on the worker that downloaded the file.
return workflow.CallActivityWithOptions(ctx, convert, path, options)
```

Worker sessions need Native 3.62.0 or later. Registration fails when
`WorkerSessions` is set and the Server doesn't advertise them. Set it on the
workflow worker too.

- **Holding a session.** The first activity the Server admits creates the
  session for the worker that polls it. That worker holds the session and
  renews its lease between activities too, until the session is closed or its
  TTL passes. The lease is two minutes and the TTL 30 minutes by default. The
  Server gives the session's later activities only to its holder.
  `MaxConcurrentWorkerSessions` caps the sessions a worker holds, 10 by
  default.
- **Closing a session.** An activity closes its session with
  `worker.CloseWorkerSession(ctx)`. The worker closes it when the activity
  returns, before it reports the outcome. A worker that stops closes the
  sessions it holds before it deregisters.
- **Losing the holder.** The session's lease expires, or Native marks it
  orphaned once the worker's registration goes stale. The next worker that
  polls the session's next activity takes it over and must rebuild what the
  lost worker held, unless `NoReacquire` is set. A running activity whose
  session is lost stops with a cause that matches both
  `worker.ErrActivityWorkerLost` and `worker.ErrWorkerSessionLost`.
- **Activities that never start.** An activity in a closed session, one past
  its TTL, or one whose holder was lost with `NoReacquire` set never starts.
  It ends at its schedule-to-start or schedule-to-close timeout, so give
  session activities one of those timeouts.
- **Replay.** Native records each activity's session, and replay refuses a
  changed or removed session with `activity_identity_mismatch`.

## Register and run a worker {#worker}

Bind each reference to its handler in a `worker.Registry`, then run a
`worker.Worker` on a task queue. Before the worker polls, registration
refuses invalid wire names, inputs that are not structs, nil handlers,
duplicate names and alias collisions. A collision error names both
registration sites.

The Go SDK reads no environment variables. The examples below read the
[names shared by every SDK](./sdk-environment.md) and pass the values in.

```go
package main

import (
	"context"
	"errors"
	"log"
	"os"
	"os/signal"
	"syscall"
	"time"

	"go.durable-workflow.com/sdk/worker"
	"go.durable-workflow.com/sdk/workflow"
)

func main() {
	ctx, stop := signal.NotifyContext(context.Background(), os.Interrupt, syscall.SIGTERM)
	defer stop()

	var registry worker.Registry
	if err := worker.RegisterWorkflow(&registry, ProcessOrder, processOrder); err != nil {
		log.Fatal(err)
	}
	if err := worker.RegisterSignal(&registry, ProcessOrder, Approve, func(workflow.Context, Approval) error { return nil }); err != nil {
		log.Fatal(err)
	}
	if err := worker.RegisterActivity(&registry, ChargeCard, chargeCard); err != nil {
		log.Fatal(err)
	}

	w := worker.New(&registry, worker.Config{
		Endpoint:        os.Getenv("DURABLE_WORKFLOW_SERVER_URL"),
		Token:           os.Getenv("DURABLE_WORKFLOW_AUTH_TOKEN"),
		TaskQueue:       "orders",
		WorkerID:        "orders-worker-1",
		ShutdownTimeout: 20 * time.Second,
	})
	if err := w.Run(ctx); err != nil && !errors.Is(err, context.Canceled) {
		log.Fatal(err)
	}
}
```

`Run` registers the worker, polls workflow, activity and query tasks, and
returns after the worker has drained and deregistered. It runs up to
`MaxConcurrentWorkflowTasks` workflow tasks and `MaxConcurrentActivityTasks`
activity tasks at once (10 each by default; set 1 for serial execution).
Each kind keeps one long poll open and claims the next task while earlier
ones run, so activity handlers must be safe for concurrent use. When `ctx`
ends or `Stop(ctx)` is called, the worker stops polling, gives running tasks
`ShutdownTimeout` (20 seconds by default) before cancelling them with
`worker.ErrWorkerShutdown`, waits for their reports, and deregisters. A
worker runs once.

`Config` also takes:

| Field | Purpose |
| --- | --- |
| `Namespace` | The namespace, `default` when empty. |
| `BuildID` | Registers the worker with a build ID, up to 255 bytes. When the live workers for a workflow type on the queue report exactly one build ID, the Server pins each new run of that type to it, and only workers with that build ID claim the run. Empty registers an unversioned worker. See [Keep old runs on old workers](./worker-build-id-rollout.md#build-ids). |
| `HTTPClient` | Overrides the HTTP transport and redirect handling. |
| `PollTimeout` | How long the Server may hold a poll open. Zero uses one second, a negative value requests an immediate poll, and other values are whole seconds up to one minute. |
| `Logger`, `Metrics` | A `*slog.Logger` and a [`metrics.Recorder`](#metrics). |
| `WorkflowWarningAfter` | Logs a warning when workflow code runs longer than this without reaching a durable operation. The default is five seconds. |
| `WorkflowDebugger` | Suppresses those warnings while you step through workflow code. Lease deadlines still apply. |
| `SupportedPatchIDs` | The staged changes this worker can replay. Nil leaves staged patch negotiation off. |
| `OnRegistered` | Called with the registered workflow and activity names after the Server confirms registration. |
| `PayloadCodec` | Opens protected inputs and seals new payloads. See [Payload protection](#payload-protection). |
| `Interceptors` | Wrap each workflow task and activity attempt, outermost first. An interceptor can't change what a workflow records or hide a failed attempt. See [Tracing](#tracing). |
| `StartWorkflowTrace` | Receives the trace context of each workflow claim. See [Tracing](#tracing). |
| `WorkerSessions`, `MaxConcurrentWorkerSessions`, `SessionCapabilities` | Hold worker sessions, from version 1.14.0. See [Worker sessions](#worker-sessions). |
| `StickyExecution`, `StickyCacheSize` | Keep each run's history between workflow tasks, from version 1.13.0. See [Sticky execution](#sticky-execution). |

Registration also reports the SDK version, such as
`durable-workflow-go/1.1.0`, read from the binary's module information. The
Server shows it in worker listings and the task-queue build-ID view.

`WorkerID` is required, and belongs to one live process. If you run several
workers, give each its own ID, or they interfere with each other's activities.

Reusing a `WorkerID` supersedes the previous incarnation's fence in the same
namespace. For scripts and tests, `worker.Register` returns a `Registration`
whose `RunOneWorkflow`, `RunOneActivity`, `RunOneQuery` and
`RunOneUpdateValidation` methods handle one task each, and `Deregister`
releases it. `Registry.HandlerTypes` and `Registry.ActivityTypes` list the
names a registry advertises, including aliases.

Use `worker.RegisterWorkflowWithOptions` with
`WorkflowRegistrationOptions{Revision: ...}` to give a workflow an authored
replay revision. The same options carry `Aliases`, and
`worker.RegisterActivityWithOptions` takes `ActivityRegistrationOptions{Aliases: ...}`.
Keep the revision when an equivalent build moves or
recompiles the workflow, and change it after an intentional change to its
replay behavior.

### Sticky execution {#sticky-execution}

From version 1.13.0, set `StickyExecution` to keep each run's history in the
worker between workflow tasks. This needs a Server that advertises
`sticky_execution` and `sticky_history_suffix`. The worker reports the last
event it replayed with each completion. The run's next task on the same worker
then carries only the newer events.

The worker still replays the whole history from the start, so workflow
results don't change. It reads the whole history again in three cases:
- the cached events don't end where the new ones start;
- the Server replays the run cold, because another worker took it or its
  affinity expired;
- the run's entry was evicted.

On a Server without these capabilities, the worker logs that and runs without
the cache.

`StickyCacheSize` bounds the cache by runs. The default is 100, and the least
recently used run is evicted first. The cache also keeps at most 16 MiB of
history in total, and an entry expires after 300 seconds. A run's entry is
dropped when the run closes, when a task doesn't complete, and when the
worker stops.

## Start a workflow with the client {#client}

```go
sdk, err := client.New(client.Config{
	Endpoint: os.Getenv("DURABLE_WORKFLOW_SERVER_URL"),
	Token:    os.Getenv("DURABLE_WORKFLOW_AUTH_TOKEN"),
})
if err != nil {
	return err
}
handle, err := client.Start(ctx, sdk, ProcessOrder, client.StartOptions{
	WorkflowID: "order-1042",
	TaskQueue:  "orders",
}, OrderInput{OrderID: "1042"})
if err != nil {
	return err
}
result, err := handle.Result(ctx)
```

`client.Start` returns a `*client.Handle` for the selected run, with its
`WorkflowID` and `RunID`. `Result` waits for the run to close and decodes the
typed result. `client.Config` also takes `Namespace`, `HTTPClient`, `Logger`
and `Metrics`. When `HTTPClient` is omitted, the client refuses redirects.

To start a workflow by name, for example one registered by another SDK, use
`sdk.StartNamed(ctx, name, options, arguments...)`, which returns a
`*client.Handle[any]`.

### Start options {#start-options}

`client.StartOptions` also sets the duplicate policy, the workflow timeouts, a
memo and search attributes for the run it starts. Each field is sent only when
it is set, so the Server's defaults apply to the others:

```go
handle, err := client.Start(ctx, sdk, ProcessOrder, client.StartOptions{
	WorkflowID:       "order-1042",
	TaskQueue:        "orders",
	DuplicatePolicy:  client.DuplicatePolicyUseExisting,
	ExecutionTimeout: 24 * time.Hour,
	RunTimeout:       time.Hour,
	Memo:             map[string]any{"source": "checkout"},
	SearchAttributes: map[string]any{"Region": "eu"},
}, OrderInput{OrderID: "1042"})
if err != nil {
	return err
}
if handle.StartOutcome == client.StartOutcomeReturnedExistingActive {
	// order-1042 already had an open run, and the handle selects it.
}
```

- `DuplicatePolicy` decides what happens when the workflow ID already has a
  run. `client.DuplicatePolicyFail` (`fail`), the Server's default when the
  field is unset, refuses the start with a `*client.Error` whose `Code` is
  `instance_already_started` (HTTP 409). `client.DuplicatePolicyUseExisting`
  (`use-existing`) returns the open run instead, which keeps its input,
  timeouts, memo and search attributes. A workflow ID whose run has closed is
  refused under either policy. See
  [Duplicate policy](../defining-workflows/starting-workflows.md#duplicate-policy).
- `ExecutionTimeout` bounds the whole workflow execution, across every run
  including continue-as-new successors. `RunTimeout` bounds the run. Each is a
  `time.Duration` of whole seconds, from 1 to 3,153,600,000 seconds. See
  [Timeouts](../features/timeouts.md#workflow-timeouts).
- `Memo` is a `map[string]any` recorded with the run but not indexed. The
  Server refuses an invalid memo with `workflow_memo_validation_failed`. See
  [Memo](../features/memo.md).
- `SearchAttributes` is a `map[string]any` indexed with the run, so a
  [list filter](#list-workflows) can find it. The Server refuses invalid
  values with `validation_failed`. See
  [Search Attributes](../features/search-attributes.md).
- `TimeoutCleanup` reserves the last part of a timeout for the workflow to
  clean up, in whole seconds from 1 to 86,400 and shorter than each timeout
  that is set. The Server needs an execution or run timeout to reserve it
  from. Without a Server that advertises `timeout_cleanup`, the start returns
  a `*client.Error` whose `Code` is `timeout_cleanup_unavailable`. See
  [Deadline-triggered cleanup](../features/timeouts.md#timeout-cleanup).

`Handle.StartOutcome` is `client.StartOutcomeStartedNew` for a new run, or
`client.StartOutcomeReturnedExistingActive` for an open run that `use-existing`
returned. It is empty on a handle from `SelectRun` or `SelectWorkflow`.

When Native Server refuses a duplicate start, it records a `StartRejected`
event on the open run. From v1.19.0, replay skips that event, so the run
carries on.

### Select a run {#select-a-run}

To address a run you did not start in this process, select it:

```go
handle, err := client.SelectWorkflow[string](ctx, sdk, "order-1042")
if err != nil {
	return err
}
description, err := handle.Describe(ctx)
if err != nil {
	return err
}
if description.Status == dw.RunStatusWaiting {
	// the run is open and waiting
}
```

`client.SelectWorkflow` resolves the workflow's current run with one request.
An unknown workflow returns a `*client.Error` with `Code`
`instance_not_found`. The handle keeps that run, so call `SelectWorkflow`
again to follow a continue-as-new. `client.SelectRun(sdk, workflowID, runID)`
binds IDs you already have without a request.

`Handle.Describe` reads a run's status without waiting for it to close. The
`client.Description` has `WorkflowID`, `RunID`, `WorkflowType`, `TaskQueue`,
`Status`, `ClosedReason`, `Closed` and `CurrentRun`. `Status` is a
`dw.RunStatus` (`RunStatusPending`, `RunStatusRunning`, `RunStatusWaiting`,
`RunStatusCompleted`, `RunStatusFailed`, `RunStatusCancelled`,
`RunStatusTerminated`), and `ClosedReason` is a `dw.ClosedReason`
(`ClosedReasonCompleted`, `ClosedReasonContinued`, `ClosedReasonFailed`,
`ClosedReasonTimedOut`, `ClosedReasonCancelled`, `ClosedReasonTerminated`).
A newer Server can report a value that this release does not name.
`description.Memo()` and `description.SearchAttributes()` return the run's
current memo and search attributes, including upserts from workflow code.

### List workflows {#list-workflows}

`sdk.ListWorkflows(ctx, options)` reads one page of the namespace's runs,
newest first. Filter by `WorkflowType`, by `Status`
(`client.StatusBucketRunning`, `client.StatusBucketCompleted` or
`client.StatusBucketFailed`) or with a visibility `Query`, and choose a
`PageSize` from 1 to 200 (50 by default). Pass the page's `NextPageToken` back
in `client.ListOptions` for the next page, or range over `sdk.Workflows` to
follow every page:

```go
for summary, err := range sdk.Workflows(ctx, client.ListOptions{Status: client.StatusBucketRunning}) {
	if err != nil {
		return err
	}
	handle, err := client.SelectRun[string](sdk, summary.WorkflowID, summary.RunID)
	if err != nil {
		return err
	}
	// use handle
}
```

A `client.WorkflowSummary` has the `WorkflowID`, `RunID`, `WorkflowType`,
`BusinessKey`, `TaskQueue`, `Status`, `StatusBucket`, `Closed`, `BuildID`,
`StartedAt` and `ClosedAt`. `sdk.ListRuns(ctx, workflowID, options)` and
`sdk.Runs` list the runs of one workflow, including those it continued as new,
oldest first or with `NewestFirst`. Native Server 3.61.0 refuses a whole list
page that would contain a run pinned to a worker build with a
`*client.Error` whose `Code` is `unqualified_build_visibility`
([server#1791](https://github.com/durable-workflow/server/issues/1791));
`ListRuns` still lists such runs.

### Redrive a failed run {#redrive}

`handle.Redrive` continues a failed run in a new run of the same workflow. The
new run reuses the failed run's completed activity results, timers, side
effects and version markers, then runs the failed activity again:

```go
next, receipt, err := handle.Redrive(ctx, client.RedriveOptions{RequestID: "after-fix-42"})
if err != nil {
	return err
}
result, err := next.Result(ctx) // receipt.ResumeStepSequence is the step that runs again
```

Redrive needs SDK version 1.5.0 or later on both the client and the workers.
The Server redrives a run that failed because the workflow returned an
activity failure, alone or wrapped. It compares workflow definitions by
revision, so register the workflow with
`worker.WorkflowRegistrationOptions.Revision` and keep that revision on the
queue's workers; otherwise the refusal's `Code` is
`workflow_definition_unavailable_or_changed`. The optional `RequestID`, up to
191 characters, makes a retry safe: redriving the same run with the same
request ID returns its existing successor. Other refusals are a
`*client.Error` whose `Code` names the reason:

| `Code` | Meaning |
| --- | --- |
| `run_not_failed` | The run did not fail. |
| `service_redrive_history_not_qualified` | The run applied an update before it failed. |
| `unrecorded_failure_boundary` | The run failed on a worker older than 1.5.0, which recorded no failed step. |

### Repair a run {#repair}

`handle.Repair` asks the Server to recover the selected open run when its
progress depends on a task that is missing, overdue, held by an expired lease
or blocked on replay. Use it after you deploy a fixed worker for a run whose
workflow task failed replay:

```go
receipt, err := handle.Repair(ctx)
if err != nil {
	return err
}
if receipt.Outcome == client.RepairNotNeeded {
	// The run already had the task it needed.
}
```

The receipt has the `CommandID` and an `Outcome` of `client.RepairDispatched`
or `client.RepairNotNeeded`. A run that already closed is refused with a
`*client.Error` whose `Code` is `run_not_active`, and a run that is no longer
current with `historical_run_command_rejected`. See
[Repair](../failures-and-recovery.md#repair).

### Read run history {#run-history}

From version 1.21.0, `handle.HistoryEvents` yields every recorded event of the
selected run and reads the pages as it goes:

```go
for event, err := range handle.HistoryEvents(ctx, client.HistoryOptions{PageSize: 200}) {
	if err != nil {
		return err
	}
	fmt.Println(event.Sequence, event.EventType, event.FailureType)
}
```

`handle.History(ctx, options)` reads one page. Pass its `NextPageToken` back in
`client.HistoryOptions` for the next page. `PageSize` is from 1 to 1,000, 100
by default. A `client.HistoryEvent` has the `Sequence`, `EventType`,
`Timestamp`, the `Principal` that caused it, and the raw JSON `Payload`, whose
workflow and activity values stay encoded. For a failed, retried or timed out
activity attempt, `FailureType` names the failure and `TimeoutKind` the
timeout.

The iteration ends at the last event recorded so far, also while the run is
open. A run whose history retention pruned has no events, and `History` reports
`Complete` false for it. To replay a run, export it instead; see
[Replay](#replay).

### Discover the Server {#discover-the-server}

From version 1.21.0, `sdk.ClusterInfo` reads the Server's version, protocol
versions and capabilities, and whether the client's namespace exists:

```go
info, err := sdk.ClusterInfo(ctx)
if err != nil {
	return err
}
if !info.Namespace.Exists {
	return fmt.Errorf("Server %s has no namespace %s", info.Version, info.Namespace.Name)
}
if info.HasCapability("message_streams") {
	// This Server accepts message stream appends.
}
```

Some capabilities are booleans, and others are objects or lists, so
`info.Capabilities` holds each one as raw JSON. `HasCapability` reports true
for `true` and for an object with `"supported": true`. `info.Raw` holds the
whole answer.

### Administer namespaces {#namespaces}

From version 1.21.0, a client with an `admin` credential creates, changes and
deletes namespaces, whichever namespace its own `Config` names:

```go
_, err := sdk.CreateNamespace(ctx, "billing", client.CreateNamespaceOptions{
	Description:           "Invoices and refunds",
	RetentionDays:         14,
	MaxWorkflowRunTimeout: 24 * time.Hour,
})
if err != nil {
	return err
}

noMaximum := time.Duration(0)
namespace, err := sdk.UpdateNamespace(ctx, "billing", client.NamespaceUpdate{
	RetentionDays:         30,
	MaxWorkflowRunTimeout: &noMaximum,
})
```

| Method | What it does |
| --- | --- |
| `ListNamespaces`, `DescribeNamespace` | Read the configuration. An `operator` credential is enough. |
| `CreateNamespace` | Creates a namespace. `RetentionDays` is 30 when zero. |
| `UpdateNamespace` | Changes the settings you set and leaves the others. A pointer to a zero duration restores the Server's default activity timeout or clears a workflow timeout maximum. |
| `SetNamespaceExternalStorage` | Replaces the [external payload storage](../features/external-payload-storage.md) policy. Native Server accepts the `local` driver. |
| `DeleteNamespace` | Deletes the namespace with its workflows, histories, schedules and stored payloads, and returns the counts. It can't be undone. |

A refusal is a `*client.Error` whose `Code` is, for example,
`namespace_already_exists`, `namespace_not_found` or
`invalid_namespace_definition`. The methods don't retry. See
[Namespace contract](./namespace-auth-workers.md#namespace-contract).

### Schedules {#schedules}

`sdk.CreateSchedule` creates a schedule that starts a workflow at every cron
or interval time in `Spec`. A `ScheduleAction` names the workflow, its task
queue and its input. Build one with `client.ScheduleWorkflow` for a typed
reference, or `client.ScheduleNamedWorkflow` for a workflow defined elsewhere:

```go
action, err := client.ScheduleWorkflow(nightlyReport, "reports", ReportInput{Region: "eu"})
if err != nil {
	return err
}
schedule, err := sdk.CreateSchedule(ctx, client.ScheduleOptions{
	ID:            "nightly-report",
	Spec:          client.ScheduleSpec{CronExpressions: []string{"0 3 * * *"}, Timezone: "Europe/Budapest"},
	Action:        action,
	OverlapPolicy: client.ScheduleOverlapSkip,
})
```

`sdk.Schedule(id)` binds an existing schedule without a request. A handle
can do the following:

- `Describe`, `Update` and `Delete` the schedule;
- `Pause` and `Resume` it;
- `Trigger` a fire now, or `Backfill` the fires of a past time range;
- page its audit `History`, which outlives the schedule.

`sdk.ListSchedules` pages the namespace's schedules, filtered by status,
workflow type or a visibility query. Intervals, jitter and timeouts are whole
seconds. Inside a run that a schedule started, `workflow.ScheduleOriginOf(ctx)`
returns the schedule ID, occurrence time and trigger number of the fire.
Schedules need SDK version 1.10.0 or later; earlier workers could not replay a
run that a schedule started.

### Version usage {#version-usage}

`sdk.WorkflowVersionUsage` reports which runs of a workflow type recorded a
version of one change point below a proposed minimum. Use it to decide when
you can remove the old branch of a change point, such as a `workflow.Patched`
check:

```go
page, err := sdk.WorkflowVersionUsage(ctx, client.VersionUsageOptions{
	WorkflowType: "orders.approval",
	ChangeID:     "pricing",
	MinVersion:   1,
})
if err != nil {
	return err
}
// page.Counts.Legacy and page.Counts.Unknown runs may still need the old branch.
```

Each `client.VersionUsageRun` is `legacy` (below the minimum), `current`, or
`unknown` with an `UnknownReason` (`marker_absent`, `history_unavailable` or
`history_invalid`). Treat an unknown run as one that may still need the old
branch. Filter with `State`, choose a `PageSize` from 1 to 200 (50 by
default), and pass `NextPageToken` back for the next page. The report is a
live read. It needs a Server that advertises `workflow_version_usage` (Native
3.12.0 and later) and an operator or admin token; otherwise the call returns a
`*client.Error` whose `Code` is `workflow_version_usage_unavailable`.

## Signals {#signals}

Declare a signal on its workflow with `worker.RegisterSignal` so the Server
admits it, then send it from the client:

```go
err := client.Signal(ctx, handle, Approve, Approval{Approved: true})
```

In workflow code, `workflow.AwaitSignal` returns the next input directly. A
signal handler registered for an `AwaitCondition` wait runs synchronously
with the workflow's values and cannot issue durable operations.

To make a signal safe to retry after an uncertain outcome, give it a request
key. `client.SignalWithRequestID(ctx, handle, ref, input, requestID)` returns
a `client.SignalReceipt` with the `CommandID`, and `Retained` is true when the
Server returned the receipt of an earlier submission with the same key. The
Server must retain command request keys; `sdk.SupportsCommandRequestKeys(ctx)`
checks for it, and without it the call returns a `*client.Error` with `Code`
`command_request_keys_unavailable`.

When the retry can happen in another process, prepare the signal once and
save it:

```go
prepared, err := client.PrepareSignal(handle, Approve, Approval{Approved: true}, "approve-1042")
if err != nil {
	return err
}
saved, err := json.Marshal(prepared) // store this before the first Submit
if err != nil {
	return err
}

var restored client.PreparedSignal
if err := json.Unmarshal(saved, &restored); err != nil {
	return err
}
receipt, err := restored.Submit(ctx, sdk)
```

The saved value keeps the destination, the request key and the encoded input,
not the credentials. `Submit` sends it to the original Server and namespace
with the client's current token. With [payload protection](#payload-protection),
a keyed signal must be prepared: `SignalWithRequestID` returns
`client.ErrPreparedCommandRequired`, so that every retry sends the original
ciphertext.

A signal can arrive before the workflow waits for it, for example right after
`Start`, or while the workflow is in a timer or an activity. The Server keeps
it, and the next `AwaitSignal` or `AwaitCondition` wait for that name receives
it.

### Signal-with-start {#signal-with-start}

`client.SignalWithStart` starts the workflow, or reuses its open run, and
records one signal on that run in one Server transaction:

```go
handle, receipt, err := client.SignalWithStart(ctx, sdk, ProcessOrder,
	client.SignalWithStartOptions{
		StartOptions: client.StartOptions{WorkflowID: "order-1042", TaskQueue: "orders"},
	},
	OrderInput{OrderID: "1042"}, Approve, Approval{Approved: true})
```

`receipt.StartOutcome` is `client.StartOutcomeStartedNew` or
`client.StartOutcomeReturnedExistingActive`, and the handle selects the run
that received the signal. The embedded `StartOptions` take the same
[start options](#start-options) as `client.Start`. The timeouts, memo and
search attributes apply only to a run this call starts; a reused run keeps its
own. A set `StartOptions.DuplicatePolicy` fills an empty `OpenRunPolicy`, and
the two must agree when both are set. `OpenRunPolicy: client.OpenRunFail`
refuses an open run with `instance_already_started`. A closed run is refused with
`run_not_active`, unless `ClosedRunPolicy` is `client.ClosedRunStartNew`, which
starts a new run and reports the closed one in `receipt.ClosedRunID`. Set
`RequestID` to make retries safe: a retry with the same key returns the
original receipt with `Retained` set. It needs a Server that advertises
`signal_with_start`. See [Start and signal in one call](../features/signals.md#signal-with-start).

### Signal another workflow {#signal-another-workflow}

`workflow.SignalExternalWorkflow` signals another workflow in the namespace
from workflow code. The Server records the request and its outcome in the
sender's history, and replay returns the recorded outcome without sending
again:

```go
err := workflow.SignalExternalWorkflow(ctx, "order-1042", "", Approve, Approval{Approved: true})
var failed *workflow.ExternalSignalError
if errors.As(err, &failed) {
	// failed.Outcome is target_not_found, target_closed or rejected,
	// and failed.Reason says why, for example run_not_active.
}
```

An empty run ID signals the target's current run. A changed target, run,
signal name or input fails replay with `recorded_command_detail_mismatch`.
The worker sends the command only when the Server advertises
`signal_external_workflow`, and refuses it with payload protection. It can't
be called from a parallel branch, a handler or a condition predicate.

## Service operations {#service-operations}

From version 1.15.0, `workflow.CallServiceOperation` calls an operation in
the service catalog (Nexus): an endpoint, a service and an operation that a
namespace publishes. See [Cross-namespace service calls](./service-operations.md)
for publishing one. The call is a durable workflow command. The Server runs
the operation's handler in the target namespace, which starts, signals,
updates or queries a workflow there, or schedules an activity. The caller's
history records `ServiceCallStarted` and then `ServiceCallCompleted`,
`ServiceCallFailed` or `ServiceCallCancelled`. Replay returns the recorded
outcome without calling again, including on a worker that replaced one
stopped mid-call:

```go
CreateInvoice := dw.ServiceOperation[Order, Invoice]("pay", "invoices", "create")

result, err := workflow.CallServiceOperation(ctx, CreateInvoice, Order{ID: "o-1"},
	workflow.ServiceOperationOptions{Namespace: "billing"})
var failed *workflow.ServiceOperationError
if errors.As(err, &failed) {
	// failed.Type is the stable failure type, such as unknown_target,
	// invocable_carrier_unavailable, ServiceCallTimedOut or the target's
	// own exception type. failed.Cancelled reports ServiceCallCancelled.
}
// result.Value is the invoice, and result.ServiceCallID the durable call ID.
```

The request is one input struct. An empty `Namespace` calls the workflow's
own namespace. The call waits for the result by default.
`WaitFor: workflow.ServiceOperationWaitAccepted` returns once the call is
admitted, with `Completed` false and no value, and the call's later outcome
doesn't reach the workflow. `TargetWorkflowID` names the workflow that a
signal, update or query operation addresses when its binding names none.
`IdempotencyKey`, `TaskQueue`, the start options of a `start_workflow`
operation and call `Metadata` are optional. The call's deadline is the
operation's `deadline_policy` in the catalog. A signal operation completes
with no value, which `dw.Unit` takes.

`workflow.PrepareServiceOperation` returns a future whose `Get` makes the
call. `workflow.All` and `workflow.Select` don't take it. The call can't be
made in a cancellation scope, a parallel branch, a handler or a condition
predicate, because the Server runs a service call only as a sequential root
operation.

When cancellation of the workflow is requested while it waits on a call, the
Server asks the workflow that the call started to cancel. Once that workflow
closes, the call returns a `*workflow.CancellationError`. This needs a
`start_workflow` operation whose `cancellation_policy` allows cancellation and
propagates it.

The call needs Native Server 3.64.0 or later, which lists
`start_service_operation` in its supported workflow-task commands. On an
earlier Server the call returns a `*workflow.ServiceOperationsUnavailableError`
and the worker fails the task without sending anything. A worker with
[payload protection](#payload-protection) refuses the call, because the
request crosses namespaces as plain Avro. A changed endpoint, service,
operation, request, target namespace or `WaitFor` fails replay with
`recorded_command_detail_mismatch`.

## Queries {#queries}

Go queries require Native Server 3.30.0 or later. The worker needs the replay
clock sent with query tasks. The development server in CLI 2.16.0 and later
sends it. The development server in CLI 2.15.0 and earlier returns HTTP 409
(`query_rejected`) for Go queries.

Register a query handler with `worker.RegisterQuery` and call it with
`client.Query`:

```go
status, err := client.Query(ctx, handle, Status, dw.Unit{})
```

The worker replays the run's history before calling the handler, and the
handler's `workflow.ReadOnlyContext` returns that history's time from
`Now()`. It also carries the workflow-scoped values set with
`workflow.WithValue` at that point in history, so a query can read state
that the workflow keeps in memory.

## Updates {#updates}

An update handler runs at a recorded durable wait, inherits the workflow's
clock and values, and returns a typed result. It cannot issue durable
operations. If it returns an error, nothing is recorded and the next replay
discards its in-memory changes. In this example, the workflow has stored a
`*string` under `noteKey{}` with `workflow.WithValue`.

```go
type noteKey struct{}

err := worker.RegisterUpdate(&registry, ProcessOrder, SetNote,
	func(ctx workflow.Context, input Note) (string, error) {
		*ctx.Value(noteKey{}).(*string) = input.Text
		return "saved", nil
	})
```

```go
update, err := client.StartUpdate(ctx, handle, SetNote, Note{Text: "gift wrap"}, client.UpdateOptions{})
if err != nil {
	return err
}
result, err := update.Result(ctx)
```

`StartUpdate` waits for admission and returns an `*client.UpdateHandle` with
the `UpdateID` and the `RequestID` that identifies the submission across
retries. Set `UpdateOptions.RequestID` to choose it yourself. `Result` reads
the outcome without resubmitting, also after the run continues as new.

`client.PrepareUpdate(handle, ref, input, options)` returns a
`client.PreparedUpdate[Out]` that you can save as JSON and `Submit` later, in
the same way as a prepared signal. With payload protection, updates must be
prepared, and `StartUpdate` returns `client.ErrPreparedCommandRequired`.

If a request fails, `*client.UpdateRequestError` keeps the `RequestID` so
that you can retry the same submission. A failed update returns
`*client.UpdateFailedError` with `FailureID` and `FailureMessage`. An update
that was never delivered to the workflow returns `*client.UpdateRejectedError`
with the `UpdateID` recorded in history, a `Reason` (such as
`update_validator_rejected`, `unknown_update` or `run_not_active`), the
validator's `Message` and any `ValidationErrors`. It sits inside
`*client.UpdateRequestError` and wraps the `*client.Error`, so code that
matches those keeps working. When the
worker cannot decode a new update's input, it fails that update with
`update_argument_decode_failed` before calling the handler, and the run
continues.

To refuse an update before it is admitted, register a validator for it next
to its handler:

```go
err := worker.RegisterUpdateValidator(&registry, ProcessOrder, SetNote,
	func(ctx workflow.ReadOnlyContext, input Note) error {
		if input.Text == "" {
			return errors.New("note text is required")
		}
		return nil
	})
```

The validator receives a `workflow.ReadOnlyContext` with the replayed clock
and workflow values. The Server admits the update only after the validator
returns nil; an error refuses it and the handler does not run. A worker with
validators refuses to register, with `update_validation_tasks_unavailable`,
unless the Server advertises update validation tasks. It runs one validation
at a time.

From version 1.6.0, an update can arrive while a `workflow.Parallel`,
`workflow.All` or `workflow.Select` group of activities or timers waits. The
handler runs at the group and sees the workflow state from before the group
returns. Replay applies each such update at the group, in recorded order, so
a later update sees the earlier ones.

## Cancellation {#cancellation}

Request cooperative cancellation of a selected run from the client:

```go
receipt, err := handle.RequestCancellation(ctx, client.CancellationOptions{
	Reason:         "customer cancelled",
	CleanupTimeout: 5 * time.Minute,
})
```

The receipt has the `RequestID`, `RequestedAt`, `CleanupDeadline` and a
`Duplicate` flag for a repeated request. A worker that runs workflows opts in
to cooperative cancellation on Native Server 3.42.0 and later, which
advertises `workflow_cancellation_turn_release`. A worker that also runs
activities needs `activity_cancellation_acknowledgement` as well. In workflow
code, a durable wait on an activity, child workflow, condition, timer or
signal then returns a `*workflow.CancellationError`. Run any cleanup and
return that error. The `CancellationError` carries the `RequestID`,
`Reason`, `RequestedAt` and `CleanupDeadline`. Activities observe
cancellation through `worker.ErrActivityCancelled`.

From version 1.5.0, `workflow.Parallel`, `workflow.All` and `workflow.Select`
receive cancellation too. When the request arrives while a group of
activities or timers waits, the Server cancels every open member under the
request, and the group returns the `*workflow.CancellationError`:

```go
_, err := workflow.Parallel(ctx, reserveStock, chargeCard)
var cancelled *workflow.CancellationError
if errors.As(err, &cancelled) {
	if _, cleanupErr := workflow.CallActivity(ctx, ReleaseHold, input); cleanupErr != nil {
		return "", cleanupErr
	}
	return "", err
}
```

A group that finished before the request returns its results, and the
cancellation reaches the next wait. A group of condition waits can't receive
cancellation, and the Server refuses to deliver it there.

Choose what happens to an activity or child workflow that the workflow is
waiting on when it is cancelled:

| Policy | Activity (`ActivityOptions.CancellationPolicy`) | Child (`ChildWorkflowOptions.CancellationPolicy`) |
| --- | --- | --- |
| Ask it to stop and continue at once | `workflow.ActivityCancellationTryCancel` | `workflow.ChildCancellationTryCancel` |
| Wait until it has stopped | `workflow.ActivityCancellationWaitForStop` | `workflow.ChildCancellationWaitForCompletion` |
| Leave it running | `workflow.ActivityCancellationAbandon`, which needs a finite `ScheduleToCloseTimeout` | `workflow.ChildCancellationAbandon` |

An empty activity policy uses the Server's default. An empty child policy
leaves the child running, as `CallChildWorkflow` does.

`ChildWorkflowOptions.ParentClosePolicy` decides what happens to a child that
is still open when its parent run closes, however the parent closes.
`workflow.ParentCloseAbandon`, the default, leaves it running.
`workflow.ParentCloseRequestCancellation` asks it to cancel cooperatively,
under the parent's cancellation request and cleanup deadline.
`workflow.ParentCloseRequestCancel` cancels it at once, and
`workflow.ParentCloseTerminate` terminates it. The Server records
`ParentClosePolicyApplied` in the parent's history after its outcome.

```go
result, err := workflow.CallChildWorkflowWithOptions(ctx, ProcessOrder, OrderInput{OrderID: "1042"},
	workflow.ChildWorkflowOptions{CancellationPolicy: workflow.ChildCancellationWaitForCompletion})
```

### Cancellation scopes {#cancellation-scopes}

`workflow.WithCancellationScope` runs part of a workflow in a scope that can
be cancelled without cancelling the run. Activities, timers and child
workflows started in the body are members of the scope. When the scope is
cancelled, the Server stops its open members, and the body's wait returns a
`*workflow.CancellationError` with `ScopeID` set. The workflow continues after
the scope:

```go
err := workflow.WithCancellationScope(ctx, workflow.CancellationScopeOptions{}, func(ctx workflow.Context, scope *workflow.CancellationScope) error {
	_, err := workflow.CallChildWorkflowWithOptions(ctx, review, doc,
		workflow.ChildWorkflowOptions{CancellationPolicy: workflow.ChildCancellationTryCancel})
	return err
})
var cancelled *workflow.CancellationError
if errors.As(err, &cancelled) && cancelled.ScopeID != "" {
	return workflow.CallActivity(ctx, publishDraft, doc) // the run goes on
}
```

- `scope.Cancel(ctx, workflow.ScopeCancelOptions{Reason: "..."})` requests the
  cancellation from the body. An update handler can cancel the scope the
  workflow is waiting in with `workflow.CurrentCancellationScope(ctx).Cancel`.
  The cancellation reaches the scope's next wait: an open activity, timer or
  child workflow, or the next one the body starts. `CleanupTimeout` sets the
  cleanup budget, in whole seconds from 1 second to 1 hour, 30 seconds by
  default.
- Scopes nest. Cancelling a scope cancels its unshielded inner scopes. A
  scope opened with `CancellationScopeOptions{Shielded: true}` isn't
  cancelled with its parent or with the run, so its members run to
  completion.
- Run cancellation reaches unshielded scopes as a scope cancellation. The
  run's own `*workflow.CancellationError`, with an empty `ScopeID`, then
  reaches the next wait outside every scope. Return that error to close the
  run as cancelled. On Server 3.75.0, a scope can still open after the request,
  until the run's cancellation arrives. This needs Go 1.21.3 or later. After
  that, and on earlier Servers right after the request, no new scope opens, and
  `WithCancellationScope` returns reason `cancellation_scope_run_not_active`.
- A scope's members run one at a time. `workflow.Parallel`, `workflow.All`
  and `workflow.Select` are refused inside a scope. Child workflows take any
  cancellation policy.
- From version 1.17.0, an activity in a scope can use
  `ActivityCancellationAbandon` when the Server lists `abandon` in
  `cancellation_scopes.activity_cancellation_policies` (Native 3.67.0 and
  later). The scope's cancellation leaves the activity running until its
  `ScheduleToCloseTimeout`. Awaiting it returns its outcome if history
  recorded the outcome before the cancellation was delivered at that wait,
  and the scope's `*workflow.CancellationError` otherwise. A later outcome is
  recorded but doesn't change what the wait returned. If the run completes
  while the activity still runs, the Server cancels it with the run's other
  open work. With an older Server, the activity is refused with reason
  `cancellation_scope_activity_abandon_not_supported`.
- From version 1.14.0, `workflow.AwaitSignal`, `workflow.AwaitCondition` and
  prepared signal and condition futures join the scope when the Server lists
  `signal_wait` and `condition_wait` as scope members (Native 3.63.0 and
  later). The scope's cancellation cancels an open wait and its timeout, and
  the wait returns the scope's `*workflow.CancellationError`. A wait that
  returned first keeps its result, and a signal that arrives after the
  cancellation is buffered for the next `AwaitSignal` of its name. With an
  older Server, a wait that would open in a scope is refused.
- After the scope's cancellation was delivered, no new step starts in the scope. From
  version 1.22.0, each further step there returns the same
  `*workflow.CancellationError` at once. Run cleanup after the scope, or in a
  scope with `Shielded` set.
- From version 1.22.0, a refused step isn't an error in your workflow. The
  workflow task fails with a `*workflow.CancellationScopeError`, the worker logs
  it, and the Server retries the task. A worker that can run the step then goes on
  with the run. In earlier versions the workflow got the error, and a saga ran its
  compensation.

Scopes need a Server that advertises `cancellation_scopes` version 1 (Native
3.58.0 and later) and a worker that negotiated cooperative
workflow cancellation. With an older Server, opening a scope is refused with
reason `cancellation_scope_execution_not_supported`. Recorded scope histories replay
with `worker.ReplayExport`. `workflowtest` v1.6.0 and later run Native
3.58.0, so they run scopes. See
[cancellation scopes](/docs/features/cancel-and-terminate#cancellation-scopes) for the
behaviour shared by every SDK.

To stop a run at once without cleanup, cancel or terminate it:

```go
receipt, err := handle.Cancel(ctx, client.CancelOptions{Reason: "customer withdrew the order"})
// or: receipt, err := handle.Terminate(ctx, client.TerminationOptions{Reason: "duplicate order"})
```

`Cancel` closes the run with status `cancelled` and `Terminate` with status
`terminated`. Neither runs workflow cleanup code. `receipt.CommandID`
identifies the Server's command. The reason is optional, up to 1000
characters. A run that already closed is refused with a `*client.Error` whose
`Code` is `run_not_active`, and a run that is no longer current with
`historical_run_command_rejected`. See
[Cancel and Terminate](../features/cancel-and-terminate.md).

When a run started with `client.StartOptions.TimeoutCleanup` reaches its work
deadline, its wait returns a `*workflow.CancellationError` whose `Cause` is
`workflow.CancellationTimeout`; other cancellations report
`workflow.CancellationRequested`. See
[Deadline-triggered cleanup](../features/timeouts.md#timeout-cleanup).

## Workflow streams {#workflow-streams}

A workflow stream is a named, run-scoped output log that the Server keeps.
From version 1.11.0, workflow code emits to a stream and clients read it.
[Workflow Streams](/docs/polyglot/workflow-streams/) describes the model for
every SDK.

```go
// In the workflow:
if err := workflow.AppendStream(ctx, "progress", workflow.StreamItem{Payload: map[string]any{"percent": int64(50)}}); err != nil {
	return "", err
}
if err := workflow.CloseStream(ctx, "progress", 0); err != nil {
	return "", err
}
```

The first append opens the stream. Each emit is recorded with the workflow
task, like `SideEffect`, and replay doesn't emit it again. Item idempotency
keys derive from the task's command identity and the emit's position, so a
retried task keeps its offsets. An emit doesn't wait and doesn't advance
`ctx.Now()`. `workflow.AppendStreamWithOptions` sets a backlog limit, and
`workflow.FailStream` ends the stream with a reason readers see. A closed
stream is kept for its retention: zero keeps the Server's default of one hour,
and the longest is 30 days.

Emitting needs a Server that advertises `workflow_stream_directives`, Native
Server 3.62.0 or later. Earlier Servers dropped the emit, so on them the
worker fails the workflow task with `workflow_stream_directives_unavailable`.

On the client, `sdk.WorkflowStream(workflowID, runID, name)` returns a handle
without making a request, and `sdk.ListWorkflowStreams` lists a run's
streams:

```go
progress, err := sdk.WorkflowStream(handle.WorkflowID, handle.RunID, "progress")
if err != nil {
	return err
}
page, err := progress.Read(ctx, offset, client.WorkflowStreamReadOptions{Wait: 30 * time.Second})
if err != nil {
	return err
}
for _, item := range page.Items {
	var update map[string]any
	if err := item.Decode(&update); err != nil {
		return err
	}
	// apply the update
}
offset = page.NextOffset // store it once the page's effects are durable
```

`Read` returns items from an inclusive offset and, with `Wait`, long-polls up
to 60 seconds for new ones. Cancelling `ctx` cancels the poll. `page.Terminal`
reports that the stream ended and the read reached its end. A handle can also
`Describe`, `Append`, `Close` and `Fail` the stream. A client append is an
external producer: give its items stable idempotency keys so a retried append
keeps their first offsets. An item's `PayloadReference` is an external
reference that the SDK passes through without opening.

## Message streams {#message-streams}

A message stream is an ordered inbox on a workflow instance. Producers append
with `client.AppendMessage`, and workflow code receives with
`workflow.ReceiveMessages` or `workflow.ReceiveMessage`. A typed
`dw.MessageStream` reference names the stream and its input type for both
sides:

```go
var OrderEvents = dw.MessageStream[OrderEvent]("order-events")

// Producer: the message ID is the producer's key for the message.
appended, err := client.AppendMessage(ctx, handle, OrderEvents, "order-event:77", OrderEvent{SKU: "sku-1"})

// Workflow code: wait for the first message, then take up to 10.
messages, err := workflow.ReceiveMessages(ctx, OrderEvents, 10)
```

Each `workflow.Message` has the `StreamName`, `MessageID`, `Position` and
typed `Input`. A receive waits until the stream has a message the workflow
hasn't received, then returns up to the batch size, from 1 to 100, in
position order. `client.MessageAppend` has the `RunID`, `Position`,
`CursorPosition` and a `Duplicate` flag for a repeated message ID with the
same input. Continue-as-new keeps each stream's position and the messages
the run didn't receive. Receiving needs a Server that advertises
`message_streams` (Native 3.71.0 and later); without it, or on a worker with
a payload `Protector`, a receive fails the workflow task with
`message_streams_unavailable`. A client with a `Protector` refuses appends,
because the Server delivers message input to workflow code unprotected. See
[Message Streams](../features/message-streams.md).

## Saga compensation {#saga-compensation}

`workflow.Saga` undoes completed steps when a later step fails. Register a
compensation after its forward step succeeds. `Compensate` runs the
compensations in reverse registration order and returns the error for the
workflow to return:

```go
saga := workflow.NewSaga(workflow.SagaOptions{})
if _, err := workflow.CallActivity(ctx, BookFlight, trip); err != nil {
	return "", saga.Compensate(ctx, err)
}
saga.AddCompensation("cancel-flight", func(ctx workflow.Context) error {
	_, err := workflow.CallActivity(ctx, CancelFlight, trip)
	return err
})
if _, err := workflow.CallActivity(ctx, ChargeCard, trip); err != nil {
	return "", saga.Compensate(ctx, err)
}
```

A compensation is ordinary workflow code, so the saga records no history of
its own and replays like hand-written cleanup. When every compensation
succeeds, `Compensate` returns the initiating failure unchanged. When one
fails, it stops and returns a `*workflow.SagaCompensationError`;
`SagaOptions.ContinueOnError` runs the remaining compensations and reports
every failure. The error's `Failures` list each compensation's `Name`,
`RegistrationOrder` (from 1) and `Err`. It unwraps to the initiating failure,
so the run fails with that failure's `*dw.ApplicationError` type and message.
Compensations run one at a time.

Compensation also runs after cooperative cancellation: pass the
`*workflow.CancellationError` to `Compensate`. Later waits run normally, so
compensations can call activities, and returning the result closes the run as
cancelled.

## Errors {#errors}

- **Activity failures.** Return a `*dw.ApplicationError` to control how a
  failure crosses process boundaries. Its `Type`, `Message`,
  `NonRetryable` flag and `Details` are reported to the Server, and `Cause`
  stays available to `errors.Is` and `errors.As` in the process.
  `NonRetryable` is honored anywhere in a wrap chain. Other errors are
  reported with the type `GoActivityFailure`.
- **Activity outcomes.** In workflow code, use `errors.As` to read a recorded terminal failure or timeout as `*dw.ActivityError`. For an application failure, `Cause` contains the portable type, message, retry flag and decoded details, and `Causes` lists the recorded portable causes (`Type` and `Message`), starting with the immediate cause. A timeout has a `TimeoutKind` and a `TimeoutMessage` and a nil `Cause`. `TimeoutKind` is a `dw.TimeoutKind`, such as `dw.TimeoutStartToClose`, `dw.TimeoutScheduleToStart`, `dw.TimeoutScheduleToClose` or `dw.TimeoutHeartbeat`. Use `errors.As` with an `*dw.ApplicationError` target for an application failure, or `dw.IsApplicationErrorType(err, "CardDeclined")` to match its type.
- **Child workflow outcomes.** A child that closed without completing returns
  `*dw.ChildWorkflowError` with the child's `WorkflowType`, `InstanceID`,
  `RunID`, a `dw.ClosedReason`, and the application failure in `Cause` when
  the child recorded one.
- **Workflow errors.** An error returned from a workflow fails the run. The
  innermost `*dw.ApplicationError` in the wrap chain supplies the failure's
  type, message and details, and a `NonRetryable` decision anywhere in the
  chain is kept. Any other error fails the run
  with type `GoWorkflowFailure` and the error text. A panic or a replay
  mismatch fails the workflow task, not the run: the run stays open and a
  fixed worker can resume it. Before v0.34.0, a returned error other than an
  `ApplicationError` failed only the task.
- **Replay drift.** `*worker.ShapeMismatch` reports the authored and
  recorded command, the history sequence, the source line, and a stable
  `Reason`, such as `recorded_command_mismatch`,
  `recorded_command_detail_mismatch`, `timer_delay_mismatch` or
  `activity_identity_mismatch`. Payloads that cannot be decoded during
  replay produce `payload_type_mismatch` with the recorded history sequence.
- **Client errors.** Failed requests return `*client.Error` with the
  `Operation`, `Endpoint`, `Code`, `StatusCode` and any `RetryAfterSeconds`.
  `Result` returns a `*client.Error` whose `Code` is `failed`, `cancelled` or
  `terminated` when the run did not complete.
- **Registration errors.** `*worker.RegistrationError` names the conflicting
  registration sites.

## Activity failure causes {#activity-failure-causes}

From v1.0.0, an activity can report why it failed with a chain of portable
causes. Set a `*dw.FailureCause` as the `Cause` of the `ApplicationError` the
activity returns, and chain further causes through its own `Cause`, immediate
cause first:

```go
return dw.Unit{}, &dw.ApplicationError{
	Type:    "ledger.limit_exceeded",
	Message: "The ledger limit was exceeded",
	Cause: &dw.FailureCause{
		Type:    "ledger.storage_busy",
		Message: "Storage busy",
		Cause:   &dw.FailureCause{Type: "ledger.connection_reset", Message: "Connection reset"},
	},
}
```

Workflow code reads them from `ActivityError.Causes`:

```go
var activityErr *dw.ActivityError
if errors.As(err, &activityErr) {
	for _, cause := range activityErr.Causes {
		ctx.Logger().Info("activity failure cause", "type", cause.Type, "message", cause.Message)
	}
}
```

The worker sends causes only when its registration response advertises the
`activity_failure_cause_chain` capability, which needs native Server 3.54.0 or
later with `DW_ACTIVITY_FAILURE_CAUSES_ENABLED=true`. A worker with a payload
protector sends none. The list stops at the first link that is not a
`*dw.FailureCause`, including an `fmt.Errorf` wrapper or an `errors.Join`, and
at the first cause that does not fit the advertised bounds. Strings are never
trimmed or truncated. If the Server refuses the list, the worker logs the
refusal without the cause text and reports the same failure once more without
causes. Causes never change the reported type, details or retry decision.

Workflow workers register `activity_failure_cause_chain_reader`. Upgrade them
before turning the Server setting on. A run that retains causes exports only as
the portable envelope:
`handle.ExportPortableHistory(ctx, client.PortableHistoryOptions{})` requests
and verifies it, and `worker.ReplayExport` replays it. See
[Activity failure cause chains](../failures-and-recovery.md#activity-failure-cause-chains)
for the rollout order.

## Payload protection {#payload-protection}

Payload protection seals business values with keys your application holds, so
the Server and its operators store only ciphertext. Set the same
`payload.Codec` on `client.Config.PayloadCodec` and
`worker.Config.PayloadCodec`, with the namespace spelled exactly as it is
registered on the Server:

```go
keyring, err := payloadcrypto.NewKeyring("2026-12", []payloadcrypto.Key{
	{ID: "2026-06", Bytes: previousKey},
	{ID: "2026-12", Bytes: currentKey},
})
if err != nil {
	return err
}
codec := payload.Codec{Protector: keyring}

sdk, err := client.New(client.Config{
	Endpoint:     os.Getenv("DURABLE_WORKFLOW_SERVER_URL"),
	Token:        os.Getenv("DURABLE_WORKFLOW_AUTH_TOKEN"),
	Namespace:    "payments",
	PayloadCodec: codec,
})
if err != nil {
	return err
}
w := worker.New(&registry, worker.Config{
	Endpoint:     os.Getenv("DURABLE_WORKFLOW_SERVER_URL"),
	Token:        os.Getenv("DURABLE_WORKFLOW_AUTH_TOKEN"),
	Namespace:    "payments",
	TaskQueue:    "payments",
	WorkerID:     "payments-worker-1",
	PayloadCodec: codec,
})
```

- **Keys.** The `payloadcrypto` module (`v0.3.0`) provides an
  XChaCha20-Poly1305 `Keyring`. Each `payloadcrypto.Key` has a stable `ID`
  (1 to 128 letters, digits, `.`, `_`, `:` or `-`) and 32 key `Bytes` from
  your secret storage. `NewKeyring(writerID, keys)` seals new values with the
  writer key and opens values sealed with any key in the ring. An empty
  writer ID makes a read-only keyring.
- **Rotation.** Build a new keyring with the old keys and a new writer ID,
  and keep old keys while any retained history still uses them.
- **Migration.** `Codec.AllowPlainRead` also reads ordinary Avro frames while
  existing runs move to protection. Writes with a `Protector` are always
  protected.
- **Your own protector.** `payload.Protector` has `Seal` and `Open` methods
  over `avro.ProtectedValue` frames. `payload.Context` binds each payload to
  its namespace and `payload.Boundary`, such as `payload.ActivityInput`, and
  `Context.AssociatedData(keyID)` returns the authenticated bytes. Failures
  match `payload.ErrKeyUnavailable`, `ErrAuthenticationFailed`,
  `ErrProtectionRequired` and the other `payload` errors.
- **Commands.** Keyed signals and all updates must be prepared, as described
  in [Signals](#signals) and [Updates](#updates), so that a retry sends the
  original ciphertext. A worker with signal, update or query handlers checks
  that the Server supports protected signals, updates and queries before it
  registers.

The protector runs concurrently on worker slots, so it must be safe for
concurrent use. See [Protect payloads](./payload-protection.md)
for what protection covers and how to rotate keys across SDKs.

## External payload storage {#external-payload-storage}

When a namespace has external payload storage, the Server keeps large
payloads in its object store and history holds a reference. Go workers and
`Handle.Result` resolve references and verify their size and digest before
decoding. With a `Protector`, workers store protected activity and workflow
results above the namespace threshold in external storage.

From version 1.6.0, the client and the worker can store large payloads
automatically. Turn it on in each configuration:

```go
sdk, err := client.New(client.Config{Endpoint: endpoint, Token: token, OffloadLargePayloads: true})
w := worker.New(&registry, worker.Config{Endpoint: endpoint, Token: token, TaskQueue: "orders", OffloadLargePayloads: true})
```

With `client.Config.OffloadLargePayloads`, the inputs of `Start`,
`StartNamed`, `Signal`, `SignalWithRequestID`, `SignalWithStart`, `Query`
and updates follow the namespace policy from `GET /api/cluster/info`, with
the same rules as the PHP, Python and Rust clients:

- An encoded input larger than `threshold_bytes` is uploaded and sent as a
  reference. The size is measured after any `Protector`. An input exactly at
  the threshold stays inline.
- While the request is still larger than the Server's payload limit, the
  largest remaining input is uploaded too.
- The call returns a `*client.Error` and sends nothing when an input is
  larger than the storage maximum (`external_payload_oversized`), when the
  request can't fit (`payload_too_large`), or when an input must be stored
  but the namespace's storage isn't available
  (`external_payload_unavailable`). There is no inline fallback.

The client reads the policy at most once a minute. `Query` also reads a
result that a worker stored by reference.

With `worker.Config.OffloadLargePayloads`, unprotected activity and workflow
results above the threshold are stored the same way. From Go SDK v1.8.0,
large update and side-effect results are stored the same way too when the
Server reports Native Server 3.58.0 or later
([server#1805](https://github.com/durable-workflow/server/pull/1805)). With an earlier SDK
or an older Server they stay inline when unprotected, because Native Server
3.57.0 accepts a reference there only for a protected payload
([server#1802](https://github.com/durable-workflow/server/issues/1802)).

Without the option, a client stores an input only when you ask it to. Call
`Offload` on a prepared signal or update before the first `Submit`, and save
the returned value for every retry:

```go
prepared, err := client.PrepareSignal(handle, Approve, Approval{Approved: true}, "approve-1042")
if err != nil {
	return err
}
prepared, err = prepared.Offload(ctx, sdk)
if err != nil {
	return err
}
receipt, err := prepared.Submit(ctx, sdk)
```

For offline replay, pass the stored bytes in `ReplayOptions.ExternalPayloads`,
keyed by reference ID; replay makes no network requests.

## Replay {#replay}

Replay exported history against the current code before you deploy a
workflow change. Export a run with `dw workflow:history-export` or
`workflowtest`, then replay a directory of exports:

```go
var registry worker.Registry
if err := worker.RegisterWorkflow(&registry, ProcessOrder, processOrder); err != nil {
	return err
}
root, err := os.OpenRoot("testdata/histories")
if err != nil {
	return err
}
defer root.Close()
if err := worker.ReplayDirectory(ctx, &registry, root.FS()); err != nil {
	return err
}
```

`worker.ReplayExport` replays one Native history export, and
`worker.ReplayContinuation` replays a continued run against its successor's
recorded input. The offline replayer uses the same command matcher and
registry as the live worker, and runs with a 30-second deadline when `ctx` has
none.

`ReplayExportWithOptions`, `ReplayDirectoryWithOptions` and
`ReplayContinuationWithOptions` take a `worker.ReplayOptions`:

| Field | Purpose |
| --- | --- |
| `MaxBundleBytes` | The largest export accepted, 64 MiB when zero. A larger export returns `*worker.ExportTooLarge`. |
| `SigningKey` | Requires a valid signature on portable exports. |
| `PayloadCodec`, `PayloadNamespace` | Open protected payloads. Supply the namespace from trusted configuration, for example with a read-only `payloadcrypto` keyring. |
| `ExternalPayloads` | The stored bytes of referenced payloads, keyed by reference ID. |
| `ConditionBindings` | Match a condition recorded by another SDK to a Go predicate. |

The experimental `worker/interop` package replays histories recorded by
another SDK while a workflow is ported to Go: `interop.ReplayActivity` and
`interop.ReplayChildWorkflow` match positional Avro arguments,
`interop.RecordedVersion` reads a recorded version marker, and
`interop.ConditionBinding` fills `ReplayOptions.ConditionBindings`. Use them
only in workflows registered for offline replay.

## Metrics and logging {#metrics}

Set `client.Config.Metrics` and `worker.Config.Metrics` to a
`metrics.Recorder`. It receives the shared client and worker counters and
seconds histograms:

- `durable_workflow_client_requests` and
  `durable_workflow_client_request_duration_seconds`, labeled with `method`,
  `route`, `plane`, `status_code` and `outcome`
- `durable_workflow_worker_polls`,
  `durable_workflow_worker_poll_duration_seconds`,
  `durable_workflow_worker_tasks` and
  `durable_workflow_worker_task_duration_seconds`, labeled with
  `task_kind`, `task_queue` and `outcome`
- `durable_workflow_worker_task_schedule_to_start_seconds`, labeled with
  `task_kind` and `task_queue`
- `durable_workflow_worker_sticky_cache`, labeled with `task_queue` and
  `outcome` (`hit`, `miss`, `eviction` or `forced_cold_replay`), from
  version 1.13.0 with [sticky execution](#sticky-execution)

Routes are bounded templates, such as
`/workflows/{workflow_id}/runs/{run_id}`. Keep task queue names bounded to
control label cardinality. Leave `Metrics` nil to disable recording. The
`metrics` package exports the names as constants, such as
`metrics.WorkerTasks`. Embed `metrics.NoopRecorder` to implement only the
methods you need. A recorder must be safe for concurrent use.

The `otel` module (`v0.4.0`) reports the same instruments to an
OpenTelemetry meter:

```go
recorder, err := dwotel.NewRecorder(provider.Meter("durable-workflow"))
if err != nil {
	return err
}
clientConfig.Metrics = recorder
workerConfig.Metrics = recorder
```

The example imports `go.durable-workflow.com/sdk/otel` as `dwotel`.

The client and worker accept a `*slog.Logger`. Worker task-failure logs carry
the task identity and a typed failure code, not the error text, which could
contain payload values. Use `ctx.Logger()` in workflow and handler code and
`worker.ActivityLogger(ctx)` in activities.

## Tracing {#tracing}

To link a client request to your application's trace, attach a W3C trace
parent to its context:

```go
ctx = tracecontext.WithTraceParent(ctx, "00-4bf92f3577b34da6a3ce929d0e0e4736-00f067aa0ba902b7-01")
handle, err := client.Start(ctx, sdk, ProcessOrder, options, input)
```

The client sends a version 00 trace parent with starts, signals, updates and
cancellation requests when Native Server has trace context enabled
(`DW_OBSERVABILITY_CONTEXT_ENABLED=true`). Native 3.40.0 added starts, signals
and updates, and 3.41.0 added cancellation. An invalid value clears the
parent. `tracecontext.TraceParent(ctx)` reads it back, and
`tracecontext.ValidTraceParent` checks one.

When the Server supplies trace context, `worker.ActivityLogger(ctx)` adds
`trace_id` and `trace_parent_span_id` from the run's start context, and live
workflow logs carry the same identifiers.

The `otel` module (`v0.4.0`) creates a span for each workflow task and
activity attempt. Put its interceptor first in `worker.Config.Interceptors`:

```go
tracing, err := dwotel.NewTracingInterceptor(provider.Tracer("durable-workflow"))
if err != nil {
	return err
}
workerConfig.Interceptors = []worker.Interceptor{tracing}
```

The spans are named `durable.workflow.task` and `durable.activity.attempt`
and carry the same identifier attributes as the PHP, Python and Rust SDKs,
never payloads or error text. A span's parent is the run's trace parent when
the Server supplied one; otherwise the span starts a new trace. The activity
callback's context carries the attempt span.

To create workflow task spans with your own tracer instead, set
`worker.Config.StartWorkflowTrace`. It receives a `worker.WorkflowTrace` with
the run's `TraceParent` and the `CommandTraceParent` of the signal, update or
cancellation that woke the task, and can return a function that ends the
span. The hook is marked `Experimental:` because built-in task spans may
replace it.

## Test workflows in process {#in-process-tests}

`worker.RunWorkflowInProcess` runs a workflow through the worker's replay
engine with a virtual clock and the activity fakes in your registry. Timers
jump to their scheduled time, and the run returns a history you can replay:

```go
var registry worker.Registry
if err := worker.RegisterWorkflow(&registry, ProcessOrder, processOrder); err != nil {
	t.Fatal(err)
}
if err := worker.RegisterActivity(&registry, ChargeCard, fakeCharge); err != nil {
	t.Fatal(err)
}
start := time.Date(2026, 12, 1, 9, 0, 0, 0, time.UTC)
run, err := worker.RunWorkflowInProcess(t.Context(), &registry, ProcessOrder, OrderInput{OrderID: "1042"}, start)
if err != nil {
	t.Fatal(err)
}
if err := worker.ReplayExport(t.Context(), &registry, run.History); err != nil {
	t.Fatal(err)
}
```

`run.Result` is the typed result. When the workflow returns an error, the
call returns it with the history of the failed run. It supports successful
activities with default options, successful local activities and sequential
timers. A local activity's fake runs once, and the history records it as
Native does. A missing fake, a failed fake or another command returns an
error with the history recorded so far. Give each parallel test its own `Registry`.

## Test with a development server {#testing}

The `workflowtest` module (`v1.19.16`) starts an isolated `dw` development
server for each test, with a free loopback port, its own SQLite data and a
fresh token. It downloads and verifies the pinned CLI 2.39.0 on first use,
whose server embeds Native Server 3.74.0:

```go
server := workflowtest.StartDevServer(t)
cfg := client.Config{Endpoint: server.Endpoint(), Token: server.Token()}
```

`server.ExportHistory(ctx, workflowID, runID)` captures a run as a history
export for `worker.ReplayExport`. `server.Restart(t)` stops the server and
starts it again in place, with the same address and data, so a test can check
that a run survives a Server restart.

## Check workflow code with workflowcheck {#workflowcheck}

The `analyzer` module (`v0.2.0`) provides `workflowcheck`, a `go vet`
analyzer for replay-unsafe workflow code. Build it, then run it on your
workflow packages:

```sh
go install go.durable-workflow.com/sdk/analyzer/cmd/workflowcheck@v0.2.0
go vet -vettool="$(go env GOPATH)/bin/workflowcheck" ./workflows/...
```

It checks functions whose first parameter is a `workflow.Context` or
`workflow.ReadOnlyContext`, and the calls they make within the package, for
wall-clock time, random values, map iteration, goroutines and channels, and
common filesystem, HTTP and database I/O. It also checks for durable
operations in read-only handlers, condition predicates and `SideEffect`
callbacks. A package with no workflow functions produces a diagnostic, so a
wrong package selection is visible in CI. Code reached through dynamic
dispatch or another package still needs review and replay tests.
`analyzer.WorkflowCheck` is the `*analysis.Analyzer` for your own driver.

## API stability {#api-stability}

The Go SDK follows semantic versioning. In v1, exported identifiers keep their
meaning, except those whose documentation has an `Experimental:` paragraph,
which can change in a minor release:

- the `worker/interop` package
- `workflow.ErrSelectionLost`
- `worker.Config.StartWorkflowTrace` and `worker.WorkflowTrace`
- `worker.ShapeMismatch.ConformanceReport` and `worker.ShapeMismatchReport`

Options are one struct, and operations that usually need none have a short
form and a `WithOptions` form. Durations are `time.Duration`. Server values
from a closed set are typed strings with constants: `dw.RunStatus`,
`dw.ClosedReason` and `dw.TimeoutKind`. `metrics.Recorder` and
`payload.Protector` won't gain methods; later capabilities arrive as optional
interfaces. [Upgrading to v1](https://github.com/durable-workflow/sdk-go/blob/v1.0.0/docs/upgrading-to-v1.md)
lists every change since v0.33.

## Not yet supported {#not-yet-supported}

Version 1.21.0 does not provide:

- first-completion selection over more than two futures, or over pairs other
  than those `workflow.Select` lists
- condition waits in a group with other kinds, or groups of condition waits in
  a workflow that has update handlers
- cancellation delivery to a group that holds a child workflow, or to a
  selection with a child or signal member
- registering search attributes; see
  [Search Attributes](../features/search-attributes.md)

Each feature reaches this guide when it is available on the SDK's main
branch.

## Laravel Go integration {#laravel-go}

The [Laravel Go integration](https://github.com/durable-workflow/sdk-go/releases/tag/integrations/laravel/v0.14.0) connects a Laravel Go application to Durable Workflow. It requires Go 1.27 or later. Create an app, preview the installer's changes, then apply them.

```sh
laravel new --go my-app
cd my-app
go run go.durable-workflow.com/sdk/integrations/laravel/cmd/install@v0.14.0 --dry-run
go run go.durable-workflow.com/sdk/integrations/laravel/cmd/install@v0.14.0
```

The installer registers the package and creates a `durable.Register` function for your workflows and activities. Add your handlers there and [configure the Laravel application database](https://laravel.com/go/docs/installation#databases-and-migrations). Start the local Durable Workflow Server in one terminal.

```sh
dw server:start-dev
```

Start Laravel from the application directory in a second terminal.

```sh
laravel dev
```

The integration reads the [shared SDK environment variables](./sdk-environment.md). Laravel starts the worker and reloads it when Go source changes. At shutdown the worker stops polling and gives work in progress time to finish. The default task queue is `default`. For local credentials, custom bootstraps and request handlers, see the [manual setup](https://github.com/durable-workflow/sdk-go/tree/integrations/laravel/v0.14.0/integrations/laravel#manual-setup) and the [approval example](https://github.com/durable-workflow/sdk-go/tree/integrations/laravel/v0.14.0/integrations/laravel/examples/approval).

Use a signed signal link for an approval sent by email. Opening the link shows a confirmation form. Repeated submissions record one signal on the selected run. [Signed signal links](https://github.com/durable-workflow/sdk-go/blob/integrations/laravel/v0.14.0/integrations/laravel/README.md#signed-signal-links)

## Further reading

- [Go SDK site](https://go.durable-workflow.com/)
- [Go SDK source and README](https://github.com/durable-workflow/sdk-go)
- [What each SDK supports](/docs/capabilities/)
- [Worker Protocol](./worker-protocol.md)
- [Avro Value protocol](./avro-value-protocol.md)
- [SDK neutrality](/docs/sdk-neutrality/)
