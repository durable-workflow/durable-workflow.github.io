---
sidebar_position: 18
title: Flux de messages
description: Ajouter des messages ordonnés et dédupliqués à un workflow sur le Durable Workflow Server et les recevoir par lots dans le code de workflow Go, PHP, Python, Rust et TypeScript, à travers les redémarrages de workers et continue-as-new.
tags:
  - message-streams
  - workflows
  - continue-as-new
  - AI
keywords:
  - flux de messages
  - boîte de réception de workflow
  - messages de workflow ordonnés
  - messages de workflow répétés
---

import Tabs from '@theme/Tabs';
import TabItem from '@theme/TabItem';

# Flux de messages {#message-streams}

Un flux de messages est une boîte de réception nommée et ordonnée sur un
workflow. Un producteur ajoute des messages, chacun avec son propre
identifiant de message, et le code de workflow les reçoit dans l’ordre, par
lots. Le Server attribue les positions, élimine les doublons et conserve la
place du workflow dans le flux, même quand le workflow continue sous une
nouvelle exécution. Utilisez un flux pour une série répétée d’entrées, comme
les tours d’une conversation, des événements provenant d’un autre système ou
les réponses d’une personne. Utilisez un [signal](./signals.md) pour un
événement unique et une [mise à jour](./updates.md) quand l’émetteur a besoin
d’un résultat.

Les flux de messages acheminent des entrées vers un workflow. Pour publier la
sortie d’un workflow à destination de lecteurs, utilisez les
[flux de workflow](../polyglot/workflow-streams.md).

## Ce que le Server enregistre et refuse {#what-the-server-records-and-refuses}

Un message est ajouté avec
`POST /api/workflows/{workflowId}/message-streams/{streamName}/messages`. Le
corps contient un `message_id` et les arguments du message dans `input`. Le
flux appartient à l’identifiant de workflow, pas à une exécution particulière.

Quand le Server accepte un message, il :

- lui attribue la position suivante du flux, à partir de 1 ;
- l’enregistre comme une remise à l’exécution en cours du workflow, dans la
  même transaction, et réveille l’exécution ;
- répond `202` avec `outcome: "accepted"`, la `position` et la
  `cursor_position` du flux.

Le Server conserve le curseur : la position la plus élevée que le workflow a
consommée. Quand le code de workflow reçoit un lot, la complétion suivante du
worker fait avancer le curseur et le Server enregistre un événement
`MessageCursorAdvanced`. Les positions, les messages en attente, le curseur et
une attente ouverte sont des lignes de base de données ; ils survivent donc au
remplacement des workers et aux redémarrages du Server.

Les ajouts avec un `message_id` déjà présent dans le flux ne sont pas remis
une seconde fois :

| Ajout | Résultat |
| --- | --- |
| Même `message_id`, même charge utile | `200`, `outcome: "duplicate"`, la position d’origine. Rien n’est remis une seconde fois. |
| Même `message_id`, charge utile différente | `409`, `reason: "message_identity_conflict"`, la position d’origine. |

Le Server refuse un ajout quand :

