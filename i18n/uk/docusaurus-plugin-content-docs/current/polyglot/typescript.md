---
sidebar_position: 10
title: TypeScript SDK
description: Встановіть TypeScript SDK, запустіть і протестуйте повний worker для справжнього сервісу та дізнайтеся, що в TypeScript інакше.
tags:
  - TypeScript
  - SDK
  - workers
  - polyglot
keywords:
  - TypeScript SDK
  - '@durable-workflow/sdk'
  - TypeScript worker
  - workflow у Node.js
  - npm
---

# TypeScript SDK {#typescript-sdk}

Якщо ви тільки починаєте, спершу пройдіть [швидкий
старт](/docs/quickstart/#choose-one-language) і [ваш другий
workflow](/docs/second-workflow/), обидва на TypeScript. На цій сторінці
наведено повний worker для справжнього сервісу й описано, що в TypeScript
інакше. Усі функції й типи містить [документація TypeScript
SDK](https://typescript.durable-workflow.com/).

## Встановлення {#install}

Спершу створіть проєкт у порожньому каталозі. З `type=module` Node.js читає ваші
файли як модулі ES:

```bash
npm init -y
npm pkg set type=module
%%artifact.typescriptNpmInstallCommand%%
```

| Середовище виконання | Що в ньому працює |
| --- | --- |
| Node.js 22.18 або новіший, Bun, Deno | Worker-и та клієнти |
| Cloudflare Workers, Vercel Edge Functions, браузери | Клієнт |

Node.js виконує файли TypeScript напряму. Для редактора й перевірки типів через
`npx tsc` встановіть два пакети та збережіть цей файл:

```bash
npm install --save-dev typescript @types/node
```

```json title="tsconfig.json"
{
  "compilerOptions": {
    "module": "nodenext",
    "target": "es2023",
    "types": ["node"],
    "strict": true,
    "noEmit": true,
    "allowImportingTsExtensions": true,
    "erasableSyntaxOnly": true
  }
}
```

Якщо ваша збірка створює JavaScript, замініть `noEmit` на `outDir`, а
`allowImportingTsExtensions` на `"rewriteRelativeImportExtensions": true`.

## Підключення й запуск worker {#worker}

Помістіть workflow та визначення його activity в один файл. Його імпортують і
worker-и, і клієнти:

```ts title="orders.ts"
import { defineActivity, defineWorkflow } from '@durable-workflow/sdk/workflow';

export type Order = { order_id: string };

export const ship = defineActivity<[order: Order], string>('orders.ship', {
  startToCloseTimeout: 30,
  retryPolicy: { maxAttempts: 5, backoffSeconds: [2] },
});

export const processOrder = defineWorkflow('orders.process', async (ctx, order: Order) => {
  return await ctx.activity(ship, order);
});
```

Сам SDK не читає змінних середовища. Читайте їх у своїй програмі, використовуючи
[спільні для всіх SDK назви](./sdk-environment.md):

```ts title="worker.ts"
import { implementActivity, Worker } from '@durable-workflow/sdk/worker';
import { processOrder, ship } from './orders.ts';

const worker = new Worker({
  endpoint: process.env.DURABLE_WORKFLOW_SERVER_URL ?? 'http://localhost:8080',
  token: process.env.DURABLE_WORKFLOW_AUTH_TOKEN,
  namespace: process.env.DURABLE_WORKFLOW_NAMESPACE ?? 'default',
  taskQueue: 'orders',
  workflows: [processOrder],
  activities: [
    implementActivity(ship, async (_ctx, order) => `label for ${order.order_id}`),
  ],
});

const stop = new AbortController();
process.once('SIGINT', () => stop.abort());
process.once('SIGTERM', () => stop.abort());
await worker.run({ signal: stop.signal });
```

Ця програма запускає замовлення й чекає на його результат:

```ts title="start.ts"
import { Client } from '@durable-workflow/sdk/client';
import { processOrder } from './orders.ts';

const client = new Client({
  endpoint: process.env.DURABLE_WORKFLOW_SERVER_URL ?? 'http://localhost:8080',
  token: process.env.DURABLE_WORKFLOW_AUTH_TOKEN,
  namespace: process.env.DURABLE_WORKFLOW_NAMESPACE ?? 'default',
});

const handle = await client.start(processOrder, {
  workflowId: 'order-1042',
  taskQueue: 'orders',
  args: [{ order_id: 'order-1042' }],
});
console.log(await handle.result());
```

Запустіть `node worker.ts` в одному терміналі, а `node start.ts` в іншому.

- **Назви:** значення мають саме `orders.process` і `orders.ship`. Константи
  можна перейменувати, а worker іншою мовою може використовувати ті самі назви.
- **Скільки виконується одночасно:** типово чотири завдання workflow і вісім
  activity.
- **Зупинка:** після Ctrl+C або `SIGTERM` worker не бере нових завдань і дає
  поточним activity 25 секунд на завершення. Цей час змінює
  `activityShutdownGraceMs`. Час очікування зупинки у вашого контейнера має бути
  довшим, ніж у worker.

## Тестування {#testing}

Цей тест не потребує ні Server, ні worker. Activity замінено функцією, а
очікування на зразок `ctx.sleep()` не забирає часу:

```ts title="orders.test.ts"
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { WorkflowTestEnvironment } from '@durable-workflow/sdk/testing';
import { processOrder, ship } from './orders.ts';

test('an order gets its label', async () => {
  const env = new WorkflowTestEnvironment();
  env.mockActivity(ship, (_ctx, order) => `label for ${order.order_id}`);

  const handle = await env.start(processOrder, { args: [{ order_id: 'order-7' }] });
  assert.equal(await handle.result(), 'label for order-7');
});
```

Запустіть його через `node --test`. На сторінці [Тестування](../testing.md)
показано, як тестувати signal, довгі очікування й невдачі та як перевіряти
змінений код на записаному запуску.

## Що в TypeScript інакше {#differences}

### Код, що витримує replay {#define}

Після перезапуску worker виконує ваш workflow знову від початку, із записаними
результатами. При цьому він має пройти ті самі кроки в тому самому порядку. У
workflow пишіть:

| Замість | Це |
| --- | --- |
| `Date.now()`, `new Date()` | `ctx.now()` |
| `Math.random()`, `crypto.randomUUID()` | `await ctx.sideEffect(() => …)` |
| `setTimeout` | `await ctx.sleep(…)` |
| `fetch`, файли, база даних | activity |

`Promise.all`, `Promise.allSettled`, `Promise.race` і `Promise.any` працюють із
кроками, і кожна гілка може мати їх кілька. Використовуйте `ctx.all` або
`ctx.race`, якщо чекаєте на умову, якщо після помилки одного кроку решту треба
скасувати або якщо в історії має бути видно, який крок переміг.

Перш ніж змінювати кроки workflow, який має відкриті запуски, прочитайте [Зміна
workflow, поки запуски відкриті](../features/versioning.md).

### Пишіть `await` перед кожним кроком {#unhandled-rejections}

Якщо workflow завершується одразу після кроку без `await`, цей крок уже не може
виконатися. Тоді SDK завершує завдання workflow невдачею, а журнал worker
називає крок і його рядок. Виправте код і перезапустіть worker, і запуск
продовжиться. Те саме стається, коли ви використовуєте promise кроку так, ніби
це результат, як у `` `Hello ${name}` ``. Якщо після забутого кроку workflow
чекає на щось інше, крок може виконатися, а в журналі буде лише попередження.

Якщо крок можна пропустити, наприклад заповнення кешу, напишіть
`ctx.activity(warmUpCache, orderId).ignore()`. Немає певності, що він
виконається: якщо workflow завершиться раніше, крок буде скасовано або він
узагалі не почнеться. Щоб запустити дочірній workflow і
продовжити без його результату, напишіть
`ctx.child(sendInvoice, { args: [orderId] }).ignore()`. Завжди ставте `await` перед кроком, який має відбутися,
як-от останнє сповіщення.

Ставте `await` і перед функціями `async`, які ви пишете самі. Якщо одна з них
завершиться помилкою, яку ніщо не обробляє, завдання workflow завершиться
невдачею, а worker запише помилку в журнал.

### Числа й дати {#payloads}

`number` без дробової частини надходить в інші мови як ціле число. Для значення
на зразок ціни 7.0 надсилайте `avroDouble(7)`. Для цілого числа, більшого за
2^53, потрібен параметр `longs: 'bigint'` у worker або клієнта. Надсилайте дати
як рядки ISO 8601, бо `Date` відхиляється.

## Якщо щось не працює {#troubleshooting}

| Що ви бачите | Що робити |
| --- | --- |
| `Cannot use import statement outside a module` | Виконайте `npm pkg set type=module`. |
| `HTTP 401 (unauthorized)` | Задайте токен, з яким було запущено Server. |
| `no answer from http://...` | Запустіть Server або виправте `endpoint` у своєму коді. |
| `HTTP 409 (instance_already_started)` | Запускайте кожен workflow з новим `workflowId`. |
| `workflow "..." waits: no worker ...` | Запустіть worker. Якщо він уже працює, порівняйте назви в повідомленні зі своїми: `taskQueue` і назву workflow або activity. |
| Клієнт чекає, а worker виводить `workflow task failed` | Виправте те, на що вказує повідомлення, і перезапустіть worker. Запуск продовжиться сам. |
| `workflow task failed` з `NondeterminismError` | Ви змінили код workflow, який має відкриті запуски. Збережіть для них старі кроки за допомогою [`ctx.patched()`](../features/versioning.md) і перезапустіть worker. [Запуск продовжиться сам](../features/versioning.md#blocked-run). |
| Worker виводить `activity attempt failed` | `next` у повідомленні показує, чи буде ще одна спроба. Їхню кількість визначає `retryPolicy` цієї activity. |

## Більше в документації TypeScript SDK {#more}

| Ви хочете дізнатися | Сторінка |
| --- | --- |
| Про всі операції у workflow, з прикладом | [`WorkflowContext`](https://typescript.durable-workflow.com/api/sdk/workflow/WorkflowContext/) |
| Як створювати й знаходити запуски, а також про розклади й namespace | [`Client`](https://typescript.durable-workflow.com/api/sdk/client/Client/) |
| Про signal, query та update для запуску | [`WorkflowHandle`](https://typescript.durable-workflow.com/api/sdk/client/WorkflowHandle/) |
| Про налаштування worker | [`WorkerOptions`](https://typescript.durable-workflow.com/api/sdk/worker/WorkerOptions/) |
| Про повторні спроби й обмеження часу для activity | [`ActivityOptions`](https://typescript.durable-workflow.com/api/sdk/workflow/ActivityOptions/) |
| Про heartbeat у довгих activity | [`ActivityContext`](https://typescript.durable-workflow.com/api/sdk/worker/ActivityContext/#heartbeat) |
| Як скасувати наслідки виконаних кроків | [`Saga`](https://typescript.durable-workflow.com/api/sdk/workflow/Saga/) |
| Як тестувати без Server і виконувати replay записаних запусків | [`testing`](https://typescript.durable-workflow.com/api/sdk/testing/) |

Те, що працює однаково в кожній мові, як-от signal, таймери й дочірні workflow,
описано в розділі [Створення workflow](../defining-workflows/workflows.md), з
прикладами на TypeScript. Сторінка [Що підтримує кожен SDK](../capabilities.md)
показує, чого немає в TypeScript.

## Спробуйте Sample App {#try-the-sample-app}

[`typescript-fastify`](https://github.com/durable-workflow/sample-app/tree/main/apps/typescript-fastify)
є застосунком на [Fastify](https://fastify.dev). У клоні Sample App:

```bash
scripts/dev typescript-fastify
```
