---
sidebar_position: 7
title: Efectos secundarios
description: Registra una sola vez un valor no determinista pequeño en el historial del workflow para que cada replay vea el mismo valor, en los SDK de Go, PHP, Python, Rust y TypeScript.
tags:
  - side-effects
  - determinism
  - history
keywords:
  - efecto secundario de workflow
  - valor no determinista
  - aleatoriedad segura ante el replay
---

import Tabs from '@theme/Tabs';
import TabItem from '@theme/TabItem';

# Efectos secundarios {#side-effects}

Un efecto secundario ejecuta un fragmento breve de código no determinista en el
workflow y registra su resultado en el historial. Durante el replay, el worker
devuelve el valor registrado en lugar de volver a ejecutar el código, de modo
que el workflow toma siempre la misma rama. Úsalo para valores locales
pequeños: un token aleatorio, una lectura de la configuración local o una
instantánea del reloj real.

## Qué registra el Server {#what-the-server-records}

El worker ejecuta el callback y devuelve un comando `record_side_effect` cuyo
`result` es el valor codificado. El Server registra un evento
`SideEffectRecorded` con el resultado y la secuencia del efecto secundario en la
ejecución. El valor cuenta para los límites de payload como cualquier otro
payload; consulta [Límites estructurales](../constraints/structural-limits.md).

El callback se ejecuta en el worker, durante una tarea de workflow. Hasta que el
Server acepta la finalización de esa tarea, no se registra nada. Si el worker
falla o la tarea falla antes, el siguiente intento vuelve a ejecutar el callback
y puede obtener otro valor. Una vez registrado el evento, cada replay, consulta
y validador de actualizaciones lo lee y nunca ejecuta el callback.

## Registrar un efecto secundario {#record-a-side-effect}

Cada ejemplo lee la región de checkout del despliegue una sola vez, cuando la
ejecución llega a ese punto por primera vez, y la pasa a una actividad. Un
cambio posterior en el entorno no cambia la región de las ejecuciones que ya la
registraron.

<Tabs groupId="sdk-language">
<TabItem value="go" label="Go" default>

```go
package checkout

import (
	"os"

	dw "go.durable-workflow.com/sdk"
	"go.durable-workflow.com/sdk/workflow"
)

type Checkout struct {
	OrderID string
	Region  string
}

var Submit = dw.Activity[Checkout, string]("checkout.submit")

func checkout(ctx workflow.Context, input Checkout) (string, error) {
	region, err := workflow.SideEffect(ctx, func() (string, error) {
		return os.Getenv("CHECKOUT_REGION"), nil
	})
	if err != nil {
		return "", err
	}
	input.Region = region
	return workflow.CallActivity(ctx, Submit, input)
}
```

Para valores aleatorios, `workflow.RandomInt64` y `workflow.RandomUUID`
registran un efecto secundario por ti.

</TabItem>
<TabItem value="php" label="PHP">

```php
<?php

use DurableWorkflow\Attribute\Workflow;
use DurableWorkflow\Worker\WorkflowContext;

final class CheckoutWorkflow
{
    #[Workflow('checkout.run')]
    public function run(WorkflowContext $context, string $orderId): string
    {
        $region = $context->sideEffect(
            static fn (): string => (string) getenv('CHECKOUT_REGION'),
        );

        return $context->activity('checkout.submit', [$orderId, $region]);
    }
}
```

</TabItem>
<TabItem value="python" label="Python">

```python
import os

from durable_workflow import workflow


@workflow.defn(name="checkout.run")
class Checkout:
    def run(self, ctx, order_id):
        region = yield ctx.side_effect(lambda: os.environ.get("CHECKOUT_REGION", ""))
        return (yield ctx.schedule_activity("checkout.submit", [order_id, region]))
```

Para valores aleatorios, `ctx.random()`, `ctx.uuid4()` y `ctx.uuid7()` usan una
semilla derivada de la ejecución y no necesitan ningún efecto secundario.

</TabItem>
<TabItem value="rust" label="Rust">

```rust
use durable_workflow::{json, Worker};

pub fn register(worker: &mut Worker) {
    worker.register_workflow("checkout.run", |ctx, input| async move {
        let order_id = input.get(0).cloned().unwrap_or_default();
        let region: String =
            ctx.side_effect(|| std::env::var("CHECKOUT_REGION").unwrap_or_default())?;
        ctx.activity("checkout.submit", json!([order_id, region])).await
    });
}
```

`ctx.uuid_v4()` registra un UUID como efecto secundario por ti.

</TabItem>
<TabItem value="typescript" label="TypeScript">

```ts title="checkout.ts"
import { defineActivity, defineWorkflow } from '@durable-workflow/sdk/workflow';

const submit = defineActivity<[orderId: string, region: string], string>('checkout.submit');

export const checkout = defineWorkflow('checkout.run', async (ctx, orderId: string) => {
  const region = await ctx.sideEffect(() => process.env['CHECKOUT_REGION'] ?? '');
  return await ctx.activity(submit, orderId, region);
});
```

El callback debe devolver su valor de forma síncrona.

</TabItem>
</Tabs>

## Cuándo usar una actividad en su lugar {#when-to-use-an-activity}

Un efecto secundario no tiene política de reintentos, ni timeout, ni heartbeat,
y retiene la tarea de workflow mientras se ejecuta. Usa una
[actividad](../defining-workflows/activities.md) para todo lo que pueda fallar o
tarde en completarse:

| Trabajo | Usa |
| --- | --- |
| Generar un token o ID aleatorio | Un efecto secundario o el helper de aleatoriedad del SDK |
| Leer la configuración local en el momento de decidir | Un efecto secundario |
| Llamar a una API externa | Una actividad |
| Escribir en una base de datos o enviar un mensaje | Una actividad |
| Calcular algo lento o que puede lanzar una excepción | Una actividad |

## Reglas para los efectos secundarios {#side-effect-rules}

- **Sin escrituras externas.** El callback puede ejecutarse más de una vez
  antes de que se registre su resultado, así que no debe cambiar nada fuera del
  workflow.
- **Sin llamadas durables.** No inicies actividades, temporizadores, workflows
  hijos ni esperas dentro del callback.
- **Valores pequeños.** El resultado se almacena en el historial y se lee en
  cada replay.
- **Congelado a propósito.** El valor registrado nunca cambia para esa
  ejecución. Para seguir un valor que cambia a lo largo de la vida de la
  ejecución, usa una señal o una actividad.

[Restricciones de los workflows](../constraints/workflow-constraints.md)
enumera los helpers seguros ante el replay de cada SDK para el tiempo, los
valores aleatorios y los ID.
