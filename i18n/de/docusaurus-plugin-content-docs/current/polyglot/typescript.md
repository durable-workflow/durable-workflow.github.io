---
sidebar_position: 10
title: TypeScript SDK
description: Das offizielle TypeScript SDK installieren, Workflows als wiedergegebene async-Funktionen schreiben, Worker betreiben und Workflows aus einem Client starten.
tags:
  - TypeScript
  - SDK
  - workers
  - polyglot
keywords:
  - TypeScript SDK
  - "@durable-workflow/sdk"
  - TypeScript-Worker
  - Node.js-Workflow
  - npm
---

# TypeScript SDK {#typescript-sdk}

`@durable-workflow/sdk` ist das offizielle TypeScript-Client- und Worker-SDK für
den Durable Workflow Server. Workflows sind gewöhnliche `async`-Funktionen, die
der Worker aus der dauerhaften Historie wiedergibt (Replay). Workflows,
Aktivitäten, Signale, Abfragen und Updates haben explizite Wire-Namen, und
Payloads verwenden den gemeinsamen Avro-Umschlag. Deshalb tauschen
TypeScript-Worker Eingaben und Ergebnisse mit Go-, PHP-, Python- und
Rust-Workern aus.

Das Paket besteht aus einfachen ES-Modulen mit TypeScript-Deklarationen. Es hat
keine Laufzeitabhängigkeiten, keine Sandbox, kein natives Addon und keine
Decorators.

