---
sidebar_position: 2
title: Qué admite cada SDK
description: Las funciones que tienen los cinco SDK de Durable Workflow, las que difieren y la versión del lenguaje que necesita cada SDK.
tags:
  - capabilities
  - compatibility
  - polyglot
keywords:
  - capacidades de Durable Workflow
  - SDK de Go PHP Python Rust TypeScript
  - matriz de funciones de motores de workflows
---

import SdkSupport from '@site/src/components/SdkSupport';

# Qué admite cada SDK {#capability-index}

Los cinco SDK usan el mismo Server, y un workflow en un lenguaje puede llamar a
actividades y workflows en otro. La mayoría de las funciones están en todos.

## Qué necesitas {#supported-installable-channels}

| SDK | Funciona con |
| --- | --- |
| [Go](./polyglot/go.md) | Go 1.26 o posterior |
| [PHP](./polyglot/php.md) | PHP 8.1 o posterior. Para Laravel 12, PHP 8.2 o posterior, y para Laravel 13, PHP 8.3 o posterior |
| [Python](./polyglot/python.md) | Python 3.10 o posterior |
| [Rust](./polyglot/rust.md) | Rust 1.89 o posterior |
| [TypeScript](./polyglot/typescript.md) | Node.js 22.18 o posterior, Bun o Deno. El cliente también funciona en Cloudflare Workers y en navegadores |

[Qué versiones funcionan juntas](./compatibility.md) indica la versión actual de
cada uno.

## En los cinco SDK {#capability-and-sdk-floors}

| | |
| --- | --- |
| **Pasos** | [Actividades](./defining-workflows/activities.md) con reintentos y tiempos límite, [workflows hijos](./features/child-workflows.md), [varios pasos a la vez o una carrera entre dos](./features/concurrency.md), [efectos secundarios](./features/side-effects.md) |
| **Esperas** | [Temporizadores](./features/timers.md), [condiciones](./features/condition-waits.md), [programaciones](./features/schedules.md) |
| **Mensajes** | [Señales](./features/signals.md), [consultas](./features/queries.md), [actualizaciones](./features/updates.md), [flujos de mensajes](./features/message-streams.md) |
| **Cuando algo sale mal** | [Cancelación](./features/cancel-and-terminate.md) con limpieza, [sagas](./features/sagas.md), [reparación y redrive](./failures-and-recovery.md) |
| **Workflows de larga vida** | [Marcadores de versión](./features/versioning.md), [continuar como nueva ejecución](./features/continue-as-new.md), [ID de compilación](./polyglot/worker-build-id-rollout.md#build-ids) |
| **Datos** | [Atributos de búsqueda](./features/search-attributes.md), [memos](./features/memo.md), [valores grandes](./features/external-payload-storage.md), [cifrado](./polyglot/payload-protection.md) |
| **Pruebas** | [Reproducción de ejecuciones registradas](./testing.md#service-sdk-replay) y pruebas contra `dw server:start-dev` |

## En qué se diferencian {#differences}

Estas funciones llegaron más tarde o hay que activarlas:

<SdkSupport features="local_activities worker_sessions sticky_execution update_validators service_calls timeout_cleanup_on_start" />

| | Go | PHP | Python | Rust | TypeScript |
| --- | --- | --- | --- | --- | --- |
| [Flujos de salida de workflows](./polyglot/workflow-streams.md) | Sí | Sí | Sí | Sí | Sí |
| Ejecutar un workflow [en una prueba sin Server](./testing.md) | Sí | Sí | Sí | Sí | Sí |
| Leer la hora en un workflow | Sí | Sí | Sí | Sí | Sí |
| Registrar [atributos de búsqueda](./features/search-attributes.md) | Con `dw` | Sí | Sí | Con `dw` | Con `dw` |

Si una función necesita una versión reciente, su página indica cuál. Un programa
también puede [preguntar al Server](./compatibility.md#ask-the-server) qué
admite.
