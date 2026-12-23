---
title: 不停机部署 Worker 和 Server
description: 在工作流未关闭时逐个替换 Worker 和 Server，用构建 ID 让旧运行留在旧的 Worker 代码上，并在出现问题时回退。
tags:
  - deployment
  - upgrades
  - workers
  - operations
keywords:
  - 滚动升级
  - 构建 ID
  - 回滚
  - 排空 Worker
---

# 不停机部署 Worker 和 Server {#worker-build-id-rollout}

工作流可能会持续数天不关闭，因此总有一些是从旧代码开始的。你不必等它们结束。Worker 和 Server 分别替换。如果新 Worker 使用新版本的 SDK，请[先升级 Server](../compatibility.md#runtime-protocol-compatibility)。

## 替换 Worker {#replace-workers}

需要做什么取决于具体的修改：

| 新代码 | 处理方法 |
| --- | --- |
| 能继续旧代码的运行 | 逐个替换 Worker |
| 不能 | [给每个版本一个构建 ID](#build-ids)，让旧运行留在旧 Worker 上 |

**如何判断？** 在部署之前，用新代码重放已记录的运行。参见[用记录的运行测试你的修改](../features/versioning.md#test)。带有[版本标记](../features/versioning.md)的修改能够继续旧运行，这时就不需要构建 ID。

对于第一种情况：

1. 在旧 Worker 旁边启动使用新代码的 Worker。
2. 用 SIGTERM 逐个停止旧 Worker。SDK 不再接收新任务，并完成正在运行的任务。
3. 检查旧运行是否在继续：如果它被阻塞，`dw debug workflow <workflow-id>` 会显示失败的重放，Waterline 也会显示。

Worker 未能及时完成的工作会由另一个 Worker 接手。活动只有在其[重试策略](../defining-workflows/activities.md#options)允许再次尝试时才会重新运行。

## 让旧运行留在旧 Worker 上 {#build-ids}

给每个版本的 Worker 一个构建 ID，例如发布版本的名称。这样，运行就会留在它开始时所用的构建上，包括它的重试和子工作流。

| SDK | 设置 |
| --- | --- |
| Go | `worker.Config` 中的 `BuildID` |
| PHP | `Worker` 的 `buildId` |
| Python | `Worker` 的 `build_id` |
| Rust | `Worker` 上的 `.build_id()` |
| TypeScript | `Worker` 的 `buildId` |

之后按以下步骤部署新版本：

1. 在旧 Worker 旁边**启动新 Worker**，并使用新的构建 ID。检查两者是否都在：

   ```bash
   dw task-queue:build-ids orders
   ```

2. **将新运行发往新构建：**

   ```bash
   dw task-queue:promote orders --build-id orders-v2
   ```

3. **让旧 Worker 继续运行**，直到旧运行全部结束。询问 Server 是否还有内容需要它们。只是在等待的运行也会计算在内：

   ```bash
   dw task-queue:retirement orders --build-id orders-v1
   ```

4. 没有剩余内容时，**停用旧构建**，然后再停止它的 Worker。只要还有运行需要该构建，Server 就会拒绝停用：

   ```bash
   dw task-queue:retire orders --build-id orders-v1
   ```

不要跳过第 2 步。如果有多个活跃的构建而没有选定其中一个，新运行就不会获得构建 ID，任何一个 Worker 都可能接手。Server 不能将一定百分比的运行发往某个构建。要用少量运行试用某个构建，请给它单独的任务队列。

### 没有构建 ID 的 Worker {#first-cutover-unversioned-to-versioned}

开始时没有构建 ID 的运行不与任何 Worker 绑定。新 Worker 也会接手它，如果无法重放，它就会被阻塞。因此，请先给已经在运行的代码一个构建 ID：

1. 用相同的代码和构建 ID `orders-v1` 启动 Worker，将新运行发往该构建，并停止没有构建 ID 的 Worker。
2. 等待之前的运行结束，或者让下一个版本[能够继续它们](../features/versioning.md)。用 `--unversioned` 代替 `--build-id orders-v1` 即可查看这些运行：

   ```bash
   dw task-queue:retirement orders --unversioned
   ```

3. 此后按上面的步骤操作。

### 永不结束的工作流 {#move-a-chain-at-its-next-continuation}

通过 [continue-as-new](../features/continue-as-new.md) 继续的工作流也会留在旧构建上。如果要让它在那一刻转到选定的构建，请在 continue-as-new 调用中指定。新代码必须能理解旧代码传递的参数。

## 回到旧 Worker {#roll-back-a-bad-build}

1. 如果旧 Worker 已不再运行，请重新启动它们。
2. 将新运行发往旧 Worker，并停止有问题的构建：

   ```bash
   dw task-queue:promote orders --build-id orders-v1
   dw task-queue:drain orders --build-id orders-v2
   ```

3. 在有问题的构建上开始的运行会留在那里等待。请修复代码，用相同的构建 ID 部署，然后用 `dw task-queue:resume orders --build-id orders-v2` 解除停止状态。也可以取消这些运行。

`drain` 是紧急停止：该构建的 Worker 会立即停止接收任务，也没有其他 Worker 会接手这些任务。不要在正常部署中使用它。

如果没有使用构建 ID，请启动旧 Worker 并停止新 Worker。已经执行过新步骤的运行随后会[受阻](../features/versioning.md#blocked-run)，直到正确的代码恢复。之后它会自行继续。

## 替换 Server {#replace-servers}

这需要负载均衡器后面有两个或更多 Server，并共用一个 MySQL 或 PostgreSQL 数据库。**请先阅读发布说明。** 如果其中宣布了新的数据库结构，升级时必须停止所有 Server，参见[升级 Server](../deployment.md#upgrading)。否则，请对 Server 逐个执行以下操作：

1. 将它从负载均衡器中移除。
2. 停止它，然后用相同的设置启动新版本。
3. 等到 `GET /api/ready` 返回 200。这也会检查数据库结构是否适合该版本。
4. 将它放回负载均衡器。

Worker 会自动连接到另一个 Server。[Helm Chart](../deployment.md#helm-chart-for-kubernetes) 运行两个或更多 Server 时，会替你完成这四个步骤。

要回退，请用旧版本执行同样的操作。如果升级时更换了数据库结构，就无法这样回退：你必须恢复升级之前的备份。

## 出现等待时 {#pending-workflow-tasks-by-cohort}

`dw task-queue:build-ids <queue>` 会列出每个构建及其 Worker 和等待中的任务：

| 你看到 | 含义 | 处理方法 |
| --- | --- | --- |
| `no_compatible_worker` | 有任务在等待一个没有 Worker 的构建 | 启动一个构建 ID 完全相同的 Worker |
| `draining` | 有人停止了该构建 | 如果不是有意为之，请运行 `dw task-queue:resume` |
| `stale_only` | 它的 Worker 不再上报状态 | 检查 Worker 进程 |
| 某个 Server 返回 `native_schema_upgrade_required` | 该版本需要新的数据库结构 | 换回旧版本，并计划一次停止所有 Server 的升级 |

没有 Worker 可以接手的任务不会丢失。它会一直等待，但其工作流的时间限制仍在计时。

这些命令背后的路由见 [API 参考](./server-api-reference.md)。
