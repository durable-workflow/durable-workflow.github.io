---
sidebar_position: 15.5
title: 安全地更改工作流输入
description: 在运行仍处于打开状态时，添加、重命名或移除工作流输入、步骤和活动结果。哪些更改是安全的，哪些需要版本标记，哪些需要新的工作流类型，以及适用于 Go、PHP、Python、Rust 和 TypeScript 的重放测试。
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

# 安全地更改工作流输入 {#change-workflow-input-safely}

运行会保留启动时的输入，以及每个已完成步骤的结果。部署新代码时，这些数据不会被转换。
新代码必须能读取旧代码写入的内容。

因此，一项更改可能对所有新运行都有效，却仍会破坏已经打开的运行。

## 每种更改需要什么 {#decide}

步骤是指活动、定时器、子工作流或等待。

| 更改 | 做法 |
| --- | --- |
| 添加输入字段，或在末尾添加参数 | 为它设置默认值。 |
| 重命名输入字段 | [同时读取两个名称](#example)。 |
| 移除输入字段 | 不再读取它。打开的运行中仍有该字段，但这没有影响。 |
| 移除或重新排列位置参数 | 不要这样做。已记录的值会落入错误的参数。请保留旧参数并忽略它。 |
| 更改字段的类型或单位 | 添加一个新名称的字段，并按重命名处理。 |
| 为活动结果添加字段 | 读取时提供默认值。 |
| 添加、移除、重新排列或替换步骤 | [使用 `patched()`](#example)。 |
| 更改定时器的等待时长 | 使用 `patched()`。 |
| 更改传给活动的内容 | 在 Go 中使用 `patched()`。在其他 SDK 中，已经过该步骤的运行会保留其已记录的结果。 |
| 让输入具有不同的含义，或重写工作流的大部分内容 | [使用新的工作流类型](#new-type)。 |

## 示例：重命名字段并添加步骤 {#example}

此工作流的版本 1 接收带有 `amount` 的订单并扣款。版本 2 将该字段命名为 `amount_cents`，
并在扣款前检查欺诈。已经打开的运行在输入中使用旧名称，而且可能已经扣过款。

代码会读取两个名称。新步骤放在 `patched()` 之后；对于在该步骤出现之前就已经过此处的运行，
它返回 false。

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

指针可以表明该字段是否存在。普通的 `int` 会把缺失的字段读为 `0`。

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

不要为新名称设置 `0` 之类的默认值。那样旧订单会按金额零处理，而且不会报告任何错误。

[版本管理](./versioning.md)提供完整参考：包含多个版本的更改、移除旧分支以及滚动部署。

## 用已记录的运行进行测试 {#test}

保存一个由版本 1 完成的运行：

```bash
dw workflow:history-export "$WORKFLOW_ID" "$RUN_ID" --output-file=replay/order-1042.json
```

此测试用新代码运行这份记录。它不需要 Server，也不会调用任何活动。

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

要看到它失败，请移除 `patched()` 检查，使欺诈检查始终运行。测试随后会报告：在记录中为
`orders.charge` 的位置，工作流请求了 `orders.check-fraud`。如果你只读取新名称并将默认值设为
`0`，测试也会失败。

### 测试能发现什么 {#what-replay-catches}

| SDK | 不同的步骤 | 不同的活动参数 | 不同的最终结果 | 接受打开的运行 |
| --- | --- | --- | --- | --- |
| Go | 是 | 是 | 是 | 否 |
| PHP | 是 | 否 | 由你的测试比较 | 是 |
| Python | 是 | 否 | 由你的测试比较 | 是 |
| Rust | 是 | 否 | 是 | 是 |
| TypeScript | 是 | 否 | 是 | 是 |

打开的运行没有最终结果可供比较，因此测试只覆盖它已经执行的步骤。如果错误的值从未进入最终结果，
那么除 Go 之外，所有 SDK 的测试都会通过。请在[使用伪造活动的测试](../testing.md#test-without-a-server)中
检查这些值，并以旧输入作为起点。

一份记录只覆盖该运行走过的路径。请为打开的运行可能所处的每条路径各保留一份。

## 使用新的工作流类型 {#new-type}

当输入的含义不同，或大多数步骤都要更改时，标记会让代码难以理解。请在第一个工作流旁注册第二个
工作流，例如 `orders.process.v2`：

1. 部署同时注册两种类型的 Worker。
2. 用新类型启动新的运行。
3. 当旧类型没有任何打开的运行时，将其移除。

## 按此顺序部署 {#deploy-order}

部署期间，新旧 Worker 会同时运行，旧 Worker 可能会收到以新输入启动的运行。

1. 部署能同时读取新旧输入的 Worker。
2. 当没有旧 Worker 时，开始发送新输入。
3. 当没有任何打开的运行使用旧输入时，移除处理旧输入的代码。

`patched()` 之后的新步骤也有同样的问题：旧 Worker 无法继续已进入新分支的运行。
[暂存补丁](../polyglot/staged-patches.md)可以解决这个问题。

## Continue-as-new 与 redrive {#continue-as-new-and-redrive}

**[Continue-as-new](./continue-as-new.md)** 会以空历史启动一个运行。旧的版本标记不复存在，
因此新运行会进入新分支。它的输入由此前运行的代码写入。请继续读取旧输入，直到每条链都已在
新代码上继续。

**[Redrive](../failures-and-recovery.md#redrive)** 会复用失败运行中已记录的步骤，并且需要相同的
工作流代码。部署更改过的工作流代码后，Server 会以 `workflow_definition_unavailable_or_changed`
拒绝 redrive。请在部署更改之前对失败的运行执行 redrive。仅更改活动代码不会妨碍 redrive。

## 如果更改破坏了打开的运行 {#recover}

历史与代码不再匹配的运行并没有丢失。它会保持打开，输入和历史都不变，但不会有进展。
要让它继续：

1. 部署能读取该运行的代码，例如上一个版本。
2. [修复](../failures-and-recovery.md#repair)该运行，让 Server 再次尝试：

   ```bash
   dw workflow:repair "$WORKFLOW_ID"
   ```

工作流代码中的异常则不同：它可能导致运行彻底失败，修复和 redrive 都无法恢复这样的运行。例如在 Python 中，
对于旧订单，`order["amount_cents"]` 会引发 `KeyError`。重放测试也能发现这种情况。
