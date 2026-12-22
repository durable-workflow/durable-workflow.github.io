---
sidebar_position: 2
title: アクティビティ
description: 副作用を扱うアクティビティを定義し、リトライ、タイムアウト、タスクキューのルーティングを指定してワークフローコードから呼び出し、その永続的な識別子を冪等性に使います。
tags:
  - authoring
  - activities
  - retries
keywords:
  - 永続ワークフローのアクティビティ
  - アクティビティオプション
  - アクティビティ実行 ID
---

import Tabs from '@theme/Tabs';
import TabItem from '@theme/TabItem';

# アクティビティ {#activities}

アクティビティは、API リクエスト、データベースへの書き込み、メールの送信など、副作用を
伴う作業の単位です。アクティビティはワークフローと同じく自分の Worker で実行されますが、
リプレイされません。Server はアクティビティをスケジュールし、リトライし、期限を強制し、
その結果をワークフローの履歴に記録します。

:::note 永続実行の契約
通常のアクティビティは、タスクキュー上のタスクであり、その型を登録している Worker なら
どれでも取得できます。[ローカルアクティビティ](/docs/features/local-activities)は、
ワークフロータスクの間にワークフロー Worker の中で短いアクティビティを実行し、それでも
アクティビティの履歴を記録します。[Worker セッション](/docs/features/worker-sessions)は、
複数のアクティビティ呼び出しを一つの Worker にとどめます。[スティッキー実行](/docs/features/sticky-execution)は
リプレイの最適化であり、正しさの契約ではありません。正確な契約については
[アクティビティ実行モデル](/docs/features/activity-execution-model)を参照してください。
:::

## Server が記録するもの {#what-the-server-records}

ワークフローコードがアクティビティを呼び出すと、Worker は `schedule_activity` コマンドを
返します。続いて Server は次のことを行います。

- `ActivityScheduled` イベントを記録し、安定した `activity_execution_id` を持つ
  **アクティビティ実行**を作成します。
- アクティビティタスクを、コマンドの `queue` に置きます。呼び出しがキューを指定して
  いない場合は、ワークフローのタスクキューに置きます。
- Worker がタスクを取得するたびに、独自の `activity_attempt_id` を持つ**試行**を一つ
  作成し、その試行をその Worker にリースします。
- リトライポリシーとタイムアウトをコマンドとともに記録し、失敗した試行をその記録済みの
  ポリシーに従ってリトライし、期限を過ぎた試行を失敗させます。
- `ActivityCompleted` または `ActivityFailed` を一度だけ記録し、新しいワークフロータスクで
  ワークフローを起こします。

