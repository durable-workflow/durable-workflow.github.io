---
title: Migrar do SDK Rust 4 para o 5
description: Atualize os timestamps do relógio de replay, dos heartbeats de atividade e dos cancelamentos no SDK Rust 5.
---

Atualize `durable-workflow` para a versão principal 5. No código que usa o SDK, substitua `chrono::DateTime<chrono::Utc>` por `durable_workflow::jiff::Timestamp`. O tipo reexportado usa a mesma versão do Jiff que o SDK.

| API | Tipo na versão 5 |
| --- | --- |
| `WorkflowContext::replay_now()`, `QueryContext::replay_now()` | `Result<Timestamp>` |
| `ActivityHeartbeatCheckpoint::acknowledged_at()` | `&Timestamp` |
| `ActivityContext::last_heartbeat_at()` | `Option<&Timestamp>` |
| `CancellationContext::requested_at()`, `deadline()` | `Timestamp` |
| `ScopedCancellationLineage::deadline()` | `Timestamp` |
| `ScopedCancellationContext::requested_at()`, `root_deadline()`, `deadline()` | `Timestamp` |
| `CancellationScopeDeliveryBudget::restrict(deadline)` | `Timestamp` como argumento |
| `CancellationScopeDeliveryReceipt::authority_deadline()` | `Timestamp` |

Interprete uma string RFC 3339 com `text.parse::<Timestamp>()`. Use `later.duration_since(earlier)` para obter um `jiff::SignedDuration`. Use `format!("{timestamp:.6}")` para gerar uma string em UTC com seis casas decimais.

Remova `chrono` do manifesto se a sua aplicação só o usava para essas APIs do SDK.
