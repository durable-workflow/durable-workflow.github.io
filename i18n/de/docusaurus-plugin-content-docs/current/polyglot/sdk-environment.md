---
sidebar_position: 5
title: SDK-Umgebungsvariablen
description: Die Namen der Umgebungsvariablen, die die SDKs für Go, PHP, Python, Rust und TypeScript und ihre Framework-Integrationen für Server-URL, Zugangsdaten, Namespace und Task-Queue lesen.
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
  - SDK-Umgebungsvariablen
---

# SDK-Umgebungsvariablen {#sdk-environment-variables}

Alle offiziellen SDKs und Framework-Integrationen verwenden dieselben Namen
für Umgebungsvariablen, um sich mit dem Server zu verbinden. Setzen Sie diese
Namen einmal, und jede Durable-Workflow-Anwendung kann sie lesen, unabhängig
von ihrer Sprache.

| Einstellung | Variable | Standardwert |
| --- | --- | --- |
| Server-URL | `DURABLE_WORKFLOW_SERVER_URL` | `http://localhost:8080` in den Framework-Integrationen |
| Gemeinsames Token | `DURABLE_WORKFLOW_AUTH_TOKEN` | keiner |
| Client-Token | `DURABLE_WORKFLOW_CLIENT_TOKEN` (optional) | `DURABLE_WORKFLOW_AUTH_TOKEN` |
| Worker-Token | `DURABLE_WORKFLOW_WORKER_TOKEN` (optional) | `DURABLE_WORKFLOW_AUTH_TOKEN` |
| Namespace | `DURABLE_WORKFLOW_NAMESPACE` | `default` |
| Task-Queue | `DURABLE_WORKFLOW_TASK_QUEUE` | der Standardwert des SDK oder der Integration |

Die Server-URL ist der reine Origin, etwa `https://workflow.example.com`. Den
Pfad `/api` ergänzen die SDKs selbst.

## Wie Werte aufgelöst werden {#resolution}

- Im Code übergebene Konfiguration hat immer Vorrang vor der Umgebung.
- Ein leerer Wert gilt als nicht gesetzt.
- `DURABLE_WORKFLOW_AUTH_TOKEN` ist ein Zugangsmerkmal für beide Rollen. Hat
  jede Rolle eigene Zugangsdaten, setzen Sie `DURABLE_WORKFLOW_CLIENT_TOKEN`
  für die Prozesse, die Workflows starten und abfragen, und
  `DURABLE_WORKFLOW_WORKER_TOKEN` für die Prozesse, die Aufgaben abholen. Ein
  rollenspezifisches Token ersetzt das gemeinsame Token nur für diese Rolle.
- Jeder Prozess braucht nur die Zugangsdaten seiner Rolle. Ein Webprozess kann
  ohne das Worker-Token laufen.

## Welche SDKs sie lesen {#sdk-support}

| SDK | Liest die Umgebung | Erstes Release mit diesen Namen |
| --- | --- | --- |
| Go | Die [Laravel-Go-Integration](./go.md#laravel-go). Das Kern-SDK liest keine Umgebung: Übergeben Sie die Werte an `client.Config` und `worker.Config`. | Laravel-Go-Integration v0.10.0 |
| PHP | Die [Laravel-Brücke](./php.md#laravel-and-symfony-bridges) über ihre veröffentlichte `config/durable-workflow.php`. Ein Framework-neutraler `Client` liest keine Umgebung. | PHP SDK 3.51.0 |
| Python | [`Client.from_env()`](https://python.durable-workflow.com/guides/client/#settings-from-the-environment) und `EnvironmentConfig.from_env()`. Wer `Client(...)` direkt erzeugt, liest keine Umgebung. | Python SDK 2.44.0 |
| Rust | Die [Integration `durable-workflow-laravel`](./rust-coming-from-laravel-workflows.md). Das Kern-SDK liest keine Umgebung: Übergeben Sie die Werte an `Client::builder`. | `durable-workflow-laravel` 0.7.0 |
| TypeScript | Keine. Übergeben Sie die Werte an `Client` und `Worker` und lesen Sie diese Namen bei Bedarf aus `process.env` oder dem Gegenstück Ihrer Laufzeit. | Nicht zutreffend |

Eine PHP-Laravel-Anwendung, deren `config/durable-workflow.php` von einem
früheren SDK-Release veröffentlicht wurde, liest weiterhin die Namen, mit denen
sie veröffentlicht wurde. Veröffentlichen Sie die Konfiguration erneut oder
übernehmen Sie die Einträge `runtime_url` und `namespace` aus der
Paketkonfiguration.

## Akzeptierte Aliase {#aliases}

Frühere Releases lasen einige Einstellungen unter anderen Namen. Diese Namen
werden weiterhin akzeptiert. Sind beide gesetzt, hat der Name aus der obigen
Tabelle Vorrang.

| Variable | Akzeptierter Alias |
| --- | --- |
| `DURABLE_WORKFLOW_SERVER_URL` | `DURABLE_WORKFLOW_RUNTIME_URL` |
| `DURABLE_WORKFLOW_AUTH_TOKEN` | `DURABLE_WORKFLOW_TOKEN` |
| `DURABLE_WORKFLOW_NAMESPACE` | `DURABLE_WORKFLOW_RUNTIME_NAMESPACE` |

Diese Namen lesen Anwendungen und Worker. Die eigenen `DW_*`-Einstellungen des
Servers stehen in der [Server-Konfigurationsreferenz](./server-config-reference.md),
die Einstellungen der `dw`-CLI im [CLI-Leitfaden](./cli.mdx#configure).
