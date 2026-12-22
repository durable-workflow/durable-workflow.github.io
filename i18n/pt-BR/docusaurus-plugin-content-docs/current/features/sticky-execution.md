---
sidebar_position: 25
title: Execução sticky
description: Permita que um worker mantenha o histórico de uma execução em um cache limitado entre tarefas de workflow, com a afinidade consultiva, os modos de replay e os sufixos de histórico que o Durable Workflow Server registra, nos SDKs de Go, PHP, Python, Rust e TypeScript.
tags:
  - sticky-execution
  - replay
  - operations
keywords:
  - execução sticky
  - cache de replay sticky
  - fallback para replay a frio
  - roteamento por worker_id
  - diagnóstico do cache sticky
---

import Tabs from '@theme/Tabs';
import TabItem from '@theme/TabItem';

# Execução sticky {#sticky-execution}

A execução sticky permite que um worker mantenha o histórico de uma execução
em um cache limitado, local ao processo, depois de concluir uma tarefa de
workflow. Quando o mesmo worker reivindica a próxima tarefa da execução, o
Server envia apenas os eventos registrados desde então, e o worker faz o
replay a partir do seu cache em vez de baixar o histórico inteiro de novo.

A execução sticky economiza trabalho de transferência e de decodificação. Ela
não muda nada quanto à corretude: o progresso só é confirmado por meio do
histórico durável, e um replay a partir do histórico completo, chamado replay
a frio, é sempre válido. O código de workflow precisa dar os mesmos
resultados com um cache vazio.

## O que o Server registra {#what-the-server-records}

Um worker que conclui uma tarefa de workflow pode reivindicar a execução com
um objeto `sticky_cache` na sua conclusão. A reivindicação nomeia o worker, o
workflow, a execução e o build do worker, o TTL que o worker deseja, o último
evento de histórico que o cache mantém e as métricas de cache do worker. O
Server:

- exige o protocolo de worker `1.18` ou mais recente e, caso contrário, recusa
  a conclusão com `409 portable_worker_affinity_protocol_floor_unavailable`;
- exige que o worker tenha registrado a capacidade `sticky_execution` e a
  tenha marcado como suportada no seu manifesto de capacidades e, caso
  contrário, recusa com `409 worker_capability_not_supported`;
- exige que a reivindicação nomeie exatamente o worker que mantém a tarefa, o
  workflow e a execução da tarefa e o ID de build registrado do worker (ou a
  versão do seu SDK, quando ele não registrou nenhum ID de build) e, caso
  contrário, recusa com `409 sticky_cache_identity_mismatch`;
- recusa, com `422 sticky_history_suffix_not_supported`, uma reivindicação
  que informa um limite em cache vinda de um worker que não registrou
  `sticky_history_suffix`;
- registra o worker como o `sticky_worker_id` da execução até
  `sticky_until`, o momento da conclusão mais o TTL reivindicado. Uma
  execução que a conclusão fecha ou continua como nova não mantém afinidade;
- guarda as métricas de cache informadas pelo worker junto com o registro
  dele.

### Identidade de roteamento {#routing-identity}

A afinidade sticky é consultiva. Ela não reserva uma tarefa pronta para o seu
dono, não dá prioridade ao dono nem atrasa outros workers. As tarefas de
workflow prontas são distribuídas como de costume, por prioridade,
disponibilidade e equidade, e as verificações habituais de compatibilidade,
tipo de workflow, fila, capacidade e lease continuam valendo. Qualquer
worker elegível pode reivindicar a próxima tarefa, inclusive enquanto a
afinidade do dono está ativa e quando o dono não tem slots de workflow
livres. Aumentar o TTL não cria uma reserva mais longa.

Quando um worker reivindica uma tarefa de workflow, o Server registra o
replay que ele deve esperar no `sticky_replay_mode` da tarefa:

| Modo de replay | Quando |
| --- | --- |
| `sticky_hit_expected` | O dono sticky da execução reivindicou a tarefa antes de `sticky_until`. |
| `forced_cold_replay` | A execução tem um dono, mas outro worker reivindicou a tarefa, ou a afinidade expirou. |
| `cold_replay` | A execução não tem dono sticky. |

Um `forced_cold_replay` não é uma falha. Significa que a otimização não se
aplicou àquela tarefa, o que é normal durante deploys, escalonamento e
reinicializações de workers.

### Sufixos de histórico {#history-suffixes}

