---
sidebar_position: 10
title: 并发
description: 在并行组中运行活动、子工作流和定时器，或让其中两个竞速并以先完成者继续执行，并介绍 Durable Workflow Server 的并行组与选择规则，以及 Go、PHP、Python、Rust 和 TypeScript SDK 的用法。
tags:
  - concurrency
  - parallel
  - selection
keywords:
  - 并行活动
  - 扇出扇入
  - 首个完成的选择
  - 持久竞速
---

import Tabs from '@theme/Tabs';
import TabItem from '@theme/TabItem';

# 并发 {#concurrency}

工作流代码在单个线程上运行，但它发出的持久调用可以同时运行。
每个 SDK 为此提供两种组合器：

- **并行组**同时启动多个活动、子工作流、定时器或条件等待，并在它们全部完成时
  或出现第一个失败时恢复执行；
- **选择**同时启动其中两个，并以先完成的那个恢复执行，另一个则继续运行，
  直到工作流代码等待或取消它。

普通的语言级并发，例如对持久调用使用 goroutine、`Promise.all` 或
`asyncio.gather`，不是重放安全的：调用进入历史的顺序会取决于时序。
请改用 SDK 的组合器；TypeScript SDK 会拒绝对持久调用使用 `Promise.all`。

## Server 记录什么 {#what-the-server-records}

组合器在一次工作流任务完成中发送其全部调用，形式是普通的 `schedule_activity`、
`start_child_workflow`、`start_timer` 和 `open_condition_wait` 命令。
每个命令都携带组的元数据：`parallel_group_id`、`parallel_group_kind`、
`parallel_group_base_sequence`、`parallel_group_size` 和 `parallel_group_index`；
当组发生嵌套时，还会携带一个从最外层组到最内层组的 `parallel_group_path`。
Server 把这些元数据记录在每个调用的事件上，因此历史、重放和 Waterline
都能看出哪些调用属于同一组。

对于**并行组**，Server 会：

- 要求新组的每个成员都在同一次完成中，当某个组的元数据不完整或不一致时，
  以 `422 development_parallel_group_unqualified` 拒绝该完成；
- 接纳活动、定时器、子工作流和条件成员，以及混合组和嵌套组；
- 在每个成员都完成时唤醒工作流；当某个成员失败时，则按组的失败策略唤醒：

| 失败策略 | 某个成员失败时 |
| --- | --- |
| 没有策略，或 `propagate` | 工作流以第一个记录下来的失败被唤醒。其他成员继续运行。 |
| `cancel_remaining` | Server 取消仍处于打开状态的成员，然后以第一个失败唤醒工作流。取消策略为 `abandon` 的活动或子工作流会继续运行。取消策略为 `wait_cancellation_completed` 的成员不能加入这样的组。 |
| `settle` | 工作流在每个成员都有结果之后才被唤醒，并按成员顺序获得每个成员的结果或失败。 |

显式策略记录在 `parallel_group_policy` 中，并且是组标识的一部分，因此重放会保留它。
Server 只接受已注册该策略（`parallel_group_policies`）的 Worker 发来的策略，
否则会拒绝该完成。

对于**选择**，Server 会：

