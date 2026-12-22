---
sidebar_position: 5
title: Señal + temporizador
description: Espera una señal o una condición con un plazo en el Durable Workflow Server, y descubre qué entrada gana cuando la señal y el temporizador compiten, en Go, PHP, Python, Rust y TypeScript.
tags:
  - signals
  - timers
  - human-in-the-loop
keywords:
  - señal con timeout
  - espera con plazo
  - timeout de aprobación
---

import Tabs from '@theme/Tabs';
import TabItem from '@theme/TabItem';

# Señal + temporizador {#signal-timer}

Un workflow a menudo espera una entrada externa, como una aprobación, pero debe
seguir adelante si no llega a tiempo. Una espera con plazo termina de una de dos
maneras: llega primero la entrada o vence primero el plazo. El código de
workflow recibe un valor que indica cuál de las dos ocurrió, y el replay siempre
obtiene la misma respuesta.

## Qué registra el Server {#what-the-server-records}

Una espera con plazo es un único comando de workflow que el Server registra
como dos hechos vinculados:

- un registro de espera y un evento de apertura: `SignalWaitOpened` para una
  espera de una señal con nombre, o `ConditionWaitOpened` para una espera de un
  predicado, con la clave de condición y el timeout en segundos;
- un temporizador de tipo `signal_timeout` o `condition_timeout`, con un evento
  `TimerScheduled` y una hora de vencimiento.

La espera se resuelve entonces una sola vez:

| Resultado | Historial |
| --- | --- |
| La señal llega, o el predicado pasa a ser verdadero, antes del plazo. | `SignalApplied`, o `ConditionWaitSatisfied`. El Server cancela el temporizador y registra `TimerCancelled`. |
| El plazo vence primero. | `TimerFired`, y después `ConditionWaitTimedOut` para una espera de condición. |

:::caution Mantén un worker en marcha mientras una espera tenga plazo

Si no hay ningún worker en marcha desde que llega una señal o una actualización
hasta que vence el plazo, el workflow toma la rama del timeout, aunque la señal o
la actualización haya llegado a tiempo. Hasta que esto se corrija en el Server,
elige plazos más largos que el tiempo que tus workers puedan estar caídos.

:::

