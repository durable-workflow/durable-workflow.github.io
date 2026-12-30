---
sidebar_position: 23
title: Activités locales
description: Exécuter une activité courte à l’intérieur du worker de workflow pendant sa tâche de workflow, avec les tentatives, les relances et le résultat que le Durable Workflow Server enregistre comme un historique d’activité ordinaire, dans les SDK Go, PHP, Python, Rust et TypeScript.
tags:
  - activities
  - workers
  - execution
keywords:
  - activités locales
  - localActivity
  - record_local_activity
  - activité dans le même processus
  - bail de tâche de workflow
---

import Tabs from '@theme/Tabs';
import TabItem from '@theme/TabItem';
import SdkSupport from '@site/src/components/SdkSupport';

# Activités locales {#local-activities}

Une activité locale s’exécute à l’intérieur du worker de workflow pendant
qu’il détient une tâche de workflow, au lieu de passer par une file de tâches
d’activité. Le worker exécute lui-même les tentatives et les rapporte avec la
complétion de la tâche. Le Server les enregistre comme un historique
d’activité ordinaire ; la relecture, l’export d’historique et Waterline voient
donc une activité comme les autres, marquée comme locale.

Utilisez une activité locale pour un travail court et idempotent que le
worker de workflow peut faire lui-même, comme une lecture de cache, une
validation rapide ou un appel à un service interne rapide. Utilisez une
[activité](../defining-workflows/activities.md) ordinaire pour les E/S lentes,
le travail gourmand en CPU, le travail qui a besoin de ses propres workers ou
de sa propre file, et tout ce qui doit continuer à s’exécuter si le worker de
workflow est perdu.

## Ce que le Server enregistre {#what-the-server-records}

Une activité locale parvient au Server sous la forme d’une commande
`record_local_activity` dans une complétion de tâche de workflow. La commande
transporte le type d’activité, ses arguments, ses réglages de relance et de
délai d’expiration, chaque tentative que le worker a exécutée avec son
résultat et ses heartbeats, ainsi que le résultat ou l’échec final. Le
Server :

- exige que la commande liste ses tentatives ;
- exige que le worker qui détient la tâche ait enregistré la capacité
  `local_activities` et l’ait marquée comme prise en charge dans son manifeste
  de capacités, et refuse sinon avec `409 worker_capability_not_supported` ;
- refuse les options qui n’ont de sens que pour une activité mise en file :
  une file de tâches, une session de worker et un délai d’expiration
  schedule-to-start ;
- enregistre l’activité dans la même transaction que le reste de la
  complétion : `ActivityScheduled`, `ActivityStarted`, un
  `ActivityHeartbeatRecorded` par heartbeat rapporté, `ActivityRetryScheduled`
  entre les tentatives, et un événement terminal : `ActivityCompleted`,
  `ActivityFailed`, `ActivityTimedOut` ou `ActivityCancelled`. Chaque
  événement porte `execution_mode: local` et `local_activity: true`, et les
  options de l’exécution d’activité enregistrent `execution_mode: local` ;
- ne crée aucune tâche d’activité ; aucun worker d’activité ne l’interroge
  donc jamais.

Le Server borne chaque commande : au plus 100 tentatives, au plus 1 000
heartbeats par tentative et par commande, une durée de tentative ou de
heartbeat d’au plus sept jours, un délai entre relances d’au plus
86 400 secondes, et des détails d’échec d’au plus 64 Kio. Il refuse une
complétion dont la commande dépasse ces bornes et n’en enregistre rien.

Les workers peuvent aussi emprunter le chemin préparé que le Server annonce sous le nom
`prepared_local_activities`. Le Server y admet chaque tentative avant
l’exécution du callback et enregistre ses heartbeats et son résultat au fur et
à mesure. C’est le chemin que prend une activité locale à l’intérieur d’une
portée d’annulation ou d’un groupe parallèle, lorsqu’un SDK le prend en
charge.

Les métriques d’exploitation comptent les activités locales séparément des
activités mises en file, sous `activities.local`, `activities.local_open` et
`activities.local_attempts`. Le Server publie le contrat dans
`GET /api/cluster/info` sous
`worker_protocol.server_capabilities.local_activities`.

## Appeler une activité locale {#call-a-local-activity}

Chaque exemple valide une adresse avec une activité locale qui autorise trois
tentatives d’au plus dix secondes chacune. L’activité doit être enregistrée
sur le même worker que le workflow.

<Tabs groupId="sdk-language">
<TabItem value="go" label="Go" default>

