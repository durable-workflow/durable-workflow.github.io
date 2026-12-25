---
sidebar_position: 17
title: Which Versions Work Together
description: The current versions of the Server, the dw command and the five SDKs, what a release may change, and how a program asks a Server what it supports.
tags:
  - compatibility
  - operations
keywords:
  - version compatibility
  - supported versions
  - semantic versioning
  - cluster info
---

import Tabs from '@theme/Tabs';
import TabItem from '@theme/TabItem';

# Which Versions Work Together {#version-compatibility}

## Current versions {#last-qualified-reproducible-tuple}

We've tested these together. Each has its own version number, so they differ.

| Component | Version | Install |
|-----------|-------------------|------------------|
| Server | `%%artifact.serverVersion%%` | `%%artifact.serverDockerHubImage%%` |
| Helm chart | `%%artifact.helmChartVersion%%` | `%%artifact.helmChartInstallIdentity%%` |
| CLI | `%%artifact.cliVersion%%` | `%%artifact.cliInstallerEnv%%` |
| Go SDK | `%%artifact.goModuleVersion%%` | `%%artifact.goModulePin%%` |
| PHP SDK | `%%artifact.phpSdkVersion%%` | `%%artifact.phpSdkComposerPackage%%` |
| Python SDK | `%%artifact.pythonSdkVersion%%` | `%%artifact.pythonPackagePin%%` |
| Rust SDK | `%%artifact.rustSdkVersion%%` | `%%artifact.rustCargoRequirement%%` |
| TypeScript SDK | `%%artifact.typescriptSdkVersion%%` | `%%artifact.typescriptPackagePin%%` |

The same list for programs: [`stable-releases.json`](/stable-releases.json).

## Do I have to upgrade everything at once? {#runtime-protocol-compatibility}

No. **Upgrade the Server first,** and then the workers and clients when it suits you.

**Server 3.77.1 needs new workers:** Go 1.27.0, PHP 3.70.0, Python 2.64.0,
Rust 6.17.0, TypeScript 0.7.0, or later. Stop the old workers, upgrade the
Server, and start the new workers. In between, the workflows wait. The Server refuses
an older worker with `worker_sdk_too_old`.

- **An older SDK works with a newer Server,** apart from these workers.
- **A newer SDK works with an older Server** as long as you don't use a feature that the Server
  doesn't have. The SDK then stops with an error that names it.
- **A Server that is too old or too new for an SDK** refuses it at the start with
  `unsupported_protocol_version`, not in the middle of a workflow.

[What Each SDK Supports](./capabilities.md) lists the features, and
[Deploy Workers and Servers Without Stopping](./polyglot/worker-build-id-rollout.md) has the
steps.

### After Server 3.79.0, upgrade the workers too {#after-server-3-79}

The versions that go with it are Go 1.28.0, PHP 3.71.0, Python 2.65.0, Rust 6.18.0 and
TypeScript 0.8.0.

- **Before you upgrade the workers:** a cancelled workflow now also cancels the child workflow it
  waits for. If a child has to go on, [set `abandon`](./features/child-workflows.md#child-cancellation-policy)
  first.
- **Upgrade all workers of a task queue,** one after the other. An older worker can't continue
  every workflow that a new one has continued. Such a workflow waits for a new worker.
- **Some workflows stand still since they cancelled a scope.** Their history has
  `CancellationScopeRequested`, but no `CancellationScopeDelivered`. With Go and
  TypeScript, they go on as soon as the Server has 3.79.0. With PHP, Python and Rust, their
  workers need the new version too.

## What a release may change {#release-rules}

| Release | For example | May |
| --- | --- | --- |
| Patch | 3.75.0 to 3.75.1 | Fix bugs |
| Minor | 3.75 to 3.76 | Add features, fields and settings. A Server may need a [schema upgrade](./deployment.md#upgrading), and its release notes say so |
| Major | 3 to 4 | Remove or change something you use. The release notes have the steps |

- **Open workflows go on after an upgrade to the next minor version.** For runs that stay open
  longer, read [Workflows that wait for months](./deployment.md#long-waits).
- **Ignore fields you don't know** in the output of `dw --json` and of the API. New ones come with
  minor releases.
- **Don't rely on fields marked `diagnostic_only`.** They can change at any time.

The rules in full, for programs, are in
[`compatibility-contract.json`](/compatibility-contract.json).

## Ask a Server what it supports {#ask-the-server}

Your program may have to work with different Servers. Then ask the Server. Don't decide by its
version number.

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

- `dw server:info --json` prints the whole answer.
- **Client features** are in `capabilities`, **features for workers** in
  `worker_protocol.server_capabilities`, and **sizes** in `limits`.
- A feature is missing when its entry is `false` or isn't there. An entry can also be an object
  with `"supported": true`.
- Ask again after an upgrade.

If you write your own worker, read
[Capability Discovery](./polyglot/worker-protocol.md#capability-discovery) too.

### When the Server refuses a version {#if-the-server-refuses}

| Reason | What to do |
| --- | --- |
| `missing_control_plane_version` | Send the header `X-Durable-Workflow-Control-Plane-Version` with the version in `supported_version` |
| `unsupported_control_plane_version` | Use a client that speaks this version |
| `unsupported_protocol_version` | Upgrade the SDK of the worker, or the Server |
| `worker_sdk_too_old` | Upgrade the SDK of the worker to the version in the message |
