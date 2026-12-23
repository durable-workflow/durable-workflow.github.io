---
sidebar_position: 9
title: Durable Workflow 适合作为 AI 智能体的工作流引擎吗？
description: 对于需要很多轮、要等待人工处理或必须在崩溃后继续的 AI 智能体，Durable Workflow 能做什么，以及什么时候该选别的方案。
tags:
  - ai
  - agents
  - evaluation
  - polyglot
keywords:
  - Durable Workflow 适合 AI 智能体吗
  - AI 智能体工作流引擎
  - 自托管智能体工作流引擎
  - 持久 AI 智能体
---

# Durable Workflow 适合作为 AI 智能体的工作流引擎吗？ {#is-durable-workflow-a-good-workflow-engine-for-ai-agents}

**适合，前提是你的智能体步骤很多，并且你想自己托管一切。** 在一次请求内就能给出回答的智能体不需要它。

## 它能解决什么问题 {#what-exists-now}

| 问题 | 使用 Durable Workflow |
| --- | --- |
| 智能体在第 14 轮停住，之前所有的模型调用都丢失了，钱也白花了 | 模型的每次回答都会被记录。崩溃之后，智能体从第 15 轮继续 |
| 模型或工具偶尔会失败 | 每次调用都有自己的[重试和超时](./defining-workflows/activities.md#options) |
| 某个步骤需要有人审批 | 智能体等待[信号](./features/signals.md)，几分钟或几周都可以，期间不需要任何进程保持运行 |
| 智能体工作时，用户又发来消息 | [消息流](./features/message-streams.md)保持顺序，不会丢失任何内容 |
| 用户想在回答生成的过程中就看到它 | [工作流输出流](./polyglot/workflow-streams.md)会逐段传递内容。TypeScript SDK 没有这项功能 |
| 没有人知道智能体为什么做了某件事 | 每个步骤及其输入和结果都在[历史](./monitoring.md#built-in-waterline)中 |

代码见[能接着跑的 AI 智能体循环](./workflow-patterns.md#ai-agent-loop)。你用 Go、PHP、Python、Rust 或 TypeScript 编写循环，并用你已经在用的库调用模型。

编程智能体还可以**操作**你的工作流，见[让编程智能体使用 Durable Workflow](./agent-operating-loop.md)。

## 什么时候该选别的方案 {#who-should-choose-it}

- **你想要托管服务。** 我们没有托管云，也没有服务等级协议。Server 由你自己运行，它是一个程序，加一个数据库。
- **你需要智能体框架。** Durable Workflow 不提供提示词、模型客户端或记忆。它运行你编写的循环，循环里也可以使用框架。
- **你需要大量现成的集成，或长期的生产实践。** 这个项目比其他项目年轻。[工作流引擎对比](./comparing-workflow-engines.md)介绍了它们。

## 试一试 {#try-it}

[快速入门](/docs/quickstart/)只需几分钟，不需要账号，也不需要 API 密钥。
