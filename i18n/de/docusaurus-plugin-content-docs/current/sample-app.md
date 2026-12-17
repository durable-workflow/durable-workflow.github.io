---
sidebar_position: 8
tags:
  - sample-app
  - Laravel
  - message-streams
  - Waterline
keywords:
  - Beispielanwendung
  - Laravel-Verbraucher
  - KI-Workflow-Beispiel
  - Waterline-Dashboard
---

# Beispielanwendung {#sample-app}

https://github.com/durable-workflow/sample-app

Die Beispielanwendung enthält Standardanwendungen, je eine pro Sprache und Framework. Jede Anwendung nutzt das Durable-Workflow-SDK ihrer Sprache mit einem Durable Workflow Server, und alle implementieren denselben Bestellfreigabe-Workflow, sodass Sie sie vergleichen können.

| Anwendung | Sprache | Framework |
| --- | --- | --- |
| [`go-laravel`](https://github.com/durable-workflow/sample-app/tree/main/apps/go-laravel) | Go | Laravel for Go |
| [`go-nethttp`](https://github.com/durable-workflow/sample-app/tree/main/apps/go-nethttp) | Go | `net/http` |
| [`php-laravel`](https://github.com/durable-workflow/sample-app/tree/main/apps/php-laravel) | PHP | Laravel, Dienstmodus |
| [`python-django`](https://github.com/durable-workflow/sample-app/tree/main/apps/python-django) | Python | Django |
| [`rust-axum`](https://github.com/durable-workflow/sample-app/tree/main/apps/rust-axum) | Rust | axum |
| [`rust-laravel`](https://github.com/durable-workflow/sample-app/tree/main/apps/rust-laravel) | Rust | Laravel for Rust |

Klonen Sie das Repository oder [öffnen Sie es in GitHub Codespaces](https://codespaces.new/durable-workflow/sample-app?quickstart=1&ref=main) und starten Sie dann eine Anwendung mit `scripts/dev`:

```bash
scripts/dev list           # the apps and their ports
scripts/dev python-django  # Server + Waterline, then the app and its worker
```

Die README jeder Anwendung nennt die Dateien, die Sie zuerst lesen sollten. Die [README der Anwendungen](https://github.com/durable-workflow/sample-app/blob/main/apps/README.md) beschreibt das gemeinsame Szenario und den Vertrag, den jede Anwendung implementiert. Für einen ersten Workflow mit einem SDK verwenden Sie den [Durable-Workflow-2.0-Schnellstart](/docs/quickstart/).
