---
sidebar_position: 6
title: Esperas por condição
description: Espere até que um predicado sobre o estado do workflow seja verdadeiro, com um timeout durável opcional, nos SDKs de Go, PHP, Python, Rust e TypeScript, e veja como o Durable Workflow Server registra a espera.
tags:
  - waits
  - signals
  - timers
keywords:
  - espera por condição
  - aguardar condição
  - timeout de espera por condição
---

import Tabs from '@theme/Tabs';
import TabItem from '@theme/TabItem';

# Esperas por condição {#condition-waits}

Uma espera por condição pausa um workflow até que um predicado sobre o seu
próprio estado seja verdadeiro. Handlers de sinal e de atualização alteram
esse estado, e o workflow segue adiante assim que o predicado se torna
verdadeiro ou um timeout opcional se esgota. Use-a quando o progresso
depender do estado do workflow, e não de uma mensagem específica. Para
esperar o próximo sinal de um nome, consulte [Sinais](./signals.md).

## O que o Server registra {#what-the-server-records}

O Server nunca executa o predicado. O worker o avalia em cada tarefa de
workflow, e o Server registra a espera para que ela sobreviva a
reinicializações de workers:

- Quando o predicado é falso, o worker devolve um comando
  `open_condition_wait`. Ele carrega uma `condition_key` e um fingerprint do
  predicado, cada um com no máximo 191 caracteres, e um `timeout_seconds`
  opcional. O Server registra `ConditionWaitOpened`.
- Um timeout precisa ser um número inteiro e não negativo de segundos; caso
  contrário, o Server recusa a conclusão inteira. Com um timeout, o Server
  também agenda um temporizador de timeout da condição. Zero dispara
  imediatamente, e sem timeout a espera não tem prazo.
- Um sinal ou uma atualização que a execução aplica resolve a espera aberta,
  cancela o temporizador dela e dá à execução uma nova tarefa de workflow, na
  qual o worker avalia o predicado de novo. Quando o temporizador dispara
  primeiro, a espera se resolve como esgotada e o workflow continua com
  `false`.
- Quando o predicado continua falso depois de um despertar, o worker abre a
  espera de novo sob o mesmo ID de ocorrência, apenas com o tempo que resta
  até o primeiro prazo, de modo que sinais não relacionados nunca o
  prorrogam. Uma abertura repetida de uma ocorrência que ainda está aberta
  não registra nada de novo.

No replay, o worker associa cada espera pela sua chave e pelo seu
fingerprint. Mude o fingerprint sempre que o significado do predicado mudar,
para que o replay de uma execução mais antiga recuse o novo predicado em vez
de seguir outro caminho.

## Espere por uma condição {#wait-for-a-condition}

Cada exemplo espera até uma hora por um sinal `orders.approve` e depois
devolve se o pedido foi aprovado.

<Tabs groupId="sdk-language">
<TabItem value="go" label="Go" default>

```go
package approvals

import (
	"time"

	dw "go.durable-workflow.com/sdk"
	"go.durable-workflow.com/sdk/worker"
	"go.durable-workflow.com/sdk/workflow"
)

type Order struct {
	ID string
}

type Approval struct {
	By string
}

var (
	AwaitApproval = dw.Workflow[Order, string]("orders.await-approval")
	Approve       = dw.Signal[Approval]("orders.approve")
)

type approvalKey struct{}

func awaitApproval(ctx workflow.Context, order Order) (string, error) {
	approvedBy := ""
	ctx = workflow.WithValue(ctx, approvalKey{}, &approvedBy)
	approved, err := workflow.AwaitCondition(ctx, workflow.ConditionOptions{
		Key: "orders.approved", Revision: "r1", Timeout: time.Hour,
	}, func() bool { return approvedBy != "" })
	if err != nil {
		return "", err
	}
	if !approved {
		return order.ID + " timed out", nil
	}
	return order.ID + " approved by " + approvedBy, nil
}

func applyApproval(ctx workflow.Context, input Approval) error {
	*ctx.Value(approvalKey{}).(*string) = input.By
	return nil
}

func Register(registry *worker.Registry) error {
	if err := worker.RegisterWorkflow(registry, AwaitApproval, awaitApproval); err != nil {
		return err
	}
	return worker.RegisterSignal(registry, AwaitApproval, Approve, applyApproval)
}
```

`ConditionOptions` precisa de uma `Key` e de uma `Revision`; mude a revisão
quando o significado do predicado mudar. O timeout é um número inteiro de
segundos.

</TabItem>
<TabItem value="php" label="PHP">

