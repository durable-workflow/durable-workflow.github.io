---
sidebar_position: 6
title: Go SDK
description: 使用 Durable Workflow 的 Go SDK，了解其类型化的工作流、活动、信号、查询和更新 API，以及目前支持的功能。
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

Go SDK `%%artifact.goModuleVersion%%` 是当前的稳定版本（[发布说明](%%artifact.goReleaseUrl%%)）。从 v0 升级？[升级到 v1](https://github.com/durable-workflow/sdk-go/blob/v1.0.0/docs/upgrading-to-v1.md) 列出了自 v0.33 以来的变更。

Go SDK 用 Go 编写工作流、活动和 Worker，与其他 SDK 基于相同的持久执行模型和公开协议。工作流代码就是普通的 Go 代码：一个输入结构体、一个结果、一个 `workflow.Context`，错误则返回给调用方。SDK 根据历史重放每个工作流任务，将其与已记录的命令逐一核对，并将偏差报告为类型化失败。

- 模块路径：`go.durable-workflow.com/sdk`
- 文档站点：[go.durable-workflow.com](https://go.durable-workflow.com/)
- 源码：[durable-workflow/sdk-go](https://github.com/durable-workflow/sdk-go)
- Go 版本：最近的两个主要版本，即 Go 1.26 和 Go 1.27
- 运行时：公布 Worker 协议 `1.20` 的自托管原生 Server 或 `dw server:start-dev`

请使用 [各 SDK 支持的功能](/docs/capabilities/)比较各 SDK。本页仅介绍 Go SDK 目前支持的功能。

## 包 {#packages}

| 导入路径 | 内容 |
| --- | --- |
| `go.durable-workflow.com/sdk` | 类型化引用（`Workflow`、`Activity`、`Signal`、`Query`、`Update`）、`Unit`、可跨 SDK 传递的错误（`ApplicationError`、`ActivityError`、`ChildWorkflowError`），以及类型化字符串 `RunStatus`、`ClosedReason` 和 `TimeoutKind`。包名为 `durableworkflow`，示例将其导入为 `dw`。 |
| `go.durable-workflow.com/sdk/workflow` | 可安全重放的工作流操作、future、并行组、选择和 `workflow.Context`。 |
| `go.durable-workflow.com/sdk/worker` | 注册表、受管的 `Worker`、活动辅助函数、离线重放器和进程内测试运行器。 |
| `go.durable-workflow.com/sdk/worker/interop` | 实验性适配器，用于重放由其他 SDK 记录的历史。 |
| `go.durable-workflow.com/sdk/client` | 启动和选择运行、查看运行详情并读取其历史，发送信号、查询、更新、取消和终止，读写工作流输出流，Server 发现，以及管理计划和命名空间。客户端从不导入 Worker 代码。 |
| `go.durable-workflow.com/sdk/payload` | `Codec` 和用于负载保护的 `Protector` 接口。 |
| `go.durable-workflow.com/sdk/avro` | 共享的 Avro `Value` 编解码器及其 Go 值映射。 |
| `go.durable-workflow.com/sdk/metrics` | `Recorder` 接口、`NoopRecorder` 和共享的指标名称。 |
| `go.durable-workflow.com/sdk/tracecontext` | 为客户端请求附加 W3C trace parent。 |

核心模块只依赖 Go 标准库。以下独立模块有各自的版本：

| 模块 | 最新版本 | 内容 |
| --- | --- | --- |
| `go.durable-workflow.com/sdk/workflowtest` | `v1.19.16` | 为测试启动隔离的开发服务器。 |
| `go.durable-workflow.com/sdk/payloadcrypto` | `v0.3.0` | 为 `payload.Codec` 提供基于 XChaCha20-Poly1305 的密钥环。 |
| `go.durable-workflow.com/sdk/otel` | `v0.4.0` | 将 OpenTelemetry meter 适配为 `metrics.Recorder`，并创建任务和尝试 span。 |
| `go.durable-workflow.com/sdk/analyzer` | `v0.2.0` | `workflowcheck` vet 分析器，用于发现不可安全重放的工作流代码。 |
| `go.durable-workflow.com/sdk/integrations/laravel` | `v0.13.0` | [Laravel Go 集成](#laravel-go)。 |

负载使用共享的 Avro `Value` 格式，因此 Go Worker 可以与 PHP、Python、Rust 和 TypeScript Worker 交换输入和结果。结构体编码为以其 `json` 结构体标签为键的映射，字段规则与 `encoding/json` 相同。`avro.Marshal`、`avro.Unmarshal` 和 `avro.ValueOf` 提供同样的映射。

从 v1.16.0 起，二进制 Avro 解码器执行所有 Durable Workflow SDK 共享的限制。一个负载最多解码出 1,048,576 个值，每个值和每个映射键各计一次；超出时以 `avro_value_limit_exceeded` 拒绝。数组或映射块声明的条目数多于帧中剩余字节数时，会在分配任何内存之前以 `avro_block_count_exceeds_input` 拒绝；嵌套上限仍为 1,024 层。`avro.DecodeOptions{MaxValues, MaxDepth}` 为单次解码设置限制，`payload.Codec.DecodeOptions` 为客户端、Worker 或离线重放设置限制。`MaxDepth` 只能降低嵌套上限，而更低的限制也会拒绝历史中已记录的负载。

## 安装 {#install}

在 Go 模块中安装已发布的版本：

```sh
%%artifact.goGetCommand%%
```

## 运行第一个工作流 {#run-from-source}

刚接触 Durable Workflow？请先完成[快速入门](/docs/quickstart/#choose-one-language)。它会启动一个 Server，几分钟内就能运行一个完整的 Go 程序。随后，[你的第二个工作流](/docs/second-workflow/)会加入重试、信号、Worker 重启和代码更改。

Go Worker 需要一个 `WorkerID`。为每个进程设置各自的 ID，并在进程重启后保持不变。两个进程不能同时使用同一个 ID 运行。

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
| `workflow.CallActivityWithOptions(ctx, ref, input, options)` | 为本次活动调用设置队列、期限、重试策略和取消策略。 |
| `workflow.CallChildWorkflow(ctx, ref, input)` | 在父工作流所在的队列上启动子工作流，并等待其类型化结果。 |
| `workflow.CallChildWorkflowWithOptions(ctx, ref, input, options)` | 使用工作流 ID、任务队列、重试策略、超时以及取消策略和父工作流关闭策略启动子工作流。请参阅[子工作流选项](#child-options)和[取消](#cancellation)。 |
| `workflow.CallServiceOperation(ctx, ref, input, options)` | 调用一个服务操作（通常位于另一个命名空间），并等待其类型化结果。请参阅[服务操作](#service-operations)。 |
| `workflow.Sleep(ctx, duration)` | 在持久定时器上等待。时长必须是正整数秒。 |
| `workflow.AwaitSignal(ctx, ref)` | 等待某个信号的下一个输入。 |
| `workflow.AwaitCondition(ctx, options, predicate)` | 等待基于工作流状态的谓词变为 true，可选设置超时。 |
| `workflow.SideEffect(ctx, callback)` | 只记录一次非确定性值，并在重放时复用。 |
| `workflow.RandomInt64(ctx)`, `workflow.RandomUUID(ctx)` | 以副作用形式记录一个随机 `int64` 或一个小写的第 4 版 UUID。 |
| `workflow.Patched(ctx, changeID)` | 重放已记录的补丁决策。分阶段激活需要能够协商协议 1.24 的 Native Server。 |
| `workflow.DeprecatePatch(ctx, changeID)` | 移除旧分支后，在补丁位置保留版本标记。 |
| `workflow.GetVersion(ctx, changeID, minSupported, maxSupported)` | 返回某个变更点的版本：运行首次到达该点时为 `maxSupported`，重放时为已记录的版本，对于在标记出现之前已经越过该点的运行则为 `workflow.DefaultVersion`。请参阅[范围版本](../features/versioning.md#get-version)。 |
| `workflow.ContinueAsNew(ctx, input)` | 关闭当前运行，并在同一队列上启动同一工作流的新运行。 |
| `workflow.ContinueAsNewWithOptions(ctx, options, input)` | 以另一种工作流类型、在另一个任务队列上，或在该队列已提升的构建上继续为新运行。请参阅[继续为新运行](../features/continue-as-new.md)。 |
| `workflow.GetHistoryBudget(ctx)` | 把 Server 为该运行给出的历史预算作为副作用记录下来，使循环可以在 Server 建议时继续为新运行。请参阅[历史预算](../features/continue-as-new.md#history-budget)。 |
| `workflow.UpsertMemo(ctx, entries)`、`workflow.UpsertSearchAttributes(ctx, updates...)` | 把条目合并到运行的 memo 或搜索属性中。请参阅[Memo 与搜索属性](#memo-and-search-attributes)。 |
| `workflow.ReceiveMessages(ctx, ref, maxItems)`、`workflow.ReceiveMessage(ctx, ref)` | 等待入站消息流上的下一批消息。请参阅[消息流](#message-streams)。 |
| `workflow.Parallel`, `workflow.All`, `workflow.Select` | 同时运行一组持久等待。请参阅[并行组和 future](#parallel-groups) 以及[首个完成选择](#selection)。 |
| `workflow.AppendStream`、`workflow.CloseStream`、`workflow.FailStream` | 向运行的具名输出流输出。请参阅[工作流输出流](#workflow-streams)。 |
| `ctx.Now()` | 返回重放的工作流时间。 |
| `ctx.Logger()` | 返回带有运行和任务标识的 Worker `*slog.Logger`。重放历史期间，它会丢弃日志记录。 |
| `ctx.WorkflowID()` | 返回工作流实例的 ID。该实例的每次运行（包括每个 continue-as-new 后继运行）都具有相同的工作流 ID。 |
| `ctx.RunID()` | 返回正在执行的运行的 ID。continue-as-new 后继运行会获得新的运行 ID。 |
| `workflow.WithValue(ctx, key, value)` | 附加一个工作流作用域的值，供信号、更新和查询处理器读取。 |
| `ctx.ReadOnly()` | 返回一个具有相同时钟、值、工作流 ID 和运行 ID 的 `workflow.ReadOnlyContext`。 |

`ctx.WorkflowID()` 和 `ctx.RunID()` 来自 Server 为该运行下发的任务，因此该运行的每次重放都会看到相同的值。查询和更新处理器从 `workflow.ReadOnlyContext` 上的同名方法读取它们。在工作流执行之外（例如在单元测试构建的上下文中），两者均为空。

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

请像上面那样，为每个活动设置时间限制和重试策略。没有策略时，活动只尝试一次，一次失败或一个 Worker 丢失就会结束工作流。参见[活动选项](../defining-workflows/activities.md#options)。

每个持久操作返回的错误都要立即返回。SDK 借助该错误在此操作处挂起工作流，并在下一个任务中恢复执行。

工作流代码必须是确定性的。请使用 `ctx.Now()` 读取时间，使用 `workflow.RandomInt64`、`workflow.RandomUUID` 或 `workflow.SideEffect` 生成随机值，并在活动中执行 I/O。重放会返回已记录的值，但工作流任务在提交前被重试时可能生成新值。不要跨持久操作启动 goroutine、使用 channel 或 `select`，也不要读取系统时钟。Worker 掌管每个工作流任务的 goroutine，并从历史冷重放该任务。[`workflowcheck` 分析器](#workflowcheck)可以发现常见的违规用法。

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

### 子工作流选项 {#child-options}

`workflow.ChildWorkflowOptions` 设置子工作流的工作流 ID、任务队列、重试和超时，以及其取消策略和父工作流关闭策略：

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

- `WorkflowID` 替代 Server 分配的 ID。它需要一个声明了 `child_workflow_explicit_id` 的 Server；否则工作流任务会在发送任何内容之前以 `child_workflow_explicit_id_unavailable` 失败。如果该命名空间中的另一个工作流（无论打开还是已关闭）持有该 ID，Server 会以 `child_workflow_id_unavailable` 拒绝这次完成，重试的任务也会遇到同样的冲突，因此请使用对该调用唯一的 ID。
- `TaskQueue` 让子工作流在另一个队列上运行。留空时使用父工作流的队列。
- `RetryPolicy` 在子工作流的一次运行失败后启动新的运行，最多 `MaxAttempts` 次运行，各次运行之间等待 `Backoff` 中的时长。父工作流只看到最后一次运行的结果。
- `ExecutionTimeout` 限定子工作流跨越各次重试和 continue-as-new 运行的总时长，`RunTimeout` 限定每次运行的时长。超时的子工作流会让父工作流的调用以 `*dw.ChildWorkflowError` 失败。
- `TimeoutCleanup` 在子工作流的硬超时之前预留清理时间，与 `client.StartOptions.TimeoutCleanup` 对启动的作用相同。它需要设置超时，并需要一个声明了 `timeout_cleanup` 的 Server；否则工作流任务会以 `timeout_cleanup_unavailable` 失败。

这些选项同样适用于 `workflow.PrepareChildWorkflowWithOptions`，因此也适用于 `workflow.Parallel`、`workflow.All` 和 `workflow.Select` 中的子工作流。请参阅[子工作流](../features/child-workflows.md#child-options)。

### Memo 与搜索属性 {#memo-and-search-attributes}

工作流代码使用 `workflow.UpsertMemo` 更改其运行的 memo，使用 `workflow.UpsertSearchAttributes` 更改其搜索属性：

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

每次 upsert 都会合并到运行已有的内容中。`nil` memo 值和 `workflow.RemoveSearchAttribute` 会移除一个键。每个搜索属性通过其构造函数指明类型：`SearchAttributeString`、`SearchAttributeKeyword`、`SearchAttributeKeywordList`、`SearchAttributeInt`、`SearchAttributeFloat`、`SearchAttributeBool` 或 `SearchAttributeDatetime`。upsert 不会等待：它随工作流任务的完成一起提交，并记录为 `MemoUpserted` 或 `SearchAttributesUpserted`。重放会把每次 upsert 与已记录的值进行比较，不一致时以 `memo_update_mismatch`、`search_attribute_value_mismatch` 或 `search_attribute_type_mismatch` 失败。Worker 会在 Server 声明 `memo_upserts` 和 `typed_search_attributes` 时（Native 3.71.0）注册它们；没有它们时，upsert 会让工作流任务失败。v1.20.0 之前的版本无法重放包含这些事件的历史。请参阅 [Memo](../features/memo.md) 和[搜索属性](../features/search-attributes.md)。

## 并行组和 future {#parallel-groups}

`workflow.Parallel` 按编写顺序运行各分支，直到它们的持久等待处，等待所有等待完成，然后恢复各分支，并按相同顺序返回结果。请使用传给每个回调的分支上下文。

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

每个分支可以调用一个活动、调用一个子工作流、休眠一次、等待一个条件、调用一次 `workflow.Parallel` 来嵌套一个组，或立即返回。一个组可以混合活动、子工作流和定时器，但条件等待不能与它们同组。嵌套组的等待并入外层组，其结果返回给调用它的分支。活动重试保留在组内。第一个已记录的活动或子工作流最终失败（`*dw.ActivityError` 或 `*dw.ChildWorkflowError`）会立即返回，而不恢复其他分支，除非该组指定了另一种[失败策略](#parallel-failure-policies)。

`*workflow.Future[T]` 是在当前工作流执行中准备好的持久操作：

- `workflow.PrepareActivity(ref, input)` 和 `workflow.PrepareActivityWithOptions(ref, input, options)` 为一次活动调用生成快照。
- `workflow.PrepareChildWorkflow(ref, input)` 和 `workflow.PrepareChildWorkflowWithOptions(ref, input, options)` 为一次子工作流调用生成快照。第一次 `Get`、`All` 或 `Select` 会启动该子工作流。
- `workflow.PrepareTimer(duration)` 准备一个持久定时器，规则与 `Sleep` 相同。
- `workflow.PrepareSignal(ref)` 准备等待某个信号的下一个输入，供 `Select` 使用。它的 `Get` 与 `AwaitSignal` 一样等待。
- `future.Get(ctx)` 启动该操作并等待其完成。之后的调用返回相同的结果或失败。
- `workflow.All(ctx, futures...)` 将尚未启动的 future 作为一组启动，并按输入顺序返回结果。这些 future 可以混合活动、子工作流和定时器，规则与 `workflow.Parallel` 相同。最终失败会结束该组，并保留在每个 future 上。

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

从 1.11.0 版本起，组可以包含子工作流，可以混合活动、子工作流和定时器，也可以嵌套。组内的子工作流不接受显式取消策略。从 1.6.0 版本起，带有[更新处理器](#updates)的工作流可以使用活动、子工作流或定时器组；更新在组处运行，先于各分支恢复。条件等待组仍不能用于带有更新处理器的工作流。活动或定时器组收到[协作式取消](#cancellation)时，会返回 `*workflow.CancellationError`。条件等待组，或包含子工作流的组，无法接收取消。

### 失败策略 {#parallel-failure-policies}

`workflow.ParallelWithOptions` 和 `workflow.AllWithOptions` 接受带有 `FailurePolicy` 的 `workflow.ParallelOptions`，而 `workflow.ParallelSettled` 和 `workflow.AllSettled` 会等待每个成员：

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

| 策略 | 成员失败时 |
| --- | --- |
| 无，或 `workflow.ParallelPropagate` | 组立即返回第一个已记录的失败。其他成员继续运行。 |
| `workflow.ParallelCancelRemaining` | Server 取消该组中打开的活动和定时器，然后组返回第一个失败。组内的子工作流不接受取消策略，因此它们继续运行。 |
| `workflow.ParallelSettle` | 组等待每个成员都有结果，并以 `workflow.ParallelOutcome` 返回每个成员的结果或错误。 |

显式策略会随组一起记录，并由重放检查，因此 `ParallelPropagate` 会被记录，而没有策略的组则不会。Worker 会注册 Server 在 `parallel_group_policies` 中声明的每种策略；Worker 未注册的策略会在发送任何内容之前让工作流任务以 `parallel_group_policy_unavailable` 失败。嵌套的 `workflow.Parallel` 调用采用最外层组的策略，不能指定自己的策略，条件等待组不接受策略。请参阅[选择失败策略](../features/concurrency.md#failure-policy)。

## 首个完成选择 {#selection}

`workflow.Select(ctx, futures...)` 同时启动其 future，并在 Server 记录第一个完成者后返回 `workflow.Selection`。活动重试会让选择保持打开，重放时使用已记录的胜出者。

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

`Index()` 是胜出者在调用中的位置。使用胜出者自己的 `Get` 读取其结果或失败。对落败的 future 调用 `Get` 会返回 `workflow.ErrSelectionLost`；它标注为 `Experimental:`，因为以后的版本可能会让它等待落败者的结果。`CancelLosers()` 取消仍处于打开状态的落败者；已经有结果的落败者保留其结果。`Select` 接受 `workflow.Awaitable` 值，只有 `*workflow.Future` 实现了该接口，因此一次调用可以混合不同的结果类型。

`Select` 接受两个 future，顺序不限，取自以下组合：

- 一个活动和一个定时器，需要 Native Server 3.49.0 或更高版本（`activity_timer_selection`）；
- 一个子工作流和一个信号，自 1.11.0 版本起；
- 两个名称不同的信号，自 1.11.0 版本起；
- 一个子工作流或一个子工作流组和一个条件，自 1.12.0 版本起；
- 一个子工作流组和一个信号，自 1.12.0 版本起；
- 一个子工作流或一个子工作流组和一个定时器，以及一个定时器和一个条件，自 1.17.0 版本起。这些组合需要 Native Server 3.67.0 或更高版本，它会在 `selection_member_pairs` 中列出这些组合。在较旧的 Server 上，对其中任一组合调用 `Select` 会在任何操作启动之前返回错误。

`workflow.PrepareCondition(options, predicate)` 返回一个条件 future。它的 `Get` 与 `AwaitCondition` 一样：谓词成立时返回 true，超时先到期时返回 false。在选择中，使谓词仍为 false 的信号会以剩余的超时时间重新打开同一个等待，而已经为 true 的谓词会立即胜出。`workflow.PrepareChildGroup(futures...)` 把子工作流 future 组合成一个成员。它在最后一个子工作流完成时胜出，或在第一个子工作流失败时胜出，其 `Get` 按顺序返回结果。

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

其他组合会在任何操作启动之前返回错误。落败的子工作流，或落败组中的子工作流，按其父级关闭策略继续运行。落败的信号等待保持打开：下一次同名的 `AwaitSignal` 会收到该信号的下一个输入。落败的条件不会再次求值。输给子工作流、组或条件的定时器会继续运行，直到 `CancelLosers` 将其取消。`CancelLosers` 只取消落败的活动和定时器；落败者是子工作流、组、信号或条件时，它会返回错误。从 1.6.0 版本起，工作流可以有更新处理器，但包含条件成员的选择除外。如果活动和定时器的选择在运行收到[协作式取消](#cancellation)时仍在等待，它会返回 `*workflow.CancellationError`。包含子工作流、组、信号或条件成员的选择无法接收取消。

## 活动 {#activities}

从 Native Server 3.35.0 开始，未设置 start-to-close、schedule-to-close 或心跳超时的新远程活动，每次尝试的默认期限为一小时。请参阅[命名空间设置和期限规则](../defining-workflows/activities.md#options)。没有重试策略时，活动只有[一次尝试](../defining-workflows/activities.md#options)。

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
- **从最后一次心跳恢复。** `worker.LastActivityHeartbeat(ctx)` 返回一个 `*worker.ActivityHeartbeatCheckpoint`，其中包含之前某次尝试记录的最后一次带详情心跳的 `Details` 和 `RecordedAt`；首次尝试时返回 nil。Worker 会在 Server 声明 `activity_heartbeat_resume` 时声明它。在其他情况下（例如在本地活动中），该调用返回 `worker.ErrActivityHeartbeatResumeUnavailable`。请参阅[从最后一次心跳恢复](../features/heartbeats.md#acknowledged-checkpoint)。
- **取消和截止时间。** 尝试停止时，活动上下文随之结束。`context.Cause(ctx)` 会说明原因：Server 取消该尝试时为 `worker.ErrActivityCancelled`，Server 拒绝 Worker 的认领时为 `worker.ErrActivityWorkerLost`，Worker 停止时为 `worker.ErrWorkerShutdown`，超时则为带有超时 `Kind` 的 `*worker.ActivityTimeoutError`。
- **尝试标识。** `worker.ActivityInfoFromContext(ctx)` 返回当前尝试的 `TaskID`、`ExecutionID`（各次重试共享）、`AttemptID`、`AttemptNumber`、`WorkflowID`、`RunID` 和 `WorkerID`，远程活动和本地活动均适用。`WorkflowID` 和 `RunID` 指明调度该活动的工作流和运行；当 Server 省略工作流 ID 时，`WorkflowID` 为空。例如，`info.WorkflowID + "/" + info.ExecutionID` 可作为外部系统的键，且在每次重试时保持不变。`worker.ActivityLogger(ctx)` 返回带有该标识的 logger。
- **进度。** `worker.ActivityProgress` 包含可选的 `Message`、`Current`、`Total`、`Unit`，以及一个 JSON 对象或数组形式的 `Details`。零值会记录一次不带进度的心跳。

使用 `workflow.CallActivityWithOptions` 或 `workflow.PrepareActivityWithOptions` 为单次调用设置路由、期限和重试：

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

`ActivityOptions` 还包含 `ScheduleToStartTimeout`、`HeartbeatTimeout` 和 `CancellationPolicy`。`TaskQueue` 为空时使用工作流的队列，超时为零时由 Server 决定该期限，非零超时和重试间隔条目必须是整秒。`MaxAttempts` 计算所有尝试，为零时表示一次。[各 SDK 的活动选项](../defining-workflows/activities.md#options)将每个字段与其他 SDK 对应起来。

## 本地活动 {#local-activities}

本地活动在工作流任务内部、在持有该任务的 Worker 上运行，而不经过活动队列。它适用于不需要独立队列或 Worker 的短小工作，例如读取缓存或快速校验。Worker 必须显式启用，并且活动必须注册在同一个 Worker 上：

```go
running := worker.New(&registry, worker.Config{TaskQueue: "orders", LocalActivities: true})

// In the workflow:
reserved, err := workflow.CallLocalActivityWithOptions(ctx, reserve, order, workflow.LocalActivityOptions{
	StartToCloseTimeout: 10 * time.Second,
	RetryPolicy:         &workflow.ActivityRetryPolicy{MaxAttempts: 3},
})
```

Worker 以内联方式运行每次尝试，并在运行期间续租工作流任务。它随任务完成一起发送结果和每次尝试。Server 记录与远程活动相同的活动事件并标记为本地，之后的任务重放结果而不再运行该活动。结果在同一任务内确定，因此本地活动不会推进 `ctx.Now()`。

- 未设置超时时，每次尝试获得一小时的 start-to-close 超时。`ScheduleToCloseTimeout` 限制所有尝试及其退避。策略最多允许 100 次尝试。
- 失败以 `*dw.ActivityError` 的形式到达工作流，与远程活动相同。
- 如果活动运行期间认领结束，Worker 不报告任何内容，Server 会把任务交给重新运行它的 Worker。请确保本地活动可以安全重复执行。
- 在未通告本地活动的 Server 上，注册会以 `local_activities_unavailable` 失败。
- 带有载荷 `Protector` 的 Worker 会拒绝本地活动，`workflow.Select` 也不能包含本地活动。

自 1.13.0 版本起，本地活动也可以在[取消作用域](#cancellation-scopes)或 `workflow.Parallel` 分支内运行。它们使用 Native 的预备路径。这需要支持协作式取消的 Worker，以及通告 `prepared_local_activities` 的 Server；`Parallel` 还需要 `prepared_local_activity_groups`。

- **尝试。** Server 在回调运行之前接纳每次尝试，并在心跳和结果发生时记录它们。重试会结束工作流任务，下一个任务在退避之后运行下一次尝试。已停止或丢失的 Worker 遗留的运行中尝试，会在其租约到期后记录为已中断，并在仍有剩余尝试次数时重试。
- **取消。** `LocalActivityOptions.CancellationPolicy` 设置作用域的取消对运行中的本地活动产生什么影响。默认的 `workflow.ActivityCancellationTryCancel` 不等待就取消回调的上下文。`workflow.ActivityCancellationWaitForStop` 在回调返回之后才传递取消。
- **顺序。** 在同一个工作流任务中，作用域或 `Parallel` 组不能跟在根本地活动之后。请在两者之间放置持久等待，或把较早的活动放进作用域。

## Worker 会话 {#worker-sessions}

自 1.14.0 版本起，Worker 会话会在同一个 Worker 上运行一系列活动。当这些工作共享单个进程持有的资源时，例如其磁盘上的文件或其内存中的模型，请使用会话。Worker 需要显式启用，并列出自己提供的内容：

```go
running := worker.New(&registry, worker.Config{
	TaskQueue:           "documents",
	WorkerSessions:      true,
	SessionCapabilities: []string{"fs:documents"},
})
```

工作流在每个必须在该处运行的活动上指定会话：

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

Worker 会话需要 Native 3.62.0 或更高版本。设置了 `WorkerSessions` 而 Server 没有公布支持时，注册会失败。请在工作流 Worker 上也进行设置。

- **持有会话。** Server 接纳的第一个活动会为轮询到它的 Worker 创建会话。该 Worker 持有会话，并在活动之间也持续续约其租约，直到会话被关闭或其 TTL 到期。默认租约为两分钟，TTL 为 30 分钟。Server 只会把该会话之后的活动交给其持有者。`MaxConcurrentWorkerSessions` 限制一个 Worker 持有的会话数，默认为 10。
- **关闭会话。** 活动通过 `worker.CloseWorkerSession(ctx)` 关闭自己的会话。Worker 会在活动返回时、报告结果之前关闭它。停止的 Worker 会在注销之前关闭其持有的会话。
- **失去持有者。** 会话的租约到期，或在 Worker 的注册过期后 Native 将其标记为孤立。下一个轮询到该会话下一个活动的 Worker 会接管它，并且必须重建丢失的 Worker 所持有的内容，除非设置了 `NoReacquire`。会话丢失时正在运行的活动会停止，其原因同时匹配 `worker.ErrActivityWorkerLost` 和 `worker.ErrWorkerSessionLost`。
- **永远不会启动的活动。** 已关闭会话中的活动、超过 TTL 的活动，或持有者丢失且设置了 `NoReacquire` 的活动，永远不会启动。它们在 schedule-to-start 或 schedule-to-close 超时处结束，因此请为会话活动设置其中之一。
- **重放。** Native 记录每个活动的会话，重放会以 `activity_identity_mismatch` 拒绝被更改或移除的会话。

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

`Config` 还接受：

| 字段 | 用途 |
| --- | --- |
| `Namespace` | 命名空间，为空时为 `default`。 |
| `BuildID` | 使用构建 ID 注册 Worker，最长 255 字节。当队列上某个工作流类型的在线 Worker 恰好报告同一个构建 ID 时，Server 会将该类型的每个新运行固定到该构建 ID，只有具有该构建 ID 的 Worker 才会认领该运行。为空时注册未版本化的 Worker。请参阅[让旧运行留在旧 Worker 上](./worker-build-id-rollout.md#build-ids)。 |
| `HTTPClient` | 覆盖 HTTP 传输和重定向处理。 |
| `PollTimeout` | Server 可以保持轮询打开的时长。零表示一秒，负值表示请求立即轮询，其他值为整秒，最长一分钟。 |
| `Logger`, `Metrics` | 一个 `*slog.Logger` 和一个 [`metrics.Recorder`](#metrics)。 |
| `WorkflowWarningAfter` | 当工作流代码运行超过此时长仍未到达持久操作时，记录一条警告。默认值为五秒。 |
| `WorkflowDebugger` | 在你单步调试工作流代码时抑制这些警告。租约期限仍然适用。 |
| `SupportedPatchIDs` | 此 Worker 能够重放的分阶段变更。为 nil 时不启用分阶段补丁协商。 |
| `OnRegistered` | Server 确认注册后调用，传入已注册的工作流和活动名称。 |
| `PayloadCodec` | 打开受保护的输入并加密新负载。请参阅[负载保护](#payload-protection)。 |
| `Interceptors` | 包装每个工作流任务和每次活动尝试，最外层的最先执行。拦截器不能更改工作流记录的内容，也不能隐藏失败的尝试。请参阅[追踪](#tracing)。 |
| `StartWorkflowTrace` | 接收每次工作流认领的追踪上下文。请参阅[追踪](#tracing)。 |
| `WorkerSessions`, `MaxConcurrentWorkerSessions`, `SessionCapabilities` | 自 1.14.0 版本起，持有 Worker 会话。请参阅[Worker 会话](#worker-sessions)。 |
| `StickyExecution`, `StickyCacheSize` | 自 1.13.0 版本起，在工作流任务之间保留每次运行的历史。请参阅[粘性执行](#sticky-execution)。 |

注册时还会报告从二进制文件的模块信息中读取的 SDK 版本，例如 `durable-workflow-go/1.1.0`。Server 会在 Worker 列表和任务队列的构建 ID 视图中显示它。

`WorkerID` 是必填项，并且只属于一个正在运行的进程。如果运行多个 Worker，请为每个分配各自的 ID，否则它们会互相干扰对方的活动。

复用 `WorkerID` 会取代同一命名空间中上一个实例的隔离标记。在脚本和测试中，`worker.Register` 返回一个 `Registration`，其 `RunOneWorkflow`、`RunOneActivity`、`RunOneQuery` 和 `RunOneUpdateValidation` 方法各处理一个任务，`Deregister` 则释放该注册。`Registry.HandlerTypes` 和 `Registry.ActivityTypes` 列出注册表公布的名称，包括别名。

使用 `worker.RegisterWorkflowWithOptions` 并传入 `WorkflowRegistrationOptions{Revision: ...}`，为工作流指定由作者定义的重放修订版本。同一组选项还可携带 `Aliases`，`worker.RegisterActivityWithOptions` 则接受 `ActivityRegistrationOptions{Aliases: ...}`。如果等效的构建只是移动或重新编译了该工作流，请保留修订版本；在有意更改其重放行为之后，请更改修订版本。

### 粘性执行 {#sticky-execution}

自 1.13.0 版本起，设置 `StickyExecution` 可让 Worker 在工作流任务之间保留每次运行的历史。这需要通告 `sticky_execution` 和 `sticky_history_suffix` 的 Server。Worker 在每次完成时报告它重放的最后一个事件。该运行在同一 Worker 上的下一个任务就只携带更新的事件。

Worker 仍会从头重放完整历史，因此工作流结果不会改变。在三种情况下，它会再次读取完整历史：
- 缓存的事件没有在新事件开始之处结束；
- Server 对该运行进行冷重放，因为另一个 Worker 接手了它，或其亲和性已过期；
- 该运行的条目已被驱逐。

在没有这些能力的 Server 上，Worker 会记录这一情况，并在没有缓存的情况下运行。

`StickyCacheSize` 按运行数限制缓存。默认值为 100，最近最少使用的运行最先被驱逐。缓存总共最多保留 16 MiB 历史，条目在 300 秒后过期。运行关闭、任务未完成以及 Worker 停止时，该运行的条目都会被丢弃。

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

### 启动选项 {#start-options}

`client.StartOptions` 还为其启动的运行设置重复策略、工作流超时、memo 和搜索属性。每个字段仅在设置时才会发送，因此其他字段采用 Server 的默认值：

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

- `DuplicatePolicy` 决定工作流 ID 已有运行时会发生什么。`client.DuplicatePolicyFail`（`fail`）是该字段未设置时 Server 的默认值，它会以 `Code` 为 `instance_already_started`（HTTP 409）的 `*client.Error` 拒绝启动。`client.DuplicatePolicyUseExisting`（`use-existing`）则返回打开的运行，该运行保留其输入、超时、memo 和搜索属性。无论使用哪种策略，其运行已关闭的工作流 ID 都会被拒绝。请参阅[重复策略](../defining-workflows/starting-workflows.md#duplicate-policy)。
- `ExecutionTimeout` 限定整个工作流执行的时长，涵盖包括 continue-as-new 后继运行在内的每次运行。`RunTimeout` 限定单次运行的时长。两者都是以整秒为单位的 `time.Duration`，取值为 1 到 3,153,600,000 秒。请参阅[超时](../features/timeouts.md#workflow-timeouts)。
- `Memo` 是随运行记录但不建索引的 `map[string]any`。Server 会以 `workflow_memo_validation_failed` 拒绝无效的 memo。请参阅 [Memo](../features/memo.md)。
- `SearchAttributes` 是随运行建立索引的 `map[string]any`，因此[列表筛选](#list-workflows)可以找到该运行。Server 会以 `validation_failed` 拒绝无效的值。请参阅[搜索属性](../features/search-attributes.md)。
- `TimeoutCleanup` 为工作流预留超时的最后一段用于清理，以整秒计，取值为 1 到 86,400，并且必须短于所设置的每个超时。Server 需要一个执行超时或运行超时才能从中预留这段时间。如果没有声明了 `timeout_cleanup` 的 Server，启动会返回 `Code` 为 `timeout_cleanup_unavailable` 的 `*client.Error`。请参阅[由截止时间触发的清理](../features/timeouts.md#timeout-cleanup)。

对于新运行，`Handle.StartOutcome` 为 `client.StartOutcomeStartedNew`；对于 `use-existing` 返回的打开运行，则为 `client.StartOutcomeReturnedExistingActive`。在来自 `SelectRun` 或 `SelectWorkflow` 的句柄上，它为空。

当 Native Server 拒绝重复启动时，它会在打开的运行上记录一个 `StartRejected` 事件。自 v1.19.0 起，重放会跳过该事件，因此运行会继续进行。

### 选择运行 {#select-a-run}

若要访问并非由当前进程启动的运行，请选择该运行：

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

`client.SelectWorkflow` 通过一次请求解析工作流的当前运行。未知工作流会返回 `Code` 为 `instance_not_found` 的 `*client.Error`。句柄会保留该运行，因此要跟随 continue-as-new，请再次调用 `SelectWorkflow`。`client.SelectRun(sdk, workflowID, runID)` 无需请求即可绑定你已有的 ID。

`Handle.Describe` 读取运行的状态，而不等待其关闭。`client.Description` 包含 `WorkflowID`、`RunID`、`WorkflowType`、`TaskQueue`、`Status`、`ClosedReason`、`Closed` 和 `CurrentRun`。`Status` 是 `dw.RunStatus`（`RunStatusPending`、`RunStatusRunning`、`RunStatusWaiting`、`RunStatusCompleted`、`RunStatusFailed`、`RunStatusCancelled`、`RunStatusTerminated`），`ClosedReason` 是 `dw.ClosedReason`（`ClosedReasonCompleted`、`ClosedReasonContinued`、`ClosedReasonFailed`、`ClosedReasonTimedOut`、`ClosedReasonCancelled`、`ClosedReasonTerminated`）。较新的 Server 可能报告本版本未命名的值。`description.Memo()` 和 `description.SearchAttributes()` 返回运行当前的 memo 和搜索属性，包括来自工作流代码的 upsert。

### 列出工作流 {#list-workflows}

`sdk.ListWorkflows(ctx, options)` 读取命名空间中运行的一页结果，最新的排在前面。可以按 `WorkflowType`、按 `Status`（`client.StatusBucketRunning`、`client.StatusBucketCompleted` 或 `client.StatusBucketFailed`）或使用可见性 `Query` 进行筛选，并选择 1 到 200 之间的 `PageSize`（默认 50）。将该页的 `NextPageToken` 传回 `client.ListOptions` 以读取下一页，或者对 `sdk.Workflows` 进行 range 遍历以跟随每一页：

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

`client.WorkflowSummary` 包含 `WorkflowID`、`RunID`、`WorkflowType`、`BusinessKey`、`TaskQueue`、`Status`、`StatusBucket`、`Closed`、`BuildID`、`StartedAt` 和 `ClosedAt`。`sdk.ListRuns(ctx, workflowID, options)` 和 `sdk.Runs` 列出一个工作流的各个运行，包括它通过 continue-as-new 继续而产生的运行，默认最早的排在前面，也可以使用 `NewestFirst`。如果某个列表页中会包含固定到某个 Worker 构建的运行，Native Server 3.61.0 会拒绝整页，返回 `Code` 为 `unqualified_build_visibility` 的 `*client.Error`（[server#1791](https://github.com/durable-workflow/server/issues/1791)）；`ListRuns` 仍会列出此类运行。

### 对失败的运行执行 redrive {#redrive}

`handle.Redrive` 在同一工作流的新运行中继续失败的运行。新运行复用失败运行已完成的活动结果、定时器、副作用和版本标记，然后再次运行失败的活动：

```go
next, receipt, err := handle.Redrive(ctx, client.RedriveOptions{RequestID: "after-fix-42"})
if err != nil {
	return err
}
result, err := next.Result(ctx) // receipt.ResumeStepSequence is the step that runs again
```

Redrive 要求客户端和 Worker 都使用 SDK 1.5.0 或更高版本。如果运行因工作流返回活动失败（无论直接返回还是经过包装）而失败，Server 会对其执行 redrive。Server 按修订版本比较工作流定义，因此请使用 `worker.WorkflowRegistrationOptions.Revision` 注册工作流，并在队列的 Worker 上保持该修订版本；否则拒绝的 `Code` 为 `workflow_definition_unavailable_or_changed`。可选的 `RequestID` 最长 191 个字符，可使重试变得安全：使用相同的请求 ID 对同一运行执行 redrive 会返回其现有的后继运行。其他拒绝为 `*client.Error`，其 `Code` 指明原因：

| `Code` | 含义 |
| --- | --- |
| `run_not_failed` | 该运行没有失败。 |
| `service_redrive_history_not_qualified` | 该运行在失败之前应用了更新。 |
| `unrecorded_failure_boundary` | 该运行在早于 1.5.0 的 Worker 上失败，该 Worker 没有记录失败的步骤。 |

### 修复运行 {#repair}

当所选打开运行的进展依赖于一个缺失、逾期、由已过期租约持有或因重放而阻塞的任务时，`handle.Repair` 会请求 Server 恢复该运行。在为工作流任务重放失败的运行部署修复后的 Worker 之后使用它：

```go
receipt, err := handle.Repair(ctx)
if err != nil {
	return err
}
if receipt.Outcome == client.RepairNotNeeded {
	// The run already had the task it needed.
}
```

回执包含 `CommandID`，以及值为 `client.RepairDispatched` 或 `client.RepairNotNeeded` 的 `Outcome`。已关闭的运行会被拒绝，返回 `Code` 为 `run_not_active` 的 `*client.Error`；已不是当前运行的运行则以 `historical_run_command_rejected` 被拒绝。请参阅[修复](../failures-and-recovery.md#repair)。

### 读取运行历史 {#run-history}

从版本 1.21.0 起，`handle.HistoryEvents` 产出所选运行的每一个已记录事件，并在迭代过程中逐页读取：

```go
for event, err := range handle.HistoryEvents(ctx, client.HistoryOptions{PageSize: 200}) {
	if err != nil {
		return err
	}
	fmt.Println(event.Sequence, event.EventType, event.FailureType)
}
```

`handle.History(ctx, options)` 读取一页。将其 `NextPageToken` 通过 `client.HistoryOptions` 传回即可读取下一页。`PageSize` 的取值范围是 1 到 1,000，默认为 100。`client.HistoryEvent` 包含 `Sequence`、`EventType`、`Timestamp`、引发该事件的 `Principal`，以及原始 JSON `Payload`，其中的工作流和活动值保持编码状态。对于失败、重试或超时的活动尝试，`FailureType` 指明失败，`TimeoutKind` 指明超时。

迭代在目前已记录的最后一个事件处结束，即使运行仍处于打开状态也是如此。历史已被保留策略清理的运行没有任何事件，`History` 对其报告的 `Complete` 为 false。要重放运行，请改为导出它；参见[重放](#replay)。

### 发现 Server {#discover-the-server}

从版本 1.21.0 起，`sdk.ClusterInfo` 读取 Server 的版本、协议版本和能力，以及客户端的命名空间是否存在：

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

有些能力是布尔值，有些则是对象或列表，因此 `info.Capabilities` 以原始 JSON 保存每一项能力。对于值为 `true` 的能力以及带有 `"supported": true` 的对象，`HasCapability` 返回 true。`info.Raw` 保存完整的响应。

### 管理命名空间 {#namespaces}

从版本 1.21.0 起，使用 `admin` 凭据的客户端可以创建、修改和删除命名空间，无论其自身的 `Config` 指定哪个命名空间：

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

| 方法 | 作用 |
| --- | --- |
| `ListNamespaces`、`DescribeNamespace` | 读取配置。`operator` 凭据即可。 |
| `CreateNamespace` | 创建命名空间。`RetentionDays` 为零时取 30。 |
| `UpdateNamespace` | 修改你设置的项，其余保持不变。指向零时长的指针会恢复 Server 的默认活动超时，或清除工作流超时上限。 |
| `SetNamespaceExternalStorage` | 替换[外部负载存储](../features/external-payload-storage.md)策略。Native Server 接受 `local` 驱动。 |
| `DeleteNamespace` | 删除命名空间及其工作流、历史、计划和已存储的负载，并返回数量。此操作无法撤销。 |

被拒绝时返回 `*client.Error`，其 `Code` 例如为 `namespace_already_exists`、`namespace_not_found` 或 `invalid_namespace_definition`。这些方法不会重试。参见[命名空间契约](./namespace-auth-workers.md#namespace-contract)。

### 计划 {#schedules}

`sdk.CreateSchedule` 创建一个计划，在 `Spec` 中的每个 cron 或间隔时间启动工作流。`ScheduleAction` 指定工作流、它的任务队列和输入。对类型化引用使用 `client.ScheduleWorkflow` 构建，对在别处定义的工作流使用 `client.ScheduleNamedWorkflow` 构建：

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

`sdk.Schedule(id)` 不发送请求即可绑定一个已有计划。句柄可以：

- 用 `Describe` 描述计划，用 `Update` 修改，用 `Delete` 删除；
- 用 `Pause` 暂停，用 `Resume` 恢复；
- 用 `Trigger` 立即触发，或用 `Backfill` 补发过去一段时间内的触发；
- 分页读取比计划存续更久的审计历史 `History`。

`sdk.ListSchedules` 分页列出命名空间的计划，可按状态、工作流类型或可见性查询筛选。间隔、抖动和超时均为整秒。在由计划启动的运行中，`workflow.ScheduleOriginOf(ctx)` 返回计划 ID、触发时间和触发编号。计划需要 SDK 1.10.0 或更高版本；更早的 Worker 无法重放由计划启动的运行。

### 版本使用情况 {#version-usage}

`sdk.WorkflowVersionUsage` 报告某个工作流类型的哪些运行为某个变更点记录了低于拟定最低版本的版本。可据此判断何时可以移除变更点的旧分支，例如 `workflow.Patched` 检查：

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

每个 `client.VersionUsageRun` 为 `legacy`（低于最低版本）、`current`，或带有 `UnknownReason`（`marker_absent`、`history_unavailable` 或 `history_invalid`）的 `unknown`。请将 unknown 运行视为可能仍需要旧分支的运行。可以按 `State` 筛选，选择 1 到 200 之间的 `PageSize`（默认 50），并将 `NextPageToken` 传回以读取下一页。该报告是实时读取的结果。它需要公布 `workflow_version_usage` 的 Server（Native 3.12.0 及更高版本）以及 operator 或 admin 令牌；否则该调用返回 `Code` 为 `workflow_version_usage_unavailable` 的 `*client.Error`。

## 信号 {#signals}

使用 `worker.RegisterSignal` 在工作流上声明信号，使 Server 接受它，然后从客户端发送：

```go
err := client.Signal(ctx, handle, Approve, Approval{Approved: true})
```

在工作流代码中，`workflow.AwaitSignal` 直接返回下一个输入。为 `AwaitCondition` 等待注册的信号处理器使用工作流的值同步运行，不能发出持久操作。

要让信号在结果不确定时可以安全重试，请为其指定请求键。`client.SignalWithRequestID(ctx, handle, ref, input, requestID)` 返回包含 `CommandID` 的 `client.SignalReceipt`；当 Server 返回的是此前使用相同键提交的回执时，`Retained` 为 true。Server 必须保留命令请求键；`sdk.SupportsCommandRequestKeys(ctx)` 用于检查这一点，不支持时该调用返回 `Code` 为 `command_request_keys_unavailable` 的 `*client.Error`。

如果重试可能发生在另一个进程中，请只预备一次信号并保存：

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

保存的值包含目标、请求键和已编码的输入，但不包含凭据。`Submit` 使用客户端当前的令牌，将其发送到原来的 Server 和命名空间。启用[负载保护](#payload-protection)时，带键的信号必须预备：`SignalWithRequestID` 会返回 `client.ErrPreparedCommandRequired`，以确保每次重试都发送原始密文。

信号可能在工作流等待它之前到达，例如紧接在 `Start` 之后，或者在工作流处于定时器或活动中时。Server 会保留该信号，针对该名称的下一次 `AwaitSignal` 或 `AwaitCondition` 等待会收到它。

### Signal-with-start {#signal-with-start}

`client.SignalWithStart` 启动工作流或复用其打开的运行，并在同一个 Server 事务中为该运行记录一个信号：

```go
handle, receipt, err := client.SignalWithStart(ctx, sdk, ProcessOrder,
	client.SignalWithStartOptions{
		StartOptions: client.StartOptions{WorkflowID: "order-1042", TaskQueue: "orders"},
	},
	OrderInput{OrderID: "1042"}, Approve, Approval{Approved: true})
```

`receipt.StartOutcome` 为 `client.StartOutcomeStartedNew` 或 `client.StartOutcomeReturnedExistingActive`，句柄选择收到该信号的运行。嵌入的 `StartOptions` 接受与 `client.Start` 相同的[启动选项](#start-options)。超时、memo 和搜索属性仅应用于本次调用启动的运行；被复用的运行保留其自身的设置。已设置的 `StartOptions.DuplicatePolicy` 会填充空的 `OpenRunPolicy`，两者都设置时必须一致。`OpenRunPolicy: client.OpenRunFail` 会以 `instance_already_started` 拒绝打开的运行。已关闭的运行会以 `run_not_active` 被拒绝，除非 `ClosedRunPolicy` 为 `client.ClosedRunStartNew`，此时会启动一个新运行，并在 `receipt.ClosedRunID` 中报告已关闭的运行。设置 `RequestID` 可使重试变得安全：使用相同键的重试会返回原始回执，并设置 `Retained`。它需要公布 `signal_with_start` 的 Server。请参阅 [在一次调用中启动并发送信号](../features/signals.md#signal-with-start)。

### 向另一个工作流发送信号 {#signal-another-workflow}

`workflow.SignalExternalWorkflow` 从工作流代码向命名空间中的另一个工作流发送信号。Server 会在发送方的历史中记录该请求及其结果，重放时返回已记录的结果而不会再次发送：

```go
err := workflow.SignalExternalWorkflow(ctx, "order-1042", "", Approve, Approval{Approved: true})
var failed *workflow.ExternalSignalError
if errors.As(err, &failed) {
	// failed.Outcome is target_not_found, target_closed or rejected,
	// and failed.Reason says why, for example run_not_active.
}
```

运行 ID 为空时，向目标的当前运行发送信号。如果目标、运行、信号名称或输入发生变化，重放会以 `recorded_command_detail_mismatch` 失败。只有当 Server 公布 `signal_external_workflow` 时，Worker 才会发送该命令；启用负载保护时，Worker 会拒绝该命令。不能从并行分支、处理器或条件谓词中调用它。

## 服务操作 {#service-operations}

从 1.15.0 版本起，`workflow.CallServiceOperation` 调用服务目录（Nexus）中的操作：即某个命名空间发布的端点、服务和操作。关于如何发布操作，请参阅[跨命名空间服务调用](./service-operations.md)。该调用是一个持久的工作流命令。Server 在目标命名空间中运行该操作的处理器，处理器会在那里启动工作流、向工作流发送信号、更新或查询工作流，或者调度活动。调用方的历史会记录 `ServiceCallStarted`，随后记录 `ServiceCallCompleted`、`ServiceCallFailed` 或 `ServiceCallCancelled`。重放时返回已记录的结果而不会再次调用，接替了中途停止的 Worker 的 Worker 也是如此：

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

请求是一个输入结构体。`Namespace` 为空时调用工作流自身的命名空间。调用默认等待结果。`WaitFor: workflow.ServiceOperationWaitAccepted` 在调用被接纳后即返回，此时 `Completed` 为 false 且没有值，调用之后的结果不会传回工作流。当信号、更新或查询操作的绑定未指定工作流时，`TargetWorkflowID` 指定该操作所针对的工作流。`IdempotencyKey`、`TaskQueue`、`start_workflow` 操作的启动选项以及调用的 `Metadata` 都是可选的。调用的截止时间是目录中该操作的 `deadline_policy`。信号操作完成时没有值，可用 `dw.Unit` 接收。

`workflow.PrepareServiceOperation` 返回一个 future，其 `Get` 会发起调用。`workflow.All` 和 `workflow.Select` 不接受它。不能在取消作用域、并行分支、处理器或条件谓词中发起该调用，因为 Server 只将服务调用作为顺序执行的根操作运行。

如果在工作流等待调用期间请求取消该工作流，Server 会请求取消该调用所启动的工作流。该工作流关闭后，调用返回 `*workflow.CancellationError`。这需要一个 `cancellation_policy` 允许并传播取消的 `start_workflow` 操作。

该调用需要 Native Server 3.64.0 或更高版本，该版本会在支持的工作流任务命令中列出 `start_service_operation`。在更早的 Server 上，调用返回 `*workflow.ServiceOperationsUnavailableError`，Worker 会使任务失败而不发送任何内容。启用[负载保护](#payload-protection)的 Worker 会拒绝该调用，因为请求以明文 Avro 形式跨命名空间传输。如果端点、服务、操作、请求、目标命名空间或 `WaitFor` 发生变化，重放会以 `recorded_command_detail_mismatch` 失败。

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

`client.PrepareUpdate(handle, ref, input, options)` 返回一个 `client.PreparedUpdate[Out]`，你可以像预备信号一样将其保存为 JSON，稍后再 `Submit`。启用负载保护时，更新必须预备，`StartUpdate` 会返回 `client.ErrPreparedCommandRequired`。

如果请求失败，`*client.UpdateRequestError` 会保留 `RequestID`，以便你重试同一次提交。失败的更新返回 `*client.UpdateFailedError`，其中包含 `FailureID` 和 `FailureMessage`。从未送达工作流的更新返回 `*client.UpdateRejectedError`，其中包含历史中记录的 `UpdateID`、`Reason`（例如 `update_validator_rejected`、`unknown_update` 或 `run_not_active`）、验证器的 `Message` 以及所有 `ValidationErrors`。它位于 `*client.UpdateRequestError` 内部并包装 `*client.Error`，因此匹配这些类型的代码仍然有效。当 Worker 无法解码新更新的输入时，它会在调用处理器之前以 `update_argument_decode_failed` 使该更新失败，运行则继续进行。

要在更新被接纳之前拒绝它，请在其处理器旁为其注册验证器：

```go
err := worker.RegisterUpdateValidator(&registry, ProcessOrder, SetNote,
	func(ctx workflow.ReadOnlyContext, input Note) error {
		if input.Text == "" {
			return errors.New("note text is required")
		}
		return nil
	})
```

验证器接收一个带有重放时钟和工作流值的 `workflow.ReadOnlyContext`。只有验证器返回 nil 后，Server 才会接纳该更新；返回错误则拒绝该更新，处理器不会运行。除非 Server 公布支持更新验证任务，否则带有验证器的 Worker 会以 `update_validation_tasks_unavailable` 拒绝注册。它一次只运行一个验证。

从 1.6.0 版本起，更新可以在 `workflow.Parallel`、`workflow.All` 或 `workflow.Select` 的活动或定时器组等待期间到达。处理器在该组处运行，看到的是该组返回之前的工作流状态。重放会按记录的顺序在该组处应用每个此类更新，因此后到的更新能看到先前的更新。

## 取消 {#cancellation}

从客户端请求对所选运行进行协作式取消：

```go
receipt, err := handle.RequestCancellation(ctx, client.CancellationOptions{
	Reason:         "customer cancelled",
	CleanupTimeout: 5 * time.Minute,
})
```

回执包含 `RequestID`、`RequestedAt`、`CleanupDeadline`，以及标识重复请求的 `Duplicate` 标志。在 Native Server 3.42.0 及更高版本上，运行工作流的 Worker 会选择启用协作式取消，该 Server 会公布 `workflow_cancellation_turn_release`。同时运行活动的 Worker 还需要 `activity_cancellation_acknowledgement`。此时在工作流代码中，对活动、子工作流、条件、定时器或信号的持久等待会返回 `*workflow.CancellationError`。请执行所有清理工作并返回该错误。`CancellationError` 携带 `RequestID`、`Reason`、`RequestedAt` 和 `CleanupDeadline`。活动通过 `worker.ErrActivityCancelled` 感知取消。

从 1.5.0 版本起，`workflow.Parallel`、`workflow.All` 和 `workflow.Select` 也会接收取消。如果请求在活动或定时器组等待期间到达，Server 会在该请求下取消每个仍处于打开状态的成员，该组返回 `*workflow.CancellationError`：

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

在请求之前已完成的组会返回其结果，取消会传递到下一次等待。条件等待组无法接收取消，Server 会拒绝在那里传递取消。

选择工作流被取消时，对其正在等待的活动或子工作流如何处理：

| 策略 | 活动（`ActivityOptions.CancellationPolicy`） | 子工作流（`ChildWorkflowOptions.CancellationPolicy`） |
| --- | --- | --- |
| 请求其停止并立即继续 | `workflow.ActivityCancellationTryCancel` | `workflow.ChildCancellationTryCancel` |
| 等待其停止 | `workflow.ActivityCancellationWaitForStop` | `workflow.ChildCancellationWaitForCompletion` |
| 让其继续运行 | `workflow.ActivityCancellationAbandon`，需要有限的 `ScheduleToCloseTimeout` | `workflow.ChildCancellationAbandon` |

活动策略为空时使用 Server 的默认值。子工作流策略为空时，子工作流继续运行，与 `CallChildWorkflow` 的行为相同。

`ChildWorkflowOptions.ParentClosePolicy` 决定父运行关闭时（无论以何种方式关闭）仍处于打开状态的子工作流如何处理。默认值 `workflow.ParentCloseAbandon` 让其继续运行。`workflow.ParentCloseRequestCancellation` 在父工作流的取消请求和清理期限下，请求其进行协作式取消。`workflow.ParentCloseRequestCancel` 立即取消它，`workflow.ParentCloseTerminate` 则终止它。Server 会在父工作流的历史中，在其结果之后记录 `ParentClosePolicyApplied`。

```go
result, err := workflow.CallChildWorkflowWithOptions(ctx, ProcessOrder, OrderInput{OrderID: "1042"},
	workflow.ChildWorkflowOptions{CancellationPolicy: workflow.ChildCancellationWaitForCompletion})
```

### 取消作用域 {#cancellation-scopes}

`workflow.WithCancellationScope` 在一个作用域中运行工作流的一部分，取消该作用域不会取消整个运行。在主体中启动的活动、定时器和子工作流是该作用域的成员。作用域被取消时，Server 会停止其仍处于打开状态的成员，主体中的等待返回设置了 `ScopeID` 的 `*workflow.CancellationError`。工作流在作用域之后继续执行：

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

- `scope.Cancel(ctx, workflow.ScopeCancelOptions{Reason: "..."})` 从主体中请求取消。更新处理器可以通过 `workflow.CurrentCancellationScope(ctx).Cancel` 取消工作流正在其中等待的作用域。取消会传递到该作用域的下一次等待：一个仍处于打开状态的活动、定时器或子工作流，或者主体启动的下一个此类操作。`CleanupTimeout` 设置清理时间预算，以整秒计，范围为 1 秒到 1 小时，默认 30 秒。
- 作用域可以嵌套。取消一个作用域会取消其未屏蔽的内层作用域。使用 `CancellationScopeOptions{Shielded: true}` 打开的作用域不会随其父作用域或运行一起被取消，因此其成员会运行至完成。
- 运行取消以作用域取消的形式传递到未屏蔽的作用域。随后，运行自身的 `*workflow.CancellationError`（`ScopeID` 为空）会传递到所有作用域之外的下一次等待。返回该错误即可使运行以已取消状态关闭。在 Server 3.75.0 上，请求之后仍可以打开作用域，直到运行的取消到达。这需要 Go 1.21.3 或更高版本。在此之后（在更早的 Server 上则是请求之后立即），不会再打开新的作用域，`WithCancellationScope` 会返回原因 `cancellation_scope_run_not_active`。
- 作用域的成员一次运行一个。`workflow.Parallel`、`workflow.All` 和 `workflow.Select` 在作用域内会被拒绝。子工作流可以使用任意取消策略。
- 自 1.17.0 版本起，当 Server 在 `cancellation_scopes.activity_cancellation_policies` 中列出 `abandon` 时（Native 3.67.0 及更高版本），作用域中的活动可以使用 `ActivityCancellationAbandon`。作用域的取消会让该活动继续运行，直到其 `ScheduleToCloseTimeout`。如果历史在取消传递到该等待之前已记录活动的结果，等待它会返回该结果；否则返回该作用域的 `*workflow.CancellationError`。之后的结果会被记录，但不会改变该等待已返回的内容。如果运行在活动仍在运行时完成，Server 会将其与运行的其他打开工作一起取消。在较旧的 Server 上，该活动会以原因 `cancellation_scope_activity_abandon_not_supported` 被拒绝。
- 自 1.14.0 版本起，当 Server 将 `signal_wait` 和 `condition_wait` 列为作用域成员时（Native 3.63.0 及更高版本），`workflow.AwaitSignal`、`workflow.AwaitCondition` 以及预备的信号和条件 future 会加入该作用域。作用域的取消会取消处于打开状态的等待及其超时，等待返回该作用域的 `*workflow.CancellationError`。先返回的等待保留其结果，取消之后到达的信号会为下一个同名的 `AwaitSignal` 缓冲。在较旧的 Server 上，会在作用域中打开的等待会被拒绝。
- 作用域的取消交付之后，该作用域中不会再开始新的步骤。自 1.22.0 版本起，其中后续的每个步骤都会立即返回同一个 `*workflow.CancellationError`。请在作用域之后，或在设置了 `Shielded` 的作用域中执行清理。
- 自 1.22.0 版本起，被拒绝的步骤不再是工作流中的错误。工作流任务会以 `*workflow.CancellationScopeError` 失败，Worker 会将其写入日志，Server 会重试该任务。随后，能够运行该步骤的 Worker 会继续该运行。在更早的版本中，工作流会收到该错误，Saga 会执行其补偿。

作用域需要通告 `cancellation_scopes` 版本 1 的 Server（Native 3.58.0 及更高版本），以及已协商协作式工作流取消的 Worker。在较旧的 Server 上，打开作用域会以原因 `cancellation_scope_execution_not_supported` 被拒绝。已记录的作用域历史可以通过 `worker.ReplayExport` 重放。`workflowtest` v1.6.0 及更高版本运行 Native 3.58.0，因此可以运行作用域。所有 SDK 共有的行为请参阅[取消作用域](/docs/features/cancel-and-terminate#cancellation-scopes)。

如需立即停止运行且不执行清理，请取消或终止该运行：

```go
receipt, err := handle.Cancel(ctx, client.CancelOptions{Reason: "customer withdrew the order"})
// or: receipt, err := handle.Terminate(ctx, client.TerminationOptions{Reason: "duplicate order"})
```

`Cancel` 以状态 `cancelled` 关闭运行，`Terminate` 以状态 `terminated` 关闭运行。两者都不会运行工作流清理代码。`receipt.CommandID` 标识 Server 的命令。原因是可选的，最多 1000 个字符。已关闭的运行会被拒绝，返回 `Code` 为 `run_not_active` 的 `*client.Error`；已不是当前运行的运行则以 `historical_run_command_rejected` 被拒绝。请参阅[取消与终止](../features/cancel-and-terminate.md)。

当使用 `client.StartOptions.TimeoutCleanup` 启动的运行到达其工作截止时间时，它的等待会返回一个 `*workflow.CancellationError`，其 `Cause` 为 `workflow.CancellationTimeout`；其他取消报告 `workflow.CancellationRequested`。请参阅[由截止时间触发的清理](../features/timeouts.md#timeout-cleanup)。

## 工作流输出流 {#workflow-streams}

工作流输出流是由 Server 保存的、具名且作用域限于单次运行的输出日志。自 1.11.0 版本起，工作流代码向流输出，客户端读取流。[工作流输出流](/docs/polyglot/workflow-streams/)描述了适用于所有 SDK 的模型。

```go
// In the workflow:
if err := workflow.AppendStream(ctx, "progress", workflow.StreamItem{Payload: map[string]any{"percent": int64(50)}}); err != nil {
	return "", err
}
if err := workflow.CloseStream(ctx, "progress", 0); err != nil {
	return "", err
}
```

第一次追加会打开该流。每次输出都与工作流任务一起记录，与 `SideEffect` 类似，重放不会再次输出。条目幂等键由任务的命令标识和输出的位置派生，因此重试的任务会保持其偏移量。输出不会等待，也不会推进 `ctx.Now()`。`workflow.AppendStreamWithOptions` 设置积压上限，`workflow.FailStream` 以读取者可见的原因结束该流。已关闭的流会按其保留期保存：0 表示使用 Server 的默认值一小时，最长为 30 天。

输出需要公布 `workflow_stream_directives` 的 Server，即 Native Server 3.62.0 或更高版本。更早的 Server 会丢弃输出，因此在这类 Server 上，Worker 会以 `workflow_stream_directives_unavailable` 使工作流任务失败。

在客户端，`sdk.WorkflowStream(workflowID, runID, name)` 不发出请求即返回一个句柄，`sdk.ListWorkflowStreams` 列出一次运行的流：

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

`Read` 从包含该位置的偏移量开始返回条目，使用 `Wait` 时最多长轮询 60 秒等待新条目。取消 `ctx` 会取消轮询。`page.Terminal` 表示流已结束且读取已到达末尾。句柄还可以对该流执行 `Describe`、`Append`、`Close` 和 `Fail`。客户端追加属于外部生产者：请为其条目提供稳定的幂等键，使重试的追加保持其首次偏移量。条目的 `PayloadReference` 是外部引用，SDK 原样传递而不打开它。

## 消息流 {#message-streams}

消息流是工作流实例上的有序收件箱。生产者使用 `client.AppendMessage` 追加消息，工作流代码使用 `workflow.ReceiveMessages` 或 `workflow.ReceiveMessage` 接收消息。类型化的 `dw.MessageStream` 引用为双方指明流及其输入类型：

```go
var OrderEvents = dw.MessageStream[OrderEvent]("order-events")

// Producer: the message ID is the producer's key for the message.
appended, err := client.AppendMessage(ctx, handle, OrderEvents, "order-event:77", OrderEvent{SKU: "sku-1"})

// Workflow code: wait for the first message, then take up to 10.
messages, err := workflow.ReceiveMessages(ctx, OrderEvents, 10)
```

每个 `workflow.Message` 包含 `StreamName`、`MessageID`、`Position` 和类型化的 `Input`。接收会一直等待，直到流中有工作流尚未接收的消息，然后按位置顺序最多返回批大小（1 到 100）条消息。`client.MessageAppend` 包含 `RunID`、`Position`、`CursorPosition`，以及一个 `Duplicate` 标志，用于表示以相同输入重复的消息 ID。continue-as-new 会保留每个流的位置以及该运行未接收的消息。接收需要一个声明了 `message_streams` 的 Server（Native 3.71.0 及更高版本）；没有它，或者在带有负载 `Protector` 的 Worker 上，接收会让工作流任务以 `message_streams_unavailable` 失败。带有 `Protector` 的客户端会拒绝追加，因为 Server 会把消息输入以未受保护的形式交付给工作流代码。请参阅[消息流](../features/message-streams.md)。

## Saga 补偿 {#saga-compensation}

当后续步骤失败时，`workflow.Saga` 会撤销已完成的步骤。在正向步骤成功后注册其补偿。`Compensate` 按注册的逆序运行各项补偿，并返回供工作流返回的错误：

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

补偿是普通的工作流代码，因此 Saga 本身不记录任何历史，其重放方式与手写的清理代码相同。当所有补偿都成功时，`Compensate` 原样返回引发补偿的失败。当某项补偿失败时，它会停止并返回 `*workflow.SagaCompensationError`；`SagaOptions.ContinueOnError` 会运行其余补偿并报告每个失败。该错误的 `Failures` 列出每项补偿的 `Name`、`RegistrationOrder`（从 1 开始）和 `Err`。它解包为引发补偿的失败，因此运行会以该失败的 `*dw.ApplicationError` 类型和消息失败。补偿逐个运行。

协作式取消之后也会运行补偿：将 `*workflow.CancellationError` 传给 `Compensate`。后续等待照常运行，因此补偿可以调用活动，返回该结果会使运行以已取消状态关闭。

## 错误 {#errors}

- **活动失败。** 返回 `*dw.ApplicationError` 可以控制失败如何跨越进程边界。它的 `Type`、`Message`、`NonRetryable` 标志和 `Details` 会报告给 Server，而 `Cause` 在进程内仍可供 `errors.Is` 和 `errors.As` 使用。`NonRetryable` 在包装链中的任何位置都会生效。其他错误以类型 `GoActivityFailure` 报告。
- **活动结果。** 在工作流代码中，使用 `errors.As` 将已记录的最终失败或超时读取为 `*dw.ActivityError`。对于应用错误，`Cause` 包含可跨 SDK 传递的类型、消息、重试标志和解码后的详情，`Causes` 从直接原因开始列出已记录的可跨 SDK 传递的原因（`Type` 和 `Message`）。超时会记录 `TimeoutKind` 和 `TimeoutMessage`，且 `Cause` 为 `nil`。`TimeoutKind` 是 `dw.TimeoutKind`，例如 `dw.TimeoutStartToClose`、`dw.TimeoutScheduleToStart`、`dw.TimeoutScheduleToClose` 或 `dw.TimeoutHeartbeat`。要获取应用错误，请以 `*dw.ApplicationError` 为目标类型调用 `errors.As`，或使用 `dw.IsApplicationErrorType(err, "CardDeclined")` 匹配其类型。
- **子工作流结果。** 未完成即关闭的子工作流会返回 `*dw.ChildWorkflowError`，其中包含子工作流的 `WorkflowType`、`InstanceID`、`RunID`、一个 `dw.ClosedReason`，以及子工作流记录了应用失败时位于 `Cause` 中的该失败。
- **工作流错误。** 工作流返回的错误会使运行失败。包装链中最内层的 `*dw.ApplicationError` 提供该失败的类型、消息和详情，链中任何位置的 `NonRetryable` 决策都会保留。其他任何错误会以类型 `GoWorkflowFailure` 和错误文本使运行失败。panic 或重放不匹配会使工作流任务失败，而不会使运行失败：运行保持打开状态，修复后的 Worker 可以恢复它。在 v0.34.0 之前，除 `ApplicationError` 之外的返回错误只会使任务失败。
- **重放偏差。** `*worker.ShapeMismatch` 会报告编写的命令和已记录的命令、历史序号、源代码行，以及稳定的 `Reason`，例如 `recorded_command_mismatch`、`recorded_command_detail_mismatch`、`timer_delay_mismatch` 或 `activity_identity_mismatch`。重放期间无法解码的负载会产生 `payload_type_mismatch`，并附带已记录的历史序号。
- **客户端错误。** 失败的请求返回 `*client.Error`，其中包含 `Operation`、`Endpoint`、`Code`、`StatusCode`，以及可能存在的 `RetryAfterSeconds`。运行未完成时，`Result` 返回一个 `*client.Error`，其 `Code` 为 `failed`、`cancelled` 或 `terminated`。
- **注册错误。** `*worker.RegistrationError` 会指出发生冲突的注册位置。

## 活动失败原因 {#activity-failure-causes}

从 v1.0.0 起，活动可以用一条可移植原因链报告失败的原因。将 `*dw.FailureCause` 设为活动返回的 `ApplicationError` 的 `Cause`，并通过它自身的 `Cause` 串联更多原因，直接原因在前：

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

工作流代码从 `ActivityError.Causes` 读取它们：

```go
var activityErr *dw.ActivityError
if errors.As(err, &activityErr) {
	for _, cause := range activityErr.Causes {
		ctx.Logger().Info("activity failure cause", "type", cause.Type, "message", cause.Message)
	}
}
```

只有当 worker 的注册响应通告了 `activity_failure_cause_chain` 能力时，worker 才会发送原因。这需要启用 `DW_ACTIVITY_FAILURE_CAUSES_ENABLED=true` 的原生 Server 3.54.0 或更高版本。配置了载荷保护器的 worker 不发送原因。列表在第一个不是 `*dw.FailureCause` 的环节处结束（包括 `fmt.Errorf` 包装或 `errors.Join`），也在第一个超出通告限制的原因处结束。字符串从不被修剪或截断。如果 Server 拒绝该列表，worker 会记录拒绝（不含原因文本），并不带原因再报告一次同一个失败。原因从不改变所报告的类型、详情或重试决定。

工作流 worker 会注册 `activity_failure_cause_chain_reader`。请在开启 Server 设置之前升级它们。保留原因的运行只能以可移植信封导出：`handle.ExportPortableHistory(ctx, client.PortableHistoryOptions{})` 会请求并校验它，`worker.ReplayExport` 会重放它。 推出顺序请参阅[活动失败原因链](../failures-and-recovery.md#activity-failure-cause-chains)。

## 负载保护 {#payload-protection}

负载保护使用应用自己持有的密钥加密业务值，因此 Server 及其运维人员只存储密文。在 `client.Config.PayloadCodec` 和 `worker.Config.PayloadCodec` 上设置相同的 `payload.Codec`，并使命名空间的拼写与其在 Server 上注册时完全一致：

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

- **密钥。** `payloadcrypto` 模块（`v0.3.0`）提供基于 XChaCha20-Poly1305 的 `Keyring`。每个 `payloadcrypto.Key` 都有一个稳定的 `ID`（1 到 128 个字母、数字、`.`、`_`、`:` 或 `-`）和来自密钥存储的 32 字节密钥 `Bytes`。`NewKeyring(writerID, keys)` 使用写入密钥加密新值，并打开由密钥环中任一密钥加密的值。写入 ID 为空会生成只读密钥环。
- **轮换。** 使用旧密钥和新的写入 ID 构建新的密钥环；只要仍有保留的历史使用旧密钥，就要保留这些密钥。
- **迁移。** 在现有运行迁移到保护期间，`Codec.AllowPlainRead` 还会读取普通的 Avro 帧。设置了 `Protector` 时，写入始终受保护。
- **自定义保护器。** `payload.Protector` 具有作用于 `avro.ProtectedValue` 帧的 `Seal` 和 `Open` 方法。`payload.Context` 将每个负载绑定到其命名空间和 `payload.Boundary`（例如 `payload.ActivityInput`），`Context.AssociatedData(keyID)` 返回经过认证的字节。失败可与 `payload.ErrKeyUnavailable`、`ErrAuthenticationFailed`、`ErrProtectionRequired` 及其他 `payload` 错误匹配。
- **命令。** 带键的信号和所有更新都必须预备（如[信号](#signals)和[更新](#updates)中所述），以便重试时发送原始密文。带有信号、更新或查询处理器的 Worker 在注册之前，会检查 Server 是否支持受保护的信号、更新和查询。

保护器在各 Worker 槽位上并发运行，因此必须能够安全地并发使用。保护涵盖的范围以及如何跨 SDK 轮换密钥，请参阅[保护载荷](./payload-protection.md)。

## 外部负载存储 {#external-payload-storage}

当命名空间启用外部负载存储时，Server 将大型负载保存在其对象存储中，历史中只保存引用。Go Worker 和 `Handle.Result` 会解析引用，并在解码之前校验其大小和摘要。设置了 `Protector` 时，Worker 会将超过命名空间阈值的受保护活动和工作流结果存入外部存储。

从 1.6.0 版本起，客户端和 Worker 可以自动存储大型负载。请在各自的配置中启用：

```go
sdk, err := client.New(client.Config{Endpoint: endpoint, Token: token, OffloadLargePayloads: true})
w := worker.New(&registry, worker.Config{Endpoint: endpoint, Token: token, TaskQueue: "orders", OffloadLargePayloads: true})
```

启用 `client.Config.OffloadLargePayloads` 后，`Start`、`StartNamed`、`Signal`、`SignalWithRequestID`、`SignalWithStart`、`Query` 和更新的输入遵循来自 `GET /api/cluster/info` 的命名空间策略，规则与 PHP、Python 和 Rust 客户端相同：

- 编码后的输入大于 `threshold_bytes` 时，会被上传并以引用发送。大小在经过任何 `Protector` 之后测量。恰好等于阈值的输入保持内联。
- 只要请求仍大于 Server 的负载上限，就会继续上传剩余输入中最大的一个。
- 当输入大于存储上限（`external_payload_oversized`）、请求无法容纳（`payload_too_large`），或输入必须存储但命名空间的存储不可用（`external_payload_unavailable`）时，调用会返回 `*client.Error` 且不发送任何内容。不会回退为内联。

客户端最多每分钟读取一次策略。`Query` 还会读取 Worker 以引用方式存储的结果。

启用 `worker.Config.OffloadLargePayloads` 后，超过阈值的未受保护活动和工作流结果会以同样方式存储。从 Go SDK v1.8.0 起，当服务器报告 Native Server 3.58.0 或更高版本时，较大的更新和副作用结果也会以同样方式存储（[server#1805](https://github.com/durable-workflow/server/pull/1805)）。使用更早的 SDK 或更旧的服务器时，未受保护的更新和副作用结果保持内联，因为 Native Server 3.57.0 仅对受保护的负载接受此处的引用（[server#1802](https://github.com/durable-workflow/server/issues/1802)）。

未启用该选项时，客户端只在你要求时才存储输入。请在首次 `Submit` 之前对预备的信号或更新调用 `Offload`，并在每次重试时使用返回并保存的值：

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

进行离线重放时，请在 `ReplayOptions.ExternalPayloads` 中传入已存储的字节，以引用 ID 为键；重放不会发出网络请求。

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

`worker.ReplayExport` 重放单个原生历史导出，`worker.ReplayContinuation` 则针对后继运行记录的输入重放已继续的运行。离线重放器与实时 Worker 使用相同的命令匹配器和注册表；`ctx` 没有截止时间时，它以 30 秒为期限运行。

`ReplayExportWithOptions`、`ReplayDirectoryWithOptions` 和 `ReplayContinuationWithOptions` 接受一个 `worker.ReplayOptions`：

| 字段 | 用途 |
| --- | --- |
| `MaxBundleBytes` | 可接受的最大导出大小，为零时为 64 MiB。更大的导出返回 `*worker.ExportTooLarge`。 |
| `SigningKey` | 要求可移植导出带有有效签名。 |
| `PayloadCodec`, `PayloadNamespace` | 打开受保护的负载。请从可信配置中提供命名空间，例如搭配只读的 `payloadcrypto` 密钥环。 |
| `ExternalPayloads` | 被引用负载的已存储字节，以引用 ID 为键。 |
| `ConditionBindings` | 将其他 SDK 记录的条件与 Go 谓词对应起来。 |

在将工作流移植到 Go 的过程中，实验性的 `worker/interop` 包可重放由其他 SDK 记录的历史：`interop.ReplayActivity` 和 `interop.ReplayChildWorkflow` 匹配按位置传递的 Avro 参数，`interop.RecordedVersion` 读取已记录的版本标记，`interop.ConditionBinding` 用于填充 `ReplayOptions.ConditionBindings`。仅在为离线重放注册的工作流中使用它们。

## 指标与日志 {#metrics}

将 `client.Config.Metrics` 和 `worker.Config.Metrics` 设置为一个 `metrics.Recorder`。它会接收共享的客户端和 Worker 计数器，以及以秒为单位的直方图：

- `durable_workflow_client_requests` 和 `durable_workflow_client_request_duration_seconds`，标签为 `method`、`route`、`plane`、`status_code` 和 `outcome`
- `durable_workflow_worker_polls`、`durable_workflow_worker_poll_duration_seconds`、`durable_workflow_worker_tasks` 和 `durable_workflow_worker_task_duration_seconds`，标签为 `task_kind`、`task_queue` 和 `outcome`
- `durable_workflow_worker_task_schedule_to_start_seconds`，标签为 `task_kind` 和 `task_queue`
- `durable_workflow_worker_sticky_cache`，标签为 `task_queue` 和 `outcome`（`hit`、`miss`、`eviction` 或 `forced_cold_replay`），自 1.13.0 版本起随[粘性执行](#sticky-execution)提供

路由是有界的模板，例如 `/workflows/{workflow_id}/runs/{run_id}`。请将任务队列名称的数量控制在有限范围内，以控制标签基数。将 `Metrics` 保留为 nil 即可禁用记录。`metrics` 包将这些名称导出为常量，例如 `metrics.WorkerTasks`。嵌入 `metrics.NoopRecorder` 即可只实现所需的方法。记录器必须能够安全地并发使用。

`otel` 模块（`v0.4.0`）将相同的指标上报给 OpenTelemetry meter：

```go
recorder, err := dwotel.NewRecorder(provider.Meter("durable-workflow"))
if err != nil {
	return err
}
clientConfig.Metrics = recorder
workerConfig.Metrics = recorder
```

该示例将 `go.durable-workflow.com/sdk/otel` 导入为 `dwotel`。

客户端和 Worker 接受 `*slog.Logger`。Worker 任务失败日志携带任务标识和类型化失败代码，但不包含错误文本，因为错误文本可能含有负载值。在工作流和处理器代码中使用 `ctx.Logger()`，在活动中使用 `worker.ActivityLogger(ctx)`。

## 追踪 {#tracing}

要将客户端请求关联到应用的追踪，请在其上下文中附加 W3C trace parent：

```go
ctx = tracecontext.WithTraceParent(ctx, "00-4bf92f3577b34da6a3ce929d0e0e4736-00f067aa0ba902b7-01")
handle, err := client.Start(ctx, sdk, ProcessOrder, options, input)
```

当 Native Server 启用了追踪上下文（`DW_OBSERVABILITY_CONTEXT_ENABLED=true`）时，客户端会在启动、信号、更新和取消请求中发送版本 00 的 trace parent。Native 3.40.0 增加了启动、信号和更新，3.41.0 增加了取消。无效的值会清除 parent。`tracecontext.TraceParent(ctx)` 可将其读回，`tracecontext.ValidTraceParent` 用于检查某个值。

当 Server 提供追踪上下文时，`worker.ActivityLogger(ctx)` 会添加来自运行启动上下文的 `trace_id` 和 `trace_parent_span_id`，实时工作流日志也携带相同的标识符。

`otel` 模块（`v0.4.0`）为每个工作流任务和每次活动尝试创建一个 span。将它的拦截器放在 `worker.Config.Interceptors` 的第一位：

```go
tracing, err := dwotel.NewTracingInterceptor(provider.Tracer("durable-workflow"))
if err != nil {
	return err
}
workerConfig.Interceptors = []worker.Interceptor{tracing}
```

这些 span 名为 `durable.workflow.task` 和 `durable.activity.attempt`，携带与 PHP、Python 和 Rust SDK 相同的标识符属性，从不包含载荷或错误文本。当 Server 提供了运行的追踪父级时，它就是 span 的父级；否则 span 会开始一个新的追踪。活动回调的上下文携带该尝试 span。

要改用自己的 tracer 创建工作流任务 span，请设置 `worker.Config.StartWorkflowTrace`。它接收一个 `worker.WorkflowTrace`，其中包含运行的 `TraceParent`，以及唤醒该任务的信号、更新或取消的 `CommandTraceParent`，并可以返回一个结束该 span 的函数。该钩子标注为 `Experimental:`，因为内置任务 span 可能会取代它。

## 在进程内测试工作流 {#in-process-tests}

`worker.RunWorkflowInProcess` 使用虚拟时钟和注册表中的活动替身，通过 Worker 的重放引擎运行工作流。定时器会直接跳到其预定时间，运行结束后返回一份可以重放的历史：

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

`run.Result` 是类型化结果。工作流返回错误时，该调用会返回该错误以及失败运行的历史。它支持使用默认选项且成功的活动、成功的本地活动，以及顺序执行的定时器。本地活动的替身只运行一次，历史按 Native 的方式记录它。缺少替身、替身失败或出现其他命令时，会返回错误以及截至此时记录的历史。请为每个并行测试使用各自的 `Registry`。

## 使用开发服务器测试 {#testing}

`workflowtest` 模块（`v1.19.16`）为每个测试启动一个隔离的 `dw` 开发服务器，使用空闲的回环端口、独立的 SQLite 数据和新生成的令牌。它在首次使用时下载并校验固定版本的 CLI 2.39.0，其服务器内嵌 Native Server 3.74.0：

```go
server := workflowtest.StartDevServer(t)
cfg := client.Config{Endpoint: server.Endpoint(), Token: server.Token()}
```

`server.ExportHistory(ctx, workflowID, runID)` 将一次运行捕获为历史导出，供 `worker.ReplayExport` 使用。`server.Restart(t)` 会停止服务器并在原地重新启动它，保留相同的地址和数据，因此测试可以检查运行能否在 Server 重启后继续存在。

## 使用 workflowcheck 检查工作流代码 {#workflowcheck}

`analyzer` 模块（`v0.2.0`）提供 `workflowcheck`，这是一个用于发现不可安全重放的工作流代码的 `go vet` 分析器。构建它，然后在工作流包上运行：

```sh
go install go.durable-workflow.com/sdk/analyzer/cmd/workflowcheck@v0.2.0
go vet -vettool="$(go env GOPATH)/bin/workflowcheck" ./workflows/...
```

它检查第一个参数为 `workflow.Context` 或 `workflow.ReadOnlyContext` 的函数，以及这些函数在包内进行的调用，查找系统时钟时间、随机值、map 迭代、goroutine 和 channel，以及常见的文件系统、HTTP 和数据库 I/O。它还会检查只读处理器、条件谓词和 `SideEffect` 回调中的持久操作。没有工作流函数的包会产生一条诊断，因此在 CI 中可以发现选错了包。通过动态分派或从其他包到达的代码仍需要审查和重放测试。`analyzer.WorkflowCheck` 是供你自己的驱动程序使用的 `*analysis.Analyzer`。

## API 稳定性 {#api-stability}

Go SDK 遵循语义化版本。在 v1 中，导出的标识符保持其含义，但文档中带有 `Experimental:` 段落的标识符除外，它们可能在次版本中发生变化：

- `worker/interop` 包
- `workflow.ErrSelectionLost`
- `worker.Config.StartWorkflowTrace` 和 `worker.WorkflowTrace`
- `worker.ShapeMismatch.ConformanceReport` 和 `worker.ShapeMismatchReport`

选项是一个结构体；通常不需要选项的操作同时提供简短形式和 `WithOptions` 形式。时长使用 `time.Duration`。来自封闭集合的 Server 值是带常量的类型化字符串：`dw.RunStatus`、`dw.ClosedReason` 和 `dw.TimeoutKind`。`metrics.Recorder` 和 `payload.Protector` 不会增加方法；后续能力将以可选接口的形式提供。[升级到 v1](https://github.com/durable-workflow/sdk-go/blob/v1.0.0/docs/upgrading-to-v1.md) 列出了自 v0.33 以来的所有变更。

## 尚不支持的功能 {#not-yet-supported}

1.21.0 版本未提供：

- 对两个以上 future 的首个完成选择，或对 `workflow.Select` 所列组合之外的配对的选择
- 与其他种类同组的条件等待，或在带有更新处理器的工作流中使用条件等待组
- 向包含子工作流的组，或包含子工作流或信号成员的选择传递取消
- 注册搜索属性；参见
  [搜索属性](../features/search-attributes.md)

每项功能在 SDK 的 main 分支上可用后，都会加入本指南。

## Laravel Go 集成 {#laravel-go}

[Laravel Go 集成](https://github.com/durable-workflow/sdk-go/releases/tag/integrations/laravel/v0.14.0)可将 Laravel Go 应用连接到 Durable Workflow。它需要 Go 1.27 或更高版本。创建应用后，先预览安装程序的更改，再应用这些更改。

```sh
laravel new --go my-app
cd my-app
go run go.durable-workflow.com/sdk/integrations/laravel/cmd/install@v0.14.0 --dry-run
go run go.durable-workflow.com/sdk/integrations/laravel/cmd/install@v0.14.0
```

安装程序会注册软件包并创建 `durable.Register` 函数，用来注册工作流和活动。请在此函数中添加处理程序，并[配置 Laravel 应用的数据库](https://laravel.com/go/docs/installation#databases-and-migrations)。在一个终端中启动本地 Durable Workflow Server。

```sh
dw server:start-dev
```

在另一个终端中，从应用目录启动 Laravel。

```sh
laravel dev
```

该集成读取[所有 SDK 共用的环境变量](./sdk-environment.md)。Laravel 会启动 Worker，并在 Go 源代码更改时重新加载。关闭时，Worker 会停止轮询，并留出时间让正在执行的任务完成。默认任务队列为 `default`。有关本地凭据、自定义启动配置和请求处理程序，请参阅[手动设置](https://github.com/durable-workflow/sdk-go/tree/integrations/laravel/v0.14.0/integrations/laravel#manual-setup)和[审批示例](https://github.com/durable-workflow/sdk-go/tree/integrations/laravel/v0.14.0/integrations/laravel/examples/approval)。

通过电子邮件发送审批请求时，可以使用签名信号链接。打开链接会显示确认表单。重复提交表单只会在选定的运行中记录一条信号。 [签名信号链接](https://github.com/durable-workflow/sdk-go/blob/integrations/laravel/v0.14.0/integrations/laravel/README.md#signed-signal-links)

## 延伸阅读 {#further-reading}

- [Go SDK 站点](https://go.durable-workflow.com/)
- [Go SDK 源码与 README](https://github.com/durable-workflow/sdk-go)
- [各 SDK 支持的功能](/docs/capabilities/)
- [Worker 协议](./worker-protocol.md)
- [Avro Value 协议](./avro-value-protocol.md)
- [SDK 中立性](/docs/sdk-neutrality/)
