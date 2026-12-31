---
sidebar_position: 5
title: Worker 协议
description: 实现版本化 Worker 平面协议，用于轮询、租约、历史重放、心跳、完成和外部任务结果。
tags:
  - worker-protocol
  - external-workers
  - polyglot
keywords:
  - Worker 协议
  - 外部 Worker 轮询
  - 工作流任务桥接
---

# Worker 协议 {#worker-protocol}

Durable Workflow 通过两个桥接契约提供版本化 Worker 协议。这些契约定义外部 Worker（包括独立 Durable Workflow 服务器）轮询、认领、执行和完成工作流与活动任务时使用的完整操作集。

## 协议版本 {#protocol-version}

协议版本为 **1.20**。协议采用类似语义化版本的编号方式：

- **主版本**在不向后兼容的变更时递增，例如新增必填字段、移除操作或改变分页语义。
- **次版本**在增量变更时递增，例如新增可选字段或非终态命令类型。

Worker 在每个请求中发送 `X-Durable-Workflow-Protocol-Version: 1.20`，所有 SDK 都是如此。Server 会拒绝缺少该头的请求和任何其他版本。有两类路由还接受更新的版本：注册了 `workflow_task_turns` 的 Worker 在该能力的路由上发送 `1.24`，而 `1.21` 用于指定 `target_build` 的 `continue_as_new`。

Worker 在注册时声明自己的可选能力，协议版本不会启用它们。每个 SDK 都会声明 `cooperative_cancellation`，让被取消的工作流能够进行清理。

可以通过程序获取完整协议描述：

```php
use Workflow\V2\Support\WorkerProtocolVersion;

$summary = WorkerProtocolVersion::describe();
// Returns version, verb lists, command types, and pagination defaults.
```

## 能力发现 {#capability-discovery}

独立服务器在 `GET /api/cluster/info` 中以两个对象发布 Worker 协议能力：

- `worker_protocol.server_capabilities` 是完整集合：Worker 在此服务器上可以使用或协商的每项能力。请在注册前读取它，以决定要提供哪些能力。
- `worker_protocol.answer_capabilities` 是 Worker 平面响应作为 `server_capabilities` 返回的对象，包括轮询、心跳、完成和失败响应，以及随附轮询的应答。无论 Worker 发送哪个协议版本，它对每个 Worker 都相同。`worker_protocol.answer_capabilities_digest` 是它的摘要。

注册响应包含该次注册协商的内容，因此可能与这两个对象都不同。例如，工作流任务轮次只会出现在以协议 1.24 注册了它的 Worker 的注册响应中。

Worker 可以不再在每个响应中接收该对象。它在 Worker 平面请求中发送 `X-Durable-Workflow-Server-Capabilities-Digest`，值为它所持有能力的摘要；尚未持有任何能力时为 `none`。此后，Worker 已持有的每个副本都以摘要字符串返回：`sha256:` 加 64 位小写十六进制数字。已变化的能力会带着 `digest` 成员完整返回。不带该请求头的请求会收到完整对象。空轮询从约 19 KB 降到 200 字节以下。收到无法解析的摘要字符串的 Worker 会保留该响应，并改用 `GET /api/cluster/info` 中的 `worker_protocol.answer_capabilities`。相关规则（包括请求重叠时如何解析摘要）见 [Worker 协议 OpenAPI](/platform-protocol-specs/worker-protocol-api.openapi.yaml) 中的 `x-durable-workflow-server-capabilities-digest`。

发送可选命令字段前，读取以下字段：

