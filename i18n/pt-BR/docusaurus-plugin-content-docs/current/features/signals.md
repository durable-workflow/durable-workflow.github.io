---
sidebar_position: 1
title: Sinais
description: Envie um sinal a um workflow em execução no Durable Workflow Server, e declare, espere e trate esse sinal no código de workflow em Go, PHP, Python, Rust e TypeScript.
tags:
  - commands
  - signals
  - human-in-the-loop
keywords:
  - sinais de workflow
  - comando de sinal
  - workflow com intervenção humana
---

import Tabs from '@theme/Tabs';
import TabItem from '@theme/TabItem';

# Sinais {#signals}

Um sinal entrega uma entrada nomeada a um workflow em execução. Quem chama
recebe uma resposta assim que o Server registra o sinal; a chamada não espera
que o código de workflow aja sobre ele. Use sinais para eventos externos, como
uma aprovação, um pedido cancelado ou um job externo concluído. Use uma
[atualização](./updates.md) quando quem chama precisar de um resultado, e um
[fluxo de mensagens](./message-streams.md) para uma série repetida e ordenada
de entradas.

## O que o Server registra e recusa {#what-the-server-records-and-refuses}

Um sinal é um `POST /api/workflows/{workflowId}/signal/{signalName}` no
[plano de controle](../polyglot/server-api-reference.md#workflow-commands). Ele
se dirige à execução atual do workflow. A forma direcionada a uma execução,
`/api/workflows/{workflowId}/runs/{runId}/signal/{signalName}`, só é admitida
enquanto essa execução for a atual.

Quando o Server aceita um sinal, ele registra, em uma única transação:

- um comando de sinal com seus argumentos, sua sequência de comando e o
  principal autenticado;
- um registro de sinal com status `received`;
- um evento `SignalReceived` no histórico da execução.

A resposta traz `outcome: "signal_received"` e o `command_id`. Isso confirma
que o sinal é durável. Não confirma que o código de workflow o processou.

O Server recusa um sinal quando:

| Recusa | Status e `reason` |
| --- | --- |
| Não existe nenhum workflow com esse ID no namespace. | `404`, `instance_not_found` |
| A requisição indica uma execução que não é mais a atual. | `409`, `historical_run_command_rejected` |
| A execução atual foi fechada. | `409`, `run_not_active` |
| O contrato registrado da execução não declara o nome do sinal. | `404`, `unknown_signal` |
| Os argumentos não correspondem aos parâmetros declarados do sinal. | `422`, `invalid_signal_arguments`, com `validation_errors` |
| A execução já contém `pending_signal_count` sinais não aplicados, ou os argumentos são maiores que `payload_size`. | `409`, `structural_limit_exceeded`; consulte [limites estruturais](../constraints/structural-limits.md#pending-signals-and-updates) |
| O nome é `__durable_workflow_message_stream`, que o transporte de [fluxos de mensagens](./message-streams.md) usa. | `422`, `runtime_reserved_signal` |
| O nome está vazio, tem mais de 255 bytes ou contém um caractere de controle. | `422`, com o campo que falhou |
| O `request_id` já identifica outro comando. | `409`, `request_id_conflict`; consulte [chaves de comando](#retry-with-the-same-command-key) |

Um sinal recusado não acrescenta nenhum evento ao histórico. As recusas por
execução fechada, sinal desconhecido e argumento inválido são mantidas como
comandos rejeitados, com `outcome` definido como `rejected_not_active`,
`rejected_unknown_signal` ou `rejected_invalid_arguments`. Uma recusa por
limite é mantida como um comando rejeitado com o motivo
`structural_limit_exceeded`.

Um worker declara os nomes de sinal de cada tipo de workflow quando se
registra. O Server registra esse contrato no evento `WorkflowStarted` da
execução, de modo que uma execução mantém as declarações com que começou. Uma
execução iniciada antes que algum worker declarasse seu contrato admite
qualquer nome de sinal.

## Declare, espere e envie um sinal {#declare-wait-for-and-send-a-signal}

Cada exemplo declara um sinal `approve` no workflow `orders.approval`, espera
por ele no código de workflow e o envia a partir de um cliente com um ID de
requisição.

<Tabs groupId="sdk-language">
<TabItem value="go" label="Go" default>

```go
package orders

import (
	"context"

	dw "go.durable-workflow.com/sdk"
	"go.durable-workflow.com/sdk/client"
	"go.durable-workflow.com/sdk/worker"
	"go.durable-workflow.com/sdk/workflow"
)

type Order struct{ ID string }

type Approval struct{ By string }

var (
	ApproveOrder = dw.Workflow[Order, string]("orders.approval")
	Approve      = dw.Signal[Approval]("approve")
)

func Register(registry *worker.Registry) error {
	err := worker.RegisterWorkflow(registry, ApproveOrder, func(ctx workflow.Context, order Order) (string, error) {
		approval, err := workflow.AwaitSignal(ctx, Approve)
		if err != nil {
			return "", err
		}
		return order.ID + " approved by " + approval.By, nil
	})
	if err != nil {
		return err
	}
	// Declares the signal, so the Server admits it for this workflow type.
	return worker.RegisterSignal(registry, ApproveOrder, Approve, func(workflow.Context, Approval) error { return nil })
}

func SendApproval(ctx context.Context, sdk *client.Client) (client.SignalReceipt, error) {
	handle, err := client.SelectWorkflow[string](ctx, sdk, "order-1042")
	if err != nil {
		return client.SignalReceipt{}, err
	}
	return client.SignalWithRequestID(ctx, handle, Approve, Approval{By: "Ada"}, "approve-order-1042")
}
```

`workflow.AwaitSignal` devolve a próxima entrada do sinal, inclusive uma que
chegou antes. A entrada de um sinal é uma struct. `client.Signal` envia um
sinal sem ID de requisição, e `client.PrepareSignal` salva um sinal com chave
para que outro processo possa tentá-lo de novo. Consulte
[Sinais](../polyglot/go.md#signals) no guia do SDK de Go.

</TabItem>
<TabItem value="php" label="PHP">

```php
<?php

use DurableWorkflow\Attribute\Signal;
use DurableWorkflow\Attribute\Workflow;
use DurableWorkflow\Client;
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
        [$approvedBy] = $context->signals('approve')[0];

        return "{$orderId} approved by {$approvedBy}";
    }

    // Declares the signal and its argument for the Server. It is never called.
    #[Signal('approve')]
    public function approve(string $approvedBy): void
    {
    }
}

$client = new Client(
    baseUri: getenv('DURABLE_WORKFLOW_SERVER_URL'),
    token: getenv('DURABLE_WORKFLOW_AUTH_TOKEN'),
);

$receipt = $client->signalWorkflow(
    'order-1042',
    'approve',
    ['Ada'],
    requestId: 'approve-order-1042',
);
```

Um método `#[Signal]` declara o nome e os parâmetros do sinal. O código de
workflow lê, com `$context->signals()`, os argumentos dos sinais que a
execução aplicou, em ordem de chegada. `Worker::declareSignal()` declara um
sinal para um workflow registrado com `registerWorkflow()`. Consulte
[Ciclo de vida, atualizações, agendamentos e visibilidade](../polyglot/php.md#lifecycle-updates-schedules-and-visibility)
no guia do SDK de PHP.

</TabItem>
<TabItem value="python" label="Python">

```python
from durable_workflow import Client, workflow


@workflow.defn(name="orders.approval")
class OrderApproval:
    def __init__(self) -> None:
        self.approved_by: str | None = None

    @workflow.signal("approve")
    def approve(self, approved_by: str) -> None:
        self.approved_by = approved_by

    def run(self, ctx: workflow.WorkflowContext, order_id: str):
        yield ctx.wait_condition(lambda: self.approved_by is not None, key="order-approved")
        return f"{order_id} approved by {self.approved_by}"


async def send_approval(client: Client) -> None:
    receipt = await client.signal_workflow(
        "order-1042", "approve", args=["Ada"], request_id="approve-order-1042",
    )
    print(receipt["outcome"])
```

Um método `@workflow.signal` é executado em todo replay, na ordem do
histórico, e altera o estado em memória do workflow. Ele precisa ser síncrono
e não pode agendar trabalho durável. `handle.signal()` envia a mesma
requisição a partir de um handle de workflow. Consulte
[Sinais, consultas e atualizações](../polyglot/python.md#signals-queries-and-updates)
no guia do SDK de Python.

</TabItem>
<TabItem value="rust" label="Rust">

```rust
use durable_workflow::{json, Client, Worker};

fn register(worker: &mut Worker) -> durable_workflow::Result<()> {
    worker.register_workflow("orders.approval", |ctx, input| async move {
        let order_id = input[0].as_str().unwrap_or_default().to_owned();
        // Returns the next "approve" signal, including one sent before this call.
        let approval = ctx.next_signal("approve").await?;
        let approved_by = approval[0].as_str().unwrap_or_default().to_owned();
        Ok(json!(format!("{order_id} approved by {approved_by}")))
    });
    // Declares the signal, so the Server admits it for this workflow type.
    worker.declare_workflow_signals("orders.approval", &["approve"])
}

async fn send_approval(client: &Client) -> durable_workflow::Result<()> {
    let receipt = client
        .signal_workflow_with_request_id("order-1042", "approve", ["Ada"], "approve-order-1042")
        .await?;
    println!("{}", receipt["outcome"]);
    Ok(())
}
```

`ctx.next_signal()` devolve cada sinal de um nome uma única vez, em ordem de
chegada. `ctx.wait_signal()` espera apenas por um sinal enviado depois que a
espera começa, e `ctx.signals()` devolve todos os sinais de um nome para um
predicado de `wait_condition!`. Consulte
[Leia sinais em ordem de chegada](../polyglot/rust.md#next-signal) no guia do
SDK de Rust.

</TabItem>
<TabItem value="typescript" label="TypeScript">

```ts title="signals.ts"
import { Client } from '@durable-workflow/sdk/client';
import { defineSignal, defineWorkflow } from '@durable-workflow/sdk/workflow';

export const approve = defineSignal<[approvedBy: string]>('approve');

export const orderApproval = defineWorkflow(
  'orders.approval',
  async (ctx, orderId: string) => {
    const [approvedBy] = await ctx.waitForSignal(approve);
    return `${orderId} approved by ${approvedBy}`;
  },
  { signals: [approve] },
);

const client = new Client({
  endpoint: process.env.DURABLE_WORKFLOW_SERVER_URL ?? 'http://localhost:8080',
  token: process.env.DURABLE_WORKFLOW_AUTH_TOKEN,
});
await client.handle<string>('order-1042').signal(approve, 'Ada');
```

`ctx.setSignalHandler()` trata cada sinal de um nome que chega fora de uma
espera de `waitForSignal()`. `handle.signal()` envia um ID de requisição
aleatório, e `handle.signalWithOptions()` aceita o seu próprio, então uma nova
tentativa com a mesma chave registra o sinal uma única vez. Consulte
[Sinais](../polyglot/typescript.md#signals) no guia do SDK de TypeScript.

</TabItem>
</Tabs>

Se uma espera tem prazo, mantenha um worker em execução: sem isso, o prazo pode
vencer a disputa mesmo que o sinal chegue a tempo. Consulte [Sinal +
temporizador](./signal+timer.md).

## Suporte a sinais por SDK {#signal-support-by-sdk}

| Operação | Go | PHP | Python | Rust | TypeScript |
| --- | --- | --- | --- | --- | --- |
| Declarar um sinal | `worker.RegisterSignal` | `#[Signal]`, `declareSignal()` | `@workflow.signal` | `declare_workflow_signals` | `signals` em `defineWorkflow` |
| Esperar no código de workflow | `AwaitSignal`, `AwaitCondition` | `waitCondition()` sobre `signals()` | `wait_condition()` | `next_signal`, `wait_signal`, `wait_condition!` | `waitForSignal()`, `condition()` |
| Handler que altera o estado | Para esperas de `AwaitCondition` | Não; o código lê `signals()` | `@workflow.signal` | Não; o código lê `signals()` | `setSignalHandler()` |
| Enviar com um ID de requisição | Sim | Sim | Sim | Sim | Sim |
| [Signal-with-start](#signal-with-start) | Sim | Sim | Sim | Sim | Sim |
| [Sinalizar outro workflow](#signal-another-workflow) | Sim | Sim | Sim | Sim | Sim |

## Entrega, fechamento e continue-as-new {#acceptance-and-closure}

O Server guarda um sinal aceito até que o código de workflow o consuma. Um
sinal que chega enquanto o workflow espera por uma atividade, um temporizador
ou um workflow filho permanece pendente, e o SDK o entrega à próxima espera ou
handler de sinal. Os sinais de uma execução são entregues na ordem em que o
Server os aceitou.

### Quando um sinal inicia uma tarefa de workflow {#when-a-signal-starts-a-workflow-task}

Um sinal ganha uma tarefa de workflow própria somente quando a execução não
tem nenhuma tarefa de workflow pronta ou em andamento e o sinal pode fazer a
execução avançar: a execução está em uma espera de condição cujo timeout ainda
não disparou, espera esse sinal pelo nome ou declara esse sinal no seu
contrato de workflow. Caso contrário, o sinal aguarda a próxima tarefa da
execução, por exemplo a que vem depois do resultado de uma atividade. Workers
externos encontram as regras exatas, e os campos de retomada da tarefa, em
[Quando um sinal cria uma tarefa de workflow](../polyglot/worker-protocol.md#signal-delivery-tasks).

Uma execução não é fechada por uma conclusão enquanto um sinal que ela recebeu
ainda não teve sua vez de entrega. O Server mantém a execução aberta e dá ao
worker uma nova tarefa com esse sinal, e o código de workflow decide de novo.
Um sinal ainda não aplicado quando a execução é fechada, por exemplo depois de
uma falha, de um cancelamento ou de um timeout, recebe status `rejected`,
motivo `run_closed_before_signal_applied` e um evento de histórico
`SignalRejected`. O recibo `signal_received` anterior continua válido. Use uma
[atualização](./updates.md) quando quem chama precisar saber que o workflow
aplicou a entrada.

Quando uma execução faz continue-as-new, os sinais recebidos que ela não
aplicou passam para a nova execução na ordem original, com seus argumentos, se
foram enviados ao ID do workflow e a execução os declara. Um sinal enviado a
um ID de execução específico fica com essa execução. Consulte
[Continuar como novo](./continue-as-new.md).

## Inicie e sinalize em uma única operação {#signal-with-start}

Signal-with-start inicia o workflow, ou reutiliza sua execução aberta, e
registra o sinal nessa execução em uma única transação do Server. Um início
separado seguido de um sinal deixa uma janela em que a execução pode ser
fechada e o sinal, recusado. O recurso exige Native Server 3.15.0 ou
posterior. Os clientes de Go, PHP, Python, Rust e TypeScript o oferecem;
consulte [Signal-with-start](../polyglot/workflow-signals.md#signal-with-start)
para as chamadas, as políticas de duplicidade e de execução fechada e as
recusas.

## Sinalize outro workflow {#signal-another-workflow}

O código de workflow em Go, PHP, Python, Rust e TypeScript pode sinalizar
outro workflow do seu namespace com um comando de workflow. O histórico de
quem envia registra a requisição e seu resultado, e o replay nunca envia o
sinal de novo. Consulte
[Sinalize outro workflow](../polyglot/workflow-signals.md#signal-another-workflow).

## Fronteira de namespace {#namespace-boundary}

Um sinal se dirige a um workflow no namespace do cliente. Mudar o ID do
workflow ou a fila de tarefas não alcança outro namespace. Use uma
[operação de serviço](../polyglot/service-operations.md) para trabalho
publicado em outro namespace.

## Evolua o payload de um sinal {#evolve-a-signal-payload}

Os argumentos do sinal são registrados no histórico, e o replay os lê de novo
com o código de workflow atual. Mantenha o código capaz de ler todos os
formatos que as execuções abertas registraram:

- Envie um único argumento map quando o payload for crescer, e acrescente um
  campo como `schema_version`. Um remetente mais novo pode acrescentar uma
  chave opcional, e um leitor mais antigo a ignora. Não use uma chave ignorada
  para nada que altere autorização ou comportamento de negócio.
- Mantenha estáveis os campos obrigatórios e seu significado. Decida se uma
  chave ausente e um null explícito significam a mesma coisa.
- O Server verifica apenas os parâmetros declarados: a quantidade e os tipos
  externos. Ele não valida campos dentro de um map. O código de workflow os
  verifica e pode devolver ou registrar uma recusa própria.
- Uma execução mantém as declarações de sinal registradas quando começou. Um
  worker que declara um novo parâmetro de nível superior não altera o que uma
  execução aberta admite. Em vez disso, acrescente uma chave dentro do map
  existente, ou dê à mudança um novo nome de sinal.

Os argumentos usam o [envelope Avro Value](../polyglot/avro-value-protocol.md)
compartilhado, então um map enviado por um cliente de PHP é lido da mesma
forma em um workflow de Go, Python, Rust ou TypeScript. Um campo de versão da
aplicação não é um registro de schemas. Para mudanças no próprio código de
workflow, consulte [Versionamento](./versioning.md).

## Depois de uma resposta incerta {#after-an-uncertain-response}

Um timeout ou uma resposta perdida pode acontecer depois que o Server aceitou
um sinal. Uma resposta posterior `run_not_active` ou `instance_not_found`
descreve a requisição posterior, não a original. Verificar o status antes de
enviar também deixa uma janela em que a execução pode ser fechada ou fazer
continue-as-new.

Guarde o ID do workflow, o nome do sinal, os argumentos e o ID de requisição
originais enquanto investiga. Não inicie um workflow substituto só porque uma
nova tentativa foi recusada.

### Tente de novo com a mesma chave de comando {#retry-with-the-same-command-key}

Um ID de requisição torna a própria nova tentativa segura. Escolha uma chave
por sinal lógico, como `approve-order-1042`, e salve-a no registro da sua
operação antes de enviar. Depois de uma resposta perdida, envie o mesmo sinal
de novo com a mesma chave, o mesmo nome, os mesmos argumentos e o mesmo alvo:

- O Server devolve o recibo original com `retained: true` e não registra
  nada. Isso também funciona depois que a execução foi fechada ou fez
  continue-as-new, enquanto o comando original estiver retido.
- A mesma chave com outro nome, outros argumentos ou outra execução alvo é
  recusada com `409` e `request_id_conflict`. Nada é registrado.
- As chaves têm de 1 a 255 caracteres Unicode e são comparadas exatamente. Um
  sinal sem chave é sempre um novo sinal.

Consulte [chaves de comando de sinal e de atualização](../polyglot/server-api-reference.md#command-keys)
para o contrato completo e a chamada de cada SDK. Um ID de requisição admite o
sinal uma única vez. Ele não faz com que as atividades que o sinal dispara
sejam executadas uma única vez; dê a elas sua própria
[idempotência](../constraints/idempotent-vs-deterministic.md).

## Identidade do remetente e autorização {#sender-identity-and-authorization}

As rotas de sinal exigem uma credencial `operator` ou `admin`. O Server
registra o principal autenticado no comando de sinal, separado dos argumentos.
Um argumento como `approvedBy` é dado da aplicação, não prova de quem enviou o
sinal. Imponha sua regra de negócio, como quem pode aprovar um pedido, em um
gateway confiável antes que ele encaminhe o sinal, e derive os campos de ator
do usuário autenticado desse gateway. Consulte
[Autorização e atribuição de sinais](../polyglot/namespace-auth-workers.md#signal-authorization-and-attribution).

## Páginas relacionadas {#related-pages}

- [Sinal + temporizador](./signal+timer.md) espera por um sinal com um prazo.
- [Esperas por condição](./condition-waits.md) esperam por um predicado sobre
  o estado do workflow.
- [Debounce e agrupamento de revisões](./debouncing.md) trata rajadas de
  sinais.
- Aplicações Laravel embarcadas existentes passam para essas chamadas com
  [Migre uma aplicação Laravel para o modo de serviço](/docs/laravel-adoption/).
