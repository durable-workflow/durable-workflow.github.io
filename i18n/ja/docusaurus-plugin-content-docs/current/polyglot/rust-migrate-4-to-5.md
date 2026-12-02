---
title: Rust SDK 4 から 5 への移行
description: Rust SDK 5 でリプレイクロック、アクティビティのハートビート、キャンセルのタイムスタンプを更新します。
---

`durable-workflow` をメジャーバージョン 5 に更新します。SDK とやり取りするコードでは、`chrono::DateTime<chrono::Utc>` を `durable_workflow::jiff::Timestamp` に置き換えます。この再エクスポートを使うと、SDK と同じバージョンの Jiff を利用できます。

| API | バージョン 5 の型 |
| --- | --- |
| `WorkflowContext::replay_now()`, `QueryContext::replay_now()` | `Result<Timestamp>` |
| `ActivityHeartbeatCheckpoint::acknowledged_at()` | `&Timestamp` |
| `ActivityContext::last_heartbeat_at()` | `Option<&Timestamp>` |
| `CancellationContext::requested_at()`, `deadline()` | `Timestamp` |
| `ScopedCancellationLineage::deadline()` | `Timestamp` |
| `ScopedCancellationContext::requested_at()`, `root_deadline()`, `deadline()` | `Timestamp` |
| `CancellationScopeDeliveryBudget::restrict(deadline)` | `Timestamp` 型の引数 |
| `CancellationScopeDeliveryReceipt::authority_deadline()` | `Timestamp` |

RFC 3339 形式の文字列は `text.parse::<Timestamp>()` で解析します。`later.duration_since(earlier)` は `jiff::SignedDuration` を返します。小数部が 6 桁の UTC 文字列を出力するには `format!("{timestamp:.6}")` を使います。

アプリケーションで `chrono` をこれらの SDK API にだけ使っていた場合は、マニフェストから削除できます。
