---
sidebar_position: 20
title: 调度
description: 借助 Go、PHP、Python、Rust 和 TypeScript SDK 以及 dw CLI，按 Durable Workflow Server 存储并触发的 cron 或间隔调度启动工作流运行，并使用重叠策略、抖动、回填和调度来源。
tags:
  - schedules
  - cron
  - workflows
keywords:
  - 工作流调度
  - cron 工作流
  - 调度回填
---

import Tabs from '@theme/Tabs';
import TabItem from '@theme/TabItem';

# 调度 {#schedules}

调度按照周期性的时间表启动工作流运行。它是命名空间中一个具名的持久对象：
Server 存储它，计算它下一次何时到期，并亲自启动每个运行。调度的触发不需要任何
Worker 或 cron 守护进程保持运行，不过必须有 Worker 轮询该动作的任务队列，
已启动的运行才能推进。

## Server 记录什么 {#what-the-server-records}

`POST /api/schedules` 根据以下内容创建调度：

- 一个**规范**：一个或多个 `cron_expressions`、一个或多个 `intervals`，
  或两者兼有，另加一个用于 cron 表达式的 IANA `timezone`。两者都没有的规范
  会以 `422 invalid_schedule_spec` 被拒绝，无效的 cron 表达式则以
  `422 invalid_cron_expression` 被拒绝；
- 一个**动作**：要启动的 `workflow_type`、它的 `task_queue`、它的 `input`，
  以及可选的 `execution_timeout_seconds` 和 `run_timeout_seconds`（至少为 1），
  应用于它启动的每个运行；
- 可选设置：最多 128 个字符的 `schedule_id`（省略时由 Server 生成）、
  `overlap_policy`（默认为 `skip`）、取值为 0 到 3,600 的 `jitter_seconds`、
  `max_runs`、复制到每个已启动运行上的 `memo`、最多 1,000 个字符的 `note`，
  以及 `paused`。

在同一命名空间中以相同 ID 创建第二个调度会以 `409 schedule_already_exists`
被拒绝，未知 ID 则返回 `404 schedule_not_found`。`search_attributes` 会像工作流启动时一样，按命名空间中注册的搜索属性进行校验，
并复制到该调度启动的每个运行上。带有 `search_attributes` 的更新会替换之后运行的值，
空值则清除它们。调度列表的 `query` 可以按它们过滤。3.71.0 之前的 Native Server
会以 `422 schedule_search_attributes_unavailable` 拒绝非空的 `search_attributes`。

