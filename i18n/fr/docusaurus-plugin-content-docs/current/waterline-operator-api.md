---
sidebar_position: 13
title: Waterline et l'API du Server
description: Les routes de l'API du Server derrière chaque page et chaque action de Waterline, pour les scripts et tableaux de bord qui ont besoin des mêmes données.
tags:
  - Waterline
  - observability
  - API
  - reference
keywords:
  - API Waterline
  - actions opérateur de workflow
  - export d'historique
---

# Waterline et l'API du Server {#waterline-and-the-server-api}

Waterline n'a pas d'API propre. Ses pages lisent l'API du Server : un script peut
donc obtenir tout ce que vous y voyez. Envoyez un jeton Server avec chaque
requête :

```bash
curl -H "Authorization: Bearer $TOKEN" http://localhost:8080/api/workflows
```

La [référence de l'API Server](./polyglot/server-api-reference.md) décrit les
routes, les en-têtes et les rôles. Pour la plupart des tâches, la
[CLI](./polyglot/cli.mdx) avec `--json` est plus rapide.

## Ce que lit chaque page {#pages}

| Page Waterline | Route du Server |
| --- | --- |
| Tableau de bord | `GET /api/system/operator-dashboard/bounded`, `GET /api/system/health` |
| Workflows | `GET /api/workflows` |
| Une exécution | `GET /api/workflows/{id}/runs/{runId}` |
| L'historique d'une exécution | `GET /api/workflows/{id}/runs/{runId}/history` |
| Les activités d'une exécution | `GET /api/workflows/{id}/runs/{runId}/activities` |
| Pourquoi une exécution n'avance pas | `GET /api/workflows/{id}/runs/{runId}/debug` |
| Workers et files | `GET /api/workers`, `GET /api/task-queues` |
| Planifications | `GET /api/schedules` |

Pour enregistrer l'historique d'une exécution dans un fichier, utilisez
`GET /api/workflows/{id}/runs/{runId}/history/export`. Ce fichier contient les
payloads de l'exécution : traitez-le comme vos données de production.

## Ce qu'envoie chaque action {#actions}

| Action | Route du Server |
| --- | --- |
| Requête | `POST /api/workflows/{id}/query/{name}` |
| Signal | `POST /api/workflows/{id}/signal/{name}` |
| Mise à jour | `POST /api/workflows/{id}/update/{name}` |
| Annuler, terminer, réparer, archiver | `POST /api/workflows/{id}/cancel`, et de même avec `terminate`, `repair` ou `archive` |
| Relancer une exécution en échec (redrive) | `POST /api/workflows/{id}/runs/{runId}/redrive` |

Un lecteur (rôle `viewer`) peut consulter les données et envoyer des requêtes. Les
autres actions exigent un jeton opérateur ou administrateur.

Vos scripts appellent encore `/waterline/api/…` de l'ancienne image Waterline ?
Consultez [Scripts et consommateurs de l'API](./waterline-migration.md#scripts-and-api-consumers)
dans le guide de migration.
