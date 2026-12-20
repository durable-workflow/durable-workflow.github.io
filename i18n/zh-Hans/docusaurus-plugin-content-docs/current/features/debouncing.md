---
title: 防抖与合并修订
description: 在 Durable Workflow Server 上于静默期之后刷新一个实体，把一连串变更信号合并为一次活动，适用于 Go、PHP、Python、Rust 和 TypeScript。
tags:
  - signals
  - timers
  - patterns
keywords:
  - 工作流防抖
  - 合并信号
  - 静默期
---

import Tabs from '@theme/Tabs';
import TabItem from '@theme/TabItem';

# 防抖与合并修订 {#debouncing-and-coalescing}

一个实体（例如一条客户记录或一个搜索索引条目）可能在几秒钟内变更许多次。
每次变更后都刷新它会浪费工作。这种模式为每个实体运行一个长期存在的工作流。
每次变更都是一个携带实体修订号的信号。工作流会一直等到在一段静默期内没有新的变更到达，
然后把实体一次性刷新到最新的修订。

这种模式有意跳过中间修订。请把它用于刷新到最新状态的场景。必须逐一执行的操作
（例如每一笔单独的付款）需要一个处理每个请求的流程。

## Server 提供什么 {#what-the-server-provides}

这种模式依赖于 Server 的四项保证：

