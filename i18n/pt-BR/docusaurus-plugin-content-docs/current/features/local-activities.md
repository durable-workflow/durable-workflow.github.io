---
sidebar_position: 23
title: Atividades locais
description: Execute uma atividade curta dentro do worker de workflow durante a tarefa de workflow, com as tentativas, retentativas e o resultado que o Durable Workflow Server registra como histórico comum de atividade, nos SDKs de Go, PHP, Python, Rust e TypeScript.
tags:
  - activities
  - workers
  - execution
keywords:
  - atividades locais
  - localActivity
  - record_local_activity
  - atividade no mesmo processo
  - lease da tarefa de workflow
---

import Tabs from '@theme/Tabs';
import TabItem from '@theme/TabItem';
import SdkSupport from '@site/src/components/SdkSupport';

# Atividades locais {#local-activities}

Uma atividade local roda dentro do worker de workflow enquanto ele mantém uma
tarefa de workflow, em vez de passar por uma fila de tarefas de atividade. O
próprio worker executa as tentativas e as informa junto com a conclusão da
tarefa. O Server as registra como histórico comum de atividade, então o
replay, a exportação de histórico e o Waterline veem uma atividade como
qualquer outra, marcada como local.

Use uma atividade local para trabalho curto e idempotente que o próprio
worker de workflow consegue fazer, como uma leitura de cache, uma validação
rápida ou uma chamada a um serviço interno rápido. Use uma
[atividade](../defining-workflows/activities.md) comum para I/O lento,
trabalho pesado de CPU, trabalho que precisa de workers ou fila próprios e
qualquer coisa que deva continuar rodando se o worker de workflow for
perdido.

## O que o Server registra {#what-the-server-records}

Uma atividade local chega ao Server como um comando `record_local_activity`
na conclusão de uma tarefa de workflow. O comando carrega o tipo da
atividade, seus argumentos, suas configurações de retentativa e de timeout,
cada tentativa que o worker executou com seu resultado e seus heartbeats, e o
resultado ou a falha final. O Server:

- exige que o comando liste suas tentativas;
- exige que o worker que mantém a tarefa tenha registrado a capacidade
  `local_activities` e a tenha marcado como suportada no seu manifesto de
  capacidades e, caso contrário, recusa com `409 worker_capability_not_supported`;
- recusa as opções que só fazem sentido para uma atividade em fila: uma fila
  de tarefas, uma sessão de worker e um timeout schedule-to-start;
- registra a atividade na mesma transação que o restante da conclusão:
  `ActivityScheduled`, `ActivityStarted`, um `ActivityHeartbeatRecorded` por
  heartbeat informado, `ActivityRetryScheduled` entre as tentativas e um
  evento terminal: `ActivityCompleted`, `ActivityFailed`, `ActivityTimedOut`
  ou `ActivityCancelled`. Cada evento carrega `execution_mode: local` e
  `local_activity: true`, e as opções da execução de atividade registram
  `execution_mode: local`;
- não cria nenhuma tarefa de atividade, então nenhum worker de atividade
  jamais faz polling por ela.

O Server limita cada comando: no máximo 100 tentativas, no máximo 1.000
heartbeats por tentativa e por comando, um tempo de tentativa ou de heartbeat
de no máximo sete dias, um backoff de retentativa de no máximo 86.400
segundos e detalhes de falha de no máximo 64 KiB. Ele recusa uma conclusão
cujo comando viole esses limites e não registra nada dela.

Os workers também podem usar o caminho preparado que o Server anuncia como
`prepared_local_activities`. Nele, o Server admite cada tentativa antes de o
callback rodar e registra seus heartbeats e seu resultado à medida que
acontecem. Esse é o caminho que uma atividade local segue dentro de um escopo
de cancelamento ou de um grupo paralelo, onde um SDK oferece suporte a isso.

As métricas de operador contam as atividades locais separadamente das
atividades em fila, em `activities.local`, `activities.local_open` e
`activities.local_attempts`. O Server publica o contrato em
`GET /api/cluster/info`, em
`worker_protocol.server_capabilities.local_activities`.

## Chame uma atividade local {#call-a-local-activity}

Cada exemplo valida um endereço com uma atividade local que permite três
tentativas de no máximo dez segundos cada. A atividade precisa estar
registrada no mesmo worker que o workflow.

<Tabs groupId="sdk-language">
<TabItem value="go" label="Go" default>

