---
sidebar_position: 6
title: 工作流 API
sidebar_label: 工作流 API
description: 跨 SDK 参考：工作流代码可以调用的持久操作、它们记录的 Server 命令，以及每个操作在 Go、PHP、Python、Rust 和 TypeScript 中的名称。
tags:
  - reference
  - workflows
  - api
keywords:
  - 工作流 API
  - 工作流命令
  - 持久工作流 SDK 参考
---

# 工作流 API {#workflow-api}

本页把工作流代码可以调用的每个持久操作，对应到它记录的 Server 命令以及它在每个 SDK 中的名称。
各操作的具体行为请阅读其功能页面：

- [工作流](./workflows.md)：工作流的结构和重放模型。
- [活动](./activities.md)：副作用、重试和路由。
- [本地活动](../features/local-activities.md)：在工作流 Worker 中执行的短时活动工作。
- [信号](../features/signals.md)、[更新](../features/updates.md)和
  [查询](../features/queries.md)：发送给工作流的消息。
- [定时器](../features/timers.md)、
  [条件等待](../features/condition-waits.md)和
  [继续为新运行](../features/continue-as-new.md)：长期运行的控制流。

每个 SDK 指南都有完整的签名：
[Go](../polyglot/go.md)、[PHP](../polyglot/php.md)、
[Python](../polyglot/python.md)、[Rust](../polyglot/rust.md) 和
[TypeScript](../polyglot/typescript.md)。

## Server 接受什么 {#what-the-server-accepts}

