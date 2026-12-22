---
sidebar_position: 16
title: Cancelar y terminar
description: Cierra una ejecución de workflow como cancelada o terminada, o solicita primero una limpieza cooperativa, con las reglas del Durable Workflow Server y los clientes y el código de workflow de los SDK de Go, PHP, Python, Rust y TypeScript.
tags:
  - cancellation
  - termination
  - workflows
keywords:
  - cancelar workflow
  - terminar workflow
  - cancelación cooperativa
---

import Tabs from '@theme/Tabs';
import TabItem from '@theme/TabItem';

# Cancelar y terminar {#cancel-and-terminate}

El Server ofrece tres formas de detener un workflow en curso:

- **Cancelar** cierra la ejecución de inmediato con el estado `cancelled`.
- **Terminar** cierra la ejecución de inmediato con el estado `terminated`.
- **Solicitar la cancelación** mantiene la ejecución abierta y permite que el
  código de workflow ejecute una limpieza antes de que la ejecución se cierre
  como `cancelled`, dentro de un plazo de limpieza.

Cancelar y terminar nunca reanudan el código de workflow: no se ejecuta ningún
bloque catch, ningún bloque `finally` ni ninguna compensación. Usa una solicitud
de cancelación cuando el workflow deba deshacer trabajo primero.

## Qué registra el Server {#what-the-server-records}

Cancelar y terminar son comandos durables en
`POST /api/workflows/{workflowId}/cancel` y `.../terminate`, que actúan sobre la
ejecución actual del workflow. Un `reason` opcional, de 1.000 caracteres como
máximo, se almacena con el comando y con los eventos del historial. Cuando el
Server acepta el comando, cierra la ejecución en una sola transacción:

1. Registra el comando y un evento `CancelRequested` o `TerminateRequested`
   con el motivo.
2. Cancela las tareas de workflow abiertas de la ejecución, sus actividades
   abiertas (con `ActivityCancelled`) y sus temporizadores pendientes (con
   `TimerCancelled`).
3. Registra un fallo con la categoría `cancelled` o `terminated`, establece el
   estado y el motivo de cierre de la ejecución en `cancelled` o `terminated`,
   y añade un evento terminal `WorkflowCancelled` o `WorkflowTerminated` con el
   ID del fallo y el motivo.
4. Cierra las actualizaciones pendientes, aplica la política de cierre del
   padre de cada hijo abierto y resuelve el padre de la ejecución con
   `ChildRunCancelled` o `ChildRunTerminated`.

Cancelar la ejecución de una actividad no deshace lo que la actividad ya hizo en
otro sistema. El worker de la actividad se entera en su siguiente heartbeat.

### Cuándo se niega el Server {#when-the-server-refuses}

| Caso | Respuesta |
| --- | --- |
| No hay ningún workflow con ese ID en el namespace | `404` con el motivo `instance_not_found` |
| La ejecución actual ya está cerrada | `409` con `outcome: rejected_not_active` y `rejection_reason: run_not_active`; el rechazo se registra igualmente como comando |
| Un comando dirigido a una ejecución nombra una ejecución que ya no es la actual | `409` con el motivo `historical_run_command_rejected` |
| El motivo supera los 1.000 caracteres | `422` con el motivo `invalid_cancellation_reason` |

### Dirigirse a una sola ejecución {#run-targeted-commands}

`POST /api/workflows/{workflowId}/runs/{runId}/cancel` y `.../terminate` solo
actúan si `runId` sigue siendo la ejecución actual. Úsalos cuando una ejecución
pueda haber continuado como nueva desde que leíste su ID, para que el comando
nunca llegue por accidente a una ejecución más reciente.

## Cancelar o terminar una ejecución {#cancel-or-terminate}

Cada ejemplo cierra la ejecución actual de `order-42` con un motivo.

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

Un handle de Go selecciona una ejecución, de modo que `Cancel` y `Terminate` se
dirigen a esa ejecución: `client.SelectWorkflow` resuelve la ejecución actual, y
`client.SelectRun` vincula un ID de ejecución conocido. Cada uno devuelve un
recibo con el `CommandID` del comando.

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

Pasa un ID de ejecución como segundo argumento de `workflowHandle()` y llama a
`cancelSelectedRun()` o `terminateSelectedRun()` para dirigirte a esa ejecución.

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

`cancel_workflow_run` y `terminate_workflow_run` se dirigen a una sola
ejecución.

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

Pasa un ID de ejecución como segundo argumento de `client.handle()` para
dirigirte a esa ejecución.

</TabItem>
</Tabs>

La CLI tiene los mismos comandos: `dw workflow:cancel` y `dw workflow:terminate`.

## Solicitar la cancelación con limpieza {#request-cancellation}

`POST /api/workflows/{workflowId}/runs/{runId}/request-cancellation` pide a la
ejecución que haga limpieza y se detenga. El cuerpo admite un `reason` y un
`cleanup_timeout_seconds` de 1 a 3.600, 600 por defecto. La primera solicitud
devuelve `202`; una repetición devuelve `200` con el ID de solicitud y el plazo
originales, y no lo amplía.

La ejecución sigue abierta. El Server entrega la solicitud al código de workflow
en su siguiente espera durable y, hasta que la ejecución se cierra, solo acepta
comandos de limpieza: actividades, temporizadores, actividades locales, efectos
secundarios y completar o hacer fallar el workflow. Tanto si el código de
workflow retorna como si vuelve a lanzar el error o falla, la ejecución se
cierra como `cancelled`. Si el plazo de limpieza vence antes, el propio Server
la cierra como `cancelled`. Una cancelación o terminación posterior la sigue
cerrando de inmediato.

