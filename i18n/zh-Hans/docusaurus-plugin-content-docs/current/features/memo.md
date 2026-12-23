---
sidebar_position: 11
title: Memo
description: 在 Durable Workflow Server 上为工作流运行附加一个由不建索引的值组成的 memo，在启动时或从工作流代码中设置它，并在 Go、PHP、Python、Rust 和 TypeScript 中读回它。
tags:
  - visibility
  - memo
keywords:
  - 工作流 memo
  - 工作流元数据
  - upsert memo
---

import Tabs from '@theme/Tabs';
import TabItem from '@theme/TabItem';

# Memo {#memo}

memo 是附加在工作流运行上的一个值映射。Server 会存储它，并在你 describe 工作流时返回它，
但不会为它建立索引。memo 适用于供人员和工具读取的上下文，例如订单的来源或它当前所处的阶段。
对于需要按其筛选工作流列表的值，请使用[搜索属性](./search-attributes.md)。

与搜索属性一样，任何能够在该命名空间中 describe 工作流的人都能看到 memo 的值。
不要在其中放入机密或令牌。也不要根据 memo 的值做出工作流决策；请把这类数据作为输入传递，
或者在活动中读取它。

## Server 记录和拒绝什么 {#what-the-server-records-and-refuses}

客户端可以随启动请求传递 memo。工作流代码通过 upsert 命令修改它，Worker
会把该命令与任务的其他命令一起发送。Server 会把每次 upsert 合并到运行的 memo 中：

- 带有值的键会设置该键。
- 值为 `null` 的键会被删除。
- upsert 未提及的键保持不变。

每次 upsert 都会记录一个 `MemoUpserted` 事件，其中包含它修改的条目。重放会读取已记录的事件，
不会再次发送任何内容。describe 工作流会以 `memo` 返回合并后的映射。memo 的值可以是任何负载值，
包括嵌套的映射和列表。

Server 会在写入任何内容之前，检查这次写入将在运行上留下的 memo：

| 规则 | 拒绝 |
| --- | --- |
| 键为由字母、数字、`_`、`.`、`:` 或 `-` 组成的 1 到 64 个字符，并且不能是诸如 `42` 这样的数字。该规则适用于顶层键。 | `422`，`workflow_memo_validation_failed` |
| 最多 100 个键，每个值编码后最多 10,240 字节，总计 65,536 字节。 | `422`，`workflow_memo_validation_failed` |
| 编码后的映射不大于 Server 的 `memo_size` 限制。 | `422`，`structural_limit_exceeded`，`limit_kind: "memo_size"` |

