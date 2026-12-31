---
sidebar_position: 12
title: 外部システムを待つ
description: 別のシステムのジョブを、状態の問い合わせまたはコールバックで待つ方法と、変更が短時間に集中した後に一度だけ処理する方法を、Go、PHP、Python、Rust、TypeScript で説明します。
tags:
  - polling
  - signals
  - timers
keywords:
  - ポーリング
  - Webhook コールバック
  - デバウンス
  - 外部ジョブ
---

import Tabs from '@theme/Tabs';
import TabItem from '@theme/TabItem';

# 外部システムを待つ {#polling-external-state}

ワークフローが動画の変換や銀行振込などのジョブを別のシステムで開始し、その完了を知る必要があるとします。方法は二つあります。

- **相手のシステムから呼び出せる場合：** [コールバックしてもらいます](#callback-and-signal-completion)。最もコストが低く、ワークフローはすぐに先へ進みます。
- **呼び出せない場合：** ときどき[状態を問い合わせます](#ask-again)。

待つためにアクティビティを何時間も開いたままにしないでください。その間ずっと Worker を占有し、Worker が失われると最初からやり直しになります。

## 完了するまで問い合わせる {#ask-again}

アクティビティは一度だけ問い合わせて戻ります。次の問い合わせまでワークフローはスリープし、Worker は占有されません。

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

- **「まだ完了していない」は通常の答え**であり、エラーではありません。リトライポリシーは、問い合わせ自体が失敗した場合のためのものです。
- **問い合わせるたびに、履歴に約 8 件のエントリが追加されます。** そのため、ワークフローは 100 回問い合わせると、[continue-as-new](../features/continue-as-new.md) で空の履歴からやり直します。
- **一定時間で打ち切るには**、[ワークフローを開始する](../defining-workflows/starting-workflows.md)ときに実行タイムアウトを設定します。

## コールバックしてもらう {#callback-and-signal-completion}

1. アクティビティがジョブを開始し、ワークフローの ID を参照番号として相手のシステムに渡します。ほとんどのシステムには、そのためのフィールドか、ID を付け加えられるコールバック URL があります。
2. ワークフローは[制限時間を付けてシグナルを待ちます](../features/condition-waits.md)。
3. Web アプリケーションがコールバックを受け取り、本物であることを確認してから、ワークフローに[シグナルを送ります](../features/signals.md)。

次の点に注意してください。

- **コールバックは二度届くことがあります。** コールバックの ID をシグナルの[リクエスト ID](../features/signals.md#retry-with-the-same-command-key) として使ってください。そうすれば Server は一度だけ記録します。
- **ワークフローが待ち始める前にコールバックが届くことがあります。** Server がシグナルを保持するため、問題ありません。
- **コールバックは失われることがあります。** 制限時間が過ぎたら、アクティビティで相手のシステムに状態を問い合わせてください。

## 集中した変更の後に一度だけ処理する {#quiet-window}

顧客レコードが数秒のうちに 10 回変わり、検索インデックスの更新は一度で済ませたいとします。顧客ごとに一つのワークフローを動かし、各変更をリビジョン番号付きのシグナルとして送ります。ワークフローは、変更が 1 分間届かなくなるまで待ち、最新のリビジョンについて一度だけ処理を行います。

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

各変更は [signal-with-start](../features/signals.md#signal-with-start) で送り、`refresh:customer-42` のような ID を使います。すると、最初の変更でワークフローが開始されます。

この方法では、途中のリビジョンが飛ばされます。支払いのように、一つ一つ必ず行う必要があるものには使わないでください。
