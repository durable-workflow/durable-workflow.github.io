---
sidebar_position: 5
title: Estado del workflow
description: Los estados de ejecución, los grupos de estado y los motivos de cierre que registra el Durable Workflow Server, y cómo leer el estado de una ejecución y esperar su resultado desde cada SDK.
tags:
  - authoring
  - visibility
keywords:
  - estado del workflow
  - motivo de cierre
  - grupo de estado
---

import Tabs from '@theme/Tabs';
import TabItem from '@theme/TabItem';
import ThemedImage from '@site/src/components/ThemedImage';

# Estado del workflow {#workflow-status}

El Server guarda un estado para cada ejecución. Describir un workflow devuelve
el estado de su ejecución actual, y describir una ejecución por su ID de
ejecución devuelve el estado de esa ejecución.

## Valores de estado {#status-values}

| Estado | Significado | Grupo de estado |
| --- | --- | --- |
| `pending` | La ejecución tiene una tarea de workflow lista para que la reclame un worker. | `running` |
| `running` | Una tarea de workflow está cedida en lease a un worker. | `running` |
| `waiting` | La ejecución está bloqueada en un paso durable, como una actividad, un temporizador, una señal o una condición. | `running` |
| `completed` | El workflow devolvió un resultado o continuó como nuevo. | `completed` |
| `failed` | El workflow falló, o un timeout de run o de ejecución lo cerró. | `failed` |
| `cancelled` | Un comando de cancelación aceptado cerró la ejecución. | `failed` |
| `terminated` | Un comando de terminación aceptado cerró la ejecución. | `failed` |

`pending`, `running` y `waiting` están abiertos; los otros cuatro son
terminales. Una ejecución terminal nunca se reabre. La respuesta de descripción
también informa de `status_bucket` y `is_terminal`.

Una ejecución cerrada también tiene un `closed_reason`:

| `closed_reason` | Estado |
| --- | --- |
| `completed` | `completed` |
| `continued` | `completed`: la ejecución [continuó como nueva](/docs/features/continue-as-new) en una nueva ejecución con el mismo ID de workflow. |
| `failed` | `failed` |
| `timed_out` | `failed`: venció un [timeout de run o de ejecución](/docs/features/timeouts). |
| `cancelled` | `cancelled` |
| `cleanup_timed_out` | `cancelled`: se agotó el límite de tiempo de su limpieza. |
| `cleanup_failed` | `cancelled`: su limpieza terminó con un error. La respuesta sobre la ejecución lo contiene en `cleanup_failure`. |
| `terminated` | `terminated` |

Una ejecución que continuó como nueva está `completed` con el motivo
`continued`, así que un listado la muestra en el grupo de completadas mientras
el motivo indica a los operadores que el workflow avanzó a una nueva ejecución.
Vuelve a leer el ID de workflow para llegar a la nueva ejecución.

## Máquina de estados {#state-machine}

<ThemedImage
  lightSrc="https://mermaid.ink/img/pako:eNpdksFShTAMRX8l06UjG5csXPkHLq2LSMOz80rKtOljnDf8u2lBUboh3HsPTVruZoiOTA8mCwq9eLwknLrbk2XQ1USwJs7E1gBmqBXcN7eut4d36LpnUNl5vhzGLjQzFWate0BYYrpSgkCYKYN8UlPGEBcQzNeD35nGL-il8TWvRhO0F9YPupLwI5C2SvNB78Tf1ja6xiBRjuFGecuv2-NnkjphXydPAjgMNAu5LdFmr5EhTnMg1fuj-0RSEmtTSW3WzYvOpwfGtJzoEX34h1ahgeInhWKR837IA4UGbeXJF0qTZ2wN_daWzSOYSV_Ru3rD7das0VOYyKpgjaMRSxBrLK81jEXi6xcPakoqpEqZ3fFb7PL6DS-PuMA?type=png"
  darkSrc="https://mermaid.ink/img/pako:eNpdkrFSwzAMhl9F55GjC2MGJt6AETOIWC2-OnJOlpvjen13ZCcQqJco__9_sWTn6sYcyA3giqLSS8ST4HS4PHkGW10E7_JM7B1ggVbBdXXbent4h8PhGUwOkU-7sQndlMps9QAIS5YzCSTCQgX0k7pyTHkBxXLe-Y3p_IJRO9_yZnTBemH7YKiCH4msVZp3eiP-trbSLQZCJacLlTV_Wx8_k7QJhza5KOA40qwU1kSfvUXGPM2JTB_27oW0CltTYjbb5tXmswNjWu7oI8b0D21CBzVOBuWq9_shj5Q6tJZ3vpJMkbE39Ft7do_gJnvFGNoN91vzzk5hIm-CdwHl7J3nW0ti1fz6xaM5KpVMqXPY_4lNvn0D-s63fQ?type=png"
  lightLink="https://mermaid.live/edit#pako:eNpdksFShTAMRX8l06UjG5csXPkHLq2LSMOz80rKtOljnDf8u2lBUboh3HsPTVruZoiOTA8mCwq9eLwknLrbk2XQ1USwJs7E1gBmqBXcN7eut4d36LpnUNl5vhzGLjQzFWate0BYYrpSgkCYKYN8UlPGEBcQzNeD35nGL-il8TWvRhO0F9YPupLwI5C2SvNB78Tf1ja6xiBRjuFGecuv2-NnkjphXydPAjgMNAu5LdFmr5EhTnMg1fuj-0RSEmtTSW3WzYvOpwfGtJzoEX34h1ahgeInhWKR837IA4UGbeXJF0qTZ2wN_daWzSOYSV_Ru3rD7das0VOYyKpgjaMRSxBrLK81jEXi6xcPakoqpEqZ3fFb7PL6DS-PuMA"
  darkLink="https://mermaid.live/edit#pako:eNpdkrFSwzAMhl9F55GjC2MGJt6AETOIWC2-OnJOlpvjen13ZCcQqJco__9_sWTn6sYcyA3giqLSS8ST4HS4PHkGW10E7_JM7B1ggVbBdXXbent4h8PhGUwOkU-7sQndlMps9QAIS5YzCSTCQgX0k7pyTHkBxXLe-Y3p_IJRO9_yZnTBemH7YKiCH4msVZp3eiP-trbSLQZCJacLlTV_Wx8_k7QJhza5KOA40qwU1kSfvUXGPM2JTB_27oW0CltTYjbb5tXmswNjWu7oI8b0D21CBzVOBuWq9_shj5Q6tJZ3vpJMkbE39Ft7do_gJnvFGNoN91vzzk5hIm-CdwHl7J3nW0ti1fz6xaM5KpVMqXPY_4lNvn0D-s63fQ"
  alt="Máquina de estados de una ejecución de workflow: un inicio crea una ejecución pending; una ejecución pending pasa a running cuando un worker toma en lease su tarea de workflow, a waiting mientras espera un paso durable, y de nuevo a pending cuando el paso se resuelve; una ejecución abierta se cierra como completed, failed, cancelled o terminated."
