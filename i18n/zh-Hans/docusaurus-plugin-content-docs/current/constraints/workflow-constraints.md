---
sidebar_position: 2
description: Go、PHP、Python、Rust 和 TypeScript SDK 中工作流代码的确定性规则、替代时钟、随机数和 IO 的重放安全辅助函数，以及感知重放的日志记录。
---

import Tabs from '@theme/Tabs';
import TabItem from '@theme/TabItem';

# 工作流约束 {#workflow-constraints}

每个工作流任务都会把运行的历史交给 Worker，SDK 会从头再次运行工作流函数，
并把它发出的每个持久调用与已记录的事件逐一匹配。每次看到相同的历史时，
工作流函数都必须以相同的顺序发出相同的持久调用。如果做不到，SDK 就无法匹配历史，
工作流任务会失败，Server 会记录这次失败并重试该任务，而不是记录新的命令。

因此，工作流代码不得依赖在同一历史的多次运行之间可能变化的任何东西：

- **时钟。** 如果 SDK 提供重放安全的时钟，就使用它；也可以把时间作为参数传入，
  或用[副作用](../features/side-effects.md)记录它。使用持久定时器等待，
  绝不要让线程休眠。
- **随机数和新 ID。** 使用 SDK 的重放安全辅助函数或副作用。
- **IO 和实时状态。** 网络调用、文件、数据库、缓存、环境变量、当前用户
  和可变的全局状态都应放在活动中。把工作流需要的值作为参数传入，或在活动中读取它们。
- **并发。** 只通过 SDK 的并行和选择辅助函数并发执行持久调用。
  线程、goroutine 和普通的 promise 竞争的完成顺序取决于时机。
- **无序迭代。** 在基于映射调度工作之前，先对其键排序。
- **代码变更。** 更改运行中的工作流所发出的持久调用，需要一个
  [版本标记](../features/versioning.md)。

<Tabs groupId="sdk-language">
<TabItem value="go" label="Go" default>

| 不要使用 | 改用 |
| --- | --- |
| `time.Now()` | `ctx.Now()` |
| `time.Sleep`, `time.After` | `workflow.Sleep` |
| `math/rand`、新 UUID | `workflow.RandomInt64`, `workflow.RandomUUID`, `workflow.SideEffect` |
| goroutine、channel、`select` | `workflow.Parallel`, `workflow.All`, `workflow.Select` |
| 遍历映射来调度工作 | 排序后的键 |

[`workflowcheck` 分析器](../polyglot/go.md#workflowcheck)可以找出工作流函数中的时钟读取、
随机值、映射迭代、goroutine、channel 和常见 IO。

</TabItem>
<TabItem value="php" label="PHP">

| 不要使用 | 改用 |
| --- | --- |
| `time()`, `new DateTimeImmutable()` | `$context->replayNow()` |
| `sleep()`, `usleep()` | `$context->sleep()` |
| `random_int()`, `uniqid()` | `$context->sideEffect()` |
| 直接调用 HTTP、数据库或缓存 | `$context->activity()` |
| 并发的持久调用 | `$context->all()`, `$context->select()` |

在 SDK 无法确证时间的地方，`replayNow()` 会抛出 `ReplayClockUnavailable`；
参见[重放安全的工作流时间](../polyglot/php.md#replay-safe-workflow-time)。

</TabItem>
<TabItem value="python" label="Python">

| 不要使用 | 改用 |
| --- | --- |
| `datetime.now()`, `time.time()` | `ctx.replay_now()`；`ctx.now()` 是运行固定的启动时间 |
| `time.sleep()`, `asyncio.sleep()` | `yield ctx.start_timer()` |
| `random.random()`, `uuid.uuid4()` | `ctx.random()`, `ctx.uuid4()`, `ctx.uuid7()` |
| 直接调用 HTTP、文件或数据库 | `yield ctx.schedule_activity()` |
| 线程或任务 | `ctx.parallel()`、`ctx.select()`，或 yield 一个命令列表 |

参见[确定性规则](../polyglot/python.md#determinism-rules)。

</TabItem>
<TabItem value="rust" label="Rust">

| 不要使用 | 改用 |
| --- | --- |
| `SystemTime::now()` | `ctx.replay_now()` |
| `tokio::time::sleep` | `ctx.sleep()`, `ctx.start_timer()` |
| `thread_rng`、新 UUID | `ctx.uuid_v4()`, `ctx.side_effect()` |
| `tokio::select!`, `tokio::spawn` | `ctx.select()`, `ctx.parallel()` |
| 遍历 `HashMap` 来调度工作 | `BTreeMap` 或排序后的键 |

参见 [Rust 确定性规则](../polyglot/rust.md#rust-determinism-rules)。

</TabItem>
<TabItem value="typescript" label="TypeScript">

| 不要使用 | 改用 |
| --- | --- |
| `Date.now()`, `new Date()` | 未提供：TypeScript SDK 没有重放安全的时钟。请把时间作为参数传入，或用 `ctx.sideEffect()` 记录它。 |
| `setTimeout` | `ctx.sleep()`, `ctx.condition()` |
| `Math.random()`, `crypto.randomUUID()` | `ctx.sideEffect()` |
| 对持久调用使用 `Promise.all()`、`Promise.race()` | `ctx.all()`, `ctx.race()`, `ctx.any()`, `ctx.allSettled()` |

如果某个任务通过 `Promise.all()` 或 `Promise.race()` 等待两个或更多持久调用，
Worker 会以 `ungrouped_concurrent_await` 拒绝该任务。工作流代码在没有沙箱的情况下运行；
参见[定义工作流和活动](../polyglot/typescript.md#define)。

</TabItem>
</Tabs>

针对已记录历史的[重放测试](../testing.md)可以发现这些规则和工具遗漏的问题。

## 从工作流代码记录日志 {#workflow-logging}

SDK 在每个工作流任务上都会从历史中重放工作流，因此工作流代码中的普通日志调用
会在每个任务上再次写入。一个有 50 个步骤的工作流会把第一行日志写 50 次。
请改用 SDK 的感知重放的日志记录器。它只在代码首次运行时写入。

| SDK | 感知重放的日志记录器 |
| --- | --- |
| Go | `ctx.Logger()` 返回带有运行和任务标识的 Worker `*slog.Logger`，并在重放期间丢弃记录。参见[指标与日志](../polyglot/go.md#metrics)。 |
| PHP | 在 Server 接受工作流任务之后，`$context->logger()` 通过 Worker 的 PSR-3 日志记录器写入，并附带运行的标识。参见[感知重放的工作流日志](../polyglot/php.md#workflow-logging)。 |
| Python | `ctx.logger` 在重放期间保持静默，并且不会加入运行的标识。参见[感知重放的日志](../polyglot/python.md#replay-aware-logging)。 |
| Rust | `ctx.logger()` 写入应用的 `tracing` subscriber，并附带运行的标识。参见[感知重放的工作流日志](../polyglot/rust.md#workflow-logging)。 |
| TypeScript | `ctx.logger` 写入 Worker 的 `logger`，附带运行的标识，并在重放期间丢弃记录。参见[工作流标识和日志](../polyglot/typescript.md#identity-and-logging)。 |

日志记录是对进程的观察，而不是持久效果。请让工作流决策独立于重放状态和日志投递。
感知重放的日志记录器不是恰好一次的 outbox：如果 Worker 在 Server 接受任务
与写入日志之间崩溃，这些日志行就会丢失；Rust 的日志记录器还可能重复来自
一次从未提交的尝试的消息。请把持久的业务效果放在活动之后。
