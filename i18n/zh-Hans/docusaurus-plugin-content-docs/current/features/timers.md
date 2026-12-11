---
sidebar_position: 4
title: 定时器
description: 使用持久定时器和确定性的工作流时间，避免依赖进程的系统时钟状态。
tags:
  - timers
  - deterministic-time
  - waits
keywords:
  - 持久定时器
  - 确定性时间
  - 工作流当前时间
---

import TimerSimulator from '@site/src/components/TimerSimulator';

# 定时器 {#timers}

:::caution 嵌入式 Laravel 库

本页介绍嵌入式 Laravel 库（`durable-workflow/workflow`），该库已冻结：只获得安全修复，不再增加新功能。新项目请使用服务模式，参见[将 Laravel 应用迁移到服务模式](/docs/laravel-adoption/)。

:::

框架支持暂停工作流执行，并在稍后恢复。持久定时器可在重启和故障后继续存在，同时保持与工作流重放语义一致，适合实现延迟、重试逻辑或超时。

在工作流内调用 `timer($duration)` 使用定时器：

```php
use function Workflow\V2\timer;
use Workflow\V2\Workflow;

class MyWorkflow extends Workflow
{
    public function handle(): string
    {
        timer(30);

        return 'The workflow waited 30 seconds.';
    }
}
```

<TimerSimulator />

## 延迟分辨率 {#delay-resolution}

持久定时器的延迟以整数秒表示。请传入整数秒，例如 `timer(1)`。使用 PHP 间隔字符串或
`CarbonInterval` 时，正数时长中的小数秒会向上取整到下一整秒。因此，100 ms 会变成
1 秒。`timer(0)` 仍会在当前任务内触发。

服务模式下的 PHP 工作流使用 `WorkflowContext::sleep()` 和 `deferTimer()`。
从 PHP SDK 3.9.0 起，它们接受相同的字符串和间隔，并采用相同的取整方式；参见
[PHP SDK 时长](../polyglot/php.md#durations)。

到期只表示定时器可以被处理。队列延迟和 Worker 负载可能推迟实际处理，因此这种分辨率
并不保证精确的恢复时刻，也不会降低已记录时间戳的精度。要避免真实等待，请参阅
[测试指南](../testing.md#keeping-delay-tests-fast)。

定时器行为：

- 每次 `timer()` 调用都会创建持久定时器行及类型化 `TimerScheduled`、`TimerFired` 历史事件；被取代时还会记录 `TimerCancelled`
- 延迟定时器先执行专用定时器任务，再恢复工作流任务
- `timer(0)` 在工作流任务内直接触发，不创建定时器任务
- 重放和查询路径将类型化 `TimerScheduled`、`TimerFired` 和 `TimerCancelled` 历史视为定时器生命周期的权威依据，因此纯定时器会持续阻塞直到已提交的触发事件到达，所选运行详情也能从历史重建未完成、已触发或已取消的定时器等待
- Waterline 在运行详情和仪表板载荷中展示定时器等待
- 引擎级 `cancel()` 和 `terminate()` 命令以持久方式取代未完成的定时器等待，迟到的定时器作业不执行任何操作，不会重新打开运行

任意时长的定时器都适用于所有 Laravel 队列驱动，包括 Amazon SQS。引擎会将超过驱动单消息上限的长延迟透明地分段处理。

随机值或一次性分支输入等可安全重放的快照可使用 `sideEffect()`。

## 读取确定性时间 {#reading-deterministic-time}

工作流主体需要当前时间时，使用 `Workflow::now()` 或 `Workflow\V2\now()`，不要使用 Laravel 的 `now()` 辅助函数或 `Carbon::now()`：

```php
use function Workflow\V2\activity;
use function Workflow\V2\now;
use Workflow\V2\Workflow;

class DurationAwareWorkflow extends Workflow
{
    public function handle(string $name): array
    {
        $startedAt = Workflow::now();
        $greeting = activity(GreetingActivity::class, $name);
        $finishedAt = Workflow::now();

        return [
            'greeting' => $greeting,
            'took_ms' => $finishedAt->getTimestampMs() - $startedAt->getTimestampMs(),
        ];
    }
}
```

`Workflow::now()` 随执行器重放历史事件而推进。它返回重放已消费的最后一个活动完成、定时器触发、信号接收、条件解决或子工作流完成事件的 `recorded_at`。尚未消费事件时，返回运行的 `started_at`。在工作流 Fiber 之外，例如活动内，或转调非工作流辅助函数的查询方法内，会回退到系统时钟 `now()`。

使用 `Workflow::now()` 可保持工作流的确定性：即使两次重放之间系统时间已推进，同一历史的两次重放仍产生相同的时间值。

在持久步骤之间重复读取会返回同一个值。因此，围绕持久定时器的截止时间循环会结束，两个持久步骤之后读取值的差就是它们之间记录的经过时间。`sideEffect()` 等内联步骤也会把 `Workflow::now()` 移到该步骤的记录时间；服务模式 SDK 的时钟会把这次读取报告为不可用，因此移植此类代码之前请查看[各 SDK 的时钟差异](../polyglot/python.md#clock-differences-across-sdks)。

不要用工作流时间排列发出的事件：多个事件可能带有相同的值。请按 [Workflow Stream 偏移量](../polyglot/workflow-streams.md)、[发件箱序列](./message-streams.md)或工作流本地计数器排序。
