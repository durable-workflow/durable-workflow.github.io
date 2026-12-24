---
sidebar_position: 5
title: ワークフローのステータス
description: Durable Workflow Server が記録する実行のステータス、ステータスバケット、終了理由と、各 SDK から実行のステータスを読み取って結果を待つ方法を説明します。
tags:
  - authoring
  - visibility
keywords:
  - ワークフローのステータス
  - 終了理由
  - ステータスバケット
---

import Tabs from '@theme/Tabs';
import TabItem from '@theme/TabItem';
import ThemedImage from '@site/src/components/ThemedImage';

# ワークフローのステータス {#workflow-status}

Server は実行ごとに一つのステータスを保持します。ワークフローを describe すると現在の実行の
ステータスが返り、実行 ID で実行を describe するとその実行のステータスが返ります。

## ステータスの値 {#status-values}

| ステータス | 意味 | ステータスバケット |
| --- | --- | --- |
| `pending` | 実行に、Worker が取得できる状態のワークフロータスクがあります。 | `running` |
| `running` | ワークフロータスクが Worker にリースされています。 | `running` |
| `waiting` | 実行が、アクティビティ、タイマー、シグナル、条件などの永続ステップで止まっています。 | `running` |
| `completed` | ワークフローが結果を返したか、continue-as-new しました。 | `completed` |
| `failed` | ワークフローが失敗したか、ランタイムアウトまたは実行タイムアウトによって閉じられました。 | `failed` |
| `cancelled` | 受け付けられたキャンセルコマンドが実行を閉じました。 | `failed` |
| `terminated` | 受け付けられた終了コマンドが実行を閉じました。 | `failed` |

`pending`、`running`、`waiting` は開いている状態で、残りの四つは終端状態です。終端状態の
実行が再び開くことはありません。describe のレスポンスは `status_bucket` と `is_terminal` も
返します。

閉じた実行には `closed_reason` もあります。

| `closed_reason` | ステータス |
| --- | --- |
| `completed` | `completed` |
| `continued` | `completed`: 実行が、同じワークフロー ID の新しい実行へと [continue-as-new](/docs/features/continue-as-new) しました。 |
| `failed` | `failed` |
| `timed_out` | `failed`: [ランタイムアウトまたは実行タイムアウト](/docs/features/timeouts)が期限切れになりました。 |
| `cancelled` | `cancelled` |
| `cleanup_timed_out` | `cancelled`: クリーンアップの制限時間が過ぎました。 |
| `cleanup_failed` | `cancelled`: クリーンアップがエラーで終了しました。エラーは、実行の応答の `cleanup_failure` にあります。 |
| `terminated` | `terminated` |

continue-as-new した実行は、理由が `continued` の `completed` になります。そのため一覧では
completed バケットに表示され、理由によって、ワークフローが先へ進んだことがオペレーターに
わかります。新しい実行に到達するには、ワークフロー ID を再び読み取ります。

## 状態遷移 {#state-machine}

<ThemedImage
  lightSrc="https://mermaid.ink/img/pako:eNpdksFShTAMRX8l06UjG5csXPkHLq2LSMOz80rKtOljnDf8u2lBUboh3HsPTVruZoiOTA8mCwq9eLwknLrbk2XQ1USwJs7E1gBmqBXcN7eut4d36LpnUNl5vhzGLjQzFWate0BYYrpSgkCYKYN8UlPGEBcQzNeD35nGL-il8TWvRhO0F9YPupLwI5C2SvNB78Tf1ja6xiBRjuFGecuv2-NnkjphXydPAjgMNAu5LdFmr5EhTnMg1fuj-0RSEmtTSW3WzYvOpwfGtJzoEX34h1ahgeInhWKR837IA4UGbeXJF0qTZ2wN_daWzSOYSV_Ru3rD7das0VOYyKpgjaMRSxBrLK81jEXi6xcPakoqpEqZ3fFb7PL6DS-PuMA?type=png"
  darkSrc="https://mermaid.ink/img/pako:eNpdkrFSwzAMhl9F55GjC2MGJt6AETOIWC2-OnJOlpvjen13ZCcQqJco__9_sWTn6sYcyA3giqLSS8ST4HS4PHkGW10E7_JM7B1ggVbBdXXbent4h8PhGUwOkU-7sQndlMps9QAIS5YzCSTCQgX0k7pyTHkBxXLe-Y3p_IJRO9_yZnTBemH7YKiCH4msVZp3eiP-trbSLQZCJacLlTV_Wx8_k7QJhza5KOA40qwU1kSfvUXGPM2JTB_27oW0CltTYjbb5tXmswNjWu7oI8b0D21CBzVOBuWq9_shj5Q6tJZ3vpJMkbE39Ft7do_gJnvFGNoN91vzzk5hIm-CdwHl7J3nW0ti1fz6xaM5KpVMqXPY_4lNvn0D-s63fQ?type=png"
  lightLink="https://mermaid.live/edit#pako:eNpdksFShTAMRX8l06UjG5csXPkHLq2LSMOz80rKtOljnDf8u2lBUboh3HsPTVruZoiOTA8mCwq9eLwknLrbk2XQ1USwJs7E1gBmqBXcN7eut4d36LpnUNl5vhzGLjQzFWate0BYYrpSgkCYKYN8UlPGEBcQzNeD35nGL-il8TWvRhO0F9YPupLwI5C2SvNB78Tf1ja6xiBRjuFGecuv2-NnkjphXydPAjgMNAu5LdFmr5EhTnMg1fuj-0RSEmtTSW3WzYvOpwfGtJzoEX34h1ahgeInhWKR837IA4UGbeXJF0qTZ2wN_daWzSOYSV_Ru3rD7das0VOYyKpgjaMRSxBrLK81jEXi6xcPakoqpEqZ3fFb7PL6DS-PuMA"
  darkLink="https://mermaid.live/edit#pako:eNpdkrFSwzAMhl9F55GjC2MGJt6AETOIWC2-OnJOlpvjen13ZCcQqJco__9_sWTn6sYcyA3giqLSS8ST4HS4PHkGW10E7_JM7B1ggVbBdXXbent4h8PhGUwOkU-7sQndlMps9QAIS5YzCSTCQgX0k7pyTHkBxXLe-Y3p_IJRO9_yZnTBemH7YKiCH4msVZp3eiP-trbSLQZCJacLlTV_Wx8_k7QJhza5KOA40qwU1kSfvUXGPM2JTB_27oW0CltTYjbb5tXmswNjWu7oI8b0D21CBzVOBuWq9_shj5Q6tJZ3vpJMkbE39Ft7do_gJnvFGNoN91vzzk5hIm-CdwHl7J3nW0ti1fz6xaM5KpVMqXPY_4lNvn0D-s63fQ"
  alt="ワークフロー実行の状態遷移: 開始によって pending の実行が作成されます。pending の実行は、Worker がワークフロータスクをリースすると running になり、永続ステップを待つ間は waiting になり、そのステップが解決すると再び pending になります。開いている実行は completed、failed、cancelled、terminated のいずれかとして閉じます。"
