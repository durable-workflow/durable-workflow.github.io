---
sidebar_position: 17
title: 哪些版本可以一起使用
description: Server、dw 命令和五个 SDK 的当前版本，新版本可能带来哪些变化，以及程序如何询问 Server 支持什么。
tags:
  - compatibility
  - operations
keywords:
  - 版本兼容性
  - 支持的版本
  - 语义化版本
  - 集群信息
---

import Tabs from '@theme/Tabs';
import TabItem from '@theme/TabItem';

# 哪些版本可以一起使用 {#version-compatibility}

## 当前版本 {#last-qualified-reproducible-tuple}

我们已将这些版本放在一起测试过。每个组件都有自己的版本号，所以各不相同。

| 组件 | 版本 | 安装 |
|-----------|-------------------|------------------|
| Server | `%%artifact.serverVersion%%` | `%%artifact.serverDockerHubImage%%` |
| Helm Chart | `%%artifact.helmChartVersion%%` | `%%artifact.helmChartInstallIdentity%%` |
| CLI | `%%artifact.cliVersion%%` | `%%artifact.cliInstallerEnv%%` |
| Go SDK | `%%artifact.goModuleVersion%%` | `%%artifact.goModulePin%%` |
| PHP SDK | `%%artifact.phpSdkVersion%%` | `%%artifact.phpSdkComposerPackage%%` |
| Python SDK | `%%artifact.pythonSdkVersion%%` | `%%artifact.pythonPackagePin%%` |
| Rust SDK | `%%artifact.rustSdkVersion%%` | `%%artifact.rustCargoRequirement%%` |
| TypeScript SDK | `%%artifact.typescriptSdkVersion%%` | `%%artifact.typescriptPackagePin%%` |

供程序读取的同一份列表：[`stable-releases.json`](/stable-releases.json)。

## 必须一次升级所有组件吗？ {#runtime-protocol-compatibility}

不必。**先升级 Server**，然后在方便的时候再升级 Worker 和客户端。

**Server 3.77.1 需要新的 Worker**：Go 1.27.0、PHP 3.70.0、Python 2.64.0、Rust 6.17.0、TypeScript 0.7.0 或更高版本。请先停止旧的 Worker，再升级 Server，然后启动新的 Worker。在此期间，工作流会等待。Server 会以 `worker_sdk_too_old` 拒绝较旧的 Worker。

- **较旧的 SDK 可以与较新的 Server 一起使用**，上述 Worker 除外。
- **较新的 SDK 可以与较旧的 Server 一起使用**，前提是你不使用该 Server 没有的功能。否则 SDK 会报错停止，并指出是哪个功能。
- **如果 Server 对某个 SDK 来说太旧或太新**，它会在启动时就以 `unsupported_protocol_version` 拒绝，而不是等到工作流运行到一半。

功能列表见[各 SDK 支持的功能](./capabilities.md)，操作步骤见[不停机部署 Worker 和 Server](./polyglot/worker-build-id-rollout.md)。

### 升级到 Server 3.79.0 之后，也要升级 Worker {#after-server-3-79}

与之配套的版本是 Go 1.28.0、PHP 3.71.0、Python 2.65.0、Rust 6.18.0 和 TypeScript 0.8.0。

- **升级 Worker 之前：** 被取消的工作流现在也会取消它正在等待的子工作流。如果某个子工作流必须继续运行，请[先设置 `abandon`](./features/child-workflows.md#child-cancellation-policy)。
- **升级任务队列的所有 Worker，** 可以一个接一个地进行。新 Worker 推进过的工作流，旧 Worker 并非都能继续执行。这样的工作流会等待新的 Worker。
- **有些工作流从取消某个作用域起就停住不动。** 它们的历史记录中有 `CancellationScopeRequested`，但没有 `CancellationScopeDelivered`。使用 Go 和 TypeScript 时，Server 升级到 3.79.0 后它们就会继续。使用 PHP、Python 和 Rust 时，它们的 Worker 也需要新版本。

## 新版本可能带来哪些变化 {#release-rules}

| 版本类型 | 示例 | 可能的变化 |
| --- | --- | --- |
| 补丁版本 | 3.75.0 到 3.75.1 | 修复错误 |
| 次版本 | 3.75 到 3.76 | 增加功能、字段和设置。Server 可能需要[升级数据库结构](./deployment.md#upgrading)，发布说明中会写明 |
| 主版本 | 3 到 4 | 移除或更改你正在使用的内容。发布说明中有操作步骤 |

- **升级到下一个次版本后，打开的工作流会继续执行。** 如果运行保持打开的时间更长，请阅读[等待数月的工作流](./deployment.md#long-waits)。
- **忽略你不认识的字段**，无论是在 `dw --json` 还是 API 的输出中。次版本会带来新字段。
- **不要依赖标记为 `diagnostic_only` 的字段。** 它们随时可能变化。

供程序读取的完整规则见 [`compatibility-contract.json`](/compatibility-contract.json)。

## 询问 Server 支持什么 {#ask-the-server}

如果你的程序需要与不同的 Server 配合使用，请直接询问 Server，不要根据版本号判断。

<Tabs groupId="sdk-language">
<TabItem value="go" label="Go" default>

```go
info, err := c.ClusterInfo(context.Background())
if err != nil {
	log.Fatal(err)
}
if !info.HasCapability("signal_with_start") {
	log.Fatal("this Server has no signal-with-start")
}
```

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

</TabItem>
</Tabs>

- `dw server:info --json` 会输出完整的响应。
- **客户端功能**在 `capabilities` 中，**Worker 功能**在 `worker_protocol.server_capabilities` 中，**大小限制**在 `limits` 中。
- 如果某项功能的条目为 `false` 或不存在，就表示没有该功能。条目也可能是包含 `"supported": true` 的对象。
- 升级之后请再次询问。

如果你要自己编写 Worker，还请阅读[能力发现](./polyglot/worker-protocol.md#capability-discovery)。

### 当 Server 拒绝某个版本时 {#if-the-server-refuses}

| 原因 | 处理方法 |
| --- | --- |
| `missing_control_plane_version` | 发送请求头 `X-Durable-Workflow-Control-Plane-Version`，其值为 `supported_version` 中的版本 |
| `unsupported_control_plane_version` | 使用支持该版本的客户端 |
| `unsupported_protocol_version` | 升级 Worker 的 SDK，或升级 Server |
| `worker_sdk_too_old` | 将 Worker 的 SDK 升级到消息中给出的版本 |
