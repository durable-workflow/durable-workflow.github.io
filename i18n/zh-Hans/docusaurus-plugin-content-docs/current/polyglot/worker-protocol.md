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

当前服务器声明的协议版本为 **1.20**。协议采用类似语义化版本的编号方式：

- **主版本**在不向后兼容的变更时递增，例如新增必填字段、移除操作或改变分页语义。
- **次版本**在增量变更时递增，例如新增可选字段或非终态命令类型。

Worker 可以使用同一主版本内较旧的次版本。声明 `1.N` 的服务器在 `M <= N` 时接受 `X-Durable-Workflow-Protocol-Version: 1.M`，并在响应中返回自己声明的 `1.N`。因此，默认的 `1.20` 服务器接受 `1.0` 至 `1.20` 的请求版本。部署前应发现每个 SDK 要求的次版本和可选能力配置。缺失或格式错误的头、不同主版本，以及比服务器更新的 Worker 次版本，均被拒绝处理。

PHP SDK 2.3.2、Python SDK 2.5.7 和 Rust SDK 3.5.0 默认使用 `1.20`。这些版本也支持显式选择 `1.19`，以连接较旧的兼容 Server。包括协作式取消在内的可选 Worker 能力仍需显式启用，选择协议版本不会启用它们。各 [SDK](/docs/capabilities/) 的页面说明了如何启用它们。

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

Worker 可以不再在每个响应中接收该对象。它在 Worker 平面请求中发送 `X-Durable-Workflow-Server-Capabilities-Digest`，值为它所持有能力的摘要；尚未持有任何能力时为 `none`。此后，Worker 已持有的每个副本都以摘要字符串返回：`sha256:` 加 64 位小写十六进制数字。已变化的能力会带着 `digest` 成员完整返回。不带该请求头的请求会收到完整对象。空轮询从约 19 KB 降到 200 字节以下。收到无法解析的摘要字符串的 Worker 会保留该响应，并改用 `GET /api/cluster/info` 中的 `worker_protocol.answer_capabilities`。3.72.0 之前的服务器不发送该成员；对这些服务器，请使用 `worker_protocol.server_capabilities`。相关规则（包括请求重叠时如何解析摘要）见 [Worker 协议 OpenAPI](/platform-protocol-specs/worker-protocol-api.openapi.yaml) 中的 `x-durable-workflow-server-capabilities-digest`。

发送可选命令字段前，读取以下字段：

- `supported_workflow_task_commands`：工作流任务完成操作接受的命令类型。
- `poll_status`：即使没有租用任务，轮询响应也携带机器可读状态，区分 `leased`、`empty`、`throttled` 和 `unavailable`，客户端无须从 `task: null` 推断队列状态。
- `activity_retry_policy` 和 `activity_timeouts`：活动命令的重试及超时选项。
- `worker_session_verbs` 和 `worker_sessions`：Worker 会话生命周期操作、活动命令字段、续期行为、故障检测和终态。Worker 会话运行时结构由 [`worker-sessions-runtime.schema.json`](/platform-protocol-specs/worker-sessions-runtime.schema.json)规定。
- `child_workflow_retry_policy` 和 `child_workflow_timeouts`：子工作流重试及超时选项。
- `parent_close_policy`：子工作流的父级关闭策略支持。
- `query_tasks`：服务器为外部运行时路由的工作流查询任务。
- `non_retryable_failures`：工作流和活动的失败元数据支持。

