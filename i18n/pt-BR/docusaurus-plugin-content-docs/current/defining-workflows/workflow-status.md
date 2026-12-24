---
sidebar_position: 5
title: Status do workflow
description: Os status de execução, as faixas de status e os motivos de fechamento que o Durable Workflow Server registra, e como ler o status de uma execução e esperar pelo seu resultado em cada SDK.
tags:
  - authoring
  - visibility
keywords:
  - status do workflow
  - motivo de fechamento
  - faixa de status
---

import Tabs from '@theme/Tabs';
import TabItem from '@theme/TabItem';
import ThemedImage from '@site/src/components/ThemedImage';

# Status do workflow {#workflow-status}

O Server mantém um status para cada execução. Descrever um workflow devolve
o status da sua execução atual, e descrever uma execução pelo seu ID de
execução devolve o status dessa execução.

## Valores de status {#status-values}

| Status | Significado | Faixa de status |
| --- | --- | --- |
| `pending` | A execução tem uma tarefa de workflow pronta para um worker reivindicar. | `running` |
| `running` | Uma tarefa de workflow está sob lease de um worker. | `running` |
| `waiting` | A execução está bloqueada em uma etapa durável, como uma atividade, um temporizador, um sinal ou uma condição. | `running` |
| `completed` | O workflow devolveu um resultado ou fez continue-as-new. | `completed` |
| `failed` | O workflow falhou, ou um timeout de run ou de execução o fechou. | `failed` |
| `cancelled` | Um comando de cancelamento aceito fechou a execução. | `failed` |
| `terminated` | Um comando de encerramento aceito fechou a execução. | `failed` |

`pending`, `running` e `waiting` são abertos; os outros quatro são
terminais. Uma execução terminal nunca é reaberta. A resposta de describe
também informa `status_bucket` e `is_terminal`.

Uma execução fechada também tem um `closed_reason`:

| `closed_reason` | Status |
| --- | --- |
| `completed` | `completed` |
| `continued` | `completed`: a execução [fez continue-as-new](/docs/features/continue-as-new) para uma nova execução do mesmo ID de workflow. |
| `failed` | `failed` |
| `timed_out` | `failed`: um [timeout de run ou de execução](/docs/features/timeouts) expirou. |
| `cancelled` | `cancelled` |
| `cleanup_timed_out` | `cancelled`: o limite de tempo da limpeza acabou. |
| `cleanup_failed` | `cancelled`: a limpeza terminou com um erro. A resposta sobre a execução traz o erro em `cleanup_failure`. |
| `terminated` | `terminated` |

Uma execução que fez continue-as-new fica `completed` com motivo
`continued`, então uma listagem a mostra na faixa de concluídas enquanto o
motivo informa aos operadores que o workflow seguiu adiante. Leia o ID do
workflow de novo para chegar à nova execução.

## Máquina de estados {#state-machine}

