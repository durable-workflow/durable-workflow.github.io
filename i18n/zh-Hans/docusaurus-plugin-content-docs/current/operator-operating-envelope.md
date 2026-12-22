---
sidebar_position: 14
title: 运维适用边界
description: Durable Workflow 健康、队列状态、重建、导出、归档及部署拓扑的运维契约。
tags:
  - operations
  - observability
  - Waterline
keywords:
  - 运维适用边界
  - 工作流 v2 健康
  - 重建投影
  - 历史导出
  - 归档验证
  - 队列健康
  - 高可用性
---

# 运维适用边界 {#operator-operating-envelope}

本指南定义 Durable Workflow 面向运维的契约，用于判断哪些诊断阻断发布、哪些只是建议，哪些队列事实属于 Waterline 或 Worker 遥测，如何验证重建与导出，以及哪些部署形态属于文档中的运维范围。

此处的部署和恢复流程适用于自托管 Server 和现有的嵌入式 Laravel 应用。嵌入式库已冻结：要将应用迁移到 Server，请按照[将 Laravel 应用迁移到服务模式](/docs/laravel-adoption/)操作。

## 权威信息接口 {#source-of-truth-surfaces}

结合使用以下接口：

| 接口 | 用途 | 契约类别 |
| --- | --- | --- |
| `php artisan workflow:v2:doctor --strict` | v2 流量或升级前的后端能力门控 | 阻断 |
| `GET /waterline/api/v2/health` | 当前引擎源就绪及阻断/建议 v2 健康检查 | `status = error` 时阻断，`status = warning` 时建议 |
| `GET /waterline/api/stats` | 持久化集群总量、积压、修复循环、投影偏移与 Worker 兼容性 | 建议与基准 |
| `php artisan workflow:v2:rebuild-projections ...` | 预览与修复投影偏移 | 维护 |
| `php artisan workflow:v2:backfill-command-contracts ...` | 预览与回填旧命令契约快照 | 维护 |
| `php artisan workflow:v2:history-export ...` 与 Waterline 导出路由 | 重放、归档交接与事故产物 | 验证 |
| Waterline 归档操作与控制平面 `archive()` | 已关闭运行的生命周期转换 | 生命周期 |
| Worker SDK 指标、追踪及日志 | 调度到开始延迟、轮询成功、sticky 缓存与自定义遥测 | 运行时遥测 |

持久化状态的运维契约属于拥有该运行的运行时。Waterline 从嵌入式包或通过 PHP SDK 连接的独立 Server 投影该契约。Worker 内部延迟与进程行为仍以 Worker 遥测为准。

### 部署形态与接口对应 {#surface-mapping-by-deployment-shape}

上表 Waterline 路由适用于两种部署形态。嵌入式在进程内读取 Laravel 宿主持久化状态；服务模式运行已发布 Waterline 镜像，通过 PHP SDK 读取独立 Server 的一个命名空间。无论是否部署 Waterline，均可直接使用认证后的 Server API 与 `dw` CLI：

| 运维问题 | Waterline（嵌入式或服务模式） | 独立 Server 原生接口 |
| --- | --- | --- |
| 引擎源就绪及阻断/建议健康 | `GET /waterline/api/v2/health` | `GET /api/system/health`（管理员认证、控制平面 v2）；`dw server:health` 检查存活，`dw server:info` 查看拓扑、协议和发布安全。 |
| 持久化集群总量、积压、修复、兼容性和投影偏移 | `GET /waterline/api/stats` | `GET /api/system/operator-metrics` 与 `dw system:operator-metrics` |
| 选定运行详情及历史导出 | `GET /waterline/api/instances/...` 与 `/waterline/api/.../history-export` | `GET /api/workflows/{workflowId}`、`/runs/{runId}`、`/runs/{runId}/history/export`（见 [Server API](./polyglot/server-api-reference.md)） |
| 运维命令（取消、终止、修复、归档、信号/更新/查询） | `POST /waterline/api/instances/.../{cancel\|terminate\|repair\|archive}` 和信号/更新/查询路由 | `POST /api/workflows/{workflowId}/{cancel\|terminate\|repair\|archive}` 与 `POST /api/system/repair/pass` |