轮询前，每个 Worker 必须通过 `POST /api/worker/register` 注册命名空间、任务队列、运行时、支持的类型键和本地容量。[命名空间、认证与 Worker 注册](/docs/polyglot/namespace-auth-workers)参考规定了注册负载和按角色限定权限的认证契约。这些操作背后的就绪任务发现和租约分配契约见[任务如何到达 Worker](/docs/polyglot/task-queue-admission#task-matching)。要在同一个 Worker 上运行多个活动，参见 [Worker 会话](/docs/features/worker-sessions/)。

`runtime` 是 Worker 所基于的 SDK 的名称：`go`、`php`、`python`、`rust` 或 `typescript`。Native Server 3.74.0 及更高版本还接受 `other`，用于不使用 SDK 编写的 Worker。任何 Worker 都可以添加 `runtime_detail`，即最多 128 个字符的自由文本：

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

默认每页 500 个事件，与 `WorkerProtocolVersion::DEFAULT_HISTORY_PAGE_SIZE` 以及服务器在 Worker 协议能力中发布的 `default_history_page_size` 一致；最大为 1000。服务器可通过 Worker 协议清单声明不同的有效默认值，因此应优先读取已发布能力，不要硬编码任一数值。响应包含 `has_more` 和 `next_after_sequence`，用于基于游标的分页。

Worker 的历史可能与运行自身的历史以不同形式显示同一个事件。一旦 Worker 读取的历史包含某个信号的应用，该信号的 `SignalReceived` 事件就会在 payload 中多带一个成员 `workflow_sequence`，其值为应用该信号的 `SignalApplied` 或 `ConditionWaitSatisfied` 事件的序号。已存储的事件从不改变，运行的历史路由和历史导出显示的事件不含该成员。该成员一旦出现就不再改变。将缓存的 `SignalReceived` 与新页面比较的 Worker 必须把两种形式视为同一事件。该规则见 [Worker 协议 OpenAPI](/platform-protocol-specs/worker-protocol-api.openapi.yaml) 中的 `x-durable-workflow-signal-received-late-sequence`。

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

每个 Worker 轮询响应都包含 `poll_status`：

| 值 | 含义 |
|------|---------|
| `leased` | 服务器已将任务租给此 Worker。 |
| `empty` | 短轮询或长轮询超时结束前，没有就绪的匹配任务。 |
| `throttled` | 准入限制阻止服务器租用工作，即使队列中仍可能有就绪任务。 |
| `unavailable` | 队列或匹配路径暂时不可用，Worker 应将其视为临时基础设施问题。 |

先根据 `poll_status` 分支处理，再判断空轮询是否意味着空闲容量。`task: null` 与 `poll_status: "throttled"` 表示背压，不表示没有工作。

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
| `empty` | `200` | 轮询返回前没有就绪的匹配任务。 |
| `throttled` | `200` | 队列准入限制阻止本次轮询获取新租约。 |
| `unavailable` | `503` 或 `200` | 服务器无法安全协调队列，返回类型化的不可用结果。 |
| `draining` | `409` | Worker 的构建 ID 群组正在排空，服务器拒绝租用新工作，返回 `reason: "worker_draining"`。 |
| `stale_worker_registration` | `200` | Worker 的注册已被替换，或 Worker 失联时间过长。参见 [Worker 心跳](#worker-heartbeats)。 |

### 完成、心跳和失败请求 {#completion-heartbeat-and-fail-requests}

工作流任务的 `complete`、`heartbeat` 和 `fail` 端点，都要求 Worker 回传轮询或认领响应中的两个租约标识字段：

| 字段 | 类型 | 描述 |
|------|------|-------------|
| `lease_owner` | 字符串 | 持有任务租约的 Worker 标识。必须与 `poll` 或 `claim` 返回的 `lease_owner` 一致。 |
| `workflow_task_attempt` | 大于等于 1 的整数 | 已租用任务的尝试次数。必须与 `poll` 或 `claim` 返回的 `workflow_task_attempt` 一致。 |

应用任何命令前，先拒绝过期尝试或不匹配的租约持有者，因此已过期 Worker 无法向被重新认领的任务提交重放命令。

工作流任务的 `complete` 必须至少携带一条命令；空的 `commands` 数组会以 `422` 被拒绝。当任务没有新的内容需要记录时，例如处理程序不调度任何内容的信号投递轮次，或所有未完成等待仍处于挂起状态的轮次，请用 `fail` 并设置 `failure.type: "WorkflowTaskWaitingForHistory"` 来结束它：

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

Native Server 以 `outcome: "waiting_for_history"` 应答，记录该任务携带的投递（对于信号投递轮次即 `SignalApplied`），且不重试该任务。运行会等待下一次持久唤醒。任何其他失败类型都会以下一个 `workflow_task_attempt` 重试工作流任务。

请求端点与请求体：

- `POST /api/worker/workflow-tasks/{task_id}/complete`：要求 `lease_owner`、`workflow_task_attempt` 和非空 `commands` 数组。命令结构见[命令类型](#command-types)。
- `POST /api/worker/workflow-tasks/{task_id}/heartbeat`：要求 `lease_owner` 和 `workflow_task_attempt`，返回续期后的租约到期时间及当前运行状态。
- `POST /api/worker/workflow-tasks/{task_id}/fail`：要求 `lease_owner`、`workflow_task_attempt`，以及包含必填 `message`、可选 `type` 和 `stack_trace` 的 `failure` 对象。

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

从 Native Server 3.50.0 起，每个 worker 默认都必须发送它（`DW_WORKER_LEASE_CREDENTIAL=required`）。缺失或过期的令牌会以 `409 lease_credential_mismatch` 被拒绝（worker 会话为 `409 stale_worker_registration`），且不改变任何内容。持有令牌的 worker 通过 `POST /api/worker/registrations/{worker_id}/deregister` 注销。重新注册会轮换令牌。一个 `worker_id` 只属于一个正在运行的进程，切勿由两个同时运行的进程共用。

Worker 重新注册时：

- 它的工作流任务会立即返回队列。
- 正在运行的活动会保留其租约。在租约结束之前，Worker 可以使用认领该活动时的令牌或新令牌来上报和续租。如果租约结束时仍没有结果，则由[重试策略](../defining-workflows/activities.md#options)决定。

:::note Server 3.74.0 及更早版本

重新注册还会让正在运行的活动返回队列。它们随后会再次运行，不论其重试策略如何规定。

:::

官方 SDK 从 Go v0.32.0、PHP 3.49.0、Python 2.42.0 和 Rust 5.11.0 起发送该令牌。请先升级 worker，再升级服务器。`DW_WORKER_LEASE_CREDENTIAL=declared` 是用于回滚的临时设置，只要求声明了 `lease_registration_token` 能力的 worker 发送令牌。

在命名命名空间中使用 Rust worker 时，请使用 Native Server 3.50.1 或更高版本；对于设置了心跳超时的活动，请使用 Rust SDK 5.11.1 或更高版本。这两个版本都修复了向发送令牌的 worker 进行的临时活动投递。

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

:::note Server 3.73.0 及更早版本

不带 `process_metrics` 的心跳会结束该 Worker 自己打开的轮询，而且过期的注册也会拒绝携带令牌的轮询。遇到这两种情况时，请重新注册。

:::

### 命令类型 {#command-types}

完成工作流任务时，外部 Worker 提交一组类型化命令。每次完成操作最多允许一个终态命令，Server 在其他命令之后应用它。[工作流任务命令参考](./workflow-task-commands.md)说明每个命令的字段、拒绝情形及其记录的历史。

| 类型 | 终态 | 必填字段 | 描述 |
|------|----------|-----------------|-------------|
| `schedule_activity` | 否 | `activity_type`, `arguments` | 调度活动任务 |
| `start_timer` | 否 | `delay_seconds` | 调度持久定时器 |
| `start_child_workflow` | 否 | `workflow_type`, `arguments` | 启动子工作流运行 |
| `open_signal_wait` | 否 | `signal_name` | 作为选择成员等待具名信号 |
| `open_condition_wait` | 否 | 无 | 等待条件，可选超时 |
| `resolve_condition_wait` | 否 | `condition_wait_id`, `satisfied` | 记录条件等待的结果 |
| `cancel_selection_operation` | 否 | 全部字段 | 取消选择中落败的成员 |
| `complete_update` | 否 | `update_id`, `result` | 应用并完成已接受的更新 |
| `fail_update` | 否 | `update_id`, `message` | 将已接受的更新置为失败 |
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

`max_attempts` 表示包含首次尝试在内的总尝试次数。`backoff_seconds` 用尽后会重复最后一项。对于 `max_attempts: 5` 和 `backoff_seconds: [1, 2]`，四次重试前的延迟为 `[1, 2, 2, 2]` 秒。空列表 `backoff_seconds: []` 请求在尝试次数和超时限制内立即重试，不增加退避时间。

策略在调度活动时记录。请保留该活动已记录的延迟，包括使用较新 SDK 进行重放时。不要根据新的默认值重新计算。

`start_child_workflow` 接受可选的 `parent_close_policy`、`retry_policy`、`execution_timeout_seconds` 和 `run_timeout_seconds` 字段。`parent_close_policy` 为 `abandon`、`request_cancel`、`request_cancellation` 或 `terminate` 之一。`request_cancel` 立即关闭子工作流；`request_cancellation` 携带原始取消标识和截止时间请求协作式清理，参见[协作式取消](/docs/features/cancel-and-terminate)。子工作流重试策略使用与活动相同的 `max_attempts`、`backoff_seconds` 和 `non_retryable_error_types` 对象结构。重试退避在子运行失败后应用；无效子工作流启动命令属于协议错误，不消耗子工作流重试次数。

`complete_update` 在 Worker 应用更新处理器后，关闭 `update_id` 指定的已接受更新。它的 `result` 使用与工作流完成结果相同的 `{codec, blob}` 封装。`fail_update` 将已接受更新关闭为失败，除必填 `message` 外，还接受可选的 `exception_class`、`exception_type` 和 `non_retryable` 字段。

符合条件的信号会在成功[关闭](../features/signals.md#what-the-server-records-and-refuses)前获得一次投递轮次。如果完成请求携带终止命令时，已为该运行接受的信号尚未获得投递轮次，Native Server 会推迟关闭。例如，在 worker 的第一个任务之前收到的信号，已作为没有 `SignalApplied` 的 `SignalReceived` 出现在该任务的历史中。完成回执仍返回 `outcome: "completed"` 和 `recorded: true`，但 `run_status` 保持打开（例如 `"waiting"`），`created_task_ids` 指向一个投递该信号的新工作流任务，该任务设置了 `resume_source_kind: "workflow_signal"` 和 `workflow_signal_id`。终止命令不会记录到历史中。worker 在信号已投递的该任务上重新决策，如果终止命令仍然适用，就再次发送。要了解运行是否已关闭，请读取 `run_status`，而不是 `outcome`。`complete_workflow` 和 `continue_as_new` 会以这种方式推迟；`fail_workflow` 不会。

### 信号何时创建工作流任务 {#signal-delivery-tasks}

Native Server 会立即将每个已接受的信号记录为 `SignalReceived`。只有当运行没有就绪或已租用的工作流任务，并且该信号能推进运行时，它才会创建一个投递该信号的工作流任务。如果已有就绪或已租用的工作流任务，信号会等待该任务结束，Server 届时再检查一次。仅用于评估更新且尚未被认领的任务，可以被投递任务替换。

满足以下任一条件时，收到的信号可以推进运行：

1. 运行有一个超时尚未触发的打开的条件等待。此时任何信号都符合条件，以便 Worker 可以重新评估条件。
2. 运行有一个针对该信号名称的打开的信号等待（来自 [`open_signal_wait`](./workflow-task-commands.md#open_signal_wait)），或者有一个为该信号保留的信号等待。
3. 运行的契约声明了该信号名称。契约是运行 `WorkflowStarted` 事件上的 `declared_signals`，取自该工作流类型的 Worker 注册中的 `workflow_command_contracts`。在任何 Worker 注册契约之前启动的运行，采用 Server 接受其完成的第一个 Worker 的契约。声明查询或更新而不附带处理器契约，不影响哪些信号被声明。

不满足上述任何条件的信号保持已接收状态，并在运行的下一个工作流任务上应用，无论该任务由什么创建。信号一次投递一个，最早收到的最先投递。已接受的更新会先投递，除非在它之前收到的某个信号仍未应用。

投递任务携带 `workflow_wait_kind: "signal"`、`open_wait_id: "signal-application:{signal_id}"`、`resume_source_kind: "workflow_signal"`、设置为该信号 ID 的 `resume_source_id` 和 `workflow_signal_id`、`signal_name`、`workflow_command_id`，以及在信号解析某个等待时的 `signal_wait_id`。它的完成会记录 `SignalApplied`（信号满足条件等待时记录 `ConditionWaitSatisfied`）。此后，Worker 历史中的 `SignalReceived` 事件会携带迟到的 [`workflow_sequence`](./history-events.md#late-workflow-sequence) 成员。各事件的负载见[历史事件参考](./history-events.md#signals)。

工作流任务持有租约期间，如果取消或终止命令关闭了运行，工作流任务的 `history`、`heartbeat`、`complete` 和 `fail` 调用仍保留 Worker 协议封装，但以 `reason: "run_closed"` 拒绝。响应还包含 `can_continue: false`、`cancel_requested: true`，以及 `run_cancelled` 或 `run_terminated` 等具体 `stop_reason`，使 Worker 能区分取消观察与一般租约错误。同一响应还包含持久运行记录中的 `run_closed_reason` 和 `run_closed_at`，便于 Worker 记录导致已租用任务停止的确切关闭状态。

工作流任务轮询响应包含从持久任务负载复制的稳定恢复上下文：

| 字段 | 含义 |
|------|---------|
| `workflow_wait_kind` | 本任务应用的等待：`update`、`signal`、`activity`、`child`、`condition`、`timer`；普通重放或启动任务为 `null` |
| `open_wait_id` | 稳定等待标识，例如 `update:{id}` 或 `signal-application:{id}` |
| `resume_source_kind` / `resume_source_id` | 唤醒任务的持久来源，例如 `workflow_update`、`workflow_signal`、`activity_execution`、`timer` 或 `child_workflow_run` |
| `workflow_update_id` | 任务应用更新时的已接受更新 ID |
| `workflow_signal_id` | 任务应用信号时的已接受信号 ID |
| `signal_name` / `signal_wait_id` | 任务应用信号或带定时器的信号等待时，对应的信号目标和稳定等待标识 |
| `workflow_command_id` | 可用时，提供产生该任务的控制平面命令 ID |
| `activity_execution_id` / `activity_attempt_id` / `activity_type` | 任务在活动完成或失败后恢复时的活动标识 |
| `child_call_id` / `child_workflow_run_id` | 任务解析子工作流结果时的子工作流等待标识 |
| `timer_id` / `condition_wait_id` | 任务在定时器触发后恢复时的纯定时器和带定时器条件等待标识 |
| `condition_key` / `condition_definition_fingerprint` | 带定时器条件等待记录了这些值时，提供稳定条件标签和谓词指纹 |
| `workflow_sequence` / `workflow_event_type` | 基于事件的活动、子工作流和定时器结果解析任务的历史序列与事件类型 |

不适用的字段为 `null`。SDK Worker 需要将已租用任务与已接受更新、信号、活动结果、子工作流结果或带定时器等待关联时，应优先使用这些字段，无须扫描历史。纯定时器恢复设置 `workflow_wait_kind: "timer"`、`open_wait_id: "timer:{timer_id}"`、`resume_source_kind: "timer"` 和 `timer_id`。基于信号的恢复设置 `workflow_wait_kind: "signal"` 和 `signal_name`；已接受信号的应用任务还设置 `workflow_signal_id`，带定时器信号等待则设置 `signal_wait_id` 和触发的 `timer_id`。条件超时恢复设置 `workflow_wait_kind: "condition"`、`condition_wait_id`；具名等待还设置 `condition_key` 和 `condition_definition_fingerprint`。

活动恢复设置 `workflow_wait_kind: "activity"`、`open_wait_id: "activity:{activity_execution_id}"`、`resume_source_kind: "activity_execution"`，`resume_source_id` 和 `activity_execution_id` 指向活动执行，并设置 `activity_attempt_id`、`activity_type`，以及 `workflow_sequence` 和 `workflow_event_type`（`ActivityCompleted`、`ActivityFailed` 或 `ActivityTimedOut`）。

### 打开等待之前先检查信号 {#signal-before-wait}

Server 对每个信号只提供一次，即在该信号的投递任务中提供。如果此时工作流没有打开的等待，Worker 会不带命令完成任务，并且必须为之后的等待保留该信号。Server 不会把已应用的信号与之后打开的等待关联起来，那个等待会一直处于打开状态。

因此，Worker 在发送 `open_signal_wait` 之前，要检查是否存在工作流尚未使用的同名信号。在发送选择之前，要检查是否存在某个成员正在等待的信号，或会使某个成员的条件为真的信号：

1. **检查整个历史。** `SignalApplied` 在投递任务完成时记录。在该任务被租用期间到达的活动或定时器结果会记录在它之前。这时工作流会从该结果处继续执行，而它需要的信号出现在历史中更靠后的位置：

   ```text
   SignalReceived      go
   ActivityScheduled   sequence 1
   ActivityCompleted   sequence 1   the workflow comes to its wait here
   SignalApplied       go           the signal that the wait needs
   ```

2. **检查任务本身。** 投递任务在 `workflow_signal_id` 中指明它的信号。此时历史中还没有对应的 `SignalApplied`。

如果存在这样的信号，工作流会收到它，Worker 不发送等待。重放也必须根据历史作出相同的决定。

选择还有第三种情况：`SignalReceived` 已在历史中，但该信号的投递任务尚未运行。这时 Worker 不带命令完成当前任务，这样就不会启动任何成员。随后投递任务到来，由它决定选择的结果。

### 收到信号后重新打开条件 {#condition-after-signal}

Server 应用信号时，会关闭一个打开的条件等待：在超时尚未触发的条件等待中，最后打开的那一个。如果该等待是并行组的成员，组内的其他条件等待也会关闭。所有其他条件等待都保持打开，包括在选择中落败的条件等待。

收到信号后，Worker 会评估工作流正在等待的每个条件。对于仍为假的条件，Worker 只为其中已被 Server 关闭的等待发送 `open_condition_wait`。对于仍处于打开状态的等待，Server 会忽略该命令；它通过 [`condition_wait_occurrence_id`](./workflow-task-commands.md#open_condition_wait) 识别这样的等待。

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
  "protocol_version": "1.13",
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

Native Server 3.69.0 会以 `422` 和 `reason: "unsupported_request_field"` 拒绝 `worker_id` 字段或嵌套的 `progress` 对象。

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

Native Server 3.55.0 及更高版本还可以与 Worker 以 Avro JSON 交换负载，即以 JSON 写出的同一个 Value：`{"codec":"avro-json","value":…}`。每个接口都有独立的开关，默认关闭；严格 Worker 永远不会收到二进制负载，因此不需要 Avro 库。参见 [Avro JSON 与仅限严格 JSON 的 Worker](/docs/polyglot/avro-json-workers/)。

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
- [外部执行接口](./external-execution.md)：基于 Worker 协议构建、具有活动执行语义的 Worker、桥接和处理器契约。
- [Avro JSON 与仅限严格 JSON 的 Worker](./avro-json-workers.md)：展示以 Avro JSON 读写负载的 Worker，并提供仅用标准库的示例。
