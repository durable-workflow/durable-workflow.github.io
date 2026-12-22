---
sidebar_position: 2
title: Atividades
description: Defina atividades para efeitos colaterais, chame-as a partir do código de workflow com retentativas, timeouts e roteamento por fila de tarefas, e use sua identidade durável para idempotência.
tags:
  - authoring
  - activities
  - retries
keywords:
  - atividade de durable workflow
  - opções de atividade
  - ID de execução de atividade
---

import Tabs from '@theme/Tabs';
import TabItem from '@theme/TabItem';

# Atividades {#activities}

Uma atividade é uma unidade de trabalho com efeitos colaterais, como uma
requisição a uma API, uma escrita em banco de dados ou um e-mail. As
atividades rodam nos seus workers, como os workflows, mas não passam por
replay. O Server as agenda, faz as retentativas, impõe seus prazos e
registra seu resultado no histórico do workflow.

:::note Contrato de execução durável
Uma atividade comum é uma tarefa em uma fila de tarefas que qualquer worker
que registre seu tipo pode reivindicar. [Atividades locais](/docs/features/local-activities)
executam uma atividade curta dentro do worker de workflow durante a tarefa de
workflow e ainda registram histórico de atividade. [Sessões de worker](/docs/features/worker-sessions)
mantêm várias chamadas de atividade em um único worker. A [execução sticky](/docs/features/sticky-execution)
é uma otimização de replay, não um contrato de corretude. Consulte o
[modelo de execução de atividades](/docs/features/activity-execution-model)
para os contratos exatos.
:::

## O que o Server registra {#what-the-server-records}

Quando o código de workflow chama uma atividade, o worker devolve um comando
`schedule_activity`. O Server então:

- registra um evento `ActivityScheduled` e cria uma **execução de atividade**
  com um `activity_execution_id` estável;
- coloca uma tarefa de atividade na `queue` do comando, ou na fila de tarefas
  do workflow quando a chamada não indica nenhuma;
- cria uma **tentativa**, com seu próprio `activity_attempt_id`, cada vez que
  um worker reivindica a tarefa, e concede o lease da tentativa a esse
  worker;
- registra a política de retentativa e os timeouts junto com o comando, faz
  a retentativa de uma tentativa que falhou segundo essa política registrada
  e falha uma tentativa cujo prazo expira;
- registra `ActivityCompleted` ou `ActivityFailed` uma única vez e acorda o
  workflow com uma nova tarefa de workflow.

