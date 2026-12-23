---
sidebar_position: 11
title: Memo
description: Anexe um memo de valores não indexados a uma execução de workflow no Durable Workflow Server, defina-o no início ou a partir do código de workflow e leia-o de volta, em Go, PHP, Python, Rust e TypeScript.
tags:
  - visibility
  - memo
keywords:
  - memo de workflow
  - metadados de workflow
  - upsert de memo
---

import Tabs from '@theme/Tabs';
import TabItem from '@theme/TabItem';

# Memo {#memo}

Um memo é um map de valores anexado a uma execução de workflow. O Server o
armazena e o devolve quando você descreve o workflow, mas não o indexa. Use
um memo para contexto que pessoas e ferramentas leem, como a origem de um
pedido ou sua etapa atual. Use [atributos de busca](./search-attributes.md)
para valores pelos quais você filtra listas de workflows.

Os valores do memo ficam visíveis para qualquer pessoa que possa descrever
workflows no namespace, como os atributos de busca. Não coloque segredos ou
tokens neles. Também não baseie decisões do workflow em valores do memo;
passe esses dados como entrada ou leia-os em uma atividade.

## O que o Server registra e recusa {#what-the-server-records-and-refuses}

Um cliente pode passar um memo com a requisição de início. O código de
workflow o altera com um comando de upsert, que o worker envia com os outros
comandos da tarefa. O Server mescla cada upsert no memo da execução:

- Uma chave com um valor define essa chave.
- Uma chave com `null` a remove.
- As chaves que o upsert não menciona permanecem como estavam.

Cada upsert registra um evento `MemoUpserted` com as entradas que alterou. O
replay lê o evento registrado e não envia nada de novo. Descrever o workflow
devolve o map mesclado como `memo`. Um valor de memo pode ser qualquer valor
de payload, inclusive maps e listas aninhados.

O Server verifica o memo que a gravação deixaria na execução antes de gravar
qualquer coisa:

| Regra | Recusa |
| --- | --- |
| As chaves têm de 1 a 64 caracteres entre letras, dígitos, `_`, `.`, `:` ou `-`, e não podem ser um número como `42`. A regra se aplica às chaves de nível superior. | `422`, `workflow_memo_validation_failed` |
| No máximo 100 chaves, cada valor com no máximo 10.240 bytes quando codificado, e 65.536 bytes no total. | `422`, `workflow_memo_validation_failed` |
| O map codificado não é maior que o limite `memo_size` do Server. | `422`, `structural_limit_exceeded`, `limit_kind: "memo_size"` |

