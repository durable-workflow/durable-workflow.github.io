---
sidebar_position: 13
title: Waterline і Server API
description: Які маршрути Server API стоять за кожною сторінкою й дією Waterline, для скриптів і панелей, яким потрібні ті самі дані.
tags:
  - Waterline
  - observability
  - API
  - reference
keywords:
  - API Waterline
  - операторські дії workflow
  - експорт історії
---

# Waterline і Server API {#waterline-and-the-server-api}

Waterline не має власного API. Його сторінки читають API Server, тож скрипт може
отримати все, що ви там бачите. Надсилайте з кожним запитом токен Server:

```bash
curl -H "Authorization: Bearer $TOKEN" http://localhost:8080/api/workflows
```

Маршрути, заголовки й ролі описує
[довідник Server API](./polyglot/server-api-reference.md). Для більшості завдань
коротший шлях — [CLI](./polyglot/cli.mdx) з `--json`.

## Що читає кожна сторінка {#pages}

| Сторінка Waterline | Маршрут Server |
| --- | --- |
| Панель огляду | `GET /api/system/operator-dashboard/bounded`, `GET /api/system/health` |
| Список workflow | `GET /api/workflows` |
| Окремий запуск | `GET /api/workflows/{id}/runs/{runId}` |
| Історія запуску | `GET /api/workflows/{id}/runs/{runId}/history` |
| Activity запуску | `GET /api/workflows/{id}/runs/{runId}/activities` |
| Чому запуск не рухається | `GET /api/workflows/{id}/runs/{runId}/debug` |
| Worker і черги | `GET /api/workers`, `GET /api/task-queues` |
| Розклади | `GET /api/schedules` |

Щоб зберегти історію запуску у файл, використовуйте
`GET /api/workflows/{id}/runs/{runId}/history/export`. Вона містить payload
запуску, тому поводьтеся з файлом як із production-даними.

## Що надсилає кожна дія {#actions}

| Дія | Маршрут Server |
| --- | --- |
| Query | `POST /api/workflows/{id}/query/{name}` |
| Signal | `POST /api/workflows/{id}/signal/{name}` |
| Update | `POST /api/workflows/{id}/update/{name}` |
| Скасування, припинення, відновлення, архівування | `POST /api/workflows/{id}/cancel` і так само з `terminate`, `repair` або `archive` |
| Повторний запуск (redrive) після збою | `POST /api/workflows/{id}/runs/{runId}/redrive` |

Глядач (`viewer`) може читати й надсилати query. Для решти дій потрібен токен
operator або admin.

Ваші скрипти досі викликають `/waterline/api/…` старого образу Waterline? Див.
[Скрипти й споживачі API](./waterline-migration.md#scripts-and-api-consumers)
у посібнику з переходу.
