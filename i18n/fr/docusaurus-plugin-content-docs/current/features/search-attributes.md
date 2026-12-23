---
sidebar_position: 10
title: Attributs de recherche
description: Enregistrer des attributs de recherche typés sur le Durable Workflow Server, les définir au démarrage ou depuis le code de workflow, et filtrer les listes de workflows par leur valeur, en Go, PHP, Python, Rust et TypeScript.
tags:
  - visibility
  - search-attributes
keywords:
  - attributs de recherche
  - visibilité des workflows
  - filtrer les workflows
---

import Tabs from '@theme/Tabs';
import TabItem from '@theme/TabItem';

# Attributs de recherche {#search-attributes}

Les attributs de recherche sont des paires clé-valeur typées sur une exécution
de workflow, que le Server indexe. Définissez-les au démarrage d’un workflow
ou depuis le code de workflow au fil de l’exécution, puis filtrez les listes
de workflows par leur valeur, par exemple toutes les commandes dont le statut
est `charged`. Utilisez le [mémo](./memo.md) pour les valeurs qu’il suffit
d’afficher, sans filtrer, et une [requête de lecture](./queries.md) pour poser
une question à un workflow en cours.

Les valeurs des attributs de recherche sont stockées et affichées en clair
pour toute personne autorisée à lister ou à décrire les workflows de l’espace
de noms. N’y placez ni secrets, ni jetons, ni données personnelles.

## Enregistrer des attributs {#registering-attributes}

Un espace de noms tient une liste d’attributs enregistrés, chacun avec un
type. `POST /api/search-attributes` avec un corps comme
`{"name": "OrderStatus", "type": "keyword"}` en enregistre un, et nécessite un
jeton admin. `GET /api/search-attributes` liste les attributs enregistrés et
les attributs système, et `DELETE /api/search-attributes/{name}` supprime un
enregistrement. La [commande CLI](../polyglot/cli-reference.md)
`dw search-attribute:create` fait de même.

| Type | Valeurs |
| --- | --- |
| `keyword` | Une chaîne de 255 caractères au plus, comparée dans son ensemble. |
| `string` (ou `text`) | Une chaîne de 2 048 caractères au plus. |
| `int` | Un nombre entier. |
| `float` (ou `double`) | Un nombre. |
| `bool` | `true` ou `false`. |
| `datetime` | Un horodatage RFC 3339, stocké comme un instant UTC. |
| `keyword_list` | Une liste de chaînes de 255 caractères au plus chacune. |

Le Server refuse un enregistrement quand :

| Refus | Statut et `reason` |
| --- | --- |
| Le nom ne commence pas par une lettre, utilise d’autres caractères que des lettres, des chiffres et `_`, ou dépasse 128 caractères. | `422`, avec `name` |
| Le nom est celui d’un attribut système, comme `WorkflowType`, `WorkflowId`, `Status` ou `StartTime`, un alias de l’un d’eux, ou commence par `__`. | `409`, `name_reserved` |
| Le nom est déjà enregistré. | `409`, `attribute_already_exists`, avec le type existant |
| L’espace de noms a déjà `DW_MAX_SEARCH_ATTRIBUTES` attributs personnalisés (100). | `422`, `search_attribute_limit_reached` |

Une clé enregistrée doit porter une valeur de son type, et un démarrage ou un
upsert avec un type incorrect est refusé. Une clé non enregistrée est tout de
même acceptée, et le Server en déduit le type : un booléen, un entier, un
nombre, une liste de chaînes, ou une chaîne, qui est un `keyword` sauf si elle
dépasse 255 caractères ou contient des espaces. Enregistrer un attribut
n’affecte pas les workflows qui écrivent d’autres clés.

Seuls les attributs enregistrés peuvent servir dans un filtre de liste.
Supprimer un enregistrement arrête la vérification du type de la clé et rend
invalides les filtres qui l’utilisent ; les valeurs stockées restent. Pour
changer le type d’un attribut, enregistrez un nouveau nom, écrivez-le depuis
vos workflows, et filtrez dessus une fois que les exécutions ont rattrapé leur
retard. Une valeur stockée sous l’ancien type n’est pas convertie.

## Définir des attributs et filtrer par leur valeur {#set-attributes-and-filter-by-them}

