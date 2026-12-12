---
sidebar_position: 15
title: 滚动升级
description: 无需停止实时流量，自助对 Durable Workflow Server 原生副本和 Worker 执行滚动升级。
tags:
  - operations
  - upgrades
  - rollouts
  - rollback
keywords:
  - 滚动升级
  - 滚动安全
  - Worker 排空
  - schema 隔离
  - 就绪契约
  - 回滚工作流
---

# 滚动升级 {#rolling-upgrades}

## 更换构建前进行重放 {#replay-before-changing-builds}

晋升候选构建前，应使用其准确的应用代码重放具有代表性的运行中和最近关闭的历史。回滚前，应使用旧制品重放新构建写入的历史。请遵循[重放检查](./testing.md#replay-before-deployment)；兼容的路由构建组或完整性检查通过，本身都不能证明重放兼容性。

当您希望在不让部署下线的情况下替换原生 Server 副本或 Worker 时，请执行滚动升级。此契约覆盖[自托管部署](/docs/deployment)指南中的小型集群形态和 Helm chart：负载均衡器后的两个或更多原生 Server 副本、一个共享的外部 MySQL 或 PostgreSQL 数据库、一个共享 payload 卷以及独立扩缩的 Worker。

满足本页全部保证时，滚动升级受支持。超出这些范围时，请改用部署指南中的全停机升级。

## 这里的滚动升级意味着什么 {#what-rolling-upgrade-means-here}

**滚动升级**在其余实例继续处理流量的同时，逐个替换进程，并在停止每个进程前先将其排空。结果是整个部署零停机，新旧进程共存的重叠窗口有上限。

此契约涵盖两类进程，每类都有自己的发布方式：

- **Server 副本**：原生 Server 进程。每个副本都提供 HTTP API 并执行自己的维护任务，因此没有需要单独升级的调度器、队列 Worker 或 bootstrap 进程。
- **Worker**：轮询 Worker 平面并执行活动任务和工作流任务的 SDK 进程。

Server 副本和 Worker 独立升级。

## 兼容的版本偏差规则 {#compatible-version-skew-rules}

滚动升级的重叠窗口是指同时有多个 Server 镜像或 Worker 构建处于活跃状态的时间。该窗口必须满足本节的每条规则。

### 服务器镜像 {#server-image}

- **仅限同一原生次版本系列。** 同一原生次版本系列内的补丁版本保持 schema 不变，因此它们的副本可以共同服务同一个数据库。如果版本说明宣布了 schema 变更，则需要 `schema-upgrade`，而这要求停止所有 Server：请对该版本使用全停机升级。对于 schema 与自身二进制不匹配的数据库，副本会以 `native_schema_upgrade_required` 或 `native_schema_newer_than_binary` 拒绝。
- **相邻的控制平面和 Worker 协议版本。** 每个副本通过 `GET /api/cluster/info` 公布其支持的 `control_plane.version` 和 `worker_protocol.version`。新镜像支持的范围必须与每个活跃旧副本的范围重叠。请在发布前确认范围，如果不重叠则中止。
- **配置相同。** 在新旧副本上保持认证令牌、payload 编解码器、数据库连接和 payload 卷完全一致。

### Worker SDK 与构建身份 {#worker-sdk-and-build-identity}

- **Worker 为每个构建打标签。** 每个可能参与滚动升级的 Worker 都必须通过 `POST /api/worker/register` 使用稳定的 `build_id` 注册。无版本群组（`build_id: null`）是发布前的默认值；[Worker 构建 ID 发布指南](/docs/polyglot/worker-build-id-rollout)说明了第一次切换。
- **保留原始路由并验证变更后的定义。** 运行会保留其构建绑定以及在 `WorkflowStarted` 中记录的指纹。原生 Server 始终优先选择具有所记录定义的合格 Worker。如果已不存在这样的 Worker，带有 `workflow_entry_arguments_validation` 的替代 Worker 可以在原有的命名空间、队列、类型、构建和重放保护下认领。SDK 仍须验证原始输入并重放已提交的命令。请遵循[按定义路由](./polyglot/worker-compatibility-routing.md#definition-fingerprint-evolution)和[入口兼容性](./features/versioning.md#service-sdk-entry-safeguard)，并在新路径通过验证前保留回滚产物。

## 重叠窗口内的排空与准入 {#drain-and-admission-during-the-overlap-window}

为保持 Worker 重叠窗口较短，请在新 Worker 上线的同时排空旧群组。使用 [Worker 构建 ID 发布](/docs/polyglot/worker-build-id-rollout)流程：

```bash
dw task-queue:drain orders-critical --build-id orders-worker-2026-04-21-z9
```

该群组的 `drain_intent` 变为 `draining`。该构建的 Worker 会完成进行中的工作，但不再认领新任务。在停止旧 Worker 进程之前，请等待该群组的 `active_worker_count` 和 `draining_worker_count` 降为零。

如果某个就绪任务所需的兼容性没有任何活跃 Worker，它会被保留并计入积压指标 `compatibility_blocked_runs`，同时健康检查 `worker_compatibility` 会报告警告。路由安全绝不会悄然变成任务丢失；路由排空后，至少执行一次的保证仍然适用。

## 就绪与切换 {#readiness-and-cutover}

请使用就绪契约——而不仅仅是存活探针——来决定何时向副本发送流量。

- `GET /api/health` 证明进程正在提供 HTTP。
- `GET /api/ready` 证明进程可以使用其数据库，且 schema 与其二进制匹配。
- `GET /api/cluster/info` 证明经过认证的客户端能够获取构建身份、控制平面协议、Worker 协议、payload 编解码器和服务器能力。
- `POST /api/worker/register` 证明 Worker 能够在预期的命名空间和任务队列中完成认证。

Server 副本的切换顺序：

1. 将副本移出负载均衡器的轮换。
2. 排空进行中的 HTTP 请求。大多数客户端会在连接重置时重试；长连接（Worker 长轮询）会重新连接到其余实例。
3. 停止旧容器，并使用新镜像启动新容器。
4. 等待 `GET /api/ready` 返回 200，且 `GET /api/cluster/info` 显示新的构建身份。
5. 将副本放回轮换。

每次只对一个副本重复上述步骤。在上一个副本回到轮换并正常处理流量之前，不要升级下一个副本。在 Kubernetes 上，使用 `maxUnavailable: 0` 的 Helm chart 滚动更新遵循相同的顺序。

对于 Worker，切换按群组进行：

1. 使用新的 `build_id` 让新的 Worker 群组上线。
2. 通过 `dw task-queue:build-ids <queue> --json` 确认两个群组都报告 `rollout_status: "active"` 和非零的 `active_worker_count`。
3. 使用 `dw task-queue:drain` 排空旧群组。
4. 等待旧群组的 `active_worker_count` 和 `draining_worker_count` 降为零。
5. 停止旧 Worker 进程。

## 回滚 {#rollback}

开始之前先规划回滚。

- **副本回滚。** 在同一原生次版本系列内 schema 不变，因此回滚就是更换镜像：按照相同的切换顺序，每次将一个新副本替换为之前的镜像。
- **Schema 回滚。** 不存在 schema 降级。在全停机 `schema-upgrade` 之后，回退意味着恢复升级前的备份，这会丢弃此后写入的所有内容。
- **Worker 回滚。** 恢复先前排空的群组，排空有问题的群组，并重新扩容已知良好的构建：

  ```bash
  dw task-queue:resume orders-critical --build-id orders-worker-2026-04-21-z9
  dw task-queue:drain  orders-critical --build-id orders-worker-2026-04-22
  ```

  恢复会清除 `drain_intent` 和 `drained_at`，任何以被恢复的 `build_id` 发送心跳的 Worker 会在下一次轮询时回到 `active`。两个调用都是幂等的。

## 操作人员验证 {#operator-verification}

通过运维界面而不是日志验证发布的每个阶段。

| 问题 | 界面 |
| --- | --- |
| 新副本是否就绪？ | `GET /api/ready` 返回 200；`GET /api/cluster/info` 报告新构建。 |
| 兼容性是否健康？ | `GET /api/system/operator-metrics` 中的 `workers.active_workers` 和 `workers.active_workers_supporting_required` 对所需兼容性标记给出一致的非零兼容 Worker 数量。 |
| Worker 排空是否在推进？ | `dw task-queue:build-ids <queue> --json` 显示正在排空的群组的 `active_worker_count` 和 `draining_worker_count` 在下降。 |
| 路由是否安全？ | `GET /api/system/operator-metrics` 中的 `backlog.compatibility_blocked_runs` 保持接近零；健康检查 `worker_compatibility` 不处于 `warning`。 |
| 调度是否及时？ | `GET /api/system/operator-metrics` 中的 `schedules.missed` 为零。 |
| 卡住的运行是否在累积？ | `GET /api/system/operator-metrics` 中的 `runs.repair_needed` 保持在发布前基线附近。 |

`dw system:operator-metrics --json` 在控制台中提供相同的运维指标快照。服务器 API 和 CLI 记录在 [Operator Operating Envelope](/docs/operator-operating-envelope) 中。

## 故障模式及应对 {#failure-modes-and-what-to-do}

| 症状 | 可能原因 | 措施 |
| --- | --- | --- |
| 新副本的 `GET /api/ready` 以 `native_schema_upgrade_required` 失败 | 新版本更改了 schema | 将该副本换回旧镜像，并规划一次带 `schema-upgrade` 的全停机升级。 |
| 发布期间健康检查 `worker_compatibility` 报告 `warning` | 所需兼容性标记没有支持它的活跃 Worker | 使用兼容的 `build_id` 让更多 Worker 上线；如果应当回滚，则恢复先前排空的群组。 |
| `backlog.compatibility_blocked_runs` 上升 | 有任务在等待一个没有活跃 Worker 支持的标记 | 同上；任务会被保留，并在兼容 Worker 发送心跳后自动重新派发。 |
| `dw task-queue:drain` 返回成功，但 Worker 仍在认领任务 | Worker 进程在排空后尚未发送心跳 | 等待一个心跳周期；如果群组仍处于活跃状态，请重启 Worker 进程以使其获取排空意图。 |

如果症状不在此列表中，请将本次发布视为失败：停止添加新进程，排空已启动的所有新群组，并在继续排查之前恢复之前的构建。

## 相关参考 {#related-references}

- [自托管部署](/docs/deployment)：此契约所假定的部署形态以及全停机 schema 升级。
- [Worker 构建 ID 发布](/docs/polyglot/worker-build-id-rollout)：按群组排空和恢复的调用。
- [Operator Operating Envelope](/docs/operator-operating-envelope)：运维人员在查看发布信号时一并参考的诊断、队列和重建契约。
- [服务器 API 参考](/docs/polyglot/server-api-reference)：用于验证发布每个阶段的就绪、集群信息和运维指标端点。
