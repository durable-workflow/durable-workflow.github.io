---
sidebar_position: 10
description: Durable Workflow Server、タスクキュー、Worker がどのようにワークフローを実行し、その履歴を記録してリプレイするかを、開始から完了まで説明します。
---

import Tabs from '@theme/Tabs';
import TabItem from '@theme/TabItem';
import ThemedImage from '@site/src/components/ThemedImage';

# 仕組み {#how-it-works}

Durable Workflow Server は、すべてのワークフローの履歴を保存し、タスクキューを通じて Worker に
作業を渡します。Worker は、Go、PHP、Python、Rust、TypeScript の SDK で書かれた、あなたの
プロセスです。Worker は HTTP で Server をポーリングし、ワークフローとアクティビティのコードを
実行し、その結果を報告します。Server があなたのコードを実行することはなく、Worker が Server の
データベースに書き込むこともありません。

## Server {#the-server}

Server は、すべてのワークフローの永続的な状態を所有します。

- **履歴。** 各実行には、`WorkflowStarted`、`ActivityScheduled`、`ActivityCompleted`、
  `TimerFired`、`SignalReceived`、`WorkflowCompleted` といった型付きイベントの、順序付きで
  追記のみのリストがあります。Server はこれを SQLite、PostgreSQL、MySQL のデータベースに
  保存します。
- **タスク。** ワークフロータスクは、実行が次に何をするかを決めるよう Worker に依頼します。
  アクティビティタスクは、アクティビティの試行を一つ実行するよう Worker に依頼します。各タスクは
  一つのタスクキューに属し、Server はそれを一度に一つの Worker にリースします。
- **タイマーと期限。** Server は永続タイマーを自ら発火させ、アクティビティ、ラン、実行の
  タイムアウトを自ら強制するため、Worker が一つも動いていなくてもそれらは守られます。
- **検証。** Server は、すべての開始、シグナル、更新、ワークフロータスクの完了を記録する前に
  確認し、[構造上の制限](./constraints/structural-limits.md)に反する作業を拒否します。

## Worker とタスクキュー {#workers-and-task-queues}

Worker は、自分が実行できるワークフローとアクティビティの型を登録し、一つのタスクキューを
ロングポーリングします。タスクの準備ができると、Server はそれをポーリングしている Worker の
一つにリースします。

- **ワークフロータスク**の場合、Worker は実行の履歴を受け取り、それに対してワークフロー関数を
  実行し、`schedule_activity`、`start_timer`、`complete_workflow` などのコマンドのリストで
  タスクを完了します。Server はそのコマンドを一つのトランザクションで履歴イベントとして記録し、
  必要なタスクを作成します。
- **アクティビティタスク**の場合、Worker はアクティビティを実行し、その結果または失敗でタスクを
  完了します。Server は結果を記録し、ワークフローが続行できるようにワークフロータスクを作成します。

