---
sidebar_position: 3
title: Votre deuxième workflow
description: Prolongez le démarrage rapide avec des relances, une approbation venue de l’extérieur, un redémarrage du worker et une modification sûre du code, en Go, PHP, Python, Rust ou TypeScript.
tags:
  - getting-started
  - Go
  - PHP
  - Python
  - Rust
  - TypeScript
---

import Tabs from '@theme/Tabs';
import TabItem from '@theme/TabItem';

# Votre deuxième workflow {#your-second-workflow}

Le [démarrage rapide](./quickstart.md) a exécuté un workflow du début à la fin.
Cette page montre à quoi sert un workflow : du travail qui échoue et que l’on
relance, une décision qui vient de l’extérieur, un worker qui s’arrête en plein
milieu, et du nouveau code alors que des exécutions sont encore ouvertes.

L’exemple est une commande. Le workflow vérifie le stock, attend que quelqu’un
approuve la commande, puis l’expédie.

## Avant de commencer {#before-you-begin}

- Suivez d’abord le [démarrage rapide](./quickstart.md), mais sautez sa dernière
  étape, le nettoyage. Cette page utilise son Server et son dossier de projet.
- Installez la [CLI](./polyglot/cli.mdx) et indiquez-lui où se trouve le Server :

```bash
curl -fsSL https://durable-workflow.com/install.sh | sh
export DURABLE_WORKFLOW_SERVER_URL=http://localhost:8080
export DURABLE_WORKFLOW_AUTH_TOKEN=dev-token
```

Si le programme d’installation demande une étape de plus, faites-la avant de continuer.

## 1. Lancer le worker {#run-the-worker}

Ce programme n’est qu’un worker. Il reste en marche et traite le travail de
toutes les commandes.

<Tabs groupId="sdk-language">
<TabItem value="go" label="Go" default>

Enregistrez ceci sous `main.go` :

```go title="main.go"
package main

import (
	"context"
	"crypto/rand"
	"errors"
	"fmt"
	"log"
	"os"
	"os/signal"
	"syscall"
	"time"

	dw "go.durable-workflow.com/sdk"
	"go.durable-workflow.com/sdk/worker"
	"go.durable-workflow.com/sdk/workflow"
)

type Order struct {
	OrderID string `json:"order_id"`
}

type Approval struct {
	By string `json:"by"`
}

var (
	ProcessOrder = dw.Workflow[Order, string]("orders.process")
	CheckStock   = dw.Activity[Order, string]("orders.check-stock")
	Ship         = dw.Activity[Order, string]("orders.ship")
	Approve      = dw.Signal[Approval]("approve")
)

var options = workflow.ActivityOptions{
	StartToCloseTimeout: 30 * time.Second,
	RetryPolicy: &workflow.ActivityRetryPolicy{
		MaxAttempts: 5,
		Backoff:     []time.Duration{2 * time.Second},
	},
}

func processOrder(ctx workflow.Context, order Order) (string, error) {
	if _, err := workflow.CallActivityWithOptions(ctx, CheckStock, order, options); err != nil {
		return "", err
	}
	approval, err := workflow.AwaitSignal(ctx, Approve)
	if err != nil {
		return "", err
	}
	parcel, err := workflow.CallActivityWithOptions(ctx, Ship, order, options)
	if err != nil {
		return "", err
	}
	return fmt.Sprintf("%s, approved by %s", parcel, approval.By), nil
}

func checkStock(ctx context.Context, order Order) (string, error) {
	info, _ := worker.ActivityInfoFromContext(ctx)
	fmt.Printf("check stock for %s, attempt %d\n", order.OrderID, info.AttemptNumber)
	if info.AttemptNumber < 3 {
		return "", errors.New("the stock service doesn't answer")
	}
	return "in stock", nil
}

func ship(_ context.Context, order Order) (string, error) {
	fmt.Printf("ship %s\n", order.OrderID)
	return order.OrderID + " shipped", nil
}

func main() {
	var registry worker.Registry
	if err := errors.Join(
		worker.RegisterActivity(&registry, CheckStock, checkStock),
		worker.RegisterActivity(&registry, Ship, ship),
		worker.RegisterWorkflow(&registry, ProcessOrder, processOrder),
		// Tells the Server that this workflow accepts the signal.
		worker.RegisterSignal(&registry, ProcessOrder, Approve,
			func(workflow.Context, Approval) error { return nil }),
	); err != nil {
		log.Fatal(err)
	}

	ctx, stop := signal.NotifyContext(context.Background(), os.Interrupt, syscall.SIGTERM)
	defer stop()
	w := worker.New(&registry, worker.Config{
		Endpoint: "http://localhost:8080", Token: "dev-token",
		TaskQueue: "orders", WorkerID: "orders-" + rand.Text(),
	})
	fmt.Println("The worker is running. Stop it with Ctrl+C.")
	if err := w.Run(ctx); err != nil && ctx.Err() == nil {
		log.Fatal(err)
	}
}
```

