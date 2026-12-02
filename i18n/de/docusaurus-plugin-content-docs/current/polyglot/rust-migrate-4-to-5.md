---
title: Von Rust SDK 4 auf 5 umsteigen
description: So stellen Sie Zeitstempel für Replay-Uhr, Aktivitäts-Heartbeats und Abbrüche auf Rust SDK 5 um.
---

Aktualisieren Sie `durable-workflow` auf Hauptversion 5. Ersetzen Sie an der SDK-Schnittstelle `chrono::DateTime<chrono::Utc>` durch `durable_workflow::jiff::Timestamp`. Mit diesem Re-Export verwenden Sie dieselbe Jiff-Version wie das SDK.

| API | Typ in Version 5 |
| --- | --- |
| `WorkflowContext::replay_now()`, `QueryContext::replay_now()` | `Result<Timestamp>` |
| `ActivityHeartbeatCheckpoint::acknowledged_at()` | `&Timestamp` |
| `ActivityContext::last_heartbeat_at()` | `Result<Option<&Timestamp>, ActivityHeartbeatResumeUnavailable>` |
| `CancellationContext::requested_at()`, `deadline()` | `Timestamp` |
| `ScopedCancellationLineage::deadline()` | `Timestamp` |
| `ScopedCancellationContext::requested_at()`, `root_deadline()`, `deadline()` | `Timestamp` |
| `CancellationScopeDeliveryBudget::restrict(deadline)` | `Timestamp` als Argument |
| `CancellationScopeDeliveryReceipt::authority_deadline()` | `Timestamp` |

Mit `later.duration_since(earlier)` erhalten Sie eine `jiff::SignedDuration`. Für UTC-Ausgabe mit sechs Nachkommastellen verwenden Sie `format!("{timestamp:.6}")`.

Das SDK liest eine aufgezeichnete Schaltsekunde als die folgende Sekunde. Aus `2016-12-31T23:59:60.5Z` wird `2017-01-01T00:00:00.5Z`. Zeitpunkte nach `9999-12-30T22:00:00.999999999Z` liegen außerhalb des gültigen Bereichs.

Die Standarddarstellung ändert sich von `2026-11-18 09:15:42.123400 UTC` zu `2026-11-18T09:15:42.1234Z`. Wenn der Workflow `replay_now()` für dauerhaft gespeicherte Werte formatiert oder serialisiert, wählen Sie ein ausdrückliches Format und prüfen Sie die erzeugten Bytes anhand aufgezeichneter Verläufe, bevor Sie Worker austauschen.

Bei Anwendungseingaben liest Jiffs `text.parse::<Timestamp>()` die Sekunde `:60` als `:59`. Der Parser akzeptiert außerdem kurze Zeitzonenoffsets wie `+05`, Dezimalstellen mit Komma wie `,5`, Uhrzeiten ohne Sekunden und Zeitzonenangaben in eckigen Klammern. Der SDK-Wire-Parser wendet auf Workflow-Daten eigene Zeitstempelregeln an.

Entfernen Sie `chrono` aus Ihrem Manifest, wenn Ihre Anwendung es nur für diese SDK-APIs verwendet hat.
