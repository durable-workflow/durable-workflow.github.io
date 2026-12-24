---
sidebar_position: 18
title: Fluxos de mensagens
description: Acrescente mensagens ordenadas e sem duplicatas a um workflow no Durable Workflow Server e receba-as em lotes no código de workflow em Go, PHP, Python, Rust e TypeScript, através de reinicializações de workers e de continue-as-new.
tags:
  - message-streams
  - workflows
  - continue-as-new
  - AI
keywords:
  - fluxos de mensagens
  - caixa de entrada do workflow
  - mensagens ordenadas de workflow
  - mensagens repetidas de workflow
---

import Tabs from '@theme/Tabs';
import TabItem from '@theme/TabItem';

# Fluxos de mensagens {#message-streams}

Um fluxo de mensagens é uma caixa de entrada nomeada e ordenada em um
workflow. Um produtor acrescenta mensagens, cada uma com seu próprio ID de
mensagem, e o código de workflow as recebe em ordem, em lotes. O Server
atribui as posições, descarta duplicatas e guarda o ponto em que o workflow
está no fluxo, mesmo quando o workflow faz continue-as-new. Use um fluxo para
uma série repetida de entradas, como turnos de chat, eventos de outro sistema
ou respostas de uma pessoa. Use um [sinal](./signals.md) para um evento
único e uma [atualização](./updates.md) quando o remetente precisar de um
resultado.

Os fluxos de mensagens levam entradas para dentro de um workflow. Para
publicar saídas de um workflow para leitores, use
[Streams de workflow](../polyglot/workflow-streams.md).

## O que o Server registra e recusa {#what-the-server-records-and-refuses}

Uma mensagem é acrescentada com
`POST /api/workflows/{workflowId}/message-streams/{streamName}/messages`. O
corpo traz um `message_id` e os argumentos da mensagem como `input`. O fluxo
pertence ao ID do workflow, não a uma execução.

Quando o Server aceita uma mensagem, ele:

- dá a ela a próxima posição do fluxo, começando em 1;
- a registra como uma entrega à execução atual do workflow, na mesma
  transação, e desperta a execução;
- responde `202` com `outcome: "accepted"`, a `position` e o
  `cursor_position` do fluxo.

O Server guarda o cursor: a posição mais alta que o workflow consumiu. Quando
o código de workflow recebe um lote, a próxima conclusão do worker avança o
cursor e o Server registra um evento `MessageCursorAdvanced`. As posições, as
mensagens pendentes, o cursor e uma espera aberta são linhas do banco de
dados, então sobrevivem à substituição de workers e a reinicializações do
Server.

Mensagens acrescentadas com um `message_id` que já está no fluxo não são
entregues de novo:

| Acréscimo | Resultado |
| --- | --- |
| Mesmo `message_id`, mesmo payload | `200`, `outcome: "duplicate"`, a posição original. Nada é entregue de novo. |
| Mesmo `message_id`, payload diferente | `409`, `reason: "message_identity_conflict"`, a posição original. |

O Server recusa um acréscimo quando:

| Recusa | Status e `reason` |
| --- | --- |
| Não existe nenhum workflow com esse ID no namespace. | `404`, `instance_not_found` |
| A execução atual do workflow foi fechada. | `409`, `run_not_active` |
| O nome do fluxo não tem de 1 a 128 caracteres entre `A-Z`, `a-z`, `0-9`, `.`, `_`, `:` ou `-`. | `422`, com `stream_name` |
| O `message_id` está ausente, ou não tem de 1 a 191 caracteres do mesmo conjunto. | `422`, com `message_id` |
| A execução já contém `pending_signal_count` sinais não aplicados, incluindo mensagens, ou a mensagem é maior que `payload_size`. | `409`, `structural_limit_exceeded`, com `limit_kind` (`pending_signal_count` ou `payload_size`), `current_value`, `configured_limit` e `message`. Consulte [limites estruturais](../constraints/structural-limits.md#pending-signals-and-updates) |

As mensagens trafegam como sinais com o nome reservado
`__durable_workflow_message_stream`, então o limite de sinais pendentes as
conta e um cliente não pode enviar esse nome como um sinal comum. O código de
workflow não declara fluxos.

`GET /api/workflows/{workflowId}/message-streams` lista os fluxos do
workflow, e `.../message-streams/{streamName}` mostra um deles. Cada entrada
traz `last_position`, `cursor_position`, `pending_count`, a espera aberta, se
houver, as contagens de acréscimos duplicados e malformados, e o resultado e
o ID de mensagem do último acréscimo. Os diagnósticos nunca incluem payloads.

## Acrescente e receba mensagens {#append-and-receive-messages}

Cada exemplo recebe até dez mensagens do fluxo `order-events` e acrescenta
uma mensagem com o ID `order-event:77`.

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

`workflow.ReceiveMessage` devolve uma única mensagem. Cada `workflow.Message`
tem o `MessageID`, a `Position` e o `Input` tipado. Um recebimento exige um
Server que anuncie `message_streams` e um worker sem um `Protector` de payload;
caso contrário, ele faz a tarefa de workflow falhar com
`message_streams_unavailable`. Consulte [Fluxos de
mensagens](https://go.durable-workflow.com/sdk/workflow/#ReceiveMessage) na
documentação do Go.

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

`receiveOne()` devolve uma única mensagem. Cada `MessageStreamMessage` tem
`messageId`, `position` e `arguments`. O `appendMessage()` de um handle de
workflow acrescenta mensagens ao workflow a que o handle se dirige. Consulte
[Message streams](https://php.durable-workflow.com/build/message-streams/) na
documentação do SDK de PHP.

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

`receive()` é um gerador, então o código de workflow o chama com
`yield from`. Cada `MessageStreamMessage` tem `message_id`, `position` e
`arguments`. O `append_message()` de um handle de workflow acrescenta
mensagens ao workflow a que o handle se dirige.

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

`ctx.message_stream()` verifica o nome do fluxo, e `receive(max_items)`
espera pela primeira mensagem. Cada mensagem tem o `message_id`, a
`position` e os argumentos. Consulte
[`MessageStream`](https://docs.rs/durable-workflow/latest/durable_workflow/struct.MessageStream.html)
na referência do SDK de Rust.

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

`ctx.messageStream()` verifica o nome do fluxo, `receive(maxItems)` espera
pela primeira mensagem e `receiveOne()` devolve uma única mensagem. Cada
`MessageStreamMessage` tem o `messageId`, a `position` e os `args`. Uma
chamada de recebimento é aguardada sozinha: ela não pode ser membro de
`ctx.all()` nem de `ctx.race()`. `handle.appendMessage(stream, messageId, ...args)`
devolve um `MessageAppendReceipt` com o `outcome`, a `position` e a
`cursorPosition`. Consulte
[`MessageStream`](https://typescript.durable-workflow.com/api/sdk/workflow/MessageStream/) na referência da API de TypeScript.

</TabItem>
</Tabs>

## Receba em lotes {#receive-in-batches}

Um recebimento pede entre 1 e 100 mensagens:

- Quando há mensagens pendentes, ele as devolve de imediato, até o máximo, na
  ordem das posições.
- Quando não há nenhuma pendente, o worker registra uma espera e o workflow
  dorme até que o próximo acréscimo o desperte. Então ele devolve o que
  chegou.
- Cada mensagem é devolvida uma única vez. O replay devolve os mesmos lotes a
  partir do histórico, então um worker substituto vê as mesmas mensagens nas
  mesmas etapas.

As mensagens que chegam enquanto o workflow executa uma atividade ficam
pendentes para o próximo recebimento. Escolha um tamanho de lote que mantenha
pequenos o histórico e os payloads de cada tarefa de workflow.

## Continue-as-new {#continue-as-new}

O fluxo pertence ao ID do workflow, então os produtores continuam
acrescentando mensagens à mesma rota entre execuções. Quando uma execução faz
continue-as-new, o Server registra um checkpoint do cursor, sem payloads,
para cada fluxo que a execução consumiu, e entrega à nova execução, na ordem
das posições, as mensagens que a execução não havia consumido. As mensagens
consumidas ficam no histórico da execução antiga. O primeiro recebimento da
nova execução devolve a próxima mensagem não consumida. Consulte
[Continuar como novo](./continue-as-new.md).

Um workflow que processa muitas mensagens deve continuar como novo depois de cerca
de 500 delas; consulte
[Orçamento de histórico](./continue-as-new.md#history-budget).

## Altere o código de fluxos com segurança {#stream-upgrades}

O nome de um fluxo faz parte do contrato do workflow com seus produtores:

- Mantenha o nome de um fluxo enquanto execuções abertas o leem. Mensagens
  acrescentadas sob um novo nome esperam em um fluxo que o código antigo
  nunca lê.
- Mantenha o formato das mensagens legível por todas as execuções abertas.
  Acrescente campos opcionais a um argumento map em vez de alterar os
  argumentos posicionais, como nos
  [payloads de sinal](./signals.md#evolve-a-signal-payload).
- Um recebimento é uma etapa registrada do workflow. Acrescentar, remover ou
  mover um recebimento altera o replay das execuções abertas, então proteja
  essa mudança com [Versionamento](./versioning.md).
- Teste a mudança contra históricos registrados pelo código antigo antes de
  implantar; consulte [Testes](../testing.md).

Aplicações Laravel embarcadas existentes passam para essas chamadas com [Migrar
do pacote Laravel](/docs/laravel-adoption/).
