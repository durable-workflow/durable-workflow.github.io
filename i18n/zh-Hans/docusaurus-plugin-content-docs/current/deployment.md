---
sidebar_position: 13
title: 自托管部署
description: 选择受支持的 Durable Workflow 自托管路径及起始产物。
---

# 自托管部署 {#self-hosting-deployments}

Durable Workflow 支持多种自托管形态。选择与你运维环境相符的最小路径，然后明确镜像、数据库、缓存、身份验证、就绪和升级契约。

本指南介绍独立 Server 发行版。要将运行嵌入式 Laravel 库的应用迁移到 Server，请按照[将 Laravel 应用迁移到服务模式](/docs/laravel-adoption/)操作。

Server 3.52.1 及更高版本内置操作界面 Waterline。它默认关闭；在 Server 上设置 `DW_WATERLINE_ENABLED=true` 即可在 `/waterline` 提供它。参见[内置于 Server 的 Waterline](/docs/monitoring/#built-in-waterline)。单独的 `durableworkflow/waterline` 服务镜像已弃用，安全修复持续到 2027-06-30；请按照[迁移指南](/docs/waterline-migration/)从它迁移。

当前 Server 为原生 3.x Server（`%%artifact.serverDockerHubImage%%`）。它在每个节点上以单个进程运行：启动时自行创建并检查数据库模式，并自行触发定时器和计划、执行维护任务，因此无需 bootstrap 任务、队列 Worker、调度器或 Redis。PHP Server 2.x 已冻结在 2.11.8，不再发布新版本。

:::note 现有 PHP Server 2.x 安装

PHP Server 2.11.8 已退役，仍未修补 11 月的 Laravel 安全公告问题。本指南只涵盖原生 Server，不再介绍 PHP 2.x 栈的安装或运维。在固定版本的 PHP 部署完成迁移之前，请遵循[有条件的暴露说明及 ingress/签名链接措施](./polyglot/server.md#retired-php-server-security)。

现有 PHP 2.x 安装可以按照[原生接管运行手册](%%artifact.serverTakeoverRunbookUrl%%)使用 `upgrade-takeover` 迁移到原生 Server。接管已在已发布的 3.0.4 镜像（arm64）上，针对 PHP 2.11.8 在 SQLite、MySQL 8.0 和 PostgreSQL 17 上写入的数据库完成验证。MariaDB、amd64 以及其他 PHP 版本（schema 布局 2.8.0–2.11.8）写入的数据库仅有基于源码构建的 CI 覆盖。接管是单向的，需要事先备份，并要求 PHP 已停止。它会拒绝无法接管的数据库和状态；运行手册的[拒绝情形表](%%artifact.serverTakeoverRunbookUrl%%#refusals)列出了每种情况。请先在从备份恢复的副本上演练。接管后无法回滚到 PHP，并且接管计划在 3.1.x 系列中弃用。在 Kubernetes 上，仍运行 PHP 的 Helm release 需先在 chart 5.x 上迁移到原生 Server，再升级到 chart 6；参见[适用于 Kubernetes 的 Helm chart](#helm-chart-for-kubernetes)。

:::

## 部署支持矩阵 {#deployment-support-matrix}

| 路径 | 起始产物 | 支持范围 | 此路径不承诺的内容 | 何时需要商业支持 |
| --- | --- | --- | --- | --- |
| 本地开发和内部非生产环境 | [`docker-compose.published.yml`](%%artifact.serverComposeSourceUrl%%)，配合 `%%artifact.serverImageEnv%%` | 单台开发机器、局域网演示、共享预发布环境、SDK 和 Worker 集成测试 | 面向互联网的生产环境、持久备份保证、严格密钥轮换、多节点故障转移 | 希望协助将能运行的开发栈转为生产运维手册 |
| 单节点生产 | [`docker-compose.published.yml`](%%artifact.serverComposeSourceUrl%%)，配合生产 env 文件、MySQL 和 Server 存储卷、强共享令牌及按角色限定权限的令牌、备份、反向代理 TLS，以及固定镜像标签或摘要 | 一台 VM、VPS 或内部 Docker 主机，具有持久工作流状态和简单运维模型 | 主机级高可用、自动数据库故障转移、多区域恢复、重大拓扑变化零停机 | 部署承载生产流量，希望审查备份、恢复、身份验证、TLS、升级或回滚流程 |
| 小型集群部署 | 按照[小型集群契约](https://github.com/durable-workflow/server/blob/main/docs/small-cluster-validation.md)，在无状态负载均衡器后运行两到三个 `%%artifact.serverDockerHubImage%%` 原生副本，使用一个共享的外部 MySQL 或 PostgreSQL 数据库、一个存放 Server 外部 payload 对象的共享卷，以及独立扩缩的 Worker | 单个节点不再够用时的 API 和 Worker 横向容量；按照[滚动升级契约](/docs/rolling-upgrades)在同一原生次版本系列内逐个替换副本 | SQLite 集群、多写入方主主数据库、滚动 schema 升级、自托管的无人值守区域故障转移、“五个九”或“零停机”之类的笼统 SLA 承诺，以及在通过[发布证据门槛](#release-evidence-status)之前自助使用单区域高可用故障转移 | 需要跨多台主机进行容量、故障域、发布或恢复规划，或希望声明受门槛约束的单区域高可用行为。 |
| Kubernetes Helm chart | 来自 `oci://ghcr.io/durable-workflow/charts/durable-workflow` 的 [Server 所属 Helm chart](https://github.com/durable-workflow/server/tree/main/k8s/helm/durable-workflow)，配合外部 MySQL 或 PostgreSQL 数据库、ingress 和密钥管理 | 原生 Server 的可重复生产安装及升级路径：一个 Server Deployment 及 Service、探针和策略资源。Chart 6.0.0 已移除 `runtime=php`；PHP 2.x 安装需先在 Chart 5.x 上迁移到原生 Server | 捆绑持久化、提供商托管基础设施、双活多区域、自定义 operator，以及在[发布证据门槛](#release-evidence-status)通过前自助单区域高可用故障转移 | 需要提供商特定架构、容量、恢复，或超出 chart 已发布 values 契约的变更 |
| 主备多区域评估 | 每区域一个已验证单节点或小型集群部署，加主区域到备用区域的异步数据库复制，以及已审查的故障转移/回切手册 | 支持团队指导下的区域灾难恢复架构评估和环境特定演练 | 已验证的自助契约、双活多区域、自动或无人值守区域故障转移、同步跨区域复制（RPO=0）、跨区域活动可见性或联合搜索，或引擎强制的区域固定任务队列路由轴 | 在生产中依赖跨区域复制、故障转移、回切、RPO 或 RTO 之前 |
| 由支持主导的拓扑 | 针对您环境审查过的设计 | 自托管的主备或主主多区域、无人值守区域故障转移、写入方之间 RPO=0 的复制、定制安全与网络、私有 SLO、自定义 overlay、迁移规划 | 复制粘贴式的自助运维 | 拓扑本身就是产品风险的一部分。 |

公开发行版有意针对本地开发、单节点生产环境和小型集群进行优化。Helm chart 是已经运维 Kubernetes 的团队所用的 Kubernetes 路径。主备多区域相关资料是由支持主导的评估指南（参见[主备多区域](#activepassive-multi-region)），而不是经过验证的自助契约。单区域高可用故障转移——托管数据库故障转移、丢失 API 节点或 Worker，以及区域内所有 API 节点重启——在确切版本证据门槛关闭期间仍由支持主导（参见[单区域高可用与故障转移](#single-region-high-availability-and-failover)）。对于自托管服务器，主主多区域、自动区域故障转移以及特定提供商的托管 Kubernetes 验证仍由支持主导，因为它们取决于您在数据库、存储、网络、安全、执行进程和升级方面的选择。已发布的 Helm chart 是在同样由运维人员管理的边界内的自助打包路径。商业支持模式请参见[支持边界](/docs/support)。

## 生产恢复交付物 {#production-recovery-deliverables}

称某个拓扑“生产就绪”，意味着发布该拓扑的恢复资料包，而不只是启动容器。将最新证据与部署命令保存在同一本运维手册中：

| 路径 | 最低限度的已发布恢复资料包 |
| --- | --- |
| 单节点生产 | 备份计划、固定镜像或摘要、env/配置快照位置、最大可接受恢复滞后，以及最近成功恢复演练时间戳和验证证据。 |
| 小型集群部署 | 单节点资料包，加上丢失 API 节点、Worker 节点、共享 payload 卷或共享数据库时的预期影响；恢复后重新注册 Worker 的步骤；以及当前版本记录在案的滚动升级或全停机升级方式。 |
| Kubernetes Helm chart | 集群资料包，加 chart 版本、values 修订、镜像摘要、集群特定 ingress 和密钥负责方，以及最近 chart 升级/回滚演练。 |
| 单区域高可用评估（证据门槛关闭期间由支持主导） | 集群或 Helm 资料包，加上托管数据库故障转移、API 节点丢失、Worker 丢失以及所有 API 节点重启的演练证据，每项都在[单区域高可用契约](#single-region-high-availability-and-failover)公布的恢复目标内完成，且没有丢失已确认的写入。 |
| 主备多区域评估（支持团队指导） | 每区域资料包，加数据库复制和隔离设计、测得复制滞后、操作人员负责的 RPO/RTO、提升和回切手册，以及环境特定演练证据。 |

如果无法随时提供该资料包，在恢复契约成文并完成演练前应将环境视为预发布。[操作运行边界](/docs/operator-operating-envelope)定义这些资料包必须遵循的恢复顺序、验证过程和演练频率。

## 安全、数据与审计状况 {#security-data-and-audit-posture}

自托管 Durable Workflow 部署的大多数安全控制继承自你运维的环境。将以下事实与镜像标签、迁移计划和恢复证据放在同一发布或运维资料包中：

| 方面 | 如实的发布说明 |
| --- | --- |
| 数据处理 | 工作流参数、结果、历史、memo、搜索属性、可见性标签、命令上下文、审计行、异常消息和操作人员备注都可能包含客户应用数据。[工作流 ID](./defining-workflows/workflow-id.md#ids-are-visible-metadata)、搜索属性和标签是操作人员可见的元数据，不是密钥存储。工作流 ID 保持明文，不受负载编解码器保护。 |
| 加密 | 每个生产 HTTP 接口均使用 TLS，并为 Server 的每个角色（包括迁移任务）配置[数据库 TLS](./polyglot/server-config-reference.md#database-tls)。静态加密来自数据库、对象存储、文件系统、队列、缓存和密钥管理器。工作流软件包与 Server 不自动加密每个负载字段。 |
| 合规 | 开源软件包和自托管 Server 提供控制措施及审计证据，本身不构成合规认证。SOC 2、HIPAA、PCI、ISO 或 FedRAMP 等声明属于你自己的合规计划。 |
| 审计日志 | 工作流命令、计划审计事件、历史导出元数据和服务调用记录提供持久操作证据。除非自行添加相应组件，否则它们不是完整 SIEM、DLP 系统、不可变外部账本或法律保全系统。 |
| 支持 | 本页记录按角色限定权限的凭据、TLS 终止、备份、恢复演练和范围明确的自助拓扑。除非公开文档另有说明，高级身份、mTLS 发布、私有网络、自定义策略引擎、提供商合规和定制拓扑审查均需支持团队指导。 |

必须明确网络状况：

- **Webhook 入口：** 记录公开端点、身份验证方式、重放或幂等策略、超时、负载限制、受信代理头配置和密钥轮换计划。
- **Worker 到后端流量：** 使用 TLS 验证、按角色限定权限的 Worker 凭据和命名空间头；Worker 跨越不可信网络时使用私有网络或 mTLS；轮换不得将操作权限授予 Worker 令牌。
- **操作接口：** 将 Waterline、独立 Server 操作 API、CLI 自动化端点和自定义管理面板置于已验证会话或按角色限定权限的服务凭据之后，为浏览器会话提供 CSRF 保护，并记录代理/TLS 边界。

## 已发布镜像 {#published-images}

自托管 Server 部署使用已发布镜像：

- Docker Hub：`%%artifact.serverDockerHubImage%%`
- GitHub Container Registry：`%%artifact.serverGhcrImage%%`
- 摘要固定：`durableworkflow/server@sha256:...` 或 `ghcr.io/durable-workflow/server@sha256:...`

可变标签仅用于本地实验。生产 env 文件应固定具体版本标签或摘要，让升级和回滚步骤可审计。原生发布的主版本号为 3；滚动标签 `3` 和 `latest` 会随每个新的原生发布移动，`2` 则停留在最后一个 PHP 2.x 发布。

## 本地开发和内部非生产环境 {#local-development-and-internal-non-production}

需要无需源码的栈（原生 Server 和 MySQL）时，使用已发布镜像 Compose 配方。从所选发布获取该文件，并用 `DW_SERVER_IMAGE` 固定镜像：

```bash
curl -fsSLO %%artifact.serverComposeUrl%%

export %%artifact.serverImageEnv%%
export DW_AUTH_TOKEN=dev-token

docker compose -f docker-compose.published.yml up -d --wait
```

未设置 `DW_AUTH_TOKEN` 时，Compose 会拒绝启动。该文件仅在 `127.0.0.1:8080` 上发布 API，不发布 MySQL。如需远程访问，请将 `SERVER_BIND_ADDRESS` 设为受保护的私有网络接口。

验证 API、就绪状态、集群发现和 Worker 注册：

```bash
curl http://localhost:8080/api/health
curl http://localhost:8080/api/ready
curl -H "Authorization: Bearer $DW_AUTH_TOKEN" \
  http://localhost:8080/api/cluster/info

curl -X POST http://localhost:8080/api/worker/register \
  -H "Authorization: Bearer $DW_AUTH_TOKEN" \
  -H "Content-Type: application/json" \
  -H "X-Namespace: default" \
  -H "X-Durable-Workflow-Protocol-Version: 1.0" \
  -d '{"worker_id":"compose-worker","task_queue":"compose","runtime":"python"}'
```

此路径适用于开发和内部预发布，但不是生产安全边界：示例使用一个共享令牌、默认服务密码、本地命名卷，且没有 TLS。

## 单节点生产 {#single-node-production}

使用同一个 Compose 产物，将生产配置保存在版本控制之外：

```env
%%artifact.serverImageEnv%%
SERVER_PORT=8080
# Loopback by default. Use a protected private interface for the reverse proxy.
SERVER_BIND_ADDRESS=127.0.0.1

DB_DATABASE=durable_workflow
DB_USERNAME=workflow
DB_PASSWORD=replace-with-random-password
DB_ROOT_PASSWORD=replace-with-random-root-password

DW_AUTH_DRIVER=token
# Required. Native accepts the shared token for every role; keep it secret.
DW_AUTH_TOKEN=replace-with-random-shared-token
DW_WORKER_TOKEN=replace-with-worker-token
DW_OPERATOR_TOKEN=replace-with-operator-token
DW_ADMIN_TOKEN=replace-with-admin-token
```

原生 Server 要求设置 `DW_AUTH_TOKEN`，并且在 `DW_AUTH_BACKWARD_COMPATIBLE=false` 时拒绝启动，因此无法禁用共享令牌。请像对待 admin 令牌一样保护它，并为 Worker 和应用分配权限更窄、按角色限定的令牌。

使用该 env 文件启动：

```bash
docker compose --env-file durable-workflow.prod.env \
  -f docker-compose.published.yml up -d --wait
```

按生产服务运维主机：

- 在 API 容器前的反向代理中配置 TLS、公开路由、请求日志和 IP 允许列表。
- 不要公开暴露 MySQL。
- Worker 使用 `DW_WORKER_TOKEN`，应用和操作流量使用 `DW_OPERATOR_TOKEN`，命名空间与管理工作使用 `DW_ADMIN_TOKEN`。
- 每次镜像升级前备份 MySQL 卷，并定期备份；它是持久工作流历史的事实来源。`server_storage` 卷保存 Server 的本地外部负载对象：请与 MySQL 一起备份，因为一个恢复点需要两者。参见[自托管备份与恢复流程](https://github.com/durable-workflow/server/blob/main/docs/self-hosted-backup-and-restore.md)。
- 将确切 env 文件、镜像标签或摘要和数据库备份保存在一起，用于恢复。

升级顺序：

1. 备份 MySQL 和 `server_storage`，记录当前镜像引用。
2. 仅修改 `DW_SERVER_IMAGE`。
3. 使用 `docker compose --env-file durable-workflow.prod.env -f docker-compose.published.yml pull` 拉取新镜像。
4. 运行 `docker compose --env-file durable-workflow.prod.env -f docker-compose.published.yml up -d --wait`。
5. 切换外部流量前，确认 `/api/ready`、`/api/cluster/info` 和 Worker 注册。

原生 Server 在启动时检查其数据库模式。同一原生次版本线内的补丁发布保持模式不变，因此只需更换镜像。发布说明中宣布模式变更的版本还需要运行镜像的 `schema-upgrade` 命令，须在备份数据库后、所有 Server 都已停止时执行。Server 参考文档的[官方镜像 + Compose](https://github.com/durable-workflow/server/blob/main/docs/server-reference.md#official-image--compose)部分维护最新命令级 Compose 示例。

### 升级到 Server 3.10.0 {#native-schema-upgrade-3-10}

原生 3.10.0 要求从 3.9.x 显式执行增量 schema 升级。

| 后端 | 从 3.9.x 的 schema 迁移 |
|---|---|
| SQLite | 13 → 14 |
| PostgreSQL | 14 → 15 |
| MariaDB | 14 → 15 |
| MySQL | 15 → 16 |

停止所有 Server 副本，保持数据库运行，并备份数据库及外部 payload 存储。选择 3.10.0 镜像，运行一次该镜像的 `schema-upgrade`，然后以同一版本重启所有副本。检查 readiness、报告版本和 Worker 注册。启动不会自动升级旧 schema。更早版本还需执行中间步骤。[已发布的 3.10.0 升级说明](https://github.com/durable-workflow/server/releases/tag/3.10.0#upgrade-and-rollback)提供 Compose 命令。Worker protocol 1.20 和 control plane 2 不变。

可空的调度摘要不会从旧 action 数组回填。已有调度保持 unavailable，直到负责该数据的状态转换记录有效摘要；参见[调度摘要权威](./polyglot/server-api-reference.md#schedule-dispatch-summary)。MySQL 和 MariaDB 可继续中断的升级；SQLite 和 PostgreSQL 在事务中执行。回退到旧二进制必须恢复升级前的数据库与存储备份。不要让旧二进制使用新 schema。

### 升级到 Server 3.9.2 {#native-schema-upgrade-3-9}

从 native 3.8.x 或更早版本升级时，所有后端都必须升级 schema。Server 3.9.1 添加空的 `dw_command_intents` 表：

| 后端 | 从 3.8.x 开始的 schema 迁移 |
|---|---|
| SQLite | 12 → 13 |
| PostgreSQL | 13 → 14 |
| MariaDB | 13 → 14 |
| MySQL | 14 → 15 |

停止所有 Server 副本，保持数据库运行，备份数据库和 Server 存储，然后选择并拉取 3.9.2 镜像。在以相同版本重启所有副本前，用该镜像运行一次 `schema-upgrade`。Server 不会在启动时升级已有 schema：旧 schema 会被 `native_schema_upgrade_required` 拒绝。重启后检查 readiness、报告的版本和 Worker 注册。[经过验证的 3.9.2 发布说明](https://github.com/durable-workflow/server/releases/tag/3.9.2#upgrade-and-rollback)提供无需 checkout 源码的 Compose 命令。

MySQL 和 MariaDB 可继续被中断的升级；SQLite 和 PostgreSQL 在事务中应用此步骤。回退到 3.8.x 必须恢复备份：3.8.0 会以 `native_schema_newer_than_binary` 拒绝升级后的数据库。从 3.9.0 或 3.9.1 升级不需要额外的 schema 步骤：停止副本、备份、选择新镜像、重启并验证 readiness、版本和 Worker 注册。物理 schema 与现有命令/意图行保持不变。回退到 3.9.1 使用同一 schema，但会恢复 Unicode 键/回执元数据缺陷并失去观测文件所有者加固。更早版本的 `schema-upgrade` 还会应用之前的步骤，包括适用的 [3.7 JSON 重建](#native-schema-upgrade-3-7)。Worker protocol 1.20 和 control plane 2 保持不变。

### 升级到 Server 3.8.0 {#native-schema-upgrade-3-8}

Server 3.8.0 在每种后端上都需要 native 架构升级。它新增一张仅 native 使用的表 `dw_task_queue_pauses`，创建时为空：

| 后端       | 架构    |
|------------|---------|
| SQLite     | 11 → 12 |
| PostgreSQL | 12 → 13 |
| MariaDB    | 12 → 13 |
| MySQL      | 13 → 14 |

该步骤只创建这张表，不改写任何行，几秒钟即可完成。Server 从不在启动时升级其架构：在早期架构上启动的 Server 3.8.0 会以 `native_schema_upgrade_required` 拒绝启动。对于单节点 Compose 部署：

1. 停止 Server，保持 MySQL 运行：

   ```bash
   docker compose --env-file durable-workflow.prod.env \
     -f docker-compose.published.yml stop server
   ```
2. 备份 MySQL 和 `server_storage`，并记录当前镜像引用。此备份是回到 3.7.x 的唯一途径。
3. 将 `DW_SERVER_IMAGE` 改为 3.8.0 镜像，拉取该镜像，并运行一次 `schema-upgrade`：

   ```bash
   docker compose --env-file durable-workflow.prod.env \
     -f docker-compose.published.yml pull server
   docker compose --env-file durable-workflow.prod.env \
     -f docker-compose.published.yml run --rm --no-deps server schema-upgrade
   ```

   在 MySQL 上从 3.7.x 升级时，它报告 `"from_schema_version":13,"schema_version":14,"status":"upgraded"`。在已是最新的数据库上再次运行时，它报告 `"status":"current"`。
4. 使用 `docker compose --env-file durable-workflow.prod.env -f docker-compose.published.yml up -d --wait` 启动 Server，然后确认 `/api/ready`、`/api/cluster/info`（`version` 为 `3.8.0`）和 Worker 注册。

如果多个 Server 共用一个数据库，请在步骤 3 之前停止所有 Server，之后再全部以 3.8.0 启动。在 MySQL 和 MariaDB 上，再次运行 `schema-upgrade` 时，被中断的升级会继续进行；SQLite 和 PostgreSQL 在一个事务中完成升级。回滚到 3.7.x 需要备份：3.7.0 Server 会以 `native_schema_newer_than_binary` 拒绝已升级的数据库。Worker 协议仍为 `1.20`，控制平面仍为版本 `2`。

从更早的版本升级时，3.8.0 镜像的 `schema-upgrade` 会在同一次运行中应用所有早期步骤。在 MySQL 上从 3.5.x 或 3.6.x（架构 12）升级时，这包括 [3.7.0 JSON 重建](#native-schema-upgrade-3-7)，每百万行历史记录约需 2 分钟停机时间。从 3.4.x 或更早版本升级时，还包括 [3.5.0 架构步骤](#native-schema-upgrade-3-5)。

在 MySQL、MariaDB 和 PostgreSQL 上，每个连接池连接现在最多缓存 200 条预处理语句。在 MySQL 上，所有客户端的预处理语句都计入服务器级的 `max_prepared_stmt_count`（默认 16382）。每个 native 节点有 4 个连接池连接，因此 `nodes × 4 × 200` 加上其他客户端的语句数不得超过该上限；默认配置的 MySQL 服务器约可容纳 20 个 native 节点。如需更多，请提高 `max_prepared_stmt_count`，或通过 `DW_NATIVE_DB_STATEMENT_CACHE_CAPACITY`（或 `DB_URL` 中的 `statement-cache-capacity`）减小缓存，取值为 0 到 4095 的整数。值无效或同时给出两个不同的值时，Server 会拒绝启动。`SHOW GLOBAL STATUS` 中的 `Prepared_stmt_count` 报告当前用量。

Server 3.8.0 还允许运维人员暂停和恢复单个任务队列上的活动分派，并通过 `capabilities.task_queue_activity_dispatch_pause` 公布该能力（见 [3.8.0 发布说明](https://github.com/durable-workflow/server/releases/tag/3.8.0)）。native redrive 现在会以原始负载和时间复用失败步骤之前记录的副作用和版本标记。

### 升级到 Server 3.7.0 {#native-schema-upgrade-3-7}

Server 3.7.0 以精确文本形式存储 MySQL JSON 文档，因此双精度浮点数会保留每一位数字。只有 MySQL 发生变化：其 native 架构从 12 升到 13，36 张表中的 75 个 `json` 列变为带有强制 `json_valid` 检查的 `LONGTEXT`（`utf8mb4_bin`），每张表执行一条 `ALTER TABLE`。已存储的文档保持 MySQL 先前的呈现形式。在 MySQL 架构 12 上启动的 Server 3.7.0 会以 `native_schema_upgrade_required` 拒绝启动。

MariaDB 和 PostgreSQL 保持在架构 12，SQLite 保持在 11，因此这些数据库上的 3.5.0 或 3.6.0 数据库可以原样在 3.7.0 上运行：只需修改 `DW_SERVER_IMAGE`，并按照上文的升级顺序操作。回滚到 3.6.0 只是更换镜像。从 3.4.x 或更早版本升级时，每种数据库还需要执行 [3.5.0 架构步骤](#native-schema-upgrade-3-5)；请使用 3.7.0 镜像运行它，其 `schema-upgrade` 也会一并应用早期步骤。

在 MySQL 上，Server 在整个升级期间处于停机状态。在 2 个 CPU、默认缓冲池的 MySQL 8.0 上实测，每百万行历史记录约需 2 分钟。对于单节点 Compose 部署：

1. 停止 Server，保持 MySQL 运行：

   ```bash
   docker compose --env-file durable-workflow.prod.env \
     -f docker-compose.published.yml stop server
   ```
2. 备份 MySQL 和 `server_storage`，并记录当前镜像引用。此备份是在 MySQL 上回到 3.6.0 的唯一途径。
3. 将 `DW_SERVER_IMAGE` 改为 3.7.0 镜像，拉取该镜像，并运行一次 `schema-upgrade`：

   ```bash
   docker compose --env-file durable-workflow.prod.env \
     -f docker-compose.published.yml pull server
   docker compose --env-file durable-workflow.prod.env \
     -f docker-compose.published.yml run --rm --no-deps server schema-upgrade
   ```

   在 MySQL 上，它会输出升级前后的架构版本，例如 `"from_schema_version":12,"schema_version":13,"status":"upgraded"`。在已是最新的数据库上再次运行时，它报告 `"status":"current"`。
4. 使用 `docker compose --env-file durable-workflow.prod.env -f docker-compose.published.yml up -d --wait` 启动 Server，然后确认 `/api/ready`、`/api/cluster/info`（`version` 为 `3.7.0`）和 Worker 注册。

再次运行 `schema-upgrade` 时，被中断的升级会逐表继续。在 MySQL 上回滚到 3.6.0 需要备份：3.6.0 Server 会以 `native_schema_newer_than_binary` 拒绝已升级的数据库。Worker 协议仍为 `1.20`，控制平面仍为版本 `2`。

Server 3.7.0 还改变了 native redrive（见 [3.7.0 发布说明](https://github.com/durable-workflow/server/releases/tag/3.7.0)）：启动时设置的备忘录和搜索属性会传递给后继运行，`describe` 会报告 `actions.can_redrive` 和 `actions.redrive_blocked_reason`。

### 升级到 Server 3.5.0 {#native-schema-upgrade-3-5}

Server 3.5.0 新增一张仅用于 native 的表 `dw_run_command_contracts`。native 架构在 MySQL、MariaDB 和 PostgreSQL 上从 11 升到 12，在 SQLite 上从 10 升到 11。升级只创建该表及其索引，不改写任何行。Server 3.4.x 与 3.3.x 的架构相同，因此从 3.3.x 或 3.4.x 升级只有这一个架构步骤。在旧架构上启动的 Server 3.5.0 会以 `native_schema_upgrade_required` 拒绝启动。

对于单节点 Compose 部署：

1. 停止 Server，保持 MySQL 运行：

   ```bash
   docker compose --env-file durable-workflow.prod.env \
     -f docker-compose.published.yml stop server
   ```
2. 备份 MySQL 和 `server_storage`，并记录当前镜像引用。此备份是回到 3.4.x 的唯一途径。
3. 将 `DW_SERVER_IMAGE` 改为 3.5.0 镜像，拉取该镜像，并运行一次 `schema-upgrade`：

   ```bash
   docker compose --env-file durable-workflow.prod.env \
     -f docker-compose.published.yml pull server
   docker compose --env-file durable-workflow.prod.env \
     -f docker-compose.published.yml run --rm --no-deps server schema-upgrade
   ```

   它会输出升级前后的架构版本，例如 `"from_schema_version":11,"schema_version":12,"status":"upgraded"`。在已是最新的数据库上再次运行时，它报告 `"status":"current"`。
4. 使用 `docker compose --env-file durable-workflow.prod.env -f docker-compose.published.yml up -d --wait` 启动 Server，然后确认 `/api/ready`、`/api/cluster/info`（`version` 为 `3.5.0`）和 Worker 注册。

在 MySQL 和 MariaDB 上，再次运行 `schema-upgrade` 即可继续被中断的升级。回滚到 3.4.x 需要备份：3.4.x Server 会以 `native_schema_newer_than_binary` 拒绝已升级的数据库。从 3.0.x 到 3.2.x，同一命令也会应用下一节所述的早期步骤。Worker 协议仍为 `1.20`，控制平面仍为版本 `2`。

正在运行的工作流有哪些变化，请见 [3.5.0 发布说明](https://github.com/durable-workflow/server/releases/tag/3.5.0)：在 worker 注册前启动的运行，其 update 现在会绑定该 worker 的契约而不再被拒绝；支持带历史后缀的 sticky execution；维护循环每分钟清理过期运行。

### 从 Server 3.0.x 升级到 3.3.2 {#native-schema-upgrade-3-0-to-3-3}

以下是早期的架构步骤。如果从 3.0.x 直接升级到 3.5.0，请在第 3 步使用 3.5.0 镜像：它的 `schema-upgrade` 会一并应用这些步骤和 3.5.0 的步骤，下面关于 PostgreSQL 索引构建和 MySQL 续做的说明仍然适用。

从 3.0.x 到 Server 3.3.2 跨越三个次版本，并会变更原生数据库模式。在 MySQL、MariaDB 和 PostgreSQL 上，模式版本从 8（3.0.x 和 3.1.0）经 10（3.2.0）升至 11（3.3.0 至 3.3.2）。在 SQLite 上，模式版本从 8 升至 10。Server 从不在启动时升级其数据库模式：在版本 8 的数据库上启动 3.3.2 会以 `native_schema_upgrade_required` 拒绝启动，因此仅修改 `DW_SERVER_IMAGE` 会使新 Server 无法启动。3.3.2 镜像的 `schema-upgrade` 命令可将版本 8 的数据库直接升级。[3.3.0 升级说明](https://github.com/durable-workflow/server/blob/3.3.2/docs/releases/3.3.0.md#upgrade)描述了这一步骤，Helm chart 的 [Chart 1.1.0 / Server 3.3.2 说明](%%artifact.helmChartUpgradeUrl%%#chart-110--server-332-native)列出了各模式升级步骤以及从 3.0.5 到 3.3.2 的运行时变更。

对于单节点 Compose 部署：

1. 停止 Server，保持 MySQL 运行：

   ```bash
   docker compose --env-file durable-workflow.prod.env \
     -f docker-compose.published.yml stop server
   ```
2. 备份 MySQL 和 `server_storage`，并记录当前镜像引用。此备份是回到 3.0.x 的唯一途径。
3. 将 `DW_SERVER_IMAGE` 改为 3.3.2 镜像，拉取该镜像，并运行一次 `schema-upgrade`：

   ```bash
   docker compose --env-file durable-workflow.prod.env \
     -f docker-compose.published.yml pull server
   docker compose --env-file durable-workflow.prod.env \
     -f docker-compose.published.yml run --rm --no-deps server schema-upgrade
   ```

   该命令会输出后端以及升级前后的模式版本，例如 `"from_schema_version":8,"schema_version":11,"status":"upgraded"`。在模式已是最新的数据库上，它只校验模式。
4. 使用 `docker compose --env-file durable-workflow.prod.env -f docker-compose.published.yml up -d --wait` 启动 Server，然后确认 `/api/ready`、`/api/cluster/info`（`version` 为 `3.3.2`）和 Worker 注册。

- **PostgreSQL：** 版本 10 和 11 的步骤使用普通 `CREATE INDEX` 构建索引，在构建完成前会阻塞对 `workflow_tasks` 的写入。如果 `workflow_tasks` 表很大，请为此规划停机时间。
- **MySQL 和 MariaDB：** 在这些数据库上 DDL 会自行提交，因此升级会在完成前将数据库标记为升级中，在此期间每个 Server 都会以 `native_schema_upgrade_incomplete` 拒绝该数据库。如果升级中断，请再次运行 `schema-upgrade` 以继续完成。
- **回滚需要备份。** 不存在模式降级。3.0.x Server 会以 `native_schema_newer_than_binary` 拒绝已升级的数据库。要回退，请恢复第 2 步中的备份（这会丢弃备份之后写入的所有内容），然后启动 3.0.x 镜像。

Worker 协议保持为 `1.20`，控制平面保持为版本 `2`。

## 小型集群部署 {#small-clustered-deployments}

添加第二个节点之前，请逐项完成[多节点检查清单](./multi-node-checklist.md)。

小型集群是对单节点模型的适度扩展。每个原生 Server 副本都在一个进程中运行 API 和维护任务，因此集群中没有 bootstrap 任务、队列 Worker、调度器或 Redis。自助契约有意保持精简，Server 仓库连同其 CI 测试框架一起将其记录在[小型集群契约](https://github.com/durable-workflow/server/blob/main/docs/small-cluster-validation.md)中：

- 在无状态的 L4 或 L7 负载均衡器后运行 2 至 3 个原生 Server 副本。健康检查、就绪检查、集群发现、Worker 注册、工作流任务轮询及其完成都必须在没有粘性会话的情况下工作。
- 使用一个共享的外部 MySQL 或 PostgreSQL 数据库保存持久历史。SQLite 仅用于单节点，不是集群的持久化后端。
- 在第一个副本启动前，使用镜像的 `schema-bootstrap` 命令准备一次 schema，与 [`docker-compose.published.yml`](%%artifact.serverComposeSourceUrl%%) 中的 `schema-plan` 服务相同。副本在启动时检查 schema，并拒绝需要升级的数据库。
- 为每个副本在 `/app/storage` 挂载同一个共享卷来存放外部 payload 对象，并将其与数据库一起备份。
- 外部 SDK Worker 独立于 API 节点扩缩。Worker 可以运行在独立的主机或进程上，但应连接负载均衡后的 API 端点，而不是固定节点。
- 将负载均衡器接到 `GET /api/ready`，而不仅仅是 `/api/health`。
- 为每个版本选择发布方式。同一原生次版本系列内的补丁版本保持 schema 不变，因此可以按照[滚动升级契约](/docs/rolling-upgrades)逐个替换副本。如果版本说明宣布了 schema 变更，则需要全停机升级：停止所有副本，备份数据库和 payload 卷，执行一次 `schema-upgrade`，然后用新镜像启动副本。
- 将数据库和 payload 卷视为主要故障域。Server 容器可以替换，持久化层则不能。

所有副本应使用相同的认证令牌、相同的镜像、相同的 payload 编解码器配置、相同的数据库连接和相同的 payload 卷。为每个副本设置唯一的 `DW_SERVER_ID`，以便日志和 payload 发现能够区分节点。

不受支持的边界是明确的：SQLite 集群、多写入方主主数据库、滚动 schema 升级、自托管的无人值守区域故障转移，以及“五个九”或“零停机”之类的笼统 SLA 承诺，在依赖之前都需要单独验证或由支持主导的设计。主备多区域指南同样是由支持主导的评估资料；参见下文的[主备多区域](#activepassive-multi-region)。单区域高可用故障转移——托管数据库故障转移、丢失 API 节点或 Worker，以及区域内所有 API 节点重启——在通过发布证据门槛之前是由支持主导的评估契约；引擎恢复目标、故障转移期间的就绪规则以及开启该门槛所需的证据，请参见[单区域高可用与故障转移](#single-region-high-availability-and-failover)。

如果团队对虚拟机、网络、数据库、共享存储、备份和负载均衡器已经有清晰的模型，这条路径就是自助的。如果需要在这些边界、容量、发布顺序或恢复流程上获得帮助，则转为由支持主导。

## Worker 长轮询的超时预算 {#worker-long-poll-timeout-budgets}

健康的 Worker 轮询可能一直保持静默，直到服务端等待结束。Worker HTTP 客户端、出口代理、服务网格、公网负载均衡器、ingress 以及 API 前的每一级反向代理，都必须容许这段静默。Worker 轮询经过共享 API ingress；单独部署 matching 角色不会绕过这些节点。

| 预算 | 限制的范围 |
| --- | --- |
| 服务端轮询时长 | 等待任务到返回空响应的时间。请求中的 `timeout_seconds` 覆盖 `DW_WORKER_POLL_TIMEOUT`。该变量是省略请求字段时的默认值，不是 SDK 轮询的上限。协议允许最多 60 秒。 |
| 客户端连接 / 连接池超时 | 建立连接或从连接池获取连接。这些阶段不必持续整个静默轮询时段。 |
| 客户端读取 / 总超时 | 等待响应字节，或在传输层支持总时限时约束整个操作。应在服务端等待时长之外留出连接、调度和响应余量。读取超时可能只计算数据块之间的静默，而非整个请求。 |
| 中间节点 idle / upstream read / 请求超时 | 每一跳的所有活动请求限制，都必须容许正常静默轮询及其响应。请求之间的空闲连接 keepalive 是另一种限制。 |
| 关闭 / 调用方截止时间 | Worker 关闭预算和调用方或查询的原始权限期限仍是硬性边界。在边界内取消或排空，不要因代理或重试延长查询期限。 |

请核对已安装 SDK 的计算方式。下述已验证 Python 版本对正数等待最多请求服务端等待 60 秒，并为 HTTP 各阶段至少增加五秒余量。Worker 默认轮询为 35 秒，通常对应 40 秒的 HTTP 阶段超时。30 秒的中间节点读取限制因此可能中断正常默认轮询。PHP 和 Rust 有各自的默认值和重试策略；Python 的余量或 gRPC keepalive 配置都不是通用规则。参见 [PHP](https://php.durable-workflow.com/)、[Python](https://python.durable-workflow.com/)、[Rust](https://rust.durable-workflow.com/) SDK 指南及[任务 matching 参考](./polyglot/task-matching-dispatch.md)。

PHP SDK **3.2.0** 的普通控制平面 `Client` 调用不提供默认 HTTP 总期限，见[已验证的 PHP #203 超时缺口](https://github.com/durable-workflow/sdk-php/issues/203)。请为这些调用配置有界 HTTP 客户端，并保留调用方原始截止时间。Worker 轮询超时并不限制所有 SDK 请求。

PHP SDK **3.4.0 或更新版本**为 SDK 自有传输的普通控制 HTTP 请求增加**默认 60 秒总期限**；可用至少 `0.001` 秒的有限数值 `requestTimeoutSeconds` 配置。这些 SDK 自有请求的超时携带 `reason=request_timeout` 和 `status=0`。SDK 只尝试一次：超时的变更可能已经被接受，重发前应检查原始身份及结果。注入的客户端/传输保留自身超时策略，不能与此选项同时使用。每请求的期限不替代 worker 长轮询、payload 传输或工作流/调用方期限。请检查 `composer.lock`：此最低版本不改变所选安装组合。参见 [HTTP 客户端配置](https://php.durable-workflow.com/getting-started/client-setup/) 和[普通安装 3.4.0 验收](https://github.com/durable-workflow/sdk-php/issues/203#issuecomment-6363909756)。

### 已验证的短轮询示例 {#verified-poll-timeout-example}

隔离验证使用已发布的 Python SDK **2.9.0**、PHP Server **2.11.0** 和 Nginx **1.30.5**，任务队列为空。两个验证单元均保持 **3 秒** SDK 轮询、**8 秒** HTTPX connect/read/write/pool 超时，以及 **10 秒**调用方外层期限。仅改变 Nginx 的 upstream 读取超时：

| 中间节点配置 | 实际响应 |
| --- | --- |
| `proxy_read_timeout 1s` | Nginx 等待 upstream 响应头约一秒后返回 HTTP **504**，SDK 抛出 `ServerError`。 |
| `proxy_read_timeout 8s` | 正常静默轮询约三秒后返回 HTTP **200**、`task: null` 和 `poll_status: empty`。 |

两个单元都故意将服务端默认等待设为一秒，请求显式指定的三秒仍然生效。HTTP 重试限制为一次尝试，以暴露首次失败。这是功能性超时示例，不是容量或生产规模测量。[#267 验证记录](https://github.com/durable-workflow/durable-workflow.github.io/issues/267)包含精确镜像、请求和代理日志。

使用 Nginx 时，在现有 Worker 轮询 location 中设置合适的 upstream 读取预算。下面的八秒仅属于这个三秒轮询示例：

```nginx
proxy_connect_timeout 2s;
proxy_read_timeout 8s;
```

[Nginx 在两次 upstream 读取之间计算 `proxy_read_timeout`](https://nginx.org/en/docs/http/ngx_http_proxy_module.html#proxy_read_timeout)。[HTTPX 区分连接、读取、写入和连接池超时](https://www.python-httpx.org/advanced/timeouts/)，各阶段八秒并非整个请求八秒。需要总期限时，另设明确的外层期限。其他代理和提供商使用不同名称与语义；请用实际 SDK 验证完整路径。调大一处 ingress 限制，不能修复另一跳更短的限制。

### 重启 Worker 前先诊断响应 {#diagnose-poll-disconnects}

- **正常空轮询：** runtime 成功响应但没有任务。已验证版本的原始响应为 `poll_status: empty`。正常继续轮询。
- **中间节点断连：** 传输异常、连接重置或代理 502/504，可能在服务端正常等待结束前发生。结合 SDK 错误、耗时与代理/upstream 日志判断。readiness 健康、后续轮询成功，都不排除中间节点配置错误。
- **runtime 不可用：** 检查结构化原因及数据库、缓存、准入的 readiness 检查。网关 HTML 错误页不是 runtime 的类型化拒绝。
- **命名空间或轮询准入拒绝：** 检查结构化原因、命名空间/队列及重试延迟，包括 HTTP 429。调大 idle 超时不会增加准入容量，也不会修复授权。

Worker 重连不证明原代理配置健康。确认轮询和任务完成是否实际持续；失败持续时保留错误类别、队列、时间和频率。偶发断连本身不要求重启进程。Python 客户端还可能在 HTTP 超时重试后合成 `poll_status: timeout`；单凭这个值，不能证明 runtime 的空响应穿过了代理。请区分传输重试、活动重试、运行截止时间与查询权限期限。

## SQL 连接预算 {#sql-connection-budgets}

增加 API 副本或在[滚动升级](/docs/rolling-upgrades)中让新旧进程重叠运行前，先规划数据库会话预算。
即使 CPU 仍有余量，数据库也可能达到连接上限。这与写入/commit 延迟、HTTP 请求容量和保留数据增长是不同的限制。

### 统计所有使用 SQL 的进程 {#count-every-sql-owning-process}

原生 3.x Server 进程最多打开四个数据库连接，`schema-bootstrap`、`schema-upgrade` 或接管命令在运行期间还会再打开一个。请按副本数最多时为每个原生 Server 副本预留四个会话，包括发布过程中在移除旧副本之前新增的副本，再加上以下客户端：

| 角色 | 需要统计的内容 |
| --- | --- |
| Server 副本 | 在计划的最大重叠期间，每个运行中的新旧副本各四个会话。 |
| Schema 与运维工具 | `schema-bootstrap`、`schema-upgrade`、接管、备份、监控，以及可能与部署重叠的交互式 SQL 客户端。有意并发运行的命令要单独计算。 |
| SDK 客户端和 Worker | 通常没有直连 Server 数据库的会话，因为服务模式下的 Go、PHP、Python、Rust 和 TypeScript SDK 使用 HTTP。只有当您的活动代码或其他应用代码确实连接该数据库时，才需要加上这些连接。 |

### 保守的滚动升级预算示例 {#a-conservative-rolling-upgrade-example}

这是一个规划示例，**不是实测容量**。假设数据库限制为 120 个客户端会话，其他应用占用 10 个，另有 15 个保留给恢复和管理访问，剩下 95 个供此部署使用。

| 峰值重叠 | 计算 | 计划会话数 |
| --- | --- | ---: |
| Server 副本，含一个额外的发布副本 | `(3 + 1) × 4` | 16 |
| Schema 命令 | `1 × 1` | 1 |
| 备份、监控和其他已批准工具 | 明确分配 | 4 |
| **部署小计** | | **21** |
| 部署未分配余量 | `95 − 21` | 74 |

固定连接池让原生 Server 的会话数保持在较低水平，因此上限很少由副本数本身决定。在更改副本数、发布额外副本或共享数据库的工具时，请重新计算预算，并记住同一数据库服务器上的其他应用也计入同一上限。提高 `max_connections` 还需要复核数据库内存和负载。

### 观察并执行预算 {#observe-and-enforce-the-budget}

1. 记录数据库的实际连接上限、外部客户端和预留的恢复访问。明确 API 副本与进程的上限以及发布时的额外副本数。把重叠的副本代次和工具都计算在内。
2. 在使用完全相同的已发布镜像和配置的隔离副本上，测量空闲时、持有轮询期间、完成真实工作时以及新旧版本有限重叠期间的会话数。包括空闲会话和监控本身。PostgreSQL 提供 `pg_stat_activity`；MySQL 提供 `information_schema.PROCESSLIST`。使用权限范围合适的监控角色，不要导出 SQL 文本或 payload。
3. 按应用用户和数据库，将观测到的会话与声明的每进程分配进行比较。短时间采样只能验证该环境的假设，不能代表饱和上限，也不能保证任意负载。
4. 将会话余量与连接拒绝、事务和提交延迟、锁等待、被持有的 HTTP 请求以及存储增长一起监控。仅凭就绪状态无法证明发布有空闲容量。
5. 接近上限时，减少额外副本，或在启动替代者之前先排空并下线旧的 API 或 Worker 组。保持恢复访问可用，并且只在计划的升级窗口内运行 schema 命令。如果无法安全重叠，请使用文档中的全停机升级。

如果设置了任务队列准入限制，原生 Server 会拒绝启动。`DW_WORKER_LONG_POLL_MAX_CONCURRENT` 和 `DW_QUERY_TASK_POLL_MAX_CONCURRENT` 限制每个节点保持的轮询数量。原生 Server 每个进程四个连接的固定连接池限定了 SQL 会话数；请按任务并发度确定 SDK Worker 的槽位数和 Worker 数量，并为完成、心跳、运维请求和健康检查预留容量。

以可写数据库的直连端点作为基线。连接代理必须针对确切的 Server 版本、连接池模式以及预处理语句、事务边界、会话状态和锁的设置进行验证。已发布的 PgBouncer 验收仅覆盖 PHP Server 2.9.8；在依赖代理之前，请验证您的原生版本、PgBouncer 版本和连接池模式。在接收流量之前，让原生 Server 通过所选端点在启动时检查其 schema。

`GET /api/ready` 会执行一次绑定参数的数据库读取（`bound_read_query`）以及已配置的就绪检查；它明确不验证写入能力。TCP 连接、迁移或就绪响应成功，并不能证明每一项工作流 SQL 操作或提交能力。只读副本不得替代用于认领和持久状态转换的权威写入方。

## 适用于 Kubernetes 的 Helm chart {#helm-chart-for-kubernetes}

Server 仓库负责 [chart 源码和发布指南](https://github.com/durable-workflow/server/tree/main/k8s/helm/durable-workflow)。从 OCI 镜像仓库安装已发布 chart：

```bash
helm install durable-workflow \
  %%artifact.helmChartRepository%% \
  --version %%artifact.helmChartVersion%% \
  --namespace durable-workflow --create-namespace \
  -f my-values.yaml
```

Chart 运行原生 Server：一个 Server Deployment，没有 Worker、调度器、迁移 Job 或 Redis。values 文件必须指向外部 MySQL、MariaDB 或 PostgreSQL 数据库，通过已有 Kubernetes Secret 提供 `DW_AUTH_TOKEN` 和按角色限定权限的令牌，并为环境配置 ingress/TLS。缺少共享 `DW_AUTH_TOKEN` 时 Chart 会拒绝渲染，也不接受 SQLite。原生安装默认运行一个副本；运行多个副本或启用自动扩缩时，必须通过 `native.storage.existingClaim` 指定一个用于外部负载对象的 ReadWriteMany 卷。Chart 不会创建持久化存储或提供商托管基础设施。为了可复现部署，请按摘要固定 Server 镜像。

Chart 6.0.0 已移除 PHP 2.x 运行时。`runtime: php` 和 2.x 镜像标签会拒绝渲染，`runtime` 为空的升级也会拒绝仍在运行 PHP 的发布。已经运行原生 Server 的发布，从 values 中删除 `runtime` 或将其设为 `native` 即可升级到 6.0.0。仍在运行 PHP 的发布需留在 Chart 5.x（5.12.0 是最后一个支持 `runtime: php` 的 Chart），直到迁移到原生 Server：请按照 [PHP 到原生 Server 迁移指南](./polyglot/server.md)和[原生接管运行手册](%%artifact.serverTakeoverRunbookUrl%%)操作，设置 `runtime: native`，然后升级到 Chart 6.0.0。参见 Chart 的 [Chart 6.0.0 说明](%%artifact.helmChartUpgradeUrl%%#chart-600--server-3530-native)。

Chart 1.1.0 将默认镜像从 Server 3.0.5 改为 3.3.2，后者需要执行从 8 到 11 的[原生数据库模式升级](#native-schema-upgrade-3-0-to-3-3)。从 Chart 1.0.x 执行普通 `helm upgrade` 只会更换镜像，新 Pod 会以 `native_schema_upgrade_required` 拒绝启动。请按照 Chart 的 [Chart 1.1.0 / Server 3.3.2 步骤](%%artifact.helmChartUpgradeUrl%%#chart-110--server-332-native)操作：在关闭自动扩缩的情况下将 Server 缩容至零，备份数据库，然后使用 `native.schemaUpgrade.enabled=true` 升级到 Chart 1.1.0。其 `pre-upgrade` 钩子会在新 Pod 启动前运行一次 `schema-upgrade`，且仅在 Helm 的 `lookup` 显示所有 Server 均已停止时运行。Argo CD、Flux 和 `helm template` 渲染会拒绝该钩子；请改用 Chart README 中的手动 Job。`helm rollback` 回到 Chart 1.0.x 修订版本无法让 Server 恢复运行，因为 3.0.x 会拒绝已升级的数据库：请改为恢复备份。

Chart 1.2.0 将默认镜像改为 Server 3.4.0，没有架构变化，因此从 chart 1.1.0 只需普通的 `helm upgrade`。native Pod 还增加了 `preStop` 休眠（`native.preStopSleepSeconds`，默认 5）和 70 秒的终止宽限期。Chart 1.3.0 将默认镜像改为 Server 3.5.0，需要[将架构从 11 升级到 12](#native-schema-upgrade-3-5)：将 Server 缩容到零，备份数据库，使用 `native.schemaUpgrade.enabled=true` 运行 `helm upgrade`（或手动 Job），然后恢复副本数。参见该 chart 的 [Chart 1.3.0 / Server 3.5.0 说明](%%artifact.helmChartUpgradeUrl%%#chart-130--server-350-native)。回到 chart 1.2.0 需要恢复该备份。 Chart 1.4.0 在不改变架构的情况下将默认镜像改为 Server 3.6.0，因此从 chart 1.3.0 升级只需普通的 `helm upgrade`，回退到 1.3.0 也只是更换镜像。请参阅 chart 的 [Chart 1.4.0 / Server 3.6.0 说明](%%artifact.helmChartUpgradeUrl%%#chart-140--server-360-native)。Chart 1.5.0 将默认镜像改为 Server 3.7.0。在 MySQL 上需要[将架构从 12 升级到 13](#native-schema-upgrade-3-7)：将 Server 缩容到零，备份数据库，使用 `native.schemaUpgrade.enabled=true` 运行 `helm upgrade`（或手动 Job），然后恢复副本数。在 MySQL 上回到 chart 1.4.0 需要恢复该备份。在 MariaDB 和 PostgreSQL 上只需普通的 `helm upgrade`，回退也只是更换镜像。请参阅 chart 的 [Chart 1.5.0 / Server 3.7.0 说明](%%artifact.helmChartUpgradeUrl%%#chart-150--server-370-native)。Chart 1.6.0 将默认镜像改为 Server 3.8.0，每种后端都需要[架构升级](#native-schema-upgrade-3-8)：将 Server 缩容到零，备份数据库，使用 `native.schemaUpgrade.enabled=true` 运行 `helm upgrade`（或手动 Job），然后恢复副本数。回到 chart 1.5.0 需要恢复该备份。该 chart 按标签固定镜像。对于受变更控制的安装，还应将 `image.digest` 设置为 3.8.0 的多架构索引 `sha256:7988a23525d9e50e997a9f6f02e801300ed4f626de3cf6977033657ae7e9f58e`，`durableworkflow/server:3.8.0` 和 `ghcr.io/durable-workflow/server:3.8.0` 都解析到该摘要。请参阅 chart 的 [Chart 1.6.0 / Server 3.8.0 说明](%%artifact.helmChartUpgradeUrl%%#chart-160--server-380-native)。

### 选择 Chart 版本 {#helm-chart-selection}

每个 Chart 发布版都会在 `Chart.yaml` 的 `appVersion` 中记录其测试过的 Server 镜像；Chart 与 Server 的版本号彼此独立。所选[兼容组合](./compatibility.md#last-qualified-reproducible-tuple)使用 Chart **%%artifact.helmChartVersion%%** 和 Server **%%artifact.helmChartAppVersion%%**，与表格和安装命令共享同一份发布元数据。[已发布 OCI/软件包的验证记录](%%artifact.helmChartQualificationUrl%%)核实的是这个组合，并非一次新的 Kubernetes 安装。

对于其他 Server 版本，请检查候选已发布 Chart 的 `Chart.yaml`（[当前所选 Chart 源码](%%artifact.helmChartSourceUrl%%)可作为示例），选择 `appVersion` 与目标 Server 一致的确切 Chart 版本。阅读所选版本的 [UPGRADING 说明](%%artifact.helmChartUpgradeUrl%%)，包括升级跨越的每个 Chart 版本。不要根据 Server 版本推算 Chart 版本，也不要从当前源码选择尚未发布的 Chart。

覆盖 `image.tag` 会更换镜像，却不会改变 Chart 记录的 `appVersion`。这会形成一个自定义 Chart/镜像组合，直到该组合单独完成渲染清单、初始化、滚动部署和运行时验证。升级计划应包含常规数据库备份和回滚边界；成功渲染清单并不能证明部署可用。

已发布历史中存在一个例外：Chart 0.2.2 在 Chart 补丁版本号下跨越了 Server 的次版本。后续[已发布的更正说明](https://github.com/durable-workflow/server/blob/2.11.0/k8s/helm/durable-workflow/docs/UPGRADING.md#chart-022--server-210)承认了该例外，并恢复所述的次版本策略。历史版本保持不变；这条说明不会选择后续 Server/Chart 组合。

## 在 Kubernetes 上运行 SDK Worker {#sdk-workers-on-kubernetes}

将应用的 Worker 与 Server 分开部署。构建一个包含已注册的 Go、PHP、Python、Rust 或 TypeScript 处理程序以及锁定的 SDK 依赖的镜像。使用 exec 形式的 entrypoint，让 Worker 进程能收到 `SIGTERM`。将下面的镜像替换为该构建的不可变摘要。

对于同一集群中的 Worker，请使用 Server Service 的实际名称、命名空间和端口。上面安装命令中的 Helm release（`durable-workflow` 命名空间中的 `durable-workflow`）提供 `http://durable-workflow-server.durable-workflow.svc.cluster.local:8080`；使用其他 release 名称会改变 Service 名称。集群外的 Worker 需要可访问的 ingress 或负载均衡器 HTTPS URL，并进行正常的证书校验。请让长轮询和传输预算与[超时指南](#worker-long-poll-timeout-budgets)保持一致。

使用现有 Worker 凭据，在 Worker Pod 所属的 Kubernetes 命名空间中创建 Secret。不要把令牌写入清单或镜像。Server 命名空间是产品中的独立边界，与 Kubernetes 命名空间不同。

```bash
kubectl -n durable-workflow create secret generic orders-worker-auth --from-literal=token="$DW_WORKER_TOKEN"
```

将其保存为 `orders-worker.yaml`。Server URL、命名空间、任务队列和令牌使用[所有 SDK 共用的环境变量名](./polyglot/sdk-environment.md)。Python 的 `Client.from_env()` 和各框架集成会直接读取它们；否则由 entrypoint 将值传给 SDK 客户端和 Worker。为每个同时运行的进程分配独立 worker ID，并注册所配置队列的处理函数。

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

应用 Deployment 并等待发布完成：

```bash
kubectl apply -f orders-worker.yaml
kubectl -n durable-workflow rollout status deployment/orders-worker
```

副本数和资源值只是起始示例，不保证容量。根据实际任务时长、内存使用、下游限制和 [Worker 准入预算](./polyglot/task-queue-admission.md)调整。Deployment 可用并不能证明 SDK 已注册或已完成有效工作。先验证新鲜的 Worker 注册、预期构建和队列，再启动并完成一个有代表性的工作流。仅在 Kubernetes 中运行不会自动为 SDK Worker 提供 HTTP 健康端点。如果应用有自己的探针，应使用该探针，不要把 Server 健康状态用作 Worker 存活检查。

### 从零副本扩缩 SDK Worker {#sdk-workers-from-zero}

原生 Server 3.14.0 及更高版本可以在 Worker Deployment 的副本数为零时唤醒 Worker。确认 `/api/cluster/info` 公布了 `capabilities.prometheus_text_metrics`。通过 Kubernetes Secret 将专用的只读抓取令牌配置为 `DW_METRICS_TOKEN`。让 Prometheus 抓取 `/metrics?namespace=default`，并应用指向 SDK Worker Deployment 的 KEDA `ScaledObject`。设置 `minReplicaCount: 0`、`activationThreshold: "0"`，并按每个副本的任务槽位数设置阈值。[Prometheus 和 KEDA 清单](https://github.com/durable-workflow/server/tree/3.19.0/k8s/helm/examples/autoscaling)

```promql
(
  sum(dw_task_queue_dispatchable_tasks{namespace="default",task_queue="orders"})
  + sum(dw_task_queue_leased_tasks{namespace="default",task_queue="orders"})
)
or (vector(0) and on() up{job="durable-workflow-server"} == 1)
```

查询为该命名空间使用一个健康的抓取目标，队列为空时返回零。根据部署调整命名空间、任务队列和 `up` 选择器。已租用的任务会让 Worker 保持运行。暂停的活动任务会等待恢复派发。缩减某个 Worker 构建的副本之前，先检查该群组的待处理任务。[构建 ID 发布指南](./polyglot/worker-build-id-rollout.md#pending-workflow-tasks-by-cohort)

### 传递 SIGTERM 并等待清理 {#sdk-worker-pod-shutdown}

| SDK | Worker 进程关闭 |
| --- | --- |
| Go | 将 `signal.NotifyContext(ctx, syscall.SIGTERM)` 返回的 context 传给 `Worker.Run(ctx)`，并等待其返回。Worker 停止轮询，给正在运行的活动 `ShutdownTimeout`（默认 20 秒）的时间，超时后以 `worker.ErrWorkerShutdown` 取消它们，等待它们上报结果，然后注销。参见 [Go SDK Worker](/docs/polyglot/go/#worker)。 |
| PHP | 安装 `pcntl` 并使用受管理的 `Worker::run()` 循环。信号处理函数请求关闭，活动同步任务到达边界后才执行受管理的清理和注销。围绕 `tick()` 的自定义循环不提供该生命周期。参见 [PHP 优雅关闭](https://php.durable-workflow.com/operate/graceful-shutdown/)。 |
| Python | 将 `SIGTERM` 接到同一 Worker 的关闭路径，同时 await `Worker.stop()` 及其运行任务。显式设置 `shutdown_timeout`。已接受工作共享该排空期限。取消 await 无法强制停止正在运行的同步线程，未确认停止仍是错误。使用[独立进程与信号连接示例](https://python.durable-workflow.com/guides/separate-workers/)和[生命周期契约](https://python.durable-workflow.com/reference/worker/)。 |
| Rust | 向 `Worker::run_until(...)` 传入一个在收到 Unix `SIGTERM` 时完成的 future，并 await 其结果。只等待 Ctrl-C 的 future 无法处理 Pod 终止信号。异步处理函数必须让出执行权，并单独限制阻塞工作。参见 [Worker::run_until](https://rust.durable-workflow.com/durable_workflow/struct.Worker.html#method.run_until)。 |
| TypeScript | 向 `worker.run({ signal })` 传入一个在收到 `SIGTERM` 时中止的 `AbortSignal`，并 await 它。Worker 停止轮询，给正在运行的活动 `activityShutdownGraceMs`（默认 10 秒）的时间，之后以 `worker_shutdown` 中止它们的 `ctx.signal`，然后注销。参见 [TypeScript SDK Worker](/docs/polyglot/typescript/#worker)。 |

在 `terminationGracePeriodSeconds` 中，为已安装 SDK 的轮询、已接受任务的关闭，以及 HTTP、会话和注销清理留出足够时间。必须根据应用的实际上限核对示例中的 75 秒。Kubernetes 将任何 `preStop` hook 计入同一宽限期，并在期限结束后强制停止剩余进程。仅执行 sleep 的 hook 不会要求 SDK 排空工作，也不会延长其期限。参见 [Kubernetes Pod 终止流程](https://kubernetes.io/docs/concepts/workloads/pods/pod-lifecycle/#pod-termination-flow)。

在空闲时和执行有时间上限的工作时演练终止。将清理错误、保留的注册或强制结束视为未完成关闭。替代 Worker 根据已记录的租约、重试和期限继续持久工作。被关闭操作中断的活动已经用掉了一次尝试，因此没有[重试策略](./polyglot/activity-options.md#default-attempts)时，它会失败。停止 Pod 不会取消工作流，也不会撤销外部副作用。更换构建前，请遵循 [Worker build ID 发布流程](./polyglot/worker-build-id-rollout.md)，保留其中的兼容性、重放和回滚检查。

## 单区域高可用与故障转移 {#single-region-high-availability-and-failover}

单区域高可用故障转移目前是一份**未经验证、由支持主导**的候选契约，以小型集群形态和 Helm chart 为基础。它针对引擎设计上要在**单个区域内**承受的故障：托管数据库故障转移（RDS Multi-AZ、Aurora 集群故障转移、Cloud SQL HA、Patroni 提升等）、丢失 API 节点、丢失 Worker，以及所有 API 节点重启。跨区域主备恢复是另一项由支持主导的评估；参见下文的[主备多区域](#activepassive-multi-region)。

预期的契约——引擎行为、就绪规则、各事件恢复目标、防脑裂规则和演练验收测试——位于 workflow 库的 [`docs/deployment/ha-failover.md`](https://github.com/durable-workflow/workflow/blob/main/docs/deployment/ha-failover.md) 和独立服务器的 [`docs/ha-failover-validation.md`](https://github.com/durable-workflow/server/blob/main/docs/ha-failover-validation.md)。本节是这些文档的公开版本。

### 发布证据状态 {#release-evidence-status}

目前没有为任何公开 Server 版本链接确切版本的通过结果。Server 仓库发布了原生演练运行器，其 CI 会针对已发布镜像运行它，但这里尚未链接任何结果作为发布证据。原生 `GET /api/cluster/info` 报告 `single_region_failover_contract: false`。不要把运行器的存在、其场景清单或某个部署专属的演练当作已发布镜像通过完整矩阵的证据。因此，单区域高可用仍由支持主导。

只有在一次不使用源码的运行对镜像、运行器和 Compose 拓扑都使用文档中确切的 Server 版本，并发布一个 `single-region-failover-result.json`，其中 `outcome: "pass"`、`runner_blocked: false`、每个 `phase_outcomes` 条目均为 `status: "pass"`、所有恢复边界判定均通过，且包含公开[单区域故障转移场景清单](/platform-conformance/single-region-failover-scenarios.json)中每个必需场景的证据之后，才允许使用自助表述。该公开通过结果必须从本状态节链接，并指明与 `%%artifact.serverDockerHubImage%%` 相同的服务器镜像。在所有这些条件满足之前，下文的恢复边界都是评估目标，而不是对已发布镜像的验证声明。

### 候选拓扑 {#candidate-topology}

当部署符合小型集群形态或 Helm chart，且运维人员遵守以下三条规则时，预期的高可用契约适用：

- **工作流数据库始终只有一个可写端点。** 允许托管故障转移（RDS Multi-AZ、Aurora 集群故障转移、Cloud SQL HA、Patroni 等），前提是旧主库在能够重新连接之前已被隔离——撤销写入用户、以 `read_only=on` 降级、切断复制，或从已知良好的快照恢复。连接代理必须保留 Server 所用的数据库语义，并针对其模式和设置通过确切版本的验证。参见 [SQL 连接预算](#sql-connection-budgets)。
- **只有一个共享 payload 卷。** 每个副本都为外部 payload 对象挂载同一存储，其恢复点与数据库保持一致。
- **所有副本运行同一版本。** 每个副本都运行 API 及其维护任务；没有需要保持单实例的独立调度器，并且当多个副本执行维护时，数据库会防止同一调度被触发两次。

### 各事件行为与恢复目标 {#per-event-behavior-and-recovery-targets}

预期的引擎契约为每类事件定义了有上限的恢复目标。在证据门槛关闭期间，它们不是对已发布镜像的保证。运维人员实际观察到的恢复时间等于引擎目标加上托管服务自身的提升延迟。

| 事件 | 候选引擎行为 | 恢复目标（底层设施或节点恢复后） |
| --- | --- | --- |
| 托管数据库故障转移 | 写入返回错误，不会被静默缓冲。读取返回错误。`/api/ready` 在每个 API 节点上都失败。不会丢失已确认的工作。 | 一次连接池重连，加一个 `task_repair` 周期（默认 3 秒），再加一次进行中轮询的长轮询超时（默认 30 秒，最长 60 秒）。 |
| 丢失 API 节点（N 个中的 1 个） | 负载均衡器在其就绪间隔内摘除故障节点。发往该节点的进行中请求在负载均衡器处失败，由客户端重试。 | 负载均衡器就绪间隔（由运维人员控制，通常 5–10 秒）。 |
| 丢失 Worker | 故障 Worker 持有的任务暂停，直到租约到期。之后，工作流任务会再次提供给 Worker；活动则只有在其[重试策略](./polyglot/activity-options.md#default-attempts)允许时才会获得另一次尝试。其他 Worker 继续认领各自的任务。 | 租约到期（活动任务为 5 分钟），加一个 `task_repair` 周期。 |
| 所有 API 节点重启 | 在没有节点运行期间，调度触发、活动超时执行和历史清理都会暂停。节点恢复后从持久状态继续，调度保持确切的运行次数。 | 编排器重启延迟，加一个维护周期。 |

### 负载均衡器、就绪和流量切换规则 {#load-balancer-readiness-and-traffic-shift-rules}

故障转移期间，API 节点前的负载均衡器是决定是否接收流量的唯一位置：

- 将负载均衡器接到 **`GET /api/ready`**，而不仅仅是 `/api/health`。`/api/health` 只证明进程在提供 HTTP；`/api/ready` 报告数据库连接和已配置的就绪检查。它不会执行每一项工作流 SQL 操作，也不验证写入能力。数据库中断期间，`/api/ready` 会在每个节点上正确地失败——负载均衡器必须（MUST）容忍这种全部节点不可用的状态，而不是回退到过时的“最后已知良好”列表。
- 使用 5–10 秒的检查间隔和连续 2–3 次失败的摘除阈值。
- 不要要求粘性会话；小型集群冒烟测试证明外部 Worker 可以通过 `server-a` 轮询并通过 `server-b` 完成。

底层设施恢复后，建议的验证顺序是：等待至少一个节点的 `/api/ready` 返回 200，使用管理员令牌通过负载均衡器获取 `/api/cluster/info` 以确认构建身份，通过负载均衡端点为探测 Worker 发出 `POST /api/worker/register`，然后恢复外部流量。

### 运行确切产物演练 {#run-the-exact-artifact-rehearsal}

Server 仓库的原生演练在不从检出代码构建产品代码的情况下检验故障矩阵。其 Compose 拓扑在 MySQL 数据库之上、nginx 端点之后运行两个原生 API 节点。运行器和 Compose 拓扑必须来自与服务器镜像相同的发布标签；不要把会变化的默认分支检出与任意镜像组合使用。在安装了 Docker Engine、Docker Compose v2、Docker Buildx、Python 3.11 或更高版本、支持 `gh attestation verify` 的 GitHub CLI 并可访问公共镜像仓库的干净主机上运行：

<!-- docs-example id="single-region-failover-exact-release" -->
```bash
export DW_SERVER_RELEASE=%%artifact.serverGitTag%%
git clone --depth 1 --single-branch --branch "$DW_SERVER_RELEASE" \
  https://github.com/durable-workflow/server.git "server-$DW_SERVER_RELEASE"
cd "server-$DW_SERVER_RELEASE"
export DW_SERVER_IMAGE="durableworkflow/server:%%artifact.serverVersion%%"
scripts/conformance/single-region-failover-published-artifacts.sh \
  --result-dir ./failover-result
```

运行器要求具体的公开服务器标签或摘要，对照发布标签验证镜像的签名来源，拉取每个辅助镜像，将所有运行时镜像解析为仓库摘要，并拒绝 Compose build 段、产品源码绑定挂载、本地或会变化的服务器引用以及 PHP Server 2.x 镜像。

生成的 `single-region-failover-result.json` 使用 `durable-workflow.v2.single-region-failover.result` schema。它记录确切的产物和工具版本、规范化拓扑、就绪状态转换、实测恢复时间和边界判定、工作流/运行/任务/调度标识，以及针对跨节点完成、API 节点丢失、数据库中断、Worker 租约丢失和所有 API 节点重启前后调度连续性的重复/丢失检查。

只有在通过上述发布证据门槛时，结果才能针对已发布镜像验证引擎可见的中断与恢复。失败、不完整或被运行器阻止的结果属于诊断证据，而不是验证。即使基线结果通过，本地 MySQL 容器的重启也不能成为云提供商提升机制的证据。在声明托管服务高可用之前，请将提供商自身关于提升、隔离、RPO 和耗时的证据与基线结果一并保存。

### 恢复资料包补充项 {#recovery-packet-additions}

声明此契约的小型集群或 Helm 部署必须（MUST）在其恢复资料包（依据 [Operator Operating Envelope](/docs/operator-operating-envelope)）中补充每类事件的演练证据：

- 一次托管数据库故障转移，在没有丢失已确认写入的情况下，于上述有上限的恢复时间内完成；
- 一次 API 节点丢失，由负载均衡器在配置的就绪间隔内吸收，没有丢失已确认写入；
- 一次 Worker 丢失，在租约到期前保留持久运行，在配置的修复边界后重新认领，并恰好完成一次；
- 一次所有 API 节点重启，没有产生重复的调度触发，也没有让任何调度在其 `next_fire_at` 之后超过一个周期仍未评估。

在发布证据门槛关闭期间，即使某个部署自己的演练通过，它仍由支持主导。在所有阶段均通过的公开结果开启门槛之后，部署只有在其环境专属的演练证据记录在运维人员的恢复资料包中，并按照 Operator Operating Envelope 公布的周期更新时，才在此契约下成为自助部署。

### 不受支持高可用声明的边界 {#boundary-against-unsupported-ha-claims}

单区域高可用契约有意保持精简。以下内容仍在**范围之外**，依然需要由支持主导的设计；拓扑本身就是产品风险的一部分：

- 多写入方主主数据库拓扑；
- 自托管拓扑的主备多区域以及自动或无人值守的区域故障转移（[下一节](#activepassive-multi-region)保留了评估指南）；
- 跨区域同步数据库复制（RPO=0）；
- 由引擎强制作为路由轴的区域绑定任务队列；
- 超出已发布 chart 打包契约的特定提供商托管 Kubernetes 验证；
- 超出上述有上限恢复时间的“五个九”或“零停机”之类的笼统 SLA 承诺。

此契约是*针对指定事件的有上限恢复*，而不是取决于运维人员数据库、网络和编排器选择的可用性承诺。自托管部署的营销或 SLA 表述在未经专门验证的情况下不得（MUST NOT）越过这条界线。

## 主备多区域 {#activepassive-multi-region}

主备多区域是一份**由支持主导的评估指南**，而不是受支持的运维范围内经过验证的自助契约。请使用本节审查候选架构，并在生产中依赖它之前与支持团队一起准备针对您环境的演练。每个区域仍从文档中的单节点、小型集群或 Helm chart 路径开始，但这些单区域契约并不确立跨区域复制、故障转移、故障回切、RPO、RTO 或脑裂行为。更深入的设计资料——数据归属、复制假设、命名空间/任务队列/Worker 行为、故障转移与故障回切运行手册、隔离以及一致性与延迟的取舍——位于 workflow 库的 [`docs/deployment/multi-region.md`](https://github.com/durable-workflow/workflow/blob/main/docs/deployment/multi-region.md) 和独立服务器的 [`docs/multi-region-validation.md`](https://github.com/durable-workflow/server/blob/main/docs/multi-region-validation.md)。目前尚未发布原生多区域演练。

需要评估的候选形态：

- 一个运行已验证单节点或小型集群契约的**主区域**：负载均衡器后的原生 Server 副本、作为可写持久数据库的共享外部 MySQL 或 PostgreSQL、共享 payload 卷以及外部 Worker。
- 一个**备用区域**，拥有工作流数据库和 payload 卷的异步复制备库，不运行 Server，并有零个或多个预先准备、在提升前保持停止的 Server 和 Worker 容器。
- 由运维人员明确执行的**区域故障转移**：停止发往故障区域的写入流量，对照公布的 RPO 确认复制状态，提升备用数据库，在新主库上执行该版本要求的任何 `schema-upgrade`，在新的主区域启动 Server 副本，切换 Worker 端点，切换外部流量，并重建派生投影。不存在自动的跨区域切换。
- 原区域恢复服务后按相反顺序执行同样步骤的**故障回切**，恢复的主库在作为备库重新连接之前要先被隔离（撤销写入用户、以 `read_only=on` 降级、切断复制，或从已知良好的快照恢复）。

数据归属与复制假设：

- 工作流数据库是唯一的持久事实来源，并绑定到某个区域：任何时刻都恰好只有一个区域向其写入。备用区域的数据库在提升前是只读副本。恢复点目标（RPO）是异步复制延迟；恢复时间目标（RTO）是运维运行手册的执行时间。
- 外部 payload 对象存放在该区域的 payload 卷上。请将其与数据库一同复制，并将提升后缺失的 payload 对象视为 RPO 范围内的数据丢失。
- 可见性由主区域的数据库提供。先提升，再读取。

命名空间、任务队列和 Worker 注册行为：

- 命名空间和任务队列存储在工作流数据库中，提升后会完全保持最后一次复制提交时的状态。引擎不会按区域对其分区。
- 新主区域中的 Worker 在提升后向本地 API 端点注册。故障区域中已有的注册会保留在数据库中，并通过正常的 Worker 过期路径失效。
- 构建 ID 发布和部署生命周期状态存放在工作流数据库中，因此在故障转移后仍然保留。

正常运行时的一致性与延迟取舍：

- 工作流启动、信号和更新都提交到主区域的数据库；其延迟就是该区域的提交延迟，并且在故障转移期间撤销归属时会被拒绝。
- 在主区域内，工作流任务和活动任务的投递遵循单区域契约。
- 调度由主区域中的 Server 副本触发，在没有副本运行时暂停；提升后从持久的调度行继续触发。
- 可见性读取仅在主区域内具有写后读一致性；引擎不提供跨区域的读己之写或 RPO=0。

灾难恢复边界是明确的：此候选设计不能替代备份或证据。[Operator Operating Envelope](/docs/operator-operating-envelope) 中记录的恢复资料包仍是必需的，并需补充复制延迟 SLO、提升运行手册的耗时、最近一次成功故障转移演练的日期，以及恢复后主库的隔离流程。

对于自托管部署，主备与主主多区域、自动区域故障转移、跨区域同步复制（RPO=0）、跨区域活跃可见性，以及由引擎强制作为路由轴的区域绑定任务队列，仍然[由支持主导](/docs/support)，因为拓扑本身就是产品风险的一部分。

## 就绪契约 {#readiness-contract}

同时使用健康和就绪检查：

- `GET /api/health` 证明进程正在提供 HTTP 服务。
- `GET /api/ready` 报告已配置的依赖检查，包括数据库连接、迁移和默认命名空间就绪状态；它不证明每种工作流 SQL 操作正常或具备可用写入容量。
- `GET /api/cluster/info` 证明已验证客户端能发现构建身份、控制平面协议、Worker 协议、负载编解码器和 Server 能力。
- `POST /api/worker/register` 证明 Worker 能通过身份验证进入预期命名空间和任务队列。

不要仅根据 `/api/health` 切换流量。
