---
sidebar_position: 6
title: Esperas por condición
description: Espera hasta que se cumpla un predicado sobre el estado del workflow, con un timeout durable opcional, en los SDK de Go, PHP, Python, Rust y TypeScript, y cómo registra la espera el Durable Workflow Server.
tags:
  - waits
  - signals
  - timers
keywords:
  - espera por condición
  - await de condición
  - timeout de espera por condición
---

import Tabs from '@theme/Tabs';
import TabItem from '@theme/TabItem';

# Esperas por condición {#condition-waits}

Una espera por condición pausa un workflow hasta que se cumple un predicado
sobre su propio estado. Los manejadores de señales y de actualizaciones cambian
ese estado, y el workflow continúa en cuanto el predicado es verdadero o pasa un
timeout opcional. Úsala cuando el avance depende del estado del workflow y no de
un mensaje concreto. Para esperar la siguiente señal con un nombre, consulta
[Señales](./signals.md).

## Qué registra el Server {#what-the-server-records}

El Server nunca ejecuta el predicado. El worker lo evalúa en cada tarea de
workflow, y el Server registra la espera para que sobreviva a los reinicios de
workers:

- Cuando el predicado es falso, el worker devuelve un comando
  `open_condition_wait`. Lleva una `condition_key` y una huella del predicado,
  cada una de 191 caracteres como máximo, y un `timeout_seconds` opcional. El
  Server registra `ConditionWaitOpened`.
- Un timeout debe ser un número entero no negativo de segundos; de lo
  contrario, el Server rechaza la finalización completa. Con un timeout, el
  Server también programa un temporizador de timeout de la condición. Cero se
  dispara de inmediato, y sin timeout la espera no tiene plazo.
- Una señal o actualización que la ejecución aplica resuelve la espera
  abierta, cancela su temporizador y da a la ejecución una nueva tarea de
  workflow, en la que el worker vuelve a evaluar el predicado. Cuando el
  temporizador se dispara primero, la espera se resuelve como agotada por
  timeout y el workflow continúa con `false`.
- Cuando el predicado sigue siendo falso tras despertar, el worker vuelve a
  abrir la espera con el mismo ID de ocurrencia y solo con el tiempo que queda
  hasta el primer plazo, de modo que las señales no relacionadas nunca lo
  amplían. Volver a abrir una ocurrencia que sigue abierta no registra nada
  nuevo.

Durante el replay, el worker identifica cada espera por su clave y su huella.
Cambia la huella siempre que cambie el significado del predicado, para que el
replay de una ejecución anterior rechace el predicado nuevo en lugar de tomar
otra rama.

## Esperar una condición {#wait-for-a-condition}

Cada ejemplo espera hasta una hora una señal `orders.approve` y después devuelve
si el pedido se aprobó.

<Tabs groupId="sdk-language">
<TabItem value="go" label="Go" default>

```go
package approvals

import (
	"time"

	dw "go.durable-workflow.com/sdk"
	"go.durable-workflow.com/sdk/worker"
	"go.durable-workflow.com/sdk/workflow"
)

type Order struct {
	ID string
}

type Approval struct {
	By string
}

var (
	AwaitApproval = dw.Workflow[Order, string]("orders.await-approval")
	Approve       = dw.Signal[Approval]("orders.approve")
)

type approvalKey struct{}

func awaitApproval(ctx workflow.Context, order Order) (string, error) {
	approvedBy := ""
	ctx = workflow.WithValue(ctx, approvalKey{}, &approvedBy)
	approved, err := workflow.AwaitCondition(ctx, workflow.ConditionOptions{
		Key: "orders.approved", Revision: "r1", Timeout: time.Hour,
	}, func() bool { return approvedBy != "" })
	if err != nil {
		return "", err
	}
	if !approved {
		return order.ID + " timed out", nil
	}
	return order.ID + " approved by " + approvedBy, nil
}

func applyApproval(ctx workflow.Context, input Approval) error {
	*ctx.Value(approvalKey{}).(*string) = input.By
	return nil
}

func Register(registry *worker.Registry) error {
	if err := worker.RegisterWorkflow(registry, AwaitApproval, awaitApproval); err != nil {
		return err
	}
	return worker.RegisterSignal(registry, AwaitApproval, Approve, applyApproval)
}
```

`ConditionOptions` necesita una `Key` y una `Revision`; cambia la revisión
cuando cambie el significado del predicado. El timeout es un número entero de
segundos.

</TabItem>
<TabItem value="php" label="PHP">

