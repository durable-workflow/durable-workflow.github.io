---
sidebar_position: 9
title: Workflows enfants
description: Démarrer un workflow enfant depuis le code de workflow et attendre son résultat, avec les règles du Durable Workflow Server pour l’identité des enfants, les politiques de clôture du parent et d’annulation, et les SDK Go, PHP, Python, Rust et TypeScript.
tags:
  - child-workflows
  - workflows
  - composition
keywords:
  - workflow enfant
  - politique de clôture du parent
  - politique d’annulation des enfants
  - composition de workflows
---

import Tabs from '@theme/Tabs';
import TabItem from '@theme/TabItem';

# Workflows enfants {#child-workflows}

Un workflow enfant est une exécution de workflow qu’un autre workflow démarre
depuis son propre code. L’enfant possède son propre identifiant de workflow,
son identifiant d’exécution, son historique et sa politique de relance, et il
peut s’exécuter sur une autre file de tâches et dans un autre langage. Le
parent attend le résultat de l’enfant comme il attend une activité, et le
Server conserve le lien entre les deux exécutions.

Utilisez un workflow enfant pour découper un long processus en parties dotées
de leur propre historique, pour exécuter une étape dans un worker écrit dans
un autre langage, ou pour répartir (fan-out) un travail trop volumineux pour
un seul historique.

## Ce que le Server enregistre {#what-the-server-records}

Le code de workflow démarre un enfant avec une commande
`start_child_workflow`. Elle nomme le `workflow_type` de l’enfant et transporte
ses `arguments`, et elle peut ajouter un `workflow_id`, une `queue`, une
`parent_close_policy`, une `cancellation_policy`, une `retry_policy`, un
`execution_timeout_seconds` et un `run_timeout_seconds`. Quand il accepte la
commande, le Server :

- crée l’instance de workflow de l’enfant et sa première exécution dans le
  namespace du parent, sur la file nommée ou, à défaut, sur la file du parent.
  L’enfant d’une exécution épinglée à un build de worker conserve cet
  épinglage ;
