---
sidebar_position: 12
title: Cancelar um workflow
description: Pare um workflow em execução imediatamente ou deixe que ele faça a limpeza antes, e cancele só uma parte dele, em Go, PHP, Python, Rust e TypeScript.
tags:
  - cancellation
  - cleanup
  - cancellation-scopes
keywords:
  - cancelar workflow
  - terminar workflow
  - solicitar cancelamento
  - escopo de cancelamento
  - limpeza
---

import Tabs from '@theme/Tabs';
import TabItem from '@theme/TabItem';

# Cancelar um workflow {#cancel-and-terminate}

| Você quer | Use | O código do workflow |
| --- | --- | --- |
| Deixar que ele desfaça o que fez e depois pare | [Solicitar o cancelamento](#request-cancellation) | Recebe um erro e pode fazer a limpeza |
| Pará-lo agora | [Cancelar ou terminar](#cancel-or-terminate) | Não roda mais |
| Parar uma parte e seguir em frente | [Um escopo de cancelamento](#cancellation-scopes) | Continua depois do escopo |

Em qualquer um desses casos, uma atividade que já está rodando fica sabendo no
próximo [heartbeat](./heartbeats.md). O que ela fez em outro sistema continua
feito.

## Solicite o cancelamento {#request-cancellation}

| SDK | Solicitação a partir do cliente |
| --- | --- |
| Go | `handle.RequestCancellation(ctx, client.CancellationOptions{Reason: "...", CleanupTimeout: 5 * time.Minute})` |
| PHP | `$client->workflowHandle($id)->requestCancellation('...', 300)` |
| Python | `await client.get_workflow_handle(id).request_cancellation(reason="...", cleanup_timeout_seconds=300)` |
| Rust | `client.request_workflow_cancellation(id, CooperativeCancellationOptions::new().reason("...").cleanup_timeout_seconds(300))` |
| TypeScript | `await client.handle(id).requestCancellation('...', { cleanupTimeoutSeconds: 300 })` |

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
            $context->cancellationShield(
                static fn () => $context->activity('inventory.release', [$orderId]),
            );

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
            with ctx.cancellation_shield():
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
                let _shield = ctx.cancellation_shield()?;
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

O workflow então termina como `cancelled`, não importa o que a limpeza devolva.

**Ative isso nos workers.** Os workers de Go e TypeScript sempre conseguem fazer
isso. Os outros precisam de uma configuração:

| SDK | Configuração |
| --- | --- |
| PHP | `enableCooperativeCancellation: true` para o worker. Rode pelo menos dois processos de worker, porque um processo faz uma tarefa de cada vez. |
| Python | `capabilities=["cooperative_cancellation"]` para o worker |
| Rust | `.cooperative_cancellation(true)` no worker |

### O que a limpeza pode fazer {#cleanup-steps}

- **Ela tem um limite de tempo,** de 10 minutos se você não definir outro, e de
  no máximo uma hora. Quando o tempo acaba, o Server termina o workflow.
  Solicitar uma segunda vez não o prorroga.
- **Ela pode usar** atividades, atividades locais, temporizadores, efeitos
  colaterais, memos, atributos de busca, marcadores de versão e sinais para
  outros workflows.
- **Ela não pode usar** um novo workflow filho, um grupo paralelo ou uma
  disputa, uma espera por um sinal ou uma condição, nem um novo escopo. O Server
  recusa uma etapa dessas, e o resto da limpeza se perde. Se a sua limpeza
  precisar de algo assim, coloque o trabalho em um escopo e cancele o escopo.

Uma [saga](./sagas.md) já faz suas etapas de compensação dessa maneira.

### O que acontece com uma atividade em execução {#activity-policies}

Cada atividade tem uma política de cancelamento nas opções:

| Política | A atividade | O workflow |
| --- | --- | --- |
| `try_cancel` (padrão) | Recebe o pedido para parar | Começa a limpeza imediatamente |
| `wait_cancellation_completed` | Recebe o pedido para parar | Espera a atividade parar e então começa a limpeza |
| `abandon` | Continua | Começa a limpeza imediatamente |

Use `wait_cancellation_completed` só quando todos os workers que executam esta
atividade estiverem com o cancelamento cooperativo ativado. Caso contrário,
ninguém confirma a parada, e a limpeza se perde. Os workflows filhos têm [suas
próprias políticas](./child-workflows.md#child-cancellation-policy).

:::caution Uma disputa que contém uma espera

Um workflow que espera por um grupo ou uma disputa com uma condição, um sinal ou
um workflow filho não recebe a solicitação. O Server o termina sem limpeza
quando o limite de tempo acaba.

Para esperar por uma condição com prazo, dê à condição um
[limite de tempo](./condition-waits.md#wait-with-a-time-limit) em vez de colocá-la em disputa
com um temporizador. Assim a solicitação chega.

Em vez de um grupo de condições, espere por uma única condição que verifique todas. Qualquer outra
disputa precisa de um escopo ao redor e da limpeza em um escudo, como no
[exemplo abaixo](#cleanup-around-scope). Isso funciona em PHP e Python, e em TypeScript sem workflows
filhos. Em Rust, uma disputa com uma condição só consegue isso até o workflow receber um sinal. Go
não tem disputas dentro de um escopo.

:::

## Cancele ou termine imediatamente {#cancel-or-terminate}

Os dois encerram o workflow imediatamente, junto com as atividades e os
temporizadores abertos. Nada do código dele roda mais, nem `finally` nem etapa
de compensação. A única diferença é o status, `cancelled` ou `terminated`.

<Tabs groupId="sdk-language">
<TabItem value="go" label="Go" default>

```go
package orders

import (
	"context"

	"go.durable-workflow.com/sdk/client"
)

func stopOrder(ctx context.Context, c *client.Client) error {
	handle, err := client.SelectWorkflow[any](ctx, c, "order-42")
	if err != nil {
		return err
	}
	_, err = handle.Cancel(ctx, client.CancelOptions{Reason: "Customer withdrew the order"})
	// or: _, err = handle.Terminate(ctx, client.TerminationOptions{Reason: "Duplicate order"})
	return err
}
```

</TabItem>
<TabItem value="php" label="PHP">

```php
<?php

use DurableWorkflow\Client;

function stopOrder(Client $client): void
{
    $handle = $client->workflowHandle('order-42');

    $handle->cancel('Customer withdrew the order');
    // or: $handle->terminate('Duplicate order');
}
```

</TabItem>
<TabItem value="python" label="Python">

```python
from durable_workflow import Client


async def stop_order(client: Client) -> None:
    handle = client.get_workflow_handle("order-42")
    await handle.cancel(reason="Customer withdrew the order")
    # or: await handle.terminate(reason="Duplicate order")
```

</TabItem>
<TabItem value="rust" label="Rust">

```rust
use durable_workflow::{Client, Result, WorkflowCommandOptions};

pub async fn stop_order(client: &Client) -> Result<()> {
    client
        .cancel_workflow(
            "order-42",
            WorkflowCommandOptions::new().reason("Customer withdrew the order"),
        )
        .await?;
    // or: client.terminate_workflow("order-42", WorkflowCommandOptions::new().reason("Duplicate order"))
    Ok(())
}
```

</TabItem>
<TabItem value="typescript" label="TypeScript">

```ts title="stop-order.ts"
import { Client } from '@durable-workflow/sdk/client';

export async function stopOrder(client: Client): Promise<void> {
  const handle = client.handle('order-42');
  await handle.cancel('Customer withdrew the order');
  // or: await handle.terminate('Duplicate order');
}
```

</TabItem>
</Tabs>

A CLI tem `dw workflow:cancel` e `dw workflow:terminate`, e o Waterline tem
botões para os dois. Informe um motivo. Ele aparece no histórico.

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
  como um erro. Capture-o fora do escopo e siga em frente.
- Não inicie novas etapas em um escopo cancelado. Faça a limpeza depois dele.
- Um escopo cancelado tem 30 segundos para terminar. Se os seus workers puderem
  ficar fora por mais tempo, passe a `cancel` um limite de limpeza maior. Depois
  desse tempo, o workflow fica travado.
- Cancelar um escopo também cancela os escopos dentro dele, exceto os
  protegidos.
- Um handler de atualização pode cancelar o escopo em que o workflow está
  esperando.

**Antes de usar escopos,** ative o cancelamento cooperativo em todos os workers
da fila de tarefas, como mostrado acima. Um worker que não consegue executar
escopos faz a tarefa falhar, e o workflow espera por um que consiga.

### Quando o workflow inteiro é cancelado dentro de um escopo {#cleanup-around-scope}

Nesse caso chegam dois erros: um na etapa dentro do escopo e outro na etapa
seguinte ao escopo. Sem cuidado, o segundo interrompe a sua limpeza antes de ela
começar. Um escudo o segura:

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
		_, cleanupErr := workflow.CallActivity(ctx, ReleaseStock, order)
		var second *workflow.CancellationError
		if errors.As(cleanupErr, &second) && second.ScopeID == "" {
			// The run's own cancellation arrived before the call started. Make it again.
			_, cleanupErr = workflow.CallActivity(ctx, ReleaseStock, order)
		}
		return "", errors.Join(err, cleanupErr)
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
            $context->cancellationShield(
                static fn () => $context->activity('inventory.release', [$orderId]),
            );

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
            with ctx.cancellation_shield():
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
                let _shield = ctx.cancellation_shield()?;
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
      await ctx.cancellationShield(() => ctx.activity(releaseStock, orderId));
    }
    throw error;
  }
});
```

</TabItem>
</Tabs>

Go não tem um escudo para isso. O exemplo repete a chamada de limpeza quando a
primeira é interrompida.

## Examine um workflow cancelado {#status-and-history}

`dw debug workflow <workflow-id>` e o Waterline mostram o que foi cancelado,
quais atividades confirmaram e como a limpeza terminou. No histórico, procure
`CooperativeCancellationRequested` e `CooperativeCancellationDelivered`. Se o
segundo estiver faltando, a limpeza nunca rodou.
