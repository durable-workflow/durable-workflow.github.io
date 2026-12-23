---
sidebar_position: 11
title: Sagas
description: Deshaz los pasos completados cuando falla un paso posterior, con la compensación de sagas en los SDK de Go, PHP, Python, Rust y TypeScript, y lo que registra el Durable Workflow Server.
tags:
  - sagas
  - compensation
  - workflows
keywords:
  - patrón saga
  - compensación
  - transacciones compensatorias
  - reversión
---

import Tabs from '@theme/Tabs';
import TabItem from '@theme/TabItem';

# Sagas {#sagas}

Una saga es una transacción de negocio formada por varios pasos, cada uno una
actividad independiente con su propio efecto en otro sistema. En lugar de una
única transacción de base de datos, cada paso completado registra una
compensación: una actividad que lo deshace. Cuando falla un paso posterior, el
workflow ejecuta las compensaciones de los pasos completados en orden inverso.

La reserva de un viaje es el ejemplo habitual: reservar un vuelo, reservar un
hotel y cobrar la tarjeta. Si el cobro falla, se cancela el hotel y después el
vuelo.

## Qué registra el Server {#what-the-server-records}

El Server no tiene ningún comando ni evento de saga. Una saga es código de
workflow ordinario:

- cada paso de avance y cada compensación es una actividad, registrada con sus
  propios eventos `ActivityScheduled`, `ActivityCompleted` o `ActivityFailed`
  y reintentada según su propia política de reintentos;
- la lista de compensaciones registradas vive en la memoria del workflow. El
  replay la reconstruye a partir del código de workflow y de los resultados de
  actividad registrados, y reutiliza los resultados de las compensaciones que
  ya se ejecutaron;
- si el workflow tiene éxito, no se ejecuta ni se registra ninguna
  compensación.

La compensación solo se ejecuta mientras se ejecuta el código de workflow. La
forma en que se detiene la ejecución decide si tiene la oportunidad:

