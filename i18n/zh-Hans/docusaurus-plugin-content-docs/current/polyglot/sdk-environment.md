---
sidebar_position: 5
title: SDK 环境变量
description: Go、PHP、Python、Rust 和 TypeScript SDK 及其框架集成读取 Server URL、凭据、命名空间和任务队列时使用的环境变量名。
tags:
  - Go
  - PHP
  - Python
  - Rust
  - TypeScript
  - config
  - reference
keywords:
  - DURABLE_WORKFLOW_SERVER_URL
  - DURABLE_WORKFLOW_AUTH_TOKEN
  - DURABLE_WORKFLOW_NAMESPACE
  - DURABLE_WORKFLOW_TASK_QUEUE
  - SDK 环境变量
---

# SDK 环境变量 {#sdk-environment-variables}

所有第一方 SDK 和框架集成都使用相同的环境变量名连接 Server。只需设置一次这些变量，
任何语言编写的 Durable Workflow 应用都能读取它们。

| 设置 | 变量 | 默认值 |
| --- | --- | --- |
| Server URL | `DURABLE_WORKFLOW_SERVER_URL` | 框架集成中为 `http://localhost:8080` |
| 共享令牌 | `DURABLE_WORKFLOW_AUTH_TOKEN` | 无 |
| 客户端令牌 | `DURABLE_WORKFLOW_CLIENT_TOKEN`（可选） | `DURABLE_WORKFLOW_AUTH_TOKEN` |
| Worker 令牌 | `DURABLE_WORKFLOW_WORKER_TOKEN`（可选） | `DURABLE_WORKFLOW_AUTH_TOKEN` |
| 命名空间 | `DURABLE_WORKFLOW_NAMESPACE` | `default` |
| 任务队列 | `DURABLE_WORKFLOW_TASK_QUEUE` | SDK 或集成自身的默认值 |

Server URL 是不带路径的源地址，例如 `https://workflow.example.com`。SDK 会自行添加
`/api` 路径。

## 值的解析方式 {#resolution}

- 在代码中传入的配置始终优先于环境变量。
- 空值视为未设置。
- `DURABLE_WORKFLOW_AUTH_TOKEN` 是同时用于两种角色的一个凭据。若每种角色各有凭据，
  请为启动和查看工作流的进程设置 `DURABLE_WORKFLOW_CLIENT_TOKEN`，为轮询任务的进程
  设置 `DURABLE_WORKFLOW_WORKER_TOKEN`。特定角色的令牌只会覆盖该角色的共享令牌。
- 每个进程只需要其角色对应的凭据。Web 进程可以在没有 Worker 令牌的情况下运行。

## 哪些 SDK 读取这些变量 {#sdk-support}

| SDK | 读取环境变量的组件 | 首个使用这些变量名的版本 |
| --- | --- | --- |
| Go | [Laravel Go 集成](./go.md#laravel-go)。核心 SDK 不读取任何环境变量：请将值传给 `client.Config` 和 `worker.Config`。 | Laravel Go 集成 v0.10.0 |
| PHP | [Laravel 桥接](./php.md#laravel-and-symfony-bridges)，通过其发布的 `config/durable-workflow.php` 读取。框架无关的 `Client` 不读取任何环境变量。 | PHP SDK 3.51.0 |
| Python | [`Client.from_env()`](https://python.durable-workflow.com/guides/client/#settings-from-the-environment) 和 `EnvironmentConfig.from_env()`。直接构造 `Client(...)` 不读取任何环境变量。 | Python SDK 2.44.0 |
| Rust | [`durable-workflow-laravel` 集成](./rust-coming-from-laravel-workflows.md)。核心 SDK 不读取任何环境变量：请将值传给 `Client::builder`。 | `durable-workflow-laravel` 0.7.0 |
| TypeScript | 无。请将值传给 `Client` 和 `Worker`；如需使用这些名称，可从 `process.env` 或运行时的等效机制中读取。 | 不适用 |

如果 PHP Laravel 应用的 `config/durable-workflow.php` 是由较早的 SDK 版本发布的，
它会继续读取发布时使用的变量名。请重新发布该配置，或从包配置中复制其 `runtime_url`
和 `namespace` 条目。

## 接受的别名 {#aliases}

较早的版本曾以其他名称读取部分设置。这些名称仍然有效。两者同时设置时，上表中的名称优先。

| 变量 | 接受的别名 |
| --- | --- |
| `DURABLE_WORKFLOW_SERVER_URL` | `DURABLE_WORKFLOW_RUNTIME_URL` |
| `DURABLE_WORKFLOW_AUTH_TOKEN` | `DURABLE_WORKFLOW_TOKEN` |
| `DURABLE_WORKFLOW_NAMESPACE` | `DURABLE_WORKFLOW_RUNTIME_NAMESPACE` |

这些是应用和 Worker 读取的变量名。Server 自身的 `DW_*` 设置列在
[Server 配置参考](./server-config-reference.md)中，`dw` CLI 的设置见
[CLI 指南](./cli.mdx#configure)。
