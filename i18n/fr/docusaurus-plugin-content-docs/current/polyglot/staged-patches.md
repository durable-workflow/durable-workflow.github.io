---
sidebar_position: 6
title: Correctifs échelonnés
description: Déployer un correctif de workflow sur tous les workers avant qu’une exécution ne prenne la nouvelle branche, puis l’activer, le déprécier et le supprimer.
tags: [Go, PHP, Python, Rust, TypeScript, versioning, rollouts, operations]
keywords: [correctifs échelonnés, staged patches, déploiement progressif, patched, déprécier un correctif, gestion des versions des workflows, activer un correctif]
---

import Tabs from '@theme/Tabs';
import TabItem from '@theme/TabItem';

# Correctifs échelonnés {#staged-patches}

Un correctif échelonné permet à un déploiement de comprendre une modification de
workflow avant qu’une exécution ne l’adopte. Vous livrez du code qui contient les
deux branches, attendez que chaque worker de la file de tâches puisse relire la
nouvelle branche, puis l’activez par une seule action d’opérateur.

Cette page couvre le mode service : un Native Server avec des workers Go, PHP,
Python, Rust ou TypeScript. Pour les identifiants de changement, les marqueurs
et la vérification de l’utilisation des versions, consultez
[Gestion des versions](../features/versioning.md).

## Pourquoi échelonner un correctif {#why-stage}

Pendant un déploiement progressif, anciens et nouveaux workers interrogent la
même file de tâches. Avec un appel `patched()` ordinaire, le premier nouveau
worker qui atteint le point de changement enregistre la nouvelle branche. Si un
ancien worker prend la tâche suivante de cette exécution, il ne peut pas relire
une branche qu’il ne possède pas : la tâche échoue alors avec une erreur de
relecture. Un retour arrière pose le même problème en sens inverse.

Un correctif échelonné supprime cette fenêtre :

- La nouvelle branche n’est choisie qu’une fois que chaque worker de workflow
  actif de la file déclare prendre en charge la modification.
- L’activation est une étape d’opérateur explicite et auditée, distincte du
  déploiement.
- Un worker qui ne peut pas relire un correctif enregistré libère la tâche au
  profit d’un worker compatible. L’exécution reste ouverte ; elle n’est pas
  envoyée en réparation de relecture.

## Prérequis {#requirements}

