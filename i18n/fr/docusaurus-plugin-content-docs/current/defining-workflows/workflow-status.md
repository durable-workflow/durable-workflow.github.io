---
sidebar_position: 5
title: Statut du workflow
description: Les statuts d’exécution, catégories de statut et raisons de fermeture qu’enregistre le Durable Workflow Server, et comment lire le statut d’une exécution et attendre son résultat depuis chaque SDK.
tags:
  - authoring
  - visibility
keywords:
  - statut de workflow
  - raison de fermeture
  - catégorie de statut
---

import Tabs from '@theme/Tabs';
import TabItem from '@theme/TabItem';
import ThemedImage from '@site/src/components/ThemedImage';

# Statut du workflow {#workflow-status}

Le Server conserve un statut pour chaque exécution. Décrire un workflow renvoie
le statut de son exécution en cours, et décrire une exécution par son
identifiant d’exécution renvoie le statut de cette exécution.

## Valeurs de statut {#status-values}

| Statut | Signification | Catégorie de statut |
| --- | --- | --- |
| `pending` | L’exécution a une tâche de workflow prête à être réclamée par un worker. | `running` |
| `running` | Une tâche de workflow est attribuée à un worker sous bail. | `running` |
| `waiting` | L’exécution est bloquée sur une étape durable, comme une activité, un temporisateur, un signal ou une condition. | `running` |
| `completed` | Le workflow a renvoyé un résultat, ou a continué sous une nouvelle exécution. | `completed` |
| `failed` | Le workflow a échoué, ou un délai d’expiration de run ou d’exécution l’a fermé. | `failed` |
| `cancelled` | Une commande d’annulation acceptée a fermé l’exécution. | `failed` |
| `terminated` | Une commande de terminaison acceptée a fermé l’exécution. | `failed` |

`pending`, `running` et `waiting` sont ouverts ; les quatre autres sont
terminaux. Une exécution terminale ne se rouvre jamais. La réponse describe
indique aussi `status_bucket` et `is_terminal`.

Une exécution fermée a aussi une `closed_reason` :

| `closed_reason` | Statut |
| --- | --- |
| `completed` | `completed` |
| `continued` | `completed` : l’exécution a [continué sous une nouvelle exécution](/docs/features/continue-as-new) du même identifiant de workflow. |
| `failed` | `failed` |
| `timed_out` | `failed` : un [délai d’expiration de run ou d’exécution](/docs/features/timeouts) a expiré. |
| `cancelled` | `cancelled` |
| `cleanup_timed_out` | `cancelled` : la limite de temps de son nettoyage était écoulée. |
| `cleanup_failed` | `cancelled` : son nettoyage s’est terminé par une erreur. La réponse sur l’exécution la contient dans `cleanup_failure`. |
| `terminated` | `terminated` |

Une exécution qui a continué sous une nouvelle exécution est `completed` avec
la raison `continued` ; une liste l’affiche donc dans la catégorie completed,
tandis que la raison indique aux opérateurs que le workflow s’est poursuivi.
Relisez l’identifiant de workflow pour atteindre la nouvelle exécution.

## Machine à états {#state-machine}

