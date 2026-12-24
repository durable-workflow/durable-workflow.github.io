---
sidebar_position: 5
title: Статус workflow
description: Статуси запусків, групи статусів і причини закриття, які записує Durable Workflow Server, і як прочитати статус запуску та дочекатися його результату з кожного SDK.
tags:
  - authoring
  - visibility
keywords:
  - статус workflow
  - причина закриття
  - група статусів
---

import Tabs from '@theme/Tabs';
import TabItem from '@theme/TabItem';
import ThemedImage from '@site/src/components/ThemedImage';

# Статус workflow {#workflow-status}

Server зберігає один статус для кожного запуску. Опис (describe) workflow
повертає статус його поточного запуску, а опис запуску за його
ідентифікатором повертає статус цього запуску.

## Значення статусу {#status-values}

| Статус | Значення | Група статусів |
| --- | --- | --- |
| `pending` | Запуск має workflow task, готовий до того, щоб його забрав worker. | `running` |
| `running` | Workflow task передано в оренду worker. | `running` |
| `waiting` | Запуск заблоковано на durable кроці, наприклад activity, timer, signal або умові. | `running` |
| `completed` | Workflow повернув результат або продовжився як новий (continue-as-new). | `completed` |
| `failed` | Workflow завершився невдачею, або його закрив тайм-аут запуску чи виконання. | `failed` |
| `cancelled` | Запуск закрила прийнята команда скасування. | `failed` |
| `terminated` | Запуск закрила прийнята команда примусового завершення. | `failed` |

`pending`, `running` і `waiting` — відкриті; решта чотири — термінальні.
Термінальний запуск ніколи не відкривається повторно. Відповідь describe
також повідомляє `status_bucket` і `is_terminal`.

Закритий запуск також має `closed_reason`:

| `closed_reason` | Статус |
| --- | --- |
| `completed` | `completed` |
| `continued` | `completed`: запуск [продовжився як новий](/docs/features/continue-as-new) у новому запуску з тим самим ідентифікатором workflow. |
| `failed` | `failed` |
| `timed_out` | `failed`: минув [тайм-аут запуску чи виконання](/docs/features/timeouts). |
| `cancelled` | `cancelled` |
| `cleanup_timed_out` | `cancelled`: час на очищення вийшов. |
| `cleanup_failed` | `cancelled`: очищення завершилося помилкою. У відповіді про запуск вона є в `cleanup_failure`. |
| `terminated` | `terminated` |

Запуск, що продовжився як новий, має статус `completed` з причиною
`continued`, тож список показує його в групі completed, а причина повідомляє
операторам, що workflow перейшов далі. Прочитайте ідентифікатор workflow ще
раз, щоб дістатися нового запуску.

## Скінченний автомат {#state-machine}

<ThemedImage
  lightSrc="https://mermaid.ink/img/pako:eNpdksFShTAMRX8l06UjG5csXPkHLq2LSMOz80rKtOljnDf8u2lBUboh3HsPTVruZoiOTA8mCwq9eLwknLrbk2XQ1USwJs7E1gBmqBXcN7eut4d36LpnUNl5vhzGLjQzFWate0BYYrpSgkCYKYN8UlPGEBcQzNeD35nGL-il8TWvRhO0F9YPupLwI5C2SvNB78Tf1ja6xiBRjuFGecuv2-NnkjphXydPAjgMNAu5LdFmr5EhTnMg1fuj-0RSEmtTSW3WzYvOpwfGtJzoEX34h1ahgeInhWKR837IA4UGbeXJF0qTZ2wN_daWzSOYSV_Ru3rD7das0VOYyKpgjaMRSxBrLK81jEXi6xcPakoqpEqZ3fFb7PL6DS-PuMA?type=png"
  darkSrc="https://mermaid.ink/img/pako:eNpdkrFSwzAMhl9F55GjC2MGJt6AETOIWC2-OnJOlpvjen13ZCcQqJco__9_sWTn6sYcyA3giqLSS8ST4HS4PHkGW10E7_JM7B1ggVbBdXXbent4h8PhGUwOkU-7sQndlMps9QAIS5YzCSTCQgX0k7pyTHkBxXLe-Y3p_IJRO9_yZnTBemH7YKiCH4msVZp3eiP-trbSLQZCJacLlTV_Wx8_k7QJhza5KOA40qwU1kSfvUXGPM2JTB_27oW0CltTYjbb5tXmswNjWu7oI8b0D21CBzVOBuWq9_shj5Q6tJZ3vpJMkbE39Ft7do_gJnvFGNoN91vzzk5hIm-CdwHl7J3nW0ti1fz6xaM5KpVMqXPY_4lNvn0D-s63fQ?type=png"
  lightLink="https://mermaid.live/edit#pako:eNpdksFShTAMRX8l06UjG5csXPkHLq2LSMOz80rKtOljnDf8u2lBUboh3HsPTVruZoiOTA8mCwq9eLwknLrbk2XQ1USwJs7E1gBmqBXcN7eut4d36LpnUNl5vhzGLjQzFWate0BYYrpSgkCYKYN8UlPGEBcQzNeD35nGL-il8TWvRhO0F9YPupLwI5C2SvNB78Tf1ja6xiBRjuFGecuv2-NnkjphXydPAjgMNAu5LdFmr5EhTnMg1fuj-0RSEmtTSW3WzYvOpwfGtJzoEX34h1ahgeInhWKR837IA4UGbeXJF0qTZ2wN_daWzSOYSV_Ru3rD7das0VOYyKpgjaMRSxBrLK81jEXi6xcPakoqpEqZ3fFb7PL6DS-PuMA"
  darkLink="https://mermaid.live/edit#pako:eNpdkrFSwzAMhl9F55GjC2MGJt6AETOIWC2-OnJOlpvjen13ZCcQqJco__9_sWTn6sYcyA3giqLSS8ST4HS4PHkGW10E7_JM7B1ggVbBdXXbent4h8PhGUwOkU-7sQndlMps9QAIS5YzCSTCQgX0k7pyTHkBxXLe-Y3p_IJRO9_yZnTBemH7YKiCH4msVZp3eiP-trbSLQZCJacLlTV_Wx8_k7QJhza5KOA40qwU1kSfvUXGPM2JTB_27oW0CltTYjbb5tXmswNjWu7oI8b0D21CBzVOBuWq9_shj5Q6tJZ3vpJMkbE39Ft7do_gJnvFGNoN91vzzk5hIm-CdwHl7J3nW0ti1fz6xaM5KpVMqXPY_4lNvn0D-s63fQ"
  alt="Скінченний автомат запуску workflow: старт створює запуск у статусі pending; запуск у статусі pending переходить у running, коли worker бере в оренду його workflow task, у waiting, поки він чекає на durable крок, і знову в pending, коли крок завершується; відкритий запуск закривається як completed, failed, cancelled або terminated."