Au démarrage, un client transmet les attributs de recherche avec la requête de
démarrage. Depuis le code de workflow, une commande d’upsert définit ou
supprime des clés ; le worker l’envoie avec les autres commandes de la tâche.
Le Server fusionne chaque upsert dans les attributs de l’exécution et
enregistre un événement `SearchAttributesUpserted`. Définir une clé à `null`,
ou à une chaîne vide, la supprime. La relecture lit l’événement enregistré et
ne renvoie rien.

Chaque exemple enregistre `OrderStatus` comme `keyword`, le définit à
`received` au démarrage quand le SDK le permet, le met à jour depuis le code
de workflow autour d’un débit, et liste les exécutions où il vaut `charged`.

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
	if err := workflow.UpsertSearchAttributes(ctx, workflow.SearchAttributeKeyword("OrderStatus", "charging")); err != nil {
		return "", err
	}
	receipt, err := workflow.CallActivity(ctx, Charge, order)
	if err != nil {
		return "", err
	}
	if err := workflow.UpsertSearchAttributes(ctx, workflow.SearchAttributeKeyword("OrderStatus", "charged")); err != nil {
		return "", err
	}
	return receipt, nil
}

func StartOrder(ctx context.Context, sdk *client.Client) error {
	_, err := client.Start(ctx, sdk, ProcessOrder, client.StartOptions{
		WorkflowID:       "order-1042",
		TaskQueue:        "orders",
		SearchAttributes: map[string]any{"OrderStatus": "received"},
	}, Order{ID: "1042"})
	return err
}

func ChargedOrders(ctx context.Context, sdk *client.Client) error {
	page, err := sdk.ListWorkflows(ctx, client.ListOptions{Query: `OrderStatus = "charged"`})
	if err != nil {
		return err
	}
	for _, run := range page.Workflows {
		fmt.Println(run.WorkflowID, run.RunID)
	}
	return nil
}
```

Un client Go définit des attributs de recherche au démarrage avec
`client.StartOptions.SearchAttributes` et filtre les listes de workflows selon
leur valeur avec `ListOptions.Query`. Dans le code de workflow,
`workflow.UpsertSearchAttributes` accepte des constructeurs typés comme
`workflow.SearchAttributeKeyword` et `workflow.SearchAttributeDatetime`, et
`workflow.RemoveSearchAttribute` supprime une clé.
`description.SearchAttributes()` renvoie les attributs actuels de l’exécution.
Le SDK Go n’enregistre pas d’attributs de recherche ; utilisez le client d’un
autre SDK, la CLI ou l’API HTTP pour enregistrer `OrderStatus`. Consultez [Mémo
et attributs de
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
        $context->upsertSearchAttributes(['OrderStatus' => 'charging'], ['OrderStatus' => 'keyword']);
        $receipt = $context->activity('orders.charge', [$orderId]);
        $context->upsertSearchAttributes(['OrderStatus' => 'charged'], ['OrderStatus' => 'keyword']);

        return $receipt;
    }
}

$client = new Client(
    baseUri: getenv('DURABLE_WORKFLOW_SERVER_URL'),
    token: getenv('DURABLE_WORKFLOW_AUTH_TOKEN'),
);

$client->createSearchAttribute('OrderStatus', 'keyword');
$client->startWorkflow(
    workflowType: 'orders.process',
    workflowId: 'order-1042',
    taskQueue: 'orders',
    input: ['1042'],
    searchAttributes: ['OrderStatus' => 'received'],
);
$page = $client->listWorkflows(query: "OrderStatus = 'charged'");
```

