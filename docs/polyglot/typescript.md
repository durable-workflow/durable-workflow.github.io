---
sidebar_position: 10
title: TypeScript SDK
description: Install the TypeScript SDK, run a complete worker for a real service, test it, and learn what is different in TypeScript.
tags:
  - TypeScript
  - SDK
  - workers
  - polyglot
keywords:
  - TypeScript SDK
  - "@durable-workflow/sdk"
  - TypeScript worker
  - Node.js workflow
  - npm
---

# TypeScript SDK {#typescript-sdk}

If you're new, do the [Quickstart](/docs/quickstart/#choose-one-language) and
[Your second workflow](/docs/second-workflow/) first, both in TypeScript. This page has a complete worker for a
real service, and what's different in TypeScript. The
[TypeScript SDK documentation](https://typescript.durable-workflow.com/) has every function and type.

## Install {#install}

In an empty directory, create a project first. With `type=module`, Node.js reads your files as ES modules:

```bash
npm init -y
npm pkg set type=module
%%artifact.typescriptNpmInstallCommand%%
```

| Runtime | What runs |
| --- | --- |
| Node.js 22.18 or newer, Bun, Deno | Workers and clients |
| Cloudflare Workers, Vercel Edge Functions, browsers | The client |

Node.js runs TypeScript files directly. For your editor and for type checks with `npx tsc`, install two packages and
save this file:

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

If your build writes JavaScript, replace `noEmit` with `outDir`, and `allowImportingTsExtensions` with
`"rewriteRelativeImportExtensions": true`.

## Connect, and run a worker {#worker}

Put the workflow and the definition of its activity in one file. Workers and clients both import it:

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

The SDK reads no environment variables by itself. Read them in your program, with the
[names that every SDK uses](./sdk-environment.md):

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

This program starts an order and waits for its result:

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

Run `node worker.ts` in one terminal and `node start.ts` in another.

- **Names:** `orders.process` and `orders.ship` are what counts. You can rename the constants, and a worker in
  another language can use the same names.
- **How much runs at once:** four workflow tasks and eight activities by default.
- **Stopping:** after Ctrl+C or `SIGTERM`, the worker takes no new tasks and gives the running activities 25 seconds
  to finish. `activityShutdownGraceMs` changes that. Your container needs a longer stop timeout than the worker.

## Test it {#testing}

This test needs no Server and no worker. The activity is replaced by a function, and a wait such as `ctx.sleep()`
takes no time:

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

Run it with `node --test`. [Testing](../testing.md) shows how to test signals, long waits and failures, and how to
check changed code against a recorded run.

## What's different in TypeScript {#differences}

### Code that can be replayed {#define}

After a restart, the worker runs your workflow again from the beginning, with the recorded results. It must then
take the same steps in the same order. In a workflow, write:

| Instead of | This |
| --- | --- |
| `Date.now()`, `new Date()` | `ctx.now()` |
| `Math.random()`, `crypto.randomUUID()` | `await ctx.sideEffect(() => …)` |
| `setTimeout` | `await ctx.sleep(…)` |
| `fetch`, files, a database | an activity |

`Promise.all`, `Promise.allSettled`, `Promise.race` and `Promise.any` work over steps, and each branch can have
several of them. Use `ctx.all` or `ctx.race` if you wait for a condition, if the other steps should be cancelled
when one fails, or if history should say which step won.

Before you change the steps of a workflow that has open runs, read [Versioning](../features/versioning.md).

### Write `await` before every step {#unhandled-rejections}

If a workflow ends right after a step without `await`, the step can't run any more. The SDK then fails the workflow
task, and the worker's log names the step and its line. Correct the code and restart the worker, and the run goes on.
The same happens when you use a step's promise as if it were the result, as in `` `Hello ${name}` ``. If the workflow
awaits something else after the forgotten step, the step may run, and the log only has a warning.

If a step may be left out, for example filling a cache, write `ctx.activity(warmUpCache, orderId).ignore()`. It isn't
certain to run: if the workflow ends first, the step is cancelled or never starts. To start a child workflow and go
on without its result, write `ctx.child(sendInvoice, { args: [orderId] }).ignore()`. Always `await` a step that has to
happen, such as a last notification.

Also `await` the `async` functions that you write yourself. If one fails and nothing handles its error, the workflow
task fails, and the worker logs the error.

### Numbers and dates {#payloads}

A `number` without a fraction arrives in other languages as an integer. For a value such as a price of 7.0, send
`avroDouble(7)`. An integer above 2^53 needs the option `longs: 'bigint'` on the worker or the client. Send dates as
ISO 8601 strings, because a `Date` is refused.

## If something doesn't work {#troubleshooting}

| What you see | What to do |
| --- | --- |
| `Cannot use import statement outside a module` | Run `npm pkg set type=module`. |
| `HTTP 401 (unauthorized)` | Set the token that the Server was started with. |
| `no answer from http://...` | Start the Server, or correct the `endpoint` in your code. |
| `HTTP 409 (instance_already_started)` | Start each workflow with a new `workflowId`. |
| `workflow "..." waits: no worker ...` | Start the worker. If it runs, compare the names in the message with yours: the `taskQueue`, and the workflow's or activity's name. |
| The client waits, and the worker prints `workflow task failed` | Fix what the message names and restart the worker. The run goes on by itself. |
| `workflow task failed` with `NondeterminismError` | You changed the code of a workflow that has open runs. Keep the old steps for them with [`ctx.patched()`](../features/versioning.md), and restart the worker. [The run goes on by itself](../features/versioning.md#blocked-run). |
| The worker prints `activity attempt failed` | `next` in the message says whether another attempt follows. The activity's `retryPolicy` sets how many it has. |

## More in the TypeScript SDK documentation {#more}

| You want to know | Page |
| --- | --- |
| Every operation in a workflow, with an example | [`WorkflowContext`](https://typescript.durable-workflow.com/api/sdk/workflow/WorkflowContext/) |
| Start and find runs, schedules, namespaces | [`Client`](https://typescript.durable-workflow.com/api/sdk/client/Client/) |
| Signals, queries and updates to a run | [`WorkflowHandle`](https://typescript.durable-workflow.com/api/sdk/client/WorkflowHandle/) |
| Settings of a worker | [`WorkerOptions`](https://typescript.durable-workflow.com/api/sdk/worker/WorkerOptions/) |
| Retries and time limits of an activity | [`ActivityOptions`](https://typescript.durable-workflow.com/api/sdk/workflow/ActivityOptions/) |
| Heartbeats in long activities | [`ActivityContext`](https://typescript.durable-workflow.com/api/sdk/worker/ActivityContext/#heartbeat) |
| Undo finished steps | [`Saga`](https://typescript.durable-workflow.com/api/sdk/workflow/Saga/) |
| Test without a Server, and replay recorded runs | [`testing`](https://typescript.durable-workflow.com/api/sdk/testing/) |

What works the same in every language, such as signals, timers and child workflows, is under
[Building workflows](../defining-workflows/workflows.md), with TypeScript examples.
[What each SDK supports](../capabilities.md) shows what TypeScript doesn't have.

## Try the Sample App {#try-the-sample-app}

[`typescript-fastify`](https://github.com/durable-workflow/sample-app/tree/main/apps/typescript-fastify) is a
[Fastify](https://fastify.dev) app. In a clone of the Sample App:

```bash
scripts/dev typescript-fastify
```
