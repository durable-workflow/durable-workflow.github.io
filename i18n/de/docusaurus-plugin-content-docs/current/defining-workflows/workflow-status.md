---
sidebar_position: 5
title: Workflow-Status
description: Die Laufstatus, Statusgruppen und Abschlussgründe, die der Durable Workflow Server aufzeichnet, und wie Sie mit jedem SDK den Status eines Laufs lesen und auf sein Ergebnis warten.
tags:
  - authoring
  - visibility
keywords:
  - Workflow-Status
  - Abschlussgrund
  - Statusgruppe
---

import Tabs from '@theme/Tabs';
import TabItem from '@theme/TabItem';
import ThemedImage from '@site/src/components/ThemedImage';

# Workflow-Status {#workflow-status}

Der Server führt für jeden Lauf einen Status. Das Beschreiben eines Workflows
liefert den Status seines aktuellen Laufs, und das Beschreiben eines Laufs
anhand seiner Lauf-ID liefert den Status dieses Laufs.

## Statuswerte {#status-values}

| Status | Bedeutung | Statusgruppe |
| --- | --- | --- |
| `pending` | Der Lauf hat einen Workflow-Task, der zur Übernahme durch einen Worker bereitsteht. | `running` |
| `running` | Ein Workflow-Task ist an einen Worker verleast. | `running` |
| `waiting` | Der Lauf ist durch einen dauerhaften Schritt blockiert, etwa eine Aktivität, einen Timer, ein Signal oder eine Bedingung. | `running` |
| `completed` | Der Workflow hat ein Ergebnis zurückgegeben oder wurde als neuer Lauf fortgesetzt. | `completed` |
| `failed` | Der Workflow ist fehlgeschlagen, oder ein Lauf- oder Ausführungs-Timeout hat ihn geschlossen. | `failed` |
| `cancelled` | Ein angenommener Abbruchbefehl hat den Lauf geschlossen. | `failed` |
| `terminated` | Ein angenommener Beendigungsbefehl hat den Lauf geschlossen. | `failed` |

`pending`, `running` und `waiting` sind offen; die anderen vier sind
Endzustände. Ein Lauf in einem Endzustand wird nie wieder geöffnet. Die
Describe-Antwort meldet außerdem `status_bucket` und `is_terminal`.

Ein geschlossener Lauf hat zusätzlich einen `closed_reason`:

| `closed_reason` | Status |
| --- | --- |
| `completed` | `completed` |
| `continued` | `completed`: Der Lauf wurde [als neuer Lauf fortgesetzt](/docs/features/continue-as-new), in einen neuen Lauf derselben Workflow-ID. |
| `failed` | `failed` |
| `timed_out` | `failed`: Ein [Lauf- oder Ausführungs-Timeout](/docs/features/timeouts) ist abgelaufen. |
| `cancelled` | `cancelled` |
| `cleanup_timed_out` | `cancelled`: Das Zeitlimit für das Aufräumen ist abgelaufen. |
| `cleanup_failed` | `cancelled`: Das Aufräumen endete mit einem Fehler. Er steht in der Antwort zum Lauf in `cleanup_failure`. |
| `terminated` | `terminated` |

Ein als neuer Lauf fortgesetzter Lauf ist `completed` mit dem Grund
`continued`. Eine Auflistung zeigt ihn daher in der Gruppe der abgeschlossenen
Läufe, während der Grund Betreibern mitteilt, dass der Workflow weitergerollt
ist. Lesen Sie die Workflow-ID erneut, um den neuen Lauf zu erreichen.

## Zustandsautomat {#state-machine}

