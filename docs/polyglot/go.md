---
sidebar_position: 6
title: Go SDK
description: Install the Go SDK, run and test a worker, and see what's different from the other languages.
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

If you're new, do the [Quickstart](/docs/quickstart/#choose-one-language) and
[Your second workflow](/docs/second-workflow/) first, both in Go. This page has a complete worker for a real
service, and what's different in Go. The [Go documentation](https://go.durable-workflow.com/) has every
function and type.

## Install {#install}

```sh
%%artifact.goGetCommand%%
```

The SDK needs Go 1.26 or newer.

## Connect, and run a worker {#worker}

The SDK reads no environment variables by itself. Read them in your program, with the
[names that every SDK uses](./sdk-environment.md):

```go title="main.go"
package main

import (
	"context"
	"errors"
	"fmt"
	"log"
	"os"
	"os/signal"
	"syscall"
	"time"

	dw "go.durable-workflow.com/sdk"
	"go.durable-workflow.com/sdk/client"
	"go.durable-workflow.com/sdk/worker"
	"go.durable-workflow.com/sdk/workflow"
)

type Order struct {
	OrderID string `json:"order_id"`
}

var (
	ProcessOrder = dw.Workflow[Order, string]("orders.process")
	Ship         = dw.Activity[Order, string]("orders.ship")
)

func processOrder(ctx workflow.Context, order Order) (string, error) {
	return workflow.CallActivityWithOptions(ctx, Ship, order, workflow.ActivityOptions{
		StartToCloseTimeout: 30 * time.Second,
		RetryPolicy: &workflow.ActivityRetryPolicy{
			MaxAttempts: 5,
			Backoff:     []time.Duration{2 * time.Second},
		},
	})
}

func ship(ctx context.Context, order Order) (string, error) {
	return "label for " + order.OrderID, nil
}

func main() {
	ctx, stop := signal.NotifyContext(context.Background(), os.Interrupt, syscall.SIGTERM)
	defer stop()

	if len(os.Args) > 1 && os.Args[1] == "start" {
		if err := start(ctx); err != nil {
			log.Fatal(err)
		}
		return
	}

	var registry worker.Registry
	if err := errors.Join(
		worker.RegisterWorkflow(&registry, ProcessOrder, processOrder),
		worker.RegisterActivity(&registry, Ship, ship),
	); err != nil {
		log.Fatal(err)
	}
	host, err := os.Hostname()
	if err != nil {
		log.Fatal(err)
	}
	w := worker.New(&registry, worker.Config{
		Endpoint:  os.Getenv("DURABLE_WORKFLOW_SERVER_URL"),
		Token:     os.Getenv("DURABLE_WORKFLOW_AUTH_TOKEN"),
		Namespace: os.Getenv("DURABLE_WORKFLOW_NAMESPACE"), // "default" if empty
		TaskQueue: "orders",
		WorkerID:  "orders-" + host,
	})
	if err := w.Run(ctx); err != nil && !errors.Is(err, context.Canceled) {
		log.Fatal(err)
	}
}

func start(ctx context.Context) error {
	sdk, err := client.New(client.Config{
		Endpoint:  os.Getenv("DURABLE_WORKFLOW_SERVER_URL"),
		Token:     os.Getenv("DURABLE_WORKFLOW_AUTH_TOKEN"),
		Namespace: os.Getenv("DURABLE_WORKFLOW_NAMESPACE"),
	})
	if err != nil {
		return err
	}
	handle, err := client.Start(ctx, sdk, ProcessOrder, client.StartOptions{
		WorkflowID: "order-1042",
		TaskQueue:  "orders",
	}, Order{OrderID: "order-1042"})
	if err != nil {
		return err
	}
	result, err := handle.Result(ctx)
	if err != nil {
		return err
	}
	fmt.Println(result)
	return nil
}
```

`go run .` starts the worker, `go run . start` starts an order and waits for its result.

- **Names:** every workflow, activity, signal, query and update has a name and Go types, set once with
  `dw.Workflow`, `dw.Activity` and so on. The name is what counts. You can rename the Go function, and a
  worker in another language can use the same name.
- **`WorkerID`:** each running process needs its own. With two workers on one machine, add something else to
  the host name. If two processes share an ID, they interfere with each other's activities.
- **How much runs at once:** ten workflow tasks and ten activities by default.
- **Stopping:** on SIGTERM or Ctrl+C, the worker takes no new tasks and gives the running ones 20 seconds to
  finish. Give your container a little longer before it is killed.

## Test it {#testing}

The module `workflowtest` starts a real Server for each test. It downloads `dw` the first time:

```sh
go get go.durable-workflow.com/sdk/workflowtest@latest
```

