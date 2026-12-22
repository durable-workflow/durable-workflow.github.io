---
sidebar_position: 15
title: 版本管理
description: 在 Go、PHP、Python、Rust 和 TypeScript SDK 中，借助 Durable Workflow Server 记录的补丁和版本标记、暂存补丁、版本使用情况检查以及兼容的工作流和活动参数，在运行未关闭时修改工作流代码。
tags:
  - versioning
  - determinism
  - deployments
keywords:
  - 工作流版本管理
  - patched
  - getVersion
---

import Tabs from '@theme/Tabs';
import TabItem from '@theme/TabItem';

# 版本管理 {#versioning}

工作流可以保持打开数月，而它们的代码一直在变化。Worker 会根据历史重放每个运行，
因此新代码必须以相同的顺序发出与记录该历史的代码相同的持久调用。
如果一处变更添加、删除或重新排列了某个活动、定时器、子工作流或等待，
那么每个已经越过该位置的运行在重放时都会失败。

版本标记可以解决这个问题。运行第一次到达某个变更点时，会记录它走了哪个分支。
重放时，运行读取记录下来的选择，而不是重新决定，因此旧运行保持旧路径，
新运行走新路径。

## Server 记录什么 {#what-the-server-records}

变更点会发送一个 `record_version_marker` 命令，其中带有一个 `change_id`，
以及整数值 `version`、`min_supported` 和 `max_supported`。如果变更 ID
为空或某个版本不是整数，Server 会拒绝该工作流任务完成。否则，它会记录一个
`VersionMarkerRecorded` 事件。

决定记录哪个版本并据此检查重放的是 Worker，而不是 Server：

- 第一次到达变更点的运行会记录受支持的最新版本。
- 已记录标记的运行会以该版本重放。
- 在变更点出现之前就已越过该位置的运行没有标记。它以默认版本 `-1` 重放，
  该版本选择旧分支。
- 如果记录的版本超出代码支持的范围，该运行的重放会失败。

每个逻辑变更使用一个变更 ID，并且绝不要把它复用于另一个变更。
标记属于它所在的运行：由继续为新运行启动的运行开始时没有任何标记。

## 为变更打补丁 {#patched}

`patched()` 是常用形式：它为新运行记录版本 `1` 并返回 true，
对于在变更点出现之前就已越过该位置的运行则返回 false。
每个示例都会在向订单扣款之前加入一次欺诈检查。

<Tabs groupId="sdk-language">
<TabItem value="go" label="Go" default>

```go
package orders

import (
	dw "go.durable-workflow.com/sdk"
	"go.durable-workflow.com/sdk/workflow"
)

type Order struct {
	ID string
}

var (
	CheckFraud = dw.Activity[Order, bool]("orders.check-fraud")
	Charge     = dw.Activity[Order, string]("orders.charge")
)

func processOrder(ctx workflow.Context, order Order) (string, error) {
	if workflow.Patched(ctx, "orders.fraud-check") {
		if _, err := workflow.CallActivity(ctx, CheckFraud, order); err != nil {
			return "", err
		}
	}
	return workflow.CallActivity(ctx, Charge, order)
}
```

</TabItem>
<TabItem value="php" label="PHP">

```php
<?php

use DurableWorkflow\Attribute\Workflow;
use DurableWorkflow\Worker\WorkflowContext;

final class ProcessOrderWorkflow
{
    #[Workflow('orders.process')]
    public function run(WorkflowContext $context, string $orderId): string
    {
        if ($context->patched('orders.fraud-check')) {
            $context->activity('orders.check-fraud', [$orderId]);
        }

        return $context->activity('orders.charge', [$orderId]);
    }
}
```

</TabItem>
<TabItem value="python" label="Python">

```python
from durable_workflow import workflow


@workflow.defn(name="orders.process")
class ProcessOrder:
    def run(self, ctx, order_id):
        if (yield ctx.patched("orders.fraud-check")):
            yield ctx.schedule_activity("orders.check-fraud", [order_id])
        return (yield ctx.schedule_activity("orders.charge", [order_id]))
```

</TabItem>
<TabItem value="rust" label="Rust">

