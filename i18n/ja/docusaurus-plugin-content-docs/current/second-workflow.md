---
sidebar_position: 3
title: 2 つ目のワークフロー
description: クイックスタートの続きとして、リトライ、外部からの承認、Worker の再起動、安全なコード変更を、Go、PHP、Python、Rust、TypeScript のいずれかで試します。
tags:
  - getting-started
  - Go
  - PHP
  - Python
  - Rust
  - TypeScript
---

import Tabs from '@theme/Tabs';
import TabItem from '@theme/TabItem';

# 2 つ目のワークフロー {#your-second-workflow}

[クイックスタート](./quickstart.md)では、ワークフローを最初から最後まで一度に実行しました。このページでは、ワークフローが本当に役立つ場面を試します。失敗してリトライされる処理、外部から届く判断、途中で止まる Worker、そして、開いている実行が残っているときのコード変更です。

題材は注文です。ワークフローは在庫を確認し、誰かが注文を承認するまで待ってから、出荷します。

## 始める前に {#before-you-begin}

- 先に[クイックスタート](./quickstart.md)を済ませてください。ただし、最後の片付けは行わないでください。このページでも、そのときの Server とプロジェクトのフォルダーを使います。
- [CLI](./polyglot/cli.mdx) をインストールし、Server の場所を設定します。

```bash
curl -fsSL https://durable-workflow.com/install.sh | sh
export DURABLE_WORKFLOW_SERVER_URL=http://localhost:8080
export DURABLE_WORKFLOW_AUTH_TOKEN=dev-token
```

インストーラーがもう 1 つ手順を求めた場合は、先へ進む前に実行してください。

## 1. Worker を動かす {#run-the-worker}

このプログラムは Worker だけです。動き続けて、すべての注文の処理を引き受けます。

<Tabs groupId="sdk-language">
<TabItem value="go" label="Go" default>

次の内容を `main.go` として保存します。

```go title="main.go"
package main

import (
	"context"
	"crypto/rand"
	"errors"
	"fmt"
	"log"
	"os"
	"os/signal"
	"syscall"
	"time"

	dw "go.durable-workflow.com/sdk"
	"go.durable-workflow.com/sdk/worker"
	"go.durable-workflow.com/sdk/workflow"
)

type Order struct {
	OrderID string `json:"order_id"`
}

type Approval struct {
	By string `json:"by"`
}

var (
	ProcessOrder = dw.Workflow[Order, string]("orders.process")
	CheckStock   = dw.Activity[Order, string]("orders.check-stock")
	Ship         = dw.Activity[Order, string]("orders.ship")
	Approve      = dw.Signal[Approval]("approve")
)

var options = workflow.ActivityOptions{
	StartToCloseTimeout: 30 * time.Second,
	RetryPolicy: &workflow.ActivityRetryPolicy{
		MaxAttempts: 5,
		Backoff:     []time.Duration{2 * time.Second},
	},
}

func processOrder(ctx workflow.Context, order Order) (string, error) {
	if _, err := workflow.CallActivityWithOptions(ctx, CheckStock, order, options); err != nil {
		return "", err
	}
	approval, err := workflow.AwaitSignal(ctx, Approve)
	if err != nil {
		return "", err
	}
	parcel, err := workflow.CallActivityWithOptions(ctx, Ship, order, options)
	if err != nil {
		return "", err
	}
	return fmt.Sprintf("%s, approved by %s", parcel, approval.By), nil
}

func checkStock(ctx context.Context, order Order) (string, error) {
	info, _ := worker.ActivityInfoFromContext(ctx)
	fmt.Printf("check stock for %s, attempt %d\n", order.OrderID, info.AttemptNumber)
	if info.AttemptNumber < 3 {
		return "", errors.New("the stock service doesn't answer")
	}
	return "in stock", nil
}

func ship(_ context.Context, order Order) (string, error) {
	fmt.Printf("ship %s\n", order.OrderID)
	return order.OrderID + " shipped", nil
}

func main() {
	var registry worker.Registry
	if err := errors.Join(
		worker.RegisterActivity(&registry, CheckStock, checkStock),
		worker.RegisterActivity(&registry, Ship, ship),
		worker.RegisterWorkflow(&registry, ProcessOrder, processOrder),
		// Tells the Server that this workflow accepts the signal.
		worker.RegisterSignal(&registry, ProcessOrder, Approve,
			func(workflow.Context, Approval) error { return nil }),
	); err != nil {
		log.Fatal(err)
	}

	ctx, stop := signal.NotifyContext(context.Background(), os.Interrupt, syscall.SIGTERM)
	defer stop()
	w := worker.New(&registry, worker.Config{
		Endpoint: "http://localhost:8080", Token: "dev-token",
		TaskQueue: "orders", WorkerID: "orders-" + rand.Text(),
	})
	fmt.Println("The worker is running. Stop it with Ctrl+C.")
	if err := w.Run(ctx); err != nil && ctx.Err() == nil {
		log.Fatal(err)
	}
}
```