- copie le memo et les attributs de recherche actuels du parent dans l’enfant
  (voir [plus bas](#child-metadata-inheritance)) ;
- enregistre `ChildWorkflowScheduled` et `ChildRunStarted` dans l’historique
  du parent, avec un identifiant d’appel enfant qui reste le même pour cet
  appel, même si l’enfant est relancé ou continue sous une nouvelle exécution ;
- enregistre le `WorkflowStarted` de l’enfant, qui nomme l’exécution parente,
  et donne à l’enfant sa première tâche de workflow.

Quand l’exécution enfant se clôture, le Server enregistre `ChildRunCompleted`,
`ChildRunFailed`, `ChildRunCancelled` ou `ChildRunTerminated` dans
l’historique du parent et donne une tâche de workflow au parent, de sorte que
l’attente du parent sur l’enfant prend fin. Si l’enfant continue sous une
nouvelle exécution, le parent le suit jusqu’à sa dernière exécution. Une
exécution enfant en échec est redémarrée selon sa `retry_policy`, avec le même
appel enfant, jusqu’à épuisement de ses tentatives ou jusqu’à un échec non
relançable. `execution_timeout_seconds` plafonne l’exécution enfant entière, à
travers les relances et les exécutions issues d’un continue-as-new, et
`run_timeout_seconds` plafonne chaque exécution ; le délai d’exécution ne peut
pas dépasser le délai global. Les délais d’expiration maximaux de workflow d’un
namespace s’appliquent aussi aux enfants.

Le Server refuse la complétion entière de la tâche de workflow, et n’en
enregistre rien, quand :

- le `workflow_id` demandé n’est pas une chaîne compatible avec les URL d’au
  plus 128 caractères, ou qu’un autre workflow du namespace l’utilise déjà
  (`409 child_workflow_id_unavailable`). Sans `workflow_id`, le Server en
  attribue un ;
- une politique, un délai d’expiration ou un délai entre relances est
  invalide ;
- l’exécution atteint déjà sa limite d’enfants en attente, 1 000 par défaut
  (voir [Limites structurelles](../constraints/structural-limits.md#pending-activities-children-and-timers)) ;
- l’exécution effectue son nettoyage après une demande d’annulation, période
  pendant laquelle seules les commandes de nettoyage sont acceptées
  (`422 cancellation_cleanup_command_not_available` ; voir
  [Annuler et arrêter de force](./cancel-and-terminate.md#request-cancellation)).

Le Server enregistre un identifiant explicite sous `requested_child_id` dans
l’événement `ChildWorkflowScheduled`. Les SDK Python et Rust le comparent à
l’identifiant du code lors du replay : ajouter, retirer ou modifier
l’identifiant d’un enfant que l’historique enregistre déjà échoue donc avec
`child_workflow_id_changed`. Protégez un tel changement par une
[vérification de version](./versioning.md).

### Frontière du namespace {#namespace-boundary}

Un enfant s’exécute toujours dans le namespace de son parent. Choisir un autre
type de workflow, un autre langage ou une autre file de tâches n’y change rien.
Pour un appel durable à une opération publiée dans un autre namespace du même
cluster, utilisez une [opération de service](../polyglot/service-operations.md).

## Démarrer un workflow enfant {#start-a-child-workflow}

Chaque exemple démarre un enfant `shipping.parcel` sur la file de tâches
`shipping`, l’arrête de force si le parent se clôture en premier, et renvoie le
résultat de l’enfant.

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

var ShipParcel = dw.Workflow[Order, string]("shipping.parcel")

func fulfilOrder(ctx workflow.Context, order Order) (string, error) {
	return workflow.CallChildWorkflowWithOptions(ctx, ShipParcel, order, workflow.ChildWorkflowOptions{
		WorkflowID:        "parcel-" + order.ID,
		TaskQueue:         "shipping",
		ParentClosePolicy: workflow.ParentCloseTerminate,
	})
}
```

`workflow.ChildWorkflowOptions` accepte aussi `CancellationPolicy`,
`RetryPolicy` (un `*workflow.ChildWorkflowRetryPolicy`), `ExecutionTimeout`,
`RunTimeout` et `TimeoutCleanup`. Sans `WorkflowID`, le Server attribue
l’identifiant de l’enfant, et sans `TaskQueue` l’enfant s’exécute sur la file du
parent. L’appel renvoie une erreur pour un identifiant invalide avant tout
envoi, et un Server qui n’annonce pas `child_workflow_explicit_id` fait échouer
la tâche de workflow avec `child_workflow_explicit_id_unavailable`.
`workflow.CallChildWorkflow` démarre un enfant avec les options par défaut.
Consultez [les options de workflow
enfant](https://go.durable-workflow.com/sdk/workflow/#ChildWorkflowOptions) dans
la documentation Go.

</TabItem>
<TabItem value="php" label="PHP">

```php
<?php

use DurableWorkflow\Attribute\Workflow;
use DurableWorkflow\Worker\ParentClosePolicy;
use DurableWorkflow\Worker\WorkflowContext;

final class FulfilOrderWorkflow
{
    #[Workflow('orders.fulfil')]
    public function run(WorkflowContext $context, string $orderId): string
    {
        return $context->childWorkflow('shipping.parcel', [$orderId], [
            'workflow_id' => "parcel-{$orderId}",
            'queue' => 'shipping',
            'parent_close_policy' => ParentClosePolicy::Terminate,
        ]);
    }
}
```

Les options acceptent aussi `cancellation_policy`, `retry_policy`,
`execution_timeout_seconds` et `run_timeout_seconds`.
`$context->startChildWorkflow()` accepte les mêmes options et renvoie un
`ChildWorkflowHandle` dès que le démarrage est validé : le parent peut ainsi
envoyer un signal à l’enfant ou effectuer d’autres travaux avant d’appeler
`$handle->await()`.

</TabItem>
<TabItem value="python" label="Python">

```python
from durable_workflow import workflow


@workflow.defn(name="orders.fulfil")
class FulfilOrder:
    def run(self, ctx, order_id):
        return (yield ctx.start_child_workflow(
            "shipping.parcel",
            [order_id],
            workflow_id=f"parcel-{order_id}",
            task_queue="shipping",
            parent_close_policy="terminate",
        ))
```

`start_child_workflow` accepte aussi `cancellation_policy`, `retry_policy`
(une `ChildWorkflowRetryPolicy`), `execution_timeout_seconds`,
`run_timeout_seconds` et `result_type`. Sans `workflow_id`, le Server
attribue l’identifiant de l’enfant. Un identifiant invalide lève `ValueError`
avant tout envoi, et un Server qui n’annonce pas `child_workflow_explicit_id`
fait échouer la tâche de workflow avec `child_workflow_explicit_id_unavailable`.

</TabItem>
<TabItem value="rust" label="Rust">

```rust
use durable_workflow::{json, ChildWorkflowOptions, ParentClosePolicy, Worker};

pub fn register(worker: &mut Worker) {
    worker.register_workflow("orders.fulfil", |ctx, input| async move {
        let order_id = input[0].as_str().unwrap_or_default().to_string();
        let parcel = ctx
            .start_child_workflow(
                "shipping.parcel",
                ChildWorkflowOptions::new("shipping")
                    .workflow_id(format!("parcel-{order_id}"))
                    .parent_close_policy(ParentClosePolicy::Terminate),
                json!([order_id]),
            )
            .await?;
        Ok(parcel.result)
    });
}
```

`ChildWorkflowOptions` fixe aussi `cancellation_policy`, `retry_policy`,
`execution_timeout_seconds` et `run_timeout_seconds`. Sans `workflow_id`, le
Server attribue l’identifiant de l’enfant. Le résultat transporte les
identifiants de workflow et d’exécution de l’enfant. Un identifiant invalide
renvoie `Error::InvalidChildWorkflowOptions` avant tout envoi, et un Server
qui n’annonce pas `child_workflow_explicit_id` renvoie
`Error::ChildWorkflowExplicitIdUnavailable`, ce qui fait échouer la tâche de
workflow.

</TabItem>
<TabItem value="typescript" label="TypeScript">

```ts title="fulfil-order.ts"
import { defineWorkflow } from '@durable-workflow/sdk/workflow';

export const fulfilOrder = defineWorkflow('orders.fulfil', async (ctx, orderId: string) => {
  return await ctx.child<[string], string>('shipping.parcel', {
    args: [orderId],
    workflowId: `parcel-${orderId}`,
    taskQueue: 'shipping',
    parentClosePolicy: 'terminate',
  });
});
```

`ctx.child()` accepte une définition de workflow ou un nom sur le réseau. Les
options acceptent aussi `cancellationPolicy`, `retryPolicy`,
`executionTimeoutSeconds`, `runTimeoutSeconds` et `timeoutCleanupSeconds`.
Un enfant doté d’une `retryPolicy` exige la capacité
`child_workflow_retry_policy` du Server, et sans elle le SDK le refuse avant
d’envoyer quoi que ce soit. Consultez
[`ctx.child()`](https://typescript.durable-workflow.com/api/sdk/workflow/WorkflowContext/#child).

</TabItem>
</Tabs>

### Options des enfants selon les SDK {#child-options}

| Option | Go | PHP | Python | Rust | TypeScript |
| --- | --- | --- | --- | --- | --- |
| Identifiant de workflow enfant | `WorkflowID` | `workflow_id` | `workflow_id` | `.workflow_id()` | `workflowId` |
| File de tâches | `TaskQueue` | `queue` | `task_queue` | `ChildWorkflowOptions::new(queue)` | `taskQueue` |
| Politique de clôture du parent | `ParentClosePolicy` | `parent_close_policy` | `parent_close_policy` | `.parent_close_policy()` | `parentClosePolicy` |
| Politique d’annulation | `CancellationPolicy` | `cancellation_policy` | `cancellation_policy` | `.cancellation_policy()` | `cancellationPolicy` |
| Politique de relance | `RetryPolicy` | `retry_policy` | `retry_policy` | `.retry_policy()` | `retryPolicy` |
| Délais d’expiration global et d’exécution | `ExecutionTimeout`, `RunTimeout` | `execution_timeout_seconds`, `run_timeout_seconds` | `execution_timeout_seconds`, `run_timeout_seconds` | `.execution_timeout_seconds()`, `.run_timeout_seconds()` | `executionTimeoutSeconds`, `runTimeoutSeconds` |

Les durées Go sont des valeurs `time.Duration` en secondes entières.

### Quand l’enfant échoue {#child-failures}

Un enfant qui échoue, est annulé ou est arrêté de force fait lever une erreur
à l’attente du parent ; le parent peut l’intercepter et la traiter comme un
échec d’activité :

| SDK | Erreur |
| --- | --- |
| Go | `*dw.ChildWorkflowError` |
| PHP | `DurableWorkflow\Exception\ChildWorkflowFailed` |
| Python | `ChildWorkflowFailed`, avec les sous-classes `ChildWorkflowCancelled` et `ChildWorkflowTerminated` |
| Rust | `Error::ChildWorkflowFailed` |
| TypeScript | `ChildWorkflowFailure` |

L’erreur transporte le type et le message d’échec de l’enfant : un parent peut
donc distinguer une `ApplicationFailure` levée par un enfant écrit dans un
autre langage d’une annulation.

## Attributs de recherche et memo {#child-metadata-inheritance}

Une nouvelle exécution enfant démarre avec des copies des attributs de
recherche et du memo actuels de son parent. Il s’agit d’un instantané pris au
démarrage de l’enfant, pas d’un lien actif :

- l’enfant peut mettre à jour (upsert) les clés copiées ou ajouter les
  siennes, et les valeurs du parent ne changent pas ;
- les mises à jour ultérieures dans le parent n’atteignent pas l’enfant ;
- un attribut de recherche copié que l’enfant ne met jamais à jour reste
  marqué comme hérité du parent.

Un filtre sur une valeur copiée, comme `customer=customer-42`, correspond donc
à la fois au parent et à l’enfant tant que tous deux conservent cette valeur ;
consultez les [filtres de liste parent/enfant](./search-attributes.md#parent-child-list-filters).

## Politique de clôture du parent {#parent-close-policy}

La politique de clôture du parent d’un enfant décide de ce qui arrive à
l’enfant quand son exécution parente se clôture alors que l’enfant est encore
ouvert. La politique est fixée par appel enfant et enregistrée avec lui.

| Politique | Ce qui arrive à un enfant ouvert |
| --- | --- |
| `abandon` | Rien. L’enfant continue de s’exécuter de manière indépendante. C’est la valeur par défaut. |
| `request_cancellation` | L’enfant reçoit une demande d’annulation coopérative et peut effectuer un nettoyage. La demande reprend la propre demande d’annulation du parent, avec son identifiant racine et son échéance de nettoyage, si le parent a été annulé de cette façon. Sinon, le Server enregistre `ParentCloseCancellationRequested` dans le parent et accorde à l’enfant 600 secondes à partir de la clôture du parent. |
| `request_cancel` | L’enfant est annulé immédiatement et se clôture comme `cancelled`. Son code de workflow n’effectue pas de nettoyage. |
| `terminate` | L’enfant est arrêté de force immédiatement. |

Le Server applique la politique chaque fois que l’exécution parente se
clôture : quand elle se termine, échoue, expire, est annulée ou est arrêtée de
force. Un enfant déjà clôturé est ignoré. Pour chaque enfant sur lequel il
agit, le Server enregistre `ParentClosePolicyApplied` dans l’historique du
parent, ou `ParentClosePolicyFailed` si l’enfant a refusé la commande. Un
échec d’application ne change pas la façon dont le parent s’est clôturé.

`request_cancellation` exige, pour l’enfant, des workers qui prennent en charge
l’annulation coopérative ; consultez [Annuler un
workflow](./cancel-and-terminate.md). Utilisez `abandon` pour un enfant dont le
travail doit aboutir quoi qu’il arrive au parent, comme une notification, et
`request_cancellation` ou `terminate` pour un enfant qui n’est utile qu’à son
parent.

### Continue-as-new et enfants ouverts {#continue-as-new-and-open-children}

Continuer sous une nouvelle exécution ne clôture pas le workflow : cela
n’applique donc pas les politiques de clôture du parent. À la place, une
exécution qui continue sous une nouvelle exécution alors que des enfants
qu’elle supervise sont encore ouverts les transmet à la nouvelle exécution,
dans la même transaction :

- chaque enfant conserve son lien, son appel enfant, ses échéances et sa
  politique de clôture du parent ;
- quand la dernière exécution de la chaîne se clôture, elle applique la
  politique de chaque enfant et enregistre `ParentClosePolicyApplied` ou
  `ParentClosePolicyFailed` dans son propre historique. Rien n’est ajouté aux
  exécutions antérieures, déjà clôturées ;
- un enfant transmis qui échoue est toujours relancé selon sa politique de
  relance enregistrée tant qu’une exécution de la chaîne le supervise ;
- la nouvelle exécution n’a aucun handle sur ces enfants, et leurs résultats
  ne lui parviennent pas. Passez tout ce dont l’exécution suivante a besoin
  dans ses arguments de continue-as-new.

Consultez [Continuer dans une nouvelle exécution](./continue-as-new.md#message-streams-and-children).

## Politique d’annulation {#child-cancellation-policy}

La politique d’annulation d’un enfant décide de ce qui arrive à l’enfant quand
le parent est annulé de manière coopérative, ou quand une portée d’annulation
qui contient l’enfant est annulée, pendant que le parent attend l’enfant :

| Politique | Ce qui se passe |
| --- | --- |
| `abandon` | L’enfant continue de s’exécuter, et l’attente du parent renvoie immédiatement l’annulation. C’est la valeur par défaut. |
| `try_cancel` | Le Server demande à l’enfant de s’annuler, sous la même demande racine et la même échéance de nettoyage, et l’attente du parent renvoie immédiatement l’annulation. |
| `wait_cancellation_completed` | Le Server demande à l’enfant de s’annuler et ne remet l’annulation au parent qu’une fois l’enfant clôturé. |

Les politiques autres que `abandon`, ainsi que la politique de clôture du
parent `request_cancellation`, exigent des workers qui ont négocié l’annulation
coopérative. Consultez [Annuler un workflow](./cancel-and-terminate.md) et [les
portées d’annulation](./cancel-and-terminate.md#cancellation-scopes).

## Exécuter des enfants en parallèle {#parallel-children}

Chaque SDK peut démarrer plusieurs enfants, ou des enfants et des activités,
comme un seul groupe parallèle et les attendre tous, ou mettre un enfant en
concurrence avec un temporisateur, un signal ou une condition. Consultez
[Concurrence](./concurrency.md).

### Coût d’une large répartition {#fan-out-cost}

Chaque clôture d’enfant est enregistrée dans l’historique du parent et réveille
le parent avec une tâche de workflow, et le Server applique les clôtures des
enfants d’un même parent à l’exécution parente une par une. Une répartition sur
des centaines d’enfants oblige donc le parent à rejouer un long historique et
à exécuter de nombreuses tâches de workflow courtes, et elle approche la
limite par défaut de 1 000 enfants en attente. Pour des répartitions de cette
taille, découpez le travail :

- **Lots :** démarrez un groupe d’enfants, attendez le groupe, puis démarrez
  le groupe suivant.
- **Un arbre :** laissez chaque enfant démarrer ses propres enfants, afin
  qu’aucun parent ne supervise plus de quelques centaines d’enfants à la fois.
