---
sidebar_position: 9
title: Workflows hijos
description: Inicia un workflow hijo desde el código de workflow y espera su resultado, con las reglas del Durable Workflow Server para la identidad del hijo y las políticas de cierre del padre y de cancelación, y los SDK de Go, PHP, Python, Rust y TypeScript.
tags:
  - child-workflows
  - workflows
  - composition
keywords:
  - workflow hijo
  - política de cierre del padre
  - política de cancelación del hijo
  - composición de workflows
---

import Tabs from '@theme/Tabs';
import TabItem from '@theme/TabItem';

# Workflows hijos {#child-workflows}

Un workflow hijo es una ejecución de workflow que otro workflow inicia desde su
propio código. El hijo tiene su propio ID de workflow, ID de ejecución,
historial y política de reintentos, y puede ejecutarse en otra cola de tareas y
en otro lenguaje. El padre espera el resultado del hijo igual que espera una
actividad, y el Server mantiene el vínculo entre las dos ejecuciones.

Usa un workflow hijo para dividir un proceso largo en partes con su propio
historial, para ejecutar un paso en un worker escrito en otro lenguaje o para
repartir en fan-out un trabajo demasiado grande para un solo historial.

## Qué registra el Server {#what-the-server-records}

El código de workflow inicia un hijo con un comando `start_child_workflow`. El
comando nombra el `workflow_type` del hijo y lleva sus `arguments`, y puede
añadir un `workflow_id`, una `queue`, una `parent_close_policy`, una
`cancellation_policy`, una `retry_policy`, un `execution_timeout_seconds` y un
`run_timeout_seconds`. Cuando acepta el comando, el Server:

- crea la instancia de workflow del hijo y su primera ejecución en el namespace
  del padre, en la cola indicada o, si no se indica ninguna, en la cola del
  padre. Un hijo de una ejecución fijada a un build de worker conserva esa
  fijación;
