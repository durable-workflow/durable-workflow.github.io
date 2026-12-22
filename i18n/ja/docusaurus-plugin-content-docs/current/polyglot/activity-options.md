---
sidebar_position: 6
title: SDK 間のアクティビティオプション
description: Go、PHP、Python、Rust、TypeScript の各 SDK の間で、アクティビティのキュー、リトライ、タイムアウトのオプションを単位とともに対応付け、各オプションが設定する Server フィールドを示します。
tags:
  - Go
  - PHP
  - Python
  - Rust
  - TypeScript
  - activities
keywords:
  - アクティビティオプション
  - リトライポリシー
  - backoff_seconds
  - backoff_intervals
  - start_to_close_timeout
---

# SDK 間のアクティビティオプション {#activity-options-across-sdks}

ある言語で書いたワークフローから、別の言語の Worker が実行するアクティビティを呼び出せます。Go、PHP、Python、Rust、TypeScript の各 SDK では一部のアクティビティオプションの名前や単位が異なりますが、どのオプションも `schedule_activity` コマンドの同じフィールドを設定します。どの SDK から送られても、Server はそのフィールドを同じように適用します。

## 各 SDK での同じアクティビティ呼び出し {#the-same-call}

以下の呼び出しはどれも、`payments` キューで `payments.capture` を実行します。試行は 5 回までで、リトライ前に 1、2、4、8 秒待ちます。`CardDeclined` の失敗はリトライせず、1 回の試行を 30 秒、アクティビティ全体を 10 分に制限します。

```go
receipt, err := workflow.CallActivityWithOptions(ctx, CapturePayment, CaptureInput{OrderID: orderID},
	workflow.ActivityOptions{
		TaskQueue:              "payments",
		StartToCloseTimeout:    30 * time.Second,
		ScheduleToCloseTimeout: 10 * time.Minute,
		RetryPolicy: &workflow.ActivityRetryPolicy{
			MaxAttempts:            5,
			Backoff:                []time.Duration{1 * time.Second, 2 * time.Second, 4 * time.Second, 8 * time.Second},
			NonRetryableErrorTypes: []string{"CardDeclined"},
		},
	})
```

Go では、`CapturePayment` は型付きの参照
`dw.Activity[CaptureInput, string]("payments.capture")` です。

```php
$receipt = $context->activity('payments.capture', [$orderId], [
    'queue' => 'payments',
    'start_to_close_timeout' => 30,
    'schedule_to_close_timeout' => '10 minutes',
    'retry_policy' => [
        'max_attempts' => 5,
        'backoff_seconds' => [1, 2, 4, 8],
        'non_retryable_error_types' => ['CardDeclined'],
    ],
]);
```

```python
from durable_workflow import ActivityRetryPolicy

receipt = yield ctx.schedule_activity(
    "payments.capture",
    [order_id],
    queue="payments",
    start_to_close_timeout=30,
    schedule_to_close_timeout=600,
    retry_policy=ActivityRetryPolicy(
        max_attempts=5,
        backoff_seconds=[1, 2, 4, 8],
        non_retryable_error_types=["CardDeclined"],
    ),
)
```

```rust
use std::time::Duration;

use durable_workflow::{ActivityOptions, ActivityRetryPolicy};

let receipt: String = ctx
    .activity_typed_with_options(
        "payments.capture",
        ActivityOptions::new()
            .task_queue("payments")
            .start_to_close_timeout(Duration::from_secs(30))
            .schedule_to_close_timeout(Duration::from_secs(10 * 60))
            .retry_policy(
                ActivityRetryPolicy::new(5)
                    .backoff_intervals([1, 2, 4, 8].map(Duration::from_secs))
                    .non_retryable_error_type("CardDeclined"),
            ),
        order_id,
    )
    .await?;
```

```ts
import { defineActivity, defineWorkflow, withActivityOptions } from '@durable-workflow/sdk/workflow';

const capturePayment = defineActivity<[orderId: string], string>('payments.capture');

export const checkout = defineWorkflow('orders.checkout', async (ctx, orderId: string) => {
  const receipt = await ctx.activity(
    withActivityOptions(capturePayment, {
      taskQueue: 'payments',
      startToCloseTimeout: 30,
      scheduleToCloseTimeout: 600,
      retryPolicy: { maxAttempts: 5, backoffSeconds: [1, 2, 4, 8], nonRetryableErrorTypes: ['CardDeclined'] },
    }),
    orderId,
  );
  return receipt;
});
```

## オプションの対応 {#option-mapping}