<ThemedImage
  lightSrc="https://mermaid.ink/img/pako:eNpdksFShTAMRX8l06UjG5csXPkHLq2LSMOz80rKtOljnDf8u2lBUboh3HsPTVruZoiOTA8mCwq9eLwknLrbk2XQ1USwJs7E1gBmqBXcN7eut4d36LpnUNl5vhzGLjQzFWate0BYYrpSgkCYKYN8UlPGEBcQzNeD35nGL-il8TWvRhO0F9YPupLwI5C2SvNB78Tf1ja6xiBRjuFGecuv2-NnkjphXydPAjgMNAu5LdFmr5EhTnMg1fuj-0RSEmtTSW3WzYvOpwfGtJzoEX34h1ahgeInhWKR837IA4UGbeXJF0qTZ2wN_daWzSOYSV_Ru3rD7das0VOYyKpgjaMRSxBrLK81jEXi6xcPakoqpEqZ3fFb7PL6DS-PuMA?type=png"
  darkSrc="https://mermaid.ink/img/pako:eNpdkrFSwzAMhl9F55GjC2MGJt6AETOIWC2-OnJOlpvjen13ZCcQqJco__9_sWTn6sYcyA3giqLSS8ST4HS4PHkGW10E7_JM7B1ggVbBdXXbent4h8PhGUwOkU-7sQndlMps9QAIS5YzCSTCQgX0k7pyTHkBxXLe-Y3p_IJRO9_yZnTBemH7YKiCH4msVZp3eiP-trbSLQZCJacLlTV_Wx8_k7QJhza5KOA40qwU1kSfvUXGPM2JTB_27oW0CltTYjbb5tXmswNjWu7oI8b0D21CBzVOBuWq9_shj5Q6tJZ3vpJMkbE39Ft7do_gJnvFGNoN91vzzk5hIm-CdwHl7J3nW0ti1fz6xaM5KpVMqXPY_4lNvn0D-s63fQ?type=png"
  lightLink="https://mermaid.live/edit#pako:eNpdksFShTAMRX8l06UjG5csXPkHLq2LSMOz80rKtOljnDf8u2lBUboh3HsPTVruZoiOTA8mCwq9eLwknLrbk2XQ1USwJs7E1gBmqBXcN7eut4d36LpnUNl5vhzGLjQzFWate0BYYrpSgkCYKYN8UlPGEBcQzNeD35nGL-il8TWvRhO0F9YPupLwI5C2SvNB78Tf1ja6xiBRjuFGecuv2-NnkjphXydPAjgMNAu5LdFmr5EhTnMg1fuj-0RSEmtTSW3WzYvOpwfGtJzoEX34h1ahgeInhWKR837IA4UGbeXJF0qTZ2wN_daWzSOYSV_Ru3rD7das0VOYyKpgjaMRSxBrLK81jEXi6xcPakoqpEqZ3fFb7PL6DS-PuMA"
  darkLink="https://mermaid.live/edit#pako:eNpdkrFSwzAMhl9F55GjC2MGJt6AETOIWC2-OnJOlpvjen13ZCcQqJco__9_sWTn6sYcyA3giqLSS8ST4HS4PHkGW10E7_JM7B1ggVbBdXXbent4h8PhGUwOkU-7sQndlMps9QAIS5YzCSTCQgX0k7pyTHkBxXLe-Y3p_IJRO9_yZnTBemH7YKiCH4msVZp3eiP-trbSLQZCJacLlTV_Wx8_k7QJhza5KOA40qwU1kSfvUXGPM2JTB_27oW0CltTYjbb5tXmswNjWu7oI8b0D21CBzVOBuWq9_shj5Q6tJZ3vpJMkbE39Ft7do_gJnvFGNoN91vzzk5hIm-CdwHl7J3nW0ti1fz6xaM5KpVMqXPY_4lNvn0D-s63fQ"
  alt="Máquina de estados de uma execução de workflow: um início cria uma execução pending; uma execução pending passa a running quando um worker obtém o lease da sua tarefa de workflow, a waiting enquanto espera por uma etapa durável e de volta a pending quando a etapa é resolvida; uma execução aberta é fechada como completed, failed, cancelled ou terminated."
/>

## Leia o status de uma execução {#read-a-runs-status}

Cada exemplo descreve a execução atual de `order-1042` e depois espera até
20 segundos pelo seu resultado. Um timeout de observação apenas interrompe a
espera de quem chama. Ele não cancela o workflow, e outro chamador pode
descrevê-lo de novo mais tarde com o mesmo ID de workflow.

<Tabs groupId="sdk-language">
<TabItem value="go" label="Go" default>

```go
package orders

import (
	"context"
	"fmt"
	"time"

	dw "go.durable-workflow.com/sdk"
	"go.durable-workflow.com/sdk/client"
)

func Observe(ctx context.Context, sdk *client.Client) (string, error) {
	handle, err := client.SelectWorkflow[string](ctx, sdk, "order-1042")
	if err != nil {
		return "", err
	}
	description, err := handle.Describe(ctx)
	if err != nil {
		return "", err
	}
	if description.Status == dw.RunStatusCompleted && description.ClosedReason == dw.ClosedReasonContinued {
		return "", fmt.Errorf("run %s continued as new", description.RunID)
	}
	wait, cancel := context.WithTimeout(ctx, 20*time.Second)
	defer cancel()
	return handle.Result(wait)
}
```

