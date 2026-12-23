---
sidebar_position: 3
title: ワークフローを開始する
description: Go、PHP、Python、Rust、TypeScript からワークフローを開始し、その ID を選び、ID がすでに使われているときの動作を決める方法を説明します。
tags:
  - client
  - workflow-id
keywords:
  - ワークフローの開始
  - ワークフロー ID
  - 実行 ID
  - 重複した開始
---

import Tabs from '@theme/Tabs';
import TabItem from '@theme/TabItem';

# ワークフローを開始する {#starting-workflows}

クライアントは、特定の型のワークフローをタスクキュー上で開始するよう Server に依頼します。呼び出しは、Server がそれを記録した時点ですぐに返ります。この時点で Worker が動いている必要はありません。

## 例 {#start-a-workflow}

各例では、ID `order-1042` で `orders.process` を開始し、結果を待ちます。

<Tabs groupId="sdk-language">
<TabItem value="go" label="Go" default>

```go
package orders

import (
	"context"
	"os"
	"time"

	dw "go.durable-workflow.com/sdk"
	"go.durable-workflow.com/sdk/client"
)

type Order struct {
	ID     string
	Amount int64
}

var ProcessOrder = dw.Workflow[Order, string]("orders.process")

func StartOrder(ctx context.Context) (string, error) {
	sdk, err := client.New(client.Config{
		Endpoint: os.Getenv("DURABLE_WORKFLOW_SERVER_URL"),
		Token:    os.Getenv("DURABLE_WORKFLOW_AUTH_TOKEN"),
	})
	if err != nil {
		return "", err
	}
	handle, err := client.Start(ctx, sdk, ProcessOrder, client.StartOptions{
		WorkflowID:       "order-1042",
		TaskQueue:        "orders",
		ExecutionTimeout: 24 * time.Hour,
		DuplicatePolicy:  client.DuplicatePolicyUseExisting,
		Memo:             map[string]any{"source": "checkout"},
	}, Order{ID: "1042", Amount: 1999})
	if err != nil {
		return "", err
	}
	return handle.Result(ctx)
}
```

</TabItem>
<TabItem value="php" label="PHP">

```php
<?php

use DurableWorkflow\Client;

$client = new Client(
    baseUri: getenv('DURABLE_WORKFLOW_SERVER_URL'),
    token: getenv('DURABLE_WORKFLOW_AUTH_TOKEN'),
);

$handle = $client->startWorkflow(
    workflowType: 'orders.process',
    workflowId: 'order-1042',
    taskQueue: 'orders',
    input: ['1042', 1999],
    executionTimeoutSeconds: 86400,
    duplicatePolicy: 'use-existing',
    memo: ['source' => 'checkout'],
);

$receipt = $handle->result(timeoutSeconds: 60);
```

</TabItem>
<TabItem value="python" label="Python">

```python
import asyncio
import os

from durable_workflow import Client


async def main():
    async with Client(
        os.environ["DURABLE_WORKFLOW_SERVER_URL"],
        token=os.environ["DURABLE_WORKFLOW_AUTH_TOKEN"],
    ) as client:
        handle = await client.start_workflow(
            workflow_type="orders.process",
            task_queue="orders",
            workflow_id="order-1042",
            input=["1042", 1999],
            execution_timeout_seconds=86400,
            duplicate_policy="use-existing",
            memo={"source": "checkout"},
        )
        receipt = await handle.result(timeout=60.0)
        print(receipt)


asyncio.run(main())
```

</TabItem>
<TabItem value="rust" label="Rust">

```rust
use durable_workflow::{
    json, Client, OpenRunPolicy, SearchAttributeUpdate, WorkflowResultOptions, WorkflowStartOptions,
};

#[tokio::main]
async fn main() -> Result<(), Box<dyn std::error::Error>> {
    let client = Client::builder(std::env::var("DURABLE_WORKFLOW_SERVER_URL")?)
        .token(std::env::var("DURABLE_WORKFLOW_AUTH_TOKEN").ok())
        .build()?;

    let receipt = client
        .start_workflow_with_duplicate_policy(
            "orders.process",
            "orders",
            "order-1042",
            WorkflowStartOptions::new()
                .execution_timeout_seconds(86_400)
                .memo("source", "checkout")
                .search_attributes(SearchAttributeUpdate::new().keyword("CustomerTier", "gold")?),
            OpenRunPolicy::UseExisting,
            json!(["1042", 1999]),
        )
        .await?;
    let result = receipt.workflow.result(WorkflowResultOptions::default()).await?;
    println!("{:?} {result}", receipt.outcome);
    Ok(())
}
```