Le second argument de `upsertSearchAttributes()` déclare le type de chaque
valeur. `describeWorkflow()` renvoie les `searchAttributes` de l’exécution, et
`listSearchAttributes()` et `deleteSearchAttribute()` gèrent les
enregistrements. Consultez [Ce que le client peut faire](https://php.durable-workflow.com/getting-started/client-setup/#what-the-client-can-do)
dans la documentation PHP.

</TabItem>
<TabItem value="python" label="Python">

```python
from durable_workflow import Client, workflow


@workflow.defn(name="orders.process")
class OrderProcess:
    def run(self, ctx: workflow.WorkflowContext, order_id: str):
        yield ctx.upsert_search_attributes({"OrderStatus": "charging"})
        receipt = yield ctx.schedule_activity("orders.charge", [order_id])
        yield ctx.upsert_search_attributes({"OrderStatus": "charged"})
        return receipt


async def main(client: Client) -> None:
    await client.create_search_attribute("OrderStatus", "keyword")
    await client.start_workflow(
        workflow_type="orders.process",
        task_queue="orders",
        workflow_id="order-1042",
        input=["1042"],
        search_attributes={"OrderStatus": "received"},
    )
    page = await client.list_workflows(query="OrderStatus = 'charged'")
    for run in page.executions:
        print(run.workflow_id)
```

`ctx.upsert_search_attributes()` est une commande que le code de workflow
produit avec `yield`. `describe_workflow()` renvoie les `search_attributes` de
l’exécution. Consultez
[Attributs de recherche](https://python.durable-workflow.com/guides/client/#list-workflows) dans la
documentation du SDK Python.

</TabItem>
<TabItem value="rust" label="Rust">

```rust
use durable_workflow::{Client, SearchAttributeUpdate, Worker, WorkflowListOptions};

fn register(worker: &mut Worker) {
    worker.register_workflow("orders.process", |ctx, input| async move {
        ctx.upsert_search_attributes(SearchAttributeUpdate::new().keyword("OrderStatus", "charging")?)?;
        let receipt = ctx.activity("orders.charge", input).await?;
        ctx.upsert_search_attributes(SearchAttributeUpdate::new().keyword("OrderStatus", "charged")?)?;
        Ok(receipt)
    });
}

async fn charged_orders(client: &Client) -> durable_workflow::Result<()> {
    let page = client
        .list_workflows(WorkflowListOptions::new().query("OrderStatus = 'charged'"))
        .await?;
    for run in page.workflows {
        println!("{} {}", run.workflow_id, run.run_id);
    }
    Ok(())
}
```

`SearchAttributeUpdate` définit des valeurs typées avec `keyword`, `string`,
`int`, `float`, `bool`, `datetime` et `keyword_list`, et supprime des clés avec
`delete`. `WorkflowStartOptions::search_attributes(update)` les définit au
démarrage, où un `delete` est refusé avant tout envoi. Le SDK Rust ne les
enregistre pas. Consultez [Listes de workflows et
historique](https://rust.durable-workflow.com/durable_workflow/guide/operations/index.html#find-runs-and-read-their-history)
dans la documentation Rust.

</TabItem>
<TabItem value="typescript" label="TypeScript">

```ts title="search-attributes.ts"
import { Client } from '@durable-workflow/sdk/client';
import { defineActivity, defineWorkflow } from '@durable-workflow/sdk/workflow';

export const charge = defineActivity<[orderId: string], string>('orders.charge');

export const processOrder = defineWorkflow('orders.process', async (ctx, orderId: string) => {
  ctx.upsertSearchAttributes({ OrderStatus: 'charging' }, { OrderStatus: 'keyword' });
  const receipt = await ctx.activity(charge, orderId);
  ctx.upsertSearchAttributes({ OrderStatus: 'charged' }, { OrderStatus: 'keyword' });
  return receipt;
});

const client = new Client({
  endpoint: process.env.DURABLE_WORKFLOW_SERVER_URL ?? 'http://localhost:8080',
  token: process.env.DURABLE_WORKFLOW_AUTH_TOKEN,
});
await client.start(processOrder, {
  workflowId: 'order-1042',
  taskQueue: 'orders',
  args: ['1042'],
  searchAttributes: { OrderStatus: 'received' },
});

const charged = await client.listWorkflows({ query: 'OrderStatus = "charged"' });
console.log(charged.workflows.map((run) => run.workflowId));
```

Le SDK TypeScript définit des attributs de recherche au démarrage et depuis le
code de workflow, et filtre les listes de workflows selon leur valeur avec
`client.listWorkflows()` ou `client.workflows()`. Il n’enregistre pas
d’attributs. Utilisez pour cela le client d’un autre SDK, la CLI ou l’API
HTTP. Consultez
[`ctx.upsertSearchAttributes()`](https://typescript.durable-workflow.com/api/sdk/workflow/WorkflowContext/#upsertsearchattributes)
et [`client.listWorkflows()`](https://typescript.durable-workflow.com/api/sdk/client/Client/#listworkflows) dans la référence de l’API TypeScript.

</TabItem>
</Tabs>

## Prise en charge des attributs de recherche par SDK {#search-attribute-support-by-sdk}

| Opération | Go | PHP | Python | Rust | TypeScript |
| --- | --- | --- | --- | --- | --- |
| Enregistrer, lister et supprimer des définitions | Non | Oui | Oui | Non | Non |
| Définir au démarrage | Oui | Oui | Oui | Oui | Oui |
| Upsert depuis le code de workflow | Oui | Oui | Oui | Oui | Oui |
| Filtrer les listes de workflows | Oui | Oui | Oui | Oui | Oui |

## Limites et refus {#limits-and-refusals}

Le Server vérifie les attributs avant d’écrire quoi que ce soit :

- Une exécution détient au plus 100 attributs, pour 65 536 octets au total.
  Les chaînes sont limitées à 2 048 caractères, et les keywords et les
  éléments de liste à 255. Consultez
  [Taille des attributs de recherche](../constraints/structural-limits.md#search-attribute-size).
- Les clés d’un upsert comptent de 1 à 64 caractères parmi les lettres, les
  chiffres, `_`, `.`, `:` ou `-`, et ne sont pas un nombre. Les clés utilisées
  par les filtres doivent aussi être des noms d’enregistrement valides :
  utilisez donc des lettres, des chiffres et `_`, en commençant par une
  lettre.
- Un démarrage invalide est refusé avec `422` et les champs en erreur.
- Un upsert invalide fait refuser par le Server la complétion de tâche de
  workflow qui le contient, avec `422` et le champ de commande en erreur.
  Aucune des commandes de cette tâche n’est enregistrée, et l’exécution reste
  où elle était jusqu’à ce qu’un worker envoie une complétion valide.
- Chaque upsert ajoute un événement `SearchAttributesUpserted` ; des upserts
  dans une boucle font donc grossir l’historique.

## Visibilité et filtrage {#visibility-and-filtering}

Décrire un workflow renvoie ses `search_attributes`, et chaque upsert apparaît
dans l’historique de l’exécution et dans son export d’historique. Pour
filtrer, passez une requête à `GET /api/workflows?query=...`, comme
`OrderStatus = "charged" AND StartTime >= "2026-11-14T00:00:00Z"`. Le
[langage de requêtes de visibilité](../polyglot/visibility-query-language.md)
liste les opérateurs pris en charge par chaque type, les règles de mise entre
guillemets et la pagination.

### Filtres de liste parent et enfant {#parent-child-list-filters}

Un workflow enfant démarre avec les attributs de recherche et le mémo de son
parent, puis peut faire ses propres upserts ; consultez
[Attributs de recherche et mémo](./child-workflows.md#child-metadata-inheritance).
Un filtre sur un attribut hérité correspond au parent et à chaque enfant qui
porte encore la valeur. Il n’existe pas de prédicat intégré limité aux racines
ou aux enfants : `ParentWorkflowId`, `RootWorkflowId` et `IsChildWorkflow` ne
sont pas des champs de requête, et enregistrer un attribut sous l’un de ces
noms ne le remplit pas. Pour distinguer les parents des enfants, faites
définir par l’enfant sa propre valeur, comme `IsChild = true`, ou lisez le
parent de l’exécution dans sa description.

## Valeurs datetime {#repair-datetime-search-attributes}

Le Server stocke une valeur `datetime` comme un instant UTC avec une précision
à la microseconde : `2026-10-08T12:34:56.123456+02:00` est stocké sous la
forme `2026-10-08T10:34:56.123456Z`. Envoyez les horodatages avec un décalage
explicite ou `Z` ; un horodatage sans décalage est lu comme UTC. Les filtres
comparent des instants ; des valeurs écrites avec des décalages différents se
comparent donc correctement.

## Continue-as-new {#continue-as-new}

Quand une exécution continue sous une nouvelle exécution, la nouvelle
exécution démarre avec les attributs de recherche et le mémo de l’ancienne, et
peut faire des upserts à partir de là. Une nouvelle tentative d’un workflow
enfant les conserve aussi. Consultez [Continue-As-New](./continue-as-new.md).

## Attributs de recherche et mémo {#search-attributes-vs-memo}

| | Attributs de recherche | Mémo |
| --- | --- | --- |
| Définition | Au démarrage et depuis le code de workflow | Au démarrage et depuis le code de workflow |
| Valeurs | Scalaires typés et listes de keywords | N’importe quelle valeur de charge utile |
| Indexé pour les filtres de liste | Oui, une fois enregistré | Non |
| Historique | `SearchAttributesUpserted` par upsert | `MemoUpserted` par upsert |

Pour les valeurs structurées qu’il suffit d’afficher, utilisez le
[mémo](./memo.md). Les applications Laravel embarquées existantes passent à ces
appels avec [Migrer depuis le paquet Laravel](/docs/laravel-adoption/).
