---
sidebar_position: 10
description: Comment le Durable Workflow Server, les files de tâches et les workers exécutent un workflow, enregistrent son historique et le rejouent, du démarrage jusqu’à la fin.
---

import Tabs from '@theme/Tabs';
import TabItem from '@theme/TabItem';
import ThemedImage from '@site/src/components/ThemedImage';

# Fonctionnement {#how-it-works}

Le Durable Workflow Server stocke l’historique de chaque workflow et remet le
travail aux workers via des files de tâches. Les workers sont vos processus,
écrits avec le SDK Go, PHP, Python, Rust ou TypeScript. Ils interrogent le
Server en HTTP, exécutent le code de workflow et d’activité, et rapportent les
résultats. Le Server n’exécute jamais votre code ; vos workers n’écrivent
jamais dans la base de données du Server.

## Le Server {#the-server}

Le Server détient l’état durable de chaque workflow :

- **L’historique.** Chaque exécution possède une liste ordonnée d’événements
  typés, en ajout seul, comme `WorkflowStarted`, `ActivityScheduled`,
  `ActivityCompleted`, `TimerFired`, `SignalReceived` et `WorkflowCompleted`.
  Le Server la stocke dans sa base de données SQLite, PostgreSQL ou MySQL.
- **Les tâches.** Une tâche de workflow demande à un worker de décider de ce
  que fait ensuite une exécution. Une tâche d’activité demande à un worker
  d’exécuter une tentative d’activité. Chaque tâche appartient à une file de
  tâches, et le Server en accorde le bail à un seul worker à la fois.
- **Les temporisateurs et les échéances.** Le Server déclenche lui-même les
  temporisateurs durables et fait respecter les délais d’expiration des
  activités, des runs et des exécutions ; ils tiennent donc même quand aucun
  worker ne tourne.
- **La validation.** Le Server vérifie chaque démarrage, signal, mise à jour
  et complétion de tâche de workflow avant de l’enregistrer, et refuse le
  travail qui enfreindrait une [limite structurelle](./constraints/structural-limits.md).

## Workers et files de tâches {#workers-and-task-queues}

Un worker enregistre les types de workflow et d’activité qu’il peut exécuter
et interroge une file de tâches en long polling. Quand une tâche est prête, le
Server en accorde le bail à un worker en attente :

- Pour une **tâche de workflow**, le worker reçoit l’historique de
  l’exécution, exécute la fonction de workflow sur cet historique, et termine
  la tâche avec une liste de commandes, comme `schedule_activity`,
  `start_timer` ou `complete_workflow`. Le Server enregistre les commandes sous
  forme d’événements d’historique en une seule transaction et crée les tâches
  dont elles ont besoin.
- Pour une **tâche d’activité**, le worker exécute l’activité et termine la
  tâche avec son résultat ou son échec. Le Server enregistre le résultat et
  crée une tâche de workflow pour que le workflow puisse continuer.

