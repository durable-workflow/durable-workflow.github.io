---
sidebar_position: 1
title: シグナル
description: 実行中のワークフローにメッセージを送る方法、ワークフローコードでそれを待つ方法、1 回の呼び出しでワークフローを開始してシグナルを送る方法、別のワークフローにシグナルを送る方法を、Go、PHP、Python、Rust、TypeScript で説明します。
tags:
  - signals
  - human-in-the-loop
  - client
keywords:
  - ワークフローのシグナル
  - signal-with-start
  - 外部ワークフローへのシグナル
  - 承認
---

import Tabs from '@theme/Tabs';
import TabItem from '@theme/TabItem';

# シグナル {#signals}

シグナルは、承認や「入金がありました」といった、実行中のワークフローへのメッセージです。送信側は、Server がシグナルを記録した時点ですぐに応答を受け取ります。ワークフローを待つことはありません。

- 送信側に結果が必要な場合は、[更新](./updates.md)を使ってください。
- 多数のメッセージを順番に送る場合は、[メッセージストリーム](./message-streams.md)を使ってください。

## シグナルを待つ・送る {#declare-wait-for-and-send-a-signal}

ワークフローはシグナル `approve` を宣言し、それを待ちます。クライアントがそれを送ります。

<Tabs groupId="sdk-language">
<TabItem value="go" label="Go" default>

```go
package orders

import (
	"context"

	dw "go.durable-workflow.com/sdk"
	"go.durable-workflow.com/sdk/client"
	"go.durable-workflow.com/sdk/worker"
	"go.durable-workflow.com/sdk/workflow"
)

type Order struct{ ID string }

type Approval struct{ By string }

var (
	ApproveOrder = dw.Workflow[Order, string]("orders.approval")
	Approve      = dw.Signal[Approval]("approve")
)

func Register(registry *worker.Registry) error {
	err := worker.RegisterWorkflow(registry, ApproveOrder, func(ctx workflow.Context, order Order) (string, error) {
		approval, err := workflow.AwaitSignal(ctx, Approve)
		if err != nil {
			return "", err
		}
		return order.ID + " approved by " + approval.By, nil
	})
	if err != nil {
		return err
	}
	// Declares the signal, so the Server admits it for this workflow type.
	return worker.RegisterSignal(registry, ApproveOrder, Approve, func(workflow.Context, Approval) error { return nil })
}

func SendApproval(ctx context.Context, sdk *client.Client) (client.SignalReceipt, error) {
	handle, err := client.SelectWorkflow[string](ctx, sdk, "order-1042")
	if err != nil {
		return client.SignalReceipt{}, err
	}
	return client.SignalWithRequestID(ctx, handle, Approve, Approval{By: "Ada"}, "approve-order-1042")
}
```

</TabItem>
<TabItem value="php" label="PHP">

```php
<?php

use DurableWorkflow\Attribute\Signal;
use DurableWorkflow\Attribute\Workflow;
use DurableWorkflow\Client;
use DurableWorkflow\Worker\WorkflowContext;

final class OrderApprovalWorkflow
{
    #[Workflow('orders.approval')]
    public function run(WorkflowContext $context, string $orderId): string
    {
        $context->waitCondition(
            static fn (): bool => $context->signals('approve') !== [],
            key: 'order-approved',
        );
        [$approvedBy] = $context->signals('approve')[0];

        return "{$orderId} approved by {$approvedBy}";
    }

    // Declares the signal and its argument for the Server. It is never called.
    #[Signal('approve')]
    public function approve(string $approvedBy): void
    {
    }
}

$client = new Client(
    baseUri: getenv('DURABLE_WORKFLOW_SERVER_URL'),
    token: getenv('DURABLE_WORKFLOW_AUTH_TOKEN'),
);

$receipt = $client->signalWorkflow(
    'order-1042',
    'approve',
    ['Ada'],
    requestId: 'approve-order-1042',
);
```

</TabItem>
<TabItem value="python" label="Python">

```python
from durable_workflow import Client, workflow


@workflow.defn(name="orders.approval")
class OrderApproval:
    def __init__(self) -> None:
        self.approved_by: str | None = None

    @workflow.signal("approve")
    def approve(self, approved_by: str) -> None:
        self.approved_by = approved_by

    def run(self, ctx: workflow.WorkflowContext, order_id: str):
        yield ctx.wait_condition(lambda: self.approved_by is not None, key="order-approved")
        return f"{order_id} approved by {self.approved_by}"


async def send_approval(client: Client) -> None:
    receipt = await client.signal_workflow(
        "order-1042", "approve", args=["Ada"], request_id="approve-order-1042",
    )
    print(receipt["outcome"])
```

