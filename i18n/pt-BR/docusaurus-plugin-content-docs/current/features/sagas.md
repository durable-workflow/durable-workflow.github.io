---
sidebar_position: 11
title: Sagas
description: Desfaça etapas concluídas quando uma etapa posterior falha, com a compensação de saga nos SDKs de Go, PHP, Python, Rust e TypeScript, e o que o Durable Workflow Server registra para isso.
tags:
  - sagas
  - compensation
  - workflows
keywords:
  - padrão saga
  - compensação
  - transações de compensação
  - rollback
---

import Tabs from '@theme/Tabs';
import TabItem from '@theme/TabItem';

# Sagas {#sagas}

Uma saga é uma transação de negócio composta de várias etapas, cada uma delas
uma atividade separada com seu próprio efeito em outro sistema. Em vez de uma
única transação de banco de dados, cada etapa concluída registra uma
compensação: uma atividade que a desfaz. Quando uma etapa posterior falha, o
workflow executa as compensações das etapas concluídas em ordem inversa.

A reserva de uma viagem é o exemplo de sempre: reservar um voo, reservar um
hotel, cobrar o cartão. Se a cobrança falhar, cancele o hotel e depois o voo.

## O que o Server registra {#what-the-server-records}

O Server não tem comando nem evento de saga. Uma saga é código de workflow
comum:

- cada etapa de avanço e cada compensação é uma atividade, registrada com
  seus próprios eventos `ActivityScheduled`, `ActivityCompleted` ou
  `ActivityFailed` e repetida segundo sua própria política de retentativa;
- a lista de compensações registradas fica na memória do workflow. O replay a
  reconstrói a partir do código de workflow e dos resultados de atividade
  registrados, e reutiliza os resultados das compensações que já rodaram;
- se o workflow tiver sucesso, nenhuma compensação roda e nenhuma é
  registrada.

A compensação só roda enquanto o código de workflow roda. A forma como a
execução para decide se ela tem essa chance:

