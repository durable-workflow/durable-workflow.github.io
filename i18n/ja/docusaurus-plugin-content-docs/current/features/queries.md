---
sidebar_position: 2
title: クエリ
description: Go、PHP、Python、Rust、TypeScript のクエリハンドラーと、Server のルーティング、タイムアウト、拒否のルールを使い、Durable Workflow Server でワークフローの状態を変更せずに読み取ります。
tags:
  - queries
  - visibility
keywords:
  - ワークフローのクエリ
  - クエリハンドラー
  - ワークフローの状態の読み取り
---

import Tabs from '@theme/Tabs';
import TabItem from '@theme/TabItem';

# クエリ {#queries}

クエリは、ワークフローの実行に名前付きの問いを投げかけ、その答えを返します。実行を変更せず、
その履歴にも何も追加しません。注文の段階のような実行の進行状況を表示するにはクエリを
使ってください。実行を変更するには[シグナル](./signals.md)または[更新](./updates.md)を、
値で実行を探すには[検索属性](./search-attributes.md)を使ってください。

## Server がクエリをどう扱うか {#what-the-server-does-with-a-query}

クエリは、[コントロールプレーン](../polyglot/server-api-reference.md#workflow-commands)の
`POST /api/workflows/{workflowId}/query/{queryName}` です。宛先は現在の実行です。実行を
指定する形式の `/api/workflows/{workflowId}/runs/{runId}/query/{queryName}` は、閉じた実行や
continue-as-new した実行も含め、保持されている任意の実行を宛先にできます。

Server 自体はワークフローコードを実行しません。Server は次のことを行います。

1. 名前と引数を、実行の `WorkflowStarted` イベントに記録されたクエリの契約と照合します。
2. 短時間だけ存在するクエリタスクを、実行のタスクキューに置きます。
3. クエリのサポートを公開していて、そのワークフロー型を実行できる Worker が、実行の履歴を
   リプレイしてハンドラーを呼び出すのを待ちます。
4. ハンドラーの結果を、`workflow_id`、`run_id`、`query_name` とともに `result` として
   返します。

クエリは、Server がすでにコミットした履歴を読み取ります。Server が受け付けたものの Worker が
まだ適用していないシグナルや更新は、答えに含まれません。実行には何も書き込まれないため、
クエリが履歴に現れることも、ワークフローを起こすこともありません。

次の場合、Server はクエリを拒否するか失敗させます。

| 拒否 | ステータスと `reason` |
| --- | --- |
| ワークフロー、またはその実行が名前空間に存在しない。 | `404`、`instance_not_found` |
| 実行はクエリを宣言しているが、このクエリは宣言していない。 | `404`、`rejected_unknown_query` |
| 引数がクエリの宣言されたパラメーターと一致しない。 | `422`、`invalid_query_arguments` と `validation_errors` |
| 履歴の保持期間によって実行の履歴が削除されている。 | `409`、`query_history_unavailable` |
| 実行のタスクキューに、このワークフローのクエリをサポートする稼働中の Worker がない。 | `409`、`query_worker_unavailable` または `query_worker_incompatible` |
| クエリのタイムアウトまでに、同時に開けるクエリの空きが出なかった。名前空間ごとに、Server の各プロセスで 16 個まで開けます。 | `429`、`query_task_queue_full`。[タスクキューの受け付け制御](../polyglot/task-queue-admission.md)を参照 |
| クエリのタイムアウトまでに、どの Worker もタスクを取得しなかったか、Worker が応答しなかった。 | `504`、`query_task_not_claimed`、`query_worker_execution_timeout`、`query_worker_timeout` のいずれか |
| ハンドラーが例外をスローしたか、エラーを返した。 | `409`、Worker の失敗理由（既定は `query_rejected`）とそのメッセージ |

クエリのタイムアウトは `DW_QUERY_TASK_TIMEOUT` 秒で、既定値は 45 秒です。リクエストの
時点から数え、Worker や空きを待つ時間も含みます。互換性のある Worker がない間、Server はタイムアウトまで再試行を続け、
その後 `query_worker_unavailable` で応答します。
[Worker プロトコルとクエリのトランスポート](../polyglot/server-config-reference.md#worker-protocol-and-query-transport)を
参照してください。

## クエリに応答する {#answer-a-query}

各例では、`orders.approval` ワークフローで `current-stage` クエリに応答し、クライアントから
それを呼び出します。

<Tabs groupId="sdk-language">
<TabItem value="go" label="Go" default>

```go
package orders

import (
	"context"
	"errors"

	dw "go.durable-workflow.com/sdk"
	"go.durable-workflow.com/sdk/client"
	"go.durable-workflow.com/sdk/worker"
	"go.durable-workflow.com/sdk/workflow"
)

type Order struct{ ID string }

type Approval struct{ By string }

type Stage struct{ Name string }

type stageKey struct{}

var (
	ApproveOrder = dw.Workflow[Order, string]("orders.approval")
	Approve      = dw.Signal[Approval]("approve")
	CurrentStage = dw.Query[dw.Unit, Stage]("current-stage")
)

func Register(registry *worker.Registry) error {
	return errors.Join(
		worker.RegisterWorkflow(registry, ApproveOrder, func(ctx workflow.Context, order Order) (string, error) {
			stage := &Stage{Name: "waiting-for-approval"}
			ctx = workflow.WithValue(ctx, stageKey{}, stage)
			approval, err := workflow.AwaitSignal(ctx, Approve)
			if err != nil {
				return "", err
			}
			stage.Name = "approved"
			return approval.By, nil
		}),
		worker.RegisterSignal(registry, ApproveOrder, Approve, nil),
		worker.RegisterQuery(registry, ApproveOrder, CurrentStage, func(ctx workflow.ReadOnlyContext, _ dw.Unit) (Stage, error) {
			stage, ok := ctx.Value(stageKey{}).(*Stage)
			if !ok {
				return Stage{Name: "starting"}, nil
			}
			return *stage, nil
		}),
	)
}

func ReadStage(ctx context.Context, sdk *client.Client) (Stage, error) {
	handle, err := client.SelectWorkflow[string](ctx, sdk, "order-1042")
	if err != nil {
		return Stage{}, err
	}
	return client.Query(ctx, handle, CurrentStage, dw.Unit{})
}
```

ハンドラーは、リプレイされたワークフローがコンテキストに載せた値を持つ
`workflow.ReadOnlyContext` を受け取ります。アクティビティを呼び出したり待機したりすることは
できません。Go ドキュメントの[クエリ](https://go.durable-workflow.com/sdk/worker/#RegisterQuery)を参照してください。

</TabItem>
<TabItem value="php" label="PHP">

```php
<?php

use DurableWorkflow\Attribute\Query;
use DurableWorkflow\Attribute\Signal;
use DurableWorkflow\Attribute\Workflow;
use DurableWorkflow\Client;
use DurableWorkflow\Worker\QueryContext;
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

        return $context->signals('approve')[0][0];
    }

    #[Signal('approve')]
    public function approve(string $approvedBy): void
    {
    }

    // Reads the run's committed history and returns the answer.
    #[Query('current-stage')]
    public function currentStage(QueryContext $context): string
    {
        foreach ($context->events('SignalReceived') as $event) {
            if (($event['payload']['signal_name'] ?? null) === 'approve') {
                return 'approved';
            }
        }

        return 'waiting-for-approval';
    }
}

$client = new Client(
    baseUri: getenv('DURABLE_WORKFLOW_SERVER_URL'),
    token: getenv('DURABLE_WORKFLOW_AUTH_TOKEN'),
);

$stage = $client->queryWorkflow('order-1042', 'current-stage');
```

`#[Query]` メソッドは、リプレイされたワークフローの状態ではなく、クラスの新しいインスタンス上で
実行されます。実行の ID とコミット済みの履歴を持つ `QueryContext` を受け取り、それらから答えを
計算します。`Worker::registerQuery()` は、属性を使わずにクエリハンドラーを追加します。PHP ドキュメントの[バイナリ値を含むクエリ結果](https://php.durable-workflow.com/build/messages/#return-bytes-from-a-query)を参照して
ください。

</TabItem>
<TabItem value="python" label="Python">

```python
from durable_workflow import Client, workflow


@workflow.defn(name="orders.approval")
class OrderApproval:
    def __init__(self) -> None:
        self.stage = "waiting-for-approval"
        self.approved_by: str | None = None

    @workflow.signal("approve")
    def approve(self, approved_by: str) -> None:
        self.approved_by = approved_by
        self.stage = "approved"

    # Runs against state rebuilt by replaying the run's history.
    @workflow.query("current-stage")
    def current_stage(self) -> str:
        return self.stage

    def run(self, ctx: workflow.WorkflowContext, order_id: str):
        yield ctx.wait_condition(lambda: self.approved_by is not None, key="order-approved")
        return self.approved_by


async def read_stage(client: Client) -> str:
    receipt = await client.query_workflow("order-1042", "current-stage")
    return receipt["result"]
```

`@workflow.query` メソッドは、Worker が実行をリプレイした後のワークフローインスタンス上で
実行されるため、ワークフローコードと同じ属性を読み取ります。それらを変更してはいけません。
Python SDK ドキュメントの[シグナル、クエリ、更新](https://python.durable-workflow.com/guides/messages/)を
参照してください。

</TabItem>
<TabItem value="rust" label="Rust">

```rust
use durable_workflow::{json, Client, QueryContext, Worker};

fn register(worker: &mut Worker) -> durable_workflow::Result<()> {
    worker.register_workflow("orders.approval", |ctx, _input| async move {
        let approval = ctx.next_signal("approve").await?;
        Ok(approval[0].clone())
    });
    worker.declare_workflow_signal::<(String,)>("orders.approval", "approve")?;
    // Runs against the run's replayed history and returns the answer.
    worker.register_query("orders.approval", "current-stage", |ctx: QueryContext, _args| async move {
        let stage = if ctx.signals("approve").is_empty() { "waiting-for-approval" } else { "approved" };
        Ok(json!(stage))
    });
    Ok(())
}

async fn read_stage(client: &Client) -> durable_workflow::Result<()> {
    let stage = client.query_workflow("order-1042", "current-stage", json!([])).await?;
    println!("{stage}");
    Ok(())
}
```

`register_query` のハンドラーは、実行の入力、コミット済みのシグナル、履歴を持つ
`QueryContext` を受け取ります。一方 `register_replayed_query` は、ワークフローをリプレイして
状態値を作り、ハンドラーはそれを読み取ります。Rust ドキュメントの
[ワークフローの一覧と実行の完全な履歴](https://rust.durable-workflow.com/durable_workflow/guide/operations/index.html#find-runs-and-read-their-history)を
参照してください。

</TabItem>
<TabItem value="typescript" label="TypeScript">

```ts title="queries.ts"
import { Client } from '@durable-workflow/sdk/client';
import { defineQuery, defineSignal, defineWorkflow } from '@durable-workflow/sdk/workflow';

export const approve = defineSignal<[approvedBy: string]>('approve');
export const currentStage = defineQuery<[], string>('current-stage');

export const orderApproval = defineWorkflow(
  'orders.approval',
  async (ctx, orderId: string) => {
    let stage = 'waiting-for-approval';
    ctx.setQueryHandler(currentStage, () => stage);
    const [approvedBy] = await ctx.waitForSignal(approve);
    stage = 'approved';
    return approvedBy;
  },
  { signals: [approve], queries: [currentStage] },
);

const client = new Client({
  endpoint: process.env.DURABLE_WORKFLOW_SERVER_URL ?? 'http://localhost:8080',
  token: process.env.DURABLE_WORKFLOW_AUTH_TOKEN,
});
const stage = await client.handle<string>('order-1042').query(currentStage);
```

ハンドラーは、リプレイされたワークフローの変数を読み取り、答えを同期的に返します。状態を
変更してはいけません。ハンドラーが失敗すると、クライアントで `WorkflowQueryFailedError` が
スローされます。TypeScript API リファレンスの[`ctx.setQueryHandler()`](https://typescript.durable-workflow.com/api/sdk/workflow/WorkflowContext/#setqueryhandler)を参照して
ください。

</TabItem>
</Tabs>

## SDK ごとのクエリのサポート {#query-support-by-sdk}

| 操作 | Go | PHP | Python | Rust | TypeScript |
| --- | --- | --- | --- | --- | --- |
| ハンドラーがリプレイされたワークフローの状態を読み取る | はい。コンテキストの値を通じて | いいえ。コミット済みの履歴を読み取る | はい | `register_replayed_query` を使う場合 | はい |
| ハンドラーがコミット済みの履歴を読み取る | いいえ | `QueryContext` | いいえ | `QueryContext` | いいえ |
| 特定の実行をクエリする | `client.SelectRun` | `runId` 引数 | いいえ。現在の実行のみ | `query_workflow_run` | いいえ。現在の実行のみ |

## クエリハンドラーを書く {#write-a-query-handler}

- ハンドラーは高速に保ち、副作用を持たせないでください。ハンドラーは Worker 上の短時間の
  タスクの中で、場合によっては何度も実行されます。
- ハンドラーはアクティビティ、タイマー、その他の永続的な操作を開始できず、ハンドラーが行う
  ことは何も記録されません。
- 呼び出し元が必要とするものだけを返してください。答えは他の値と同様に
  [ペイロードエンベロープ](../polyglot/avro-value-protocol.md)で運ばれます。
- クエリを宣言してください。実行がいずれかのクエリを宣言している場合、Server は宣言されて
  いない名前を拒否します。基準になるのは、実行の最後のワークフロータスクを完了した
  Worker の宣言です。そのため、新しい Worker が追加したクエリは、その Worker が実行のタスクを
  完了すると使えるようになります。

クエリは Worker を通じて実行を読み取ります。多数の実行を絞り込んだり一覧表示したりするには、
代わりにその値を[検索属性](./search-attributes.md)として記録してください。実行のステータスには
[ワークフローのステータス](../defining-workflows/workflow-status.md)を使ってください。