Lancez-le :

```bash
go run .
```

</TabItem>
<TabItem value="php" label="PHP">

Enregistrez ceci sous `worker.php` :

```php title="worker.php"
<?php

declare(strict_types=1);

require __DIR__.'/vendor/autoload.php';

use DurableWorkflow\Attribute\Activity;
use DurableWorkflow\Attribute\Signal;
use DurableWorkflow\Attribute\Workflow;
use DurableWorkflow\Client;
use DurableWorkflow\Worker;
use DurableWorkflow\Worker\ActivityContext;
use DurableWorkflow\Worker\WorkflowContext;

final class ProcessOrder
{
    private const OPTIONS = [
        'start_to_close_timeout' => 30,
        'retry_policy' => ['max_attempts' => 5, 'backoff_seconds' => [2]],
    ];

    /** @param array{order_id: string} $order */
    #[Workflow('orders.process')]
    public function run(WorkflowContext $context, array $order): string
    {
        $context->activity('orders.check-stock', [$order], self::OPTIONS);

        $context->waitCondition(
            static fn (): bool => $context->signals('approve') !== [],
            key: 'order-approved',
        );
        [$approval] = $context->signals('approve')[0];

        $parcel = $context->activity('orders.ship', [$order], self::OPTIONS);

        return "{$parcel}, approved by {$approval['by']}";
    }

    /**
     * Tells the Server that this workflow accepts the signal.
     *
     * @param array{by: string} $approval
     */
    #[Signal('approve')]
    public function approve(array $approval): void
    {
    }
}

final class OrderActivities
{
    /** @param array{order_id: string} $order */
    #[Activity('orders.check-stock')]
    public function checkStock(ActivityContext $context, array $order): string
    {
        echo "check stock for {$order['order_id']}, attempt {$context->attemptNumber}\n";
        if ($context->attemptNumber < 3) {
            throw new RuntimeException("the stock service doesn't answer");
        }

        return 'in stock';
    }

    /** @param array{order_id: string} $order */
    #[Activity('orders.ship')]
    public function ship(ActivityContext $context, array $order): string
    {
        echo "ship {$order['order_id']}\n";

        return "{$order['order_id']} shipped";
    }
}

echo "The worker is running. Stop it with Ctrl+C.\n";
Worker::create(new Client('http://localhost:8080', token: 'dev-token'), 'orders')
    ->register(ProcessOrder::class, OrderActivities::class)
    ->run();
```

Lancez-le :

```bash
php worker.php
```

</TabItem>
<TabItem value="python" label="Python">

Enregistrez ceci sous `worker.py` :

