---
sidebar_position: 10
title: TypeScript SDK
description: 安装 TypeScript SDK，运行并测试一个可用于实际服务的完整 Worker，并了解 TypeScript 的不同之处。
tags:
  - TypeScript
  - SDK
  - workers
  - polyglot
keywords:
  - TypeScript SDK
  - '@durable-workflow/sdk'
  - TypeScript Worker
  - Node.js 工作流
  - npm
---

# TypeScript SDK {#typescript-sdk}

如果你是新手，请先用 TypeScript 完成[快速入门](/docs/quickstart/#choose-one-language)和[你的第二个工作流](/docs/second-workflow/)。本页提供一个可用于实际服务的完整 Worker，并说明 TypeScript 的不同之处。所有函数和类型，请参阅 [TypeScript SDK 文档](https://typescript.durable-workflow.com/)。

## 安装 {#install}

请先在空目录中创建一个项目。设置 `type=module` 后，Node.js 会将你的文件作为 ES 模块读取：

```bash
npm init -y
npm pkg set type=module
%%artifact.typescriptNpmInstallCommand%%
```

| 运行时 | 可以运行的内容 |
| --- | --- |
| Node.js 22.18 或更高版本、Bun、Deno | Worker 和客户端 |
| Cloudflare Workers、Vercel Edge Functions、浏览器 | 客户端 |

Node.js 可以直接运行 TypeScript 文件。为了让编辑器正常工作，并能用 `npx tsc` 检查类型，请安装两个包并保存以下文件：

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

如果你的构建会输出 JavaScript，请将 `noEmit` 替换为 `outDir`，并将 `allowImportingTsExtensions` 替换为 `"rewriteRelativeImportExtensions": true`。

## 连接并运行 Worker {#worker}

将工作流及其活动的定义放在一个文件中。Worker 和客户端都会导入它：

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

SDK 本身不会读取环境变量。请在程序中读取，并使用[所有 SDK 共用的变量名](./sdk-environment.md)：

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

下面的程序启动一个订单并等待其结果：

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

在一个终端中运行 `node worker.ts`，在另一个终端中运行 `node start.ts`。

- **名称：** 起作用的是 `orders.process` 和 `orders.ship`。你可以重命名这些常量，用其他语言编写的 Worker 也可以使用相同的名称。
- **同时运行的数量：** 默认为四个工作流任务和八个活动。
- **停止：** 按下 Ctrl+C 或收到 `SIGTERM` 后，Worker 不再接收新任务，并给正在执行的活动 25 秒来完成。可以用 `activityShutdownGraceMs` 更改这一时间。容器的停止超时必须比 Worker 的更长。

## 测试 {#testing}

此测试既不需要 Server，也不需要 Worker。活动由一个函数代替，`ctx.sleep()` 之类的等待也不会花费时间：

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

使用 `node --test` 运行它。[测试](../testing.md)介绍了如何测试信号、长时间等待和失败，以及如何用已记录的运行检查修改过的代码。

## TypeScript 的不同之处 {#differences}

### 可以重放的代码 {#define}

重启后，Worker 会使用已记录的结果，从头开始重新运行你的工作流。此时，它必须按相同的顺序执行相同的步骤。在工作流中，请这样写：

| 不要使用 | 请使用 |
| --- | --- |
| `Date.now()`, `new Date()` | `ctx.now()` |
| `Math.random()`, `crypto.randomUUID()` | `await ctx.sideEffect(() => …)` |
| `setTimeout` | `await ctx.sleep(…)` |
| `fetch`、文件、数据库 | 活动 |

`Promise.all`、`Promise.allSettled`、`Promise.race` 和 `Promise.any` 可用于步骤，每个分支可以包含多个步骤。如果要等待条件、要在某个步骤失败时取消其他步骤，或者要在历史中记录哪个步骤胜出，请使用 `ctx.all` 或 `ctx.race`。

如果工作流有未关闭的运行，在更改其步骤之前，请阅读[在运行未关闭时修改工作流](../features/versioning.md)。

### 每个步骤前都要写 `await` {#unhandled-rejections}

如果工作流在一个没有 `await` 的步骤之后立即结束，该步骤就无法再运行。这时 SDK 会让工作流任务失败，Worker 的日志会指出该步骤及其所在的行。修正代码并重启 Worker 后，运行就会继续。如果你把步骤的 Promise 当作结果使用，例如 `` `Hello ${name}` ``，也会发生同样的情况。如果工作流在被遗漏的步骤之后还等待了其他操作，该步骤可能会运行，日志中只会有一条警告。

如果某个步骤可以省略，例如填充缓存，请写 `ctx.activity(warmUpCache, orderId).ignore()`。它不一定会运行：如果工作流先结束，该步骤会被取消，或者根本不会启动。要启动子工作流并且不等待其结果就继续，请写 `ctx.child(sendInvoice, { args: [orderId] }).ignore()`。对于必须执行的步骤，例如最后的通知，请始终使用 `await`。

对你自己编写的 `async` 函数也要使用 `await`。如果某个函数失败而其错误没有得到处理，工作流任务就会失败，Worker 会将该错误记入日志。

### 数字和日期 {#payloads}

没有小数部分的 `number` 在其他语言中会作为整数收到。对于 7.0 这样的价格，请发送 `avroDouble(7)`。大于 2^53 的整数需要在 Worker 或客户端上设置选项 `longs: 'bigint'`。请以 ISO 8601 字符串的形式发送日期，因为 `Date` 会被拒绝。

## 如果出现问题 {#troubleshooting}

| 你看到的内容 | 处理方法 |
| --- | --- |
| `Cannot use import statement outside a module` | 运行 `npm pkg set type=module`。 |
| `HTTP 401 (unauthorized)` | 设置启动 Server 时使用的令牌。 |
| `no answer from http://...` | 启动 Server，或更正代码中的 `endpoint`。 |
| `HTTP 409 (instance_already_started)` | 每次启动工作流都使用新的 `workflowId`。 |
| `workflow "..." waits: no worker ...` | 启动 Worker。如果它已在运行，请将消息中的名称与你自己的进行比较：`taskQueue`，以及工作流或活动的名称。 |
| 客户端一直等待，Worker 输出 `workflow task failed` | 修正消息指出的问题，然后重启 Worker。运行会自行继续。 |
| `workflow task failed`，并带有 `NondeterminismError` | 你修改了有未关闭运行的工作流的代码。请使用 [`ctx.patched()`](../features/versioning.md) 为这些运行保留旧步骤，并重启 Worker。[运行会自行继续](../features/versioning.md#blocked-run)。 |
| Worker 输出 `activity attempt failed` | 消息中的 `next` 表明是否还会再次尝试。活动的 `retryPolicy` 决定尝试的次数。 |

## TypeScript SDK 文档中的更多内容 {#more}

| 你想了解 | 页面 |
| --- | --- |
| 工作流中的所有操作，并附有示例 | [`WorkflowContext`](https://typescript.durable-workflow.com/api/sdk/workflow/WorkflowContext/) |
| 如何启动和查找运行，以及调度和命名空间 | [`Client`](https://typescript.durable-workflow.com/api/sdk/client/Client/) |
| 向运行发送信号、查询和更新 | [`WorkflowHandle`](https://typescript.durable-workflow.com/api/sdk/client/WorkflowHandle/) |
| Worker 的设置 | [`WorkerOptions`](https://typescript.durable-workflow.com/api/sdk/worker/WorkerOptions/) |
| 活动的重试和时间限制 | [`ActivityOptions`](https://typescript.durable-workflow.com/api/sdk/workflow/ActivityOptions/) |
| 长时间活动中的心跳 | [`ActivityContext`](https://typescript.durable-workflow.com/api/sdk/worker/ActivityContext/#heartbeat) |
| 撤销已完成的步骤 | [`Saga`](https://typescript.durable-workflow.com/api/sdk/workflow/Saga/) |
| 如何在没有 Server 的情况下测试，以及重放已记录的运行 | [`testing`](https://typescript.durable-workflow.com/api/sdk/testing/) |

信号、定时器和子工作流等在各种语言中用法相同的功能，参见[编写工作流](../defining-workflows/workflows.md)，其中附有 TypeScript 示例。[各 SDK 支持的功能](../capabilities.md)列出了 TypeScript 不具备的功能。

## 试用 Sample App {#try-the-sample-app}

[`typescript-fastify`](https://github.com/durable-workflow/sample-app/tree/main/apps/typescript-fastify) 是一个 [Fastify](https://fastify.dev) 应用。在 Sample App 的克隆目录中运行：

```bash
scripts/dev typescript-fastify
```