下述字段组与契约名称不随读取接口变化。Waterline 部署限定于配置的运行时与命名空间，不合并嵌入式和 Server 管理的运行。

## 支持的拓扑 {#supported-topologies}

Durable Workflow 支持以下运维形态。第一列名称与 `/api/cluster/info` 和 [Server 角色拓扑](./polyglot/server-role-topology.md)清单中的 `topology.current_shape` 一致，使此运维契约对齐自动化读取的发现契约。

| 运维形态（`topology.current_shape`） | 支持的运维契约 | 主要故障域 | 恢复与故障转移预期 |
| --- | --- | --- | --- |
| `embedded`，单节点 | Waterline、控制、健康、重建、导出和归档在一个应用、一份 DB 和一个缓存中运行。 | 同主机 Laravel 进程、DB、缓存。 | 主机/DB 丢失视为全面中断。先恢复持久状态，再启动应用并验证注册后恢复流量。 |
| `embedded`，同区域小集群 | 共享一个 DB 和用于唤醒的缓存，节点工作流兼容性/配置一致；活动节点位于同一机房或区域，限制队列/定时器唤醒延迟。 | 共享 DB、缓存/唤醒协调、负载均衡及单例调度/维护。 | 单应用丢失只降容量；DB 丢失阻断流量；仅 Redis 丢失降级加速并警告，DB 轮询保持正确性。调度切换与升级为显式流程，非自动 HA 承诺。 |

在实际拓扑运行手册中公布恢复顺序、备份频率、预期故障转移延迟及区域固定行为。产品契约说明要测量的事实，部署契约记录可接受的恢复时序、手动步骤与故障域。

### 各形态故障域清单 {#failure-domain-checklist-by-supported-shape}

以上表为概要，并按照更明确的丢失模型编写运行手册：

- **嵌入式 Laravel，单节点**：一个应用进程拥有控制、匹配、投影、调度及执行。进程丢失后，持久化命令、工作流进度、调度触发和运维读取全面中断，直到应用连接完好的持久存储并恢复就绪。
- **嵌入式 Laravel，同区域小集群**：丢失普通应用节点只减少部分 HTTP 与 Worker 容量，其余节点继续从共享持久库领取。共享数据库、共享缓存唤醒路径以及当前单例调度/维护拥有者是主要正确性边界。

部署依赖不同假设时，应以单独验证契约和运行手册处理，而不是假定自助指南仍可原样适用。

### 各拓扑的公开恢复资料 {#published-recovery-packet-by-topology}

上述拓扑只有在部署运行手册同时公开匹配恢复资料时，才具备生产就绪条件：

| 拓扑 | 运维应公开的事实 |
| --- | --- |
| `embedded`，单节点 | DB 备份计划、缓存保留预期、恢复使用的准确应用改订及环境/配置、最大可接受恢复滞后和最近成功演练证据。 |
| `embedded`，同区域小集群 | 单节点资料全部内容，以及当前调度/维护拥有者、普通节点丢失与共享 DB/缓存丢失的不同影响、恢复队列唤醒协调的切换步骤。 |
| `standalone_server` 发行版 | DB/Redis 备份频率、固定镜像/摘要、认证材料位置、`server_http_node`/`worker_node`/`scheduler_node` 切换预期、最近 `/api/ready` 与 `/api/cluster/info` 恢复验证和 Worker 重新注册证据。 |

资料缺失、过期或未经验证时，无论当前运行多少节点，都应按开发级拓扑处理。

## 阻断与建议诊断 {#blocking-and-advisory-diagnostics}

Durable Workflow 区分阻断诊断与建议诊断。

| 严重性 | 含义 | 典型操作 |
| --- | --- | --- |
| 阻断 | 当前配置或就绪状态无法安全承载 v2 流量 | 停止发布，修复前提，重新验证 |
| 建议 | 接口可读，但部分派生事实需重建、回填或人工审查 | 适当时保持服务，再修复明确接口 |
| 健康 | 此接口未发现当前问题 | 继续正常运行 |

对已提供接口应用以下规则：

