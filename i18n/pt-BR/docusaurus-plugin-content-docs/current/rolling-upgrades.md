---
sidebar_position: 15
title: Atualizações graduais
description: Faça uma atualização gradual por conta própria nas réplicas nativas do Durable Workflow Server e nos workers sem interromper o tráfego ativo.
tags:
  - operations
  - upgrades
  - rollouts
  - rollback
keywords:
  - atualização gradual
  - segurança de atualização gradual
  - drenagem de workers
  - proteção de esquema
  - contrato de prontidão
  - workflow de reversão
---

# Atualizações graduais {#rolling-upgrades}

## Replay antes de trocar builds {#replay-before-changing-builds}

Antes de promover um candidato, reproduza históricos representativos abertos e encerrados recentemente usando seu código exato. Antes de reverter, reproduza os históricos escritos pelo build novo com o artefato antigo. Siga a [verificação de replay](./testing.md#replay-before-deployment); uma coorte de roteamento compatível ou uma verificação de integridade aprovada não comprova, por si só, compatibilidade de replay.

Faça uma atualização gradual quando quiser substituir réplicas nativas do Server ou workers sem tirar a implantação do ar. Este contrato cobre a forma de cluster pequeno do guia de [implantações auto-hospedadas](/docs/deployment) e o chart Helm: duas ou mais réplicas nativas do Server atrás de um balanceador, um banco MySQL ou PostgreSQL externo compartilhado, um volume de payload compartilhado e workers escalados de forma independente.

A atualização gradual é suportada quando todas as garantias desta página são cumpridas. Fora desses limites, use a atualização com parada total do guia de implantação.

## O que significa atualização gradual aqui {#what-rolling-upgrade-means-here}

Uma **atualização gradual** substitui os processos um a um, drenando cada um antes de pará-lo, enquanto o restante da frota continua atendendo tráfego. O resultado é zero downtime para a implantação como um todo, com uma janela de sobreposição limitada em que processos antigos e novos coexistem.

O contrato abrange duas classes de processos, cada uma com sua própria postura de rollout:

- **Réplicas do Server**: processos nativos do Server. Cada réplica serve a API HTTP e executa suas próprias passagens de manutenção, então não há agendador, worker de fila ou processo de bootstrap separado para atualizar.
- **Workers**: processos do SDK que fazem polling no plano de workers e executam tarefas de atividade e de workflow.

Réplicas do Server e workers são atualizados de forma independente.

## Regras para diferenças compatíveis de versão {#compatible-version-skew-rules}

A janela de sobreposição de uma atualização gradual é o período em que mais de uma imagem do Server ou build de worker está ativa. A janela precisa cumprir todas as regras desta seção.

### Imagem do servidor {#server-image}

- **Apenas a mesma linha minor nativa.** Releases de patch dentro de uma linha minor nativa mantêm o esquema, então suas réplicas podem servir um banco juntas. Uma release cujas notas anunciam mudança de esquema precisa de `schema-upgrade`, que exige todos os Servers parados: use a atualização com parada total para essa release. As réplicas recusam um banco cujo esquema não corresponde ao seu binário, com `native_schema_upgrade_required` ou `native_schema_newer_than_binary`.
- **Versões adjacentes do plano de controle e do protocolo de workers.** Cada réplica publica suas `control_plane.version` e `worker_protocol.version` suportadas em `GET /api/cluster/info`. O intervalo suportado pela nova imagem precisa se sobrepor ao de cada réplica antiga ativa. Descubra o intervalo antes do rollout e aborte se ele não se sobrepuser.
- **Mesma configuração.** Mantenha idênticos nas réplicas antigas e novas os tokens de autenticação, os codecs de payload, a conexão de banco e o volume de payload.

### SDK de worker e identidade do build {#worker-sdk-and-build-identity}

- **Workers identificam cada build.** Todo worker que possa participar de uma atualização gradual precisa se registrar via `POST /api/worker/register` com um `build_id` estável. A coorte sem versão (`build_id: null`) é o padrão antes do rollout; o [guia de rollout por build-id de workers](/docs/polyglot/worker-build-id-rollout) explica a primeira transição.
- **Preserve o roteamento original e qualifique definições alteradas.** Uma execução mantém seu vínculo de build e a impressão digital registrada em `WorkflowStarted`. O Server nativo sempre prefere workers elegíveis com a definição registrada. Se não restar nenhum, um substituto com `workflow_entry_arguments_validation` pode reivindicar sob as proteções originais de namespace, fila, tipo, build e replay. O SDK ainda precisa validar a entrada original e reproduzir os comandos confirmados. Siga o [roteamento por definição](./polyglot/worker-compatibility-routing.md#definition-fingerprint-evolution) e a [compatibilidade de entrada](./features/versioning.md#service-sdk-entry-safeguard), e mantenha os artefatos de rollback até que o novo caminho esteja qualificado.

## Drenagem e admissão durante a janela de sobreposição {#drain-and-admission-during-the-overlap-window}

Para manter curta a janela de sobreposição de workers, drene as coortes antigas à medida que os novos workers entram. Use o fluxo de [rollout por build-id de workers](/docs/polyglot/worker-build-id-rollout):

```bash
dw task-queue:drain orders-critical --build-id orders-worker-2026-04-21-z9
```

O `drain_intent` da coorte muda para `draining`. Os workers desse build terminam o trabalho em andamento, mas deixam de reivindicar novas tarefas. Espere `active_worker_count` e `draining_worker_count` da coorte chegarem a zero antes de parar os processos de worker antigos.

Uma tarefa pronta cuja compatibilidade exigida não tem nenhum worker ativo é preservada e contada na métrica de backlog `compatibility_blocked_runs`, e a verificação de saúde `worker_compatibility` informa um aviso. A segurança do roteamento nunca vira perda silenciosa de tarefas; a garantia de execução pelo menos uma vez continua valendo após uma drenagem de roteamento.

## Prontidão e transição {#readiness-and-cutover}

Use o contrato de prontidão — não apenas a sonda de liveness — para decidir quando o tráfego flui para uma réplica.

- `GET /api/health` prova que o processo serve HTTP.
- `GET /api/ready` prova que o processo consegue usar seu banco e que o esquema corresponde ao seu binário.
- `GET /api/cluster/info` prova que um cliente autenticado consegue descobrir a identidade do build, o protocolo do plano de controle, o protocolo de workers, os codecs de payload e as capacidades do servidor.
- `POST /api/worker/register` prova que os workers conseguem se autenticar no namespace e na fila de tarefas esperados.

Sequência de transição para uma réplica do Server:

1. Tire a réplica da rotação do balanceador.
2. Drene as requisições HTTP em andamento. A maioria dos clientes tenta novamente quando a conexão é reiniciada; conexões longas (long polls de workers) se reconectam ao restante da frota.
3. Pare o contêiner antigo e inicie o novo com a nova imagem.
4. Espere `GET /api/ready` retornar 200 e `GET /api/cluster/info` anunciar a nova identidade de build.
5. Devolva a réplica à rotação.

Repita uma réplica de cada vez. Não atualize a próxima até que a anterior esteja de volta à rotação e atendendo tráfego sem problemas. No Kubernetes, a atualização gradual do chart Helm com `maxUnavailable: 0` segue a mesma ordem.

Para workers, a transição é por coorte:

1. Coloque a nova coorte de workers no ar com um novo `build_id`.
2. Confirme com `dw task-queue:build-ids <queue> --json` que ambas as coortes informam `rollout_status: "active"` e um `active_worker_count` diferente de zero.
3. Drene a coorte antiga com `dw task-queue:drain`.
4. Espere `active_worker_count` e `draining_worker_count` da coorte antiga chegarem a zero.
5. Pare os processos de worker antigos.

## Reversão {#rollback}

Planeje a reversão antes de começar.

- **Reversão de uma réplica.** Dentro de uma linha minor nativa o esquema não muda, então reverter é uma troca de imagem: substitua cada réplica nova pela imagem anterior, uma de cada vez, com a mesma sequência de transição.
- **Reversão do esquema.** Não existe downgrade de esquema. Depois de um `schema-upgrade` com parada total, voltar atrás significa restaurar o backup feito antes, o que descarta tudo o que foi gravado depois.
- **Reversão de workers.** Retome a coorte drenada anteriormente, drene a coorte com problema e escale de volta o build sabidamente bom:

  ```bash
  dw task-queue:resume orders-critical --build-id orders-worker-2026-04-21-z9
  dw task-queue:drain  orders-critical --build-id orders-worker-2026-04-22
  ```

  Retomar limpa `drain_intent` e `drained_at`, e qualquer worker que envie heartbeats com o `build_id` retomado volta para `active` no próximo poll. As duas chamadas são idempotentes.

## Verificação pelo operador {#operator-verification}

Verifique cada fase do rollout pelas superfícies do operador, não pelos logs.

| Pergunta | Superfície |
| --- | --- |
| A nova réplica está pronta? | `GET /api/ready` retorna 200; `GET /api/cluster/info` informa o novo build. |
| A compatibilidade está saudável? | Em `GET /api/system/operator-metrics`, `workers.active_workers` e `workers.active_workers_supporting_required` concordam em um número diferente de zero de workers compatíveis para o marcador de compatibilidade exigido. |
| A drenagem de workers está avançando? | `dw task-queue:build-ids <queue> --json` mostra `active_worker_count` e `draining_worker_count` caindo para a coorte em drenagem. |
| O roteamento está seguro? | Em `GET /api/system/operator-metrics`, `backlog.compatibility_blocked_runs` fica perto de zero; a verificação de saúde `worker_compatibility` não está em `warning`. |
| Os agendamentos estão em dia? | Em `GET /api/system/operator-metrics`, `schedules.missed` é zero. |
| Execuções travadas estão se acumulando? | Em `GET /api/system/operator-metrics`, `runs.repair_needed` fica perto da referência anterior ao rollout. |

`dw system:operator-metrics --json` expõe o mesmo snapshot de métricas do operador no console. A API do servidor e a CLI estão documentadas no [Operator Operating Envelope](/docs/operator-operating-envelope).

## Modos de falha e ações recomendadas {#failure-modes-and-what-to-do}

| Sintoma | Causa provável | Ação |
| --- | --- | --- |
| A nova réplica falha em `GET /api/ready` com `native_schema_upgrade_required` | A nova release muda o esquema | Volte a imagem antiga nessa réplica e planeje uma atualização com parada total com `schema-upgrade`. |
| A verificação de saúde `worker_compatibility` informa `warning` durante o rollout | O marcador de compatibilidade exigido não tem nenhum worker ativo que o suporte | Coloque mais workers no ar com um `build_id` compatível; retome uma coorte drenada se a reversão for a escolha certa. |
| `backlog.compatibility_blocked_runs` aumenta | Há tarefas na fila para um marcador que nenhum worker ativo suporta | Igual ao anterior; as tarefas são preservadas e reenviadas automaticamente assim que um worker compatível envia heartbeats. |
| `dw task-queue:drain` retorna sucesso, mas os workers continuam reivindicando tarefas | O processo do worker não enviou heartbeat após a drenagem | Espere um ciclo de heartbeat; se a coorte continuar ativa, reinicie o processo do worker para que ele aplique a intenção de drenagem. |

Se um sintoma não estiver nesta lista, trate o rollout como falho: pare de adicionar processos novos, drene as coortes novas que você iniciou e restaure o build anterior antes de continuar investigando.

## Referências relacionadas {#related-references}

- [Implantações auto-hospedadas](/docs/deployment) para as formas de implantação que este contrato pressupõe e as atualizações de esquema com parada total.
- [Rollout por build-id de workers](/docs/polyglot/worker-build-id-rollout) para as chamadas de drenagem e retomada por coorte.
- [Operator Operating Envelope](/docs/operator-operating-envelope) para o contrato de diagnóstico, filas e reconstrução que os operadores leem junto com os sinais do rollout.
- [Referência da API do servidor](/docs/polyglot/server-api-reference) para os endpoints de prontidão, informações do cluster e métricas do operador usados para verificar cada fase do rollout.
