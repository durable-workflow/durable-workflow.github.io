---
sidebar_position: 10
title: TypeScript SDK
description: TypeScript SDK をインストールし、実際のサービスで使える完全な Worker を実行してテストする方法と、TypeScript で異なる点を説明します。
tags:
  - TypeScript
  - SDK
  - workers
  - polyglot
keywords:
  - TypeScript SDK
  - '@durable-workflow/sdk'
  - TypeScript Worker
  - Node.js ワークフロー
  - npm
---

# TypeScript SDK {#typescript-sdk}

初めての場合は、先に[クイックスタート](/docs/quickstart/#choose-one-language)と [2 つ目のワークフロー](/docs/second-workflow/)を TypeScript で進めてください。このページでは、実際のサービスで使える Worker の完全な例と、TypeScript で異なる点を説明します。すべての関数と型は [TypeScript SDK ドキュメント](https://typescript.durable-workflow.com/)にあります。

## インストール {#install}

まず、空のディレクトリにプロジェクトを作成します。`type=module` を設定すると、Node.js はファイルを ES モジュールとして読み込みます。

```bash
npm init -y
npm pkg set type=module
%%artifact.typescriptNpmInstallCommand%%
```

| ランタイム | 実行できるもの |
| --- | --- |
| Node.js 22.18 以降、Bun、Deno | Worker とクライアント |
| Cloudflare Workers、Vercel Edge Functions、ブラウザー | クライアント |

Node.js は TypeScript ファイルを直接実行できます。エディターと、`npx tsc` による型チェックのために、2 つのパッケージをインストールし、次のファイルを保存してください。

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

ビルドで JavaScript を出力する場合は、`noEmit` を `outDir` に、`allowImportingTsExtensions` を `"rewriteRelativeImportExtensions": true` に置き換えてください。

## 接続して Worker を実行する {#worker}

ワークフローとそのアクティビティの定義を 1 つのファイルに書きます。このファイルは Worker とクライアントの両方からインポートします。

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

SDK 自体は環境変数を読み取りません。[すべての SDK で共通の名前](./sdk-environment.md)を使い、プログラムの中で読み取ってください。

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

次のプログラムは注文を開始し、その結果を待ちます。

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

1 つのターミナルで `node worker.ts` を、別のターミナルで `node start.ts` を実行します。

- **名前：** 識別に使われるのは `orders.process` と `orders.ship` です。定数の名前は変更でき、別の言語の Worker も同じ名前を使えます。
- **同時に実行される数：** 既定では、ワークフロータスクが 4 個、アクティビティが 8 個です。
- **停止：** Ctrl+C または `SIGTERM` を受けると、Worker は新しいタスクの受け付けをやめ、実行中のアクティビティが終わるまで 25 秒間待ちます。この時間は `activityShutdownGraceMs` で変更できます。コンテナの停止タイムアウトは、Worker の待ち時間より長くしてください。

## テストする {#testing}

このテストには Server も Worker も必要ありません。アクティビティは関数に置き換えられ、`ctx.sleep()` などの待機に時間はかかりません。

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

`node --test` で実行します。シグナル、長い待機、失敗をテストする方法と、変更したコードを記録された実行で確認する方法は、[テスト](../testing.md)で説明しています。

## TypeScript で異なる点 {#differences}

### リプレイできるコード {#define}

再起動すると、Worker は記録済みの結果を使って、ワークフローを最初からもう一度実行します。このとき、同じステップを同じ順序でたどる必要があります。ワークフローの中では、次のように書きます。

| これの代わりに | これを使う |
| --- | --- |
| `Date.now()`, `new Date()` | `ctx.now()` |
| `Math.random()`, `crypto.randomUUID()` | `await ctx.sideEffect(() => …)` |
| `setTimeout` | `await ctx.sleep(…)` |
| `fetch`、ファイル、データベース | アクティビティ |

`Promise.all`、`Promise.allSettled`、`Promise.race`、`Promise.any` はステップに対して使え、それぞれの分岐に複数のステップを含められます。条件を待つ場合、一つが失敗したときに残りのステップをキャンセルしたい場合、どのステップが先に終わったかを履歴に残したい場合は、`ctx.all` か `ctx.race` を使ってください。

開いている実行があるワークフローのステップを変更する前に、[実行が開いている間にワークフローを変更する](../features/versioning.md)を読んでください。

### すべてのステップの前に `await` を書く {#unhandled-rejections}

`await` のないステップの直後にワークフローが終了すると、そのステップはもう実行できません。この場合、SDK はワークフロータスクを失敗させ、Worker のログにそのステップと行が示されます。コードを直して Worker を再起動すると、実行は続行します。`` `Hello ${name}` `` のように、ステップの Promise を結果であるかのように使った場合も同じです。`await` を忘れたステップの後でワークフローが別の処理を待つ場合は、そのステップが実行されることもあり、ログには警告だけが残ります。

キャッシュの準備のように、省略されてもよいステップには、`ctx.activity(warmUpCache, orderId).ignore()` と書きます。このステップは必ず実行されるとは限りません。ワークフローが先に終了すると、ステップはキャンセルされるか、開始されないままになります。子ワークフローを開始し、その結果を待たずに先へ進むには、`ctx.child(sendInvoice, { args: [orderId] }).ignore()` と書きます。最後の通知など、必ず実行する必要があるステップには、常に `await` を付けてください。

自分で書いた `async` 関数にも `await` を付けてください。関数が失敗し、そのエラーがどこでも処理されないと、ワークフロータスクは失敗し、Worker はエラーをログに記録します。

### 数値と日付 {#payloads}

小数部のない `number` は、ほかの言語には整数として届きます。7.0 という価格のような値には、`avroDouble(7)` を送ってください。2^53 より大きい整数には、Worker またはクライアントのオプション `longs: 'bigint'` が必要です。`Date` は拒否されるため、日付は ISO 8601 形式の文字列で送ってください。

## うまく動かない場合 {#troubleshooting}

| 表示される内容 | 対処方法 |
| --- | --- |
| `Cannot use import statement outside a module` | `npm pkg set type=module` を実行します。 |
| `HTTP 401 (unauthorized)` | Server の起動時に使ったトークンを設定します。 |
| `no answer from http://...` | Server を起動するか、コードの `endpoint` を修正します。 |
| `HTTP 409 (instance_already_started)` | ワークフローを開始するたびに、新しい `workflowId` を使います。 |
| `workflow "..." waits: no worker ...` | Worker を起動します。すでに動いている場合は、メッセージの中の名前と自分のコードの名前を比べてください。確認するのは、`taskQueue` と、ワークフローまたはアクティビティの名前です。 |
| クライアントが待ち続け、Worker が `workflow task failed` を出力する | メッセージが示す問題を修正し、Worker を再起動します。実行は自動的に続行します。 |
| `workflow task failed` と `NondeterminismError` | 開いている実行があるワークフローのコードが変更されています。[`ctx.patched()`](../features/versioning.md) を使って、それらの実行のために古いステップを残し、Worker を再起動してください。[実行は自動で再開します](../features/versioning.md#blocked-run)。 |
| Worker が `activity attempt failed` を出力する | メッセージの `next` は、次の試行があるかどうかを示します。試行回数は、アクティビティの `retryPolicy` で決まります。 |

## TypeScript SDK ドキュメントで詳しく知る {#more}

| 知りたいこと | ページ |
| --- | --- |
| ワークフローで使えるすべての操作と例 | [`WorkflowContext`](https://typescript.durable-workflow.com/api/sdk/workflow/WorkflowContext/) |
| 実行の開始と検索、スケジュール、名前空間 | [`Client`](https://typescript.durable-workflow.com/api/sdk/client/Client/) |
| 実行へのシグナル、クエリ、更新 | [`WorkflowHandle`](https://typescript.durable-workflow.com/api/sdk/client/WorkflowHandle/) |
| Worker の設定 | [`WorkerOptions`](https://typescript.durable-workflow.com/api/sdk/worker/WorkerOptions/) |
| アクティビティのリトライと制限時間 | [`ActivityOptions`](https://typescript.durable-workflow.com/api/sdk/workflow/ActivityOptions/) |
| 長いアクティビティでのハートビート | [`ActivityContext`](https://typescript.durable-workflow.com/api/sdk/worker/ActivityContext/#heartbeat) |
| 完了したステップの取り消し | [`Saga`](https://typescript.durable-workflow.com/api/sdk/workflow/Saga/) |
| Server なしのテストと、記録された実行のリプレイ | [`testing`](https://typescript.durable-workflow.com/api/sdk/testing/) |

シグナル、タイマー、子ワークフローなど、どの言語でも同じように動く機能は、[ワークフローの作成](../defining-workflows/workflows.md)で TypeScript の例とともに説明しています。TypeScript にない機能は、[各 SDK が対応する機能](../capabilities.md)で確認できます。

## Sample App を試す {#try-the-sample-app}

[`typescript-fastify`](https://github.com/durable-workflow/sample-app/tree/main/apps/typescript-fastify) は [Fastify](https://fastify.dev) のアプリです。Sample App をクローンしたディレクトリで、次を実行します。

```bash
scripts/dev typescript-fastify
```
