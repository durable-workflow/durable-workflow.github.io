---
sidebar_position: 6
title: ワークフロー ID
description: Durable Workflow Server がワークフローインスタンスとその各実行をどのように識別するか、呼び出し元が指定するワークフロー ID のルール、ワークフローとアクティビティのコードで ID を読み取る方法を説明します。
tags:
  - authoring
  - workflow-start
keywords:
  - ワークフロー ID
  - 実行 ID
  - ワークフローインスタンス ID
---

import Tabs from '@theme/Tabs';
import TabItem from '@theme/TabItem';

# ワークフロー ID {#workflow-id}

## インスタンス ID と実行 ID {#instance-ids-and-run-ids}

Server は、存続期間の異なる二つの ID でワークフローを識別します。

- **ワークフロー ID** は、インスタンス ID とも呼ばれ、安定した公開ハンドルです。開始時に
  呼び出し元が指定するか、Server が生成します。continue-as-new をまたぐ場合も含め、
  ワークフローの存続期間を通じて変わりません。
- **実行 ID** は、そのワークフローの一つの実行を識別します。Server は実行を作成するたびに、
  つまり最初の開始時と、ワークフローが continue-as-new するたびに、新しい実行 ID を割り当てます。

ワークフロー ID は、呼び出し元が保持するハンドルとして扱います。実行 ID は一つの実行を
指すポインターとして扱い、調査、デバッグ、監査に使います。

## 実行 ID のライフサイクル {#run-id-lifecycle}

一つのワークフロー ID が、時間とともに多くの実行にまたがることがあります。

- 開始によって、最初の実行とその実行 ID が作成されます。
- [Continue-as-new](/docs/features/continue-as-new) は、現在の実行をステータス
  `completed`、終了理由 `continued` で閉じ、同じワークフロー ID のもとで新しい実行 ID を
  持つ新しい実行を開始します。

リクエストは、ワークフロー ID を現在の実行に解決します。ワークフロー ID に送られた
シグナル、クエリ、更新、キャンセル、終了は最新の実行に届くため、呼び出し元は
continue-as-new をまたいで実行 ID を追跡する必要がありません。シグナル、更新、キャンセル、
終了には、実行を指定する形式 `/api/workflows/{workflowId}/runs/{runId}/...` もあり、
その実行がもう現在の実行でない場合、Server はこれを拒否します。コマンドが後の実行に
届いてはならない場合は、この形式か、SDK の選択した実行に対するメソッドを使います。履歴、
履歴のエクスポート、describe ルートは、一つの実行だけを調べるために明示的な実行 ID を
受け付けます。

履歴イベント、一覧の行、エクスポートに含まれる実行 ID は、常にそのレコードを所有する実行の
ものです。古い実行の履歴にある実行 ID が、ワークフローの現在の実行 ID と一致すると
期待しないでください。

## ユーザー定義のインスタンス ID {#user-defined-instance-ids}

ワークフロー ID は 1〜128 文字で、ASCII の英字、数字、`.`、`_`、`-`、`:` だけを使います。
`.` や `..` にはできないため、常に URL のパスセグメント一つに収まります。Server はそれ以外の
ID を、何かを作成する前に `422` で拒否します。

どの SDK のクライアントも、ワークフロー ID を必須の開始オプションとして受け取ります。
[ワークフローの開始](./starting-workflows.md)を参照してください。HTTP を直接呼び出す場合は
`workflow_id` を省略でき、その場合 Server が ID を生成して開始のレスポンスで返します。

### 呼び出し元が指定する ID の選び方 {#choosing-a-caller-supplied-id}

一つの業務操作を示す ID を選びます。同じ開始をリトライするときはその ID を再利用し、別の
操作には新しい ID を使います。Server を共有するアプリケーション間の衝突を避けるため、
ワークフロー型の接頭辞と、必要に応じて不透明なテナント参照を含めます。たとえば
`order:tenant-7f2:01J9Z6K6Z2EPV5G0C3R8F4M9AN` は、それらの接頭辞と衝突しにくい識別子を
組み合わせたものです。

ワークフロー ID は名前空間ごとではなく、Server 全体で一意です。別の名前空間ですでに使われて
いる ID での開始は、`workflow_id_reserved_in_namespace` で拒否されます。テナントの接頭辞は
命名規則であり、認可の境界ではありません。
[名前空間の分離](../polyglot/namespace-auth-workers.md)は別途設定してください。