- `workflow:v2:doctor --strict` 在后端能力问题为 `error` 时阻断，例如 queue 模式使用不支持驱动，或缓存不支持锁。poll 模式下信息性队列诊断仍属建议。
- `GET /waterline/api/v2/health` 返回：
  - `status = ok`：v2 运维接口就绪，当前检查一致。
  - `status = warning`：接口可读取，但部分事实需重建、回填或修复后才可完全信任。
  - `status = error` 与 HTTP `503`：引擎源桥未就绪，或阻断能力问题使 v2 接口不可用。
- `GET /waterline/api/stats` 发布持久化运维事实。其 JSON 应用于仪表盘和脚本诊断，不是指标采集端点。

## 正确性与加速检查 {#correctness-vs-acceleration-checks}

每项 v2 健康检查的 `category` 为 `correctness` 或 `acceleration`，快照按类别汇总，使运维无需重新聚合检查列表即可回答两个不同问题。

- **正确性检查**：反映持久化就绪任务发现、投影新鲜度、命令契约回填、历史保留、Worker 兼容性和后端能力是否完好。`status = error` 表示安全领取或可信运维状态有风险，解除前应停止发布。
- **加速检查**：反映可选唤醒信号传播是否跟上。持久化轮询是正确性路径，因此 `status = warning` 表示跨节点唤醒可能变慢，但任务不会被搁置。

`checks` 的每项包含 `category`，快照还提供 `categories` 汇总，便于仪表盘同时概括两类状态：

```json
{
  "status": "warning",
  "categories": {
    "correctness": {"status": "ok", "check_count": 8},
    "acceleration": {"status": "warning", "check_count": 1}
  }
}
```

`acceleration` 降级只按加速问题处理：检查缓存或唤醒后端，但不阻断仅依赖持久化就绪发现的流量。`correctness` 降级才是阻断信号。规范加速项 `long_poll_wake_acceleration` 最高为 `warning`，其他检查均属正确性。

## 队列健康语义 {#queue-health-semantics}

队列健康分为持久化队列状态和 Worker/运行时遥测。

### 持久化队列事实 {#durable-queue-facts}

使用 Waterline 仪表盘统计与队列视图查看持久化任务状态：

| 事实 | 含义 |
| --- | --- |
| `operator_metrics.backlog.runnable_tasks` | 当前可领取的持久化任务。 |
| `operator_metrics.backlog.delayed_tasks` | 已存在但仍等待 `available_at` 的持久化任务。 |
| `operator_metrics.backlog.leased_tasks` | 当前由 Worker 领取的持久化任务。 |
| `operator_metrics.backlog.tasks_added_last_minute` | 最近 60 秒创建的不同持久化任务行，表示队列流入，而非传输尝试次数。 |
| `operator_metrics.backlog.tasks_dispatched_last_minute` | 最近成功 `last_dispatched_at` 位于过去 60 秒的不同任务行，与 `tasks_added_last_minute` 比较以判断流入是否超过分派。 |
| `operator_metrics.starts.pending_runs`, `operator_metrics.starts.pending_commands`, `operator_metrics.starts.ready_tasks`, `operator_metrics.starts.oldest_pending_start_at`, `operator_metrics.starts.max_pending_ms` | 持久化工作流启动积压，区分已接受但尚未转成活动工作流任务的启动与普通 Worker 队列延迟。 |
| `operator_metrics.tasks.oldest_ready_due_at`, `operator_metrics.tasks.max_ready_due_age_ms` | 当前最老可执行任务及等待分派年龄，是“最老就绪任务”的机器可读延迟对。 |
| `operator_metrics.tasks.dispatch_overdue`, `operator_metrics.tasks.oldest_dispatch_overdue_since`, `operator_metrics.tasks.max_dispatch_overdue_age_ms` | 尚无成功分派唤醒的就绪任务及最老年龄，识别通知加速退化，避免与普通队列增长混淆。 |
| `operator_metrics.backlog.unhealthy_tasks` | 分派失败、领取失败、分派逾期或租约过期的持久化任务。 |
| `operator_metrics.backlog.repair_needed_runs` | 当前没有可信持久化恢复路径的开放运行。 |
| `operator_metrics.tasks.oldest_lease_expired_at`, `operator_metrics.tasks.max_lease_expired_age_ms` | 最老过期租约及年龄，作为租约卡住和重复风险的主要年龄指标。 |
| `operator_metrics.backlog.oldest_compatibility_blocked_started_at`, `operator_metrics.backlog.max_compatibility_blocked_age_ms` | 最老兼容性路由阻塞及年龄，用于工作仍保留但没有合格兼容 Worker 的情况。 |
| 活动与过期轮询者 | 已注册 Worker 是否仍为队列发送心跳。 |
| 当前租约 | 哪些工作流/活动任务已租出，以及租约是否过期。 |