```go
package addresses

import (
	"time"

	dw "go.durable-workflow.com/sdk"
	"go.durable-workflow.com/sdk/worker"
	"go.durable-workflow.com/sdk/workflow"
)

type Address struct {
	Street string
	City   string
}

var Validate = dw.Activity[Address, bool]("addresses.validate")

func checkAddress(ctx workflow.Context, address Address) (bool, error) {
	return workflow.CallLocalActivityWithOptions(ctx, Validate, address, workflow.LocalActivityOptions{
		StartToCloseTimeout: 10 * time.Second,
		RetryPolicy:         &workflow.ActivityRetryPolicy{MaxAttempts: 3},
	})
}

func newWorker(registry *worker.Registry) *worker.Worker {
	return worker.New(registry, worker.Config{TaskQueue: "addresses", LocalActivities: true})
}
```

O worker opta pelo recurso com `worker.Config.LocalActivities`, e o registro
falha com `local_activities_unavailable` em um Server que não as anuncia. Uma
atividade local também pode rodar em um escopo de cancelamento ou em um ramo de
`workflow.Parallel`, pelo caminho preparado. Um worker com um `Protector` de
payload recusa atividades locais. Consulte [Atividades
locais](https://go.durable-workflow.com/sdk/workflow/#CallLocalActivity) na
documentação do Go.

</TabItem>
<TabItem value="php" label="PHP">

```php
<?php

use DurableWorkflow\Attribute\Workflow;
use DurableWorkflow\Worker\WorkflowContext;

final class CheckAddressWorkflow
{
    #[Workflow('addresses.check')]
    public function run(WorkflowContext $context, array $address): bool
    {
        return $context->localActivity('addresses.validate', [$address], [
            'start_to_close_timeout' => 10,
            'retry_policy' => ['max_attempts' => 3],
        ]);
    }
}
```

Todo worker de PHP oferece suporte a atividades locais; não é preciso optar
pelo recurso. `localActivity()` aceita `retry_policy`,
`start_to_close_timeout`, `schedule_to_close_timeout` e `heartbeat_timeout`, e
lança `InvalidArgumentException` para qualquer outra opção. Um worker criado
com `activityProcesses: true` e
`enablePreparedLocalActivities: true` usa o caminho preparado, que também
permite uma `cancellation_policy`. Ative ou desative essa opção somente quando nenhuma execução
estiver aberta.

**Sem `enablePreparedLocalActivities`, uma atividade local não pode rodar em um escopo de
cancelamento aberto.** A execução fica parada
ali. Use uma atividade normal no lugar, ou rode a local depois do escopo. Dentro de um escopo
cancelado, uma limpeza pode ter uma em um [escudo](./cancel-and-terminate.md#shield).

</TabItem>
<TabItem value="python" label="Python">

```python
from durable_workflow import workflow


@workflow.defn(name="addresses.check")
class CheckAddress:
    def run(self, ctx, address):
        return (yield ctx.local_activity(
            "addresses.validate",
            [address],
            start_to_close_timeout=10,
            retry_policy={"max_attempts": 3},
        ))
```

Todo worker de Python que executa workflows oferece suporte a atividades
locais; não é preciso optar pelo recurso. `ctx.local_activity()` aceita
`retry_policy`, `start_to_close_timeout`, `schedule_to_close_timeout`,
`heartbeat_timeout` e, no caminho preparado, `cancellation_policy`. Um
workflow que exige proteção de payload não pode chamar uma.

</TabItem>
<TabItem value="rust" label="Rust">

```rust
use durable_workflow::{ActivityRetryPolicy, LocalActivityOptions, Worker, json};
use std::time::Duration;

pub fn configure(worker: Worker) -> Worker {
    let mut worker = worker.local_activities(true);
    worker.register_workflow("addresses.check", |ctx, input| async move {
        let address = input.get(0).cloned().unwrap_or_default();
        ctx.local_activity_with_options(
            "addresses.validate",
            LocalActivityOptions::new()
                .retry_policy(ActivityRetryPolicy::new(3))
                .start_to_close_timeout(Duration::from_secs(10)),
            json!([address]),
        )
        .await
    });
    worker
}
```

O worker opta pelo recurso com `Worker::local_activities(true)` e registra a
atividade com os métodos de registro comuns. Callbacks assíncronos precisam
ceder o controle ao Tokio. Consulte [Atividades
locais](https://rust.durable-workflow.com/durable_workflow/struct.LocalActivityOptions.html)
na documentação do Rust.

</TabItem>
<TabItem value="typescript" label="TypeScript">

```ts title="check-address.ts"
import { defineActivity, defineWorkflow } from '@durable-workflow/sdk/workflow';

interface Address {
  street: string;
  city: string;
}

const validate = defineActivity<[address: Address], boolean>('addresses.validate', {
  startToCloseTimeout: 10,
  retryPolicy: { maxAttempts: 3 },
});

export const checkAddress = defineWorkflow('addresses.check', async (ctx, address: Address) => {
  return await ctx.localActivity(validate, address);
});
```

Um worker que executa workflows oferece suporte a atividades locais; não é
preciso optar pelo recurso. Uma atividade local roda apenas no escopo raiz e
fora de `ctx.all()` e de outros combinadores, e sua referência não pode
definir uma `taskQueue`, um `scheduleToStartTimeout` nem a política de
cancelamento `abandon`. Consulte
[`ctx.localActivity()`](https://typescript.durable-workflow.com/api/sdk/workflow/WorkflowContext/#localactivity) na referência da API de TypeScript.

</TabItem>
</Tabs>

## Retentativas, timeouts e heartbeats {#retries-timeouts-and-heartbeats}

O worker executa cada tentativa enquanto mantém a tarefa de workflow e
renova o lease da tarefa enquanto a tentativa roda. Os timeouts significam o
mesmo que significam para uma atividade em fila:

| Timeout | Limita |
| --- | --- |
| `start_to_close_timeout` | Uma tentativa. Sem timeout definido, os cinco SDKs dão uma hora a cada tentativa. |
| `schedule_to_close_timeout` | Todas as tentativas e seu backoff, somados. |
| `heartbeat_timeout` | O intervalo entre dois heartbeats durante uma tentativa. |

Ao contrário de uma atividade comum, uma atividade local tem uma única tentativa,
a menos que sua política de retentativa defina mais, porque cada retentativa deixa
a tarefa de workflow esperando. Uma política permite no máximo 100 tentativas. Uma
falha que esgota as tentativas chega ao código de workflow como a falha de
atividade comum do SDK, como acontece com uma atividade em fila; consulte [Falhas
e recuperação](../failures-and-recovery.md#handling-exceptions).

No caminho inline, o worker aguarda o backoff de cada retentativa enquanto
mantém a tarefa de workflow, então todo o cronograma de retentativas precisa
caber dentro de uma única tarefa de workflow. Mantenha as atividades locais
curtas e seus cronogramas de retentativa pequenos, e use uma atividade em
fila para cronogramas longos.

## Perda do worker e replay {#worker-loss-and-replay}

O replay lê o evento terminal registrado e devolve seu resultado ou sua
falha. Ele nunca executa de novo uma atividade local concluída.

O resultado só se torna durável quando o Server confirma a conclusão. Se o
worker for perdido antes, ou perder o lease da tarefa enquanto uma tentativa
roda, ele não informa nada. O lease da tarefa de workflow expira, outro
worker reivindica a tarefa, faz o replay do histórico e executa a atividade
local de novo a partir da primeira tentativa. Torne as atividades locais
seguras para repetir, por exemplo passando uma chave de idempotência ao
sistema que elas chamam.

Um worker que você para, por exemplo em uma implantação, termina primeiro suas atividades
locais. Ele tem para isso [tanto tempo](../deployment.md#sdk-worker-pod-shutdown) quanto para
as atividades comuns.

No caminho preparado, uma tentativa que um worker perdido deixou rodando é
registrada como interrompida quando seu lease se esgota, e passa por
retentativa se ainda restarem tentativas.

## Escolha entre uma atividade local e uma em fila {#choose-local-or-queued}

| Necessidade | Use |
| --- | --- |
| Uma etapa rápida e idempotente que o próprio worker de workflow consegue fazer | Uma atividade local |
| I/O lento, trabalho pesado de CPU ou um cronograma de retentativas longo | Uma [atividade](../defining-workflows/activities.md) em fila |
| Frota de workers, fila de tarefas ou limites de taxa próprios | Uma atividade em fila, com [admissão na fila de tarefas](../polyglot/task-queue-admission.md) |
| Várias etapas de atividade em um único worker que mantém um recurso local | Uma [sessão de worker](./worker-sessions.md) |
| Um valor registrado sem retentativas, timeouts nem heartbeats | Um [efeito colateral](./side-effects.md) |

## Suporte por SDK {#support-by-sdk}

<SdkSupport features="local_activities" />

- **Go:** as atividades locais também rodam em escopos de cancelamento e grupos
  paralelos.
- **PHP:** `enablePreparedLocalActivities` ativa o caminho preparado.
- **TypeScript:** as atividades locais rodam no escopo raiz, fora de
  combinadores.

Consulte [Que tipo de atividade
usar](../defining-workflows/activities.md#choosing-a-primitive) para saber
quando usar uma.
