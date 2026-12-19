---
sidebar_position: 9.1
title: 代理操作循环
description: 让 AI 代理在 Durable Workflow Server 上发现、修改、运行、诊断和修复工作流的操作流程。
tags:
  - ai
  - agents
  - operations
keywords:
  - Durable Workflow 代理循环
  - AI 工作流调试
  - Waterline 历史导出
  - dw JSON 输出
---

# 代理操作循环 {#agent-operating-loop}

当每一步在 Server 上都有稳定的操作入口时，代理最容易操作 Durable Workflow。下面的循环从人学习的同一个不变式开始，然后使用机器可读的契约完成发现、执行、诊断和修复。

## 1. 使用正确的文档版本线 {#1-use-the-right-docs-line}

稳定版 2.0 工作使用规范文档包。它与读者从公开网站访问的无版本默认文档路径一致：

```text
https://durable-workflow.com/llms-full.txt
```

当 URL 本身必须写明当前主版本时，使用 2.0 专用文档包：

```text
https://durable-workflow.com/llms-full-2.0.txt
```

只有在维护 1.x 应用时才使用显式固定的 1.x：

```text
https://durable-workflow.com/llms-full-1.x.txt
```

## 2. 发现 Server {#2-discover-the-local-workflow-surface}

先连接到一个 Server。本地工作时，`dw server:start-dev` 无需其他配置即可在 `127.0.0.1:8080` 上运行一个。然后读取它提供的内容：

```bash
dw doctor --output=json
dw server:info --output=json
dw workflow:list --output=json
dw task-queue:list --output=json
```

这些命令返回 Server 版本、协议和能力清单、命名空间上下文、工作流可见性以及任务队列健康状况。`GET /api/cluster/info` 通过 HTTP 返回同样的发现信息。依赖某项功能前，先在[能力索引](./capabilities.md)中查看所用 SDK。

## 3. 做最小的修改 {#3-make-the-smallest-change}

编辑工作流代码时，保持持久边界：

- 编排决策留在工作流代码中
- I/O、随机数、网络调用和外部凭据放在活动中
- 使用信号、更新、查询、定时器和消息流，而不是临时表或队列任务
- 来自人或 AI 的重复输入通过信号或更新处理，持久输出通过 [Workflow Streams](./polyglot/workflow-streams.md) 处理

这个边界比语言更重要。Go、PHP、Python、Rust 和 TypeScript SDK、`dw` 以及外部 Worker 描述的都是同一组控制平面操作。

不需要改代码时，"修改"这一步可以是明确的运维选择：选择工作流类型和任务队列，为启动指定稳定的 `--workflow-id`，避免重试启动第二个运行，或者带上 `--request-id` 发送工作流正在等待的信号或更新输入。

## 4. 通过结构化入口运行 {#4-run-through-structured-handles}

使用可用的最具体的入口：

| 任务 | 首选入口 |
| --- | --- |
| 启动或操作工作流 | `dw workflow:start`、`dw workflow:signal`、`dw workflow:update` 或 SDK 客户端 |
| 等待结果 | `dw workflow:describe <id> --output=json`、`dw workflow:update --wait=completed` 或 SDK 句柄 |
| 检查兼容性 | `dw server:info --output=json` 和 `/api/cluster/info` |
| 检查队列健康状况 | `dw task-queue:describe <queue> --output=json` |
| 比较客户端和 Worker 接口 | [客户端与 Worker 能力](./polyglot/cli-python-parity.md) |
| 用其他语言实现 Worker | [Worker 协议](./polyglot/worker-protocol.md) |
| 实现外部处理器 | [外部执行接口](./polyglot/external-execution.md) |

代理循环优先使用 JSON 或 JSONL 输出。终端表格是给人看的。

## 5. 先诊断再修复 {#5-diagnose-before-repairing}

在修改代码或重放命令之前收集事实：

```bash
dw doctor --output=json
dw debug workflow <workflow-id> --output=json
dw workflow:history <workflow-id> <run-id> --output=json
dw task-queue:describe <queue> --output=json
```

`dw debug workflow` 一次调用即可收集执行状态、待处理的工作流和活动任务、任务队列积压和轮询者、近期失败以及兼容性元数据。如果 Server 启用了 Waterline，所选运行的历史导出还会提供等待、定时器、谱系、投影来源元数据和完整性检查。

有了这些事实，代理就能把工作流缺陷与 Worker 不可用、缺少凭据、任务队列故障、客户端不兼容或等待运维人员操作区分开。只有当事实指向卡住的任务状态，而不是代码或缺少输入时，才进行修复：

```bash
dw workflow:repair <workflow-id> --output=json
```

## 6. 按契约报告 {#6-report-with-contracts}

代理报告应引用稳定的事实，而不是截图：

- 使用的文档版本和 LLM 文档包
- 从 `server:info` 或 `/api/cluster/info` 获得的 Server 版本
- 工作流 ID、运行 ID、命名空间和任务队列
- 调用的命令或 SDK 方法
- JSON 状态、退出码或具名失败原因
- 是否请求了修复以及结果
- 近期类型化历史事件和最近一次持久失败

无论是本地开发 Server 还是生产部署，也无论 Worker 使用哪个 SDK，报告结构都相同。

## 7. 验证修改 {#7-published-proof}

修改或修复后，再次运行发现和运行入口。确认运行的状态和历史按预期推进，Worker 和任务队列健康，已诊断的失败已经消失或按预期变化。报告实际验证了什么，而不仅仅是尝试了什么。

## 相关页面 {#related-pages}

- [AI 辅助开发](./ai-assisted-development.md)
- [代理工具契约](./agent-tooling-contract.md)
- [独立 Server](./polyglot/server.md)
- [CLI 命令参考](./polyglot/cli-reference.md)
- [Worker 协议](./polyglot/worker-protocol.md)
- [外部执行接口](./polyglot/external-execution.md)
