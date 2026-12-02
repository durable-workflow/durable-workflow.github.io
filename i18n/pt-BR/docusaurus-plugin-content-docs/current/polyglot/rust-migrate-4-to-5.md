---
title: Migrar do SDK Rust 4 para o 5
description: Atualize os timestamps do relógio de replay, dos heartbeats de atividade e dos cancelamentos no SDK Rust 5.
---

Atualize `durable-workflow` para a versão principal 5. No código que usa o SDK, substitua `chrono::DateTime<chrono::Utc>` por `durable_workflow::jiff::Timestamp`. O tipo reexportado usa a mesma versão do Jiff que o SDK.

| API | Tipo na versão 5 |
| --- | --- |
| `WorkflowContext::replay_now()`, `QueryContext::replay_now()` | `Result<Timestamp>` |
| `ActivityHeartbeatCheckpoint::acknowledged_at()` | `&Timestamp` |
| `ActivityContext::last_heartbeat_at()` | `Result<Option<&Timestamp>, ActivityHeartbeatResumeUnavailable>` |
| `CancellationContext::requested_at()`, `deadline()` | `Timestamp` |
| `ScopedCancellationLineage::deadline()` | `Timestamp` |
| `ScopedCancellationContext::requested_at()`, `root_deadline()`, `deadline()` | `Timestamp` |
| `CancellationScopeDeliveryBudget::restrict(deadline)` | `Timestamp` como argumento |
| `CancellationScopeDeliveryReceipt::authority_deadline()` | `Timestamp` |

Use `later.duration_since(earlier)` para obter um `jiff::SignedDuration`. Use `format!("{timestamp:.6}")` para gerar uma string em UTC com seis casas decimais.

O SDK lê um segundo intercalar registrado como o segundo seguinte. `2016-12-31T23:59:60.5Z` passa a ser `2017-01-01T00:00:00.5Z`. Instantes posteriores a `9999-12-30T22:00:00.999999999Z` ficam fora do intervalo.

A representação textual padrão muda de `2026-11-18 09:15:42.123400 UTC` para `2026-11-18T09:15:42.1234Z`. Se um workflow usa `replay_now()` para formatar ou serializar valores duráveis, escolha um formato explícito e confira os bytes com os históricos registrados antes de substituir os workers.

Para timestamps canônicos do Server (`YYYY-MM-DDTHH:MM:SS.ffffffZ`), `text.parse::<Timestamp>()` retorna o mesmo instante que o SDK. Segundos intercalares e formatos não canônicos podem produzir resultados diferentes. O Jiff lê `:60` como `:59` e aceita deslocamentos curtos como `+05`, frações com vírgula como `,5`, horários sem segundos e anotações de fuso entre colchetes. O Jiff rejeita frações com mais de nove dígitos e o sinal de menos Unicode U+2212 nos deslocamentos. O analisador do protocolo do SDK aceita ambos.

Remova `chrono` do manifesto se a sua aplicação só o usava para essas APIs do SDK.
