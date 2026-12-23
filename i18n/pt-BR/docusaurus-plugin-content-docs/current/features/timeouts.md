---
sidebar_position: 19
title: Timeouts
description: Timeouts de execução completa e de cada execução do workflow, limpeza acionada pelo prazo, o lease da tarefa de workflow e os timeouts de atividades, como o Durable Workflow Server os registra e impõe, com exemplos nos SDKs de Go, PHP, Python, Rust e TypeScript.
tags:
  - timeouts
  - deadlines
  - activities
keywords:
  - timeout de execução do workflow
  - timeout de cada execução do workflow
  - timeout de atividade
---

import Tabs from '@theme/Tabs';
import TabItem from '@theme/TabItem';
import SdkSupport from '@site/src/components/SdkSupport';

# Timeouts {#timeouts}

O Server impõe três tipos de prazo:

- **Timeouts de workflow** limitam por quanto tempo um workflow pode rodar: a
  execução completa ou cada execução.
- **O lease da tarefa de workflow** limita por quanto tempo um worker pode
  manter uma tarefa de workflow.
- **Timeouts de atividade** limitam por quanto tempo uma atividade pode
  esperar, rodar ou ficar sem enviar heartbeat.

Todo prazo é estado durável do Server. Ele continua valendo depois que o
processo que o definiu termina, e nenhum SDK ou worker o impõe em nome do
Server.

## Timeouts de workflow {#workflow-timeouts}

Um início pode definir dois timeouts opcionais, em segundos inteiros:

- **`execution_timeout_seconds`** limita o workflow inteiro, ao longo de todas
  as execuções. O Server calcula o prazo da execução completa uma única vez,
  no início, e toda execução que continua como nova o mantém.
- **`run_timeout_seconds`** limita uma execução. O Server calcula um novo
  prazo de execução sempre que uma execução começa, inclusive depois de
  continue-as-new.

O Server aceita cada timeout de 1 a 3.153.600.000 segundos e recusa qualquer
outro valor com `422`. Sem timeout, uma execução não tem prazo desse tipo, a
menos que o namespace defina `max_workflow_execution_timeout_seconds` ou
`max_workflow_run_timeout_seconds`. Um máximo do namespace fornece um timeout
omitido e reduz um maior, e então a resposta do início e o evento
`WorkflowStarted` carregam `workflow_timeout_limits` com os valores
solicitado, máximo e efetivo. Alterar o namespace depois não move os prazos
existentes. O describe mostra os timeouts e os dois prazos. Workflows filhos
aceitam os mesmos dois timeouts nas suas opções de início, onde o timeout de
cada execução não pode exceder o timeout da execução completa.

### Defina timeouts de workflow no início {#set-workflow-timeouts}

Cada exemplo inicia `orders.await-payment` com um timeout de execução
completa de 24 horas e um timeout de cada execução de uma hora.

<Tabs groupId="sdk-language">
<TabItem value="go" label="Go" default>

```go
package orders

import (
	"context"
	"time"

	"go.durable-workflow.com/sdk/client"
)

func StartAwaitPayment(ctx context.Context, sdk *client.Client) error {
	_, err := sdk.StartNamed(ctx, "orders.await-payment", client.StartOptions{
		WorkflowID:       "order-42",
		TaskQueue:        "orders",
		ExecutionTimeout: 24 * time.Hour,
		RunTimeout:       time.Hour,
	}, "order-42")
	return err
}
```

Cada timeout é um `time.Duration` em segundos inteiros; zero o deixa sem
definir. A `ScheduleAction` de um agendamento define `ExecutionTimeout` e
`RunTimeout` para as execuções que ele inicia; consulte
[Agendamentos](./schedules.md).

</TabItem>
<TabItem value="php" label="PHP">

```php
<?php

use DurableWorkflow\Client;

function startAwaitPayment(Client $client): void
{
    $client->startWorkflow(
        workflowType: 'orders.await-payment',
        workflowId: 'order-42',
        taskQueue: 'orders',
        input: ['order-42'],
        executionTimeoutSeconds: 86_400,
        runTimeoutSeconds: 3_600,
    );
}
```

</TabItem>
<TabItem value="python" label="Python">

```python
from durable_workflow import Client


async def start_await_payment(client: Client) -> None:
    await client.start_workflow(
        workflow_type="orders.await-payment",
        task_queue="orders",
        workflow_id="order-42",
        input=["order-42"],
        execution_timeout_seconds=86_400,
        run_timeout_seconds=3_600,
    )
```

