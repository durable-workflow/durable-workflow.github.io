---
sidebar_position: 5
title: Змінні середовища SDK
description: Назви змінних середовища, які SDK для Go, PHP, Python, Rust і TypeScript та їхні інтеграції з фреймворками читають для URL Server, облікових даних, namespace і task queue.
tags:
  - Go
  - PHP
  - Python
  - Rust
  - TypeScript
  - config
  - reference
keywords:
  - DURABLE_WORKFLOW_SERVER_URL
  - DURABLE_WORKFLOW_AUTH_TOKEN
  - DURABLE_WORKFLOW_NAMESPACE
  - DURABLE_WORKFLOW_TASK_QUEUE
  - змінні середовища SDK
---

# Змінні середовища SDK {#sdk-environment-variables}

Кожен офіційний SDK та кожна інтеграція з фреймворком використовують ті самі
назви змінних середовища для підключення до Server. Задайте ці назви один раз,
і будь-який застосунок Durable Workflow зможе їх прочитати, хоч якою мовою він
написаний.

| Параметр | Змінна | Типове значення |
| --- | --- | --- |
| URL Server | `DURABLE_WORKFLOW_SERVER_URL` | `http://localhost:8080` в інтеграціях із фреймворками |
| Спільний токен | `DURABLE_WORKFLOW_AUTH_TOKEN` | немає |
| Токен клієнта | `DURABLE_WORKFLOW_CLIENT_TOKEN` (необов'язково) | `DURABLE_WORKFLOW_AUTH_TOKEN` |
| Токен worker | `DURABLE_WORKFLOW_WORKER_TOKEN` (необов'язково) | `DURABLE_WORKFLOW_AUTH_TOKEN` |
| Namespace | `DURABLE_WORKFLOW_NAMESPACE` | `default` |
| Task queue | `DURABLE_WORKFLOW_TASK_QUEUE` | типове значення SDK або інтеграції |

URL Server — це лише origin, наприклад `https://workflow.example.com`. Шлях
`/api` SDK додають самі.

## Як визначаються значення {#resolution}

- Конфігурація, передана в коді, завжди має пріоритет над середовищем.
- Порожнє значення вважається незаданим.
- `DURABLE_WORKFLOW_AUTH_TOKEN` — це один credential для обох ролей. Якщо кожна
  роль має власний credential, задайте `DURABLE_WORKFLOW_CLIENT_TOKEN` для
  процесів, які запускають і переглядають workflow, та
  `DURABLE_WORKFLOW_WORKER_TOKEN` для процесів, які опитують завдання. Токен
  ролі замінює спільний токен лише для цієї ролі.
- Кожному процесу потрібні лише облікові дані його ролі. Вебпроцес може
  працювати без токена worker.

## Які SDK їх читають {#sdk-support}

| SDK | Що читає середовище | Перший випуск із цими назвами |
| --- | --- | --- |
| Go | [Інтеграція з Laravel Go](./go.md#laravel-go). Основний SDK не читає середовище: передайте значення в `client.Config` і `worker.Config`. | Інтеграція з Laravel Go v0.10.0 |
| PHP | [Міст Laravel](./php.md#laravel-and-symfony-bridges) через опублікований `config/durable-workflow.php`. `Client`, не прив'язаний до фреймворку, не читає середовище. | PHP SDK 3.51.0 |
| Python | [`Client.from_env()`](https://python.durable-workflow.com/guides/client/#settings-from-the-environment) і `EnvironmentConfig.from_env()`. Пряме створення `Client(...)` не читає середовище. | Python SDK 2.44.0 |
| Rust | [Інтеграція `durable-workflow-laravel`](./rust-coming-from-laravel-workflows.md). Основний SDK не читає середовище: передайте значення в `Client::builder`. | `durable-workflow-laravel` 0.7.0 |
| TypeScript | Жодних. Передайте значення в `Client` і `Worker`, за бажання читаючи ці назви з `process.env` або відповідника у вашому runtime. | Не застосовується |

Застосунок PHP Laravel, чий `config/durable-workflow.php` опубліковано
старішим випуском SDK, і далі читає назви, з якими його було опубліковано.
Опублікуйте конфігурацію повторно або скопіюйте її записи `runtime_url` і
`namespace` з конфігурації пакета.

## Допустимі псевдоніми {#aliases}

Старіші випуски читали деякі параметри під іншими назвами. Їх і далі
приймають. Якщо задано обидві, перевагу має назва з таблиці вище.

| Змінна | Допустимий псевдонім |
| --- | --- |
| `DURABLE_WORKFLOW_SERVER_URL` | `DURABLE_WORKFLOW_RUNTIME_URL` |
| `DURABLE_WORKFLOW_AUTH_TOKEN` | `DURABLE_WORKFLOW_TOKEN` |
| `DURABLE_WORKFLOW_NAMESPACE` | `DURABLE_WORKFLOW_RUNTIME_NAMESPACE` |

Це назви, які читають застосунки та workers. Власні параметри Server `DW_*`
наведено в [довіднику конфігурації Server](./server-config-reference.md), а
параметри CLI `dw` — у [посібнику CLI](./cli.mdx#configure).
