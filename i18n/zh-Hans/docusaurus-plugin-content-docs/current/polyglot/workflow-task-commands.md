---
sidebar_position: 6
title: 工作流任务命令
description: Worker 在 Native Server 上完成工作流任务时可以发送的每个命令，包括每个字段及其类型、拒绝情形和记录的历史。
tags:
  - worker-protocol
  - external-workers
  - polyglot
keywords:
  - 工作流任务命令
  - Worker 协议命令参考
  - 并行组元数据
  - 选择成员字段
---

# 工作流任务命令 {#workflow-task-commands}

Worker 通过 `POST /api/worker/workflow-tasks/{task_id}/complete` 和一组命令完成工作流任务。本页逐字段说明 Native Server 接受的每个命令：每个命令在历史中记录什么、创建什么，以及何时被拒绝。[Worker 协议](./worker-protocol.md)页面介绍轮询、租约和完成回执。[历史事件参考](./history-events.md)说明这些命令记录的每个事件。

运行中的 Server 在 `server_capabilities.supported_workflow_task_commands` 中列出它接受的命令。只发送该列表中的命令。

## Server 如何读取一次完成 {#how-the-server-reads-a-completion}

Native Server 在做出任何更改之前检查整个完成请求。被拒绝的完成不记录任何内容，任务仍租给该 Worker。

