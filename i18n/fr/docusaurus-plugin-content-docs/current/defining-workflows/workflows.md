---
sidebar_position: 1
title: Workflows
description: Définir un type de workflow avec le SDK Go, PHP, Python, Rust ou TypeScript, l’enregistrer sur un worker et garder son code sûr à la relecture pour le Durable Workflow Server.
tags:
  - authoring
  - workflows
  - determinism
keywords:
  - définition de workflow durable
  - nom de type de workflow
  - code de workflow déterministe
---

import Tabs from '@theme/Tabs';
import TabItem from '@theme/TabItem';

# Workflows {#workflows}

Un workflow est du code d’orchestration durable. Vous l’écrivez avec l’un des
SDK Go, PHP, Python, Rust ou TypeScript et l’exécutez sur votre propre worker.
Le Server auto-hébergé n’exécute jamais le code de workflow. Il stocke
l’historique de chaque exécution, remet les tâches de workflow aux workers qui
interrogent la file de tâches de l’exécution, et enregistre les commandes que
ces workers renvoient.

## Ce que le Server enregistre {#what-the-server-records}

- **Un nom de type.** Chaque workflow est enregistré et démarré sous un nom de
  type, une chaîne de 1 à 255 octets, par exemple `orders.process`.
  L’historique stocke ce nom, jamais un chemin de classe, de fonction ou de
  module. Un workflow écrit avec un SDK peut donc être démarré, ou appelé comme
  enfant, depuis n’importe quel autre SDK sous le même nom.
- **L’historique d’une exécution.** Démarrer un workflow enregistre un
  événement `WorkflowStarted` avec le type, la file de tâches et l’entrée
  encodée, et crée la première tâche de workflow. Chaque tâche de workflow que
  le worker termine ajoute les commandes qu’il a renvoyées, comme la
  planification d’une activité ou le démarrage d’un temporisateur, sous forme
  d’événements d’historique typés.
- **Des tâches de workflow, pas du code de workflow.** Une tâche de workflow
  transporte l’historique de l’exécution. Le worker rejoue la fonction de
  workflow sur cet historique jusqu’à son prochain appel durable, puis renvoie
  les nouvelles commandes. Quand une activité se termine ou qu’un
  temporisateur se déclenche, le Server crée la tâche de workflow suivante, et
  n’importe quel worker de la file qui enregistre le type peut la prendre.

Le Server refuse une complétion de tâche de workflow qui enfreint ses règles,
par exemple une complétion trop volumineuse ou qui dépasserait une
[limite structurelle](../constraints/structural-limits.md). Une complétion
refusée n’enregistre rien.

## Définir et enregistrer un workflow {#define-and-register}

Chaque exemple définit un workflow `orders.process` qui appelle une activité
`orders.charge`, puis les enregistre tous deux sur un worker qui interroge la
file de tâches `orders`. Le worker se connecte au Server avec les
[variables d’environnement partagées](../polyglot/sdk-environment.md).

<Tabs groupId="sdk-language">
<TabItem value="go" label="Go" default>

Un workflow Go est une fonction qui prend un `workflow.Context` et une
structure d’entrée. Une référence typée associe le nom sur le réseau aux types
Go.

```go
package orders

import (
	"context"
	"os"

	dw "go.durable-workflow.com/sdk"
	"go.durable-workflow.com/sdk/worker"
	"go.durable-workflow.com/sdk/workflow"
)

type Order struct {
	ID     string
	Amount int64
}

var (
	ProcessOrder = dw.Workflow[Order, string]("orders.process")
	Charge       = dw.Activity[Order, string]("orders.charge")
)

func processOrder(ctx workflow.Context, order Order) (string, error) {
	return workflow.CallActivity(ctx, Charge, order)
}

func charge(_ context.Context, order Order) (string, error) {
	return "receipt-" + order.ID, nil
}

func Run(ctx context.Context) error {
	var registry worker.Registry
	if err := worker.RegisterWorkflow(&registry, ProcessOrder, processOrder); err != nil {
		return err
	}
	if err := worker.RegisterActivity(&registry, Charge, charge); err != nil {
		return err
	}
	w := worker.New(&registry, worker.Config{
		Endpoint:  os.Getenv("DURABLE_WORKFLOW_SERVER_URL"),
		Token:     os.Getenv("DURABLE_WORKFLOW_AUTH_TOKEN"),
		TaskQueue: "orders",
	})
	return w.Run(ctx)
}
```

