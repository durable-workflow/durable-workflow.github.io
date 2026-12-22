---
sidebar_position: 13
title: 查询 Server 支持的功能
description: 向正在运行的 Durable Workflow Server 查询它支持的功能，并读取注册响应，而不是比较版本号。
tags:
  - server
  - agents
  - compatibility
---

import Tabs from '@theme/Tabs';
import TabItem from '@theme/TabItem';

# 查询 Server 支持的功能 {#discover-what-a-server-supports}

如果你的工具、脚本或代理需要知道某个 Server 是否支持某项功能，请直接询问该 Server，
不要根据本文档中的版本表推断。版本表说明应该安装哪个版本，
但无法说明正在运行的是哪个版本，也无法说明其命名空间是如何配置的。

需要读取两个响应：

1. `GET /api/cluster/info` 说明 Server 提供什么。
2. Worker 注册的响应说明该 Worker 可以使用什么。

## 询问 Server {#ask-the-server}

任何 Worker、查看者、运维人员或管理员令牌都可以读取 `GET /api/cluster/info`：

```bash
curl -sS "$DURABLE_WORKFLOW_SERVER_URL/api/cluster/info" \
  -H "Authorization: Bearer $DURABLE_WORKFLOW_AUTH_TOKEN" \
  -H "X-Namespace: default" \
  | jq '{
    control_plane: .control_plane.version,
    worker_protocol: .worker_protocol.version,
    signal_with_start: .capabilities.signal_with_start,
    timeout_cleanup: .worker_protocol.server_capabilities.timeout_cleanup,
    payload_storage: .namespace.external_payload_storage.status,
    max_payload_bytes: .limits.max_payload_bytes
  }'
```

Server 3.73.0 的响应如下：

```json
{
  "control_plane": "2",
  "worker_protocol": "1.20",
  "signal_with_start": true,
  "timeout_cleanup": {
    "supported": true,
    "version": 1
  },
  "payload_storage": "available",
  "max_payload_bytes": 2097152
}
```

`dw server:info --output=json` 会输出同一份文档。

| 问题 | 查看位置 |
| --- | --- |
| 我能调用 API 吗？ | `control_plane.version` |
| 它使用哪个 Worker 协议版本？ | `worker_protocol.version` |
| 它是否具备某项客户端或运维功能？ | `capabilities` |
| 它是否具备某项工作流或 Worker 功能？ | `worker_protocol.server_capabilities` |
| 我的命名空间是否存在，能否存储大型载荷？ | `namespace` |
| 请求最大可以是多少？ | `limits` |

## 根据响应作出判断 {#decide-from-the-answer}

- **把缺失或为 `false` 的条目视为不支持**。较旧的 Server 不会列出它不了解的功能。
- **条目可能有多种形式**。它可以是 `true`、带有 `"supported": true` 的对象、列表或版本号。
- **不要根据发布版本号判断**。`version` 说明正在运行哪个构建。`supported_sdk_versions`
  列出 Server 预期的 SDK 版本，但客户端能否连接由协议版本决定。
- **升级后重新查询**。在替换节点期间，两次响应可能来自不同的版本。
  `server_id` 和 `version` 说明是哪个节点作出了响应。

下面的检查会在使用 Server 不具备的功能之前停止：

<Tabs groupId="sdk">
<TabItem value="go" label="Go">

```go
info, err := c.ClusterInfo(context.Background())
if err != nil {
	log.Fatal(err)
}
if !info.HasCapability("signal_with_start") {
	log.Fatal("this Server has no signal-with-start")
}
```

`ClusterInfo` 需要 Go SDK 1.21.0 或更高版本。

</TabItem>
<TabItem value="php" label="PHP">

```php
$info = $client->clusterInfo();
if (! ($info->capabilities['signal_with_start'] ?? false)) {
    throw new RuntimeException('This Server has no signal-with-start.');
}
```

</TabItem>
<TabItem value="python" label="Python">

```python
info = await client.get_cluster_info()
if info["capabilities"].get("signal_with_start") is not True:
    raise SystemExit("This Server has no signal-with-start.")
```

</TabItem>
<TabItem value="rust" label="Rust">

```rust
let info = client.cluster_info().await?;
if info["capabilities"]["signal_with_start"] != true {
    return Err("this Server has no signal-with-start".into());
}
```

</TabItem>
<TabItem value="typescript" label="TypeScript">

```typescript
const response = await fetch(`${process.env.DURABLE_WORKFLOW_SERVER_URL}/api/cluster/info`, {
  headers: {
    Authorization: `Bearer ${process.env.DURABLE_WORKFLOW_AUTH_TOKEN}`,
    'X-Namespace': 'default',
  },
});
if (!response.ok) throw new Error(`Discovery failed with ${response.status}`);
const info = (await response.json()) as { capabilities: Record<string, unknown> };
if (info.capabilities.signal_with_start !== true) {
  throw new Error('This Server has no signal-with-start.');
}
```

TypeScript 客户端没有用于发现的方法，因此本示例直接调用 API。

</TabItem>
</Tabs>

## 读取注册响应 {#read-the-registration-reply}

如果你使用 SDK Worker，SDK 会替你完成这一步。如果你自己编写 Worker，请阅读本节。

Worker 通过 `POST /api/worker/register` 注册。响应中有自己的 `server_capabilities`，
列出本次注册可以使用的能力。此后请以该列表为准，因为它可能比 `/api/cluster/info` 中的列表短。
例如，Server 3.73.0 在 `/api/cluster/info` 中列出 `workflow_task_turns`，
但在返回给以协议 `1.20` 注册的 Worker 的响应中不包含它。

Worker 如何请求更多能力，以及后续响应如何把该列表缩短为摘要，
参见[能力发现](./worker-protocol.md#capability-discovery)。

## 如果 Server 拒绝 {#if-the-server-refuses}

版本不匹配时会返回 `400`，并指明应使用的版本：

| `reason` | 含义 |
| --- | --- |
| `missing_control_plane_version` | 请发送 `X-Durable-Workflow-Control-Plane-Version`，其值为 `supported_version` 中的版本。 |
| `unsupported_control_plane_version` | Server 不支持你发送的版本。 |
| `unsupported_protocol_version` | Worker 请求了 Server 不接受的协议版本。 |

`remediation` 字段说明需要更改什么。不要重试同一个请求。

## 何时使用版本表 {#when-to-use-the-version-tables}

Server 无法告诉你所用的 SDK 能做什么。请使用[能力索引](../capabilities.md)选择 SDK 版本，
使用[版本兼容性](../compatibility.md)规划升级。Server 运行起来之后，应以它自己的响应为准。

## 另请参阅 {#see-also}

- [Server API 参考](./server-api-reference.md#discovery-and-health)
- [代理操作循环](../agent-operating-loop.md)
- [多节点检查清单](../multi-node-checklist.md)