</TabItem>
<TabItem value="rust" label="Rust">

```rust
use durable_workflow::{json, Client, Worker};

fn register(worker: &mut Worker) -> durable_workflow::Result<()> {
    worker.register_workflow("orders.approval", |ctx, input| async move {
        let order_id = input[0].as_str().unwrap_or_default().to_owned();
        // Returns the next "approve" signal, including one sent before this call.
        let approval = ctx.next_signal("approve").await?;
        let approved_by = approval[0].as_str().unwrap_or_default().to_owned();
        Ok(json!(format!("{order_id} approved by {approved_by}")))
    });
    // Declares the signal, so the Server admits it for this workflow type.
    worker.declare_workflow_signals("orders.approval", &["approve"])
}

async fn send_approval(client: &Client) -> durable_workflow::Result<()> {
    let receipt = client
        .signal_workflow_with_request_id("order-1042", "approve", ["Ada"], "approve-order-1042")
        .await?;
    println!("{}", receipt["outcome"]);
    Ok(())
}
```

</TabItem>
<TabItem value="typescript" label="TypeScript">

```ts title="signals.ts"
import { Client } from '@durable-workflow/sdk/client';
import { defineSignal, defineWorkflow } from '@durable-workflow/sdk/workflow';

export const approve = defineSignal<[approvedBy: string]>('approve');

export const orderApproval = defineWorkflow(
  'orders.approval',
  async (ctx, orderId: string) => {
    const [approvedBy] = await ctx.waitForSignal(approve);
    return `${orderId} approved by ${approvedBy}`;
  },
  { signals: [approve] },
);

const client = new Client({
  endpoint: process.env.DURABLE_WORKFLOW_SERVER_URL ?? 'http://localhost:8080',
  token: process.env.DURABLE_WORKFLOW_AUTH_TOKEN,
});
await client.handle<string>('order-1042').signalWithOptions(approve, ['Ada'], {
  requestId: 'approve-order-1042',
});
```

</TabItem>
</Tabs>

- **ワークフローが処理中でも、シグナルは失われません。** Server が保持し、ワークフローは次の待機で受け取ります。シグナルは、Server が受け取った順に届きます。
- **制限時間を付けて待つ場合**や、一つのシグナル以外の条件を待つ場合は、[条件を待つ](./condition-waits.md)を参照してください。
- **Go、PHP、Python、TypeScript では、シグナルが届くたびにハンドラーでワークフローの状態を変更することもできます**。方法は各 [SDK ガイド](../quickstart.md)にあります。

## 二度送っても問題ないようにする {#retry-with-the-same-command-key}

シグナルへの応答が失われると、シグナルが届いたかどうかはわかりません。例のようにシグナルにリクエスト ID を付け、送信する前に保存しておきます。そのうえで、同じシグナルを同じ ID でもう一度送ってください。Server は一度だけ記録し、最初の応答を `retained` の印を付けて返します。

同じ ID で内容が異なるものは、`request_id_conflict` で拒否されます。

## 1 回の呼び出しで開始してシグナルを送る {#signal-with-start}

注文に関するイベントがあるものの、そのワークフローがすでに動いているかどうかがわからないとします。1 回の呼び出しで、必要ならワークフローを開始し、シグナルを届けられます。

<Tabs groupId="sdk-language">
<TabItem value="go" label="Go" default>

```go
handle, receipt, err := client.SignalWithStart(ctx, sdk, OrderEntity,
	client.SignalWithStartOptions{
		StartOptions: client.StartOptions{WorkflowID: "order-42", TaskQueue: "orders"},
		RequestID:    "order-42-revision-2",
	},
	OrderInput{OrderID: "order-42"}, // input for a run this call starts
	Changed, Revision{Number: 2},    // signal and its input
)
var refused *client.Error
if errors.As(err, &refused) {
	refused.Code // For example "run_not_active". Nothing was written.
}
receipt.StartOutcome // client.StartOutcomeStartedNew or client.StartOutcomeReturnedExistingActive
```

</TabItem>
<TabItem value="php" label="PHP">

