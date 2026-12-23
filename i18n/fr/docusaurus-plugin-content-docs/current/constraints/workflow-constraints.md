---
sidebar_position: 2
title: Règles pour le code de workflow
description: Ce que le code de workflow peut faire ou non, pourquoi, et quoi utiliser à la place de l’horloge, des valeurs aléatoires, des threads et de la journalisation ordinaire, en Go, PHP, Python, Rust et TypeScript.
tags:
  - determinism
  - replay
  - logging
keywords:
  - workflow déterministe
  - contraintes des workflows
  - horloge sûre pour le replay
  - journalisation de workflow
---

import Tabs from '@theme/Tabs';
import TabItem from '@theme/TabItem';

# Règles pour le code de workflow {#workflow-constraints}

Un workflow survit à un plantage parce que le worker peut le reconstruire. Le
worker exécute de nouveau votre fonction de workflow depuis le début et lui
fournit le résultat enregistré de chaque étape terminée. Pour cela, la fonction
doit suivre chaque fois les mêmes étapes dans le même ordre. Elle doit être
**déterministe**.

Les activités suivent une autre règle. Elles ne s’exécutent pas de nouveau quand
un workflow est reconstruit, mais après un échec, une activité peut s’exécuter
une seconde fois. Elles doivent donc être [répétables sans
risque](./execution-guarantees.md).

| | Code de workflow | Code d’activité |
| --- | --- | --- |
| Réseau, fichiers, bases de données | Non | Oui |
| Horloge, valeurs aléatoires, nouveaux identifiants | Seulement via le SDK | Oui |
| Attendre | Seulement avec les temporisateurs du SDK | Oui, dans les limites de temps de l’activité |
| Threads, goroutines, tâches sans await | Non, utilisez les appels parallèles du SDK | Oui |
| État global modifiable, variables d’environnement | Non | Oui |
| Journalisation | Avec le logger du SDK | Oui |

## Quoi utiliser à la place {#replacements}

<Tabs groupId="sdk-language">
<TabItem value="go" label="Go" default>

| Au lieu de | Utilisez |
| --- | --- |
| `time.Now()` | `ctx.Now()` |
| `time.Sleep`, `time.After` | `workflow.Sleep` |
| `math/rand`, un nouvel UUID | `workflow.RandomInt64`, `workflow.RandomUUID`, `workflow.SideEffect` |
| Goroutines, canaux, `select` | `workflow.Parallel`, `workflow.All`, `workflow.Select` |
| Parcourir une map pour planifier du travail | Des clés triées |