</TabItem>
<TabItem value="rust" label="Rust">

```rust
use durable_workflow::{json, Client, Result, WorkflowStartOptions};

pub async fn start_await_payment(client: &Client) -> Result<()> {
    client
        .start_workflow_with_options(
            "orders.await-payment",
            "orders",
            "order-42",
            WorkflowStartOptions::new()
                .execution_timeout_seconds(86_400)
                .run_timeout_seconds(3_600),
            json!(["order-42"]),
        )
        .await?;
    Ok(())
}
```

Passe `0` para deixar um timeout sem definição. Um
`WorkflowResultOptions::timeout` local só faz quem chama parar de esperar;
ele não altera a execução.

</TabItem>
<TabItem value="typescript" label="TypeScript">

```ts title="start-await-payment.ts"
import { Client } from '@durable-workflow/sdk/client';

export async function startAwaitPayment(client: Client): Promise<void> {
  await client.start('orders.await-payment', {
    workflowId: 'order-42',
    taskQueue: 'orders',
    args: ['order-42'],
    executionTimeoutSeconds: 86_400,
    runTimeoutSeconds: 3_600,
  });
}
```

</TabItem>
</Tabs>

### O que acontece quando um prazo passa {#timeout-outcome-and-cleanup}

Quando o prazo da execução completa ou de cada execução passa, o Server
fecha a execução em uma única transação:

- cancela as tarefas de workflow abertas da execução, as atividades abertas
  (com `ActivityCancelled`) e os temporizadores pendentes (com
  `TimerCancelled`);
- registra uma falha com a categoria `timeout`, define o status da execução
  como `failed` com o motivo de fechamento `timed_out` e acrescenta um evento
  terminal `WorkflowTimedOut` cujo `timeout_kind` é `execution_timeout` ou
  `run_timeout`;
- aplica a política de fechamento do pai de cada filho aberto e, se a própria
  execução for um filho, registra o resultado no pai dela, para que a espera
  do pai por ela termine.

O Server não retoma o código de workflow antes. Blocos catch, blocos
`finally` e compensações de saga no workflow não rodam quando o Server impõe
o prazo. Cancelar a execução de uma atividade não desfaz um efeito que ela
já produziu, então mantenha as atividades idempotentes.

Quando uma limpeza precisa acontecer antes de um prazo de negócio, use um
temporizador durável mais curto ou uma espera com prazo no código de
workflow, faça a limpeza ali e deixe o timeout do workflow como a última
barreira de segurança; consulte [Sagas](./sagas.md). Reserve tempo para as
retentativas das atividades e o agendamento dos workers antes dessa barreira.
Os clientes veem uma execução que atingiu o timeout como um resultado com
falha; o Rust, por exemplo, devolve `Error::WorkflowTimedOut` com o motivo
`execution_timeout` ou `run_timeout`.

## Limpeza acionada pelo prazo {#timeout-cleanup}

Em vez disso, uma execução pode reservar a parte final do seu timeout para a
limpeza, iniciando com `timeout_cleanup_seconds` (de 1 a 86.400). Essa reserva
sai do timeout existente e nunca acrescenta tempo depois dele:

- O início precisa de um timeout de execução completa ou de cada execução, e
  a reserva precisa ser menor que cada timeout definido. Com
  `execution_timeout_seconds: 3600` e `timeout_cleanup_seconds: 300`, o trabalho
  recebe 55 minutos e a limpeza os últimos 5. Escolha bem mais de 60 segundos:
  algumas versões dos SDKs
  [podem perder uma limpeza mais curta](./cancel-and-terminate.md#cleanup-steps).
- O Server só admite o início quando um worker ativo na fila de tarefas
  anuncia a capacidade `timeout_cleanup`. Caso contrário, recusa com
  `422 timeout_cleanup_not_supported` e não grava nada.
- Quando um worker observa o prazo do trabalho, o Server registra
  `WorkflowTimeoutCleanupStarted`, e o workflow recebe a interrupção de
  cancelamento cooperativo do seu SDK, com a causa `timeout`, na próxima
  espera durável não resolvida. O código de workflow pode então executar a
  compensação, dentro de uma proteção contra cancelamento.
- A execução ainda fecha como `failed`, com o motivo de fechamento
  `timed_out` e um `WorkflowTimedOut` terminal. O objeto `timeout_cleanup`
  nesse evento, e `run.timeout_cleanup` no describe, registram o resultado da
  limpeza: `completed`, `failed`, `expired` (o próprio timeout passou antes de
  a limpeza terminar) ou `preempted` (um cancelamento ou encerramento
  imediato a interrompeu).

`completed` significa que o código de workflow retornou ou relançou a
interrupção antes do prazo de limpeza. Isso não prova que o código de limpeza
rodou: se a espera em que o workflow estava bloqueado já tinha sido
resolvida, o código pode retornar sem receber a interrupção. Torne a
compensação idempotente e execute-a em todo caminho que possa retornar depois
do prazo do trabalho.

Os workers anunciam `timeout_cleanup` quando o cancelamento cooperativo está
habilitado: SDK de Go 1.20.0 e posteriores, SDK de PHP 3.32.0 e posteriores,
SDK de Python 2.24.0 e posteriores e SDK de Rust 4.25.0 e posteriores. Workers
do SDK de TypeScript 0.3.0 e posteriores que executam workflows o anunciam sem
habilitação explícita. A admissão verifica apenas se pelo menos um worker ativo na fila
o suporta, então atualize todos os workers de uma fila antes de iniciar ali
execuções com `timeout_cleanup_seconds`.

Os cinco SDKs definem a reserva em um início, em um
signal-with-start e no início de um filho: <SdkSupport feature="timeout_cleanup_on_start" />. Cada um verifica a reserva antes
de enviar e relata a recusa `422` com o seu próprio erro:

| SDK | Início e signal-with-start | Filho | Recusa `422` |
| --- | --- | --- | --- |
| Go | `client.StartOptions.TimeoutCleanup` em `client.Start`, `StartNamed` e `client.SignalWithStart` | `workflow.ChildWorkflowOptions.TimeoutCleanup` | `*client.Error` cujo `Code` é `timeout_cleanup_not_supported` |
| PHP | `timeoutCleanupSeconds` em `startWorkflow()` e `signalWithStart()` | a opção de filho `timeout_cleanup_seconds` | `TimeoutCleanupNotSupported` |
| Python | `timeout_cleanup_seconds=` em `start_workflow()`, `signal_with_start()` e `prepare_signal_with_start()` | `ctx.start_child_workflow(..., timeout_cleanup_seconds=...)` | `TimeoutCleanupNotSupported`, com `task_queue` |
| Rust | `WorkflowStartOptions::timeout_cleanup_seconds` | `ChildWorkflowOptions::timeout_cleanup_seconds` | `Error::TimeoutCleanupNotSupported`, com a fila de tarefas |
| TypeScript | `timeoutCleanupSeconds` em `client.start()` e `client.signalWithStart()` | a opção `timeoutCleanupSeconds` de `ctx.child()` | `TimeoutCleanupNotSupportedError`, com `taskQueue` |

Em Go, a espera do workflow devolve um `*workflow.CancellationError` cujo
`Cause` é `workflow.CancellationTimeout`:

```go
_, err := sdk.StartNamed(ctx, "orders.await-payment", client.StartOptions{
	WorkflowID:     "order-42",
	TaskQueue:      "orders",
	RunTimeout:     time.Hour,
	TimeoutCleanup: 5 * time.Minute,
}, "order-42")

// In the workflow:
err := workflow.Sleep(ctx, 24*time.Hour)
var cancelled *workflow.CancellationError
if errors.As(err, &cancelled) && cancelled.Cause == workflow.CancellationTimeout {
	_, _ = workflow.CallActivity(ctx, ReleaseHold, orderID)
	return "", err
}
```

O cliente de Go também recusa a reserva com `timeout_cleanup_unavailable` quando
o Server não anuncia `timeout_cleanup`; consulte [Opções de
início](https://go.durable-workflow.com/sdk/client/#StartOptions) na
documentação do Go. Consulte [Limpeza de tempo limite e orçamento de
histórico](https://php.durable-workflow.com/build/failures-retries/#reserve-cleanup-time-before-a-timeout) para PHP. Em
TypeScript, a espera do workflow rejeita com um `CancelledError` cujo
`cancellationCause` é `'timeout'`; consulte [`timeoutCleanupSeconds`](https://typescript.durable-workflow.com/api/sdk/client/StartWorkflowOptions/#timeoutcleanupseconds) na referência da API de TypeScript.

## Lease da tarefa de workflow {#workflow-task-lease}

Uma tarefa de workflow é uma vez do worker: o worker faz o replay do
histórico e devolve comandos. Ela não é o workflow inteiro, e esperar por um
temporizador, uma atividade ou um sinal não mantém nenhuma tarefa de
workflow. O Server concede o lease de cada tarefa de workflow a um worker por
`DW_WORKFLOW_TASK_TIMEOUT` segundos, 60 por padrão; consulte a
[referência de configuração do Server](../polyglot/server-config-reference.md).

### Heartbeats da tarefa de workflow {#workflow-task-heartbeats}

Um worker renova uma tarefa de workflow longa com
`POST /api/worker/workflow-tasks/{task_id}/heartbeat`. O Server verifica a
tarefa, a tentativa e o dono do lease antes de renovar, e uma renovação
nunca move um prazo de execução, de execução completa ou de atividade.
Heartbeats de registro de worker mantêm o registro de um worker atualizado,
mas não renovam leases de tarefas, e um heartbeat de atividade informa apenas
o progresso da atividade. Mantenha o código de workflow curto: coloque IO e
computação lentos em atividades.

### Expiração do lease {#workflow-task-lease-expiry}

Quando um lease expira antes de o worker concluir a tarefa, a passada de
reparo do Server limpa a reivindicação e oferece a tarefa de novo, para que
outro worker possa fazer o replay do histórico e continuar. A conclusão do
worker antigo é recusada depois que a reivindicação dele deixa de existir. A
expiração não para o processo antigo, não reabre uma execução fechada, não
acrescenta retentativas de negócio nem redefine um prazo.

## Timeouts de atividade {#activity-timeouts}

Cada comando `schedule_activity` pode carregar quatro timeouts, em segundos
inteiros de no mínimo 1. O Server os registra com a atividade e os impõe ele
mesmo:

| Timeout | Limita | Ao expirar |
| --- | --- | --- |
| Schedule-to-start | O tempo desde o agendamento, ou desde que uma retentativa fica disponível, até que um worker reivindique a tentativa. | Faz nova tentativa enquanto restarem tentativas. |
| Start-to-close | Uma tentativa, da reivindicação ao resultado. Cada tentativa recebe um novo prazo. | Faz nova tentativa enquanto restarem tentativas. |
| Schedule-to-close | A atividade inteira, ao longo de todas as tentativas. Definido uma vez, nunca redefinido. | Sempre terminal, mesmo com tentativas restantes. |
| Heartbeat | O maior intervalo entre heartbeats de uma tentativa em andamento. | Faz nova tentativa enquanto restarem tentativas. |

Uma atividade tem [uma tentativa por padrão](../defining-workflows/activities.md#options),
então, sem uma política de retentativa, o primeiro timeout é definitivo.

Em uma mesma chamada, o timeout de heartbeat não pode exceder o timeout
start-to-close, e nem o timeout start-to-close nem o schedule-to-start podem
exceder o timeout schedule-to-close; caso contrário, o Server recusa a
conclusão. No Native Server 3.35.0 e posteriores, uma atividade que não
define nenhum dos timeouts start-to-close, schedule-to-close e de heartbeat
recebe um
[prazo padrão de uma hora](../defining-workflows/activities.md#options).

Quando um prazo passa, o Server fecha a tentativa. Ele agenda uma
retentativa conforme a política de retentativa registrada da atividade, ou
registra um evento terminal `ActivityTimedOut` com `timeout_kind` definido
como `schedule_to_start`, `start_to_close`, `schedule_to_close` ou
`heartbeat`, registra uma falha com a categoria `timeout` e acorda o
workflow. Fechar uma tentativa não para o código da atividade: o worker fica
sabendo disso no próximo heartbeat, e um código que nunca envia heartbeat
roda até retornar.

### Timeout schedule-to-start {#schedule-to-start-timeout}

Use-o para perceber que nenhum worker está atendendo à fila da atividade.
Uma retentativa recebe uma nova janela schedule-to-start, medida a partir do
momento em que a retentativa fica disponível.

### Timeout start-to-close {#start-to-close-timeout}

Defina-o um pouco acima do tempo máximo que uma tentativa deve levar. Assim,
uma tentativa lenta falha e é repetida em vez de prender a atividade para
sempre.

### Timeout schedule-to-close {#schedule-to-close-timeout}

Use-o para limitar o custo total de uma atividade instável, qualquer que
seja sua política de retentativa.

### Timeout de heartbeat {#heartbeat-timeout}

O primeiro prazo de heartbeat começa quando o Server concede o lease da
tentativa. Cada heartbeat aceito define o próximo prazo como o horário em que
o Server o registra mais o timeout; ele não soma ao prazo anterior. Envie
heartbeats bem dentro da janela, para dar margem à entrega, a pausas e à
latência das requisições. Um heartbeat de uma tentativa que expirou ou foi
substituída é recusado e não recupera o lease. Consulte
[Heartbeats](./heartbeats.md).

### Defina timeouts de atividade {#set-activity-timeouts}

Cada exemplo chama `reports.build` com os quatro timeouts e três tentativas.

<Tabs groupId="sdk-language">
<TabItem value="go" label="Go" default>

```go
package reports

import (
	"time"

	dw "go.durable-workflow.com/sdk"
	"go.durable-workflow.com/sdk/workflow"
)

type Report struct {
	ID string
}

var BuildReport = dw.Activity[Report, string]("reports.build")

func buildReport(ctx workflow.Context, input Report) (string, error) {
	return workflow.CallActivityWithOptions(ctx, BuildReport, input, workflow.ActivityOptions{
		ScheduleToStartTimeout: 30 * time.Second,
		StartToCloseTimeout:    5 * time.Minute,
		ScheduleToCloseTimeout: 10 * time.Minute,
		HeartbeatTimeout:       15 * time.Second,
		RetryPolicy:            &workflow.ActivityRetryPolicy{MaxAttempts: 3},
	})
}
```

</TabItem>
<TabItem value="php" label="PHP">

```php
<?php

use DurableWorkflow\Attribute\Workflow;
use DurableWorkflow\Worker\WorkflowContext;

final class BuildReportWorkflow
{
    #[Workflow('reports.build-report')]
    public function run(WorkflowContext $context, string $reportId): string
    {
        return $context->activity('reports.build', [$reportId], [
            'schedule_to_start_timeout' => 30,
            'start_to_close_timeout' => '5 minutes',
            'schedule_to_close_timeout' => '10 minutes',
            'heartbeat_timeout' => 15,
            'retry_policy' => ['max_attempts' => 3],
        ]);
    }
}
```

</TabItem>
<TabItem value="python" label="Python">

```python
from durable_workflow import ActivityRetryPolicy, workflow


@workflow.defn(name="reports.build-report")
class BuildReport:
    def run(self, ctx, report_id):
        return (yield ctx.schedule_activity(
            "reports.build",
            [report_id],
            schedule_to_start_timeout=30,
            start_to_close_timeout=300,
            schedule_to_close_timeout=600,
            heartbeat_timeout=15,
            retry_policy=ActivityRetryPolicy(max_attempts=3),
        ))
```

</TabItem>
<TabItem value="rust" label="Rust">

```rust
use durable_workflow::{json, ActivityOptions, ActivityRetryPolicy, Worker};
use std::time::Duration;

pub fn register(worker: &mut Worker) {
    worker.register_workflow("reports.build-report", |ctx, input| async move {
        let report_id = input.get(0).cloned().unwrap_or_default();
        let options = ActivityOptions::new()
            .schedule_to_start_timeout(Duration::from_secs(30))
            .start_to_close_timeout(Duration::from_secs(300))
            .schedule_to_close_timeout(Duration::from_secs(600))
            .heartbeat_timeout(Duration::from_secs(15))
            .retry_policy(ActivityRetryPolicy::new(3));
        ctx.activity_with_options("reports.build", options, json!([report_id])).await
    });
}
```

</TabItem>
<TabItem value="typescript" label="TypeScript">

```ts title="build-report.ts"
import { defineActivity, defineWorkflow } from '@durable-workflow/sdk/workflow';

const build = defineActivity<[reportId: string], string>('reports.build', {
  scheduleToStartTimeout: 30,
  startToCloseTimeout: 300,
  scheduleToCloseTimeout: 600,
  heartbeatTimeout: 15,
  retryPolicy: { maxAttempts: 3 },
});

export const buildReport = defineWorkflow('reports.build-report', async (ctx, reportId: string) => {
  return await ctx.activity(build, reportId);
});
```

</TabItem>
</Tabs>

[Opções de atividade entre SDKs](../defining-workflows/activities.md#options) mapeia cada
opção, suas unidades e seu campo no Server. Os limites de payload, de
histórico e de trabalho pendente são um contrato à parte; consulte
[Limites estruturais](../constraints/structural-limits.md).
