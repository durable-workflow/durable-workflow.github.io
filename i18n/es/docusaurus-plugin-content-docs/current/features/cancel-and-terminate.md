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
            $context->activity('inventory.release', [$orderId]);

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

- **Tiene un límite de tiempo,** 10 minutos si no pones otro, y una hora como
  máximo. Cuando se agota, el Server termina todo lo que sigue abierto en el workflow y
  lo cierra como `cancelled`, con el motivo `cleanup_timed_out`. Cancelar por segunda vez
  no lo amplía. Un workflow hijo que haya iniciado la limpieza sigue su
  [política de cierre del padre](./child-workflows.md#parent-close-policy) y, por
  defecto, continúa.
- **Puede usar cualquier paso** que un workflow pueda usar en otro momento, salvo
  continue-as-new. Este termina el workflow como `cancelled`, y no empieza ninguna
  ejecución nueva.
- **Si falla,** el workflow termina igualmente como `cancelled`, con el motivo
  `cleanup_failed`. El error está en su último evento, en Waterline y en la respuesta de la
  API. Así ves, por ejemplo, que se rechazó un reembolso.

Una [saga](./sagas.md) ejecuta así sus pasos de compensación, sin que tengas que
hacer nada.

### Cuando no hay limpieza {#nothing-to-clean-up}

- **No hay ningún worker en marcha.** El workflow sigue abierto hasta que se agota el
  límite de tiempo. Su página en Waterline y la respuesta de `dw workflow:cancel`
  dicen hasta cuándo. [Termínalo](#terminate) si no quieres esperar.
- **Ningún worker ha tomado aún el workflow,** o es una actividad que se inició por sí
  sola. Entonces no hay nada que limpiar, y se cierra de inmediato.

### Qué pasa con una actividad en curso {#activity-policies}

Cada actividad tiene una política de cancelación en sus opciones:

- **`try_cancel` (predeterminada):** La actividad recibe la petición de detenerse. El workflow empieza su limpieza de inmediato.
- **`wait_cancellation_completed`:** La actividad recibe la petición de detenerse. El workflow espera a que la actividad se haya detenido y luego empieza su limpieza. [La espera tiene un límite](#wait-limit), así que la limpieza también se ejecuta si se pierde el worker de la actividad.
- **`abandon`:** La actividad sigue. Si todavía espera a un worker, se inicia igualmente. El workflow empieza su limpieza de inmediato.

Un workflow hijo al que espera el workflow también se cancela, salvo que tenga la política
`abandon`. Consulta [Política de cancelación](./child-workflows.md#child-cancellation-policy).

### Cuánto espera el workflow a una actividad {#wait-limit}

Con `wait_cancellation_completed`, la espera termina con lo que ocurra primero:

- La actividad se ha detenido.
- Se ha agotado su timeout de heartbeat, su timeout start-to-close o su timeout schedule-to-close.
- Se ha perdido su worker y ha vencido su [lease](./heartbeats.md).
- Ha pasado un tercio del tiempo de limpieza. Son 200 segundos de los 10 minutos habituales. Es al
  menos 15 segundos, pero nunca más de la mitad del tiempo de limpieza.

**Así que la actividad puede seguir en marcha mientras el workflow hace la limpieza.** Si no deben
solaparse, haz que la actividad envíe [heartbeats](./heartbeats.md) y ponle un timeout de heartbeat.
Entonces la espera solo termina antes si su worker calla o cuando ha pasado ese tercio del tiempo.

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
  error. Captúralo fuera del ámbito y sigue. Cualquier otro paso que siga abierto en el ámbito
  termina con el mismo error, sin importar dónde lo esperes; un paso que ya ha terminado conserva
  su resultado o su error.
- No inicies pasos nuevos en un ámbito cancelado. Haz la limpieza después de él.
- Los workflows hijos de un ámbito cancelado tienen 30 segundos para su limpieza, salvo que les
  [des más tiempo](#scope-time-limit).
- Al cancelar un ámbito se cancelan también los que contiene, salvo los
  protegidos.
- Un manejador de actualizaciones puede cancelar el ámbito en el que espera el
  workflow.

### El tiempo de limpieza de un ámbito {#scope-time-limit}

Un ámbito cancelado tiene un tiempo de limpieza de 30 segundos. Empieza cuando un worker se
encarga de la cancelación, así que no importa cuánto tiempo no hubo ningún worker en marcha.
Limita dos cosas:

- **La limpieza de un workflow hijo del ámbito.** Pasado ese tiempo, el Server cierra el hijo.
- **La espera a una actividad con `wait_cancellation_completed`.** Pasado ese tiempo, el workflow
  sigue, aunque la actividad no se haya detenido.

Los pasos de tu propia limpieza pueden durar más. Si un hijo o una actividad necesita más tiempo,
indícalo al cancelar el ámbito, hasta una hora:

| | Cancelar un ámbito con cinco minutos |
| --- | --- |
| Go | `scope.Cancel(ctx, workflow.ScopeCancelOptions{Reason: reason, CleanupTimeout: 5 * time.Minute})` |
| PHP | `$scope->cancel($reason, cleanupTimeoutSeconds: 300)` |
| Python | `yield scope.cancel(reason, cleanup_timeout_seconds=300)` |
| Rust | `scope.cancel_with_cleanup_timeout(Some(reason), Duration::from_secs(300))?` |
| TypeScript | `scope.cancel(reason, { cleanupTimeoutSeconds: 300 })` |

**Si el workflow se queda parado después de `CancellationScopeRequested`** y su historial no
tiene `CancellationScopeDelivered` para el mismo ámbito, ningún worker se ha encargado todavía de
la cancelación.

### Cuando se cancela todo el workflow dentro de un ámbito {#cleanup-around-scope}

Entonces el código que sigue al ámbito recibe el error una sola vez, por el ámbito y por el
workflow. Haz la limpieza ahí y vuelve a lanzarlo:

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
		if _, cleanupErr := workflow.CallActivity(ctx, ReleaseStock, order); cleanupErr != nil {
			return "", cleanupErr
		}
		return "", err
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
            $context->activity('inventory.release', [$orderId]);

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
      await ctx.activity(releaseStock, orderId);
    }
    throw error;
  }
});
```

</TabItem>
</Tabs>

**Si tu workflow continúa después de un ámbito cancelado,** comprueba primero si se canceló todo el
workflow. Ningún paso posterior te lo dirá:

| | Se canceló todo el workflow |
| --- | --- |
| Go | `cancelled.RunCancelled` |
| PHP | `$context->isCancellationRequested()` |
| Python | `ctx.is_cancellation_requested` |
| Rust | `ctx.is_cancellation_requested()` |
| TypeScript | `ctx.signal.aborted` |

Si el código del ámbito captura el error y no lo vuelve a lanzar, el siguiente paso después del
ámbito recibe la cancelación.

### Hacer la limpieza dentro de un ámbito {#shield}

Un ámbito cancelado no inicia pasos nuevos. Si la limpieza tiene que estar dentro del ámbito, ponla
en un escudo:

| | Un escudo |
| --- | --- |
| Go | `workflow.WithCancellationScope(ctx, workflow.CancellationScopeOptions{Shielded: true}, body)` |
| PHP | `$context->cancellationShield($body)` |
| Python | `with ctx.cancellation_shield():` |
| Rust | `let _shield = ctx.cancellation_shield()?;` |
| TypeScript | `await ctx.cancellationShield(body)` |

### Si ya hay un escudo abierto {#open-shield}

Si se cancela el workflow mientras está en un escudo, por ejemplo mientras deshace sus pasos
después de un fallo, primero terminan los pasos del escudo. Un paso del escudo que ningún worker
ha iniciado todavía:

- **En Go,** puede iniciarse en cualquier momento.
- **En PHP, Python, Rust y TypeScript,** espera a que el workflow haya respondido a la
  cancelación. Eso tarda unos dos segundos, o hasta que un worker esté libre para ello.

En PHP, Python, Rust y TypeScript:

- **La cancelación de un ámbito que rodea el escudo** también espera. Pero si el workflow ya ha
  salido de un ámbito, el `cancel()` propio de ese ámbito llega a sus pasos, también en el escudo.
- **Después del escudo,** la cancelación llega al siguiente paso que espera el workflow. Detiene
  todos los pasos abiertos que abarca, incluidos los iniciados en el escudo. Si ese paso es el
  primero de una limpieza, la limpieza no empieza, así que ponla en un escudo propio.

Si un paso tiene que iniciarse de inmediato en el escudo, o continuar después de él, ponlo en un
ámbito protegido:

| | Un ámbito protegido |
| --- | --- |
| PHP | `$context->cancellationScope($body, shieldParent: true)` |
| Python | `yield from ctx.cancellation_scope(body, shield_parent=True)` |
| Rust | `ctx.cancellation_scope(true, body).await` |
| TypeScript | `ctx.cancellationScope(body, { shieldParent: true })` |

## Examinar un workflow cancelado {#status-and-history}

`dw debug workflow <workflow-id>` y Waterline muestran qué se canceló, qué
actividades lo confirmaron y cómo terminó la limpieza. En el historial, busca
`CooperativeCancellationRequested` y `CooperativeCancellationDelivered`. Si
falta el segundo, la limpieza nunca se ejecutó.

**Una cancelación puede llegar demasiado tarde.** Si el workflow termina o falla antes de recibir
la cancelación, cuenta su propio final: la ejecución queda `completed` con su resultado, o
`failed`. `dw workflow:describe <workflow-id>` dice entonces cuándo se pidió la cancelación y por qué.
