---
sidebar_position: 10
title: SDK TypeScript
description: Installez le SDK TypeScript, exécutez et testez un worker complet pour un vrai service, et découvrez ce qui est différent en TypeScript.
tags:
  - TypeScript
  - SDK
  - workers
  - polyglot
keywords:
  - SDK TypeScript
  - '@durable-workflow/sdk'
  - worker TypeScript
  - workflow Node.js
  - npm
---

# SDK TypeScript {#typescript-sdk}

Si vous débutez, suivez d’abord le [démarrage
rapide](/docs/quickstart/#choose-one-language) et [Votre deuxième
workflow](/docs/second-workflow/), tous deux en TypeScript. Cette page présente
un worker complet pour un vrai service et ce qui est différent en TypeScript. La
[documentation du SDK TypeScript](https://typescript.durable-workflow.com/)
contient toutes les fonctions et tous les types.

## Installer {#install}

Dans un répertoire vide, créez d’abord un projet. Avec `type=module`, Node.js
lit vos fichiers comme des modules ES :

```bash
npm init -y
npm pkg set type=module
%%artifact.typescriptNpmInstallCommand%%
```

| Environnement d’exécution | Ce qui s’y exécute |
| --- | --- |
| Node.js 22.18 ou plus récent, Bun, Deno | Les workers et les clients |
| Cloudflare Workers, Vercel Edge Functions, navigateurs | Le client |

Node.js exécute directement les fichiers TypeScript. Pour votre éditeur et pour
vérifier les types avec `npx tsc`, installez deux paquets et enregistrez ce
fichier :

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

Si votre build produit du JavaScript, remplacez `noEmit` par `outDir`, et
`allowImportingTsExtensions` par `"rewriteRelativeImportExtensions": true`.

## Se connecter et exécuter un worker {#worker}

Placez le workflow et la définition de son activité dans un même fichier. Les
workers et les clients l’importent tous les deux :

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

Le SDK ne lit aucune variable d’environnement de lui-même. Lisez-les dans votre
programme, avec les [noms communs à tous les SDK](./sdk-environment.md) :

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

Ce programme démarre une commande et attend son résultat :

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

Exécutez `node worker.ts` dans un terminal et `node start.ts` dans un autre.

- **Noms :** ce sont `orders.process` et `orders.ship` qui comptent. Vous pouvez
  renommer les constantes, et un worker dans un autre langage peut utiliser les
  mêmes noms.
- **Ce qui s’exécute en même temps :** quatre tâches de workflow et huit
  activités par défaut.
- **Arrêt :** après Ctrl+C ou un `SIGTERM`, le worker n’accepte plus de
  nouvelles tâches et laisse 25 secondes aux activités en cours pour se
  terminer. `activityShutdownGraceMs` modifie cette durée. Le délai d’arrêt de
  votre conteneur doit être plus long que celui du worker.

## Tester {#testing}

Ce test n’a besoin ni de Server ni de worker. Une fonction remplace l’activité,
et une attente comme `ctx.sleep()` ne prend aucun temps :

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

Lancez-le avec `node --test`. [Tests](../testing.md) montre comment tester des
signaux, de longues attentes et des échecs, et comment vérifier du code modifié
avec une exécution enregistrée.

## Ce qui est différent en TypeScript {#differences}

### Du code qui peut être rejoué {#define}

Après un redémarrage, le worker exécute de nouveau votre workflow depuis le
début, avec les résultats enregistrés. Il doit alors suivre les mêmes étapes
dans le même ordre. Dans un workflow, écrivez :

| Au lieu de | Ceci |
| --- | --- |
| `Date.now()`, `new Date()` | `ctx.now()` |
| `Math.random()`, `crypto.randomUUID()` | `await ctx.sideEffect(() => …)` |
| `setTimeout` | `await ctx.sleep(…)` |
| `fetch`, des fichiers, une base de données | une activité |

`Promise.all`, `Promise.allSettled`, `Promise.race` et `Promise.any` fonctionnent
avec des étapes, et chaque branche peut en contenir plusieurs. Utilisez `ctx.all`
ou `ctx.race` si vous attendez une condition, si les autres étapes doivent être
annulées quand l’une échoue, ou si l’historique doit indiquer quelle étape a
gagné.

Avant de changer les étapes d’un workflow qui a des exécutions ouvertes, lisez
[Modifier un workflow pendant que des exécutions sont
ouvertes](../features/versioning.md).

### Écrivez `await` avant chaque étape {#unhandled-rejections}

Si un workflow se termine juste après une étape sans `await`, cette étape ne
peut plus s’exécuter. Le SDK fait alors échouer la tâche de workflow, et le
journal du worker indique l’étape et sa ligne. Corrigez le code et redémarrez le
worker, et l’exécution reprend. Il en va de même quand vous utilisez la promesse
d’une étape comme si c’était le résultat, comme dans `` `Hello ${name}` ``. Si
le workflow attend autre chose après l’étape oubliée, celle-ci s’exécute
peut-être, et le journal ne contient qu’un avertissement.

Si une étape peut être omise, par exemple le remplissage d’un cache, écrivez
`ctx.activity(warmUpCache, orderId).ignore()`. Son exécution n’est pas certaine :
si le workflow se termine avant, l’étape est annulée ou ne démarre jamais.
Pour démarrer un workflow enfant et continuer sans son résultat, écrivez
`ctx.child(sendInvoice, { args: [orderId] }).ignore()`. Placez toujours `await` devant une étape qui doit avoir lieu, comme une dernière
notification.

Placez aussi `await` devant les fonctions `async` que vous écrivez vous-même. Si
l’une d’elles échoue et que rien ne gère son erreur, la tâche de workflow
échoue, et le worker consigne l’erreur dans son journal.

### Nombres et dates {#payloads}

Un `number` sans partie décimale arrive dans les autres langages comme un
entier. Pour une valeur telle qu’un prix de 7.0, envoyez `avroDouble(7)`. Un
entier supérieur à 2^53 a besoin de l’option `longs: 'bigint'` sur le worker ou
le client. Envoyez les dates sous forme de chaînes ISO 8601, car un `Date` est
refusé.

## Si quelque chose ne fonctionne pas {#troubleshooting}

| Ce que vous voyez | Ce qu’il faut faire |
| --- | --- |
| `Cannot use import statement outside a module` | Exécutez `npm pkg set type=module`. |
| `HTTP 401 (unauthorized)` | Définissez le jeton avec lequel le Server a été démarré. |
| `no answer from http://...` | Démarrez le Server, ou corrigez l’`endpoint` dans votre code. |
| `HTTP 409 (instance_already_started)` | Démarrez chaque workflow avec un nouveau `workflowId`. |
| `workflow "..." waits: no worker ...` | Démarrez le worker. S’il tourne déjà, comparez les noms du message avec les vôtres : la `taskQueue`, et le nom du workflow ou de l’activité. |
| Le client attend, et le worker affiche `workflow task failed` | Corrigez ce que le message indique et redémarrez le worker. L’exécution reprend toute seule. |
| `workflow task failed` avec `NondeterminismError` | Vous avez changé le code d’un workflow qui a des exécutions ouvertes. Gardez pour elles les anciennes étapes avec [`ctx.patched()`](../features/versioning.md) et redémarrez le worker. [L’exécution reprend d’elle-même](../features/versioning.md#blocked-run). |
| Le worker affiche `activity attempt failed` | `next` dans le message indique si une autre tentative suit. La `retryPolicy` de l’activité définit leur nombre. |

## Pour aller plus loin dans la documentation du SDK TypeScript {#more}

| Vous voulez savoir | Page |
| --- | --- |
| Toutes les opérations possibles dans un workflow, avec un exemple | [`WorkflowContext`](https://typescript.durable-workflow.com/api/sdk/workflow/WorkflowContext/) |
| Comment démarrer et trouver des exécutions, les planifications, les espaces de noms | [`Client`](https://typescript.durable-workflow.com/api/sdk/client/Client/) |
| Les signaux, les requêtes de lecture et les mises à jour envoyés à une exécution | [`WorkflowHandle`](https://typescript.durable-workflow.com/api/sdk/client/WorkflowHandle/) |
| Les réglages d’un worker | [`WorkerOptions`](https://typescript.durable-workflow.com/api/sdk/worker/WorkerOptions/) |
| Les relances et les limites de temps d’une activité | [`ActivityOptions`](https://typescript.durable-workflow.com/api/sdk/workflow/ActivityOptions/) |
| Les heartbeats dans les longues activités | [`ActivityContext`](https://typescript.durable-workflow.com/api/sdk/worker/ActivityContext/#heartbeat) |
| Comment annuler les effets d’étapes terminées | [`Saga`](https://typescript.durable-workflow.com/api/sdk/workflow/Saga/) |
| Comment tester sans Server et rejouer des exécutions enregistrées | [`testing`](https://typescript.durable-workflow.com/api/sdk/testing/) |

Ce qui fonctionne de la même façon dans tous les langages, comme les signaux,
les minuteurs et les workflows enfants, se trouve sous [Créer des
workflows](../defining-workflows/workflows.md), avec des exemples en TypeScript.
[Ce que prend en charge chaque SDK](../capabilities.md) montre ce que TypeScript
n’a pas.

## Essayer l’application d’exemple {#try-the-sample-app}

[`typescript-fastify`](https://github.com/durable-workflow/sample-app/tree/main/apps/typescript-fastify)
est une application [Fastify](https://fastify.dev). Dans un clone de la Sample
App :

```bash
scripts/dev typescript-fastify
```
