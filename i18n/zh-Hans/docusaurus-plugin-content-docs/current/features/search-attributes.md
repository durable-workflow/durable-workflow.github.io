---
sidebar_position: 10
title: 搜索属性
description: 在 Durable Workflow Server 上注册带类型的搜索属性，在启动时或从工作流代码中设置它们，并在 Go、PHP、Python、Rust 和 TypeScript 中按搜索属性筛选工作流列表。
tags:
  - visibility
  - search-attributes
keywords:
  - 搜索属性
  - 工作流可见性
  - 筛选工作流
---

import Tabs from '@theme/Tabs';
import TabItem from '@theme/TabItem';

# 搜索属性 {#search-attributes}

搜索属性是工作流运行上由 Server 建立索引的带类型键值对。你可以在启动工作流时设置它们，
也可以在运行推进过程中从工作流代码中设置，然后按它们筛选工作流列表，例如所有状态为 `charged`
的订单。对于只需展示、无需筛选的值，请使用 [memo](./memo.md)；要向正在运行的工作流提出问题，
请使用[查询](./queries.md)。

搜索属性的值以纯文本形式存储和显示，任何能够在该命名空间中列出或 describe 工作流的人都能看到。
不要在其中放入机密、令牌或个人数据。

## 注册属性 {#registering-attributes}

命名空间维护一份已注册属性的列表，每个属性都有一个类型。使用
`POST /api/search-attributes` 并附带诸如 `{"name": "OrderStatus", "type": "keyword"}`
的请求体即可注册一个属性，这需要管理员令牌。`GET /api/search-attributes`
列出已注册的属性和系统属性，`DELETE /api/search-attributes/{name}` 删除一项注册。
`dw search-attribute:create` [CLI 命令](../polyglot/cli-reference.md)的作用相同。

| 类型 | 值 |
| --- | --- |
| `keyword` | 最多 255 个字符的字符串，作为整体进行比较。 |
| `string`（或 `text`） | 最多 2,048 个字符的字符串。 |
| `int` | 整数。 |
| `float`（或 `double`） | 数字。 |
| `bool` | `true` 或 `false`。 |
| `datetime` | RFC 3339 时间戳，以 UTC 时刻存储。 |
| `keyword_list` | 字符串列表，每个字符串最多 255 个字符。 |

在以下情况下，Server 会拒绝注册：

| 拒绝原因 | 状态码和 `reason` |
| --- | --- |
| 名称不以字母开头、使用了字母、数字和 `_` 以外的字符，或长于 128 个字符。 | `422`，并附带 `name` |
| 名称是系统属性（例如 `WorkflowType`、`WorkflowId`、`Status` 或 `StartTime`）或其别名，或者以 `__` 开头。 | `409`，`name_reserved` |
| 该名称已被注册。 | `409`，`attribute_already_exists`，并附带现有类型 |
| 命名空间已有 `DW_MAX_SEARCH_ATTRIBUTES` 个自定义属性（100）。 | `422`，`search_attribute_limit_reached` |

已注册的键必须携带其类型的值，类型错误的启动或 upsert 会被拒绝。未注册的键仍会被接受，
Server 会推断其类型：布尔值、整数、数字、字符串列表或字符串；字符串为 `keyword`，
除非它长于 255 个字符或包含空白字符。注册某个属性不会影响写入其他键的工作流。

只有已注册的属性才能用于列表筛选。删除一项注册会停止检查该键的类型，并使基于它的筛选失效；
已存储的值会保留。要更改属性的类型，请注册一个新名称，从你的工作流中写入它，
并在运行都跟上之后再按它筛选。以旧类型存储的值不会被转换。

## 设置属性并按其筛选 {#set-attributes-and-filter-by-them}

在启动时，客户端随启动请求传递搜索属性。在工作流代码中，upsert 命令用于设置或删除键；
Worker 会把它与任务的其他命令一起发送。Server 会把每次 upsert 合并到运行的属性中，
并记录一个 `SearchAttributesUpserted` 事件。把某个键设置为 `null` 或空字符串会删除它。
重放会读取已记录的事件，不会再次发送任何内容。

