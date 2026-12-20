---
title: Debounce e agrupamento de revisões
description: Atualize uma entidade depois de um período de silêncio no Durable Workflow Server, agrupando uma rajada de sinais de mudança em uma única atividade, em Go, PHP, Python, Rust e TypeScript.
tags:
  - signals
  - timers
  - patterns
keywords:
  - debounce de workflow
  - agrupar sinais
  - período de silêncio
---

import Tabs from '@theme/Tabs';
import TabItem from '@theme/TabItem';

# Debounce e agrupamento de revisões {#debouncing-and-coalescing}

Uma entidade, como o cadastro de um cliente ou uma entrada de índice de
busca, pode mudar muitas vezes em poucos segundos. Atualizá-la depois de cada
mudança desperdiça trabalho. Este padrão executa um workflow de longa duração
por entidade. Cada mudança é um sinal que carrega o número de revisão da
entidade. O workflow espera até que nenhuma mudança nova tenha chegado
durante um período de silêncio e então atualiza a entidade uma única vez,
para a revisão mais recente.

O padrão pula as revisões intermediárias de propósito. Use-o para atualizar
até o estado mais recente. Operações que precisam acontecer uma a uma, como
pagamentos individuais, precisam de um fluxo que processe cada requisição.

## O que o Server oferece {#what-the-server-provides}

O padrão se apoia em quatro garantias do Server:

- Um sinal é durável assim que é aceito, e permanece pendente enquanto o
  workflow executa uma atividade. A próxima espera o recebe. Consulte
  [Sinais](./signals.md#acceptance-and-closure).
- Cada espera pelo período de silêncio é uma espera por condição com um
  temporizador durável. A ordem do histórico decide se o sinal ou o
  temporizador veio primeiro, e o replay recebe a mesma resposta. Consulte
  [Sinal + temporizador](./signal+timer.md#which-input-wins).
- Signal-with-start inicia o workflow da entidade, ou reutiliza sua execução
  aberta, e registra a mudança em uma única transação. Consulte
  [Admita mudanças com signal-with-start](#admit-changes).
- Continue-as-new passa para a próxima execução, em ordem, os sinais
  recebidos que a execução não aplicou. Consulte
  [Limite o histórico](#pending-input-and-continuation).

## Espere por um período de silêncio {#quiet-window}

Cada exemplo espera por uma revisão mais nova que a aplicada. Depois espera
até que nenhum novo sinal `changed` chegue durante um minuto, executa a
atividade `entities.apply-revision` com a revisão mais recente e faz
continue-as-new após 50 atualizações.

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

O handler de sinal é executado quando `AwaitCondition` aplica um sinal
pendente. Ele guarda a revisão mais alta em um valor que o workflow colocou
no seu contexto. Consulte [Sinais](../polyglot/go.md#signals) no guia do SDK
de Go.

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

O código de workflow lê todos os sinais `changed` aplicados com
`$context->signals()`. `continueAsNew()` passa as revisões aplicada e mais
recente para a próxima execução. Consulte
[Durações](../polyglot/php.md#durations) no guia do SDK de PHP para os
valores de timeout.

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

O método `@workflow.signal` conta as mudanças e guarda a revisão mais alta.
Devolver `ctx.continue_as_new()` inicia a próxima execução com esses valores.
Consulte
[Sinais, consultas e atualizações](../polyglot/python.md#signals-queries-and-updates)
no guia do SDK de Python.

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

`ctx.signals()` devolve os argumentos de todos os sinais `changed` aplicados,
de modo que os predicados os contam e comparam. Consulte
[Prazos das esperas por condição](../polyglot/rust.md#condition-wait-deadlines)
no guia do SDK de Rust.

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

O handler de sinal conta as mudanças e guarda a revisão mais alta.
`ctx.condition()` com um `timeout` é resolvido como `false` quando o período
de silêncio passa. Consulte [Sinais](../polyglot/typescript.md#signals) no
guia do SDK de TypeScript.

</TabItem>
</Tabs>

## Admita mudanças com signal-with-start {#admit-changes}

Use um ID de workflow estável por entidade, como `refresh:customer-42`, e
envie cada mudança com signal-with-start. Em uma única transação, o Server
inicia o workflow quando nenhum está aberto, ou registra o sinal na execução
aberta. Derive o ID de requisição da entidade e da revisão, como
`refresh:customer-42:17`, para que um envio repetido registre a mudança uma
única vez. Consulte
[Signal-with-start](../polyglot/workflow-signals.md#signal-with-start) para a
chamada de cada SDK.

O recibo confirma que o Server registrou a mudança. A atualização em si
acontece depois, ao fim do período de silêncio.

## Limite o histórico {#pending-input-and-continuation}

Cada mudança acrescenta histórico: um evento `SignalReceived` e um evento
`SignalApplied`, e cada espera pelo período de silêncio acrescenta uma
espera, um temporizador e sua resolução. Uma rajada longa faz o histórico
crescer antes que qualquer período de silêncio termine. Meça o histórico sob
uma rajada representativa e escolha um limiar de continue-as-new com folga.
O Server recomenda fazer continue-as-new até os 10.000 eventos ou os 5 MiB de
histórico; consulte [limites estruturais](../constraints/structural-limits.md).

Quando uma execução faz continue-as-new, os sinais recebidos que ela não
aplicou passam para a próxima execução na ordem original. Passe como
argumentos a revisão aplicada e a revisão mais alta que a execução viu, como
fazem os exemplos, para que a próxima execução não perca uma revisão que já
aplicou. Um sinal enviado a um ID de execução específico fica com essa
execução. Consulte [Continuar como novo](./continue-as-new.md).

## Torne a atualização idempotente {#idempotent-refresh}

Um ID de requisição admite cada mudança uma única vez, mas uma atividade pode
ser executada mais de uma vez depois de uma falha do worker ou de uma nova
tentativa. Dê à atualização sua própria chave de idempotência no sistema de
destino, como a entidade e a revisão. Consulte
[Idempotente vs. determinístico](../constraints/idempotent-vs-deterministic.md).
