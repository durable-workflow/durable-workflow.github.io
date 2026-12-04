---
sidebar_position: 6
title: SDK 間のアクティビティオプション
description: PHP、Rust、Python の各 SDK の間で、アクティビティのキュー、リトライ、タイムアウトのオプションを単位とともに対応付け、各オプションが設定する Server フィールドを示します。
tags:
  - PHP
  - Rust
  - Python
  - activities
keywords:
  - アクティビティオプション
  - リトライポリシー
  - backoff_seconds
  - backoff_intervals
  - start_to_close_timeout
---

# SDK 間のアクティビティオプション {#activity-options-across-sdks}

ある言語で書いたワークフローから、別の言語の Worker が実行するアクティビティを呼び出せます。PHP、Rust、Python の各 SDK では一部のアクティビティオプションの名前や単位が異なりますが、どのオプションも `schedule_activity` コマンドの同じフィールドを設定します。どの SDK から送られても、Server はそのフィールドを同じように適用します。

## 各 SDK での同じアクティビティ呼び出し {#the-same-call}

以下の呼び出しはどれも、`payments` キューで `payments.capture` を実行します。試行は 5 回までで、リトライ前に 1、2、4、8 秒待ちます。`CardDeclined` の失敗はリトライせず、1 回の試行を 30 秒、アクティビティ全体を 10 分に制限します。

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

## オプションの対応 {#option-mapping}

