---
sidebar_position: 2.2
title: キューとワークフローの使い分け
description: Sidekiq、Celery、BullMQ、SQS などのジョブキューが適している場面、キューでは手に負えなくなってきた兆候、永続ワークフローに移すと何が変わるかを説明します。
tags:
  - concepts
  - queues
  - workflows
keywords:
  - バックグラウンドジョブキューとワークフローエンジンの違い
  - Sidekiq Celery BullMQ SQS 代替
  - 複数ステップのバックグラウンドジョブ
  - ジョブキューの部分的な失敗
  - ワークフローのオーケストレーションとコレオグラフィ
---

import Tabs from '@theme/Tabs';
import TabItem from '@theme/TabItem';

# キューとワークフローの使い分け {#queues-vs-workflows}

ジョブキューは、処理を後から別のマシンで実行し、失敗したらやり直します。永続ワークフローは、複数のステップからなるプロセスがどこまで進んだかを覚えておき、クラッシュやデプロイ、長い待機の後でも、そこから続けます。

それぞれのジョブが単独で完結しているなら、**キューのままで十分です**。プロセス全体の行方が重要で、一件ごとの進み具合を記録するコードを自分で書いているなら、**ワークフローの出番です**。

両方を使っているチームも多くあります。うまく動いているキューを置き換える必要はありません。

## キューが適している場面 {#when-a-queue-is-enough}

次の項目がほとんど当てはまるなら、キューを使い続けてください。

- **一つのジョブに一つの作用。** メールを送る、画像をリサイズする、キャッシュを更新する、Webhook を配信する、といった処理です。
- **丸ごとやり直しても問題ない。** ジョブ全体をもう一度実行しても、結果は同じです。
- **結果を待っている処理がない。** ジョブの戻り値に依存する後続のステップがありません。
- **履歴よりも処理量が重要。** ワークフローは各ステップをデータベースに記録するため、1 ステップのコストはメッセージを一つ送るより高くなります。

