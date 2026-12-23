---
sidebar_position: 1
title: ワークフロー
description: Go、PHP、Python、Rust、TypeScript の SDK でワークフロー型を定義し、Worker に登録して、Durable Workflow Server でリプレイしても安全なコードに保ちます。
tags:
  - authoring
  - workflows
  - determinism
keywords:
  - 永続ワークフローの定義
  - ワークフロー型名
  - 決定的なワークフローコード
---

import Tabs from '@theme/Tabs';
import TabItem from '@theme/TabItem';

# ワークフロー {#workflows}

ワークフローは永続的なオーケストレーションコードです。Go、PHP、Python、Rust、
TypeScript のいずれかの SDK で記述し、自分の Worker で実行します。セルフホストの
Server がワークフローコードを実行することはありません。Server は各実行の履歴を保存し、
その実行のタスクキューをポーリングする Worker にワークフロータスクを渡し、Worker が
返したコマンドを記録します。

## Server が記録するもの {#what-the-server-records}

- **型名。** すべてのワークフローは、`orders.process` のような 1〜255 バイトの文字列の
  型名で登録され、開始されます。履歴に保存されるのはこの名前であり、クラス、関数、
  モジュールのパスは保存されません。そのため、ある SDK で書いたワークフローを、
  同じ名前を使って他のどの SDK からでも開始したり、子として呼び出したりできます。
- **実行の履歴。** ワークフローを開始すると、型、タスクキュー、エンコードされた入力を
  含む `WorkflowStarted` イベントが記録され、最初のワークフロータスクが作成されます。
  Worker がワークフロータスクを完了するたびに、アクティビティのスケジュールやタイマーの
  開始など、Worker が返したコマンドが型付きの履歴イベントとして追加されます。
- **ワークフローコードではなく、ワークフロータスク。** ワークフロータスクは実行の履歴を
  運びます。Worker はその履歴に対してワークフロー関数を次の永続呼び出しまでリプレイし、
  新しいコマンドを返します。アクティビティが終了したりタイマーが発火したりすると、
  Server は次のワークフロータスクを作成し、その型を登録しているキュー上のどの Worker でも
  それを受け取れます。

Server は、ルールに反するワークフロータスクの完了を拒否します。たとえば、大きすぎる
完了や、[構造上の制限](../constraints/structural-limits.md)を超える完了です。拒否された
完了は何も記録しません。

## ワークフローを定義して登録する {#define-and-register}

各例では、`orders.charge` アクティビティを呼び出す `orders.process` ワークフローを定義し、
両方を `orders` タスクキューをポーリングする Worker に登録します。Worker は
[共通の環境変数](../polyglot/sdk-environment.md)を使って Server に接続します。

<Tabs groupId="sdk-language">
<TabItem value="go" label="Go" default>

Go のワークフローは、`workflow.Context` と一つの入力構造体を受け取る関数です。
型付き参照が、ワイヤー上の名前と Go の型を結び付けます。

```go
package orders

import (
	"context"
	"os"

	dw "go.durable-workflow.com/sdk"
	"go.durable-workflow.com/sdk/worker"
	"go.durable-workflow.com/sdk/workflow"
)

type Order struct {
	ID     string
	Amount int64
}

var (
	ProcessOrder = dw.Workflow[Order, string]("orders.process")
	Charge       = dw.Activity[Order, string]("orders.charge")
)

func processOrder(ctx workflow.Context, order Order) (string, error) {
	return workflow.CallActivity(ctx, Charge, order)
}

func charge(_ context.Context, order Order) (string, error) {
	return "receipt-" + order.ID, nil
}

func Run(ctx context.Context) error {
	var registry worker.Registry
	if err := worker.RegisterWorkflow(&registry, ProcessOrder, processOrder); err != nil {
		return err
	}
	if err := worker.RegisterActivity(&registry, Charge, charge); err != nil {
		return err
	}
	w := worker.New(&registry, worker.Config{
		Endpoint:  os.Getenv("DURABLE_WORKFLOW_SERVER_URL"),
		Token:     os.Getenv("DURABLE_WORKFLOW_AUTH_TOKEN"),
		TaskQueue: "orders",
	})
	return w.Run(ctx)
}
```

