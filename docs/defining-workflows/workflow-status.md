---
sidebar_position: 5
title: Workflow Status
description: The run statuses, status buckets and closed reasons the Durable Workflow Server records, and how to read a run's status and wait for its result from each SDK.
tags:
  - authoring
  - visibility
keywords:
  - workflow status
  - closed reason
  - status bucket
---

import Tabs from '@theme/Tabs';
import TabItem from '@theme/TabItem';
import ThemedImage from '@site/src/components/ThemedImage';

# Workflow Status {#workflow-status}

The Server keeps one status for each run. Describing a workflow returns the
status of its current run, and describing a run by its run ID returns that
run's status.

## Status values {#status-values}

| Status | Meaning | Status bucket |
| --- | --- | --- |
| `pending` | The run has a workflow task ready for a worker to claim. | `running` |
| `running` | A workflow task is leased to a worker. | `running` |
| `waiting` | The run is blocked on a durable step, such as an activity, a timer, a signal or a condition. | `running` |
| `completed` | The workflow returned a result, or continued as new. | `completed` |
| `failed` | The workflow failed, or a run or execution timeout closed it. | `failed` |
| `cancelled` | An accepted cancel command closed the run. | `failed` |
| `terminated` | An accepted terminate command closed the run. | `failed` |

`pending`, `running` and `waiting` are open; the other four are terminal. A
terminal run never reopens. The describe response also reports
`status_bucket` and `is_terminal`.

A closed run also has a `closed_reason`:

| `closed_reason` | Status |
| --- | --- |
| `completed` | `completed` |
| `continued` | `completed`: the run [continued as new](/docs/features/continue-as-new) into a new run of the same workflow ID. |
| `failed` | `failed` |
| `timed_out` | `failed`: a [run or execution timeout](/docs/features/timeouts) expired. |
| `cancelled` | `cancelled` |
| `cleanup_timed_out` | `cancelled`: the time limit of its cleanup was over. |
| `cleanup_failed` | `cancelled`: its cleanup ended with an error. The answer for the run has the error in `cleanup_failure`. |
| `terminated` | `terminated` |

A run that continued as new is `completed` with reason `continued`, so a
listing shows it in the completed bucket while the reason tells operators the
workflow rolled forward. Read the workflow ID again to reach the new run.

## State machine {#state-machine}

<ThemedImage
  lightSrc="https://mermaid.ink/img/pako:eNpdksFShTAMRX8l06UjG5csXPkHLq2LSMOz80rKtOljnDf8u2lBUboh3HsPTVruZoiOTA8mCwq9eLwknLrbk2XQ1USwJs7E1gBmqBXcN7eut4d36LpnUNl5vhzGLjQzFWate0BYYrpSgkCYKYN8UlPGEBcQzNeD35nGL-il8TWvRhO0F9YPupLwI5C2SvNB78Tf1ja6xiBRjuFGecuv2-NnkjphXydPAjgMNAu5LdFmr5EhTnMg1fuj-0RSEmtTSW3WzYvOpwfGtJzoEX34h1ahgeInhWKR837IA4UGbeXJF0qTZ2wN_daWzSOYSV_Ru3rD7das0VOYyKpgjaMRSxBrLK81jEXi6xcPakoqpEqZ3fFb7PL6DS-PuMA?type=png"
  darkSrc="https://mermaid.ink/img/pako:eNpdkrFSwzAMhl9F55GjC2MGJt6AETOIWC2-OnJOlpvjen13ZCcQqJco__9_sWTn6sYcyA3giqLSS8ST4HS4PHkGW10E7_JM7B1ggVbBdXXbent4h8PhGUwOkU-7sQndlMps9QAIS5YzCSTCQgX0k7pyTHkBxXLe-Y3p_IJRO9_yZnTBemH7YKiCH4msVZp3eiP-trbSLQZCJacLlTV_Wx8_k7QJhza5KOA40qwU1kSfvUXGPM2JTB_27oW0CltTYjbb5tXmswNjWu7oI8b0D21CBzVOBuWq9_shj5Q6tJZ3vpJMkbE39Ft7do_gJnvFGNoN91vzzk5hIm-CdwHl7J3nW0ti1fz6xaM5KpVMqXPY_4lNvn0D-s63fQ?type=png"
  lightLink="https://mermaid.live/edit#pako:eNpdksFShTAMRX8l06UjG5csXPkHLq2LSMOz80rKtOljnDf8u2lBUboh3HsPTVruZoiOTA8mCwq9eLwknLrbk2XQ1USwJs7E1gBmqBXcN7eut4d36LpnUNl5vhzGLjQzFWate0BYYrpSgkCYKYN8UlPGEBcQzNeD35nGL-il8TWvRhO0F9YPupLwI5C2SvNB78Tf1ja6xiBRjuFGecuv2-NnkjphXydPAjgMNAu5LdFmr5EhTnMg1fuj-0RSEmtTSW3WzYvOpwfGtJzoEX34h1ahgeInhWKR837IA4UGbeXJF0qTZ2wN_daWzSOYSV_Ru3rD7das0VOYyKpgjaMRSxBrLK81jEXi6xcPakoqpEqZ3fFb7PL6DS-PuMA"
  darkLink="https://mermaid.live/edit#pako:eNpdkrFSwzAMhl9F55GjC2MGJt6AETOIWC2-OnJOlpvjen13ZCcQqJco__9_sWTn6sYcyA3giqLSS8ST4HS4PHkGW10E7_JM7B1ggVbBdXXbent4h8PhGUwOkU-7sQndlMps9QAIS5YzCSTCQgX0k7pyTHkBxXLe-Y3p_IJRO9_yZnTBemH7YKiCH4msVZp3eiP-trbSLQZCJacLlTV_Wx8_k7QJhza5KOA40qwU1kSfvUXGPM2JTB_27oW0CltTYjbb5tXmswNjWu7oI8b0D21CBzVOBuWq9_shj5Q6tJZ3vpJMkbE39Ft7do_gJnvFGNoN91vzzk5hIm-CdwHl7J3nW0ti1fz6xaM5KpVMqXPY_4lNvn0D-s63fQ"
  alt="Workflow run state machine: a start creates a pending run; a pending run becomes running when a worker leases its workflow task, waiting while it waits on a durable step, and pending again when the step resolves; an open run closes as completed, failed, cancelled or terminated."
