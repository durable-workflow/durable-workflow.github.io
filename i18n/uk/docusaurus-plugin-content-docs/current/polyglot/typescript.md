---
sidebar_position: 10
title: TypeScript SDK
description: Встановлення офіційного TypeScript SDK, workflows як async-функції, що відтворюються з історії, запуск workers і старт workflows з клієнта.
tags:
  - TypeScript
  - SDK
  - workers
  - polyglot
keywords:
  - TypeScript SDK
  - "@durable-workflow/sdk"
  - TypeScript worker
  - workflow у Node.js
  - npm
---

# TypeScript SDK {#typescript-sdk}

`@durable-workflow/sdk` — офіційний TypeScript SDK клієнта й worker для
Durable Workflow Server. Workflows — звичайні `async`-функції, які worker
відтворює з durable-історії. Workflows, activities, signals, queries та
updates мають явні wire-імена, а payloads використовують спільний Avro-конверт,
тож TypeScript workers обмінюються вхідними даними й результатами з workers на
Go, PHP, Python і Rust.

Пакет складається зі звичайних ES-модулів з оголошеннями TypeScript. Він не має
залежностей під час виконання, sandbox, нативних addon і декораторів.

- [Пакет у npm](https://www.npmjs.com/package/@durable-workflow/sdk)
- [Репозиторій вихідного коду](https://github.com/durable-workflow/sdk-typescript)
- [Довідник API](https://typescript.durable-workflow.com/), згенерований для
  кожної точки входу

Уперше працюєте з Durable Workflow? Спершу пройдіть
[швидкий старт](/docs/quickstart/#choose-one-language). За кілька хвилин ви
запустите Server і повну програму на TypeScript. Далі
[ваш другий workflow](/docs/second-workflow/) додає повторні спроби, signal,
перезапуск worker і зміну коду.

## Спробуйте Sample App {#try-the-sample-app}

Застосунок [`typescript-fastify`](https://github.com/durable-workflow/sample-app/tree/main/apps/typescript-fastify) у Sample App — це
застосунок на [Fastify](https://fastify.dev), який виконує свій workflow за допомогою TypeScript SDK. Клонуйте Sample App або
[відкрийте його в GitHub Codespaces](https://codespaces.new/durable-workflow/sample-app?quickstart=1&ref=main)
і виконайте:

<!-- docs-example id="sdk.typescript.sample-app-typescript-fastify" -->
```bash
scripts/dev typescript-fastify
```

Команда запускає локальні Server і Waterline, а потім застосунок та його worker.
README застосунку перелічує файли, з яких варто почати читання, а
`scripts/dev test typescript-fastify` запускає на ньому спільний сценарій схвалення замовлення.

## Встановлення {#install}

У порожньому каталозі спершу створіть проєкт. З `type=module` Node.js читає ваші
файли як модулі ES:

```bash
npm init -y
npm pkg set type=module
```

Встановіть стабільний випуск:

```bash
%%artifact.typescriptNpmInstallCommand%%
```

SDK використовує лише Web API (`fetch`, `AbortSignal`, `TextDecoder` і Web
Crypto), тому працює в кількох середовищах виконання:

| Середовище виконання | Що працює |
| --- | --- |
| Node.js 22.18 або новіший | Workers і клієнти. Node.js 22.18 — перший випуск 22.x, який типово відкидає типи, тож `node worker.ts` запускає файл TypeScript безпосередньо. |
| Bun і Deno | Workers і клієнти. |
| Cloudflare Workers, Vercel Edge Functions і браузери | Точки входу клієнта й workflow, які збираються в бандл без вбудованих модулів Node.js. |

Проєктам TypeScript потрібен `moduleResolution` зі значенням `nodenext`,
`node16` або `bundler`, які читають мапу `exports` пакета. Код CommonJS може
завантажити пакет через `require()`.

Node.js виконує файли TypeScript без `tsconfig.json`. Для редактора та перевірки
типів через `npx tsc` установіть два пакети й збережіть цей файл:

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

Якщо ваш проєкт має збирання, яке створює JavaScript, замініть `noEmit` на
`outDir`, а `allowImportingTsExtensions` — на
`"rewriteRelativeImportExtensions": true`.

Кожна частина SDK має власну точку входу:

| Імпорт | Для чого |
| --- | --- |
| `@durable-workflow/sdk/workflow` | Визначення workflows, activities, signals, queries та updates і написання коду workflow з `WorkflowContext` |
| `@durable-workflow/sdk/worker` | Запуск worker і реалізація activities |
| `@durable-workflow/sdk/client` | Запуск workflows і надсилання їм signals, queries та updates |
| `@durable-workflow/sdk/testing` | Тестування workflow без Server і відтворення записаних історій |
| `@durable-workflow/sdk` | Усе перелічене, а також кодек payloads і `ApplicationFailure` |

SDK працює з протоколом worker `1.20` і версією `2` площини керування, тож йому потрібен
Server, що оголошує протокол worker `1.20` або новіший. Worker надсилає `1.21` лише в
запитах, що несуть [цільову збірку для continue-as-new](#continue-as-new), і використовує
`1.24` для workflow tasks worker із [поетапними
patches](../features/versioning.md#staged-patches). [Platform Conformance
Suite](/docs/platform-conformance/) фіксує Server, на якому кваліфіковано кожен випуск, а
[Які версії працюють разом](/docs/compatibility/) перелічує підтримувані версії.

SDK не читає змінних середовища. Передавайте URL Server, токен і namespace у
`Worker` та `Client`. Застосунки, що беруть їх із середовища, мають
використовувати [імена, спільні для всіх SDK](./sdk-environment.md).

## Визначення workflows і activities {#define}

Workflow — це `async`-функція, яка отримує `WorkflowContext` і свої
аргументи. Посилання на activity задає її ім'я та типи аргументів і
результату; реалізацію надає worker.

```ts title="workflows.ts"
import { defineActivity, defineWorkflow } from '@durable-workflow/sdk/workflow';

// Wire names are explicit strings, shared with workers in any language.
export const charge = defineActivity<[orderId: string, amount: number], string>('orders.charge', {
  startToCloseTimeout: 30,
  retryPolicy: { maxAttempts: 5, backoffSeconds: [1, 5, 30] },
});

export const fulfil = defineWorkflow('orders.fulfil', async (ctx, orderId: string, amount: number) => {
  const receipt = await ctx.activity(charge, orderId, amount);
  await ctx.sleep(5); // a durable timer, in whole seconds
  return { orderId, receipt };
});
```

Кожен workflow, activity, signal, query та update отримує wire-ім'я довжиною
від 1 до 255 символів без керівних символів і пробілів на початку чи в кінці.
SDK ніколи не читає `Function.name`, тому мініфікатори й бандлери не можуть
змінити wire-ім'я.

Код workflow виконується без sandbox, і worker відтворює його з історії на
кожному task. Зберігайте його детермінованим:

- Звертайтеся до зовнішніх систем з activities, а не з коду workflow.
- Чекайте через `ctx.sleep()` і `ctx.condition()`, а не через `setTimeout`.
- Записуйте значення на кшталт випадкових чисел чи ідентифікаторів через
  `ctx.sideEffect()`.
- Читайте час через `ctx.now()`, а не через `Date.now()`. Див.
  [Час workflow](#workflow-time).

Виконуйте паралельні durable-виклики лише через комбінатори SDK
([`ctx.all()`, `ctx.race()` та інші](#parallel-groups)). Worker відхиляє task,
що очікує двох чи більше durable-викликів через `Promise.all()` або
`Promise.race()`, з відмовою `ungrouped_concurrent_await`, бо тоді їхній
порядок залежав би від таймінгу.

## Запуск worker {#worker}

Worker опитує одну чергу tasks, відтворює зареєстровані workflows і виконує
реалізовані activities.

```ts title="worker.ts"
import { implementActivity, Worker } from '@durable-workflow/sdk/worker';
import { charge, fulfil } from './workflows.ts';

const worker = new Worker({
  endpoint: 'http://localhost:8080',
  token: process.env.DW_WORKER_TOKEN,
  namespace: 'default',
  taskQueue: 'orders',
  workflows: [fulfil],
  activities: [
    implementActivity(charge, async (ctx, orderId, amount) => {
      await ctx.heartbeat({ message: 'charging' });
      ctx.signal.throwIfAborted();
      return `receipt-${orderId}-${amount}`;
    }),
  ],
});

const shutdown = new AbortController();
process.once('SIGINT', () => shutdown.abort()); // Ctrl+C
process.once('SIGTERM', () => shutdown.abort());
await worker.run({ signal: shutdown.signal });
```

`worker.run()` реєструє worker із середовищем виконання (`typescript`),
версією SDK, необов'язковим `buildId`, wire-іменами та signals, queries і
updates, які оголошує кожен workflow. Потім опитує чергу, доки сигнал не буде
перервано. Під час зупинки завершує поточну роботу й скасовує реєстрацію.
Worker, якому Server відповідає `unsupported_protocol_version`, зупиняється, бо
повторні спроби цього не виправлять. Він також зупиняється, якщо під час запуску
його токен відхилено з `401` або `403`. Якщо це стається пізніше, він записує
помилку в журнал і пробує далі, а зупиняється, коли запити одного виду
відхиляються протягом `refusedTokenTimeout` секунд.

Параметри worker включають:

| Параметр | Типово | Значення |
| --- | --- | --- |
| `maxConcurrentWorkflowTasks` | `4` | Скільки workflow tasks worker виконує одночасно. |
| `maxConcurrentActivityTasks` | `8` | Скільки activity tasks worker виконує одночасно. |
| `stickyCacheSize` | `100` | Теплі runs, які цей процес зберігає між tasks. `0` не зберігає жодного й вимикає [sticky execution](../features/sticky-execution.md). |
| `stickyCacheTtlSeconds` | `300` | Як довго після task Server вважає цей worker sticky-власником run: від 1 до 3600 секунд. |
| `workerSessions` | вимкнено | Утримує [сесії worker](#worker-sessions). `true` або `capabilities` і `maxConcurrentSessions` (10). |
| `supportedPatchIds` | вимкнено | [Поетапні patches](../features/versioning.md#staged-patches), які підтримує код цього worker. |
| `buildId` | | Build ID, який реєструє worker, для [розгортань за build ID](./worker-build-id-rollout.md). |
| `longs` | `'number'` | `'bigint'` декодує кожен Avro long як `bigint`. |
| `externalPayloads` | вимкнено | Виносить великі payloads назовні; див. [Payloads](#payloads). |
| `unhandledRejections` | `'task'` | Що відбувається, коли код workflow або activity залишає по собі відхилений promise. Див. [Необроблені відхилення](#unhandled-rejections). |
| `activityShutdownGraceMs` | `25000` | Скільки мілісекунд мають запущені activities, щоб завершитися, коли worker зупиняють. Див. абзац під таблицею. |
| `refusedTokenTimeout` | `300` | Скільки секунд запущений worker пробує далі, коли Server відхиляє його токен. `0` зупиняє його після першої відмови. |
| `changedArguments` | `'off'` | Що відбувається, коли змінений код дає записаному кроку [інші аргументи](../features/versioning.md#test). `'warn'` записує це в журнал, а `'block'` зупиняє run, доки ви його не відновите. |
| `logger` | | Отримує події worker `debug`, `info`, `warn` і `error`, а також записи `ctx.logger` з коду workflow. Типово все, крім `debug`, потрапляє до стандартного потоку помилок. `{}` нічого не виводить. |

Коли worker зупиняють, запущені activities мають 25 секунд, щоб завершитися.
Потім їхній `ctx.signal` переривається. Activity, яка через це зупиняється,
завершується помилкою, а її політика повторних спроб визначає, чи виконається вона
ще раз. Якщо ні, workflow бачить помилку, а saga виконує компенсацію. Час змінює
`activityShutdownGraceMs`. Тримайте його на кілька секунд меншим за час, після
якого платформа примусово завершує процес. У Kubernetes це
`terminationGracePeriodSeconds`, типово 30 секунд.

Результат завершеної activity ще має дійти до Server. Якщо Server не відповідає,
поки worker зупиняється, worker повторює надсилання, доки не сплинуть 25 секунд.
Для activity, яка завершилася в останній момент, він продовжує ще до 5 секунд. Якщо
результат втрачено, worker записує в журнал activity, її
workflow і спробу, а `worker.run()` відхиляється з `ActivityOutcomesLostError`,
тож процес завершується з помилкою. Тоді Server запускає activity ще раз, якщо її
політика повторних спроб дозволяє ще одну спробу.

Worker зберігає теплі runs в обмеженому локальному кеші процесу. Коли він бере
наступний task run, Server надсилає лише події, записані відтоді. Будь-який
інший worker черги також може взяти цей task і тоді відтворює всю історію.

### Необроблені відхилення {#unhandled-rejections}

Чекайте на кожен promise, який створює ваш код, або додайте `catch`. Типово
Node.js завершує процес, коли promise відхиляється й це ніде не обробляється.
Worker запобігає цьому для коду, який він виконує. Він записує помилку зі стеком
у журнал, і невдачею завершується лише той task, з якого вона походить:

- **Код workflow:** workflow task завершується невдачею. Server пропонує його
  знову з дедалі більшою затримкою, тож run продовжиться, щойно ви розгорнете
  виправлену версію.
- **Код activity:** якщо функція спроби ще виконується, спроба завершується
  невдачею, а політика повторних спроб activity вирішує, чи запускати activity
  знову. Пізніше відхилення обробляє Node.js, який завершує процес.

Так буває й тоді, коли workflow спершу чекає на щось інше. Тут під час паузи
відхилення `p` залишається необробленим:

```ts title="late-catch.ts"
import { defineWorkflow, type WorkflowContext } from '@durable-workflow/sdk';

async function reserve(ctx: WorkflowContext): Promise<void> {
  throw new Error('out of stock');
}

export const lateCatch = defineWorkflow('late-catch', async (ctx) => {
  const p = reserve(ctx);
  await ctx.sleep(1);
  await p; // too late
});
```

Запускайте функцію після паузи або одразу додайте до promise `catch`. Promise,
який повертає метод `ctx`, наприклад `ctx.activity()`, не потребує ні того, ні
іншого.

Відхилення в решті процесу, як звичайно, обробляє Node.js. З
`unhandledRejections: 'process'` він обробляє і відхилення з коду worker.
Помилка, викинута в callback `setTimeout` або події, не є відхиленням і завжди
завершує процес.

## Activities {#activities}

`implementActivity(reference, fn)` прив'язує реалізацію до посилання на
activity. Функція отримує `ActivityContext` і аргументи activity:

- `ctx.info` містить тип activity, номер спроби, чергу tasks, ID, run ID і тип
  workflow, що викликає, а також `idempotencyKey` для подальших викликів.
- `ctx.signal` — це `AbortSignal`, який переривається, коли activity
  скасовано, worker зупиняється, його lease втрачено або сплив тайм-аут.
  Передавайте його в `fetch` та інші виклики, що підтримують скасування.
- `ctx.heartbeat(progress)` записує прогрес (`message`, `current`, `total`,
  `unit`, `details`) і не дає спливти тайм-ауту heartbeat.
- `ctx.lastHeartbeatCheckpoint()` повертає останні деталі heartbeat, які
  записала попередня спроба, щоб повторна спроба могла продовжити з них, або
  `null` під час першої спроби та повторної спроби, чиї попередні спроби не
  записали деталей.

Викидайте `ApplicationFailure`, щоб повідомити переносний тип збою, ознаку
«без повторних спроб» і деталі. Інші SDK бачать той самий тип і повідомлення. Як
повідомити workflow, чому це сталося, див. у розділі
[Причини збоїв](#failure-causes).

```ts title="activities.ts"
import { ApplicationFailure } from '@durable-workflow/sdk';
import { defineActivity } from '@durable-workflow/sdk/workflow';
import { implementActivity } from '@durable-workflow/sdk/worker';

export const reserve = defineActivity<[sku: string, quantity: number], string>('inventory.reserve', {
  scheduleToCloseTimeout: 600,
  heartbeatTimeout: 30,
  retryPolicy: { maxAttempts: 3, nonRetryableErrorTypes: ['OutOfStock'] },
});

export const reserveActivity = implementActivity(reserve, async (ctx, sku, quantity) => {
  const response = await fetch(`https://inventory.example.com/reserve/${sku}`, {
    method: 'POST',
    headers: { 'Idempotency-Key': ctx.info.idempotencyKey ?? ctx.info.activityExecutionId },
    body: JSON.stringify({ quantity }),
    signal: ctx.signal,
  });
  if (response.status === 409) {
    throw ApplicationFailure.nonRetryable(`${sku} is out of stock`, 'OutOfStock', { sku });
  }
  const { reservationId } = (await response.json()) as { reservationId: string };
  return reservationId;
});
```

Worker оголошує `activity_heartbeat_resume`, коли Server оголошує цю
можливість (Native 3.71.0 і новіші), і тоді Server передає контрольну точку в
claim кожної повторної спроби. Контрольна точка має `details()`, що повертає
свіжу копію, і `acknowledgedAt` — час, коли Server записав heartbeat. Там, де
claim не несе інформації про контрольну точку, що завжди так у локальній
activity, `lastHeartbeatCheckpoint()` викидає
`ActivityHeartbeatResumeUnavailable`.

```ts title="resume.ts"
import { defineActivity } from '@durable-workflow/sdk/workflow';
import { implementActivity } from '@durable-workflow/sdk/worker';

export const importRows = defineActivity<[rows: string[]], number>('imports.import-rows', {
  startToCloseTimeout: 3_600,
  heartbeatTimeout: 30,
  retryPolicy: { maxAttempts: 5 },
});

export const importRowsActivity = implementActivity(importRows, async (ctx, rows) => {
  const details = ctx.lastHeartbeatCheckpoint()?.details();
  const start = details !== undefined && !Array.isArray(details) && typeof details['next'] === 'number' ? details['next'] : 0;
  for (let index = start; index < rows.length; index++) {
    // Write rows[index] idempotently, then record the next row to import.
    await ctx.heartbeat({ current: index + 1, total: rows.length, details: { next: index + 1 } });
  }
  return rows.length;
});
```

Див. [Відновлення з останнього heartbeat](../features/heartbeats.md#acknowledged-checkpoint).

Параметри activity задаються в цілих секундах. Встановлюйте їх у посиланні
через `defineActivity(name, options)` або для одного виклику через
`withActivityOptions(reference, options)`:

| Параметр | Поле Server |
| --- | --- |
| `taskQueue` | `queue` |
| `startToCloseTimeout` | `start_to_close_timeout` |
| `scheduleToStartTimeout` | `schedule_to_start_timeout` |
| `scheduleToCloseTimeout` | `schedule_to_close_timeout` |
| `heartbeatTimeout` | `heartbeat_timeout` |
| `retryPolicy` (`maxAttempts`, `backoffSeconds`, `nonRetryableErrorTypes`) | `retry_policy` |
| `cancellationPolicy` (`try_cancel`, `wait_cancellation_completed`, `abandon`) | `cancellation_policy` |
| `workerSession` | `worker_session`; див. [Сесії worker](#worker-sessions) |

[Параметри activity у різних SDK](../defining-workflows/activities.md#options) порівнює їх з
іншими SDK.
Без політики повторних спроб activity має
[одну спробу](../defining-workflows/activities.md#options).

### Причини збоїв {#failure-causes}

Передайте `ApplicationFailure` об’єкт `FailureCause` як `cause`. Ця причина теж
може мати власну причину, і так далі. Workflow знаходить типи й повідомлення всіх
причин у `causes` перехопленого `ActivityFailure`, починаючи з безпосередньої:

```ts title="ledger.ts"
import { ApplicationFailure, FailureCause } from '@durable-workflow/sdk';
import { implementActivity } from '@durable-workflow/sdk/worker';
import { ActivityFailure, defineActivity, defineWorkflow } from '@durable-workflow/sdk/workflow';

export const post = defineActivity<[entry: string], void>('ledger.post', { startToCloseTimeout: 30 });

export const postActivity = implementActivity(post, async () => {
  const reset = new FailureCause('Connection reset', { type: 'ledger.connection_reset' });
  const busy = new FailureCause('Storage is busy', { type: 'ledger.storage_busy', cause: reset });
  throw new ApplicationFailure('The entry was not posted', { type: 'ledger.not_posted', cause: busy });
});

export const book = defineWorkflow('ledger.book', async (ctx, entry: string) => {
  try {
    await ctx.activity(post, entry);
    return 'posted';
  } catch (error) {
    if (error instanceof ActivityFailure && error.causes.some((cause) => cause.type === 'ledger.storage_busy')) {
      return 'try again later';
    }
    throw error;
  }
});
```

Причини ніколи не впливають на рішення про повторні спроби. Для них потрібне
налаштування Server, яке типово вимкнене; без нього збій надходить без причин.
`cause` іншого виду лишається у worker, а причини локальної activity не
надсилаються. Див.
[Ланцюжки причин невдач activity](/docs/failures-and-recovery#activity-failure-cause-chains).

### Локальні activities {#local-activities}

`ctx.localActivity(reference, ...args)` виконує коротку activity всередині
workflow worker під час workflow task, без activity task. Для цього потрібна
можливість Server `local_activities`. Локальна activity виконується лише в
кореневій області та поза комбінаторами й не приймає `taskQueue` чи
`scheduleToStartTimeout`. Кожна повторна спроба вичікує свій backoff,
утримуючи workflow task, а втрачений worker запускає activity знову зі спроби
1, тож робіть локальні activities короткими та ідемпотентними. Для довгих
розкладів повторних спроб використовуйте `ctx.activity()`.

### Сесії worker {#worker-sessions}

[Сесія worker](../features/worker-sessions.md) виконує послідовність activities
на одному worker, який утримує її lease. Задайте `workerSession` у параметрах
кожної activity, а `workerSessions` — на workers, зокрема й на тих, що
виконують workflow. Поля сесії: `id`, `taskQueue`, `requirements`,
`leaseSeconds`, `ttlSeconds` і `maxConcurrentActivities`. `mustExist: true`
виконує activity лише в сесії, яка вже існує, а `noReacquire: true` не дає
іншому worker перебрати сесію.

Worker поновлює свої сесії, зокрема й тоді, коли завершує поточну роботу перед
зупинкою, і закриває їх, коли зупиняється. В activity
`ctx.info.workerSessionId` називає сесію, а `ctx.closeWorkerSession(reason)`
закриває її до того, як буде повідомлено результат спроби. Якщо worker втрачає
сесію, `ctx.signal` переривається з причиною `session_lost`.
`client.workerSessions()` виводить список сесій namespace, а
`client.workerSession(id)` описує одну з них.

## Запуск workflow з клієнта {#client}

`Client` — клієнт площини керування. Він запускає workflows і повертає
`WorkflowHandle`, прив'язаний до run.

```ts title="client.ts"
import { Client } from '@durable-workflow/sdk/client';
import { fulfil } from './workflows.ts';

const client = new Client({ endpoint: 'http://localhost:8080', token: process.env.DW_OPERATOR_TOKEN });
const orderId = `order-${crypto.randomUUID().slice(0, 8)}`;

const handle = await client.start(fulfil, {
  workflowId: orderId, // each workflow ID can be used once
  taskQueue: 'orders', // the worker's task queue
  args: [orderId, 1999],
  executionTimeoutSeconds: 86_400,
});
const { receipt } = await handle.result();
console.log(receipt); // receipt-order-…-1999

const description = await handle.describe();
console.log(description.status, description.runId);
```

Щоб запустити обидва файли з локальним Server зі
[швидкого старту](/docs/quickstart/), запустіть worker в одному терміналі. Ctrl+C
зупиняє його:

```bash
DW_WORKER_TOKEN=dev-token node worker.ts
```

Запустіть клієнт в іншому. Приблизно за п'ять секунд він виведе квитанцію:

```bash
DW_OPERATOR_TOKEN=dev-token node client.ts
```

`client.start()` також приймає `runTimeoutSeconds`, `timeoutCleanupSeconds`
(див. [Очищення за дедлайном](#timeout-cleanup)), `duplicatePolicy`,
`businessKey`, `memo` і `searchAttributes`. З `duplicatePolicy: 'fail'`, що є
типовим значенням, повторний старт із тим самим ID workflow відхиляється з
`ServerError`, у якого `reason` дорівнює `instance_already_started`, навіть якщо
run уже закрито. `'use-existing'` повертає run, якщо він ще відкритий. `handle.result()` чекає на завершення run, переходить за continue-as-new до
поточного run і викидає `WorkflowFailedError` або `WorkflowClosedError`, якщо
run не завершився успішно. `client.handle(workflowId, runId?)` повертає handle
для run, який запустив інший процес.

`handle.result({ timeoutMs: 30_000 })` припиняє очікування через 30 секунд із помилкою
`ResultTimeoutError`. Run триває далі. Якщо жоден worker цієї черги tasks не виконує
workflow або наступну activity, часто через помилку в імені, клієнт виводить
попередження через 5 секунд і ще раз через 30. Параметр `logger` у `Client` дає змогу
спрямувати його в інше місце.

Handle також скасовує й завершує (terminate) run, читає його історію через
`handle.history()`, додає повідомлення до його
[потоків повідомлень](#message-streams), а також виконує його
[redrive і repair](#redrive-and-repair). `client.createSchedule()` створює
розклад і повертає `ScheduleHandle`, який описує, оновлює, призупиняє,
відновлює, запускає, дозаповнює (backfill) і видаляє його, а також читає його
історію аудиту через `history()`.

### Список workflows {#list-workflows}

`client.listWorkflows()` читає одну сторінку run у namespace, починаючи з
найновіших, а `client.workflows()` обходить усі сторінки як асинхронний
ітератор:

```ts title="list.ts"
import { Client } from '@durable-workflow/sdk/client';

const client = new Client({ endpoint: 'http://localhost:8080', token: process.env.DW_OPERATOR_TOKEN });

const page = await client.listWorkflows({
  query: 'WorkflowType = "orders.fulfil" AND OrderStage = "packed"',
  pageSize: 50,
});
for (const run of page.workflows) {
  console.log(run.workflowId, run.runId, run.status, run.searchAttributes['OrderStage']);
}
console.log(page.nextPageToken); // null on the last page

for await (const run of client.workflows({ workflowType: 'orders.fulfil', status: 'running' })) {
  console.log(run.workflowId, run.startedAt);
}
```

`query` — це [visibility-запит](./visibility-query-language.md) до полів run і
зареєстрованих search attributes; простий термін натомість шукає збіги з ID
workflow і бізнес-ключами. `status` дорівнює `running`, `completed`, `failed`,
`cancelled` або `terminated`, а `pageSize` — від 1 до 200 (типове значення
Server — 50). Передайте `nextPageToken` сторінки назад із тими самими
фільтрами, щоб прочитати наступну сторінку. Кожен `WorkflowSummary` має ID
workflow і run, тип, бізнес-ключ, чергу завдань, статус, час старту й закриття
та search attributes, а також повний запис Server у `raw`. Перелік використовує
лише `fetch`, тож працює всюди, де працює клієнт, зокрема в Cloudflare Workers.

### Namespaces {#namespaces}

Клієнт адмініструє namespaces з токеном `admin`:

```ts title="namespaces.ts"
import { Client } from '@durable-workflow/sdk/client';

const admin = new Client({ endpoint: 'http://localhost:8080', token: process.env.DW_ADMIN_TOKEN });

await admin.createNamespace('orders-prod', {
  description: 'Production order workflows',
  retentionDays: 14,
  maxWorkflowRunTimeoutSeconds: 86_400,
});
await admin.updateNamespace('orders-prod', { retentionDays: 30 }); // the other settings stay
await admin.setNamespaceExternalStorage('orders-prod', { driver: 'local', thresholdBytes: 65_536 });

for (const namespace of await admin.listNamespaces()) {
  console.log(namespace.name, namespace.retentionDays);
}
```

`createNamespace()` зберігає закриті runs протягом 30 днів, якщо ви не задасте
`retentionDays`. В `updateNamespace()` тайм-аут зі значенням `null` повертається
до типового тайм-ауту activity на Server або знімає відповідний максимум для
workflow. `describeNamespace(name)` читає один namespace.
`deleteNamespace(name)` видаляє namespace і все, що в ньому є, разом із
відкритими runs, і скасувати це неможливо.

### Очищення за дедлайном {#timeout-cleanup}

`timeoutCleanupSeconds` (від 1 до 86 400) у `client.start()`,
`client.signalWithStart()` і `ctx.child()` резервує кінець тайм-ауту
виконання або тайм-ауту run для очищення. На робочому дедлайні виклик, якого
очікує workflow, відхиляється з `CancelledError`, у якого `cancellationCause`
дорівнює `'timeout'`. Workflow може прибрати за собою, наприклад виконати
компенсації своєї [saga](#sagas), і run потім закривається як такий, що
вичерпав тайм-аут.

```ts title="timeout-cleanup.ts"
import { CancelledError, defineActivity, defineWorkflow } from '@durable-workflow/sdk/workflow';

const releaseHold = defineActivity<[orderId: string], void>('orders.release-hold');

export const awaitPayment = defineWorkflow('orders.await-payment', async (ctx, orderId: string) => {
  try {
    await ctx.sleep(86_400);
    return 'expired';
  } catch (error) {
    if (error instanceof CancelledError && error.cancellationCause === 'timeout') {
      await ctx.activity(releaseHold, orderId);
    }
    throw error;
  }
});
```

Клієнт задає тайм-аут і запас часу на очищення під час старту run:

```ts title="start-with-timeout.ts"
import { Client } from '@durable-workflow/sdk/client';
import { awaitPayment } from './timeout-cleanup.ts';

const client = new Client({ endpoint: 'http://localhost:8080', token: process.env.DW_OPERATOR_TOKEN });
await client.start(awaitPayment, {
  workflowId: 'order-42',
  taskQueue: 'orders',
  args: ['order-42'],
  runTimeoutSeconds: 3_600,
  timeoutCleanupSeconds: 300,
});
```

Запас часу потребує `executionTimeoutSeconds` або `runTimeoutSeconds`, кожен
довший за цей запас, і клієнт перевіряє це перед надсиланням. Server приймає
старт, лише коли живий worker у черзі tasks оголошує очищення за дедлайном, як
це робить кожен TypeScript worker, що виконує workflows; інакше старт викидає
`TimeoutCleanupNotSupportedError` з `taskQueue`, і нічого не запускається.
Див. [Очищення за дедлайном](../features/timeouts.md#timeout-cleanup).

### Redrive і repair {#redrive-and-repair}

`handle.redrive({ requestId })` продовжує невдалий run у новому run, який
повторно використовує результати кроків до збою, а `handle.repair()` відновлює
відкритий run, чий workflow task було втрачено або заблоковано. Для redrive
потрібен handle на невдалий run, і run має бути запущений з workflow,
визначеного з `revision`:

```ts title="redrive.ts"
import { defineActivity, defineWorkflow } from '@durable-workflow/sdk/workflow';

const charge = defineActivity<[orderId: string], string>('orders.charge');

export const checkout = defineWorkflow(
  'orders.checkout',
  async (ctx, orderId: string) => ctx.activity(charge, orderId),
  { revision: 'v2' },
);
```

Redrive або repair запускає окрема програма:

```ts title="redrive-order.ts"
import { Client } from '@durable-workflow/sdk/client';

const client = new Client({ endpoint: 'http://localhost:8080', token: process.env.DW_OPERATOR_TOKEN });

const redriven = await client.handle('order-45', 'run-id-of-the-failed-run').redrive({ requestId: 'incident-42' });
console.log(redriven.runId, redriven.resumeStepSequence);

const repaired = await client.handle('order-46').repair();
console.log(repaired.outcome); // 'repair_dispatched' or 'repair_not_needed'
```

Revision — це від 1 до 128 ASCII-літер, цифр, крапок, підкреслень або дефісів,
що починається з літери чи цифри. Worker реєструє її як відбиток визначення
workflow `revision:v1:<revision>` — той самий відбиток, який реєструє Go worker
для тієї самої revision. Native записує відбиток на кожному run, який
запускає, і порівнює його перед redrive. Зберігайте revision, коли код
змінюється сумісно, як-от під час рефакторингу чи перезбирання, і змінюйте її,
коли код відтворював би наявні історії інакше. Workflow, визначений без
revision, не реєструє відбитка, і Server відмовляє в redrive його runs з
`workflow_definition_unavailable_or_changed`.

`RedriveReceipt` має `sourceRunId`, `runId`, `resumeStepSequence`, `taskId` і
`handle` на новий run; redrive run, для якого redrive уже виконано, повертає
його новий run. `handle.repair()` відновлює run, який вибирає handle, або
поточний run, коли handle не має ID run, а його `RepairReceipt` має `runId`,
`commandId`, `outcome` і `definitionRouting` від Server. Відмови — це
`ServerError` із причиною від Server. Жоден із запитів не повторюється. Див.
[Redrive невдалого запуску](../failures-and-recovery.md#redrive) і
[Repair](../failures-and-recovery.md#repair).

## Signals {#signals}

Workflow оголошує signals, які приймає, у `defineWorkflow`, а потім очікує
signal через `ctx.waitForSignal()` або обробляє кожен через
`ctx.setSignalHandler()`. Server відхиляє signal, якого worker не оголосив.

```ts title="signals.ts"
import { defineSignal, defineWorkflow } from '@durable-workflow/sdk/workflow';

export const approve = defineSignal<[approver: string]>('orders.approve');
export const addNote = defineSignal<[note: string]>('orders.add-note');

export const review = defineWorkflow(
  'orders.review',
  async (ctx, orderId: string) => {
    const notes: string[] = [];
    ctx.setSignalHandler(addNote, (note) => {
      notes.push(note);
    });
    // Resolves with the signal's arguments, or null after 24 hours.
    const approval = await ctx.waitForSignal(approve, { timeout: 86_400 });
    return { orderId, approvedBy: approval?.[0] ?? null, notes };
  },
  { signals: [approve, addNote] },
);
```

Зареєструйте `review` у worker. Клієнт — це окрема програма:

```ts title="send-signals.ts"
import { Client } from '@durable-workflow/sdk/client';
import { addNote, approve, review } from './signals.ts';

const client = new Client({ endpoint: 'http://localhost:8080', token: process.env.DW_OPERATOR_TOKEN });
const handle = await client.start(review, { workflowId: 'review-42', taskQueue: 'orders', args: ['order-42'] });
await handle.signal(addNote, 'Gift wrap');
await handle.signal(approve, 'carol');

// Start the workflow, or reuse its open run, and signal it in one operation.
const { receipt } = await client.signalWithStart(review, approve, {
  workflowId: 'review-43',
  taskQueue: 'orders',
  args: ['order-43'],
  signalArgs: ['dave'],
});
console.log(receipt.startOutcome);
```

`client.signalWithStart()` потребує можливості Server `signal_with_start`;
див. [Signals workflow](../features/signals.md#signal-with-start).

Кожен signal має ключ запиту: випадковий, якщо ви не передасте власний через
`handle.signalWithOptions()`. Надішліть той самий ключ повторно після
невизначеного результату, і Server прийме signal один раз та поверне початкову
квитанцію з `retained: true`. Той самий ключ з іншим signal відхиляється з
`request_id_conflict`.

```ts title="signal-retry.ts"
import { Client } from '@durable-workflow/sdk/client';
import { defineSignal } from '@durable-workflow/sdk/workflow';

const approve = defineSignal<[approver: string]>('orders.approve');

const client = new Client({ endpoint: 'http://localhost:8080', token: process.env.DW_OPERATOR_TOKEN });
const receipt = await client.handle('review-42').signalWithOptions(approve, ['carol'], { requestId: 'approve-review-42' });
console.log(receipt.requestId, receipt.retained);
```

### Signal іншому workflow {#signal-external}

`ctx.signalExternalWorkflow(target, signal, ...args)` надсилає signal іншому
workflow у namespace з коду workflow. `target` — це ID workflow або
`{ workflowId, runId }`, щоб надіслати signal лише цьому run.

```ts title="escalate.ts"
import { defineSignal, defineWorkflow } from '@durable-workflow/sdk/workflow';

const escalated = defineSignal<[orderId: string, reason: string]>('support.escalated');

export const escalate = defineWorkflow('orders.escalate', async (ctx, orderId: string, ticketId: string) => {
  const sent = await ctx.signalExternalWorkflow(ticketId, escalated, orderId, 'payment declined');
  if (!sent.delivered) {
    // target_not_found, target_closed or rejected, with a reason.
    ctx.logger.warn('escalation not delivered', { outcome: sent.outcome, reason: sent.reason });
  }
  return sent.delivered;
});
```

Server доставляє signal у тій самій транзакції, що його записує, з ключем за
run-відправником і порядковим номером команди, тож ціль приймає його один раз.
Відправник продовжує роботу на своєму наступному workflow task з
`ExternalSignalResult`. Ціль, якої не існує, яка закрилася або відхиляє
signal, дає результат (`delivered: false` з `outcome` і `reason`), а не
виняток. Replay повертає записаний результат і ніколи не надсилає signal
повторно. Server має оголошувати `signal_external_workflow`. Signal не можна
надіслати в області скасування, поки run виконує очищення після свого
скасування, або як учасника `ctx.all()` чи `ctx.race()`, а два signals не
очікуються одночасно через `Promise.all()`. SDK відхиляє такі форми до того, як
щось надіслати.

## Потоки повідомлень {#message-streams}

Потік повідомлень — це впорядкована вхідна скринька workflow без дублікатів.
Виробник додає повідомлення через `handle.appendMessage(stream, messageId, ...args)`,
а код workflow читає їх через `ctx.messageStream(stream).receive(maxItems)` або
`.receiveOne()`.

```ts title="message-streams.ts"
import { defineWorkflow } from '@durable-workflow/sdk/workflow';

export const assistant = defineWorkflow('support.assistant', async (ctx, ticketId: string) => {
  const turns = ctx.messageStream('chat-turns');
  const transcript: unknown[] = [];
  while (transcript.length < 20) {
    // Waits for the next message, then returns up to five in position order.
    for (const message of await turns.receive(5)) {
      transcript.push(message.args[0]);
    }
  }
  return { ticketId, transcript };
});
```

Клієнт додає повідомлення зі своєї окремої програми:

```ts title="append-message.ts"
import { Client } from '@durable-workflow/sdk/client';

const client = new Client({ endpoint: 'http://localhost:8080', token: process.env.DW_OPERATOR_TOKEN });
const receipt = await client.handle('ticket-9').appendMessage('chat-turns', 'turn-1', { text: 'Where is my order?' });
console.log(receipt.position, receipt.duplicate);
```

Server присвоює кожному повідомленню наступну позицію потоку й відкидає
повторний ID повідомлення: додавання того самого ID з тими самими аргументами
повертає початкову позицію з `duplicate: true` і нічого не доставляє, а з
іншими аргументами дає `ServerError` з причиною `message_identity_conflict`.
Отримання повертає кожне повідомлення один раз, у порядку позицій, попри
replay, заміну worker і continue-as-new. Його очікують окремо, а не як
учасника `ctx.all()` чи `ctx.race()`. Імена потоків мають від 1 до 128, а ID
повідомлень — від 1 до 191 символу з літер, цифр, `.`, `_`, `:` або `-`, що
перевіряється перед надсиланням, а аргументи завжди надсилаються inline. Див.
[Потоки повідомлень](../features/message-streams.md).

## Workflow Streams {#workflow-streams}

Workflow записує перебіг роботи, рядки журналу або токени моделі в іменований
вихідний потік, а клієнти читають його, поки workflow виконується:

```ts title="import-orders.ts"
import type { Client } from '@durable-workflow/sdk/client';
import { defineActivity, defineWorkflow } from '@durable-workflow/sdk/workflow';

const importRows = defineActivity<[batch: number], number>('orders.import');

export const importOrders = defineWorkflow('orders.import-all', async (ctx, batches: number) => {
  for (let batch = 1; batch <= batches; batch++) {
    const rows = await ctx.activity(importRows, batch);
    ctx.appendWorkflowStream('progress', [{ payload: { batch, rows } }]);
  }
  ctx.closeWorkflowStream('progress');
});

export async function follow(client: Client): Promise<void> {
  const handle = await client.start(importOrders, { workflowId: 'import-1', taskQueue: 'orders', args: [3] });
  for await (const item of handle.workflowStream('progress').items()) {
    console.log(item.offset, item.payload);
  }
}
```

Цикл чекає на перший елемент потоку, потім на нові й завершується, коли потік
закрито або workflow успішно завершився. Якщо до того workflow завершується збоєм
або його скасовують, цикл викидає ту саму помилку, що й `handle.result()`. Якщо
виробник завершив потік через `ctx.failWorkflowStream()`, цикл викидає
`WorkflowStreamFailedError`. Коли run переходить у новий через continue-as-new і
лишає потік відкритим, цикл продовжує читати потік наступного run.

- **Продовження після перезапуску:** зміщення в кожному run починаються з 0.
  Зберігайте `item.runId` та `item.offset` разом з ефектом елемента. Потім читайте
  далі через
  `client.handle(workflowId, runId).workflowStream('progress').items({ from: offset + 1 })`.
- **Replay** не записує елемент повторно.
- **Великі елементи:** елемент, який Server зберігає в зовнішньому сховищі, має
  `payloadReference` замість `payload`.

Про доставку, обмеження та інші SDK див.
[Workflow Streams](./workflow-streams.md).

## Queries {#queries}

Обробник query читає стан workflow і синхронно повертає значення. Query task
відтворює історію run у чистому run і викликає обробник, тож обробник не
повинен змінювати стан.

```ts title="queries.ts"
import { defineQuery, defineSignal, defineWorkflow } from '@durable-workflow/sdk/workflow';

export const addItem = defineSignal<[sku: string]>('cart.add-item');
export const checkout = defineSignal<[]>('cart.checkout');
export const itemCount = defineQuery<[], number>('cart.item-count');

export const cart = defineWorkflow(
  'cart.session',
  async (ctx) => {
    const items: string[] = [];
    ctx.setQueryHandler(itemCount, () => items.length);
    ctx.setSignalHandler(addItem, (sku) => {
      items.push(sku);
    });
    await ctx.waitForSignal(checkout);
    return items;
  },
  { signals: [addItem, checkout], queries: [itemCount] },
);
```

Клієнт надсилає queries зі своєї окремої програми:

```ts title="query-cart.ts"
import { Client } from '@durable-workflow/sdk/client';
import { itemCount } from './queries.ts';

const client = new Client({ endpoint: 'http://localhost:8080', token: process.env.DW_OPERATOR_TOKEN });
const handle = client.handle<string[]>('cart-7');
console.log(await handle.query(itemCount));
```

Query без обробника завершується помилкою `WorkflowQueryFailedError` з
причиною `rejected_unknown_query`.

## Updates {#updates}

Update змінює стан workflow і повертає результат викликачу. Оголосіть його в
`defineWorkflow`, встановіть обробник через `ctx.setUpdateHandler()` і
викликайте через `handle.update(reference, args)`.

```ts title="updates.ts"
import { defineUpdate, defineWorkflow } from '@durable-workflow/sdk/workflow';

export const addItem = defineUpdate<[sku: string, quantity: number], number>('orders.add-item');
export const close = defineUpdate<[], void>('orders.close');

export const order = defineWorkflow(
  'orders.collect',
  async (ctx, orderId: string) => {
    const items = new Map<string, number>();
    let closed = false;
    ctx.setUpdateHandler(
      addItem,
      (sku, quantity) => {
        items.set(sku, (items.get(sku) ?? 0) + quantity);
        return items.size;
      },
      {
        validator: (sku, quantity) => {
          if (closed) throw new Error('the order is closed');
          if (!Number.isInteger(quantity) || quantity < 1) throw new Error(`invalid quantity for ${sku}`);
        },
      },
    );
    ctx.setUpdateHandler(close, () => {
      closed = true;
    });
    await ctx.condition('order-closed', () => closed);
    return { orderId, items: Object.fromEntries(items) };
  },
  { updates: [addItem, close], updateValidators: [addItem] },
);
```

Клієнт надсилає updates зі своєї окремої програми:

```ts title="update-order.ts"
import { Client } from '@durable-workflow/sdk/client';
import { addItem, close, order } from './updates.ts';

const client = new Client({ endpoint: 'http://localhost:8080', token: process.env.DW_OPERATOR_TOKEN });
const handle = await client.start(order, { workflowId: 'order-44', taskQueue: 'orders', args: ['order-44'] });
console.log(await handle.update(addItem, ['sku-1', 2], { requestId: 'add-sku-1' })); // 1
await handle.update(close, []);
```

`handle.update()` надсилає `requestId` (випадковий, якщо ви не передали
власний); повторне надсилання того самого ключа повертає початковий
результат. Update, що завершився збоєм або був відхилений, викидає
`WorkflowUpdateFailedError`.

`validator` виконується до того, як Server прийме update, коли workflow
перелічує цей update в `updateValidators`, а Server оголошує синхронну
валідацію updates. Валідатор, що викидає виняток, відхиляє update ще до того,
як Server його прийме.

Обробник update не може очікувати activity, timer, дочірній workflow чи інший
durable-виклик. Він має завершитися до кінця workflow task, а обробник, що
чекає durable-виклику, відхиляється з `update_handler_not_settled`. Змінюйте
стан в обробнику, а durable-роботу залиште основному коду workflow, як це
робить приклад вище з `ctx.condition()`.

## Timers і умови {#timers}

- `ctx.sleep(seconds)` запускає durable timer на ціле число секунд.
- `ctx.condition(key, predicate, { timeout })` чекає, доки `predicate()` не
  стане істинним. Обробники signals і updates пробуджують його. Він
  повертає `true` або `false`, якщо необов'язковий тайм-аут (у цілих секундах)
  спрацює раніше. Очікування в історії ідентифікує `key`, а не вихідний код
  предиката; передайте іншу `revision`, коли зміниться зміст предиката.
- `ctx.waitForSignal(reference, { timeout })` повертає аргументи signal або
  `null` після тайм-ауту.

### Час workflow {#workflow-time}

`ctx.now()` повертає `Date`, однаковий під час кожного replay, тож код workflow
може порівнювати його з дедлайном:

```ts title="collect.ts"
import { defineActivity, defineWorkflow } from '@durable-workflow/sdk/workflow';

const countReplies = defineActivity<[surveyId: string], number>('surveys.count-replies', { startToCloseTimeout: 30 });

export const collect = defineWorkflow('surveys.collect', async (ctx, surveyId: string) => {
  const deadline = ctx.now().getTime() + 24 * 60 * 60 * 1000;
  let replies = 0;
  while (replies < 100 && ctx.now().getTime() < deadline) {
    await ctx.sleep(600);
    replies = await ctx.activity(countReplies, surveyId);
  }
  return replies;
});
```

Відлік починається з часу запуску run. Далі час просувається з кожним
результатом, який отримує workflow: результатом activity, timer, дочірнього
workflow, сервісної операції чи тайм-ауту. Після `ctx.waitForSignal()` це час,
коли надійшов signal, якщо тільки workflow уже не отримав результат із пізнішим
часом. Після групи це час учасника, який завершився останнім, а після race —
час, коли визначився його переможець.

- Умова, що стала істинною, обробник signal, side effect і локальна activity його
  не просувають. Щоб записати час після одного з них, використовуйте
  `await ctx.sideEffect(() => Date.now())`.

## Дочірні workflows {#child-workflows}

`ctx.child(workflow, options)` запускає дочірній workflow і повертає його
результат. Він відхиляється з `ChildWorkflowFailure`, коли дочірній workflow
завершується збоєм, скасовується або завершується примусово. Workflow може
бути визначенням або рядком wire-імені, тож дочірній workflow може виконуватися
у worker, написаному будь-якою мовою.

```ts title="children.ts"
import { defineActivity, defineWorkflow } from '@durable-workflow/sdk/workflow';

export const shipParcel = defineWorkflow('shipping.parcel', async (ctx, parcelId: string) => {
  await ctx.sleep(1);
  return `${parcelId}-shipped`;
});

export const shipOrder = defineWorkflow('shipping.order', async (ctx, orderId: string) => {
  const parcel = await ctx.child(shipParcel, {
    args: [`${orderId}-1`],
    workflowId: `${orderId}-parcel-1`,
    parentClosePolicy: 'request_cancellation',
  });
  // A child in another language, by wire name.
  const invoice = await ctx.child<[string], string>('billing.invoice', { args: [orderId], taskQueue: 'billing' });
  return { parcel, invoice };
});

const trackingStatus = defineActivity<[trackingId: string], string>('shipping.tracking-status');

export const track = defineWorkflow('shipping.track', async (ctx, trackingId: string, checks: number) => {
  if ((await ctx.activity(trackingStatus, trackingId)) === 'delivered') {
    return checks;
  }
  await ctx.sleep(3_600);
  // Carry on in a fresh run with the same workflow ID, so history stays short.
  return ctx.continueAsNew([trackingId, checks + 1]);
});
```

Параметри дочірнього workflow: `args`, `workflowId`, `taskQueue`,
`parentClosePolicy`, `cancellationPolicy`, `executionTimeoutSeconds`,
`runTimeoutSeconds`, `retryPolicy` і `timeoutCleanupSeconds` (див.
[Очищення за дедлайном](#timeout-cleanup)). Server відхиляє ID дочірнього
workflow, який уже використав інший workflow у namespace
(`child_workflow_id_unavailable`). Виводьте його з чогось унікального для run
або пропустіть, і Server призначить ID сам.

`retryPolicy` приймає `maxAttempts`, `backoffSeconds` і
`nonRetryableErrorTypes`, які перевіряються так само, як політика повторних
спроб activity. Після кожного збою, що допускає повторну спробу, Server
запускає новий run з тим самим ID дочірнього workflow, а батьківський workflow
бачить лише результат або збій останнього run. Новому дочірньому workflow з
політикою потрібна можливість Server `child_workflow_retry_policy`, і без неї
SDK відхиляє його ще до того, як щось надіслати.

### Сервісні операції {#service-operations}

Workflow викликає операцію, яку публікує інший namespace, і отримує її результат:

```ts title="checkout.ts"
import { defineServiceOperation, defineWorkflow, ServiceOperationFailure } from '@durable-workflow/sdk';

const createInvoice = defineServiceOperation<[{ amount: number }], { id: string }>('billing', 'invoices', 'create', {
  namespace: 'billing',
});

export const checkout = defineWorkflow('orders.checkout', async (ctx, amount: number) => {
  try {
    const invoice = await ctx.serviceOperation(createInvoice, { args: [{ amount }] });
    return invoice.id;
  } catch (error) {
    if (error instanceof ServiceOperationFailure && error.failureType === 'NoCredit') {
      return null;
    }
    throw error;
  }
});
```

`ctx.startServiceOperation()` повертає ID виклику, щойно виклик прийнято, і не
чекає на результат. `duplicatePolicy` визначає, що відбувається, коли workflow,
який запускає операція, уже виконується: `'fail'`, типове значення, або
`'use-existing'`, щоб дочекатися того run. Як опублікувати операцію, див. у
розділі [Виклики сервісів між namespace](./service-operations.md).

### Continue-as-new {#continue-as-new}

`ctx.continueAsNew(args, { workflowType, taskQueue, targetBuild })` закриває
run і запускає чистий run з тим самим ID workflow. Клієнтський
`handle.result()` проходить ланцюжком до останнього run.
`targetBuild: 'promoted'` запускає наступний run на просунутій збірці черги
tasks, а `'inherited'`, типове значення Server, зберігає збірку цього run. Коли
черга не має просунутої збірки, worker завершує workflow task збоєм
`promoted_build_unavailable`, і Server пізніше повторює його. Див.
[Продовження на просунутій збірці](../features/continue-as-new.md#continue-on-a-promoted-build).

`ctx.historyBudget()` читає з Server кількість подій, розмір, fan-out і тиск
для run та записує показник як побічний ефект, тож цикл, що продовжується за
рекомендацією Server, на replay ухвалює те саме рішення:

```ts title="history-budget.ts"
import { defineActivity, defineWorkflow } from '@durable-workflow/sdk/workflow';

const processBatch = defineActivity<[cursor: string], string>('feeds.process-batch');

export const drain = defineWorkflow('feeds.drain', async (ctx, start: string) => {
  let cursor = start;
  while (cursor !== '') {
    cursor = await ctx.activity(processBatch, cursor);
    const budget = await ctx.historyBudget();
    if (budget.continueAsNewRecommended) {
      return ctx.continueAsNew([cursor], { targetBuild: 'promoted' });
    }
  }
  return 'drained';
});
```

Кожен виклик записує один показник. Див.
[Бюджет історії](../features/continue-as-new.md#history-budget).

## Паралельні групи та вибір {#parallel-groups}

Комбінатори групують durable-виклики так, щоб їхній порядок в історії ніколи
не залежав від таймінгу:

| Виклик | Результат |
| --- | --- |
| `ctx.all(members)` | Значення в порядку учасників. Відхиляється з першим збоєм, який записує історія. `{ onFailure: 'cancel_remaining' }` скасовує відкритих учасників у разі збою. |
| `ctx.allSettled(members)` | Значення `PromiseSettledResult` у порядку учасників. |
| `ctx.race({ a, b })` | Перший учасник, що завершився, у вигляді `{ key, value }`. Його збій відхиляє race. |
| `ctx.any({ a, b })` | Перший успішний учасник. Відхиляється з `AggregateError`, коли збій мають усі учасники. |

Учасник — це durable-виклик, зроблений у тій самій області, або гілка
`(m) => ...`, яка спершу може очікувати не-durable допоміжні функції, а потім
робить рівно один durable-виклик через `m`.

```ts title="parallel.ts"
import { defineActivity, defineWorkflow } from '@durable-workflow/sdk/workflow';

const quote = defineActivity<[carrier: string, orderId: string], number>('shipping.quote');
const ship = defineActivity<[orderId: string], string>('shipping.ship');

export const cheapestShipping = defineWorkflow('shipping.cheapest', async (ctx, orderId: string) => {
  const [ups, dhl] = await ctx.all([ctx.activity(quote, 'ups', orderId), (m) => m.activity(quote, 'dhl', orderId)]);

  const selection = await ctx.race({ shipped: ctx.activity(ship, orderId), timeout: ctx.sleep(3_600) });
  await selection.cancelLosers();
  return { cheapest: Math.min(ups, dhl), outcome: selection.key };
});
```

Вибір має двох учасників, і пара має бути серед тих, що Server перелічує у
можливості `selection_member_pairs`. `cancelLosers()` скасовує відкриту
activity чи timer, що програли. Гілка учасника, яка робить другий
durable-виклик, відхиляється з `group_member_extra_call`, бо Server приймає
виклики групи разом. Щоб мати більше одного кроку на учасника, зробіть кожного
учасника дочірнім workflow або виконайте кроки після завершення комбінатора.

Якщо на початку race результат якогось учасника вже визначено, він одразу
перемагає, і race нічого не запускає. Це signal, який уже надійшов, або умова,
яка вже істинна. Тож платіж, що змагається зі скасуванням, не запускається, якщо
скасування вже надійшло. Якщо визначено результати обох, перемагає перший
учасник.

На учасника, який програв, можна чекати й далі. Якщо він ще не запускався, то
запускається саме тоді, а `waitForSignal()` чи `condition()` починає нове
очікування.

## Скасування {#cancellation}

`handle.cancel()` одразу закриває run як скасований.
`handle.requestCancellation()` просить workflow скасуватися кооперативно:
виклик, якого очікує workflow, відхиляється з `CancelledError`, `ctx.signal`
переривається, і workflow може прибрати за собою, перш ніж закритися як
скасований.

`ctx.cancellationScope(body)` відкриває область, виклики якої можна
скасувати разом через `scope.cancel(reason)`. `{ shieldParent: true }` не дає
скасуванню зовнішньої області дістатися до неї.

```ts title="cancellation.ts"
import { CancelledError, defineActivity, defineSignal, defineWorkflow, type ScopeContext } from '@durable-workflow/sdk/workflow';

const enrich = defineActivity<[orderId: string], void>('orders.enrich', { cancellationPolicy: 'try_cancel' });
const ship = defineActivity<[orderId: string], string>('orders.ship');
const releaseStock = defineActivity<[orderId: string], void>('inventory.release');
export const skipEnrichment = defineSignal<[]>('orders.skip-enrichment');

export const deliver = defineWorkflow(
  'orders.deliver',
  async (ctx, orderId: string) => {
    let enrichment: ScopeContext | undefined;
    ctx.setSignalHandler(skipEnrichment, () => enrichment?.cancel('skipped by operator'));
    try {
      await ctx.cancellationScope(async (scope) => {
        enrichment = scope;
        await scope.activity(enrich, orderId);
      });
    } catch (error) {
      // Carry on without enrichment, unless the whole run is being cancelled.
      if (!(error instanceof CancelledError) || ctx.signal.aborted) throw error;
    }

    try {
      return await ctx.activity(ship, orderId);
    } catch (error) {
      if (error instanceof CancelledError) {
        // The run's cancellation was requested: release stock, then close as cancelled.
        await ctx.activity(releaseStock, orderId);
      }
      throw error;
    }
  },
  { signals: [skipEnrichment] },
);
```

Кооперативне скасування та області потребують можливості Server
`cancellation_scopes`. Область не можна відкрити після очікування signal чи
умови або після локальної activity в тому самому task, а дочірній workflow
усередині групи не може належати до області. Див.
[Скасування](../features/cancel-and-terminate.md).

Якщо run скасовано, поки workflow чекає в області скасування, звичайний виклик
очищення після області ніколи не починається.
`ctx.cancellationShield(body)` притримує скасування run, поки виконується `body`.
Використовуйте його для очищення після області. Див.
[Очищення під час роботи з областю](../features/cancel-and-terminate.md#cleanup-around-scope). Починаючи
з TypeScript SDK 0.5.1, він захищає також область, яку ви відкриваєте всередині нього.

## Saga {#sagas}

`ctx.saga()` повертає `Saga`. Реєструйте компенсацію після успіху кожного
прямого кроку через `addCompensation(activity, ...args)` або
`addCompensation(name, fn)`, де `fn` отримує контекст workflow і робить власні
durable-виклики. `saga.run(forward)` виконує `forward` із saga і, коли той
викидає виняток, виконує компенсації та повторно викидає його;
`saga.compensate(failure)` робить те саме для збою, який ви перехопили самі.

```ts title="sagas.ts"
import { defineActivity, defineWorkflow } from '@durable-workflow/sdk/workflow';

const reserve = defineActivity<[orderId: string], string>('inventory.reserve');
const release = defineActivity<[reservationId: string], void>('inventory.release');
const charge = defineActivity<[orderId: string], string>('payments.charge');
const refund = defineActivity<[chargeId: string], void>('payments.refund');
const ship = defineActivity<[orderId: string], string>('shipping.ship');

export const placeOrder = defineWorkflow('orders.place', async (ctx, orderId: string) => {
  return await ctx.saga().run(async (saga) => {
    const reservationId = await ctx.activity(reserve, orderId);
    saga.addCompensation(release, reservationId);

    const chargeId = await ctx.activity(charge, orderId);
    saga.addCompensation(refund, chargeId);

    return await ctx.activity(ship, orderId);
  });
});
```

Компенсації виконуються у зворотному порядку реєстрації, по одній, у кореневій
області з відкладеним скасуванням run, тож скасований run чи область усе одно
виконує компенсації. Перша компенсація, що завершилася збоєм, зупиняє решту з
`SagaCompensationFailed`, який містить `initiatingFailure`,
`compensationFailure`, а також ім'я компенсації, тип activity і порядковий
номер реєстрації. Saga живе в пам'яті workflow і нічого не записує сама; replay
відновлює її. Див. [Saga](../features/sagas.md).

## Ідентичність workflow і журналювання {#identity-and-logging}

`ctx.workflowId` і `ctx.runId` читають ідентичність run. Обидва однакові під
час кожного replay, а run, запущений через continue-as-new, зберігає ID
workflow і має власний ID run. `ctx.logger` має методи `debug`, `info`, `warn`
і `error`:

```ts title="identity.ts"
import { defineActivity, defineWorkflow } from '@durable-workflow/sdk/workflow';

const bill = defineActivity<[orderId: string], string>('orders.bill');

export const billing = defineWorkflow('orders.billing', async (ctx, orderId: string) => {
  ctx.logger.info('billing order', { orderId });
  const invoice = await ctx.activity(bill, orderId);
  ctx.logger.info('billed', { invoice });
  return { invoice, workflowId: ctx.workflowId, runId: ctx.runId };
});
```

Журнал пише в параметр worker `logger` і додає до кожного запису `workflowId`,
`runId` і `workflowType`. Він відкидає записи, поки run відтворює історію через
replay, тож кожен рядок записується один раз, а не під час кожного workflow
task. Обробники queries і валідатори updates читають ідентичність, але нічого
не журналюють. Workflow task, який завершився невдачею й повторюється, знову
виконує свій новий код, тож може повторити ці рядки. Офлайн `replay()` приймає
параметри `workflowId`, `runId` і `logger`, а інакше читає ідентичність з
події `WorkflowStarted` в історії.

## Побічні ефекти, версіонування та метадані {#versioning}

- `ctx.sideEffect(fn)` один раз записує значення `fn()`; replay повертає
  записане значення, не викликаючи `fn`. Повертайте значення, яке кодек
  передає туди й назад без змін.
- `ctx.patched(changeId)` повертає `true` для runs, що доходять до точки зміни
  з кодом, який містить patch, і `false` для runs, записаних до нього.
  `ctx.getVersion(changeId, min, max)` — форма з діапазоном, яка повертає
  `DEFAULT_VERSION` (`-1`) для runs, записаних без маркера. Див.
  [Версіонування](../features/versioning.md).
- `ctx.deprecatePatch(changeId)` замінює `ctx.patched(changeId)` у тому самому
  місці, коли жоден відкритий run не йде старою гілкою і ви її видаляєте.
  Новий run записує той самий маркер, а runs, які його записали, і далі
  відтворюються. Він не повертає рішення.
- `ctx.scheduleOrigin()` повертає спрацювання розкладу, яке запустило run
  (`scheduleId`, `occurrenceTime` і `triggerNumber`), прочитане із записаної
  події `ScheduleTriggered`, або `null`, коли run запустив не розклад. Див.
  [Читання настання в коді workflow](../features/schedules.md#reading-the-occurrence).
- `ctx.upsertMemo(entries)` і `ctx.upsertSearchAttributes(attributes, types)`
  змінюють memo та типізовані атрибути пошуку run.

```ts title="versioning.ts"
import { defineActivity, defineWorkflow } from '@durable-workflow/sdk/workflow';

const priceV1 = defineActivity<[orderId: string], number>('orders.price');
const priceV2 = defineActivity<[orderId: string], number>('orders.price-v2');

export const price = defineWorkflow('orders.process', async (ctx, orderId: string) => {
  const quoteId = await ctx.sideEffect(() => crypto.randomUUID());
  const total = (await ctx.patched('pricing-v2')) ? await ctx.activity(priceV2, orderId) : await ctx.activity(priceV1, orderId);
  ctx.upsertSearchAttributes({ OrderTotal: total }, { OrderTotal: 'float' });
  return { quoteId, total };
});
```

Коли жоден відкритий run не йде старою гілкою, видаліть її й залиште точку
зміни:

```ts title="deprecate-patch.ts"
import { defineActivity, defineWorkflow } from '@durable-workflow/sdk/workflow';

const priceV2 = defineActivity<[orderId: string], number>('orders.price-v2');

export const price = defineWorkflow('orders.process', async (ctx, orderId: string) => {
  const quoteId = await ctx.sideEffect(() => crypto.randomUUID());
  await ctx.deprecatePatch('pricing-v2');
  const total = await ctx.activity(priceV2, orderId);
  ctx.upsertSearchAttributes({ OrderTotal: total }, { OrderTotal: 'float' });
  return { quoteId, total };
});
```

Щоб оператор міг увімкнути patch після того, як його отримає кожен worker,
вкажіть його ID зміни в `supportedPatchIds` worker. Тоді `ctx.patched()`
дотримується порядку розгортання, описаного в
[Поетапних patches](../features/versioning.md#staged-patches). ID зміни поетапного patch не можна
використовувати з `ctx.getVersion()`.

## Payloads {#payloads}

Кожен payload — це base64 Avro-кадр одного об'єкта за спільною схемою
`durable_workflow.protocol.Value`, тож значення без змін проходять туди й
назад між SDK. Кодек не має залежностей:

```ts title="payloads.ts"
import { avroDouble, decodePayload, encodePayload } from '@durable-workflow/sdk';

const blob = encodePayload({ id: 42, ratio: avroDouble(7), tags: ['a'] });
console.log(decodePayload(blob)); // { id: 42, ratio: 7, tags: ['a'] }
console.log(decodePayload(blob, { longs: 'bigint' })); // { id: 42n, ratio: 7, tags: ['a'] }
```

- Безпечне ціле `number` або знакове 64-бітне `bigint` кодується як long, а
  інші скінченні числа та `avroDouble(n)` — як double.
- Long декодується в `number`. Значення поза ±(2^53−1) відхиляється з
  `unsafe_integer`, якщо worker чи клієнт не декодує з `longs: 'bigint'`.
- Екземпляри класів (зокрема `Date`), функції, символи, `undefined` усередині
  значення, цикли, розріджені масиви, `NaN` і `±Infinity` відхиляються з
  `CodecError`. Надсилайте дату як рядок ISO 8601.
- Декодування зупиняється після 1 048 576 значень або 1024 рівнів
  вкладеності.

З `externalPayloads: { offload: true }` на клієнті чи worker payloads, більші
за поріг політики зберігання namespace, вивантажуються та надсилаються як
посилання; див. [Зовнішнє зберігання payloads](../features/external-payload-storage.md).
Вивантаження типово вимкнене, а SDK завжди отримує й перевіряє посилання, які
отримує. `avroJson: true` надсилає Avro JSON на маршрутах, де Server його
оголошує; див. [Avro JSON workers](./avro-json-workers.md).

## Помилки {#errors}

| Помилка | Де | Значення |
| --- | --- | --- |
| `ApplicationFailure` | Activities і workflows | Збій із переносним `type`, ознакою `nonRetryable` і `details`. |
| `ActivityFailure` | Код workflow | Activity завершилася збоєм після повторних спроб. Її описують `failureType`, `nonRetryable`, `details`, `timeoutKind` і [`causes`](#failure-causes). |
| `ServiceOperationFailure` | Код workflow | [Сервісна операція](#service-operations) завершилася збоєм, була відхилена або скасована. Збій описують `failureType`, `outcome` і `closedReason`. |
| `ChildWorkflowFailure` | Код workflow | Дочірній workflow завершився збоєм, був скасований або примусово завершений. |
| `CancelledError` | Код workflow | Область або run скасовано на виклику, якого очікували. `cancellationCause` дорівнює `'timeout'`, коли почалося [очищення за дедлайном](#timeout-cleanup) run. |
| `SagaCompensationFailed` | Код workflow | Компенсація [saga](#sagas) завершилася збоєм. |
| `ActivityHeartbeatResumeUnavailable` | Activities | Claim спроби не несе інформації про контрольну точку heartbeat. |
| `WorkflowFailedError` | Клієнт | Run завершився збоєм. |
| `WorkflowClosedError` | Клієнт | Run скасовано, примусово завершено або сплив його тайм-аут. |
| `WorkflowQueryFailedError` | Клієнт | Query не мав обробника або його обробник викинув виняток. |
| `WorkflowUpdateFailedError` | Клієнт | Update завершився збоєм або був відхилений. |
| `WorkflowStreamFailedError` | Клієнт | Виробник завершив із помилкою [потік](#workflow-streams), який читає клієнт. `reason` — це причина, яку вказав виробник. |
| `ActivityOutcomesLostError` | `worker.run()` | Worker зупинився, поки Server не відповідав, і результат завершеної activity втрачено. `activities` називає кожну з них. |
| `UnsupportedWorkflowPatchError` | `replay()` | Історія містить [поетапний patch](../features/versioning.md#staged-patches), якого немає в `stagedPatchIds`. |
| `TimeoutCleanupNotSupportedError` | Клієнт | Жоден живий worker у черзі tasks не оголошує очищення за дедлайном, тому старт відхилено. |
| `ServerError`, `TransportError` | Клієнт і worker | Server відхилив запит, або його не вдалося надіслати чи прочитати. |

Workflow, що викидає виняток, завершує свій run збоєм. Форма, якої протокол не
може виразити, як-от незгруповане паралельне очікування, натомість завершує
збоєм workflow task із типізованою відмовою. Run залишається відкритим.
Розгорніть виправлений код, а потім
[відновіть run](../features/versioning.md#blocked-run).

## Якщо щось не працює {#troubleshooting}

| Що ви бачите | Що робити |
| --- | --- |
| `Cannot use import statement outside a module` | Виконайте `npm pkg set type=module`. |
| `HTTP 401 (unauthorized)` | Вкажіть токен, з яким запущено Server. |
| `no answer from http://...` | Server не працює за цією адресою, тобто за `endpoint`. |
| `HTTP 409 (instance_already_started)` | Запускайте кожен workflow з новим `workflowId`. |
| `workflow "..." waits: no worker ...` | Імена в повідомленні не збігаються: `taskQueue` або ім’я workflow чи activity. |
| Клієнт чекає, а worker виводить `workflow task failed` | Виправте те, на що вказує повідомлення, і перезапустіть worker. Run продовжиться сам. |
| `workflow task failed` з `NondeterminismError` | Ви змінили код workflow, який має відкриті run. Збережіть для них старі кроки за допомогою [`ctx.patched()`](../features/versioning.md), перезапустіть worker і [відновіть run](../features/versioning.md#blocked-run). |
| Worker виводить `activity attempt failed` | `next` у повідомленні показує, чи буде ще одна спроба. Кількість спроб задає `retryPolicy` цієї activity. |

## Тестування workflows у процесі {#in-process-tests}

`WorkflowTestEnvironment` виконує workflow у вашому тесті, без Server і без
worker. Очікування не забирають часу, бо годинник середовища переходить одразу до
наступного timer:

```ts title="fulfil.test.ts"
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { WorkflowTestEnvironment } from '@durable-workflow/sdk/testing';
import { charge, fulfil } from './workflows.ts';

test('an order is charged', async () => {
  const env = new WorkflowTestEnvironment();
  env.mockActivity(charge, (_ctx, orderId) => `receipt-${orderId}`);

  const handle = await env.start(fulfil, { args: ['order-7', 1999] });
  assert.deepEqual(await handle.result(), { orderId: 'order-7', receipt: 'receipt-order-7' });
});
```

- `mockActivity()` замінює activity. Справжні реалізації передавайте в
  `activities`. Повторні спроби й тайм-аути відповідають параметрам activity, а з
  `{ takesSeconds: 40 }` фіктивна activity триває 40 секунд за годинником
  середовища.
- Дочірні workflows, перелічені в `workflows`, теж виконуються.
  `mockChildWorkflow()` і `mockServiceOperation()` замінюють дочірні workflows і
  сервісні операції функцією.
- Handle надсилає signals, queries, updates і скасування. `env.sleep(3600)`
  переводить годинник на годину вперед.
- Недетермінований код призводить до провалу тесту, як і run, що чекає на те, чого
  ніхто не надсилає.

Середовище не має сесій worker, потоків повідомлень, Workflow Streams і поетапних
patches та не застосовує тайм-аути heartbeat. Тестуйте їх на
[Server для розробки](/docs/testing/#test-against-a-development-server).

## Тести replay {#replay}

`replay(definition, history)` з `@durable-workflow/sdk/testing` виконує визначення
workflow на записаній історії run, без Server і worker, і повертає кроки, які
надіслав би код. Робіть це перед розгортанням зміни workflow. `outcome` зі
значенням `nondeterminism` означає, що змінений код більше не збігається з run, і
називає послідовність і записану подію. Крок з
[іншими аргументами](../features/versioning.md#test), ніж записані, теж не
збігається, наприклад після того, як ви перейменували поле вхідних даних.

Історія — це одне з такого:

- Файл, який записує `dw workflow:history-export`, після розбору JSON. Він містить усе, що
  потрібно `replay()`. Приклад є в розділі
  [Replay у кожному SDK](/docs/testing/#service-sdk-replay).
- Події з `await client.handle('order-7').history()`. Вони містять вхідні дані
  run, який запустив клієнт. Для дочірнього workflow, run, запущеного за
  розкладом, або run після continue-as-new передайте вхідні дані в параметрі
  `input`, наприклад `{ input: ['order-7', 1999] }`. Якщо workflow читає `ctx.now()`
  до свого першого результату, передайте також `startedAt` з опису run.

Якщо ви шифруєте payloads, передайте свій декодер як `decodePayload`. З опцією
worker `longs: 'bigint'` передайте там
`(payload) => fromEnvelope(payload, { longs: 'bigint' })`. Payload, який не
вдається декодувати, викидає помилку, що про це повідомляє.

Для run із [поетапними patches](../features/versioning.md#staged-patches) передайте їхні ID як
`stagedPatchIds` і виконайте replay експорту, отриманого з `?schema_version=3`
через [маршрут експорту](/docs/testing/#replay-before-deployment).

## Чого SDK не надає {#not-provided}

- Обробників updates, що очікують durable-викликів, і гілок учасників
  комбінаторів, що роблять більше одного durable-виклику; див.
  [Updates](#updates) і [Паралельні групи та вибір](#parallel-groups).
- Викликів redrive і repair на рівні клієнта за ID workflow; натомість
  виконуйте redrive і repair через [handle](#redrive-and-repair).
- Клієнтського методу для [використання версій](../features/versioning.md#check-version-usage).

Сторінка [Що підтримує кожен SDK](/docs/capabilities/) порівнює підтримку в кожному SDK.

## Додаткові матеріали {#further-reading}

- [Довідник API TypeScript SDK](https://typescript.durable-workflow.com/)
- [Нотатки щодо дизайну](https://github.com/durable-workflow/sdk-typescript/tree/main/docs/design)
  про модель написання коду, worker, клієнт, payloads і пакування
- [Параметри activity у різних SDK](../defining-workflows/activities.md#options)
- [Self-hosted Server](./server.md)
