---
sidebar_position: 11
title: Saga
description: 当后续步骤失败时撤销已完成的步骤：Go、PHP、Python、Rust 和 TypeScript SDK 中的 saga 补偿，以及 Durable Workflow Server 为此记录的内容。
tags:
  - sagas
  - compensation
  - workflows
keywords:
  - saga 模式
  - 补偿
  - 补偿事务
  - 回滚
---

import Tabs from '@theme/Tabs';
import TabItem from '@theme/TabItem';

# Saga {#sagas}

saga 是由多个步骤组成的业务事务，每个步骤都是一个单独的活动，
在另一个系统中产生自己的效果。saga 不使用单个数据库事务，而是让每个已完成的步骤
注册一个补偿：一个撤销该步骤的活动。当后续步骤失败时，工作流会按相反顺序
运行已完成步骤的补偿。

行程预订是常见的例子：预订航班、预订酒店、刷卡扣款。如果扣款失败，
先取消酒店，再取消航班。

## Server 记录什么 {#what-the-server-records}

Server 没有 saga 命令，也没有 saga 事件。saga 就是普通的工作流代码：

- 每个正向步骤和每个补偿都是一个活动，以各自的 `ActivityScheduled`、
  `ActivityCompleted` 或 `ActivityFailed` 事件记录，并按各自的重试策略重试；
- 已注册补偿的列表保存在工作流内存中。重放会根据工作流代码和已记录的活动结果
  重建该列表，并复用已经运行过的补偿的结果；
- 如果工作流成功，就不会运行任何补偿，也不会记录任何补偿。

补偿只在工作流代码运行时运行。运行以何种方式停止，决定了它是否有机会执行补偿：

