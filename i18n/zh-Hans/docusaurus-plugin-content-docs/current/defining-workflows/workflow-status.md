---
sidebar_position: 5
title: 工作流状态
description: Durable Workflow Server 记录的运行状态、状态分组和关闭原因，以及如何在每个 SDK 中读取运行的状态并等待其结果。
tags:
  - authoring
  - visibility
keywords:
  - 工作流状态
  - 关闭原因
  - 状态分组
---

import Tabs from '@theme/Tabs';
import TabItem from '@theme/TabItem';
import ThemedImage from '@site/src/components/ThemedImage';

# 工作流状态 {#workflow-status}

Server 为每次运行保存一个状态。describe 一个工作流会返回其当前运行的状态，
按运行 ID describe 一次运行则返回该运行的状态。

## 状态值 {#status-values}

| 状态 | 含义 | 状态分组 |
| --- | --- | --- |
| `pending` | 该运行有一个工作流任务，正等待 Worker 领取。 | `running` |
| `running` | 某个工作流任务已租给一个 Worker。 | `running` |
| `waiting` | 该运行阻塞在某个持久步骤上，例如活动、定时器、信号或条件。 | `running` |
| `completed` | 工作流返回了结果，或者 continue-as-new 了。 | `completed` |
| `failed` | 工作流失败，或者运行超时或执行超时关闭了它。 | `failed` |
| `cancelled` | 一个被接受的取消命令关闭了该运行。 | `failed` |
| `terminated` | 一个被接受的终止命令关闭了该运行。 | `failed` |

`pending`、`running` 和 `waiting` 是打开状态；其余四个是终态。
处于终态的运行永远不会重新打开。describe 响应还会报告
`status_bucket` 和 `is_terminal`。

已关闭的运行还有一个 `closed_reason`：

| `closed_reason` | 状态 |
| --- | --- |
| `completed` | `completed` |
| `continued` | `completed`：该运行已 [continue-as-new](/docs/features/continue-as-new) 为同一工作流 ID 下的一次新运行。 |
| `failed` | `failed` |
| `timed_out` | `failed`：某个[运行超时或执行超时](/docs/features/timeouts)已到期。 |
| `cancelled` | `cancelled` |
| `cleanup_timed_out` | `cancelled`：清理的时间限制已用完。 |
| `cleanup_failed` | `cancelled`：清理以错误结束。该运行的响应在 `cleanup_failure` 中包含此错误。 |
| `terminated` | `terminated` |

continue-as-new 的运行状态为 `completed`、原因为 `continued`，因此列表会把它显示在
已完成分组中，而原因会告诉运维人员该工作流已向前推进。再次读取工作流 ID 即可到达新的运行。

## 状态机 {#state-machine}

