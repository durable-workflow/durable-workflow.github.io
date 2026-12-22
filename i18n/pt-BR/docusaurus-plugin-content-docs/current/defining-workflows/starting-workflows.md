---
sidebar_position: 3
title: Iniciando workflows
description: Inicie um workflow no Durable Workflow Server a partir do cliente de Go, PHP, Python, Rust ou TypeScript, com ID de workflow, fila de tarefas, argumentos, política de duplicidade, memo, atributos de busca e timeouts.
tags:
  - authoring
  - workflow-start
  - visibility
keywords:
  - iniciar workflow
  - política de duplicidade de workflow
  - opções de início de durable workflow
---

import Tabs from '@theme/Tabs';
import TabItem from '@theme/TabItem';

# Iniciando workflows {#starting-workflows}

Um cliente inicia um workflow pedindo ao Server que crie uma execução de um
tipo de workflow registrado em uma fila de tarefas. O início retorna assim
que o Server registra a execução. Ele não espera por um worker. Qualquer
worker que consulte a fila e registre o tipo executa o workflow.

## O que o Server registra e recusa {#what-the-server-records-and-refuses}

Um início é um `POST /api/workflows` no
[plano de controle](../polyglot/server-api-reference.md#workflow-control-plane).
Quando ele é aceito, o Server, em uma única transação:

- reserva o ID do workflow no namespace, ou gera um quando a requisição não
  indica nenhum;
- cria a primeira execução com um novo ID de execução e status `pending`;
- registra o comando de início e os eventos de histórico `StartAccepted` e
  `WorkflowStarted`, com o tipo, a fila de tarefas, os argumentos
  codificados, o memo, os atributos de busca e os prazos;
- cria a primeira tarefa de workflow na fila de tarefas.

A resposta traz `workflow_id`, `run_id` e um `outcome`: `started_new`, ou
`returned_existing_active` quando a política de duplicidade devolveu uma
execução que já estava aberta.

O Server recusa um início e não cria nenhuma execução quando:

| Recusa | Status e `reason` |
| --- | --- |
| O ID do workflow já está em uso e a [política de duplicidade](#duplicate-policy) recusa o início. | `409`, `instance_already_started`. A recusa também é registrada como um evento `StartRejected` na execução existente. |
| O ID do workflow está reservado em outro namespace. | `409`, `workflow_id_reserved_in_namespace` |
| Todos os workers ativos na fila de tarefas estão em drenagem. | `409`, `task_queue_draining` |
| Um campo é inválido, por exemplo um ID de workflow que viola as [regras de ID](./workflow-id.md#user-defined-instance-ids), uma política de duplicidade desconhecida ou um valor de atributo de busca que não corresponde ao seu tipo registrado. | `422` com os campos que falharam |
| O corpo da requisição é maior que o limite de payload. | `413`, `payload_too_large` |

## Política de duplicidade {#duplicate-policy}

`duplicate_policy` decide o que acontece quando o ID do workflow já está em
uso. As duas políticas criam uma execução quando o ID não está em uso.

| Política | O ID tem uma execução aberta | A execução do ID foi fechada |
| --- | --- | --- |
| `fail` (padrão) | Recusa o início. | Recusa o início. |
| `use-existing` | Devolve a execução aberta sem iniciar outra. Os argumentos originais dela continuam valendo. | Recusa o início. |

Nenhuma das políticas reabre uma execução fechada ou substitui uma execução.
Use um novo ID de workflow para uma nova execução.

O Server registra um início assim na execução existente: um início recusado,
como [`StartRejected`](../polyglot/history-events.md#startrejected), e um início
ao qual `use-existing` responde com a execução aberta, como um segundo
[`StartAccepted`](../polyglot/history-events.md#startaccepted). Nenhum dos dois
dá à execução uma tarefa de workflow.

:::note SDK TypeScript, versões anteriores à 0.4.6

Atualize para a versão 0.4.7 ou posterior. Até a 0.4.5, inclusive, um início
recusado interrompe a execução aberta: suas tarefas de workflow passam a falhar.
Até atualizar, use `use-existing`, que não recusa o início enquanto a execução
está aberta.

Depois da atualização, as execuções que pararam enquanto esperavam continuam
sozinhas. As que tinham uma tarefa de workflow em andamento quando o início
foi recusado também precisam de `handle.repair()`.

:::

## Inicie um workflow {#start-a-workflow}

Cada exemplo inicia `orders.process` com o ID de workflow `order-1042` na
fila de tarefas `orders` e depois espera pelo resultado.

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

`client.StartOptions` também recebe `RunTimeout` e `SearchAttributes`, e
`handle.StartOutcome` informa se o início criou uma execução ou devolveu uma
execução aberta. Um início recusado devolve um `*client.Error` cujo `Code` é
o `reason` do Server. `sdk.StartNamed` inicia um workflow pelo nome com
argumentos posicionais. Consulte
[Opções de início](../polyglot/go.md#start-options) no guia do SDK de Go.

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

`startWorkflow()` também recebe `runTimeoutSeconds` e `searchAttributes`. Um
início recusado lança uma `ServerException` cujo `reason` é o reason do
Server. Consulte [Inicie e inspecione um workflow](../polyglot/php.md#start-and-inspect-a-workflow).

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

`start_workflow()` também recebe `run_timeout_seconds` e `search_attributes`.
Um início duplicado recusado lança `WorkflowAlreadyStarted`. Consulte
[Operações de workflow](../polyglot/python.md#workflow-operations).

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

`Client::start_workflow` inicia com a política padrão `fail` do Server, e
`start_workflow_with_options` acrescenta os timeouts de execução e de run, o
memo e os atributos de busca. Uma exclusão de atributo de busca é recusada
antes de o início ser enviado. Um início recusado devolve `Error::Http` com
status `409`. Consulte
[Inicie com timeouts de workflow impostos pelo servidor](../polyglot/rust.md#start-with-server-enforced-workflow-timeouts).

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

`client.start()` recebe uma referência de `defineWorkflow` ou um nome de
tipo, e também `runTimeoutSeconds`, `businessKey` e `searchAttributes`. Um
início recusado lança um `ServerError` cujo `reason` é o reason do Server.
Consulte [Inicie um workflow com o cliente](../polyglot/typescript.md#client).

</TabItem>
</Tabs>

## Opções de início por SDK {#start-options-by-sdk}

| Campo de início | Go | PHP | Python | Rust | TypeScript |
| --- | --- | --- | --- | --- | --- |
| `workflow_id`, `task_queue`, argumentos | Sim | Sim | Sim | Sim | Sim |
| `duplicate_policy` | Sim | Sim | Sim | Sim | Sim |
| `execution_timeout_seconds`, `run_timeout_seconds` | Sim | Sim | Sim | Sim | Sim |
| `memo` | Sim | Sim | Sim | Sim | Sim |
| `search_attributes` | Sim | Sim | Sim | Sim | Sim |
| `business_key` | Não | Não | Não | Não | Sim |

Todo cliente de SDK exige um ID de workflow. Quem chama diretamente por HTTP
pode omiti-lo e ler o ID gerado na resposta. Consulte [ID do workflow](./workflow-id.md)
para saber como escolher um, [Passando dados](./passing-data.md) para os
argumentos, e [Timeouts](../features/timeouts.md), [Memo](../features/memo.md)
e [Atributos de busca](../features/search-attributes.md) para esses campos.

Para iniciar um workflow e entregar um sinal a ele em uma única requisição,
use signal-with-start; consulte [Sinais](../features/signals.md).
