---
sidebar_position: 1
title: Señales
description: Envía una señal a un workflow en ejecución en el Durable Workflow Server, y declárala, espérala y gestiónala en el código de workflow de Go, PHP, Python, Rust y TypeScript.
tags:
  - commands
  - signals
  - human-in-the-loop
keywords:
  - señales de workflow
  - comando de señal
  - workflow con intervención humana
---

import Tabs from '@theme/Tabs';
import TabItem from '@theme/TabItem';

# Señales {#signals}

Una señal entrega una entrada con nombre a un workflow en ejecución. Quien
llama recibe respuesta en cuanto el Server ha registrado la señal; no espera a
que el código de workflow actúe sobre ella. Usa señales para eventos externos,
como una aprobación, un pedido cancelado o un trabajo externo terminado. Usa una
[actualización](./updates.md) cuando quien llama necesita un resultado, y un
[flujo de mensajes](./message-streams.md) para una serie repetida y ordenada de
entradas.

## Qué registra y qué rechaza el Server {#what-the-server-records-and-refuses}

Una señal es `POST /api/workflows/{workflowId}/signal/{signalName}` en el
[plano de control](../polyglot/server-api-reference.md#workflow-commands). Se
dirige a la ejecución actual del workflow. La forma dirigida a una ejecución,
`/api/workflows/{workflowId}/runs/{runId}/signal/{signalName}`, solo se admite
mientras esa ejecución sea la actual.

Cuando el Server acepta una señal, registra, en una sola transacción:

- un comando de señal con sus argumentos, su secuencia de comando y el
  principal autenticado;
- un registro de señal con el estado `received`;
- un evento `SignalReceived` en el historial de la ejecución.

La respuesta lleva `outcome: "signal_received"` y el `command_id`. Esto
confirma que la señal es durable. No confirma que el código de workflow la haya
procesado.

El Server rechaza una señal cuando:

| Rechazo | Estado y `reason` |
| --- | --- |
| No existe ningún workflow con ese ID en el namespace. | `404`, `instance_not_found` |
| La petición nombra una ejecución que ya no es la actual. | `409`, `historical_run_command_rejected` |
| La ejecución actual se ha cerrado. | `409`, `run_not_active` |
| El contrato registrado de la ejecución no declara el nombre de la señal. | `404`, `unknown_signal` |
| Los argumentos no coinciden con los parámetros declarados de la señal. | `422`, `invalid_signal_arguments`, con `validation_errors` |
| La ejecución ya tiene `pending_signal_count` señales sin aplicar, o los argumentos superan `payload_size`. | `409`, `structural_limit_exceeded`; consulta los [límites estructurales](../constraints/structural-limits.md#pending-signals-and-updates) |
| El nombre es `__durable_workflow_message_stream`, que usa el transporte de los [flujos de mensajes](./message-streams.md). | `422`, `runtime_reserved_signal` |
| El nombre está vacío, supera los 255 bytes o contiene un carácter de control. | `422`, con el campo que falla |
| El `request_id` ya nombra otro comando. | `409`, `request_id_conflict`; consulta las [claves de comando](#retry-with-the-same-command-key) |

Una señal rechazada no añade ningún evento de historial. Los rechazos por
ejecución cerrada, señal desconocida y argumentos no válidos se conservan como
comandos rechazados, con `outcome` fijado en `rejected_not_active`,
`rejected_unknown_signal` o `rejected_invalid_arguments`. Un rechazo por límite
se conserva como comando rechazado con el motivo `structural_limit_exceeded`.

Un worker declara los nombres de señal de cada tipo de workflow cuando se
registra. El Server registra ese contrato en el evento `WorkflowStarted` de la
ejecución, así que una ejecución conserva las declaraciones con las que se
inició. Una ejecución que se inició antes de que ningún worker declarara su
contrato admite cualquier nombre de señal.

## Declarar, esperar y enviar una señal {#declare-wait-for-and-send-a-signal}

Cada ejemplo declara una señal `approve` en el workflow `orders.approval`, la
espera en el código de workflow y la envía desde un cliente con un ID de
petición.

<Tabs groupId="sdk-language">
<TabItem value="go" label="Go" default>

```go
package orders

import (
	"context"

	dw "go.durable-workflow.com/sdk"
	"go.durable-workflow.com/sdk/client"
	"go.durable-workflow.com/sdk/worker"
	"go.durable-workflow.com/sdk/workflow"
)

type Order struct{ ID string }

type Approval struct{ By string }

var (
	ApproveOrder = dw.Workflow[Order, string]("orders.approval")
	Approve      = dw.Signal[Approval]("approve")
)

func Register(registry *worker.Registry) error {
	err := worker.RegisterWorkflow(registry, ApproveOrder, func(ctx workflow.Context, order Order) (string, error) {
		approval, err := workflow.AwaitSignal(ctx, Approve)
		if err != nil {
			return "", err
		}
		return order.ID + " approved by " + approval.By, nil
	})
	if err != nil {
		return err
	}
	// Declares the signal, so the Server admits it for this workflow type.
	return worker.RegisterSignal(registry, ApproveOrder, Approve, func(workflow.Context, Approval) error { return nil })
}

func SendApproval(ctx context.Context, sdk *client.Client) (client.SignalReceipt, error) {
	handle, err := client.SelectWorkflow[string](ctx, sdk, "order-1042")
	if err != nil {
		return client.SignalReceipt{}, err
	}
	return client.SignalWithRequestID(ctx, handle, Approve, Approval{By: "Ada"}, "approve-order-1042")
}
```

`workflow.AwaitSignal` devuelve la siguiente entrada de la señal, incluida una
que llegó antes. La entrada de una señal es un struct. `client.Signal` envía una
señal sin ID de petición, y `client.PrepareSignal` guarda una señal con clave
para que otro proceso pueda reintentarla. Consulta
[Señales](../polyglot/go.md#signals) en la guía del SDK de Go.

</TabItem>
<TabItem value="php" label="PHP">

```php
<?php

use DurableWorkflow\Attribute\Signal;
use DurableWorkflow\Attribute\Workflow;
use DurableWorkflow\Client;
use DurableWorkflow\Worker\WorkflowContext;

final class OrderApprovalWorkflow
{
    #[Workflow('orders.approval')]
    public function run(WorkflowContext $context, string $orderId): string
    {
        $context->waitCondition(
            static fn (): bool => $context->signals('approve') !== [],
            key: 'order-approved',
        );
        [$approvedBy] = $context->signals('approve')[0];

        return "{$orderId} approved by {$approvedBy}";
    }

    // Declares the signal and its argument for the Server. It is never called.
    #[Signal('approve')]
    public function approve(string $approvedBy): void
    {
    }
}

$client = new Client(
    baseUri: getenv('DURABLE_WORKFLOW_SERVER_URL'),
    token: getenv('DURABLE_WORKFLOW_AUTH_TOKEN'),
);

$receipt = $client->signalWorkflow(
    'order-1042',
    'approve',
    ['Ada'],
    requestId: 'approve-order-1042',
);
```

Un método `#[Signal]` declara el nombre y los parámetros de la señal. El código
de workflow lee con `$context->signals()` los argumentos de las señales que la
ejecución ha aplicado, en orden de llegada. `Worker::declareSignal()` declara
una señal para un workflow registrado con `registerWorkflow()`. Consulta
[Ciclo de vida, actualizaciones, programaciones y visibilidad](../polyglot/php.md#lifecycle-updates-schedules-and-visibility)
en la guía del SDK de PHP.

</TabItem>
<TabItem value="python" label="Python">

```python
from durable_workflow import Client, workflow


@workflow.defn(name="orders.approval")
class OrderApproval:
    def __init__(self) -> None:
        self.approved_by: str | None = None

    @workflow.signal("approve")
    def approve(self, approved_by: str) -> None:
        self.approved_by = approved_by

    def run(self, ctx: workflow.WorkflowContext, order_id: str):
        yield ctx.wait_condition(lambda: self.approved_by is not None, key="order-approved")
        return f"{order_id} approved by {self.approved_by}"


async def send_approval(client: Client) -> None:
    receipt = await client.signal_workflow(
        "order-1042", "approve", args=["Ada"], request_id="approve-order-1042",
    )
    print(receipt["outcome"])
```

Un método `@workflow.signal` se ejecuta en cada replay, en el orden del
historial, y cambia el estado en memoria del workflow. Debe ser síncrono y no
debe programar trabajo durable. `handle.signal()` envía la misma petición desde
un handle de workflow. Consulta
[Señales, consultas y actualizaciones](../polyglot/python.md#signals-queries-and-updates)
en la guía del SDK de Python.

</TabItem>
<TabItem value="rust" label="Rust">

```rust
use durable_workflow::{json, Client, Worker};

fn register(worker: &mut Worker) -> durable_workflow::Result<()> {
    worker.register_workflow("orders.approval", |ctx, input| async move {
        let order_id = input[0].as_str().unwrap_or_default().to_owned();
        // Returns the next "approve" signal, including one sent before this call.
        let approval = ctx.next_signal("approve").await?;
        let approved_by = approval[0].as_str().unwrap_or_default().to_owned();
        Ok(json!(format!("{order_id} approved by {approved_by}")))
    });
    // Declares the signal, so the Server admits it for this workflow type.
    worker.declare_workflow_signals("orders.approval", &["approve"])
}

async fn send_approval(client: &Client) -> durable_workflow::Result<()> {
    let receipt = client
        .signal_workflow_with_request_id("order-1042", "approve", ["Ada"], "approve-order-1042")
        .await?;
    println!("{}", receipt["outcome"]);
    Ok(())
}
```

`ctx.next_signal()` devuelve cada señal de un nombre una sola vez, en orden de
llegada. `ctx.wait_signal()` solo espera una señal enviada después de que se
abra la espera, y `ctx.signals()` devuelve todas las señales de un nombre para
un predicado de `wait_condition!`. Consulta
[Leer señales en orden de llegada](../polyglot/rust.md#next-signal) en la guía
del SDK de Rust.

</TabItem>
<TabItem value="typescript" label="TypeScript">

```ts title="signals.ts"
import { Client } from '@durable-workflow/sdk/client';
import { defineSignal, defineWorkflow } from '@durable-workflow/sdk/workflow';

export const approve = defineSignal<[approvedBy: string]>('approve');

export const orderApproval = defineWorkflow(
  'orders.approval',
  async (ctx, orderId: string) => {
    const [approvedBy] = await ctx.waitForSignal(approve);
    return `${orderId} approved by ${approvedBy}`;
  },
  { signals: [approve] },
);

const client = new Client({
  endpoint: process.env.DURABLE_WORKFLOW_SERVER_URL ?? 'http://localhost:8080',
  token: process.env.DURABLE_WORKFLOW_AUTH_TOKEN,
});
await client.handle<string>('order-1042').signal(approve, 'Ada');
```

`ctx.setSignalHandler()` gestiona cada señal de un nombre que llega fuera de una
espera de `waitForSignal()`. `handle.signal()` envía un ID de petición aleatorio,
y `handle.signalWithOptions()` acepta el tuyo, así que un reintento con la misma
clave registra la señal una sola vez. Consulta
[Señales](../polyglot/typescript.md#signals) en la guía del SDK de TypeScript.

</TabItem>
</Tabs>

Si una espera tiene plazo, mantén un worker en marcha: si no, el plazo puede
ganar aunque la señal llegue a tiempo. Consulta [Señal +
temporizador](./signal+timer.md).

## Soporte de señales por SDK {#signal-support-by-sdk}

| Operación | Go | PHP | Python | Rust | TypeScript |
| --- | --- | --- | --- | --- | --- |
| Declarar una señal | `worker.RegisterSignal` | `#[Signal]`, `declareSignal()` | `@workflow.signal` | `declare_workflow_signals` | `signals` en `defineWorkflow` |
| Esperar en el código de workflow | `AwaitSignal`, `AwaitCondition` | `waitCondition()` sobre `signals()` | `wait_condition()` | `next_signal`, `wait_signal`, `wait_condition!` | `waitForSignal()`, `condition()` |
| Manejador que cambia el estado | Para esperas de `AwaitCondition` | No; el código lee `signals()` | `@workflow.signal` | No; el código lee `signals()` | `setSignalHandler()` |
| Enviar con un ID de petición | Sí | Sí | Sí | Sí | Sí |
| [Signal-with-start](#signal-with-start) | Sí | Sí | Sí | Sí | Sí |
| [Enviar una señal a otro workflow](#signal-another-workflow) | Sí | Sí | Sí | Sí | Sí |

## Entrega, cierre y continue-as-new {#acceptance-and-closure}

El Server conserva una señal aceptada hasta que el código de workflow la toma.
Una señal que llega mientras el workflow espera una actividad, un temporizador o
un workflow hijo queda pendiente, y el SDK la entrega a la siguiente espera o
manejador de señal. Las señales de una ejecución se entregan en el orden en que
el Server las aceptó.

### Cuándo una señal inicia una tarea de workflow {#when-a-signal-starts-a-workflow-task}

Una señal recibe su propia tarea de workflow solo cuando la ejecución no tiene
ninguna tarea de workflow lista o en curso y la señal puede hacer avanzar la
ejecución: la ejecución espera en una espera de condición cuyo timeout no ha
vencido, espera esa señal por su nombre o declara esa señal en su contrato de
workflow. En caso contrario, la señal espera a la siguiente tarea de la
ejecución, por ejemplo la que sigue al resultado de una actividad. Los workers
externos encuentran las reglas exactas, y los campos de reanudación de la
tarea, en
[Cuándo una señal crea una tarea de workflow](../polyglot/worker-protocol.md#signal-delivery-tasks).

Una ejecución no se cierra con una finalización mientras una señal que recibió
no haya tenido su turno de entrega. El Server mantiene abierta la ejecución y da
al worker una nueva tarea con esa señal, y el código de workflow vuelve a
decidir. Una señal que sigue sin aplicar cuando la ejecución se cierra, por
ejemplo tras un fallo, una cancelación o un timeout, recibe el estado
`rejected`, el motivo `run_closed_before_signal_applied` y un evento de
historial `SignalRejected`. El recibo `signal_received` anterior sigue siendo
válido. Usa una [actualización](./updates.md) cuando quien llama necesita saber
que el workflow aplicó la entrada.

Cuando una ejecución continúa como nueva, las señales recibidas que no ha
aplicado pasan a la nueva ejecución en su orden original, con sus argumentos,
si se enviaron al ID de workflow y la ejecución las declara. Una señal enviada a
un ID de ejecución concreto se queda con esa ejecución. Consulta
[Continue-As-New](./continue-as-new.md).

## Iniciar y enviar una señal en una sola operación {#signal-with-start}

Signal-with-start inicia el workflow, o reutiliza su ejecución abierta, y
registra la señal en esa ejecución en una sola transacción del Server. Un inicio
separado seguido de una señal deja un hueco en el que la ejecución puede
cerrarse y la señal se rechaza. Requiere Native Server 3.15.0 o posterior. Los
clientes de Go, PHP, Python, Rust y TypeScript lo proporcionan; consulta
[Signal-with-start](../polyglot/workflow-signals.md#signal-with-start) para las
llamadas, las políticas de duplicados y de ejecución cerrada y los rechazos.

## Enviar una señal a otro workflow {#signal-another-workflow}

El código de workflow de Go, PHP, Python, Rust y TypeScript puede enviar una
señal a otro workflow de su namespace con un comando de workflow. El historial
del emisor registra la petición y su resultado, y el replay nunca vuelve a
enviar la señal. Consulta
[Enviar una señal a otro workflow](../polyglot/workflow-signals.md#signal-another-workflow).

## Frontera del namespace {#namespace-boundary}

Una señal se dirige a un workflow del namespace del cliente. Cambiar un ID de
workflow o una cola de tareas no llega a otro namespace. Usa una
[operación de servicio](../polyglot/service-operations.md) para el trabajo
publicado en otro namespace.

## Evolucionar el payload de una señal {#evolve-a-signal-payload}

Los argumentos de una señal se registran en el historial, y el replay los vuelve
a leer con el código de workflow actual. Mantén el código capaz de leer todas
las formas que han registrado las ejecuciones abiertas:

- Envía un único argumento de tipo mapa cuando el payload vaya a crecer, y añade
  un campo como `schema_version`. Un emisor más nuevo puede añadir una clave
  opcional, y un lector más antiguo la ignora. No uses una clave ignorada para
  nada que cambie la autorización o el comportamiento de negocio.
- Mantén estables los campos obligatorios y su significado. Decide si una clave
  ausente y un null explícito significan lo mismo.
- El Server solo comprueba los parámetros declarados: su número y sus tipos
  externos. No valida los campos dentro de un mapa. El código de workflow los
  comprueba y puede devolver o registrar un rechazo propio.
- Una ejecución conserva las declaraciones de señal registradas cuando se
  inició. Un worker que declara un nuevo parámetro de nivel superior no cambia
  lo que admite una ejecución abierta. Añade en su lugar una clave dentro del
  mapa existente, o da al cambio un nombre de señal nuevo.

Los argumentos usan el [sobre Avro Value](../polyglot/avro-value-protocol.md)
compartido, así que un mapa que envía un cliente de PHP se lee igual en un
workflow de Go, Python, Rust o TypeScript. Un campo de versión de la aplicación
no es un registro de esquemas. Para los cambios en el propio código de
workflow, consulta [Versionado](./versioning.md).

## Tras una respuesta incierta {#after-an-uncertain-response}

Un timeout o una respuesta perdida pueden ocurrir después de que el Server haya
aceptado una señal. Una respuesta posterior `run_not_active` o
`instance_not_found` describe la petición posterior, no la original. Comprobar
el estado antes de enviar también deja un hueco en el que la ejecución puede
cerrarse o continuar como nueva.

Conserva el ID de workflow, el nombre de la señal, los argumentos y el ID de
petición originales mientras investigas. No inicies un workflow de reemplazo
solo porque se rechazó un reintento.

### Reintentar con la misma clave de comando {#retry-with-the-same-command-key}

Un ID de petición hace que el propio reintento sea seguro. Elige una clave por
señal lógica, como `approve-order-1042`, y guárdala con el registro de tu
operación antes de enviar. Tras una respuesta perdida, vuelve a enviar la misma
señal con la misma clave, nombre, argumentos y destino:

- El Server devuelve el recibo original con `retained: true` y no registra
  nada. Esto también funciona después de que la ejecución se haya cerrado o
  haya continuado como nueva, mientras se conserve el comando original.
- La misma clave con otro nombre, otros argumentos u otra ejecución de destino
  se rechaza con `409` y `request_id_conflict`. No se registra nada.
- Las claves tienen de 1 a 255 caracteres Unicode y se comparan de forma exacta.
  Una señal sin clave siempre es una señal nueva.

Consulta las [claves de comando de señales y actualizaciones](../polyglot/server-api-reference.md#command-keys)
para el contrato completo y la llamada de cada SDK. Un ID de petición admite la
señal una sola vez. No hace que las actividades que la señal desencadena se
ejecuten una sola vez; dales su propia
[idempotencia](../constraints/idempotent-vs-deterministic.md).

## Identidad del emisor y autorización {#sender-identity-and-authorization}

Las rutas de señal exigen una credencial `operator` o `admin`. El Server
registra el principal autenticado en el comando de señal, aparte de los
argumentos. Un argumento como `approvedBy` es un dato de la aplicación, no una
prueba de quién envió la señal. Aplica tu regla de negocio, como quién puede
aprobar un pedido, en un gateway de confianza antes de que reenvíe la señal, y
deriva los campos de actor del usuario autenticado de ese gateway. Consulta
[Autorización y atribución de señales](../polyglot/namespace-auth-workers.md#signal-authorization-and-attribution).

## Páginas relacionadas {#related-pages}

- [Señal + temporizador](./signal+timer.md) espera una señal con un plazo.
- [Esperas de condición](./condition-waits.md) esperan un predicado sobre el
  estado del workflow.
- [Debounce y fusión de revisiones](./debouncing.md) gestiona ráfagas de
  señales.
- Las aplicaciones Laravel integradas existentes pasan a estas llamadas con
  [Mover una aplicación Laravel al modo de servicio](/docs/laravel-adoption/).
