---
sidebar_position: 9
title: 测试
description: 使用 Go、PHP、Python、Rust 和 TypeScript 测试工作流：不依赖 Server、使用开发 Server，以及在部署前重放已记录的运行。
tags:
  - testing
  - replay
  - operations
keywords:
  - 工作流测试
  - 重放测试
  - 历史导出
  - 开发 Server
  - 非确定性
---

import Tabs from '@theme/Tabs';
import TabItem from '@theme/TabItem';

# 测试 {#testing}

测试分为三种，每种能发现的错误各不相同：

1. **[不依赖 Server。](#test-without-a-server)** 用模拟的活动，在几毫秒内检查工作流的各个分支和结果。
2. **[使用开发 Server。](#test-against-a-development-server)** 运行真实的 Worker，测试第一种方式做不到的事情。
3. **[重放。](#replay-before-deployment)** 在部署修改过的工作流代码之前，检查未关闭的运行能否用它继续下去。

## 不依赖 Server 进行测试 {#test-without-a-server}

所有示例测试的都是同一个工作流。它通过 `orders.charge` 活动对订单收费，并返回收据。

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

测试有自己的时钟，因此一天的定时器也不需要等待。请在调用中指定何时发生什么：将 `worker.InProcessSignal(Approve, Approval{By: "ada"}, time.Hour)` 作为最后一个参数时，信号会在工作流时间的一小时后到达。`worker.InProcessCancellation` 取消运行，`worker.InProcessChild` 提供子工作流的结果。如果没有任何事情结束等待，错误会说明工作流在等待什么。

最后几行会重放该运行，从而发现[无法重放的代码](./polyglot/go.md#replay-safe-code)。请为每个并行测试提供各自的 `Registry`。所有选项见 [Go 文档](https://go.durable-workflow.com/sdk/worker/#RunWorkflowInProcess)。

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

`assertWorkflowEmits()` 检查工作流的下一个步骤。要检查更靠后的步骤，请将到该处为止的历史传给 `runWorkflow()`。`runActivity()`、`runQuery()` 和 `runUpdate()` 直接调用相应的方法。要测试启动工作流和发送信号的代码，请使用 `WorkflowClientFake`。参见 PHP 文档中的 [Testing](https://php.durable-workflow.com/build/testing/)。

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

测试有自己的时钟，因此一天的定时器也不需要等待。请在运行之前指定何时发生什么：使用 `env.signal("approve", ["ada"], after=3600)` 时，信号会在工作流时间的一小时后到达。`env.cancel(after=60)` 取消运行，`env.register_child_workflow_result` 设置子工作流的结果。如果没有任何事情结束等待，错误会说明工作流在等待什么。参见 Python SDK 文档中的[测试](https://python.durable-workflow.com/guides/testing/#without-a-server)。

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

测试有自己的时钟，因此一天的定时器也不需要等待。请在运行之前指定何时发生什么：使用 `env.signal_after(Duration::from_secs(3600), "approve", json!(["ada"]))?` 时，信号会在工作流时间的一小时后到达。`env.cancel_after` 取消运行，`env.mock_child_workflow` 提供子工作流的结果。如果没有任何事情结束等待，错误会说明工作流在等待什么。示例的最后几行会重放该运行，从而发现[无法重放的代码](./polyglot/rust.md#rust-determinism-rules)。

`WorkflowEnvironment::from_worker(worker)` 会沿用你的 Worker 中的工作流和活动。参见 Rust 文档中的 [Testing](https://rust.durable-workflow.com/durable_workflow/guide/testing/index.html)。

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

`WorkflowTestEnvironment` 在一个进程内运行工作流及其子工作流，并跳过定时器和重试延迟。句柄可以发送信号、查询、更新和取消请求。如果某个活动既没有实现，也没有对应的伪造活动，测试就会失败。参见 TypeScript API 参考中的[`WorkflowTestEnvironment`](https://typescript.durable-workflow.com/api/sdk/testing/WorkflowTestEnvironment/)。

</TabItem>
</Tabs>

## 使用开发 Server 进行测试 {#test-against-a-development-server}

有些功能需要 Server：查询、更新、活动的时间限制、Worker 会话、取消某个作用域，以及不同语言的 Worker 协同工作。

`dw server:start-dev` 无需 Docker 即可启动一个 Server。请为所有测试只启动一次，让客户端和 Worker 连接到它，并在最后停止它：

```bash
dw server:start-dev --port=0 --data-dir="$(mktemp -d)"
```

使用 `--port=0` 时，它会选用一个空闲端口并输出地址。令牌是 `dev-token`。每次使用新的数据目录，测试就不会看到以前的运行。[所有选项](./polyglot/cli.mdx#server-start-dev)

在 Go 中，`workflowtest` 模块会替你完成这些工作，并为每个测试启动一个 Server。Go 指南中有[一个完整的测试](./polyglot/go.md#testing)。

## 部署或回滚前进行重放 {#replay-before-deployment}

重放会用某次运行已记录的历史来运行你的新工作流代码。期间不会运行任何活动。如果代码执行的步骤与记录不同，测试就会失败，并指出该步骤。在生产环境中，该运行会停在这一步，直到你部署与之匹配的代码。如何在修改代码时避免这种情况，参见[在运行未关闭时修改工作流](./features/versioning.md)。

### 收集历史 {#collect-histories}

从你的 Server 导出运行：

```bash
dw workflow:history-export "$WORKFLOW_ID" "$RUN_ID" --output-file="replay/$RUN_ID.json"
```

请选择经过不同路径的运行：有过重试的、收到过信号的、时间限制已过的。重放只检查这些运行执行过的步骤。请将文件与测试放在一起，并在 CI 中运行重放。回滚之前，还要用旧代码重放新代码的运行。

- Go SDK 只能重放已关闭的运行。
- 如果运行的历史已因[保留策略](./retention.md#export-before-pruning)被删除，就无法重放。其导出内容会标明 `history_complete: false`。
- 如果活动失败时带有一个原因列表，该运行需要[另一种导出格式](./failures-and-recovery.md#cause-chain-export)。
- 如果你将大型载荷保存在[外部存储](./features/external-payload-storage.md)中，重放需要能够访问它们。

### 用各 SDK 重放 {#service-sdk-replay}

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

`worker.ReplayDirectory` 会重放目录中的每个文件。如果某个步骤不同，错误是 `*worker.ShapeMismatch`，其中包含已记录的步骤、新的步骤以及代码中的行。对于通过 continue-as-new 继续的运行，请使用 [`worker.ReplayContinuation`](https://go.durable-workflow.com/sdk/worker/#ReplayContinuation)。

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

请使用你的应用所用的载荷编解码器。如果某个步骤不同，会抛出 `NonDeterministicWorkflow`，其 `workflowSource()` 会指出文件和行。`Replayer::replayPortableHistory()` 接受 `Client::exportPortableWorkflowHistory()` 的导出内容，并检查其是否未被改动。参见 PHP 文档中的 [Testing](https://php.durable-workflow.com/build/testing/)。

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

如果某个步骤不同，会抛出 `NonDeterministicReplayError`。`verify_replay()` 则返回一份报告，其中包含函数、文件和行。参见 Python SDK 文档中的[针对生产历史的重放测试](https://python.durable-workflow.com/guides/testing/#replay-a-recorded-run)。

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

如果某个步骤不同，会返回 `Error::NonDeterministicReplay`，其中包含该步骤、记录的内容以及代码现在的行为。对于仍未关闭的运行，其导出内容的 `report.completed` 为 `false`，因此请去掉那一行。参见 Rust 文档中的 [Testing](https://rust.durable-workflow.com/durable_workflow/guide/testing/index.html)。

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

如果某个步骤不同，`outcome` 为 `nondeterminism`，消息会指出已记录的步骤。`replay()` 也接受 `WorkflowHandle.history()` 的返回值。参见 TypeScript API 参考中的[`replay()`](https://typescript.durable-workflow.com/api/sdk/testing/)。

</TabItem>
</Tabs>

## 加快含延迟的测试 {#keeping-delay-tests-fast}

不使用 Server 时，定时器和重试之间的停顿都不需要等待。开发 Server 会真正等待，而且总是整秒：100 毫秒会变成一秒。因此，请将延迟设为工作流的输入或设置，并在测试中使用较短的值。更改测试进程中的时钟，不会改变 Server 的时钟。

## 另请参阅 {#see-also}

- [故障与恢复](./failures-and-recovery.md)
- [在运行未关闭时修改工作流](./features/versioning.md)
- [不停机部署 Worker 和 Server](./polyglot/worker-build-id-rollout.md)
