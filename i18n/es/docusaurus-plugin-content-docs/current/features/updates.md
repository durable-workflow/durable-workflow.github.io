---
sidebar_position: 3
title: Actualizaciones
description: Envía una actualización a un workflow en ejecución en el Durable Workflow Server y obtén su resultado, con manejadores y validadores de actualización en Go, PHP, Python, Rust y TypeScript y las reglas de aceptación y rechazo del Server.
tags:
  - commands
  - updates
keywords:
  - actualización de workflow
  - validador de actualizaciones
  - workflow de petición y respuesta
---

import Tabs from '@theme/Tabs';
import TabItem from '@theme/TabItem';
import SdkSupport from '@site/src/components/SdkSupport';

# Actualizaciones {#updates}

Una actualización envía una entrada con nombre a un workflow en ejecución y
devuelve un resultado. El Server registra la actualización, un worker la aplica
a la ejecución y quien llama puede esperar el resultado del manejador o leerlo más
tarde. Usa una actualización cuando quien llama necesita saber que el workflow
aceptó y aplicó la entrada, como al añadir un artículo a un pedido abierto. Usa
una [señal](./signals.md) cuando basta con un recibo, y una
[consulta](./queries.md) para leer el estado sin cambiarlo.

## Qué registra y qué rechaza el Server {#what-the-server-records-and-refuses}