每个示例都把 `OrderStatus` 注册为 `keyword`，在 SDK 支持的情况下于启动时把它设置为
`received`，在扣款前后从工作流代码中更新它，并列出该属性为 `charged` 的运行。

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
	if err := workflow.UpsertSearchAttributes(ctx, workflow.SearchAttributeKeyword("OrderStatus", "charging")); err != nil {
		return "", err
	}
	receipt, err := workflow.CallActivity(ctx, Charge, order)
	if err != nil {
		return "", err
	}
	if err := workflow.UpsertSearchAttributes(ctx, workflow.SearchAttributeKeyword("OrderStatus", "charged")); err != nil {
		return "", err
	}
	return receipt, nil
}

func StartOrder(ctx context.Context, sdk *client.Client) error {
	_, err := client.Start(ctx, sdk, ProcessOrder, client.StartOptions{
		WorkflowID:       "order-1042",
		TaskQueue:        "orders",
		SearchAttributes: map[string]any{"OrderStatus": "received"},
	}, Order{ID: "1042"})
	return err
}

func ChargedOrders(ctx context.Context, sdk *client.Client) error {
	page, err := sdk.ListWorkflows(ctx, client.ListOptions{Query: `OrderStatus = "charged"`})
	if err != nil {
		return err
	}
	for _, run := range page.Workflows {
		fmt.Println(run.WorkflowID, run.RunID)
	}
	return nil
}
```

Go 客户端通过 `client.StartOptions.SearchAttributes` 在启动时设置搜索属性，并通过
`ListOptions.Query` 按搜索属性筛选工作流列表。在工作流代码中，`workflow.UpsertSearchAttributes` 接受
`workflow.SearchAttributeKeyword` 和 `workflow.SearchAttributeDatetime` 等类型化构造函数，
`workflow.RemoveSearchAttribute` 用于移除一个键。`description.SearchAttributes()` 返回该运行的当前
搜索属性。Go SDK 不注册搜索属性；请使用其他 SDK 的客户端、CLI 或 HTTP API 注册 `OrderStatus`。参见
Go 文档中的[Memo 与搜索属性](https://go.durable-workflow.com/sdk/workflow/#UpsertMemo)。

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
        $context->upsertSearchAttributes(['OrderStatus' => 'charging'], ['OrderStatus' => 'keyword']);
        $receipt = $context->activity('orders.charge', [$orderId]);
        $context->upsertSearchAttributes(['OrderStatus' => 'charged'], ['OrderStatus' => 'keyword']);

        return $receipt;
    }
}

$client = new Client(
    baseUri: getenv('DURABLE_WORKFLOW_SERVER_URL'),
    token: getenv('DURABLE_WORKFLOW_AUTH_TOKEN'),
);

$client->createSearchAttribute('OrderStatus', 'keyword');
$client->startWorkflow(
    workflowType: 'orders.process',
    workflowId: 'order-1042',
    taskQueue: 'orders',
    input: ['1042'],
    searchAttributes: ['OrderStatus' => 'received'],
);
$page = $client->listWorkflows(query: "OrderStatus = 'charged'");
```