Um início recusado não grava nada. Um upsert recusado faz o Server recusar a
conclusão de tarefa de workflow que o traz, então nenhum dos comandos dessa
tarefa é registrado e a execução permanece onde estava até que um worker
envie uma conclusão válida. Consulte
[Tamanho do memo](../constraints/structural-limits.md#memo-size).

Quando uma execução faz continue-as-new, a nova execução começa com o memo
da execução antiga. Um workflow filho começa com o memo e os atributos de
busca do pai, e uma nova tentativa de um filho os mantém. Consulte
[Atributos de busca e memo](./child-workflows.md#child-metadata-inheritance).

## Defina e leia um memo {#set-and-read-a-memo}

Cada exemplo inicia `orders.process` com um memo `source` quando o SDK
permite, altera o memo a partir do código de workflow em torno de uma
cobrança e o lê de volta.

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
	lines := []map[string]any{{"sku": "sku-1", "quantity": 2}}
	if err := workflow.UpsertMemo(ctx, map[string]any{"stage": "charging", "lines": lines}); err != nil {
		return "", err
	}
	receipt, err := workflow.CallActivity(ctx, Charge, order)
	if err != nil {
		return "", err
	}
	// A nil value removes the key; other keys stay as they are.
	if err := workflow.UpsertMemo(ctx, map[string]any{"stage": "charged", "lines": nil}); err != nil {
		return "", err
	}
	return receipt, nil
}

func StartOrder(ctx context.Context, sdk *client.Client) error {
	handle, err := client.Start(ctx, sdk, ProcessOrder, client.StartOptions{
		WorkflowID: "order-1042",
		TaskQueue:  "orders",
		Memo:       map[string]any{"source": "checkout"},
	}, Order{ID: "1042"})
	if err != nil {
		return err
	}
	description, err := handle.Describe(ctx)
	if err != nil {
		return err
	}
	fmt.Println(description.Memo())
	return nil
}
```

`client.StartOptions.Memo` define o memo no início, e um agendamento criado com
`client.ScheduleOptions.Memo` copia seu memo para cada execução que inicia.
`workflow.UpsertMemo` entra na conclusão da tarefa de workflow, e o replay falha
com `memo_update_mismatch` quando o código faz upsert de um memo diferente.
`description.Memo()` devolve o memo mesclado. Consulte [Memo e atributos de
busca](https://go.durable-workflow.com/sdk/workflow/#UpsertMemo) na documentação
do Go.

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
        $context->upsertMemo(['stage' => 'charging', 'lines' => [['sku' => 'sku-1', 'quantity' => 2]]]);
        $receipt = $context->activity('orders.charge', [$orderId]);
        // A null value removes the key; other keys stay as they are.
        $context->upsertMemo(['stage' => 'charged', 'lines' => null]);

        return $receipt;
    }
}

$client = new Client(
    baseUri: getenv('DURABLE_WORKFLOW_SERVER_URL'),
    token: getenv('DURABLE_WORKFLOW_AUTH_TOKEN'),
);

$client->startWorkflow(
    workflowType: 'orders.process',
    workflowId: 'order-1042',
    taskQueue: 'orders',
    input: ['1042'],
    memo: ['source' => 'checkout'],
);
$memo = $client->describeWorkflow('order-1042')->memo;
```

`describeWorkflow()` devolve o memo mesclado. Consulte [O que o cliente pode fazer](https://php.durable-workflow.com/getting-started/client-setup/#what-the-client-can-do)
na documentação do PHP.

</TabItem>
<TabItem value="python" label="Python">

```python
from durable_workflow import Client, workflow


@workflow.defn(name="orders.process")
class OrderProcess:
    def run(self, ctx: workflow.WorkflowContext, order_id: str):
        yield ctx.upsert_memo({"stage": "charging", "lines": [{"sku": "sku-1", "quantity": 2}]})
        receipt = yield ctx.schedule_activity("orders.charge", [order_id])
        # A None value removes the key; other keys stay as they are.
        yield ctx.upsert_memo({"stage": "charged", "lines": None})
        return receipt


async def main(client: Client) -> None:
    await client.start_workflow(
        workflow_type="orders.process",
        task_queue="orders",
        workflow_id="order-1042",
        input=["1042"],
        memo={"source": "checkout"},
    )
    description = await client.describe_workflow("order-1042")
    print(description.memo)
```

`ctx.upsert_memo()` é um comando que o código de workflow produz com
`yield`. Consulte
[Sinais, consultas e atualizações](../polyglot/python.md#signals-queries-and-updates)
no guia do SDK de Python para os outros comandos de workflow.

</TabItem>
<TabItem value="rust" label="Rust">

```rust
use durable_workflow::{json, Client, Worker};

fn register(worker: &mut Worker) {
    worker.register_workflow("orders.process", |ctx, input| async move {
        ctx.upsert_memo(json!({"stage": "charging", "lines": [{"sku": "sku-1", "quantity": 2}]}))?;
        let receipt = ctx.activity("orders.charge", input).await?;
        // A null value removes the key; other keys stay as they are.
        ctx.upsert_memo(json!({"stage": "charged", "lines": null}))?;
        Ok(receipt)
    });
}

async fn read_memo(client: &Client) -> durable_workflow::Result<()> {
    let description = client.describe_workflow("order-1042").await?;
    println!("{:?}", description.raw.get("memo"));
    Ok(())
}
```

`WorkflowStartOptions::memo(key, value)` define uma entrada de memo no início,
por meio de `start_workflow_with_options` ou de signal-with-start. A descrição
do workflow traz o memo nos seus campos brutos. Consulte [Listas de workflows e
histórico](https://rust.durable-workflow.com/durable_workflow/guide/operations/index.html#find-runs-and-read-their-history)
na documentação do Rust.

</TabItem>
<TabItem value="typescript" label="TypeScript">

```ts title="memo.ts"
import { Client } from '@durable-workflow/sdk/client';
import { defineActivity, defineWorkflow } from '@durable-workflow/sdk/workflow';

export const charge = defineActivity<[orderId: string], string>('orders.charge');

export const processOrder = defineWorkflow('orders.process', async (ctx, orderId: string) => {
  ctx.upsertMemo({ stage: 'charging', lines: [{ sku: 'sku-1', quantity: 2 }] });
  const receipt = await ctx.activity(charge, orderId);
  // A null value removes the key; other keys stay as they are.
  ctx.upsertMemo({ stage: 'charged', lines: null });
  return receipt;
});

const client = new Client({
  endpoint: process.env.DURABLE_WORKFLOW_SERVER_URL ?? 'http://localhost:8080',
  token: process.env.DURABLE_WORKFLOW_AUTH_TOKEN,
});
const handle = await client.start(processOrder, {
  workflowId: 'order-1042',
  taskQueue: 'orders',
  args: ['1042'],
  memo: { source: 'checkout' },
});
console.log((await handle.describe()).raw['memo']);
```

A descrição do workflow traz o memo nos seus campos brutos. Consulte
[Efeitos colaterais, versionamento e metadados](../polyglot/typescript.md#versioning)
no guia do SDK de TypeScript.

</TabItem>
</Tabs>

## Suporte a memo por SDK {#memo-support-by-sdk}

| Operação | Go | PHP | Python | Rust | TypeScript |
| --- | --- | --- | --- | --- | --- |
| Definir no início | Sim | Sim | Sim | Sim | Sim |
| Fazer upsert a partir do código de workflow | Sim | Sim | Sim | Sim | Sim |
| Ler na descrição | `Memo()` | `memo` | `memo` | Campos brutos | Campos brutos |

## Memo e atributos de busca {#memo-vs-search-attributes}

| | Memo | Atributos de busca |
| --- | --- | --- |
| Valores | Qualquer valor de payload, inclusive maps aninhados | Escalares tipados e listas de keywords |
| Indexado para filtros de lista | Não | Sim, quando registrado |
| Limites | 100 chaves, 10.240 bytes por valor, 65.536 bytes no total | 100 atributos, 65.536 bytes no total |
| Histórico | `MemoUpserted` por upsert | `SearchAttributesUpserted` por upsert |

Cada upsert acrescenta um evento ao histórico, então fazer upserts em um loop
faz o histórico crescer. Faça upsert quando um valor mudar, não a cada
iteração.
