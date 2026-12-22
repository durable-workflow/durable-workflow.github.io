---
sidebar_position: 10
description: Como o Durable Workflow Server, as filas de tarefas e os workers executam um workflow, registram seu histórico e fazem seu replay, do início à conclusão.
---

import Tabs from '@theme/Tabs';
import TabItem from '@theme/TabItem';
import ThemedImage from '@site/src/components/ThemedImage';

# Como funciona {#how-it-works}

O Durable Workflow Server armazena o histórico de cada workflow e entrega
trabalho aos workers por meio de filas de tarefas. Os workers são os seus
processos, escritos com o SDK de Go, PHP, Python, Rust ou TypeScript. Eles
consultam o Server por HTTP, executam o código de workflow e de atividade e
informam os resultados. O Server nunca executa o seu código; os seus workers
nunca gravam no banco de dados do Server.

## O Server {#the-server}

O Server é dono do estado durável de cada workflow:

- **Histórico.** Cada execução tem uma lista ordenada, somente de acréscimo,
  de eventos tipados, como `WorkflowStarted`, `ActivityScheduled`,
  `ActivityCompleted`, `TimerFired`, `SignalReceived` e `WorkflowCompleted`.
  O Server a armazena no seu banco de dados SQLite, PostgreSQL ou MySQL.
- **Tarefas.** Uma tarefa de workflow pede a um worker que decida o que uma
  execução faz em seguida. Uma tarefa de atividade pede a um worker que
  execute uma tentativa de atividade. Cada tarefa pertence a uma fila de
  tarefas, e o Server concede o lease dela a um worker por vez.
- **Temporizadores e prazos.** O próprio Server dispara os temporizadores
  duráveis e impõe os timeouts de atividade, de run e de execução, então
  eles valem mesmo quando nenhum worker está rodando.
- **Validação.** O Server verifica cada início, sinal, atualização e
  conclusão de tarefa de workflow antes de registrá-los, e recusa trabalho
  que violaria um [limite estrutural](./constraints/structural-limits.md).

## Workers e filas de tarefas {#workers-and-task-queues}

Um worker registra os tipos de workflow e de atividade que consegue executar
e faz long-polling em uma fila de tarefas. Quando uma tarefa está pronta, o
Server concede o lease dela a um worker que está consultando:

- Para uma **tarefa de workflow**, o worker recebe o histórico da execução,
  executa a função de workflow contra ele e conclui a tarefa com uma lista de
  comandos, como `schedule_activity`, `start_timer` ou `complete_workflow`. O
  Server registra os comandos como eventos de histórico em uma única
  transação e cria as tarefas de que eles precisam.
- Para uma **tarefa de atividade**, o worker executa a atividade e conclui a
  tarefa com seu resultado ou sua falha. O Server registra o resultado e cria
  uma tarefa de workflow para que o workflow possa continuar.