<ThemedImage
  lightSrc="https://mermaid.ink/img/pako:eNpdksFShTAMRX8l06UjG5csXPkHLq2LSMOz80rKtOljnDf8u2lBUboh3HsPTVruZoiOTA8mCwq9eLwknLrbk2XQ1USwJs7E1gBmqBXcN7eut4d36LpnUNl5vhzGLjQzFWate0BYYrpSgkCYKYN8UlPGEBcQzNeD35nGL-il8TWvRhO0F9YPupLwI5C2SvNB78Tf1ja6xiBRjuFGecuv2-NnkjphXydPAjgMNAu5LdFmr5EhTnMg1fuj-0RSEmtTSW3WzYvOpwfGtJzoEX34h1ahgeInhWKR837IA4UGbeXJF0qTZ2wN_daWzSOYSV_Ru3rD7das0VOYyKpgjaMRSxBrLK81jEXi6xcPakoqpEqZ3fFb7PL6DS-PuMA?type=png"
  darkSrc="https://mermaid.ink/img/pako:eNpdkrFSwzAMhl9F55GjC2MGJt6AETOIWC2-OnJOlpvjen13ZCcQqJco__9_sWTn6sYcyA3giqLSS8ST4HS4PHkGW10E7_JM7B1ggVbBdXXbent4h8PhGUwOkU-7sQndlMps9QAIS5YzCSTCQgX0k7pyTHkBxXLe-Y3p_IJRO9_yZnTBemH7YKiCH4msVZp3eiP-trbSLQZCJacLlTV_Wx8_k7QJhza5KOA40qwU1kSfvUXGPM2JTB_27oW0CltTYjbb5tXmswNjWu7oI8b0D21CBzVOBuWq9_shj5Q6tJZ3vpJMkbE39Ft7do_gJnvFGNoN91vzzk5hIm-CdwHl7J3nW0ti1fz6xaM5KpVMqXPY_4lNvn0D-s63fQ?type=png"
  lightLink="https://mermaid.live/edit#pako:eNpdksFShTAMRX8l06UjG5csXPkHLq2LSMOz80rKtOljnDf8u2lBUboh3HsPTVruZoiOTA8mCwq9eLwknLrbk2XQ1USwJs7E1gBmqBXcN7eut4d36LpnUNl5vhzGLjQzFWate0BYYrpSgkCYKYN8UlPGEBcQzNeD35nGL-il8TWvRhO0F9YPupLwI5C2SvNB78Tf1ja6xiBRjuFGecuv2-NnkjphXydPAjgMNAu5LdFmr5EhTnMg1fuj-0RSEmtTSW3WzYvOpwfGtJzoEX34h1ahgeInhWKR837IA4UGbeXJF0qTZ2wN_daWzSOYSV_Ru3rD7das0VOYyKpgjaMRSxBrLK81jEXi6xcPakoqpEqZ3fFb7PL6DS-PuMA"
  darkLink="https://mermaid.live/edit#pako:eNpdkrFSwzAMhl9F55GjC2MGJt6AETOIWC2-OnJOlpvjen13ZCcQqJco__9_sWTn6sYcyA3giqLSS8ST4HS4PHkGW10E7_JM7B1ggVbBdXXbent4h8PhGUwOkU-7sQndlMps9QAIS5YzCSTCQgX0k7pyTHkBxXLe-Y3p_IJRO9_yZnTBemH7YKiCH4msVZp3eiP-trbSLQZCJacLlTV_Wx8_k7QJhza5KOA40qwU1kSfvUXGPM2JTB_27oW0CltTYjbb5tXmswNjWu7oI8b0D21CBzVOBuWq9_shj5Q6tJZ3vpJMkbE39Ft7do_gJnvFGNoN91vzzk5hIm-CdwHl7J3nW0ti1fz6xaM5KpVMqXPY_4lNvn0D-s63fQ"
  alt="工作流运行状态机：启动会创建一个 pending 运行；当 Worker 租用其工作流任务时，pending 运行变为 running；在等待持久步骤时变为 waiting；步骤完成后再次变为 pending；打开的运行以 completed、failed、cancelled 或 terminated 关闭。"
/>

## 读取运行的状态 {#read-a-runs-status}

每个示例都会 describe `order-1042` 的当前运行，然后最多等待 20 秒获取其结果。
观察超时只会停止调用方的等待。它不会取消工作流，其他调用方之后仍可用同一个工作流 ID
再次 describe 它。

<Tabs groupId="sdk-language">
<TabItem value="go" label="Go" default>

```go
package orders

import (
	"context"
	"fmt"
	"time"

	dw "go.durable-workflow.com/sdk"
	"go.durable-workflow.com/sdk/client"
)

func Observe(ctx context.Context, sdk *client.Client) (string, error) {
	handle, err := client.SelectWorkflow[string](ctx, sdk, "order-1042")
	if err != nil {
		return "", err
	}
	description, err := handle.Describe(ctx)
	if err != nil {
		return "", err
	}
	if description.Status == dw.RunStatusCompleted && description.ClosedReason == dw.ClosedReasonContinued {
		return "", fmt.Errorf("run %s continued as new", description.RunID)
	}
	wait, cancel := context.WithTimeout(ctx, 20*time.Second)
	defer cancel()
	return handle.Result(wait)
}
```

