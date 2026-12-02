---
title: Migrar del SDK de Rust 4 al 5
description: Actualiza las marcas de tiempo del reloj de reproducción, los latidos de actividad y las cancelaciones en el SDK de Rust 5.
---

Actualiza `durable-workflow` a la versión principal 5. Sustituye `chrono::DateTime<chrono::Utc>` por `durable_workflow::jiff::Timestamp` en el código que usa el SDK. El tipo reexportado usa la misma versión de Jiff que el SDK.

| API | Tipo en la versión 5 |
| --- | --- |
| `WorkflowContext::replay_now()`, `QueryContext::replay_now()` | `Result<Timestamp>` |
| `ActivityHeartbeatCheckpoint::acknowledged_at()` | `&Timestamp` |
| `ActivityContext::last_heartbeat_at()` | `Option<&Timestamp>` |
| `CancellationContext::requested_at()`, `deadline()` | `Timestamp` |
| `ScopedCancellationLineage::deadline()` | `Timestamp` |
| `ScopedCancellationContext::requested_at()`, `root_deadline()`, `deadline()` | `Timestamp` |
| `CancellationScopeDeliveryBudget::restrict(deadline)` | `Timestamp` como argumento |
| `CancellationScopeDeliveryReceipt::authority_deadline()` | `Timestamp` |

Procesa una cadena RFC 3339 con `text.parse::<Timestamp>()`. Usa `later.duration_since(earlier)` para obtener un `jiff::SignedDuration`. Usa `format!("{timestamp:.6}")` para generar una cadena en UTC con seis dígitos decimales.

Quita `chrono` del manifiesto si tu aplicación solo lo usaba para estas API del SDK.
