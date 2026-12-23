---
sidebar_position: 2
title: Regras para o código de workflow
description: O que o código de workflow pode e não pode fazer, por quê, e o que usar no lugar do relógio, de valores aleatórios, de threads e de logs comuns, em Go, PHP, Python, Rust e TypeScript.
tags:
  - determinism
  - replay
  - logging
keywords:
  - workflow determinístico
  - restrições de workflow
  - relógio seguro para replay
  - logs de workflow
---

import Tabs from '@theme/Tabs';
import TabItem from '@theme/TabItem';

# Regras para o código de workflow {#workflow-constraints}

Um workflow sobrevive a uma queda porque o worker consegue reconstruí-lo. O
worker roda sua função de workflow de novo desde o início e entrega a ela o
resultado registrado de cada etapa já concluída. Para isso, a função precisa
seguir sempre as mesmas etapas, na mesma ordem. Ela precisa ser
**determinística**.

As atividades seguem outra regra. Elas não rodam de novo quando um workflow é
reconstruído, mas depois de uma falha uma atividade pode rodar uma segunda vez.
Por isso, elas precisam ser [seguras para repetir](./execution-guarantees.md).

| | Código de workflow | Código de atividade |
| --- | --- | --- |
| Rede, arquivos, bancos de dados | Não | Sim |
| Relógio, valores aleatórios, novos IDs | Só pelo SDK | Sim |
| Esperar | Só com os temporizadores do SDK | Sim, dentro dos limites de tempo da atividade |
| Threads, goroutines, tarefas sem await | Não, use as chamadas paralelas do SDK | Sim |
| Estado global que muda, variáveis de ambiente | Não | Sim |
| Logs | Pelo logger do SDK | Sim |

## O que usar no lugar {#replacements}

<Tabs groupId="sdk-language">
<TabItem value="go" label="Go" default>

| Em vez de | Use |
| --- | --- |
| `time.Now()` | `ctx.Now()` |
| `time.Sleep`, `time.After` | `workflow.Sleep` |
| `math/rand`, um novo UUID | `workflow.RandomInt64`, `workflow.RandomUUID`, `workflow.SideEffect` |
| Goroutines, canais, `select` | `workflow.Parallel`, `workflow.All`, `workflow.Select` |
| Percorrer um map para agendar trabalho | Chaves ordenadas |

