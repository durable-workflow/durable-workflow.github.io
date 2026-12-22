---
sidebar_position: 3
title: Démarrer des workflows
description: Démarrer un workflow sur le Durable Workflow Server depuis le client Go, PHP, Python, Rust ou TypeScript, avec un identifiant de workflow, une file de tâches, des arguments, une politique de doublon, un mémo, des attributs de recherche et des délais d’expiration.
tags:
  - authoring
  - workflow-start
  - visibility
keywords:
  - démarrer un workflow
  - politique de doublon de workflow
  - options de démarrage durable workflow
---

import Tabs from '@theme/Tabs';
import TabItem from '@theme/TabItem';

# Démarrer des workflows {#starting-workflows}

Un client démarre un workflow en demandant au Server de créer une exécution
d’un type de workflow enregistré dans une file de tâches. Le démarrage rend la
main dès que le Server a enregistré l’exécution. Il n’attend pas de worker.
N’importe quel worker qui interroge la file et enregistre le type exécute le
workflow.

## Ce que le Server enregistre et refuse {#what-the-server-records-and-refuses}

Un démarrage est un `POST /api/workflows` sur le
[plan de contrôle](../polyglot/server-api-reference.md#workflow-control-plane).
Quand il est accepté, le Server, dans une seule transaction :

- réserve l’identifiant de workflow dans l’espace de noms, ou en génère un
  quand la requête n’en nomme aucun ;
- crée la première exécution avec un nouvel identifiant d’exécution et le
  statut `pending` ;
- enregistre la commande de démarrage et les événements d’historique
  `StartAccepted` et `WorkflowStarted`, avec le type, la file de tâches, les
  arguments encodés, le mémo, les attributs de recherche et les échéances ;
- crée la première tâche de workflow dans la file de tâches.

La réponse contient `workflow_id`, `run_id` et un `outcome` : `started_new`,
ou `returned_existing_active` quand la politique de doublon a renvoyé une
exécution déjà ouverte.

Le Server refuse un démarrage et ne crée aucune exécution quand :

| Refus | Statut et `reason` |
| --- | --- |
| L’identifiant de workflow est déjà utilisé et la [politique de doublon](#duplicate-policy) refuse le démarrage. | `409`, `instance_already_started`. Le refus est aussi enregistré comme événement `StartRejected` sur l’exécution existante. |
| L’identifiant de workflow est réservé dans un autre espace de noms. | `409`, `workflow_id_reserved_in_namespace` |
| Tous les workers actifs de la file de tâches sont en cours de drainage. | `409`, `task_queue_draining` |
| Un champ est invalide, par exemple un identifiant de workflow qui enfreint les [règles d’identifiant](./workflow-id.md#user-defined-instance-ids), une politique de doublon inconnue ou une valeur d’attribut de recherche qui ne correspond pas à son type enregistré. | `422` avec les champs en erreur |
| Le corps de la requête dépasse la limite de charge utile. | `413`, `payload_too_large` |

## Politique de doublon {#duplicate-policy}

`duplicate_policy` décide de ce qui se passe quand l’identifiant de workflow
est déjà utilisé. Les deux politiques créent une exécution quand l’identifiant
est inutilisé.

| Politique | L’identifiant a une exécution ouverte | L’exécution de l’identifiant est fermée |
| --- | --- | --- |
| `fail` (par défaut) | Refuser le démarrage. | Refuser le démarrage. |
| `use-existing` | Renvoyer l’exécution ouverte sans en démarrer une autre. Ses arguments d’origine restent en vigueur. | Refuser le démarrage. |

Aucune politique ne rouvre une exécution fermée ni ne remplace une exécution.
Utilisez un nouvel identifiant de workflow pour une nouvelle exécution.

Le Server enregistre un tel démarrage sur l’exécution existante : un démarrage
refusé comme
[`StartRejected`](../polyglot/history-events.md#startrejected), et un démarrage
auquel `use-existing` répond par l’exécution ouverte comme un second
[`StartAccepted`](../polyglot/history-events.md#startaccepted). Aucun des deux ne
donne de tâche de workflow à l’exécution.

:::note SDK TypeScript, versions antérieures à 0.4.6

Passez à la version 0.4.7 ou ultérieure. Jusqu’à la version 0.4.5 incluse, un
démarrage refusé arrête l’exécution ouverte : ses tâches de workflow échouent à
partir de ce moment. En attendant la mise à niveau, utilisez `use-existing`, qui
ne refuse pas le démarrage tant que l’exécution est ouverte.

Après la mise à niveau, les exécutions arrêtées pendant une attente reprennent
d’elles-mêmes. Celles dont une tâche de workflow était en cours quand le
démarrage a été refusé nécessitent en plus `handle.repair()`.

:::

## Démarrer un workflow {#start-a-workflow}

Chaque exemple démarre `orders.process` avec l’identifiant de workflow
`order-1042` dans la file de tâches `orders`, puis attend le résultat.

<Tabs groupId="sdk-language">
<TabItem value="go" label="Go" default>

```go
package orders

import (
	"context"
	"os"
	"time"

	dw "go.durable-workflow.com/sdk"
	"go.durable-workflow.com/sdk/client"
)

type Order struct {
	ID     string
	Amount int64
}

var ProcessOrder = dw.Workflow[Order, string]("orders.process")

func StartOrder(ctx context.Context) (string, error) {
	sdk, err := client.New(client.Config{
		Endpoint: os.Getenv("DURABLE_WORKFLOW_SERVER_URL"),
		Token:    os.Getenv("DURABLE_WORKFLOW_AUTH_TOKEN"),
	})
	if err != nil {
		return "", err
	}
	handle, err := client.Start(ctx, sdk, ProcessOrder, client.StartOptions{
		WorkflowID:       "order-1042",
		TaskQueue:        "orders",
		ExecutionTimeout: 24 * time.Hour,
		DuplicatePolicy:  client.DuplicatePolicyUseExisting,
		Memo:             map[string]any{"source": "checkout"},
	}, Order{ID: "1042", Amount: 1999})
	if err != nil {
		return "", err
	}
	return handle.Result(ctx)
}
```

`client.StartOptions` prend aussi `RunTimeout` et `SearchAttributes`, et
`handle.StartOutcome` indique si le démarrage a créé une exécution ou renvoyé
une exécution ouverte. Un démarrage refusé renvoie une `*client.Error` dont le
`Code` est la `reason` du Server. `sdk.StartNamed` démarre un workflow par son
nom avec des arguments positionnels. Consultez
[Options de démarrage](../polyglot/go.md#start-options) dans le guide du SDK
Go.

</TabItem>
<TabItem value="php" label="PHP">

```php
<?php

use DurableWorkflow\Client;

$client = new Client(
    baseUri: getenv('DURABLE_WORKFLOW_SERVER_URL'),
    token: getenv('DURABLE_WORKFLOW_AUTH_TOKEN'),
);

$handle = $client->startWorkflow(
    workflowType: 'orders.process',
    workflowId: 'order-1042',
    taskQueue: 'orders',
    input: ['1042', 1999],
    executionTimeoutSeconds: 86400,
    duplicatePolicy: 'use-existing',
    memo: ['source' => 'checkout'],
);

$receipt = $handle->result(timeoutSeconds: 60);
```

`startWorkflow()` prend aussi `runTimeoutSeconds` et `searchAttributes`. Un
démarrage refusé lève une `ServerException` dont la `reason` est celle du
Server. Consultez [Démarrer et inspecter un workflow](../polyglot/php.md#start-and-inspect-a-workflow).

</TabItem>
<TabItem value="python" label="Python">

```python
import asyncio
import os

from durable_workflow import Client


async def main():
    async with Client(
        os.environ["DURABLE_WORKFLOW_SERVER_URL"],
        token=os.environ["DURABLE_WORKFLOW_AUTH_TOKEN"],
    ) as client:
        handle = await client.start_workflow(
            workflow_type="orders.process",
            task_queue="orders",
            workflow_id="order-1042",
            input=["1042", 1999],
            execution_timeout_seconds=86400,
            duplicate_policy="use-existing",
            memo={"source": "checkout"},
        )
        receipt = await handle.result(timeout=60.0)
        print(receipt)


asyncio.run(main())
```

`start_workflow()` prend aussi `run_timeout_seconds` et `search_attributes`.
Un démarrage en doublon refusé lève `WorkflowAlreadyStarted`. Consultez
[Opérations sur les workflows](../polyglot/python.md#workflow-operations).

</TabItem>
<TabItem value="rust" label="Rust">

```rust
use durable_workflow::{
    json, Client, OpenRunPolicy, SearchAttributeUpdate, WorkflowResultOptions, WorkflowStartOptions,
};

#[tokio::main]
async fn main() -> Result<(), Box<dyn std::error::Error>> {
    let client = Client::builder(std::env::var("DURABLE_WORKFLOW_SERVER_URL")?)
        .token(std::env::var("DURABLE_WORKFLOW_AUTH_TOKEN").ok())
        .build()?;

    let receipt = client
        .start_workflow_with_duplicate_policy(
            "orders.process",
            "orders",
            "order-1042",
            WorkflowStartOptions::new()
                .execution_timeout_seconds(86_400)
                .memo("source", "checkout")
                .search_attributes(SearchAttributeUpdate::new().keyword("CustomerTier", "gold")?),
            OpenRunPolicy::UseExisting,
            json!(["1042", 1999]),
        )
        .await?;
    let result = receipt.workflow.result(WorkflowResultOptions::default()).await?;
    println!("{:?} {result}", receipt.outcome);
    Ok(())
}
```

`Client::start_workflow` démarre avec la politique `fail` par défaut du
Server, et `start_workflow_with_options` ajoute les délais d’expiration
d’exécution et de run, le mémo et les attributs de recherche. Une
suppression d’attribut de recherche est refusée avant l’envoi du démarrage.
Un démarrage refusé renvoie `Error::Http` avec le statut `409`. Consultez
[Démarrer avec des délais d’expiration de workflow appliqués par le serveur](../polyglot/rust.md#start-with-server-enforced-workflow-timeouts).

</TabItem>
<TabItem value="typescript" label="TypeScript">

```ts title="start.ts"
import { Client } from '@durable-workflow/sdk/client';

const client = new Client({
  endpoint: process.env.DURABLE_WORKFLOW_SERVER_URL ?? 'http://localhost:8080',
  token: process.env.DURABLE_WORKFLOW_AUTH_TOKEN,
});

const handle = await client.start('orders.process', {
  workflowId: 'order-1042',
  taskQueue: 'orders',
  args: ['1042', 1999],
  executionTimeoutSeconds: 86_400,
  duplicatePolicy: 'use-existing',
  memo: { source: 'checkout' },
});
console.log(handle.startOutcome, await handle.result());
```

`client.start()` prend une référence `defineWorkflow` ou un nom de type, ainsi
que `runTimeoutSeconds`, `businessKey` et `searchAttributes`. Un démarrage
refusé lève une `ServerError` dont la `reason` est celle du Server. Consultez
[Démarrer un workflow avec le client](../polyglot/typescript.md#client).

</TabItem>
</Tabs>

## Options de démarrage par SDK {#start-options-by-sdk}

| Champ de démarrage | Go | PHP | Python | Rust | TypeScript |
| --- | --- | --- | --- | --- | --- |
| `workflow_id`, `task_queue`, arguments | Oui | Oui | Oui | Oui | Oui |
| `duplicate_policy` | Oui | Oui | Oui | Oui | Oui |
| `execution_timeout_seconds`, `run_timeout_seconds` | Oui | Oui | Oui | Oui | Oui |
| `memo` | Oui | Oui | Oui | Oui | Oui |
| `search_attributes` | Oui | Oui | Oui | Oui | Oui |
| `business_key` | Non | Non | Non | Non | Oui |

Chaque client SDK exige un identifiant de workflow. Un appelant HTTP direct
peut l’omettre et lire l’identifiant généré dans la réponse. Consultez
[Identifiant de workflow](./workflow-id.md) pour savoir comment le choisir,
[Transmettre des données](./passing-data.md) pour les arguments, et
[Délais d’expiration](../features/timeouts.md), [Mémo](../features/memo.md) et
[Attributs de recherche](../features/search-attributes.md) pour ces champs.

Pour démarrer un workflow et lui remettre un signal en une seule requête,
utilisez signal-with-start ; consultez [Signaux](../features/signals.md).