L’[analyseur `workflowcheck`](../polyglot/go.md#workflowcheck) repère dans les
fonctions de workflow les lectures de l’horloge, les valeurs aléatoires, les
parcours de map, les goroutines, les canaux et les E/S courantes.

</TabItem>
<TabItem value="php" label="PHP">

| Au lieu de | Utilisez |
| --- | --- |
| `time()`, `new DateTimeImmutable()` | `$context->replayNow()` |
| `sleep()`, `usleep()` | `$context->sleep()` |
| `random_int()`, `uniqid()` | `$context->sideEffect()` |
| Appels directs à HTTP, à une base de données ou à un cache | `$context->activity()` |
| Appels durables concurrents | `$context->all()`, `$context->select()` |

`replayNow()` lève `ReplayClockUnavailable` quand le SDK ne peut pas prouver
l’heure ; consultez [Heure du workflow sûre pour le
replay](https://php.durable-workflow.com/build/workflows-activities/#read-replay-safe-workflow-time).

</TabItem>
<TabItem value="python" label="Python">

| Au lieu de | Utilisez |
| --- | --- |
| `datetime.now()`, `time.time()` | `ctx.replay_now()` ; `ctx.now()` est l’heure de début fixe de l’exécution |
| `time.sleep()`, `asyncio.sleep()` | `yield ctx.start_timer()` |
| `random.random()`, `uuid.uuid4()` | `ctx.random()`, `ctx.uuid4()`, `ctx.uuid7()` |
| Appels directs à HTTP, à des fichiers ou à une base de données | `yield ctx.schedule_activity()` |
| Threads ou tâches | `ctx.parallel()`, `ctx.select()`, ou un yield avec une liste de commandes |

Consultez les [Règles de déterminisme](../polyglot/python.md#replay-safe-code).

</TabItem>
<TabItem value="rust" label="Rust">

| Au lieu de | Utilisez |
| --- | --- |
| `SystemTime::now()` | `ctx.replay_now()` |
| `tokio::time::sleep` | `ctx.sleep()`, `ctx.start_timer()` |
| `thread_rng`, un nouvel UUID | `ctx.uuid_v4()`, `ctx.side_effect()` |
| `tokio::select!`, `tokio::spawn` | `ctx.select()`, `ctx.parallel()` |
| Parcourir une `HashMap` pour planifier du travail | Une `BTreeMap` ou des clés triées |

Consultez les [Règles de déterminisme
Rust](../polyglot/rust.md#rust-determinism-rules).

</TabItem>
<TabItem value="typescript" label="TypeScript">

| Au lieu de | Utilisez |
| --- | --- |
| `Date.now()`, `new Date()` | Non disponible : le SDK TypeScript n’a pas d’horloge sûre pour le replay. Passez l’heure en entrée, ou enregistrez-la avec `ctx.sideEffect()`. |
| `setTimeout` | `ctx.sleep()`, `ctx.condition()` |
| `Math.random()`, `crypto.randomUUID()` | `ctx.sideEffect()` |
| `Promise.all()`, `Promise.race()` sur des appels durables | `ctx.all()`, `ctx.race()`, `ctx.any()`, `ctx.allSettled()` |

Le worker refuse avec `ungrouped_concurrent_await` une tâche qui attend deux
appels durables ou plus avec `Promise.all()` ou `Promise.race()`. Le code de
workflow s’exécute sans bac à sable ; consultez [Définir des workflows et des
activités](../polyglot/typescript.md#define).

</TabItem>
</Tabs>

Ce que le workflow doit savoir, passez-le en entrée ou lisez-le dans une
activité. Quand vous modifiez les étapes d’un workflow qui a des exécutions
ouvertes, consultez [Modifier un workflow pendant que des exécutions sont
ouvertes](../features/versioning.md).

Un worker qui n’arrive pas à faire correspondre le code et l’historique ne
devine pas. L’exécution s’arrête et reste ouverte jusqu’à ce que vous [déployiez
un code qui convient](../features/versioning.md#blocked-run). Les [tests de
relecture](../testing.md) repèrent un tel code avant que vous ne le déployiez.

## Journalisation {#workflow-logging}

Un appel de journalisation ordinaire écrit sa ligne chaque fois que le workflow
est reconstruit. Le logger du SDK ne l’écrit que la première fois :

| SDK | Logger qui tient compte de la relecture |
| --- | --- |
| Go | `ctx.Logger()` renvoie le `*slog.Logger` du worker avec l’identité de l’exécution et de la tâche, et ignore les entrées pendant la relecture. Consultez [Métriques et journalisation](https://go.durable-workflow.com/sdk/metrics/#Recorder). |
| PHP | `$context->logger()` écrit avec le logger PSR-3 du worker, avec l’identité de l’exécution, une fois que le Server a accepté la tâche de workflow. Consultez [Journalisation de workflow consciente de la relecture](https://php.durable-workflow.com/build/workflows-activities/#log-from-workflow-code). |
| Python | `ctx.logger` reste muet pendant la relecture et n’ajoute pas l’identité de l’exécution. Consultez [Journalisation consciente de la relecture](https://python.durable-workflow.com/guides/observing/#log-from-a-workflow). |
| Rust | `ctx.logger()` écrit vers le subscriber `tracing` de l’application avec l’identité de l’exécution. Consultez [Journalisation de workflow consciente du replay](https://rust.durable-workflow.com/durable_workflow/guide/observing/index.html#log-from-a-workflow). |
| TypeScript | `ctx.logger` écrit vers le `logger` du worker avec l’identité de l’exécution, et ignore les entrées pendant la relecture. Consultez [Identité du workflow et journalisation](../polyglot/typescript.md#identity-and-logging). |

Une ligne peut quand même manquer ou apparaître deux fois quand un worker
plante. Si quelque chose doit se produire exactement quand le workflow arrive à
cet endroit, mettez-le dans une activité.