Worker は長いタスクの間ハートビートを送ります。ワークフロータスクのリースが期限切れになると、Server は
そのタスクを別の Worker に提供します。アクティビティのリースが期限切れになると、試行を 1 回使ったことに
なり、Server は[リトライポリシー](./polyglot/activity-options.md#default-attempts)が許す場合にだけ次の
試行をスケジュールします。ワイヤー上の契約については
[Worker プロトコル](./polyglot/worker-protocol.md)を参照してください。

## リプレイ {#replay}

ワークフローは長時間実行されるプロセスではありません。タスクとタスクの間、どの Worker も
ワークフローをメモリに保持していません。各ワークフロータスクは、実行を履歴からリプレイします。
SDK はワークフロー関数を先頭から実行し、履歴がすでに答えている永続呼び出しは、記録済みの結果を
すぐに返します。履歴がまだ答えていない呼び出しに関数が到達すると、SDK はそれを新しいコマンドとして
Server に送り、ワークフロータスクは終了します。

リプレイがあるからこそ、ワークフローは Worker の再起動、デプロイ、マシンの障害を経ても現在位置を
失わずに存続できます。また、ワークフローコードが[決定的](./constraints/workflow-constraints.md)で
なければならない理由もここにあります。リプレイは同じ呼び出しを同じ順序で行わなければなりません。
Worker は最適化として、タスクの間に実行の状態をメモリに保持できます。これを
[スティッキー実行](./features/sticky-execution.md)と呼びますが、コールドリプレイでも常に同じ
結果が得られます。

## 例 {#example}

このワークフローは在庫を確保し、その後で顧客に課金します。

<Tabs groupId="sdk-language">
<TabItem value="go" label="Go" default>

```go
package orders

import (
	dw "go.durable-workflow.com/sdk"
	"go.durable-workflow.com/sdk/workflow"
)

type Order struct {
	ID     string
	Amount int64
}

var (
	ProcessOrder = dw.Workflow[Order, string]("orders.process")
	Reserve      = dw.Activity[Order, string]("orders.reserve")
	Charge       = dw.Activity[Order, string]("orders.charge")
)

func processOrder(ctx workflow.Context, order Order) (string, error) {
	if _, err := workflow.CallActivity(ctx, Reserve, order); err != nil {
		return "", err
	}
	return workflow.CallActivity(ctx, Charge, order)
}
```

</TabItem>
<TabItem value="php" label="PHP">

```php
<?php

use DurableWorkflow\Attribute\Workflow;
use DurableWorkflow\Worker\WorkflowContext;

final class OrderWorkflow
{
    #[Workflow('orders.process')]
    public function run(WorkflowContext $context, string $orderId, int $amount): string
    {
        $context->activity('orders.reserve', [$orderId]);

        return $context->activity('orders.charge', [$orderId, $amount]);
    }
}
```

</TabItem>
<TabItem value="python" label="Python">

```python
from durable_workflow import workflow


@workflow.defn(name="orders.process")
class OrderWorkflow:
    def run(self, ctx, order_id, amount):
        yield ctx.schedule_activity("orders.reserve", [order_id])
        return (yield ctx.schedule_activity("orders.charge", [order_id, amount]))
```

</TabItem>
<TabItem value="rust" label="Rust">

```rust
use durable_workflow::{json, Worker};

pub fn register(worker: &mut Worker) {
    worker.register_workflow("orders.process", |ctx, input| async move {
        let order_id = input.get(0).cloned().unwrap_or_default();
        ctx.activity("orders.reserve", json!([order_id])).await?;
        ctx.activity("orders.charge", input).await
    });
}
```

</TabItem>
<TabItem value="typescript" label="TypeScript">

```ts title="process-order.ts"
import { defineActivity, defineWorkflow } from '@durable-workflow/sdk/workflow';

const reserve = defineActivity<[orderId: string], string>('orders.reserve');
const charge = defineActivity<[orderId: string, amount: number], string>('orders.charge');

export const processOrder = defineWorkflow('orders.process', async (ctx, orderId: string, amount: number) => {
  await ctx.activity(reserve, orderId);
  return ctx.activity(charge, orderId, amount);
});
```

</TabItem>
</Tabs>

## シーケンス {#sequence}

<ThemedImage
  lightSrc="https://mermaid.ink/img/pako:eNqtk8FugzAMhl_FyrndA3CYhNh5Fw5ckKoscUvUkDDHaVdVffclpVRlTJM2jQuR_f32bwfOQnmNogAR8D2iU_hi5I5k3zpIzyCJjTKDdAwVyACVNeh4maxzskY6IC2TTU42nvZb649wTIfvqDJTpWJzMHyaUdX6-bkuIHCiwZNGCk8DeYUhjEC9TkRVXEW5x8boFVB06T0CzVhh8NbeIWAZ9g_6prhG4Gi4g84E9nSaqZXvB4uMyYnqUEeLGznZvbkiDHkHo6x8aHoHvzQti5-kU8fRUyKi5T8OtI2JnE316lNhny4MEkg4WJnceeAOweEHg44k3yyCktb-dg-qk7RbruF6KXNmdS_3b4MtbE6nzVSwdWIFokfqpdH54z9nZSvS7D22KdAKjVuZty1ad8mwjOzrk1MpyRSTbREHLXn6XW7hyydtwRxk?type=png"
  darkSrc="https://mermaid.ink/img/pako:eNqtk8FugzAMhl_FyrndA3CYhNh5Fw5ckKoscUvUkDAnaVdVffc5pVRlTJM2jQuR_f32bwfOQnmNogAR8D2hU_hi5I5k3zrgZ5AUjTKDdBEqkAEqa9DFZbLOyRrpgLRMNjnZeNpvrT_CkQ_fUWWmShXNwcTTjKrWz891ASEyDZ40UngayCsMYQTqNRNVcRXlHhujV0DJ8XsEmrHC4K29QxBl2D_om-IagaOJHXQmRE-nmVr5frAYkZ2oDnWyuJGT3ZsrwpB3MMrKh6Z38EvTsvhJOnUcPTGRbPzjQNvE5GyqV8-FPV8YMEg4WMnuPMQOweFHBJ1IvlkEJa397R5UJ2m3XMP1UubM6l7u3wZb2JxOm6lg68QKRI_US6Pzx3_Oylbw7D22HGiFlrRvResumZQp-vrkFGciJfYs0qBlnP6VW_jyCQ5BGyE?type=png"
  lightLink="https://mermaid.live/edit#pako:eNqtk8FugzAMhl_FyrndA3CYhNh5Fw5ckKoscUvUkDDHaVdVffclpVRlTJM2jQuR_f32bwfOQnmNogAR8D2iU_hi5I5k3zpIzyCJjTKDdAwVyACVNeh4maxzskY6IC2TTU42nvZb649wTIfvqDJTpWJzMHyaUdX6-bkuIHCiwZNGCk8DeYUhjEC9TkRVXEW5x8boFVB06T0CzVhh8NbeIWAZ9g_6prhG4Gi4g84E9nSaqZXvB4uMyYnqUEeLGznZvbkiDHkHo6x8aHoHvzQti5-kU8fRUyKi5T8OtI2JnE316lNhny4MEkg4WJnceeAOweEHg44k3yyCktb-dg-qk7RbruF6KXNmdS_3b4MtbE6nzVSwdWIFokfqpdH54z9nZSvS7D22KdAKjVuZty1ad8mwjOzrk1MpyRSTbREHLXn6XW7hyydtwRxk"
  darkLink="https://mermaid.live/edit#pako:eNqtk8FugzAMhl_FyrndA3CYhNh5Fw5ckKoscUvUkDAnaVdVffc5pVRlTJM2jQuR_f32bwfOQnmNogAR8D2hU_hi5I5k3zrgZ5AUjTKDdBEqkAEqa9DFZbLOyRrpgLRMNjnZeNpvrT_CkQ_fUWWmShXNwcTTjKrWz891ASEyDZ40UngayCsMYQTqNRNVcRXlHhujV0DJ8XsEmrHC4K29QxBl2D_om-IagaOJHXQmRE-nmVr5frAYkZ2oDnWyuJGT3ZsrwpB3MMrKh6Z38EvTsvhJOnUcPTGRbPzjQNvE5GyqV8-FPV8YMEg4WMnuPMQOweFHBJ1IvlkEJa397R5UJ2m3XMP1UubM6l7u3wZb2JxOm6lg68QKRI_US6Pzx3_Oylbw7D22HGiFlrRvResumZQp-vrkFGciJfYs0qBlnP6VW_jyCQ5BGyE"
  alt="シーケンス図: クライアントが orders.process を開始します。ワークフロー Worker がワークフロータスクをポーリングし、orders.reserve をスケジュールします。アクティビティ Worker がそれを実行します。ワークフロー Worker が履歴をリプレイし、orders.charge をスケジュールします。それが完了すると、ワークフロー Worker が再びリプレイし、ワークフローを完了します。"
/>

1. クライアントが `orders.process` を開始します。Server は `WorkflowStarted` を記録し、最初の
   ワークフロータスクを作成して、ワークフロー ID と実行 ID を返します。
2. ワークフロー Worker がタスクキューをポーリングし、実行の履歴とともにタスクを受け取ります。
   ワークフロー関数は、履歴がまだ答えていない `orders.reserve` に到達するため、Worker は
   `schedule_activity` コマンドでタスクを完了します。Server は `ActivityScheduled` を記録し、
   アクティビティタスクを作成します。
3. アクティビティ Worker がポーリングし、`orders.reserve` を実行してタスクを完了します。Server は
   `ActivityCompleted` を記録し、ワークフロータスクを作成します。
4. ワークフロー Worker が完全な履歴とともにタスクを受け取り、関数を先頭からリプレイします。
   `orders.reserve` は再実行されずに記録済みの結果を返し、関数は `orders.charge` に到達します。
   Worker はそれをスケジュールし、前と同じようにアクティビティ Worker が実行します。
5. 最後のワークフロータスクは記録済みの二つの結果をリプレイし、関数が戻ると、Worker は
   `complete_workflow` でタスクを完了します。Server は `WorkflowCompleted` を記録し、実行が
   閉じます。

同じ Worker プロセスがワークフロータスクとアクティビティタスクの両方をポーリングすることも
できます。図でそれらを分けて示しているのは、Server が各タスクを別々の Worker に渡すことがある
ためです。

## 実行保証 {#execution-guarantees}

- **ワークフローコードはリプレイされます。** ワークフロータスクが再び配信されると、履歴から状態が
  再構築され、決定的なワークフローコードが再び実行されます。リプレイは外部への作用を繰り返しません。
- **アクティビティは複数回実行されることがあります。** アクティビティの試行回数はリトライポリシーで
  決まり、[増やさない限り 1 回](./polyglot/activity-options.md#default-attempts)です。
- **アクティビティの識別情報は永続的です。** `activity_execution_id` はリトライをまたいで一つの
  論理的なアクティビティを示し、`activity_attempt_id` は一回の試行を示します。リモートシステムに
  対する既定の冪等キーには `activity_execution_id` を使います。

完全な契約については、[実行保証と冪等性](./constraints/execution-guarantees.md)、
[アクティビティ実行モデル](./features/activity-execution-model.md)、
[障害と復旧](./failures-and-recovery.md)を参照してください。
