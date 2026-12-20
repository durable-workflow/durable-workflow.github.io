---
sidebar_position: 10
title: TypeScript SDK
description: ファーストパーティの TypeScript SDK をインストールし、リプレイされる async 関数としてワークフローを書き、Worker を実行して、クライアントからワークフローを開始します。
tags:
  - TypeScript
  - SDK
  - workers
  - polyglot
keywords:
  - TypeScript SDK
  - "@durable-workflow/sdk"
  - TypeScript Worker
  - Node.js ワークフロー
  - npm
---

# TypeScript SDK {#typescript-sdk}

`@durable-workflow/sdk` は、Durable Workflow Server 向けのファーストパーティの
TypeScript クライアントおよび Worker SDK です。ワークフローは通常の `async`
関数で、Worker が永続履歴からリプレイします。ワークフロー、アクティビティ、
シグナル、クエリ、更新には明示的なワイヤー名があり、ペイロードは共有の Avro
エンベロープを使うため、TypeScript の Worker は Go、PHP、Python、Rust の
Worker と入力や結果をやり取りできます。

パッケージは TypeScript 宣言付きのプレーンな ES モジュールです。ランタイム依存、
サンドボックス、ネイティブアドオン、デコレーターはありません。

- [npm のパッケージ](https://www.npmjs.com/package/@durable-workflow/sdk)
- [ソースリポジトリ](https://github.com/durable-workflow/sdk-typescript)
- [API リファレンス](https://typescript.durable-workflow.com/)（エントリポイントごとに生成）

## インストール {#install}

安定版リリースをインストールします。

```bash
%%artifact.typescriptNpmInstallCommand%%
```

SDK は Web API（`fetch`、`AbortSignal`、`TextDecoder`、Web Crypto）だけを使うため、
複数のランタイムで動作します。

| ランタイム | 動作するもの |
| --- | --- |
| Node.js 22.18 以降 | Worker とクライアント。Node.js 22.18 は既定で型を除去する最初の 22.x リリースなので、`node worker.ts` で TypeScript ファイルを直接実行できます。 |
| Bun と Deno | Worker とクライアント。 |
| Cloudflare Workers、Vercel Edge Functions、ブラウザー | クライアントとワークフローのエントリポイント。Node.js の組み込みモジュールなしでバンドルできます。 |

TypeScript プロジェクトでは、パッケージの `exports` マップを読む
`moduleResolution` の `nodenext`、`node16`、`bundler` のいずれかを設定する
必要があります。CommonJS のコードからはパッケージを `require()` できます。

SDK の各部分には独自のエントリポイントがあります。

| インポート | 用途 |
| --- | --- |
| `@durable-workflow/sdk/workflow` | ワークフロー、アクティビティ、シグナル、クエリ、更新の定義と、`WorkflowContext` を使ったワークフローコードの記述 |
| `@durable-workflow/sdk/worker` | Worker の実行とアクティビティの実装 |
| `@durable-workflow/sdk/client` | ワークフローの開始と、シグナル、クエリ、更新の送信 |
| `@durable-workflow/sdk/testing` | Server なしで、記録された履歴に対してワークフローをリプレイ |
| `@durable-workflow/sdk` | 上記すべてに加え、ペイロードコーデックと `ApplicationFailure` |

SDK は Worker プロトコル `1.20` とコントロールプレーンバージョン `2` を話すため、
Worker プロトコル `1.20` 以降を通知する Server が必要です。
[Platform Conformance Suite](/docs/platform-conformance/) には各リリースが
認定された Server が記録されており、
[バージョン互換性](/docs/compatibility/) にはサポート対象のバージョンが
記載されています。

SDK は環境変数を読みません。Server の URL、トークン、名前空間を `Worker` と
`Client` に渡してください。環境から読み込むアプリケーションは、
[すべての SDK で共通の名前](./sdk-environment.md) を使ってください。

## ワークフローとアクティビティを定義する {#define}

ワークフローは、`WorkflowContext` と引数を受け取る `async` 関数です。
アクティビティ参照はアクティビティとその引数・結果の型を名前付けし、
実装は Worker が提供します。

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

すべてのワークフロー、アクティビティ、シグナル、クエリ、更新は、1〜255 文字で
制御文字や前後の空白を含まないワイヤー名を取ります。SDK は `Function.name` を
読まないため、ミニファイアーやバンドラーがワイヤー名を変えることはありません。

ワークフローコードはサンドボックスなしで実行され、Worker はタスクごとに
履歴からリプレイします。決定性を保ってください。

- 外部システムはワークフローコードではなくアクティビティから呼び出します。
- `setTimeout` ではなく `ctx.sleep()` と `ctx.condition()` で待機します。
- 乱数や ID などの値は `ctx.sideEffect()` で記録します。
- 判断のためにシステム時計を読まないでください。TypeScript SDK にはリプレイ
  安全なワークフロー時計がありません。時刻は引数として渡すか、
  `ctx.sideEffect()` で一度だけ記録してください。

並行する永続呼び出しは、SDK のコンビネーター
（[`ctx.all()`、`ctx.race()` など](#parallel-groups)）だけで実行してください。
`Promise.all()` や `Promise.race()` で二つ以上の永続呼び出しを待つタスクは、
順序がタイミングに依存してしまうため、Worker が
`ungrouped_concurrent_await` で拒否します。

## Worker を実行する {#worker}

Worker は一つのタスクキューをポーリングし、登録したワークフローをリプレイし、
実装したアクティビティを実行します。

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

`worker.run()` は、ランタイム（`typescript`）、SDK バージョン、任意の
`buildId`、ワイヤー名、各ワークフローが宣言するシグナル、クエリ、更新とともに
Worker を登録します。その後、シグナルが中断されるまでポーリングします。
シャットダウン時には実行中の作業を処理し終えてから登録を解除します。
Server が `401`、`403`、`unsupported_protocol_version` を返した Worker は、
再試行しても解決しないため停止します。

主な Worker オプション:

| オプション | 既定値 | 意味 |
| --- | --- | --- |
| `maxConcurrentWorkflowTasks` | `4` | Worker が同時に実行するワークフロータスク数。 |
| `maxConcurrentActivityTasks` | `8` | Worker が同時に実行するアクティビティタスク数。 |
| `stickyCacheSize` | `100` | タスク間でこのプロセスに保持するウォームな実行の数。`0` は保持しません。 |
| `buildId` | | Worker が登録するビルド ID。[ビルド ID ロールアウト](./worker-build-id-rollout.md)用です。 |
| `longs` | `'number'` | `'bigint'` はすべての Avro long を `bigint` としてデコードします。 |
| `externalPayloads` | オフ | 大きなペイロードをオフロードします。[ペイロード](#payloads)を参照してください。 |
| `logger` | | Worker の `debug`、`info`、`warn`、`error` イベントと、ワークフローコードの `ctx.logger` のレコードを受け取ります。 |

Worker はウォームな実行を上限付きのプロセスローカルキャッシュに保持しますが、
各タスクは完全な履歴を運びます。スティッキー実行と Worker セッションは
非対応として宣言するため、キュー上のどの Worker でも実行の次のタスクを
処理できます。

## アクティビティ {#activities}

`implementActivity(reference, fn)` は実装をアクティビティ参照に結び付けます。
関数は `ActivityContext` とアクティビティの引数を受け取ります。

- `ctx.info` には、アクティビティの型、試行番号、タスクキュー、呼び出し元
  ワークフローの ID・実行 ID・型、下流呼び出し用の `idempotencyKey` が
  含まれます。
- `ctx.signal` は `AbortSignal` で、アクティビティのキャンセル、Worker の
  シャットダウン、リースの喪失、タイムアウトの際に中断されます。`fetch` などの
  キャンセル可能な呼び出しに渡してください。
- `ctx.heartbeat(progress)` は進捗（`message`、`current`、`total`、`unit`、
  `details`）を記録し、ハートビートタイムアウトが切れないようにします。

移植可能な失敗の型、再試行不可フラグ、詳細を報告するには
`ApplicationFailure` をスローします。他の SDK からも同じ型とメッセージが
見えます。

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

アクティビティオプションは整数の秒数です。参照に対しては
`defineActivity(name, options)` で、一回の呼び出しに対しては
`withActivityOptions(reference, options)` で設定します。

| オプション | Server フィールド |
| --- | --- |
| `taskQueue` | `queue` |
| `startToCloseTimeout` | `start_to_close_timeout` |
| `scheduleToStartTimeout` | `schedule_to_start_timeout` |
| `scheduleToCloseTimeout` | `schedule_to_close_timeout` |
| `heartbeatTimeout` | `heartbeat_timeout` |
| `retryPolicy` (`maxAttempts`, `backoffSeconds`, `nonRetryableErrorTypes`) | `retry_policy` |
| `cancellationPolicy` (`try_cancel`, `wait_cancellation_completed`, `abandon`) | `cancellation_policy` |

[SDK 間のアクティビティオプション](./activity-options.md)では、これらを他の
SDK と比較しています。

### ローカルアクティビティ {#local-activities}

`ctx.localActivity(reference, ...args)` は、短いアクティビティをワークフロー
タスク中にワークフロー Worker 内で実行し、アクティビティタスクを作りません。
Server の `local_activities` 機能が必要です。ローカルアクティビティはルート
スコープ内かつコンビネーターの外でのみ実行され、`taskQueue` や
`scheduleToStartTimeout` は取りません。各再試行はワークフロータスクを保持した
ままバックオフを待ち、Worker が失われると試行 1 からアクティビティを再実行する
ため、ローカルアクティビティは短く冪等性のあるものにしてください。長い再試行
スケジュールには `ctx.activity()` を使います。

## クライアントでワークフローを開始する {#client}

`Client` はコントロールプレーンのクライアントです。ワークフローを開始し、
実行に結び付いた `WorkflowHandle` を返します。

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

`client.start()` は `runTimeoutSeconds`、`duplicatePolicy`、`businessKey`、
`memo`、`searchAttributes` も受け取ります。既定の `duplicatePolicy: 'fail'` では、
開いているワークフロー ID を再度開始すると、`reason` が `instance_already_started`
の `ServerError` で拒否されます。`'use-existing'` は代わりに開いている実行を
返します。`handle.result()` は実行を 250 ms ごとにポーリングし、continue-as-new を
たどって現在の実行まで進み、実行が完了しなかった場合は `WorkflowFailedError`
または `WorkflowClosedError` をスローします。`client.handle(workflowId, runId?)`
は、別のプロセスが開始した実行のハンドルを返します。

ハンドルは実行のキャンセルと終了も行い、`handle.history()` で履歴を読みます。
`client.createSchedule()` はスケジュールを作成し、その説明、更新、一時停止、
再開、トリガー、バックフィル、削除を行う `ScheduleHandle` を返します。

### ワークフローの一覧 {#list-workflows}

`client.listWorkflows()` は名前空間の実行を新しい順に 1 ページ読み取り、
`client.workflows()` は非同期イテレーターとしてすべてのページをたどります。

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

`query` は実行のフィールドと登録済みの検索属性に対する
[可視性クエリ](./visibility-query-language.md)です。単純な語句は、代わりに
ワークフロー ID と業務キーに一致します。`status` は `running`、`completed`、
`failed`、`cancelled`、`terminated` のいずれかで、`pageSize` は 1〜200 です
（Server の既定は 50）。次のページを読むには、ページの `nextPageToken` を同じ
フィルターとともに渡します。各 `WorkflowSummary` には、ワークフロー ID と実行 ID、
型、業務キー、タスクキュー、状態、開始時刻と終了時刻、検索属性に加えて、
`raw` に Server のエントリー全体が含まれます。一覧は `fetch` だけを使うため、
Cloudflare Workers を含め、クライアントが動作する場所ならどこでも動作します。

## シグナル {#signals}

ワークフローは受け付けるシグナルを `defineWorkflow` で宣言し、
`ctx.waitForSignal()` で一つを待つか、`ctx.setSignalHandler()` で各シグナルを
処理します。Server は Worker が宣言していないシグナルを拒否します。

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

`client.signalWithStart()` には Server の `signal_with_start` 機能が必要です。
[ワークフローシグナル](./workflow-signals.md)を参照してください。

すべてのシグナルはリクエストキーを持ちます。`handle.signalWithOptions()` で独自の
キーを渡さなければランダムです。結果が不確かなときに同じキーを再送すると、
Server はシグナルを一度だけ受け付け、`retained: true` を付けて元の受領記録を
返します。同じキーで異なるシグナルを送ると `request_id_conflict` で拒否されます。

```ts title="signal-retry.ts"
import { Client } from '@durable-workflow/sdk/client';
import { defineSignal } from '@durable-workflow/sdk/workflow';

const approve = defineSignal<[approver: string]>('orders.approve');

const client = new Client({ endpoint: 'http://localhost:8080', token: process.env.DW_OPERATOR_TOKEN });
const receipt = await client.handle('review-42').signalWithOptions(approve, ['carol'], { requestId: 'approve-review-42' });
console.log(receipt.requestId, receipt.retained);
```

### 別のワークフローにシグナルを送る {#signal-external}

`ctx.signalExternalWorkflow(target, signal, ...args)` は、ワークフローコードから
名前空間内の別のワークフローにシグナルを送ります。`target` はワークフロー ID、
またはその実行だけにシグナルを送る場合は `{ workflowId, runId }` です。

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

Server はシグナルを記録するトランザクション内で、送信側の実行とコマンドの
シーケンスをキーとして配信するため、対象はそれを一度だけ受け付けます。送信側は
次のワークフロータスクで `ExternalSignalResult` を受け取って再開します。対象が
存在しない、終了している、またはシグナルを拒否する場合は、例外ではなく結果
（`outcome` と `reason` を伴う `delivered: false`）になります。リプレイは記録された
結果を返し、シグナルを再送することはありません。Server は
`signal_external_workflow` を通知している必要があります。キャンセルスコープ内、
キャンセル後に実行がクリーンアップしている間、または `ctx.all()` や `ctx.race()`
のメンバーとしてはシグナルを送れず、`Promise.all()` で二つのシグナルを同時に
await することもできません。SDK はこれらの形を、何かを送信する前に拒否します。

## クエリ {#queries}

クエリハンドラーはワークフローの状態を読み、値を同期的に返します。クエリタスクは
実行の履歴を別の実行でリプレイしてハンドラーを呼び出すため、ハンドラーは状態を
変更してはいけません。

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

ハンドラーのないクエリは、理由 `rejected_unknown_query` の
`WorkflowQueryFailedError` で失敗します。

## 更新 {#updates}

更新はワークフローの状態を変更し、呼び出し元に結果を返します。
`defineWorkflow` で宣言し、`ctx.setUpdateHandler()` でハンドラーを設定し、
`handle.update(reference, args)` で呼び出します。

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

`handle.update()` は `requestId` を送ります（指定しなければランダム）。同じ
キーを再送すると元の結果が返ります。失敗または拒否された更新は
`WorkflowUpdateFailedError` をスローします。

ワークフローが `updateValidators` に更新を列挙し、Server が同期的な更新検証を
通知している場合、`validator` は Server が更新を受理する前に実行されます。
スローするバリデーターは、Server が受理する前に更新を拒否します。

更新ハンドラーは、アクティビティ、タイマー、子ワークフローなどの永続呼び出しを
await できません。ワークフロータスクが終わる前に完了する必要があり、永続呼び出しを
待つハンドラーは `update_handler_not_settled` で拒否されます。上の例が
`ctx.condition()` で行っているように、ハンドラーでは状態を変更し、永続的な作業は
ワークフローのメインコードに任せてください。

## タイマーと条件 {#timers}

- `ctx.sleep(seconds)` は整数秒の永続タイマーを開始します。
- `ctx.condition(key, predicate, { timeout })` は `predicate()` が成り立つまで
  待機します。シグナルハンドラーと更新がこれを起こします。`true` で解決し、
  任意のタイムアウト（整数秒）が先に発火した場合は `false` で解決します。履歴上で
  待機を識別するのは述語のソースではなく `key` です。述語の意味が変わったら、
  別の `revision` を渡してください。
- `ctx.waitForSignal(reference, { timeout })` はシグナルの引数で解決し、
  タイムアウト時は `null` で解決します。

## 子ワークフロー {#child-workflows}

`ctx.child(workflow, options)` は子ワークフローを開始し、その結果で解決します。
子が失敗、キャンセル、終了した場合は `ChildWorkflowFailure` で拒否されます。
ワークフローには定義またはワイヤー名の文字列を指定できるため、子はどの言語で
書かれた Worker でも実行できます。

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

子のオプションは `args`、`workflowId`、`taskQueue`、`parentClosePolicy`、
`cancellationPolicy`、`executionTimeoutSeconds`、`runTimeoutSeconds` です。
Server は、名前空間内の別のワークフローがすでに使った子ワークフロー ID を
拒否します（`child_workflow_id_unavailable`）。実行に固有のものから ID を
導出するか、省略して Server に割り当てさせてください。

`ctx.continueAsNew(args, { workflowType, taskQueue })` は実行を閉じ、同じ
ワークフロー ID で別の実行を開始します。クライアントの `handle.result()` は
チェーンを最後の実行までたどります。

## 並列グループと選択 {#parallel-groups}

コンビネーターは永続呼び出しをグループ化し、履歴上の順序がタイミングに依存
しないようにします。

| 呼び出し | 結果 |
| --- | --- |
| `ctx.all(members)` | メンバー順の値。履歴が記録した最初の失敗で拒否されます。`{ onFailure: 'cancel_remaining' }` は失敗時に開いているメンバーをキャンセルします。 |
| `ctx.allSettled(members)` | メンバー順の `PromiseSettledResult` 値。 |
| `ctx.race({ a, b })` | 最初に確定したメンバーを `{ key, value }` として返します。その失敗はレースを拒否します。 |
| `ctx.any({ a, b })` | 最初に成功したメンバー。すべてのメンバーが失敗すると `AggregateError` で拒否されます。 |

メンバーは、同じスコープで行われた永続呼び出しか、先に永続的でないヘルパーを
await してから `m` を通して永続呼び出しをちょうど一つ行うブランチ `(m) => ...`
です。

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

選択は二つのメンバーを持ち、その組み合わせは Server が
`selection_member_pairs` 機能で列挙するものでなければなりません。
`cancelLosers()` は開いている負けたアクティビティまたはタイマーをキャンセル
します。Server はグループの呼び出しをまとめて受け付けるため、二つ目の永続
呼び出しを行うメンバーブランチは `group_member_extra_call` で拒否されます。
メンバーごとに複数のステップが必要な場合は、各メンバーを子ワークフローにするか、
コンビネーターの確定後にステップを実行してください。

## キャンセル {#cancellation}

`handle.cancel()` は実行をただちにキャンセル済みとして閉じます。
`handle.requestCancellation()` はワークフローに協調的なキャンセルを求めます。
ワークフローが await している呼び出しが `CancelledError` で拒否され、
`ctx.signal` が中断され、ワークフローはキャンセル済みとして閉じる前に
後始末ができます。

`ctx.cancellationScope(body)` はスコープを開き、その呼び出しを
`scope.cancel(reason)` でまとめてキャンセルできます。
`{ shieldParent: true }` は、外側のスコープのキャンセルがこのスコープに
届かないようにします。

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

協調的なキャンセルとスコープには Server の `cancellation_scopes` 機能が
必要です。同じタスク内でシグナル待機、条件待機、ローカルアクティビティの後に
スコープを開くことはできず、グループ内の子ワークフローはスコープに属せません。
[サービスモードのキャンセル](./cancellation.md)を参照してください。

## ワークフローの ID とログ {#identity-and-logging}

`ctx.workflowId` と `ctx.runId` は実行の ID を読み取ります。どちらもリプレイの
たびに同じで、continue-as-new で開始した実行はワークフロー ID を引き継ぎ、独自の
実行 ID を持ちます。`ctx.logger` には `debug`、`info`、`warn`、`error` メソッドが
あります。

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

ロガーは Worker の `logger` オプションに書き込み、各レコードに `workflowId`、
`runId`、`workflowType` を追加します。実行が履歴をリプレイしている間はレコードを
破棄するため、各行はワークフロータスクごとではなく一度だけ書き込まれます。
クエリハンドラーと更新バリデーターは ID を読み取りますが、ログは出力しません。
失敗して再試行されたワークフロータスクは新しいコードを再び実行するため、それらの
行を繰り返すことがあります。オフラインでは、`replay()` が `workflowId`、`runId`、
`logger` オプションを受け取り、指定しない場合は履歴の `WorkflowStarted` イベントから
ID を読み取ります。

## 副作用、バージョン管理、メタデータ {#versioning}

- `ctx.sideEffect(fn)` は `fn()` の値を一度だけ記録します。リプレイは `fn` を
  呼ばずに記録済みの値を返します。コーデックで変化なく往復できる値を返して
  ください。
- `ctx.patched(changeId)` は、パッチを含むコードで変更点に到達した実行には
  `true` を、それ以前に記録された実行には `false` を返します。
  `ctx.getVersion(changeId, min, max)` は範囲を指定する形式で、マーカーなしで
  記録された実行には `DEFAULT_VERSION`（`-1`）を返します。
  [バージョン管理](../features/versioning.md)を参照してください。
- `ctx.upsertMemo(entries)` と `ctx.upsertSearchAttributes(attributes, types)` は、
  実行のメモと型付き検索属性を変更します。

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

SDK には `deprecatePatch()` がなく、サポートするパッチ ID も宣言しません。
これらは Worker プロトコル `1.24` とともに
[段階的パッチ](./staged-patches.md)が必要とするものです。

## ペイロード {#payloads}

すべてのペイロードは共有の `durable_workflow.protocol.Value` スキーマによる
base64 の Avro single-object フレームなので、値は他の SDK と往復できます。
コーデックには依存関係がありません。

```ts title="payloads.ts"
import { avroDouble, decodePayload, encodePayload } from '@durable-workflow/sdk';

const blob = encodePayload({ id: 42, ratio: avroDouble(7), tags: ['a'] });
console.log(decodePayload(blob)); // { id: 42, ratio: 7, tags: ['a'] }
console.log(decodePayload(blob, { longs: 'bigint' })); // { id: 42n, ratio: 7, tags: ['a'] }
```

- 安全な整数の `number` または符号付き 64 ビットの `bigint` は long として
  エンコードされ、その他の有限数と `avroDouble(n)` は double として
  エンコードされます。
- long は `number` にデコードされます。±(2^53−1) の範囲外の値は、Worker または
  クライアントが `longs: 'bigint'` でデコードしない限り `unsafe_integer` で
  拒否されます。
- クラスインスタンス（`Date` を含む）、関数、シンボル、値の内部の `undefined`、
  循環、疎配列、`NaN`、`±Infinity` は `CodecError` で拒否されます。日付は
  ISO 8601 文字列として送ってください。
- デコードは 1,048,576 個の値または 1,024 段階のネストを超えると停止します。

クライアントまたは Worker で `externalPayloads: { offload: true }` を指定すると、
名前空間のストレージポリシーのしきい値より大きいペイロードはアップロードされ、
参照として送られます。[外部ペイロードストレージ](../features/external-payload-storage.md)
を参照してください。オフロードは既定でオフで、SDK は受け取った参照を常に取得して
検証します。`avroJson: true` は、Server が通知するルートで Avro JSON を送ります。
[Avro JSON Worker](./avro-json-workers.md)を参照してください。

## エラー {#errors}

| エラー | 発生場所 | 意味 |
| --- | --- | --- |
| `ApplicationFailure` | アクティビティとワークフロー | 移植可能な `type`、`nonRetryable` フラグ、`details` を持つ失敗。 |
| `ActivityFailure` | ワークフローコード | アクティビティが再試行の後に失敗しました。`failureType`、`nonRetryable`、`details`、`timeoutKind` が内容を示します。 |
| `ChildWorkflowFailure` | ワークフローコード | 子ワークフローが失敗、キャンセル、または終了しました。 |
| `CancelledError` | ワークフローコード | await している呼び出しでスコープまたは実行がキャンセルされました。 |
| `WorkflowFailedError` | クライアント | 実行が失敗しました。 |
| `WorkflowClosedError` | クライアント | 実行がキャンセル、終了、またはタイムアウトしました。 |
| `WorkflowQueryFailedError` | クライアント | クエリにハンドラーがないか、ハンドラーがスローしました。 |
| `WorkflowUpdateFailedError` | クライアント | 更新が失敗したか拒否されました。 |
| `ServerError`、`TransportError` | クライアントと Worker | Server がリクエストを拒否したか、リクエストを送信または読み取れませんでした。 |

スローしたワークフローはその実行を失敗させます。グループ化されていない並行
await のように、プロトコルで表現できない形はワークフロータスクを型付きの拒否で
失敗させます。実行は開いたままで、修正したデプロイが実行を再開します。

## リプレイテスト {#replay}

`@durable-workflow/sdk/testing` の `replay(definition, history, { input })` は、
Server も Worker もなしで、記録された履歴イベントに対してワークフロー定義を
実行し、コードが送るステップを返します。`outcome` が `nondeterminism` の場合は、
コードがもはや一致しないシーケンスと記録済みイベントが示されます。ワークフローの
変更をデプロイする前に、エクスポートした履歴に対して実行してください。

## SDK が提供しないもの {#not-provided}

- リプレイ安全なワークフロー時計。時刻は引数として渡すか、`ctx.sideEffect()`
  で記録してください。
- 永続呼び出しを await する更新ハンドラーと、複数の永続呼び出しを行う
  コンビネーターのメンバーブランチ。[更新](#updates)と
  [並列グループと選択](#parallel-groups)を参照してください。
- Saga ヘルパー、
  [メッセージストリーム](../features/message-streams.md)、
  [ワークフローストリーム](./workflow-streams.md)、
  [サービス操作](./service-operations.md)、
  [Worker セッション](../features/worker-sessions.md)、
  [スティッキー実行](../features/sticky-execution.md)、
  [段階的パッチ](./staged-patches.md)、スケジュール履歴。
- [redrive と修復](../failures-and-recovery.md#redrive)の呼び出し、ワークフロー
  定義のフィンガープリント、アクティビティの失敗の原因チェーン、アクティビティの
  フェイクを使うプロセス内のテスト実行環境。

[機能インデックス](/docs/capabilities/)では各 SDK の対応状況を比較しています。

## 関連資料 {#further-reading}

- [TypeScript SDK API リファレンス](https://typescript.durable-workflow.com/)
- オーサリングモデル、Worker、クライアント、ペイロード、パッケージングに関する
  [設計ノート](https://github.com/durable-workflow/sdk-typescript/tree/main/docs/design)
- [SDK 間のアクティビティオプション](./activity-options.md)
- [セルフホスト Server](./server.md)
