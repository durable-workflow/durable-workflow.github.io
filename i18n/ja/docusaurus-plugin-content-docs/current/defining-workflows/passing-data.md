---
sidebar_position: 4
title: データの受け渡し
description: ワークフローとアクティビティに引数を渡して結果を読み取る方法を、共通の Avro ペイロード形式、そのサイズ上限、履歴に含めるべきでないものとあわせて説明します。
tags:
  - authoring
  - payloads
keywords:
  - ワークフローの引数
  - アクティビティの引数
  - 永続ワークフローのペイロード
---

import Tabs from '@theme/Tabs';
import TabItem from '@theme/TabItem';

# データの受け渡し {#passing-data}

ワークフローとアクティビティは引数を受け取り、結果を返します。開始時の引数、アクティビティの
引数と結果、シグナル、クエリ、更新など、Server を経由するすべての値はペイロードです。
SDK がそれをエンコードし、Server が履歴に保存し、言語を問わず別の Worker がデコードします。

## Server が保存するもの {#what-the-server-stores}

- **一つのペイロード形式。** ペイロードは、共通の
  [Avro Value スキーマ](../polyglot/avro-value-protocol.md)の値一つを包む
  `{"codec": "avro", "blob": "..."}` エンベロープです。このスキーマには null、真偽値、
  64 ビット整数、double、バイト列、文字列、リスト、文字列キーのマップがあります。どの SDK
  でも `7` と `7.0` を区別し、テキストとバイト列を区別します。Server はそれ以外のコーデックを
  `unsupported_payload_codec` で拒否します。
- **引数は位置で渡されます。** 開始時の引数とアクティビティの引数は、エンコードされた一つの
  リストです。各要素が一つの引数として、順にワークフローやアクティビティに渡されます。
  結果は一つの値です。
- **言語のオブジェクトは含みません。** ペイロードが、シリアライズされた PHP オブジェクト、
  Python の pickle、Go の構造体、JavaScript のクラスインスタンスを運ぶことはありません。
  SDK は自分の型を共通の値の種類に対応付け、また元に戻します。
- **記録は一度だけ。** 値は最初に生成されたときに履歴へ書き込まれます。リプレイでは履歴から
  読み戻し、生成元に再び問い合わせることはありません。