- [Paket auf npm](https://www.npmjs.com/package/@durable-workflow/sdk)
- [Quellcode-Repository](https://github.com/durable-workflow/sdk-typescript)
- [API-Referenz](https://typescript.durable-workflow.com/), für jeden
  Einstiegspunkt generiert

## Installation {#install}

Installieren Sie das stabile Release:

```bash
%%artifact.typescriptNpmInstallCommand%%
```

Das SDK verwendet nur Web-APIs (`fetch`, `AbortSignal`, `TextDecoder` und Web
Crypto) und läuft deshalb in mehreren Laufzeitumgebungen:

| Laufzeitumgebung | Was läuft |
| --- | --- |
| Node.js 22.18 oder neuer | Worker und Clients. Node.js 22.18 ist das erste 22.x-Release, das Typen standardmäßig entfernt, sodass `node worker.ts` eine TypeScript-Datei direkt ausführt. |
| Bun und Deno | Worker und Clients. |
| Cloudflare Workers, Vercel Edge Functions und Browser | Die Einstiegspunkte für Client und Workflow, die sich ohne eingebaute Node.js-Module bündeln lassen. |

TypeScript-Projekte brauchen `moduleResolution` mit dem Wert `nodenext`,
`node16` oder `bundler`, damit die `exports`-Zuordnung des Pakets gelesen wird.
CommonJS-Code kann das Paket mit `require()` laden.

Jeder Teil des SDK hat einen eigenen Einstiegspunkt:

| Import | Wofür |
| --- | --- |
| `@durable-workflow/sdk/workflow` | Workflows, Aktivitäten, Signale, Abfragen und Updates definieren und Workflow-Code gegen `WorkflowContext` schreiben |
| `@durable-workflow/sdk/worker` | Einen Worker betreiben und Aktivitäten implementieren |
| `@durable-workflow/sdk/client` | Workflows starten und ihnen Signale, Abfragen und Updates senden |
| `@durable-workflow/sdk/testing` | Einen Workflow ohne Server gegen eine aufgezeichnete Historie wiedergeben |
| `@durable-workflow/sdk` | Alles oben Genannte, dazu der Payload-Codec und `ApplicationFailure` |

Das SDK spricht Worker-Protokoll `1.20` und Control-Plane-Version `2` und
braucht daher einen Server, der Worker-Protokoll `1.20` oder neuer anbietet.
Die [Platform Conformance Suite](/docs/platform-conformance/) hält fest, gegen
welchen Server jedes Release qualifiziert ist, und
[Versionskompatibilität](/docs/compatibility/) nennt die unterstützten
Versionen.

Das SDK liest keine Umgebungsvariablen. Übergeben Sie Server-URL, Token und
Namespace an `Worker` und `Client`. Anwendungen, die diese Werte aus der
Umgebung lesen, sollten die [von allen SDKs geteilten Namen](./sdk-environment.md)
verwenden.

## Workflows und Aktivitäten definieren {#define}

Ein Workflow ist eine `async`-Funktion, die einen `WorkflowContext` und ihre
Argumente erhält. Eine Aktivitätsreferenz benennt eine Aktivität sowie ihre
Argument- und Ergebnistypen; die Implementierung liefert der Worker.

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

Jeder Workflow, jede Aktivität, jedes Signal, jede Abfrage und jedes Update
erhält einen Wire-Namen mit 1 bis 255 Zeichen ohne Steuerzeichen und ohne
umgebende Leerzeichen. Das SDK liest nie `Function.name`, daher können
Minifier und Bundler keinen Wire-Namen verändern.

Workflow-Code läuft ohne Sandbox, und der Worker gibt ihn bei jedem Task aus
der Historie wieder. Halten Sie ihn deterministisch:

- Rufen Sie externe Systeme aus Aktivitäten auf, nicht aus Workflow-Code.
- Warten Sie mit `ctx.sleep()` und `ctx.condition()`, nicht mit `setTimeout`.
- Zeichnen Sie Werte wie Zufallszahlen oder IDs mit `ctx.sideEffect()` auf.
- Treffen Sie keine Entscheidungen anhand der Systemuhr. Das TypeScript SDK
  hat keine Replay-sichere Workflow-Uhr; übergeben Sie die Zeit als Argument
  oder zeichnen Sie sie einmal mit `ctx.sideEffect()` auf.

Führen Sie nebenläufige dauerhafte Aufrufe nur über die Kombinatoren des SDK
aus ([`ctx.all()`, `ctx.race()` und die anderen](#parallel-groups)). Der Worker
lehnt einen Task ab, der über `Promise.all()` oder `Promise.race()` auf zwei
oder mehr dauerhafte Aufrufe wartet, mit der Ablehnung
`ungrouped_concurrent_await`, weil ihre Reihenfolge dann vom Timing abhinge.

## Einen Worker betreiben {#worker}

Ein Worker fragt eine Task Queue ab, gibt die registrierten Workflows wieder
und führt die implementierten Aktivitäten aus.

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

`worker.run()` registriert den Worker mit seiner Laufzeitumgebung
(`typescript`), der SDK-Version, einer optionalen `buildId`, den Wire-Namen
sowie den Signalen, Abfragen und Updates, die jeder Workflow deklariert.
Danach fragt er ab, bis das Signal abbricht. Beim Herunterfahren lässt er
laufende Arbeit auslaufen und meldet sich ab. Ein Worker, dem der Server mit
`401`, `403` oder `unsupported_protocol_version` antwortet, stoppt, weil ein
erneuter Versuch daran nichts ändert.

Zu den Worker-Optionen gehören:

| Option | Standardwert | Bedeutung |
| --- | --- | --- |
| `maxConcurrentWorkflowTasks` | `4` | Workflow-Tasks, die der Worker gleichzeitig ausführt. |
| `maxConcurrentActivityTasks` | `8` | Aktivitäts-Tasks, die der Worker gleichzeitig ausführt. |
| `stickyCacheSize` | `100` | Warme Runs, die dieser Prozess zwischen Tasks behält. `0` behält keine. |
| `buildId` | | Die Build-ID, die der Worker registriert, für [Build-ID-Rollouts](./worker-build-id-rollout.md). |
| `longs` | `'number'` | `'bigint'` dekodiert jeden Avro-Long als `bigint`. |
| `externalPayloads` | aus | Lagert große Payloads aus; siehe [Payloads](#payloads). |
| `logger` | | Empfängt die Ereignisse `debug`, `info`, `warn` und `error` des Workers sowie die `ctx.logger`-Einträge des Workflow-Codes. |

Der Worker hält warme Runs in einem begrenzten prozesslokalen Cache, aber jeder
Task enthält die vollständige Historie. Er deklariert Sticky Execution und
Worker-Sessions als nicht unterstützt, sodass jeder Worker der Queue den
nächsten Task eines Runs übernehmen kann.

## Aktivitäten {#activities}

`implementActivity(reference, fn)` bindet eine Implementierung an eine
Aktivitätsreferenz. Die Funktion erhält einen `ActivityContext` und die
Argumente der Aktivität:

- `ctx.info` enthält den Aktivitätstyp, die Versuchsnummer, die Task Queue,
  ID, Run-ID und Typ des aufrufenden Workflows sowie einen `idempotencyKey`
  für nachgelagerte Aufrufe.
- `ctx.signal` ist ein `AbortSignal`, das abbricht, wenn die Aktivität
  abgebrochen wird, der Worker herunterfährt, ihr Lease verloren geht oder
  ihr Timeout abläuft. Übergeben Sie es an `fetch` und andere abbrechbare
  Aufrufe.
- `ctx.heartbeat(progress)` zeichnet Fortschritt auf (`message`, `current`,
  `total`, `unit`, `details`) und verhindert, dass ein Heartbeat-Timeout
  abläuft.

Werfen Sie `ApplicationFailure`, um einen portablen Fehlertyp, ein
Nicht-wiederholbar-Flag und Details zu melden. Andere SDKs sehen denselben Typ
und dieselbe Meldung.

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

Aktivitätsoptionen sind ganze Sekunden. Setzen Sie sie an der Referenz mit
`defineActivity(name, options)` oder für einen einzelnen Aufruf mit
`withActivityOptions(reference, options)`:

| Option | Server-Feld |
| --- | --- |
| `taskQueue` | `queue` |
| `startToCloseTimeout` | `start_to_close_timeout` |
| `scheduleToStartTimeout` | `schedule_to_start_timeout` |
| `scheduleToCloseTimeout` | `schedule_to_close_timeout` |
| `heartbeatTimeout` | `heartbeat_timeout` |
| `retryPolicy` (`maxAttempts`, `backoffSeconds`, `nonRetryableErrorTypes`) | `retry_policy` |
| `cancellationPolicy` (`try_cancel`, `wait_cancellation_completed`, `abandon`) | `cancellation_policy` |

[Aktivitätsoptionen der SDKs im Vergleich](./activity-options.md) stellt sie
den anderen SDKs gegenüber.

### Lokale Aktivitäten {#local-activities}

`ctx.localActivity(reference, ...args)` führt eine kurze Aktivität während des
Workflow-Tasks im Workflow-Worker aus, ohne Aktivitäts-Task. Dafür braucht der
Server die Fähigkeit `local_activities`. Eine lokale Aktivität läuft nur im
Root-Scope und außerhalb von Kombinatoren und akzeptiert weder `taskQueue`
noch `scheduleToStartTimeout`. Jeder erneute Versuch wartet seinen Backoff ab,
während er den Workflow-Task hält, und ein verlorener Worker führt die
Aktivität ab Versuch 1 erneut aus. Halten Sie lokale Aktivitäten daher kurz und
idempotent. Verwenden Sie `ctx.activity()` für lange Wiederholungspläne.

## Einen Workflow mit dem Client starten {#client}

`Client` ist der Control-Plane-Client. Er startet Workflows und gibt ein an den
Run gebundenes `WorkflowHandle` zurück.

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

`client.start()` akzeptiert außerdem `runTimeoutSeconds`, `duplicatePolicy`,
`businessKey`, `memo` und `searchAttributes`. Mit `duplicatePolicy: 'fail'`,
dem Standard, wird ein zweiter Start einer offenen Workflow-ID mit einem
`ServerError` abgelehnt, dessen `reason` `instance_already_started` ist;
`'use-existing'` gibt stattdessen den offenen Run zurück. `handle.result()` fragt den Run alle 250 ms ab, folgt Continue-as-new bis zum
aktuellen Run und wirft `WorkflowFailedError` oder `WorkflowClosedError`, wenn
der Run nicht abgeschlossen wurde. `client.handle(workflowId, runId?)` gibt ein
Handle für einen Run zurück, den ein anderer Prozess gestartet hat.

Ein Handle bricht den Run außerdem ab, terminiert ihn und liest seine Historie
mit `handle.history()`. `client.createSchedule()` legt einen Zeitplan an und
gibt ein `ScheduleHandle` zurück, das ihn beschreibt, aktualisiert, pausiert,
fortsetzt, auslöst, nachholt und löscht.

### Workflows auflisten {#list-workflows}

`client.listWorkflows()` liest eine Seite der Runs des Namespace, die neuesten
zuerst, und `client.workflows()` folgt als asynchroner Iterator allen Seiten:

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

`query` ist eine [Visibility-Abfrage](./visibility-query-language.md) über
Run-Felder und registrierte Suchattribute; ein einfacher Begriff passt
stattdessen auf Workflow-IDs und Business Keys. `status` ist `running`,
`completed`, `failed`, `cancelled` oder `terminated`, und `pageSize` liegt
zwischen 1 und 200 (der Standard des Servers ist 50). Übergeben Sie das
`nextPageToken` einer Seite mit denselben Filtern zurück, um die nächste Seite
zu lesen. Jede `WorkflowSummary` enthält die Workflow- und Run-ID, den Typ, den
Business Key, die Task Queue, den Status, Start- und Abschlusszeit und die
Suchattribute sowie den vollständigen Servereintrag in `raw`. Das Auflisten
verwendet nur `fetch` und läuft daher überall, wo der Client läuft,
einschließlich Cloudflare Workers.

## Signale {#signals}

Ein Workflow deklariert die akzeptierten Signale in `defineWorkflow` und wartet
dann mit `ctx.waitForSignal()` auf eines oder behandelt jedes mit
`ctx.setSignalHandler()`. Der Server lehnt ein Signal ab, das der Worker nicht
deklariert hat.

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

`client.signalWithStart()` braucht die Server-Fähigkeit `signal_with_start`;
siehe [Workflow-Signale](./workflow-signals.md).

Jedes Signal trägt einen Anfrageschlüssel, der zufällig ist, sofern Sie nicht
mit `handle.signalWithOptions()` Ihren eigenen übergeben. Senden Sie nach einem
unsicheren Ausgang denselben Schlüssel erneut, nimmt der Server das Signal nur
einmal an und gibt die ursprüngliche Quittung mit `retained: true` zurück.
Derselbe Schlüssel mit einem anderen Signal wird mit `request_id_conflict`
abgelehnt.

```ts title="signal-retry.ts"
import { Client } from '@durable-workflow/sdk/client';
import { defineSignal } from '@durable-workflow/sdk/workflow';

const approve = defineSignal<[approver: string]>('orders.approve');

const client = new Client({ endpoint: 'http://localhost:8080', token: process.env.DW_OPERATOR_TOKEN });
const receipt = await client.handle('review-42').signalWithOptions(approve, ['carol'], { requestId: 'approve-review-42' });
console.log(receipt.requestId, receipt.retained);
```

### Einem anderen Workflow ein Signal senden {#signal-external}

`ctx.signalExternalWorkflow(target, signal, ...args)` sendet aus Workflow-Code
einem anderen Workflow im Namespace ein Signal. `target` ist eine Workflow-ID
oder `{ workflowId, runId }`, um nur diesen Run zu signalisieren.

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

Der Server stellt das Signal in der Transaktion zu, die es aufzeichnet, mit
dem sendenden Run und der Sequenz des Befehls als Schlüssel, sodass das Ziel
es nur einmal annimmt. Der Sender setzt bei seinem nächsten Workflow-Task
mit einem `ExternalSignalResult` fort. Ein Ziel, das nicht existiert,
abgeschlossen ist oder das Signal ablehnt, ist ein Ergebnis
(`delivered: false`, mit `outcome` und `reason`), keine Ausnahme. Beim Replay
wird das aufgezeichnete Ergebnis zurückgegeben und das Signal nie erneut
gesendet. Der Server muss `signal_external_workflow` ankündigen. Ein Signal
kann nicht in einem Abbruch-Scope gesendet werden, nicht während der Run nach
seinem Abbruch aufräumt und nicht als Mitglied von `ctx.all()` oder
`ctx.race()`, und zwei Signale werden nicht gleichzeitig mit `Promise.all()`
erwartet. Das SDK lehnt diese Formen ab, bevor es etwas sendet.

## Abfragen {#queries}

Ein Abfrage-Handler liest den Workflow-Zustand und gibt synchron einen Wert
zurück. Ein Abfrage-Task gibt die Historie des Runs in einem frischen Run
wieder und ruft den Handler auf, daher darf ein Handler den Zustand nicht
ändern.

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

Eine Abfrage ohne Handler scheitert mit `WorkflowQueryFailedError` und dem
Grund `rejected_unknown_query`.

## Updates {#updates}

Ein Update ändert den Workflow-Zustand und gibt dem Aufrufer ein Ergebnis
zurück. Deklarieren Sie es in `defineWorkflow`, setzen Sie einen Handler mit
`ctx.setUpdateHandler()` und rufen Sie es mit `handle.update(reference, args)`
auf.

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

`handle.update()` sendet eine `requestId` (zufällig, sofern Sie keine
übergeben); ein erneutes Senden desselben Schlüssels liefert das ursprüngliche
Ergebnis. Ein fehlgeschlagenes oder abgelehntes Update wirft
`WorkflowUpdateFailedError`.

Ein `validator` läuft, bevor der Server das Update annimmt, wenn der Workflow
das Update in `updateValidators` aufführt und der Server synchrone
Update-Validierung anbietet. Ein Validator, der wirft, lehnt das Update ab,
bevor der Server es annimmt.

Ein Update-Handler kann nicht auf eine Aktivität, einen Timer, einen
Child-Workflow oder einen anderen dauerhaften Aufruf warten. Er muss sich
abschließen, bevor der Workflow-Task endet, und ein Handler, der auf einen
dauerhaften Aufruf wartet, wird mit `update_handler_not_settled` abgelehnt.
Ändern Sie den Zustand im Handler und überlassen Sie die dauerhafte Arbeit dem
Hauptcode des Workflows, wie es das Beispiel oben mit `ctx.condition()` tut.

## Timer und Bedingungen {#timers}

- `ctx.sleep(seconds)` startet einen dauerhaften Timer über eine ganze Zahl
  von Sekunden.
- `ctx.condition(key, predicate, { timeout })` wartet, bis `predicate()`
  erfüllt ist. Signal-Handler und Updates wecken die Bedingung. Sie wird mit
  `true` aufgelöst, oder mit `false`, wenn zuerst das optionale Timeout (ganze
  Sekunden) abläuft. Der `key`, nicht der Quelltext des Prädikats, identifiziert
  das Warten in der Historie; übergeben Sie eine andere `revision`, wenn sich
  die Bedeutung des Prädikats ändert.
- `ctx.waitForSignal(reference, { timeout })` wird mit den Argumenten des
  Signals aufgelöst oder bei Timeout mit `null`.

## Child-Workflows {#child-workflows}

`ctx.child(workflow, options)` startet einen Child-Workflow und wird mit dessen
Ergebnis aufgelöst. Es wird mit `ChildWorkflowFailure` abgelehnt, wenn das
Child scheitert, abgebrochen oder terminiert wird. Der Workflow kann eine
Definition oder ein Wire-Name als String sein, sodass das Child in einem Worker
beliebiger Sprache laufen kann.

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

Child-Optionen sind `args`, `workflowId`, `taskQueue`, `parentClosePolicy`,
`cancellationPolicy`, `executionTimeoutSeconds` und `runTimeoutSeconds`. Der
Server lehnt eine Child-Workflow-ID ab, die ein anderer Workflow im Namespace
bereits verwendet hat (`child_workflow_id_unavailable`). Leiten Sie sie aus
etwas ab, das für den Run eindeutig ist, oder lassen Sie sie weg, dann vergibt
der Server eine.

`ctx.continueAsNew(args, { workflowType, taskQueue })` schließt den Run und
startet einen frischen Run mit derselben Workflow-ID. `handle.result()` im
Client folgt der Kette bis zum letzten Run.

## Parallele Gruppen und Auswahl {#parallel-groups}

Die Kombinatoren gruppieren dauerhafte Aufrufe so, dass ihre Reihenfolge in der
Historie nie vom Timing abhängt:

| Aufruf | Ergebnis |
| --- | --- |
| `ctx.all(members)` | Die Werte in Mitgliederreihenfolge. Wird mit dem ersten Fehler abgelehnt, den die Historie aufzeichnet. `{ onFailure: 'cancel_remaining' }` bricht bei einem Fehler die offenen Mitglieder ab. |
| `ctx.allSettled(members)` | `PromiseSettledResult`-Werte in Mitgliederreihenfolge. |
| `ctx.race({ a, b })` | Das erste Mitglied, das sich abschließt, als `{ key, value }`. Sein Fehler lässt das Rennen scheitern. |
| `ctx.any({ a, b })` | Das erste erfolgreiche Mitglied. Wird mit einem `AggregateError` abgelehnt, wenn jedes Mitglied scheitert. |

Ein Mitglied ist ein dauerhafter Aufruf im selben Scope oder ein Zweig
`(m) => ...`, der zunächst auf nicht dauerhafte Hilfsfunktionen warten darf und
dann genau einen dauerhaften Aufruf über `m` ausführt.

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

Eine Auswahl hat zwei Mitglieder, und das Paar muss eines sein, das der Server
in seiner Fähigkeit `selection_member_pairs` aufführt. `cancelLosers()` bricht
eine offene unterlegene Aktivität oder einen offenen unterlegenen Timer ab. Ein
Mitgliedszweig, der einen zweiten dauerhaften Aufruf ausführt, wird mit
`group_member_extra_call` abgelehnt, weil der Server die Aufrufe einer Gruppe
gemeinsam zulässt. Für mehr als einen Schritt pro Mitglied machen Sie jedes
Mitglied zu einem Child-Workflow oder führen die Schritte aus, nachdem sich der
Kombinator abgeschlossen hat.

## Abbruch {#cancellation}

`handle.cancel()` schließt den Run sofort als abgebrochen.
`handle.requestCancellation()` bittet den Workflow, kooperativ abzubrechen: Der
Aufruf, auf den der Workflow wartet, wird mit `CancelledError` abgelehnt,
`ctx.signal` bricht ab, und der Workflow kann aufräumen, bevor er als
abgebrochen geschlossen wird.

`ctx.cancellationScope(body)` öffnet einen Scope, dessen Aufrufe Sie gemeinsam
mit `scope.cancel(reason)` abbrechen können. `{ shieldParent: true }` hält einen
Abbruch des umschließenden Scopes von ihm fern.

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

Kooperativer Abbruch und Scopes brauchen die Server-Fähigkeit
`cancellation_scopes`. Ein Scope kann nicht nach einem Signal- oder
Bedingungswarten oder einer lokalen Aktivität im selben Task geöffnet werden,
und ein Child-Workflow innerhalb einer Gruppe kann nicht zu einem Scope gehören.
Siehe [Abbruch im Service-Modus](./cancellation.md).

## Workflow-Identität und Logging {#identity-and-logging}

`ctx.workflowId` und `ctx.runId` lesen die Identität des Runs. Beide sind bei
jedem Replay gleich, und ein durch Continue-as-new gestarteter Run behält die
Workflow-ID und hat eine eigene Run-ID. `ctx.logger` hat die Methoden `debug`,
`info`, `warn` und `error`:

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

Der Logger schreibt in die Worker-Option `logger` und fügt jedem Eintrag
`workflowId`, `runId` und `workflowType` hinzu. Er verwirft Einträge, während
der Run die Historie wiedergibt, sodass jede Zeile einmal geschrieben wird und
nicht bei jedem Workflow-Task. Abfrage-Handler und Update-Validatoren lesen die
Identität, loggen aber nichts. Ein Workflow-Task, der fehlschlägt und
wiederholt wird, führt seinen neuen Code erneut aus und kann diese Zeilen daher
wiederholen. Offline akzeptiert `replay()` die Optionen `workflowId`, `runId`
und `logger` und liest die Identität andernfalls aus dem Ereignis
`WorkflowStarted` der Historie.

## Seiteneffekte, Versionierung und Metadaten {#versioning}

- `ctx.sideEffect(fn)` zeichnet den Wert von `fn()` einmal auf; beim Replay
  wird der aufgezeichnete Wert zurückgegeben, ohne `fn` aufzurufen. Geben Sie
  einen Wert zurück, den der Codec unverändert hin und zurück überträgt.
- `ctx.patched(changeId)` gibt `true` für Runs zurück, die den Änderungspunkt
  mit Code erreichen, der den Patch enthält, und `false` für Runs, die vorher
  aufgezeichnet wurden. `ctx.getVersion(changeId, min, max)` ist die Form mit
  Bereich und gibt `DEFAULT_VERSION` (`-1`) für Runs zurück, die ohne Marker
  aufgezeichnet wurden. Siehe [Versionierung](../features/versioning.md).
- `ctx.upsertMemo(entries)` und `ctx.upsertSearchAttributes(attributes, types)`
  ändern das Memo und die typisierten Suchattribute des Runs.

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

Das SDK hat kein `deprecatePatch()` und deklariert keine unterstützten
Patch-IDs, die [gestaffelte Patches](./staged-patches.md) zusammen mit
Worker-Protokoll `1.24` brauchen.

## Payloads {#payloads}

Jede Payload ist ein base64-kodierter Avro-Single-Object-Frame des gemeinsamen
Schemas `durable_workflow.protocol.Value`, sodass Werte mit den anderen SDKs
verlustfrei hin und zurück übertragen werden. Der Codec hat keine
Abhängigkeiten:

```ts title="payloads.ts"
import { avroDouble, decodePayload, encodePayload } from '@durable-workflow/sdk';

const blob = encodePayload({ id: 42, ratio: avroDouble(7), tags: ['a'] });
console.log(decodePayload(blob)); // { id: 42, ratio: 7, tags: ['a'] }
console.log(decodePayload(blob, { longs: 'bigint' })); // { id: 42n, ratio: 7, tags: ['a'] }
```

- Eine sichere Ganzzahl als `number` oder ein vorzeichenbehafteter
  64-Bit-`bigint` wird als Long kodiert, andere endliche Zahlen und
  `avroDouble(n)` als Double.
- Ein Long wird zu einer `number` dekodiert. Ein Wert außerhalb von
  ±(2^53−1) wird mit `unsafe_integer` abgelehnt, sofern Worker oder Client
  nicht mit `longs: 'bigint'` dekodieren.
- Klasseninstanzen (einschließlich `Date`), Funktionen, Symbole, `undefined`
  innerhalb eines Werts, Zyklen, dünn besetzte Arrays, `NaN` und `±Infinity`
  werden mit einem `CodecError` abgelehnt. Senden Sie ein Datum als
  ISO-8601-String.
- Das Dekodieren stoppt nach 1.048.576 Werten oder 1.024 Verschachtelungsebenen.

Mit `externalPayloads: { offload: true }` am Client oder Worker werden
Payloads, die den Schwellenwert der Speicherrichtlinie des Namespace
überschreiten, hochgeladen und als Referenzen gesendet; siehe
[Externer Payload-Speicher](../features/external-payload-storage.md). Das
Auslagern ist standardmäßig aus, und das SDK lädt empfangene Referenzen immer
und prüft sie. `avroJson: true` sendet Avro JSON auf den Routen, für die der
Server es anbietet; siehe [Avro-JSON-Worker](./avro-json-workers.md).

## Fehler {#errors}

| Fehler | Wo | Bedeutung |
| --- | --- | --- |
| `ApplicationFailure` | Aktivitäten und Workflows | Ein Fehler mit portablem `type`, `nonRetryable`-Flag und `details`. |
| `ActivityFailure` | Workflow-Code | Eine Aktivität ist nach ihren Wiederholungen gescheitert. `failureType`, `nonRetryable`, `details` und `timeoutKind` beschreiben den Fehler. |
| `ChildWorkflowFailure` | Workflow-Code | Ein Child-Workflow ist gescheitert, wurde abgebrochen oder terminiert. |
| `CancelledError` | Workflow-Code | Ein Scope oder der Run wurde beim erwarteten Aufruf abgebrochen. |
| `WorkflowFailedError` | Client | Der Run ist gescheitert. |
| `WorkflowClosedError` | Client | Der Run wurde abgebrochen, terminiert oder hat sein Timeout überschritten. |
| `WorkflowQueryFailedError` | Client | Die Abfrage hatte keinen Handler, oder ihr Handler hat geworfen. |
| `WorkflowUpdateFailedError` | Client | Das Update ist gescheitert oder wurde abgelehnt. |
| `ServerError`, `TransportError` | Client und Worker | Der Server hat eine Anfrage abgelehnt, oder sie konnte nicht gesendet oder gelesen werden. |

Ein Workflow, der wirft, lässt seinen Run scheitern. Eine Form, die das
Protokoll nicht ausdrücken kann, etwa ein ungruppiertes nebenläufiges Warten,
lässt stattdessen den Workflow-Task mit einer typisierten Ablehnung scheitern;
der Run bleibt offen, und ein korrigiertes Deployment setzt ihn fort.

## Replay-Tests {#replay}

`replay(definition, history, { input })` aus `@durable-workflow/sdk/testing`
führt eine Workflow-Definition ohne Server und ohne Worker gegen aufgezeichnete
Historienereignisse aus und gibt die Schritte zurück, die der Code senden
würde. Ein `outcome` von `nondeterminism` nennt die Sequenz und das
aufgezeichnete Ereignis, zu dem der Code nicht mehr passt. Führen Sie es gegen
exportierte Historien aus, bevor Sie eine Workflow-Änderung ausrollen.

## Was das SDK nicht bietet {#not-provided}

- Eine Replay-sichere Workflow-Uhr. Übergeben Sie Zeitpunkte als Argumente
  oder zeichnen Sie sie mit `ctx.sideEffect()` auf.
- Update-Handler, die auf dauerhafte Aufrufe warten, und Mitgliedszweige von
  Kombinatoren, die mehr als einen dauerhaften Aufruf ausführen; siehe
  [Updates](#updates) und [Parallele Gruppen und Auswahl](#parallel-groups).
- Saga-Hilfen,
  [Nachrichtenströme](../features/message-streams.md),
  [Workflow-Streams](./workflow-streams.md),
  [Service-Operationen](./service-operations.md),
  [Worker-Sitzungen](../features/worker-sessions.md),
  [Sticky Execution](../features/sticky-execution.md),
  [gestaffelte Patches](./staged-patches.md) und die Zeitplanhistorie.
- Aufrufe für [Redrive und Repair](../failures-and-recovery.md#redrive),
  Fingerabdrücke von Workflow-Definitionen, Ursachenketten von
  Aktivitätsfehlern und ein Test-Runner im Prozess mit gefälschten Aktivitäten.

Der [Capability Index](/docs/capabilities/) vergleicht die Unterstützung der
einzelnen SDKs.

## Weiterführende Informationen {#further-reading}

- [API-Referenz des TypeScript SDK](https://typescript.durable-workflow.com/)
- [Designnotizen](https://github.com/durable-workflow/sdk-typescript/tree/main/docs/design)
  zu Authoring-Modell, Worker, Client, Payloads und Paketierung
- [Aktivitätsoptionen der SDKs im Vergleich](./activity-options.md)
- [Selbst gehosteter Server](./server.md)
