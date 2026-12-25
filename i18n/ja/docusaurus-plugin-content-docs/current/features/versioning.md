---
sidebar_position: 15
title: 実行が開いている間にワークフローを変更する
description: すでに開いている実行を壊さずに、新しいワークフローコードをデプロイする方法を説明します。安全な変更、バージョンマーカーが必要な変更、リプレイテスト、古いコードの削除方法を、Go、PHP、Python、Rust、TypeScript で扱います。
tags:
  - versioning
  - testing
  - deployments
keywords:
  - ワークフローのバージョニング
  - ワークフロー入力の変更
  - patched
  - getVersion
  - 段階的パッチ
  - リプレイテスト
---

import Tabs from '@theme/Tabs';
import TabItem from '@theme/TabItem';

# 実行が開いている間にワークフローを変更する {#versioning}

実行は何か月も開いたままになることがあります。Worker は実行を続けるとき、ワークフローコードを最初から実行し直し、各ステップを記録済みの履歴と比較します。そのため、新しいコードは、履歴を書いたコードと同じステップを同じ順序で実行しなければなりません。また、古いコードが書いた入力と結果はどこでも変換されないため、新しいコードがそれらを読めなければなりません。

ある変更がすべての新しい実行でうまく動いても、開いている実行を止めてしまうことがあります。