```go title="main_test.go"
package main

import (
	"testing"

	"go.durable-workflow.com/sdk/client"
	"go.durable-workflow.com/sdk/worker"
	"go.durable-workflow.com/sdk/workflowtest"
)

func TestProcessOrder(t *testing.T) {
	server := workflowtest.StartDevServer(t)

	var registry worker.Registry
	if err := worker.RegisterWorkflow(&registry, ProcessOrder, processOrder); err != nil {
		t.Fatal(err)
	}
	if err := worker.RegisterActivity(&registry, Ship, ship); err != nil {
		t.Fatal(err)
	}
	w := worker.New(&registry, worker.Config{
		Endpoint: server.Endpoint(), Token: server.Token(), TaskQueue: "orders", WorkerID: "test",
	})
	go w.Run(t.Context())

	sdk, err := client.New(client.Config{Endpoint: server.Endpoint(), Token: server.Token()})
	if err != nil {
		t.Fatal(err)
	}
	handle, err := client.Start(t.Context(), sdk, ProcessOrder,
		client.StartOptions{WorkflowID: "order-1", TaskQueue: "orders"}, Order{OrderID: "order-1"})
	if err != nil {
		t.Fatal(err)
	}
	result, err := handle.Result(t.Context())
	if err != nil {
		t.Fatal(err)
	}
	if result != "label for order-1" {
		t.Errorf("result is %q", result)
	}
}
```

## What's different in Go {#differences}

### Code that can be replayed {#replay-safe-code}

After a restart, the worker runs your workflow again from the beginning, with the recorded results. It must
then take the same steps in the same order. In a workflow, write:

| Instead of | This |
| --- | --- |
| `time.Now()` | `ctx.Now()` |
| `time.Sleep` | `workflow.Sleep` |
| `rand`, a UUID library | `workflow.RandomInt64`, `workflow.RandomUUID`, `workflow.SideEffect` |
| `go`, `sync.WaitGroup` | `workflow.Parallel` |
| `select` | `workflow.Select` |
| a `range` over a map that starts steps | sorted keys |
| HTTP, files, a database | an activity |

Before you change the steps of a workflow that has open runs, read [Versioning](../features/versioning.md).

### Find such mistakes in CI {#workflowcheck}

`workflowcheck` reports most of these mistakes. Run it on the packages with your workflows:

```sh
go install go.durable-workflow.com/sdk/analyzer/cmd/workflowcheck@latest
go vet -vettool="$(go env GOPATH)/bin/workflowcheck" ./...
```

It doesn't see code in other packages that your workflow calls.

### One struct as input {#typed-references}

A workflow, an activity or a signal takes one struct. For no input or no result, use `dw.Unit`. The `json`
tags decide the field names that workers in other languages see.

### Waiting for the first of several steps {#selection}

`workflow.Select` takes two steps, and only certain pairs, such as an activity and a timer.
[The full list](https://go.durable-workflow.com/sdk/workflow/#Select) is in the Go documentation.

## More in the Go documentation {#more}

| You want to know | Package or function |
| --- | --- |
| Every operation in a workflow | [`workflow`](https://go.durable-workflow.com/sdk/workflow/) |
| Start and find runs, send signals and updates, manage schedules and namespaces | [`client`](https://go.durable-workflow.com/sdk/client/) |
| Settings of a worker, and heartbeats in long activities | [`worker`](https://go.durable-workflow.com/sdk/worker/) |
| Error types, and your own errors | [`dw`](https://go.durable-workflow.com/sdk/#ApplicationError) |
| Replay recorded runs before a release | [`worker.ReplayDirectory`](https://go.durable-workflow.com/sdk/worker/#ReplayDirectory) |
| Metrics | [`metrics`](https://go.durable-workflow.com/sdk/metrics/) |
| Tracing with OpenTelemetry | [`otel`](https://go.durable-workflow.com/sdk/otel/) |
| Encrypt inputs and results | [`payloadcrypto`](https://go.durable-workflow.com/sdk/payloadcrypto/) |

What works the same in every language, such as signals, timers and child workflows, is under
[Building workflows](../defining-workflows/workflows.md), with Go examples.

## Laravel Go {#laravel-go}

In a [Laravel Go](https://laravel.com/go) app, the installer adds the SDK and a function `durable.Register`
for your workflows and activities. With `--dry-run` it only shows what it would change:

```sh
go run go.durable-workflow.com/sdk/integrations/laravel/cmd/install@latest --dry-run
go run go.durable-workflow.com/sdk/integrations/laravel/cmd/install@latest
```

It needs Go 1.27 or newer.

Run `dw server:start-dev` in one terminal and `laravel dev` in another. The worker starts with your app. The
[README](https://github.com/durable-workflow/sdk-go/tree/main/integrations/laravel#readme) has the settings
and an example with an approval by email.

## Upgrade from v0 {#upgrade}

[Upgrading to v1](https://github.com/durable-workflow/sdk-go/blob/v1.0.0/docs/upgrading-to-v1.md) lists the
changes since v0.33.

## Try the Sample App

[`go-nethttp`](https://github.com/durable-workflow/sample-app/tree/main/apps/go-nethttp) uses only the
standard library, and [`go-laravel`](https://github.com/durable-workflow/sample-app/tree/main/apps/go-laravel)
is a Laravel Go app. In a clone of the Sample App:

```bash
scripts/dev go-nethttp
```