Um worker envia heartbeats em tarefas longas. Se o lease de uma tarefa
de workflow expirar, o Server oferece a tarefa a outro worker. Se o lease de uma
atividade expirar, essa tentativa é consumida, e o Server só agenda outra se a
[política de retentativa](./polyglot/activity-options.md#default-attempts)
permitir. Consulte o
[protocolo de worker](./polyglot/worker-protocol.md) para o contrato no wire.

## Replay {#replay}

Um workflow não é um processo de longa duração. Entre as tarefas, nenhum
worker o mantém em memória. Cada tarefa de workflow faz o replay da execução
a partir do seu histórico: o SDK executa a função de workflow desde o
início, e cada chamada durável que o histórico já responde devolve
imediatamente seu resultado registrado. Quando a função chega a uma chamada
que o histórico ainda não respondeu, o SDK a envia ao Server como um novo
comando, e a tarefa de workflow termina.

O replay é o que permite que um workflow sobreviva a reinicializações de
workers, deploys e falhas de máquina sem perder seu lugar. É também por isso
que o código de workflow precisa ser
[determinístico](./constraints/workflow-constraints.md): o replay precisa
fazer as mesmas chamadas na mesma ordem. Um worker pode manter o estado de
uma execução em memória entre tarefas como otimização, o que se chama
[execução sticky](./features/sticky-execution.md), mas um replay a frio
sempre dá o mesmo resultado.

## Exemplo {#example}

Este workflow reserva o estoque e depois cobra o cliente.

<Tabs groupId="sdk-language">
<TabItem value="go" label="Go" default>

```go
package orders

import (
	dw "go.durable-workflow.com/sdk"
	"go.durable-workflow.com/sdk/workflow"
)

type Order struct {
	ID     string
	Amount int64
}

var (
	ProcessOrder = dw.Workflow[Order, string]("orders.process")
	Reserve      = dw.Activity[Order, string]("orders.reserve")
	Charge       = dw.Activity[Order, string]("orders.charge")
)

func processOrder(ctx workflow.Context, order Order) (string, error) {
	if _, err := workflow.CallActivity(ctx, Reserve, order); err != nil {
		return "", err
	}
	return workflow.CallActivity(ctx, Charge, order)
}
```

</TabItem>
<TabItem value="php" label="PHP">

```php
<?php

use DurableWorkflow\Attribute\Workflow;
use DurableWorkflow\Worker\WorkflowContext;

final class OrderWorkflow
{
    #[Workflow('orders.process')]
    public function run(WorkflowContext $context, string $orderId, int $amount): string
    {
        $context->activity('orders.reserve', [$orderId]);

        return $context->activity('orders.charge', [$orderId, $amount]);
    }
}
```

</TabItem>
<TabItem value="python" label="Python">

```python
from durable_workflow import workflow


@workflow.defn(name="orders.process")
class OrderWorkflow:
    def run(self, ctx, order_id, amount):
        yield ctx.schedule_activity("orders.reserve", [order_id])
        return (yield ctx.schedule_activity("orders.charge", [order_id, amount]))
```

</TabItem>
<TabItem value="rust" label="Rust">

```rust
use durable_workflow::{json, Worker};

pub fn register(worker: &mut Worker) {
    worker.register_workflow("orders.process", |ctx, input| async move {
        let order_id = input.get(0).cloned().unwrap_or_default();
        ctx.activity("orders.reserve", json!([order_id])).await?;
        ctx.activity("orders.charge", input).await
    });
}
```

</TabItem>
<TabItem value="typescript" label="TypeScript">

```ts title="process-order.ts"
import { defineActivity, defineWorkflow } from '@durable-workflow/sdk/workflow';

const reserve = defineActivity<[orderId: string], string>('orders.reserve');
const charge = defineActivity<[orderId: string, amount: number], string>('orders.charge');

export const processOrder = defineWorkflow('orders.process', async (ctx, orderId: string, amount: number) => {
  await ctx.activity(reserve, orderId);
  return ctx.activity(charge, orderId, amount);
});
```

</TabItem>
</Tabs>

## Sequência {#sequence}

<ThemedImage
  lightSrc="https://mermaid.ink/img/pako:eNqtk8FugzAMhl_FyrndA3CYhNh5Fw5ckKoscUvUkDDHaVdVffclpVRlTJM2jQuR_f32bwfOQnmNogAR8D2iU_hi5I5k3zpIzyCJjTKDdAwVyACVNeh4maxzskY6IC2TTU42nvZb649wTIfvqDJTpWJzMHyaUdX6-bkuIHCiwZNGCk8DeYUhjEC9TkRVXEW5x8boFVB06T0CzVhh8NbeIWAZ9g_6prhG4Gi4g84E9nSaqZXvB4uMyYnqUEeLGznZvbkiDHkHo6x8aHoHvzQti5-kU8fRUyKi5T8OtI2JnE316lNhny4MEkg4WJnceeAOweEHg44k3yyCktb-dg-qk7RbruF6KXNmdS_3b4MtbE6nzVSwdWIFokfqpdH54z9nZSvS7D22KdAKjVuZty1ad8mwjOzrk1MpyRSTbREHLXn6XW7hyydtwRxk?type=png"
  darkSrc="https://mermaid.ink/img/pako:eNqtk8FugzAMhl_FyrndA3CYhNh5Fw5ckKoscUvUkDAnaVdVffc5pVRlTJM2jQuR_f32bwfOQnmNogAR8D2hU_hi5I5k3zrgZ5AUjTKDdBEqkAEqa9DFZbLOyRrpgLRMNjnZeNpvrT_CkQ_fUWWmShXNwcTTjKrWz891ASEyDZ40UngayCsMYQTqNRNVcRXlHhujV0DJ8XsEmrHC4K29QxBl2D_om-IagaOJHXQmRE-nmVr5frAYkZ2oDnWyuJGT3ZsrwpB3MMrKh6Z38EvTsvhJOnUcPTGRbPzjQNvE5GyqV8-FPV8YMEg4WMnuPMQOweFHBJ1IvlkEJa397R5UJ2m3XMP1UubM6l7u3wZb2JxOm6lg68QKRI_US6Pzx3_Oylbw7D22HGiFlrRvResumZQp-vrkFGciJfYs0qBlnP6VW_jyCQ5BGyE?type=png"
  lightLink="https://mermaid.live/edit#pako:eNqtk8FugzAMhl_FyrndA3CYhNh5Fw5ckKoscUvUkDDHaVdVffclpVRlTJM2jQuR_f32bwfOQnmNogAR8D2iU_hi5I5k3zpIzyCJjTKDdAwVyACVNeh4maxzskY6IC2TTU42nvZb649wTIfvqDJTpWJzMHyaUdX6-bkuIHCiwZNGCk8DeYUhjEC9TkRVXEW5x8boFVB06T0CzVhh8NbeIWAZ9g_6prhG4Gi4g84E9nSaqZXvB4uMyYnqUEeLGznZvbkiDHkHo6x8aHoHvzQti5-kU8fRUyKi5T8OtI2JnE316lNhny4MEkg4WJnceeAOweEHg44k3yyCktb-dg-qk7RbruF6KXNmdS_3b4MtbE6nzVSwdWIFokfqpdH54z9nZSvS7D22KdAKjVuZty1ad8mwjOzrk1MpyRSTbREHLXn6XW7hyydtwRxk"
  darkLink="https://mermaid.live/edit#pako:eNqtk8FugzAMhl_FyrndA3CYhNh5Fw5ckKoscUvUkDAnaVdVffc5pVRlTJM2jQuR_f32bwfOQnmNogAR8D2hU_hi5I5k3zrgZ5AUjTKDdBEqkAEqa9DFZbLOyRrpgLRMNjnZeNpvrT_CkQ_fUWWmShXNwcTTjKrWz891ASEyDZ40UngayCsMYQTqNRNVcRXlHhujV0DJ8XsEmrHC4K29QxBl2D_om-IagaOJHXQmRE-nmVr5frAYkZ2oDnWyuJGT3ZsrwpB3MMrKh6Z38EvTsvhJOnUcPTGRbPzjQNvE5GyqV8-FPV8YMEg4WMnuPMQOweFHBJ1IvlkEJa397R5UJ2m3XMP1UubM6l7u3wZb2JxOm6lg68QKRI_US6Pzx3_Oylbw7D22HGiFlrRvResumZQp-vrkFGciJfYs0qBlnP6VW_jyCQ5BGyE"
  alt="Diagrama de sequência: um cliente inicia orders.process; o worker de workflow consulta uma tarefa de workflow e agenda orders.reserve; um worker de atividade a executa; o worker de workflow faz o replay do histórico e agenda orders.charge; depois que ela é concluída, o worker de workflow faz o replay de novo e conclui o workflow."
/>

1. Um cliente inicia `orders.process`. O Server registra `WorkflowStarted`,
   cria a primeira tarefa de workflow e devolve o ID do workflow e o ID da
   execução.
2. Um worker de workflow consulta a fila de tarefas e recebe a tarefa com o
   histórico da execução. A função de workflow chega a `orders.reserve`, que
   o histórico ainda não respondeu, então o worker conclui a tarefa com um
   comando `schedule_activity`. O Server registra `ActivityScheduled` e cria
   uma tarefa de atividade.
3. Um worker de atividade consulta, executa `orders.reserve` e conclui a
   tarefa. O Server registra `ActivityCompleted` e cria uma tarefa de
   workflow.
4. Um worker de workflow recebe a tarefa com o histórico completo e faz o
   replay da função desde o início. `orders.reserve` devolve seu resultado
   registrado sem rodar de novo, e a função chega a `orders.charge`. O worker
   a agenda, e um worker de atividade a executa como antes.
5. A última tarefa de workflow faz o replay dos dois resultados registrados,
   a função retorna e o worker conclui a tarefa com `complete_workflow`. O
   Server registra `WorkflowCompleted` e a execução é fechada.

O mesmo processo de worker pode consultar tanto tarefas de workflow quanto
de atividade; o diagrama as mostra separadamente porque o Server pode
entregar cada tarefa a um worker diferente.

## Garantias de execução {#execution-guarantees}

- **O código de workflow passa por replay.** Entregar uma tarefa de workflow
  de novo reconstrói o estado a partir do histórico e executa de novo o
  código de workflow determinístico. O replay não repete efeitos externos.
- **As atividades podem rodar mais de uma vez.** A política de retentativa
  define quantas tentativas uma atividade tem:
  [uma, a menos que você defina mais](./polyglot/activity-options.md#default-attempts).
- **A identidade da atividade é durável.** `activity_execution_id` nomeia
  uma atividade lógica ao longo das retentativas, e `activity_attempt_id`
  nomeia uma tentativa. Use `activity_execution_id` como chave de
  idempotência padrão para sistemas remotos.

Consulte [Garantias de execução e idempotência](./constraints/execution-guarantees.md),
o [modelo de execução de atividades](./features/activity-execution-model.md) e
[Falhas e recuperação](./failures-and-recovery.md) para o contrato completo.
