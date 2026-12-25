---
title: 在生产环境中运行 Server
description: 在一台机器、多台机器或 Kubernetes 上为生产环境安装 Server，并配置令牌、HTTPS、备份和升级。
tags:
  - deployment
  - operations
  - kubernetes
  - docker
keywords:
  - 生产环境
  - docker compose
  - helm
  - 备份
  - 升级
---

import Tabs from '@theme/Tabs';
import TabItem from '@theme/TabItem';

# 在生产环境中运行 Server {#self-hosting-deployments}

Server 由一个程序和一个数据库组成，不需要另外的调度器、队列或 Redis，首次启动时会自动创建所需的表。你的 Worker 是连接到它的独立程序。

选择运行方式：

| 你有 | 使用 |
| --- | --- |
| 一台机器 | 使用 MySQL 的 [Docker Compose](#single-node-production)。通常从这里开始 |
| Kubernetes | [Helm Chart](#helm-chart-for-kubernetes) 和你自己的数据库 |
| 多台机器，因为其中一台停止时 API 仍须可用 | 负载均衡器后面的[多个 Server](#small-clustered-deployments) |

如果只想在自己的机器上试用 Server，[Server 页面](./polyglot/server.md)有更简短的命令。

## 选择数据库 {#database}

| 数据库 | 我们测试的版本 | 适合 |
| --- | --- | --- |
| SQLite | 内置 | 单个 Server，用于试用 |
| PostgreSQL | 17 和 18 | 生产环境 |
| MySQL | 8.0 和 8.4 | 生产环境 |
| MariaDB | 10.11 | 你已经在使用它的情况。请先用你的负载进行测试 |

请选择供应商仍在维护的版本。我们不测试 TiDB、Vitess、PlanetScale 和其他分布式数据库。

## 一台机器 {#single-node-production}

1. 下载 Compose 文件：

   ```bash
   curl -fsSLO %%artifact.serverComposeUrl%%
   ```

2. 将设置保存为 `durable-workflow.prod.env`，不要放进源代码仓库。把每个以 `replace` 开头的值都替换掉，例如换成 `openssl rand -hex 32` 的输出：

   ```env
   %%artifact.serverImageEnv%%

   DB_DATABASE=durable_workflow
   DB_USERNAME=workflow
   DB_PASSWORD=replace-with-random-password
   DB_ROOT_PASSWORD=replace-with-random-root-password

   DW_AUTH_TOKEN=replace-with-random-shared-token
   DW_WORKER_TOKEN=replace-with-worker-token
   DW_OPERATOR_TOKEN=replace-with-operator-token
   DW_ADMIN_TOKEN=replace-with-admin-token
   ```

3. 启动 Server：

   ```bash
   docker compose --env-file durable-workflow.prod.env \
     -f docker-compose.published.yml up -d --wait
   ```

4. 检查它是否有响应：

   ```bash
   curl http://localhost:8080/api/ready
   ```

Server 只监听 `127.0.0.1:8080`，从外部也无法访问 MySQL。在其他人开始使用之前，请先完成接下来两节的内容。

## 令牌和 HTTPS {#security}

- **在 Server 前面放置一个启用 HTTPS 的反向代理。** Server 本身不提供 HTTPS。请给代理留出足够的时间来处理 Worker 的[长请求](#worker-long-poll-timeout-budgets)。
- **只给每个程序它需要的令牌：**

  | 令牌 | 用途 |
  | --- | --- |
  | `DW_WORKER_TOKEN` | Worker |
  | `DW_OPERATOR_TOKEN` | 你的应用、`dw`，以及启动工作流、向其发送信号或取消工作流的人 |
  | `DW_ADMIN_TOKEN` | 命名空间和设置 |
  | `DW_AUTH_TOKEN` | 不给任何人。它能做管理员令牌能做的一切，请妥善保密 |

- **如果数据库在另一台机器上，请加密与它的连接**，参见[数据库 TLS](./polyglot/server-config-reference.md#database-tls)。
- **参数、结果和错误消息会原样存储。** 如果其中包含个人数据，请[在 SDK 中加密](./polyglot/payload-protection.md)，并设置已结束工作流的[保留](./retention.md)时长。工作流 ID 和搜索属性永远不会加密。

## 备份 {#backups}

在每次升级之前以及按计划定期，一起备份以下两项：

- **数据库。** 其中有全部工作流。
- **挂载在 `/app/storage` 的卷 `server_storage`。** 如果你把[较大的值](./features/external-payload-storage.md)存储在数据库之外，它们就在这里。

请将设置文件和镜像版本与备份一起保存。完整步骤见[备份与恢复流程](https://github.com/durable-workflow/server/blob/main/docs/self-hosted-backup-and-restore.md)。请在真正需要之前先演练一次恢复。

## 升级 Server {#upgrading}

阅读从当前版本到新版本之间每个版本的[发布说明](https://github.com/durable-workflow/server/releases)，其中会说明数据库结构是否变化。Server 3.77.1 还需要[新的 Worker](./compatibility.md#runtime-protocol-compatibility)。升级到 Server 3.79.0 之后，请[也升级 Worker](./compatibility.md#after-server-3-79)。

**数据库结构不变：** 做好备份，修改设置中的 `DW_SERVER_IMAGE`，然后运行：

```bash
docker compose --env-file durable-workflow.prod.env \
  -f docker-compose.published.yml up -d --wait
```

如果有多个 Server，请[逐个替换](./polyglot/worker-build-id-rollout.md#replace-servers)。

**数据库结构有变化：** 必须停止所有 Server。

1. 停止 Server，让数据库继续运行：

   ```bash
   docker compose --env-file durable-workflow.prod.env \
     -f docker-compose.published.yml stop server
   ```

2. 做好备份。这是唯一的退路，因为旧版本的 Server 会拒绝新的数据库结构。
3. 修改设置中的 `DW_SERVER_IMAGE`，然后按上面的方式启动 Server。它会自行升级数据库结构。

如果没有打开的运行，你可以跳过中间的版本。只有 3.59.0 之前的版本需要先[用 Server 3.75.1 执行一步](https://github.com/durable-workflow/server/blob/main/docs/upgrading.md#from-358-or-older)。

## 等待数月的工作流 {#long-waits}

如果你的工作流会等待数周或数月，请在把 Server 或 SDK 升级到新的次版本之前，先检查是否有旧的运行。

**升级到下一个次版本后，打开的运行会继续执行**，例如从 3.77 升级到 3.78，所有 SDK 都是如此。早两个次版本开始的运行可能会因错误而停下。补丁版本不算在内，例如从 3.77.1 到 3.77.2。

因此，请查找在你上一次升级次版本之前开始的运行。填入那次升级的时间，并在每个 Namespace 中执行：

```bash
dw workflow:list --status=running --query='StartTime < "2026-12-24T18:00:00Z"'
```

如果列表为空，就可以升级。如果不为空，有两种办法：

- **推迟升级**，等这些运行结束。
- **让它们以 Continue-as-new 的方式继续。** 新的运行拥有由你当前版本写下的全新历史，因此下一次升级之后也会继续。

第二种办法需要工作流事先做好准备。让它等待目标日期或一个信号，以先到者为准，并在信号到达时执行 [Continue-as-new](./features/continue-as-new.md)。参数应传入日期，而不是天数。然后向列表中的运行发送信号：

```bash
dw batch:signal renew --manifest=renew.jsonl \
  --query='StartTime < "2026-12-24T18:00:00Z"'
```

再次运行第一条命令。如果仍显示有运行，请用新的清单文件再次发送信号。列表为空后，就可以升级。

### 如果升级后有运行停下 {#stopped-after-upgrade}

该运行保持打开，你可以在 Worker 的日志和 [Waterline](./monitoring.md#built-in-waterline) 中看到错误。Worker 会把每个步骤与历史进行比较，所以它会停下，而不会走上另一条路径。换回你之前使用的 SDK 版本，运行就会从原处继续。前提是 Server 仍接受该版本。

## Kubernetes {#helm-chart-for-kubernetes}

你需要一个位于 Chart 之外的数据库和两个 Secret：一个包含 `DB_USERNAME` 和 `DB_PASSWORD`，另一个包含[令牌](#security)。

```bash
helm install durable-workflow \
  %%artifact.helmChartRepository%% \
  --version %%artifact.helmChartVersion%% \
  --namespace durable-workflow --create-namespace \
  -f my-values.yaml
```

完整的 `my-values.yaml` 见 [Chart 的 README](https://github.com/durable-workflow/server/tree/main/k8s/helm/durable-workflow)。需要了解的几点：

- Chart %%artifact.helmChartVersion%% 安装的是 Server %%artifact.helmChartAppVersion%%。两者的版本号相互独立。
- 默认运行一个 Server。如需更多，Chart 要求提供多个 Pod 都能使用的卷，即 `ReadWriteMany`。
- 升级之前，请阅读其间每个 Chart 版本的[升级说明](%%artifact.helmChartUpgradeUrl%%)。如果数据库结构有变化，请将 Server 缩容到零，做好备份，再用 `native.schemaUpgrade.enabled=true` 进行升级。

### 在 Kubernetes 上运行你的 Worker {#sdk-workers-on-kubernetes}

Worker 是使用你自己镜像的普通 Deployment。请先创建 Secret：

```bash
kubectl -n durable-workflow create secret generic orders-worker-auth --from-literal=token="$DW_WORKER_TOKEN"
```

```yaml
apiVersion: apps/v1
kind: Deployment
metadata:
  name: orders-worker
  namespace: durable-workflow
spec:
  replicas: 2
  selector:
    matchLabels:
      app: orders-worker
  strategy:
    type: RollingUpdate
    rollingUpdate:
      maxUnavailable: 0
      maxSurge: 1
  template:
    metadata:
      labels:
        app: orders-worker
    spec:
      automountServiceAccountToken: false
      terminationGracePeriodSeconds: 75
      containers:
        - name: worker
          image: registry.example.com/acme/orders-worker:release-id
          env:
            - name: DURABLE_WORKFLOW_SERVER_URL
              value: http://durable-workflow-server.durable-workflow.svc.cluster.local:8080
            - name: DURABLE_WORKFLOW_NAMESPACE
              value: default
            - name: DURABLE_WORKFLOW_TASK_QUEUE
              value: orders
            - name: DURABLE_WORKFLOW_WORKER_ID
              valueFrom:
                fieldRef:
                  fieldPath: metadata.uid
            - name: DURABLE_WORKFLOW_WORKER_TOKEN
              valueFrom:
                secretKeyRef:
                  name: orders-worker-auth
                  key: token
          resources:
            requests:
              cpu: 100m
              memory: 128Mi
            limits:
              cpu: "1"
              memory: 512Mi
```

Go、PHP 和 Python 会自行读取[这些变量](./polyglot/sdk-environment.md)。在 Rust 和 TypeScript 中，由你的程序读取。Worker 没有 HTTP 端口，因此也没有健康检查。要查看它是否正常工作，请运行 `dw task-queue:describe orders`。

### 停止 Worker 而不丢失工作 {#sdk-worker-pod-shutdown}

Docker 和 Kubernetes 会发送 SIGTERM，等待一段时间，然后强制终止容器。收到信号后，Worker 不再请求新任务，并完成正在运行的任务及其中的本地活动。已经在发往该 Worker 途中的任务不会丢失：它仍会由该 Worker 完成，或者由另一个 Worker 接收。

| SDK | 你要做什么 | 默认的完成时间 |
| --- | --- | --- |
| Go | 将 `signal.NotifyContext(ctx, syscall.SIGTERM)` 返回的上下文传给 `Run` | 20 秒 |
| PHP | 无需操作。必须安装 `pcntl` 扩展 | 直到活动结束 |
| Python | 无需操作，`await worker.run()` 会处理 | 30 秒 |
| Rust | `worker.run_until(stop_signal())` | 25 秒 |
| TypeScript | 向 `run({ signal })` 传入一个在收到 SIGTERM 时中止的 `AbortSignal` | 25 秒 |

- **给容器的时间要比 Worker 的更长。** Docker 在 10 秒后终止容器，Kubernetes 在 30 秒后终止。请在 Compose 文件中设置 `stop_grace_period`，或像上面的示例那样设置 `terminationGracePeriodSeconds`。
- 直接启动你的程序，不要通过 shell，否则它永远收不到信号：`ENTRYPOINT ["python", "worker.py"]`。
- 耗时超过这段时间的活动会被中断，然后[再次运行](./defining-workflows/activities.md#options)。

### 将 Worker 缩容到零 {#sdk-workers-from-zero}

KEDA 可以在有任务到达时启动 Worker。在 Server 上设置 `DW_METRICS_TOKEN`，让 Prometheus 读取 `/metrics?namespace=default`，并按以下查询进行伸缩：

```promql
(
  sum(dw_task_queue_dispatchable_tasks{namespace="default",task_queue="orders"})
  + sum(dw_task_queue_leased_tasks{namespace="default",task_queue="orders"})
)
or (vector(0) and on() up{job="durable-workflow-server"} == 1)
```

所需的全部内容见[示例文件](https://github.com/durable-workflow/server/tree/main/k8s/helm/examples/autoscaling)。

## 多个 Server {#small-clustered-deployments}

有多个 Server 时，其中一个停止后 API 仍然可用。但这不会让单个工作流运行得更快，[调度](./features/schedules.md#pass-size-and-bursts)也不会启动得更快。

| 所有 Server 都需要 | 否则 |
| --- | --- |
| 同一个 PostgreSQL 或 MySQL 数据库。SQLite 只适用于单个 Server | 它们无法分担工作 |
| `/app/storage` 上的同一个卷 | 一个 Server 无法读取另一个存储的较大的值 |
| 相同的令牌和相同的 `DW_SERVER_KEY` | 令牌在一个 Server 上有效，在另一个上失败 |
| 各自的 `DW_SERVER_ID`，默认为主机名 | 你看不出是哪个 Server 作出了响应 |
| 查询 `GET /api/ready` 的负载均衡器 | 请求会发往已失去数据库连接的 Server |
| 各四个[数据库连接](#sql-connection-budgets) | 部分 Server 无法连接 |

负载均衡器可以将每个请求发往任意一个 Server。请在启动第一个 Server 之前创建数据库结构：用命令 `schema-bootstrap` 运行一次镜像。

**请自行检查卷**，因为 `dw storage:test` 只测试作出响应的那个 Server：

```bash
docker exec server-a touch /app/storage/shared-check
docker exec server-b ls /app/storage/shared-check
docker exec server-a rm /app/storage/shared-check
```

以下限制按每个 Server 计算，因此总量会随 Server 数量增加：`DW_WORKER_LONG_POLL_MAX_CONCURRENT`、`DW_QUERY_TASK_POLL_MAX_CONCURRENT` 和 `DW_AUTH_FAILURE_LIMIT`。请将 `DW_TRUSTED_PROXIES` 设为你的负载均衡器，否则所有客户端会共用一个登录失败计数。

我们用两个和三个 Server 对此进行测试。在数据库自身进行故障转移期间，`/api/ready` 会失败，客户端会收到错误，直到数据库恢复。**我们尚未发布完整的故障转移测试**，因此在依赖它之前，请先自行演练。一套安装不能同时在多个区域运行。如有更进一步的计划，可以寻求[支持](./support.md)。

## 代理的超时 {#worker-long-poll-timeout-budgets}

没有工作可做时，Worker 请求工作的连接最长会保持 60 秒。如果代理、负载均衡器或防火墙提前将其关闭，Worker 的日志中就会出现 502 和 504 错误，任务也会更晚开始。

**请在链路的每一处都允许至少 75 秒没有数据。** 在 Nginx 中：

```nginx
proxy_read_timeout 75s;
```

## 数据库连接 {#sql-connection-budgets}

每个 Server 最多打开四个连接。逐个替换 Server 期间，会多运行一个。备份和其他工具也需要一些连接。Worker 和客户端不连接数据库。

在 Server 与 PostgreSQL 之间使用 PgBouncer 之类的连接池，可能会破坏事务和预处理语句。请直接连接，或先测试你的连接池及其模式。

## 健康检查 {#readiness-contract}

| 地址 | 用途 |
| --- | --- |
| `GET /api/ready` | 供负载均衡器使用，也用于等待新的 Server 就绪。当数据库可读且结构匹配时返回 200 |
| `GET /api/health` | 快速查看。数据库不可用时它会失败，所以不要因此重启 Server |

两者都不需要令牌。指标和告警见[监控](./monitoring.md)。
