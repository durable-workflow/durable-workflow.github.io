---
sidebar_position: 2
title: 工作流代码的规则
description: 工作流代码可以做什么、不可以做什么，原因何在，以及在 Go、PHP、Python、Rust 和 TypeScript 中用什么代替时钟、随机值、线程和普通日志。
tags:
  - determinism
  - replay
  - logging
keywords:
  - 确定性工作流
  - 工作流约束
  - 重放安全的时钟
  - 工作流日志
---

import Tabs from '@theme/Tabs';
import TabItem from '@theme/TabItem';

# 工作流代码的规则 {#workflow-constraints}

工作流能在崩溃后继续，是因为 Worker 可以重建它。Worker 会从头再次运行你的工作流函数，并把每个已完成步骤的记录结果交给它。这要求函数每次都以相同的顺序执行相同的步骤，也就是必须具有**确定性**。

活动适用另一条规则。重建工作流时，活动不会再次运行，但活动在失败后可能会运行第二次。因此，活动必须[可以安全地重复](./execution-guarantees.md)。

| | 工作流代码 | 活动代码 |
| --- | --- | --- |
| 网络、文件、数据库 | 否 | 是 |
| 时钟、随机值、新 ID | 只能通过 SDK | 是 |
| 等待 | 只能使用 SDK 定时器 | 是，但不能超过活动的时间限制 |
| 线程、goroutine、未等待的任务 | 否，请使用 SDK 的并行调用 | 是 |
| 会变化的全局状态、环境变量 | 否 | 是 |
| 日志 | 使用 SDK 的日志记录器 | 是 |

## 用什么代替 {#replacements}

<Tabs groupId="sdk-language">
<TabItem value="go" label="Go" default>

| 不要使用 | 改用 |
| --- | --- |
| `time.Now()` | `ctx.Now()` |
| `time.Sleep`、`time.After` | `workflow.Sleep` |
| `math/rand`、新 UUID | `workflow.RandomInt64`、`workflow.RandomUUID`、`workflow.SideEffect` |
| goroutine、channel、`select` | `workflow.Parallel`、`workflow.All`、`workflow.Select` |
| 遍历 map 来调度工作 | 排序后的键 |

[`workflowcheck` 分析器](../polyglot/go.md#workflowcheck)能找出工作流函数中的时钟读取、随机值、map 遍历、goroutine、channel 和常见 I/O。

</TabItem>
<TabItem value="php" label="PHP">

| 不要使用 | 改用 |
| --- | --- |
| `time()`、`new DateTimeImmutable()` | `$context->replayNow()` |
| `sleep()`、`usleep()` | `$context->sleep()` |
| `random_int()`、`uniqid()` | `$context->sideEffect()` |
| 直接调用 HTTP、数据库或缓存 | `$context->activity()` |
| 并发的持久调用 | `$context->all()`、`$context->select()` |

`replayNow()` 是工作流上一次等待结束的时间。在等待条件、查询和更新中，它会抛出 `ReplayClockUnavailable`；参见[对重放安全的工作流时间](https://php.durable-workflow.com/build/workflows-activities/#read-replay-safe-workflow-time)。

</TabItem>
<TabItem value="python" label="Python">

| 不要使用 | 改用 |
| --- | --- |
| `datetime.now()`、`time.time()` | `ctx.replay_now()`；`ctx.now()` 是运行固定不变的开始时间 |
| `time.sleep()`、`asyncio.sleep()` | `yield ctx.start_timer()` |
| `random.random()`、`uuid.uuid4()` | `ctx.random()`、`ctx.uuid4()`、`ctx.uuid7()` |
| 直接调用 HTTP、文件或数据库 | `yield ctx.schedule_activity()` |
| 线程或任务 | `ctx.parallel()`、`ctx.select()`，或 yield 一个命令列表 |

参见[确定性规则](../polyglot/python.md#replay-safe-code)。

</TabItem>
<TabItem value="rust" label="Rust">

| 不要使用 | 改用 |
| --- | --- |
| `SystemTime::now()` | `ctx.replay_now()` |
| `tokio::time::sleep` | `ctx.sleep()`、`ctx.start_timer()` |
| `thread_rng`、新 UUID | `ctx.uuid_v4()`、`ctx.side_effect()` |
| `tokio::select!`、`tokio::spawn` | `ctx.select()`、`ctx.parallel()` |
| 遍历 `HashMap` 来调度工作 | `BTreeMap` 或排序后的键 |

参见 [Rust 确定性规则](../polyglot/rust.md#rust-determinism-rules)。

</TabItem>
<TabItem value="typescript" label="TypeScript">

| 不要使用 | 改用 |
| --- | --- |
| `Date.now()`, `new Date()` | `ctx.now()` |
| `setTimeout` | `ctx.sleep()`, `ctx.condition()` |
| `Math.random()`, `crypto.randomUUID()` | `ctx.sideEffect()` |
| 对持久调用使用 `Promise.all()`、`Promise.race()` | `ctx.all()`, `ctx.race()`, `ctx.any()`, `ctx.allSettled()` |

如果任务用 `Promise.all()` 或 `Promise.race()` 等待两个或更多持久调用，Worker 会以 `ungrouped_concurrent_await` 拒绝该任务。工作流代码不在沙箱中运行；参见[定义工作流和活动](../polyglot/typescript.md#define)。

</TabItem>
</Tabs>

工作流需要知道的内容，请作为输入传入，或在活动中读取。如果工作流还有未关闭的运行，修改其步骤前请参见[在运行未关闭时修改工作流](../features/versioning.md)。

如果 Worker 无法让代码与历史匹配，它不会猜测。运行会停下并保持打开，直到你[部署匹配的代码](../features/versioning.md#blocked-run)。[重放测试](../testing.md)能在部署之前找出这样的代码。

## 日志 {#workflow-logging}

普通的日志调用会在每次重建工作流时都写入一行。SDK 的日志记录器只在第一次写入：

| SDK | 感知重放的日志记录器 |
| --- | --- |
| Go | `ctx.Logger()` 返回 Worker 的 `*slog.Logger`，带有运行和任务标识，并在重放期间丢弃记录。参见[指标与日志](https://go.durable-workflow.com/sdk/metrics/#Recorder)。 |
| PHP | `$context->logger()` 在 Server 接受工作流任务之后写入 Worker 的 PSR-3 日志记录器，并带有运行标识。参见[感知重放的工作流日志](https://php.durable-workflow.com/build/workflows-activities/#log-from-workflow-code)。 |
| Python | `ctx.logger` 在重放期间不输出，也不添加运行标识。参见[重放感知日志](https://python.durable-workflow.com/guides/observing/#log-from-a-workflow)。 |
| Rust | `ctx.logger()` 写入应用的 `tracing` 订阅者，并带有运行标识。参见[感知重放的 workflow 日志](https://rust.durable-workflow.com/durable_workflow/guide/observing/index.html#log-from-a-workflow)。 |
| TypeScript | `ctx.logger` 写入 Worker 的 `logger`，带有运行标识，并在重放期间丢弃记录。参见[`ctx.logger`](https://typescript.durable-workflow.com/api/sdk/workflow/WorkflowContext/#logger)。 |

Worker 崩溃时，某一行仍可能缺失或出现两次。如果某件事必须在工作流到达该处时发生，请把它放进活动。