| Cómo se detiene la ejecución | Compensación |
| --- | --- |
| Falla una actividad o un workflow hijo | El código de workflow captura el fallo y compensa. |
| Una solicitud de cancelación | El código de workflow recibe la solicitud en su siguiente llamada durable y puede compensar antes del plazo de limpieza. Las actividades son comandos de limpieza, así que el Server las acepta; rechaza los workflows hijos nuevos. Consulta [Cancelar y terminar](./cancel-and-terminate.md#request-cancellation). |
| Una cancelación o terminación inmediata | La ejecución se cierra de inmediato. El código de workflow no se ejecuta, así que no se compensa nada. |
| Un timeout de ejecución o de run del workflow | La ejecución se cierra de inmediato, salvo que se haya iniciado con un [margen de limpieza por timeout](./timeouts.md#timeout-cleanup). |

## Helpers de saga por SDK {#saga-helpers}

| SDK | Helper | Orden y fallos |
| --- | --- | --- |
| Go | `workflow.NewSaga(workflow.SagaOptions{})`, `saga.AddCompensation(name, fn)`, `saga.Compensate(ctx, err)` | Orden inverso, de una en una. Se detiene en el primer fallo de compensación y devuelve un `*workflow.SagaCompensationError`; `SagaOptions{ContinueOnError: true}` ejecuta el resto e informa de todos los fallos. |
| PHP | `$context->saga()`, `$saga->addCompensation($activity, $args, $options)`, `$saga->run($forward)` o `$saga->compensate($failure)` | Orden inverso, de una en una, dentro de un escudo de cancelación. Se detiene en el primer fallo de compensación con `SagaCompensationFailed`. |
| Python | `ctx.saga()`, `saga.add_compensation(activity, args, ...)`, `yield from saga.run(forward)` o `yield from saga.compensate(failure)` | Orden inverso, de una en una, dentro de un escudo de cancelación. Se detiene en el primer fallo de compensación con `SagaCompensationFailed`. |
| Rust | `ctx.saga()`, `saga.add_compensation(activity, args)`, `saga.finish(outcome)` o `saga.compensate(error)` | Orden inverso, de una en una, dentro de un escudo de cancelación. Se detiene en el primer fallo de compensación con `Error::SagaCompensationFailed`. |
| TypeScript | `ctx.saga()`, `saga.addCompensation(activity, ...args)` o `saga.addCompensation(name, fn)`, `saga.run(forward)` o `saga.compensate(failure)` | Orden inverso, de una en una, dentro de un escudo de cancelación. Se detiene en el primer fallo de compensación con `SagaCompensationFailed`. |

Los helpers de PHP, Python y Rust reciben una compensación como un tipo de
actividad con sus argumentos y opciones. El helper de Go recibe una función,
así que una compensación puede ser cualquier código de workflow, como una
llamada a una actividad o un workflow hijo. El helper de TypeScript recibe
o una referencia a una actividad con sus argumentos o una función con nombre.
Cada tipo de fallo que lanzan los
helpers conserva tanto el fallo que inició la compensación como el fallo
propio de la compensación, con el orden de registro de la compensación.
Ningún helper ejecuta compensaciones en paralelo.

## Compensar una reserva fallida {#compensate-a-failed-booking}

Cada ejemplo reserva un vuelo y un hotel y cobra la tarjeta. Una compensación
se registra después de que su paso de avance tenga éxito, así que un cobro
fallido cancela el hotel y después el vuelo, y a continuación el workflow
falla con el fallo del cobro.

<Tabs groupId="sdk-language">
<TabItem value="go" label="Go" default>

```go
package trips

import (
	dw "go.durable-workflow.com/sdk"
	"go.durable-workflow.com/sdk/workflow"
)

type Trip struct {
	ID string
}

var (
	ReserveFlight = dw.Activity[Trip, string]("trip.reserve-flight")
	CancelFlight  = dw.Activity[string, string]("trip.cancel-flight")
	ReserveHotel  = dw.Activity[Trip, string]("trip.reserve-hotel")
	CancelHotel   = dw.Activity[string, string]("trip.cancel-hotel")
	ChargeCard    = dw.Activity[Trip, string]("trip.charge")
)

func bookTrip(ctx workflow.Context, trip Trip) (string, error) {
	saga := workflow.NewSaga(workflow.SagaOptions{})

	flight, err := workflow.CallActivity(ctx, ReserveFlight, trip)
	if err != nil {
		return "", saga.Compensate(ctx, err)
	}
	saga.AddCompensation("cancel-flight", func(ctx workflow.Context) error {
		_, err := workflow.CallActivity(ctx, CancelFlight, flight)
		return err
	})

	hotel, err := workflow.CallActivity(ctx, ReserveHotel, trip)
	if err != nil {
		return "", saga.Compensate(ctx, err)
	}
	saga.AddCompensation("cancel-hotel", func(ctx workflow.Context) error {
		_, err := workflow.CallActivity(ctx, CancelHotel, hotel)
		return err
	})

	if _, err := workflow.CallActivity(ctx, ChargeCard, trip); err != nil {
		return "", saga.Compensate(ctx, err)
	}
	return "booked", nil
}
```

`Compensate` devuelve el fallo inicial cuando todas las compensaciones tienen
éxito, de modo que la ejecución falla con él. Para compensar tras una
solicitud de cancelación, pasa el `*workflow.CancellationError` a
`Compensate`; devolver su resultado cierra la ejecución como cancelada.
Consulta [Compensación de sagas en Go](https://go.durable-workflow.com/sdk/workflow/#Saga).

</TabItem>
<TabItem value="php" label="PHP">

```php
<?php

use DurableWorkflow\Attribute\Workflow;
use DurableWorkflow\Worker\Saga;
use DurableWorkflow\Worker\WorkflowContext;

final class BookTripWorkflow
{
    #[Workflow('trip.book')]
    public function run(WorkflowContext $context, string $tripId): string
    {
        return $context->saga()->run(function (Saga $saga) use ($context, $tripId): string {
            $flight = $context->activity('trip.reserve-flight', [$tripId]);
            $saga->addCompensation('trip.cancel-flight', [$flight]);

            $hotel = $context->activity('trip.reserve-hotel', [$tripId]);
            $saga->addCompensation('trip.cancel-hotel', [$hotel]);

            $context->activity('trip.charge', [$tripId]);

            return 'booked';
        });
    }
}
```

`run()` compensa cualquier fallo que lance la función de avance, incluida una
solicitud de cancelación, y después lo vuelve a lanzar. Llama tú mismo a
`$saga->compensate($failure)` cuando captures el fallo en tu propio bloque
`try`.

Usa el SDK de PHP 3.65.2 o posterior. En las versiones 3.38.0 a 3.65.0, una saga podía ejecutar su
compensación aunque nada hubiera fallado, cuando una actividad local o un
ámbito de cancelación venía después de una actividad. Las
[notas de la versión 3.65.1](https://github.com/durable-workflow/sdk-php/releases/tag/3.65.1)
explican cómo encontrar las ejecuciones afectadas y qué comprobar. Antes de actualizar
desde una versión anterior, completa o termina las ejecuciones abiertas que usan ámbitos de cancelación.

Usa la misma configuración en todos los workers de una cola de tareas y activa
`enableCooperativeCancellation` en todos antes de desplegar un workflow con
ámbitos de cancelación. Un worker sin esa opción no puede ejecutar el ámbito, así que la tarea de
workflow falla hasta que la toma un worker que sí la tiene.

Un worker que se detiene, por ejemplo en un despliegue, termina primero la actividad en curso.
Una segunda señal la interrumpe de inmediato, igual que el límite
`shutdownTimeoutSeconds`. Ese intento cuenta entonces como fallido, así que da a las actividades
una política de reintentos y haz que se puedan repetir sin riesgo.

</TabItem>
<TabItem value="python" label="Python">

```python
from durable_workflow import workflow


@workflow.defn(name="trip.book")
class BookTrip:
    def run(self, ctx, trip_id):
        def forward(saga):
            flight = yield ctx.schedule_activity("trip.reserve-flight", [trip_id])
            saga.add_compensation("trip.cancel-flight", [flight])

            hotel = yield ctx.schedule_activity("trip.reserve-hotel", [trip_id])
            saga.add_compensation("trip.cancel-hotel", [hotel])

            yield ctx.schedule_activity("trip.charge", [trip_id])
            return "booked"

        return (yield from ctx.saga().run(forward))
```

`run()` compensa un fallo ordinario o una solicitud de cancelación y después
lo vuelve a lanzar. `add_compensation()` también admite la `queue`, la
`retry_policy` y los timeouts de la actividad.

</TabItem>
<TabItem value="rust" label="Rust">

```rust
use durable_workflow::{json, Worker};

pub fn register(worker: &mut Worker) {
    worker.register_workflow("trip.book", |ctx, input| async move {
        let trip_id = input.get(0).cloned().unwrap_or_default();
        let mut saga = ctx.saga();
        let outcome = async {
            let flight = ctx.activity("trip.reserve-flight", json!([trip_id.clone()])).await?;
            saga.add_compensation("trip.cancel-flight", json!([flight]))?;

            let hotel = ctx.activity("trip.reserve-hotel", json!([trip_id.clone()])).await?;
            saga.add_compensation("trip.cancel-hotel", json!([hotel]))?;

            ctx.activity("trip.charge", json!([trip_id])).await?;
            Ok(json!("booked"))
        }
        .await;

        saga.finish(outcome).await
    });
}
```

`finish()` devuelve sin cambios un resultado correcto, o compensa y devuelve
el fallo. `add_compensation_with_options()` fija las opciones de la actividad
de compensación.

</TabItem>
<TabItem value="typescript" label="TypeScript">

```ts title="book-trip.ts"
import { defineActivity, defineWorkflow } from '@durable-workflow/sdk/workflow';

const reserveFlight = defineActivity<[tripId: string], string>('trip.reserve-flight');
const cancelFlight = defineActivity<[flightId: string], string>('trip.cancel-flight');
const reserveHotel = defineActivity<[tripId: string], string>('trip.reserve-hotel');
const cancelHotel = defineActivity<[hotelId: string], string>('trip.cancel-hotel');
const charge = defineActivity<[tripId: string], string>('trip.charge');

export const bookTrip = defineWorkflow('trip.book', async (ctx, tripId: string) => {
  return await ctx.saga().run(async (saga) => {
    const flight = await ctx.activity(reserveFlight, tripId);
    saga.addCompensation(cancelFlight, flight);

    const hotel = await ctx.activity(reserveHotel, tripId);
    saga.addCompensation(cancelHotel, hotel);

    await ctx.activity(charge, tripId);
    return 'booked';
  });
});
```

`run()` compensa cualquier fallo que lance la función de avance, incluido un
`CancelledError` de una solicitud de cancelación, y después lo vuelve a lanzar.
Llama tú mismo a `saga.compensate(failure)` cuando captures el fallo en tu
propio bloque `try`. `addCompensation(name, fn)` registra una función que
recibe el contexto del workflow y hace sus propias llamadas duraderas, como un
workflow hijo. Consulta [`Saga`](https://typescript.durable-workflow.com/api/sdk/workflow/Saga/) en la referencia de la API de TypeScript.

</TabItem>
</Tabs>

## Orden y fallos de compensación {#compensation-ordering}

Las compensaciones se ejecutan en orden inverso al de registro, de una en una,
porque un paso posterior suele depender de uno anterior: libera la asignación
de asiento antes de cancelar el vuelo al que pertenece.

Una compensación puede fallar. Su actividad se reintenta primero según su
propia política de reintentos; si sigue fallando, los helpers de Go, PHP,
Python, Rust y TypeScript se detienen y lanzan un fallo de compensación que nombra la
compensación fallida y conserva el fallo original. Las compensaciones
restantes, las anteriores, no se ejecutan, y el workflow falla con ese error
salvo que lo capture. La opción `ContinueOnError` de Go ejecuta las
compensaciones restantes e informa de todos los fallos. Da a las actividades de
compensación una política de reintentos generosa y mantenlas idempotentes,
para que un reintento, o un replay tras reiniciar un worker, sea seguro.

## Pasos de avance con un resultado incierto {#uncertain-forward-outcomes}

Los helpers registran una compensación después de que su paso de avance
retorne. Un paso de avance puede surtir efecto en el otro sistema y aun así fallar desde el punto de vista
del workflow, por ejemplo cuando agota su timeout después de que el proveedor
haya confirmado la operación, o cuando se perdió su último intento. Un paso
así no registra ninguna compensación, de modo que la saga no lo deshace.

Gestiona ese caso en el límite de la actividad:

- da a cada actividad de avance una clave de idempotencia estable, como el
  [ID lógico de ejecución de la actividad](../constraints/execution-guarantees.md#default-idempotency-surfaces)
  o una clave de negocio, para que los reintentos no repitan el efecto;
- cuando un paso de avance falle después de haber podido surtir efecto, captura
  el fallo y llama a una actividad que busque el efecto por esa clave y lo
  deshaga si existe, antes de compensar los pasos anteriores.

## Compensar antes de un plazo {#deadline-driven-compensation}

Un timeout de workflow cierra la ejecución sin reanudar el código de workflow,
así que una saga no se ejecuta cuando el Server aplica el plazo. Cuando un
plazo de negocio deba deshacer el trabajo completado, aplícalo en el código de
workflow: espera con un temporizador o con una
[espera de condición](./condition-waits.md) con tiempo límite más corta que el
timeout del workflow, compensa cuando venza y devuelve un resultado de negocio
como `expired`. Deja el timeout del workflow como último recurso, con tiempo
suficiente para las actividades de compensación y sus reintentos.

En cambio, una ejecución iniciada con un
[margen de limpieza por timeout](./timeouts.md#timeout-cleanup) recibe una
interrupción similar a una cancelación cuando vence su plazo de trabajo, y
puede compensar en el tiempo restante.

## Compensar después de que la ejecución se haya cerrado {#compensation-after-the-run-closes}

Una saga solo compensa dentro de la ejecución que la registró. Ni el Server ni
los SDK conservan obligaciones de compensación después de que una ejecución se
complete, así que una solicitud para deshacer el trabajo que llega más tarde,
como un pedido cancelado días después de que su workflow de envío se
completara, necesita su propio workflow:

1. Haz que el workflow de avance devuelva lo que una compensación posterior
   necesite, como los IDs de la reserva y del cobro.
2. Inicia un workflow de compensación cuando llegue la solicitud, con un ID de
   workflow derivado de la clave de negocio, como `refund-order-1042`, para que
   una solicitud repetida se rechace como duplicada en lugar de compensar dos
   veces. Consulta [IDs de workflow](../defining-workflows/starting-workflows.md#instance-ids-and-run-ids).
3. En ese workflow, ejecuta las actividades de compensación en orden inverso,
   cada una idempotente y con la clave del ID de negocio.

Una cancelación que pueda llegar mientras el workflow de avance sigue en
ejecución puede enviarse primero como una
[solicitud de cancelación](./cancel-and-terminate.md#request-cancellation); si
la ejecución ya se ha cerrado, inicia en su lugar el workflow de compensación.