```python title="worker.py"
import asyncio

from durable_workflow import ActivityRetryPolicy, Client, Worker, activity, workflow

OPTIONS = {
    "start_to_close_timeout": 30,
    "retry_policy": ActivityRetryPolicy(max_attempts=5, backoff_seconds=[2]),
}


@workflow.defn(name="orders.process")
class ProcessOrder:
    def __init__(self) -> None:
        self.approval: dict | None = None

    @workflow.signal("approve")
    def approve(self, approval: dict) -> None:
        self.approval = approval

    def run(self, ctx: workflow.WorkflowContext, order: dict):
        yield ctx.schedule_activity("orders.check-stock", [order], **OPTIONS)
        yield ctx.wait_condition(lambda: self.approval is not None, key="order-approved")
        parcel = yield ctx.schedule_activity("orders.ship", [order], **OPTIONS)
        return f"{parcel}, approved by {self.approval['by']}"


@activity.defn(name="orders.check-stock")
async def check_stock(order: dict) -> str:
    attempt = activity.context().info.attempt_number
    print(f"check stock for {order['order_id']}, attempt {attempt}")
    if attempt < 3:
        raise RuntimeError("the stock service doesn't answer")
    return "in stock"


@activity.defn(name="orders.ship")
async def ship(order: dict) -> str:
    print(f"ship {order['order_id']}")
    return f"{order['order_id']} shipped"


async def main() -> None:
    async with Client("http://localhost:8080", token="dev-token") as client:
        worker = Worker(
            client,
            task_queue="orders",
            workflows=[ProcessOrder],
            activities=[check_stock, ship],
        )
        print("The worker is running. Stop it with Ctrl+C.")
        await worker.run()


asyncio.run(main())
```

Activez d’abord l’environnement virtuel : `. .venv/bin/activate`.

Lancez-le :

```bash
python worker.py
```

</TabItem>
<TabItem value="rust" label="Rust">

Enregistrez ceci sous `src/main.rs` :

```rust title="src/main.rs"
use std::time::Duration;

use durable_workflow::{ActivityOptions, ActivityRetryPolicy, Client, Error, Result, Worker, json};

fn options() -> ActivityOptions {
    ActivityOptions::new()
        .start_to_close_timeout(Duration::from_secs(30))
        .retry_policy(ActivityRetryPolicy::new(5).backoff_intervals([Duration::from_secs(2)]))
}

#[tokio::main]
async fn main() -> Result<()> {
    let client = Client::builder("http://localhost:8080")
        .token(Some("dev-token".to_string()))
        .build()?;
    let mut worker = Worker::new(client, "orders");

    worker.register_workflow("orders.process", |ctx, input| async move {
        let order = input[0].clone();
        ctx.activity_with_options("orders.check-stock", options(), json!([order.clone()]))
            .await?;
        let approval = ctx.next_signal("approve").await?;
        let parcel = ctx
            .activity_with_options("orders.ship", options(), json!([order]))
            .await?;
        let by = approval[0]["by"].as_str().unwrap_or_default();
        Ok(json!(format!(
            "{}, approved by {by}",
            parcel.as_str().unwrap_or_default()
        )))
    });
    // Tells the Server that this workflow accepts the signal.
    worker.declare_workflow_signals("orders.process", &["approve"])?;

    worker.register_activity("orders.check-stock", |ctx, input| async move {
        let attempt = ctx.retry_info().attempt_number();
        let order_id = input[0]["order_id"].as_str().unwrap_or_default();
        println!("check stock for {order_id}, attempt {attempt}");
        if attempt < 3 {
            return Err(Error::activity_handler("the stock service doesn't answer"));
        }
        Ok(json!("in stock"))
    });
    worker.register_activity("orders.ship", |_ctx, input| async move {
        let order_id = input[0]["order_id"].as_str().unwrap_or_default();
        println!("ship {order_id}");
        Ok(json!(format!("{order_id} shipped")))
    });

    println!("The worker is running. Stop it with Ctrl+C.");
    worker.run_until(durable_workflow::stop_signal()).await?;
    Ok(())
}
```

Lancez-le :

```bash
cargo run
```

</TabItem>
<TabItem value="typescript" label="TypeScript">

Enregistrez ceci sous `worker.ts` :

