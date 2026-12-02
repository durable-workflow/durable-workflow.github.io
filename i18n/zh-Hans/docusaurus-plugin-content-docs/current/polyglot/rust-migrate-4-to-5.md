---
title: 从 Rust SDK 4 迁移到 5
description: 更新 Rust SDK 5 中的重放时钟、活动心跳和取消时间戳。
---

将 `durable-workflow` 更新到主版本 5。在使用 SDK 的代码中，将 `chrono::DateTime<chrono::Utc>` 替换为 `durable_workflow::jiff::Timestamp`。这个重新导出的类型与 SDK 使用同一版本的 Jiff。

| API | 版本 5 中的类型 |
| --- | --- |
| `WorkflowContext::replay_now()`, `QueryContext::replay_now()` | `Result<Timestamp>` |
| `ActivityHeartbeatCheckpoint::acknowledged_at()` | `&Timestamp` |
| `ActivityContext::last_heartbeat_at()` | `Result<Option<&Timestamp>, ActivityHeartbeatResumeUnavailable>` |
| `CancellationContext::requested_at()`, `deadline()` | `Timestamp` |
| `ScopedCancellationLineage::deadline()` | `Timestamp` |
| `ScopedCancellationContext::requested_at()`, `root_deadline()`, `deadline()` | `Timestamp` |
| `CancellationScopeDeliveryBudget::restrict(deadline)` | `Timestamp` 类型的参数 |
| `CancellationScopeDeliveryReceipt::authority_deadline()` | `Timestamp` |

`later.duration_since(earlier)` 返回 `jiff::SignedDuration`。使用 `format!("{timestamp:.6}")` 输出小数部分为六位的 UTC 字符串。

SDK 将记录的闰秒读作下一秒。`2016-12-31T23:59:60.5Z` 会变为 `2017-01-01T00:00:00.5Z`。晚于 `9999-12-30T22:00:00.999999999Z` 的时刻超出有效范围。

默认文本格式从 `2026-11-18 09:15:42.123400 UTC` 变为 `2026-11-18T09:15:42.1234Z`。如果工作流将 `replay_now()` 的结果格式化或序列化为持久值，请显式指定格式，并在更换 Worker 前对照已记录的历史检查字节是否一致。

对于采用规范格式的 Server 时间戳（`YYYY-MM-DDTHH:MM:SS.ffffffZ`），`text.parse::<Timestamp>()` 返回与 SDK 相同的时刻。闰秒和非规范写法可能产生不同的结果。Jiff 将 `:60` 读作 `:59`，也接受 `+05` 这样的简写偏移量、`,5` 这样以逗号开头的小数部分、省略秒数的时间，以及方括号内的时区标注。Jiff 会拒绝超过九位的小数部分，以及使用 Unicode 减号 U+2212 的偏移量。SDK 的通信格式解析器接受这两种写法。

如果应用只在调用这些 SDK API 时使用 `chrono`，可以将它从清单中移除。
