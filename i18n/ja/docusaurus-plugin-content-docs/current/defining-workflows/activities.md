---
sidebar_position: 2
title: アクティビティ
description: アクティビティを定義し、リトライと制限時間を指定してワークフローから呼び出し、二度実行されても安全にし、直しようのない失敗ではリトライを止める方法を、Go、PHP、Python、Rust、TypeScript で説明します。
tags:
  - activities
  - retries
  - timeouts
keywords:
  - アクティビティの定義
  - アクティビティのリトライポリシー
  - アクティビティのタイムアウト
  - 冪等性キー
  - リトライ不可のエラー
---

import Tabs from '@theme/Tabs';
import TabItem from '@theme/TabItem';

# アクティビティ {#activities}

アクティビティは、API リクエスト、データベースへの書き込み、メールの送信など、ワークフローの外にあるものに触れるステップです。Server がアクティビティをタスクキューに入れ、Worker がそれを実行し、結果が履歴に入ります。リプレイ時、ワークフローは記録済みの結果を受け取り、アクティビティは再び実行されません。

## アクティビティを定義して呼び出す {#define-and-call}

各例では `orders.charge` を定義し、`payments` キュー上で呼び出します。試行は 5 回まで、間隔は 1、2、4、8 秒、各試行の制限時間は 30 秒です。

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


</TabItem>
</Tabs>

そのキューをポーリングし、そのアクティビティを知っている Worker なら、五つの言語のどれで書かれていても実行できます。キューを省略すると、ワークフロー自身のキューが使われます。

## リトライと制限時間 {#options}

**アクティビティは成功するまで再試行されます。** 失敗すると、Server は 1 秒待ち、次は 2 秒、4 秒と、最長 100 秒まで間隔を延ばします。Worker がクラッシュしたときも同じです。Server が Worker の喪失に気付けるように、start-to-close タイムアウトを設定してください。

ワークフローに失敗が届くのは、アクティビティがあきらめたときだけです。いつあきらめるかを指定してください。

