---
sidebar_position: 4
title: Temporizadores
description: Pausa un workflow con un temporizador durable que el Durable Workflow Server registra y dispara, en los SDK de Go, PHP, Python, Rust y TypeScript, y lee el tiempo del workflow de forma segura ante el replay.
tags:
  - timers
  - deterministic-time
  - waits
keywords:
  - temporizadores durables
  - tiempo determinista
  - sleep de workflow
---

import Tabs from '@theme/Tabs';
import TabItem from '@theme/TabItem';

# Temporizadores {#timers}

Un temporizador durable pausa un workflow durante un tiempo determinado. El
Server guarda el plazo, de modo que la espera sobrevive a reinicios de workers,
reinicios del Server y despliegues, y ningún worker retiene una tarea mientras
espera. Usa un temporizador para demoras, recordatorios, intervalos de sondeo y
plazos.

## Qué registra el Server {#what-the-server-records}

Cuando el código de workflow inicia un temporizador, el worker devuelve un
comando `start_timer` con un campo `delay_seconds`. Después, el Server:

- exige que `delay_seconds` sea un número entero no negativo y, si no lo es,
  rechaza la finalización de la tarea de workflow completa;
- registra un evento `TimerScheduled` con el ID del temporizador, su secuencia
  en la ejecución, la demora y el plazo `fire_at`, que calcula con su propio
  reloj en el momento de registrar el comando;
- cuando pasa `fire_at`, registra `TimerFired` y da a la ejecución una nueva
  tarea de workflow, de modo que el workflow se reanuda después del
  temporizador;
- registra `TimerCancelled` para un temporizador que sigue pendiente cuando la
  ejecución se cancela, se termina, agota su timeout o continúa como nueva.

Una demora de cero vence de inmediato. Un temporizador vencido pasa a poder
dispararse; la disponibilidad de workers y el trabajo acumulado deciden cuándo
se ejecuta la siguiente tarea de workflow, así que un temporizador garantiza que
el workflow no se reanuda antes de tiempo, no que se reanuda en un instante
exacto.

