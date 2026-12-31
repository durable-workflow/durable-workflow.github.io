---
sidebar_position: 2
title: Consultas
description: Leia o estado de um workflow no Durable Workflow Server sem alterá-lo, com handlers de consulta em Go, PHP, Python, Rust e TypeScript e as regras de roteamento, timeout e recusa do Server.
tags:
  - queries
  - visibility
keywords:
  - consulta de workflow
  - handler de consulta
  - ler o estado do workflow
---

import Tabs from '@theme/Tabs';
import TabItem from '@theme/TabItem';

# Consultas {#queries}

Uma consulta faz uma pergunta nomeada a uma execução de workflow e devolve a
resposta. Ela não altera a execução e não acrescenta nada ao seu histórico.
Use uma consulta para mostrar o progresso de uma execução, como a etapa de um
pedido. Use um [sinal](./signals.md) ou uma [atualização](./updates.md) para
alterar a execução, e [atributos de busca](./search-attributes.md) para
encontrar execuções por um valor.

## O que o Server faz com uma consulta {#what-the-server-does-with-a-query}

Uma consulta é um `POST /api/workflows/{workflowId}/query/{queryName}` no
[plano de controle](../polyglot/server-api-reference.md#workflow-commands).
Ela se dirige à execução atual. A forma direcionada a uma execução,
`/api/workflows/{workflowId}/runs/{runId}/query/{queryName}`, se dirige a
qualquer execução retida, inclusive uma que foi fechada ou que fez
continue-as-new.

O Server não executa o código de workflow por conta própria. Ele:

1. verifica o nome e os argumentos contra o contrato de consultas registrado
   no evento `WorkflowStarted` da execução;
2. coloca uma tarefa de consulta de curta duração na fila de tarefas da
   execução;
3. espera que um worker que anuncia suporte a consultas e pode executar esse
   tipo de workflow faça o replay do histórico da execução e chame o handler;
4. devolve o resultado do handler como `result`, com `workflow_id`, `run_id`
   e `query_name`.

Uma consulta lê o histórico que o Server já confirmou. Um sinal ou uma
atualização que o Server aceitou, mas que o worker ainda não aplicou, não faz
parte da resposta. Nada é gravado na execução, então uma consulta nunca
aparece no histórico e nunca desperta o workflow.

O Server recusa uma consulta, ou a faz falhar, quando:

| Recusa | Status e `reason` |
| --- | --- |
| Não existe nenhum workflow, ou nenhuma execução com esse ID, no namespace. | `404`, `instance_not_found` |
| A execução declara consultas, mas não esta. | `404`, `rejected_unknown_query` |
| Os argumentos não correspondem aos parâmetros declarados da consulta. | `422`, `invalid_query_arguments`, com `validation_errors` |
| A retenção de histórico removeu o histórico da execução. | `409`, `query_history_unavailable` |
| Nenhum worker ativo da fila de tarefas da execução oferece suporte a consultas para este workflow. | `409`, `query_worker_unavailable` ou `query_worker_incompatible` |
| Nenhum lugar para outra consulta aberta ficou livre antes do timeout da consulta. Um namespace tem 16 em cada processo do Server. | `429`, `query_task_queue_full`; consulte [admissão na fila de tarefas](../polyglot/task-queue-admission.md) |
| Nenhum worker reivindicou a tarefa, ou o worker não respondeu, antes do timeout da consulta. | `504`, `query_task_not_claimed`, `query_worker_execution_timeout` ou `query_worker_timeout` |
| O handler lançou ou devolveu um erro. | `409`, o motivo de falha do worker, `query_rejected` por padrão, com sua mensagem |

O timeout da consulta é de `DW_QUERY_TASK_TIMEOUT` segundos, 45 por padrão. Ele
conta a partir da requisição e inclui a espera por um worker ou por um lugar. Enquanto nenhum worker compatível está
disponível, o Server continua tentando até o timeout antes de responder
`query_worker_unavailable`. Consulte
[Protocolo de worker e transporte de consultas](../polyglot/server-config-reference.md#worker-protocol-and-query-transport).

## Responda a uma consulta {#answer-a-query}

Cada exemplo responde a uma consulta `current-stage` no workflow
`orders.approval` e a chama a partir de um cliente.

<Tabs groupId="sdk-language">
<TabItem value="go" label="Go" default>

```go
package orders

import (
	"context"
	"errors"

	dw "go.durable-workflow.com/sdk"
	"go.durable-workflow.com/sdk/client"
	"go.durable-workflow.com/sdk/worker"
	"go.durable-workflow.com/sdk/workflow"
)

type Order struct{ ID string }

type Approval struct{ By string }

type Stage struct{ Name string }

type stageKey struct{}

var (
	ApproveOrder = dw.Workflow[Order, string]("orders.approval")
	Approve      = dw.Signal[Approval]("approve")
	CurrentStage = dw.Query[dw.Unit, Stage]("current-stage")
)

func Register(registry *worker.Registry) error {
	return errors.Join(
		worker.RegisterWorkflow(registry, ApproveOrder, func(ctx workflow.Context, order Order) (string, error) {
			stage := &Stage{Name: "waiting-for-approval"}
			ctx = workflow.WithValue(ctx, stageKey{}, stage)
			approval, err := workflow.AwaitSignal(ctx, Approve)
			if err != nil {
				return "", err
			}
			stage.Name = "approved"
			return approval.By, nil
		}),
		worker.RegisterSignal(registry, ApproveOrder, Approve, nil),
		worker.RegisterQuery(registry, ApproveOrder, CurrentStage, func(ctx workflow.ReadOnlyContext, _ dw.Unit) (Stage, error) {
			stage, ok := ctx.Value(stageKey{}).(*Stage)
			if !ok {
				return Stage{Name: "starting"}, nil
			}
			return *stage, nil
		}),
	)
}

func ReadStage(ctx context.Context, sdk *client.Client) (Stage, error) {
	handle, err := client.SelectWorkflow[string](ctx, sdk, "order-1042")
	if err != nil {
		return Stage{}, err
	}
	return client.Query(ctx, handle, CurrentStage, dw.Unit{})
}
```

O handler recebe um `workflow.ReadOnlyContext` com os valores que o workflow
reproduzido colocou no seu contexto. Ele não pode chamar atividades nem esperar.
Consulte [Consultas](https://go.durable-workflow.com/sdk/worker/#RegisterQuery)
na documentação do Go.

</TabItem>
<TabItem value="php" label="PHP">

```php
<?php

use DurableWorkflow\Attribute\Query;
use DurableWorkflow\Attribute\Signal;
use DurableWorkflow\Attribute\Workflow;
use DurableWorkflow\Client;
use DurableWorkflow\Worker\QueryContext;
use DurableWorkflow\Worker\WorkflowContext;

final class OrderApprovalWorkflow
{
    #[Workflow('orders.approval')]
    public function run(WorkflowContext $context, string $orderId): string
    {
        $context->waitCondition(
            static fn (): bool => $context->signals('approve') !== [],
            key: 'order-approved',
        );

        return $context->signals('approve')[0][0];
    }

    #[Signal('approve')]
    public function approve(string $approvedBy): void
    {
    }

    // Reads the run's committed history and returns the answer.
    #[Query('current-stage')]
    public function currentStage(QueryContext $context): string
    {
        foreach ($context->events('SignalReceived') as $event) {
            if (($event['payload']['signal_name'] ?? null) === 'approve') {
                return 'approved';
            }
        }

        return 'waiting-for-approval';
    }
}

$client = new Client(
    baseUri: getenv('DURABLE_WORKFLOW_SERVER_URL'),
    token: getenv('DURABLE_WORKFLOW_AUTH_TOKEN'),
);

$stage = $client->queryWorkflow('order-1042', 'current-stage');
```

Um método `#[Query]` é executado em uma nova instância da classe, não sobre o
estado do workflow reproduzido. Ele recebe um `QueryContext` com o ID e o
histórico confirmado da execução, e calcula sua resposta a partir deles.
`Worker::registerQuery()` acrescenta um handler de consulta sem atributo.
Consulte [Resultados de consulta com valores
binários](https://php.durable-workflow.com/build/messages/#return-bytes-from-a-query)
na documentação do PHP.

</TabItem>
<TabItem value="python" label="Python">

```python
from durable_workflow import Client, workflow


@workflow.defn(name="orders.approval")
class OrderApproval:
    def __init__(self) -> None:
        self.stage = "waiting-for-approval"
        self.approved_by: str | None = None

    @workflow.signal("approve")
    def approve(self, approved_by: str) -> None:
        self.approved_by = approved_by
        self.stage = "approved"

    # Runs against state rebuilt by replaying the run's history.
    @workflow.query("current-stage")
    def current_stage(self) -> str:
        return self.stage

    def run(self, ctx: workflow.WorkflowContext, order_id: str):
        yield ctx.wait_condition(lambda: self.approved_by is not None, key="order-approved")
        return self.approved_by


async def read_stage(client: Client) -> str:
    receipt = await client.query_workflow("order-1042", "current-stage")
    return receipt["result"]
```

Um método `@workflow.query` é executado na instância do workflow depois que o
worker faz o replay da execução, então lê os mesmos atributos que o código de
workflow. Ele não pode alterá-los. Consulte
[Sinais, consultas e atualizações](https://python.durable-workflow.com/guides/messages/)
na documentação do SDK de Python.

</TabItem>
<TabItem value="rust" label="Rust">

```rust
use durable_workflow::{json, Client, QueryContext, Worker};

fn register(worker: &mut Worker) -> durable_workflow::Result<()> {
    worker.register_workflow("orders.approval", |ctx, _input| async move {
        let approval = ctx.next_signal("approve").await?;
        Ok(approval[0].clone())
    });
    worker.declare_workflow_signal::<(String,)>("orders.approval", "approve")?;
    // Runs against the run's replayed history and returns the answer.
    worker.register_query("orders.approval", "current-stage", |ctx: QueryContext, _args| async move {
        let stage = if ctx.signals("approve").is_empty() { "waiting-for-approval" } else { "approved" };
        Ok(json!(stage))
    });
    Ok(())
}

async fn read_stage(client: &Client) -> durable_workflow::Result<()> {
    let stage = client.query_workflow("order-1042", "current-stage", json!([])).await?;
    println!("{stage}");
    Ok(())
}
```

Um handler de `register_query` recebe um `QueryContext` com a entrada da
execução, seus sinais confirmados e seu histórico. `register_replayed_query`,
por sua vez, faz o replay do workflow até um valor de estado que o handler lê.
Consulte [Listas de workflows e
histórico](https://rust.durable-workflow.com/durable_workflow/guide/operations/index.html#find-runs-and-read-their-history)
na documentação do Rust.

</TabItem>
<TabItem value="typescript" label="TypeScript">

```ts title="queries.ts"
import { Client } from '@durable-workflow/sdk/client';
import { defineQuery, defineSignal, defineWorkflow } from '@durable-workflow/sdk/workflow';

export const approve = defineSignal<[approvedBy: string]>('approve');
export const currentStage = defineQuery<[], string>('current-stage');

export const orderApproval = defineWorkflow(
  'orders.approval',
  async (ctx, orderId: string) => {
    let stage = 'waiting-for-approval';
    ctx.setQueryHandler(currentStage, () => stage);
    const [approvedBy] = await ctx.waitForSignal(approve);
    stage = 'approved';
    return approvedBy;
  },
  { signals: [approve], queries: [currentStage] },
);

const client = new Client({
  endpoint: process.env.DURABLE_WORKFLOW_SERVER_URL ?? 'http://localhost:8080',
  token: process.env.DURABLE_WORKFLOW_AUTH_TOKEN,
});
const stage = await client.handle<string>('order-1042').query(currentStage);
```

O handler lê as variáveis do workflow reproduzido e devolve sua resposta de
forma síncrona. Ele não pode alterar o estado. Um handler que falha lança
`WorkflowQueryFailedError` no cliente. Consulte
[`ctx.setQueryHandler()`](https://typescript.durable-workflow.com/api/sdk/workflow/WorkflowContext/#setqueryhandler) na referência da API de TypeScript.

</TabItem>
</Tabs>

## Suporte a consultas por SDK {#query-support-by-sdk}

| Operação | Go | PHP | Python | Rust | TypeScript |
| --- | --- | --- | --- | --- | --- |
| O handler lê o estado do workflow reproduzido | Sim, por meio de valores do contexto | Não; ele lê o histórico confirmado | Sim | Com `register_replayed_query` | Sim |
| O handler lê o histórico confirmado | Não | `QueryContext` | Não | `QueryContext` | Não |
| Consultar uma execução específica | `client.SelectRun` | Argumento `runId` | Não; apenas a execução atual | `query_workflow_run` | Não; apenas a execução atual |

## Escreva um handler de consulta {#write-a-query-handler}

- Mantenha o handler rápido e sem efeitos colaterais. Ele é executado em um
  worker, durante uma tarefa de curta duração, possivelmente muitas vezes.
- Um handler não pode iniciar atividades, temporizadores nem outras operações
  duráveis, e nada do que ele faz é registrado.
- Devolva apenas o que quem chama precisa. A resposta trafega no
  [envelope de payload](../polyglot/avro-value-protocol.md) como os outros
  valores.
- Declare a consulta. Quando a execução declara alguma consulta, o Server
  recusa os nomes que ela não declara. Valem as declarações do worker que concluiu
  a última tarefa de workflow da execução. Assim, uma consulta que um worker novo
  acrescenta fica disponível quando esse worker conclui uma tarefa da execução.

Uma consulta lê a execução por meio de um worker. Para filtrar ou listar
muitas execuções, registre o valor como um
[atributo de busca](./search-attributes.md), e use
[Status do workflow](../defining-workflows/workflow-status.md) para o status
de uma execução.