| 运行如何停止 | 补偿 |
| --- | --- |
| 某个活动或子工作流失败 | 工作流代码捕获该失败并执行补偿。 |
| 取消请求 | 工作流代码在其下一次持久调用处收到该请求，可以在清理截止时间之前执行补偿。活动属于清理命令，因此 Server 会接受它们；它会拒绝新的子工作流。参见[取消与终止](./cancel-and-terminate.md#request-cancellation)。 |
| 立即取消或终止 | 运行立即关闭。工作流代码不会运行，因此不会补偿任何内容。 |
| 工作流执行超时或运行超时 | 运行立即关闭，除非该运行在启动时设置了[截止时间触发的清理预留](./timeouts.md#timeout-cleanup)。 |

## 各 SDK 的 saga 辅助工具 {#saga-helpers}

| SDK | 辅助工具 | 顺序与失败 |
| --- | --- | --- |
| Go | `workflow.NewSaga(workflow.SagaOptions{})`, `saga.AddCompensation(name, fn)`, `saga.Compensate(ctx, err)` | 按相反顺序逐个运行。在第一个补偿失败时停止，并返回一个 `*workflow.SagaCompensationError`；`SagaOptions{ContinueOnError: true}` 会运行其余补偿并报告每个失败。 |
| PHP | `$context->saga()`, `$saga->addCompensation($activity, $args, $options)`, `$saga->run($forward)` 或 `$saga->compensate($failure)` | 在取消屏蔽内按相反顺序逐个运行。在第一个补偿失败时以 `SagaCompensationFailed` 停止。 |
| Python | `ctx.saga()`, `saga.add_compensation(activity, args, ...)`, `yield from saga.run(forward)` 或 `yield from saga.compensate(failure)` | 在取消屏蔽内按相反顺序逐个运行。在第一个补偿失败时以 `SagaCompensationFailed` 停止。 |
| Rust | `ctx.saga()`, `saga.add_compensation(activity, args)`, `saga.finish(outcome)` 或 `saga.compensate(error)` | 在取消屏蔽内按相反顺序逐个运行。在第一个补偿失败时以 `Error::SagaCompensationFailed` 停止。 |
| TypeScript | `ctx.saga()`, `saga.addCompensation(activity, ...args)` 或 `saga.addCompensation(name, fn)`, `saga.run(forward)` 或 `saga.compensate(failure)` | 在取消屏蔽内按相反顺序逐个运行。在第一个补偿失败时以 `SagaCompensationFailed` 停止。 |

PHP、Python 和 Rust 的辅助工具以活动类型及其实参和选项的形式接受补偿。
Go 的辅助工具接受一个函数，因此补偿可以是任何工作流代码，例如一次活动调用或一个子工作流。
TypeScript 的辅助工具既可以接受活动引用及其实参，也可以接受一个具名函数。
这些辅助工具抛出的每种失败类型，都会同时保留触发补偿的失败和补偿自身的失败，
并附带补偿的注册顺序。没有任何辅助工具会并行运行补偿。

## 补偿失败的预订 {#compensate-a-failed-booking}

每个示例都会预订航班和酒店并刷卡扣款。补偿在其正向步骤成功之后注册，
因此扣款失败会先取消酒店、再取消航班，随后工作流以扣款的失败而失败。

<Tabs groupId="sdk-language">
<TabItem value="go" label="Go" default>

```go
package trips

import (
	dw "go.durable-workflow.com/sdk"
	"go.durable-workflow.com/sdk/workflow"
)

type Trip struct {
	ID string
}

var (
	ReserveFlight = dw.Activity[Trip, string]("trip.reserve-flight")
	CancelFlight  = dw.Activity[string, string]("trip.cancel-flight")
	ReserveHotel  = dw.Activity[Trip, string]("trip.reserve-hotel")
	CancelHotel   = dw.Activity[string, string]("trip.cancel-hotel")
	ChargeCard    = dw.Activity[Trip, string]("trip.charge")
)

func bookTrip(ctx workflow.Context, trip Trip) (string, error) {
	saga := workflow.NewSaga(workflow.SagaOptions{})

	flight, err := workflow.CallActivity(ctx, ReserveFlight, trip)
	if err != nil {
		return "", saga.Compensate(ctx, err)
	}
	saga.AddCompensation("cancel-flight", func(ctx workflow.Context) error {
		_, err := workflow.CallActivity(ctx, CancelFlight, flight)
		return err
	})

	hotel, err := workflow.CallActivity(ctx, ReserveHotel, trip)
	if err != nil {
		return "", saga.Compensate(ctx, err)
	}
	saga.AddCompensation("cancel-hotel", func(ctx workflow.Context) error {
		_, err := workflow.CallActivity(ctx, CancelHotel, hotel)
		return err
	})

	if _, err := workflow.CallActivity(ctx, ChargeCard, trip); err != nil {
		return "", saga.Compensate(ctx, err)
	}
	return "booked", nil
}
```

当每个补偿都成功时，`Compensate` 会返回触发补偿的失败，因此运行会以该失败而失败。
要在取消请求之后执行补偿，请把 `*workflow.CancellationError` 传给 `Compensate`；
返回其结果会把运行关闭为已取消。参见
[Go saga 补偿](https://go.durable-workflow.com/sdk/workflow/#Saga)。

</TabItem>
<TabItem value="php" label="PHP">

```php
<?php

use DurableWorkflow\Attribute\Workflow;
use DurableWorkflow\Worker\Saga;
use DurableWorkflow\Worker\WorkflowContext;

final class BookTripWorkflow
{
    #[Workflow('trip.book')]
    public function run(WorkflowContext $context, string $tripId): string
    {
        return $context->saga()->run(function (Saga $saga) use ($context, $tripId): string {
            $flight = $context->activity('trip.reserve-flight', [$tripId]);
            $saga->addCompensation('trip.cancel-flight', [$flight]);

            $hotel = $context->activity('trip.reserve-hotel', [$tripId]);
            $saga->addCompensation('trip.cancel-hotel', [$hotel]);

            $context->activity('trip.charge', [$tripId]);

            return 'booked';
        });
    }
}
```

`run()` 会对正向函数抛出的任何失败（包括取消请求）执行补偿，然后重新抛出它。
如果你在自己的 `try` 块中捕获失败，请自行调用 `$saga->compensate($failure)`。

请使用 PHP SDK 3.65.2 或更高版本。在 3.38.0 到 3.65.0 中，如果活动之后是本地活动或取消作用域，即使没有任何步骤失败，saga 也可能执行补偿。[3.65.1 发行说明](https://github.com/durable-workflow/sdk-php/releases/tag/3.65.1)说明了如何找到受影响的运行以及需要检查什么。从旧版本升级之前，请先让使用取消作用域的未结束运行完成，或将其终止。

请让任务队列的所有 worker 使用相同的设置，并在部署带有取消作用域的工作流之前，在所有 worker 上启用 `enableCooperativeCancellation`。没有启用该设置的 worker 无法执行作用域，因此工作流任务会失败，直到启用了该设置的 worker 接手。

worker 在被停止时（例如部署时），会先完成正在运行的活动。第二个信号会立即中断该活动，达到 `shutdownTimeoutSeconds` 上限时也是如此。该次尝试会计为失败，因此请为活动设置重试策略，并确保活动可以安全地重复执行。

</TabItem>
<TabItem value="python" label="Python">

```python
from durable_workflow import workflow


@workflow.defn(name="trip.book")
class BookTrip:
    def run(self, ctx, trip_id):
        def forward(saga):
            flight = yield ctx.schedule_activity("trip.reserve-flight", [trip_id])
            saga.add_compensation("trip.cancel-flight", [flight])

            hotel = yield ctx.schedule_activity("trip.reserve-hotel", [trip_id])
            saga.add_compensation("trip.cancel-hotel", [hotel])

            yield ctx.schedule_activity("trip.charge", [trip_id])
            return "booked"

        return (yield from ctx.saga().run(forward))
```

`run()` 会对普通失败或取消请求执行补偿，然后重新抛出它。
`add_compensation()` 还接受该活动的 `queue`、`retry_policy` 和超时。

</TabItem>
<TabItem value="rust" label="Rust">

```rust
use durable_workflow::{json, Worker};

pub fn register(worker: &mut Worker) {
    worker.register_workflow("trip.book", |ctx, input| async move {
        let trip_id = input.get(0).cloned().unwrap_or_default();
        let mut saga = ctx.saga();
        let outcome = async {
            let flight = ctx.activity("trip.reserve-flight", json!([trip_id.clone()])).await?;
            saga.add_compensation("trip.cancel-flight", json!([flight]))?;

            let hotel = ctx.activity("trip.reserve-hotel", json!([trip_id.clone()])).await?;
            saga.add_compensation("trip.cancel-hotel", json!([hotel]))?;

            ctx.activity("trip.charge", json!([trip_id])).await?;
            Ok(json!("booked"))
        }
        .await;

        saga.finish(outcome).await
    });
}
```

`finish()` 会原样返回成功的结果，或者执行补偿后返回失败。
`add_compensation_with_options()` 用于设置补偿活动的选项。

</TabItem>
<TabItem value="typescript" label="TypeScript">

```ts title="book-trip.ts"
import { defineActivity, defineWorkflow } from '@durable-workflow/sdk/workflow';

const reserveFlight = defineActivity<[tripId: string], string>('trip.reserve-flight');
const cancelFlight = defineActivity<[flightId: string], string>('trip.cancel-flight');
const reserveHotel = defineActivity<[tripId: string], string>('trip.reserve-hotel');
const cancelHotel = defineActivity<[hotelId: string], string>('trip.cancel-hotel');
const charge = defineActivity<[tripId: string], string>('trip.charge');

export const bookTrip = defineWorkflow('trip.book', async (ctx, tripId: string) => {
  return await ctx.saga().run(async (saga) => {
    const flight = await ctx.activity(reserveFlight, tripId);
    saga.addCompensation(cancelFlight, flight);

    const hotel = await ctx.activity(reserveHotel, tripId);
    saga.addCompensation(cancelHotel, hotel);

    await ctx.activity(charge, tripId);
    return 'booked';
  });
});
```

`run()` 会补偿正向函数抛出的任何失败，包括取消请求带来的 `CancelledError`，
然后重新抛出它。当你在自己的 `try` 块中捕获失败时，请自行调用
`saga.compensate(failure)`。`addCompensation(name, fn)` 注册一个函数，它接收
工作流上下文并发起自己的持久调用，例如一个子工作流。参见 TypeScript API 参考中的 [`Saga`](https://typescript.durable-workflow.com/api/sdk/workflow/Saga/)。

</TabItem>
</Tabs>

## 顺序与补偿失败 {#compensation-ordering}

补偿按注册的相反顺序逐个运行，因为后面的步骤往往依赖前面的步骤：
先释放座位分配，再取消它所属的航班。

补偿也可能失败。其活动会先按自己的重试策略重试；如果仍然失败，Go、PHP、Python、
Rust 和 TypeScript 的辅助工具会停止，并抛出一个补偿失败，其中指明失败的补偿并保留原始失败。
其余更早注册的补偿不会运行，除非工作流捕获该错误，否则工作流会以该错误而失败。
Go 的 `ContinueOnError` 选项会运行其余补偿并报告每个失败。请为补偿活动设置宽松的
重试策略，并让它们保持幂等，这样重试或 Worker 重启后的重放都是安全的。

## 结果不确定的正向步骤 {#uncertain-forward-outcomes}

辅助工具在正向步骤返回之后才注册其补偿。正向步骤可能已经
在另一个系统中生效，但从工作流的角度看仍然失败，例如在服务提供方已提交之后超时，
或者其最后一次尝试丢失。这样的步骤不会注册补偿，因此 saga 不会撤销它。

请在活动边界处理这种情况：

- 为每个正向活动提供一个稳定的幂等键，例如
  [逻辑活动执行 ID](../constraints/execution-guarantees.md#default-idempotency-surfaces)
  或某个业务键，使重试不会重复产生效果；
- 当正向步骤在可能已生效之后失败时，捕获该失败，并调用一个活动按该键查找这个效果，
  如果它存在就将其撤销，然后再补偿之前的步骤。

## 在截止时间之前补偿 {#deadline-driven-compensation}

工作流超时会在不恢复工作流代码的情况下关闭运行，因此当 Server 强制执行截止时间时，
saga 不会运行。当某个业务截止时间应当撤销已完成的工作时，请改为在工作流代码中强制执行它：
用比工作流超时更短的定时器或带超时的[条件等待](./condition-waits.md)进行等待，
在其到期时执行补偿，并返回一个业务结果，例如 `expired`。把工作流超时留作最终兜底，
并为补偿活动及其重试预留足够的时间。

而在启动时设置了[截止时间触发的清理预留](./timeouts.md#timeout-cleanup)的运行，
会在其工作截止时间过去时收到一个取消式的中断，并可以在剩余时间内执行补偿。

## 在运行关闭之后补偿 {#compensation-after-the-run-closes}

saga 只在注册它的那次运行内部执行补偿。运行完成之后，Server 和 SDK 都不会保留
补偿义务，因此之后才到达的撤销请求（例如在发货工作流完成数天后才取消的订单）
需要一个专门的工作流：

1. 让正向工作流返回之后补偿所需的信息，例如预订 ID 和扣款 ID。
2. 当请求到达时，启动一个补偿工作流，其工作流 ID 由业务键派生，例如
   `refund-order-1042`，这样重复的请求会作为重复项被拒绝，而不会补偿两次。
   参见[工作流 ID](../defining-workflows/starting-workflows.md#instance-ids-and-run-ids)。
3. 在该工作流中，按相反顺序运行补偿活动，每个活动都保持幂等，并以业务 ID 作为键。

对于可能在正向工作流仍在运行时到达的取消，可以先作为
[取消请求](./cancel-and-terminate.md#request-cancellation)发送；
如果运行已经关闭，则改为启动补偿工作流。
