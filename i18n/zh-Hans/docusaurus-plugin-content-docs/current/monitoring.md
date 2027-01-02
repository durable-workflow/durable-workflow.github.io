---
sidebar_position: 12
tags:
  - observability
  - operations
  - Waterline
keywords:
  - Waterline
  - 工作流监控
  - 持久历史
  - 运行时遥测
  - 修复状态
---

# 监控 {#monitoring}

[Waterline](#built-in-waterline) 是 Server 用来查看工作流状态的网页。它是 Server 的一部分，用 `DW_WATERLINE_ENABLED=true` 启用。无论是否启用 Waterline，[CLI](./polyglot/cli.mdx) 和 [Server API](./polyglot/server-api-reference.md) 都能提供相同的事实。

Durable Workflow 有两个可观测性平面：

| 平面 | 事实来源 | 典型问题 |
| --- | --- | --- |
| 持久状态 | Server 的 API 和 Waterline，以及历史导出 | 工作流是否已启动？哪个运行实例是当前实例？哪些信号、更新、定时器、活动、重试或失败已经提交？现在执行哪种操作是安全的？ |
| Worker/运行时遥测 | 队列 Worker 日志、SDK 指标记录器、Prometheus/OpenMetrics 端点及应用追踪 | Worker 是否在轮询？任务耗时多久？是否配置了导出器？自定义应用指标是否已从 Worker 进程导出？ |

Waterline 刻意不替代 Worker 指标。如果自定义指标在活动或 Worker 代码中记录，应抓取 Worker 的遥测端点。用 Waterline 将该运行时信号与持久工作流历史及当前运行状态关联起来。

Worker 和客户端的配置也独立于运维界面。将应用客户端和 Worker 连接到拥有命名空间的运行时时，应结合语言指南阅读 [Go SDK API 参考](https://pkg.go.dev/go.durable-workflow.com/sdk)、生成的 [PHP SDK API 参考](https://php.durable-workflow.com/api/)、[Python SDK API 参考](https://python.durable-workflow.com/)、[Rust SDK API 参考](https://rust.durable-workflow.com/)或 [TypeScript SDK API 参考](https://typescript.durable-workflow.com/)。

如果 Worker 遥测显示重复领取、延迟完成的竞争或卡住的租约，请结合本指南阅读[执行保证与幂等性](./constraints/execution-guarantees.md)。该契约区分至少一次传输的不确定性和重复的持久结果，避免对看似重复的证据作出错误运维判断。

Go SDK 将相同的共享客户端和 Worker 指标上报给 `metrics.Recorder`，其独立的 `otel` 模块将这些指标适配到 OpenTelemetry meter。请参阅 [Go 指标与日志](https://go.durable-workflow.com/sdk/metrics/#Recorder)。

Rust SDK 提供可插拔的指标记录器和可选的 `metrics-prometheus` 适配器。默认为 no-op；抓取端点和导出器生命周期由应用管理。确切的名称、有界标签和进程观测限制，请参阅 [Rust 指标设置和已发布示例](https://rust.durable-workflow.com/durable_workflow/guide/observing/index.html#metrics)。

## OpenTelemetry 追踪 {#opentelemetry-tracing}

通过可选的 OpenTelemetry 追踪，将跨进程的应用请求、工作流任务和活动尝试关联起来。请选择管理这些运行的运行时所对应的配置。

### 设置追踪 {#set-up-tracing}

启用 SDK 遥测前，请配置应用自己的 provider、采样、propagator 和有界导出。参阅 [Go 追踪指南](https://go.durable-workflow.com/sdk/otel/)、[PHP 指南](https://php.durable-workflow.com/operate/tracing/)、[Python 指南](https://python.durable-workflow.com/telemetry/)或 [Rust API](https://rust.durable-workflow.com/durable_workflow/telemetry/)（英文）。

| Runtime | 传播边界 |
| --- | --- |
| Server | 设置 [`DW_OBSERVABILITY_CONTEXT_ENABLED=true`](./polyglot/server-config-reference.md#native-server-3x) 后，Server 会在工作流启动、信号、更新和取消时接受调用方的 W3C `traceparent`，并在选择启用的工作流和活动轮询中传递它。Server 在 `GET /api/cluster/info` 的 Worker capability 中声明 `observability_context`。它不保留 `tracestate` 或 baggage；关闭身份验证时，它不声明该 capability。 |
| Go SDK | 通过 `otel` 模块的追踪拦截器提供可选的任务和尝试 span。客户端转发显式提供的 W3C trace parent（`tracecontext.WithTraceParent`），活动和工作流日志携带运行的 trace ID，实验性的 `worker.Config.StartWorkflowTrace` 钩子会将每次工作流领取的追踪上下文传给应用的 tracer。 |
| PHP、Python 和 Rust SDK | 可选的任务与尝试 span，以及作用域内日志关联。持久传播调用方上下文需要 Server 明确声明的精确 capability。缺失或格式无效时，使用独立的任务追踪。 |

trace、run、activity、attempt 和 request ID 保持独立。baggage 使用默认空的允许列表，link 不携带 baggage。provider 和 exporter 由应用管理。进程突然终止可能丢失遥测，replay 不保证恰好一次导出。请使用持久历史确认业务结果。

## Waterline 视图 {#waterline-views}

### 仪表板视图 {#dashboard-view}

![Waterline 仪表板](https://raw.githubusercontent.com/durable-workflow/waterline/refs/heads/main/docs/screenshots/dashboard.png)

仪表板展示运行总量、近期运行计数及整个 Worker 集群的指标，让你快速判断工作是在流动、停滞还是失败。

### 工作流视图 {#workflow-view}

![Waterline 工作流详情](https://raw.githubusercontent.com/durable-workflow/waterline/refs/heads/main/docs/screenshots/workflow-detail.png)

工作流详情视图显示单个运行实例的持久时间线：依次发生的活动、信号、定时器和子工作流，以及每项的输入、输出和时间信息。

## 卡住的运行 {#stuck-runs}

每个打开的运行都有一个说明其等待内容的 `liveness_state`，以及 `liveness_reason` 中的一句说明。两者都会出现在运行详情、列表行和历史导出中。

| 状态 | 含义 |
| --- | --- |
| `workflow_task_ready`, `activity_task_ready`, `timer_task_ready` | 任务已就绪，等待 worker。 |
| `workflow_task_leased`, `activity_task_leased`, `timer_task_leased` | 某个 worker 持有该任务。 |
| `workflow_task_claim_failed`, `activity_task_claim_failed`, `timer_task_claim_failed` | Server [无法将任务交给 worker](#hand-out-failed)。 |
| `workflow_task_waiting_for_compatible_worker`, `activity_task_waiting_for_compatible_worker`, `timer_task_waiting_for_compatible_worker` | 没有已注册的 worker 与该运行兼容。 |
| `timer_scheduled` | 正在等待定时器。 |
| `waiting_for_signal`, `waiting_for_condition`, `waiting_for_child` | 正在等待信号、条件变化或子工作流。 |
| `waiting_for_unknown` | Server 不知道有任何未完成的事项，例如 TypeScript 工作流正在等待它自己的 Promise。信号或更新会让运行继续。 |
| `activity_running_without_task` | 某个活动正在运行，但没有打开的任务。修复会等待，以免重复执行工作。 |
| `workflow_replay_blocked` | 工作流的代码与该运行不匹配：它[无法重放历史](./features/versioning.md#blocked-run)，或者它[请求了无效的内容](#invalid-step)。Server 会自行重试。 |
| `repair_needed` | 运行没有可信的继续方式，例如租约过期、派发失败或任务缺失之后。也包括在 Worker 上反复失败的工作流任务。 |
| `closed` | 运行已关闭。 |

### Server 无法分发的任务 {#hand-out-failed}

如果为某个工作流存储的内容无法读取，Server 就无法把它的任务交给 worker。其他工作流会继续运行。Server 会自动重试，间隔最长五分钟。`dw workflow:describe <workflow-id>` 和 Waterline 会显示问题所在以及下一次尝试的时间。

**怎么做：**如果一直如此，请用 `dw workflow:terminate <workflow-id>` 结束该工作流。

在 Server API 中，运行的 `task_attention` 给出相同的信息，其 `reason` 为 `task_hand_out_failed`。代码不匹配的运行，其值为 `workflow_replay_blocked`；worker 反复丢失任务的运行，其值为 `workflow_task_lease_lost`。`GET /api/workflows?task_attention=true` 会列出所有这些运行。

### 代码请求了无效内容的工作流 {#invalid-step}

例如时间限制为 0 的活动，或者在 `int` 类型的搜索属性中放入文本。无论重复多少次，这样的步骤都不会变得有效。工作流不会失败：它停在原处，并说明哪个字段有错以及原因。`dw workflow:describe <workflow-id>` 和 Waterline 会显示这些信息，在 Server API 中则是 `task_attention` 里的 `message`：

> The run_timeout_seconds of the child workflow "shipping.parcel" must be a whole number of at least 1. It is 0.

**怎么做：** 修正代码并部署。工作流会从当前位置继续。Server 会自动重试，间隔最长五分钟。要立即尝试，请使用 `dw workflow:repair <workflow-id>`。在无效步骤之前已经完成的本地活动不会再次运行。

在另外两种情况下，你会看到同样的信息：

- **worker 无法读取某个已记录的值，** 例如类型已改变的信号。
- **同一个任务连续失败五次**，无论错误是什么。可能是 SDK 自己拒绝了无效的步骤，也可能是工作流需要的某个服务不可用。

**名称不能以空格开头或结尾。** 这适用于活动类型、子工作流类型、条件键、`patched("fix ")` 这样的变更 ID、服务操作的各个名称，以及发送给其他工作流的信号的名称和 ID。

### 任务问题筛选 {#task-problem-filter}

工作流任务有问题的运行带有 `task_problem = true`。可按 `task_problem`（Waterline 中的 Task Problem）筛选运行列表。`task_problem_badge.code` 说明类型：

- `replay_blocked` (Task Failure): 工作流的代码与该运行不匹配。
- `active` (Task Problem): 工作流任务的工作缺失、正在重试或当前无法投递。
- `history` (Task History): 该运行之前需要过工作流任务修复或重放恢复。

### 指标与健康检查 {#stuck-run-metrics}

`dw system:operator-metrics` 统计处于各问题状态的打开运行。已关闭的运行不计入。

| 字段 | 含义 |
| --- | --- |
| `operator_metrics.runs.replay_blocked` | 处于 `workflow_replay_blocked` 的打开运行。 |
| `operator_metrics.runs.oldest_replay_blocked_at`, `operator_metrics.runs.max_replay_blocked_age_ms` | 受阻时间最长的运行从何时起受阻，以及已受阻多久。 |
| `operator_metrics.runs.repair_needed`, `operator_metrics.runs.oldest_repair_needed_at`, `operator_metrics.runs.max_repair_needed_age_ms` | `repair_needed` 的相同信息。 |

建议性健康检查 `replay_blocked_runs`（类别 `correctness`）在有任何打开运行重放受阻时报告 `warning`。

### Server 工作流任务失败 {#server-workflow-task-failures}

Server 在 `GET /api/system/metrics` 的 `metrics.dw_workflow_task_consecutive_failures` 下报告失败的工作流任务：

- `max_consecutive_failures`: 命名空间中失败的工作流任务的最高尝试次数。第一次失败计为一次。
- `failed_task_count`: 失败的工作流任务数量。
- `by_workflow_type`: 最多 20 个工作流类型，按 `max_consecutive_failures` 从高到低排列，每个类型都有自己的 `max_consecutive_failures` 和 `failed_task_count`。其余部分由 `suppressed_workflow_type_count` 和 `suppressed_failed_task_count` 汇总。

当 `max_consecutive_failures` 持续上升时告警：说明某个工作流任务在 worker 上反复失败而无法完成。

### 修复 {#repair}

- `workflow_replay_blocked`: 部署能够重放已记录历史的工作流代码（参见[版本控制](./features/versioning.md)），或修正[无效的步骤](#invalid-step)，运行就会自行继续。执行修复会立即尝试。
- `repair_needed`: 修复该运行，或交给修复轮次处理（`dw system:repair-pass`）。Server 也接受 `POST /api/workflows/{workflowId}/runs/{runId}/repair`。

修复的作用参见[故障与恢复](./failures-and-recovery.md)。

### 原生 Server 的运行诊断结果 {#native-run-debug-findings}

在 Waterline 中打开受影响的运行，在时间线上找到最近记录的事件。在 CLI 中选择该运行的命名空间，用 `dw debug workflow <workflow-id> --run-id <run-id> --output=json` 检查同一次运行。`execution.liveness_state` 表示正常等待的原因，`findings` 用于诊断派发或恢复问题。调试输出只包含有限数量的待处理任务。

| `diagnostic_status` | 检查什么 |
| --- | --- |
| `waiting` | 查看当前的等待和下一项计划事件。等待信号或计时器的运行可以一直空闲，直到预期的事件发生。 |
| `pending_work` | 检查就绪或已租用的任务及其队列。根据诊断结果区分是 Worker、路由还是容量问题。 |
| `queue_backlog` | 检查队列积压时长和 Worker 健康状况。仅凭积压无法判断这个运行为何空闲。 |
| `needs_attention` | 先查看诊断结果和近期失败，再尝试修复。 |
| `running`, `terminal` | 在时间线上查看近期进展或最终结果。 |

| 诊断结果 | 含义和后续操作 |
| --- | --- |
| `no_active_pollers` | 有任务待处理，运行所在的队列没有活跃轮询者。检查命名空间和队列，再启动负责该队列的 Worker。 |
| `pending_workflow_type_unsupported` | 活跃轮询者的注册信息中没有待处理的工作流类型。检查区分大小写的类型名称，在报告的队列中注册相应 Worker。 |
| `pending_activity_queue_without_active_pollers` | 活动自己的队列没有活跃轮询者。在该队列中启动活动 Worker。 |
| `pending_activity_type_unsupported` | 活动队列的活跃轮询者公布了其他类型。在该队列中注册报告的活动类型。 |
| `eligible_worker_slots_busy` | 所有能够处理该任务的 Worker 最近都报告该类任务的空闲槽位为零。在 Waterline 中打开完整详情，查看运行诊断。在 CLI 中查看诊断结果中的队列、任务类型和 Worker 数量。检查正在执行的任务，若积压持续，可增加兼容的 Worker。 |
| `expired_leases` | 队列中有已过期的租约。修复前检查 Worker 健康状况以及相关任务的租约和失败记录。 |
| `task_problem` | 运行存在尚未解决的工作流任务问题。检查待处理的任务和近期失败记录。 |
| `task_recovery_history` | 历史中记录了此前工作流任务问题的恢复过程。查看该记录并检查当前运行状态。 |
| `repair_attention` | 运行需要修复。检查缺失或失败的任务并按上面的步骤修复。 |
| `workflow_replay_blocked` | 工作流的代码无法重放历史，或者请求了[无效的内容](#invalid-step)。部署匹配的代码，之后运行会自行继续。 |
| `no_compatible_worker` | 任务需要一个队列中的活跃 Worker 均未公布的兼容性标记。恢复公布该标记的 Worker。 |
| `no_update_capable_worker` | 一个就绪任务携带已接受的更新，但其队列上服务该运行类型的活跃 Worker 都无法接收它。`update_fleet_reason` 说明缺少什么：`update_capability_missing`（没有 Worker 公布 `workflow_updates`）、`protected_update_capability_missing`（没有 Worker 接受受保护的更新参数）或 `update_not_declared`（没有 Worker 声明该更新的名称）。启动一个注册了该更新处理器的 Worker。 |
| `workflow_build_draining` | 工作流任务需要一个已停止派发的构建。需要处理任务时恢复该构建，并确认兼容的 Worker 正在轮询。 |
| `no_eligible_workflow_worker` | 没有活跃 Worker 支持工作流任务的构建和类型。启动匹配的 Worker，确认注册和轮询。 |
| `workflow_definition_routing_blocked` | 就绪任务没有符合条件的工作流定义路由。检查运行的路由要求和该队列的 Worker 公布的定义。 |

只有所有符合条件的 Worker 都提供近期的槽位报告时，才会出现槽位繁忙的诊断结果。报告缺失或过时表示容量未知。参见[任务队列准入](./polyglot/task-queue-admission.md)。

## Waterline 部署与访问 {#waterline-deployment-and-access}

### 内置于 Server {#built-in-waterline}

Waterline 内置于 Server 中，默认关闭。用一个设置即可启用：

```dotenv
DW_WATERLINE_ENABLED=true
```

打开 `https://<server>/waterline/`，用 Server 令牌登录。设置 `DW_WATERLINE_PATH` 可在其他绝对路径下提供它，例如 `/ops/waterline`。每个已发布的 Server 镜像都包含该 UI；它使二进制文件增大约 283 KiB。

- **登录**：每个人粘贴一个 `viewer`、`operator` 或 `admin` 令牌，或具有其中某个角色的运行时凭据。Server 将其换成 `HttpOnly` 会话 Cookie，且从不存储该令牌。viewer（`DW_VIEWER_TOKEN`）可以读取所有页面并运行工作流查询；变更操作需要 operator 或 admin 角色。Worker 凭据和指标凭据无法登录。
- **会话**最长持续 `DW_WATERLINE_SESSION_TTL_SECONDS`（默认 8 小时），闲置达到 `DW_WATERLINE_SESSION_IDLE_SECONDS`（默认 30 分钟）后结束。会话存储在 Server 的数据库中，因此每个节点都接受它们。
- **源**：在独立的源上提供 Waterline，前面放置终止 TLS 并原样转发路径的代理。在 `http://localhost` 上无需 HTTPS。
- **仅英文**：内置 UI 没有其他界面语言。
- **不依赖外部主机**：它不从 CDN 或任何其他主机加载内容，因此可在隔离网络中运行，也不发送遥测数据。

[Server 参考（英文）](https://github.com/durable-workflow/server/blob/main/docs/server-reference.md#operator-ui-waterline)涵盖完整行为，包括反向代理和会话 API。

### 环境横幅 {#waterline-environment-banner}

给生产环境设置专用的颜色，以免有人把它当成测试系统：

```dotenv
DW_WATERLINE_ENV_NAME=production
DW_WATERLINE_ENV_COLOR=red
```

颜色可以是 `blue`、`green`、`orange`、`purple`、`red`、`yellow` 或 `neutral`。

### 从 Waterline 镜像迁移 {#from-the-image}

`durableworkflow/waterline` 是一个单独的容器，来自 Waterline 还不是 Server 一部分的时候。它的安全修复提供到 2027 年 6 月 30 日。切换期间，两者可以并行运行：

1. 在 Server 上设置 `DW_WATERLINE_ENABLED=true`。
2. 给每个人发放自己的令牌，取代共用的 `WATERLINE_SERVER_TOKEN`：查看用 `DW_VIEWER_TOKEN`，修改用 `DW_OPERATOR_TOKEN`。没有令牌，任何人都无法进入。
3. 将大家熟悉的主机名指向 Server。不要让代理从路径中去掉 `/waterline`。
4. 停止该容器，并删除它的数据库和 `WATERLINE_*` 设置。

以下设置改了名称，其他设置都已取消：

| 镜像 | Server |
| --- | --- |
| `WATERLINE_PATH=waterline` | `DW_WATERLINE_PATH=/waterline`，带斜杠 |
| `WATERLINE_ENV_NAME` | `DW_WATERLINE_ENV_NAME` |
| `WATERLINE_ENV_COLOR` | `DW_WATERLINE_ENV_COLOR`，使用上面列表中的颜色名称，而不是 `#dc3545` 这样的数值 |
| `WATERLINE_WORKER_STALE_AFTER_SECONDS` | `DW_WORKER_STALE_AFTER_SECONDS` |

已保存的视图不会迁移。列表的地址现在包含其筛选条件，因此可以将它加入书签。读取 `/waterline/api/` 的脚本应改用 [Server 的 API](./polyglot/server-api-reference.md#waterline)，并附上令牌。

如果你的 Laravel 应用包含 Waterline 软件包，则无需任何改动。

## 通过 Waterline 执行控制平面操作 {#control-plane-actions-from-waterline}

操作人员可直接在详情视图中取消、终止、修复和归档工作流。如果某项操作不适用于运行的当前状态，Server 会以 `409` 拒绝。

内置于 Server 的 Waterline 使用已登录的会话将每条命令发送到 Server。会话的角色决定它提供哪些命令，Server 会检查每个请求。

[Waterline 使用的路由](./polyglot/server-api-reference.md#waterline)列出了每个页面背后的路由。

## 相关指南 {#related-guides}

- [执行保证与幂等性](./constraints/execution-guarantees.md)解释形成操作证据的重放、重试、租约过期和持久结果契约。
- [失败与恢复](./failures-and-recovery.md)解释仪表板事实背后的重试耗尽、不可重试失败、超时和修复行为。
- [让编程智能体使用 Durable Workflow](./agent-operating-loop.md)介绍了智能体排查工作流卡住原因所需的命令。
