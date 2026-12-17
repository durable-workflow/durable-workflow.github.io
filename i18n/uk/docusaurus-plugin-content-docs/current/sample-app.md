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
| [`php-laravel`](https://github.com/durable-workflow/sample-app/tree/main/apps/php-laravel) | PHP | Laravel, сервісний режим |
| [`python-django`](https://github.com/durable-workflow/sample-app/tree/main/apps/python-django) | Python | Django |
| [`rust-axum`](https://github.com/durable-workflow/sample-app/tree/main/apps/rust-axum) | Rust | axum |
| [`rust-laravel`](https://github.com/durable-workflow/sample-app/tree/main/apps/rust-laravel) | Rust | Laravel for Rust |

Клонуйте репозиторій або
[відкрийте його в GitHub Codespaces](https://codespaces.new/durable-workflow/sample-app?quickstart=1&ref=main),
а потім запустіть застосунок через `scripts/dev`:

```bash
scripts/dev list           # the apps and their ports
scripts/dev python-django  # Server + Waterline, then the app and its worker
```

README кожного застосунку перелічує файли, з яких варто почати читання.
[README каталогу apps](https://github.com/durable-workflow/sample-app/blob/main/apps/README.md)
описує спільний сценарій і контракт, який реалізує кожен застосунок. Щоб
написати перший workflow в одному SDK, скористайтеся
[швидким стартом Durable Workflow 2.0](/docs/quickstart/).
