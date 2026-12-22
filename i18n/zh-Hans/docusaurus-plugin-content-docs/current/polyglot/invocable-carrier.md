---
sidebar_position: 4
title: 可调用 HTTP 载体
description: 仅支持活动的 invocable_http 载体是 PHP Server 2.x 的处理器映射，原生 Server 拒绝该配置。请改用服务调用可调用载体或普通的活动 Worker。
tags:
  - external-execution
  - invocable-carrier
  - worker-protocol
keywords:
  - 可调用载体
  - invocable_http
  - 外部执行器配置
  - DW_INVOCABLE_CARRIERS_PATH
  - 活动 HTTP 处理器
  - 外部任务输入封装
  - 外部任务结果封装
---

# 可调用 HTTP 载体 {#invocable-http-carrier}

## 服务调用可调用载体 {#service-call-invocable-carriers}

从 3.68.0 版本起，原生 Server 会自行向可调用载体发送请求，用于**服务调用**：即目录绑定为 `handler_binding_kind: invocable_http` 的跨命名空间服务操作。运维人员在由 `DW_INVOCABLE_CARRIERS_PATH` 指定的 `durable-workflow.invocable-carriers.config` 文件中列出 Server 可以访问的端点，未列出的端点一律不可访问。每个载体都列出可以使用它的目标命名空间：

```json
{
  "schema": "durable-workflow.invocable-carriers.config",
  "version": 1,
  "auth_refs": {
    "billing-token": {"type": "env", "env": "DW_BILLING_CARRIER_TOKEN"}
  },
  "carriers": {
    "billing-http": {
      "type": "invocable_http",
      "url": "https://carrier.example.com/run",
      "namespaces": ["billing"],
      "auth_ref": "billing-token",
      "timeout_seconds": 30,
      "retry_policy": {"max_attempts": 3, "backoff_seconds": [1, 5]}
    }
  }
}
```

目标命名空间发布一个操作，其 `handler_binding` 指定该载体，例如 `{"carrier": "billing-http", "handler": "billing.reconcile-ledger"}`。随后由工作流代码或客户端调用该操作。调用被准入后，Server 向载体发送一个携带 `external-task-input` `activity_task` 封装的 `POST` 请求，载体返回的 `external-task-result` 封装决定调用完成或失败。工作流输入从不提供端点。

在 3.68.0 之前的版本上，或绑定没有指定任何已配置的载体时，来自工作流代码的调用会以 `invocable_carrier_unavailable` 失败，来自客户端的调用则保持 `accepted` 状态。目标、TLS、秘密、投递和限制规则，请参阅 Server 参考中的 [Invocable carriers](https://github.com/durable-workflow/server/blob/main/docs/server-reference.md#invocable-carriers)；如何发布操作并从 Go、PHP、Python 或 Rust 工作流代码调用它，请参阅[跨命名空间服务调用](./service-operations.md)。

## 调用 HTTP 服务的活动 Worker {#activity-worker-that-calls-your-http-service}

如需将这项工作保留为工作流中的一个活动步骤，请使用 Go、PHP、Python、Rust 或 TypeScript SDK 运行普通的活动 Worker。注册一个在代码中调用你的 HTTP 服务的活动，并让 Worker 运行在工作流调度该活动的任务队列上。该 Worker 与其他 Worker 一样轮询 Server，活动自身的重试策略和超时设置照常适用，服务的凭据也只保留在 Worker 中。参见[各 SDK 的活动选项](./activity-options.md)。

## 相关接口 {#related-surfaces}

- [跨命名空间服务调用](./service-operations.md)：发布和调用原生服务调用载体所运行的服务操作。
- Server 参考中的 [Invocable carriers](https://github.com/durable-workflow/server/blob/main/docs/server-reference.md#invocable-carriers)：原生 `DW_INVOCABLE_CARRIERS_PATH` 文件及其规则。
- [外部执行接口](./external-execution.md)：此载体实现的、与载体无关的产品边界。
- [PHP 可调用活动处理器](./invocable-php-handler.md)：HTTPS 端点用于解析输入封装、派发活动可调用对象，并输出载体期望的结构化结果封装的 PHP 辅助工具。
- [外部负载存储](../features/external-payload-storage.md)：如何将过大请求或结果负载转存到配置的驱动，并在可调用载体使用的同一输入与结果 schema 中表示为可验证的引用封装。
