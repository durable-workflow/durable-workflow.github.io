---
sidebar_position: 9
title: 测试
description: 不依赖 Server、针对本地开发 Server，以及在部署前重放导出的历史来测试 Durable Workflow 代码，并使用 Go、PHP、Python、Rust 和 TypeScript SDK 的测试工具。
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

在三个层次上测试工作流代码：

1. **不依赖 Server。** 在进程内用伪造的活动运行工作流，快速检查其分支和结果。
2. **针对开发 Server。** 让真实的 Worker 连接本地 Server，检查 Server 记录、接受和拒绝什么。
3. **通过重放。** 在部署或回滚候选代码之前，用从真实运行导出的历史对其进行重放，
   以证明新代码对已经存在的运行做出相同的决策。

每个层次都能发现其他层次遗漏的问题。进程内运行不会触及 Server 的协议检查，
而重放只覆盖已记录的运行实际走过的路径。

## 不依赖 Server 进行测试 {#test-without-a-server}

每个示例都测试同一个工作流，它通过一个 `orders.charge` 活动为订单扣款并返回收据。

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

`worker.RunWorkflowInProcess` 通过 Worker 的重放引擎、配合虚拟时钟运行工作流，因此定时器会立即完成。
它支持使用默认选项的成功活动、成功的本地活动和顺序定时器；任何其他命令都会返回一个错误，并附上到当时为止记录的历史。
`run.History` 是一个 `worker.ReplayExport` 可以接受的历史导出。请为每个并行测试提供各自的 `Registry`。参见
Go 文档中的[在进程内测试工作流](https://go.durable-workflow.com/sdk/worker/#RunWorkflowInProcess)，并在 CI 中运行
[`workflowcheck`](./polyglot/go.md#workflowcheck) 以找出重放不安全的调用。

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

`WorkerTestHarness` 在不轮询 Server 的情况下运行已注册 Worker 的处理器。`runWorkflow()`
针对你传入的历史运行一个工作流任务，并返回它将会发送的命令；`runActivity()`、`runQuery()` 和
`runUpdate()` 直接调用相应的处理器，每个方法都有对应的 `assert…` 方法。`WorkflowClientFake`
记录应用代码通过客户端发送的启动、信号和更新。参见
[PHP 测试指南](https://php.durable-workflow.com/build/testing/)。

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

`WorkflowEnvironment` 在一个进程内把工作流驱动到完成。它根据你注册的结果或函数解析活动和子工作流，
立即触发定时器和副作用，投递排队的信号，并跟随 continue-as-new。没有注册结果的活动会抛出
`KeyError`，因此缺失的测试夹具会明确地失败。`env.runs` 保存每次运行的历史，以便进一步断言。参见
Python SDK 指南中的[测试](./polyglot/python.md#testing)。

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

`testing::WorkflowEnvironment` 在当前进程中运行已注册的工作流和活动，无需 Server。`run_activity()`
运行一次活动尝试，`mock_activity()` 显式替换一个活动，`run_workflow()` 把工作流运行到完成，
并跳过定时器和重试延迟。`from_worker(worker)` 复用应用的注册。信号、子工作流、Worker 会话、
continue-as-new 和取消需要集成测试；对于它们，该环境会返回 `Error::Testing`。参见 Rust SDK 指南中的
[离线测试与重放](./polyglot/rust.md#offline-testing-and-replay)。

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

`WorkflowTestEnvironment` 在一个进程内运行工作流及其子工作流，并跳过定时器和重试延迟。句柄可以发送信号、查询、更新和取消请求。如果某个活动既没有实现，也没有对应的伪造活动，测试就会失败。参见 TypeScript SDK 指南中的[在进程内测试工作流](./polyglot/typescript.md#in-process-tests)。

</TabItem>
</Tabs>

## 针对开发 Server 进行测试 {#test-against-a-development-server}

`dw server:start-dev` 运行一个带有内置 SQLite 数据库的本地 Server，不需要 Docker 或单独安装。
每次测试运行启动一个，把 SDK 的客户端和 Worker 指向它，结束后再停止它：

```bash
dw server:start-dev --port=0 --data-dir=./workflow-test-data --token-file=./dev.token
```

`--port=0` 会选择一个空闲端口并打印端点。每次运行请使用一个新的数据目录，这样各测试就看不到彼此的工作流。
其选项参见 [`dw server:start-dev`](./polyglot/cli-reference.md#local-development-server)。

开发 Server 能测试进程内运行测试不到的东西：协议和能力检查、任务租约和重试、基于 Server 时钟的定时器、
信号、更新、子工作流、Worker 会话、外部载荷存储和历史导出。

在 Go 中，`workflowtest` 模块（`go.durable-workflow.com/sdk/workflowtest`
v1.19.16）会为每个测试启动这样一个 Server。它在首次使用时下载并验证固定版本的 CLI 2.39.0
（其 Server 为 Native Server 3.74.0），并为每个测试分配一个空闲的回环端口、各自的数据目录和一个新令牌：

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

`server.ExportHistory(ctx, workflowID, runID)` 返回该运行的历史导出，供 `worker.ReplayExport` 使用；
`server.Restart(t)` 会在原地重启 Server，保留相同的地址和数据。参见
Go SDK 指南中的[使用开发 Server 测试](./polyglot/go.md#testing)。

## 部署或回滚前进行重放 {#replay-before-deployment}

重放会针对一份已记录的历史运行候选工作流代码，而不运行任何活动。如果代码做出的决策与记录的不同，
例如调用了另一个活动或以另一种顺序调用活动，重放会在该步骤报告非确定性。
生产环境中的运行也会以同样的方式在其下一个工作流任务中失败。让代码保持确定性的规则参见
[工作流约束](./constraints/workflow-constraints.md)；修改仍有打开运行在重放的代码，参见
[版本管理](./features/versioning.md)。

### 收集历史 {#collect-histories}

从 Server 导出有代表性的运行：

```bash
dw workflow:history-export "$WORKFLOW_ID" "$RUN_ID" --output-file="replay/$RUN_ID.json"
```

`GET /api/workflows/{workflowId}/runs/{runId}/history/export` 返回相同的包。
请挑选打开的和最近关闭的运行，覆盖候选代码可能遇到的活动、重试、信号、更新、子工作流、定时器和版本标记路径，
并保留以 continue-as-new 继续的运行的每一代。
Go SDK 只重放已关闭的运行。

请使用完整的历史。Server 会把已清理运行的导出标记为 `history_complete: false` 和
`workflow.details_state: pruned`，这样的导出无法重放。持有活动失败原因链的运行只能以可移植历史封装导出；参见
[导出带原因的运行](./failures-and-recovery.md#cause-chain-export)。导出会保留外部载荷引用，
因此重放也需要被引用的对象；参见[保留与归档](./retention.md#export-before-pruning)。

请在 CI 中用你将要部署的确切构建运行重放，并且不要使用生产凭据。在回滚之前，也要用较旧的构建重放由较新构建写入的历史。
通过重放只覆盖已记录的路径以及打开运行已记录的前缀，而不覆盖尚无任何运行走过的分支。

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

`worker.ReplayDirectory` 重放一个目录中的每个导出，`worker.ReplayExport` 重放单个导出，
`worker.ReplayContinuation` 重放一个以 continue-as-new 继续的运行。分歧会以一个
`*worker.ShapeMismatch` 报告，其中包含已记录的命令和编写的命令、历史序号以及源代码行。参见
Go 文档中的[重放](https://go.durable-workflow.com/sdk/worker/#ReplayDirectory)。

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

`Replayer::replay()` 接受导出中的历史事件、原始输入和队列。`Replayer::replayPortableHistory()`
接受由 `Client::exportPortableWorkflowHistory()` 导出的已关闭运行，并且还会验证它。请用应用的载荷编解码器构造 `Replayer`。分歧会抛出
`NonDeterministicWorkflow`，其 `workflowSource()` 指明编写的方法、文件和行号。参见
[PHP 测试指南](https://php.durable-workflow.com/build/testing/)。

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

`Replayer.replay()` 验证一个可移植历史导出并重放它，或者接受原始历史事件以及原始启动输入。
分歧会抛出 `NonDeterministicReplayError`。`verify_replay()` 则返回一份报告，其中包含分歧处编写的函数、文件和行号。参见
Python SDK 指南中的[针对生产历史进行重放测试](./polyglot/python.md#replay-testing-against-production-history)。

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

`WorkflowEnvironment::replay` 针对导出运行已注册的工作流，而不调用活动。分歧会返回
`Error::NonDeterministicReplay`，其中包含该步骤的序号以及预期和实际的命令。打开运行的导出可能报告一个待处理的前缀而不是完成；
请断言你预期的结果。参见 Rust SDK 指南中的[重放导出的运行](./polyglot/rust.md#rust-replay-export)。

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

`replay()` 针对导出的运行来运行工作流定义，无需 Server 和 Worker，并返回代码接下来将要发送的步骤。`outcome` 为 `nondeterminism` 时，会指明代码不再匹配的序号和已记录事件。`replay()` 也接受 `WorkflowHandle.history()` 返回的事件。参见 TypeScript SDK 指南中的[重放测试](./polyglot/typescript.md#replay)。

</TabItem>
</Tabs>

## 加快含延迟的测试 {#keeping-delay-tests-fast}

Server 上的定时器延迟和重试退避使用整秒，因此小数延迟并不会让测试更快：接受 100 ms 的 SDK 会把它向上取整为一秒。

- 进程内运行器不会等待。Go 的虚拟时钟会立即完成定时器，Python 的 `WorkflowEnvironment` 会立即触发定时器，
  Rust 的 `WorkflowEnvironment` 会跳过定时器和重试延迟。
- 开发 Server 按真实时间等待。请把延迟设为工作流输入或设置项，在集成测试中让它保持很短，
  并为真实的时间计划保留一个单独的测试。
- 让重试预算保持有限。测试中零秒的退避可以在不等待的情况下检验重试结果。
- 修改测试进程的时钟并不会修改 Server 的时钟。

## 另请参阅 {#see-also}

- [故障与恢复](./failures-and-recovery.md)
- [版本管理](./features/versioning.md)
- [不停机部署 Worker 和 Server](./polyglot/worker-build-id-rollout.md)
