---
sidebar_position: 6
title: 条件待機
description: ワークフロー状態に対する述語が成り立つまで、任意の永続タイムアウト付きで待機する方法を Go、PHP、Python、Rust、TypeScript の SDK で説明し、Durable Workflow Server がその待機をどう記録するかを示します。
tags:
  - waits
  - signals
  - timers
keywords:
  - 条件待機
  - 条件を待つ
  - 条件待機のタイムアウト
---

import Tabs from '@theme/Tabs';
import TabItem from '@theme/TabItem';

# 条件待機 {#condition-waits}

条件待機は、ワークフロー自身の状態に対する述語が成り立つまでワークフローを一時停止します。
シグナルハンドラーと更新ハンドラーがその状態を変更し、述語が真になるか、任意のタイムアウトが
経過すると、ワークフローは処理を続けます。特定の一つのメッセージではなく、ワークフロー状態に
応じて進行が決まる場合に使います。ある名前の次のシグナルを待つには、[シグナル](./signals.md)を
参照してください。

## Server が記録するもの {#what-the-server-records}

Server が述語を実行することはありません。Worker がワークフロータスクのたびに述語を評価し、
Server は待機を記録して、Worker が再起動しても待機が存続するようにします。

- 述語が偽のとき、Worker は `open_condition_wait` コマンドを返します。このコマンドは、それぞれ
  最大 191 文字の `condition_key` と述語のフィンガープリント、および任意の `timeout_seconds` を
  運びます。Server は `ConditionWaitOpened` を記録します。
- タイムアウトは負でない整数秒でなければならず、そうでなければ Server は完了全体を拒否します。
  タイムアウトがある場合、Server は条件タイムアウト用のタイマーもスケジュールします。ゼロは
  即座に発火し、タイムアウトがなければ待機に期限はありません。
- 実行が適用したシグナルまたは更新は、開いている待機を解決し、そのタイマーをキャンセルして、
  実行に新しいワークフロータスクを与えます。Worker はそのタスクで述語を再び評価します。
  タイマーが先に発火した場合、待機はタイムアウトとして解決し、ワークフローは `false` で
  続行します。
- 起床後も述語が偽のままであれば、Worker は同じオカレンス ID で待機を再び開きますが、
  最初の期限までの残り時間だけを指定します。そのため、無関係なシグナルによって期限が延びる
  ことはありません。まだ開いているオカレンスを繰り返し開いても、新しいものは何も記録されません。

リプレイ時、Worker は各待機をキーとフィンガープリントで照合します。述語の意味が変わるたびに
フィンガープリントを変更してください。そうすれば、古い実行のリプレイは別の分岐を通るのでは
なく、新しい述語を拒否します。

## 条件を待つ {#wait-for-a-condition}

各例は `orders.approve` シグナルを最大 1 時間待ち、注文が承認されたかどうかを返します。

<Tabs groupId="sdk-language">
<TabItem value="go" label="Go" default>

```go
package approvals

import (
	"time"

	dw "go.durable-workflow.com/sdk"
	"go.durable-workflow.com/sdk/worker"
	"go.durable-workflow.com/sdk/workflow"
)

type Order struct {
	ID string
}

type Approval struct {
	By string
}

var (
	AwaitApproval = dw.Workflow[Order, string]("orders.await-approval")
	Approve       = dw.Signal[Approval]("orders.approve")
)

type approvalKey struct{}

func awaitApproval(ctx workflow.Context, order Order) (string, error) {
	approvedBy := ""
	ctx = workflow.WithValue(ctx, approvalKey{}, &approvedBy)
	approved, err := workflow.AwaitCondition(ctx, workflow.ConditionOptions{
		Key: "orders.approved", Revision: "r1", Timeout: time.Hour,
	}, func() bool { return approvedBy != "" })
	if err != nil {
		return "", err
	}
	if !approved {
		return order.ID + " timed out", nil
	}
	return order.ID + " approved by " + approvedBy, nil
}

func applyApproval(ctx workflow.Context, input Approval) error {
	*ctx.Value(approvalKey{}).(*string) = input.By
	return nil
}

func Register(registry *worker.Registry) error {
	if err := worker.RegisterWorkflow(registry, AwaitApproval, awaitApproval); err != nil {
		return err
	}
	return worker.RegisterSignal(registry, AwaitApproval, Approve, applyApproval)
}
```

`ConditionOptions` には `Key` と `Revision` が必要です。述語の意味が変わったら、リビジョンを
変更してください。タイムアウトは整数秒です。

</TabItem>
<TabItem value="php" label="PHP">

