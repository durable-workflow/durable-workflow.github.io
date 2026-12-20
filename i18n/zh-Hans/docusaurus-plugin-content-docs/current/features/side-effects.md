---
sidebar_position: 7
title: 副作用
description: 在 Go、PHP、Python、Rust 和 TypeScript SDK 中，把一个小的非确定性值在工作流历史中记录一次，使每次重放都看到相同的值。
tags:
  - side-effects
  - determinism
  - history
keywords:
  - 工作流副作用
  - 非确定性值
  - 重放安全的随机值
---

import Tabs from '@theme/Tabs';
import TabItem from '@theme/TabItem';

# 副作用 {#side-effects}

副作用在工作流中运行一小段非确定性代码，并把其结果记录到历史中。重放时，
Worker 返回已记录的值，而不是再次运行该代码，因此工作流每次都会走同一个分支。
它适用于小的本地值：一个随机令牌、一次本地配置读取，或一个挂钟时间快照。

## Server 记录什么 {#what-the-server-records}

Worker 运行回调，并返回一个 `record_side_effect` 命令，其 `result` 是编码后的值。
Server 记录一个 `SideEffectRecorded` 事件，其中包含该结果以及该副作用在运行中的序号。
与任何其他载荷一样，该值计入载荷限制；参见
[结构限制](../constraints/structural-limits.md)。

回调在 Worker 上、在一个工作流任务期间运行。在 Server 接受该任务的完成之前，
不会记录任何内容。如果 Worker 在此之前崩溃或任务失败，下一次尝试会再次运行回调，
并可能得到不同的值。一旦事件被记录，每次重放、查询和更新校验器都会读取它，
而绝不会运行回调。

## 记录副作用 {#record-a-side-effect}

每个示例都会在运行首次到达该处时读取一次部署的结账区域，并把它传给一个活动。
之后对环境的修改不会改变已经记录了该区域的运行。

<Tabs groupId="sdk-language">
<TabItem value="go" label="Go" default>

```go
package checkout

import (
	"os"

	dw "go.durable-workflow.com/sdk"
	"go.durable-workflow.com/sdk/workflow"
)

type Checkout struct {
	OrderID string
	Region  string
}

var Submit = dw.Activity[Checkout, string]("checkout.submit")

func checkout(ctx workflow.Context, input Checkout) (string, error) {
	region, err := workflow.SideEffect(ctx, func() (string, error) {
		return os.Getenv("CHECKOUT_REGION"), nil
	})
	if err != nil {
		return "", err
	}
	input.Region = region
	return workflow.CallActivity(ctx, Submit, input)
}
```

对于随机值，`workflow.RandomInt64` 和 `workflow.RandomUUID` 会替你记录一个副作用。

</TabItem>
<TabItem value="php" label="PHP">

```php
<?php

use DurableWorkflow\Attribute\Workflow;
use DurableWorkflow\Worker\WorkflowContext;

final class CheckoutWorkflow
{
    #[Workflow('checkout.run')]
    public function run(WorkflowContext $context, string $orderId): string
    {
        $region = $context->sideEffect(
            static fn (): string => (string) getenv('CHECKOUT_REGION'),
        );

        return $context->activity('checkout.submit', [$orderId, $region]);
    }
}
```

</TabItem>
<TabItem value="python" label="Python">

```python
import os

from durable_workflow import workflow


@workflow.defn(name="checkout.run")
class Checkout:
    def run(self, ctx, order_id):
        region = yield ctx.side_effect(lambda: os.environ.get("CHECKOUT_REGION", ""))
        return (yield ctx.schedule_activity("checkout.submit", [order_id, region]))
```

对于随机值，`ctx.random()`、`ctx.uuid4()` 和 `ctx.uuid7()` 以运行为种子，
不需要副作用。

</TabItem>
<TabItem value="rust" label="Rust">

```rust
use durable_workflow::{json, Worker};

pub fn register(worker: &mut Worker) {
    worker.register_workflow("checkout.run", |ctx, input| async move {
        let order_id = input.get(0).cloned().unwrap_or_default();
        let region: String =
            ctx.side_effect(|| std::env::var("CHECKOUT_REGION").unwrap_or_default())?;
        ctx.activity("checkout.submit", json!([order_id, region])).await
    });
}
```

`ctx.uuid_v4()` 会替你把一个 UUID 记录为副作用。

</TabItem>
<TabItem value="typescript" label="TypeScript">

```ts title="checkout.ts"
import { defineActivity, defineWorkflow } from '@durable-workflow/sdk/workflow';

const submit = defineActivity<[orderId: string, region: string], string>('checkout.submit');

export const checkout = defineWorkflow('checkout.run', async (ctx, orderId: string) => {
  const region = await ctx.sideEffect(() => process.env['CHECKOUT_REGION'] ?? '');
  return await ctx.activity(submit, orderId, region);
});
```

回调必须同步返回其值。

</TabItem>
</Tabs>

## 何时改用活动 {#when-to-use-an-activity}

副作用没有重试策略、没有超时，也没有心跳，而且它在运行期间会占用工作流任务。
对于任何可能失败或耗时的工作，请使用[活动](../defining-workflows/activities.md)：

| 工作 | 使用 |
| --- | --- |
| 生成随机令牌或 ID | 副作用，或 SDK 的随机辅助函数 |
| 在决策时读取本地配置 | 副作用 |
| 调用外部 API | 活动 |
| 写入数据库或发送消息 | 活动 |
| 执行缓慢或可能抛出异常的计算 | 活动 |

## 副作用规则 {#side-effect-rules}

- **不做外部写入。** 回调在其结果被记录之前可能运行不止一次，
  因此它不得修改工作流之外的任何东西。
- **不做持久调用。** 不要在回调中启动活动、定时器、子工作流或等待。
- **值要小。** 结果存储在历史中，并在每次重放时被读取。
- **有意冻结。** 对于该运行，已记录的值永远不会改变。要跟踪一个在运行生命周期内会变化的值，
  请使用信号或活动。

[工作流约束](../constraints/workflow-constraints.md)列出了每个 SDK
用于时间、随机值和 ID 的重放安全辅助函数。
