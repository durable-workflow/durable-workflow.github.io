---
sidebar_position: 16
title: Cancelar e terminar
description: Encerre uma execução de workflow como cancelada ou terminada, ou solicite antes uma limpeza cooperativa, com as regras do Durable Workflow Server e os clientes e o código de workflow dos SDKs de Go, PHP, Python, Rust e TypeScript.
tags:
  - cancellation
  - termination
  - workflows
keywords:
  - cancelar workflow
  - terminar workflow
  - cancelamento cooperativo
---

import Tabs from '@theme/Tabs';
import TabItem from '@theme/TabItem';

# Cancelar e terminar {#cancel-and-terminate}

O Server oferece três maneiras de parar um workflow em execução:

- **Cancelar** encerra a execução imediatamente com o status `cancelled`.
- **Terminar** encerra a execução imediatamente com o status `terminated`.
- **Solicitar cancelamento** mantém a execução aberta e deixa o código de
  workflow fazer a limpeza antes que a execução seja encerrada como
  `cancelled`, dentro de um prazo de limpeza.

Cancelar e terminar nunca retomam o código de workflow: nenhum bloco catch,
bloco `finally` ou compensação é executado. Use uma solicitação de
cancelamento quando o workflow precisar desfazer trabalho antes.

## O que o Server registra {#what-the-server-records}

Cancelar e terminar são comandos duráveis em
`POST /api/workflows/{workflowId}/cancel` e `.../terminate`, que atuam sobre a
execução atual do workflow. Um `reason` opcional, de no máximo 1.000
caracteres, é armazenado com o comando e com os eventos de histórico. Quando o
Server aceita o comando, ele encerra a execução em uma única transação:

1. Registra o comando e um evento `CancelRequested` ou `TerminateRequested`
   com o motivo.
2. Cancela as tarefas de workflow abertas da execução, suas atividades
   abertas (com `ActivityCancelled`) e seus temporizadores pendentes (com
   `TimerCancelled`).
3. Registra uma falha com a categoria `cancelled` ou `terminated`, define o
   status e o motivo de encerramento da execução como `cancelled` ou
   `terminated` e acrescenta um evento terminal `WorkflowCancelled` ou
   `WorkflowTerminated` com o ID da falha e o motivo.
4. Encerra as atualizações pendentes, aplica a política de encerramento do
   pai a cada filho aberto e resolve o pai da execução com `ChildRunCancelled`
   ou `ChildRunTerminated`.

Cancelar a execução de uma atividade não desfaz o que a atividade já fez em
outro sistema. O worker da atividade fica sabendo disso no seu próximo
heartbeat.

### Quando o Server recusa {#when-the-server-refuses}

| Caso | Resposta |
| --- | --- |
| Não há workflow com esse ID no namespace | `404` com o motivo `instance_not_found` |
| A execução atual já está encerrada | `409` com `outcome: rejected_not_active` e `rejection_reason: run_not_active`; a rejeição ainda é registrada como comando |
| Um comando direcionado a uma execução nomeia uma execução que não é mais a atual | `409` com o motivo `historical_run_command_rejected` |
| O motivo tem mais de 1.000 caracteres | `422` com o motivo `invalid_cancellation_reason` |

### Direcione a uma execução {#run-targeted-commands}

`POST /api/workflows/{workflowId}/runs/{runId}/cancel` e `.../terminate`
só atuam se `runId` ainda for a execução atual. Use-os quando uma execução
puder ter continuado como novo desde que você leu o ID dela, para que o
comando nunca atinja por acidente uma execução mais recente.

## Cancele ou termine uma execução {#cancel-or-terminate}

Cada exemplo encerra a execução atual de `order-42` com um motivo.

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

Um handle de Go seleciona uma execução, então `Cancel` e `Terminate` são
direcionados à execução: `client.SelectWorkflow` resolve a execução atual, e
`client.SelectRun` vincula um ID de execução conhecido. Cada um retorna um
recibo com o `CommandID` do comando.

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

Passe um ID de execução como segundo argumento de `workflowHandle()` e chame
`cancelSelectedRun()` ou `terminateSelectedRun()` para direcionar o comando a
essa execução.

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

`cancel_workflow_run` e `terminate_workflow_run` são direcionados a uma
execução.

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

Passe um ID de execução como segundo argumento de `client.handle()` para
direcionar o comando a essa execução.

</TabItem>
</Tabs>

A CLI tem os mesmos comandos: `dw workflow:cancel` e `dw workflow:terminate`.

## Solicite cancelamento com limpeza {#request-cancellation}

`POST /api/workflows/{workflowId}/runs/{runId}/request-cancellation` pede à
execução que faça a limpeza e pare. O corpo aceita um `reason` e um
`cleanup_timeout_seconds` de 1 a 3.600, com padrão de 600. A primeira
solicitação devolve `202`; uma repetição devolve `200` com o ID e o prazo da
solicitação original, e não o estende.

A execução continua aberta. O Server entrega a solicitação ao código de
workflow na sua próxima espera durável e, até a execução ser encerrada, aceita
apenas comandos de limpeza: atividades, temporizadores, atividades locais,
efeitos colaterais e a conclusão ou falha do workflow. Seja qual for a reação
do código de workflow, retornar, relançar ou falhar, a execução é encerrada
como `cancelled`. Se o prazo de limpeza passar antes, o próprio Server a
encerra como `cancelled`. Um cancelamento ou término posterior ainda a encerra
imediatamente.