Go のオプションは `workflow.ActivityOptions` のフィールドで、リトライのフィールドは `workflow.ActivityRetryPolicy` にあり、`workflow.CallActivityWithOptions` または `workflow.PrepareActivityWithOptions` に渡します。PHP のオプションは、`$context->activity()` に渡すオプション配列のキーです。Python のオプションは `ctx.schedule_activity()` のキーワード引数で、リトライのフィールドは `ActivityRetryPolicy` にあります。Rust のオプションは `ActivityOptions` と `ActivityRetryPolicy` のメソッドで、`ctx.activity_with_options` または `ctx.activity_typed_with_options` に渡します。TypeScript のオプションは `ActivityOptions` のフィールドで、リトライのフィールドは `retryPolicy` にあり、`defineActivity(name, options)` で参照に設定するか、`withActivityOptions(reference, options)` で 1 回の呼び出しに設定します。各オプションは、最後の列の [`schedule_activity` フィールド](./worker-protocol.md#command-types)を設定します。

| オプション | Go | PHP | Python | Rust | TypeScript | Server フィールド |
| --- | --- | --- | --- | --- | --- | --- |
| タスクキュー | `TaskQueue: "payments"` | `'queue' => 'payments'` | `queue="payments"` | `.task_queue("payments")` | `taskQueue: 'payments'` | `queue` |
| 試行回数 (初回を含む) | `RetryPolicy: &workflow.ActivityRetryPolicy{MaxAttempts: 5}` | `'retry_policy' => ['max_attempts' => 5]` | `ActivityRetryPolicy(max_attempts=5)` | `ActivityRetryPolicy::new(5)` | `retryPolicy: { maxAttempts: 5 }` | `retry_policy.max_attempts` |
| リトライ前の待機時間 | `RetryPolicy` 内の `Backoff: []time.Duration{..}` (整数秒) | `retry_policy` 内の `'backoff_seconds' => [1, 2, 4]` (整数秒) | `backoff_seconds=[1, 2, 4]` (整数秒)、または `ActivityRetryPolicy.exponential(..)` | `Duration` 値を渡す `.backoff_intervals([..])`、または `.exponential_backoff(initial, coefficient, maximum)` | `retryPolicy` 内の `backoffSeconds: [1, 2, 4]` (整数秒) | `retry_policy.backoff_seconds` |
| リトライしない失敗の型 | `RetryPolicy` 内の `NonRetryableErrorTypes: []string{..}` | `retry_policy` 内の `'non_retryable_error_types' => [..]` | `non_retryable_error_types=[..]` | `.non_retryable_error_types([..])` または `.non_retryable_error_type(..)` | `retryPolicy` 内の `nonRetryableErrorTypes: [..]` | `retry_policy.non_retryable_error_types` |
| 1 回の試行の開始から終了まで | `StartToCloseTimeout: 30 * time.Second` | `'start_to_close_timeout' => 30` | `start_to_close_timeout=30` | `.start_to_close_timeout(Duration)` | `startToCloseTimeout: 30` | `start_to_close_timeout` |
| 試行が始まるまでのキューでの待機 | `ScheduleToStartTimeout: time.Minute` | `'schedule_to_start_timeout' => 60` | `schedule_to_start_timeout=60` | `.schedule_to_start_timeout(Duration)` | `scheduleToStartTimeout: 60` | `schedule_to_start_timeout` |
| 全試行を通したアクティビティ全体 | `ScheduleToCloseTimeout: 10 * time.Minute` | `'schedule_to_close_timeout' => 600` | `schedule_to_close_timeout=600` | `.schedule_to_close_timeout(Duration)` | `scheduleToCloseTimeout: 600` | `schedule_to_close_timeout` |
| ハートビートの最大間隔 | `HeartbeatTimeout: 15 * time.Second` | `'heartbeat_timeout' => 15` | `heartbeat_timeout=15` | `.heartbeat_timeout(Duration)` | `heartbeatTimeout: 15` | `heartbeat_timeout` |

キューのオプション名は、Go では `TaskQueue`、PHP と Python では `queue`、Rust では `task_queue`、TypeScript では `taskQueue` です。5 つとも同じ `queue` フィールドを設定します。Go の `TaskQueue` が空の場合は、ワークフローのキューを使います。

## デフォルトの試行回数 {#default-attempts}

**リトライポリシーがなければ、アクティビティの試行は 1 回です。** ポリシーを設定しない場合、5 つの SDK はいずれもポリシーを送信せず、Server は試行を 1 回だけ許可します。

開始された試行は、アクティビティが失敗するか、タイムアウトするか、Worker を失うと、1 回使ったことになります。アクティビティが再び実行されるのは、試行回数が残っている場合だけです。残っていなければアクティビティは失敗し、ワークフローがその失敗を処理しない限り、実行も失敗します。

繰り返しても安全なアクティビティには、すべてリトライポリシーを設定してください。安全でないアクティビティでは、上限を 1 のままにして、ワークフローで失敗を処理してください。

試行回数を省略したポリシーでも、許可される試行は 1 回です。ただし Python は例外で、`ActivityRetryPolicy()` は 3 回を許可します。

[ローカルアクティビティ](../features/local-activities.md#worker-loss-and-replay)のデフォルトも同じですが、Worker が失われると、ポリシーの内容にかかわらず再び実行されることがあります。

## リモートアクティビティのデフォルト期限 {#default-remote-activity-deadline}

Native Server 3.35.0 以降では、新しくスケジュールするリモートアクティビティに start-to-close、schedule-to-close、ハートビートのいずれのタイムアウトも指定しない場合、1 時間の start-to-close タイムアウトが適用されます。schedule-to-start タイムアウトはキューでの待機時間を制限し、このデフォルト値は引き続き適用されます。このルールは単独のリモートアクティビティにも適用されます。

名前空間の作成時または更新時に、`default_activity_start_to_close_timeout_seconds` に正の整数を指定します。`null` を渡すと 3,600 秒に戻ります。サーバーはスケジュール時に有効なタイムアウトを記録し、再試行を含むすべての試行に適用します。スケジュール済みのアクティビティには、記録済みのポリシーが引き続き適用されます。

## 単位 {#units}

Server は、すべてのタイムアウトとリトライ前の待機時間を整数秒で記録します。

- **Go** のタイムアウトと `Backoff` の要素は `time.Duration` 値で、整数秒でなければなりません。SDK は小数の値を丸めずに拒否します。タイムアウトが 0 の場合、その期限は Server に任されます。`RetryPolicy` の `MaxAttempts` が 0 の場合は 1 回の試行を意味します。
- **PHP** のタイムアウトには、整数または浮動小数点数の秒、`'10 minutes'` のような文字列、`DateInterval` または `CarbonInterval` を指定できます。秒以外の期間指定には PHP SDK 3.9.0 以降が必要です。各値は整数秒に切り上げられ、アクティビティのタイムアウトは 1 秒以上でなければなりません。`backoff_seconds` には整数秒を並べます。
- **Python** のタイムアウトは整数秒で、1 秒以上でなければなりません。`backoff_seconds` には整数秒を並べます。`ActivityRetryPolicy.exponential(..)` と `initial_interval_seconds`、`maximum_interval_seconds` フィールドは小数の秒を受け付け、生成された各待機時間は整数秒に切り上げられます。
- **Rust** のタイムアウトと待機時間は `std::time::Duration` 値です。各値は整数秒に切り上げられるため、`Duration::from_millis(100)` は 1 秒になります。タイムアウトは 0 より大きくなければなりません。
- **TypeScript** のタイムアウトと `backoffSeconds` の要素は整数秒です。タイムアウトは正の整数、待機時間は 0 以上の整数でなければなりません。SDK はそれ以外の値を丸めずに `TypeError` で拒否します。

`max_attempts` は初回を含むすべての試行を数えます。リトライの回数が待機時間の数より多い場合は、最後の待機時間が繰り返されます。たとえば、`backoff_seconds` が `[1, 2]` で 5 回試行する場合、待機時間は 1、2、2、2 秒です。Server はアクティビティをスケジュールした時点でポリシーを記録し、その後ワークフローのコードが変わっても、リトライは記録済みのポリシーに従います。

## SDK 間で失敗を分類する {#portable-activity-failures}

締め済みの会計期間は業務上の失敗です。サービスモードの各アクティビティハンドラーで、同じ失敗型とメッセージを報告します。次の例では、ワーカーに再試行を停止させます。

**Go**

```go
return "", &dw.ApplicationError{
	Type:         "ledger.period_closed",
	Message:      "The ledger period is closed.",
	NonRetryable: true,
}
```

**PHP**

```php
use DurableWorkflow\Exception\ActivityFailure;

throw ActivityFailure::nonRetryable('ledger.period_closed', 'The ledger period is closed.');
```

**Python**

```python
from durable_workflow import ActivityFailure

raise ActivityFailure("ledger.period_closed", "The ledger period is closed.", non_retryable=True)
```

**Rust**

```rust
use durable_workflow::ActivityError;

return Err(ActivityError::new("ledger.period_closed", "The ledger period is closed.")
    .non_retryable(true)
    .into());
```

**TypeScript**

```ts
import { ApplicationFailure } from '@durable-workflow/sdk';

throw ApplicationFailure.nonRetryable('The ledger period is closed.', 'ledger.period_closed');
```

アクティビティは再試行を停止するフラグを立てずに、同じ型を報告することもできます。ワークフロー側で再試行を止めるには、`non_retryable_error_types` に `ledger.period_closed` を指定します。リモートとローカルのどちらのアクティビティでも、型の文字列全体を大文字と小文字を区別して照合します。履歴の終端イベント `ActivityFailed` で `exception_type` と `non_retryable` を確認できます。

インストール済みの SDK による検証で、報告された失敗型と試行が 1 回であることを確認しました。 [PHP・Rust](https://github.com/durable-workflow/.github/issues/530#issuecomment-7358919036) · [Python](https://github.com/durable-workflow/.github/issues/530#issuecomment-7357036617)

## 関連ページ {#related-pages}

- [Go SDK のアクティビティ](./go.md#activities)
- [PHP SDK の期間指定](./php.md#durations)
- [Python SDK](./python.md)
- [Rust SDK のアクティビティのリトライ待機時間](./rust.md#activity-retry-backoff)
- [TypeScript SDK のアクティビティ](./typescript.md#activities)
- [Worker プロトコルのコマンド型](./worker-protocol.md#command-types)
- [Laravel ブリッジのハンドラーを登録する](./php.md#laravel-bridge-handlers) (他の言語から呼び出されるアクティビティを PHP Worker が処理するため)