/>

## Leer el estado de una ejecución {#read-a-runs-status}

Cada ejemplo describe la ejecución actual de `order-1042` y después espera
hasta 20 segundos su resultado. Un timeout de observación solo detiene la
espera de quien llama. No cancela el workflow, y otro llamador puede volver a
describirlo más tarde con el mismo ID de workflow.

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

`client.SelectWorkflow` vincula el handle a la ejecución actual, y `Result` lee
esa ejecución. Devuelve un error para una ejecución que se cerró sin
completarse. Consulta
[Iniciar un workflow con el cliente](https://go.durable-workflow.com/sdk/client/).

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

`WorkflowHandle` sigue a la ejecución actual tras continue-as-new. Sus métodos
`describeSelectedRun()` y `resultOfSelectedRun()` se quedan en una sola
ejecución. Una ejecución que falló, se canceló o se terminó lanza
`WorkflowFailed`, `WorkflowCancelled` o `WorkflowTerminated`.
`WorkflowTimedOut` significa que la ejecución agotó su timeout o que la espera
venció.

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

`result()` lanza `WorkflowFailed`, `WorkflowCancelled` o `WorkflowTerminated`
para una ejecución que se cerró sin completarse, `WorkflowTimedOut` para un
timeout de run o de ejecución, y `TimeoutError` cuando vence la espera.
Consulta [Operaciones de workflow](https://python.durable-workflow.com/guides/errors/#what-a-client-gets).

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

`describe()` lee la ejecución actual; `describe_selected_run()` lee la
ejecución que contiene el handle. Consulta
[Cancelar, terminar y gestionar resultados terminales](https://rust.durable-workflow.com/durable_workflow/enum.Error.html).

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

`handle.result()` sigue continue-as-new hasta la ejecución final, salvo que se
fije `followContinueAsNew: false`, y lanza `WorkflowFailedError` o
`WorkflowClosedError` cuando la ejecución no se completó.
Consulta [`handle.result()`](https://typescript.durable-workflow.com/api/sdk/client/WorkflowHandle/#result).

</TabItem>
</Tabs>

## Listar ejecuciones por estado {#list-runs-by-status}

`GET /api/workflows` lista las ejecuciones de un namespace. Su filtro `status`
acepta un grupo, `running`, `completed` o `failed`, o los valores exactos
`cancelled` o `terminated`. El
[lenguaje de consultas de visibilidad](../polyglot/visibility-query-language.md)
filtra por estado, tipo, tiempo y atributos de búsqueda.

| SDK | Listar workflows |
| --- | --- |
| Go | `sdk.ListWorkflows` para una página, `sdk.Workflows` para todas las páginas; consulta [Listar workflows](https://go.durable-workflow.com/sdk/client/#Client.ListWorkflows) |
| PHP | `Client::listWorkflows()` para una página, `Client::iterateWorkflows()` para todas las páginas; consulta [Páginas de listado de workflows y de historial](https://php.durable-workflow.com/getting-started/client-setup/#read-complete-lists-and-histories) |
| Python | `client.list_workflows()` para una página, `client.iter_workflows()` para todas las páginas; consulta [Páginas de listado de workflows y de historial](https://python.durable-workflow.com/guides/client/#list-workflows) |
| Rust | `Client::list_workflows` para una página, `Client::iter_workflows` para todas las páginas; consulta [Listados de workflows e historial completo de ejecuciones](https://rust.durable-workflow.com/durable_workflow/guide/operations/index.html#find-runs-and-read-their-history) |
| TypeScript | `client.listWorkflows()` para una página, `client.workflows()` para todas las páginas; consulta [`client.listWorkflows()`](https://typescript.durable-workflow.com/api/sdk/client/Client/#listworkflows) |
