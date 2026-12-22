---
sidebar_position: 5
title: シグナル + タイマー
description: Durable Workflow Server で期限付きでシグナルや条件を待ち、シグナルとタイマーが競合したときにどちらの入力が勝つかを、Go、PHP、Python、Rust、TypeScript で確認します。
tags:
  - signals
  - timers
  - human-in-the-loop
keywords:
  - タイムアウト付きシグナル
  - 期限付きの待機
  - 承認のタイムアウト
---

import Tabs from '@theme/Tabs';
import TabItem from '@theme/TabItem';

# シグナル + タイマー {#signal-timer}

ワークフローは、承認のような外部からの入力を待ちながらも、それが期限内に届かなければ先へ
進まなければならないことがよくあります。期限付きの待機は、入力が先に届くか、期限が先に
過ぎるかの二通りのどちらかで終わります。ワークフローコードはどちらが起きたかを示す値を
受け取り、リプレイでは常に同じ答えが得られます。

## Server が記録するもの {#what-the-server-records}

期限付きの待機は一つのワークフローコマンドであり、Server はそれを関連付けられた二つの事実
として記録します。

- 待機レコードと開始イベント。名前付きシグナルの待機なら `SignalWaitOpened`、述語の待機なら
  `ConditionWaitOpened` で、条件キーと秒単位のタイムアウトを含みます。
- 種類が `signal_timeout` または `condition_timeout` のタイマー。`TimerScheduled` イベントと
  期限時刻を持ちます。

その後、待機は一度だけ解決します。

| 結果 | 履歴 |
| --- | --- |
| 期限の前にシグナルが届くか、述語が true になる。 | `SignalApplied` または `ConditionWaitSatisfied`。Server はタイマーをキャンセルし、`TimerCancelled` を記録します。 |
| 期限が先に過ぎる。 | `TimerFired`。条件待機ではその後に `ConditionWaitTimedOut`。 |

:::caution 期限付きで待機している間は Worker を動かし続けてください

シグナルや更新が届いてから期限が過ぎるまでの間、Worker が一つも動いていないと、期限内に届いていても
ワークフローはタイムアウトの分岐に進みます。Server で修正されるまでは、Worker が停止しうる時間より
長い期限を選んでください。

:::

