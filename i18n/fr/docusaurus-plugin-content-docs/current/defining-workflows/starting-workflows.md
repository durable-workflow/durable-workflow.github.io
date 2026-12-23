---
sidebar_position: 3
title: Démarrer un workflow
description: Démarrer un workflow depuis Go, PHP, Python, Rust ou TypeScript, choisir son identifiant, et décider de ce qui se passe quand cet identifiant est déjà utilisé.
tags:
  - client
  - workflow-id
keywords:
  - démarrer un workflow
  - identifiant de workflow
  - identifiant d’exécution
  - démarrage en double
---

import Tabs from '@theme/Tabs';
import TabItem from '@theme/TabItem';

# Démarrer un workflow {#starting-workflows}

Un client demande au Server de démarrer un workflow d’un certain type dans une
file de tâches. L’appel rend la main dès que le Server l’a enregistré. Aucun
worker n’a besoin d’être déjà en marche.

## Exemple {#start-a-workflow}

Chaque exemple démarre `orders.process` avec l’identifiant `order-1042` et
attend le résultat.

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

</TabItem>
</Tabs>

Les cinq SDK acceptent un [mémo](../features/memo.md), des [attributs de
recherche](../features/search-attributes.md) et des [limites de
temps](../features/timeouts.md) pour tout le workflow. Pour démarrer un workflow
et lui envoyer un signal en un seul appel, consultez
[Signaux](../features/signals.md#signal-with-start).

## Choisir un identifiant de workflow {#choosing-a-caller-supplied-id}

Nommez l’identifiant d’après l’objet du workflow, par exemple `order-1042`.
Quand votre programme ne sait pas si un démarrage a abouti, il peut renvoyer le
même démarrage sans créer un second workflow.

- Un identifiant compte de 1 à 128 caractères : lettres ASCII, chiffres, `.`,
  `_`, `-` et `:`.
- Il est unique sur tout le Server, pas seulement dans votre espace de noms. Si
  plusieurs applications partagent un Server, ajoutez un préfixe.
- Il n’est pas secret. Il apparaît dans Waterline, dans des adresses, des
  journaux et des exports. N’y mettez ni noms, ni adresses e-mail, ni jetons.

## Quand l’identifiant est déjà utilisé {#duplicate-policy}

| Politique de doublon | Un workflow avec cet identifiant est ouvert | Il est terminé |
| --- | --- | --- |
| `fail` (par défaut) | Le démarrage est refusé. | Le démarrage est refusé. |
| `use-existing` | Vous obtenez le workflow ouvert. Votre nouvelle entrée est ignorée. | Le démarrage est refusé. |

Un identifiant de workflow ne redevient pas libre quand le workflow est terminé.
Utilisez-en un nouveau, comme `order-1042-retry`.

Le refus indique `instance_already_started`. En Python, c’est l’exception
`WorkflowAlreadyStarted`. Les autres SDK rapportent la raison du Server dans
leur erreur habituelle.

## Identifiant de workflow et identifiant d’exécution {#instance-ids-and-run-ids}

L’identifiant de workflow reste le même pendant toute la vie d’un workflow. Un
workflow peut avoir plusieurs exécutions, l’une après l’autre, car
[continue-as-new](../features/continue-as-new.md) termine une exécution et
démarre la suivante. Le Server donne à chaque exécution son propre identifiant.

Les signaux, requêtes de lecture, mises à jour et annulations vont à l’exécution
la plus récente quand vous ne donnez que l’identifiant de workflow. C’est
presque toujours ce que vous voulez. Utilisez un identifiant d’exécution pour
examiner une exécution précise.

Un workflow et ses activités peuvent lire les deux :

| SDK | Dans un workflow | Dans une activité |
| --- | --- | --- |
| Go | `ctx.WorkflowID()`, `ctx.RunID()` | `worker.ActivityInfoFromContext(ctx)` `.WorkflowID`, `.RunID` |
| PHP | `$context->workflowId`, `$context->runId` | `$context->workflowId`, `$context->runId` |
| Python | `ctx.workflow_id`, `ctx.run_id` | `activity.context().info` `.workflow_id`, `.run_id` |
| Rust | `ctx.workflow_identity()?` `.workflow_id`, `.run_id` | `ctx.workflow_id()`, `ctx.run_id()` |
| TypeScript | `ctx.workflowId`, `ctx.runId` | `ctx.info.workflowId`, `ctx.info.runId` |

## Autres refus {#what-the-server-records-and-refuses}

| Raison | Que faire |
| --- | --- |
| `workflow_id_reserved_in_namespace` | Un autre espace de noms utilise cet identifiant. Choisissez-en un autre. |
| `task_queue_draining` | Tous les workers de la file sont sur le point de s’arrêter. Démarrez un nouveau worker ou réessayez plus tard. |
| `payload_too_large` | Passez un identifiant ou un lien à la place des données. Consultez [Transmettre des données](./passing-data.md). |
| Statut `422` | La réponse nomme le champ incorrect. |