Server や SDK の新しいバージョンも、こうした実行に影響します。[何か月も待つワークフロー](../deployment.md#long-waits)を読んでください。

## 変更ごとに必要なこと {#decide}

ステップとは、アクティビティ、タイマー、子ワークフロー、待機のことです。

| 変更 | 対応 |
| --- | --- |
| 入力フィールド、または末尾の引数を追加する | 既定値を設定します。 |
| 入力フィールドの名前を変える | [両方の名前を読み取ります](#example)。 |
| 入力フィールドを削除する | 読み取りをやめます。 |
| 位置引数を削除または並べ替える | 行わないでください。記録済みの値が誤ったパラメーターに入ってしまいます。古い引数はそのまま残して無視します。 |
| フィールドの型や単位を変える | 新しい名前のフィールドを追加し、名前の変更として扱います。 |
| アクティビティの結果にフィールドを追加する | 既定値を指定して読み取ります。 |
| ステップを追加、削除、並べ替え、置き換える | [`patched()` を使います](#example)。 |
| タイマーの遅延、タイムアウト、リトライポリシー、タスクキューなど、ステップのオプションを変える | そのまま変更できます。実行がすでに開始したステップは、以前のオプションを保ちます。 |
| 子ワークフローに別のワークフロー ID を付ける | `patched()` を使います。 |
| アクティビティに渡す内容を変える | Go では `patched()` を使います。ほかの SDK では、すでにそのステップを過ぎた実行は、記録済みの結果を保ちます。 |
| アクティビティの入力や結果の意味を変える | 新しい名前のアクティビティを追加し、`patched()` でどちらかを選びます。 |
| ワークフローの大部分を書き直す | [新しいワークフロー型を使います](#new-type)。 |

次の試行を待っているアクティビティも、古い入力を保ったまま、新しい Worker で実行されることがあります。

## 例：フィールド名を変え、ステップを追加する {#example}

このワークフローのバージョン 1 は、`amount` を持つ注文を受け取り、請求していました。バージョン 2 ではこのフィールドを `amount_cents` と呼び、請求の前に不正チェックを行います。開いている実行の入力には古い名前が使われており、請求がすでに済んでいる可能性もあります。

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

ポインターを使うと、フィールドがあったかどうかがわかります。単なる `int` では、フィールドがない場合に `0` と読み取られます。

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

`patched()` は、その答えを履歴に記録します。新しい実行には true を返し、このチェックができる前にこの地点を過ぎた実行には false を返します。答えは、実行が何度リプレイされても変わりません。変更ごとに、`orders.fraud-check` のような新しい変更 ID を使ってください。

新しいフィールド名に `0` のような既定値を設定しないでください。古い注文が金額ゼロで処理され、エラーも報告されません。

## 記録した実行で変更をテストする {#test}

バージョン 1 で完了した実行を保存します。

```bash
dw workflow:history-export "$WORKFLOW_ID" "$RUN_ID" --output-file=replay/order-1042.json
```

このテストは、その記録に対して新しいコードを実行します。Server は不要で、アクティビティも呼び出しません。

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

        // Throws NonDeterministicWorkflow when a step or its arguments differ from the recording.
        $result = (new Replayer($codec))->replay(
            fn (WorkflowContext $context, array $order) => (new ProcessOrderWorkflow())->run($context, $order),
            $export['history_events'],
            $codec->decodeEnvelope($export['payloads']['arguments']['data']),
            'orders',
        );

        // Replay doesn't compare the final result, so the test does.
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

    # Raises NonDeterministicReplayError when a step or its arguments differ from the recording.
    outcome = Replayer(workflows=[ProcessOrder]).replay(export)

    # Replay doesn't compare the final result, so the test does.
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
    // Compares each step, its arguments and the final result with the recording. Contacts no Server.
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
import { replay } from '@durable-workflow/sdk/testing';
import { processOrder } from './process-order.ts';

test('a recorded order still replays', async () => {
  const run = JSON.parse(await readFile('replay/order-1042.json', 'utf8'));

  // Compares each step, its arguments and the final result with the recording.
  const result = await replay(processOrder, run);
  assert.equal(result.outcome, 'completed', JSON.stringify(result));
});
```

</TabItem>
</Tabs>

テストが失敗するのを確かめるには、`patched()` の条件を外して、不正チェックが常に実行されるようにします。すると、記録では `orders.charge` があるところで、ワークフローが `orders.check-fraud` を要求したと報告されます。

| SDK | 異なるステップ | 異なるアクティビティ引数 | 異なる最終結果 | 開いている実行を受け付ける |
| --- | --- | --- | --- | --- |
| Go | はい | はい | はい | いいえ |
| PHP | はい | はい | テストで比較します | はい |
| Python | はい | はい | テストで比較します | はい |
| Rust | はい | はい | はい | はい |
| TypeScript | はい | はい | はい | はい |

意図して変更した引数をテストが報告する場合は、そのアクティビティの名前、またはワークフローが別のワークフローに送るシグナルの名前を指定します。稼働中の Worker でも引数を比較できます。既定で比較するのは Go だけで、引数が異なると実行をブロックします。代わりに警告を受け取るには、次のように設定します。

| SDK | テストで変更を受け入れる | 稼働中の Worker で警告する |
| --- | --- | --- |
| Go | `worker.ReplayOptions{AcceptChangedArguments: []string{"orders.charge"}}` | `worker.Config{ChangedArguments: worker.ChangedArgumentsWarn}` |
| PHP | `acceptChangedArguments: ['orders.charge']` | `changedArguments: ChangedArguments::Warn` |
| Python | `Replayer(..., accept_changed_arguments=["orders.charge"])` | `Worker(..., changed_arguments="warn")` |
| Rust | `env.accept_changed_arguments(["orders.charge"])` | `worker.changed_arguments(ChangedArguments::Warn)` |
| TypeScript | `replay(processOrder, run, { acceptChangedArguments: ['orders.charge'] })` | `new Worker({ ..., changedArguments: 'warn' })` |

この設定では、Worker はそのステップをログに記録し、記録済みの結果を使って続行します。どの SDK にも、ほかに「off」と「block」の値があります。「block」では、コードが再び合うまで[実行が止まります](#blocked-run)。

一つの記録がカバーするのは、その実行がたどった経路だけです。開いている実行がたどりうる経路ごとに、一つずつ保存してください。古いバージョンに戻す前には、新しいバージョンの記録を使って古いコードをテストします。

## 変更をデプロイする {#deploy-order}

デプロイ中は新旧の Worker が並行して動き、どちらの Worker もあらゆる実行を受け取る可能性があります。そのため、入力は次の順序で変更します。

1. 新旧両方の入力を読み取れる Worker をデプロイします。
2. 古い Worker がすべてなくなったら、新しい入力を送り始めます。
3. 古い入力を持つ開いている実行がなくなったら、そのためのコードを削除します。

新しいステップにも同じ問題があります。新しい Worker が新しい分岐に進めた実行を、古い Worker は続けられません。新しい Worker を起動する前に古い Worker を止めるか、段階的パッチを使ってください。

### 段階的パッチ {#staged-patches}

段階的パッチを使うと、指示するまで、どの実行も新しい分岐を通りません。Server がそれを許可するのは、タスクキューで稼働中のすべての Worker がその変更を知っている場合だけです。

まず、すべての Server ノードで `DW_WORKFLOW_TURN_ENROLLMENT=true` を設定します。段階的パッチを使えるのは、その後に開始した実行だけです。

1. **Worker の設定に変更 ID を指定**し、ワークフローには `patched()` を残します。

   | SDK | 設定 |
   | --- | --- |
   | Go | `worker.Config{SupportedPatchIDs: []string{"orders.fraud-check"}}` |
   | PHP | `Worker::create($client, 'orders', supportedPatchIds: ['orders.fraud-check'])` |
   | Python | `Worker(client, task_queue="orders", supported_patch_ids=["orders.fraud-check"])` |
   | Rust | `Worker::new(client, "orders").supported_patch_ids(&["orders.fraud-check"])?` |
   | TypeScript | `new Worker({ taskQueue: 'orders', supportedPatchIds: ['orders.fraud-check'] })` |

2. オペレータートークンを使い、タスクキューに**変更を登録**します。

   ```bash
   curl -fsS -X POST "$DURABLE_WORKFLOW_SERVER_URL/api/task-queues/orders/staged-workflow-patches" \
     -H "Authorization: Bearer $DW_OPERATOR_TOKEN" \
     -H "X-Namespace: default" \
     -H "X-Durable-Workflow-Control-Plane-Version: 2" \
     -H "Content-Type: application/json" \
     -d '{"change_id": "orders.fraud-check"}'
   ```

3. **新しい Worker をデプロイします。** 同じアドレスに `GET` を送ると、キューのすべてのワークフロー Worker がこの変更を指定するまでは `unready`、その後は `inactive` と表示されます。この段階では、すべての実行が引き続き古い分岐を通ります。
4. **有効化します。** 同じ `POST` を `.../staged-workflow-patches/activate` に送ります。以後、初めてこの変更に到達した実行は新しい分岐を通ります。この操作は取り消せません。

変更を知らない Worker に戻すと、新しい判断は再び古い分岐になります。すでに判断が済んだ実行は、変更を知っている Worker を待つため、それらが終わるまで一つは動かし続けてください。

## 古い分岐を削除する {#check-version-usage}

まず、古い分岐を必要とする開いている実行がないことを確認します。

```bash
dw workflow:version-usage orders.process orders.fraud-check --min-version=1
```

**legacy** と **unknown** がどちらもゼロになれば、古い分岐を削除できます。unknown は、答えが記録されていない実行です。変更ができる前にその地点を過ぎたか、まだ到達していません。

| 場所 | 方法 |
| --- | --- |
| Waterline | **Version usage** ページ。 |
| CLI | `dw workflow:version-usage <workflow-type> <change-id> --min-version=N`。`--state`、`--limit`、`--namespace`、`--json` を指定できます。 |
| Server API | `GET /api/workflow-version-usage` |
| Go | `c.WorkflowVersionUsage(ctx, client.VersionUsageOptions{WorkflowType: "orders.process", ChangeID: "orders.fraud-check", MinVersion: 1})` |
| PHP | `$client->workflowVersionUsage('orders.process', 'orders.fraud-check', 1)` |
| Python | `await client.workflow_version_usage("orders.process", "orders.fraud-check", 1)` |
| Rust | `client.workflow_version_usage(VersionUsageOptions::new("orders.process", "orders.fraud-check", 1)).await?` |
| TypeScript | クライアントのメソッドはありません。CLI または Server API を使ってください。 |

### `patched()` を置き換える {#deprecate-patch}

古い分岐を削除し、`patched()` があった場所に `deprecatePatch()` を置きます。これにより、履歴に答えが残っている実行をリプレイできます。そうした実行が一つも開いていない状態になれば削除できます。それまでは残しておいてください。

| SDK | 呼び出し |
| --- | --- |
| Go | `workflow.DeprecatePatch(ctx, "orders.fraud-check")` |
| PHP | `$context->deprecatePatch('orders.fraud-check');` |
| Python | `yield ctx.deprecate_patch("orders.fraud-check")` |
| Rust | `ctx.deprecate_patch("orders.fraud-check")?;` |
| TypeScript | `await ctx.deprecatePatch('orders.fraud-check');` |

段階的パッチの場合は、`deprecatePatch()` がある間、Worker の設定に変更 ID を残しておきます。

### 複数のバージョンがある変更 {#get-version}

同じ箇所をもう一度変更するときは、`getVersion()` を使います。コードがサポートする最も古いバージョンと最も新しいバージョンを渡すと、実行すべきバージョンが返されます。新しい実行は最も新しいバージョンを受け取ります。最初の変更より前にこの地点を過ぎた実行は `-1` を受け取ります。

| SDK | 呼び出し |
| --- | --- |
| Go | `version, err := workflow.GetVersion(ctx, "orders.pricing", workflow.DefaultVersion, 2)` |
| PHP | `$version = $context->getVersion('orders.pricing', -1, 2);` |
| Python | `version = yield ctx.get_version("orders.pricing", -1, 2)` |
| Rust | `let version = ctx.get_version("orders.pricing", -1, 2)?;` |
| TypeScript | `const version = await ctx.getVersion('orders.pricing', DEFAULT_VERSION, 2);` |

この二つの間にあるすべてのバージョンの分岐を残してください。最も古い分岐をなくすには、`--min-version` に新しい最小値を指定して同じ確認をした後、最小値を上げます。

## 新しいワークフロー型を使う {#new-type}

ほとんどのステップが変わる場合、バージョンマーカーを使うとコードが追いにくくなります。`orders.process.v2` のような二つ目のワークフローを、最初のものと並べて登録してください。

1. 両方の型を登録する Worker をデプロイします。
2. 新しい実行を新しい型で開始します。
3. 古い型の開いている実行がなくなったら、古い型を削除します。

[continue-as-new](./continue-as-new.md) を使うワークフローは、空の履歴からやり直します。新しい実行にはバージョンマーカーがなく、新しい分岐を通りますが、その入力は古いコードから渡されます。すべてのワークフローが新しいコードで継続するまで、古い入力も読み取れるようにしておいてください。

## 実行が新しいコードに付いていけない場合 {#blocked-run}

実行は止まり、履歴は変わらないまま開いた状態になります。Waterline には「Replay blocked」と表示されます。コードの位置と次に試す時刻は、Waterline と `dw workflow:describe <workflow-id>` で確認できます。

**対処方法:** その実行をリプレイできるコードをデプロイします。古いコードか、`patched()` の呼び出しを加えた新しいコードです。その後、実行は自動的に再開します。Server は長くても 5 分おきに繰り返し試し、新しい Worker が起動するとおよそ 1 分以内に試します。すぐに試すには `dw workflow:repair <workflow-id>` を実行します。

実行がブロックされている間に届いたシグナルは失われません。実行が制限時間付きで待機している場合、制限時間より前に届いたシグナルは有効です。

ワークフローコードの例外は事情が異なり、実行を失敗として終了させることがあります。たとえば Python では、古い注文に対して `order["amount_cents"]` が `KeyError` を投げます。リプレイテストはこれも見つけます。失敗した実行を、最後に成功したステップからやり直す方法は、[Redrive](../failures-and-recovery.md#redrive) を参照してください。同じワークフローコードが必要なので、変更をデプロイする前に行ってください。