Um worker que registra tanto `sticky_execution` quanto
`sticky_history_suffix` informa, a cada conclusão, o último evento de
histórico que seu cache mantém. Quando esse worker reivindica a próxima
tarefa da execução como `sticky_hit_expected`, o Server envia apenas os
eventos posteriores a esse limite, com `history_after_sequence` e
`history_last_sequence` na tarefa. Em qualquer outra reivindicação, ele envia
o histórico completo desde o início. Um worker cujo cache não termina
exatamente onde o sufixo começa descarta a entrada e lê o histórico
completo.

## Ative o cache {#turn-on-the-cache}

<Tabs groupId="sdk-language">
<TabItem value="go" label="Go" default>

```go
package orders

import "go.durable-workflow.com/sdk/worker"

func newWorker(registry *worker.Registry) *worker.Worker {
	return worker.New(registry, worker.Config{
		TaskQueue:       "orders",
		StickyExecution: true,
		StickyCacheSize: 200,
	})
}
```

SDK de Go 1.13.0 e posteriores, em um Server que anuncia `sticky_execution` e
`sticky_history_suffix`; em outro Server, o worker registra isso no log e
roda sem o cache. `StickyCacheSize` limita o cache por execuções (100 por
padrão, descartando primeiro as usadas há mais tempo), o cache mantém no
máximo 16 MiB de histórico, e uma entrada expira após 300 segundos. Consulte
[Execução sticky](../polyglot/go.md#sticky-execution) no guia do SDK de Go.

</TabItem>
<TabItem value="php" label="PHP">

```php
<?php

use DurableWorkflow\Client;
use DurableWorkflow\Worker;

function ordersWorker(Client $client): Worker
{
    return new Worker(
        $client,
        'orders',
        stickyCacheCapacity: 200,
        stickyCacheTtlSeconds: 300,
    );
}
```

Todo worker de PHP mantém um cache sticky e registra `sticky_execution` e
`sticky_history_suffix`. Por padrão, o cache mantém 100 execuções por 300
segundos; os dois valores precisam ser positivos.
`Worker::stickyCacheMetrics()` devolve suas contagens de `hit`, `miss`,
`eviction` e `forced_cold_replay`.

</TabItem>
<TabItem value="python" label="Python">

```python
from durable_workflow import Worker


def orders_worker(client, workflows, activities):
    return Worker(
        client,
        task_queue="orders",
        workflows=workflows,
        activities=activities,
        sticky_cache_capacity=200,
        sticky_cache_max_bytes=16 * 1024 * 1024,
        sticky_cache_ttl_seconds=300,
    )
```

O cache vem desativado por padrão; um `sticky_cache_capacity` acima de zero o
ativa. Ele armazena o histórico codificado, limitado por número de execuções,
total de bytes e TTL, então reserve memória adicional para a decodificação e
o replay. Consulte o
[guia de execução sticky de Python](https://python.durable-workflow.com/guides/sticky-execution/).

</TabItem>
<TabItem value="rust" label="Rust">

```rust
use durable_workflow::{Result, StickyCacheOptions, Worker};
use std::time::Duration;

pub fn configure(worker: Worker) -> Result<Worker> {
    worker.sticky_cache(
        StickyCacheOptions::new(200)
            .max_history_bytes(16 * 1024 * 1024)
            .ttl(Duration::from_secs(300)),
    )
}
```

SDK de Rust 3.4.0 e posteriores. O cache vem desativado por padrão. Ele
mantém histórico codificado, e não instâncias vivas de workflow, e cada
replay decodifica um snapshot novo. `Worker::sticky_cache_metrics()` devolve
suas contagens. Consulte
[Execução sticky limitada](../polyglot/rust.md#bounded-sticky-execution) no
guia do SDK de Rust.

</TabItem>
<TabItem value="typescript" label="TypeScript">

```ts title="sticky-worker.ts"
import { type ActivityImplementation, Worker } from '@durable-workflow/sdk/worker';
import type { WorkflowDefinition } from '@durable-workflow/sdk/workflow';

export function ordersWorker(
  workflows: WorkflowDefinition<readonly never[], unknown>[],
  activities: ActivityImplementation<readonly never[], unknown>[],
): Worker {
  return new Worker({
    endpoint: 'http://localhost:8080',
    token: process.env.DW_WORKER_TOKEN,
    taskQueue: 'orders',
    workflows,
    activities,
    stickyCacheSize: 200,
    stickyCacheTtlSeconds: 300,
  });
}
```

SDK de TypeScript 0.4.0 e posteriores. A execução sticky vem ativada por
padrão, com 100 execuções e um TTL de 300 segundos; `stickyCacheSize: 0` a
desativa. O worker mantém em memória o próprio workflow em execução, então
uma tarefa aquecida o continua apenas com os eventos novos. Os históricos que
ele guarda dessas execuções são limitados a cerca de 16 MiB por worker.
Consulte [Executar um worker](../polyglot/typescript.md#worker) no guia do SDK
de TypeScript.

</TabItem>
</Tabs>

Uma entrada de cache é indexada pelo ID do workflow, pelo ID da execução e
pelo ID de build. Quando uma entrada está ausente, foi removida, expirou ou
não corresponde à tarefa, o worker faz o replay do histórico completo.

## Deploys, drenagem e rollout {#deployments-drain-and-rollout}

Workers substitutos não herdam caches, então um rollout aumenta os
`forced_cold_replay` até que os novos workers aqueçam os seus. Dê a cada
processo de worker um ID de worker único, para que o diagnóstico consiga
distinguir um dono de cache antigo de um processo novo. Um worker em
drenagem para de reivindicar novas tarefas, e outros workers fazem o replay
a frio das execuções dele sem esperar que a afinidade dele expire.

A compatibilidade de build e o roteamento por definição de workflow
continuam decidindo se um worker pode executar uma tarefa de workflow. A
execução sticky nunca roteia uma execução para um código que não consegue
fazer o replay dela; consulte
[Compatibilidade e roteamento dos workers](../polyglot/worker-compatibility-routing.md).

## Métricas e diagnóstico {#metrics-and-diagnostics}

As métricas de operador informam a execução sticky do namespace em
`sticky_execution`:

| Métrica | Significado |
| --- | --- |
| `active_sticky_runs` | Execuções abertas cuja afinidade não expirou. |
| `ready_sticky_tasks` | Tarefas de workflow prontas dessas execuções. Elas não ficam reservadas para os seus donos. |
| `leased_sticky_tasks` | Tarefas de workflow com lease reivindicadas com uma afinidade registrada. |
| `hit_expected_last_minute` | Reivindicações marcadas como `sticky_hit_expected` no último minuto. |
| `forced_cold_replay_last_minute`, `miss_last_minute` | Reivindicações marcadas como `forced_cold_replay` no último minuto. |
| `cold_replay_last_minute` | Reivindicações marcadas como `cold_replay` no último minuto. |
| `hit_rate_last_minute`, `miss_rate_last_minute` | Os acertos esperados e os replays a frio forçados como proporção da soma dos dois. |
| `capacity_pressure_tasks` | A mesma contagem que `ready_sticky_tasks`. |

Uma taxa de acerto baixa pode vir de outros workers reivindicando tarefas, da
expiração do TTL, da substituição de workers ou da remoção de entradas do
cache. Compare os IDs dos workers que reivindicam e as métricas de cache que
os workers informam antes de alterar um TTL ou o tamanho de um cache. Uma
taxa alta de replays a frio forçados significa que o cache não está
economizando trabalho, e não que algo está errado.

## Código seguro para replay {#replay-safe-code}

O código de workflow precisa se comportar da mesma forma com um cache
aquecido e com um replay a frio. Baseie as decisões apenas no histórico
durável: entradas, resultados de atividades, temporizadores, sinais,
atualizações, efeitos colaterais e marcadores de versão. Não dependa de
variáveis globais mutáveis, arquivos locais, sockets abertos, identidade de
objetos, valores aleatórios nem do relógio do sistema. Um cache aquecido pode
preservar esse tipo de estado por acaso em uma tarefa e depois perdê-lo na
seguinte. Consulte
[Restrições de workflow](../constraints/workflow-constraints.md) e
[Efeitos colaterais](./side-effects.md).

## Suporte por SDK {#support-by-sdk}

| SDK | Execução sticky |
| --- | --- |
| Go | 1.13.0 e posteriores, com `worker.Config.StickyExecution`. |
| PHP | Todo worker, com tamanho e TTL configuráveis. |
| Python | Com `sticky_cache_capacity` acima de zero. |
| Rust | 3.4.0 e posteriores, com `Worker::sticky_cache(...)`. |
| TypeScript | 0.4.0 e posteriores, a menos que `stickyCacheSize` seja 0. |

Consulte [Afinidade portável dos workers](../polyglot/portable-worker-affinity.md)
para ver como os workers declaram a capacidade.
