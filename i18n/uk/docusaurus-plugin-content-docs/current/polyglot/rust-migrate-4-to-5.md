---
title: Перехід з Rust SDK 4 на 5
description: Оновлення часових позначок годинника відтворення, пульсів активностей і скасувань у Rust SDK 5.
---

Оновіть `durable-workflow` до основної версії 5. У коді, який працює з SDK, замініть `chrono::DateTime<chrono::Utc>` на `durable_workflow::jiff::Timestamp`. Реекспортований тип використовує ту саму версію Jiff, що й SDK.

| API | Тип у версії 5 |
| --- | --- |
| `WorkflowContext::replay_now()`, `QueryContext::replay_now()` | `Result<Timestamp>` |
| `ActivityHeartbeatCheckpoint::acknowledged_at()` | `&Timestamp` |
| `ActivityContext::last_heartbeat_at()` | `Result<Option<&Timestamp>, ActivityHeartbeatResumeUnavailable>` |
| `CancellationContext::requested_at()`, `deadline()` | `Timestamp` |
| `ScopedCancellationLineage::deadline()` | `Timestamp` |
| `ScopedCancellationContext::requested_at()`, `root_deadline()`, `deadline()` | `Timestamp` |
| `CancellationScopeDeliveryBudget::restrict(deadline)` | `Timestamp` як аргумент |
| `CancellationScopeDeliveryReceipt::authority_deadline()` | `Timestamp` |

Виклик `later.duration_since(earlier)` повертає `jiff::SignedDuration`. Для виведення в UTC із шістьма цифрами дробової частини використовуйте `format!("{timestamp:.6}")`.

SDK читає записану секунду координації як наступну секунду. `2016-12-31T23:59:60.5Z` перетворюється на `2017-01-01T00:00:00.5Z`. Моменти після `9999-12-30T22:00:00.999999999Z` виходять за допустимий діапазон.

Типове текстове подання змінюється з `2026-11-18 09:15:42.123400 UTC` на `2026-11-18T09:15:42.1234Z`. Якщо workflow форматує або серіалізує результат `replay_now()` у стійкі значення, явно задайте формат і звірте байти із записаними історіями, перш ніж замінити воркери.

Для канонічних часових позначок Server (`YYYY-MM-DDTHH:MM:SS.ffffffZ`) виклик `text.parse::<Timestamp>()` повертає той самий момент, що й SDK. Секунди координації та неканонічні форми запису можуть давати інші результати. Jiff читає `:60` як `:59` і приймає скорочені зміщення на кшталт `+05`, дробову частину з комою на кшталт `,5`, час без секунд і часові пояси в квадратних дужках. Jiff відхиляє дробову частину з понад дев’ятьма цифрами та знак мінуса Unicode U+2212 у зміщеннях. Парсер протоколу SDK приймає обидва варіанти.

Видаліть `chrono` з маніфесту, якщо ваш застосунок використовував його лише для цих API SDK.
