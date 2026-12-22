---
sidebar_position: 6
title: Matching e despacho de tarefas
description: Entenda como o Durable Workflow transforma tarefas duráveis prontas em atribuições a workers, de notificações de long poll a implantações com papel dedicado de matching.
tags:
  - worker-protocol
  - task-queues
  - operations
  - dispatch
keywords:
  - matching de tarefas
  - despacho de tarefas
  - papel de matching
  - descoberta de tarefas prontas
  - despertar de fila
---

# Matching e despacho de tarefas {#task-matching-and-dispatch}

Use este guia para entender como o Durable Workflow encontra trabalho pronto,
o atribui a workers compatíveis e escala esse caminho de atribuição além de
"cada nó consulta tudo". Este é o contrato por trás dos polls de tarefas de
workflow e atividade, do despertar de filas e de implantações com papel
dedicado de matching.

A ideia central é que o Durable Workflow separa duas responsabilidades:

- o histórico durável e o estado das tarefas permanecem no banco de dados
- o matching de tarefas decide qual worker ativo recebe a próxima tarefa elegível

## O que o papel de matching faz {#what-the-matching-role-does}

O papel de matching é responsável por:

- descobrir tarefas de workflow e atividade prontas
- restringir o conjunto elegível por namespace, conexão, fila e família de compatibilidade
- oferecer tarefas a um worker por vez
- converter uma reserva bem-sucedida em um lease com expiração
- preservar a tarefa quando uma reserva falha, e uma tarefa de workflow quando seu lease expira ou seu worker desaparece
- resolver, conforme sua [política de novas tentativas](./activity-options.md#default-attempts), uma atividade cujo lease expira: uma nova tentativa se ainda restar alguma, uma falha caso contrário
- tornar o estado de despertar e backlog visível aos operadores

O matching não substitui o histórico durável, o replay de workflows nem a
execução de tarefas. Ele decide quem tem a oportunidade de executar em seguida.

## Matching HTTP no servidor {#in-server-http-matching}

Em implantações do servidor independente, workers externos acessam o mesmo
contrato de matching pelo protocolo de workers:

- `POST /api/worker/workflow-tasks/poll`
- `POST /api/worker/activity-tasks/poll`

## Descoberta de tarefas prontas {#ready-task-discovery}

O papel de matching procura tarefas duráveis realmente prontas para executar agora:

- o tipo da tarefa corresponde ao poller (`workflow` ou `activity`)
- a tarefa está no estado `ready`
- o `available_at` da tarefa já chegou
- os filtros de namespace, fila, conexão e compatibilidade ainda correspondem
- polls de atividades também exigem um tipo de atividade anunciado correspondente

Notificações de long poll são um caminho de aceleração, não o caminho de
correção. Se o sinal de despertar atrasar ou faltar, a tarefa ainda fica
visível pelo polling durável. Uma falha no despertar deve aumentar a latência,
não deixar trabalho preso.

## Reserva, lease e controle de pressão {#claim-lease-and-backpressure}

O matching apenas oferece uma oportunidade. A propriedade começa quando um
worker reserva a tarefa com sucesso e recebe um lease.

Esse lease dá ao Durable Workflow seu comportamento de controle de pressão:

- um worker detém a tarefa até o lease ser renovado, concluído, liberado ou expirar
- um worker com falha ou desatualizado não prende a tarefa permanentemente
- uma tarefa de workflow é entregue de novo depois que seu lease expira; uma atividade só recebe outra tentativa se sua política de novas tentativas permitir
- workers incompatíveis não roubam o lease; recebem uma rejeição explícita

Como o trabalho usa leases, a pressão na fila aparece como backlog, leases
desatualizados ou reentregas repetidas em vez de perda oculta na memória.

## Particionamento de filas {#queue-partitioning}

As principais primitivas de particionamento são:

- **namespace** para limites entre tenants ou ambientes
- **conexão** e **fila** para limites de roteamento de trabalho
- **família de compatibilidade** para segurança do roteamento por marcador de compatibilidade
- **filtros de tipo de atividade** para workers que executam apenas atividades selecionadas

Use filas separadas para ter isolamento maior, pools de workers independentes
ou orçamentos downstream diferentes. Use famílias de compatibilidade quando a
mesma fila precisar permanecer ativa durante um rollout ou rollback sem deixar
o trabalho em andamento migrar para executores incompatíveis.

## Filas de atividade registradas {#recorded-activity-queues}

A conexão e a fila resolvidas de uma atividade são armazenadas ao agendá-la. Uma mudança na classe da atividade, em `ActivityOptions`, nas opções de atividade do SDK PHP ou no Python `schedule_activity(..., queue=...)` afeta atividades agendadas depois. Execuções existentes mantêm sua fila registrada nas novas tentativas e reparos. Um worker registrado em uma fila nova não move o trabalho antigo. Execuções de workflow existentes também mantêm sua própria fila de workflow.

### Alterar o roteamento com um período de sobreposição {#change-recorded-routing}

1. Inicie workers para a nova fila no namespace correto. Verifique seus tipos de atividade, slots de atividade positivos e compatibilidade de build. Mantenha os pools antigos de workflows e atividades disponíveis.
2. Implante o novo roteamento para o trabalho novo. Preserve código compatível com as execuções existentes e respeite seus builds fixados. Uma fila nova não migra as execuções registradas.
3. Inspecione as execuções afetadas e ambas as filas. Considere atividades pendentes e sob lease, novas tentativas disponíveis no futuro, execuções abertas passivas, filhas e cadeias de continuação que ainda precisam de workers antigos. Um contador de tarefas prontas igual a zero não cobre essas dependências.
4. Desative os workers antigos somente após considerar essas dependências e impedir que o trabalho novo as crie. Os snapshots atuais não são uma proteção atômica para a desativação. Se não puder determinar isso, mantenha o pool antigo disponível. [Server #519](https://github.com/durable-workflow/server/issues/519) cobre o inventário e a desativação protegidos.

### Inspecionar e recuperar trabalho parado {#recorded-queue-diagnostics}

Use uma credencial de operador e o mesmo namespace da execução afetada. Defina explicitamente a origem, o namespace, a fila antiga e os IDs do workflow e da execução selecionados:

```bash
curl -fsS "$DW_SERVER_URL/api/task-queues/$OLD_QUEUE" \
  -H "Authorization: Bearer $DW_OPERATOR_TOKEN" \
  -H "X-Durable-Workflow-Control-Plane-Version: 2" \
  -H "X-Namespace: $DW_NAMESPACE"
curl -fsS "$DW_SERVER_URL/api/workflows/$WORKFLOW_ID/runs/$RUN_ID/debug" \
  -H "Authorization: Bearer $DW_OPERATOR_TOKEN" \
  -H "X-Durable-Workflow-Control-Plane-Version: 2" \
  -H "X-Namespace: $DW_NAMESPACE"
```

Se a admissão do servidor estiver disponível e não estiver limitada, a visibilidade de filas informa `admission.activity_tasks.status: no_active_workers` quando nenhum worker ativo e não obsoleto está registrado nessa fila. A resposta de depuração da execução inclui `pending_activities[].queue`, `activity_task_queues` e achados como `pending_activity_queue_without_active_pollers`. Se houver workers, mas eles não anunciarem o tipo de atividade necessário, procure `pending_activity_type_unsupported`. O registro sozinho não comprova progresso.

A resposta de depuração é um snapshot limitado de uma execução, não um inventário completo da fila. Ela inclui no máximo 25 atividades pendentes. Contadores de fila e snapshots vazios não comprovam que trabalho concorrente ou futuro deixou de depender do pool antigo.

Restaure um worker compatível na fila **registrada**, com o tipo de atividade necessário e slots disponíveis, antes do vencimento dos prazos. Reparar ou reiniciar um worker não altera essa fila nem estende o prazo total original. Se o trabalho não for mais desejado, cancele deliberadamente a execução afetada e reconcilie os efeitos externos. Não edite campos de fila armazenados como procedimento de migração.

Um timeout finito de schedule-to-start pode expirar enquanto uma atividade espera por um worker. Schedule-to-close limita toda a execução da atividade, incluindo atrasos entre tentativas. Esses limites só se aplicam quando configurados. A aplicação do prazo não move a atividade para uma fila ativa, e restaurar workers não revive um timeout já terminal. Consulte [timeouts de atividades e workflows](../features/timeouts.md).

## O que os operadores devem observar {#what-operators-should-watch}

Use estas interfaces em conjunto:

- visibilidade da fila de tarefas para profundidade de tarefas prontas, slots ativos e limitação
- visibilidade da frota de workers para pollers ativos e desatualizados em cada fila
- `dw system:operator-metrics --json` ou `/api/system/operator-metrics` para o
  mesmo contrato `matching_role` local do nó, junto aos contadores de backlog,
  reparo, workers e saúde do processo que respondeu
- diagnósticos de saúde e Waterline para tarefas com problemas, leases
  desatualizados e lacunas de workers compatíveis
- verificações de atualização gradual quando há uma janela de sobreposição
  ativa e o matching deve bloquear reservas inseguras

Se a idade da tarefa pronta mais antiga cresce enquanto há workers
compatíveis disponíveis, o caminho de matching não está avançando rápido o
suficiente. Se as tarefas prontas são preservadas, mas nenhum worker compatível
pode reservá-las, trata-se de um problema de compatibilidade, não de perda no matching.

## Referências relacionadas {#related-references}

- [Protocolo de workers](/docs/polyglot/worker-protocol) para as operações de
  poll, heartbeat, conclusão e falha
- [Admissão de filas de tarefas](/docs/polyglot/task-queue-admission) para
  orçamentos de slots, leases e despacho aplicados sobre o matching
- [Atualizações graduais](/docs/rolling-upgrades) para o procedimento de
  rollout quando matching e compatibilidade estão envolvidos
- [Referência de configuração do Server](/docs/polyglot/server-config-reference)
  para `DW_V2_MATCHING_ROLE_QUEUE_WAKE`, tempos de poll e configurações dos sinais de despertar
