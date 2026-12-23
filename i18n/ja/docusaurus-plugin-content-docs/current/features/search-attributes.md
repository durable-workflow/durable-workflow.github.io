---
sidebar_position: 10
title: 検索属性
description: Durable Workflow Server で型付きの検索属性を登録し、開始時やワークフローコードから設定して、ワークフローの一覧をそれで絞り込む方法を、Go、PHP、Python、Rust、TypeScript で説明します。
tags:
  - visibility
  - search-attributes
keywords:
  - 検索属性
  - ワークフローの可視性
  - ワークフローの絞り込み
---

import Tabs from '@theme/Tabs';
import TabItem from '@theme/TabItem';

# 検索属性 {#search-attributes}

検索属性は、ワークフローの実行に付く型付きのキーと値のペアで、Server がインデックスを作成
します。ワークフローの開始時に設定するか、実行の進行に合わせてワークフローコードから設定し、
ステータスが `charged` のすべての注文のように、ワークフローの一覧をそれで絞り込みます。
絞り込みは不要で表示するだけの値には[メモ](./memo.md)を、実行中のワークフローに問いを
投げかけるには[クエリ](./queries.md)を使ってください。

検索属性の値は、名前空間内のワークフローを一覧表示または describe できる人なら誰にでも、
プレーンテキストとして保存および表示されます。シークレット、トークン、個人データを入れない
でください。

## 属性を登録する {#registering-attributes}

名前空間は、それぞれ型を持つ登録済み属性の一覧を保持します。
`{"name": "OrderStatus", "type": "keyword"}` のようなボディで
`POST /api/search-attributes` を呼ぶと属性が一つ登録されます。これには admin トークンが
必要です。`GET /api/search-attributes` は登録済み属性とシステム属性を一覧表示し、
`DELETE /api/search-attributes/{name}` は登録を削除します。
`dw search-attribute:create` [CLI コマンド](../polyglot/cli-reference.md)も同じことを
行います。

| 型 | 値 |
| --- | --- |
| `keyword` | 最大 255 文字の文字列で、全体として比較されます。 |
| `string`（または `text`） | 最大 2,048 文字の文字列。 |
| `int` | 整数。 |
| `float`（または `double`） | 数値。 |
| `bool` | `true` または `false`。 |
| `datetime` | RFC 3339 のタイムスタンプで、UTC の時点として保存されます。 |
| `keyword_list` | 文字列のリストで、各要素は最大 255 文字です。 |

次の場合、Server は登録を拒否します。

| 拒否 | ステータスと `reason` |
| --- | --- |
| 名前が英字で始まっていない、英字、数字、`_` 以外の文字を使っている、または 128 文字より長い。 | `422` と `name` |
| 名前が `WorkflowType`、`WorkflowId`、`Status`、`StartTime` などのシステム属性かその別名である、または `__` で始まっている。 | `409`、`name_reserved` |
| 名前がすでに登録されている。 | `409`、`attribute_already_exists` と既存の型 |
| 名前空間にすでに `DW_MAX_SEARCH_ATTRIBUTES` 個（100）のカスタム属性がある。 | `422`、`search_attribute_limit_reached` |

登録済みのキーはその型の値を持たなければならず、型の違う値を指定した開始や upsert は拒否
されます。登録されていないキーも受け付けられ、Server がその型を推論します。推論される型は
ブール値、整数、数値、文字列のリスト、または文字列で、文字列は 255 文字より長いか空白を含む
場合を除いて `keyword` になります。ある属性を登録しても、他のキーを書き込むワークフローには
影響しません。

一覧のフィルターに使えるのは登録済みの属性だけです。登録を削除すると、そのキーの型の確認が
行われなくなり、そのキーに対するフィルターは無効になります。保存された値は残ります。属性の型を
変えるには、新しい名前を登録し、ワークフローからそれを書き込み、実行が追いついたらそれで
絞り込んでください。古い型で保存された値は変換されません。

## 属性を設定して絞り込む {#set-attributes-and-filter-by-them}

開始時には、クライアントが開始リクエストとともに検索属性を渡します。ワークフローコードからは、
upsert コマンドがキーを設定または削除します。Worker はそれをタスクの他のコマンドとともに
送信します。Server は各 upsert を実行の属性にマージし、`SearchAttributesUpserted` イベントを
記録します。キーを `null` または空文字列に設定すると、そのキーは削除されます。リプレイは
記録されたイベントを読み取り、何も再送しません。

