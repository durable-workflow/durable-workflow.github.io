---
sidebar_position: 2.2
title: File de jobs ou workflow ?
description: Quand une file de jobs comme Sidekiq, Celery, BullMQ ou SQS est le bon outil, à quels signes on voit qu’un processus la dépasse, et ce qui change quand on le confie à un workflow durable.
tags:
  - concepts
  - queues
  - workflows
keywords:
  - file de jobs ou moteur de workflows
  - alternative à Sidekiq Celery BullMQ SQS
  - jobs en arrière-plan à plusieurs étapes
  - échec partiel d’un job
  - orchestration ou chorégraphie de workflows
---

import Tabs from '@theme/Tabs';
import TabItem from '@theme/TabItem';

# File de jobs ou workflow ? {#queues-vs-workflows}

Une file de jobs exécute un travail plus tard, sur une autre machine, et réessaie en
cas d’échec. Un workflow durable retient où en est un processus à plusieurs étapes, et
reprend à cet endroit après un plantage, un déploiement ou une longue attente.

**Gardez la file** quand chaque job se suffit à lui-même. **Prenez un workflow** quand
c’est le processus entier qui compte, et que vous écrivez du code pour retenir où en est
chacun.

Beaucoup d’équipes utilisent les deux. Inutile de remplacer une file qui fonctionne.

## Quand une file est le bon outil {#when-a-queue-is-enough}

Restez sur votre file si la plupart de ces affirmations sont vraies :

- **Un job, un effet.** Envoyer un e-mail, redimensionner une image, rafraîchir un cache,
  livrer un webhook.
- **Tout relancer est sans danger.** Exécuter à nouveau le job entier donne le même
  résultat.
- **Personne n’attend le résultat.** Aucune étape ultérieure ne dépend de ce que le job a
  renvoyé.
- **Le volume compte plus que l’historique.** Un workflow enregistre chaque étape dans une
  base de données : une étape coûte donc plus cher que l’envoi d’un message.

