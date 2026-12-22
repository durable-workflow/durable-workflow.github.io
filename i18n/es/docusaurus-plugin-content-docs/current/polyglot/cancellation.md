---
title: Cancelación cooperativa
description: Solicita una limpieza con límite de tiempo en un workflow, sus hijos y sus actividades.
---

import Tabs from '@theme/Tabs';
import TabItem from '@theme/TabItem';

# Cancelación cooperativa {#cooperative-cancellation}

La cancelación cooperativa requiere workers que habiliten la cooperación
explícitamente. Comprueba el descubrimiento del runtime y las capacidades del SDK
antes de utilizarla.

## Solicitar la limpieza {#request-cleanup}

Utiliza `requestCancellation()` en el SDK de PHP, `request_cancellation()` en
Python o Rust, o la ruta `request-cancellation` de Server. La ejecución permanece
activa mientras el código del workflow atiende la solicitud y realiza la
limpieza. Una limpieza satisfactoria termina la ejecución como `Cancelled`.

```http
POST /api/workflows/{workflowId}/runs/{runId}/request-cancellation
X-Durable-Workflow-Control-Plane-Version: 2
Authorization: Bearer <operator-token>
X-Namespace: <namespace>
Content-Type: application/json

{"reason":"Order withdrawn","cleanup_timeout_seconds":300}
```

La ejecución seleccionada debe seguir siendo la actual. La primera solicitud
aceptada devuelve HTTP 202. Un duplicado devuelve HTTP 200 con la identidad y
el plazo de la solicitud original. Cambiar el tiempo de espera en un duplicado
no amplía el presupuesto de limpieza.

El contexto inmutable de cancelación expone los ID de la solicitud y de la raíz,
el motivo, el solicitante, el origen, la hora original, el plazo y el linaje
ordenado. El código del workflow lo recibe en el límite de entrega registrado.
Las llamadas completadas anteriormente se reproducen de la forma habitual.
Los métodos deterministas `deadline()` y `remaining()` permiten que la limpieza
tome las mismas decisiones después de un reinicio.

El método existente `cancel()` cierra la ejecución inmediatamente y no reanuda
la limpieza del workflow. `terminate()` también la cierra inmediatamente, con
el resultado `Terminated`.

## Dar tiempo suficiente a la limpieza {#cleanup-time}

El tiempo cuenta desde la solicitud. El Server da 600 segundos de forma
predeterminada. Si fijas tu propio tiempo, elige bastante más de 60, como en el
ejemplo anterior. En algunas versiones de los SDK, un tiempo más corto puede
hacerte perder toda la limpieza:

| Versión del SDK | 60 segundos o menos | Más de 60 segundos |
| --- | --- | --- |
| Go v1.21.2 | La limpieza puede perderse | La limpieza puede empezar unos 60 segundos tarde |
| PHP 3.63.3 | La limpieza puede perderse | Sin medir |
| Python 2.56.4 | La limpieza puede perderse | La limpieza también puede perderse |
| TypeScript 0.4.5 a 0.4.7 | La limpieza puede perderse | La limpieza puede empezar unos 60 segundos tarde |
| TypeScript 0.1.1, 0.2.0 y 0.4.4 | La limpieza puede perderse | La limpieza también puede perderse |

Estos resultados se midieron con Server 3.74.0. Go v1.21.3, PHP 3.64.0, Python
2.56.5, Rust 6.9.2 y TypeScript 0.4.8 hacen la limpieza en cuestión de segundos. Las demás versiones
no se midieron.

Ocurre cuando la solicitud llega mientras se ejecuta una tarea de workflow y la
tarea termina en la espera de una señal, una condición, un workflow hijo, un
grupo o una selección. Una tarea que termina en la espera de una actividad o de
un temporizador no se ve afectada. El Server rechaza la tarea para poder
entregar antes la cancelación. Estas versiones no devuelven bien la tarea
rechazada. En las versiones en las que la limpieza solo empieza tarde, la
ejecución recibe la siguiente tarea cuando vence el lease, a los 60 segundos. En
las demás, no recibe ninguna más, o cada una vuelve a fallar. Con PHP 3.64.0,
Python 2.56.5 y Rust 6.9.2, la limpieza se detiene después de su primer paso si la tarea
rechazada terminó en la espera de un grupo o de una selección.