`client.SelectWorkflow` vincula o handle à execução atual, e `Result` lê
essa execução. Ele devolve um erro para uma execução que foi fechada sem
concluir. Consulte
[Inicie um workflow com o cliente](https://go.durable-workflow.com/sdk/client/).

</TabItem>
<TabItem value="php" label="PHP">

```php
<?php

use DurableWorkflow\Client;

$client = new Client(
    baseUri: getenv('DURABLE_WORKFLOW_SERVER_URL'),
    token: getenv('DURABLE_WORKFLOW_AUTH_TOKEN'),
);

$handle = $client->workflowHandle('order-1042');
$execution = $handle->describe();

echo "{$execution->runId} {$execution->status} {$execution->statusBucket}\n";

$result = $handle->result(timeoutSeconds: 20);
```

`WorkflowHandle` acompanha a execução atual após continue-as-new. Seus
métodos `describeSelectedRun()` e `resultOfSelectedRun()` permanecem em uma
única execução. Uma execução que falhou, foi cancelada ou foi encerrada
lança `WorkflowFailed`, `WorkflowCancelled` ou `WorkflowTerminated`.
`WorkflowTimedOut` significa que a execução atingiu o timeout ou que a
espera expirou.

</TabItem>
<TabItem value="python" label="Python">

```python
from durable_workflow import Client


async def observe(client: Client):
    handle = client.get_workflow_handle("order-1042")
    execution = await handle.describe()
    print(execution.run_id, execution.status)
    return await handle.result(timeout=20.0)
```

`result()` lança `WorkflowFailed`, `WorkflowCancelled` ou
`WorkflowTerminated` para uma execução que foi fechada sem concluir,
`WorkflowTimedOut` para um timeout de run ou de execução e `TimeoutError`
quando a espera expira. Consulte
[Operações de workflow](https://python.durable-workflow.com/guides/errors/#what-a-client-gets).

</TabItem>
<TabItem value="rust" label="Rust">

```rust
use std::time::Duration;

use durable_workflow::{Client, Value, WorkflowResultOptions};

pub async fn observe(client: &Client) -> durable_workflow::Result<Value> {
    let handle = client.workflow_handle("order-1042", None);
    let description = handle.describe().await?;
    println!(
        "{} {} terminal={}",
        description.run_id.as_deref().unwrap_or_default(),
        description.status.as_deref().unwrap_or("unknown"),
        description.is_terminal(),
    );

    let mut options = WorkflowResultOptions::default();
    options.timeout = Duration::from_secs(20);
    handle.result(options).await
}
```

`describe()` lê a execução atual; `describe_selected_run()` lê a execução
que o handle guarda. Consulte
[Cancele, encerre e trate resultados terminais](https://rust.durable-workflow.com/durable_workflow/enum.Error.html).

</TabItem>
<TabItem value="typescript" label="TypeScript">

```ts title="observe.ts"
import { Client } from '@durable-workflow/sdk/client';

export async function observe(client: Client): Promise<unknown> {
  const handle = client.handle('order-1042');
  const description = await handle.describe();
  console.log(description.runId, description.status, description.closedReason, description.isTerminal);
  return handle.result({ timeoutMs: 20_000 });
}
```

`handle.result()` acompanha continue-as-new até a execução final, a menos
que `followContinueAsNew: false` esteja definido, e lança
`WorkflowFailedError` ou `WorkflowClosedError` quando a execução não foi
concluída.
Consulte [`handle.result()`](https://typescript.durable-workflow.com/api/sdk/client/WorkflowHandle/#result).

</TabItem>
</Tabs>

## Liste execuções por status {#list-runs-by-status}

`GET /api/workflows` lista as execuções de um namespace. Seu filtro `status`
aceita uma faixa, `running`, `completed` ou `failed`, ou os valores exatos
`cancelled` ou `terminated`. A
[linguagem de consulta de visibilidade](../polyglot/visibility-query-language.md)
filtra por status, tipo, tempo e atributos de busca.

| SDK | Listar workflows |
| --- | --- |
| Go | `sdk.ListWorkflows` para uma página, `sdk.Workflows` para todas as páginas; consulte [Liste workflows](https://go.durable-workflow.com/sdk/client/#Client.ListWorkflows) |
| PHP | `Client::listWorkflows()` para uma página, `Client::iterateWorkflows()` para todas as páginas; consulte [Páginas de lista de workflows e de histórico](https://php.durable-workflow.com/getting-started/client-setup/#read-complete-lists-and-histories) |
| Python | `client.list_workflows()` para uma página, `client.iter_workflows()` para todas as páginas; consulte [Páginas de lista de workflows e de histórico](https://python.durable-workflow.com/guides/client/#list-workflows) |
| Rust | `Client::list_workflows` para uma página, `Client::iter_workflows` para todas as páginas; consulte [Listas de workflows e histórico completo da execução](https://rust.durable-workflow.com/durable_workflow/guide/operations/index.html#find-runs-and-read-their-history) |
| TypeScript | `client.listWorkflows()` para uma página, `client.workflows()` para todas as páginas; consulte [`client.listWorkflows()`](https://typescript.durable-workflow.com/api/sdk/client/Client/#listworkflows) |