Los temporizadores cuentan para el límite de temporizadores pendientes de la
ejecución, 2.000 por defecto; consulta
[Límites estructurales](../constraints/structural-limits.md#pending-activities-children-and-timers).
Durante el replay, el worker compara cada temporizador con sus eventos
registrados. Un temporizador que una ejecución ya inició conserva su demora
cuando cambias la demora en el código. El código que elimina un temporizador hace
fallar el replay de las ejecuciones que ya lo registraron, así que coloca ese
cambio detrás de un [marcador de versión](./versioning.md).

## Iniciar un temporizador {#start-a-timer}

Cada ejemplo espera 24 horas y después llama a la actividad `reminders.send`.

<Tabs groupId="sdk-language">
<TabItem value="go" label="Go" default>

```go
package reminders

import (
	"time"

	dw "go.durable-workflow.com/sdk"
	"go.durable-workflow.com/sdk/workflow"
)

type Reminder struct {
	UserID string
}

var SendReminder = dw.Activity[Reminder, string]("reminders.send")

func remindLater(ctx workflow.Context, input Reminder) (string, error) {
	if err := workflow.Sleep(ctx, 24*time.Hour); err != nil {
		return "", err
	}
	return workflow.CallActivity(ctx, SendReminder, input)
}
```

`workflow.Sleep` redondea la duración hacia arriba a segundos enteros. Devuelve su
error de inmediato: el SDK lo usa para suspender el workflow en el temporizador.

</TabItem>
<TabItem value="php" label="PHP">

```php
<?php

use DurableWorkflow\Attribute\Workflow;
use DurableWorkflow\Worker\WorkflowContext;

final class RemindLaterWorkflow
{
    #[Workflow('reminders.remind-later')]
    public function run(WorkflowContext $context, string $userId): string
    {
        $context->sleep('24 hours');

        return $context->activity('reminders.send', [$userId]);
    }
}
```

`sleep()` acepta segundos como `int` o `float`, una cadena como
`'30 minutes'` o un `DateInterval`. Consulta [duraciones del SDK de PHP](https://php.durable-workflow.com/build/workflows-activities/#durations).

</TabItem>
<TabItem value="python" label="Python">

```python
from durable_workflow import workflow


@workflow.defn(name="reminders.remind-later")
class RemindLater:
    def run(self, ctx, user_id):
        yield ctx.sleep(24 * 60 * 60)
        return (yield ctx.schedule_activity("reminders.send", [user_id]))
```

`ctx.sleep(seconds)` acepta cualquier número, también con decimales.
`ctx.start_timer(seconds)` es la misma llamada.

</TabItem>
<TabItem value="rust" label="Rust">

```rust
use durable_workflow::{json, Worker};
use std::time::Duration;

pub fn register(worker: &mut Worker) {
    worker.register_workflow("reminders.remind-later", |ctx, input| async move {
        let user_id = input.get(0).cloned().unwrap_or_default();
        ctx.sleep(Duration::from_secs(24 * 60 * 60)).await?;
        ctx.activity("reminders.send", json!([user_id])).await
    });
}
```

`ctx.start_timer(duration)` es la misma llamada con otro nombre.

</TabItem>
<TabItem value="typescript" label="TypeScript">

```ts title="remind-later.ts"
import { defineActivity, defineWorkflow } from '@durable-workflow/sdk/workflow';

const sendReminder = defineActivity<[userId: string], string>('reminders.send');

export const remindLater = defineWorkflow('reminders.remind-later', async (ctx, userId: string) => {
  await ctx.sleep(24 * 60 * 60);
  return await ctx.activity(sendReminder, userId);
});
```

`ctx.sleep(seconds)` acepta cualquier número, también con decimales.

</TabItem>
</Tabs>

## Resolución de las demoras {#delay-resolution}

El Server almacena las demoras en segundos enteros. Cada SDK convierte su tipo
de duración antes de enviar el comando:

| SDK | Demora aceptada | Conversión |
| --- | --- | --- |
| Go | `time.Duration` | Se redondea hacia arriba al siguiente segundo entero. Un valor inferior a 0 cuenta como 0. |
| PHP | `int`, `float`, cadena de duración, `DateInterval` | Se redondea hacia arriba al siguiente segundo entero, así que `0.1` se convierte en `1`. |
| Python | `int`, `float` | Se redondea hacia arriba al siguiente segundo entero. Un valor inferior a 0 cuenta como 0. |
| Rust | `std::time::Duration` | Se redondea hacia arriba al siguiente segundo entero. |
| TypeScript | `number` | Se redondea hacia arriba al siguiente segundo entero. Un valor inferior a 0 cuenta como 0. |

Las duraciones equivalentes registran un historial idéntico, así que en PHP
`'30 minutes'` y `1800` se reproducen como el mismo temporizador. Las pruebas que
no deben esperar en tiempo real pueden usar las herramientas de prueba del SDK;
consulta [Pruebas](../testing.md).

Para esperar una señal o una condición con un plazo, combina un temporizador con
la espera; consulta [Esperar una condición](./condition-waits.md). Para hacer
competir un temporizador con una actividad o un workflow hijo, consulta
[Concurrencia](./concurrency.md).

## Leer el tiempo del workflow {#reading-deterministic-time}

El código de workflow no debe leer el reloj del sistema, porque un replay horas
después vería otra hora y podría tomar otra rama. Usa el reloj seguro ante el
replay del SDK, que devuelve los mismos valores en cada replay:

| SDK | Reloj seguro ante el replay |
| --- | --- |
| Go | `ctx.Now()` devuelve el tiempo reproducido del workflow. |
| PHP | `$context->replayNow()` devuelve el inicio de la ejecución y después la hora registrada en que terminó la última espera. |
| Python | `ctx.replay_now()` avanza como el de PHP; `ctx.now()` se queda en la hora de inicio de la ejecución. |
| Rust | `ctx.replay_now()` avanza como el de PHP. |
| TypeScript | `ctx.now()` avanza como el de PHP. |

Las lecturas repetidas entre dos pasos durables devuelven el mismo valor, así
que un bucle que compara el tiempo del workflow con un plazo termina. Cuando los
relojes de Python y Rust no pueden garantizar una hora, como justo después
de un efecto secundario, lanzan un error en lugar de adivinar; consulta
[Tiempo de workflow seguro ante el replay](https://rust.durable-workflow.com/durable_workflow/guide/versioning/index.html#the-time-in-a-workflow).
En esos casos, los relojes de PHP y TypeScript conservan su último valor; consulta
[`ctx.now()`](https://typescript.durable-workflow.com/api/sdk/workflow/WorkflowContext/#now).

No uses el tiempo del workflow para ordenar eventos: varios eventos pueden tener
la misma hora. Ordénalos por el offset del
[stream del workflow](../polyglot/workflow-streams.md) o por un contador local
del workflow.