</TabItem>
<TabItem value="typescript" label="TypeScript">

```ts title="start.ts"
import { Client } from '@durable-workflow/sdk/client';

const client = new Client({
  endpoint: process.env.DURABLE_WORKFLOW_SERVER_URL ?? 'http://localhost:8080',
  token: process.env.DURABLE_WORKFLOW_AUTH_TOKEN,
});

const handle = await client.start('orders.process', {
  workflowId: 'order-1042',
  taskQueue: 'orders',
  args: ['1042', 1999],
  executionTimeoutSeconds: 86_400,
  duplicatePolicy: 'use-existing',
  memo: { source: 'checkout' },
});
console.log(handle.startOutcome, await handle.result());
```

</TabItem>
</Tabs>

五つの SDK はすべて、[メモ](../features/memo.md)、[検索属性](../features/search-attributes.md)、ワークフロー全体の[制限時間](../features/timeouts.md)を受け取ります。1 回の呼び出しでワークフローを開始してシグナルを送る方法は、[シグナル](../features/signals.md#signal-with-start)を参照してください。

## ワークフロー ID を選ぶ {#choosing-a-caller-supplied-id}

ID には、`order-1042` のように、ワークフローが扱う対象にちなんだ名前を付けます。開始の要求が届いたかどうかわからないとき、プログラムは同じ要求をもう一度送れます。二つ目のワークフローができることはありません。

- ID は 1～128 文字で、ASCII の英字、数字、`.`、`_`、`-`、`:` を使えます。
- ID は名前空間の中だけでなく、Server 全体で一意です。複数のアプリケーションが一つの Server を共有する場合は、先頭に接頭辞を付けてください。
- ID は秘密ではありません。Waterline、URL、ログ、エクスポートに表示されます。名前、メールアドレス、トークンを入れないでください。

## ID がすでに使われている場合 {#duplicate-policy}

| 重複ポリシー | この ID のワークフローが開いている | すでに終了している |
| --- | --- | --- |
| `fail`（既定） | 開始は拒否されます。 | 開始は拒否されます。 |
| `use-existing` | 開いているワークフローが返されます。新しい入力は無視されます。 | 開始は拒否されます。 |

ワークフローが終了しても、その ID は再び使えるようにはなりません。`order-1042-retry` のような新しい ID を使ってください。

拒否の理由は `instance_already_started` です。Python では `WorkflowAlreadyStarted` 例外になります。ほかの SDK は、Server の理由を通常のエラーで報告します。

## ワークフロー ID と実行 ID {#instance-ids-and-run-ids}

ワークフロー ID は、ワークフローの存続期間を通して変わりません。一つのワークフローに、連続する複数の実行があることもあります。[continue-as-new](../features/continue-as-new.md) が実行を終了し、次の実行を開始するためです。Server は実行ごとに固有の実行 ID を付けます。

ワークフロー ID だけを指定すると、シグナル、クエリ、更新、キャンセルは最新の実行に送られます。ほとんどの場合、これで問題ありません。特定の実行を調べるときは、実行 ID を使います。

ワークフローとそのアクティビティは、どちらの ID も読み取れます。

| SDK | ワークフロー内 | アクティビティ内 |
| --- | --- | --- |
| Go | `ctx.WorkflowID()`、`ctx.RunID()` | `worker.ActivityInfoFromContext(ctx)` `.WorkflowID`、`.RunID` |
| PHP | `$context->workflowId`、`$context->runId` | `$context->workflowId`、`$context->runId` |
| Python | `ctx.workflow_id`、`ctx.run_id` | `activity.context().info` `.workflow_id`、`.run_id` |
| Rust | `ctx.workflow_identity()?` `.workflow_id`、`.run_id` | `ctx.workflow_id()`、`ctx.run_id()` |
| TypeScript | `ctx.workflowId`、`ctx.runId` | `ctx.info.workflowId`、`ctx.info.runId` |

## その他の拒否 {#what-the-server-records-and-refuses}

| 理由 | 対処 |
| --- | --- |
| `workflow_id_reserved_in_namespace` | 別の名前空間がその ID を使っています。別の ID を選んでください。 |
| `task_queue_draining` | キューのすべての Worker がまもなく停止します。新しい Worker を起動するか、後でもう一度試してください。 |
| `payload_too_large` | データの代わりに ID またはリンクを渡してください。[データの受け渡し](./passing-data.md)を参照してください。 |
| ステータス `422` | 応答に、誤っているフィールドが示されます。 |
