---
sidebar_position: 10
title: TypeScript SDK
description: Installieren Sie das TypeScript SDK, starten und testen Sie einen vollständigen Worker für einen echten Dienst, und lesen Sie, was in TypeScript anders ist.
tags:
  - TypeScript
  - SDK
  - workers
  - polyglot
keywords:
  - TypeScript SDK
  - '@durable-workflow/sdk'
  - TypeScript-Worker
  - Node.js-Workflow
  - npm
---

# TypeScript SDK {#typescript-sdk}

Wenn Sie neu sind, arbeiten Sie zuerst den
[Schnellstart](/docs/quickstart/#choose-one-language) und [Ihren zweiten
Workflow](/docs/second-workflow/) durch, beide in TypeScript. Diese Seite
enthält einen vollständigen Worker für einen echten Dienst und erklärt, was in
TypeScript anders ist. Die [Dokumentation des TypeScript
SDK](https://typescript.durable-workflow.com/) enthält alle Funktionen und
Typen.

## Installieren {#install}

Legen Sie zuerst in einem leeren Verzeichnis ein Projekt an. Mit `type=module`
liest Node.js Ihre Dateien als ES-Module:

```bash
npm init -y
npm pkg set type=module
%%artifact.typescriptNpmInstallCommand%%
```

| Laufzeitumgebung | Was dort läuft |
| --- | --- |
| Node.js 22.18 oder neuer, Bun, Deno | Worker und Clients |
| Cloudflare Workers, Vercel Edge Functions, Browser | Der Client |

Node.js führt TypeScript-Dateien direkt aus. Für Ihren Editor und für
Typprüfungen mit `npx tsc` installieren Sie zwei Pakete und speichern diese
Datei:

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

Wenn Ihr Build JavaScript schreibt, ersetzen Sie `noEmit` durch `outDir` und
`allowImportingTsExtensions` durch `"rewriteRelativeImportExtensions": true`.

## Verbinden und einen Worker starten {#worker}

Legen Sie den Workflow und die Definition seiner Aktivität in einer Datei ab.
Worker und Clients importieren sie beide:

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

Das SDK liest von sich aus keine Umgebungsvariablen. Lesen Sie sie in Ihrem
Programm, mit den [Namen, die alle SDKs verwenden](./sdk-environment.md):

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

Dieses Programm startet eine Bestellung und wartet auf ihr Ergebnis:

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

Führen Sie `node worker.ts` in einem Terminal aus und `node start.ts` in einem
anderen.

- **Namen:** Es zählen `orders.process` und `orders.ship`. Sie können die
  Konstanten umbenennen, und ein Worker in einer anderen Sprache kann dieselben
  Namen verwenden.
- **Wie viel gleichzeitig läuft:** standardmäßig vier Workflow-Tasks und acht
  Aktivitäten.
- **Beenden:** Bei Strg+C oder `SIGTERM` nimmt der Worker keine neuen Tasks mehr
  an und lässt den laufenden Aktivitäten 25 Sekunden Zeit, fertig zu werden. Mit
  `activityShutdownGraceMs` ändern Sie das. Das Stopp-Zeitlimit Ihres Containers
  muss länger sein als das des Workers.

## Testen {#testing}

Dieser Test braucht weder Server noch Worker. Eine Funktion ersetzt die
Aktivität, und eine Wartezeit wie `ctx.sleep()` kostet keine Zeit:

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

Führen Sie ihn mit `node --test` aus. [Testen](../testing.md) zeigt, wie Sie
Signale, lange Wartezeiten und Fehlschläge testen und wie Sie geänderten Code
gegen einen aufgezeichneten Lauf prüfen.

## Was in TypeScript anders ist {#differences}

### Code, der einen Replay verträgt {#define}

Nach einem Neustart führt der Worker Ihren Workflow noch einmal von vorn aus,
mit den aufgezeichneten Ergebnissen. Dabei muss er dieselben Schritte in
derselben Reihenfolge machen. Schreiben Sie in einem Workflow:

| Statt | So |
| --- | --- |
| `Date.now()`, `new Date()` | `ctx.now()` |
| `Math.random()`, `crypto.randomUUID()` | `await ctx.sideEffect(() => …)` |
| `setTimeout` | `await ctx.sleep(…)` |
| `fetch`, Dateien, einer Datenbank | eine Aktivität |

`Promise.all`, `Promise.allSettled`, `Promise.race` und `Promise.any`
funktionieren mit Schritten, und jeder Zweig kann mehrere davon haben. Nehmen
Sie `ctx.all` oder `ctx.race`, wenn Sie auf eine Bedingung warten, wenn beim
Fehlschlag eines Schritts die anderen abgebrochen werden sollen oder wenn in der
Historie stehen soll, welcher Schritt gewonnen hat.

Bevor Sie die Schritte eines Workflows ändern, der offene Läufe hat, lesen Sie
[Einen Workflow ändern, während Läufe offen sind](../features/versioning.md).

### `await` vor jedem Schritt {#unhandled-rejections}

Wenn ein Workflow direkt nach einem Schritt ohne `await` endet, kann dieser
Schritt nicht mehr laufen. Das SDK lässt dann den Workflow-Task fehlschlagen,
und das Protokoll des Workers nennt den Schritt und seine Zeile. Korrigieren Sie
den Code, und starten Sie den Worker neu, dann geht der Lauf weiter. Dasselbe
passiert, wenn Sie das Promise eines Schritts so verwenden, als wäre es das
Ergebnis, wie in `` `Hello ${name}` ``. Wartet der Workflow nach dem vergessenen
Schritt noch auf etwas anderes, läuft der Schritt vielleicht, und im Protokoll
steht nur eine Warnung.

Wenn ein Schritt entfallen darf, zum Beispiel das Füllen eines Caches, schreiben
Sie `ctx.activity(warmUpCache, orderId).ignore()`. Es ist nicht sicher, dass er
läuft: Endet der Workflow vorher, wird der Schritt abgebrochen oder gar nicht
erst gestartet. Um einen Kind-Workflow zu starten und ohne sein Ergebnis weiterzumachen,
schreiben Sie `ctx.child(sendInvoice, { args: [orderId] }).ignore()`. Schreiben Sie immer `await` vor einen Schritt, der stattfinden
muss, etwa eine letzte Benachrichtigung.

Schreiben Sie `await` auch vor die `async`-Funktionen, die Sie selbst schreiben.
Schlägt eine fehl und nichts behandelt ihren Fehler, schlägt der Workflow-Task
fehl, und der Worker protokolliert den Fehler.

### Zahlen und Datumsangaben {#payloads}

Eine `number` ohne Nachkommastellen kommt in anderen Sprachen als Ganzzahl an.
Für einen Wert wie einen Preis von 7.0 senden Sie `avroDouble(7)`. Eine Ganzzahl
über 2^53 braucht die Option `longs: 'bigint'` am Worker oder am Client. Senden
Sie Datumsangaben als ISO-8601-Strings, denn ein `Date` wird abgelehnt.

## Wenn etwas nicht funktioniert {#troubleshooting}

| Was Sie sehen | Was Sie tun können |
| --- | --- |
| `Cannot use import statement outside a module` | Führen Sie `npm pkg set type=module` aus. |
| `HTTP 401 (unauthorized)` | Setzen Sie das Token, mit dem der Server gestartet wurde. |
| `no answer from http://...` | Starten Sie den Server, oder korrigieren Sie den `endpoint` in Ihrem Code. |
| `HTTP 409 (instance_already_started)` | Starten Sie jeden Workflow mit einer neuen `workflowId`. |
| `workflow "..." waits: no worker ...` | Starten Sie den Worker. Läuft er schon, vergleichen Sie die Namen in der Meldung mit Ihren: die `taskQueue` und den Namen des Workflows oder der Aktivität. |
| Der Client wartet, und der Worker gibt `workflow task failed` aus | Beheben Sie, was die Meldung nennt, und starten Sie den Worker neu. Der Lauf geht von selbst weiter. |
| `workflow task failed` mit `NondeterminismError` | Sie haben den Code eines Workflows geändert, der offene Läufe hat. Behalten Sie für diese Läufe die alten Schritte mit [`ctx.patched()`](../features/versioning.md), und starten Sie den Worker neu. [Der Lauf geht von selbst weiter](../features/versioning.md#blocked-run). |
| Der Worker gibt `activity attempt failed` aus | `next` in der Meldung sagt, ob ein weiterer Versuch folgt. Wie viele es gibt, legt die `retryPolicy` der Aktivität fest. |

## Mehr in der Dokumentation des TypeScript SDK {#more}

| Sie möchten wissen | Seite |
| --- | --- |
| Alles, was ein Workflow tun kann, mit einem Beispiel | [`WorkflowContext`](https://typescript.durable-workflow.com/api/sdk/workflow/WorkflowContext/) |
| Wie Sie Läufe starten und finden, dazu Zeitpläne und Namespaces | [`Client`](https://typescript.durable-workflow.com/api/sdk/client/Client/) |
| Signale, Abfragen und Updates an einen Lauf | [`WorkflowHandle`](https://typescript.durable-workflow.com/api/sdk/client/WorkflowHandle/) |
| Einstellungen eines Workers | [`WorkerOptions`](https://typescript.durable-workflow.com/api/sdk/worker/WorkerOptions/) |
| Wiederholungen und Zeitlimits einer Aktivität | [`ActivityOptions`](https://typescript.durable-workflow.com/api/sdk/workflow/ActivityOptions/) |
| Heartbeats in langen Aktivitäten | [`ActivityContext`](https://typescript.durable-workflow.com/api/sdk/worker/ActivityContext/#heartbeat) |
| Wie Sie fertige Schritte rückgängig machen | [`Saga`](https://typescript.durable-workflow.com/api/sdk/workflow/Saga/) |
| Wie Sie ohne Server testen und aufgezeichnete Läufe erneut abspielen | [`testing`](https://typescript.durable-workflow.com/api/sdk/testing/) |

Was in jeder Sprache gleich funktioniert, etwa Signale, Timer und
Kind-Workflows, steht unter [Workflows
erstellen](../defining-workflows/workflows.md), mit Beispielen in TypeScript.
[Was jedes SDK unterstützt](../capabilities.md) zeigt, was es in TypeScript
nicht gibt.

## Die Sample App ausprobieren {#try-the-sample-app}

[`typescript-fastify`](https://github.com/durable-workflow/sample-app/tree/main/apps/typescript-fastify)
ist eine Anwendung mit [Fastify](https://fastify.dev). In einem Klon der Sample
App:

```bash
scripts/dev typescript-fastify
```
