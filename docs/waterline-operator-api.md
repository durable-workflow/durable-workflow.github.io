---
sidebar_position: 13
title: Waterline and the Server API
description: Which Server API routes stand behind each Waterline page and action, for scripts and dashboards that need the same data.
tags:
  - Waterline
  - observability
  - API
  - reference
keywords:
  - Waterline API
  - workflow operator actions
  - history export
---

# Waterline and the Server API

Waterline has no API of its own. Its pages read the Server's API, so a script
can get everything that you see there. Send a Server token with each request:

```bash
curl -H "Authorization: Bearer $TOKEN" http://localhost:8080/api/workflows
```

The [Server API Reference](./polyglot/server-api-reference.md) describes the
routes, the headers and the roles. For most tasks the
[CLI](./polyglot/cli.mdx) with `--json` is shorter.

## What each page reads {#pages}

| Waterline page | Server route |
| --- | --- |
| Dashboard | `GET /api/system/operator-dashboard/bounded`, `GET /api/system/health` |
| Workflows | `GET /api/workflows` |
| One run | `GET /api/workflows/{id}/runs/{runId}` |
| A run's history | `GET /api/workflows/{id}/runs/{runId}/history` |
| A run's activities | `GET /api/workflows/{id}/runs/{runId}/activities` |
| Why a run doesn't move | `GET /api/workflows/{id}/runs/{runId}/debug` |
| Workers and queues | `GET /api/workers`, `GET /api/task-queues` |
| Schedules | `GET /api/schedules` |

To save a run's history as a file, use
`GET /api/workflows/{id}/runs/{runId}/history/export`. It contains the payloads
of the run, so treat the file like your production data.

## What each action sends {#actions}

| Action | Server route |
| --- | --- |
| Query | `POST /api/workflows/{id}/query/{name}` |
| Signal | `POST /api/workflows/{id}/signal/{name}` |
| Update | `POST /api/workflows/{id}/update/{name}` |
| Cancel, terminate, repair, archive | `POST /api/workflows/{id}/cancel`, and the same with `terminate`, `repair` or `archive` |
| Redrive a failed run | `POST /api/workflows/{id}/runs/{runId}/redrive` |

A viewer may read and send queries. The other actions need an operator or admin
token.

Do your scripts still call `/waterline/api/…` of the old Waterline image? See
[Scripts and API consumers](./waterline-migration.md#scripts-and-api-consumers)
in the migration guide.
