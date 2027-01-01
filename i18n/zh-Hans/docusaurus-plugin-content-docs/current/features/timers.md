---
sidebar_position: 4
title: 定时器
description: 在 Go、PHP、Python、Rust 和 TypeScript SDK 中，让工作流在由 Durable Workflow Server 记录并触发的持久定时器上暂停，并读取重放安全的工作流时间。
tags:
  - timers
  - deterministic-time
  - waits
keywords:
  - 持久定时器
  - 确定性时间
  - 工作流休眠
---

import Tabs from '@theme/Tabs';
import TabItem from '@theme/TabItem';

# 定时器 {#timers}

持久定时器让工作流暂停一段时间。截止时间由 Server 保存，因此这次等待能够在
Worker 重启、Server 重启和部署之后继续存在，而且在等待期间没有任何 Worker
持有任务。定时器适用于延迟、提醒、轮询间隔和截止时间。

## Server 记录什么 {#what-the-server-records}

当工作流代码启动一个定时器时，Worker 会返回一个带有 `delay_seconds` 字段的
`start_timer` 命令。随后 Server 会：

- 要求 `delay_seconds` 是一个非负整数，否则拒绝整个工作流任务完成；
- 记录一个 `TimerScheduled` 事件，其中包含定时器的 ID、它在该运行中的序号、
  延迟以及 `fire_at` 截止时间，该截止时间由 Server 在记录命令时依据自己的时钟计算；
- 一旦 `fire_at` 已过，记录 `TimerFired` 并为该运行创建一个新的工作流任务，
  使工作流在定时器之后继续执行；
- 如果运行被取消、被终止、超时或以 continue-as-new 继续时某个定时器仍在等待，
  则为该定时器记录 `TimerCancelled`。

延迟为零的定时器会立即到期。到期的定时器才有资格触发；下一个工作流任务多快运行，
取决于 Worker 的可用性和积压情况。因此，定时器保证工作流不会提前恢复，
但不保证它在某个精确时刻恢复。