```php
<?php

use DurableWorkflow\Attribute\Signal;
use DurableWorkflow\Attribute\Workflow;
use DurableWorkflow\Worker\WorkflowContext;

final class AwaitApprovalWorkflow
{
    #[Workflow('orders.await-approval')]
    public function run(WorkflowContext $context, string $orderId): string
    {
        $approved = $context->waitCondition(
            static fn (): bool => $context->signals('orders.approve') !== [],
            key: 'orders.approved',
            timeout: '1 hour',
        );

        return $approved ? "{$orderId} approved" : "{$orderId} timed out";
    }

    #[Signal('orders.approve')]
    public function approve(): void
    {
        // Declares the signal; run() reads the recorded signals.
    }
}
```

SDK は述語のソースからフィンガープリントを作るため、クロージャーを編集するとフィンガー
プリントが変わります。

</TabItem>
<TabItem value="python" label="Python">

```python
from durable_workflow import workflow


@workflow.defn(name="orders.await-approval")
class AwaitApproval:
    def __init__(self) -> None:
        self.approved_by = None

    @workflow.signal("orders.approve")
    def approve(self, by: str) -> None:
        self.approved_by = by

    def run(self, ctx, order_id):
        approved = yield ctx.wait_condition(
            lambda: self.approved_by is not None,
            key="orders.approved",
            timeout=3600,
        )
        if not approved:
            return f"{order_id} timed out"
        return f"{order_id} approved by {self.approved_by}"
```

SDK は述語のモジュール、修飾名、ソースからフィンガープリントを作るため、lambda を編集すると
フィンガープリントが変わります。

</TabItem>
<TabItem value="rust" label="Rust">

```rust
use durable_workflow::{json, wait_condition, ConditionWaitResult, Worker};
use std::time::Duration;

pub fn register(worker: &mut Worker) -> durable_workflow::Result<()> {
    worker.register_workflow("orders.await-approval", |ctx, _input| async move {
        let signals = ctx.clone();
        let outcome = wait_condition!(
            ctx,
            "orders.approved",
            timeout: Duration::from_secs(3600),
            move || Ok(!signals.signals("orders.approve")?.is_empty()),
        )
        .await?;
        Ok(json!(match outcome {
            ConditionWaitResult::Satisfied => "approved",
            ConditionWaitResult::TimedOut => "timed out",
        }))
    });
    worker.declare_workflow_signals("orders.await-approval", &["orders.approve"])
}
```

`wait_condition!` は、呼び出し箇所のモジュールパスと述語のトークンからフィンガープリントを
作ります。モジュールを移動しても識別情報を安定させるには、`ConditionWaitOptions::new(key, identity)`
を `ctx.wait_condition()` に渡し、述語が変わったら識別情報を変更してください。

</TabItem>
<TabItem value="typescript" label="TypeScript">

```ts title="await-approval.ts"
import { defineSignal, defineWorkflow } from '@durable-workflow/sdk/workflow';

export const approve = defineSignal<[by: string]>('orders.approve');

export const awaitApproval = defineWorkflow(
  'orders.await-approval',
  async (ctx, orderId: string) => {
    let approvedBy: string | null = null;
    ctx.setSignalHandler(approve, (by) => {
      approvedBy = by;
    });
    const approved = await ctx.condition('orders.approved', () => approvedBy !== null, { timeout: 3600 });
    return approved ? `${orderId} approved by ${approvedBy}` : `${orderId} timed out`;
  },
  { signals: [approve] },
);
```

キーが識別するのは待機であり、述語のソースではありません。述語の意味が変わったら、新しい
`revision` オプションを渡してください。

</TabItem>
</Tabs>

## 述語のルール {#predicate-rules}

- 永続的な入力から得たワークフロー状態だけを読み取ってください。永続的な入力とは、引数、
  シグナル、更新、およびアクティビティと子ワークフローの結果です。
- 述語からアクティビティ、タイマー、その他の永続操作を呼び出さないでください。また、述語の中で
  時計、ランダムな値、外部の状態を読み取らないでください。
- 論理的な待機ごとに、安定した固有のキーを付けてください。二つの待機が同じキーを共有する
  こともできますが、キーを分けると履歴や Waterline が読みやすくなります。
- 条件待機はワークフローコードからのみ呼び出し、アクティビティからは決して呼び出さないで
  ください。

待機に期限がある場合は、Worker を動かし続けてください。Worker が止まっていると、期限内に届いたシグナルや更新でも、間に合わなかった扱いになることがあります。[シグナル + タイマー](./signal+timer.md)を参照してください。

タイムアウト付きの条件待機は、シグナル待機の期限付き形式です。
[シグナル + タイマー](./signal+timer.md)を参照してください。デプロイをまたいで述語を
進化させるには、[バージョニング](./versioning.md)を参照してください。
