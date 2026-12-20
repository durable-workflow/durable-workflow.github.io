---
sidebar_position: 6
title: ID de workflow
description: Cómo identifica el Durable Workflow Server una instancia de workflow y cada una de sus ejecuciones, las reglas para los ID de workflow que aporta quien llama y cómo leer los ID en el código de workflows y actividades.
tags:
  - authoring
  - workflow-start
keywords:
  - id de workflow
  - id de ejecución
  - id de instancia de workflow
---

import Tabs from '@theme/Tabs';
import TabItem from '@theme/TabItem';

# ID de workflow {#workflow-id}

## ID de instancia e ID de ejecución {#instance-ids-and-run-ids}

El Server identifica un workflow con dos ID que tienen duraciones distintas:

- El **ID de workflow**, también llamado ID de instancia, es el identificador
  público estable. Quien llama lo aporta al iniciar, o el Server lo genera, y
  nunca cambia durante la vida del workflow, ni siquiera con continue-as-new.
- El **ID de ejecución** identifica una ejecución de ese workflow. El Server
  asigna uno nuevo cada vez que crea una ejecución: en el primer inicio y cada
  vez que el workflow continúa como nuevo.

Trata el ID de workflow como el identificador que conservan quienes llaman.
Trata un ID de ejecución como un puntero a una ejecución, útil para inspección,
depuración y auditoría.

## Ciclo de vida del ID de ejecución {#run-id-lifecycle}

Un mismo ID de workflow puede abarcar muchas ejecuciones a lo largo del tiempo:

- Un inicio crea la primera ejecución y su ID de ejecución.
- [Continue-as-new](/docs/features/continue-as-new) cierra la ejecución actual
  con el estado `completed` y el motivo de cierre `continued`, e inicia una
  ejecución nueva con un ID de ejecución nuevo bajo el mismo ID de workflow.

Las peticiones resuelven un ID de workflow a su ejecución actual. Las señales,
consultas, actualizaciones, cancelaciones y terminaciones enviadas a un ID de
workflow llegan a la ejecución más reciente, así que quienes llaman no
necesitan seguir los ID de ejecución a través de continue-as-new. Las señales,
actualizaciones, cancelaciones y terminaciones también tienen una forma dirigida
a una ejecución, `/api/workflows/{workflowId}/runs/{runId}/...`, que el Server
rechaza cuando esa ejecución ya no es la actual. Úsala, o los métodos de
ejecución seleccionada de un SDK, cuando un comando no deba llegar a una
ejecución posterior. El historial, la exportación del historial y la ruta de
descripción aceptan un ID de ejecución explícito para inspeccionar una ejecución
de forma aislada.

El ID de ejecución de un evento de historial, de una fila de listado o de una
exportación siempre pertenece a la ejecución dueña de ese registro. No esperes
que el ID de ejecución del historial de una ejecución anterior coincida con el
ID de ejecución actual del workflow.

## ID de instancia definidos por el usuario {#user-defined-instance-ids}

Un ID de workflow tiene entre 1 y 128 caracteres y solo usa letras y dígitos
ASCII, `.`, `_`, `-` y `:`. No puede ser `.` ni `..`, de modo que siempre sigue
siendo un único segmento de ruta URL. El Server rechaza cualquier otro ID con
`422` antes de crear nada.

Todos los clientes de SDK reciben el ID de workflow como opción de inicio
obligatoria; consulta [Iniciar workflows](./starting-workflows.md). Quien llame
directamente por HTTP puede omitir `workflow_id`, y entonces el Server genera
uno y lo devuelve en la respuesta del inicio.

### Elegir un ID aportado por quien llama {#choosing-a-caller-supplied-id}

Elige un ID que nombre una operación de negocio. Reintentar el mismo inicio debe
reutilizar ese ID; una operación distinta recibe un ID nuevo. Incluye un prefijo
con el tipo de workflow y, cuando haga falta, una referencia opaca al tenant
para evitar colisiones entre aplicaciones que comparten un Server. Por ejemplo,
`order:tenant-7f2:01J9Z6K6Z2EPV5G0C3R8F4M9AN` combina esos prefijos con un
identificador resistente a colisiones.

Los ID de workflow son únicos en todo el Server, no por namespace: un inicio con
un ID ya usado en otro namespace se rechaza con
`workflow_id_reserved_in_namespace`. Un prefijo de tenant es una convención de
nombres, no un límite de autorización; configura el
[aislamiento por namespace](../polyglot/namespace-auth-workers.md) por separado.