キューにできるのは、単発のジョブだけではありません。[Sidekiq のバッチ](https://github.com/sidekiq/sidekiq/wiki/Batches)（Sidekiq Pro の機能）は、一連のジョブが終わるとコールバックを実行します。[Celery の canvas](https://docs.celeryq.dev/en/stable/userguide/canvas.html) では chain、group、chord を組み立てられ、[BullMQ の flow](https://docs.bullmq.io/guide/flows/) では親ジョブが子ジョブの完了を待ちます。決まった順番の連鎖や、ファンアウトして最後に一度コールバックするだけのプロセスなら、こうした機能で足りるかもしれません。

## キューでは手に負えなくなってきた兆候 {#tipping-points}

| 気づくこと | 足りないもの | 次に読む |
| --- | --- | --- |
| リトライすると、成功済みのステップまで繰り返される | 完了した各ステップの記録 | [部分的な失敗](#partial-failures) |
| `status` 列と、それを巡回する cron ジョブがある | 自分で動き出すプロセス | [ステータス列と巡回ジョブ](#status-and-cron) |
| 何日もスリープやポーリング、再エンキューを続けるジョブがある | Worker を占有しない待機 | [長い待機と承認](#long-waits) |
| 関数が時間切れになる | 1 回の呼び出しに縛られない処理 | [サーバーレスの時間制限](#serverless-timeouts) |
| 注文が止まっている理由を誰も説明できない | プロセス全体を把握できる一つの場所 | [コレオグラフィとオーケストレーション](#choreography-vs-orchestration) |

### 部分的な失敗 {#partial-failures}

カードに課金し、在庫を確保し、配送を手配するジョブがあるとします。在庫サービスが落ちていてジョブが失敗し、キューが最初からやり直します。すると、課金がもう一度実行されます。

キューのドキュメントも、この点を率直に説明しています。[Sidekiq](https://github.com/sidekiq/sidekiq/wiki/Best-Practices) はジョブを少なくとも一度実行するとし、ジョブを冪等にするよう求めています。[BullMQ](https://docs.bullmq.io/patterns/idempotent-jobs) は、ジョブをできるだけアトミックで単純にすることを勧めています。[Amazon SQS の標準キュー](https://docs.aws.amazon.com/AWSSimpleQueueService/latest/SQSDeveloperGuide/standard-queues-at-least-once-delivery.html)は、同じメッセージを複数回配信することがあります。

そこで、ジョブを分割するか、ステップ番号を保存して済んだ分を飛ばすことになります。BullMQ は後者の方法を [process step jobs](https://docs.bullmq.io/patterns/process-step-jobs) として紹介しています。ジョブが現在のステップを自分のデータに保存し、その値で処理を分岐させる方法です。2、3 ステップならこれでうまくいきます。それを超えると、小さなワークフローエンジンを自分で保守しているのと変わりません。

ワークフローなら、完了したステップは自動的に保存されます。リトライで繰り返されるのは失敗したステップだけで、回数は設定した上限までです。

### ステータス列と巡回ジョブ {#status-and-cron}

`orders` テーブルに `status` 列を追加します。続いて `status_changed_at`、`attempts`、`locked_by` も増えます。cron ジョブが、`pending` のまま長く残っている行を探します。その cron ジョブが見落とした行を、二つ目の cron ジョブが探します。

こうなると、プロセスの実体はクエリとクエリの隙間にあり、ルールが増えるたびに隙間も増えます。ワークフローでは、待機も期限も、それが関わるステップのすぐ隣にコードとして書けます。[ステータス列と cron ジョブを置き換える](./workflow-patterns.md#status-column-and-cron)を参照してください。

### 長い待機と承認 {#long-waits}

「返信がなければ 3 日後にリマインドする」という処理は、キューには難題です。それまでのあいだ、メッセージをどこかに置いておかなければならないからです。

- [Celery のドキュメント](https://docs.celeryq.dev/en/stable/userguide/calling.html#eta-and-countdown)は、遠い将来の実行に `eta` や `countdown` を使うことを推奨していません。Worker がそのタスクをすぐに取得し、メモリに抱え続けるためです。
- [SQS のメッセージタイマー](https://docs.aws.amazon.com/AWSSimpleQueueService/latest/SQSDeveloperGuide/sqs-message-timers.html)で遅らせられるのは分単位で、日単位ではありません。それより長いスケジュールには、AWS は EventBridge Scheduler を案内しています。
- [Sidekiq](https://github.com/sidekiq/sidekiq/wiki/Scheduled-Jobs) と [BullMQ](https://docs.bullmq.io/guide/jobs/delayed) ではジョブの実行を後の時刻に予約できますが、「返信がなければ」の部分は自分で書く必要があります。

ワークフローは、[永続タイマー](./features/timers.md)や[シグナル](./features/signals.md)を待つことも、その[どちらか早いほう](./features/condition-waits.md#wait-with-a-time-limit)を待つこともできます。待機は Server が保持するので、Worker は占有されません。[期限付きの承認](./workflow-patterns.md#approval-with-deadline)を参照してください。

### サーバーレスの時間制限 {#serverless-timeouts}

サーバーレス関数には、実行時間の上限があります。[AWS Lambda](https://docs.aws.amazon.com/lambda/latest/dg/configuration-timeout.html) ではタイムアウトを自分で設定しますが、決められた上限は超えられません。それより長くかかる処理は細かく分割し、分割した処理どうしがつながるようにする必要があります。

ワークフローを使えば、関数はプロセスを開始してすぐに戻るだけで済みます。[関数の時間内に終わらない処理を引き渡す](./workflow-patterns.md#serverless-timeout)を参照してください。すべてを AWS の中で完結させたい場合は、Lambda durable functions と Step Functions も検討してください。どちらも[比較ガイド](./comparing-workflow-engines.md#cloud-state-machines)で取り上げています。

### コレオグラフィとオーケストレーション {#choreography-vs-orchestration}

**コレオグラフィ**では、各サービスがイベントに反応し、自分のイベントを発行します。請求サービスは `order.placed` を受け取って `payment.captured` を発行し、倉庫サービスはそれを受け取って `stock.reserved` を発行します。サービスは互いに独立したままです。実際に独立しているなら、これはよい方法です。分析、検索インデックスの作成、通知は、どれも注文に反応できますが、注文側がそれを気にする必要はありません。

難しくなるのは、ステップが互いに依存している場合です。プロセスは購読関係の総和としてしか存在しないため、「支払いの後に何が起きるのか」「この注文はなぜ止まったのか」を知るには、複数のコードベースを読むことになります。

**オーケストレーション**では、一つのワークフローが各ステップを呼び出し、次に何をするかを決めます。ステップの順序は一つの関数にまとまり、実行ごとに一つの履歴が残ります。その代わり、ワークフローは自分が呼び出すすべてのステップを知っていることになります。

両方を組み合わせることもできます。整合性が必要なステップはオーケストレーションし、それ以外に向けてはイベントを発行します。

## 違いを確かめる {#example}

この注文には、課金、在庫確保、発送の三つのステップがあります。最初は倉庫が「オフライン」なので、`orders.reserve` が一度失敗します。一つのキュージョブにまとめていたら、リトライで顧客にもう一度課金してしまうところです。ここでは、在庫確保だけがリトライされます。

[クイックスタート](./quickstart.md#start-the-local-server)の手順でローカルの Server を起動し、SDK をインストールしてから、次のいずれかを実行してください。どの例も、ワークフロー、そのアクティビティ、Worker、クライアントを一つのプログラムにまとめています。PHP だけは二つのプログラムに分かれています。

<Tabs groupId="sdk-language">
<TabItem value="go" label="Go" default>

```go
package main

import (
	"context"
	"crypto/rand"
	"errors"
	"fmt"
	"log"
	"sync/atomic"
	"time"

	dw "go.durable-workflow.com/sdk"
	"go.durable-workflow.com/sdk/client"
	"go.durable-workflow.com/sdk/worker"
	"go.durable-workflow.com/sdk/workflow"
)

type Order struct {
	ID string `json:"id"`
}

var (
	FulfillOrder = dw.Workflow[Order, string]("orders.fulfill")
	Charge       = dw.Activity[Order, string]("orders.charge")
	Reserve      = dw.Activity[Order, string]("orders.reserve")
	Ship         = dw.Activity[Order, string]("orders.ship")

	charges, reservations, shipments atomic.Int32
)

func fulfillOrder(ctx workflow.Context, order Order) (string, error) {
	retry := workflow.ActivityOptions{RetryPolicy: &workflow.ActivityRetryPolicy{
		MaxAttempts: 5, Backoff: []time.Duration{time.Second},
	}}
	if _, err := workflow.CallActivityWithOptions(ctx, Charge, order, retry); err != nil {
		return "", err
	}
	if _, err := workflow.CallActivityWithOptions(ctx, Reserve, order, retry); err != nil {
		return "", err
	}
	return workflow.CallActivityWithOptions(ctx, Ship, order, retry)
}

func charge(_ context.Context, order Order) (string, error) {
	charges.Add(1)
	return "payment-" + order.ID, nil
}

func reserve(_ context.Context, order Order) (string, error) {
	if reservations.Add(1) == 1 {
		return "", errors.New("the warehouse is offline")
	}
	return "stock-" + order.ID, nil
}

func ship(_ context.Context, order Order) (string, error) {
	shipments.Add(1)
	return "parcel-" + order.ID, nil
}

func main() {
	ctx, cancel := context.WithTimeout(context.Background(), time.Minute)
	defer cancel()
	const endpoint, token, queue = "http://localhost:8080", "dev-token", "orders-go"

	var registry worker.Registry
	if err := errors.Join(
		worker.RegisterWorkflow(&registry, FulfillOrder, fulfillOrder),
		worker.RegisterActivity(&registry, Charge, charge),
		worker.RegisterActivity(&registry, Reserve, reserve),
		worker.RegisterActivity(&registry, Ship, ship),
	); err != nil {
		log.Fatal(err)
	}
	w := worker.New(&registry, worker.Config{
		Endpoint: endpoint, Token: token, TaskQueue: queue, WorkerID: "orders-" + rand.Text(),
	})
	go func() {
		if err := w.Run(ctx); err != nil && ctx.Err() == nil {
			log.Print(err)
		}
	}()
	defer w.Stop(context.Background())

	sdk, err := client.New(client.Config{Endpoint: endpoint, Token: token})
	if err != nil {
		log.Fatal(err)
	}
	handle, err := client.Start(ctx, sdk, FulfillOrder, client.StartOptions{
		WorkflowID: "order-" + rand.Text()[:8], TaskQueue: queue,
	}, Order{ID: "1042"})
	if err != nil {
		log.Fatal(err)
	}
	result, err := handle.Result(ctx)
	if err != nil {
		log.Fatal(err)
	}
	fmt.Printf("%s: charged %d, reserved %d, shipped %d\n",
		result, charges.Load(), reservations.Load(), shipments.Load())
}
```

</TabItem>
<TabItem value="php" label="PHP">

Worker とクライアントは別々のプログラムです。Worker を `worker.php` として保存します。

```php
<?php

declare(strict_types=1);

require __DIR__.'/vendor/autoload.php';

use DurableWorkflow\Client;
use DurableWorkflow\Worker;
use DurableWorkflow\Worker\ActivityContext;
use DurableWorkflow\Worker\WorkflowContext;

$client = new Client('http://localhost:8080', token: 'dev-token');
$worker = new Worker($client, 'orders-php');

$worker->registerWorkflow(
    'orders.fulfill',
    static function (WorkflowContext $context, string $orderId): string {
        $retry = ['retry_policy' => ['max_attempts' => 5, 'backoff_seconds' => [1]]];
        $context->activity('orders.charge', [$orderId], $retry);
        $context->activity('orders.reserve', [$orderId], $retry);

        return $context->activity('orders.ship', [$orderId], $retry);
    },
);

$worker->registerActivity('orders.charge', static function (ActivityContext $context, string $orderId): string {
    echo "charge {$orderId}\n";

    return "payment-{$orderId}";
});

$reservations = 0;
$worker->registerActivity('orders.reserve', static function (ActivityContext $context, string $orderId) use (&$reservations): string {
    echo "reserve {$orderId}\n";
    if (++$reservations === 1) {
        throw new RuntimeException('the warehouse is offline');
    }

    return "stock-{$orderId}";
});

$worker->registerActivity('orders.ship', static function (ActivityContext $context, string $orderId): string {
    echo "ship {$orderId}\n";

    return "parcel-{$orderId}";
});

$worker->run();
```

クライアントを `start.php` として保存し、`php worker.php` の実行中に実行します。

```php
<?php

declare(strict_types=1);

require __DIR__.'/vendor/autoload.php';

use DurableWorkflow\Client;

$client = new Client('http://localhost:8080', token: 'dev-token');
$handle = $client->startWorkflow(
    workflowType: 'orders.fulfill',
    workflowId: 'order-'.bin2hex(random_bytes(4)),
    taskQueue: 'orders-php',
    input: ['1042'],
);

echo $handle->result(timeoutSeconds: 60)."\n";
```

Worker は `charge` を 1 回、`reserve` を 2 回、`ship` を 1 回出力します。

</TabItem>
<TabItem value="python" label="Python">

```python
import asyncio
import uuid
from collections import Counter

from durable_workflow import ActivityRetryPolicy, Client, Worker, activity, workflow

calls = Counter()


@activity.defn(name="orders.charge")
async def charge(order_id: str) -> str:
    calls["charged"] += 1
    return f"payment-{order_id}"


@activity.defn(name="orders.reserve")
async def reserve(order_id: str) -> str:
    calls["reserved"] += 1
    if calls["reserved"] == 1:
        raise RuntimeError("the warehouse is offline")
    return f"stock-{order_id}"


@activity.defn(name="orders.ship")
async def ship(order_id: str) -> str:
    calls["shipped"] += 1
    return f"parcel-{order_id}"


@workflow.defn(name="orders.fulfill")
class FulfillOrder:
    def run(self, ctx, order_id):
        retry = ActivityRetryPolicy(max_attempts=5, backoff_seconds=[1])
        yield ctx.schedule_activity("orders.charge", [order_id], retry_policy=retry)
        yield ctx.schedule_activity("orders.reserve", [order_id], retry_policy=retry)
        return (yield ctx.schedule_activity("orders.ship", [order_id], retry_policy=retry))


async def main():
    workflow_id = f"order-{uuid.uuid4().hex[:8]}"
    async with Client("http://localhost:8080", token="dev-token") as client:
        handle = await client.start_workflow(
            workflow_type="orders.fulfill",
            task_queue="orders-python",
            workflow_id=workflow_id,
            input=["1042"],
        )
        worker = Worker(
            client,
            task_queue="orders-python",
            workflows=[FulfillOrder],
            activities=[charge, reserve, ship],
        )
        await worker.run_until(workflow_id=workflow_id, timeout=60.0)
        print(await handle.result(timeout=10.0), dict(calls))


asyncio.run(main())
```

</TabItem>
<TabItem value="rust" label="Rust">

```rust
use std::sync::atomic::{AtomicU32, Ordering::SeqCst};
use std::time::{Duration, SystemTime, UNIX_EPOCH};

use durable_workflow::{
    json, ActivityError, ActivityOptions, ActivityRetryPolicy, Client, Result, Worker,
    WorkflowResultOptions,
};

static CHARGES: AtomicU32 = AtomicU32::new(0);
static RESERVATIONS: AtomicU32 = AtomicU32::new(0);
static SHIPMENTS: AtomicU32 = AtomicU32::new(0);

#[tokio::main]
async fn main() -> Result<()> {
    let client = Client::builder("http://localhost:8080")
        .token(Some("dev-token".to_string()))
        .build()?;
    let mut worker = Worker::new(client.clone(), "orders-rust");

    worker.register_workflow("orders.fulfill", |ctx, order| async move {
        let retry = ActivityOptions::new().retry_policy(
            ActivityRetryPolicy::new(5).backoff_intervals([Duration::from_secs(1)]),
        );
        ctx.activity_with_options("orders.charge", retry.clone(), order.clone()).await?;
        ctx.activity_with_options("orders.reserve", retry.clone(), order.clone()).await?;
        ctx.activity_with_options("orders.ship", retry, order).await
    });
    worker.register_activity("orders.charge", |_ctx, _order| async move {
        CHARGES.fetch_add(1, SeqCst);
        Ok(json!("payment-1042"))
    });
    worker.register_activity("orders.reserve", |_ctx, _order| async move {
        if RESERVATIONS.fetch_add(1, SeqCst) == 0 {
            return Err(ActivityError::new("Offline", "the warehouse is offline").into());
        }
        Ok(json!("stock-1042"))
    });
    worker.register_activity("orders.ship", |_ctx, _order| async move {
        SHIPMENTS.fetch_add(1, SeqCst);
        Ok(json!("parcel-1042"))
    });
    worker.register().await?;

    let suffix = SystemTime::now().duration_since(UNIX_EPOCH).unwrap_or_default().as_millis();
    let handle = client
        .start_workflow("orders.fulfill", "orders-rust", &format!("order-{suffix}"), json!(["1042"]))
        .await?;
    let watcher = handle.clone();
    worker
        .run_until(async move {
            while !watcher.describe().await.is_ok_and(|run| run.is_terminal()) {
                tokio::time::sleep(Duration::from_millis(500)).await;
            }
        })
        .await?;

    println!(
        "{}: charged {}, reserved {}, shipped {}",
        handle.result(WorkflowResultOptions::default()).await?,
        CHARGES.load(SeqCst),
        RESERVATIONS.load(SeqCst),
        SHIPMENTS.load(SeqCst),
    );
    Ok(())
}
```

</TabItem>
<TabItem value="typescript" label="TypeScript">

```ts title="fulfill-order.ts"
import { Client } from '@durable-workflow/sdk/client';
import { implementActivity, Worker } from '@durable-workflow/sdk/worker';
import { defineActivity, defineWorkflow } from '@durable-workflow/sdk/workflow';

const retry = { retryPolicy: { maxAttempts: 5, backoffSeconds: [1] } };
const charge = defineActivity<[orderId: string], string>('orders.charge', retry);
const reserve = defineActivity<[orderId: string], string>('orders.reserve', retry);
const ship = defineActivity<[orderId: string], string>('orders.ship', retry);

const fulfillOrder = defineWorkflow('orders.fulfill', async (ctx, orderId: string) => {
  await ctx.activity(charge, orderId);
  await ctx.activity(reserve, orderId);
  return ctx.activity(ship, orderId);
});

const calls = { charged: 0, reserved: 0, shipped: 0 };
const connection = { endpoint: 'http://localhost:8080', token: 'dev-token' };
const taskQueue = 'orders-typescript';

const worker = new Worker({
  ...connection,
  taskQueue,
  workflows: [fulfillOrder],
  activities: [
    implementActivity(charge, (_ctx, orderId) => {
      calls.charged += 1;
      return `payment-${orderId}`;
    }),
    implementActivity(reserve, (_ctx, orderId) => {
      calls.reserved += 1;
      if (calls.reserved === 1) throw new Error('the warehouse is offline');
      return `stock-${orderId}`;
    }),
    implementActivity(ship, (_ctx, orderId) => {
      calls.shipped += 1;
      return `parcel-${orderId}`;
    }),
  ],
});
const stop = new AbortController();
const running = worker.run({ signal: stop.signal });

try {
  const handle = await new Client(connection).start(fulfillOrder, {
    workflowId: `order-${crypto.randomUUID().slice(0, 8)}`,
    taskQueue,
    args: ['1042'],
  });
  console.log(await handle.result({ timeoutMs: 60_000 }), calls);
} finally {
  stop.abort();
  await running;
}
```

</TabItem>
</Tabs>

**期待する結果：** `parcel-1042` が出力され、課金は 1 回、在庫確保の試行は 2 回、発送は 1 回です。課金が繰り返されないのは、その結果を Server がすでに記録しているからです。

プログラムを途中で止めると、その注文は Server 上で未完了のまま残ります。次に実行したときの Worker がその注文も最後まで処理するため、回数は両方を合わせたものになります。

## ワークフローでは解決しないこと {#what-stays-your-job}

- **アクティビティは、やはり冪等にする必要があります。** Worker がカードに課金し、報告する前に落ちると、上のリトライポリシーによって、その課金は別の Worker に渡されます。[ポリシーがなければ](./defining-workflows/activities.md#options)、カードには課金されているのに、アクティビティは失敗します。[アクティビティの実行 ID](./constraints/execution-guarantees.md#default-idempotency-surfaces) を冪等キーとして決済プロバイダーに渡してください。
- **ワークフローコードは決定的でなければなりません。** SDK はコードをリプレイして状態を再構築します。そのため、現在時刻の取得、乱数、ネットワーク呼び出しはアクティビティに書きます。[ワークフローの制約](./constraints/workflow-constraints.md)を参照してください。
- **運用するサービスが一つ増えます。** [Server](./polyglot/server.md) とそのデータベースには、デプロイ、バックアップ、アップグレードが必要です。
- **コードの変更には注意が必要です。** すでに進行中の実行は、新しいコードに対してリプレイされます。[バージョニング](./features/versioning.md)を参照してください。

## プロセスを一つずつ移す {#move-one-process}

1. **いちばん困っているプロセスを選びます。** ステータス列と巡回ジョブがあり、障害対応の手順書まで用意されているものが候補です。1 ステップで終わるジョブはキューに残します。
2. **各ステップをアクティビティにします。** ジョブの中身は、たいていそのまま移せます。
3. **ステップの順序をワークフローとして書きます。** 各実行には、`order-1042` のように自分のデータに基づく ID を付けます。そうすれば、進行中のプロセスをもう一度開始しようとしても、重複せずに[拒否または再利用](./defining-workflows/starting-workflows.md#instance-ids-and-run-ids)されます。
4. **新しい処理だけをワークフローに送ります。** ワークフローは、Web アプリからでも既存のキュージョブからでも開始できます。古いジョブは、今の場所で最後まで処理させます。
5. **巡回ジョブを削除します。** 古い行がすべて片付いてからにしてください。

## 次のステップ {#next-steps}

- [ワークフローのパターン](./workflow-patterns.md)：承認、エージェントのループ、ステータステーブル、Saga、サーバーレスからの引き渡し。
- [ワークフローエンジンの比較](./comparing-workflow-engines.md)：Durable Workflow が向いている場面と、ほかを選ぶべき場面。
- [クイックスタート](./quickstart.md)：最初のワークフローを実行します。