Go ドキュメントの[ワークフロー](https://go.durable-workflow.com/sdk/workflow/)を参照してください。

</TabItem>
<TabItem value="php" label="PHP">

PHP のワークフローは、`#[Workflow]` を付けたメソッドです。最初のパラメーターは
`WorkflowContext` で、残りのパラメーターがワークフローの引数を順に受け取ります。

```php
<?php

use DurableWorkflow\Attribute\Activity;
use DurableWorkflow\Attribute\Workflow;
use DurableWorkflow\Client;
use DurableWorkflow\Worker;
use DurableWorkflow\Worker\ActivityContext;
use DurableWorkflow\Worker\WorkflowContext;

final class OrderWorkflow
{
    #[Workflow('orders.process')]
    public function run(WorkflowContext $context, string $orderId, int $amount): string
    {
        return $context->activity('orders.charge', [$orderId, $amount]);
    }
}

final class OrderActivities
{
    #[Activity('orders.charge')]
    public function charge(ActivityContext $context, string $orderId, int $amount): string
    {
        return "receipt-{$orderId}";
    }
}

$client = new Client(
    baseUri: getenv('DURABLE_WORKFLOW_SERVER_URL'),
    token: getenv('DURABLE_WORKFLOW_AUTH_TOKEN'),
);

Worker::create($client, 'orders')
    ->register(OrderWorkflow::class, OrderActivities::class)
    ->run();
```

`Worker::registerWorkflow()` と `registerActivity()` を使うと、代わりに callable を
型名で登録できます。PHP ドキュメントの
[Laravel](https://php.durable-workflow.com/frameworks/laravel/#choose-an-explicit-list-of-classes) と [Symfony](https://php.durable-workflow.com/frameworks/symfony/) のページを参照してください。

</TabItem>
<TabItem value="python" label="Python">

Python のワークフローは、`@workflow.defn` でデコレートしたクラスです。その `run`
メソッドはジェネレーターで、永続コマンドを一つずつ yield し、そのコマンドの結果を
受け取ります。

```python
import asyncio
import os

from durable_workflow import Client, Worker, activity, workflow


@workflow.defn(name="orders.process")
class OrderWorkflow:
    def run(self, ctx, order_id, amount):
        return (yield ctx.schedule_activity("orders.charge", [order_id, amount]))


@activity.defn(name="orders.charge")
async def charge(order_id: str, amount: int) -> str:
    return f"receipt-{order_id}"


async def main():
    async with Client(
        os.environ["DURABLE_WORKFLOW_SERVER_URL"],
        token=os.environ["DURABLE_WORKFLOW_AUTH_TOKEN"],
    ) as client:
        worker = Worker(
            client,
            task_queue="orders",
            workflows=[OrderWorkflow],
            activities=[charge],
        )
        await worker.run()


asyncio.run(main())
```

`async def run` はサポートされていません。Python SDK ドキュメントの
[ワークフローの定義](https://python.durable-workflow.com/guides/workflows/)を参照してください。

</TabItem>
<TabItem value="rust" label="Rust">

Rust のワークフローは、型名で登録する async クロージャーです。`WorkflowContext` と、
JSON 配列としてのワークフローの引数を受け取ります。

```rust
use durable_workflow::{json, Client, Worker};

#[tokio::main]
async fn main() -> Result<(), Box<dyn std::error::Error>> {
    let client = Client::builder(std::env::var("DURABLE_WORKFLOW_SERVER_URL")?)
        .token(std::env::var("DURABLE_WORKFLOW_AUTH_TOKEN").ok())
        .build()?;
    let mut worker = Worker::new(client, "orders");

    worker.register_workflow("orders.process", |ctx, input| async move {
        ctx.activity("orders.charge", input).await
    });
    worker.register_activity("orders.charge", |_ctx, arguments| async move {
        let order_id = arguments.get(0).and_then(|value| value.as_str()).unwrap_or_default();
        Ok(json!(format!("receipt-{order_id}")))
    });

    worker.run().await?;
    Ok(())
}
```

`Worker::register_typed_workflow` と `register_typed_activity_args` は、引数を Rust の型に
デコードします。[Rust ドキュメント](https://rust.durable-workflow.com/durable_workflow/guide/activities/index.html#more-than-one-argument)を参照してください。

</TabItem>
<TabItem value="typescript" label="TypeScript">

TypeScript のワークフローは、`WorkflowContext` とワークフローの引数を受け取る `async`
関数です。`defineWorkflow` がそれにワイヤー上の名前を付けます。

```ts title="workflows.ts"
import { defineActivity, defineWorkflow } from '@durable-workflow/sdk/workflow';

export const charge = defineActivity<[orderId: string, amount: number], string>('orders.charge');

export const processOrder = defineWorkflow('orders.process', async (ctx, orderId: string, amount: number) => {
  return ctx.activity(charge, orderId, amount);
});
```

```ts title="worker.ts"
import { implementActivity, Worker } from '@durable-workflow/sdk/worker';
import { charge, processOrder } from './workflows.ts';

const worker = new Worker({
  endpoint: process.env.DURABLE_WORKFLOW_SERVER_URL ?? 'http://localhost:8080',
  token: process.env.DURABLE_WORKFLOW_AUTH_TOKEN,
  taskQueue: 'orders',
  workflows: [processOrder],
  activities: [implementActivity(charge, (_ctx, orderId, _amount) => `receipt-${orderId}`)],
});

await worker.run();
```

TypeScript SDK ガイドの[ワークフローとアクティビティを定義する](../polyglot/typescript.md#define)を
参照してください。

</TabItem>
</Tabs>

Worker は起動時に、自分が扱う型名を登録します。実行は、その型を登録している Worker が
タスクキューをポーリングするまで、そのキューで待機します。

## ワークフローコードをリプレイしても安全に保つ {#replay-safe}

Worker はワークフロータスクのたびにワークフローを履歴の先頭からリプレイし、次のタスクは
どの Worker でも受け取れます。そのため、ワークフローコードは同じ履歴を見るたびに、同じ
永続呼び出しを同じ順序で行う必要があります。

- 外部システムの呼び出しは、ワークフローからではなく[アクティビティ](./activities.md)から
  行います。
- 待機には、言語の sleep ではなく、SDK の永続タイマーと条件待機を使います。
- 時刻、ランダムな値、ID は、SDK のリプレイ安全なヘルパーか
  [副作用](../features/side-effects.md)を通して読み取ります。

[ワークフローの制約](../constraints/workflow-constraints.md)には SDK ごとのルールと
ヘルパーがまとめられており、[仕組み](../how-it-works.md)では実行の開始から終了までを
説明しています。

組み込みの Laravel ライブラリでワークフローを実行している場合は、
[Laravel パッケージからの移行](/docs/laravel-adoption/)を参照してください。
