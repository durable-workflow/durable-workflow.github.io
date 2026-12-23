---
sidebar_position: 11
title: メモ
description: Durable Workflow Server でインデックスされない値のメモをワークフローの実行に付け、開始時やワークフローコードから設定して読み取る方法を、Go、PHP、Python、Rust、TypeScript で説明します。
tags:
  - visibility
  - memo
keywords:
  - ワークフローのメモ
  - ワークフローのメタデータ
  - メモの upsert
---

import Tabs from '@theme/Tabs';
import TabItem from '@theme/TabItem';

# メモ {#memo}

メモは、ワークフローの実行に付く値のマップです。Server はそれを保存し、ワークフローを
describe したときに返しますが、インデックスは作成しません。注文の出どころや現在の段階のように、
人やツールが読む文脈情報にはメモを使ってください。ワークフローの一覧の絞り込みに使う値には
[検索属性](./search-attributes.md)を使ってください。

メモの値は、検索属性と同じく、名前空間内のワークフローを describe できる人なら誰でも参照
できます。シークレットやトークンを入れないでください。また、ワークフローの判断をメモの値に
基づかせないでください。そうしたデータは入力として渡すか、アクティビティで読み取って
ください。

## Server が記録するものと拒否するもの {#what-the-server-records-and-refuses}

クライアントは、開始リクエストとともにメモを渡せます。ワークフローコードは upsert コマンドで
メモを変更し、Worker はそれをタスクの他のコマンドとともに送信します。Server は各 upsert を
実行のメモにマージします。

- 値を持つキーは、そのキーを設定します。
- `null` を持つキーは、そのキーを削除します。
- upsert が指定していないキーは、そのまま残ります。

各 upsert は、変更したエントリを含む `MemoUpserted` イベントを記録します。リプレイは記録された
イベントを読み取り、何も再送しません。ワークフローを describe すると、マージされたマップが
`memo` として返ります。メモの値には、入れ子のマップやリストを含め、任意のペイロード値を
使えます。

Server は、何かを書き込む前に、その書き込みの後で実行に残るメモを確認します。

| ルール | 拒否 |
| --- | --- |
| キーは、英字、数字、`_`、`.`、`:`、`-` からなる 1～64 文字で、`42` のような数値であってはいけません。このルールはトップレベルのキーに適用されます。 | `422`、`workflow_memo_validation_failed` |
| キーは最大 100 個、各値はエンコード後で最大 10,240 バイト、合計で 65,536 バイトまで。 | `422`、`workflow_memo_validation_failed` |
| エンコードされたマップが、Server の `memo_size` の制限を超えない。 | `422`、`structural_limit_exceeded`、`limit_kind: "memo_size"` |

