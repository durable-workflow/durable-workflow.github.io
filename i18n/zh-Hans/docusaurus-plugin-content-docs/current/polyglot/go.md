---
sidebar_position: 6
title: Go SDK（预览版）
description: 预览 Durable Workflow 的 Go SDK，了解其类型化的工作流、活动、信号、查询和更新 API，以及目前支持的功能。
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

# Go SDK（预览版） {#go-sdk-preview}

:::caution 预览版

Go SDK `v0.35.0` 是面向开发和评估的预览版。其 API 已为 v1 冻结：除标注为 `Experimental:` 的标识符外，后续版本将保持这些签名不变。[升级到 v1](https://github.com/durable-workflow/sdk-go/blob/v0.35.0/docs/upgrading-to-v1.md) 列出了自 v0.33 以来的变更。退出预览阶段的验证门槛已经达成：跨版本重放、完整的解码错误恢复流程，以及安装 SDK 后的工作器生命周期。请参阅[预览版验证计划](https://github.com/durable-workflow/sdk-go/issues/1#issuecomment-7640612456) · [v1 的剩余工作](https://github.com/durable-workflow/sdk-go/issues/245)。

:::

Go SDK 用 Go 编写工作流、活动和 Worker，与其他 SDK 基于相同的持久执行模型和公开协议。工作流代码就是普通的 Go 代码：一个输入结构体、一个结果、一个 `workflow.Context`，错误则返回给调用方。SDK 根据历史重放每个工作流任务，将其与已记录的命令逐一核对，并将偏差报告为类型化失败。

- 模块路径：`go.durable-workflow.com/sdk`
- 文档站点：[go.durable-workflow.com](https://go.durable-workflow.com/)
- 源码：[durable-workflow/sdk-go](https://github.com/durable-workflow/sdk-go)
- Go 版本：最近的两个主要版本，即 Go 1.26 和 Go 1.27
- 运行时：公布 Worker 协议 `1.20` 的自托管原生 Server 或 `dw server:start-dev`

请使用 [2.0 能力索引](/docs/capabilities/)比较各 SDK。本页仅介绍 Go SDK 目前支持的功能。

## 包 {#packages}

| 导入路径 | 内容 |
| --- | --- |
| `go.durable-workflow.com/sdk` | 类型化引用（`Workflow`、`Activity`、`Signal`、`Query`、`Update`）、`Unit` 和 `ApplicationError`。包名为 `durableworkflow`，示例将其导入为 `dw`。 |
| `go.durable-workflow.com/sdk/workflow` | 可安全重放的工作流操作和 `workflow.Context`。 |
| `go.durable-workflow.com/sdk/worker` | 注册表、受管的 `Worker`、活动辅助函数和离线重放器。 |
| `go.durable-workflow.com/sdk/client` | 启动运行，以及发送信号、查询、更新和取消请求。客户端从不导入 Worker 代码。 |
| `go.durable-workflow.com/sdk/metrics` | `Recorder` 接口和共享的指标名称。 |
| `go.durable-workflow.com/sdk/payload` | `Codec` 和用于负载保护的 `Protector` 接口。 |
| `go.durable-workflow.com/sdk/payloadcrypto` | 独立模块，为 `payload.Codec` 提供基于 XChaCha20-Poly1305 的密钥环。 |
| `go.durable-workflow.com/sdk/otel` | 独立模块，将 OpenTelemetry meter 适配为 `metrics.Recorder`。 |
| `go.durable-workflow.com/sdk/workflowtest` | 独立模块，为测试启动隔离的开发服务器。 |

核心模块只依赖 Go 标准库。负载使用共享的 Avro `Value` 格式，因此 Go Worker 可以与 PHP、Python 和 Rust Worker 交换输入和结果。

## 安装 {#install}

在 Go 模块中安装已发布的预览版：

```sh
go get go.durable-workflow.com/sdk@v0.35.0
```

## 运行第一个工作流 {#run-from-source}

你需要 Go 1.26 或 1.27、`curl`，以及提供开发服务器的 [Durable Workflow CLI](./cli.mdx)。本示例使用 CLI 2.17.0。在一个终端中使用私有令牌文件启动服务器：

```sh
workdir=$(mktemp -d)
printf '%s\n' "$workdir"
(umask 077; openssl rand -hex 24 > "$workdir/token")
dw server:start-dev --host=127.0.0.1 --port=0 --db=sqlite \
  --data-dir="$workdir/data" --token-file="$workdir/token"
```

在第二个终端中打开一个空目录。将 `PORT` 替换为服务器公布的端口，将 `/path/to/workdir` 替换为第一个终端中显示的目录：

```sh
curl -fsSLo main.go https://raw.githubusercontent.com/durable-workflow/sdk-go/v0.35.0/examples/firstworkflow/main.go
go mod init hello-workflow
go get go.durable-workflow.com/sdk@v0.35.0
DW_ENDPOINT="http://127.0.0.1:PORT" DW_AUTH_TOKEN="$(cat /path/to/workdir/token)" go run .
```

该示例注册一个 Go Worker，启动一次运行，完成其工作流任务，并输出 `Hello, Durable Workflow!`。

[仓库快速入门](https://github.com/durable-workflow/sdk-go/tree/v0.35.0#run-your-first-workflow)也介绍了如何从本地克隆的仓库运行示例。

## 命名工作流和活动 {#typed-references}

每个工作流、活动、信号、查询和更新都有一个显式的传输名称，并通过类型化引用绑定到对应的 Go 类型。名称从不取自 Go 函数符号，因此重命名函数不会改变历史。用其他 SDK 编写的工作流或活动也通过相同的名称调用。

SDK 在传输前按照与 Server 相同的规则修剪名称首尾的字符。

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

每个输入都是一个结构体。操作不接受输入或不返回结果时，请使用 `dw.Unit`。

## 工作流 {#workflows}

工作流是一个接受 `workflow.Context` 和输入结构体的函数。持久操作是 `workflow` 包中的函数：

| 操作 | 行为 |
| --- | --- |
| `workflow.CallActivity(ctx, ref, input)` | 调度一个远程活动并等待其类型化结果。 |
| `workflow.CallActivityWithOptions(ctx, ref, input, options)` | 为本次活动调用设置队列、期限和重试策略。 |
| `workflow.CallChildWorkflow(ctx, ref, input)` | 在父工作流所在的队列上启动子工作流，并等待其类型化结果。 |
| `workflow.Sleep(ctx, duration)` | 在持久定时器上等待。时长必须是正整数秒。 |
| `workflow.AwaitSignal(ctx, ref)` | 等待某个信号的下一个输入。 |
| `workflow.AwaitCondition(ctx, options, predicate)` | 等待基于工作流状态的谓词变为 true，可选设置超时。 |
| `workflow.SideEffect(ctx, callback)` | 只记录一次非确定性值，并在重放时复用。 |
| `workflow.Patched(ctx, changeID)` | 重放已记录的补丁决策。分阶段激活需要能够协商协议 1.24 的 Native Server。 |
| `workflow.ContinueAsNew(ctx, input)` | 关闭当前运行，并在同一队列上启动同一工作流的新运行。 |
| `ctx.Now()` | 返回重放的工作流时间。 |
| `workflow.WithValue(ctx, key, value)` | 附加一个工作流作用域的值，供信号和更新处理器读取。 |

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

每个持久操作返回的错误都要立即返回。SDK 借助该错误在此操作处挂起工作流，并在下一个任务中恢复执行。

工作流代码必须是确定性的。请使用 `ctx.Now()` 读取时间，在 `workflow.SideEffect` 中生成随机值，并在活动中执行 I/O。不要跨持久操作启动 goroutine、使用 channel 或 `select`，也不要读取系统时钟。Worker 掌管每个工作流任务的 goroutine，并从历史冷重放该任务。

`AwaitCondition` 接受一个稳定的 `Key`、一个在谓词的重放行为发生变化时随之更改的 `Revision`，以及可选的整秒 `Timeout`。如果超时在谓词变为 true 之前到期，它返回 `false`。通过 `worker.RegisterSignal` 注册的信号处理器会在每次重新求值之前运行：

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

并行组和首个完成选择已部分支持。请参阅[尚不支持的功能](#not-yet-supported)了解其余限制。

## 活动 {#activities}

从 Native Server 3.35.0 开始，未设置 start-to-close、schedule-to-close 或心跳超时的新远程活动，每次尝试的默认期限为一小时。请参阅[命名空间设置和期限规则](./activity-options.md#default-remote-activity-deadline)。

活动是普通的 Go 函数，接受 `context.Context` 和输入结构体。它可以执行 I/O、调用其他服务，也可以阻塞。

```go
func chargeCard(ctx context.Context, input ChargeInput) (string, error) {
	worker.ActivityLogger(ctx).Info("charging card", "order", input.OrderID)
	if err := worker.RecordActivityHeartbeat(ctx, worker.ActivityProgress{Message: "authorizing"}); err != nil {
		return "", err
	}
	return "charge-" + input.OrderID, nil
}
```

- **心跳。** `worker.RecordActivityHeartbeat` 报告进度，并在 Server 公布支持租约续期时续期任务租约。该次尝试的执行截止时间保持不变。如果上下文没有心跳发送器（例如在活动回调之外），它返回 `worker.ErrActivityHeartbeatUnavailable`；如果进度超过公布的负载上限，则返回 `worker.ErrActivityHeartbeatTooLarge`。
- **取消和截止时间。** 尝试停止时，活动上下文随之结束。`context.Cause(ctx)` 会说明原因：Server 取消该尝试时为 `worker.ErrActivityCancelled`，Server 拒绝 Worker 的认领时为 `worker.ErrActivityWorkerLost`，Worker 停止时为 `worker.ErrWorkerShutdown`，超时则为带有超时 `Kind` 的 `*worker.ActivityTimeoutError`。
- **重试和超时。** 使用 `workflow.CallActivityWithOptions(ctx, ref, input, options)` 设置队列、期限和重试策略。超时与重试间隔均以整秒为单位。

## 注册并运行 Worker {#worker}

在 `worker.Registry` 中将每个引用绑定到对应的处理器，然后在任务队列上运行 `worker.Worker`。在 Worker 开始轮询之前，注册会拒绝无效的传输名称、不是结构体的输入、nil 处理器、重复名称和别名冲突。冲突错误会同时指出双方的注册位置。

Go SDK 不读取任何环境变量。下面的示例读取[所有 SDK 共用的变量名](./sdk-environment.md)，并将值传入。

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

`Run` 注册 Worker，轮询工作流、活动和查询任务，并在 Worker 排空并注销后返回。它最多同时运行 `MaxConcurrentWorkflowTasks` 个工作流任务和 `MaxConcurrentActivityTasks` 个活动任务（默认各为 10；设为 1 即可串行执行）。每种任务保持一个打开的长轮询，并在先前的任务运行期间认领下一个任务，因此活动处理函数必须能够安全地并发使用。当 `ctx` 结束或调用 `Stop(ctx)` 时，Worker 停止轮询，给正在运行的任务留出 `ShutdownTimeout`（默认 20 秒），超时后以 `worker.ErrWorkerShutdown` 取消它们，等待它们报告结果，然后注销。每个 Worker 只能运行一次。

`Config` 还接受 `Namespace`（默认为 `default`）、`HTTPClient`、`Logger`（`*slog.Logger`）、`Metrics` 记录器，以及 `WorkflowWarningAfter`：当工作流代码运行超过五秒仍未到达持久操作时，它会记录一条警告。

复用 `WorkerID` 会取代同一命名空间中上一个实例的隔离标记。在脚本和测试中，`worker.Register` 返回一个 `Registration`，其 `RunOneWorkflow`、`RunOneActivity` 和 `RunOneQuery` 方法各处理一个任务，`Deregister` 则释放该注册。

使用 `worker.RegisterWorkflowWithOptions` 并传入 `WorkflowRegistrationOptions{Revision: ...}`，为工作流指定由作者定义的重放修订版本。同一组选项还可携带 `Aliases`。如果等效的构建只是移动或重新编译了该工作流，请保留修订版本；在有意更改其重放行为之后，请更改修订版本。

## 使用客户端启动工作流 {#client}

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

`client.Start` 为所选运行返回一个 `*client.Handle`，其中包含 `WorkflowID` 和 `RunID`。`Result` 等待运行关闭并解码类型化结果。`client.Config` 还接受 `Namespace`、`HTTPClient`、`Logger` 和 `Metrics`。省略 `HTTPClient` 时，客户端会拒绝重定向。

若要按名称启动工作流（例如由其他 SDK 注册的工作流），请使用 `sdk.StartNamed(ctx, name, options, arguments...)`，它返回 `*client.Handle[any]`。

## 信号 {#signals}

使用 `worker.RegisterSignal` 在工作流上声明信号，使 Server 接受它，然后从客户端发送：

```go
err := client.Signal(ctx, handle, Approve, Approval{Approved: true})
```

在工作流代码中，`workflow.AwaitSignal` 直接返回下一个输入。为 `AwaitCondition` 等待注册的信号处理器使用工作流的值同步运行，不能发出持久操作。

## 查询 {#queries}

Go 查询需要 Native Server 3.30.0 或更高版本。工作器需要查询任务附带的重放时钟。CLI 2.16.0 及更高版本中的开发服务器会发送该时钟。CLI 2.15.0 及更早版本中的开发服务器会对 Go 查询返回 HTTP 409（`query_rejected`）。

使用 `worker.RegisterQuery` 注册查询处理器，并通过 `client.Query` 调用它：

```go
status, err := client.Query(ctx, handle, Status, dw.Unit{})
```

Worker 在调用处理器之前先重放该运行的历史，处理器的 `workflow.ReadOnlyContext` 通过 `Now()` 返回该历史中的时间。它还携带在该历史节点通过 `workflow.WithValue` 设置的工作流作用域的值，因此查询可以读取工作流保存在内存中的状态。

## 更新 {#updates}

更新处理器在已记录的持久等待点运行，继承工作流的时钟和值，并返回类型化结果。它不能发出持久操作。如果它返回错误，则不会记录任何内容，下一次重放会丢弃它在内存中所做的更改。在本例中，工作流已通过 `workflow.WithValue` 在 `noteKey{}` 下存储了一个 `*string`。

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

`StartUpdate` 等待更新被接纳，并返回一个 `*client.UpdateHandle`，其中包含 `UpdateID`，以及在多次重试之间标识同一次提交的 `RequestID`。设置 `UpdateOptions.RequestID` 可自行指定该值。`Result` 读取结果而不会重新提交，在运行通过 continue-as-new 继续之后同样适用。

如果请求失败，`*client.UpdateRequestError` 会保留 `RequestID`，以便你重试同一次提交。失败的更新返回 `*client.UpdateFailedError`，其中包含 `FailureID` 和 `FailureMessage`。当 Worker 无法解码新更新的输入时，它会在调用处理器之前以 `update_argument_decode_failed` 使该更新失败，运行则继续进行。

## 取消 {#cancellation}

从客户端请求对所选运行进行协作式取消：

```go
receipt, err := handle.RequestCancellation(ctx, client.CancellationOptions{
	Reason:         "customer cancelled",
	CleanupTimeout: 30 * time.Second,
})
```

回执包含 `RequestID`、`RequestedAt`、`CleanupDeadline`，以及标识重复请求的 `Duplicate` 标志。在 Native Server 3.42.0 及更高版本上，运行工作流的 Worker 会选择启用协作式取消，该 Server 会公布 `workflow_cancellation_turn_release`。同时运行活动的 Worker 还需要 `activity_cancellation_acknowledgement`。此时在工作流代码中，对活动、子工作流、条件、定时器或信号的持久等待会返回 `*workflow.CancellationError`。请执行所有清理工作并返回该错误。在 `workflow.ActivityOptions` 或 `workflow.ChildWorkflowOptions` 中设置 `CancellationPolicy`，可选择工作流是否等待活动或子工作流停止。活动通过 `worker.ErrActivityCancelled` 感知取消。

如需立即停止运行且不执行清理，请终止该运行：

```go
receipt, err := handle.Terminate(ctx, client.TerminationOptions{Reason: "duplicate order"})
```

运行以状态 `terminated` 关闭，`receipt.CommandID` 标识 Server 的命令。原因是可选的，最多 1000 个字符。已关闭的运行会被拒绝，返回 `Code` 为 `run_not_active` 的 `*client.Error`；已不是当前运行的运行则以 `historical_run_command_rejected` 被拒绝。

## 错误 {#errors}

- **活动失败。** 返回 `*dw.ApplicationError` 可以控制失败如何跨越进程边界。它的 `Type`、`Message`、`NonRetryable` 标志和 `Details` 会报告给 Server，而 `Cause` 在进程内仍可供 `errors.Is` 和 `errors.As` 使用。`NonRetryable` 在包装链中的任何位置都会生效。其他错误以类型 `GoActivityFailure` 报告。
- **活动结果。** 在工作流代码中，使用 `errors.As` 将已记录的最终失败或超时读取为 `*dw.ActivityError`。对于应用错误，`Cause` 包含可跨 SDK 传递的类型、消息、重试标志和解码后的详情。超时会记录 `TimeoutKind`，且 `Cause` 为 `nil`。要获取应用错误，请以 `*dw.ApplicationError` 为目标类型调用 `errors.As`。
- **工作流错误。** 工作流返回的错误会使运行失败。包装链中任何位置的 `*dw.ApplicationError` 都会提供该失败的类型、消息、重试决策和详情。其他任何错误会以类型 `GoWorkflowFailure` 和错误文本使运行失败。panic 或重放不匹配会使工作流任务失败，而不会使运行失败：运行保持打开状态，修复后的 Worker 可以恢复它。在 v0.34.0 之前，除 `ApplicationError` 之外的返回错误只会使任务失败。
- **重放偏差。** `*worker.ShapeMismatch` 会报告编写的命令和已记录的命令、历史序号、源代码行，以及稳定的 `Reason`，例如 `recorded_command_mismatch`、`recorded_command_detail_mismatch`、`timer_delay_mismatch` 或 `activity_identity_mismatch`。重放期间无法解码的负载会产生 `payload_type_mismatch`，并附带已记录的历史序号。
- **客户端错误。** 失败的请求返回 `*client.Error`，其中包含 `Operation`、`Endpoint`、`Code`、`StatusCode`，以及可能存在的 `RetryAfterSeconds`。运行未完成时，`Result` 返回一个 `*client.Error`，其 `Code` 为 `failed`、`cancelled` 或 `terminated`。
- **注册错误。** `*worker.RegistrationError` 会指出发生冲突的注册位置。

## 重放 {#replay}

部署工作流变更之前，请用当前代码重放导出的历史。使用 `dw workflow:history-export` 或 `workflowtest` 导出运行，然后重放存放导出的目录：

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

`worker.ReplayExport` 重放单个原生历史导出。离线重放器与实时 Worker 使用相同的命令匹配器和注册表，`ReplayOptions.MaxBundleBytes` 用于限制导出大小。

## 指标与日志 {#metrics}

将 `client.Config.Metrics` 和 `worker.Config.Metrics` 设置为一个 `metrics.Recorder`。它会接收共享的客户端和 Worker 计数器，以及以秒为单位的直方图：

- `durable_workflow_client_requests` 和 `durable_workflow_client_request_duration_seconds`，标签为 `method`、`route`、`plane`、`status_code` 和 `outcome`
- `durable_workflow_worker_polls`、`durable_workflow_worker_poll_duration_seconds`、`durable_workflow_worker_tasks` 和 `durable_workflow_worker_task_duration_seconds`，标签为 `task_kind`、`task_queue` 和 `outcome`
- `durable_workflow_worker_task_schedule_to_start_seconds`，标签为 `task_kind` 和 `task_queue`

路由是有界的模板，例如 `/workflows/{workflow_id}/runs/{run_id}`。请将任务队列名称的数量控制在有限范围内，以控制标签基数。将 `Metrics` 保留为 nil 即可禁用记录。`otel` 模块为 OpenTelemetry meter 提供 `NewRecorder`。

客户端和 Worker 接受 `*slog.Logger`。Worker 任务失败日志携带任务标识和类型化失败代码，但不包含错误文本，因为错误文本可能含有负载值。

## 使用开发服务器测试 {#testing}

`workflowtest` 模块为每个测试启动一个隔离且版本固定的 `dw` 开发服务器，使用空闲的回环端口、独立的 SQLite 数据和新生成的令牌：

```go
server := workflowtest.StartDevServer(t)
cfg := client.Config{Endpoint: server.Endpoint(), Token: server.Token()}
```

`server.ExportHistory(ctx, workflowID, runID)` 将一次运行捕获为历史导出，供 `worker.ReplayExport` 使用。

## 尚不支持的功能 {#not-yet-supported}

预览版尚未提供：

- 子工作流的并行组，以及混合或嵌套的组。`workflow.Parallel` 对同一种类的活动、定时器或条件等待分组，`workflow.All` 对已准备好的活动分组
- 除在 `workflow.Select` 中让一个活动 future 与一个定时器 future 竞争之外的首个完成选择
- 在带有更新处理器或会收到取消请求的工作流中使用并行组或选择
- 本地活动
- Saga 补偿辅助函数。请捕获活动或子工作流的错误，并自行执行补偿
- signal-with-start，以及从工作流代码向另一个工作流发送信号
- 跨命名空间的服务操作
- 客户端中的列表、重新驱动和版本使用情况操作
- 自动卸载到外部负载存储。请对已准备好的信号或更新调用 `Offload`，以存储其输入
- 内置的任务和尝试追踪 span。`Config.StartWorkflowTrace` 会将工作流认领的追踪上下文传递给你自己的追踪器
- 工作流流、计划、Worker 会话和粘性执行

每项功能在 SDK 的 main 分支上可用后，都会加入本指南。

## Laravel Go 集成 {#laravel-go}

[Laravel Go 集成预览版](https://github.com/durable-workflow/sdk-go/releases/tag/integrations/laravel/v0.10.0)可将 Laravel Go 应用连接到 Durable Workflow。它需要 Go 1.27 或更高版本。创建应用后，先预览安装程序的更改，再应用这些更改。

```sh
laravel new --go my-app
cd my-app
go run go.durable-workflow.com/sdk/integrations/laravel/cmd/install@v0.10.0 --dry-run
go run go.durable-workflow.com/sdk/integrations/laravel/cmd/install@v0.10.0
```

安装程序会注册软件包并创建 `durable.Register` 函数，用来注册工作流和活动。请在此函数中添加处理程序，并[配置 Laravel 应用的数据库](https://laravel.com/go/docs/installation#databases-and-migrations)。在一个终端中启动本地 Durable Workflow Server。

```sh
dw server:start-dev
```

在另一个终端中，从应用目录启动 Laravel。

```sh
laravel dev
```

该集成读取[所有 SDK 共用的环境变量](./sdk-environment.md)。Laravel 会启动 Worker，并在 Go 源代码更改时重新加载。关闭时，Worker 会停止轮询，并留出时间让正在执行的任务完成。默认任务队列为 `default`。有关本地凭据、自定义启动配置和请求处理程序，请参阅[手动设置](https://github.com/durable-workflow/sdk-go/tree/integrations/laravel/v0.10.0/integrations/laravel#manual-setup)和[审批示例](https://github.com/durable-workflow/sdk-go/tree/integrations/laravel/v0.10.0/integrations/laravel/examples/approval)。

通过电子邮件发送审批请求时，可以使用签名信号链接。打开链接会显示确认表单。重复提交表单只会在选定的运行中记录一条信号。 [签名信号链接](https://github.com/durable-workflow/sdk-go/blob/integrations/laravel/v0.10.0/integrations/laravel/README.md#signed-signal-links)

## 延伸阅读 {#further-reading}

- [Go SDK 站点](https://go.durable-workflow.com/)
- [Go SDK 源码与 README](https://github.com/durable-workflow/sdk-go)
- [2.0 能力索引](/docs/capabilities/)
- [Worker 协议](./worker-protocol.md)
- [Avro Value 协议](./avro-value-protocol.md)
- [SDK 中立性](/docs/sdk-neutrality/)
