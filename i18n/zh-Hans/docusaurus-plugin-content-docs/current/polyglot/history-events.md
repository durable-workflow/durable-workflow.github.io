---
sidebar_position: 7
title: 历史事件
description: Native Server 记录的每种历史事件类型、其写入时机、携带的负载成员，以及它是否给运行一个工作流任务。
tags:
  - worker-protocol
  - external-workers
  - polyglot
keywords:
  - 工作流历史事件
  - 历史事件负载
  - recorded_at 时间戳
  - Worker 重放历史
---

# 历史事件 {#history-events}

运行的历史是一个有序的事件列表。Worker 在每个工作流任务上重放它，控制平面将它提供给运维人员和工具。本页列出 Native Server 记录的每种事件类型、其写入时机、携带的负载成员，以及它是否给运行一个工作流任务。[工作流任务命令参考](./workflow-task-commands.md)说明哪个命令记录哪些事件。

负载成员按 Native 写入的形式列出。标记为可选的成员在没有值时省略。任何负载都可能新增成员，因此重放器应忽略它不认识的成员。

## Worker 不认识的事件类型 {#unknown-event-types}

较新的 Server 可能会记录 Worker 尚不认识的事件类型。Worker 会跳过这样的事件，并为每种类型写一行日志。

有一个例外。如果负载包含以下任一成员，该事件就属于工作流的某个步骤、作用域或等待：`sequence`、`workflow_sequence`、`operation_sequence`、`turn_sequence`、`activity_execution_id`、`child_call_id`、`condition_wait_id`、`scope_id`、`selection_group_id`、`service_call_id`、`signal_wait_id` 或 `timer_id`。跳过它可能会改变工作流的行为，因此 Worker 会改为让该工作流任务失败。随后 Server 会再次提供该任务，认识该类型的 Worker 可以接手。

## 事件封装 {#event-envelopes}

同一个已存储事件会以两种封装之一到达读取方。

**Worker 历史。** 工作流任务轮询携带 `history_events`，`POST /api/worker/workflow-tasks/{task_id}/history` 提供后续页面。每个事件为：

| 成员 | 类型 | 含义 |
| --- | --- | --- |
| `id` | 字符串 | 事件的 ID。 |
| `sequence` | 整数 | 事件在运行历史中的位置，从 1 开始。 |
| `event_type` | 字符串 | 本页列出的类型之一。 |
| `payload` | 对象 | 事件的成员。 |
| `recorded_at` | 字符串或 null | 精确到微秒的 RFC 3339 时间，例如 `2026-12-20T10:15:30.123456Z`。没有时间的导入事件为 null。 |
| `workflow_task_id` | 字符串或 null | 记录该事件时所在的任务。 |
| `workflow_command_id` | 字符串或 null | 事件所属的命令（启动、信号、更新、取消等）。 |
| `namespace` | 字符串 | 运行的命名空间。 |