- Un Native Server avec `DW_WORKFLOW_TURN_ENROLLMENT=true` sur chaque nœud de
  service. La prise en charge est apparue dans Server 3.37.0. Mettez à niveau le
  schéma et chaque nœud de service avant d’activer l’enrôlement ; consultez les
  notes du Server sur les
  [correctifs de workflow échelonnés](https://github.com/durable-workflow/server/blob/3.53.0/docs/native-crate.md#staged-workflow-patches).
- Des workers qui négocient le protocole de worker 1.24 et déclarent les
  identifiants de correctif qu’ils prennent en charge. La prise en charge est
  apparue dans le SDK Go v0.3.0, le SDK PHP 3.47.0, le SDK Python 2.40.0, le
  SDK Rust 5.8.0 et le SDK TypeScript 0.4.0. Les exemples de cette page
  utilisent le SDK Go v1.0.0, le SDK PHP 3.52.0, le SDK Python 2.44, le SDK Rust
  5.12.1 et le SDK TypeScript 0.4.0.
- Un jeton `operator` ou `admin` pour les requêtes de préparation et
  d’activation.

Seules les exécutions qui utilisent les tours de workflow logiques peuvent
adopter un correctif échelonné. Une nouvelle exécution est enrôlée lorsque
l’enrôlement est activé, qu’au moins un worker de workflow actif sert la file et
que chaque worker de workflow actif de cette file prend en charge les tours de
workflow. Une exécution qui démarre sur une file vide ou mixte conserve l’ancien
format d’historique pendant toute sa durée de vie, et un correctif échelonné y
prend toujours l’ancienne branche.

## Déclarer et brancher {#declare-and-branch}

Un identifiant de changement devient un correctif échelonné lorsque le worker
l’inclut dans ses identifiants de correctif pris en charge. Conservez les deux
branches dans le workflow et appelez `patched()` avec le même identifiant.
Utilisez la forme booléenne `patched()`, pas `getVersion()`, car un correctif
échelonné utilise toujours la plage `-1` à `1`.

<Tabs groupId="sdk-language">
<TabItem value="go" label="Go" default>

```go
package orders

import (
	dw "go.durable-workflow.com/sdk"
	"go.durable-workflow.com/sdk/worker"
	"go.durable-workflow.com/sdk/workflow"
)

const PricingPatch = "pricing-v2"

type Order struct {
	ID string
}

var (
	ProcessOrder = dw.Workflow[Order, string]("orders.process")
	PriceV1      = dw.Activity[Order, string]("orders.price-v1")
	PriceV2      = dw.Activity[Order, string]("orders.price-v2")
)

func processOrder(ctx workflow.Context, order Order) (string, error) {
	if workflow.Patched(ctx, PricingPatch) {
		return workflow.CallActivity(ctx, PriceV2, order)
	}
	return workflow.CallActivity(ctx, PriceV1, order)
}

func NewWorker(endpoint, token string) (*worker.Worker, error) {
	var registry worker.Registry
	if err := worker.RegisterWorkflow(&registry, ProcessOrder, processOrder); err != nil {
		return nil, err
	}
	return worker.New(&registry, worker.Config{
		Endpoint:          endpoint,
		Token:             token,
		TaskQueue:         "orders",
		SupportedPatchIDs: []string{PricingPatch},
	}), nil
}
```

</TabItem>
<TabItem value="php" label="PHP">

```php
<?php

use DurableWorkflow\Attribute\Workflow;
use DurableWorkflow\Client;
use DurableWorkflow\Worker;
use DurableWorkflow\Worker\WorkflowContext;

final class OrderWorkflow
{
    public const PRICING_PATCH = 'pricing-v2';

    #[Workflow('orders.process')]
    public function run(WorkflowContext $context, string $orderId): string
    {
        if ($context->patched(self::PRICING_PATCH)) {
            return $context->activity('orders.price-v2', [$orderId]);
        }

        return $context->activity('orders.price-v1', [$orderId]);
    }
}

$client = new Client(
    baseUri: getenv('DURABLE_WORKFLOW_SERVER_URL'),
    token: getenv('DURABLE_WORKFLOW_AUTH_TOKEN'),
);

Worker::create($client, 'orders', supportedPatchIds: [OrderWorkflow::PRICING_PATCH])
    ->register(OrderWorkflow::class)
    ->run();
```

</TabItem>
<TabItem value="python" label="Python">

```python
import asyncio
import os

from durable_workflow import Client, Worker, workflow

PRICING_PATCH = "pricing-v2"


@workflow.defn(name="orders.process")
class OrderWorkflow:
    def run(self, ctx, order_id):
        if (yield ctx.patched(PRICING_PATCH)):
            return (yield ctx.schedule_activity("orders.price-v2", [order_id]))
        return (yield ctx.schedule_activity("orders.price-v1", [order_id]))


async def main():
    async with Client(
        os.environ["DURABLE_WORKFLOW_SERVER_URL"],
        token=os.environ["DURABLE_WORKFLOW_AUTH_TOKEN"],
    ) as client:
        worker = Worker(
            client,
            task_queue="orders",
            workflows=[OrderWorkflow],
            supported_patch_ids=[PRICING_PATCH],
        )
        await worker.run()


asyncio.run(main())
```

</TabItem>
<TabItem value="rust" label="Rust">

```rust
use durable_workflow::{Client, Worker};

const PRICING_PATCH: &str = "pricing-v2";

#[tokio::main]
async fn main() -> Result<(), Box<dyn std::error::Error>> {
    let client = Client::builder(std::env::var("DURABLE_WORKFLOW_SERVER_URL")?)
        .token(std::env::var("DURABLE_WORKFLOW_AUTH_TOKEN").ok())
        .build()?;
    let mut worker = Worker::new(client, "orders").supported_patch_ids(&[PRICING_PATCH])?;
    worker.register_workflow("orders.process", |ctx, input| async move {
        if ctx.patched(PRICING_PATCH)? {
            ctx.activity("orders.price-v2", input).await
        } else {
            ctx.activity("orders.price-v1", input).await
        }
    });
    worker.run().await?;
    Ok(())
}
```

</TabItem>
<TabItem value="typescript" label="TypeScript">

```ts title="staged.ts"
import { Worker } from '@durable-workflow/sdk/worker';
import { defineActivity, defineWorkflow } from '@durable-workflow/sdk/workflow';

const PRICING_PATCH = 'pricing-v2';
const priceV1 = defineActivity<[orderId: string], string>('orders.price-v1');
const priceV2 = defineActivity<[orderId: string], string>('orders.price-v2');

const processOrder = defineWorkflow('orders.process', async (ctx, orderId: string) => {
  if (await ctx.patched(PRICING_PATCH)) {
    return ctx.activity(priceV2, orderId);
  }
  return ctx.activity(priceV1, orderId);
});

const worker = new Worker({
  endpoint: process.env.DURABLE_WORKFLOW_SERVER_URL ?? 'http://localhost:8080',
  token: process.env.DURABLE_WORKFLOW_AUTH_TOKEN,
  taskQueue: 'orders',
  workflows: [processOrder],
  supportedPatchIds: [PRICING_PATCH],
});

await worker.run();
```

</TabItem>
</Tabs>

Les identifiants de changement sont comparés à l’identique. Ils ne peuvent pas
être vides, ni commencer ou se terminer par un espace blanc ou un caractère NUL.
Une liste vide (`[]string{}` en Go) fait adhérer un worker aux tours de workflow
avant qu’il ne prenne en charge le moindre correctif. Omettre l’option conserve
l’inscription ordinaire. Sur un Server qui ne négocie pas les correctifs
échelonnés, comme Native avant 3.37.0, un correctif déclaré prend l’ancienne
branche et n’enregistre rien. Les versions du SDK PHP antérieures à 3.52.1
reviennent à la place au `patched()` ordinaire ; ne comptez donc pas sur un
correctif déclaré avec elles.

## Cycle de vie {#lifecycle}

| Étape | Ce que vous faites | État de la file | Une exécution qui atteint le point de changement pour la première fois |
| --- | --- | --- | --- |
| 1. Préparer | Inscrire l’identifiant de changement sur la file. | `unready` | Prend l’ancienne branche et n’enregistre rien. |
| 2. Déployer | Déployer des workers qui déclarent l’identifiant. Remplacer ou arrêter les autres. | `unready` tant qu’un worker actif n’a pas l’identifiant, puis `inactive` | `unready` : comme ci-dessus. `inactive` : enregistre la version `-1` et prend l’ancienne branche. |
| 3. Activer | Activer la modification sur la file. | `active` | Enregistre la version `1` et prend la nouvelle branche. |
| 4. Déprécier | Remplacer `patched()` par `deprecatePatch()` et supprimer l’ancienne branche. | `active` | Enregistre la version `1`. |
| 5. Supprimer | Supprimer l’appel et la déclaration lorsqu’aucun historique n’en a plus besoin. | | Le point de changement n’existe plus. |

À chaque étape, une exécution qui a déjà pris une décision la conserve :

- Un marqueur enregistré détermine la branche à chaque relecture, quel que soit
  l’état actuel de la file. Une exécution qui a enregistré `-1` reste sur
  l’ancienne branche après l’activation.
- Une exécution dont l’historique validé a franchi le point de changement sans
  marqueur a pris l’ancienne branche. La relecture l’y maintient, y compris après
  l’activation et lorsque l’exécution atteint de nouveau le même identifiant de
  changement.
- Une exécution prend une seule décision par identifiant de changement. Les
  appels `patched()` ultérieurs avec le même identifiant renvoient la première
  réponse.
- L’état de la file est figé au moment où un worker prend la tâche. Une tâche
  prise juste avant l’activation décide encore comme `inactive` ; la prise
  suivante voit `active`.

### 1. Préparer la modification {#stage}

La préparation inscrit l’identifiant de changement pour un espace de noms et une
file de tâches. Rien ne change encore pour aucune exécution.

```bash
curl -fsS -X POST "$DURABLE_WORKFLOW_SERVER_URL/api/task-queues/orders/staged-workflow-patches" \
  -H "Authorization: Bearer $DW_OPERATOR_TOKEN" \
  -H "X-Namespace: orders-prod" \
  -H "X-Durable-Workflow-Control-Plane-Version: 2" \
  -H "Content-Type: application/json" \
  -d '{"change_id": "pricing-v2"}'
```

La réponse contient un `outcome` valant `staged`, ou `already_staged` si vous
répétez la requête, ainsi que le correctif avec son `state`. La requête est
refusée avec `409 workflow_turn_enrollment_disabled` tant que l’enrôlement est
désactivé.

### 2. Déployer des workers qui le déclarent {#roll-out}

Déployez le build qui contient les deux branches et déclare l’identifiant.
Anciens et nouveaux workers peuvent fonctionner côte à côte. Tant qu’un worker de
workflow actif de la file n’a pas l’identifiant, le correctif reste `unready`, et
les nouvelles décisions prennent l’ancienne branche sans écrire de marqueur.

Surveillez l’état :

```bash
curl -fsS "$DURABLE_WORKFLOW_SERVER_URL/api/task-queues/orders/staged-workflow-patches" \
  -H "Authorization: Bearer $DW_OPERATOR_TOKEN" \
  -H "X-Namespace: orders-prod" \
  -H "X-Durable-Workflow-Control-Plane-Version: 2"
```

Chaque entrée de `patches` contient `change_id`, `state` (`unready`, `inactive`
ou `active`), l’indicateur permanent `active`, ainsi que l’auteur et la date de
la préparation et de l’activation.

Le correctif devient `inactive` lorsqu’au moins un worker de workflow actif sert
la file et que chaque worker de workflow actif déclare l’identifiant. Les workers
qui n’exécutent que des activités ne comptent pas. Un worker occupé compte
toujours. Un worker arrêté sans se désinscrire compte jusqu’à ce que son
heartbeat soit périmé. Tant que le correctif est `inactive`, une nouvelle
décision enregistre `-1`, de sorte que le choix de l’ancienne branche par cette
exécution est durable avant toute activation.

### 3. Activer {#activate}

```bash
curl -fsS -X POST "$DURABLE_WORKFLOW_SERVER_URL/api/task-queues/orders/staged-workflow-patches/activate" \
  -H "Authorization: Bearer $DW_OPERATOR_TOKEN" \
  -H "X-Namespace: orders-prod" \
  -H "X-Durable-Workflow-Control-Plane-Version: 2" \
  -H "Content-Type: application/json" \
  -d '{"change_id": "pricing-v2"}'
```

Le Server vérifie la disponibilité dans la même transaction. Il refuse avec
`409 staged_workflow_patch_unready` si aucun worker de workflow n’est actif ou si
un worker de workflow actif n’a pas l’identifiant, et avec
`404 staged_workflow_patch_not_found` pour un identifiant qui n’a pas été
préparé. Une répétition répond `already_active`.

Après l’activation, les nouvelles prises de tâches voient `active`, et une
exécution qui atteint le point de changement pour la première fois enregistre
`1` et prend la nouvelle branche. L’activation est permanente. Le Server
enregistre l’opérateur et l’heure.

### 4. Déprécier l’ancienne branche {#deprecate}

Avant de supprimer l’ancienne branche, lancez la
[vérification de l’utilisation des versions](../features/versioning.md#check-version-usage)
avec une version minimale de `1` :

```bash
dw workflow:version-usage orders.process pricing-v2 --min-version=1 --namespace=orders-prod
```

Ne poursuivez que lorsque **legacy** et **unknown** sont tous deux à zéro.
Legacy compte les exécutions ouvertes qui ont enregistré `-1`. Unknown inclut
les exécutions qui ont pris l’ancienne branche sans marqueur, ainsi que celles
qui n’ont pas encore atteint le point de changement.

Remplacez ensuite `patched()` par `deprecatePatch()` au même endroit, avec le
même identifiant, et supprimez l’ancienne branche. Conservez l’identifiant dans
les identifiants de correctif pris en charge par le worker : les workers en ont
encore besoin pour relire les exécutions qui ont enregistré un marqueur.

<Tabs groupId="sdk-language">
<TabItem value="go" label="Go">

```go
func processOrder(ctx workflow.Context, order Order) (string, error) {
	workflow.DeprecatePatch(ctx, PricingPatch)
	return workflow.CallActivity(ctx, PriceV2, order)
}
```

</TabItem>
<TabItem value="php" label="PHP">

```php
#[Workflow('orders.process')]
public function run(WorkflowContext $context, string $orderId): string
{
    $context->deprecatePatch(self::PRICING_PATCH);

    return $context->activity('orders.price-v2', [$orderId]);
}
```

</TabItem>
<TabItem value="python" label="Python">

```python
@workflow.defn(name="orders.process")
class OrderWorkflow:
    def run(self, ctx, order_id):
        yield ctx.deprecate_patch(PRICING_PATCH)
        return (yield ctx.schedule_activity("orders.price-v2", [order_id]))
```

</TabItem>
<TabItem value="rust" label="Rust">

```rust
worker.register_workflow("orders.process", |ctx, input| async move {
    ctx.deprecate_patch(PRICING_PATCH)?;
    ctx.activity("orders.price-v2", input).await
});
```

</TabItem>
<TabItem value="typescript" label="TypeScript">

```ts title="staged-deprecated.ts"
import { defineActivity, defineWorkflow } from '@durable-workflow/sdk/workflow';

const PRICING_PATCH = 'pricing-v2';
const priceV2 = defineActivity<[orderId: string], string>('orders.price-v2');

export const processOrder = defineWorkflow('orders.process', async (ctx, orderId: string) => {
  await ctx.deprecatePatch(PRICING_PATCH);
  return ctx.activity(priceV2, orderId);
});
```

</TabItem>
</Tabs>

`deprecatePatch()` conserve le point de changement dans le workflow, de sorte
que les marqueurs enregistrés correspondent toujours à un appel. Il ne renvoie
aucune décision de branchement.

### 5. Supprimer l’appel {#remove}

Ne retirez l’appel `deprecatePatch()`, et l’identifiant des identifiants de
correctif pris en charge, que lorsqu’aucune exécution ouverte ni aucun historique
que vous relisez encore ne contient de marqueur pour cet identifiant. Cela inclut
les requêtes de lecture, les tests de relecture hors ligne et les historiques
exportés. Un worker qui ne déclare pas l’identifiant libère toute tâche dont
l’historique contient un marqueur de correctif échelonné pour cet identifiant. La
plupart des workflows peuvent conserver `deprecatePatch()` indéfiniment.

Le Server conserve la modification préparée sur la file. Ne réutilisez pas
l’identifiant de changement pour une autre modification.

## Revenir en arrière {#roll-back}

Conservez la prise en charge des tours de workflow dans chaque build vers lequel
vous pourriez revenir. Les exécutions qui utilisent les tours de workflow ont
besoin d’un worker qui les prend en charge. Un build de retour arrière qui y
adhère avec une liste de correctifs vide peut prendre le travail ordinaire de la
file pendant qu’un build qui déclare le correctif traite les exécutions qui l’ont
enregistré.

**Avant l’activation.** Revenez en arrière librement. Un worker actif sans
l’identifiant fait repasser le correctif à `unready` ; les nouvelles décisions
prennent donc l’ancienne branche sans marqueur. Les exécutions qui ont enregistré
`-1` ont besoin d’un worker qui déclare l’identifiant. Un worker qui n’a pas
l’identifiant libère une telle tâche avec le motif `unsupported_workflow_patch`,
et la tâche attend qu’un worker compatible interroge la file. Gardez au moins un
worker qui déclare l’identifiant jusqu’à ce que ces exécutions se terminent.

**Après l’activation.** L’activation est irréversible. Revenir à des workers qui
n’ont pas l’identifiant fait passer le correctif à `unready` : les nouvelles
décisions reprennent l’ancienne branche, et les exécutions qui ont enregistré `1`
ou `-1` ont toujours besoin d’un worker qui déclare l’identifiant. Dès que chaque
worker actif le déclare de nouveau, les nouvelles décisions prennent la nouvelle
branche, car l’activation reste en vigueur. Conservez l’ancienne branche dans
chaque build jusqu’à la dépréciation, puisque les décisions prises à l’état
`unready` l’utilisent encore. Si la nouvelle branche elle-même est erronée,
corrigez vers l’avant avec un nouvel identifiant de changement que vous préparez
et activez de la même manière.

**Arrêter l’enrôlement de nouvelles exécutions.** Définir
`DW_WORKFLOW_TURN_ENROLLMENT=false` sur les nœuds de service empêche
l’enrôlement de nouvelles exécutions et fait refuser les requêtes de préparation
et d’activation. Les exécutions qui démarrent pendant que l’enrôlement est
désactivé utilisent l’ancien format d’historique ; elles prennent donc l’ancienne
branche. Les exécutions suivies conservent leurs décisions enregistrées et ont
toujours besoin de workers compatibles.

Une tâche libérée ne devient jamais un échec de relecture. Une véritable
incohérence d’historique, comme un code de workflow modifié, suit toujours le
chemin normal d’[échec et de réparation de relecture](../failures-and-recovery.md).

## Voir aussi {#related}

- [Gestion des versions](../features/versioning.md) : identifiants de
  changement, marqueurs et vérification de l’utilisation des versions.
- [Compatibilité et routage des workers](./worker-compatibility-routing.md)
- [Déploiement des identifiants de build des workers](./worker-build-id-rollout.md)
- [Contrat des correctifs de workflow échelonnés](https://github.com/durable-workflow/workflow/blob/main/docs/architecture/staged-workflow-patches.md)
