---
sidebar_position: 8
title: Heartbeats
description: Informe que uma tentativa de atividade de longa duração está viva, renove seu lease, registre o progresso e fique sabendo de cancelamentos, com as regras de heartbeat do Durable Workflow Server e os SDKs de Go, PHP, Python, Rust e TypeScript.
tags:
  - activities
  - heartbeats
  - timeouts
keywords:
  - heartbeat de atividade
  - timeout de heartbeat
  - progresso da atividade
  - lease da atividade
---

import Tabs from '@theme/Tabs';
import TabItem from '@theme/TabItem';

# Heartbeats {#heartbeats}

Um heartbeat é uma chamada que uma atividade em execução faz para informar ao
Server que sua tentativa ainda está viva. Ele renova o lease da tentativa,
reinicia o timeout de heartbeat, registra um progresso opcional e devolve se a
tentativa deve parar. Envie heartbeats a partir de qualquer atividade que rode
por mais de alguns segundos e dê a ela um timeout de heartbeat, para que um
worker que travou ou caiu seja percebido rapidamente, e não ao fim de um longo
timeout start-to-close. Nesse caso, a tentativa já foi consumida, então defina uma
[política de retentativa](../defining-workflows/activities.md#options) se
outro worker precisar assumir o trabalho.

## O que o Server registra {#what-the-server-records}

Um worker de atividade envia heartbeats com
`POST /api/worker/activity-tasks/{task_id}/heartbeat`. O corpo carrega a
barreira da tentativa da reivindicação (`lease_owner` e
`activity_attempt_id`), mais `registration_token` quando o registro do worker
devolveu um, e os campos opcionais de progresso descritos
[abaixo](#progress-snapshots). O Server recusa qualquer outro campo com
`422 unsupported_request_field`.

Para um heartbeat da tentativa que detém a atividade no momento, o Server, em
uma única transação:

- define o horário do último heartbeat da tentativa;
- renova o lease da tentativa e o lease da sua tarefa pelo timeout de tarefa
  de atividade, 300 segundos por padrão (`DW_ACTIVITY_TASK_TIMEOUT`). Enquanto
  a execução faz a limpeza após uma solicitação de cancelamento, cada
  renovação dura no máximo 10 segundos e nunca ultrapassa o prazo de limpeza;
- move o prazo de heartbeat para o horário em que registra o heartbeat mais o
  `heartbeat_timeout` da atividade;
- registra um evento `ActivityHeartbeatRecorded` com a tentativa, o horário
  do heartbeat, a nova expiração do lease e o progresso;
- responde com `can_continue: true`, `cancel_requested: false`,
  `heartbeat_recorded: true`, `lease_expires_at` e `last_heartbeat_at`.

Um heartbeat nunca move o prazo start-to-close nem o schedule-to-close, então
uma tentativa não consegue rodar por mais tempo enviando heartbeats. Cada
heartbeat aceito acrescenta um evento ao histórico da execução, então envie
heartbeats em uma cadência fixa, e não em um loop apertado.

Quando a tentativa não pode continuar, o Server não registra nada e responde
com `can_continue: false` e um `reason`. `cancel_requested` é `true` quando a
atividade deve parar por causa de um cancelamento, por exemplo com o motivo
`run_cancelled`, `run_terminated`, `activity_cancelled` ou `task_cancelled`.
Uma execução encerrada, uma tentativa encerrada ou substituída e um lease
expirado dão motivos como `run_closed`, `attempt_closed`, `stale_attempt` e
`lease_expired`. Um heartbeat de um dono de lease que não detém mais a
tentativa é recusado com `409`, por exemplo `lease_owner_mismatch` ou
`stale_attempt`. Um heartbeat atrasado nunca recupera um lease que expirou.

## Envie heartbeats {#send-heartbeats}

Cada exemplo importa uma lista de blocos, envia um heartbeat depois de cada
bloco com o progresso até ali e para quando o Server diz que a tentativa não
pode continuar.

<Tabs groupId="sdk-language">
<TabItem value="go" label="Go" default>

```go
package imports

import (
	"context"

	"go.durable-workflow.com/sdk/worker"
)

type ImportInput struct {
	Chunks []string
}

func storeChunk(ctx context.Context, chunk string) error {
	// Write the chunk to the destination, idempotently.
	return nil
}

func importChunks(ctx context.Context, input ImportInput) (int, error) {
	total := float64(len(input.Chunks))
	for index, chunk := range input.Chunks {
		if err := storeChunk(ctx, chunk); err != nil {
			return 0, err
		}
		done := float64(index + 1)
		if err := worker.RecordActivityHeartbeat(ctx, worker.ActivityProgress{
			Message: "importing",
			Current: &done,
			Total:   &total,
			Unit:    "chunks",
		}); err != nil {
			return 0, err
		}
	}
	return len(input.Chunks), nil
}
```

`worker.RecordActivityHeartbeat` espera a resposta do Server. Quando o Server
cancela a tentativa, o contexto da atividade termina e `context.Cause(ctx)` é
`worker.ErrActivityCancelled`; passe `ctx` para as chamadas que a atividade
faz, para que elas também parem. Consulte
[Atividades em Go](https://go.durable-workflow.com/sdk/worker/#RecordActivityHeartbeat).

</TabItem>
<TabItem value="php" label="PHP">

```php
<?php

use DurableWorkflow\Attribute\Activity;
use DurableWorkflow\Worker\ActivityContext;

final class ImportActivities
{
    #[Activity('imports.import-chunks')]
    public function importChunks(ActivityContext $context, array $chunks): int
    {
        foreach ($chunks as $index => $chunk) {
            $this->storeChunk($chunk);
            $context->heartbeat(['chunks_done' => $index + 1, 'chunks_total' => count($chunks)]);
        }

        return count($chunks);
    }

    private function storeChunk(string $chunk): void
    {
        // Write the chunk to the destination, idempotently.
    }
}
```

`heartbeat()` envia seu array como os `details` do progresso. Ele lança
`ActivityCancelled` quando o Server responde que a tentativa precisa parar;
deixe a exceção se propagar. Consulte
[Heartbeats de atividade em PHP](https://php.durable-workflow.com/build/failures-retries/#heartbeat-long-attempts).

</TabItem>
<TabItem value="python" label="Python">

```python
from durable_workflow import activity


async def store_chunk(chunk):
    """Write the chunk to the destination, idempotently."""


@activity.defn(name="imports.import-chunks")
async def import_chunks(chunks):
    ctx = activity.context()
    for index, chunk in enumerate(chunks):
        await store_chunk(chunk)
        await ctx.heartbeat({"chunks_done": index + 1, "chunks_total": len(chunks)})
    return len(chunks)
```

`heartbeat()` envia seu dicionário como os `details` do progresso. Ele lança
`ActivityCancelled` em um cancelamento e `ActivityWorkerLost` quando a
tentativa perdeu sua autoridade; deixe as duas se propagarem. Uma atividade
síncrona usa `ctx.heartbeat_sync()`. Consulte
[Requisições de heartbeat em Python](https://python.durable-workflow.com/guides/activities/#long-activities).

</TabItem>
<TabItem value="rust" label="Rust">

```rust
use durable_workflow::{json, ActivityError, Value, Worker};

async fn store_chunk(_chunk: &Value) -> durable_workflow::Result<()> {
    // Write the chunk to the destination, idempotently.
    Ok(())
}

pub fn register(worker: &mut Worker) {
    worker.register_activity("imports.import-chunks", |ctx, input| async move {
        let chunks = input.get(0).and_then(Value::as_array).cloned().unwrap_or_default();
        for (index, chunk) in chunks.iter().enumerate() {
            store_chunk(chunk).await?;
            let response = ctx
                .heartbeat(json!({"chunks_done": index + 1, "chunks_total": chunks.len()}))
                .await?;
            if response.should_stop() {
                return Err(ActivityError::new("ImportStopped", "the Server stopped this attempt").into());
            }
        }
        Ok(json!(chunks.len()))
    });
}
```

`heartbeat()` envia seu valor como os `details` do progresso e devolve a
resposta do Server. `should_stop()` é verdadeiro quando a resposta tem
`cancel_requested` ou `can_continue: false`. Consulte
[Heartbeats de atividade em Rust](https://rust.durable-workflow.com/durable_workflow/guide/activities/index.html#go-on-where-the-last-attempt-stopped).

</TabItem>
<TabItem value="typescript" label="TypeScript">

```ts title="import-chunks.ts"
import { defineActivity } from '@durable-workflow/sdk/workflow';
import { implementActivity } from '@durable-workflow/sdk/worker';

export const importChunks = defineActivity<[chunks: string[]], number>('imports.import-chunks', {
  startToCloseTimeout: 3_600,
  heartbeatTimeout: 30,
  retryPolicy: { maxAttempts: 5, backoffSeconds: [1, 5, 30] },
});

async function storeChunk(chunk: string, signal: AbortSignal): Promise<void> {
  // Write the chunk to the destination, idempotently, and stop when signal aborts.
  signal.throwIfAborted();
}

export const importChunksActivity = implementActivity(importChunks, async (ctx, chunks) => {
  for (const [index, chunk] of chunks.entries()) {
    await storeChunk(chunk, ctx.signal);
    await ctx.heartbeat({ message: 'importing', current: index + 1, total: chunks.length, unit: 'chunks' });
    ctx.signal.throwIfAborted();
  }
  return chunks.length;
});
```

Quando o Server responde que a tentativa precisa parar, `ctx.signal` é
abortado com um motivo `ActivityStopped`. Consulte
[`ctx.heartbeat()`](https://typescript.durable-workflow.com/api/sdk/worker/ActivityContext/#heartbeat).

</TabItem>
</Tabs>

## Escolha uma cadência {#heartbeat-cadence-and-receipts}

O primeiro prazo de heartbeat começa quando o Server concede o lease da
tentativa, antes de o worker receber a tarefa e antes de o código da atividade
rodar. Cada heartbeat aceito define o próximo prazo como o horário em que o
Server o registrou mais `heartbeat_timeout`. Enviar a requisição ou receber
sua resposta não inicia uma nova janela, então a latência das requisições, as
retentativas de transporte e as pausas no worker consomem a janela. Se nenhum
heartbeat chegar a tempo, o Server faz a tentativa atingir o timeout com o
tipo `heartbeat` e faz uma retentativa segundo a política de retentativa da
atividade; consulte [Timeout de heartbeat](./timeouts.md#heartbeat-timeout).

Escolha uma cadência bem dentro do timeout e limite o trabalho entre dois
heartbeats. Com um timeout de 30 segundos, um heartbeat a cada 10 segundos
pode funcionar se cada bloco de trabalho, mais a requisição e suas
retentativas, couber no tempo restante. Meça esses atrasos e deixe margem. Não
há heartbeat automático de progresso nem agrupamento: a própria atividade
envia cada heartbeat. Heartbeats de registro de worker e heartbeats de tarefa
de workflow não mantêm uma atividade viva.

Uma atividade fica sabendo de um cancelamento pela resposta de um heartbeat,
então uma atividade que nunca envia heartbeats roda até retornar, e o Server
então recusa seu resultado atrasado. Uma única chamada bloqueante precisa de
um helper que envie heartbeats enquanto ela roda; dê à chamada seu próprio
prazo e pare o helper quando a chamada retornar. Workers de Python podem
seguir a [receita da thread auxiliar](https://python.durable-workflow.com/guides/activities/#one-long-blocking-call).

## Snapshots de progresso {#progress-snapshots}

Um heartbeat pode carregar um snapshot de progresso no nível superior do seu
corpo. O Server verifica cada campo que recebe:

| Campo | Tipo |
| --- | --- |
| `message` | String |
| `current` | Número finito |
| `total` | Número finito |
| `unit` | String |
| `details` | Objeto ou array JSON |

Qualquer outro valor é recusado com `422 invalid_heartbeat_progress`. O Server
armazena o snapshot em `ActivityHeartbeatRecorded`, sob `progress`, e o
Waterline e as exportações de histórico mostram o mais recente para a
atividade e sua tentativa.

O `worker.ActivityProgress` do SDK de Go e as opções de heartbeat do SDK de
TypeScript definem os cinco campos. Os SDKs de PHP, Python e Rust enviam o que
você passa para `heartbeat()` como `details`. Mantenha os snapshots pequenos e
voltados a pessoas, como `2 of 5 chunks`; um heartbeat não é um fluxo de log.

## Retome a partir do último heartbeat {#acknowledged-checkpoint}

Uma tentativa repetida pode continuar de onde a anterior parou. Quando um
worker declara a capacidade `activity_heartbeat_resume`, o Server inclui
`last_heartbeat_details` e `last_heartbeat_at` na reivindicação de cada
tentativa de retentativa: os `details` do heartbeat mais recente que qualquer
tentativa anterior da mesma atividade registrou.

| SDK | Leia o último heartbeat em uma retentativa |
| --- | --- |
| Go | `worker.LastActivityHeartbeat(ctx)`, que devolve nil sem um heartbeat registrado, e `worker.ErrActivityHeartbeatResumeUnavailable` quando a reivindicação não pode carregar um, como em uma atividade local |
| PHP | `$context->lastHeartbeatCheckpoint()`, que devolve `null` sem um heartbeat registrado |
| Python | `ctx.last_heartbeat_checkpoint()`, que devolve `None` sem um heartbeat registrado |
| Rust | `ctx.last_heartbeat_checkpoint()`, que devolve `Ok(None)` sem um heartbeat registrado |
| TypeScript | `ctx.lastHeartbeatCheckpoint()`, que devolve `null` sem um heartbeat registrado e lança `ActivityHeartbeatResumeUnavailable` quando a reivindicação não pode carregar um, como em uma atividade local |

Um heartbeat cuja resposta o worker nunca recebeu pode ou não ter sido
registrado, então retome a partir do que a reivindicação diz, e não do que a
tentativa anterior acreditava ter enviado. Os detalhes do heartbeat registram
apenas o progresso da própria atividade: uma operação externa tem seu
próprio ponto de confirmação, então reutilize uma chave de idempotência
estável e verifique o comprovante do provedor antes de repeti-la. Quando uma
operação externa precisar de posse exclusiva, faça o provedor rejeitar tokens
de fencing obsoletos. Consulte
[retentativas de atividade e idempotência](../constraints/execution-guarantees.md#activity-execution-is-at-least-once).