这些事实仅描述持久化工作流任务与活动任务流量。

需要队列级而非集群总量时，使用 Server 队列可见性路由查看积压年龄、轮询者、当前租约、准入预算、`stats.tasks_added_last_minute` 和 `stats.tasks_dispatched_last_minute`。比较流入和分派，识别积压或缺少可用 Worker 的队列；整体比较使用上述 `operator_metrics.backlog.*`。

Waterline 的 `GET /waterline/api/v2/health` 在 `queue_visibility.*` 下发布配置命名空间的同一队列详情。以下字段组构成带类型的队列健康契约：

| 字段组 | 含义 |
| --- | --- |
| `queue_visibility.available`, `queue_visibility.reason` | Waterline 是否能为配置命名空间产生队列信息，不能时说明原因。 |
| `queue_visibility.task_queues[].stats.approximate_backlog_count`, `queue_visibility.task_queues[].stats.approximate_backlog_age` | 队列本地积压数量与最老持久化积压年龄。 |
| `queue_visibility.task_queues[].stats.tasks_added_last_minute`, `queue_visibility.task_queues[].stats.tasks_dispatched_last_minute` | 过去 60 秒每队列持久化流入与分派，识别被健康集群总量掩盖的热点队列。 |
| `queue_visibility.task_queues[].stats.pollers.active_count`, `queue_visibility.task_queues[].stats.pollers.stale_count`, `queue_visibility.task_queues[].stats.pollers.stale_after_seconds` | 队列健康/过期轮询者数量及快照使用的心跳过期阈值。 |
| `queue_visibility.task_queues[].stats.workflow_tasks.*`, `queue_visibility.task_queues[].stats.activity_tasks.*` | 按工作流/活动任务区分的队列就绪、已租和过期租约计数。 |
| `queue_visibility.task_queues[].repair.candidates`, `dispatch_failed`, `expired_leases`, `dispatch_overdue` | 队列修复压力：需修复、分派失败、持有过期租约或等待重新分派逾期的任务。 |
| `queue_visibility.task_queues[].repair.oldest_dispatch_failed_at`, `max_dispatch_failed_age_ms`, `oldest_lease_expired_at`, `max_lease_expired_age_ms`, `oldest_dispatch_overdue_since`, `max_dispatch_overdue_age_ms` | 队列最老分派失败、租约过期及分派逾期的年龄信号。 |

同一健康响应中的 `coordination_alerts[]` 汇总队列事实和健康检查。可作为直接通知运维的警告/错误摘要，再进入匹配的 `queue_visibility` 或 `checks` 查看证据。

队列准入状态是该队列槽位与轮询者的一等信号。`saturated` 表示在线 Worker 的全部注册槽位已租出；`throttled` 表示 Server 租约/分派上限有意限制新工作；`no_slots` 表示已注册但该任务类型容量为零；`no_active_workers` 表示没有健康轮询者；`unavailable` 表示配置的锁准入保护当前无法证明安全。

新启动看似卡住但稳态队列延迟正常时，使用 `operator_metrics.starts.*`，区分控制平面启动准入/首任务创建欠账与下游 Worker 领取。

### 轮询压力与准入预算 {#poller-pressure-and-admission-budgets}

队列流转降级时，使用任务队列详情或 `dw task-queue:describe`，区分 Worker 容量不足、Server 有意节流或完全没有在线轮询者：

| 队列状态 | 含义 | 处理方式 |
| --- | --- | --- |
| `accepting` | Worker 仍有空槽位，Server 上限未满。 | 健康基线。 |
| `saturated` | 所有已注册 Worker 槽位均已租出。 | Worker 容量压力。 |
| `no_slots` | 活动 Worker 已注册，但没有通告该任务类型槽位。 | 阻断该队列。 |
| `no_active_workers` | 队列当前没有健康轮询者。 | 阻断该队列。 |

