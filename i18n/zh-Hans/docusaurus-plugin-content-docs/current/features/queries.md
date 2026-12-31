---
sidebar_position: 2
title: 查询
description: 在不改变工作流的情况下读取 Durable Workflow Server 上工作流的状态，涵盖 Go、PHP、Python、Rust 和 TypeScript 中的查询处理器，以及 Server 的路由、超时和拒绝规则。
tags:
  - queries
  - visibility
keywords:
  - 工作流查询
  - 查询处理器
  - 读取工作流状态
---

import Tabs from '@theme/Tabs';
import TabItem from '@theme/TabItem';

# 查询 {#queries}

查询向一次工作流运行提出一个具名问题，并返回答案。它不会改变运行，也不会向其历史添加任何内容。
可以用查询来展示运行的进度，例如订单所处的阶段。要改变运行，请使用[信号](./signals.md)
或[更新](./updates.md)；要按某个值查找运行，请使用[搜索属性](./search-attributes.md)。

## Server 如何处理查询 {#what-the-server-does-with-a-query}

查询是[控制平面](../polyglot/server-api-reference.md#workflow-commands)上的
`POST /api/workflows/{workflowId}/query/{queryName}`。它指向当前运行。
指定运行的形式 `/api/workflows/{workflowId}/runs/{runId}/query/{queryName}`
可以指向任何仍被保留的运行，包括已关闭或已 continue-as-new 的运行。

Server 本身并不运行工作流代码。它会：

1. 根据运行的 `WorkflowStarted` 事件中记录的查询契约检查名称和参数；
2. 在运行的任务队列上放置一个短期存在的查询任务；
3. 等待一个声明支持查询并且能够运行该工作流类型的 Worker 重放运行的历史并调用处理器；
4. 把处理器的结果作为 `result` 返回，同时返回 `workflow_id`、`run_id` 和 `query_name`。

查询读取的是 Server 已经提交的历史。Server 已接受但 Worker 尚未应用的信号或更新
不属于答案的一部分。查询不会向运行写入任何内容，因此它永远不会出现在历史中，也永远不会唤醒工作流。

在以下情况下，Server 会拒绝查询或使其失败：

| 拒绝原因 | 状态码和 `reason` |
| --- | --- |
| 命名空间中不存在该工作流或该运行。 | `404`，`instance_not_found` |
| 运行声明了查询，但不包括这一个。 | `404`，`rejected_unknown_query` |
| 参数与查询声明的参数不匹配。 | `422`，`invalid_query_arguments`，并附带 `validation_errors` |
| 历史保留策略已清除该运行的历史。 | `409`，`query_history_unavailable` |
| 该运行的任务队列上没有支持此工作流查询的存活 Worker。 | `409`，`query_worker_unavailable` 或 `query_worker_incompatible` |
| 在查询超时之前，没有空出可打开新查询的名额。每个命名空间在每个 Server 进程中有 16 个名额。 | `429`，`query_task_queue_full`；参见[任务队列准入](../polyglot/task-queue-admission.md) |
| 在查询超时之前，没有 Worker 领取该任务，或 Worker 没有应答。 | `504`，`query_task_not_claimed`、`query_worker_execution_timeout` 或 `query_worker_timeout` |
| 处理器抛出了异常或返回了错误。 | `409`，Worker 给出的失败原因（默认为 `query_rejected`），并附带其消息 |

查询超时为 `DW_QUERY_TASK_TIMEOUT` 秒，默认 45 秒。它从请求开始计时，包括等待 Worker 或名额的时间。
在没有兼容的 Worker 可用时，Server 会一直重试直到超时，然后才应答
`query_worker_unavailable`。参见
[Worker 协议与查询传输](../polyglot/server-config-reference.md#worker-protocol-and-query-transport)。

## 应答查询 {#answer-a-query}

每个示例都在 `orders.approval` 工作流上应答一个 `current-stage` 查询，并从客户端调用它。

<Tabs groupId="sdk-language">
<TabItem value="go" label="Go" default>

```go
package orders

import (
	"context"
	"errors"

	dw "go.durable-workflow.com/sdk"
	"go.durable-workflow.com/sdk/client"
	"go.durable-workflow.com/sdk/worker"
	"go.durable-workflow.com/sdk/workflow"
)

type Order struct{ ID string }

type Approval struct{ By string }

type Stage struct{ Name string }

type stageKey struct{}

var (
	ApproveOrder = dw.Workflow[Order, string]("orders.approval")
	Approve      = dw.Signal[Approval]("approve")
	CurrentStage = dw.Query[dw.Unit, Stage]("current-stage")
)

func Register(registry *worker.Registry) error {
	return errors.Join(
		worker.RegisterWorkflow(registry, ApproveOrder, func(ctx workflow.Context, order Order) (string, error) {
			stage := &Stage{Name: "waiting-for-approval"}
			ctx = workflow.WithValue(ctx, stageKey{}, stage)
			approval, err := workflow.AwaitSignal(ctx, Approve)
			if err != nil {
				return "", err
			}
			stage.Name = "approved"
			return approval.By, nil
		}),
		worker.RegisterSignal(registry, ApproveOrder, Approve, nil),
		worker.RegisterQuery(registry, ApproveOrder, CurrentStage, func(ctx workflow.ReadOnlyContext, _ dw.Unit) (Stage, error) {
			stage, ok := ctx.Value(stageKey{}).(*Stage)
			if !ok {
				return Stage{Name: "starting"}, nil
			}
			return *stage, nil
		}),
	)
}

func ReadStage(ctx context.Context, sdk *client.Client) (Stage, error) {
	handle, err := client.SelectWorkflow[string](ctx, sdk, "order-1042")
	if err != nil {
		return Stage{}, err
	}
	return client.Query(ctx, handle, CurrentStage, dw.Unit{})
}
```

处理器会得到一个 `workflow.ReadOnlyContext`，其中包含重放后的工作流放到其上下文中的值。
它不能调用活动，也不能等待。参见 Go 文档中的[查询](https://go.durable-workflow.com/sdk/worker/#RegisterQuery)。

</TabItem>
<TabItem value="php" label="PHP">

```php
<?php

use DurableWorkflow\Attribute\Query;
use DurableWorkflow\Attribute\Signal;
use DurableWorkflow\Attribute\Workflow;
use DurableWorkflow\Client;
use DurableWorkflow\Worker\QueryContext;
use DurableWorkflow\Worker\WorkflowContext;

final class OrderApprovalWorkflow
{
    #[Workflow('orders.approval')]
    public function run(WorkflowContext $context, string $orderId): string
    {
        $context->waitCondition(
            static fn (): bool => $context->signals('approve') !== [],
            key: 'order-approved',
        );

        return $context->signals('approve')[0][0];
    }

    #[Signal('approve')]
    public function approve(string $approvedBy): void
    {
    }

    // Reads the run's committed history and returns the answer.
    #[Query('current-stage')]
    public function currentStage(QueryContext $context): string
    {
        foreach ($context->events('SignalReceived') as $event) {
            if (($event['payload']['signal_name'] ?? null) === 'approve') {
                return 'approved';
            }
        }

        return 'waiting-for-approval';
    }
}

$client = new Client(
    baseUri: getenv('DURABLE_WORKFLOW_SERVER_URL'),
    token: getenv('DURABLE_WORKFLOW_AUTH_TOKEN'),
);

$stage = $client->queryWorkflow('order-1042', 'current-stage');
```

`#[Query]` 方法在该类的一个新实例上运行，而不是在重放后的工作流状态上运行。
它会得到一个 `QueryContext`，其中包含运行的 ID 和已提交的历史，并据此计算答案。
`Worker::registerQuery()` 无需属性即可添加查询处理器。参见 PHP 文档中的
[包含二进制值的查询结果](https://php.durable-workflow.com/build/messages/#return-bytes-from-a-query)。

</TabItem>
<TabItem value="python" label="Python">

```python
from durable_workflow import Client, workflow


@workflow.defn(name="orders.approval")
class OrderApproval:
    def __init__(self) -> None:
        self.stage = "waiting-for-approval"
        self.approved_by: str | None = None

    @workflow.signal("approve")
    def approve(self, approved_by: str) -> None:
        self.approved_by = approved_by
        self.stage = "approved"

    # Runs against state rebuilt by replaying the run's history.
    @workflow.query("current-stage")
    def current_stage(self) -> str:
        return self.stage

    def run(self, ctx: workflow.WorkflowContext, order_id: str):
        yield ctx.wait_condition(lambda: self.approved_by is not None, key="order-approved")
        return self.approved_by


async def read_stage(client: Client) -> str:
    receipt = await client.query_workflow("order-1042", "current-stage")
    return receipt["result"]
```

`@workflow.query` 方法在 Worker 重放运行之后在工作流实例上运行，因此它读取的属性
与工作流代码相同。它不能修改这些属性。参见 Python SDK 文档中的
[信号、查询与更新](https://python.durable-workflow.com/guides/messages/)。

</TabItem>
<TabItem value="rust" label="Rust">

```rust
use durable_workflow::{json, Client, QueryContext, Worker};

fn register(worker: &mut Worker) -> durable_workflow::Result<()> {
    worker.register_workflow("orders.approval", |ctx, _input| async move {
        let approval = ctx.next_signal("approve").await?;
        Ok(approval[0].clone())
    });
    worker.declare_workflow_signal::<(String,)>("orders.approval", "approve")?;
    // Runs against the run's replayed history and returns the answer.
    worker.register_query("orders.approval", "current-stage", |ctx: QueryContext, _args| async move {
        let stage = if ctx.signals("approve").is_empty() { "waiting-for-approval" } else { "approved" };
        Ok(json!(stage))
    });
    Ok(())
}

async fn read_stage(client: &Client) -> durable_workflow::Result<()> {
    let stage = client.query_workflow("order-1042", "current-stage", json!([])).await?;
    println!("{stage}");
    Ok(())
}
```

`register_query` 处理器会得到一个 `QueryContext`，其中包含运行的输入、已提交的信号
及其历史。`register_replayed_query` 则会把工作流重放为一个状态值，供处理器读取。参见
Rust 文档中的[工作流列表与完整运行历史](https://rust.durable-workflow.com/durable_workflow/guide/operations/index.html#find-runs-and-read-their-history)。

</TabItem>
<TabItem value="typescript" label="TypeScript">

```ts title="queries.ts"
import { Client } from '@durable-workflow/sdk/client';
import { defineQuery, defineSignal, defineWorkflow } from '@durable-workflow/sdk/workflow';

export const approve = defineSignal<[approvedBy: string]>('approve');
export const currentStage = defineQuery<[], string>('current-stage');

export const orderApproval = defineWorkflow(
  'orders.approval',
  async (ctx, orderId: string) => {
    let stage = 'waiting-for-approval';
    ctx.setQueryHandler(currentStage, () => stage);
    const [approvedBy] = await ctx.waitForSignal(approve);
    stage = 'approved';
    return approvedBy;
  },
  { signals: [approve], queries: [currentStage] },
);

const client = new Client({
  endpoint: process.env.DURABLE_WORKFLOW_SERVER_URL ?? 'http://localhost:8080',
  token: process.env.DURABLE_WORKFLOW_AUTH_TOKEN,
});
const stage = await client.handle<string>('order-1042').query(currentStage);
```

处理器读取重放后的工作流的变量，并同步返回答案。它不能修改状态。处理器失败时，
客户端会抛出 `WorkflowQueryFailedError`。参见 TypeScript API 参考中的
[`ctx.setQueryHandler()`](https://typescript.durable-workflow.com/api/sdk/workflow/WorkflowContext/#setqueryhandler)。

</TabItem>
</Tabs>

## 各 SDK 的查询支持 {#query-support-by-sdk}

| 操作 | Go | PHP | Python | Rust | TypeScript |
| --- | --- | --- | --- | --- | --- |
| 处理器读取重放后的工作流状态 | 是，通过上下文中的值 | 否；它读取已提交的历史 | 是 | 通过 `register_replayed_query` | 是 |
| 处理器读取已提交的历史 | 否 | `QueryContext` | 否 | `QueryContext` | 否 |
| 查询特定运行 | `client.SelectRun` | `runId` 参数 | 否；只能查询当前运行 | `query_workflow_run` | 否；只能查询当前运行 |

## 编写查询处理器 {#write-a-query-handler}

- 让处理器保持快速且没有副作用。它在 Worker 上的一个短期任务中运行，可能会运行许多次。
- 处理器不能启动活动、定时器或其他持久操作，它所做的任何事情都不会被记录。
- 只返回调用方需要的内容。答案和其他值一样，通过
  [负载信封](../polyglot/avro-value-protocol.md)传输。
- 声明查询。当运行声明了任何查询时，Server 会拒绝它未声明的名称。以完成该运行最近一个工作流任务的
  Worker 的声明为准。因此，新 Worker 完成该运行的一个任务后，它添加的查询即可使用。

查询通过 Worker 读取运行。要筛选或列出许多运行，请改为把该值记录为
[搜索属性](./search-attributes.md)；要获取运行的状态，请使用
[工作流状态](../defining-workflows/workflow-status.md)。