/>

## Read a run's status {#read-a-runs-status}

Each example describes the current run of `order-1042`, then waits up to 20
seconds for its result. An observation timeout only stops the caller's wait.
It does not cancel the workflow, and another caller can describe it again
later with the same workflow ID.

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

`client.SelectWorkflow` binds the handle to the current run, and `Result`
reads that run. It returns an error for a run that closed without
completing. See
[Start a workflow with the client](https://go.durable-workflow.com/sdk/client/).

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

`WorkflowHandle` follows the current run after continue-as-new. Its
`describeSelectedRun()` and `resultOfSelectedRun()` stay on one run. A run
that failed, was cancelled or was terminated throws `WorkflowFailed`,
`WorkflowCancelled` or `WorkflowTerminated`. `WorkflowTimedOut` means that
either the run timed out or the wait expired.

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

`result()` raises `WorkflowFailed`, `WorkflowCancelled` or
`WorkflowTerminated` for a run that closed without completing,
`WorkflowTimedOut` for a run or execution timeout, and `TimeoutError` when
the wait expires. See
[Workflow Operations](https://python.durable-workflow.com/guides/errors/#what-a-client-gets).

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

`describe()` reads the current run; `describe_selected_run()` reads the run
the handle holds. See
[Cancel, terminate, and handle terminal outcomes](https://rust.durable-workflow.com/durable_workflow/enum.Error.html).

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

`handle.result()` follows continue-as-new to the final run, unless
`followContinueAsNew: false` is set, and throws `WorkflowFailedError` or
`WorkflowClosedError` when the run did not complete.
See [`handle.result()`](https://typescript.durable-workflow.com/api/sdk/client/WorkflowHandle/#result).

</TabItem>
</Tabs>

## List runs by status {#list-runs-by-status}

`GET /api/workflows` lists runs in a namespace. Its `status` filter takes a
bucket, `running`, `completed` or `failed`, or the exact `cancelled` or
`terminated`. The [visibility query language](../polyglot/visibility-query-language.md)
filters by status, type, time and search attributes.

| SDK | List workflows |
| --- | --- |
| Go | `sdk.ListWorkflows` for one page, `sdk.Workflows` for every page; see [List workflows](https://go.durable-workflow.com/sdk/client/#Client.ListWorkflows) |
| PHP | `Client::listWorkflows()` for one page, `Client::iterateWorkflows()` for every page; see [Workflow list and history pages](https://php.durable-workflow.com/getting-started/client-setup/#read-complete-lists-and-histories) |
| Python | `client.list_workflows()` for one page, `client.iter_workflows()` for every page; see [Workflow list and history pages](https://python.durable-workflow.com/guides/client/#list-workflows) |
| Rust | `Client::list_workflows` for one page, `Client::iter_workflows` for every page; see [Workflow lists and complete run history](https://rust.durable-workflow.com/durable_workflow/guide/operations/index.html#find-runs-and-read-their-history) |
| TypeScript | `client.listWorkflows()` for one page, `client.workflows()` for every page; see [`client.listWorkflows()`](https://typescript.durable-workflow.com/api/sdk/client/Client/#listworkflows) |
