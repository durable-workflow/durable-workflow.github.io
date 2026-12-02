---
title: Перехід з Rust SDK 4 на 5
description: Оновлення часових позначок годинника відтворення, пульсів активностей і скасувань у Rust SDK 5.
---

Оновіть `durable-workflow` до основної версії 5. У коді, який працює з SDK, замініть `chrono::DateTime<chrono::Utc>` на `durable_workflow::jiff::Timestamp`. Реекспортований тип використовує ту саму версію Jiff, що й SDK.

| API | Тип у версії 5 |
| --- | --- |
| `WorkflowContext::replay_now()`, `QueryContext::replay_now()` | `Result<Timestamp>` |
| `ActivityHeartbeatCheckpoint::acknowledged_at()` | `&Timestamp` |
| `ActivityContext::last_heartbeat_at()` | `Option<&Timestamp>` |
| `CancellationContext::requested_at()`, `deadline()` | `Timestamp` |
| `ScopedCancellationLineage::deadline()` | `Timestamp` |
| `ScopedCancellationContext::requested_at()`, `root_deadline()`, `deadline()` | `Timestamp` |
| `CancellationScopeDeliveryBudget::restrict(deadline)` | `Timestamp` як аргумент |
| `CancellationScopeDeliveryReceipt::authority_deadline()` | `Timestamp` |

Розбирайте рядок RFC 3339 за допомогою `text.parse::<Timestamp>()`. Виклик `later.duration_since(earlier)` повертає `jiff::SignedDuration`. Для виведення в UTC із шістьма цифрами дробової частини використовуйте `format!("{timestamp:.6}")`.

Видаліть `chrono` з маніфесту, якщо ваш застосунок використовував його лише для цих API SDK.
