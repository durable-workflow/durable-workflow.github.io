---
sidebar_position: 9
title: Workflows filhos
description: Inicie um workflow filho a partir do código de workflow e espere seu resultado, com as regras do Durable Workflow Server para a identidade do filho, as políticas de encerramento do pai e de cancelamento, e os SDKs de Go, PHP, Python, Rust e TypeScript.
tags:
  - child-workflows
  - workflows
  - composition
keywords:
  - workflow filho
  - política de encerramento do pai
  - política de cancelamento do filho
  - composição de workflows
---

import Tabs from '@theme/Tabs';
import TabItem from '@theme/TabItem';

# Workflows filhos {#child-workflows}

Um workflow filho é uma execução de workflow que outro workflow inicia a
partir do seu próprio código. O filho tem seu próprio ID de workflow, ID de
execução, histórico e política de retentativa, e pode rodar em outra fila de
tarefas e em outra linguagem. O pai espera o resultado do filho como espera
uma atividade, e o Server mantém o vínculo entre as duas execuções.

Use um workflow filho para dividir um processo longo em partes com histórico
próprio, para executar uma etapa em um worker escrito em outra linguagem ou
para distribuir um trabalho grande demais para um único histórico.

## O que o Server registra {#what-the-server-records}

O código de workflow inicia um filho com um comando `start_child_workflow`.
Ele nomeia o `workflow_type` do filho e carrega seus `arguments`, e pode
acrescentar um `workflow_id`, uma `queue`, uma `parent_close_policy`, uma
`cancellation_policy`, uma `retry_policy`, um `execution_timeout_seconds` e um
`run_timeout_seconds`. Quando aceita o comando, o Server:

- cria a instância de workflow do filho e sua primeira execução no namespace
  do pai, na fila indicada ou, sem uma, na fila do pai. Um filho de uma
  execução fixada em um build de worker mantém essa fixação;
