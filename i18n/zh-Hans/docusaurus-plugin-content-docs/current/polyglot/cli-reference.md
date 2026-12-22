---
sidebar_position: 4
title: CLI 命令参考
description: Durable Workflow CLI 命令、稳定输出模式、常用选项和失败行为参考。
tags:
  - CLI
  - reference
  - control-plane
  - automation
keywords:
  - dw 命令参考
  - CLI 输出
  - 桥接 webhook
  - 工作流命令
---

# CLI 命令参考 {#cli-command-reference}

本页将 v2 `dw` 命令接口记录为运维与自动化契约。安装和配置档设置见 [CLI 指南](/docs/polyglot/cli)；将脚本、CI 任务、操作手册或 AI Agent 接入精确命令形式时，请使用本页。

所有依赖 Server 的命令都面向独立 Server 控制平面协议版本 `2`。CLI 在信任规范请求和响应字段前，会验证 Server 公布的协议清单。

## 全局选项 {#global-options}

除非另有说明，依赖 Server 的命令接受以下选项。

| 选项 | 含义 |
| --- | --- |
| `--server`, `-s` | Server 基础 URL。本次调用覆盖配置档和环境变量。 |
| `--namespace` | 目标命名空间。覆盖配置档命名空间。 |
| `--token` | 本次调用的 bearer 令牌。存储的自动化配置优先使用带 `--token-env` 的配置档。 |
| `--env` | 具名 CLI 环境配置档。未知配置档名称会失败，不会回退。 |
| `--output=table\|json\|jsonl` | 输出契约。`table` 供人阅读，`json` 为一个 JSON 文档，列表命令的 `jsonl` 为每行一个 JSON 对象。 |
| `--json` | 在提供此选项的命令中，是命令本地的 JSON 输出别名。 |

接受调用方负载的命令使用共享的输入契约：

| 选项 | 含义 |
| --- | --- |
| `--input`, `-i` | 内联输入文档。 |
| `--input-file` | 从文件读取输入，或用 `-` 读取标准输入。与 `--input` 互斥。 |
| `--input-encoding=json\|raw\|base64` | 将输入解码为 JSON、将原始文本作为一个参数传入，或将 base64 解码为一个参数。默认 `json`。 |

工作流启动、信号、查询、更新、计划及活动完成的 JSON 输入表示 v2 位置参数数组。raw 和 base64 输入转为一个位置参数，使 Server 仍收到规范的 `input` 数组。

## 连接与诊断 {#connection-and-diagnostics}