`upsertSearchAttributes()` 的第二个参数声明每个值的类型。`describeWorkflow()`
返回运行的 `searchAttributes`，`listSearchAttributes()` 和 `deleteSearchAttribute()`
用于管理注册。参见 PHP 文档中的
[客户端能做什么](https://php.durable-workflow.com/getting-started/client-setup/#what-the-client-can-do)。

</TabItem>
<TabItem value="python" label="Python">

```python
from durable_workflow import Client, workflow


@workflow.defn(name="orders.process")
class OrderProcess:
    def run(self, ctx: workflow.WorkflowContext, order_id: str):
        yield ctx.upsert_search_attributes({"OrderStatus": "charging"})
        receipt = yield ctx.schedule_activity("orders.charge", [order_id])
        yield ctx.upsert_search_attributes({"OrderStatus": "charged"})
        return receipt


async def main(client: Client) -> None:
    await client.create_search_attribute("OrderStatus", "keyword")
    await client.start_workflow(
        workflow_type="orders.process",
        task_queue="orders",
        workflow_id="order-1042",
        input=["1042"],
        search_attributes={"OrderStatus": "received"},
    )
    page = await client.list_workflows(query="OrderStatus = 'charged'")
    for run in page.executions:
        print(run.workflow_id)
```

`ctx.upsert_search_attributes()` 是工作流代码 yield 的一个命令。`describe_workflow()`
返回运行的 `search_attributes`。参见 Python SDK 文档中的
[搜索属性](https://python.durable-workflow.com/guides/client/#list-workflows)。

</TabItem>
<TabItem value="rust" label="Rust">

```rust
use durable_workflow::{Client, SearchAttributeUpdate, Worker, WorkflowListOptions};

fn register(worker: &mut Worker) {
    worker.register_workflow("orders.process", |ctx, input| async move {
        ctx.upsert_search_attributes(SearchAttributeUpdate::new().keyword("OrderStatus", "charging")?)?;
        let receipt = ctx.activity("orders.charge", input).await?;
        ctx.upsert_search_attributes(SearchAttributeUpdate::new().keyword("OrderStatus", "charged")?)?;
        Ok(receipt)
    });
}

async fn charged_orders(client: &Client) -> durable_workflow::Result<()> {
    let page = client
        .list_workflows(WorkflowListOptions::new().query("OrderStatus = 'charged'"))
        .await?;
    for run in page.workflows {
        println!("{} {}", run.workflow_id, run.run_id);
    }
    Ok(())
}
```

`SearchAttributeUpdate` 通过 `keyword`、`string`、`int`、`float`、`bool`、
`datetime` 和 `keyword_list` 设置带类型的值，并通过 `delete` 删除键。
`WorkflowStartOptions::search_attributes(update)` 在启动时设置它们，此时 `delete`
会在发送任何内容之前被拒绝。Rust SDK 不会注册它们。参见 Rust 文档中的
[工作流列表与完整运行历史](https://rust.durable-workflow.com/durable_workflow/guide/operations/index.html#find-runs-and-read-their-history)。

</TabItem>
<TabItem value="typescript" label="TypeScript">

```ts title="search-attributes.ts"
import { Client } from '@durable-workflow/sdk/client';
import { defineActivity, defineWorkflow } from '@durable-workflow/sdk/workflow';

export const charge = defineActivity<[orderId: string], string>('orders.charge');

export const processOrder = defineWorkflow('orders.process', async (ctx, orderId: string) => {
  ctx.upsertSearchAttributes({ OrderStatus: 'charging' }, { OrderStatus: 'keyword' });
  const receipt = await ctx.activity(charge, orderId);
  ctx.upsertSearchAttributes({ OrderStatus: 'charged' }, { OrderStatus: 'keyword' });
  return receipt;
});

const client = new Client({
  endpoint: process.env.DURABLE_WORKFLOW_SERVER_URL ?? 'http://localhost:8080',
  token: process.env.DURABLE_WORKFLOW_AUTH_TOKEN,
});
await client.start(processOrder, {
  workflowId: 'order-1042',
  taskQueue: 'orders',
  args: ['1042'],
  searchAttributes: { OrderStatus: 'received' },
});

const charged = await client.listWorkflows({ query: 'OrderStatus = "charged"' });
console.log(charged.workflows.map((run) => run.workflowId));
```

TypeScript SDK 在启动时和从工作流代码中设置搜索属性，并通过 `client.listWorkflows()` 或
`client.workflows()` 按搜索属性筛选工作流列表。它不注册属性。
该操作请使用其他 SDK 的客户端、CLI 或 HTTP API。参见 TypeScript API 参考中的
[`ctx.upsertSearchAttributes()`](https://typescript.durable-workflow.com/api/sdk/workflow/WorkflowContext/#upsertsearchattributes)和
[`client.listWorkflows()`](https://typescript.durable-workflow.com/api/sdk/client/Client/#listworkflows)。

</TabItem>
</Tabs>

## 各 SDK 的搜索属性支持 {#search-attribute-support-by-sdk}

| 操作 | Go | PHP | Python | Rust | TypeScript |
| --- | --- | --- | --- | --- | --- |
| 注册、列出和删除定义 | 否 | 是 | 是 | 否 | 否 |
| 在启动时设置 | 是 | 是 | 是 | 是 | 是 |
| 从工作流代码中 upsert | 是 | 是 | 是 | 是 | 是 |
| 筛选工作流列表 | 是 | 是 | 是 | 是 | 是 |

## 限制与拒绝 {#limits-and-refusals}

Server 会在写入任何内容之前检查属性：

- 一次运行最多持有 100 个属性，总计 65,536 字节。字符串限制为 2,048 个字符，
  keyword 和列表成员限制为 255 个字符。参见
  [搜索属性大小](../constraints/structural-limits.md#search-attribute-size)。
- upsert 中的键为由字母、数字、`_`、`.`、`:` 或 `-` 组成的 1 到 64 个字符，
  并且不能是数字。筛选所用的键还必须是有效的注册名称，因此请使用字母、数字和 `_`，
  并以字母开头。
- 无效的启动会以 `422` 被拒绝，并附带出错的字段。
- 无效的 upsert 会使 Server 拒绝携带它的那次工作流任务完成，并以 `422` 返回出错的命令字段。
  该任务的所有命令都不会被记录，运行会停留在原处，直到 Worker 发送一个有效的完成。
- 每次 upsert 都会添加一个 `SearchAttributesUpserted` 事件，因此在循环中 upsert
  会让历史增长。

## 可见性与筛选 {#visibility-and-filtering}

describe 一个工作流会返回其 `search_attributes`，每次 upsert 都会出现在运行的历史和
历史导出中。要进行筛选，请向 `GET /api/workflows?query=...` 传入一个查询，例如
`OrderStatus = "charged" AND StartTime >= "2026-11-14T00:00:00Z"`。
[可见性查询语言](../polyglot/visibility-query-language.md)列出了每种类型支持的运算符、
引号规则和分页。

### 父工作流与子工作流的列表筛选 {#parent-child-list-filters}

子工作流启动时带有父工作流的搜索属性和 memo，之后可以 upsert 自己的值；参见
[搜索属性与 memo](./child-workflows.md#child-metadata-inheritance)。
基于继承属性的筛选会匹配父工作流以及仍携带该值的每个子工作流。没有内置的只匹配根工作流
或只匹配子工作流的谓词：`ParentWorkflowId`、`RootWorkflowId` 和 `IsChildWorkflow`
都不是查询字段，用这样的名称注册属性也不会自动填充它。要区分父工作流和子工作流，
请让子工作流 upsert 自己的值（例如 `IsChild = true`），或者从运行的描述中读取其父工作流。

## 日期时间值 {#repair-datetime-search-attributes}

Server 把 `datetime` 值存储为精确到微秒的 UTC 时刻：
`2026-10-08T12:34:56.123456+02:00` 会被存储为 `2026-10-08T10:34:56.123456Z`。
发送时间戳时请带上显式的偏移量或 `Z`；不带偏移量的时间戳会被当作 UTC 读取。
筛选比较的是时刻，因此以不同偏移量写入的值也能正确比较。

## 继续为新运行 {#continue-as-new}

当运行 continue-as-new 时，新运行会带着旧运行的搜索属性和 memo 启动，并可以在此基础上
upsert。子工作流的重试也会保留它们。参见[继续为新运行](./continue-as-new.md)。

## 搜索属性与 memo {#search-attributes-vs-memo}

| | 搜索属性 | Memo |
| --- | --- | --- |
| 设置 | 在启动时和从工作流代码中 | 在启动时和从工作流代码中 |
| 值 | 带类型的标量和 keyword 列表 | 任何负载值 |
| 为列表筛选建立索引 | 是，在已注册时 | 否 |
| 历史 | 每次 upsert 一个 `SearchAttributesUpserted` | 每次 upsert 一个 `MemoUpserted` |

对于只需展示的结构化值，请使用 [memo](./memo.md)。
现有的嵌入式 Laravel 应用可以按照
[从 Laravel 包迁移](/docs/laravel-adoption/)改用这些调用。