- 信号一经接受即已持久化，并且在工作流运行活动期间保持待处理状态。
  下一次等待会收到它。参见[信号](./signals.md#acceptance-and-closure)。
- 每次静默期等待都是一个带持久定时器的条件等待。信号和定时器哪个先到由历史顺序决定，
  重放会得到相同的答案。参见[信号 + 定时器](./signal+timer.md#which-input-wins)。
- Signal-with-start 会启动该实体的工作流（或复用其打开的运行），并在同一个事务中记录变更。
  参见[通过 signal-with-start 接纳变更](#admit-changes)。
- Continue-as-new 会把运行已收到但尚未应用的信号按顺序移到下一次运行。
  参见[限制历史规模](#pending-input-and-continuation)。

## 等待静默期 {#quiet-window}

每个示例都会等待一个比已应用修订更新的修订。然后它会一直等到一分钟内没有新的 `changed`
信号到达，用最新的修订运行 `entities.apply-revision` 活动，并在 50 次刷新后
continue-as-new。

<Tabs groupId="sdk-language">
<TabItem value="go" label="Go" default>

```go
package entities

import (
	"errors"
	"time"

	dw "go.durable-workflow.com/sdk"
	"go.durable-workflow.com/sdk/worker"
	"go.durable-workflow.com/sdk/workflow"
)

type Entity struct {
	ID      string
	Applied int64
	Pending int64
}

type Change struct{ Revision int64 }

type latestKey struct{}

var (
	RefreshEntity = dw.Workflow[Entity, dw.Unit]("entities.refresh")
	Changed       = dw.Signal[Change]("changed")
	ApplyRevision = dw.Activity[Entity, dw.Unit]("entities.apply-revision")
)

func Register(registry *worker.Registry) error {
	return errors.Join(
		worker.RegisterWorkflow(registry, RefreshEntity, func(ctx workflow.Context, entity Entity) (dw.Unit, error) {
			latest := &Change{Revision: max(entity.Applied, entity.Pending)}
			ctx = workflow.WithValue(ctx, latestKey{}, latest)
			for batch := 0; batch < 50; batch++ {
				// Wait for a revision newer than the one applied.
				_, err := workflow.AwaitCondition(ctx, workflow.ConditionOptions{Key: "first-change", Revision: "v1"},
					func() bool { return latest.Revision > entity.Applied })
				if err != nil {
					return dw.Unit{}, err
				}
				// Wait until no newer revision arrives for one minute.
				for {
					seen := latest.Revision
					changed, err := workflow.AwaitCondition(ctx,
						workflow.ConditionOptions{Key: "quiet-window", Revision: "v1", Timeout: time.Minute},
						func() bool { return latest.Revision != seen })
					if err != nil {
						return dw.Unit{}, err
					}
					if !changed {
						break
					}
				}
				entity.Applied = latest.Revision
				if _, err := workflow.CallActivity(ctx, ApplyRevision, entity); err != nil {
					return dw.Unit{}, err
				}
			}
			entity.Pending = latest.Revision
			return dw.Unit{}, workflow.ContinueAsNew(ctx, entity)
		}),
		worker.RegisterSignal(registry, RefreshEntity, Changed, func(ctx workflow.Context, change Change) error {
			latest := ctx.Value(latestKey{}).(*Change)
			latest.Revision = max(latest.Revision, change.Revision)
			return nil
		}),
	)
}
```

当 `AwaitCondition` 应用一个待处理的信号时，信号处理器就会运行。它把最高的修订
保存在工作流放到其上下文中的一个值里。参见 Go SDK 指南中的[信号](../polyglot/go.md#signals)。

</TabItem>
<TabItem value="php" label="PHP">

```php
<?php

use DurableWorkflow\Attribute\Signal;
use DurableWorkflow\Attribute\Workflow;
use DurableWorkflow\Worker\WorkflowContext;

final class EntityRefreshWorkflow
{
    #[Workflow('entities.refresh')]
    public function run(WorkflowContext $context, string $entityId, int $applied = 0, int $pending = 0): void
    {
        $latest = static fn (): int => max([$pending, ...array_map(
            static fn (array $arguments): int => $arguments[0],
            $context->signals('changed'),
        )]);

        for ($batch = 0; $batch < 50; $batch++) {
            $context->waitCondition(
                static fn (): bool => $latest() > $applied,
                key: 'first-change',
            );
            // Wait until no new "changed" signal arrives for one minute.
            do {
                $seen = count($context->signals('changed'));
                $changed = $context->waitCondition(
                    static fn (): bool => count($context->signals('changed')) > $seen,
                    key: 'quiet-window',
                    timeout: 60,
                );
            } while ($changed);

            $applied = $latest();
            $context->activity('entities.apply-revision', [$entityId, $applied]);
        }

        $context->continueAsNew([$entityId, $applied, $latest()]);
    }

    #[Signal('changed')]
    public function changed(int $revision): void
    {
    }
}
```

工作流代码通过 `$context->signals()` 读取每个已应用的 `changed` 信号。
`continueAsNew()` 把已应用的修订和最新的修订传给下一次运行。超时值参见
PHP SDK 指南中的[时长](../polyglot/php.md#durations)。

</TabItem>
<TabItem value="python" label="Python">

```python
from durable_workflow import workflow


@workflow.defn(name="entities.refresh")
class EntityRefresh:
    def __init__(self) -> None:
        self.latest = 0
        self.changes = 0

    @workflow.signal("changed")
    def changed(self, revision: int) -> None:
        self.latest = max(self.latest, revision)
        self.changes += 1

    def run(self, ctx: workflow.WorkflowContext, entity_id: str, applied: int = 0, pending: int = 0):
        self.latest = max(self.latest, pending)
        for _ in range(50):
            yield ctx.wait_condition(lambda: self.latest > applied, key="first-change")
            # Wait until no new "changed" signal arrives for one minute.
            while True:
                seen = self.changes
                changed = yield ctx.wait_condition(
                    lambda: self.changes > seen, key="quiet-window", timeout=60,
                )
                if not changed:
                    break
            applied = self.latest
            yield ctx.schedule_activity("entities.apply-revision", [entity_id, applied])
        return ctx.continue_as_new(entity_id, applied, self.latest)
```

`@workflow.signal` 方法统计变更次数并保存最高的修订。返回 `ctx.continue_as_new()`
会以这些值启动下一次运行。参见 Python SDK 指南中的
[信号、查询与更新](../polyglot/python.md#signals-queries-and-updates)。

</TabItem>
<TabItem value="rust" label="Rust">

```rust
use durable_workflow::{json, wait_condition, Worker, WorkflowContext};
use std::time::Duration;

fn latest(ctx: &WorkflowContext, floor: u64) -> durable_workflow::Result<u64> {
    let revisions = ctx.signals("changed")?;
    Ok(revisions.iter().filter_map(|arguments| arguments[0].as_u64()).fold(floor, u64::max))
}

fn register(worker: &mut Worker) -> durable_workflow::Result<()> {
    worker.register_workflow("entities.refresh", |ctx, input| async move {
        let entity = input[0].as_str().unwrap_or_default().to_owned();
        let mut applied = input[1].as_u64().unwrap_or(0);
        let floor = input[2].as_u64().unwrap_or(applied);
        for _ in 0..50 {
            let first = ctx.clone();
            wait_condition!(ctx, "first-change", move || Ok(latest(&first, floor)? > applied)).await?;
            // Wait until no new "changed" signal arrives for one minute.
            loop {
                let seen = ctx.signals("changed")?.len();
                let quiet = ctx.clone();
                let outcome = wait_condition!(
                    ctx,
                    "quiet-window",
                    timeout: Duration::from_secs(60),
                    move || Ok(quiet.signals("changed")?.len() > seen),
                )
                .await?;
                if outcome.is_timed_out() {
                    break;
                }
            }
            applied = latest(&ctx, floor)?;
            ctx.activity("entities.apply-revision", json!([entity, applied])).await?;
        }
        let pending = latest(&ctx, floor)?;
        ctx.continue_as_new(json!([entity, applied, pending]))
    });
    worker.declare_workflow_signals("entities.refresh", &["changed"])
}
```

`ctx.signals()` 返回每个已应用的 `changed` 信号的参数，因此谓词可以对它们计数和比较。
参见 Rust SDK 指南中的[条件等待截止时间](../polyglot/rust.md#condition-wait-deadlines)。

</TabItem>
<TabItem value="typescript" label="TypeScript">

```ts title="debounce.ts"
import { defineActivity, defineSignal, defineWorkflow } from '@durable-workflow/sdk/workflow';

export const changed = defineSignal<[revision: number]>('changed');
export const applyRevision = defineActivity<[entityId: string, revision: number], void>('entities.apply-revision');

export const refreshEntity = defineWorkflow(
  'entities.refresh',
  async (ctx, entityId: string, applied: number = 0, pending: number = 0) => {
    let latest = pending;
    let changes = 0;
    ctx.setSignalHandler(changed, (revision) => {
      latest = Math.max(latest, revision);
      changes += 1;
    });
    for (let batch = 0; batch < 50; batch++) {
      await ctx.condition('first-change', () => latest > applied);
      // Wait until no new "changed" signal arrives for one minute.
      for (;;) {
        const seen = changes;
        const changedAgain = await ctx.condition('quiet-window', () => changes > seen, { timeout: 60 });
        if (!changedAgain) {
          break;
        }
      }
      applied = latest;
      await ctx.activity(applyRevision, entityId, applied);
    }
    return ctx.continueAsNew([entityId, applied, latest]);
  },
  { signals: [changed] },
);
```

信号处理器统计变更次数并保存最高的修订。静默期过去时，带 `timeout` 的
`ctx.condition()` 解析为 `false`。参见 TypeScript SDK 指南中的
[信号](../polyglot/typescript.md#signals)。

</TabItem>
</Tabs>

## 通过 signal-with-start 接纳变更 {#admit-changes}

为每个实体使用一个稳定的工作流 ID，例如 `refresh:customer-42`，并通过
signal-with-start 发送每次变更。Server 会在同一个事务中，在没有打开的工作流时启动它，
或者把信号记录到打开的运行上。根据实体和修订推导请求 ID，例如
`refresh:customer-42:17`，这样重试的发送只会把变更记录一次。各 SDK 的调用参见
[Signal-with-start](../polyglot/workflow-signals.md#signal-with-start)。

回执确认 Server 已记录该变更。刷新本身会在之后、静默期结束后才发生。

## 限制历史规模 {#pending-input-and-continuation}

每次变更都会增加历史：一个 `SignalReceived` 事件和一个 `SignalApplied` 事件；
每次静默期等待还会增加一次等待、一个定时器及其解决结果。持续较长的一连串变更会在任何
静默期结束之前就让历史增长。请在有代表性的变更高峰下测量历史，并选择一个留有余量的 continue-as-new 阈值。
Server 建议在历史达到 10,000 个事件或 5 MiB 时 continue-as-new；参见
[结构限制](../constraints/structural-limits.md)。

当运行 continue-as-new 时，它已收到但尚未应用的信号会按原有顺序移到下一次运行。
请像示例那样，把已应用的修订和运行见过的最高修订作为参数传递，这样下一次运行就不会
丢失它已经应用过的修订。发送给特定运行 ID 的信号会留在那次运行上。参见
[继续为新运行](./continue-as-new.md)。

## 让刷新具有幂等性 {#idempotent-refresh}

请求 ID 让每次变更只被接纳一次，但在 Worker 故障或重试之后，活动可能会运行不止一次。
请在目标系统中为刷新提供它自己的幂等键，例如实体加修订。参见
[幂等性与确定性](../constraints/idempotent-vs-deterministic.md)。
