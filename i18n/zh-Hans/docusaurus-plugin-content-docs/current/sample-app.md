---
sidebar_position: 8
tags:
  - sample-app
  - Laravel
  - message-streams
  - Waterline
keywords:
  - 示例应用
  - Laravel 使用方
  - AI 工作流示例
  - Waterline 仪表板
---

# 示例应用 {#sample-app}

https://github.com/durable-workflow/sample-app

示例应用包含多个标准应用，每种语言和框架各一个。每个应用都使用对应语言的 Durable Workflow SDK 连接 Durable Workflow Server，并且都实现同一个订单审批工作流，便于相互比较。

| 应用 | 语言 | 框架 |
| --- | --- | --- |
| [`go-laravel`](https://github.com/durable-workflow/sample-app/tree/main/apps/go-laravel) | Go | Laravel for Go |
| [`go-nethttp`](https://github.com/durable-workflow/sample-app/tree/main/apps/go-nethttp) | Go | `net/http` |
| [`php-laravel`](https://github.com/durable-workflow/sample-app/tree/main/apps/php-laravel) | PHP | Laravel |
| [`python-django`](https://github.com/durable-workflow/sample-app/tree/main/apps/python-django) | Python | Django |
| [`rust-axum`](https://github.com/durable-workflow/sample-app/tree/main/apps/rust-axum) | Rust | axum |
| [`rust-laravel`](https://github.com/durable-workflow/sample-app/tree/main/apps/rust-laravel) | Rust | Laravel for Rust |
| [`typescript-fastify`](https://github.com/durable-workflow/sample-app/tree/main/apps/typescript-fastify) | TypeScript | Fastify |

每个工作流还会撤销已完成的操作。付款失败或订单被取消时，它会释放已预留的库存。参见 [Saga](/docs/features/sagas/)。

克隆仓库，或[在 GitHub Codespaces 中打开](https://codespaces.new/durable-workflow/sample-app?quickstart=1&ref=main)，然后用 `scripts/dev` 运行某个应用：

```bash
scripts/dev list           # the apps and their ports
scripts/dev python-django  # the Server, then the app and its worker
```

Server 还在 `http://localhost:8080/waterline/` 提供工作流界面 Waterline。请使用令牌 `dev-token` 登录。

仓库中还有一个用 [`dw scaffold`](/docs/polyglot/cli-reference/#scaffold) 生成的 [bash、curl 和 jq Worker](https://github.com/durable-workflow/sample-app/tree/main/scaffold)，用来说明任何能使用 HTTP 的语言都可以运行工作流。它运行同一个订单工作流，但没有网页。付款失败或取消后，它不会释放库存，因为这需要 SDK。使用 `scripts/dev scaffold` 运行它。

每个应用的 README 都列出了应先阅读的文件。[apps README](https://github.com/durable-workflow/sample-app/blob/main/apps/README.md) 说明了共享场景以及每个应用都要实现的约定。若要用某个 SDK 编写第一个工作流，请使用 [快速入门](/docs/quickstart/)。
