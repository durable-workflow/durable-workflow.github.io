---
sidebar_position: 12
title: Cancelar un workflow
description: Deja que un workflow en curso haga limpieza y se detenga, ciérralo de inmediato o cancela solo una parte, en Go, PHP, Python, Rust y TypeScript.
tags:
  - cancellation
  - cleanup
  - cancellation-scopes
keywords:
  - cancelar workflow
  - terminar workflow
  - ámbito de cancelación
  - limpieza
---

import Tabs from '@theme/Tabs';
import TabItem from '@theme/TabItem';

# Cancelar un workflow {#cancel-and-terminate}

| Quieres | Usa | El código del workflow |
| --- | --- | --- |
| Dejar que deshaga lo que ha hecho y luego se detenga | [Cancelar](#cancel) | Recibe un error y puede hacer limpieza |
| Detenerlo ya | [Terminar](#terminate) | No vuelve a ejecutarse |
| Detener una parte y seguir | [Un ámbito de cancelación](#cancellation-scopes) | Sigue después del ámbito |

Una actividad que ya está en marcha se entera de cualquiera de estas cosas en su
siguiente [heartbeat](./heartbeats.md). Lo que haya hecho en otro sistema, hecho
queda.

## Cancelar {#cancel}

| | Cancelar un workflow |
| --- | --- |
| Go | `handle.Cancel(ctx, client.CancelOptions{Reason: "...", CleanupTimeout: 5 * time.Minute})` |
| PHP | `$client->workflowHandle($id)->cancel('...', 300)` |
| Python | `await client.get_workflow_handle(id).cancel(reason="...", cleanup_timeout_seconds=300)` |
| Rust | `handle.cancel(CancelOptions::new().reason("...").cleanup_timeout(Duration::from_secs(300))).await?` |
| TypeScript | `await client.handle(id).cancel('...', { cleanupTimeoutSeconds: 300 })` |
| CLI | `dw workflow:cancel <workflow-id> --reason=... --cleanup-timeout=300` |

Waterline tiene un botón para ello. El motivo y el límite de tiempo son
opcionales. Indica un motivo: se muestra en el historial.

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
limpieza. Hasta entonces sigue abierto, así que `cancel` suele volver antes de que
el workflow haya terminado.

### Qué puede hacer la limpieza {#cleanup-steps}

- **Después de un [ámbito de cancelación](#cancellation-scopes) necesita un escudo.** Si el
  workflow se cancela mientras espera dentro de un ámbito, el siguiente paso después del
  ámbito recibe la cancelación por segunda vez. Sin escudo, ese es el primer paso de tu
  limpieza, y nunca empieza. [Mira cómo se escribe](#cleanup-around-scope).
- **Tiene un límite de tiempo,** 10 minutos si no pones otro, y una hora como
  máximo. Cuando se agota, el Server termina todo lo que sigue abierto en el workflow y
  lo cierra como `cancelled`, con el motivo `cleanup_timed_out`. Cancelar por segunda vez
  no lo amplía. Un workflow hijo que haya iniciado la limpieza sigue su
  [política de cierre del padre](./child-workflows.md#parent-close-policy) y, por
  defecto, continúa.
- **Puede usar cualquier paso** que un workflow pueda usar en otro momento, salvo
  continue-as-new. Este termina el workflow como `cancelled`, y no empieza ninguna
  ejecución nueva. Después de un [ámbito de cancelación](#cancellation-scopes), no uses
  continue-as-new dentro del escudo: empieza una ejecución nueva y recibe la cancelación
  otra vez.
- **Si falla,** el workflow termina igualmente como `cancelled`, con el motivo
  `cleanup_failed`. El error está en su último evento, en Waterline y en la respuesta de la
  API. Así ves, por ejemplo, que se rechazó un reembolso.

Una [saga](./sagas.md) ejecuta así sus pasos de compensación, sin que tengas que
hacer nada.
En Go, llama a `Compensate` dentro de un ámbito con escudo si el workflow usa un ámbito
de cancelación.

### Cuando no hay limpieza {#nothing-to-clean-up}

- **No hay ningún worker en marcha.** El workflow sigue abierto hasta que se agota el
  límite de tiempo. Su página en Waterline y la respuesta de `dw workflow:cancel`
  dicen hasta cuándo. [Termínalo](#terminate) si no quieres esperar.
- **Ningún worker ha tomado aún el workflow,** o es una actividad que se inició por sí
  sola. Entonces no hay nada que limpiar, y se cierra de inmediato.
- **El workflow tiene más de 10.000 eventos de historial.** No puede dar otro paso, así
  que se cierra de inmediato y no se ejecuta ninguna limpieza. Consulta
  [Presupuesto de historial](./continue-as-new.md#history-budget).

### Qué pasa con una actividad en curso {#activity-policies}

Cada actividad tiene una política de cancelación en sus opciones:

| Política | La actividad | El workflow |
| --- | --- | --- |
| `try_cancel` (predeterminada) | Recibe la petición de detenerse | Empieza su limpieza de inmediato |
| `wait_cancellation_completed` | Recibe la petición de detenerse | Espera a que la actividad se haya detenido y luego empieza su limpieza |
| `abandon` | Sigue | Empieza su limpieza de inmediato |

Los workflows hijos tienen [sus
propias políticas](./child-workflows.md#child-cancellation-policy).

## Terminar {#terminate}

Terminar cierra el workflow de inmediato, junto con sus actividades y temporizadores
abiertos. Su código ya no se ejecuta: ni `finally` ni pasos de compensación. También
pone fin a una limpieza en curso. El estado es `terminated`.

| | Terminar un workflow |
| --- | --- |
| Go | `handle.Terminate(ctx, client.TerminationOptions{Reason: "..."})` |
| PHP | `$client->workflowHandle($id)->terminate('...')` |
| Python | `await client.get_workflow_handle(id).terminate(reason="...")` |
| Rust | `client.terminate_workflow(id, WorkflowCommandOptions::new().reason("..."))` |
| TypeScript | `await client.handle(id).terminate('...')` |
| CLI | `dw workflow:terminate <workflow-id> --reason=...` |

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
- Un ámbito cancelado tiene 30 segundos para terminar, salvo que le
  [des más tiempo](#scope-time-limit).
- Al cancelar un ámbito se cancelan también los que contiene, salvo los
  protegidos.
- Un manejador de actualizaciones puede cancelar el ámbito en el que espera el
  workflow.

### Dar tiempo suficiente a un ámbito cancelado {#scope-time-limit}

Cuando un workflow cancela un ámbito, la cancelación tiene que llegar al workflow
en 30 segundos. Si no, el workflow se queda atascado y sigue abierto. Se nota en su
historial: tiene `CancellationScopeRequested`, pero no `CancellationScopeDelivered`.
Ocurre cuando:

- ningún worker se ejecuta durante 30 segundos después de cancelar el ámbito, o
- un escudo dentro del ámbito está abierto más de 30 segundos.

Por eso, dale más tiempo al ámbito al cancelarlo, hasta una hora:

| | Cancelar un ámbito con cinco minutos |
| --- | --- |
| Go | `scope.Cancel(ctx, workflow.ScopeCancelOptions{Reason: reason, CleanupTimeout: 5 * time.Minute})` |
| PHP | `$scope->cancel($reason, cleanupTimeoutSeconds: 300)` |
| Python | `yield scope.cancel(reason, cleanup_timeout_seconds=300)` |
| Rust | `scope.cancel_with_cleanup_timeout(Some(reason), Duration::from_secs(300))?` |
| TypeScript | `scope.cancel(reason, { cleanupTimeoutSeconds: 300 })` |

- **En Python, un escudo dentro del ámbito no retiene esta cancelación.** El paso
  que está en el escudo se detiene. Haz la limpieza después del ámbito.
- **En TypeScript, sal del ámbito cancelado en cuanto termine un escudo dentro de
  él,** con `return` o `throw`. Si el código continúa en el ámbito, la cancelación
  llega solo después del siguiente paso, aunque le hayas dado más tiempo.
- **Si un workflow ya está atascado,** termínalo con Terminate y haz a mano el
  resto de su limpieza. Cancelarlo ya no inicia la limpieza.

Cancelar todo el workflow no tiene este límite.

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
		shield := workflow.CancellationScopeOptions{Shielded: true}
		cleanupErr := workflow.WithCancellationScope(ctx, shield, func(ctx workflow.Context, _ *workflow.CancellationScope) error {
			_, err := workflow.CallActivity(ctx, ReleaseStock, order)
			return err
		})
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

En un escudo dentro de un ámbito, inicia los pasos con `ctx`, no con el ámbito. Un paso del
ámbito se cancela con él, también dentro de un escudo.

</TabItem>
</Tabs>

En Go, el escudo es un segundo ámbito con `Shielded: true`.

## Examinar un workflow cancelado {#status-and-history}

`dw debug workflow <workflow-id>` y Waterline muestran qué se canceló, qué
actividades lo confirmaron y cómo terminó la limpieza. En el historial, busca
`CooperativeCancellationRequested` y `CooperativeCancellationDelivered`. Si
falta el segundo, la limpieza nunca se ejecutó.
