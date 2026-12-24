---
sidebar_position: 18
title: メッセージストリーム
description: Durable Workflow Server でワークフローに順序付きで重複排除されたメッセージを追加し、Worker の再起動や continue-as-new をまたいで、Go、PHP、Python、Rust、TypeScript のワークフローコードでバッチとして受信します。
tags:
  - message-streams
  - workflows
  - continue-as-new
  - AI
keywords:
  - メッセージストリーム
  - ワークフローの受信箱
  - 順序付きのワークフローメッセージ
  - 繰り返し届くワークフローメッセージ
---

import Tabs from '@theme/Tabs';
import TabItem from '@theme/TabItem';

# メッセージストリーム {#message-streams}

メッセージストリームは、ワークフロー上の名前付きで順序付きの受信箱です。プロデューサーは
それぞれ固有のメッセージ ID を持つメッセージを追加し、ワークフローコードはそれらを順番に、
バッチとして受信します。Server は位置を割り当て、重複を取り除き、ワークフローが
continue-as-new した場合でも、ストリーム内でのワークフローの読み取り位置を保持します。
チャットのやり取り、別のシステムからのイベント、人間からの返信のように、繰り返し届く一連の
入力にはストリームを使ってください。単一のイベントには[シグナル](./signals.md)を、送信側が
結果を必要とする場合は[更新](./updates.md)を使ってください。

メッセージストリームは、ワークフローへの入力を運びます。ワークフローからの出力を読み手に
公開するには、[ワークフローストリーム](../polyglot/workflow-streams.md)を使ってください。

## Server が記録するものと拒否するもの {#what-the-server-records-and-refuses}

メッセージは
`POST /api/workflows/{workflowId}/message-streams/{streamName}/messages` で追加します。
ボディには `message_id` と、`input` としてメッセージの引数を含めます。ストリームは
一つの実行ではなく、ワークフロー ID に属します。

Server はメッセージを受け付けると、次のことを行います。

- 1 から始まる、ストリームの次の位置をメッセージに与えます。
- 同じトランザクションで、それをワークフローの現在の実行への配信として記録し、実行を
  起こします。
- `202` と、`outcome: "accepted"`、`position`、ストリームの `cursor_position` で応答します。

Server はカーソル、つまりワークフローが消費した最大の位置を保持します。ワークフローコードが
バッチを受信すると、Worker の次の完了でカーソルが進み、Server は `MessageCursorAdvanced`
イベントを記録します。位置、保留中のメッセージ、カーソル、開いている待機はデータベースの行
なので、Worker の入れ替えや Server の再起動の後も残ります。

ストリーム内にすでにある `message_id` での追加は、再び配信されません。

| 追加 | 結果 |
| --- | --- |
| 同じ `message_id`、同じペイロード | `200`、`outcome: "duplicate"`、元の位置。再び配信されるものはありません。 |
| 同じ `message_id`、異なるペイロード | `409`、`reason: "message_identity_conflict"`、元の位置。 |

次の場合、Server は追加を拒否します。

