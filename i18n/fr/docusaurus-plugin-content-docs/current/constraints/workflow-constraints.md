---
sidebar_position: 2
description: Les règles de déterminisme du code de workflow dans les SDK Go, PHP, Python, Rust et TypeScript, les utilitaires sûrs à la relecture qui remplacent les horloges, l’aléatoire et les entrées-sorties, et la journalisation qui tient compte de la relecture.
---

import Tabs from '@theme/Tabs';
import TabItem from '@theme/TabItem';

# Contraintes des workflows {#workflow-constraints}

Chaque tâche de workflow donne à un worker l’historique de l’exécution, et le
SDK exécute de nouveau la fonction de workflow depuis le début, en faisant
correspondre chaque appel durable qu’elle effectue aux événements enregistrés.
La fonction de workflow doit effectuer les mêmes appels durables, dans le même
ordre, chaque fois qu’elle voit le même historique. Si ce n’est pas le cas, le
SDK ne peut pas faire correspondre l’historique, la tâche de workflow échoue,
et le Server enregistre l’échec et relance la tâche au lieu d’enregistrer de
nouvelles commandes.

Le code de workflow ne doit donc dépendre de rien qui puisse changer d’une
exécution à l’autre du même historique :

- **L’horloge.** Utilisez l’horloge sûre à la relecture du SDK quand il en a
  une, transmettez l’heure en argument, ou enregistrez-la avec un
  [effet de bord](../features/side-effects.md). Attendez avec des
  temporisateurs durables, jamais en mettant le thread en pause.
- **L’aléatoire et les nouveaux identifiants.** Utilisez les utilitaires sûrs
  à la relecture du SDK ou un effet de bord.
- **Les entrées-sorties et l’état vivant.** Les appels réseau, les fichiers,
  les bases de données, les caches, les variables d’environnement,
  l’utilisateur courant et l’état global modifiable ont leur place dans les
  activités. Transmettez en arguments les valeurs dont le workflow a besoin, ou
  lisez-les dans une activité.
- **La concurrence.** N’exécutez des appels durables en parallèle qu’au moyen
  des utilitaires de parallélisme et de sélection du SDK. Les threads, les
  goroutines et les courses de promesses ordinaires se terminent dans un ordre
  qui dépend du timing.
- **L’itération non ordonnée.** Triez les clés d’une map avant d’en tirer du
  travail à planifier.
- **Les modifications de code.** Changer les appels durables qu’effectue un
  workflow en cours d’exécution nécessite un
  [marqueur de version](../features/versioning.md).

<Tabs groupId="sdk-language">
<TabItem value="go" label="Go" default>

| Au lieu de | Utilisez |
| --- | --- |
| `time.Now()` | `ctx.Now()` |
| `time.Sleep`, `time.After` | `workflow.Sleep` |
| `math/rand`, un nouvel UUID | `workflow.RandomInt64`, `workflow.RandomUUID`, `workflow.SideEffect` |
| Goroutines, canaux, `select` | `workflow.Parallel`, `workflow.All`, `workflow.Select` |
| Parcourir une map pour planifier du travail | Des clés triées |

