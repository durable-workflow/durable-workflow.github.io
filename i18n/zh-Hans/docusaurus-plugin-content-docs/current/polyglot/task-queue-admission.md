---
title: 任务队列
description: 任务如何到达你的 Worker，如何限制同时运行的数量，以及任务队列出现等待时该怎么办。
tags:
  - task-queues
  - workers
  - operations
keywords:
  - 任务队列
  - Worker 槽位
  - 并发限制
  - 没有活跃的 Worker
---

# 任务队列 {#task-queue-admission}

任务队列就是一个名称，例如 `orders`。工作流或活动会被放入某个队列，Worker 则从启动时指定的队列中取出任务。你不需要创建队列，只要有人使用了它的名称，它就存在。

在有理由使用第二个队列之前，请只使用一个：

- **活动由另一个程序或另一种语言运行。** 给它们各自一个队列。
- **外部系统同时只能承受少量调用。** 参见[下文](#retry-load-and-downstream-budgets)。
- **有些工作不能排在其他工作后面等待**，例如排在夜间导入之后。

如果要隔离客户或环境，请改用[命名空间](./namespace-auth-workers.md)。

## 任务如何到达 Worker {#task-matching}

Worker 向 Server 请求自己队列中的任务。Server 会给它一个它能运行的任务：该 Worker 必须注册了相应的工作流或活动类型，并且[构建 ID](./worker-build-id-rollout.md) 必须匹配。Worker 在有限的时间内持有任务，并在工作期间延长这段时间。

如果 Worker 崩溃，这段时间就会耗尽。工作流任务会交给另一个 Worker。活动则会再次尝试，除非其[重试策略](../defining-workflows/activities.md#options)不允许更多尝试。

## 限制同时运行的数量 {#worker-slots}

每个 Worker 进程都有一定数量的槽位，分别用于工作流任务和活动。槽位全部占用时，任务会在队列中等待。

| SDK | 工作流任务 | 活动 |
| --- | --- | --- |
| Go | `MaxConcurrentWorkflowTasks`, 10 | `MaxConcurrentActivityTasks`, 10 |
| PHP | 每个进程一次处理一个任务，因此请启动更多进程 | 相同 |
| Python | `max_concurrent_workflow_tasks`, 10 | `max_concurrent_activity_tasks`, 10 |
| Rust | `.max_concurrent_workflow_tasks()`, 10 | `.max_concurrent_activity_tasks()`, 10 |
| TypeScript | `maxConcurrentWorkflowTasks`, 4 | `maxConcurrentActivityTasks`, 8 |

进程越多，槽位就越多。如果某个队列不能超过某个上限，请将两个数字相乘来计算。

## 保护外部系统 {#retry-load-and-downstream-budgets}

某支付服务商允许同时进行十次调用。请将该活动放入单独的队列 `payments`，并为其启动总共十个槽位的 Worker。所有工作流都可以使用这个队列，而它们加起来同时进行的调用绝不会超过十次。

- **槽位限制的是同时进行的调用数，而不是每分钟的调用数。** 要限制后者，请在活动中使用限流器。
- **等待不算失败**，但活动开始的时间限制和整个活动的时间限制仍在计时。
- **[本地活动](../features/local-activities.md)不受此限制约束**，因为它在工作流 Worker 中运行。

外部系统停机时，可以暂停它的活动，稍后再让它们继续：

```bash
dw task-queue:pause-activities payments --reason='payment provider is down'
dw task-queue:resume-activities payments
```

## 任务等待时 {#status-reference}

```bash
dw task-queue:describe payments
```

| 状态 | 含义 | 处理方法 |
| --- | --- | --- |
| `accepting` | Worker 有空闲槽位 | 如果任务仍在等待，请检查是否有 Worker 注册了它的类型 |
| `saturated` | 所有槽位都已占用 | 启动更多 Worker，或给它们更多槽位 |
| `no_slots` | Worker 没有用于这类任务的槽位 | 检查 Worker 的设置 |
| `no_active_workers` | 没有 Worker 请求这个队列的任务 | 启动一个，并核对队列名称、命名空间和 Server 的地址 |
| `full` | 已有 16 个[查询](../features/queries.md)处于打开状态。更多查询会等待名额，如果没有及时空出，就会收到 `query_task_queue_full` | 减少查询，或启动更多 Worker |

`dw debug workflow <workflow-id>` 会显示未关闭的工作流正在等待哪个队列和哪种类型。

## 将活动移到另一个队列 {#recorded-activity-queues}

步骤被安排时，队列就会记录下来。因此，代码中的更改只对新步骤生效。对于已经在等待的步骤，请在旧队列上保留一个 Worker：

1. 为新队列启动 Worker。
2. 部署指定了新队列的工作流代码。
3. 保留旧 Worker，直到 `dw task-queue:retirement <old queue>` 显示不再有任何内容需要它们。

如果过早停止了它们，请为旧队列重新启动一个。修复工作流并不会移动活动。