| 拒否 | ステータスと `reason` |
| --- | --- |
| その ID のワークフローが名前空間に存在しない。 | `404`、`instance_not_found` |
| ワークフローの現在の実行が閉じている。 | `409`、`run_not_active` |
| ストリーム名が、`A-Z`、`a-z`、`0-9`、`.`、`_`、`:`、`-` からなる 1～128 文字ではない。 | `422` と `stream_name` |
| `message_id` がない、または同じ文字の集合からなる 1～191 文字ではない。 | `422` と `message_id` |
| 実行がすでにメッセージを含めて `pending_signal_count` 個の未適用シグナルを保持している、またはメッセージが `payload_size` より大きい。 | `409`、`structural_limit_exceeded` と `limit_kind`（`pending_signal_count` または `payload_size`）、`current_value`、`configured_limit`、`message`。[構造上の制限](../constraints/structural-limits.md#pending-signals-and-updates)を参照 |

メッセージは予約名 `__durable_workflow_message_stream` を持つシグナルとして運ばれるため、
保留中のシグナルの制限にはメッセージも数えられ、クライアントはその名前を通常のシグナルとして
送信できません。ワークフローコードはストリームを宣言しません。

`GET /api/workflows/{workflowId}/message-streams` はワークフローのストリームを一覧表示し、
`.../message-streams/{streamName}` は一つのストリームを表示します。各エントリには
`last_position`、`cursor_position`、`pending_count`、開いている待機があればその待機、重複した
追加と不正な追加の件数、最後の追加の結果とメッセージ ID が含まれます。診断情報には
ペイロードは含まれません。

## メッセージを追加して受信する {#append-and-receive-messages}

各例では、`order-events` ストリームから最大 10 件のメッセージを受信し、ID が
`order-event:77` のメッセージを一つ追加します。

<Tabs groupId="sdk-language">
<TabItem value="go" label="Go" default>

```go
package orders

import (
	"context"

	dw "go.durable-workflow.com/sdk"
	"go.durable-workflow.com/sdk/client"
	"go.durable-workflow.com/sdk/workflow"
)

type OrderEvent struct {
	SKU      string `json:"sku"`
	Quantity int    `json:"quantity"`
}

type Received struct {
	MessageID string `json:"message_id"`
	Position  int64  `json:"position"`
}

var OrderEvents = dw.MessageStream[OrderEvent]("order-events")

var OrderInbox = dw.Workflow[dw.Unit, []Received]("orders.message-inbox")

func orderInbox(ctx workflow.Context, _ dw.Unit) ([]Received, error) {
	// Waits for at least one message, then returns up to ten in position order.
	messages, err := workflow.ReceiveMessages(ctx, OrderEvents, 10)
	if err != nil {
		return nil, err
	}
	received := make([]Received, 0, len(messages))
	for _, message := range messages {
		received = append(received, Received{MessageID: message.MessageID, Position: message.Position})
	}
	return received, nil
}

func appendEvent(ctx context.Context, sdk *client.Client) error {
	handle, err := client.SelectWorkflow[[]Received](ctx, sdk, "order-1042")
	if err != nil {
		return err
	}
	appended, err := client.AppendMessage(ctx, handle, OrderEvents, "order-event:77", OrderEvent{SKU: "sku-1", Quantity: 2})
	if err != nil {
		return err
	}
	_ = appended.Position // appended.Duplicate is true for a repeated message ID
	return nil
}
```

`workflow.ReceiveMessage` は一つのメッセージを返します。各 `workflow.Message` には
`MessageID`、`Position`、型付きの `Input` があります。受信には、`message_streams` を公開する
Server と、ペイロードの `Protector` を持たない Worker が必要です。そうでない場合、受信は
ワークフロータスクを `message_streams_unavailable` で失敗させます。Go ドキュメントの
[メッセージストリーム](https://go.durable-workflow.com/sdk/workflow/#ReceiveMessage)を参照してください。

</TabItem>
<TabItem value="php" label="PHP">

```php
<?php

use DurableWorkflow\Attribute\Workflow;
use DurableWorkflow\Client;
use DurableWorkflow\Worker\MessageStreamMessage;
use DurableWorkflow\Worker\WorkflowContext;

final class OrderInboxWorkflow
{
    #[Workflow('orders.message-inbox')]
    public function run(WorkflowContext $context): array
    {
        // Waits for at least one message, then returns up to ten in position order.
        $messages = $context->messageStream('order-events')->receive(maxItems: 10);

        return array_map(
            static fn (MessageStreamMessage $message): array => [
                'message_id' => $message->messageId,
                'position' => $message->position,
            ],
            $messages,
        );
    }
}

$client = new Client(
    baseUri: getenv('DURABLE_WORKFLOW_SERVER_URL'),
    token: getenv('DURABLE_WORKFLOW_AUTH_TOKEN'),
);

$receipt = $client->appendMessageStream(
    'order-1042',
    'order-events',
    'order-event:77',
    [['sku' => 'sku-1', 'quantity' => 2]],
);
```

`receiveOne()` は単一のメッセージを返します。各 `MessageStreamMessage` には `messageId`、
`position`、`arguments` があります。ワークフローハンドルの `appendMessage()` は、そのハンドルが
指すワークフローにメッセージを追加します。PHP SDK ドキュメントの
[Message streams](https://php.durable-workflow.com/build/message-streams/)を参照して
ください。

</TabItem>
<TabItem value="python" label="Python">

```python
from durable_workflow import Client, workflow


@workflow.defn(name="orders.message-inbox")
class OrderInbox:
    def run(self, ctx: workflow.WorkflowContext):
        # Waits for at least one message, then returns up to ten in position order.
        messages = yield from ctx.message_stream("order-events").receive(10)
        return [{"message_id": m.message_id, "position": m.position} for m in messages]


async def append(client: Client) -> None:
    receipt = await client.append_message_stream(
        "order-1042", "order-events", "order-event:77", args=[{"sku": "sku-1", "quantity": 2}],
    )
    print(receipt["outcome"], receipt["position"])
```

`receive()` はジェネレーターなので、ワークフローコードは `yield from` で呼び出します。各
`MessageStreamMessage` には `message_id`、`position`、`arguments` があります。
ワークフローハンドルの `append_message()` は、そのハンドルが指すワークフローにメッセージを
追加します。

</TabItem>
<TabItem value="rust" label="Rust">

```rust
use durable_workflow::{json, Client, Worker};

fn register(worker: &mut Worker) {
    worker.register_workflow("orders.message-inbox", |ctx, _input| async move {
        let stream = ctx.message_stream("order-events")?;
        // Waits for at least one message, then returns up to ten in position order.
        let messages = stream.receive(10).await?;
        let received: Vec<_> = messages
            .iter()
            .map(|message| json!({"message_id": message.message_id, "position": message.position}))
            .collect();
        Ok(json!(received))
    });
}

async fn append(client: &Client) -> durable_workflow::Result<()> {
    let receipt = client
        .append_message_stream("order-1042", "order-events", "order-event:77", json!([{"sku": "sku-1", "quantity": 2}]))
        .await?;
    println!("{} {}", receipt["outcome"], receipt["position"]);
    Ok(())
}
```

`ctx.message_stream()` はストリーム名を確認し、`receive(max_items)` は最初のメッセージを
待ちます。各メッセージには `message_id`、`position`、引数があります。Rust SDK リファレンスの
[`MessageStream`](https://docs.rs/durable-workflow/latest/durable_workflow/struct.MessageStream.html)を
参照してください。

</TabItem>
<TabItem value="typescript" label="TypeScript">

```ts title="message-inbox.ts"
import type { Client } from '@durable-workflow/sdk/client';
import { defineWorkflow } from '@durable-workflow/sdk/workflow';

export const orderInbox = defineWorkflow('orders.message-inbox', async (ctx) => {
  // Waits for at least one message, then returns up to ten in position order.
  const messages = await ctx.messageStream('order-events').receive(10);
  return messages.map((message) => ({ messageId: message.messageId, position: message.position }));
});

export async function append(client: Client): Promise<void> {
  const receipt = await client.handle('order-1042').appendMessage('order-events', 'order-event:77', { sku: 'sku-1', quantity: 2 });
  console.log(receipt.outcome, receipt.position); // receipt.duplicate is true for a repeated message ID
}
```

`ctx.messageStream()` はストリーム名を確認し、`receive(maxItems)` は最初のメッセージを
待ち、`receiveOne()` は単一のメッセージを返します。各 `MessageStreamMessage` には
`messageId`、`position`、`args` があります。受信は単独で await し、`ctx.all()` や
`ctx.race()` のメンバーにはできません。`handle.appendMessage(stream, messageId, ...args)` は、
`outcome`、`position`、`cursorPosition` を持つ `MessageAppendReceipt` を返します。
TypeScript API リファレンスの[`MessageStream`](https://typescript.durable-workflow.com/api/sdk/workflow/MessageStream/)を
参照してください。

</TabItem>
</Tabs>

## バッチで受信する {#receive-in-batches}

一回の受信では、1～100 件のメッセージを要求します。

- 保留中のメッセージがある場合は、最大件数まで位置の順に直ちに返します。
- 保留中のメッセージがない場合は、Worker が待機を記録し、ワークフローは次の追加で起こされる
  まで休止します。その後、届いたものを返します。
- 各メッセージは一度だけ返されます。リプレイは履歴から同じバッチを返すため、代わりの Worker
  も同じステップで同じメッセージを見ます。

ワークフローがアクティビティを実行している間に届いたメッセージは、次の受信まで保留状態のまま
残ります。各ワークフロータスクの履歴とペイロードが小さく保たれるバッチサイズを選んで
ください。

## Continue-as-new {#continue-as-new}

ストリームはワークフロー ID に属するため、プロデューサーは実行をまたいで同じルートに追加し
続けます。実行が continue-as-new すると、Server はその実行が消費した各ストリームについて、
ペイロードを含まないカーソルのチェックポイントを記録し、実行が消費していなかったメッセージを
位置の順に新しい実行へ配信します。消費済みのメッセージは古い実行の履歴に残ります。新しい
実行の最初の受信は、次の未消費のメッセージを返します。
[新しい実行への継続](./continue-as-new.md)を参照してください。

多くのメッセージを処理するワークフローは、およそ 500 件ごとに新しい実行へ継続してください。
[履歴の使用量上限](./continue-as-new.md#history-budget)を参照してください。

## ストリームのコードを安全に変更する {#stream-upgrades}

ストリーム名は、ワークフローとそのプロデューサーとの間の契約の一部です。

- 開いている実行がストリームを読み取っている間は、その名前を維持してください。新しい名前で
  追加されたメッセージは、古いコードが決して読み取らないストリームで待ち続けます。
- メッセージの形は、開いているすべての実行が読み取れるように保ってください。
  [シグナルのペイロード](./signals.md#evolve-a-signal-payload)と同じく、位置引数を変更する
  代わりに、マップ引数に省略可能なフィールドを追加してください。
- 受信は記録されるワークフローのステップです。受信の追加、削除、移動は開いている実行の
  リプレイを変えるため、その変更は[バージョニング](./versioning.md)で切り替えてください。
- デプロイの前に、古いコードが記録した履歴に対して変更をテストしてください。
  [テスト](../testing.md)を参照してください。

既存の組み込み型 Laravel アプリケーションは、
[Laravel パッケージからの移行](/docs/laravel-adoption/)に従ってこれらの呼び出しに
移行します。