- **二度実行してはいけない場合**（メールの送信など）：試行を 1 回だけ許可し、失敗をワークフローで処理します。
- **再試行しても無駄な場合**（カードの拒否など）：[エラーをリトライ不可としてマークします](#portable-activity-failures)。
- **時間がたつと結果が役に立たなくなる場合：** 試行回数、またはアクティビティ全体の時間を制限します。

| オプション | Go | PHP | Python | Rust | TypeScript |
| --- | --- | --- | --- | --- | --- |
| タスクキュー | `TaskQueue: "payments"` | `'queue' => 'payments'` | `queue="payments"` | `.task_queue("payments")` | `taskQueue: 'payments'` |
| 試行回数（最初の試行を含む） | `RetryPolicy: &workflow.ActivityRetryPolicy{MaxAttempts: 5}` | `'retry_policy' => ['max_attempts' => 5]` | `ActivityRetryPolicy(max_attempts=5)` | `ActivityRetryPolicy::new(5)` | `retryPolicy: { maxAttempts: 5 }` |
| リトライの間隔 | `RetryPolicy` の `Backoff: []time.Duration{..}`、整数秒 | `retry_policy` の `'backoff_seconds' => [1, 2, 4]`、整数秒 | `backoff_seconds=[1, 2, 4]`（整数秒）または `ActivityRetryPolicy.exponential(..)` | `Duration` 値を渡す `.backoff_intervals([..])` または `.exponential_backoff(initial, coefficient, maximum)` | `retryPolicy` の `backoffSeconds: [1, 2, 4]`、整数秒 |
| リトライしない失敗の型 | `RetryPolicy` の `NonRetryableErrorTypes: []string{..}` | `retry_policy` の `'non_retryable_error_types' => [..]` | `non_retryable_error_types=[..]` | `.non_retryable_error_types([..])` または `.non_retryable_error_type(..)` | `retryPolicy` の `nonRetryableErrorTypes: [..]` |
| 1 回の試行の開始から終了まで | `StartToCloseTimeout: 30 * time.Second` | `'start_to_close_timeout' => 30` | `start_to_close_timeout=30` | `.start_to_close_timeout(Duration)` | `startToCloseTimeout: 30` |
| 試行が始まるまでのキューでの待ち時間 | `ScheduleToStartTimeout: time.Minute` | `'schedule_to_start_timeout' => 60` | `schedule_to_start_timeout=60` | `.schedule_to_start_timeout(Duration)` | `scheduleToStartTimeout: 60` |
| すべての試行を含むアクティビティ全体 | `ScheduleToCloseTimeout: 10 * time.Minute` | `'schedule_to_close_timeout' => 600` | `schedule_to_close_timeout=600` | `.schedule_to_close_timeout(Duration)` | `scheduleToCloseTimeout: 600` |
| ハートビートの最長間隔 | `HeartbeatTimeout: 15 * time.Second` | `'heartbeat_timeout' => 15` | `heartbeat_timeout=15` | `.heartbeat_timeout(Duration)` | `heartbeatTimeout: 15` |

- **単位：** Server は整数秒で数えます。Go と TypeScript は端数を拒否し、ほかの SDK は切り上げます。
- **間隔の数がリトライ回数より少ない場合：** 最後の間隔が繰り返されます。
- **制限時間を設定しない場合：** 各試行の制限時間は 1 時間です。名前空間ごとに独自の値 `default_activity_start_to_close_timeout_seconds` を設定できます。
- **試行回数のないポリシー**には上限がありません。ただし Python の `ActivityRetryPolicy` では 3 回までです。
- **間隔のないポリシー**では、上に書いたとおりに待ちます。空のリストを指定すると、すぐに再試行します。
- **アクティビティは、開始時のオプションを保ち続けます。** 後からコードを変更しても変わりません。

数分かかるアクティビティは、[ハートビート](../features/heartbeats.md)を送るようにしてください。そうすれば、Server は Worker の喪失に数秒で気付きます。すべての制限時間とその組み合わせについては、[タイムアウト](../features/timeouts.md#activity-timeouts)を参照してください。

## 二度実行されても安全にする {#idempotency-and-durable-identity}

試行が作業を終えた後、報告する前に失われることがあります。その場合、次の試行が同じ作業をもう一度行います。相手のシステムには、冪等性キーとして**アクティビティ実行 ID** を渡してください。一つのアクティビティのすべての試行で同じ値です。

| SDK | アクティビティ実行 ID | 試行 ID と試行番号 | 所有するワークフローと実行 |
| --- | --- | --- | --- |
| Go | `worker.ActivityInfoFromContext(ctx)` `.ExecutionID` | `.AttemptID`、`.AttemptNumber` | `.WorkflowID`、`.RunID` |
| PHP | `$context->activityExecutionId` | `$context->activityAttemptId`、`$context->attemptNumber` | `$context->workflowId`、`$context->runId` |
| Python | `activity.context().info.activity_execution_id` | `.activity_attempt_id`、`.attempt_number` | `.workflow_id`、`.run_id` |
| Rust | `ctx.activity_execution_id()` | `ctx.activity_attempt_id`、`ctx.attempt_number` | `ctx.workflow_id()`、`ctx.run_id()` |
| TypeScript | `ctx.info.activityExecutionId` | `ctx.info.activityAttemptId`、`ctx.info.attemptNumber` | `ctx.info.workflowId`、`ctx.info.runId` |

一度だけ実行されるものと、二度実行される可能性があるものについては、[実行保証](../constraints/execution-guarantees.md)を参照してください。

## リトライを止める {#portable-activity-failures}

失敗の中には、もう一度試しても解消しないものがあります。そのような失敗には型を付け、リトライ不可の印を付けます。

<Tabs groupId="sdk-language">
<TabItem value="go" label="Go" default>

```go
return "", &dw.ApplicationError{
	Type:         "ledger.period_closed",
	Message:      "The ledger period is closed.",
	NonRetryable: true,
}
```

</TabItem>
<TabItem value="php" label="PHP">

```php
use DurableWorkflow\Exception\ActivityFailure;

throw ActivityFailure::nonRetryable('ledger.period_closed', 'The ledger period is closed.');
```

</TabItem>
<TabItem value="python" label="Python">

```python
from durable_workflow import ActivityFailure

raise ActivityFailure("ledger.period_closed", "The ledger period is closed.", non_retryable=True)
```

</TabItem>
<TabItem value="rust" label="Rust">

```rust
use durable_workflow::ActivityError;

return Err(ActivityError::new("ledger.period_closed", "The ledger period is closed.")
    .non_retryable(true)
    .into());
```

</TabItem>
<TabItem value="typescript" label="TypeScript">

```ts
import { ApplicationFailure } from '@durable-workflow/sdk';

throw ApplicationFailure.nonRetryable('The ledger period is closed.', 'ledger.period_closed');
```

</TabItem>
</Tabs>

ワークフローの側で決めることもできます。上の表の「リトライしない失敗の型」の行にあるように、リトライポリシーに型を列挙します。型は完全に一致する必要があります。ワークフローでエラーを処理する方法は、[障害と復旧](../failures-and-recovery.md)にあります。

## どの種類のアクティビティを使うか {#choosing-a-primitive}

| 必要なもの | 使うもの |
| --- | --- |
| リモート呼び出し、時間のかかる作業、専用の Worker | このページで説明しているアクティビティ |
| タスクキューを使わない短い処理 | [ローカルアクティビティ](../features/local-activities.md) |
| ファイルや GPU のために同じマシンで動かす複数のアクティビティ | [Worker セッション](../features/worker-sessions.md) |
| 乱数や新しい ID だけ | [副作用](../features/side-effects.md) |
