---
sidebar_position: 6
title: 暂存补丁
description: 先将工作流补丁部署到每个 Worker，再让任何运行采用新分支，然后激活、弃用并移除该补丁。
tags: [Go, PHP, Python, Rust, TypeScript, versioning, rollouts, operations]
keywords: [暂存补丁, 暂存工作流补丁, 滚动部署, patched, 弃用补丁, 工作流版本管理, 激活补丁]
---

import Tabs from '@theme/Tabs';
import TabItem from '@theme/TabItem';

# 暂存补丁 {#staged-patches}

暂存补丁让部署在任何运行采用某项工作流变更之前就能理解该变更。你发布同时包含两个分支的代码，等到任务队列上的每个 Worker 都能重放新分支，然后通过一次运维操作将其激活。

本页介绍服务模式：Native Server 搭配 Go、PHP、Python、Rust 或 TypeScript Worker。有关变更 ID、标记和版本使用检查，请参见[版本管理](../features/versioning.md)。

## 为什么要暂存补丁 {#why-stage}

滚动部署期间，新旧 Worker 轮询同一个任务队列。使用普通的 `patched()` 调用时，第一个到达变更点的新 Worker 会记录新分支。如果旧 Worker 领取了该运行的下一个任务，它无法重放自己没有的分支，任务就会因重放错误而失败。回滚也有同样的问题，只是方向相反。

暂存补丁消除了这个窗口期：

- 只有在队列上每个存活的工作流 Worker 都声明支持该变更之后，才会选择新分支。
- 激活是一个显式且有审计记录的运维步骤，与部署相互独立。
- 无法重放已记录补丁的 Worker 会将任务释放给兼容的 Worker。运行保持未关闭状态，不会被送去重放修复。

## 要求 {#requirements}

