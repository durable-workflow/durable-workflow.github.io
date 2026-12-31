---
sidebar_position: 3
title: 更新
description: Durable Workflow Server で実行中のワークフローに更新を送信して結果を受け取る方法を、Go、PHP、Python、Rust、TypeScript の更新ハンドラーとバリデーター、Server の受け付けと拒否のルールとともに説明します。
tags:
  - commands
  - updates
keywords:
  - ワークフローの更新
  - 更新のバリデーター
  - リクエスト・レスポンス型のワークフロー
---

import Tabs from '@theme/Tabs';
import TabItem from '@theme/TabItem';
import SdkSupport from '@site/src/components/SdkSupport';

# 更新 {#updates}

更新は、名前付きの入力を実行中のワークフローに送り、結果を返します。Server が更新を記録し、
Worker がそれを実行に適用し、呼び出し元はハンドラーの結果を待つことも、後で読み取ることも
できます。開いている注文に品目を追加する場合のように、ワークフローが入力を受け付けて適用した
ことを呼び出し元が知る必要がある場合は更新を使ってください。受領だけで十分な場合は
[シグナル](./signals.md)を、状態を変更せずに読み取るには[クエリ](./queries.md)を使って
ください。

## Server が記録するものと拒否するもの {#what-the-server-records-and-refuses}

