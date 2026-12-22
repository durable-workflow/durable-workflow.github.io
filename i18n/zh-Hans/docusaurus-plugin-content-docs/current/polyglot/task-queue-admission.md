---
sidebar_position: 6
title: 任务队列准入
description: 为独立服务器调优 Worker 执行槽、服务器端队列预算和查询任务背压。
tags:
  - admission
  - operations
  - task-queues
  - bounded-growth
keywords:
  - 任务队列准入
  - 派发预算
  - 队列限制
  - 有界 Worker 队列
---

# 任务队列准入 {#task-queue-admission}

任务队列准入防止某个队列、租户或下游依赖占用整个 Worker 集群。Durable Workflow 在 Worker、服务器和查询任务层面提供准入控制：

- Worker 注册声明本地工作流和活动执行槽
- 查询任务使用有界待处理队列，使同步读取能够快速失败，避免无限增长

准入控制位于匹配契约之上。就绪工作如何被发现和租用，以及预算如何决定是否放行下一个任务，见[任务匹配与派发](/docs/polyglot/task-matching-dispatch)。

## 如何应用预算 {#how-the-budget-is-applied}

工作流和活动轮询从当前在命名空间与任务队列注册的 Worker 开始。每个 Worker 声明 `max_concurrent_workflow_tasks` 和 `max_concurrent_activity_tasks`；服务器汇总活动且未失联的 Worker，计算队列的已注册执行槽容量。

## 重试负载与下游预算 {#retry-load-and-downstream-budgets}

**首次尝试和重试都会计入**队列、namespace 和预算组的调度上限。上限覆盖不同工作流中成功领取的活动任务尝试，而不只是重试。达到上限后任务等待，本身不会让活动失败。schedule-to-start、schedule-to-close 和工作流期限仍在计时，因此等待可能耗尽已配置的超时。

将 Server 上限与有界活动尝试和退避结合。此 Python SDK 2.9.0 示例假设应用通过 `myapp.payments` 提供异步共享熔断器和支付客户端；在该客户端中限制 I/O，并使用稳定的下游幂等键。将 `charge` 注册到 `production` 中的 `payments` worker，将 `PaymentWorkflow` 注册到其工作流 worker：

```python
from durable_workflow import NonRetryableError, activity, workflow
from myapp.payments import breaker, payment_api

@activity.defn(name="payments.charge")
async def charge(order):
    if await breaker.is_open("payment-api"):
        raise NonRetryableError("payment-api breaker is open")
    return await payment_api.charge(order, idempotency_key=order["id"])

@workflow.defn(name="payments.order")
class PaymentWorkflow:
    def run(self, ctx, order):
        return (yield ctx.schedule_activity(
            "payments.charge", [order], queue="payments",
            retry_policy={"max_attempts": 3, "backoff_seconds": [2, 5]},
            start_to_close_timeout=10,
            schedule_to_start_timeout=30,
            schedule_to_close_timeout=90,
        ))
```

应用熔断器打开时，在支付请求前抛出 `NonRetryableError`；普通可重试支付错误最多按所设退避执行三次尝试。原始超时可能在三次尝试前到期。业务需要时，工作流可以捕获最终活动错误；未捕获的最终错误可能结束工作流。工作流总期限需单独设置。

## Worker 执行槽注册 {#worker-slot-registration}

需要为 Python 工作流和活动处理器提供独立进程资源时，使用[独立 Worker 进程示例](https://python.durable-workflow.com/guides/separate-workers/)。通过选择注册的处理器列表区分角色。两个并发值都必须为正数；需要限制跨进程总量时，应用服务器上限。

Python Worker 通过 `Worker(...)` 提供本地信号量，并在注册时发送相同的值：

```python
worker = Worker(
    client,
    task_queue="payments",
    workflows=[PaymentWorkflow],
    activities=[charge_card, send_receipt],
    max_concurrent_workflow_tasks=8,
    max_concurrent_activity_tasks=12,
)
```

自定义 HTTP Worker 向 `POST /api/worker/register` 发送执行槽字段：

```json
{
  "worker_id": "payments-python-1",
  "task_queue": "payments",
  "runtime": "python",
  "supported_workflow_types": ["payments.PaymentWorkflow"],
  "supported_activity_types": ["payments.charge_card", "payments.send_receipt"],
  "max_concurrent_workflow_tasks": 8,
  "max_concurrent_activity_tasks": 12
}
```

## 检查准入状态 {#inspect-admission}

调试时使用 CLI：

```bash
dw task-queue:list
dw task-queue:describe payments
dw task-queue:describe payments --json | jq '.admission'
```

服务器通过以下接口提供相同数据：

- `GET /api/task-queues`
- `GET /api/task-queues/{name}`

准入负载包含三部分：

```json
{
  "workflow_tasks": {
    "status": "accepting",
    "active_worker_count": 3,
    "configured_slot_count": 24,
    "leased_count": 8,
    "ready_count": 0,
    "available_slot_count": 16,
    "budget_source": "worker_registration.max_concurrent_workflow_tasks"
  },
  "activity_tasks": {
    "status": "saturated",
    "active_worker_count": 3,
    "configured_slot_count": 36,
    "leased_count": 36,
    "ready_count": 5,
    "available_slot_count": 0,
    "budget_source": "worker_registration.max_concurrent_activity_tasks"
  },
  "query_tasks": {
    "status": "accepting",
    "max_pending_per_queue": 16,
    "approximate_pending_count": 7,
    "remaining_pending_capacity": 9,
    "lock_supported": true,
    "budget_source": "server.query_tasks.max_pending_per_queue"
  }
}
```

## 状态参考 {#status-reference}

| 部分 | 状态 | 含义 |
|---------|--------|---------|
| 工作流／活动 | `accepting` | 活动 Worker 有可用执行槽，且没有服务器上限已满。 |
| 工作流／活动 | `saturated` | 已注册的 Worker 执行槽全部已租用，即使未配置服务器上限也是如此。 |
| 工作流／活动 | `no_slots` | 活动 Worker 为该任务种类注册了零个执行槽。 |
| 工作流／活动 | `no_active_workers` | 没有活动且未失联的 Worker 正在轮询该队列。 |
| 查询 | `accepting` | 待处理查询任务队列仍有容量。 |
| 查询 | `full` | 待处理查询任务已达到 `DW_QUERY_TASK_MAX_PENDING_PER_QUEUE`；新查询返回 HTTP `429`。 |

## 调优模式 {#tuning-pattern}

1. 首先根据进程能力设置 Worker 执行槽。CPU 密集的工作流任务并发通常低于 I/O 密集的活动任务。
7. 在负载下检查 `dw task-queue:describe <queue>`。`saturated` 表示需要增加 Worker 容量或减少工作流扇出；`throttled` 表示活动租约或派发速率上限正在发挥作用；`no_active_workers` 表示队列没有健康轮询方。

## 相关指南 {#related-guides}

- [Server](/docs/polyglot/server)
- [CLI](/docs/polyglot/cli)
- [Python SDK](/docs/polyglot/python)
- [Worker 协议](/docs/polyglot/worker-protocol)
