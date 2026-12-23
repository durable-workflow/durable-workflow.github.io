---
sidebar_position: 6
title: Esperar una condición
description: Haz que un workflow espere hasta que se cumpla algo, como una aprobación, con o sin límite de tiempo, en Go, PHP, Python, Rust y TypeScript.
tags:
  - waits
  - signals
  - timers
  - human-in-the-loop
keywords:
  - espera por condición
  - señal con timeout
  - timeout de aprobación
  - espera con plazo
---

import Tabs from '@theme/Tabs';
import TabItem from '@theme/TabItem';

# Esperar una condición {#condition-waits}

Un workflow espera a menudo algo de fuera, como una aprobación. La espera no
cuesta nada mientras está abierta: ningún worker está ocupado, y sobrevive a los
reinicios de los workers y del Server.

Das a la espera una condición, que normalmente comprueba lo que han cambiado las
[señales](./signals.md) y las [actualizaciones](./updates.md). El workflow sigue
cuando se cumple la condición o cuando se agota el límite de tiempo. El
resultado dice cuál de las dos cosas ocurrió.

## Esperar una aprobación durante 24 horas {#wait-with-a-time-limit}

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
`Timeout` y deja que el manejador de la señal cambie el estado que lee el
predicado. `AwaitCondition` devuelve `false` cuando el plazo vence antes. Un
`Timeout` se da en segundos enteros. Consulta
[Señales](https://go.durable-workflow.com/sdk/workflow/#AwaitSignal) en la
documentación de Go.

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

`waitCondition()` devuelve `false` cuando el plazo vence antes. El timeout
acepta segundos, una cadena de duración como `'24 hours'` o un `DateInterval`.
Consulta
[Duraciones](https://php.durable-workflow.com/build/workflows-activities/#durations)
en la documentación de PHP.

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

`ctx.wait_condition()` da `False` cuando el plazo vence antes. El timeout está
en segundos. Consulta [Esperas de
condiciones](https://python.durable-workflow.com/guides/workflows/#the-time) en la documentación del SDK de
Python.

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
            Some(arguments) => {
                let approved_by = arguments[0].as_str().unwrap_or_default();
                Ok(json!(format!("{order_id} approved by {approved_by}")))
            }
            None => Ok(json!(format!("{order_id} timed out"))),
        }
    });
    worker.declare_workflow_signals("orders.approval", &["approve"])
}
```

`next_signal(...).timeout(...)` devuelve `None` cuando el plazo vence antes.
Para un predicado, `wait_condition!(ctx, "key", timeout: ..., predicate)`
devuelve `ConditionWaitResult::TimedOut`. Consulta [Plazos de espera de
condiciones](https://rust.durable-workflow.com/durable_workflow/struct.WorkflowContext.html#method.wait_condition)
en la documentación de Rust.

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

`ctx.waitForSignal()` con un `timeout` da `null` cuando el plazo vence antes.
`ctx.condition(key, predicate, { timeout })` da `false`. Los dos timeouts son
segundos enteros. Consulta [`ctx.condition()`](https://typescript.durable-workflow.com/api/sdk/workflow/WorkflowContext/#condition) en la referencia de la API de TypeScript.

</TabItem>
</Tabs>

Omite el límite de tiempo para esperar todo lo que haga falta. Los límites de
tiempo son segundos enteros.

## Quién gana cuando ocurren las dos cosas {#which-input-wins}

Cuenta la primera entrada del historial:

- Una señal o actualización que llegó al Server antes del límite de tiempo gana,
  aunque en ese momento no hubiera ningún worker en marcha. La espera sigue
  entonces abierta más allá de su límite, hasta que vuelva a haber un worker.
  Esto se aplica a partir de Server 3.75.1.
- Una señal que llega más tarde no cambia el resultado. El Server la registra
  igualmente, y el workflow puede leerla en una espera posterior.

Una señal que no hace que se cumpla la condición no amplía el límite de tiempo.

## Reglas para la condición {#predicate-rules}

- Lee solo el estado del propio workflow: su entrada, sus señales y
  actualizaciones, y los resultados de sus pasos.
- No inicies pasos en ella, y no leas el reloj, valores aleatorios ni nada que
  esté fuera del workflow.
- Da a cada espera su propia clave, como `order-approved`. Cuando cambies lo que
  significa una condición, usa una clave nueva detrás de `patched()`. Consulta
  [Cambiar un workflow con ejecuciones abiertas](./versioning.md).

## Esperar otras cosas {#choose-a-wait}

| Esperar | Usa |
| --- | --- |
| Una señal, diga lo que diga | [Señales](./signals.md) |
| Un tiempo determinado | [Temporizadores](./timers.md) |
| El primero de varios pasos, como una actividad o un temporizador | [Esperar al primero que termine](./concurrency.md#selection) |
| Algo por lo que tienes que preguntar una y otra vez | [Consultar un sistema externo](../polyglot/polling-patterns.md) |

En el historial, la espera aparece como `ConditionWaitOpened` con un
temporizador, y después `ConditionWaitSatisfied`, o bien `TimerFired` y
`ConditionWaitTimedOut`.
