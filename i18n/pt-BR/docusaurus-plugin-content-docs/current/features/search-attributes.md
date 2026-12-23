---
sidebar_position: 10
title: Atributos de busca
description: Registre atributos de busca tipados no Durable Workflow Server, defina-os no início ou a partir do código de workflow e filtre listas de workflows por eles, em Go, PHP, Python, Rust e TypeScript.
tags:
  - visibility
  - search-attributes
keywords:
  - atributos de busca
  - visibilidade de workflows
  - filtrar workflows
---

import Tabs from '@theme/Tabs';
import TabItem from '@theme/TabItem';

# Atributos de busca {#search-attributes}

Atributos de busca são pares chave-valor tipados em uma execução de workflow
que o Server indexa. Defina-os ao iniciar um workflow ou a partir do código
de workflow à medida que a execução avança, e depois filtre listas de
workflows por eles, como todos os pedidos cujo status é `charged`. Use o
[memo](./memo.md) para valores que só precisam ser exibidos, não filtrados, e
uma [consulta](./queries.md) para fazer uma pergunta a um workflow em
execução.

Os valores dos atributos de busca são armazenados e exibidos como texto puro
para qualquer pessoa que possa listar ou descrever workflows no namespace.
Não coloque segredos, tokens ou dados pessoais neles.

## Registro de atributos {#registering-attributes}

Um namespace mantém uma lista de atributos registrados, cada um com um tipo.
`POST /api/search-attributes` com um corpo como
`{"name": "OrderStatus", "type": "keyword"}` registra um atributo, e exige um
token de admin. `GET /api/search-attributes` lista os atributos registrados e
os de sistema, e `DELETE /api/search-attributes/{name}` remove um registro. O
[comando de CLI](../polyglot/cli-reference.md) `dw search-attribute:create`
faz o mesmo.

| Tipo | Valores |
| --- | --- |
| `keyword` | Uma string de até 255 caracteres, comparada como um todo. |
| `string` (ou `text`) | Uma string de até 2.048 caracteres. |
| `int` | Um número inteiro. |
| `float` (ou `double`) | Um número. |
| `bool` | `true` ou `false`. |
| `datetime` | Um timestamp RFC 3339, armazenado como um instante em UTC. |
| `keyword_list` | Uma lista de strings, cada uma com até 255 caracteres. |

O Server recusa um registro quando:

| Recusa | Status e `reason` |
| --- | --- |
| O nome não começa com uma letra, usa caracteres além de letras, dígitos e `_`, ou tem mais de 128 caracteres. | `422`, com `name` |
| O nome é um atributo de sistema, como `WorkflowType`, `WorkflowId`, `Status` ou `StartTime`, um alias de um deles, ou começa com `__`. | `409`, `name_reserved` |
| O nome já está registrado. | `409`, `attribute_already_exists`, com o tipo existente |
| O namespace já tem `DW_MAX_SEARCH_ATTRIBUTES` atributos personalizados (100). | `422`, `search_attribute_limit_reached` |

Uma chave registrada precisa trazer um valor do seu tipo, e um início ou um
upsert com o tipo errado é recusado. Uma chave que não está registrada ainda
é aceita, e o Server infere seu tipo: um booleano, um inteiro, um número, uma
lista de strings ou uma string, que é um `keyword`, a menos que tenha mais de
255 caracteres ou contenha espaços em branco. Registrar um atributo não afeta
os workflows que gravam outras chaves.

Somente atributos registrados podem ser usados em um filtro de lista. Excluir
um registro interrompe a verificação do tipo da chave e invalida os filtros
sobre ela; os valores armazenados permanecem. Para mudar o tipo de um
atributo, registre um novo nome, grave-o a partir dos seus workflows e filtre
por ele quando as execuções tiverem alcançado a mudança. Um valor armazenado
sob o tipo antigo não é convertido.

## Defina atributos e filtre por eles {#set-attributes-and-filter-by-them}

No início, um cliente passa os atributos de busca com a requisição de início.
A partir do código de workflow, um comando de upsert define ou remove chaves;
o worker o envia com os outros comandos da tarefa. O Server mescla cada
upsert nos atributos da execução e registra um evento
`SearchAttributesUpserted`. Definir uma chave como `null`, ou como uma string
vazia, a remove. O replay lê o evento registrado e não envia nada de novo.

