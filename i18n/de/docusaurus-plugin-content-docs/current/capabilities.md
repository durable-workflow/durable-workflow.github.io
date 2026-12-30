---
sidebar_position: 2
title: Was jedes SDK unterstützt
description: Welche Funktionen alle fünf Durable-Workflow-SDKs haben, worin sie sich unterscheiden und welche Sprachversion jedes SDK braucht.
tags:
  - capabilities
  - compatibility
  - polyglot
keywords:
  - Fähigkeiten von Durable Workflow
  - Go PHP Python Rust TypeScript SDK
  - Funktionsvergleich für Workflow-Engines
---

import SdkSupport from '@site/src/components/SdkSupport';

# Was jedes SDK unterstützt {#capability-index}

Alle fünf SDKs nutzen denselben Server, und ein Workflow in einer Sprache kann
Aktivitäten und Workflows in einer anderen aufrufen. Die meisten Funktionen gibt
es in allen.

## Was Sie brauchen {#supported-installable-channels}

| SDK | Läuft mit |
| --- | --- |
| [Go](./polyglot/go.md) | Go 1.26 oder neuer |
| [PHP](./polyglot/php.md) | PHP 8.1 oder neuer. Für Laravel 12 PHP 8.2 oder neuer, für Laravel 13 PHP 8.3 oder neuer |
| [Python](./polyglot/python.md) | Python 3.10 oder neuer |
| [Rust](./polyglot/rust.md) | Rust 1.89 oder neuer |
| [TypeScript](./polyglot/typescript.md) | Node.js 22.18 oder neuer, Bun oder Deno. Der Client läuft auch auf Cloudflare Workers und im Browser |

Die aktuelle Version von jedem steht unter [Welche Versionen
zusammenpassen](./compatibility.md).

## In allen fünf SDKs {#capability-and-sdk-floors}

| | |
| --- | --- |
| **Schritte** | [Aktivitäten](./defining-workflows/activities.md) mit Wiederholungen und Zeitlimits, [Kind-Workflows](./features/child-workflows.md), [mehrere Schritte gleichzeitig oder ein Wettlauf zwischen zweien](./features/concurrency.md), [Seiteneffekte](./features/side-effects.md) |
| **Warten** | [Timer](./features/timers.md), [Bedingungen](./features/condition-waits.md), [Zeitpläne](./features/schedules.md) |
| **Nachrichten** | [Signale](./features/signals.md), [Abfragen](./features/queries.md), [Updates](./features/updates.md), [Nachrichtenströme](./features/message-streams.md) |
| **Wenn etwas schiefgeht** | [Abbruch](./features/cancel-and-terminate.md) mit Aufräumen, [Sagas](./features/sagas.md), [Repair und Redrive](./failures-and-recovery.md) |
| **Langlebige Workflows** | [Versionsmarker](./features/versioning.md), [Fortsetzen als neuer Lauf](./features/continue-as-new.md), [Build-IDs](./polyglot/worker-build-id-rollout.md#build-ids) |
| **Daten** | [Suchattribute](./features/search-attributes.md), [Memos](./features/memo.md), [große Werte](./features/external-payload-storage.md), [Verschlüsselung](./polyglot/payload-protection.md) |
| **Tests** | [Replay aufgezeichneter Läufe](./testing.md#service-sdk-replay) und Tests gegen `dw server:start-dev` |

## Worin sie sich unterscheiden {#differences}

Diese Funktionen kamen später hinzu oder müssen eingeschaltet werden:

<SdkSupport features="local_activities worker_sessions sticky_execution update_validators service_calls timeout_cleanup_on_start" />

| | Go | PHP | Python | Rust | TypeScript |
| --- | --- | --- | --- | --- | --- |
| [Workflow-Streams](./polyglot/workflow-streams.md) | Ja | Ja | Ja | Ja | Ja |
| Einen Workflow [im Test ohne Server](./testing.md) ausführen | Ja | Ja | Ja | Ja | Ja |
| Die Uhrzeit in einem Workflow lesen | Ja | Ja | Ja | Ja | Ja |
| [Suchattribute](./features/search-attributes.md) registrieren | Mit `dw` | Ja | Ja | Mit `dw` | Mit `dw` |

Braucht eine Funktion eine neuere Version, steht auf ihrer Seite, welche. Ein
Programm kann auch [den Server fragen](./compatibility.md#ask-the-server), was
er unterstützt.
