---
sidebar_position: 3.5
title: Garantías de ejecución e idempotencia
description: Qué garantiza el Durable Workflow Server sobre el replay, los reintentos, el vencimiento de leases, la reentrega y el historial exactamente una vez, y los identificadores con los que deduplicar efectos externos.
tags:
  - constraints
  - idempotency
  - retries
  - replay
keywords:
  - garantías de ejecución
  - idempotencia
  - replay
  - reentrega
  - vencimiento de lease
  - al menos una vez
  - exactamente una vez
---

import Tabs from '@theme/Tabs';
import TabItem from '@theme/TabItem';

# Garantías de ejecución e idempotencia {#execution-guarantees-and-idempotency}

El Server traza una línea firme entre el **replay de workflows** y la
**ejecución de actividades**:

- El código de workflow se reproduce con replay a partir del historial
  confirmado y debe ser determinista.
- El código de actividad realiza efectos secundarios y se ejecuta **al menos
  una vez**.
- El historial registra cada resultado confirmado de workflow y de actividad
  exactamente una vez para su identificador durable, incluso cuando el
  transporte entregó el trabajo más de una vez.

Estas garantías permiten que un workflow sobreviva a reinicios de workers,
vencimientos de leases, reentregas y despliegues progresivos sin perder su
posición.

## El replay no es un reintento {#replay-is-not-retry}

Una tarea de workflow reconstruye el estado de la ejecución reproduciendo su
historial confirmado y después decide qué hacer a continuación. El replay vuelve
a ejecutar la función de workflow, pero **no** vuelve a ejecutar actividades, no
vuelve a enviar señales ni repite ningún efecto ya registrado en el historial.

Por eso el código de workflow debe seguir siendo determinista. Cruza la frontera
durable con actividades, [efectos secundarios](../features/side-effects.md), los
helpers seguros ante el replay del SDK y los valores que entregan las señales,
las actualizaciones y los resultados de actividades; consulta
[Restricciones de workflows](./workflow-constraints.md).

## La ejecución de actividades es al menos una vez {#activity-execution-is-at-least-once}

Las actividades son la parte del sistema con efectos secundarios, así que el
contrato es distinto:

- El Server cede cada intento de actividad en lease a un solo worker a la vez,
  pero un lease vencido deja la actividad disponible para otro worker.
- Un worker puede terminar el trabajo externo, perder su lease e informar tarde.
  El Server rechaza ese informe tardío, pero el efecto externo puede haberse
  producido ya.
- Un reintento crea un nuevo intento para la misma ejecución lógica de la
  actividad.
- Una respuesta perdida puede hacer que un worker ejecute trabajo que el Server
  ya registró.

Ejecutar una actividad más de una vez es, por tanto, **un comportamiento
normal, no una condición de error**. La actividad, o el sistema remoto al que
llama, debe poder repetirse sin riesgo.

Consulta [Restricciones de actividades](./activity-constraints.md) para la guía
de autoría y [Fallos y recuperación](../failures-and-recovery.md) para saber
cómo reintenta y se recupera el Server.

## Qué ocurre exactamente una vez {#what-is-exactly-once}

El Server **no** promete que un worker vea el trabajo con efectos secundarios
una sola vez. Sí promete que el historial confirmado es la fuente autoritativa y
no se repite para el mismo identificador durable:

- Una finalización confirmada de una tarea de workflow se registra una vez. Una
  segunda finalización de la misma tarea se rechaza.
- Un resultado confirmado de una actividad se registra una vez. Un informe de un
  intento que ya no tiene el lease se rechaza.
- El replay vuelve a leer esos hechos confirmados y reconstruye a partir de
  ellos el estado del workflow en lugar de volver a ejecutar trabajo externo.

Esa separación es el modelo mental central:

- **El transporte y los workers son al menos una vez.**
- **El historial confirmado es exactamente una vez por identificador durable.**

## Vencimiento de leases y reentrega {#lease-expiry-and-redelivery}

El vencimiento de leases es el camino normal de recuperación:

- Una tarea de workflow o de actividad reclamada lleva un propietario del lease
  y una hora de vencimiento.
- Si el lease vence antes de que el worker envíe un heartbeat o la complete, la
  tarea vuelve a estar disponible.
- Otro worker puede entonces reclamar el mismo trabajo lógico.

La reentrega no significa que el Server haya olvidado lo que se confirmó.
Significa que el Server se está recuperando de una incertidumbre en el worker o
en la red.

Cuando veas síntomas de ejecución duplicada, hazte dos preguntas por separado:

1. ¿Se produjo el efecto externo más de una vez?
2. ¿Registró el historial más de un resultado confirmado para el mismo
   identificador durable?

El diseño idempotente de las actividades resuelve la primera. La segunda es el
contrato del Server.

## Superficies de idempotencia predeterminadas {#default-idempotency-surfaces}

Estos identificadores son los lugares estables donde deduplicar trabajo:

| Identificador | Qué nombra | Uso habitual |
| --- | --- | --- |
| `workflow_id` | Una instancia de workflow | Gestión de inicios duplicados e identidad a nivel de negocio; consulta [ID de workflow](../defining-workflows/workflow-id.md) |
| `run_id` | Una ejecución de ese workflow | Seleccionar una ejecución para descripción, historial, exportación o diagnóstico |
| `request_id` de señal y de actualización | Un comando de cliente | Reintentar una señal o una actualización sin entregarla dos veces; consulta [claves de comando](../polyglot/server-api-reference.md#command-keys) |
| `activity_execution_id` | Una actividad lógica a lo largo de todos sus reintentos | La clave de idempotencia predeterminada para un efecto externo |
| `activity_attempt_id` | Un intento de esa actividad | Correlación cuando un sistema remoto debe distinguir los intentos |
| `schedule_id` | Una programación | Deduplicar en torno a la propiedad y los disparos de la programación |

En caso de duda, usa `activity_execution_id` como clave de idempotencia de una
operación externa. Usa `activity_attempt_id` solo cuando el sistema externo
deba distinguir cada intento.

### Identidad de la actividad en cada SDK {#service-activity-identity}

Cada SDK entrega al código de actividad la identidad de la tarea que reclamó.
Conserva el ID de ejecución entre reintentos. Cuando el Server omitió un campo,
el SDK lo informa como ausente; nunca lo sustituyas por un ID de tarea, de
intento o de sesión. Estos valores son metadatos públicos, no una prueba de
lease, y no hacen que un efecto externo ocurra exactamente una vez. Los sistemas
de destino siguen necesitando API idempotentes, claves distintas para efectos
distintos y una forma de conciliar los resultados.

| SDK | ID de ejecución | Workflow y ejecución propietarios | Guía |
| --- | --- | --- | --- |
| Go | `worker.ActivityInfoFromContext(ctx)` `.ExecutionID` | `.RunID`; el SDK de Go no expone el ID de workflow a las actividades | [Actividades](../polyglot/go.md#activities) |
| PHP | `$context->activityExecutionId` | `$context->workflowId`, `$context->runId` | [Identidad lógica de la ejecución de actividad](../polyglot/php.md#activity-identity) |
| Python | `activity.context().info.activity_execution_id` | `.workflow_id`, `.run_id` | [Identidad lógica de la ejecución de actividad](../polyglot/python.md#activity-identity) |
| Rust | `ctx.activity_execution_id()` | `ctx.workflow_id()`, `ctx.run_id()` | [Identidad estable de la actividad](../polyglot/rust.md#activity-identity) |
| TypeScript | `ctx.info.activityExecutionId` | `ctx.info.workflowId`, `ctx.info.runId` | [Actividades](../polyglot/typescript.md#activities) |

El SDK de TypeScript también ofrece `ctx.info.idempotencyKey`, que se mantiene
igual entre reintentos y es `null` en una actividad local. Cada ejemplo pasa el
ID de ejecución a una API de pagos como su clave de idempotencia.

<Tabs groupId="sdk-language">
<TabItem value="go" label="Go" default>

```go
package payments

import (
	"context"
	"errors"

	"go.durable-workflow.com/sdk/worker"
)

type Charge struct {
	OrderID string
	Amount  int64
}

type Gateway interface {
	Charge(ctx context.Context, charge Charge, idempotencyKey string) (string, error)
}

func chargeCard(gateway Gateway) func(context.Context, Charge) (string, error) {
	return func(ctx context.Context, charge Charge) (string, error) {
		info, ok := worker.ActivityInfoFromContext(ctx)
		if !ok || info.ExecutionID == "" {
			return "", errors.New("activity execution ID is missing")
		}
		return gateway.Charge(ctx, charge, info.ExecutionID)
	}
}
```

</TabItem>
<TabItem value="php" label="PHP">

```php
<?php

use DurableWorkflow\Attribute\Activity;
use DurableWorkflow\Worker\ActivityContext;

final class PaymentActivities
{
    public function __construct(private readonly PaymentGateway $gateway)
    {
    }

    #[Activity('payments.charge')]
    public function charge(ActivityContext $context, string $orderId, int $amount): string
    {
        $key = $context->activityExecutionId
            ?? throw new \RuntimeException('activity execution ID is missing');

        return $this->gateway->charge($orderId, $amount, idempotencyKey: $key);
    }
}
```

</TabItem>
<TabItem value="python" label="Python">

```python
from durable_workflow import activity

from .gateway import gateway


@activity.defn(name="payments.charge")
async def charge(order_id: str, amount: int) -> str:
    key = activity.context().info.activity_execution_id
    if key is None:
        raise RuntimeError("activity execution ID is missing")
    return await gateway.charge(order_id, amount, idempotency_key=key)
```

</TabItem>
<TabItem value="rust" label="Rust">

```rust
use durable_workflow::{ActivityError, Worker};

pub fn register(worker: &mut Worker) {
    worker.register_typed_activity_args(
        "payments.charge",
        |ctx, (order_id, amount): (String, u64)| async move {
            let key = ctx.activity_execution_id().ok_or_else(|| {
                ActivityError::new("MissingActivityIdentity", "activity execution ID is missing")
                    .non_retryable(true)
            })?;
            crate::gateway::charge(&order_id, amount, key).await
        },
    );
}
```

</TabItem>
<TabItem value="typescript" label="TypeScript">

```ts title="charge.ts"
import { implementActivity } from '@durable-workflow/sdk/worker';
import { defineActivity } from '@durable-workflow/sdk/workflow';

declare function chargeGateway(orderId: string, amount: number, idempotencyKey: string): Promise<string>;

export const charge = defineActivity<[orderId: string, amount: number], string>('payments.charge');

export const chargeActivity = implementActivity(charge, async (ctx, orderId, amount) => {
  return chargeGateway(orderId, amount, ctx.info.activityExecutionId);
});
```

</TabItem>
</Tabs>

## Qué deben hacer idempotente los desarrolladores {#what-developers-must-make-idempotent}

**No** necesitas hacer idempotente el replay del workflow. El SDK gestiona el
replay reconstruyendo el estado a partir del historial confirmado.

**Sí** necesitas que los efectos externos puedan repetirse sin riesgo, entre
ellos:

- llamadas de pago o de facturación
- correos electrónicos, SMS y webhooks
- escrituras en otra base de datos o servicio
- creación o subida de archivos
- cualquier comando que cree o cambie estado fuera del historial del workflow

Enfoques habituales:

- Pasa a la API remota una clave de idempotencia.
- Escribe en un destino nombrado por el workflow, como una clave de objeto
  conocida.
- Usa un upsert o una transacción con un identificador durable como clave.
- Haz que la acción sea repetible por naturaleza, de modo que la segunda llamada
  no cambie nada.

## Guía para operadores {#operator-guidance}

Al diagnosticar una ejecución en Waterline, en la CLI o en los logs del Server:

- Considera esperable un intento de actividad repetido tras el vencimiento de un
  lease, hasta que el resultado registrado de la actividad muestre lo contrario.
- Considera una finalización o un fallo tardío rechazado como una carrera que el
  Server resolvió, no como prueba de que el efecto remoto nunca ocurrió.
- Considera el replay de una tarea de workflow como recuperación, no como un
  reintento a nivel de workflow.
- Considera la falta de workers compatibles, los leases atascados o las
  reparaciones repetidas como señales operativas que hay que investigar, no como
  un motivo para esperar que el workflow vuelva a ejecutar efectos secundarios.

La distinción más importante es entre **incertidumbre del transporte** y
**resultado durable**. El Server informa de ambos, así que puedes distinguirlos.

## Guías relacionadas {#related-guides}

- [Resumen](./overview.md) presenta la separación entre workflows y
  actividades.
- [Restricciones de workflows](./workflow-constraints.md) cubre las reglas de
  autoría deterministas.
- [Restricciones de actividades](./activity-constraints.md) cubre la seguridad
  de los efectos secundarios y las técnicas de idempotencia.
- [Fallos y recuperación](../failures-and-recovery.md) cubre los reintentos, la
  aplicación de timeouts y la reparación.
- [Modelo de ejecución de actividades](../features/activity-execution-model.md)
  explica cómo encajan las actividades en cola, las actividades locales, las
  sesiones de worker y la ejecución sticky.
- [Actividades locales](../features/local-activities.md) explica los intentos de
  actividades locales, los heartbeats de tareas de workflow, los reintentos y el
  replay en frío.
- [Ejecución sticky](../features/sticky-execution.md) explica las cachés de
  replay sticky y por qué el replay en frío sigue siendo la alternativa que
  garantiza la corrección.
