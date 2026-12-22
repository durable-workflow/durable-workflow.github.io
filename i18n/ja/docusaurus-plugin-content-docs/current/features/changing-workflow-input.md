---
sidebar_position: 15.5
title: ワークフローの入力を安全に変更する
description: 実行が開いている間に、ワークフローの入力、ステップ、アクティビティの結果を追加、改名、削除する方法。安全な変更、バージョンマーカーが必要な変更、新しいワークフロー型が必要な変更と、Go、PHP、Python、Rust、TypeScript のリプレイテストを説明します。
tags:
  - versioning
  - payloads
  - testing
keywords:
  - change workflow input
  - schema evolution
  - rename a workflow argument
  - patched
  - replay test
---

import Tabs from '@theme/Tabs';
import TabItem from '@theme/TabItem';

# ワークフローの入力を安全に変更する {#change-workflow-input-safely}

実行は、開始時の入力と、完了した各ステップの結果を保持します。新しいコードをデプロイしても、
そのデータは変換されません。古いコードが書いたものを、新しいコードが読み取る必要があります。

そのため、新しい実行ではすべて正しく動く変更でも、すでに開いている実行を壊すことがあります。

## 変更ごとに必要なこと {#decide}

ステップとは、アクティビティ、タイマー、子ワークフロー、または待機のことです。

