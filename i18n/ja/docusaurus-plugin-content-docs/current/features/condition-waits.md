---
sidebar_position: 6
title: 条件を待つ
description: 承認などの条件が満たされるまで、制限時間ありまたはなしでワークフローを待機させる方法を、Go、PHP、Python、Rust、TypeScript で説明します。
tags:
  - waits
  - signals
  - timers
  - human-in-the-loop
keywords:
  - 条件待機
  - タイムアウト付きシグナル
  - 承認のタイムアウト
  - 期限付きの待機
---

import Tabs from '@theme/Tabs';
import TabItem from '@theme/TabItem';

# 条件を待つ {#condition-waits}

ワークフローは、承認のような外部からの何かを待つことがよくあります。待機している間、コストはかかりません。Worker は占有されず、Worker や Server が再起動しても待機は続きます。

待機には条件を指定します。通常は、[シグナル](./signals.md)や[更新](./updates.md)によって変わった内容を確認する条件です。条件が真になるか、制限時間が過ぎると、ワークフローは先に進みます。どちらが起きたかは、結果でわかります。

## 承認を 24 時間待つ {#wait-with-a-time-limit}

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

`workflow.AwaitSignal` には期限がありません。`Timeout` を指定した `workflow.AwaitCondition` を使い、述語が読み取る状態をシグナルハンドラーで変更してください。期限が先に来ると、`AwaitCondition` は `false` を返します。`Timeout` は整数秒です。Go ドキュメントの[シグナル](https://go.durable-workflow.com/sdk/workflow/#AwaitSignal)を参照してください。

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

期限が先に来ると、`waitCondition()` は `false` を返します。タイムアウトには、秒数、`'24 hours'` のような期間の文字列、または `DateInterval` を指定できます。PHP ドキュメントの[期間指定](https://php.durable-workflow.com/build/workflows-activities/#durations)を参照してください。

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

期限が先に来ると、`ctx.wait_condition()` の結果は `False` になります。タイムアウトは秒単位です。Python SDK ドキュメントの[条件待機](https://python.durable-workflow.com/guides/workflows/#the-time)を参照してください。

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
            Some(arguments) => {
                let approved_by = arguments[0].as_str().unwrap_or_default();
                Ok(json!(format!("{order_id} approved by {approved_by}")))
            }
            None => Ok(json!(format!("{order_id} timed out"))),
        }
    });
    worker.declare_workflow_signals("orders.approval", &["approve"])
}
```

期限が先に来ると、`next_signal(...).timeout(...)` は `None` を返します。述語を使う場合、`wait_condition!(ctx, "key", timeout: ..., predicate)` は `ConditionWaitResult::TimedOut` を返します。Rust ドキュメントの[条件待機の期限](https://rust.durable-workflow.com/durable_workflow/struct.WorkflowContext.html#method.wait_condition)を参照してください。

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

期限が先に来ると、`timeout` を指定した `ctx.waitForSignal()` は `null` に、`ctx.condition(key, predicate, { timeout })` は `false` に解決されます。どちらのタイムアウトも整数秒です。TypeScript API リファレンスの[`ctx.condition()`](https://typescript.durable-workflow.com/api/sdk/workflow/WorkflowContext/#condition)を参照してください。

</TabItem>
</Tabs>

制限時間を省略すると、条件が満たされるまでいつまでも待ちます。制限時間は整数秒です。

## 両方が起きたときにどちらが優先されるか {#which-input-wins}

履歴に先に記録されたほうが有効です。

- 制限時間より前に Server に届いたシグナルや更新は、その時点で Worker が動いていなくても優先されます。その場合、待機は制限時間を過ぎても、Worker が復帰するまで開いたままになります。これは Server 3.75.1 以降の動作です。
- 後から届いたシグナルは結果を変えません。それでも Server は記録し、ワークフローは後の待機で読み取れます。

シグナルが届いても条件が真にならなければ、制限時間は延長されません。

## 条件のルール {#predicate-rules}

- ワークフロー自身の状態だけを読み取ります。入力、シグナル、更新、ステップの結果がこれにあたります。
- 条件の中でステップを開始しないでください。時計、乱数、ワークフローの外にあるものも読み取らないでください。
- 待機ごとに、`order-approved` のような固有のキーを付けます。条件の意味を変えるときは、`patched()` の後ろで新しいキーを使います。[実行が開いている間にワークフローを変更する](./versioning.md)を参照してください。

## ほかのものを待つ {#choose-a-wait}

| 待つもの | 使うもの |
| --- | --- |
| 内容を問わず一つのシグナル | [シグナル](./signals.md) |
| 一定の時間 | [タイマー](./timers.md) |
| アクティビティやタイマーなど、複数のステップのうち最初に終わるもの | [最初に終わったものを待つ](./concurrency.md#selection) |
| 何度も問い合わせる必要があるもの | [外部システムへの問い合わせ](../polyglot/polling-patterns.md) |

履歴では、待機はタイマーを伴う `ConditionWaitOpened` として現れ、その後に `ConditionWaitSatisfied`、または `TimerFired` と `ConditionWaitTimedOut` が続きます。
