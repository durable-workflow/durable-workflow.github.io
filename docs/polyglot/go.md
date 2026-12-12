---
sidebar_position: 6
title: Go SDK (preview)
description: Preview the Go SDK for Durable Workflow, its typed workflow, activity, signal, query and update API, and what it supports today.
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

# Go SDK (preview)

:::caution Preview

Go SDK `v0.35.0` is a preview for development and evaluation. Its API is frozen for v1: later releases keep these signatures, except identifiers documented as `Experimental:`. [Upgrading to v1](https://github.com/durable-workflow/sdk-go/blob/v0.35.0/docs/upgrading-to-v1.md) lists the changes since v0.33. The qualification gates for leaving preview are met: cross-release replay, full decode recovery, and the installed worker lifecycle matrix. [Preview qualification](https://github.com/durable-workflow/sdk-go/issues/1#issuecomment-7640612456) · [Remaining work for v1](https://github.com/durable-workflow/sdk-go/issues/245).

:::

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

Use the [2.0 Capability Index](/docs/capabilities/) to compare SDKs. This page
covers only what the Go SDK supports today.

## Packages {#packages}

| Import path | Contents |
| --- | --- |
| `go.durable-workflow.com/sdk` | Typed references (`Workflow`, `Activity`, `Signal`, `Query`, `Update`), `Unit` and `ApplicationError`. The package name is `durableworkflow`; the examples import it as `dw`. |
| `go.durable-workflow.com/sdk/workflow` | Replay-safe workflow operations and `workflow.Context`. |
| `go.durable-workflow.com/sdk/worker` | The registry, the managed `Worker`, activity helpers and the offline replayer. |
| `go.durable-workflow.com/sdk/client` | Starting runs and sending signals, queries, updates and cancellation requests. The client never imports worker code. |
| `go.durable-workflow.com/sdk/metrics` | The `Recorder` interface and the shared metric names. |
| `go.durable-workflow.com/sdk/payload` | `Codec` and the `Protector` interface for payload protection. |
| `go.durable-workflow.com/sdk/payloadcrypto` | A separate module with an XChaCha20-Poly1305 keyring for `payload.Codec`. |
| `go.durable-workflow.com/sdk/otel` | A separate module that adapts an OpenTelemetry meter to `metrics.Recorder`. |
| `go.durable-workflow.com/sdk/workflowtest` | A separate module that starts an isolated development server for tests. |

The core module depends only on the Go standard library. Payloads use the
shared Avro `Value` format, so a Go worker exchanges inputs and results with
PHP, Python and Rust workers.

## Install {#install}

Install the published preview from your Go module:

```sh
go get go.durable-workflow.com/sdk@v0.35.0
```

## Run your first workflow {#run-from-source}

You need Go 1.26 or 1.27, `curl`, and the
[Durable Workflow CLI](./cli.mdx), which provides the development server. Use
CLI 2.17.0 for this example. Start the server in one terminal with a private token file:

```sh
workdir=$(mktemp -d)
printf '%s\n' "$workdir"
(umask 077; openssl rand -hex 24 > "$workdir/token")
dw server:start-dev --host=127.0.0.1 --port=0 --db=sqlite \
  --data-dir="$workdir/data" --token-file="$workdir/token"
```

In a second terminal, open an empty directory. Replace `PORT` with the port announced by the Server and `/path/to/workdir` with the directory printed in the first terminal:

```sh
curl -fsSLo main.go https://raw.githubusercontent.com/durable-workflow/sdk-go/v0.35.0/examples/firstworkflow/main.go
go mod init hello-workflow
go get go.durable-workflow.com/sdk@v0.35.0
DW_ENDPOINT="http://127.0.0.1:PORT" DW_AUTH_TOKEN="$(cat /path/to/workdir/token)" go run .
```

The example registers a Go worker, starts a run, completes its workflow task
and prints `Hello, Durable Workflow!`.

The [repository quickstart](https://github.com/durable-workflow/sdk-go/tree/v0.35.0#run-your-first-workflow) also shows how to run the example from a checkout.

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
| `workflow.CallActivityWithOptions(ctx, ref, input, options)` | Sets the activity queue, deadlines and retry policy for this call. |
| `workflow.CallChildWorkflow(ctx, ref, input)` | Starts a child on the parent's queue and waits for its typed result. |
| `workflow.Sleep(ctx, duration)` | Waits on a durable timer. The duration is a positive whole number of seconds. |
| `workflow.AwaitSignal(ctx, ref)` | Waits for the next input of a signal. |
| `workflow.AwaitCondition(ctx, options, predicate)` | Waits until a predicate over workflow state is true, with an optional timeout. |
| `workflow.SideEffect(ctx, callback)` | Records a nondeterministic value once and reuses it on replay. |
| `workflow.Patched(ctx, changeID)` | Replays a recorded patch decision. Staged activation requires a Native Server that negotiates protocol 1.24. |
| `workflow.ContinueAsNew(ctx, input)` | Closes the run and starts a fresh run of the same workflow on the same queue. |
| `ctx.Now()` | Returns the replayed workflow time. |
| `workflow.WithValue(ctx, key, value)` | Attaches a workflow-scoped value that signal and update handlers can read. |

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
	return workflow.CallActivity(ctx, ChargeCard, ChargeInput{OrderID: input.OrderID})
}
```

Return the error from every durable operation straight away. The SDK uses it
to suspend the workflow at the operation and resume it on the next task.

Workflow code must be deterministic. Read the time with `ctx.Now()`, generate
random values inside `workflow.SideEffect`, and do I/O in activities. Do not
start goroutines, use channels or `select` across durable operations, or read
the wall clock. The worker owns the goroutines of each workflow task and
replays the task cold from history.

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

Parallel groups and first-completion selection are partly supported. See [Not yet supported](#not-yet-supported) for the remaining limits.

## Activities {#activities}

On Native Server 3.35.0 and later, newly scheduled remote activities without a start-to-close, schedule-to-close or heartbeat timeout have a one-hour default attempt deadline. See the [namespace setting and deadline rules](./activity-options.md#default-remote-activity-deadline).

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
- **Cancellation and deadlines.** The activity context ends when the attempt
  stops. `context.Cause(ctx)` tells you why: `worker.ErrActivityCancelled`
  when the Server cancels the attempt, `worker.ErrActivityWorkerLost` when
  the Server refuses the worker's claim, `worker.ErrWorkerShutdown` when the
  worker stops, or a `*worker.ActivityTimeoutError` with the timeout `Kind`.
- **Retries and timeouts.** Use `workflow.CallActivityWithOptions(ctx, ref, input, options)` to set the queue, deadlines and retry policy. Timeouts and retry backoff use whole seconds.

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

`Config` also takes `Namespace` (default `default`), an
`HTTPClient`, a `Logger` (`*slog.Logger`), a `Metrics` recorder, and
`WorkflowWarningAfter`, which logs a warning when workflow code runs longer
than five seconds without reaching a durable operation.

Reusing a `WorkerID` supersedes the previous incarnation's fence in the same
namespace. For scripts and tests, `worker.Register` returns a `Registration`
whose `RunOneWorkflow`, `RunOneActivity` and `RunOneQuery` methods handle
one task each, and `Deregister` releases it.

Use `worker.RegisterWorkflowWithOptions` with
`WorkflowRegistrationOptions{Revision: ...}` to give a workflow an authored
replay revision. The same options carry `Aliases`. Keep the revision when an equivalent build moves or
recompiles the workflow, and change it after an intentional change to its
replay behavior.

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

## Signals {#signals}

Declare a signal on its workflow with `worker.RegisterSignal` so the Server
admits it, then send it from the client:

```go
err := client.Signal(ctx, handle, Approve, Approval{Approved: true})
```

In workflow code, `workflow.AwaitSignal` returns the next input directly. A
signal handler registered for an `AwaitCondition` wait runs synchronously
with the workflow's values and cannot issue durable operations.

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

If a request fails, `*client.UpdateRequestError` keeps the `RequestID` so
that you can retry the same submission. A failed update returns
`*client.UpdateFailedError` with `FailureID` and `FailureMessage`. When the
worker cannot decode a new update's input, it fails that update with
`update_argument_decode_failed` before calling the handler, and the run
continues.

## Cancellation {#cancellation}

Request cooperative cancellation of a selected run from the client:

```go
receipt, err := handle.RequestCancellation(ctx, client.CancellationOptions{
	Reason:         "customer cancelled",
	CleanupTimeout: 30 * time.Second,
})
```

The receipt has the `RequestID`, `RequestedAt`, `CleanupDeadline` and a
`Duplicate` flag for a repeated request. A worker that runs workflows opts in
to cooperative cancellation on Native Server 3.42.0 and later, which
advertises `workflow_cancellation_turn_release`. A worker that also runs
activities needs `activity_cancellation_acknowledgement` as well. In workflow
code, a durable wait on an activity, child workflow, condition, timer or
signal then returns a `*workflow.CancellationError`. Run any cleanup and
return that error. Set `CancellationPolicy` in `workflow.ActivityOptions` or
`workflow.ChildWorkflowOptions` to choose whether the workflow waits for the
activity or child to stop. Activities observe cancellation through
`worker.ErrActivityCancelled`.

To stop a run at once without cleanup, terminate it:

```go
receipt, err := handle.Terminate(ctx, client.TerminationOptions{Reason: "duplicate order"})
```

The run closes with status `terminated`, and `receipt.CommandID` identifies
the Server's command. The reason is optional, up to 1000 characters. A run
that already closed is refused with a `*client.Error` whose `Code` is
`run_not_active`, and a run that is no longer current with
`historical_run_command_rejected`.

## Errors {#errors}

- **Activity failures.** Return a `*dw.ApplicationError` to control how a
  failure crosses process boundaries. Its `Type`, `Message`,
  `NonRetryable` flag and `Details` are reported to the Server, and `Cause`
  stays available to `errors.Is` and `errors.As` in the process.
  `NonRetryable` is honored anywhere in a wrap chain. Other errors are
  reported with the type `GoActivityFailure`.
- **Activity outcomes.** In workflow code, use `errors.As` to read a recorded terminal failure or timeout as `*dw.ActivityError`. For an application failure, `Cause` contains the portable type, message, retry flag and decoded details. A timeout has a `TimeoutKind` and a nil `Cause`. Use `errors.As` with an `*dw.ApplicationError` target for an application failure.
- **Workflow errors.** An error returned from a workflow fails the run. A
  `*dw.ApplicationError` anywhere in the wrap chain supplies the failure's
  type, message, retry decision and details. Any other error fails the run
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

`worker.ReplayExport` replays one Native history export. The offline
replayer uses the same command matcher and registry as the live worker, and
`ReplayOptions.MaxBundleBytes` limits the export size.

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

Routes are bounded templates, such as
`/workflows/{workflow_id}/runs/{run_id}`. Keep task queue names bounded to
control label cardinality. Leave `Metrics` nil to disable recording. The
`otel` module provides `NewRecorder` for an OpenTelemetry meter.

The client and worker accept a `*slog.Logger`. Worker task-failure logs carry
the task identity and a typed failure code, not the error text, which could
contain payload values.

## Test with a development server {#testing}

The `workflowtest` module starts an isolated, pinned `dw` development server
for each test, with a free loopback port, its own SQLite data and a fresh
token:

```go
server := workflowtest.StartDevServer(t)
cfg := client.Config{Endpoint: server.Endpoint(), Token: server.Token()}
```

`server.ExportHistory(ctx, workflowID, runID)` captures a run as a history
export for `worker.ReplayExport`.

## Not yet supported {#not-yet-supported}

The preview does not yet provide:

- parallel groups of child workflows, or mixed or nested groups.
  `workflow.Parallel` groups activities, timers or condition waits of one
  kind, and `workflow.All` groups prepared activities.
- first-completion selection other than one activity future against one
  timer future in `workflow.Select`
- parallel groups or selection in a workflow that has update handlers or
  receives cancellation
- local activities
- a saga compensation helper. Catch the activity or child workflow error and
  run the compensations yourself.
- signal-with-start, and signalling another workflow from workflow code
- cross-namespace service operations
- list, redrive and version-usage operations in the client
- automatic offload to external payload storage. Call `Offload` on a prepared
  signal or update to store its input.
- built-in task and attempt tracing spans.
  `Config.StartWorkflowTrace` passes a workflow claim's trace
  context to your own tracer.
- workflow streams, schedules, worker sessions and sticky execution

Each feature reaches this guide when it is available on the SDK's main
branch.

## Laravel Go integration {#laravel-go}

The [Laravel Go integration preview](https://github.com/durable-workflow/sdk-go/releases/tag/integrations/laravel/v0.10.0) connects a Laravel Go application to Durable Workflow. It requires Go 1.27 or later. Create an app, preview the installer's changes, then apply them.

```sh
laravel new --go my-app
cd my-app
go run go.durable-workflow.com/sdk/integrations/laravel/cmd/install@v0.10.0 --dry-run
go run go.durable-workflow.com/sdk/integrations/laravel/cmd/install@v0.10.0
```

The installer registers the package and creates a `durable.Register` function for your workflows and activities. Add your handlers there and [configure the Laravel application database](https://laravel.com/go/docs/installation#databases-and-migrations). Start the local Durable Workflow Server in one terminal.

```sh
dw server:start-dev
```

Start Laravel from the application directory in a second terminal.

```sh
laravel dev
```

The integration reads the [shared SDK environment variables](./sdk-environment.md). Laravel starts the worker and reloads it when Go source changes. At shutdown the worker stops polling and gives work in progress time to finish. The default task queue is `default`. For local credentials, custom bootstraps and request handlers, see the [manual setup](https://github.com/durable-workflow/sdk-go/tree/integrations/laravel/v0.10.0/integrations/laravel#manual-setup) and the [approval example](https://github.com/durable-workflow/sdk-go/tree/integrations/laravel/v0.10.0/integrations/laravel/examples/approval).

Use a signed signal link for an approval sent by email. Opening the link shows a confirmation form. Repeated submissions record one signal on the selected run. [Signed signal links](https://github.com/durable-workflow/sdk-go/blob/integrations/laravel/v0.10.0/integrations/laravel/README.md#signed-signal-links)

## Further reading

- [Go SDK site](https://go.durable-workflow.com/)
- [Go SDK source and README](https://github.com/durable-workflow/sdk-go)
- [2.0 Capability Index](/docs/capabilities/)
- [Worker Protocol](./worker-protocol.md)
- [Avro Value protocol](./avro-value-protocol.md)
- [SDK neutrality](/docs/sdk-neutrality/)
