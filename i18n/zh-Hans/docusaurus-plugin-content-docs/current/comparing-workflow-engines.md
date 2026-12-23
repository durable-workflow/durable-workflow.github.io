---
sidebar_position: 2.4
title: 工作流引擎对比
description: 持久执行与 Airflow、Camunda、n8n 和 AWS Step Functions 有什么不同，Durable Workflow 与 Temporal、Restate、DBOS 和 Inngest 相比如何，以及什么时候该选择它们。
tags:
  - concepts
  - evaluation
  - workflows
keywords:
  - 工作流引擎对比
  - 持久执行引擎
  - 可自托管的 Temporal 替代方案
  - Airflow 与持久执行对比
  - Camunda 与用代码编写工作流对比
  - Restate DBOS Inngest 对比
---

# 工作流引擎对比 {#compare-workflow-engines}

“工作流引擎”这个名称涵盖了好几类工具，它们解决的问题各不相同。本页先把它们分清楚，再把 Durable Workflow 与最接近的几个产品作比较。

Durable Workflow 是我们开发的，所以请把本页当作一家之言。关于其他产品的每个说法都链接到了该产品自己的文档，核对日期为 2026 年 12 月 21 日。产品会变化，做决定之前请打开链接确认。

## 你需要哪一种？ {#choose}