```rust
use durable_workflow::{json, Worker};

pub fn register(worker: &mut Worker) {
    worker.register_workflow("orders.process", |ctx, input| async move {
        let order_id = input.get(0).cloned().unwrap_or_default();
        if ctx.patched("orders.fraud-check")? {
            ctx.activity("orders.check-fraud", json!([order_id.clone()])).await?;
        }
        ctx.activity("orders.charge", json!([order_id])).await
    });
}
```

</TabItem>
<TabItem value="typescript" label="TypeScript">

```ts title="process-order.ts"
import { defineActivity, defineWorkflow } from '@durable-workflow/sdk/workflow';

const checkFraud = defineActivity<[orderId: string], boolean>('orders.check-fraud');
const charge = defineActivity<[orderId: string], string>('orders.charge');

export const processOrder = defineWorkflow('orders.process', async (ctx, orderId: string) => {
  if (await ctx.patched('orders.fraud-check')) {
    await ctx.activity(checkFraud, orderId);
  }
  return await ctx.activity(charge, orderId);
});
```

</TabItem>
</Tabs>

运行会保留它针对某个变更 ID 做出的第一次决定，因此在该运行中，
之后以相同 ID 进行的调用会返回相同的答案。

## 范围版本 {#get-version}

当一个变更点经历多个版本时，`getVersion()` 接受代码支持的最旧和最新版本，
并返回应当运行的版本。新运行记录最新版本；没有标记的运行得到 `-1`。

| SDK | 调用 |
| --- | --- |
| Go | `version, err := workflow.GetVersion(ctx, "orders.pricing", workflow.DefaultVersion, 2)` |
| PHP | `$version = $context->getVersion('orders.pricing', -1, 2);` |
| Python | `version = yield ctx.get_version("orders.pricing", -1, 2)` |
| Rust | `let version = ctx.get_version("orders.pricing", -1, 2)?;` |
| TypeScript | `const version = await ctx.getVersion('orders.pricing', DEFAULT_VERSION, 2);` |

