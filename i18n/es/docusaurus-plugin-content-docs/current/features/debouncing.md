---
title: Debounce y fusión de revisiones
description: Actualiza una entidad tras un periodo de calma en el Durable Workflow Server, fusionando una ráfaga de señales de cambio en una sola actividad, en Go, PHP, Python, Rust y TypeScript.
tags:
  - signals
  - timers
  - patterns
keywords:
  - workflow con debounce
  - fusionar señales
  - periodo de calma
---

import Tabs from '@theme/Tabs';
import TabItem from '@theme/TabItem';

# Debounce y fusión de revisiones {#debouncing-and-coalescing}

Una entidad, como el registro de un cliente o una entrada de un índice de
búsqueda, puede cambiar muchas veces en pocos segundos. Actualizarla tras cada
cambio desperdicia trabajo. Este patrón ejecuta un workflow de larga duración
por entidad. Cada cambio es una señal que lleva el número de revisión de la
entidad. El workflow espera hasta que no llegue ningún cambio nuevo durante un
periodo de calma, y entonces actualiza la entidad una sola vez, a la última
revisión.

El patrón omite a propósito las revisiones intermedias. Úsalo para actualizar
al estado más reciente. Las operaciones que deben ocurrir todas, como los pagos
individuales, necesitan un flujo que procese cada petición.

## Qué proporciona el Server {#what-the-server-provides}

El patrón se apoya en cuatro garantías del Server:

- Una señal es durable una vez aceptada, y queda pendiente mientras el workflow
  ejecuta una actividad. La siguiente espera la recibe. Consulta
  [Señales](./signals.md#acceptance-and-closure).
- Cada espera del periodo de calma es una espera de condición con un
  temporizador durable. Si llegó primero una señal o el temporizador lo decide
  el orden del historial, y el replay obtiene la misma respuesta. Consulta
  [Señal + temporizador](./signal+timer.md#which-input-wins).
- Signal-with-start inicia el workflow de la entidad, o reutiliza su ejecución
  abierta, y registra el cambio en una sola transacción. Consulta
  [Admitir cambios con signal-with-start](#admit-changes).
- Continue-as-new pasa a la siguiente ejecución, en orden, las señales
  recibidas que la ejecución no ha aplicado. Consulta
  [Acotar el historial](#pending-input-and-continuation).

## Esperar un periodo de calma {#quiet-window}

Cada ejemplo espera una revisión más reciente que la aplicada. Después espera
hasta que no llegue ninguna señal `changed` nueva durante un minuto, ejecuta la
actividad `entities.apply-revision` con la última revisión y continúa como nuevo
tras 50 actualizaciones de la entidad.

<Tabs groupId="sdk-language">
<TabItem value="go" label="Go" default>

```go
package entities

import (
	"errors"
	"time"

	dw "go.durable-workflow.com/sdk"
	"go.durable-workflow.com/sdk/worker"
	"go.durable-workflow.com/sdk/workflow"
)

type Entity struct {
	ID      string
	Applied int64
	Pending int64
}

type Change struct{ Revision int64 }

type latestKey struct{}

var (
	RefreshEntity = dw.Workflow[Entity, dw.Unit]("entities.refresh")
	Changed       = dw.Signal[Change]("changed")
	ApplyRevision = dw.Activity[Entity, dw.Unit]("entities.apply-revision")
)

func Register(registry *worker.Registry) error {
	return errors.Join(
		worker.RegisterWorkflow(registry, RefreshEntity, func(ctx workflow.Context, entity Entity) (dw.Unit, error) {
			latest := &Change{Revision: max(entity.Applied, entity.Pending)}
			ctx = workflow.WithValue(ctx, latestKey{}, latest)
			for batch := 0; batch < 50; batch++ {
				// Wait for a revision newer than the one applied.
				_, err := workflow.AwaitCondition(ctx, workflow.ConditionOptions{Key: "first-change", Revision: "v1"},
					func() bool { return latest.Revision > entity.Applied })
				if err != nil {
					return dw.Unit{}, err
				}
				// Wait until no newer revision arrives for one minute.
				for {
					seen := latest.Revision
					changed, err := workflow.AwaitCondition(ctx,
						workflow.ConditionOptions{Key: "quiet-window", Revision: "v1", Timeout: time.Minute},
						func() bool { return latest.Revision != seen })
					if err != nil {
						return dw.Unit{}, err
					}
					if !changed {
						break
					}
				}
				entity.Applied = latest.Revision
				if _, err := workflow.CallActivity(ctx, ApplyRevision, entity); err != nil {
					return dw.Unit{}, err
				}
			}
			entity.Pending = latest.Revision
			return dw.Unit{}, workflow.ContinueAsNew(ctx, entity)
		}),
		worker.RegisterSignal(registry, RefreshEntity, Changed, func(ctx workflow.Context, change Change) error {
			latest := ctx.Value(latestKey{}).(*Change)
			latest.Revision = max(latest.Revision, change.Revision)
			return nil
		}),
	)
}
```

El manejador de señal se ejecuta cuando `AwaitCondition` aplica una señal
pendiente. Guarda la revisión más alta en un valor que el workflow puso en su
contexto. Consulta [Señales](../polyglot/go.md#signals) en la guía del SDK de
Go.

</TabItem>
<TabItem value="php" label="PHP">

```php
<?php

use DurableWorkflow\Attribute\Signal;
use DurableWorkflow\Attribute\Workflow;
use DurableWorkflow\Worker\WorkflowContext;

final class EntityRefreshWorkflow
{
    #[Workflow('entities.refresh')]
    public function run(WorkflowContext $context, string $entityId, int $applied = 0, int $pending = 0): void
    {
        $latest = static fn (): int => max([$pending, ...array_map(
            static fn (array $arguments): int => $arguments[0],
            $context->signals('changed'),
        )]);

        for ($batch = 0; $batch < 50; $batch++) {
            $context->waitCondition(
                static fn (): bool => $latest() > $applied,
                key: 'first-change',
            );
            // Wait until no new "changed" signal arrives for one minute.
            do {
                $seen = count($context->signals('changed'));
                $changed = $context->waitCondition(
                    static fn (): bool => count($context->signals('changed')) > $seen,
                    key: 'quiet-window',
                    timeout: 60,
                );
            } while ($changed);

            $applied = $latest();
            $context->activity('entities.apply-revision', [$entityId, $applied]);
        }

        $context->continueAsNew([$entityId, $applied, $latest()]);
    }

    #[Signal('changed')]
    public function changed(int $revision): void
    {
    }
}
```

El código de workflow lee con `$context->signals()` todas las señales `changed`
aplicadas. `continueAsNew()` pasa a la siguiente ejecución la revisión aplicada
y la más reciente. Consulta [Duraciones](../polyglot/php.md#durations) en la
guía del SDK de PHP para los valores de timeout.

</TabItem>
<TabItem value="python" label="Python">

```python
from durable_workflow import workflow


@workflow.defn(name="entities.refresh")
class EntityRefresh:
    def __init__(self) -> None:
        self.latest = 0
        self.changes = 0

    @workflow.signal("changed")
    def changed(self, revision: int) -> None:
        self.latest = max(self.latest, revision)
        self.changes += 1

    def run(self, ctx: workflow.WorkflowContext, entity_id: str, applied: int = 0, pending: int = 0):
        self.latest = max(self.latest, pending)
        for _ in range(50):
            yield ctx.wait_condition(lambda: self.latest > applied, key="first-change")
            # Wait until no new "changed" signal arrives for one minute.
            while True:
                seen = self.changes
                changed = yield ctx.wait_condition(
                    lambda: self.changes > seen, key="quiet-window", timeout=60,
                )
                if not changed:
                    break
            applied = self.latest
            yield ctx.schedule_activity("entities.apply-revision", [entity_id, applied])
        return ctx.continue_as_new(entity_id, applied, self.latest)
```

El método `@workflow.signal` cuenta los cambios y guarda la revisión más alta.
Devolver `ctx.continue_as_new()` inicia la siguiente ejecución con esos
valores. Consulta
[Señales, consultas y actualizaciones](../polyglot/python.md#signals-queries-and-updates)
en la guía del SDK de Python.

</TabItem>
<TabItem value="rust" label="Rust">

```rust
use durable_workflow::{json, wait_condition, Worker, WorkflowContext};
use std::time::Duration;

fn latest(ctx: &WorkflowContext, floor: u64) -> durable_workflow::Result<u64> {
    let revisions = ctx.signals("changed")?;
    Ok(revisions.iter().filter_map(|arguments| arguments[0].as_u64()).fold(floor, u64::max))
}

fn register(worker: &mut Worker) -> durable_workflow::Result<()> {
    worker.register_workflow("entities.refresh", |ctx, input| async move {
        let entity = input[0].as_str().unwrap_or_default().to_owned();
        let mut applied = input[1].as_u64().unwrap_or(0);
        let floor = input[2].as_u64().unwrap_or(applied);
        for _ in 0..50 {
            let first = ctx.clone();
            wait_condition!(ctx, "first-change", move || Ok(latest(&first, floor)? > applied)).await?;
            // Wait until no new "changed" signal arrives for one minute.
            loop {
                let seen = ctx.signals("changed")?.len();
                let quiet = ctx.clone();
                let outcome = wait_condition!(
                    ctx,
                    "quiet-window",
                    timeout: Duration::from_secs(60),
                    move || Ok(quiet.signals("changed")?.len() > seen),
                )
                .await?;
                if outcome.is_timed_out() {
                    break;
                }
            }
            applied = latest(&ctx, floor)?;
            ctx.activity("entities.apply-revision", json!([entity, applied])).await?;
        }
        let pending = latest(&ctx, floor)?;
        ctx.continue_as_new(json!([entity, applied, pending]))
    });
    worker.declare_workflow_signals("entities.refresh", &["changed"])
}
```

`ctx.signals()` devuelve los argumentos de todas las señales `changed`
aplicadas, así que los predicados los cuentan y los comparan. Consulta
[Plazos de las esperas de condición](../polyglot/rust.md#condition-wait-deadlines)
en la guía del SDK de Rust.

</TabItem>
<TabItem value="typescript" label="TypeScript">

```ts title="debounce.ts"
import { defineActivity, defineSignal, defineWorkflow } from '@durable-workflow/sdk/workflow';

export const changed = defineSignal<[revision: number]>('changed');
export const applyRevision = defineActivity<[entityId: string, revision: number], void>('entities.apply-revision');

export const refreshEntity = defineWorkflow(
  'entities.refresh',
  async (ctx, entityId: string, applied: number = 0, pending: number = 0) => {
    let latest = pending;
    let changes = 0;
    ctx.setSignalHandler(changed, (revision) => {
      latest = Math.max(latest, revision);
      changes += 1;
    });
    for (let batch = 0; batch < 50; batch++) {
      await ctx.condition('first-change', () => latest > applied);
      // Wait until no new "changed" signal arrives for one minute.
      for (;;) {
        const seen = changes;
        const changedAgain = await ctx.condition('quiet-window', () => changes > seen, { timeout: 60 });
        if (!changedAgain) {
          break;
        }
      }
      applied = latest;
      await ctx.activity(applyRevision, entityId, applied);
    }
    return ctx.continueAsNew([entityId, applied, latest]);
  },
  { signals: [changed] },
);
```

El manejador de señal cuenta los cambios y guarda la revisión más alta.
`ctx.condition()` con un `timeout` se resuelve en `false` cuando transcurre el
periodo de calma. Consulta [Señales](../polyglot/typescript.md#signals) en la
guía del SDK de TypeScript.

</TabItem>
</Tabs>

## Admitir cambios con signal-with-start {#admit-changes}

Usa un ID de workflow estable por entidad, como `refresh:customer-42`, y envía
cada cambio con signal-with-start. El Server inicia el workflow cuando no hay
ninguno abierto, o registra la señal en la ejecución abierta, en una sola
transacción. Deriva el ID de petición de la entidad y la revisión, como
`refresh:customer-42:17`, para que un envío reintentado registre el cambio una
sola vez. Consulta
[Signal-with-start](../polyglot/workflow-signals.md#signal-with-start) para la
llamada de cada SDK.

El recibo confirma que el Server registró el cambio. La actualización en sí
ocurre más tarde, tras el periodo de calma.

## Acotar el historial {#pending-input-and-continuation}

Cada cambio añade historial: un evento `SignalReceived` y un evento
`SignalApplied`, y cada espera del periodo de calma añade una espera, un
temporizador y su resolución. Una ráfaga larga hace crecer el historial antes de
que termine ningún periodo de calma. Mide el historial con una ráfaga
representativa y elige un umbral de continue-as-new con margen. El Server
recomienda continuar como nuevo a partir de 10.000 eventos o 5 MiB de historial;
consulta los [límites estructurales](../constraints/structural-limits.md).

Cuando una ejecución continúa como nueva, las señales recibidas que no ha
aplicado pasan a la siguiente ejecución en su orden original. Pasa como
argumentos la revisión aplicada y la revisión más alta que ha visto la
ejecución, como hacen los ejemplos, para que la siguiente ejecución no pierda
una revisión que ya aplicó. Una señal enviada a un ID de ejecución concreto se
queda con esa ejecución. Consulta [Continue-As-New](./continue-as-new.md).

## Hacer idempotente la actualización {#idempotent-refresh}

Un ID de petición admite cada cambio una sola vez, pero una actividad puede
ejecutarse más de una vez tras un fallo del worker o un reintento. Da a la
actualización su propia clave de idempotencia en el sistema de destino, como la
entidad y la revisión. Consulta
[Idempotente frente a determinista](../constraints/idempotent-vs-deterministic.md).
