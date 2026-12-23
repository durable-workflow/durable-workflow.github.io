---
sidebar_position: 24
title: Sessões de worker
description: Execute uma série de atividades em um único worker que mantém um lease de sessão, para memória de GPU, arquivos locais ou outro estado local ao processo, com as regras de lease, de admissão e de perda do detentor que o Durable Workflow Server impõe, nos SDKs de Go, PHP, Python, Rust e TypeScript.
tags:
  - activities
  - workers
  - affinity
  - operations
keywords:
  - sessões de worker
  - afinidade de atividade
  - workers com GPU
  - workers com sistema de arquivos local
  - sessões no protocolo de worker
---

import Tabs from '@theme/Tabs';
import TabItem from '@theme/TabItem';
import SdkSupport from '@site/src/components/SdkSupport';

# Sessões de worker {#worker-sessions}

Uma sessão de worker executa uma série de atividades em um único worker. Use
uma quando várias etapas de atividade compartilham algo que um único processo
mantém: um modelo carregado na memória da GPU, arquivos baixados para um
disco local ou uma conexão aberta com um dispositivo. O Server entrega a
sessão a um worker por vez e oferece as atividades da sessão apenas a esse
worker enquanto o lease dele vale.

Uma sessão não torna a memória do processo durável. Se o worker que a mantém
for perdido, outro worker pode assumir a sessão, e precisa reconstruir o que
o worker perdido mantinha.

## O que o Server registra e impõe {#what-the-server-records-and-enforces}

Um workflow nomeia uma sessão em cada atividade que precisa rodar nela. O
comando `schedule_activity` carrega um objeto `worker_session`, e o Server o
registra junto com as opções da atividade:

| Campo | Padrão | Limite |
| --- | --- | --- |
| `session_id` | Obrigatório | Não vazio; único no namespace. |
| `queue` | A fila de tarefas da atividade | Precisa coincidir com a fila da atividade quando ambas estão definidas. |
| `requirements` | Nenhum | Strings de capacidade, como `gpu:nvidia-l4` ou `fs:documents`. |
| `lease_seconds` | 120 | No máximo 86.400. |
| `ttl_seconds` | 1.800 | No máximo 2.592.000 (30 dias). |
| `max_concurrent_activities` | 1 | No máximo 1.000. |
| `create_if_missing` | `true` | |
| `allow_reacquire_after_failure` | `true` | |

O Server oferece a atividade de uma sessão apenas a um worker que:

- usa o protocolo de worker `1.8` ou mais recente;
- registrou a capacidade `worker_sessions` e a marcou como suportada no seu
  manifesto de capacidades;
- faz polling na fila de tarefas da sessão;
- lista cada um dos requisitos da sessão nas `capabilities` do seu registro;
- mantém a sessão, ou pode criá-la ou assumi-la.

O roteamento por fila vem primeiro, então uma sessão nunca move uma atividade
para outra fila. Cada registro de worker também limita as sessões que ele
mantém ao mesmo tempo com `max_concurrent_worker_sessions`.

### Manter uma sessão {#holding-a-session}

No máximo um worker mantém o lease de uma sessão por vez. O Server concede o
lease a um worker quando uma destas condições é verdadeira:

- não existe nenhuma sessão com esse ID e `create_if_missing` é verdadeiro. A
  primeira atividade admitida a cria;
- o worker já a mantém;
- o lease da sessão expirou ou o detentor dela foi perdido, e
  `allow_reacquire_after_failure` é verdadeiro.

Um worker também pode criar a sessão por conta própria antes de fazer
polling, com `POST /api/worker/sessions`. O Server recusa essa requisição com
`worker_not_registered` para um worker que não se registrou, e com
`session_queue_mismatch` quando a fila da sessão não é a do worker.

O lease da sessão não substitui o lease da própria atividade. Cada tentativa
continua tendo seu próprio ID de tentativa, lease, heartbeats, timeouts e
resultado, e um resultado atrasado de uma tentativa substituída é recusado
como para qualquer atividade.

### Ciclo de vida {#lifecycle}

