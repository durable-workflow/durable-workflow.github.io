---
sidebar_position: 1
description: 运行自托管的 Durable Workflow Server，用官方 SDK 完成你的第一个工作流。
tags:
  - concepts
  - getting-started
  - workflows
keywords:
  - durable workflow
  - 多语言工作流引擎
  - AI 智能体工作流引擎
  - 持久编排
  - v2 工作流概念
---

import PythonPackageReleaseLink from '@site/src/components/PythonPackageReleaseLink';

# 简介 {#introduction}

有些工作要分好几步，花的时间也比一次请求长。付款成功了，接下来的调用却失败了。一次审批要等三天。智能体在第 14 轮停住了。做到一半，又赶上一次部署。

Durable Workflow 会记住这些工作进行到了哪里。你用 Go、PHP、Python、Rust 或 TypeScript 把各个步骤写成普通代码，由你自己托管的 Server 记录每个已完成的步骤。这样，在崩溃或重启之后，工作就能从那里接着执行。这叫作*持久执行*。

第一次使用？先看[快速入门](/docs/quickstart/)，运行你的第一个工作流。

## 从你的问题开始 {#start-from-your-problem}

- **你的任务队列越来越复杂：** [队列与工作流](./queues-vs-workflows.md)说明什么时候用队列就够了，什么时候不够。
- **你有一个具体的问题：** [工作流模式](./workflow-patterns.md)提供了审批、AI 智能体、状态列、回滚和无服务器函数超时的代码。
- **你正在选择工具：** [工作流引擎对比](./comparing-workflow-engines.md)介绍了 Temporal、Airflow、Camunda 等产品，以及什么时候该选它们。
- **你想查找某项内容：** 请前往[能力索引](/docs/capabilities/)。

## 自托管 Server {#self-hosted-server}

应用和 Worker 通过官方 SDK 连接到 **[自托管 Server](/docs/polyglot/server/)**。运行时的部署、安全、扩容、备份和升级由你的团队负责。自 3.52.1 起，Server 内置操作界面 Waterline；在你启用之前它保持关闭。

Server 提供版本化的 HTTP+JSON 控制平面、Worker 协议、命名空间模型和跨语言载荷封装。

## 选择 SDK {#choose-an-sdk}

- **[Go SDK](/docs/polyglot/go/)**：用 Go 编写确定性的工作流和活动，使用同一公开 Worker 协议。
- **[PHP SDK](/docs/polyglot/php/)**：在不依赖特定框架的 PHP 应用或远程 Worker 中安装 `durable-workflow/sdk`。
- **[Python SDK](/docs/polyglot/python/)**：编写确定性的工作流和活动，并使用异步控制平面客户端。<PythonPackageReleaseLink authority="qualified">Python SDK 稳定版本</PythonPackageReleaseLink>与 Server 快速入门使用同一份机器可读的稳定版本清单。
- **[Rust SDK](/docs/polyglot/rust/)**：编写确定性的工作流和活动，运行原生 Worker 服务。
- **[TypeScript SDK](/docs/polyglot/typescript/)**：以重放的 `async` 函数编写工作流，并在 Node.js、Bun 或 Deno 上运行 Worker。客户端也可在 Cloudflare Workers 和浏览器中运行。

所有官方 SDK 都实现同一公开服务接口。[客户端与 Worker 能力](/docs/polyglot/cli-python-parity/)明确列出了客户端和 Worker 支持的功能，以及各 SDK 之间有意保留的差异。

## 完成第一个工作流 {#your-first-completed-workflow}

[快速入门](/docs/quickstart/)一开始就说明目标、前提条件、所需时间和预期结果。Go、PHP、Python、Rust 和 TypeScript 都有同样完整的可运行路径，每次只显示一种语言。

## Durable Workflow 的组成 {#how-durable-workflow-fits-together}

一套 Durable Workflow 部署包含三部分：

- **运行时**管理持久状态、命令与历史记录、任务匹配、定时器、调度、命名空间，以及需要身份验证的协议。
- **应用 Worker** 通过 [Go](/docs/polyglot/go/)、PHP、Python、Rust 或 TypeScript SDK 执行工作流和活动代码。它们可以与应用一起部署，也可以作为独立服务部署，并独立于运行时扩容。
- **客户端与运维工具**通过 SDK 客户端、`dw` CLI、HTTP API、机器可读模式、Waterline 和智能体接口，启动、检查和控制同一份由运行时管理的状态。

## 统一的公开持久执行契约 {#one-public-durable-execution-contract}

官方 SDK 使用注册的字符串名称标识工作流和活动类型，并共享公开载荷封装。封装注明编解码器，保存可跨语言使用的值，不依赖 PHP 序列化、Python pickle 或 Rust 内部类型。

工作流 Worker 根据持久命令和历史记录重建决策。当 Worker 声明相同的公开编解码器并注册相同的类型名称时，活动和子工作流的输入与结果可以跨语言传递。依赖某个 SDK 功能前，请查阅[能力索引](/docs/capabilities/)和运行时发现信息。

## 通过对应的示例学习 {#learn-from-the-matching-examples}

阅读[快速入门](/docs/quickstart/)以及 [Go](/docs/polyglot/go/)、[PHP](/docs/polyglot/php/)、[Python](/docs/polyglot/python/)、[Rust](/docs/polyglot/rust/) 或 [TypeScript](/docs/polyglot/typescript/) SDK 指南，运行端到端示例。

## 面向智能体的明确操作契约 {#agent-operable-by-contract}

人工运维和自主智能体使用同一套机器可读契约。可验证的操作循环是**发现 → 修改 → 运行 → 诊断 → 修复**：版本与能力清单、明确的工作流命令、结构化结果、类型化历史、Worker 与队列诊断、安全修改，以及修改后的验证。参阅[智能体操作循环](/docs/agent-operating-loop/)和 [AI 智能体评估指南](/docs/ai-agent-workflow-engine/)。

## 你需要工作流吗？ {#do-you-need-a-workflow}

这些情况通常适合使用工作流：

- 流程持续几分钟、几小时或几天。
- 需要等待人工审批。
- 需要等待 webhook 或其他外部事件。
- 需要暂停并稍后继续，但不想一直保留运行中的进程。
- 需要在崩溃后重新启动，而不引发错误或重复工作。

如果只是“按顺序执行五个队列任务，第一个失败就停止”，任务链通常更合适。如果下一步取决于外部事件、一段等待，或者无法提前确定的决策，就适合使用 Durable Workflow。
