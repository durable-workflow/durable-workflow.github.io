---
sidebar_position: 12
title: Esperar a un sistema externo
description: Espera un trabajo de otro sistema, preguntando por su estado o dejando que te avise, y actúa una sola vez tras una ráfaga de cambios, en Go, PHP, Python, Rust y TypeScript.
tags:
  - polling
  - signals
  - timers
keywords:
  - sondeo
  - callback de webhook
  - debounce
  - trabajo externo
---

import Tabs from '@theme/Tabs';
import TabItem from '@theme/TabItem';

# Esperar a un sistema externo {#polling-external-state}

Un workflow inicia un trabajo en otro sistema, como una conversión de vídeo o
una transferencia bancaria, y tiene que saber cuándo ha terminado. Hay dos
formas:

- **El otro sistema puede avisarte:** deja que [te
  llame](#callback-and-signal-completion). Es la forma más barata, y el workflow
  sigue de inmediato.
- **No puede:** [pregunta por el estado](#ask-again) de vez en cuando.

No mantengas una actividad abierta durante horas para esperar. Ocupa un worker
todo ese tiempo, y empieza desde el principio si el worker se pierde.

## Preguntar hasta que termine {#ask-again}

Una actividad pregunta una vez y termina. Entre una pregunta y otra, el workflow
duerme, y ningún worker está ocupado:

<Tabs groupId="sdk-language">
<TabItem value="go" label="Go" default>

```go
package jobs

import (
	"time"

	dw "go.durable-workflow.com/sdk"
	"go.durable-workflow.com/sdk/workflow"
)

type Job struct{ ID string }

type Status struct {
	Done   bool
	Result string
}

var (
	WaitForJob = dw.Workflow[Job, string]("jobs.wait")
	CheckJob   = dw.Activity[Job, Status]("jobs.check")
)

func waitForJob(ctx workflow.Context, job Job) (string, error) {
	for range 100 {
		status, err := workflow.CallActivityWithOptions(ctx, CheckJob, job, workflow.ActivityOptions{
			StartToCloseTimeout: 10 * time.Second,
			RetryPolicy:         &workflow.ActivityRetryPolicy{MaxAttempts: 5},
		})
		if err != nil || status.Done {
			return status.Result, err
		}
		if err := workflow.Sleep(ctx, 30*time.Second); err != nil {
			return "", err
		}
	}
	return "", workflow.ContinueAsNew(ctx, job)
}
```

</TabItem>
<TabItem value="php" label="PHP">

```php
<?php

use DurableWorkflow\Attribute\Workflow;
use DurableWorkflow\Worker\WorkflowContext;

final class WaitForJobWorkflow
{
    #[Workflow('jobs.wait')]
    public function run(WorkflowContext $context, string $jobId): string
    {
        for ($check = 0; $check < 100; $check++) {
            $status = $context->activity('jobs.check', [$jobId], [
                'start_to_close_timeout' => 10,
                'retry_policy' => ['max_attempts' => 5],
            ]);
            if ($status['done']) {
                return $status['result'];
            }
            $context->sleep(30);
        }

        $context->continueAsNew([$jobId]);
    }
}
```

</TabItem>
<TabItem value="python" label="Python">

```python
from durable_workflow import ActivityRetryPolicy, workflow


@workflow.defn(name="jobs.wait")
class WaitForJob:
    def run(self, ctx, job_id):
        for _ in range(100):
            status = yield ctx.schedule_activity(
                "jobs.check",
                [job_id],
                start_to_close_timeout=10,
                retry_policy=ActivityRetryPolicy(max_attempts=5),
            )
            if status["done"]:
                return status["result"]
            yield ctx.sleep(30)
        return ctx.continue_as_new(job_id)
```

</TabItem>
<TabItem value="rust" label="Rust">

```rust
use std::time::Duration;

use durable_workflow::{json, ActivityOptions, ActivityRetryPolicy, Worker};

pub fn register(worker: &mut Worker) {
    worker.register_workflow("jobs.wait", |ctx, input| async move {
        let job_id = input[0].clone();
        for _ in 0..100 {
            let options = ActivityOptions::new()
                .start_to_close_timeout(Duration::from_secs(10))
                .retry_policy(ActivityRetryPolicy::new(5));
            let status = ctx
                .activity_with_options("jobs.check", options, json!([job_id.clone()]))
                .await?;
            if status["done"] == true {
                return Ok(status["result"].clone());
            }
            ctx.sleep(Duration::from_secs(30)).await?;
        }
        ctx.continue_as_new(json!([job_id]))
    });
}
```

</TabItem>
<TabItem value="typescript" label="TypeScript">

```ts title="wait-for-job.ts"
import { defineActivity, defineWorkflow } from '@durable-workflow/sdk/workflow';

type Status = { done: false } | { done: true; result: string };

const checkJob = defineActivity<[jobId: string], Status>('jobs.check', {
  startToCloseTimeout: 10,
  retryPolicy: { maxAttempts: 5 },
});

export const waitForJob = defineWorkflow('jobs.wait', async (ctx, jobId: string) => {
  for (let check = 0; check < 100; check++) {
    const status = await ctx.activity(checkJob, jobId);
    if (status.done) {
      return status.result;
    }
    await ctx.sleep(30);
  }
  return ctx.continueAsNew([jobId]);
});
```

</TabItem>
</Tabs>

- **«Todavía no ha terminado» es una respuesta normal,** no un error. La
  política de reintentos es solo para una pregunta que falló.
- **Cada pregunta añade unas ocho entradas al historial.** Por eso el workflow
  vuelve a empezar con un historial vacío después de 100 preguntas, con
  [continue-as-new](../features/continue-as-new.md).
- **Para desistir pasado un tiempo,** pon un timeout de ejecución cuando
  [inicies el workflow](../defining-workflows/starting-workflows.md).

## Dejar que te avise {#callback-and-signal-completion}

1. Una actividad inicia el trabajo y da al otro sistema el ID de tu workflow
   como referencia. La mayoría de los sistemas tienen un campo para eso, o una
   dirección de callback a la que puedes añadirlo.
2. El workflow [espera una señal con un límite de
   tiempo](../features/condition-waits.md).
3. Tu aplicación web recibe el callback, comprueba que es auténtico y [envía la
   señal](../features/signals.md) al workflow.

Ten en cuenta lo siguiente:

- **Los callbacks llegan repetidos.** Usa el ID del callback como [ID de
  solicitud](../features/signals.md#retry-with-the-same-command-key) de la
  señal. Así el Server la registra una sola vez.
- **Un callback puede llegar antes de que el workflow lo espere.** No pasa nada:
  el Server guarda la señal.
- **Un callback puede perderse.** Cuando se agote el límite de tiempo, pregunta
  al otro sistema por el estado en una actividad.

## Actuar una vez tras una ráfaga de cambios {#quiet-window}

La ficha de un cliente cambia diez veces en unos segundos, y quieres actualizar
un índice de búsqueda una sola vez. Ejecuta un workflow por cada cliente. Cada
cambio es una señal con un número de revisión. El workflow espera hasta que no
haya llegado ningún cambio durante un minuto, y entonces hace el trabajo una
vez, para la revisión más reciente:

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
    worker.declare_workflow_signal::<(u64,)>("entities.refresh", "changed")
}
```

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

</TabItem>
</Tabs>

Envía cada cambio con
[signal-with-start](../features/signals.md#signal-with-start) y usa un ID como
`refresh:customer-42`. Así, el primer cambio inicia el workflow.

De este modo se saltan las revisiones intermedias. No lo uses para cosas que
deban ocurrir una por una, como los pagos.