拒否された開始は何も書き込みません。拒否された upsert があると、Server はそれを含む
ワークフロータスクの完了を拒否するため、そのタスクのコマンドは一つも記録されず、Worker が
有効な完了を送信するまで、実行はその場にとどまります。
[メモのサイズ](../constraints/structural-limits.md#memo-size)を参照してください。

実行が continue-as-new すると、新しい実行は古い実行のメモを持って開始します。子ワークフローは
親のメモと検索属性を持って開始し、子の再試行でもそれらは保持されます。
[検索属性とメモ](./child-workflows.md#child-metadata-inheritance)を参照してください。

## メモを設定して読み取る {#set-and-read-a-memo}

各例では、SDK が対応していれば `source` メモを付けて `orders.process` を開始し、課金の前後で
ワークフローコードからメモを変更して、それを読み取ります。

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
	lines := []map[string]any{{"sku": "sku-1", "quantity": 2}}
	if err := workflow.UpsertMemo(ctx, map[string]any{"stage": "charging", "lines": lines}); err != nil {
		return "", err
	}
	receipt, err := workflow.CallActivity(ctx, Charge, order)
	if err != nil {
		return "", err
	}
	// A nil value removes the key; other keys stay as they are.
	if err := workflow.UpsertMemo(ctx, map[string]any{"stage": "charged", "lines": nil}); err != nil {
		return "", err
	}
	return receipt, nil
}

func StartOrder(ctx context.Context, sdk *client.Client) error {
	handle, err := client.Start(ctx, sdk, ProcessOrder, client.StartOptions{
		WorkflowID: "order-1042",
		TaskQueue:  "orders",
		Memo:       map[string]any{"source": "checkout"},
	}, Order{ID: "1042"})
	if err != nil {
		return err
	}
	description, err := handle.Describe(ctx)
	if err != nil {
		return err
	}
	fmt.Println(description.Memo())
	return nil
}
```

`client.StartOptions.Memo` は開始時にメモを設定し、`client.ScheduleOptions.Memo` を指定して作成した
スケジュールは、開始する各実行にそのメモをコピーします。
`workflow.UpsertMemo` はワークフロータスクの完了に含まれ、コードが異なるメモを upsert すると
リプレイは `memo_update_mismatch` で失敗します。`description.Memo()` はマージされたメモを
返します。Go ドキュメントの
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
        $context->upsertMemo(['stage' => 'charging', 'lines' => [['sku' => 'sku-1', 'quantity' => 2]]]);
        $receipt = $context->activity('orders.charge', [$orderId]);
        // A null value removes the key; other keys stay as they are.
        $context->upsertMemo(['stage' => 'charged', 'lines' => null]);

        return $receipt;
    }
}

$client = new Client(
    baseUri: getenv('DURABLE_WORKFLOW_SERVER_URL'),
    token: getenv('DURABLE_WORKFLOW_AUTH_TOKEN'),
);

$client->startWorkflow(
    workflowType: 'orders.process',
    workflowId: 'order-1042',
    taskQueue: 'orders',
    input: ['1042'],
    memo: ['source' => 'checkout'],
);
$memo = $client->describeWorkflow('order-1042')->memo;
```

`describeWorkflow()` はマージされたメモを返します。PHP ドキュメントの
[クライアントでできること](https://php.durable-workflow.com/getting-started/client-setup/#what-the-client-can-do)を
参照してください。

</TabItem>
<TabItem value="python" label="Python">

```python
from durable_workflow import Client, workflow


@workflow.defn(name="orders.process")
class OrderProcess:
    def run(self, ctx: workflow.WorkflowContext, order_id: str):
        yield ctx.upsert_memo({"stage": "charging", "lines": [{"sku": "sku-1", "quantity": 2}]})
        receipt = yield ctx.schedule_activity("orders.charge", [order_id])
        # A None value removes the key; other keys stay as they are.
        yield ctx.upsert_memo({"stage": "charged", "lines": None})
        return receipt


async def main(client: Client) -> None:
    await client.start_workflow(
        workflow_type="orders.process",
        task_queue="orders",
        workflow_id="order-1042",
        input=["1042"],
        memo={"source": "checkout"},
    )
    description = await client.describe_workflow("order-1042")
    print(description.memo)
```

`ctx.upsert_memo()` は、ワークフローコードが yield するコマンドです。その他のワークフロー
コマンドについては、Python SDK ガイドの
[シグナル、クエリ、更新](../polyglot/python.md#signals-queries-and-updates)を参照して
ください。

</TabItem>
<TabItem value="rust" label="Rust">

```rust
use durable_workflow::{json, Client, Worker};

fn register(worker: &mut Worker) {
    worker.register_workflow("orders.process", |ctx, input| async move {
        ctx.upsert_memo(json!({"stage": "charging", "lines": [{"sku": "sku-1", "quantity": 2}]}))?;
        let receipt = ctx.activity("orders.charge", input).await?;
        // A null value removes the key; other keys stay as they are.
        ctx.upsert_memo(json!({"stage": "charged", "lines": null}))?;
        Ok(receipt)
    });
}

async fn read_memo(client: &Client) -> durable_workflow::Result<()> {
    let description = client.describe_workflow("order-1042").await?;
    println!("{:?}", description.raw.get("memo"));
    Ok(())
}
```

`WorkflowStartOptions::memo(key, value)` は、`start_workflow_with_options` または signal-with-start を
通じて、開始時にメモのエントリを設定します。ワークフローの describe の結果は、その生のフィールドに
メモを含みます。Rust ドキュメントの
[ワークフローの一覧と実行の完全な履歴](https://rust.durable-workflow.com/durable_workflow/guide/operations/index.html#find-runs-and-read-their-history)を
参照してください。

</TabItem>
<TabItem value="typescript" label="TypeScript">

```ts title="memo.ts"
import { Client } from '@durable-workflow/sdk/client';
import { defineActivity, defineWorkflow } from '@durable-workflow/sdk/workflow';

export const charge = defineActivity<[orderId: string], string>('orders.charge');

export const processOrder = defineWorkflow('orders.process', async (ctx, orderId: string) => {
  ctx.upsertMemo({ stage: 'charging', lines: [{ sku: 'sku-1', quantity: 2 }] });
  const receipt = await ctx.activity(charge, orderId);
  // A null value removes the key; other keys stay as they are.
  ctx.upsertMemo({ stage: 'charged', lines: null });
  return receipt;
});

const client = new Client({
  endpoint: process.env.DURABLE_WORKFLOW_SERVER_URL ?? 'http://localhost:8080',
  token: process.env.DURABLE_WORKFLOW_AUTH_TOKEN,
});
const handle = await client.start(processOrder, {
  workflowId: 'order-1042',
  taskQueue: 'orders',
  args: ['1042'],
  memo: { source: 'checkout' },
});
console.log((await handle.describe()).raw['memo']);
```

ワークフローの describe の結果は、その生のフィールドにメモを含みます。TypeScript SDK ガイドの
[副作用、バージョニング、メタデータ](../polyglot/typescript.md#versioning)を参照して
ください。

</TabItem>
</Tabs>

## SDK ごとのメモのサポート {#memo-support-by-sdk}

| 操作 | Go | PHP | Python | Rust | TypeScript |
| --- | --- | --- | --- | --- | --- |
| 開始時に設定する | はい | はい | はい | はい | はい |
| ワークフローコードから upsert する | はい | はい | はい | はい | はい |
| describe の結果から読み取る | `Memo()` | `memo` | `memo` | 生のフィールド | 生のフィールド |

## メモと検索属性 {#memo-vs-search-attributes}

| | メモ | 検索属性 |
| --- | --- | --- |
| 値 | 入れ子のマップを含む任意のペイロード値 | 型付きのスカラー値とキーワードのリスト |
| 一覧フィルター用のインデックス | なし | あり（登録されている場合） |
| 制限 | キー 100 個、値あたり 10,240 バイト、合計 65,536 バイト | 属性 100 個、合計 65,536 バイト |
| 履歴 | upsert ごとに `MemoUpserted` | upsert ごとに `SearchAttributesUpserted` |

upsert のたびに履歴イベントが加わるため、ループの中で upsert すると履歴が増えます。upsert は
反復のたびではなく、値が変わったときに行ってください。
