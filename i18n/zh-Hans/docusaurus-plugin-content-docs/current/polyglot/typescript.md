---
sidebar_position: 10
title: TypeScript SDK
description: 安装第一方 TypeScript SDK，将工作流编写为可重放的 async 函数，运行 Worker，并通过客户端启动工作流。
tags:
  - TypeScript
  - SDK
  - workers
  - polyglot
keywords:
  - TypeScript SDK
  - "@durable-workflow/sdk"
  - TypeScript Worker
  - Node.js 工作流
  - npm
---

# TypeScript SDK {#typescript-sdk}

`@durable-workflow/sdk` 是 Durable Workflow Server 的第一方 TypeScript 客户端和
Worker SDK。工作流是普通的 `async` 函数，由 Worker 根据持久历史重放。工作流、
活动、信号、查询和更新都有显式的线路名称，载荷使用共享的 Avro 信封，因此
TypeScript Worker 可以与 Go、PHP、Python 和 Rust Worker 交换输入和结果。

该包是带有 TypeScript 声明的纯 ES 模块。它没有运行时依赖、没有沙箱、没有原生
插件，也不使用装饰器。

- [npm 上的包](https://www.npmjs.com/package/@durable-workflow/sdk)
- [源码仓库](https://github.com/durable-workflow/sdk-typescript)
- [API 参考](https://typescript.durable-workflow.com/)，按入口点生成

刚接触 Durable Workflow？请先完成[快速入门](/docs/quickstart/#choose-one-language)。它会启动一个 Server，几分钟内就能运行一个完整的 TypeScript 程序。随后，[你的第二个工作流](/docs/second-workflow/)会加入重试、信号、Worker 重启和代码更改。

## 试用 Sample App {#try-the-sample-app}

Sample App 中的 [`typescript-fastify`](https://github.com/durable-workflow/sample-app/tree/main/apps/typescript-fastify) 应用是一个 [Fastify](https://fastify.dev) 应用，它通过 TypeScript SDK 运行工作流。克隆 Sample App，或[在 GitHub Codespaces 中打开它](https://codespaces.new/durable-workflow/sample-app?quickstart=1&ref=main)，然后运行：

<!-- docs-example id="sdk.typescript.sample-app-typescript-fastify" -->
```bash
scripts/dev typescript-fastify
```

该命令先启动本地 Server 和 Waterline，再启动应用及其 Worker。应用的 README 列出了应先阅读的文件，`scripts/dev test typescript-fastify` 会针对该应用运行共享的订单审批场景。

## 安装 {#install}

在空目录中，请先创建项目。设置 `type=module` 后，Node.js 会将文件作为 ES 模块读取：

```bash
npm init -y
npm pkg set type=module
```

安装稳定版本：

```bash
%%artifact.typescriptNpmInstallCommand%%
```

SDK 只使用 Web API（`fetch`、`AbortSignal`、`TextDecoder` 和 Web Crypto），因此
可以在多种运行时中运行：

| 运行时 | 可运行的内容 |
| --- | --- |
| Node.js 22.18 或更新版本 | Worker 和客户端。Node.js 22.18 是第一个默认剥离类型的 22.x 版本，因此 `node worker.ts` 可以直接运行 TypeScript 文件。 |
| Bun 和 Deno | Worker 和客户端。 |
| Cloudflare Workers、Vercel Edge Functions 和浏览器 | 客户端和工作流入口点，打包时不需要 Node.js 内置模块。 |

TypeScript 项目需要将 `moduleResolution` 设置为 `nodenext`、`node16` 或
`bundler`，它们会读取包的 `exports` 映射。CommonJS 代码可以 `require()` 该包。

Node.js 运行 TypeScript 文件时不需要 `tsconfig.json`。为了便于在编辑器中使用，以及通过
`npx tsc` 检查类型，请安装两个包并保存以下文件：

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

如果你的项目在构建时会输出 JavaScript，请把 `noEmit` 换成 `outDir`，把 `allowImportingTsExtensions` 换成 `"rewriteRelativeImportExtensions": true`。

SDK 的每个部分都有自己的入口点：

| 导入 | 用途 |
| --- | --- |
| `@durable-workflow/sdk/workflow` | 定义工作流、活动、信号、查询和更新，并基于 `WorkflowContext` 编写工作流代码 |
| `@durable-workflow/sdk/worker` | 运行 Worker 并实现活动 |
| `@durable-workflow/sdk/client` | 启动工作流并向其发送信号、查询和更新 |
| `@durable-workflow/sdk/testing` | 在没有 Server 的情况下测试工作流，并重放记录的历史 |
| `@durable-workflow/sdk` | 以上全部，外加载荷编解码器和 `ApplicationFailure` |

SDK 使用 Worker 协议 `1.20` 和控制平面版本 `2`，因此需要一个声明 Worker 协议
`1.20` 或更新版本的 Server。Worker 只在携带
[continue-as-new 目标构建](#continue-as-new)的请求上发送 `1.21`，并对使用
[分阶段补丁](../features/versioning.md#staged-patches)的 Worker 的工作流任务使用 `1.24`。[Platform Conformance Suite](/docs/platform-conformance/)
记录了每个版本经过认证所用的 Server，[哪些版本可以一起使用](/docs/compatibility/)列出了
受支持的版本。

SDK 不读取环境变量。请将 Server URL、令牌和命名空间传给 `Worker` 和 `Client`。
从环境中读取这些值的应用应使用[所有 SDK 共用的名称](./sdk-environment.md)。

## 定义工作流和活动 {#define}

工作流是一个接收 `WorkflowContext` 及其参数的 `async` 函数。活动引用为活动命名，
并声明其参数和结果类型；实现由 Worker 提供。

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

每个工作流、活动、信号、查询和更新都使用一个 1 到 255 个字符、不含控制字符且
首尾没有空白的线路名称。SDK 从不读取 `Function.name`，因此压缩工具和打包工具
无法改变线路名称。

工作流代码在没有沙箱的情况下运行，Worker 会在每个任务中根据历史重放它。请保持
其确定性：

- 从活动而不是工作流代码中调用外部系统。
- 使用 `ctx.sleep()` 和 `ctx.condition()` 等待，而不是 `setTimeout`。
- 使用 `ctx.sideEffect()` 记录随机数或 ID 等值。
- 使用 `ctx.now()` 读取时间，而不是 `Date.now()`。参见[工作流时间](#workflow-time)。

只能通过 SDK 的组合器（[`ctx.all()`、`ctx.race()` 等](#parallel-groups)）运行
并发的持久调用。如果任务通过 `Promise.all()` 或 `Promise.race()` 等待两个或更多
持久调用，Worker 会以 `ungrouped_concurrent_await` 拒绝该任务，因为这样它们的
顺序将取决于时序。

## 运行 Worker {#worker}

Worker 轮询一个任务队列，重放它注册的工作流，并运行它实现的活动。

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

`worker.run()` 会使用运行时（`typescript`）、SDK 版本、可选的 `buildId`、线路
名称以及每个工作流声明的信号、查询和更新来注册 Worker。随后它会一直轮询，直到
信号中止。关闭时，它会先处理完正在运行的工作，再注销。如果 Server 返回
`unsupported_protocol_version`，Worker 会停止，因为重试无法解决该问题。如果启动时令牌被拒绝（返回
`401` 或 `403`），它也会停止。如果之后才被拒绝，它会记录错误并继续尝试；当某一类请求持续
被拒绝达到 `refusedTokenTimeout` 秒时，它会停止。

Worker 选项包括：

| 选项 | 默认值 | 含义 |
| --- | --- | --- |
| `maxConcurrentWorkflowTasks` | `4` | Worker 同时运行的工作流任务数。 |
| `maxConcurrentActivityTasks` | `8` | Worker 同时运行的活动任务数。 |
| `stickyCacheSize` | `100` | 在任务之间保留在此进程中的热运行数。`0` 表示不保留，并关闭[粘性执行](../features/sticky-execution.md)。 |
| `stickyCacheTtlSeconds` | `300` | 一个任务完成后，Server 将此 Worker 视为该运行粘性所有者的时长，1 到 3,600 秒。 |
| `workerSessions` | 关闭 | 持有 [Worker 会话](#worker-sessions)。取值为 `true`，或 `capabilities` 和 `maxConcurrentSessions`（10）。 |
| `supportedPatchIds` | 关闭 | 此 Worker 的代码支持的[分阶段补丁](../features/versioning.md#staged-patches)。 |
| `buildId` | | Worker 注册的构建 ID，用于[构建 ID 发布](./worker-build-id-rollout.md)。 |
| `longs` | `'number'` | `'bigint'` 会将每个 Avro long 解码为 `bigint`。 |
| `externalPayloads` | 关闭 | 卸载大型载荷；请参阅[载荷](#payloads)。 |
| `unhandledRejections` | `'task'` | 工作流或活动代码遗留了被拒绝的 Promise 时的处理方式。请参阅[未处理的拒绝](#unhandled-rejections)。 |
| `activityShutdownGraceMs` | `25000` | 停止 Worker 后，正在运行的活动还有多少毫秒可以完成。请参阅表格下方的段落。 |
| `refusedTokenTimeout` | `300` | Server 拒绝令牌时，运行中的 Worker 继续尝试的秒数。`0` 表示首次被拒绝时就停止。 |
| `changedArguments` | `'off'` | 更改后的代码为已记录的步骤提供[其他参数](../features/versioning.md#test)时的处理方式。`'warn'` 会将其写入日志，`'block'` 会让运行停下，直到你修复它。 |
| `logger` | | 接收 Worker 的 `debug`、`info`、`warn` 和 `error` 事件，以及工作流代码的 `ctx.logger` 记录。默认情况下，除 `debug` 外的所有内容都会写入标准错误输出。传入 `{}` 则不输出任何内容。 |

停止 Worker 时，正在运行的活动有 25 秒时间来完成。之后，它们的 `ctx.signal` 会中止。
因信号中止而停止的活动会失败，由其重试策略决定是否再次运行。如果不再运行，工作流会收到该失败，
Saga 会执行补偿。可以用 `activityShutdownGraceMs` 更改该时间，并使其比平台强制终止进程的
时间短几秒。在 Kubernetes 中，强制终止前的时间是 `terminationGracePeriodSeconds`，默认为 30 秒。

已完成活动的结果仍须送达 Server。如果 Worker 停止期间 Server 没有响应，Worker 会反复上报，直到 25 秒用完。对于在最后一刻才完成的活动，它最多会再继续上报 5 秒。如果结果丢失，Worker 会在日志中记录该活动、其工作流和该次尝试，`worker.run()` 会以 `ActivityOutcomesLostError` 拒绝，因此进程会以错误结束。随后，如果活动的重试策略允许再次尝试，Server 会让该活动再次运行。

Worker 将热运行保存在有界的进程本地缓存中。当它领取某次运行的下一个任务时，
Server 只发送此后记录的事件。队列上的任何其他 Worker 也可以领取该任务，并重放
整个历史。

### 未处理的拒绝 {#unhandled-rejections}

请等待代码创建的每个 Promise，或者为它添加 `catch`。默认情况下，当某个 Promise
被拒绝而没有任何代码处理时，Node.js 会结束进程。对于 Worker 所运行的代码，Worker
会防止这种情况：它把错误连同堆栈写入日志，并且只有错误所属的任务会失败：

- **工作流代码**：工作流任务失败。Server 会以逐渐增加的延迟再次提供该任务，因此
  一旦部署修复后的版本，运行就会继续。
- **活动代码**：如果函数仍在运行，该次尝试失败，并由活动的重试策略决定是否再次
  运行。之后出现的拒绝由 Node.js 处理，Node.js 会结束进程。

如果工作流先等待了其他操作，也会发生这种情况。下面的示例中，休眠期间没有任何代码
处理 `p` 的拒绝：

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

请在休眠之后再启动该函数，或者立即为 Promise 添加 `catch`。`ctx` 方法（例如
`ctx.activity()`）返回的 Promise 两者都不需要。

进程其余部分的拒绝照常由 Node.js 处理。设置 `unhandledRejections: 'process'` 后，
Worker 代码中的拒绝也由 Node.js 处理。在 `setTimeout` 或事件回调中抛出的错误不是
拒绝，始终会结束进程。

## 活动 {#activities}

`implementActivity(reference, fn)` 将一个实现绑定到活动引用。函数接收
`ActivityContext` 和活动的参数：

- `ctx.info` 包含活动类型、尝试次数、任务队列、调用方工作流的 ID、运行 ID 和
  类型，以及用于下游调用的 `idempotencyKey`。
- `ctx.signal` 是一个 `AbortSignal`，在活动被取消、Worker 关闭、租约丢失或超时
  时中止。请将它传给 `fetch` 和其他可取消的调用。
- `ctx.heartbeat(progress)` 记录进度（`message`、`current`、`total`、`unit`、
  `details`），并防止心跳超时到期。
- `ctx.lastHeartbeatCheckpoint()` 返回较早的尝试记录的最后一次心跳详细信息，以便
  重试从中恢复；在第一次尝试时，以及在较早尝试未记录详细信息的重试中，返回 `null`。

抛出 `ApplicationFailure` 可以报告可移植的失败类型、不可重试标志和详细信息。
其他 SDK 会看到相同的类型和消息。要告诉工作流失败的原因，请参见[失败原因](#failure-causes)。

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

当 Server 声明 `activity_heartbeat_resume` 时（Native 3.71.0 及更高版本），Worker
会声明该能力，随后 Server 会在每次重试的认领中携带检查点。检查点具有 `details()`
（返回一个新副本）和 `acknowledgedAt`（Server 记录该心跳的时间）。如果认领不携带
检查点信息（本地活动中始终如此），`lastHeartbeatCheckpoint()` 会抛出
`ActivityHeartbeatResumeUnavailable`。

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

参见[从上一次心跳恢复](../features/heartbeats.md#acknowledged-checkpoint)。

活动选项均为整数秒。可以通过 `defineActivity(name, options)` 在引用上设置，
也可以通过 `withActivityOptions(reference, options)` 为单次调用设置：

| 选项 | Server 字段 |
| --- | --- |
| `taskQueue` | `queue` |
| `startToCloseTimeout` | `start_to_close_timeout` |
| `scheduleToStartTimeout` | `schedule_to_start_timeout` |
| `scheduleToCloseTimeout` | `schedule_to_close_timeout` |
| `heartbeatTimeout` | `heartbeat_timeout` |
| `retryPolicy` (`maxAttempts`, `backoffSeconds`, `nonRetryableErrorTypes`) | `retry_policy` |
| `cancellationPolicy` (`try_cancel`, `wait_cancellation_completed`, `abandon`) | `cancellation_policy` |
| `workerSession` | `worker_session`；参见 [Worker 会话](#worker-sessions) |

[跨 SDK 的活动选项](../defining-workflows/activities.md#options)将这些选项与其他 SDK 进行了比较。
没有重试策略时，活动只有[一次尝试](../defining-workflows/activities.md#options)。

### 失败原因 {#failure-causes}

将 `FailureCause` 作为 `ApplicationFailure` 的 `cause`。这个原因还可以有自己的原因，依此类推。工作流可以在其捕获的 `ActivityFailure` 的 `causes` 中找到所有原因的类型和消息，直接原因在前：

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

原因从不影响重试决定。发送原因需要一项默认关闭的 Server 设置；未开启时，失败送达时不带原因。其他类型的 `cause` 会保留在 Worker 中，本地活动的原因不会发送。参见[活动失败原因链](/docs/failures-and-recovery#activity-failure-cause-chains)。

### 本地活动 {#local-activities}

`ctx.localActivity(reference, ...args)` 在工作流任务期间于工作流 Worker 内运行
一个短活动，不创建活动任务。它需要 Server 的 `local_activities` 能力。本地活动
只能在根作用域中、组合器之外运行，并且不接受 `taskQueue` 或
`scheduleToStartTimeout`。每次重试都会在持有工作流任务的同时等待退避时间，而
Worker 丢失时会从第 1 次尝试重新运行活动，因此请保持本地活动简短且幂等。较长的
重试计划请使用 `ctx.activity()`。

### Worker 会话 {#worker-sessions}

[Worker 会话](../features/worker-sessions.md)在持有其租约的那一个 Worker 上运行
一系列活动。请在每个活动的选项中设置 `workerSession`，并在各个 Worker（包括运行
该工作流的 Worker）上设置 `workerSessions`。会话的字段为 `id`、`taskQueue`、
`requirements`、`leaseSeconds`、`ttlSeconds` 和 `maxConcurrentActivities`。
`mustExist: true` 只在已存在的会话中运行活动，`noReacquire: true` 则阻止其他
Worker 接管该会话。

Worker 会续租它的会话，在排空期间也是如此，并在关闭时关闭这些会话。在活动中，
`ctx.info.workerSessionId` 指明所在的会话，`ctx.closeWorkerSession(reason)` 会在
报告该次尝试的结果之前关闭会话。如果 Worker 失去该会话，`ctx.signal` 会以原因
`session_lost` 中止。`client.workerSessions()` 列出命名空间的会话，
`client.workerSession(id)` 描述单个会话。

## 使用客户端启动工作流 {#client}

`Client` 是控制平面客户端。它启动工作流并返回绑定到该运行的 `WorkflowHandle`。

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

要使用[快速入门](/docs/quickstart/)中的本地 Server 运行这两个文件，请在一个终端中启动
Worker。按 Ctrl+C 可将其停止：

```bash
DW_WORKER_TOKEN=dev-token node worker.ts
```

在另一个终端中启动客户端。大约五秒后，它会输出收据：

```bash
DW_OPERATOR_TOKEN=dev-token node client.ts
```

`client.start()` 还接受 `runTimeoutSeconds`、`timeoutCleanupSeconds`（参见
[超时清理](#timeout-cleanup)）、`duplicatePolicy`、`businessKey`、`memo`
和 `searchAttributes`。使用默认的 `duplicatePolicy: 'fail'` 时，
使用相同的工作流 ID 再次启动会被拒绝，并抛出 `reason` 为 `instance_already_started`
的 `ServerError`，即使该运行已关闭也是如此。如果运行仍处于打开状态，`'use-existing'` 会返回该运行。
`handle.result()` 等待运行结束，沿 continue-as-new 跟随到当前运行，
并在运行未完成时抛出 `WorkflowFailedError` 或 `WorkflowClosedError`。
`client.handle(workflowId, runId?)` 返回由另一个进程启动的运行的句柄。

`handle.result({ timeoutMs: 30_000 })` 在 30 秒后停止等待，并抛出 `ResultTimeoutError`，
运行会继续执行。如果任务队列上没有任何 Worker 能执行该工作流或下一个活动（通常是因为名称写错），
客户端会在 5 秒后输出一条警告，并在 30 秒后再输出一次。`Client` 的 `logger` 选项可以将警告发送到别处。

句柄还可以取消和终止运行，通过 `handle.history()` 读取其历史，向其
[消息流](#message-streams)追加消息，并对其执行 [redrive 和修复](#redrive-and-repair)。
`client.createSchedule()` 创建计划，并返回一个可以描述、更新、暂停、恢复、触发、
回填和删除该计划，并通过 `history()` 读取其审计历史的 `ScheduleHandle`。

### 列出工作流 {#list-workflows}

`client.listWorkflows()` 按从新到旧的顺序读取命名空间运行的一页，
`client.workflows()` 则以异步迭代器的形式跟随所有分页：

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

`query` 是针对运行字段和已注册搜索属性的[可见性查询](./visibility-query-language.md)；
普通词项则匹配工作流 ID 和业务键。`status` 为 `running`、`completed`、`failed`、
`cancelled` 或 `terminated`，`pageSize` 为 1 到 200（Server 默认值为 50）。
使用相同的筛选条件传回某页的 `nextPageToken`，即可读取下一页。每个
`WorkflowSummary` 包含工作流 ID 和运行 ID、类型、业务键、任务队列、状态、
开始和关闭时间以及搜索属性，并在 `raw` 中包含完整的 Server 条目。列出操作只使用
`fetch`，因此可在客户端能运行的任何地方运行，包括 Cloudflare Workers。

### 命名空间 {#namespaces}

客户端使用 `admin` 令牌管理命名空间：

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

除非设置了 `retentionDays`，否则 `createNamespace()` 会将已关闭的运行保留 30 天。
在 `updateNamespace()` 中，将某个活动超时设为 `null` 会恢复 Server 的默认活动超时，
将某个工作流上限设为 `null` 则会移除该上限。`describeNamespace(name)` 读取单个
命名空间。`deleteNamespace(name)` 会删除该命名空间及其中的所有内容，包括未关闭的
运行，并且无法撤销。

### 超时清理 {#timeout-cleanup}

`client.start()`、`client.signalWithStart()` 和 `ctx.child()` 上的
`timeoutCleanupSeconds`（1 到 86,400）会把运行的执行超时或运行超时的末尾保留给
清理。到达工作截止时间时，工作流正在 await 的调用会以 `cancellationCause` 为
`'timeout'` 的 `CancelledError` 拒绝。工作流可以执行清理，例如运行其
[saga](#sagas) 补偿，随后运行以超时关闭。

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

客户端在启动运行时设置超时和清理时间：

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

该清理时限需要 `executionTimeoutSeconds` 或 `runTimeoutSeconds`，且每个都要比该
清理时限长，客户端会在发送前检查这一点。只有当任务队列上有存活的 Worker 声明超时
清理时，Server 才会接纳该启动；每个运行工作流的 TypeScript Worker 都会声明它。
否则启动会抛出带有 `taskQueue` 的 `TimeoutCleanupNotSupportedError`，并且不会
启动任何内容。参见[超时清理](../features/timeouts.md#timeout-cleanup)。

### Redrive 与修复 {#redrive-and-repair}

`handle.redrive({ requestId })` 在一个新运行中继续失败的运行，新运行复用失败前
各步骤的结果；`handle.repair()` 恢复工作流任务丢失或被阻塞的打开运行。Redrive
需要一个指向失败运行的句柄，并且该运行必须由使用 `revision` 定义的工作流启动：

```ts title="redrive.ts"
import { defineActivity, defineWorkflow } from '@durable-workflow/sdk/workflow';

const charge = defineActivity<[orderId: string], string>('orders.charge');

export const checkout = defineWorkflow(
  'orders.checkout',
  async (ctx, orderId: string) => ctx.activity(charge, orderId),
  { revision: 'v2' },
);
```

用一个单独的程序来重新驱动或修复运行：

```ts title="redrive-order.ts"
import { Client } from '@durable-workflow/sdk/client';

const client = new Client({ endpoint: 'http://localhost:8080', token: process.env.DW_OPERATOR_TOKEN });

const redriven = await client.handle('order-45', 'run-id-of-the-failed-run').redrive({ requestId: 'incident-42' });
console.log(redriven.runId, redriven.resumeStepSequence);

const repaired = await client.handle('order-46').repair();
console.log(repaired.outcome); // 'repair_dispatched' or 'repair_not_needed'
```

修订版本由 1 到 128 个 ASCII 字母、数字、点、下划线或连字符组成，以字母或数字
开头。Worker 将其注册为工作流定义指纹 `revision:v1:<revision>`，这与 Go Worker
为同一修订版本注册的指纹相同。Native 会在其启动的每个运行上记录该指纹，并在
redrive 之前进行比较。当代码以兼容方式变更（例如重构或重新构建）时，请保留修订
版本；当代码会以不同方式重放现有历史时，请更改它。未带修订版本定义的工作流不注册
指纹，Server 会以 `workflow_definition_unavailable_or_changed` 拒绝对其运行执行
redrive。

`RedriveReceipt` 包含 `sourceRunId`、`runId`、`resumeStepSequence`、`taskId`
以及指向新运行的 `handle`；对已经 redrive 过的运行再次 redrive 会返回它的新运行。
`handle.repair()` 修复句柄选定的运行，句柄没有运行 ID 时修复当前运行，其
`RepairReceipt` 包含 `runId`、`commandId`、`outcome` 以及 Server 的
`definitionRouting`。拒绝以带有 Server 原因的 `ServerError` 表示。两种请求都
不会重试。参见[对失败的运行执行 redrive](../failures-and-recovery.md#redrive)和
[修复](../failures-and-recovery.md#repair)。

## 信号 {#signals}

工作流在 `defineWorkflow` 中声明它接受的信号，然后使用 `ctx.waitForSignal()`
等待一个信号，或使用 `ctx.setSignalHandler()` 处理每个信号。Server 会拒绝
Worker 未声明的信号。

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

在 Worker 中注册 `review`。客户端是一个单独的程序：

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

`client.signalWithStart()` 需要 Server 的 `signal_with_start` 能力；请参阅
[工作流信号](../features/signals.md#signal-with-start)。

每个信号都带有一个请求键；该键是随机的，除非你通过 `handle.signalWithOptions()`
传入自己的键。在结果不确定后重发相同的键，Server 只会接纳该信号一次，并返回带有
`retained: true` 的原始回执。相同的键配上不同的信号会以 `request_id_conflict` 被拒绝。

```ts title="signal-retry.ts"
import { Client } from '@durable-workflow/sdk/client';
import { defineSignal } from '@durable-workflow/sdk/workflow';

const approve = defineSignal<[approver: string]>('orders.approve');

const client = new Client({ endpoint: 'http://localhost:8080', token: process.env.DW_OPERATOR_TOKEN });
const receipt = await client.handle('review-42').signalWithOptions(approve, ['carol'], { requestId: 'approve-review-42' });
console.log(receipt.requestId, receipt.retained);
```

### 向另一个工作流发送信号 {#signal-external}

`ctx.signalExternalWorkflow(target, signal, ...args)` 从工作流代码向命名空间中的
另一个工作流发送信号。`target` 是工作流 ID，或者是 `{ workflowId, runId }`，
以便只向该运行发送信号。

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

Server 在记录该信号的同一事务中投递信号，并以发送方运行和该命令的序号为键，
因此目标只会接纳一次。发送方在其下一个工作流任务中带着 `ExternalSignalResult`
恢复执行。目标不存在、已关闭或拒绝该信号时，返回的是结果（`delivered: false`，
附带 `outcome` 和 `reason`），而不是异常。重放会返回已记录的结果，永远不会再次
发送该信号。Server 必须声明 `signal_external_workflow`。信号不能在取消作用域中发送，
不能在运行于取消后进行清理时发送，也不能作为 `ctx.all()` 或 `ctx.race()` 的成员发送；
也不能用 `Promise.all()` 同时 await 两个信号。SDK 会在发送任何内容之前拒绝这些形态。

## 消息流 {#message-streams}

消息流是工作流上一个有序且去重的收件箱。生产者使用
`handle.appendMessage(stream, messageId, ...args)` 追加消息，工作流代码使用
`ctx.messageStream(stream).receive(maxItems)` 或 `.receiveOne()` 读取消息。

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

客户端从自己的程序中追加消息：

```ts title="append-message.ts"
import { Client } from '@durable-workflow/sdk/client';

const client = new Client({ endpoint: 'http://localhost:8080', token: process.env.DW_OPERATOR_TOKEN });
const receipt = await client.handle('ticket-9').appendMessage('chat-turns', 'turn-1', { text: 'Where is my order?' });
console.log(receipt.position, receipt.duplicate);
```

Server 为每条消息分配该流的下一个位置，并丢弃重复的消息 ID：以相同参数追加相同
ID 会返回原始位置并带有 `duplicate: true`，且不投递任何内容；以不同参数追加则会
得到 reason 为 `message_identity_conflict` 的 `ServerError`。接收操作按位置顺序
返回每条消息一次，跨越重放、被替换的 Worker 和 continue-as-new。它需要单独
await，不能作为 `ctx.all()` 或 `ctx.race()` 的成员。流名称由 1 到 128 个、消息
ID 由 1 到 191 个字母、数字、`.`、`_`、`:` 或 `-` 组成，会在发送前检查，参数
始终内联发送。参见[消息流](../features/message-streams.md)。

## 工作流输出流 {#workflow-streams}

工作流将进度、日志行或模型的 token 写入一个具名输出流，客户端可以在工作流运行期间读取它：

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

该循环先等待流的第一个条目，然后等待新条目，并在流关闭或工作流成功完成时结束。如果工作流在此之前失败或被取消，循环会抛出与 `handle.result()` 相同的错误。如果生产者用 `ctx.failWorkflowStream()` 结束了该流，循环会抛出 `WorkflowStreamFailedError`。当一个运行通过 continue-as-new 继续为新运行并让流保持打开时，循环会接着读取下一个运行的流。

- **重启后继续**：每个运行的偏移量都从 0 开始。请将 `item.runId` 和 `item.offset` 与该条目产生的效果一起保存，然后使用 `client.handle(workflowId, runId).workflowStream('progress').items({ from: offset + 1 })` 继续读取。
- **重放**不会再次写入条目。
- **大型条目**：由 Server 保存在外部存储中的条目带有 `payloadReference`，而不是 `payload`。

有关交付、限制和其他 SDK，请参见[工作流输出流](./workflow-streams.md)。

## 查询 {#queries}

查询处理器读取工作流状态并同步返回一个值。查询任务会在一个独立的运行中重放该
运行的历史并调用处理器，因此处理器不得更改状态。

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

客户端从自己的程序中发起查询：

```ts title="query-cart.ts"
import { Client } from '@durable-workflow/sdk/client';
import { itemCount } from './queries.ts';

const client = new Client({ endpoint: 'http://localhost:8080', token: process.env.DW_OPERATOR_TOKEN });
const handle = client.handle<string[]>('cart-7');
console.log(await handle.query(itemCount));
```

没有处理器的查询会以 `WorkflowQueryFailedError` 失败，原因为
`rejected_unknown_query`。

## 更新 {#updates}

更新会更改工作流状态并向调用方返回结果。在 `defineWorkflow` 中声明它，使用
`ctx.setUpdateHandler()` 设置处理器，并通过 `handle.update(reference, args)`
调用它。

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

客户端从自己的程序中发送更新：

```ts title="update-order.ts"
import { Client } from '@durable-workflow/sdk/client';
import { addItem, close, order } from './updates.ts';

const client = new Client({ endpoint: 'http://localhost:8080', token: process.env.DW_OPERATOR_TOKEN });
const handle = await client.start(order, { workflowId: 'order-44', taskQueue: 'orders', args: ['order-44'] });
console.log(await handle.update(addItem, ['sku-1', 2], { requestId: 'add-sku-1' })); // 1
await handle.update(close, []);
```

`handle.update()` 会发送一个 `requestId`（未传入时随机生成）；使用相同的键重发会
返回原始结果。失败或被拒绝的更新会抛出 `WorkflowUpdateFailedError`。

当工作流在 `updateValidators` 中列出该更新，且 Server 声明支持同步更新验证时，
`validator` 会在 Server 接受更新之前运行。抛出异常的验证器会在 Server 接受更新
之前拒绝它。

更新处理器不能 await 活动、定时器、子工作流或其他持久调用。它必须在工作流任务
结束前完成，等待持久调用的处理器会以 `update_handler_not_settled` 被拒绝。请在
处理器中更改状态，并让工作流的主代码完成持久工作，就像上面的示例使用
`ctx.condition()` 那样。

## 定时器和条件 {#timers}

- `ctx.sleep(seconds)` 启动一个整数秒的持久定时器。
- `ctx.condition(key, predicate, { timeout })` 等待 `predicate()` 成立。信号
  处理器和更新会唤醒它。它解析为 `true`，或在可选超时（整数秒）先触发时解析为
  `false`。在历史中标识该等待的是 `key`，而不是谓词的源代码；当谓词的含义改变时，
  请传入不同的 `revision`。
- `ctx.waitForSignal(reference, { timeout })` 解析为信号的参数，超时时解析为
  `null`。

### 工作流时间 {#workflow-time}

`ctx.now()` 返回一个 `Date`，它在每次重放时都相同，因此工作流代码可以将其与截止时间进行比较：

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

它的初始值是运行的开始时间，之后随着工作流收到的每个结果推进：活动、定时器、子工作流、服务操作或超时的结果。在 `ctx.waitForSignal()` 之后，它是信号到达的时间，除非工作流此前已收到时间更晚的结果。一个组结束后，它是最后完成的成员的时间；一次竞争结束后，它是分出胜负的时间。

- 变为真的条件、信号处理器、副作用和本地活动不会推进它。要记录其中某一项之后的时间，请使用 `await ctx.sideEffect(() => Date.now())`。

## 子工作流 {#child-workflows}

`ctx.child(workflow, options)` 启动一个子工作流，并以其结果解析。当子工作流失败、
被取消或被终止时，它会以 `ChildWorkflowFailure` 拒绝。工作流可以是定义，也可以是
线路名称字符串，因此子工作流可以在任何语言编写的 Worker 中运行。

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

子工作流选项包括 `args`、`workflowId`、`taskQueue`、`parentClosePolicy`、
`cancellationPolicy`、`executionTimeoutSeconds`、`runTimeoutSeconds`、
`retryPolicy` 和 `timeoutCleanupSeconds`（参见[超时清理](#timeout-cleanup)）。
Server 会拒绝命名空间中其他工作流已经使用过的子工作流 ID
（`child_workflow_id_unavailable`）。请根据该运行独有的内容派生 ID，或者省略它，
由 Server 分配。

`retryPolicy` 接受 `maxAttempts`、`backoffSeconds` 和 `nonRetryableErrorTypes`，
其检查方式与活动的重试策略相同。每次可重试的失败之后，Server 会以相同的子工作流
ID 启动一个新运行，父工作流只看到最后一个运行的结果或失败。带有策略的新子工作流
需要 Server 的 `child_workflow_retry_policy` 能力；没有该能力时，SDK 会在发送
任何内容之前拒绝它。

### 服务操作 {#service-operations}

工作流调用另一个命名空间发布的操作，并获得其结果：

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

`ctx.startServiceOperation()` 在调用被接纳后立即返回该调用的 ID，不等待结果。`duplicatePolicy` 指定当操作要启动的工作流已在运行时如何处理：默认值 `'fail'`，或 `'use-existing'`，即等待那个运行。关于如何发布操作，请参见[跨命名空间服务调用](./service-operations.md)。

### 继续为新运行 {#continue-as-new}

`ctx.continueAsNew(args, { workflowType, taskQueue, targetBuild })` 关闭当前运行，
并以相同的工作流 ID 启动一个全新的运行。客户端的 `handle.result()` 会沿着链跟随到
最后一个运行。`targetBuild: 'promoted'` 会在任务队列的已提升构建上启动下一个运行，
而 Server 的默认值 `'inherited'` 会保留本运行的构建。当队列没有已提升的构建时，
Worker 会以 `promoted_build_unavailable` 使工作流任务失败，Server 稍后会重试它。
参见[在已提升的构建上继续](../features/continue-as-new.md#continue-on-a-promoted-build)。

`ctx.historyBudget()` 读取 Server 为该运行提供的事件数、大小、扇出和压力，并将
读取结果记录为副作用，因此按 Server 建议继续为新运行的循环在重放时会做出相同的
决定：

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

每次调用记录一次读取。参见
[历史预算](../features/continue-as-new.md#history-budget)。

## 并行组和选择 {#parallel-groups}

组合器对持久调用进行分组，使它们在历史中的顺序永远不取决于时序：

| 调用 | 结果 |
| --- | --- |
| `ctx.all(members)` | 按成员顺序排列的值。以历史记录的第一个失败拒绝。`{ onFailure: 'cancel_remaining' }` 会在失败时取消仍未完成的成员。 |
| `ctx.allSettled(members)` | 按成员顺序排列的 `PromiseSettledResult` 值。 |
| `ctx.race({ a, b })` | 第一个完成的成员，形式为 `{ key, value }`。它的失败会拒绝该竞争。 |
| `ctx.any({ a, b })` | 第一个成功的成员。所有成员都失败时以 `AggregateError` 拒绝。 |

成员可以是在同一作用域中发起的持久调用，也可以是一个分支 `(m) => ...`：它可以先
await 非持久的辅助函数，然后通过 `m` 恰好发起一个持久调用。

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

一个选择包含两个成员，并且这对成员必须是 Server 在其 `selection_member_pairs`
能力中列出的组合。`cancelLosers()` 会取消仍在进行的落败活动或定时器。发起第二个
持久调用的成员分支会以 `group_member_extra_call` 被拒绝，因为 Server 会一起接纳
一个组的所有调用。如果每个成员需要多个步骤，请将每个成员设为子工作流，或在组合器
完成后再运行这些步骤。

如果竞争开始时某个成员已有结果，它会立即获胜，竞争不会启动任何成员。已经到达的信号，
或已为真的条件，都属于这种情况。因此，付款与取消竞争时，如果取消已经到达，付款就不会
启动。如果两者都已有结果，则第一个成员获胜。

你仍然可以等待落败的成员。从未启动过的成员会在此时启动，而 `waitForSignal()` 或
`condition()` 会开始一次新的等待。

## 取消 {#cancellation}

`handle.cancel()` 立即将运行关闭为已取消。`handle.requestCancellation()` 请求
工作流协作取消：工作流正在 await 的调用会以 `CancelledError` 拒绝，`ctx.signal`
中止，工作流可以在关闭为已取消之前执行清理。

`ctx.cancellationScope(body)` 打开一个作用域，可以使用 `scope.cancel(reason)`
一起取消其中的调用。`{ shieldParent: true }` 可阻止外层作用域的取消传递到该作用域。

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

协作取消和作用域需要 Server 的 `cancellation_scopes` 能力。在同一任务中，作用域
不能在信号等待、条件等待或本地活动之后打开，组内的子工作流也不能属于某个作用域。
请参阅[取消](../features/cancel-and-terminate.md)。

当工作流正在取消作用域中等待时，如果运行被取消，作用域之后的普通清理调用永远不会开始。`ctx.cancellationShield(body)` 会在执行 `body` 期间暂缓运行的取消。可用它在作用域之后进行清理。请参阅[使用作用域时的清理](../features/cancel-and-terminate.md#cleanup-around-scope)。从 TypeScript SDK 0.5.1 起，它也会保护在其中打开的作用域。

## Saga {#sagas}

`ctx.saga()` 返回一个 `Saga`。在每个正向步骤成功之后，使用
`addCompensation(activity, ...args)` 或 `addCompensation(name, fn)` 注册一个补偿，
其中 `fn` 接收工作流上下文并发起自己的持久调用。`saga.run(forward)` 以该 saga
运行 `forward`，并在其抛出异常时执行补偿并重新抛出；`saga.compensate(failure)`
对你自己捕获的失败执行相同操作。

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

补偿按注册的相反顺序逐个运行，在根作用域中执行并暂缓运行的取消，因此已取消的运行
或作用域仍会执行补偿。第一个失败的补偿会以 `SagaCompensationFailed` 停止其余补偿，
其中包含 `initiatingFailure`、`compensationFailure`，以及该补偿的名称、活动类型和
注册顺序。saga 存在于工作流内存中，自身不记录任何内容；重放会重建它。参见
[Saga](../features/sagas.md)。

## 工作流标识和日志 {#identity-and-logging}

`ctx.workflowId` 和 `ctx.runId` 读取运行的标识。两者在每次重放中都相同；由
continue-as-new 启动的运行保留工作流 ID，并拥有自己的运行 ID。`ctx.logger` 具有
`debug`、`info`、`warn` 和 `error` 方法：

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

日志记录器写入 Worker 的 `logger` 选项，并为每条记录添加 `workflowId`、
`runId` 和 `workflowType`。运行重放历史时，它会丢弃记录，因此每行只写入一次，
而不是在每个工作流任务中都写入。查询处理器和更新验证器可以读取标识，但不记录日志。
失败后重试的工作流任务会再次运行其新代码，因此可能重复输出这些行。离线时，
`replay()` 接受 `workflowId`、`runId` 和 `logger` 选项，否则从历史的
`WorkflowStarted` 事件中读取标识。

## 副作用、版本控制和元数据 {#versioning}

- `ctx.sideEffect(fn)` 只记录一次 `fn()` 的值；重放时返回记录的值而不调用 `fn`。
  请返回编解码器可以原样往返的值。
- 对于在包含补丁的代码上到达变更点的运行，`ctx.patched(changeId)` 返回 `true`；
  对于在此之前记录的运行，返回 `false`。`ctx.getVersion(changeId, min, max)` 是
  带范围的形式，对于没有标记而记录的运行返回 `DEFAULT_VERSION`（`-1`）。请参阅
  [版本控制](../features/versioning.md)。
- 当不再有未关闭的运行采用旧分支并且你删除了它之后，`ctx.deprecatePatch(changeId)`
  在同一位置替换 `ctx.patched(changeId)`。新运行会记录相同的标记，已记录该标记的
  运行仍能重放。它不返回决策。
- `ctx.scheduleOrigin()` 返回启动该运行的计划触发（`scheduleId`、`occurrenceTime`
  和 `triggerNumber`），从其记录的 `ScheduleTriggered` 事件中读取；如果运行不是由
  计划启动的，则返回 `null`。参见
  [在工作流代码中读取时点](../features/schedules.md#reading-the-occurrence)。
- `ctx.upsertMemo(entries)` 和 `ctx.upsertSearchAttributes(attributes, types)`
  会更改运行的备忘录和类型化搜索属性。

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

当不再有未关闭的运行采用旧分支时，删除旧分支并保留变更点：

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

要让运维人员在每个 Worker 都具备某个补丁之后再启用它，请在 Worker 的
`supportedPatchIds` 中列出其变更 ID。此后 `ctx.patched()` 会遵循
[分阶段补丁](../features/versioning.md#staged-patches)中描述的发布流程。分阶段补丁的变更 ID 不能与
`ctx.getVersion()` 一起使用。

## 载荷 {#payloads}

每个载荷都是共享 `durable_workflow.protocol.Value` 模式的 base64 Avro
single-object 帧，因此值可以与其他 SDK 往返。编解码器没有依赖：

```ts title="payloads.ts"
import { avroDouble, decodePayload, encodePayload } from '@durable-workflow/sdk';

const blob = encodePayload({ id: 42, ratio: avroDouble(7), tags: ['a'] });
console.log(decodePayload(blob)); // { id: 42, ratio: 7, tags: ['a'] }
console.log(decodePayload(blob, { longs: 'bigint' })); // { id: 42n, ratio: 7, tags: ['a'] }
```

- 安全整数范围内的 `number` 或有符号 64 位 `bigint` 编码为 long，其他有限数字和
  `avroDouble(n)` 编码为 double。
- long 解码为 `number`。超出 ±(2^53−1) 的值会以 `unsafe_integer` 被拒绝，除非
  Worker 或客户端使用 `longs: 'bigint'` 解码。
- 类实例（包括 `Date`）、函数、符号、值内部的 `undefined`、循环引用、稀疏数组、
  `NaN` 和 `±Infinity` 会以 `CodecError` 被拒绝。日期请以 ISO 8601 字符串发送。
- 解码在超过 1,048,576 个值或 1,024 层嵌套时停止。

在客户端或 Worker 上使用 `externalPayloads: { offload: true }` 时，大于命名空间
存储策略阈值的载荷会被上传并以引用形式发送；请参阅
[外部载荷存储](../features/external-payload-storage.md)。卸载默认关闭，SDK 始终会
获取并验证它收到的引用。`avroJson: true` 会在 Server 声明支持的路由上发送 Avro
JSON；请参阅 [Avro JSON Worker](./avro-json-workers.md)。

## 错误 {#errors}

| 错误 | 位置 | 含义 |
| --- | --- | --- |
| `ApplicationFailure` | 活动和工作流 | 带有可移植 `type`、`nonRetryable` 标志和 `details` 的失败。 |
| `ActivityFailure` | 工作流代码 | 活动在重试后失败。`failureType`、`nonRetryable`、`details`、`timeoutKind` 和 [`causes`](#failure-causes) 描述了该失败。 |
| `ServiceOperationFailure` | 工作流代码 | 某个[服务操作](#service-operations)失败、被拒绝或被取消。`failureType`、`outcome` 和 `closedReason` 描述了该失败。 |
| `ChildWorkflowFailure` | 工作流代码 | 子工作流失败、被取消或被终止。 |
| `CancelledError` | 工作流代码 | 作用域或运行在正在 await 的调用处被取消。当运行的[超时清理](#timeout-cleanup)开始时，`cancellationCause` 为 `'timeout'`。 |
| `SagaCompensationFailed` | 工作流代码 | 某个 [saga](#sagas) 补偿失败。 |
| `ActivityHeartbeatResumeUnavailable` | 活动 | 该尝试的认领不携带心跳检查点信息。 |
| `WorkflowFailedError` | 客户端 | 运行失败。 |
| `WorkflowClosedError` | 客户端 | 运行被取消、被终止或超时。 |
| `WorkflowQueryFailedError` | 客户端 | 查询没有处理器，或其处理器抛出了异常。 |
| `WorkflowUpdateFailedError` | 客户端 | 更新失败或被拒绝。 |
| `WorkflowStreamFailedError` | 客户端 | 生产者以错误结束了客户端正在读取的[流](#workflow-streams)。`reason` 是生产者给出的原因。 |
| `ActivityOutcomesLostError` | `worker.run()` | Worker 停止时 Server 没有响应，已完成活动的结果已丢失。`activities` 会列出每个这样的活动。 |
| `UnsupportedWorkflowPatchError` | `replay()` | 历史记录了 `stagedPatchIds` 未列出的[分阶段补丁](../features/versioning.md#staged-patches)。 |
| `TimeoutCleanupNotSupportedError` | 客户端 | 任务队列上没有存活的 Worker 声明超时清理，因此启动被拒绝。 |
| `ServerError`、`TransportError` | 客户端和 Worker | Server 拒绝了请求，或者请求无法发送或读取。 |

抛出异常的工作流会使其运行失败。协议无法表达的形态（例如未分组的并发 await）则会以类型化的拒绝使工作流任务失败。运行保持打开。请部署修正后的代码，然后[修复该运行](../features/versioning.md#blocked-run)。

## 如果遇到问题 {#troubleshooting}

| 你看到的情况 | 处理方法 |
| --- | --- |
| `Cannot use import statement outside a module` | 运行 `npm pkg set type=module`。 |
| `HTTP 401 (unauthorized)` | 设置启动 Server 时所用的令牌。 |
| `no answer from http://...` | Server 没有在该地址（即 `endpoint`）上运行。 |
| `HTTP 409 (instance_already_started)` | 每次启动工作流时都使用新的 `workflowId`。 |
| `workflow "..." waits: no worker ...` | 消息中的名称不匹配：`taskQueue`，或者工作流或活动的名称。 |
| 客户端一直等待，且 Worker 输出 `workflow task failed` | 修复消息中指出的问题，然后重启 Worker。运行会自行继续。 |
| `workflow task failed`，并带有 `NondeterminismError` | 你更改了某个工作流的代码，而该工作流还有打开的运行。请使用 [`ctx.patched()`](../features/versioning.md) 为这些运行保留旧步骤，重启 Worker，然后[修复该运行](../features/versioning.md#blocked-run)。 |
| Worker 输出 `activity attempt failed` | 消息中的 `next` 说明是否还会有下一次尝试。活动的 `retryPolicy` 决定总共有多少次尝试。 |

## 在进程内测试工作流 {#in-process-tests}

`WorkflowTestEnvironment` 在你的测试中运行工作流，无需 Server 或 Worker。等待不耗费时间，因为该环境的时钟会直接跳到下一个定时器：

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

- `mockActivity()` 替换一个活动。真实实现请通过 `activities` 传入。重试和超时遵循活动的选项，`{ takesSeconds: 40 }` 可以让伪造的活动在该环境的时钟上耗时 40 秒。
- `workflows` 中列出的子工作流也会运行。`mockChildWorkflow()` 和 `mockServiceOperation()` 分别用一个函数替换子工作流和服务操作。
- 句柄可以发送信号、查询、更新和取消请求。`env.sleep(3600)` 将时钟拨快一小时。
- 非确定性代码会使测试失败；如果运行在等待没有人会发送的内容，测试同样会失败。

该环境不支持 Worker 会话、消息流、工作流输出流或分阶段补丁，也不应用心跳超时。请针对[开发 Server](/docs/testing/#test-against-a-development-server) 测试这些功能。

## 重放测试 {#replay}

`@durable-workflow/sdk/testing` 中的 `replay(definition, history)` 在没有 Server 和 Worker 的情况下，根据某次运行的已记录历史运行工作流定义，并返回代码将发送的步骤。请在部署工作流变更之前执行此操作。`outcome` 为 `nondeterminism` 表示更改后的代码不再与该运行匹配，并会指明序号和记录的事件。如果某个步骤的参数[与记录的参数不同](../features/versioning.md#test)，它也不匹配，例如在你重命名输入字段之后。

历史可以是以下之一：

- `dw workflow:history-export` 写入的文件，解析后传入。它包含 `replay()` 所需的一切。示例参见[用各 SDK 重放](/docs/testing/#service-sdk-replay)。
- `await client.handle('order-7').history()` 返回的事件。它们包含由客户端启动的运行的输入。对于子工作流、由计划启动的运行或 continue-as-new 之后的运行，请通过 `input` 选项传入输入，例如 `{ input: ['order-7', 1999] }`。如果工作流在得到第一个结果之前读取 `ctx.now()`，还请传入该运行的描述中的 `startedAt`。

如果你对载荷加密，请将解码器作为 `decodePayload` 传入。如果 Worker 使用选项 `longs: 'bigint'`，请在此传入 `(payload) => fromEnvelope(payload, { longs: 'bigint' })`。无法解码的载荷会抛出说明这一点的错误。

对于使用[分阶段补丁](../features/versioning.md#staged-patches)的运行，请将其 ID 作为 `stagedPatchIds` 传入，并重放使用 `?schema_version=3` 从[导出路由](/docs/testing/#replay-before-deployment)获取的导出内容。

## SDK 不提供的内容 {#not-provided}

- await 持久调用的更新处理器，以及发起多个持久调用的组合器成员分支；请参阅
  [更新](#updates)和[并行组和选择](#parallel-groups)。
- 按工作流 ID 进行的客户端级 redrive 和修复调用；请改为通过[句柄](#redrive-and-repair)
  执行 redrive 和修复。
- [版本使用情况](../features/versioning.md#check-version-usage)客户端方法。

[各 SDK 支持的功能](/docs/capabilities/)比较了各 SDK 的支持情况。

## 延伸阅读 {#further-reading}

- [TypeScript SDK API 参考](https://typescript.durable-workflow.com/)
- 关于编写模型、Worker、客户端、载荷和打包的
  [设计说明](https://github.com/durable-workflow/sdk-typescript/tree/main/docs/design)
- [跨 SDK 的活动选项](../defining-workflows/activities.md#options)
- [自托管 Server](./server.md)
