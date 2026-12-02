---
title: Migrer du SDK Rust 4 vers la version 5
description: Mettre à jour les horodatages de l’horloge de relecture, des signaux de vie des activités et des annulations dans le SDK Rust 5.
---

Installez la version majeure 5 de `durable-workflow`. Remplacez `chrono::DateTime<chrono::Utc>` par `durable_workflow::jiff::Timestamp` dans le code qui utilise le SDK. Ce type réexporté provient de la même version de Jiff que celle utilisée par le SDK.

| API | Type dans la version 5 |
| --- | --- |
| `WorkflowContext::replay_now()`, `QueryContext::replay_now()` | `Result<Timestamp>` |
| `ActivityHeartbeatCheckpoint::acknowledged_at()` | `&Timestamp` |
| `ActivityContext::last_heartbeat_at()` | `Result<Option<&Timestamp>, ActivityHeartbeatResumeUnavailable>` |
| `CancellationContext::requested_at()`, `deadline()` | `Timestamp` |
| `ScopedCancellationLineage::deadline()` | `Timestamp` |
| `ScopedCancellationContext::requested_at()`, `root_deadline()`, `deadline()` | `Timestamp` |
| `CancellationScopeDeliveryBudget::restrict(deadline)` | `Timestamp` en argument |
| `CancellationScopeDeliveryReceipt::authority_deadline()` | `Timestamp` |

Utilisez `later.duration_since(earlier)` pour obtenir une `jiff::SignedDuration`. Utilisez `format!("{timestamp:.6}")` pour produire une chaîne en UTC avec six chiffres après la virgule.

Le SDK lit une seconde intercalaire enregistrée comme la seconde suivante. `2016-12-31T23:59:60.5Z` devient `2017-01-01T00:00:00.5Z`. Les instants postérieurs à `9999-12-30T22:00:00.999999999Z` sont hors plage.

La représentation textuelle par défaut passe de `2026-11-18 09:15:42.123400 UTC` à `2026-11-18T09:15:42.1234Z`. Si un workflow met en forme ou sérialise `replay_now()` dans des valeurs durables, choisissez un format explicite et comparez ses octets aux historiques enregistrés avant de remplacer les workers.

Pour les horodatages canoniques de Server (`YYYY-MM-DDTHH:MM:SS.ffffffZ`), `text.parse::<Timestamp>()` renvoie le même instant que le SDK. Les secondes intercalaires et les écritures non canoniques peuvent donner des résultats différents. Jiff lit `:60` comme `:59` et accepte les décalages abrégés comme `+05`, les fractions à virgule comme `,5`, les heures sans secondes et les indications de fuseau entre crochets. Jiff rejette les fractions de plus de neuf chiffres et le signe moins Unicode U+2212 dans les décalages. Le parseur du protocole du SDK accepte les deux.

Supprimez `chrono` de votre manifeste si votre application l’utilisait uniquement pour ces API du SDK.
