---
sidebar_position: 10
title: TypeScript SDK
description: Instala el SDK oficial de TypeScript, escribe workflows como funciones async que se reproducen, ejecuta workers e inicia workflows desde un cliente.
tags:
  - TypeScript
  - SDK
  - workers
  - polyglot
keywords:
  - SDK de TypeScript
  - "@durable-workflow/sdk"
  - worker TypeScript
  - workflow en Node.js
  - npm
---

# TypeScript SDK {#typescript-sdk}

`@durable-workflow/sdk` es el SDK oficial de cliente y worker en TypeScript
para Durable Workflow Server. Los workflows son funciones `async` normales que
el worker reproduce a partir del historial duradero. Los workflows, las
actividades, las señales, las consultas y las actualizaciones tienen nombres de
wire explícitos, y los payloads usan el sobre Avro compartido, así que los
workers de TypeScript intercambian entradas y resultados con workers de Go,
PHP, Python y Rust.

El paquete son módulos ES simples con declaraciones de TypeScript. No tiene
dependencias en tiempo de ejecución, ni sandbox, ni complementos nativos, ni
decoradores.

- [Paquete en npm](https://www.npmjs.com/package/@durable-workflow/sdk)
- [Repositorio de código fuente](https://github.com/durable-workflow/sdk-typescript)
- [Referencia de la API](https://typescript.durable-workflow.com/), generada
  para cada punto de entrada

¿Es tu primera vez con Durable Workflow? Haz antes el
[Inicio rápido](/docs/quickstart/#choose-one-language): inicia un Server y ejecuta
un programa TypeScript completo en unos minutos. Después,
[Tu segundo workflow](/docs/second-workflow/) añade reintentos, una señal, un
reinicio del worker y un cambio de código.

## Prueba la Sample App {#try-the-sample-app}

La aplicación [`typescript-fastify`](https://github.com/durable-workflow/sample-app/tree/main/apps/typescript-fastify) de la Sample App es una
aplicación [Fastify](https://fastify.dev) que ejecuta su workflow con el SDK de TypeScript. Clona la Sample App o
[ábrela en GitHub Codespaces](https://codespaces.new/durable-workflow/sample-app?quickstart=1&ref=main)
y ejecuta:

<!-- docs-example id="sdk.typescript.sample-app-typescript-fastify" -->
```bash
scripts/dev typescript-fastify
```

El comando inicia un Server y Waterline locales y, después, la aplicación y su
worker. El README de la aplicación indica qué archivos leer primero, y
`scripts/dev test typescript-fastify` ejecuta contra ella el escenario compartido de
aprobación de pedidos.

## Instalación {#install}

En un directorio vacío, crea primero un proyecto. Con `type=module`, Node.js lee
tus archivos como módulos ES:

```bash
npm init -y
npm pkg set type=module
```

Instala la versión estable:

```bash
%%artifact.typescriptNpmInstallCommand%%
```

El SDK usa solo API web (`fetch`, `AbortSignal`, `TextDecoder` y Web Crypto),
así que funciona en varios entornos de ejecución:

| Entorno de ejecución | Qué se ejecuta |
| --- | --- |
| Node.js 22.18 o posterior | Workers y clientes. Node.js 22.18 es la primera versión 22.x que elimina los tipos de forma predeterminada, así que `node worker.ts` ejecuta un archivo TypeScript directamente. |
| Bun y Deno | Workers y clientes. |
| Cloudflare Workers, Vercel Edge Functions y navegadores | Los puntos de entrada del cliente y de los workflows, que se empaquetan sin módulos integrados de Node.js. |

Los proyectos TypeScript necesitan `moduleResolution` con el valor `nodenext`,
`node16` o `bundler`, que leen el mapa `exports` del paquete. El código
CommonJS puede cargar el paquete con `require()`.

Node.js ejecuta archivos TypeScript sin un `tsconfig.json`. Para tu editor y para
comprobar los tipos con `npx tsc`, instala dos paquetes y guarda este archivo:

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

Si tu proyecto tiene una compilación que genera JavaScript, sustituye `noEmit` por
`outDir`, y `allowImportingTsExtensions` por
`"rewriteRelativeImportExtensions": true`.

Cada parte del SDK tiene su propio punto de entrada:

| Importación | Para |
| --- | --- |
| `@durable-workflow/sdk/workflow` | Definir workflows, actividades, señales, consultas y actualizaciones, y escribir código de workflow con `WorkflowContext` |
| `@durable-workflow/sdk/worker` | Ejecutar un worker e implementar actividades |
| `@durable-workflow/sdk/client` | Iniciar workflows y enviarles señales, consultas y actualizaciones |
| `@durable-workflow/sdk/testing` | Probar un workflow sin Server y reproducir historiales registrados |
| `@durable-workflow/sdk` | Todo lo anterior, más el códec de payloads y `ApplicationFailure` |

El SDK habla el protocolo de worker `1.20` y la versión `2` del plano de
control, así que necesita un Server que anuncie el protocolo de worker `1.20` o
posterior. Un worker envía `1.21` solo en las solicitudes que llevan una
[compilación de destino de continue-as-new](#continue-as-new), y usa `1.24` para
las tareas de workflow de un worker con [parches
escalonados](../features/versioning.md#staged-patches). La [Platform Conformance
Suite](/docs/platform-conformance/) registra el Server con el que se cualifica
cada versión, y [Qué versiones funcionan juntas](/docs/compatibility/) enumera
las versiones compatibles.

El SDK no lee variables de entorno. Pasa la URL del Server, el token y el
namespace a `Worker` y `Client`. Las aplicaciones que los lean del entorno
deben usar los [nombres compartidos por todos los SDK](./sdk-environment.md).

## Definir workflows y actividades {#define}

Un workflow es una función `async` que recibe un `WorkflowContext` y sus
argumentos. Una referencia de actividad nombra una actividad y los tipos de
sus argumentos y su resultado; el worker aporta la implementación.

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

Cada workflow, actividad, señal, consulta y actualización recibe un nombre de
wire de 1 a 255 caracteres, sin caracteres de control ni espacios al principio
o al final. El SDK nunca lee `Function.name`, así que los minificadores y los
empaquetadores no pueden cambiar un nombre de wire.

El código de workflow se ejecuta sin sandbox, y el worker lo reproduce a partir
del historial en cada tarea. Mantenlo determinista:

- Llama a sistemas externos desde actividades, no desde el código de workflow.
- Espera con `ctx.sleep()` y `ctx.condition()`, no con `setTimeout`.
- Registra valores como números aleatorios o identificadores con
  `ctx.sideEffect()`.
- Lee la hora con `ctx.now()`, no con `Date.now()`. Consulta
  [Tiempo del workflow](#workflow-time).

Ejecuta llamadas duraderas concurrentes solo con los combinadores del SDK
([`ctx.all()`, `ctx.race()` y los demás](#parallel-groups)). El worker rechaza
una tarea que espera dos o más llamadas duraderas mediante `Promise.all()` o
`Promise.race()`, con el rechazo `ungrouped_concurrent_await`, porque su orden
dependería entonces del momento en que terminen.

## Ejecutar un worker {#worker}

Un worker sondea una cola de tareas, reproduce los workflows que registra y
ejecuta las actividades que implementa.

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

`worker.run()` registra el worker con su entorno de ejecución (`typescript`),
la versión del SDK, el `buildId` opcional, los nombres de wire y las señales,
consultas y actualizaciones que declara cada workflow. Después sondea hasta que
se aborta la señal. Al apagarse, termina el trabajo en curso y anula su
registro. Un worker al que el Server responde con
`unsupported_protocol_version` se detiene, porque reintentar no lo resuelve.
También se detiene si su token se rechaza con `401` o `403` al arrancar. Si eso
ocurre más tarde, registra un error y sigue intentándolo, y se detiene cuando un
tipo de solicitud se ha rechazado durante `refusedTokenTimeout` segundos.

Las opciones del worker incluyen:

| Opción | Valor predeterminado | Significado |
| --- | --- | --- |
| `maxConcurrentWorkflowTasks` | `4` | Tareas de workflow que el worker ejecuta a la vez. |
| `maxConcurrentActivityTasks` | `8` | Tareas de actividad que el worker ejecuta a la vez. |
| `stickyCacheSize` | `100` | Ejecuciones activas que este proceso conserva entre tareas. `0` no conserva ninguna y desactiva la [ejecución sticky](../features/sticky-execution.md). |
| `stickyCacheTtlSeconds` | `300` | Cuánto tiempo trata el Server a este worker como propietario sticky de una ejecución después de una tarea, de 1 a 3.600 segundos. |
| `workerSessions` | desactivado | Retiene [sesiones de worker](#worker-sessions). `true`, o `capabilities` y `maxConcurrentSessions` (10). |
| `supportedPatchIds` | desactivado | Los [parches escalonados](../features/versioning.md#staged-patches) que admite el código de este worker. |
| `buildId` | | El ID de compilación que registra el worker, para [despliegues por ID de compilación](./worker-build-id-rollout.md). |
| `longs` | `'number'` | `'bigint'` decodifica cada long de Avro como `bigint`. |
| `externalPayloads` | desactivado | Descarga los payloads grandes; consulta [Payloads](#payloads). |
| `unhandledRejections` | `'task'` | Qué ocurre cuando el código de un workflow o de una actividad deja una promesa rechazada sin controlar. Consulta [Rechazos no controlados](#unhandled-rejections). |
| `activityShutdownGraceMs` | `25000` | Cuántos milisegundos tienen las actividades en ejecución para terminar cuando se detiene el worker. Consulta el párrafo debajo de la tabla. |
| `refusedTokenTimeout` | `300` | Cuántos segundos sigue intentándolo un worker en ejecución cuando el Server rechaza su token. `0` lo detiene en el primer rechazo. |
| `changedArguments` | `'off'` | Qué ocurre cuando el código modificado da a un paso registrado [otros argumentos](../features/versioning.md#test). `'warn'` lo registra en el log, y `'block'` detiene la ejecución hasta que la repares. |
| `logger` | | Recibe los eventos `debug`, `info`, `warn` y `error` del worker, y los registros de `ctx.logger` del código de workflow. De forma predeterminada, todo salvo `debug` va a la salida de error estándar. `{}` no imprime nada. |

Cuando se detiene el worker, las actividades en ejecución tienen 25 segundos para
terminar. Después se aborta su `ctx.signal`. Una actividad que se detiene por ello
falla, y su política de reintentos decide si se ejecuta otra vez. Si no, el
workflow ve el fallo y una saga compensa. Cambia el tiempo con
`activityShutdownGraceMs` y mantenlo unos segundos por debajo del tiempo tras el
cual tu plataforma mata el proceso. En Kubernetes es
`terminationGracePeriodSeconds`, 30 segundos de forma predeterminada.

El resultado de una actividad terminada todavía debe llegar al Server. Si el
Server no responde mientras el worker se detiene, el worker repite el envío hasta
que pasan los 25 segundos. Para una actividad que terminó en el último momento,
el worker continúa hasta 5 segundos más. Si el resultado se pierde, registra en
el log la actividad, su workflow y el intento, y
`worker.run()` se rechaza con un `ActivityOutcomesLostError`, así que el proceso
termina con un error. El Server vuelve a ejecutar entonces la actividad, si su
política de reintentos permite otro intento.

El worker conserva las ejecuciones activas en una caché local del proceso con
tamaño limitado. Cuando ese worker toma la siguiente tarea de una ejecución, el
Server envía solo los eventos registrados desde entonces. Cualquier otro worker
de la cola también puede tomar esa tarea, y reproduce todo el historial.

### Rechazos no controlados {#unhandled-rejections}

Espera cada promesa que cree tu código o añade un `catch`. De forma
predeterminada, Node.js termina el proceso cuando una promesa se rechaza y nada
controla el rechazo. El worker lo evita para el código que ejecuta. Registra el
error con su traza de pila, y solo falla la tarea de la que procede:

- **Código de workflow:** falla la tarea de workflow. El Server la vuelve a
  ofrecer con una espera cada vez mayor, así que la ejecución continúa en cuanto
  despliegues una versión corregida.
- **Código de actividad:** si su función aún se está ejecutando, el intento
  falla, y la política de reintentos de la actividad decide si esta se ejecuta
  de nuevo. Un rechazo posterior llega a Node.js, que termina el proceso.

Esto también ocurre si el workflow espera primero otra cosa. Aquí nada controla
el rechazo de `p` durante la espera:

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

Inicia la función después de la espera o añade un `catch` a la promesa de
inmediato. Una promesa que devuelve un método de `ctx`, como `ctx.activity()`,
no necesita ninguna de las dos cosas.

Los rechazos del resto del proceso llegan a Node.js como siempre. Con
`unhandledRejections: 'process'` también llegan los del worker. Un error lanzado
en un callback de `setTimeout` o de un evento no es un rechazo, y siempre
termina el proceso.

## Actividades {#activities}

`implementActivity(reference, fn)` asocia una implementación a una referencia
de actividad. La función recibe un `ActivityContext` y los argumentos de la
actividad:

- `ctx.info` contiene el tipo de actividad, el número de intento, la cola de
  tareas, el ID, el ID de ejecución y el tipo del workflow que llama, y una
  `idempotencyKey` para las llamadas posteriores.
- `ctx.signal` es un `AbortSignal` que se aborta cuando la actividad se
  cancela, el worker se apaga, se pierde su lease o se agota su tiempo. Pásalo
  a `fetch` y a otras llamadas cancelables.
- `ctx.heartbeat(progress)` registra el progreso (`message`, `current`,
  `total`, `unit`, `details`) e impide que venza un tiempo límite de heartbeat.
- `ctx.lastHeartbeatCheckpoint()` devuelve los últimos detalles de heartbeat
  que registró un intento anterior, para que un reintento pueda reanudarse a
  partir de ellos, o `null` en un primer intento y en un reintento cuyos
  intentos anteriores no registraron detalles.

Lanza `ApplicationFailure` para informar de un tipo de fallo portable, un
indicador de no reintentable y detalles. Los demás SDK ven el mismo tipo y el
mismo mensaje. Para indicar al workflow por qué ocurrió, consulta
[Causas de los fallos](#failure-causes).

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

El worker declara `activity_heartbeat_resume` cuando el Server la anuncia
(Native 3.71.0 y posteriores), y entonces el Server lleva el checkpoint en el
claim de cada reintento. El checkpoint tiene `details()`, que devuelve una
copia nueva, y `acknowledgedAt`, la hora en que el Server registró el
heartbeat. Cuando el claim no lleva información de checkpoint, lo que siempre
ocurre en una actividad local, `lastHeartbeatCheckpoint()` lanza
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

Consulta [Reanudar desde el último heartbeat](../features/heartbeats.md#acknowledged-checkpoint).

Las opciones de actividad se expresan en segundos enteros. Defínelas en la
referencia con `defineActivity(name, options)`, o para una sola llamada con
`withActivityOptions(reference, options)`:

| Opción | Campo del Server |
| --- | --- |
| `taskQueue` | `queue` |
| `startToCloseTimeout` | `start_to_close_timeout` |
| `scheduleToStartTimeout` | `schedule_to_start_timeout` |
| `scheduleToCloseTimeout` | `schedule_to_close_timeout` |
| `heartbeatTimeout` | `heartbeat_timeout` |
| `retryPolicy` (`maxAttempts`, `backoffSeconds`, `nonRetryableErrorTypes`) | `retry_policy` |
| `cancellationPolicy` (`try_cancel`, `wait_cancellation_completed`, `abandon`) | `cancellation_policy` |
| `workerSession` | `worker_session`; consulta [Sesiones de worker](#worker-sessions) |

[Opciones de actividad entre SDK](../defining-workflows/activities.md#options) las compara con las
de los demás SDK.
Sin una política de reintentos, una actividad tiene
[un solo intento](../defining-workflows/activities.md#options).

### Causas de los fallos {#failure-causes}

Asigna a un `ApplicationFailure` una `FailureCause` como `cause`. Esa causa puede
tener a su vez otra causa, y así sucesivamente. El workflow encuentra los tipos y
los mensajes de todas ellas en `causes` del `ActivityFailure` que captura, primero
la causa inmediata:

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

Las causas nunca influyen en los reintentos. Necesitan un ajuste del Server que está
desactivado de forma predeterminada; sin él, el fallo llega sin causas. Una
`cause` de otro tipo se queda en el worker, y las causas de una actividad local no
se envían. Consulta
[Cadenas de causas de fallos de actividad](/docs/failures-and-recovery#activity-failure-cause-chains).

### Actividades locales {#local-activities}

`ctx.localActivity(reference, ...args)` ejecuta una actividad breve dentro del
worker de workflows durante la tarea de workflow, sin tarea de actividad.
Necesita la capacidad `local_activities` del Server. Una actividad local solo
se ejecuta en el ámbito raíz y fuera de los combinadores, y no acepta
`taskQueue` ni `scheduleToStartTimeout`. Cada reintento espera su backoff
mientras retiene la tarea de workflow, y un worker perdido vuelve a ejecutar la
actividad desde el intento 1, así que mantén las actividades locales breves e
idempotentes. Usa `ctx.activity()` para calendarios de reintentos largos.

### Sesiones de worker {#worker-sessions}

Una [sesión de worker](../features/worker-sessions.md) ejecuta una serie de
actividades en el único worker que tiene su lease. Define `workerSession` en las
opciones de cada actividad, y define `workerSessions` en los workers, incluidos
los que ejecutan el workflow. Los campos de la sesión son `id`, `taskQueue`,
`requirements`, `leaseSeconds`, `ttlSeconds` y `maxConcurrentActivities`.
`mustExist: true` ejecuta la actividad solo en una sesión que ya existe, y
`noReacquire: true` impide que otro worker se haga cargo de la sesión.

El worker renueva sus sesiones, también mientras drena, y las cierra al
apagarse. En una actividad, `ctx.info.workerSessionId` identifica la sesión, y
`ctx.closeWorkerSession(reason)` la cierra antes de que se informe del resultado
del intento. Si el worker pierde la sesión, `ctx.signal` se aborta con el motivo
`session_lost`. `client.workerSessions()` enumera las sesiones del namespace y
`client.workerSession(id)` describe una.

## Iniciar un workflow con el cliente {#client}

`Client` es el cliente del plano de control. Inicia workflows y devuelve un
`WorkflowHandle` vinculado a la ejecución.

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

Para ejecutar los dos archivos con el Server local de la
[guía de inicio rápido](/docs/quickstart/), arranca el worker en una terminal.
Ctrl+C lo detiene:

```bash
DW_WORKER_TOKEN=dev-token node worker.ts
```

Arranca el cliente en otra. Imprime el recibo al cabo de unos cinco segundos:

```bash
DW_OPERATOR_TOKEN=dev-token node client.ts
```

`client.start()` también acepta `runTimeoutSeconds`, `timeoutCleanupSeconds`
(consulta [Limpieza por timeout](#timeout-cleanup)), `duplicatePolicy`,
`businessKey`, `memo` y `searchAttributes`. Con `duplicatePolicy: 'fail'`, el
valor predeterminado, un segundo inicio con el mismo ID de workflow se rechaza
con un `ServerError` cuyo `reason` es `instance_already_started`, incluso después
de que la ejecución se haya cerrado. `'use-existing'` devuelve la ejecución si
todavía está abierta. `handle.result()`
espera a que termine la ejecución, sigue continue-as-new
hasta la ejecución actual y lanza `WorkflowFailedError` o `WorkflowClosedError`
cuando la ejecución no se completó. `client.handle(workflowId, runId?)`
devuelve un handle para una ejecución que inició otro proceso.

`handle.result({ timeoutMs: 30_000 })` deja de esperar a los 30 segundos con un
`ResultTimeoutError`. La ejecución continúa. Si ningún worker de la cola de tareas
ejecuta el workflow o la siguiente actividad, a menudo por un nombre mal escrito, el
cliente muestra una advertencia a los 5 segundos y otra a los 30. La opción `logger`
de `Client` la envía a otro lugar.

Un handle también cancela y termina la ejecución, lee su historial con
`handle.history()`, añade mensajes a sus [flujos de mensajes](#message-streams)
y hace [redrive y repair](#redrive-and-repair) de ella.
`client.createSchedule()` crea una programación y devuelve un `ScheduleHandle` que la describe, actualiza, pausa, reanuda, dispara,
rellena y elimina, y que lee su historial de auditoría con `history()`.

### Listar workflows {#list-workflows}

`client.listWorkflows()` lee una página de las ejecuciones del namespace, de la
más reciente a la más antigua, y `client.workflows()` recorre todas las páginas
como un iterador asíncrono:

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

`query` es una [consulta de visibilidad](./visibility-query-language.md) sobre
los campos de la ejecución y los atributos de búsqueda registrados; un término
simple coincide en cambio con los ID de workflow y las claves de negocio.
`status` es `running`, `completed`, `failed`, `cancelled` o `terminated`, y
`pageSize` va de 1 a 200 (el valor predeterminado del Server es 50). Devuelve
el `nextPageToken` de una página con los mismos filtros para leer la página
siguiente. Cada `WorkflowSummary` contiene los ID de workflow y de ejecución, el
tipo, la clave de negocio, la cola de tareas, el estado, las horas de inicio y
de cierre y los atributos de búsqueda, y la entrada completa del Server en
`raw`. El listado usa solo `fetch`, así que funciona dondequiera que funcione
el cliente, Cloudflare Workers incluido.

### Namespaces {#namespaces}

El cliente administra namespaces con un token `admin`:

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

`createNamespace()` conserva las ejecuciones cerradas durante 30 días, salvo que
definas `retentionDays`. En `updateNamespace()`, un timeout con el valor `null`
vuelve al timeout de actividad predeterminado del Server, o elimina ese máximo
de workflow. `describeNamespace(name)` lee un namespace.
`deleteNamespace(name)` elimina el namespace y todo lo que contiene, incluidas
las ejecuciones abiertas, y no se puede deshacer.

### Limpieza por timeout {#timeout-cleanup}

`timeoutCleanupSeconds` (de 1 a 86.400) en `client.start()`,
`client.signalWithStart()` y `ctx.child()` reserva el final del timeout de
ejecución del workflow o de la ejecución para la limpieza. Al llegar el plazo
de trabajo, la llamada que el workflow está esperando se rechaza con un
`CancelledError` cuyo `cancellationCause` es `'timeout'`. El workflow puede
limpiar, por ejemplo ejecutar las compensaciones de su [saga](#sagas), y
después la ejecución se cierra por tiempo agotado.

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

El cliente fija el timeout y el margen al iniciar la ejecución:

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

El margen necesita `executionTimeoutSeconds` o `runTimeoutSeconds`, cada uno
más largo que el margen, y el cliente lo comprueba antes de enviar. El Server
solo admite el inicio cuando un worker activo de la cola de tareas anuncia la
limpieza por timeout, lo que hace todo worker de TypeScript que ejecuta
workflows; en otro caso, el inicio lanza `TimeoutCleanupNotSupportedError`,
con la `taskQueue`, y no se inicia nada. Consulta
[Limpieza activada por plazo](../features/timeouts.md#timeout-cleanup).

### Redrive y repair {#redrive-and-repair}

`handle.redrive({ requestId })` continúa una ejecución fallida en una nueva
ejecución que reutiliza los resultados de los pasos anteriores al fallo, y
`handle.repair()` recupera una ejecución abierta cuya tarea de workflow se
perdió o quedó bloqueada. El redrive necesita un handle sobre la ejecución
fallida, y la ejecución debe haberse iniciado desde un workflow definido con
una `revision`:

```ts title="redrive.ts"
import { defineActivity, defineWorkflow } from '@durable-workflow/sdk/workflow';

const charge = defineActivity<[orderId: string], string>('orders.charge');

export const checkout = defineWorkflow(
  'orders.checkout',
  async (ctx, orderId: string) => ctx.activity(charge, orderId),
  { revision: 'v2' },
);
```

Un programa aparte hace el redrive o el repair de una ejecución:

```ts title="redrive-order.ts"
import { Client } from '@durable-workflow/sdk/client';

const client = new Client({ endpoint: 'http://localhost:8080', token: process.env.DW_OPERATOR_TOKEN });

const redriven = await client.handle('order-45', 'run-id-of-the-failed-run').redrive({ requestId: 'incident-42' });
console.log(redriven.runId, redriven.resumeStepSequence);

const repaired = await client.handle('order-46').repair();
console.log(repaired.outcome); // 'repair_dispatched' or 'repair_not_needed'
```

Una revisión tiene de 1 a 128 letras ASCII, dígitos, puntos, guiones bajos o
guiones, y empieza por una letra o un dígito. El worker la registra como la
huella de definición de workflow `revision:v1:<revision>`, la misma huella que
registra un worker de Go para esa revisión. Native registra la huella en cada
ejecución que inicia y la compara antes de un redrive. Conserva la revisión
cuando el código cambia de forma compatible, como en una refactorización o una
recompilación, y cámbiala cuando el código reproduciría de otra manera los
historiales existentes. Un workflow definido sin revisión no registra ninguna
huella, y el Server se niega a hacer redrive de sus ejecuciones con
`workflow_definition_unavailable_or_changed`.

El `RedriveReceipt` tiene `sourceRunId`, `runId`, `resumeStepSequence`,
`taskId` y un `handle` sobre la nueva ejecución; hacer redrive de una ejecución
a la que ya se le hizo redrive devuelve su nueva ejecución. `handle.repair()`
repara la ejecución que selecciona el handle, o la ejecución actual cuando el
handle no tiene ID de ejecución, y su `RepairReceipt` tiene `runId`,
`commandId`, `outcome` y el `definitionRouting` del Server. Los rechazos son un
`ServerError` con el motivo del Server. Ninguna de las dos solicitudes se
reintenta. Consulta
[Hacer redrive de un run fallido](../failures-and-recovery.md#redrive) y
[Repair](../failures-and-recovery.md#repair).

## Señales {#signals}

Un workflow declara las señales que acepta en `defineWorkflow` y después espera
una con `ctx.waitForSignal()` o gestiona cada una con `ctx.setSignalHandler()`.
El Server rechaza una señal que el worker no declaró.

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

Registra `review` en el worker. El cliente es un programa aparte:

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

`client.signalWithStart()` necesita la capacidad `signal_with_start` del
Server; consulta [Señales de workflow](../features/signals.md#signal-with-start).

Cada señal lleva una clave de solicitud, aleatoria salvo que pases la tuya con
`handle.signalWithOptions()`. Reenvía la misma clave tras un resultado incierto
y el Server admite la señal una sola vez y devuelve el recibo original con
`retained: true`. La misma clave con una señal distinta se rechaza con
`request_id_conflict`.

```ts title="signal-retry.ts"
import { Client } from '@durable-workflow/sdk/client';
import { defineSignal } from '@durable-workflow/sdk/workflow';

const approve = defineSignal<[approver: string]>('orders.approve');

const client = new Client({ endpoint: 'http://localhost:8080', token: process.env.DW_OPERATOR_TOKEN });
const receipt = await client.handle('review-42').signalWithOptions(approve, ['carol'], { requestId: 'approve-review-42' });
console.log(receipt.requestId, receipt.retained);
```

### Enviar una señal a otro workflow {#signal-external}

`ctx.signalExternalWorkflow(target, signal, ...args)` envía una señal a otro
workflow del namespace desde el código de workflow. `target` es un ID de
workflow, o `{ workflowId, runId }` para enviar la señal solo a esa ejecución.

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

El Server entrega la señal en la transacción que la registra, con la ejecución
emisora y la secuencia del comando como clave, así que el destino la admite una
sola vez. El emisor se reanuda en su siguiente tarea de workflow con un
`ExternalSignalResult`. Un destino que no existe, que se ha cerrado o que
rechaza la señal es un resultado (`delivered: false`, con `outcome` y
`reason`), no una excepción. La reproducción devuelve el resultado registrado y
nunca vuelve a enviar la señal. El Server debe anunciar
`signal_external_workflow`. No se puede enviar una señal en un ámbito de
cancelación, mientras la ejecución limpia tras su cancelación ni como miembro
de `ctx.all()` o `ctx.race()`, y no se esperan dos señales a la vez con
`Promise.all()`. El SDK rechaza esas formas antes de enviar nada.

## Flujos de mensajes {#message-streams}

Un flujo de mensajes es una bandeja de entrada ordenada y deduplicada de un
workflow. Un productor añade mensajes con
`handle.appendMessage(stream, messageId, ...args)`, y el código de workflow los
lee con `ctx.messageStream(stream).receive(maxItems)` o `.receiveOne()`.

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

El cliente añade mensajes desde su propio programa:

```ts title="append-message.ts"
import { Client } from '@durable-workflow/sdk/client';

const client = new Client({ endpoint: 'http://localhost:8080', token: process.env.DW_OPERATOR_TOKEN });
const receipt = await client.handle('ticket-9').appendMessage('chat-turns', 'turn-1', { text: 'Where is my order?' });
console.log(receipt.position, receipt.duplicate);
```

El Server asigna a cada mensaje la siguiente posición del flujo y descarta un
ID de mensaje repetido: añadir el mismo ID con los mismos argumentos devuelve la
posición original con `duplicate: true` y no entrega nada, y hacerlo con otros
argumentos produce un `ServerError` con el motivo `message_identity_conflict`.
Una recepción devuelve cada mensaje una vez, en orden de posición, a través de
la reproducción, de un worker sustituido y de continue-as-new. Se espera por sí
sola, no como miembro de `ctx.all()` o `ctx.race()`. Los nombres de flujo tienen
de 1 a 128 caracteres y los ID de mensaje de 1 a 191, entre letras, dígitos,
`.`, `_`, `:` o `-`, y se comprueban antes de enviar; los argumentos siempre se
envían en línea. Consulta [Flujos de mensajes](../features/message-streams.md).

## Flujos de salida de workflows {#workflow-streams}

Un workflow escribe el progreso, líneas de log o los tokens de un modelo en un
flujo de salida con nombre, y los clientes lo leen mientras el workflow se
ejecuta:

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

El bucle espera el primer elemento del flujo, luego los nuevos, y termina cuando
se cierra el flujo o el workflow se completa. Si antes el workflow falla o se
cancela, el bucle lanza el mismo error que lanza `handle.result()`. Si el
productor terminó el flujo con `ctx.failWorkflowStream()`, el bucle lanza un
`WorkflowStreamFailedError`. Cuando una ejecución pasa a otra con continue-as-new
y deja el flujo abierto, el bucle sigue con el flujo de la ejecución siguiente.

- **Seguir después de un reinicio:** las posiciones empiezan en 0 en cada
  ejecución. Guarda `item.runId` e `item.offset` junto con el efecto del elemento.
  Después sigue leyendo con
  `client.handle(workflowId, runId).workflowStream('progress').items({ from: offset + 1 })`.
- **La reproducción** no vuelve a escribir un elemento.
- **Elementos grandes:** un elemento que el Server guarda en almacenamiento
  externo tiene una `payloadReference` en lugar de su `payload`.

Consulta [Flujos de salida de workflows](./workflow-streams.md) para conocer la
entrega, los límites y los demás SDK.

## Consultas {#queries}

Un manejador de consultas lee el estado del workflow y devuelve un valor de
forma síncrona. Una tarea de consulta reproduce el historial de la ejecución en
una ejecución limpia y llama al manejador, así que un manejador no debe cambiar
el estado.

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

El cliente consulta desde su propio programa:

```ts title="query-cart.ts"
import { Client } from '@durable-workflow/sdk/client';
import { itemCount } from './queries.ts';

const client = new Client({ endpoint: 'http://localhost:8080', token: process.env.DW_OPERATOR_TOKEN });
const handle = client.handle<string[]>('cart-7');
console.log(await handle.query(itemCount));
```

Una consulta sin manejador falla con `WorkflowQueryFailedError` y el motivo
`rejected_unknown_query`.

## Actualizaciones {#updates}

Una actualización cambia el estado del workflow y devuelve un resultado a quien
la llama. Declárala en `defineWorkflow`, define un manejador con
`ctx.setUpdateHandler()` y llámala con `handle.update(reference, args)`.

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

El cliente envía actualizaciones desde su propio programa:

```ts title="update-order.ts"
import { Client } from '@durable-workflow/sdk/client';
import { addItem, close, order } from './updates.ts';

const client = new Client({ endpoint: 'http://localhost:8080', token: process.env.DW_OPERATOR_TOKEN });
const handle = await client.start(order, { workflowId: 'order-44', taskQueue: 'orders', args: ['order-44'] });
console.log(await handle.update(addItem, ['sku-1', 2], { requestId: 'add-sku-1' })); // 1
await handle.update(close, []);
```

`handle.update()` envía un `requestId` (aleatorio salvo que pases uno); reenviar
la misma clave devuelve el resultado original. Una actualización fallida o
rechazada lanza `WorkflowUpdateFailedError`.

Un `validator` se ejecuta antes de que el Server acepte la actualización cuando
el workflow la incluye en `updateValidators` y el Server anuncia la validación
síncrona de actualizaciones. Un validador que lanza una excepción rechaza la
actualización antes de que el Server la acepte.

Un manejador de actualizaciones no puede esperar una actividad, un
temporizador, un workflow hijo ni otra llamada duradera. Debe resolverse antes
de que termine la tarea de workflow, y uno que espera una llamada duradera se
rechaza con `update_handler_not_settled`. Cambia el estado en el manejador y
deja que el código principal del workflow haga el trabajo duradero, como hace
el ejemplo anterior con `ctx.condition()`.

## Temporizadores y condiciones {#timers}

- `ctx.sleep(seconds)` inicia un temporizador duradero de un número entero de
  segundos.
- `ctx.condition(key, predicate, { timeout })` espera hasta que
  `predicate()` se cumple. Los manejadores de señales y las actualizaciones la
  despiertan. Se resuelve con `true`, o con `false` cuando el tiempo límite
  opcional (en segundos enteros) vence antes. La `key`, no el código fuente del
  predicado, identifica la espera en el historial; pasa otra `revision` cuando
  cambie el significado del predicado.
- `ctx.waitForSignal(reference, { timeout })` se resuelve con los argumentos de
  la señal, o con `null` cuando vence el tiempo límite.

### Tiempo del workflow {#workflow-time}

`ctx.now()` devuelve un `Date` que es el mismo en cada reproducción, así que el
código de workflow puede compararlo con un plazo:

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

El reloj empieza en la hora en que se inició la ejecución. Después avanza con
cada resultado que recibe el workflow: el de una actividad, un temporizador, un
workflow hijo, una operación de servicio o un tiempo límite vencido. Después de
`ctx.waitForSignal()` marca la hora en que llegó la señal, salvo que el workflow
ya hubiera recibido un resultado con una hora posterior. Tras un grupo marca la
hora del último miembro en terminar y, tras una carrera, la hora en que esta se
decidió.

- Una condición que pasó a ser verdadera, el manejador de una señal, un efecto
  secundario y una actividad local no lo hacen avanzar. Para registrar la hora
  después de uno de ellos, usa `await ctx.sideEffect(() => Date.now())`.

## Workflows hijos {#child-workflows}

`ctx.child(workflow, options)` inicia un workflow hijo y se resuelve con su
resultado. Se rechaza con `ChildWorkflowFailure` cuando el hijo falla, se
cancela o se termina. El workflow puede ser una definición o un nombre de wire
como cadena, así que el hijo puede ejecutarse en un worker escrito en cualquier
lenguaje.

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

Las opciones del hijo son `args`, `workflowId`, `taskQueue`,
`parentClosePolicy`, `cancellationPolicy`, `executionTimeoutSeconds`,
`runTimeoutSeconds`, `retryPolicy` y `timeoutCleanupSeconds` (consulta
[Limpieza por timeout](#timeout-cleanup)). El Server rechaza un ID de workflow
hijo que ya usó otro workflow del namespace (`child_workflow_id_unavailable`).
Derívalo de algo único de la ejecución, u omítelo y el Server asignará uno.

`retryPolicy` acepta `maxAttempts`, `backoffSeconds` y
`nonRetryableErrorTypes`, que se comprueban igual que la política de reintentos
de una actividad. Tras cada fallo reintentable, el Server inicia una nueva
ejecución con el mismo ID de workflow hijo, y el padre solo ve el resultado o
el fallo de la última ejecución. Un hijo nuevo con una política necesita la
capacidad `child_workflow_retry_policy` del Server, y sin ella el SDK lo
rechaza antes de enviar nada.

### Operaciones de servicio {#service-operations}

Un workflow llama a una operación que publica otro espacio de nombres y obtiene su
resultado:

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

`ctx.startServiceOperation()` devuelve el ID de la llamada en cuanto esta se
admite, y no espera el resultado. `duplicatePolicy` indica qué ocurre cuando el
workflow que la operación inicia ya se está ejecutando: `'fail'`, el valor
predeterminado, o `'use-existing'` para esperar esa ejecución. Consulta
[Llamadas de servicio entre espacios de nombres](./service-operations.md) para
saber cómo publicar una operación.

### Continue-as-new {#continue-as-new}

`ctx.continueAsNew(args, { workflowType, taskQueue, targetBuild })` cierra la
ejecución e inicia otra limpia con el mismo ID de workflow. El
`handle.result()` del cliente sigue la cadena hasta la última ejecución.
`targetBuild: 'promoted'` inicia la siguiente ejecución en la compilación
promovida de la cola de tareas, y `'inherited'`, el valor predeterminado del
Server, conserva la compilación de esta ejecución. Cuando la cola no tiene
compilación promovida, el worker hace fallar la tarea de workflow con
`promoted_build_unavailable`, y el Server la reintenta más tarde. Consulta
[Continuar en una compilación promovida](../features/continue-as-new.md#continue-on-a-promoted-build).

`ctx.historyBudget()` lee el número de eventos, el tamaño, el fan-out y la
presión que el Server calcula para la ejecución, y registra la lectura como un
efecto secundario, de modo que un bucle que continúa según la recomendación del
Server decide lo mismo durante la reproducción:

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

Cada llamada registra una lectura. Consulta
[Presupuesto de historial](../features/continue-as-new.md#history-budget).

## Grupos paralelos y selección {#parallel-groups}

Los combinadores agrupan llamadas duraderas para que su orden en el historial
nunca dependa del momento en que terminen:

| Llamada | Resultado |
| --- | --- |
| `ctx.all(members)` | Los valores en el orden de los miembros. Se rechaza con el primer fallo que registra el historial. `{ onFailure: 'cancel_remaining' }` cancela los miembros abiertos cuando hay un fallo. |
| `ctx.allSettled(members)` | Valores `PromiseSettledResult` en el orden de los miembros. |
| `ctx.race({ a, b })` | El primer miembro que se resuelve, como `{ key, value }`. Su fallo rechaza la carrera. |
| `ctx.any({ a, b })` | El primer miembro que tiene éxito. Se rechaza con un `AggregateError` cuando fallan todos los miembros. |

Un miembro es una llamada duradera hecha en el mismo ámbito, o una rama
`(m) => ...` que puede esperar primero funciones auxiliares no duraderas y
después hace exactamente una llamada duradera mediante `m`.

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

Una selección tiene dos miembros, y el par debe ser uno de los que el Server
enumera en su capacidad `selection_member_pairs`. `cancelLosers()` cancela una
actividad o un temporizador perdedor que siga abierto. Una rama de miembro que
hace una segunda llamada duradera se rechaza con `group_member_extra_call`,
porque el Server admite juntas las llamadas de un grupo. Para más de un paso
por miembro, convierte cada miembro en un workflow hijo o ejecuta los pasos
después de que se resuelva el combinador.

Si un miembro ya está decidido cuando empieza la carrera, gana de inmediato y la
carrera no inicia nada. Es el caso de una señal que ya ha llegado o de una
condición que es verdadera. Así, un pago que compite con una cancelación no se
inicia si la cancelación ya ha llegado. Si ambos están decididos, gana el
primer miembro.

Todavía puedes esperar al miembro que perdió. Si nunca se inició, se inicia en
ese momento, y `waitForSignal()` o `condition()` comienza una espera nueva.

## Cancelación {#cancellation}

`handle.cancel()` cierra la ejecución como cancelada de inmediato.
`handle.requestCancellation()` pide al workflow que se cancele de forma
cooperativa: la llamada que el workflow está esperando se rechaza con
`CancelledError`, `ctx.signal` se aborta y el workflow puede limpiar antes de
cerrarse como cancelado.

`ctx.cancellationScope(body)` abre un ámbito cuyas llamadas puedes cancelar
juntas con `scope.cancel(reason)`. `{ shieldParent: true }` impide que la
cancelación del ámbito que lo contiene lo alcance.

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

La cancelación cooperativa y los ámbitos necesitan la capacidad
`cancellation_scopes` del Server. Un ámbito no puede abrirse después de una
espera de señal o de condición, ni de una actividad local, en la misma tarea, y
un workflow hijo dentro de un grupo no puede pertenecer a un ámbito. Consulta
[Cancelación](../features/cancel-and-terminate.md).

Si la ejecución se cancela mientras el workflow espera dentro de un ámbito de
cancelación, una llamada de limpieza normal situada después del ámbito nunca
empieza.
`ctx.cancellationShield(body)` retiene la cancelación de la ejecución mientras se
ejecuta `body`. Úsalo para hacer la limpieza después de un ámbito. Consulta
[Limpiar en torno a un ámbito](../features/cancel-and-terminate.md#cleanup-around-scope). Desde el
SDK de TypeScript 0.5.1 también protege un ámbito que abras dentro.

## Sagas {#sagas}

`ctx.saga()` devuelve una `Saga`. Registra una compensación después de que
tenga éxito cada paso hacia delante, con `addCompensation(activity, ...args)` o
`addCompensation(name, fn)`, donde `fn` recibe el contexto del workflow y hace
sus propias llamadas duraderas. `saga.run(forward)` ejecuta `forward` con la
saga y, cuando lanza una excepción, compensa y la vuelve a lanzar;
`saga.compensate(failure)` hace lo mismo con un fallo que capturaste tú mismo.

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

Las compensaciones se ejecutan en orden inverso al de registro, de una en una,
en el ámbito raíz y con la cancelación de la ejecución en espera, así que una
ejecución o un ámbito cancelados siguen compensando. La primera compensación
que falla detiene las demás con un `SagaCompensationFailed`, que contiene el
`initiatingFailure`, el `compensationFailure` y el nombre, el tipo de actividad
y el orden de registro de la compensación. La saga vive en la memoria del
workflow y no registra nada propio; la reproducción la reconstruye. Consulta
[Sagas](../features/sagas.md).

## Identidad del workflow y logs {#identity-and-logging}

`ctx.workflowId` y `ctx.runId` leen la identidad de la ejecución. Ambos son
iguales en cada reproducción, y una ejecución iniciada por continue-as-new
conserva el ID de workflow y tiene su propio ID de ejecución. `ctx.logger` tiene
los métodos `debug`, `info`, `warn` y `error`:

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

El logger escribe en la opción `logger` del worker y añade `workflowId`,
`runId` y `workflowType` a cada registro. Descarta los registros mientras la
ejecución reproduce el historial, así que cada línea se escribe una vez y no en
cada tarea de workflow. Los manejadores de consultas y los validadores de
actualizaciones leen la identidad, pero no registran nada. Una tarea de
workflow que falla y se reintenta vuelve a ejecutar su código nuevo, así que
puede repetir esas líneas. Sin conexión, `replay()` acepta las opciones
`workflowId`, `runId` y `logger`, y en otro caso lee la identidad del evento
`WorkflowStarted` del historial.

## Efectos secundarios, versionado y metadatos {#versioning}

- `ctx.sideEffect(fn)` registra el valor de `fn()` una vez; la reproducción
  devuelve el valor registrado sin llamar a `fn`. Devuelve un valor que el
  códec conserve sin cambios en el viaje de ida y vuelta.
- `ctx.patched(changeId)` devuelve `true` para las ejecuciones que llegan al
  punto de cambio con código que tiene el parche, y `false` para las
  ejecuciones registradas antes de él. `ctx.getVersion(changeId, min, max)` es
  la forma con rango, y devuelve `DEFAULT_VERSION` (`-1`) para las ejecuciones
  registradas sin marcador. Consulta [Versionado](../features/versioning.md).
- `ctx.deprecatePatch(changeId)` sustituye a `ctx.patched(changeId)` en el
  mismo lugar cuando ninguna ejecución abierta toma la rama heredada y la
  eliminas. Una ejecución nueva registra el mismo marcador, y las ejecuciones
  que lo registraron se siguen reproduciendo. No devuelve ninguna decisión.
- `ctx.scheduleOrigin()` devuelve el disparo de la programación que inició la
  ejecución (`scheduleId`, `occurrenceTime` y `triggerNumber`), leído de su
  evento `ScheduleTriggered` registrado, o `null` cuando no la inició ninguna
  programación. Consulta
  [Leer la ocurrencia en el código del workflow](../features/schedules.md#reading-the-occurrence).
- `ctx.upsertMemo(entries)` y `ctx.upsertSearchAttributes(attributes, types)`
  cambian el memo y los atributos de búsqueda tipados de la ejecución.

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

Cuando ninguna ejecución abierta tome la rama heredada, elimínala y conserva el
punto de cambio:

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

Para que un operador pueda activar un parche cuando todos los workers lo tengan,
incluye su ID de cambio en la opción `supportedPatchIds` del worker.
`ctx.patched()` sigue entonces el despliegue descrito en
[Parches escalonados](../features/versioning.md#staged-patches).
Un ID de cambio escalonado no se puede usar con `ctx.getVersion()`.

## Payloads {#payloads}

Cada payload es un frame Avro de objeto único en base64 del esquema compartido
`durable_workflow.protocol.Value`, así que los valores hacen el viaje de ida y
vuelta con los demás SDK. El códec no tiene dependencias:

```ts title="payloads.ts"
import { avroDouble, decodePayload, encodePayload } from '@durable-workflow/sdk';

const blob = encodePayload({ id: 42, ratio: avroDouble(7), tags: ['a'] });
console.log(decodePayload(blob)); // { id: 42, ratio: 7, tags: ['a'] }
console.log(decodePayload(blob, { longs: 'bigint' })); // { id: 42n, ratio: 7, tags: ['a'] }
```

- Un `number` entero seguro o un `bigint` de 64 bits con signo se codifica como
  long, y los demás números finitos y `avroDouble(n)`, como double.
- Un long se decodifica como `number`. Uno fuera de ±(2^53−1) se rechaza con
  `unsafe_integer`, salvo que el worker o el cliente decodifique con
  `longs: 'bigint'`.
- Las instancias de clase (incluida `Date`), las funciones, los símbolos,
  `undefined` dentro de un valor, los ciclos, los arrays dispersos, `NaN` y
  `±Infinity` se rechazan con un `CodecError`. Envía las fechas como cadenas
  ISO 8601.
- La decodificación se detiene al superar 1.048.576 valores o 1024 niveles de
  anidamiento.

Con `externalPayloads: { offload: true }` en el cliente o en el worker, los
payloads que superan el umbral de la política de almacenamiento del namespace
se suben y se envían como referencias; consulta
[Almacenamiento externo de payloads](../features/external-payload-storage.md).
La descarga está desactivada de forma predeterminada, y el SDK siempre obtiene
y verifica las referencias que recibe. `avroJson: true` envía Avro JSON en las
rutas donde el Server lo anuncia; consulta
[Workers Avro JSON](./avro-json-workers.md).

## Errores {#errors}

| Error | Dónde | Significado |
| --- | --- | --- |
| `ApplicationFailure` | Actividades y workflows | Un fallo con `type` portable, indicador `nonRetryable` y `details`. |
| `ActivityFailure` | Código de workflow | Una actividad falló después de sus reintentos. `failureType`, `nonRetryable`, `details`, `timeoutKind` y [`causes`](#failure-causes) lo describen. |
| `ServiceOperationFailure` | Código de workflow | Una [operación de servicio](#service-operations) falló, se rechazó o se canceló. `failureType`, `outcome` y `closedReason` lo describen. |
| `ChildWorkflowFailure` | Código de workflow | Un workflow hijo falló, se canceló o se terminó. |
| `CancelledError` | Código de workflow | Un ámbito o la ejecución se canceló en la llamada que se esperaba. `cancellationCause` es `'timeout'` cuando empezó la [limpieza por timeout](#timeout-cleanup) de la ejecución. |
| `SagaCompensationFailed` | Código de workflow | Falló una compensación de una [saga](#sagas). |
| `ActivityHeartbeatResumeUnavailable` | Actividades | El claim del intento no lleva información de checkpoint de heartbeat. |
| `WorkflowFailedError` | Cliente | La ejecución falló. |
| `WorkflowClosedError` | Cliente | La ejecución se canceló, se terminó o agotó su tiempo. |
| `WorkflowQueryFailedError` | Cliente | La consulta no tenía manejador o su manejador lanzó una excepción. |
| `WorkflowUpdateFailedError` | Cliente | La actualización falló o se rechazó. |
| `WorkflowStreamFailedError` | Cliente | El productor terminó con un error el [flujo](#workflow-streams) que lee el cliente. `reason` es el motivo que indicó el productor. |
| `ActivityOutcomesLostError` | `worker.run()` | El worker se detuvo mientras el Server no respondía, y se perdió el resultado de una actividad terminada. `activities` indica cada una. |
| `UnsupportedWorkflowPatchError` | `replay()` | El historial registra un [parche escalonado](../features/versioning.md#staged-patches) que `stagedPatchIds` no incluye. |
| `TimeoutCleanupNotSupportedError` | Cliente | Ningún worker activo de la cola de tareas anuncia la limpieza por timeout, así que se rechazó el inicio. |
| `ServerError`, `TransportError` | Cliente y worker | El Server rechazó una solicitud, o no se pudo enviar o leer. |

Un workflow que lanza una excepción hace fallar su ejecución. Una forma que el
protocolo no puede expresar, como una espera concurrente sin agrupar, hace
fallar en su lugar la tarea de workflow con un rechazo tipado. La ejecución
sigue abierta. Despliega el código corregido y después
[repara la ejecución](../features/versioning.md#blocked-run).

## Si algo no funciona {#troubleshooting}

| Qué ves | Qué hacer |
| --- | --- |
| `Cannot use import statement outside a module` | Ejecuta `npm pkg set type=module`. |
| `HTTP 401 (unauthorized)` | Indica el token con el que se inició el Server. |
| `no answer from http://...` | El Server no se está ejecutando en esa dirección, el `endpoint`. |
| `HTTP 409 (instance_already_started)` | Inicia cada workflow con un `workflowId` nuevo. |
| `workflow "..." waits: no worker ...` | Los nombres del mensaje no coinciden: la `taskQueue`, o el nombre del workflow o de la actividad. |
| El cliente espera y el worker muestra `workflow task failed` | Corrige lo que indica el mensaje y reinicia el worker. La ejecución continúa por sí sola. |
| `workflow task failed` con `NondeterminismError` | Has cambiado el código de un workflow que tiene ejecuciones abiertas. Conserva para ellas los pasos antiguos con [`ctx.patched()`](../features/versioning.md), reinicia el worker y [repara la ejecución](../features/versioning.md#blocked-run). |
| El worker muestra `activity attempt failed` | `next` en el mensaje indica si habrá otro intento. La `retryPolicy` de la actividad fija cuántos tiene. |

## Probar workflows en el mismo proceso {#in-process-tests}

`WorkflowTestEnvironment` ejecuta un workflow en tu prueba, sin Server ni worker.
Las esperas no consumen tiempo, porque el reloj del entorno salta al siguiente
temporizador:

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

- `mockActivity()` sustituye una actividad. Pasa las implementaciones reales en
  `activities`. Los reintentos y los tiempos límite siguen las opciones de la
  actividad, y `{ takesSeconds: 40 }` hace que una actividad simulada tarde 40
  segundos en el reloj del entorno.
- Los workflows hijos incluidos en `workflows` también se ejecutan.
  `mockChildWorkflow()` y `mockServiceOperation()` sustituyen los workflows hijos
  y las operaciones de servicio por una función.
- El handle envía señales, consultas, actualizaciones y cancelaciones.
  `env.sleep(3600)` adelanta el reloj una hora.
- El código que no es determinista hace fallar la prueba, y también una ejecución
  que espera algo que nadie envía.

El entorno no tiene sesiones de worker, flujos de mensajes, flujos de salida de
workflows ni parches escalonados, y no aplica los tiempos límite de heartbeat.
Prueba todo eso con un
[Server de desarrollo](/docs/testing/#test-against-a-development-server).

## Pruebas de reproducción {#replay}

`replay(definition, history)` de `@durable-workflow/sdk/testing` ejecuta una
definición de workflow con el historial registrado de una ejecución, sin Server ni
worker, y devuelve los pasos que enviaría el código. Hazlo antes de desplegar un
cambio de workflow. Un `outcome` de `nondeterminism` significa que el código
modificado ya no coincide con la ejecución, e indica la secuencia y el evento
registrado. Un paso con [argumentos distintos](../features/versioning.md#test) de
los registrados tampoco coincide, por ejemplo después de cambiar el nombre de un
campo de entrada.

El historial es uno de estos:

- El archivo que escribe `dw workflow:history-export`, ya parseado. Contiene todo
  lo que `replay()` necesita. En
  [Replay con cada SDK](/docs/testing/#service-sdk-replay) hay un ejemplo.
- Los eventos de `await client.handle('order-7').history()`. Contienen la entrada
  de una ejecución que inició un cliente. Para un workflow hijo, una ejecución
  iniciada por una programación o una ejecución posterior a continue-as-new, pasa
  la entrada en la opción `input`, por ejemplo `{ input: ['order-7', 1999] }`. Si el
  workflow lee `ctx.now()` antes de su primer resultado, pasa también `startedAt` de
  la descripción de la ejecución.

Si cifras los payloads, pasa tu decodificador como `decodePayload`. Con la
opción `longs: 'bigint'` del worker, pasa ahí
`(payload) => fromEnvelope(payload, { longs: 'bigint' })`. Un payload que no se
puede decodificar lanza un error que lo indica.

Para una ejecución con [parches escalonados](../features/versioning.md#staged-patches), pasa sus ID
como `stagedPatchIds` y reproduce una exportación que hayas obtenido con
`?schema_version=3` desde la
[ruta de exportación](/docs/testing/#replay-before-deployment).

## Lo que el SDK no ofrece {#not-provided}

- Manejadores de actualizaciones que esperan llamadas duraderas, y ramas de
  miembros de combinadores que hacen más de una llamada duradera; consulta
  [Actualizaciones](#updates) y [Grupos paralelos y selección](#parallel-groups).
- Llamadas de redrive y repair a nivel de cliente por ID de workflow; haz
  redrive y repair a través de un [handle](#redrive-and-repair).
- Un método de cliente de [uso de versiones](../features/versioning.md#check-version-usage).

[Qué admite cada SDK](/docs/capabilities/) compara la compatibilidad de cada
SDK.

## Más información {#further-reading}

- [Referencia de la API del SDK de TypeScript](https://typescript.durable-workflow.com/)
- [Notas de diseño](https://github.com/durable-workflow/sdk-typescript/tree/main/docs/design)
  sobre el modelo de autoría, el worker, el cliente, los payloads y el
  empaquetado
- [Opciones de actividad entre SDK](../defining-workflows/activities.md#options)
- [Server autoalojado](./server.md)
