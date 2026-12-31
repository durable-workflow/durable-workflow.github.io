---
sidebar_position: 2
title: Requêtes de lecture
description: Lire l’état d’un workflow sur le Durable Workflow Server sans le modifier, avec des gestionnaires de requête de lecture en Go, PHP, Python, Rust et TypeScript, et les règles de routage, de délai d’expiration et de refus du Server.
tags:
  - queries
  - visibility
keywords:
  - requête de lecture de workflow
  - gestionnaire de requête de lecture
  - lire l’état d’un workflow
---

import Tabs from '@theme/Tabs';
import TabItem from '@theme/TabItem';

# Requêtes de lecture {#queries}

Une requête de lecture pose une question nommée à une exécution de workflow et
renvoie la réponse. Elle ne modifie pas l’exécution et n’ajoute rien à son
historique. Utilisez une requête de lecture pour afficher la progression d’une
exécution, comme l’étape d’une commande. Utilisez un [signal](./signals.md) ou
une [mise à jour](./updates.md) pour modifier l’exécution, et des
[attributs de recherche](./search-attributes.md) pour trouver des exécutions
par une valeur.

## Ce que le Server fait d’une requête de lecture {#what-the-server-does-with-a-query}

Une requête de lecture est un
`POST /api/workflows/{workflowId}/query/{queryName}` sur le
[plan de contrôle](../polyglot/server-api-reference.md#workflow-commands). Elle
s’adresse à l’exécution en cours. La forme qui cible une exécution,
`/api/workflows/{workflowId}/runs/{runId}/query/{queryName}`, s’adresse à
toute exécution conservée, y compris une exécution fermée ou qui a continué
sous une nouvelle exécution.

Le Server n’exécute pas lui-même le code de workflow. Il :

1. vérifie le nom et les arguments par rapport au contrat de requêtes de
   lecture enregistré dans l’événement `WorkflowStarted` de l’exécution ;
2. place une tâche de requête de lecture de courte durée dans la file de
   tâches de l’exécution ;
3. attend qu’un worker qui annonce la prise en charge des requêtes de lecture
   et peut exécuter ce type de workflow rejoue l’historique de l’exécution et
   appelle le gestionnaire ;
4. renvoie le résultat du gestionnaire dans `result`, avec `workflow_id`,
   `run_id` et `query_name`.

Une requête de lecture lit l’historique que le Server a déjà validé. Un signal
ou une mise à jour que le Server a accepté mais que le worker n’a pas encore
appliqué ne fait pas partie de la réponse. Rien n’est écrit sur l’exécution ;
une requête de lecture n’apparaît donc jamais dans l’historique et ne réveille
jamais le workflow.

Le Server refuse une requête de lecture ou la fait échouer quand :

| Refus | Statut et `reason` |
| --- | --- |
| Aucun workflow, ou aucune exécution de ce type, n’existe dans l’espace de noms. | `404`, `instance_not_found` |
| L’exécution déclare des requêtes de lecture, mais pas celle-ci. | `404`, `rejected_unknown_query` |
| Les arguments ne correspondent pas aux paramètres déclarés de la requête de lecture. | `422`, `invalid_query_arguments`, avec `validation_errors` |
| La rétention de l’historique a purgé l’historique de l’exécution. | `409`, `query_history_unavailable` |
| Aucun worker actif de la file de tâches de l’exécution ne prend en charge les requêtes de lecture pour ce workflow. | `409`, `query_worker_unavailable` ou `query_worker_incompatible` |
| Aucune place pour une autre requête de lecture ouverte ne s’est libérée avant le délai d’expiration. Un espace de noms en a 16 dans chaque processus Server. | `429`, `query_task_queue_full` ; consultez l’[admission des files de tâches](../polyglot/task-queue-admission.md) |
| Aucun worker n’a réclamé la tâche, ou le worker n’a pas répondu, avant le délai d’expiration de la requête de lecture. | `504`, `query_task_not_claimed`, `query_worker_execution_timeout` ou `query_worker_timeout` |
| Le gestionnaire a levé ou renvoyé une erreur. | `409`, la raison d’échec du worker, `query_rejected` par défaut, avec son message |

Le délai d’expiration d’une requête de lecture est de `DW_QUERY_TASK_TIMEOUT`
secondes, 45 par défaut. Il compte à partir de la requête, y compris l’attente
d’un worker ou d’une place. Tant
qu’aucun worker compatible n’est disponible, le Server continue de réessayer
jusqu’au délai d’expiration avant de répondre `query_worker_unavailable`.
Consultez
[Protocole des workers et transport des requêtes de lecture](../polyglot/server-config-reference.md#worker-protocol-and-query-transport).

## Répondre à une requête de lecture {#answer-a-query}

Chaque exemple répond à une requête de lecture `current-stage` sur le workflow
`orders.approval` et l’appelle depuis un client.

<Tabs groupId="sdk-language">
<TabItem value="go" label="Go" default>

```go
package orders

import (
	"context"
	"errors"

	dw "go.durable-workflow.com/sdk"
	"go.durable-workflow.com/sdk/client"
	"go.durable-workflow.com/sdk/worker"
	"go.durable-workflow.com/sdk/workflow"
)

type Order struct{ ID string }

type Approval struct{ By string }

type Stage struct{ Name string }

type stageKey struct{}

var (
	ApproveOrder = dw.Workflow[Order, string]("orders.approval")
	Approve      = dw.Signal[Approval]("approve")
	CurrentStage = dw.Query[dw.Unit, Stage]("current-stage")
)

func Register(registry *worker.Registry) error {
	return errors.Join(
		worker.RegisterWorkflow(registry, ApproveOrder, func(ctx workflow.Context, order Order) (string, error) {
			stage := &Stage{Name: "waiting-for-approval"}
			ctx = workflow.WithValue(ctx, stageKey{}, stage)
			approval, err := workflow.AwaitSignal(ctx, Approve)
			if err != nil {
				return "", err
			}
			stage.Name = "approved"
			return approval.By, nil
		}),
		worker.RegisterSignal(registry, ApproveOrder, Approve, nil),
		worker.RegisterQuery(registry, ApproveOrder, CurrentStage, func(ctx workflow.ReadOnlyContext, _ dw.Unit) (Stage, error) {
			stage, ok := ctx.Value(stageKey{}).(*Stage)
			if !ok {
				return Stage{Name: "starting"}, nil
			}
			return *stage, nil
		}),
	)
}

func ReadStage(ctx context.Context, sdk *client.Client) (Stage, error) {
	handle, err := client.SelectWorkflow[string](ctx, sdk, "order-1042")
	if err != nil {
		return Stage{}, err
	}
	return client.Query(ctx, handle, CurrentStage, dw.Unit{})
}
```

Le gestionnaire reçoit un `workflow.ReadOnlyContext` contenant les valeurs que
le workflow rejoué a placées dans son contexte. Il ne peut ni appeler
d’activités ni attendre. Consultez [Requêtes de
lecture](https://go.durable-workflow.com/sdk/worker/#RegisterQuery) dans la
documentation Go.

</TabItem>
<TabItem value="php" label="PHP">

```php
<?php

use DurableWorkflow\Attribute\Query;
use DurableWorkflow\Attribute\Signal;
use DurableWorkflow\Attribute\Workflow;
use DurableWorkflow\Client;
use DurableWorkflow\Worker\QueryContext;
use DurableWorkflow\Worker\WorkflowContext;

final class OrderApprovalWorkflow
{
    #[Workflow('orders.approval')]
    public function run(WorkflowContext $context, string $orderId): string
    {
        $context->waitCondition(
            static fn (): bool => $context->signals('approve') !== [],
            key: 'order-approved',
        );

        return $context->signals('approve')[0][0];
    }

    #[Signal('approve')]
    public function approve(string $approvedBy): void
    {
    }

    // Reads the run's committed history and returns the answer.
    #[Query('current-stage')]
    public function currentStage(QueryContext $context): string
    {
        foreach ($context->events('SignalReceived') as $event) {
            if (($event['payload']['signal_name'] ?? null) === 'approve') {
                return 'approved';
            }
        }

        return 'waiting-for-approval';
    }
}

$client = new Client(
    baseUri: getenv('DURABLE_WORKFLOW_SERVER_URL'),
    token: getenv('DURABLE_WORKFLOW_AUTH_TOKEN'),
);

$stage = $client->queryWorkflow('order-1042', 'current-stage');
```

Une méthode `#[Query]` s’exécute sur une nouvelle instance de la classe, et non
sur l’état du workflow rejoué. Elle reçoit un `QueryContext` contenant
l’identifiant de l’exécution et son historique validé, et calcule sa réponse à
partir de ceux-ci. `Worker::registerQuery()` ajoute un gestionnaire de requête
de lecture sans attribut. Consultez [Résultats de requête avec des valeurs
binaires](https://php.durable-workflow.com/build/messages/#return-bytes-from-a-query)
dans la documentation PHP.

</TabItem>
<TabItem value="python" label="Python">

```python
from durable_workflow import Client, workflow


@workflow.defn(name="orders.approval")
class OrderApproval:
    def __init__(self) -> None:
        self.stage = "waiting-for-approval"
        self.approved_by: str | None = None

    @workflow.signal("approve")
    def approve(self, approved_by: str) -> None:
        self.approved_by = approved_by
        self.stage = "approved"

    # Runs against state rebuilt by replaying the run's history.
    @workflow.query("current-stage")
    def current_stage(self) -> str:
        return self.stage

    def run(self, ctx: workflow.WorkflowContext, order_id: str):
        yield ctx.wait_condition(lambda: self.approved_by is not None, key="order-approved")
        return self.approved_by


async def read_stage(client: Client) -> str:
    receipt = await client.query_workflow("order-1042", "current-stage")
    return receipt["result"]
```

Une méthode `@workflow.query` s’exécute sur l’instance du workflow après que le
worker a rejoué l’exécution ; elle lit donc les mêmes attributs que le code de
workflow. Elle ne doit pas les modifier. Consultez
[Signaux, requêtes de lecture et mises à jour](https://python.durable-workflow.com/guides/messages/)
dans la documentation du SDK Python.

</TabItem>
<TabItem value="rust" label="Rust">

```rust
use durable_workflow::{json, Client, QueryContext, Worker};

fn register(worker: &mut Worker) -> durable_workflow::Result<()> {
    worker.register_workflow("orders.approval", |ctx, _input| async move {
        let approval = ctx.next_signal("approve").await?;
        Ok(approval[0].clone())
    });
    worker.declare_workflow_signal::<(String,)>("orders.approval", "approve")?;
    // Runs against the run's replayed history and returns the answer.
    worker.register_query("orders.approval", "current-stage", |ctx: QueryContext, _args| async move {
        let stage = if ctx.signals("approve").is_empty() { "waiting-for-approval" } else { "approved" };
        Ok(json!(stage))
    });
    Ok(())
}

async fn read_stage(client: &Client) -> durable_workflow::Result<()> {
    let stage = client.query_workflow("order-1042", "current-stage", json!([])).await?;
    println!("{stage}");
    Ok(())
}
```

Un gestionnaire `register_query` reçoit un `QueryContext` contenant l’entrée de
l’exécution, ses signaux validés et son historique. `register_replayed_query`
rejoue plutôt le workflow dans une valeur d’état que lit le gestionnaire.
Consultez [Listes de workflows et
historique](https://rust.durable-workflow.com/durable_workflow/guide/operations/index.html#find-runs-and-read-their-history)
dans la documentation Rust.

</TabItem>
<TabItem value="typescript" label="TypeScript">

```ts title="queries.ts"
import { Client } from '@durable-workflow/sdk/client';
import { defineQuery, defineSignal, defineWorkflow } from '@durable-workflow/sdk/workflow';

export const approve = defineSignal<[approvedBy: string]>('approve');
export const currentStage = defineQuery<[], string>('current-stage');

export const orderApproval = defineWorkflow(
  'orders.approval',
  async (ctx, orderId: string) => {
    let stage = 'waiting-for-approval';
    ctx.setQueryHandler(currentStage, () => stage);
    const [approvedBy] = await ctx.waitForSignal(approve);
    stage = 'approved';
    return approvedBy;
  },
  { signals: [approve], queries: [currentStage] },
);

const client = new Client({
  endpoint: process.env.DURABLE_WORKFLOW_SERVER_URL ?? 'http://localhost:8080',
  token: process.env.DURABLE_WORKFLOW_AUTH_TOKEN,
});
const stage = await client.handle<string>('order-1042').query(currentStage);
```

Le gestionnaire lit les variables du workflow rejoué et renvoie sa réponse de
façon synchrone. Il ne doit pas modifier l’état. Un gestionnaire en échec lève
`WorkflowQueryFailedError` dans le client. Consultez
[`ctx.setQueryHandler()`](https://typescript.durable-workflow.com/api/sdk/workflow/WorkflowContext/#setqueryhandler) dans la référence de l’API TypeScript.

</TabItem>
</Tabs>

## Prise en charge des requêtes de lecture par SDK {#query-support-by-sdk}

| Opération | Go | PHP | Python | Rust | TypeScript |
| --- | --- | --- | --- | --- | --- |
| Le gestionnaire lit l’état du workflow rejoué | Oui, via les valeurs du contexte | Non ; il lit l’historique validé | Oui | Avec `register_replayed_query` | Oui |
| Le gestionnaire lit l’historique validé | Non | `QueryContext` | Non | `QueryContext` | Non |
| Interroger une exécution précise | `client.SelectRun` | argument `runId` | Non ; l’exécution en cours uniquement | `query_workflow_run` | Non ; l’exécution en cours uniquement |

## Écrire un gestionnaire de requête de lecture {#write-a-query-handler}

- Gardez le gestionnaire rapide et sans effet de bord. Il s’exécute sur un
  worker, pendant une tâche de courte durée, éventuellement de nombreuses
  fois.
- Un gestionnaire ne peut démarrer ni activités, ni temporisateurs, ni autres
  opérations durables, et rien de ce qu’il fait n’est enregistré.
- Ne renvoyez que ce dont l’appelant a besoin. La réponse circule dans
  l’[enveloppe de charge utile](../polyglot/avro-value-protocol.md) comme les
  autres valeurs.
- Déclarez la requête de lecture. Quand l’exécution déclare au moins une
  requête de lecture, le Server refuse les noms qu’elle ne déclare pas. Ce
  sont les déclarations du worker qui a terminé la dernière tâche de workflow
  de l’exécution qui comptent. Une requête de lecture ajoutée par un nouveau
  worker est donc disponible dès que ce worker a terminé une tâche de l’exécution.

Une requête de lecture lit l’exécution par l’intermédiaire d’un worker. Pour
filtrer ou lister de nombreuses exécutions, enregistrez plutôt la valeur comme
[attribut de recherche](./search-attributes.md), et utilisez
[Statut du workflow](../defining-workflows/workflow-status.md) pour le statut
d’une exécution.
