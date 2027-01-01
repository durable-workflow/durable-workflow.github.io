---
sidebar_position: 10
title: Concorrência
description: Execute atividades, workflows filhos e temporizadores em grupos paralelos, ou coloque dois deles para competir e continue com o primeiro que terminar, com as regras de grupo e de seleção do Durable Workflow Server e os SDKs de Go, PHP, Python, Rust e TypeScript.
tags:
  - concurrency
  - parallel
  - selection
keywords:
  - atividades em paralelo
  - fan-out e fan-in
  - seleção pela primeira conclusão
  - corrida durável
---

import Tabs from '@theme/Tabs';
import TabItem from '@theme/TabItem';

# Concorrência {#concurrency}

O código de workflow roda em uma única thread, mas as chamadas duráveis que
ele faz podem rodar ao mesmo tempo. Cada SDK tem dois combinadores para isso:

- um **grupo paralelo** inicia juntos várias atividades, workflows filhos,
  temporizadores ou esperas por condição e é retomado quando todos eles
  terminam, ou na primeira falha;
- uma **seleção** inicia dois deles juntos e é retomada com o primeiro que
  terminar, deixando o outro rodando até que o código de workflow o aguarde ou
  o cancele.

A concorrência comum da linguagem, como goroutines, `Promise.all` ou
`asyncio.gather` sobre chamadas duráveis, não é segura para replay: a ordem em
que as chamadas chegam ao histórico dependeria do tempo de execução. Use os
combinadores do SDK; o SDK de TypeScript recusa `Promise.all` sobre chamadas
duráveis.

## O que o Server registra {#what-the-server-records}

Um combinador envia todas as suas chamadas em uma única conclusão de tarefa de
workflow, como comandos comuns `schedule_activity`, `start_child_workflow`,
`start_timer` e `open_condition_wait`. Cada comando carrega os metadados do
grupo: `parallel_group_id`, `parallel_group_kind`,
`parallel_group_base_sequence`, `parallel_group_size` e
`parallel_group_index`, mais um `parallel_group_path` do grupo mais externo ao
mais interno quando há grupos aninhados. O Server registra os metadados nos
eventos de cada chamada, para que o histórico, o replay e o Waterline vejam
quais chamadas pertencem ao mesmo grupo.

Para um **grupo paralelo**, o Server:

- exige todos os membros de um grupo novo na mesma conclusão, e recusa a
  conclusão com `422 development_parallel_group_unqualified` quando os
  metadados de um grupo estão incompletos ou inconsistentes;
- admite membros de atividade, temporizador, workflow filho e condição,
  grupos mistos e grupos aninhados;
- acorda o workflow quando todos os membros terminaram, ou conforme a
  política de falha do grupo quando um membro falha:

| Política de falha | Quando um membro falha |
| --- | --- |
| Nenhuma política, ou `propagate` | O workflow acorda com a primeira falha registrada. Os outros membros continuam rodando. |
| `cancel_remaining` | O Server cancela os membros abertos e depois acorda o workflow com a primeira falha. Uma atividade ou um workflow filho com a política de cancelamento `abandon` continua rodando. Um membro cuja política de cancelamento é `wait_cancellation_completed` não pode participar de um grupo assim. |
| `settle` | O workflow acorda quando todos os membros têm um resultado, e recebe o resultado ou a falha de cada membro na ordem dos membros. |

Uma política explícita é registrada em `parallel_group_policy` e faz parte da
identidade do grupo, então o replay a mantém. O Server só a aceita de um
worker que registrou essa política (`parallel_group_policies`) e, caso
contrário, recusa a conclusão.

Para uma **seleção**, o Server:

- admite exatamente dois membros, dentre os pares que lista em
  `server_capabilities.selection_member_pairs` (consulte
  [abaixo](#selection-pairs)), e recusa qualquer outra forma com
  `422 development_selection_shape_unqualified`;
- registra `SelectionResolved` para o primeiro membro que terminar, com
  sucesso ou falha, enquanto detém o lock da execução. Resultados posteriores
  ou duplicados não podem substituí-lo, e o replay usa o vencedor registrado;
- deixa o membro perdedor rodando. O código de workflow pode aguardá-lo
  depois, ou cancelar um perdedor de atividade ou de temporizador, o que o
  Server registra como `SelectionOperationCancelled`.

Todo membro conta para os limites de atividades, filhos e temporizadores
pendentes da execução; consulte
[Limites estruturais](../constraints/structural-limits.md#pending-activities-children-and-timers).

## Execute chamadas em paralelo {#parallel-groups}

Cada exemplo pede ao mesmo tempo uma cotação de frete a duas transportadoras
e devolve a mais barata.

<Tabs groupId="sdk-language">
<TabItem value="go" label="Go" default>

```go
package shipping

import (
	dw "go.durable-workflow.com/sdk"
	"go.durable-workflow.com/sdk/workflow"
)

type QuoteInput struct {
	Carrier string
	OrderID string
}

var Quote = dw.Activity[QuoteInput, float64]("shipping.quote")

func cheapestQuote(ctx workflow.Context, orderID string) (float64, error) {
	quotes, err := workflow.Parallel(ctx,
		func(ctx workflow.Context) (float64, error) {
			return workflow.CallActivity(ctx, Quote, QuoteInput{Carrier: "ups", OrderID: orderID})
		},
		func(ctx workflow.Context) (float64, error) {
			return workflow.CallActivity(ctx, Quote, QuoteInput{Carrier: "dhl", OrderID: orderID})
		},
	)
	if err != nil {
		return 0, err
	}
	return min(quotes[0], quotes[1]), nil
}
```

Cada ramo faz uma chamada durável com o contexto do ramo: uma atividade, um
workflow filho, um temporizador, uma espera por condição ou um
`workflow.Parallel` aninhado. Esperas por condição só se agrupam entre si.
`workflow.All` faz o mesmo para futures já preparados. Consulte
[Grupos paralelos em Go](https://go.durable-workflow.com/sdk/workflow/#Parallel).

</TabItem>
<TabItem value="php" label="PHP">

```php
<?php

use DurableWorkflow\Attribute\Workflow;
use DurableWorkflow\Worker\WorkflowContext;

final class CheapestQuoteWorkflow
{
    #[Workflow('shipping.cheapest-quote')]
    public function run(WorkflowContext $context, string $orderId): float
    {
        [$ups, $dhl] = $context->all([
            fn () => $context->activity('shipping.quote', ['ups', $orderId]),
            fn () => $context->activity('shipping.quote', ['dhl', $orderId]),
        ]);

        return min($ups, $dhl);
    }
}
```

Dentro de `all()` (alias `parallel()`), a chamada `activity()`,
`childWorkflow()`, `sleep()` ou `waitCondition()` de cada closure é capturada
em vez de executada, e um `all()` aninhado mantém sua forma nos resultados.
Um grupo contém no máximo 1.000 chamadas.

</TabItem>
<TabItem value="python" label="Python">

```python
from durable_workflow import workflow


@workflow.defn(name="shipping.cheapest-quote")
class CheapestQuote:
    def run(self, ctx, order_id):
        ups, dhl = yield [
            ctx.schedule_activity("shipping.quote", ["ups", order_id]),
            ctx.schedule_activity("shipping.quote", ["dhl", order_id]),
        ]
        return min(ups, dhl)
```

Faça yield de uma lista de comandos para executá-los como um único grupo;
listas aninhadas viram grupos aninhados e devolvem resultados com a mesma
forma. Consulte [Fan-out em Python](https://python.durable-workflow.com/guides/workflows/#several-steps-at-once).

</TabItem>
<TabItem value="rust" label="Rust">

```rust
use durable_workflow::{json, ParallelOperation, ParallelResult, Value, Worker};

pub fn register(worker: &mut Worker) {
    worker.register_workflow("shipping.cheapest-quote", |ctx, input| async move {
        let order_id = input.get(0).cloned().unwrap_or_default();
        let quotes = ctx
            .parallel(vec![
                ParallelOperation::activity("shipping.quote", json!(["ups", order_id.clone()])),
                ParallelOperation::activity("shipping.quote", json!(["dhl", order_id])),
            ])
            .await?;
        let cheapest = quotes
            .iter()
            .filter_map(|quote| match quote {
                ParallelResult::Activity(price) => price.as_f64(),
                _ => None,
            })
            .fold(f64::INFINITY, f64::min);
        Ok(Value::from(cheapest))
    });
}
```

`ParallelOperation` também tem os construtores `child_workflow`, `timer`,
`condition` e `group`; `ctx.join()` é um alias. Uma falha devolve
`Error::ParallelFailed` com o caminho do membro que falhou e os irmãos que
foram concluídos. Consulte
[Grupos paralelos em Rust](https://rust.durable-workflow.com/durable_workflow/guide/parallel/index.html).

</TabItem>
<TabItem value="typescript" label="TypeScript">

```ts title="cheapest-quote.ts"
import { defineActivity, defineWorkflow } from '@durable-workflow/sdk/workflow';

const quote = defineActivity<[carrier: string, orderId: string], number>('shipping.quote');

export const cheapestQuote = defineWorkflow('shipping.cheapest-quote', async (ctx, orderId: string) => {
  const [ups, dhl] = await ctx.all([ctx.activity(quote, 'ups', orderId), (m) => m.activity(quote, 'dhl', orderId)]);
  return Math.min(ups, dhl);
});
```

Um membro é uma chamada durável feita no mesmo escopo, ou um ramo `(m) => ...`
que faz exatamente uma chamada durável por meio de `m`. Um ramo que faz uma
segunda chamada é recusado com `group_member_extra_call`. Consulte
[`ctx.all()`](https://typescript.durable-workflow.com/api/sdk/workflow/WorkflowContext/#all).

</TabItem>
</Tabs>

### Escolha uma política de falha {#failure-policy}

| SDK | `cancel_remaining` | `settle` | Configuração do worker |
| --- | --- | --- | --- |
| Go | `workflow.ParallelWithOptions(ctx, workflow.ParallelOptions{FailurePolicy: workflow.ParallelCancelRemaining}, branches...)` | `workflow.ParallelSettled(ctx, branches...)`, que devolve um `workflow.ParallelOutcome` por membro | Nenhuma. O worker registra cada política que o Server anuncia. |
| PHP | `$context->all($calls, failurePolicy: 'cancel_remaining')` | `$context->all($calls, failurePolicy: 'settle')`, que devolve um `ParallelOutcome` por membro | Nenhuma. O worker registra as três políticas. |
| Python | `ctx.parallel(calls, on_failure="cancel_remaining")` | `ctx.parallel(calls, on_failure="settle")`, que devolve um `ParallelOutcome` por membro | Nenhuma. O worker registra as três políticas. |
| Rust | `ctx.parallel_cancel_remaining(calls)` | `ctx.parallel_settled(calls)` | `.parallel_group_policies([...])` no worker |
| TypeScript | `ctx.all(members, { onFailure: 'cancel_remaining' })` | `ctx.allSettled(members)`, que devolve valores `PromiseSettledResult` | Nenhuma. O worker registra as três políticas. |

`workflow.AllWithOptions` e `workflow.AllSettled` de Go aceitam as mesmas
políticas para futures preparados. Um grupo de Go sem política, ou com
`workflow.ParallelPropagate`, devolve a primeira falha e deixa os outros
membros rodando. Consulte
[Políticas de falha em Go](https://go.durable-workflow.com/sdk/workflow/#ParallelFailurePolicy).

## Espere pelo primeiro que terminar {#selection}

Cada exemplo despacha um pedido, mas desiste depois de uma hora: a atividade de
envio compete com um temporizador. Se o temporizador vencer, o workflow
cancela a atividade.

<Tabs groupId="sdk-language">
<TabItem value="go" label="Go" default>

```go
package shipping

import (
	"time"

	dw "go.durable-workflow.com/sdk"
	"go.durable-workflow.com/sdk/workflow"
)

var Ship = dw.Activity[string, string]("shipping.ship")

func shipWithDeadline(ctx workflow.Context, orderID string) (string, error) {
	shipment, err := workflow.PrepareActivity(Ship, orderID)
	if err != nil {
		return "", err
	}
	deadline := workflow.PrepareTimer(time.Hour)
	selection, err := workflow.Select(ctx, shipment, deadline)
	if err != nil {
		return "", err
	}
	if selection.Index() == 1 {
		if err := selection.CancelLosers(); err != nil {
			return "", err
		}
		return "timed out", nil
	}
	return shipment.Get(ctx)
}
```

`Index()` é a posição do vencedor. Leia o resultado do vencedor com o próprio
`Get` dele. `CancelLosers()` cancela uma atividade ou um temporizador
perdedor. Consulte [Seleção em Go](../polyglot/go.md#selection).

</TabItem>
<TabItem value="php" label="PHP">

```php
<?php

use DurableWorkflow\Attribute\Workflow;
use DurableWorkflow\Worker\WorkflowContext;

final class ShipWithDeadlineWorkflow
{
    #[Workflow('shipping.ship-with-deadline')]
    public function run(WorkflowContext $context, string $orderId): string
    {
        $selected = $context->select([
            'shipped' => fn () => $context->activity('shipping.ship', [$orderId]),
            'deadline' => fn () => $context->sleep(3600),
        ]);

        if ($selected->key === 'deadline') {
            $selected->handles['shipped']->cancel();

            return 'timed out';
        }

        return $selected->result();
    }
}
```

`select()` devolve um `SelectionResult` com a chave do vencedor, seu
resultado ou sua falha, e um handle por membro. Chame `await()` no handle de
um perdedor para esperar por ele, ou `cancel()` para cancelá-lo.

</TabItem>
<TabItem value="python" label="Python">

```python
from durable_workflow import workflow


@workflow.defn(name="shipping.ship-with-deadline")
class ShipWithDeadline:
    def run(self, ctx, order_id):
        selected = yield ctx.select({
            "shipped": ctx.schedule_activity("shipping.ship", [order_id]),
            "deadline": ctx.start_timer(3600),
        })
        if selected.key == "deadline":
            yield selected.handles["shipped"].cancel()
            return "timed out"
        return selected.result()
```

`yield handle.await_result()` espera por um perdedor, e `yield handle.cancel()`
o cancela.

</TabItem>
<TabItem value="rust" label="Rust">

```rust
use durable_workflow::{json, ParallelOperation, ParallelResult, SelectionKey, Value, Worker};
use std::time::Duration;

pub fn register(worker: &mut Worker) {
    worker.register_workflow("shipping.ship-with-deadline", |ctx, input| async move {
        let order_id = input.get(0).cloned().unwrap_or_default();
        let selected = ctx
            .select_keyed(vec![
                ("shipped", ParallelOperation::activity("shipping.ship", json!([order_id]))),
                ("deadline", ParallelOperation::timer(Duration::from_secs(3600))),
            ])
            .await?;
        if selected.key == SelectionKey::Name("deadline".to_string()) {
            if let Some(shipment) = selected.handle(&SelectionKey::Name("shipped".to_string())) {
                shipment.cancel().await?;
            }
            return Ok(json!("timed out"));
        }
        match selected.into_result()? {
            ParallelResult::Activity(tracking) => Ok(tracking),
            _ => Ok(Value::Null),
        }
    });
}
```

`handle.await_result()` espera por um perdedor, e `handle.cancel()` o cancela.
Consulte [Seleção em Rust](https://rust.durable-workflow.com/durable_workflow/guide/parallel/index.html#the-first-of-two).

</TabItem>
<TabItem value="typescript" label="TypeScript">

```ts title="ship-with-deadline.ts"
import { defineActivity, defineWorkflow } from '@durable-workflow/sdk/workflow';

const ship = defineActivity<[orderId: string], string>('shipping.ship');

export const shipWithDeadline = defineWorkflow('shipping.ship-with-deadline', async (ctx, orderId: string) => {
  const selection = await ctx.race({ shipped: ctx.activity(ship, orderId), deadline: ctx.sleep(3_600) });
  if (selection.key === 'deadline') {
    await selection.cancelLosers();
    return 'timed out';
  }
  return String(selection.value);
});
```

`ctx.race()` se resolve com o primeiro membro que terminar. `ctx.any()` se
resolve com o primeiro que tiver sucesso, aguardando o outro membro quando o
vencedor registrado falhou. Ambos verificam o par na lista do Server antes de
enviar qualquer coisa.

</TabItem>
</Tabs>

### Pares que o Server aceita {#selection-pairs}

O Server aceita nove pares, em qualquer ordem. Um grupo de filhos é um grupo
paralelo de workflows filhos usado como um único membro.

| Par | Go | PHP e Python | Rust | TypeScript |
| --- | --- | --- | --- | --- |
| Atividade e temporizador | Sim | Sim | Sim | Sim |
| Filho e sinal | Sim | Não disponível | Sim | Sim |
| Filho e condição | Sim | Sim | Sim | Sim |
| Grupo de filhos e sinal | Sim | Não disponível | Sim | Não disponível |
| Grupo de filhos e condição | Sim | Sim | Sim | Não disponível |
| Dois sinais com nomes diferentes | Sim | Não disponível | Sim | Sim |
| Filho e temporizador | Sim | Sim | Sim | Sim |
| Grupo de filhos e temporizador | Sim | Sim | Sim | Não disponível |
| Temporizador e condição | Sim | Sim | Sim | Sim |

Os SDKs de PHP e Python não têm membro de espera por sinal; em vez disso,
espere por uma condição sobre o estado do sinal. Os membros em TypeScript são
chamadas duráveis únicas, então ele não pode usar um grupo de filhos. Go e
TypeScript recusam um par não listado antes que qualquer coisa comece. PHP,
Python e Rust deixam a verificação para o Server, que recusa a conclusão.

Um filho, grupo de filhos ou espera por sinal perdedor continua rodando: o
filho segundo sua política de encerramento do pai, e a espera por sinal até
que uma espera posterior pelo mesmo sinal receba o próximo sinal.

**Só uma atividade ou um temporizador perdedor pode ser cancelado separadamente.** Para um filho,
um grupo de filhos ou uma espera por sinal, a chamada de cancelamento dos
exemplos falha e nada é enviado. Em Python e TypeScript, isso faz
a tarefa de workflow falhar, mesmo que o workflow capture o erro, e a execução espera código corrigido. Em um handler de atualização, só essa atualização falha. Para parar um
filho ou um grupo de filhos em PHP, Python, Rust e TypeScript, execute a disputa em um
[escopo](./cancel-and-terminate.md#cancellation-scopes) e cancele o escopo. Em Python e Rust, espere depois o handle do perdedor.

Para uma aprovação com prazo você não precisa de uma disputa. Dê à condição um
[limite de tempo](./condition-waits.md#wait-with-a-time-limit).

### Perdedores quando a execução é encerrada {#selection-losers-at-close}

Quando o código de workflow é concluído, falha ou continua como novo enquanto
uma atividade ou um temporizador perdedor ainda está aberto, o Server o
cancela na mesma transação, antes do evento terminal: a atividade com
`ActivityCancelled` e `cancellation_reason: run_closed`, o temporizador com
`TimerCancelled`. Nada é acrescentado depois do evento terminal, um resultado
atrasado da atividade cancelada é recusado, e o replay ignora esses
cancelamentos porque o workflow nunca os viu. Se o workflow precisar do efeito
de um perdedor, aguarde o perdedor antes que o workflow retorne.

Uma atividade agendada com a política de cancelamento `abandon` só continua
rodando quando a execução é encerrada após uma solicitação de cancelamento;
em qualquer outro encerramento, o Server também a cancela. Os workflows filhos abertos seguem sua
[política de encerramento do pai](./child-workflows.md#parent-close-policy).

## Limite uma ramificação ampla {#bounded-fan-out}

Nenhum SDK tem um helper que limite quantas chamadas de um grupo rodam ao
mesmo tempo. Para processar muitos itens, inicie um grupo de algumas centenas
de chamadas, espere por ele e então inicie o próximo grupo, ou mova cada lote
para um [workflow filho](./child-workflows.md#fan-out-cost). Mantenha cada
grupo dentro dos limites de atividades, filhos e temporizadores pendentes, e
use [Continue As New](./continue-as-new.md) quando o histórico ficar longo.