各例では、`OrderStatus` を `keyword` として登録し、SDK が対応していれば開始時に `received` に
設定し、課金の前後でワークフローコードから更新して、それが `charged` である実行を一覧表示
します。

<Tabs groupId="sdk-language">
<TabItem value="go" label="Go" default>

```go
package orders

import (
	"context"
	"fmt"

	dw "go.durable-workflow.com/sdk"
	"go.durable-workflow.com/sdk/client"
	"go.durable-workflow.com/sdk/workflow"
)

type Order struct {
	ID string
}

var (
	ProcessOrder = dw.Workflow[Order, string]("orders.process")
	Charge       = dw.Activity[Order, string]("orders.charge")
)

func processOrder(ctx workflow.Context, order Order) (string, error) {
	if err := workflow.UpsertSearchAttributes(ctx, workflow.SearchAttributeKeyword("OrderStatus", "charging")); err != nil {
		return "", err
	}
	receipt, err := workflow.CallActivity(ctx, Charge, order)
	if err != nil {
		return "", err
	}
	if err := workflow.UpsertSearchAttributes(ctx, workflow.SearchAttributeKeyword("OrderStatus", "charged")); err != nil {
		return "", err
	}
	return receipt, nil
}

func StartOrder(ctx context.Context, sdk *client.Client) error {
	_, err := client.Start(ctx, sdk, ProcessOrder, client.StartOptions{
		WorkflowID:       "order-1042",
		TaskQueue:        "orders",
		SearchAttributes: map[string]any{"OrderStatus": "received"},
	}, Order{ID: "1042"})
	return err
}

func ChargedOrders(ctx context.Context, sdk *client.Client) error {
	page, err := sdk.ListWorkflows(ctx, client.ListOptions{Query: `OrderStatus = "charged"`})
	if err != nil {
		return err
	}
	for _, run := range page.Workflows {
		fmt.Println(run.WorkflowID, run.RunID)
	}
	return nil
}
```

