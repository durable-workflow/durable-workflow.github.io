---
sidebar_position: 6
title: Go SDK
description: 安装 Go SDK，运行并测试 Worker，并了解它与其他语言的不同之处。
tags:
  - Go
  - SDK
  - workers
  - polyglot
keywords:
  - Go SDK
  - Durable Workflow Go
  - go.durable-workflow.com/sdk
  - Go Worker
  - Go 工作流客户端
---

# Go SDK {#go-sdk}

如果你是新手，请先用 Go 完成[快速入门](/docs/quickstart/#choose-one-language)和[你的第二个工作流](/docs/second-workflow/)。本页提供一个可用于实际服务的完整 Worker，并说明 Go 的不同之处。所有函数和类型，请参阅 [Go 文档](https://go.durable-workflow.com/)。

## 安装 {#install}

```sh
%%artifact.goGetCommand%%
```

该 SDK 需要 Go 1.26 或更高版本。

## 连接并运行 Worker {#worker}

SDK 本身不会读取环境变量。请在程序中读取，并使用[所有 SDK 共用的变量名](./sdk-environment.md)：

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

`go run .` 启动 Worker，`go run . start` 启动一个订单并等待其结果。

- **名称：** 每个工作流、活动、信号、查询和更新都有名称和 Go 类型，只需用 `dw.Workflow`、`dw.Activity` 等定义一次。起作用的是名称。你可以重命名 Go 函数，用其他语言编写的 Worker 也可以使用同一个名称。
- **`WorkerID`：** 每个正在运行的进程都需要自己的 ID。如果一台机器上有两个 Worker，请在主机名后再加上其他内容。如果两个进程使用同一个 ID，它们会干扰彼此的活动。
- **同时运行的数量：** 默认为十个工作流任务和十个活动。
- **停止：** 收到 SIGTERM 或 Ctrl+C 后，Worker 不再接收新任务，并给正在执行的任务 20 秒来完成。请为容器留出稍长一些的时间，再强制终止它。

## 测试 {#testing}

`workflowtest` 模块会为每个测试启动一个真实的 Server。首次使用时，它会下载 `dw`：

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

## Go 的不同之处 {#differences}

### 可以重放的代码 {#replay-safe-code}

重启后，Worker 会使用已记录的结果，从头开始重新运行你的工作流。此时，它必须按相同的顺序执行相同的步骤。在工作流中，请这样写：

| 不要使用 | 请使用 |
| --- | --- |
| `time.Now()` | `ctx.Now()` |
| `time.Sleep` | `workflow.Sleep` |
| `rand`、UUID 库 | `workflow.RandomInt64`, `workflow.RandomUUID`, `workflow.SideEffect` |
| `go`, `sync.WaitGroup` | `workflow.Parallel` |
| `select` | `workflow.Select` |
| 用 `range` 遍历 map 并启动步骤 | 排好序的键 |
| HTTP、文件、数据库 | 活动 |

如果工作流有未关闭的运行，在更改其步骤之前，请阅读[在运行未关闭时修改工作流](../features/versioning.md)。

### 在 CI 中发现这类错误 {#workflowcheck}

`workflowcheck` 会报告其中的大多数错误。请对包含工作流的包运行它：

```sh
go install go.durable-workflow.com/sdk/analyzer/cmd/workflowcheck@latest
go vet -vettool="$(go env GOPATH)/bin/workflowcheck" ./...
```

对于工作流调用的其他包中的代码，它不会检查。

### 输入是一个结构体 {#typed-references}

工作流、活动或信号接受一个结构体。没有输入或没有结果时，请使用 `dw.Unit`。`json` 标签决定用其他语言编写的 Worker 看到的字段名。

### 等待多个步骤中最先完成的一个 {#selection}

`workflow.Select` 接受两个步骤，而且只支持某些组合，例如一个活动和一个定时器。[完整列表](https://go.durable-workflow.com/sdk/workflow/#Select)见 Go 文档。

## Go 文档中的更多内容 {#more}

| 你想了解 | 包或函数 |
| --- | --- |
| 工作流中的所有操作 | [`workflow`](https://go.durable-workflow.com/sdk/workflow/) |
| 如何启动和查找运行、发送信号和更新，以及管理调度和命名空间 | [`client`](https://go.durable-workflow.com/sdk/client/) |
| Worker 的设置，以及长时间活动中的心跳 | [`worker`](https://go.durable-workflow.com/sdk/worker/) |
| 错误类型，以及自定义错误 | [`dw`](https://go.durable-workflow.com/sdk/#ApplicationError) |
| 如何在发布前重放已记录的运行 | [`worker.ReplayDirectory`](https://go.durable-workflow.com/sdk/worker/#ReplayDirectory) |
| 指标 | [`metrics`](https://go.durable-workflow.com/sdk/metrics/) |
| 使用 OpenTelemetry 进行追踪 | [`otel`](https://go.durable-workflow.com/sdk/otel/) |
| 如何加密输入和结果 | [`payloadcrypto`](https://go.durable-workflow.com/sdk/payloadcrypto/) |

信号、定时器和子工作流等在各种语言中用法相同的功能，参见[编写工作流](../defining-workflows/workflows.md)，其中附有 Go 示例。

## Laravel Go {#laravel-go}

在 [Laravel Go](https://laravel.com/go) 应用中，安装程序会添加 SDK，以及用于注册工作流和活动的 `durable.Register` 函数。使用 `--dry-run` 时，它只显示将要更改的内容：

```sh
go run go.durable-workflow.com/sdk/integrations/laravel/cmd/install@latest --dry-run
go run go.durable-workflow.com/sdk/integrations/laravel/cmd/install@latest
```

需要 Go 1.27 或更高版本。

在一个终端中运行 `dw server:start-dev`，在另一个终端中运行 `laravel dev`。Worker 会随你的应用一起启动。[README](https://github.com/durable-workflow/sdk-go/tree/main/integrations/laravel#readme) 中有各项设置，以及一个通过电子邮件审批的示例。

## 从 v0 升级 {#upgrade}

[升级到 v1](https://github.com/durable-workflow/sdk-go/blob/v1.0.0/docs/upgrading-to-v1.md) 列出了自 v0.33 以来的更改。

## 试用 Sample App {#try-the-sample-app}

[`go-nethttp`](https://github.com/durable-workflow/sample-app/tree/main/apps/go-nethttp) 只使用标准库，[`go-laravel`](https://github.com/durable-workflow/sample-app/tree/main/apps/go-laravel) 是一个 Laravel Go 应用。在 Sample App 的克隆目录中运行：

```bash
scripts/dev go-nethttp
```