Una actualización es `POST /api/workflows/{workflowId}/update/{updateName}` en
el [plano de control](../polyglot/server-api-reference.md#workflow-commands). Se
dirige a la ejecución actual. La forma dirigida a una ejecución,
`/api/workflows/{workflowId}/runs/{runId}/update/{updateName}`, solo se admite
mientras esa ejecución sea la actual. El cuerpo lleva:

| Campo | Significado |
| --- | --- |
| `input` | Los argumentos de la actualización. |
| `request_id` | La [clave de comando](#recover-after-an-uncertain-response). Obligatoria cuando la actualización tiene un validador. |
| `wait_for` | `accepted` (el valor predeterminado) responde en cuanto se registra la actualización. `completed` espera además el resultado del manejador. |
| `wait_timeout_seconds` | Cuánto dura una espera `completed`, de 1 a 60 segundos. El valor predeterminado es `DW_V2_UPDATE_WAIT_COMPLETION_TIMEOUT_SECONDS`, 10 segundos. |

Una actualización pasa por estas etapas, cada una registrada en el historial de
la ejecución:

1. **Aceptada.** El Server registra el comando de actualización, un registro de
   actualización con el estado `accepted` y un evento `UpdateAccepted`, en una
   sola transacción. La respuesta lleva el `update_id`.
2. **Aplicada.** El Server entrega la actualización a un worker con la siguiente
   tarea del workflow y registra `UpdateApplied`. El worker ejecuta el manejador.
3. **Completada o fallida.** El Server registra `UpdateCompleted` con el
   resultado del manejador, o el fallo del manejador. Un manejador que falla solo hace
   fallar la actualización; la ejecución sigue abierta.

La respuesta lleva `update_status` `accepted`, `completed`, `failed` o
`rejected`. Una actualización completada responde `200` con `result`. Una
actualización aceptada, o una espera `completed` que agotó su timeout, responde
`202`; lee el resultado más tarde con
`GET /api/workflows/{workflowId}/updates/{updateId}`, que acepta los mismos
parámetros de consulta `wait_for` y `wait_timeout_seconds`. Una actualización
fallida responde `422` con el mensaje del fallo y su tipo en `failure_type`.

El Server rechaza una actualización cuando:

| Rechazo | Estado, `reason` y `outcome` |
| --- | --- |
| No existe ningún workflow con ese ID en el namespace. | `404`, `instance_not_found` |
| La petición nombra una ejecución que ya no es la actual. | `409`, `historical_run_command_rejected` |
| Ningún worker ha terminado todavía la primera tarea de workflow de la ejecución, tampoco justo después de un continue-as-new. No se registra nada; envía la actualización otra vez. | `409`, `contract_pending`, con `retryable: true` |
| La ejecución actual se ha cerrado. | `409`, `run_not_active`, `rejected_not_active` |
| El contrato registrado de la ejecución no declara el nombre de la actualización. | `404`, `unknown_update`, `rejected_unknown_update` |
| Los argumentos no coinciden con los parámetros declarados de la actualización. | `422`, `invalid_update_arguments`, `rejected_invalid_arguments`, con `validation_errors` |
| La ejecución ya tiene `pending_update_count` actualizaciones aceptadas, o los argumentos superan `payload_size`. | `409`, `structural_limit_exceeded`; consulta los [límites estructurales](../constraints/structural-limits.md#pending-signals-and-updates) |
| El validador de la actualización la rechazó. | `422`, `update_validator_rejected`, `rejected_invalid_arguments`; consulta los [validadores](#validate-updates-before-acceptance) |
| La actualización tiene un validador y la petición no lleva `request_id`. | `422`, `update_validation_request_id_required` |
| El `request_id` ya nombra otro comando. | `409`, `request_id_conflict` |

Una actualización rechazada recibe el estado `rejected` y un evento
`UpdateRejected`. El replay ignora ese evento, el manejador nunca se ejecuta y el
workflow no se despierta.

Una actualización aceptada mientras se ejecuta la tarea de workflow que
completa la ejecución recibe un turno de entrega antes de que la ejecución se
cierre, igual que una señal. Su manejador se ejecuta y quien llama recibe su
resultado. Las actualizaciones aceptadas pero aún sin aplicar cuando una
ejecución falla, se cancela o se termina se cierran como fallidas. Cuando una
ejecución continúa como nueva, sus actualizaciones aceptadas que el worker no ha
aplicado pasan a la nueva ejecución en el orden de los comandos.

## Gestionar y enviar una actualización {#handle-and-send-an-update}

Cada ejemplo añade notas a un pedido abierto mediante una actualización
`add-note`. El validador rechaza una nota vacía antes de que el Server la
acepte, y el cliente envía la actualización con un ID de petición y espera el
resultado.

<Tabs groupId="sdk-language">
<TabItem value="go" label="Go" default>

```go
package orders

import (
	"context"
	"errors"
	"strings"

	dw "go.durable-workflow.com/sdk"
	"go.durable-workflow.com/sdk/client"
	"go.durable-workflow.com/sdk/worker"
	"go.durable-workflow.com/sdk/workflow"
)

type Order struct{ ID string }

type Note struct{ Text string }

type notesKey struct{}

var (
	CollectOrder = dw.Workflow[Order, []string]("orders.collect")
	AddNote      = dw.Update[Note, int]("add-note")
	CloseOrder   = dw.Signal[dw.Unit]("close")
)

func Register(registry *worker.Registry) error {
	return errors.Join(
		worker.RegisterWorkflow(registry, CollectOrder, func(ctx workflow.Context, order Order) ([]string, error) {
			notes := &[]string{}
			ctx = workflow.WithValue(ctx, notesKey{}, notes)
			if _, err := workflow.AwaitSignal(ctx, CloseOrder); err != nil {
				return nil, err
			}
			return *notes, nil
		}),
		worker.RegisterSignal(registry, CollectOrder, CloseOrder, nil),
		// Runs at the workflow's durable wait and returns the update's result.
		worker.RegisterUpdate(registry, CollectOrder, AddNote, func(ctx workflow.Context, note Note) (int, error) {
			notes := ctx.Value(notesKey{}).(*[]string)
			*notes = append(*notes, note.Text)
			return len(*notes), nil
		}),
		// Runs before the Server accepts the update. An error refuses it.
		worker.RegisterUpdateValidator(registry, CollectOrder, AddNote, func(_ workflow.ReadOnlyContext, note Note) error {
			if strings.TrimSpace(note.Text) == "" {
				return errors.New("note text is required")
			}
			return nil
		}),
	)
}

func AddGiftNote(ctx context.Context, sdk *client.Client) (int, error) {
	handle, err := client.SelectWorkflow[[]string](ctx, sdk, "order-1042")
	if err != nil {
		return 0, err
	}
	update, err := client.StartUpdate(ctx, handle, AddNote, Note{Text: "gift wrap"},
		client.UpdateOptions{RequestID: "order-1042-gift-note"})
	if err != nil {
		return 0, err
	}
	return update.Result(ctx)
}
```

El manejador de actualización recibe los valores de contexto del workflow y
puede cambiarlos, pero no puede iniciar operaciones durables.
`client.StartUpdate` retorna en cuanto se acepta la actualización, y `Result`
espera el resultado. Consulta
[Actualizaciones](https://go.durable-workflow.com/sdk/client/#PrepareUpdate) en
la documentación de Go.

</TabItem>
<TabItem value="php" label="PHP">

```php
<?php

use DurableWorkflow\Attribute\Signal;
use DurableWorkflow\Attribute\Update;
use DurableWorkflow\Attribute\UpdateValidator;
use DurableWorkflow\Attribute\Workflow;
use DurableWorkflow\Client;
use DurableWorkflow\Worker\QueryContext;
use DurableWorkflow\Worker\WorkflowContext;

final class OrderNotesWorkflow
{
    #[Workflow('orders.collect')]
    public function run(WorkflowContext $context, string $orderId): array
    {
        $context->waitCondition(
            static fn (): bool => $context->signals('close') !== [],
            key: 'order-closed',
        );

        // Workflow code reads each accepted update's arguments from history.
        return array_map(static fn (array $arguments): string => $arguments[0], $context->updates('add-note'));
    }

    #[Signal('close')]
    public function close(): void
    {
    }

    // Runs once for a newly accepted update and returns its result.
    #[Update('add-note')]
    public function addNote(QueryContext $context, string $text): array
    {
        return ['note' => trim($text)];
    }

    // Runs before the Server accepts the update. Throwing refuses it.
    #[UpdateValidator('add-note')]
    public function validateAddNote(QueryContext $context, string $text): void
    {
        if (trim($text) === '') {
            throw new \InvalidArgumentException('Note text is required.');
        }
    }
}

$client = new Client(
    baseUri: getenv('DURABLE_WORKFLOW_SERVER_URL'),
    token: getenv('DURABLE_WORKFLOW_AUTH_TOKEN'),
);

$result = $client->updateWorkflow(
    'order-1042',
    'add-note',
    ['gift wrap'],
    requestId: 'order-1042-gift-note',
);
```

El manejador `#[Update]` calcula el resultado de la actualización a partir de un
`QueryContext`. El código de workflow ve los argumentos de cada actualización
aceptada mediante `$context->updates()`. `updateWorkflow()` espera la
finalización de forma predeterminada, y `updateOutcome()` lee más tarde una
actualización guardada. Consulta [Validadores de
actualizaciones](https://php.durable-workflow.com/build/messages/#refuse-an-update-before-its-accepted)
y [Leer más tarde una actualización
aceptada](https://php.durable-workflow.com/build/messages/#apply-a-tracked-update)
en la documentación de PHP.

</TabItem>
<TabItem value="python" label="Python">

```python
from durable_workflow import Client, workflow


@workflow.defn(name="orders.collect")
class OrderNotes:
    def __init__(self) -> None:
        self.notes: list[str] = []
        self.closed = False

    @workflow.signal("close")
    def close(self) -> None:
        self.closed = True

    # Changes the replayed state and returns the update's result.
    @workflow.update("add-note")
    def add_note(self, text: str) -> int:
        self.notes.append(text.strip())
        return len(self.notes)

    # Runs before the Server accepts the update. Raising refuses it.
    @add_note.validator
    def validate_add_note(self, text: str) -> None:
        if not text.strip():
            raise ValueError("note text is required")

    def run(self, ctx: workflow.WorkflowContext, order_id: str):
        yield ctx.wait_condition(lambda: self.closed, key="order-closed")
        return self.notes


async def add_gift_note(client: Client) -> int:
    receipt = await client.update_workflow(
        "order-1042",
        "add-note",
        args=["gift wrap"],
        wait_for="completed",
        request_id="order-1042-gift-note",
    )
    return receipt["result"]
```

El método `@workflow.update` cambia el estado de la instancia del workflow,
igual que un método de señal, y devuelve el resultado. `update_workflow()` solo
espera la aceptación salvo que pases `wait_for="completed"`. Consulta
[Señales, consultas y actualizaciones](https://python.durable-workflow.com/guides/messages/)
en la documentación del SDK de Python.

</TabItem>
<TabItem value="rust" label="Rust">

```rust
use durable_workflow::{json, wait_condition, Client, QueryContext, UpdateRejection, Value, Worker};

fn register(worker: &mut Worker) -> durable_workflow::Result<()> {
    worker.register_workflow("orders.collect", |ctx, _input| async move {
        let closed = ctx.clone();
        wait_condition!(ctx, "order-closed", move || Ok(!closed.signals("close")?.is_empty())).await?;
        // Workflow code reads each accepted update's arguments from history.
        let notes: Vec<Value> = ctx.updates("add-note")?.into_iter().map(|arguments| arguments[0].clone()).collect();
        Ok(json!(notes))
    });
    worker.declare_workflow_signal::<()>("orders.collect", "close")?;
    // Runs once for a newly accepted update and returns its result.
    worker.register_update("orders.collect", "add-note", |_ctx: QueryContext, args| async move {
        Ok(json!({"note": args[0]}))
    });
    // Runs before the Server accepts the update. A rejection refuses it.
    worker.register_update_validator("orders.collect", "add-note", |_ctx: QueryContext, args: Value| {
        if args[0].as_str().is_none_or(|text| text.trim().is_empty()) {
            return Err(UpdateRejection::new("note text is required").with_validation_error("text", "is required"));
        }
        Ok(())
    });
    Ok(())
}

async fn add_gift_note(client: &Client) -> durable_workflow::Result<()> {
    let result = client
        .update_workflow("order-1042", "add-note", ["gift wrap"], Some("order-1042-gift-note"))
        .await?;
    println!("{result}");
    Ok(())
}
```

El manejador de actualización calcula el resultado a partir de un
`QueryContext`, y el código de workflow lee las actualizaciones aceptadas con
`ctx.updates()`. `update_workflow()` espera la finalización;
`update_workflow_receipt()` devuelve el recibo con el `update_id`. Consulta
[Actualizaciones de
workflow](https://rust.durable-workflow.com/durable_workflow/guide/messages/index.html)
y [Validadores de
actualizaciones](https://rust.durable-workflow.com/durable_workflow/guide/messages/index.html#refuse-an-update-before-it-is-accepted)
en la documentación de Rust.

</TabItem>
<TabItem value="typescript" label="TypeScript">

```ts title="updates.ts"
import { Client } from '@durable-workflow/sdk/client';
import { defineSignal, defineUpdate, defineWorkflow } from '@durable-workflow/sdk/workflow';

export const addNote = defineUpdate<[text: string], number>('add-note');
export const closeOrder = defineSignal<[]>('close');

export const collectOrder = defineWorkflow(
  'orders.collect',
  async (ctx, orderId: string) => {
    const notes: string[] = [];
    ctx.setUpdateHandler(
      addNote,
      (text) => {
        notes.push(text.trim());
        return notes.length;
      },
      {
        // Runs before the Server accepts the update. Throwing refuses it.
        validator: (text) => {
          if (text.trim() === '') {
            throw new Error('note text is required');
          }
        },
      },
    );
    await ctx.waitForSignal(closeOrder);
    return notes;
  },
  { signals: [closeOrder], updates: [addNote], updateValidators: [addNote] },
);

const client = new Client({
  endpoint: process.env.DURABLE_WORKFLOW_SERVER_URL ?? 'http://localhost:8080',
  token: process.env.DURABLE_WORKFLOW_AUTH_TOKEN,
});
const noteCount = await client
  .handle<string[]>('order-1042')
  .update(addNote, ['gift wrap'], { requestId: 'order-1042-gift-note' });
```

El manejador cambia las variables del workflow y devuelve el resultado. Puede ser
asíncrono, pero no puede esperar una llamada durable. `handle.update()` espera
la finalización y envía un ID de petición aleatorio cuando no pasas ninguno.
Consulta [`ctx.setUpdateHandler()`](https://typescript.durable-workflow.com/api/sdk/workflow/WorkflowContext/#setupdatehandler) en la referencia de la API de TypeScript.

</TabItem>
</Tabs>

## Validar actualizaciones antes de aceptarlas {#validate-updates-before-acceptance}

Sin un validador, una actualización que incumple una regla de negocio se acepta
y después su manejador falla. Quien llama no puede distinguir una petición
incorrecta de una operación fallida. Un validador rechaza la petición antes de
que el Server la registre.

Cuando el contrato de una ejecución declara un validador para la actualización,
el Server no admite la actualización directamente. El Server:

1. comprueba los argumentos declarados y exige un `request_id`;
2. coloca una tarea de validación de actualización en la cola de tareas de la
   ejecución, y quien llama espera hasta `DW_UPDATE_VALIDATION_TIMEOUT` segundos
   (10 de forma predeterminada);
3. deja que un worker que anuncie validación reproduzca la ejecución y llame
   solo al validador;
4. admite la actualización si el validador la aprueba, o registra el rechazo.

Un validador lee el estado reconstruido a partir del historial confirmado. Una
actualización aceptada pero aún no aplicada no es visible para él. No puede
iniciar operaciones durables, y los cambios que haga en el estado del workflow
se descartan. Los validadores no se registran en el historial y nunca se
ejecutan durante el replay, así que no afectan al determinismo.

Cuando no llega ninguna respuesta de validación, no se admite nada:

| Problema | Estado y `reason` |
| --- | --- |
| Ningún worker activo puede validar la actualización. | `409`, `update_validator_worker_unavailable`, `update_validation_capability_unsupported` o `update_validator_worker_incompatible` |
| Ningún worker reclamó la tarea, o el worker no respondió, a tiempo. | `504`, `update_validation_task_not_claimed` o `update_validation_execution_timeout` |
| El validador falló por un motivo distinto de un rechazo. | `409`, `update_validation_failed` |

Reintenta estos casos con el mismo ID de petición. Después de un `504` la
validación sigue, y el reintento recibe su respuesta, aunque llegue tarde. Una
actualización rechazada
conserva su ID de petición: un reintento con los mismos argumentos devuelve el
rechazo registrado sin volver a ejecutar el validador. Usa un ID de petición nuevo
para otros argumentos.

SDK que permiten escribir validadores: <SdkSupport feature="update_validators" />.

| SDK | Validador |
| --- | --- |
| Go | `worker.RegisterUpdateValidator` |
| PHP | `#[UpdateValidator]` o `Worker::registerUpdateValidator()` |
| Python | `.validator` en el manejador de actualización, como `@add_note.validator`, o `@workflow.update_validator` |
| Rust | `register_update_validator` |
| TypeScript | `validator` en `setUpdateHandler()`, incluido en `updateValidators` |

## Recuperarse tras una respuesta incierta {#recover-after-an-uncertain-response}

La aceptación, el resultado del manejador y un efecto de negocio externo son
hechos distintos. Un timeout de quien llama puede dejar una actualización
aceptada todavía en curso, y una respuesta perdida puede ocultar un resultado
que ya se registró. Un rechazo posterior de una actualización nueva no te dice
el resultado de la original.

Elige un ID de petición por actualización lógica, como `order-1042-gift-note`,
y guárdalo con el ID de workflow, el ID de la ejecución original y el nombre de
la actualización antes de enviar. Tras una respuesta perdida, vuelve a enviar la
misma actualización con la misma clave:

- El Server devuelve el recibo original, incluido su `update_id`, con
  `retained: true`, y no registra nada. Después de que la ejecución se haya
  cerrado o haya continuado como nueva, el reintento sigue devolviendo la
  actualización original; no admite una nueva en la nueva ejecución.
- La misma clave con otro nombre de actualización, otros argumentos u otra
  ejecución de destino se rechaza con `409` y `request_id_conflict`. No se
  registra nada.
- Las claves tienen de 1 a 255 caracteres Unicode y se comparan de forma exacta.
  Una actualización sin clave siempre es una actualización nueva.

Si guardaste el `update_id`, lee el resultado con
`GET /api/workflows/{workflowId}/runs/{runId}/updates/{updateId}` en lugar de
volver a enviar. Cada SDK tiene una llamada para ello; consulta las
[claves de comando de señales y actualizaciones](../polyglot/server-api-reference.md#command-keys).
El resultado sigue siendo legible mientras se conserven los detalles de la
ejecución. Cuando la [retención del historial](../retention.md)
los poda, la clave se olvida y el mismo ID de petición admite una actualización
nueva. La falta de pruebas deja el resultado desconocido; no significa que el
efecto no se haya producido.

### Proteger el efecto de negocio {#protect-the-business-effect}

Un ID de petición admite la actualización una sola vez. No hace que un efecto
externo, como un pago, ocurra una sola vez:

1. Guarda una clave de operación de la aplicación, como
   `tenant-1:charge:invoice-123`, y su intención antes de enviar la
   actualización. Reutiliza la clave durante la recuperación.
2. En la actividad que aplica el efecto, usa una restricción única sobre esa
   clave y guarda el resultado del efecto en la misma transacción. Devuelve el
   resultado guardado para un duplicado con la misma intención, y rechaza una
   intención distinta.
3. Para un proveedor externo, usa su clave de idempotencia o un outbox con
   conciliación.
4. Tras una respuesta incierta, concilia tu registro de operación, el resultado
   de la actualización y los registros del proveedor antes de volver a actuar.

Consulta [Garantías de ejecución](../constraints/execution-guarantees.md). Las
aplicaciones Laravel integradas existentes pasan a estas llamadas con [Migrar
desde el paquete de Laravel](/docs/laravel-adoption/).