```php
<?php

use DurableWorkflow\Attribute\Signal;
use DurableWorkflow\Attribute\Workflow;
use DurableWorkflow\Worker\WorkflowContext;

final class AwaitApprovalWorkflow
{
    #[Workflow('orders.await-approval')]
    public function run(WorkflowContext $context, string $orderId): string
    {
        $approved = $context->waitCondition(
            static fn (): bool => $context->signals('orders.approve') !== [],
            key: 'orders.approved',
            timeout: '1 hour',
        );

        return $approved ? "{$orderId} approved" : "{$orderId} timed out";
    }

    #[Signal('orders.approve')]
    public function approve(): void
    {
        // Declares the signal; run() reads the recorded signals.
    }
}
```

El SDK calcula la huella a partir del código fuente del predicado, así que
editar el closure cambia la huella.

</TabItem>
<TabItem value="python" label="Python">

```python
from durable_workflow import workflow


@workflow.defn(name="orders.await-approval")
class AwaitApproval:
    def __init__(self) -> None:
        self.approved_by = None

    @workflow.signal("orders.approve")
    def approve(self, by: str) -> None:
        self.approved_by = by

    def run(self, ctx, order_id):
        approved = yield ctx.wait_condition(
            lambda: self.approved_by is not None,
            key="orders.approved",
            timeout=3600,
        )
        if not approved:
            return f"{order_id} timed out"
        return f"{order_id} approved by {self.approved_by}"
```

El SDK calcula la huella a partir del módulo, el nombre calificado y el código
fuente del predicado, así que editar la lambda cambia la huella.

</TabItem>
<TabItem value="rust" label="Rust">

```rust
use durable_workflow::{json, wait_condition, ConditionWaitResult, Worker};
use std::time::Duration;

pub fn register(worker: &mut Worker) -> durable_workflow::Result<()> {
    worker.register_workflow("orders.await-approval", |ctx, _input| async move {
        let signals = ctx.clone();
        let outcome = wait_condition!(
            ctx,
            "orders.approved",
            timeout: Duration::from_secs(3600),
            move || Ok(!signals.signals("orders.approve")?.is_empty()),
        )
        .await?;
        Ok(json!(match outcome {
            ConditionWaitResult::Satisfied => "approved",
            ConditionWaitResult::TimedOut => "timed out",
        }))
    });
    worker.declare_workflow_signals("orders.await-approval", &["orders.approve"])
}
```

`wait_condition!` calcula la huella a partir de la ruta del módulo del punto de
llamada y de los tokens del predicado. Para mantener estable la identidad
aunque cambie el módulo, pasa `ConditionWaitOptions::new(key, identity)` a
`ctx.wait_condition()` y cambia la identidad cuando cambie el predicado.

</TabItem>
<TabItem value="typescript" label="TypeScript">

```ts title="await-approval.ts"
import { defineSignal, defineWorkflow } from '@durable-workflow/sdk/workflow';

export const approve = defineSignal<[by: string]>('orders.approve');

export const awaitApproval = defineWorkflow(
  'orders.await-approval',
  async (ctx, orderId: string) => {
    let approvedBy: string | null = null;
    ctx.setSignalHandler(approve, (by) => {
      approvedBy = by;
    });
    const approved = await ctx.condition('orders.approved', () => approvedBy !== null, { timeout: 3600 });
    return approved ? `${orderId} approved by ${approvedBy}` : `${orderId} timed out`;
  },
  { signals: [approve] },
);
```

La clave identifica la espera, nunca el código fuente del predicado. Pasa una
nueva opción `revision` cuando cambie el significado del predicado.

</TabItem>
</Tabs>

## Reglas para los predicados {#predicate-rules}

- Lee solo estado del workflow que provenga de entradas durables: argumentos,
  señales, actualizaciones y los resultados de actividades y workflows hijos.
- No llames a actividades, temporizadores ni otras operaciones durables desde
  un predicado, y no leas en él el reloj, valores aleatorios ni estado externo.
- Da a cada espera lógica su propia clave estable. Dos esperas pueden compartir
  una clave, pero una clave distinta hace que el historial y Waterline sean más
  fáciles de leer.
- Llama a las esperas por condición solo desde código de workflow, nunca desde
  actividades.

Si una espera tiene plazo, mantén un worker en marcha: si no, el plazo puede
ganar aunque la señal o la actualización llegue a tiempo. Consulta [Señal +
temporizador](./signal+timer.md).

Una espera por condición con timeout es la forma con plazo de una espera de
señal; consulta [Señal + temporizador](./signal+timer.md). Para hacer
evolucionar un predicado a lo largo de un despliegue, consulta
[Versionado](./versioning.md).
