---
sidebar_position: 4
title: Transmettre des données
description: Transmettre des arguments aux workflows et aux activités et relire leurs résultats, avec le format de charge utile Avro partagé, sa limite de taille et ce qu’il faut garder hors de l’historique.
tags:
  - authoring
  - payloads
keywords:
  - arguments de workflow
  - arguments d’activité
  - charge utile durable workflow
---

import Tabs from '@theme/Tabs';
import TabItem from '@theme/TabItem';

# Transmettre des données {#passing-data}

Les workflows et les activités reçoivent des arguments et renvoient des
résultats. Chaque valeur qui passe par le Server, comme les arguments de
démarrage, les arguments et résultats d’activité, les signaux, les requêtes de
lecture et les mises à jour, est une charge utile : le SDK l’encode, le Server
la stocke dans l’historique, et un autre worker, dans n’importe quel langage,
la décode.

## Ce que le Server stocke {#what-the-server-stores}

- **Un seul format de charge utile.** Une charge utile est une enveloppe
  `{"codec": "avro", "blob": "..."}` autour d’une valeur du
  [schéma Avro Value](../polyglot/avro-value-protocol.md) partagé. Le schéma
  comprend null, booléen, entier 64 bits, double, octets, chaîne, liste et
  map à clés de type chaîne. Il distingue `7` de `7.0` et le texte des octets
  dans chaque SDK. Le Server refuse tout autre codec avec
  `unsupported_payload_codec`.
- **Les arguments sont positionnels.** Les arguments de démarrage et les
  arguments d’activité forment une seule liste encodée. Chaque élément est
  transmis au workflow ou à l’activité comme un argument, dans l’ordre. Un
  résultat est une seule valeur.
- **Pas d’objets du langage.** Les charges utiles ne transportent jamais
  d’objets PHP sérialisés, de pickles Python, de structs Go ni d’instances de
  classes JavaScript. Un SDK fait correspondre ses propres types aux types de
  valeurs partagés, et inversement.
- **Enregistrée une seule fois.** Une valeur est écrite dans l’historique
  quand elle est produite pour la première fois. La relecture la relit dans
  l’historique ; elle ne la redemande jamais au producteur.

