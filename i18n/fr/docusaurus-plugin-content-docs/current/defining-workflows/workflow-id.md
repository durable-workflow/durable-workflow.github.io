---
sidebar_position: 6
title: Identifiant de workflow
description: Comment le Durable Workflow Server identifie une instance de workflow et chacune de ses exécutions, les règles applicables aux identifiants de workflow fournis par l’appelant, et comment lire ces identifiants dans le code de workflow et d’activité.
tags:
  - authoring
  - workflow-start
keywords:
  - identifiant de workflow
  - identifiant d’exécution
  - identifiant d’instance de workflow
---

import Tabs from '@theme/Tabs';
import TabItem from '@theme/TabItem';

# Identifiant de workflow {#workflow-id}

## Identifiants d’instance et identifiants d’exécution {#instance-ids-and-run-ids}

Le Server identifie un workflow avec deux identifiants dont la durée de vie
diffère :

- L’**identifiant de workflow**, aussi appelé identifiant d’instance, est la
  référence publique stable. L’appelant le fournit au démarrage, ou le Server
  le génère, et il ne change jamais pendant toute la vie du workflow, y compris
  à travers continue-as-new.
- L’**identifiant d’exécution** (run ID) identifie une exécution de ce
  workflow. Le Server en attribue un nouveau chaque fois qu’il crée une
  exécution : au premier démarrage, puis chaque fois que le workflow continue
  sous une nouvelle exécution (continue-as-new).

Considérez l’identifiant de workflow comme la référence que conservent les
appelants. Considérez un identifiant d’exécution comme un pointeur vers une
exécution, utile pour l’inspection, le débogage et l’audit.

## Cycle de vie de l’identifiant d’exécution {#run-id-lifecycle}

Un même identifiant de workflow peut couvrir de nombreuses exécutions au fil
du temps :

- Un démarrage crée la première exécution et son identifiant d’exécution.
- [Continue-as-new](/docs/features/continue-as-new) ferme l’exécution en cours
  avec le statut `completed` et la raison de fermeture `continued`, et démarre
  une nouvelle exécution avec un nouvel identifiant d’exécution sous le même
  identifiant de workflow.

Les requêtes résolvent un identifiant de workflow vers son exécution en cours.
Les signaux, requêtes de lecture, mises à jour, annulations et terminaisons
envoyés à un identifiant de workflow atteignent l’exécution la plus récente ;
les appelants n’ont donc pas besoin de suivre les identifiants d’exécution à
travers continue-as-new. Les signaux, les mises à jour, l’annulation et la
terminaison ont aussi une forme ciblant une exécution,
`/api/workflows/{workflowId}/runs/{runId}/...`, que le Server refuse quand
cette exécution n’est plus l’exécution en cours. Utilisez-la, ou les méthodes
d’exécution sélectionnée d’un SDK, quand une commande ne doit pas atteindre une
exécution ultérieure. L’historique, l’export d’historique et la route describe
acceptent un identifiant d’exécution explicite pour inspecter une exécution
isolément.

L’identifiant d’exécution d’un événement d’historique, d’une ligne de liste ou
d’un export appartient toujours à l’exécution qui possède cet enregistrement.
Ne vous attendez pas à ce que l’identifiant d’exécution de l’historique d’une
exécution plus ancienne corresponde à l’identifiant d’exécution en cours du
workflow.

## Identifiants d’instance définis par l’utilisateur {#user-defined-instance-ids}

Un identifiant de workflow compte de 1 à 128 caractères et n’utilise que des
lettres ASCII, des chiffres, `.`, `_`, `-` et `:`. Il ne peut pas valoir `.` ni
`..`, de sorte qu’il reste toujours un seul segment de chemin d’URL. Le Server
refuse tout autre identifiant avec `422` avant de créer quoi que ce soit.

