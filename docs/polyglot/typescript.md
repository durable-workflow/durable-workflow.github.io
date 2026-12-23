---
sidebar_position: 10
title: TypeScript SDK
description: Install the first-party TypeScript SDK, write workflows as replayed async functions, run workers and start workflows from a client.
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

`@durable-workflow/sdk` is the first-party TypeScript client and worker SDK for
the Durable Workflow Server. Workflows are ordinary `async` functions that the
worker replays from durable history. Workflows, activities, signals, queries
and updates have explicit wire names, and payloads use the shared Avro
envelope, so TypeScript workers exchange inputs and results with Go, PHP,
Python and Rust workers.

The package is plain ES modules with TypeScript declarations. It has no runtime
dependencies, no sandbox, no native addon and no decorators.

- [Package on npm](https://www.npmjs.com/package/@durable-workflow/sdk)
- [Source repository](https://github.com/durable-workflow/sdk-typescript)
- [API reference](https://typescript.durable-workflow.com/), generated for each
  entry point

New to Durable Workflow? Do the [Quickstart](/docs/quickstart/#choose-one-language)
first. It starts a Server and runs a complete TypeScript program in a few minutes.
[Your second workflow](/docs/second-workflow/) then adds retries, a signal, a
worker restart and a code change.

## Try the Sample App {#try-the-sample-app}

The Sample App's [`typescript-fastify`](https://github.com/durable-workflow/sample-app/tree/main/apps/typescript-fastify) app is a
[Fastify](https://fastify.dev) app that runs its workflow with the TypeScript SDK. Clone the Sample App or
[open it in GitHub Codespaces](https://codespaces.new/durable-workflow/sample-app?quickstart=1&ref=main)
and run:

<!-- docs-example id="sdk.typescript.sample-app-typescript-fastify" -->
```bash
scripts/dev typescript-fastify
```

The command starts a local Server and Waterline, then the app and its worker.
The app's README lists the files to read first, and
`scripts/dev test typescript-fastify` runs the shared order-approval scenario against it.

## Install {#install}

In an empty directory, create a project first. `type=module` makes Node.js read
your files as ES modules:

```bash
npm init -y
npm pkg set type=module
```

Install the stable release:

```bash
%%artifact.typescriptNpmInstallCommand%%
```

The SDK uses only Web APIs (`fetch`, `AbortSignal`, `TextDecoder` and Web
Crypto), so it runs in several runtimes:

| Runtime | What runs |
| --- | --- |
| Node.js 22.18 or newer | Workers and clients. Node.js 22.18 is the first 22.x release that strips types by default, so `node worker.ts` runs a TypeScript file directly. |
| Bun and Deno | Workers and clients. |
| Cloudflare Workers, Vercel Edge Functions and browsers | The client and workflow entry points, which bundle with no Node.js built-ins. |

TypeScript projects need `moduleResolution` set to `nodenext`, `node16` or
`bundler`, which read the package's `exports` map. CommonJS code can
`require()` the package.

Node.js runs TypeScript files without a `tsconfig.json`. For your editor and for
type checks with `npx tsc`, install two packages and save this file:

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

If your project has a build that writes JavaScript, replace `noEmit` with
`outDir`, and `allowImportingTsExtensions` with
`"rewriteRelativeImportExtensions": true`.

Each part of the SDK has its own entry point:

| Import | For |
| --- | --- |
| `@durable-workflow/sdk/workflow` | Defining workflows, activities, signals, queries and updates, and writing workflow code against `WorkflowContext` |
| `@durable-workflow/sdk/worker` | Running a worker and implementing activities |
| `@durable-workflow/sdk/client` | Starting workflows and sending them signals, queries and updates |
| `@durable-workflow/sdk/testing` | Testing a workflow without a Server, and replaying recorded histories |
| `@durable-workflow/sdk` | All of the above, plus the payload codec and `ApplicationFailure` |

The SDK speaks worker protocol `1.20` and control plane version `2`, so it
needs a Server that advertises worker protocol `1.20` or newer. A worker
sends `1.21` only on the requests that carry a
[continue-as-new target build](#continue-as-new), and uses `1.24` for the
workflow tasks of a worker with [staged patches](../features/versioning.md#staged-patches). The
[Platform Conformance Suite](/docs/platform-conformance/) records the Server
each release is qualified against, and
[Which versions work together](/docs/compatibility/) lists the supported versions.

The SDK reads no environment variables. Pass the Server URL, token and
namespace to `Worker` and `Client`. Applications that read them from the
environment should use the [names shared by every SDK](./sdk-environment.md).

## Define workflows and activities {#define}

A workflow is an `async` function that takes a `WorkflowContext` and its
arguments. An activity reference names an activity and its argument and result
types; the worker supplies the implementation.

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

Every workflow, activity, signal, query and update takes a wire name of 1 to
255 characters with no control characters or surrounding whitespace. The SDK
never reads `Function.name`, so minifiers and bundlers cannot change a wire
name.

Workflow code runs without a sandbox, and the worker replays it from history
on every task. Keep it deterministic:

- Call external systems from activities, not from workflow code.
- Wait with `ctx.sleep()` and `ctx.condition()`, not `setTimeout`.
- Record values such as random numbers or IDs with `ctx.sideEffect()`.
- Read the time with `ctx.now()`, not `Date.now()`. See
  [Workflow time](#workflow-time).

Run concurrent durable calls only through the SDK's combinators
([`ctx.all()`, `ctx.race()` and the others](#parallel-groups)). The worker
refuses a task that waits on two or more durable calls through
`Promise.all()` or `Promise.race()`, with the refusal `ungrouped_concurrent_await`,
because their order would then depend on timing.

## Run a worker {#worker}

A worker polls one task queue, replays the workflows it registers and runs the
activities it implements.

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

`worker.run()` registers the worker with its runtime (`typescript`), SDK
version, optional `buildId`, wire names and the signals, queries and updates
each workflow declares. It then polls until the signal aborts. On shutdown it
drains running work and deregisters. A worker that the Server answers with
`unsupported_protocol_version` stops, because retrying cannot fix that. It also
stops if its token is refused with `401` or `403` when it starts. If that happens
later, it logs an error and keeps trying, and stops when one kind of request has
been refused for `refusedTokenTimeout` seconds.

Worker options include:

| Option | Default | Meaning |
| --- | --- | --- |
| `maxConcurrentWorkflowTasks` | `4` | Workflow tasks the worker runs at once. |
| `maxConcurrentActivityTasks` | `8` | Activity tasks the worker runs at once. |
| `stickyCacheSize` | `100` | Warm runs kept in this process between tasks. `0` keeps none and turns off [sticky execution](../features/sticky-execution.md). |
| `stickyCacheTtlSeconds` | `300` | How long the Server treats this worker as a run's sticky owner after a task, 1 to 3,600 seconds. |
| `workerSessions` | off | Holds [worker sessions](#worker-sessions). `true`, or `capabilities` and `maxConcurrentSessions` (10). |
| `supportedPatchIds` | off | The [staged patches](../features/versioning.md#staged-patches) this worker's code supports. |
| `buildId` | | The build ID the worker registers, for [build-ID rollouts](./worker-build-id-rollout.md). |
| `longs` | `'number'` | `'bigint'` decodes every Avro long as a `bigint`. |
| `externalPayloads` | off | Offloads large payloads; see [Payloads](#payloads). |
| `unhandledRejections` | `'task'` | What happens when workflow or activity code leaves a rejected promise behind. See [Unhandled rejections](#unhandled-rejections). |
| `activityShutdownGraceMs` | `25000` | How many milliseconds running activities have to finish after the worker is told to stop. See the paragraph below the table. |
| `refusedTokenTimeout` | `300` | How many seconds a running worker keeps trying when the Server refuses its token. `0` stops at the first refusal. |
| `changedArguments` | `'off'` | What happens when changed code gives a recorded step [other arguments](../features/versioning.md#test). `'warn'` logs it, and `'block'` stops the run until you repair it. |
| `logger` | | Receives the worker's `debug`, `info`, `warn` and `error` events, and workflow code's `ctx.logger` records. By default, everything but `debug` goes to standard error. `{}` prints nothing. |

When the worker is told to stop, running activities have 25 seconds to finish.
Then their `ctx.signal` aborts. An activity that stops for it fails, and its retry
policy decides whether it runs again. If it doesn't, the workflow sees the
failure, and a saga compensates. Change the time with `activityShutdownGraceMs`,
and keep it a few seconds below the time after which your platform kills the
process. In Kubernetes that is `terminationGracePeriodSeconds`, 30 seconds by
default.

A finished activity's result must still reach the Server. If the Server doesn't
answer while the worker stops, the worker repeats the report until the 25 seconds
are over. For an activity that finished in the last moment, it goes on for up to 5
seconds more. If the result is lost, the worker logs the
activity, its workflow and the attempt, and `worker.run()` rejects with an
`ActivityOutcomesLostError`, so the process ends with an error. The Server then runs
the activity again, if its retry policy allows another attempt.

The worker keeps warm runs in a bounded process-local cache. When it takes a
run's next task, the Server sends only the events recorded since. Any other
worker on the queue can take that task too, and replays the whole history.

### Unhandled rejections {#unhandled-rejections}

Wait for every promise your code creates, or add a `catch`. By default Node.js
ends the process when a promise rejects and nothing handles it. The worker
prevents that for the code it runs. It logs the error with its stack, and only
the task it came from fails:

- **Workflow code:** the workflow task fails. The Server offers it again with a
  growing delay, so the run goes on once you deploy a fixed version.
- **Activity code:** if its function is still running, the attempt fails, and
  the activity's retry policy decides whether the activity runs again. A
  rejection that comes later goes to Node.js, which ends the process.

This also happens if the workflow waits for something else first. Here nothing
handles `p` during the sleep:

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

Start the function after the sleep, or give the promise a `catch` at once. A
promise that a `ctx` method returns, such as `ctx.activity()`, needs neither.

Rejections in the rest of the process go to Node.js as usual. With
`unhandledRejections: 'process'` the worker's do too. An error thrown in a
`setTimeout` or event callback isn't a rejection, and always ends the process.

## Activities {#activities}

`implementActivity(reference, fn)` binds an implementation to an activity
reference. The function receives an `ActivityContext` and the activity's
arguments:

- `ctx.info` has the activity type, attempt number, task queue, the calling
  workflow's ID, run ID and type, and an `idempotencyKey` for downstream
  calls.
- `ctx.signal` is an `AbortSignal` that aborts when the activity is
  cancelled, the worker shuts down, its lease is lost or it times out. Pass it
  to `fetch` and other cancellable calls.
- `ctx.heartbeat(progress)` records progress (`message`, `current`, `total`,
  `unit`, `details`) and keeps a heartbeat timeout from expiring.
- `ctx.lastHeartbeatCheckpoint()` returns the last heartbeat details an
  earlier attempt recorded, so a retry can resume from them, or `null` on a
  first attempt and on a retry whose earlier attempts recorded no details.

Throw `ApplicationFailure` to report a portable failure type, a non-retryable
flag and details. Other SDKs see the same type and message. To tell the workflow
why it happened, see [Failure causes](#failure-causes).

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

The worker declares `activity_heartbeat_resume` when the Server advertises it
(Native 3.71.0 and later), and the Server then carries the checkpoint in the
claim of every retry. The checkpoint has `details()`, which returns a fresh
copy, and `acknowledgedAt`, the time the Server recorded the heartbeat. Where
the claim carries no checkpoint information, which is always the case in a
local activity, `lastHeartbeatCheckpoint()` throws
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

See [Resume from the last heartbeat](../features/heartbeats.md#acknowledged-checkpoint).

Activity options are whole seconds. Set them on the reference with
`defineActivity(name, options)`, or for one call with
`withActivityOptions(reference, options)`:

| Option | Server field |
| --- | --- |
| `taskQueue` | `queue` |
| `startToCloseTimeout` | `start_to_close_timeout` |
| `scheduleToStartTimeout` | `schedule_to_start_timeout` |
| `scheduleToCloseTimeout` | `schedule_to_close_timeout` |
| `heartbeatTimeout` | `heartbeat_timeout` |
| `retryPolicy` (`maxAttempts`, `backoffSeconds`, `nonRetryableErrorTypes`) | `retry_policy` |
| `cancellationPolicy` (`try_cancel`, `wait_cancellation_completed`, `abandon`) | `cancellation_policy` |
| `workerSession` | `worker_session`; see [Worker sessions](#worker-sessions) |

[Activity options across SDKs](../defining-workflows/activities.md#options) compares these with the
other SDKs.
Without a retry policy, an activity gets
[one attempt](../defining-workflows/activities.md#options).

### Failure causes {#failure-causes}

Give an `ApplicationFailure` a `FailureCause` as its `cause`. That cause can have a
cause of its own, and so on. The workflow finds the types and messages of all of them
in `causes` of the `ActivityFailure` it catches, the immediate cause first:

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

Causes never decide retries. They need a Server setting that is off by default; without
it the failure arrives without them. A `cause` of another kind stays in the worker,
and a local activity's causes aren't sent. See
[Activity failure cause chains](/docs/failures-and-recovery#activity-failure-cause-chains).

### Local activities {#local-activities}

`ctx.localActivity(reference, ...args)` runs a short activity inside the
workflow worker during the workflow task, without an activity task. It needs
the Server's `local_activities` capability. A local activity runs only in the
root scope and outside combinators, and takes no `taskQueue` or
`scheduleToStartTimeout`. Each retry waits out its backoff while holding the
workflow task, and a lost worker runs the activity again from attempt 1, so
keep local activities short and idempotent. Use `ctx.activity()` for long
retry schedules.

### Worker sessions {#worker-sessions}

A [worker session](../features/worker-sessions.md) runs a series of activities
on the one worker that holds its lease. Set `workerSession` in each activity's
options, and set `workerSessions` on the workers, including the ones that run
the workflow. The session's fields are `id`, `taskQueue`, `requirements`,
`leaseSeconds`, `ttlSeconds` and `maxConcurrentActivities`. `mustExist: true`
runs the activity only in a session that already exists, and
`noReacquire: true` stops another worker from taking the session over.

The worker renews its sessions, also while it drains, and closes them when it
shuts down. In an activity, `ctx.info.workerSessionId` names the session, and
`ctx.closeWorkerSession(reason)` closes it before the attempt's outcome is
reported. If the worker loses the session, `ctx.signal` aborts with reason
`session_lost`. `client.workerSessions()` lists the namespace's sessions and
`client.workerSession(id)` describes one.

## Start a workflow with the client {#client}

`Client` is the control-plane client. It starts workflows and returns a
`WorkflowHandle` bound to the run.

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

To run both files against the local Server of the [Quickstart](/docs/quickstart/),
start the worker in one terminal. Ctrl+C stops it:

```bash
DW_WORKER_TOKEN=dev-token node worker.ts
```

Start the client in another. It prints the receipt after about five seconds:

```bash
DW_OPERATOR_TOKEN=dev-token node client.ts
```

`client.start()` also takes `runTimeoutSeconds`, `timeoutCleanupSeconds` (see
[Timeout cleanup](#timeout-cleanup)), `duplicatePolicy`, `businessKey`, `memo`
and `searchAttributes`. With `duplicatePolicy: 'fail'`,
the default, a second start with the same workflow ID is refused with a `ServerError` whose
`reason` is `instance_already_started`, even after the run has closed.
`'use-existing'` returns the run if it's still open. `handle.result()`
waits for the end of the run, follows continue-as-new to the current run, and
throws `WorkflowFailedError` or `WorkflowClosedError` when the run did not
complete. `client.handle(workflowId, runId?)` returns a handle for a run
another process started.

`handle.result({ timeoutMs: 30_000 })` stops waiting after 30 seconds with a
`ResultTimeoutError`. The run goes on. When no worker on the task queue runs the
workflow or the activity that comes next, often because of a mistyped name, the
client prints a warning after 5 seconds and once more after 30. The `logger` option
of `Client` sends it elsewhere.

A handle also cancels and terminates the run, reads its history with
`handle.history()`, appends to its [message streams](#message-streams), and
[redrives and repairs](#redrive-and-repair) it. `client.createSchedule()`
creates a schedule and returns a `ScheduleHandle` that describes, updates,
pauses, resumes, triggers, backfills and deletes it, and reads its audit history
with `history()`.

### List workflows {#list-workflows}

`client.listWorkflows()` reads one page of the namespace's runs, newest first,
and `client.workflows()` follows every page as an async iterator:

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

`query` is a [visibility query](./visibility-query-language.md) over run fields
and registered search attributes; a plain term matches workflow IDs and
business keys instead. `status` is `running`, `completed`, `failed`,
`cancelled` or `terminated`, and `pageSize` is 1 to 200 (the Server's default
is 50). Pass a page's `nextPageToken` back with the same filters to read the
next page. Each `WorkflowSummary` has the workflow and run IDs, type, business
key, task queue, status, start and close times and search attributes, and the
whole Server entry in `raw`. Listing uses only `fetch`, so it runs wherever the
client runs, Cloudflare Workers included.

### Namespaces {#namespaces}

The client administers namespaces with an `admin` token:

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

`createNamespace()` keeps closed runs for 30 days unless you set
`retentionDays`. In `updateNamespace()`, a timeout set to `null` goes back to
the Server's default activity timeout, or removes that workflow maximum.
`describeNamespace(name)` reads one namespace. `deleteNamespace(name)` deletes
the namespace and everything in it, open runs included, and can't be undone.

### Timeout cleanup {#timeout-cleanup}

`timeoutCleanupSeconds` (1 to 86,400) on `client.start()`,
`client.signalWithStart()` and `ctx.child()` reserves the end of the run's
execution or run timeout for cleanup. At the work deadline the call the
workflow is awaiting rejects with a `CancelledError` whose
`cancellationCause` is `'timeout'`. The workflow can clean up, for example
run its [saga](#sagas) compensations, and the run then closes as timed out.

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

The client sets the timeout and the allowance when it starts the run:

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

The allowance needs `executionTimeoutSeconds` or `runTimeoutSeconds`, each
longer than the allowance, and the client checks it before sending. The Server
admits the start only when a live worker on the task queue advertises timeout
cleanup, which every TypeScript worker that runs workflows does; otherwise the
start throws `TimeoutCleanupNotSupportedError`, with the `taskQueue`, and
nothing is started. See [Timeout cleanup](../features/timeouts.md#timeout-cleanup).

### Redrive and repair {#redrive-and-repair}

`handle.redrive({ requestId })` continues a failed run in a new run that reuses
the results of the steps before the failure, and `handle.repair()` recovers an
open run whose workflow task was lost or blocked. Redrive needs a handle on
the failed run, and the run must have started from a workflow defined with a
`revision`:

```ts title="redrive.ts"
import { defineActivity, defineWorkflow } from '@durable-workflow/sdk/workflow';

const charge = defineActivity<[orderId: string], string>('orders.charge');

export const checkout = defineWorkflow(
  'orders.checkout',
  async (ctx, orderId: string) => ctx.activity(charge, orderId),
  { revision: 'v2' },
);
```

A program of its own redrives or repairs a run:

```ts title="redrive-order.ts"
import { Client } from '@durable-workflow/sdk/client';

const client = new Client({ endpoint: 'http://localhost:8080', token: process.env.DW_OPERATOR_TOKEN });

const redriven = await client.handle('order-45', 'run-id-of-the-failed-run').redrive({ requestId: 'incident-42' });
console.log(redriven.runId, redriven.resumeStepSequence);

const repaired = await client.handle('order-46').repair();
console.log(repaired.outcome); // 'repair_dispatched' or 'repair_not_needed'
```

A revision is 1 to 128 ASCII letters, digits, dots, underscores or hyphens,
starting with a letter or digit. The worker registers it as the workflow
definition fingerprint `revision:v1:<revision>`, the fingerprint a Go worker
registers for the same revision. Native records the fingerprint on each run it
starts and compares it before a redrive. Keep the revision when the code
changes compatibly, such as a refactor or a rebuild, and change it when the
code would replay existing histories differently. A workflow defined without a
revision registers no fingerprint, and the Server refuses to redrive its runs
with `workflow_definition_unavailable_or_changed`.

The `RedriveReceipt` has `sourceRunId`, `runId`, `resumeStepSequence`,
`taskId` and a `handle` on the new run; redriving a run that was already
redriven returns its new run. `handle.repair()` repairs the run the handle
selects, or the current run when the handle has no run ID, and its
`RepairReceipt` has `runId`, `commandId`, `outcome` and the Server's
`definitionRouting`. Refusals are a `ServerError` with the Server's reason.
Neither request is retried. See
[Redrive a failed run](../failures-and-recovery.md#redrive) and
[Repair](../failures-and-recovery.md#repair).

## Signals {#signals}

A workflow declares the signals it accepts in `defineWorkflow`, then waits for
one with `ctx.waitForSignal()` or handles each one with `ctx.setSignalHandler()`.
The Server refuses a signal the worker did not declare.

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

Register `review` in the worker. A client is a program of its own:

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

`client.signalWithStart()` needs the Server's `signal_with_start` capability;
see [Workflow signals](../features/signals.md#signal-with-start).

Every signal carries a request key, random unless you pass your own with
`handle.signalWithOptions()`. Resend the same key after an uncertain outcome
and the Server admits the signal once and returns the original receipt with
`retained: true`. The same key with a different signal is refused with
`request_id_conflict`.

```ts title="signal-retry.ts"
import { Client } from '@durable-workflow/sdk/client';
import { defineSignal } from '@durable-workflow/sdk/workflow';

const approve = defineSignal<[approver: string]>('orders.approve');

const client = new Client({ endpoint: 'http://localhost:8080', token: process.env.DW_OPERATOR_TOKEN });
const receipt = await client.handle('review-42').signalWithOptions(approve, ['carol'], { requestId: 'approve-review-42' });
console.log(receipt.requestId, receipt.retained);
```

### Signal another workflow {#signal-external}

`ctx.signalExternalWorkflow(target, signal, ...args)` signals another workflow
in the namespace from workflow code. `target` is a workflow ID, or
`{ workflowId, runId }` to signal only that run.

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

The Server delivers the signal in the transaction that records it, keyed on the
sending run and the command's sequence, so the target admits it once. The
sender resumes on its next workflow task with an `ExternalSignalResult`. A
target that does not exist, has closed or refuses the signal is a result
(`delivered: false`, with `outcome` and `reason`), not an exception. Replay
returns the recorded result and never sends the signal again. The Server must
advertise `signal_external_workflow`. A signal can't be sent in a cancellation
scope, while the run cleans up after its cancellation or as a `ctx.all()` or
`ctx.race()` member, and two signals aren't awaited at once with
`Promise.all()`. The SDK refuses those shapes before it sends anything.

## Message streams {#message-streams}

A message stream is an ordered, deduplicated inbox on a workflow. A producer
appends with `handle.appendMessage(stream, messageId, ...args)`, and workflow
code reads with `ctx.messageStream(stream).receive(maxItems)` or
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

The client appends messages from its own program:

```ts title="append-message.ts"
import { Client } from '@durable-workflow/sdk/client';

const client = new Client({ endpoint: 'http://localhost:8080', token: process.env.DW_OPERATOR_TOKEN });
const receipt = await client.handle('ticket-9').appendMessage('chat-turns', 'turn-1', { text: 'Where is my order?' });
console.log(receipt.position, receipt.duplicate);
```

The Server gives each message the stream's next position and drops a repeated
message ID: appending the same ID with the same arguments returns the
original position with `duplicate: true` and delivers nothing, and with other
arguments is a `ServerError` with reason `message_identity_conflict`. A
receive returns each message once, in position order, across replay, a
replaced worker and continue-as-new. It is awaited on its own, not as a
member of `ctx.all()` or `ctx.race()`. Stream names are 1 to 128 and message
IDs 1 to 191 letters, digits, `.`, `_`, `:` or `-`, checked before sending,
and the arguments are always sent inline. See
[Message Streams](../features/message-streams.md).

## Workflow streams {#workflow-streams}

A workflow writes progress, log lines or a model's tokens to a named output
stream, and clients read it while the workflow runs:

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

The loop waits for the stream's first item, then for new ones, and ends when the
stream is closed or the workflow completes. If the workflow fails or is cancelled
first, the loop throws the error that `handle.result()` throws. A stream that the
writer ended with `ctx.failWorkflowStream()` throws a `WorkflowStreamFailedError`.
When a run continues as new and leaves the stream open, the loop goes on with the
next run's stream.

- **Go on after a restart:** offsets start at 0 in every run. Store `item.runId` and
  `item.offset` together with the item's effect. Then read on with
  `client.handle(workflowId, runId).workflowStream('progress').items({ from: offset + 1 })`.
- **Replay** doesn't write an item again.
- **Large items:** an item that the Server keeps in external storage has a
  `payloadReference` in place of its `payload`.

See [Workflow Streams](./workflow-streams.md) for delivery, limits and the other
SDKs.

## Queries {#queries}

A query handler reads workflow state and returns a value synchronously. A query
task replays the run's history in a fresh run and calls the handler, so a
handler must not change state.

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

The client asks from its own program:

```ts title="query-cart.ts"
import { Client } from '@durable-workflow/sdk/client';
import { itemCount } from './queries.ts';

const client = new Client({ endpoint: 'http://localhost:8080', token: process.env.DW_OPERATOR_TOKEN });
const handle = client.handle<string[]>('cart-7');
console.log(await handle.query(itemCount));
```

A query with no handler fails with `WorkflowQueryFailedError` and reason
`rejected_unknown_query`.

## Updates {#updates}

An update changes workflow state and returns a result to the caller. Declare it
in `defineWorkflow`, set a handler with `ctx.setUpdateHandler()`, and call it
with `handle.update(reference, args)`.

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

The client sends updates from its own program:

```ts title="update-order.ts"
import { Client } from '@durable-workflow/sdk/client';
import { addItem, close, order } from './updates.ts';

const client = new Client({ endpoint: 'http://localhost:8080', token: process.env.DW_OPERATOR_TOKEN });
const handle = await client.start(order, { workflowId: 'order-44', taskQueue: 'orders', args: ['order-44'] });
console.log(await handle.update(addItem, ['sku-1', 2], { requestId: 'add-sku-1' })); // 1
await handle.update(close, []);
```

`handle.update()` sends a `requestId` (random unless you pass one); resending
the same key returns the original outcome. A failed or rejected update throws
`WorkflowUpdateFailedError`.

A `validator` runs before the Server accepts the update when the workflow lists
the update in `updateValidators` and the Server advertises synchronous update
validation. A validator that throws rejects the update before the Server
accepts it.

An update handler can't await an activity, timer, child workflow or other
durable call. It must settle before the workflow task ends, and one that waits
on a durable call is refused with `update_handler_not_settled`. Change state in
the handler and let the workflow's main code do the durable work, as the
example above does with `ctx.condition()`.

## Timers and conditions {#timers}

- `ctx.sleep(seconds)` starts a durable timer of a whole number of seconds.
- `ctx.condition(key, predicate, { timeout })` waits until `predicate()`
  holds. Signal handlers and updates wake it. It resolves `true`, or `false`
  when the optional timeout (whole seconds) fires first. The `key`, not the
  predicate's source, identifies the wait in history; pass a different
  `revision` when the predicate's meaning changes.
- `ctx.waitForSignal(reference, { timeout })` resolves with the signal's
  arguments, or `null` on timeout.

### Workflow time {#workflow-time}

`ctx.now()` returns a `Date` that is the same on every replay, so workflow code can
compare it with a deadline:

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

It starts with the time the run started. It then moves on with each result the
workflow receives: an activity's, a timer's, a child workflow's, a service
operation's or a timeout's. After `ctx.waitForSignal()` it is the time the signal
arrived, unless the workflow had already received a result with a later time. After a
group it is the time of the member that finished last, and after a race the time the race
was decided.

- A condition that became true, a signal's handler, a side effect and a local activity
  don't move it. To record the time after one of them, use
  `await ctx.sideEffect(() => Date.now())`.

## Child workflows {#child-workflows}

`ctx.child(workflow, options)` starts a child workflow and resolves with its
result. It rejects with `ChildWorkflowFailure` when the child fails, is
cancelled or is terminated. The workflow may be a definition or a wire name
string, so the child can run in a worker written in any language.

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

Child options are `args`, `workflowId`, `taskQueue`, `parentClosePolicy`,
`cancellationPolicy`, `executionTimeoutSeconds`, `runTimeoutSeconds`,
`retryPolicy` and `timeoutCleanupSeconds` (see
[Timeout cleanup](#timeout-cleanup)). The Server refuses a child workflow ID
that another workflow in the namespace has already used
(`child_workflow_id_unavailable`). Derive it from something unique to the
run, or leave it out and the Server assigns one.

`retryPolicy` takes `maxAttempts`, `backoffSeconds` and
`nonRetryableErrorTypes`, checked as an activity's retry policy is. After each
retryable failure the Server starts a new run of the same child workflow ID,
and the parent sees only the last run's result or failure. A new child with a
policy needs the Server's `child_workflow_retry_policy` capability, and the
SDK refuses it before sending anything without one.

### Service operations {#service-operations}

A workflow calls an operation that another namespace publishes, and gets its
result:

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

`ctx.startServiceOperation()` returns the call's ID once the call is admitted,
and doesn't wait for the result. `duplicatePolicy` says what happens when the
workflow that the operation starts is running already: `'fail'`, the default, or
`'use-existing'` to wait for that run. See
[Cross-namespace service calls](./service-operations.md) for how to publish an
operation.

### Continue-as-new {#continue-as-new}

`ctx.continueAsNew(args, { workflowType, taskQueue, targetBuild })` closes the
run and starts a fresh one with the same workflow ID. The client's
`handle.result()` follows the chain to the last run. `targetBuild: 'promoted'`
starts the next run on the task queue's promoted build, and `'inherited'`, the
Server's default, keeps this run's build. When the queue has no promoted
build, the worker fails the workflow task with `promoted_build_unavailable`,
and the Server retries it later. See
[Continue on a promoted build](../features/continue-as-new.md#continue-on-a-promoted-build).

`ctx.historyBudget()` reads the Server's event count, size, fan-out and
pressure for the run and records the reading as a side effect, so a loop that
continues on the Server's recommendation decides the same way on replay:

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

Each call records one reading. See
[History budget](../features/continue-as-new.md#history-budget).

## Parallel groups and selection {#parallel-groups}

The combinators group durable calls so that their order in history never
depends on timing:

| Call | Result |
| --- | --- |
| `ctx.all(members)` | The values in member order. Rejects with the first failure history records. `{ onFailure: 'cancel_remaining' }` cancels the open members on a failure. |
| `ctx.allSettled(members)` | `PromiseSettledResult` values in member order. |
| `ctx.race({ a, b })` | The first member to settle, as `{ key, value }`. Its failure rejects the race. |
| `ctx.any({ a, b })` | The first member to succeed. Rejects with an `AggregateError` when every member fails. |

A member is a durable call made in the same scope, or a branch `(m) => ...`
that may await non-durable helpers first and then makes exactly one durable
call through `m`.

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

A selection holds two members, and the pair must be one the Server lists in its
`selection_member_pairs` capability. `cancelLosers()` cancels an open losing
activity or timer. A member branch that makes a second durable call is refused
with `group_member_extra_call`, because the Server admits a group's calls
together. For more than one step per member, make each member a child workflow,
or run the steps after the combinator settles.

If a member is already decided when the race begins, it wins at once and the
race starts nothing. That's a signal that has arrived, or a condition that is
true. So a payment that races with a cancellation doesn't start if the
cancellation is already there. If both are decided, the first member wins.

You can still await the member that lost. A member that never started starts at
that point, and `waitForSignal()` or `condition()` begins a new wait.

## Cancellation {#cancellation}

`handle.cancel()` closes the run as cancelled at once. `handle.requestCancellation()`
asks the workflow to cancel cooperatively: the call the workflow is awaiting
rejects with `CancelledError`, `ctx.signal` aborts, and the workflow can clean
up before it closes as cancelled.

`ctx.cancellationScope(body)` opens a scope whose calls you can cancel
together with `scope.cancel(reason)`. `{ shieldParent: true }` keeps a
cancellation of the enclosing scope from reaching it.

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

Cooperative cancellation and scopes need the Server's `cancellation_scopes`
capability. A scope can't open after a signal or condition wait or a local
activity in the same task, and a child workflow inside a group can't belong to a
scope. See [Cancellation](../features/cancel-and-terminate.md).

If the run is cancelled while the workflow waits in a cancellation scope, a
plain cleanup call after the scope never starts.
`ctx.cancellationShield(body)` holds the run's cancellation back while `body`
runs. Use it to clean up after a scope; see
[Clean up around a scope](../features/cancel-and-terminate.md#cleanup-around-scope). Since
TypeScript SDK 0.5.1 it also protects a scope that you open inside it.

## Sagas {#sagas}

`ctx.saga()` returns a `Saga`. Register a compensation after each forward step
succeeds, with `addCompensation(activity, ...args)` or
`addCompensation(name, fn)`, where `fn` receives the workflow context and makes
its own durable calls. `saga.run(forward)` runs `forward` with the saga and,
when it throws, compensates and rethrows; `saga.compensate(failure)` does the
same for a failure you caught yourself.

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

Compensations run in reverse registration order, one at a time, in the root
scope with the run's cancellation held back, so a cancelled run or scope still
compensates. The first compensation that fails stops the rest with a
`SagaCompensationFailed`, which holds the `initiatingFailure`, the
`compensationFailure`, and the compensation's name, activity type and
registration order. The saga lives in workflow memory and records nothing of
its own; replay rebuilds it. See [Sagas](../features/sagas.md).

## Workflow identity and logging {#identity-and-logging}

`ctx.workflowId` and `ctx.runId` read the run's identity. Both are the same on
every replay, and a run started by continue-as-new keeps the workflow ID and
has its own run ID. `ctx.logger` has `debug`, `info`, `warn` and `error`
methods:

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

The logger writes to the worker's `logger` option and adds `workflowId`,
`runId` and `workflowType` to each record. It drops records while the run
replays history, so each line is written once rather than on every workflow
task. Query handlers and update validators read the identity but log nothing.
A workflow task that fails and is retried runs its new code again, so it can
repeat those lines. Offline, `replay()` takes `workflowId`, `runId` and
`logger` options, and otherwise reads the identity from the history's
`WorkflowStarted` event.

## Side effects, versioning and metadata {#versioning}

- `ctx.sideEffect(fn)` records `fn()`'s value once; replay returns the recorded
  value without calling `fn`. Return a value the codec round-trips unchanged.
- `ctx.patched(changeId)` returns `true` for runs that reach the change point
  on code that has the patch, and `false` for runs recorded before it.
  `ctx.getVersion(changeId, min, max)` is the ranged form, and returns
  `DEFAULT_VERSION` (`-1`) for runs recorded without a marker. See
  [Versioning](../features/versioning.md).
- `ctx.deprecatePatch(changeId)` replaces `ctx.patched(changeId)` at the same
  place once no open run takes the legacy branch and you delete it. A new run
  records the same marker, and runs that recorded it still replay. It returns
  no decision.
- `ctx.scheduleOrigin()` returns the schedule fire that started the run
  (`scheduleId`, `occurrenceTime` and `triggerNumber`), read from its recorded
  `ScheduleTriggered` event, or `null` when no schedule started it. See
  [Read the occurrence in workflow code](../features/schedules.md#reading-the-occurrence).
- `ctx.upsertMemo(entries)` and `ctx.upsertSearchAttributes(attributes, types)`
  change the run's memo and typed search attributes.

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

Once no open run takes the legacy branch, delete it and keep the change point:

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

To let an operator turn a patch on after every worker has it, list its change
ID in the worker's `supportedPatchIds`. `ctx.patched()` then follows the
rollout described in [Staged patches](../features/versioning.md#staged-patches). A staged change ID
can't be used with `ctx.getVersion()`.

## Payloads {#payloads}

Every payload is a base64 Avro single-object frame of the shared
`durable_workflow.protocol.Value` schema, so values round-trip with the other
SDKs. The codec has no dependencies:

```ts title="payloads.ts"
import { avroDouble, decodePayload, encodePayload } from '@durable-workflow/sdk';

const blob = encodePayload({ id: 42, ratio: avroDouble(7), tags: ['a'] });
console.log(decodePayload(blob)); // { id: 42, ratio: 7, tags: ['a'] }
console.log(decodePayload(blob, { longs: 'bigint' })); // { id: 42n, ratio: 7, tags: ['a'] }
```

- A safe integer `number` or a signed 64-bit `bigint` encodes as a long, and
  other finite numbers and `avroDouble(n)` as a double.
- A long decodes to a `number`. One outside ±(2^53−1) is refused with
  `unsafe_integer` unless the worker or client decodes with
  `longs: 'bigint'`.
- Class instances (`Date` included), functions, symbols, `undefined` inside a
  value, cycles, sparse arrays, `NaN` and `±Infinity` are refused with a
  `CodecError`. Send a date as an ISO 8601 string.
- Decoding stops past 1,048,576 values or 1,024 levels of nesting.

With `externalPayloads: { offload: true }` on the client or worker, payloads
larger than the namespace storage policy's threshold are uploaded and sent as
references; see [External payload storage](../features/external-payload-storage.md).
Offloading is off by default, and the SDK always fetches and verifies
references it receives. `avroJson: true` sends Avro JSON on the routes where
the Server advertises it; see [Avro JSON workers](./avro-json-workers.md).

## Errors {#errors}

| Error | Where | Meaning |
| --- | --- | --- |
| `ApplicationFailure` | Activities and workflows | A failure with a portable `type`, `nonRetryable` flag and `details`. |
| `ActivityFailure` | Workflow code | An activity failed after its retries. `failureType`, `nonRetryable`, `details`, `timeoutKind` and [`causes`](#failure-causes) describe it. |
| `ServiceOperationFailure` | Workflow code | A [service operation](#service-operations) failed, was refused or was cancelled. `failureType`, `outcome` and `closedReason` describe it. |
| `ChildWorkflowFailure` | Workflow code | A child workflow failed, was cancelled or was terminated. |
| `CancelledError` | Workflow code | A scope or the run was cancelled at the awaited call. `cancellationCause` is `'timeout'` when the run's [timeout cleanup](#timeout-cleanup) started. |
| `SagaCompensationFailed` | Workflow code | A [saga](#sagas) compensation failed. |
| `ActivityHeartbeatResumeUnavailable` | Activities | The attempt's claim carries no heartbeat checkpoint information. |
| `WorkflowFailedError` | Client | The run failed. |
| `WorkflowClosedError` | Client | The run was cancelled, terminated or timed out. |
| `WorkflowQueryFailedError` | Client | The query had no handler or its handler threw. |
| `WorkflowUpdateFailedError` | Client | The update failed or was rejected. |
| `WorkflowStreamFailedError` | Client | The writer ended the [stream](#workflow-streams) that the client reads with an error. `reason` is the writer's. |
| `ActivityOutcomesLostError` | `worker.run()` | The worker stopped while the Server didn't answer, and the outcome of a finished activity is lost. `activities` names each one. |
| `UnsupportedWorkflowPatchError` | `replay()` | The history records a [staged patch](../features/versioning.md#staged-patches) that `stagedPatchIds` doesn't list. |
| `TimeoutCleanupNotSupportedError` | Client | No live worker on the task queue advertises timeout cleanup, so the start was refused. |
| `ServerError`, `TransportError` | Client and worker | The Server refused a request, or it could not be sent or read. |

A workflow that throws fails its run. A shape the protocol cannot express, such
as an ungrouped concurrent await, fails the workflow task with a typed refusal
instead. The run stays open. Deploy fixed code, then
[repair the run](../features/versioning.md#blocked-run).

## If something doesn't work {#troubleshooting}

| What you see | What to do |
| --- | --- |
| `Cannot use import statement outside a module` | Run `npm pkg set type=module`. |
| `HTTP 401 (unauthorized)` | Set the token that the Server was started with. |
| `no answer from http://...` | The Server isn't running at that address, the `endpoint`. |
| `HTTP 409 (instance_already_started)` | Start each workflow with a new `workflowId`. |
| `workflow "..." waits: no worker ...` | The names in the message don't match: the `taskQueue`, or the workflow's or activity's name. |
| The client waits, and the worker prints `workflow task failed` | Fix what the message names and restart the worker. The run goes on by itself. |
| `workflow task failed` with `NondeterminismError` | You changed the code of a workflow that has open runs. Keep the old steps for them with [`ctx.patched()`](../features/versioning.md), restart the worker, and [repair the run](../features/versioning.md#blocked-run). |
| The worker prints `activity attempt failed` | `next` in the message says whether another attempt follows. The activity's `retryPolicy` sets how many it has. |

## Test workflows in process {#in-process-tests}

`WorkflowTestEnvironment` runs a workflow in your test, without a Server or a
worker. Waits take no time, because its clock skips to the next timer:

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

- `mockActivity()` replaces an activity. Pass real implementations in `activities`.
  Retries and timeouts follow the activity's options, and `{ takesSeconds: 40 }`
  lets a mock take 40 seconds on the environment's clock.
- Child workflows listed in `workflows` run too. `mockChildWorkflow()` and
  `mockServiceOperation()` replace them with a function.
- The handle sends signals, queries, updates and cancellations. `env.sleep(3600)`
  moves the clock on by an hour.
- Code that isn't deterministic fails the test, and so does a run that waits for
  something nobody sends.

The environment has no worker sessions, message streams, workflow streams or staged
patches, and doesn't apply heartbeat timeouts. Test those against a
[development Server](/docs/testing/#test-against-a-development-server).

## Replay tests {#replay}

`replay(definition, history)` from `@durable-workflow/sdk/testing` runs a
workflow definition against the recorded history of a run, with no Server and no
worker, and returns the steps the code would send. Do this before you deploy a
workflow change. An `outcome` of `nondeterminism` means that the changed code no
longer matches the run, and names the sequence and the recorded event. A step
with [other arguments](../features/versioning.md#test) than the recorded ones
doesn't match either, for example after you renamed an input field.

The history is one of these:

- The parsed file that `dw workflow:history-export` writes. It holds everything
  that `replay()` needs. [Replay with each SDK](/docs/testing/#service-sdk-replay)
  has an example.
- The events from `await client.handle('order-7').history()`. They hold the input
  of a run that a client started. For a child workflow, a scheduled run or a run
  after continue-as-new, pass it as the option `input`, for example
  `{ input: ['order-7', 1999] }`. If the workflow reads `ctx.now()` before its
  first result, also pass `startedAt` from the run's description.

If you encrypt payloads, pass your decoder as `decodePayload`. With the worker
option `longs: 'bigint'`, pass
`(payload) => fromEnvelope(payload, { longs: 'bigint' })` there. A payload that
can't be decoded throws an error that says so.

For a run with [staged patches](../features/versioning.md#staged-patches), pass their IDs as
`stagedPatchIds`, and replay an export that you fetched with `?schema_version=3`
from the [export route](/docs/testing/#replay-before-deployment).

## What the SDK does not provide {#not-provided}

- Update handlers that await durable calls, and combinator member branches
  that make more than one durable call; see [Updates](#updates) and
  [Parallel groups and selection](#parallel-groups).
- Client-level redrive and repair calls by workflow ID; redrive and repair
  through a [handle](#redrive-and-repair) instead.
- A [version-usage](../features/versioning.md#check-version-usage) client
  method.

[What each SDK supports](/docs/capabilities/) compares each SDK's support.

## Further reading {#further-reading}

- [TypeScript SDK API reference](https://typescript.durable-workflow.com/)
- [Design notes](https://github.com/durable-workflow/sdk-typescript/tree/main/docs/design)
  for the authoring model, worker, client, payloads and packaging
- [Activity options across SDKs](../defining-workflows/activities.md#options)
- [Self-hosted Server](./server.md)