在 Worker 历史中，负载值（`arguments`、`result`、`output`、`value`、`command.payload`、`activity.arguments`、`activity.result` 和 `exception.details`）始终是[负载封装](./avro-value-protocol.md) `{"codec": "avro", "blob": ...}`，或[外部负载引用](./server-api-reference.md#external-payload-reference-envelope)。

**控制平面历史。** `GET /api/workflows/{workflow_id}/runs/{run_id}/history` 应答 `{workflow_id, run_id, events, next_page_token}`，每个事件为：

| 成员 | 类型 | 含义 |
| --- | --- | --- |
| `sequence` | 整数 | 事件的位置。 |
| `event_type` | 字符串 | 事件类型。 |
| `timestamp` | 字符串或 null | 即 Worker 历史中称为 `recorded_at` 的时间。 |
| `principal` | 对象或 null | 其命令被该事件记录的调用方的 `{type, id, label}`。 |
| `payload` | 对象 | 事件的成员。 |

控制平面历史没有 `id`、`workflow_task_id`、`workflow_command_id` 或 `namespace`。要获取下一页，请将响应中的 `next_page_token` 作为同名查询参数发送。

**计划历史。** 计划生命周期事件不在任何运行的历史中。`GET /api/schedules/{schedule_id}/history` 以 `{schedule_id, namespace, events, next_cursor, has_more}` 提供它们，每个事件带 `id, sequence, event_type, payload, workflow_instance_id, workflow_run_id,
recorded_at`。`ScheduleTriggered` 会同时写入两处：计划的历史以及它启动的运行的历史。

### 快照 {#snapshots}

部分负载还携带快照，供读取方显示使用。重放不需要它们。

- `task`：记录该事件时所在的工作流、活动或定时器任务，带 `id`、`type`、`status`、`attempt_count`、`repair_count`、`queue`、`connection`，以及设置时的租约和派发时间。
- `command`：该事件记录的控制平面命令，带 `id`、`sequence`、`type`、`status`、`outcome`，命令携带输入时的 `payload` 封装，以及调用方的 `principal_*`、`request_*` 和 `correlation_id` 成员。

### 迟到的 `workflow_sequence` 成员 {#late-workflow-sequence}

在 Worker 历史中，其信号已被应用的 `SignalReceived` 事件会多携带一个负载成员 `workflow_sequence`：应用该信号的 `SignalApplied` 事件的序列。一旦 Worker 读取的历史包含该应用，这个成员就会出现，此后不再改变。已存储的事件本身从不改变，因此控制平面历史和历史导出显示的事件不带该成员。将缓存的 `SignalReceived` 与新获取的页面比较的 Worker，应将这两种形式视为同一个事件。参见[历史分页](./worker-protocol.md#paginated-history)。

### 工作流任务 {#wakes}

下文的“给运行一个工作流任务”是指 Server 为运行创建一个工作流任务，或并入一个已就绪的现有任务。在工作流任务完成过程中写入的事件属于该轮次，不会单独产生任务。

在 `all` [并行组](./workflow-task-commands.md#parallel-groups)中，成员的关闭事件只有在组得出结果时才会产生任务。成员的事件携带组字段 `parallel_group_id`、`parallel_group_kind`、`parallel_group_mode`、`parallel_group_base_sequence`、`parallel_group_size`、`parallel_group_index`、`parallel_group_path`，以及设置时的 `parallel_group_policy` 和 `selection_member_*` 字段。下文将这些字段称为组字段。

## 启动与关闭 {#start-and-close}

### `StartAccepted` {#startaccepted}

在启动请求被接受时写入：新运行启动、`use_existing` 启动返回活动运行，或运行被 redrive。

负载：`workflow_instance_id`、`workflow_run_id`、`workflow_type`、`workflow_class`、`workflow_command_id`、`memo`、`business_key`、`visibility_labels`、`search_attributes` 和 `outcome`（`started_new`、`returned_existing_active` 或 `redriven`）。返回的运行还带 `rejection_reason: null`。不单独产生工作流任务。

### `StartRejected` {#startrejected}

当具有相同工作流 ID 的启动作为重复启动被拒绝时，写入现有运行。

负载：`StartAccepted` 的成员，带 `outcome: "rejected_duplicate"` 和 `rejection_reason: "instance_already_started"`。

不产生工作流任务。

`StartRejected` 和第二个 `StartAccepted` 都不是步骤，重放会跳过它们。它们可能出现在打开的运行的历史中的任何位置，也可能位于同一步骤的事件之间。如果启动在运行关闭之后被拒绝，`StartRejected` 会追加在关闭事件之后。

### `WorkflowStarted` {#workflowstarted}

作为运行的第一个事件写入，同时创建其第一个工作流任务。

负载：`workflow_instance_id`、`workflow_run_id`、`workflow_type`、`workflow_class`、`workflow_command_id`，以及设置时的 `memo`、`business_key`、`search_attributes`、`visibility_labels`、`compatibility`、`execution_timeout_seconds`、`run_timeout_seconds`、`execution_deadline_at`、`run_deadline_at`、`workflow_timeout_limits`、`timeout_cleanup`（`{allowance_seconds, work_deadlines}`）和 `workflow_definition_fingerprint`。

当运行的 Worker 注册了命令契约时，运行的契约记录在这里：`declared_signals`、`declared_signal_contracts`、`declared_queries`、`declared_query_contracts`、`declared_updates`、`declared_update_contracts`、`declared_update_validators`、`declared_entry_method`、`declared_entry_mode` 和 `declared_entry_declaring_class`。参见[工作流任务中的信号和更新](./worker-protocol.md#signal-delivery-tasks)。

子运行会增加 `parent_workflow_instance_id`、`parent_workflow_run_id`、`parent_sequence`、`workflow_link_id`、`child_call_id`、`retry_policy` 和 `timeout_policy`；重试的子运行还会增加 `retry_attempt` 和 `retry_of_child_workflow_run_id`。continue-as-new 产生的运行会增加 `continued_from_run_id`、`workflow_link_id` 和可选的 `build_transition`。redrive 产生的运行会增加 `continued_from_run_id`、`resume_step_sequence`、`recovery_kind: "redrive"` 和 `replayed_started_at`。

### `WorkflowCompleted` {#workflowcompleted}

由 [`complete_workflow`](./workflow-task-commands.md#complete_workflow) 写入。关闭运行。

负载：`output`（封装）、`payload_codec: "avro"`，以及带 `type: "complete_workflow"`、`source: "worker_protocol"` 和 Worker 主体的 `command`。

如果运行的取消[来得太晚](../features/cancel-and-terminate.md#status-and-history)，`cancellation_too_late` 会包含该取消的 `request_id`、`requested_at` 和 `reason`。

### `WorkflowFailed` {#workflowfailed}

由 [`fail_workflow`](./workflow-task-commands.md#fail_workflow) 写入。关闭运行。

负载：`failure_id`、`source_kind: "workflow_run"`、`source_id`、`failure_category`、`non_retryable`、`exception_type`、`exception_class`、`message`、`exception`，以及带 `type: "fail_workflow"` 的 Worker 归属 `command`。可选：带 `failed_step_kind: "activity"` 的 `failed_step_sequence`。

如果运行的取消[来得太晚](../features/cancel-and-terminate.md#status-and-history)，`cancellation_too_late` 会包含该取消的 `request_id`、`requested_at` 和 `reason`。

### `WorkflowContinuedAsNew` {#workflowcontinuedasnew}

由 [`continue_as_new`](./workflow-task-commands.md#continue_as_new) 写入。关闭运行；下一次运行以它自己的 `WorkflowStarted` 开始。

负载：`sequence`、`continued_to_run_id`、`continued_to_run_number`、`workflow_link_id`、`closed_reason: "continued"` 和可选的 `build_transition`。

### `WorkflowTimedOut` {#workflowtimedout}

在运行的执行截止时间或运行截止时间过去时写入：截止时间之后运行的下一次 Worker 调用时，由针对带[超时清理](../features/cancel-and-terminate.md)的运行的后台清扫写入，或在超时清理结束时写入。关闭运行。

负载：`failure_id`、`timeout_kind`（`execution_timeout` 或 `run_timeout`）、`failure_category: "timeout"`、`message`、`exception_type: "workflow_timed_out"`、`execution_deadline_at`、`run_deadline_at`，以及可选的 `timeout_cleanup` 和 `cancellation_cleanup`。

### `WorkflowTimeoutCleanupStarted` {#workflowtimeoutcleanupstarted}

当带超时清理时间额度的运行到达其工作截止时间时写入。运行会收到一个取消请求和清理时间，而不是立即关闭。

负载：`workflow_command_id`、`timeout_kind`、`work_deadline_at`、`cleanup_deadline_at`、`hard_deadline_at` 和 `detected_at`。

### `CancelRequested` {#cancelrequested}

当被取消的运行没有什么需要清理时写入：还没有 Worker 领取它，或者它是单独启动的活动。随后立即写入 `WorkflowCancelled`。

负载：`workflow_command_id`、`workflow_instance_id`、`workflow_run_id`、`command_type: "cancel"` 和可选的 `reason`。

### `WorkflowCancelled` {#workflowcancelled}

在运行以已取消状态关闭时写入：紧接在 `CancelRequested` 之后，或在清理结束时。关闭运行。

负载：`workflow_instance_id`、`workflow_run_id`、`failure_id`、`failure_category`、`closed_reason`、`exception_type: "workflow_cancelled"`、`message` 和可选的 `reason`。`closed_reason` 为 `cancelled`；如果时间限制已用完，则为 `cleanup_timed_out`；如果清理以错误结束，则为 `cleanup_failed`。清理之后的关闭还会增加 `cancellation_cleanup`，带 `request_id`、`outcome`（`completed`、`deadline_expired`、`failed`、`not_delivered` 或 `unavailable`）、`cleanup_deadline_at`、`delivery_history_event_id`、`delivery_sequence` 和 `finished_at`。当 `outcome` 为 `failed` 时，它还带有 `failure`，包含错误的 `type` 和 `message`；如果错误由活动引起，还包含 `activity_execution_id`、`activity_type` 和 `sequence`。

### `TerminateRequested` {#terminaterequested}

由 `POST /api/workflows/{workflow_id}/terminate` 写入，或由父运行的 `terminate` 父级关闭策略写入。随后立即写入 `WorkflowTerminated`。

负载：`workflow_command_id`、`workflow_instance_id`、`workflow_run_id`、`command_type: "terminate"` 和可选的 `reason`。

### `WorkflowTerminated` {#workflowterminated}

紧接在 `TerminateRequested` 之后写入。关闭运行，不进行清理。

负载：`workflow_instance_id`、`workflow_run_id`、`failure_id`、`failure_category`、`closed_reason: "terminated"`、`exception_type: "workflow_terminated"`、`message` 和可选的 `reason`。

### `ArchiveRequested` {#archiverequested}

由 `POST /api/workflows/{workflow_id}/runs/{run_id}/archive` 在已关闭的运行上写入。

负载：`workflow_command_id`、`workflow_instance_id`、`workflow_run_id`、`command_type: "archive"`、`outcome`（`archived` 或 `archive_not_needed`）和可选的 `reason`。

### `WorkflowArchived` {#workflowarchived}

在 `ArchiveRequested` 之后、运行尚未归档时写入。

负载：`workflow_instance_id`、`workflow_run_id`、`archive_command_id` 和可选的 `reason`。

### `RepairRequested` {#repairrequested}

由修复请求写入，或在 Worker 关闭且其已租用任务被修复时写入。

负载：`workflow_command_id`、`workflow_instance_id`、`workflow_run_id`、`command_type: "repair"`、`outcome`（`repair_dispatched` 或 `repair_not_needed`）、`liveness_state`、`wait_kind`、`task_id` 和 `task_type`。

## 协作式取消 {#cooperative-cancellation}

参见[协作式取消](../features/cancel-and-terminate.md)。

### `CooperativeCancellationRequested` {#cooperativecancellationrequested}

由 `POST /api/workflows/{workflow_id}/cancel` 写入，在父运行的取消或关闭到达子运行时写入，由带有 `cancel_other` 的调度写入，或在超时清理开始时写入。给运行一个工作流任务。

负载：`workflow_command_id`、`workflow_instance_id`、`workflow_run_id`、`command_type: "request_cancellation"`、`cleanup_deadline_at`、可选的 `reason`，以及 `cancellation`：取消上下文，带 `schema`、`request_id`、`root_request_id`、`root_workflow_instance_id`、`root_workflow_run_id`、`parent_request_id`、`reason`、`requester`、`source`、`requested_at`、`cleanup_deadline_at`、`lineage`，超时情况下还带 `cause`。

### `CooperativeCancellationDelivered` {#cooperativecancellationdelivered}

由 `POST /api/worker/workflow-tasks/{task_id}/deliver-cancellation` 写入，即 Worker 将取消投递给一个被等待的操作时，或者在已取消作用域的错误离开最外层作用域的位置（`call_kind: "cancellation_scope"`）。

负载：`workflow_command_id`、`workflow_run_id`、`sequence`、`call_kind`、`cancellation`，以及可选的 `sequence_span`、`operation_sequence` 和 `operation_sequence_span`。

### `ParentCloseCancellationRequested` {#parentclosecancellationrequested}

在一个自身没有取消请求的正在关闭的父运行上写入一次，写入时机在它应用 `request_cancellation` 父级关闭策略之前。

负载：`parent_terminal_history_event_id`、`parent_terminal_event_type`，以及带 `source: "parent_close_policy"` 的 `cancellation`。

### `ParentClosePolicyApplied` {#parentclosepolicyapplied}

在因完成、失败、取消、终止或超时而关闭的父运行上，为每个应用了父级关闭策略的打开子运行各写入一次。continue-as-new 不应用任何策略。

负载：`child_instance_id`、`child_run_id`、`policy` 和 `reason`。使用 `request_cancellation` 时，还带 `request_id` 和 `cancellation`。

### `ParentClosePolicyFailed` {#parentclosepolicyfailed}

在策略无法应用时代替 `ParentClosePolicyApplied` 写入。

负载：`child_instance_id`、`child_run_id`、`policy`、`reason` 和 `error`。使用 `request_cancellation` 时，还带 `request_id`、`request_diagnostics` 和 `cancellation: null`。

## 取消作用域 {#cancellation-scopes}

参见[取消作用域路由](./workflow-task-commands.md#cancellation-scope-routes)。每个负载的 `schema` 指明其版本。

### `CancellationScopeOpened` {#cancellationscopeopened}

由 `cancellation-scopes/open` 路由写入。重复的请求不记录任何内容。

负载：`schema: "durable-workflow.cancellation-scope/v1"`、`workflow_run_id`、`sequence`、`scope_id`、`parent_scope_id`（默认 `root`）和 `shield_parent`。

### `ScopeCancellationRequested` {#scopecancellationrequested}

由 [`request_scope_cancellation`](./workflow-task-commands.md#request_scope_cancellation) 作为该命令的步骤写入。

负载：`schema: "durable-workflow.scope-cancellation-request/v1"`、`workflow_run_id`、`sequence`、`scope_id`、`request_outcome`（`accepted` 或 `existing`）、`request_id`、`request_history_event_id`、`reason`、`cleanup_timeout_seconds`，如果由更新的处理器请求，还有 `update_id`。`accepted` 请求在运行没有打开的工作流任务时给运行一个工作流任务。

### `CancellationScopeRequested` {#cancellationscoperequested}

为取消到达的每个作用域写入：`request_scope_cancellation` 指定的作用域、正在准备的作用域内部未受保护的作用域、运行收到协作式取消请求时根作用域内的作用域，以及超时清理到达的作用域。

负载：`schema: "durable-workflow.cancellation-scope-request/v1"`、`workflow_run_id`、`scope_id`、`parent_scope_id`（直接请求时为 null）、`request_id` 和 `cancellation`；如果是工作流自己取消了该作用域或包含它的作用域，还有 `cleanup_timeout_seconds`。当运行没有就绪或已租用的工作流任务时，给运行一个带 `resume_source_kind: "cancellation_scope_request"` 的工作流任务。

### `CancellationScopeRequestConflicted` {#cancellationscoperequestconflicted}

当一个已有取消请求的作用域从另一个不同的根请求继承取消请求时写入。第一个请求仍然有效。

负载：`schema`、`workflow_run_id`、`scope_id`、`parent_scope_id`、`reason: "cancellation_root_conflict"`、`accepted_cancellation` 和 `incoming_cancellation`。

### `CancellationScopeDeliveryPrepared` {#cancellationscopedeliveryprepared}

由 `cancellation-scopes/prepare` 路由写入。它确定投递将要取消的成员。

负载：`schema: "durable-workflow.cancellation-scope-preparation/v5"`、`workflow_run_id`、`scope_id`、`request_id`、`cancellation`、`sequence`、`call_kind`、`sequence_span`、`operation_sequence`、`operation_sequence_span`、`authority_deadline_at`，Worker [请求时](./workflow-task-commands.md#cancellation-scope-routes)才有的 `cleanup_ends_at`，以及成员列表 `activity_members`、`timer_members`、`wait_members`、`child_members` 和 `descendant_members`。

### `CancellationScopeDelivered` {#cancellationscopedelivered}

由 `cancellation-scopes/deliver` 路由在成员的取消事件之后写入。

负载：准备事件中除成员列表以外的成员，带 `schema: "durable-workflow.cancellation-scope-delivery/v1"` 和 `preparation_history_event_id`。

## 活动 {#activities}

活动事件共享一个活动负载：`activity_execution_id`、`activity_type`、`activity_class`、`sequence`，以及一个 `activity` 对象，带 `id`、`idempotency_key`、`sequence`、`type`、`class`、`activity_type`、`status`、`attempt_count`、`attempt_id`、`queue`、`payload_codec`、`closed_at`、`exception`、`local_activity`，以及设置时的 `arguments`、`retry_policy`、`cancellation_policy`、`cancellation_scope_id`、`worker_session`、`started_at`、`last_heartbeat_at` 和各截止时间。组成员还会增加组字段。来自 [`record_local_activity`](./workflow-task-commands.md#record_local_activity) 的事件还携带 `execution_mode: "local"`、`local_activity: true` 和 `workflow_task_id`。

### `ActivityScheduled` {#activityscheduled}

由 [`schedule_activity`](./workflow-task-commands.md#schedule_activity)、独立活动启动以及本地活动写入。创建活动任务，而不是工作流任务。

负载：活动负载，以及可选的 `grouped_workflow_turn_inputs_required: true`。

### `ActivityStarted` {#activitystarted}

在一次尝试开始时写入：活动轮询租用了它，或 `admit` 路由准入了它。

负载：带 `status: "running"` 的活动负载，以及 `activity_attempt_id` 和 `attempt_number`。

### `ActivityHeartbeatRecorded` {#activityheartbeatrecorded}

为每个被接受的活动心跳写入。被拒绝的心跳不记录任何内容。

负载：活动负载、`activity_attempt_id`、`attempt_number`、`heartbeat_at`、`lease_expires_at`、`progress`（`message`、`unit`、`current`、`total` 和 `details`，均为可选）以及 `activity_attempt`（`id`、`attempt_number`、`status`、`task_id`、`lease_owner`、`last_heartbeat_at`、`lease_expires_at`、`started_at`）。

### `ActivityRetryScheduled` {#activityretryscheduled}

在一次尝试失败或超时且重试策略允许再次尝试时写入。普通活动的重试会创建新的活动任务，而不是工作流任务。

历史保留活动的前十次尝试和最后一次尝试。最后一个 `ActivityStarted` 在 `attempts_not_recorded`（`first`、`last`）中说明两者之间的尝试，结束活动的事件在 `last_failure`（`attempt`、`kind`、`type`、`message`、`at`）中带有最后一次错误。

负载：活动负载、`activity_attempt_id`、`retry_task_id`、`retry_of_task_id`、`retry_available_at`、`retry_backoff_seconds`、`retry_after_attempt_id`、`retry_after_attempt`、`max_attempts`、`retry_policy`、`exception_type`、`exception_class`、`message`、`code`、`exception` 和 `activity_attempt`。超时会增加 `timeout_kind`；租约丢失会增加 `failure_reason`、`lease_expires_at`、`lease_owner` 和 `retry_reason`。

### `ActivityCompleted` {#activitycompleted}

在活动 Worker 报告结果或本地活动完成时写入。给运行一个工作流任务。

负载：带 `status: "completed"` 的活动负载、`activity_attempt_id`、`attempt_number`、`result`（封装）和 `payload_codec: "avro"`。

### `ActivityFailed` {#activityfailed}

在一次尝试失败且不再重试时写入：不可重试的失败、最后一次尝试、结果超过结构限制，或租约丢失。给运行一个工作流任务。

负载：活动负载、`activity_attempt_id`、`attempt_number`、`failure_id`、`failure_category`（`activity`、`structural_limit` 或 `internal`）、`non_retryable`、`exception_type`、`exception_class`、`message`、`code` 和 `exception`，以及可选的 `exception.causes`。

如果活动的 Worker 已丢失，`failure_reason` 为 `lease_expired` 或 `worker_deregistered`，`exception_type` 为 `activity_lease_expired`。对于本地活动，`exception_type` 为 `interrupted`。

### `ActivityTimedOut` {#activitytimedout}

在活动超时触发且不再重试时写入。给运行一个工作流任务。

负载：活动负载、`activity_attempt_id`、`attempt_number`、`failure_id`、`failure_category: "timeout"`、`timeout_kind`（`schedule_to_start`、`start_to_close`、`schedule_to_close` 或 `heartbeat`）、`message`、`exception_type: "activity_timed_out"`、`schedule_deadline_at`、`close_deadline_at`、`schedule_to_close_deadline_at` 和 `heartbeat_deadline_at`。

### `ActivityCancelled` {#activitycancelled}

在打开的活动被取消时写入：运行被取消、被终止、超时或自行关闭，协作式取消投递到该活动，`cancel_remaining` 组或 [`cancel_selection_operation`](./workflow-task-commands.md#cancel_selection_operation) 取消了它，或取消作用域投递到达了它。不单独产生工作流任务。

负载：带 `status: "cancelled"` 的活动负载、`activity_attempt_id`、`attempt_number`、`cancelled_at`、`activity_attempt`，以及按原因不同的 `workflow_command_id`、`cancellation_reason`（自行关闭时为 `run_closed`）、`cancellation_scope` 或 `parallel_group_cancellation`。

### `ActivityCancellationAcknowledged` {#activitycancellationacknowledged}

在活动 Worker 通过 `POST /api/worker/activity-tasks/{task_id}/acknowledge-cancellation` 确认取消，或在尝试被取消后报告结果时写入。等待该确认的被暂停的取消投递随后可以继续。

负载：`sequence`、`activity_execution_id`、`activity_attempt_id`、`lease_owner`、`cancellation_history_event_id`、`request_id`、`root_request_id`、`cleanup_deadline_at`、`callback_state: "stopped"`、`evidence_source`、`acknowledged_at`、`cleanup_ends_at` 和 `received_after_deadline`，后者以 `cleanup_ends_at` 为准。

`evidence_source` 说明等待为何结束：

- **活动已停止：** `activity_worker`、`activity_result` 或 `workflow_worker`。
- **没有人确认停止，** 因此活动可能仍在运行：`lease_expired`、`heartbeat_timeout`、`start_to_close_timeout`、`schedule_to_close_timeout` 或 `wait_limit`。参见[工作流等待多久](../features/cancel-and-terminate.md#wait-limit)。

## 定时器 {#timers}

### `TimerScheduled` {#timerscheduled}

由 [`start_timer`](./workflow-task-commands.md#start_timer) 写入，也为信号等待或条件等待的超时写入。创建定时器，而不是工作流任务。

负载：`timer_id`、`sequence`、`delay_seconds`、`fire_at`，以及设置时的 `cancellation_scope_id`、`cancellation_cleanup` 和组字段。等待超时会增加 `timer_kind`（`signal_timeout` 或 `condition_timeout`）、以及等待的标识成员。

### `TimerFired` {#timerfired}

在定时器到期时写入，或在等待超时为 `0` 时立即写入。给运行一个工作流任务。

负载：`timer_id`、`sequence`、`delay_seconds`、`fire_at`、`fired_at`，等待超时时还带 `timer_kind`、`signal_wait_id`、`signal_name` 和等待的标识成员，以及组字段。

### `TimerCancelled` {#timercancelled}

在打开的定时器被取消时写入：其等待已被满足或收到了信号，`cancel_remaining` 组或 `cancel_selection_operation` 取消了它，运行关闭、被取消、被终止或超时，或取消作用域投递到达了它。

负载：`timer_id`、`sequence`、`delay_seconds`、`fire_at`、`cancelled_at`，以及设置时的 `timer_kind`、等待的标识成员、组字段、`parallel_group_cancellation` 和 `cancellation_scope`。

## 信号 {#signals}

### `SignalReceived` {#signalreceived}

在运行接受信号时写入：来自控制平面、来自 [`signal_external_workflow`](./workflow-task-commands.md#signal_external_workflow)，或由 continue-as-new 带到下一次运行。在准入时被拒绝的信号不记录任何内容。是否随后产生工作流任务，见[工作流任务中的信号和更新](./worker-protocol.md#signal-delivery-tasks)。

负载：`workflow_command_id`、`signal_id`、`workflow_instance_id`、`workflow_run_id`、`signal_name`、`signal_wait_id`、`arguments`（封装）和 `payload_codec`。在 Worker 历史中，还带迟到的 [`workflow_sequence`](#late-workflow-sequence)。

### `SignalApplied` {#signalapplied}

Server 发出工作流任务时，为此前到达且由运行接收的每个信号写入。参见[工作流任务中的信号和更新](./worker-protocol.md#signal-delivery-tasks)。

负载：`workflow_command_id`、`signal_id` 和 `signal_name`。如果某个打开的信号等待接收了该信号，还会增加 `signal_wait_id`、`sequence` 和组字段。参数在具有相同 `signal_id` 的 `SignalReceived` 上。

### `SignalRejected` {#signalrejected}

为工作流收不到的信号写入。有两种情况：

- **运行在应用该信号之前关闭。** `rejection_reason` 为 `run_closed_before_signal_applied`，`terminal_reason` 为 `completed`、`continued`、`failed`、`cancelled`、`terminated` 或 `timed_out`。
- **Worker 报告该信号不适合工作流。** `rejection_reason` 为 `invalid_signal_arguments`，`withdrawn_history_sequences` 列出不再有效的事件。重放时会略过这些事件。

在准入时被拒绝的信号不在此记录。

负载：`workflow_command_id`、`signal_id`、`signal_name`、`signal_wait_id`、`command_sequence`、`rejection_reason`，以及 `terminal_reason` 或 `withdrawn_history_sequences`。

### `SignalWaitOpened` {#signalwaitopened}

由 [`open_signal_wait`](./workflow-task-commands.md#open_signal_wait) 写入。

负载：`signal_name`、`signal_wait_id`、`sequence`，以及设置时的 `timeout_seconds`、`cancellation_scope_id` 和组字段。

### `SignalWaitCancelled` {#signalwaitcancelled}

在取消作用域投递取消一个打开的信号等待时写入。

负载：`signal_name`、`signal_wait_id`、`sequence`、`timeout_seconds`、可选的 `timer_id`、`cancelled_at` 和 `cancellation_scope`（`schema: "durable-workflow.scoped-wait-cancellation/v1"`、`workflow_run_id`、`scope_id`、`request_id`、`request_history_event_id`、`preparation_history_event_id`、`cancellation`、`authority_deadline_at`）。

### `ExternalSignalRequested` {#externalsignalrequested}

由 [`signal_external_workflow`](./workflow-task-commands.md#signal_external_workflow) 写入。

负载：`sequence`、`target_workflow_instance_id`、`target_workflow_run_id`、`signal_name`、`arguments`（封装）、`payload_codec: "avro"` 和 `request_id`。

### `ExternalSignalDelivered` {#externalsignaldelivered}

当目标接受了信号时，在同一次完成中写入。给发送方一个工作流任务。

负载：`sequence`、`target_workflow_instance_id`、`target_workflow_run_id`、`signal_name`、`request_id`、`outcome: "delivered"`、`target_command_id`、`target_signal_id` 和 `retained`。

### `ExternalSignalFailed` {#externalsignalfailed}

当目标未接受信号时，在同一次完成中写入。给发送方一个工作流任务。

负载：`ExternalSignalDelivered` 的标识成员、`outcome`（`rejected`、`target_not_found` 或 `target_closed`）、`reason`（例如 `self_target`、`instance_not_found`、`run_not_found`、`run_not_active` 或 `runtime_reserved_signal`）、`message` 和 `target_command_id`。

### `MessageCursorAdvanced` {#messagecursoradvanced}

在 Server 发出应用信号或更新的工作流任务时、完成推进工作流流的游标时，以及正在关闭的运行完成待处理更新时写入。

负载：`stream_key`（信号和更新为 `instance:{workflow_id}`，工作流流为流名称）、`previous_position` 和 `new_position`。

## 更新 {#updates}

### `UpdateAccepted` {#updateaccepted}

在运行接受更新时写入，或由 continue-as-new 带入下一个运行时写入。如果运行没有打开的工作流任务，它会得到一个。Server 发出的下一个任务会应用该更新。

负载：`workflow_command_id`、`update_id`、`workflow_instance_id`、`workflow_run_id`、`update_name`、`arguments`（封装）以及可选的 `request_id`。

### `UpdateRejected` {#updaterejected}

在更新被拒绝时写入：运行已关闭、更新名称未声明、参数无效、达到结构限制，或其验证器拒绝了它。

负载：`workflow_command_id`、`update_id`、`workflow_instance_id`、`workflow_run_id`、`update_name`、`arguments` 和可选的 `validation_errors`。

### `UpdateApplied` {#updateapplied}

Server 发出工作流任务时，为此前到达的每个更新写入。参见[工作流任务中的信号和更新](./worker-protocol.md#signal-delivery-tasks)。

负载：`workflow_command_id`、`update_id`、`workflow_instance_id`、`workflow_run_id`、`update_name`、`arguments`（封装）和 `sequence`，即该更新位于其前的工作流步骤。

### `UpdateCompleted` {#updatecompleted}

由 [`complete_update`](./workflow-task-commands.md#complete_update) 带 `result`（封装）写入，由 [`fail_update`](./workflow-task-commands.md#fail_update) 带失败写入，并在运行关闭而更新仍待处理时写入。

负载：`workflow_command_id`、`update_id`、`workflow_instance_id`、`workflow_run_id`、`update_name`、`sequence`，并视情况包含 `result`，或 `failure_id`、`failure_category`、`non_retryable`、`exception_type`、`exception_class`、`message`、`code` 和 `exception`。随运行一起关闭的更新没有 `sequence`，并带有 `failure_category: "application"`、`non_retryable: true` 和 `terminal_reason`。

## 等待与选择 {#waits-and-selections}

### `ConditionWaitOpened` {#conditionwaitopened}

由 [`open_condition_wait`](./workflow-task-commands.md#open_condition_wait) 写入。

负载：`condition_wait_id`、`sequence`，以及设置时的 `condition_key`、`condition_definition_fingerprint`、`timeout_seconds`、`cancellation_scope_id` 和组字段。

### `ConditionWaitSatisfied` {#conditionwaitsatisfied}

由 [`resolve_condition_wait`](./workflow-task-commands.md#resolve_condition_wait) 写入。该等待的时限定时器会被取消。

负载：`condition_wait_id`、`sequence`、`history_sequence`、`resolved_at`，以及设置时的 `condition_key`、`condition_definition_fingerprint`、`timer_id`、`timeout_seconds` 和组字段。

- `history_sequence` 是 Worker 做出判断时所持历史的最后一个事件。
- `resolved_at` 是其工作流任务的 `started_at`。等待之后，它就是工作流时间。

在 Server 3.76.0 的历史中，此事件也可能跟在一个使条件仍为假的信号之后。随后会有一个具有相同 `condition_wait_occurrence_id` 的 `ConditionWaitOpened`。该等待一直保持打开。

### `ConditionWaitTimedOut` {#conditionwaittimedout}

Server 不再写入此事件。Server 3.76.0 曾为某些时限已过的等待写入它。已过的时限显示为带 `timer_kind: "condition_timeout"` 的 `TimerFired`。

### `ConditionWaitCancelled` {#conditionwaitcancelled}

在取消作用域投递或 `cancel_remaining` 组取消一个打开的条件等待时写入。

负载：等待的标识成员、`sequence`、`timeout_seconds`、可选的 `timer_id`、组字段，以及作用域情况下的 `cancelled_at` 和 `cancellation_scope`，或组情况下的 `parallel_group_cancellation`（`schema: "durable-workflow.parallel-group-cancellation/v1"`、`policy: "cancel_remaining"`、`failure_event_sequence`、`failed_member_index`）。

### `SelectionResolved` {#selectionresolved}

在[选择](./workflow-task-commands.md#selections)的第一个成员关闭时写入。给运行一个工作流任务。如果胜出的是条件，或是 Server 在发出任务时应用的信号，工作流会在该任务中继续。

负载：`selection_group_id`、`selection_group_base_sequence`、`selection_group_size`、`member_key`、`member_index`、`member_base_sequence`、`member_size`、`operation_kind`、`operation_identity`、`outcome`（`completed` 或 `failed`）、`resolution_event_id` 和 `resolution_event_type`。

### `SelectionCandidateReady` {#selectioncandidateready}

Server 不再写入此事件。Server 3.76.0 曾在子工作流或定时器关闭、而选择的另一个成员（条件等待）仍然打开时写入它。

### `SelectionOperationCancelled` {#selectionoperationcancelled}

由 [`cancel_selection_operation`](./workflow-task-commands.md#cancel_selection_operation) 在落败者的 `ActivityCancelled` 或 `TimerCancelled` 之后写入。

负载：`selection_group_id`、`member_key`、`member_index`、`member_base_sequence`、`member_size: 1`、`operation_kind`、`operation_identity` 和 `cancelled_at`。

## 子工作流 {#child-workflows}

父运行中的子工作流事件共享 `sequence`、`workflow_link_id`、`child_call_id`、`child_workflow_instance_id`、`child_workflow_run_id`、`child_workflow_class`、`child_workflow_type` 和组字段。

### `ChildWorkflowScheduled` {#childworkflowscheduled}

由 [`start_child_workflow`](./workflow-task-commands.md#start_child_workflow) 写入。

负载：共享的子工作流成员、`parent_close_policy`、`cancellation_policy`、`retry_policy`、`timeout_policy`，以及设置时的 `cancellation_scope_id` 和 `requested_child_id`。

### `ChildRunStarted` {#childrunstarted}

在子运行启动时写入：与 `ChildWorkflowScheduled` 一起写入、在失败的子工作流重试时写入，以及在子工作流 continue-as-new 时写入。以 `await: "started"` 启动的子工作流会给父运行一个工作流任务。

负载：共享的子工作流成员、`child_run_number`、`parent_close_policy`，以及设置时的 `timeout_policy`、`execution_timeout_seconds`、`run_timeout_seconds`、`execution_deadline_at`、`run_deadline_at`、`retry_backoff_seconds`、`retry_attempt` 和 `retry_of_child_workflow_run_id`。

### `ChildWorkflowAwaited` {#childworkflowawaited}

在完成请求为子工作流选择成员携带 `selection_handle` 时写入。

负载：`selection_handle`。

### `ChildRunCompleted` {#childruncompleted}

在子运行完成时写入父运行。给父运行一个工作流任务。

负载：共享的子工作流成员、`child_run_number`、`child_status`、`closed_reason`、`closed_at`、`output` 和 `result`（均为封装）以及 `payload_codec: "avro"`。

### `ChildRunFailed` {#childrunfailed}

在子运行失败或超时、且其重试策略不允许重试时写入父运行。给父运行一个工作流任务。

负载：共享的子工作流成员、`child_run_number`、`child_status`、`closed_reason`（超时时为 `timed_out`）、`closed_at`、`failure_id`、`failure_category`、`exception_class`、`message`，以及设置时的 `non_retryable`、`exception_type` 和 `exception`。

### `ChildRunCancelled` {#childruncancelled}

在子运行被取消时写入父运行。给父运行一个工作流任务。

负载：与 `ChildRunFailed` 相同。`closed_reason` 是子运行自身的原因，例如 `cleanup_failed`。

### `ChildRunTerminated` {#childrunterminated}

在子运行被终止时写入父运行。给父运行一个工作流任务。

负载：与 `ChildRunFailed` 相同。

### `ChildCancellationRequested` {#childcancellationrequested}

在取消被传递给子工作流时写入父运行：由 `deliver-cancellation` 路由、由 `cancel_remaining` 组，或由取消作用域投递传递。

负载：`sequence`、`policy`、`parent_request_id`、`root_request_id`、`cleanup_deadline_at`、`child_workflow_instance_id`、`child_workflow_run_id`、`child_request_id`、`child_root_request_id`、`child_cleanup_deadline_at`、`request_outcome`（`accepted`、`abandoned` 或 `already_terminal`）、`rejection_reason`，以及按原因不同的 `parallel_group_cancellation` 或 `cancellation_scope`。

### `ChildCancellationResolved` {#childcancellationresolved}

当子工作流已经关闭时，代替 `ChildCancellationRequested` 写入。

负载：`ChildCancellationRequested` 的请求成员、`child_status`（`completed`、`failed`、`cancelled` 或 `terminated`）、`child_terminal_history_event_id`、`child_terminal_event_type`、`reason`，作用域情况下还带 `cancellation_scope`。

## 服务操作 {#service-operations}

参见[服务操作](./service-operations.md)。服务调用负载共享 `sequence`、`service_call_id`、`workflow_instance_id`、`workflow_run_id`、`caller_workflow_instance_id`、`caller_workflow_run_id`、`caller_sdk_language`、`endpoint_name`、`service_name`、`operation_name`、`service_sdk_language`、`request_payload`、`response_payload`、`payload_codec: "avro"`、`operation_mode`、`wait_for`、`status`、`outcome`、`resolved_binding_kind`、`resolved_target_reference`、`linked_workflow_*` 成员、`service_call` 和 `response_or_failure_surface`。关闭事件携带与该调用的 `ServiceCallStarted` 相同的 `sequence`。

### `ServiceCallStarted` {#servicecallstarted}

由 [`start_service_operation`](./workflow-task-commands.md#start_service_operation) 在调用被准入时写入。

### `ServiceCallCompleted` {#servicecallcompleted}

在调用完成时写入调用方运行。给调用方一个工作流任务。

### `ServiceCallFailed` {#servicecallfailed}

在调用于准入时被拒绝时写入，或在调用之后失败时写入调用方运行。之后的失败会给调用方一个工作流任务。增加 `exception_type`、`exception_class`、`message`、`code` 和 `exception`。

### `ServiceCallCancelled` {#servicecallcancelled}

在调用被取消时写入调用方运行。给调用方一个工作流任务。增加与 `ServiceCallFailed` 相同的失败成员。

## 标记与元数据 {#markers-and-metadata}

### `SideEffectRecorded` {#sideeffectrecorded}

由 [`record_side_effect`](./workflow-task-commands.md#record_side_effect) 写入。

负载：`sequence` 和 `result`（封装）。

### `VersionMarkerRecorded` {#versionmarkerrecorded}

由 [`record_version_marker`](./workflow-task-commands.md#record_version_marker) 写入。

负载：`sequence`、`change_id`、`version`、`min_supported`、`max_supported`，分阶段补丁时还带 `staged_workflow_patch: true`。

### `SearchAttributesUpserted` {#searchattributesupserted}

由 [`upsert_search_attributes`](./workflow-task-commands.md#upsert_search_attributes) 写入。

负载：`sequence`、`attributes`、`attribute_types` 和 `merged`。空对象写为 `[]`。

### `MemoUpserted` {#memoupserted}

由 [`upsert_memo`](./workflow-task-commands.md#upsert_memo) 写入。

负载：`sequence`、`entries` 和 `merged`。

### `SdkBehaviorFlagsActivated` {#sdkbehaviorflagsactivated}

在完成请求的 `sdk_behavior_flags` 增加了运行原本没有的标志时写入。参见 [SDK 行为标志](./server-api-reference.md#sdk-behavior-flags)。

负载：`schema_version: 1`、`turn_sequence`、`effective_history_sequence` 和 `added_sdk_behavior_flags`。

### `FailureHandled` {#failurehandled}

Native Server 从不写入该事件。它只出现在从 PHP 包导入的历史中，用于标记被工作流代码捕获的失败。重放器应接受并跳过它。

## 计划 {#schedules}

除 `ScheduleTriggered` 外，这些事件位于计划历史中，而不是运行历史中。每个负载还携带 `schedule`，这是一个快照，带 `id`、`schedule_id`、`status`、`overlap_policy`、`fires_count`、`skipped_trigger_count`，以及设置时的 `namespace`、`next_fire_at`、`last_fired_at`、`paused_at`、`deleted_at`、`last_skipped_at`、`last_skip_reason`、`latest_workflow_instance_id` 和 `note`。通过 API 进行的更改会增加 `command_context`。

### `ScheduleCreated` {#schedulecreated}

在计划创建时写入。负载：`spec`、`action`、`overlap_policy` 和 `next_fire_at`。

### `ScheduleUpdated` {#scheduleupdated}

在计划变更时写入。负载：`changed_fields`、`spec`、`action`、`overlap_policy` 和 `next_fire_at`。

### `SchedulePaused` {#schedulepaused}

在计划暂停时写入。负载：`paused_at` 和可选的 `reason`。

### `ScheduleResumed` {#scheduleresumed}

在计划恢复时写入。负载：`next_fire_at`。

### `ScheduleDeleted` {#scheduledeleted}

在计划被删除，或其运行次数用尽时写入。负载：`reason`（`deleted` 或 `max_runs_exhausted`）和 `deleted_at`。

### `ScheduleTriggered` {#scheduletriggered}

在计划触发时写入。在计划历史中，负载包含 `workflow_instance_id`、`workflow_run_id`、`outcome`、`effective_overlap_policy`、`trigger_number` 和可选的 `occurrence_time`。被启动的运行的历史中也会写入一个，带 `schedule_id`、`schedule_ulid`、`overlap_policy`、`trigger_number`，以及可选的 `cron_expression`、`timezone` 和 `occurrence_time`，并在 continue-as-new 之间保留。

### `ScheduleTriggerSkipped` {#scheduletriggerskipped}

在重叠策略跳过一次触发时写入。负载：`reason`、`skipped_trigger_count` 和 `last_skipped_at`。

## 导入的历史 {#imported-history}

从 PHP 包导入的运行还可能包含 `ActivityOutcomeRejected` 和 `ServiceOperationScheduled`。Native Server 按导入时的原样保留它们，自身从不写入。

## 相关页面 {#related-pages}

- [工作流任务命令](./workflow-task-commands.md)：记录这些事件的命令。
- [Worker 协议](./worker-protocol.md)：轮询、历史页面以及每个任务上的恢复上下文。
- [Worker 协议 OpenAPI](/platform-protocol-specs/worker-protocol-api.openapi.yaml) 和[控制平面 OpenAPI](/platform-protocol-specs/control-plane-api.openapi.yaml)：事件封装的 schema。