根据返回值分支，并为最小值和最大值之间的每个版本保留一个分支。
要添加一个版本，请提高最大值并添加它的分支。要删除最旧的分支，
请在[版本使用情况检查](#check-version-usage)显示已没有未关闭的运行需要它之后，
再提高最小值。此后，记录版本低于新最小值的运行在重放时会失败。

## 移除旧分支 {#deprecate-patch}

一旦没有任何未关闭的运行会走旧分支，就删除它，并在同一位置用
`deprecatePatch()` 替换 `patched()` 调用。该调用会为已记录标记的运行保留标记，
新运行也仍会记录它，因此清理前后两侧的历史都能重放。
当没有任何未关闭的运行带有该标记时，再移除这个调用本身。

| SDK | 调用 |
| --- | --- |
| Go | `workflow.DeprecatePatch(ctx, "orders.fraud-check")` |
| PHP | `$context->deprecatePatch('orders.fraud-check');` |
| Python | `yield ctx.deprecate_patch("orders.fraud-check")` |
| Rust | `ctx.deprecate_patch("orders.fraud-check")?;` |
| TypeScript | `await ctx.deprecatePatch('orders.fraud-check');` |

## 当运行无法跟上新代码时 {#blocked-run}

如果 Worker 用手头的代码无法重放某个运行，该运行就会停下来。它的历史仍然保留，但它不会自行继续，即使你已经换回旧代码也一样。Waterline 会显示 "Replay blocked" 以及代码中的位置。

1. 部署能够重放该运行的代码：旧代码，或加上 `patched()` 调用的新代码。
2. 对每个受阻的运行执行 `dw workflow:repair <workflow-id>`。对于正在进行限时等待的运行，Server 3.74.0 会拒绝修复；这时请改为再发送一次它的信号。

请在等待的时限到期之前完成。时限一过，工作流就会走“已超时”的分支，即使信号是在运行受阻期间按时到达的。

## 用于滚动部署的暂存补丁 {#staged-patches}

在滚动部署期间，新旧 Worker 会轮询同一个队列。如果使用普通的 `patched()`
调用，第一个新 Worker 会记录新分支，而领取该运行下一个任务的旧 Worker
将无法重放它。暂存补丁消除了这个时间窗口：Worker 声明它们能够重放的变更 ID，
在运维人员激活该变更之前，新的决策都保持旧分支；无法重放已记录补丁的 Worker
会把任务交给能够重放的 Worker。

暂存补丁需要启用了 `DW_WORKFLOW_TURN_ENROLLMENT=true` 的 Native Server 3.37.0
或更高版本，以及使用协议 1.24 的 Worker。Go、PHP、Python、Rust 和
TypeScript（0.4.0 及更高版本）的 Worker 会声明支持的补丁 ID。
[暂存补丁](../polyglot/staged-patches.md)介绍其生命周期（暂存、滚动发布、激活、
弃用和移除）、回滚以及示例。

## 退役分支前检查未关闭的运行 {#check-version-usage}

在提高最小版本或删除 `patched()` 的旧分支之前，请找出仍依赖它的未关闭运行。
查询时指定一个工作流类型、一个变更 ID，以及你想保留的最小版本。
对于 `patched()` 变更点，请使用最小值 `1`。

每个未关闭的运行都属于以下三种状态之一：

- **legacy（旧）**：它记录的版本低于最小值，因此会通过你想移除的分支进行重放。
- **current（当前）**：它记录的版本等于或高于最小值。
- **unknown（未知）**：它没有为该变更 ID 记录标记（`marker_absent`），
  或者它的历史不可用（`history_unavailable`）或无效（`history_invalid`）。

在变更点出现之前启动的运行会重放旧分支而不记录标记，因此它显示为
**unknown**，而不是 legacy。尚未到达变更点的运行同样是 unknown，
并且仍可能记录旧版本。只有在你已经停止可能仍会走旧路径的新启动之后，
并且 **legacy 和 unknown 都为零**时，才可以退役一个分支。

计数涵盖所有未关闭的运行，在任何状态筛选或分页限制之前统计，并且不包括已关闭的运行。
无论标记由哪个 SDK 记录，结果都相同。结果按运行 ID 分页；
做出任何更改后，请重新开始查询。

| 位置 | 方式 |
| --- | --- |
| Waterline | **Version usage** 页面。 |
| CLI | `dw workflow:version-usage <workflow-type> <change-id> --min-version=N`，可配合 `--state`、`--limit`、`--namespace` 和 `--json` 使用。 |
| Server API | Server 3.12.0 或更高版本上的 `GET /api/workflow-version-usage`，该版本会公布 `capabilities.workflow_version_usage`。 |
| Go | `c.WorkflowVersionUsage(ctx, client.VersionUsageOptions{WorkflowType: "orders.process", ChangeID: "orders.fraud-check", MinVersion: 1})` |
| PHP | `$client->workflowVersionUsage('orders.process', 'orders.fraud-check', 1)` |
| Python | `await client.workflow_version_usage("orders.process", "orders.fraud-check", 1)`，自 2.56.0 起 |
| Rust | `client.workflow_version_usage(VersionUsageOptions::new("orders.process", "orders.fraud-check", 1)).await?`，自 6.8.0 起 |
| TypeScript | 没有客户端方法；请使用 CLI 或 Server API。 |

较旧的 Server 会报告该检查不可用；它绝不会返回空结果。
该检查是一次实时观察，而不是部署屏障。

## 更换构建前进行重放 {#replay-before-changing-builds}

在提升新构建之前，请用它的确切代码重放具有代表性的未关闭和最近关闭的历史。
在回滚之前，请用旧构建重放由新构建写入的历史。请遵循
[重放测试关卡](../testing.md#replay-before-deployment)。兼容的构建组或定义指纹
并不能证明重放兼容性。

[Worker 构建 ID 发布](../polyglot/worker-build-id-rollout.md)介绍构建组、
提升、排空，以及在长期存在的链下一次
[继续为新运行](./continue-as-new.md#continue-on-a-promoted-build)时把它迁移到新构建。

## 演进已记录的入口参数 {#evolving-recorded-entry-arguments}

运行会保留启动时记录的参数，部署不会改写它们。重放时，Worker 会
**在任何工作流代码运行之前**把这些已记录的值绑定到当前的工作流入口点，
因此方法体内的 `patched()` 分支无法挽救不兼容的签名。

| 入口变更 | 对以 `[7]` 记录的运行的影响 |
| --- | --- |
| 添加一个带默认值的可选末尾参数 | 原参数仍可绑定；新参数取其默认值。 |
| 添加一个必需的末尾参数 | 旧运行没有可提供给它的值。 |
| 插入、删除或重新排列前部参数 | 已记录的值会进入错误的参数。 |
| 更改参数的类型，例如从整数改为字符串 | 已记录的整数并不会变成字符串。 |
| 在 Rust 中，为输入类型添加一个必需字段 | 已记录的输入无法解码。请改为添加一个可选字段或带有 Serde 默认值的字段。 |

优先采用追加式的可选末尾参数，或为不同的输入契约使用新的工作流类型。
请用真实运行的已存储输入测试新定义，包括持久等待之后的冷重放。

[安全地更改工作流输入](./changing-workflow-input.md)提供了一个完整示例，其中包含每个 SDK 的重放测试。

### 服务入口保护 {#service-sdk-entry-safeguard}

PHP、Python 和 Rust SDK 会在工作流代码运行之前检查已记录的入口参数。
不兼容的输入会以 `failure_reason: workflow_entry_arguments_mismatch`
使**工作流任务**失败；Worker 不会发送 `fail_workflow`，因此**运行**保持打开，
其输入、历史、构建固定和截止时间都保持不变。PHP 检查必需的位置参数及其声明的类型。
Python 检查参数数量和默认值；类型注解不会被强制执行。Rust 的类型化适配器检查输入能否解码。
Go 和 TypeScript SDK 不会报告这个原因。

请检查运行调试响应中的 `latest_workflow_task_failure.reason`，
恢复能够接受原始输入的代码，然后按照
[服务入口拒绝与恢复](../failures-and-recovery.md#service-entry-recovery)操作。
不要替换输入、修改历史或重置截止时间。成功绑定之后再抛出异常的应用代码，
仍会像往常一样使运行失败。替换 Worker 的安全路由还会用到
[入口验证 Worker 能力](../polyglot/worker-compatibility-routing.md#definition-fingerprint-evolution)。

## 演进活动参数和结果 {#evolving-activity-arguments-and-results}

活动有两个已存储的契约：调度时记录的参数，以及完成时记录的结果。
部署不会迁移其中任何一个。待处理的尝试或重试会收到原始参数，
并在领取它的任意 Worker 上运行，可能是运行旧构建的 Worker。重放时，
工作流代码会收到已记录的结果，而不会再次运行活动。匹配活动的类型和位置并不是
模式检查，因此载荷结构的变化可能让应用代码失败，却不会产生重放错误。

### 添加可选输入 {#additive-activity-input}

保留现有的位置参数及其含义，并把新输入作为带默认值的可选末尾参数添加
（PHP、Python、TypeScript），或作为输入结构体的可选字段添加（Go、Rust）。
默认值只会补上缺失的值；它不会转换不兼容的已记录值，也无法修复重新排列的参数。
请保持活动幂等：重试可能在部署之后运行。

### 使用回退值读取旧结果 {#additive-activity-result}

当新结果添加了一个字段时，工作流代码仍必须接受不含该字段的旧已记录结果。
读取该字段时请使用保持原有业务含义的回退值，例如默认币种，
并为每段仍可能被重放的历史（包括查询）保留该回退。
先部署兼容的读取方，再部署输出新结构的写入方。

### 为不同的契约使用新类型 {#incompatible-activity-contract}

对于重命名的字段、不同的表示方式或改变了的含义，请保持旧活动类型的注册，
并添加一个新类型。在调度调用处把切换放在 `patched()` 之后，
这样旧历史保留旧活动，新运行则调度新类型。活动内部的分支无法修复在其方法体运行之前
就已失败的参数，标记也不会改写已经在历史中的结果。

请用真实的软件包测试两个部署边界：用旧代码调度并用新代码运行活动，
然后用旧的活动代码完成并用新的工作流代码重放。另请查看
[信号载荷演进方法](./signals.md#evolve-a-signal-payload)。

如果你使用嵌入式 Laravel 库运行工作流，请参见
[将 Laravel 应用迁移到服务模式](/docs/laravel-adoption/)。