- copia en el hijo el memo y los atributos de búsqueda actuales del padre
  (consulta [más abajo](#child-metadata-inheritance));
- registra `ChildWorkflowScheduled` y `ChildRunStarted` en el historial del
  padre, con un ID de llamada hija que se mantiene igual para esta llamada
  aunque el hijo se reintente o continúe como nuevo;
- registra el `WorkflowStarted` del hijo, que nombra la ejecución padre, y da
  al hijo su primera tarea de workflow.

Cuando la ejecución hija se cierra, el Server registra `ChildRunCompleted`,
`ChildRunFailed`, `ChildRunCancelled` o `ChildRunTerminated` en el historial del
padre y da al padre una tarea de workflow, de modo que la espera del padre
sobre el hijo retorna. Si el hijo continúa como nuevo, el padre lo sigue hasta
su ejecución más reciente. Una ejecución hija que falla se inicia de nuevo
según su `retry_policy`, con la misma llamada hija, hasta que se agotan sus
intentos o el fallo no es reintentable. `execution_timeout_seconds` limita la
ejecución completa del hijo, a través de reintentos y runs de continue-as-new,
y `run_timeout_seconds` limita cada run; el timeout de run no puede superar el
timeout de ejecución. Los timeouts máximos de workflow de un namespace también
se aplican a los hijos.

El Server rechaza la finalización completa de la tarea de workflow, y no
registra nada de ella, cuando:

- el `workflow_id` solicitado no es una cadena segura para URL de 128
  caracteres como máximo, u otro workflow del namespace ya lo usa
  (`409 child_workflow_id_unavailable`). Sin un `workflow_id`, el Server
  asigna uno;
- una política, un timeout o una espera entre reintentos no es válido;
- la ejecución ya ha alcanzado su límite de hijos pendientes, 1.000 por
  defecto (consulta
  [Límites estructurales](../constraints/structural-limits.md#pending-activities-children-and-timers));
- la ejecución está haciendo limpieza tras una solicitud de cancelación,
  cuando solo se aceptan comandos de limpieza
  (`422 cancellation_cleanup_command_not_available`; consulta
  [Cancelar y terminar](./cancel-and-terminate.md#request-cancellation)).

El Server registra un ID explícito como `requested_child_id` en el evento
`ChildWorkflowScheduled`. Los SDK de Python y Rust lo comparan con el ID del
código en el replay, así que añadir, quitar o cambiar el ID de un hijo que el
historial ya registra falla con `child_workflow_id_changed`. Protege un cambio
así con una [comprobación de versión](./versioning.md).

### Límite del namespace {#namespace-boundary}

Un hijo siempre se ejecuta en el namespace de su padre. Elegir otro tipo de
workflow, otro lenguaje u otra cola de tareas no cambia eso. Para una llamada
durable a una operación publicada en otro namespace del mismo clúster, usa una
[operación de servicio](../polyglot/service-operations.md).

## Iniciar un workflow hijo {#start-a-child-workflow}

Cada ejemplo inicia un hijo `shipping.parcel` en la cola de tareas `shipping`,
lo termina si el padre se cierra antes y devuelve el resultado del hijo.

<Tabs groupId="sdk-language">
<TabItem value="go" label="Go" default>

```go
package orders

import (
	dw "go.durable-workflow.com/sdk"
	"go.durable-workflow.com/sdk/workflow"
)

type Order struct {
	ID string
}

var ShipParcel = dw.Workflow[Order, string]("shipping.parcel")

func fulfilOrder(ctx workflow.Context, order Order) (string, error) {
	return workflow.CallChildWorkflowWithOptions(ctx, ShipParcel, order, workflow.ChildWorkflowOptions{
		WorkflowID:        "parcel-" + order.ID,
		TaskQueue:         "shipping",
		ParentClosePolicy: workflow.ParentCloseTerminate,
	})
}
```

`workflow.ChildWorkflowOptions` también acepta `CancellationPolicy`,
`RetryPolicy` (un `*workflow.ChildWorkflowRetryPolicy`), `ExecutionTimeout`,
`RunTimeout` y `TimeoutCleanup`. Sin `WorkflowID`, el Server asigna el ID del
hijo, y sin `TaskQueue` el hijo se ejecuta en la cola del padre. La llamada
devuelve un error ante un ID no válido antes de enviar nada, y un Server que no
anuncia `child_workflow_explicit_id` hace fallar la tarea de workflow con
`child_workflow_explicit_id_unavailable`. `workflow.CallChildWorkflow` inicia un
hijo con las opciones predeterminadas. Consulta [Opciones de workflows
hijos](https://go.durable-workflow.com/sdk/workflow/#ChildWorkflowOptions) en la
documentación de Go.

</TabItem>
<TabItem value="php" label="PHP">

```php
<?php

use DurableWorkflow\Attribute\Workflow;
use DurableWorkflow\Worker\ParentClosePolicy;
use DurableWorkflow\Worker\WorkflowContext;

final class FulfilOrderWorkflow
{
    #[Workflow('orders.fulfil')]
    public function run(WorkflowContext $context, string $orderId): string
    {
        return $context->childWorkflow('shipping.parcel', [$orderId], [
            'workflow_id' => "parcel-{$orderId}",
            'queue' => 'shipping',
            'parent_close_policy' => ParentClosePolicy::Terminate,
        ]);
    }
}
```

Las opciones también admiten `cancellation_policy`, `retry_policy`,
`execution_timeout_seconds` y `run_timeout_seconds`.
`$context->startChildWorkflow()` admite las mismas opciones y devuelve un
`ChildWorkflowHandle` en cuanto se confirma el inicio, de modo que el padre
puede enviar señales al hijo o hacer otro trabajo antes de llamar a
`$handle->await()`.

</TabItem>
<TabItem value="python" label="Python">

```python
from durable_workflow import workflow


@workflow.defn(name="orders.fulfil")
class FulfilOrder:
    def run(self, ctx, order_id):
        return (yield ctx.start_child_workflow(
            "shipping.parcel",
            [order_id],
            workflow_id=f"parcel-{order_id}",
            task_queue="shipping",
            parent_close_policy="terminate",
        ))
```

`start_child_workflow` también admite `cancellation_policy`, `retry_policy`
(una `ChildWorkflowRetryPolicy`), `execution_timeout_seconds`,
`run_timeout_seconds` y `result_type`. Sin `workflow_id`, el Server asigna el
ID del hijo. Un ID no válido lanza `ValueError` antes de enviar nada, y un
Server que no anuncia `child_workflow_explicit_id` hace fallar la tarea de
workflow con `child_workflow_explicit_id_unavailable`.

</TabItem>
<TabItem value="rust" label="Rust">

```rust
use durable_workflow::{json, ChildWorkflowOptions, ParentClosePolicy, Worker};

pub fn register(worker: &mut Worker) {
    worker.register_workflow("orders.fulfil", |ctx, input| async move {
        let order_id = input[0].as_str().unwrap_or_default().to_string();
        let parcel = ctx
            .start_child_workflow(
                "shipping.parcel",
                ChildWorkflowOptions::new("shipping")
                    .workflow_id(format!("parcel-{order_id}"))
                    .parent_close_policy(ParentClosePolicy::Terminate),
                json!([order_id]),
            )
            .await?;
        Ok(parcel.result)
    });
}
```

`ChildWorkflowOptions` también fija `cancellation_policy`, `retry_policy`,
`execution_timeout_seconds` y `run_timeout_seconds`. Sin `workflow_id`, el
Server asigna el ID del hijo. El resultado lleva los IDs de workflow y de
ejecución del hijo. Un ID no válido devuelve
`Error::InvalidChildWorkflowOptions` antes de enviar nada, y un Server que no
anuncia `child_workflow_explicit_id` devuelve
`Error::ChildWorkflowExplicitIdUnavailable`, que hace fallar la tarea de
workflow.

</TabItem>
<TabItem value="typescript" label="TypeScript">

```ts title="fulfil-order.ts"
import { defineWorkflow } from '@durable-workflow/sdk/workflow';

export const fulfilOrder = defineWorkflow('orders.fulfil', async (ctx, orderId: string) => {
  return await ctx.child<[string], string>('shipping.parcel', {
    args: [orderId],
    workflowId: `parcel-${orderId}`,
    taskQueue: 'shipping',
    parentClosePolicy: 'terminate',
  });
});
```

`ctx.child()` admite una definición de workflow o un nombre de transporte. Las
opciones también admiten `cancellationPolicy`, `retryPolicy`, `executionTimeoutSeconds`,
`runTimeoutSeconds` y `timeoutCleanupSeconds`. Un hijo con una
`retryPolicy` necesita la capacidad `child_workflow_retry_policy` del Server,
y sin ella el SDK lo rechaza antes de enviar nada. Consulta
[`ctx.child()`](https://typescript.durable-workflow.com/api/sdk/workflow/WorkflowContext/#child).

</TabItem>
</Tabs>

### Opciones del hijo por SDK {#child-options}

| Opción | Go | PHP | Python | Rust | TypeScript |
| --- | --- | --- | --- | --- | --- |
| ID de workflow hijo | `WorkflowID` | `workflow_id` | `workflow_id` | `.workflow_id()` | `workflowId` |
| Cola de tareas | `TaskQueue` | `queue` | `task_queue` | `ChildWorkflowOptions::new(queue)` | `taskQueue` |
| Política de cierre del padre | `ParentClosePolicy` | `parent_close_policy` | `parent_close_policy` | `.parent_close_policy()` | `parentClosePolicy` |
| Política de cancelación | `CancellationPolicy` | `cancellation_policy` | `cancellation_policy` | `.cancellation_policy()` | `cancellationPolicy` |
| Política de reintentos | `RetryPolicy` | `retry_policy` | `retry_policy` | `.retry_policy()` | `retryPolicy` |
| Timeouts de ejecución y de run | `ExecutionTimeout`, `RunTimeout` | `execution_timeout_seconds`, `run_timeout_seconds` | `execution_timeout_seconds`, `run_timeout_seconds` | `.execution_timeout_seconds()`, `.run_timeout_seconds()` | `executionTimeoutSeconds`, `runTimeoutSeconds` |

Las duraciones de Go son valores `time.Duration` de segundos enteros.

### Cuando el hijo falla {#child-failures}

Un hijo que falla, se cancela o se termina hace que la espera del padre lance
un error, que el padre puede capturar y gestionar como el fallo de una
actividad:

| SDK | Error |
| --- | --- |
| Go | `*dw.ChildWorkflowError` |
| PHP | `DurableWorkflow\Exception\ChildWorkflowFailed` |
| Python | `ChildWorkflowFailed`, con las subclases `ChildWorkflowCancelled` y `ChildWorkflowTerminated` |
| Rust | `Error::ChildWorkflowFailed` |
| TypeScript | `ChildWorkflowFailure` |

El error lleva el tipo y el mensaje del fallo del hijo, de modo que un padre
puede distinguir un `ApplicationFailure` lanzado por un hijo en otro lenguaje
de una cancelación.

## Atributos de búsqueda y memo {#child-metadata-inheritance}

Una ejecución hija nueva comienza con copias de los atributos de búsqueda y el
memo actuales de su padre. Es una instantánea tomada cuando el hijo se inicia,
no un vínculo en vivo:

- el hijo puede actualizar con upsert las claves copiadas o añadir las suyas,
  y los valores del padre no cambian;
- los upserts posteriores en el padre no llegan al hijo;
- un atributo de búsqueda copiado que el hijo nunca actualiza con upsert sigue
  marcado como heredado del padre.

Por tanto, un filtro sobre un valor copiado, como `customer=customer-42`,
coincide tanto con el padre como con el hijo mientras ambos conserven ese
valor; consulta
[filtros de listado de padre e hijo](./search-attributes.md#parent-child-list-filters).

## Política de cierre del padre {#parent-close-policy}

La política de cierre del padre de un hijo decide qué le ocurre al hijo cuando
la ejecución padre se cierra mientras el hijo sigue abierto. La política se
fija por cada llamada hija y se registra con ella.

| Política | Qué le ocurre a un hijo abierto |
| --- | --- |
| `abandon` | Nada. El hijo sigue ejecutándose por su cuenta. Es la opción predeterminada. |
| `request_cancellation` | El hijo recibe una solicitud de cancelación cooperativa y puede hacer limpieza. La solicitud usa la propia solicitud de cancelación del padre, con su ID raíz y su plazo de limpieza, si el padre se canceló de esa forma. En caso contrario, el Server registra `ParentCloseCancellationRequested` en el padre y da al hijo 600 segundos desde el cierre del padre. |
| `request_cancel` | El hijo se cancela de inmediato y se cierra como `cancelled`. Su código de workflow no ejecuta ninguna limpieza. |
| `terminate` | El hijo se termina de inmediato. |

El Server aplica la política siempre que la ejecución padre se cierra: cuando
se completa, falla, agota su timeout, se cancela o se termina. Un hijo que ya
se ha cerrado se omite. Por cada hijo sobre el que actúa, el Server registra
`ParentClosePolicyApplied` en el historial del padre, o
`ParentClosePolicyFailed` si el hijo rechazó el comando. Una aplicación
fallida no cambia cómo se cerró el padre.

`request_cancellation` necesita workers que admitan la cancelación cooperativa
para el hijo; consulta [Cancelar un workflow](./cancel-and-terminate.md). Usa
`abandon` para un hijo cuyo trabajo debe terminar pase lo que pase con el
padre, como una notificación, y `request_cancellation` o `terminate` para un
hijo que solo es útil para su padre.

### Continue-as-new e hijos abiertos {#continue-as-new-and-open-children}

Continuar como nuevo no cierra el workflow, así que no aplica las políticas de
cierre del padre. En su lugar, una ejecución que continúa como nueva mientras
siguen abiertos hijos que supervisa los entrega a la nueva ejecución, en la
misma transacción:

- cada hijo conserva su vínculo, su llamada hija, sus plazos y su política de
  cierre del padre;
- cuando la ejecución final de la cadena se cierra, aplica la política de cada
  hijo y registra `ParentClosePolicyApplied` o `ParentClosePolicyFailed` en su
  propio historial. No se añade nada a las ejecuciones anteriores, ya
  cerradas;
- un hijo entregado que falla se sigue reintentando según su política de
  reintentos registrada mientras una ejecución de la cadena lo supervise;
- la nueva ejecución no tiene ningún handle sobre estos hijos, y sus
  resultados no le llegan. Pasa todo lo que la siguiente ejecución necesite en
  sus argumentos de continue-as-new.

Consulta [Continue As New](./continue-as-new.md#message-streams-and-children).

## Política de cancelación {#child-cancellation-policy}

La política de cancelación de un hijo decide qué le ocurre al hijo cuando el
padre se cancela de forma cooperativa, o cuando se cancela un ámbito de
cancelación que contiene al hijo, mientras el padre espera al hijo:

| Política | Qué ocurre |
| --- | --- |
| `abandon` | El hijo sigue ejecutándose y la espera del padre devuelve la cancelación de inmediato. Es la opción predeterminada. |
| `try_cancel` | El Server pide al hijo que se cancele, con la misma solicitud raíz y el mismo plazo de limpieza, y la espera del padre devuelve la cancelación de inmediato. |
| `wait_cancellation_completed` | El Server pide al hijo que se cancele y entrega la cancelación al padre solo después de que el hijo se haya cerrado. |

Las políticas distintas de `abandon`, y la política de cierre del padre
`request_cancellation`, necesitan workers que hayan negociado la cancelación
cooperativa. Consulta [Cancelar un workflow](./cancel-and-terminate.md) y
[ámbitos de cancelación](./cancel-and-terminate.md#cancellation-scopes).

## Ejecutar hijos en paralelo {#parallel-children}

Todos los SDK pueden iniciar varios hijos, o hijos y actividades, como un solo
grupo paralelo y esperar a todos ellos, y hacer competir un hijo contra un
temporizador, una señal o una condición. Consulta
[Concurrencia](./concurrency.md).

### Coste de un fan-out amplio {#fan-out-cost}

El cierre de cada hijo se registra en el historial del padre y despierta al
padre con una tarea de workflow, y el Server aplica los cierres de los hijos
de un mismo padre a la ejecución padre de uno en uno. Por tanto, un fan-out de cientos
de hijos hace que el padre reproduzca un historial largo y ejecute muchas
tareas de workflow cortas, y se acerca al límite predeterminado de 1.000 hijos
pendientes. Para fan-outs de ese tamaño, divide el trabajo:

- **Lotes:** inicia un grupo de hijos, espera al grupo y después inicia el
  siguiente grupo.
- **Un árbol:** deja que cada hijo inicie sus propios hijos, de modo que ningún
  padre supervise más de unos pocos cientos a la vez.
