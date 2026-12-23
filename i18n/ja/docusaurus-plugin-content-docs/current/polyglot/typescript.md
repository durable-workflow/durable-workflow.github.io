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

Durable Workflow が初めてなら、先に[クイックスタート](/docs/quickstart/#choose-one-language)を試して
ください。Server を起動し、完全な TypeScript プログラムを数分で実行できます。続く
[2 つ目のワークフロー](/docs/second-workflow/)では、リトライ、シグナル、Worker の再起動、コードの変更を加えます。

## Sample App を試す {#try-the-sample-app}

Sample App の [`typescript-fastify`](https://github.com/durable-workflow/sample-app/tree/main/apps/typescript-fastify) アプリは、TypeScript SDK を使ってワークフローを実行する [Fastify](https://fastify.dev) アプリです。Sample App をクローンするか、[GitHub Codespaces で開き](https://codespaces.new/durable-workflow/sample-app?quickstart=1&ref=main)、次を実行します。

<!-- docs-example id="sdk.typescript.sample-app-typescript-fastify" -->
```bash
scripts/dev typescript-fastify
```

このコマンドはローカルの Server と Waterline を起動し、続いてアプリとその Worker を起動します。アプリの README に最初に読むべきファイルが載っており、`scripts/dev test typescript-fastify` は共通の注文承認シナリオをアプリに対して実行します。

## インストール {#install}

空のディレクトリで、まずプロジェクトを作成します。`type=module` を設定すると、
Node.js はファイルを ES モジュールとして読み込みます。

```bash
npm init -y
npm pkg set type=module
```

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

Node.js は `tsconfig.json` がなくても TypeScript ファイルを実行します。エディターと
`npx tsc` による型チェックのために、2 つのパッケージをインストールし、次のファイルを
保存します。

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

JavaScript を出力するビルドがあるプロジェクトでは、`noEmit` を `outDir` に、
`allowImportingTsExtensions` を `"rewriteRelativeImportExtensions": true` に置き換えてください。

SDK の各部分には独自のエントリポイントがあります。

| インポート | 用途 |
| --- | --- |
| `@durable-workflow/sdk/workflow` | ワークフロー、アクティビティ、シグナル、クエリ、更新の定義と、`WorkflowContext` を使ったワークフローコードの記述 |
| `@durable-workflow/sdk/worker` | Worker の実行とアクティビティの実装 |
| `@durable-workflow/sdk/client` | ワークフローの開始と、シグナル、クエリ、更新の送信 |
| `@durable-workflow/sdk/testing` | Server なしでワークフローをテストし、記録された履歴をリプレイ |
| `@durable-workflow/sdk` | 上記すべてに加え、ペイロードコーデックと `ApplicationFailure` |

SDK は Worker プロトコル `1.20` とコントロールプレーンバージョン `2` を話すため、
Worker プロトコル `1.20` 以降を通知する Server が必要です。Worker が `1.21` を送るのは、
[continue-as-new の対象ビルド](#continue-as-new)を伴うリクエストだけで、
[段階的パッチ](../features/versioning.md#staged-patches)を使う Worker のワークフロータスクには `1.24` を使います。
[Platform Conformance Suite](/docs/platform-conformance/) には各リリースが
認定された Server が記録されており、
[組み合わせて使えるバージョン](/docs/compatibility/) にはサポート対象のバージョンが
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
  await ctx.sleep(5); // a durable timer, in whole seconds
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
- 時刻は `Date.now()` ではなく `ctx.now()` で読み取ります。[ワークフロー時刻](#workflow-time)を参照してください。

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
process.once('SIGINT', () => shutdown.abort()); // Ctrl+C
process.once('SIGTERM', () => shutdown.abort());
await worker.run({ signal: shutdown.signal });
```

`worker.run()` は、ランタイム（`typescript`）、SDK バージョン、任意の
`buildId`、ワイヤー名、各ワークフローが宣言するシグナル、クエリ、更新とともに
Worker を登録します。その後、シグナルが中断されるまでポーリングします。
シャットダウン時には実行中の作業を処理し終えてから登録を解除します。
Server が `unsupported_protocol_version` を返した Worker は、再試行しても解決しないため
停止します。起動時にトークンが `401` または `403` で拒否された場合も停止します。
起動後に拒否された場合は、エラーをログに記録して試行を続け、同じ種類のリクエストが
`refusedTokenTimeout` 秒間拒否され続けると停止します。

主な Worker オプション:

| オプション | 既定値 | 意味 |
| --- | --- | --- |
| `maxConcurrentWorkflowTasks` | `4` | Worker が同時に実行するワークフロータスク数。 |
| `maxConcurrentActivityTasks` | `8` | Worker が同時に実行するアクティビティタスク数。 |
| `stickyCacheSize` | `100` | タスク間でこのプロセスに保持するウォームな実行の数。`0` は何も保持せず、[スティッキー実行](../features/sticky-execution.md)を無効にします。 |
| `stickyCacheTtlSeconds` | `300` | タスクの後、Server がこの Worker を実行のスティッキーな所有者として扱う時間。1〜3,600 秒です。 |
| `workerSessions` | オフ | [Worker セッション](#worker-sessions)を保持します。`true`、または `capabilities` と `maxConcurrentSessions`（10）を指定します。 |
| `supportedPatchIds` | オフ | この Worker のコードがサポートする[段階的パッチ](../features/versioning.md#staged-patches)。 |
| `buildId` | | Worker が登録するビルド ID。[ビルド ID ロールアウト](./worker-build-id-rollout.md)用です。 |
| `longs` | `'number'` | `'bigint'` はすべての Avro long を `bigint` としてデコードします。 |
| `externalPayloads` | オフ | 大きなペイロードをオフロードします。[ペイロード](#payloads)を参照してください。 |
| `unhandledRejections` | `'task'` | ワークフローやアクティビティのコードが、拒否された Promise を放置したときの動作。[未処理の拒否](#unhandled-rejections)を参照してください。 |
| `activityShutdownGraceMs` | `25000` | Worker に停止を指示した後、実行中のアクティビティが完了するまでに使えるミリ秒数。表の下の段落を参照してください。 |
| `refusedTokenTimeout` | `300` | Server にトークンを拒否された実行中の Worker が試行を続ける秒数。`0` にすると最初の拒否で停止します。 |
| `changedArguments` | `'off'` | 変更後のコードが、記録済みのステップに[異なる引数](../features/versioning.md#test)を渡したときの動作。`'warn'` はログに記録し、`'block'` は修復するまで実行を止めます。 |
| `logger` | | Worker の `debug`、`info`、`warn`、`error` イベントと、ワークフローコードの `ctx.logger` のレコードを受け取ります。既定では、`debug` 以外がすべて標準エラー出力に出力されます。`{}` を渡すと何も出力しません。 |

Worker を停止すると、実行中のアクティビティには完了までに 25 秒が与えられます。
その後、`ctx.signal` が中断されます。それを受けて停止したアクティビティは失敗し、
再度実行されるかどうかはリトライポリシーで決まります。再度実行されない場合、
ワークフローに失敗が伝わり、Saga は補償を行います。この時間は `activityShutdownGraceMs` で
変更できます。プラットフォームがプロセスを強制終了するまでの時間より数秒短くしてください。
Kubernetes では `terminationGracePeriodSeconds` が強制終了までの時間に当たり、既定は 30 秒です。

完了したアクティビティの結果は、その後 Server に届く必要があります。Worker の停止中に Server が応答しない場合、Worker は 25 秒が過ぎるまで結果の報告を繰り返します。最後の瞬間に完了したアクティビティについては、さらに最大 5 秒間続けます。結果が失われると、Worker はアクティビティ、そのワークフロー、試行をログに記録し、`worker.run()` は `ActivityOutcomesLostError` で拒否されるため、プロセスはエラーで終了します。その後、リトライポリシーで次の試行が許されていれば、Server はそのアクティビティを再度実行させます。

Worker はウォームな実行を上限付きのプロセスローカルキャッシュに保持します。
その Worker が実行の次のタスクを取得すると、Server はそれ以降に記録された
イベントだけを送ります。キュー上の他のどの Worker もそのタスクを取得でき、
その場合は履歴全体をリプレイします。

### 未処理の拒否 {#unhandled-rejections}

コードが作成する Promise は、すべて await するか、`catch` を付けてください。
既定では、Promise が拒否され、それを処理するものがないと、Node.js はプロセスを
終了します。Worker は、自身が実行するコードについてこれを防ぎます。エラーを
スタックとともにログに記録し、発生元のタスクだけが失敗します。

- **ワークフローコード:** ワークフロータスクが失敗します。Server は間隔を
  広げながらそのタスクを再び提供するため、修正版をデプロイすれば実行は続きます。
- **アクティビティコード:** 関数がまだ実行中であれば、その試行が失敗します。
  アクティビティを再度実行するかどうかは、そのリトライポリシーが決めます。
  その後に起きた拒否は Node.js が扱い、プロセスを終了します。

これは、ワークフローが先に別のものを待つ場合にも起こります。次の例では、
スリープ中に `p` の拒否を処理するものがありません。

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

スリープの後で関数を開始するか、Promise にすぐ `catch` を付けてください。
`ctx.activity()` など `ctx` のメソッドが返す Promise には、どちらも不要です。

プロセスのその他の部分で起きた拒否は、通常どおり Node.js が扱います。
`unhandledRejections: 'process'` を指定すると、Worker が実行するコードで起きた
拒否も同様に扱われます。`setTimeout` やイベントのコールバックでスローされた
エラーは拒否ではなく、常にプロセスを終了させます。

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
- `ctx.lastHeartbeatCheckpoint()` は、以前の試行が記録した最後のハートビートの
  詳細を返すため、リトライはそこから再開できます。最初の試行と、以前の試行が
  詳細を記録しなかったリトライでは `null` を返します。

移植可能な失敗の型、再試行不可フラグ、詳細を報告するには
`ApplicationFailure` をスローします。他の SDK からも同じ型とメッセージが
見えます。失敗した理由をワークフローに伝える方法は、[失敗の原因](#failure-causes)を参照してください。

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

Worker は、Server が `activity_heartbeat_resume` を通知する場合（Native 3.71.0 以降）に
それを宣言し、Server はその後、すべてのリトライの取得結果にチェックポイントを含めます。
チェックポイントには、新しいコピーを返す `details()` と、Server がハートビートを記録した
時刻である `acknowledgedAt` があります。取得結果にチェックポイントの情報が含まれない場合
（ローカルアクティビティでは常にそうです）、`lastHeartbeatCheckpoint()` は
`ActivityHeartbeatResumeUnavailable` をスローします。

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

[最後のハートビートから再開する](../features/heartbeats.md#acknowledged-checkpoint)を参照してください。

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
| `workerSession` | `worker_session`。[Worker セッション](#worker-sessions)を参照してください |

[SDK 間のアクティビティオプション](../defining-workflows/activities.md#options)では、これらを他の
SDK と比較しています。
リトライポリシーがなければ、アクティビティの
[試行は 1 回](../defining-workflows/activities.md#options)です。

### 失敗の原因 {#failure-causes}

`ApplicationFailure` の `cause` に `FailureCause` を渡します。その原因にもさらに原因を持たせ、同じように連鎖させることができます。ワークフローは、キャッチした `ActivityFailure` の `causes` で、すべての原因の型とメッセージを直接の原因から順に確認できます。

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

原因によって再試行の判断が変わることはありません。原因の送信には、既定でオフになっている Server の設定が必要です。この設定がなければ、失敗は原因なしで届きます。別の種類の `cause` は Worker 内にとどまり、ローカルアクティビティの原因は送信されません。[アクティビティの失敗の原因チェーン](/docs/failures-and-recovery#activity-failure-cause-chains)を参照してください。

### ローカルアクティビティ {#local-activities}

`ctx.localActivity(reference, ...args)` は、短いアクティビティをワークフロー
タスク中にワークフロー Worker 内で実行し、アクティビティタスクを作りません。
Server の `local_activities` 機能が必要です。ローカルアクティビティはルート
スコープ内かつコンビネーターの外でのみ実行され、`taskQueue` や
`scheduleToStartTimeout` は取りません。各再試行はワークフロータスクを保持した
ままバックオフを待ち、Worker が失われると試行 1 からアクティビティを再実行する
ため、ローカルアクティビティは短く冪等性のあるものにしてください。長い再試行
スケジュールには `ctx.activity()` を使います。

### Worker セッション {#worker-sessions}

[Worker セッション](../features/worker-sessions.md)は、一連のアクティビティを、
セッションのリースを保持する一つの Worker で実行します。各アクティビティの
オプションに `workerSession` を設定し、ワークフローを実行する Worker も含めて、
Worker に `workerSessions` を設定します。セッションのフィールドは `id`、
`taskQueue`、`requirements`、`leaseSeconds`、`ttlSeconds`、
`maxConcurrentActivities` です。`mustExist: true` は、すでに存在するセッションで
のみアクティビティを実行し、`noReacquire: true` は、別の Worker がセッションを
引き継ぐことを防ぎます。

Worker はドレイン中も含めてセッションを更新し、シャットダウン時に閉じます。
アクティビティでは、`ctx.info.workerSessionId` がセッションの ID を示し、
`ctx.closeWorkerSession(reason)` が、試行の結果が報告される前にセッションを
閉じます。Worker がセッションを失うと、`ctx.signal` は理由 `session_lost` で
中断されます。`client.workerSessions()` は名前空間のセッションを一覧し、
`client.workerSession(id)` は一つのセッションの説明を返します。

## クライアントでワークフローを開始する {#client}

`Client` はコントロールプレーンのクライアントです。ワークフローを開始し、
実行に結び付いた `WorkflowHandle` を返します。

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

両方のファイルを[クイックスタート](/docs/quickstart/)のローカル Server で実行するには、
1 つのターミナルで Worker を起動します。Ctrl+C で停止します。

```bash
DW_WORKER_TOKEN=dev-token node worker.ts
```

別のターミナルでクライアントを起動します。約 5 秒後に領収書を出力します。

```bash
DW_OPERATOR_TOKEN=dev-token node client.ts
```

`client.start()` は `runTimeoutSeconds`、`timeoutCleanupSeconds`
（[タイムアウト時のクリーンアップ](#timeout-cleanup)を参照）、`duplicatePolicy`、`businessKey`、
`memo`、`searchAttributes` も受け取ります。既定の `duplicatePolicy: 'fail'` では、
同じワークフロー ID で再度開始すると、実行がすでに閉じていても、`reason` が
`instance_already_started` の `ServerError` で拒否されます。`'use-existing'` は、
実行がまだ開いていればその実行を返します。`handle.result()` は実行の終了を待ち、continue-as-new を
たどって現在の実行まで進み、実行が完了しなかった場合は `WorkflowFailedError`
または `WorkflowClosedError` をスローします。`client.handle(workflowId, runId?)`
は、別のプロセスが開始した実行のハンドルを返します。

`handle.result({ timeoutMs: 30_000 })` は 30 秒で待機をやめ、`ResultTimeoutError` を
スローします。実行はそのまま続きます。タスクキューのどの Worker もそのワークフローや
次のアクティビティを実行しない場合（多くは名前の入力ミスが原因です）、クライアントは
5 秒後に警告を出力し、30 秒後にもう一度出力します。`Client` の `logger` オプションで
出力先を変更できます。

ハンドルは実行のキャンセルと終了も行い、`handle.history()` で履歴を読み、その
[メッセージストリーム](#message-streams)に追加し、実行を [redrive・修復](#redrive-and-repair)します。
`client.createSchedule()` はスケジュールを作成し、その説明、更新、一時停止、
再開、トリガー、バックフィル、削除と、`history()` による監査履歴の読み取りを行う `ScheduleHandle` を返します。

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

### 名前空間 {#namespaces}

クライアントは `admin` トークンを使って名前空間を管理します。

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

`createNamespace()` は、`retentionDays` を設定しない限り、閉じた実行を 30 日間
保持します。`updateNamespace()` では、`null` に設定したタイムアウトは、
アクティビティのタイムアウトであれば Server の既定値に戻り、ワークフローの
上限であればその上限が削除されます。`describeNamespace(name)` は一つの名前空間を
読み取ります。`deleteNamespace(name)` は、名前空間と、開いている実行を含む
その中のすべてを削除し、元に戻すことはできません。

### タイムアウト時のクリーンアップ {#timeout-cleanup}

`client.start()`、`client.signalWithStart()`、`ctx.child()` の `timeoutCleanupSeconds`
（1〜86,400）は、実行の実行タイムアウトまたは実行単位のタイムアウトの終わりの部分を
クリーンアップ用に確保します。作業期限になると、ワークフローが await している呼び出しが、
`cancellationCause` が `'timeout'` である `CancelledError` で reject されます。ワークフローは
たとえば [Saga](#sagas) の補償を実行するなどしてクリーンアップでき、その後、実行は
タイムアウトとして閉じます。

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

タイムアウトと猶予は、クライアントが実行を開始するときに設定します。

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

この猶予には `executionTimeoutSeconds` または `runTimeoutSeconds` が必要で、どちらも猶予より
長くなければならず、クライアントは送信前にこれを確認します。Server が開始を受け付けるのは、
タスクキュー上の稼働中の Worker がタイムアウト時のクリーンアップを通知している場合だけです。
ワークフローを実行する TypeScript Worker はすべて通知します。そうでない場合、開始は
`taskQueue` 付きの `TimeoutCleanupNotSupportedError` をスローし、何も開始されません。
[期限によるクリーンアップ](../features/timeouts.md#timeout-cleanup)を参照してください。

### redrive と修復 {#redrive-and-repair}

`handle.redrive({ requestId })` は、失敗した実行を、失敗前のステップの結果を再利用する新しい
実行で続行し、`handle.repair()` は、ワークフロータスクが失われたりブロックされたりした
開いている実行を復旧します。redrive には失敗した実行のハンドルが必要で、その実行は
`revision` を指定して定義したワークフローから開始されている必要があります。

```ts title="redrive.ts"
import { defineActivity, defineWorkflow } from '@durable-workflow/sdk/workflow';

const charge = defineActivity<[orderId: string], string>('orders.charge');

export const checkout = defineWorkflow(
  'orders.checkout',
  async (ctx, orderId: string) => ctx.activity(charge, orderId),
  { revision: 'v2' },
);
```

実行の redrive や修復は、独立したプログラムから行います。

```ts title="redrive-order.ts"
import { Client } from '@durable-workflow/sdk/client';

const client = new Client({ endpoint: 'http://localhost:8080', token: process.env.DW_OPERATOR_TOKEN });

const redriven = await client.handle('order-45', 'run-id-of-the-failed-run').redrive({ requestId: 'incident-42' });
console.log(redriven.runId, redriven.resumeStepSequence);

const repaired = await client.handle('order-46').repair();
console.log(repaired.outcome); // 'repair_dispatched' or 'repair_not_needed'
```

リビジョンは 1〜128 文字の ASCII の英字、数字、ドット、アンダースコア、ハイフンで、英字か
数字で始まります。Worker はそれをワークフロー定義のフィンガープリント
`revision:v1:<revision>` として登録します。これは、同じリビジョンに対して Go の Worker が
登録するフィンガープリントと同じです。Native は開始する各実行にフィンガープリントを記録し、
redrive の前にそれを比較します。リファクタリングや再ビルドのようにコードの変更に互換性が
ある場合はリビジョンを保ち、既存の履歴を異なる形でリプレイすることになる場合は変更して
ください。リビジョンなしで定義したワークフローはフィンガープリントを登録せず、Server は
その実行の redrive を `workflow_definition_unavailable_or_changed` で拒否します。

`RedriveReceipt` には `sourceRunId`、`runId`、`resumeStepSequence`、`taskId` と、新しい
実行の `handle` があります。すでに redrive された実行を redrive すると、その新しい実行が
返されます。`handle.repair()` は、ハンドルが選択した実行、またはハンドルに実行 ID がない
場合は現在の実行を修復し、その `RepairReceipt` には `runId`、`commandId`、`outcome` と
Server の `definitionRouting` があります。拒否は Server の理由を伴う `ServerError` です。
どちらのリクエストもリトライされません。
[失敗したランを redrive する](../failures-and-recovery.md#redrive)と
[修復](../failures-and-recovery.md#repair)を参照してください。

## シグナル {#signals}

ワークフローは受け付けるシグナルを `defineWorkflow` で宣言し、
`ctx.waitForSignal()` で一つを待つか、`ctx.setSignalHandler()` で各シグナルを
処理します。Server は Worker が宣言していないシグナルを拒否します。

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

`review` を Worker に登録します。クライアントは独立したプログラムです。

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

`client.signalWithStart()` には Server の `signal_with_start` 機能が必要です。
[ワークフローシグナル](../features/signals.md#signal-with-start)を参照してください。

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

## メッセージストリーム {#message-streams}

メッセージストリームは、ワークフロー上の順序付きで重複排除された受信箱です。プロデューサーは
`handle.appendMessage(stream, messageId, ...args)` で追加し、ワークフローコードは
`ctx.messageStream(stream).receive(maxItems)` または `.receiveOne()` で読み取ります。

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

クライアントは、独立したプログラムからメッセージを追加します。

```ts title="append-message.ts"
import { Client } from '@durable-workflow/sdk/client';

const client = new Client({ endpoint: 'http://localhost:8080', token: process.env.DW_OPERATOR_TOKEN });
const receipt = await client.handle('ticket-9').appendMessage('chat-turns', 'turn-1', { text: 'Where is my order?' });
console.log(receipt.position, receipt.duplicate);
```

Server は各メッセージにストリームの次の位置を割り当て、重複したメッセージ ID を破棄します。
同じ ID を同じ引数で追加すると、元の位置と `duplicate: true` が返され、何も配信されません。
異なる引数で追加すると、reason が `message_identity_conflict` の `ServerError` になります。
受信は、リプレイ、Worker の置き換え、continue-as-new をまたいで、各メッセージを位置の順に
一度だけ返します。受信は単独で await し、`ctx.all()` や `ctx.race()` のメンバーにはできません。
ストリーム名は 1〜128 文字、メッセージ ID は 1〜191 文字の英字、数字、`.`、`_`、`:`、`-` で、
送信前に確認されます。引数は常にインラインで送られます。
[メッセージストリーム](../features/message-streams.md)を参照してください。

## ワークフローストリーム {#workflow-streams}

ワークフローは、進捗、ログの行、モデルのトークンを名前付きの出力ストリームに書き込み、クライアントはワークフローの実行中にそれを読み取ります。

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

このループは、ストリームの最初の項目を待ち、その後は新しい項目を待ちます。ストリームがクローズされるか、ワークフローが完了すると終わります。その前にワークフローが失敗またはキャンセルされた場合、ループは `handle.result()` がスローするのと同じエラーをスローします。書き込み側が `ctx.failWorkflowStream()` で終わらせたストリームでは、`WorkflowStreamFailedError` をスローします。実行がストリームを開いたまま continue-as-new で次の実行に移った場合、ループは次の実行のストリームで続きます。

- **再起動後に続ける:** オフセットは実行ごとに 0 から始まります。`item.runId` と `item.offset` を、その項目の処理結果と一緒に保存してください。その後、`client.handle(workflowId, runId).workflowStream('progress').items({ from: offset + 1 })` で続きを読み取ります。
- **リプレイ**で項目が再び書き込まれることはありません。
- **大きな項目:** Server が外部ストレージに保管する項目には、`payload` の代わりに `payloadReference` があります。

配信、制限、他の SDK については[ワークフローストリーム](./workflow-streams.md)を参照してください。

## クエリ {#queries}

クエリハンドラーはワークフローの状態を読み、値を同期的に返します。クエリタスクは
実行の履歴を別の実行でリプレイしてハンドラーを呼び出すため、ハンドラーは状態を
変更してはいけません。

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

クライアントは、独立したプログラムからクエリを送ります。

```ts title="query-cart.ts"
import { Client } from '@durable-workflow/sdk/client';
import { itemCount } from './queries.ts';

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

クライアントは、独立したプログラムから更新を送ります。

```ts title="update-order.ts"
import { Client } from '@durable-workflow/sdk/client';
import { addItem, close, order } from './updates.ts';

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

### ワークフロー時刻 {#workflow-time}

`ctx.now()` は、どのリプレイでも同じ値になる `Date` を返すため、ワークフローコードで期限と比較できます。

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

最初の値は実行の開始時刻です。その後は、アクティビティ、タイマー、子ワークフロー、サービス操作、タイムアウトなど、ワークフローが結果を受け取るたびに進みます。`ctx.waitForSignal()` の後は、シグナルが届いた時刻になります。ただし、それより後の時刻の結果をワークフローがすでに受け取っていた場合は、その時刻のままです。グループの後は最後に終わったメンバーの時刻、レースの後は勝敗が決まった時刻になります。

- 真になった条件、シグナルハンドラー、副作用、ローカルアクティビティでは進みません。これらの後の時刻を記録するには、`await ctx.sideEffect(() => Date.now())` を使います。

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
`cancellationPolicy`、`executionTimeoutSeconds`、`runTimeoutSeconds`、
`retryPolicy`、`timeoutCleanupSeconds`（[タイムアウト時のクリーンアップ](#timeout-cleanup)を参照）です。
Server は、名前空間内の別のワークフローがすでに使った子ワークフロー ID を
拒否します（`child_workflow_id_unavailable`）。実行に固有のものから ID を
導出するか、省略して Server に割り当てさせてください。

`retryPolicy` は `maxAttempts`、`backoffSeconds`、`nonRetryableErrorTypes` を取り、
アクティビティのリトライポリシーと同じように確認されます。リトライ可能な失敗のたびに、Server は
同じ子ワークフロー ID で新しい実行を開始し、親には最後の実行の結果または失敗だけが見えます。
ポリシーを持つ新しい子には Server の `child_workflow_retry_policy` ケイパビリティが必要で、
それがない場合 SDK は何も送信する前に拒否します。

### サービス操作 {#service-operations}

ワークフローは、別の名前空間が公開する操作を呼び出し、その結果を受け取ります。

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

`ctx.startServiceOperation()` は、呼び出しが受け付けられた時点で呼び出しの ID を返し、結果を待ちません。`duplicatePolicy` は、操作が開始するワークフローがすでに実行中の場合の動作を指定します。既定の `'fail'` か、その実行を待つ `'use-existing'` です。操作を公開する方法は[名前空間をまたぐサービス呼び出し](./service-operations.md)を参照してください。

### 新しい実行への継続 {#continue-as-new}

`ctx.continueAsNew(args, { workflowType, taskQueue, targetBuild })` は実行を閉じ、同じ
ワークフロー ID で別の実行を開始します。クライアントの `handle.result()` は
チェーンを最後の実行までたどります。`targetBuild: 'promoted'` は次の実行をタスクキューの
昇格したビルドで開始し、Server の既定である `'inherited'` はこの実行のビルドを保ちます。
キューに昇格したビルドがない場合、Worker はワークフロータスクを `promoted_build_unavailable`
で失敗させ、Server は後でそれをリトライします。
[昇格したビルドで続行する](../features/continue-as-new.md#continue-on-a-promoted-build)を参照してください。

`ctx.historyBudget()` は、実行に関する Server のイベント数、サイズ、ファンアウト、負荷を読み取り、
その読み取り値をサイドエフェクトとして記録します。そのため、Server の推奨に従って継続する
ループは、リプレイ時にも同じ判断をします。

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

呼び出しごとに読み取り値が一つ記録されます。
[履歴の使用量上限](../features/continue-as-new.md#history-budget)を参照してください。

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

レースの開始時に、すでに決着しているメンバーがあれば、そのメンバーがただちに勝ち、
レースは何も開始しません。すでに届いているシグナルや、真になっている条件がこれに
当たります。たとえば、支払いとキャンセルのレースでは、キャンセルがすでに届いていれば
支払いは開始されません。両方が決着している場合は、最初のメンバーが勝ちます。

負けたメンバーも、あとから await できます。一度も開始されていないメンバーはその時点で
開始され、`waitForSignal()` や `condition()` は新しい待機を始めます。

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
[キャンセル](../features/cancel-and-terminate.md)を参照してください。

ワークフローがキャンセルスコープ内で待機している間に実行がキャンセルされた場合、スコープの後で単にクリーンアップを呼び出しても開始されません。`ctx.cancellationShield(body)` は、`body` の処理中、実行のキャンセルを保留します。スコープの後でクリーンアップを行うときに使います。[スコープを使うときのクリーンアップ](../features/cancel-and-terminate.md#cleanup-around-scope)を参照してください。TypeScript SDK 0.5.1 以降では、`body` の中で開いたスコープも保護されます。

## Saga {#sagas}

`ctx.saga()` は `Saga` を返します。前進処理の各ステップが成功した後に、
`addCompensation(activity, ...args)` または `addCompensation(name, fn)` で補償を登録します。
`fn` はワークフローコンテキストを受け取り、自ら永続的な呼び出しを行います。
`saga.run(forward)` は saga を渡して `forward` を実行し、それがスローしたときは補償してから
再スローします。`saga.compensate(failure)` は、自分で捕捉した失敗に対して同じことを行います。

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

補償は登録の逆順に一つずつ、実行のキャンセルを保留したルートスコープで実行されるため、
キャンセルされた実行やスコープでも補償が行われます。最初に失敗した補償は残りを停止させ、
`SagaCompensationFailed` を発生させます。これは `initiatingFailure`、`compensationFailure`、
補償の名前、アクティビティ型、登録順を保持します。saga はワークフローのメモリー上にあり、
それ自体は何も記録しません。リプレイがそれを再構築します。[Saga](../features/sagas.md)を
参照してください。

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
- `ctx.deprecatePatch(changeId)` は、旧分岐を通る未完了の実行がなくなり、旧分岐を
  削除するときに、同じ位置で `ctx.patched(changeId)` を置き換えます。新しい実行は
  同じマーカーを記録し、それを記録した実行も引き続きリプレイできます。判断は返しません。
- `ctx.scheduleOrigin()` は、実行を開始したスケジュールの発火（`scheduleId`、
  `occurrenceTime`、`triggerNumber`）を記録済みの `ScheduleTriggered` イベントから
  読み取って返し、スケジュールが開始したのでなければ `null` を返します。
  [ワークフローコードで発生回を読み取る](../features/schedules.md#reading-the-occurrence)を参照してください。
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

旧分岐を通る未完了の実行がなくなったら、旧分岐を削除し、変更点は残します。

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

すべての Worker にパッチが行き渡った後で運用者がパッチを有効化できるようにするには、
その変更 ID を Worker の `supportedPatchIds` に列挙します。すると `ctx.patched()` は、
[段階的パッチ](../features/versioning.md#staged-patches)で説明しているロールアウトに従います。段階的パッチの
変更 ID は `ctx.getVersion()` では使えません。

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
| `ActivityFailure` | ワークフローコード | アクティビティが再試行の後に失敗しました。`failureType`、`nonRetryable`、`details`、`timeoutKind`、[`causes`](#failure-causes) が内容を示します。 |
| `ServiceOperationFailure` | ワークフローコード | [サービス操作](#service-operations)が失敗、拒否、またはキャンセルされました。`failureType`、`outcome`、`closedReason` が内容を示します。 |
| `ChildWorkflowFailure` | ワークフローコード | 子ワークフローが失敗、キャンセル、または終了しました。 |
| `CancelledError` | ワークフローコード | await している呼び出しでスコープまたは実行がキャンセルされました。実行の[タイムアウト時のクリーンアップ](#timeout-cleanup)が始まった場合、`cancellationCause` は `'timeout'` です。 |
| `SagaCompensationFailed` | ワークフローコード | [Saga](#sagas) の補償が失敗しました。 |
| `ActivityHeartbeatResumeUnavailable` | アクティビティ | 試行の取得結果にハートビートのチェックポイントの情報が含まれていません。 |
| `WorkflowFailedError` | クライアント | 実行が失敗しました。 |
| `WorkflowClosedError` | クライアント | 実行がキャンセル、終了、またはタイムアウトしました。 |
| `WorkflowQueryFailedError` | クライアント | クエリにハンドラーがないか、ハンドラーがスローしました。 |
| `WorkflowUpdateFailedError` | クライアント | 更新が失敗したか拒否されました。 |
| `WorkflowStreamFailedError` | クライアント | クライアントが読み取っている[ストリーム](#workflow-streams)を、書き込み側がエラーで終わらせました。`reason` は書き込み側が指定した理由です。 |
| `ActivityOutcomesLostError` | `worker.run()` | Server が応答しない間に Worker が停止し、完了したアクティビティの結果が失われました。`activities` に該当するアクティビティがすべて示されます。 |
| `UnsupportedWorkflowPatchError` | `replay()` | 履歴に、`stagedPatchIds` に列挙されていない[段階的パッチ](../features/versioning.md#staged-patches)が記録されています。 |
| `TimeoutCleanupNotSupportedError` | クライアント | タスクキュー上の稼働中の Worker がタイムアウト時のクリーンアップを通知していないため、開始が拒否されました。 |
| `ServerError`、`TransportError` | クライアントと Worker | Server がリクエストを拒否したか、リクエストを送信または読み取れませんでした。 |

スローしたワークフローはその実行を失敗させます。グループ化されていない並行
await のように、プロトコルで表現できない形はワークフロータスクを型付きの拒否で
失敗させます。実行は開いたままです。修正したコードをデプロイしてから、
[実行を修復](../features/versioning.md#blocked-run)してください。

## うまく動かない場合 {#troubleshooting}

| 表示や症状 | 対処 |
| --- | --- |
| `Cannot use import statement outside a module` | `npm pkg set type=module` を実行します。 |
| `HTTP 401 (unauthorized)` | Server の起動時に指定したトークンを設定します。 |
| `no answer from http://...` | そのアドレス（`endpoint`）で Server が動作していません。 |
| `HTTP 409 (instance_already_started)` | ワークフローごとに新しい `workflowId` を指定して開始します。 |
| `workflow "..." waits: no worker ...` | メッセージ内の名前が一致していません。`taskQueue`、またはワークフローかアクティビティの名前を確認します。 |
| クライアントが待機したままで、Worker が `workflow task failed` を出力する | メッセージが示す問題を修正し、Worker を再起動します。実行は自動的に続行します。 |
| `NondeterminismError` を伴う `workflow task failed` | 開いている実行があるワークフローのコードを変更しています。[`ctx.patched()`](../features/versioning.md) を使ってそれらの実行のために古いステップを残し、Worker を再起動して、[実行を修復](../features/versioning.md#blocked-run)します。 |
| Worker が `activity attempt failed` を出力する | メッセージ内の `next` は、次の試行があるかどうかを示します。試行回数はアクティビティの `retryPolicy` で決まります。 |

## プロセス内でワークフローをテストする {#in-process-tests}

`WorkflowTestEnvironment` は、Server も Worker もなしで、テストの中でワークフローを実行します。環境の時計が次のタイマーまで進むため、待機に時間はかかりません。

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

- `mockActivity()` はアクティビティを置き換えます。実際の実装は `activities` に渡します。再試行とタイムアウトはアクティビティのオプションに従い、`{ takesSeconds: 40 }` を指定すると、フェイクのアクティビティは環境の時計で 40 秒かかります。
- `workflows` に列挙した子ワークフローも実行されます。`mockChildWorkflow()` は子ワークフローを、`mockServiceOperation()` はサービス操作を、それぞれ関数に置き換えます。
- ハンドルはシグナル、クエリ、更新、キャンセルを送ります。`env.sleep(3600)` は時計を 1 時間進めます。
- 決定的でないコードはテストを失敗させます。誰も送ってこないものを待ち続ける実行も、テストを失敗させます。

この環境には、Worker セッション、メッセージストリーム、ワークフローストリーム、段階的パッチがなく、ハートビートタイムアウトも適用されません。これらは[開発用 Server](/docs/testing/#test-against-a-development-server)に対してテストしてください。

## リプレイテスト {#replay}

`@durable-workflow/sdk/testing` の `replay(definition, history)` は、Server も Worker もなしで、実行の記録された履歴に対してワークフロー定義を実行し、コードが送るステップを返します。ワークフローの変更をデプロイする前に行ってください。`outcome` が `nondeterminism` の場合は、変更後のコードがその実行と一致しなくなったことを意味し、シーケンスと記録済みイベントが示されます。記録と[異なる引数](../features/versioning.md#test)を持つステップも一致しません。たとえば、入力フィールドの名前を変えた後がこれに当たります。

履歴には次のいずれかを渡します。

- `dw workflow:history-export` が書き出すファイルをパースしたもの。`replay()` に必要なものがすべて含まれています。例は[各 SDK でリプレイする](/docs/testing/#service-sdk-replay)にあります。
- `await client.handle('order-7').history()` で取得したイベント。クライアントが開始した実行の入力が含まれています。子ワークフロー、スケジュールで開始された実行、continue-as-new 後の実行では、入力を `input` オプションとして渡します（例: `{ input: ['order-7', 1999] }`）。ワークフローが最初の結果より前に `ctx.now()` を読み取る場合は、実行の説明にある `startedAt` も渡します。

ペイロードを暗号化している場合は、デコーダーを `decodePayload` として渡します。Worker のオプション `longs: 'bigint'` を使う場合は、そこに `(payload) => fromEnvelope(payload, { longs: 'bigint' })` を渡します。デコードできないペイロードがあると、その旨を示すエラーがスローされます。

[段階的パッチ](../features/versioning.md#staged-patches)を使う実行では、そのパッチ ID を `stagedPatchIds` として渡し、[エクスポートのルート](/docs/testing/#replay-before-deployment)から `?schema_version=3` を付けて取得したエクスポートをリプレイします。

## SDK が提供しないもの {#not-provided}

- 永続呼び出しを await する更新ハンドラーと、複数の永続呼び出しを行う
  コンビネーターのメンバーブランチ。[更新](#updates)と
  [並列グループと選択](#parallel-groups)を参照してください。
- ワークフロー ID によるクライアントレベルの redrive と修復の呼び出し。代わりに
  [ハンドル](#redrive-and-repair)を通じて redrive と修復を行ってください。
- [バージョンの使用状況](../features/versioning.md#check-version-usage)を取得する
  クライアントメソッド。

[各 SDK が対応する機能](/docs/capabilities/)では各 SDK の対応状況を比較しています。

## 関連資料 {#further-reading}

- [TypeScript SDK API リファレンス](https://typescript.durable-workflow.com/)
- オーサリングモデル、Worker、クライアント、ペイロード、パッケージングに関する
  [設計ノート](https://github.com/durable-workflow/sdk-typescript/tree/main/docs/design)
- [SDK 間のアクティビティオプション](../defining-workflows/activities.md#options)
- [セルフホスト Server](./server.md)