被拒绝的启动不会写入任何内容。被拒绝的 upsert 会使 Server 拒绝携带它的那次工作流任务完成，
因此该任务的所有命令都不会被记录，运行会停留在原处，直到 Worker 发送一个有效的完成。
参见 [Memo 大小](../constraints/structural-limits.md#memo-size)。

当运行 continue-as-new 时，新运行会带着旧运行的 memo 启动。子工作流启动时带有父工作流的
memo 和搜索属性，子工作流的重试也会保留它们。参见
[搜索属性与 memo](./child-workflows.md#child-metadata-inheritance)。

## 设置和读取 memo {#set-and-read-a-memo}

每个示例都在 SDK 支持的情况下以一个 `source` memo 启动 `orders.process`，
在扣款前后从工作流代码中修改 memo，并读回它。

<Tabs groupId="sdk-language">
<TabItem value="go" label="Go" default>

```go
package orders

import (
	"context"
	"fmt"

	dw "go.durable-workflow.com/sdk"
	"go.durable-workflow.com/sdk/client"
	"go.durable-workflow.com/sdk/workflow"
)

type Order struct {
	ID string
}

var (
	ProcessOrder = dw.Workflow[Order, string]("orders.process")
	Charge       = dw.Activity[Order, string]("orders.charge")
)

func processOrder(ctx workflow.Context, order Order) (string, error) {
	lines := []map[string]any{{"sku": "sku-1", "quantity": 2}}
	if err := workflow.UpsertMemo(ctx, map[string]any{"stage": "charging", "lines": lines}); err != nil {
		return "", err
	}
	receipt, err := workflow.CallActivity(ctx, Charge, order)
	if err != nil {
		return "", err
	}
	// A nil value removes the key; other keys stay as they are.
	if err := workflow.UpsertMemo(ctx, map[string]any{"stage": "charged", "lines": nil}); err != nil {
		return "", err
	}
	return receipt, nil
}

func StartOrder(ctx context.Context, sdk *client.Client) error {
	handle, err := client.Start(ctx, sdk, ProcessOrder, client.StartOptions{
		WorkflowID: "order-1042",
		TaskQueue:  "orders",
		Memo:       map[string]any{"source": "checkout"},
	}, Order{ID: "1042"})
	if err != nil {
		return err
	}
	description, err := handle.Describe(ctx)
	if err != nil {
		return err
	}
	fmt.Println(description.Memo())
	return nil
}
```

`client.StartOptions.Memo` 在启动时设置 memo，使用 `client.ScheduleOptions.Memo`
创建的计划会把其 memo 复制到它启动的每次运行。
`workflow.UpsertMemo` 会随工作流任务的完成一起提交；如果代码 upsert 了不同的 memo，
重放会以 `memo_update_mismatch` 失败。`description.Memo()` 返回合并后的 memo。
参见 Go 文档中的[Memo 与搜索属性](https://go.durable-workflow.com/sdk/workflow/#UpsertMemo)。

</TabItem>
<TabItem value="php" label="PHP">

```php
<?php

use DurableWorkflow\Attribute\Workflow;
use DurableWorkflow\Client;
use DurableWorkflow\Worker\WorkflowContext;

final class OrderWorkflow
{
    #[Workflow('orders.process')]
    public function run(WorkflowContext $context, string $orderId): string
    {
        $context->upsertMemo(['stage' => 'charging', 'lines' => [['sku' => 'sku-1', 'quantity' => 2]]]);
        $receipt = $context->activity('orders.charge', [$orderId]);
        // A null value removes the key; other keys stay as they are.
        $context->upsertMemo(['stage' => 'charged', 'lines' => null]);

        return $receipt;
    }
}

$client = new Client(
    baseUri: getenv('DURABLE_WORKFLOW_SERVER_URL'),
    token: getenv('DURABLE_WORKFLOW_AUTH_TOKEN'),
);

$client->startWorkflow(
    workflowType: 'orders.process',
    workflowId: 'order-1042',
    taskQueue: 'orders',
    input: ['1042'],
    memo: ['source' => 'checkout'],
);
$memo = $client->describeWorkflow('order-1042')->memo;
```

`describeWorkflow()` 返回合并后的 memo。参见 PHP 文档中的
[客户端能做什么](https://php.durable-workflow.com/getting-started/client-setup/#what-the-client-can-do)。

</TabItem>
<TabItem value="python" label="Python">

```python
from durable_workflow import Client, workflow


@workflow.defn(name="orders.process")
class OrderProcess:
    def run(self, ctx: workflow.WorkflowContext, order_id: str):
        yield ctx.upsert_memo({"stage": "charging", "lines": [{"sku": "sku-1", "quantity": 2}]})
        receipt = yield ctx.schedule_activity("orders.charge", [order_id])
        # A None value removes the key; other keys stay as they are.
        yield ctx.upsert_memo({"stage": "charged", "lines": None})
        return receipt


async def main(client: Client) -> None:
    await client.start_workflow(
        workflow_type="orders.process",
        task_queue="orders",
        workflow_id="order-1042",
        input=["1042"],
        memo={"source": "checkout"},
    )
    description = await client.describe_workflow("order-1042")
    print(description.memo)
```

`ctx.upsert_memo()` 是工作流代码 yield 的一个命令。其他工作流命令参见 Python SDK 指南中的
[信号、查询与更新](../polyglot/python.md#signals-queries-and-updates)。

</TabItem>
<TabItem value="rust" label="Rust">

```rust
use durable_workflow::{json, Client, Worker};

fn register(worker: &mut Worker) {
    worker.register_workflow("orders.process", |ctx, input| async move {
        ctx.upsert_memo(json!({"stage": "charging", "lines": [{"sku": "sku-1", "quantity": 2}]}))?;
        let receipt = ctx.activity("orders.charge", input).await?;
        // A null value removes the key; other keys stay as they are.
        ctx.upsert_memo(json!({"stage": "charged", "lines": null}))?;
        Ok(receipt)
    });
}

async fn read_memo(client: &Client) -> durable_workflow::Result<()> {
    let description = client.describe_workflow("order-1042").await?;
    println!("{:?}", description.raw.get("memo"));
    Ok(())
}
```

`WorkflowStartOptions::memo(key, value)` 通过 `start_workflow_with_options` 或 signal-with-start
在启动时设置一个 memo 条目。工作流描述在其原始字段中携带 memo。参见
Rust 文档中的[工作流列表与完整运行历史](https://rust.durable-workflow.com/durable_workflow/guide/operations/index.html#find-runs-and-read-their-history)。

</TabItem>
<TabItem value="typescript" label="TypeScript">

```ts title="memo.ts"
import { Client } from '@durable-workflow/sdk/client';
import { defineActivity, defineWorkflow } from '@durable-workflow/sdk/workflow';

export const charge = defineActivity<[orderId: string], string>('orders.charge');

export const processOrder = defineWorkflow('orders.process', async (ctx, orderId: string) => {
  ctx.upsertMemo({ stage: 'charging', lines: [{ sku: 'sku-1', quantity: 2 }] });
  const receipt = await ctx.activity(charge, orderId);
  // A null value removes the key; other keys stay as they are.
  ctx.upsertMemo({ stage: 'charged', lines: null });
  return receipt;
});

const client = new Client({
  endpoint: process.env.DURABLE_WORKFLOW_SERVER_URL ?? 'http://localhost:8080',
  token: process.env.DURABLE_WORKFLOW_AUTH_TOKEN,
});
const handle = await client.start(processOrder, {
  workflowId: 'order-1042',
  taskQueue: 'orders',
  args: ['1042'],
  memo: { source: 'checkout' },
});
console.log((await handle.describe()).raw['memo']);
```

工作流描述在其原始字段中携带 memo。参见 TypeScript SDK 指南中的
[副作用、版本控制和元数据](../polyglot/typescript.md#versioning)。

</TabItem>
</Tabs>

## 各 SDK 的 memo 支持 {#memo-support-by-sdk}

| 操作 | Go | PHP | Python | Rust | TypeScript |
| --- | --- | --- | --- | --- | --- |
| 在启动时设置 | 是 | 是 | 是 | 是 | 是 |
| 从工作流代码中 upsert | 是 | 是 | 是 | 是 | 是 |
| 从描述中读取 | `Memo()` | `memo` | `memo` | 原始字段 | 原始字段 |

## Memo 与搜索属性 {#memo-vs-search-attributes}

| | Memo | 搜索属性 |
| --- | --- | --- |
| 值 | 任何负载值，包括嵌套映射 | 带类型的标量和 keyword 列表 |
| 为列表筛选建立索引 | 否 | 是，在已注册时 |
| 限制 | 100 个键，每个值 10,240 字节，总计 65,536 字节 | 100 个属性，总计 65,536 字节 |
| 历史 | 每次 upsert 一个 `MemoUpserted` | 每次 upsert 一个 `SearchAttributesUpserted` |

每次 upsert 都会添加一个历史事件，因此在循环中 upsert 会让历史增长。请在值发生变化时 upsert，
而不是在每次迭代时都 upsert。
