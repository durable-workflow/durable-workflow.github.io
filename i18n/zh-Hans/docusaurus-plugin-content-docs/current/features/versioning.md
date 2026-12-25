---
sidebar_position: 15
title: 在运行未关闭时修改工作流
description: 部署新的工作流代码，而不破坏已经打开的运行。介绍哪些修改是安全的、哪些需要版本标记、如何做重放测试，以及如何移除旧代码，涵盖 Go、PHP、Python、Rust 和 TypeScript。
tags:
  - versioning
  - testing
  - deployments
keywords:
  - 工作流版本管理
  - 修改工作流输入
  - patched
  - getVersion
  - 暂存补丁
  - 重放测试
---

import Tabs from '@theme/Tabs';
import TabItem from '@theme/TabItem';

# 在运行未关闭时修改工作流 {#versioning}

一个运行可以保持打开数月。Worker 继续执行它时，会从头再次运行你的工作流代码，并把每个步骤与记录的历史进行比较。因此，新代码必须以相同的顺序执行与写下这段历史的代码相同的步骤。它还必须能读取旧代码写下的输入和结果，因为不会有任何东西转换它们。

一处修改可能对所有新运行都有效，却让已打开的运行停下。

Server 或 SDK 的新版本也会影响这些运行。请阅读[等待数月的工作流](../deployment.md#long-waits)。

## 每种修改需要做什么 {#decide}

步骤是指活动、定时器、子工作流或等待。

| 修改 | 做法 |
| --- | --- |
| 添加一个输入字段，或在末尾添加一个参数 | 给它设置默认值。 |
| 重命名输入字段 | [两个名称都读取](#example)。 |
| 移除输入字段 | 不再读取它。 |
| 移除位置参数或调整其顺序 | 不要这样做。记录的值会落到错误的参数上。请保留旧参数并忽略它。 |
| 更改字段的类型或单位 | 添加一个使用新名称的字段，按重命名处理。 |
| 给活动的结果添加字段 | 读取时使用默认值。 |
| 添加、移除、重新排序或替换步骤 | [使用 `patched()`](#example)。 |
| 更改步骤的选项，例如定时器的延迟、超时、重试策略或任务队列 | 直接更改即可。运行已经启动的步骤会保留原来的选项。 |
| 为子工作流指定另一个工作流 ID | 使用 `patched()`。 |
| 更改传给活动的内容 | 在 Go 中使用 `patched()`。在其他 SDK 中，已经越过该步骤的运行会保留记录的结果。 |
| 更改活动的输入或结果的含义 | 添加一个使用新名称的活动，并用 `patched()` 在两者之间选择。 |
| 重写工作流的大部分内容 | [使用新的工作流类型](#new-type)。 |

正在等待下一次尝试的活动也保留着旧输入，并且可能在新 Worker 上运行。

## 示例：重命名字段并添加步骤 {#example}

这个工作流的第 1 版接收带有 `amount` 的订单并扣款。第 2 版把该字段命名为 `amount_cents`，并在扣款之前做一次欺诈检查。已打开的运行在输入中使用旧名称，而且可能已经扣过款。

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

指针可以表明字段是否存在。普通的 `int` 会把缺失的字段读成 `0`。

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

`patched()` 会把它的答案记录在历史中。对于新运行，它返回 true；对于在加入该检查之前就已越过此处的运行，它返回 false。运行每次重放时，答案都相同。请为每次修改使用新的变更 ID，例如 `orders.fraud-check`。

不要给新字段名设置 `0` 这样的默认值。否则旧订单会以零金额处理，而且不会有任何报错。

## 用记录的运行测试你的修改 {#test}

保存一个由第 1 版完成的运行：

```bash
dw workflow:history-export "$WORKFLOW_ID" "$RUN_ID" --output-file=replay/order-1042.json
```

这个测试用新代码跑一遍该记录。它不需要 Server，也不会调用任何活动。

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

要看到测试失败的样子，请移除 `patched()` 条件，让欺诈检查始终运行。测试随后会报告：在记录中为 `orders.charge` 的位置，工作流请求的是 `orders.check-fraud`。

| SDK | 步骤不同 | 活动参数不同 | 最终结果不同 | 接受打开的运行 |
| --- | --- | --- | --- | --- |
| Go | 是 | 是 | 是 | 否 |
| PHP | 是 | 是 | 由你的测试比较 | 是 |
| Python | 是 | 是 | 由你的测试比较 | 是 |
| Rust | 是 | 是 | 是 | 是 |
| TypeScript | 是 | 是 | 是 | 是 |

如果测试报告的参数是你有意修改的，请指明相应活动的名称，或你的工作流向另一个工作流发送的信号的名称。运行中的 Worker 也可以比较参数。只有 Go 默认这样做，并且会使该运行受阻。若要改为收到警告：

| SDK | 在测试中接受修改 | 在运行中的 Worker 中发出警告 |
| --- | --- | --- |
| Go | `worker.ReplayOptions{AcceptChangedArguments: []string{"orders.charge"}}` | `worker.Config{ChangedArguments: worker.ChangedArgumentsWarn}` |
| PHP | `acceptChangedArguments: ['orders.charge']` | `changedArguments: ChangedArguments::Warn` |
| Python | `Replayer(..., accept_changed_arguments=["orders.charge"])` | `Worker(..., changed_arguments="warn")` |
| Rust | `env.accept_changed_arguments(["orders.charge"])` | `worker.changed_arguments(ChangedArguments::Warn)` |
| TypeScript | `replay(processOrder, run, { acceptChangedArguments: ['orders.charge'] })` | `new Worker({ ..., changedArguments: 'warn' })` |

这时 Worker 会将该步骤写入日志，并使用记录的结果继续。每个 SDK 还有“off”和“block”这两个值。使用“block”时，[运行会停下](#blocked-run)，直到代码重新匹配。

一份记录只覆盖那个运行所走的路径。请为已打开的运行可能走过的每条路径各保存一份。回退到旧版本之前，请用新版本的记录测试旧版本的代码。

## 部署修改 {#deploy-order}

部署期间，新旧 Worker 会同时运行，任何运行都可能交给其中任意一个。因此，请按以下顺序更改输入：

1. 部署同时能读取新旧两种输入的 Worker。
2. 旧 Worker 全部停止后，开始发送新输入。
3. 不再有打开的运行使用旧输入后，移除处理旧输入的代码。

新步骤也有同样的问题：旧 Worker 无法继续执行已被新 Worker 带入新分支的运行。请在启动新 Worker 之前停止旧 Worker，或者使用暂存补丁。

### 暂存补丁 {#staged-patches}

使用暂存补丁时，在你下达指令之前，没有任何运行会走新分支。只有当任务队列上每个运行中的 Worker 都知道这项修改时，Server 才允许这样做。

首先，在每个 Server 节点上设置 `DW_WORKFLOW_TURN_ENROLLMENT=true`。只有在此之后启动的运行才能使用暂存补丁。

1. **在 Worker 的设置中列出变更 ID**，并在工作流中保留 `patched()`：

   | SDK | 设置 |
   | --- | --- |
   | Go | `worker.Config{SupportedPatchIDs: []string{"orders.fraud-check"}}` |
   | PHP | `Worker::create($client, 'orders', supportedPatchIds: ['orders.fraud-check'])` |
   | Python | `Worker(client, task_queue="orders", supported_patch_ids=["orders.fraud-check"])` |
   | Rust | `Worker::new(client, "orders").supported_patch_ids(&["orders.fraud-check"])?` |
   | TypeScript | `new Worker({ taskQueue: 'orders', supportedPatchIds: ['orders.fraud-check'] })` |

2. **注册该修改**，使用操作员令牌为任务队列注册：

   ```bash
   curl -fsS -X POST "$DURABLE_WORKFLOW_SERVER_URL/api/task-queues/orders/staged-workflow-patches" \
     -H "Authorization: Bearer $DW_OPERATOR_TOKEN" \
     -H "X-Namespace: default" \
     -H "X-Durable-Workflow-Control-Plane-Version: 2" \
     -H "Content-Type: application/json" \
     -d '{"change_id": "orders.fraud-check"}'
   ```

3. **部署新 Worker。** 对同一地址发送 `GET`，在该队列的每个工作流 Worker 都列出这项修改之前显示 `unready`，之后显示 `inactive`。此时所有运行仍走旧分支。
4. **激活它**，向 `.../staged-workflow-patches/activate` 发送同样的 `POST`。从现在起，第一次到达该修改处的运行会走新分支。此操作无法撤销。

如果你退回到不知道这项修改的 Worker，新的判断又会走旧分支。已经做出判断的运行会等待知道它的 Worker，因此请至少保留一个这样的 Worker，直到这些运行结束。

## 移除旧分支 {#check-version-usage}

首先确认没有打开的运行需要它：

```bash
dw workflow:version-usage orders.process orders.fraud-check --min-version=1
```

当 **legacy** 和 **unknown** 都为零时，就可以移除旧分支。unknown 是指没有记录答案的运行：它们在加入这项修改之前就已越过此处，或者还没有到达。

| 位置 | 方法 |
| --- | --- |
| Waterline | **Version usage** 页面。 |
| CLI | `dw workflow:version-usage <workflow-type> <change-id> --min-version=N`，可加上 `--state`、`--limit`、`--namespace` 和 `--json`。 |
| Server API | `GET /api/workflow-version-usage` |
| Go | `c.WorkflowVersionUsage(ctx, client.VersionUsageOptions{WorkflowType: "orders.process", ChangeID: "orders.fraud-check", MinVersion: 1})` |
| PHP | `$client->workflowVersionUsage('orders.process', 'orders.fraud-check', 1)` |
| Python | `await client.workflow_version_usage("orders.process", "orders.fraud-check", 1)` |
| Rust | `client.workflow_version_usage(VersionUsageOptions::new("orders.process", "orders.fraud-check", 1)).await?` |
| TypeScript | 没有客户端方法；请使用 CLI 或 Server API。 |

### 替换 `patched()` {#deprecate-patch}

移除旧分支，并在原来 `patched()` 的位置放上 `deprecatePatch()`。这样，历史中带有答案的运行仍能重放。等这些运行都不再打开后，就可以去掉它。在此之前请保留。

| SDK | 调用 |
| --- | --- |
| Go | `workflow.DeprecatePatch(ctx, "orders.fraud-check")` |
| PHP | `$context->deprecatePatch('orders.fraud-check');` |
| Python | `yield ctx.deprecate_patch("orders.fraud-check")` |
| Rust | `ctx.deprecate_patch("orders.fraud-check")?;` |
| TypeScript | `await ctx.deprecatePatch('orders.fraud-check');` |

对于暂存补丁，只要 `deprecatePatch()` 还在，就请在 Worker 的设置中保留变更 ID。

### 有多个版本的修改 {#get-version}

再次修改同一处时，`getVersion()` 接受你的代码所支持的最旧和最新版本，并返回应当运行的版本。新运行得到最新版本。在第一次修改之前就已越过此处的运行得到 `-1`。

| SDK | 调用 |
| --- | --- |
| Go | `version, err := workflow.GetVersion(ctx, "orders.pricing", workflow.DefaultVersion, 2)` |
| PHP | `$version = $context->getVersion('orders.pricing', -1, 2);` |
| Python | `version = yield ctx.get_version("orders.pricing", -1, 2)` |
| Rust | `let version = ctx.get_version("orders.pricing", -1, 2)?;` |
| TypeScript | `const version = await ctx.getVersion('orders.pricing', DEFAULT_VERSION, 2);` |

请为这两个版本之间的每个版本保留一个分支。要去掉最旧的版本，请先用 `--min-version` 中的新最小值做同样的检查，再提高最小值。

## 使用新的工作流类型 {#new-type}

如果大多数步骤都变了，版本标记会让代码难以理解。请在原工作流旁边注册第二个工作流，例如 `orders.process.v2`：

1. 部署同时注册这两种类型的 Worker。
2. 用新类型启动新运行。
3. 旧类型不再有打开的运行后，移除旧类型。

使用 [continue-as-new](./continue-as-new.md) 的工作流会以空的历史重新开始。新运行没有版本标记，会走新分支，但它的输入来自旧代码。请继续支持旧输入，直到每个工作流都已在新代码上继续运行。

## 当运行无法跟上新代码时 {#blocked-run}

运行会停下并保持打开，历史不变。Waterline 会显示“Replay blocked”。在 Waterline 中或使用 `dw workflow:describe <workflow-id>`，可以看到代码中的位置以及下一次尝试的时间。

**怎么做：**部署能够重放该运行的代码：旧代码，或加上了 `patched()` 调用的新代码。之后运行会自行继续：Server 会不断重试，间隔最长五分钟，并且会在新 Worker 启动后约一分钟内重试。要立即尝试，请运行 `dw workflow:repair <workflow-id>`。

运行受阻期间到达的信号不会丢失。如果运行的等待设有时限，只要信号在时限之前到达，就算数。

工作流代码中的异常则不同，它可能使运行以失败结束。例如在 Python 中，`order["amount_cents"]` 遇到旧订单会抛出 `KeyError`。重放测试也能发现这种问题。要让失败的运行从最后一个成功的步骤继续，参见 [Redrive](../failures-and-recovery.md#redrive)。它需要相同的工作流代码，因此请在部署修改之前执行。