Os workers que executam o workflow precisam suportar cancelamento cooperativo:
os SDKs de Go, PHP, Python, Rust e TypeScript suportam, sendo que os workers de
PHP, Python e Rust precisam habilitá-lo explicitamente. Consulte
[Cancelamento cooperativo](../polyglot/cancellation.md) para a capacidade, as
políticas de filhos e de atividades e os escopos de cancelamento.

| SDK | Solicitação a partir do cliente |
| --- | --- |
| Go | `handle.RequestCancellation(ctx, client.CancellationOptions{Reason: "...", CleanupTimeout: 5 * time.Minute})` |
| PHP | `$client->workflowHandle($id)->requestCancellation('...', 300)` |
| Python | `await client.get_workflow_handle(id).request_cancellation(reason="...", cleanup_timeout_seconds=300)` |
| Rust | `client.request_workflow_cancellation(id, CooperativeCancellationOptions::new().reason("...").cleanup_timeout_seconds(300))` |
| TypeScript | `await client.handle(id).requestCancellation('...', { cleanupTimeoutSeconds: 300 })` |

## Limpeza protegida após uma solicitação de cancelamento {#protected-cleanup}

O código de workflow recebe a solicitação como um erro na chamada durável que
está aguardando. Capture-o, execute a limpeza e depois relance-o. Cada exemplo
libera o estoque reservado quando o envio é cancelado.

A limpeza não pode usar todos os passos. Um grupo paralelo, um novo workflow filho e
alguns outros são recusados, e o restante da limpeza se perde. Consulte
[O que a limpeza pode usar](../polyglot/cancellation.md#cleanup-steps).

Se a execução é cancelada enquanto o workflow espera dentro de um escopo de
cancelamento, uma chamada de limpeza comum depois do escopo nunca começa.
Consulte
[Fazer a limpeza em torno de um escopo](../polyglot/cancellation.md#cleanup-around-scope).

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

O `*workflow.CancellationError` carrega o ID, o motivo e o prazo de limpeza
da solicitação. As chamadas duráveis feitas depois dele funcionam normalmente
até o prazo.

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

Dentro de `cancellationShield()`, as chamadas duráveis são executadas em vez
de receberem a solicitação novamente. O worker precisa habilitar o
cancelamento cooperativo.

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

`WorkflowCancelled` deriva de `BaseException`, então `except Exception` não o
captura por acidente.

</TabItem>
<TabItem value="rust" label="Rust">

```rust
use durable_workflow::{json, Error, Worker};

pub fn register(worker: &mut Worker) {
    worker.register_workflow("orders.ship-order", |ctx, input| async move {
        let order_id = input.get(0).cloned().unwrap_or_default();
        match ctx.activity("orders.ship", json!([order_id.clone()])).await {
            Err(Error::WorkflowCancellationRequested(request)) => {
                let _shield = ctx.cancellation_shield()?;
                ctx.activity("inventory.release", json!([order_id])).await?;
                Err(Error::WorkflowCancellationRequested(request))
            }
            other => other,
        }
    });
}
```

Mantenha o guard do escudo vivo durante as chamadas de limpeza. O worker
precisa ser construído com `.cooperative_cancellation(true)`.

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

Um cancelamento de execução chega como um `CancelledError` cujo `scopeId` é
`'root'`, e `ctx.signal` é abortado ao mesmo tempo.

</TabItem>
</Tabs>

O prazo de limpeza continua valendo dentro de um escudo, e terminar e os
timeouts de workflow continuam encerrando a execução. Consulte
[Sagas](./sagas.md) para compensação e
[Timeouts](./timeouts.md#timeout-cleanup) para a limpeza iniciada por um
prazo.

## Status e histórico {#status-and-history}

Os dois resultados contam como falhas nos filtros de listagem; o status bruto
e o motivo de encerramento os diferenciam:

| | Cancelar | Terminar |
| --- | --- | --- |
| Status e motivo de encerramento da execução | `cancelled` | `terminated` |
| Grupo de status | `failed` | `failed` |
| Categoria de falha | `cancelled` | `terminated` |
| O código de workflow é executado antes | Não | Não |
| Atividades e temporizadores abertos | Cancelados | Cancelados |
| Histórico | `CancelRequested`, depois `WorkflowCancelled` | `TerminateRequested`, depois `WorkflowTerminated` |
| O pai vê | `ChildRunCancelled` | `ChildRunTerminated` |

O histórico de uma execução cancelada fica assim:

```text
WorkflowStarted
... workflow progress ...
CancelRequested       reason, when supplied
ActivityCancelled     one per open activity
TimerCancelled        one per pending timer
WorkflowCancelled     failure_id, failure_category, closed_reason, reason
```

O Waterline oferece cancelar e terminar na página de detalhes da execução e
mostra cada comando com seu motivo e seu resultado. Ler o resultado de uma
execução cancelada ou terminada lança o erro de cancelamento ou de término do
SDK; isso não reabre a execução.

Se você executa workflows com a biblioteca Laravel embarcada, consulte
[Migre uma aplicação Laravel para o modo de serviço](/docs/laravel-adoption/).
