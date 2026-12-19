---
sidebar_position: 9
title: AI 辅助开发
description: 让编码代理使用 Durable Workflow Server、其 HTTP API、dw CLI JSON、SDK 和 Waterline，而不是截图和猜测。
tags:
  - ai
  - agents
  - llms
keywords:
  - Durable Workflow AI 文档
  - llms.txt
  - AI 编码助手
---

# AI 辅助开发 {#ai-assisted-development}

编码代理通过有文档、机器可读的接口与 [Durable Workflow Server](/docs/polyglot/server/) 交互时，效果最好。这些接口包括 Server 的 HTTP API、`dw` CLI 的 JSON 输出、Go、PHP、Python、Rust 和 TypeScript SDK，以及 Waterline。不需要任何代理专用的插件或服务器。只要代理能运行 shell 命令或发出 HTTP 请求，就能使用全部接口。

## 文档获取接口 {#retrieval-surfaces}

用以下 LLM 产物让代理以文档为依据：

| 接口 | URL | 用途 |
| --- | --- | --- |
| 规范清单 | `https://durable-workflow.com/llms.txt` | 稳定版 2.0 文档索引。跟随无版本的默认文档路径。 |
| 规范完整包 | `https://durable-workflow.com/llms-full.txt` | 与规范清单对应的单文件文档包。 |
| v1 清单 | `https://durable-workflow.com/llms-1.x.txt` | 固定版本的 1.x 归档。 |
| v1 完整包 | `https://durable-workflow.com/llms-full-1.x.txt` | 固定版本的 1.x 稳定包。 |
| v2 清单 | `https://durable-workflow.com/llms-2.0.txt` | 固定版本的 2.0 索引，与规范清单等价。 |
| v2 完整包 | `https://durable-workflow.com/llms-full-2.0.txt` | 固定版本的 2.0 文档包。 |

稳定版 2.0 工作的默认代理提示应获取 `/llms.txt` 或 `/llms-full.txt`。只有在维护 1.x 应用时才固定 `-1.x.txt` URL。

## 为代理准备 Server {#give-the-agent-a-server}

本地工作时，`dw server:start-dev` 会在 `127.0.0.1:8080` 上运行带内置 SQLite 的原生 Server。它不需要 Docker 或单独安装，会创建默认命名空间，并且只接受回环地址，因此代理可以安全地启动和丢弃它。应用的 SDK Worker 单独运行。

使用已部署的 Server 时，把它保存为 `dw` 环境，并给代理一个权限最小且够用的角色令牌：查看用 `viewer`，启动和操作工作流用 `operator`。然后确认连接：

```bash
dw doctor --output=json
dw server:info --output=json
```

`dw doctor` 以具名字段报告解析后的连接、认证以及客户端与 Server 的兼容性，代理因此可以在做任何改动之前分清配置问题和工作流问题。

## 操作接口 {#operating-surfaces}

代理应优先使用这些接口，而不是截图或文字描述：

- **Server HTTP API。** `GET /api/cluster/info` 发布 Server 版本、协议清单、能力和外部执行契约。控制平面路由见 [Server HTTP API 参考](/docs/polyglot/server-api-reference/)。
- **`dw` CLI。** 每个命令都支持 `--output=json` 并返回[稳定的退出码](/docs/polyglot/cli#exit-codes)。完整列表见 [CLI 参考](/docs/polyglot/cli-reference/)。
- **SDK 客户端。** Go、PHP、Python、Rust 和 TypeScript SDK 共享控制平面和 Worker 契约。它们的角色差异见[客户端与 Worker 能力](/docs/polyglot/cli-python-parity/)。
- **Waterline。** Server 可以提供运维界面 Waterline。所选运行的详情和历史导出包含类型化历史事件、等待、定时器、谱系、完整性检查和持久失败。把它当作证据使用，而不是变更 API。
- **协议 schema。** [协议规范目录](/docs/platform-protocol-specs/)发布这些接口背后的 JSON schema。

代理编辑工作流代码时，引导它通过所选 SDK 的公开 API，用信号或更新处理来自人或 AI 的重复输入，用 [Workflow Streams](/docs/polyglot/workflow-streams/) 处理持久输出。

[代理操作循环](/docs/agent-operating-loop)把这些接口整理成可重复的发现、修改、运行、诊断和修复流程。[代理工具契约](/docs/agent-tooling-contract)定义了它们之间的关系。

## 需要收集的事实 {#facts-to-collect}

当代理需要解释卡住的工作流时，先收集这些事实：

1. `workflow_id` 和 `run_id`
2. 运行的当前状态和最近一次失败摘要
3. 近期类型化历史事件
4. 未完成的等待、定时器和待处理任务
5. Worker 和任务队列的健康状况
6. Server 版本和文档版本，当前产品工作使用 `2.0`

`dw debug workflow <workflow-id> --output=json` 一次调用即可收集其中大部分。这些事实足以把工作流缺陷与 Worker 不可用、缺少凭据、任务队列故障、客户端不兼容或等待运维人员操作区分开。

## 提示结构 {#prompt-shape}

给编码代理明确的约束和操作入口：

```text
Use Durable Workflow docs from https://durable-workflow.com/llms-full.txt.
Work against the Durable Workflow Server configured in dw (run `dw doctor
--output=json` first), or start a local one with `dw server:start-dev`.
Use dw commands with --output=json, the Server HTTP API, and the SDK's
public client for discovery, starts, results, history, and repair.
Diagnose with `dw debug workflow` before repairing, and re-check status and
history afterwards. Never scrape Waterline or parse terminal tables.
```

目标很简单：人学习工作流、活动和重放的不变式，工具通过有文档的契约而不是推测的行为来操作 Server。
