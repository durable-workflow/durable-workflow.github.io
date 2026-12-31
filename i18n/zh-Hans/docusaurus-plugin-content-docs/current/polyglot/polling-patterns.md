---
sidebar_position: 12
title: 等待外部系统
description: 在 Go、PHP、Python、Rust 和 TypeScript 中，通过询问状态或接收回调来等待另一个系统中的作业，并在一阵密集的变化之后只执行一次操作。
tags:
  - polling
  - signals
  - timers
keywords:
  - 轮询
  - webhook 回调
  - 防抖
  - 外部作业
---

import Tabs from '@theme/Tabs';
import TabItem from '@theme/TabItem';

# 等待外部系统 {#polling-external-state}

工作流在另一个系统中启动一项作业，例如视频转换或银行转账，并且需要知道它何时完成。有两种方法：

- **对方系统可以调用你：** 让它[回调你](#callback-and-signal-completion)。这种方法开销最小，工作流会立即继续。
- **对方系统不能调用你：** 每隔一段时间[询问它的状态](#ask-again)。

不要为了等待而让活动保持打开数小时。它会一直占用一个 Worker，而且 Worker 丢失后要从头开始。

## 反复询问，直到完成 {#ask-again}

活动询问一次就返回。两次询问之间，工作流处于休眠状态，不占用任何 Worker：

<Tabs groupId="sdk-language">
<TabItem value="go" label="Go" default>

```go
package jobs

import (
	"time"

	dw "go.durable-workflow.com/sdk"
	"go.durable-workflow.com/sdk/workflow"
)

type Job struct{ ID string }

type Status struct {
	Done   bool
	Result string
}

var (
	WaitForJob = dw.Workflow[Job, string]("jobs.wait")
	CheckJob   = dw.Activity[Job, Status]("jobs.check")
)

func waitForJob(ctx workflow.Context, job Job) (string, error) {
	for range 100 {
		status, err := workflow.CallActivityWithOptions(ctx, CheckJob, job, workflow.ActivityOptions{
			StartToCloseTimeout: 10 * time.Second,
			RetryPolicy:         &workflow.ActivityRetryPolicy{MaxAttempts: 5},
		})
		if err != nil || status.Done {
			return status.Result, err
		}
		if err := workflow.Sleep(ctx, 30*time.Second); err != nil {
			return "", err
		}
	}
	return "", workflow.ContinueAsNew(ctx, job)
}
```

</TabItem>
<TabItem value="php" label="PHP">

```php
<?php

use DurableWorkflow\Attribute\Workflow;
use DurableWorkflow\Worker\WorkflowContext;

final class WaitForJobWorkflow
{
    #[Workflow('jobs.wait')]
    public function run(WorkflowContext $context, string $jobId): string
    {
        for ($check = 0; $check < 100; $check++) {
            $status = $context->activity('jobs.check', [$jobId], [
                'start_to_close_timeout' => 10,
                'retry_policy' => ['max_attempts' => 5],
            ]);
            if ($status['done']) {
                return $status['result'];
            }
            $context->sleep(30);
        }

        $context->continueAsNew([$jobId]);
    }
}
```

</TabItem>
<TabItem value="python" label="Python">

```python
from durable_workflow import ActivityRetryPolicy, workflow


@workflow.defn(name="jobs.wait")
class WaitForJob:
    def run(self, ctx, job_id):
        for _ in range(100):
            status = yield ctx.schedule_activity(
                "jobs.check",
                [job_id],
                start_to_close_timeout=10,
                retry_policy=ActivityRetryPolicy(max_attempts=5),
            )
            if status["done"]:
                return status["result"]
            yield ctx.sleep(30)
        return ctx.continue_as_new(job_id)
```

</TabItem>
<TabItem value="rust" label="Rust">

```rust
use std::time::Duration;

use durable_workflow::{json, ActivityOptions, ActivityRetryPolicy, Worker};

pub fn register(worker: &mut Worker) {
    worker.register_workflow("jobs.wait", |ctx, input| async move {
        let job_id = input[0].clone();
        for _ in 0..100 {
            let options = ActivityOptions::new()
                .start_to_close_timeout(Duration::from_secs(10))
                .retry_policy(ActivityRetryPolicy::new(5));
            let status = ctx
                .activity_with_options("jobs.check", options, json!([job_id.clone()]))
                .await?;
            if status["done"] == true {
                return Ok(status["result"].clone());
            }
            ctx.sleep(Duration::from_secs(30)).await?;
        }
        ctx.continue_as_new(json!([job_id]))
    });
}
```

</TabItem>
<TabItem value="typescript" label="TypeScript">

```ts title="wait-for-job.ts"
import { defineActivity, defineWorkflow } from '@durable-workflow/sdk/workflow';

type Status = { done: false } | { done: true; result: string };

const checkJob = defineActivity<[jobId: string], Status>('jobs.check', {
  startToCloseTimeout: 10,
  retryPolicy: { maxAttempts: 5 },
});

export const waitForJob = defineWorkflow('jobs.wait', async (ctx, jobId: string) => {
  for (let check = 0; check < 100; check++) {
    const status = await ctx.activity(checkJob, jobId);
    if (status.done) {
      return status.result;
    }
    await ctx.sleep(30);
  }
  return ctx.continueAsNew([jobId]);
});
```

</TabItem>
</Tabs>

- **“还没完成”是正常的应答**，不是错误。重试策略只用于询问本身失败的情况。
- **每询问一次，历史中大约增加八条记录。** 因此，询问 100 次后，工作流会用 [continue-as-new](../features/continue-as-new.md) 以空的历史重新开始。
- **要在一段时间后放弃**，请在[启动工作流](../defining-workflows/starting-workflows.md)时设置执行超时。

## 接收回调 {#callback-and-signal-completion}

1. 活动启动作业，并把你的工作流 ID 作为参考号交给对方系统。大多数系统都为此提供了一个字段，或者一个可以附加该 ID 的回调 URL。
2. 工作流[在有时间限制的情况下等待信号](../features/condition-waits.md)。
3. 你的 Web 应用收到回调，验证它是真实的，然后向工作流[发送信号](../features/signals.md)。

请注意以下几点：

- **回调可能到达两次。** 请用回调的 ID 作为信号的[请求 ID](../features/signals.md#retry-with-the-same-command-key)。这样 Server 只会记录一次。
- **回调可能在工作流开始等待之前到达。** 这没有问题，Server 会保存信号。
- **回调可能丢失。** 时间用完时，请在活动中向对方系统询问状态。

## 一阵密集的变化之后只执行一次 {#quiet-window}

一条客户记录在几秒内变化了十次，而你只想更新一次搜索索引。请为每个客户运行一个工作流。每次变化都是一个带有修订号的信号。工作流等到一分钟内没有新的变化，再针对最新的修订执行一次工作：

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
    worker.declare_workflow_signal::<(u64,)>("entities.refresh", "changed")
}
```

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

</TabItem>
</Tabs>

用 [signal-with-start](../features/signals.md#signal-with-start) 发送每次变化，并使用 `refresh:customer-42` 这样的 ID。这样，第一次变化就会启动工作流。

这种方法会跳过中间的修订。如果每一次都必须执行，例如付款，请不要使用。