```ts title="worker.ts"
import { implementActivity, Worker } from '@durable-workflow/sdk/worker';
import { defineActivity, defineSignal, defineWorkflow, withActivityOptions } from '@durable-workflow/sdk/workflow';

type Order = { order_id: string };

const options = { startToCloseTimeout: 30, retryPolicy: { maxAttempts: 5, backoffSeconds: [2] } };
const checkStock = defineActivity<[order: Order], string>('orders.check-stock');
const ship = defineActivity<[order: Order], string>('orders.ship');
const approve = defineSignal<[approval: { by: string }]>('approve');

const processOrder = defineWorkflow(
  'orders.process',
  async (ctx, order: Order) => {
    await ctx.activity(withActivityOptions(checkStock, options), order);
    const [approval] = await ctx.waitForSignal(approve);
    const parcel = await ctx.activity(withActivityOptions(ship, options), order);
    return `${parcel}, approved by ${approval.by}`;
  },
  { signals: [approve] },
);

const worker = new Worker({
  endpoint: 'http://localhost:8080',
  token: 'dev-token',
  taskQueue: 'orders',
  workflows: [processOrder],
  activities: [
    implementActivity(checkStock, (ctx, order) => {
      console.log(`check stock for ${order.order_id}, attempt ${ctx.info.attemptNumber}`);
      if (ctx.info.attemptNumber < 3) throw new Error("the stock service doesn't answer");
      return 'in stock';
    }),
    implementActivity(ship, (_ctx, order) => {
      console.log(`ship ${order.order_id}`);
      return `${order.order_id} shipped`;
    }),
  ],
});

const stop = new AbortController();
process.once('SIGINT', () => stop.abort());
console.log('The worker is running. Stop it with Ctrl+C.');
await worker.run({ signal: stop.signal });
```

Lancez-le :

```bash
node worker.ts
```

</TabItem>
</Tabs>

Laissez-le tourner et utilisez un deuxième terminal pour les étapes suivantes.
Définissez-y aussi les deux variables ci-dessus.

## 2. Démarrer une commande {#start-an-order}

```bash
dw workflow:start --type=orders.process --task-queue=orders \
  --workflow-id=order-1 --input='[{"order_id":"order-1"}]'
```

`--input` est la liste des arguments du workflow. La file de tâches relie le
workflow à votre worker : les deux doivent donc utiliser le même nom.

Le worker montre comment une activité en échec est relancée :

```text
check stock for order-1, attempt 1
check stock for order-1, attempt 2
check stock for order-1, attempt 3
```

Le programme fait échouer les deux premières tentatives, et le worker journalise donc
aussi deux erreurs. Les options du code autorisent cinq tentatives, à deux secondes
d’intervalle, et accordent 30 secondes à chacune. Après la dernière tentative,
l’erreur parviendrait à votre workflow, et un workflow qui ne la traite pas échoue.

## 3. Redémarrer le worker pendant que la commande attend {#restart-the-worker}

La commande attend maintenant son approbation :

```bash
dw workflow:describe order-1
```

Arrêtez le worker avec Ctrl+C, puis relancez-le de la même façon. La commande
`order-1` est toujours là, car son état se trouve sur le Server. Le
worker ne vérifie pas non plus le stock une nouvelle fois, car ce résultat est
déjà enregistré.

Une activité en cours au moment où son worker meurt est confiée de nouveau à un
worker une fois ses 30 secondes écoulées. Il faut pour cela la politique de
relance : sans elle, l’activité a déjà utilisé son unique tentative.

## 4. Approuver la commande {#approve-the-order}

```bash
dw workflow:signal order-1 approve --input='[{"by":"Ada"}]'
dw workflow:describe order-1
```