- 每个服务节点都设置了 `DW_WORKFLOW_TURN_ENROLLMENT=true` 的 Native Server。首个支持该功能的版本是 Server 3.37.0。开启纳入之前，请先升级数据库架构和每个服务节点；参见 Server 的[暂存工作流补丁](https://github.com/durable-workflow/server/blob/3.53.0/docs/native-crate.md#staged-workflow-patches)说明。
- 协商 Worker 协议 1.24 并声明其支持的补丁 ID 的 Worker。首个支持该功能的版本是 Go SDK v0.3.0、PHP SDK 3.47.0、Python SDK 2.40.0、Rust SDK 5.8.0 和 TypeScript SDK 0.4.0。本页示例使用 Go SDK v1.0.0、PHP SDK 3.52.0、Python SDK 2.44、Rust SDK 5.12.1 和 TypeScript SDK 0.4.0。
- 用于暂存和激活请求的 `operator` 或 `admin` 令牌。

只有使用逻辑工作流轮次的运行才能采用暂存补丁。当纳入已开启、至少有一个存活的工作流 Worker 服务该队列，且该队列上每个存活的工作流 Worker 都支持工作流轮次时，新运行才会被纳入。在空队列或混合队列上启动的运行在整个生命周期内都保留较旧的历史格式，暂存补丁在这类运行中始终采用旧分支。

## 声明并分支 {#declare-and-branch}

当 Worker 在其支持的补丁 ID 中列出某个变更 ID 时，该变更 ID 就成为暂存补丁。在工作流中保留两个分支，并用相同的 ID 调用 `patched()`。请使用布尔形式的 `patched()`，不要使用 `getVersion()`，因为暂存补丁始终使用 `-1` 到 `1` 的范围。

<Tabs groupId="sdk-language">
<TabItem value="go" label="Go" default>

```go
package orders

import (
	dw "go.durable-workflow.com/sdk"
	"go.durable-workflow.com/sdk/worker"
	"go.durable-workflow.com/sdk/workflow"
)

const PricingPatch = "pricing-v2"

type Order struct {
	ID string
}

var (
	ProcessOrder = dw.Workflow[Order, string]("orders.process")
	PriceV1      = dw.Activity[Order, string]("orders.price-v1")
	PriceV2      = dw.Activity[Order, string]("orders.price-v2")
)

func processOrder(ctx workflow.Context, order Order) (string, error) {
	if workflow.Patched(ctx, PricingPatch) {
		return workflow.CallActivity(ctx, PriceV2, order)
	}
	return workflow.CallActivity(ctx, PriceV1, order)
}

func NewWorker(endpoint, token string) (*worker.Worker, error) {
	var registry worker.Registry
	if err := worker.RegisterWorkflow(&registry, ProcessOrder, processOrder); err != nil {
		return nil, err
	}
	return worker.New(&registry, worker.Config{
		Endpoint:          endpoint,
		Token:             token,
		TaskQueue:         "orders",
		SupportedPatchIDs: []string{PricingPatch},
	}), nil
}
```

</TabItem>
<TabItem value="php" label="PHP">

```php
<?php

use DurableWorkflow\Attribute\Workflow;
use DurableWorkflow\Client;
use DurableWorkflow\Worker;
use DurableWorkflow\Worker\WorkflowContext;

final class OrderWorkflow
{
    public const PRICING_PATCH = 'pricing-v2';

    #[Workflow('orders.process')]
    public function run(WorkflowContext $context, string $orderId): string
    {
        if ($context->patched(self::PRICING_PATCH)) {
            return $context->activity('orders.price-v2', [$orderId]);
        }

        return $context->activity('orders.price-v1', [$orderId]);
    }
}

$client = new Client(
    baseUri: getenv('DURABLE_WORKFLOW_SERVER_URL'),
    token: getenv('DURABLE_WORKFLOW_AUTH_TOKEN'),
);

Worker::create($client, 'orders', supportedPatchIds: [OrderWorkflow::PRICING_PATCH])
    ->register(OrderWorkflow::class)
    ->run();
```

</TabItem>
<TabItem value="python" label="Python">

```python
import asyncio
import os

from durable_workflow import Client, Worker, workflow

PRICING_PATCH = "pricing-v2"


@workflow.defn(name="orders.process")
class OrderWorkflow:
    def run(self, ctx, order_id):
        if (yield ctx.patched(PRICING_PATCH)):
            return (yield ctx.schedule_activity("orders.price-v2", [order_id]))
        return (yield ctx.schedule_activity("orders.price-v1", [order_id]))


async def main():
    async with Client(
        os.environ["DURABLE_WORKFLOW_SERVER_URL"],
        token=os.environ["DURABLE_WORKFLOW_AUTH_TOKEN"],
    ) as client:
        worker = Worker(
            client,
            task_queue="orders",
            workflows=[OrderWorkflow],
            supported_patch_ids=[PRICING_PATCH],
        )
        await worker.run()


asyncio.run(main())
```

</TabItem>
<TabItem value="rust" label="Rust">

```rust
use durable_workflow::{Client, Worker};

const PRICING_PATCH: &str = "pricing-v2";

#[tokio::main]
async fn main() -> Result<(), Box<dyn std::error::Error>> {
    let client = Client::builder(std::env::var("DURABLE_WORKFLOW_SERVER_URL")?)
        .token(std::env::var("DURABLE_WORKFLOW_AUTH_TOKEN").ok())
        .build()?;
    let mut worker = Worker::new(client, "orders").supported_patch_ids(&[PRICING_PATCH])?;
    worker.register_workflow("orders.process", |ctx, input| async move {
        if ctx.patched(PRICING_PATCH)? {
            ctx.activity("orders.price-v2", input).await
        } else {
            ctx.activity("orders.price-v1", input).await
        }
    });
    worker.run().await?;
    Ok(())
}
```

</TabItem>
<TabItem value="typescript" label="TypeScript">

```ts title="staged.ts"
import { Worker } from '@durable-workflow/sdk/worker';
import { defineActivity, defineWorkflow } from '@durable-workflow/sdk/workflow';

const PRICING_PATCH = 'pricing-v2';
const priceV1 = defineActivity<[orderId: string], string>('orders.price-v1');
const priceV2 = defineActivity<[orderId: string], string>('orders.price-v2');

const processOrder = defineWorkflow('orders.process', async (ctx, orderId: string) => {
  if (await ctx.patched(PRICING_PATCH)) {
    return ctx.activity(priceV2, orderId);
  }
  return ctx.activity(priceV1, orderId);
});

const worker = new Worker({
  endpoint: process.env.DURABLE_WORKFLOW_SERVER_URL ?? 'http://localhost:8080',
  token: process.env.DURABLE_WORKFLOW_AUTH_TOKEN,
  taskQueue: 'orders',
  workflows: [processOrder],
  supportedPatchIds: [PRICING_PATCH],
});

await worker.run();
```

</TabItem>
</Tabs>

变更 ID 按精确值比较。它们不能为空，也不能以空白字符或 NUL 字符开头或结尾。空列表（Go 中为 `[]string{}`）让 Worker 在尚不支持任何补丁时就选择加入工作流轮次。省略该选项则保持普通注册。在不协商暂存补丁的 Server 上（例如 3.37.0 之前的 Native），已声明的补丁采用旧分支，不记录任何内容。3.52.1 之前的 PHP SDK 在这类 Server 上会回退为普通的 `patched()`，因此使用这些版本时不要依赖已声明的补丁。

## 生命周期 {#lifecycle}

| 步骤 | 你要做的操作 | 队列状态 | 首次到达变更点的运行 |
| --- | --- | --- | --- |
| 1. 暂存 | 在队列上注册该变更 ID。 | `unready` | 采用旧分支，不记录任何内容。 |
| 2. 滚动发布 | 部署声明该 ID 的 Worker。替换或停止其余 Worker。 | 只要有任何存活 Worker 缺少该 ID 就是 `unready`，之后变为 `inactive` | `unready`：同上。`inactive`：记录版本 `-1` 并采用旧分支。 |
| 3. 激活 | 在队列上激活该变更。 | `active` | 记录版本 `1` 并采用新分支。 |
| 4. 弃用 | 用 `deprecatePatch()` 替换 `patched()`，并删除旧分支。 | `active` | 记录版本 `1`。 |
| 5. 移除 | 当不再有历史需要它们时，删除该调用和声明。 | | 变更点不再存在。 |

在每个步骤中，已经做出决策的运行都会保持该决策：

- 已记录的标记在每次重放时决定分支，无论队列现在处于什么状态。记录了 `-1` 的运行在激活后仍停留在旧分支上。
- 如果运行的已提交历史在没有标记的情况下越过了变更点，该运行采用的是旧分支。重放会让它保持在旧分支上，在激活之后以及该运行再次到达同一变更 ID 时也是如此。
- 一个运行对每个变更 ID 只做一次决策。之后使用相同 ID 的 `patched()` 调用都返回第一次的结果。
- 队列状态在 Worker 领取任务时被固定。恰好在激活之前领取的任务仍按 `inactive` 做决策；下一次领取才会看到 `active`。

### 1. 暂存变更 {#stage}

暂存会为一个命名空间和任务队列注册该变更 ID。此时任何运行都不会发生变化。

```bash
curl -fsS -X POST "$DURABLE_WORKFLOW_SERVER_URL/api/task-queues/orders/staged-workflow-patches" \
  -H "Authorization: Bearer $DW_OPERATOR_TOKEN" \
  -H "X-Namespace: orders-prod" \
  -H "X-Durable-Workflow-Control-Plane-Version: 2" \
  -H "Content-Type: application/json" \
  -d '{"change_id": "pricing-v2"}'
```

响应包含 `outcome`（值为 `staged`，重复请求时为 `already_staged`）以及该补丁及其 `state`。纳入关闭期间，请求会被拒绝并返回 `409 workflow_turn_enrollment_disabled`。

### 2. 滚动发布声明该 ID 的 Worker {#roll-out}

部署包含两个分支并声明该 ID 的构建。新旧 Worker 可以并行运行。只要队列上有任何存活的工作流 Worker 缺少该 ID，补丁就保持 `unready`，新的决策会采用旧分支且不写入标记。

查看状态：

```bash
curl -fsS "$DURABLE_WORKFLOW_SERVER_URL/api/task-queues/orders/staged-workflow-patches" \
  -H "Authorization: Bearer $DW_OPERATOR_TOKEN" \
  -H "X-Namespace: orders-prod" \
  -H "X-Durable-Workflow-Control-Plane-Version: 2"
```

`patches` 中的每个条目包含 `change_id`、`state`（`unready`、`inactive` 或 `active`）、永久性的 `active` 标志，以及由谁、在何时暂存和激活了它。

当至少有一个存活的工作流 Worker 服务该队列，且每个存活的工作流 Worker 都声明了该 ID 时，补丁变为 `inactive`。仅处理活动的 Worker 不计入。繁忙的 Worker 仍然计入。未注销就停止的 Worker 会一直计入，直到其心跳过期。补丁处于 `inactive` 期间，新的决策会记录 `-1`，这样在激活任何内容之前，该运行对旧分支的选择就已经持久化。

### 3. 激活 {#activate}

```bash
curl -fsS -X POST "$DURABLE_WORKFLOW_SERVER_URL/api/task-queues/orders/staged-workflow-patches/activate" \
  -H "Authorization: Bearer $DW_OPERATOR_TOKEN" \
  -H "X-Namespace: orders-prod" \
  -H "X-Durable-Workflow-Control-Plane-Version: 2" \
  -H "Content-Type: application/json" \
  -d '{"change_id": "pricing-v2"}'
```

Server 在同一事务中检查就绪情况。如果没有存活的工作流 Worker，或者任何存活的工作流 Worker 缺少该 ID，它会以 `409 staged_workflow_patch_unready` 拒绝请求；对于未暂存的 ID，则以 `404 staged_workflow_patch_not_found` 拒绝。重复请求会返回 `already_active`。

激活后，新的领取会看到 `active`，首次到达变更点的运行会记录 `1` 并采用新分支。激活是永久性的。Server 会记录执行操作的运维人员和时间。

### 4. 弃用旧分支 {#deprecate}

删除旧分支之前，以最低版本 `1` 运行[版本使用检查](../features/versioning.md#check-version-usage)：

```bash
dw workflow:version-usage orders.process pricing-v2 --min-version=1 --namespace=orders-prod
```

只有当 **legacy** 和 **unknown** 都为零时才继续。legacy 统计记录了 `-1` 的未关闭运行。unknown 包括未记录标记就采用了旧分支的运行，以及尚未到达变更点的运行。

然后在同一位置、使用相同的 ID，用 `deprecatePatch()` 替换 `patched()`，并删除旧分支。请将该 ID 保留在 Worker 支持的补丁 ID 中：Worker 仍需要它来重放记录了标记的运行。

<Tabs groupId="sdk-language">
<TabItem value="go" label="Go">

```go
func processOrder(ctx workflow.Context, order Order) (string, error) {
	workflow.DeprecatePatch(ctx, PricingPatch)
	return workflow.CallActivity(ctx, PriceV2, order)
}
```

</TabItem>
<TabItem value="php" label="PHP">

```php
#[Workflow('orders.process')]
public function run(WorkflowContext $context, string $orderId): string
{
    $context->deprecatePatch(self::PRICING_PATCH);

    return $context->activity('orders.price-v2', [$orderId]);
}
```

</TabItem>
<TabItem value="python" label="Python">

```python
@workflow.defn(name="orders.process")
class OrderWorkflow:
    def run(self, ctx, order_id):
        yield ctx.deprecate_patch(PRICING_PATCH)
        return (yield ctx.schedule_activity("orders.price-v2", [order_id]))
```

</TabItem>
<TabItem value="rust" label="Rust">

```rust
worker.register_workflow("orders.process", |ctx, input| async move {
    ctx.deprecate_patch(PRICING_PATCH)?;
    ctx.activity("orders.price-v2", input).await
});
```

</TabItem>
<TabItem value="typescript" label="TypeScript">

```ts title="staged-deprecated.ts"
import { defineActivity, defineWorkflow } from '@durable-workflow/sdk/workflow';

const PRICING_PATCH = 'pricing-v2';
const priceV2 = defineActivity<[orderId: string], string>('orders.price-v2');

export const processOrder = defineWorkflow('orders.process', async (ctx, orderId: string) => {
  await ctx.deprecatePatch(PRICING_PATCH);
  return ctx.activity(priceV2, orderId);
});
```

</TabItem>
</Tabs>

`deprecatePatch()` 会在工作流中保留变更点，因此已记录的标记仍能匹配到一个调用。它不返回分支决策。

### 5. 移除调用 {#remove}

只有当没有任何未关闭运行、也没有任何你仍会重放的历史包含该 ID 的标记时，才能移除 `deprecatePatch()` 调用，并从支持的补丁 ID 中删除该 ID。这包括查询、离线重放测试和导出的历史。未声明该 ID 的 Worker 会释放其历史中含有该 ID 暂存标记的任何任务。大多数工作流可以无限期保留 `deprecatePatch()`。

Server 会在队列上保留该暂存变更。不要将该变更 ID 复用于其他变更。

## 回滚 {#roll-back}

在你可能回滚到的每个构建中都保留工作流轮次支持。使用工作流轮次的运行需要支持它的 Worker。以空补丁列表选择加入的回滚构建可以处理队列上的普通工作，同时由声明了该补丁的构建处理记录了该补丁的运行。

**激活之前。** 可以自由回滚。没有该 ID 的存活 Worker 会使补丁再次变为 `unready`，因此新的决策会采用旧分支且不写入标记。记录了 `-1` 的运行需要声明该 ID 的 Worker。缺少该 ID 的 Worker 会以原因 `unsupported_workflow_patch` 释放此类任务，任务会一直等待，直到有兼容的 Worker 轮询。在这些运行结束之前，至少保留一个声明该 ID 的 Worker。

**激活之后。** 激活无法撤销。回滚到缺少该 ID 的 Worker 会使补丁变为 `unready`：新的决策再次采用旧分支，而记录了 `1` 或 `-1` 的运行仍然需要声明该 ID 的 Worker。一旦每个存活 Worker 再次声明该 ID，新的决策就会采用新分支，因为激活仍然有效。在弃用之前，每个构建中都要保留旧分支，因为处于 `unready` 时的决策仍会使用它。如果新分支本身有误，请使用新的变更 ID 向前修复，并以同样的方式暂存和激活它。

**停止纳入新运行。** 在服务节点上设置 `DW_WORKFLOW_TURN_ENROLLMENT=false` 会停止纳入新运行，并拒绝暂存和激活请求。在纳入关闭期间启动的运行使用较旧的历史格式，因此会采用旧分支。已跟踪的运行保留其已记录的决策，仍然需要兼容的 Worker。

被释放的任务永远不会变成重放失败。真正的历史不匹配（例如工作流代码发生了变化）仍会走正常的[重放失败与修复](../failures-and-recovery.md)路径。

## 相关内容 {#related}

- [版本管理](../features/versioning.md)：变更 ID、标记和版本使用检查。
- [Worker 兼容性与路由](./worker-compatibility-routing.md)
- [Worker 构建 ID 发布](./worker-build-id-rollout.md)
- [暂存工作流补丁契约](https://github.com/durable-workflow/workflow/blob/main/docs/architecture/staged-workflow-patches.md)
