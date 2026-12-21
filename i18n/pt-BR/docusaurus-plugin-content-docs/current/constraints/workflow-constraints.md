---
sidebar_position: 2
description: As regras de determinismo para o código de workflow nos SDKs de Go, PHP, Python, Rust e TypeScript, os helpers seguros para replay que substituem relógios, aleatoriedade e IO, e o logging ciente de replay.
---

import Tabs from '@theme/Tabs';
import TabItem from '@theme/TabItem';

# Restrições de workflow {#workflow-constraints}

Cada tarefa de workflow entrega a um worker o histórico da execução, e o SDK
executa a função de workflow de novo desde o início, comparando cada chamada
durável que ela faz com os eventos registrados. A função de workflow precisa
fazer as mesmas chamadas duráveis, na mesma ordem, toda vez que vê o mesmo
histórico. Quando isso não acontece, o SDK não consegue corresponder o
histórico, a tarefa de workflow falha e o Server registra a falha e repete a
tarefa em vez de registrar novos comandos.

Por isso, o código de workflow não pode depender de nada que possa mudar
entre execuções do mesmo histórico:

- **O relógio.** Use o relógio seguro para replay do SDK, quando houver um,
  passe a hora como argumento ou registre-a com um
  [efeito colateral](../features/side-effects.md). Espere com temporizadores
  duráveis, nunca colocando a thread para dormir.
- **Aleatoriedade e novos IDs.** Use os helpers seguros para replay do SDK
  ou um efeito colateral.
- **IO e estado ativo.** Chamadas de rede, arquivos, bancos de dados,
  caches, variáveis de ambiente, o usuário atual e estado global mutável
  pertencem às atividades. Passe os valores de que o workflow precisa como
  argumentos ou leia-os em uma atividade.
- **Concorrência.** Execute chamadas duráveis de forma concorrente apenas
  pelos helpers de paralelismo e de seleção do SDK. Threads, goroutines e
  corridas comuns de promises terminam em uma ordem que depende do tempo.
- **Iteração sem ordem.** Ordene as chaves de um map antes de agendar
  trabalho a partir dele.
- **Mudanças de código.** Alterar as chamadas duráveis que um workflow em
  execução faz exige um [marcador de versão](../features/versioning.md).

<Tabs groupId="sdk-language">
<TabItem value="go" label="Go" default>

| Em vez de | Use |
| --- | --- |
| `time.Now()` | `ctx.Now()` |
| `time.Sleep`, `time.After` | `workflow.Sleep` |
| `math/rand`, um novo UUID | `workflow.RandomInt64`, `workflow.RandomUUID`, `workflow.SideEffect` |
| Goroutines, channels, `select` | `workflow.Parallel`, `workflow.All`, `workflow.Select` |
| Percorrer um map para agendar trabalho | Chaves ordenadas |