<ThemedImage
  lightSrc="https://mermaid.ink/img/pako:eNpdksFShTAMRX8l06UjG5csXPkHLq2LSMOz80rKtOljnDf8u2lBUboh3HsPTVruZoiOTA8mCwq9eLwknLrbk2XQ1USwJs7E1gBmqBXcN7eut4d36LpnUNl5vhzGLjQzFWate0BYYrpSgkCYKYN8UlPGEBcQzNeD35nGL-il8TWvRhO0F9YPupLwI5C2SvNB78Tf1ja6xiBRjuFGecuv2-NnkjphXydPAjgMNAu5LdFmr5EhTnMg1fuj-0RSEmtTSW3WzYvOpwfGtJzoEX34h1ahgeInhWKR837IA4UGbeXJF0qTZ2wN_daWzSOYSV_Ru3rD7das0VOYyKpgjaMRSxBrLK81jEXi6xcPakoqpEqZ3fFb7PL6DS-PuMA?type=png"
  darkSrc="https://mermaid.ink/img/pako:eNpdkrFSwzAMhl9F55GjC2MGJt6AETOIWC2-OnJOlpvjen13ZCcQqJco__9_sWTn6sYcyA3giqLSS8ST4HS4PHkGW10E7_JM7B1ggVbBdXXbent4h8PhGUwOkU-7sQndlMps9QAIS5YzCSTCQgX0k7pyTHkBxXLe-Y3p_IJRO9_yZnTBemH7YKiCH4msVZp3eiP-trbSLQZCJacLlTV_Wx8_k7QJhza5KOA40qwU1kSfvUXGPM2JTB_27oW0CltTYjbb5tXmswNjWu7oI8b0D21CBzVOBuWq9_shj5Q6tJZ3vpJMkbE39Ft7do_gJnvFGNoN91vzzk5hIm-CdwHl7J3nW0ti1fz6xaM5KpVMqXPY_4lNvn0D-s63fQ?type=png"
  lightLink="https://mermaid.live/edit#pako:eNpdksFShTAMRX8l06UjG5csXPkHLq2LSMOz80rKtOljnDf8u2lBUboh3HsPTVruZoiOTA8mCwq9eLwknLrbk2XQ1USwJs7E1gBmqBXcN7eut4d36LpnUNl5vhzGLjQzFWate0BYYrpSgkCYKYN8UlPGEBcQzNeD35nGL-il8TWvRhO0F9YPupLwI5C2SvNB78Tf1ja6xiBRjuFGecuv2-NnkjphXydPAjgMNAu5LdFmr5EhTnMg1fuj-0RSEmtTSW3WzYvOpwfGtJzoEX34h1ahgeInhWKR837IA4UGbeXJF0qTZ2wN_daWzSOYSV_Ru3rD7das0VOYyKpgjaMRSxBrLK81jEXi6xcPakoqpEqZ3fFb7PL6DS-PuMA"
  darkLink="https://mermaid.live/edit#pako:eNpdkrFSwzAMhl9F55GjC2MGJt6AETOIWC2-OnJOlpvjen13ZCcQqJco__9_sWTn6sYcyA3giqLSS8ST4HS4PHkGW10E7_JM7B1ggVbBdXXbent4h8PhGUwOkU-7sQndlMps9QAIS5YzCSTCQgX0k7pyTHkBxXLe-Y3p_IJRO9_yZnTBemH7YKiCH4msVZp3eiP-trbSLQZCJacLlTV_Wx8_k7QJhza5KOA40qwU1kSfvUXGPM2JTB_27oW0CltTYjbb5tXmswNjWu7oI8b0D21CBzVOBuWq9_shj5Q6tJZ3vpJMkbE39Ft7do_gJnvFGNoN91vzzk5hIm-CdwHl7J3nW0ti1fz6xaM5KpVMqXPY_4lNvn0D-s63fQ"
  alt="Zustandsautomat eines Workflow-Laufs: Ein Start legt einen Lauf im Status pending an; ein Lauf in pending wird zu running, wenn ein Worker seinen Workflow-Task least, zu waiting, solange er auf einen dauerhaften Schritt wartet, und wieder zu pending, wenn der Schritt aufgelöst ist; ein offener Lauf wird als completed, failed, cancelled oder terminated geschlossen."
/>

## Den Status eines Laufs lesen {#read-a-runs-status}