期限の後に届いたシグナルも、[シグナル](./signals.md#what-the-server-records-and-refuses)で
説明したとおり受け付けられて記録されます。記録された結果は変わりません。ワークフローコードは
後の待機でそれを読み取れます。

タイムアウトは秒単位の整数です。期限は永続的なタイマーの行なので、Worker の再起動や Server の
再起動の後も残ります。[タイマー](./timers.md)を参照してください。

## どの入力が勝つか {#which-input-wins}

Server は、Worker がたまたま評価したタイミングではなく、履歴内の位置によって入力を順序付け
ます。

- 待機の `TimerFired` イベントより前に記録されたシグナルは、Worker がタイマーの発火後に
  それを適用した場合でも、待機を満たせます。
- `TimerFired` より後に記録されたシグナルは、その待機を満たせません。
- 複数の入力が述語を満たしうる場合は、履歴で最初のものが勝ちます。

この順序付けには、順序付き待機の作成を有効にした Native Server 3.27.0 以降と、PHP SDK 3.29.0、
Python SDK 2.23.1、Rust SDK 4.24.0 以降のいずれかが必要です。セルフホストの Server では、
順序付き待機の作成は無効の状態で始まります。展開手順と更新のルールについては
[期限付き条件の順序付け](../polyglot/workflow-signals.md#timed-condition-order)を参照して
ください。

## 承認を 24 時間待つ {#wait-for-approval-for-24-hours}

各例では `approve` シグナルを最大 24 時間待ち、期限が先に過ぎた場合は別の結果を返します。

<Tabs groupId="sdk-language">
<TabItem value="go" label="Go" default>

```go
package orders

import (
	"errors"
	"time"

	dw "go.durable-workflow.com/sdk"
	"go.durable-workflow.com/sdk/worker"
	"go.durable-workflow.com/sdk/workflow"
)

type Order struct{ ID string }

type Approval struct{ By string }

type approvedByKey struct{}

var (
	ApproveOrder = dw.Workflow[Order, string]("orders.approval")
	Approve      = dw.Signal[Approval]("approve")
)

func Register(registry *worker.Registry) error {
	return errors.Join(
		worker.RegisterWorkflow(registry, ApproveOrder, func(ctx workflow.Context, order Order) (string, error) {
			approvedBy := new(string)
			ctx = workflow.WithValue(ctx, approvedByKey{}, approvedBy)
			approved, err := workflow.AwaitCondition(ctx, workflow.ConditionOptions{
				Key: "order-approved", Revision: "v1", Timeout: 24 * time.Hour,
			}, func() bool { return *approvedBy != "" })
			if err != nil {
				return "", err
			}
			if !approved {
				return order.ID + " timed out", nil
			}
			return order.ID + " approved by " + *approvedBy, nil
		}),
		// The handler runs inside AwaitCondition, with the workflow's values.
		worker.RegisterSignal(registry, ApproveOrder, Approve, func(ctx workflow.Context, input Approval) error {
			*ctx.Value(approvedByKey{}).(*string) = input.By
			return nil
		}),
	)
}
```

`workflow.AwaitSignal` には期限がありません。`Timeout` を指定した `workflow.AwaitCondition` を
使い、述語が読み取る状態をシグナルハンドラーで変更してください。期限が勝つと
`AwaitCondition` は `false` を返します。`Timeout` は秒単位の整数です。Go SDK ガイドの
[シグナル](../polyglot/go.md#signals)を参照してください。

</TabItem>
<TabItem value="php" label="PHP">

```php
<?php

use DurableWorkflow\Attribute\Signal;
use DurableWorkflow\Attribute\Workflow;
use DurableWorkflow\Worker\WorkflowContext;

final class OrderApprovalWorkflow
{
    #[Workflow('orders.approval')]
    public function run(WorkflowContext $context, string $orderId): string
    {
        $approved = $context->waitCondition(
            static fn (): bool => $context->signals('approve') !== [],
            key: 'order-approved',
            timeout: '24 hours',
        );
        if (!$approved) {
            return "{$orderId} timed out";
        }
        [$approvedBy] = $context->signals('approve')[0];

        return "{$orderId} approved by {$approvedBy}";
    }

    #[Signal('approve')]
    public function approve(string $approvedBy): void
    {
    }
}
```

期限が勝つと `waitCondition()` は `false` を返します。タイムアウトには秒数、`'24 hours'` の
ような期間の文字列、または `DateInterval` を指定できます。PHP SDK ガイドの
[期間](../polyglot/php.md#durations)を参照してください。

</TabItem>
<TabItem value="python" label="Python">

```python
from durable_workflow import workflow


@workflow.defn(name="orders.approval")
class OrderApproval:
    def __init__(self) -> None:
        self.approved_by: str | None = None

    @workflow.signal("approve")
    def approve(self, approved_by: str) -> None:
        self.approved_by = approved_by

    def run(self, ctx: workflow.WorkflowContext, order_id: str):
        approved = yield ctx.wait_condition(
            lambda: self.approved_by is not None, key="order-approved", timeout=24 * 3600,
        )
        if not approved:
            return f"{order_id} timed out"
        return f"{order_id} approved by {self.approved_by}"
```

期限が勝つと `ctx.wait_condition()` は `False` を返します。タイムアウトは秒単位です。
Python SDK ガイドの[条件待機の時計](../polyglot/python.md#condition-wait-clock)を参照して
ください。

</TabItem>
<TabItem value="rust" label="Rust">

```rust
use durable_workflow::{json, Worker};
use std::time::Duration;

fn register(worker: &mut Worker) -> durable_workflow::Result<()> {
    worker.register_workflow("orders.approval", |ctx, input| async move {
        let order_id = input[0].as_str().unwrap_or_default().to_owned();
        let approval = ctx
            .next_signal("approve")
            .timeout(Duration::from_secs(24 * 3600))
            .await?;
        match approval {
            Some(arguments) => Ok(json!(format!("{order_id} approved by {}", arguments[0]))),
            None => Ok(json!(format!("{order_id} timed out"))),
        }
    });
    worker.declare_workflow_signals("orders.approval", &["approve"])
}
```

期限が勝つと `next_signal(...).timeout(...)` は `None` を返します。述語の場合、
`wait_condition!(ctx, "key", timeout: ..., predicate)` は `ConditionWaitResult::TimedOut` を
返します。Rust SDK ガイドの[条件待機の期限](../polyglot/rust.md#condition-wait-deadlines)を
参照してください。

</TabItem>
<TabItem value="typescript" label="TypeScript">

```ts title="signal-timer.ts"
import { defineSignal, defineWorkflow } from '@durable-workflow/sdk/workflow';

export const approve = defineSignal<[approvedBy: string]>('approve');

export const orderApproval = defineWorkflow(
  'orders.approval',
  async (ctx, orderId: string) => {
    const approval = await ctx.waitForSignal(approve, { timeout: 24 * 60 * 60 });
    if (approval === null) {
      return `${orderId} timed out`;
    }
    return `${orderId} approved by ${approval[0]}`;
  },
  { signals: [approve] },
);
```

`timeout` を指定した `ctx.waitForSignal()` は、期限が勝つと `null` に解決されます。
`ctx.condition(key, predicate, { timeout })` は `false` に解決されます。どちらのタイムアウトも
秒単位の整数です。TypeScript SDK ガイドの[タイマー](../polyglot/typescript.md#timers)を
参照してください。

</TabItem>
</Tabs>

## 待機を選ぶ {#choose-a-wait}

| 待つ対象 | 使うもの |
| --- | --- |
| 一つの名前付きシグナル | Go はシグナルハンドラーと組み合わせた `AwaitCondition`、PHP は `signals()` に対する `waitCondition()`、Python は `wait_condition()`、Rust は `next_signal(...).timeout(...)`、TypeScript は `waitForSignal(..., { timeout })` |
| 複数のシグナルや更新が変更する状態 | 各 SDK のタイムアウト付き条件待機。[条件待機](./condition-waits.md)を参照 |
| シグナル、タイマー、アクティビティ、子ワークフローのうち最初に終わったもの | 最初の完了の選択。各 SDK で組み合わせられるものについては[機能索引](../capabilities.md)を参照 |

各条件待機には、`order-approved` のような安定したキーを付けてください。リプレイはキーを
履歴と照合するため、後のデプロイが同じステップを別の述語に再利用することはできません。
述語の意味が変わったら、キーかそのリビジョンを変えてください。
[バージョニング](./versioning.md)を参照してください。
