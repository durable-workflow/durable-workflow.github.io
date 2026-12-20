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

## Install {#install}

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

Each part of the SDK has its own entry point:

| Import | For |
| --- | --- |
| `@durable-workflow/sdk/workflow` | Defining workflows, activities, signals, queries and updates, and writing workflow code against `WorkflowContext` |
| `@durable-workflow/sdk/worker` | Running a worker and implementing activities |
| `@durable-workflow/sdk/client` | Starting workflows and sending them signals, queries and updates |
| `@durable-workflow/sdk/testing` | Replaying a workflow against a recorded history, without a Server |
| `@durable-workflow/sdk` | All of the above, plus the payload codec and `ApplicationFailure` |

The SDK speaks worker protocol `1.20` and control plane version `2`, so it
needs a Server that advertises worker protocol `1.20` or newer. The
[Platform Conformance Suite](/docs/platform-conformance/) records the Server
each release is qualified against, and
[Version Compatibility](/docs/compatibility/) lists the supported versions.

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
  await ctx.sleep(60); // a durable timer, in whole seconds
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
- Don't read the system clock to make decisions. The TypeScript SDK has no
  replay-safe workflow clock; pass the time in as an argument, or record it
  once with `ctx.sideEffect()`.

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
process.once('SIGTERM', () => shutdown.abort());
await worker.run({ signal: shutdown.signal });
```

`worker.run()` registers the worker with its runtime (`typescript`), SDK
version, optional `buildId`, wire names and the signals, queries and updates
each workflow declares. It then polls until the signal aborts. On shutdown it
drains running work and deregisters. A worker that the Server answers with
`401`, `403` or `unsupported_protocol_version` stops, because retrying cannot
fix those.

Worker options include:

| Option | Default | Meaning |
| --- | --- | --- |
| `maxConcurrentWorkflowTasks` | `4` | Workflow tasks the worker runs at once. |
| `maxConcurrentActivityTasks` | `8` | Activity tasks the worker runs at once. |
| `stickyCacheSize` | `100` | Warm runs kept in this process between tasks. `0` keeps none. |
| `buildId` | | The build ID the worker registers, for [build-ID rollouts](./worker-build-id-rollout.md). |
| `longs` | `'number'` | `'bigint'` decodes every Avro long as a `bigint`. |
| `externalPayloads` | off | Offloads large payloads; see [Payloads](#payloads). |
| `logger` | | Receives the worker's `debug`, `info`, `warn` and `error` events, and workflow code's `ctx.logger` records. |

The worker keeps warm runs in a bounded process-local cache, but every task
carries the full history. It declares sticky execution and worker sessions
unsupported, so any worker on the queue can take a run's next task.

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

Throw `ApplicationFailure` to report a portable failure type, a non-retryable
flag and details. Other SDKs see the same type and message.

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

[Activity options across SDKs](./activity-options.md) compares these with the
other SDKs.

### Local activities {#local-activities}

`ctx.localActivity(reference, ...args)` runs a short activity inside the
workflow worker during the workflow task, without an activity task. It needs
the Server's `local_activities` capability. A local activity runs only in the
root scope and outside combinators, and takes no `taskQueue` or
`scheduleToStartTimeout`. Each retry waits out its backoff while holding the
workflow task, and a lost worker runs the activity again from attempt 1, so
keep local activities short and idempotent. Use `ctx.activity()` for long
retry schedules.

## Start a workflow with the client {#client}

`Client` is the control-plane client. It starts workflows and returns a
`WorkflowHandle` bound to the run.

```ts title="client.ts"
import { Client } from '@durable-workflow/sdk/client';
import { fulfil } from './workflows.ts';

const client = new Client({ endpoint: 'http://localhost:8080', token: process.env.DW_OPERATOR_TOKEN });

const handle = await client.start(fulfil, {
  workflowId: 'order-42',
  taskQueue: 'orders',
  args: ['order-42', 1999],
  executionTimeoutSeconds: 86_400,
});
const { receipt } = await handle.result();
console.log(receipt); // 'receipt-order-42-1999'