结合这些状态和流量事实判断：

- `tasks_added_last_minute > tasks_dispatched_last_minute` 且 `saturated`，表示持久化流入超过 Worker 容量。
- 最老就绪年龄增加且 `no_active_workers` 或轮询者过期，表示队列已失去健康领取者，应视为该范围路由中断。

### Worker 与 SDK 遥测 {#worker-and-sdk-telemetry}

以下内容使用 Worker 指标、追踪与日志：

- 工作流和活动的 `schedule_to_start`（仅适用于已验证的 Server/SDK 组合） 延迟
- 轮询成功率及同步/急切分派行为
- Sticky 缓存大小与驱逐
- Worker CPU、内存、线程和事件循环压力
- 活动或 Worker 代码发出的自定义应用指标

共享记录器名称为 `durable_workflow_worker_task_schedule_to_start_seconds`，是以秒为单位的直方图，标签仅有 `task_kind` 和 `task_queue`。[第 2 版契约](https://github.com/durable-workflow/.github/blob/23f9bc3c3798cb6aab6ccf5f9cd210854b820c65/sdk-metrics/README.md#schedule-to-start-observations)要求布尔值 `server_capabilities.claimed_task_ready_age: true` 和有效整数 `task.ready_age_ms`。在实际分派工作流或活动时，SDK 记录 Server 计算的从可执行时刻到租约提交的时长，不含投递、处理、计划等待和重试退避。不要相减 Worker 与 Server 的时钟。缺少能力、数值或已知就绪起点时不产生样本，而不是记录零。有效的零仍会记录。

Python 的[源码钩子](https://github.com/durable-workflow/sdk-python/pull/264)已合并但尚未发布。Server 发布以及安装包与导出验证仍在 [Python #188](https://github.com/durable-workflow/sdk-python/issues/188) 中等待完成。现有请求、轮询和处理指标不提供该直方图。在确切组合通过验证前，可使用可用的 `operator_metrics.tasks.oldest_ready_due_at` 和 `operator_metrics.tasks.max_ready_due_age_ms` 告警。这些聚合积压信号不测量每个任务的延迟，也不替代其分布。

同步查询、实时调试及其他非持久化控制平面调用应在仪表盘中单独标记，不计入持久化任务积压，也不改变 Waterline 修复计数器。

## Worker 兼容性与发布健康 {#worker-compatibility-and-rollout-health}

`operator_metrics.workers` 发布决定活动 Worker 集群能否安全处理所需契约的兼容性事实：

| 事实 | 含义 |
| --- | --- |
| `operator_metrics.workers.required_compatibility` | Worker 可领取命名空间工作前必须通告的兼容性标记。 |
| `operator_metrics.workers.active_workers` | 通过兼容性心跳观察到的不同活动 Worker 数。 |
| `operator_metrics.workers.active_worker_scopes` | 这些 Worker 覆盖的 `(connection, queue)` 范围数量。 |
| `operator_metrics.workers.active_workers_supporting_required` | 通告兼容性覆盖所需标记的 Worker。 |
| `operator_metrics.workers.fleet` | 按范围列出活动 Worker，包含 `worker_id`、`connection`、`queue`、`supported`、`supports_required`、心跳 `source`（`database`/`cache`）和 `recorded_at`。 |

使用汇总数量发现部分 Worker 无法安全领取工作的发布状态，再进入 `fleet` 定位缺失覆盖的 `(connection, queue)`。Waterline 兼容性面板显示相同列表，无需手动查询指标接口。

命名空间 `active_workers_supporting_required` 为零时，Waterline 在受影响运行显示 `no_compatible_worker_for_task`。相同条件下，`worker_compatibility` 健康检查在 `correctness` 下为 `warning`，使正确性汇总也变为 `warning`，让兼容性缺口一目了然。

构建 ID 发布期间与这些事实协调的排空/恢复流程见[使用构建 ID 发布 Worker](./polyglot/worker-build-id-rollout.md)，固定契约见 [Worker 兼容性与路由](./polyglot/worker-compatibility-routing.md)。

## 告警语义 {#alert-semantics}

告警阈值依部署而定。公开队列年龄、修复延迟、Worker 覆盖和恢复时间的数值基线，当下列契约违反持续超过一次正常修复或 watchdog 窗口时告警。

| 告警类别 | 来源 | 处理方式 | 升级条件 | 运维响应 |
| --- | --- | --- | --- | --- |
| 就绪阻断 | `workflow:v2:doctor --strict`、`GET /waterline/api/v2/health` | 阻断 | `doctor --strict` 错误或健康返回 `status = error` / HTTP `503` | 停止发布/切换，修复前提，再检查就绪和兼容性。 |
| 兼容 Worker 覆盖 | `operator_metrics.workers.*`、`worker_compatibility`、`no_compatible_worker_for_task` | 阻断 | 命名空间或所需范围 `active_workers_supporting_required = 0` | 排空不兼容 Worker，注册兼容 Worker，信任新领取前确认 `correctness` 恢复。 |
| 持久队列延迟 | Waterline 队列、`operator_metrics.backlog.*`、Worker `schedule_to_start`（仅适用于已验证的 Server/SDK 组合） | 持续则阻断，短暂则建议 | 兼容 Worker 可用时，最老就绪年龄或开始等待持续高于公开基线 | 增加 Worker 容量，检查准入限制及调度/匹配进展。 |
| 轮询压力与准入饱和 | 队列详情、`dw task-queue:describe`、`status`、过期轮询者及添加/分派率 | `no_active_workers`、`no_slots`、`unavailable` 阻断；有意 `throttled` 为建议 | 持续饱和且最老年龄与速率缺口增长，或计划维护外进入阻断状态 | 增加槽位、恢复轮询群；盲目扩容前确认 Server 上限和锁依赖按预期工作。 |
| 启动积压 | `operator_metrics.starts.*`、控制平面启动遥测及首任务 `schedule_to_start`（仅适用于已验证的 Server/SDK 组合） | 持续则阻断，短暂则建议 | 兼容 Worker 与容量可用时，`pending_commands`、`ready_tasks` 或 `max_pending_ms` 持续超基线 | 端到端确认启动命令转为持久任务，匹配/分派及时创建首任务；扩容前区分启动欠账和普通延迟。 |
| 投影偏移与修复欠账 | `run_summary_projection` / `selected_run_projections`、`operator_metrics.repair.*` | 建议 | 超过计划重建窗口仍警告，或最大候选年龄持续增加 | 预览并执行修复，确认警告解除、过期年龄回归基线。 |
| 重试或失败风暴 | `operator_metrics.backlog.unhealthy_tasks`、运行诊断和 Worker 错误 | 建议；阻止持久进展时升级阻断 | 分派/领取失败、过期租约或重试耗尽持续高于基线 | 调查失败任务类别，对比 Worker 与持久错误，决定排空流量或隔离队列。 |
| 唤醒加速降级 | `long_poll_wake_acceleration` 与 `acceleration` 汇总 | 建议 | 缓存/通知维护窗口后仍持续警告 | 检查缓存或唤醒传播；除非 `correctness` 也降级，不视为正确性故障。 |

目的是对持久化契约风险呼叫，而非每个瞬态信号。只有威胁实际拓扑运维契约时，队列和 Worker 告警才应升级为阻断。

## 重建、修复与恢复要求 {#rebuild-repair-and-restore-expectations}

运维接口报告偏移时，按此顺序检查：

1. 检查 `GET /waterline/api/v2/health`。
   - `run_summary_projection` 与 `selected_run_projections` 警告表示仍可读取，但部分列表/详情需重建。
   - `command_contract_snapshots` 警告表示旧运行需回填 WorkflowStarted 契约，之后才能信任声明的信号、更新和查询表单。
   - `durable_resume_paths` 警告表示开放运行需修复，之后才能依赖投影的下一恢复来源。
2. 预览投影操作：

   ```bash
   php artisan workflow:v2:rebuild-projections --needs-rebuild --dry-run
   ```

3. 重建受影响投影：

   ```bash
   php artisan workflow:v2:rebuild-projections --needs-rebuild
   ```

4. 预览命令契约回填：

   ```bash
   php artisan workflow:v2:backfill-command-contracts --dry-run
   ```

5. 当前工作流类仍可用时回填命令契约：

   ```bash
   php artisan workflow:v2:backfill-command-contracts
   ```

6. 只有保留流程已明确移除持久化行、且要删除对应运行或历史已不存在的投影时，才使用 `--prune-stale`。

`operator_metrics.repair.*` 发布修复扫描开销。使用候选数、选中数、最大候选年龄与扫描上限压力判断修复是否处于基线内，或需要调查容量。

### 保留与投影偏移 {#retention-and-projection-drift}

Workflow 2.6.3 及更新版本中，标记 `details_pruned_at` 的保留运行不计为缺失摘要、重建欠账或摘要缺失年龄，但仍计入偏移报告 `runs` 总数。所有重建模式均跳过它，包括显式运行/实例选择，因此修复不会恢复已删除列表行，也不会让其重新成为清理目标。

无标记但缺少摘要的运行仍报告偏移。仅空历史不能证明旧作业清理过；选择补救方式前应依据权威保留记录确认是有意清理。投影重建无法恢复已删除历史，必要时使用适当备份。

旧运行时可能把已标记清理的运行误报为缺失摘要，应先升级再通过重建处理该警告。清理后确认 `run_summary_projection` 为 `ok`、`projections.run_summaries.needs_rebuild` 为零，后续清理不再选择同一运行。真正的投影丢失仍需修复。

## 导出与归档验证 {#export-and-archive-verification}

历史导出与归档有不同用途：

- **历史导出**：创建重放、调试或归档产物。
- **归档**：标记已关闭运行，移出活动集群概览。
- **清理**：保留期限确实届满后移除投影或持久化行。

使用以下验证顺序：

1. 导出选定运行：

   ```bash
   php artisan workflow:v2:history-export <workflow-instance-id> --run-id=<workflow-run-id> --output=storage/app/workflow-history/run.json --pretty
   ```

2. 核对包中预期运行 ID、模式版本及已配置脱敏元数据。
3. 验证引用的外部字节，并保留至产物要求的生命周期。按照[清理前导出流程](./retention.md#export-before-pruning)盘点全部关闭运行并发现缺失副本。
4. 只有确实要留在数据库时才归档。Server 保留清理跳过归档且无取消归档 API；嵌入式清理由应用负责，不要求先归档。
5. 通过拥有数据的保留流程清理符合条件明细。保留运行与实例墓碑。投影重建不恢复已清理历史，并跳过有清理标记的运行。

Waterline 对应导出与归档路由见 [Waterline 运维 API 参考](./waterline-operator-api.md)。

校验和与结构检查不能证明导出包含全部原始事件或独立的外部字节。请拒绝已清理的来源；错误的“完整导出”标记仍是 [Workflow #856](https://github.com/durable-workflow/workflow/issues/856) 中的未解决缺陷。此手动流程也不会生成自包含归档。在 native Server 上，请为此使用 `dw workflow:history-archive`（[历史归档命令](./polyglot/cli-reference.md#history-archives)）。请将这一产品缺口与部署实际通过的恢复检查分开看待。

## 备份、恢复与灾难恢复契约 {#backup-restore-and-disaster-recovery-contract}

备份、恢复与灾难恢复属于运维边界，不是可选私有手册。每个支持拓扑都应公布并演练以下事实：

1. 持久化备份集：数据库备份、Server 或应用镜像、环境/配置、认证材料位置，以及重新连接 Worker 的准确拓扑和恢复说明。
2. 恢复目标：最大可接受恢复滞后、故障转移延迟，以及谁有权宣布流量可安全恢复。
3. 恢复顺序：持久存储、缓存、引导/迁移、单例调度/维护、API 就绪、Worker 注册。
4. 验证：`/api/ready` 或 `/waterline/api/v2/health`、适用的 `/api/cluster/info`、代表 Worker 注册与恢复状态的代表历史导出。
5. 恢复后修复：重建投影，必要时回填命令契约，确认队列、兼容性和修复指标回归基线后，才宣布健康。

恢复演练频率也属于公开运维契约，至少在以下时点演练：

- 某拓扑首次生产发布前
- 备份机制、模式/引导路径、认证模型或拓扑变更后
- 按与备份计划同一手册公开的定期频率

无法提供最近成功演练日期、实际恢复时长和验证证据时，该拓扑的备份与灾难恢复仍未被证实。

## 基准测试边界 {#benchmark-envelope}

Durable Workflow 公开应在自有环境测量的维度。在生产流量依赖之前，于预发布或金丝雀环境记录这些基线：

| 维度 | 基线内容 | 来源 |
| --- | --- | --- |
| 投影健康 | 稳态 `needs_rebuild = 0`、人为偏移后的重建时长和过期/孤立清理时间 | `/waterline/api/v2/health`、`/waterline/api/stats`、`workflow:v2:rebuild-projections` |
| 队列压力 | 积压年龄、最老就绪年龄、可运行/延迟数量、添加/分派率、分派逾期年龄、过期轮询者及 `accepting`、`saturated`、`throttled`、`no_slots`、`no_active_workers` | Waterline 统计和队列视图，以及 `operator_metrics.backlog.*` / `operator_metrics.tasks.*` |
| 工作流启动延迟 | 已接受但等待首任务创建的启动、最老待启动年龄及准入后首任务领取 | `operator_metrics.starts.*` 与 Worker `schedule_to_start`（仅适用于已验证的 Server/SDK 组合） |
| Schedule-to-start 延迟 | Server 测量的工作流或活动任务从可执行时刻到租约的时长，不含计划等待和退避 | 仅在确切 Server/SDK 组合通过验证后使用 Worker SDK 直方图 |
| 定时器扇出唤醒 | 突发定时器的唤醒传播时间，以及计划触发到就绪任务可见的延迟 | Worker 遥测及同区域唤醒协调检查 |
| 修复扫描成本 | 候选数、选中数、最大候选年龄、最大缺失运行年龄和扫描压力 | `operator_metrics.repair.*` |
| 历史压力 | 事件数、历史大小与 continue-as-new 建议阈值 | `operator_metrics.history.*` |

这些是基准维度，不是通用延迟承诺。请为实际拓扑公开自己的可接受范围。

## 长时间浸泡证据 {#long-soak-evidence}

单次基准快照不够。宣布拓扑可承受持续流量之前，应保存长浸泡证据，证明系统长期处于声明边界内。

至少包括：

- 负载形态：拓扑、镜像/应用改订、Worker 构建 ID、队列布局、缓存与数据库，以及工作流启动、定时器、活动、查询和导出的代表组合
- 浸泡窗口：开始与结束时间，持续时间至少覆盖一个正常修复窗口、适用的保留/归档轮次及代表性业务周期流量变化
- 持久队列稳定性：积压年龄、就绪年龄、启动积压年龄、添加与分派率、过期轮询者数量保持在公开基线内
- 正确性稳定性：健康接口无持续 `status = error`，`operator_metrics.repair.*` 无不明增长，`operator_metrics.workers.*` 无持续兼容性缺口
- 进程与缓存稳定性：内存、CPU、事件循环/线程压力及缓存/基数增长有界，不在稳态负载下单调攀升
- 恢复证据：最近成功备份与恢复演练时间、恢复时长及证明恢复后就绪的命令

将资料存放在运维人员可同时取得部署手册的位置。若主张公开基准、告警或恢复时间却没有匹配浸泡资料，应视为临时数据，而不是可信运维证据。

## 端到端运维清单 {#end-to-end-operator-checklist}

升级后及信任新环境前使用此清单：

1. 运行 `php artisan workflow:v2:doctor --strict`。
2. 检查健康接口为 `ok`、`warning` 还是 `error`。
3. 读取 `GET /waterline/api/stats` 的积压、修复、历史、命令契约、兼容性及投影偏移。
4. 健康报告偏移时，预览投影重建或契约回填。
5. 导出代表运行并验证归档/重放产物路径。
6. 确认归档运行离开活动概览，持久化行在清理前仍保留。
7. 演练手册中的恢复/故障转移，并验证实测延迟符合公开拓扑预期。

## 相关指南 {#related-guides}

- [监控](./monitoring.md)
- [Waterline 运维 API](./waterline-operator-api.md)
- [保留与归档](./retention.md)
- [自托管部署](./deployment.md)
