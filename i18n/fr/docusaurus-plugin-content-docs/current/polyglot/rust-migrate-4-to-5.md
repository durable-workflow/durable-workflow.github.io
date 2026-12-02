---
title: Migrer du SDK Rust 4 vers la version 5
description: Mettre à jour les horodatages de l’horloge de relecture, des signaux de vie des activités et des annulations dans le SDK Rust 5.
---

Installez la version majeure 5 de `durable-workflow`. Remplacez `chrono::DateTime<chrono::Utc>` par `durable_workflow::jiff::Timestamp` dans le code qui utilise le SDK. Ce type réexporté provient de la même version de Jiff que celle utilisée par le SDK.

| API | Type dans la version 5 |
| --- | --- |
| `WorkflowContext::replay_now()`, `QueryContext::replay_now()` | `Result<Timestamp>` |
| `ActivityHeartbeatCheckpoint::acknowledged_at()` | `&Timestamp` |
| `ActivityContext::last_heartbeat_at()` | `Option<&Timestamp>` |
| `CancellationContext::requested_at()`, `deadline()` | `Timestamp` |
| `ScopedCancellationLineage::deadline()` | `Timestamp` |
| `ScopedCancellationContext::requested_at()`, `root_deadline()`, `deadline()` | `Timestamp` |
| `CancellationScopeDeliveryBudget::restrict(deadline)` | `Timestamp` en argument |
| `CancellationScopeDeliveryReceipt::authority_deadline()` | `Timestamp` |

Analysez une chaîne RFC 3339 avec `text.parse::<Timestamp>()`. Utilisez `later.duration_since(earlier)` pour obtenir une `jiff::SignedDuration`. Utilisez `format!("{timestamp:.6}")` pour produire une chaîne en UTC avec six chiffres après la virgule.

Supprimez `chrono` de votre manifeste si votre application l’utilisait uniquement pour ces API du SDK.
