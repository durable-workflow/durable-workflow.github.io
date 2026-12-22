---
sidebar_position: 9
title: テスト
description: Go、PHP、Python、Rust、TypeScript の SDK のテストツールを使い、Durable Workflow のコードを Server なしで、ローカルの開発用 Server に対して、またデプロイ前にエクスポートした履歴をリプレイしてテストする方法を説明します。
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

ワークフローコードは三つのレベルでテストします。

1. **Server なし。** フェイクのアクティビティを使ってワークフローをプロセス内で実行し、その分岐と
   結果をすばやく確認します。
2. **開発用 Server に対して。** 本物の Worker をローカルの Server に対して実行し、Server が何を
   記録し、受け付け、拒否するかを確認します。
3. **リプレイ。** 実際のランからエクスポートした履歴を、デプロイやロールバックの前に候補のコードに
   対してリプレイし、新しいコードが既存のランに対して同じ判断を下すことを証明します。

各レベルは、他のレベルでは見逃す問題を検出します。プロセス内の実行では Server のプロトコルの確認が
行われず、リプレイが対象とするのは、記録されたランが実際に通った経路だけです。

## Server なしでテストする {#test-without-a-server}

各例は同じワークフローをテストします。このワークフローは `orders.charge` アクティビティで注文に
課金し、領収書を返します。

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

