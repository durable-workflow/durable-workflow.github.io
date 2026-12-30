---
sidebar_position: 2
title: O que cada SDK suporta
description: Os recursos que os cinco SDKs do Durable Workflow têm em comum, os que diferem e a versão da linguagem de que cada SDK precisa.
tags:
  - capabilities
  - compatibility
  - polyglot
keywords:
  - capacidades do Durable Workflow
  - SDK Go PHP Python Rust TypeScript
  - matriz de recursos de motores de workflow
---

import SdkSupport from '@site/src/components/SdkSupport';

# O que cada SDK suporta {#capability-index}

Os cinco SDKs usam o mesmo Server, e um workflow em uma linguagem pode chamar
atividades e workflows em outra. A maioria dos recursos existe em todos eles.

## O que você precisa ter {#supported-installable-channels}

| SDK | Funciona com |
| --- | --- |
| [Go](./polyglot/go.md) | Go 1.26 ou mais recente |
| [PHP](./polyglot/php.md) | PHP 8.1 ou mais recente. Para Laravel 12, PHP 8.2 ou mais recente, e para Laravel 13, PHP 8.3 ou mais recente |
| [Python](./polyglot/python.md) | Python 3.10 ou mais recente |
| [Rust](./polyglot/rust.md) | Rust 1.89 ou mais recente |
| [TypeScript](./polyglot/typescript.md) | Node.js 22.18 ou mais recente, Bun ou Deno. O cliente também funciona no Cloudflare Workers e em navegadores |

[Quais versões funcionam juntas](./compatibility.md) traz a versão atual de cada
um.

## Nos cinco SDKs {#capability-and-sdk-floors}

| | |
| --- | --- |
| **Etapas** | [Atividades](./defining-workflows/activities.md) com retentativas e timeouts, [workflows filhos](./features/child-workflows.md), [várias etapas ao mesmo tempo ou uma corrida entre duas](./features/concurrency.md), [efeitos colaterais](./features/side-effects.md) |
| **Espera** | [Temporizadores](./features/timers.md), [condições](./features/condition-waits.md), [agendamentos](./features/schedules.md) |
| **Mensagens** | [Sinais](./features/signals.md), [consultas](./features/queries.md), [atualizações](./features/updates.md), [fluxos de mensagens](./features/message-streams.md) |
| **Quando algo dá errado** | [Cancelamento](./features/cancel-and-terminate.md) com limpeza, [sagas](./features/sagas.md), [reparo e redrive](./failures-and-recovery.md) |
| **Workflows de longa duração** | [Marcadores de versão](./features/versioning.md), [continuar como novo](./features/continue-as-new.md), [build IDs](./polyglot/worker-build-id-rollout.md#build-ids) |
| **Dados** | [Atributos de busca](./features/search-attributes.md), [memos](./features/memo.md), [valores grandes](./features/external-payload-storage.md), [criptografia](./polyglot/payload-protection.md) |
| **Testes** | [Replay de execuções gravadas](./testing.md#service-sdk-replay) e testes com `dw server:start-dev` |

## Onde eles diferem {#differences}

Estes recursos chegaram depois ou precisam ser ativados:

<SdkSupport features="local_activities worker_sessions sticky_execution update_validators service_calls timeout_cleanup_on_start" />

| | Go | PHP | Python | Rust | TypeScript |
| --- | --- | --- | --- | --- | --- |
| [Streams de workflow](./polyglot/workflow-streams.md) | Sim | Sim | Sim | Sim | Sim |
| Executar um workflow [em um teste sem Server](./testing.md) | Sim | Sim | Sim | Sim | Sim |
| Ler a hora em um workflow | Sim | Sim | Sim | Sim | Sim |
| Registrar [atributos de busca](./features/search-attributes.md) | Com `dw` | Sim | Sim | Com `dw` | Com `dw` |

Se um recurso precisa de uma versão recente, a página dele informa qual. Um
programa também pode [perguntar ao Server](./compatibility.md#ask-the-server) o
que ele suporta.