No Native Server 3.35.0 e posteriores, uma atividade que não define nenhum
dos timeouts start-to-close, schedule-to-close e de heartbeat recebe um
[prazo padrão de uma hora](../polyglot/activity-options.md#default-remote-activity-deadline).
O Server recusa uma conclusão atrasada de uma tentativa já encerrada, por
exemplo porque seu lease expirou.

## Defina e chame uma atividade {#define-and-call}

Cada exemplo define `orders.charge` e a chama a partir de um workflow na fila
`payments`, com cinco tentativas, intervalos de retentativa de 1, 2, 4 e 8
segundos e um limite de 30 segundos para cada tentativa.

<Tabs groupId="sdk-language">
<TabItem value="go" label="Go" default>

```go
package orders

import (
	"context"
	"time"

	dw "go.durable-workflow.com/sdk"
	"go.durable-workflow.com/sdk/worker"
	"go.durable-workflow.com/sdk/workflow"
)

type ChargeInput struct {
	OrderID string
	Amount  int64
}

var Charge = dw.Activity[ChargeInput, string]("orders.charge")

func charge(ctx context.Context, input ChargeInput) (string, error) {
	worker.ActivityLogger(ctx).Info("charging", "order", input.OrderID)
	return "receipt-" + input.OrderID, nil
}

func chargeOrder(ctx workflow.Context, input ChargeInput) (string, error) {
	return workflow.CallActivityWithOptions(ctx, Charge, input, workflow.ActivityOptions{
		TaskQueue:           "payments",
		StartToCloseTimeout: 30 * time.Second,
		RetryPolicy: &workflow.ActivityRetryPolicy{
			MaxAttempts: 5,
			Backoff:     []time.Duration{1 * time.Second, 2 * time.Second, 4 * time.Second, 8 * time.Second},
		},
	})
}
```

Registre a função com `worker.RegisterActivity(&registry, Charge, charge)`.
Consulte [Atividades](../polyglot/go.md#activities) no guia do SDK de Go.

</TabItem>
<TabItem value="php" label="PHP">

```php
<?php

use DurableWorkflow\Attribute\Activity;
use DurableWorkflow\Attribute\Workflow;
use DurableWorkflow\Worker\ActivityContext;
use DurableWorkflow\Worker\WorkflowContext;

final class PaymentActivities
{
    #[Activity('orders.charge')]
    public function charge(ActivityContext $context, string $orderId, int $amount): string
    {
        return "receipt-{$orderId}";
    }
}

final class ChargeOrderWorkflow
{
    #[Workflow('orders.charge-order')]
    public function run(WorkflowContext $context, string $orderId, int $amount): string
    {
        return $context->activity('orders.charge', [$orderId, $amount], [
            'queue' => 'payments',
            'start_to_close_timeout' => 30,
            'retry_policy' => [
                'max_attempts' => 5,
                'backoff_seconds' => [1, 2, 4, 8],
            ],
        ]);
    }
}
```

Consulte [Contexto de retentativa da atividade e execução proprietária](../polyglot/php.md#activity-retry-context)
no guia do SDK de PHP.

</TabItem>
<TabItem value="python" label="Python">

```python
from durable_workflow import ActivityRetryPolicy, activity, workflow


@activity.defn(name="orders.charge")
async def charge(order_id: str, amount: int) -> str:
    return f"receipt-{order_id}"


@workflow.defn(name="orders.charge-order")
class ChargeOrderWorkflow:
    def run(self, ctx, order_id, amount):
        return (yield ctx.schedule_activity(
            "orders.charge",
            [order_id, amount],
            queue="payments",
            start_to_close_timeout=30,
            retry_policy=ActivityRetryPolicy(max_attempts=5, backoff_seconds=[1, 2, 4, 8]),
        ))
```

Consulte [Definindo atividades](../polyglot/python.md#defining-activities) no
guia do SDK de Python.

</TabItem>
<TabItem value="rust" label="Rust">

```rust
use std::time::Duration;

use durable_workflow::{ActivityOptions, ActivityRetryPolicy, Worker};

pub fn register(worker: &mut Worker) {
    worker.register_typed_activity_args(
        "orders.charge",
        |_ctx, (order_id, _amount): (String, u64)| async move {
            Ok(format!("receipt-{order_id}"))
        },
    );

    worker.register_workflow("orders.charge-order", |ctx, input| async move {
        ctx.activity_with_options(
            "orders.charge",
            ActivityOptions::new()
                .task_queue("payments")
                .start_to_close_timeout(Duration::from_secs(30))
                .retry_policy(
                    ActivityRetryPolicy::new(5).backoff_intervals([1, 2, 4, 8].map(Duration::from_secs)),
                ),
            input,
        )
        .await
    });
}
```

Consulte [Argumentos posicionais de atividade](../polyglot/rust.md#positional-activity-arguments)
e [Backoff de retentativa de atividade](../polyglot/rust.md#activity-retry-backoff) no
guia do SDK de Rust.

</TabItem>
<TabItem value="typescript" label="TypeScript">

```ts title="charge.ts"
import { implementActivity } from '@durable-workflow/sdk/worker';
import { defineActivity, defineWorkflow, withActivityOptions } from '@durable-workflow/sdk/workflow';

export const charge = defineActivity<[orderId: string, amount: number], string>('orders.charge');

export const chargeActivity = implementActivity(charge, async (_ctx, orderId, _amount) => `receipt-${orderId}`);

export const chargeOrder = defineWorkflow('orders.charge-order', async (ctx, orderId: string, amount: number) => {
  return ctx.activity(
    withActivityOptions(charge, {
      taskQueue: 'payments',
      startToCloseTimeout: 30,
      retryPolicy: { maxAttempts: 5, backoffSeconds: [1, 2, 4, 8] },
    }),
    orderId,
    amount,
  );
});
```

As opções também podem ser definidas uma única vez na referência com
`defineActivity(name, options)`. Consulte [Atividades](../polyglot/typescript.md#activities)
no guia do SDK de TypeScript.

</TabItem>
</Tabs>

[Opções de atividade entre SDKs](../polyglot/activity-options.md) mapeia cada
opção, sua unidade e o campo do Server que ela define.

## Idempotência e identidade durável {#idempotency-and-durable-identity}

A mesma atividade lógica pode rodar mais de uma vez. Quando uma tentativa
falha, atinge o timeout ou perde seu worker, o Server inicia outra se a
[política de retentativa](../polyglot/activity-options.md#default-attempts)
permitir. Sem uma política há uma única tentativa, mas mesmo essa pode fazer seu
trabalho e se perder antes de reportar o resultado. Por isso, o efeito precisa
ser seguro para repetir. Cada tentativa carrega a identidade que o Server
atribuiu:

- O **ID de execução da atividade** nomeia uma atividade lógica ao longo de
  todas as suas retentativas. Use-o como chave de idempotência para um
  sistema remoto.
- O **ID da tentativa** nomeia uma única tentativa. Use-o apenas quando o
  sistema remoto precisar distinguir as tentativas.
- O **número da tentativa** conta as tentativas, começando em 1.

| SDK | ID de execução | ID e número da tentativa | Workflow e execução proprietários |
| --- | --- | --- | --- |
| Go | `worker.ActivityInfoFromContext(ctx)` `.ExecutionID` | `.AttemptID`, `.AttemptNumber` | `.WorkflowID`, `.RunID` |
| PHP | `$context->activityExecutionId` | `$context->activityAttemptId`, `$context->attemptNumber` | `$context->workflowId`, `$context->runId` |
| Python | `activity.context().info.activity_execution_id` | `.activity_attempt_id`, `.attempt_number` | `.workflow_id`, `.run_id` |
| Rust | `ctx.activity_execution_id()` | `ctx.activity_attempt_id`, `ctx.attempt_number` | `ctx.workflow_id()`, `ctx.run_id()` |
| TypeScript | `ctx.info.activityExecutionId` | `ctx.info.activityAttemptId`, `ctx.info.attemptNumber` | `ctx.info.workflowId`, `ctx.info.runId` |

Um worker pode concluir o trabalho remoto, perder seu lease e reportar com
atraso. O Server então recusa o relato atrasado porque essa tentativa já
está encerrada, mas o efeito remoto pode ter acontecido mesmo assim.
Consulte [Garantias de execução e idempotência](/docs/constraints/execution-guarantees),
[Heartbeats](/docs/features/heartbeats) e
[Falhas e recuperação](/docs/failures-and-recovery).

## Atividades locais e efeitos colaterais {#local-activities-and-side-effects}

Uma [atividade local](/docs/features/local-activities) executa uma atividade
curta e idempotente dentro do worker de workflow durante a tarefa de
workflow. Ela ainda registra histórico de atividade, retentativas e
timeouts, mas não usa fila de tarefas nem timeout schedule-to-start, porque
nenhuma tarefa de atividade é criada.

Para registrar um valor seguro para replay sem executar uma atividade, como
um ID aleatório, use um [efeito colateral](/docs/features/side-effects).
