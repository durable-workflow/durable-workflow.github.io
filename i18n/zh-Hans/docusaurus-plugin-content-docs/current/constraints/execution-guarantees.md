---
sidebar_position: 4
title: 执行保证
description: Server 恰好记录一次的内容、可能运行两次的工作、Worker 丢失时会发生什么，以及用哪个 ID 作为幂等键。
tags:
  - idempotency
  - retries
  - leases
keywords:
  - 恰好一次
  - 至少一次
  - 幂等键
  - 租约过期
---

# 执行保证 {#execution-guarantees-and-idempotency}

- **历史是准确的。** 每个结果只记录一次。对同一步骤的第二次上报会被拒绝。
- **活动可能运行不止一次。** Worker 可能在完成工作之后、上报之前丢失。这时，下一次尝试会把工作再做一遍。

因此，你的活动必须经得起重复执行，其余的由 Server 负责。

## Worker 丢失时 {#lease-expiry-and-redelivery}

Worker 只能在有限的时间内持有任务，并在工作期间不断延长这段时间。一旦停止延长，Server 就会采取行动：

| 丢失的 Worker 持有的内容 | 会发生什么 |
| --- | --- |
| 工作流任务 | 另一个 Worker 接手，并根据历史重建工作流。这不消耗重试次数。 |
| 还有剩余尝试次数的活动 | 等待重试间隔后，开始新的尝试。 |
| 没有剩余尝试次数的活动 | 活动以 `lease_expired` 失败。工作流会收到该错误，如果不处理，工作流也会失败。 |

没有重试策略时，活动[只尝试一次](../defining-workflows/activities.md#options)，因此 Worker 丢失会使它失败。如果 Worker 在持有活动时注销，结果相同，原因为 `worker_deregistered`。

请为每个运行中的 Worker 设置各自的 `worker_id`。如果第二个进程注册了相同的 ID，第一个进程会失去它的工作流任务，SDK 的 Worker 会报错并停止。

## 让活动可以安全地重复 {#activity-execution-is-at-least-once}

- 向对方系统传递幂等键。
- 写入名称固定的位置，例如以订单命名的文件。
- 使用 upsert，或用一张表记住哪些 ID 已经处理过。
- 优先采用“设为 5”，而不是“加 1”。

有些事情无法安全地重复，例如发送邮件。这时要判断哪种情况更糟：发送两次，还是完全没有发送。如果绝不能发送两次，就只允许一次尝试，并在工作流中处理失败。

**失败并不代表什么都没发生。** Worker 可能在从银行卡扣款之后、上报之前崩溃。工作流看到的是活动失败，但款项已经扣除。

## 使用哪个 ID {#default-idempotency-surfaces}

| ID | 标识的对象 | 用途 |
| --- | --- | --- |
| 活动执行 ID | 一个活动，所有尝试都相同 | 传给其他系统的常规幂等键 |
| 活动尝试 ID | 一次尝试 | 仅当对方系统需要区分各次尝试时使用 |
| 你自己的键，例如订单 ID | 业务中的一个对象 | 对失败的运行执行 [redrive](../failures-and-recovery.md#redrive) 后也不得重复的工作，因为 redrive 会给活动一个新的执行 ID |
| 工作流 ID | 一个工作流 | [避免把同一个工作流启动两次](../defining-workflows/starting-workflows.md) |
| 信号或更新的请求 ID | 一条消息 | 在不确定是否成功时[重新发送](../polyglot/server-api-reference.md#command-keys) |

[活动](../defining-workflows/activities.md#idempotency-and-durable-identity)页面展示了如何在各 SDK 中读取这些 ID。

如果 Worker 在 Server 记录[本地活动](../features/local-activities.md)之前丢失，无论重试策略如何，本地活动都可能再次运行。
