---
sidebar_position: 13
title: Discover What a Server Supports
description: Ask a running Durable Workflow Server what it supports, and read the registration reply, instead of comparing version numbers.
tags:
  - server
  - agents
  - compatibility
---

import Tabs from '@theme/Tabs';
import TabItem from '@theme/TabItem';

# Discover What a Server Supports

If your tool, script or agent needs to know whether a Server supports
something, ask the Server. Don't work it out from the version tables in these
docs. They tell you which release to install. They can't tell you which release
is running, or how its namespace is set up.

There are two answers to read:

1. `GET /api/cluster/info` says what the Server offers.
2. The reply to a worker's registration says what that worker can use.

## Ask the Server {#ask-the-server}

Any worker, viewer, operator or admin token can read `GET /api/cluster/info`:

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

A Server 3.73.0 answers:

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

`dw server:info --output=json` prints the same document.

| Question | Where to look |
| --- | --- |
| Can I call the API? | `control_plane.version` |
| Which worker protocol does it speak? | `worker_protocol.version` |
| Does it have a client or operator feature? | `capabilities` |
| Does it have a workflow or worker feature? | `worker_protocol.server_capabilities` |
| Does my namespace exist, and can it store large payloads? | `namespace` |
| How large can a request be? | `limits` |

## Decide from the answer {#decide-from-the-answer}

- **Treat a missing or `false` entry as unsupported.** An older Server leaves
  out features that it doesn't know about.
- **Expect more than one shape.** An entry can be `true`, an object with
  `"supported": true`, a list or a version number.
- **Don't decide from the release number.** `version` says which build is
  running. `supported_sdk_versions` lists the SDK releases that the Server
  expects, but the protocol versions decide whether a client can connect.
- **Ask again after an upgrade.** While nodes are being replaced, two answers
  can come from different releases. `server_id` and `version` say which node
  answered.

This check stops before it uses a feature that the Server lacks:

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

`ClusterInfo` needs Go SDK 1.21.0 or later.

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

The TypeScript client has no discovery method, so this example calls the API.

</TabItem>
</Tabs>

## Read the registration reply {#read-the-registration-reply}

If you use an SDK worker, the SDK does this for you. Read this section if you
write your own worker.

A worker registers with `POST /api/worker/register`. The reply has its own
`server_capabilities`, which list what this registration can use. Rely on that
list from then on, because it can be shorter than the one in
`/api/cluster/info`. For example, Server 3.73.0 lists `workflow_task_turns` in
`/api/cluster/info` but leaves it out of the reply to a worker that registers
with protocol `1.20`.

See [Capability Discovery](./worker-protocol.md#capability-discovery) for how a
worker asks for more, and how later replies shorten the list to a digest.

## If the Server refuses {#if-the-server-refuses}

A version mismatch is a `400` that names the version to use:

| `reason` | Meaning |
| --- | --- |
| `missing_control_plane_version` | Send `X-Durable-Workflow-Control-Plane-Version` with the version in `supported_version`. |
| `unsupported_control_plane_version` | The Server doesn't speak the version you sent. |
| `unsupported_protocol_version` | The worker asked for a protocol version that the Server doesn't accept. |

The `remediation` field says what to change. Don't retry the same request.

## When to use the version tables {#when-to-use-the-version-tables}

The Server can't tell you what your SDK can do. Use the
[Capability Index](../capabilities.md) to choose an SDK release, and
[Version Compatibility](../compatibility.md) to plan an upgrade. Once a Server
is running, its own answer is the one to follow.

## See also {#see-also}

- [Server API Reference](./server-api-reference.md#discovery-and-health)
- [Agent Operating Loop](../agent-operating-loop.md)
- [Multi-Node Checklist](../multi-node-checklist.md)