Native Server 3.35.0 以降では、start-to-close、schedule-to-close、ハートビートの
いずれのタイムアウトも設定していないアクティビティに
[1 時間の既定の期限](../polyglot/activity-options.md#default-remote-activity-deadline)が
適用されます。Server は、リースの期限切れなどですでに終了した試行からの遅れた完了を
拒否します。

## アクティビティを定義して呼び出す {#define-and-call}

各例では `orders.charge` を定義し、ワークフローから `payments` キュー上で呼び出します。
試行回数は 5 回、リトライの間隔は 1、2、4、8 秒、試行ごとの制限は 30 秒です。

<Tabs groupId="sdk-language">
<TabItem value="go" label="Go" default>

```go
package orders

import (
	"context"
	"time"

	dw "go.durable-workflow.com/sdk"
	"go.durable-workflow.com/sdk/worker"
	"go.durable-workflow.com/sdk/workflow"
)

type ChargeInput struct {
	OrderID string
	Amount  int64
}

var Charge = dw.Activity[ChargeInput, string]("orders.charge")

func charge(ctx context.Context, input ChargeInput) (string, error) {
	worker.ActivityLogger(ctx).Info("charging", "order", input.OrderID)
	return "receipt-" + input.OrderID, nil
}

func chargeOrder(ctx workflow.Context, input ChargeInput) (string, error) {
	return workflow.CallActivityWithOptions(ctx, Charge, input, workflow.ActivityOptions{
		TaskQueue:           "payments",
		StartToCloseTimeout: 30 * time.Second,
		RetryPolicy: &workflow.ActivityRetryPolicy{
			MaxAttempts: 5,
			Backoff:     []time.Duration{1 * time.Second, 2 * time.Second, 4 * time.Second, 8 * time.Second},
		},
	})
}
```

関数は `worker.RegisterActivity(&registry, Charge, charge)` で登録します。
Go SDK ガイドの[アクティビティ](../polyglot/go.md#activities)を参照してください。

</TabItem>
<TabItem value="php" label="PHP">

```php
<?php

use DurableWorkflow\Attribute\Activity;
use DurableWorkflow\Attribute\Workflow;
use DurableWorkflow\Worker\ActivityContext;
use DurableWorkflow\Worker\WorkflowContext;

final class PaymentActivities
{
    #[Activity('orders.charge')]
    public function charge(ActivityContext $context, string $orderId, int $amount): string
    {
        return "receipt-{$orderId}";
    }
}

final class ChargeOrderWorkflow
{
    #[Workflow('orders.charge-order')]
    public function run(WorkflowContext $context, string $orderId, int $amount): string
    {
        return $context->activity('orders.charge', [$orderId, $amount], [
            'queue' => 'payments',
            'start_to_close_timeout' => 30,
            'retry_policy' => [
                'max_attempts' => 5,
                'backoff_seconds' => [1, 2, 4, 8],
            ],
        ]);
    }
}
```

PHP SDK ガイドの[アクティビティのリトライコンテキストと所有する実行](../polyglot/php.md#activity-retry-context)を
参照してください。

</TabItem>
<TabItem value="python" label="Python">

```python
from durable_workflow import ActivityRetryPolicy, activity, workflow


@activity.defn(name="orders.charge")
async def charge(order_id: str, amount: int) -> str:
    return f"receipt-{order_id}"


@workflow.defn(name="orders.charge-order")
class ChargeOrderWorkflow:
    def run(self, ctx, order_id, amount):
        return (yield ctx.schedule_activity(
            "orders.charge",
            [order_id, amount],
            queue="payments",
            start_to_close_timeout=30,
            retry_policy=ActivityRetryPolicy(max_attempts=5, backoff_seconds=[1, 2, 4, 8]),
        ))
```

Python SDK ガイドの[アクティビティの定義](../polyglot/python.md#defining-activities)を
参照してください。

</TabItem>
<TabItem value="rust" label="Rust">

```rust
use std::time::Duration;

use durable_workflow::{ActivityOptions, ActivityRetryPolicy, Worker};

pub fn register(worker: &mut Worker) {
    worker.register_typed_activity_args(
        "orders.charge",
        |_ctx, (order_id, _amount): (String, u64)| async move {
            Ok(format!("receipt-{order_id}"))
        },
    );

    worker.register_workflow("orders.charge-order", |ctx, input| async move {
        ctx.activity_with_options(
            "orders.charge",
            ActivityOptions::new()
                .task_queue("payments")
                .start_to_close_timeout(Duration::from_secs(30))
                .retry_policy(
                    ActivityRetryPolicy::new(5).backoff_intervals([1, 2, 4, 8].map(Duration::from_secs)),
                ),
            input,
        )
        .await
    });
}
```

Rust SDK ガイドの[位置引数によるアクティビティ引数](../polyglot/rust.md#positional-activity-arguments)と
[アクティビティのリトライバックオフ](../polyglot/rust.md#activity-retry-backoff)を参照してください。

</TabItem>
<TabItem value="typescript" label="TypeScript">

```ts title="charge.ts"
import { implementActivity } from '@durable-workflow/sdk/worker';
import { defineActivity, defineWorkflow, withActivityOptions } from '@durable-workflow/sdk/workflow';

export const charge = defineActivity<[orderId: string, amount: number], string>('orders.charge');

export const chargeActivity = implementActivity(charge, async (_ctx, orderId, _amount) => `receipt-${orderId}`);

export const chargeOrder = defineWorkflow('orders.charge-order', async (ctx, orderId: string, amount: number) => {
  return ctx.activity(
    withActivityOptions(charge, {
      taskQueue: 'payments',
      startToCloseTimeout: 30,
      retryPolicy: { maxAttempts: 5, backoffSeconds: [1, 2, 4, 8] },
    }),
    orderId,
    amount,
  );
});
```

オプションは `defineActivity(name, options)` で参照に一度だけ設定することもできます。
TypeScript SDK ガイドの[アクティビティ](../polyglot/typescript.md#activities)を参照してください。

</TabItem>
</Tabs>

[SDK ごとのアクティビティオプション](../polyglot/activity-options.md)には、すべての
オプション、その単位、設定される Server のフィールドの対応がまとめられています。

## 冪等性と永続的な識別子 {#idempotency-and-durable-identity}

同じ論理的なアクティビティが複数回実行されることがあります。試行が失敗するか、タイムアウトするか、
Worker を失うと、Server は[リトライポリシー](../polyglot/activity-options.md#default-attempts)が許す
場合に次の試行を開始します。ポリシーがなければ試行は 1 回ですが、その 1 回も、作業を終えた後、
報告する前に失われることがあります。そのため、作用は繰り返しても安全でなければなりません。
各試行は、Server が割り当てた識別子を持っています。

- **アクティビティ実行 ID** は、すべてのリトライにわたって一つの論理的なアクティビティを
  示します。リモートシステムに対する冪等キーとして使います。
- **試行 ID** は、一回の試行を示します。リモートシステムが試行を区別する必要がある場合に
  だけ使います。
- **試行番号**は、1 から始まる試行の回数です。

| SDK | 実行 ID | 試行 ID と試行番号 | 所有するワークフローと実行 |
| --- | --- | --- | --- |
| Go | `worker.ActivityInfoFromContext(ctx)` `.ExecutionID` | `.AttemptID`、`.AttemptNumber` | `.WorkflowID`、`.RunID` |
| PHP | `$context->activityExecutionId` | `$context->activityAttemptId`、`$context->attemptNumber` | `$context->workflowId`、`$context->runId` |
| Python | `activity.context().info.activity_execution_id` | `.activity_attempt_id`、`.attempt_number` | `.workflow_id`、`.run_id` |
| Rust | `ctx.activity_execution_id()` | `ctx.activity_attempt_id`、`ctx.attempt_number` | `ctx.workflow_id()`、`ctx.run_id()` |
| TypeScript | `ctx.info.activityExecutionId` | `ctx.info.activityAttemptId`、`ctx.info.attemptNumber` | `ctx.info.workflowId`、`ctx.info.runId` |

Worker がリモートの作業を終えた後でリースを失い、遅れて報告することがあります。その場合、
その試行はすでに終了しているため Server は遅れた報告を拒否しますが、
リモートでの作用はすでに起きている可能性があります。
[実行保証と冪等性](/docs/constraints/execution-guarantees)、
[ハートビート](/docs/features/heartbeats)、
[障害と復旧](/docs/failures-and-recovery)を参照してください。

## ローカルアクティビティと副作用 {#local-activities-and-side-effects}

[ローカルアクティビティ](/docs/features/local-activities)は、ワークフロータスクの間に
ワークフロー Worker の中で、短く冪等なアクティビティを実行します。アクティビティの履歴、
リトライ、タイムアウトは記録されますが、アクティビティタスクが作成されないため、
タスクキューも schedule-to-start タイムアウトも使いません。

ランダムな ID など、アクティビティを実行せずにリプレイ安全な値を記録するには、代わりに
[副作用](/docs/features/side-effects)を使います。
