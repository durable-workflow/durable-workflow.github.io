---
sidebar_position: 9.1
title: Використання Durable Workflow з агентом для програмування
description: Дайте агенту для програмування документацію, локальний Server і команду dw, щоб він міг самостійно писати, запускати, налагоджувати й відновлювати workflow.
tags:
  - ai
  - agents
  - operations
keywords:
  - агент durable workflow
  - налагодження workflow за допомогою AI
  - llms.txt
  - JSON-вивід dw
---

# Використання Durable Workflow з агентом для програмування {#agent-operating-loop}

Агент для програмування може самостійно писати, запускати й відновлювати
workflow. Йому потрібні три речі: документація, Server і команда `dw`.
Встановлювати плагін не треба.

## Підготовка {#prompt-shape}

1. [Встановіть `dw`](./polyglot/cli.mdx#install) на машині, де працює агент.
2. Додайте це до інструкцій агента, наприклад в `AGENTS.md` або `CLAUDE.md`:

   ```text
   This project uses Durable Workflow.
   Documentation: https://durable-workflow.com/llms.txt lists all pages,
   https://durable-workflow.com/llms-full.txt has them in one file.

   - Start a local Server with `dw server:start-dev`. Connect `dw` to it once:
     `dw env:set local --server=http://127.0.0.1:8080 --token=dev-token --make-default`
   - Use `dw` with --output=json. Don't parse its tables or the web page.
   - Workflow code must do the same on every replay. Network calls, files, random
     values and the time belong in activities.
   - Give every start a --workflow-id, so that a second try can't start a second run.
   - When a workflow is stuck, run `dw debug workflow <workflow-id> --output=json`
     before you change or repair anything.
   - After a change, run the workflow again with a new --workflow-id, and check its
     status and history.
   ```

Server, запущений через `dw server:start-dev`, доступний лише з цієї машини.
Якщо ви теж користуєтеся ним на ній, запустіть для агента окремий із
`--data-dir=./agent-data --port=8081` і вкажіть цей порт у рядку з
`dw env:set`. Ваші activity і тут роблять те саме, що й будь-де,
тож нехай агент використовує тестові облікові записи.

## Робота на справжньому Server {#2-discover-the-local-workflow-surface}

Дайте агенту власний токен із найменшою роллю, якої достатньо:

| Роль | Агент може |
| --- | --- |
| `viewer` | Переглядати workflow, історію та черги |
| `operator` | А також запускати, скасовувати й відновлювати workflow і надсилати їм signal |

`dw doctor --output=json` показує, чи правильні адреса, токен і версії.
Аргументи, результати й повідомлення про помилки можуть містити персональні
дані, і агент може їх прочитати.

## Чим він користується {#4-run-through-structured-handles}

| Завдання | Команда |
| --- | --- |
| Запустити workflow | `dw workflow:start --type=order --task-queue=orders --workflow-id=order-1042 --output=json` |
| Переглянути його статус і результат | `dw workflow:describe order-1042 --output=json` |
| Відповісти workflow, який чекає | `dw workflow:signal order-1042 approve --output=json` |
| З’ясувати, чому він завис | `dw debug workflow order-1042 --output=json` |
| Переглянути кожен крок | `dw workflow:history order-1042 --output=json` |
| Перевірити, чи є worker-и | `dw task-queue:describe orders --output=json` |
| Повторити заблокований крок після виправлення коду | `dw workflow:repair order-1042 --output=json` |

Усі команди мають сталі [коди завершення](./polyglot/cli.mdx#exit-codes). Те
саме можна зробити через [HTTP API](./polyglot/server-api-reference.md).

## Коли агент повідомляє про проблему {#6-report-with-contracts}

Просіть факти, які можна перевірити: ID workflow та ID запуску, статус, останню
помилку, чи слухає чергу якийсь worker, версії Server і SDK, а також що саме
змінив агент. За цими ID ви знайдете той самий запуск у
[Waterline](./monitoring.md#built-in-waterline).

## Створення власних інструментів для агентів {#mcp-tool-design}

Якщо ви робите з Durable Workflow інструменти для агента, наприклад в
MCP-сервері:

- Відокремте перегляд від змін: окремі інструменти й окремі токени.
- Повертайте ID і статуси так, як їх називає Server.
- Обмежте обсяг історії, який повертає інструмент.
- Ніколи не додавайте токен до опису чи результату.

Як запустити самого агента **як** workflow, щоб він пережив збій між двома
ітераціями, показують [шаблони workflow](./workflow-patterns.md).