実行します。

```bash
go run .
```

</TabItem>
<TabItem value="php" label="PHP">

次の内容を `worker.php` として保存します。

```php title="worker.php"
<?php

declare(strict_types=1);

require __DIR__.'/vendor/autoload.php';

use DurableWorkflow\Attribute\Activity;
use DurableWorkflow\Attribute\Signal;
use DurableWorkflow\Attribute\Workflow;
use DurableWorkflow\Client;
use DurableWorkflow\Worker;
use DurableWorkflow\Worker\ActivityContext;
use DurableWorkflow\Worker\WorkflowContext;

final class ProcessOrder
{
    private const OPTIONS = [
        'start_to_close_timeout' => 30,
        'retry_policy' => ['max_attempts' => 5, 'backoff_seconds' => [2]],
    ];

    /** @param array{order_id: string} $order */
    #[Workflow('orders.process')]
    public function run(WorkflowContext $context, array $order): string
    {
        $context->activity('orders.check-stock', [$order], self::OPTIONS);

        $context->waitCondition(
            static fn (): bool => $context->signals('approve') !== [],
            key: 'order-approved',
        );
        [$approval] = $context->signals('approve')[0];

        $parcel = $context->activity('orders.ship', [$order], self::OPTIONS);

        return "{$parcel}, approved by {$approval['by']}";
    }

    /**
     * Tells the Server that this workflow accepts the signal.
     *
     * @param array{by: string} $approval
     */
    #[Signal('approve')]
    public function approve(array $approval): void
    {
    }
}

final class OrderActivities
{
    /** @param array{order_id: string} $order */
    #[Activity('orders.check-stock')]
    public function checkStock(ActivityContext $context, array $order): string
    {
        echo "check stock for {$order['order_id']}, attempt {$context->attemptNumber}\n";
        if ($context->attemptNumber < 3) {
            throw new RuntimeException("the stock service doesn't answer");
        }

        return 'in stock';
    }

    /** @param array{order_id: string} $order */
    #[Activity('orders.ship')]
    public function ship(ActivityContext $context, array $order): string
    {
        echo "ship {$order['order_id']}\n";

        return "{$order['order_id']} shipped";
    }
}

echo "The worker is running. Stop it with Ctrl+C.\n";
Worker::create(new Client('http://localhost:8080', token: 'dev-token'), 'orders')
    ->register(ProcessOrder::class, OrderActivities::class)
    ->run();
```

実行します。

```bash
php worker.php
```

</TabItem>
<TabItem value="python" label="Python">

次の内容を `worker.py` として保存します。