```php
<?php

use DurableWorkflow\Attribute\Signal;
use DurableWorkflow\Attribute\Workflow;
use DurableWorkflow\Worker\WorkflowContext;

final class AwaitApprovalWorkflow
{
    #[Workflow('orders.await-approval')]
    public function run(WorkflowContext $context, string $orderId): string
    {
        $approved = $context->waitCondition(
            static fn (): bool => $context->signals('orders.approve') !== [],
            key: 'orders.approved',
            timeout: '1 hour',
        );

        return $approved ? "{$orderId} approved" : "{$orderId} timed out";
    }

    #[Signal('orders.approve')]
    public function approve(): void
    {
        // Declares the signal; run() reads the recorded signals.
    }
}
```

O SDK gera o fingerprint a partir do código-fonte do predicado, então editar
a closure muda o fingerprint.

</TabItem>
<TabItem value="python" label="Python">

```python
from durable_workflow import workflow


@workflow.defn(name="orders.await-approval")
class AwaitApproval:
    def __init__(self) -> None:
        self.approved_by = None

    @workflow.signal("orders.approve")
    def approve(self, by: str) -> None:
        self.approved_by = by

    def run(self, ctx, order_id):
        approved = yield ctx.wait_condition(
            lambda: self.approved_by is not None,
            key="orders.approved",
            timeout=3600,
        )
        if not approved:
            return f"{order_id} timed out"
        return f"{order_id} approved by {self.approved_by}"
```

O SDK gera o fingerprint a partir do módulo, do nome qualificado e do
código-fonte do predicado, então editar a lambda muda o fingerprint.

</TabItem>
<TabItem value="rust" label="Rust">

```rust
use durable_workflow::{json, wait_condition, ConditionWaitResult, Worker};
use std::time::Duration;

pub fn register(worker: &mut Worker) -> durable_workflow::Result<()> {
    worker.register_workflow("orders.await-approval", |ctx, _input| async move {
        let signals = ctx.clone();
        let outcome = wait_condition!(
            ctx,
            "orders.approved",
            timeout: Duration::from_secs(3600),
            move || Ok(!signals.signals("orders.approve")?.is_empty()),
        )
        .await?;
        Ok(json!(match outcome {
            ConditionWaitResult::Satisfied => "approved",
            ConditionWaitResult::TimedOut => "timed out",
        }))
    });
    worker.declare_workflow_signals("orders.await-approval", &["orders.approve"])
}
```

`wait_condition!` gera o fingerprint a partir do caminho de módulo do local da
chamada e dos tokens do predicado. Para manter a identidade estável quando o
módulo mudar de lugar, passe `ConditionWaitOptions::new(key, identity)` para
`ctx.wait_condition()` e mude a identidade quando o predicado mudar.

</TabItem>
<TabItem value="typescript" label="TypeScript">

```ts title="await-approval.ts"
import { defineSignal, defineWorkflow } from '@durable-workflow/sdk/workflow';

export const approve = defineSignal<[by: string]>('orders.approve');

export const awaitApproval = defineWorkflow(
  'orders.await-approval',
  async (ctx, orderId: string) => {
    let approvedBy: string | null = null;
    ctx.setSignalHandler(approve, (by) => {
      approvedBy = by;
    });
    const approved = await ctx.condition('orders.approved', () => approvedBy !== null, { timeout: 3600 });
    return approved ? `${orderId} approved by ${approvedBy}` : `${orderId} timed out`;
  },
  { signals: [approve] },
);
```

A chave identifica a espera, nunca o código-fonte do predicado. Passe uma
nova opção `revision` quando o significado do predicado mudar.

</TabItem>
</Tabs>

## Regras para predicados {#predicate-rules}

- Leia apenas estado do workflow que veio de entradas duráveis: argumentos,
  sinais, atualizações e os resultados de atividades e workflows filhos.
- Não chame atividades, temporizadores nem outras operações duráveis a partir
  de um predicado, e não leia nele o relógio, valores aleatórios ou estado
  externo.
- Dê a cada espera lógica a sua própria chave estável. Duas esperas podem
  compartilhar uma chave, mas uma chave distinta deixa o histórico e o
  Waterline mais fáceis de ler.
- Chame esperas por condição apenas a partir do código de workflow, nunca a
  partir de atividades.

Se uma espera tem prazo, mantenha um worker em execução: sem isso, o prazo pode
vencer a disputa mesmo que o sinal ou a atualização chegue a tempo. Consulte
[Sinal + temporizador](./signal+timer.md).

Uma espera por condição com timeout é a forma com prazo de uma espera por
sinal; consulte [Sinal + temporizador](./signal+timer.md). Para evoluir um
predicado ao longo de um deploy, consulte [Versionamento](./versioning.md).