Los workers que ejecutan el workflow deben admitir la cancelación cooperativa:
los SDK de Go, PHP, Python, Rust y TypeScript la admiten, y en PHP, Python y
Rust los workers deben habilitarla explícitamente. Consulta
[Cancelación cooperativa](../polyglot/cancellation.md) para la capacidad, las
políticas de hijos y actividades y los ámbitos de cancelación.

| SDK | Solicitud desde el cliente |
| --- | --- |
| Go | `handle.RequestCancellation(ctx, client.CancellationOptions{Reason: "...", CleanupTimeout: 5 * time.Minute})` |
| PHP | `$client->workflowHandle($id)->requestCancellation('...', 300)` |
| Python | `await client.get_workflow_handle(id).request_cancellation(reason="...", cleanup_timeout_seconds=300)` |
| Rust | `client.request_workflow_cancellation(id, CooperativeCancellationOptions::new().reason("...").cleanup_timeout_seconds(300))` |
| TypeScript | `await client.handle(id).requestCancellation('...', { cleanupTimeoutSeconds: 300 })` |

## Limpieza protegida tras una solicitud de cancelación {#protected-cleanup}

El código de workflow recibe la solicitud como un error en la llamada durable en
la que está esperando. Captúralo, ejecuta la limpieza y vuelve a lanzarlo. Cada
ejemplo libera el stock reservado cuando se cancela el envío.

La limpieza no puede usar todos los pasos. Un grupo paralelo, un workflow hijo nuevo y
algunos otros se rechazan, y se pierde el resto de la limpieza. Consulta
[Qué puede usar la limpieza](../polyglot/cancellation.md#cleanup-steps).

Si la ejecución se cancela mientras el workflow espera dentro de un ámbito de
cancelación, una llamada de limpieza normal situada después del ámbito nunca
empieza. Consulta
[Limpiar en torno a un ámbito](../polyglot/cancellation.md#cleanup-around-scope).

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

El `*workflow.CancellationError` lleva el ID de la solicitud, el motivo y el
plazo de limpieza. Las llamadas durables posteriores se ejecutan con normalidad
hasta el plazo.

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

Dentro de `cancellationShield()`, las llamadas durables se ejecutan en lugar de
recibir la solicitud de nuevo. El worker debe habilitar la cancelación
cooperativa.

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

`WorkflowCancelled` deriva de `BaseException`, de modo que `except Exception`
no lo captura por accidente.

</TabItem>
<TabItem value="rust" label="Rust">

```rust
use durable_workflow::{json, Error, Worker};

pub fn register(worker: &mut Worker) {
    worker.register_workflow("orders.ship-order", |ctx, input| async move {
        let order_id = input.get(0).cloned().unwrap_or_default();
        match ctx.activity("orders.ship", json!([order_id.clone()])).await {
            Err(Error::WorkflowCancellationRequested(request)) => {
                let _shield = ctx.cancellation_shield()?;
                ctx.activity("inventory.release", json!([order_id])).await?;
                Err(Error::WorkflowCancellationRequested(request))
            }
            other => other,
        }
    });
}
```

Mantén vivo el guard del escudo durante las llamadas de limpieza. El worker debe
construirse con `.cooperative_cancellation(true)`.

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

Una cancelación de la ejecución llega como un `CancelledError` cuyo `scopeId` es
`'root'`, y `ctx.signal` se aborta al mismo tiempo.

</TabItem>
</Tabs>

El plazo de limpieza sigue aplicándose dentro de un escudo, y la terminación y
los timeouts del workflow siguen cerrando la ejecución. Consulta
[Sagas](./sagas.md) para la compensación y
[Timeouts](./timeouts.md#timeout-cleanup) para la limpieza que inicia un plazo.

## Estado e historial {#status-and-history}

Ambos resultados cuentan como fallos en los filtros de listado; el estado sin
procesar y el motivo de cierre los distinguen:

| | Cancelar | Terminar |
| --- | --- | --- |
| Estado y motivo de cierre de la ejecución | `cancelled` | `terminated` |
| Grupo de estado | `failed` | `failed` |
| Categoría de fallo | `cancelled` | `terminated` |
| El código de workflow se ejecuta antes | No | No |
| Actividades y temporizadores abiertos | Cancelados | Cancelados |
| Historial | `CancelRequested`, después `WorkflowCancelled` | `TerminateRequested`, después `WorkflowTerminated` |
| El padre ve | `ChildRunCancelled` | `ChildRunTerminated` |

El historial de una ejecución cancelada tiene este aspecto:

```text
WorkflowStarted
... workflow progress ...
CancelRequested       reason, when supplied
ActivityCancelled     one per open activity
TimerCancelled        one per pending timer
WorkflowCancelled     failure_id, failure_category, closed_reason, reason
```

Waterline ofrece cancelar y terminar en la página de detalle de la ejecución y
muestra cada comando con su motivo y su resultado. Leer el resultado de una
ejecución cancelada o terminada lanza el error de cancelación o terminación del
SDK; no reabre la ejecución.

Si ejecutas workflows con la biblioteca Laravel integrada, consulta
[Llevar una aplicación Laravel al modo servicio](/docs/laravel-adoption/).
