---
sidebar_position: 4
title: Passando dados
description: Passe argumentos para workflows e atividades e leia os resultados de volta, com o formato de payload Avro compartilhado, seu limite de tamanho e o que manter fora do histórico.
tags:
  - authoring
  - payloads
keywords:
  - argumentos de workflow
  - argumentos de atividade
  - payload de durable workflow
---

import Tabs from '@theme/Tabs';
import TabItem from '@theme/TabItem';

# Passando dados {#passing-data}

Workflows e atividades recebem argumentos e devolvem resultados. Todo valor
que passa pelo Server, como argumentos de início, argumentos e resultados de
atividades, sinais, consultas e atualizações, é um payload: o SDK o
codifica, o Server o armazena no histórico e outro worker, em qualquer
linguagem, o decodifica.

## O que o Server armazena {#what-the-server-stores}

- **Um único formato de payload.** Um payload é um envelope
  `{"codec": "avro", "blob": "..."}` em torno de um valor do
  [schema Avro Value](../polyglot/avro-value-protocol.md) compartilhado. O
  schema tem null, booleano, inteiro de 64 bits, double, bytes, string, lista
  e map com chaves string. Ele mantém `7` distinto de `7.0` e texto distinto
  de bytes em todos os SDKs. O Server recusa qualquer outro codec com
  `unsupported_payload_codec`.
- **Os argumentos são posicionais.** Argumentos de início e argumentos de
  atividade são uma única lista codificada. Cada elemento é passado ao
  workflow ou à atividade como um argumento, em ordem. Um resultado é um
  único valor.
- **Nenhum objeto de linguagem.** Payloads nunca carregam objetos PHP
  serializados, pickles de Python, structs de Go ou instâncias de classes
  JavaScript. Cada SDK mapeia seus próprios tipos para os tipos de valor
  compartilhados e de volta.
- **Registrado uma única vez.** Um valor é gravado no histórico quando é
  produzido pela primeira vez. O replay o lê de volta do histórico; ele nunca
  pergunta de novo a quem o produziu.

O Server limita o tamanho de um payload a 2 MiB por padrão
(`DW_V2_LIMIT_PAYLOAD_SIZE_BYTES`) e o tamanho de uma requisição a
`DW_MAX_PAYLOAD_BYTES`. Consulte [Tamanho do payload](../constraints/structural-limits.md#payload-size).

## Passe argumentos e leia o resultado {#pass-arguments-and-read-the-result}

Cada exemplo passa um ID de pedido e um ID de cliente ao workflow, repassa-os
a uma atividade e lê o resultado do workflow a partir do cliente.

<Tabs groupId="sdk-language">
<TabItem value="go" label="Go" default>

Um workflow ou uma atividade em Go recebe uma struct de entrada, que trafega
como um único argumento map com chaves dadas pelas suas tags `json`.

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

`sdk.StartNamed(ctx, name, options, arguments...)` passa argumentos
posicionais a um workflow escrito em outro SDK. Consulte
[Pacotes](https://go.durable-workflow.com/sdk/) para o mapeamento de valores.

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

Uma string PHP é texto. Envolva dados binários com
`AvroBinaryValue::fromBytes()` e envie um map vazio explícito com
`AvroMapValue::fromPairs([])`; consulte o
[protocolo Avro Value](../polyglot/avro-value-protocol.md#value-policy).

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

Consulte [Codec de payload](https://python.durable-workflow.com/guides/values/) para os
tipos que fazem a ida e volta com os outros SDKs.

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

Uma tupla passada a `ctx.activity_typed` fornece as mesmas posições;
consulte [Argumentos posicionais de atividade](https://rust.durable-workflow.com/durable_workflow/guide/activities/index.html#more-than-one-argument)
e [Envelope de payload](https://rust.durable-workflow.com/durable_workflow/struct.PayloadEnvelope.html).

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

`Date` e outras instâncias de classe são recusadas com um `CodecError`; envie
uma data como string ISO 8601. Consulte [Payloads](../polyglot/typescript.md#payloads).

</TabItem>
</Tabs>

## Mantenha os payloads pequenos {#keep-payloads-small}

Passe valores pequenos. Em vez de passar um documento grande, grave-o em um
banco de dados, cache ou object store e passe sua chave ou caminho. A
atividade que precisa dos dados os lê com essa chave.

Quando a aplicação realmente precisa carregar bytes grandes pelo histórico,
como documentos, mídia ou exportações, habilite o
[armazenamento externo de payloads](../features/external-payload-storage.md)
no namespace. O SDK envia os payloads acima do limiar do namespace e, em vez
deles, registra no histórico uma referência verificável, o que mantém o
payload dentro do [limite estrutural `payload_size`](../constraints/structural-limits.md#payload-size).

## Passe identificadores, não registros {#pass-identifiers-not-records}

Passe a chave de um registro do banco de dados e carregue o registro dentro
da atividade que o usa, não no código de workflow. O código de workflow passa
por replay, e uma consulta que roda de novo em um replay posterior pode
devolver linhas diferentes. Uma atividade roda uma vez por tentativa e seu
resultado é registrado.

Se a atividade precisa apenas de alguns campos, passe só esses valores. O
histórico guarda todos os argumentos e resultados, e os operadores podem
lê-los, então nunca passe credenciais ou outros segredos. Para manter os
valores de negócio ilegíveis para o Server, use
[proteção de payloads](../polyglot/payload-protection.md).
