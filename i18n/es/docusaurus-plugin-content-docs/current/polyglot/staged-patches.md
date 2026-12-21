---
sidebar_position: 6
title: Parches escalonados
description: Despliega un parche de workflow en todos los workers antes de que ninguna ejecución tome la rama nueva y, después, actívalo, retíralo y elimínalo.
tags: [Go, PHP, Python, Rust, TypeScript, versioning, rollouts, operations]
keywords: [parches escalonados, staged patches, parches de workflow escalonados, despliegue gradual, patched, retirar parche, versionado de workflows, activar parche]
---

import Tabs from '@theme/Tabs';
import TabItem from '@theme/TabItem';

# Parches escalonados {#staged-patches}

Un parche escalonado permite que un despliegue entienda un cambio de workflow antes de que ninguna ejecución lo adopte. Publicas código que contiene ambas ramas, esperas hasta que todos los workers de la cola de tareas puedan reproducir la rama nueva y, después, la activas con una única acción del operador.

Esta página trata el modo servicio: un Native Server con workers de Go, PHP, Python, Rust o TypeScript. Para los ID de cambio, los marcadores y la comprobación de uso de versiones, consulta [Versionado](../features/versioning.md).

## Por qué usar un parche escalonado {#why-stage}

Durante un despliegue gradual, los workers antiguos y nuevos sondean la misma cola de tareas. Con una llamada `patched()` ordinaria, el primer worker nuevo que llega al punto de cambio registra la rama nueva. Si un worker antiguo toma la siguiente tarea de esa ejecución, no puede reproducir una rama que no tiene, así que la tarea falla con un error de reproducción. Una reversión tiene el mismo problema a la inversa.

Un parche escalonado elimina ese intervalo:

- La rama nueva solo se elige después de que todos los workers de workflow activos de la cola declaren que admiten el cambio.
- La activación es un paso explícito y auditado del operador, independiente del despliegue.
- Un worker que no puede reproducir un parche registrado libera la tarea para que la tome un worker compatible. La ejecución sigue abierta; no se envía a reparación de reproducción.

## Requisitos {#requirements}

