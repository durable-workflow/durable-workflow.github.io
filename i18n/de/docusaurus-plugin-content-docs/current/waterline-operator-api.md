---
sidebar_position: 13
title: Waterline und die Server-API
description: Welche Routen der Server-API hinter den Seiten und Aktionen von Waterline stehen, für Skripte und Dashboards, die dieselben Daten brauchen.
tags:
  - Waterline
  - observability
  - API
  - reference
keywords:
  - Waterline API
  - Workflow-Operatoraktionen
  - Historienexport
---

# Waterline und die Server-API {#waterline-and-the-server-api}

Waterline hat keine eigene API. Seine Seiten lesen die API des Servers. Ein Skript
kommt also an alles heran, was Sie dort sehen. Senden Sie mit jeder Anfrage ein
Server-Token:

```bash
curl -H "Authorization: Bearer $TOKEN" http://localhost:8080/api/workflows
```

Die [Server-API-Referenz](./polyglot/server-api-reference.md) beschreibt die
Routen, die Header und die Rollen. Für die meisten Aufgaben ist die
[CLI](./polyglot/cli.mdx) mit `--json` der kürzere Weg.

## Was jede Seite liest {#pages}

| Waterline-Seite | Server-Route |
| --- | --- |
| Dashboard | `GET /api/system/operator-dashboard/bounded`, `GET /api/system/health` |
| Workflows | `GET /api/workflows` |
| Ein Lauf | `GET /api/workflows/{id}/runs/{runId}` |
| Historie eines Laufs | `GET /api/workflows/{id}/runs/{runId}/history` |
| Aktivitäten eines Laufs | `GET /api/workflows/{id}/runs/{runId}/activities` |
| Warum ein Lauf nicht vorankommt | `GET /api/workflows/{id}/runs/{runId}/debug` |
| Worker und Queues | `GET /api/workers`, `GET /api/task-queues` |
| Zeitpläne | `GET /api/schedules` |

Um die Historie eines Laufs als Datei zu speichern, verwenden Sie
`GET /api/workflows/{id}/runs/{runId}/history/export`. Die Datei enthält die
Payloads des Laufs. Behandeln Sie sie deshalb wie Ihre Produktionsdaten.

## Was jede Aktion sendet {#actions}

| Aktion | Server-Route |
| --- | --- |
| Abfrage | `POST /api/workflows/{id}/query/{name}` |
| Signal | `POST /api/workflows/{id}/signal/{name}` |
| Update | `POST /api/workflows/{id}/update/{name}` |
| Abbrechen, terminieren, reparieren, archivieren | `POST /api/workflows/{id}/cancel`, und ebenso mit `terminate`, `repair` oder `archive` |
| Redrive eines fehlgeschlagenen Laufs | `POST /api/workflows/{id}/runs/{runId}/redrive` |

Ein Viewer darf lesen und Abfragen senden. Die anderen Aktionen brauchen ein
Operator- oder Admin-Token.

Rufen Ihre Skripte noch `/waterline/api/…` des alten Waterline-Images auf? Dann
lesen Sie [Skripte und API-Nutzer](./waterline-migration.md#scripts-and-api-consumers)
im Migrationsleitfaden.