Chaque client SDK prend l’identifiant de workflow comme option de démarrage
obligatoire ; consultez [Démarrer des workflows](./starting-workflows.md). Un
appelant HTTP direct peut omettre `workflow_id` ; le Server en génère alors un
et le renvoie dans la réponse de démarrage.

### Choisir un identifiant fourni par l’appelant {#choosing-a-caller-supplied-id}

Choisissez un identifiant qui désigne une opération métier. Relancer le même
démarrage doit réutiliser cet identifiant ; une opération différente reçoit un
nouvel identifiant. Ajoutez un préfixe de type de workflow et, si nécessaire,
une référence opaque au locataire pour éviter les collisions entre
applications qui partagent un Server. Par exemple,
`order:tenant-7f2:01J9Z6K6Z2EPV5G0C3R8F4M9AN` combine ces préfixes avec un
identifiant résistant aux collisions.

Les identifiants de workflow sont uniques sur l’ensemble du Server, et non par
espace de noms : un démarrage avec un identifiant déjà utilisé dans un autre
espace de noms est refusé avec `workflow_id_reserved_in_namespace`. Un préfixe
de locataire est une convention de nommage, pas une frontière d’autorisation ;
configurez séparément l’[isolation des espaces de noms](../polyglot/namespace-auth-workers.md).

