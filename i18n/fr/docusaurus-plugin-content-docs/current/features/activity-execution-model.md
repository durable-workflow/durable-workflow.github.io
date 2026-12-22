---
sidebar_position: 22
title: Modèle d’exécution des activités
description: Comment le Durable Workflow Server planifie, accorde le bail, relance et enregistre une activité, et comment les activités locales, les sessions de worker et l’exécution persistante changent l’endroit où le travail s’exécute, dans les SDK Go, PHP, Python, Rust et TypeScript.
tags:
  - activities
  - workers
  - execution
keywords:
  - modèle d’exécution des activités
  - bail d’activité
  - activités locales
  - sessions de worker
  - exécution persistante
  - distribution des tâches
---

import Tabs from '@theme/Tabs';
import TabItem from '@theme/TabItem';

# Modèle d’exécution des activités {#activity-execution-model}

Une activité est l’unité de travail qui peut avoir des effets de bord : un
appel HTTP, une écriture en base de données, un envoi de fichier. Le code de
workflow la demande, le Server la conserve sous forme de tâche durable, et un
worker l’exécute sous un bail. Cette page suit une activité ordinaire à
travers le Server, puis décrit les trois façons de changer l’endroit où
s’exécute le travail des activités : les activités locales, les sessions de
worker et l’exécution persistante.

## Une activité ordinaire {#ordinary-activities}

Une activité ordinaire passe par ces étapes :

1. Le code de workflow appelle une activité. Le worker renvoie une commande
   `schedule_activity` avec le type d’activité, ses arguments, une file de
   tâches facultative, des délais d’expiration, une politique de relance et
   une politique d’annulation.
2. Quand il accepte la complétion de la tâche de workflow, le Server
   enregistre `ActivityScheduled` et crée une tâche d’activité sur la file
   nommée, ou sur la file du workflow.
3. Un worker qui interroge cette file, et qui est compatible avec le build de
   l’exécution, réclame la tâche. Le Server accorde le bail de la tentative
   pour la durée du délai d’expiration des tâches d’activité, 300 secondes par
   défaut, enregistre `ActivityStarted`, et envoie au worker les arguments, la
   politique de relance, les échéances et l’identité de l’activité.
4. Le worker exécute le code de l’activité. Les [heartbeats](./heartbeats.md)
   renouvellent le bail et rapportent la progression.
5. Le worker termine la tentative ou la fait échouer. Le Server enregistre
   `ActivityCompleted` ou `ActivityFailed` et donne une tâche de workflow à
   l’exécution, de sorte que le code de workflow reprend avec le résultat ou
   l’erreur.