ID が[重複ポリシー](./starting-workflows.md#duplicate-policy)より優先されることは
ありません。既定の `fail` は二度目の開始を拒否します。`use-existing` は、別の実行を開始したり
引数を置き換えたりせずに、開いている実行を返します。実行が閉じた ID はどちらのポリシーでも
予約されたままで、別のワークフロー型を開始しても解放されません。

### ID は見えるメタデータ {#ids-are-visible-metadata}

ワークフロー ID は、Waterline、URL、CLI の出力、ログ、履歴のエクスポート、データベースに
平文で現れます。Avro エンコーディングはそれを隠さず、
[ペイロード保護](../polyglot/payload-protection.md)が封印するのは業務上の値であって ID では
ありません。メールアドレス、氏名、アクセストークンなどの個人情報や秘密のデータではなく、
不透明な参照を使ってください。推測できない ID は認可の代わりにはなりません。

## ワークフローとアクティビティのコードで ID を読み取る {#read-the-ids}

ワークフローコードは、自分が実行している実行の ID を読み取ります。これらはリプレイ中も
変わりません。アクティビティのコードは、それをスケジュールした実行の ID を読み取ります。

<Tabs groupId="sdk-language">
<TabItem value="go" label="Go" default>

```go
package orders

import (
	"context"

	dw "go.durable-workflow.com/sdk"
	"go.durable-workflow.com/sdk/worker"
	"go.durable-workflow.com/sdk/workflow"
)

type Order struct {
	ID string
}

type Receipt struct {
	OrderID    string
	WorkflowID string
	RunID      string
}

var RecordReceipt = dw.Activity[Receipt, string]("orders.record-receipt")

func receiptWorkflow(ctx workflow.Context, input Order) (string, error) {
	return workflow.CallActivity(ctx, RecordReceipt, Receipt{
		OrderID:    input.ID,
		WorkflowID: ctx.WorkflowID(),
		RunID:      ctx.RunID(),
	})
}

func recordReceipt(ctx context.Context, input Receipt) (string, error) {
	info, ok := worker.ActivityInfoFromContext(ctx)
	if !ok {
		return "", nil
	}
	// info.WorkflowID and info.RunID name the run that scheduled this activity.
	return info.RunID + ":" + input.OrderID, nil
}
```

ワークフローコードは `ctx.WorkflowID()` と `ctx.RunID()` を読み取り、クエリハンドラーと更新ハンドラーは
`workflow.ReadOnlyContext` の同じメソッドを読み取ります。アクティビティは
`worker.ActivityInfoFromContext` から `WorkflowID` と `RunID` を読み取ります。
Server が `WorkflowID` を省略した場合、`WorkflowID` は空です。Go SDK ガイドの
[ワークフロー](../polyglot/go.md#workflows)を参照してください。

</TabItem>
<TabItem value="php" label="PHP">

```php
<?php

use DurableWorkflow\Attribute\Activity;
use DurableWorkflow\Attribute\Workflow;
use DurableWorkflow\Worker\ActivityContext;
use DurableWorkflow\Worker\WorkflowContext;

final class ReceiptWorkflow
{
    #[Workflow('orders.receipt')]
    public function run(WorkflowContext $context, string $orderId): string
    {
        return $context->activity('orders.record-receipt', [
            $orderId,
            $context->workflowId,
            $context->runId,
        ]);
    }
}

final class ReceiptActivities
{
    #[Activity('orders.record-receipt')]
    public function record(ActivityContext $context, string $orderId, string $workflowId, string $runId): string
    {
        // $context->workflowId and $context->runId name the run that scheduled this activity.
        return "{$context->runId}:{$orderId}";
    }
}
```

</TabItem>
<TabItem value="python" label="Python">

```python
from durable_workflow import activity, workflow


@workflow.defn(name="orders.receipt")
class ReceiptWorkflow:
    def run(self, ctx, order_id):
        identity = {"workflow_id": ctx.workflow_id, "run_id": ctx.run_id}
        return (yield ctx.schedule_activity("orders.record-receipt", [order_id, identity]))


@activity.defn(name="orders.record-receipt")
async def record_receipt(order_id: str, identity: dict) -> str:
    info = activity.context().info
    return f"{info.run_id}:{order_id}"
```

[現在のワークフローの識別情報](../polyglot/python.md#workflow-identity)を参照してください。

</TabItem>
<TabItem value="rust" label="Rust">

```rust
use durable_workflow::{json, Worker};

pub fn register(worker: &mut Worker) {
    worker.register_workflow("orders.receipt", |ctx, input| async move {
        let identity = ctx.workflow_identity()?;
        let order_id = input.get(0).cloned().unwrap_or_default();
        ctx.activity(
            "orders.record-receipt",
            json!([order_id, identity.workflow_id, identity.run_id]),
        )
        .await
    });

    worker.register_activity("orders.record-receipt", |ctx, arguments| async move {
        let order_id = arguments.get(0).and_then(|value| value.as_str()).unwrap_or_default();
        Ok(json!(format!("{}:{order_id}", ctx.run_id().unwrap_or_default())))
    });
}
```

`workflow_identity()` は、省略可能な `workflow_id` と `run_id` のフィールドを返します。
アクティビティでは、古い Server がそれらを省略した場合、`ctx.workflow_id()` と
`ctx.run_id()` は `None` を返します。

</TabItem>
<TabItem value="typescript" label="TypeScript">

ワークフローコードは `ctx.workflowId` と `ctx.runId` を読み取ります。
[ワークフローの ID とログ](../polyglot/typescript.md#identity-and-logging)を参照してください。
アクティビティは両方を `ctx.info` から読み取ります。

```ts title="receipt.ts"
import { implementActivity } from '@durable-workflow/sdk/worker';
import { defineActivity } from '@durable-workflow/sdk/workflow';

export const recordReceipt = defineActivity<[orderId: string], string>('orders.record-receipt');

export const recordReceiptActivity = implementActivity(recordReceipt, (ctx, orderId) => {
  return `${ctx.info.workflowId ?? 'unknown'}/${ctx.info.runId ?? 'unknown'}:${orderId}`;
});
```

</TabItem>
</Tabs>

クライアントからの開始は両方の ID を保持するハンドルを返し、どの SDK でも既存の
ワークフロー ID に対するハンドルを作成できます。
[ワークフローのステータス](./workflow-status.md#read-a-runs-status)を参照してください。