Les files ne se limitent pas non plus aux jobs isolés. Les
[batches de Sidekiq](https://github.com/sidekiq/sidekiq/wiki/Batches) (une fonctionnalité
de Sidekiq Pro) exécutent un callback quand un ensemble de jobs se termine,
[le canvas de Celery](https://docs.celeryq.dev/en/stable/userguide/canvas.html)
construit des chaînes, des groupes et des chords, et les
[flows de BullMQ](https://docs.bullmq.io/guide/flows/) font attendre un job parent jusqu’à
la fin de ses enfants. Si votre processus est une chaîne fixe, ou une série de jobs
parallèles suivie d’un seul callback, l’un de ces outils peut vous suffire.

## Les signes que la file ne suffit plus {#tipping-points}

| Ce que vous constatez | Ce qui manque | À lire |
| --- | --- | --- |
| Une relance refait des étapes déjà réussies | Une trace de chaque étape terminée | [Échecs partiels](#partial-failures) |
| Une colonne `status`, et un cron qui la balaie | Un processus qui se réveille tout seul | [Colonnes de statut et crons de rattrapage](#status-and-cron) |
| Des jobs qui dorment, sondent en boucle ou se remettent en file pendant des jours | Une attente qui n’occupe aucun worker | [Longues attentes et approbations](#long-waits) |
| Une fonction qui dépasse son temps limite | Un travail qui n’est pas lié à une seule invocation | [Limites de temps du serverless](#serverless-timeouts) |
| Personne ne sait dire pourquoi une commande est bloquée | Un endroit unique qui contient tout le processus | [Chorégraphie et orchestration](#choreography-vs-orchestration) |

### Échecs partiels {#partial-failures}

Un job débite une carte, réserve le stock et commande un transporteur. Le service de stock
est en panne : le job échoue, et la file le relance depuis le début. La carte est alors
débitée une deuxième fois.

Les files ne s’en cachent pas. [Sidekiq](https://github.com/sidekiq/sidekiq/wiki/Best-Practices)
exécute un job au moins une fois et vous demande de le rendre idempotent.
[BullMQ](https://docs.bullmq.io/patterns/idempotent-jobs) recommande des jobs aussi
atomiques et simples que possible. Les
[files standard d’Amazon SQS](https://docs.aws.amazon.com/AWSSimpleQueueService/latest/SQSDeveloperGuide/standard-queues-at-least-once-delivery.html)
peuvent livrer un message plus d’une fois.

Vous découpez donc le job, ou vous enregistrez un numéro d’étape et sautez ce qui est déjà
fait. BullMQ documente cette seconde approche sous le nom de
[process step jobs](https://docs.bullmq.io/patterns/process-step-jobs) : le job garde son
étape courante dans ses propres données et choisit la suite en fonction d’elle. Cela marche
bien pour deux ou trois étapes. Au-delà, vous maintenez un petit moteur de workflows.

Un workflow enregistre chaque étape terminée à votre place. Seule l’étape qui a échoué est
relancée, dans la limite que vous avez fixée.

### Colonnes de statut et crons de rattrapage {#status-and-cron}

Une table `orders` reçoit une colonne `status`. Puis `status_changed_at`, `attempts` et
`locked_by`. Un cron cherche les lignes restées trop longtemps à `pending`. Un second
retrouve celles que le premier a manquées.

Le processus se cache désormais entre ces requêtes, et chaque nouvelle règle en ajoute une.
Dans un workflow, l’attente et l’échéance sont des lignes de code, juste à côté de l’étape
qu’elles concernent. Consultez
[Remplacer une colonne de statut et son cron](./workflow-patterns.md#status-column-and-cron).

### Longues attentes et approbations {#long-waits}

« Envoyer un rappel au client dans trois jours, sauf s’il a répondu » est difficile pour une
file, car le message doit bien rester quelque part d’ici là :

- [La documentation de Celery](https://docs.celeryq.dev/en/stable/userguide/calling.html#eta-and-countdown)
  déconseille `eta` et `countdown` pour un futur lointain, car les workers récupèrent ces
  tâches immédiatement et les gardent en mémoire.
- [Les minuteurs de message SQS](https://docs.aws.amazon.com/AWSSimpleQueueService/latest/SQSDeveloperGuide/sqs-message-timers.html)
  retardent un message de quelques minutes, pas de plusieurs jours. Pour des délais plus
  longs, AWS renvoie vers EventBridge Scheduler.
- [Sidekiq](https://github.com/sidekiq/sidekiq/wiki/Scheduled-Jobs) et
  [BullMQ](https://docs.bullmq.io/guide/jobs/delayed) savent planifier un job pour plus tard,
  mais la partie « sauf s’il a répondu » reste à écrire.

Un workflow attend un [temporisateur durable](./features/timers.md) ou un
[signal](./features/signals.md), ou bien
[le premier des deux](./features/condition-waits.md#wait-with-a-time-limit). C’est le Server qui porte l’attente :
aucun worker n’est donc occupé. Consultez
[Approbations avec échéance](./workflow-patterns.md#approval-with-deadline).

### Limites de temps du serverless {#serverless-timeouts}

Une fonction serverless a une durée d’exécution maximale. Sur
[AWS Lambda](https://docs.aws.amazon.com/lambda/latest/dg/configuration-timeout.html),
vous réglez le délai, jusqu’à une limite fixe. Un travail plus long doit être découpé en
morceaux qu’il faut ensuite raccorder entre eux.

Avec un workflow, la fonction démarre le processus et rend la main. Consultez
[Confier le travail trop long pour une fonction](./workflow-patterns.md#serverless-timeout).
Si vous voulez rester entièrement chez AWS, regardez aussi les fonctions durables Lambda et
Step Functions ; le
[guide de comparaison](./comparing-workflow-engines.md#cloud-state-machines) présente les deux.

### Chorégraphie et orchestration {#choreography-vs-orchestration}

Dans une **chorégraphie**, chaque service réagit à des événements et publie les siens. La
facturation reçoit `order.placed` et émet `payment.captured` ; l’entrepôt le reçoit et émet
`stock.reserved`. Les services restent indépendants, ce qui convient bien quand ils le sont
vraiment : les statistiques, l’indexation de recherche et les notifications peuvent toutes
réagir à une commande sans que celle-ci s’en soucie.

Les choses se compliquent quand les étapes dépendent les unes des autres. Le processus
n’existe plus que comme la somme de ses abonnements. Pour savoir « que se passe-t-il après
le paiement ? » ou « pourquoi cette commande s’est-elle arrêtée ? », il faut lire plusieurs
bases de code.

Dans une **orchestration**, un seul workflow appelle chaque étape et décide de la suite.
L’ordre des étapes tient dans une fonction, et chaque exécution a un seul historique. En
contrepartie, le workflow connaît toutes les étapes qu’il appelle.

Vous pouvez combiner les deux : orchestrez les étapes qui doivent rester cohérentes entre
elles, et publiez des événements pour tous les autres.

## Voir la différence {#example}

Cette commande a trois étapes : débiter, réserver, expédier. L’entrepôt est « hors ligne »
la première fois, donc `orders.reserve` échoue une fois. Dans un job unique, la relance
débiterait le client une seconde fois. Ici, seule la réservation est relancée.

Démarrez le Server local et installez un SDK comme l’indique le
[démarrage rapide](./quickstart.md#start-the-local-server), puis exécutez l’un de ces
programmes. Chaque exemple réunit le workflow, ses activités, un worker et un client
dans un seul programme, ou dans deux pour PHP.

<Tabs groupId="sdk-language">
<TabItem value="go" label="Go" default>

```go
package main

import (
	"context"
	"crypto/rand"
	"errors"
	"fmt"
	"log"
	"sync/atomic"
	"time"

	dw "go.durable-workflow.com/sdk"
	"go.durable-workflow.com/sdk/client"
	"go.durable-workflow.com/sdk/worker"
	"go.durable-workflow.com/sdk/workflow"
)

type Order struct {
	ID string `json:"id"`
}

var (
	FulfillOrder = dw.Workflow[Order, string]("orders.fulfill")
	Charge       = dw.Activity[Order, string]("orders.charge")
	Reserve      = dw.Activity[Order, string]("orders.reserve")
	Ship         = dw.Activity[Order, string]("orders.ship")

	charges, reservations, shipments atomic.Int32
)

func fulfillOrder(ctx workflow.Context, order Order) (string, error) {
	retry := workflow.ActivityOptions{RetryPolicy: &workflow.ActivityRetryPolicy{
		MaxAttempts: 5, Backoff: []time.Duration{time.Second},
	}}
	if _, err := workflow.CallActivityWithOptions(ctx, Charge, order, retry); err != nil {
		return "", err
	}
	if _, err := workflow.CallActivityWithOptions(ctx, Reserve, order, retry); err != nil {
		return "", err
	}
	return workflow.CallActivityWithOptions(ctx, Ship, order, retry)
}

func charge(_ context.Context, order Order) (string, error) {
	charges.Add(1)
	return "payment-" + order.ID, nil
}

func reserve(_ context.Context, order Order) (string, error) {
	if reservations.Add(1) == 1 {
		return "", errors.New("the warehouse is offline")
	}
	return "stock-" + order.ID, nil
}

func ship(_ context.Context, order Order) (string, error) {
	shipments.Add(1)
	return "parcel-" + order.ID, nil
}

func main() {
	ctx, cancel := context.WithTimeout(context.Background(), time.Minute)
	defer cancel()
	const endpoint, token, queue = "http://localhost:8080", "dev-token", "orders-go"

	var registry worker.Registry
	if err := errors.Join(
		worker.RegisterWorkflow(&registry, FulfillOrder, fulfillOrder),
		worker.RegisterActivity(&registry, Charge, charge),
		worker.RegisterActivity(&registry, Reserve, reserve),
		worker.RegisterActivity(&registry, Ship, ship),
	); err != nil {
		log.Fatal(err)
	}
	w := worker.New(&registry, worker.Config{
		Endpoint: endpoint, Token: token, TaskQueue: queue, WorkerID: "orders-" + rand.Text(),
	})
	go func() {
		if err := w.Run(ctx); err != nil && ctx.Err() == nil {
			log.Print(err)
		}
	}()
	defer w.Stop(context.Background())

	sdk, err := client.New(client.Config{Endpoint: endpoint, Token: token})
	if err != nil {
		log.Fatal(err)
	}
	handle, err := client.Start(ctx, sdk, FulfillOrder, client.StartOptions{
		WorkflowID: "order-" + rand.Text()[:8], TaskQueue: queue,
	}, Order{ID: "1042"})
	if err != nil {
		log.Fatal(err)
	}
	result, err := handle.Result(ctx)
	if err != nil {
		log.Fatal(err)
	}
	fmt.Printf("%s: charged %d, reserved %d, shipped %d\n",
		result, charges.Load(), reservations.Load(), shipments.Load())
}
```

</TabItem>
<TabItem value="php" label="PHP">

Le worker et le client sont deux programmes distincts. Enregistrez le worker sous `worker.php` :

```php
<?php

declare(strict_types=1);

require __DIR__.'/vendor/autoload.php';

use DurableWorkflow\Client;
use DurableWorkflow\Worker;
use DurableWorkflow\Worker\ActivityContext;
use DurableWorkflow\Worker\WorkflowContext;

$client = new Client('http://localhost:8080', token: 'dev-token');
$worker = new Worker($client, 'orders-php');

$worker->registerWorkflow(
    'orders.fulfill',
    static function (WorkflowContext $context, string $orderId): string {
        $retry = ['retry_policy' => ['max_attempts' => 5, 'backoff_seconds' => [1]]];
        $context->activity('orders.charge', [$orderId], $retry);
        $context->activity('orders.reserve', [$orderId], $retry);

        return $context->activity('orders.ship', [$orderId], $retry);
    },
);

$worker->registerActivity('orders.charge', static function (ActivityContext $context, string $orderId): string {
    echo "charge {$orderId}\n";

    return "payment-{$orderId}";
});

$reservations = 0;
$worker->registerActivity('orders.reserve', static function (ActivityContext $context, string $orderId) use (&$reservations): string {
    echo "reserve {$orderId}\n";
    if (++$reservations === 1) {
        throw new RuntimeException('the warehouse is offline');
    }

    return "stock-{$orderId}";
});

$worker->registerActivity('orders.ship', static function (ActivityContext $context, string $orderId): string {
    echo "ship {$orderId}\n";

    return "parcel-{$orderId}";
});

$worker->run();
```

Enregistrez le client sous `start.php`, et lancez-le pendant que `php worker.php` tourne :

```php
<?php

declare(strict_types=1);

require __DIR__.'/vendor/autoload.php';

use DurableWorkflow\Client;

$client = new Client('http://localhost:8080', token: 'dev-token');
$handle = $client->startWorkflow(
    workflowType: 'orders.fulfill',
    workflowId: 'order-'.bin2hex(random_bytes(4)),
    taskQueue: 'orders-php',
    input: ['1042'],
);

echo $handle->result(timeoutSeconds: 60)."\n";
```

Le worker affiche `charge` une fois, `reserve` deux fois et `ship` une fois.

</TabItem>
<TabItem value="python" label="Python">

```python
import asyncio
import uuid
from collections import Counter

from durable_workflow import ActivityRetryPolicy, Client, Worker, activity, workflow

calls = Counter()


@activity.defn(name="orders.charge")
async def charge(order_id: str) -> str:
    calls["charged"] += 1
    return f"payment-{order_id}"


@activity.defn(name="orders.reserve")
async def reserve(order_id: str) -> str:
    calls["reserved"] += 1
    if calls["reserved"] == 1:
        raise RuntimeError("the warehouse is offline")
    return f"stock-{order_id}"


@activity.defn(name="orders.ship")
async def ship(order_id: str) -> str:
    calls["shipped"] += 1
    return f"parcel-{order_id}"


@workflow.defn(name="orders.fulfill")
class FulfillOrder:
    def run(self, ctx, order_id):
        retry = ActivityRetryPolicy(max_attempts=5, backoff_seconds=[1])
        yield ctx.schedule_activity("orders.charge", [order_id], retry_policy=retry)
        yield ctx.schedule_activity("orders.reserve", [order_id], retry_policy=retry)
        return (yield ctx.schedule_activity("orders.ship", [order_id], retry_policy=retry))


async def main():
    workflow_id = f"order-{uuid.uuid4().hex[:8]}"
    async with Client("http://localhost:8080", token="dev-token") as client:
        handle = await client.start_workflow(
            workflow_type="orders.fulfill",
            task_queue="orders-python",
            workflow_id=workflow_id,
            input=["1042"],
        )
        worker = Worker(
            client,
            task_queue="orders-python",
            workflows=[FulfillOrder],
            activities=[charge, reserve, ship],
        )
        await worker.run_until(workflow_id=workflow_id, timeout=60.0)
        print(await handle.result(timeout=10.0), dict(calls))


asyncio.run(main())
```

</TabItem>
<TabItem value="rust" label="Rust">

```rust
use std::sync::atomic::{AtomicU32, Ordering::SeqCst};
use std::time::{Duration, SystemTime, UNIX_EPOCH};

use durable_workflow::{
    json, ActivityError, ActivityOptions, ActivityRetryPolicy, Client, Result, Worker,
    WorkflowResultOptions,
};

static CHARGES: AtomicU32 = AtomicU32::new(0);
static RESERVATIONS: AtomicU32 = AtomicU32::new(0);
static SHIPMENTS: AtomicU32 = AtomicU32::new(0);

#[tokio::main]
async fn main() -> Result<()> {
    let client = Client::builder("http://localhost:8080")
        .token(Some("dev-token".to_string()))
        .build()?;
    let mut worker = Worker::new(client.clone(), "orders-rust");

    worker.register_workflow("orders.fulfill", |ctx, order| async move {
        let retry = ActivityOptions::new().retry_policy(
            ActivityRetryPolicy::new(5).backoff_intervals([Duration::from_secs(1)]),
        );
        ctx.activity_with_options("orders.charge", retry.clone(), order.clone()).await?;
        ctx.activity_with_options("orders.reserve", retry.clone(), order.clone()).await?;
        ctx.activity_with_options("orders.ship", retry, order).await
    });
    worker.register_activity("orders.charge", |_ctx, _order| async move {
        CHARGES.fetch_add(1, SeqCst);
        Ok(json!("payment-1042"))
    });
    worker.register_activity("orders.reserve", |_ctx, _order| async move {
        if RESERVATIONS.fetch_add(1, SeqCst) == 0 {
            return Err(ActivityError::new("Offline", "the warehouse is offline").into());
        }
        Ok(json!("stock-1042"))
    });
    worker.register_activity("orders.ship", |_ctx, _order| async move {
        SHIPMENTS.fetch_add(1, SeqCst);
        Ok(json!("parcel-1042"))
    });
    worker.register().await?;

    let suffix = SystemTime::now().duration_since(UNIX_EPOCH).unwrap_or_default().as_millis();
    let handle = client
        .start_workflow("orders.fulfill", "orders-rust", &format!("order-{suffix}"), json!(["1042"]))
        .await?;
    let watcher = handle.clone();
    worker
        .run_until(async move {
            while !watcher.describe().await.is_ok_and(|run| run.is_terminal()) {
                tokio::time::sleep(Duration::from_millis(500)).await;
            }
        })
        .await?;

    println!(
        "{}: charged {}, reserved {}, shipped {}",
        handle.result(WorkflowResultOptions::default()).await?,
        CHARGES.load(SeqCst),
        RESERVATIONS.load(SeqCst),
        SHIPMENTS.load(SeqCst),
    );
    Ok(())
}
```

</TabItem>
<TabItem value="typescript" label="TypeScript">

```ts title="fulfill-order.ts"
import { Client } from '@durable-workflow/sdk/client';
import { implementActivity, Worker } from '@durable-workflow/sdk/worker';
import { defineActivity, defineWorkflow } from '@durable-workflow/sdk/workflow';

const retry = { retryPolicy: { maxAttempts: 5, backoffSeconds: [1] } };
const charge = defineActivity<[orderId: string], string>('orders.charge', retry);
const reserve = defineActivity<[orderId: string], string>('orders.reserve', retry);
const ship = defineActivity<[orderId: string], string>('orders.ship', retry);

const fulfillOrder = defineWorkflow('orders.fulfill', async (ctx, orderId: string) => {
  await ctx.activity(charge, orderId);
  await ctx.activity(reserve, orderId);
  return ctx.activity(ship, orderId);
});

const calls = { charged: 0, reserved: 0, shipped: 0 };
const connection = { endpoint: 'http://localhost:8080', token: 'dev-token' };
const taskQueue = 'orders-typescript';

const worker = new Worker({
  ...connection,
  taskQueue,
  workflows: [fulfillOrder],
  activities: [
    implementActivity(charge, (_ctx, orderId) => {
      calls.charged += 1;
      return `payment-${orderId}`;
    }),
    implementActivity(reserve, (_ctx, orderId) => {
      calls.reserved += 1;
      if (calls.reserved === 1) throw new Error('the warehouse is offline');
      return `stock-${orderId}`;
    }),
    implementActivity(ship, (_ctx, orderId) => {
      calls.shipped += 1;
      return `parcel-${orderId}`;
    }),
  ],
});
const stop = new AbortController();
const running = worker.run({ signal: stop.signal });

try {
  const handle = await new Client(connection).start(fulfillOrder, {
    workflowId: `order-${crypto.randomUUID().slice(0, 8)}`,
    taskQueue,
    args: ['1042'],
  });
  console.log(await handle.result({ timeoutMs: 60_000 }), calls);
} finally {
  stop.abort();
  await running;
}
```

</TabItem>
</Tabs>

**Résultat attendu :** `parcel-1042`, avec un débit, deux tentatives de réservation et une
expédition. Le débit n’est pas répété, car le Server avait déjà enregistré son résultat.

Si vous arrêtez le programme en cours de route, sa commande reste ouverte sur le Server. Le
worker du lancement suivant la termine aussi, et les compteurs incluent alors les deux.

## Ce qu’un workflow ne règle pas {#what-stays-your-job}

- **Les activités doivent toujours être idempotentes.** Si un worker débite la carte puis
  s’arrête avant d’en rendre compte, la politique de relance ci-dessus confie le débit à un
  autre worker. [Sans politique](./defining-workflows/activities.md#options), l’activité
  échoue, alors que la carte a été débitée. Transmettez
  l’[identifiant d’exécution d’activité](./constraints/execution-guarantees.md#default-idempotency-surfaces)
  au prestataire de paiement comme clé d’idempotence.
- **Le code de workflow doit être déterministe.** Le SDK le rejoue pour reconstruire son
  état : l’horloge, les valeurs aléatoires et les appels réseau ont donc leur place dans les
  activités. Consultez [Contraintes des workflows](./constraints/workflow-constraints.md).
- **Vous exploitez un service de plus.** Il faut déployer, sauvegarder et mettre à jour le
  [Server](./polyglot/server.md) et sa base de données.
- **Modifier le code demande des précautions.** Les exécutions déjà ouvertes sont rejouées
  avec votre nouveau code. Consultez [Gestion des versions](./features/versioning.md).

## Migrer un processus à la fois {#move-one-process}

1. **Choisissez le processus qui vous coûte le plus.** Cherchez celui qui a une colonne de
   statut, un cron de rattrapage et sa propre procédure de dépannage. Laissez les jobs à une
   seule étape dans la file.
2. **Transformez ses étapes en activités.** Le corps de chaque job se reprend en général tel
   quel.
3. **Écrivez l’enchaînement des étapes sous forme de workflow.** Donnez à chaque exécution un
   identifiant tiré de vos propres données, comme `order-1042`. Un second démarrage d’un
   processus encore ouvert est alors
   [refusé ou rattaché à l’existant](./defining-workflows/starting-workflows.md#instance-ids-and-run-ids), au lieu de créer un
   doublon.
4. **N’y envoyez que le nouveau travail.** Votre application web ou un job existant peut
   démarrer le workflow. Laissez les anciens jobs se terminer là où ils sont.
5. **Supprimez le cron de rattrapage** une fois la dernière ancienne ligne clôturée.

## Étapes suivantes {#next-steps}

- [Modèles de workflows](./workflow-patterns.md) : approbations, boucles d’agent, tables de
  statut, sagas et relais depuis le serverless.
- [Comparer les moteurs de workflows](./comparing-workflow-engines.md) : où se situe Durable
  Workflow, et quand choisir autre chose.
- [Démarrage rapide](./quickstart.md) : exécutez votre premier workflow.