<ThemedImage
  lightSrc="https://mermaid.ink/img/pako:eNpdksFShTAMRX8l06UjG5csXPkHLq2LSMOz80rKtOljnDf8u2lBUboh3HsPTVruZoiOTA8mCwq9eLwknLrbk2XQ1USwJs7E1gBmqBXcN7eut4d36LpnUNl5vhzGLjQzFWate0BYYrpSgkCYKYN8UlPGEBcQzNeD35nGL-il8TWvRhO0F9YPupLwI5C2SvNB78Tf1ja6xiBRjuFGecuv2-NnkjphXydPAjgMNAu5LdFmr5EhTnMg1fuj-0RSEmtTSW3WzYvOpwfGtJzoEX34h1ahgeInhWKR837IA4UGbeXJF0qTZ2wN_daWzSOYSV_Ru3rD7das0VOYyKpgjaMRSxBrLK81jEXi6xcPakoqpEqZ3fFb7PL6DS-PuMA?type=png"
  darkSrc="https://mermaid.ink/img/pako:eNpdkrFSwzAMhl9F55GjC2MGJt6AETOIWC2-OnJOlpvjen13ZCcQqJco__9_sWTn6sYcyA3giqLSS8ST4HS4PHkGW10E7_JM7B1ggVbBdXXbent4h8PhGUwOkU-7sQndlMps9QAIS5YzCSTCQgX0k7pyTHkBxXLe-Y3p_IJRO9_yZnTBemH7YKiCH4msVZp3eiP-trbSLQZCJacLlTV_Wx8_k7QJhza5KOA40qwU1kSfvUXGPM2JTB_27oW0CltTYjbb5tXmswNjWu7oI8b0D21CBzVOBuWq9_shj5Q6tJZ3vpJMkbE39Ft7do_gJnvFGNoN91vzzk5hIm-CdwHl7J3nW0ti1fz6xaM5KpVMqXPY_4lNvn0D-s63fQ?type=png"
  lightLink="https://mermaid.live/edit#pako:eNpdksFShTAMRX8l06UjG5csXPkHLq2LSMOz80rKtOljnDf8u2lBUboh3HsPTVruZoiOTA8mCwq9eLwknLrbk2XQ1USwJs7E1gBmqBXcN7eut4d36LpnUNl5vhzGLjQzFWate0BYYrpSgkCYKYN8UlPGEBcQzNeD35nGL-il8TWvRhO0F9YPupLwI5C2SvNB78Tf1ja6xiBRjuFGecuv2-NnkjphXydPAjgMNAu5LdFmr5EhTnMg1fuj-0RSEmtTSW3WzYvOpwfGtJzoEX34h1ahgeInhWKR837IA4UGbeXJF0qTZ2wN_daWzSOYSV_Ru3rD7das0VOYyKpgjaMRSxBrLK81jEXi6xcPakoqpEqZ3fFb7PL6DS-PuMA"
  darkLink="https://mermaid.live/edit#pako:eNpdkrFSwzAMhl9F55GjC2MGJt6AETOIWC2-OnJOlpvjen13ZCcQqJco__9_sWTn6sYcyA3giqLSS8ST4HS4PHkGW10E7_JM7B1ggVbBdXXbent4h8PhGUwOkU-7sQndlMps9QAIS5YzCSTCQgX0k7pyTHkBxXLe-Y3p_IJRO9_yZnTBemH7YKiCH4msVZp3eiP-trbSLQZCJacLlTV_Wx8_k7QJhza5KOA40qwU1kSfvUXGPM2JTB_27oW0CltTYjbb5tXmswNjWu7oI8b0D21CBzVOBuWq9_shj5Q6tJZ3vpJMkbE39Ft7do_gJnvFGNoN91vzzk5hIm-CdwHl7J3nW0ti1fz6xaM5KpVMqXPY_4lNvn0D-s63fQ"
  alt="Machine à états d’une exécution de workflow : un démarrage crée une exécution pending ; une exécution pending passe à running quand un worker prend sa tâche de workflow sous bail, à waiting pendant qu’elle attend une étape durable, et de nouveau à pending quand l’étape se résout ; une exécution ouverte se ferme en completed, failed, cancelled ou terminated."
/>

## Lire le statut d’une exécution {#read-a-runs-status}

Chaque exemple décrit l’exécution en cours de `order-1042`, puis attend son
résultat jusqu’à 20 secondes. Un délai d’observation interrompt seulement
l’attente de l’appelant. Il n’annule pas le workflow, et un autre appelant peut
le décrire de nouveau plus tard avec le même identifiant de workflow.

<Tabs groupId="sdk-language">
<TabItem value="go" label="Go" default>

```go
package orders

import (
	"context"
	"fmt"
	"time"

	dw "go.durable-workflow.com/sdk"
	"go.durable-workflow.com/sdk/client"
)

func Observe(ctx context.Context, sdk *client.Client) (string, error) {
	handle, err := client.SelectWorkflow[string](ctx, sdk, "order-1042")
	if err != nil {
		return "", err
	}
	description, err := handle.Describe(ctx)
	if err != nil {
		return "", err
	}
	if description.Status == dw.RunStatusCompleted && description.ClosedReason == dw.ClosedReasonContinued {
		return "", fmt.Errorf("run %s continued as new", description.RunID)
	}
	wait, cancel := context.WithTimeout(ctx, 20*time.Second)
	defer cancel()
	return handle.Result(wait)
}
```