```php
use DurableWorkflow\Exception\SignalWithStartFailed;

try {
    $receipt = $client->signalWithStart(
        'orders.entity',      // workflow type
        'order-42',           // workflow ID
        'orders',             // task queue
        'changed',            // signal name
        [2],                  // signal arguments
        input: ['order-42'],  // input for a run this call starts
        requestId: 'order-42-revision-2',
    );
    $receipt['start_outcome']; // "started_new" or "returned_existing_active"
} catch (SignalWithStartFailed $failed) {
    $failed->reason(); // For example "run_not_active". Nothing was written.
}
```

</TabItem>
<TabItem value="python" label="Python">

```python
from durable_workflow.errors import SignalWithStartFailed

try:
    receipt = await client.signal_with_start(
        "order-42",
        "changed",
        workflow_type="orders.entity",
        task_queue="orders",
        input=["order-42"],
        signal_args=[2],
        request_id="order-42-revision-2",
    )
    receipt["start_outcome"]  # "started_new" or "returned_existing_active"
except SignalWithStartFailed as failed:
    failed.reason  # For example "run_not_active". Nothing was written.
```

</TabItem>
<TabItem value="rust" label="Rust">

```rust
use durable_workflow::{json, SignalWithStartOptions};

match client
    .signal_with_start(
        "orders.entity",
        "orders",
        "order-42",
        "changed",
        json!(["order-42"]),
        json!([2]),
        SignalWithStartOptions::new().request_id("order-42-revision-2"),
    )
    .await
{
    Ok(receipt) => println!("{}", receipt["start_outcome"]),
    // For example Some("run_not_active"). Nothing was written.
    Err(error) => println!("{:?}", error.signal_with_start_refusal()),
}
```

</TabItem>
<TabItem value="typescript" label="TypeScript">

```ts
import { Client, defineSignal, ServerError } from '@durable-workflow/sdk';

const client = new Client({ endpoint: 'http://localhost:8080', token: process.env.DW_OPERATOR_TOKEN });
const changed = defineSignal<[revision: number]>('changed');

try {
  const { handle, receipt } = await client.signalWithStart('orders.entity', changed, {
    workflowId: 'order-42',
    taskQueue: 'orders',
    args: ['order-42'], // input for a run this call starts
    signalArgs: [2],
    requestId: 'order-42-revision-2',
  });
  console.log(receipt.startOutcome, handle.runId); // "started_new" or "returned_existing_active"
} catch (error) {
  if (!(error instanceof ServerError)) throw error;
  console.log(error.reason); // For example "run_not_active". Nothing was written.
}
```

</TabItem>
</Tabs>

- **この ID のワークフローがない場合：** 指定した入力で開始されます。
- **開いているワークフローがある場合：** そのワークフローがシグナルを受け取ります。入力は無視されます。
- **ワークフローがすでに終了している場合：** 呼び出しは `run_not_active` で拒否されます。この場合に新しい実行を開始するには、閉じた実行のポリシーを `start_new_run` に設定します。

呼び出しを二つに分けると、その間にワークフローが終了し、シグナルが失われる可能性があります。

## 別のワークフローにシグナルを送る {#signal-another-workflow}

ワークフローは、アクティビティを使わずに、別のワークフローへ直接シグナルを送れます。送信側のワークフローがリプレイされても、Server がシグナルを届けるのは一度だけです。

<Tabs groupId="sdk-language">
<TabItem value="go" label="Go" default>

```go
func approver(ctx workflow.Context, input ApproverInput) (string, error) {
	err := workflow.SignalExternalWorkflow(ctx, input.OrderID, "", Approve, Approval{By: "Ada"})
	var failed *workflow.ExternalSignalError
	if errors.As(err, &failed) {
		// target_not_found, target_closed or rejected, with a reason
		return "skipped: " + string(failed.Outcome) + " " + failed.Reason, nil
	}
	if err != nil {
		return "", err
	}
	return "delivered", nil
}
```

</TabItem>
<TabItem value="php" label="PHP">

```php
use DurableWorkflow\Attribute\Workflow;
use DurableWorkflow\Worker\WorkflowContext;

final class ApproverWorkflow
{
    #[Workflow('orders.approver')]
    public function run(WorkflowContext $context, string $orderId): array
    {
        $result = $context->signalExternalWorkflow($orderId, 'approve', ['Ada']);

        if (! $result->delivered()) {
            // target_not_found, target_closed or rejected, with a reason
            return ['skipped' => $result->outcome->value, 'reason' => $result->reason];
        }

        return ['delivered_to' => $result->targetRunId];
    }
}
```