- `supported_workflow_task_commands`：工作流任务完成操作接受的命令类型。
- `poll_status`：即使没有租用任务，轮询响应也携带机器可读状态，客户端无须从 `task: null` 推断队列状态。参见[轮询响应状态](#poll-response-status)。
- `activity_retry_policy` 和 `activity_timeouts`：活动命令的重试及超时选项。
- `worker_session_verbs` 和 `worker_sessions`：Worker 会话生命周期操作、活动命令字段、续期行为、故障检测和终态。Worker 会话运行时结构由 [`worker-sessions-runtime.schema.json`](/platform-protocol-specs/worker-sessions-runtime.schema.json)规定。
- `child_workflow_retry_policy` 和 `child_workflow_timeouts`：子工作流重试及超时选项。
- `parent_close_policy`：子工作流的父级关闭策略支持。
- `query_tasks`：服务器为外部运行时路由的工作流查询任务。
- `non_retryable_failures`：工作流和活动的失败元数据支持。

轮询前，每个 Worker 必须通过 `POST /api/worker/register` 注册命名空间、任务队列、运行时、支持的类型键和本地容量。[命名空间、认证与 Worker 注册](/docs/polyglot/namespace-auth-workers)参考规定了注册负载和按角色限定权限的认证契约。这些操作背后的就绪任务发现和租约分配契约见[任务如何到达 Worker](/docs/polyglot/task-queue-admission#task-matching)。要在同一个 Worker 上运行多个活动，参见 [Worker 会话](/docs/features/worker-sessions/)。

`runtime` 是 Worker 所基于的 SDK 的名称：`go`、`php`、`python`、`rust` 或 `typescript`；不使用 SDK 编写的 Worker 则使用 `other`。任何 Worker 都可以添加 `runtime_detail`，即最多 128 个字符的自由文本：

```json
{"runtime": "other", "runtime_detail": "bash 5.2, curl, jq 1.7"}
```

Worker 列表、任务队列详情和 Waterline 会在运行时旁边显示该文本。服务器不会解释它，并拒绝控制字符、零宽字符和双向格式字符。该文本由 Worker 编写，因此在任何显示它的地方都要进行转义。`GET /api/cluster/info` 在 `worker_protocol.worker_runtimes` 中列出接受的名称。不发送该成员的服务器会以 `422` 拒绝 `other`。

## 执行语义 {#execution-semantics}

Worker 传输采用至少一次的分布式协调，不保证恰好一次投递：

- 工作流任务重放从已提交历史重建状态，不是工作流级重试
- 活动任务租约过期时，这次尝试就用掉了，只有[重试策略](../defining-workflows/activities.md#options)允许时，Server 才会调度另一次尝试
- 所属尝试已经关闭时，迟到的完成或失败报告可能作为过期报告被拒绝

Worker 或载体访问其他系统时，默认使用 `activity_execution_id` 作为远程幂等键。只有下游系统必须区分同一逻辑活动执行的不同尝试时，才使用 `activity_attempt_id`。

这些操作背后的重放、重试、租约过期、重新投递，以及按持久标识恰好一次记录历史的权威契约，见[执行保证与幂等性](/docs/constraints/execution-guarantees)。

## 工作流任务桥接 {#workflow-task-bridge}

`WorkflowTaskBridge` 契约定义外部 Worker 如何与持久工作流任务交互：

| 操作 | 描述 |
|------|-------------|
| `poll` | 查找符合队列和兼容性条件的就绪工作流任务 |
| `claim` / `claimStatus` | 认领指定任务并获得租约；租约在响应的 `lease_expires_at` 结束，`heartbeat` 可延长它 |
| `historyPayload` | 获取已认领任务的完整重放历史 |
| `historyPayloadPaginated` | 为大型工作流分页获取历史 |
| `execute` | 使用包执行器在进程内认领并执行任务 |
| `complete` | 从外部 Worker 提交命令以完成任务 |
| `fail` | 记录外部 Worker 报告的任务失败 |
| `heartbeat` | 延长已认领任务的租约 |

### 历史分页 {#paginated-history}

历史较大的工作流可使用 `historyPayloadPaginated` 分页获取事件：

```php
use Workflow\V2\Contracts\WorkflowTaskBridge;

$bridge = app(WorkflowTaskBridge::class);

$afterSequence = 0;
$allEvents = [];

do {
    $page = $bridge->historyPayloadPaginated($taskId, $afterSequence, 500);
    $allEvents = array_merge($allEvents, $page['history_events']);
    $afterSequence = $page['next_after_sequence'] ?? $afterSequence;
} while ($page['has_more']);
```

默认每页 500 个事件，与 `WorkerProtocolVersion::DEFAULT_HISTORY_PAGE_SIZE` 以及服务器在 Worker 协议能力中发布的 `default_history_page_size` 一致；最大为 1000。服务器可通过 Worker 协议清单声明不同的有效默认值，因此应优先读取已发布能力，不要硬编码任一数值。响应包含 `has_more` 和 `next_after_sequence`，用于基于游标的分页。负载达到 8 MiB 时，一页也会结束，但每页至少包含一个事件。

Worker 的历史可能与运行自身的历史以不同形式显示同一个事件。一旦 Worker 读取的历史包含某个信号的应用，该信号的 `SignalReceived` 事件就会在 payload 中多带一个成员 `workflow_sequence`，其值为应用该信号的 `SignalApplied` 事件的序号。已存储的事件从不改变，运行的历史路由和历史导出显示的事件不含该成员。该成员一旦出现就不再改变。将缓存的 `SignalReceived` 与新页面比较的 Worker 必须把两种形式视为同一事件。该规则见 [Worker 协议 OpenAPI](/platform-protocol-specs/worker-protocol-api.openapi.yaml) 中的 `x-durable-workflow-signal-received-late-sequence`。

在 Native Server 上，历史页的末尾可能包含认领任务之后才记录的事件，即超出随任务返回的 `last_history_sequence` 的事件。此时该页会带有运行新的 `last_history_sequence`。Worker 可以使用这些事件，服务器也接受由此产生的命令。请持续读取页面，直到 `next_history_page_token` 为 `null`，并检查序号没有缺口。

此后，运行的下一个任务告知的结果，可能是 Worker 已经使用过的。如果该任务没有带来新内容，请用 [`WorkflowTaskWaitingForHistory`](#completion-heartbeat-and-fail-requests) 结束它。只有注册了 `workflow_task_turns` 的 Worker，才会收到截止于认领时刻的页面。

### 历史压缩 {#history-compression}

历史非常大的工作流可以由桥接或服务器压缩历史事件负载，减少传输大小。压缩需要主动选择：调用方必须通过类似 `Accept-Encoding` 的参数请求压缩。

响应中的事件数超过压缩阈值（50 个事件）时，桥接可能返回：

- `history_events`：`[]`，空数组表示事件位于压缩字段中
- `history_events_compressed`：base64 编码的压缩负载
- `history_events_encoding`：使用的算法，为 `gzip` 或 `deflate`

调用方先解码 base64，再按指定算法解压，并对结果进行 JSON 解码，恢复原始 `history_events` 数组。

```php
use Workflow\V2\Support\HistoryPayloadCompression;

// Compress a history payload for transfer (bridge/server side).
$compressed = HistoryPayloadCompression::compress($payload, 'gzip');

// Decompress on the worker side.
$original = HistoryPayloadCompression::decompress($compressed);
```

调用方未请求压缩，或事件数低于阈值时，响应包含标准的未压缩 `history_events` 数组。

### 长轮询语义 {#long-poll-semantics}

两个 `poll` 操作都支持可选长轮询。调用方提供 `timeout_seconds` 参数时，桥接或服务器保持连接打开，最多等待指定时长，直到匹配任务就绪，不会立即返回空结果。

| 参数 | 默认值 | 最小值 | 最大值 |
|-----------|---------|-----|-----|
| `timeout_seconds` | 30 | 1 | 60 |

Native Server 接受 0 到 60 的 `timeout_seconds`。`0` 会立即返回。不带该参数时，它等待 `DW_WORKER_POLL_TIMEOUT` 秒，默认 30 秒。

行为如下：

- 等待期间任务就绪时，立即返回任务。
- 超时且没有任务时，响应保持正常轮询封装，返回 `task: null` 和 `poll_status: "empty"`。
- 除非正在关闭，客户端收到空长轮询响应后应立即重试。
- 传输层 HTTP 超时应设置为大于 60 秒，避免提前断开连接。

先根据 `poll_status` 分支处理，再判断空轮询是否意味着空闲容量。[轮询响应状态](#poll-response-status)列出了所有值。

```php
use Workflow\V2\Support\WorkerProtocolVersion;

$semantics = WorkerProtocolVersion::longPollSemantics();
// ['default_timeout_seconds' => 30, 'min_timeout_seconds' => 1, 'max_timeout_seconds' => 60]

// Clamp a caller-supplied timeout to the valid range.
$clamped = WorkerProtocolVersion::clampLongPollTimeout($userTimeout);
```

### 轮询响应状态 {#poll-response-status}

服务器为工作流任务、活动任务和查询任务轮询保持统一响应契约：

- `task`：已租用任务负载；本次未租用工作时为 `null`。
- `poll_status`：本次轮询尝试的机器可读结果。
- `protocol_version` 和 `server_capabilities`：回传的 Worker 协议清单字段。

Worker 应先按 `poll_status` 分支处理，再对 `task` 做路由专用假设：

| `poll_status` | 常见 HTTP 状态 | 含义 |
| --- | --- | --- |
| `leased` | `200` | 服务器已租用工作，`task` 包含负载。 |
| `empty` | `200` | 轮询返回前没有匹配的就绪任务。队列的派发暂停期间，活动轮询也返回此值。 |
| `task_queue_changed` | `200` | 仅适用于注册时带有 `cross_kind_poll_wake` 能力的 Worker：队列中有其他工作到达。请重新轮询每种任务。 |
| `workflow_task_pending` | `200` | 仅限查询任务轮询。必须先处理该运行的一个工作流任务，才能处理查询。请轮询工作流任务。 |
| `workflow_task_leased` | `200` | 仅限查询任务轮询。某个 Worker 正在处理该运行的工作流任务，查询正在等待它完成。请再次轮询。 |
| `stale_worker_registration` | `200` | Worker 的注册已被替换，或 Worker 失联时间过长。参见 [Worker 心跳](#worker-heartbeats)。 |
| `no_workflow_capability` | `200` | 工作流轮询同时请求了更新验证任务，但该 Worker 没有注册任何工作流类型。 |
| `draining` | `409` | Worker 的构建 ID 群组正在排空，服务器拒绝租用新工作，返回 `reason: "worker_draining"`。 |
| `conflict` | `409` | 该 `poll_request_id` 已用于其他种类的任务。详情见 `reason`。 |
| `unsupported` | `409` | 轮询请求了更新验证任务，但该 Worker 没有注册此能力。 |
| `long_poll_capacity_exhausted` | `429` | Server 保持等待的轮询数已达上限。请等待 `Retry-After` 指定的时间，然后再次轮询。 |
| `storage_pressure`, `storage_admission_unavailable` | `503` | Server 的存储空间紧张，或其状态未知。请等待 `retry_after_seconds`，然后使用相同的 `poll_request_id` 再次轮询。 |

其他拒绝响应可能不带 `poll_status`，例如 `worker_not_registered` 或 `backend_unavailable`。此时请根据 `reason` 分支处理。

### 完成、心跳和失败请求 {#completion-heartbeat-and-fail-requests}

工作流任务的 `complete`、`heartbeat` 和 `fail` 端点，都要求 Worker 回传轮询或认领响应中的两个租约标识字段：

| 字段 | 类型 | 描述 |
|------|------|-------------|
| `lease_owner` | 字符串 | 持有任务租约的 Worker 标识。必须与 `poll` 或 `claim` 返回的 `lease_owner` 一致。 |
| `workflow_task_attempt` | 大于等于 1 的整数 | 已租用任务的尝试次数。必须与 `poll` 或 `claim` 返回的 `workflow_task_attempt` 一致。 |

应用任何命令前，先拒绝过期尝试或不匹配的租约持有者，因此已过期 Worker 无法向被重新认领的任务提交重放命令。

工作流任务的 `complete` 必须至少携带一条命令；空的 `commands` 数组会以 `422` 被拒绝。当任务没有新的内容需要记录时，例如带有信号但处理程序不调度任何内容的任务，或所有未完成等待仍处于挂起状态的轮次，请用 `fail` 并设置 `failure.type: "WorkflowTaskWaitingForHistory"` 来结束它：

```json
{
  "lease_owner": "py-worker-1",
  "workflow_task_attempt": 1,
  "registration_token": "<registration-token>",
  "failure": {
    "message": "No new commands",
    "type": "WorkflowTaskWaitingForHistory"
  }
}
```

Native Server 以 `outcome: "waiting_for_history"` 应答，且不重试该任务。运行会等待下一次持久唤醒。如果任务应用了更新，请改为以对该更新的应答完成任务。任何其他失败类型都会以下一个 `workflow_task_attempt` 重试工作流任务。

请求端点与请求体：

- `POST /api/worker/workflow-tasks/{task_id}/complete`：要求 `lease_owner`、`workflow_task_attempt` 和非空 `commands` 数组。命令结构见[命令类型](#command-types)。
- `POST /api/worker/workflow-tasks/{task_id}/heartbeat`：要求 `lease_owner` 和 `workflow_task_attempt`，返回续期后的租约到期时间及当前运行状态。
- `POST /api/worker/workflow-tasks/{task_id}/fail`：要求 `lease_owner`、`workflow_task_attempt`，以及包含必填 `message`、可选 `type` 和 `stack_trace` 的 `failure` 对象。如果信号的参数不适合工作流，请将 `failure.reason` 设为 `invalid_signal_arguments`，并将 `failure.sequence` 设为其 `SignalReceived` 的序列号。Server 随后会拒绝该信号，运行会在没有它的情况下继续。只能在首次读取该信号时这样做，并且工作流在此之后不能记录过任何内容。

完成请求示例：

```json
{
  "lease_owner": "py-worker-1",
  "workflow_task_attempt": 1,
  "commands": [
    { "type": "complete_workflow" }
  ]
}
```

心跳请求示例：

```json
{
  "lease_owner": "py-worker-1",
  "workflow_task_attempt": 1
}
```

失败请求示例：

```json
{
  "lease_owner": "py-worker-1",
  "workflow_task_attempt": 1,
  "failure": {
    "message": "Replay mismatch at event 7",
    "type": "DeterminismFailed"
  }
}
```

### 租约注册令牌 {#lease-registration-token}

租约所有者和尝试次数对其他 worker 可见，因此无法证明是哪个注册持有租约。worker 注册会返回 `registration_token`，注册响应会通告带有 `field: "registration_token"` 的 `server_capabilities.lease_registration_token`。在以下请求中将该令牌作为 `registration_token` 发送：

- 每个租约请求：工作流、活动、查询和更新验证任务的完成、失败和心跳；
- 租约续期，以及取消和取消作用域报告；
- 工作流任务历史和续接（continuation）历史；
- 集群心跳（`POST /api/worker/heartbeat`）；
- worker 会话的创建、心跳和关闭。

每个 worker 都必须发送它。缺失或过期的令牌会以 `409 lease_credential_mismatch` 被拒绝（worker 会话为 `409 stale_worker_registration`），且不改变任何内容。持有令牌的 worker 通过 `POST /api/worker/registrations/{worker_id}/deregister` 注销。重新注册会轮换令牌。一个 `worker_id` 只属于一个正在运行的进程，切勿由两个同时运行的进程共用。

Worker 重新注册时：

- 它的工作流任务会立即返回队列。
- 正在运行的活动会保留其租约。在租约结束之前，Worker 可以使用认领该活动时的令牌或新令牌来上报和续租。如果租约结束时仍没有结果，则由[重试策略](../defining-workflows/activities.md#options)决定。

SDK 会自动发送该令牌。

### Worker 心跳 {#worker-heartbeats}

Worker 通过 `POST /api/worker/heartbeat` 保持其注册有效：

```json
{
  "worker_id": "py-worker-1",
  "registration_token": "<registration-token>",
  "process_metrics": {
    "process_id": 4711,
    "host": "orders-7f9c",
    "process_started_at": "2026-12-22T08:00:00Z"
  }
}
```

`process_metrics` 是可选的，注册时也可以提供。无效的值会以 `422 invalid_worker_definition` 被拒绝。

| 成员 | 类型 | 含义 |
| --- | --- | --- |
| `process_id` | 整数，≥ 0 | 与后两项一起标识进程。 |
| `host` | 字符串，最多 255 个字符 | 主机名或 Pod 名称。 |
| `process_started_at` | 字符串，最多 64 个字符 | 进程的启动时间。 |
| `cpu_percent`、`memory_bytes`、`process_uptime_seconds` | 数字，≥ 0 | 显示给运维人员。 |

`GET /api/workers/{workerId}` 显示 Worker 最近一次上报的内容。心跳的响应包括：

```json
{
  "worker_id": "py-worker-1",
  "acknowledged": true,
  "heartbeat_interval_seconds": 10,
  "stale_after_seconds": 30
}
```

- `heartbeat_interval_seconds`：发送心跳的间隔。注册响应中也有该值。
- `stale_after_seconds`：Worker 可以失联多久，超过后其注册即过期。该值由 [`DW_WORKER_STALE_AFTER_SECONDS`](./server-config-reference.md) 设置。

**失联之后。** 携带当前 `registration_token` 的轮询会算作一次心跳，因此 Worker 在中断之后可以继续轮询，无需重新注册。不带令牌的轮询会返回 `task: null` 和 `poll_status: "stale_worker_registration"`，直到 Worker 发送心跳或重新注册。

**轮询处于打开状态时：**

| 事件 | 携带 `registration_token` 的轮询 | 不带令牌的轮询 |
| --- | --- | --- |
| Worker 发送心跳。 | 保持打开 | 保持打开 |
| 同一 `worker_id` 的心跳在 `process_metrics` 中标明了另一个进程。 | 保持打开 | 以 `stale_worker_registration` 结束 |
| 同一 `worker_id` 重新注册。 | 以 `stale_worker_registration` 结束 | 以 `stale_worker_registration` 结束 |

请在每次轮询时发送令牌。如果携带令牌的轮询以 `stale_worker_registration` 结束，说明该注册已经终止，Worker 必须重新注册。心跳以 `409 worker_registration_superseded` 被拒绝也是同样的意思，但此时 Worker 需要新的 `worker_id`。

**收到 401 或 403 后：** Server 不接受该 Worker 的 API 令牌。如果这发生在第一个请求上，Worker 会报错并停止。如果发生在运行期间，它会把错误写入日志，并以逐渐变长的间隔重试。当某一类请求（例如轮询或心跳）连续 5 分钟被拒绝时，它就会停止。所有 SDK 都这样做，这 5 分钟可以通过设置修改。

### 命令类型 {#command-types}

完成工作流任务时，外部 Worker 提交一组类型化命令。每次完成操作最多允许一个终态命令，Server 在其他命令之后应用它。[工作流任务命令参考](./workflow-task-commands.md)说明每个命令的字段、拒绝情形及其记录的历史。

| 类型 | 终态 | 必填字段 | 描述 |
|------|----------|-----------------|-------------|
| `schedule_activity` | 否 | `activity_type`, `arguments` | 调度活动任务 |
| `start_timer` | 否 | `delay_seconds` | 调度持久定时器 |
| `start_child_workflow` | 否 | `workflow_type`, `arguments` | 启动子工作流运行 |
| `open_signal_wait` | 否 | `signal_name` | 作为选择成员等待具名信号 |
| `open_condition_wait` | 否 | 无 | 等待条件，可选超时 |
| `resolve_condition_wait` | 否 | `sequence` | 结束条件已为真的条件等待 |
| `cancel_selection_operation` | 否 | 全部字段 | 取消选择中落败的成员 |
| `complete_update` | 否 | `update_id`, `result` | 以结果应答已应用的更新 |
| `fail_update` | 否 | `update_id`, `message` | 以失败应答已应用的更新 |
| `record_side_effect` | 否 | `result` | 记录确定性的副作用结果 |
| `record_version_marker` | 否 | `change_id`, `version`, `min_supported`, `max_supported` | 记录版本决策 |
| `record_local_activity` | 否 | `activity_type`, `outcome`, `attempts` | 报告本地活动及其各次尝试 |
| `upsert_search_attributes` | 否 | `attributes` | 在运行上插入或更新索引元数据 |
| `upsert_memo` | 否 | `entries` | 插入或更新非索引备注条目 |
| `signal_external_workflow` | 否 | `workflow_id`, `signal_name`, `arguments` | 向另一个工作流发送信号 |
| `request_scope_cancellation` | 否 | `scope_id` | 取消一个取消作用域 |
| `start_service_operation` | 否 | `endpoint_name`, `service_name`, `operation_name`, `request_payload` | 调用服务操作 |
| `complete_workflow` | 是 | `result` | 完成运行 |
| `fail_workflow` | 是 | `message` | 将运行置为失败 |
| `continue_as_new` | 是 | 无 | 关闭运行并启动下一次运行（可选 `arguments`、`workflow_type`） |

Server 在 `server_capabilities.supported_workflow_task_commands` 中列出它接受的命令。并行组和选择由成员命令上的字段描述；参见[并行组](./workflow-task-commands.md#parallel-groups)。

`schedule_activity` 接受可选的 `queue`、`retry_policy`、`start_to_close_timeout`、`schedule_to_start_timeout`、`schedule_to_close_timeout` 和 `heartbeat_timeout` 字段。`retry_policy` 使用 `max_attempts`、`backoff_seconds` 和 `non_retryable_error_types`。

`max_attempts` 表示包含首次尝试在内的总尝试次数。缺少它时没有上限。缺少 `backoff_seconds` 时，延迟为 1、2、4、8、16、32、64 秒，之后始终为 100 秒。`backoff_seconds` 用尽后会重复最后一项。对于 `max_attempts: 5` 和 `backoff_seconds: [1, 2]`，四次重试前的延迟为 `[1, 2, 2, 2]` 秒。空列表 `backoff_seconds: []` 请求在尝试次数和超时限制内立即重试，不增加退避时间。

策略在调度活动时记录。请保留该活动已记录的延迟，包括使用较新 SDK 进行重放时。不要根据新的默认值重新计算。

`start_child_workflow` 接受可选的 `parent_close_policy`、`retry_policy`、`execution_timeout_seconds` 和 `run_timeout_seconds` 字段。`parent_close_policy` 为 `abandon`、`request_cancellation` 或 `terminate` 之一。参见[父关闭策略](/docs/features/child-workflows/#parent-close-policy)。子工作流重试策略使用与活动相同的 `max_attempts`、`backoff_seconds` 和 `non_retryable_error_types` 对象结构。重试退避在子运行失败后应用；无效子工作流启动命令属于协议错误，不消耗子工作流重试次数。

`complete_update` 在 Worker 运行更新处理器后，关闭 `update_id` 指定的已应用更新。它的 `result` 使用与工作流完成结果相同的 `{codec, blob}` 封装。`fail_update` 将该更新关闭为失败，除必填 `message` 外，还接受可选的 `exception_class`、`exception_type` 和 `non_retryable` 字段。

工作流在[关闭](../features/signals.md#what-the-server-records-and-refuses)之前会看到它接收的每个信号。如果这样的信号在任务发出之后到达，而完成请求携带终止命令，Native Server 会推迟关闭。完成回执仍返回 `outcome: "completed"` 和 `recorded: true`，但 `run_status` 保持打开（例如 `"waiting"`），`created_task_ids` 指向一个新工作流任务，其历史应用了该信号。终止命令不会记录到历史中。Worker 在该任务上重新决策，如果终止命令仍然适用，就再次发送。要了解运行是否已关闭，请读取 `run_status`，而不是 `outcome`。`complete_workflow` 和 `continue_as_new` 会以这种方式推迟；`fail_workflow` 不会。

### 工作流任务中的信号和更新 {#signal-delivery-tasks}

Server 一旦接受，就会将信号记录为 `SignalReceived`，将更新记录为 `UpdateAccepted`。如果运行接收该消息且没有打开的工作流任务，Server 会创建一个。如果某个 Worker 正持有该运行的任务，消息会等待下一个任务。

发出工作流任务时，无论是什么唤醒了运行，Server 都会先应用此前到达的每个信号和每个更新。它按到达顺序记录：

- 对信号记录 [`SignalApplied`](./history-events.md#signalapplied)。如果某个打开的信号等待接收了该信号，事件会携带该等待的 `signal_wait_id` 和 `sequence`。如果该等待属于某个选择，随后是 `SelectionResolved`。
- 对更新记录 [`UpdateApplied`](./history-events.md#updateapplied)，带有其参数和 `sequence`，即该更新位于其前的工作流步骤。

Worker 从任务的历史中读取它们。任务的其他字段都不指明信号或更新。这些事件的位置说明工作流何时看到消息：在历史记录的下一个步骤之前。重放时，处理器在该位置按相同顺序运行，然后工作流才继续。

**运行接收哪些信号。** 当某个信号有打开的等待、有任何条件打开，或工作流为它声明了处理器时，运行会接收该信号。声明取自 Worker 注册中的 `workflow_command_contracts`。启动时，声明是运行 `WorkflowStarted` 事件上的 `declared_signals`。从 Server 接受的第一次完成起，以完成最近一个工作流任务的 Worker 的声明为准。如果 Worker 没有为该工作流类型声明任何内容，声明保持不变。

以下内容会留给之后的任务：

- 运行中尚无任何内容接收的信号；
- 认领任务的 Worker 没有相应处理器的更新，以及在它之后到达的内容；
- 在时限之后到达的内容，只要更早的消息仍可能按时结束该等待；
- 200 条消息之后剩余的内容；下一个任务会按相同顺序收到它们；
- 在工作流收到其取消之后到达的更新。它会随运行一起关闭。

**应答每个更新。** 有 `UpdateApplied` 而没有 `UpdateCompleted` 的更新是打开的。Worker 运行其处理器，并以 [`complete_update`](./workflow-task-commands.md#complete_update) 或 [`fail_update`](./workflow-task-commands.md#fail_update) 应答。工作流在同一次完成中继续。如果 Worker 停止运行或使任务失败，下一个 Worker 会看到同样的更新处于已应用且打开的状态。

工作流任务持有租约期间，如果取消或终止命令关闭了运行，工作流任务的 `history`、`heartbeat`、`complete` 和 `fail` 调用仍保留 Worker 协议封装，但以 `reason: "run_closed"` 拒绝。响应还包含 `can_continue: false`、`cancel_requested: true`，以及 `run_cancelled` 或 `run_terminated` 等具体 `stop_reason`，使 Worker 能区分取消观察与一般租约错误。同一响应还包含持久运行记录中的 `run_closed_reason` 和 `run_closed_at`，便于 Worker 记录导致已租用任务停止的确切关闭状态。

工作流任务轮询响应包含从持久任务负载复制的稳定恢复上下文：

| 字段 | 含义 |
|------|---------|
| `workflow_wait_kind` | 其结果唤醒了任务的等待：`activity`、`child`、`condition` 或 `timer`。启动、普通重放、信号和更新时为 `null` |
| `open_wait_id` | 稳定等待标识，例如 `activity:{id}` 或 `timer:{id}` |
| `resume_source_kind` / `resume_source_id` | 唤醒任务的持久来源，例如 `activity_execution`、`timer` 或 `child_workflow_run` |
| `workflow_command_id` | 可用时，提供产生该任务的控制平面命令 ID |
| `activity_execution_id` / `activity_attempt_id` / `activity_type` | 任务在活动完成或失败后恢复时的活动标识 |
| `child_call_id` / `child_workflow_run_id` | 任务解析子工作流结果时的子工作流等待标识 |
| `timer_id` / `condition_wait_id` | 任务在定时器触发后恢复时的纯定时器和带定时器条件等待标识 |
| `condition_key` / `condition_definition_fingerprint` | 带定时器条件等待记录了这些值时，提供稳定条件标签和谓词指纹 |
| `workflow_sequence` / `workflow_event_type` | 基于事件的活动、子工作流和定时器结果解析任务的历史序列与事件类型 |

不适用的字段为 `null`。Worker 可以用它们将任务与唤醒它的结果关联起来。工作流做什么由历史决定。

`started_at` 是认领时间。在[条件等待](./workflow-task-commands.md#resolve_condition_wait)之后，它就是工作流时间。

### 打开等待之前先检查信号 {#signal-before-wait}

Server 对每个信号只应用一次。如果工作流为它声明了处理器或正在等待某个条件，信号可能在工作流到达对它的等待之前就已应用。Server 不会把已应用的信号与之后打开的等待关联起来。该等待会一直打开。

因此，Worker 在发送 `open_signal_wait` 之前，会在整个历史中查找工作流尚未使用的同名 `SignalApplied`。在发送选择之前，它会查找某个成员所等待的信号。如果找到，工作流就接收它，Worker 不发送任何等待。重放必须根据历史得出相同的决定。

只有 `SignalReceived` 的信号则不同。Worker 打开等待，Server 在发出下一个任务时将信号应用到该等待上。

### 读取消息流 {#message-stream-signals}

[消息流](../features/message-streams.md)中的消息以名为 `__durable_workflow_message_stream` 的信号到达 Worker。其参数的 `schema` 说明它是什么：

| `schema` | 含义 |
| --- | --- |
| `durable-workflow.v2.message-stream.message` | 一条消息，带有它在流 `stream_name` 中的 `position`。与任何信号一样，工作流从它的 `SignalApplied` 起才能看到它。 |
| `durable-workflow.v2.message-stream.cursor` | continue-as-new 之后运行开始的位置：流 `stream_name` 中的 `through_position`。**它从 `SignalReceived` 起就有效。** 在该运行的第一个任务中，它还没有 `SignalApplied`。 |

工作流按 `position` 的顺序读取消息。完成请求在 `message_stream_cursors` 中报告已读取的位置，在带有 `after_position` 的 `message_stream_waits` 中报告对下一条消息的等待。

如果 Worker 等待起始位置的 `SignalApplied`，它就会从 0 开始新的运行。Server 会以 `422` 拒绝它的完成请求："The pending wait must start after the durable stream cursor."该运行随后会停住不动。

### 在每个任务中评估条件 {#condition-after-signal}

信号或更新不会结束条件等待，因为只有 Worker 能判断条件是否为真。在每个任务中，处理器运行之后，Worker 会评估每个打开的条件。对为真的条件，它发送 [`resolve_condition_wait`](./workflow-task-commands.md#resolve_condition_wait)；对为假的条件，不发送任何内容。它从不重新打开等待。

## 查询任务 {#query-tasks}

控制平面查询指向代码由外部运行时管理的工作流时，独立服务器无法在 PHP 进程内重放该工作流。它会创建临时查询任务，等待工作流任务队列中活动且支持查询的 Worker 执行。工作流代码位于 Server 进程之外的远程 PHP SDK Worker 也属于此情况。

查询任务只读。Worker 重放提供的历史，调用已注册查询处理器，然后完成查询任务或报告失败。它们不写入持久历史事件，且调用方控制平面查询超时后不会重试。

| 端点 | 描述 |
|----------|-------------|
| `POST /api/worker/query-tasks/poll` | 在 Worker 注册的任务队列上长轮询查询任务 |
| `POST /api/worker/query-tasks/{query_task_id}/complete` | 提交查询结果 |
| `POST /api/worker/query-tasks/{query_task_id}/fail` | 拒绝查询或报告失败 |

轮询请求：

```json
{
  "worker_id": "py-worker-1",
  "task_queue": "orders"
}
```

轮询响应：

```json
{
  "poll_status": "leased",
  "task": {
    "query_task_id": "01J...",
    "query_task_attempt": 1,
    "workflow_id": "order-123",
    "run_id": "01J...",
    "workflow_type": "order-processing",
    "query_name": "status",
    "payload_codec": "avro",
    "workflow_arguments": { "codec": "avro", "blob": "<base64-avro-bytes>" },
    "query_arguments": { "codec": "avro", "blob": "<base64-avro-bytes>" },
    "history_events": [],
    "task_queue": "orders",
    "lease_owner": "py-worker-1",
    "lease_expires_at": "2026-04-18T12:00:00.000000Z"
  },
  "protocol_version": "1.20",
  "server_capabilities": { "query_tasks": true }
}
```

轮询没有返回租约时，`task` 为 `null`。使用 `poll_status` 区分普通的空等待、限流或暂时的队列不可用。Worker 完成或报告失败时，必须回传 `lease_owner` 和 `query_task_attempt`；过期尝试和不匹配的租约持有者会被拒绝。

完成请求：

```json
{
  "lease_owner": "py-worker-1",
  "query_task_attempt": 1,
  "result": { "status": "ready" },
  "result_envelope": { "codec": "avro", "blob": "<base64-avro-bytes>" }
}
```

失败请求：

```json
{
  "lease_owner": "py-worker-1",
  "query_task_attempt": 1,
  "failure": {
    "reason": "rejected_unknown_query",
    "message": "unknown query 'status'",
    "type": "QueryFailed"
  }
}
```

工作流类型没有匹配的查询处理器时，使用 `reason: "rejected_unknown_query"`，控制平面调用方收到 `404`。当运行的契约声明了查询（`WorkflowStarted` 上的 `declared_queries`）时，Native Server 会自行以 `404` 和 `reason: "rejected_unknown_query"` 回应未声明的查询名称，且不创建查询任务。与已声明查询契约不匹配的参数会以 `422` 和 `reason: "invalid_query_arguments"` 拒绝。当运行未声明任何查询时，每个查询都会交给 Worker，由 Worker 决定。其他 Worker 侧查询失败应使用 `reason: "query_rejected"`，并返回 `409`。没有活动 Worker 可以接受查询时，控制平面返回 `query_worker_unavailable`；配置的超时内未收到结果时，返回 `query_worker_timeout`。

## 活动任务桥接 {#activity-task-bridge}

`ActivityTaskBridge` 契约定义外部 Worker 如何与活动任务交互：

| 操作 | 描述 |
|------|-------------|
| `poll` | 查找符合队列和兼容性条件的就绪活动任务 |
| `claim` / `claimStatus` | 认领指定活动任务并获得租约 |
| `complete` | 记录活动完成及结果 |
| `fail` | 记录活动失败，可附带有编解码器标签的 `failure.details` |
| `status` | 检查存活与取消状态，不续租 |
| `heartbeat` | 延长租约，并报告可选进度 |
| `renew-lease` | 延长租约，但不报告进度 |

活动心跳响应包含 `can_continue` 和 `cancel_requested` 字段，让长时间运行的活动能够响应取消请求。运行级取消或终止命令停止已租用活动时，心跳、完成和失败响应还包含 `run_closed_reason` 和 `run_closed_at`。

`POST /api/worker/activity-tasks/{task_id}/heartbeat` 携带活动轮询响应中的尝试栅栏 `lease_owner` 和 `activity_attempt_id`，注册返回了 `registration_token` 时也一并携带。[进度快照](../features/heartbeats.md#progress-snapshots)字段（`message`、`current`、`total`、`unit`、`details`）放在请求体顶层：

```json
{
  "lease_owner": "worker-1",
  "activity_attempt_id": "01J...",
  "registration_token": "<registration-token>",
  "message": "chunk 2",
  "current": 2,
  "total": 5
}
```

Server 会以 `422` 和 `reason: "unsupported_request_field"` 拒绝 `worker_id` 字段或嵌套的 `progress` 对象。

`POST /api/worker/activity-tasks/{task_id}/renew-lease` 接受 `lease_owner`、`activity_attempt_id` 和 `registration_token`。租约在 `lease_expires_at` 结束：默认为五分钟后；如果 Worker 是在已取消运行的清理过程中领取该活动的，则最多为 60 秒后。活动执行期间，请在此之前续订。否则 Server 会再次启动该活动。

`POST /api/worker/activity-tasks/{task_id}/fail` 携带相同的栅栏，并将失败信息放在 `failure` 对象中。Native Server 只读取 `failure`；顶层的 `message`、`exception_type` 或 `non_retryable` 成员会被忽略。

```json
{
  "lease_owner": "worker-1",
  "activity_attempt_id": "01J...",
  "registration_token": "<registration-token>",
  "failure": {
    "message": "card declined",
    "type": "CardDeclined",
    "non_retryable": true
  }
}
```

`failure.message` 为必填。可选成员包括 `type`、`class`、`code`（整数）、`stack_trace`、`non_retryable`、`retryable`、`kind`、`timeout_type`（`schedule_to_start`、`start_to_close`、`schedule_to_close`、`heartbeat` 或 `deadline_exceeded`）、`cancelled`、`malformed_output`、`details`（`{codec, blob}` 封装）、`diagnostics` 和 `runtime_diagnostics`。除非 `non_retryable` 为 `true`，或其 `type` 或 `class` 在策略的 `non_retryable_error_types` 中，否则失败会按活动的重试策略重试。

## 负载编解码器 {#payload-codecs}

跨 Worker 协议边界的每个负载字节串都标有 **`payload_codec`**，指明附带 blob 的格式。v2 使用同一个语言无关编解码器 **`avro`**，使任一 SDK（Go、PHP、Python、Rust、TypeScript）都能在不共享运行时或应用密钥的情况下编码和解码负载。运行中的服务器在 `GET /api/cluster/info` 的 **`capabilities.payload_codecs`** 下声明编解码器支持。

### `avro` 编解码器 {#the-avro-codec}

`avro` 是 v2 类型化值编解码器。每个负载使用固定的递归 `durable_workflow.protocol.Value` schema 和标准 Avro 单对象帧。具名分支保留布尔值、有符号 64 位整数、有限双精度浮点数、字节、UTF-8 字符串、列表和字符串键映射，无需工作流专用 schema 或注册服务。参见 [Avro Value 协议](/docs/polyglot/avro-value-protocol/)。

Server 还可以与 Worker 以 Avro JSON 交换负载，即以 JSON 写出的同一个 Value：`{"codec":"avro-json","value":…}`。每个接口都有独立的开关，默认关闭；严格 Worker 永远不会收到二进制负载，因此不需要 Avro 库。参见 [不用 SDK 编写 Worker](/docs/polyglot/worker-without-sdk/)。

### 线格式：负载封装 {#wire-format-payload-envelope}

在携带负载字节的字段（`arguments`、`result`、`payload` 等）中，Worker 协议在不透明字符串旁提供编解码器。轮询响应形式如下：

```json
{
  "task_id": "...",
  "payload_codec": "avro",
  "arguments": {
    "codec": "avro",
    "blob": "<base64-avro-bytes>"
  },
  "history_events": [ ... ]
}
```

Worker 在解码前读取 `payload_codec`，确认它是 `avro`。无法识别的编解码器值属于错误，Worker 不应尝试探测或猜测。

活动完成以同样的 `{codec, blob}` 封装发送 `result`。活动失败可在 `failure.details` 中发送结构化诊断负载；存在时，`failure.details` 也是 `{codec, blob}` 封装。服务器原样存储详情 blob，并在持久失败负载中记录 `details_payload_codec`，使非 PHP Worker 无需 PHP 序列化即可往返传递诊断数据。

稳定的跨语言失败接口包含 `activity_type`、`failure_category`、`exception_type`、`message`、`code`、`non_retryable`，以及带编解码器标签的 `details`。异常类名、源文件路径、行号和堆栈跟踪等运行时字段仅用于诊断。SDK 不应在默认 `exception_payload` 中公开这些运行时字段；仅当 Worker 或服务器显式记录 `diagnostics` 或 `runtime_diagnostics` 封装时，才可展示它们。

### 启动工作流 {#starting-a-workflow}

`POST /api/workflows` 接受两种形式的 `input`：

1. **普通 JSON 数组**：服务器将每个 JSON 值适配到固定 Avro Value schema。JSON 输入无法表达字节分支；需要字节的客户端应发送显式 Avro 封装。

   ```json
   { "workflow_type": "MyWorkflow", "input": ["hello", 42] }
   ```

2. **显式封装**：适用于已持有预编码字节的客户端：

   ```json
   {
     "workflow_type": "MyWorkflow",
     "input": { "codec": "avro", "blob": "<base64-avro-bytes>" }
   }
   ```

服务器原样存储 blob，并为运行标记 `avro` 编解码器。

编解码器存储在 `WorkflowRun` 上，并**在运行的整个生命周期中传播**：活动参数、结果、信号和更新参数，以及子工作流输入都采用 Avro 编码。

## 解析桥接服务 {#resolving-the-bridges}

两个桥接都注册在 Laravel 容器中，可以直接解析：

```php
use Workflow\V2\Contracts\WorkflowTaskBridge;
use Workflow\V2\Contracts\ActivityTaskBridge;

$workflowBridge = app(WorkflowTaskBridge::class);
$activityBridge = app(ActivityTaskBridge::class);
```

## 相关指南 {#related-guides}

- [Server](./server.md)：托管此协议的控制平面端点和部署形态。
- [不用 SDK 编写 Worker](./worker-without-sdk.md)说明了如何让 `dw` 生成一个小型 Worker，作为你用其他语言编写时的范本。