Cada exemplo registra `OrderStatus` como `keyword`, define-o como `received`
no início quando o SDK permite, atualiza-o a partir do código de workflow em
torno de uma cobrança e lista as execuções em que ele é `charged`.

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
	if err := workflow.UpsertSearchAttributes(ctx, workflow.SearchAttributeKeyword("OrderStatus", "charging")); err != nil {
		return "", err
	}
	receipt, err := workflow.CallActivity(ctx, Charge, order)
	if err != nil {
		return "", err
	}
	if err := workflow.UpsertSearchAttributes(ctx, workflow.SearchAttributeKeyword("OrderStatus", "charged")); err != nil {
		return "", err
	}
	return receipt, nil
}

func StartOrder(ctx context.Context, sdk *client.Client) error {
	_, err := client.Start(ctx, sdk, ProcessOrder, client.StartOptions{
		WorkflowID:       "order-1042",
		TaskQueue:        "orders",
		SearchAttributes: map[string]any{"OrderStatus": "received"},
	}, Order{ID: "1042"})
	return err
}

func ChargedOrders(ctx context.Context, sdk *client.Client) error {
	page, err := sdk.ListWorkflows(ctx, client.ListOptions{Query: `OrderStatus = "charged"`})
	if err != nil {
		return err
	}
	for _, run := range page.Workflows {
		fmt.Println(run.WorkflowID, run.RunID)
	}
	return nil
}
```

Um cliente de Go define atributos de busca no início com
`client.StartOptions.SearchAttributes` e filtra listas de workflows por eles com
`ListOptions.Query`. No código de workflow, `workflow.UpsertSearchAttributes`
aceita construtores tipados como `workflow.SearchAttributeKeyword` e
`workflow.SearchAttributeDatetime`, e `workflow.RemoveSearchAttribute` remove
uma chave. `description.SearchAttributes()` devolve os atributos atuais da
execução. O SDK de Go não registra atributos de busca; use o cliente de outro
SDK, a CLI ou a API HTTP para registrar `OrderStatus`. Consulte [Memo e
atributos de busca](https://go.durable-workflow.com/sdk/workflow/#UpsertMemo) na
documentação do Go.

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
        $context->upsertSearchAttributes(['OrderStatus' => 'charging'], ['OrderStatus' => 'keyword']);
        $receipt = $context->activity('orders.charge', [$orderId]);
        $context->upsertSearchAttributes(['OrderStatus' => 'charged'], ['OrderStatus' => 'keyword']);

        return $receipt;
    }
}

$client = new Client(
    baseUri: getenv('DURABLE_WORKFLOW_SERVER_URL'),
    token: getenv('DURABLE_WORKFLOW_AUTH_TOKEN'),
);

$client->createSearchAttribute('OrderStatus', 'keyword');
$client->startWorkflow(
    workflowType: 'orders.process',
    workflowId: 'order-1042',
    taskQueue: 'orders',
    input: ['1042'],
    searchAttributes: ['OrderStatus' => 'received'],
);
$page = $client->listWorkflows(query: "OrderStatus = 'charged'");
```

