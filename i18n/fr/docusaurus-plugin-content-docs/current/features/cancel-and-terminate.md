---
sidebar_position: 16
title: Annuler et arrêter de force
description: Clôturer une exécution de workflow comme annulée ou arrêtée de force, ou demander d’abord un nettoyage coopératif, avec les règles du Durable Workflow Server et les clients et le code de workflow des SDK Go, PHP, Python, Rust et TypeScript.
tags:
  - cancellation
  - termination
  - workflows
keywords:
  - annuler un workflow
  - arrêter de force un workflow
  - annulation coopérative
---

import Tabs from '@theme/Tabs';
import TabItem from '@theme/TabItem';

# Annuler et arrêter de force {#cancel-and-terminate}

Le Server offre trois façons d’arrêter un workflow en cours :

- **Annuler** clôture immédiatement l’exécution avec le statut `cancelled`.
- **Arrêter de force** clôture immédiatement l’exécution avec le statut
  `terminated`.
- **Demander l’annulation** garde l’exécution ouverte et laisse le code de
  workflow effectuer un nettoyage avant que l’exécution ne se clôture comme
  `cancelled`, dans une échéance de nettoyage.

L’annulation et l’arrêt forcé ne reprennent jamais le code de workflow :
aucun bloc catch, aucun bloc `finally` ni aucune compensation ne s’exécute.
Utilisez une demande d’annulation quand le workflow doit d’abord défaire du
travail.

## Ce que le Server enregistre {#what-the-server-records}

L’annulation et l’arrêt forcé sont des commandes durables sur
`POST /api/workflows/{workflowId}/cancel` et `.../terminate`, qui agissent sur
l’exécution courante du workflow. Une `reason` facultative, d’au plus
1 000 caractères, est stockée avec la commande et les événements
d’historique. Quand le Server accepte la commande, il clôture l’exécution en
une seule transaction :

1. Il enregistre la commande et un événement `CancelRequested` ou
   `TerminateRequested` avec la raison.
2. Il annule les tâches de workflow ouvertes de l’exécution, ses activités
   ouvertes (avec `ActivityCancelled`) et ses temporisateurs en attente (avec
   `TimerCancelled`).
3. Il enregistre un échec de catégorie `cancelled` ou `terminated`, fixe le
   statut et la raison de clôture de l’exécution à `cancelled` ou
   `terminated`, et ajoute un événement terminal `WorkflowCancelled` ou
   `WorkflowTerminated` avec l’identifiant d’échec et la raison.
4. Il clôture les mises à jour en attente, applique la politique de clôture du
   parent de chaque enfant ouvert, et résout le parent de l’exécution avec
   `ChildRunCancelled` ou `ChildRunTerminated`.

Annuler l’exécution d’une activité ne défait pas ce que l’activité a déjà
fait dans un autre système. Le worker de l’activité l’apprend à son prochain
heartbeat.

### Quand le Server refuse {#when-the-server-refuses}

| Cas | Réponse |
| --- | --- |
| Aucun workflow avec cet identifiant dans le namespace | `404` avec la raison `instance_not_found` |
| L’exécution courante est déjà clôturée | `409` avec `outcome: rejected_not_active` et `rejection_reason: run_not_active` ; le rejet est tout de même enregistré comme commande |
| Une commande ciblant une exécution désigne une exécution qui n’est plus courante | `409` avec la raison `historical_run_command_rejected` |
| La raison dépasse 1 000 caractères | `422` avec la raison `invalid_cancellation_reason` |

### Cibler une exécution {#run-targeted-commands}

`POST /api/workflows/{workflowId}/runs/{runId}/cancel` et `.../terminate`
n’agissent que si `runId` est toujours l’exécution courante. Utilisez-les
quand une exécution a pu continuer en tant que nouvelle depuis que vous avez
lu son identifiant, afin que la commande n’atteigne jamais par accident une
exécution plus récente.

## Annuler ou arrêter de force une exécution {#cancel-or-terminate}

Chaque exemple clôture l’exécution courante de `order-42` avec une raison.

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

Un handle Go sélectionne une seule exécution ; `Cancel` et `Terminate` ciblent
donc cette exécution : `client.SelectWorkflow` résout l’exécution courante, et
`client.SelectRun` lie un identifiant d’exécution connu. Chacun renvoie un reçu
portant le `CommandID` de la commande.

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

Passez un identifiant d’exécution comme second argument de
`workflowHandle()` et appelez `cancelSelectedRun()` ou
`terminateSelectedRun()` pour cibler cette exécution.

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

`cancel_workflow_run` et `terminate_workflow_run` ciblent une exécution.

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

Passez un identifiant d’exécution comme second argument de `client.handle()`
pour cibler cette exécution.

</TabItem>
</Tabs>

La CLI dispose des mêmes commandes : `dw workflow:cancel` et
`dw workflow:terminate`.

## Demander l’annulation avec nettoyage {#request-cancellation}

`POST /api/workflows/{workflowId}/runs/{runId}/request-cancellation` demande à
l’exécution de faire le ménage et de s’arrêter. Le corps accepte une `reason`
et un `cleanup_timeout_seconds` de 1 à 3 600, 600 par défaut. La première
demande renvoie `202` ; une répétition renvoie `200` avec l’identifiant et
l’échéance de la demande d’origine, sans prolonger celle-ci.

L’exécution reste ouverte. Le Server remet la demande au code de workflow à
sa prochaine attente durable et, jusqu’à la clôture de l’exécution, n’accepte
que des commandes de nettoyage : activités, temporisateurs, activités locales,
effets de bord, et achèvement ou échec du workflow. Que le code de workflow
retourne ensuite, relance l’erreur ou échoue, l’exécution se clôture comme
`cancelled`. Si l’échéance de nettoyage est dépassée avant, le Server la
clôture lui-même comme `cancelled`. Une annulation ou un arrêt forcé
ultérieur la clôture toujours immédiatement.

