---
sidebar_position: 10
title: SDK de TypeScript
description: Instala el SDK de TypeScript, ejecuta y prueba un worker completo para un servicio real, y descubre qué es diferente en TypeScript.
tags:
  - TypeScript
  - SDK
  - workers
  - polyglot
keywords:
  - SDK de TypeScript
  - '@durable-workflow/sdk'
  - worker TypeScript
  - workflow en Node.js
  - npm
---

# SDK de TypeScript {#typescript-sdk}

Si estás empezando, haz primero el [Inicio
rápido](/docs/quickstart/#choose-one-language) y [Tu segundo
workflow](/docs/second-workflow/), ambos en TypeScript. Esta página contiene un
worker completo para un servicio real y explica qué es diferente en TypeScript.
La [documentación del SDK de
TypeScript](https://typescript.durable-workflow.com/) contiene todas las
funciones y todos los tipos.

## Instalar {#install}

Crea primero un proyecto en un directorio vacío. Con `type=module`, Node.js lee
tus archivos como módulos ES:

```bash
npm init -y
npm pkg set type=module
%%artifact.typescriptNpmInstallCommand%%
```

| Entorno de ejecución | Qué se ejecuta |
| --- | --- |
| Node.js 22.18 o posterior, Bun, Deno | Workers y clientes |
| Cloudflare Workers, Vercel Edge Functions, navegadores | El cliente |

Node.js ejecuta directamente los archivos TypeScript. Para tu editor y para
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

Si tu build genera JavaScript, sustituye `noEmit` por `outDir`, y
`allowImportingTsExtensions` por `"rewriteRelativeImportExtensions": true`.

## Conectar y ejecutar un worker {#worker}

Pon el workflow y la definición de su actividad en un solo archivo. Tanto los
workers como los clientes lo importan:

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

El SDK no lee variables de entorno por sí mismo. Léelas en tu programa, con los
[nombres que usan todos los SDK](./sdk-environment.md):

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

Este programa inicia un pedido y espera su resultado:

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

Ejecuta `node worker.ts` en una terminal y `node start.ts` en otra.

- **Nombres:** lo que cuenta es `orders.process` y `orders.ship`. Puedes cambiar
  el nombre de las constantes, y un worker en otro lenguaje puede usar los
  mismos nombres.
- **Cuánto se ejecuta a la vez:** cuatro tareas de workflow y ocho actividades
  de forma predeterminada.
- **Parada:** al recibir Ctrl+C o `SIGTERM`, el worker deja de aceptar tareas
  nuevas y da 25 segundos a las actividades en curso para terminar. Puedes
  cambiarlo con `activityShutdownGraceMs`. El tiempo de parada de tu contenedor
  debe ser mayor que el del worker.

## Probar {#testing}

Esta prueba no necesita ni Server ni worker. Una función sustituye a la
actividad, y una espera como `ctx.sleep()` no tarda nada:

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

Ejecútala con `node --test`. [Pruebas](../testing.md) muestra cómo probar
señales, esperas largas y fallos, y cómo comprobar código modificado con una
ejecución registrada.

## Qué es diferente en TypeScript {#differences}

### Código que admite replay {#define}

Después de un reinicio, el worker vuelve a ejecutar tu workflow desde el
principio, con los resultados registrados. Entonces debe dar los mismos pasos en
el mismo orden. En un workflow, escribe:

| En lugar de | Esto |
| --- | --- |
| `Date.now()`, `new Date()` | `ctx.now()` |
| `Math.random()`, `crypto.randomUUID()` | `await ctx.sideEffect(() => …)` |
| `setTimeout` | `await ctx.sleep(…)` |
| `fetch`, archivos, una base de datos | una actividad |

`Promise.all`, `Promise.allSettled`, `Promise.race` y `Promise.any` funcionan con
pasos, y cada rama puede tener varios. Usa `ctx.all` o `ctx.race` si esperas una
condición, si los demás pasos deben cancelarse cuando uno falla o si el historial
debe decir qué paso ganó.

Antes de cambiar los pasos de un workflow que tiene ejecuciones abiertas, lee
[Cambiar un workflow con ejecuciones abiertas](../features/versioning.md).

### Escribe `await` antes de cada paso {#unhandled-rejections}

Si un workflow termina justo después de un paso sin `await`, ese paso ya no
puede ejecutarse. El SDK hace fallar entonces la tarea de workflow, y el log del
worker indica el paso y su línea. Corrige el código y reinicia el worker, y la
ejecución continúa. Lo mismo ocurre cuando usas la promesa de un paso como si
fuera el resultado, como en `` `Hello ${name}` ``. Si el workflow espera otra
cosa después del paso olvidado, es posible que el paso se ejecute, y en el log
solo aparece una advertencia.

Si un paso puede omitirse, por ejemplo llenar una caché, escribe
`ctx.activity(warmUpCache, orderId).ignore()`. No es seguro que se ejecute: si
el workflow termina antes, el paso se cancela o no llega a iniciarse. Para
iniciar un workflow hijo y seguir sin su resultado, escribe
`ctx.child(sendInvoice, { args: [orderId] }).ignore()`. Pon
siempre `await` en un paso que tiene que ocurrir, como una última notificación.

Pon `await` también en las funciones `async` que escribas tú. Si una falla y
nada gestiona su error, falla la tarea de workflow, y el worker registra el
error en el log.

### Números y fechas {#payloads}

Un `number` sin decimales llega a otros lenguajes como un entero. Para un valor
como un precio de 7.0, envía `avroDouble(7)`. Un entero mayor que 2^53 necesita
la opción `longs: 'bigint'` en el worker o en el cliente. Envía las fechas como
cadenas ISO 8601, porque un `Date` se rechaza.

## Si algo no funciona {#troubleshooting}

| Qué ves | Qué hacer |
| --- | --- |
| `Cannot use import statement outside a module` | Ejecuta `npm pkg set type=module`. |
| `HTTP 401 (unauthorized)` | Define el token con el que se inició el Server. |
| `no answer from http://...` | Inicia el Server o corrige el `endpoint` en tu código. |
| `HTTP 409 (instance_already_started)` | Inicia cada workflow con un `workflowId` nuevo. |
| `workflow "..." waits: no worker ...` | Inicia el worker. Si ya está en marcha, compara los nombres del mensaje con los tuyos: la `taskQueue` y el nombre del workflow o de la actividad. |
| El cliente espera y el worker muestra `workflow task failed` | Corrige lo que indica el mensaje y reinicia el worker. La ejecución continúa por sí sola. |
| `workflow task failed` con `NondeterminismError` | Has cambiado el código de un workflow que tiene ejecuciones abiertas. Conserva para ellas los pasos anteriores con [`ctx.patched()`](../features/versioning.md) y reinicia el worker. [La ejecución continúa por sí sola](../features/versioning.md#blocked-run). |
| El worker muestra `activity attempt failed` | `next` en el mensaje indica si habrá otro intento. La `retryPolicy` de la actividad define cuántos tiene. |

## Más en la documentación del SDK de TypeScript {#more}

| Quieres saber | Página |
| --- | --- |
| Todas las operaciones de un workflow, con un ejemplo | [`WorkflowContext`](https://typescript.durable-workflow.com/api/sdk/workflow/WorkflowContext/) |
| Cómo iniciar y buscar ejecuciones, programaciones y namespaces | [`Client`](https://typescript.durable-workflow.com/api/sdk/client/Client/) |
| Señales, consultas y actualizaciones a una ejecución | [`WorkflowHandle`](https://typescript.durable-workflow.com/api/sdk/client/WorkflowHandle/) |
| La configuración de un worker | [`WorkerOptions`](https://typescript.durable-workflow.com/api/sdk/worker/WorkerOptions/) |
| Los reintentos y los límites de tiempo de una actividad | [`ActivityOptions`](https://typescript.durable-workflow.com/api/sdk/workflow/ActivityOptions/) |
| Los heartbeats en actividades largas | [`ActivityContext`](https://typescript.durable-workflow.com/api/sdk/worker/ActivityContext/#heartbeat) |
| Cómo deshacer pasos terminados | [`Saga`](https://typescript.durable-workflow.com/api/sdk/workflow/Saga/) |
| Cómo probar sin Server y hacer replay de ejecuciones registradas | [`testing`](https://typescript.durable-workflow.com/api/sdk/testing/) |

Lo que funciona igual en todos los lenguajes, como las señales, los
temporizadores y los workflows hijos, está en [Crear
workflows](../defining-workflows/workflows.md), con ejemplos en TypeScript. [Qué
admite cada SDK](../capabilities.md) muestra lo que TypeScript no tiene.

## Probar la Sample App {#try-the-sample-app}

[`typescript-fastify`](https://github.com/durable-workflow/sample-app/tree/main/apps/typescript-fastify)
es una aplicación con [Fastify](https://fastify.dev). En un clon de la Sample
App:

```bash
scripts/dev typescript-fastify
```