O [analisador `workflowcheck`](../polyglot/go.md#workflowcheck) encontra
leituras de relógio, valores aleatórios, iteração sobre maps, goroutines,
channels e IO comum em funções de workflow.

</TabItem>
<TabItem value="php" label="PHP">

| Em vez de | Use |
| --- | --- |
| `time()`, `new DateTimeImmutable()` | `$context->replayNow()` |
| `sleep()`, `usleep()` | `$context->sleep()` |
| `random_int()`, `uniqid()` | `$context->sideEffect()` |
| Chamadas diretas de HTTP, banco de dados ou cache | `$context->activity()` |
| Chamadas duráveis concorrentes | `$context->all()`, `$context->select()` |

`replayNow()` lança `ReplayClockUnavailable` quando o SDK não consegue
provar a hora; consulte [Hora de workflow segura para replay](../polyglot/php.md#replay-safe-workflow-time).

</TabItem>
<TabItem value="python" label="Python">

| Em vez de | Use |
| --- | --- |
| `datetime.now()`, `time.time()` | `ctx.replay_now()`; `ctx.now()` é o horário fixo de início da execução |
| `time.sleep()`, `asyncio.sleep()` | `yield ctx.start_timer()` |
| `random.random()`, `uuid.uuid4()` | `ctx.random()`, `ctx.uuid4()`, `ctx.uuid7()` |
| Chamadas diretas de HTTP, arquivo ou banco de dados | `yield ctx.schedule_activity()` |
| Threads ou tasks | `ctx.parallel()`, `ctx.select()` ou yield de uma lista de comandos |

Consulte [Regras de determinismo](../polyglot/python.md#determinism-rules).

</TabItem>
<TabItem value="rust" label="Rust">

| Em vez de | Use |
| --- | --- |
| `SystemTime::now()` | `ctx.replay_now()` |
| `tokio::time::sleep` | `ctx.sleep()`, `ctx.start_timer()` |
| `thread_rng`, um novo UUID | `ctx.uuid_v4()`, `ctx.side_effect()` |
| `tokio::select!`, `tokio::spawn` | `ctx.select()`, `ctx.parallel()` |
| Iterar um `HashMap` para agendar trabalho | Um `BTreeMap` ou chaves ordenadas |

Consulte [Regras de determinismo de Rust](../polyglot/rust.md#rust-determinism-rules).

</TabItem>
<TabItem value="typescript" label="TypeScript">

| Em vez de | Use |
| --- | --- |
| `Date.now()`, `new Date()` | Não fornecido: o SDK de TypeScript não tem relógio seguro para replay. Passe a hora como entrada ou registre-a com `ctx.sideEffect()`. |
| `setTimeout` | `ctx.sleep()`, `ctx.condition()` |
| `Math.random()`, `crypto.randomUUID()` | `ctx.sideEffect()` |
| `Promise.all()`, `Promise.race()` sobre chamadas duráveis | `ctx.all()`, `ctx.race()`, `ctx.any()`, `ctx.allSettled()` |

O worker recusa, com `ungrouped_concurrent_await`, uma tarefa que espera por
duas ou mais chamadas duráveis por meio de `Promise.all()` ou
`Promise.race()`. O código de workflow roda sem sandbox; consulte
[Defina workflows e atividades](../polyglot/typescript.md#define).

</TabItem>
</Tabs>

[Testes de replay](../testing.md) contra históricos registrados detectam o
que essas regras e ferramentas deixam passar.

## Logging a partir do código de workflow {#workflow-logging}

O SDK faz o replay de um workflow a partir do seu histórico em toda tarefa
de workflow, então uma chamada de log comum no código de workflow escreve de
novo a cada tarefa. Um workflow com 50 etapas registra sua primeira linha 50
vezes. Use, em vez disso, o logger ciente de replay do SDK. Ele escreve
apenas quando o código roda pela primeira vez.

| SDK | Logger ciente de replay |
| --- | --- |
| Go | `ctx.Logger()` devolve o `*slog.Logger` do worker com a identidade da execução e da tarefa, e descarta registros durante o replay. Consulte [Métricas e logging](../polyglot/go.md#metrics). |
| PHP | `$context->logger()` escreve pelo logger PSR-3 do worker, com a identidade da execução, depois que o Server aceita a tarefa de workflow. Consulte [Logging de workflow ciente de replay](../polyglot/php.md#workflow-logging). |
| Python | `ctx.logger` fica em silêncio durante o replay e não adiciona identidade da execução. Consulte [Logging ciente de replay](../polyglot/python.md#replay-aware-logging). |
| Rust | `ctx.logger()` escreve no subscriber `tracing` da aplicação com a identidade da execução. Consulte [Logging de workflow ciente de replay](../polyglot/rust.md#workflow-logging). |
| TypeScript | `ctx.logger` escreve no `logger` do worker com a identidade da execução, e descarta registros durante o replay. Consulte [Identidade e logs do workflow](../polyglot/typescript.md#identity-and-logging). |

O logging é uma observação do processo, não um efeito durável. Mantenha as
decisões do workflow independentes do estado de replay e da entrega dos
logs. Um logger ciente de replay não é um outbox exactly-once: um worker que
morre entre o Server aceitar a tarefa e a escrita perde essas linhas, e o
logger de Rust pode repetir uma mensagem de uma tentativa que nunca foi
confirmada. Coloque efeitos de negócio duráveis atrás de uma atividade.