`worker.RunWorkflowInProcess` は、仮想時計を使って Worker のリプレイエンジンでワークフローを実行する
ため、タイマーはすぐに完了します。対応しているのは、既定のオプションで成功するアクティビティ、成功
するローカルアクティビティ、逐次的なタイマーです。それ以外のコマンドでは、それまでに記録された履歴と
ともにエラーが返されます。`run.History` は、`worker.ReplayExport` が受け付ける履歴エクスポートです。
並列に実行する各テストには、それぞれ専用の `Registry` を与えてください。Go ドキュメントの
[ワークフローをプロセス内でテストする](https://go.durable-workflow.com/sdk/worker/#RunWorkflowInProcess)を参照し、リプレイに安全で
ない呼び出しを見つけるために CI で [`workflowcheck`](./polyglot/go.md#workflowcheck) を実行して
ください。

</TabItem>
<TabItem value="php" label="PHP">

```php
<?php

use DurableWorkflow\Client;
use DurableWorkflow\Testing\InMemoryTransport;
use DurableWorkflow\Testing\WorkerTestHarness;
use DurableWorkflow\Worker;
use PHPUnit\Framework\TestCase;

final class ChargeOrderWorkflowTest extends TestCase
{
    public function testChargesTheOrder(): void
    {
        $client = new Client('http://durable-workflow.test', transport: new InMemoryTransport());
        $worker = (new Worker($client, 'orders'))
            ->register(ChargeOrderWorkflow::class, PaymentActivities::class);
        $harness = new WorkerTestHarness($worker);

        $harness->assertWorkflowEmits('orders.charge-order', 'schedule_activity', ['1042', 4200]);
        $harness->assertActivityResult('orders.charge', 'receipt-1042', ['1042', 4200]);
    }
}
```

`WorkerTestHarness` は、Server をポーリングせずに、登録済みの Worker のハンドラーを実行します。
`runWorkflow()` は、渡した履歴に対してワークフロータスクを一つ実行し、送信されるはずのコマンドを
返します。`runActivity()`、`runQuery()`、`runUpdate()` はそれぞれのハンドラーを直接呼び出し、いずれ
にも対応する `assert…` メソッドがあります。`WorkflowClientFake` は、アプリケーションコードが
クライアントを通じて送る開始、シグナル、更新を記録します。
[PHP のテストガイド](https://php.durable-workflow.com/build/testing/)を参照してください。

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

`WorkflowEnvironment` は、一つのプロセスの中でワークフローを完了まで進めます。登録した結果や関数から
アクティビティと子ワークフローを解決し、タイマーと副作用をすぐに発火させ、キューに入れたシグナルを
配信し、continue-as-new に従います。結果が登録されていないアクティビティは `KeyError` を送出する
ため、フィクスチャの不足ははっきりと失敗します。`env.runs` は、さらにアサーションを行うために各ランの
履歴を保持します。Python SDK ガイドの[テスト](./polyglot/python.md#testing)を参照してください。

</TabItem>
<TabItem value="rust" label="Rust">

```rust
use durable_workflow::{Result, json, testing::{WorkflowEnvironment, WorkflowHistory}};

pub async fn test_charge_order() -> Result<()> {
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

`testing::WorkflowEnvironment` は、登録したワークフローとアクティビティを、Server なしで現在の
プロセスの中で実行します。`run_activity()` はアクティビティの試行を一つ実行し、`mock_activity()` は
アクティビティを明示的に置き換え、`run_workflow()` はタイマーとリトライの遅延を飛ばしてワークフローを
完了まで実行します。`from_worker(worker)` はアプリケーションの登録を再利用します。シグナル、子、
Worker セッション、continue-as-new、キャンセルには統合テストが必要で、環境はこれらに対して
`Error::Testing` を返します。Rust SDK ガイドの
[オフラインテストとリプレイ](./polyglot/rust.md#offline-testing-and-replay)を参照してください。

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

`WorkflowTestEnvironment` は、ワークフローとその子ワークフローを一つのプロセスの中で実行し、タイマーとリトライの遅延を飛ばします。ハンドルはシグナル、クエリ、更新、キャンセルを送ります。実装もフェイクもないアクティビティがあると、テストは失敗します。TypeScript SDK ガイドの[プロセス内でワークフローをテストする](./polyglot/typescript.md#in-process-tests)を参照してください。

</TabItem>
</Tabs>

## 開発用 Server に対してテストする {#test-against-a-development-server}

`dw server:start-dev` は、同梱の SQLite データベースでローカルの Server を実行し、Docker や別途の
インストールを必要としません。テストの実行ごとに一つ起動し、SDK のクライアントと Worker をそこに
向け、終わったら停止します。

```bash
dw server:start-dev --port=0 --data-dir=./workflow-test-data --token-file=./dev.token
```

`--port=0` は空いているポートを選び、エンドポイントを表示します。テストが互いのワークフローを見ない
よう、実行ごとに新しいデータディレクトリを使ってください。オプションについては
[`dw server:start-dev`](./polyglot/cli-reference.md#local-development-server) を参照してください。

開発用 Server では、プロセス内の実行ではテストできないもの、つまりプロトコルとケイパビリティの確認、
タスクのリースとリトライ、Server の時計によるタイマー、シグナル、更新、子ワークフロー、Worker
セッション、外部ペイロードストレージ、履歴のエクスポートをテストできます。

Go では、`workflowtest` モジュール（`go.durable-workflow.com/sdk/workflowtest` v1.19.16）がテストごとに
その Server を起動します。初回使用時に、固定された CLI 2.39.0（その Server は Native Server 3.74.0）を
ダウンロードして検証し、各テストに空いているループバックのポート、専用のデータディレクトリ、新しい
トークンを与えます。

```go
package orders

import (
	"testing"

	"go.durable-workflow.com/sdk/client"
	"go.durable-workflow.com/sdk/workflowtest"
)

func TestChargeOrderOnServer(t *testing.T) {
	server := workflowtest.StartDevServer(t)
	sdk, err := client.New(client.Config{Endpoint: server.Endpoint(), Token: server.Token()})
	if err != nil {
		t.Fatal(err)
	}
	_ = sdk // Start a worker and the workflow, then check the result.
}
```

`server.ExportHistory(ctx, workflowID, runID)` は、`worker.ReplayExport` 用のランの履歴エクスポートを
返し、`server.Restart(t)` は同じアドレスとデータのまま Server をその場で再起動します。Go SDK ガイドの[開発用 Server でテストする](./polyglot/go.md#testing)を参照してください。

## デプロイまたはロールバックの前にリプレイする {#replay-before-deployment}

リプレイは、アクティビティを一切実行せずに、記録済みの履歴に対して候補のワークフローコードを実行
します。別のアクティビティを呼び出す、アクティビティを別の順序で呼び出すなど、コードが記録とは異なる
判断を下すと、リプレイはそのステップで非決定性を報告します。本番環境のランも、次のワークフロー
タスクで同じように失敗するはずです。コードを決定的に保つルールについては
[ワークフローの制約](./constraints/workflow-constraints.md)を、開いているランがまだリプレイする
コードの変更については[バージョニング](./features/versioning.md)を参照してください。

### 履歴を集める {#collect-histories}

代表的なランを Server からエクスポートします。

```bash
dw workflow:history-export "$WORKFLOW_ID" "$RUN_ID" --output-file="replay/$RUN_ID.json"
```

`GET /api/workflows/{workflowId}/runs/{runId}/history/export` も同じバンドルを返します。候補のコードが
通る可能性のある、アクティビティ、リトライ、シグナル、更新、子ワークフロー、タイマー、バージョン
マーカーの経路を網羅する、開いているランと最近閉じたランを選び、continue-as-new したランは各世代を
保存してください。
Go SDK がリプレイするのは、閉じたランだけです。

完全な履歴を使ってください。Server は、削除されたランのエクスポートに `history_complete: false` と
`workflow.details_state: pruned` を付け、そのようなエクスポートはリプレイできません。アクティビティの
失敗の原因チェーンを持つランは、ポータブル履歴エンベロープでのみエクスポートされます。
[原因を含めてランをエクスポートする](./failures-and-recovery.md#cause-chain-export)を参照してください。
エクスポートは外部ペイロードの参照を保持するため、リプレイには参照先のオブジェクトも必要です。
[保持とアーカイブ](./retention.md#export-before-pruning)を参照してください。

リプレイは、デプロイするのとまったく同じビルドで、本番の認証情報を使わずに CI で実行してください。
ロールバックの前には、新しいビルドが書き込んだ履歴も古いビルドに対してリプレイしてください。
リプレイが成功しても、対象となるのは記録された経路と、開いているランの記録済みの先頭部分だけであり、
まだどのランも通っていない分岐は含まれません。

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

`worker.ReplayDirectory` はディレクトリ内のすべてのエクスポートを、`worker.ReplayExport` は一つの
エクスポートを、`worker.ReplayContinuation` は continue-as-new したランをリプレイします。食い違いは、
記録されたコマンドと記述されたコマンド、履歴のシーケンス、ソースの行を含む `*worker.ShapeMismatch`
として報告されます。Go ドキュメントの[リプレイ](https://go.durable-workflow.com/sdk/worker/#ReplayDirectory)を参照してください。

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

`Replayer::replay()` は、エクスポートの履歴イベント、元の入力、キューを受け取ります。
`Replayer::replayPortableHistory()` は、`Client::exportPortableWorkflowHistory()` でエクスポートした
閉じたランを受け取り、検証も行います。`Replayer` は
アプリケーションのペイロードコーデックを指定して構築してください。食い違いがあると
`NonDeterministicWorkflow` が投げられ、その `workflowSource()` は記述されたメソッド、ファイル、行を
示します。[PHP のテストガイド](https://php.durable-workflow.com/build/testing/)を参照してください。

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

`Replayer.replay()` は、ポータブル履歴エクスポートを検証してリプレイするか、生の履歴イベントを元の
開始入力とともに受け取ります。食い違いがあると `NonDeterministicReplayError` が送出されます。
`verify_replay()` は代わりにレポートを返し、そこには食い違いのある記述された関数、ファイル、行が
含まれます。Python SDK ガイドの
[本番の履歴に対するリプレイテスト](./polyglot/python.md#replay-testing-against-production-history)を
参照してください。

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

`WorkflowEnvironment::replay` は、アクティビティを呼び出さずに、登録したワークフローをエクスポートに
対して実行します。食い違いがあると、ステップのシーケンスと、期待されたコマンドと実際のコマンドを含む
`Error::NonDeterministicReplay` が返されます。開いているランのエクスポートでは、完了ではなく保留中の
先頭部分が報告されることがあるため、期待する結果をアサートしてください。Rust SDK ガイドの
[エクスポートしたランをリプレイする](./polyglot/rust.md#rust-replay-export)を参照してください。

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

`replay()` は、Server も Worker も使わずに、エクスポートしたランに対してワークフロー定義を実行し、コードが次に送るはずのステップを返します。`outcome` が `nondeterminism` の場合は、コードが一致しなくなったシーケンスと記録済みのイベントが示されます。`replay()` には、`WorkflowHandle.history()` が返すイベントを渡すこともできます。TypeScript SDK ガイドの[リプレイテスト](./polyglot/typescript.md#replay)を参照してください。

</TabItem>
</Tabs>

## 遅延を含むテストを高速に保つ {#keeping-delay-tests-fast}

Server 上のタイマーの遅延とリトライのバックオフは整数秒を使うため、小数の遅延を指定してもテストは
速くなりません。100 ms を受け付ける SDK は、それを 1 秒に切り上げます。

- プロセス内の実行環境は待ちません。Go の仮想時計はタイマーをすぐに完了させ、Python の
  `WorkflowEnvironment` はタイマーを即座に発火させ、Rust の `WorkflowEnvironment` はタイマーと
  リトライの遅延を飛ばします。
- 開発用 Server は実時間で待ちます。遅延をワークフローの入力または設定にし、統合テストでは短く
  保ち、実際のスケジュールは別のテストで確認してください。
- リトライの予算は有限にしてください。テストでバックオフを 0 秒にすると、待たずにリトライの結果を
  確かめられます。
- テストプロセスの時計を変えても、Server の時計は変わりません。

## 関連項目 {#see-also}

- [障害と復旧](./failures-and-recovery.md)
- [バージョニング](./features/versioning.md)
- [停止せずに Worker と Server をデプロイする](./polyglot/worker-build-id-rollout.md)
