---
sidebar_position: 2
title: Що підтримує кожен SDK
description: Функції, які є в усіх п’яти SDK Durable Workflow, відмінності між ними та версії мов, потрібні кожному SDK.
tags:
  - capabilities
  - compatibility
  - polyglot
keywords:
  - можливості Durable Workflow
  - Go PHP Python Rust TypeScript SDK
  - матриця функцій рушіїв workflow
---

import SdkSupport from '@site/src/components/SdkSupport';

# Що підтримує кожен SDK {#capability-index}

Усі п’ять SDK використовують той самий Server, і workflow однією мовою може
викликати activity та workflow іншою. Більшість функцій є в усіх SDK.

## Що вам потрібно {#supported-installable-channels}

| SDK | Працює з |
| --- | --- |
| [Go](./polyglot/go.md) | Go 1.26 або новіша версія |
| [PHP](./polyglot/php.md) | PHP 8.1 або новіша версія. Для Laravel 12 потрібна PHP 8.2 або новіша, а для Laravel 13 — PHP 8.3 або новіша |
| [Python](./polyglot/python.md) | Python 3.10 або новіша версія |
| [Rust](./polyglot/rust.md) | Rust 1.89 або новіша версія |
| [TypeScript](./polyglot/typescript.md) | Node.js 22.18 або новіша версія, Bun чи Deno. Клієнт працює також на Cloudflare Workers і в браузерах |

Поточні версії кожного наведено на сторінці [Які версії працюють
разом](./compatibility.md).

## В усіх п’яти SDK {#capability-and-sdk-floors}

| | |
| --- | --- |
| **Кроки** | [Activity](./defining-workflows/activities.md) з повторними спробами й лімітами часу, [дочірні workflow](./features/child-workflows.md), [кілька кроків одночасно або перегони між двома](./features/concurrency.md), [side effects](./features/side-effects.md) |
| **Очікування** | [Timer-и](./features/timers.md), [умови](./features/condition-waits.md), [розклади](./features/schedules.md) |
| **Повідомлення** | [Signal](./features/signals.md), [query](./features/queries.md), [update](./features/updates.md), [потоки повідомлень](./features/message-streams.md) |
| **Коли щось іде не так** | [Скасування](./features/cancel-and-terminate.md) з очищенням, [saga](./features/sagas.md), [repair і redrive](./failures-and-recovery.md) |
| **Довготривалі workflow** | [Маркери версій](./features/versioning.md), [continue-as-new](./features/continue-as-new.md), [build ID](./polyglot/worker-build-id-rollout.md#build-ids) |
| **Дані** | [Search attributes](./features/search-attributes.md), [memo](./features/memo.md), [великі значення](./features/external-payload-storage.md), [шифрування](./polyglot/payload-protection.md) |
| **Тести** | [Replay записаних запусків](./testing.md#service-sdk-replay) і тести з `dw server:start-dev` |

## Чим вони відрізняються {#differences}

Ці функції з’явилися пізніше або їх треба ввімкнути:

<SdkSupport features="local_activities worker_sessions sticky_execution update_validators service_calls timeout_cleanup_on_start" />

| | Go | PHP | Python | Rust | TypeScript |
| --- | --- | --- | --- | --- | --- |
| [Workflow Streams](./polyglot/workflow-streams.md) | Так | Так | Так | Так | Так |
| Виконати workflow [у тесті без Server](./testing.md) | Так | Так | Так | Так | Так |
| Прочитати час у workflow | Так | Так | Так | Так | Так |
| Зареєструвати [search attributes](./features/search-attributes.md) | Через `dw` | Так | Так | Через `dw` | Через `dw` |

Якщо функція потребує недавньої версії, на її сторінці вказано, якої саме.
Програма також може [запитати Server](./compatibility.md#ask-the-server), що він
підтримує.
