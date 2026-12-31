---
sidebar_position: 12
title: Cancelar um workflow
description: Deixe um workflow em execução fazer a limpeza e parar, encerre-o imediatamente ou cancele só uma parte dele, em Go, PHP, Python, Rust e TypeScript.
tags:
  - cancellation
  - cleanup
  - cancellation-scopes
keywords:
  - cancelar workflow
  - terminar workflow
  - escopo de cancelamento
  - limpeza
---

import Tabs from '@theme/Tabs';
import TabItem from '@theme/TabItem';

# Cancelar um workflow {#cancel-and-terminate}

| Você quer | Use | O código do workflow |
| --- | --- | --- |
| Deixar que ele desfaça o que fez e depois pare | [Cancelar](#cancel) | Recebe um erro e pode fazer a limpeza |
| Pará-lo agora | [Terminar](#terminate) | Não roda mais |
| Parar uma parte e seguir em frente | [Um escopo de cancelamento](#cancellation-scopes) | Continua depois do escopo |

Em qualquer um desses casos, uma atividade que já está rodando fica sabendo no
próximo [heartbeat](./heartbeats.md). O que ela fez em outro sistema continua
feito.

## Cancele {#cancel}

| | Cancelar um workflow |
| --- | --- |
| Go | `handle.Cancel(ctx, client.CancelOptions{Reason: "...", CleanupTimeout: 5 * time.Minute})` |
| PHP | `$client->workflowHandle($id)->cancel('...', 300)` |
| Python | `await client.get_workflow_handle(id).cancel(reason="...", cleanup_timeout_seconds=300)` |
| Rust | `handle.cancel(CancelOptions::new().reason("...").cleanup_timeout(Duration::from_secs(300))).await?` |
| TypeScript | `await client.handle(id).cancel('...', { cleanupTimeoutSeconds: 300 })` |
| CLI | `dw workflow:cancel <workflow-id> --reason=... --cleanup-timeout=300` |

O Waterline tem um botão para isso. O motivo e o limite de tempo são opcionais.
Informe um motivo: ele aparece no histórico.

O workflow recebe a solicitação como um erro na etapa que está esperando.
Capture-o, faça a limpeza e lance-o de novo. Cada exemplo libera o estoque
reservado quando o envio é cancelado:

<Tabs groupId="sdk-language">
<TabItem value="go" label="Go" default>

```go
package shipping

import (
	"errors"

	dw "go.durable-workflow.com/sdk"
	"go.durable-workflow.com/sdk/workflow"
)

type Order struct {
	ID string
}

var (
	ShipOrder    = dw.Activity[Order, string]("orders.ship")
	ReleaseStock = dw.Activity[Order, string]("inventory.release")
)

func shipOrder(ctx workflow.Context, order Order) (string, error) {
	result, err := workflow.CallActivity(ctx, ShipOrder, order)
	var cancelled *workflow.CancellationError
	if errors.As(err, &cancelled) {
		if _, cleanupErr := workflow.CallActivity(ctx, ReleaseStock, order); cleanupErr != nil {
			return "", cleanupErr
		}
		return "", err
	}
	return result, err
}
```

</TabItem>
<TabItem value="php" label="PHP">

```php
<?php

use DurableWorkflow\Attribute\Workflow;
use DurableWorkflow\Exception\WorkflowCancelled;
use DurableWorkflow\Worker\WorkflowContext;

final class ShipOrderWorkflow
{
    #[Workflow('orders.ship-order')]
    public function run(WorkflowContext $context, string $orderId): string
    {
        try {
            return $context->activity('orders.ship', [$orderId]);
        } catch (WorkflowCancelled $request) {
            $context->activity('inventory.release', [$orderId]);

            throw $request;
        }
    }
}
```

</TabItem>
<TabItem value="python" label="Python">

```python
from durable_workflow import workflow
from durable_workflow.errors import WorkflowCancelled


@workflow.defn(name="orders.ship-order")
class ShipOrder:
    def run(self, ctx, order_id):
        try:
            return (yield ctx.schedule_activity("orders.ship", [order_id]))
        except WorkflowCancelled:
            yield ctx.schedule_activity("inventory.release", [order_id])
            raise
```

</TabItem>
<TabItem value="rust" label="Rust">

```rust
use durable_workflow::{json, Error, Worker};

pub fn register(worker: &mut Worker) {
    worker.register_workflow("orders.ship-order", |ctx, input| async move {
        let order_id = input.get(0).cloned().unwrap_or_default();
        match ctx.activity("orders.ship", json!([order_id.clone()])).await {
            Err(Error::CooperativeCancellationRequested(request)) => {
                ctx.activity("inventory.release", json!([order_id])).await?;
                Err(Error::CooperativeCancellationRequested(request))
            }
            other => other,
        }
    });
}
```

</TabItem>
<TabItem value="typescript" label="TypeScript">

```ts title="ship-order.ts"
import { CancelledError, defineActivity, defineWorkflow } from '@durable-workflow/sdk/workflow';

const ship = defineActivity<[orderId: string], string>('orders.ship');
const releaseStock = defineActivity<[orderId: string], string>('inventory.release');

export const shipOrder = defineWorkflow('orders.ship-order', async (ctx, orderId: string) => {
  try {
    return await ctx.activity(ship, orderId);
  } catch (error) {
    if (error instanceof CancelledError) {
      await ctx.activity(releaseStock, orderId);
    }
    throw error;
  }
});
```

</TabItem>
</Tabs>

O workflow então termina como `cancelled`, não importa o que a limpeza devolva. Até
lá ele continua aberto, por isso `cancel` geralmente retorna antes de o workflow
terminar.

### O que a limpeza pode fazer {#cleanup-steps}

- **Ela tem um limite de tempo,** de 10 minutos se você não definir outro, e de
  no máximo uma hora. Quando o tempo acaba, o Server termina tudo o que ainda está aberto
  no workflow e o encerra como `cancelled`, com o motivo `cleanup_timed_out`. Cancelar uma
  segunda vez não o prorroga. Um workflow filho iniciado pela limpeza segue sua
  [política de encerramento do pai](./child-workflows.md#parent-close-policy) e, por
  padrão, continua.
- **Ela pode usar qualquer etapa** que um workflow possa usar em outro momento, exceto
  continue-as-new. Isso termina o workflow como `cancelled`, e nenhuma nova execução
  começa.
- **Se ela falhar,** o workflow termina mesmo assim como `cancelled`, com o motivo
  `cleanup_failed`. O erro está no último evento dele, no Waterline e na resposta da API.
  Assim você vê, por exemplo, que um reembolso foi recusado.

Uma [saga](./sagas.md) já faz suas etapas de compensação dessa maneira.

### Quando não há limpeza {#nothing-to-clean-up}

- **Nenhum worker está rodando.** O workflow continua aberto até o limite de tempo
  acabar. A página dele no Waterline e a resposta de `dw workflow:cancel` dizem até
  quando. [Termine-o](#terminate) se você não quiser esperar.
- **Nenhum worker pegou o workflow ainda,** ou é uma atividade iniciada sozinha. Nesse
  caso não há nada para limpar, e ele se encerra imediatamente.

### O que acontece com uma atividade em execução {#activity-policies}

Cada atividade tem uma política de cancelamento nas opções:

- **`try_cancel` (padrão):** A atividade recebe o pedido para parar. O workflow começa a limpeza imediatamente.
- **`wait_cancellation_completed`:** A atividade recebe o pedido para parar. O workflow espera a atividade parar e então começa a limpeza. [A espera tem um limite](#wait-limit), então a limpeza também é executada se o worker da atividade for perdido.
- **`abandon`:** A atividade continua. Se ainda espera por um worker, começa mesmo assim. O workflow começa a limpeza imediatamente.

Um workflow filho pelo qual o workflow espera também é cancelado, a menos que tenha a política
`abandon`. Consulte [Política de cancelamento](./child-workflows.md#child-cancellation-policy).

### Quanto tempo o workflow espera por uma atividade {#wait-limit}

Com `wait_cancellation_completed`, a espera termina com o que acontecer primeiro:

- A atividade parou.
- O timeout de heartbeat, o timeout start-to-close ou o timeout schedule-to-close dela acabou.
- O worker dela foi perdido, e o [lease](./heartbeats.md) venceu.
- Um terço do tempo de limpeza passou. São 200 segundos dos 10 minutos habituais. É de pelo menos
  15 segundos, mas nunca mais que a metade do tempo de limpeza.

**Por isso, a atividade ainda pode estar rodando enquanto o workflow faz a limpeza.** Se as duas não
podem se sobrepor, faça a atividade enviar [heartbeats](./heartbeats.md) e defina um timeout de
heartbeat. Assim, a espera só termina antes se o worker dela ficar em silêncio ou quando esse terço
do tempo tiver passado.

## Termine {#terminate}

Terminar encerra o workflow imediatamente, junto com as atividades e os temporizadores
abertos. Nada do código dele roda mais, nem `finally` nem etapa de compensação. Uma
limpeza em andamento também acaba aí. O status é `terminated`.

| | Terminar um workflow |
| --- | --- |
| Go | `handle.Terminate(ctx, client.TerminationOptions{Reason: "..."})` |
| PHP | `$client->workflowHandle($id)->terminate('...')` |
| Python | `await client.get_workflow_handle(id).terminate(reason="...")` |
| Rust | `client.terminate_workflow(id, WorkflowCommandOptions::new().reason("..."))` |
| TypeScript | `await client.handle(id).terminate('...')` |
| CLI | `dw workflow:terminate <workflow-id> --reason=...` |

Um workflow que já terminou responde `run_not_active`. O que acontece com os
workflows filhos depende da [política de encerramento do
pai](./child-workflows.md#parent-close-policy) de cada um.

## Cancele só uma parte {#cancellation-scopes}

Um escopo reúne etapas que você pode cancelar juntas enquanto o workflow
continua. É a maneira de dizer “pare o envio, mas conclua o pedido”.

| | Abrir um escopo | Cancelá-lo |
| --- | --- | --- |
| Go | `workflow.WithCancellationScope(ctx, opts, body)` | `scope.Cancel(ctx, workflow.ScopeCancelOptions{Reason: reason})` |
| PHP | `$context->cancellationScope($body)` | `$scope->cancel($reason)` |
| Python | `yield from ctx.cancellation_scope(body)` | `yield scope.cancel(reason)` |
| Rust | `ctx.cancellation_scope(false, body)` | `scope.cancel(Some(reason))?` |
| TypeScript | `ctx.cancellationScope(body)` | `scope.cancel(reason)` |

- A etapa que o workflow está esperando dentro do escopo recebe o cancelamento
  como um erro. Capture-o fora do escopo e siga em frente. Qualquer outra etapa ainda aberta no
  escopo termina com o mesmo erro, não importa onde você espere por ela; uma etapa que já terminou
  mantém seu resultado ou erro.
- Não inicie novas etapas em um escopo cancelado. Faça a limpeza depois dele.
- Os workflows filhos em um escopo cancelado têm 30 segundos para a limpeza, a menos que você
  [dê mais tempo a eles](#scope-time-limit).
- Cancelar um escopo também cancela os escopos dentro dele, exceto os
  protegidos.
- Um handler de atualização pode cancelar o escopo em que o workflow está
  esperando.

### O tempo de limpeza de um escopo {#scope-time-limit}

Um escopo cancelado tem um tempo de limpeza de 30 segundos. Ele começa quando um worker assume o
cancelamento, então não importa por quanto tempo nenhum worker esteve rodando. Ele limita duas
coisas:

- **A limpeza de um workflow filho no escopo.** Depois desse tempo, o Server encerra o filho.
- **A espera por uma atividade com `wait_cancellation_completed`.** Depois desse tempo, o workflow
  continua, mesmo que a atividade não tenha parado.

As etapas da sua própria limpeza podem demorar mais. Se um filho ou uma atividade precisa de mais
tempo, defina isso ao cancelar o escopo, até uma hora:

| | Cancelar um escopo com cinco minutos |
| --- | --- |
| Go | `scope.Cancel(ctx, workflow.ScopeCancelOptions{Reason: reason, CleanupTimeout: 5 * time.Minute})` |
| PHP | `$scope->cancel($reason, cleanupTimeoutSeconds: 300)` |
| Python | `yield scope.cancel(reason, cleanup_timeout_seconds=300)` |
| Rust | `scope.cancel_with_cleanup_timeout(Some(reason), Duration::from_secs(300))?` |
| TypeScript | `scope.cancel(reason, { cleanupTimeoutSeconds: 300 })` |

**Se o workflow fica parado depois de `CancellationScopeRequested`** e o histórico dele não tem
`CancellationScopeDelivered` para o mesmo escopo, nenhum worker assumiu o cancelamento ainda.

### Quando o workflow inteiro é cancelado dentro de um escopo {#cleanup-around-scope}

Nesse caso, o código depois do escopo recebe o erro uma única vez, pelo escopo e pelo workflow
juntos. Faça a limpeza ali e lance o erro de novo:

<Tabs groupId="sdk-language">
<TabItem value="go" label="Go" default>

```go
package shipping

import (
	"errors"

	dw "go.durable-workflow.com/sdk"
	"go.durable-workflow.com/sdk/workflow"
)

type Order struct {
	ID string
}

var (
	ShipOrder    = dw.Activity[Order, string]("orders.ship")
	ReleaseStock = dw.Activity[Order, string]("inventory.release")
)

func shipOrder(ctx workflow.Context, order Order) (string, error) {
	var shipment string
	err := workflow.WithCancellationScope(ctx, workflow.CancellationScopeOptions{}, func(ctx workflow.Context, _ *workflow.CancellationScope) error {
		var err error
		shipment, err = workflow.CallActivity(ctx, ShipOrder, order)
		return err
	})
	var cancelled *workflow.CancellationError
	if errors.As(err, &cancelled) {
		if _, cleanupErr := workflow.CallActivity(ctx, ReleaseStock, order); cleanupErr != nil {
			return "", cleanupErr
		}
		return "", err
	}
	return shipment, err
}
```

</TabItem>
<TabItem value="php" label="PHP">

```php
<?php

use DurableWorkflow\Attribute\Workflow;
use DurableWorkflow\Exception\WorkflowCancelled;
use DurableWorkflow\Worker\WorkflowContext;

final class ShipOrderWorkflow
{
    #[Workflow('orders.ship-order')]
    public function run(WorkflowContext $context, string $orderId): string
    {
        try {
            return $context->cancellationScope(
                static fn (): string => $context->activity('orders.ship', [$orderId]),
            );
        } catch (WorkflowCancelled $request) {
            $context->activity('inventory.release', [$orderId]);

            throw $request;
        }
    }
}
```

</TabItem>
<TabItem value="python" label="Python">

```python
from durable_workflow import workflow
from durable_workflow.errors import WorkflowCancelled


@workflow.defn(name="orders.ship-order")
class ShipOrder:
    def run(self, ctx, order_id):
        def ship():
            return (yield ctx.schedule_activity("orders.ship", [order_id]))

        try:
            return (yield from ctx.cancellation_scope(ship))
        except WorkflowCancelled:
            yield ctx.schedule_activity("inventory.release", [order_id])
            raise
```

</TabItem>
<TabItem value="rust" label="Rust">

```rust
use durable_workflow::{json, Error, Worker};

pub fn register(worker: &mut Worker) {
    worker.register_workflow("orders.ship-order", |ctx, input| async move {
        let order_id = input.get(0).cloned().unwrap_or_default();
        let shipped = ctx
            .cancellation_scope(false, |scope| {
                let order_id = order_id.clone();
                async move { scope.activity("orders.ship", json!([order_id])).await }
            })
            .await;
        match shipped {
            Err(error @ Error::CancellationScopeRequested(_)) => {
                ctx.activity("inventory.release", json!([order_id])).await?;
                Err(error)
            }
            other => other,
        }
    });
}
```

</TabItem>
<TabItem value="typescript" label="TypeScript">

```ts title="ship-order-scope.ts"
import { CancelledError, defineActivity, defineWorkflow } from '@durable-workflow/sdk/workflow';

const ship = defineActivity<[orderId: string], string>('orders.ship');
const releaseStock = defineActivity<[orderId: string], string>('inventory.release');

export const shipOrder = defineWorkflow('orders.ship-order', async (ctx, orderId: string) => {
  try {
    return await ctx.cancellationScope((scope) => scope.activity(ship, orderId));
  } catch (error) {
    if (error instanceof CancelledError) {
      await ctx.activity(releaseStock, orderId);
    }
    throw error;
  }
});
```

</TabItem>
</Tabs>

**Se o seu workflow continua depois de um escopo cancelado,** verifique primeiro se o workflow inteiro
foi cancelado. Nenhuma etapa posterior avisa você:

| | O workflow inteiro foi cancelado |
| --- | --- |
| Go | `cancelled.RunCancelled` |
| PHP | `$context->isCancellationRequested()` |
| Python | `ctx.is_cancellation_requested` |
| Rust | `ctx.is_cancellation_requested()` |
| TypeScript | `ctx.signal.aborted` |

Se o código do escopo captura o erro e não o lança de novo, a etapa seguinte ao escopo recebe o
cancelamento.

### Faça a limpeza dentro de um escopo {#shield}

Um escopo cancelado não inicia novas etapas. Se a limpeza precisa ficar dentro do escopo, coloque-a
em um escudo:

| | Um escudo |
| --- | --- |
| Go | `workflow.WithCancellationScope(ctx, workflow.CancellationScopeOptions{Shielded: true}, body)` |
| PHP | `$context->cancellationShield($body)` |
| Python | `with ctx.cancellation_shield():` |
| Rust | `let _shield = ctx.cancellation_shield()?;` |
| TypeScript | `await ctx.cancellationShield(body)` |

### Se um escudo já está aberto {#open-shield}

Se o workflow é cancelado enquanto está em um escudo, por exemplo enquanto desfaz suas etapas
depois de uma falha, as etapas do escudo terminam primeiro. Uma etapa do escudo que nenhum worker
iniciou ainda:

- **Em Go,** pode começar a qualquer momento.
- **Em PHP, Python, Rust e TypeScript,** espera até o workflow ter respondido ao cancelamento. Isso
  leva cerca de dois segundos, ou até um worker estar livre para isso.

Em PHP, Python, Rust e TypeScript:

- **O cancelamento de um escopo em volta do escudo** também espera. Mas se o workflow já saiu de um
  escopo, o `cancel()` do próprio escopo alcança suas etapas, também no escudo.
- **Depois do escudo,** o cancelamento chega na próxima etapa que o workflow espera. Ele para todas
  as etapas abertas que abrange, inclusive as iniciadas no escudo. Se essa etapa for a primeira de
  uma limpeza, a limpeza não começa; por isso, dê a ela um escudo próprio.

Se uma etapa precisa começar imediatamente no escudo, ou continuar depois dele, coloque-a em um
escopo protegido:

| | Um escopo protegido |
| --- | --- |
| PHP | `$context->cancellationScope($body, shieldParent: true)` |
| Python | `yield from ctx.cancellation_scope(body, shield_parent=True)` |
| Rust | `ctx.cancellation_scope(true, body).await` |
| TypeScript | `ctx.cancellationScope(body, { shieldParent: true })` |

## Examine um workflow cancelado {#status-and-history}

`dw debug workflow <workflow-id>` e o Waterline mostram o que foi cancelado,
quais atividades confirmaram e como a limpeza terminou. No histórico, procure
`CooperativeCancellationRequested` e `CooperativeCancellationDelivered`. Se o
segundo estiver faltando, a limpeza nunca rodou.

**Um cancelamento pode chegar tarde demais.** Se o workflow termina ou falha antes de receber o
cancelamento, vale o próprio fim dele: a execução fica `completed` com o resultado, ou `failed`.
`dw workflow:describe <workflow-id>` diz então quando o cancelamento foi pedido e por quê.