| Refus | Statut et `reason` |
| --- | --- |
| Aucun workflow ne porte cet identifiant dans l’espace de noms. | `404`, `instance_not_found` |
| L’exécution en cours du workflow est fermée. | `409`, `run_not_active` |
| Le nom du flux ne compte pas de 1 à 128 caractères parmi `A-Z`, `a-z`, `0-9`, `.`, `_`, `:` ou `-`. | `422`, avec `stream_name` |
| Le `message_id` est absent, ou ne compte pas de 1 à 191 caractères du même ensemble. | `422`, avec `message_id` |
| L’exécution détient déjà `pending_signal_count` signaux non appliqués, messages compris, ou le message dépasse `payload_size`. | `409`, `structural_limit_exceeded`, avec `limit_kind` (`pending_signal_count` ou `payload_size`), `current_value`, `configured_limit` et `message`. Consultez les [limites structurelles](../constraints/structural-limits.md#pending-signals-and-updates) |

Les messages circulent comme des signaux portant le nom réservé
`__durable_workflow_message_stream` ; la limite de signaux en attente les
compte donc, et un client ne peut pas envoyer ce nom comme signal ordinaire.
Le code de workflow ne déclare pas les flux.

`GET /api/workflows/{workflowId}/message-streams` liste les flux du workflow,
et `.../message-streams/{streamName}` en affiche un. Chaque entrée contient
`last_position`, `cursor_position`, `pending_count`, l’éventuelle attente
ouverte, les nombres d’ajouts en doublon et mal formés, ainsi que l’issue et
l’identifiant de message du dernier ajout. Les diagnostics n’incluent jamais
les charges utiles.

## Ajouter et recevoir des messages {#append-and-receive-messages}

Chaque exemple reçoit jusqu’à dix messages du flux `order-events` et ajoute un
message d’identifiant `order-event:77`.

<Tabs groupId="sdk-language">
<TabItem value="go" label="Go" default>

```go
package orders

import (
	"context"

	dw "go.durable-workflow.com/sdk"
	"go.durable-workflow.com/sdk/client"
	"go.durable-workflow.com/sdk/workflow"
)

type OrderEvent struct {
	SKU      string `json:"sku"`
	Quantity int    `json:"quantity"`
}

type Received struct {
	MessageID string `json:"message_id"`
	Position  int64  `json:"position"`
}

var OrderEvents = dw.MessageStream[OrderEvent]("order-events")

var OrderInbox = dw.Workflow[dw.Unit, []Received]("orders.message-inbox")

func orderInbox(ctx workflow.Context, _ dw.Unit) ([]Received, error) {
	// Waits for at least one message, then returns up to ten in position order.
	messages, err := workflow.ReceiveMessages(ctx, OrderEvents, 10)
	if err != nil {
		return nil, err
	}
	received := make([]Received, 0, len(messages))
	for _, message := range messages {
		received = append(received, Received{MessageID: message.MessageID, Position: message.Position})
	}
	return received, nil
}

func appendEvent(ctx context.Context, sdk *client.Client) error {
	handle, err := client.SelectWorkflow[[]Received](ctx, sdk, "order-1042")
	if err != nil {
		return err
	}
	appended, err := client.AppendMessage(ctx, handle, OrderEvents, "order-event:77", OrderEvent{SKU: "sku-1", Quantity: 2})
	if err != nil {
		return err
	}
	_ = appended.Position // appended.Duplicate is true for a repeated message ID
	return nil
}
```

`workflow.ReceiveMessage` renvoie un seul message. Chaque `workflow.Message`
contient le `MessageID`, la `Position` et l’`Input` typé. Une réception exige un
Server qui annonce `message_streams` et un worker sans `Protector` de charge
utile ; sinon, elle fait échouer la tâche de workflow avec
`message_streams_unavailable`. Consultez [Flux de
messages](https://go.durable-workflow.com/sdk/workflow/#ReceiveMessage) dans la
documentation Go.

</TabItem>
<TabItem value="php" label="PHP">

```php
<?php

use DurableWorkflow\Attribute\Workflow;
use DurableWorkflow\Client;
use DurableWorkflow\Worker\MessageStreamMessage;
use DurableWorkflow\Worker\WorkflowContext;

final class OrderInboxWorkflow
{
    #[Workflow('orders.message-inbox')]
    public function run(WorkflowContext $context): array
    {
        // Waits for at least one message, then returns up to ten in position order.
        $messages = $context->messageStream('order-events')->receive(maxItems: 10);

        return array_map(
            static fn (MessageStreamMessage $message): array => [
                'message_id' => $message->messageId,
                'position' => $message->position,
            ],
            $messages,
        );
    }
}

$client = new Client(
    baseUri: getenv('DURABLE_WORKFLOW_SERVER_URL'),
    token: getenv('DURABLE_WORKFLOW_AUTH_TOKEN'),
);

$receipt = $client->appendMessageStream(
    'order-1042',
    'order-events',
    'order-event:77',
    [['sku' => 'sku-1', 'quantity' => 2]],
);
```

`receiveOne()` renvoie un seul message. Chaque `MessageStreamMessage` contient
le `messageId`, la `position` et les `arguments`. La méthode `appendMessage()`
d’une référence de workflow ajoute un message au workflow qu’elle désigne.
Consultez
[Flux de messages](https://php.durable-workflow.com/build/message-streams/)
dans la documentation du SDK PHP.

</TabItem>
<TabItem value="python" label="Python">

```python
from durable_workflow import Client, workflow


@workflow.defn(name="orders.message-inbox")
class OrderInbox:
    def run(self, ctx: workflow.WorkflowContext):
        # Waits for at least one message, then returns up to ten in position order.
        messages = yield from ctx.message_stream("order-events").receive(10)
        return [{"message_id": m.message_id, "position": m.position} for m in messages]


async def append(client: Client) -> None:
    receipt = await client.append_message_stream(
        "order-1042", "order-events", "order-event:77", args=[{"sku": "sku-1", "quantity": 2}],
    )
    print(receipt["outcome"], receipt["position"])
```

`receive()` est un générateur ; le code de workflow l’appelle donc avec
`yield from`. Chaque `MessageStreamMessage` contient le `message_id`, la
`position` et les `arguments`. La méthode `append_message()` d’une référence
de workflow ajoute un message au workflow qu’elle désigne.

</TabItem>
<TabItem value="rust" label="Rust">

```rust
use durable_workflow::{json, Client, Worker};

fn register(worker: &mut Worker) {
    worker.register_workflow("orders.message-inbox", |ctx, _input| async move {
        let stream = ctx.message_stream("order-events")?;
        // Waits for at least one message, then returns up to ten in position order.
        let messages = stream.receive(10).await?;
        let received: Vec<_> = messages
            .iter()
            .map(|message| json!({"message_id": message.message_id, "position": message.position}))
            .collect();
        Ok(json!(received))
    });
}

async fn append(client: &Client) -> durable_workflow::Result<()> {
    let receipt = client
        .append_message_stream("order-1042", "order-events", "order-event:77", json!([{"sku": "sku-1", "quantity": 2}]))
        .await?;
    println!("{} {}", receipt["outcome"], receipt["position"]);
    Ok(())
}
```

`ctx.message_stream()` vérifie le nom du flux, et `receive(max_items)` attend
le premier message. Chaque message contient le `message_id`, la `position` et
les arguments. Consultez
[`MessageStream`](https://docs.rs/durable-workflow/latest/durable_workflow/struct.MessageStream.html)
dans la référence du SDK Rust.

</TabItem>
<TabItem value="typescript" label="TypeScript">

```ts title="message-inbox.ts"
import type { Client } from '@durable-workflow/sdk/client';
import { defineWorkflow } from '@durable-workflow/sdk/workflow';

export const orderInbox = defineWorkflow('orders.message-inbox', async (ctx) => {
  // Waits for at least one message, then returns up to ten in position order.
  const messages = await ctx.messageStream('order-events').receive(10);
  return messages.map((message) => ({ messageId: message.messageId, position: message.position }));
});

export async function append(client: Client): Promise<void> {
  const receipt = await client.handle('order-1042').appendMessage('order-events', 'order-event:77', { sku: 'sku-1', quantity: 2 });
  console.log(receipt.outcome, receipt.position); // receipt.duplicate is true for a repeated message ID
}
```

`ctx.messageStream()` vérifie le nom du flux, `receive(maxItems)` attend le
premier message et `receiveOne()` renvoie un seul message. Chaque
`MessageStreamMessage` contient le `messageId`, la `position` et les `args`.
Une réception est attendue seule : elle ne peut pas être membre de
`ctx.all()` ni de `ctx.race()`. `handle.appendMessage(stream, messageId, ...args)`
renvoie un `MessageAppendReceipt` avec l’`outcome`, la `position` et la
`cursorPosition`. Consultez
[`MessageStream`](https://typescript.durable-workflow.com/api/sdk/workflow/MessageStream/) dans la référence de l’API TypeScript.

</TabItem>
</Tabs>

## Recevoir par lots {#receive-in-batches}

Une réception demande entre 1 et 100 messages :

- Quand des messages sont en attente, elle les renvoie immédiatement, jusqu’au
  maximum, dans l’ordre des positions.
- Quand aucun n’est en attente, le worker enregistre une attente et le
  workflow dort jusqu’à ce que le prochain ajout le réveille. Elle renvoie
  alors ce qui est arrivé.
- Chaque message est renvoyé une seule fois. La relecture renvoie les mêmes
  lots depuis l’historique ; un worker de remplacement voit donc les mêmes
  messages aux mêmes étapes.

Les messages qui arrivent pendant que le workflow exécute une activité restent
en attente pour la prochaine réception. Choisissez une taille de lot qui garde
petits l’historique et les charges utiles de chaque tâche de workflow.

## Continue-as-new {#continue-as-new}

Le flux appartient à l’identifiant de workflow ; les producteurs continuent
donc d’ajouter des messages à la même route d’une exécution à l’autre. Quand
une exécution continue sous une nouvelle exécution, le Server enregistre un
point de contrôle du curseur, sans charge utile, pour chaque flux que
l’exécution a consommé, et remet à la nouvelle exécution, dans l’ordre des
positions, les messages que l’exécution n’avait pas consommés. Les messages
consommés restent dans l’historique de l’ancienne exécution. La première
réception de la nouvelle exécution renvoie le prochain message non consommé.
Consultez [Continue-As-New](./continue-as-new.md).

Un workflow qui traite beaucoup de messages devrait continuer comme nouvelle
exécution après environ 500 messages ; consultez
[Budget d’historique](./continue-as-new.md#history-budget).

## Modifier le code d’un flux en toute sécurité {#stream-upgrades}

Le nom d’un flux fait partie du contrat entre le workflow et ses
producteurs :

- Gardez le nom d’un flux tant que des exécutions ouvertes le lisent. Les
  messages ajoutés sous un nouveau nom attendent dans un flux que l’ancien
  code ne lit jamais.
- Gardez la forme des messages lisible par chaque exécution ouverte. Ajoutez
  des champs facultatifs à un argument de type map plutôt que de modifier des
  arguments positionnels, comme pour les
  [charges utiles de signal](./signals.md#evolve-a-signal-payload).
- Une réception est une étape de workflow enregistrée. Ajouter, supprimer ou
  déplacer une réception modifie la relecture des exécutions ouvertes ;
  protégez donc ce changement avec la [gestion des versions](./versioning.md).
- Testez le changement sur des historiques enregistrés par l’ancien code avant
  de déployer ; consultez [Tests](../testing.md).

Les applications Laravel embarquées existantes passent à ces appels avec [Migrer
depuis le paquet Laravel](/docs/laravel-adoption/).
