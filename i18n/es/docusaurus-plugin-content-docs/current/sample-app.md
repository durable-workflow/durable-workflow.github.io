---
sidebar_position: 8
tags:
  - sample-app
  - Laravel
  - message-streams
  - Waterline
keywords:
  - aplicación de ejemplo
  - consumidor Laravel
  - ejemplo de workflow de IA
  - panel de Waterline
---

# Aplicación de ejemplo {#sample-app}

https://github.com/durable-workflow/sample-app

La aplicación de ejemplo contiene aplicaciones estándar, una por cada lenguaje
y framework. Cada aplicación usa el SDK de Durable Workflow de su lenguaje contra
un Durable Workflow Server, y todas implementan el mismo workflow de aprobación
de pedidos, de modo que puedes compararlas.

| Aplicación | Lenguaje | Framework |
| --- | --- | --- |
| [`go-laravel`](https://github.com/durable-workflow/sample-app/tree/main/apps/go-laravel) | Go | Laravel para Go |
| [`go-nethttp`](https://github.com/durable-workflow/sample-app/tree/main/apps/go-nethttp) | Go | `net/http` |
| [`php-laravel`](https://github.com/durable-workflow/sample-app/tree/main/apps/php-laravel) | PHP | Laravel, modo servicio |
| [`python-django`](https://github.com/durable-workflow/sample-app/tree/main/apps/python-django) | Python | Django |
| [`rust-axum`](https://github.com/durable-workflow/sample-app/tree/main/apps/rust-axum) | Rust | axum |
| [`rust-laravel`](https://github.com/durable-workflow/sample-app/tree/main/apps/rust-laravel) | Rust | Laravel para Rust |

Clona el repositorio o
[ábrelo en GitHub Codespaces](https://codespaces.new/durable-workflow/sample-app?quickstart=1&ref=main)
y ejecuta una aplicación con `scripts/dev`:

```bash
scripts/dev list           # the apps and their ports
scripts/dev python-django  # Server + Waterline, then the app and its worker
```

El README de cada aplicación indica qué archivos leer primero. El
[README de las aplicaciones](https://github.com/durable-workflow/sample-app/blob/main/apps/README.md)
describe el escenario compartido y el contrato que implementa cada aplicación.
Para un primer workflow con un SDK, usa el
[inicio rápido de Durable Workflow 2.0](/docs/quickstart/).