工作流代码从不直接调用 Server。持久调用会让 SDK 向工作流任务完成中添加一个命令，
Server 在一个事务中校验并记录整个命令列表。每个命令的字段参见
[命令类型](../polyglot/worker-protocol.md#command-types)。

| 命令 | 记录的效果 |
| --- | --- |
| `schedule_activity` | 调度一个活动任务，附带其队列、重试策略和超时。 |
| `record_local_activity` | 记录 Worker 在工作流任务期间运行的某个活动的结果。 |
| `start_timer` | 调度一个持久定时器。 |
| `start_child_workflow` | 以独立的工作流 ID 启动一次子工作流运行。 |
| `open_signal_wait`, `open_condition_wait` | 记录该运行正在等待某个信号或条件，可附带超时。 |
| `signal_external_workflow` | 向另一个工作流发送信号。 |
| `record_side_effect` | 记录由工作流代码计算一次的值。 |
| `record_version_marker` | 记录一个版本控制或补丁决策。 |
| `upsert_memo`, `upsert_search_attributes` | 更新运行的 memo 或其已索引的搜索属性。 |
| `complete_update`, `fail_update` | 以结果或失败关闭一个已接受的更新。 |
| `complete_workflow`, `fail_workflow`, `continue_as_new` | 关闭该运行。一次完成最多携带其中一个。 |

当命令类型未知（`422`，`unsupported_workflow_command`）、某个命令无效
（`422`，并附带出错的字段），或者这些命令会超出
[结构限制](../constraints/structural-limits.md)时，Server 会拒绝整个完成，且不记录其中任何内容。

## 各 SDK 的持久操作 {#durable-operations-by-sdk}

<span id="durable-command-surface"></span>

| 操作 | Go | PHP | Python | Rust | TypeScript |
| --- | --- | --- | --- | --- | --- |
| 调用活动 | `workflow.CallActivity`, `workflow.CallActivityWithOptions` | `$context->activity()` | `ctx.schedule_activity()` | `ctx.activity()`, `ctx.activity_with_options()`, `ctx.activity_typed()` | `ctx.activity()` |
| 运行本地活动 | `workflow.CallLocalActivity` | `$context->localActivity()` | `ctx.local_activity()` | `ctx.local_activity()` | `ctx.localActivity()` |
| 启动子工作流 | `workflow.CallChildWorkflow` | `$context->childWorkflow()` | `ctx.start_child_workflow()` | `ctx.start_child_workflow()` | `ctx.child()` |
| 等待一段时间 | `workflow.Sleep` | `$context->sleep()` | `ctx.sleep()`, `ctx.start_timer()` | `ctx.sleep()`, `ctx.start_timer()` | `ctx.sleep()` |
| 等待条件 | `workflow.AwaitCondition` | `$context->waitCondition()` | `ctx.wait_condition()` | `ctx.wait_condition()` | `ctx.condition()` |
| 接收信号 | `workflow.AwaitSignal`, `worker.RegisterSignal` | `#[Signal]` 方法、`$context->signals()` | `@workflow.signal` 方法 | `ctx.next_signal()`, `ctx.signals()` | `ctx.waitForSignal()`, `ctx.setSignalHandler()` |
| 应答查询 | `worker.RegisterQuery` | `#[Query]` 方法 | `@workflow.query` 方法 | `Worker::register_query` | `ctx.setQueryHandler()` |
| 处理更新 | `worker.RegisterUpdate`, `worker.RegisterUpdateValidator` | `#[Update]` 和 `#[UpdateValidator]` 方法 | `@workflow.update` 和 `@workflow.update_validator` 方法 | `Worker::register_update`, `Worker::register_update_validator` | `ctx.setUpdateHandler()` |
| 向另一个工作流发送信号 | `workflow.SignalExternalWorkflow` | `$context->signalExternalWorkflow()` | `ctx.signal_external_workflow()` | `ctx.signal_external_workflow()` | `ctx.signalExternalWorkflow()` |
| 同时运行多个分支 | `workflow.Parallel`, `workflow.All` | `$context->all()`, `$context->parallel()` | `ctx.parallel()` | `ctx.parallel()`, `ctx.join()` | `ctx.all()`, `ctx.allSettled()` |
| 取最先完成的一个 | `workflow.Select` | `$context->select()` | `ctx.select()` | `ctx.select()`, `ctx.select_keyed()` | `ctx.race()`, `ctx.any()` |
| 记录副作用 | `workflow.SideEffect` | `$context->sideEffect()` | `ctx.side_effect()` | `ctx.side_effect()` | `ctx.sideEffect()` |
| 重放安全的随机值 | `workflow.RandomInt64`, `workflow.RandomUUID` | `$context->sideEffect()` | `ctx.random()`, `ctx.uuid4()`, `ctx.uuid7()` | `ctx.uuid_v4()` | `ctx.sideEffect()` |
| 重放安全的时间 | `ctx.Now()` | `$context->replayNow()` | `ctx.replay_now()` | `ctx.replay_now()` | `ctx.now()` |
| 为代码变更做版本控制 | `workflow.Patched`, `workflow.DeprecatePatch` | `$context->getVersion()`, `$context->patched()`, `$context->deprecatePatch()` | `ctx.get_version()`, `ctx.patched()`, `ctx.deprecate_patch()` | `ctx.get_version()`, `ctx.patched()`, `ctx.deprecate_patch()` | `ctx.getVersion()`, `ctx.patched()` |
| 更新 memo | `workflow.UpsertMemo` | `$context->upsertMemo()` | `ctx.upsert_memo()` | `ctx.upsert_memo()` | `ctx.upsertMemo()` |
| 更新搜索属性 | `workflow.UpsertSearchAttributes` | `$context->upsertSearchAttributes()` | `ctx.upsert_search_attributes()` | `ctx.upsert_search_attributes()` | `ctx.upsertSearchAttributes()` |
| 继续为新运行 | `workflow.ContinueAsNew` | `$context->continueAsNew()` | `ctx.continue_as_new()` | `ctx.continue_as_new()` | `ctx.continueAsNew()` |
| 读取工作流 ID 和运行 ID | `ctx.WorkflowID()`, `ctx.RunID()` | `$context->workflowId`, `$context->runId` | `ctx.workflow_id`, `ctx.run_id` | `ctx.workflow_identity()` | `ctx.workflowId`, `ctx.runId` |
| 记录日志且重放时不重复 | `ctx.Logger()` | `$context->logger()` | `ctx.logger` | `ctx.logger()` | `ctx.logger` |
| 用 saga 进行补偿 | `workflow.NewSaga` | `$context->saga()` | `ctx.saga()` | `ctx.saga()` | `ctx.saga()` |

从工作流函数返回会记录 `complete_workflow`，未捕获的失败会记录 `fail_workflow`。
取消作用域、工作流流和服务操作在各自的页面中介绍：
[取消](../features/cancel-and-terminate.md)、
[工作流流](../polyglot/workflow-streams.md)和
[服务操作](../polyglot/service-operations.md)。

[各 SDK 支持的功能](/docs/capabilities/)说明了各 SDK 之间的差异。