- Un Native Server con `DW_WORKFLOW_TURN_ENROLLMENT=true` en todos los nodos de servicio. La compatibilidad se publicó por primera vez en Server 3.37.0. Actualiza el esquema y todos los nodos de servicio antes de activar la inscripción; consulta las notas sobre [parches de workflow escalonados](https://github.com/durable-workflow/server/blob/3.53.0/docs/native-crate.md#staged-workflow-patches) del Server.
- Workers que negocien el protocolo de worker 1.24 y declaren los ID de parche que admiten. La compatibilidad se publicó por primera vez en el SDK de Go v0.3.0, el SDK de PHP 3.47.0, el SDK de Python 2.40.0, el SDK de Rust 5.8.0 y el SDK de TypeScript 0.4.0. Los ejemplos de esta página usan el SDK de Go v1.0.0, el SDK de PHP 3.52.0, el SDK de Python 2.44, el SDK de Rust 5.12.1 y el SDK de TypeScript 0.4.0.
- Un token `operator` o `admin` para las solicitudes de preparación y activación.

Solo las ejecuciones que usan turnos lógicos de workflow pueden tomar un parche escalonado. Una ejecución nueva se inscribe cuando la inscripción está activada, al menos un worker de workflow activo atiende la cola y todos los workers de workflow activos de esa cola admiten turnos de workflow. Una ejecución que empieza en una cola vacía o mixta conserva el formato de historial anterior durante toda su vida, y en ella un parche escalonado siempre toma la rama heredada.

## Declarar y bifurcar {#declare-and-branch}

Un ID de cambio se convierte en un parche escalonado cuando el worker lo incluye entre sus ID de parche admitidos. Conserva ambas ramas en el workflow y llama a `patched()` con el mismo ID. Usa la forma booleana `patched()`, no `getVersion()`, porque un parche escalonado siempre usa el rango de `-1` a `1`.

<Tabs groupId="sdk-language">
<TabItem value="go" label="Go" default>

```go
package orders

import (
	dw "go.durable-workflow.com/sdk"
	"go.durable-workflow.com/sdk/worker"
	"go.durable-workflow.com/sdk/workflow"
)

const PricingPatch = "pricing-v2"

type Order struct {
	ID string
}

var (
	ProcessOrder = dw.Workflow[Order, string]("orders.process")
	PriceV1      = dw.Activity[Order, string]("orders.price-v1")
	PriceV2      = dw.Activity[Order, string]("orders.price-v2")
)

func processOrder(ctx workflow.Context, order Order) (string, error) {
	if workflow.Patched(ctx, PricingPatch) {
		return workflow.CallActivity(ctx, PriceV2, order)
	}
	return workflow.CallActivity(ctx, PriceV1, order)
}

func NewWorker(endpoint, token string) (*worker.Worker, error) {
	var registry worker.Registry
	if err := worker.RegisterWorkflow(&registry, ProcessOrder, processOrder); err != nil {
		return nil, err
	}
	return worker.New(&registry, worker.Config{
		Endpoint:          endpoint,
		Token:             token,
		TaskQueue:         "orders",
		SupportedPatchIDs: []string{PricingPatch},
	}), nil
}
```

</TabItem>
<TabItem value="php" label="PHP">

```php
<?php

use DurableWorkflow\Attribute\Workflow;
use DurableWorkflow\Client;
use DurableWorkflow\Worker;
use DurableWorkflow\Worker\WorkflowContext;

final class OrderWorkflow
{
    public const PRICING_PATCH = 'pricing-v2';

    #[Workflow('orders.process')]
    public function run(WorkflowContext $context, string $orderId): string
    {
        if ($context->patched(self::PRICING_PATCH)) {
            return $context->activity('orders.price-v2', [$orderId]);
        }

        return $context->activity('orders.price-v1', [$orderId]);
    }
}

$client = new Client(
    baseUri: getenv('DURABLE_WORKFLOW_SERVER_URL'),
    token: getenv('DURABLE_WORKFLOW_AUTH_TOKEN'),
);

Worker::create($client, 'orders', supportedPatchIds: [OrderWorkflow::PRICING_PATCH])
    ->register(OrderWorkflow::class)
    ->run();
```

</TabItem>
<TabItem value="python" label="Python">

```python
import asyncio
import os

from durable_workflow import Client, Worker, workflow

PRICING_PATCH = "pricing-v2"


@workflow.defn(name="orders.process")
class OrderWorkflow:
    def run(self, ctx, order_id):
        if (yield ctx.patched(PRICING_PATCH)):
            return (yield ctx.schedule_activity("orders.price-v2", [order_id]))
        return (yield ctx.schedule_activity("orders.price-v1", [order_id]))


async def main():
    async with Client(
        os.environ["DURABLE_WORKFLOW_SERVER_URL"],
        token=os.environ["DURABLE_WORKFLOW_AUTH_TOKEN"],
    ) as client:
        worker = Worker(
            client,
            task_queue="orders",
            workflows=[OrderWorkflow],
            supported_patch_ids=[PRICING_PATCH],
        )
        await worker.run()


asyncio.run(main())
```

</TabItem>
<TabItem value="rust" label="Rust">

```rust
use durable_workflow::{Client, Worker};

const PRICING_PATCH: &str = "pricing-v2";

#[tokio::main]
async fn main() -> Result<(), Box<dyn std::error::Error>> {
    let client = Client::builder(std::env::var("DURABLE_WORKFLOW_SERVER_URL")?)
        .token(std::env::var("DURABLE_WORKFLOW_AUTH_TOKEN").ok())
        .build()?;
    let mut worker = Worker::new(client, "orders").supported_patch_ids(&[PRICING_PATCH])?;
    worker.register_workflow("orders.process", |ctx, input| async move {
        if ctx.patched(PRICING_PATCH)? {
            ctx.activity("orders.price-v2", input).await
        } else {
            ctx.activity("orders.price-v1", input).await
        }
    });
    worker.run().await?;
    Ok(())
}
```

</TabItem>
<TabItem value="typescript" label="TypeScript">

```ts title="staged.ts"
import { Worker } from '@durable-workflow/sdk/worker';
import { defineActivity, defineWorkflow } from '@durable-workflow/sdk/workflow';

const PRICING_PATCH = 'pricing-v2';
const priceV1 = defineActivity<[orderId: string], string>('orders.price-v1');
const priceV2 = defineActivity<[orderId: string], string>('orders.price-v2');

const processOrder = defineWorkflow('orders.process', async (ctx, orderId: string) => {
  if (await ctx.patched(PRICING_PATCH)) {
    return ctx.activity(priceV2, orderId);
  }
  return ctx.activity(priceV1, orderId);
});

const worker = new Worker({
  endpoint: process.env.DURABLE_WORKFLOW_SERVER_URL ?? 'http://localhost:8080',
  token: process.env.DURABLE_WORKFLOW_AUTH_TOKEN,
  taskQueue: 'orders',
  workflows: [processOrder],
  supportedPatchIds: [PRICING_PATCH],
});

await worker.run();
```

</TabItem>
</Tabs>

Los ID de cambio se comparan de forma exacta. No pueden estar vacíos ni empezar o terminar con espacios en blanco o con un carácter NUL. Una lista vacía (`[]string{}` en Go) incorpora un worker a los turnos de workflow antes de que admita ningún parche. Omitir la opción mantiene el registro ordinario. En un Server que no negocia parches escalonados, como Native anterior a 3.37.0, un parche declarado toma la rama heredada y no registra nada. Las versiones del SDK de PHP anteriores a 3.52.1 recurren allí al `patched()` ordinario, así que no confíes en un parche declarado con ellas.

## Ciclo de vida {#lifecycle}

| Paso | Qué haces | Estado de la cola | Una ejecución que llega al punto de cambio por primera vez |
| --- | --- | --- | --- |
| 1. Preparar | Registra el ID de cambio en la cola. | `unready` | Toma la rama heredada y no registra nada. |
| 2. Desplegar | Despliega workers que declaren el ID. Sustituye o detén los demás. | `unready` mientras algún worker activo carezca del ID; después, `inactive` | `unready`: como arriba. `inactive`: registra la versión `-1` y toma la rama heredada. |
| 3. Activar | Activa el cambio en la cola. | `active` | Registra la versión `1` y toma la rama nueva. |
| 4. Retirar | Sustituye `patched()` por `deprecatePatch()` y elimina la rama heredada. | `active` | Registra la versión `1`. |
| 5. Eliminar | Elimina la llamada y la declaración cuando ningún historial las necesite. | | El punto de cambio ya no existe. |

En cada paso, una ejecución que ya tiene una decisión la conserva:

- Un marcador registrado decide la rama en cada reproducción, sea cual sea ahora el estado de la cola. Una ejecución que registró `-1` permanece en la rama heredada después de la activación.
- Una ejecución cuyo historial confirmado pasó el punto de cambio sin marcador tomó la rama heredada. La reproducción la mantiene allí, también después de la activación y cuando la ejecución vuelve a llegar al mismo ID de cambio.
- Una ejecución toma una sola decisión por ID de cambio. Las llamadas posteriores a `patched()` con el mismo ID devuelven la primera respuesta.
- El estado de la cola queda fijado cuando un worker reclama la tarea. Una tarea reclamada justo antes de la activación sigue decidiendo como `inactive`; la siguiente reclamación ve `active`.

### 1. Preparar el cambio {#stage}

La preparación registra el ID de cambio para un namespace y una cola de tareas. Todavía no cambia nada para ninguna ejecución.

```bash
curl -fsS -X POST "$DURABLE_WORKFLOW_SERVER_URL/api/task-queues/orders/staged-workflow-patches" \
  -H "Authorization: Bearer $DW_OPERATOR_TOKEN" \
  -H "X-Namespace: orders-prod" \
  -H "X-Durable-Workflow-Control-Plane-Version: 2" \
  -H "Content-Type: application/json" \
  -d '{"change_id": "pricing-v2"}'
```

La respuesta tiene un `outcome` de `staged`, o `already_staged` cuando repites la solicitud, y el parche con su `state`. La solicitud se rechaza con `409 workflow_turn_enrollment_disabled` mientras la inscripción está desactivada.

### 2. Desplegar workers que lo declaren {#roll-out}

Despliega la compilación que contiene ambas ramas y declara el ID. Los workers antiguos y nuevos pueden ejecutarse en paralelo. Mientras algún worker de workflow activo de la cola carezca del ID, el parche permanece `unready` y las decisiones nuevas toman la rama heredada sin escribir un marcador.

Vigila el estado:

```bash
curl -fsS "$DURABLE_WORKFLOW_SERVER_URL/api/task-queues/orders/staged-workflow-patches" \
  -H "Authorization: Bearer $DW_OPERATOR_TOKEN" \
  -H "X-Namespace: orders-prod" \
  -H "X-Durable-Workflow-Control-Plane-Version: 2"
```

Cada entrada de `patches` tiene `change_id`, `state` (`unready`, `inactive` o `active`), el indicador permanente `active`, y quién lo preparó y lo activó, y cuándo.

El parche pasa a `inactive` cuando al menos un worker de workflow activo atiende la cola y todos los workers de workflow activos declaran el ID. Los workers que solo ejecutan actividades no cuentan. Un worker ocupado sigue contando. Un worker que se detuvo sin darse de baja cuenta hasta que su heartbeat queda obsoleto. Mientras el parche está `inactive`, una decisión nueva registra `-1`, de modo que la elección heredada de esa ejecución es duradera antes de que se active nada.

### 3. Activar {#activate}

```bash
curl -fsS -X POST "$DURABLE_WORKFLOW_SERVER_URL/api/task-queues/orders/staged-workflow-patches/activate" \
  -H "Authorization: Bearer $DW_OPERATOR_TOKEN" \
  -H "X-Namespace: orders-prod" \
  -H "X-Durable-Workflow-Control-Plane-Version: 2" \
  -H "Content-Type: application/json" \
  -d '{"change_id": "pricing-v2"}'
```

El Server comprueba que esté listo en la misma transacción. Rechaza la solicitud con `409 staged_workflow_patch_unready` si no hay ningún worker de workflow activo o si algún worker de workflow activo carece del ID, y con `404 staged_workflow_patch_not_found` para un ID que no se preparó. Una repetición responde `already_active`.

Después de la activación, las reclamaciones nuevas ven `active`, y una ejecución que llega al punto de cambio por primera vez registra `1` y toma la rama nueva. La activación es permanente. El Server registra el operador y la hora.

### 4. Retirar la rama heredada {#deprecate}

Antes de eliminar la rama heredada, ejecuta la [comprobación de uso de versiones](../features/versioning.md#check-version-usage) con una versión mínima de `1`:

```bash
dw workflow:version-usage orders.process pricing-v2 --min-version=1 --namespace=orders-prod
```

Continúa solo cuando **legacy** y **unknown** sean ambos cero. Legacy cuenta las ejecuciones abiertas que registraron `-1`. Unknown incluye las ejecuciones que tomaron la rama heredada sin marcador y las que aún no han llegado al punto de cambio.

Después, sustituye `patched()` por `deprecatePatch()` en el mismo lugar, con el mismo ID, y elimina la rama heredada. Conserva el ID entre los ID de parche admitidos del worker: los workers lo siguen necesitando para reproducir las ejecuciones que registraron un marcador.

<Tabs groupId="sdk-language">
<TabItem value="go" label="Go">

```go
func processOrder(ctx workflow.Context, order Order) (string, error) {
	workflow.DeprecatePatch(ctx, PricingPatch)
	return workflow.CallActivity(ctx, PriceV2, order)
}
```

</TabItem>
<TabItem value="php" label="PHP">

```php
#[Workflow('orders.process')]
public function run(WorkflowContext $context, string $orderId): string
{
    $context->deprecatePatch(self::PRICING_PATCH);

    return $context->activity('orders.price-v2', [$orderId]);
}
```

</TabItem>
<TabItem value="python" label="Python">

```python
@workflow.defn(name="orders.process")
class OrderWorkflow:
    def run(self, ctx, order_id):
        yield ctx.deprecate_patch(PRICING_PATCH)
        return (yield ctx.schedule_activity("orders.price-v2", [order_id]))
```

</TabItem>
<TabItem value="rust" label="Rust">

```rust
worker.register_workflow("orders.process", |ctx, input| async move {
    ctx.deprecate_patch(PRICING_PATCH)?;
    ctx.activity("orders.price-v2", input).await
});
```

</TabItem>
<TabItem value="typescript" label="TypeScript">

```ts title="staged-deprecated.ts"
import { defineActivity, defineWorkflow } from '@durable-workflow/sdk/workflow';

const PRICING_PATCH = 'pricing-v2';
const priceV2 = defineActivity<[orderId: string], string>('orders.price-v2');

export const processOrder = defineWorkflow('orders.process', async (ctx, orderId: string) => {
  await ctx.deprecatePatch(PRICING_PATCH);
  return ctx.activity(priceV2, orderId);
});
```

</TabItem>
</Tabs>

`deprecatePatch()` mantiene el punto de cambio en el workflow, de modo que los marcadores registrados siguen correspondiendo a una llamada. No devuelve ninguna decisión de rama.

### 5. Eliminar la llamada {#remove}

Elimina la llamada a `deprecatePatch()` y el ID de los ID de parche admitidos solo cuando ninguna ejecución abierta ni ningún historial que aún reproduzcas contenga un marcador para él. Eso incluye consultas, pruebas de reproducción sin conexión e historiales exportados. Un worker que no declara el ID libera cualquier tarea cuyo historial tenga un marcador de parche escalonado para él. La mayoría de los workflows puede conservar `deprecatePatch()` indefinidamente.

El Server conserva en la cola el cambio preparado. No reutilices el ID de cambio para un cambio distinto.

## Revertir {#roll-back}

Conserva la compatibilidad con turnos de workflow en todas las compilaciones a las que podrías revertir. Las ejecuciones que usan turnos de workflow necesitan un worker que los admita. Una compilación de reversión que se incorpora con una lista de parches vacía puede tomar el trabajo ordinario de la cola mientras una compilación que declara el parche atiende las ejecuciones que lo registraron.

**Antes de la activación.** Revierte libremente. Un worker activo sin el ID vuelve a dejar el parche `unready`, así que las decisiones nuevas toman la rama heredada sin marcador. Las ejecuciones que registraron `-1` necesitan un worker que declare el ID. Un worker que carece del ID libera esa tarea con el motivo `unsupported_workflow_patch`, y la tarea espera hasta que sondee un worker compatible. Conserva al menos un worker que declare el ID hasta que terminen esas ejecuciones.

**Después de la activación.** La activación no se puede deshacer. Revertir a workers que carecen del ID deja el parche `unready`: las decisiones nuevas vuelven a tomar la rama heredada, y las ejecuciones que registraron `1` o `-1` siguen necesitando un worker que declare el ID. En cuanto todos los workers activos vuelven a declararlo, las decisiones nuevas toman la rama nueva, porque la activación sigue vigente. Conserva la rama heredada en todas las compilaciones hasta el paso de retirada, ya que las decisiones tomadas en estado `unready` todavía la usan. Si la propia rama nueva es incorrecta, corrige hacia delante con un ID de cambio nuevo que prepares y actives de la misma manera.

**Dejar de inscribir ejecuciones nuevas.** Establecer `DW_WORKFLOW_TURN_ENROLLMENT=false` en los nodos de servicio impide que se inscriban ejecuciones nuevas y rechaza las solicitudes de preparación y activación. Las ejecuciones que empiezan mientras está desactivado usan el formato de historial anterior, por lo que toman la rama heredada. Las ejecuciones con seguimiento conservan sus decisiones registradas y siguen necesitando workers compatibles.

Una tarea liberada nunca se convierte en un fallo de reproducción. Una discrepancia real del historial, como un cambio en el código del workflow, sigue la ruta normal de [fallo y reparación de reproducción](../failures-and-recovery.md).

## Temas relacionados {#related}

- [Versionado](../features/versioning.md): ID de cambio, marcadores y la comprobación de uso de versiones.
- [Compatibilidad y enrutamiento de workers](./worker-compatibility-routing.md)
- [Despliegue de identificadores de compilación de workers](./worker-build-id-rollout.md)
- [Contrato de parches de workflow escalonados](https://github.com/durable-workflow/workflow/blob/main/docs/architecture/staged-workflow-patches.md)
