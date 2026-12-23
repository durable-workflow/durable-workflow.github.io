---
sidebar_position: 10
title: TypeScript SDK
description: Installez le SDK TypeScript officiel, écrivez les workflows comme des fonctions async relues, exécutez des workers et démarrez des workflows depuis un client.
tags:
  - TypeScript
  - SDK
  - workers
  - polyglot
keywords:
  - SDK TypeScript
  - "@durable-workflow/sdk"
  - worker TypeScript
  - workflow Node.js
  - npm
---

# TypeScript SDK {#typescript-sdk}

`@durable-workflow/sdk` est le SDK officiel client et worker TypeScript pour le
Durable Workflow Server. Les workflows sont des fonctions `async` ordinaires que
le worker rejoue à partir de l’historique durable. Les workflows, activités,
signaux, requêtes de lecture et mises à jour ont des noms de protocole
explicites, et les payloads utilisent l’enveloppe Avro commune : les workers
TypeScript échangent donc entrées et résultats avec des workers Go, PHP, Python
et Rust.

Le paquet est constitué de modules ES simples avec des déclarations
TypeScript. Il n’a aucune dépendance d’exécution, ni bac à sable, ni module
natif, ni décorateurs.

- [Paquet sur npm](https://www.npmjs.com/package/@durable-workflow/sdk)
- [Dépôt source](https://github.com/durable-workflow/sdk-typescript)
- [Référence de l’API](https://typescript.durable-workflow.com/), générée pour
  chaque point d’entrée

Vous découvrez Durable Workflow ? Commencez par le
[démarrage rapide](/docs/quickstart/#choose-one-language). Il démarre un Server
et exécute un programme TypeScript complet en quelques minutes.
[Votre deuxième workflow](/docs/second-workflow/) ajoute ensuite des relances,
un signal, un redémarrage du worker et une modification du code.

## Essayer la Sample App {#try-the-sample-app}

Dans la Sample App, [`typescript-fastify`](https://github.com/durable-workflow/sample-app/tree/main/apps/typescript-fastify) est une
application [Fastify](https://fastify.dev) qui exécute son workflow avec le SDK TypeScript. Clonez la Sample App ou
[ouvrez-la dans GitHub Codespaces](https://codespaces.new/durable-workflow/sample-app?quickstart=1&ref=main)
et exécutez :

<!-- docs-example id="sdk.typescript.sample-app-typescript-fastify" -->
```bash
scripts/dev typescript-fastify
```

La commande démarre un Server et Waterline en local, puis l’application et son
worker. Le README de l’application indique les fichiers à lire en premier, et
`scripts/dev test typescript-fastify` exécute contre elle le scénario commun d’approbation
de commande.

## Installation {#install}

Dans un répertoire vide, créez d’abord un projet. Avec `type=module`, Node.js lit
vos fichiers comme des modules ES :

```bash
npm init -y
npm pkg set type=module
```

Installez la version stable :

```bash
%%artifact.typescriptNpmInstallCommand%%
```

Le SDK n’utilise que des API Web (`fetch`, `AbortSignal`, `TextDecoder` et Web
Crypto) ; il fonctionne donc dans plusieurs environnements d’exécution :

| Environnement | Ce qui s’exécute |
| --- | --- |
| Node.js 22.18 ou plus récent | Workers et clients. Node.js 22.18 est la première version 22.x qui supprime les types par défaut : `node worker.ts` exécute donc directement un fichier TypeScript. |
| Bun et Deno | Workers et clients. |
| Cloudflare Workers, Vercel Edge Functions et navigateurs | Les points d’entrée client et workflow, qui se regroupent sans modules intégrés de Node.js. |

Les projets TypeScript doivent régler `moduleResolution` sur `nodenext`,
`node16` ou `bundler`, qui lisent la table `exports` du paquet. Le code
CommonJS peut charger le paquet avec `require()`.

Node.js exécute les fichiers TypeScript sans `tsconfig.json`. Pour votre éditeur
et pour vérifier les types avec `npx tsc`, installez deux paquets et enregistrez
ce fichier :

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

Si votre projet a un build qui produit du JavaScript, remplacez `noEmit` par
`outDir`, et `allowImportingTsExtensions` par
`"rewriteRelativeImportExtensions": true`.

Chaque partie du SDK a son propre point d’entrée :

| Import | Usage |
| --- | --- |
| `@durable-workflow/sdk/workflow` | Définir des workflows, activités, signaux, requêtes de lecture et mises à jour, et écrire le code de workflow avec `WorkflowContext` |
| `@durable-workflow/sdk/worker` | Exécuter un worker et implémenter des activités |
| `@durable-workflow/sdk/client` | Démarrer des workflows et leur envoyer signaux, requêtes de lecture et mises à jour |
| `@durable-workflow/sdk/testing` | Tester un workflow sans Server et rejouer des historiques enregistrés |
| `@durable-workflow/sdk` | Tout ce qui précède, plus le codec de payload et `ApplicationFailure` |

Le SDK parle le protocole worker `1.20` et la version `2` du plan de contrôle :
il lui faut donc un Server qui annonce le protocole worker `1.20` ou plus
récent. Un worker n’envoie `1.21` que sur les requêtes qui portent un [build
cible de continue-as-new](#continue-as-new), et utilise `1.24` pour les tâches
de workflow d’un worker avec des [patchs
échelonnés](../features/versioning.md#staged-patches). La [Platform Conformance
Suite](/docs/platform-conformance/) indique le Server sur lequel chaque version
est qualifiée, et la page [Quelles versions fonctionnent
ensemble](/docs/compatibility/) liste les versions prises en charge.

Le SDK ne lit aucune variable d’environnement. Passez l’URL du Server, le jeton
et l’espace de noms à `Worker` et `Client`. Les applications qui les lisent
dans l’environnement doivent utiliser les
[noms communs à tous les SDK](./sdk-environment.md).

## Définir des workflows et des activités {#define}

Un workflow est une fonction `async` qui reçoit un `WorkflowContext` et ses
arguments. Une référence d’activité nomme une activité ainsi que les types de
ses arguments et de son résultat ; le worker en fournit l’implémentation.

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

Chaque workflow, activité, signal, requête de lecture et mise à jour prend un
nom de protocole de 1 à 255 caractères, sans caractère de contrôle ni espace
en début ou en fin. Le SDK ne lit jamais `Function.name` : les minificateurs et
les bundlers ne peuvent donc pas modifier un nom de protocole.

Le code de workflow s’exécute sans bac à sable, et le worker le rejoue à partir
de l’historique à chaque tâche. Gardez-le déterministe :

- Appelez les systèmes externes depuis des activités, pas depuis le code de
  workflow.
- Attendez avec `ctx.sleep()` et `ctx.condition()`, pas avec `setTimeout`.
- Enregistrez les valeurs telles que nombres aléatoires ou identifiants avec
  `ctx.sideEffect()`.
- Lisez l’heure avec `ctx.now()`, pas avec `Date.now()`. Voir
  [Temps de workflow](#workflow-time).

N’exécutez des appels durables concurrents qu’au moyen des combinateurs du SDK
([`ctx.all()`, `ctx.race()` et les autres](#parallel-groups)). Le worker refuse
une tâche qui attend deux appels durables ou plus via `Promise.all()` ou
`Promise.race()`, avec le refus `ungrouped_concurrent_await`, car leur ordre
dépendrait alors du minutage.

## Exécuter un worker {#worker}

Un worker interroge une file de tâches, rejoue les workflows qu’il enregistre
et exécute les activités qu’il implémente.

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

`worker.run()` enregistre le worker avec son environnement d’exécution
(`typescript`), la version du SDK, un `buildId` facultatif, les noms de
protocole et les signaux, requêtes de lecture et mises à jour que déclare
chaque workflow. Il interroge ensuite le Server jusqu’à l’interruption du
signal. À l’arrêt, il termine le travail en cours puis se désinscrit. Un worker
auquel le Server répond `unsupported_protocol_version` s’arrête, car réessayer ne
corrigerait rien. Il s’arrête aussi si son jeton est refusé avec `401` ou `403` au
démarrage. Si cela arrive plus tard, il journalise une erreur et continue
d’essayer, puis s’arrête lorsqu’un type de requête a été refusé pendant
`refusedTokenTimeout` secondes.

Les options du worker comprennent :

| Option | Valeur par défaut | Signification |
| --- | --- | --- |
| `maxConcurrentWorkflowTasks` | `4` | Tâches de workflow exécutées simultanément par le worker. |
| `maxConcurrentActivityTasks` | `8` | Tâches d’activité exécutées simultanément par le worker. |
| `stickyCacheSize` | `100` | Exécutions chaudes conservées dans ce processus entre deux tâches. `0` n’en conserve aucune et désactive l’[exécution sticky](../features/sticky-execution.md). |
| `stickyCacheTtlSeconds` | `300` | Durée pendant laquelle le Server considère ce worker comme le propriétaire sticky d’une exécution après une tâche, de 1 à 3 600 secondes. |
| `workerSessions` | désactivé | Détient des [sessions de worker](#worker-sessions). `true`, ou `capabilities` et `maxConcurrentSessions` (10). |
| `supportedPatchIds` | désactivé | Les [patchs échelonnés](../features/versioning.md#staged-patches) que le code de ce worker prend en charge. |
| `buildId` | | L’identifiant de build que le worker enregistre, pour les [déploiements par identifiant de build](./worker-build-id-rollout.md). |
| `longs` | `'number'` | `'bigint'` décode chaque long Avro en `bigint`. |
| `externalPayloads` | désactivé | Externalise les payloads volumineux ; voir [Payloads](#payloads). |
| `unhandledRejections` | `'task'` | Ce qui se passe quand le code d’un workflow ou d’une activité laisse derrière lui une promesse rejetée. Voir [Rejets non gérés](#unhandled-rejections). |
| `activityShutdownGraceMs` | `25000` | Combien de millisecondes les activités en cours ont pour se terminer quand on arrête le worker. Voir le paragraphe sous le tableau. |
| `refusedTokenTimeout` | `300` | Pendant combien de secondes un worker en marche continue d’essayer quand le Server refuse son jeton. `0` l’arrête au premier refus. |
| `changedArguments` | `'off'` | Ce qui se passe quand du code modifié donne à une étape enregistrée [d’autres arguments](../features/versioning.md#test). `'warn'` le journalise, et `'block'` arrête l’exécution jusqu’à ce que vous la répariez. |
| `logger` | | Reçoit les événements `debug`, `info`, `warn` et `error` du worker, ainsi que les enregistrements `ctx.logger` du code de workflow. Par défaut, tout sauf `debug` va sur la sortie d’erreur standard. `{}` n’affiche rien. |

Quand on arrête le worker, les activités en cours ont 25 secondes pour se
terminer. Ensuite, leur `ctx.signal` est interrompu. Une activité qui s’arrête pour
cette raison échoue, et sa politique de nouvelles tentatives décide si elle
s’exécute de nouveau. Sinon, le workflow voit l’échec et une saga compense.
Modifiez cette durée avec `activityShutdownGraceMs`, et gardez-la quelques secondes
en dessous du délai après lequel votre plateforme tue le processus. Dans
Kubernetes, c’est `terminationGracePeriodSeconds`, 30 secondes par défaut.

Le résultat d’une activité terminée doit encore parvenir au Server. Si le Server
ne répond pas pendant que le worker s’arrête, le worker répète l’envoi jusqu’à la
fin des 25 secondes. Pour une activité terminée au dernier moment, il continue
jusqu’à 5 secondes de plus. Si le résultat est perdu, le
worker journalise l’activité, son workflow et la tentative, et `worker.run()` est
rejeté avec une `ActivityOutcomesLostError` : le processus se termine donc avec
une erreur. Le Server fait alors exécuter l’activité de nouveau, si sa politique
de nouvelles tentatives en autorise une autre.

Le worker conserve les exécutions chaudes dans un cache local au processus et
borné. Quand il prend la tâche suivante d’une exécution, le Server n’envoie que
les événements enregistrés depuis. N’importe quel autre worker de la file peut
aussi prendre cette tâche, et rejoue alors tout l’historique.

### Rejets non gérés {#unhandled-rejections}

Attendez chaque promesse que crée votre code, ou ajoutez un `catch`. Par défaut,
Node.js met fin au processus quand une promesse est rejetée et que rien ne gère
ce rejet. Le worker évite cela pour le code qu’il exécute. Il journalise
l’erreur avec sa pile d’appels, et seule la tâche d’où elle vient échoue :

- **Code de workflow :** la tâche de workflow échoue. Le Server la propose à
  nouveau avec un délai croissant ; l’exécution reprend donc dès que vous
  déployez une version corrigée.
- **Code d’activité :** si sa fonction est encore en cours d’exécution, la
  tentative échoue, et la politique de nouvelles tentatives de l’activité décide
  si celle-ci s’exécute à nouveau. Un rejet plus tardif parvient à Node.js, qui
  met fin au processus.

Cela arrive aussi quand le workflow attend d’abord autre chose. Ici, rien ne
gère le rejet de `p` pendant l’attente :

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

Lancez la fonction après l’attente, ou ajoutez tout de suite un `catch` à la
promesse. Une promesse renvoyée par une méthode de `ctx`, comme
`ctx.activity()`, n’a besoin ni de l’un ni de l’autre.

Les rejets du reste du processus parviennent à Node.js comme d’habitude. Avec
`unhandledRejections: 'process'`, ceux du worker aussi. Une erreur levée dans un
callback de `setTimeout` ou d’événement n’est pas un rejet, et met toujours fin
au processus.

## Activités {#activities}

`implementActivity(reference, fn)` associe une implémentation à une référence
d’activité. La fonction reçoit un `ActivityContext` et les arguments de
l’activité :

- `ctx.info` contient le type d’activité, le numéro de tentative, la file de
  tâches, l’identifiant, l’identifiant d’exécution et le type du workflow
  appelant, ainsi qu’une `idempotencyKey` pour les appels en aval.
- `ctx.signal` est un `AbortSignal` interrompu quand l’activité est annulée,
  que le worker s’arrête, que son bail est perdu ou que son délai expire.
  Passez-le à `fetch` et aux autres appels annulables.
- `ctx.heartbeat(progress)` enregistre la progression (`message`, `current`,
  `total`, `unit`, `details`) et empêche un délai de heartbeat d’expirer.
- `ctx.lastHeartbeatCheckpoint()` renvoie les derniers détails de heartbeat
  enregistrés par une tentative précédente, pour qu’une nouvelle tentative
  puisse reprendre à partir d’eux, ou `null` lors d’une première tentative et
  d’une nouvelle tentative dont les tentatives précédentes n’ont enregistré
  aucun détail.

Levez `ApplicationFailure` pour signaler un type d’échec portable, un
indicateur non réessayable et des détails. Les autres SDK voient le même type
et le même message. Pour indiquer au workflow pourquoi l’échec s’est produit, voir
[Causes d’échec](#failure-causes).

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

Le worker déclare `activity_heartbeat_resume` quand le Server l’annonce
(Native 3.71.0 et versions ultérieures), et le Server transporte alors le point
de reprise dans la réclamation de chaque nouvelle tentative. Le point de
reprise a `details()`, qui renvoie une copie neuve, et `acknowledgedAt`,
l’heure à laquelle le Server a enregistré le heartbeat. Là où la réclamation ne
transporte aucune information de point de reprise, ce qui est toujours le cas
dans une activité locale, `lastHeartbeatCheckpoint()` lève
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

Voir [Reprendre à partir du dernier heartbeat](../features/heartbeats.md#acknowledged-checkpoint).

Les options d’activité s’expriment en secondes entières. Définissez-les sur la
référence avec `defineActivity(name, options)`, ou pour un seul appel avec
`withActivityOptions(reference, options)` :

| Option | Champ du Server |
| --- | --- |
| `taskQueue` | `queue` |
| `startToCloseTimeout` | `start_to_close_timeout` |
| `scheduleToStartTimeout` | `schedule_to_start_timeout` |
| `scheduleToCloseTimeout` | `schedule_to_close_timeout` |
| `heartbeatTimeout` | `heartbeat_timeout` |
| `retryPolicy` (`maxAttempts`, `backoffSeconds`, `nonRetryableErrorTypes`) | `retry_policy` |
| `cancellationPolicy` (`try_cancel`, `wait_cancellation_completed`, `abandon`) | `cancellation_policy` |
| `workerSession` | `worker_session` ; voir [Sessions de worker](#worker-sessions) |

[Options d’activité selon les SDK](../defining-workflows/activities.md#options) compare les options
ci-dessus avec celles des autres SDK.
Sans politique de nouvelles tentatives, une activité n’a droit qu’à
[une tentative](../defining-workflows/activities.md#options).

### Causes d’échec {#failure-causes}

Donnez à une `ApplicationFailure` une `FailureCause` comme `cause`. Cette cause
peut avoir à son tour sa propre cause, et ainsi de suite. Le workflow trouve les
types et les messages de toutes ces causes dans `causes` de l’`ActivityFailure`
qu’il intercepte, la cause immédiate en premier :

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

Les causes ne décident jamais des nouvelles tentatives. Elles nécessitent un
réglage du Server désactivé par défaut ; sans lui, l’échec arrive sans causes. Une
`cause` d’un autre type reste dans le worker, et les causes d’une activité locale
ne sont pas envoyées. Voir
[Chaînes de causes des échecs d’activité](/docs/failures-and-recovery#activity-failure-cause-chains).

### Activités locales {#local-activities}

`ctx.localActivity(reference, ...args)` exécute une courte activité dans le
worker de workflow pendant la tâche de workflow, sans tâche d’activité. Elle
nécessite la capacité `local_activities` du Server. Une activité locale ne
s’exécute que dans la portée racine et hors des combinateurs, et n’accepte ni
`taskQueue` ni `scheduleToStartTimeout`. Chaque nouvelle tentative attend son
délai de backoff en conservant la tâche de workflow, et un worker perdu
réexécute l’activité depuis la tentative 1 : gardez donc les activités locales
courtes et idempotentes. Utilisez `ctx.activity()` pour les longs plans de
nouvelles tentatives.

### Sessions de worker {#worker-sessions}

Une [session de worker](../features/worker-sessions.md) exécute une série
d’activités sur le seul worker qui détient son bail. Définissez `workerSession`
dans les options de chaque activité, et `workerSessions` sur les workers, y
compris ceux qui exécutent le workflow. Les champs de la session sont `id`,
`taskQueue`, `requirements`, `leaseSeconds`, `ttlSeconds` et
`maxConcurrentActivities`. `mustExist: true` n’exécute l’activité que dans une
session qui existe déjà, et `noReacquire: true` empêche un autre worker de
reprendre la session.

Le worker renouvelle ses sessions, y compris pendant son drainage, et les ferme
à l’arrêt. Dans une activité, `ctx.info.workerSessionId` donne l’identifiant de
la session, et `ctx.closeWorkerSession(reason)` la ferme avant que le résultat
de la tentative ne soit signalé. Si le worker perd la session, `ctx.signal` est
interrompu avec la raison `session_lost`. `client.workerSessions()` liste les
sessions de l’espace de noms et `client.workerSession(id)` en décrit une.

## Démarrer un workflow avec le client {#client}

`Client` est le client du plan de contrôle. Il démarre des workflows et renvoie
un `WorkflowHandle` lié à l’exécution.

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

Pour exécuter les deux fichiers avec le Server local du
[démarrage rapide](/docs/quickstart/), lancez le worker dans un terminal. Ctrl+C
l’arrête :

```bash
DW_WORKER_TOKEN=dev-token node worker.ts
```

Lancez le client dans un autre. Il affiche le reçu après environ cinq secondes :

```bash
DW_OPERATOR_TOKEN=dev-token node client.ts
```

`client.start()` accepte aussi `runTimeoutSeconds`, `timeoutCleanupSeconds`
(voir [Nettoyage à l’expiration](#timeout-cleanup)), `duplicatePolicy`,
`businessKey`, `memo` et `searchAttributes`. Avec `duplicatePolicy: 'fail'`,
la valeur par défaut, un second démarrage avec le même identifiant de workflow
est refusé avec une `ServerError` dont la `reason` est
`instance_already_started`, même une fois l’exécution fermée. `'use-existing'`
renvoie l’exécution si elle est encore ouverte. `handle.result()` attend la fin de l’exécution, suit le
continue-as-new jusqu’à l’exécution courante, et lève `WorkflowFailedError` ou
`WorkflowClosedError` quand l’exécution ne s’est pas terminée avec succès.
`client.handle(workflowId, runId?)` renvoie un handle pour une exécution
démarrée par un autre processus.

`handle.result({ timeoutMs: 30_000 })` cesse d’attendre au bout de 30 secondes avec
une `ResultTimeoutError`. L’exécution continue. Si aucun worker de la file de tâches
n’exécute le workflow ou la prochaine activité, souvent à cause d’un nom mal
orthographié, le client affiche un avertissement au bout de 5 secondes, puis encore une
fois au bout de 30. L’option `logger` de `Client` l’envoie ailleurs.

Un handle annule et arrête aussi l’exécution, lit son historique avec
`handle.history()`, ajoute des messages à ses [flux de messages](#message-streams),
et en fait un [redrive ou la répare](#redrive-and-repair).
`client.createSchedule()` crée une planification et renvoie
un `ScheduleHandle` qui la décrit, la met à jour, la suspend, la reprend, la
déclenche, la rattrape et la supprime, et qui lit son historique d’audit avec
`history()`.

### Lister les workflows {#list-workflows}

`client.listWorkflows()` lit une page des exécutions de l’espace de noms, de la
plus récente à la plus ancienne, et `client.workflows()` parcourt toutes les
pages sous forme d’itérateur asynchrone :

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

`query` est une [requête de visibilité](./visibility-query-language.md) portant
sur les champs d’exécution et les attributs de recherche enregistrés ; un terme
simple correspond plutôt aux identifiants de workflow et aux clés métier.
`status` vaut `running`, `completed`, `failed`, `cancelled` ou `terminated`, et
`pageSize` va de 1 à 200 (50 par défaut côté Server). Renvoyez le
`nextPageToken` d’une page avec les mêmes filtres pour lire la page suivante.
Chaque `WorkflowSummary` contient les identifiants de workflow et d’exécution,
le type, la clé métier, la file de tâches, le statut, les heures de démarrage
et de clôture et les attributs de recherche, ainsi que l’entrée complète du
Server dans `raw`. La liste n’utilise que `fetch` : elle fonctionne donc
partout où le client fonctionne, Cloudflare Workers compris.

### Espaces de noms {#namespaces}

Le client administre les espaces de noms avec un jeton `admin` :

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

`createNamespace()` conserve les exécutions closes pendant 30 jours, sauf si
vous définissez `retentionDays`. Dans `updateNamespace()`, un délai défini à
`null` revient au délai d’activité par défaut du Server, ou supprime ce maximum
de workflow. `describeNamespace(name)` lit un espace de noms.
`deleteNamespace(name)` supprime l’espace de noms et tout ce qu’il contient,
exécutions ouvertes comprises, de façon irréversible.

### Nettoyage à l’expiration {#timeout-cleanup}

`timeoutCleanupSeconds` (de 1 à 86 400) sur `client.start()`,
`client.signalWithStart()` et `ctx.child()` réserve la fin du délai
d’exécution du workflow ou de l’exécution courante au nettoyage. À l’échéance
du travail, l’appel que le workflow attend est rejeté avec une
`CancelledError` dont la `cancellationCause` vaut `'timeout'`. Le workflow
peut faire son nettoyage, par exemple exécuter les compensations de sa
[saga](#sagas), puis l’exécution se clôt comme ayant dépassé son délai.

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

Le client définit le délai et la marge quand il démarre l’exécution :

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

La marge exige `executionTimeoutSeconds` ou `runTimeoutSeconds`, chacun plus
long que la marge, et le client la vérifie avant l’envoi. Le Server n’admet le
démarrage que si un worker actif de la file de tâches annonce le nettoyage à
l’expiration, ce que fait tout worker TypeScript qui exécute des workflows ;
sinon, le démarrage lève `TimeoutCleanupNotSupportedError`, avec la
`taskQueue`, et rien n’est démarré. Voir
[Nettoyage déclenché par l’échéance](../features/timeouts.md#timeout-cleanup).

### Redrive et réparation {#redrive-and-repair}

`handle.redrive({ requestId })` poursuit une exécution échouée dans une
nouvelle exécution qui réutilise les résultats des étapes antérieures à
l’échec, et `handle.repair()` rétablit une exécution ouverte dont la tâche de
workflow a été perdue ou bloquée. Le redrive exige un handle sur l’exécution
échouée, et celle-ci doit avoir démarré à partir d’un workflow défini avec une
`revision` :

```ts title="redrive.ts"
import { defineActivity, defineWorkflow } from '@durable-workflow/sdk/workflow';

const charge = defineActivity<[orderId: string], string>('orders.charge');

export const checkout = defineWorkflow(
  'orders.checkout',
  async (ctx, orderId: string) => ctx.activity(charge, orderId),
  { revision: 'v2' },
);
```

Un programme distinct lance le redrive ou la réparation d’une exécution :

```ts title="redrive-order.ts"
import { Client } from '@durable-workflow/sdk/client';

const client = new Client({ endpoint: 'http://localhost:8080', token: process.env.DW_OPERATOR_TOKEN });

const redriven = await client.handle('order-45', 'run-id-of-the-failed-run').redrive({ requestId: 'incident-42' });
console.log(redriven.runId, redriven.resumeStepSequence);

const repaired = await client.handle('order-46').repair();
console.log(repaired.outcome); // 'repair_dispatched' or 'repair_not_needed'
```

Une révision compte de 1 à 128 lettres ASCII, chiffres, points, tirets bas ou
traits d’union, et commence par une lettre ou un chiffre. Le worker
l’enregistre comme empreinte de définition de workflow
`revision:v1:<revision>`, l’empreinte qu’un worker Go enregistre pour la même
révision. Native enregistre l’empreinte sur chaque exécution qu’il démarre et
la compare avant un redrive. Conservez la révision quand le code change de
manière compatible, par exemple lors d’une refactorisation ou d’une
reconstruction, et changez-la quand le code relirait différemment les
historiques existants. Un workflow défini sans révision n’enregistre aucune
empreinte, et le Server refuse le redrive de ses exécutions avec
`workflow_definition_unavailable_or_changed`.

Le `RedriveReceipt` contient `sourceRunId`, `runId`, `resumeStepSequence`,
`taskId` et un `handle` sur la nouvelle exécution ; un redrive d’une exécution
qui en a déjà fait l’objet renvoie sa nouvelle exécution. `handle.repair()`
répare l’exécution que le handle sélectionne, ou l’exécution courante quand le
handle n’a pas d’identifiant d’exécution, et son `RepairReceipt` contient
`runId`, `commandId`, `outcome` et le `definitionRouting` du Server. Les refus
sont une `ServerError` portant la raison du Server. Aucune des deux requêtes
n’est réessayée. Voir
[Relancer une exécution échouée par redrive](../failures-and-recovery.md#redrive)
et [Réparation](../failures-and-recovery.md#repair).

## Signaux {#signals}

Un workflow déclare les signaux qu’il accepte dans `defineWorkflow`, puis en
attend un avec `ctx.waitForSignal()` ou traite chacun avec
`ctx.setSignalHandler()`. Le Server refuse un signal que le worker n’a pas
déclaré.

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

Enregistrez `review` dans le worker. Un client est un programme distinct :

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

`client.signalWithStart()` nécessite la capacité `signal_with_start` du
Server ; voir [Signaux de workflow](../features/signals.md#signal-with-start).

Chaque signal porte une clé de requête, aléatoire sauf si vous passez la vôtre
avec `handle.signalWithOptions()`. Renvoyez la même clé après une issue
incertaine : le Server admet le signal une seule fois et renvoie le reçu
d’origine avec `retained: true`. La même clé avec un signal différent est
refusée avec `request_id_conflict`.

```ts title="signal-retry.ts"
import { Client } from '@durable-workflow/sdk/client';
import { defineSignal } from '@durable-workflow/sdk/workflow';

const approve = defineSignal<[approver: string]>('orders.approve');

const client = new Client({ endpoint: 'http://localhost:8080', token: process.env.DW_OPERATOR_TOKEN });
const receipt = await client.handle('review-42').signalWithOptions(approve, ['carol'], { requestId: 'approve-review-42' });
console.log(receipt.requestId, receipt.retained);
```

### Signaler un autre workflow {#signal-external}

`ctx.signalExternalWorkflow(target, signal, ...args)` envoie un signal à un
autre workflow de l’espace de noms depuis le code de workflow. `target` est un
identifiant de workflow, ou `{ workflowId, runId }` pour ne signaler que cette
exécution.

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

Le Server livre le signal dans la transaction qui l’enregistre, avec une clé
formée de l’exécution émettrice et de la séquence de la commande : la cible ne
l’admet donc qu’une fois. L’émetteur reprend à sa tâche de workflow suivante
avec un `ExternalSignalResult`. Une cible qui n’existe pas, qui est close ou
qui refuse le signal produit un résultat (`delivered: false`, avec `outcome` et
`reason`), pas une exception. La relecture renvoie le résultat enregistré et
n’envoie jamais le signal une seconde fois. Le Server doit annoncer
`signal_external_workflow`. Un signal ne peut pas être envoyé dans une portée
d’annulation, pendant que l’exécution fait son nettoyage après son annulation,
ni comme membre de `ctx.all()` ou de `ctx.race()`, et deux signaux ne sont pas
attendus en même temps avec `Promise.all()`. Le SDK refuse ces formes avant
d’envoyer quoi que ce soit.

## Flux de messages {#message-streams}

Un flux de messages est une boîte de réception ordonnée et dédupliquée sur un
workflow. Un producteur ajoute des messages avec
`handle.appendMessage(stream, messageId, ...args)`, et le code de workflow les
lit avec `ctx.messageStream(stream).receive(maxItems)` ou `.receiveOne()`.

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

Le client ajoute des messages depuis son propre programme :

```ts title="append-message.ts"
import { Client } from '@durable-workflow/sdk/client';

const client = new Client({ endpoint: 'http://localhost:8080', token: process.env.DW_OPERATOR_TOKEN });
const receipt = await client.handle('ticket-9').appendMessage('chat-turns', 'turn-1', { text: 'Where is my order?' });
console.log(receipt.position, receipt.duplicate);
```

Le Server attribue à chaque message la position suivante du flux et écarte un
identifiant de message répété : ajouter le même identifiant avec les mêmes
arguments renvoie la position d’origine avec `duplicate: true` et ne livre
rien, et avec d’autres arguments produit une `ServerError` de raison
`message_identity_conflict`. Une réception renvoie chaque message une seule
fois, dans l’ordre des positions, à travers la relecture, le remplacement d’un
worker et continue-as-new. Elle est attendue seule, pas comme membre de
`ctx.all()` ou de `ctx.race()`. Les noms de flux comptent de 1 à 128
caractères et les identifiants de message de 1 à 191, parmi les lettres,
chiffres, `.`, `_`, `:` ou `-`, vérifiés avant l’envoi, et les arguments sont
toujours envoyés en ligne. Voir [Flux de messages](../features/message-streams.md).

## Flux de workflow {#workflow-streams}

Un workflow écrit sa progression, des lignes de journal ou les tokens d’un modèle
dans un flux de sortie nommé, et les clients le lisent pendant que le workflow
s’exécute :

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

La boucle attend le premier élément du flux, puis les nouveaux, et se termine
quand le flux est fermé ou que le workflow se termine avec succès. Si le workflow
échoue ou est annulé avant, la boucle lève la même erreur que `handle.result()`.
Si le producteur a mis fin au flux avec `ctx.failWorkflowStream()`, elle lève une
`WorkflowStreamFailedError`. Quand une exécution passe à la suivante par
continue-as-new en laissant le flux ouvert, la boucle continue avec le flux de
l’exécution suivante.

- **Reprendre après un redémarrage :** les offsets commencent à 0 dans chaque
  exécution. Enregistrez `item.runId` et `item.offset` avec l’effet de l’élément.
  Poursuivez ensuite la lecture avec
  `client.handle(workflowId, runId).workflowStream('progress').items({ from: offset + 1 })`.
- **La relecture** n’écrit pas un élément une seconde fois.
- **Éléments volumineux :** un élément que le Server conserve dans un stockage
  externe a une `payloadReference` à la place de son `payload`.

Voir [Flux de workflow](./workflow-streams.md) pour la livraison, les limites et
les autres SDK.

## Requêtes de lecture {#queries}

Un gestionnaire de requête de lecture lit l’état du workflow et renvoie une
valeur de façon synchrone. Une tâche de requête de lecture rejoue l’historique
de l’exécution dans une exécution neuve et appelle le gestionnaire : un
gestionnaire ne doit donc pas modifier l’état.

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

Le client interroge le workflow depuis son propre programme :

```ts title="query-cart.ts"
import { Client } from '@durable-workflow/sdk/client';
import { itemCount } from './queries.ts';

const client = new Client({ endpoint: 'http://localhost:8080', token: process.env.DW_OPERATOR_TOKEN });
const handle = client.handle<string[]>('cart-7');
console.log(await handle.query(itemCount));
```

Une requête de lecture sans gestionnaire échoue avec
`WorkflowQueryFailedError` et la raison `rejected_unknown_query`.

## Mises à jour {#updates}

Une mise à jour modifie l’état du workflow et renvoie un résultat à
l’appelant. Déclarez-la dans `defineWorkflow`, définissez un gestionnaire avec
`ctx.setUpdateHandler()` et appelez-la avec `handle.update(reference, args)`.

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

Le client envoie les mises à jour depuis son propre programme :

```ts title="update-order.ts"
import { Client } from '@durable-workflow/sdk/client';
import { addItem, close, order } from './updates.ts';

const client = new Client({ endpoint: 'http://localhost:8080', token: process.env.DW_OPERATOR_TOKEN });
const handle = await client.start(order, { workflowId: 'order-44', taskQueue: 'orders', args: ['order-44'] });
console.log(await handle.update(addItem, ['sku-1', 2], { requestId: 'add-sku-1' })); // 1
await handle.update(close, []);
```

`handle.update()` envoie un `requestId` (aléatoire si vous n’en passez pas) ;
renvoyer la même clé renvoie le résultat d’origine. Une mise à jour échouée ou
rejetée lève `WorkflowUpdateFailedError`.

Un `validator` s’exécute avant que le Server n’accepte la mise à jour quand le
workflow la liste dans `updateValidators` et que le Server annonce la
validation synchrone des mises à jour. Un validateur qui lève une erreur
rejette la mise à jour avant que le Server ne l’accepte.

Un gestionnaire de mise à jour ne peut pas attendre une activité, un
temporisateur, un workflow enfant ou un autre appel durable. Il doit se
terminer avant la fin de la tâche de workflow, et un gestionnaire qui attend un
appel durable est refusé avec `update_handler_not_settled`. Modifiez l’état
dans le gestionnaire et laissez le code principal du workflow faire le travail
durable, comme l’exemple ci-dessus le fait avec `ctx.condition()`.

## Temporisateurs et conditions {#timers}

- `ctx.sleep(seconds)` démarre un temporisateur durable d’un nombre entier de
  secondes.
- `ctx.condition(key, predicate, { timeout })` attend que `predicate()` soit
  vrai. Les gestionnaires de signal et les mises à jour la réveillent. Elle se
  résout à `true`, ou à `false` si le délai facultatif (en secondes entières)
  expire d’abord. C’est la `key`, et non le source du prédicat, qui identifie
  l’attente dans l’historique ; passez une autre `revision` quand le sens du
  prédicat change.
- `ctx.waitForSignal(reference, { timeout })` se résout avec les arguments du
  signal, ou `null` à l’expiration du délai.

### Temps de workflow {#workflow-time}

`ctx.now()` renvoie une `Date` qui est la même à chaque relecture ; le code de
workflow peut donc la comparer à une échéance :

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

Elle part de l’heure de démarrage de l’exécution. Elle avance ensuite avec
chaque résultat que reçoit le workflow : celui d’une activité, d’un
temporisateur, d’un workflow enfant, d’une opération de service ou d’une
expiration de délai. Après `ctx.waitForSignal()`, c’est l’heure à laquelle le
signal est arrivé, sauf si le workflow avait déjà reçu un résultat dont l’heure
est postérieure. Après un groupe, c’est l’heure à laquelle le dernier membre
s’est terminé et, après une course, l’heure à laquelle celle-ci s’est décidée.

- Une condition devenue vraie, le gestionnaire d’un signal, un effet de bord et
  une activité locale ne la font pas avancer. Pour enregistrer l’heure après l’un
  d’eux, utilisez `await ctx.sideEffect(() => Date.now())`.

## Workflows enfants {#child-workflows}

`ctx.child(workflow, options)` démarre un workflow enfant et se résout avec son
résultat. Il est rejeté avec `ChildWorkflowFailure` quand l’enfant échoue, est
annulé ou est arrêté. Le workflow peut être une définition ou un nom de
protocole sous forme de chaîne : l’enfant peut donc s’exécuter dans un worker
écrit dans n’importe quel langage.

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

Les options d’un enfant sont `args`, `workflowId`, `taskQueue`,
`parentClosePolicy`, `cancellationPolicy`, `executionTimeoutSeconds`,
`runTimeoutSeconds`, `retryPolicy` et `timeoutCleanupSeconds` (voir
[Nettoyage à l’expiration](#timeout-cleanup)). Le Server refuse un identifiant
de workflow enfant déjà utilisé par un autre workflow de l’espace de noms
(`child_workflow_id_unavailable`). Dérivez-le de quelque chose d’unique à
l’exécution, ou omettez-le et le Server en attribue un.

`retryPolicy` accepte `maxAttempts`, `backoffSeconds` et
`nonRetryableErrorTypes`, vérifiés comme la politique de nouvelles tentatives
d’une activité. Après chaque échec réessayable, le Server démarre une nouvelle
exécution avec le même identifiant de workflow enfant, et le parent ne voit
que le résultat ou l’échec de la dernière exécution. Un nouvel enfant doté
d’une politique exige la capacité `child_workflow_retry_policy` du Server, et
sans elle le SDK le refuse avant d’envoyer quoi que ce soit.

### Opérations de service {#service-operations}

Un workflow appelle une opération que publie un autre espace de noms, et reçoit
son résultat :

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

`ctx.startServiceOperation()` renvoie l’identifiant de l’appel dès que l’appel est
admis, et n’attend pas le résultat. `duplicatePolicy` indique ce qui se passe
quand le workflow que démarre l’opération est déjà en cours d’exécution :
`'fail'`, la valeur par défaut, ou `'use-existing'` pour attendre cette exécution.
Voir [Appels de service entre espaces de noms](./service-operations.md) pour
savoir comment publier une opération.

### Continue-as-new {#continue-as-new}

`ctx.continueAsNew(args, { workflowType, taskQueue, targetBuild })` clôt
l’exécution et en démarre une autre avec le même identifiant de workflow. Le
`handle.result()` du client suit la chaîne jusqu’à la dernière exécution.
`targetBuild: 'promoted'` démarre l’exécution suivante sur le build promu de la
file de tâches, et `'inherited'`, la valeur par défaut du Server, conserve le
build de cette exécution. Quand la file n’a pas de build promu, le worker fait
échouer la tâche de workflow avec `promoted_build_unavailable`, et le Server la
réessaie plus tard. Voir
[Poursuivre sur un build promu](../features/continue-as-new.md#continue-on-a-promoted-build).

`ctx.historyBudget()` lit le nombre d’événements, la taille, le fan-out et la
pression du Server pour l’exécution, et enregistre la lecture comme effet de
bord : une boucle qui continue sur recommandation du Server décide donc de la
même façon à la relecture :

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

Chaque appel enregistre une lecture. Voir
[Budget d’historique](../features/continue-as-new.md#history-budget).

## Groupes parallèles et sélection {#parallel-groups}

Les combinateurs regroupent les appels durables pour que leur ordre dans
l’historique ne dépende jamais du minutage :

| Appel | Résultat |
| --- | --- |
| `ctx.all(members)` | Les valeurs dans l’ordre des membres. Rejeté avec le premier échec que l’historique enregistre. `{ onFailure: 'cancel_remaining' }` annule les membres ouverts en cas d’échec. |
| `ctx.allSettled(members)` | Des valeurs `PromiseSettledResult` dans l’ordre des membres. |
| `ctx.race({ a, b })` | Le premier membre réglé, sous la forme `{ key, value }`. Son échec rejette la course. |
| `ctx.any({ a, b })` | Le premier membre qui réussit. Rejeté avec une `AggregateError` quand tous les membres échouent. |

Un membre est un appel durable fait dans la même portée, ou une branche
`(m) => ...` qui peut d’abord attendre des fonctions auxiliaires non durables,
puis fait exactement un appel durable via `m`.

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

Une sélection contient deux membres, et la paire doit faire partie de celles
que le Server liste dans sa capacité `selection_member_pairs`.
`cancelLosers()` annule une activité ou un temporisateur perdant encore
ouvert. Une branche membre qui fait un second appel durable est refusée avec
`group_member_extra_call`, car le Server admet ensemble les appels d’un groupe.
Pour plusieurs étapes par membre, faites de chaque membre un workflow enfant,
ou exécutez les étapes une fois le combinateur réglé.

Si un membre est déjà décidé quand la course commence, il gagne aussitôt et la
course ne démarre rien. C’est le cas d’un signal déjà arrivé ou d’une condition
vraie. Ainsi, un paiement qui fait la course avec une annulation ne démarre pas
si l’annulation est déjà arrivée. Si les deux sont décidés, le premier membre
gagne.

Vous pouvez toujours attendre le membre qui a perdu. S’il n’a jamais démarré, il
démarre à ce moment-là, et `waitForSignal()` ou `condition()` commence une
nouvelle attente.

## Annulation {#cancellation}

`handle.cancel()` clôt immédiatement l’exécution comme annulée.
`handle.requestCancellation()` demande au workflow d’annuler de façon
coopérative : l’appel que le workflow attend est rejeté avec `CancelledError`,
`ctx.signal` est interrompu, et le workflow peut faire son nettoyage avant
d’être clos comme annulé.

`ctx.cancellationScope(body)` ouvre une portée dont vous pouvez annuler les
appels ensemble avec `scope.cancel(reason)`. `{ shieldParent: true }` empêche
une annulation de la portée englobante de l’atteindre.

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

L’annulation coopérative et les portées nécessitent la capacité
`cancellation_scopes` du Server. Une portée ne peut pas s’ouvrir après une
attente de signal ou de condition ou une activité locale dans la même tâche, et
un workflow enfant à l’intérieur d’un groupe ne peut pas appartenir à une
portée. Voir [Annulation](../features/cancel-and-terminate.md).

Si l’exécution est annulée pendant que le workflow attend dans une portée
d’annulation, un simple appel de nettoyage placé après la portée ne démarre
jamais.
`ctx.cancellationShield(body)` retient l’annulation de l’exécution pendant que
`body` s’exécute. Utilisez-le pour faire le nettoyage après une portée. Voir
[Nettoyer autour d’une portée](../features/cancel-and-terminate.md#cleanup-around-scope). Depuis le
SDK TypeScript 0.5.1, il protège aussi une portée que vous ouvrez à l’intérieur.

## Sagas {#sagas}

`ctx.saga()` renvoie une `Saga`. Enregistrez une compensation après la
réussite de chaque étape principale, avec `addCompensation(activity, ...args)`
ou `addCompensation(name, fn)`, où `fn` reçoit le contexte du workflow et
effectue ses propres appels durables. `saga.run(forward)` exécute `forward`
avec la saga et, quand elle lève une erreur, compense puis relève l’erreur ;
`saga.compensate(failure)` fait de même pour un échec que vous avez intercepté
vous-même.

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

Les compensations s’exécutent dans l’ordre inverse de leur enregistrement, une
à la fois, dans la portée racine avec l’annulation de l’exécution retenue : une
exécution ou une portée annulée compense donc quand même. La première
compensation qui échoue arrête les suivantes avec un `SagaCompensationFailed`,
qui contient l’`initiatingFailure`, la `compensationFailure`, ainsi que le nom,
le type d’activité et l’ordre d’enregistrement de la compensation. La saga vit
dans la mémoire du workflow et n’enregistre rien par elle-même ; la relecture
la reconstruit. Voir [Sagas](../features/sagas.md).

## Identité du workflow et journalisation {#identity-and-logging}

`ctx.workflowId` et `ctx.runId` lisent l’identité de l’exécution. Les deux
restent identiques à chaque relecture, et une exécution démarrée par
continue-as-new garde l’identifiant de workflow et reçoit son propre
identifiant d’exécution. `ctx.logger` a les méthodes `debug`, `info`, `warn`
et `error` :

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

Le journaliseur écrit dans l’option `logger` du worker et ajoute `workflowId`,
`runId` et `workflowType` à chaque enregistrement. Il ignore les
enregistrements pendant que l’exécution relit l’historique : chaque ligne est
donc écrite une seule fois plutôt qu’à chaque tâche de workflow. Les
gestionnaires de requête de lecture et les validateurs de mise à jour lisent
l’identité mais ne journalisent rien. Une tâche de workflow qui échoue puis
fait l’objet d’une nouvelle tentative exécute de nouveau son nouveau code :
elle peut donc répéter ces lignes. Hors ligne, `replay()` accepte les options
`workflowId`, `runId` et `logger`, et lit sinon l’identité dans l’événement
`WorkflowStarted` de l’historique.

## Effets de bord, versionnement et métadonnées {#versioning}

- `ctx.sideEffect(fn)` enregistre une fois la valeur de `fn()` ; la relecture
  renvoie la valeur enregistrée sans appeler `fn`. Renvoyez une valeur que le
  codec restitue à l’identique.
- `ctx.patched(changeId)` renvoie `true` pour les exécutions qui atteignent le
  point de changement avec du code contenant le patch, et `false` pour les
  exécutions enregistrées avant lui. `ctx.getVersion(changeId, min, max)` est
  la forme avec intervalle, et renvoie `DEFAULT_VERSION` (`-1`) pour les
  exécutions enregistrées sans marqueur. Voir
  [Versionnement](../features/versioning.md).
- `ctx.deprecatePatch(changeId)` remplace `ctx.patched(changeId)` au même
  endroit une fois qu’aucune exécution ouverte ne prend l’ancienne branche et
  que vous la supprimez. Une nouvelle exécution enregistre le même marqueur, et
  les exécutions qui l’ont enregistré se relisent toujours. Il ne renvoie
  aucune décision.
- `ctx.scheduleOrigin()` renvoie le déclenchement de planification qui a
  démarré l’exécution (`scheduleId`, `occurrenceTime` et `triggerNumber`), lu
  dans son événement `ScheduleTriggered` enregistré, ou `null` quand aucune
  planification ne l’a démarrée. Voir
  [Lire l’occurrence dans le code de workflow](../features/schedules.md#reading-the-occurrence).
- `ctx.upsertMemo(entries)` et `ctx.upsertSearchAttributes(attributes, types)`
  modifient le mémo et les attributs de recherche typés de l’exécution.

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

Une fois qu’aucune exécution ouverte ne prend l’ancienne branche,
supprimez-la et conservez le point de changement :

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

Pour qu’un opérateur puisse activer un patch une fois que tous les workers
l’ont, ajoutez son identifiant de changement aux `supportedPatchIds` du worker.
`ctx.patched()` suit alors le déploiement décrit dans
[Patchs échelonnés](../features/versioning.md#staged-patches). Un identifiant de changement échelonné
ne peut pas être utilisé avec `ctx.getVersion()`.

## Payloads {#payloads}

Chaque payload est une trame Avro à objet unique, encodée en base64, du schéma
commun `durable_workflow.protocol.Value` : les valeurs font donc l’aller-retour
avec les autres SDK. Le codec n’a aucune dépendance :

```ts title="payloads.ts"
import { avroDouble, decodePayload, encodePayload } from '@durable-workflow/sdk';

const blob = encodePayload({ id: 42, ratio: avroDouble(7), tags: ['a'] });
console.log(decodePayload(blob)); // { id: 42, ratio: 7, tags: ['a'] }
console.log(decodePayload(blob, { longs: 'bigint' })); // { id: 42n, ratio: 7, tags: ['a'] }
```

- Un entier sûr de type `number` ou un `bigint` signé sur 64 bits est encodé
  en long, et les autres nombres finis ainsi que `avroDouble(n)` en double.
- Un long est décodé en `number`. Une valeur hors de ±(2^53−1) est refusée
  avec `unsafe_integer`, sauf si le worker ou le client décode avec
  `longs: 'bigint'`.
- Les instances de classe (`Date` comprise), fonctions, symboles, `undefined`
  à l’intérieur d’une valeur, cycles, tableaux creux, `NaN` et `±Infinity` sont
  refusés avec une `CodecError`. Envoyez une date sous forme de chaîne
  ISO 8601.
- Le décodage s’arrête au-delà de 1 048 576 valeurs ou de 1 024 niveaux
  d’imbrication.

Avec `externalPayloads: { offload: true }` sur le client ou le worker, les
payloads qui dépassent le seuil de la politique de stockage de l’espace de noms
sont téléversés et envoyés sous forme de références ; voir
[Stockage externe des payloads](../features/external-payload-storage.md).
L’externalisation est désactivée par défaut, et le SDK récupère et vérifie
toujours les références qu’il reçoit. `avroJson: true` envoie de l’Avro JSON
sur les routes où le Server l’annonce ; voir
[Workers Avro JSON](./avro-json-workers.md).

## Erreurs {#errors}

| Erreur | Où | Signification |
| --- | --- | --- |
| `ApplicationFailure` | Activités et workflows | Un échec avec un `type` portable, un indicateur `nonRetryable` et des `details`. |
| `ActivityFailure` | Code de workflow | Une activité a échoué après ses nouvelles tentatives. `failureType`, `nonRetryable`, `details`, `timeoutKind` et [`causes`](#failure-causes) la décrivent. |
| `ServiceOperationFailure` | Code de workflow | Une [opération de service](#service-operations) a échoué, a été refusée ou a été annulée. `failureType`, `outcome` et `closedReason` décrivent l’échec. |
| `ChildWorkflowFailure` | Code de workflow | Un workflow enfant a échoué, a été annulé ou a été arrêté. |
| `CancelledError` | Code de workflow | Une portée ou l’exécution a été annulée sur l’appel attendu. `cancellationCause` vaut `'timeout'` quand le [nettoyage à l’expiration](#timeout-cleanup) de l’exécution a commencé. |
| `SagaCompensationFailed` | Code de workflow | Une compensation de [saga](#sagas) a échoué. |
| `ActivityHeartbeatResumeUnavailable` | Activités | La réclamation de la tentative ne transporte aucune information de point de reprise de heartbeat. |
| `WorkflowFailedError` | Client | L’exécution a échoué. |
| `WorkflowClosedError` | Client | L’exécution a été annulée, arrêtée ou a dépassé son délai. |
| `WorkflowQueryFailedError` | Client | La requête de lecture n’avait pas de gestionnaire, ou son gestionnaire a levé une erreur. |
| `WorkflowUpdateFailedError` | Client | La mise à jour a échoué ou a été rejetée. |
| `WorkflowStreamFailedError` | Client | Le producteur a mis fin avec une erreur au [flux](#workflow-streams) que lit le client. `reason` est la raison donnée par le producteur. |
| `ActivityOutcomesLostError` | `worker.run()` | Le worker s’est arrêté alors que le Server ne répondait pas, et le résultat d’une activité terminée est perdu. `activities` indique chaque activité concernée. |
| `UnsupportedWorkflowPatchError` | `replay()` | L’historique enregistre un [patch échelonné](../features/versioning.md#staged-patches) que `stagedPatchIds` ne liste pas. |
| `TimeoutCleanupNotSupportedError` | Client | Aucun worker actif de la file de tâches n’annonce le nettoyage à l’expiration : le démarrage a donc été refusé. |
| `ServerError`, `TransportError` | Client et worker | Le Server a refusé une requête, ou elle n’a pas pu être envoyée ou lue. |

Un workflow qui lève une erreur fait échouer son exécution. Une forme que le
protocole ne peut pas exprimer, comme une attente concurrente non groupée, fait
plutôt échouer la tâche de workflow avec un refus typé. L’exécution reste
ouverte. Déployez un code corrigé, puis
[réparez l’exécution](../features/versioning.md#blocked-run).

## Si quelque chose ne fonctionne pas {#troubleshooting}

| Ce que vous voyez | Ce qu’il faut faire |
| --- | --- |
| `Cannot use import statement outside a module` | Exécutez `npm pkg set type=module`. |
| `HTTP 401 (unauthorized)` | Indiquez le jeton avec lequel le Server a été démarré. |
| `no answer from http://...` | Le Server ne s’exécute pas à cette adresse, l’`endpoint`. |
| `HTTP 409 (instance_already_started)` | Démarrez chaque workflow avec un nouveau `workflowId`. |
| `workflow "..." waits: no worker ...` | Les noms cités dans le message ne correspondent pas : la `taskQueue`, ou le nom du workflow ou de l’activité. |
| Le client attend et le worker affiche `workflow task failed` | Corrigez ce que le message indique et redémarrez le worker. L’exécution reprend toute seule. |
| `workflow task failed` avec `NondeterminismError` | Vous avez modifié le code d’un workflow qui a des exécutions ouvertes. Conservez pour elles les anciennes étapes avec [`ctx.patched()`](../features/versioning.md), redémarrez le worker et [réparez l’exécution](../features/versioning.md#blocked-run). |
| Le worker affiche `activity attempt failed` | Dans le message, `next` indique si une autre tentative suit. La `retryPolicy` de l’activité fixe le nombre de tentatives. |

## Tester des workflows dans le processus {#in-process-tests}

`WorkflowTestEnvironment` exécute un workflow dans votre test, sans Server ni
worker. Les attentes ne prennent pas de temps, car l’horloge de l’environnement
saute au temporisateur suivant :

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

- `mockActivity()` remplace une activité. Passez les vraies implémentations dans
  `activities`. Les nouvelles tentatives et les délais suivent les options de
  l’activité, et avec `{ takesSeconds: 40 }` une activité factice prend 40
  secondes sur l’horloge de l’environnement.
- Les workflows enfants listés dans `workflows` s’exécutent aussi.
  `mockChildWorkflow()` et `mockServiceOperation()` remplacent les workflows
  enfants et les opérations de service par une fonction.
- Le handle envoie des signaux, des requêtes de lecture, des mises à jour et des
  annulations. `env.sleep(3600)` avance l’horloge d’une heure.
- Du code non déterministe fait échouer le test, tout comme une exécution qui
  attend quelque chose que personne n’envoie.

L’environnement n’a ni sessions de worker, ni flux de messages, ni flux de
workflow, ni patchs échelonnés, et n’applique pas les délais de heartbeat.
Testez-les contre un
[Server de développement](/docs/testing/#test-against-a-development-server).

## Tests de relecture {#replay}

`replay(definition, history)` de `@durable-workflow/sdk/testing` exécute une
définition de workflow sur l’historique enregistré d’une exécution, sans Server ni
worker, et renvoie les étapes que le code enverrait. Faites-le avant de déployer
une modification de workflow. Un `outcome` égal à `nondeterminism` signifie que le
code modifié ne correspond plus à l’exécution, et indique la séquence et
l’événement enregistré. Une étape avec
[d’autres arguments](../features/versioning.md#test) que ceux enregistrés ne
correspond pas non plus, par exemple après que vous avez renommé un champ
d’entrée.

L’historique est l’un des suivants :

- Le fichier qu’écrit `dw workflow:history-export`, une fois parsé. Il contient
  tout ce dont `replay()` a besoin.
  [Rejouer avec chaque SDK](/docs/testing/#service-sdk-replay) en donne un
  exemple.
- Les événements de `await client.handle('order-7').history()`. Ils contiennent
  l’entrée d’une exécution démarrée par un client. Pour un workflow enfant, une
  exécution démarrée par une planification ou une exécution qui suit un
  continue-as-new, passez l’entrée dans l’option `input`, par exemple
  `{ input: ['order-7', 1999] }`. Si le workflow lit `ctx.now()` avant son premier
  résultat, passez aussi `startedAt`, tiré de la description de l’exécution.

Si vous chiffrez les payloads, passez votre décodeur dans `decodePayload`. Avec
l’option `longs: 'bigint'` du worker, passez-y
`(payload) => fromEnvelope(payload, { longs: 'bigint' })`. Un payload impossible
à décoder lève une erreur qui le signale.

Pour une exécution avec des [patchs échelonnés](../features/versioning.md#staged-patches), passez leurs
identifiants dans `stagedPatchIds`, et rejouez un export obtenu avec
`?schema_version=3` depuis la
[route d’export](/docs/testing/#replay-before-deployment).

## Ce que le SDK ne fournit pas {#not-provided}

- Des gestionnaires de mise à jour qui attendent des appels durables, et des
  branches membres de combinateur qui font plus d’un appel durable ; voir
  [Mises à jour](#updates) et
  [Groupes parallèles et sélection](#parallel-groups).
- Les appels de redrive et de réparation au niveau du client par identifiant
  de workflow ; faites plutôt le redrive et la réparation via un
  [handle](#redrive-and-repair).
- Une méthode client d’[usage des versions](../features/versioning.md#check-version-usage).

[Ce que prend en charge chaque SDK](/docs/capabilities/) compare la prise en
charge de chaque SDK.

## Pour aller plus loin {#further-reading}

- [Référence de l’API du SDK TypeScript](https://typescript.durable-workflow.com/)
- [Notes de conception](https://github.com/durable-workflow/sdk-typescript/tree/main/docs/design)
  sur le modèle d’écriture, le worker, le client, les payloads et le paquetage
- [Options d’activité selon les SDK](../defining-workflows/activities.md#options)
- [Server auto-hébergé](./server.md)
