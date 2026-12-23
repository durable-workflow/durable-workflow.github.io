---
sidebar_position: 13.5
title: Checklist para vários nós
description: O que verificar antes de executar mais de um nó do Durable Workflow Server, incluindo o volume compartilhado de payloads, a vazão dos agendamentos e os limites por nó.
tags:
  - server
  - deployment
  - operations
---

# Checklist para vários nós {#multi-node-checklist}

Leia esta página antes de executar um segundo nó do Server. Com mais nós, a API
continua no ar quando um deles para. Eles não iniciam agendamentos mais rápido e
precisam de um único volume de payloads que todos os nós alcancem.

Se um nó atende às suas necessidades, fique com a
[configuração de nó único](./deployment.md#single-node-production).

## Antes de adicionar um nó {#before-you-add-a-node}

| Verificação | Se você a pular | Referência |
| --- | --- | --- |
| Todos os nós usam um mesmo banco de dados MySQL ou PostgreSQL externo. | O SQLite atende somente um nó. | [Clusters pequenos](./deployment.md#small-clustered-deployments) |
| Todos os nós montam o mesmo volume em `/app/storage`. | Um nó não consegue ler payloads externos que outro nó armazenou. | [Verifique o volume](#check-the-payload-volume) |
| Todos os nós têm o mesmo `DW_AUTH_TOKEN`, os mesmos tokens de papel e a mesma `DW_SERVER_KEY`. | Um token funciona em um nó e falha em outro. Com chaves de servidor diferentes, um nó recusa o token de página que outro nó forneceu para uma lista de agendamentos. | [Tokens](./polyglot/server-config-reference.md#authentication), [chave do servidor](./polyglot/server-config-reference.md#server-identity-and-mode) |
| Cada nó tem seu próprio `DW_SERVER_ID`. O padrão é o nome do host. | Você não consegue saber qual nó respondeu. | [Configuração do Server](./polyglot/server-config-reference.md#server-identity-and-mode) |
| O banco de dados permite quatro conexões para cada nó, incluindo os nós que se sobrepõem durante uma atualização. | Os nós não conseguem se conectar durante uma atualização. | [Orçamentos de conexões](./deployment.md#sql-connection-budgets) |
| O balanceador de carga verifica `GET /api/ready` e permite long polls. Ele não precisa de sessões fixas. | O tráfego chega a um nó que perdeu o banco de dados, ou polls ociosos são interrompidos. | [Timeouts de poll](./deployment.md#worker-long-poll-timeout-budgets) |
| Você tem um plano para as versões que mudam o esquema do banco de dados. | Essas atualizações param todos os nós, então ter mais nós não evita a indisponibilidade. | [Atualizações graduais](./rolling-upgrades.md) |

## Verifique o volume de payloads {#check-the-payload-volume}

O Server armazena [payloads externos](./features/external-payload-storage.md)
como arquivos, e `local` é o único driver de armazenamento dele. Os workers podem
chegar a qualquer nó pelo balanceador de carga, então todos os nós precisam ver os
mesmos arquivos. Se a sua plataforma não consegue compartilhar um volume entre
nós, execute um só nó.

`dw storage:test` não verifica isso. O comando testa apenas o nó que responde,
então passa em todos os nós mesmo quando cada um tem seu próprio volume. Grave um
arquivo em um nó e procure por ele em cada um dos outros:

```bash
docker exec server-a touch /app/storage/shared-check
docker exec server-b ls /app/storage/shared-check
docker exec server-a rm /app/storage/shared-check
```

Se o segundo comando disser que o arquivo não existe, os nós não compartilham um
volume. Se a política de armazenamento de um namespace indicar outro diretório com
`--uri`, verifique também esse diretório.

Sem um volume compartilhado, um payload que um nó armazenou não pode ser buscado
por meio de outro. O outro nó responde `404` com `external_payload_not_found` ou
`409` com `external_payload_storage_binding_unavailable`.

No Kubernetes, o [chart Helm](./deployment.md#helm-chart-for-kubernetes) se recusa
a executar mais de uma réplica até que você defina
`native.storage.existingClaim`. O claim precisa permitir acesso `ReadWriteMany`.

## O que mais nós não aceleram {#what-more-nodes-dont-speed-up}

**Agendamentos.** Todos os nós procuram agendamentos vencidos, mas só um nó por
vez pode iniciá-los. Em nosso teste com o Server 3.73.0 e o PostgreSQL 17, um nó
iniciou cerca de 90 agendamentos por segundo, e três nós juntos iniciaram cerca de
54. Cada agendamento continuou iniciando uma vez por ocorrência. Se muitos
agendamentos vencem no mesmo momento, distribua os horários deles. Consulte
[Tamanho da passagem e rajadas](./features/schedules.md#pass-size-and-bursts).

**Temporizadores.** Cada nó processa temporizadores e agendamentos no mesmo loop.
Enquanto um nó percorre muitos agendamentos vencidos, os temporizadores que ele
dispararia esperam.

**Despertar de um worker.** Um worker que faz polling no nó onde chega trabalho
novo recebe esse trabalho na hora. Em qualquer outro nó, o poll encontra o trabalho na sua
próxima leitura do banco de dados, normalmente em até 250 ms.

## O que cada nó conta por conta própria {#what-each-node-counts-for-itself}

Estes limites não são compartilhados, então o total do cluster cresce com o número
de nós:

- **Polls em espera.** `DW_WORKER_LONG_POLL_MAX_CONCURRENT` e
  `DW_QUERY_TASK_POLL_MAX_CONCURRENT` limitam um nó.
- **Falhas de autenticação.** Cada nó conta as falhas vindas de um endereço de
  cliente e responde `429` depois de 30 em um minuto. `DW_AUTH_FAILURE_LIMIT` muda
  esse número. Atrás de um balanceador de carga, defina `DW_TRUSTED_PROXIES` com o
  endereço dele. Caso contrário, todos os clientes compartilham uma única
  contagem, porque o nó vê apenas o balanceador.

## O que todo o Server compartilha {#what-the-whole-server-shares}

Um ID de workflow pertence a um único namespace em todo o Server, não importa
quantos nós você execute. Se outro namespace já usa o ID, o início é recusado com
`workflow_id_reserved_in_namespace`. Se várias equipes compartilham um Server, use
prefixos diferentes nos IDs de cada uma. Consulte
[Escolhendo um ID fornecido por quem chama](./defining-workflows/starting-workflows.md#choosing-a-caller-supplied-id).

## Veja também {#see-also}

- [Implantações em cluster pequeno](./deployment.md#small-clustered-deployments)
- [Descubra o que um Server suporta](./polyglot/discover-server-support.md)
- [Monitoramento](./monitoring.md)
