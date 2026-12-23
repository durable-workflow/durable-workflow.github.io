---
sidebar_position: 8
tags:
  - sample-app
  - Laravel
  - message-streams
  - Waterline
keywords:
  - sample app
  - застосунок Laravel
  - приклад workflow AI
  - панель Waterline
---

# Приклад застосунку {#sample-app}

https://github.com/durable-workflow/sample-app

Sample App містить стандартні застосунки, по одному для кожної мови та
фреймворку. Кожен застосунок використовує Durable Workflow SDK своєї мови
разом із Durable Workflow Server, і всі вони реалізують той самий workflow
схвалення замовлення, тож їх можна порівнювати.

| Застосунок | Мова | Фреймворк |
| --- | --- | --- |
| [`go-laravel`](https://github.com/durable-workflow/sample-app/tree/main/apps/go-laravel) | Go | Laravel for Go |
| [`go-nethttp`](https://github.com/durable-workflow/sample-app/tree/main/apps/go-nethttp) | Go | `net/http` |
| [`php-laravel`](https://github.com/durable-workflow/sample-app/tree/main/apps/php-laravel) | PHP | Laravel |
| [`python-django`](https://github.com/durable-workflow/sample-app/tree/main/apps/python-django) | Python | Django |
| [`rust-axum`](https://github.com/durable-workflow/sample-app/tree/main/apps/rust-axum) | Rust | axum |
| [`rust-laravel`](https://github.com/durable-workflow/sample-app/tree/main/apps/rust-laravel) | Rust | Laravel for Rust |
| [`typescript-fastify`](https://github.com/durable-workflow/sample-app/tree/main/apps/typescript-fastify) | TypeScript | Fastify |

Кожен workflow також скасовує те, що вже зробив. Якщо оплата не вдалася або
замовлення скасовано, він звільняє зарезервований товар. Див.
[Saga](/docs/features/sagas/).

Клонуйте репозиторій або
[відкрийте його в GitHub Codespaces](https://codespaces.new/durable-workflow/sample-app?quickstart=1&ref=main),
а потім запустіть застосунок через `scripts/dev`:

```bash
scripts/dev list           # the apps and their ports
scripts/dev python-django  # the Server, then the app and its worker
```

Server також надає Waterline, інтерфейс для workflow, за адресою
`http://localhost:8080/waterline/`. Увійдіть із токеном `dev-token`.

У репозиторії також є [worker на bash, curl і
jq](https://github.com/durable-workflow/sample-app/tree/main/scaffold),
створений за допомогою [`dw scaffold`](/docs/polyglot/cli-reference/#scaffold).
Він показує, що будь-яка мова, яка вміє працювати з HTTP, може виконувати
workflow. Він виконує той самий workflow замовлення, але без вебсторінки. Після
невдалої оплати чи скасування він не звільняє товар, бо для цього потрібен SDK.
Запустіть його командою `scripts/dev scaffold`.

README кожного застосунку перелічує файли, з яких варто почати читання.
[README каталогу apps](https://github.com/durable-workflow/sample-app/blob/main/apps/README.md)
описує спільний сценарій і контракт, який реалізує кожен застосунок. Щоб
написати перший workflow в одному SDK, скористайтеся
[швидким стартом](/docs/quickstart/).
