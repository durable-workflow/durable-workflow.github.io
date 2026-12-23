---
sidebar_position: 13.5
title: 多节点检查清单
description: 运行多个 Durable Workflow Server 节点之前需要检查的事项，包括共享的载荷卷、调度吞吐量和每个节点各自的限制。
tags:
  - server
  - deployment
  - operations
---

# 多节点检查清单 {#multi-node-checklist}

运行第二个 Server 节点之前，请先阅读本页。增加节点后，即使有一个节点停止，API 仍可继续提供服务。
但增加节点不会让调度启动得更快，而且需要一个所有节点都能访问的载荷卷。

如果一个节点就能满足需要，请继续使用[单节点部署](./deployment.md#single-node-production)。

## 添加节点之前 {#before-you-add-a-node}

| 检查项 | 如果不满足 | 参考 |
| --- | --- | --- |
| 所有节点使用同一个外部 MySQL 或 PostgreSQL 数据库。 | SQLite 只能供一个节点使用。 | [小型集群](./deployment.md#small-clustered-deployments) |
| 所有节点都把同一个卷挂载到 `/app/storage`。 | 节点无法读取其他节点存储的外部载荷。 | [检查载荷卷](#check-the-payload-volume) |
| 所有节点的 `DW_AUTH_TOKEN`、角色令牌和 `DW_SERVER_KEY` 都相同。 | 令牌在一个节点上有效，在另一个节点上却失败。如果 Server 密钥不同，一个节点为调度列表签发的分页令牌会被另一个节点拒绝。 | [令牌](./polyglot/server-config-reference.md#authentication)、[Server 密钥](./polyglot/server-config-reference.md#server-identity-and-mode) |
| 每个节点都有自己的 `DW_SERVER_ID`，默认为主机名。 | 无法分辨是哪个节点作出了响应。 | [Server 配置](./polyglot/server-config-reference.md#server-identity-and-mode) |
| 数据库允许每个节点使用四个连接，升级期间同时运行的新旧节点也要计算在内。 | 升级期间节点无法连接数据库。 | [连接预算](./deployment.md#sql-connection-budgets) |
| 负载均衡器检查 `GET /api/ready`，并允许长轮询。它不需要粘性会话。 | 流量会到达已失去数据库连接的节点，或者空闲的轮询会被切断。 | [轮询超时](./deployment.md#worker-long-poll-timeout-budgets) |
| 已为会更改数据库 schema 的版本制定计划。 | 这类升级会停止所有节点，因此增加节点也无法避免停机。 | [滚动升级](./rolling-upgrades.md) |

## 检查载荷卷 {#check-the-payload-volume}

Server 把[外部载荷](./features/external-payload-storage.md)存储为文件，`local` 是它唯一的存储驱动。
Worker 可以通过负载均衡器访问任何节点，因此所有节点看到的文件必须相同。
如果你的平台无法在节点之间共享卷，请只运行一个节点。

`dw storage:test` 不会检查这一点。它只测试作出响应的那个节点，因此即使每个节点都使用各自的卷，
它在每个节点上也都会通过。请在一个节点上写入文件，然后在其他每个节点上查找该文件：

```bash
docker exec server-a touch /app/storage/shared-check
docker exec server-b ls /app/storage/shared-check
docker exec server-a rm /app/storage/shared-check
```

如果第二条命令提示没有该文件，说明这些节点没有共享卷。如果某个命名空间的存储策略通过 `--uri`
指定了其他目录，也请检查那个目录。

如果没有共享卷，一个节点存储的载荷就无法通过另一个节点获取。另一个节点会返回 `404` 和
`external_payload_not_found`，或者返回 `409` 和
`external_payload_storage_binding_unavailable`。

在 Kubernetes 上，设置 `native.storage.existingClaim` 之前，
[Helm chart](./deployment.md#helm-chart-for-kubernetes) 会拒绝运行多个副本。
该持久卷声明必须允许 `ReadWriteMany` 访问。

## 增加节点不会加快什么 {#what-more-nodes-dont-speed-up}

**调度**：每个节点都会查找到期的调度，但同一时间只有一个节点可以启动它们。
我们在 Server 3.73.0 和 PostgreSQL 17 上的测试中，一个节点每秒启动约 90 个调度，
三个节点合计每秒启动约 54 个。每个调度在每个时点仍然启动一次。
如果许多调度在同一时刻到期，请把它们的时间错开。
参见[单轮处理量与突发](./features/schedules.md#pass-size-and-bursts)。

**定时器**：每个节点在同一个循环中处理定时器和调度。当节点正在处理大量到期的调度时，
本应由它触发的定时器就要等待。

**唤醒 Worker**：如果 Worker 轮询的正是新工作到达的节点，它会立即收到该工作。
在其他节点上，轮询会在下一次读取数据库时发现该工作，通常在 250 ms 以内。

## 每个节点各自计数的内容 {#what-each-node-counts-for-itself}

以下限制不在节点之间共享，因此整个集群的总量会随节点数量增加：

- **等待中的轮询**：`DW_WORKER_LONG_POLL_MAX_CONCURRENT` 和
  `DW_QUERY_TASK_POLL_MAX_CONCURRENT` 限制的是单个节点。
- **失败的身份验证**：每个节点统计来自同一客户端地址的失败次数，一分钟内达到 30 次后返回 `429`。
  `DW_AUTH_FAILURE_LIMIT` 可更改这个次数。在负载均衡器之后运行时，请把 `DW_TRUSTED_PROXIES`
  设置为负载均衡器的地址。否则，由于节点只能看到负载均衡器，所有客户端会共用一个计数。

## 整个 Server 共享的内容 {#what-the-whole-server-shares}

无论运行多少个节点，一个工作流 ID 在整个 Server 中只属于一个命名空间。如果另一个命名空间已经使用了该 ID，
启动会以 `workflow_id_reserved_in_namespace` 被拒绝。如果多个团队共享一个 Server，
请为各团队的 ID 使用不同的前缀。
参见[选择由调用方提供的 ID](./defining-workflows/starting-workflows.md#choosing-a-caller-supplied-id)。

## 另请参阅 {#see-also}

- [小型集群部署](./deployment.md#small-clustered-deployments)
- [查询 Server 支持的功能](./polyglot/discover-server-support.md)
- [监控](./monitoring.md)
