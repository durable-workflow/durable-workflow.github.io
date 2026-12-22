---
sidebar_position: 13
title: Waterline y la API de Server
description: Qué rutas de la API de Server hay detrás de cada página y acción de Waterline, para scripts y paneles que necesitan los mismos datos.
tags:
  - Waterline
  - observability
  - API
  - reference
keywords:
  - API de Waterline
  - acciones de operador de workflows
  - exportación del historial
---

# Waterline y la API de Server {#waterline-and-the-server-api}

Waterline no tiene una API propia. Sus páginas leen la API de Server, así que un script
puede obtener todo lo que ves en ellas. Envía un token de Server con cada solicitud:

```bash
curl -H "Authorization: Bearer $TOKEN" http://localhost:8080/api/workflows
```

La [referencia de la API de Server](./polyglot/server-api-reference.md) describe las
rutas, las cabeceras y los roles. Para la mayoría de las tareas es más corto usar la
[CLI](./polyglot/cli.mdx) con `--json`.

## Qué lee cada página {#pages}

| Página de Waterline | Ruta de Server |
| --- | --- |
| Panel | `GET /api/system/operator-dashboard/bounded`, `GET /api/system/health` |
| Workflows | `GET /api/workflows` |
| Una ejecución | `GET /api/workflows/{id}/runs/{runId}` |
| El historial de una ejecución | `GET /api/workflows/{id}/runs/{runId}/history` |
| Las actividades de una ejecución | `GET /api/workflows/{id}/runs/{runId}/activities` |
| Por qué no avanza una ejecución | `GET /api/workflows/{id}/runs/{runId}/debug` |
| Workers y colas | `GET /api/workers`, `GET /api/task-queues` |
| Programaciones | `GET /api/schedules` |

Para guardar el historial de una ejecución como archivo, usa
`GET /api/workflows/{id}/runs/{runId}/history/export`. Contiene los payloads de la
ejecución, así que trata el archivo como tus datos de producción.

## Qué envía cada acción {#actions}

| Acción | Ruta de Server |
| --- | --- |
| Consulta | `POST /api/workflows/{id}/query/{name}` |
| Señal | `POST /api/workflows/{id}/signal/{name}` |
| Actualización | `POST /api/workflows/{id}/update/{name}` |
| Cancelar, terminar, reparar, archivar | `POST /api/workflows/{id}/cancel`, y lo mismo con `terminate`, `repair` o `archive` |
| Hacer redrive de una ejecución fallida | `POST /api/workflows/{id}/runs/{runId}/redrive` |

Un viewer puede leer y enviar consultas. Las demás acciones necesitan un token operator
o admin.

¿Tus scripts todavía llaman a `/waterline/api/…` de la antigua imagen de Waterline?
Consulta
[Scripts y consumidores de la API](./waterline-migration.md#scripts-and-api-consumers)
en la guía de migración.