每次生命周期变更都会记录在调度自己的审计流中，调度启动的每个运行都会记录一个
`ScheduleTriggered` 事件；参见[历史](#history-event-types)。

## 创建调度 {#creating-a-schedule}

每个示例都会创建 `nightly-report`：它在纽约时间 02:00 于 `reports` 队列上
启动 `reports.daily`，如果上一个运行仍未关闭就跳过当晚，并把启动时间分散在
五分钟之内。

<Tabs groupId="sdk-language">
<TabItem value="go" label="Go" default>

```go
package reports

import (
	"context"
	"time"

	dw "go.durable-workflow.com/sdk"
	"go.durable-workflow.com/sdk/client"
)

type Report struct {
	Kind string
}

var DailyReport = dw.Workflow[Report, string]("reports.daily")

func createNightlyReport(ctx context.Context, c *client.Client) error {
	action, err := client.ScheduleWorkflow(DailyReport, "reports", Report{Kind: "nightly"})
	if err != nil {
		return err
	}
	_, err = c.CreateSchedule(ctx, client.ScheduleOptions{
		ID: "nightly-report",
		Spec: client.ScheduleSpec{
			CronExpressions: []string{"0 2 * * *"},
			Timezone:        "America/New_York",
		},
		Action:        action,
		OverlapPolicy: client.ScheduleOverlapSkip,
		Jitter:        5 * time.Minute,
	})
	return err
}
```

`c.Schedule(id)` 为一个已有调度返回句柄，提供 `Describe`、`Update`、`Pause`、
`Resume`、`Trigger`、`Backfill`、`History` 和 `Delete`。

</TabItem>
<TabItem value="php" label="PHP">

```php
<?php

use DurableWorkflow\Client;
use DurableWorkflow\Model\ScheduleAction;
use DurableWorkflow\Model\ScheduleSpec;

function createNightlyReport(Client $client): void
{
    $client->createSchedule(
        spec: new ScheduleSpec(
            cronExpressions: ['0 2 * * *'],
            timezone: 'America/New_York',
        ),
        action: new ScheduleAction(
            workflowType: 'reports.daily',
            taskQueue: 'reports',
            input: ['nightly'],
        ),
        scheduleId: 'nightly-report',
        overlapPolicy: 'skip',
        jitterSeconds: 300,
    );
}
```

`createSchedule()` 返回一个 `ScheduleHandle`；`$client->scheduleHandle($id)`
为一个已有调度返回句柄。

</TabItem>
<TabItem value="python" label="Python">

```python
from durable_workflow import Client, ScheduleAction, ScheduleSpec


async def create_nightly_report(client: Client) -> None:
    await client.create_schedule(
        schedule_id="nightly-report",
        spec=ScheduleSpec(cron_expressions=["0 2 * * *"], timezone="America/New_York"),
        action=ScheduleAction(
            workflow_type="reports.daily",
            task_queue="reports",
            input=["nightly"],
        ),
        overlap_policy="skip",
        jitter_seconds=300,
    )
```

`client.get_schedule_handle(schedule_id)` 为一个已有调度返回句柄。

</TabItem>
<TabItem value="rust" label="Rust">

自 Rust SDK 6.8.0 起，`Client::create_schedule` 创建一个调度并返回
`ScheduleHandle`，用于对其进行描述、更新、暂停、恢复、触发、回填、读取历史
和删除。`Client::schedule_handle` 指向一个已有调度，`Client::list_schedules`
分页列出调度；参见 [Rust SDK](https://rust.durable-workflow.com/)。

```rust
use durable_workflow::{
    Client, ScheduleAction, ScheduleOptions, ScheduleOverlapPolicy, ScheduleSpec,
};

let schedule = client
    .create_schedule(
        ScheduleOptions::new(
            ScheduleSpec::new().cron("0 2 * * *").timezone("America/New_York"),
            ScheduleAction::new("reports.daily", serde_json::json!([]))?
                .task_queue("reports"),
        )
        .schedule_id("nightly-report")
        .overlap_policy(ScheduleOverlapPolicy::Skip)
        .jitter_seconds(300),
    )
    .await?;
```

</TabItem>
<TabItem value="typescript" label="TypeScript">

```ts title="create-nightly-report.ts"
import { Client } from '@durable-workflow/sdk/client';

export async function createNightlyReport(client: Client): Promise<void> {
  await client.createSchedule({
    scheduleId: 'nightly-report',
    spec: { cronExpressions: ['0 2 * * *'], timezone: 'America/New_York' },
    action: { workflow: 'reports.daily', taskQueue: 'reports', args: ['nightly'] },
    overlapPolicy: 'skip',
    jitterSeconds: 300,
  });
}
```

`client.scheduleHandle(id)` 为一个已有调度返回句柄。该句柄的 `history()`
会遍历该调度的审计历史，在调度被删除后也可以使用。

</TabItem>
</Tabs>

`dw` CLI 通过 `dw schedule:create`、`list`、`describe`、`update`、`pause`、
`resume`、`trigger`、`backfill` 和 `delete` 管理同样的调度；参见
[CLI 参考](../polyglot/cli-reference.md)。

## 规范 {#specs}

### cron 表达式与时区 {#time-zones-and-daylight-saving-time}

cron 表达式在调度的 `timezone` 中选择本地时间。时钟切换遵循以下规则：

- 当小时字段选择特定的小时时，时钟拨回时重复出现的本地时间只在第一次出现时
  触发一次。在纽约，`30 1 * * *` 在当天的 01:30 EDT 触发。
- 时钟拨快时被跳过的本地时间会触发一次，并按跳过的时长向后平移。
  纽约的 `30 2 * * *` 在当天的 03:30 触发。
- 选择每个小时的小时字段，例如 `*`、`*/1`、`0-23` 或 `@hourly`，在重复的小时内
  仍按实际经过的时间运作，因此 `*/15 * * * *` 会继续每隔实际的 15 分钟触发一次。

使用 `UTC` 可以避免本地时钟切换；如果固定的经过时长比本地时间更重要，请使用间隔。

### 间隔 {#interval-based-schedules}

间隔每隔一段固定时长触发一次，以 Unix 纪元加上一个可选偏移量为对齐基准。
Server 把两者都存储为 ISO 8601 时长，例如 `PT30M` 或 `P1D`。
每小时一次、偏移五分钟的间隔会在每个小时的 `:05` 触发。

| SDK | 间隔 |
| --- | --- |
| Go | `client.ScheduleInterval{Every: time.Hour, Offset: 5 * time.Minute}` |
| PHP | `['every' => 'PT1H', 'offset' => 'PT5M']` |
| Python | `{"every": "PT1H", "offset": "PT5M"}` |
| TypeScript | `{ everySeconds: 3600, offsetSeconds: 300 }` |
| CLI | `--interval=PT1H` |

包含多个 cron 表达式和间隔的规范，会在所有这些规则中最早到来的时间触发。

## 重叠策略 {#overlap-policies}

当调度触发时，如果它上一次启动的运行仍未关闭，由重叠策略决定如何处理：

| 策略 | 行为 |
| --- | --- |
| `skip` | 不启动运行；记录这次跳过。默认值。 |
| `buffer_one` | 保留一次启动，直到未关闭的运行关闭；之后的触发会以 `buffer_full` 跳过。 |
| `buffer_all` | 保留每一次启动，并在每个运行关闭时依次运行它们。 |
| `cancel_other` | 取消未关闭的运行，然后启动新运行。 |
| `terminate_other` | 终止未关闭的运行，然后启动新运行。 |
| `allow_all` | 无论如何都启动新运行。 |

`cancel_other` 和 `terminate_other` 会立即关闭未关闭的运行，原因为
"Schedule overlap: cancel_other policy applied."（或 `terminate_other`）；
参见[取消与终止](./cancel-and-terminate.md)。Go 客户端把这些策略命名为
`client.ScheduleOverlapSkip`、`ScheduleOverlapBufferOne` 等；其他客户端接受字符串。

## 管理调度 {#managing-schedules}

| 操作 | 路由 | 效果 |
| --- | --- | --- |
| 描述 | `GET /api/schedules/{id}` | 规范、动作、策略、状态、下一次触发时间、最近的动作和计数器。 |
| 列出 | `GET /api/schedules` | 按 `status`、`workflow_type` 和 `query` 筛选，默认每页 50 条，最多 200 条。 |
| 更新 | `PUT /api/schedules/{id}` | 替换你发送的字段。已启动的运行保留其设置。 |
| 暂停 | `POST /api/schedules/{id}/pause` | 停止触发，可附带一条说明。 |
| 恢复 | `POST /api/schedules/{id}/resume` | 从当前时间计算下一次触发时间。暂停期间错过的触发不会运行；如有需要，请回填它们。 |
| 触发 | `POST /api/schedules/{id}/trigger` | 立即触发一次，可为这次触发指定重叠策略。 |
| 回填 | `POST /api/schedules/{id}/backfill` | 触发开始时间和结束时间之间的每个时点。 |
| 历史 | `GET /api/schedules/{id}/history` | 调度的审计流。 |
| 删除 | `DELETE /api/schedules/{id}` | 停止该调度。它已启动的运行会继续运行。 |

## 调度触发时 {#triggering-schedules}

### 错过触发的策略 {#missed-fire-policy}

实时触发采用**触发一次，然后恢复**。如果 Server 在一个或多个触发时间期间停机
或处理不过来，下一轮处理会为逾期的时间启动一个运行，把该时间记录为它的
`occurrence_time`，并根据当前时钟计算下一次触发时间。中间的时点会被跳过。
如果每个错过的时点都必须运行，请使用[回填](#backfill)。

### 单轮处理量与突发 {#pass-size-and-bursts}

每个 Server 进程都运行一个维护循环：它等待 250 ms，然后排空最多 100 个缓冲的启动，
并按 `next_fire_at` 从早到晚启动最多 100 个到期的调度。批次大小是固定的。
调度处理在各 Server 节点之间串行进行，因此增加节点并不会提高吞吐量。
同时到期的 `N` 个调度会在 `ceil(N / 100)` 轮处理之内按到期顺序触发。

被 Server 拒绝的启动会被记录为失败，调度随即转到下一个时点。
规范无法求值的调度会保持到期状态，并在每一轮处理中重试。请针对运维指标
`schedules.missed`、`schedules.oldest_overdue_at` 和 `schedules.max_overdue_ms`
以及 `schedules.failures_total` 的增长设置告警。

### 抖动 {#jitter}

共享同一个 cron 表达式的调度都会在同一时刻触发。设置 `jitter_seconds`
可以让每次触发延迟 0 到该秒数之间的一个随机时长。每次计算下一次触发时间时
（在一次触发、恢复或更新之后），都会重新抽取这个延迟。回填会忽略抖动，
使用确切的时点时间。

### 最大运行次数 {#max-runs}

设置 `max_runs` 后，调度会倒数其剩余的启动次数。最后一次启动之后，
Server 会删除该调度，并记录原因为 `max_runs_exhausted` 的 `ScheduleDeleted`。

### 跳过 {#skip-tracking}

没有启动运行的触发会记录 `ScheduleTriggerSkipped` 及其原因：
`overlap_policy_skip`、`buffer_full`、`status_not_triggerable`（调度已暂停或已删除）、
`remaining_actions_exhausted` 或 `already_fired_occurrence`（该时点的运行已经启动）。
描述结果会显示跳过次数和最近一次跳过的原因。

## 回填 {#backfill}

回填会为规范在过去某个时间窗口内的每个时点启动一个运行，例如在暂停、
故障或较晚创建之后。每个时点都使用其确切的、未加抖动的时间。
重叠策略适用于每个时点，但 `buffer_one` 和 `buffer_all` 的行为等同于
`allow_all`，因为回填应当启动每个时点，而不是让它排队。你可以为整个回填
指定一个策略。时点超过 10,000 个的窗口会以 `422 backfill_range_too_large`
被拒绝，回填在 `max_runs` 用尽时停止。

| SDK | 回填 |
| --- | --- |
| Go | `handle.Backfill(ctx, start, end, client.ScheduleOverlapAllowAll)` |
| PHP | `$handle->backfill('2026-11-01T00:00:00Z', '2026-11-04T00:00:00Z')` |
| Python | `await handle.backfill(start_time="2026-11-01T00:00:00Z", end_time="2026-11-04T00:00:00Z")` |
| TypeScript | `await handle.backfill(start, end)`，参数为 `Date` 值 |
| CLI | `dw schedule:backfill nightly-report --start-time=... --end-time=...` |

## 运行 ID {#run-ids}

为某个时点启动的运行，无论来自实时触发、回填还是缓冲的启动，都会获得一个
确定性的工作流 ID：

```text
schedule.ns:{namespace hash}:{schedule ID length}:{schedule ID}:backfill:{occurrence}
```

- `{namespace hash}` 是命名空间 SHA-256 值的前 32 个十六进制字符。
- `{schedule ID length}` 是调度 ID 的字节长度。
- `{occurrence}` 是以 Unix 秒表示的时点时间。对每个时点，后缀都写作
  `backfill`，而不仅限于回填。
- 如果整个 ID 会超过 191 个字符，或者调度 ID 中含有 `[A-Za-z0-9._:-]`
  之外的字符，`{schedule ID length}:{schedule ID}` 部分会变为
  `h:{SHA-256 of the schedule ID}`。

例如，命名空间 `default` 中的调度 `nightly` 在 2026-11-18 09:00 UTC 触发时，
会启动 `schedule.ns:37a8eec1ce19687d132fe29051dca629:7:nightly:backfill:1794992400`。
由于 ID 由时点推导而来，同一个时点绝不会启动两次。手动触发没有时点，
会获得一个生成的 ID。

## 在工作流代码中读取时点 {#reading-the-occurrence}

调度会把相同的输入传给每个运行。要了解某个运行代表哪个时点，
请在工作流代码中读取调度来源。它来自该运行自己的 `ScheduleTriggered` 事件，
因此在每次重放时都相同，不会因抖动、Server 延迟或缓冲的启动而漂移。
对于手动触发，其时点时间为空；对于不是由调度启动的运行，调度来源为空。

| SDK | 调度来源 |
| --- | --- |
| Go | `origin, ok := workflow.ScheduleOriginOf(ctx)`，带有 `ScheduleID`、`OccurrenceTime` 和 `TriggerNumber` |
| PHP | `$context->scheduleOrigin()` 返回一个带有 `scheduleId`、`occurrenceTime` 和 `triggerNumber` 的 `ScheduleOrigin`，或返回 `null` |
| Python | `ctx.schedule_origin` 带有 `schedule_id`、`occurrence_time` 和 `trigger_number`，或为 `None` |
| Rust | `ctx.schedule_origin()?` 返回带有 `schedule_id`、`occurrence_time` 和 `trigger_number` 的 `Option<ScheduleOrigin>` |
| TypeScript | `ctx.scheduleOrigin()` 返回一个包含 `scheduleId`、`occurrenceTime` 和 `triggerNumber` 的 `ScheduleOrigin`，或返回 `null` |

例如，日报可以覆盖其时点时间之前的 24 小时，这样即使三个运行都在现在启动，
对过去三个午夜的回填也会生成三份不同的报告。继续为新运行的运行会保留其调度来源：
Server 会把 `ScheduleTriggered` 事件复制到新运行。

## 历史 {#history-event-types}

调度启动的运行会记录 `ScheduleTriggered`，其中带有 `schedule_id`、
`overlap_policy`、`trigger_number`、`cron_expression`、`timezone` 和
`occurrence_time`。

调度的审计流（通过历史路由读取）会以从 1 开始的序列号记录每次生命周期变更：

| 事件 | 时机 |
| --- | --- |
| `ScheduleCreated` | 调度已创建。 |
| `SchedulePaused`、`ScheduleResumed` | 调度已暂停或已恢复。 |
| `ScheduleUpdated` | 其规范、动作或策略已更改。 |
| `ScheduleTriggered` | 调度启动了一个运行。 |
| `ScheduleTriggerSkipped` | 一次触发没有启动运行。 |
| `ScheduleDeleted` | 调度已删除，或已用尽 `max_runs`。 |

调度属于一个命名空间：两个命名空间中相同的调度 ID 指代两个不同的调度，
它们的运行也会获得不同的 ID。