Go クライアントは、`client.StartOptions.SearchAttributes` で開始時に検索属性を設定し、
`ListOptions.Query` を使ってそれらでワークフローの一覧を絞り込みます。ワークフローコードでは、
`workflow.UpsertSearchAttributes` が `workflow.SearchAttributeKeyword` や
`workflow.SearchAttributeDatetime` などの型付きコンストラクターを受け取り、
`workflow.RemoveSearchAttribute` はキーを削除します。`description.SearchAttributes()` は実行の
現在の属性を返します。Go SDK は検索属性を登録しません。`OrderStatus` の登録には、別の SDK の
クライアント、CLI、HTTP API を使ってください。Go ドキュメントの
[メモと検索属性](https://go.durable-workflow.com/sdk/workflow/#UpsertMemo)を参照してください。

</TabItem>
<TabItem value="php" label="PHP">

```php
<?php

use DurableWorkflow\Attribute\Workflow;
use DurableWorkflow\Client;
use DurableWorkflow\Worker\WorkflowContext;

final class OrderWorkflow
{
    #[Workflow('orders.process')]
    public function run(WorkflowContext $context, string $orderId): string
    {
        $context->upsertSearchAttributes(['OrderStatus' => 'charging'], ['OrderStatus' => 'keyword']);
        $receipt = $context->activity('orders.charge', [$orderId]);
        $context->upsertSearchAttributes(['OrderStatus' => 'charged'], ['OrderStatus' => 'keyword']);

        return $receipt;
    }
}

$client = new Client(
    baseUri: getenv('DURABLE_WORKFLOW_SERVER_URL'),
    token: getenv('DURABLE_WORKFLOW_AUTH_TOKEN'),
);

$client->createSearchAttribute('OrderStatus', 'keyword');
$client->startWorkflow(
    workflowType: 'orders.process',
    workflowId: 'order-1042',
    taskQueue: 'orders',
    input: ['1042'],
    searchAttributes: ['OrderStatus' => 'received'],
);
$page = $client->listWorkflows(query: "OrderStatus = 'charged'");
```

`upsertSearchAttributes()` の第 2 引数は、各値の型を宣言します。`describeWorkflow()` は実行の
`searchAttributes` を返し、`listSearchAttributes()` と `deleteSearchAttribute()` は登録を
管理します。PHP ドキュメントの
[クライアントでできること](https://php.durable-workflow.com/getting-started/client-setup/#what-the-client-can-do)を
参照してください。

</TabItem>
<TabItem value="python" label="Python">

```python
from durable_workflow import Client, workflow


@workflow.defn(name="orders.process")
class OrderProcess:
    def run(self, ctx: workflow.WorkflowContext, order_id: str):
        yield ctx.upsert_search_attributes({"OrderStatus": "charging"})
        receipt = yield ctx.schedule_activity("orders.charge", [order_id])
        yield ctx.upsert_search_attributes({"OrderStatus": "charged"})
        return receipt


async def main(client: Client) -> None:
    await client.create_search_attribute("OrderStatus", "keyword")
    await client.start_workflow(
        workflow_type="orders.process",
        task_queue="orders",
        workflow_id="order-1042",
        input=["1042"],
        search_attributes={"OrderStatus": "received"},
    )
    page = await client.list_workflows(query="OrderStatus = 'charged'")
    for run in page.executions:
        print(run.workflow_id)
```

`ctx.upsert_search_attributes()` は、ワークフローコードが yield するコマンドです。
`describe_workflow()` は実行の `search_attributes` を返します。Python SDK ドキュメントの
[検索属性](https://python.durable-workflow.com/guides/client/#list-workflows)を参照してください。

</TabItem>
<TabItem value="rust" label="Rust">

```rust
use durable_workflow::{Client, SearchAttributeUpdate, Worker, WorkflowListOptions};

fn register(worker: &mut Worker) {
    worker.register_workflow("orders.process", |ctx, input| async move {
        ctx.upsert_search_attributes(SearchAttributeUpdate::new().keyword("OrderStatus", "charging")?)?;
        let receipt = ctx.activity("orders.charge", input).await?;
        ctx.upsert_search_attributes(SearchAttributeUpdate::new().keyword("OrderStatus", "charged")?)?;
        Ok(receipt)
    });
}

async fn charged_orders(client: &Client) -> durable_workflow::Result<()> {
    let page = client
        .list_workflows(WorkflowListOptions::new().query("OrderStatus = 'charged'"))
        .await?;
    for run in page.workflows {
        println!("{} {}", run.workflow_id, run.run_id);
    }
    Ok(())
}
```

`SearchAttributeUpdate` は、`keyword`、`string`、`int`、`float`、`bool`、`datetime`、
`keyword_list` で型付きの値を設定し、`delete` でキーを削除します。
`WorkflowStartOptions::search_attributes(update)` は開始時に検索属性を設定し、開始時の `delete` は
何かが送信される前に拒否されます。Rust SDK は検索属性を登録しません。Rust ドキュメントの
[ワークフローの一覧と実行の完全な履歴](https://rust.durable-workflow.com/durable_workflow/guide/operations/index.html#find-runs-and-read-their-history)を
参照してください。

</TabItem>
<TabItem value="typescript" label="TypeScript">

```ts title="search-attributes.ts"
import { Client } from '@durable-workflow/sdk/client';
import { defineActivity, defineWorkflow } from '@durable-workflow/sdk/workflow';

export const charge = defineActivity<[orderId: string], string>('orders.charge');

export const processOrder = defineWorkflow('orders.process', async (ctx, orderId: string) => {
  ctx.upsertSearchAttributes({ OrderStatus: 'charging' }, { OrderStatus: 'keyword' });
  const receipt = await ctx.activity(charge, orderId);
  ctx.upsertSearchAttributes({ OrderStatus: 'charged' }, { OrderStatus: 'keyword' });
  return receipt;
});

const client = new Client({
  endpoint: process.env.DURABLE_WORKFLOW_SERVER_URL ?? 'http://localhost:8080',
  token: process.env.DURABLE_WORKFLOW_AUTH_TOKEN,
});
await client.start(processOrder, {
  workflowId: 'order-1042',
  taskQueue: 'orders',
  args: ['1042'],
  searchAttributes: { OrderStatus: 'received' },
});

const charged = await client.listWorkflows({ query: 'OrderStatus = "charged"' });
console.log(charged.workflows.map((run) => run.workflowId));
```

TypeScript SDK は、開始時とワークフローコードから検索属性を設定し、`client.listWorkflows()`
または `client.workflows()` でそれによってワークフローの一覧を絞り込みます。属性の登録は
行いません。それには別の SDK のクライアント、CLI、HTTP API を使ってください。TypeScript API リファレンスの[`ctx.upsertSearchAttributes()`](https://typescript.durable-workflow.com/api/sdk/workflow/WorkflowContext/#upsertsearchattributes)と
[`client.listWorkflows()`](https://typescript.durable-workflow.com/api/sdk/client/Client/#listworkflows)を参照してください。

</TabItem>
</Tabs>

## SDK ごとの検索属性のサポート {#search-attribute-support-by-sdk}

| 操作 | Go | PHP | Python | Rust | TypeScript |
| --- | --- | --- | --- | --- | --- |
| 定義の登録、一覧表示、削除 | いいえ | はい | はい | いいえ | いいえ |
| 開始時に設定する | はい | はい | はい | はい | はい |
| ワークフローコードから upsert する | はい | はい | はい | はい | はい |
| ワークフローの一覧を絞り込む | はい | はい | はい | はい | はい |

## 制限と拒否 {#limits-and-refusals}

Server は、何かを書き込む前に属性を確認します。

- 一つの実行が保持できる属性は最大 100 個、合計 65,536 バイトです。文字列は 2,048 文字、
  キーワードとリストの要素は 255 文字に制限されます。
  [検索属性のサイズ](../constraints/structural-limits.md#search-attribute-size)を参照して
  ください。
- upsert のキーは、英字、数字、`_`、`.`、`:`、`-` からなる 1～64 文字で、数値であっては
  いけません。フィルターで使うキーは有効な登録名でもなければならないため、英字で始まり、
  英字、数字、`_` だけを使ってください。
- 不正な開始は、`422` と不正なフィールドで拒否されます。
- 不正な upsert があると、Server はそれを含むワークフロータスクの完了を、`422` と不正な
  コマンドフィールドで拒否します。そのタスクのコマンドは一つも記録されず、Worker が有効な
  完了を送信するまで、実行はその場にとどまります。
- upsert のたびに `SearchAttributesUpserted` イベントが加わるため、ループの中で upsert すると
  履歴が増えます。

## 可視性と絞り込み {#visibility-and-filtering}

ワークフローを describe するとその `search_attributes` が返り、各 upsert は実行の履歴と履歴の
エクスポートに現れます。絞り込むには、
`OrderStatus = "charged" AND StartTime >= "2026-11-14T00:00:00Z"` のようなクエリを
`GET /api/workflows?query=...` に渡します。各型が対応する演算子、引用符のルール、ページ分割に
ついては[可視性クエリ言語](../polyglot/visibility-query-language.md)を参照してください。

### 親と子の一覧フィルター {#parent-child-list-filters}

子ワークフローは親の検索属性とメモを持って開始し、その後で独自に upsert できます。
[検索属性とメモ](./child-workflows.md#child-metadata-inheritance)を参照してください。
継承された属性に対するフィルターは、親と、まだその値を持っているすべての子に一致します。
ルートのみや子のみを対象とする組み込みの述語はありません。`ParentWorkflowId`、
`RootWorkflowId`、`IsChildWorkflow` はクエリのフィールドではなく、そうした名前で属性を
登録しても値は埋められません。親と子を区別するには、子に `IsChild = true` のような独自の値を
upsert させるか、実行の describe からその親を読み取ってください。

## 日時の値 {#repair-datetime-search-attributes}

Server は `datetime` の値を、マイクロ秒精度の UTC の時点として保存します。
`2026-10-08T12:34:56.123456+02:00` は `2026-10-08T10:34:56.123456Z` として保存されます。
タイムスタンプは明示的なオフセットか `Z` を付けて送信してください。どちらもないタイム
スタンプは UTC として読み取られます。フィルターは時点を比較するため、異なるオフセットで
書き込まれた値も正しく比較されます。

## Continue-as-new {#continue-as-new}

実行が continue-as-new すると、新しい実行は古い実行の検索属性とメモを持って開始し、そこから
upsert できます。子ワークフローの再試行でもそれらは保持されます。
[新しい実行への継続](./continue-as-new.md)を参照してください。

## 検索属性とメモ {#search-attributes-vs-memo}

| | 検索属性 | メモ |
| --- | --- | --- |
| 設定 | 開始時とワークフローコードから | 開始時とワークフローコードから |
| 値 | 型付きのスカラー値とキーワードのリスト | 任意のペイロード値 |
| 一覧フィルター用のインデックス | あり（登録されている場合） | なし |
| 履歴 | upsert ごとに `SearchAttributesUpserted` | upsert ごとに `MemoUpserted` |

表示するだけでよい構造化された値には[メモ](./memo.md)を使ってください。
既存の組み込み型 Laravel アプリケーションは、
[Laravel パッケージからの移行](/docs/laravel-adoption/)に従ってこれらの呼び出しに
移行します。
