---
sidebar_position: 22
title: Modelo de execução de atividades
description: Como o Durable Workflow Server agenda, concede o lease, faz as retentativas e registra uma atividade, e como atividades locais, sessões de worker e execução sticky mudam onde o trabalho roda, nos SDKs de Go, PHP, Python, Rust e TypeScript.
tags:
  - activities
  - workers
  - execution
keywords:
  - modelo de execução de atividades
  - lease da atividade
  - atividades locais
  - sessões de worker
  - execução sticky
  - despacho de tarefas
---

import Tabs from '@theme/Tabs';
import TabItem from '@theme/TabItem';

# Modelo de execução de atividades {#activity-execution-model}

Uma atividade é a unidade de trabalho que pode ter efeitos colaterais: uma
chamada HTTP, uma escrita em banco de dados, o upload de um arquivo. O código
de workflow a solicita, o Server a mantém como uma tarefa durável, e um worker
a executa sob um lease. Esta página acompanha uma atividade comum pelo Server
e depois descreve as três maneiras de mudar onde o trabalho de atividade roda:
atividades locais, sessões de worker e execução sticky.

## Uma atividade comum {#ordinary-activities}

Uma atividade comum passa por estas etapas:

1. O código de workflow chama uma atividade. O worker devolve um comando
   `schedule_activity` com o tipo da atividade, seus argumentos, uma fila de
   tarefas opcional, timeouts, uma política de retentativa e uma política de
   cancelamento.
2. Quando aceita a conclusão da tarefa de workflow, o Server registra
   `ActivityScheduled` e cria uma tarefa de atividade na fila indicada, ou na
   fila do workflow.
3. Um worker que consulta essa fila, e que é compatível com o build da
   execução, reivindica a tarefa. O Server concede o lease da tentativa pelo
   timeout de tarefa de atividade, 300 segundos por padrão, registra
   `ActivityStarted` e envia ao worker os argumentos, a política de
   retentativa, os prazos e a identidade da atividade.
4. O worker executa o código da atividade. Os [heartbeats](./heartbeats.md)
   renovam o lease e informam o progresso.
5. O worker conclui ou falha a tentativa. O Server registra
   `ActivityCompleted` ou `ActivityFailed` e dá à execução uma tarefa de
   workflow, para que o código de workflow seja retomado com o resultado ou o
   erro.