L’[analyseur `workflowcheck`](../polyglot/go.md#workflowcheck) détecte dans
les fonctions de workflow les lectures d’horloge, les valeurs aléatoires,
l’itération sur des maps, les goroutines, les canaux et les entrées-sorties
courantes.

</TabItem>
<TabItem value="php" label="PHP">

| Au lieu de | Utilisez |
| --- | --- |
| `time()`, `new DateTimeImmutable()` | `$context->replayNow()` |
| `sleep()`, `usleep()` | `$context->sleep()` |
| `random_int()`, `uniqid()` | `$context->sideEffect()` |
| Appels HTTP, base de données ou cache directs | `$context->activity()` |
| Appels durables concurrents | `$context->all()`, `$context->select()` |

`replayNow()` lève `ReplayClockUnavailable` là où le SDK ne peut pas garantir
l’heure ; consultez [Heure de workflow sûre à la relecture](../polyglot/php.md#replay-safe-workflow-time).

</TabItem>
<TabItem value="python" label="Python">

| Au lieu de | Utilisez |
| --- | --- |
| `datetime.now()`, `time.time()` | `ctx.replay_now()` ; `ctx.now()` est l’heure de démarrage fixe de l’exécution |
| `time.sleep()`, `asyncio.sleep()` | `yield ctx.start_timer()` |
| `random.random()`, `uuid.uuid4()` | `ctx.random()`, `ctx.uuid4()`, `ctx.uuid7()` |
| Appels HTTP, fichier ou base de données directs | `yield ctx.schedule_activity()` |
| Threads ou tâches | `ctx.parallel()`, `ctx.select()`, ou produire (`yield`) une liste de commandes |

Consultez [Règles de déterminisme](../polyglot/python.md#determinism-rules).

</TabItem>
<TabItem value="rust" label="Rust">

| Au lieu de | Utilisez |
| --- | --- |
| `SystemTime::now()` | `ctx.replay_now()` |
| `tokio::time::sleep` | `ctx.sleep()`, `ctx.start_timer()` |
| `thread_rng`, un nouvel UUID | `ctx.uuid_v4()`, `ctx.side_effect()` |
| `tokio::select!`, `tokio::spawn` | `ctx.select()`, `ctx.parallel()` |
| Parcourir une `HashMap` pour planifier du travail | Une `BTreeMap` ou des clés triées |

Consultez [Règles de déterminisme en Rust](../polyglot/rust.md#rust-determinism-rules).

</TabItem>
<TabItem value="typescript" label="TypeScript">

| Au lieu de | Utilisez |
| --- | --- |
| `Date.now()`, `new Date()` | Non fourni : le SDK TypeScript n’a pas d’horloge sûre à la relecture. Transmettez l’heure en entrée, ou enregistrez-la avec `ctx.sideEffect()`. |
| `setTimeout` | `ctx.sleep()`, `ctx.condition()` |
| `Math.random()`, `crypto.randomUUID()` | `ctx.sideEffect()` |
| `Promise.all()`, `Promise.race()` sur des appels durables | `ctx.all()`, `ctx.race()`, `ctx.any()`, `ctx.allSettled()` |

Le worker refuse avec `ungrouped_concurrent_await` une tâche qui attend deux
appels durables ou plus via `Promise.all()` ou `Promise.race()`. Le code de
workflow s’exécute sans bac à sable ; consultez
[Définir des workflows et des activités](../polyglot/typescript.md#define).

</TabItem>
</Tabs>

Les [tests de relecture](../testing.md) sur des historiques enregistrés
détectent ce que ces règles et ces outils laissent passer.

## Journaliser depuis le code de workflow {#workflow-logging}

Le SDK rejoue un workflow depuis son historique à chaque tâche de workflow ;
un appel de journalisation ordinaire dans le code de workflow écrit donc de
nouveau à chaque tâche. Un workflow de 50 étapes journalise sa première ligne
50 fois. Utilisez plutôt le journaliseur du SDK qui tient compte de la
relecture. Il n’écrit que lorsque le code s’exécute pour la première fois.

| SDK | Journaliseur tenant compte de la relecture |
| --- | --- |
| Go | `ctx.Logger()` renvoie le `*slog.Logger` du worker avec l’identité de l’exécution et de la tâche, et ignore les enregistrements pendant la relecture. Consultez [Métriques et journalisation](../polyglot/go.md#metrics). |
| PHP | `$context->logger()` écrit via le journaliseur PSR-3 du worker, avec l’identité de l’exécution, une fois que le Server a accepté la tâche de workflow. Consultez [Journalisation de workflow tenant compte de la relecture](../polyglot/php.md#workflow-logging). |
| Python | `ctx.logger` est silencieux pendant la relecture et n’ajoute aucune identité d’exécution. Consultez [Journalisation tenant compte de la relecture](../polyglot/python.md#replay-aware-logging). |
| Rust | `ctx.logger()` écrit dans le subscriber `tracing` de l’application avec l’identité de l’exécution. Consultez [Journalisation de workflow tenant compte de la relecture](../polyglot/rust.md#workflow-logging). |
| TypeScript | `ctx.logger` écrit dans le `logger` du worker avec l’identité de l’exécution, et ignore les enregistrements pendant la relecture. Consultez [Identité du workflow et journalisation](../polyglot/typescript.md#identity-and-logging). |

La journalisation est une observation du processus, pas un effet durable.
Gardez les décisions du workflow indépendantes de l’état de relecture et de la
livraison des journaux. Un journaliseur qui tient compte de la relecture n’est
pas une outbox exactement une fois : un worker qui s’arrête entre l’acceptation
de la tâche par le Server et l’écriture perd ces lignes, et le journaliseur
Rust peut répéter un message provenant d’une tentative qui n’a jamais été
validée. Placez les effets métier durables derrière une activité.