Le worker affiche `ship order-1`. La commande est terminée, et sa sortie est
`order-1 shipped, approved by Ada`. Dans
[Waterline](http://localhost:8080/waterline/), vous voyez chaque étape, y compris
les deux tentatives échouées.

Votre propre programme envoie des signaux avec son SDK. Consultez
[Signaux](./features/signals.md).

## 5. Modifier le code pendant qu’une commande attend {#change-the-code}

Démarrez une deuxième commande et laissez-la attendre son approbation :

```bash
dw workflow:start --type=orders.process --task-queue=orders \
  --workflow-id=order-2 --input='[{"order_id":"order-2"}]'
```

Les nouvelles commandes doivent faire une pause de cinq secondes avant
l’approbation. Pour poursuivre une exécution ouverte, un worker reparcourt votre
code avec les résultats enregistrés. `order-2` doit donc retrouver les mêmes
étapes qu’avant. `patched` s’en charge : il vaut true pour les nouvelles
exécutions, et false pour une exécution qui a déjà dépassé cet endroit.

<Tabs groupId="sdk-language">
<TabItem value="go" label="Go" default>

Ajoutez ceci au-dessus de la ligne contenant `workflow.AwaitSignal` :

```go
if workflow.Patched(ctx, "pause-before-approval") {
	if err := workflow.Sleep(ctx, 5*time.Second); err != nil {
		return "", err
	}
}
```

</TabItem>
<TabItem value="php" label="PHP">

Ajoutez ceci au-dessus de la ligne contenant `$context->waitCondition` :

```php
if ($context->patched('pause-before-approval')) {
    $context->sleep(5);
}
```

</TabItem>
<TabItem value="python" label="Python">

Ajoutez ceci au-dessus de la ligne contenant `ctx.wait_condition` :

```python
if (yield ctx.patched("pause-before-approval")):
    yield ctx.sleep(5)
```

</TabItem>
<TabItem value="rust" label="Rust">

Ajoutez ceci au-dessus de la ligne contenant `ctx.next_signal` :

```rust
if ctx.patched("pause-before-approval")? {
    ctx.sleep(Duration::from_secs(5)).await?;
}
```

</TabItem>
<TabItem value="typescript" label="TypeScript">

Ajoutez ceci au-dessus de la ligne contenant `ctx.waitForSignal` :

```js
if (await ctx.patched('pause-before-approval')) {
  await ctx.sleep(5);
}
```

</TabItem>
</Tabs>

Redémarrez le worker, approuvez `order-2` et démarrez `order-3` :

```bash
dw workflow:signal order-2 approve --input='[{"by":"Ada"}]'
dw workflow:start --type=orders.process --task-queue=orders \
  --workflow-id=order-3 --input='[{"order_id":"order-3"}]'
```

`order-2` est expédiée sans pause. `order-3` fait d’abord une pause, puis attend
sa propre approbation.

Si vous oubliez `patched`, `order-2` s’arrête là où le code ne correspond plus.
Waterline affiche « Replay blocked » et l’endroit concerné dans votre code.
Corrigez le code, ou revenez à l’ancien, et redémarrez le worker. L’exécution
reprend alors d’elle-même, au plus tard après une minute. Pour réessayer tout de
suite, lancez `dw workflow:repair order-2`.

Un signal qui arrive entre-temps n’est pas perdu. [Gestion des
versions](./features/versioning.md) donne les règles pour les modifications plus
importantes.

## Quand quelque chose n’avance pas {#when-something-does-not-move}

```bash
dw debug workflow order-2
```

Cette commande indique ce que l’exécution attend. Elle trouve aussi les causes
les plus fréquentes : aucun worker ne tourne, le worker utilise une autre file de
tâches, ou le type porte un autre nom.

## Étapes suivantes {#next-steps}

- [Options d’activité](./defining-workflows/activities.md#options) : tous les délais
  d’expiration et réglages de relance.
- [Échecs et reprise](./failures-and-recovery.md) : ce qui se passe quand
  quelque chose tombe en panne, et comment le traiter dans le code.
- [Contraintes des workflows](./constraints/workflow-constraints.md) : ce que le
  code de workflow n’a pas le droit de faire, comme lire l’horloge.
- Le guide de votre langage : [Go](./polyglot/go.md), [PHP](./polyglot/php.md),
  [Python](./polyglot/python.md), [Rust](./polyglot/rust.md),
  [TypeScript](./polyglot/typescript.md).
- Quand vous avez terminé, supprimez le Server avec les
  [commandes de nettoyage](./quickstart.md#clean-up).