Se a [política de retentativa](../polyglot/activity-options.md#default-attempts)
ainda tiver tentativas, uma falha que admite retentativa, um lease expirado ou um
timeout (exceto o de schedule-to-close) registra em vez disso `ActivityRetryScheduled`, e uma nova tentativa
espera seu backoff na fila de tarefas. Sem uma política, há uma única tentativa.
`ActivityTimedOut` registra um timeout que
encerra a atividade, e `ActivityCancelled`, um cancelamento. Uma conclusão ou
falha de uma tentativa cujo lease expirou, ou que uma tentativa mais nova
substituiu, é recusada, então apenas um resultado é registrado.

Qualquer worker compatível na fila pode executar qualquer tentativa, então uma
retentativa pode cair em outro processo, host ou build, depois que uma tentativa
anterior já fez seu trabalho. Por isso, torne a atividade idempotente,
identificada pelo seu ID lógico de execução de atividade, que permanece o mesmo ao longo das
retentativas, ou por uma chave de negócio. Consulte
[Garantias de execução](../constraints/execution-guarantees.md#activity-execution-is-at-least-once),
[Opções de atividade](../polyglot/activity-options.md) e
[Correspondência e despacho de tarefas](../polyglot/task-matching-dispatch.md).

## Onde o trabalho de atividade roda {#placement}

O Server oferece três mudanças no modelo comum. Cada uma é um contrato entre
o Server e o worker: um worker que não a suporta deixa o trabalho para um
worker que suporta, e a corretude nunca depende de um processo específico
continuar de pé.

| Primitiva | O que muda | Go | PHP | Python | Rust | TypeScript |
| --- | --- | --- | --- | --- | --- | --- |
| [Atividades locais](./local-activities.md) | A atividade roda dentro da tarefa de workflow, no worker que a detém, sem tarefa de atividade. | 1.10.0 e posteriores, com habilitação no worker | Sim | Sim | 3.1.0 e posteriores, com habilitação no worker | Sim, fora de escopos de cancelamento e de combinadores |
| [Sessões de worker](./worker-sessions.md) | Uma sequência de atividades comuns roda no único worker que detém um lease de sessão. | 1.14.0 e posteriores, com habilitação no worker | Sim | Sim | 3.2.0 e posteriores, com habilitação no worker | 0.4.0 e posteriores, com habilitação no worker |
| [Execução sticky](./sticky-execution.md) | Um worker mantém o estado de replay de uma execução em memória entre tarefas de workflow. | 1.13.0 e posteriores, com habilitação no worker | Sim | Cache limitado, habilitado explicitamente | Cache limitado, habilitado explicitamente | 0.4.0 e posteriores, ativada por padrão |

Consulte a matriz de suporte de
[Afinidade portável de workers](../polyglot/portable-worker-affinity.md) para
as capacidades que cada SDK negocia.

## Atividades comuns e locais {#ordinary-and-local}

Cada exemplo chama a atividade `orders.price` como uma atividade comum e
depois chama `orders.validate` como uma atividade local. A atividade local
precisa estar registrada no mesmo worker que o workflow.

<Tabs groupId="sdk-language">
<TabItem value="go" label="Go" default>

```go
package orders

import (
	dw "go.durable-workflow.com/sdk"
	"go.durable-workflow.com/sdk/workflow"
)

type Order struct {
	ID string
}

var (
	Price    = dw.Activity[Order, float64]("orders.price")
	Validate = dw.Activity[Order, bool]("orders.validate")
)

func priceOrder(ctx workflow.Context, order Order) (float64, error) {
	price, err := workflow.CallActivity(ctx, Price, order)
	if err != nil {
		return 0, err
	}
	if _, err := workflow.CallLocalActivity(ctx, Validate, order); err != nil {
		return 0, err
	}
	return price, nil
}
```

O worker habilita o recurso com `worker.Config{LocalActivities: true}`.
Consulte [Atividades locais em Go](../polyglot/go.md#local-activities).

</TabItem>
<TabItem value="php" label="PHP">

```php
<?php

use DurableWorkflow\Attribute\Workflow;
use DurableWorkflow\Worker\WorkflowContext;

final class PriceOrderWorkflow
{
    #[Workflow('orders.price-order')]
    public function run(WorkflowContext $context, string $orderId): float
    {
        $price = $context->activity('orders.price', [$orderId]);
        $context->localActivity('orders.validate', [$orderId]);

        return $price;
    }
}
```

`localActivity()` aceita opções de retentativa e de timeout como terceiro
argumento, mas nenhuma fila de tarefas.

</TabItem>
<TabItem value="python" label="Python">

```python
from durable_workflow import workflow


@workflow.defn(name="orders.price-order")
class PriceOrder:
    def run(self, ctx, order_id):
        price = yield ctx.schedule_activity("orders.price", [order_id])
        yield ctx.local_activity("orders.validate", [order_id])
        return price
```

`local_activity()` aceita `retry_policy`, `start_to_close_timeout`,
`schedule_to_close_timeout`, `heartbeat_timeout` e `cancellation_policy`.

</TabItem>
<TabItem value="rust" label="Rust">

```rust
use durable_workflow::{json, Worker};

pub fn register(worker: &mut Worker) {
    worker.register_workflow("orders.price-order", |ctx, input| async move {
        let order_id = input.get(0).cloned().unwrap_or_default();
        let price = ctx.activity("orders.price", json!([order_id.clone()])).await?;
        ctx.local_activity("orders.validate", json!([order_id])).await?;
        Ok(price)
    });
}
```

O worker habilita o recurso com `.local_activities(true)`.
`local_activity_with_options()` aceita um `LocalActivityOptions`.

</TabItem>
<TabItem value="typescript" label="TypeScript">

```ts title="price-order.ts"
import { defineActivity, defineWorkflow } from '@durable-workflow/sdk/workflow';

const price = defineActivity<[orderId: string], number>('orders.price');
const validate = defineActivity<[orderId: string], boolean>('orders.validate');

export const priceOrder = defineWorkflow('orders.price-order', async (ctx, orderId: string) => {
  const amount = await ctx.activity(price, orderId);
  await ctx.localActivity(validate, orderId);
  return amount;
});
```

Uma atividade local precisa da capacidade `local_activities` do Server e roda
apenas no escopo raiz, fora de combinadores. Consulte
[Atividades locais em TypeScript](../polyglot/typescript.md#local-activities).

</TabItem>
</Tabs>

## Atividades locais {#local-activities}

Uma atividade local roda no worker que detém a tarefa de workflow, enquanto
ele a detém. O worker envia o resultado e cada tentativa junto com a conclusão
da tarefa, como um comando `record_local_activity`, e o Server registra os
mesmos eventos de atividade que para uma atividade comum, marcados com
`execution_mode: local`. Uma tarefa de workflow posterior faz o replay do
resultado registrado sem executar a atividade de novo.

Não há tarefa de atividade, fila de tarefas nem lease separado: o worker
renova o lease da tarefa de workflow enquanto a atividade roda, e as
retentativas esperam enquanto ele detém a tarefa. Se o worker perder a tarefa
antes de concluí-la, o próximo worker executa a atividade de novo desde o
início. Use atividades locais apenas para trabalho curto e idempotente, como
uma validação ou uma leitura de cache, que não precise de fila nem de frota de
workers própria.

## Sessões de worker {#worker-sessions}

Uma sessão de worker fixa uma sequência de atividades comuns em um único
worker, para trabalho que precisa reutilizar algo local a esse processo, como
uma GPU, um volume montado ou um modelo carregado. Um worker obtém o lease de
uma sessão nomeada, renova-o com heartbeats e a encerra. O Server oferece as
atividades de uma sessão apenas ao worker que detém o lease da sessão, e
apenas a um registro que suporte `worker_sessions`.

Cada atividade em uma sessão continua sendo uma atividade comum, com sua
própria tarefa, lease, timeouts, retentativas e eventos. A sessão apenas limita
qual worker a executa. Consulte [Sessões de worker](./worker-sessions.md).

## Execução sticky {#sticky-execution}

A execução sticky mantém o estado de replay de uma execução aquecido na
memória de um worker entre tarefas de workflow. Uma conclusão de tarefa de
workflow pode reivindicar a execução para esse worker por um tempo. O
roteamento não muda: qualquer worker elegível pode reivindicar a próxima
tarefa da execução, e a reivindicação informa ao worker se ele deve encontrar
a execução no seu cache ou fazer o replay dela a partir do histórico. A
corretude sempre se apoia no replay a partir do histórico depois de uma falta
no cache, uma reinicialização, um drain ou um rollout, então o código de
workflow não pode manter estado fora do histórico. Consulte
[Execução sticky](./sticky-execution.md).

## Escolha uma primitiva {#choosing-a-primitive}

- Coloque ramificações e cálculos determinísticos no código de workflow.
- Use um [efeito colateral](./side-effects.md) para registrar um valor não
  determinístico, como um ID aleatório, que não precise de retentativa,
  timeout nem heartbeat.
- Use uma atividade local para trabalho curto e que admite retentativa, que
  deve aparecer como atividade no histórico mas não precisa de roteamento por
  fila.
- Use uma [atividade](../defining-workflows/activities.md) comum para chamadas
  remotas, I/O lento, trabalho pesado de CPU, frotas de workers dedicadas ou
  trabalho que precisa sobreviver à perda do worker do workflow.
- Use uma sessão de worker quando várias atividades comuns precisarem rodar
  no mesmo worker.
