---
title: リビジョンのデバウンスと集約
description: Durable Workflow Server で、静穏期間の後に一つのエンティティを一度だけ更新し、集中した変更シグナルを一つのアクティビティにまとめる方法を、Go、PHP、Python、Rust、TypeScript で示します。
tags:
  - signals
  - timers
  - patterns
keywords:
  - ワークフローのデバウンス
  - シグナルの集約
  - 静穏期間
---

import Tabs from '@theme/Tabs';
import TabItem from '@theme/TabItem';

# リビジョンのデバウンスと集約 {#debouncing-and-coalescing}

顧客レコードや検索インデックスのエントリといったエンティティは、数秒の間に何度も変更される
ことがあります。変更のたびに更新すると作業が無駄になります。このパターンでは、エンティティ
ごとに長期間動作するワークフローを一つ実行します。各変更は、エンティティのリビジョン番号を
運ぶシグナルです。ワークフローは、静穏期間の間に新しい変更が届かなくなるまで待ち、それから
エンティティを最新のリビジョンへ一度だけ更新します。

このパターンは、途中のリビジョンを意図的に飛ばします。最新の状態への更新に使ってください。
個々の支払いのように一つひとつが必ず実行されなければならない操作には、すべてのリクエストを
処理するフローが必要です。

## Server が提供するもの {#what-the-server-provides}

このパターンは、Server の四つの保証に依存しています。

- シグナルは受け付けられた時点で永続化され、ワークフローがアクティビティを実行している間は
  保留状態のまま残ります。次の待機がそれを受け取ります。
  [シグナル](./signals.md#acceptance-and-closure)を参照してください。
- 静穏期間の各待機は、永続的なタイマーを伴う条件待機です。シグナルとタイマーのどちらが先かは
  履歴の順序で決まり、リプレイでも同じ答えが得られます。
  [シグナル + タイマー](./signal+timer.md#which-input-wins)を参照してください。
- Signal-with-start は、エンティティのワークフローを開始するか、その開いている実行を再利用し、
  変更を一つのトランザクションで記録します。
  [Signal-with-start で変更を受け付ける](#admit-changes)を参照してください。
- Continue-as-new は、実行がまだ適用していない受信済みのシグナルを、順序を保って次の実行に
  移します。[履歴を抑える](#pending-input-and-continuation)を参照してください。

## 静穏期間を待つ {#quiet-window}

各例では、適用済みのものより新しいリビジョンを待ちます。次に、新しい `changed` シグナルが
1 分間届かなくなるまで待ち、最新のリビジョンで `entities.apply-revision` アクティビティを
実行し、50 回の更新の後に continue-as-new します。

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

シグナルハンドラーは、`AwaitCondition` が保留中のシグナルを適用するときに実行されます。
ハンドラーは、ワークフローがコンテキストに載せた値に最大のリビジョンを保持します。Go SDK
ガイドの[シグナル](../polyglot/go.md#signals)を参照してください。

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

ワークフローコードは、適用されたすべての `changed` シグナルを `$context->signals()` で
読み取ります。`continueAsNew()` は、適用済みのリビジョンと最新のリビジョンを次の実行に
渡します。タイムアウトの値については、PHP SDK ガイドの[期間](../polyglot/php.md#durations)を
参照してください。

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

`@workflow.signal` メソッドは変更を数え、最大のリビジョンを保持します。
`ctx.continue_as_new()` を返すと、それらの値で次の実行が始まります。Python SDK ガイドの
[シグナル、クエリ、更新](../polyglot/python.md#signals-queries-and-updates)を参照して
ください。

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

`ctx.signals()` は適用されたすべての `changed` シグナルの引数を返すため、述語はそれらを数えて
比較します。Rust SDK ガイドの
[条件待機の期限](../polyglot/rust.md#condition-wait-deadlines)を参照してください。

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

シグナルハンドラーは変更を数え、最大のリビジョンを保持します。`timeout` を指定した
`ctx.condition()` は、静穏期間が過ぎると `false` に解決されます。TypeScript SDK ガイドの
[シグナル](../polyglot/typescript.md#signals)を参照してください。

</TabItem>
</Tabs>

## Signal-with-start で変更を受け付ける {#admit-changes}

`refresh:customer-42` のように、エンティティごとに安定したワークフロー ID を一つ使い、各変更を
signal-with-start で送信してください。Server は、開いているワークフローがなければそれを開始し、
あれば開いている実行にシグナルを記録します。これを一つのトランザクションで行います。
リクエスト ID は `refresh:customer-42:17` のようにエンティティとリビジョンから導き出し、
再試行した送信でも変更が一度だけ記録されるようにしてください。各 SDK の呼び出しについては
[Signal-with-start](../polyglot/workflow-signals.md#signal-with-start)を参照してください。

受領は、Server が変更を記録したことを確認するものです。更新そのものは、静穏期間の後で
行われます。

## 履歴を抑える {#pending-input-and-continuation}

変更のたびに履歴が増えます。`SignalReceived` イベントと `SignalApplied` イベントが加わり、
静穏期間の各待機は、待機、タイマー、その解決を加えます。長く続く変更の集中は、静穏期間が
終わる前に履歴を増やします。代表的な集中のもとで履歴を測定し、余裕のある continue-as-new のしきい値を選んで
ください。Server は、履歴が 10,000 イベントまたは 5 MiB に達するまでに continue-as-new する
ことを推奨しています。[構造上の制限](../constraints/structural-limits.md)を参照してください。

実行が continue-as-new すると、未適用の受信済みシグナルは元の順序のまま次の実行に移ります。
例のように、適用済みのリビジョンと実行が見た最大のリビジョンを引数として渡し、次の実行が
すでに適用したリビジョンを失わないようにしてください。特定の実行 ID 宛てに送信された
シグナルは、その実行にとどまります。[新しい実行への継続](./continue-as-new.md)を参照して
ください。

## 更新を冪等にする {#idempotent-refresh}

リクエスト ID は各変更を一度だけ受け付けさせますが、Worker の障害や再試行の後には
アクティビティが複数回実行されることがあります。更新には、エンティティとリビジョンのような
独自の冪等キーを対象システム側で持たせてください。
[冪等性と決定性](../constraints/idempotent-vs-deterministic.md)を参照してください。
