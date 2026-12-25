---
sidebar_position: 12
title: Annuler un workflow
description: Laisser un workflow en cours faire le ménage puis s’arrêter, le clore immédiatement, ou n’en annuler qu’une partie, en Go, PHP, Python, Rust et TypeScript.
tags:
  - cancellation
  - cleanup
  - cancellation-scopes
keywords:
  - annuler un workflow
  - arrêter de force un workflow
  - portée d’annulation
  - nettoyage
---

import Tabs from '@theme/Tabs';
import TabItem from '@theme/TabItem';

# Annuler un workflow {#cancel-and-terminate}

| Vous voulez | Utilisez | Le code du workflow |
| --- | --- | --- |
| Le laisser défaire ce qu’il a fait, puis s’arrêter | [Annuler](#cancel) | Reçoit une erreur et peut faire un nettoyage |
| L’arrêter maintenant | [Arrêter de force](#terminate) | Ne s’exécute plus |
| Arrêter une partie et continuer | [Une portée d’annulation](#cancellation-scopes) | Continue après la portée |

Dans tous ces cas, une activité déjà en cours l’apprend à son prochain
[heartbeat](./heartbeats.md). Ce qu’elle a fait dans un autre système reste
fait.

## Annuler {#cancel}

| | Annuler un workflow |
| --- | --- |
| Go | `handle.Cancel(ctx, client.CancelOptions{Reason: "...", CleanupTimeout: 5 * time.Minute})` |
| PHP | `$client->workflowHandle($id)->cancel('...', 300)` |
| Python | `await client.get_workflow_handle(id).cancel(reason="...", cleanup_timeout_seconds=300)` |
| Rust | `handle.cancel(CancelOptions::new().reason("...").cleanup_timeout(Duration::from_secs(300))).await?` |
| TypeScript | `await client.handle(id).cancel('...', { cleanupTimeoutSeconds: 300 })` |
| CLI | `dw workflow:cancel <workflow-id> --reason=... --cleanup-timeout=300` |

Waterline a un bouton pour cela. La raison et la limite de temps sont
facultatives. Donnez une raison : elle est affichée dans l’historique.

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
Jusque-là, il reste ouvert : `cancel` rend donc en général la main avant la fin du
workflow.

### Ce que le nettoyage peut faire {#cleanup-steps}

- **Après une [portée d’annulation](#cancellation-scopes), il lui faut un bouclier.** Si le
  workflow est annulé pendant qu’il attend dans une portée, l’étape qui suit la portée
  reçoit l’annulation une seconde fois. Sans bouclier, c’est la première étape de votre
  nettoyage, et elle ne démarre jamais. [Voir comment l’écrire](#cleanup-around-scope).
- **Il a une limite de temps,** 10 minutes si vous n’en fixez pas d’autre, une
  heure au plus. Une fois ce temps écoulé, le Server met fin à tout ce qui est encore
  ouvert dans le workflow et le clôt en `cancelled`, avec la raison `cleanup_timed_out`.
  Annuler une seconde fois ne le prolonge pas. Un workflow enfant démarré par le nettoyage
  suit sa [politique de clôture du parent](./child-workflows.md#parent-close-policy)
  et, par défaut, continue.
- **Il peut utiliser toutes les étapes** qu’un workflow peut utiliser autrement, sauf
  continue-as-new. Celui-ci termine le workflow en `cancelled`, et aucune nouvelle
  exécution ne démarre. Après une [portée d’annulation](#cancellation-scopes), n’utilisez pas
  continue-as-new dans le bouclier : une nouvelle exécution démarre et reçoit de nouveau
  l’annulation.
- **S’il échoue,** le workflow se termine quand même en `cancelled`, avec la raison
  `cleanup_failed`. L’erreur figure dans son dernier événement, dans Waterline et dans la
  réponse de l’API. Vous voyez ainsi, par exemple, qu’un remboursement a été refusé.

Une [saga](./sagas.md) exécute d’elle-même ses étapes de compensation de cette
façon.
En Go, appelez `Compensate` dans une portée protégée si le workflow utilise une portée
d’annulation.

### Quand il n’y a pas de nettoyage {#nothing-to-clean-up}

- **Aucun worker ne tourne.** Le workflow reste ouvert jusqu’à la fin de la limite de
  temps. Sa page dans Waterline et la réponse de `dw workflow:cancel` indiquent
  jusqu’à quand. [Arrêtez-le de force](#terminate) si vous ne voulez pas attendre.
- **Aucun worker n’a encore pris le workflow,** ou c’est une activité démarrée seule.
  Il n’y a alors rien à nettoyer, et il se clôt immédiatement.
- **Le workflow a plus de 10 000 événements d’historique.** Il ne peut plus faire
  d’étape : il se clôt donc immédiatement, sans nettoyage. Consultez
  [Budget d’historique](./continue-as-new.md#history-budget).

### Ce qui arrive à une activité en cours {#activity-policies}

Chaque activité a une politique d’annulation dans ses options :

- **`try_cancel` (par défaut):** L’activité est priée de s’arrêter. Le workflow commence son nettoyage tout de suite.
- **`wait_cancellation_completed`:** L’activité est priée de s’arrêter. Le workflow attend que l’activité se soit arrêtée, puis commence son nettoyage. Les délais d’expiration de l’activité ne mettent pas fin à cette attente : si son worker est mort, le workflow attend la fin de sa [limite de temps](#cleanup-steps) et se ferme sans nettoyage. Utilisez `try_cancel` si le nettoyage doit s’exécuter dans tous les cas.
- **`abandon`:** L’activité continue. Si elle attend encore un worker, elle démarre quand même. Le workflow commence son nettoyage tout de suite.

Un workflow enfant que le workflow attend est annulé aussi, sauf s’il a la politique
`abandon`. Consultez [Politique d’annulation](./child-workflows.md#child-cancellation-policy).
En TypeScript, `abandon` est la valeur par défaut.

## Arrêter de force {#terminate}

L’arrêt forcé clôt immédiatement le workflow, avec ses activités et temporisateurs
ouverts. Son code ne s’exécute plus du tout, ni `finally` ni étape de compensation.
Il met aussi fin à un nettoyage en cours. Le statut est `terminated`.

| | Arrêter un workflow de force |
| --- | --- |
| Go | `handle.Terminate(ctx, client.TerminationOptions{Reason: "..."})` |
| PHP | `$client->workflowHandle($id)->terminate('...')` |
| Python | `await client.get_workflow_handle(id).terminate(reason="...")` |
| Rust | `client.terminate_workflow(id, WorkflowCommandOptions::new().reason("..."))` |
| TypeScript | `await client.handle(id).terminate('...')` |
| CLI | `dw workflow:terminate <workflow-id> --reason=...` |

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
- Les workflows enfants d’une portée annulée ont 30 secondes pour leur nettoyage, sauf si vous
  leur [donnez plus de temps](#scope-time-limit).
- Annuler une portée annule aussi les portées qu’elle contient, sauf celles qui
  sont protégées.
- Un gestionnaire de mise à jour peut annuler la portée dans laquelle le
  workflow attend.

### Le temps de nettoyage d’une portée {#scope-time-limit}

Une portée annulée a un temps de nettoyage de 30 secondes. Il commence quand un worker prend
l’annulation en charge : peu importe donc combien de temps aucun worker n’a tourné. Il limite
deux choses :

- **Le nettoyage d’un workflow enfant de la portée.** Passé ce temps, le Server clôture l’enfant.
- **L’attente d’une activité avec `wait_cancellation_completed`.** Passé ce temps, le workflow
  continue, même si l’activité ne s’est pas arrêtée.

Les étapes de votre propre nettoyage peuvent durer plus longtemps. Si un enfant ou une activité a
besoin de plus de temps, indiquez-le en annulant la portée, jusqu’à une heure :

| | Annuler une portée avec cinq minutes |
| --- | --- |
| Go | `scope.Cancel(ctx, workflow.ScopeCancelOptions{Reason: reason, CleanupTimeout: 5 * time.Minute})` |
| PHP | `$scope->cancel($reason, cleanupTimeoutSeconds: 300)` |
| Python | `yield scope.cancel(reason, cleanup_timeout_seconds=300)` |
| Rust | `scope.cancel_with_cleanup_timeout(Some(reason), Duration::from_secs(300))?` |
| TypeScript | `scope.cancel(reason, { cleanupTimeoutSeconds: 300 })` |

- **En TypeScript, quittez la portée annulée dès qu’un bouclier à l’intérieur est
  terminé,** avec `return` ou `throw`. Si le code continue dans la portée,
  l’annulation n’arrive qu’après l’étape suivante, même si vous lui avez donné plus
  de temps.
- **Si le workflow reste arrêté après `CancellationScopeRequested`** et que son historique n’a
  pas de `CancellationScopeDelivered` pour la même portée, aucun worker n’a encore pris
  l’annulation en charge.

### Quand tout le workflow est annulé à l’intérieur d’une portée {#cleanup-around-scope}

Deux erreurs arrivent alors : l’une à l’étape dans la portée, l’autre à l’étape
qui suit la portée. **Un nettoyage après la portée a donc besoin d’un bouclier.** Sans lui, la
seconde erreur arrête le nettoyage avant qu’il ne commence, et le workflow indique quand même
que son nettoyage est `completed`. Avec un bouclier, le nettoyage s’exécute :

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
		shield := workflow.CancellationScopeOptions{Shielded: true}
		cleanupErr := workflow.WithCancellationScope(ctx, shield, func(ctx workflow.Context, _ *workflow.CancellationScope) error {
			_, err := workflow.CallActivity(ctx, ReleaseStock, order)
			return err
		})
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

Dans un bouclier à l’intérieur d’une portée, démarrez les étapes avec `ctx`, et non avec la
portée. Une étape de la portée est annulée avec elle, même dans un bouclier.

</TabItem>
</Tabs>

En Go, le bouclier est une seconde portée avec `Shielded: true`.

### Si un bouclier est déjà ouvert {#open-shield}

Si le workflow est annulé pendant qu’il est dans un bouclier, par exemple pendant qu’il défait ses
étapes après un échec, les étapes du bouclier se terminent d’abord. Une étape du bouclier qu’aucun
worker n’a encore démarrée :

- **En Go,** peut démarrer à tout moment.
- **En PHP, Python, Rust et TypeScript,** attend que le workflow ait répondu à l’annulation. Cela
  prend environ deux secondes, ou jusqu’à ce qu’un worker soit libre pour le faire.

Si une étape doit y démarrer tout de suite, placez-la dans une portée protégée :

| | Une portée protégée |
| --- | --- |
| PHP | `$context->cancellationScope($body, shieldParent: true)` |
| Python | `yield from ctx.cancellation_scope(body, shield_parent=True)` |
| Rust | `ctx.cancellation_scope(true, body).await` |
| TypeScript | `ctx.cancellationScope(body, { shieldParent: true })` |

## Examiner un workflow annulé {#status-and-history}

`dw debug workflow <workflow-id>` et Waterline montrent ce qui a été annulé,
quelles activités l’ont confirmé et comment le nettoyage s’est terminé. Dans
l’historique, cherchez `CooperativeCancellationRequested` et
`CooperativeCancellationDelivered`. Si le second manque, le nettoyage ne s’est
jamais exécuté.

**Une annulation peut arriver trop tard.** Si le workflow se termine ou échoue avant d’avoir reçu
l’annulation, c’est sa propre fin qui compte : l’exécution est `completed` avec son résultat, ou
`failed`. `dw workflow:describe <workflow-id>` indique alors quand l’annulation a été demandée, et
pourquoi.