L’identifiant ne prend pas le pas sur la
[politique de doublon](./starting-workflows.md#duplicate-policy). La politique
par défaut, `fail`, refuse un second démarrage. `use-existing` renvoie
l’exécution ouverte sans en démarrer une autre ni remplacer ses arguments. Un
identifiant dont l’exécution est fermée reste réservé sous les deux
politiques, et démarrer un type de workflow différent ne le libère pas.

### Les identifiants sont des métadonnées visibles {#ids-are-visible-metadata}

Les identifiants de workflow apparaissent en clair dans Waterline, les URL, la
sortie de la CLI, les journaux, les exports d’historique et la base de données.
L’encodage Avro ne les masque pas, et la
[protection des charges utiles](../polyglot/payload-protection.md) scelle les
valeurs métier, pas les identifiants. Utilisez des références opaques plutôt
que des adresses e-mail, des noms, des jetons d’accès ou d’autres données
personnelles ou secrètes. Un identifiant impossible à deviner ne remplace pas
une autorisation.

## Lire les identifiants dans le code de workflow et d’activité {#read-the-ids}

Le code de workflow lit les identifiants de l’exécution qu’il exécute ; ils
restent identiques pendant la relecture. Le code d’activité lit les
identifiants de l’exécution qui l’a planifiée.

<Tabs groupId="sdk-language">
<TabItem value="go" label="Go" default>

```go
package orders

import (
	"context"

	dw "go.durable-workflow.com/sdk"
	"go.durable-workflow.com/sdk/worker"
	"go.durable-workflow.com/sdk/workflow"
)

type Order struct {
	ID string
}

type Receipt struct {
	OrderID    string
	WorkflowID string
	RunID      string
}

var RecordReceipt = dw.Activity[Receipt, string]("orders.record-receipt")

func receiptWorkflow(ctx workflow.Context, input Order) (string, error) {
	return workflow.CallActivity(ctx, RecordReceipt, Receipt{
		OrderID:    input.ID,
		WorkflowID: ctx.WorkflowID(),
		RunID:      ctx.RunID(),
	})
}

func recordReceipt(ctx context.Context, input Receipt) (string, error) {
	info, ok := worker.ActivityInfoFromContext(ctx)
	if !ok {
		return "", nil
	}
	// info.WorkflowID and info.RunID name the run that scheduled this activity.
	return info.RunID + ":" + input.OrderID, nil
}
```

Le code de workflow lit `ctx.WorkflowID()` et `ctx.RunID()`, et les
gestionnaires de requête de lecture et de mise à jour lisent les mêmes
méthodes sur `workflow.ReadOnlyContext`. Une activité lit `WorkflowID` et `RunID` depuis
`worker.ActivityInfoFromContext` ; `WorkflowID` est vide quand le Server
l’omet. Consultez [Workflows](../polyglot/go.md#workflows) dans le guide du
SDK Go.

</TabItem>
<TabItem value="php" label="PHP">

```php
<?php

use DurableWorkflow\Attribute\Activity;
use DurableWorkflow\Attribute\Workflow;
use DurableWorkflow\Worker\ActivityContext;
use DurableWorkflow\Worker\WorkflowContext;

final class ReceiptWorkflow
{
    #[Workflow('orders.receipt')]
    public function run(WorkflowContext $context, string $orderId): string
    {
        return $context->activity('orders.record-receipt', [
            $orderId,
            $context->workflowId,
            $context->runId,
        ]);
    }
}

final class ReceiptActivities
{
    #[Activity('orders.record-receipt')]
    public function record(ActivityContext $context, string $orderId, string $workflowId, string $runId): string
    {
        // $context->workflowId and $context->runId name the run that scheduled this activity.
        return "{$context->runId}:{$orderId}";
    }
}
```

</TabItem>
<TabItem value="python" label="Python">

```python
from durable_workflow import activity, workflow


@workflow.defn(name="orders.receipt")
class ReceiptWorkflow:
    def run(self, ctx, order_id):
        identity = {"workflow_id": ctx.workflow_id, "run_id": ctx.run_id}
        return (yield ctx.schedule_activity("orders.record-receipt", [order_id, identity]))


@activity.defn(name="orders.record-receipt")
async def record_receipt(order_id: str, identity: dict) -> str:
    info = activity.context().info
    return f"{info.run_id}:{order_id}"
```

Consultez [Identité du workflow en cours](../polyglot/python.md#workflow-identity).

</TabItem>
<TabItem value="rust" label="Rust">

```rust
use durable_workflow::{json, Worker};

pub fn register(worker: &mut Worker) {
    worker.register_workflow("orders.receipt", |ctx, input| async move {
        let identity = ctx.workflow_identity()?;
        let order_id = input.get(0).cloned().unwrap_or_default();
        ctx.activity(
            "orders.record-receipt",
            json!([order_id, identity.workflow_id, identity.run_id]),
        )
        .await
    });

    worker.register_activity("orders.record-receipt", |ctx, arguments| async move {
        let order_id = arguments.get(0).and_then(|value| value.as_str()).unwrap_or_default();
        Ok(json!(format!("{}:{order_id}", ctx.run_id().unwrap_or_default())))
    });
}
```

`workflow_identity()` renvoie des champs optionnels `workflow_id` et `run_id`.
Dans une activité, `ctx.workflow_id()` et `ctx.run_id()` renvoient `None`
quand un Server plus ancien les a omis.

</TabItem>
<TabItem value="typescript" label="TypeScript">

Le SDK TypeScript n’expose aucun des deux identifiants au code de workflow. Une
activité lit les deux depuis `ctx.info`. Quand le code de workflow a besoin de
l’identifiant de workflow, transmettez-le comme argument au démarrage du
workflow.

```ts title="receipt.ts"
import { implementActivity } from '@durable-workflow/sdk/worker';
import { defineActivity } from '@durable-workflow/sdk/workflow';

export const recordReceipt = defineActivity<[orderId: string], string>('orders.record-receipt');

export const recordReceiptActivity = implementActivity(recordReceipt, (ctx, orderId) => {
  return `${ctx.info.workflowId ?? 'unknown'}/${ctx.info.runId ?? 'unknown'}:${orderId}`;
});
```

</TabItem>
</Tabs>

Depuis un client, un démarrage renvoie une référence (handle) qui contient les
deux identifiants, et chaque SDK peut construire une référence pour un
identifiant de workflow existant ; consultez
[Statut du workflow](./workflow-status.md#read-a-runs-status).