El ID no anula la
[política de duplicados](./starting-workflows.md#duplicate-policy). La
predeterminada, `fail`, rechaza un segundo inicio. `use-existing` devuelve la
ejecución abierta sin iniciar otra ni sustituir sus argumentos. Un ID cuya
ejecución se ha cerrado sigue reservado con ambas políticas, e iniciar un tipo
de workflow distinto no lo libera.

### Los ID son metadatos visibles {#ids-are-visible-metadata}

Los ID de workflow aparecen en texto plano en Waterline, las URL, la salida de
la CLI, los logs, las exportaciones del historial y la base de datos. La
codificación Avro no los oculta, y la
[protección de payloads](../polyglot/payload-protection.md) sella los valores de
negocio, no los ID. Usa referencias opacas en lugar de direcciones de correo,
nombres, tokens de acceso u otros datos personales o secretos. Un ID imposible
de adivinar no sustituye a la autorización.

## Leer los ID en el código de workflows y actividades {#read-the-ids}

El código de workflow lee los ID de la ejecución que está ejecutando; no cambian
durante el replay. El código de actividad lee los ID de la ejecución que la
programó.

<Tabs groupId="sdk-language">
<TabItem value="go" label="Go" default>

```go
package orders

import (
	"context"

	dw "go.durable-workflow.com/sdk"
	"go.durable-workflow.com/sdk/worker"
	"go.durable-workflow.com/sdk/workflow"
)

type Order struct {
	ID string
}

type Receipt struct {
	OrderID    string
	WorkflowID string
	RunID      string
}

var RecordReceipt = dw.Activity[Receipt, string]("orders.record-receipt")

func receiptWorkflow(ctx workflow.Context, input Order) (string, error) {
	return workflow.CallActivity(ctx, RecordReceipt, Receipt{
		OrderID:    input.ID,
		WorkflowID: ctx.WorkflowID(),
		RunID:      ctx.RunID(),
	})
}

func recordReceipt(ctx context.Context, input Receipt) (string, error) {
	info, ok := worker.ActivityInfoFromContext(ctx)
	if !ok {
		return "", nil
	}
	// info.WorkflowID and info.RunID name the run that scheduled this activity.
	return info.RunID + ":" + input.OrderID, nil
}
```

El código de workflow lee `ctx.WorkflowID()` y `ctx.RunID()`, y los manejadores
de consultas y actualizaciones leen los mismos métodos en
`workflow.ReadOnlyContext`. Una actividad lee `WorkflowID` y `RunID` desde
`worker.ActivityInfoFromContext`; `WorkflowID` está vacío cuando el Server lo
omite. Consulta [Workflows](../polyglot/go.md#workflows) en la guía del SDK de
Go.

</TabItem>
<TabItem value="php" label="PHP">

```php
<?php

use DurableWorkflow\Attribute\Activity;
use DurableWorkflow\Attribute\Workflow;
use DurableWorkflow\Worker\ActivityContext;
use DurableWorkflow\Worker\WorkflowContext;

final class ReceiptWorkflow
{
    #[Workflow('orders.receipt')]
    public function run(WorkflowContext $context, string $orderId): string
    {
        return $context->activity('orders.record-receipt', [
            $orderId,
            $context->workflowId,
            $context->runId,
        ]);
    }
}

final class ReceiptActivities
{
    #[Activity('orders.record-receipt')]
    public function record(ActivityContext $context, string $orderId, string $workflowId, string $runId): string
    {
        // $context->workflowId and $context->runId name the run that scheduled this activity.
        return "{$context->runId}:{$orderId}";
    }
}
```

</TabItem>
<TabItem value="python" label="Python">

```python
from durable_workflow import activity, workflow


@workflow.defn(name="orders.receipt")
class ReceiptWorkflow:
    def run(self, ctx, order_id):
        identity = {"workflow_id": ctx.workflow_id, "run_id": ctx.run_id}
        return (yield ctx.schedule_activity("orders.record-receipt", [order_id, identity]))


@activity.defn(name="orders.record-receipt")
async def record_receipt(order_id: str, identity: dict) -> str:
    info = activity.context().info
    return f"{info.run_id}:{order_id}"
```

Consulta [Identidad del workflow actual](../polyglot/python.md#workflow-identity).

</TabItem>
<TabItem value="rust" label="Rust">

```rust
use durable_workflow::{json, Worker};

pub fn register(worker: &mut Worker) {
    worker.register_workflow("orders.receipt", |ctx, input| async move {
        let identity = ctx.workflow_identity()?;
        let order_id = input.get(0).cloned().unwrap_or_default();
        ctx.activity(
            "orders.record-receipt",
            json!([order_id, identity.workflow_id, identity.run_id]),
        )
        .await
    });

    worker.register_activity("orders.record-receipt", |ctx, arguments| async move {
        let order_id = arguments.get(0).and_then(|value| value.as_str()).unwrap_or_default();
        Ok(json!(format!("{}:{order_id}", ctx.run_id().unwrap_or_default())))
    });
}
```

`workflow_identity()` devuelve los campos opcionales `workflow_id` y `run_id`.
En una actividad, `ctx.workflow_id()` y `ctx.run_id()` devuelven `None` cuando
un Server más antiguo los omitió.

</TabItem>
<TabItem value="typescript" label="TypeScript">

El SDK de TypeScript no expone ninguno de los dos ID al código de workflow. Una
actividad lee ambos desde `ctx.info`. Cuando el código de workflow necesite el
ID de workflow, pásalo como argumento al iniciar el workflow.

```ts title="receipt.ts"
import { implementActivity } from '@durable-workflow/sdk/worker';
import { defineActivity } from '@durable-workflow/sdk/workflow';

export const recordReceipt = defineActivity<[orderId: string], string>('orders.record-receipt');

export const recordReceiptActivity = implementActivity(recordReceipt, (ctx, orderId) => {
  return `${ctx.info.workflowId ?? 'unknown'}/${ctx.info.runId ?? 'unknown'}:${orderId}`;
});
```

</TabItem>
</Tabs>

Desde un cliente, un inicio devuelve un handle que contiene ambos ID, y cada SDK
puede construir un handle para un ID de workflow existente; consulta
[Estado del workflow](./workflow-status.md#read-a-runs-status).