O segundo argumento de `upsertSearchAttributes()` declara o tipo de cada valor.
`describeWorkflow()` devolve os `searchAttributes` da execução, e
`listSearchAttributes()` e `deleteSearchAttribute()` gerenciam os registros.
Consulte [O que o cliente pode fazer](https://php.durable-workflow.com/getting-started/client-setup/#what-the-client-can-do)
na documentação do PHP.

</TabItem>
<TabItem value="python" label="Python">

```python
from durable_workflow import Client, workflow


@workflow.defn(name="orders.process")
class OrderProcess:
    def run(self, ctx: workflow.WorkflowContext, order_id: str):
        yield ctx.upsert_search_attributes({"OrderStatus": "charging"})
        receipt = yield ctx.schedule_activity("orders.charge", [order_id])
        yield ctx.upsert_search_attributes({"OrderStatus": "charged"})
        return receipt


async def main(client: Client) -> None:
    await client.create_search_attribute("OrderStatus", "keyword")
    await client.start_workflow(
        workflow_type="orders.process",
        task_queue="orders",
        workflow_id="order-1042",
        input=["1042"],
        search_attributes={"OrderStatus": "received"},
    )
    page = await client.list_workflows(query="OrderStatus = 'charged'")
    for run in page.executions:
        print(run.workflow_id)
```

`ctx.upsert_search_attributes()` é um comando que o código de workflow
produz com `yield`. `describe_workflow()` devolve os `search_attributes` da
execução. Consulte
[Atributos de busca](https://python.durable-workflow.com/guides/client/#list-workflows) na documentação do SDK
de Python.

</TabItem>
<TabItem value="rust" label="Rust">

```rust
use durable_workflow::{Client, SearchAttributeUpdate, Worker, WorkflowListOptions};

fn register(worker: &mut Worker) {
    worker.register_workflow("orders.process", |ctx, input| async move {
        ctx.upsert_search_attributes(SearchAttributeUpdate::new().keyword("OrderStatus", "charging")?)?;
        let receipt = ctx.activity("orders.charge", input).await?;
        ctx.upsert_search_attributes(SearchAttributeUpdate::new().keyword("OrderStatus", "charged")?)?;
        Ok(receipt)
    });
}

async fn charged_orders(client: &Client) -> durable_workflow::Result<()> {
    let page = client
        .list_workflows(WorkflowListOptions::new().query("OrderStatus = 'charged'"))
        .await?;
    for run in page.workflows {
        println!("{} {}", run.workflow_id, run.run_id);
    }
    Ok(())
}
```

`SearchAttributeUpdate` define valores tipados com `keyword`, `string`, `int`,
`float`, `bool`, `datetime` e `keyword_list`, e remove chaves com `delete`.
`WorkflowStartOptions::search_attributes(update)` os define no início, onde um
`delete` é recusado antes de qualquer envio. O SDK de Rust não os registra.
Consulte [Listas de workflows e
histórico](https://rust.durable-workflow.com/durable_workflow/guide/operations/index.html#find-runs-and-read-their-history)
na documentação do Rust.

</TabItem>
<TabItem value="typescript" label="TypeScript">

```ts title="search-attributes.ts"
import { Client } from '@durable-workflow/sdk/client';
import { defineActivity, defineWorkflow } from '@durable-workflow/sdk/workflow';

export const charge = defineActivity<[orderId: string], string>('orders.charge');

export const processOrder = defineWorkflow('orders.process', async (ctx, orderId: string) => {
  ctx.upsertSearchAttributes({ OrderStatus: 'charging' }, { OrderStatus: 'keyword' });
  const receipt = await ctx.activity(charge, orderId);
  ctx.upsertSearchAttributes({ OrderStatus: 'charged' }, { OrderStatus: 'keyword' });
  return receipt;
});

const client = new Client({
  endpoint: process.env.DURABLE_WORKFLOW_SERVER_URL ?? 'http://localhost:8080',
  token: process.env.DURABLE_WORKFLOW_AUTH_TOKEN,
});
await client.start(processOrder, {
  workflowId: 'order-1042',
  taskQueue: 'orders',
  args: ['1042'],
  searchAttributes: { OrderStatus: 'received' },
});

const charged = await client.listWorkflows({ query: 'OrderStatus = "charged"' });
console.log(charged.workflows.map((run) => run.workflowId));
```

O SDK de TypeScript define atributos de busca no início e a partir do código
de workflow, e filtra listas de workflows por eles com `client.listWorkflows()`
ou `client.workflows()`. Ele não registra atributos. Para isso, use o cliente
de outro SDK, a CLI ou a API HTTP. Consulte
[`ctx.upsertSearchAttributes()`](https://typescript.durable-workflow.com/api/sdk/workflow/WorkflowContext/#upsertsearchattributes)
e [`client.listWorkflows()`](https://typescript.durable-workflow.com/api/sdk/client/Client/#listworkflows) na referência da API de TypeScript.

</TabItem>
</Tabs>

## Suporte a atributos de busca por SDK {#search-attribute-support-by-sdk}

| Operação | Go | PHP | Python | Rust | TypeScript |
| --- | --- | --- | --- | --- | --- |
| Registrar, listar e excluir definições | Não | Sim | Sim | Não | Não |
| Definir no início | Sim | Sim | Sim | Sim | Sim |
| Fazer upsert a partir do código de workflow | Sim | Sim | Sim | Sim | Sim |
| Filtrar listas de workflows | Sim | Sim | Sim | Sim | Sim |

## Limites e recusas {#limits-and-refusals}

O Server verifica os atributos antes de gravar qualquer coisa:

- Uma execução contém no máximo 100 atributos, com 65.536 bytes no total.
  As strings são limitadas a 2.048 caracteres, e os keywords e os membros de
  listas a 255. Consulte
  [Tamanho dos atributos de busca](../constraints/structural-limits.md#search-attribute-size).
- As chaves em um upsert têm de 1 a 64 caracteres entre letras, dígitos, `_`,
  `.`, `:` ou `-`, e não podem ser um número. As chaves usadas em filtros
  também precisam ser nomes de registro válidos, então use letras, dígitos e
  `_`, começando com uma letra.
- Um início inválido é recusado com `422` e os campos que falharam.
- Um upsert inválido faz o Server recusar a conclusão de tarefa de workflow
  que o traz, com `422` e o campo do comando que falhou. Nenhum dos comandos
  dessa tarefa é registrado, e a execução permanece onde estava até que um
  worker envie uma conclusão válida.
- Cada upsert acrescenta um evento `SearchAttributesUpserted`, então fazer
  upserts em um loop faz o histórico crescer.

## Visibilidade e filtragem {#visibility-and-filtering}

Descrever um workflow devolve seus `search_attributes`, e cada upsert aparece
no histórico da execução e na exportação do histórico. Para filtrar, passe
uma consulta para `GET /api/workflows?query=...`, como
`OrderStatus = "charged" AND StartTime >= "2026-11-14T00:00:00Z"`. A
[Linguagem de consultas de visibilidade](../polyglot/visibility-query-language.md)
lista os operadores que cada tipo aceita, as regras de aspas e a paginação.

### Filtros de lista de pais e filhos {#parent-child-list-filters}

Um workflow filho começa com os atributos de busca e o memo do pai, e depois
pode fazer upsert dos seus próprios; consulte
[Atributos de busca e memo](./child-workflows.md#child-metadata-inheritance).
Um filtro sobre um atributo herdado corresponde ao pai e a todos os filhos
que ainda trazem o valor. Não há predicado embutido para apenas raízes ou
apenas filhos: `ParentWorkflowId`, `RootWorkflowId` e `IsChildWorkflow` não
são campos de consulta, e registrar um atributo com um desses nomes não o
preenche. Para distinguir pais de filhos, faça o filho fazer upsert de um
valor próprio, como `IsChild = true`, ou leia o pai da execução na sua
descrição.

## Valores datetime {#repair-datetime-search-attributes}

O Server armazena um valor `datetime` como um instante em UTC com precisão
de microssegundos: `2026-10-08T12:34:56.123456+02:00` é armazenado como
`2026-10-08T10:34:56.123456Z`. Envie timestamps com um offset explícito ou
`Z`; um timestamp sem nenhum dos dois é lido como UTC. Os filtros comparam
instantes, então valores gravados com offsets diferentes são comparados
corretamente.

## Continue-as-new {#continue-as-new}

Quando uma execução faz continue-as-new, a nova execução começa com os
atributos de busca e o memo da execução antiga, e pode fazer upserts a
partir daí. Uma nova tentativa de um workflow filho também os mantém.
Consulte [Continuar como novo](./continue-as-new.md).

## Atributos de busca e memo {#search-attributes-vs-memo}

| | Atributos de busca | Memo |
| --- | --- | --- |
| Definição | No início e a partir do código de workflow | No início e a partir do código de workflow |
| Valores | Escalares tipados e listas de keywords | Qualquer valor de payload |
| Indexado para filtros de lista | Sim, quando registrado | Não |
| Histórico | `SearchAttributesUpserted` por upsert | `MemoUpserted` por upsert |

Para valores estruturados que só precisam ser exibidos, use o [memo](./memo.md).
Aplicações Laravel embarcadas existentes passam para essas chamadas com [Migrar
do pacote Laravel](/docs/laravel-adoption/).