`client.SelectWorkflow` 把句柄绑定到当前运行，`Result` 读取该运行。
对于未完成就已关闭的运行，它会返回错误。参见
[使用客户端启动工作流](https://go.durable-workflow.com/sdk/client/)。

</TabItem>
<TabItem value="php" label="PHP">

```php
<?php

use DurableWorkflow\Client;

$client = new Client(
    baseUri: getenv('DURABLE_WORKFLOW_SERVER_URL'),
    token: getenv('DURABLE_WORKFLOW_AUTH_TOKEN'),
);

$handle = $client->workflowHandle('order-1042');
$execution = $handle->describe();

echo "{$execution->runId} {$execution->status} {$execution->statusBucket}\n";

$result = $handle->result(timeoutSeconds: 20);
```

`WorkflowHandle` 会在 continue-as-new 之后跟随当前运行。它的
`describeSelectedRun()` 和 `resultOfSelectedRun()` 则始终停留在同一次运行上。
失败、被取消或被终止的运行会分别抛出 `WorkflowFailed`、
`WorkflowCancelled` 或 `WorkflowTerminated`。`WorkflowTimedOut` 表示
运行超时或等待到期。

</TabItem>
<TabItem value="python" label="Python">

```python
from durable_workflow import Client


async def observe(client: Client):
    handle = client.get_workflow_handle("order-1042")
    execution = await handle.describe()
    print(execution.run_id, execution.status)
    return await handle.result(timeout=20.0)
```

对于未完成就已关闭的运行，`result()` 会抛出 `WorkflowFailed`、`WorkflowCancelled` 或
`WorkflowTerminated`；对于运行超时或执行超时，会抛出 `WorkflowTimedOut`；
等待到期时则抛出 `TimeoutError`。参见
[工作流操作](https://python.durable-workflow.com/guides/errors/#what-a-client-gets)。

</TabItem>
<TabItem value="rust" label="Rust">

```rust
use std::time::Duration;

use durable_workflow::{Client, Value, WorkflowResultOptions};

pub async fn observe(client: &Client) -> durable_workflow::Result<Value> {
    let handle = client.workflow_handle("order-1042", None);
    let description = handle.describe().await?;
    println!(
        "{} {} terminal={}",
        description.run_id.as_deref().unwrap_or_default(),
        description.status.as_deref().unwrap_or("unknown"),
        description.is_terminal(),
    );

    let mut options = WorkflowResultOptions::default();
    options.timeout = Duration::from_secs(20);
    handle.result(options).await
}
```

`describe()` 读取当前运行；`describe_selected_run()` 读取句柄所持有的运行。参见
[取消、终止以及处理终态结果](https://rust.durable-workflow.com/durable_workflow/enum.Error.html)。

</TabItem>
<TabItem value="typescript" label="TypeScript">

```ts title="observe.ts"
import { Client } from '@durable-workflow/sdk/client';

export async function observe(client: Client): Promise<unknown> {
  const handle = client.handle('order-1042');
  const description = await handle.describe();
  console.log(description.runId, description.status, description.closedReason, description.isTerminal);
  return handle.result({ timeoutMs: 20_000 });
}
```

除非设置了 `followContinueAsNew: false`，`handle.result()` 会跟随 continue-as-new
直到最终运行；当运行未完成时，它会抛出 `WorkflowFailedError` 或 `WorkflowClosedError`。
参见[`handle.result()`](https://typescript.durable-workflow.com/api/sdk/client/WorkflowHandle/#result)。

</TabItem>
</Tabs>

## 按状态列出运行 {#list-runs-by-status}

`GET /api/workflows` 列出命名空间中的运行。它的 `status` 过滤器接受一个分组
（`running`、`completed` 或 `failed`），或者精确的 `cancelled` 或
`terminated`。[可见性查询语言](../polyglot/visibility-query-language.md)
可以按状态、类型、时间和搜索属性过滤。

| SDK | 列出工作流 |
| --- | --- |
| Go | `sdk.ListWorkflows` 获取一页，`sdk.Workflows` 获取所有页；参见[列出工作流](https://go.durable-workflow.com/sdk/client/#Client.ListWorkflows) |
| PHP | `Client::listWorkflows()` 获取一页，`Client::iterateWorkflows()` 获取所有页；参见[工作流列表和历史分页](https://php.durable-workflow.com/getting-started/client-setup/#read-complete-lists-and-histories) |
| Python | `client.list_workflows()` 获取一页，`client.iter_workflows()` 获取所有页；参见[工作流列表和历史分页](https://python.durable-workflow.com/guides/client/#list-workflows) |
| Rust | `Client::list_workflows` 获取一页，`Client::iter_workflows` 获取所有页；参见[工作流列表和完整运行历史](https://rust.durable-workflow.com/durable_workflow/guide/operations/index.html#find-runs-and-read-their-history) |
| TypeScript | `client.listWorkflows()` 获取一页，`client.workflows()` 获取所有页；参见[`client.listWorkflows()`](https://typescript.durable-workflow.com/api/sdk/client/Client/#listworkflows) |