S’il reste des tentatives dans la
[politique de relance](../polyglot/activity-options.md#default-attempts), un
échec relançable, un bail expiré ou un délai d’expiration dépassé
(sauf schedule-to-close) enregistre
plutôt `ActivityRetryScheduled`, et une nouvelle tentative attend la fin de son
délai entre relances dans la file de tâches. Sans politique, il n’y a qu’une
seule tentative. `ActivityTimedOut` enregistre une
expiration qui met fin à l’activité, et `ActivityCancelled` une annulation.
Une complétion ou un échec provenant d’une tentative dont le bail a expiré, ou
qu’une tentative plus récente a remplacée, est refusé : il n’y a donc jamais
plus d’un résultat enregistré.

N’importe quel worker compatible de la file peut exécuter n’importe quelle
tentative : une relance peut donc atterrir sur un autre processus, un autre
hôte ou un autre build, alors qu’une tentative précédente a déjà fait son
travail. Rendez donc l’activité idempotente, avec pour clé son identifiant
d’exécution logique d’activité, qui reste le même d’une relance à l’autre, ou
une clé métier. Consultez
[Garanties d’exécution](../constraints/execution-guarantees.md#activity-execution-is-at-least-once),
[Options d’activité](../polyglot/activity-options.md) et
[Appariement et distribution des tâches](../polyglot/task-matching-dispatch.md).

## Où s’exécute le travail des activités {#placement}

Le Server propose trois modifications du modèle ordinaire. Chacune est un
contrat entre le Server et le worker : un worker qui ne la prend pas en charge
laisse le travail à un worker qui la prend en charge, et la correction ne
dépend jamais du maintien en vie d’un processus particulier.

| Primitive | Ce qui change | Go | PHP | Python | Rust | TypeScript |
| --- | --- | --- | --- | --- | --- | --- |
| [Activités locales](./local-activities.md) | L’activité s’exécute à l’intérieur de la tâche de workflow, sur le worker qui la détient, sans tâche d’activité. | 1.10.0 et versions ultérieures, avec activation sur le worker | Oui | Oui | 3.1.0 et versions ultérieures, avec activation sur le worker | Oui, hors des portées d’annulation et des combinateurs |
| [Sessions de worker](./worker-sessions.md) | Une suite d’activités ordinaires s’exécute sur le seul worker qui détient un bail de session. | 1.14.0 et versions ultérieures, avec activation sur le worker | Oui | Oui | 3.2.0 et versions ultérieures, avec activation sur le worker | 0.4.0 et versions ultérieures, avec activation sur le worker |
| [Exécution persistante](./sticky-execution.md) | Un worker conserve en mémoire l’état de relecture d’une exécution entre deux tâches de workflow. | 1.13.0 et versions ultérieures, avec activation sur le worker | Oui | Cache borné, sur activation | Cache borné, sur activation | 0.4.0 et versions ultérieures, activée par défaut |

Consultez la matrice de prise en charge de
l’[affinité portable des workers](../polyglot/portable-worker-affinity.md) pour
les capacités que chaque SDK négocie.

## Activités ordinaires et locales {#ordinary-and-local}

Chaque exemple appelle l’activité `orders.price` comme activité ordinaire,
puis appelle `orders.validate` comme activité locale. L’activité locale doit
être enregistrée sur le même worker que le workflow.

<Tabs groupId="sdk-language">
<TabItem value="go" label="Go" default>

```go
package orders

import (
	dw "go.durable-workflow.com/sdk"
	"go.durable-workflow.com/sdk/workflow"
)

type Order struct {
	ID string
}

var (
	Price    = dw.Activity[Order, float64]("orders.price")
	Validate = dw.Activity[Order, bool]("orders.validate")
)

func priceOrder(ctx workflow.Context, order Order) (float64, error) {
	price, err := workflow.CallActivity(ctx, Price, order)
	if err != nil {
		return 0, err
	}
	if _, err := workflow.CallLocalActivity(ctx, Validate, order); err != nil {
		return 0, err
	}
	return price, nil
}
```

Le worker l’active avec `worker.Config{LocalActivities: true}`. Consultez
[les activités locales en Go](../polyglot/go.md#local-activities).

</TabItem>
<TabItem value="php" label="PHP">

```php
<?php

use DurableWorkflow\Attribute\Workflow;
use DurableWorkflow\Worker\WorkflowContext;

final class PriceOrderWorkflow
{
    #[Workflow('orders.price-order')]
    public function run(WorkflowContext $context, string $orderId): float
    {
        $price = $context->activity('orders.price', [$orderId]);
        $context->localActivity('orders.validate', [$orderId]);

        return $price;
    }
}
```

`localActivity()` accepte des options de relance et de délai d’expiration
comme troisième argument, mais pas de file de tâches.

</TabItem>
<TabItem value="python" label="Python">

```python
from durable_workflow import workflow


@workflow.defn(name="orders.price-order")
class PriceOrder:
    def run(self, ctx, order_id):
        price = yield ctx.schedule_activity("orders.price", [order_id])
        yield ctx.local_activity("orders.validate", [order_id])
        return price
```

`local_activity()` accepte `retry_policy`, `start_to_close_timeout`,
`schedule_to_close_timeout`, `heartbeat_timeout` et `cancellation_policy`.

</TabItem>
<TabItem value="rust" label="Rust">

```rust
use durable_workflow::{json, Worker};

pub fn register(worker: &mut Worker) {
    worker.register_workflow("orders.price-order", |ctx, input| async move {
        let order_id = input.get(0).cloned().unwrap_or_default();
        let price = ctx.activity("orders.price", json!([order_id.clone()])).await?;
        ctx.local_activity("orders.validate", json!([order_id])).await?;
        Ok(price)
    });
}
```

Le worker l’active avec `.local_activities(true)`.
`local_activity_with_options()` accepte des `LocalActivityOptions`.

</TabItem>
<TabItem value="typescript" label="TypeScript">

```ts title="price-order.ts"
import { defineActivity, defineWorkflow } from '@durable-workflow/sdk/workflow';

const price = defineActivity<[orderId: string], number>('orders.price');
const validate = defineActivity<[orderId: string], boolean>('orders.validate');

export const priceOrder = defineWorkflow('orders.price-order', async (ctx, orderId: string) => {
  const amount = await ctx.activity(price, orderId);
  await ctx.localActivity(validate, orderId);
  return amount;
});
```

Une activité locale exige la capacité `local_activities` du Server et ne
s’exécute que dans la portée racine, hors des combinateurs. Consultez
[les activités locales en TypeScript](../polyglot/typescript.md#local-activities).

</TabItem>
</Tabs>

## Activités locales {#local-activities}

Une activité locale s’exécute sur le worker qui détient la tâche de workflow,
pendant qu’il la détient. Le worker envoie le résultat et chaque tentative
avec la complétion de la tâche, sous forme de commande
`record_local_activity`, et le Server enregistre les mêmes événements
d’activité que pour une activité ordinaire, marqués `execution_mode: local`.
Une tâche de workflow ultérieure rejoue le résultat enregistré sans exécuter
de nouveau l’activité.

Il n’y a ni tâche d’activité, ni file de tâches, ni bail distinct : le worker
renouvelle le bail de la tâche de workflow pendant que l’activité s’exécute,
et les relances attendent pendant qu’il détient la tâche. Si le worker perd la
tâche avant de la terminer, le worker suivant exécute de nouveau l’activité
depuis le début. N’utilisez les activités locales que pour un travail court et
idempotent, comme une validation ou une lecture de cache, qui n’a besoin ni de
sa propre file ni de sa propre flotte de workers.

## Sessions de worker {#worker-sessions}

Une session de worker épingle une suite d’activités ordinaires à un worker,
pour un travail qui doit réutiliser une ressource locale à ce processus, comme
un GPU, un volume monté ou un modèle chargé. Un worker prend le bail d’une
session nommée, le renouvelle par des heartbeats et la clôture. Le Server ne
propose les activités d’une session qu’au worker qui détient le bail de
session, et seulement à un enregistrement qui prend en charge
`worker_sessions`.

Chaque activité d’une session reste une activité ordinaire, avec sa propre
tâche, son bail, ses délais d’expiration, ses relances et ses événements. La
session limite seulement le worker qui l’exécute. Consultez
[Sessions de worker](./worker-sessions.md).

## Exécution persistante {#sticky-execution}

L’exécution persistante garde l’état de relecture d’une exécution chaud dans
la mémoire d’un worker entre deux tâches de workflow. Une complétion de tâche
de workflow peut réserver l’exécution à ce worker pendant un certain temps. Le
routage ne change pas : n’importe quel worker éligible peut réclamer la tâche
suivante de l’exécution, et la réclamation indique au worker s’il doit trouver
l’exécution dans son cache ou la rejouer à partir de l’historique. La
correction repose toujours sur la relecture à partir de l’historique après un
défaut de cache, un redémarrage, une mise hors service (drain) ou un
déploiement progressif : le code de workflow ne doit donc pas conserver d’état
en dehors de l’historique. Consultez
[Exécution persistante](./sticky-execution.md).

## Choisir une primitive {#choosing-a-primitive}

- Placez les embranchements et les calculs déterministes dans le code de
  workflow.
- Utilisez un [effet de bord](./side-effects.md) pour enregistrer une valeur
  non déterministe, comme un identifiant aléatoire, qui n’a besoin ni de
  relance, ni de délai d’expiration, ni de heartbeat.
- Utilisez une activité locale pour un travail court et relançable qui doit
  apparaître comme une activité dans l’historique mais n’a pas besoin du
  routage par file.
- Utilisez une [activité](../defining-workflows/activities.md) ordinaire pour
  les appels distants, les E/S lentes, le travail gourmand en CPU, les flottes
  de workers dédiées, ou le travail qui doit survivre à la perte du worker du
  workflow.
- Utilisez une session de worker quand plusieurs activités ordinaires doivent
  s’exécuter sur le même worker.