Jedes Beispiel beschreibt den aktuellen Lauf von `order-1042` und wartet dann
bis zu 20 Sekunden auf sein Ergebnis. Ein Beobachtungs-Timeout beendet nur das
Warten des Aufrufers. Er bricht den Workflow nicht ab, und ein anderer Aufrufer
kann ihn später mit derselben Workflow-ID erneut beschreiben.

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

`client.SelectWorkflow` bindet das Handle an den aktuellen Lauf, und `Result`
liest diesen Lauf. Für einen Lauf, der ohne Abschluss geschlossen wurde, gibt
es einen Fehler zurück. Siehe
[Einen Workflow mit dem Client starten](https://go.durable-workflow.com/sdk/client/).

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

`WorkflowHandle` folgt nach Continue-as-new dem aktuellen Lauf. Seine Methoden
`describeSelectedRun()` und `resultOfSelectedRun()` bleiben bei einem Lauf. Ein
Lauf, der fehlgeschlagen ist, abgebrochen oder beendet wurde, wirft
`WorkflowFailed`, `WorkflowCancelled` oder `WorkflowTerminated`.
`WorkflowTimedOut` bedeutet, dass entweder der Lauf in einen Timeout gelaufen
oder das Warten abgelaufen ist.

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

`result()` löst für einen Lauf, der ohne Abschluss geschlossen wurde,
`WorkflowFailed`, `WorkflowCancelled` oder `WorkflowTerminated` aus, für einen
Lauf- oder Ausführungs-Timeout `WorkflowTimedOut` und `TimeoutError`, wenn das
Warten abläuft. Siehe
[Workflow-Operationen](https://python.durable-workflow.com/guides/errors/#what-a-client-gets).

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

`describe()` liest den aktuellen Lauf; `describe_selected_run()` liest den
Lauf, den das Handle hält. Siehe
[Abbrechen, beenden und Endergebnisse behandeln](https://rust.durable-workflow.com/durable_workflow/enum.Error.html).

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

`handle.result()` folgt Continue-as-new bis zum letzten Lauf, sofern nicht
`followContinueAsNew: false` gesetzt ist, und wirft `WorkflowFailedError` oder
`WorkflowClosedError`, wenn der Lauf nicht abgeschlossen wurde.
Siehe [`handle.result()`](https://typescript.durable-workflow.com/api/sdk/client/WorkflowHandle/#result).

</TabItem>
</Tabs>

## Läufe nach Status auflisten {#list-runs-by-status}

`GET /api/workflows` listet die Läufe in einem Namespace auf. Sein Filter
`status` nimmt eine Gruppe, `running`, `completed` oder `failed`, oder genau
`cancelled` oder `terminated` entgegen. Die
[Visibility-Abfragesprache](../polyglot/visibility-query-language.md) filtert
nach Status, Typ, Zeit und Suchattributen.

| SDK | Workflows auflisten |
| --- | --- |
| Go | `sdk.ListWorkflows` für eine Seite, `sdk.Workflows` für alle Seiten; siehe [Workflows auflisten](https://go.durable-workflow.com/sdk/client/#Client.ListWorkflows) |
| PHP | `Client::listWorkflows()` für eine Seite, `Client::iterateWorkflows()` für alle Seiten; siehe [Seiten der Workflow-Liste und der Historie](https://php.durable-workflow.com/getting-started/client-setup/#read-complete-lists-and-histories) |
| Python | `client.list_workflows()` für eine Seite, `client.iter_workflows()` für alle Seiten; siehe [Seiten der Workflow-Liste und der Historie](https://python.durable-workflow.com/guides/client/#list-workflows) |
| Rust | `Client::list_workflows` für eine Seite, `Client::iter_workflows` für alle Seiten; siehe [Workflow-Listen und vollständige Laufhistorie](https://rust.durable-workflow.com/durable_workflow/guide/operations/index.html#find-runs-and-read-their-history) |
| TypeScript | `client.listWorkflows()` für eine Seite, `client.workflows()` für alle Seiten; siehe [`client.listWorkflows()`](https://typescript.durable-workflow.com/api/sdk/client/Client/#listworkflows) |