- copia o memo e os atributos de busca atuais do pai para o filho (consulte
  [abaixo](#child-metadata-inheritance));
- registra `ChildWorkflowScheduled` e `ChildRunStarted` no histórico do pai,
  com um ID de chamada de filho que permanece o mesmo para essa chamada mesmo
  que o filho faça retentativas ou continue como novo;
- registra o `WorkflowStarted` do filho, que nomeia a execução pai, e dá ao
  filho sua primeira tarefa de workflow.

Quando a execução filha é encerrada, o Server registra `ChildRunCompleted`,
`ChildRunFailed`, `ChildRunCancelled` ou `ChildRunTerminated` no histórico do
pai e dá ao pai uma tarefa de workflow, para que a espera do pai pelo filho
retorne. Se o filho continuar como novo, o pai o acompanha até a execução
mais recente. Uma execução filha que falha é iniciada de novo segundo sua
`retry_policy`, com a mesma chamada de filho, até que suas tentativas se
esgotem ou a falha não admita retentativa. `execution_timeout_seconds` limita
a execução completa do filho, ao longo das retentativas e das execuções de
continue-as-new, e `run_timeout_seconds` limita cada execução; o timeout de
cada execução não pode exceder o timeout da execução completa. Os timeouts
máximos de workflow de um namespace também valem para os filhos.

O Server recusa a conclusão inteira da tarefa de workflow, e não registra
nada dela, quando:

- o `workflow_id` solicitado não é uma string segura para URL de no máximo
  128 caracteres, ou outro workflow do namespace já o usa
  (`409 child_workflow_id_unavailable`). Sem um `workflow_id`, o Server
  atribui um;
- uma política, um timeout ou um backoff de retentativa é inválido;
- a execução já atingiu seu limite de filhos pendentes, 1.000 por padrão
  (consulte [Limites estruturais](../constraints/structural-limits.md#pending-activities-children-and-timers));
- a execução está fazendo a limpeza após uma solicitação de cancelamento,
  quando só são aceitos comandos de limpeza
  (`422 cancellation_cleanup_command_not_available`; consulte
  [Cancelar e terminar](./cancel-and-terminate.md#request-cancellation)).

O Server registra um ID explícito como `requested_child_id` no evento
`ChildWorkflowScheduled`. Os SDKs de Python e Rust o comparam com o ID do
código no replay, então adicionar, remover ou alterar o ID de um filho que o
histórico já registra falha com `child_workflow_id_changed`. Proteja essa
mudança com uma [verificação de versão](./versioning.md).

### Fronteira do namespace {#namespace-boundary}

Um filho sempre roda no namespace do pai. Escolher outro tipo de workflow,
linguagem ou fila de tarefas não altera isso. Para uma chamada durável a uma
operação publicada em outro namespace do mesmo cluster, use uma
[operação de serviço](../polyglot/service-operations.md).

## Inicie um workflow filho {#start-a-child-workflow}

Cada exemplo inicia um filho `shipping.parcel` na fila de tarefas
`shipping`, termina-o se o pai for encerrado antes e devolve o resultado do
filho.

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

var ShipParcel = dw.Workflow[Order, string]("shipping.parcel")

func fulfilOrder(ctx workflow.Context, order Order) (string, error) {
	return workflow.CallChildWorkflowWithOptions(ctx, ShipParcel, order, workflow.ChildWorkflowOptions{
		WorkflowID:        "parcel-" + order.ID,
		TaskQueue:         "shipping",
		ParentClosePolicy: workflow.ParentCloseTerminate,
	})
}
```

`workflow.ChildWorkflowOptions` também aceita `CancellationPolicy`,
`RetryPolicy` (um `*workflow.ChildWorkflowRetryPolicy`), `ExecutionTimeout`,
`RunTimeout` e `TimeoutCleanup`. Sem `WorkflowID`, o Server atribui o ID do
filho, e sem `TaskQueue` o filho roda na fila do pai. A chamada retorna um erro
para um ID inválido antes de enviar qualquer coisa, e um Server que não anuncia
`child_workflow_explicit_id` faz a tarefa de workflow falhar com
`child_workflow_explicit_id_unavailable`. `workflow.CallChildWorkflow` inicia um
filho com as opções padrão. Consulte [Opções de workflow
filho](https://go.durable-workflow.com/sdk/workflow/#ChildWorkflowOptions) na
documentação do Go.

</TabItem>
<TabItem value="php" label="PHP">

```php
<?php

use DurableWorkflow\Attribute\Workflow;
use DurableWorkflow\Worker\ParentClosePolicy;
use DurableWorkflow\Worker\WorkflowContext;

final class FulfilOrderWorkflow
{
    #[Workflow('orders.fulfil')]
    public function run(WorkflowContext $context, string $orderId): string
    {
        return $context->childWorkflow('shipping.parcel', [$orderId], [
            'workflow_id' => "parcel-{$orderId}",
            'queue' => 'shipping',
            'parent_close_policy' => ParentClosePolicy::Terminate,
        ]);
    }
}
```

As opções também aceitam `cancellation_policy`, `retry_policy`,
`execution_timeout_seconds` e `run_timeout_seconds`.
`$context->startChildWorkflow()` aceita as mesmas opções e devolve um
`ChildWorkflowHandle` assim que o início é confirmado, para que o pai possa
sinalizar o filho ou fazer outro trabalho antes de chamar `$handle->await()`.

</TabItem>
<TabItem value="python" label="Python">

```python
from durable_workflow import workflow


@workflow.defn(name="orders.fulfil")
class FulfilOrder:
    def run(self, ctx, order_id):
        return (yield ctx.start_child_workflow(
            "shipping.parcel",
            [order_id],
            workflow_id=f"parcel-{order_id}",
            task_queue="shipping",
            parent_close_policy="terminate",
        ))
```

`start_child_workflow` também aceita `cancellation_policy`, `retry_policy`
(uma `ChildWorkflowRetryPolicy`), `execution_timeout_seconds`,
`run_timeout_seconds` e `result_type`. Sem `workflow_id`, o Server atribui o
ID do filho. Um ID inválido lança `ValueError` antes de qualquer envio, e um
Server que não anuncia `child_workflow_explicit_id` falha a tarefa de workflow
com `child_workflow_explicit_id_unavailable`.

</TabItem>
<TabItem value="rust" label="Rust">

```rust
use durable_workflow::{json, ChildWorkflowOptions, ParentClosePolicy, Worker};

pub fn register(worker: &mut Worker) {
    worker.register_workflow("orders.fulfil", |ctx, input| async move {
        let order_id = input[0].as_str().unwrap_or_default().to_string();
        let parcel = ctx
            .start_child_workflow(
                "shipping.parcel",
                ChildWorkflowOptions::new("shipping")
                    .workflow_id(format!("parcel-{order_id}"))
                    .parent_close_policy(ParentClosePolicy::Terminate),
                json!([order_id]),
            )
            .await?;
        Ok(parcel.result)
    });
}
```

`ChildWorkflowOptions` também define `cancellation_policy`, `retry_policy`,
`execution_timeout_seconds` e `run_timeout_seconds`. Sem `workflow_id`, o
Server atribui o ID do filho. O resultado carrega os IDs de workflow e de
execução do filho. Um ID inválido devolve `Error::InvalidChildWorkflowOptions`
antes de qualquer envio, e um Server que não anuncia
`child_workflow_explicit_id` devolve
`Error::ChildWorkflowExplicitIdUnavailable`, que falha a tarefa de workflow.

</TabItem>
<TabItem value="typescript" label="TypeScript">

```ts title="fulfil-order.ts"
import { defineWorkflow } from '@durable-workflow/sdk/workflow';

export const fulfilOrder = defineWorkflow('orders.fulfil', async (ctx, orderId: string) => {
  return await ctx.child<[string], string>('shipping.parcel', {
    args: [orderId],
    workflowId: `parcel-${orderId}`,
    taskQueue: 'shipping',
    parentClosePolicy: 'terminate',
  });
});
```

`ctx.child()` aceita uma definição de workflow ou um nome no wire. As opções
também aceitam `cancellationPolicy`, `retryPolicy`, `executionTimeoutSeconds`,
`runTimeoutSeconds` e `timeoutCleanupSeconds`. Um filho com uma
`retryPolicy` precisa da capacidade `child_workflow_retry_policy` do Server,
e, sem ela, o SDK o recusa antes de enviar qualquer coisa. Consulte
[`ctx.child()`](https://typescript.durable-workflow.com/api/sdk/workflow/WorkflowContext/#child).

</TabItem>
</Tabs>

### Opções de filho por SDK {#child-options}

| Opção | Go | PHP | Python | Rust | TypeScript |
| --- | --- | --- | --- | --- | --- |
| ID do workflow filho | `WorkflowID` | `workflow_id` | `workflow_id` | `.workflow_id()` | `workflowId` |
| Fila de tarefas | `TaskQueue` | `queue` | `task_queue` | `ChildWorkflowOptions::new(queue)` | `taskQueue` |
| Política de encerramento do pai | `ParentClosePolicy` | `parent_close_policy` | `parent_close_policy` | `.parent_close_policy()` | `parentClosePolicy` |
| Política de cancelamento | `CancellationPolicy` | `cancellation_policy` | `cancellation_policy` | `.cancellation_policy()` | `cancellationPolicy` |
| Política de retentativa | `RetryPolicy` | `retry_policy` | `retry_policy` | `.retry_policy()` | `retryPolicy` |
| Timeouts de execução completa e de cada execução | `ExecutionTimeout`, `RunTimeout` | `execution_timeout_seconds`, `run_timeout_seconds` | `execution_timeout_seconds`, `run_timeout_seconds` | `.execution_timeout_seconds()`, `.run_timeout_seconds()` | `executionTimeoutSeconds`, `runTimeoutSeconds` |

As durações em Go são valores `time.Duration` de segundos inteiros.

### Quando o filho falha {#child-failures}

Um filho que falha, é cancelado ou é terminado faz a espera do pai lançar um
erro, que o pai pode capturar e tratar como uma falha de atividade:

| SDK | Erro |
| --- | --- |
| Go | `*dw.ChildWorkflowError` |
| PHP | `DurableWorkflow\Exception\ChildWorkflowFailed` |
| Python | `ChildWorkflowFailed`, com as subclasses `ChildWorkflowCancelled` e `ChildWorkflowTerminated` |
| Rust | `Error::ChildWorkflowFailed` |
| TypeScript | `ChildWorkflowFailure` |

O erro carrega o tipo e a mensagem da falha do filho, para que um pai consiga
distinguir uma `ApplicationFailure` lançada por um filho em outra linguagem de
um cancelamento.

## Atributos de busca e memo {#child-metadata-inheritance}

Uma nova execução filha começa com cópias dos atributos de busca e do memo
atuais do pai. Isso é um snapshot tirado quando o filho inicia, não um
vínculo ativo:

- o filho pode atualizar as chaves copiadas ou acrescentar as próprias, e os
  valores do pai não mudam;
- atualizações posteriores no pai não chegam ao filho;
- um atributo de busca copiado que o filho nunca atualiza continua marcado
  como herdado do pai.

Um filtro sobre um valor copiado, como `customer=customer-42`, portanto
encontra tanto o pai quanto o filho enquanto ambos mantiverem esse valor;
consulte os
[filtros de lista de pais e filhos](./search-attributes.md#parent-child-list-filters).

## Política de encerramento do pai {#parent-close-policy}

A política de encerramento do pai de um filho decide o que acontece com o
filho quando a execução pai é encerrada enquanto o filho ainda está aberto.
A política é definida por chamada de filho e registrada com ela.

| Política | O que acontece com um filho aberto |
| --- | --- |
| `abandon` | Nada. O filho continua rodando por conta própria. Este é o padrão. |
| `request_cancellation` | O filho recebe uma solicitação de cancelamento cooperativo e pode fazer a limpeza. A solicitação usa a própria solicitação de cancelamento do pai, com seu ID raiz e seu prazo de limpeza, se o pai foi cancelado dessa forma. Caso contrário, o Server registra `ParentCloseCancellationRequested` no pai e dá ao filho 600 segundos a partir do encerramento do pai. |
| `request_cancel` | O filho é cancelado imediatamente e é encerrado como `cancelled`. Seu código de workflow não executa limpeza. |
| `terminate` | O filho é terminado imediatamente. |

O Server aplica a política sempre que a execução pai é encerrada: quando ela
é concluída, falha, atinge o timeout, é cancelada ou é terminada. Um filho
que já foi encerrado é ignorado. Para cada filho sobre o qual atua, o Server
registra `ParentClosePolicyApplied` no histórico do pai, ou
`ParentClosePolicyFailed` se o filho recusou o comando. Uma aplicação que
falha não altera a forma como o pai foi encerrado.

`request_cancellation` precisa de workers que suportem cancelamento cooperativo
para o filho; consulte [Cancelar um workflow](./cancel-and-terminate.md). Use
`abandon` para um filho cujo trabalho precisa terminar aconteça o que acontecer
com o pai, como uma notificação, e `request_cancellation` ou `terminate` para
um filho que só é útil para o seu pai.

### Continue-as-new e filhos abertos {#continue-as-new-and-open-children}

Continuar como novo não encerra o workflow, então não aplica políticas de
encerramento do pai. Em vez disso, uma execução que continua como nova
enquanto os filhos que supervisiona ainda estão abertos os entrega à nova
execução, na mesma transação:

- cada filho mantém seu vínculo, sua chamada de filho, seus prazos e sua
  política de encerramento do pai;
- quando a última execução da cadeia é encerrada, ela aplica a política de
  cada filho e registra `ParentClosePolicyApplied` ou
  `ParentClosePolicyFailed` no seu próprio histórico. Nada é acrescentado às
  execuções anteriores, já encerradas;
- um filho entregue que falha ainda passa por retentativas segundo sua
  política de retentativa registrada enquanto uma execução da cadeia o
  supervisiona;
- a nova execução não tem handle para esses filhos, e os resultados deles não
  chegam a ela. Passe tudo de que a próxima execução precisa nos argumentos
  do continue-as-new.

Consulte [Continue As New](./continue-as-new.md#message-streams-and-children).

## Política de cancelamento {#child-cancellation-policy}

A política de cancelamento de um filho decide o que acontece com o filho
quando o pai é cancelado de forma cooperativa, ou quando um escopo de
cancelamento que contém o filho é cancelado, enquanto o pai espera pelo
filho:

| Política | O que acontece |
| --- | --- |
| `abandon` | O filho continua rodando, e a espera do pai devolve o cancelamento imediatamente. Este é o padrão. |
| `try_cancel` | O Server pede ao filho que cancele, sob a mesma solicitação raiz e o mesmo prazo de limpeza, e a espera do pai devolve o cancelamento imediatamente. |
| `wait_cancellation_completed` | O Server pede ao filho que cancele e entrega o cancelamento ao pai somente depois que o filho foi encerrado. |

As políticas diferentes de `abandon`, e a política de encerramento do pai
`request_cancellation`, precisam de workers que tenham negociado o cancelamento
cooperativo. Consulte [Cancelar um workflow](./cancel-and-terminate.md) e
[escopos de cancelamento](./cancel-and-terminate.md#cancellation-scopes).

## Execute filhos em paralelo {#parallel-children}

Todo SDK consegue iniciar vários filhos, ou filhos e atividades, como um
grupo paralelo e esperar por todos eles, e também colocar um filho para
competir com um temporizador, um sinal ou uma condição. Consulte
[Concorrência](./concurrency.md).

### Custo de uma ramificação ampla {#fan-out-cost}

Cada encerramento de um filho é registrado no histórico do pai e acorda o pai
com uma tarefa de workflow, e o Server aplica os encerramentos dos filhos de um mesmo
pai à execução pai um de cada vez. Uma ramificação com centenas de filhos, portanto,
faz o pai fazer o replay de um histórico longo e executar muitas tarefas de
workflow curtas, e se aproxima do limite padrão de 1.000 filhos pendentes.
Para ramificações desse tamanho, divida o trabalho:

- **Lotes:** inicie um grupo de filhos, espere o grupo e então inicie o
  próximo grupo.
- **Uma árvore:** deixe cada filho iniciar seus próprios filhos, para que
  nenhum pai supervisione mais do que algumas centenas ao mesmo tempo.
