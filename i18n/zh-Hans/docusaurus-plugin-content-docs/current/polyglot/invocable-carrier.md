---
sidebar_position: 4
title: 调用你自己的 HTTPS 端点
description: 让工作流使用 HTTP 服务或无服务器函数，可以通过活动调用，也可以由 Server 自行发送请求。
tags:
  - serverless
  - http
keywords:
  - 可调用载体
  - webhook
  - lambda
  - DW_INVOCABLE_CARRIERS_PATH
  - 活动 HTTP 处理器
---

# 调用你自己的 HTTPS 端点 {#invocable-http-carrier}

**通常应从[活动](../defining-workflows/activities.md)中调用。** Worker 使用你熟悉的 HTTP 客户端发送请求，并保管凭据。重试和超时由活动的选项提供。这种方式不需要本页的任何内容。

本页其余部分针对另一种情况：**你不想为此运行 Worker**，例如代码本身就是一个无服务器函数。这时由 Server 自行发送请求。

## 工作原理 {#service-call-invocable-carriers}

1. Server 的运维人员列出允许调用的地址。
2. 你将端点注册为[服务操作](./service-operations.md)。
3. 工作流调用该操作，并像其他步骤一样等待结果。

工作流无法选择地址，只能指定操作的名称。

### 1. 允许该地址 {#allow-the-address}

编写一个文件，并将 Server 上的 `DW_INVOCABLE_CARRIERS_PATH` 设为该文件的路径：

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

Server 将 `DW_BILLING_CARRIER_TOKEN` 的值作为 Bearer 令牌发送。`namespaces` 列出可以使用该端点的命名空间。地址必须是公网地址，并具有有效的证书。有关私有地址、签名和大小限制的设置，请参阅 [Server 参考](https://github.com/durable-workflow/server/blob/main/docs/server-reference.md#invocable-carriers)。

### 2. 注册操作 {#register-the-operation}

按照[发布目标操作](./service-operations.md#publish-the-target-operation)中的步骤进行，并在最后一个请求中使用以下值：

```json
{
  "operation_name": "charge",
  "operation_mode": "sync",
  "handler_binding_kind": "invocable_http",
  "handler_binding": {"carrier": "billing-http", "handler": "billing.charge-card"},
  "deadline_policy": {"timeout_seconds": 60}
}
```

如果调用失败并返回 `invocable_carrier_unavailable`，说明 `carrier` 中的名称不在 Server 的文件里，或者该命名空间不在其列表中。

### 3. 响应请求 {#answer-the-request}

请求和响应的格式是固定的，其中包含 [Avro](./avro-value-protocol.md) 值。Python SDK 提供了一个处理函数：

```python
from durable_workflow import lambda_invocable_activity_handler


def charge_card(order: str, cents: int) -> str:
    return f"charged {cents} for {order}"


# AWS Lambda calls this for each request.
handler = lambda_invocable_activity_handler({"billing.charge-card": charge_card})
```

对于其他 Web 框架，可以使用 `handle_invocable_http_request`。它接收请求体，并返回响应的状态、标头和正文。参见[其参考文档](https://python.durable-workflow.com/reference/invocable/)。

- **检查令牌：** 请在调用函数之前检查。函数本身不会检查。
- **同一请求可能到达两次：** 响应丢失时就会这样。可以通过请求中的 `task.idempotency_key` 识别。

对于其他语言，[JSON schema](../platform-protocol-specs.md) 描述了这两种格式。

## 另请参阅 {#related-surfaces}

- [调用其他命名空间中的工作流](./service-operations.md)
- [较大的值](../features/external-payload-storage.md)
