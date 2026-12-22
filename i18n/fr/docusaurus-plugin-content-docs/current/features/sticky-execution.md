---
sidebar_position: 25
title: Exécution sticky
description: Permettre à un worker de conserver l’historique d’une exécution dans un cache borné entre les tâches de workflow, avec l’affinité indicative, les modes de relecture et les suffixes d’historique que le Durable Workflow Server enregistre, dans les SDK Go, PHP, Python, Rust et TypeScript.
tags:
  - sticky-execution
  - replay
  - operations
keywords:
  - exécution sticky
  - cache de relecture sticky
  - repli sur la relecture à froid
  - routage worker_id
  - diagnostics du cache sticky
---

import Tabs from '@theme/Tabs';
import TabItem from '@theme/TabItem';

# Exécution sticky {#sticky-execution}

L’exécution sticky permet à un worker de conserver l’historique d’une
exécution dans un cache borné, local au processus, après avoir terminé une
tâche de workflow. Quand le même worker réclame la tâche suivante de
l’exécution, le Server n’envoie que les événements enregistrés depuis, et le
worker rejoue à partir de son cache au lieu de télécharger à nouveau tout
l’historique.

L’exécution sticky économise du transfert et du décodage. Elle ne change rien
à la correction : la progression n’est validée que par l’historique durable,
et une relecture à partir de l’historique complet, appelée relecture à froid,
est toujours valide. Le code de workflow doit donner les mêmes résultats avec
un cache vide.

## Ce que le Server enregistre {#what-the-server-records}

Un worker qui termine une tâche de workflow peut revendiquer l’exécution avec
un objet `sticky_cache` dans sa complétion. La revendication nomme le worker,
le workflow, l’exécution et le build du worker, le TTL que le worker
souhaite, le dernier événement d’historique que contient le cache, et les
métriques de cache du worker. Le Server :

- exige le protocole de worker `1.18` ou ultérieur, et refuse sinon la
  complétion avec `409 portable_worker_affinity_protocol_floor_unavailable` ;
- exige que le worker ait enregistré la capacité `sticky_execution` et l’ait
  marquée comme prise en charge dans son manifeste de capacités, et refuse
  sinon avec `409 worker_capability_not_supported` ;
- exige que la revendication nomme exactement le worker qui détient la tâche,
  le workflow et l’exécution de la tâche, et l’ID de build enregistré du
  worker (ou sa version de SDK quand il n’a enregistré aucun ID de build), et
  refuse sinon avec `409 sticky_cache_identity_mismatch` ;
- refuse, avec `422 sticky_history_suffix_not_supported`, une revendication
  qui rapporte une limite mise en cache de la part d’un worker qui n’a pas
  enregistré `sticky_history_suffix` ;
- enregistre le worker comme `sticky_worker_id` de l’exécution jusqu’à
  `sticky_until`, c’est-à-dire l’heure de la complétion plus le TTL
  revendiqué. Une exécution que la complétion clôt ou poursuit en
  continue-as-new ne conserve aucune affinité ;
- conserve les métriques de cache rapportées par le worker avec son
  enregistrement.

### Identité de routage {#routing-identity}

L’affinité sticky est indicative. Elle ne réserve pas une tâche prête à son
propriétaire, ne donne pas la priorité au propriétaire et ne retarde pas les
autres workers. Les tâches de workflow prêtes sont attribuées comme
d’habitude, selon la priorité, la disponibilité et l’équité, et les
vérifications habituelles de compatibilité, de type de workflow, de file, de
capacité et de bail s’appliquent toujours. N’importe quel worker éligible
peut réclamer la tâche suivante, y compris pendant que l’affinité du
propriétaire est active et quand le propriétaire n’a aucun emplacement de
workflow libre. Augmenter le TTL ne crée pas une réservation plus longue.

Quand un worker réclame une tâche de workflow, le Server enregistre la
relecture à laquelle il doit s’attendre dans le `sticky_replay_mode` de la
tâche :

| Mode de relecture | Quand |
| --- | --- |
| `sticky_hit_expected` | Le propriétaire sticky de l’exécution a réclamé la tâche avant `sticky_until`. |
| `forced_cold_replay` | L’exécution a un propriétaire, mais un autre worker a réclamé la tâche, ou l’affinité a expiré. |
| `cold_replay` | L’exécution n’a pas de propriétaire sticky. |

Un `forced_cold_replay` n’est pas un échec. Il signifie que l’optimisation ne
s’est pas appliquée à cette tâche, ce qui est normal pendant les
déploiements, les mises à l’échelle et les redémarrages de workers.

### Suffixes d’historique {#history-suffixes}

