---
sidebar_position: 14
title: 继续为新运行
description: 在 Go、PHP、Python、Rust 和 TypeScript SDK 中关闭一个长时间运行的工作流运行，并用新参数启动同一工作流的全新运行；了解 Durable Workflow Server 会延续哪些内容，以及如何关注历史预算。
tags:
  - continue-as-new
  - history
  - message-streams
  - workflows
keywords:
  - 继续为新运行
  - 长时间运行的工作流
  - 工作流历史大小
---

import Tabs from '@theme/Tabs';
import TabItem from '@theme/TabItem';

# 继续为新运行 {#continue-as-new}

每个活动、定时器、信号和更新都会向运行的历史中添加事件，而 Worker
在每个工作流任务上都会重放整个历史。因此，一个循环数周的工作流，
或处理无界消息流的工作流，应该不时结束当前运行，并在一个拥有全新历史的
新运行中继续。继续为新运行（continue-as-new）在一个原子步骤中完成这件事：
工作流 ID 保持不变，当前运行关闭，一个新运行以你传入的参数启动。

## Server 记录什么 {#what-the-server-records}

Worker 把 `continue_as_new` 命令作为一个工作流任务的最后一个命令返回。
如果该运行已不再是工作流的当前运行，Server 会以
`409 continue_as_new_run_not_current` 拒绝它。否则，它会在一个事务中：

- 以状态 `completed` 和关闭原因 `continued` 关闭当前运行，并记录带有新运行
  ID 的 `WorkflowContinuedAsNew`；
- 以下一个运行编号启动下一个运行，并记录带有 `continued_from_run_id` 的
  `WorkflowStarted`。该命令可以指定另一个工作流类型或任务队列；如果没有指定，
  新运行沿用两者。如果没有参数，新运行会复用前一个运行的参数；
- 延续 memo 和搜索属性（包括运行期间做出的 upsert）、业务键、可见性标签、
  执行截止时间，以及对于由调度启动的运行，该调度的触发记录。
  运行截止时间会从 `run_timeout_seconds` 重新开始计算；
- 把已到达但尚未应用的信号，以及已接受但尚未应用的更新，按接收顺序转移到
  新运行。[消息流](./message-streams.md)的游标也会转移，
  因此新运行知道哪些消息已被消费；
