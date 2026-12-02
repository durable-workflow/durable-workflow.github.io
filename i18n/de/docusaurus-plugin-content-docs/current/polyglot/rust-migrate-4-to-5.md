---
title: Von Rust SDK 4 auf 5 umsteigen
description: So stellen Sie Zeitstempel für Replay-Uhr, Aktivitäts-Heartbeats und Abbrüche auf Rust SDK 5 um.
---

Aktualisieren Sie `durable-workflow` auf Hauptversion 5. Ersetzen Sie an der SDK-Schnittstelle `chrono::DateTime<chrono::Utc>` durch `durable_workflow::jiff::Timestamp`. Mit diesem Re-Export verwenden Sie dieselbe Jiff-Version wie das SDK.

| API | Typ in Version 5 |
| --- | --- |
| `WorkflowContext::replay_now()`, `QueryContext::replay_now()` | `Result<Timestamp>` |
| `ActivityHeartbeatCheckpoint::acknowledged_at()` | `&Timestamp` |
| `ActivityContext::last_heartbeat_at()` | `Option<&Timestamp>` |
| `CancellationContext::requested_at()`, `deadline()` | `Timestamp` |
| `ScopedCancellationLineage::deadline()` | `Timestamp` |
| `ScopedCancellationContext::requested_at()`, `root_deadline()`, `deadline()` | `Timestamp` |
| `CancellationScopeDeliveryBudget::restrict(deadline)` | `Timestamp` als Argument |
| `CancellationScopeDeliveryReceipt::authority_deadline()` | `Timestamp` |

Lesen Sie eine RFC-3339-Zeichenfolge mit `text.parse::<Timestamp>()` ein. Mit `later.duration_since(earlier)` erhalten Sie eine `jiff::SignedDuration`. Für die UTC-Ausgabe mit sechs Nachkommastellen verwenden Sie `format!("{timestamp:.6}")`.

Entfernen Sie `chrono` aus Ihrem Manifest, wenn Ihre Anwendung es nur für diese SDK-APIs verwendet hat.
