---
title: Filas de tarefas
description: Como as tarefas chegam aos seus workers, como limitar o que roda ao mesmo tempo e o que fazer quando uma fila de tarefas espera.
tags:
  - task-queues
  - workers
  - operations
keywords:
  - fila de tarefas
  - slots de worker
  - limite de concorrência
  - nenhum worker ativo
---

# Filas de tarefas {#task-queue-admission}

Uma fila de tarefas é um nome, como `orders`. Um workflow ou uma atividade é
colocado em uma fila, e um worker pega tarefas das filas para as quais você o
inicia. Você não precisa criar uma fila. Ela existe assim que alguém usa o nome
dela.

Use uma única fila até ter um motivo para uma segunda:

- **Outro programa ou outra linguagem executa a atividade.** Dê a cada um sua
  própria fila.
- **Um sistema externo só aguenta poucas chamadas ao mesmo tempo.** Veja
  [abaixo](#retry-load-and-downstream-budgets).
- **Certos trabalhos não podem esperar atrás de outros,** por exemplo atrás de
  uma importação noturna.

Para separar clientes ou ambientes, use
[namespaces](./namespace-auth-workers.md).

## Como uma tarefa chega a um worker {#task-matching}

Um worker pede ao Server tarefas da sua fila. O Server lhe dá uma que ele
consegue executar: o tipo de workflow ou de atividade precisa estar registrado
nesse worker, e o [build ID](./worker-build-id-rollout.md) precisa ser
compatível. O worker fica com a tarefa por um tempo limitado e estende esse
tempo enquanto trabalha.

Se o worker cair, esse tempo se esgota. Uma tarefa de workflow vai para outro
worker. Uma atividade recebe outra tentativa, a menos que a [política de
retentativas](../defining-workflows/activities.md#options) não permita mais.

## Limite o que roda ao mesmo tempo {#worker-slots}

Cada processo de worker tem um número de slots para tarefas de workflow e para
atividades. Quando todos estão em uso, as tarefas esperam na fila.

| SDK | Tarefas de workflow | Atividades |
| --- | --- | --- |
| Go | `MaxConcurrentWorkflowTasks`, 10 | `MaxConcurrentActivityTasks`, 10 |
| PHP | Uma tarefa por vez em cada processo, então inicie mais processos | Igual |
| Python | `max_concurrent_workflow_tasks`, 10 | `max_concurrent_activity_tasks`, 10 |
| Rust | `.max_concurrent_workflow_tasks()`, 10 | `.max_concurrent_activity_tasks()`, 10 |
| TypeScript | `maxConcurrentWorkflowTasks`, 4 | `maxConcurrentActivityTasks`, 8 |

Mais processos significam mais slots. Se uma fila não pode passar de um limite,
multiplique os dois números.

## Proteja um sistema externo {#retry-load-and-downstream-budgets}

Um provedor de pagamentos permite dez chamadas ao mesmo tempo. Coloque a
atividade em uma fila própria, `payments`, e inicie para ela workers com dez
slots no total. Todos os workflows podem usar essa fila, e juntos eles nunca
fazem mais de dez chamadas ao mesmo tempo.

- **Slots limitam chamadas simultâneas, não chamadas por minuto.** Para isso,
  use um limitador de taxa na atividade.
- **Esperar não é uma falha,** mas os limites de tempo para o início da
  atividade e para a atividade inteira continuam correndo.
- **Uma [atividade local](../features/local-activities.md) ignora esse limite,**
  porque roda no worker de workflow.

Quando o sistema externo estiver fora do ar, segure as atividades dele e
deixe-as continuar mais tarde:

```bash
dw task-queue:pause-activities payments --reason='payment provider is down'
dw task-queue:resume-activities payments
```

## Quando tarefas esperam {#status-reference}

```bash
dw task-queue:describe payments
```

| Status | Significado | O que fazer |
| --- | --- | --- |
| `accepting` | Há workers com slots livres | Se uma tarefa ainda espera, verifique se algum worker registrou o tipo dela |
| `saturated` | Todos os slots estão em uso | Inicie mais workers ou dê a eles mais slots |
| `no_slots` | Os workers não têm slots para esse tipo de tarefa | Verifique as configurações do worker |
| `no_active_workers` | Nenhum worker pede tarefas dessa fila | Inicie um e compare o nome da fila, o namespace e o endereço do Server |
| `full` | Há 16 [consultas](../features/queries.md) abertas. As demais esperam um lugar e recebem `query_task_queue_full` se nenhum ficar livre a tempo | Envie menos consultas ou inicie mais workers |

`dw debug workflow <workflow-id>` mostra qual fila e qual tipo um workflow
aberto está esperando.

## Mova uma atividade para outra fila {#recorded-activity-queues}

A fila é gravada quando uma etapa é agendada. Por isso, uma mudança no seu
código vale só para etapas novas. Para as que já estão esperando, mantenha um
worker na fila antiga:

1. Inicie workers para a fila nova.
2. Implante o código do workflow que cita a fila nova.
3. Mantenha os workers antigos até que `dw task-queue:retirement <old queue>`
   informe que nada precisa deles.

Se você os parou cedo demais, inicie um de novo para a fila antiga. Reparar o
workflow não move a atividade.
