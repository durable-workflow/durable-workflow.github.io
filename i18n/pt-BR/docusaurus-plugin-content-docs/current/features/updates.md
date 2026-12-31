---
sidebar_position: 3
title: Atualizações
description: Envie uma atualização a um workflow em execução no Durable Workflow Server e obtenha seu resultado, com handlers e validadores de atualização em Go, PHP, Python, Rust e TypeScript e as regras de aceitação e recusa do Server.
tags:
  - commands
  - updates
keywords:
  - atualização de workflow
  - validador de atualização
  - workflow de requisição e resposta
---

import Tabs from '@theme/Tabs';
import TabItem from '@theme/TabItem';
import SdkSupport from '@site/src/components/SdkSupport';

# Atualizações {#updates}

Uma atualização envia uma entrada nomeada a um workflow em execução e devolve
um resultado. O Server registra a atualização, um worker a aplica à execução,
e quem chama pode esperar pelo resultado do handler ou lê-lo mais tarde. Use
uma atualização quando quem chama precisar saber que o workflow aceitou e
aplicou a entrada, como ao acrescentar um item a um pedido aberto. Use um
[sinal](./signals.md) quando um recibo bastar, e uma
[consulta](./queries.md) para ler o estado sem alterá-lo.

## O que o Server registra e recusa {#what-the-server-records-and-refuses}