```python title="worker.py"
import asyncio

from durable_workflow import ActivityRetryPolicy, Client, Worker, activity, workflow

OPTIONS = {
    "start_to_close_timeout": 30,
    "retry_policy": ActivityRetryPolicy(max_attempts=5, backoff_seconds=[2]),
}


@workflow.defn(name="orders.process")
class ProcessOrder:
    def __init__(self) -> None:
        self.approval: dict | None = None

    @workflow.signal("approve")
    def approve(self, approval: dict) -> None:
        self.approval = approval

    def run(self, ctx: workflow.WorkflowContext, order: dict):
        yield ctx.schedule_activity("orders.check-stock", [order], **OPTIONS)
        yield ctx.wait_condition(lambda: self.approval is not None, key="order-approved")
        parcel = yield ctx.schedule_activity("orders.ship", [order], **OPTIONS)
        return f"{parcel}, approved by {self.approval['by']}"


@activity.defn(name="orders.check-stock")
async def check_stock(order: dict) -> str:
    attempt = activity.context().info.attempt_number
    print(f"check stock for {order['order_id']}, attempt {attempt}")
    if attempt < 3:
        raise RuntimeError("the stock service doesn't answer")
    return "in stock"


@activity.defn(name="orders.ship")
async def ship(order: dict) -> str:
    print(f"ship {order['order_id']}")
    return f"{order['order_id']} shipped"


async def main() -> None:
    async with Client("http://localhost:8080", token="dev-token") as client:
        worker = Worker(
            client,
            task_queue="orders",
            workflows=[ProcessOrder],
            activities=[check_stock, ship],
        )
        print("The worker is running. Stop it with Ctrl+C.")
        await worker.run()


asyncio.run(main())
```

先に仮想環境を有効にします：`. .venv/bin/activate`

実行します。

```bash
python worker.py
```

</TabItem>
<TabItem value="rust" label="Rust">

次の内容を `src/main.rs` として保存します。

```rust title="src/main.rs"
use std::time::Duration;

use durable_workflow::{ActivityOptions, ActivityRetryPolicy, Client, Error, Result, Worker, json};

fn options() -> ActivityOptions {
    ActivityOptions::new()
        .start_to_close_timeout(Duration::from_secs(30))
        .retry_policy(ActivityRetryPolicy::new(5).backoff_intervals([Duration::from_secs(2)]))
}

#[tokio::main]
async fn main() -> Result<()> {
    let client = Client::builder("http://localhost:8080")
        .token(Some("dev-token".to_string()))
        .build()?;
    let mut worker = Worker::new(client, "orders");

    worker.register_workflow("orders.process", |ctx, input| async move {
        let order = input[0].clone();
        ctx.activity_with_options("orders.check-stock", options(), json!([order.clone()]))
            .await?;
        let approval = ctx.next_signal("approve").await?;
        let parcel = ctx
            .activity_with_options("orders.ship", options(), json!([order]))
            .await?;
        let by = approval[0]["by"].as_str().unwrap_or_default();
        Ok(json!(format!(
            "{}, approved by {by}",
            parcel.as_str().unwrap_or_default()
        )))
    });
    // Tells the Server that this workflow accepts the signal.
    worker.declare_workflow_signals("orders.process", &["approve"])?;

    worker.register_activity("orders.check-stock", |ctx, input| async move {
        let attempt = ctx.retry_info().attempt_number();
        let order_id = input[0]["order_id"].as_str().unwrap_or_default();
        println!("check stock for {order_id}, attempt {attempt}");
        if attempt < 3 {
            return Err(Error::activity_handler("the stock service doesn't answer"));
        }
        Ok(json!("in stock"))
    });
    worker.register_activity("orders.ship", |_ctx, input| async move {
        let order_id = input[0]["order_id"].as_str().unwrap_or_default();
        println!("ship {order_id}");
        Ok(json!(format!("{order_id} shipped")))
    });

    println!("The worker is running. Stop it with Ctrl+C.");
    worker.run_until(durable_workflow::stop_signal()).await?;
    Ok(())
}
```

実行します。

```bash
cargo run
```

</TabItem>
<TabItem value="typescript" label="TypeScript">

次の内容を `worker.ts` として保存します。

