---
sidebar_position: 11
title: Mémo
description: Joindre à une exécution de workflow un mémo de valeurs non indexées sur le Durable Workflow Server, le définir au démarrage ou depuis le code de workflow, et le relire, en Go, PHP, Python, Rust et TypeScript.
tags:
  - visibility
  - memo
keywords:
  - mémo de workflow
  - métadonnées de workflow
  - upsert de mémo
---

import Tabs from '@theme/Tabs';
import TabItem from '@theme/TabItem';

# Mémo {#memo}

Un mémo est une map de valeurs jointe à une exécution de workflow. Le Server
le stocke et le renvoie quand vous décrivez le workflow, mais ne l’indexe pas.
Utilisez un mémo pour le contexte que lisent les personnes et les outils, comme
la provenance d’une commande ou son étape en cours. Utilisez des
[attributs de recherche](./search-attributes.md) pour les valeurs qui servent
à filtrer les listes de workflows.

Les valeurs du mémo sont visibles par toute personne autorisée à décrire les
workflows de l’espace de noms, comme les attributs de recherche. N’y placez ni
secrets ni jetons. Ne fondez pas non plus les décisions du workflow sur les
valeurs du mémo ; transmettez ces données en entrée ou lisez-les dans une
activité.

## Ce que le Server enregistre et refuse {#what-the-server-records-and-refuses}

Un client peut transmettre un mémo avec la requête de démarrage. Le code de
workflow le modifie avec une commande d’upsert, que le worker envoie avec les
autres commandes de la tâche. Le Server fusionne chaque upsert dans le mémo de
l’exécution :

- Une clé avec une valeur définit cette clé.
- Une clé avec `null` la supprime.
- Les clés que l’upsert ne nomme pas restent inchangées.

Chaque upsert enregistre un événement `MemoUpserted` avec les entrées qu’il a
modifiées. La relecture lit l’événement enregistré et ne renvoie rien. Décrire
le workflow renvoie la map fusionnée dans `memo`. Une valeur de mémo peut être
n’importe quelle valeur de charge utile, y compris des maps et des listes
imbriquées.

Le Server vérifie le mémo que l’écriture laisserait sur l’exécution avant
d’écrire quoi que ce soit :

| Règle | Refus |
| --- | --- |
| Les clés comptent de 1 à 64 caractères parmi les lettres, les chiffres, `_`, `.`, `:` ou `-`, et ne sont pas un nombre comme `42`. La règle s’applique aux clés de premier niveau. | `422`, `workflow_memo_validation_failed` |
| Au plus 100 clés, chaque valeur d’au plus 10 240 octets une fois encodée, et 65 536 octets au total. | `422`, `workflow_memo_validation_failed` |
| La map encodée ne dépasse pas la limite `memo_size` du Server. | `422`, `structural_limit_exceeded`, `limit_kind: "memo_size"` |

