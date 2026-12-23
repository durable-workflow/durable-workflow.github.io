---
sidebar_position: 6
title: Esperar por uma condição
description: Faça um workflow esperar até que algo seja verdadeiro, como uma aprovação, com ou sem limite de tempo, em Go, PHP, Python, Rust e TypeScript.
tags:
  - waits
  - signals
  - timers
  - human-in-the-loop
keywords:
  - espera por condição
  - sinal com timeout
  - timeout de aprovação
  - espera com prazo
---

import Tabs from '@theme/Tabs';
import TabItem from '@theme/TabItem';

# Esperar por uma condição {#condition-waits}

Muitas vezes um workflow espera por algo de fora, como uma aprovação. Enquanto
está aberta, a espera não custa nada: nenhum worker fica ocupado, e ela
sobrevive a reinícios dos workers e do Server.

Você dá à espera uma condição, que em geral verifica o que os
[sinais](./signals.md) e as [atualizações](./updates.md) mudaram. O workflow
continua quando a condição é verdadeira ou quando o limite de tempo acaba. O
resultado diz qual das duas coisas aconteceu.

## Espere por uma aprovação durante 24 horas {#wait-with-a-time-limit}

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

`workflow.AwaitSignal` não tem prazo. Use `workflow.AwaitCondition` com um
`Timeout` e deixe o handler do sinal mudar o estado que o predicado lê.
`AwaitCondition` devolve `false` quando o prazo vence primeiro. Um `Timeout` é
dado em segundos inteiros. Consulte
[Sinais](https://go.durable-workflow.com/sdk/workflow/#AwaitSignal) na
documentação do Go.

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

`waitCondition()` devolve `false` quando o prazo vence primeiro. O timeout
aceita segundos, uma string de duração como `'24 hours'` ou um `DateInterval`.
Consulte
[Durações](https://php.durable-workflow.com/build/workflows-activities/#durations)
na documentação do PHP.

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

`ctx.wait_condition()` produz `False` quando o prazo vence primeiro. O timeout é
dado em segundos. Consulte [Esperas de
condições](https://python.durable-workflow.com/guides/workflows/#the-time) na documentação do SDK de Python.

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

`next_signal(...).timeout(...)` devolve `None` quando o prazo vence primeiro.
Para um predicado, `wait_condition!(ctx, "key", timeout: ..., predicate)`
devolve `ConditionWaitResult::TimedOut`. Consulte [Prazos de espera de
condições](https://rust.durable-workflow.com/durable_workflow/struct.WorkflowContext.html#method.wait_condition)
na documentação do Rust.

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

`ctx.waitForSignal()` com um `timeout` resulta em `null` quando o prazo vence
primeiro. `ctx.condition(key, predicate, { timeout })` resulta em `false`. Os
dois timeouts são dados em segundos inteiros. Consulte [`ctx.condition()`](https://typescript.durable-workflow.com/api/sdk/workflow/WorkflowContext/#condition) na referência da API de TypeScript.

</TabItem>
</Tabs>

Omita o limite de tempo para esperar o quanto for preciso. Limites de tempo são
dados em segundos inteiros.

## Quem vence quando as duas coisas acontecem {#which-input-wins}

Vale a primeira entrada no histórico:

- Um sinal ou atualização que chegou ao Server antes do limite de tempo vence,
  mesmo que nenhum worker estivesse em execução naquele momento. A espera então
  continua aberta além do limite, até que um worker volte.
  Isso vale a partir do Server 3.75.1.
- Um sinal que chega mais tarde não muda o resultado. O Server o registra mesmo
  assim, e o workflow pode lê-lo em uma espera posterior.

Um sinal que não torna a condição verdadeira não prorroga o limite de tempo.

## Regras para a condição {#predicate-rules}

- Leia só o estado do próprio workflow: a entrada, os sinais, as atualizações e
  os resultados das etapas dele.
- Não inicie etapas nela, e não leia o relógio, valores aleatórios nem nada de
  fora do workflow.
- Dê a cada espera sua própria chave, como `order-approved`. Quando mudar o que
  uma condição significa, use uma nova chave protegida por `patched()`. Consulte
  [Alterar um workflow com execuções abertas](./versioning.md).

## Espere por outras coisas {#choose-a-wait}

| Esperar por | Use |
| --- | --- |
| Um sinal, não importa o que ele diga | [Sinais](./signals.md) |
| Um certo tempo | [Temporizadores](./timers.md) |
| A primeira de várias etapas, como uma atividade ou um temporizador | [Espere pelo primeiro que terminar](./concurrency.md#selection) |
| Algo que você precisa perguntar repetidamente | [Consultar um sistema externo](../polyglot/polling-patterns.md) |

No histórico, a espera aparece como `ConditionWaitOpened` com um temporizador, e
depois `ConditionWaitSatisfied`, ou `TimerFired` e `ConditionWaitTimedOut`.