| 変更 | 対応 |
| --- | --- |
| 入力フィールド、または末尾の引数を追加する | 既定値を付けます。 |
| 入力フィールドの名前を変える | [両方の名前を読み取ります](#example)。 |
| 入力フィールドを削除する | 読み取りをやめます。開いている実行にはまだ残っていますが、問題はありません。 |
| 位置引数を削除する、または並べ替える | 行わないでください。記録済みの値が別のパラメーターに入ってしまいます。古い引数はそのまま残し、無視してください。 |
| フィールドの型や単位を変える | 新しい名前のフィールドを追加し、名前の変更として扱います。 |
| アクティビティの結果にフィールドを追加する | 既定値を付けて読み取ります。 |
| ステップを追加、削除、並べ替え、または置き換える | [`patched()` を使います](#example)。 |
| タイマーの待ち時間を変える | `patched()` を使います。 |
| アクティビティに渡す内容を変える | Go では `patched()` を使います。ほかの SDK では、そのステップを過ぎた実行は記録済みの結果を使い続けます。 |
| 入力の意味を変える、またはワークフローの大部分を書き直す | [新しいワークフロー型を使います](#new-type)。 |

## 例: フィールド名を変え、ステップを追加する {#example}

このワークフローのバージョン 1 は、`amount` を持つ注文を受け取って請求していました。バージョン 2 では
フィールド名が `amount_cents` になり、請求の前に不正チェックを行います。すでに開いている実行は、
入力に古い名前を持ち、請求がすでに済んでいることもあります。

コードは両方の名前を読み取ります。新しいステップは `patched()` の内側にあります。`patched()` は、
このステップができる前にこの地点を通過した実行に対して false を返します。

<Tabs groupId="sdk-language">
<TabItem value="go" label="Go" default>

```go title="process_order.go"
package orders

import (
	dw "go.durable-workflow.com/sdk"
	"go.durable-workflow.com/sdk/workflow"
)

type Order struct {
	ID          string `json:"id"`
	AmountCents *int   `json:"amount_cents,omitempty"`
	Amount      *int   `json:"amount,omitempty"` // the old name, in recorded runs
}

type Charge struct {
	OrderID string `json:"order_id"`
	Cents   int    `json:"cents"`
}

type Receipt struct {
	Number string `json:"number"`
	Cents  int    `json:"cents"`
}

var (
	ProcessOrder = dw.Workflow[Order, Receipt]("orders.process")
	checkFraud   = dw.Activity[Charge, bool]("orders.check-fraud")
	charge       = dw.Activity[Charge, string]("orders.charge")
)

func processOrder(ctx workflow.Context, order Order) (Receipt, error) {
	cents := order.AmountCents
	if cents == nil {
		cents = order.Amount
	}
	payment := Charge{OrderID: order.ID, Cents: *cents}

	if workflow.Patched(ctx, "orders.fraud-check") {
		if _, err := workflow.CallActivity(ctx, checkFraud, payment); err != nil {
			return Receipt{}, err
		}
	}
	number, err := workflow.CallActivity(ctx, charge, payment)
	if err != nil {
		return Receipt{}, err
	}
	return Receipt{Number: number, Cents: payment.Cents}, nil
}
```

ポインターを使うと、フィールドがあったかどうかが分かります。通常の `int` では、存在しない
フィールドが `0` として読み取られます。

</TabItem>
<TabItem value="php" label="PHP">

```php title="src/ProcessOrderWorkflow.php"
<?php

use DurableWorkflow\Attribute\Workflow;
use DurableWorkflow\Worker\WorkflowContext;

final class ProcessOrderWorkflow
{
    #[Workflow('orders.process')]
    public function run(WorkflowContext $context, array $order): array
    {
        // Recorded runs have the old name, 'amount'.
        $payment = [
            'order_id' => $order['id'],
            'cents' => $order['amount_cents'] ?? $order['amount'],
        ];

        if ($context->patched('orders.fraud-check')) {
            $context->activity('orders.check-fraud', [$payment]);
        }
        $number = $context->activity('orders.charge', [$payment]);

        return ['number' => $number, 'cents' => $payment['cents']];
    }
}
```

</TabItem>
<TabItem value="python" label="Python">

```python title="process_order.py"
from durable_workflow import workflow


@workflow.defn(name="orders.process")
class ProcessOrder:
    def run(self, ctx, order):
        # Recorded runs have the old name, "amount".
        cents = order["amount_cents"] if "amount_cents" in order else order["amount"]
        payment = {"order_id": order["id"], "cents": cents}

        if (yield ctx.patched("orders.fraud-check")):
            yield ctx.schedule_activity("orders.check-fraud", [payment])
        number = yield ctx.schedule_activity("orders.charge", [payment])
        return {"number": number, "cents": cents}
```

</TabItem>
<TabItem value="rust" label="Rust">

```rust title="src/lib.rs"
use durable_workflow::{json, Error, Worker};
use serde::{Deserialize, Serialize};

#[derive(Deserialize)]
struct Order {
    id: String,
    #[serde(alias = "amount")] // the old name, in recorded runs
    amount_cents: i64,
}

#[derive(Serialize)]
struct Receipt {
    number: String,
    cents: i64,
}

pub fn register(worker: &mut Worker) {
    worker.register_typed_workflow("orders.process", |ctx, order: Order| async move {
        let payment = json!([{ "order_id": order.id, "cents": order.amount_cents }]);

        if ctx.patched("orders.fraud-check")? {
            ctx.activity("orders.check-fraud", payment.clone()).await?;
        }
        let number: String = ctx.activity_typed("orders.charge", payment).await?;
        Ok::<_, Error>(Receipt { number, cents: order.amount_cents })
    });
}
```

</TabItem>
<TabItem value="typescript" label="TypeScript">

```ts title="process-order.ts"
import { defineActivity, defineWorkflow } from '@durable-workflow/sdk/workflow';

// Recorded runs have the old name, `amount`.
type Order = { id: string; amount_cents: number } | { id: string; amount: number };
type Payment = { order_id: string; cents: number };

const checkFraud = defineActivity<[payment: Payment], boolean>('orders.check-fraud');
const charge = defineActivity<[payment: Payment], string>('orders.charge');

export const processOrder = defineWorkflow('orders.process', async (ctx, order: Order) => {
  const cents = 'amount_cents' in order ? order.amount_cents : order.amount;
  const payment = { order_id: order.id, cents };

  if (await ctx.patched('orders.fraud-check')) {
    await ctx.activity(checkFraud, payment);
  }
  const number = await ctx.activity(charge, payment);
  return { number, cents };
});
```

</TabItem>
</Tabs>

新しい名前に `0` のような既定値を付けないでください。古い注文が金額ゼロで処理され、
エラーはどこにも報告されません。

[バージョニング](./versioning.md)に完全なリファレンスがあります。複数のバージョンを持つ変更、
古い分岐の削除、ローリングデプロイを説明しています。

## 記録済みの実行でテストする {#test}

バージョン 1 が完了した実行を保存します。

```bash
dw workflow:history-export "$WORKFLOW_ID" "$RUN_ID" --output-file=replay/order-1042.json
```

このテストは、その記録に対して新しいコードを実行します。Server は不要で、アクティビティも
呼び出しません。

<Tabs groupId="sdk-language">
<TabItem value="go" label="Go" default>

```go title="process_order_test.go"
package orders

import (
	"os"
	"testing"

	"go.durable-workflow.com/sdk/worker"
)

func TestRecordedOrderStillReplays(t *testing.T) {
	var registry worker.Registry
	if err := worker.RegisterWorkflow(&registry, ProcessOrder, processOrder); err != nil {
		t.Fatal(err)
	}
	export, err := os.ReadFile("replay/order-1042.json")
	if err != nil {
		t.Fatal(err)
	}
	// Compares each step, its arguments and the final result with the recording.
	if err := worker.ReplayExport(t.Context(), &registry, export); err != nil {
		t.Fatal(err)
	}
}
```

</TabItem>
<TabItem value="php" label="PHP">

```php title="tests/ProcessOrderReplayTest.php"
<?php

use DurableWorkflow\Codec\AvroPayloadCodec;
use DurableWorkflow\Worker\Replayer;
use DurableWorkflow\Worker\WorkflowContext;
use PHPUnit\Framework\TestCase;

final class ProcessOrderReplayTest extends TestCase
{
    public function test_a_recorded_order_still_replays(): void
    {
        $export = json_decode(file_get_contents('replay/order-1042.json'), true);
        $codec = new AvroPayloadCodec();

        // Throws NonDeterministicWorkflow when a step differs from the recording.
        $result = (new Replayer($codec))->replay(
            fn (WorkflowContext $context, array $order) => (new ProcessOrderWorkflow())->run($context, $order),
            $export['history_events'],
            $codec->decodeEnvelope($export['payloads']['arguments']['data']),
            'orders',
        );

        // Replay doesn't compare the values, so the test does.
        $this->assertSame(
            ['number' => 'receipt-1', 'cents' => 4200],
            $codec->decodeEnvelope($result->commands[0]['result']),
        );
    }
}
```

</TabItem>
<TabItem value="python" label="Python">

```python title="test_process_order.py"
import json
from pathlib import Path

from durable_workflow import Replayer

from process_order import ProcessOrder


def test_a_recorded_order_still_replays():
    export = json.loads(Path("replay/order-1042.json").read_text())

    # Raises NonDeterministicReplayError when a step differs from the recording.
    outcome = Replayer(workflows=[ProcessOrder]).replay(export)

    # Replay doesn't compare the values, so the test does.
    assert outcome.commands[0].result == {"number": "receipt-1", "cents": 4200}
```

</TabItem>
<TabItem value="rust" label="Rust">

```rust title="tests/replay.rs"
use durable_workflow::testing::{WorkflowEnvironment, WorkflowHistory};
use durable_workflow::{Client, Worker};

#[test]
fn a_recorded_order_still_replays() -> Result<(), Box<dyn std::error::Error>> {
    let mut worker = Worker::new(Client::new("http://localhost:8080")?, "orders");
    orders::register(&mut worker);

    let export = serde_json::from_slice(&std::fs::read("replay/order-1042.json")?)?;
    // Compares each step and the final result with the recording. Contacts no Server.
    let report = WorkflowEnvironment::from_worker(worker).replay(&WorkflowHistory::from_export(export)?)?;
    assert!(report.completed);
    Ok(())
}
```

</TabItem>
<TabItem value="typescript" label="TypeScript">

```ts title="process-order.test.ts"
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { test } from 'node:test';
import { fromEnvelope } from '@durable-workflow/sdk';
import { type HistoryEvent, replay } from '@durable-workflow/sdk/testing';
import { processOrder } from './process-order.ts';

test('a recorded order still replays', async () => {
  const run = JSON.parse(await readFile('replay/order-1042.json', 'utf8'));
  // An export calls the field `type`; replay() reads `event_type`.
  const events: HistoryEvent[] = run.history_events.map((event: { type: string }) => ({
    ...event,
    event_type: event.type,
  }));

  // Compares each step and the final result with the recording.
  const result = await replay(processOrder, events, {
    input: [{ id: '1042', amount: 4200 }],
    decodePayload: (payload) => fromEnvelope(payload),
  });
  assert.equal(result.outcome, 'completed', JSON.stringify(result));
});
```

</TabItem>
</Tabs>

失敗する様子を見るには、`patched()` の条件を外して、不正チェックが常に実行されるようにします。
すると、記録には `orders.charge` がある箇所でワークフローが `orders.check-fraud` を要求したと、
テストが報告します。新しい名前だけを読み取り、既定値を `0` にした場合も失敗します。

### テストで検出できること {#what-replay-catches}

| SDK | 異なるステップ | 異なるアクティビティ引数 | 異なる最終結果 | 開いている実行を受け付ける |
| --- | --- | --- | --- | --- |
| Go | はい | はい | はい | いいえ |
| PHP | はい | いいえ | テストで比較します | はい |
| Python | はい | いいえ | テストで比較します | はい |
| Rust | はい | いいえ | はい | はい |
| TypeScript | はい | いいえ | はい | はい |

開いている実行には比較する最終結果がないため、テストの対象は、その実行がすでに行ったステップ
だけです。最終結果に現れない誤った値は、Go 以外のすべての SDK でテストを通過します。そのような値は、
古い入力から始まる[フェイクのアクティビティを使ったテスト](../testing.md#test-without-a-server)で確認してください。

1 つの記録がカバーするのは、その実行が通った経路だけです。開いている実行が通りうる経路ごとに、
記録を 1 つずつ用意してください。

## 新しいワークフロー型を使う {#new-type}

入力の意味が変わる場合や、ほとんどのステップが変わる場合は、マーカーを使うとコードが追いにくく
なります。最初のワークフローと並べて、`orders.process.v2` のような 2 つ目のワークフローを登録します。

1. 両方の型を登録する Worker をデプロイします。
2. 新しい実行を新しい型で開始します。
3. 古い型の実行がすべて閉じたら、古い型を削除します。

## この順序でデプロイする {#deploy-order}

デプロイ中は古い Worker と新しい Worker が並行して動くため、新しい入力で開始された実行を古い Worker が
受け取ることがあります。

1. 古い入力と新しい入力の両方を読み取れる Worker をデプロイします。
2. 古い Worker がなくなったら、新しい入力の送信を始めます。
3. 古い入力を持つ実行がすべて閉じたら、古い入力用のコードを削除します。

`patched()` の内側の新しいステップにも同じ問題があります。新しい分岐に進んだ実行を、古い Worker は
続行できません。これは[段階的パッチ](../polyglot/staged-patches.md)で解決できます。

## Continue-as-new と redrive {#continue-as-new-and-redrive}

**[Continue-as-new](./continue-as-new.md)** は、空の履歴で実行を開始します。古いバージョンマーカーは
なくなるため、新しい実行は新しい分岐に進みます。その入力を書いたのは、直前に動いていたコードです。
すべてのチェーンが新しいコードで継続されるまで、古い入力を読み取れるようにしておいてください。

**[Redrive](../failures-and-recovery.md#redrive)** は、失敗した実行の記録済みステップを再利用するため、
同じワークフローコードが必要です。変更したワークフローコードをデプロイした後は、Server が
`workflow_definition_unavailable_or_changed` で redrive を拒否します。失敗した実行の redrive は、変更を
デプロイする前に行ってください。アクティビティのコードだけを変更した場合、redrive は妨げられません。

## 変更によって開いている実行が壊れた場合 {#recover}

履歴がコードと一致しなくなっても、実行は失われません。入力と履歴はそのままで、開いた状態を保ちますが、
先に進まなくなります。再び動かすには、次のようにします。

1. その実行を読み取れるコード（以前のバージョンなど）をデプロイします。
2. 実行を[修復](../failures-and-recovery.md#repair)し、Server に再試行させます。

   ```bash
   dw workflow:repair "$WORKFLOW_ID"
   ```

ワークフローコード内の例外は別です。例外によって実行が完全に失敗することがあり、その実行は修復でも redrive でも
元に戻せません。たとえば Python では、古い注文に対して `order["amount_cents"]` が `KeyError` を送出します。
リプレイテストはこれも検出します。