| Como a execução para | Compensação |
| --- | --- |
| Uma atividade ou um workflow filho falha | O código de workflow captura a falha e compensa. |
| Uma solicitação de cancelamento | O código de workflow recebe a solicitação na sua próxima chamada durável e pode compensar antes do prazo de limpeza. Atividades são comandos de limpeza, então o Server as aceita; ele recusa novos workflows filhos. Consulte [Cancelar e terminar](./cancel-and-terminate.md#request-cancellation). |
| Um cancelamento ou término imediato | A execução é encerrada imediatamente. O código de workflow não roda, então nada é compensado. |
| Um timeout da execução completa ou de cada execução do workflow | A execução é encerrada imediatamente, a menos que tenha sido iniciada com uma [reserva para limpeza acionada pelo prazo](./timeouts.md#timeout-cleanup). |

## Helpers de saga por SDK {#saga-helpers}

| SDK | Helper | Ordem e falhas |
| --- | --- | --- |
| Go | `workflow.NewSaga(workflow.SagaOptions{})`, `saga.AddCompensation(name, fn)`, `saga.Compensate(ctx, err)` | Ordem inversa, uma de cada vez. Para na primeira falha de compensação e devolve um `*workflow.SagaCompensationError`; `SagaOptions{ContinueOnError: true}` executa as demais e informa todas as falhas. |
| PHP | `$context->saga()`, `$saga->addCompensation($activity, $args, $options)`, `$saga->run($forward)` ou `$saga->compensate($failure)` | Ordem inversa, uma de cada vez, dentro de uma proteção contra cancelamento. Para na primeira falha de compensação com `SagaCompensationFailed`. |
| Python | `ctx.saga()`, `saga.add_compensation(activity, args, ...)`, `yield from saga.run(forward)` ou `yield from saga.compensate(failure)` | Ordem inversa, uma de cada vez, dentro de uma proteção contra cancelamento. Para na primeira falha de compensação com `SagaCompensationFailed`. |
| Rust | `ctx.saga()`, `saga.add_compensation(activity, args)`, `saga.finish(outcome)` ou `saga.compensate(error)` | Ordem inversa, uma de cada vez, dentro de uma proteção contra cancelamento. Para na primeira falha de compensação com `Error::SagaCompensationFailed`. |
| TypeScript | `ctx.saga()`, `saga.addCompensation(activity, ...args)` ou `saga.addCompensation(name, fn)`, `saga.run(forward)` ou `saga.compensate(failure)` | Ordem inversa, uma de cada vez, dentro de uma proteção contra cancelamento. Para na primeira falha de compensação com `SagaCompensationFailed`. |

Os helpers de PHP, Python e Rust recebem uma compensação como um tipo de
atividade com seus argumentos e opções. O helper de Go recebe uma função,
então uma compensação pode ser qualquer código de workflow, como uma chamada
de atividade ou um workflow filho. O helper de TypeScript recebe uma
referência de atividade com seus argumentos ou uma função nomeada. Todo tipo
de falha que os helpers lançam
guarda tanto a falha que iniciou a compensação quanto a falha da própria
compensação, com a ordem de registro da compensação. Nenhum helper executa
compensações em paralelo.

## Compense uma reserva que falhou {#compensate-a-failed-booking}

Cada exemplo reserva um voo e um hotel e cobra o cartão. Uma compensação é
registrada depois que sua etapa de avanço tem sucesso, então uma cobrança que
falha cancela o hotel e depois o voo, e o workflow então falha com a falha da
cobrança.

<Tabs groupId="sdk-language">
<TabItem value="go" label="Go" default>

```go
package trips

import (
	dw "go.durable-workflow.com/sdk"
	"go.durable-workflow.com/sdk/workflow"
)

type Trip struct {
	ID string
}

var (
	ReserveFlight = dw.Activity[Trip, string]("trip.reserve-flight")
	CancelFlight  = dw.Activity[string, string]("trip.cancel-flight")
	ReserveHotel  = dw.Activity[Trip, string]("trip.reserve-hotel")
	CancelHotel   = dw.Activity[string, string]("trip.cancel-hotel")
	ChargeCard    = dw.Activity[Trip, string]("trip.charge")
)

func bookTrip(ctx workflow.Context, trip Trip) (string, error) {
	saga := workflow.NewSaga(workflow.SagaOptions{})

	flight, err := workflow.CallActivity(ctx, ReserveFlight, trip)
	if err != nil {
		return "", saga.Compensate(ctx, err)
	}
	saga.AddCompensation("cancel-flight", func(ctx workflow.Context) error {
		_, err := workflow.CallActivity(ctx, CancelFlight, flight)
		return err
	})

	hotel, err := workflow.CallActivity(ctx, ReserveHotel, trip)
	if err != nil {
		return "", saga.Compensate(ctx, err)
	}
	saga.AddCompensation("cancel-hotel", func(ctx workflow.Context) error {
		_, err := workflow.CallActivity(ctx, CancelHotel, hotel)
		return err
	})

	if _, err := workflow.CallActivity(ctx, ChargeCard, trip); err != nil {
		return "", saga.Compensate(ctx, err)
	}
	return "booked", nil
}
```

`Compensate` devolve a falha que iniciou a compensação quando todas as
compensações têm sucesso, então a execução falha com ela. Para compensar após
uma solicitação de cancelamento, passe o `*workflow.CancellationError` para
`Compensate`; devolver seu resultado encerra a execução como cancelada.
Consulte [Compensação de saga em Go](https://go.durable-workflow.com/sdk/workflow/#Saga).

</TabItem>
<TabItem value="php" label="PHP">

```php
<?php

use DurableWorkflow\Attribute\Workflow;
use DurableWorkflow\Worker\Saga;
use DurableWorkflow\Worker\WorkflowContext;

final class BookTripWorkflow
{
    #[Workflow('trip.book')]
    public function run(WorkflowContext $context, string $tripId): string
    {
        return $context->saga()->run(function (Saga $saga) use ($context, $tripId): string {
            $flight = $context->activity('trip.reserve-flight', [$tripId]);
            $saga->addCompensation('trip.cancel-flight', [$flight]);

            $hotel = $context->activity('trip.reserve-hotel', [$tripId]);
            $saga->addCompensation('trip.cancel-hotel', [$hotel]);

            $context->activity('trip.charge', [$tripId]);

            return 'booked';
        });
    }
}
```

`run()` compensa qualquer falha lançada pela função de avanço, inclusive uma
solicitação de cancelamento, e depois a relança. Chame
`$saga->compensate($failure)` você mesmo quando capturar a falha no seu
próprio bloco `try`.

Use o SDK de PHP 3.65.2 ou posterior. Nas versões 3.38.0 a 3.65.0, uma saga podia executar sua
compensação mesmo sem nenhuma falha, quando uma atividade local ou um
escopo de cancelamento vinha depois de uma atividade. As
[notas da versão 3.65.1](https://github.com/durable-workflow/sdk-php/releases/tag/3.65.1)
explicam como encontrar as execuções afetadas e o que verificar. Antes de atualizar
de uma versão anterior, conclua ou encerre as execuções abertas que usam escopos de cancelamento.

Use as mesmas configurações em todos os workers de uma fila de tarefas e ative
`enableCooperativeCancellation` em todos antes de implantar um workflow com
escopos de cancelamento. Um worker sem essa opção não consegue executar o escopo, então a tarefa de
workflow falha até que um worker com a opção a assuma.

Um worker que é parado, por exemplo em uma implantação, termina primeiro a atividade em execução.
Um segundo sinal a interrompe imediatamente, assim como o limite
`shutdownTimeoutSeconds`. Essa tentativa conta então como falha, portanto dê às atividades uma
política de retentativa e garanta que possam ser repetidas sem risco.

</TabItem>
<TabItem value="python" label="Python">

```python
from durable_workflow import workflow


@workflow.defn(name="trip.book")
class BookTrip:
    def run(self, ctx, trip_id):
        def forward(saga):
            flight = yield ctx.schedule_activity("trip.reserve-flight", [trip_id])
            saga.add_compensation("trip.cancel-flight", [flight])

            hotel = yield ctx.schedule_activity("trip.reserve-hotel", [trip_id])
            saga.add_compensation("trip.cancel-hotel", [hotel])

            yield ctx.schedule_activity("trip.charge", [trip_id])
            return "booked"

        return (yield from ctx.saga().run(forward))
```

`run()` compensa uma falha comum ou uma solicitação de cancelamento e depois
a relança. `add_compensation()` também aceita a `queue`, a `retry_policy` e
os timeouts da atividade.

</TabItem>
<TabItem value="rust" label="Rust">

```rust
use durable_workflow::{json, Worker};

pub fn register(worker: &mut Worker) {
    worker.register_workflow("trip.book", |ctx, input| async move {
        let trip_id = input.get(0).cloned().unwrap_or_default();
        let mut saga = ctx.saga();
        let outcome = async {
            let flight = ctx.activity("trip.reserve-flight", json!([trip_id.clone()])).await?;
            saga.add_compensation("trip.cancel-flight", json!([flight]))?;

            let hotel = ctx.activity("trip.reserve-hotel", json!([trip_id.clone()])).await?;
            saga.add_compensation("trip.cancel-hotel", json!([hotel]))?;

            ctx.activity("trip.charge", json!([trip_id])).await?;
            Ok(json!("booked"))
        }
        .await;

        saga.finish(outcome).await
    });
}
```

`finish()` devolve um resultado de sucesso sem alteração, ou compensa e
devolve a falha. `add_compensation_with_options()` define as opções da
atividade de compensação.

</TabItem>
<TabItem value="typescript" label="TypeScript">

```ts title="book-trip.ts"
import { defineActivity, defineWorkflow } from '@durable-workflow/sdk/workflow';

const reserveFlight = defineActivity<[tripId: string], string>('trip.reserve-flight');
const cancelFlight = defineActivity<[flightId: string], string>('trip.cancel-flight');
const reserveHotel = defineActivity<[tripId: string], string>('trip.reserve-hotel');
const cancelHotel = defineActivity<[hotelId: string], string>('trip.cancel-hotel');
const charge = defineActivity<[tripId: string], string>('trip.charge');

export const bookTrip = defineWorkflow('trip.book', async (ctx, tripId: string) => {
  return await ctx.saga().run(async (saga) => {
    const flight = await ctx.activity(reserveFlight, tripId);
    saga.addCompensation(cancelFlight, flight);

    const hotel = await ctx.activity(reserveHotel, tripId);
    saga.addCompensation(cancelHotel, hotel);

    await ctx.activity(charge, tripId);
    return 'booked';
  });
});
```

`run()` compensa qualquer falha lançada pela função de avanço, inclusive um
`CancelledError` de uma solicitação de cancelamento, e depois a relança.
Chame `saga.compensate(failure)` você mesmo quando capturar a falha no seu
próprio bloco `try`. `addCompensation(name, fn)` registra uma função que
recebe o contexto do workflow e faz as suas próprias chamadas duráveis, como
um workflow filho. Consulte [`Saga`](https://typescript.durable-workflow.com/api/sdk/workflow/Saga/) na referência da API de TypeScript.

</TabItem>
</Tabs>

## Ordem e falhas de compensação {#compensation-ordering}

As compensações rodam na ordem inversa de registro, uma de cada vez, porque
uma etapa posterior muitas vezes depende de uma anterior: libere a marcação de
assento antes de cancelar o voo ao qual ela pertence.

Uma compensação pode falhar. Sua atividade primeiro faz retentativas segundo
sua própria política de retentativa; se ainda assim falhar, os helpers de Go,
PHP, Python, Rust e TypeScript param e lançam uma falha de compensação que nomeia a
compensação que falhou e guarda a falha original. As compensações restantes,
anteriores, não rodam, e o workflow falha com esse erro, a menos que o
capture. A opção `ContinueOnError` de Go executa as compensações restantes e
informa todas as falhas. Dê às atividades de compensação uma política de
retentativa generosa e mantenha-as idempotentes, para que uma retentativa, ou
um replay após a reinicialização de um worker, seja seguro.

## Etapas de avanço com resultado incerto {#uncertain-forward-outcomes}

Os helpers registram uma compensação depois que sua etapa de avanço retorna.
Uma etapa de avanço pode produzir efeito no outro sistema e ainda assim falhar do ponto de vista do workflow,
por exemplo quando atinge o timeout depois que o provedor confirmou a
operação, ou quando sua última tentativa se perdeu. Uma etapa assim não
registra compensação, então a saga não a desfaz.

Trate esse caso na fronteira da atividade:

- dê a cada atividade de avanço uma chave de idempotência estável, como o
  [ID lógico de execução da atividade](../constraints/execution-guarantees.md#default-idempotency-surfaces)
  ou uma chave de negócio, para que as retentativas não repitam o efeito;
- quando uma etapa de avanço falhar depois de talvez ter produzido efeito,
  capture a falha e chame uma atividade que procure o efeito por essa chave e
  o desfaça, se ele existir, antes de compensar as etapas anteriores.

## Compense antes de um prazo {#deadline-driven-compensation}

Um timeout de workflow encerra a execução sem retomar o código de workflow,
então uma saga não roda quando o Server impõe o prazo. Quando um prazo de
negócio deve desfazer o trabalho concluído, imponha-o no código de workflow:
espere com um temporizador ou uma [espera por condição](./condition-waits.md)
com prazo, mais curtos que o timeout do workflow, compense quando ele expirar
e devolva um resultado de negócio como `expired`. Deixe o timeout do workflow
como a última barreira de segurança, com tempo suficiente para as atividades
de compensação e suas retentativas.

Uma execução iniciada com uma
[reserva para limpeza acionada pelo prazo](./timeouts.md#timeout-cleanup)
recebe, em vez disso, uma interrupção do tipo cancelamento quando seu prazo de
trabalho passa, e pode compensar no tempo restante.

## Compense depois que a execução foi encerrada {#compensation-after-the-run-closes}

Uma saga só compensa dentro da execução que a registrou. Nem o Server nem os
SDKs guardam obrigações de compensação depois que uma execução é concluída,
então uma solicitação para desfazer o trabalho que chega mais tarde, como um
pedido cancelado dias depois que seu workflow de envio foi concluído,
precisa de um workflow próprio:

1. Faça o workflow de avanço devolver o que uma compensação posterior vai
   precisar, como os IDs da reserva e da cobrança.
2. Inicie um workflow de compensação quando a solicitação chegar, com um ID de
   workflow derivado da chave de negócio, como `refund-order-1042`, para que
   uma solicitação repetida seja recusada como duplicada em vez de compensar duas
   vezes. Consulte [IDs de workflow](../defining-workflows/starting-workflows.md#instance-ids-and-run-ids).
3. Nesse workflow, execute as atividades de compensação em ordem inversa,
   cada uma idempotente e identificada pelo ID de negócio.

Um cancelamento que pode chegar enquanto o workflow de avanço ainda está
rodando pode ser enviado primeiro como uma
[solicitação de cancelamento](./cancel-and-terminate.md#request-cancellation);
se a execução já tiver sido encerrada, inicie o workflow de compensação.
