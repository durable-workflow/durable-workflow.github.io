---
sidebar_position: 11
title: Falhas e recuperação
description: Como o Durable Workflow Server registra falhas de atividades, retentativas, timeouts e falhas de tarefas de workflow, como cada SDK as informa ao código de workflow e como recuperar com reparo e redrive.
tags:
  - failures
  - recovery
  - operations
keywords:
  - falhas de workflow
  - exceção sem retentativa
  - recuperação de workflow
  - redrive
  - reparo
---

import Tabs from '@theme/Tabs';
import TabItem from '@theme/TabItem';

# Falhas e recuperação {#failures-and-recovery}

Antes de fazer a triagem de uma falha, tenha em mente o contrato de execução:

- as tarefas de workflow se recuperam fazendo o replay do histórico
  confirmado;
- uma atividade só roda de novo enquanto sua política de retentativa ainda tiver
  tentativas, e
  [sem uma política ela tem uma só](./defining-workflows/activities.md#options);
- um lease expirado não prova que o worker anterior nunca executou o efeito
  colateral.

[Garantias de execução e idempotência](./constraints/execution-guarantees.md)
traz a semântica precisa por trás das retentativas, da reentrega e dos
resultados duráveis.

## O que o Server registra {#what-the-server-records}

O Server distingue as falhas pelo lugar onde acontecem, e cada tipo tem um
efeito diferente sobre a execução:

| Falha | O que o Server registra | Efeito sobre a execução |
| --- | --- | --- |
| Uma tentativa de atividade falha e sua política de retentativa permite outra | `ActivityRetryScheduled` e uma nova tentativa após o backoff | Nenhum. O workflow continua esperando a mesma atividade. |
| A última tentativa permitida falha, ou uma falha não admite retentativa | `ActivityFailed` com o tipo da falha, a mensagem, a flag `non_retryable` e a `failure_category` | O código de workflow recebe a falha e pode tratá-la. |
| Uma atividade atinge o timeout | `ActivityTimedOut` com seu `timeout_kind` | O mesmo que uma falha, após as retentativas. |
| Um worker se perde enquanto executa uma atividade | O mesmo que uma tentativa com falha, com `failure_reason: lease_expired` | Nenhum, se restarem tentativas. Caso contrário, o código de workflow recebe a falha. |
| O código de workflow lança ou devolve um erro que não trata | `WorkflowFailed` | A execução é fechada como `failed`. |
| Um worker não consegue executar a tarefa de workflow, por exemplo porque o código não corresponde mais ao histórico | Uma tarefa de workflow com falha, muitas vezes marcada como `replay_blocked` | A execução continua aberta. Implante um código que consiga fazer o replay dela e depois [repare a execução](./features/versioning.md#blocked-run). |
| O prazo da execução completa ou de cada execução passa | `WorkflowTimedOut` com `timeout_kind` `execution_timeout` ou `run_timeout` | A execução é fechada como `failed` com `closed_reason: timed_out`. |
| Um limite estrutural interrompe a execução | `WorkflowFailed` com uma falha de limite estrutural | A execução é fechada como `failed`. |

Uma execução com falha nunca é reaberta, e o Server nunca faz por conta
própria a retentativa de um workflow inteiro. Para continuar o trabalho, faça
o [redrive](#redrive) da execução com falha ou inicie uma nova.

## Tratamento de exceções {#handling-exceptions}

Uma falha de atividade só chega ao código de workflow depois que sua política
de retentativa se esgota, ou imediatamente quando a falha não admite
retentativa. Cada exemplo captura a falha de uma atividade `orders.charge` e
toma um caminho de acordo com seu tipo portátil.

<Tabs groupId="sdk-language">
<TabItem value="go" label="Go" default>

```go
package orders

import (
	dw "go.durable-workflow.com/sdk"
	"go.durable-workflow.com/sdk/workflow"
)

var Charge = dw.Activity[string, string]("orders.charge")

func chargeOrder(ctx workflow.Context, orderID string) (string, error) {
	receipt, err := workflow.CallActivity(ctx, Charge, orderID)
	if dw.IsApplicationErrorType(err, "payments.card_declined") {
		return "declined", nil
	}
	return receipt, err
}
```

Uma falha de atividade é um `*dw.ActivityError`. Sua `Cause` é o
`*dw.ApplicationError` que a atividade devolveu, com seu `Type`, sua `Message`,
a flag `NonRetryable` e seus `Details`; `TimeoutKind` é definido para um timeout
e `Causes` contém uma cadeia de causas. Uma falha de workflow filho é um
`*dw.ChildWorkflowError`. Consulte
[Erros](https://go.durable-workflow.com/sdk/#ActivityError) na documentação do
Go.

</TabItem>
<TabItem value="php" label="PHP">

```php
<?php

use DurableWorkflow\Attribute\Workflow;
use DurableWorkflow\Exception\ActivityFailed;
use DurableWorkflow\Worker\WorkflowContext;

final class ChargeOrderWorkflow
{
    #[Workflow('orders.charge-order')]
    public function run(WorkflowContext $context, string $orderId): string
    {
        try {
            return $context->activity('orders.charge', [$orderId]);
        } catch (ActivityFailed $failure) {
            if ($failure->failureType === 'payments.card_declined') {
                return 'declined';
            }

            throw $failure;
        }
    }
}
```

Uma falha de atividade é um `ActivityFailed` com `activityType`,
`failureType`, `nonRetryable` e `causes()`; um timeout é um
`ActivityTimedOut` com seu `ActivityTimeoutKind`. Uma falha de workflow filho
é um `ChildWorkflowFailed`. As chamadas do cliente lançam `WorkflowFailed`,
`WorkflowCancelled`, `WorkflowTerminated` ou `WorkflowTimedOut` para uma
execução fechada, e `ServerException` ou `TransportException` para uma
requisição recusada ou que falhou.

</TabItem>
<TabItem value="python" label="Python">

```python
from durable_workflow import ActivityFailed, workflow


@workflow.defn(name="orders.charge-order")
class ChargeOrder:
    def run(self, ctx, order_id):
        try:
            return (yield ctx.schedule_activity("orders.charge", [order_id]))
        except ActivityFailed as failure:
            if failure.exception_type == "payments.card_declined":
                return "declined"
            raise
```

Uma falha de atividade é um `ActivityFailed` com `activity_type`,
`exception_type`, `non_retryable`, `failure_category` e `causes`.
`ActivityCancelled` e `WorkflowCancelled` derivam de `BaseException`, então um
`except Exception` amplo não engole um cancelamento. As chamadas do cliente
lançam `WorkflowFailed` para uma execução com falha. Consulte
[Tratamento de erros](https://python.durable-workflow.com/guides/errors/) na documentação do SDK de
Python.

</TabItem>
<TabItem value="rust" label="Rust">

```rust
use durable_workflow::{Error, Worker, json};

pub fn configure(mut worker: Worker) -> Worker {
    worker.register_workflow("orders.charge-order", |ctx, input| async move {
        match ctx.activity("orders.charge", input).await {
            Err(Error::ActivityFailed(failure))
                if failure.exception_type.as_deref() == Some("payments.card_declined") =>
            {
                Ok(json!("declined"))
            }
            result => result,
        }
    });
    worker
}
```

Uma falha de atividade é `Error::ActivityFailed` com um `ActivityFailure` que
carrega `exception_type`, `non_retryable`, `timeout_kind`, `failure_category` e
`causes()`. Os resultados de fechamento de um workflow são
`Error::WorkflowFailed`, `Error::WorkflowCancelled`, `Error::WorkflowTerminated`
e `Error::WorkflowTimedOut`. Consulte [Causas de falha de
atividade](https://rust.durable-workflow.com/durable_workflow/guide/errors/index.html#tell-the-workflow-the-cause)
na documentação do Rust.

</TabItem>
<TabItem value="typescript" label="TypeScript">

```ts title="charge-order.ts"
import { ActivityFailure, defineActivity, defineWorkflow } from '@durable-workflow/sdk/workflow';

const charge = defineActivity<[orderId: string], string>('orders.charge', { startToCloseTimeout: 30 });

export const chargeOrder = defineWorkflow('orders.charge-order', async (ctx, orderId: string) => {
  try {
    return await ctx.activity(charge, orderId);
  } catch (error) {
    if (error instanceof ActivityFailure && error.failureType === 'payments.card_declined') {
      return 'declined';
    }
    throw error;
  }
});
```

Uma falha de atividade é um `ActivityFailure` com `activityType`,
`failureType`, `nonRetryable`, `details` e `timeoutKind`. Uma falha de
workflow filho é um `ChildWorkflowFailure`, e um escopo cancelado lança
`CancelledError`. Consulte [`WorkflowFailedError`](https://typescript.durable-workflow.com/api/sdk/client/WorkflowFailedError/) na referência da API de TypeScript.

</TabItem>
</Tabs>

Uma atividade informa uma falha como sem retentativa lançando a falha de
aplicação do seu SDK com a flag de não retentativa definida, ou um workflow
pode listar o tipo da falha nos `non_retryable_error_types` da atividade.
Consulte [Classifique uma falha entre SDKs](./defining-workflows/activities.md#portable-activity-failures)
para o lado da atividade em cada SDK.

## Retentativas de atividades {#activity-retries}

O Server mantém a política de retentativa de cada atividade, registrada como
snapshot quando a atividade é agendada: `max_attempts`, os `backoff_seconds`
entre as tentativas e os `non_retryable_error_types`, junto com os timeouts
da atividade. Um deploy posterior não altera a política de uma atividade que
já está agendada. Os atrasos duráveis de retentativa têm resolução de
segundos inteiros, e uma retentativa se torna elegível depois do seu atraso,
então a latência da fila e a carga dos workers podem iniciá-la mais tarde.
Consulte [Opções de atividade](./defining-workflows/activities.md#options) para os
padrões e os nomes das opções em cada SDK.

Para um orçamento de tentativas compartilhado entre workflows e filas,
combine os limites de retentativa com
[slots de workers e um disjuntor na aplicação](./polyglot/task-queue-admission.md#retry-load-and-downstream-budgets).

### Identidade de execução da atividade e idempotência {#activity-execution-identity}

Uma falha, um timeout ou a perda de um worker consome, cada um, uma tentativa,
e o Server inicia outra enquanto a política de retentativa permitir. A
tentativa anterior pode já ter feito seu trabalho, e o relatório dela pode
chegar atrasado.

- `activity_execution_id` identifica a atividade lógica ao longo das
  retentativas. Um [redrive](#redrive) dá um novo ID à atividade. Use-o como
  chave de idempotência padrão para efeitos externos.
- `activity_attempt_id` identifica uma tentativa. Use-o apenas quando um
  sistema downstream precisar distinguir as tentativas.
- O Server recusa uma conclusão ou uma falha de uma tentativa substituída.
  Essa recusa não significa que o efeito externo da tentativa não aconteceu.

Ao investigar uma conclusão atrasada, confie no histórico do Server para
saber qual tentativa venceu, e verifique o sistema externo pela sua chave de
idempotência antes de repetir qualquer coisa manualmente.

## Timeouts de workflow {#workflow-timeout-enforcement}

Uma execução iniciada com um timeout de execução completa ou um timeout de
cada execução registra um prazo. O prazo da execução completa cobre o
workflow inteiro, ao longo de continue-as-new; o prazo de cada execução
recomeça a cada execução. Quando um prazo passa, o Server fecha a execução
em uma única transação: cancela as atividades e os temporizadores abertos
com `ActivityCancelled` e `TimerCancelled`, registra uma falha de timeout e
um evento `WorkflowTimedOut`, define a execução como `failed` com
`closed_reason: timed_out` e notifica um pai que esteja esperando. Uma
execução que espera uma atividade ou um temporizador quando seu prazo passa
é fechada pela passagem de manutenção do Server. Consulte
[Timeouts](./features/timeouts.md).

## Processo de recuperação {#recovery-process}

Primeiro, inspecione o status durável da execução e a política de retentativa
da atividade que está falhando. Uma falha de atividade que esgotou suas
tentativas já chegou ao código de workflow e, se o código de workflow não a
tratou, a execução está fechada. Fazer o deploy de uma correção não a
reabre.

Você só pode corrigir o código enquanto uma execução espera se a atividade
dela ainda tiver uma tentativa e tempo restantes. Para uma execução que ainda
espera uma atividade que admite retentativa:

1. Encontre a atividade que está falhando e seu erro no histórico da execução
   e nos logs do worker.
2. Corrija a causa e faça o deploy dos workers corrigidos.
3. Deixe a próxima retentativa elegível rodar em um worker corrigido. O
   reparo recupera o transporte de tarefas perdido; ele não acrescenta
   tentativas.
4. Verifique o resultado durável no Waterline, na exportação de histórico ou
   na API do Server, e não na linha de log de um único worker.

Para uma execução fechada com falha, guarde seu histórico e reconcilie seus
efeitos externos antes de decidir o que fazer. Use o [redrive](#redrive)
quando uma falha de atividade não capturada ou um limite estrutural encerrou
a execução e a definição do workflow não mudou; caso contrário, inicie um
novo workflow.

## Reparo {#repair}

O reparo recupera uma execução cujo transporte de tarefas foi perdido ou cuja
tarefa de workflow está bloqueada, sem alterar seu histórico. Envie
`POST /api/workflows/{workflowId}/repair` para a execução atual, ou
`POST /api/workflows/{workflowId}/runs/{runId}/repair` para uma execução
selecionada, com um `request_id` opcional. Para uma execução aberta, o
Server:

- faz a retentativa de uma tarefa de workflow bloqueada no replay, para que um
  worker corrigido possa reivindicá-la, e responde `repair_dispatched`;
- despacha a tarefa de novo quando a execução precisa de uma, e responde
  `repair_dispatched`;
- registra `repair_not_needed` nos demais casos.

Depois de reverter um deploy, repare as execuções bloqueadas. Elas não continuam
sozinhas. Consulte [Quando uma execução não consegue seguir o código
novo](./features/versioning.md#blocked-run).

O reparo de uma execução fechada é registrado como rejeitado com
`run_not_active`, e a rota de execução selecionada recusa uma execução que
não é a atual com `409 historical_run_command_rejected`.

A passagem de manutenção do Server também executa o reparo a cada minuto:
ela despacha de novo as tarefas atrasadas, devolve os leases expirados de
tarefas de workflow, resolve os leases expirados de atividades conforme a
política de retentativa de cada uma, cria uma tarefa de workflow ausente, fecha
as execuções cujo prazo passou e impõe os prazos das atividades. `GET /api/system/repair` mostra a política e os
candidatos atuais, e `POST /api/system/repair/pass` executa uma passagem
imediatamente.

| Superfície | Chamada |
| --- | --- |
| CLI | `dw workflow:repair <workflow-id>` |
| SDK de Go | `handle.Repair(ctx)` para a execução que o handle seleciona, retornando um `client.RepairReceipt` cujo `Outcome` é `client.RepairDispatched` ou `client.RepairNotNeeded` |
| SDK de PHP | `Client::repairWorkflow($workflowId, $runId)` |
| SDK de Python | `await client.repair_workflow(workflow_id)`, para a execução atual |
| SDK de Rust | `client.repair_workflow(workflow_id)` para a execução atual, `client.repair_workflow_run(workflow_id, run_id)` para uma execução selecionada |
| SDK de TypeScript | `handle.repair()` para a execução que o handle seleciona, ou a execução atual quando o handle não tem ID de execução, retornando um `RepairReceipt` cujo `outcome` é `repair_dispatched` ou `repair_not_needed` |

## Recusa de entrada no serviço e recuperação {#service-entry-recovery}

Quando um worker não consegue decodificar a entrada registrada de uma
execução nos parâmetros do workflow, ele informa
`workflow_entry_arguments_mismatch` antes que qualquer código de workflow
rode. O Server mantém a tarefa de workflow com falha como `replay_blocked`,
com `replay_blocked_reason: worker_reported_replay_failure`, e não cria outra
tentativa. A execução continua aberta, com sua entrada, seu histórico e seus
prazos inalterados. Um erro lançado por um código de workflow que chegou a
começar é diferente: ele pode fazer a execução falhar.

Para recuperar:

1. Leia a execução com `GET /api/workflows/{workflowId}/runs/{runId}/debug`.
   Confirme que `latest_workflow_task_failure.reason` é
   `workflow_entry_arguments_mismatch` e que a execução ainda está aberta.
2. Faça o deploy de um código que aceite os argumentos registrados. Mantenha
   os IDs do workflow e da execução, o namespace, a fila, a compatibilidade
   de build, o histórico e os prazos. Nunca edite a entrada armazenada.
3. Confirme que um worker elegível executa o código corrigido; consulte [Quando
   uma execução não consegue seguir o código
   novo](./features/versioning.md#blocked-run).
4. Faça o [reparo](#repair) da execução selecionada.
5. Verifique se a execução é retomada com sua entrada registrada e registra
   seu resultado uma única vez. Se o novo código ainda recusar a entrada, leia
   a nova recusa em vez de reparar de novo.

Consulte [Quando uma execução não consegue seguir o código
novo](./features/versioning.md#blocked-run).

## Redrive de uma execução com falha {#redrive}

O redrive continua uma execução com falha em uma nova execução da mesma
instância de workflow. A nova execução reutiliza os resultados registrados
das etapas concluídas antes da falha e executa de novo o restante do
workflow. Use-o depois de corrigir a causa, para que o trabalho já concluído,
como um pagamento ou um e-mail, não seja repetido.

A execução com falha continua fechada e inalterada. A nova execução, chamada
de sucessora, recebe o próximo número de execução e passa a ser a execução
atual da instância. Seu `continued_from_run_id` nomeia a execução com falha,
e seu evento `WorkflowStarted` registra `recovery_kind: redrive` e
`resume_step_sequence`, a etapa em que a execução é retomada.

A sucessora faz o replay do código de workflow desde o início:

- Uma atividade, uma atividade local ou um workflow filho concluídos na
  execução com falha, inclusive após retentativas, devolvem o resultado
  registrado sem rodar de novo.
- Um efeito colateral ou marcador de versão anterior à etapa com falha
  devolve seu valor registrado.
- Um temporizador simples que disparou antes da etapa com falha é registrado
  como disparado, e não é esperado de novo.
- Um sinal que o workflow esperou e uma falha de atividade que ele capturou
  passam por replay como foram registrados.
- Se a falha ou o timeout de uma atividade encerrou a execução, essa atividade
  é agendada de novo como uma nova execução de atividade, com tentativas novas
  sob a política de retentativa do workflow.
- Se um limite estrutural encerrou a execução, a sucessora é retomada na
  etapa que o código de workflow nunca alcançou.
- Os memos e os atributos de busca passam para a sucessora, tanto os definidos
  quando a execução começou quanto os que o código de workflow gravou antes da
  etapa com falha.
- A sucessora mantém o prazo da execução completa da execução com falha. Seu
  timeout de cada execução recomeça.
- Cada etapa reutilizada carrega `reused_from_run_id` e `reused_recorded_at`,
  então uma sucessora pode passar por um novo redrive e cada etapa é
  reutilizada uma única vez.

### Solicitar um redrive {#request-a-redrive}

Envie `POST /api/workflows/{workflowId}/runs/{runId}/redrive` com um
`request_id` opcional de no máximo 191 caracteres. Um redrive aceito devolve
o ID da execução sucessora e o `resume_step_sequence`. Um redrive recusado
devolve um `reason` e não altera nada. Fazer o redrive de uma execução que já
passou por redrive devolve a sucessora existente. Um `request_id` que um
redrive anterior da mesma instância usou é recusado com
`request_id_already_used`. A forma na CLI é
`dw workflow:redrive <workflow-id> <run-id> --request-id <id>`.

<Tabs groupId="sdk-language">
<TabItem value="go" label="Go" default>

```go
package orders

import (
	"context"

	"go.durable-workflow.com/sdk/client"
)

func redrive(ctx context.Context, sdk *client.Client, workflowID, failedRunID string) (string, error) {
	failed, err := client.SelectRun[string](sdk, workflowID, failedRunID)
	if err != nil {
		return "", err
	}
	successor, _, err := failed.Redrive(ctx, client.RedriveOptions{RequestID: "incident-42"})
	if err != nil {
		return "", err
	}
	return successor.RunID, nil
}
```

O Server compara as definições por revisão, então a execução precisa ter
começado a partir de um workflow registrado com
`worker.WorkflowRegistrationOptions.Revision`, e os workers da sua fila precisam
continuar registrando essa revisão. Consulte
[Redrive](https://go.durable-workflow.com/sdk/client/#Handle.Redrive) na
documentação do Go.

</TabItem>
<TabItem value="php" label="PHP">

```php
<?php

use DurableWorkflow\Client;

function redrive(Client $client, string $workflowId, string $failedRunId): string
{
    $result = $client->redriveWorkflow($workflowId, $failedRunId, 'incident-42');

    return $result['run_id'];
}
```

Os workers de PHP informam automaticamente uma impressão digital de definição
para cada workflow.

</TabItem>
<TabItem value="python" label="Python">

```python
async def redrive(client, workflow_id, failed_run_id):
    result = await client.redrive_workflow(workflow_id, failed_run_id, request_id="incident-42")
    return result.run_id
```

`handle.redrive(request_id=...)` faz o redrive da execução que um handle
seleciona. Os workers de Python informam automaticamente uma impressão
digital de definição para cada workflow.

</TabItem>
<TabItem value="rust" label="Rust">

```rust
use durable_workflow::{Client, Result};

pub async fn redrive(client: &Client, workflow_id: &str, failed_run_id: &str) -> Result<String> {
    let result = client
        .redrive_workflow_run(workflow_id, failed_run_id, Some("incident-42"))
        .await?;
    Ok(result.run_id)
}
```

`handle.redrive(request_id)` faz o redrive da execução que um handle
seleciona. Chame `Worker::set_workflow_definition_sources()` para cada
workflow do qual você quer fazer redrive; um workflow registrado sem
identidade de origem continua rodando, mas o Server se recusa a fazer o
redrive dele.

</TabItem>
<TabItem value="typescript" label="TypeScript">

```ts title="redrive.ts"
import type { Client } from '@durable-workflow/sdk/client';

export async function redrive(client: Client, workflowId: string, failedRunId: string): Promise<string> {
  const receipt = await client.handle(workflowId, failedRunId).redrive({ requestId: 'incident-42' });
  return receipt.runId;
}
```

O Server compara as definições pela revisão, então a execução precisa ter
começado a partir de um workflow definido com
`defineWorkflow(name, run, { revision })`, e os workers da sua fila ainda
precisam registrar essa revisão. Um workflow definido sem revisão continua
rodando, mas o Server se recusa a fazer o redrive dele. Consulte
[`handle.redrive()`](https://typescript.durable-workflow.com/api/sdk/client/WorkflowHandle/#redrive) na referência da API de TypeScript.

</TabItem>
</Tabs>

### Redrive com o código de workflow corrigido {#redrive-corrected-definition}

O redrive executa a sucessora com a mesma definição de workflow da execução
com falha. Quando o código de workflow lançou um erro, o mesmo código
lançaria de novo na mesma etapa, então o Server recusa o redrive com
`workflow_code_failure_requires_corrected_definition`. Quando os workers da
fila da execução informam uma impressão digital de definição diferente da
registrada no início, ele recusa com
`workflow_definition_unavailable_or_changed`. O Server não tem nenhuma opção
para fazer o redrive com um código de workflow alterado.

Corrija o código de atividade, a configuração ou os sistemas downstream e
então faça o redrive. Para uma correção que precise alterar o código de
workflow, guarde o histórico da execução com falha, reconcilie seus efeitos e
inicie um novo workflow com o código corrigido.

### Quando uma execução com falha aceita redrive {#redrive-eligibility}

O Server aceita um redrive quando todas estas condições são verdadeiras:

- a execução é a execução atual da instância e seu status é `failed`;
- uma falha ou um timeout de atividade que o código de workflow não capturou,
  ou um limite estrutural, encerrou a execução. Uma falha do código de workflow
  ou um timeout de workflow é recusado;
- a sucessora consegue fazer o replay de toda etapa anterior à etapa com falha
  a partir do registro dela: uma atividade, uma atividade local ou um workflow
  filho concluídos, sozinhos ou em um grupo paralelo terminado; uma falha de
  atividade que o código de workflow capturou; um efeito colateral; um marcador
  de versão; um upsert de memo ou de atributo de busca; um sinal que o workflow
  esperou; ou um temporizador simples disparado;
- a atividade com falha não estava em um grupo paralelo, e a execução não tem
  workflow pai;
- o prazo da execução completa não passou;
- a impressão digital de definição do workflow registrada no início
  corresponde à que os workers da fila da execução informam.

Uma recusa nomeia a primeira regra que falhou:

| Motivo | Significado |
| --- | --- |
| `run_not_failed` | A execução não está no estado `failed`. |
| `source_run_not_current` | Existe uma execução mais recente da instância. |
| `workflow_code_failure_requires_corrected_definition` | O código de workflow lançou um erro, então o mesmo código lançaria de novo. |
| `unrecorded_failure_boundary` | A falha da execução não nomeia a atividade que a causou, então o Server não sabe qual etapa rodar de novo. Os SDKs de PHP, Rust e TypeScript não nomeiam uma atividade que esgotou o timeout, e nenhum SDK nomeia uma atividade local. |
| `unsupported_parallel_group` | A atividade com falha estava em um grupo paralelo. Os workers iniciam juntos os membros de um grupo, então uma sucessora com apenas alguns deles registrados esperaria para sempre. O SDK de Go também não faz o replay de um grupo terminado de uma execução com falha. |
| `unsupported_history`, `unsupported_timer` | O histórico anterior à falha tem uma etapa que o redrive não consegue copiar: uma espera de condição, um temporizador ou uma atividade cancelados, uma seleção, uma chamada de serviço, ou um temporizador em um escopo de cancelamento ou em um grupo paralelo. O que elas devolvem depende do que mais aconteceu ao redor delas. Os SDKs de PHP e Python esperam sinais por meio de condições. |
| `service_redrive_history_not_qualified` | As etapas anteriores à falha incluem uma atualização aplicada. O handler dela rodou entre duas etapas, e um redrive não mantém essa posição. |
| `unsupported_child_outcome`, `unsupported_open_child` | Uma chamada de workflow filho falhou, foi cancelada ou encerrada, ou ainda estava aberta. |
| `workflow_definition_unavailable_or_changed` | Nenhuma impressão digital de definição foi registrada, ou os workers agora informam uma diferente. |
| `unsupported_source_metadata`, `unsupported_source_link_or_payload` | A execução é filha de outro workflow, e o pai já recebeu a falha dela. O segundo motivo também é devolvido quando a entrada da execução não está mais no armazenamento externo de payloads. |
| `unsupported_pending_signal`, `unsupported_pending_update` | A execução tinha aceitado um sinal ou uma atualização que o código de workflow ainda não havia tratado. A sucessora não pode assumi-los. |
| `unsupported_local_activity` | A execução tem uma atividade local em um grupo paralelo ou em um escopo de cancelamento. Com workers de Go, qualquer atividade local é recusada, porque o SDK de Go não faz o replay das de uma execução com falha. |
| `external_activity_payload_not_supported`, `external_signal_payload_not_supported`, `external_update_payload_not_supported` | Um payload que não é um resultado, como os argumentos de um sinal, está no armazenamento externo de payloads. A retenção poderia apagá-lo enquanto a sucessora ainda precisa dele. |
| `external_activity_result_not_supported`, `external_side_effect_result_not_supported` | Um resultado está em um armazenamento externo que o Server não gerencia. |
| `missing_activity_result`, `unavailable_activity_result` | O resultado de uma atividade concluída está ausente, não pode ser decodificado ou não está mais no armazenamento externo de payloads. |
| `unsupported_visibility_metadata` | O código de workflow gravou um memo ou atributo de busca em uma etapa que a sucessora não reutilizaria. |
| `invalid_activity_retry_history` | As tentativas de uma atividade com retentativas não formam uma sequência de retentativas única e consistente. |
| `execution_deadline_elapsed` | O prazo da execução completa passou. |
| `redrive_turn_projection_not_qualified` | O Server não consegue reconstruir os turnos de workflow de que a sucessora faz replay. |
| `request_id_already_used` | O `request_id` foi usado para outro redrive da instância. |
| `invalid_request_id` | O `request_id` tem mais de 191 caracteres. |
| `already_redriven` | Informado pelo detalhe da execução para uma execução que já passou por redrive. Uma solicitação de redrive para ela devolve a sucessora existente. |
| `run_not_found`, `instance_not_found` | A execução ou a instância não existe no namespace. |

Outros motivos informam um histórico sem a forma esperada, como
`invalid_history`, `events_after_failure`, `missing_start`,
`activity_sequence_gap` e `invalid_failed_step`. Exporte o histórico da
execução e inspecione-o antes de decidir como recuperar.

### Verificar se uma execução aceita redrive {#redrive-check}

A descrição da execução informa `can_redrive` e `redrive_blocked_reason` em
`actions`, e o detalhe da execução no Waterline os exibe. Eles vêm da mesma
verificação que o redrive aplica, exceto que a descrição só verifica se uma
impressão digital foi registrada; a solicitação de redrive também a compara
com a impressão digital atual dos workers.

### Histórico de versões {#redrive-earlier-releases}

O Native Server 3.7.0 passa os memos e os atributos de busca do início para a
sucessora e informa `can_redrive`. A 3.8.0 reutiliza efeitos colaterais e
marcadores de versão, e a 3.11.0 reutiliza temporizadores simples disparados. A
partir da 3.54.0, o Server reutiliza atividades com retentativas, então uma
execução cuja atividade com falha esgotou suas retentativas pode passar por
redrive, e ele aceita falhas de limite estrutural. A partir da 3.74.0, ele
também reutiliza atividades locais, workflows filhos, sinais esperados, falhas
de atividade capturadas, grupos paralelos, upserts de memo e de atributos de
busca e resultados no armazenamento externo de payloads, e aceita um timeout de
atividade como etapa com falha.

## Retentativa no nível do workflow {#workflow-level-retry}

O Server não faz por conta própria a retentativa de um workflow com falha. As
políticas de retentativa de atividades tratam as falhas transitórias no
nível certo, o replay recupera as tarefas de workflow após a perda de um
worker, o [continue-as-new](./features/continue-as-new.md) reinicia de
propósito um workflow de longa duração, o [reparo](#repair) recupera o
transporte de tarefas perdido e o [redrive](#redrive) continua uma execução
com falha quando você pede. Se a sua aplicação precisar de retentativa no
nível do workflow, trate a falha da atividade no código de workflow, ou faça
com que o código que iniciou o workflow inicie um novo.

## Limites dos relatórios de falha {#failure-report-limits}

Os SDKs limitam os relatórios de falha que enviam, para que uma mensagem ou
uma pilha grande demais não faça o Server recusar o relatório. O tipo
original, a decisão de retentativa e a identidade da tentativa permanecem
intactos.

### PHP {#php-failure-report-limits}

O SDK de PHP 3.5.0 e posteriores limitam as mensagens a 62 KiB de UTF-8, as
pilhas a 128 KiB, os metadados opcionais somados a 64 KiB e o relatório
codificado inteiro a 1 MiB, incluindo os marcadores de truncamento. Consulte
[Relatórios de falha
limitados](https://php.durable-workflow.com/build/failures-retries/#bound-failure-diagnostics)
na documentação do PHP.

### Python {#python-failure-report-limits}

O SDK de Python 2.11.0 e posteriores aplicam os mesmos limites. Consulte
[Relatórios de falha limitados](https://python.durable-workflow.com/reference/worker/#bounded-failure-reports)
na documentação do SDK de Python.

### Rust {#rust-failure-report-limits}

O SDK de Rust 4.10.1 e posteriores aplicam os mesmos limites, ou um limite de
transporte menor quando ele é conhecido. Consulte [Relatórios de falha
limitados](https://rust.durable-workflow.com/durable_workflow/guide/errors/index.html#long-error-messages)
na documentação do Rust.

## Cadeias de causas de falhas de atividade {#activity-failure-cause-chains}

Uma falha de atividade pode carregar uma cadeia de causas: uma lista ordenada
de até oito causas portáteis, cada uma com um `type` e uma `message` escritos
pela aplicação, com a causa imediata primeiro. Por exemplo,
`ledger.limit_exceeded` pode informar que foi causada por
`ledger.storage_busy`, que foi causada por `ledger.connection_reset`. O
código de workflow de cada SDK que lê causas vê a mesma lista, e ela
sobrevive à exportação, à importação e ao replay a frio.

As causas são descritivas. O tipo, a mensagem, os detalhes e a flag de não
retentativa do nível superior decidem as retentativas; listar o tipo de uma
causa em `non_retryable_error_types` não tem efeito. Apenas tipos e mensagens
são enviados, nunca nomes de classes, stack traces ou localizações no
código-fonte.

As cadeias de causas exigem o Server nativo 3.54.0 ou posterior com
`DW_ACTIVITY_FAILURE_CAUSES_ENABLED=true`. A configuração vem desativada por
padrão, aceita `true`, `false`, `1` ou `0` e impede a inicialização com
qualquer outro valor. Enquanto ela está desativada, o Server ignora uma lista
de causas e não anuncia nada, então os produtores não enviam nenhuma.

| SDK | Versão | Produtor | Leitor |
| --- | --- | --- | --- |
| Go | v1.0.0 e posteriores | [`dw.FailureCause`](https://go.durable-workflow.com/sdk/#FailureCause) | `ActivityError.Causes` |
| PHP | 3.53.0 e posteriores | [`FailureCause`](https://php.durable-workflow.com/build/failures-retries/#say-why-an-activity-failed) | `ActivityFailed::causes()` |
| Python | 2.45.0 e posteriores | [`FailureCause`](https://python.durable-workflow.com/guides/errors/#tell-it-the-cause) | `ActivityFailed.causes` |
| Rust | 5.13.0 e posteriores | [`FailureCause`](https://rust.durable-workflow.com/durable_workflow/guide/errors/index.html#tell-the-workflow-the-cause) | `ActivityFailure::causes()` |
| TypeScript | 0.6.0 e posteriores | [`FailureCause`](https://typescript.durable-workflow.com/api/sdk/worker/FailureCause/) | `ActivityFailure.causes` |

### Implantar as cadeias de causas {#cause-chain-rollout}

Uma execução que contém uma cadeia de causas vai apenas para workers de
workflow que conseguem lê-la. Esses workers registram a capacidade
`activity_failure_cause_chain_reader`. Implante nesta ordem:

1. Atualize todo worker de workflow da fila para uma das versões de SDK
   acima, para que cada um se registre como leitor.
2. Defina `DW_ACTIVITY_FAILURE_CAUSES_ENABLED=true` e reinicie o Server.
3. Publique o código de atividade que encadeia causas.

Enquanto a configuração está ativada, o Server anuncia a capacidade
`activity_failure_cause_chain`, e os workers de atividade só enviam causas
quando a veem. Uma lista que viola os limites é recusada com
`422 invalid_activity_failure_causes`. Uma fila que ainda tem um worker de
workflow sem a capacidade de leitor a recusa com
`409 activity_failure_causes_reader_unavailable`. Nenhuma das duas recusas
registra a falha. Os SDKs então informam a mesma falha mais uma vez sem
causas, então o resultado e as retentativas da atividade não mudam.

Desativar a configuração depois interrompe novas cadeias de causas, mas
mantém as que já estão retidas. Uma execução que contém uma cadeia continua
indo apenas para workers leitores, para tarefas de workflow, páginas de
histórico, consultas e validação de atualizações.

### Exportar uma execução com causas {#cause-chain-export}

Uma execução que retém uma cadeia de causas só é exportada no envelope de
histórico portátil,
`GET /api/workflows/{workflow_id}/runs/{run_id}/history/export?schema=durable-workflow.portable.history-export&schema_version=1`.
Seu checksum de integridade cobre o texto das causas. A chamada de exportação
portátil de cada SDK o solicita e o verifica, e os replayers dos SDKs o
aceitam. Uma exportação comum em pacote de uma execução assim é recusada com
`409 history_export_portable_envelope_required`, então uma causa nunca é
descartada silenciosamente. O Server só importa o envelope com
`POST /api/workflows/import/history` enquanto a configuração está ativada.

O [contrato do Server](https://github.com/durable-workflow/server/blob/main/docs/contracts/activity-failure-cause-chain.md)
traz os limites exatos, as regras de recusa e o formato do envelope.

## Guias relacionados {#related-guides}

- [Garantias de execução e idempotência](./constraints/execution-guarantees.md)
- [Testes](./testing.md)
- [Monitoramento](./monitoring.md)
