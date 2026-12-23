---
sidebar_position: 10
title: Atributos de búsqueda
description: Registra atributos de búsqueda tipados en el Durable Workflow Server, fíjalos al iniciar o desde el código de workflow y filtra por ellos los listados de workflows, en Go, PHP, Python, Rust y TypeScript.
tags:
  - visibility
  - search-attributes
keywords:
  - atributos de búsqueda
  - visibilidad de workflows
  - filtrar workflows
---

import Tabs from '@theme/Tabs';
import TabItem from '@theme/TabItem';

# Atributos de búsqueda {#search-attributes}

Los atributos de búsqueda son pares clave-valor tipados de una ejecución de
workflow que el Server indexa. Fíjalos al iniciar un workflow o desde el código
de workflow a medida que avanza la ejecución, y después filtra por ellos los
listados de workflows, por ejemplo todos los pedidos cuyo estado es `charged`.
Usa el [memo](./memo.md) para los valores que solo hay que mostrar, no filtrar,
y una [consulta](./queries.md) para hacer una pregunta a un workflow en
ejecución.

Los valores de los atributos de búsqueda se guardan y se muestran como texto plano
a cualquiera que pueda listar o describir workflows en el
namespace. No pongas en ellos secretos, tokens ni datos personales.

## Registrar atributos {#registering-attributes}

Un namespace mantiene una lista de atributos registrados, cada uno con un tipo.
`POST /api/search-attributes` con un cuerpo como
`{"name": "OrderStatus", "type": "keyword"}` registra uno, y requiere un token
de administrador. `GET /api/search-attributes` lista los atributos registrados
y los del sistema, y `DELETE /api/search-attributes/{name}` elimina un
registro. El [comando de la CLI](../polyglot/cli-reference.md)
`dw search-attribute:create` hace lo mismo.

| Tipo | Valores |
| --- | --- |
| `keyword` | Una cadena de hasta 255 caracteres, comparada como un todo. |
| `string` (o `text`) | Una cadena de hasta 2.048 caracteres. |
| `int` | Un número entero. |
| `float` (o `double`) | Un número. |
| `bool` | `true` o `false`. |
| `datetime` | Una marca de tiempo RFC 3339, guardada como un instante UTC. |
| `keyword_list` | Una lista de cadenas, cada una de hasta 255 caracteres. |

El Server rechaza un registro cuando:

| Rechazo | Estado y `reason` |
| --- | --- |
| El nombre no empieza por una letra, usa caracteres distintos de letras, dígitos y `_`, o supera los 128 caracteres. | `422`, con `name` |
| El nombre es un atributo del sistema, como `WorkflowType`, `WorkflowId`, `Status` o `StartTime`, un alias de uno de ellos, o empieza por `__`. | `409`, `name_reserved` |
| El nombre ya está registrado. | `409`, `attribute_already_exists`, con el tipo existente |
| El namespace ya tiene `DW_MAX_SEARCH_ATTRIBUTES` atributos personalizados (100). | `422`, `search_attribute_limit_reached` |

Una clave registrada debe llevar un valor de su tipo, y un inicio o un upsert
con el tipo incorrecto se rechaza. Una clave que no está registrada se sigue
aceptando, y el Server infiere su tipo: un booleano, un entero, un número, una
lista de cadenas o una cadena, que es un `keyword` salvo que supere los 255
caracteres o contenga espacios en blanco. Registrar un atributo no afecta a los
workflows que escriben otras claves.

Solo los atributos registrados se pueden usar en un filtro de listado. Eliminar
un registro deja de comprobar el tipo de la clave e invalida los filtros sobre
ella; los valores guardados se conservan. Para cambiar el tipo de un atributo,
registra un nombre nuevo, escríbelo desde tus workflows y filtra por él cuando
las ejecuciones se hayan puesto al día. Un valor guardado con el tipo antiguo no
se convierte.

## Fijar atributos y filtrar por ellos {#set-attributes-and-filter-by-them}

