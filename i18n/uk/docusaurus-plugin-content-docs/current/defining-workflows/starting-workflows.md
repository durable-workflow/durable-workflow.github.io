---
sidebar_position: 3
title: Запуск workflow
description: Запускайте екземпляри workflow асинхронно та додавайте аргументи, метадані видимості, бізнес-ключі й параметри запуску.
tags:
  - authoring
  - workflow-start
  - visibility
keywords:
  - запуск workflow
  - ідентифікатор екземпляра workflow
  - параметри запуску Durable Workflow
---

# Запуск workflow {#starting-workflows}

:::caution Вбудована бібліотека Laravel

Ця сторінка описує вбудовану бібліотеку Laravel (`durable-workflow/workflow`), яку заморожено: вона отримує виправлення безпеки, але не нові функції. Нові проєкти використовують сервісний режим; див. [Перенесення застосунку Laravel у сервісний режим](/docs/laravel-adoption/).

:::

Щоб запустити workflow, створіть його екземпляр, а потім викличте метод `start()`.

```php
use Workflow\V2\WorkflowStub;

$workflow = WorkflowStub::make(MyWorkflow::class);
$workflow->start();
```

Після запуску workflow асинхронно виконуватиме worker черги. Метод `start()`
повертається одразу й не блокує поточний запит.

Передавайте аргументи до методу `handle()` workflow через `start()`:

```php
$workflow->start($orderId);
```

За допомогою `StartOptions` можна додати мітки видимості, бізнес-ключ, memo або
тайм-аути. За потреби дивіться [параметри запуску](/docs/configuration/options#startoptions).