La [limpieza activada por plazo](../features/timeouts.md#timeout-cleanup) con un
margen corto puede perderse del mismo modo.

Para encontrar las ejecuciones que perdieron su limpieza, busca ejecuciones
cerradas que tengan un evento `CooperativeCancellationRequested` y ningún
`CooperativeCancellationDelivered`.

## Qué puede usar la limpieza {#cleanup-steps}

La limpieza de una ejecución cancelada solo puede usar algunos pasos. Server
3.75.0 acepta más que las versiones anteriores:

| Paso en la limpieza de una ejecución cancelada | Server 3.75.0 | Server 3.74.0 y anteriores |
| --- | --- | --- |
| Actividad, actividad local, temporizador, efecto secundario | Funciona | Funciona |
| Esperar un workflow hijo iniciado antes de la solicitud y que no se cancela con la ejecución | Funciona | Funciona |
| Memo, atributos de búsqueda, marcador de versión, señal a otro workflow | Funciona | Rechazado |
| Ámbito de cancelación nuevo, aunque esté protegido | Funciona hasta que llega la cancelación de la propia ejecución, por ejemplo en la [limpieza después de un ámbito](#cleanup-around-scope) | Rechazado |
| Workflow hijo nuevo | Rechazado | Rechazado |
| Grupo paralelo o selección, por ejemplo una actividad en carrera con un temporizador | Rechazado | Rechazado |
| Espera de una condición o de una señal | Rechazado | Rechazado |

**Un paso rechazado hace perder el resto de la limpieza.** El Server rechaza
todos los intentos de la tarea de workflow, así que no se ejecuta ningún paso
posterior. Cuando se agota el tiempo de limpieza, cierra la ejecución como
`cancelled` con el resultado de limpieza `deadline_expired`.

Para evitarlo:

- **Ejecuta los pasos uno tras otro.** Si tu SDK puede iniciar una actividad sin
  esperarla, inicia varias y después espera a que termine cada una. Se ejecutan a la vez sin
  necesidad de un grupo.
- **Pon un tiempo de espera a la actividad** en lugar de hacerla competir con un
  temporizador.
- **Cancela un ámbito en lugar de la ejecución** si la limpieza necesita más.
  Tras cancelar un [ámbito](#cancellation-scopes), todos estos pasos funcionan.
  Haz el trabajo en un ámbito y cancélalo desde un manejador de señales o de
  actualizaciones. La ejecución se cierra entonces como completada, no como
  cancelada, salvo que el workflow la haga fallar.

Los mismos pasos pueden aparecer entre la solicitud y la siguiente espera del
workflow. Server 3.75.0 los acepta ahí. En 3.74.0 y versiones anteriores, el memo,
los atributos de búsqueda, el marcador de versión, una señal a otro workflow y un
ámbito nuevo se rechazan ahí, y el workflow nunca recibe la cancelación. Para
abrir un ámbito ahí, también necesitas Go 1.21.3, Rust 6.9.3 o TypeScript 0.4.5, o
una versión posterior. PHP y Python no necesitan ninguna actualización para ello.

## Limpiar en torno a un ámbito {#cleanup-around-scope}

Si se cancela una ejecución mientras el workflow espera dentro de un [ámbito de
cancelación](#cancellation-scopes), llegan dos cancelaciones. La espera dentro
del ámbito recibe la cancelación del ámbito. El siguiente paso fuera del ámbito
recibe la de la propia ejecución. Por eso, en todos los SDK, una llamada de
limpieza normal situada después del ámbito se interrumpe antes de empezar. Si
ese error no se captura, el resto de la limpieza se omite. Aun así, la ejecución
se cierra con el resultado de limpieza `completed`.

Retén la segunda cancelación mientras haces la limpieza. Cada ejemplo libera el
stock reservado cuando se cancela el envío:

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

El SDK de Go no puede retener la segunda cancelación. Repite la primera llamada
de limpieza si devuelve un `*workflow.CancellationError` con el `ScopeID` vacío.
Los pasos posteriores se ejecutan con normalidad.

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

Crea el worker con `enableCooperativeCancellation: true` y ejecuta al menos dos
procesos de worker. Un proceso de worker de PHP realiza una sola tarea a la vez,
así que un único proceso no puede empezar la limpieza antes de que termine la
actividad.

Un worker que se detiene, por ejemplo en un despliegue, termina primero la actividad en curso.
Una segunda señal la interrumpe de inmediato, igual que el límite
`shutdownTimeoutSeconds`. Ese intento cuenta entonces como fallido, así que da a las actividades
una política de reintentos y haz que se puedan repetir sin riesgo.

No uses actividades locales y ámbitos de cancelación en el mismo workflow de PHP. La
ejecución se queda bloqueada, y la actividad local puede ejecutarse varias veces. Usa una actividad
normal en su lugar.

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

Crea el worker con `capabilities=["cooperative_cancellation"]`.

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

Construye el worker con `.cooperative_cancellation(true)` y mantén vivo el guard
del escudo durante las llamadas de limpieza.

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

`cancellationShield()` requiere TypeScript 0.5.0 o posterior. Con 0.4.8 o 0.4.9,
haz la limpieza con una [saga](../features/sagas.md) en su lugar. Con las
versiones 0.4.5 a 0.4.7, una ejecución que se cancela dentro de un ámbito puede
quedarse bloqueada hasta que se agote su tiempo de limpieza.

</TabItem>
</Tabs>

## Elegir las políticas de las operaciones {#choose-operation-policies}

| Política | Workflow hijo | Actividad remota | Actividad local |
| --- | --- | --- | --- |
| TryCancel | Solicitar la limpieza del hijo y continuar la del padre | Solicitar la detención del callback y continuar la limpieza del workflow | Detener el callback supervisado y continuar la limpieza |
| WaitCancellationCompleted | Esperar al resultado terminal registrado del hijo | Esperar al recibo duradero de detención del callback original | Esperar la confirmación duradera de detención del callback original |
| Abandon | Dejar al hijo independiente | Dejar la actividad independiente con su tiempo de espera total finito original | Se rechaza antes de la admisión |

El cierre del padre tiene una política independiente. `RequestCancellation`
envía una solicitud cooperativa con el linaje original de cancelación y un plazo
limitado. `RequestCancel` conserva su comportamiento heredado de cancelación inmediata.

Cada hijo cooperativo hereda la identidad de la solicitud raíz y el presupuesto
de limpieza. Puede recibir un plazo más corto, pero no ampliar ese presupuesto.
Una operación abandonada tiene un ciclo de vida independiente y queda fuera de
la espera conjunta de limpieza.

## Supervisión y recuperación {#supervision-and-recovery}

Los workers cooperativos observan la cancelación de forma independiente de los
latidos de las actividades de la aplicación. PHP utiliza procesos de callback
supervisados. Python supervisa callbacks asíncronos y síncronos. Rust supervisa
los futuros de callbacks asíncronos. El trabajo desacoplado y los servicios
posteriores necesitan sus propios mecanismos de cancelación e idempotencia.

La limpieza puede utilizar una protección contra cancelación para realizar
actividades duraderas y temporizadores; consulta
[qué puede usar la limpieza](#cleanup-steps). La protección conserva
el plazo original. Si un worker muere, su sustituto reproduce el mismo límite
de entrega y las llamadas de limpieza completadas antes de continuar. El
vencimiento o la terminación revocan la autoridad de ejecución restante.

La compensación de sagas en los SDK de PHP, Python, Rust y TypeScript se ejecuta
bajo un escudo automáticamente.

Un intento antiguo de actividad no puede publicar un resultado después de que
se revoque su autoridad. Los efectos externos ya aceptados siguen necesitando
idempotencia o reconciliación en la aplicación.

## Ámbitos de cancelación {#cancellation-scopes}

Un ámbito de cancelación agrupa actividades, temporizadores y workflows hijos
para que el código del workflow pueda cancelarlos juntos mientras la ejecución
continúa. Los ámbitos necesitan un worker cooperativo y un Server que anuncie
`server_capabilities.cancellation_scopes` en la versión 1: Native Server
3.58.0 y posteriores. Los SDK leen la capacidad cuando el
worker se registra.

:::warning Configura primero todos los workers de la cola

Antes de desplegar un workflow con ámbitos de cancelación, da a todos los workers
de su cola de tareas la misma configuración, con la cancelación cooperativa
activada. Un worker que no puede ejecutar ámbitos hace fallar la tarea que abre
uno y registra el motivo en su log. El Server reintenta la tarea, y la ejecución
continúa cuando la toma un worker que puede ejecutar ámbitos.

Para ello necesitas Go v1.22.0, PHP 3.65.2, Python 2.57.0, Rust 6.10.0 o
TypeScript 0.5.2, o versiones posteriores. En versiones anteriores de Go, PHP,
Python y Rust, el workflow recibe ahí un error aunque nada haya fallado. Una saga
ejecuta entonces su compensación, y un manejador de errores sigue su ruta de
error.

:::

| | Go | PHP | Python | Rust |
| --- | --- | --- | --- | --- |
| Abrir un ámbito | `workflow.WithCancellationScope(ctx, opts, body)` | `$context->cancellationScope($body)` | `yield from ctx.cancellation_scope(body)` | `ctx.cancellation_scope(shield_parent, body)` o `ctx.open_cancellation_scope(shield_parent)` |
| Cancelarlo | `scope.Cancel(ctx, workflow.ScopeCancelOptions{Reason: reason})` | `$scope->cancel($reason)` | `yield scope.cancel(reason)` | `scope.cancel(Some(reason))?` |
| Protegerlo | `workflow.CancellationScopeOptions{Shielded: true}` | `shieldParent: true` | `shield_parent=True` | `shield_parent: true` |
| La llamada en espera recibe | `*workflow.CancellationError` con `ScopeID` establecido | `WorkflowCancelled` con un `ScopedCancellationContext` | `CancellationScopeCancelled` | `Error::CancellationScopeRequested` |

- Las actividades, los temporizadores y los workflows hijos que se inician en
  el ámbito son sus miembros. Cancelar el ámbito registra un comando
  `request_scope_cancellation` cuando se completa la tarea de workflow. En ese
  momento no se lanza nada. Un tiempo de limpieza opcional va de 1 segundo a
  1 hora, con 30 segundos de forma predeterminada.
- En una tarea de workflow posterior, la llamada del ámbito que el workflow
  está esperando recibe la cancelación. El Server bloquea las actividades y los
  temporizadores del ámbito y pide a cada workflow hijo que se cancele según su
  política de cancelación. Un hijo con `WaitCancellationCompleted` retiene la
  entrega hasta que se cierra. Captura la cancelación del ámbito para continuar
  después del ámbito.
- El historial registra la solicitud y su entrega, de modo que la reproducción
  lanza la cancelación en la misma llamada.
- Los ámbitos se anidan. Cancelar un ámbito llega a sus ámbitos internos no
  protegidos. A un ámbito protegido no llega ni la cancelación de su padre ni
  la cancelación de la ejecución, así que sus miembros se ejecutan hasta
  completarse.
- Una vez entregada la cancelación de un ámbito, no empieza ningún paso nuevo en
  él. Cada paso posterior dentro del ámbito recibe de inmediato la misma
  cancelación. Un paso protegido sí se ejecuta: pertenece al ámbito envolvente más
  cercano que no esté cancelado, o a la ejecución. Por eso, haz la limpieza
  después del ámbito o dentro de una protección. Para ello necesitas Go v1.22.0,
  PHP 3.65.2, Python 2.57.0, Rust 6.10.0 o TypeScript 0.5.3, o versiones
  posteriores. En versiones anteriores de Go, PHP, Python y Rust, un paso así
  puede dejar la ejecución bloqueada.
- Un bucle que ignora la cancelación y sigue iniciando pasos en el ámbito hace
  fallar su tarea de workflow tras 1000 de ellos. El error nombra el ámbito.
- La cancelación de la ejecución sigue llegando a todos los ámbitos no
  protegidos. En Server 3.75.0, un ámbito también puede abrirse después de
  solicitar la cancelación de una ejecución, hasta que el workflow la recibe. Si
  el ámbito no está protegido, toma la solicitud de inmediato. En los Server
  anteriores, no se abre ningún ámbito nuevo después de la solicitud.
- Los ámbitos pertenecen a una sola ejecución: una ejecución continuada empieza
  sin ninguno.
- En Native 3.67.0 y posteriores, una actividad dentro de un ámbito puede usar
  `Abandon` con Go 1.17.0, PHP 3.62.0, Python 2.54.0 y Rust 6.6.0, cuando el Server incluye
  `abandon` en
  `cancellation_scopes.activity_cancellation_policies`. La cancelación del
  ámbito deja la actividad en ejecución hasta que termina o vence su timeout
  schedule-to-close, y su resultado se registra como de costumbre. Una espera
  posterior sobre ella devuelve ese resultado solo si el historial lo registró
  antes de que se entregara la cancelación del ámbito.
- En Native 3.63.0 y posteriores, las esperas de señal y de condición se unen a
  un ámbito con Go 1.14.0, PHP 3.60.0, Python 2.51.0 y Rust 6.4.0. PHP y Python
  no tienen una espera de señal propia, así que allí solo se unen las esperas de
  condición. Los workflows de PHP esperan señales mediante condiciones sobre
  `signals()`. Go 1.13.0 también ejecuta actividades locales en un ámbito, por
  la ruta preparada de Native. Cada SDK documenta su propia compatibilidad.
- Un manejador de actualizaciones puede cancelar el ámbito en el que espera el
  workflow: en Go con `workflow.CurrentCancellationScope(ctx).Cancel`, en PHP
  3.59.0 y posteriores con `QueryContext::requestScopeCancellation()`, en
  Python 2.53.0 y posteriores con `ctx.request_scope_cancellation()`, y en
  Rust 6.3.0 y posteriores con `QueryContext::request_scope_cancellation`.

Con un Server sin la capacidad, abrir un ámbito falla con
`cancellation_scope_execution_not_supported` y no se registra nada. La tarea
de workflow falla con ese error, y el código del workflow no lo recibe. En
versiones anteriores a Go v1.22.0, PHP 3.65.2, Python 2.57.0 y Rust 6.10.0, sí lo
recibe.

Cada SDK documenta sus propios límites. En Go, los miembros de un ámbito se
ejecutan de uno en uno, y `Parallel`, `All` y `Select` se rechazan dentro de un
ámbito. En PHP, el Server decide qué miembros puede emparejar una selección y
los incluye en `selection_member_pairs`. En Native 3.67.0 y posteriores, PHP
3.62.0 también empareja un temporizador con un workflow hijo, un grupo de hijos
o una espera de condición. En Python, una selección dentro de un ámbito empareja una actividad con
un temporizador, o un workflow hijo con una espera de condición. Python 2.54.0
en Native 3.67.0 y posteriores también empareja un temporizador con un workflow
hijo, un grupo de hijos o una espera de condición. Antes de Native 3.63.0, una
espera de condición debe crearse antes de abrir el ámbito, y el handle de un
miembro de la selección no recibe la cancelación. En Rust, como en PHP, el
Server decide qué miembros puede emparejar una selección. Rust 6.6.0 en Native
3.67.0 y posteriores también empareja un temporizador con un workflow hijo, un
grupo de hijos o una espera de condición. Consulta la [guía de Go](/docs/polyglot/go#cancellation-scopes),
los sitios de los SDK de [PHP](https://php.durable-workflow.com/),
[Python](https://python.durable-workflow.com/) y
[Rust](https://rust.durable-workflow.com/), y el README de cada SDK.

## Inspeccionar la cascada {#inspect-the-cascade}

Los diagnósticos de ejecución exponen `cancellation_cascade`, con la solicitud
raíz, las ejecuciones participantes, los intentos de actividad, las políticas,
los recibos de detención, los plazos y los resultados de limpieza. La CLI y
Waterline presentan la misma vista.

El ciclo de vida distingue `requested`, `delivered`, `cleaning_up`, `cancelled`,
`deadline_expired` y `terminated`. Una vista incompleta indica qué no se puede
verificar, sin considerar un recibo ausente como prueba de éxito.

Una solicitud dirigida a una asignación activa incompatible de un worker
devuelve un rechazo explícito de capacidad sin registrar una cancelación parcial.
Actualizar un registro no actualiza una asignación ya emitida.

## Alcance de la versión {#release-boundary}

La versión admite solicitudes para ejecuciones completas, políticas de hijos y
actividades, limpieza protegida con plazo limitado, recuperación e inspección
de cascadas.

Los [ámbitos de cancelación](#cancellation-scopes) necesitan Native Server
3.58.0 o posterior y una versión del SDK que los incluya: Go v1.7.0, PHP 3.58.0,
Python 2.50.0 o Rust 6.1.0 y posteriores.

Consulta la [especificación del protocolo de workers](/platform-protocol-specs/worker-protocol-api.openapi.yaml)
para conocer las estructuras exactas de solicitudes, recibos y capacidades. Las
guías de autoría por lenguaje están en la [guía de Go](/docs/polyglot/go) y en
los sitios de los SDK de [PHP](https://php.durable-workflow.com/),
[Python](https://python.durable-workflow.com/) y
[Rust](https://rust.durable-workflow.com/).