Al iniciar, un cliente pasa los atributos de búsqueda con la petición de
inicio. Desde el código de workflow, un comando de upsert fija o elimina
claves; el worker lo envía con los demás comandos de la tarea. El Server fusiona
cada upsert con los atributos de la ejecución y registra un evento
`SearchAttributesUpserted`. Fijar una clave a `null`, o a una cadena vacía, la
elimina. El replay lee el evento registrado y no vuelve a enviar nada.

Cada ejemplo registra `OrderStatus` como `keyword`, lo fija a `received` al
iniciar cuando el SDK lo permite, lo actualiza desde el código de workflow
alrededor de un cobro y lista las ejecuciones en las que vale `charged`.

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

Un cliente de Go fija atributos de búsqueda al iniciar con
`client.StartOptions.SearchAttributes` y filtra por ellos los listados de
workflows con `ListOptions.Query`. En el código de workflow,
`workflow.UpsertSearchAttributes` acepta constructores tipados como
`workflow.SearchAttributeKeyword` y `workflow.SearchAttributeDatetime`, y
`workflow.RemoveSearchAttribute` elimina una clave.
`description.SearchAttributes()` devuelve los atributos actuales de la
ejecución. El SDK de Go no registra atributos de búsqueda; para registrar
`OrderStatus` usa el cliente de otro SDK, la CLI o la API HTTP. Consulta [Memo y
atributos de búsqueda](https://go.durable-workflow.com/sdk/workflow/#UpsertMemo)
en la documentación de Go.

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

El segundo argumento de `upsertSearchAttributes()` declara el tipo de cada
valor. `describeWorkflow()` devuelve los `searchAttributes` de la ejecución, y
`listSearchAttributes()` y `deleteSearchAttribute()` gestionan los registros.
Consulta [Qué puede hacer el cliente](https://php.durable-workflow.com/getting-started/client-setup/#what-the-client-can-do)
en la documentación de PHP.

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

`ctx.upsert_search_attributes()` es un comando que el código de workflow
produce con `yield`. `describe_workflow()` devuelve los `search_attributes` de
la ejecución. Consulta
[Atributos de búsqueda](https://python.durable-workflow.com/guides/client/#list-workflows) en la documentación del
SDK de Python.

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

`SearchAttributeUpdate` fija valores tipados con `keyword`, `string`, `int`,
`float`, `bool`, `datetime` y `keyword_list`, y elimina claves con `delete`.
`WorkflowStartOptions::search_attributes(update)` los fija al iniciar, donde un
`delete` se rechaza antes de enviar nada. El SDK de Rust no los registra.
Consulta [Listados de workflows e historial completo de
ejecuciones](https://rust.durable-workflow.com/durable_workflow/guide/operations/index.html#find-runs-and-read-their-history)
en la documentación de Rust.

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

El SDK de TypeScript fija atributos de búsqueda al iniciar y desde el código de
workflow, y filtra por ellos los listados de workflows con `client.listWorkflows()`
o `client.workflows()`. No registra atributos. Para eso usa el cliente de otro
SDK, la CLI o la API HTTP. Consulta
[`ctx.upsertSearchAttributes()`](https://typescript.durable-workflow.com/api/sdk/workflow/WorkflowContext/#upsertsearchattributes)
y [`client.listWorkflows()`](https://typescript.durable-workflow.com/api/sdk/client/Client/#listworkflows) en la referencia de la API de TypeScript.

</TabItem>
</Tabs>

## Soporte de atributos de búsqueda por SDK {#search-attribute-support-by-sdk}

| Operación | Go | PHP | Python | Rust | TypeScript |
| --- | --- | --- | --- | --- | --- |
| Registrar, listar y eliminar definiciones | No | Sí | Sí | No | No |
| Fijar al iniciar | Sí | Sí | Sí | Sí | Sí |
| Upsert desde el código de workflow | Sí | Sí | Sí | Sí | Sí |
| Filtrar listados de workflows | Sí | Sí | Sí | Sí | Sí |

## Límites y rechazos {#limits-and-refusals}

El Server comprueba los atributos antes de escribir nada:

- Una ejecución tiene como máximo 100 atributos y 65.536 bytes de atributos en
  total. Las cadenas están limitadas a 2.048 caracteres, y los keywords y los
  miembros de lista a 255. Consulta
  [Tamaño de los atributos de búsqueda](../constraints/structural-limits.md#search-attribute-size).
- Las claves de un upsert tienen de 1 a 64 caracteres de letras, dígitos, `_`,
  `.`, `:` o `-`, y no son un número. Las claves que usan los filtros también
  deben ser nombres de registro válidos, así que usa letras, dígitos y `_`,
  empezando por una letra.
- Un inicio no válido se rechaza con `422` y los campos que fallan.
- Un upsert no válido hace que el Server rechace la finalización de la tarea de
  workflow que lo lleva, con `422` y el campo del comando que falla. No se
  registra ninguno de los comandos de esa tarea, y la ejecución se queda donde
  estaba hasta que un worker envía una finalización válida.
- Cada upsert añade un evento `SearchAttributesUpserted`, así que hacer upserts
  en un bucle hace crecer el historial.

## Visibilidad y filtrado {#visibility-and-filtering}

Describir un workflow devuelve sus `search_attributes`, y cada upsert aparece en
el historial de la ejecución y en su exportación de historial. Para filtrar,
pasa una consulta a `GET /api/workflows?query=...`, como
`OrderStatus = "charged" AND StartTime >= "2026-11-14T00:00:00Z"`. El
[lenguaje de consultas de visibilidad](../polyglot/visibility-query-language.md)
enumera los operadores que admite cada tipo, las reglas de entrecomillado y la
paginación.

### Filtros de listado de padres e hijos {#parent-child-list-filters}

Un workflow hijo empieza con los atributos de búsqueda y el memo de su padre, y
después puede hacer upsert de los suyos; consulta
[Atributos de búsqueda y memo](./child-workflows.md#child-metadata-inheritance).
Un filtro sobre un atributo heredado coincide con el padre y con cada hijo que
todavía lleva el valor. No hay ningún predicado integrado para solo raíces o
solo hijos: `ParentWorkflowId`, `RootWorkflowId` e `IsChildWorkflow` no son
campos de consulta, y registrar un atributo con uno de esos nombres no lo
rellena. Para distinguir padres de hijos, haz que el hijo haga upsert de su
propio valor, como `IsChild = true`, o lee el padre de la ejecución en su
descripción.

## Valores datetime {#repair-datetime-search-attributes}

El Server guarda un valor `datetime` como un instante UTC con precisión de
microsegundos: `2026-10-08T12:34:56.123456+02:00` se guarda como
`2026-10-08T10:34:56.123456Z`. Envía las marcas de tiempo con un desfase
explícito o `Z`; una marca de tiempo sin ninguno se lee como UTC. Los filtros
comparan instantes, así que los valores escritos con desfases distintos se
comparan correctamente.

## Continue-as-new {#continue-as-new}

Cuando una ejecución continúa como nueva, la nueva ejecución empieza con los
atributos de búsqueda y el memo de la ejecución anterior, y puede hacer upserts a
partir de ahí. Un reintento de un workflow hijo también los conserva. Consulta
[Continue-As-New](./continue-as-new.md).

## Atributos de búsqueda y memo {#search-attributes-vs-memo}

| | Atributos de búsqueda | Memo |
| --- | --- | --- |
| Se fijan | Al iniciar y desde el código de workflow | Al iniciar y desde el código de workflow |
| Valores | Escalares tipados y listas de keywords | Cualquier valor de payload |
| Indexados para filtros de listado | Sí, cuando están registrados | No |
| Historial | `SearchAttributesUpserted` por upsert | `MemoUpserted` por upsert |

Para valores estructurados que solo hay que mostrar, usa el [memo](./memo.md).
Las aplicaciones Laravel integradas existentes pasan a estas llamadas con
[Migrar desde el paquete de Laravel](/docs/laravel-adoption/).