Les workers qui exécutent le workflow doivent prendre en charge l’annulation
coopérative : c’est le cas des SDK Go, PHP, Python, Rust et TypeScript, les
workers PHP, Python et Rust devant l’activer explicitement. Consultez
[Annulation coopérative](../polyglot/cancellation.md) pour la capacité, les
politiques des enfants et des activités, et les portées d’annulation.

| SDK | Demande depuis le client |
| --- | --- |
| Go | `handle.RequestCancellation(ctx, client.CancellationOptions{Reason: "...", CleanupTimeout: 5 * time.Minute})` |
| PHP | `$client->workflowHandle($id)->requestCancellation('...', 300)` |
| Python | `await client.get_workflow_handle(id).request_cancellation(reason="...", cleanup_timeout_seconds=300)` |
| Rust | `client.request_workflow_cancellation(id, CooperativeCancellationOptions::new().reason("...").cleanup_timeout_seconds(300))` |
| TypeScript | `await client.handle(id).requestCancellation('...', { cleanupTimeoutSeconds: 300 })` |

## Nettoyage protégé après une demande d’annulation {#protected-cleanup}

Le code de workflow reçoit la demande sous forme d’erreur à l’appel durable
qu’il attend. Interceptez-la, effectuez le nettoyage, puis relancez-la. Chaque
exemple libère le stock réservé quand l’expédition est annulée.

Le nettoyage ne peut pas utiliser toutes les étapes. Un groupe parallèle, un nouveau
workflow enfant et quelques autres sont refusés, et le reste du nettoyage est
perdu. Voir
[Ce que le nettoyage peut utiliser](../polyglot/cancellation.md#cleanup-steps).

Si l’exécution est annulée pendant que le workflow attend dans une portée
d’annulation, un simple appel de nettoyage placé après la portée ne démarre
jamais. Voir
[Nettoyer autour d’une portée](../polyglot/cancellation.md#cleanup-around-scope).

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

Le `*workflow.CancellationError` transporte l’identifiant de la demande, la
raison et l’échéance de nettoyage. Les appels durables qui suivent
s’exécutent normalement jusqu’à l’échéance.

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

À l’intérieur de `cancellationShield()`, les appels durables s’exécutent au
lieu de recevoir de nouveau la demande. Le worker doit activer l’annulation
coopérative.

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

`WorkflowCancelled` dérive de `BaseException` ; `except Exception` ne
l’intercepte donc pas par accident.

</TabItem>
<TabItem value="rust" label="Rust">

```rust
use durable_workflow::{json, Error, Worker};

pub fn register(worker: &mut Worker) {
    worker.register_workflow("orders.ship-order", |ctx, input| async move {
        let order_id = input.get(0).cloned().unwrap_or_default();
        match ctx.activity("orders.ship", json!([order_id.clone()])).await {
            Err(Error::WorkflowCancellationRequested(request)) => {
                let _shield = ctx.cancellation_shield()?;
                ctx.activity("inventory.release", json!([order_id])).await?;
                Err(Error::WorkflowCancellationRequested(request))
            }
            other => other,
        }
    });
}
```

Gardez le garde du bouclier en vie pendant les appels de nettoyage. Le worker
doit être construit avec `.cooperative_cancellation(true)`.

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

L’annulation d’une exécution arrive sous forme d’un `CancelledError` dont le
`scopeId` vaut `'root'`, et `ctx.signal` est interrompu au même moment.

</TabItem>
</Tabs>

L’échéance de nettoyage s’applique toujours à l’intérieur d’un bouclier, et
l’arrêt forcé ainsi que les délais d’expiration du workflow clôturent
toujours l’exécution. Consultez [Sagas](./sagas.md) pour la compensation et
[Délais d’expiration](./timeouts.md#timeout-cleanup) pour le nettoyage
déclenché par une échéance.

## Statut et historique {#status-and-history}

Les deux résultats comptent comme des échecs dans les filtres de liste ; le
statut brut et la raison de clôture les distinguent :

| | Annuler | Arrêter de force |
| --- | --- | --- |
| Statut et raison de clôture de l’exécution | `cancelled` | `terminated` |
| Catégorie de statut | `failed` | `failed` |
| Catégorie d’échec | `cancelled` | `terminated` |
| Le code de workflow s’exécute d’abord | Non | Non |
| Activités et temporisateurs ouverts | Annulés | Annulés |
| Historique | `CancelRequested`, puis `WorkflowCancelled` | `TerminateRequested`, puis `WorkflowTerminated` |
| Le parent voit | `ChildRunCancelled` | `ChildRunTerminated` |

L’historique d’une exécution annulée ressemble à ceci :

```text
WorkflowStarted
... workflow progress ...
CancelRequested       reason, when supplied
ActivityCancelled     one per open activity
TimerCancelled        one per pending timer
WorkflowCancelled     failure_id, failure_category, closed_reason, reason
```

Waterline propose l’annulation et l’arrêt forcé sur la page de détail d’une
exécution et affiche chaque commande avec sa raison et son résultat. Lire le
résultat d’une exécution annulée ou arrêtée de force lève l’erreur
d’annulation ou d’arrêt forcé du SDK ; cela ne rouvre pas l’exécution.

Si vous exécutez des workflows avec la bibliothèque Laravel embarquée,
consultez [Passer une application Laravel en mode service](/docs/laravel-adoption/).
