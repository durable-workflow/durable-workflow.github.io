---
sidebar_position: 9.3
title: 代理工具契约
description: 把 Server HTTP API、dw CLI JSON、Server 诊断、Waterline 导出和 SDK fixture 作为一份可由机器操作的 Durable Workflow 契约。
tags:
  - ai
  - agents
  - operations
keywords:
  - Durable Workflow 代理工具
  - AI 工具契约
  - 面向代理的工作流诊断
  - 机器可读的工作流操作
---

# 代理工具契约 {#agent-tooling-contract}

Durable Workflow 通过稳定的契约公开 Server 的事实，让 AI 辅助运维变得可预期。工具不应从 HTML 推断工作流状态，不应把日志当作事实来源来解析，也不应猜测哪种 SDK 行为对应某个 CLI 命令。它应读取文档版本、发现 Server、调用有文档的操作，并报告具名事实。

本页定义代理、脚本、SDK 以及在它们之上构建的任何工具都应保持的契约结构。

## 契约分层 {#contract-layers}

| 层 | 稳定入口 | 契约要求 |
| --- | --- | --- |
| 文档获取 | 规范的 `llms.txt` 和 `llms-full.txt` 跟随稳定版 2.0 文档。`llms-2.0.txt` 和 `llms-full-2.0.txt` 是同一版本线的固定别名。 | 2.0 产品工作使用规范 URL。URL 必须指明已归档的 1.x 版本线时固定 `-1.x.txt`；使用方需要显式主版本 URL 时固定 `-2.0.txt`。 |
| Server 发现 | `GET /api/cluster/info`、`dw server:info --output=json`、`dw doctor --output=json` | 版本、协议和能力清单、认证以及客户端兼容性都是具名字段。 |
| 工作流操作 | Server 控制平面路由；`dw` JSON 命令；Go、PHP、Python、Rust 和 TypeScript SDK 客户端 | 每个客户端都报告工作流 ID、运行 ID、命名空间、任务队列、命令状态和具名失败字段，无需抓取界面。 |
| 诊断 | `dw debug workflow --output=json`、`dw workflow:history --output=json`、`dw task-queue:describe --output=json` | 关于卡住的运行、历史、任务队列、Worker 和兼容性的事实是机器可读且有界的。 |
| 持久证据 | Waterline 中所选运行的详情和历史导出 | 重放、等待、定时器、谱系、投影来源、完整性检查、持久失败以及运维人员可执行的操作都来自类型化状态。 |
| 跨语言一致性 | 共享请求 fixture 和 SDK 测试 | 共享的控制平面操作在 CLI 和各 SDK 之间保持相同的请求结构。 |

每一层都应能单独使用。组合起来，它们为代理提供足够的上下文来做小改动、证明改动有效并解释结果。

## 工具设计 {#mcp-tool-design}

在 Server 之上为代理构建的工具，例如包装脚本或应用自有的代理集成，应直接体现 Durable Workflow 的概念：

- 使用工作流、运行、任务队列、计划、历史、失败、Worker、命名空间和兼容性等产品术语。
- 返回稳定的标识符和具名状态字段，而不是纯文字摘要。
- 对历史、失败和载荷提供有界数组和预览，让客户端无需下载无界追踪即可检查。
- 将发现与变更分开。客户端应能在启动或操作工作流之前询问存在什么以及允许做什么。
- 通过有文档的 Server 操作（如 `workflow:repair`）执行变更，使拒绝结果保持结构化。
- 使用够用的最小 Server 角色：查看用 `viewer`，命令用 `operator`。
- 不要在工具描述或结果元数据中包含密钥值、客户专用主机名或账户专用凭据。

结果应引用人可以通过 `dw`、Waterline 或 SDK 复现的持久工作流事实。

## 命令与 SDK 一致性 {#command-and-sdk-parity}

自动化应能在客户端之间切换而不产生语义偏差：

| 操作类别 | 要求的一致性信号 |
| --- | --- |
| start、signal、update、query、repair、cancel、terminate、archive | CLI 和 SDK 的请求体符合有文档的控制平面结构。 |
| history、describe、list、result | 响应保留稳定标识符、状态名、时间戳和失败字段。 |
| 任务队列和 Worker | 容量、租约、槽位、兼容性和 Worker ID 保持为结构化事实。 |
| 外部执行 | 输入和结果封装保持语言无关，并携带具名的桥接结果。 |

为控制平面操作添加 CLI 命令或 SDK 方法时，优先提供其他客户端可以据此断言的共享 fixture 或有文档的 JSON 示例。可以有面向人的表格，但自动化契约是 JSON 或 JSONL。

## 诊断报告结构 {#diagnosis-report-shape}

工具解释失败或卡住的运行时，报告应包括：

- 文档版本和所用的来源页面
- Server 版本
- 调用的命令或 SDK 方法
- 工作流 ID、运行 ID、命名空间和任务队列
- 当前状态和最近一次持久失败摘要
- 近期类型化历史事件名称
- 待处理的等待、定时器、任务或外部活动租约
- 可用时提供 Worker 和任务队列兼容性事实
- 具名退出码、HTTP 状态、校验错误或阻塞原因
- 是否请求了修复，以及修复是已派发、被拒绝还是不需要

这种结构让报告在不同 Server 部署和所有 SDK 之间通用。

## 诊断与修复 {#root-cause-and-remediation}

使用 `dw` CLI 的 JSON 契约和 Server 控制平面路由检查并修复运行：

```bash
dw debug workflow <workflow-id> --output=json
dw workflow:history <workflow-id> <run-id> --output=json
dw workflow:repair <workflow-id> --output=json
dw system:repair-status --output=json
dw system:repair-pass --output=json
```

这些命令是检查、安全变更、诊断和修复自动化所支持的契约。修复前先诊断，修复后重新读取运行的状态和历史，确认发生了预期的状态转换。

## 代理的护栏 {#guardrails-for-agents}

允许代理自动化繁琐流程，但不允许绕过持久模型：

- 保持工作流编排的确定性。
- 把 I/O、随机数、外部 API 调用和凭据放在活动或外部处理器中。
- 用信号、更新、查询、计划、定时器和消息流控制工作流，而不是临时状态表。
- 把 Waterline 历史导出当作证据，而不是变更 API。
- 除非公开文档明确提到，否则把 Server 的数据库表和内部路由视为实现细节。

这个不变式对人依然清晰可读：工作流记录持久决策，活动执行可能失败的工作，重放必须能够解释发生了什么。工具契约为其余部分提供稳定的入口。

## 相关页面 {#related-pages}

- [AI 辅助开发](./ai-assisted-development.md)
- [代理操作循环](./agent-operating-loop.md)
- [客户端与 Worker 能力](./polyglot/cli-python-parity.md)
- [Server HTTP API 参考](./polyglot/server-api-reference.md)
- [监控](./monitoring.md)