更新は、[コントロールプレーン](../polyglot/server-api-reference.md#workflow-commands)の
`POST /api/workflows/{workflowId}/update/{updateName}` です。宛先は現在の実行です。実行を
指定する形式の `/api/workflows/{workflowId}/runs/{runId}/update/{updateName}` は、その実行が
現在の実行である間だけ受け付けられます。ボディには次のものを含めます。

| フィールド | 意味 |
| --- | --- |
| `input` | 更新の引数。 |
| `request_id` | [コマンドキー](#recover-after-an-uncertain-response)。更新にバリデーターがある場合は必須です。 |
| `wait_for` | `accepted`（既定）は、更新が記録された時点で応答します。`completed` はハンドラーの結果も待ちます。 |
| `wait_timeout_seconds` | `completed` の待機が続く時間で、1～60 秒です。既定値は `DW_V2_UPDATE_WAIT_COMPLETION_TIMEOUT_SECONDS` の 10 秒です。 |

更新は次の段階を経て、それぞれが実行の履歴に記録されます。

1. **受け付け。** Server は、更新コマンド、ステータスが `accepted` の更新レコード、
   `UpdateAccepted` イベントを一つのトランザクションで記録します。レスポンスには
   `update_id` が含まれます。
2. **適用。** Server は、ワークフローの次のタスクで更新を Worker に渡し、`UpdateApplied` を
   記録します。Worker はハンドラーを実行します。
3. **完了または失敗。** Server は、ハンドラーの結果とともに `UpdateCompleted` を記録するか、
   ハンドラーの失敗を記録します。ハンドラーが失敗しても失敗するのは更新だけで、実行は
   開いたままです。

レスポンスの `update_status` は `accepted`、`completed`、`failed`、`rejected` のいずれかです。
完了した更新は `200` と `result` で応答します。受け付けられた更新、またはタイムアウトした
`completed` の待機は `202` で応答します。結果は後で
`GET /api/workflows/{workflowId}/updates/{updateId}` で読み取ってください。このルートも同じ
`wait_for` と `wait_timeout_seconds` のクエリパラメーターを受け取ります。失敗した更新は `422` と
失敗メッセージ、および `failure_type` に入るその型で応答します。

次の場合、Server は更新を拒否します。

| 拒否 | ステータス、`reason`、`outcome` |
| --- | --- |
| その ID のワークフローが名前空間に存在しない。 | `404`、`instance_not_found` |
| リクエストが、もう現在の実行ではない実行を指定している。 | `409`、`historical_run_command_rejected` |
| 実行の最初のワークフロータスクを、まだどの Worker も終えていない（continue-as-new の直後も同じ）。何も記録されません。更新をもう一度送ってください。 | `409`、`contract_pending`、`retryable: true` 付き |
| 現在の実行が閉じている。 | `409`、`run_not_active`、`rejected_not_active` |
| 実行に記録された契約がその更新名を宣言していない。 | `404`、`unknown_update`、`rejected_unknown_update` |
| 引数が更新の宣言されたパラメーターと一致しない。 | `422`、`invalid_update_arguments`、`rejected_invalid_arguments` と `validation_errors` |
| 実行がすでに `pending_update_count` 個の受け付け済みの更新を保持している、または引数が `payload_size` より大きい。 | `409`、`structural_limit_exceeded`。[構造上の制限](../constraints/structural-limits.md#pending-signals-and-updates)を参照 |
| 更新のバリデーターが拒否した。 | `422`、`update_validator_rejected`、`rejected_invalid_arguments`。[バリデーター](#validate-updates-before-acceptance)を参照 |
| 更新にバリデーターがあり、リクエストに `request_id` がない。 | `422`、`update_validation_request_id_required` |
| `request_id` がすでに別のコマンドを指している。 | `409`、`request_id_conflict` |

拒否された更新は、ステータス `rejected` と `UpdateRejected` イベントを持ちます。リプレイは
そのイベントを無視し、ハンドラーは実行されず、ワークフローは起こされません。

実行を完了させるワークフロータスクの実行中に受け付けられた更新は、シグナルと同じく、実行が
閉じる前に一度の配信の機会を得ます。そのハンドラーが実行され、呼び出し元は結果を受け取ります。
実行が失敗、キャンセル、終了した時点で、受け付け済みでまだ適用されていない更新は、失敗として
閉じられます。実行が continue-as-new すると、Worker がまだ適用していない受け付け済みの更新は、
コマンドの順序で新しい実行に移ります。

## 更新を処理して送信する {#handle-and-send-an-update}

各例では、`add-note` 更新を通じて開いている注文にメモ書きを追加します。バリデーターは、Server が
受け付ける前に空のメモ書きを拒否し、クライアントはリクエスト ID を付けて更新を送信し、結果を
待ちます。

<Tabs groupId="sdk-language">
<TabItem value="go" label="Go" default>

```go
package orders

import (
	"context"
	"errors"
	"strings"

	dw "go.durable-workflow.com/sdk"
	"go.durable-workflow.com/sdk/client"
	"go.durable-workflow.com/sdk/worker"
	"go.durable-workflow.com/sdk/workflow"
)

type Order struct{ ID string }

type Note struct{ Text string }

type notesKey struct{}

var (
	CollectOrder = dw.Workflow[Order, []string]("orders.collect")
	AddNote      = dw.Update[Note, int]("add-note")
	CloseOrder   = dw.Signal[dw.Unit]("close")
)

func Register(registry *worker.Registry) error {
	return errors.Join(
		worker.RegisterWorkflow(registry, CollectOrder, func(ctx workflow.Context, order Order) ([]string, error) {
			notes := &[]string{}
			ctx = workflow.WithValue(ctx, notesKey{}, notes)
			if _, err := workflow.AwaitSignal(ctx, CloseOrder); err != nil {
				return nil, err
			}
			return *notes, nil
		}),
		worker.RegisterSignal(registry, CollectOrder, CloseOrder, nil),
		// Runs at the workflow's durable wait and returns the update's result.
		worker.RegisterUpdate(registry, CollectOrder, AddNote, func(ctx workflow.Context, note Note) (int, error) {
			notes := ctx.Value(notesKey{}).(*[]string)
			*notes = append(*notes, note.Text)
			return len(*notes), nil
		}),
		// Runs before the Server accepts the update. An error refuses it.
		worker.RegisterUpdateValidator(registry, CollectOrder, AddNote, func(_ workflow.ReadOnlyContext, note Note) error {
			if strings.TrimSpace(note.Text) == "" {
				return errors.New("note text is required")
			}
			return nil
		}),
	)
}

func AddGiftNote(ctx context.Context, sdk *client.Client) (int, error) {
	handle, err := client.SelectWorkflow[[]string](ctx, sdk, "order-1042")
	if err != nil {
		return 0, err
	}
	update, err := client.StartUpdate(ctx, handle, AddNote, Note{Text: "gift wrap"},
		client.UpdateOptions{RequestID: "order-1042-gift-note"})
	if err != nil {
		return 0, err
	}
	return update.Result(ctx)
}
```

更新ハンドラーはワークフローのコンテキストの値を受け取って変更できますが、永続的な操作は
開始できません。`client.StartUpdate` は更新が受け付けられた時点で返り、`Result` は結果を
待ちます。Go ドキュメントの[更新](https://go.durable-workflow.com/sdk/client/#PrepareUpdate)を参照してください。

</TabItem>
<TabItem value="php" label="PHP">

```php
<?php

use DurableWorkflow\Attribute\Signal;
use DurableWorkflow\Attribute\Update;
use DurableWorkflow\Attribute\UpdateValidator;
use DurableWorkflow\Attribute\Workflow;
use DurableWorkflow\Client;
use DurableWorkflow\Worker\QueryContext;
use DurableWorkflow\Worker\WorkflowContext;

final class OrderNotesWorkflow
{
    #[Workflow('orders.collect')]
    public function run(WorkflowContext $context, string $orderId): array
    {
        $context->waitCondition(
            static fn (): bool => $context->signals('close') !== [],
            key: 'order-closed',
        );

        // Workflow code reads each accepted update's arguments from history.
        return array_map(static fn (array $arguments): string => $arguments[0], $context->updates('add-note'));
    }

    #[Signal('close')]
    public function close(): void
    {
    }

    // Runs once for a newly accepted update and returns its result.
    #[Update('add-note')]
    public function addNote(QueryContext $context, string $text): array
    {
        return ['note' => trim($text)];
    }

    // Runs before the Server accepts the update. Throwing refuses it.
    #[UpdateValidator('add-note')]
    public function validateAddNote(QueryContext $context, string $text): void
    {
        if (trim($text) === '') {
            throw new \InvalidArgumentException('Note text is required.');
        }
    }
}

$client = new Client(
    baseUri: getenv('DURABLE_WORKFLOW_SERVER_URL'),
    token: getenv('DURABLE_WORKFLOW_AUTH_TOKEN'),
);

$result = $client->updateWorkflow(
    'order-1042',
    'add-note',
    ['gift wrap'],
    requestId: 'order-1042-gift-note',
);
```

`#[Update]` ハンドラーは、`QueryContext` から更新の結果を計算します。ワークフローコードは、
受け付けられた各更新の引数を `$context->updates()` を通じて参照します。`updateWorkflow()` は
既定で完了を待ち、`updateOutcome()` は保存した更新を後で読み取ります。PHP ドキュメントの
[更新のバリデーター](https://php.durable-workflow.com/build/messages/#refuse-an-update-before-its-accepted)と
[受け付けられた更新を後で読み取る](https://php.durable-workflow.com/build/messages/#apply-a-tracked-update)を参照して
ください。

</TabItem>
<TabItem value="python" label="Python">

```python
from durable_workflow import Client, workflow


@workflow.defn(name="orders.collect")
class OrderNotes:
    def __init__(self) -> None:
        self.notes: list[str] = []
        self.closed = False

    @workflow.signal("close")
    def close(self) -> None:
        self.closed = True

    # Changes the replayed state and returns the update's result.
    @workflow.update("add-note")
    def add_note(self, text: str) -> int:
        self.notes.append(text.strip())
        return len(self.notes)

    # Runs before the Server accepts the update. Raising refuses it.
    @add_note.validator
    def validate_add_note(self, text: str) -> None:
        if not text.strip():
            raise ValueError("note text is required")

    def run(self, ctx: workflow.WorkflowContext, order_id: str):
        yield ctx.wait_condition(lambda: self.closed, key="order-closed")
        return self.notes


async def add_gift_note(client: Client) -> int:
    receipt = await client.update_workflow(
        "order-1042",
        "add-note",
        args=["gift wrap"],
        wait_for="completed",
        request_id="order-1042-gift-note",
    )
    return receipt["result"]
```

`@workflow.update` メソッドは、シグナルメソッドと同じくワークフローインスタンスの状態を変更し、
結果を返します。`update_workflow()` は、`wait_for="completed"` を渡さない限り受け付けだけを
待ちます。Python SDK ドキュメントの
[シグナル、クエリ、更新](https://python.durable-workflow.com/guides/messages/)を参照して
ください。

</TabItem>
<TabItem value="rust" label="Rust">

```rust
use durable_workflow::{json, wait_condition, Client, QueryContext, UpdateRejection, Value, Worker};

fn register(worker: &mut Worker) -> durable_workflow::Result<()> {
    worker.register_workflow("orders.collect", |ctx, _input| async move {
        let closed = ctx.clone();
        wait_condition!(ctx, "order-closed", move || Ok(!closed.signals("close")?.is_empty())).await?;
        // Workflow code reads each accepted update's arguments from history.
        let notes: Vec<Value> = ctx.updates("add-note")?.into_iter().map(|arguments| arguments[0].clone()).collect();
        Ok(json!(notes))
    });
    worker.declare_workflow_signal::<()>("orders.collect", "close")?;
    // Runs once for a newly accepted update and returns its result.
    worker.register_update("orders.collect", "add-note", |_ctx: QueryContext, args| async move {
        Ok(json!({"note": args[0]}))
    });
    // Runs before the Server accepts the update. A rejection refuses it.
    worker.register_update_validator("orders.collect", "add-note", |_ctx: QueryContext, args: Value| {
        if args[0].as_str().is_none_or(|text| text.trim().is_empty()) {
            return Err(UpdateRejection::new("note text is required").with_validation_error("text", "is required"));
        }
        Ok(())
    });
    Ok(())
}

async fn add_gift_note(client: &Client) -> durable_workflow::Result<()> {
    let result = client
        .update_workflow("order-1042", "add-note", ["gift wrap"], Some("order-1042-gift-note"))
        .await?;
    println!("{result}");
    Ok(())
}
```

更新ハンドラーは `QueryContext` から結果を計算し、ワークフローコードは受け付けられた更新を
`ctx.updates()` で読み取ります。`update_workflow()` は完了を待ち、
`update_workflow_receipt()` は `update_id` を含む受領を返します。Rust ドキュメントの
[ワークフローの更新](https://rust.durable-workflow.com/durable_workflow/guide/messages/index.html)と
[更新のバリデーター](https://rust.durable-workflow.com/durable_workflow/guide/messages/index.html#refuse-an-update-before-it-is-accepted)を参照してください。

</TabItem>
<TabItem value="typescript" label="TypeScript">

```ts title="updates.ts"
import { Client } from '@durable-workflow/sdk/client';
import { defineSignal, defineUpdate, defineWorkflow } from '@durable-workflow/sdk/workflow';

export const addNote = defineUpdate<[text: string], number>('add-note');
export const closeOrder = defineSignal<[]>('close');

export const collectOrder = defineWorkflow(
  'orders.collect',
  async (ctx, orderId: string) => {
    const notes: string[] = [];
    ctx.setUpdateHandler(
      addNote,
      (text) => {
        notes.push(text.trim());
        return notes.length;
      },
      {
        // Runs before the Server accepts the update. Throwing refuses it.
        validator: (text) => {
          if (text.trim() === '') {
            throw new Error('note text is required');
          }
        },
      },
    );
    await ctx.waitForSignal(closeOrder);
    return notes;
  },
  { signals: [closeOrder], updates: [addNote], updateValidators: [addNote] },
);

const client = new Client({
  endpoint: process.env.DURABLE_WORKFLOW_SERVER_URL ?? 'http://localhost:8080',
  token: process.env.DURABLE_WORKFLOW_AUTH_TOKEN,
});
const noteCount = await client
  .handle<string[]>('order-1042')
  .update(addNote, ['gift wrap'], { requestId: 'order-1042-gift-note' });
```

ハンドラーはワークフローの変数を変更し、結果を返します。async にできますが、永続的な呼び出しを
await することはできません。`handle.update()` は完了を待ち、リクエスト ID を渡さなかった場合は
ランダムなリクエスト ID を送信します。TypeScript API リファレンスの
[`ctx.setUpdateHandler()`](https://typescript.durable-workflow.com/api/sdk/workflow/WorkflowContext/#setupdatehandler)を参照してください。

</TabItem>
</Tabs>

## 受け付け前に更新を検証する {#validate-updates-before-acceptance}

バリデーターがないと、ビジネスルールに反する更新も受け付けられ、その後でハンドラーが失敗します。
呼び出し元は、不正なリクエストと失敗した操作を区別できません。バリデーターは、Server が
リクエストを記録する前にそれを拒否します。

実行の契約がその更新のバリデーターを宣言している場合、Server は更新を直接受け付けません。
Server は次のことを行います。

1. 宣言された引数を確認し、`request_id` を必須とします。
2. 更新の検証タスクを実行のタスクキューに置き、呼び出し元は最大
   `DW_UPDATE_VALIDATION_TIMEOUT` 秒（既定は 10）待ちます。
3. 検証のサポートを公開している Worker に実行をリプレイさせ、バリデーターだけを呼び出させます。
4. バリデーターが承認すれば更新を受け付け、そうでなければ拒否を記録します。

バリデーターは、コミット済みの履歴から再構築された状態を読み取ります。受け付けられたもののまだ
適用されていない更新は、バリデーターからは見えません。バリデーターは永続的な操作を開始できず、
ワークフローの状態に加えた変更は破棄されます。バリデーターは履歴に記録されず、リプレイ中に
実行されることもないため、決定性に影響しません。

検証の応答が届かない場合は、何も受け付けられません。

| 問題 | ステータスと `reason` |
| --- | --- |
| 更新を検証できる稼働中の Worker がない。 | `409`、`update_validator_worker_unavailable`、`update_validation_capability_unsupported`、`update_validator_worker_incompatible` のいずれか |
| 時間内に、どの Worker もタスクを取得しなかったか、Worker が応答しなかった。 | `504`、`update_validation_task_not_claimed` または `update_validation_execution_timeout` |
| バリデーターが拒否以外の理由で失敗した。 | `409`、`update_validation_failed` |

これらは同じリクエスト ID で再試行してください。`504` の後も検証は続き、再試行には、
遅れて届いたものも含めてその回答が返ります。拒否された更新はリクエスト ID を保持します。
同じ引数で再試行すると、バリデーターを再実行せずに、記録された拒否が返ります。引数を変える
場合は、新しいリクエスト ID を使ってください。

バリデーターを記述できる SDK：<SdkSupport feature="update_validators" />。

| SDK | バリデーター |
| --- | --- |
| Go | `worker.RegisterUpdateValidator` |
| PHP | `#[UpdateValidator]` または `Worker::registerUpdateValidator()` |
| Python | `@add_note.validator` のような更新ハンドラーの `.validator`、または `@workflow.update_validator` |
| Rust | `register_update_validator` |
| TypeScript | `setUpdateHandler()` の `validator`。`updateValidators` に列挙します |

## 応答が不確かな場合に回復する {#recover-after-an-uncertain-response}

受け付け、ハンドラーの結果、外部のビジネス上の効果は、それぞれ別の事実です。呼び出し元の
タイムアウトによって、受け付けられた更新が実行中のまま残ることがあり、応答が失われると、
すでに記録された結果が見えなくなることがあります。新しい更新が後で拒否されても、元の更新の
結果はわかりません。

`order-1042-gift-note` のように、論理的な更新ごとに一つのリクエスト ID を選び、送信前に
ワークフロー ID、元の実行 ID、更新名とともに保存してください。応答が失われた後は、同じキーで
同じ更新を再送します。

- Server は、`update_id` を含む元の受領を `retained: true` とともに返し、何も記録しません。
  実行が閉じた後や continue-as-new した後でも、再試行は元の更新を返します。新しい実行で
  新しい更新を受け付けることはありません。
- 同じキーで更新名、引数、宛先の実行が異なる場合は、`409` と `request_id_conflict` で
  拒否されます。何も記録されません。
- キーは 1～255 文字の Unicode 文字列で、完全一致で比較されます。キーのない更新は常に
  新しい更新です。

`update_id` を保存してある場合は、再送する代わりに
`GET /api/workflows/{workflowId}/runs/{runId}/updates/{updateId}` で結果を読み取ってください。
各 SDK にそのための呼び出しがあります。
[シグナルと更新のコマンドキー](../polyglot/server-api-reference.md#command-keys)を参照して
ください。結果は、実行の詳細が保持されている間は読み取れます。
[履歴の保持期間](../retention.md)によってそれらが削除されると、キーは
忘れられ、同じリクエスト ID で新しい更新が受け付けられます。証拠がなければ結果は不明のままです。
効果が起きなかったという意味ではありません。

### ビジネス上の効果を守る {#protect-the-business-effect}

リクエスト ID は更新を一度だけ受け付けさせます。支払いのような外部の効果を一度だけ起こさせる
ものではありません。

1. 更新を送信する前に、`tenant-1:charge:invoice-123` のようなアプリケーションの操作キーと
   その意図を保存してください。回復の間もそのキーを再利用します。
2. 効果を適用するアクティビティでは、そのキーに一意制約を設け、効果の結果を同じ
   トランザクションで保存してください。同じ意図の重複には保存した結果を返し、異なる意図は
   拒否します。
3. 外部のプロバイダーには、その冪等キーを使うか、照合を伴うアウトボックスを使ってください。
4. 応答が不確かだった場合は、再び行動する前に、操作の記録、更新の結果、プロバイダーの記録を
   照合してください。

[実行保証](../constraints/execution-guarantees.md)を参照してください。
既存の組み込み型 Laravel アプリケーションは、
[Laravel パッケージからの移行](/docs/laravel-adoption/)に従ってこれらの呼び出しに
移行します。
