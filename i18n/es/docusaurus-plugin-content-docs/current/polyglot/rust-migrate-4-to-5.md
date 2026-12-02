---
title: Migrar del SDK de Rust 4 al 5
description: Actualiza las marcas de tiempo del reloj de reproducción, los latidos de actividad y las cancelaciones en el SDK de Rust 5.
---

Actualiza `durable-workflow` a la versión principal 5. Sustituye `chrono::DateTime<chrono::Utc>` por `durable_workflow::jiff::Timestamp` en el código que usa el SDK. El tipo reexportado usa la misma versión de Jiff que el SDK.

| API | Tipo en la versión 5 |
| --- | --- |
| `WorkflowContext::replay_now()`, `QueryContext::replay_now()` | `Result<Timestamp>` |
| `ActivityHeartbeatCheckpoint::acknowledged_at()` | `&Timestamp` |
| `ActivityContext::last_heartbeat_at()` | `Result<Option<&Timestamp>, ActivityHeartbeatResumeUnavailable>` |
| `CancellationContext::requested_at()`, `deadline()` | `Timestamp` |
| `ScopedCancellationLineage::deadline()` | `Timestamp` |
| `ScopedCancellationContext::requested_at()`, `root_deadline()`, `deadline()` | `Timestamp` |
| `CancellationScopeDeliveryBudget::restrict(deadline)` | `Timestamp` como argumento |
| `CancellationScopeDeliveryReceipt::authority_deadline()` | `Timestamp` |

Usa `later.duration_since(earlier)` para obtener un `jiff::SignedDuration`. Usa `format!("{timestamp:.6}")` para generar una cadena UTC con seis dígitos decimales.

El SDK interpreta un segundo intercalar registrado como el segundo siguiente. `2016-12-31T23:59:60.5Z` se convierte en `2017-01-01T00:00:00.5Z`. Los instantes posteriores a `9999-12-30T22:00:00.999999999Z` quedan fuera de rango.

La representación de texto predeterminada cambia de `2026-11-18 09:15:42.123400 UTC` a `2026-11-18T09:15:42.1234Z`. Si un workflow da formato o serializa `replay_now()` en valores duraderos, elige un formato explícito y comprueba los bytes frente a los historiales registrados antes de sustituir los workers.

Para las marcas de tiempo canónicas de Server (`YYYY-MM-DDTHH:MM:SS.ffffffZ`), `text.parse::<Timestamp>()` devuelve el mismo instante que el SDK. Los segundos intercalares y las representaciones no canónicas pueden diferir. Jiff interpreta `:60` como `:59` y admite desfases abreviados como `+05`, fracciones con coma como `,5`, horas sin segundos y anotaciones de zona horaria entre corchetes. Jiff rechaza más de nueve dígitos decimales y el signo menos Unicode U+2212 en los desfases. El analizador del protocolo del SDK acepta ambos.

Quita `chrono` del manifiesto si tu aplicación solo lo usaba para estas API del SDK.