```ts title="worker.ts"
import { implementActivity, Worker } from '@durable-workflow/sdk/worker';
import { defineActivity, defineSignal, defineWorkflow, withActivityOptions } from '@durable-workflow/sdk/workflow';

type Order = { order_id: string };

const options = { startToCloseTimeout: 30, retryPolicy: { maxAttempts: 5, backoffSeconds: [2] } };
const checkStock = defineActivity<[order: Order], string>('orders.check-stock');
const ship = defineActivity<[order: Order], string>('orders.ship');
const approve = defineSignal<[approval: { by: string }]>('approve');

const processOrder = defineWorkflow(
  'orders.process',
  async (ctx, order: Order) => {
    await ctx.activity(withActivityOptions(checkStock, options), order);
    const [approval] = await ctx.waitForSignal(approve);
    const parcel = await ctx.activity(withActivityOptions(ship, options), order);
    return `${parcel}, approved by ${approval.by}`;
  },
  { signals: [approve] },
);

const worker = new Worker({
  endpoint: 'http://localhost:8080',
  token: 'dev-token',
  taskQueue: 'orders',
  workflows: [processOrder],
  activities: [
    implementActivity(checkStock, (ctx, order) => {
      console.log(`check stock for ${order.order_id}, attempt ${ctx.info.attemptNumber}`);
      if (ctx.info.attemptNumber < 3) throw new Error("the stock service doesn't answer");
      return 'in stock';
    }),
    implementActivity(ship, (_ctx, order) => {
      console.log(`ship ${order.order_id}`);
      return `${order.order_id} shipped`;
    }),
  ],
});

const stop = new AbortController();
process.once('SIGINT', () => stop.abort());
console.log('The worker is running. Stop it with Ctrl+C.');
await worker.run({ signal: stop.signal });
```

実行します。

```bash
node worker.ts
```

</TabItem>
</Tabs>

Worker は動かしたままにし、次の手順には 2 つ目のターミナルを使います。上の二つの変数は、そちらでも設定してください。

## 2. 注文を開始する {#start-an-order}

```bash
dw workflow:start --type=orders.process --task-queue=orders \
  --workflow-id=order-1 --input='[{"order_id":"order-1"}]'
```

`--input` はワークフローの引数のリストです。ワークフローと Worker はタスクキューでつながるため、両方で同じ名前を使う必要があります。

Worker の出力から、失敗したアクティビティが繰り返される様子がわかります。

```text
check stock for order-1, attempt 1
check stock for order-1, attempt 2
check stock for order-1, attempt 3
```

このプログラムは、最初の 2 回の試行をわざと失敗させます。そのため、Worker のログにもエラーが 2 つ出ます。コード内のオプションでは、試行を 2 秒間隔で 5 回まで、1 回あたり 30 秒までに設定しています。最後の試行も失敗すると、エラーはワークフローに渡ります。ワークフローがそのエラーを処理しなければ、ワークフローも失敗します。

## 3. 注文が待っている間に Worker を再起動する {#restart-the-worker}

注文は承認を待っています。

```bash
dw workflow:describe order-1
```

Ctrl+C で Worker を停止し、同じコマンドでもう一度起動してください。状態は Server にあるため、注文は消えていません。在庫確認の結果もすでに記録されているので、Worker が在庫を確認し直すこともありません。

アクティビティの実行中に Worker が落ちた場合、そのアクティビティは 30 秒の期限が過ぎると、あらためて Worker に渡されます。これにはリトライポリシーが必要です。ポリシーがなければ、アクティビティは唯一の試行を使い切ったことになります。

## 4. 注文を承認する {#approve-the-order}

```bash
dw workflow:signal order-1 approve --input='[{"by":"Ada"}]'
dw workflow:describe order-1
```

