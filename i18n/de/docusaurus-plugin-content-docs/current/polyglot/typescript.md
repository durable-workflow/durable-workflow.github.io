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

Neu bei Durable Workflow? Beginnen Sie mit dem
[Schnellstart](/docs/quickstart/#choose-one-language). Er startet einen Server
und führt in wenigen Minuten ein vollständiges TypeScript-Programm aus. Danach
ergänzt [Ihr zweiter Workflow](/docs/second-workflow/) Wiederholungen, ein
Signal, einen Worker-Neustart und eine Codeänderung.

## Die Sample App ausprobieren {#try-the-sample-app}

Die Anwendung [`typescript-fastify`](https://github.com/durable-workflow/sample-app/tree/main/apps/typescript-fastify) der Sample App ist eine
[Fastify](https://fastify.dev)-Anwendung, die ihren Workflow mit dem TypeScript SDK ausführt. Klonen Sie die
Sample App oder
[öffnen Sie sie in GitHub Codespaces](https://codespaces.new/durable-workflow/sample-app?quickstart=1&ref=main)
und führen Sie Folgendes aus:

<!-- docs-example id="sdk.typescript.sample-app-typescript-fastify" -->
```bash
scripts/dev typescript-fastify
```

Der Befehl startet einen lokalen Server und Waterline, danach die Anwendung und
ihren Worker. Die README der Anwendung nennt die Dateien, die Sie zuerst lesen
sollten, und `scripts/dev test typescript-fastify` führt das gemeinsame
Bestellfreigabe-Szenario gegen sie aus.

## Installation {#install}

Legen Sie in einem leeren Verzeichnis zuerst ein Projekt an. Mit `type=module`
liest Node.js Ihre Dateien als ES-Module:

```bash
npm init -y
npm pkg set type=module
```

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

Node.js führt TypeScript-Dateien ohne `tsconfig.json` aus. Für Ihren Editor und
für Typprüfungen mit `npx tsc` installieren Sie zwei Pakete und speichern diese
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

Hat Ihr Projekt einen Build, der JavaScript schreibt, ersetzen Sie `noEmit`
durch `outDir` und `allowImportingTsExtensions` durch
`"rewriteRelativeImportExtensions": true`.

Jeder Teil des SDK hat einen eigenen Einstiegspunkt:

| Import | Wofür |
| --- | --- |
| `@durable-workflow/sdk/workflow` | Workflows, Aktivitäten, Signale, Abfragen und Updates definieren und Workflow-Code gegen `WorkflowContext` schreiben |
| `@durable-workflow/sdk/worker` | Einen Worker betreiben und Aktivitäten implementieren |
| `@durable-workflow/sdk/client` | Workflows starten und ihnen Signale, Abfragen und Updates senden |
| `@durable-workflow/sdk/testing` | Einen Workflow ohne Server testen und aufgezeichnete Historien wiedergeben |
| `@durable-workflow/sdk` | Alles oben Genannte, dazu der Payload-Codec und `ApplicationFailure` |

Das SDK spricht Worker-Protokoll `1.20` und Control-Plane-Version `2` und
braucht daher einen Server, der Worker-Protokoll `1.20` oder neuer anbietet. Ein
Worker sendet `1.21` nur bei den Anfragen, die einen [Ziel-Build für
Continue-as-new](#continue-as-new) mitführen, und verwendet `1.24` für die
Workflow-Tasks eines Workers mit [gestaffelten
Patches](../features/versioning.md#staged-patches). Die [Platform Conformance
Suite](/docs/platform-conformance/) hält fest, gegen welchen Server jedes
Release qualifiziert ist, und [Welche Versionen
zusammenpassen](/docs/compatibility/) nennt die unterstützten Versionen.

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
  await ctx.sleep(5); // a durable timer, in whole seconds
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
- Lesen Sie die Zeit mit `ctx.now()`, nicht mit `Date.now()`. Siehe
  [Workflow-Zeit](#workflow-time).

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
process.once('SIGINT', () => shutdown.abort()); // Ctrl+C
process.once('SIGTERM', () => shutdown.abort());
await worker.run({ signal: shutdown.signal });
```

`worker.run()` registriert den Worker mit seiner Laufzeitumgebung
(`typescript`), der SDK-Version, einer optionalen `buildId`, den Wire-Namen
sowie den Signalen, Abfragen und Updates, die jeder Workflow deklariert.
Danach fragt er ab, bis das Signal abbricht. Beim Herunterfahren lässt er
laufende Arbeit auslaufen und meldet sich ab. Ein Worker, dem der Server mit
`unsupported_protocol_version` antwortet, stoppt, weil ein erneuter Versuch daran
nichts ändert. Er stoppt auch, wenn sein Token beim Start mit `401` oder `403`
abgelehnt wird. Geschieht das später, protokolliert er einen Fehler und versucht
es weiter. Er stoppt, wenn eine Art von Anfrage `refusedTokenTimeout` Sekunden
lang abgelehnt wurde.

Zu den Worker-Optionen gehören:

| Option | Standardwert | Bedeutung |
| --- | --- | --- |
| `maxConcurrentWorkflowTasks` | `4` | Workflow-Tasks, die der Worker gleichzeitig ausführt. |
| `maxConcurrentActivityTasks` | `8` | Aktivitäts-Tasks, die der Worker gleichzeitig ausführt. |
| `stickyCacheSize` | `100` | Warme Runs, die dieser Prozess zwischen Tasks behält. `0` behält keine und schaltet [Sticky Execution](../features/sticky-execution.md) aus. |
| `stickyCacheTtlSeconds` | `300` | Wie lange der Server diesen Worker nach einem Task als Sticky-Inhaber eines Runs behandelt, 1 bis 3.600 Sekunden. |
| `workerSessions` | aus | Hält [Worker-Sitzungen](#worker-sessions). `true` oder `capabilities` und `maxConcurrentSessions` (10). |
| `supportedPatchIds` | aus | Die [gestaffelten Patches](../features/versioning.md#staged-patches), die der Code dieses Workers unterstützt. |
| `buildId` | | Die Build-ID, die der Worker registriert, für [Build-ID-Rollouts](./worker-build-id-rollout.md). |
| `longs` | `'number'` | `'bigint'` dekodiert jeden Avro-Long als `bigint`. |
| `externalPayloads` | aus | Lagert große Payloads aus; siehe [Payloads](#payloads). |
| `unhandledRejections` | `'task'` | Was geschieht, wenn Workflow- oder Aktivitätscode ein abgelehntes Promise zurücklässt. Siehe [Unbehandelte Ablehnungen](#unhandled-rejections). |
| `activityShutdownGraceMs` | `25000` | Wie viele Millisekunden laufende Aktivitäten noch haben, um fertig zu werden, wenn der Worker gestoppt wird. Siehe den Absatz unter der Tabelle. |
| `refusedTokenTimeout` | `300` | Wie viele Sekunden ein laufender Worker es weiter versucht, wenn der Server sein Token ablehnt. `0` stoppt bei der ersten Ablehnung. |
| `changedArguments` | `'off'` | Was geschieht, wenn geänderter Code einem aufgezeichneten Schritt [andere Argumente](../features/versioning.md#test) gibt. `'warn'` protokolliert es, und `'block'` hält den Run an, bis Sie ihn reparieren. |
| `logger` | | Empfängt die Ereignisse `debug`, `info`, `warn` und `error` des Workers sowie die `ctx.logger`-Einträge des Workflow-Codes. Standardmäßig geht alles außer `debug` an die Standardfehlerausgabe. `{}` gibt nichts aus. |

Wenn der Worker gestoppt wird, haben laufende Aktivitäten 25 Sekunden Zeit, um
fertig zu werden. Danach wird ihr `ctx.signal` abgebrochen. Eine Aktivität, die
deshalb aufhört, schlägt fehl, und ihre Wiederholungsrichtlinie entscheidet, ob
sie noch einmal läuft. Wenn nicht, sieht der Workflow den Fehler, und eine Saga
kompensiert. Ändern Sie die Zeit mit `activityShutdownGraceMs`, und halten Sie sie
ein paar Sekunden unter der Zeit, nach der Ihre Plattform den Prozess beendet. In
Kubernetes ist das `terminationGracePeriodSeconds`, standardmäßig 30 Sekunden.

Das Ergebnis einer fertigen Aktivität muss den Server noch erreichen. Antwortet
der Server nicht, während der Worker stoppt, wiederholt der Worker die Meldung,
bis die 25 Sekunden vorbei sind. Bei einer Aktivität, die erst im letzten Moment
fertig wurde, macht er bis zu 5 Sekunden länger weiter. Geht das
Ergebnis verloren, protokolliert der Worker die Aktivität, ihren Workflow und den
Versuch, und `worker.run()` wird mit einem `ActivityOutcomesLostError` abgelehnt,
sodass der Prozess mit einem Fehler endet. Der Server lässt die Aktivität dann
noch einmal laufen, wenn ihre Wiederholungsrichtlinie einen weiteren Versuch
erlaubt.

Der Worker hält warme Runs in einem begrenzten prozesslokalen Cache. Übernimmt
er den nächsten Task eines Runs, sendet der Server nur die seitdem
aufgezeichneten Ereignisse. Jeder andere Worker der Queue kann diesen Task
ebenfalls übernehmen und gibt dann die gesamte Historie wieder.

### Unbehandelte Ablehnungen {#unhandled-rejections}

Warten Sie auf jedes Promise, das Ihr Code erzeugt, oder ergänzen Sie ein
`catch`. Standardmäßig beendet Node.js den Prozess, wenn ein Promise abgelehnt
wird und die Ablehnung unbehandelt bleibt. Der Worker verhindert das für den
Code, den er ausführt. Er protokolliert den Fehler mit seinem Stack, und nur der
Task, aus dem der Fehler stammt, schlägt fehl:

- **Workflow-Code:** Der Workflow-Task schlägt fehl. Der Server bietet ihn in
  wachsenden Abständen erneut an, sodass der Run weiterläuft, sobald Sie eine
  korrigierte Version bereitstellen.
- **Aktivitätscode:** Läuft die Funktion noch, schlägt der Versuch fehl, und die
  Wiederholungsrichtlinie der Aktivität entscheidet, ob die Aktivität erneut
  ausgeführt wird. Eine spätere Ablehnung geht an Node.js, das dann den Prozess
  beendet.

Das geschieht auch, wenn der Workflow zuerst auf etwas anderes wartet. Hier
bleibt die Ablehnung von `p` während der Wartezeit unbehandelt:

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

Starten Sie die Funktion erst nach der Wartezeit, oder geben Sie dem Promise
sofort ein `catch`. Ein Promise, das eine `ctx`-Methode wie `ctx.activity()`
zurückgibt, braucht beides nicht.

Ablehnungen im übrigen Prozess gehen wie gewohnt an Node.js. Mit
`unhandledRejections: 'process'` gilt das auch für die des Workers. Ein Fehler,
der in einem `setTimeout`- oder Ereignis-Callback geworfen wird, ist keine
Ablehnung und beendet den Prozess immer.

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
- `ctx.lastHeartbeatCheckpoint()` gibt die letzten Heartbeat-Details zurück,
  die ein früherer Versuch aufgezeichnet hat, sodass ein erneuter Versuch dort
  fortsetzen kann, oder `null` beim ersten Versuch und bei einem erneuten
  Versuch, dessen frühere Versuche keine Details aufgezeichnet haben.

Werfen Sie `ApplicationFailure`, um einen portablen Fehlertyp, ein
Nicht-wiederholbar-Flag und Details zu melden. Andere SDKs sehen denselben Typ
und dieselbe Meldung. Wie Sie dem Workflow mitteilen, warum es dazu kam, steht
unter [Fehlerursachen](#failure-causes).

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

Der Worker deklariert `activity_heartbeat_resume`, wenn der Server es anbietet
(Native 3.71.0 und neuer), und der Server führt den Checkpoint dann im Claim
jedes erneuten Versuchs mit. Der Checkpoint hat `details()`, das eine frische
Kopie zurückgibt, und `acknowledgedAt`, den Zeitpunkt, zu dem der Server den
Heartbeat aufgezeichnet hat. Wenn der Claim keine Checkpoint-Informationen
mitführt, was in einer lokalen Aktivität immer der Fall ist, wirft
`lastHeartbeatCheckpoint()` den Fehler `ActivityHeartbeatResumeUnavailable`.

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

Siehe [Ab dem letzten Heartbeat fortsetzen](../features/heartbeats.md#acknowledged-checkpoint).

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
| `workerSession` | `worker_session`; siehe [Worker-Sitzungen](#worker-sessions) |

[Aktivitätsoptionen der SDKs im Vergleich](../defining-workflows/activities.md#options) stellt diese Optionen
den anderen SDKs gegenüber.
Ohne Wiederholungsrichtlinie bekommt eine Aktivität
[einen Versuch](../defining-workflows/activities.md#options).

### Fehlerursachen {#failure-causes}

Geben Sie einem `ApplicationFailure` eine `FailureCause` als `cause` mit. Diese
Ursache kann wiederum eine eigene Ursache haben und so weiter. Der Workflow
findet die Typen und Meldungen aller Ursachen in `causes` des `ActivityFailure`,
den er abfängt, die unmittelbare Ursache zuerst:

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

Ursachen entscheiden nie über Wiederholungen. Sie brauchen eine
Server-Einstellung, die standardmäßig ausgeschaltet ist; ohne diese kommt der
Fehler ohne Ursachen an. Eine `cause` anderer Art bleibt im Worker, und die
Ursachen einer lokalen Aktivität werden nicht gesendet. Siehe
[Ursachenketten von Aktivitätsfehlern](/docs/failures-and-recovery#activity-failure-cause-chains).

### Lokale Aktivitäten {#local-activities}

`ctx.localActivity(reference, ...args)` führt eine kurze Aktivität während des
Workflow-Tasks im Workflow-Worker aus, ohne Aktivitäts-Task. Dafür braucht der
Server die Fähigkeit `local_activities`. Eine lokale Aktivität läuft nur im
Root-Scope und außerhalb von Kombinatoren und akzeptiert weder `taskQueue`
noch `scheduleToStartTimeout`. Jeder erneute Versuch wartet seinen Backoff ab,
während er den Workflow-Task hält, und ein verlorener Worker führt die
Aktivität ab Versuch 1 erneut aus. Halten Sie lokale Aktivitäten daher kurz und
idempotent. Verwenden Sie `ctx.activity()` für lange Wiederholungspläne.

### Worker-Sitzungen {#worker-sessions}

Eine [Worker-Sitzung](../features/worker-sessions.md) führt eine Folge von
Aktivitäten auf dem einen Worker aus, der ihr Lease hält. Setzen Sie
`workerSession` in den Optionen jeder Aktivität und `workerSessions` an den
Workern, auch an denen, die den Workflow ausführen. Die Felder der Sitzung sind
`id`, `taskQueue`, `requirements`, `leaseSeconds`, `ttlSeconds` und
`maxConcurrentActivities`. `mustExist: true` führt die Aktivität nur in einer
Sitzung aus, die bereits existiert, und `noReacquire: true` verhindert, dass
ein anderer Worker die Sitzung übernimmt.

Der Worker erneuert seine Sitzungen, auch während er laufende Arbeit auslaufen
lässt, und schließt sie, wenn er herunterfährt. In einer Aktivität nennt
`ctx.info.workerSessionId` die Sitzung, und `ctx.closeWorkerSession(reason)`
schließt sie, bevor das Ergebnis des Versuchs gemeldet wird. Verliert der
Worker die Sitzung, bricht `ctx.signal` mit dem Grund `session_lost` ab.
`client.workerSessions()` listet die Sitzungen des Namespace auf, und
`client.workerSession(id)` beschreibt eine einzelne.

## Einen Workflow mit dem Client starten {#client}

`Client` ist der Control-Plane-Client. Er startet Workflows und gibt ein an den
Run gebundenes `WorkflowHandle` zurück.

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

Um beide Dateien mit dem lokalen Server aus dem [Schnellstart](/docs/quickstart/)
auszuführen, starten Sie den Worker in einem Terminal. Strg+C stoppt ihn:

```bash
DW_WORKER_TOKEN=dev-token node worker.ts
```

Starten Sie den Client in einem anderen. Er gibt den Beleg nach etwa fünf
Sekunden aus:

```bash
DW_OPERATOR_TOKEN=dev-token node client.ts
```

`client.start()` akzeptiert außerdem `runTimeoutSeconds`,
`timeoutCleanupSeconds` (siehe [Timeout-Cleanup](#timeout-cleanup)),
`duplicatePolicy`, `businessKey`, `memo` und `searchAttributes`. Mit `duplicatePolicy: 'fail'`,
dem Standard, wird ein zweiter Start mit derselben Workflow-ID mit einem
`ServerError` abgelehnt, dessen `reason` `instance_already_started` ist, auch wenn
der Run schon geschlossen ist. `'use-existing'` gibt den Run zurück, wenn er noch
offen ist. `handle.result()` wartet auf das Ende des Runs, folgt Continue-as-new bis zum
aktuellen Run und wirft `WorkflowFailedError` oder `WorkflowClosedError`, wenn
der Run nicht abgeschlossen wurde. `client.handle(workflowId, runId?)` gibt ein
Handle für einen Run zurück, den ein anderer Prozess gestartet hat.

`handle.result({ timeoutMs: 30_000 })` wartet höchstens 30 Sekunden und wirft dann
einen `ResultTimeoutError`. Der Run läuft weiter. Wenn kein Worker der Task Queue den
Workflow oder die nächste Aktivität ausführt, oft wegen eines Tippfehlers im Namen,
gibt der Client nach 5 Sekunden eine Warnung aus und nach 30 Sekunden noch einmal.
Mit der Option `logger` von `Client` leiten Sie sie um.

Ein Handle bricht den Run außerdem ab, terminiert ihn, liest seine Historie
mit `handle.history()`, hängt Nachrichten an seine
[Nachrichtenströme](#message-streams) an und
[setzt ihn per Redrive fort oder repariert ihn](#redrive-and-repair).
`client.createSchedule()` legt einen Zeitplan an und gibt ein `ScheduleHandle`
zurück, das ihn beschreibt, aktualisiert, pausiert,
fortsetzt, auslöst, nachholt und löscht und mit `history()` seine
Audit-Historie liest.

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

### Namespaces {#namespaces}

Der Client verwaltet Namespaces mit einem `admin`-Token:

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

`createNamespace()` bewahrt geschlossene Runs 30 Tage lang auf, sofern Sie
`retentionDays` nicht setzen. In `updateNamespace()` setzt der Wert `null` ein
Aktivitäts-Timeout auf den Standardwert des Servers zurück oder hebt das
jeweilige Workflow-Maximum auf. `describeNamespace(name)` liest einen einzelnen
Namespace. `deleteNamespace(name)` löscht den Namespace und alles darin,
einschließlich offener Runs, und lässt sich nicht rückgängig machen.

### Timeout-Cleanup {#timeout-cleanup}

`timeoutCleanupSeconds` (1 bis 86.400) an `client.start()`,
`client.signalWithStart()` und `ctx.child()` reserviert das Ende des
Ausführungs- oder Run-Timeouts für das Aufräumen. Zur Arbeitsfrist wird der
Aufruf, auf den der Workflow wartet, mit einem `CancelledError` abgelehnt,
dessen `cancellationCause` `'timeout'` ist. Der Workflow kann aufräumen, etwa
die Kompensationen seiner [Saga](#sagas) ausführen, und der Run wird danach
mit Timeout geschlossen.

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

Der Client setzt Timeout und Budget, wenn er den Run startet:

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

Das Budget braucht `executionTimeoutSeconds` oder `runTimeoutSeconds`, jeweils
länger als das Budget, und der Client prüft es vor dem Senden. Der Server lässt
den Start nur zu, wenn ein aktiver Worker an der Task Queue Timeout-Cleanup
ankündigt, was jeder TypeScript-Worker tut, der Workflows ausführt; andernfalls
wirft der Start `TimeoutCleanupNotSupportedError` mit der `taskQueue`, und es
wird nichts gestartet. Siehe
[Fristgesteuertes Cleanup](../features/timeouts.md#timeout-cleanup).

### Redrive und Repair {#redrive-and-repair}

`handle.redrive({ requestId })` setzt einen gescheiterten Run in einem neuen
Run fort, der die Ergebnisse der Schritte vor dem Fehler wiederverwendet, und
`handle.repair()` stellt einen offenen Run wieder her, dessen Workflow-Task
verloren gegangen oder blockiert ist. Redrive braucht ein Handle auf den
gescheiterten Run, und der Run muss von einem Workflow gestartet worden sein,
der mit einer `revision` definiert ist:

```ts title="redrive.ts"
import { defineActivity, defineWorkflow } from '@durable-workflow/sdk/workflow';

const charge = defineActivity<[orderId: string], string>('orders.charge');

export const checkout = defineWorkflow(
  'orders.checkout',
  async (ctx, orderId: string) => ctx.activity(charge, orderId),
  { revision: 'v2' },
);
```

Ein eigenes Programm setzt einen Run per Redrive fort oder repariert ihn:

```ts title="redrive-order.ts"
import { Client } from '@durable-workflow/sdk/client';

const client = new Client({ endpoint: 'http://localhost:8080', token: process.env.DW_OPERATOR_TOKEN });

const redriven = await client.handle('order-45', 'run-id-of-the-failed-run').redrive({ requestId: 'incident-42' });
console.log(redriven.runId, redriven.resumeStepSequence);

const repaired = await client.handle('order-46').repair();
console.log(repaired.outcome); // 'repair_dispatched' or 'repair_not_needed'
```

Eine Revision besteht aus 1 bis 128 ASCII-Buchstaben, Ziffern, Punkten,
Unterstrichen oder Bindestrichen und beginnt mit einem Buchstaben oder einer
Ziffer. Der Worker registriert sie als Fingerabdruck der Workflow-Definition
`revision:v1:<revision>`, denselben Fingerabdruck, den ein Go-Worker für
dieselbe Revision registriert. Native zeichnet den Fingerabdruck bei jedem Run
auf, den es startet, und vergleicht ihn vor einem Redrive. Behalten Sie die
Revision bei, wenn sich der Code kompatibel ändert, etwa bei einem Refactoring
oder einem Neubau, und ändern Sie sie, wenn der Code bestehende Historien
anders wiedergeben würde. Ein ohne Revision definierter Workflow registriert
keinen Fingerabdruck, und der Server lehnt ein Redrive seiner Runs mit
`workflow_definition_unavailable_or_changed` ab.

Die `RedriveReceipt` enthält `sourceRunId`, `runId`, `resumeStepSequence`,
`taskId` und ein `handle` auf den neuen Run; ein Redrive eines Runs, der
bereits per Redrive fortgesetzt wurde, gibt dessen neuen Run zurück.
`handle.repair()` repariert den Run, den das Handle auswählt, oder den
aktuellen Run, wenn das Handle keine Run-ID hat, und seine `RepairReceipt`
enthält `runId`, `commandId`, `outcome` und das `definitionRouting` des
Servers. Ablehnungen sind ein `ServerError` mit dem Grund des Servers. Keine
der beiden Anfragen wird wiederholt. Siehe
[Einen fehlgeschlagenen Lauf per Redrive fortsetzen](../failures-and-recovery.md#redrive)
und [Repair](../failures-and-recovery.md#repair).

## Signale {#signals}

Ein Workflow deklariert die akzeptierten Signale in `defineWorkflow` und wartet
dann mit `ctx.waitForSignal()` auf eines oder behandelt jedes mit
`ctx.setSignalHandler()`. Der Server lehnt ein Signal ab, das der Worker nicht
deklariert hat.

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

Registrieren Sie `review` im Worker. Ein Client ist ein eigenes Programm:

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

`client.signalWithStart()` braucht die Server-Fähigkeit `signal_with_start`;
siehe [Workflow-Signale](../features/signals.md#signal-with-start).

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

## Nachrichtenströme {#message-streams}

Ein Nachrichtenstrom ist ein geordneter, deduplizierter Posteingang eines
Workflows. Ein Produzent hängt Nachrichten mit
`handle.appendMessage(stream, messageId, ...args)` an, und Workflow-Code liest
sie mit `ctx.messageStream(stream).receive(maxItems)` oder `.receiveOne()`.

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

Der Client hängt Nachrichten aus seinem eigenen Programm an:

```ts title="append-message.ts"
import { Client } from '@durable-workflow/sdk/client';

const client = new Client({ endpoint: 'http://localhost:8080', token: process.env.DW_OPERATOR_TOKEN });
const receipt = await client.handle('ticket-9').appendMessage('chat-turns', 'turn-1', { text: 'Where is my order?' });
console.log(receipt.position, receipt.duplicate);
```

Der Server gibt jeder Nachricht die nächste Position des Stroms und verwirft
eine wiederholte Nachrichten-ID: Dieselbe ID mit denselben Argumenten erneut
anzuhängen gibt die ursprüngliche Position mit `duplicate: true` zurück und
stellt nichts zu; mit anderen Argumenten ist es ein `ServerError` mit dem Grund
`message_identity_conflict`. Ein Empfang gibt jede Nachricht genau einmal in
Positionsreihenfolge zurück, über Replay, einen ersetzten Worker und
Continue-as-new hinweg. Er wird für sich allein erwartet, nicht als Mitglied
von `ctx.all()` oder `ctx.race()`. Namen von Strömen bestehen aus 1 bis 128 und
Nachrichten-IDs aus 1 bis 191 Buchstaben, Ziffern, `.`, `_`, `:` oder `-`, was
vor dem Senden geprüft wird, und die Argumente werden immer inline gesendet.
Siehe [Nachrichtenströme](../features/message-streams.md).

## Workflow-Streams {#workflow-streams}

Ein Workflow schreibt Fortschritt, Logzeilen oder die Tokens eines Modells in
einen benannten Ausgabestream, und Clients lesen ihn, während der Workflow läuft:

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

Die Schleife wartet auf das erste Element des Streams, dann auf neue, und endet,
wenn der Stream geschlossen oder der Workflow erfolgreich abgeschlossen wird.
Scheitert der Workflow vorher oder wird er vorher abgebrochen, wirft die Schleife
den Fehler, den auch `handle.result()` wirft. Hat der Erzeuger den Stream mit
`ctx.failWorkflowStream()` beendet, wirft sie einen `WorkflowStreamFailedError`.
Geht ein Run per Continue-as-new in einen neuen über und lässt den Stream offen,
macht die Schleife mit dem Stream des nächsten Runs weiter.

- **Nach einem Neustart weiterlesen:** Offsets beginnen in jedem Run bei 0.
  Speichern Sie `item.runId` und `item.offset` zusammen mit der Wirkung des
  Elements. Lesen Sie dann weiter mit
  `client.handle(workflowId, runId).workflowStream('progress').items({ from: offset + 1 })`.
- **Replay** schreibt ein Element nicht noch einmal.
- **Große Elemente:** Ein Element, das der Server in externem Speicher ablegt, hat
  eine `payloadReference` anstelle seines `payload`.

Zustellung, Grenzen und die anderen SDKs beschreibt
[Workflow-Streams](./workflow-streams.md).

## Abfragen {#queries}

Ein Abfrage-Handler liest den Workflow-Zustand und gibt synchron einen Wert
zurück. Ein Abfrage-Task gibt die Historie des Runs in einem frischen Run
wieder und ruft den Handler auf, daher darf ein Handler den Zustand nicht
ändern.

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

Der Client fragt aus seinem eigenen Programm ab:

```ts title="query-cart.ts"
import { Client } from '@durable-workflow/sdk/client';
import { itemCount } from './queries.ts';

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

Der Client sendet Updates aus seinem eigenen Programm:

```ts title="update-order.ts"
import { Client } from '@durable-workflow/sdk/client';
import { addItem, close, order } from './updates.ts';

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

### Workflow-Zeit {#workflow-time}

`ctx.now()` gibt ein `Date` zurück, das bei jedem Replay gleich ist. Workflow-Code
kann es daher mit einer Frist vergleichen:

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

Die Uhr beginnt mit der Startzeit des Runs. Danach rückt sie mit jedem Ergebnis
vor, das der Workflow erhält: dem einer Aktivität, eines Timers, eines
Child-Workflows, einer Service-Operation oder eines Timeouts. Nach
`ctx.waitForSignal()` zeigt sie die Zeit, zu der das Signal eingetroffen ist, es
sei denn, der Workflow hatte schon ein Ergebnis mit einer späteren Zeit
erhalten. Nach einer Gruppe zeigt sie die Zeit des Mitglieds, das zuletzt fertig
wurde, und nach einem Rennen den Zeitpunkt, zu dem es entschieden wurde.

- Eine Bedingung, die wahr geworden ist, der Handler eines Signals, ein
  Seiteneffekt und eine lokale Aktivität stellen sie nicht weiter. Um die Zeit
  nach einem davon aufzuzeichnen, verwenden Sie
  `await ctx.sideEffect(() => Date.now())`.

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
`cancellationPolicy`, `executionTimeoutSeconds`, `runTimeoutSeconds`,
`retryPolicy` und `timeoutCleanupSeconds` (siehe
[Timeout-Cleanup](#timeout-cleanup)). Der Server lehnt eine Child-Workflow-ID
ab, die ein anderer Workflow im Namespace bereits verwendet hat
(`child_workflow_id_unavailable`). Leiten Sie sie aus etwas ab, das für den Run
eindeutig ist, oder lassen Sie sie weg, dann vergibt der Server eine.

`retryPolicy` akzeptiert `maxAttempts`, `backoffSeconds` und
`nonRetryableErrorTypes` und wird wie die Wiederholungsrichtlinie einer
Aktivität geprüft. Nach jedem wiederholbaren Fehler startet der Server einen
neuen Run derselben Child-Workflow-ID, und der Parent-Workflow sieht nur das
Ergebnis oder den Fehler des letzten Runs. Ein neues Child mit einer Richtlinie
braucht die Server-Fähigkeit `child_workflow_retry_policy`; fehlt sie, lehnt
das SDK es ab, bevor es etwas sendet.

### Service-Operationen {#service-operations}

Ein Workflow ruft eine Operation auf, die ein anderer Namespace veröffentlicht,
und erhält ihr Ergebnis:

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

`ctx.startServiceOperation()` gibt die ID des Aufrufs zurück, sobald der Aufruf
angenommen ist, und wartet nicht auf das Ergebnis. `duplicatePolicy` legt fest,
was geschieht, wenn der Workflow, den die Operation startet, bereits läuft:
`'fail'`, der Standard, oder `'use-existing'`, um auf diesen Run zu warten. Wie
Sie eine Operation veröffentlichen, beschreibt
[Namespace-übergreifende Service-Aufrufe](./service-operations.md).

### Continue-as-new {#continue-as-new}

`ctx.continueAsNew(args, { workflowType, taskQueue, targetBuild })` schließt
den Run und startet einen frischen Run mit derselben Workflow-ID.
`handle.result()` im Client folgt der Kette bis zum letzten Run.
`targetBuild: 'promoted'` startet den nächsten Run auf dem promoteten Build der
Task Queue, und `'inherited'`, der Standard des Servers, behält den Build dieses
Runs. Hat die Queue keinen promoteten Build, lässt der Worker den Workflow-Task
mit `promoted_build_unavailable` scheitern, und der Server wiederholt ihn
später. Siehe
[Auf einem promoteten Build fortsetzen](../features/continue-as-new.md#continue-on-a-promoted-build).

`ctx.historyBudget()` liest Ereignisanzahl, Größe, Fan-out und Druck des Runs
vom Server und zeichnet den gelesenen Wert als Seiteneffekt auf, sodass eine
Schleife, die auf Empfehlung des Servers fortsetzt, beim Replay genauso
entscheidet:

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

Jeder Aufruf zeichnet einen gelesenen Wert auf. Siehe
[Historienbudget](../features/continue-as-new.md#history-budget).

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

Ist ein Mitglied beim Beginn des Rennens schon entschieden, gewinnt es sofort,
und das Rennen startet nichts. Das ist ein Signal, das schon eingetroffen ist,
oder eine Bedingung, die wahr ist. Eine Zahlung im Rennen mit einer Stornierung
startet also nicht, wenn die Stornierung schon da ist. Sind beide entschieden,
gewinnt das zuerst genannte Mitglied.

Auf das Mitglied, das verloren hat, können Sie weiterhin warten. Wurde es noch
nie gestartet, startet es dann, und `waitForSignal()` oder `condition()` wartet
von Neuem.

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
Siehe [Abbruch](../features/cancel-and-terminate.md).

Wird der Run abgebrochen, während der Workflow in einem Abbruch-Scope wartet,
startet ein einfacher Aufräumaufruf nach dem Scope nie.
`ctx.cancellationShield(body)` hält den Abbruch des Runs zurück, während `body`
läuft. Verwenden Sie es, um nach einem Scope aufzuräumen. Siehe
[Bereinigung rund um einen Bereich](../features/cancel-and-terminate.md#cleanup-around-scope). Seit dem
TypeScript-SDK 0.5.1 schützt es auch einen Scope, den Sie darin öffnen.

## Sagas {#sagas}

`ctx.saga()` gibt eine `Saga` zurück. Registrieren Sie nach jedem erfolgreichen
Vorwärtsschritt eine Kompensation, mit `addCompensation(activity, ...args)`
oder `addCompensation(name, fn)`, wobei `fn` den Workflow-Kontext erhält und
eigene dauerhafte Aufrufe ausführt. `saga.run(forward)` führt `forward` mit
der Saga aus und kompensiert, wenn es wirft, und wirft dann erneut;
`saga.compensate(failure)` tut dasselbe für einen Fehler, den Sie selbst
abgefangen haben.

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

Kompensationen laufen in umgekehrter Registrierungsreihenfolge, eine nach der
anderen, im Root-Scope und mit zurückgehaltenem Abbruch des Runs, sodass ein
abgebrochener Run oder Scope trotzdem kompensiert. Die erste Kompensation, die
scheitert, stoppt die übrigen mit einem `SagaCompensationFailed`, das den
`initiatingFailure`, den `compensationFailure` sowie Name, Aktivitätstyp und
Registrierungsreihenfolge der Kompensation enthält. Die Saga lebt im Speicher
des Workflows und zeichnet selbst nichts auf; das Replay baut sie neu auf.
Siehe [Sagas](../features/sagas.md).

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
- `ctx.deprecatePatch(changeId)` ersetzt `ctx.patched(changeId)` an derselben
  Stelle, sobald kein offener Run mehr den alten Zweig nimmt und Sie ihn
  löschen. Ein neuer Run zeichnet denselben Marker auf, und Runs, die ihn
  aufgezeichnet haben, werden weiterhin wiedergegeben. Es liefert keine
  Entscheidung.
- `ctx.scheduleOrigin()` gibt die Zeitplanauslösung zurück, die den Run
  gestartet hat (`scheduleId`, `occurrenceTime` und `triggerNumber`), gelesen
  aus ihrem aufgezeichneten Ereignis `ScheduleTriggered`, oder `null`, wenn kein
  Zeitplan ihn gestartet hat. Siehe
  [Das Vorkommen im Workflow-Code lesen](../features/schedules.md#reading-the-occurrence).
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

Sobald kein offener Run mehr den alten Zweig nimmt, löschen Sie ihn und
behalten den Änderungspunkt:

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

Damit ein Operator einen Patch einschalten kann, nachdem jeder Worker ihn hat,
führen Sie dessen Änderungs-ID in `supportedPatchIds` des Workers auf.
`ctx.patched()` folgt dann dem Rollout, den
[Gestaffelte Patches](../features/versioning.md#staged-patches) beschreibt. Eine gestaffelte
Änderungs-ID lässt sich nicht mit `ctx.getVersion()` verwenden.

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
| `ActivityFailure` | Workflow-Code | Eine Aktivität ist nach ihren Wiederholungen gescheitert. `failureType`, `nonRetryable`, `details`, `timeoutKind` und [`causes`](#failure-causes) beschreiben den Fehler. |
| `ServiceOperationFailure` | Workflow-Code | Eine [Service-Operation](#service-operations) ist gescheitert, wurde abgelehnt oder abgebrochen. `failureType`, `outcome` und `closedReason` beschreiben den Fehler. |
| `ChildWorkflowFailure` | Workflow-Code | Ein Child-Workflow ist gescheitert, wurde abgebrochen oder terminiert. |
| `CancelledError` | Workflow-Code | Ein Scope oder der Run wurde beim erwarteten Aufruf abgebrochen. `cancellationCause` ist `'timeout'`, wenn das [Timeout-Cleanup](#timeout-cleanup) des Runs begonnen hat. |
| `SagaCompensationFailed` | Workflow-Code | Eine Kompensation einer [Saga](#sagas) ist gescheitert. |
| `ActivityHeartbeatResumeUnavailable` | Aktivitäten | Der Claim des Versuchs führt keine Informationen zum Heartbeat-Checkpoint mit. |
| `WorkflowFailedError` | Client | Der Run ist gescheitert. |
| `WorkflowClosedError` | Client | Der Run wurde abgebrochen, terminiert oder hat sein Timeout überschritten. |
| `WorkflowQueryFailedError` | Client | Die Abfrage hatte keinen Handler, oder ihr Handler hat geworfen. |
| `WorkflowUpdateFailedError` | Client | Das Update ist gescheitert oder wurde abgelehnt. |
| `WorkflowStreamFailedError` | Client | Der Erzeuger hat den [Stream](#workflow-streams), den der Client liest, mit einem Fehler beendet. `reason` ist der vom Erzeuger angegebene Grund. |
| `ActivityOutcomesLostError` | `worker.run()` | Der Worker wurde gestoppt, während der Server nicht antwortete, und das Ergebnis einer fertigen Aktivität ist verloren. `activities` nennt jede betroffene Aktivität. |
| `UnsupportedWorkflowPatchError` | `replay()` | Die Historie enthält einen [gestaffelten Patch](../features/versioning.md#staged-patches), den `stagedPatchIds` nicht aufführt. |
| `TimeoutCleanupNotSupportedError` | Client | Kein aktiver Worker an der Task Queue kündigt Timeout-Cleanup an, daher wurde der Start abgelehnt. |
| `ServerError`, `TransportError` | Client und Worker | Der Server hat eine Anfrage abgelehnt, oder sie konnte nicht gesendet oder gelesen werden. |

Ein Workflow, der wirft, lässt seinen Run scheitern. Eine Form, die das
Protokoll nicht ausdrücken kann, etwa ein ungruppiertes nebenläufiges Warten,
lässt stattdessen den Workflow-Task mit einer typisierten Ablehnung scheitern.
Der Run bleibt offen. Stellen Sie korrigierten Code bereit und
[reparieren Sie dann den Run](../features/versioning.md#blocked-run).

## Wenn etwas nicht funktioniert {#troubleshooting}

| Was Sie sehen | Was Sie tun |
| --- | --- |
| `Cannot use import statement outside a module` | Führen Sie `npm pkg set type=module` aus. |
| `HTTP 401 (unauthorized)` | Geben Sie das Token an, mit dem der Server gestartet wurde. |
| `no answer from http://...` | Unter dieser Adresse, dem `endpoint`, läuft der Server nicht. |
| `HTTP 409 (instance_already_started)` | Starten Sie jeden Workflow mit einer neuen `workflowId`. |
| `workflow "..." waits: no worker ...` | Die Namen in der Meldung stimmen nicht überein: die `taskQueue` oder der Name des Workflows oder der Aktivität. |
| Der Client wartet, und der Worker gibt `workflow task failed` aus | Beheben Sie, was die Meldung nennt, und starten Sie den Worker neu. Der Run läuft von selbst weiter. |
| `workflow task failed` mit `NondeterminismError` | Sie haben den Code eines Workflows geändert, der offene Runs hat. Behalten Sie die alten Schritte für diese Runs mit [`ctx.patched()`](../features/versioning.md) bei, starten Sie den Worker neu und [reparieren Sie den Run](../features/versioning.md#blocked-run). |
| Der Worker gibt `activity attempt failed` aus | `next` in der Meldung sagt, ob ein weiterer Versuch folgt. Die `retryPolicy` der Aktivität legt fest, wie viele Versuche sie hat. |

## Workflows im Prozess testen {#in-process-tests}

`WorkflowTestEnvironment` führt einen Workflow in Ihrem Test aus, ohne Server und
ohne Worker. Wartezeiten kosten keine Zeit, weil die Uhr der Umgebung zum nächsten
Timer springt:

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

- `mockActivity()` ersetzt eine Aktivität. Echte Implementierungen übergeben Sie
  in `activities`. Wiederholungen und Timeouts richten sich nach den Optionen der
  Aktivität, und mit `{ takesSeconds: 40 }` dauert eine gefälschte Aktivität 40
  Sekunden auf der Uhr der Umgebung.
- Child-Workflows, die in `workflows` aufgeführt sind, laufen ebenfalls.
  `mockChildWorkflow()` und `mockServiceOperation()` ersetzen Child-Workflows und
  Service-Operationen durch eine Funktion.
- Das Handle sendet Signale, Abfragen, Updates und Abbrüche. `env.sleep(3600)`
  stellt die Uhr um eine Stunde vor.
- Code, der nicht deterministisch ist, lässt den Test scheitern, ebenso ein Run,
  der auf etwas wartet, das niemand sendet.

Die Umgebung hat keine Worker-Sitzungen, Nachrichtenströme, Workflow-Streams oder
gestaffelten Patches und wendet keine Heartbeat-Timeouts an. Testen Sie diese
gegen einen
[Entwicklungsserver](/docs/testing/#test-against-a-development-server).

## Replay-Tests {#replay}

`replay(definition, history)` aus `@durable-workflow/sdk/testing` führt eine
Workflow-Definition ohne Server und ohne Worker gegen die aufgezeichnete Historie
eines Runs aus und gibt die Schritte zurück, die der Code senden würde. Tun Sie
das, bevor Sie eine Workflow-Änderung ausrollen. Ein `outcome` von
`nondeterminism` bedeutet, dass der geänderte Code nicht mehr zum Run passt, und
nennt die Sequenz und das aufgezeichnete Ereignis. Auch ein Schritt mit
[anderen Argumenten](../features/versioning.md#test) als den aufgezeichneten passt
nicht, zum Beispiel nachdem Sie ein Eingabefeld umbenannt haben.

Die Historie ist eine der folgenden:

- Die geparste Datei, die `dw workflow:history-export` schreibt. Sie enthält
  alles, was `replay()` braucht. Ein Beispiel steht unter
  [Replay mit jedem SDK](/docs/testing/#service-sdk-replay).
- Die Ereignisse aus `await client.handle('order-7').history()`. Sie enthalten die
  Eingabe eines Runs, den ein Client gestartet hat. Für einen Child-Workflow,
  einen von einem Zeitplan gestarteten Run oder einen Run nach Continue-as-new
  übergeben Sie die Eingabe als Option `input`, zum Beispiel
  `{ input: ['order-7', 1999] }`. Wenn der Workflow `ctx.now()` vor seinem ersten
  Ergebnis liest, übergeben Sie auch `startedAt` aus der Beschreibung des Runs.

Wenn Sie Payloads verschlüsseln, übergeben Sie Ihren Decoder als
`decodePayload`. Mit der Worker-Option `longs: 'bigint'` übergeben Sie dort
`(payload) => fromEnvelope(payload, { longs: 'bigint' })`. Eine Payload, die
sich nicht dekodieren lässt, löst einen Fehler aus, der das sagt.

Übergeben Sie für einen Run mit [gestaffelten Patches](../features/versioning.md#staged-patches) deren
IDs als `stagedPatchIds`, und verwenden Sie für das Replay einen Export, den Sie
mit `?schema_version=3` über die
[Export-Route](/docs/testing/#replay-before-deployment) abgerufen haben.

## Was das SDK nicht bietet {#not-provided}

- Update-Handler, die auf dauerhafte Aufrufe warten, und Mitgliedszweige von
  Kombinatoren, die mehr als einen dauerhaften Aufruf ausführen; siehe
  [Updates](#updates) und [Parallele Gruppen und Auswahl](#parallel-groups).
- Redrive- und Repair-Aufrufe auf Client-Ebene über die Workflow-ID; verwenden
  Sie für Redrive und Repair stattdessen ein [Handle](#redrive-and-repair).
- Eine Client-Methode für die
  [Versionsnutzung](../features/versioning.md#check-version-usage).

[Was jedes SDK unterstützt](/docs/capabilities/) vergleicht die Unterstützung
der einzelnen SDKs.

## Weiterführende Informationen {#further-reading}

- [API-Referenz des TypeScript SDK](https://typescript.durable-workflow.com/)
- [Designnotizen](https://github.com/durable-workflow/sdk-typescript/tree/main/docs/design)
  zu Authoring-Modell, Worker, Client, Payloads und Paketierung
- [Aktivitätsoptionen der SDKs im Vergleich](../defining-workflows/activities.md#options)
- [Selbst gehosteter Server](./server.md)
