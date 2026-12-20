---
title: Debounce та об'єднання ревізій
description: Оновлюйте одну сутність після періоду тиші на Durable Workflow Server, об'єднуючи сплеск signal-ів про зміни в одну activity, у Go, PHP, Python, Rust і TypeScript.
tags:
  - signals
  - timers
  - patterns
keywords:
  - debounce workflow
  - об'єднання signal-ів
  - період тиші
---

import Tabs from '@theme/Tabs';
import TabItem from '@theme/TabItem';

# Debounce та об'єднання ревізій {#debouncing-and-coalescing}

Сутність, як-от запис клієнта чи запис пошукового індексу, може змінитися
багато разів за кілька секунд. Оновлювати її після кожної зміни — марна
робота. Цей патерн виконує один довготривалий workflow на кожну сутність.
Кожна зміна — це signal, що несе номер ревізії сутності. Workflow чекає, доки
протягом періоду тиші не надійде жодної нової зміни, а потім оновлює сутність
один раз — до найновішої ревізії.

Патерн навмисно пропускає проміжні ревізії. Використовуйте його для оновлення
до найновішого стану. Операціям, кожна з яких має відбутися, як-от окремим
платежам, потрібен процес, що обробляє кожен запит.

## Що забезпечує Server {#what-the-server-provides}

Патерн спирається на чотири гарантії Server:

- Прийнятий signal зберігається надійно (durable) і залишається незавершеним,
  поки workflow виконує activity. Його отримує наступне очікування. Див.
  [Signal](./signals.md#acceptance-and-closure).
- Кожне очікування періоду тиші — це очікування умови з durable timer. Що
  настало першим, signal чи timer, визначає порядок в історії, і replay
  отримує ту саму відповідь. Див.
  [Signal + Timer](./signal+timer.md#which-input-wins).
- Signal-with-start запускає workflow сутності або повторно використовує його
  відкритий запуск і записує зміну в одній транзакції. Див.
  [Приймання змін через signal-with-start](#admit-changes).
- Continue-as-new переносить отримані signal-и, які запуск не застосував, до
  наступного запуску в тому самому порядку. Див.
  [Обмеження історії](#pending-input-and-continuation).

## Очікування періоду тиші {#quiet-window}

Кожен приклад чекає на ревізію, новішу за застосовану. Потім він чекає, доки
протягом однієї хвилини не надійде жодного нового signal `changed`, виконує
activity `entities.apply-revision` з найновішою ревізією і продовжується як
новий після 50 оновлень.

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

Обробник signal виконується, коли `AwaitCondition` застосовує незавершений
signal. Він зберігає найвищу ревізію в значенні, яке workflow поклав у свій
контекст. Див. [Signal-и](../polyglot/go.md#signals) у посібнику з Go SDK.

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

Код workflow читає кожен застосований signal `changed` за допомогою
`$context->signals()`. `continueAsNew()` передає застосовану й найновішу
ревізії наступному запуску. Значення тайм-аутів описано в розділі
[Тривалості](../polyglot/php.md#durations) посібника з PHP SDK.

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

Метод `@workflow.signal` рахує зміни й зберігає найвищу ревізію. Повернення
`ctx.continue_as_new()` запускає наступний запуск із цими значеннями. Див.
[Signal-и, query та update](../polyglot/python.md#signals-queries-and-updates)
у посібнику з Python SDK.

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

`ctx.signals()` повертає аргументи кожного застосованого signal `changed`,
тож предикати їх рахують і порівнюють. Див.
[Дедлайни очікування умов](../polyglot/rust.md#condition-wait-deadlines) у
посібнику з Rust SDK.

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

Обробник signal рахує зміни й зберігає найвищу ревізію. `ctx.condition()` з
`timeout` розв'язується в `false`, коли минає період тиші. Див.
[Signal-и](../polyglot/typescript.md#signals) у посібнику з TypeScript SDK.

</TabItem>
</Tabs>

## Приймання змін через signal-with-start {#admit-changes}

Використовуйте один стабільний ідентифікатор workflow на сутність, як-от
`refresh:customer-42`, і надсилайте кожну зміну через signal-with-start.
Server в одній транзакції запускає workflow, якщо відкритого немає, або
записує signal у відкритому запуску. Виводьте ідентифікатор запиту із сутності
та ревізії, як-от `refresh:customer-42:17`, щоб повторне надсилання записувало
зміну один раз. Виклик для кожного SDK див. у
[Signal-with-start](../polyglot/workflow-signals.md#signal-with-start).

Квитанція підтверджує, що Server записав зміну. Саме оновлення відбувається
пізніше, після періоду тиші.

## Обмеження історії {#pending-input-and-continuation}

Кожна зміна додає історію: події `SignalReceived` і `SignalApplied`, а кожне
очікування періоду тиші додає очікування, timer і його розв'язання. Тривалий
сплеск збільшує історію ще до того, як закінчиться будь-який період тиші.
Виміряйте історію під час репрезентативного сплеску й оберіть поріг
continue-as-new із запасом. Server рекомендує продовжуватися як новий
щонайпізніше після 10 000 подій або 5 MiB історії; див.
[структурні обмеження](../constraints/structural-limits.md).

Коли запуск продовжується як новий, отримані ним і не застосовані signal-и
переходять до наступного запуску в початковому порядку. Передавайте
застосовану ревізію та найвищу ревізію, яку бачив запуск, як аргументи, як це
роблять приклади, щоб наступний запуск не втратив уже застосовану ревізію.
Signal, надісланий на конкретний ідентифікатор запуску, залишається з цим
запуском. Див. [Continue-As-New](./continue-as-new.md).

## Ідемпотентне оновлення {#idempotent-refresh}

Ідентифікатор запиту гарантує, що кожну зміну буде прийнято один раз, але
activity може виконатися більше одного разу після збою worker або повторної
спроби. Дайте оновленню власний ключ ідемпотентності в цільовій системі,
наприклад сутність і ревізію. Див.
[Ідемпотентність і детермінованість](../constraints/idempotent-vs-deterministic.md).
