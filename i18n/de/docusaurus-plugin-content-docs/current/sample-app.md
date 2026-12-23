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
| [`php-laravel`](https://github.com/durable-workflow/sample-app/tree/main/apps/php-laravel) | PHP | Laravel |
| [`python-django`](https://github.com/durable-workflow/sample-app/tree/main/apps/python-django) | Python | Django |
| [`rust-axum`](https://github.com/durable-workflow/sample-app/tree/main/apps/rust-axum) | Rust | axum |
| [`rust-laravel`](https://github.com/durable-workflow/sample-app/tree/main/apps/rust-laravel) | Rust | Laravel for Rust |
| [`typescript-fastify`](https://github.com/durable-workflow/sample-app/tree/main/apps/typescript-fastify) | TypeScript | Fastify |

Jeder Workflow macht außerdem rückgängig, was er bereits getan hat. Wenn die Zahlung fehlschlägt oder die Bestellung storniert wird, gibt er den reservierten Bestand frei. Siehe [Sagas](/docs/features/sagas/).

Klonen Sie das Repository oder [öffnen Sie es in GitHub Codespaces](https://codespaces.new/durable-workflow/sample-app?quickstart=1&ref=main) und starten Sie dann eine Anwendung mit `scripts/dev`:

```bash
scripts/dev list           # the apps and their ports
scripts/dev python-django  # the Server, then the app and its worker
```

Der Server stellt unter `http://localhost:8080/waterline/` auch Waterline bereit, die Workflow-Oberfläche. Melden Sie sich mit dem Token `dev-token` an.

Das Repository enthält außerdem einen [Worker in bash, curl und jq](https://github.com/durable-workflow/sample-app/tree/main/scaffold), erstellt mit [`dw scaffold`](/docs/polyglot/cli-reference/#scaffold). Er zeigt, dass jede Sprache, die HTTP beherrscht, Workflows ausführen kann. Er führt denselben Bestell-Workflow aus, aber ohne Webseite. Nach einer fehlgeschlagenen Zahlung oder einer Stornierung gibt er den Bestand nicht frei, denn dafür braucht es ein SDK. Starten Sie ihn mit `scripts/dev scaffold`.

Die README jeder Anwendung nennt die Dateien, die Sie zuerst lesen sollten. Die [README der Anwendungen](https://github.com/durable-workflow/sample-app/blob/main/apps/README.md) beschreibt das gemeinsame Szenario und den Vertrag, den jede Anwendung implementiert. Für einen ersten Workflow mit einem SDK verwenden Sie den [Schnellstart](/docs/quickstart/).