Server は、一つのペイロードのサイズを既定で 2 MiB
（`DW_V2_LIMIT_PAYLOAD_SIZE_BYTES`）に、一つのリクエストのサイズを
`DW_MAX_PAYLOAD_BYTES` に制限します。[ペイロードのサイズ](../constraints/structural-limits.md#payload-size)を
参照してください。

## 引数を渡して結果を読み取る {#pass-arguments-and-read-the-result}

各例では、注文 ID と顧客 ID をワークフローに渡し、それらをアクティビティに引き渡して、
ワークフローの結果をクライアントから読み取ります。

<Tabs groupId="sdk-language">
<TabItem value="go" label="Go" default>

Go のワークフローやアクティビティは一つの入力構造体を受け取り、それは `json` タグを
キーとする一つのマップ引数として送られます。

```go
package orders

import (
	"context"

	dw "go.durable-workflow.com/sdk"
	"go.durable-workflow.com/sdk/client"
	"go.durable-workflow.com/sdk/workflow"
)

type Greet struct {
	OrderID    string `json:"order_id"`
	CustomerID int64  `json:"customer_id"`
}

var (
	GreetCustomer = dw.Workflow[Greet, string]("orders.greet")
	BuildGreeting = dw.Activity[Greet, string]("orders.build-greeting")
)

func greetCustomer(ctx workflow.Context, input Greet) (string, error) {
	return workflow.CallActivity(ctx, BuildGreeting, input)
}

func StartGreeting(ctx context.Context, sdk *client.Client) (string, error) {
	handle, err := client.Start(ctx, sdk, GreetCustomer, client.StartOptions{
		WorkflowID: "greet-1042",
		TaskQueue:  "orders",
	}, Greet{OrderID: "1042", CustomerID: 7})
	if err != nil {
		return "", err
	}
	return handle.Result(ctx)
}
```

`sdk.StartNamed(ctx, name, options, arguments...)` は、別の SDK で書かれたワークフローに
位置引数を渡します。値の対応付けについては[パッケージ](https://go.durable-workflow.com/sdk/)を
参照してください。

</TabItem>
<TabItem value="php" label="PHP">

```php
<?php

use DurableWorkflow\Attribute\Workflow;
use DurableWorkflow\Client;
use DurableWorkflow\Worker\WorkflowContext;

final class GreetWorkflow
{
    #[Workflow('orders.greet')]
    public function run(WorkflowContext $context, string $orderId, int $customerId): string
    {
        return $context->activity('orders.build-greeting', [$orderId, $customerId]);
    }
}

$client = new Client(
    baseUri: getenv('DURABLE_WORKFLOW_SERVER_URL'),
    token: getenv('DURABLE_WORKFLOW_AUTH_TOKEN'),
);

$handle = $client->startWorkflow(
    workflowType: 'orders.greet',
    workflowId: 'greet-1042',
    taskQueue: 'orders',
    input: ['1042', 7],
);

$greeting = $handle->result(timeoutSeconds: 30);
```

PHP の文字列はテキストです。バイナリデータは `AvroBinaryValue::fromBytes()` で包み、
明示的な空のマップは `AvroMapValue::fromPairs([])` で送ります。
[Avro Value プロトコル](../polyglot/avro-value-protocol.md#value-policy)を参照してください。

</TabItem>
<TabItem value="python" label="Python">

```python
from durable_workflow import Client, workflow


@workflow.defn(name="orders.greet")
class GreetWorkflow:
    def run(self, ctx, order_id, customer_id):
        return (yield ctx.schedule_activity("orders.build-greeting", [order_id, customer_id]))


async def start_greeting(client: Client) -> str:
    handle = await client.start_workflow(
        workflow_type="orders.greet",
        task_queue="orders",
        workflow_id="greet-1042",
        input=["1042", 7],
    )
    return await handle.result(timeout=30.0)
```

他の SDK との間で往復できる型については、[ペイロードコーデック](https://python.durable-workflow.com/guides/values/)を
参照してください。

</TabItem>
<TabItem value="rust" label="Rust">

```rust
use durable_workflow::{json, Client, Value, Worker, WorkflowResultOptions};

pub fn register(worker: &mut Worker) {
    worker.register_workflow("orders.greet", |ctx, input| async move {
        // `input` is the argument list: ["1042", 7].
        ctx.activity("orders.build-greeting", input).await
    });
}

pub async fn start_greeting(client: &Client) -> durable_workflow::Result<Value> {
    let handle = client
        .start_workflow("orders.greet", "orders", "greet-1042", json!(["1042", 7]))
        .await?;
    handle.result(WorkflowResultOptions::default()).await
}
```

`ctx.activity_typed` に渡したタプルも、同じ位置を与えます。
[位置引数によるアクティビティ引数](https://rust.durable-workflow.com/durable_workflow/guide/activities/index.html#more-than-one-argument)と
[ペイロードエンベロープ](https://rust.durable-workflow.com/durable_workflow/struct.PayloadEnvelope.html)を参照してください。

</TabItem>
<TabItem value="typescript" label="TypeScript">

```ts title="greet.ts"
import { Client } from '@durable-workflow/sdk/client';
import { defineActivity, defineWorkflow } from '@durable-workflow/sdk/workflow';

const buildGreeting = defineActivity<[orderId: string, customerId: number], string>('orders.build-greeting');

export const greet = defineWorkflow('orders.greet', async (ctx, orderId: string, customerId: number) => {
  return ctx.activity(buildGreeting, orderId, customerId);
});

export async function startGreeting(client: Client): Promise<string> {
  const handle = await client.start(greet, { workflowId: 'greet-1042', taskQueue: 'orders', args: ['1042', 7] });
  return handle.result();
}
```

`Date` などのクラスインスタンスは `CodecError` で拒否されます。日付は ISO 8601 の文字列として
送ってください。[ペイロード](../polyglot/typescript.md#payloads)を参照してください。

</TabItem>
</Tabs>

## ペイロードを小さく保つ {#keep-payloads-small}

小さな値を渡してください。大きなドキュメントを渡す代わりに、データベース、キャッシュ、
オブジェクトストアに書き込み、そのキーやパスを渡します。データを必要とするアクティビティが、
そのキーを使ってデータを読み取ります。

ドキュメント、メディア、エクスポートなど、アプリケーションが本当に大きなバイト列を履歴に
通す必要がある場合は、名前空間で[外部ペイロードストレージ](../features/external-payload-storage.md)を
有効にします。SDK は名前空間のしきい値を超えるペイロードをアップロードし、代わりに検証可能な
参照を履歴に記録するため、ペイロードは
[`payload_size` の構造上の制限](../constraints/structural-limits.md#payload-size)に収まります。

## レコードではなく識別子を渡す {#pass-identifiers-not-records}

データベースのレコードのキーを渡し、レコードはワークフローコードではなく、それを使う
アクティビティの中で読み込みます。ワークフローコードはリプレイされるため、後のリプレイで
再び実行されたクエリが別の行を返すことがあります。アクティビティは試行ごとに一度実行され、
その結果が記録されます。

アクティビティがいくつかのフィールドしか必要としない場合は、それらの値だけを渡します。履歴は
すべての引数と結果を保持し、オペレーターがそれを読めるため、認証情報などのシークレットは
決して渡さないでください。業務上の値を Server から読めないようにするには、
[ペイロード保護](../polyglot/payload-protection.md)を使います。