- 把未关闭的子工作流交给新运行，由它来监管；参见
  [继续为新运行与未关闭的子工作流](./child-workflows.md#continue-as-new-and-open-children)；
- 取消正在关闭的运行中未完成的活动和待触发的定时器，并关闭它已应用但从未完成的更新。

每个运行都保有自己的历史。`GET /api/workflows/{workflowId}` 跟随当前运行，
运行列表则显示整条链。

## 继续为新运行 {#using-continue-as-new}

每个示例都一次同步一页 feed。处理 100 页之后，它会携带当前游标继续为新运行，
因此任何一个运行的历史都不会超过几百个事件。

<Tabs groupId="sdk-language">
<TabItem value="go" label="Go" default>

```go
package feeds

import (
	dw "go.durable-workflow.com/sdk"
	"go.durable-workflow.com/sdk/workflow"
)

type Feed struct {
	Cursor string
}

var FetchPage = dw.Activity[Feed, Feed]("feeds.fetch-page")

func syncFeed(ctx workflow.Context, feed Feed) (string, error) {
	for range 100 {
		next, err := workflow.CallActivity(ctx, FetchPage, feed)
		if err != nil {
			return "", err
		}
		if next.Cursor == "" {
			return "done", nil
		}
		feed = next
	}
	return "", workflow.ContinueAsNew(ctx, feed)
}
```

返回 `workflow.ContinueAsNew` 给出的错误。如需更改下一次运行的类型、队列或构建，
请返回带有 `workflow.ContinueAsNewOptions{WorkflowType, TaskQueue, TargetBuild}` 的
`workflow.ContinueAsNewWithOptions`。留空的字段会沿用当前运行的类型和队列。

</TabItem>
<TabItem value="php" label="PHP">

```php
<?php

use DurableWorkflow\Attribute\Workflow;
use DurableWorkflow\Worker\WorkflowContext;

final class SyncFeedWorkflow
{
    #[Workflow('feeds.sync')]
    public function run(WorkflowContext $context, string $cursor = ''): string
    {
        for ($page = 0; $page < 100; $page++) {
            $cursor = $context->activity('feeds.fetch-page', [$cursor]);

            if ($cursor === '') {
                return 'done';
            }
        }

        $context->continueAsNew([$cursor]);
    }
}
```

`continueAsNew()` 从不返回。它的命名参数 `workflowType`、`taskQueue` 和
`targetBuild` 会覆盖下一个运行的类型、队列和构建。

</TabItem>
<TabItem value="python" label="Python">

```python
from durable_workflow import workflow


@workflow.defn(name="feeds.sync")
class SyncFeed:
    def run(self, ctx, cursor=""):
        for _ in range(100):
            cursor = yield ctx.schedule_activity("feeds.fetch-page", [cursor])
            if cursor == "":
                return "done"
        return ctx.continue_as_new(cursor)
```

返回或 yield 该命令。关键字参数 `workflow_type`、`task_queue` 和
`target_build` 会覆盖下一个运行的类型、队列和构建。

</TabItem>
<TabItem value="rust" label="Rust">

```rust
use durable_workflow::{json, Value, Worker};

pub fn register(worker: &mut Worker) {
    worker.register_workflow("feeds.sync", |ctx, input| async move {
        let mut cursor = input.get(0).and_then(Value::as_str).unwrap_or("").to_owned();
        for _ in 0..100 {
            let next = ctx.activity("feeds.fetch-page", json!([cursor])).await?;
            cursor = next.as_str().unwrap_or("").to_owned();
            if cursor.is_empty() {
                return Ok(json!("done"));
            }
        }
        ctx.continue_as_new(json!([cursor]))
    });
}
```

返回 `ctx.continue_as_new()` 的结果。使用 `continue_as_new_with_options()`
更改类型或队列，使用 `continue_as_new_with_target()` 选择构建。

</TabItem>
<TabItem value="typescript" label="TypeScript">

```ts title="sync-feed.ts"
import { defineActivity, defineWorkflow } from '@durable-workflow/sdk/workflow';

const fetchPage = defineActivity<[cursor: string], string>('feeds.fetch-page');

export const syncFeed = defineWorkflow('feeds.sync', async (ctx, start: string = '') => {
  let cursor = start;
  for (let page = 0; page < 100; page++) {
    cursor = await ctx.activity(fetchPage, cursor);
    if (cursor === '') {
      return 'done';
    }
  }
  return ctx.continueAsNew([cursor]);
});
```

第二个参数接受 `workflowType`、`taskQueue` 和 `targetBuild`。

</TabItem>
</Tabs>

请把下一个运行所需的一切都作为参数传给它：继续后的运行以空历史启动，
没有任何本地状态。请保持参数精简；大型状态应放在你自己的存储中，
参数里只放它的键。

## 在已提升的构建上继续 {#continue-on-a-promoted-build}

默认情况下，继续后的运行沿用前一个运行的构建固定。在继续为新运行的边界处，
工作流可以请求迁移到其命名空间、队列和类型上已提升的构建，
这样长期存在的链就能用上新代码，而无需在新代码上重放旧历史。
Worker 和 Server 必须在 Worker 协议 1.21 上协商
`continue_as_new_target_build` 能力。

| SDK | 以已提升的构建为目标 |
| --- | --- |
| Go | `return "", workflow.ContinueAsNewWithOptions(ctx, workflow.ContinueAsNewOptions{TargetBuild: workflow.ContinueAsNewTargetBuildPromoted}, feed)` |
| PHP | `$context->continueAsNew([$cursor], targetBuild: ContinueAsNewTargetBuild::Promoted)` |
| Python | `return ctx.continue_as_new(cursor, target_build="promoted")` |
| Rust | `ctx.continue_as_new_with_target(ContinueAsNewOptions::new(), ContinueAsNewTarget::Promoted, json!([cursor]))` |
| TypeScript | `return ctx.continueAsNew([cursor], { targetBuild: 'promoted' });` |

已提升的构建必须能接受你传入的参数。如果没有已提升的构建服务该类型，
Server 会拒绝该命令，当前运行保持打开，Worker 会通过工作流任务的重试路径
报告 `promoted_build_unavailable`。参见
[永不结束的工作流](../polyglot/worker-build-id-rollout.md#move-a-chain-at-its-next-continuation)。

## 历史预算 {#history-budget}

运行在历史达到 10,000 个事件时就无法继续。当工作流任务开始时的事件数超过这个数量，
Server 会拒绝之后的每一个步骤，也会拒绝完成和继续为新运行。此后该运行会一直处于打开状态，
直到你取消它或用 `terminate` 终止它，并且不会运行清理。大型历史还会让每个工作流任务的加载和重放都变慢。

运行详情会报告 `history_event_count`、`history_size_bytes`、`history_fan_out`
和 `history_budget_pressure`。当达到 4,000 个事件、4 MiB 历史或 160 的扇出时，
压力变为 `approaching`；当达到 5,000 个事件、5 MiB 或 200 的扇出时
（以先到者为准），建议继续为新运行。Waterline 会标记处于压力下的运行。

Server 的建议只是提示：只有您的工作流代码执行时，运行才会继续为新运行。请采用示例中的做法：在工作流代码中计数，
并在达到固定次数后继续为新运行，这个次数应保证单个运行远低于 10,000 个事件。

**处理大量消息的工作流应在处理大约 500 条之后继续为新运行。** 每条消息都会增加若干事件：

| 工作流对每条消息所做的事 | 事件数 |
| --- | --- |
| 等待信号 | 4 到 5 |
| 从消息流读取 | 5 到 6 |
| 使用条件和时间限制，等待信号处理程序运行完 | 7 |
| 使用条件和时间限制，等待更新处理程序运行完 | 8 |
| 另外调用一个活动 | 再加 3 |

工作流尚未读取的消息会转到新的运行。

Rust SDK 还会把 Server 针对当前工作流任务给出的数据暴露出来：
`ctx.history_budget()` 返回事件数、大小、压力以及一个
`continue_as_new_recommended` 标志。这些数据描述的是任务发生时的整个历史，
因此在重放时，较早的步骤会看到后来的总量。请只在决策不会因重放而改变的位置
读取它们，例如在运行开始时读取一次。

Go、PHP、Python 和 TypeScript SDK 则改为记录读取到的值。
它们都返回当前任务的相同数据，把它们作为 `durable-workflow.history-budget`
副作用记录到历史中，并在每次重放时返回记录的值。循环可以在每次迭代时检查
事件数，并在重放时仍然在同一位置继续为新运行。每次调用会记录一个事件；
如果重放时在记录读取值的位置发现了不同的副作用，则会以非确定性错误失败。

| SDK | 读取预算 | 何时继续 |
| --- | --- | --- |
| Go | `budget, err := workflow.GetHistoryBudget(ctx)` | `budget.EventCount >= 5000` |
| PHP | `$context->historyBudget()` | `eventCount >= 5000` |
| Python | `budget = yield ctx.history_budget()` | `budget.event_count >= 5000` |
| TypeScript | `const budget = await ctx.historyBudget();` | `budget.eventCount >= 5000` |

在 Go 中：

```go
budget, err := workflow.GetHistoryBudget(ctx)
if err != nil {
	return "", err
}
if budget.EventCount >= 5000 {
	return "", workflow.ContinueAsNew(ctx, feed)
}
```

`workflow.HistoryBudget` 包含工作流任务开始时历史的 `EventCount`、`SizeBytes` 和 `FanOut`，
其 `Pressure`（`workflow.HistoryBudgetOK`、`workflow.HistoryBudgetApproaching` 或
`workflow.HistoryBudgetContinueAsNew`）、导致该压力的 `PressureDimensions`，以及
`ContinueAsNewRecommended`。如果记录的副作用不是一次读取，Go 重放会以
`history_budget_record_mismatch` 失败。

TypeScript `HistoryBudget` 包含相同的数据：`eventCount`、
`sizeBytes`、`fanOut`、`pressure`（`'ok'`、`'approaching'` 或
`'continue_as_new_recommended'`）、`pressureDimensions` 和
`continueAsNewRecommended`。如果该位置记录的副作用不是一次预算读取，
重放会以非确定性错误失败。

## 消息流与未关闭的子工作流 {#message-streams-and-children}

对于长期存在的助手或人工输入循环，[消息流](./message-streams.md)会在
继续为新运行时保留未消费的消息：它们随游标转移到新运行，
已消费的消息则作为历史留在已关闭的运行上。未关闭的子工作流会在新运行下
继续运行，并由链的最后一个运行应用它们的父关闭策略。