Consultez [Workflows](https://go.durable-workflow.com/sdk/workflow/) dans la documentation
Go.

</TabItem>
<TabItem value="php" label="PHP">

Un workflow PHP est une méthode marquée par `#[Workflow]`. Son premier
paramètre est le `WorkflowContext` ; les paramètres suivants reçoivent les
arguments du workflow dans l’ordre.

```php
<?php

use DurableWorkflow\Attribute\Activity;
use DurableWorkflow\Attribute\Workflow;
use DurableWorkflow\Client;
use DurableWorkflow\Worker;
use DurableWorkflow\Worker\ActivityContext;
use DurableWorkflow\Worker\WorkflowContext;

final class OrderWorkflow
{
    #[Workflow('orders.process')]
    public function run(WorkflowContext $context, string $orderId, int $amount): string
    {
        return $context->activity('orders.charge', [$orderId, $amount]);
    }
}

final class OrderActivities
{
    #[Activity('orders.charge')]
    public function charge(ActivityContext $context, string $orderId, int $amount): string
    {
        return "receipt-{$orderId}";
    }
}

$client = new Client(
    baseUri: getenv('DURABLE_WORKFLOW_SERVER_URL'),
    token: getenv('DURABLE_WORKFLOW_AUTH_TOKEN'),
);

Worker::create($client, 'orders')
    ->register(OrderWorkflow::class, OrderActivities::class)
    ->run();
```

`Worker::registerWorkflow()` et `registerActivity()` enregistrent plutôt un
callable sous un nom de type. Consultez la documentation
PHP pour [Laravel](https://php.durable-workflow.com/frameworks/laravel/#choose-an-explicit-list-of-classes) et [Symfony](https://php.durable-workflow.com/frameworks/symfony/).

</TabItem>
<TabItem value="python" label="Python">

Un workflow Python est une classe décorée par `@workflow.defn`. Sa méthode
`run` est un générateur : elle produit (`yield`) chaque commande durable et
reçoit le résultat de la commande.

```python
import asyncio
import os

from durable_workflow import Client, Worker, activity, workflow


@workflow.defn(name="orders.process")
class OrderWorkflow:
    def run(self, ctx, order_id, amount):
        return (yield ctx.schedule_activity("orders.charge", [order_id, amount]))


@activity.defn(name="orders.charge")
async def charge(order_id: str, amount: int) -> str:
    return f"receipt-{order_id}"


async def main():
    async with Client(
        os.environ["DURABLE_WORKFLOW_SERVER_URL"],
        token=os.environ["DURABLE_WORKFLOW_AUTH_TOKEN"],
    ) as client:
        worker = Worker(
            client,
            task_queue="orders",
            workflows=[OrderWorkflow],
            activities=[charge],
        )
        await worker.run()


asyncio.run(main())
```

`async def run` n’est pas pris en charge. Consultez
[Définir des workflows](https://python.durable-workflow.com/guides/workflows/) dans la documentation
du SDK Python.

</TabItem>
<TabItem value="rust" label="Rust">

Un workflow Rust est une closure asynchrone enregistrée sous son nom de type.
Elle reçoit un `WorkflowContext` et les arguments du workflow sous forme de
tableau JSON.

```rust
use durable_workflow::{json, Client, Worker};

#[tokio::main]
async fn main() -> Result<(), Box<dyn std::error::Error>> {
    let client = Client::builder(std::env::var("DURABLE_WORKFLOW_SERVER_URL")?)
        .token(std::env::var("DURABLE_WORKFLOW_AUTH_TOKEN").ok())
        .build()?;
    let mut worker = Worker::new(client, "orders");

    worker.register_workflow("orders.process", |ctx, input| async move {
        ctx.activity("orders.charge", input).await
    });
    worker.register_activity("orders.charge", |_ctx, arguments| async move {
        let order_id = arguments.get(0).and_then(|value| value.as_str()).unwrap_or_default();
        Ok(json!(format!("receipt-{order_id}")))
    });

    worker.run().await?;
    Ok(())
}
```

`Worker::register_typed_workflow` et `register_typed_activity_args` décodent les
arguments en types Rust. Consultez la [documentation
Rust](https://rust.durable-workflow.com/durable_workflow/guide/activities/index.html#more-than-one-argument).

</TabItem>
<TabItem value="typescript" label="TypeScript">

Un workflow TypeScript est une fonction `async` qui prend un `WorkflowContext`
et les arguments du workflow. `defineWorkflow` lui donne un nom sur le réseau.

```ts title="workflows.ts"
import { defineActivity, defineWorkflow } from '@durable-workflow/sdk/workflow';

export const charge = defineActivity<[orderId: string, amount: number], string>('orders.charge');

export const processOrder = defineWorkflow('orders.process', async (ctx, orderId: string, amount: number) => {
  return ctx.activity(charge, orderId, amount);
});
```

```ts title="worker.ts"
import { implementActivity, Worker } from '@durable-workflow/sdk/worker';
import { charge, processOrder } from './workflows.ts';

const worker = new Worker({
  endpoint: process.env.DURABLE_WORKFLOW_SERVER_URL ?? 'http://localhost:8080',
  token: process.env.DURABLE_WORKFLOW_AUTH_TOKEN,
  taskQueue: 'orders',
  workflows: [processOrder],
  activities: [implementActivity(charge, (_ctx, orderId, _amount) => `receipt-${orderId}`)],
});

await worker.run();
```

Consultez [Définir des workflows et des activités](../polyglot/typescript.md#define)
dans le guide du SDK TypeScript.

</TabItem>
</Tabs>

Un worker enregistre les noms de type qu’il sert au moment où il démarre. Une
exécution attend dans sa file de tâches jusqu’à ce qu’un worker qui enregistre
son type interroge cette file.

## Garder le code de workflow sûr à la relecture {#replay-safe}

Le worker rejoue un workflow depuis le début de son historique à chaque tâche
de workflow, et n’importe quel worker peut prendre la tâche suivante. Le code
de workflow doit donc effectuer les mêmes appels durables dans le même ordre
chaque fois qu’il voit le même historique :

- Appelez les systèmes externes depuis des [activités](./activities.md), pas
  depuis le workflow.
- Attendez avec les temporisateurs durables et les attentes de condition du
  SDK, pas avec la fonction de pause du langage.
- Lisez l’heure, les valeurs aléatoires et les identifiants via les
  utilitaires sûrs à la relecture du SDK ou un
  [effet de bord](../features/side-effects.md).

[Contraintes des workflows](../constraints/workflow-constraints.md) liste les
règles et les utilitaires de chaque SDK, et [Fonctionnement](../how-it-works.md)
montre une exécution du début à la fin.

Si vous exécutez des workflows avec la bibliothèque Laravel embarquée, consultez
[Migrer depuis le paquet Laravel](/docs/laravel-adoption/).
