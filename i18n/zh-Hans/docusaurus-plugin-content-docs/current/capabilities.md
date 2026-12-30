---
sidebar_position: 2
title: 各 SDK 支持的功能
description: Durable Workflow 五种 SDK 共有的功能、有差异的功能，以及每种 SDK 所需的语言版本。
tags:
  - capabilities
  - compatibility
  - polyglot
keywords:
  - Durable Workflow 能力
  - Go PHP Python Rust TypeScript SDK
  - 工作流引擎功能矩阵
---

import SdkSupport from '@site/src/components/SdkSupport';

# 各 SDK 支持的功能 {#capability-index}

五种 SDK 使用同一个 Server，一种语言的工作流可以调用另一种语言的活动和工作流。大多数功能在所有 SDK 中都有。

## 你需要什么 {#supported-installable-channels}

| SDK | 运行环境 |
| --- | --- |
| [Go](./polyglot/go.md) | Go 1.26 或更高版本 |
| [PHP](./polyglot/php.md) | PHP 8.1 或更高版本。Laravel 12 需要 PHP 8.2 或更高版本，Laravel 13 需要 PHP 8.3 或更高版本 |
| [Python](./polyglot/python.md) | Python 3.10 或更高版本 |
| [Rust](./polyglot/rust.md) | Rust 1.89 或更高版本 |
| [TypeScript](./polyglot/typescript.md) | Node.js 22.18 或更高版本、Bun 或 Deno。客户端也可以在 Cloudflare Workers 和浏览器中运行 |

各项的当前版本见[哪些版本可以一起使用](./compatibility.md)。

## 五种 SDK 都有的功能 {#capability-and-sdk-floors}

| | |
| --- | --- |
| **步骤** | 带重试和超时的[活动](./defining-workflows/activities.md)、[子工作流](./features/child-workflows.md)、[同时执行多个步骤或让两个步骤竞争](./features/concurrency.md)、[副作用](./features/side-effects.md) |
| **等待** | [定时器](./features/timers.md)、[条件](./features/condition-waits.md)、[调度](./features/schedules.md) |
| **消息** | [信号](./features/signals.md)、[查询](./features/queries.md)、[更新](./features/updates.md)、[消息流](./features/message-streams.md) |
| **出现问题时** | 带清理的[取消](./features/cancel-and-terminate.md)、[Saga](./features/sagas.md)、[修复和 redrive](./failures-and-recovery.md) |
| **长期运行的工作流** | [版本标记](./features/versioning.md)、[继续为新运行](./features/continue-as-new.md)、[构建 ID](./polyglot/worker-build-id-rollout.md#build-ids) |
| **数据** | [搜索属性](./features/search-attributes.md)、[Memo](./features/memo.md)、[大型值](./features/external-payload-storage.md)、[加密](./polyglot/payload-protection.md) |
| **测试** | [重放已记录的运行](./testing.md#service-sdk-replay)，以及使用 `dw server:start-dev` 的测试 |

## 有差异的功能 {#differences}

以下功能推出较晚，或者需要手动开启：

<SdkSupport features="local_activities worker_sessions sticky_execution update_validators service_calls timeout_cleanup_on_start" />

| | Go | PHP | Python | Rust | TypeScript |
| --- | --- | --- | --- | --- | --- |
| [工作流输出流](./polyglot/workflow-streams.md) | 支持 | 支持 | 支持 | 支持 | 支持 |
| [在没有 Server 的测试中](./testing.md)运行工作流 | 支持 | 支持 | 支持 | 支持 | 支持 |
| 在工作流中读取时间 | 支持 | 支持 | 支持 | 支持 | 支持 |
| 注册[搜索属性](./features/search-attributes.md) | 使用 `dw` | 支持 | 支持 | 使用 `dw` | 使用 `dw` |

如果某项功能需要较新的版本，其页面会注明是哪个版本。程序也可以[询问 Server](./compatibility.md#ask-the-server) 支持什么。
