---
sidebar_position: 9
title: テスト
description: Go、PHP、Python、Rust、TypeScript で、Server なし、開発用 Server、デプロイ前に記録された実行のリプレイという 3 つの方法でワークフローをテストします。
tags:
  - testing
  - replay
  - operations
keywords:
  - ワークフローのテスト
  - リプレイテスト
  - 履歴のエクスポート
  - 開発用 Server
  - 非決定性
---

import Tabs from '@theme/Tabs';
import TabItem from '@theme/TabItem';

# テスト {#testing}

テストには 3 つの種類があり、それぞれ見つかる誤りが異なります。

1. **[Server なし。](#test-without-a-server)** アクティビティをフェイクに置き換え、ワークフローの分岐と結果をミリ秒単位で確認します。
2. **[開発用 Server を使う。](#test-against-a-development-server)** 1 つ目の方法ではできないことを、実際の Worker を動かして確認します。
3. **[リプレイ。](#replay-before-deployment)** 変更したワークフローコードをデプロイする前に、開いている実行がそのコードで続行できることを確認します。

## Server なしでテストする {#test-without-a-server}

どの例も同じワークフローをテストします。このワークフローは、`orders.charge` アクティビティで注文の代金を請求し、領収書を返します。

<Tabs groupId="sdk-language">
<TabItem value="go" label="Go" default>

```go
package orders

import (
	"context"
	"testing"
	"time"

	dw "go.durable-workflow.com/sdk"
	"go.durable-workflow.com/sdk/worker"
	"go.durable-workflow.com/sdk/workflow"
)

type Order struct {
	ID     string
	Amount int
}

var (
	ChargeOrder = dw.Workflow[Order, string]("orders.charge-order")
	Charge      = dw.Activity[Order, string]("orders.charge")
)

func chargeOrder(ctx workflow.Context, order Order) (string, error) {
	return workflow.CallActivity(ctx, Charge, order)
}

func TestChargeOrder(t *testing.T) {
	var registry worker.Registry
	if err := worker.RegisterWorkflow(&registry, ChargeOrder, chargeOrder); err != nil {
		t.Fatal(err)
	}
	fakeCharge := func(_ context.Context, order Order) (string, error) {
		return "receipt-" + order.ID, nil
	}
	if err := worker.RegisterActivity(&registry, Charge, fakeCharge); err != nil {
		t.Fatal(err)
	}
	start := time.Date(2026, 12, 1, 9, 0, 0, 0, time.UTC)
	run, err := worker.RunWorkflowInProcess(t.Context(), &registry, ChargeOrder, Order{ID: "1042", Amount: 4200}, start)
	if err != nil {
		t.Fatal(err)
	}
	if run.Result != "receipt-1042" {
		t.Fatalf("result = %q", run.Result)
	}
	if err := worker.ReplayExport(t.Context(), &registry, run.History); err != nil {
		t.Fatal(err)
	}
}
```

テストは独自の時計を持つため、1 日のタイマーでも待ち時間はありません。何がいつ起きるかは、呼び出しの中で指定します。最後の引数に `worker.InProcessSignal(Approve, Approval{By: "ada"}, time.Hour)` を渡すと、ワークフローの時間で 1 時間後にシグナルが届きます。`worker.InProcessCancellation` は実行をキャンセルし、`worker.InProcessChild` は子ワークフローの結果を与えます。待機を終わらせるものがない場合は、ワークフローが何を待っているかがエラーに示されます。

最後の数行では実行をリプレイし、[リプレイできないコード](./polyglot/go.md#replay-safe-code)を見つけます。並列に実行するテストには、それぞれ専用の `Registry` を与えてください。すべてのオプションは [Go ドキュメント](https://go.durable-workflow.com/sdk/worker/#RunWorkflowInProcess)にあります。

</TabItem>
<TabItem value="php" label="PHP">

```php
<?php

use DurableWorkflow\Attribute\Activity;
use DurableWorkflow\Attribute\Workflow;
use DurableWorkflow\Client;
use DurableWorkflow\Testing\InMemoryTransport;
use DurableWorkflow\Testing\WorkerTestHarness;
use DurableWorkflow\Worker;
use DurableWorkflow\Worker\ActivityContext;
use DurableWorkflow\Worker\WorkflowContext;
use PHPUnit\Framework\TestCase;

final class ChargeOrder
{
    #[Workflow('orders.charge-order')]
    public function run(WorkflowContext $context, string $orderId, int $amount): string
    {
        return $context->activity('orders.charge', [$orderId, $amount]);
    }
}

final class PaymentActivities
{
    #[Activity('orders.charge')]
    public function charge(ActivityContext $context, string $orderId, int $amount): string
    {
        return "receipt-{$orderId}";
    }
}

final class ChargeOrderTest extends TestCase
{
    public function testChargesTheOrder(): void
    {
        $client = new Client('http://test', transport: new InMemoryTransport());
        $harness = new WorkerTestHarness(
            Worker::create($client, 'orders')->register(ChargeOrder::class, PaymentActivities::class),
        );

        $harness->assertWorkflowEmits('orders.charge-order', 'schedule_activity', ['1042', 4200]);
        self::assertSame('receipt-1042', $harness->runActivity('orders.charge', ['1042', 4200]));
    }
}
```

`assertWorkflowEmits()` は、ワークフローが次に進むステップを確認します。それより後のステップを確認するには、そこまでの履歴を `runWorkflow()` に渡します。`runActivity()`、`runQuery()`、`runUpdate()` は、それぞれのメソッドを直接呼び出します。ワークフローを開始したりシグナルを送ったりするコードのテストには、`WorkflowClientFake` を使います。PHP ドキュメントの [Testing](https://php.durable-workflow.com/build/testing/) を参照してください。

</TabItem>
<TabItem value="python" label="Python">

```python
from durable_workflow import workflow
from durable_workflow.testing import WorkflowEnvironment


@workflow.defn(name="orders.charge-order")
class ChargeOrder:
    def run(self, ctx, order_id, amount):
        return (yield ctx.schedule_activity("orders.charge", [order_id, amount]))


def test_charge_order():
    env = WorkflowEnvironment()
    env.register_activity("orders.charge", lambda order_id, amount: "receipt-" + order_id)
    assert env.execute_workflow(ChargeOrder, "1042", 4200) == "receipt-1042"
```

テストは独自の時計を持つため、1 日のタイマーでも待ち時間はありません。何がいつ起きるかは、実行の前に指定します。`env.signal("approve", ["ada"], after=3600)` と書くと、ワークフローの時間で 1 時間後にシグナルが届きます。`env.cancel(after=60)` は実行をキャンセルし、`env.register_child_workflow_result` は子ワークフローの結果を設定します。待機を終わらせるものがない場合は、ワークフローが何を待っているかがエラーに示されます。Python SDK ドキュメントの[テスト](https://python.durable-workflow.com/guides/testing/#without-a-server)を参照してください。

</TabItem>
<TabItem value="rust" label="Rust">

```rust
use durable_workflow::{Result, json, testing::{WorkflowEnvironment, WorkflowHistory}};

#[tokio::test]
async fn charges_the_order() -> Result<()> {
    let mut env = WorkflowEnvironment::new()?;
    env.register_workflow("orders.charge-order", |ctx, input| async move {
        ctx.activity("orders.charge", input).await
    });
    env.mock_activity("orders.charge", |_, input| async move {
        Ok(json!(format!("receipt-{}", input[0].as_str().unwrap_or_default())))
    });

    assert_eq!(env.run_workflow("orders.charge-order", json!(["1042", 4200])).await?, json!("receipt-1042"));

    let history = WorkflowHistory::from_export(env.last_history().unwrap().export())?;
    assert!(env.replay(&history)?.completed);
    Ok(())
}
```

テストは独自の時計を持つため、1 日のタイマーでも待ち時間はありません。何がいつ起きるかは、実行の前に指定します。`env.signal_after(Duration::from_secs(3600), "approve", json!(["ada"]))?` と書くと、ワークフローの時間で 1 時間後にシグナルが届きます。`env.cancel_after` は実行をキャンセルし、`env.mock_child_workflow` は子ワークフローの結果を与えます。待機を終わらせるものがない場合は、ワークフローが何を待っているかがエラーに示されます。例の最後の数行では実行をリプレイし、[リプレイできないコード](./polyglot/rust.md#rust-determinism-rules)を見つけます。

`WorkflowEnvironment::from_worker(worker)` は、Worker に登録したワークフローとアクティビティを引き継ぎます。Rust ドキュメントの [Testing](https://rust.durable-workflow.com/durable_workflow/guide/testing/index.html) を参照してください。

</TabItem>
<TabItem value="typescript" label="TypeScript">

```ts title="charge-order.test.ts"
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { WorkflowTestEnvironment } from '@durable-workflow/sdk/testing';
import { defineActivity, defineWorkflow } from '@durable-workflow/sdk/workflow';

const charge = defineActivity<[orderId: string, amount: number], string>('orders.charge');
const chargeOrder = defineWorkflow('orders.charge-order', async (ctx, orderId: string, amount: number) => ctx.activity(charge, orderId, amount));

test('charges the order', async () => {
  const env = new WorkflowTestEnvironment();
  env.mockActivity(charge, (_ctx, orderId) => `receipt-${orderId}`);
  const handle = await env.start(chargeOrder, { args: ['1042', 4200] });
  assert.equal(await handle.result(), 'receipt-1042');
});
```

`WorkflowTestEnvironment` は、ワークフローとその子ワークフローを一つのプロセスの中で実行し、タイマーとリトライの遅延を飛ばします。ハンドルはシグナル、クエリ、更新、キャンセルを送ります。実装もフェイクもないアクティビティがあると、テストは失敗します。TypeScript API リファレンスの[`WorkflowTestEnvironment`](https://typescript.durable-workflow.com/api/sdk/testing/WorkflowTestEnvironment/)を参照してください。

</TabItem>
</Tabs>

## 開発用 Server でテストする {#test-against-a-development-server}

クエリ、更新、アクティビティの制限時間、Worker セッション、スコープのキャンセル、異なる言語の Worker 同士の連携には、Server が必要です。

`dw server:start-dev` を使うと、Docker なしで Server を起動できます。すべてのテストの前に一度だけ起動し、クライアントと Worker の接続先に指定して、最後に停止します。

```bash
dw server:start-dev --port=0 --data-dir="$(mktemp -d)"
```

`--port=0` を指定すると、空いているポートを使い、アドレスを表示します。トークンは `dev-token` です。毎回新しいデータディレクトリを使うと、テストから以前の実行は見えません。[すべてのオプション](./polyglot/cli.mdx#server-start-dev)

Go では、`workflowtest` モジュールがこの作業を代わりに行い、テストごとに Server を起動します。Go ガイドに[完全なテスト](./polyglot/go.md#testing)があります。

## デプロイまたはロールバックの前にリプレイする {#replay-before-deployment}

リプレイでは、記録された実行の履歴に対して新しいワークフローコードを動かします。アクティビティは実行されません。コードが記録と異なるステップに進むと、テストは失敗し、そのステップを示します。本番環境では、適合するコードをデプロイするまで、その実行はこのステップで止まります。これを起こさずにコードを変更する方法は、[実行が開いている間にワークフローを変更する](./features/versioning.md)で説明しています。

### 履歴を集める {#collect-histories}

Server から実行をエクスポートします。

```bash
dw workflow:history-export "$WORKFLOW_ID" "$RUN_ID" --output-file="replay/$RUN_ID.json"
```

リトライがあったもの、シグナルを受け取ったもの、制限時間が過ぎたものなど、異なる経路をたどった実行を選んでください。リプレイで確認されるのは、それらの実行がたどったステップだけです。ファイルはテストと一緒に保管し、CI でリプレイを実行してください。ロールバックの前には、新しいコードの実行も古いコードでリプレイしてください。

- Go SDK でリプレイできるのは、閉じた実行だけです。
- [保持期間](./retention.md#export-before-pruning)の設定によって履歴が削除された実行は、リプレイできません。そのエクスポートには `history_complete: false` と記録されます。
- アクティビティが原因のリストを伴って失敗した場合、その実行には[別のエクスポート形式](./failures-and-recovery.md#cause-chain-export)が必要です。
- 大きなペイロードを[外部ストレージ](./features/external-payload-storage.md)に保存している場合、リプレイからそのペイロードにアクセスできる必要があります。

### 各 SDK でリプレイする {#service-sdk-replay}

<Tabs groupId="sdk-language">
<TabItem value="go" label="Go" default>

```go
package orders

import (
	"os"
	"testing"

	"go.durable-workflow.com/sdk/worker"
)

func TestReplayRecordedRuns(t *testing.T) {
	var registry worker.Registry
	if err := worker.RegisterWorkflow(&registry, ChargeOrder, chargeOrder); err != nil {
		t.Fatal(err)
	}
	if err := worker.ReplayDirectory(t.Context(), &registry, os.DirFS("replay")); err != nil {
		t.Fatal(err)
	}
}
```

`worker.ReplayDirectory` は、ディレクトリ内のすべてのファイルをリプレイします。ステップが異なる場合のエラーは `*worker.ShapeMismatch` で、記録されたステップ、新しいステップ、コードの行を含みます。continue-as-new で継続した実行には、[`worker.ReplayContinuation`](https://go.durable-workflow.com/sdk/worker/#ReplayContinuation) を使います。

</TabItem>
<TabItem value="php" label="PHP">

```php
<?php

use DurableWorkflow\Codec\AvroPayloadCodec;
use DurableWorkflow\Exception\NonDeterministicWorkflow;
use DurableWorkflow\Worker;
use DurableWorkflow\Worker\Replayer;
use DurableWorkflow\Worker\ReplayResult;

function replayRecordedRun(Worker $worker, string $exportPath): ReplayResult
{
    $export = json_decode(file_get_contents($exportPath), true);
    $codec = new AvroPayloadCodec();

    try {
        return (new Replayer($codec))->replay(
            $worker->registeredHandler('workflow', 'orders.charge-order'),
            $export['history_events'],
            $codec->decodeEnvelope($export['payloads']['arguments']['data']),
            $worker->taskQueue,
        );
    } catch (NonDeterministicWorkflow $divergence) {
        throw new RuntimeException('Replay diverged: '.$divergence->getMessage(), previous: $divergence);
    }
}
```

アプリケーションで使っているペイロードコーデックを使ってください。ステップが異なる場合は `NonDeterministicWorkflow` が発生し、その `workflowSource()` がファイルと行を示します。`Replayer::replayPortableHistory()` は `Client::exportPortableWorkflowHistory()` のエクスポートを受け取り、変更されていないことも確認します。PHP ドキュメントの [Testing](https://php.durable-workflow.com/build/testing/) を参照してください。

</TabItem>
<TabItem value="python" label="Python">

```python
import json
from pathlib import Path

from durable_workflow import Replayer


def test_replay_recorded_runs():
    replayer = Replayer(workflows=[ChargeOrder])
    for path in sorted(Path("replay").glob("*.json")):
        replayer.replay(json.loads(path.read_text()))
```

ステップが異なる場合は `NonDeterministicReplayError` が発生します。`verify_replay()` は、例外の代わりに、関数、ファイル、行を含むレポートを返します。Python SDK ドキュメントの[本番履歴に対するリプレイテスト](https://python.durable-workflow.com/guides/testing/#replay-a-recorded-run)を参照してください。

</TabItem>
<TabItem value="rust" label="Rust">

```rust
use durable_workflow::testing::{WorkflowEnvironment, WorkflowHistory};

pub fn replay_recorded_run(env: &WorkflowEnvironment, path: &str) -> Result<(), Box<dyn std::error::Error>> {
    let export = serde_json::from_slice(&std::fs::read(path)?)?;
    let history = WorkflowHistory::from_export(export)?;
    let report = env.replay(&history)?;
    assert!(report.completed);
    Ok(())
}
```

ステップが異なる場合は `Error::NonDeterministicReplay` が返り、そのステップ、記録された内容、現在のコードの動作を示します。まだ開いている実行のエクスポートでは `report.completed` が `false` になるため、その行を省いてください。Rust ドキュメントの [Testing](https://rust.durable-workflow.com/durable_workflow/guide/testing/index.html) を参照してください。

</TabItem>
<TabItem value="typescript" label="TypeScript">

```ts title="replay-charge-order.ts"
import { readFile } from 'node:fs/promises';
import { replay } from '@durable-workflow/sdk/testing';
import { defineActivity, defineWorkflow } from '@durable-workflow/sdk/workflow';

const charge = defineActivity<[orderId: string, amount: number], string>('orders.charge', {
  startToCloseTimeout: 30,
});

export const chargeOrder = defineWorkflow('orders.charge-order', async (ctx, orderId: string, amount: number) => {
  return await ctx.activity(charge, orderId, amount);
});

const run = JSON.parse(await readFile('replay/order-1042.json', 'utf8'));
const result = await replay(chargeOrder, run);
if (result.outcome === 'nondeterminism') {
  throw new Error(result.nondeterminism.message);
}
```

ステップが異なる場合、`outcome` は `nondeterminism` になり、メッセージが記録されたステップを示します。`replay()` には、`WorkflowHandle.history()` の戻り値も渡せます。TypeScript API リファレンスの[`replay()`](https://typescript.durable-workflow.com/api/sdk/testing/)を参照してください。

</TabItem>
</Tabs>

## 遅延を含むテストを高速に保つ {#keeping-delay-tests-fast}

Server を使わない場合、タイマーとリトライの間隔に待ち時間はありません。開発用 Server は実際に待機し、その長さは常に整数秒です。100 ms は 1 秒になります。そのため、遅延はワークフローの入力または設定にして、テストでは短くしてください。テストプロセスの時計を変えても、Server の時計は変わりません。

## 関連項目 {#see-also}

- [障害と復旧](./failures-and-recovery.md)
- [実行が開いている間にワークフローを変更する](./features/versioning.md)
- [停止せずに Worker と Server をデプロイする](./polyglot/worker-build-id-rollout.md)