O [analisador `workflowcheck`](../polyglot/go.md#workflowcheck) encontra em
funções de workflow leituras do relógio, valores aleatórios, iteração sobre
maps, goroutines, canais e E/S comum.

</TabItem>
<TabItem value="php" label="PHP">

| Em vez de | Use |
| --- | --- |
| `time()`, `new DateTimeImmutable()` | `$context->replayNow()` |
| `sleep()`, `usleep()` | `$context->sleep()` |
| `random_int()`, `uniqid()` | `$context->sideEffect()` |
| Chamadas diretas a HTTP, banco de dados ou cache | `$context->activity()` |
| Chamadas duráveis concorrentes | `$context->all()`, `$context->select()` |

`replayNow()` lança `ReplayClockUnavailable` quando o SDK não consegue comprovar
o horário; consulte [Horário do workflow seguro para
replay](https://php.durable-workflow.com/build/workflows-activities/#read-replay-safe-workflow-time).

</TabItem>
<TabItem value="python" label="Python">

| Em vez de | Use |
| --- | --- |
| `datetime.now()`, `time.time()` | `ctx.replay_now()`; `ctx.now()` é o horário fixo de início da execução |
| `time.sleep()`, `asyncio.sleep()` | `yield ctx.start_timer()` |
| `random.random()`, `uuid.uuid4()` | `ctx.random()`, `ctx.uuid4()`, `ctx.uuid7()` |
| Chamadas diretas a HTTP, arquivos ou banco de dados | `yield ctx.schedule_activity()` |
| Threads ou tarefas | `ctx.parallel()`, `ctx.select()`, ou um yield com uma lista de comandos |

Consulte as [Regras de determinismo](../polyglot/python.md#replay-safe-code).

</TabItem>
<TabItem value="rust" label="Rust">

| Em vez de | Use |
| --- | --- |
| `SystemTime::now()` | `ctx.replay_now()` |
| `tokio::time::sleep` | `ctx.sleep()`, `ctx.start_timer()` |
| `thread_rng`, um novo UUID | `ctx.uuid_v4()`, `ctx.side_effect()` |
| `tokio::select!`, `tokio::spawn` | `ctx.select()`, `ctx.parallel()` |
| Percorrer um `HashMap` para agendar trabalho | Um `BTreeMap` ou chaves ordenadas |

Consulte as [Regras de determinismo do
Rust](../polyglot/rust.md#rust-determinism-rules).

</TabItem>
<TabItem value="typescript" label="TypeScript">

| Em vez de | Use |
| --- | --- |
| `Date.now()`, `new Date()` | Não disponível: o SDK de TypeScript não tem um relógio seguro para replay. Passe o horário como entrada ou registre-o com `ctx.sideEffect()`. |
| `setTimeout` | `ctx.sleep()`, `ctx.condition()` |
| `Math.random()`, `crypto.randomUUID()` | `ctx.sideEffect()` |
| `Promise.all()`, `Promise.race()` sobre chamadas duráveis | `ctx.all()`, `ctx.race()`, `ctx.any()`, `ctx.allSettled()` |

O worker recusa com `ungrouped_concurrent_await` uma tarefa que espera duas ou
mais chamadas duráveis por meio de `Promise.all()` ou `Promise.race()`. O código
de workflow roda sem sandbox; consulte [Definir workflows e
atividades](../polyglot/typescript.md#define).

</TabItem>
</Tabs>

O que o workflow precisa saber, passe como entrada ou leia em uma atividade.
Quando mudar as etapas de um workflow que tem execuções abertas, consulte
[Alterar um workflow com execuções abertas](../features/versioning.md).

Um worker que não consegue conciliar o código com o histórico não adivinha. A
execução para e continua aberta até você [implantar um código
compatível](../features/versioning.md#blocked-run). Os [testes de
replay](../testing.md) encontram esse tipo de código antes que você o implante.

## Logs {#workflow-logging}

Uma chamada de log comum grava sua linha de novo sempre que o workflow é
reconstruído. O logger do SDK a grava só na primeira vez:

| SDK | Logger ciente do replay |
| --- | --- |
| Go | `ctx.Logger()` devolve o `*slog.Logger` do worker com a identidade da execução e da tarefa, e descarta registros durante o replay. Consulte [Métricas e logs](https://go.durable-workflow.com/sdk/metrics/#Recorder). |
| PHP | `$context->logger()` grava pelo logger PSR-3 do worker, com a identidade da execução, depois que o Server aceita a tarefa de workflow. Consulte [Logging de workflow ciente do replay](https://php.durable-workflow.com/build/workflows-activities/#log-from-workflow-code). |
| Python | `ctx.logger` fica em silêncio durante o replay e não acrescenta a identidade da execução. Consulte [Logging ciente de replay](https://python.durable-workflow.com/guides/observing/#log-from-a-workflow). |
| Rust | `ctx.logger()` grava no subscriber `tracing` da aplicação com a identidade da execução. Consulte [Logging de workflow consciente de replay](https://rust.durable-workflow.com/durable_workflow/guide/observing/index.html#log-from-a-workflow). |
| TypeScript | `ctx.logger` grava no `logger` do worker com a identidade da execução, e descarta registros durante o replay. Consulte [Identidade e logs do workflow](../polyglot/typescript.md#identity-and-logging). |

Mesmo assim, uma linha pode faltar ou aparecer duas vezes quando um worker cai.
Se algo precisa acontecer exatamente quando o workflow chega àquele ponto,
coloque-o em uma atividade.
