---
sidebar_position: 12
title: Cancelar un workflow
description: Detén un workflow en curso de inmediato o deja que antes haga limpieza, y cancela solo una parte, en Go, PHP, Python, Rust y TypeScript.
tags:
  - cancellation
  - cleanup
  - cancellation-scopes
keywords:
  - cancelar workflow
  - terminar workflow
  - solicitar cancelación
  - ámbito de cancelación
  - limpieza
---

import Tabs from '@theme/Tabs';
import TabItem from '@theme/TabItem';

# Cancelar un workflow {#cancel-and-terminate}

| Quieres | Usa | El código del workflow |
| --- | --- | --- |
| Dejar que deshaga lo que ha hecho y luego se detenga | [Solicitar la cancelación](#request-cancellation) | Recibe un error y puede hacer limpieza |
| Detenerlo ya | [Cancelar o terminar](#cancel-or-terminate) | No vuelve a ejecutarse |
| Detener una parte y seguir | [Un ámbito de cancelación](#cancellation-scopes) | Sigue después del ámbito |

Una actividad que ya está en marcha se entera de cualquiera de estas cosas en su
siguiente [heartbeat](./heartbeats.md). Lo que haya hecho en otro sistema, hecho
queda.

## Solicitar la cancelación {#request-cancellation}

| SDK | Solicitud desde el cliente |
| --- | --- |
| Go | `handle.RequestCancellation(ctx, client.CancellationOptions{Reason: "...", CleanupTimeout: 5 * time.Minute})` |
| PHP | `$client->workflowHandle($id)->requestCancellation('...', 300)` |
| Python | `await client.get_workflow_handle(id).request_cancellation(reason="...", cleanup_timeout_seconds=300)` |
| Rust | `client.request_workflow_cancellation(id, CooperativeCancellationOptions::new().reason("...").cleanup_timeout_seconds(300))` |
| TypeScript | `await client.handle(id).requestCancellation('...', { cleanupTimeoutSeconds: 300 })` |

El workflow recibe la solicitud como un error en el paso que está esperando.
Captúralo, haz limpieza y vuelve a lanzarlo. Cada ejemplo libera las existencias
reservadas cuando se cancela el envío:

<Tabs groupId="sdk-language">
<TabItem value="go" label="Go" default>

```go
package shipping

import (
	"errors"

	dw "go.durable-workflow.com/sdk"
	"go.durable-workflow.com/sdk/workflow"
)

type Order struct {
	ID string
}

var (
	ShipOrder    = dw.Activity[Order, string]("orders.ship")
	ReleaseStock = dw.Activity[Order, string]("inventory.release")
)

func shipOrder(ctx workflow.Context, order Order) (string, error) {
	result, err := workflow.CallActivity(ctx, ShipOrder, order)
	var cancelled *workflow.CancellationError
	if errors.As(err, &cancelled) {
		if _, cleanupErr := workflow.CallActivity(ctx, ReleaseStock, order); cleanupErr != nil {
			return "", cleanupErr
		}
		return "", err
	}
	return result, err
}
```

</TabItem>
<TabItem value="php" label="PHP">

```php
<?php

use DurableWorkflow\Attribute\Workflow;
use DurableWorkflow\Exception\WorkflowCancelled;
use DurableWorkflow\Worker\WorkflowContext;

final class ShipOrderWorkflow
{
    #[Workflow('orders.ship-order')]
    public function run(WorkflowContext $context, string $orderId): string
    {
        try {
            return $context->activity('orders.ship', [$orderId]);
        } catch (WorkflowCancelled $request) {
            $context->cancellationShield(
                static fn () => $context->activity('inventory.release', [$orderId]),
            );

            throw $request;
        }
    }
}
```

</TabItem>
<TabItem value="python" label="Python">

```python
from durable_workflow import workflow
from durable_workflow.errors import WorkflowCancelled


@workflow.defn(name="orders.ship-order")
class ShipOrder:
    def run(self, ctx, order_id):
        try:
            return (yield ctx.schedule_activity("orders.ship", [order_id]))
        except WorkflowCancelled:
            with ctx.cancellation_shield():
                yield ctx.schedule_activity("inventory.release", [order_id])
            raise
```

</TabItem>
<TabItem value="rust" label="Rust">

```rust
use durable_workflow::{json, Error, Worker};

pub fn register(worker: &mut Worker) {
    worker.register_workflow("orders.ship-order", |ctx, input| async move {
        let order_id = input.get(0).cloned().unwrap_or_default();
        match ctx.activity("orders.ship", json!([order_id.clone()])).await {
            Err(Error::CooperativeCancellationRequested(request)) => {
                let _shield = ctx.cancellation_shield()?;
                ctx.activity("inventory.release", json!([order_id])).await?;
                Err(Error::CooperativeCancellationRequested(request))
            }
            other => other,
        }
    });
}
```

</TabItem>
<TabItem value="typescript" label="TypeScript">

```ts title="ship-order.ts"
import { CancelledError, defineActivity, defineWorkflow } from '@durable-workflow/sdk/workflow';

const ship = defineActivity<[orderId: string], string>('orders.ship');
const releaseStock = defineActivity<[orderId: string], string>('inventory.release');

export const shipOrder = defineWorkflow('orders.ship-order', async (ctx, orderId: string) => {
  try {
    return await ctx.activity(ship, orderId);
  } catch (error) {
    if (error instanceof CancelledError) {
      await ctx.activity(releaseStock, orderId);
    }
    throw error;
  }
});
```

</TabItem>
</Tabs>

El workflow termina entonces como `cancelled`, devuelva lo que devuelva la
limpieza.

**Actívalo en los workers.** Los workers de Go y TypeScript siempre pueden
hacerlo. Los demás necesitan un ajuste:

| SDK | Ajuste |
| --- | --- |
| PHP | `enableCooperativeCancellation: true` para el worker. Ejecuta al menos dos procesos de worker, porque un proceso atiende una sola tarea a la vez. |
| Python | `capabilities=["cooperative_cancellation"]` para el worker |
| Rust | `.cooperative_cancellation(true)` en el worker |

### Qué puede hacer la limpieza {#cleanup-steps}

- **Tiene un límite de tiempo,** 10 minutos si no pones otro, y una hora como
  máximo. Cuando se agota, el Server termina el workflow. Solicitarla por
  segunda vez no lo amplía.
- **Puede usar** actividades, actividades locales, temporizadores, efectos
  secundarios, memos, atributos de búsqueda, marcadores de versión y señales a
  otros workflows.
- **No puede usar** un workflow hijo nuevo, un grupo paralelo o una carrera, una
  espera de una señal o de una condición, ni un ámbito nuevo. El Server rechaza
  ese paso, y el resto de la limpieza se pierde. Si tu limpieza necesita algo
  así, pon el trabajo en un ámbito y cancela el ámbito en su lugar.

Una [saga](./sagas.md) ejecuta así sus pasos de compensación, sin que tengas que
hacer nada.

### Qué pasa con una actividad en curso {#activity-policies}

Cada actividad tiene una política de cancelación en sus opciones:

| Política | La actividad | El workflow |
| --- | --- | --- |
| `try_cancel` (predeterminada) | Recibe la petición de detenerse | Empieza su limpieza de inmediato |
| `wait_cancellation_completed` | Recibe la petición de detenerse | Espera a que la actividad se haya detenido y luego empieza su limpieza |
| `abandon` | Sigue | Empieza su limpieza de inmediato |

Usa `wait_cancellation_completed` solo cuando todos los workers que ejecutan
esta actividad tengan activada la cancelación cooperativa. De lo contrario nadie
confirma la parada, y la limpieza se pierde. Los workflows hijos tienen [sus
propias políticas](./child-workflows.md#child-cancellation-policy).

:::caution Una carrera que contiene una espera

Un workflow que espera un grupo o una carrera que contenga una condición, una
señal o un workflow hijo no recibe la solicitud. El Server lo termina sin
limpieza cuando se agota el límite de tiempo.

Para esperar una condición con plazo, pon a la condición un
[límite de tiempo](./condition-waits.md#wait-with-a-time-limit) en lugar de hacerla competir
con un temporizador. Así la solicitud llega.

En lugar de un grupo de condiciones, espera una sola condición que las compruebe todas. Cualquier
otra carrera necesita un ámbito a su alrededor y la limpieza en un escudo, como en
[el ejemplo de más abajo](#cleanup-around-scope). Funciona en PHP y Python, y en TypeScript sin
workflows hijos. En Rust, una carrera con una condición solo puede hacerlo hasta que el workflow
recibe una señal. Go no permite carreras dentro de un ámbito.

:::

## Cancelar o terminar de inmediato {#cancel-or-terminate}

Ambos cierran el workflow de inmediato, junto con sus actividades y
temporizadores abiertos. Su código ya no se ejecuta: ni `finally` ni pasos de
compensación. La única diferencia es el estado, `cancelled` o `terminated`.

<Tabs groupId="sdk-language">
<TabItem value="go" label="Go" default>

```go
package orders

import (
	"context"

	"go.durable-workflow.com/sdk/client"
)

func stopOrder(ctx context.Context, c *client.Client) error {
	handle, err := client.SelectWorkflow[any](ctx, c, "order-42")
	if err != nil {
		return err
	}
	_, err = handle.Cancel(ctx, client.CancelOptions{Reason: "Customer withdrew the order"})
	// or: _, err = handle.Terminate(ctx, client.TerminationOptions{Reason: "Duplicate order"})
	return err
}
```

</TabItem>
<TabItem value="php" label="PHP">

```php
<?php

use DurableWorkflow\Client;

function stopOrder(Client $client): void
{
    $handle = $client->workflowHandle('order-42');

    $handle->cancel('Customer withdrew the order');
    // or: $handle->terminate('Duplicate order');
}
```

</TabItem>
<TabItem value="python" label="Python">

```python
from durable_workflow import Client


async def stop_order(client: Client) -> None:
    handle = client.get_workflow_handle("order-42")
    await handle.cancel(reason="Customer withdrew the order")
    # or: await handle.terminate(reason="Duplicate order")
```

</TabItem>
<TabItem value="rust" label="Rust">

```rust
use durable_workflow::{Client, Result, WorkflowCommandOptions};

pub async fn stop_order(client: &Client) -> Result<()> {
    client
        .cancel_workflow(
            "order-42",
            WorkflowCommandOptions::new().reason("Customer withdrew the order"),
        )
        .await?;
    // or: client.terminate_workflow("order-42", WorkflowCommandOptions::new().reason("Duplicate order"))
    Ok(())
}
```

</TabItem>
<TabItem value="typescript" label="TypeScript">

```ts title="stop-order.ts"
import { Client } from '@durable-workflow/sdk/client';

export async function stopOrder(client: Client): Promise<void> {
  const handle = client.handle('order-42');
  await handle.cancel('Customer withdrew the order');
  // or: await handle.terminate('Duplicate order');
}
```

</TabItem>
</Tabs>

La CLI tiene `dw workflow:cancel` y `dw workflow:terminate`, y Waterline tiene
botones para ambos. Indica un motivo. Se muestra en el historial.

Un workflow que ya ha terminado responde `run_not_active`. Lo que pase con sus
workflows hijos depende de la [política de cierre del
padre](./child-workflows.md#parent-close-policy) de cada uno.

## Cancelar solo una parte {#cancellation-scopes}

Un ámbito agrupa pasos que puedes cancelar juntos mientras el workflow sigue. Es
la forma de decir «detén el envío, pero termina el pedido».

| | Abrir un ámbito | Cancelarlo |
| --- | --- | --- |
| Go | `workflow.WithCancellationScope(ctx, opts, body)` | `scope.Cancel(ctx, workflow.ScopeCancelOptions{Reason: reason})` |
| PHP | `$context->cancellationScope($body)` | `$scope->cancel($reason)` |
| Python | `yield from ctx.cancellation_scope(body)` | `yield scope.cancel(reason)` |
| Rust | `ctx.cancellation_scope(false, body)` | `scope.cancel(Some(reason))?` |
| TypeScript | `ctx.cancellationScope(body)` | `scope.cancel(reason)` |

- El paso que el workflow espera dentro del ámbito recibe la cancelación como un
  error. Captúralo fuera del ámbito y sigue.
- No inicies pasos nuevos en un ámbito cancelado. Haz la limpieza después de él.
- Un ámbito cancelado tiene 30 segundos para terminar. Si tus workers pueden
  estar ausentes más tiempo, pasa a `cancel` un límite de limpieza más largo.
  Pasado ese tiempo, el workflow se queda atascado.
- Al cancelar un ámbito se cancelan también los que contiene, salvo los
  protegidos.
- Un manejador de actualizaciones puede cancelar el ámbito en el que espera el
  workflow.

**Antes de usar ámbitos,** activa la cancelación cooperativa en todos los
workers de la cola de tareas, como se explica arriba. Un worker que no puede
ejecutar ámbitos hace fallar la tarea, y el workflow espera a uno que sí pueda.

### Cuando se cancela todo el workflow dentro de un ámbito {#cleanup-around-scope}

Entonces llegan dos errores: uno en el paso que está dentro del ámbito y otro en
el siguiente paso después de él. Si no lo tienes en cuenta, el segundo
interrumpe tu limpieza antes de que empiece. Un escudo lo retiene:

<Tabs groupId="sdk-language">
<TabItem value="go" label="Go" default>

```go
package shipping

import (
	"errors"

	dw "go.durable-workflow.com/sdk"
	"go.durable-workflow.com/sdk/workflow"
)

type Order struct {
	ID string
}

var (
	ShipOrder    = dw.Activity[Order, string]("orders.ship")
	ReleaseStock = dw.Activity[Order, string]("inventory.release")
)

func shipOrder(ctx workflow.Context, order Order) (string, error) {
	var shipment string
	err := workflow.WithCancellationScope(ctx, workflow.CancellationScopeOptions{}, func(ctx workflow.Context, _ *workflow.CancellationScope) error {
		var err error
		shipment, err = workflow.CallActivity(ctx, ShipOrder, order)
		return err
	})
	var cancelled *workflow.CancellationError
	if errors.As(err, &cancelled) {
		_, cleanupErr := workflow.CallActivity(ctx, ReleaseStock, order)
		var second *workflow.CancellationError
		if errors.As(cleanupErr, &second) && second.ScopeID == "" {
			// The run's own cancellation arrived before the call started. Make it again.
			_, cleanupErr = workflow.CallActivity(ctx, ReleaseStock, order)
		}
		return "", errors.Join(err, cleanupErr)
	}
	return shipment, err
}
```

</TabItem>
<TabItem value="php" label="PHP">

```php
<?php

use DurableWorkflow\Attribute\Workflow;
use DurableWorkflow\Exception\WorkflowCancelled;
use DurableWorkflow\Worker\WorkflowContext;

final class ShipOrderWorkflow
{
    #[Workflow('orders.ship-order')]
    public function run(WorkflowContext $context, string $orderId): string
    {
        try {
            return $context->cancellationScope(
                static fn (): string => $context->activity('orders.ship', [$orderId]),
            );
        } catch (WorkflowCancelled $request) {
            $context->cancellationShield(
                static fn () => $context->activity('inventory.release', [$orderId]),
            );

            throw $request;
        }
    }
}
```

</TabItem>
<TabItem value="python" label="Python">

```python
from durable_workflow import workflow
from durable_workflow.errors import WorkflowCancelled


@workflow.defn(name="orders.ship-order")
class ShipOrder:
    def run(self, ctx, order_id):
        def ship():
            return (yield ctx.schedule_activity("orders.ship", [order_id]))

        try:
            return (yield from ctx.cancellation_scope(ship))
        except WorkflowCancelled:
            with ctx.cancellation_shield():
                yield ctx.schedule_activity("inventory.release", [order_id])
            raise
```

</TabItem>
<TabItem value="rust" label="Rust">

```rust
use durable_workflow::{json, Error, Worker};

pub fn register(worker: &mut Worker) {
    worker.register_workflow("orders.ship-order", |ctx, input| async move {
        let order_id = input.get(0).cloned().unwrap_or_default();
        let shipped = ctx
            .cancellation_scope(false, |scope| {
                let order_id = order_id.clone();
                async move { scope.activity("orders.ship", json!([order_id])).await }
            })
            .await;
        match shipped {
            Err(error @ Error::CancellationScopeRequested(_)) => {
                let _shield = ctx.cancellation_shield()?;
                ctx.activity("inventory.release", json!([order_id])).await?;
                Err(error)
            }
            other => other,
        }
    });
}
```

</TabItem>
<TabItem value="typescript" label="TypeScript">

```ts title="ship-order-scope.ts"
import { CancelledError, defineActivity, defineWorkflow } from '@durable-workflow/sdk/workflow';

const ship = defineActivity<[orderId: string], string>('orders.ship');
const releaseStock = defineActivity<[orderId: string], string>('inventory.release');

export const shipOrder = defineWorkflow('orders.ship-order', async (ctx, orderId: string) => {
  try {
    return await ctx.cancellationScope((scope) => scope.activity(ship, orderId));
  } catch (error) {
    if (error instanceof CancelledError) {
      await ctx.cancellationShield(() => ctx.activity(releaseStock, orderId));
    }
    throw error;
  }
});
```

</TabItem>
</Tabs>

Go no tiene un escudo para esto. El ejemplo hace la llamada de limpieza por
segunda vez cuando la primera se interrumpe.

## Examinar un workflow cancelado {#status-and-history}

`dw debug workflow <workflow-id>` y Waterline muestran qué se canceló, qué
actividades lo confirmaron y cómo terminó la limpieza. En el historial, busca
`CooperativeCancellationRequested` y `CooperativeCancellationDelivered`. Si
falta el segundo, la limpieza nunca se ejecutó.
