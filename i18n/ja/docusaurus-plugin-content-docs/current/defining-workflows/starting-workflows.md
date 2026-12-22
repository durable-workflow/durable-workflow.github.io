---
sidebar_position: 3
title: ワークフローの開始
description: Go、PHP、Python、Rust、TypeScript のクライアントから、ワークフロー ID、タスクキュー、引数、重複ポリシー、メモ、検索属性、タイムアウトを指定して Durable Workflow Server でワークフローを開始します。
tags:
  - authoring
  - workflow-start
  - visibility
keywords:
  - ワークフローの開始
  - ワークフローの重複ポリシー
  - 永続ワークフローの開始オプション
---

import Tabs from '@theme/Tabs';
import TabItem from '@theme/TabItem';

# ワークフローの開始 {#starting-workflows}

クライアントは、登録済みのワークフロー型の実行をタスクキュー上に作成するよう Server に
依頼して、ワークフローを開始します。開始は、Server が実行を記録した時点ですぐに返ります。
Worker を待つことはありません。キューをポーリングし、その型を登録している Worker なら
どれでもワークフローを実行します。

## Server が記録するものと拒否するもの {#what-the-server-records-and-refuses}

開始は、[コントロールプレーン](../polyglot/server-api-reference.md#workflow-control-plane)の
`POST /api/workflows` です。受け付けられると、Server は一つのトランザクションで次のことを
行います。

- 名前空間内でワークフロー ID を予約します。リクエストが ID を指定していない場合は
  生成します。
- 新しい実行 ID とステータス `pending` を持つ最初の実行を作成します。
- 開始コマンドと、`StartAccepted` および `WorkflowStarted` の履歴イベントを、型、
  タスクキュー、エンコードされた引数、メモ、検索属性、期限とともに記録します。
- タスクキュー上に最初のワークフロータスクを作成します。

レスポンスには `workflow_id`、`run_id`、`outcome` が含まれます。`outcome` は
`started_new`、または重複ポリシーがすでに開いている実行を返した場合は
`returned_existing_active` です。

次の場合、Server は開始を拒否し、実行を作成しません。

| 拒否 | ステータスと `reason` |
| --- | --- |
| ワークフロー ID がすでに使われており、[重複ポリシー](#duplicate-policy)が開始を拒否する。 | `409`、`instance_already_started`。この拒否は、既存の実行に `StartRejected` イベントとしても記録されます。 |
| ワークフロー ID が別の名前空間で予約されている。 | `409`、`workflow_id_reserved_in_namespace` |
| タスクキュー上の稼働中の Worker がすべてドレイン中である。 | `409`、`task_queue_draining` |
| フィールドが不正である。たとえば、[ID のルール](./workflow-id.md#user-defined-instance-ids)に反するワークフロー ID、未知の重複ポリシー、登録された型と一致しない検索属性の値など。 | `422` と、不正なフィールド |
| リクエストボディがペイロードの上限を超えている。 | `413`、`payload_too_large` |

## 重複ポリシー {#duplicate-policy}

`duplicate_policy` は、ワークフロー ID がすでに使われているときの動作を決めます。どちらの
ポリシーも、ID が未使用であれば実行を作成します。

| ポリシー | ID に開いている実行がある | ID の実行が閉じている |
| --- | --- | --- |
| `fail`（既定） | 開始を拒否します。 | 開始を拒否します。 |
| `use-existing` | 別の実行を開始せず、開いている実行を返します。元の引数がそのまま有効です。 | 開始を拒否します。 |

どちらのポリシーも、閉じた実行を再び開いたり、実行を置き換えたりはしません。新しい実行には
新しいワークフロー ID を使ってください。

Server は、このような開始を既存の実行に記録します。拒否した開始は
[`StartRejected`](../polyglot/history-events.md#startrejected) として、`use-existing` が開いている実行を返した開始は
2 つ目の [`StartAccepted`](../polyglot/history-events.md#startaccepted) として記録されます。どちらも実行に
ワークフロータスクを与えません。

:::note TypeScript SDK 0.4.6 より前

0.4.7 以降にアップグレードしてください。0.4.5 以前では、開始が拒否されると、開いている
実行が止まります。それ以降、その実行のワークフロータスクは失敗します。アップグレードするまでは
`use-existing` を使ってください。実行が開いている間は、開始が拒否されません。

アップグレード後、待機中に止まった実行は自動的に続行します。開始が拒否された時点でワークフロータスクが
実行中だった実行には、さらに `handle.repair()` が必要です。

:::

## ワークフローを開始する {#start-a-workflow}

各例では、`orders` タスクキュー上でワークフロー ID `order-1042` を指定して
`orders.process` を開始し、その結果を待ちます。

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

`client.StartOptions` は `RunTimeout` と `SearchAttributes` も受け取り、
`handle.StartOutcome` は、開始が実行を作成したのか、開いている実行を返したのかを報告します。
拒否された開始は、`Code` が Server の `reason` である `*client.Error` を返します。
`sdk.StartNamed` は、名前と位置引数でワークフローを開始します。
Go SDK ガイドの[開始オプション](../polyglot/go.md#start-options)を参照してください。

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

`startWorkflow()` は `runTimeoutSeconds` と `searchAttributes` も受け取ります。拒否された
開始は、`reason` が Server の reason である `ServerException` をスローします。
[ワークフローを開始して確認する](../polyglot/php.md#start-and-inspect-a-workflow)を
参照してください。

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

`start_workflow()` は `run_timeout_seconds` と `search_attributes` も受け取ります。
重複による開始が拒否されると `WorkflowAlreadyStarted` が送出されます。
[ワークフローの操作](../polyglot/python.md#workflow-operations)を参照してください。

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

`Client::start_workflow` は Server の既定の `fail` ポリシーで開始し、
`start_workflow_with_options` は実行タイムアウトとランタイムアウト、メモ、検索属性を追加します。
検索属性の削除は、開始が送信される前に拒否されます。拒否された開始は、ステータス `409` の
`Error::Http` を返します。
[Server が強制するワークフロータイムアウトを指定して開始する](../polyglot/rust.md#start-with-server-enforced-workflow-timeouts)を
参照してください。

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

`client.start()` は `defineWorkflow` の参照または型名を受け取り、さらに
`runTimeoutSeconds`、`businessKey`、`searchAttributes` も受け取ります。拒否された開始は、
`reason` が Server の reason である `ServerError` をスローします。
[クライアントでワークフローを開始する](../polyglot/typescript.md#client)を参照してください。

</TabItem>
</Tabs>

## SDK ごとの開始オプション {#start-options-by-sdk}

| 開始フィールド | Go | PHP | Python | Rust | TypeScript |
| --- | --- | --- | --- | --- | --- |
| `workflow_id`、`task_queue`、引数 | あり | あり | あり | あり | あり |
| `duplicate_policy` | あり | あり | あり | あり | あり |
| `execution_timeout_seconds`、`run_timeout_seconds` | あり | あり | あり | あり | あり |
| `memo` | あり | あり | あり | あり | あり |
| `search_attributes` | あり | あり | あり | あり | あり |
| `business_key` | なし | なし | なし | なし | あり |

どの SDK のクライアントでもワークフロー ID は必須です。HTTP を直接呼び出す場合は省略でき、
生成された ID をレスポンスから読み取れます。ID の選び方は[ワークフロー ID](./workflow-id.md)、
引数については[データの受け渡し](./passing-data.md)、各フィールドについては
[タイムアウト](../features/timeouts.md)、[メモ](../features/memo.md)、
[検索属性](../features/search-attributes.md)を参照してください。

ワークフローの開始とシグナルの配信を一つのリクエストで行うには、signal-with-start を
使います。[シグナル](../features/signals.md)を参照してください。
