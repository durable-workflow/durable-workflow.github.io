---
sidebar_position: 9.1
title: 让编程智能体使用 Durable Workflow
description: 为编程智能体提供文档、本地 Server 和 dw 命令，让它能够自行编写、运行、调试和修复工作流。
tags:
  - ai
  - agents
  - operations
keywords:
  - Durable Workflow 智能体
  - AI 工作流调试
  - llms.txt
  - dw JSON 输出
---

# 让编程智能体使用 Durable Workflow {#agent-operating-loop}

编程智能体可以自行编写、启动和修复工作流。它需要三样东西：文档、一个 Server 和 `dw` 命令。无需安装任何插件。

## 准备工作 {#prompt-shape}

1. 在智能体工作的机器上[安装 `dw`](./polyglot/cli.mdx#install)。
2. 将以下内容加入智能体的指令，例如写进 `AGENTS.md` 或 `CLAUDE.md`：

   ```text
   This project uses Durable Workflow.
   Documentation: https://durable-workflow.com/llms.txt lists all pages,
   https://durable-workflow.com/llms-full.txt has them in one file.

   - Start a local Server with `dw server:start-dev`. Connect `dw` to it once:
     `dw env:set local --server=http://127.0.0.1:8080 --token=dev-token --make-default`
   - Use `dw` with --output=json. Don't parse its tables or the web page.
   - Workflow code must do the same on every replay. Network calls, files, random
     values and the time belong in activities.
   - Give every start a --workflow-id, so that a second try can't start a second run.
   - When a workflow is stuck, run `dw debug workflow <workflow-id> --output=json`
     before you change or repair anything.
   - After a change, run the workflow again with a new --workflow-id, and check its
     status and history.
   ```

`dw server:start-dev` 启动的 Server 只能从这台机器访问。如果你自己也在这台机器上使用它，请用 `--data-dir=./agent-data --port=8081` 为智能体单独启动一个，并在 `dw env:set` 那一行使用相同的端口。你的活动在这里执行的操作与在其他环境中一样，因此请让智能体使用测试账号。

## 让它在真实的 Server 上工作 {#2-discover-the-local-workflow-surface}

给智能体一个专用令牌，角色权限够用即可，越小越好：

| 角色 | 智能体可以 |
| --- | --- |
| `viewer` | 查看工作流、历史和队列 |
| `operator` | 除此之外，还可以启动、取消和修复工作流，并向工作流发送信号 |

`dw doctor --output=json` 会显示地址、令牌和版本是否正确。参数、结果和错误消息可能包含个人数据，而智能体可以读取它们。

## 它使用的命令 {#4-run-through-structured-handles}

| 任务 | 命令 |
| --- | --- |
| 启动工作流 | `dw workflow:start --type=order --task-queue=orders --workflow-id=order-1042 --output=json` |
| 查看其状态和结果 | `dw workflow:describe order-1042 --output=json` |
| 回应正在等待的工作流 | `dw workflow:signal order-1042 approve --output=json` |
| 查明它为什么卡住 | `dw debug workflow order-1042 --output=json` |
| 查看每个步骤 | `dw workflow:history order-1042 --output=json` |
| 查看是否有 Worker | `dw task-queue:describe orders --output=json` |
| 修复代码后，重试被阻塞的步骤 | `dw workflow:repair order-1042 --output=json` |

所有命令都有固定的[退出码](./polyglot/cli.mdx#exit-codes)。[HTTP API](./polyglot/server-api-reference.md) 也能完成同样的操作。

## 当智能体报告问题时 {#6-report-with-contracts}

要求它提供你可以核实的事实：工作流 ID 和运行 ID、状态、最后一个错误、是否有 Worker 在监听该队列、Server 和 SDK 的版本，以及它改动了什么。有了这些 ID，你就能在 [Waterline](./monitoring.md#built-in-waterline) 中找到同一个运行。

## 构建自己的智能体工具 {#mcp-tool-design}

如果你把 Durable Workflow 封装成供智能体使用的工具，例如放在 MCP 服务器中：

- 将查看和修改分开，使用不同的工具和不同的令牌。
- 返回 ID 和状态时，沿用 Server 使用的名称。
- 限制工具返回的历史数量。
- 绝不要把令牌写进描述或结果。

如果要把智能体本身**作为**工作流运行，使它在两轮之间崩溃后仍能继续，请参阅[工作流模式](./workflow-patterns.md)。
