---
sidebar_position: 5
title: Sinal + temporizador
description: Espere por um sinal ou por uma condição com um prazo no Durable Workflow Server, e veja qual entrada vence quando o sinal e o temporizador disputam, em Go, PHP, Python, Rust e TypeScript.
tags:
  - signals
  - timers
  - human-in-the-loop
keywords:
  - sinal com timeout
  - espera com prazo
  - timeout de aprovação
---

import Tabs from '@theme/Tabs';
import TabItem from '@theme/TabItem';

# Sinal + temporizador {#signal-timer}

Um workflow muitas vezes espera por uma entrada externa, como uma aprovação,
mas precisa seguir adiante se ela não chegar a tempo. Uma espera com prazo
termina de uma de duas maneiras: a entrada chega primeiro, ou o prazo passa
primeiro. O código de workflow recebe um valor que indica qual das duas
aconteceu, e o replay sempre recebe a mesma resposta.

## O que o Server registra {#what-the-server-records}

Uma espera com prazo é um único comando de workflow que o Server registra
como dois fatos vinculados:

- um registro de espera e um evento de abertura: `SignalWaitOpened` para uma
  espera por um sinal nomeado, ou `ConditionWaitOpened` para uma espera por um
  predicado, com a chave da condição e o timeout em segundos;
- um temporizador do tipo `signal_timeout` ou `condition_timeout`, com um
  evento `TimerScheduled` e um horário de vencimento.

A espera então é resolvida uma única vez:

| Resultado | Histórico |
| --- | --- |
| O sinal chega, ou o predicado se torna verdadeiro, antes do prazo. | `SignalApplied`, ou `ConditionWaitSatisfied`. O Server cancela o temporizador e registra `TimerCancelled`. |
| O prazo passa primeiro. | `TimerFired`, e depois `ConditionWaitTimedOut` para uma espera por condição. |

:::caution Mantenha um worker em execução enquanto uma espera tem prazo

Se nenhum worker estiver em execução desde a chegada de um sinal ou de uma
atualização até o fim do prazo, o workflow segue a ramificação de timeout, embora
o sinal ou a atualização tenha chegado a tempo. Até que isso seja corrigido no
Server, escolha prazos maiores que o tempo em que seus workers podem ficar fora
do ar.

:::

Um sinal que chega depois do prazo ainda é aceito e registrado, como descrito
em [Sinais](./signals.md#what-the-server-records-and-refuses). Ele não altera
o resultado registrado. O código de workflow pode lê-lo em uma espera
posterior.

Os timeouts são em segundos inteiros. Um prazo sobrevive a reinicializações
do worker e do Server, porque é uma linha de temporizador durável; consulte
[Temporizadores](./timers.md).

## Qual entrada vence {#which-input-wins}

O Server ordena as entradas pela posição no histórico, não pelo momento em
que um worker por acaso as avalia:

- Um sinal registrado antes do evento `TimerFired` da espera pode satisfazer
  a espera, mesmo que o worker o aplique depois que o temporizador disparou.
- Um sinal registrado depois de `TimerFired` não pode satisfazer essa espera.
- Quando várias entradas podem satisfazer o predicado, vence a primeira no
  histórico.

Essa ordenação exige Native Server 3.27.0 ou posterior com a autoria de
esperas ordenadas habilitada, e PHP SDK 3.29.0, Python SDK 2.23.1 ou Rust SDK
4.24.0 ou posterior. A autoria de esperas ordenadas começa desabilitada em um
Server auto-hospedado. Consulte
[Ordenação de condições com prazo](../polyglot/workflow-signals.md#timed-condition-order)
para o runbook de implantação e as regras de atualização.

## Espere 24 horas por uma aprovação {#wait-for-approval-for-24-hours}

Cada exemplo espera até 24 horas por um sinal `approve` e devolve um resultado
diferente quando o prazo passa primeiro.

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
`Timeout`, e deixe o handler de sinal alterar o estado que o predicado lê.
`AwaitCondition` devolve `false` quando o prazo vence. Um `Timeout` é em
segundos inteiros. Consulte [Sinais](../polyglot/go.md#signals) no guia do SDK
de Go.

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

`waitCondition()` devolve `false` quando o prazo vence. O timeout aceita
segundos, uma string de duração como `'24 hours'` ou um `DateInterval`.
Consulte [Durações](../polyglot/php.md#durations) no guia do SDK de PHP.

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

`ctx.wait_condition()` produz `False` quando o prazo vence. O timeout é em
segundos. Consulte
[Relógio das esperas por condição](../polyglot/python.md#condition-wait-clock)
no guia do SDK de Python.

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

`next_signal(...).timeout(...)` devolve `None` quando o prazo vence. Para um
predicado, `wait_condition!(ctx, "key", timeout: ..., predicate)` devolve
`ConditionWaitResult::TimedOut`. Consulte
[Prazos das esperas por condição](../polyglot/rust.md#condition-wait-deadlines)
no guia do SDK de Rust.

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

`ctx.waitForSignal()` com um `timeout` é resolvido como `null` quando o prazo
vence. `ctx.condition(key, predicate, { timeout })` é resolvido como `false`.
Os dois timeouts são em segundos inteiros. Consulte
[Temporizadores](../polyglot/typescript.md#timers) no guia do SDK de
TypeScript.

</TabItem>
</Tabs>

## Escolha uma espera {#choose-a-wait}

| Esperar por | Use |
| --- | --- |
| Um sinal nomeado | Em Go, `AwaitCondition` com um handler de sinal; em PHP, `waitCondition()` sobre `signals()`; em Python, `wait_condition()`; em Rust, `next_signal(...).timeout(...)`; em TypeScript, `waitForSignal(..., { timeout })` |
| Estado que vários sinais ou atualizações alteram | Uma espera por condição com timeout, em cada SDK; consulte [Esperas por condição](./condition-waits.md) |
| Um sinal, um temporizador, uma atividade ou um workflow filho, o que terminar primeiro | Seleção pela primeira conclusão; consulte o [Índice de capacidades](../capabilities.md) para os pares de cada SDK |

Dê a cada espera por condição uma chave estável, como `order-approved`. O
replay confere a chave com o histórico, de modo que uma implantação posterior
não pode reutilizar a mesma etapa para um predicado diferente. Mude a chave,
ou a revisão dela, quando o significado do predicado mudar; consulte
[Versionamento](./versioning.md).