```go
package addresses

import (
	"time"

	dw "go.durable-workflow.com/sdk"
	"go.durable-workflow.com/sdk/worker"
	"go.durable-workflow.com/sdk/workflow"
)

type Address struct {
	Street string
	City   string
}

var Validate = dw.Activity[Address, bool]("addresses.validate")

func checkAddress(ctx workflow.Context, address Address) (bool, error) {
	return workflow.CallLocalActivityWithOptions(ctx, Validate, address, workflow.LocalActivityOptions{
		StartToCloseTimeout: 10 * time.Second,
		RetryPolicy:         &workflow.ActivityRetryPolicy{MaxAttempts: 3},
	})
}

func newWorker(registry *worker.Registry) *worker.Worker {
	return worker.New(registry, worker.Config{TaskQueue: "addresses", LocalActivities: true})
}
```

Le worker s’y inscrit avec `worker.Config.LocalActivities`, et l’enregistrement
échoue avec `local_activities_unavailable` sur un Server qui ne les annonce pas.
Une activité locale peut aussi s’exécuter dans une portée d’annulation ou une
branche `workflow.Parallel`, par le chemin préparé. Un worker doté d’un
`Protector` de charges utiles refuse les activités locales. Consultez [Activités
locales](https://go.durable-workflow.com/sdk/workflow/#CallLocalActivity) dans
la documentation Go.

</TabItem>
<TabItem value="php" label="PHP">

```php
<?php

use DurableWorkflow\Attribute\Workflow;
use DurableWorkflow\Worker\WorkflowContext;

final class CheckAddressWorkflow
{
    #[Workflow('addresses.check')]
    public function run(WorkflowContext $context, array $address): bool
    {
        return $context->localActivity('addresses.validate', [$address], [
            'start_to_close_timeout' => 10,
            'retry_policy' => ['max_attempts' => 3],
        ]);
    }
}
```

Tous les workers PHP prennent en charge les activités locales ; aucune
activation n’est nécessaire. `localActivity()` accepte `retry_policy`,
`start_to_close_timeout`, `schedule_to_close_timeout` et `heartbeat_timeout`,
et lève `InvalidArgumentException` pour toute autre option. Un worker
construit avec `activityProcesses: true` et
`enablePreparedLocalActivities: true` utilise le chemin préparé, qui autorise
aussi une `cancellation_policy`. N'activez ou ne désactivez cette option que lorsqu'aucune
exécution n'est ouverte.

**Sans `enablePreparedLocalActivities`, une activité locale ne peut pas s'exécuter dans une portée
d'annulation ouverte.** L'exécution y
reste arrêtée. Utilisez plutôt une activité normale, ou exécutez l'activité locale après la
portée. Dans une portée annulée, un nettoyage peut en contenir une, dans un
[bouclier](./cancel-and-terminate.md#shield).

</TabItem>
<TabItem value="python" label="Python">

```python
from durable_workflow import workflow


@workflow.defn(name="addresses.check")
class CheckAddress:
    def run(self, ctx, address):
        return (yield ctx.local_activity(
            "addresses.validate",
            [address],
            start_to_close_timeout=10,
            retry_policy={"max_attempts": 3},
        ))
```

Tous les workers Python qui exécutent des workflows prennent en charge les
activités locales ; aucune activation n’est nécessaire.
`ctx.local_activity()` accepte `retry_policy`, `start_to_close_timeout`,
`schedule_to_close_timeout`, `heartbeat_timeout` et, sur le chemin préparé,
`cancellation_policy`. Un workflow qui exige la protection des charges utiles
ne peut pas en appeler.

</TabItem>
<TabItem value="rust" label="Rust">

```rust
use durable_workflow::{ActivityRetryPolicy, LocalActivityOptions, Worker, json};
use std::time::Duration;

pub fn configure(worker: Worker) -> Worker {
    let mut worker = worker.local_activities(true);
    worker.register_workflow("addresses.check", |ctx, input| async move {
        let address = input.get(0).cloned().unwrap_or_default();
        ctx.local_activity_with_options(
            "addresses.validate",
            LocalActivityOptions::new()
                .retry_policy(ActivityRetryPolicy::new(3))
                .start_to_close_timeout(Duration::from_secs(10)),
            json!([address]),
        )
        .await
    });
    worker
}
```

Le worker s’y inscrit avec `Worker::local_activities(true)` et enregistre
l’activité avec les méthodes d’enregistrement ordinaires. Les callbacks
asynchrones doivent rendre la main à Tokio. Consultez [Activités
locales](https://rust.durable-workflow.com/durable_workflow/struct.LocalActivityOptions.html)
dans la documentation Rust.

</TabItem>
<TabItem value="typescript" label="TypeScript">

```ts title="check-address.ts"
import { defineActivity, defineWorkflow } from '@durable-workflow/sdk/workflow';

interface Address {
  street: string;
  city: string;
}

const validate = defineActivity<[address: Address], boolean>('addresses.validate', {
  startToCloseTimeout: 10,
  retryPolicy: { maxAttempts: 3 },
});

export const checkAddress = defineWorkflow('addresses.check', async (ctx, address: Address) => {
  return await ctx.localActivity(validate, address);
});
```

Un worker qui exécute des workflows prend en charge les activités locales ;
aucune activation n’est nécessaire. Une activité locale ne s’exécute que dans
la portée racine et en dehors de `ctx.all()` et des autres combinateurs, et sa
référence ne peut pas définir de `taskQueue`, de `scheduleToStartTimeout` ni
la politique d’annulation `abandon`. Consultez
[`ctx.localActivity()`](https://typescript.durable-workflow.com/api/sdk/workflow/WorkflowContext/#localactivity) dans la référence de l’API TypeScript.

</TabItem>
</Tabs>

## Relances, délais d’expiration et heartbeats {#retries-timeouts-and-heartbeats}

Le worker exécute chaque tentative pendant qu’il détient la tâche de workflow,
et renouvelle le bail de la tâche pendant l’exécution de la tentative. Les
délais d’expiration ont le même sens que pour une activité mise en file :

| Délai d’expiration | Limite |
| --- | --- |
| `start_to_close_timeout` | Une tentative. Sans délai défini, les cinq SDK accordent une heure à une tentative. |
| `schedule_to_close_timeout` | L’ensemble des tentatives et de leurs délais entre relances. |
| `heartbeat_timeout` | L’intervalle entre deux heartbeats pendant une tentative. |

Contrairement à une activité ordinaire, une activité locale n’a qu’une tentative,
sauf si sa politique de relance en prévoit davantage, car chaque relance fait
attendre la tâche de workflow. Une politique autorise au plus 100 tentatives. Un
échec qui épuise les tentatives parvient au code de workflow comme l’échec
d’activité ordinaire du SDK, comme pour une activité mise en file ; consultez
[Échecs et reprise](../failures-and-recovery.md#handling-exceptions).

Sur le chemin en ligne, le worker attend le délai de chaque relance pendant
qu’il détient la tâche de workflow ; tout le calendrier de relances doit donc
tenir dans une seule tâche de workflow. Gardez les activités locales courtes
et leurs calendriers de relances réduits, et utilisez une activité mise en
file pour les calendriers longs.

## Perte de worker et relecture {#worker-loss-and-replay}

La relecture lit l’événement terminal enregistré et renvoie son résultat ou
son échec. Elle n’exécute jamais à nouveau une activité locale terminée.

Le résultat n’est durable qu’une fois que le Server a validé la complétion.
Si le worker est perdu avant, ou perd le bail de la tâche pendant qu’une
tentative s’exécute, il ne rapporte rien. Le bail de la tâche de workflow
expire, un autre worker réclame la tâche, rejoue l’historique et exécute à
nouveau l’activité locale à partir de sa première tentative. Faites en sorte
que les activités locales puissent être répétées sans risque, par exemple en
transmettant une clé d’idempotence au système qu’elles appellent.

Un worker que vous arrêtez, par exemple lors d’un déploiement, termine d’abord ses activités
locales. Il a pour cela [autant de temps](../deployment.md#sdk-worker-pod-shutdown) que pour
les activités ordinaires.

Sur le chemin préparé, une tentative qu’un worker perdu a laissée en cours est
enregistrée comme interrompue une fois son bail écoulé, puis relancée s’il
reste des tentatives.

## Choisir entre une activité locale et une activité mise en file {#choose-local-or-queued}

| Besoin | Utiliser |
| --- | --- |
| Une étape rapide et idempotente que le worker de workflow peut faire lui-même | Une activité locale |
| Des E/S lentes, un travail gourmand en CPU ou un long calendrier de relances | Une [activité](../defining-workflows/activities.md) mise en file |
| Sa propre flotte de workers, sa propre file de tâches ou ses propres limites de débit | Une activité mise en file, avec l’[admission des files de tâches](../polyglot/task-queue-admission.md) |
| Plusieurs étapes d’activité sur un worker qui détient une ressource locale | Une [session de worker](./worker-sessions.md) |
| Une valeur enregistrée sans relances, délais d’expiration ni heartbeats | Un [effet de bord](./side-effects.md) |

## Prise en charge par SDK {#support-by-sdk}

<SdkSupport features="local_activities" />

- **Go :** les activités locales s’exécutent aussi dans les portées d’annulation
  et les groupes parallèles.
- **PHP :** `enablePreparedLocalActivities` active le chemin préparé.
- **TypeScript :** les activités locales s’exécutent dans la portée racine, en
  dehors des combinateurs.

Consultez [Quelle sorte
d’activité](../defining-workflows/activities.md#choosing-a-primitive) pour
savoir quand en utiliser une.