`client.SelectWorkflow` lie la référence à l’exécution en cours, et `Result`
lit cette exécution. Il renvoie une erreur pour une exécution fermée sans
s’être terminée avec succès. Consultez
[Démarrer un workflow avec le client](https://go.durable-workflow.com/sdk/client/).

</TabItem>
<TabItem value="php" label="PHP">

```php
<?php

use DurableWorkflow\Client;

$client = new Client(
    baseUri: getenv('DURABLE_WORKFLOW_SERVER_URL'),
    token: getenv('DURABLE_WORKFLOW_AUTH_TOKEN'),
);

$handle = $client->workflowHandle('order-1042');
$execution = $handle->describe();

echo "{$execution->runId} {$execution->status} {$execution->statusBucket}\n";

$result = $handle->result(timeoutSeconds: 20);
```

`WorkflowHandle` suit l’exécution en cours après continue-as-new. Ses méthodes
`describeSelectedRun()` et `resultOfSelectedRun()` restent sur une seule
exécution. Une exécution qui a échoué, a été annulée ou a été terminée lève
`WorkflowFailed`, `WorkflowCancelled` ou `WorkflowTerminated`.
`WorkflowTimedOut` signifie que l’exécution a expiré ou que l’attente a
expiré.

</TabItem>
<TabItem value="python" label="Python">

```python
from durable_workflow import Client


async def observe(client: Client):
    handle = client.get_workflow_handle("order-1042")
    execution = await handle.describe()
    print(execution.run_id, execution.status)
    return await handle.result(timeout=20.0)
```

`result()` lève `WorkflowFailed`, `WorkflowCancelled` ou
`WorkflowTerminated` pour une exécution fermée sans s’être terminée avec
succès, `WorkflowTimedOut` pour un délai d’expiration de run ou d’exécution, et
`TimeoutError` quand l’attente expire. Consultez
[Opérations sur les workflows](https://python.durable-workflow.com/guides/errors/#what-a-client-gets).

</TabItem>
<TabItem value="rust" label="Rust">

```rust
use std::time::Duration;

use durable_workflow::{Client, Value, WorkflowResultOptions};

pub async fn observe(client: &Client) -> durable_workflow::Result<Value> {
    let handle = client.workflow_handle("order-1042", None);
    let description = handle.describe().await?;
    println!(
        "{} {} terminal={}",
        description.run_id.as_deref().unwrap_or_default(),
        description.status.as_deref().unwrap_or("unknown"),
        description.is_terminal(),
    );

    let mut options = WorkflowResultOptions::default();
    options.timeout = Duration::from_secs(20);
    handle.result(options).await
}
```

`describe()` lit l’exécution en cours ; `describe_selected_run()` lit
l’exécution que détient la référence. Consultez
[Annuler, terminer et gérer les issues terminales](https://rust.durable-workflow.com/durable_workflow/enum.Error.html).

</TabItem>
<TabItem value="typescript" label="TypeScript">

```ts title="observe.ts"
import { Client } from '@durable-workflow/sdk/client';

export async function observe(client: Client): Promise<unknown> {
  const handle = client.handle('order-1042');
  const description = await handle.describe();
  console.log(description.runId, description.status, description.closedReason, description.isTerminal);
  return handle.result({ timeoutMs: 20_000 });
}
```

`handle.result()` suit continue-as-new jusqu’à l’exécution finale, sauf si
`followContinueAsNew: false` est défini, et lève `WorkflowFailedError` ou
`WorkflowClosedError` quand l’exécution ne s’est pas terminée avec succès.
Consultez [`handle.result()`](https://typescript.durable-workflow.com/api/sdk/client/WorkflowHandle/#result).

</TabItem>
</Tabs>

## Lister les exécutions par statut {#list-runs-by-status}

`GET /api/workflows` liste les exécutions d’un espace de noms. Son filtre
`status` accepte une catégorie, `running`, `completed` ou `failed`, ou les
valeurs exactes `cancelled` ou `terminated`. Le
[langage de requête de visibilité](../polyglot/visibility-query-language.md)
filtre par statut, type, date et attributs de recherche.

| SDK | Lister les workflows |
| --- | --- |
| Go | `sdk.ListWorkflows` pour une page, `sdk.Workflows` pour toutes les pages ; consultez [Lister les workflows](https://go.durable-workflow.com/sdk/client/#Client.ListWorkflows) |
| PHP | `Client::listWorkflows()` pour une page, `Client::iterateWorkflows()` pour toutes les pages ; consultez [Pages de liste de workflows et d’historique](https://php.durable-workflow.com/getting-started/client-setup/#read-complete-lists-and-histories) |
| Python | `client.list_workflows()` pour une page, `client.iter_workflows()` pour toutes les pages ; consultez [Pages de liste de workflows et d’historique](https://python.durable-workflow.com/guides/client/#list-workflows) |
| Rust | `Client::list_workflows` pour une page, `Client::iter_workflows` pour toutes les pages ; consultez [Listes de workflows et historique complet d’une exécution](https://rust.durable-workflow.com/durable_workflow/guide/operations/index.html#find-runs-and-read-their-history) |
| TypeScript | `client.listWorkflows()` pour une page, `client.workflows()` pour toutes les pages ; consultez [`client.listWorkflows()`](https://typescript.durable-workflow.com/api/sdk/client/Client/#listworkflows) |