定时器计入该运行的待触发定时器上限，默认为 2,000；
参见[结构限制](../constraints/structural-limits.md#pending-activities-children-and-timers)。
重放时，Worker 会把每个定时器与其已记录的事件进行匹配。运行已经启动的定时器会保留其延迟，即使代码中的延迟已经修改。删除定时器的代码
会让已经记录了该定时器的运行重放失败，因此请把这类修改放在[版本标记](./versioning.md)之后。

## 启动定时器 {#start-a-timer}

每个示例都会等待 24 小时，然后调用 `reminders.send` 活动。

<Tabs groupId="sdk-language">
<TabItem value="go" label="Go" default>

```go
package reminders

import (
	"time"

	dw "go.durable-workflow.com/sdk"
	"go.durable-workflow.com/sdk/workflow"
)

type Reminder struct {
	UserID string
}

var SendReminder = dw.Activity[Reminder, string]("reminders.send")

func remindLater(ctx workflow.Context, input Reminder) (string, error) {
	if err := workflow.Sleep(ctx, 24*time.Hour); err != nil {
		return "", err
	}
	return workflow.CallActivity(ctx, SendReminder, input)
}
```

`workflow.Sleep` 将时长向上取整到整秒。请立即返回它的错误：
SDK 用该错误让工作流在定时器处挂起。

</TabItem>
<TabItem value="php" label="PHP">

```php
<?php

use DurableWorkflow\Attribute\Workflow;
use DurableWorkflow\Worker\WorkflowContext;

final class RemindLaterWorkflow
{
    #[Workflow('reminders.remind-later')]
    public function run(WorkflowContext $context, string $userId): string
    {
        $context->sleep('24 hours');

        return $context->activity('reminders.send', [$userId]);
    }
}
```

`sleep()` 接受以 `int` 或 `float` 表示的秒数、诸如 `'30 minutes'` 的字符串，
或一个 `DateInterval`。参见 [PHP SDK 时长](https://php.durable-workflow.com/build/workflows-activities/#durations)。

</TabItem>
<TabItem value="python" label="Python">

```python
from durable_workflow import workflow


@workflow.defn(name="reminders.remind-later")
class RemindLater:
    def run(self, ctx, user_id):
        yield ctx.sleep(24 * 60 * 60)
        return (yield ctx.schedule_activity("reminders.send", [user_id]))
```

`ctx.sleep(seconds)` 接受任意数值，包括小数。`ctx.start_timer(seconds)` 是同一个调用。

</TabItem>
<TabItem value="rust" label="Rust">

```rust
use durable_workflow::{json, Worker};
use std::time::Duration;

pub fn register(worker: &mut Worker) {
    worker.register_workflow("reminders.remind-later", |ctx, input| async move {
        let user_id = input.get(0).cloned().unwrap_or_default();
        ctx.sleep(Duration::from_secs(24 * 60 * 60)).await?;
        ctx.activity("reminders.send", json!([user_id])).await
    });
}
```

`ctx.start_timer(duration)` 是同一个调用的另一个名称。

</TabItem>
<TabItem value="typescript" label="TypeScript">

```ts title="remind-later.ts"
import { defineActivity, defineWorkflow } from '@durable-workflow/sdk/workflow';

const sendReminder = defineActivity<[userId: string], string>('reminders.send');

export const remindLater = defineWorkflow('reminders.remind-later', async (ctx, userId: string) => {
  await ctx.sleep(24 * 60 * 60);
  return await ctx.activity(sendReminder, userId);
});
```

`ctx.sleep(seconds)` 接受任意数值，包括小数。

</TabItem>
</Tabs>

## 延迟分辨率 {#delay-resolution}

Server 以整秒存储延迟。每个 SDK 在发送命令之前都会转换自己的时长类型：

| SDK | 接受的延迟 | 转换 |
| --- | --- | --- |
| Go | `time.Duration` | 向上取整到下一个整秒。小于 0 按 0 处理。 |
| PHP | `int`、`float`、时长字符串、`DateInterval` | 向上取整到下一个整秒，因此 `0.1` 会变成 `1`。 |
| Python | `int`、`float` | 向上取整到下一个整秒。小于 0 按 0 处理。 |
| Rust | `std::time::Duration` | 向上取整到下一个整秒。 |
| TypeScript | `number` | 向上取整到下一个整秒。小于 0 按 0 处理。 |

等价的时长会记录完全相同的历史，因此在 PHP 中 `'30 minutes'` 和 `1800`
会作为同一个定时器重放。不能等待真实时间流逝的测试可以使用 SDK 的测试工具；
参见[测试](../testing.md)。

要带截止时间地等待某个信号或条件，请把定时器与该等待结合起来；参见
[等待条件](./condition-waits.md)。
要让定时器与某个活动或子工作流竞速，参见[并发](./concurrency.md)。

## 读取工作流时间 {#reading-deterministic-time}

工作流代码不得读取系统时钟，因为几小时后的重放会看到不同的时间，
从而可能走上不同的分支。请使用 SDK 的重放安全时钟，它在每次重放时都返回相同的值：

| SDK | 重放安全时钟 |
| --- | --- |
| Go | `ctx.Now()` 返回重放的工作流时间。 |
| PHP | `$context->replayNow()` 先返回运行的开始时间，然后返回上一次等待结束的记录时间。 |
| Python | `ctx.replay_now()` 的推进方式与 PHP 相同；`ctx.now()` 始终停留在运行的开始时间。 |
| Rust | `ctx.replay_now()` 的推进方式与 PHP 相同。 |
| TypeScript | `ctx.now()` 的推进方式与 PHP 相同。 |

在两个持久步骤之间重复读取会返回相同的值，因此一个把工作流时间与截止时间进行比较的循环
会终止。当 Python 和 Rust 的时钟无法确证某个时间时（例如紧接在一个副作用之后），
它们会抛出错误，而不是进行猜测；参见
[重放安全的工作流时间](https://rust.durable-workflow.com/durable_workflow/guide/versioning/index.html#the-time-in-a-workflow)。
PHP 和 TypeScript 的时钟在这种情况下会保留上一个值；参见[`ctx.now()`](https://typescript.durable-workflow.com/api/sdk/workflow/WorkflowContext/#now)。

不要用工作流时间对事件排序：多个事件可能带有相同的时间。请按
[工作流输出流](../polyglot/workflow-streams.md)偏移量或工作流本地计数器对它们排序。