/>

## Читання статусу запуску {#read-a-runs-status}

Кожен приклад описує поточний запуск `order-1042`, а потім до 20 секунд чекає
на його результат. Тайм-аут спостереження лише припиняє очікування клієнта.
Він не скасовує workflow, і інший клієнт може пізніше знову описати його за
тим самим ідентифікатором workflow.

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

`client.SelectWorkflow` прив'язує дескриптор до поточного запуску, а `Result`
читає цей запуск. Він повертає помилку для запуску, який закрився, не
завершившись успішно. Див.
[Запуск workflow за допомогою клієнта](https://go.durable-workflow.com/sdk/client/).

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

`WorkflowHandle` переходить за поточним запуском після continue-as-new. Його
`describeSelectedRun()` і `resultOfSelectedRun()` залишаються на одному
запуску. Запуск, який завершився невдачею, був скасований або примусово
завершений, викидає `WorkflowFailed`, `WorkflowCancelled` або
`WorkflowTerminated`. `WorkflowTimedOut` означає, що або минув тайм-аут
запуску, або спливло очікування.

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

`result()` викидає `WorkflowFailed`, `WorkflowCancelled` або
`WorkflowTerminated` для запуску, який закрився, не завершившись успішно,
`WorkflowTimedOut` — для тайм-ауту запуску чи виконання, і `TimeoutError` —
коли спливає очікування. Див.
[Операції з workflow](https://python.durable-workflow.com/guides/errors/#what-a-client-gets).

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

`describe()` читає поточний запуск; `describe_selected_run()` читає запуск,
який утримує дескриптор. Див.
[Скасування, примусове завершення та обробка термінальних результатів](https://rust.durable-workflow.com/durable_workflow/enum.Error.html).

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

`handle.result()` переходить за continue-as-new до фінального запуску, якщо
не задано `followContinueAsNew: false`, і викидає `WorkflowFailedError` або
`WorkflowClosedError`, коли запуск не завершився успішно.
Див. [`handle.result()`](https://typescript.durable-workflow.com/api/sdk/client/WorkflowHandle/#result).

</TabItem>
</Tabs>

## Список запусків за статусом {#list-runs-by-status}

`GET /api/workflows` повертає список запусків у namespace. Його фільтр
`status` приймає групу — `running`, `completed` або `failed` — чи точне
значення `cancelled` або `terminated`.
[Мова запитів visibility](../polyglot/visibility-query-language.md) фільтрує
за статусом, типом, часом і search attributes.

| SDK | Список workflow |
| --- | --- |
| Go | `sdk.ListWorkflows` для однієї сторінки, `sdk.Workflows` для всіх сторінок; див. [Список workflow](https://go.durable-workflow.com/sdk/client/#Client.ListWorkflows) |
| PHP | `Client::listWorkflows()` для однієї сторінки, `Client::iterateWorkflows()` для всіх сторінок; див. [Сторінки списку workflow та історії](https://php.durable-workflow.com/getting-started/client-setup/#read-complete-lists-and-histories) |
| Python | `client.list_workflows()` для однієї сторінки, `client.iter_workflows()` для всіх сторінок; див. [Сторінки списку workflow та історії](https://python.durable-workflow.com/guides/client/#list-workflows) |
| Rust | `Client::list_workflows` для однієї сторінки, `Client::iter_workflows` для всіх сторінок; див. [Списки workflow і повна історія запуску](https://rust.durable-workflow.com/durable_workflow/guide/operations/index.html#find-runs-and-read-their-history) |
| TypeScript | `client.listWorkflows()` для однієї сторінки, `client.workflows()` для всіх сторінок; див. [`client.listWorkflows()`](https://typescript.durable-workflow.com/api/sdk/client/Client/#listworkflows) |