Un démarrage refusé n’écrit rien. Un upsert refusé fait refuser par le Server
la complétion de tâche de workflow qui le contient ; aucune des commandes de
cette tâche n’est donc enregistrée, et l’exécution reste où elle était jusqu’à
ce qu’un worker envoie une complétion valide. Consultez
[Taille du mémo](../constraints/structural-limits.md#memo-size).

Quand une exécution continue sous une nouvelle exécution, la nouvelle
exécution démarre avec le mémo de l’ancienne. Un workflow enfant démarre avec
le mémo et les attributs de recherche de son parent, et une nouvelle tentative
d’un enfant les conserve. Consultez
[Attributs de recherche et mémo](./child-workflows.md#child-metadata-inheritance).

## Définir et lire un mémo {#set-and-read-a-memo}

Chaque exemple démarre `orders.process` avec un mémo `source` quand le SDK le
permet, modifie le mémo depuis le code de workflow autour d’un débit, et le
relit.

<Tabs groupId="sdk-language">
<TabItem value="go" label="Go" default>

```go
package orders

import (
	"context"
	"fmt"

	dw "go.durable-workflow.com/sdk"
	"go.durable-workflow.com/sdk/client"
	"go.durable-workflow.com/sdk/workflow"
)

type Order struct {
	ID string
}

var (
	ProcessOrder = dw.Workflow[Order, string]("orders.process")
	Charge       = dw.Activity[Order, string]("orders.charge")
)

func processOrder(ctx workflow.Context, order Order) (string, error) {
	lines := []map[string]any{{"sku": "sku-1", "quantity": 2}}
	if err := workflow.UpsertMemo(ctx, map[string]any{"stage": "charging", "lines": lines}); err != nil {
		return "", err
	}
	receipt, err := workflow.CallActivity(ctx, Charge, order)
	if err != nil {
		return "", err
	}
	// A nil value removes the key; other keys stay as they are.
	if err := workflow.UpsertMemo(ctx, map[string]any{"stage": "charged", "lines": nil}); err != nil {
		return "", err
	}
	return receipt, nil
}

func StartOrder(ctx context.Context, sdk *client.Client) error {
	handle, err := client.Start(ctx, sdk, ProcessOrder, client.StartOptions{
		WorkflowID: "order-1042",
		TaskQueue:  "orders",
		Memo:       map[string]any{"source": "checkout"},
	}, Order{ID: "1042"})
	if err != nil {
		return err
	}
	description, err := handle.Describe(ctx)
	if err != nil {
		return err
	}
	fmt.Println(description.Memo())
	return nil
}
```

`client.StartOptions.Memo` définit le mémo au démarrage, et une planification
créée avec `client.ScheduleOptions.Memo` copie son mémo sur chaque exécution
qu’elle démarre. `workflow.UpsertMemo` rejoint l’achèvement de la tâche de
workflow, et la relecture échoue avec `memo_update_mismatch` lorsque le code
fait l’upsert d’un mémo différent. `description.Memo()` renvoie le mémo
fusionné. Consultez [Mémo et attributs de
recherche](https://go.durable-workflow.com/sdk/workflow/#UpsertMemo) dans la
documentation Go.

</TabItem>
<TabItem value="php" label="PHP">

```php
<?php

use DurableWorkflow\Attribute\Workflow;
use DurableWorkflow\Client;
use DurableWorkflow\Worker\WorkflowContext;

final class OrderWorkflow
{
    #[Workflow('orders.process')]
    public function run(WorkflowContext $context, string $orderId): string
    {
        $context->upsertMemo(['stage' => 'charging', 'lines' => [['sku' => 'sku-1', 'quantity' => 2]]]);
        $receipt = $context->activity('orders.charge', [$orderId]);
        // A null value removes the key; other keys stay as they are.
        $context->upsertMemo(['stage' => 'charged', 'lines' => null]);

        return $receipt;
    }
}

$client = new Client(
    baseUri: getenv('DURABLE_WORKFLOW_SERVER_URL'),
    token: getenv('DURABLE_WORKFLOW_AUTH_TOKEN'),
);

$client->startWorkflow(
    workflowType: 'orders.process',
    workflowId: 'order-1042',
    taskQueue: 'orders',
    input: ['1042'],
    memo: ['source' => 'checkout'],
);
$memo = $client->describeWorkflow('order-1042')->memo;
```

`describeWorkflow()` renvoie le mémo fusionné. Consultez [Ce que le client peut faire](https://php.durable-workflow.com/getting-started/client-setup/#what-the-client-can-do)
dans la documentation PHP.

</TabItem>
<TabItem value="python" label="Python">

```python
from durable_workflow import Client, workflow


@workflow.defn(name="orders.process")
class OrderProcess:
    def run(self, ctx: workflow.WorkflowContext, order_id: str):
        yield ctx.upsert_memo({"stage": "charging", "lines": [{"sku": "sku-1", "quantity": 2}]})
        receipt = yield ctx.schedule_activity("orders.charge", [order_id])
        # A None value removes the key; other keys stay as they are.
        yield ctx.upsert_memo({"stage": "charged", "lines": None})
        return receipt


async def main(client: Client) -> None:
    await client.start_workflow(
        workflow_type="orders.process",
        task_queue="orders",
        workflow_id="order-1042",
        input=["1042"],
        memo={"source": "checkout"},
    )
    description = await client.describe_workflow("order-1042")
    print(description.memo)
```

`ctx.upsert_memo()` est une commande que le code de workflow produit avec
`yield`. Consultez
[Signaux, requêtes de lecture et mises à jour](../polyglot/python.md#signals-queries-and-updates)
dans le guide du SDK Python pour les autres commandes de workflow.

</TabItem>
<TabItem value="rust" label="Rust">

```rust
use durable_workflow::{json, Client, Worker};

fn register(worker: &mut Worker) {
    worker.register_workflow("orders.process", |ctx, input| async move {
        ctx.upsert_memo(json!({"stage": "charging", "lines": [{"sku": "sku-1", "quantity": 2}]}))?;
        let receipt = ctx.activity("orders.charge", input).await?;
        // A null value removes the key; other keys stay as they are.
        ctx.upsert_memo(json!({"stage": "charged", "lines": null}))?;
        Ok(receipt)
    });
}

async fn read_memo(client: &Client) -> durable_workflow::Result<()> {
    let description = client.describe_workflow("order-1042").await?;
    println!("{:?}", description.raw.get("memo"));
    Ok(())
}
```

`WorkflowStartOptions::memo(key, value)` définit une entrée du mémo au
démarrage, via `start_workflow_with_options` ou signal-with-start. La
description du workflow porte le mémo dans ses champs bruts. Consultez [Listes
de workflows et
historique](https://rust.durable-workflow.com/durable_workflow/guide/operations/index.html#find-runs-and-read-their-history)
dans la documentation Rust.

</TabItem>
<TabItem value="typescript" label="TypeScript">

```ts title="memo.ts"
import { Client } from '@durable-workflow/sdk/client';
import { defineActivity, defineWorkflow } from '@durable-workflow/sdk/workflow';

export const charge = defineActivity<[orderId: string], string>('orders.charge');

export const processOrder = defineWorkflow('orders.process', async (ctx, orderId: string) => {
  ctx.upsertMemo({ stage: 'charging', lines: [{ sku: 'sku-1', quantity: 2 }] });
  const receipt = await ctx.activity(charge, orderId);
  // A null value removes the key; other keys stay as they are.
  ctx.upsertMemo({ stage: 'charged', lines: null });
  return receipt;
});

const client = new Client({
  endpoint: process.env.DURABLE_WORKFLOW_SERVER_URL ?? 'http://localhost:8080',
  token: process.env.DURABLE_WORKFLOW_AUTH_TOKEN,
});
const handle = await client.start(processOrder, {
  workflowId: 'order-1042',
  taskQueue: 'orders',
  args: ['1042'],
  memo: { source: 'checkout' },
});
console.log((await handle.describe()).raw['memo']);
```

La description du workflow porte le mémo dans ses champs bruts. Consultez
[Effets de bord, versionnement et métadonnées](../polyglot/typescript.md#versioning)
dans le guide du SDK TypeScript.

</TabItem>
</Tabs>

## Prise en charge du mémo par SDK {#memo-support-by-sdk}

| Opération | Go | PHP | Python | Rust | TypeScript |
| --- | --- | --- | --- | --- | --- |
| Définir au démarrage | Oui | Oui | Oui | Oui | Oui |
| Upsert depuis le code de workflow | Oui | Oui | Oui | Oui | Oui |
| Lire depuis la description | `Memo()` | `memo` | `memo` | Champs bruts | Champs bruts |

## Mémo et attributs de recherche {#memo-vs-search-attributes}

| | Mémo | Attributs de recherche |
| --- | --- | --- |
| Valeurs | N’importe quelle valeur de charge utile, y compris des maps imbriquées | Scalaires typés et listes de keywords |
| Indexé pour les filtres de liste | Non | Oui, une fois enregistré |
| Limites | 100 clés, 10 240 octets par valeur, 65 536 octets au total | 100 attributs, 65 536 octets au total |
| Historique | `MemoUpserted` par upsert | `SearchAttributesUpserted` par upsert |

Chaque upsert ajoute un événement d’historique ; des upserts dans une boucle
font donc grossir l’historique. Faites un upsert quand une valeur change, pas
à chaque itération.