Worker が `ship order-1` と出力します。注文は完了し、その出力は `order-1 shipped, approved by Ada` です。[Waterline](http://localhost:8080/waterline/) では、失敗した 2 回の試行も含めて、すべてのステップを確認できます。

自分のプログラムからは、SDK を使ってシグナルを送ります。[シグナル](./features/signals.md)を参照してください。

## 5. 注文が待っている間にコードを変更する {#change-the-code}

2 つ目の注文を開始し、承認待ちの状態にします。

```bash
dw workflow:start --type=orders.process --task-queue=orders \
  --workflow-id=order-2 --input='[{"order_id":"order-2"}]'
```

新しい注文では、承認の前に 5 秒間待つようにします。Worker は開いている実行を続けるとき、記録済みの結果を使って、コードを最初からもう一度たどります。そのため `order-2` は、以前と同じステップに出会う必要があります。それを引き受けるのが `patched` です。新しい実行では true、すでにこの場所を通り過ぎた実行では false になります。

<Tabs groupId="sdk-language">
<TabItem value="go" label="Go" default>

`workflow.AwaitSignal` の行の上に、次のコードを追加します。

```go
if workflow.Patched(ctx, "pause-before-approval") {
	if err := workflow.Sleep(ctx, 5*time.Second); err != nil {
		return "", err
	}
}
```

</TabItem>
<TabItem value="php" label="PHP">

`$context->waitCondition` の行の上に、次のコードを追加します。

```php
if ($context->patched('pause-before-approval')) {
    $context->sleep(5);
}
```

</TabItem>
<TabItem value="python" label="Python">

`ctx.wait_condition` の行の上に、次のコードを追加します。

```python
if (yield ctx.patched("pause-before-approval")):
    yield ctx.sleep(5)
```

</TabItem>
<TabItem value="rust" label="Rust">

`ctx.next_signal` の行の上に、次のコードを追加します。

```rust
if ctx.patched("pause-before-approval")? {
    ctx.sleep(Duration::from_secs(5)).await?;
}
```

</TabItem>
<TabItem value="typescript" label="TypeScript">

`ctx.waitForSignal` の行の上に、次のコードを追加します。

```js
if (await ctx.patched('pause-before-approval')) {
  await ctx.sleep(5);
}
```

</TabItem>
</Tabs>

Worker を再起動し、`order-2` を承認してから、`order-3` を開始します。

```bash
dw workflow:signal order-2 approve --input='[{"by":"Ada"}]'
dw workflow:start --type=orders.process --task-queue=orders \
  --workflow-id=order-3 --input='[{"order_id":"order-3"}]'
```

`order-2` は待ち時間なしで出荷されます。`order-3` は 5 秒間待ってから、自分の承認を待ちます。

`patched` を忘れると、`order-2` はコードが履歴と合わなくなった場所で止まります。Waterline には「Replay blocked」と、コード内の該当箇所が表示されます。コードを直すか元に戻して、Worker を再起動してください。実行は遅くとも 1 分後に自動的に再開します。すぐに試すには `dw workflow:repair order-2` を実行します。

その間に届いたシグナルは失われません。より大きな変更の規則は[バージョニング](./features/versioning.md)にあります。

## 進まないとき {#when-something-does-not-move}

```bash
dw debug workflow order-2
```

このコマンドは、実行が何を待っているかを表示します。よくある原因も見つけてくれます。Worker が動いていない、Worker が別のタスクキューを使っている、型の名前が違う、といったものです。

## 次のステップ {#next-steps}

- [アクティビティオプション](./defining-workflows/activities.md#options)：すべてのタイムアウトとリトライの設定。
- [障害と復旧](./failures-and-recovery.md)：何かが壊れたときに起きることと、コードでの対処方法。
- [ワークフローの制約](./constraints/workflow-constraints.md)：時計の読み取りなど、ワークフローコードでしてはいけないこと。
- 言語別のガイド：[Go](./polyglot/go.md)、[PHP](./polyglot/php.md)、[Python](./polyglot/python.md)、[Rust](./polyglot/rust.md)、[TypeScript](./polyglot/typescript.md)。
- 終わったら、[片付けのコマンド](./quickstart.md#clean-up)で Server を削除します。