Uma atualização é um `POST /api/workflows/{workflowId}/update/{updateName}` no
[plano de controle](../polyglot/server-api-reference.md#workflow-commands).
Ela se dirige à execução atual. A forma direcionada a uma execução,
`/api/workflows/{workflowId}/runs/{runId}/update/{updateName}`, só é admitida
enquanto essa execução for a atual. O corpo traz:

| Campo | Significado |
| --- | --- |
| `input` | Os argumentos da atualização. |
| `request_id` | A [chave de comando](#recover-after-an-uncertain-response). Obrigatória quando a atualização tem um validador. |
| `wait_for` | `accepted` (o padrão) responde assim que a atualização é registrada. `completed` também espera pelo resultado do handler. |
| `wait_timeout_seconds` | Quanto dura uma espera `completed`, de 1 a 60 segundos. O padrão é `DW_V2_UPDATE_WAIT_COMPLETION_TIMEOUT_SECONDS`, 10 segundos. |

Uma atualização passa por estas etapas, cada uma registrada no histórico da
execução:

1. **Aceita.** O Server registra o comando de atualização, um registro de
   atualização com status `accepted` e um evento `UpdateAccepted`, em uma
   única transação. A resposta traz o `update_id`.
2. **Aplicada.** O Server entrega a atualização a um worker com a próxima tarefa do
   workflow e registra `UpdateApplied`. O worker executa o handler.
3. **Concluída ou com falha.** O Server registra `UpdateCompleted` com o
   resultado do handler, ou a falha do handler. Um handler que falha faz
   falhar apenas a atualização; a execução permanece aberta.

A resposta traz `update_status` `accepted`, `completed`, `failed` ou
`rejected`. Uma atualização concluída responde `200` com `result`. Uma
atualização aceita, ou uma espera `completed` que atingiu o timeout, responde
`202`; leia o resultado mais tarde com
`GET /api/workflows/{workflowId}/updates/{updateId}`, que aceita os mesmos
parâmetros de query `wait_for` e `wait_timeout_seconds`. Uma atualização com
falha responde `422` com a mensagem da falha e o tipo dela em `failure_type`.

O Server recusa uma atualização quando:

| Recusa | Status, `reason` e `outcome` |
| --- | --- |
| Não existe nenhum workflow com esse ID no namespace. | `404`, `instance_not_found` |
| A requisição indica uma execução que não é mais a atual. | `409`, `historical_run_command_rejected` |
| Nenhum worker terminou ainda a primeira tarefa de workflow da execução, também logo após um continue-as-new. Nada é registrado; envie a atualização de novo. | `409`, `contract_pending`, com `retryable: true` |
| A execução atual foi fechada. | `409`, `run_not_active`, `rejected_not_active` |
| O contrato registrado da execução não declara o nome da atualização. | `404`, `unknown_update`, `rejected_unknown_update` |
| Os argumentos não correspondem aos parâmetros declarados da atualização. | `422`, `invalid_update_arguments`, `rejected_invalid_arguments`, com `validation_errors` |
| A execução já contém `pending_update_count` atualizações aceitas, ou os argumentos são maiores que `payload_size`. | `409`, `structural_limit_exceeded`; consulte [limites estruturais](../constraints/structural-limits.md#pending-signals-and-updates) |
| O validador da atualização a recusou. | `422`, `update_validator_rejected`, `rejected_invalid_arguments`; consulte [validadores](#validate-updates-before-acceptance) |
| A atualização tem um validador e a requisição não traz `request_id`. | `422`, `update_validation_request_id_required` |
| O `request_id` já identifica outro comando. | `409`, `request_id_conflict` |

Uma atualização rejeitada recebe status `rejected` e um evento
`UpdateRejected`. O replay ignora esse evento, o handler nunca é executado e
o workflow não é despertado.

Uma atualização aceita enquanto está em andamento a tarefa de workflow que
conclui a execução recebe uma vez de entrega antes que a execução seja
fechada, como acontece com um sinal. Seu handler é executado e quem chama
recebe o resultado. As atualizações ainda aceitas, mas não aplicadas, quando
uma execução falha, é cancelada ou é encerrada são fechadas como falhas.
Quando uma execução faz continue-as-new, as atualizações aceitas que o worker
não aplicou passam para a nova execução na ordem dos comandos.

## Trate e envie uma atualização {#handle-and-send-an-update}

Cada exemplo acrescenta notas a um pedido aberto por meio de uma atualização
`add-note`. O validador recusa uma nota vazia antes que o Server a aceite, e
o cliente envia a atualização com um ID de requisição e espera pelo
resultado.

<Tabs groupId="sdk-language">
<TabItem value="go" label="Go" default>

```go
package orders

import (
	"context"
	"errors"
	"strings"

	dw "go.durable-workflow.com/sdk"
	"go.durable-workflow.com/sdk/client"
	"go.durable-workflow.com/sdk/worker"
	"go.durable-workflow.com/sdk/workflow"
)

type Order struct{ ID string }

type Note struct{ Text string }

type notesKey struct{}

var (
	CollectOrder = dw.Workflow[Order, []string]("orders.collect")
	AddNote      = dw.Update[Note, int]("add-note")
	CloseOrder   = dw.Signal[dw.Unit]("close")
)

func Register(registry *worker.Registry) error {
	return errors.Join(
		worker.RegisterWorkflow(registry, CollectOrder, func(ctx workflow.Context, order Order) ([]string, error) {
			notes := &[]string{}
			ctx = workflow.WithValue(ctx, notesKey{}, notes)
			if _, err := workflow.AwaitSignal(ctx, CloseOrder); err != nil {
				return nil, err
			}
			return *notes, nil
		}),
		worker.RegisterSignal(registry, CollectOrder, CloseOrder, nil),
		// Runs at the workflow's durable wait and returns the update's result.
		worker.RegisterUpdate(registry, CollectOrder, AddNote, func(ctx workflow.Context, note Note) (int, error) {
			notes := ctx.Value(notesKey{}).(*[]string)
			*notes = append(*notes, note.Text)
			return len(*notes), nil
		}),
		// Runs before the Server accepts the update. An error refuses it.
		worker.RegisterUpdateValidator(registry, CollectOrder, AddNote, func(_ workflow.ReadOnlyContext, note Note) error {
			if strings.TrimSpace(note.Text) == "" {
				return errors.New("note text is required")
			}
			return nil
		}),
	)
}

func AddGiftNote(ctx context.Context, sdk *client.Client) (int, error) {
	handle, err := client.SelectWorkflow[[]string](ctx, sdk, "order-1042")
	if err != nil {
		return 0, err
	}
	update, err := client.StartUpdate(ctx, handle, AddNote, Note{Text: "gift wrap"},
		client.UpdateOptions{RequestID: "order-1042-gift-note"})
	if err != nil {
		return 0, err
	}
	return update.Result(ctx)
}
```

O handler de atualização recebe os valores do contexto do workflow e pode
alterá-los, mas não pode iniciar operações duráveis. `client.StartUpdate`
retorna assim que a atualização é aceita, e `Result` espera pelo resultado.
Consulte
[Atualizações](https://go.durable-workflow.com/sdk/client/#PrepareUpdate) na
documentação do Go.

</TabItem>
<TabItem value="php" label="PHP">

```php
<?php

use DurableWorkflow\Attribute\Signal;
use DurableWorkflow\Attribute\Update;
use DurableWorkflow\Attribute\UpdateValidator;
use DurableWorkflow\Attribute\Workflow;
use DurableWorkflow\Client;
use DurableWorkflow\Worker\QueryContext;
use DurableWorkflow\Worker\WorkflowContext;

final class OrderNotesWorkflow
{
    #[Workflow('orders.collect')]
    public function run(WorkflowContext $context, string $orderId): array
    {
        $context->waitCondition(
            static fn (): bool => $context->signals('close') !== [],
            key: 'order-closed',
        );

        // Workflow code reads each accepted update's arguments from history.
        return array_map(static fn (array $arguments): string => $arguments[0], $context->updates('add-note'));
    }

    #[Signal('close')]
    public function close(): void
    {
    }

    // Runs once for a newly accepted update and returns its result.
    #[Update('add-note')]
    public function addNote(QueryContext $context, string $text): array
    {
        return ['note' => trim($text)];
    }

    // Runs before the Server accepts the update. Throwing refuses it.
    #[UpdateValidator('add-note')]
    public function validateAddNote(QueryContext $context, string $text): void
    {
        if (trim($text) === '') {
            throw new \InvalidArgumentException('Note text is required.');
        }
    }
}

$client = new Client(
    baseUri: getenv('DURABLE_WORKFLOW_SERVER_URL'),
    token: getenv('DURABLE_WORKFLOW_AUTH_TOKEN'),
);

$result = $client->updateWorkflow(
    'order-1042',
    'add-note',
    ['gift wrap'],
    requestId: 'order-1042-gift-note',
);
```

O handler `#[Update]` calcula o resultado da atualização a partir de um
`QueryContext`. O código de workflow vê os argumentos de cada atualização aceita
por meio de `$context->updates()`. `updateWorkflow()` espera pela conclusão por
padrão, e `updateOutcome()` lê uma atualização salva mais tarde. Consulte
[Validadores de
atualização](https://php.durable-workflow.com/build/messages/#refuse-an-update-before-its-accepted)
e [Leia uma atualização aceita mais
tarde](https://php.durable-workflow.com/build/messages/#apply-a-tracked-update)
na documentação do PHP.

</TabItem>
<TabItem value="python" label="Python">

```python
from durable_workflow import Client, workflow


@workflow.defn(name="orders.collect")
class OrderNotes:
    def __init__(self) -> None:
        self.notes: list[str] = []
        self.closed = False

    @workflow.signal("close")
    def close(self) -> None:
        self.closed = True

    # Changes the replayed state and returns the update's result.
    @workflow.update("add-note")
    def add_note(self, text: str) -> int:
        self.notes.append(text.strip())
        return len(self.notes)

    # Runs before the Server accepts the update. Raising refuses it.
    @add_note.validator
    def validate_add_note(self, text: str) -> None:
        if not text.strip():
            raise ValueError("note text is required")

    def run(self, ctx: workflow.WorkflowContext, order_id: str):
        yield ctx.wait_condition(lambda: self.closed, key="order-closed")
        return self.notes


async def add_gift_note(client: Client) -> int:
    receipt = await client.update_workflow(
        "order-1042",
        "add-note",
        args=["gift wrap"],
        wait_for="completed",
        request_id="order-1042-gift-note",
    )
    return receipt["result"]
```

O método `@workflow.update` altera o estado da instância do workflow, como
faz um método de sinal, e devolve o resultado. `update_workflow()` espera
apenas pela aceitação, a menos que você passe `wait_for="completed"`.
Consulte
[Sinais, consultas e atualizações](https://python.durable-workflow.com/guides/messages/)
na documentação do SDK de Python.

</TabItem>
<TabItem value="rust" label="Rust">

```rust
use durable_workflow::{json, wait_condition, Client, QueryContext, UpdateRejection, Value, Worker};

fn register(worker: &mut Worker) -> durable_workflow::Result<()> {
    worker.register_workflow("orders.collect", |ctx, _input| async move {
        let closed = ctx.clone();
        wait_condition!(ctx, "order-closed", move || Ok(!closed.signals("close")?.is_empty())).await?;
        // Workflow code reads each accepted update's arguments from history.
        let notes: Vec<Value> = ctx.updates("add-note")?.into_iter().map(|arguments| arguments[0].clone()).collect();
        Ok(json!(notes))
    });
    worker.declare_workflow_signal::<()>("orders.collect", "close")?;
    // Runs once for a newly accepted update and returns its result.
    worker.register_update("orders.collect", "add-note", |_ctx: QueryContext, args| async move {
        Ok(json!({"note": args[0]}))
    });
    // Runs before the Server accepts the update. A rejection refuses it.
    worker.register_update_validator("orders.collect", "add-note", |_ctx: QueryContext, args: Value| {
        if args[0].as_str().is_none_or(|text| text.trim().is_empty()) {
            return Err(UpdateRejection::new("note text is required").with_validation_error("text", "is required"));
        }
        Ok(())
    });
    Ok(())
}

async fn add_gift_note(client: &Client) -> durable_workflow::Result<()> {
    let result = client
        .update_workflow("order-1042", "add-note", ["gift wrap"], Some("order-1042-gift-note"))
        .await?;
    println!("{result}");
    Ok(())
}
```

O handler de atualização calcula o resultado a partir de um `QueryContext`, e o
código de workflow lê as atualizações aceitas com `ctx.updates()`.
`update_workflow()` espera pela conclusão; `update_workflow_receipt()` devolve o
recibo com o `update_id`. Consulte [Atualizações de
workflow](https://rust.durable-workflow.com/durable_workflow/guide/messages/index.html)
e [Validadores de
atualização](https://rust.durable-workflow.com/durable_workflow/guide/messages/index.html#refuse-an-update-before-it-is-accepted)
na documentação do Rust.

</TabItem>
<TabItem value="typescript" label="TypeScript">

```ts title="updates.ts"
import { Client } from '@durable-workflow/sdk/client';
import { defineSignal, defineUpdate, defineWorkflow } from '@durable-workflow/sdk/workflow';

export const addNote = defineUpdate<[text: string], number>('add-note');
export const closeOrder = defineSignal<[]>('close');

export const collectOrder = defineWorkflow(
  'orders.collect',
  async (ctx, orderId: string) => {
    const notes: string[] = [];
    ctx.setUpdateHandler(
      addNote,
      (text) => {
        notes.push(text.trim());
        return notes.length;
      },
      {
        // Runs before the Server accepts the update. Throwing refuses it.
        validator: (text) => {
          if (text.trim() === '') {
            throw new Error('note text is required');
          }
        },
      },
    );
    await ctx.waitForSignal(closeOrder);
    return notes;
  },
  { signals: [closeOrder], updates: [addNote], updateValidators: [addNote] },
);

const client = new Client({
  endpoint: process.env.DURABLE_WORKFLOW_SERVER_URL ?? 'http://localhost:8080',
  token: process.env.DURABLE_WORKFLOW_AUTH_TOKEN,
});
const noteCount = await client
  .handle<string[]>('order-1042')
  .update(addNote, ['gift wrap'], { requestId: 'order-1042-gift-note' });
```

O handler altera as variáveis do workflow e devolve o resultado. Ele pode ser
assíncrono, mas não pode aguardar uma chamada durável. `handle.update()`
espera pela conclusão e envia um ID de requisição aleatório quando você não
passa um. Consulte [`ctx.setUpdateHandler()`](https://typescript.durable-workflow.com/api/sdk/workflow/WorkflowContext/#setupdatehandler) na referência da API de TypeScript.

</TabItem>
</Tabs>

## Valide atualizações antes da aceitação {#validate-updates-before-acceptance}

Sem um validador, uma atualização que viola uma regra de negócio é aceita, e
depois seu handler falha. Quem chama não consegue distinguir uma requisição
inválida de uma operação que falhou. Um validador recusa a requisição antes
que o Server a registre.

Quando o contrato de uma execução declara um validador para a atualização, o
Server não admite a atualização diretamente. Ele:

1. verifica os argumentos declarados e exige um `request_id`;
2. coloca uma tarefa de validação de atualização na fila de tarefas da
   execução, e quem chama espera até `DW_UPDATE_VALIDATION_TIMEOUT` segundos
   (padrão 10);
3. deixa um worker que anuncia validação fazer o replay da execução e chamar
   apenas o validador;
4. admite a atualização se o validador a aprovar, ou registra a rejeição.

Um validador lê o estado reconstruído a partir do histórico confirmado. Uma
atualização aceita, mas ainda não aplicada, não é visível para ele. Ele não
pode iniciar operações duráveis, e as alterações que faz no estado do
workflow são descartadas. Os validadores não são registrados no histórico e
nunca são executados durante o replay, então não afetam o determinismo.

Quando nenhuma resposta de validação chega, nada é admitido:

| Problema | Status e `reason` |
| --- | --- |
| Nenhum worker ativo consegue validar a atualização. | `409`, `update_validator_worker_unavailable`, `update_validation_capability_unsupported` ou `update_validator_worker_incompatible` |
| Nenhum worker reivindicou a tarefa, ou o worker não respondeu, a tempo. | `504`, `update_validation_task_not_claimed` ou `update_validation_execution_timeout` |
| O validador falhou por um motivo diferente de uma recusa. | `409`, `update_validation_failed` |

Tente esses casos de novo com o mesmo ID de requisição. Depois de um `504`, a
validação continua, e a nova tentativa recebe a resposta dela, mesmo que tardia. Uma
atualização rejeitada
mantém seu ID de requisição: uma nova tentativa com os mesmos argumentos devolve a
rejeição registrada sem executar o validador de novo. Use um novo ID de requisição
para outros argumentos.

SDKs que permitem criar validadores: <SdkSupport feature="update_validators" />.

| SDK | Validador |
| --- | --- |
| Go | `worker.RegisterUpdateValidator` |
| PHP | `#[UpdateValidator]` ou `Worker::registerUpdateValidator()` |
| Python | `.validator` no handler de atualização, como `@add_note.validator`, ou `@workflow.update_validator` |
| Rust | `register_update_validator` |
| TypeScript | `validator` em `setUpdateHandler()`, listado em `updateValidators` |

## Recupere-se depois de uma resposta incerta {#recover-after-an-uncertain-response}

A aceitação, o resultado do handler e um efeito de negócio externo são fatos
separados. Um timeout de quem chama pode deixar uma atualização aceita ainda
em andamento, e uma resposta perdida pode esconder um resultado que já foi
registrado. Uma recusa posterior de uma nova atualização não informa o
resultado da original.

Escolha um ID de requisição por atualização lógica, como
`order-1042-gift-note`, e salve-o com o ID do workflow, o ID da execução
original e o nome da atualização antes de enviar. Depois de uma resposta
perdida, envie a mesma atualização de novo com a mesma chave:

- O Server devolve o recibo original, inclusive seu `update_id`, com
  `retained: true`, e não registra nada. Depois que a execução foi fechada ou
  fez continue-as-new, a nova tentativa ainda devolve a atualização original;
  ela não admite uma nova na nova execução.
- A mesma chave com outro nome de atualização, outros argumentos ou outra
  execução alvo é recusada com `409` e `request_id_conflict`. Nada é
  registrado.
- As chaves têm de 1 a 255 caracteres Unicode e são comparadas exatamente.
  Uma atualização sem chave é sempre uma nova atualização.

Quando você salvou o `update_id`, leia o resultado com
`GET /api/workflows/{workflowId}/runs/{runId}/updates/{updateId}` em vez de
enviar de novo. Cada SDK tem uma chamada para isso; consulte
[chaves de comando de sinal e de atualização](../polyglot/server-api-reference.md#command-keys).
O resultado continua legível enquanto os detalhes da execução estiverem
retidos. Depois que a [retenção de histórico](../retention.md)
os remove, a chave é esquecida e o mesmo ID de requisição admite uma nova
atualização. A falta de evidências deixa o resultado desconhecido; não
significa que o efeito não aconteceu.

### Proteja o efeito de negócio {#protect-the-business-effect}

Um ID de requisição admite a atualização uma única vez. Ele não faz com que
um efeito externo, como um pagamento, aconteça uma única vez:

1. Salve uma chave de operação da aplicação, como
   `tenant-1:charge:invoice-123`, e sua intenção antes de enviar a
   atualização. Reutilize a chave durante a recuperação.
2. Na atividade que aplica o efeito, use uma restrição de unicidade nessa
   chave e armazene o resultado do efeito na mesma transação. Devolva o
   resultado armazenado para uma duplicata com a mesma intenção, e recuse uma
   intenção diferente.
3. Para um provedor externo, use a chave de idempotência dele ou uma outbox
   com reconciliação.
4. Depois de uma resposta incerta, reconcilie o registro da sua operação, o
   resultado da atualização e os registros do provedor antes de agir de novo.

Consulte [Garantias de execução](../constraints/execution-guarantees.md).
Aplicações Laravel embarcadas existentes passam para essas chamadas com [Migrar
do pacote Laravel](/docs/laravel-adoption/).