- 只接纳恰好两个成员，且必须是它在 `server_capabilities.selection_member_pairs`
  中列出的组合之一（参见[下文](#selection-pairs)），其他任何形态都会以
  `422 development_selection_shape_unqualified` 拒绝；
- 在持有运行锁期间，为第一个完成的成员（无论成功还是失败）记录 `SelectionResolved`。
  之后到达的或重复的结果都不能替换它，重放使用已记录的胜出者；
- 让落选成员继续运行。工作流代码可以稍后等待它，或者取消落选的活动或定时器，
  Server 会将其记录为 `SelectionOperationCancelled`。

每个成员都计入运行的待处理活动、子工作流和定时器上限；参见
[结构限制](../constraints/structural-limits.md#pending-activities-children-and-timers)。

## 并行运行调用 {#parallel-groups}

每个示例都同时向两家承运商询问运费报价，并返回较便宜的那个。

<Tabs groupId="sdk-language">
<TabItem value="go" label="Go" default>

```go
package shipping

import (
	dw "go.durable-workflow.com/sdk"
	"go.durable-workflow.com/sdk/workflow"
)

type QuoteInput struct {
	Carrier string
	OrderID string
}

var Quote = dw.Activity[QuoteInput, float64]("shipping.quote")

func cheapestQuote(ctx workflow.Context, orderID string) (float64, error) {
	quotes, err := workflow.Parallel(ctx,
		func(ctx workflow.Context) (float64, error) {
			return workflow.CallActivity(ctx, Quote, QuoteInput{Carrier: "ups", OrderID: orderID})
		},
		func(ctx workflow.Context) (float64, error) {
			return workflow.CallActivity(ctx, Quote, QuoteInput{Carrier: "dhl", OrderID: orderID})
		},
	)
	if err != nil {
		return 0, err
	}
	return min(quotes[0], quotes[1]), nil
}
```

每个分支用分支上下文发出一个持久调用：一个活动、一个子工作流、一个定时器、
一个条件等待，或一个嵌套的 `workflow.Parallel`。条件等待只能彼此分组。
`workflow.All` 对预先准备好的 future 做同样的事。参见
[Go 并行组](https://go.durable-workflow.com/sdk/workflow/#Parallel)。

</TabItem>
<TabItem value="php" label="PHP">

```php
<?php

use DurableWorkflow\Attribute\Workflow;
use DurableWorkflow\Worker\WorkflowContext;

final class CheapestQuoteWorkflow
{
    #[Workflow('shipping.cheapest-quote')]
    public function run(WorkflowContext $context, string $orderId): float
    {
        [$ups, $dhl] = $context->all([
            fn () => $context->activity('shipping.quote', ['ups', $orderId]),
            fn () => $context->activity('shipping.quote', ['dhl', $orderId]),
        ]);

        return min($ups, $dhl);
    }
}
```

在 `all()`（别名 `parallel()`）内部，每个闭包中的 `activity()`、
`childWorkflow()`、`sleep()` 或 `waitCondition()` 调用会被捕获而不是直接运行，
嵌套的 `all()` 会在结果中保留其形态。一个组最多包含 1,000 个调用。

</TabItem>
<TabItem value="python" label="Python">

```python
from durable_workflow import workflow


@workflow.defn(name="shipping.cheapest-quote")
class CheapestQuote:
    def run(self, ctx, order_id):
        ups, dhl = yield [
            ctx.schedule_activity("shipping.quote", ["ups", order_id]),
            ctx.schedule_activity("shipping.quote", ["dhl", order_id]),
        ]
        return min(ups, dhl)
```

yield 一个命令列表即可把它们作为一个组运行；嵌套列表会成为嵌套组，
并以相同的形态返回结果。参见
[Python 扇出](https://python.durable-workflow.com/guides/workflows/#several-steps-at-once)。

</TabItem>
<TabItem value="rust" label="Rust">

```rust
use durable_workflow::{json, ParallelOperation, ParallelResult, Value, Worker};

pub fn register(worker: &mut Worker) {
    worker.register_workflow("shipping.cheapest-quote", |ctx, input| async move {
        let order_id = input.get(0).cloned().unwrap_or_default();
        let quotes = ctx
            .parallel(vec![
                ParallelOperation::activity("shipping.quote", json!(["ups", order_id.clone()])),
                ParallelOperation::activity("shipping.quote", json!(["dhl", order_id])),
            ])
            .await?;
        let cheapest = quotes
            .iter()
            .filter_map(|quote| match quote {
                ParallelResult::Activity(price) => price.as_f64(),
                _ => None,
            })
            .fold(f64::INFINITY, f64::min);
        Ok(Value::from(cheapest))
    });
}
```

`ParallelOperation` 还有 `child_workflow`、`timer`、`condition` 和
`group` 构造函数；`ctx.join()` 是别名。失败时会返回 `Error::ParallelFailed`，
其中包含失败成员的路径以及已完成的兄弟成员。参见
[Rust 并行组](https://rust.durable-workflow.com/durable_workflow/guide/parallel/index.html)。

</TabItem>
<TabItem value="typescript" label="TypeScript">

```ts title="cheapest-quote.ts"
import { defineActivity, defineWorkflow } from '@durable-workflow/sdk/workflow';

const quote = defineActivity<[carrier: string, orderId: string], number>('shipping.quote');

export const cheapestQuote = defineWorkflow('shipping.cheapest-quote', async (ctx, orderId: string) => {
  const [ups, dhl] = await ctx.all([ctx.activity(quote, 'ups', orderId), (m) => m.activity(quote, 'dhl', orderId)]);
  return Math.min(ups, dhl);
});
```

成员可以是在同一作用域中发出的持久调用，也可以是一个分支 `(m) => ...`，
它通过 `m` 恰好发出一个持久调用。发出第二个调用的分支会以
`group_member_extra_call` 被拒绝。参见
[`ctx.all()`](https://typescript.durable-workflow.com/api/sdk/workflow/WorkflowContext/#all)。

</TabItem>
</Tabs>

### 选择失败策略 {#failure-policy}

| SDK | `cancel_remaining` | `settle` | Worker 设置 |
| --- | --- | --- | --- |
| Go | `workflow.ParallelWithOptions(ctx, workflow.ParallelOptions{FailurePolicy: workflow.ParallelCancelRemaining}, branches...)` | `workflow.ParallelSettled(ctx, branches...)`，为每个成员返回一个 `workflow.ParallelOutcome` | 无。Worker 会注册 Server 声明的每种策略。 |
| PHP | `$context->all($calls, failurePolicy: 'cancel_remaining')` | `$context->all($calls, failurePolicy: 'settle')`，为每个成员返回一个 `ParallelOutcome` | 无。Worker 会注册全部三种策略。 |
| Python | `ctx.parallel(calls, on_failure="cancel_remaining")` | `ctx.parallel(calls, on_failure="settle")`，为每个成员返回一个 `ParallelOutcome` | 无。Worker 会注册全部三种策略。 |
| Rust | `ctx.parallel_cancel_remaining(calls)` | `ctx.parallel_settled(calls)` | 在 Worker 上设置 `.parallel_group_policies([...])` |
| TypeScript | `ctx.all(members, { onFailure: 'cancel_remaining' })` | `ctx.allSettled(members)`，返回 `PromiseSettledResult` 值 | 无。Worker 会注册全部三种策略。 |

Go 的 `workflow.AllWithOptions` 和 `workflow.AllSettled` 为预先准备的 future 接受相同的
策略。没有策略或使用 `workflow.ParallelPropagate` 的 Go 组会返回第一个失败，
并让其他成员继续运行。参见
[Go 失败策略](https://go.durable-workflow.com/sdk/workflow/#ParallelFailurePolicy)。

## 等待第一个完成者 {#selection}

每个示例都会发货，但一小时后放弃：发货活动与一个定时器竞速。
如果定时器胜出，工作流会取消该活动。

<Tabs groupId="sdk-language">
<TabItem value="go" label="Go" default>

```go
package shipping

import (
	"time"

	dw "go.durable-workflow.com/sdk"
	"go.durable-workflow.com/sdk/workflow"
)

var Ship = dw.Activity[string, string]("shipping.ship")

func shipWithDeadline(ctx workflow.Context, orderID string) (string, error) {
	shipment, err := workflow.PrepareActivity(Ship, orderID)
	if err != nil {
		return "", err
	}
	deadline := workflow.PrepareTimer(time.Hour)
	selection, err := workflow.Select(ctx, shipment, deadline)
	if err != nil {
		return "", err
	}
	if selection.Index() == 1 {
		if err := selection.CancelLosers(); err != nil {
			return "", err
		}
		return "timed out", nil
	}
	return shipment.Get(ctx)
}
```

`Index()` 是胜出者的位置。用胜出者自己的 `Get` 读取其结果。
`CancelLosers()` 取消落选的活动或定时器。参见
[Go 选择](../polyglot/go.md#selection)。

</TabItem>
<TabItem value="php" label="PHP">

```php
<?php

use DurableWorkflow\Attribute\Workflow;
use DurableWorkflow\Worker\WorkflowContext;

final class ShipWithDeadlineWorkflow
{
    #[Workflow('shipping.ship-with-deadline')]
    public function run(WorkflowContext $context, string $orderId): string
    {
        $selected = $context->select([
            'shipped' => fn () => $context->activity('shipping.ship', [$orderId]),
            'deadline' => fn () => $context->sleep(3600),
        ]);

        if ($selected->key === 'deadline') {
            $selected->handles['shipped']->cancel();

            return 'timed out';
        }

        return $selected->result();
    }
}
```

`select()` 返回一个 `SelectionResult`，其中包含胜出者的键、它的结果或失败，
以及每个成员的句柄。在落选成员的句柄上调用 `await()` 可以等待它，
调用 `cancel()` 则可以取消它。

</TabItem>
<TabItem value="python" label="Python">

```python
from durable_workflow import workflow


@workflow.defn(name="shipping.ship-with-deadline")
class ShipWithDeadline:
    def run(self, ctx, order_id):
        selected = yield ctx.select({
            "shipped": ctx.schedule_activity("shipping.ship", [order_id]),
            "deadline": ctx.start_timer(3600),
        })
        if selected.key == "deadline":
            yield selected.handles["shipped"].cancel()
            return "timed out"
        return selected.result()
```

`yield handle.await_result()` 等待落选成员，`yield handle.cancel()` 取消它。

</TabItem>
<TabItem value="rust" label="Rust">

```rust
use durable_workflow::{json, ParallelOperation, ParallelResult, SelectionKey, Value, Worker};
use std::time::Duration;

pub fn register(worker: &mut Worker) {
    worker.register_workflow("shipping.ship-with-deadline", |ctx, input| async move {
        let order_id = input.get(0).cloned().unwrap_or_default();
        let selected = ctx
            .select_keyed(vec![
                ("shipped", ParallelOperation::activity("shipping.ship", json!([order_id]))),
                ("deadline", ParallelOperation::timer(Duration::from_secs(3600))),
            ])
            .await?;
        if selected.key == SelectionKey::Name("deadline".to_string()) {
            if let Some(shipment) = selected.handle(&SelectionKey::Name("shipped".to_string())) {
                shipment.cancel().await?;
            }
            return Ok(json!("timed out"));
        }
        match selected.into_result()? {
            ParallelResult::Activity(tracking) => Ok(tracking),
            _ => Ok(Value::Null),
        }
    });
}
```

`handle.await_result()` 等待落选成员，`handle.cancel()` 取消它。
参见 [Rust 选择](https://rust.durable-workflow.com/durable_workflow/guide/parallel/index.html#the-first-of-two)。

</TabItem>
<TabItem value="typescript" label="TypeScript">

```ts title="ship-with-deadline.ts"
import { defineActivity, defineWorkflow } from '@durable-workflow/sdk/workflow';

const ship = defineActivity<[orderId: string], string>('shipping.ship');

export const shipWithDeadline = defineWorkflow('shipping.ship-with-deadline', async (ctx, orderId: string) => {
  const selection = await ctx.race({ shipped: ctx.activity(ship, orderId), deadline: ctx.sleep(3_600) });
  if (selection.key === 'deadline') {
    await selection.cancelLosers();
    return 'timed out';
  }
  return String(selection.value);
});
```

`ctx.race()` 以第一个完成的成员落定。`ctx.any()` 以第一个成功的成员落定；
当记录下来的胜出者失败时，它会等待另一个成员。两者都会在发送任何内容之前，
对照 Server 的列表检查该组合。

</TabItem>
</Tabs>

### Server 接受的组合 {#selection-pairs}

Server 接受九种组合，成员顺序不限。子工作流组是作为一个成员使用的、
由子工作流组成的并行组。

| 组合 | Go | PHP 和 Python | Rust | TypeScript |
| --- | --- | --- | --- | --- |
| 活动与定时器 | 是 | 是 | 是 | 是 |
| 子工作流与信号 | 是 | 未提供 | 是 | 是 |
| 子工作流与条件 | 是 | 是 | 是 | 是 |
| 子工作流组与信号 | 是 | 未提供 | 是 | 未提供 |
| 子工作流组与条件 | 是 | 是 | 是 | 未提供 |
| 两个名称不同的信号 | 是 | 未提供 | 是 | 是 |
| 子工作流与定时器 | 是 | 是 | 是 | 是 |
| 子工作流组与定时器 | 是 | 是 | 是 | 未提供 |
| 定时器与条件 | 是 | 是 | 是 | 是 |

PHP 和 Python SDK 没有信号等待成员；请改为对信号的状态进行条件等待。
TypeScript 的成员都是单个持久调用，因此不能使用子工作流组。Go 和 TypeScript
会在任何内容启动之前拒绝未列出的组合。PHP、Python 和 Rust 把检查交给 Server，
由 Server 拒绝该完成。

落选的子工作流、子工作流组或信号等待会继续运行：子工作流受其父关闭策略约束，
信号等待则持续到之后对同一信号的某次等待收到下一个信号为止。

**只有落选的活动或定时器可以单独取消。** 对于子工作流、子工作流组或信号等待，示例中的取消调用会失败，并且不会发送任何内容。在 Python 和 TypeScript 中，即使工作流捕获了该错误，工作流任务也会失败，运行会等待修正后的代码。在更新处理器中，只有该更新会失败。要在 PHP、Python、Rust 和 TypeScript 中停止子工作流或子工作流组，请在[作用域](./cancel-and-terminate.md#cancellation-scopes)中运行竞速，然后取消该作用域。在 Python 和 Rust 中，之后还要等待落选者的句柄。

带期限的审批不需要竞速。请为条件设置[时间限制](./condition-waits.md#wait-with-a-time-limit)。

### 运行关闭时的落选成员 {#selection-losers-at-close}

当工作流代码完成、失败或以 continue-as-new 继续时，如果某个落选的活动或定时器
仍处于打开状态，Server 会在同一个事务中、在终态事件之前取消它：活动记录
`ActivityCancelled` 并带有 `cancellation_reason: run_closed`，定时器记录
`TimerCancelled`。终态事件之后不会追加任何内容，被取消活动的迟到结果会被拒绝，
而重放会忽略这些取消，因为工作流从未看到过它们。如果工作流需要某个落选成员的效果，
请在工作流返回之前等待它。

以 `abandon` 取消策略调度的活动，只有在运行于取消请求之后关闭时才会继续运行；
运行以其他任何方式关闭时，Server 也会取消它。
打开的子工作流遵循其[父关闭策略](./child-workflows.md#parent-close-policy)。

## 限制大规模扇出 {#bounded-fan-out}

没有任何 SDK 提供限制一个组中同时运行多少个调用的辅助工具。要处理大量条目，
请启动一个包含几百个调用的组，等待它完成，再启动下一个组；或者把每一批移到一个
[子工作流](./child-workflows.md#fan-out-cost)中。让每个组保持在待处理活动、
子工作流和定时器上限之内，并在历史变长时使用[继续为新运行](./continue-as-new.md)。