/>

## 実行のステータスを読み取る {#read-a-runs-status}

各例では `order-1042` の現在の実行を describe し、その結果を最大 20 秒待ちます。観測の
タイムアウトは呼び出し元の待機を止めるだけです。ワークフローはキャンセルされず、別の
呼び出し元が後で同じワークフロー ID を使って再び describe できます。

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

`client.SelectWorkflow` はハンドルを現在の実行に結び付け、`Result` はその実行を読み取ります。
完了せずに閉じた実行に対してはエラーを返します。
[クライアントでワークフローを開始する](https://go.durable-workflow.com/sdk/client/)を参照してください。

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

`WorkflowHandle` は continue-as-new の後も現在の実行を追跡します。その
`describeSelectedRun()` と `resultOfSelectedRun()` は一つの実行にとどまります。失敗、
キャンセル、終了した実行は、それぞれ `WorkflowFailed`、`WorkflowCancelled`、
`WorkflowTerminated` をスローします。`WorkflowTimedOut` は、実行がタイムアウトしたか、
待機が期限切れになったかのどちらかを意味します。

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

`result()` は、完了せずに閉じた実行に対して `WorkflowFailed`、`WorkflowCancelled`、
`WorkflowTerminated` を、ランタイムアウトまたは実行タイムアウトに対して
`WorkflowTimedOut` を、待機が期限切れになったときに `TimeoutError` を送出します。
[ワークフローの操作](https://python.durable-workflow.com/guides/errors/#what-a-client-gets)を参照してください。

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

`describe()` は現在の実行を読み取り、`describe_selected_run()` はハンドルが保持している
実行を読み取ります。
[キャンセル、終了、終端状態の結果の扱い](https://rust.durable-workflow.com/durable_workflow/enum.Error.html)を
参照してください。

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

`handle.result()` は、`followContinueAsNew: false` を設定しない限り continue-as-new を
たどって最後の実行まで進み、実行が完了しなかった場合は `WorkflowFailedError` または
`WorkflowClosedError` をスローします。
[`handle.result()`](https://typescript.durable-workflow.com/api/sdk/client/WorkflowHandle/#result)を参照してください。

</TabItem>
</Tabs>

## ステータスで実行を一覧表示する {#list-runs-by-status}

`GET /api/workflows` は名前空間内の実行を一覧表示します。その `status` フィルターは、
バケットである `running`、`completed`、`failed`、または厳密な `cancelled` か `terminated` を
受け取ります。[可視性クエリ言語](../polyglot/visibility-query-language.md)では、
ステータス、型、時刻、検索属性で絞り込めます。

| SDK | ワークフローの一覧 |
| --- | --- |
| Go | 1 ページなら `sdk.ListWorkflows`、全ページなら `sdk.Workflows`。[ワークフローの一覧](https://go.durable-workflow.com/sdk/client/#Client.ListWorkflows)を参照 |
| PHP | 1 ページなら `Client::listWorkflows()`、全ページなら `Client::iterateWorkflows()`。[ワークフローの一覧と履歴のページ](https://php.durable-workflow.com/getting-started/client-setup/#read-complete-lists-and-histories)を参照 |
| Python | 1 ページなら `client.list_workflows()`、全ページなら `client.iter_workflows()`。[ワークフローの一覧と履歴のページ](https://python.durable-workflow.com/guides/client/#list-workflows)を参照 |
| Rust | 1 ページなら `Client::list_workflows`、全ページなら `Client::iter_workflows`。[ワークフローの一覧と実行の完全な履歴](https://rust.durable-workflow.com/durable_workflow/guide/operations/index.html#find-runs-and-read-their-history)を参照 |
| TypeScript | 1 ページなら `client.listWorkflows()`、全ページなら `client.workflows()`。[`client.listWorkflows()`](https://typescript.durable-workflow.com/api/sdk/client/Client/#listworkflows)を参照してください |
