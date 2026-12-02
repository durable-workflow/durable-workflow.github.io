---
title: 从 Rust SDK 4 迁移到 5
description: 更新 Rust SDK 5 中的重放时钟、活动心跳和取消时间戳。
---

将 `durable-workflow` 更新到主版本 5。在使用 SDK 的代码中，将 `chrono::DateTime<chrono::Utc>` 替换为 `durable_workflow::jiff::Timestamp`。这个重新导出的类型与 SDK 使用同一版本的 Jiff。

| API | 版本 5 中的类型 |
| --- | --- |
| `WorkflowContext::replay_now()`, `QueryContext::replay_now()` | `Result<Timestamp>` |
| `ActivityHeartbeatCheckpoint::acknowledged_at()` | `&Timestamp` |
| `ActivityContext::last_heartbeat_at()` | `Option<&Timestamp>` |
| `CancellationContext::requested_at()`, `deadline()` | `Timestamp` |
| `ScopedCancellationLineage::deadline()` | `Timestamp` |
| `ScopedCancellationContext::requested_at()`, `root_deadline()`, `deadline()` | `Timestamp` |
| `CancellationScopeDeliveryBudget::restrict(deadline)` | `Timestamp` 类型的参数 |
| `CancellationScopeDeliveryReceipt::authority_deadline()` | `Timestamp` |

使用 `text.parse::<Timestamp>()` 解析 RFC 3339 字符串。`later.duration_since(earlier)` 返回 `jiff::SignedDuration`。使用 `format!("{timestamp:.6}")` 输出小数部分为六位的 UTC 字符串。

如果应用只在调用这些 SDK API 时使用 `chrono`，可以将它从清单中移除。
