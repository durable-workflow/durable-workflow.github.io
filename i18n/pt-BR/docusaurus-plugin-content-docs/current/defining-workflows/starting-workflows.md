---
sidebar_position: 3
title: Iniciar um workflow
description: Inicie um workflow a partir de Go, PHP, Python, Rust ou TypeScript, escolha o ID dele e decida o que acontece quando esse ID já está em uso.
tags:
  - client
  - workflow-id
keywords:
  - iniciar workflow
  - ID do workflow
  - ID da execução
  - início duplicado
---

import Tabs from '@theme/Tabs';
import TabItem from '@theme/TabItem';

# Iniciar um workflow {#starting-workflows}

Um cliente pede ao Server que inicie um workflow de um certo tipo em uma fila de
tarefas. A chamada retorna assim que o Server registra o início. Nenhum worker
precisa estar rodando ainda.

## Exemplo {#start-a-workflow}

Cada exemplo inicia `orders.process` com o ID `order-1042` e espera pelo
resultado.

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

Os cinco SDKs aceitam um [memo](../features/memo.md), [atributos de
busca](../features/search-attributes.md) e [limites de
tempo](../features/timeouts.md) para o workflow inteiro. Para iniciar um
workflow e enviar um sinal a ele em uma única chamada, consulte
[Sinais](../features/signals.md#signal-with-start).

## Escolha um ID de workflow {#choosing-a-caller-supplied-id}

Dê ao ID o nome daquilo de que o workflow trata, como `order-1042`. Quando seu
programa não sabe se um início deu certo, ele pode enviar o mesmo início de novo
sem criar um segundo workflow.

- Um ID tem de 1 a 128 caracteres: letras ASCII, dígitos, `.`, `_`, `-` e `:`.
- Ele é único no Server inteiro, não só no seu namespace. Se várias aplicações
  compartilham um Server, coloque um prefixo.
- Ele não é secreto. Aparece no Waterline, em endereços, logs e exportações. Não
  coloque nele nomes, endereços de e-mail nem tokens.

## Quando o ID já está em uso {#duplicate-policy}

| Política de duplicidade | Um workflow com este ID está aberto | Ele já terminou |
| --- | --- | --- |
| `fail` (padrão) | O início é recusado. | O início é recusado. |
| `use-existing` | Você recebe o workflow aberto. Sua nova entrada é ignorada. | O início é recusado. |

Um ID de workflow não volta a ficar livre quando o workflow termina. Use um
novo, como `order-1042-retry`.

A recusa informa `instance_already_started`. Em Python, é a exceção
`WorkflowAlreadyStarted`. Os outros SDKs informam o motivo do Server no erro
habitual deles.

## ID do workflow e ID da execução {#instance-ids-and-run-ids}

O ID do workflow não muda durante toda a vida de um workflow. Um workflow pode
ter várias execuções, uma depois da outra, porque o
[continue-as-new](../features/continue-as-new.md) termina uma execução e inicia
a próxima. O Server dá a cada execução seu próprio ID.

Sinais, consultas, atualizações e cancelamentos vão para a execução mais recente
quando você informa só o ID do workflow. É quase sempre o que você quer. Use um
ID de execução para ver uma execução específica.

Um workflow e suas atividades podem ler os dois:

| SDK | Em um workflow | Em uma atividade |
| --- | --- | --- |
| Go | `ctx.WorkflowID()`, `ctx.RunID()` | `worker.ActivityInfoFromContext(ctx)` `.WorkflowID`, `.RunID` |
| PHP | `$context->workflowId`, `$context->runId` | `$context->workflowId`, `$context->runId` |
| Python | `ctx.workflow_id`, `ctx.run_id` | `activity.context().info` `.workflow_id`, `.run_id` |
| Rust | `ctx.workflow_identity()?` `.workflow_id`, `.run_id` | `ctx.workflow_id()`, `ctx.run_id()` |
| TypeScript | `ctx.workflowId`, `ctx.runId` | `ctx.info.workflowId`, `ctx.info.runId` |

## Outras recusas {#what-the-server-records-and-refuses}

| Motivo | O que fazer |
| --- | --- |
| `workflow_id_reserved_in_namespace` | Outro namespace usa o ID. Escolha outro. |
| `task_queue_draining` | Todos os workers da fila estão prestes a parar. Inicie um novo worker ou tente mais tarde. |
| `payload_too_large` | Passe um ID ou um link no lugar dos dados. Consulte [Passando dados](./passing-data.md). |
| Status `422` | A resposta indica o campo que está errado. |