Una señal que llega después del plazo se sigue aceptando y registrando, como
se describe en [Señales](./signals.md#what-the-server-records-and-refuses). No
cambia el resultado registrado. El código de workflow puede leerla en una espera
posterior.

Los timeouts son segundos enteros. Un plazo sobrevive a los reinicios de los
workers y del Server, porque es una fila de temporizador durable; consulta
[Temporizadores](./timers.md).

## Qué entrada gana {#which-input-wins}

El Server ordena las entradas por su posición en el historial, no por el
momento en que un worker las evalúa:

- Una señal registrada antes del evento `TimerFired` de la espera puede
  satisfacer la espera, aunque el worker la aplique después de que el
  temporizador se haya disparado.
- Una señal registrada después de `TimerFired` no puede satisfacer esa espera.
- Cuando varias entradas podrían satisfacer el predicado, gana la primera del
  historial.

Este orden requiere Native Server 3.27.0 o posterior con la autoría de esperas
ordenadas activada, y PHP SDK 3.29.0, Python SDK 2.23.1 o Rust SDK 4.24.0 o
posterior. La autoría de esperas ordenadas empieza desactivada en un Server
autoalojado. Consulta
[Orden de las condiciones con plazo](../polyglot/workflow-signals.md#timed-condition-order)
para el runbook de despliegue y las reglas de actualización.

## Esperar una aprobación durante 24 horas {#wait-for-approval-for-24-hours}

Cada ejemplo espera hasta 24 horas una señal `approve` y devuelve un resultado
distinto cuando el plazo vence primero.

<Tabs groupId="sdk-language">
<TabItem value="go" label="Go" default>

```go
package orders

import (
	"errors"
	"time"

	dw "go.durable-workflow.com/sdk"
	"go.durable-workflow.com/sdk/worker"
	"go.durable-workflow.com/sdk/workflow"
)

type Order struct{ ID string }

type Approval struct{ By string }

type approvedByKey struct{}

var (
	ApproveOrder = dw.Workflow[Order, string]("orders.approval")
	Approve      = dw.Signal[Approval]("approve")
)

func Register(registry *worker.Registry) error {
	return errors.Join(
		worker.RegisterWorkflow(registry, ApproveOrder, func(ctx workflow.Context, order Order) (string, error) {
			approvedBy := new(string)
			ctx = workflow.WithValue(ctx, approvedByKey{}, approvedBy)
			approved, err := workflow.AwaitCondition(ctx, workflow.ConditionOptions{
				Key: "order-approved", Revision: "v1", Timeout: 24 * time.Hour,
			}, func() bool { return *approvedBy != "" })
			if err != nil {
				return "", err
			}
			if !approved {
				return order.ID + " timed out", nil
			}
			return order.ID + " approved by " + *approvedBy, nil
		}),
		// The handler runs inside AwaitCondition, with the workflow's values.
		worker.RegisterSignal(registry, ApproveOrder, Approve, func(ctx workflow.Context, input Approval) error {
			*ctx.Value(approvedByKey{}).(*string) = input.By
			return nil
		}),
	)
}
```

`workflow.AwaitSignal` no tiene plazo. Usa `workflow.AwaitCondition` con un
`Timeout`, y deja que el manejador de señal cambie el estado que lee el predicado.
`AwaitCondition` devuelve `false` cuando gana el plazo. Un `Timeout` se expresa
en segundos enteros. Consulta [Señales](../polyglot/go.md#signals) en la guía
del SDK de Go.

</TabItem>
<TabItem value="php" label="PHP">

```php
<?php

use DurableWorkflow\Attribute\Signal;
use DurableWorkflow\Attribute\Workflow;
use DurableWorkflow\Worker\WorkflowContext;

final class OrderApprovalWorkflow
{
    #[Workflow('orders.approval')]
    public function run(WorkflowContext $context, string $orderId): string
    {
        $approved = $context->waitCondition(
            static fn (): bool => $context->signals('approve') !== [],
            key: 'order-approved',
            timeout: '24 hours',
        );
        if (!$approved) {
            return "{$orderId} timed out";
        }
        [$approvedBy] = $context->signals('approve')[0];

        return "{$orderId} approved by {$approvedBy}";
    }

    #[Signal('approve')]
    public function approve(string $approvedBy): void
    {
    }
}
```

`waitCondition()` devuelve `false` cuando gana el plazo. El timeout acepta
segundos, una cadena de duración como `'24 hours'` o un `DateInterval`.
Consulta [Duraciones](../polyglot/php.md#durations) en la guía del SDK de PHP.

</TabItem>
<TabItem value="python" label="Python">

```python
from durable_workflow import workflow


@workflow.defn(name="orders.approval")
class OrderApproval:
    def __init__(self) -> None:
        self.approved_by: str | None = None

    @workflow.signal("approve")
    def approve(self, approved_by: str) -> None:
        self.approved_by = approved_by

    def run(self, ctx: workflow.WorkflowContext, order_id: str):
        approved = yield ctx.wait_condition(
            lambda: self.approved_by is not None, key="order-approved", timeout=24 * 3600,
        )
        if not approved:
            return f"{order_id} timed out"
        return f"{order_id} approved by {self.approved_by}"
```

`ctx.wait_condition()` produce `False` cuando gana el plazo. El timeout se
expresa en segundos. Consulta
[Reloj de las esperas de condición](../polyglot/python.md#condition-wait-clock)
en la guía del SDK de Python.

</TabItem>
<TabItem value="rust" label="Rust">

```rust
use durable_workflow::{json, Worker};
use std::time::Duration;

fn register(worker: &mut Worker) -> durable_workflow::Result<()> {
    worker.register_workflow("orders.approval", |ctx, input| async move {
        let order_id = input[0].as_str().unwrap_or_default().to_owned();
        let approval = ctx
            .next_signal("approve")
            .timeout(Duration::from_secs(24 * 3600))
            .await?;
        match approval {
            Some(arguments) => Ok(json!(format!("{order_id} approved by {}", arguments[0]))),
            None => Ok(json!(format!("{order_id} timed out"))),
        }
    });
    worker.declare_workflow_signals("orders.approval", &["approve"])
}
```

`next_signal(...).timeout(...)` devuelve `None` cuando gana el plazo. Para un
predicado, `wait_condition!(ctx, "key", timeout: ..., predicate)` devuelve
`ConditionWaitResult::TimedOut`. Consulta
[Plazos de las esperas de condición](../polyglot/rust.md#condition-wait-deadlines)
en la guía del SDK de Rust.

</TabItem>
<TabItem value="typescript" label="TypeScript">

```ts title="signal-timer.ts"
import { defineSignal, defineWorkflow } from '@durable-workflow/sdk/workflow';

export const approve = defineSignal<[approvedBy: string]>('approve');

export const orderApproval = defineWorkflow(
  'orders.approval',
  async (ctx, orderId: string) => {
    const approval = await ctx.waitForSignal(approve, { timeout: 24 * 60 * 60 });
    if (approval === null) {
      return `${orderId} timed out`;
    }
    return `${orderId} approved by ${approval[0]}`;
  },
  { signals: [approve] },
);
```

`ctx.waitForSignal()` con un `timeout` se resuelve en `null` cuando gana el
plazo. `ctx.condition(key, predicate, { timeout })` se resuelve en `false`.
Ambos timeouts se expresan en segundos enteros. Consulta
[Temporizadores](../polyglot/typescript.md#timers) en la guía del SDK de
TypeScript.

</TabItem>
</Tabs>

## Elegir una espera {#choose-a-wait}

| Qué se espera | Qué usar |
| --- | --- |
| Una señal con nombre | En Go, `AwaitCondition` con un manejador de señal; en PHP, `waitCondition()` sobre `signals()`; en Python, `wait_condition()`; en Rust, `next_signal(...).timeout(...)`; en TypeScript, `waitForSignal(..., { timeout })` |
| Un estado que cambian varias señales o actualizaciones | Una espera de condición con timeout en cada SDK; consulta [Esperas de condición](./condition-waits.md) |
| Una señal, un temporizador, una actividad o un workflow hijo, lo que termine primero | Selección de la primera finalización; consulta el [Índice de capacidades](../capabilities.md) para los pares de cada SDK |

Da a cada espera de condición una clave estable, como `order-approved`. El
replay comprueba la clave contra el historial, así que un despliegue posterior
no puede reutilizar el mismo paso para un predicado distinto. Cambia la clave, o
su revisión, cuando cambie el significado del predicado; consulta
[Versionado](./versioning.md).