| Evento | Efeito |
| --- | --- |
| Uma atividade na sessão envia heartbeat | Renova o lease da sessão e o lease da tentativa. |
| `POST /api/worker/sessions/{sessionId}/heartbeat` | Renova o lease da sessão sem uma atividade. |
| `DELETE /api/worker/sessions/{sessionId}` | Fecha a sessão. |
| O lease não é renovado a tempo | A sessão passa a `expired`. |
| O registro do detentor fica obsoleto ou desaparece | A sessão passa a `orphaned`. |
| O TTL absoluto passa | A sessão termina com `ttl_expired`. |

Fechar uma sessão e atingir seu TTL encerram aquele ID de sessão
definitivamente: uma atividade posterior nela nunca começa, e termina no seu
timeout schedule-to-start ou schedule-to-close. Dê às atividades de sessão um
desses timeouts e use um novo ID de sessão para trabalho novo. Uma sessão
expirada ou órfã pode ser assumida quando `allow_reacquire_after_failure` é
verdadeiro. O novo detentor mantém o TTL original da sessão; renovar um lease
nunca o estende.

O Server verifica o lease e o TTL de uma sessão quando lê a sessão, então um
status muda na primeira leitura depois que o prazo passa, e não exatamente
no prazo.

Quando o Server não consegue entregar uma sessão a um worker, ele responde
com um destes motivos:

| Motivo | Significado |
| --- | --- |
| `worker_sessions_unavailable` | O worker usa um protocolo anterior ao `1.8`. |
| `session_requirements_not_met` | As capacidades do worker não cobrem os requisitos da sessão. |
| `session_owned_by_another_worker` | Outro worker mantém um lease vigente. |
| `session_missing` | Não existe nenhuma sessão e `create_if_missing` é falso. |
| `session_closed` | A sessão foi fechada e não pode ser reaberta. |
| `session_reacquire_disallowed` | O detentor foi perdido e `allow_reacquire_after_failure` é falso. |
| `session_activity_limit_exceeded` | A sessão já executa `max_concurrent_activities` tentativas. |
| `worker_session_limit_exceeded` | O worker já mantém `max_concurrent_worker_sessions` sessões. |
| `session_not_found`, `session_not_active`, `session_owner_mismatch` | Um heartbeat nomeia uma sessão inexistente, uma que não está ativa ou uma que outro worker mantém. |

### Cancelamento e desligamento {#cancellation-and-shutdown}

O cancelamento do workflow chega a uma atividade em uma sessão pela resposta
ao heartbeat dela, como para qualquer atividade; manter uma sessão nunca
permite que uma atividade o ignore. Um worker deve fechar as sessões que
mantém antes de parar. As atividades que ainda estão rodando terminam,
falham, são canceladas ou expiram sob os leases das suas próprias tentativas.

## Execute atividades em uma sessão {#run-activities-in-a-session}

Cada exemplo baixa um documento e o converte no mesmo worker. O workflow usa
uma sessão por execução, então uma nova execução nunca reutiliza um ID de
sessão que uma execução anterior fechou.

<Tabs groupId="sdk-language">
<TabItem value="go" label="Go" default>

```go
package documents

import (
	"time"

	dw "go.durable-workflow.com/sdk"
	"go.durable-workflow.com/sdk/worker"
	"go.durable-workflow.com/sdk/workflow"
)

type Job struct {
	ID  string
	URL string
}

var (
	Download = dw.Activity[Job, string]("documents.download")
	Convert  = dw.Activity[string, string]("documents.convert")
)

func convertDocument(ctx workflow.Context, job Job) (string, error) {
	options := workflow.ActivityOptions{
		StartToCloseTimeout:    time.Minute,
		ScheduleToStartTimeout: 5 * time.Minute,
		WorkerSession: &workflow.WorkerSessionOptions{
			ID:           "documents:" + job.ID,
			Requirements: []string{"fs:documents"},
		},
	}
	path, err := workflow.CallActivityWithOptions(ctx, Download, job, options)
	if err != nil {
		return "", err
	}
	return workflow.CallActivityWithOptions(ctx, Convert, path, options)
}

func newWorker(registry *worker.Registry) *worker.Worker {
	return worker.New(registry, worker.Config{
		TaskQueue:           "documents",
		WorkerSessions:      true,
		SessionCapabilities: []string{"fs:documents"},
	})
}
```

