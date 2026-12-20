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
  - Waterline 可操作性
  - 仅供诊断的证据
  - 修复状态
---

# 监控 {#monitoring}

Waterline 有三种形式：

- **内置于 Server**：Server 3.52.1 及更高版本在设置 `DW_WATERLINE_ENABLED=true` 后，从自己的端口提供 Waterline。这是搭配[自托管 Server](./polyglot/server.md) 运行 Waterline 的方式。参见[内置于 Server](#built-in-waterline)。
- **服务镜像** `durableworkflow/waterline`：通过 PHP SDK 读取独立 Server 拥有的状态。自 Server 3.52.1 起，它已**弃用**，安全修复持续到 2027-06-30。请按照[迁移指南](./waterline-migration.md)迁移到内置 UI。
- **Composer 软件包**：在现有的嵌入式 Laravel 应用中运行，在进程内读取该应用的持久状态。2.x 软件包已冻结：它继续受支持并获得安全修复，但不再添加新功能，也不会为现有用户移除任何功能。要将应用及其运行迁移到 Server，请按照[将 Laravel 应用迁移到服务模式](./laravel-adoption.md)操作。

嵌入式软件包和服务镜像提供相同的 Waterline UI 和 `/waterline/api/...` 操作路由族。内置于 Server 的 UI 则读取 Server 自己的 API。所有形式都不会合并运行时状态：每个视图仅限于其运行时和命名空间拥有的运行实例。对于自托管 Server 运维，无论是否启用 Waterline，原生 API、CLI 和 SDK 操作接口都可用。这些原生路由请参阅 [Server API 参考](./polyglot/server-api-reference.md)，该软件包的路由和响应契约请参阅 [Waterline 操作 API 参考](./waterline-operator-api.md)。

Durable Workflow 有两个可观测性平面：

| 平面 | 事实来源 | 典型问题 |
| --- | --- | --- |
| 持久状态 | 所属运行时的工作流数据库和 API、Waterline 投影及历史导出 | 工作流是否已启动？哪个运行实例是当前实例？哪些信号、更新、定时器、活动、重试或失败已经提交？现在执行哪种操作是安全的？ |
| Worker/运行时遥测 | 队列 Worker 日志、SDK 指标记录器、Prometheus/OpenMetrics 端点及应用追踪 | Worker 是否在轮询？任务耗时多久？是否配置了导出器？自定义应用指标是否已从 Worker 进程导出？ |

Waterline 刻意不替代 Worker 指标。如果自定义指标在活动或 Worker 代码中记录，应抓取 Worker 的遥测端点。用 Waterline 将该运行时信号与持久工作流历史及当前运行状态关联起来。

Worker 和客户端的配置也独立于运维界面。将应用客户端和 Worker 连接到拥有命名空间的运行时时，应结合语言指南阅读 [Go SDK API 参考](https://pkg.go.dev/go.durable-workflow.com/sdk)、生成的 [PHP SDK API 参考](https://php.durable-workflow.com/api/)、[Python SDK API 参考](https://python.durable-workflow.com/)或 [Rust SDK API 参考](https://rust.durable-workflow.com/)。

如果 Worker 遥测显示重复领取、延迟完成的竞争或卡住的租约，请结合本指南阅读[执行保证与幂等性](./constraints/execution-guarantees.md)。该契约区分至少一次传输的不确定性和重复的持久结果，避免对看似重复的证据作出错误运维判断。

Go SDK 将相同的共享客户端和 Worker 指标上报给 `metrics.Recorder`，其独立的 `otel` 模块将这些指标适配到 OpenTelemetry meter。请参阅 [Go 指标与日志](./polyglot/go.md#metrics)。

Rust SDK **4.7.0 或更高版本**提供可插拔的指标记录器和可选的 `metrics-prometheus` 适配器。默认为 no-op；抓取端点和导出器生命周期由应用管理。确切的名称、有界标签和进程观测限制，请参阅 [Rust 指标设置和已发布示例](./polyglot/rust.md#rust-sdk-metrics)。

## OpenTelemetry 追踪 {#opentelemetry-tracing}

通过可选的 OpenTelemetry 追踪，将跨进程的应用请求、工作流任务和活动尝试关联起来。请选择管理这些运行的运行时所对应的配置。

### 现有的嵌入式 Laravel 应用 {#embedded-tracing}

要将应用日志关联到工作流运行和活动尝试，请配置可选的[嵌入式追踪集成（英文）](https://github.com/durable-workflow/workflow/blob/main/docs/embedded-tracing.md)。
它会在队列 Worker、重试和恢复之间保留 W3C 上下文，并使用应用的 OpenTelemetry
提供程序和 Laravel 日志通道。该指南说明如何启用追踪、添加日志 tap、执行数据库架构迁移
以及限制导出。上线前，请查看其中的 Span 关系图以及运行时和 SDK 的能力矩阵。

如需改为在 Server 上追踪这些运行，请按照[将 Laravel 应用迁移到服务模式](./laravel-adoption.md)将应用迁移到服务模式，然后参阅[服务模式追踪](#service-mode-tracing)。

### 服务模式追踪 {#service-mode-tracing}

启用 SDK 遥测前，请配置应用自己的 provider、采样、propagator 和有界导出。参阅 [Go 追踪指南](./polyglot/go.md#tracing)、[PHP 指南](https://php.durable-workflow.com/operate/tracing/)、[Python 指南](https://python.durable-workflow.com/telemetry/)或 [Rust API](https://rust.durable-workflow.com/durable_workflow/telemetry/)（英文）。

| Runtime | 传播边界 |
| --- | --- |
| Server | 设置 [`DW_OBSERVABILITY_CONTEXT_ENABLED=true`](./polyglot/server-config-reference.md#native-server-3x) 后，Server 会在工作流启动、信号、更新和取消时接受调用方的 W3C `traceparent`，并在选择启用的工作流和活动轮询中传递它。Server 在 `GET /api/cluster/info` 的 Worker capability 中声明 `observability_context`。它不保留 `tracestate` 或 baggage；关闭身份验证时，它不声明该 capability。 |
| Go SDK | 通过 `otel` 模块（`v0.4.0`）的追踪拦截器提供可选的任务和尝试 span。客户端转发显式提供的 W3C trace parent（`tracecontext.WithTraceParent`），活动和工作流日志携带运行的 trace ID，实验性的 `worker.Config.StartWorkflowTrace` 钩子会将每次工作流领取的追踪上下文传给应用的 tracer。 |
| PHP、Python 和 Rust SDK | 可选的任务与尝试 span，以及作用域内日志关联。持久传播调用方上下文需要 Server 明确声明的精确 capability。缺失或格式无效时，使用独立的任务追踪。 |

trace、run、activity、attempt 和 request ID 保持独立。baggage 使用默认空的允许列表，link 不携带 baggage。provider 和 exporter 由应用管理。进程突然终止可能丢失遥测，replay 不保证恰好一次导出。请使用持久历史确认业务结果。

## Waterline 视图 {#waterline-views}

### 仪表板视图 {#dashboard-view}

![Waterline 仪表板](https://raw.githubusercontent.com/durable-workflow/waterline/refs/heads/main/docs/screenshots/dashboard.png)

仪表板展示运行总量、近期运行计数及整个 Worker 集群的指标，让你快速判断工作是在流动、停滞还是失败。

需要这些事实对应的发布和运维手册契约时，请阅读[操作运行边界](./operator-operating-envelope.md)：哪些诊断会阻止流量、哪些仅供提醒，队列健康事实如何分布在 Waterline 和 Worker 遥测之间，以及如何验证重建、导出和归档路径。

### 工作流视图 {#workflow-view}

![Waterline 工作流详情](https://raw.githubusercontent.com/durable-workflow/waterline/refs/heads/main/docs/screenshots/workflow-detail.png)

工作流详情视图显示单个运行实例的持久时间线：依次发生的活动、信号、定时器和子工作流，以及每项的输入、输出和时间信息。

## 卡住的运行 {#stuck-runs}

每个打开的运行都有一个说明其等待内容的 `liveness_state`，以及 `liveness_reason` 中的一句说明。两者都会出现在运行详情、列表行和历史导出中。

| 状态 | 含义 |
| --- | --- |
| `workflow_task_ready`, `activity_task_ready`, `timer_task_ready` | 任务已就绪，等待 worker。 |
| `workflow_task_leased`, `activity_task_leased`, `timer_task_leased` | 某个 worker 持有该任务。 |
| `workflow_task_claim_failed`, `activity_task_claim_failed`, `timer_task_claim_failed` | 某个 worker 尝试领取任务但被拒绝，例如未通过后端能力检查。 |
| `workflow_task_waiting_for_compatible_worker`, `activity_task_waiting_for_compatible_worker`, `timer_task_waiting_for_compatible_worker` | 没有已注册的 worker 与该运行兼容。 |
| `timer_scheduled` | 正在等待定时器。 |
| `waiting_for_signal`, `waiting_for_condition`, `waiting_for_child` | 正在等待信号、条件变化或子工作流。 |
| `activity_running_without_task` | 某个活动正在运行，但没有打开的任务。修复会等待，以免重复执行工作。 |
| `workflow_replay_blocked` | 工作流任务无法重放已记录的历史，例如在不兼容的代码变更之后。运行会保持打开，直到代码修复。 |
| `repair_needed` | 运行没有可信的继续方式，例如租约过期、派发失败或任务缺失之后。也包括 worker 反复失败的服务模式工作流任务。 |
| `closed` | 运行已关闭。 |

### 任务问题筛选 {#task-problem-filter}

工作流任务有问题的运行带有 `task_problem = true`。可按 `task_problem`（Waterline 中的 Task Problem）筛选运行列表。`task_problem_badge.code` 说明类型：

- `replay_blocked` (Task Failure): 工作流任务无法重放。
- `active` (Task Problem): 工作流任务的工作缺失、正在重试或当前无法投递。
- `history` (Task History): 该运行之前需要过工作流任务修复或重放恢复。

### 指标与健康检查 {#stuck-run-metrics}

嵌入式运维指标（Waterline 统计中的 `operator_metrics`）统计处于各问题状态的打开运行。已关闭的运行不计入。

| 字段 | 含义 |
| --- | --- |
| `operator_metrics.runs.replay_blocked` | 处于 `workflow_replay_blocked` 的打开运行。 |
| `operator_metrics.runs.oldest_replay_blocked_at`, `operator_metrics.runs.max_replay_blocked_age_ms` | 最旧的重放受阻运行的最后更新时间及其时长。 |
| `operator_metrics.runs.repair_needed`, `operator_metrics.runs.oldest_repair_needed_at`, `operator_metrics.runs.max_repair_needed_age_ms` | `repair_needed` 的相同信息。 |

建议性健康检查 `replay_blocked_runs`（类别 `correctness`）在有任何打开运行重放受阻时报告 `warning`。

原生 Server 从 3.6.0 起会报告 `replay_blocked` 和 `replay_blocked_runs` 检查。

从 Workflow 2.27 起，`operator_metrics.namespace_scope_refusals` 按命名空间和路径统计应用的命名空间允许列表在过去 15 分钟内拒绝的工作。`job` 统计被跳过的排队作业。`repair`、`timeout` 和 `schedule_tick` 统计在允许列表之外的命名空间中滞留超过两分钟的修复候选、已过期的截止时间和到期的调度。建议性健康检查 `namespace_scope_refusals` 在拒绝持续出现时发出警告，并在最后一次拒绝 15 分钟后清除。计数保存在默认缓存存储中，因此请使用共享存储（Redis、数据库或 Memcached），让提供健康检查的 Web 进程能看到 worker 的计数。

### Server 工作流任务失败 {#workflow-task-failure-metric}

Server 在 `GET /api/system/metrics` 的 `metrics.dw_workflow_task_consecutive_failures` 下报告失败的工作流任务：

- `max_consecutive_failures`: 命名空间中失败的工作流任务的最高尝试次数。第一次失败计为一次。
- `failed_task_count`: 失败的工作流任务数量。
- `by_workflow_type`: 最多 20 个工作流类型，按 `max_consecutive_failures` 从高到低排列，每个类型都有自己的 `max_consecutive_failures` 和 `failed_task_count`。其余部分由 `suppressed_workflow_type_count` 和 `suppressed_failed_task_count` 汇总。

当 `max_consecutive_failures` 持续上升时告警：说明某个工作流任务在 worker 上反复失败而无法完成。

### 修复 {#repair-stuck-runs}

- `workflow_replay_blocked`: 部署能够重放已记录历史的工作流代码（参见[版本控制](./features/versioning.md)），然后修复该运行。
- `repair_needed`: 修复该运行，或交给修复轮次处理（嵌入式为 `workflow:v2:repair-pass`，Server 为 `dw system:repair-pass`）。Server 也接受 `POST /api/workflows/{workflowId}/runs/{runId}/repair`。

修复的作用参见[故障与恢复](./failures-and-recovery.md)。

### 原生 Server 的运行诊断结果 {#native-run-debug-findings}

在 Waterline 中打开受影响的运行，在时间线上找到最近记录的事件。在 CLI 中选择该运行的命名空间，用 `dw debug workflow <workflow-id> --run-id <run-id> --output=json` 检查同一次运行。`execution.liveness_state` 表示正常等待的原因，`findings` 用于诊断派发或恢复问题。调试输出只包含有限数量的待处理任务。

先查看 `diagnostic_status`。`waiting` 时查看当前的等待原因和下一项计划事件，确认是否在等待信号或计时器。`pending_work` 时检查就绪或已租用的任务及其队列。`queue_backlog` 时检查积压时长和 Worker 健康状况。`needs_attention` 时先查看诊断结果和近期失败，再尝试修复。`running` 或 `terminal` 时可在时间线上查看最近进展或最终结果。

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
| `workflow_replay_blocked` | 工作流任务无法重放其历史。恢复兼容的代码，再修复所选运行。 |
| `no_compatible_worker` | 任务需要一个队列中的活跃 Worker 均未公布的兼容性标记。恢复公布该标记的 Worker。 |
| `no_update_capable_worker` | 一个就绪任务携带已接受的更新，但其队列上服务该运行类型的活跃 Worker 都无法接收它。`update_fleet_reason` 说明缺少什么：`update_capability_missing`（没有 Worker 公布 `workflow_updates`）、`protected_update_capability_missing`（没有 Worker 接受受保护的更新参数）或 `update_not_declared`（没有 Worker 声明该更新的名称）。启动一个注册了该更新处理器的 Worker。Server 3.71.0 及更高版本会报告它。 |
| `workflow_build_draining` | 工作流任务需要一个已停止派发的构建。需要处理任务时恢复该构建，并确认兼容的 Worker 正在轮询。 |
| `no_eligible_workflow_worker` | 没有活跃 Worker 支持工作流任务的构建和类型。启动匹配的 Worker，确认注册和轮询。 |
| `workflow_definition_routing_blocked` | 就绪任务没有符合条件的工作流定义路由。检查运行的路由要求和该队列的 Worker 公布的定义。 |

只有所有符合条件的 Worker 都提供近期的槽位报告时，才会出现这一诊断结果。报告缺失或过时表示容量未知。在 PHP Server 2.x 上，运行 `dw task-queue:describe <queue> --json`，查看 `throttled` 状态以及已达到上限的租约数或派发数。原生 Server 3.x 通过 Worker 并发数控制这些任务。[任务队列准入](./polyglot/task-queue-admission.md)

## Waterline 部署与访问 {#waterline-deployment-and-access}

### 内置于 Server {#built-in-waterline}

Server 3.52.1 及更高版本内置 Waterline。它默认关闭，在 Server 上用一个设置即可启用：

```dotenv
DW_WATERLINE_ENABLED=true
```

打开 `https://<server>/waterline/`，用 Server 令牌登录。设置 `DW_WATERLINE_PATH` 可在其他绝对路径下提供它，例如 `/ops/waterline`。每个已发布的 Server 镜像都包含该 UI；它使二进制文件增大约 283 KiB。

- **登录**：每个人粘贴一个 `viewer`、`operator` 或 `admin` 令牌，或具有其中某个角色的运行时凭据。Server 将其换成 `HttpOnly` 会话 Cookie，且从不存储该令牌。viewer（`DW_VIEWER_TOKEN`）可以读取所有页面并运行工作流查询；变更操作需要 operator 或 admin 角色。Worker 凭据和指标凭据无法登录。
- **会话**最长持续 `DW_WATERLINE_SESSION_TTL_SECONDS`（默认 8 小时），闲置达到 `DW_WATERLINE_SESSION_IDLE_SECONDS`（默认 30 分钟）后结束。会话存储在 Server 的数据库中，因此每个节点都接受它们。
- **源**：在独立的源上提供 Waterline，前面放置终止 TLS 并原样转发路径的代理。保持 `DW_WATERLINE_COOKIE_SECURE=true`，除非浏览器在开发机上通过纯 HTTP 访问它。
- **仅英文**：内置 UI 没有其他界面语言。
- **不依赖外部主机**：它不从 CDN 或任何其他主机加载内容，因此可在隔离网络中运行，也不发送遥测数据。

[Server 参考（英文）](https://github.com/durable-workflow/server/blob/main/docs/server-reference.md#operator-ui-waterline)涵盖完整行为，包括反向代理和会话 API。要从服务镜像迁移，请按照[迁移到 Server 内置的 Waterline](./waterline-migration.md)操作。

### 现有的嵌入式 Laravel 应用 {#embedded-laravel}

运行嵌入式工作流库的应用，会在其旁边安装已冻结的 Waterline Composer 软件包并运行其迁移。应用[迁移到服务模式](./laravel-adoption.md)后，请改用[内置于 Server 的 Waterline](#built-in-waterline)。完整安装和配置指南参见 [durable-workflow/waterline](https://github.com/durable-workflow/waterline)。

嵌入模式使用宿主应用的数据库连接、路由中间件、身份验证 gate 和工作流软件包。应将 Laravel 应用、队列 Worker、调度器、迁移和 Waterline 资源继续作为同一个部署边界运维。[Waterline 操作 API 参考](./waterline-operator-api.md#installation)包含当前 Composer 命令和资源发布步骤。

### 嵌入式操作权限 {#embedded-waterline-operator-permissions}

这些可选控制要求 **Waterline 2.13.0**。保留宿主的 `viewWaterline` 查看 gate：操作 gate 不授予查看权限。默认情况下，能查看嵌入式 Waterline 的用户也能执行操作；新设置需明确启用，未配置时保留现有行为。 请检查 `composer.lock`：此功能的最低版本不改变独立选择的安装组合，其命令仍可能固定不含这些控制的旧版包。

要阻止所有查看者进行操作写入，请在 `config/waterline.php` 中设置 `'read_only' => true`，或在重建配置缓存之前通过宿主配置映射 `WATERLINE_READ_ONLY=true`。查看、历史导出、查询和个人保存的视图/偏好仍使用原有授权。这不会停止宿主的工作流 worker，也不会改变直接使用 SDK/Server 的权限。

要按宿主用户区分权限，请在 service provider 中定义 Laravel gate，并映射所有需要限制的操作组。以下能力名称属于宿主应用自己的策略：

```php
use Illuminate\Support\Facades\Gate;

Gate::define('waterline-messages', fn ($user) => $user->can('support-workflows'));
Gate::define('waterline-operations', fn ($user) => $user->can('operate-workflows'));
```

将此配置合并到 `config/waterline.php`：

```php
'authorization' => [
    'gates' => [
        'messages' => 'waterline-messages',
        'repair' => 'waterline-operations',
        'cancel' => 'waterline-operations',
        'terminate' => 'waterline-operations',
        'archive' => 'waterline-operations',
        'schedules' => 'waterline-operations',
    ],
],
```

`messages` 包含 signal 和 update；`schedules` 包含暂停、恢复、触发、回填和删除。每个 gate 接收当前宿主用户，并可选择以 HTTP request 作为第二个参数。省略或 null 映射保留默认操作权限。已配置的 gate 必须存在并授权用户；无效设置会拒绝操作。Laravel 通常的访客规则和 `Gate::before` 仍适用，但全局只读优先于管理员覆盖。任何 gate 都不能绕过 namespace 或 runtime 的操作限制。

部署宿主解析后的配置，并用 `php artisan config:cache` 重建缓存；仅修改环境变量不会更新已缓存或字面量配置。安装经过验证的包，并按普通[安装步骤](./waterline-operator-api.md#installation)发布匹配的 assets。被拒绝的写入返回 HTTP 403，包含 `reason=waterline_action_forbidden` 或 `reason=waterline_read_only` 以及 `capability`。界面隐藏不可用的运行操作，并解释被禁用的操作/调度控件；后端也保护旧版和精确运行的变更 URL。

### Waterline 服务 {#waterline-service}

:::warning 已弃用

`durableworkflow/waterline` 服务镜像自 Server 3.52.1 起已弃用。它的安全修复持续到 2027-06-30，此后不再受支持。请改用[内置于 Server 的 Waterline](#built-in-waterline)，并按照[迁移指南](./waterline-migration.md)操作，其中列出了每个 `WATERLINE_*` 设置的对应关系。嵌入式 Composer 软件包未弃用。

:::

已发布镜像内含自己的 PHP 和 Laravel 运行时。容器宿主无需安装 PHP、Composer 或工作流软件包，Waterline 也从不连接独立 Server 的数据库。

以下示例将 Waterline 绑定到宿主回环地址的 `8080` 端口，将其自身 UI 状态持久化到命名卷，并连接一个 Server 命名空间：

```bash
export WATERLINE_SERVER_ENDPOINT=https://workflow.example.com
export WATERLINE_SERVER_TOKEN=replace-with-a-server-token

docker run --detach \
  --name waterline \
  --restart unless-stopped \
  --publish 127.0.0.1:8080:8080 \
  --volume waterline-data:/data \
  --env WATERLINE_SERVER_ENDPOINT \
  --env WATERLINE_SERVER_TOKEN \
  --env WATERLINE_NAMESPACE=orders \
  --env WATERLINE_ACCESS_MODE=read_only \
  --env WATERLINE_ALLOW_UNAUTHENTICATED=true \
  --env APP_URL=https://waterline.example.com \
  durableworkflow/waterline:%%artifact.waterlineVersion%%
```

请使用 2.16.0 或更高版本的镜像。2.14.0 镜像，以及发布到 Docker Hub 但从未公告的 2.15.0 镜像，都包含受 CVE-2026-118514 和 CVE-2026-118516 影响的 Symfony 7.4.21。嵌入式 Waterline 使用你的应用自己的 Symfony 包，请在应用中更新它们。

通过 `APP_URL` 所表示的 URL 打开 `/waterline`。镜像监听容器内的 `8080` 端口；仅在有意修改内部端口时设置 `PORT`。`WATERLINE_PATH` 用于修改默认的 `waterline` URL 前缀。仓库还发布了采用相同连接边界的 [Docker Compose 服务定义](https://github.com/durable-workflow/waterline/blob/main/deploy/docker-compose.service.yml)。

服务模式有两个独立的身份验证层：

1. `WATERLINE_SERVER_TOKEN` 是 Waterline 通过 PHP SDK 调用 `WATERLINE_SERVER_ENDPOINT` 时使用的 bearer 凭据。观察工作流、Worker、队列和计划任务需要 Server operator 角色；Server 健康和操作指标可能需要 admin 角色。
2. 浏览器和 Waterline API 访问是部署的入口边界。独立镜像没有宿主 Laravel 用户目录。因此，`WATERLINE_ALLOW_UNAUTHENTICATED=true` 只能用于带身份验证的反向代理之后，或上述回环绑定之类的私有接口上。在外围身份验证边界到位之前，保持为 `false`。

将 `WATERLINE_NAMESPACE` 设置为操作人员要检查的命名空间。Waterline 在每个 SDK 请求中发送它。默认的 `WATERLINE_ACCESS_MODE=read_only` 会阻止 Waterline 中的变更操作；只有 Server 令牌被授权执行所需命令时才使用 `operator`。

`/data` 卷保存 Waterline 自有的已保存视图、显示偏好和 Laravel 运行时状态。默认配置下，它包含位于 `/data/waterline.sqlite` 的文件型 SQLite 数据库，绝不包含 Server 的工作流历史。如果 Waterline 自身状态必须存入 MySQL 或 PostgreSQL，使用 `DATABASE_URL` 或常规 `DB_*` 设置。

#### 健康与指标 {#health-and-metrics}

不同问题使用不同探针：

| 接口 | 能证明什么 |
| --- | --- |
| `GET /up` | Waterline HTTP 进程已启动并能响应请求。镜像的 Docker 健康检查使用此路由。 |
| `GET /waterline/api/v2/health` | Waterline 能通过 PHP SDK 组合命名空间级 Server 健康、Worker 注册和任务队列证据。 |
| `GET /waterline/api/stats` | Waterline 使用的仪表板总量和基于 Server 的操作摘要。 |
| Server 上的 `GET /api/system/health` 和 `GET /api/system/operator-metrics` | 独立于 Waterline 的 Server 原生健康与操作契约。 |

应将 `/waterline/api/stats` 视为操作 JSON，而非 Prometheus 抓取端点。Worker SDK 指标、日志、追踪和自定义应用遥测仍来自 Worker 进程。如果 `/up` 健康而 Waterline 健康或 stats 响应不可用，应排查 Server 连接、授权、命名空间或 SDK 能力边界，而不是认定 Waterline 进程失败。

#### 工作流可见性与操作 {#workflow-visibility-and-operator-actions}

服务模式下，列表视图、所选运行详情、历史导出、计划任务、Worker 状态、任务队列证据、信号、更新、查询、修复、取消、终止和归档都通过 PHP SDK 从配置的独立 Server 投影而来。Waterline 路由结构仍以 [Waterline 操作 API 参考](./waterline-operator-api.md)为准；底层 Server 契约仍以 [Server API 参考](./polyglot/server-api-reference.md)为准。

Waterline 只显示配置的命名空间和所连接 Server 拥有的运行实例。嵌入运行实例仍通过对应的嵌入式 Waterline 部署查看，Server 管理的运行实例则通过服务部署或 Server 原生接口查看。切换 Waterline 后端不会迁移或合并运行实例。

#### 故障排查边界 {#troubleshooting-boundaries}

| 症状 | 应检查的边界 |
| --- | --- |
| 容器尚未提供 `/up` 就退出 | 检查必需的 `WATERLINE_SERVER_ENDPOINT`、`/data` 可写性、`PORT` 有效性、数据库设置和有限范围的启动迁移日志。 |
| 基于 Server 的视图返回 `401` 或 `403` | 检查 `WATERLINE_SERVER_TOKEN` 及其 Server 角色。Waterline 入口拒绝是独立的代理或 `WATERLINE_ALLOW_UNAUTHENTICATED` 问题。 |
| 变更路由返回 `waterline_read_only` | 保持部署只读，或明确设置 `WATERLINE_ACCESS_MODE=operator`；Server 令牌仍必须授权该命令。 |
| 预期的工作流未出现 | 确认 `WATERLINE_NAMESPACE`、Server 端点，以及哪个运行时接受了工作流启动。Waterline 不会搜索其他命名空间或嵌入式运行时。 |
| `/up` 通过，但健康、stats 或视图报告能力不可用 | 先通过 Server API 或 CLI 直接验证端点，再检查令牌角色，以及已发布 Waterline/PHP SDK 组合是否提供所需方法。 |
| 服务目录路由报告 `backend_capability_unavailable` | 服务模式不镜像 Waterline 的嵌入式跨命名空间服务目录。请通过所连接 Server 的原生服务端点和 API 使用此能力。 |
| Waterline 中缺少自定义指标 | 检查 Worker 的指标导出器。Waterline 报告持久操作事实，不报告任意进程指标。 |

### 环境横幅 {#waterline-environment-banner}

使用 Waterline 环境横幅区分生产环境与非生产环境的标签页。内置于 Server 的 Waterline 读取 `DW_WATERLINE_ENV_NAME` 和 `DW_WATERLINE_ENV_COLOR`，颜色取名称：`blue`、`green`、`orange`、`purple`、`red`、`yellow` 或 `neutral`。[迁移指南](./waterline-migration.md#environment-badge-colors)将下方的十六进制值转换为这些名称。

以下变量适用于嵌入式 Laravel 和独立服务镜像：

```dotenv
WATERLINE_ENV_NAME=production
WATERLINE_ENV_COLOR="#dc3545"
```

`WATERLINE_ENV_COLOR` 从兼容 CSP 的固定调色板中选择颜色：

| 接受的值 | 横幅颜色 |
| --- | --- |
| `#0d6efd` 或 `#2563eb` | 蓝色 |
| `#198754` 或 `#28a745` | 绿色 |
| `#6f42c1` 或 `#7746ec` | 紫色 |
| `#dc3545` | 红色 |
| `#fd7e14` | 橙色 |
| `#ffc107` | 黄色 |

其他值显示为中性灰色，包括 `#ff0000` 这样有效的十六进制颜色。请使用表中列出的值来获得预期颜色。

在嵌入式 Laravel 中，以 `config/waterline.php` 最终解析的 `env_name` 和 `env_color` 为准。已发布配置可以覆盖环境变量提供的值。修改基于环境的配置后，通过应用正常部署流程重建配置缓存：

```bash
php artisan config:cache
```

横幅与 `.env` 不一致时，检查 Waterline 最终解析的配置；重建前仍会使用缓存值。在独立服务模式中，更新 Waterline 部署环境并重新创建或重新部署其容器，使新值生效。这些是 Waterline 显示设置，应配置在上文的 Waterline 服务中。

## 列表与详情 API {#list-and-detail-api}

Waterline 列表视图（`/waterline/api/flows/{bucket}`）和所选运行详情端点（`/waterline/api/flows/{id}`）返回类型化 JSON 契约，可直接供自己的仪表板或脚本使用。[Waterline 操作 API 参考](./waterline-operator-api.md)说明端点列表、所选运行字段族、历史导出、可操作性、计划任务、已保存视图、偏好和操作契约。

### 可操作性契约 {#actionability-contract}

Waterline 以带版本的可操作性契约标注列表行、所选运行详情响应和历史导出。使用方应将 `actionability_contract.schema = waterline.actionability` 和 `actionability_contract.version = 1` 视为以下字段的契约标识。

运行级 `actionability` 回答所选运行实例能否修复：

| 字段 | 含义 |
| --- | --- |
| `repair_state` | `repairable`、`blocked`、`not_needed` 或 `unknown` 之一。 |
| `repairable` | `repair_state = repairable` 的布尔简写。 |
| `blocked_reason` | `repair_state = blocked` 时的稳定原因码。 |
| `status_bucket` | 决定运行级判断的 Waterline 状态分组。 |
| `closed_reason` | 运行实例关闭时的持久关闭原因。 |
| `task_problem` | Waterline 是否在运行实例上发现任务级问题。 |
| `diagnostic_only_evidence` | 至少一条子证据行提供信息但不能作为恢复来源时为 true。 |

`activities`、`waits`、`timers`、`exceptions`、`logs` 以及时间线/导出条目中的证据行，也可以包含自己的 `actionability` 块：

| 字段 | 含义 |
| --- | --- |
| `state` | 行是有效修复来源时为 `actionable`，否则为 `diagnostic_only`。 |
| `repair_source` | 仅在行具有可修复的权威来源时为 true。 |
| `diagnostic_only` | 该行不得用作恢复来源时为 true。 |
| `history_authority` | 来源权威，例如 `typed_history`、`mutable_open_fallback`、`failure_row_fallback` 或 `unsupported_terminal_without_history`。 |
| `history_unsupported_reason` | 不受支持的回退历史的稳定原因码。 |

自动化应根据 `actionability.repair_state`、`actionability.repairable` 和行级 `actionability.repair_source` 控制是否提供修复、恢复和重放操作。即使包含有用的失败或回退元数据，`diagnostic_only = true` 的行也绝不是持久恢复来源。`history_authority = unsupported_terminal_without_history` 的行仅是诊断证据；它们解释运行实例为何被阻止，却不能证明存在足够的类型化历史来安全重建进度。

## 通过 Waterline 执行控制平面操作 {#control-plane-actions-from-waterline}

操作人员可直接在详情视图中取消、终止、修复和归档工作流。每项操作都映射到针对相同运行 ID 的 `POST`，返回 `200` 和结果状态，或在操作对当前运行状态无效时返回 `409`。

内置于 Server 的 Waterline 使用已登录的会话将每条命令发送到 Server。会话的角色决定它提供哪些命令，Server 会检查每个请求。

在服务镜像中，Waterline 通过 PHP SDK 转发受支持命令。变更操作既需要 `WATERLINE_ACCESS_MODE=operator`，也需要被授权执行该命令的 Server 凭据。未部署 Waterline 时，操作人员始终可以直接使用 Server API 或 CLI。

## 相关指南 {#related-guides}

- [迁移到 Server 内置的 Waterline](./waterline-migration.md)取代已弃用的服务镜像。
- [执行保证与幂等性](./constraints/execution-guarantees.md)解释形成操作证据的重放、重试、租约过期和持久结果契约。
- [操作运行边界](./operator-operating-envelope.md)将健康、队列状态、重建、导出、归档和拓扑预期统一为操作契约。
- [失败与恢复](./failures-and-recovery.md)解释仪表板事实背后的重试耗尽、不可重试失败、超时和修复行为。
- [AI 辅助开发](./ai-assisted-development.md)列明智能体在诊断工作流状态时应使用的 Server、Waterline、CLI 和 LLM 可读契约。
