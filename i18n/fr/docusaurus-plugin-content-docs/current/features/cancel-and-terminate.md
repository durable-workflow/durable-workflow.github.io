---
sidebar_position: 12
title: Annuler un workflow
description: Arrêter tout de suite un workflow en cours ou le laisser d’abord faire le ménage, et n’en annuler qu’une partie, en Go, PHP, Python, Rust et TypeScript.
tags:
  - cancellation
  - cleanup
  - cancellation-scopes
keywords:
  - annuler un workflow
  - arrêter de force un workflow
  - demander l’annulation
  - portée d’annulation
  - nettoyage
---

import Tabs from '@theme/Tabs';
import TabItem from '@theme/TabItem';

# Annuler un workflow {#cancel-and-terminate}

| Vous voulez | Utilisez | Le code du workflow |
| --- | --- | --- |
| Le laisser défaire ce qu’il a fait, puis s’arrêter | [Demander l’annulation](#request-cancellation) | Reçoit une erreur et peut faire un nettoyage |
| L’arrêter maintenant | [Annuler ou arrêter de force](#cancel-or-terminate) | Ne s’exécute plus |
| Arrêter une partie et continuer | [Une portée d’annulation](#cancellation-scopes) | Continue après la portée |

Dans tous ces cas, une activité déjà en cours l’apprend à son prochain
[heartbeat](./heartbeats.md). Ce qu’elle a fait dans un autre système reste
fait.

## Demander l’annulation {#request-cancellation}

| SDK | Demande depuis le client |
| --- | --- |
| Go | `handle.RequestCancellation(ctx, client.CancellationOptions{Reason: "...", CleanupTimeout: 5 * time.Minute})` |
| PHP | `$client->workflowHandle($id)->requestCancellation('...', 300)` |
| Python | `await client.get_workflow_handle(id).request_cancellation(reason="...", cleanup_timeout_seconds=300)` |
| Rust | `client.request_workflow_cancellation(id, CooperativeCancellationOptions::new().reason("...").cleanup_timeout_seconds(300))` |
| TypeScript | `await client.handle(id).requestCancellation('...', { cleanupTimeoutSeconds: 300 })` |

Le workflow reçoit la demande comme une erreur à l’étape qu’il attend.
Interceptez-la, faites le nettoyage, puis levez-la de nouveau. Chaque exemple
libère le stock réservé quand l’expédition est annulée :

<Tabs groupId="sdk-language">
<TabItem value="go" label="Go" default>

```go
package shipping

import (
	"errors"

	dw "go.durable-workflow.com/sdk"
	"go.durable-workflow.com/sdk/workflow"
)

type Order struct {
	ID string
}

var (
	ShipOrder    = dw.Activity[Order, string]("orders.ship")
	ReleaseStock = dw.Activity[Order, string]("inventory.release")
)

func shipOrder(ctx workflow.Context, order Order) (string, error) {
	result, err := workflow.CallActivity(ctx, ShipOrder, order)
	var cancelled *workflow.CancellationError
	if errors.As(err, &cancelled) {
		if _, cleanupErr := workflow.CallActivity(ctx, ReleaseStock, order); cleanupErr != nil {
			return "", cleanupErr
		}
		return "", err
	}
	return result, err
}
```

</TabItem>
<TabItem value="php" label="PHP">

```php
<?php

use DurableWorkflow\Attribute\Workflow;
use DurableWorkflow\Exception\WorkflowCancelled;
use DurableWorkflow\Worker\WorkflowContext;

final class ShipOrderWorkflow
{
    #[Workflow('orders.ship-order')]
    public function run(WorkflowContext $context, string $orderId): string
    {
        try {
            return $context->activity('orders.ship', [$orderId]);
        } catch (WorkflowCancelled $request) {
            $context->cancellationShield(
                static fn () => $context->activity('inventory.release', [$orderId]),
            );

            throw $request;
        }
    }
}
```

</TabItem>
<TabItem value="python" label="Python">

```python
from durable_workflow import workflow
from durable_workflow.errors import WorkflowCancelled


@workflow.defn(name="orders.ship-order")
class ShipOrder:
    def run(self, ctx, order_id):
        try:
            return (yield ctx.schedule_activity("orders.ship", [order_id]))
        except WorkflowCancelled:
            with ctx.cancellation_shield():
                yield ctx.schedule_activity("inventory.release", [order_id])
            raise
```

</TabItem>
<TabItem value="rust" label="Rust">

```rust
use durable_workflow::{json, Error, Worker};

pub fn register(worker: &mut Worker) {
    worker.register_workflow("orders.ship-order", |ctx, input| async move {
        let order_id = input.get(0).cloned().unwrap_or_default();
        match ctx.activity("orders.ship", json!([order_id.clone()])).await {
            Err(Error::CooperativeCancellationRequested(request)) => {
                let _shield = ctx.cancellation_shield()?;
                ctx.activity("inventory.release", json!([order_id])).await?;
                Err(Error::CooperativeCancellationRequested(request))
            }
            other => other,
        }
    });
}
```

</TabItem>
<TabItem value="typescript" label="TypeScript">

```ts title="ship-order.ts"
import { CancelledError, defineActivity, defineWorkflow } from '@durable-workflow/sdk/workflow';

const ship = defineActivity<[orderId: string], string>('orders.ship');
const releaseStock = defineActivity<[orderId: string], string>('inventory.release');

export const shipOrder = defineWorkflow('orders.ship-order', async (ctx, orderId: string) => {
  try {
    return await ctx.activity(ship, orderId);
  } catch (error) {
    if (error instanceof CancelledError) {
      await ctx.activity(releaseStock, orderId);
    }
    throw error;
  }
});
```

</TabItem>
</Tabs>

Le workflow se termine alors en `cancelled`, quoi que renvoie le nettoyage.

**Activez-le dans les workers.** Les workers Go et TypeScript savent toujours le
faire. Les autres ont besoin d’un réglage :

| SDK | Réglage |
| --- | --- |
| PHP | `enableCooperativeCancellation: true` pour le worker. Lancez au moins deux processus de worker, car un processus ne traite qu’une tâche à la fois. |
| Python | `capabilities=["cooperative_cancellation"]` pour le worker |
| Rust | `.cooperative_cancellation(true)` sur le worker |

### Ce que le nettoyage peut faire {#cleanup-steps}

- **Il a une limite de temps,** 10 minutes si vous n’en fixez pas d’autre, une
  heure au plus. Une fois ce temps écoulé, le Server termine le workflow. Une
  seconde demande ne le prolonge pas.
- **Il peut utiliser** des activités, des activités locales, des temporisateurs,
  des effets de bord, des mémos, des attributs de recherche, des marqueurs de
  version et des signaux vers d’autres workflows.
- **Il ne peut pas utiliser** un nouveau workflow enfant, un groupe parallèle ou
  une course, l’attente d’un signal ou d’une condition, ni une nouvelle portée.
  Le Server refuse une telle étape, et le reste du nettoyage est perdu. Si votre
  nettoyage en a besoin, placez le travail dans une portée et annulez plutôt
  cette portée.

Une [saga](./sagas.md) exécute d’elle-même ses étapes de compensation de cette
façon.

### Ce qui arrive à une activité en cours {#activity-policies}

Chaque activité a une politique d’annulation dans ses options :

| Politique | L’activité | Le workflow |
| --- | --- | --- |
| `try_cancel` (par défaut) | Est priée de s’arrêter | Commence son nettoyage tout de suite |
| `wait_cancellation_completed` | Est priée de s’arrêter | Attend que l’activité se soit arrêtée, puis commence son nettoyage |
| `abandon` | Continue | Commence son nettoyage tout de suite |

N’utilisez `wait_cancellation_completed` que si l’annulation coopérative est
activée dans tous les workers qui exécutent cette activité. Sinon, personne ne
confirme l’arrêt et le nettoyage est perdu. Les workflows enfants ont [leurs
propres politiques](./child-workflows.md#child-cancellation-policy).

:::caution Une course qui contient une attente

Un workflow qui attend un groupe ou une course contenant une condition, un
signal ou un workflow enfant ne reçoit pas la demande. Le Server le termine sans
nettoyage une fois la limite de temps écoulée.

Pour attendre une condition avec une échéance, donnez à la condition une
[limite de temps](./condition-waits.md#wait-with-a-time-limit) au lieu de la mettre en course
avec un temporisateur. La demande arrive alors.

Au lieu d’un groupe de conditions, attendez une seule condition qui les vérifie toutes. Toute autre
course a besoin d’une portée autour d’elle et du nettoyage dans un bouclier, comme dans
[l’exemple ci-dessous](#cleanup-around-scope). Cela fonctionne en PHP et en Python, et en TypeScript
sans workflows enfants. En Rust, une course avec une condition ne le peut que jusqu’à ce que le
workflow reçoive un signal. Go n’accepte pas de course dans une portée.

:::

## Annuler ou arrêter de force immédiatement {#cancel-or-terminate}

Les deux terminent immédiatement le workflow, avec ses activités et
temporisateurs ouverts. Son code ne s’exécute plus du tout, ni `finally` ni
étape de compensation. La seule différence est le statut, `cancelled` ou
`terminated`.

<Tabs groupId="sdk-language">
<TabItem value="go" label="Go" default>

```go
package orders

import (
	"context"

	"go.durable-workflow.com/sdk/client"
)

func stopOrder(ctx context.Context, c *client.Client) error {
	handle, err := client.SelectWorkflow[any](ctx, c, "order-42")
	if err != nil {
		return err
	}
	_, err = handle.Cancel(ctx, client.CancelOptions{Reason: "Customer withdrew the order"})
	// or: _, err = handle.Terminate(ctx, client.TerminationOptions{Reason: "Duplicate order"})
	return err
}
```

</TabItem>
<TabItem value="php" label="PHP">

```php
<?php

use DurableWorkflow\Client;

function stopOrder(Client $client): void
{
    $handle = $client->workflowHandle('order-42');

    $handle->cancel('Customer withdrew the order');
    // or: $handle->terminate('Duplicate order');
}
```

</TabItem>
<TabItem value="python" label="Python">

```python
from durable_workflow import Client


async def stop_order(client: Client) -> None:
    handle = client.get_workflow_handle("order-42")
    await handle.cancel(reason="Customer withdrew the order")
    # or: await handle.terminate(reason="Duplicate order")
```

</TabItem>
<TabItem value="rust" label="Rust">

```rust
use durable_workflow::{Client, Result, WorkflowCommandOptions};

pub async fn stop_order(client: &Client) -> Result<()> {
    client
        .cancel_workflow(
            "order-42",
            WorkflowCommandOptions::new().reason("Customer withdrew the order"),
        )
        .await?;
    // or: client.terminate_workflow("order-42", WorkflowCommandOptions::new().reason("Duplicate order"))
    Ok(())
}
```

</TabItem>
<TabItem value="typescript" label="TypeScript">

```ts title="stop-order.ts"
import { Client } from '@durable-workflow/sdk/client';

export async function stopOrder(client: Client): Promise<void> {
  const handle = client.handle('order-42');
  await handle.cancel('Customer withdrew the order');
  // or: await handle.terminate('Duplicate order');
}
```

</TabItem>
</Tabs>

La CLI propose `dw workflow:cancel` et `dw workflow:terminate`, et Waterline a
un bouton pour chacun. Donnez une raison. Elle est affichée dans l’historique.

Un workflow déjà terminé répond `run_not_active`. Ce qui arrive à ses workflows
enfants dépend de leur [politique de clôture du
parent](./child-workflows.md#parent-close-policy).

## N’annuler qu’une partie {#cancellation-scopes}

Une portée regroupe des étapes que vous pouvez annuler ensemble pendant que le
workflow continue. C’est la façon de dire « arrête l’expédition, mais termine la
commande ».

| | Ouvrir une portée | L’annuler |
| --- | --- | --- |
| Go | `workflow.WithCancellationScope(ctx, opts, body)` | `scope.Cancel(ctx, workflow.ScopeCancelOptions{Reason: reason})` |
| PHP | `$context->cancellationScope($body)` | `$scope->cancel($reason)` |
| Python | `yield from ctx.cancellation_scope(body)` | `yield scope.cancel(reason)` |
| Rust | `ctx.cancellation_scope(false, body)` | `scope.cancel(Some(reason))?` |
| TypeScript | `ctx.cancellationScope(body)` | `scope.cancel(reason)` |

- L’étape que le workflow attend dans la portée reçoit l’annulation comme une
  erreur. Interceptez-la en dehors de la portée et continuez.
- Ne démarrez aucune nouvelle étape dans une portée annulée. Faites le nettoyage
  après elle.
- Une portée annulée a 30 secondes pour se terminer. Si vos workers peuvent être
  absents plus longtemps, donnez à `cancel` un délai de nettoyage plus long.
  Passé ce temps, le workflow reste bloqué.
- Annuler une portée annule aussi les portées qu’elle contient, sauf celles qui
  sont protégées.
- Un gestionnaire de mise à jour peut annuler la portée dans laquelle le
  workflow attend.

**Avant d’utiliser des portées,** activez l’annulation coopérative dans tous les
workers de la file de tâches, comme ci-dessus. Un worker qui ne sait pas
exécuter les portées fait échouer la tâche, et le workflow en attend un qui le
sait.

### Quand tout le workflow est annulé à l’intérieur d’une portée {#cleanup-around-scope}

Deux erreurs arrivent alors : l’une à l’étape dans la portée, l’autre à l’étape
qui suit la portée. Si vous n’y prenez pas garde, la seconde interrompt votre
nettoyage avant qu’il ne commence. Un bouclier la retient :

<Tabs groupId="sdk-language">
<TabItem value="go" label="Go" default>

```go
package shipping

import (
	"errors"

	dw "go.durable-workflow.com/sdk"
	"go.durable-workflow.com/sdk/workflow"
)

type Order struct {
	ID string
}

var (
	ShipOrder    = dw.Activity[Order, string]("orders.ship")
	ReleaseStock = dw.Activity[Order, string]("inventory.release")
)

func shipOrder(ctx workflow.Context, order Order) (string, error) {
	var shipment string
	err := workflow.WithCancellationScope(ctx, workflow.CancellationScopeOptions{}, func(ctx workflow.Context, _ *workflow.CancellationScope) error {
		var err error
		shipment, err = workflow.CallActivity(ctx, ShipOrder, order)
		return err
	})
	var cancelled *workflow.CancellationError
	if errors.As(err, &cancelled) {
		_, cleanupErr := workflow.CallActivity(ctx, ReleaseStock, order)
		var second *workflow.CancellationError
		if errors.As(cleanupErr, &second) && second.ScopeID == "" {
			// The run's own cancellation arrived before the call started. Make it again.
			_, cleanupErr = workflow.CallActivity(ctx, ReleaseStock, order)
		}
		return "", errors.Join(err, cleanupErr)
	}
	return shipment, err
}
```

</TabItem>
<TabItem value="php" label="PHP">

```php
<?php

use DurableWorkflow\Attribute\Workflow;
use DurableWorkflow\Exception\WorkflowCancelled;
use DurableWorkflow\Worker\WorkflowContext;

final class ShipOrderWorkflow
{
    #[Workflow('orders.ship-order')]
    public function run(WorkflowContext $context, string $orderId): string
    {
        try {
            return $context->cancellationScope(
                static fn (): string => $context->activity('orders.ship', [$orderId]),
            );
        } catch (WorkflowCancelled $request) {
            $context->cancellationShield(
                static fn () => $context->activity('inventory.release', [$orderId]),
            );

            throw $request;
        }
    }
}
```

</TabItem>
<TabItem value="python" label="Python">

```python
from durable_workflow import workflow
from durable_workflow.errors import WorkflowCancelled


@workflow.defn(name="orders.ship-order")
class ShipOrder:
    def run(self, ctx, order_id):
        def ship():
            return (yield ctx.schedule_activity("orders.ship", [order_id]))

        try:
            return (yield from ctx.cancellation_scope(ship))
        except WorkflowCancelled:
            with ctx.cancellation_shield():
                yield ctx.schedule_activity("inventory.release", [order_id])
            raise
```

</TabItem>
<TabItem value="rust" label="Rust">

```rust
use durable_workflow::{json, Error, Worker};

pub fn register(worker: &mut Worker) {
    worker.register_workflow("orders.ship-order", |ctx, input| async move {
        let order_id = input.get(0).cloned().unwrap_or_default();
        let shipped = ctx
            .cancellation_scope(false, |scope| {
                let order_id = order_id.clone();
                async move { scope.activity("orders.ship", json!([order_id])).await }
            })
            .await;
        match shipped {
            Err(error @ Error::CancellationScopeRequested(_)) => {
                let _shield = ctx.cancellation_shield()?;
                ctx.activity("inventory.release", json!([order_id])).await?;
                Err(error)
            }
            other => other,
        }
    });
}
```

</TabItem>
<TabItem value="typescript" label="TypeScript">

```ts title="ship-order-scope.ts"
import { CancelledError, defineActivity, defineWorkflow } from '@durable-workflow/sdk/workflow';

const ship = defineActivity<[orderId: string], string>('orders.ship');
const releaseStock = defineActivity<[orderId: string], string>('inventory.release');

export const shipOrder = defineWorkflow('orders.ship-order', async (ctx, orderId: string) => {
  try {
    return await ctx.cancellationScope((scope) => scope.activity(ship, orderId));
  } catch (error) {
    if (error instanceof CancelledError) {
      await ctx.cancellationShield(() => ctx.activity(releaseStock, orderId));
    }
    throw error;
  }
});
```

</TabItem>
</Tabs>

Go n’a pas de bouclier pour cela. L’exemple refait l’appel de nettoyage quand le
premier est interrompu.

## Examiner un workflow annulé {#status-and-history}

`dw debug workflow <workflow-id>` et Waterline montrent ce qui a été annulé,
quelles activités l’ont confirmé et comment le nettoyage s’est terminé. Dans
l’historique, cherchez `CooperativeCancellationRequested` et
`CooperativeCancellationDelivered`. Si le second manque, le nettoyage ne s’est
jamais exécuté.