| 命令 | 用途 | 重要选项 |
| --- | --- | --- |
| `dw --version` | 输出 CLI 构建标识。`DW_ENV` 或 `DURABLE_WORKFLOW_SERVER_URL` 选择了目标时，也执行短时兼容性探测。 | `-V`, `--version` |
| `dw server:health` | 检查 Server 健康及认证可达性。 | 全局选项, `--json` |
| `dw server:info` | 展示 Server 版本、角色拓扑清单、协议清单、请求契约、Worker 协议、Worker 集群信息及兼容性元数据。 | 全局选项, `--json` |
| `dw doctor` | 解释解析后的配置档/Server/令牌/TLS 状态、远程兼容性警告及后续步骤。 | 全局选项, `--json` |
| `dw debug workflow <workflow-id>` | 采集一个工作流卡住运行的诊断：状态、待处理任务、队列信息、失败及兼容性元数据。 | `--run-id`, 全局选项, `--json` |
| `dw server:start-dev` | 运行内置于 `dw` 的本地开发 Server，使用捆绑的 SQLite。无需 PHP、Docker 或单独安装 Server。 | `--port` （默认 `8080`；`0` 选择空闲端口）, `--host` （仅限回环地址，默认 `127.0.0.1`）, `--data-dir`, `--token-file`, `--token`, `--db=sqlite` |
| `dw scaffold worker`, `dw scaffold client` | 编写[无需 SDK 的脚本](#scaffold)，使用 bash 或 Python。 | `--lang=bash\|python`, `--kind=activity\|workflow`, `--type`, `--queue`, `--out`, `--force` |
| `dw watch workflow <workflow-id>` | 轮询工作流，直到终态或达到配置的轮询限制。 | `--run-id`, `--interval`, `--max-polls`, 全局选项 |
| `dw upgrade` | 用更新或固定发布替换当前独立 `dw` 二进制文件。拒绝重写 Composer vendor 和 Homebrew cellar 安装。 | `--tag`, `--dry-run`, `--force`, `--output=table\|json` |

验证契约结构时使用 `server:info`，分析 CLI 无法连接 Server 的原因时使用 `doctor`，支持团队需要单次运行的机器可读采集时使用 `debug workflow`。

### 本地开发 Server {#local-development-server}

`dw server:start-dev` 运行编译进 `dw` 的 Durable Workflow Server 和捆绑的 SQLite 数据库。可从任意目录启动，无需 PHP、Docker、Redis、单独安装的 Server 或下载运行时。它会创建自身的数据库结构和 `default` 命名空间，并自行运行定时器和维护任务。你的 SDK Worker 仍然单独运行工作流和活动代码。它仅用于本地开发；任何共享环境都应运行已发布的 Server。

```bash
dw server:start-dev
dw server:start-dev --port=9000 --data-dir=./workflow-data
```

| 选项 | 默认值 | 行为 |
| --- | --- | --- |
| `--host` | `127.0.0.1` | 绑定地址。只接受 `127.0.0.1`、`::1` 和 `localhost`。 |
| `--port`, `-p` | `8080` | 监听端口。`--port=0` 选择一个空闲端口。 |
| `--data-dir` | CLI 配置文件旁的 `dev-server` | 存放 SQLite 数据库和载荷存储的目录。 |
| `--token-file` | 无 | 从私有文件读取自定义 Bearer 令牌，或通过 `--token-file=-` 从管道传入的标准输入读取。 |
| `--token` | `dev-token` | 在命令行上指定的自定义 Bearer 令牌。其他本地用户可在进程列表中读取它，因此优先使用 `--token-file`。 |
| `--db` | `sqlite` | 捆绑的数据库驱动。`sqlite` 是唯一取值。 |

启动时，命令会打印正在监听的地址，例如 `Durable Workflow development Server listening on http://127.0.0.1:8080`，以及数据目录。使用 `--port=0` 时，该行显示所选端口。使用默认令牌时，还会打印一条针对该地址、可直接运行的 `dw env:set` 命令。在另一个终端中连接：

```bash
dw env:set local --server=http://127.0.0.1:8080 --token=dev-token --make-default
dw doctor
```

数据在多次运行之间保留。配置文件位于默认位置时，数据目录是 `~/.config/dw/dev-server`；它与配置文件一样遵循 `XDG_CONFIG_HOME` 和 `DW_CONFIG_HOME`。同一时间只有一个开发 Server 可以使用某个数据目录。较旧 `dw` 的数据目录会在首次启动时原地升级，较新 `dw` 写入的数据目录会被拒绝。Ctrl+C 或 SIGTERM 会停止 Server 并保留数据。

身份验证始终开启。默认令牌是 `dev-token`。来自 `--token` 或 `--token-file` 的自定义令牌永远不会被打印，错误信息只会指出令牌文件，而不会包含其内容。请以仅所有者可访问的权限创建令牌文件：

```bash
(umask 077; printf '%s\n' "$DEV_TOKEN" > ./dev.token)
dw server:start-dev --port=0 --token-file=./dev.token
printf '%s\n' "$DEV_TOKEN" | dw server:start-dev --token-file=-
```

令牌文件中只包含单独一行令牌，内容为 UTF-8 文本；末尾的一个换行符会被忽略。从标准输入读取时请写成 `--token-file=-`，因为 `--token-file -` 会被视为缺少取值。

出现以下情况时，命令拒绝启动并以退出码 2 退出：

- `--host` 不是回环地址，或 `--db` 不是 `sqlite`；
- 同时提供了 `--token` 和 `--token-file`，或令牌为空；
- 标准输入是终端时使用了 `--token-file=-`，这会让输入的令牌回显出来；
- 令牌文件不是普通文件，或者在 Unix 上属于其他用户，或设置了任何组或其他用户的权限位（请使用 `chmod 600`）；
- 令牌文件不是有效的 UTF-8、以字节顺序标记开头、超过 4096 字节，或包含多行或首尾空格。

令牌问题会在创建任何数据目录或数据库之前被拒绝。命令还会拒绝正被另一个开发 Server 使用的数据目录，以及共享、链接或被替换的数据目录。[CLI 2.15.0 发布说明](https://github.com/durable-workflow/cli/releases/tag/2.15.0)列出了令牌文件的全部规则。

2.9.0 之前的 `dw` 版本中的 `server:start-dev` 不同：它在已配置的现有 Laravel 项目中运行 `php artisan serve`，并要求 `PATH` 中有 PHP。要使用这里介绍的开发 Server，请按照 [CLI 指南](/docs/polyglot/cli)升级 `dw`。

使用已发布镜像运行独立 Durable Workflow Server 时，请按[服务快速入门](/docs/quickstart)操作。

### Server 信息与角色拓扑 {#server-info-and-role-topology}

`dw server:info` 是 `GET /api/cluster/info` 的 CLI 接口。表格模式包含 `Topology:` 部分，汇总 Server 为响应节点公布的角色拓扑契约：

- `Supported Shapes` 和 `Current Shape` 指出哪些部署形态合法，以及节点当前使用哪种形态。
- `Current Process Class` 和 `Current Roles` 指出响应节点的进程类别和角色组合。
- `Matching Role`、`Matching Partitions` 和 `Matching Backpressure` 提供决定如何认领就绪工作的匹配角色形态、唤醒归属、任务派发模式及分区原语。
- `Matching Discovery Limits` 汇总固定的匹配角色数值契约：`poll_batch_cap`、`availability_ceiling_seconds`、`wake_signal_ttl_seconds`、`workflow_task_lease_seconds` 和 `activity_task_lease_seconds`，使运维人员无需搜索包源码就能验证部署符合文档契约。
- `Current Write Boundaries` 列出此节点角色当前拥有的持久写入接口。
- `Scaling Boundaries` 和 `Failure Domains` 告诉运维人员每个角色预期的负载驱动因素或首个故障信号。

脚本需要原始清单时使用 `--output=json`。`topology.schema` 和 `topology.version` 固定清单契约修订版，让脚本检测形态偏移；`topology.execution_mode` 报告响应节点提供的派发模式。稳定机器字段位于 `topology` 下，包括 `supported_shapes`、`current_shape`、`current_process_class`、`current_roles`、`matching_role`、`role_catalog`、`authority_boundaries`、`authority_surfaces`、`supported_topologies`、`scaling_boundaries` 和 `failure_domains`。`topology.matching_role` 块还公布 `partition_primitives` 和 `backpressure_model`，使脚本无需解析自然语言就能检查节点发现就绪任务使用的路由维度。`topology.matching_role.discovery_limits` 提供固定的匹配角色数值契约：`poll_batch_cap`、`availability_ceiling_seconds`、`wake_signal_ttl_seconds`、`workflow_task_lease_seconds` 和 `activity_task_lease_seconds`，使脚本无需抓取供人阅读的部分就能固定工作流包的匹配角色数值。

```bash
dw server:info --output=json \
  | jq '.topology | {current_shape, current_process_class, current_roles, matching_role, scaling_boundaries, failure_domains}'
```

这些字段的含义见 [Server 角色拓扑](/docs/polyglot/server-role-topology)。

### Server 信息与协调健康 {#server-info-and-coordination-health}

`dw server:info` 还公布 Server 跨所有命名空间的发布安全结论，使运维人员无需建立独立健康接口即可读取协调健康。表格模式中，CLI 在 `Topology:` 下展示 `Coordination Health:`。`--output=json` 中，相同数据位于 `coordination_health` 下，包含以下稳定机器字段：

- `coordination_health.schema` 和 `coordination_health.version` 固定清单契约修订版。
- `coordination_health.namespace_scope` 报告结论覆盖单个命名空间还是整个集群。
- `coordination_health.status` 和 `coordination_health.http_status` 报告顶层结论，以及 Server 对就绪状态应用的 HTTP 准入检查。
- `coordination_health.generated_at` 记录快照采集时间。
- `coordination_health.categories` 汇总各类别数量（例如 `correctness`、`safety`、`routing`）。
- `coordination_health.warning_checks` 和 `coordination_health.error_checks` 列出使结论变为警告或错误的检查名称，让脚本根据失败接口分支处理。
- `coordination_health.checks[]` 是各检查详情数组，每个条目固定 `name`、`status`、`category` 和 `message`，供自动化解释降级结论。固定检查清单始终包含 `worker_compatibility`、`task_transport`、`routing_health`、`durable_resume_paths`、投影/调度器检查及 `activity_path`。`activity_path` 是活动侧对应于 `task_transport` 的检查：它暴露从调度到启动、从启动到关闭、从调度到关闭或心跳截止时间已过却未被强制执行的活动，以及持续的活动重试积压。重命名 `activity_path` 属于协议级变更。

```bash
dw server:info --output=json \
  | jq '.coordination_health | {status, http_status, namespace_scope, warning_checks, error_checks}'
```

这些字段背后的就绪契约见 [Server API 参考](/docs/polyglot/server-api-reference)。

### 自升级 {#self-upgrade}

`dw upgrade` 从 `durable-workflow/cli` GitHub 发布下载匹配平台的制品，用发布的 `SHA256SUMS` 验证，且仅在校验和匹配时替换正在运行的二进制文件。用 `--tag` 固定到特定发布标签，用 `--dry-run` 解析目标发布并输出制品 URL 而不下载，用 `--force` 在当前版本与目标版本相同时仍重新下载并替换。

命令拒绝重写由其他工具管理的安装。JSON 输出使用稳定的 `status` 字段，使自动化无需解析自然语言即可分支处理：

| `status` | 含义 |
| --- | --- |
| `upgraded` | 二进制文件已替换为 `target_version`。 |
| `noop` | `current_version` 已匹配 `target_version`；`--force` 可绕过。 |
| `dry-run` | `--dry-run` 已解析 `target_version`、`asset_url` 和 `checksum_url`，没有下载。 |
| `refused` | 安装类型不是独立发布二进制文件（Composer vendor 或 Homebrew cellar），或平台没有已发布制品。 |
| `permission-denied` | 安装目录不可写；负载包含建议下一步的 `hint`。 |
| `error` | 获取发布目录失败、校验和不匹配，或文件系统错误。 |

拒绝时，JSON 负载的 `installation.kind` 标识管理工具（`composer-vendor`、`homebrew`、`binary` 或 `unknown`），`reason` 指出应改用哪个管理方。只有运行自身 2.x 代码的 2.x PHAR 才会报告 `phar`。公开且无需源码的自动化可通过 `https://durable-workflow.com/install.sh` 重新安装固定发布；Homebrew tap 管理的安装使用 `brew upgrade durable-workflow/tap/dw`。

## 环境配置档 {#environment-profiles}

配置档位于 `~/.config/dw/config.json`，设置了 `XDG_CONFIG_HOME` 时则位于 `$XDG_CONFIG_HOME/dw/config.json`。设置 `DW_CONFIG_HOME` 可隔离测试或 CI 配置档目录。

| 命令 | 用途 | 重要选项 |
| --- | --- | --- |
| `dw env:set <name>` | 创建或更新具名配置档。 | `--server`, `--namespace`, `--token-env`, `--token`, `--tls-verify=true\|false`, `--profile-output=table\|json\|jsonl`, `--make-default`, `--json` |
| `dw env:list` | 列出配置档，默认对字面令牌脱敏。 | `--show-token`, `--json`, `--output=jsonl` |
| `dw env:show [name]` | 展示一个配置档，默认当前配置档。 | `--show-token`, `--json` |
| `dw env:use <name>` | 设置默认配置档。未知名称会失败。 | `--json` |
| `dw env:delete <name>` | 删除配置档。 | `--json` |

生产配置档优先使用 `--token-env=NAME`，使密钥留在运行时环境中，而非配置档文件中。

## 工作流命令 {#workflow-commands}

| 命令 | 用途 | 重要选项 |
| --- | --- | --- |
| `dw workflow:start` | 通过控制平面启动工作流。 | `--type`, `--workflow-id`, `--business-key`, `--task-queue`, `--duplicate-policy`, `--memo`, `--search-attr key=value`, `--execution-timeout`, `--run-timeout`, `--wait`, 输入选项, `--json` |
| `dw workflow:list` | 列出工作流实例。 | `--type`, `--status`, `--query`, `--limit`, 全局输出选项 |
| `dw workflow:describe <workflow-id>` | 描述当前或选定运行。 | `--run-id`, `--follow`, `--json` |
| `dw workflow:list-runs <workflow-id>` | 列出工作流实例的运行。 | `--json` |
| `dw workflow:show-run <workflow-id> <run-id>` | 展示单次运行。 | `--follow`, `--json` |
| `dw workflow:history <workflow-id> <run-id>` | 读取运行历史事件。 | `--follow`, `--page-size`, `--json` |
| `dw workflow:history-export <workflow-id> <run-id>` | 导出运行历史包。外部负载仍为引用。 | `--output-file`, 全局选项 |
| `dw workflow:history-archive <workflow-id> <run-id> <directory>` | 为已关闭的运行写出自包含且经过验证的归档，包括每个外部负载的字节（native Server）。 | `--hold-ttl`, `--json`, 全局选项 |
| `dw workflow:history-archive-check <directory>` | 仅凭归档自身的文件验证历史归档。 | `--json` |
| `dw workflow:signal <workflow-id> <signal-name>` | 发送信号。 | `--request-id`, `--run-id`, 输入选项, `--json` |
| `dw workflow:query <workflow-id> <query-name>` | 执行只读工作流查询。 | `--run-id`, 输入选项, `--json` |
| `dw workflow:update <workflow-id> <update-name>` | 提交或执行工作流更新。 | `--wait=accepted\|completed`, `--request-id`, `--run-id`, 输入选项, `--json` |
| `dw workflow:update-outcome <workflow-id> <update-id>` | 读取保留的更新结果，不重新提交更新。 | `--wait=accepted\|completed`, `--wait-timeout`, `--json` |
| `dw workflow:cancel [workflow-id]` | 将单个工作流或选定批次关闭为已取消；不运行工作流代码清理。 | `--reason`, `--run-id`, `--all-matching`, `--type`, `--status`, `--limit`, `--yes`, `--json` |
| `dw workflow:terminate <workflow-id>` | 强制终止工作流。 | `--reason`, `--run-id`, `--json` |
| `dw workflow:repair <workflow-id>` | 请求 Server 修复卡住或可重试运行。 | `--json` |
| `dw workflow:redrive <workflow-id> <run-id>` | 在一个复用已完成步骤的新运行中继续失败的运行。参见 [对失败的运行执行 redrive](../failures-and-recovery.md#redrive)。 | `--request-id`, `--json` |
| `dw workflow:archive <workflow-id>` | 归档已关闭运行。 | `--reason`, `--json` |

示例：

```bash
dw workflow:start \
  --type=App\\Workflows\\ProcessOrder \
  --workflow-id=order-123 \
  --task-queue=payments \
  --input='["order-123"]' \
  --json

dw workflow:update order-123 approve --wait=completed --input='["manager"]'
dw workflow:cancel --all-matching='WorkflowType = "ImportJob"' --limit=25 --yes
```

`workflow:start`、`workflow:signal`、`workflow:query` 和 `workflow:update` 根据 Server 公布的请求契约验证规范请求字段。非规范的旧别名在请求发送前即被拒绝。

### 重试信号或更新 {#retry-a-signal-or-update}

`workflow:signal` 和 `workflow:update` 将命令键作为请求体中的 `request_id` 发送：使用 `--request-id` 的值，或者每次调用生成一个 `cli-signal-…` 或 `cli-update-…` 键。CLI 每个命令只发送一次，从不自动重发。响应丢失后，CLI 会打印所用的键，该键也位于 JSON 错误信封的 `request_id` 中。使用相同的 `--request-id`、名称、输入和 `--run-id` 重复同一命令：

```bash
dw workflow:signal order-123 approve --input='["Grace"]' --request-id=approve-order-123
```

在原生 Server 3.9.2 及更高版本上，重试会返回原始回执（`Retained: yes`），且不记录任何内容。使用 CLI 2.11.0 及更高版本时：

- 相同键配合不同的名称、输入或运行目标，以退出码 `9`（`request_id_conflict`）退出。
- 与有歧义的旧版标识匹配的键，以退出码 `10`（`request_id_ambiguous`）退出。
- 旧版回执会打印 `Intent Verified: no (legacy receipt; ...)`。它是原始接收记录，不能证明本次重试的输入与之匹配。

这两种拒绝都不会记录任何内容；不要原样重复。CLI 2.10.0 及更早版本对这两种拒绝都以退出码 `2` 退出。键的长度为 1 到 255 个 Unicode 字符，按原样精确比较。Server 契约见[信号与更新命令键](./server-api-reference.md#command-keys)。

### 读取更新结果 {#read-update-outcome}

CLI 2.8 及更高版本可以通过 `update_id` 读取已接受的更新，前提是 Server 公布 `capabilities.update_outcome_reads`（native 3.6.0 及更高版本）。请使用接受回执中的 ID：

```bash
dw workflow:update-outcome order-123 "$UPDATE_ID"
dw workflow:update-outcome order-123 "$UPDATE_ID" --wait=completed --wait-timeout=30
```

默认的 `--wait=accepted` 会立即返回。已接受但尚未完成的更新仍处于待完成状态，完成等待超时后也一样。已完成的更新可以返回 null。`--json` 返回经过校验的回执，请用其中的 `update_status` 区分这些情况。每次调用只读取一次结果，绝不重新提交更新。

`--wait-timeout` 要求使用 `--wait=completed`，且值为至少一秒的整数。更新失败时退出码为 2。未知或已清理的更新 ID 对应退出码 5，但这不能证明该更新从未被接受。如果 Server 不支持此能力（包括 PHP Server 2.x），命令会在发送结果请求前以 8 退出。

### 历史归档 {#history-archives}

`dw workflow:history-archive`（dw 2.13.0 或更高版本、native Server 3.0.3 或更高版本、管理员凭据）将一个已关闭的运行写入目录。它使用 Server 的历史导出、外部负载获取和备份保留锁路由。该目录包含 Server 的历史导出、导出所引用的每个外部负载的确切字节、记录每个对象编解码器、长度和 SHA-256 的 `manifest.json`，以及 `receipt.json`。

复制过程如下：

1. dw 获取 Server 的外部负载备份保留锁，确保复制期间不会回收任何负载。
2. dw 对每个对象只获取一次，并检查其长度和摘要。
3. dw 从磁盘验证整个目录。
4. dw 确认保留锁从未失效。
5. 只有在此之后，dw 才写入回执。

无论走哪条路径，保留锁都会被释放，包括 Ctrl-C（退出码 130），以及 Unix 上的 SIGTERM（退出码 143）。收到信号后不会写入回执。

`--hold-ttl` 以秒为单位设置保留锁的租期：默认 900，范围为 60 到 3600。每个对象必须在租期的一半内到达，因此对于大型对象请调高该值。

该命令报告以下三种结果之一：

| 结果 | 退出码 | 含义 |
| --- | --- | --- |
| `verified` | 0 | 归档完整。 |
| `incomplete` | 1 | 未写入回执。再次运行同一命令即可继续。 |
| `refused` | 2 | 未复制任何内容。该运行仍处于打开状态、已清理或已脱敏，其历史存在序号缺口，或者它包含运行时传输无法获取的引用。 |

其他备份也使用同一个保留锁，因此在其他备份持有该锁时，复制会以 HTTP 409（退出码 2）被拒绝；请稍后重试。非管理员令牌会收到 HTTP 403（退出码 4），且不会复制任何内容。Server 不提供备份保留锁路由或 `--hold-ttl` 无效时，退出码为 1。其他连接、认证和 Server 错误保持其通常的退出码。

`dw workflow:history-archive-check <directory>` 不需要 Server。它会读回每个文件，并报告 `verified`、针对每项失败检查附带编码发现的 `incomplete`，或 `refused`。

native Server 3.30.0 仅新增离线验证命令 `durable-workflow-server history-archive verify <directory>`，`dw workflow:history-archive` 并不需要它。该验证命令只读取目录，输出 JSON 报告，并且仅在结果为 `verified` 时以 0 退出。

归档仅涵盖所选运行，不是数据库备份。归档以未加密形式写入，其生命周期由应用负责。格式、范围和发现代码见 Server 的[历史归档指南](https://github.com/durable-workflow/server/blob/main/docs/history-archives.md)。

## 服务调用检查 {#service-call-inspection}

用 `dw service-call:describe <endpoint> <service> <operation> <call-id>` 检查端点命名空间中的一个持久 Nexus 调用。例如，`dw service-call:describe billing invoices create call-42 --namespace=shared --json` 返回完整 Server 响应。

响应保留原始调用方和关联目标、调用截止时间、状态、结果、尝试记录、类型化失败及保留的负载引用。成功结果仍是无损 Avro `result_envelope` 值。已接受或已启动的调用仍为待处理，不能当成成功完成结果。

命令只发出一次 GET。它不请求重试、取消或外部对象下载。Server 在提供读取时，可以将调用与关联工作流终态结果进行协调。命名空间授权及端点、服务、操作、调用选择器均适用。

## 桥接适配器命令 {#bridge-adapter-commands}

桥接命令是集成事件的有限入口和交接工具。它们调用 Server 桥接适配器接口，在 JSON 模式返回 `durable-workflow.v2.bridge-adapter-outcome.contract` 结构。它们不执行工作流代码，也不负责工作流状态转换。

| 命令 | 用途 | 重要选项 |
| --- | --- | --- |
| `dw bridge:webhook <adapter>` | 发送一个 webhook 桥接事件，通过控制平面启动、发送信号或更新工作流。 | `--action=start_workflow\|signal_workflow\|update_workflow`, `--idempotency-key`, `--target`, 输入选项, `--correlation`, `--json` |

示例：

```bash
dw bridge:webhook stripe \
  --action=start_workflow \
  --idempotency-key=stripe-event-1001 \
  --target='{"workflow_type":"orders.fulfillment","task_queue":"external-workflows","business_key":"order-1001"}' \
  --input='{"order_id":"order-1001"}' \
  --json

dw bridge:webhook pagerduty \
  --action=signal_workflow \
  --idempotency-key=pd-event-3003 \
  --target='{"workflow_id":"wf-remediation-42","signal_name":"incident_escalated"}' \
  --input='{"severity":"critical"}'
```

使用桥接结果字段，不要仅凭 HTTP 状态推断行为。`outcome`、`reason`、`control_plane_outcome`、`idempotency_key` 及已脱敏的 `target` 摘要，是重复、路由未命中、格式错误负载及已接受交接的自动化契约。

## 计划命令 {#schedule-commands}

| 命令 | 用途 | 重要选项 |
| --- | --- | --- |
| `dw schedule:create` | 创建计划。 | `--schedule-id`, `--workflow-type`, `--cron`, `--interval`, `--task-queue`, `--timezone`, `--execution-timeout`, `--run-timeout`, `--overlap-policy`, `--jitter`, `--max-runs`, `--paused`, `--note`, 输入选项, `--json` |
| `dw schedule:list` | 列出计划。 | `--status`, `--type`, `--query`, `--limit`, `--next-page-token`, `--json` |
| `dw schedule:describe <schedule-id>` | 描述一个计划。 | `--json` |
| `dw schedule:update <schedule-id>` | 更新计划规范或工作流输入。 | 计划创建选项, 输入选项, `--json` |
| `dw schedule:pause <schedule-id>` | 暂停计划。 | `--note`, `--json` |
| `dw schedule:resume <schedule-id>` | 恢复计划。 | `--note`, `--json` |
| `dw schedule:trigger <schedule-id>` | 立即触发计划。 | `--overlap-policy`, `--json` |
| `dw schedule:backfill <schedule-id>` | 补跑某个时间窗口。 | `--start-time`, `--end-time`, `--overlap-policy`, `--json` |
| `dw schedule:delete <schedule-id>` | 删除计划。 | `--json` |

创建基于时间间隔的计划时，使用 `--cron` 或 `--interval` 之一。部署时注册但暂不启动工作时，使用 `--paused`。

### 筛选计划并分页读取 {#schedule-list-filters}

`dw schedule:list` 在解析后的命名空间中返回一页筛选结果。省略 `--namespace` 时，只查询解析后的默认命名空间，不会查询所有命名空间。状态、工作流类型和可见性条件通过 `AND` 组合。这些选项已通过[常规发布 CLI 和 PHP Server 的验证](https://github.com/durable-workflow/durable-workflow.github.io/issues/402#issuecomment-6370122227)。

| CLI 选项 | Server 查询参数 | 含义 |
| --- | --- | --- |
| `--status` | `status` | `active` 或 `paused`。 |
| `--type` | `workflow_type` | 精确匹配的工作流类型。 |
| `--query` | `query` | 计划可见性表达式。 |
| `--limit` | `page_size` | 每页1至200条，默认50条。 |
| `--next-page-token` | `next_page_token` | 上一次响应返回的不透明继续令牌。 |

对于已存在且已注册 keyword 属性 `Region` 的 `production` 命名空间，列出区域为 `eu`、任务队列为 `orders`、已暂停的 `orders.rollup` 计划：

```bash
dw schedule:list --namespace=production --status=paused --type=orders.rollup \
  --query='Region = "eu" AND TaskQueue = "orders"' --limit=25 --json
```

读取 JSON 响应中的 `next_page_token`，将其值赋给 `NEXT_PAGE_TOKEN`。下一页继续使用相同的命名空间和筛选条件：

```bash
dw schedule:list --namespace=production --status=paused --type=orders.rollup \
  --query='Region = "eu" AND TaskQueue = "orders"' --limit=25 --json \
  --next-page-token="$NEXT_PAGE_TOKEN"
```

令牌属于特定命名空间和筛选条件。更改筛选条件或收到游标过期拒绝后，应不带令牌重新遍历。每次调用读取当前页面，并非固定快照。支持的查询语法和响应字段见[计划列表 API 约束与拒绝原因](/docs/polyglot/server-api-reference#schedule-list-filters)。

## Worker 与任务队列命令 {#worker-and-task-queue-commands}

| 命令 | 用途 | 重要选项 |
| --- | --- | --- |
| `dw worker:register [worker-id]` | 注册 Worker，并提供容量和兼容性元数据，同时输出其[注册令牌](#worker-registration-token)。 | `--task-queue`, `--runtime`, `--sdk-version`, `--build-id`, `--workflow-type`, `--activity-type`, `--max-workflow-tasks`, `--max-activity-tasks`, `--capability`, `--json` |
| `dw worker:list` | 列出 Worker。 | `--task-queue`, `--status`, 全局输出选项 |
| `dw worker:describe <worker-id>` | 描述一个 Worker。 | `--json` |
| `dw worker:heartbeat <worker-id>` | 报告已注册 Worker 仍然存活，避免其变为过期；可只报告一次，也可每隔 `--interval` 秒报告一次，直到被中断。 | `--interval`, `--registration-token`, `--json` |
| `dw worker:deregister <worker-id>` | 注销一个 Worker。 | `--json` |
| `dw task-queue:list` | 列出活动任务队列和准入状态。 | 全局输出选项 |
| `dw task-queue:describe <queue>` | 描述 Worker 容量、租约、派发预算及待处理查询任务容量。 | `--json` |
| `dw task-queue:build-ids <queue>` | 检查一个队列各构建 ID 群组状态及发布状态。 | `--json` |
| `dw task-queue:drain <queue>` | 将构建 ID 群组标记为排空，使其停止认领新任务。 | `--build-id <value>`, `--unversioned`, `--json` |
| `dw task-queue:resume <queue>` | 清除之前的排空，使群组能再次认领新任务。 | `--build-id <value>`, `--unversioned`, `--json` |
| `dw task-queue:retirement <queue>` | 显示仍在阻止退役某个构建群组或整个队列的内容，包括数量、示例和恢复步骤。只读。 | `--build-id <value>`, `--unversioned`, `--json` |
| `dw task-queue:retire <queue>` | 仅当没有任何内容依赖它时，才退役某个构建群组或整个队列；被拒绝时不会做任何更改。 | `--build-id <value>`, `--unversioned`, `--expected-revision <revision>`, `--json` |
| `dw task-queue:pause-activities <queue>` | 在一个任务队列上暂停新的活动派发，直到恢复。 | `--reason <text>`, `--json` |
| `dw task-queue:resume-activities <queue>` | 恢复已暂停任务队列上的活动派发。 | `--json` |
| `dw task-queue:activity-dispatch <queue>` | 显示活动派发是否已暂停，以及由谁、在何时、因何暂停或恢复。 | `--json` |

任务队列命令是诊断限流、容量和缺少 Worker 的首选运维视图。这些字段背后的 Server 策略见[任务队列准入](/docs/polyglot/task-queue-admission)，完整的无版本到有版本切换、金丝雀、排空和回滚生命周期见 [Worker 构建 ID 发布](/docs/polyglot/worker-build-id-rollout)。

`dw task-queue:drain` 和 `dw task-queue:resume` 都要求用 `--build-id <value>` 定位特定构建群组，或用 `--unversioned` 定位未注册 `build_id` 的 Worker 群组。组合两者会立即返回无效选项错误。两个命令都幂等：重复排空不会移动已记录的 `drained_at` 时间戳，恢复已活动群组则无操作。

`dw task-queue:retirement` 和 `dw task-queue:retire`（CLI 2.12.0 及更高版本）检查并退役一个构建群组（`--build-id <value>` 或 `--unversioned`），两个选项都不带时则作用于队列上的所有群组：

```bash
dw task-queue:retirement orders --build-id build-2026.04.20-a3f
dw task-queue:retire orders --build-id build-2026.04.20-a3f --expected-revision=sha256:...
```

检查是只读的。目标可退役时，它会打印对应的 `dw task-queue:retire` 命令，并绑定到所检查的清单修订版本。服务器在退役时会重复这项检查。被拒绝的退役返回 HTTP 409，且不做任何更改：`dw` 会列出每个阻碍项及其恢复步骤，并以代码 `2` 退出。两个命令都需要通告 `capabilities.worker_build_retirement` 的服务器（原生 Server 3.14.0 或更高版本）；对于其他任何服务器，`dw` 会在发送请求前以代码 `8` 退出。完整流程请参见[退役构建或队列](/docs/polyglot/worker-build-id-rollout#retire-a-build-or-queue)。

`dw task-queue:pause-activities`、`dw task-queue:resume-activities` 和 `dw task-queue:activity-dispatch`（CLI 2.7.0 及以后）用于暂停、恢复和查看所选 namespace 中一个任务队列的活动派发，例如在下游服务故障期间：

```bash
dw task-queue:pause-activities orders --reason='payments vendor outage'
dw task-queue:activity-dispatch orders
dw task-queue:resume-activities orders
```

队列暂停期间，该队列上的活动任务都不会被租用。就绪任务保持就绪并保留尝试次数，正在运行的活动会运行完成，活动截止时间继续计时，因此 schedule-to-start 或 schedule-to-close 超时仍会触发。工作流任务、信号、查询和更新照常投递。`--reason` 最多 1000 个字符。暂停和恢复都幂等：`--json` 返回 Server 的 `outcome`（`paused`、`already_paused`、`resumed` 或 `not_paused`）以及 `activity_dispatch` 状态。暂停不是构建 ID 排空：要停止某个构建的 Worker，请使用 `dw task-queue:drain`。

这三个命令需要声明 `capabilities.task_queue_activity_dispatch_pause` 的 Server（原生 Server 3.8.0 或更高版本）。对于其他任何 Server，包括已发布的 PHP Server 2.x，`dw` 会在发送请求之前以退出码 `8` 退出。当 Server 报告活动派发状态时，`dw task-queue:describe` 和 `dw task-queue:list` 会显示该状态。

## 不使用 SDK 的 Worker 和客户端 {#scaffold}

`dw scaffold` 为不适合使用 SDK 的场合编写小型 Worker 或客户端，例如 cron 任务、CI 步骤或极简容器。它需要 `dw` 2.39.0 或更高版本：

```bash
# A worker for the activity type greet
dw scaffold worker --kind=activity --type=greet --queue=demo

# A worker for the workflow type greeting, which runs greet and returns its result
dw scaffold worker --kind=workflow --type=greeting --queue=demo

# A script that starts greeting, reads its result, and sends signals, updates and messages
dw scaffold client --type=greeting --queue=demo
```

启动两个 Worker，然后运行工作流：

```bash
dw server:start-dev            # in its own terminal
./greet-activity-worker.sh     # in its own terminal
./greeting-workflow-worker.sh  # in its own terminal

./client.sh start hello-1 '["Ada"]'
./client.sh result hello-1     # "Hello, Ada!"
```

| 选项 | 含义 |
| --- | --- |
| `--lang` | `bash`（默认）或 `python`。Python 文件名使用下划线，例如 `greet_activity_worker.py`。 |
| `--kind` | Worker 运行的内容：`activity` 或 `workflow`。 |
| `--type` | 活动类型或工作流类型。客户端启动的就是这个工作流类型，默认为 `greeting`。 |
| `--queue` | 任务队列，默认为 `default`。 |
| `--out` | 写入文件的目录，默认为当前目录。 |
| `--force` | 替换你改动过的文件。不带此选项时，`dw` 不会动这些文件，并以退出码 2 退出。 |

每个脚本都会读取与它写在同一目录的 `avro_json.sh` 或 `avro_json.py`，因此请将两者一起复制。两种语言的 Worker 可以共同服务同一个工作流。

**要求**。Bash 脚本需要 curl 和 jq 1.7 或更高版本。Python 脚本需要 Python 3.9 或更高版本，无需安装其他任何内容。两者都需要原生 Server 3.74.0 或更高版本；Worker 发现 Server 版本较早时，会说明这一点并停止。它们使用 `DURABLE_WORKFLOW_SERVER_URL`、`DURABLE_WORKFLOW_AUTH_TOKEN` 和 `DURABLE_WORKFLOW_NAMESPACE` 连接；未设置这些变量时，则连接到 `dw server:start-dev`。

**Server 设置**。`dw server:start-dev` 已打开 Avro JSON 设置。在其他任何 Server 上，这些设置都是关闭的，需要你[将其打开](/docs/polyglot/avro-json-workers/#switches-and-capabilities)。活动 Worker 需要三个活动设置，工作流 Worker 需要三个工作流设置，客户端的 `signal`、`update` 和 `message` 则各需要一个[客户端输入](/docs/polyglot/avro-json-workers/#client-input)设置。缺少设置时，脚本会指出是哪一项。

**你要编辑的函数**。活动 Worker 的 `handle()` 接收活动的参数并返回其结果。在 bash 中，它从 `$1` 以 JSON 数组形式接收参数，并将结果以 JSON 形式打印出来；有命令失败时活动即失败，并以 stderr 作为失败消息。在 Python 中，它接收并返回 Python 值，抛出异常时活动即失败。工作流 Worker 的 `handle()` 接收参数和目前已有的结果，并返回下一步：一个活动、一个结果或一个失败。

**重试**。活动尝试多少次由工作流决定，而不是由 Worker 决定。没有 `retry_policy` 时，活动只有一次尝试，因此 Worker 被强制终止时，它正在运行的活动就会失败。生成的工作流 Worker 展示了如何允许更多次尝试。`handle()` 运行期间，Worker 会为它对该活动的认领续期。按 Ctrl+C 或发送 SIGTERM 时，Worker 会先完成当前活动并报告结果，然后退出。

**值类型**。值保持其类型，映射保持其成员的顺序。Python 使用 `int`、`float`、`str` 和 `bytes`。在 bash 中，以及在两种语言的客户端命令行上：

- `7` 是整数，`7.0` 是小数。jq 在计算时会去掉 `.0`，因此 `14 / 2` 得到整数 `7`。要让结果保持为小数，请使用 `avro_json.sh` 中的 `double` 函数：`jq "$AVRO_JSON .[0] / 2 | double"`。
- 字节写作 `{"$type": "bytes", "base64": "AP8="}`。

客户端的 `start` 发送普通 JSON。它无法携带字节，而空对象 `{}` 到达工作流时会变成空数组。

**何时改用 SDK**。生成的工作流 Worker 适合一系列固定的活动。它不会重放工作流代码，因此信号、定时器、并行步骤、子工作流和版本化的变更都需要 SDK。大于命名空间[外部负载存储](/docs/features/external-payload-storage/)阈值的值也需要 SDK，因为这些脚本无法读取它们，遇到时会给出消息并停止。

## Worker 协议命令 {#worker-protocol-commands}

这些命令是用于诊断、冒烟测试和非 SDK Worker 实验的底层协议工具。普通 Worker 应使用其 SDK 的 Worker 循环，或使用 [`dw scaffold`](#scaffold) 生成的脚本。

| 命令 | 用途 | 重要选项 |
| --- | --- | --- |
| `dw workflow-task:poll <worker-id>` | 轮询一个工作流任务。 | `--task-queue`, `--build-id`, `--poll-request-id`, `--history-page-size`, `--accept-history-encoding`, `--registration-token`, `--json` |
| `dw workflow-task:history <task-id> <page-token>` | 获取已租用工作流任务的下一页历史。 | `--lease-owner`, `--attempt`, `--registration-token`, `--json` |
| `dw workflow-task:complete <task-id> <attempt>` | 使用 JSON 结果或命令负载完成一个工作流任务，并以 Avro 负载发送。 | `--lease-owner`, `--complete-result`, `--command`, `--registration-token`, `--json` |
| `dw workflow-task:fail <task-id> <attempt>` | 报告工作流任务执行失败，用于重试或诊断。不同于使用 `fail_workflow` 命令完成任务。 | `--lease-owner`, `--message`, `--type`, `--stack-trace`, `--registration-token`, `--json` |
| `dw query-task:poll <worker-id>` | 轮询并租用一个路由工作流查询任务。 | `--task-queue`, `--json` |
| `dw query-task:complete <query-task-id> <attempt>` | 使用 JSON 结果及匹配封装完成已租用查询任务。 | `--lease-owner`, `--result`, `--registration-token`, `--json` |
| `dw query-task:fail <query-task-id> <attempt>` | 使用机器可读原因报告已租用查询任务失败。 | `--lease-owner`, `--message`, `--reason`, `--type`, `--stack-trace`, `--registration-token`, `--json` |
| `dw activity-task:poll <worker-id>` | 轮询并租用一个活动任务。 | `--task-queue`, `--build-id`, `--poll-request-id`, `--registration-token`, `--json` |
| `dw activity:complete <task-id> <attempt-id>` | 使用 JSON 结果完成一个已租用活动尝试，并以 Avro 负载发送。 | `--lease-owner`, 输入选项, `--registration-token`, `--json` |
| `dw activity:fail <task-id> <attempt-id>` | 使一个已租用活动尝试失败。 | `--lease-owner`, `--message`, `--type`, `--non-retryable`, `--details`, `--registration-token`, `--json` |

Worker 侧执行失败（例如重放不匹配或反序列化错误）使用 `workflow-task:fail`，目标为 `POST /worker/workflow-tasks/{taskId}/fail`。用让工作流失败的工作流命令完成任务是另一件事，应通过 `workflow-task:complete` 及相应命令负载完成。

`query-task:poll`、`query-task:complete` 和 `query-task:fail` 驱动 `/worker/query-tasks/…` 的路由查询 Worker 接口。普通 Worker 通过 SDK 查询处理器拉取查询任务；CLI 接口用于诊断、CLI/SDK 对等检查和非 SDK Worker 实验。查询任务失败默认使用 `--reason=query_rejected`；请使用 `unknown_query`、`decode_failure` 或运行时专属标识等稳定原因字符串，使调用方区分预期拒绝和运行时错误。native Server 只会把查询路由到注册了 `query_tasks` 能力的 Worker，因此在 CLI Worker 轮询查询任务之前，请使用 `--capability=query_tasks` 注册它。

### Worker 注册令牌 {#worker-registration-token}

native Server 3.50.0 及更高版本会拒绝未携带租约所有者当前 Worker 注册令牌的租约请求，`dw server:start-dev` 运行的开发 Server 也是如此。发送租约请求的命令有 `workflow-task:complete`、`workflow-task:fail`、`workflow-task:history`、`activity:complete`、`activity:fail`、`query-task:complete` 和 `query-task:fail`；`worker:heartbeat` 也需要它。缺少令牌时，Server 返回 `409 lease_credential_mismatch`。CLI 2.17.1 及更高版本从 `--registration-token` 发送令牌；未提供该选项时，则从环境变量 `DURABLE_WORKFLOW_WORKER_REGISTRATION_TOKEN` 发送。`workflow-task:poll` 和 `activity-task:poll` 也会发送它。

该令牌就是 `worker:register` 返回的 `registration_token`。人类可读输出会显示它，`--json` 也会包含它：

```bash
export DURABLE_WORKFLOW_WORKER_REGISTRATION_TOKEN=$(dw worker:register cli-worker \
  --task-queue=orders --workflow-type=orders.Checkout --capability=query_tasks \
  --json | jq -r .registration_token)
dw workflow-task:poll cli-worker --task-queue=orders --json
```

使用同一 Worker ID 再次注册会替换令牌，旧令牌随即失效。请为每个运行中的 Worker 分配各自的 ID。Server 会停止向 30 秒内未上报的注册提供任务。从 CLI 2.18.0 起，`dw worker:heartbeat` 会报告 Worker 仍然存活；使用 `--interval` 时，它会持续重复，直到被中断或某次心跳被拒绝。手动驱动 Worker 时，请让一个心跳进程在后台持续运行：

```bash
dw worker:heartbeat cli-worker --interval=10 &
```

工作流结果、活动参数和结果、失败详情以及查询结果都是 Avro 负载。从 CLI 2.18.0 起，`dw` 以 JSON 形式接收它们，并像各 SDK 一样，使用 Rust SDK 的编解码器将每一项编码为 `{"codec":"avro","blob":"..."}` 封装。这涵盖 `--complete-result`、每个 `--command` 的负载字段、`activity:complete` 输入、`activity:fail --details` 和 `query-task:complete --result`。未带结果完成的工作流任务返回 null。显式封装（例如已租用任务的 `arguments` 封装）会原样发送：

```bash
dw workflow-task:complete TASK_ID ATTEMPT --lease-owner=cli-worker \
  --command='{"type":"schedule_activity","activity_type":"orders.charge","arguments":["order-42"],"queue":"orders"}'
dw activity:complete TASK_ID ATTEMPT_ID --lease-owner=cli-worker --input='{"charged":true}'
dw workflow-task:complete TASK_ID ATTEMPT --lease-owner=cli-worker --complete-result='{"total":42}'
```

### 工作流任务历史分页 {#workflow-task-history-pages}

`workflow-task:history` 是 Worker 平面历史分页端点的 CLI 诊断封装。仅在 `workflow-task:poll` 返回带 `next_history_page_token` 的已租用工作流任务后使用；普通 Worker 应让 SDK 获取额外历史分页。

<!-- docs-example id="cli.workflow-task-history.command" -->
```bash
dw workflow-task:history workflow-task-01 history-page-2 \
  --lease-owner=python-worker-1 \
  --attempt=2 \
  --json
```

JSON 输出是 Server 原始响应，不重命名字段：

<!-- docs-example id="cli.workflow-task-history.response" -->
```json
{
  "history_events": [
    {"event_id": 2, "event_type": "ActivityScheduled", "payload": {}}
  ],
  "total_history_events": 4,
  "next_history_page_token": "history-page-3"
}
```

自动化应读取 `history_events`、`total_history_events` 和 `next_history_page_token`。Worker 历史端点不使用控制平面运行历史的 `events` 或 `next_page_token` 字段。

## 命名空间与搜索属性命令 {#namespace-and-search-attribute-commands}

| 命令 | 用途 | 重要选项 |
| --- | --- | --- |
| `dw namespace:list` | 列出命名空间。 | 全局输出选项 |
| `dw namespace:create <name>` | 创建命名空间。 | `--description`, `--retention`, `--json` |
| `dw namespace:describe <name>` | 描述一个命名空间。 | `--json` |
| `dw namespace:update <name>` | 更新命名空间元数据。 | `--description`, `--retention`, `--json` |
| `dw namespace:set-storage-driver <name> <driver>` | 配置编码负载超过外移阈值时使用的命名空间外部负载存储策略。 | `--threshold-bytes`, `--uri`, `--disable`, `--json` |
| `dw storage:test` | 通过选定命名空间存储策略或驱动覆盖值，往返测试小型内联负载及大型外移负载。 | `--driver=local`, `--small-bytes`, `--large-bytes`, 全局选项, `--json` |
| `dw search-attribute:list` | 列出搜索属性。 | 全局输出选项 |
| `dw search-attribute:create <name> <type>` | 注册搜索属性。 | `--json` |
| `dw search-attribute:delete <name>` | 删除搜索属性。 | `--json` |

搜索属性类型为兼容 Server 的值，例如 `keyword`、`text`、`int`、`double`、`bool`、`datetime` 和 `keyword_list`。

外部负载存储命令调用 Server 命名空间存储 API。Server 只使用 `local` 驱动存储外部负载，存放在 `--uri` 以 `file://` URI 指定的文件系统目录中。未指定 `--uri` 时，Server 使用其工作目录下的 `storage/app/external-payloads/<namespace>`。在多节点部署中，请在每个 Server 进程的相同路径上挂载同一个共享目录。用 `--disable` 保留策略记录，同时阻止新的外移。

`dw` 只接受 `local` 作为 `namespace:set-storage-driver` 和 `storage:test --driver` 的驱动。从 CLI 2.35.0 起，它会以 `driver must be one of: local.` 拒绝任何其他驱动（包括 `s3`、`gcs` 和 `azure`），并拒绝为 `--disk`、`--bucket`、`--prefix`、`--region`、`--endpoint` 或 `--auth-profile` 指定的值。两种拒绝都以退出码 1 结束，且不发送任何请求。更早的 CLI 版本会发送这些请求：Server 会以 `422 development_external_storage_driver_unqualified` 拒绝指定其他驱动的策略，对 `local` 策略只保留 `--uri`，并且当 `storage:test --driver` 指定的驱动不是该命名空间所用的驱动时，返回 `storage_driver_unavailable`。

示例：

```bash
dw namespace:set-storage-driver billing local \
  --uri=file:///var/lib/durable-workflow/payloads/billing \
  --threshold-bytes=2097152 \
  --json

dw storage:test --namespace=billing --large-bytes=2097152 --json
dw storage:test --namespace=billing --driver=local --small-bytes=128 --large-bytes=3145728 --json
```

JSON 模式中，`namespace:set-storage-driver` 返回带 `external_payload_storage` 策略的命名空间负载。`storage:test` 返回诊断状态及 `small_payload` 和 `large_payload` 结果对象；自动化应根据这些字段分支，不解析供人阅读的表格。

此诊断也是最快的引用封装契约运维检查。大负载结果通过，证明选定策略能写入编码字节、返回 `durable-workflow.v2.external-payload-reference.v1` 引用、读回对象，并验证 `size_bytes` 和 `sha256`。允许工作流通过此命名空间外移负载前，应先将失败诊断视为存储策略问题处理。

## 系统命令 {#system-commands}

系统命令将 Server 维护轮次暴露为显式、可脚本化操作。

| 命令 | 用途 | 重要选项 |
| --- | --- | --- |
| `dw system:repair-status` | 展示工作流修复积压/状态。 | `--json` |
| `dw system:repair-pass` | 运行一次修复轮次。 | `--run-id`, `--limit`, `--json` |
| `dw system:activity-timeout-status` | 展示活动超时积压/状态。 | `--json` |
| `dw system:activity-timeout-pass` | 运行一次活动超时轮次。 | `--task-id`, `--limit`, `--json` |
| `dw system:retention-status` | 展示保留期积压/状态。 | `--json` |
| `dw system:retention-pass` | 运行一次保留期清理轮次。 | `--run-id`, `--limit`, `--json` |

操作手册应先用状态命令，再用执行轮次命令，让运维人员在变更 Server 状态前看到待处理范围。

## 模式命令 {#schema-commands}

| 命令 | 用途 | 重要选项 |
| --- | --- | --- |
| `dw schema:list` | 列出已发布的机器可读模式。 | 无需 Server 连接 |
| `dw schema:show <command-name>` | 展示一个命令输出随包附带的 JSON Schema。 | `--output=json\|jsonl`; 无需 Server 连接 |
| `dw schema:manifest` | 展示模式清单。 | 无需 Server 连接 |

AI 客户端或 CI 任务需要当前控制平面、响应或输出契约且不想抓取自然语言文档时，可使用模式命令。[当前 v4 清单](https://durable-workflow.github.io/cli-json-envelopes/v4/manifest.json) 通过公开解析器和摘要绑定每个 JSON 封装及记录级 JSONL 模式。其工作流启动/运行和查询/更新负载字段仅接受 `avro` 编解码器。保留的 [v3 清单](https://durable-workflow.github.io/cli-json-envelopes/v3/manifest.json) 和 [v2 清单](https://durable-workflow.github.io/cli-json-envelopes/v2/manifest.json) 仍以原始字节提供给固定修订版的消费者。

## 输出与退出契约 {#output-and-exit-contract}

命令返回单个对象时使用 `--output=json`，列表命令为流处理器提供输入时使用 `--output=jsonl`。供人阅读的表格可以随时间改进；JSON 字段名是自动化契约。

所有命令使用 [CLI 指南](/docs/polyglot/cli#exit-codes)中记录的稳定退出码策略：

| 代码 | 含义 |
| --- | --- |
| `0` | 成功。 |
| `1` | 命令已运行，但发生一般失败。 |
| `2` | 本地用法无效或验证错误。 |
| `3` | 网络或传输失败。 |
| `4` | 认证或授权失败。 |
| `5` | 资源不存在。 |
| `6` | Server 端 `5xx` 失败。 |
| `7` | 超时。 |
| `8` | 兼容性失败：命令在发送请求之前拒绝。 |
| `9` | 信号或更新命令键已指向另一个不同的命令（`request_id_conflict`，CLI 2.11.0+）。 |
| `10` | 信号或更新命令键与有歧义的旧版标识匹配（`request_id_ambiguous`，CLI 2.11.0+）。 |

支持资料包应收集 `dw doctor --output=json`、`dw server:info --output=json` 和 `dw debug workflow <workflow-id> --output=json`。

## 相关指南 {#related-guides}

- [CLI](./cli.mdx) 介绍安装、配置档设置及退出码行为。
- [Server](./server.md) 记录依赖 Server 的命令调用的 HTTP 控制平面。
- [客户端与 Worker 能力](./cli-python-parity.md) 比较 CLI、Go、PHP、Python、Rust 和 TypeScript 的客户端与 Worker 接口。