const description = await handle.describe();
console.log(description.status, description.runId);
```

`client.start()` also takes `runTimeoutSeconds`, `duplicatePolicy`,
`businessKey`, `memo` and `searchAttributes`. With `duplicatePolicy: 'fail'`,
the default, a second start of an open workflow ID is refused with a
`ServerError` whose `reason` is `instance_already_started`;
`'use-existing'` returns the open run instead. `handle.result()`
polls the run every 250 ms, follows continue-as-new to the current run, and
throws `WorkflowFailedError` or `WorkflowClosedError` when the run did not
complete. `client.handle(workflowId, runId?)` returns a handle for a run
another process started.

A handle also cancels and terminates the run, and reads its history with
`handle.history()`. `client.createSchedule()` creates a schedule and returns a
`ScheduleHandle` that describes, updates, pauses, resumes, triggers, backfills
and deletes it.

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

## Signals {#signals}

A workflow declares the signals it accepts in `defineWorkflow`, then waits for
one with `ctx.waitForSignal()` or handles each one with `ctx.setSignalHandler()`.
The Server refuses a signal the worker did not declare.

```ts title="signals.ts"
import { Client } from '@durable-workflow/sdk/client';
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
see [Workflow signals](./workflow-signals.md).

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

## Queries {#queries}

A query handler reads workflow state and returns a value synchronously. A query
task replays the run's history in a fresh run and calls the handler, so a
handler must not change state.

```ts title="queries.ts"
import { Client } from '@durable-workflow/sdk/client';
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
import { Client } from '@durable-workflow/sdk/client';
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
`cancellationPolicy`, `executionTimeoutSeconds` and `runTimeoutSeconds`. The
Server refuses a child workflow ID that another workflow in the namespace has
already used (`child_workflow_id_unavailable`). Derive it from something unique
to the run, or leave it out and the Server assigns one.

`ctx.continueAsNew(args, { workflowType, taskQueue })` closes the run and starts
a fresh one with the same workflow ID. The client's `handle.result()` follows
the chain to the last run.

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
scope. See [Service-mode cancellation](./cancellation.md).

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

The SDK has no `deprecatePatch()` and does not declare supported patch IDs,
which [staged patches](./staged-patches.md) need with worker protocol `1.24`.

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
| `ActivityFailure` | Workflow code | An activity failed after its retries. `failureType`, `nonRetryable`, `details` and `timeoutKind` describe it. |
| `ChildWorkflowFailure` | Workflow code | A child workflow failed, was cancelled or was terminated. |
| `CancelledError` | Workflow code | A scope or the run was cancelled at the awaited call. |
| `WorkflowFailedError` | Client | The run failed. |
| `WorkflowClosedError` | Client | The run was cancelled, terminated or timed out. |
| `WorkflowQueryFailedError` | Client | The query had no handler or its handler threw. |
| `WorkflowUpdateFailedError` | Client | The update failed or was rejected. |
| `ServerError`, `TransportError` | Client and worker | The Server refused a request, or it could not be sent or read. |

A workflow that throws fails its run. A shape the protocol cannot express, such
as an ungrouped concurrent await, fails the workflow task with a typed refusal
instead; the run stays open, and a fixed deployment resumes it.

## Replay tests {#replay}

`replay(definition, history, { input })` from `@durable-workflow/sdk/testing`
runs a workflow definition against recorded history events, with no Server and
no worker, and returns the steps the code would send. An `outcome` of
`nondeterminism` names the sequence and the recorded event the code no longer
matches. Run it against exported histories before you deploy a workflow
change.

## What the SDK does not provide {#not-provided}

- A replay-safe workflow clock. Pass times in, or record them with
  `ctx.sideEffect()`.
- Update handlers that await durable calls, and combinator member branches
  that make more than one durable call; see [Updates](#updates) and
  [Parallel groups and selection](#parallel-groups).
- Saga helpers,
  [message streams](../features/message-streams.md),
  [workflow streams](./workflow-streams.md),
  [service operations](./service-operations.md),
  [worker sessions](../features/worker-sessions.md),
  [sticky execution](../features/sticky-execution.md),
  [staged patches](./staged-patches.md) and schedule history.
- [Redrive and repair](../failures-and-recovery.md#redrive) calls, workflow
  definition fingerprints, activity failure cause chains and an in-process test
  runner with activity fakes.

The [Capability Index](/docs/capabilities/) compares each SDK's support.

## Further reading {#further-reading}

- [TypeScript SDK API reference](https://typescript.durable-workflow.com/)
- [Design notes](https://github.com/durable-workflow/sdk-typescript/tree/main/docs/design)
  for the authoring model, worker, client, payloads and packaging
- [Activity options across SDKs](./activity-options.md)
- [Self-hosted Server](./server.md)