</TabItem>
<TabItem value="python" label="Python">

```python
from durable_workflow import workflow


@workflow.defn(name="orders.approver")
class Approver:
    def run(self, ctx: workflow.WorkflowContext, order_id: str):
        result = yield ctx.signal_external_workflow(order_id, "approve", ["Ada"])
        if not result.delivered:
            # target_not_found, target_closed or rejected, with a reason
            return {"skipped": result.outcome, "reason": result.reason}
        return {"delivered_to": result.target_run_id}
```

</TabItem>
<TabItem value="rust" label="Rust">

```rust
use durable_workflow::{json, ExternalSignalOutcome};

worker.register_workflow("orders.approver", |ctx, input| async move {
    let order_id = input[0].as_str().unwrap_or_default().to_owned();
    let result = ctx
        .signal_external_workflow(order_id, "approve", json!(["Ada"]))
        .await?;
    match result.outcome {
        ExternalSignalOutcome::Delivered => Ok(json!({"delivered_to": result.target_run_id})),
        // target_not_found, target_closed or rejected, with a reason
        _ => Ok(json!({"skipped": result.outcome.as_str(), "reason": result.reason})),
    }
});
```

</TabItem>
<TabItem value="typescript" label="TypeScript">

```ts
import { defineSignal, defineWorkflow } from '@durable-workflow/sdk/workflow';

const approve = defineSignal<[by: string]>('approve');

export const approver = defineWorkflow('orders.approver', async (ctx, orderId: string) => {
  const result = await ctx.signalExternalWorkflow(orderId, approve, 'Ada');
  if (!result.delivered) {
    // target_not_found, target_closed or rejected, with a reason
    return { skipped: result.outcome, reason: result.reason };
  }
  return { deliveredTo: result.targetRunId };
});
```

</TabItem>
</Tabs>

シグナルが届いたかどうかは、結果でわかります。届かなかった場合は、宛先が存在しない（`target_not_found`）、終了している（`target_closed`）、またはこのシグナルを受け付けない（`rejected`）のいずれかです。これはワークフローを止めるエラーにはならないため、結果を確認してください。

これは一つの名前空間の中で使えます。別の名前空間に送るには、[サービスオペレーション](../polyglot/service-operations.md)を使います。

## シグナルが拒否される場合 {#what-the-server-records-and-refuses}

| 理由 | 意味 |
| --- | --- |
| `instance_not_found` | 名前空間に、この ID のワークフローがありません。 |
| `run_not_active` | ワークフローは終了しています。 |
| `unknown_signal` | ワークフローがこのシグナルを宣言していません。実行の最後のワークフロータスクを完了した Worker のコードが基準になります。 |
| `invalid_signal_arguments` | 引数の数または型が正しくありません。 |
| `structural_limit_exceeded` | 待機中のシグナルが多すぎるか、このシグナルが大きすぎます。[構造上の制限](../constraints/structural-limits.md#pending-signals-and-updates)を参照してください。 |

Server は暗号化された引数を確認できません。引数が合わない場合は、Worker がシグナルを読むときに分かります。Server はそのシグナルを `SignalRejected` として記録し、ワークフローはシグナルが届かなかったものとして続きます。

正常に終了するワークフローは、終了する前に、まだ受け取っていないシグナルをすべて受け取ります。失敗またはキャンセルされた場合、受け取っていないシグナルは `SignalRejected` として記録されます。[continue-as-new](./continue-as-new.md) の後は、新しい実行に送られます。

多くのシグナルを処理するワークフローは、およそ 500 件ごとに新しい実行へ継続してください。[履歴の使用量上限](./continue-as-new.md#history-budget)を参照してください。

## シグナルの内容を変更する {#evolve-a-signal-payload}

開いているワークフローの履歴には古いシグナルがあり、新しいコードがそれをもう一度読み取ります。複数の引数ではなく一つの map を送り、変更はフィールドの追加だけにしてください。意味を変える場合は、新しいシグナル名を使います。

## 誰がシグナルを送れるか {#sender-identity-and-authorization}

シグナルを送るには、`operator` または `admin` ロールのトークンが必要です。Server は、どのトークンが使われたかを記録します。`approvedBy` のようなシグナル内の名前は、単なるデータです。誰が承認できるかは、シグナルを送る前に自分のアプリケーションで確認してください。