Un worker qui enregistre à la fois `sticky_execution` et
`sticky_history_suffix` rapporte, avec chaque complétion, le dernier
événement d’historique que contient son cache. Quand ce worker réclame la
tâche suivante de l’exécution en tant que `sticky_hit_expected`, le Server
n’envoie que les événements postérieurs à cette limite, avec
`history_after_sequence` et `history_last_sequence` dans la tâche. Pour toute
autre réclamation, il envoie l’historique complet depuis le début. Un worker
dont le cache ne se termine pas exactement là où commence le suffixe écarte
l’entrée et lit l’historique complet.

## Activer le cache {#turn-on-the-cache}

<Tabs groupId="sdk-language">
<TabItem value="go" label="Go" default>

```go
package orders

import "go.durable-workflow.com/sdk/worker"

func newWorker(registry *worker.Registry) *worker.Worker {
	return worker.New(registry, worker.Config{
		TaskQueue:       "orders",
		StickyExecution: true,
		StickyCacheSize: 200,
	})
}
```

Go SDK 1.13.0 et versions ultérieures, sur un Server qui annonce
`sticky_execution` et `sticky_history_suffix` ; sur un autre Server, le
worker le journalise et s’exécute sans le cache. `StickyCacheSize` borne le
cache en nombre d’exécutions (100 par défaut, les moins récemment utilisées
en premier), le cache conserve au plus 16 Mio d’historique, et une entrée
expire après 300 secondes. Consultez
[Exécution sticky](../polyglot/go.md#sticky-execution) dans le guide du SDK
Go.

</TabItem>
<TabItem value="php" label="PHP">

```php
<?php

use DurableWorkflow\Client;
use DurableWorkflow\Worker;

function ordersWorker(Client $client): Worker
{
    return new Worker(
        $client,
        'orders',
        stickyCacheCapacity: 200,
        stickyCacheTtlSeconds: 300,
    );
}
```

Tous les workers PHP conservent un cache sticky et enregistrent
`sticky_execution` et `sticky_history_suffix`. Le cache contient par défaut
100 exécutions pendant 300 secondes ; les deux valeurs doivent être
positives. `Worker::stickyCacheMetrics()` renvoie ses compteurs `hit`,
`miss`, `eviction` et `forced_cold_replay`.

</TabItem>
<TabItem value="python" label="Python">

```python
from durable_workflow import Worker


def orders_worker(client, workflows, activities):
    return Worker(
        client,
        task_queue="orders",
        workflows=workflows,
        activities=activities,
        sticky_cache_capacity=200,
        sticky_cache_max_bytes=16 * 1024 * 1024,
        sticky_cache_ttl_seconds=300,
    )
```

Le cache est désactivé par défaut ; une `sticky_cache_capacity` supérieure à
zéro l’active. Il stocke l’historique encodé, borné par le nombre
d’exécutions, le nombre total d’octets et le TTL ; prévoyez donc de la
mémoire supplémentaire pour le décodage et la relecture. Consultez le
[guide d’exécution sticky de Python](https://python.durable-workflow.com/guides/sticky-execution/).

</TabItem>
<TabItem value="rust" label="Rust">

```rust
use durable_workflow::{Result, StickyCacheOptions, Worker};
use std::time::Duration;

pub fn configure(worker: Worker) -> Result<Worker> {
    worker.sticky_cache(
        StickyCacheOptions::new(200)
            .max_history_bytes(16 * 1024 * 1024)
            .ttl(Duration::from_secs(300)),
    )
}
```

Rust SDK 3.4.0 et versions ultérieures. Le cache est désactivé par défaut. Il
contient l’historique encodé, pas des instances de workflow vivantes, et
chaque relecture décode un instantané neuf. `Worker::sticky_cache_metrics()`
renvoie ses compteurs. Consultez
[Exécution sticky bornée](../polyglot/rust.md#bounded-sticky-execution) dans
le guide du SDK Rust.

</TabItem>
<TabItem value="typescript" label="TypeScript">

```ts title="sticky-worker.ts"
import { type ActivityImplementation, Worker } from '@durable-workflow/sdk/worker';
import type { WorkflowDefinition } from '@durable-workflow/sdk/workflow';

export function ordersWorker(
  workflows: WorkflowDefinition<readonly never[], unknown>[],
  activities: ActivityImplementation<readonly never[], unknown>[],
): Worker {
  return new Worker({
    endpoint: 'http://localhost:8080',
    token: process.env.DW_WORKER_TOKEN,
    taskQueue: 'orders',
    workflows,
    activities,
    stickyCacheSize: 200,
    stickyCacheTtlSeconds: 300,
  });
}
```

TypeScript SDK 0.4.0 et versions ultérieures. L’exécution sticky est activée
par défaut, avec 100 exécutions et un TTL de 300 secondes ;
`stickyCacheSize: 0` la désactive. Le worker conserve en mémoire le workflow
en cours lui-même ; une tâche chaude le poursuit donc avec les seuls nouveaux
événements. Les historiques qu’il conserve pour ces exécutions sont bornés à
environ 16 Mio par worker. Consultez
[Exécuter un worker](../polyglot/typescript.md#worker) dans le guide du SDK
TypeScript.

</TabItem>
</Tabs>

Une entrée de cache est indexée par ID de workflow, ID d’exécution et ID de
build. Quand une entrée est absente, évincée, expirée ou ne correspond pas à
la tâche, le worker rejoue l’historique complet.

## Déploiements, drainage et mise en production {#deployments-drain-and-rollout}

Les workers de remplacement n’héritent pas des caches ; une mise en
production fait donc augmenter `forced_cold_replay` jusqu’à ce que les
nouveaux workers aient réchauffé les leurs. Donnez à chaque processus worker
un ID de worker unique, afin que les diagnostics puissent distinguer un
ancien propriétaire de cache d’un nouveau processus. Un worker en cours de
drainage cesse de réclamer de nouvelles tâches, et les autres workers
rejouent ses exécutions à froid sans attendre l’expiration de son affinité.

La compatibilité des builds et le routage par définition de workflow
décident toujours si un worker peut exécuter une tâche de workflow.
L’exécution sticky n’oriente jamais une exécution vers du code incapable de
la rejouer ; consultez
[Compatibilité et routage des workers](../polyglot/worker-compatibility-routing.md).

## Métriques et diagnostics {#metrics-and-diagnostics}

Les métriques d’exploitation rapportent l’exécution sticky de l’espace de
noms sous `sticky_execution` :

| Métrique | Signification |
| --- | --- |
| `active_sticky_runs` | Exécutions ouvertes dont l’affinité n’a pas expiré. |
| `ready_sticky_tasks` | Tâches de workflow prêtes de ces exécutions. Elles ne sont pas réservées à leurs propriétaires. |
| `leased_sticky_tasks` | Tâches de workflow sous bail réclamées avec une affinité enregistrée. |
| `hit_expected_last_minute` | Réclamations étiquetées `sticky_hit_expected` au cours de la dernière minute. |
| `forced_cold_replay_last_minute`, `miss_last_minute` | Réclamations étiquetées `forced_cold_replay` au cours de la dernière minute. |
| `cold_replay_last_minute` | Réclamations étiquetées `cold_replay` au cours de la dernière minute. |
| `hit_rate_last_minute`, `miss_rate_last_minute` | Succès attendus et relectures à froid forcées, en proportion du total des deux. |
| `capacity_pressure_tasks` | Le même compte que `ready_sticky_tasks`. |

Un faible taux de succès peut venir d’autres workers qui réclament des
tâches, de l’expiration du TTL, du remplacement de workers ou de l’éviction
du cache. Comparez les ID des workers qui réclament et les métriques de cache
que rapportent les workers avant de modifier un TTL ou une taille de cache.
Un taux élevé de relectures à froid forcées signifie que le cache
n’économise pas de travail, pas que quelque chose ne va pas.

## Code sûr à la relecture {#replay-safe-code}

Le code de workflow doit se comporter de la même façon avec un cache chaud et
avec une relecture à froid. Fondez les décisions uniquement sur l’historique
durable : entrées, résultats d’activité, temporisateurs, signaux, mises à
jour, effets de bord et marqueurs de version. Ne vous appuyez pas sur des
variables globales mutables, des fichiers locaux, des sockets ouverts,
l’identité des objets, des valeurs aléatoires ou l’horloge système. Un cache
chaud peut préserver un tel état par accident pendant une tâche, puis le
perdre à la suivante. Consultez
[Contraintes des workflows](../constraints/workflow-constraints.md) et
[Effets de bord](./side-effects.md).

## Prise en charge par SDK {#support-by-sdk}

| SDK | Exécution sticky |
| --- | --- |
| Go | 1.13.0 et versions ultérieures, avec `worker.Config.StickyExecution`. |
| PHP | Tous les workers, avec une taille et un TTL configurables. |
| Python | Avec une `sticky_cache_capacity` supérieure à zéro. |
| Rust | 3.4.0 et versions ultérieures, avec `Worker::sticky_cache(...)`. |
| TypeScript | 0.4.0 et versions ultérieures, sauf si `stickyCacheSize` vaut 0. |

Consultez [Affinité portable des workers](../polyglot/portable-worker-affinity.md)
pour la façon dont les workers déclarent la capacité.