Un worker envoie des heartbeats pendant les tâches longues. Si le bail d’une
tâche de workflow expire, le Server propose la tâche à un autre worker. Si le
bail d’une activité expire, cette tentative est consommée, et le Server n’en
planifie une autre que si la
[politique de relance](./polyglot/activity-options.md#default-attempts) le
permet. Consultez le
[protocole des workers](./polyglot/worker-protocol.md) pour le contrat réseau.

## Relecture {#replay}

Un workflow n’est pas un processus de longue durée. Entre deux tâches, aucun
worker ne le garde en mémoire. Chaque tâche de workflow rejoue l’exécution à
partir de son historique : le SDK exécute la fonction de workflow depuis le
début, et chaque appel durable auquel l’historique a déjà répondu renvoie
immédiatement son résultat enregistré. Quand la fonction atteint un appel
auquel l’historique n’a pas répondu, le SDK l’envoie au Server comme nouvelle
commande, et la tâche de workflow se termine.

C’est la relecture qui permet à un workflow de survivre aux redémarrages de
workers, aux déploiements et aux pannes de machine sans perdre sa progression.
C’est aussi pourquoi le code de workflow doit être
[déterministe](./constraints/workflow-constraints.md) : la relecture doit
effectuer les mêmes appels dans le même ordre. Un worker peut conserver l’état
d’une exécution en mémoire entre deux tâches à titre d’optimisation, ce qu’on
appelle l’[exécution persistante](./features/sticky-execution.md), mais une
relecture à froid donne toujours le même résultat.

## Exemple {#example}

Ce workflow réserve le stock, puis débite le client.

<Tabs groupId="sdk-language">
<TabItem value="go" label="Go" default>

```go
package orders

import (
	dw "go.durable-workflow.com/sdk"
	"go.durable-workflow.com/sdk/workflow"
)

type Order struct {
	ID     string
	Amount int64
}

var (
	ProcessOrder = dw.Workflow[Order, string]("orders.process")
	Reserve      = dw.Activity[Order, string]("orders.reserve")
	Charge       = dw.Activity[Order, string]("orders.charge")
)

func processOrder(ctx workflow.Context, order Order) (string, error) {
	if _, err := workflow.CallActivity(ctx, Reserve, order); err != nil {
		return "", err
	}
	return workflow.CallActivity(ctx, Charge, order)
}
```

</TabItem>
<TabItem value="php" label="PHP">

```php
<?php

use DurableWorkflow\Attribute\Workflow;
use DurableWorkflow\Worker\WorkflowContext;

final class OrderWorkflow
{
    #[Workflow('orders.process')]
    public function run(WorkflowContext $context, string $orderId, int $amount): string
    {
        $context->activity('orders.reserve', [$orderId]);

        return $context->activity('orders.charge', [$orderId, $amount]);
    }
}
```

</TabItem>
<TabItem value="python" label="Python">

```python
from durable_workflow import workflow


@workflow.defn(name="orders.process")
class OrderWorkflow:
    def run(self, ctx, order_id, amount):
        yield ctx.schedule_activity("orders.reserve", [order_id])
        return (yield ctx.schedule_activity("orders.charge", [order_id, amount]))
```

</TabItem>
<TabItem value="rust" label="Rust">

```rust
use durable_workflow::{json, Worker};

pub fn register(worker: &mut Worker) {
    worker.register_workflow("orders.process", |ctx, input| async move {
        let order_id = input.get(0).cloned().unwrap_or_default();
        ctx.activity("orders.reserve", json!([order_id])).await?;
        ctx.activity("orders.charge", input).await
    });
}
```

</TabItem>
<TabItem value="typescript" label="TypeScript">

```ts title="process-order.ts"
import { defineActivity, defineWorkflow } from '@durable-workflow/sdk/workflow';

const reserve = defineActivity<[orderId: string], string>('orders.reserve');
const charge = defineActivity<[orderId: string, amount: number], string>('orders.charge');

export const processOrder = defineWorkflow('orders.process', async (ctx, orderId: string, amount: number) => {
  await ctx.activity(reserve, orderId);
  return ctx.activity(charge, orderId, amount);
});
```

</TabItem>
</Tabs>

## Séquence {#sequence}

<ThemedImage
  lightSrc="https://mermaid.ink/img/pako:eNqtk8FugzAMhl_FyrndA3CYhNh5Fw5ckKoscUvUkDDHaVdVffclpVRlTJM2jQuR_f32bwfOQnmNogAR8D2iU_hi5I5k3zpIzyCJjTKDdAwVyACVNeh4maxzskY6IC2TTU42nvZb649wTIfvqDJTpWJzMHyaUdX6-bkuIHCiwZNGCk8DeYUhjEC9TkRVXEW5x8boFVB06T0CzVhh8NbeIWAZ9g_6prhG4Gi4g84E9nSaqZXvB4uMyYnqUEeLGznZvbkiDHkHo6x8aHoHvzQti5-kU8fRUyKi5T8OtI2JnE316lNhny4MEkg4WJnceeAOweEHg44k3yyCktb-dg-qk7RbruF6KXNmdS_3b4MtbE6nzVSwdWIFokfqpdH54z9nZSvS7D22KdAKjVuZty1ad8mwjOzrk1MpyRSTbREHLXn6XW7hyydtwRxk?type=png"
  darkSrc="https://mermaid.ink/img/pako:eNqtk8FugzAMhl_FyrndA3CYhNh5Fw5ckKoscUvUkDAnaVdVffc5pVRlTJM2jQuR_f32bwfOQnmNogAR8D2hU_hi5I5k3zrgZ5AUjTKDdBEqkAEqa9DFZbLOyRrpgLRMNjnZeNpvrT_CkQ_fUWWmShXNwcTTjKrWz891ASEyDZ40UngayCsMYQTqNRNVcRXlHhujV0DJ8XsEmrHC4K29QxBl2D_om-IagaOJHXQmRE-nmVr5frAYkZ2oDnWyuJGT3ZsrwpB3MMrKh6Z38EvTsvhJOnUcPTGRbPzjQNvE5GyqV8-FPV8YMEg4WMnuPMQOweFHBJ1IvlkEJa397R5UJ2m3XMP1UubM6l7u3wZb2JxOm6lg68QKRI_US6Pzx3_Oylbw7D22HGiFlrRvResumZQp-vrkFGciJfYs0qBlnP6VW_jyCQ5BGyE?type=png"
  lightLink="https://mermaid.live/edit#pako:eNqtk8FugzAMhl_FyrndA3CYhNh5Fw5ckKoscUvUkDDHaVdVffclpVRlTJM2jQuR_f32bwfOQnmNogAR8D2iU_hi5I5k3zpIzyCJjTKDdAwVyACVNeh4maxzskY6IC2TTU42nvZb649wTIfvqDJTpWJzMHyaUdX6-bkuIHCiwZNGCk8DeYUhjEC9TkRVXEW5x8boFVB06T0CzVhh8NbeIWAZ9g_6prhG4Gi4g84E9nSaqZXvB4uMyYnqUEeLGznZvbkiDHkHo6x8aHoHvzQti5-kU8fRUyKi5T8OtI2JnE316lNhny4MEkg4WJnceeAOweEHg44k3yyCktb-dg-qk7RbruF6KXNmdS_3b4MtbE6nzVSwdWIFokfqpdH54z9nZSvS7D22KdAKjVuZty1ad8mwjOzrk1MpyRSTbREHLXn6XW7hyydtwRxk"
  darkLink="https://mermaid.live/edit#pako:eNqtk8FugzAMhl_FyrndA3CYhNh5Fw5ckKoscUvUkDAnaVdVffc5pVRlTJM2jQuR_f32bwfOQnmNogAR8D2hU_hi5I5k3zrgZ5AUjTKDdBEqkAEqa9DFZbLOyRrpgLRMNjnZeNpvrT_CkQ_fUWWmShXNwcTTjKrWz891ASEyDZ40UngayCsMYQTqNRNVcRXlHhujV0DJ8XsEmrHC4K29QxBl2D_om-IagaOJHXQmRE-nmVr5frAYkZ2oDnWyuJGT3ZsrwpB3MMrKh6Z38EvTsvhJOnUcPTGRbPzjQNvE5GyqV8-FPV8YMEg4WMnuPMQOweFHBJ1IvlkEJa397R5UJ2m3XMP1UubM6l7u3wZb2JxOm6lg68QKRI_US6Pzx3_Oylbw7D22HGiFlrRvResumZQp-vrkFGciJfYs0qBlnP6VW_jyCQ5BGyE"
  alt="Diagramme de séquence : un client démarre orders.process ; le worker de workflow récupère une tâche de workflow et planifie orders.reserve ; un worker d’activité l’exécute ; le worker de workflow rejoue l’historique et planifie orders.charge ; une fois celle-ci terminée, le worker de workflow rejoue de nouveau et termine le workflow."
/>

1. Un client démarre `orders.process`. Le Server enregistre `WorkflowStarted`,
   crée la première tâche de workflow et renvoie l’identifiant de workflow et
   l’identifiant d’exécution.
2. Un worker de workflow interroge la file de tâches et reçoit la tâche avec
   l’historique de l’exécution. La fonction de workflow atteint
   `orders.reserve`, auquel l’historique n’a pas répondu ; le worker termine
   donc la tâche avec une commande `schedule_activity`. Le Server enregistre
   `ActivityScheduled` et crée une tâche d’activité.
3. Un worker d’activité interroge la file, exécute `orders.reserve` et termine
   la tâche. Le Server enregistre `ActivityCompleted` et crée une tâche de
   workflow.
4. Un worker de workflow reçoit la tâche avec l’historique complet et rejoue la
   fonction depuis le début. `orders.reserve` renvoie son résultat enregistré
   sans s’exécuter de nouveau, et la fonction atteint `orders.charge`. Le
   worker la planifie, et un worker d’activité l’exécute comme précédemment.
5. La dernière tâche de workflow rejoue les deux résultats enregistrés, la
   fonction se termine, et le worker termine la tâche avec
   `complete_workflow`. Le Server enregistre `WorkflowCompleted` et
   l’exécution se ferme.

Le même processus worker peut interroger à la fois les tâches de workflow et
les tâches d’activité ; le diagramme les montre séparément parce que le Server
peut remettre chaque tâche à un worker différent.

## Garanties d’exécution {#execution-guarantees}

- **Le code de workflow est rejoué.** Livrer de nouveau une tâche de workflow
  reconstruit l’état à partir de l’historique et exécute de nouveau le code de
  workflow déterministe. La relecture ne répète pas les effets externes.
- **Les activités peuvent s’exécuter plusieurs fois.** La politique de relance
  fixe le nombre de tentatives d’une activité :
  [une seule, sauf si vous en définissez davantage](./polyglot/activity-options.md#default-attempts).
- **L’identité des activités est durable.** `activity_execution_id` désigne
  une activité logique à travers ses relances, et `activity_attempt_id`
  désigne un essai. Utilisez `activity_execution_id` comme clé d’idempotence
  par défaut pour les systèmes distants.

Consultez [Garanties d’exécution et idempotence](./constraints/execution-guarantees.md),
le [modèle d’exécution des activités](./features/activity-execution-model.md)
et [Défaillances et reprise](./failures-and-recovery.md) pour le contrat
complet.