| 你的情况 | 可以考虑 |
| --- | --- |
| 按计划运行、搬运并转换数据的批处理流水线 | [Airflow](#data-orchestrators) |
| 业务分析师和开发者共用一张流程图 | [Camunda](#bpmn-engines) |
| 在可视化画布上连接各种 SaaS 应用 | [n8n](#visual-automation) |
| 一切都运行在 AWS 上，并且不想运维任何东西 | [Step Functions 或 Lambda durable functions](#cloud-state-machines) |
| 长时间运行的代码，并且需要托管云服务、SLA 或超大规模的实际验证 | [Temporal](#temporal) |
| 长时间运行的代码，以库的形式使用，直接利用你已有的 Postgres | [DBOS](#dbos) |
| 函数中的持久步骤，由引擎通过 HTTP 调用 | [Restate](#restate) 或 [Inngest](#inngest) |
| 用 Go、PHP、Python、Rust 或 TypeScript 编写的长时间运行的代码，使用一个自己托管的 Server，通过普通 HTTP 连接 | Durable Workflow |
| 单个后台任务 | [你现有的任务队列](./queues-vs-workflows.md#when-a-queue-is-enough) |

## 同名但不同类的工具 {#categories}

### 数据编排工具：Airflow {#data-orchestrators}

[Airflow](https://airflow.apache.org/docs/apache-airflow/stable/index.html) 把自己描述为编排批处理工作流的平台。你用 Python 代码定义工作流，它提供种类丰富的内置 operator、调度器和回填功能。它的文档说，它非常适合有明确起点和终点、按计划运行的工作流。

持久执行引擎的粒度不同：每个订单、每位客户或每个智能体对应一次运行。运行在某件事发生时启动，并且会等待人和其他系统。

夜间数据加载、报表和训练流水线，**选 Airflow**。如果每个用户操作都会启动一个单独的流程，**选持久执行**。

### BPMN 引擎：Camunda {#bpmn-engines}

[Camunda 8](https://docs.camunda.io/docs/components/concepts/processes/) 运行用 BPMN 建模的流程，BPMN 是一种标准的流程图表示法。真正执行的就是这张图，图中的任务由 [job worker](https://docs.camunda.io/docs/components/concepts/job-workers/) 完成。[用户任务](https://docs.camunda.io/docs/components/modeler/bpmn/user-tasks/)则为需要人来完成的工作提供分派和表单功能。

在 Durable Workflow 中，流程就是代码。这里没有可以编辑的流程图，也没有内置的待办任务列表：审批界面由你自己构建，然后发送[信号](./features/signals.md)。

如果不写代码的人也必须能阅读和修改流程，或者你需要表单和任务列表，**选 Camunda**。在生产环境中自行运行它，需要[付费的企业版许可证](https://docs.camunda.io/docs/reference/licenses/)。

### 可视化自动化：n8n {#visual-automation}

[n8n](https://docs.n8n.io/) 是一款工作流自动化工具：你在画布上连接节点，可以[使用它的云服务，也可以运行在自己的服务器上](https://docs.n8n.io/choose-how-to-use-n8n)。它采用[“fair-code”](https://docs.n8n.io/n8n-community-license)许可证。

想少写代码、快速连接现有服务，**选 n8n**。如果流程是你产品的一部分，应该和测试、代码审查一起放在你的代码仓库里，**选持久执行**。

### 云端状态机：AWS {#cloud-state-machines}

[AWS Step Functions](https://docs.aws.amazon.com/step-functions/latest/dg/welcome.html) 是一项托管服务。你用 JSON 或可视化设计器描述状态机，由它直接调用其他 AWS 服务。它的[标准工作流](https://docs.aws.amazon.com/step-functions/latest/dg/choosing-workflow-type.html)最长可以运行一年。

[Lambda durable functions](https://docs.aws.amazon.com/lambda/latest/dg/durable-functions.html) 为普通的 Lambda 代码加入了检查点和重放，等待时间最长可达一年。

如果你已经决定用 AWS，并且不想运维任何东西，**选它们**。如果你在多个环境中运行，或者希望以后迁移时不必重写工作流，**选自托管引擎**。

## 持久执行引擎 {#durable-engines}

这几个产品与 Durable Workflow 最接近。它们都会记录普通代码的执行进度，并在故障之后继续执行。

| | 运行在哪里 | 你的代码如何连接 | 官方支持的语言 | 托管服务 | 许可证 |
| --- | --- | --- | --- | --- | --- |
| **Durable Workflow** | 一个 [Server](./polyglot/server.md) 进程，搭配 SQLite、MySQL、MariaDB 或 PostgreSQL | Worker 通过 [HTTP 和 JSON](./polyglot/worker-protocol.md) 轮询 | Go、PHP、Python、Rust、TypeScript | 无 | [MIT](https://github.com/durable-workflow/server/blob/main/LICENSE) |
| **Temporal** | [四个服务](https://docs.temporal.io/temporal-service/temporal-server)，可以合并在[一个进程](https://docs.temporal.io/self-hosted-guide/small-deployment)中运行，搭配 [Cassandra、PostgreSQL 或 MySQL](https://docs.temporal.io/temporal-service/persistence) | Worker 通过 [gRPC](https://docs.temporal.io/self-hosted-guide/server-frontend-api-reference) 轮询 | [Go、Java、.NET、PHP、Python、Ruby、Rust、TypeScript](https://docs.temporal.io/encyclopedia/architecture/temporal-sdks) | [有](https://docs.temporal.io/evaluate/cloud) | [MIT](https://github.com/temporalio/temporal/blob/main/LICENSE) |
| **Restate** | [一个二进制文件](https://docs.restate.dev/foundations/key-concepts)，可以单机或以集群方式运行，自带存储 | 由服务器向你的服务[打开一个流](https://docs.restate.dev/references/architecture) | [Go、Java、Kotlin、Python、Ruby、Rust、TypeScript](https://docs.restate.dev/foundations/key-concepts) | [有](https://docs.restate.dev/cloud/getting-started) | [BSL 1.1](https://github.com/restatedev/restate/blob/main/LICENSE) |
| **DBOS** | [应用中的一个库](https://docs.dbos.dev/architecture)，搭配 Postgres | 你的应用直接与 Postgres 通信 | [Go、Java、Python、Rust、TypeScript](https://docs.dbos.dev/) | [Conductor](https://docs.dbos.dev/production/conductor)，一个控制平面 | [MIT](https://github.com/dbos-inc/dbos-transact-py/blob/main/LICENSE)（Python 库） |
| **Inngest** | 它的云服务，或者[一个自托管的二进制文件](https://www.inngest.com/docs/self-hosting)，搭配 SQLite 或 Postgres | Inngest [调用你的 HTTP 端点](https://www.inngest.com/docs/durable-execution/deploying-functions)，或者由你的应用打开 WebSocket | [Go、Python、TypeScript](https://www.inngest.com/docs) | [有](https://www.inngest.com/docs) | [SSPL，之后转为 Apache 2.0](https://github.com/inngest/inngest/blob/main/LICENSE.md) |

能以单个进程运行，并不是 Durable Workflow 的独特之处：Temporal、Restate 和 Inngest 也可以。区别在于 Worker 如何连接、支持哪些语言，以及谁可以替你运维。

### Durable Workflow 与 Temporal {#temporal}

两者的编程模型很接近，都有工作流、活动、[信号、查询、更新](https://docs.temporal.io/encyclopedia/workflow-message-passing)、[定时器](https://docs.temporal.io/workflow-execution/timers-delays)和[子工作流](https://docs.temporal.io/child-workflows)。两者都会重放[确定性的工作流代码](https://docs.temporal.io/workflow-definition)，也都要求你把[活动写成幂等的](https://docs.temporal.io/activities)。熟悉其中一个，就能看懂另一个。

| | Durable Workflow | Temporal |
| --- | --- | --- |
| **Worker 协议** | 有文档说明的 HTTP 和 JSON 请求 | gRPC，由 [protobuf 文件](https://docs.temporal.io/self-hosted-guide/server-frontend-api-reference)定义 |
| **支持新语言** | 编写一个 HTTP 客户端，并通过[一致性检查](https://github.com/durable-workflow/.github/tree/main/conformance) | 生成 gRPC 存根，或者基于共用的 [Core SDK](https://github.com/temporalio/sdk-rust) 构建 |
| **SDK 内部实现** | 每个 SDK 都用各自的语言编写 | .NET、Python、Ruby 和 TypeScript SDK [共用一个用 Rust 编写的核心](https://github.com/temporalio/sdk-rust) |
| **最小的生产环境配置** | 一个容器和它的数据库。Server 会自行创建所需的表 | [一个服务器容器、PostgreSQL 或 MySQL、一个 schema 工具和一个 UI 容器](https://docs.temporal.io/self-hosted-guide/small-deployment) |
| **SQLite** | 支持，限单个 Server | [仅用于开发和测试](https://docs.temporal.io/self-hosted-guide/small-deployment) |
| **横向扩展** | [两到三个 Server](./deployment.md#small-clustered-deployments) 共用 MySQL 或 PostgreSQL，用来增加容量。[故障转移不能自助完成](#our-limits) | 每个服务单独扩展，[最多可分布到 128K 个分片](https://docs.temporal.io/temporal-service/temporal-server#history-shard) |
| **托管服务** | 无 | [Temporal Cloud](https://docs.temporal.io/evaluate/cloud)，SLA 写入合同 |

如果你想要带 SLA 的托管服务，需要超大规模的实际验证，使用 Java、.NET 或 Ruby，或者想要更大的生态，**选 Temporal**。

如果你想要一个可以和应用一起运行的 Server，想要能用普通 HTTP 工具阅读和调试的 Worker 协议，或者想用一种还没有 SDK 的语言编写 Worker，**选 Durable Workflow**。

“普通 HTTP”有一点需要留意：默认情况下，JSON 里的载荷采用 [Avro](./polyglot/avro-value-protocol.md) 编码。五个 SDK 会替你处理。用其他语言编写的 Worker 则需要一个 Avro 库，或者你也可以在 Server 上启用 [JSON 选项](./polyglot/worker-without-sdk.md)。

### Restate {#restate}

[Restate](https://docs.restate.dev/foundations/key-concepts) 位于你的服务前面，把请求转给它们，并把每个步骤写入日志。它还提供[虚拟对象](https://docs.restate.dev/foundations/services)，按键保存状态，并且同一时间只允许一个写入者运行。

需要在服务之间持久地处理请求，或者需要按键保存状态，**选 Restate**。它还可以在等待期间挂起 [AWS Lambda 上的函数](https://docs.restate.dev/foundations/key-concepts)。Durable Workflow 无法在短生命周期的函数里运行 Worker：Worker 要主动调用 Server，并持续轮询。

### DBOS {#dbos}

[DBOS](https://docs.dbos.dev/architecture) 是一个库。它把函数的执行进度保存在 Postgres 里，没有单独的编排服务器。

如果只有一个或几个应用，它们已经在用 Postgres，而你不想再多运行一个服务，**选 DBOS**。如果用多种语言编写的多个服务共同参与一个流程，或者你需要 PHP，**选 Durable Workflow**。

### Inngest {#inngest}

[Inngest](https://www.inngest.com/docs) 运行函数来响应事件，并保存每个步骤的结果。它可以调用你部署在无服务器平台上的函数。

如果你要在无服务器应用中使用事件驱动的步骤，并由托管服务提供支撑，**选 Inngest**。如果你希望 Worker 运行在自己的网络内，想要采用 MIT 许可证的服务器，或者需要 PHP 和 Rust，**选 Durable Workflow**。

## 选择 Durable Workflow 之前要知道的事 {#our-limits}

- **由你自己运维。** 没有托管云服务，也没有 SLA。本项目是开源的，[由赞助者支持](https://github.com/sponsors/durable-workflow)。
- **它比 Temporal 年轻**，生态也更小：集成、课程和已有解答的问题都更少。
- **活动可能运行不止一次。** 因此它们需要是[幂等的](./constraints/execution-guarantees.md)。活动默认只有[一次尝试](./defining-workflows/activities.md#options)，如果希望它在 Worker 丢失后还能继续，请设置重试策略。
- **工作流代码必须是确定性的。** 参见[工作流约束](./constraints/workflow-constraints.md)。
- **大型载荷需要共享磁盘。** Server 把[外部载荷](./features/external-payload-storage.md)存放在一个目录里。多个 Server 需要共用同一个挂载。
- **故障转移不能自助完成，即使只在一个区域内也是如此。** 目前还没有任何已发布的 Server 版本通过完整的故障转移测试。你可以运行[多个 Server](./deployment.md#small-clustered-deployments)，但请先演练一次故障转移。切换到备用数据库，则由你自己配置和执行。
- **只支持一个区域。** 不支持多个区域同时处于活动状态（多活）。参见[部署](./deployment.md)。

## 别只看演示，要看故障时的表现 {#evaluate}

一切顺利时，每个引擎看起来都很好。拿一个真实的流程，在你最看好的两个引擎里各实现一遍，然后：

1. 在某个步骤执行到一半时杀掉 Worker。哪些操作执行了两次？
2. 在长时间等待期间重启服务器。等待还在吗？
3. 在运行尚未关闭时，部署修改过的工作流代码。那个运行会怎样？
4. 找一个卡住的运行。要花多长时间才能看出原因？
5. 从备份恢复数据库。丢了什么？

想从 Durable Workflow 开始，可以先看[快速入门](./quickstart.md)，再选一个[工作流模式](./workflow-patterns.md)来试。

*产品名称归各自的所有者所有。Durable Workflow 与本页提到的任何产品均无关联，也未获得它们的认可。*