1. **字段规则。** Server 检查顶层字段，以及每个命令的字段类型和取值范围。检查失败返回 `422`，带 `reason: "validation_failed"` 和一个按字段索引的 `errors` 对象，例如 `commands.0.delay_seconds`。整数字段也接受由数字组成的字符串，例如 `"7"`。
2. **字段归属。** 属于其他命令的字段会以 `422` 拒绝，例如 `schedule_activity` 上的 `timeout_seconds`，或 `start_timer` 上的 `retry_policy`。错误消息会指出接受该字段的命令。
3. **负载。** 每个负载字段必须包含一个完整的 Avro 值，形式为不含其他成员的 `{"codec": "avro", "blob": "<base64>"}` 封装，或在注明之处使用裸 base64 blob。`avro` 以外的编解码器返回 `422 unsupported_payload_codec`。空 blob 或过大的 blob（超过 2 MiB）返回 `422 invalid_payload_envelope`。经过验证的[外部负载引用](./server-api-reference.md#external-payload-reference-envelope)可以代替大型负载。
4. **每个命令。** 未知的 `type` 返回 `422 unsupported_workflow_command`。随后每个命令执行自己的检查，见下文。命令不接受的成员会被忽略，但各节指明以 `422 unsupported_request_field` 拒绝的成员除外。
5. **批次。** 最多可以出现一个终态命令（`complete_workflow`、`fail_workflow` 或 `continue_as_new`），位置不限。出现两个时返回 `409 invalid_commands`。Server 按列表顺序应用其他命令，最后应用终态命令。

当运行带有取消请求时，完成请求只能携带 `schedule_activity`、`start_timer`、`record_local_activity`、`record_side_effect`、`complete_workflow` 和 `fail_workflow`。其他任何命令都返回 `422 cancellation_cleanup_command_not_available`。参见[协作式取消](../features/cancel-and-terminate.md)。

### 步骤序列 {#step-sequences}

大多数命令都会记录一个步骤，每个步骤按列表顺序占用运行的下一个步骤序列：活动、定时器、子工作流、等待、副作用、版本标记、搜索属性和备注的插入或更新、外部信号、作用域取消请求、服务调用以及更新结果。重放按序列将每个步骤与历史匹配，该序列记录为步骤事件上的 `sequence`。`resolve_condition_wait` 和 `cancel_selection_operation` 不占用序列。

### 顶层字段 {#top-level-fields}

| 字段 | 类型 | 必填 | 含义 |
| --- | --- | --- | --- |
| `lease_owner` | 字符串 | 是 | 来自轮询或认领的租约持有者。 |
| `workflow_task_attempt` | 整数 ≥ 1 | 是 | 来自轮询或认领的尝试次数。 |
| `registration_token` | 字符串 | 注册返回了令牌时 | 参见[租约注册令牌](./worker-protocol.md#lease-registration-token)。 |
| `commands` | 数组 | 是 | 至少一个命令，下文注明的情况除外。 |
| `sticky_cache` | 对象 | 否 | `worker_id`、`workflow_id`、`run_id`、`build_id`、`ttl_seconds`（1 到 3600），以及可选的 `history_last_sequence` 和 `metrics`（`hit`、`miss`、`eviction`、`forced_cold_replay`）。需要协议 1.18 和 `sticky_execution` 能力。 |
| `continuation_tail` | 对象 | 否 | `{"version": 1}` 请求随回执返回历史尾部。需要 `sticky_cache.history_last_sequence`。 |
| `selection_handle` | 对象 | 否 | 子工作流或子工作流组选择成员的等待状态。参见[选择](#selections)。 |
| `activity_poll`, `workflow_poll` | 对象 | 否 | 随完成请求携带的轮询。对应能力为 `workflow_task_completion_activity_poll` 和 `workflow_task_completion_workflow_poll`。 |
| `message_stream_cursors`, `message_stream_waits` | 数组 | 否 | 消息流游标推进和等待。需要协议 1.15。 |
| `sdk_behavior_flags` | 字符串数组 | 否 | 要激活的新 [SDK 行为标志](./server-api-reference.md#sdk-behavior-flags)。 |
| `condition_wait_resolution_clock_wait_id` | 字符串 | 否 | 确认以解析时钟打开的条件等待。 |

只有当请求体携带 `sdk_behavior_flags` 或 `condition_wait_resolution_clock_wait_id` 时，`commands` 才可以为空。否则空列表会以 `422` 拒绝。没有任何内容可记录的轮次应改为以[等待历史失败](./worker-protocol.md#completion-heartbeat-and-fail-requests)结束。

再次发送相同的请求体会返回第一次的回执，带 `recorded: false` 和 `reason: "already_completed"`，且不记录任何内容。

## 命令概览 {#command-summary}

| 命令 | 终态 | 记录 |
| --- | --- | --- |
| [`schedule_activity`](#schedule_activity) | 否 | `ActivityScheduled`，以及一个活动任务 |
| [`start_timer`](#start_timer) | 否 | `TimerScheduled`，以及一个定时器 |
| [`start_child_workflow`](#start_child_workflow) | 否 | `ChildWorkflowScheduled` 和 `ChildRunStarted`，以及子运行 |
| [`open_signal_wait`](#open_signal_wait) | 否 | `SignalWaitOpened`，以及其超时定时器 |
| [`open_condition_wait`](#open_condition_wait) | 否 | `ConditionWaitOpened`，以及其超时定时器 |
| [`resolve_condition_wait`](#resolve_condition_wait) | 否 | `ConditionWaitSatisfied`、`ConditionWaitTimedOut` 或 `SelectionResolved` |
| [`cancel_selection_operation`](#cancel_selection_operation) | 否 | `ActivityCancelled` 或 `TimerCancelled`，然后是 `SelectionOperationCancelled` |
| [`complete_update`](#complete_update) | 否 | `UpdateApplied` 和 `UpdateCompleted` |
| [`fail_update`](#fail_update) | 否 | 带失败信息的 `UpdateCompleted` |
| [`record_side_effect`](#record_side_effect) | 否 | `SideEffectRecorded` |
| [`record_version_marker`](#record_version_marker) | 否 | `VersionMarkerRecorded` |
| [`record_local_activity`](#record_local_activity) | 否 | 本地活动的 `Activity*` 事件 |
| [`upsert_search_attributes`](#upsert_search_attributes) | 否 | `SearchAttributesUpserted` |
| [`upsert_memo`](#upsert_memo) | 否 | `MemoUpserted` |
| [`signal_external_workflow`](#signal_external_workflow) | 否 | `ExternalSignalRequested`，然后是 `ExternalSignalDelivered` 或 `ExternalSignalFailed` |
| [`request_scope_cancellation`](#request_scope_cancellation) | 否 | `ScopeCancellationRequested` 和 `CancellationScopeRequested` |
| [`start_service_operation`](#start_service_operation) | 否 | `ServiceCallStarted` 或 `ServiceCallFailed` |
| [`complete_workflow`](#complete_workflow) | 是 | `WorkflowCompleted` |
| [`fail_workflow`](#fail_workflow) | 是 | `WorkflowFailed` |
| [`continue_as_new`](#continue_as_new) | 是 | `WorkflowContinuedAsNew`，以及下一次运行 |

## 命令 {#commands}

### `schedule_activity` {#schedule_activity}

调度一个活动。Server 记录 `ActivityScheduled`，并在活动的队列上创建它的第一个任务。

| 字段 | 类型 | 必填 | 含义 |
| --- | --- | --- | --- |
| `activity_type` | 字符串，最多 191 个字符 | 是 | Worker 公布的活动类型。 |
| `arguments` | 负载封装或裸 blob | 是 | 活动的参数列表。 |
| `queue` | 字符串，最多 255 个字符 | 否 | 任务队列。默认使用 Worker 会话的队列，其次是运行的队列。 |
| `connection` | 字符串，最多 255 个字符 | 否 | 连接名称。默认使用 Worker 会话的连接。 |
| `retry_policy` | 对象 | 否 | `max_attempts`（整数 ≥ 1，默认 1，包含首次尝试）、`backoff_seconds`（最多 1000 个 ≥ 0 的整数）和 `non_retryable_error_types`（最多 1000 个长度为 1 到 255 个字符的字符串）。其他成员会被忽略。无效策略返回 `422 invalid_activity_retry_policy`。 |
| `start_to_close_timeout` | 整数秒 ≥ 1 | 否 | 单次尝试的时限。 |
| `schedule_to_start_timeout` | 整数秒 ≥ 1 | 否 | 尝试开始前在队列中等待的时限。 |
| `schedule_to_close_timeout` | 整数秒 ≥ 1 | 否 | 整个执行（包括重试）的时限。 |
| `heartbeat_timeout` | 整数秒 ≥ 1 | 否 | 两次心跳之间的最长间隔。 |
| `worker_session` | 对象 | 否 | 将尝试固定到一个 Worker 会话：`session_id`、`connection`、`queue`、`requirements`、`lease_seconds`、`ttl_seconds`、`max_concurrent_activities`、`create_if_missing`、`allow_reacquire_after_failure`。参见 [Worker 会话](../features/worker-sessions.md)。 |
| `cancellation_policy` | `try_cancel`、`wait_cancellation_completed` 或 `abandon` | 否 | 正在等待的工作流如何处理该活动的取消。需要协议 1.20 和来自协作式 Worker 的认领；否则返回 `409 activity_cancellation_policy_not_supported`。`abandon` 还需要 `schedule_to_close_timeout`。 |
| `cancellation_scope_id` | 字符串 | 否 | 参见[取消作用域成员关系](#cancellation-scope-membership)。 |
| 组和选择字段 | | 否 | 参见[并行组](#parallel-groups)和[选择](#selections)。 |

超时必须嵌套：`heartbeat_timeout` ≤ `start_to_close_timeout` ≤ `schedule_to_close_timeout`，且 `schedule_to_start_timeout` ≤ `schedule_to_close_timeout`。不是正整数的超时返回 `422 invalid_activity_timeout`。`payload_codec` 会以 `422 unsupported_request_field` 拒绝，`input` 会以一个指出 `arguments` 的 `422` 拒绝。运行中待处理的活动过多时返回 `409 structural_limit_exceeded`。

### `start_timer` {#start_timer}

启动一个持久定时器。Server 记录带有定时器 `timer_id` 和 `fire_at` 的 `TimerScheduled`。定时器触发时，它记录 `TimerFired` 并创建一个工作流任务。

| 字段 | 类型 | 必填 | 含义 |
| --- | --- | --- | --- |
| `delay_seconds` | 整数 ≥ 0 | 是 | 延迟。在选择中必须至少为 1。 |
| `cancellation_scope_id` | 字符串 | 否 | 参见[取消作用域成员关系](#cancellation-scope-membership)。 |
| `cancellation_cleanup` | 对象 | 受保护的作用域定时器需要 | `scope_id`、`request_id` 和 `delivery_history_event_id`：清理定时器所属的作用域请求和投递。只允许与 `cancellation_scope_id` 一起使用。会在清理截止时间之后触发的定时器会被拒绝。 |
| 组和选择字段 | | 否 | 参见[并行组](#parallel-groups)和[选择](#selections)。 |

延迟为负数，或大到无法据此计算触发时间时，返回 `422 invalid_timer_delay`。不带 `cancellation_scope_id` 的 `cancellation_cleanup` 返回 `422 unsupported_request_field`。待处理的定时器过多时返回 `409 structural_limit_exceeded`。

### `start_child_workflow` {#start_child_workflow}

启动一个子工作流运行。Server 在父运行中记录 `ChildWorkflowScheduled` 和 `ChildRunStarted`，在子运行中记录 `WorkflowStarted`，并创建子运行的第一个工作流任务。

| 字段 | 类型 | 必填 | 含义 |
| --- | --- | --- | --- |
| `workflow_type` | 字符串，最多 191 个字符 | 是 | 子工作流的工作流类型。 |
| `arguments` | 负载封装或裸 blob | 是 | 子工作流的参数列表。 |
| `workflow_id` | URL 安全字符串，最多 128 个字符 | 否 | 子工作流的工作流 ID。已被使用的 ID 返回 `409 child_workflow_id_unavailable`。 |
| `queue` | 字符串，最多 191 个字符 | 否 | 子工作流的任务队列。默认使用父运行的队列。 |
| `payload_codec` | `avro` | 否 | 其他任何值返回 `422 invalid_child_payload_codec`。 |
| `parent_close_policy` | `abandon`、`request_cancel`、`request_cancellation` 或 `terminate` | 否 | 父运行关闭时子工作流如何处理。默认 `abandon`。 |
| `cancellation_policy` | `try_cancel`、`wait_cancellation_completed` 或 `abandon` | 否 | 父运行的取消如何传递到子工作流。默认 `abandon`。 |
| `retry_policy` | 对象 | 否 | 结构与 `schedule_activity` 上的相同。子运行失败后进行重试。 |
| `execution_timeout_seconds` | 整数 ≥ 1 | 否 | 子工作流整个执行的时限。 |
| `run_timeout_seconds` | 整数 ≥ 1 | 否 | 单次子运行的时限。不得超过 `execution_timeout_seconds`。 |
| `timeout_cleanup_seconds` | 整数 ≥ 1 | 否 | 子工作流自身的[超时清理](../features/cancel-and-terminate.md)时间额度。 |
| `await` | `result` 或 `started` | 否 | 默认值 `result` 在子工作流得出结果时给父运行下一个轮次。`started` 在启动提交后立即给父运行一个轮次。 |
| `cancellation_scope_id` | 字符串 | 否 | 参见[取消作用域成员关系](#cancellation-scope-membership)。 |
| 组和选择字段 | | 否 | 参见[并行组](#parallel-groups)和[选择](#selections)。 |

`parent_close_policy: "request_cancellation"`，或 `abandon` 以外的 `cancellation_policy`，需要协议 1.20 和来自协作式 Worker 的认领；否则返回 `409 child_cancellation_policy_not_supported`。无效的 `queue` 或 `workflow_type` 返回 `422 unsupported_child_options`，无效的超时返回 `422 invalid_child_timeout`，并行组中的 `await: "started"` 返回 `422 development_parallel_group_unqualified`。`connection` 会以 `422 unsupported_request_field` 拒绝。待处理的子工作流过多时返回 `409 structural_limit_exceeded`。

### `open_signal_wait` {#open_signal_wait}

等待一个具名信号。Server 记录带有 `signal_wait_id` 的 `SignalWaitOpened`。带超时时，它还会记录带 `timer_kind: "signal_timeout"` 的 `TimerScheduled`。之后，该名称的信号会创建一个工作流任务；参见[信号何时创建工作流任务](./worker-protocol.md#signal-delivery-tasks)。

| 字段 | 类型 | 必填 | 含义 |
| --- | --- | --- | --- |
| `signal_name` | 字符串，最多 191 个字符 | 是 | 要等待的信号。 |
| `timeout_seconds` | 整数 ≥ 0 | 否 | 超时。`0` 立即触发：`TimerFired` 在同一次完成中记录，随后有一个工作流任务。在选择中必须至少为 1。 |
| `cancellation_scope_id` | 字符串 | 否 | 参见[取消作用域成员关系](#cancellation-scope-membership)。 |
| 选择字段 | | 否 | 信号等待可以是选择成员，但不能是并行组成员。参见[选择](#selections)。 |

如果运行已持有该名称的一个已接收但未应用的信号，该等待会采用该信号的等待标识，因此会以该信号解析，且不会调度超时定时器。无效的超时返回 `422 invalid_signal_timeout`。

已应用的信号不会解析新的等待。Worker 在发送此命令之前，必须检查工作流是否已经拥有该信号，见[打开等待之前先检查信号](./worker-protocol.md#signal-before-wait)。

### `open_condition_wait` {#open_condition_wait}

等待直到工作流代码发现其条件为真，可选设置超时。Server 记录带有 `condition_wait_id` 的 `ConditionWaitOpened`，带超时时还记录带 `timer_kind: "condition_timeout"` 的 `TimerScheduled`。在等待打开且其超时尚未触发期间，任何信号都会创建一个工作流任务，以便 Worker 重新评估条件。

| 字段 | 类型 | 必填 | 含义 |
| --- | --- | --- | --- |
| `condition_key` | 字符串，最多 191 个字符 | 否 | 条件的稳定标签。 |
| `condition_definition_fingerprint` | 字符串，最多 191 个字符 | 否 | 谓词定义的指纹。 |
| `condition_wait_occurrence_id` | 字符串 | 否 | SDK 为一次逻辑等待在多次重新打开之间保持的稳定标识。非字符串值返回 `422 invalid_request`。 |
| `timeout_seconds` | 整数 ≥ 0 | 否 | 超时。在选择中必须至少为 1。 |
| `deadline_policy` | `occurrence` | 否 | 在同一 occurrence 的多次重新打开之间保留第一次打开时的截止时间。需要 `condition_wait_occurrence_id`、`condition_wait_timeout_budget_seconds`，以及不大于该预算的 `timeout_seconds`。 |
| `condition_wait_timeout_budget_seconds` | 整数 ≥ 0 | 与 `deadline_policy` 一起时 | 该 occurrence 编写时设定的超时。 |
| `condition_wait_input_order` | `durable_receipt_order` | 否 | 按接收顺序排列该等待可能消费的输入。需要 `deadline_policy: "occurrence"` 和 Worker 能力 `condition_wait_input_order`。此后该等待通过 [`resolve_condition_wait`](#resolve_condition_wait) 解析。 |
| `condition_wait_resolution_clock_policy` | `task_start_v1` | 否 | 为该等待记录一个解析时钟。需要 `condition_wait_occurrence_id`、位于任何组或作用域之外的根等待，以及 Worker 能力 `condition_wait_resolution_clock`。 |
| `cancellation_scope_id` | 字符串 | 否 | 参见[取消作用域成员关系](#cancellation-scope-membership)。 |
| 组和选择字段 | | 否 | 参见[并行组](#parallel-groups)和[选择](#selections)。 |

重新打开仍处于打开状态的 occurrence 不记录任何内容。occurrence 相关的拒绝为 `409`：`condition_wait_occurrence_mismatch`（标识或预算不同）、`condition_wait_occurrence_timed_out`（其超时已触发）、`condition_wait_occurrence_cancelled` 和 `condition_wait_anchor_unavailable`。结构无效时返回 `422`：`invalid_condition_timeout`、`invalid_condition_deadline_policy`、`invalid_condition_wait_input_order` 和 `invalid_condition_wait_resolution_clock_policy`。缺少 Worker 能力时返回 `409 condition_wait_input_order_not_supported` 或 `409 condition_wait_resolution_clock_authoring_required`。

当 Worker 在之后的某个轮次发现条件变为真时，它通过完成该轮次来记录结果；Server 记录 `ConditionWaitSatisfied`。超时在历史中显示为带 `timer_kind: "condition_timeout"` 的 `TimerFired`。

### `resolve_condition_wait` {#resolve_condition_wait}

记录按接收顺序排列的条件等待的结果，或某个由更新满足的条件等待的结果。它不占用步骤序列。

| 字段 | 类型 | 必填 | 含义 |
| --- | --- | --- | --- |
| `condition_wait_id` | 字符串，1 到 191 个字符 | 是 | 要解析的等待。 |
| `satisfied` | 布尔值 | 是 | 条件成立时为 `true`，超时胜出时为 `false`。 |
| `input_receipt_sequence` | 整数 ≥ 1 | 否，仅与 `satisfied: true` 一起 | 第一个满足条件的已应用输入的接收序号。 |
| `competing_resolution_event_id` | 字符串，1 到 191 个字符 | 否，仅与 `satisfied: false` 一起 | 选中 `SelectionCandidateReady` 指出的竞争成员事件。条件等待保持未解析。 |

对于按接收顺序排列的等待，Worker 需要 `condition_wait_input_order` 能力。Server 记录 `ConditionWaitSatisfied` 或 `ConditionWaitTimedOut`，超时时带 `timer_fired_sequence` 和 `timer_id`。带 `competing_resolution_event_id` 时，它改为为竞争成员记录 `SelectionResolved`。由此决出的选择会给运行下一个工作流任务。边界之前仍有待处理的输入时返回 `409 condition_wait_input_pending`。

对于普通等待，Worker 需要 `condition_wait_update_settlement` 能力，并且只接受在为该等待应用了更新的轮次上带 `input_receipt_sequence` 的 `satisfied: true`。其他任何情况都返回 `409 condition_wait_outcome_mismatch`。结构无效时返回 `422 invalid_condition_wait_outcome`。

### `cancel_selection_operation` {#cancel_selection_operation}

在两成员选择的另一个成员胜出后，取消落败的活动或定时器。它不占用步骤序列。所有字段都是必填的。

| 字段 | 类型 | 含义 |
| --- | --- | --- |
| `selection_group_id` | `select-calls:<base>:<size>` | 该选择。 |
| `member_key` | 非空字符串或整数 ≥ 0 | 落败成员的键。 |
| `member_index` | `0` 或 `1` | 落败成员。 |
| `member_base_sequence` | 整数 | 成员 0 为选择的第一个序列，成员 1 为最后一个序列。 |
| `member_size` | `1` | |
| `operation_kind` | `activity` 或 `timer` | 落败者的种类。 |
| `operation_identity` | 字符串 | 落败者的活动执行 ID 或定时器 ID。 |

Server 要求已记录一个胜出者为另一成员的 `SelectionResolved`，且落败者的种类是胜出者可以取消的：定时器可以败给活动、子工作流、子工作流组或条件等待，活动可以败给定时器。否则该命令返回 `409 selection_cancellation_member_mismatch`。结构无效时返回 `422 invalid_selection_cancellation`。仍处于打开状态的落败者会以 `ActivityCancelled` 或 `TimerCancelled` 取消，然后记录 `SelectionOperationCancelled`。已经关闭的落败者保留其结果，不记录任何内容。

### `complete_update` {#complete_update}

应用并完成本任务投递的已接受更新。Server 记录 `UpdateApplied` 和带结果的 `UpdateCompleted`。以 `wait_for: "completed"` 等待的调用方会得到该结果。

| 字段 | 类型 | 必填 | 含义 |
| --- | --- | --- | --- |
| `update_id` | 字符串，最多 255 个字符 | 是 | 任务的 `workflow_update_id`。 |
| `result` | 负载封装或裸 blob | 是 | 处理器的结果。受保护的更新需要受保护的结果（`422 protected_update_result_required`）。 |

该更新必须是本任务自己的更新且仍为 `accepted`，在批次中只出现一次，且前面没有更早的未应用信号；否则返回 `409 invalid_commands`。其他拒绝为 `409`：`update_command_unavailable`、`update_not_pending`、`update_worker_unavailable` 和 `update_queued_behind_signal`。以 `update_queued_behind_wake` 拒绝的完成会释放任务，且不记录任何内容。`payload_codec` 会以 `422 unsupported_request_field` 拒绝。

### `fail_update` {#fail_update}

使本任务投递的已接受更新失败。Server 记录带失败字段的 `UpdateCompleted`；没有单独的失败事件。

| 字段 | 类型 | 必填 | 含义 |
| --- | --- | --- | --- |
| `update_id` | 字符串 | 是 | 任务的 `workflow_update_id`。 |
| `message` | 字符串 | 是 | 失败消息。 |
| `exception_class` | 字符串，最多 255 个字符 | 否 | 默认 `RuntimeException`。 |
| `exception_type` | 字符串，最多 255 个字符 | 否 | 与语言无关的失败类型。 |
| `non_retryable` | 布尔值 | 否 | |

结构无效时返回 `422 invalid_update_failure`。`complete_update` 的 `409` 拒绝同样适用。

### `record_side_effect` {#record_side_effect}

记录工作流代码只计算一次的值，以便重放时返回它。Server 记录带 `result` 的 `SideEffectRecorded`。

| 字段 | 类型 | 必填 | 含义 |
| --- | --- | --- | --- |
| `result` | 负载封装或裸 blob | 是 | 该值。 |
| `payload_codec` | `avro` | 否 | |
| `workflow_stream` | 对象 | 否 | 与副作用一起提交的[工作流流](./workflow-streams.md)指令。需要协议 1.15。 |

`workflow_stream` 指令包含 `operation`（`append`、`close` 或 `error`）、`stream_name`、`command_identity`、`command_ordinal`，并按操作包含 `items`（最多 100 项，每项带 `payload` 或 `payload_reference`、`payload_codec`、`idempotency_key`、`item_type` 和 `content_type`）、`max_pending_items`（1 到 10,000）、`error_reason` 和 `retention_seconds`（1 到 2,592,000）。其拒绝为 `422 invalid_workflow_stream_command`、`429 stream_full`、`409 stream_closed`、`409 stream_errored` 和 `404 stream_not_found`。

### `record_version_marker` {#record_version_marker}

为一项变更记录版本决策。Server 记录 `VersionMarkerRecorded`。

| 字段 | 类型 | 必填 | 含义 |
| --- | --- | --- | --- |
| `change_id` | 非空字符串 | 是 | 该变更。 |
| `version` | 整数 | 是 | 选定的版本。 |
| `min_supported` | 整数 | 是 | 代码支持的最旧版本。 |
| `max_supported` | 整数 | 是 | 代码支持的最新版本。 |

版本不在 `min_supported` 到 `max_supported` 之间，或最小值大于最大值时，返回 `409 invalid_commands`。属于其他命令的字段会被拒绝。[分阶段补丁](../features/versioning.md#staged-patches)的标记还可能以 `409 staged_workflow_patch_already_recorded`、`staged_workflow_patch_unready` 或 `staged_workflow_patch_marker_mismatch` 拒绝。

### `record_local_activity` {#record_local_activity}

报告 Worker 在本工作流任务内运行的本地活动及其每次尝试。Server 在一个批次中记录该活动的完整生命周期：`ActivityScheduled`，然后对每次尝试记录 `ActivityStarted` 及其 `ActivityHeartbeatRecorded` 事件，尝试之间记录 `ActivityRetryScheduled`，最后记录 `ActivityCompleted`、`ActivityFailed`、`ActivityTimedOut` 或 `ActivityCancelled`。每个事件都带 `execution_mode: "local"`。不会创建活动任务。

它需要协议 1.18，以及一个其 `capability_manifest` 列出 `local_activities` 且 `supported: true` 的注册。Server 的 `server_capabilities.local_activities` 说明接受的结构及其限制。

| 字段 | 类型 | 必填 | 含义 |
| --- | --- | --- | --- |
| `activity_type` | 字符串 | 是 | 活动类型。 |
| `outcome` | `completed`、`failed`、`timed_out` 或 `cancelled` | 是 | 最终结果。 |
| `attempts` | 1 到 100 个尝试报告组成的数组 | 自协议 1.19 起必填 | 从 1 开始连续的 `attempt_number`。最后一次尝试的结果与 `outcome` 一致；之前的尝试为 `failed` 或 `timed_out`。 |
| `arguments` | 负载封装或裸 blob | 否 | 参数列表。 |
| `result` | 负载封装或裸 blob | `completed` 时必填 | 结果。 |
| `message` | 字符串 | 非 `completed` 时必填 | 失败消息。 |
| `exception_type` | 字符串，最多 255 个字符 | 否 | |
| `non_retryable` | 布尔值 | 否，不能与 `completed` 一起 | |
| `timeout_kind` | `start_to_close`、`schedule_to_close` 或 `heartbeat` | `timed_out` 时必填 | |
| `failure_details` | Avro 封装 | 否，仅与 `failed` 一起 | 内联失败详情，记录在 `exception.details` 下。 |
| `retry_policy`, `start_to_close_timeout`, `schedule_to_close_timeout`, `heartbeat_timeout` | 与 `schedule_activity` 上的相同 | 否 | `max_attempts` 限制 `attempts`；默认为 1。 |
| `payload_codec` | `avro` | 否 | |
| `execution_mode` | `local` | 否 | |
| `cancellation_scope_id` | 字符串 | 否 | 需要协议 1.20。 |

尝试报告包含 `attempt_number` 和 `outcome`，以及可选的 `attempt_id`、`duration_ms`、`message`、`exception_type`、`non_retryable`、`timeout_kind`、`retry_reason`（`failure`、`timeout` 或 `cold_replay`）、`backoff_seconds` 和 `heartbeats`（每项带 `details` 和 `elapsed_ms`；总计最多 1000 项）。自协议 1.19 起，尝试、心跳或重试策略中的未知成员会被拒绝。并行组字段会被拒绝。缺少能力时返回 `409 worker_capability_not_supported`。

### `upsert_search_attributes` {#upsert_search_attributes}

在运行上设置或移除索引搜索属性。Server 记录带变更内容和 `merged` 结果的 `SearchAttributesUpserted`。

| 字段 | 类型 | 必填 | 含义 |
| --- | --- | --- | --- |
| `attributes` | 对象 | 是 | 键到值的映射。`null` 值移除该键。键以字母开头，由字母、数字和 `_` 组成。 |
| `attribute_types` | 对象 | 否 | 键到 `string`、`keyword`、`keyword_list`、`int`、`float`、`bool` 或 `datetime` 的映射。每个键也必须出现在 `attributes` 中。需要协议 1.16；否则返回 `409 typed_search_attributes_unavailable`。 |

一个运行最多保存 100 个属性，总计 65,536 字节。Worker 的注册必须列出 `typed_search_attributes` 能力；否则返回 `409 workflow_metadata_capability_not_advertised`。值与其类型不匹配时返回 `422 invalid_commands`。

### `upsert_memo` {#upsert_memo}

设置或移除非索引备注条目。Server 记录带变更内容和 `merged` 备注的 `MemoUpserted`。Native Server 只在备注更新可用的环境中公布该命令，以及带其限制的 `server_capabilities.workflow_memo_updates`；在其他环境中返回 `409
workflow_memo_updates_unavailable`。

| 字段 | 类型 | 必填 | 含义 |
| --- | --- | --- | --- |
| `entries` | Avro 封装 | 是 | 键到值的非空映射。`null` 值移除该键。键须匹配 `^(?!-?[0-9]+$)[A-Za-z0-9_.:-]{1,64}$`。裸 blob 会被拒绝。 |

它需要协议 1.14 和 Worker 能力 `memo_upserts`。一个备注最多包含 100 个键，每个值最多 10,240 字节，总计最多 65,536 字节。拒绝为 `422 workflow_memo_validation_failed` 和带 `limit_kind: "memo_size"` 的 `422 structural_limit_exceeded`。

### `signal_external_workflow` {#signal_external_workflow}

向同一命名空间中的另一个工作流发送信号。Server 在同一事务中让目标准入该信号，记录 `ExternalSignalRequested`，然后记录 `ExternalSignalDelivered` 或 `ExternalSignalFailed`，并给发送方一个轮次来读取结果。参见[向另一个工作流发送信号](../features/signals.md#signal-another-workflow)。

| 字段 | 类型 | 必填 | 含义 |
| --- | --- | --- | --- |
| `workflow_id` | 字符串，最多 191 个字符 | 是 | 目标工作流。 |
| `run_id` | 字符串，最多 191 个字符 | 否 | 特定的目标运行。 |
| `signal_name` | 字符串，最多 191 个字符 | 是 | 信号。 |
| `arguments` | Avro 封装 | 是 | 信号的参数列表。裸 blob 会被拒绝。 |

目标方面的问题是一种结果，而不是拒绝：`ExternalSignalFailed` 记录 `outcome` 为 `rejected`、`target_not_found` 或 `target_closed`，并带 `reason`。结构拒绝为 `422`：`invalid_signal_external_target`、`invalid_signal_name`、`invalid_signal_arguments`，以及针对其他任何成员的 `unsupported_request_field`。

### `request_scope_cancellation` {#request_scope_cancellation}

取消运行中先前打开的一个取消作用域。Server 将 `ScopeCancellationRequested` 记录为该步骤，并为该作用域记录 `CancellationScopeRequested` 或 `CancellationScopeRequestConflicted`。当请求是新的且运行没有打开的工作流任务时，随后会有一个带 `resume_source_kind: "cancellation_scope_request"` 的工作流任务。

| 字段 | 类型 | 必填 | 含义 |
| --- | --- | --- | --- |
| `scope_id` | 字符串，最多 255 个字符 | 是 | 作用域，来自 `open` 路由的应答。 |
| `reason` | 字符串，最多 1000 个字符 | 否 | |
| `cleanup_timeout_seconds` | 整数，1 到 3600 | 否 | 清理时间预算。默认 30。 |

它需要协议 1.20 和来自协作式 Worker 的认领；否则返回 `409 cancellation_scope_membership_unavailable`，其中 `unavailable` 指出缺少的内容。`root` 返回 `409 root_scope_requires_run_cancellation`；请改为取消运行。在本批次之前未打开的作用域返回 `409 operation_scope_not_recorded`。其他任何成员返回 `422 invalid_scope_cancellation_request`。

### `start_service_operation` {#start_service_operation}

调用一个[服务操作](./service-operations.md)。Server 在同一次完成中准入该调用并记录 `ServiceCallStarted`；如果边界、目标或处理器拒绝该调用，则记录 `ServiceCallFailed`。调用关闭时，调用方运行在相同序列上记录 `ServiceCallCompleted`、`ServiceCallFailed` 或 `ServiceCallCancelled`。

| 字段 | 类型 | 必填 | 含义 |
| --- | --- | --- | --- |
| `endpoint_name`, `service_name`, `operation_name` | 字符串，最多 191 个字符 | 是 | 该操作。 |
| `request_payload` | 负载封装或裸 blob | 是 | 请求。 |
| `namespace` | 字符串 | 否 | 目标命名空间。 |
| `caller_namespace` | 字符串 | 否 | 必须是运行的命名空间。 |
| `service_call_id`, `idempotency_key`, `business_key`, `request_payload_reference` | 字符串，最多 191 个字符 | 否 | |
| `target_workflow_instance_id`, `target_workflow_run_id` | 字符串，最多 191 个字符 | 否 | 特定的目标运行。 |
| `connection`, `queue` | 字符串 | 否 | |
| `duplicate_start_policy` | `reject_duplicate` 或 `return_existing_active` | 否 | |
| `mode_override` | `sync` 或 `async` | 否 | |
| `wait_for` | `accepted` 或 `completed` | 否 | |
| `wait_timeout_seconds` | 整数，0 到 60 | 否 | |
| `labels`, `memo`, `search_attributes`, `metadata` | 对象 | 否 | |

`principal_subject`、`principal_method`、`principal_roles`、`principal_tenant` 和 `principal_claims` 会被拒绝；Server 记录经过认证的 Worker。没有经过认证的 Worker 的调用，或跨租户的调用，返回 `403 service_operation_forbidden`。

### `complete_workflow` {#complete_workflow}

完成运行。Server 记录以结果作为 `output` 的 `WorkflowCompleted`，取消运行中打开的活动和定时器，关闭待处理的更新，并对其子工作流应用[父级关闭策略](../features/cancel-and-terminate.md)。

| 字段 | 类型 | 必填 | 含义 |
| --- | --- | --- | --- |
| `result` | 负载封装或裸 blob | 是 | 工作流的结果。 |

`payload_codec` 会以 `422 unsupported_request_field` 拒绝；编解码器始终为 `avro`。如果运行收到的某个信号还没有获得投递轮次，Server 会推迟关闭：它不记录任何终态内容，保持运行打开，并创建一个投递任务。参见[命令类型](./worker-protocol.md#command-types)。带取消请求的运行改为以已取消状态关闭。

### `fail_workflow` {#fail_workflow}

使运行失败。Server 记录 `WorkflowFailed`。带取消请求的运行以已取消状态关闭，处于[超时清理](../features/cancel-and-terminate.md)中的运行以超时状态关闭。未投递的信号不会推迟这种关闭。

| 字段 | 类型 | 必填 | 含义 |
| --- | --- | --- | --- |
| `message` | 字符串 | 是，除非设置了 `exception.message` | 失败消息。 |
| `exception_class` | 字符串，最多 255 个字符 | 否 | 默认 `RuntimeException`。 |
| `exception_type` | 字符串 | 否 | 与语言无关的失败类型。 |
| `non_retryable` | 布尔值 | 否 | |
| `exception` | 对象 | 否 | 结构化失败：`class`、`type`、`message` 及其他成员。 |
| `failed_step_sequence` | 整数 ≥ 1 | 与 `failed_activity_execution_id` 一起 | 其未捕获的失败导致运行失败的活动步骤。 |
| `failed_activity_execution_id` | 字符串 | 与 `failed_step_sequence` 一起 | |
| `failure` | 对象 | 否 | `{"interruption": "timeout_cleanup"}` 结束运行的超时清理。 |

拒绝为 `422 invalid_workflow_failure`、`422 invalid_activity_failure_identity`、`422 invalid_workflow_failure_interruption`、`409 timeout_cleanup_interruption_not_active` 和 `409 timeout_cleanup_not_supported`。

### `continue_as_new` {#continue_as_new}

关闭运行，并以同一工作流 ID 启动下一次运行。Server 在关闭的运行中记录 `WorkflowContinuedAsNew`，在下一次运行中记录 `WorkflowStarted`，并将备注、搜索属性、子工作流链接以及发送给该工作流 ID 的未应用信号移到新运行。参见 [Continue-As-New](../features/continue-as-new.md)。

| 字段 | 类型 | 必填 | 含义 |
| --- | --- | --- | --- |
| `arguments` | 负载封装或裸 blob | 否 | 下一次运行的参数。缺失或为 `null` 时沿用当前运行的参数。 |
| `workflow_type` | 字符串，最多 255 个字符 | 否 | 默认：运行的类型。 |
| `queue` | 字符串，最多 255 个字符 | 否 | 默认：运行的队列。 |
| `target_build` | `inherited` 或 `promoted` | 否 | 需要协议 1.21，以及声明了 `continue_as_new_target_build` 的注册。 |

未投递的信号会像对 `complete_workflow` 一样推迟这种关闭。拒绝为 `422 invalid_target_build`、`422 unsupported_target_build`、`409 promoted_build_unavailable`（可重试）、`409 continue_as_new_run_not_current` 和 `409 run_sequence_exhausted`。`payload_codec` 会以 `422 unsupported_request_field` 拒绝。

## 并行组 {#parallel-groups}

并行组是工作流代码一起等待的一组叶子命令，例如对多个活动执行 `all()`。`schedule_activity`、`start_timer`、`start_child_workflow` 和 `open_condition_wait` 可以作为组成员。以下字段描述成员关系。每个字段都平铺在命令上，`parallel_group_path` 将它们按帧重复，最外层在前：

| 字段 | 类型 | 含义 |
| --- | --- | --- |
| `parallel_group_id` | 字符串 | `<prefix>:<base>:<size>`，见下文。 |
| `parallel_group_kind` | `activity`、`timer`、`child`、`condition` 或 `mixed` | 成员种类，或 `mixed`。 |
| `parallel_group_mode` | `all` 或 `select` | 默认 `all`。 |
| `parallel_group_base_sequence` | 整数 ≥ 1 | 组中第一个成员的步骤序列。 |
| `parallel_group_size` | 整数，1 到 1000 | 成员数量。 |
| `parallel_group_index` | 整数，0 到 size − 1 | 本成员的位置。 |
| `parallel_group_policy` | `propagate`、`cancel_remaining` 或 `settle` | `all` 组的可选失败策略。 |
| `parallel_group_path` | 帧数组 | 每个外围组，最外层在前。每个帧都包含上述字段。 |

ID 前缀由模式和种类决定：选择为 `select-calls`，活动为 `parallel-activities`，子工作流为 `parallel-children`，定时器为 `parallel-timers`，`mixed` 和 `condition` 为 `parallel-calls`。例如，位于序列 4 到 6 的三个活动为 `parallel-activities:4:3`，索引为 0 到 2。

除非满足以下条件，否则 Server 以 `422 validation_failed` 拒绝该组：

- 带有任何组字段的命令具有完整的平铺字段和非空的 `parallel_group_path`；
- 每个帧都完整且有效，最内层帧与平铺字段（包括策略）相同；
- 在每个帧中，`parallel_group_base_sequence + parallel_group_index` 都是该成员自己的步骤序列，且嵌套帧位于其父帧之内；
- 新组的每个成员都在同一次完成中。带 occurrence ID 的重新打开的条件等待是唯一的例外。

位于错误序列的成员返回 `409 parallel_sequence_mismatch`。其他结构问题返回 `422 development_parallel_group_unqualified`。其他任何命令上的组字段都会被拒绝。

每个成员事件都记录平铺字段和路径。`all` 组在每个成员都关闭后，或某个成员在 `propagate` 下失败时，给运行下一个工作流任务。使用 `cancel_remaining` 时，第一个失败会取消仍打开的同级成员（`ActivityCancelled`、`TimerCancelled`、`ConditionWaitCancelled`、`ChildCancellationRequested`）。使用 `settle` 时，无论成员结果如何，组都会等待所有成员。将 `cancel_remaining` 与 `cancellation_policy: "wait_cancellation_completed"` 组合使用会返回 `422 parallel_group_wait_cancellation_unqualified`。

策略需要 Server 的 `parallel_group_policies` 能力（其中列出它运行的策略），以及一个带平铺能力 `parallel_group_policies` 和清单条目 `{"supported": true, "version": 1, "policies": [...]}` 的 Worker 注册。任一方不支持的策略返回 `409 parallel_group_policy_not_supported`，`unsupported_by` 设置为 `server` 或 `worker`。

## 选择 {#selections}

选择是 `select` 模式下恰好有两个成员的组：工作流代码采用先得出结果的那个成员。其 ID 为 `select-calls:<base>:2`。每个成员还携带：

| 字段 | 类型 | 含义 |
| --- | --- | --- |
| `selection_member_key` | 非空字符串或整数 ≥ 0 | 成员的键。两个键互不相同。 |
| `selection_member_index` | `0` 或 `1` | 成员的位置。 |
| `selection_member_base_sequence` | 整数 | 成员在选择内的第一个步骤序列。 |
| `selection_member_size` | 整数 ≥ 1 | 成员的步骤数：1，或子工作流组的大小。 |
| `selection_member_kind` | `activity`、`child`、`timer`、`signal`、`condition` 或 `group` | 成员的种类。 |

由单个命令构成的成员具有 `selection_member_size: 1`、与命令匹配的种类，以及只有一个与其平铺字段相同的帧的路径。`group` 成员是选择内的一个由子工作流组成的 `all` 组：其平铺字段描述内部子工作流组，不带 `selection_member_*`，其路径包含选择帧和子工作流组帧。选择的 `parallel_group_kind` 为 `mixed`，两个成员都是信号等待时为 `signal`。选择不携带 `parallel_group_policy`。

Server 在 `server_capabilities.selection_member_pairs` 中公布它接受的成员组合，形式为由二元列表组成的列表。Native Server 接受活动与定时器、子工作流与信号、子工作流与条件、组与信号、组与条件、信号与信号、子工作流与定时器、组与定时器，以及定时器与条件，顺序不限。两个成员在同一次完成中到达，成员 0 在前，一次完成最多包含一个新选择。选择中的定时器和等待需要至少 1 秒的超时。其他结构返回 `422 development_selection_shape_unqualified`，位于错误序列的成员返回 `409 selection_sequence_mismatch`。带取消请求的运行会拒绝新的组和选择。

当某个成员先关闭时，Server 记录 `SelectionResolved`，其中包含胜出的 `member_key`、`member_index`、`operation_kind`、`operation_identity`、`outcome`，以及决定结果的事件的 `resolution_event_id` 和 `resolution_event_type`，并给运行下一个工作流任务。当子工作流或定时器关闭时，若按接收顺序排列的条件成员仍处于打开状态，它改为记录 `SelectionCandidateReady`，由 Worker 通过 [`resolve_condition_wait`](#resolve_condition_wait) 决定。使用 [`cancel_selection_operation`](#cancel_selection_operation) 取消落败者。

完成请求上的 `selection_handle` 报告子工作流或子工作流组成员的等待状态。它恰好包含 `selection_group_id`、`operation_identity`、`member_base_sequence`、`member_size`、`await_position` 和 `status`（`waiting` 或 `resumed`），Server 据此记录 `ChildWorkflowAwaited`。格式错误的句柄、与终态命令一起出现的 `waiting` 句柄，或没有对应 `waiting` 记录的 `resumed` 句柄，返回 `422 invalid_child_selection_await`。

## 取消作用域成员关系 {#cancellation-scope-membership}

`cancellation_scope_id` 将 `schedule_activity`、`start_timer`、`start_child_workflow`、`open_signal_wait` 或 `open_condition_wait` 放入运行先前打开的一个取消作用域。没有该字段时，操作属于运行的根作用域。它需要协议 1.20 和已安装的作用域后端；Server 公布 `server_capabilities.cancellation_scopes`。

拒绝为 `409`，带 `recorded: false` 和 `reason`：`cancellation_scope_membership_unavailable`（`unavailable` 指出缺少的协议或能力）、`invalid_cancellation_scope_command`（该字段出现在其他任何命令上）、`operation_scope_not_recorded`、`operation_scope_cancellation_prepared` 或 `operation_cancellation_delivery_reserved`。`cancellation_cleanup` 与已记录的请求和投递不匹配的受保护清理定时器返回 `409 cancellation_scope_cleanup_authority_mismatch`。

作用域 ID 记录在成员的事件上：`ActivityScheduled`、`TimerScheduled`、`ChildWorkflowScheduled`、`ChildRunStarted`、`SignalWaitOpened` 和 `ConditionWaitOpened`。

### 取消作用域路由 {#cancellation-scope-routes}

作用域通过 `POST /api/worker/workflow-tasks/{task_id}/cancellation-scopes/` 下的四个路由打开并投递其取消，每个路由都携带任务的 `lease_owner`、`workflow_task_attempt` 和 `registration_token`。它们需要协议 1.20；否则返回 `409 cancellation_scope_requires_protocol_1_20`。

| 路由 | 请求体 | 记录 |
| --- | --- | --- |
| `open` | `sequence`（下一个步骤序列），可选的 `parent_scope_id`（默认 `root`）和 `shield_parent`（布尔值） | `CancellationScopeOpened`。应答携带新的 `scope_id`。重复该请求会返回已记录的作用域。 |
| `prepare` | `scope_id`、`request_id`、`sequence`、`call_kind`（`activity`、`local_activity`、`timer`、`condition`、`signal`、`child`、`parallel` 或 `selection_handle`），可选的 `sequence_span`（默认 1）、`operation_sequence` 和 `operation_sequence_span` | 带作用域成员的 `CancellationScopeDeliveryPrepared`。 |
| `deliver` | 与 `prepare` 相同的字段 | `CancellationScopeDelivered`，以及成员的取消：`ActivityCancelled`、`TimerCancelled`、`SignalWaitCancelled`、`ConditionWaitCancelled`、`ChildCancellationRequested`。没有准备时会以 `cancellation_scope_delivery_not_prepared` 拒绝。 |
| `checkpoint` | 完成请求体，加上 `checkpoint_id`（最多 255 个字符）和 `start_sequence` | 在同一认领下应用命令，但不结束该认领。等待、终态命令、`record_local_activity`、`cancel_selection_operation`、`request_scope_cancellation`、`signal_external_workflow`、`start_service_operation` 以及带 `await: "started"` 的 `start_child_workflow` 会被拒绝。 |

等待活动确认其停止的投递，会以 `cancellation_scope_activity_stop_not_acknowledged` 应答，直到活动 Worker 调用 `POST /api/worker/activity-tasks/{task_id}/acknowledge-cancellation` 或报告其结果。

## 相关页面 {#related-pages}

- [Worker 协议](./worker-protocol.md)：轮询、租约、完成以及每个任务上的恢复上下文。
- [历史事件参考](./history-events.md)：每种事件类型及其负载。
- [Worker 协议 OpenAPI](/platform-protocol-specs/worker-protocol-api.openapi.yaml)：机器可读的请求和响应 schema。