Le Server limite la taille d’une charge utile à 2 Mio par défaut
(`DW_V2_LIMIT_PAYLOAD_SIZE_BYTES`) et la taille d’une requête à
`DW_MAX_PAYLOAD_BYTES`. Consultez [Taille de charge utile](../constraints/structural-limits.md#payload-size).

## Transmettre des arguments et lire le résultat {#pass-arguments-and-read-the-result}

Chaque exemple transmet un identifiant de commande et un identifiant de client
au workflow, les transmet à son tour à une activité, et lit le résultat du
workflow depuis le client.

<Tabs groupId="sdk-language">
<TabItem value="go" label="Go" default>

Un workflow ou une activité Go prend une structure d’entrée, qui circule comme
un seul argument de type map dont les clés sont ses balises `json`.

```go
package orders

import (
	"context"

	dw "go.durable-workflow.com/sdk"
	"go.durable-workflow.com/sdk/client"
	"go.durable-workflow.com/sdk/workflow"
)

type Greet struct {
	OrderID    string `json:"order_id"`
	CustomerID int64  `json:"customer_id"`
}

var (
	GreetCustomer = dw.Workflow[Greet, string]("orders.greet")
	BuildGreeting = dw.Activity[Greet, string]("orders.build-greeting")
)

func greetCustomer(ctx workflow.Context, input Greet) (string, error) {
	return workflow.CallActivity(ctx, BuildGreeting, input)
}

func StartGreeting(ctx context.Context, sdk *client.Client) (string, error) {
	handle, err := client.Start(ctx, sdk, GreetCustomer, client.StartOptions{
		WorkflowID: "greet-1042",
		TaskQueue:  "orders",
	}, Greet{OrderID: "1042", CustomerID: 7})
	if err != nil {
		return "", err
	}
	return handle.Result(ctx)
}
```

`sdk.StartNamed(ctx, name, options, arguments...)` transmet des arguments
positionnels à un workflow écrit avec un autre SDK. Consultez
[Paquets](https://go.durable-workflow.com/sdk/) pour la correspondance des valeurs.

</TabItem>
<TabItem value="php" label="PHP">

```php
<?php

use DurableWorkflow\Attribute\Workflow;
use DurableWorkflow\Client;
use DurableWorkflow\Worker\WorkflowContext;

final class GreetWorkflow
{
    #[Workflow('orders.greet')]
    public function run(WorkflowContext $context, string $orderId, int $customerId): string
    {
        return $context->activity('orders.build-greeting', [$orderId, $customerId]);
    }
}

$client = new Client(
    baseUri: getenv('DURABLE_WORKFLOW_SERVER_URL'),
    token: getenv('DURABLE_WORKFLOW_AUTH_TOKEN'),
);

$handle = $client->startWorkflow(
    workflowType: 'orders.greet',
    workflowId: 'greet-1042',
    taskQueue: 'orders',
    input: ['1042', 7],
);

$greeting = $handle->result(timeoutSeconds: 30);
```

Une chaîne PHP est du texte. Enveloppez les données binaires avec
`AvroBinaryValue::fromBytes()`, et envoyez une map vide explicite avec
`AvroMapValue::fromPairs([])` ; consultez le
[protocole Avro Value](../polyglot/avro-value-protocol.md#value-policy).

</TabItem>
<TabItem value="python" label="Python">

```python
from durable_workflow import Client, workflow


@workflow.defn(name="orders.greet")
class GreetWorkflow:
    def run(self, ctx, order_id, customer_id):
        return (yield ctx.schedule_activity("orders.build-greeting", [order_id, customer_id]))


async def start_greeting(client: Client) -> str:
    handle = await client.start_workflow(
        workflow_type="orders.greet",
        task_queue="orders",
        workflow_id="greet-1042",
        input=["1042", 7],
    )
    return await handle.result(timeout=30.0)
```

Consultez [Codec de charge utile](https://python.durable-workflow.com/guides/values/) pour les
types qui font l’aller-retour avec les autres SDK.

</TabItem>
<TabItem value="rust" label="Rust">

```rust
use durable_workflow::{json, Client, Value, Worker, WorkflowResultOptions};

pub fn register(worker: &mut Worker) {
    worker.register_workflow("orders.greet", |ctx, input| async move {
        // `input` is the argument list: ["1042", 7].
        ctx.activity("orders.build-greeting", input).await
    });
}

pub async fn start_greeting(client: &Client) -> durable_workflow::Result<Value> {
    let handle = client
        .start_workflow("orders.greet", "orders", "greet-1042", json!(["1042", 7]))
        .await?;
    handle.result(WorkflowResultOptions::default()).await
}
```

Un tuple transmis à `ctx.activity_typed` fournit les mêmes positions ;
consultez [Arguments d’activité positionnels](https://rust.durable-workflow.com/durable_workflow/guide/activities/index.html#more-than-one-argument)
et [Enveloppe de charge utile](https://rust.durable-workflow.com/durable_workflow/struct.PayloadEnvelope.html).

</TabItem>
<TabItem value="typescript" label="TypeScript">

```ts title="greet.ts"
import { Client } from '@durable-workflow/sdk/client';
import { defineActivity, defineWorkflow } from '@durable-workflow/sdk/workflow';

const buildGreeting = defineActivity<[orderId: string, customerId: number], string>('orders.build-greeting');

export const greet = defineWorkflow('orders.greet', async (ctx, orderId: string, customerId: number) => {
  return ctx.activity(buildGreeting, orderId, customerId);
});

export async function startGreeting(client: Client): Promise<string> {
  const handle = await client.start(greet, { workflowId: 'greet-1042', taskQueue: 'orders', args: ['1042', 7] });
  return handle.result();
}
```

`Date` et les autres instances de classe sont refusées avec une `CodecError` ;
envoyez une date sous forme de chaîne ISO 8601. Consultez
[Charges utiles](../polyglot/typescript.md#payloads).

</TabItem>
</Tabs>

## Garder les charges utiles petites {#keep-payloads-small}

Transmettez de petites valeurs. Plutôt que de transmettre un document
volumineux, écrivez-le dans une base de données, un cache ou un stockage
d’objets et transmettez sa clé ou son chemin. L’activité qui a besoin des
données les lit avec cette clé.

Quand l’application doit réellement faire transiter des octets volumineux par
l’historique, comme des documents, des médias ou des exports, activez le
[stockage externe des charges utiles](../features/external-payload-storage.md)
sur l’espace de noms. Le SDK téléverse les charges utiles qui dépassent le
seuil de l’espace de noms et enregistre à la place une référence vérifiable
dans l’historique, ce qui maintient la charge utile dans la
[limite structurelle `payload_size`](../constraints/structural-limits.md#payload-size).

## Transmettre des identifiants, pas des enregistrements {#pass-identifiers-not-records}

Transmettez la clé d’un enregistrement de base de données et chargez
l’enregistrement dans l’activité qui l’utilise, pas dans le code de workflow.
Le code de workflow est rejoué, et une requête exécutée de nouveau lors d’une
relecture ultérieure peut renvoyer des lignes différentes. Une activité
s’exécute une fois par tentative et son résultat est enregistré.

Si l’activité n’a besoin que de quelques champs, transmettez seulement ces
valeurs. L’historique conserve chaque argument et chaque résultat, et les
opérateurs peuvent les lire ; ne transmettez donc jamais d’identifiants de
connexion ni d’autres secrets. Pour rendre les valeurs métier illisibles par le
Server, utilisez la [protection des charges utiles](../polyglot/payload-protection.md).
