---
sidebar_position: 1
description: Durable Workflow 是什么、你需要运行什么，以及从哪里开始。
tags:
  - concepts
  - getting-started
  - workflows
keywords:
  - durable workflow
  - 多语言工作流引擎
  - AI 智能体工作流引擎
  - 持久编排
---

# 简介 {#introduction}

有些工作要分好几步，花的时间也比一次请求长。付款成功了，接下来的调用却失败了。一次审批要等三天。智能体在第 14 轮停住了。做到一半，又赶上一次部署。

Durable Workflow 会记住这些工作进行到了哪里。你用 Go、PHP、Python、Rust 或 TypeScript 把各个步骤写成普通代码，由你自己托管的 Server 记录每个已完成的步骤。这样，在崩溃或重启之后，工作就能从那里接着执行。这叫作*持久执行*。

第一次使用？先看[快速入门](/docs/quickstart/)，运行你的第一个工作流。

## 从你的问题开始 {#start-from-your-problem}

- **你的任务队列越来越复杂：** [队列与工作流](./queues-vs-workflows.md)说明什么时候用队列就够了，什么时候不够。
- **你有一个具体的问题：** [工作流模式](./workflow-patterns.md)提供了审批、AI 智能体、状态列、回滚和无服务器函数超时的代码。
- **你正在选择工具：** [工作流引擎对比](./comparing-workflow-engines.md)介绍了 Temporal、Airflow、Camunda 等产品，以及什么时候该选它们。
- **你想知道自己的语言能不能做到：** 请看[各 SDK 支持的功能](./capabilities.md)。

## 你需要运行什么 {#self-hosted-server}

- **[Server](./polyglot/server.md)**：一个程序，加一个数据库。它记录步骤、管理定时器并分派工作。你可以开启一个网页，查看每个工作流。
- **你的 Worker**：你用 SDK 编写的程序，想在哪里运行都可以。它们执行步骤，并通过 HTTP 连接 Server。
- **你的应用**：它用同一个 SDK 启动工作流并获取结果。

不需要其他服务，也不需要云账号。这几部分之间如何配合，见[工作原理](./how-it-works.md)。

## 选择你的语言 {#choose-an-sdk}

[Go](./polyglot/go.md)、[PHP](./polyglot/php.md)、[Python](./polyglot/python.md)、[Rust](./polyglot/rust.md) 或 [TypeScript](./polyglot/typescript.md)。你也可以混用：一种语言的工作流可以调用另一种语言的活动。

## 什么时候不需要它 {#do-you-need-a-workflow}

如果你的任务是“按顺序运行五个任务，遇到第一个失败就停止”，用任务队列更省事。Durable Workflow 适合这样的工作：需要等待人或其他系统，持续时间比进程的寿命更长，或者崩溃后不能丢失进度。