Requer o Native 3.62.0 ou posterior. Defina `WorkerSessions` no worker de
atividade e no worker de workflow. Uma atividade pode fechar sua sessão com
`worker.CloseWorkerSession(ctx)`, e uma atividade em execução cuja sessão é
perdida para com uma causa que corresponde a `worker.ErrWorkerSessionLost`.
Consulte [Sessões de
worker](https://go.durable-workflow.com/sdk/worker/#CloseWorkerSession) na
documentação do Go.

</TabItem>
<TabItem value="php" label="PHP">

```php
<?php

use DurableWorkflow\Attribute\Workflow;
use DurableWorkflow\Worker\WorkerSessionOptions;
use DurableWorkflow\Worker\WorkflowContext;

final class ConvertDocumentWorkflow
{
    #[Workflow('documents.convert-document')]
    public function run(WorkflowContext $context, string $jobId, string $url): string
    {
        $session = new WorkerSessionOptions(sessionId: 'documents:'.$jobId);
        $options = [
            'start_to_close_timeout' => 60,
            'schedule_to_start_timeout' => 300,
            'worker_session' => $session->toWire(),
        ];

        $path = $context->activity('documents.download', [$jobId, $url], $options);

        return $context->activity('documents.convert', [$path], $options);
    }
}
```

Todo worker de PHP oferece suporte a sessões de worker. Um workflow passa o
array `toWire()` da sessão como a opção `worker_session` da atividade.
`Worker::workerSession($options)` devolve um handle com `create()`,
`renew()` e `close($reason)` para chamadas explícitas de ciclo de vida.

A partir do SDK de PHP 3.63.0, um worker de PHP lista os requisitos que pode
atender com `sessionCapabilities`, por exemplo
`new Worker($client, 'documents', sessionCapabilities: ['gpu:nvidia-l4'])`.
Ele pode então manter sessões cujos `requirements` estejam todos nessa lista.
`maxConcurrentWorkerSessions` limita as sessões que ele mantém ao mesmo tempo,
e o padrão é 10. Workers de PHP anteriores não registram capacidades de
requisito, então só mantêm sessões sem `requirements`. As pontes Laravel e
Symfony leem `worker.session_capabilities` e
`worker.max_concurrent_worker_sessions`.

</TabItem>
<TabItem value="python" label="Python">

```python
from durable_workflow import Worker, WorkerSessionOptions, workflow


@workflow.defn(name="documents.convert-document")
class ConvertDocument:
    def run(self, ctx, job_id, url):
        session = WorkerSessionOptions(
            session_id="documents:" + job_id,
            requirements=("fs:documents",),
        )
        options = dict(
            worker_session=session,
            start_to_close_timeout=60,
            schedule_to_start_timeout=300,
        )
        path = yield ctx.schedule_activity("documents.download", [job_id, url], **options)
        return (yield ctx.schedule_activity("documents.convert", [path], **options))


def build_worker(client, activities):
    return Worker(
        client,
        task_queue="documents",
        workflows=[ConvertDocument],
        activities=activities,
        capabilities=["fs:documents"],
    )
```

Todo worker de Python oferece suporte a sessões de worker; `capabilities`
lista os requisitos que ele atende e `max_concurrent_worker_sessions` limita
as sessões que ele mantém (10 por padrão). `worker.worker_session(options)`
devolve um handle com `create()`, `renew()` e `close(reason)`. Consulte
[Sessões de worker](https://python.durable-workflow.com/guides/activities/#keep-activities-on-one-worker) na documentação do SDK de
Python para uma receita que reconstrói o recurso local após a perda do
detentor.

</TabItem>
<TabItem value="rust" label="Rust">

```rust
use durable_workflow::{Worker, WorkerSessionOptions, json};

pub fn configure(worker: Worker) -> Worker {
    let mut worker = worker.worker_sessions(true).capabilities(["fs:documents"]);
    worker.register_workflow("documents.convert-document", |ctx, input| async move {
        let job_id = input.get(0).and_then(|value| value.as_str()).unwrap_or_default().to_owned();
        let session = WorkerSessionOptions::new(format!("documents:{job_id}"))
            .requirements(["fs:documents"]);
        let path = ctx
            .activity("documents.download", input.clone())
            .in_worker_session(session.clone())
            .await?;
        ctx.activity("documents.convert", json!([path]))
            .in_worker_session(session)
            .await
    });
    worker
}
```

O worker opta pelo recurso com `Worker::worker_sessions(true)` e lista os
requisitos que atende com `capabilities(...)`. Dentro de uma atividade,
`ctx.worker_session()` devolve o handle da sessão. Atividades locais não podem
usar roteamento por sessão. Consulte [Sessões de
worker](https://rust.durable-workflow.com/durable_workflow/struct.WorkerSessionOptions.html)
na documentação do Rust.

</TabItem>
<TabItem value="typescript" label="TypeScript">

```ts title="documents.ts"
import { type ActivityImplementation, Worker } from '@durable-workflow/sdk/worker';
import { defineActivity, defineWorkflow, withActivityOptions } from '@durable-workflow/sdk/workflow';

export const download = defineActivity<[jobId: string, url: string], string>('documents.download');
export const convert = defineActivity<[path: string], string>('documents.convert');

export const convertDocument = defineWorkflow('documents.convert-document', async (ctx, jobId: string, url: string) => {
  const options = {
    startToCloseTimeout: 60,
    scheduleToStartTimeout: 300,
    workerSession: { id: `documents:${jobId}`, requirements: ['fs:documents'] },
  };
  const path = await ctx.activity(withActivityOptions(download, options), jobId, url);
  return ctx.activity(withActivityOptions(convert, options), path);
});

export function buildWorker(activities: ActivityImplementation<readonly never[], unknown>[]): Worker {
  return new Worker({
    endpoint: 'http://localhost:8080',
    token: process.env.DW_WORKER_TOKEN,
    taskQueue: 'documents',
    workflows: [convertDocument],
    activities,
    workerSessions: { capabilities: ['fs:documents'] },
  });
}
```

O worker opta pelo recurso com
`workerSessions`: `capabilities` lista os requisitos que ele atende, e
`maxConcurrentSessions` limita as sessões que ele mantém (10 por padrão). Um
worker que só executa o workflow precisa de `workerSessions: true`. Dentro de
uma atividade, `ctx.closeWorkerSession(reason)` fecha a sessão. Atividades
locais não podem usar roteamento por sessão. Consulte
[`WorkerSessionOptions`](https://typescript.durable-workflow.com/api/sdk/workflow/WorkerSessionOptions/) na referência da API de TypeScript.

</TabItem>
</Tabs>

## Reconstrua o estado após a perda do detentor {#rebuild-state-after-holder-loss}

Quando o detentor desaparece no meio da sequência, as atividades que estavam
rodando se comportam como quaisquer outras: seus leases expiram, o Server
agenda outra tentativa se a
[política de retentativa](../defining-workflows/activities.md#options) delas
permitir e, caso contrário, as marca como falhas, e resultados atrasados são
recusados. Os resultados já confirmados passam por
replay sem executar a atividade de novo. Um novo detentor então assume a
sessão e executa as atividades restantes.

Escreva as atividades de sessão de modo que cada uma consiga reconstruir o
recurso local a partir de uma entrada durável, como o ID do job ou uma URL,
quando ele não estiver presente. Use chaves de idempotência para efeitos
externos que uma tentativa interrompida possa ter iniciado.

## Inspecione sessões {#inspect-sessions}

`GET /api/worker-sessions` lista as sessões do namespace com seu status
(`active`, `closed`, `expired`, `failed` ou `orphaned`), detentor, fila,
requisitos, prazos de lease e de TTL e motivo de falha, e
`GET /api/worker-sessions/{sessionId}` descreve uma delas. O Server anuncia o
contrato de sessões em `GET /api/cluster/info`, em
`worker_protocol.server_capabilities.worker_sessions`, e o publica como
[`worker-sessions-runtime.schema.json`](/platform-protocol-specs/worker-sessions-runtime.schema.json).

## Suporte por SDK {#support-by-sdk}

<SdkSupport features="worker_sessions" />

Um worker PHP precisa do SDK 3.63.0 ou posterior para manter sessões que têm
`requirements`.

## Escolha uma sessão de worker {#choose-a-worker-session}

Prefira atividades comuns quando as etapas forem independentes, e uma única
atividade maior quando a operação inteira for um único efeito colateral atômico.
Use uma sessão apenas quando várias etapas de atividade precisarem compartilhar
um recurso local do worker e o workflow puder arcar com a reconstrução dele
depois que um worker for perdido. Consulte [Que tipo de atividade
usar](../defining-workflows/activities.md#choosing-a-primitive) para ver os
outros tipos.