PHP のオプションは、`$context->activity()` に渡すオプション配列のキーです。Rust のオプションは `ActivityOptions` と `ActivityRetryPolicy` のメソッドで、`ctx.activity_with_options` または `ctx.activity_typed_with_options` に渡します。Python のオプションは `ctx.schedule_activity()` のキーワード引数で、リトライのフィールドは `ActivityRetryPolicy` にあります。各オプションは、最後の列の [`schedule_activity` フィールド](./worker-protocol.md#command-types)を設定します。

| オプション | PHP | Rust | Python | Server フィールド |
| --- | --- | --- | --- | --- |
| タスクキュー | `'queue' => 'payments'` | `.task_queue("payments")` | `queue="payments"` | `queue` |
| 試行回数 (初回を含む) | `'retry_policy' => ['max_attempts' => 5]` | `ActivityRetryPolicy::new(5)` | `ActivityRetryPolicy(max_attempts=5)` | `retry_policy.max_attempts` |
| リトライ前の待機時間 | `retry_policy` 内の `'backoff_seconds' => [1, 2, 4]` (整数秒) | `Duration` 値を渡す `.backoff_intervals([..])`、または `.exponential_backoff(initial, coefficient, maximum)` | `backoff_seconds=[1, 2, 4]` (整数秒)、または `ActivityRetryPolicy.exponential(..)` | `retry_policy.backoff_seconds` |
| リトライしない失敗の型 | `retry_policy` 内の `'non_retryable_error_types' => [..]` | `.non_retryable_error_types([..])` または `.non_retryable_error_type(..)` | `non_retryable_error_types=[..]` | `retry_policy.non_retryable_error_types` |
| 1 回の試行の開始から終了まで | `'start_to_close_timeout' => 30` | `.start_to_close_timeout(Duration)` | `start_to_close_timeout=30` | `start_to_close_timeout` |
| 試行が始まるまでのキューでの待機 | `'schedule_to_start_timeout' => 60` | `.schedule_to_start_timeout(Duration)` | `schedule_to_start_timeout=60` | `schedule_to_start_timeout` |
| 全試行を通したアクティビティ全体 | `'schedule_to_close_timeout' => 600` | `.schedule_to_close_timeout(Duration)` | `schedule_to_close_timeout=600` | `schedule_to_close_timeout` |
| ハートビートの最大間隔 | `'heartbeat_timeout' => 15` | `.heartbeat_timeout(Duration)` | `heartbeat_timeout=15` | `heartbeat_timeout` |

キューのオプション名は、PHP と Python では `queue`、Rust では `task_queue` です。3 つとも同じ `queue` フィールドを設定します。

## リモートアクティビティのデフォルト期限 {#default-remote-activity-deadline}

Native Server 3.35.0 以降では、新しくスケジュールするリモートアクティビティに start-to-close、schedule-to-close、ハートビートのいずれのタイムアウトも指定しない場合、1 時間の start-to-close タイムアウトが適用されます。schedule-to-start タイムアウトはキューでの待機時間を制限し、このデフォルト値は引き続き適用されます。このルールは単独のリモートアクティビティにも適用されます。

名前空間の作成時または更新時に、`default_activity_start_to_close_timeout_seconds` に正の整数を指定します。`null` を渡すと 3,600 秒に戻ります。サーバーはスケジュール時に有効なタイムアウトを記録し、再試行を含むすべての試行に適用します。スケジュール済みのアクティビティには、記録済みのポリシーが引き続き適用されます。

## 単位 {#units}

Server は、すべてのタイムアウトとリトライ前の待機時間を整数秒で記録します。

- **PHP** のタイムアウトには、整数または浮動小数点数の秒、`'10 minutes'` のような文字列、`DateInterval` または `CarbonInterval` を指定できます。秒以外の期間指定には PHP SDK 3.9.0 以降が必要です。各値は整数秒に切り上げられ、アクティビティのタイムアウトは 1 秒以上でなければなりません。`backoff_seconds` には整数秒を並べます。
- **Rust** のタイムアウトと待機時間は `std::time::Duration` 値です。各値は整数秒に切り上げられるため、`Duration::from_millis(100)` は 1 秒になります。タイムアウトは 0 より大きくなければなりません。
- **Python** のタイムアウトは整数秒で、1 秒以上でなければなりません。`backoff_seconds` には整数秒を並べます。`ActivityRetryPolicy.exponential(..)` と `initial_interval_seconds`、`maximum_interval_seconds` フィールドは小数の秒を受け付け、生成された各待機時間は整数秒に切り上げられます。

`max_attempts` は初回を含むすべての試行を数えます。リトライの回数が待機時間の数より多い場合は、最後の待機時間が繰り返されます。たとえば、`backoff_seconds` が `[1, 2]` で 5 回試行する場合、待機時間は 1、2、2、2 秒です。Server はアクティビティをスケジュールした時点でポリシーを記録し、その後ワークフローのコードが変わっても、リトライは記録済みのポリシーに従います。

## SDK 間で失敗を分類する {#portable-activity-failures}

締め済みの会計期間は業務上の失敗です。サービスモードの各アクティビティハンドラーで、同じ失敗型とメッセージを報告します。次の例では、ワーカーに再試行を停止させます。

**PHP**

```php
use DurableWorkflow\Exception\ActivityFailure;

throw ActivityFailure::nonRetryable('ledger.period_closed', 'The ledger period is closed.');
```

**Rust**

```rust
use durable_workflow::ActivityError;

return Err(ActivityError::new("ledger.period_closed", "The ledger period is closed.")
    .non_retryable(true)
    .into());
```

**Python**

```python
from durable_workflow import ActivityFailure

raise ActivityFailure("ledger.period_closed", "The ledger period is closed.", non_retryable=True)
```

アクティビティは再試行を停止するフラグを立てずに、同じ型を報告することもできます。ワークフロー側で再試行を止めるには、`non_retryable_error_types` に `ledger.period_closed` を指定します。リモートとローカルのどちらのアクティビティでも、型の文字列全体を大文字と小文字を区別して照合します。履歴の終端イベント `ActivityFailed` で `exception_type` と `non_retryable` を確認できます。

インストール済みの SDK による検証で、報告された失敗型と試行が 1 回であることを確認しました。 [PHP・Rust](https://github.com/durable-workflow/.github/issues/530#issuecomment-7358919036) · [Python](https://github.com/durable-workflow/.github/issues/530#issuecomment-7357036617)

## 関連ページ {#related-pages}

- [PHP SDK の期間指定](./php.md#durations)
- [Rust SDK のアクティビティのリトライ待機時間](./rust.md#activity-retry-backoff)
- [Python SDK](./python.md)
- [Worker プロトコルのコマンド型](./worker-protocol.md#command-types)
- [Laravel ブリッジのハンドラーを登録する](./php.md#laravel-bridge-handlers) (他の言語から呼び出されるアクティビティを PHP Worker が処理するため)
