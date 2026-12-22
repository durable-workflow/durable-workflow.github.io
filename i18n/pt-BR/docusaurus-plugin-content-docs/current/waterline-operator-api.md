---
sidebar_position: 13
title: Waterline e a API do Server
description: Quais rotas da API do Server estão por trás de cada página e ação do Waterline, para scripts e painéis que precisam dos mesmos dados.
tags:
  - Waterline
  - observability
  - API
  - reference
keywords:
  - API do Waterline
  - ações do operador de workflow
  - exportação de histórico
---

# Waterline e a API do Server {#waterline-and-the-server-api}

O Waterline não tem uma API própria. Suas páginas leem a API do Server, então um
script pode obter tudo o que você vê ali. Envie um token do Server em cada
requisição:

```bash
curl -H "Authorization: Bearer $TOKEN" http://localhost:8080/api/workflows
```

A [Referência da API do Server](./polyglot/server-api-reference.md) descreve as
rotas, os cabeçalhos e os papéis. Para a maioria das tarefas, a
[CLI](./polyglot/cli.mdx) com `--json` é o caminho mais curto.

## O que cada página lê {#pages}

| Página do Waterline | Rota do Server |
| --- | --- |
| Painel | `GET /api/system/operator-dashboard/bounded`, `GET /api/system/health` |
| Workflows | `GET /api/workflows` |
| Uma execução | `GET /api/workflows/{id}/runs/{runId}` |
| Histórico de uma execução | `GET /api/workflows/{id}/runs/{runId}/history` |
| Atividades de uma execução | `GET /api/workflows/{id}/runs/{runId}/activities` |
| Por que uma execução não avança | `GET /api/workflows/{id}/runs/{runId}/debug` |
| Workers e filas | `GET /api/workers`, `GET /api/task-queues` |
| Agendamentos | `GET /api/schedules` |

Para salvar o histórico de uma execução em um arquivo, use
`GET /api/workflows/{id}/runs/{runId}/history/export`. Ele contém os payloads da
execução, então trate o arquivo como seus dados de produção.

## O que cada ação envia {#actions}

| Ação | Rota do Server |
| --- | --- |
| Consulta | `POST /api/workflows/{id}/query/{name}` |
| Sinal | `POST /api/workflows/{id}/signal/{name}` |
| Atualização | `POST /api/workflows/{id}/update/{name}` |
| Cancelar, terminar, reparar, arquivar | `POST /api/workflows/{id}/cancel`, e o mesmo com `terminate`, `repair` ou `archive` |
| Reenviar uma execução que falhou | `POST /api/workflows/{id}/runs/{runId}/redrive` |

Um viewer pode ler e enviar consultas. As outras ações exigem um token operator
ou admin.

Seus scripts ainda chamam `/waterline/api/…` da antiga imagem do Waterline? Veja
[Scripts e consumidores da API](./waterline-migration.md#scripts-and-api-consumers)
no guia de migração.
