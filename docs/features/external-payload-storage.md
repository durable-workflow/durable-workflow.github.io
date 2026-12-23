---
sidebar_position: 21
title: External Payload Storage
description: Keep large encoded payloads out of workflow history with the namespace storage policy and authenticated transport the Durable Workflow Server owns, and see how the Go, PHP, Python, Rust and TypeScript SDKs upload and fetch them.
tags:
  - payloads
  - storage
  - history
keywords:
  - external payload storage
  - large payloads
  - payload offload
  - runtime external payload transport
  - payload reference
---

import Tabs from '@theme/Tabs';
import TabItem from '@theme/TabItem';

# External Payload Storage {#external-payload-storage}

External payload storage keeps large encoded values out of workflow history.
When a namespace turns it on, a client or worker uploads a value above the
namespace's threshold to the Server, and history holds a small reference in
its place. Workers and clients fetch the bytes back through the Server when
they need the value.

The Server owns the storage, its location, integrity checks, retention and
deletion. SDKs use their normal Server URL, namespace and credential; they
never receive a storage location or a storage credential.

Offload doesn't remove limits. The Server still bounds each payload's size,
each request and each namespace's total storage, and history still counts
every reference.

## What the Server stores and refuses {#what-the-server-stores-and-refuses}

### The namespace policy {#namespace-policy}

Each namespace has one storage policy: a driver, whether it is enabled, a
`threshold_bytes` and an optional location. `GET /api/cluster/info` reports
the selected namespace's policy under `namespace.external_payload_storage`,
with a `status`:

| Status | Meaning |
| --- | --- |
| `unconfigured` | The namespace has no policy. Every value stays inline. |
| `disabled` | The policy exists but is turned off. Existing references stay readable. |
| `available` | New values above the threshold can be stored by reference. |
| `driver_unavailable` | The policy names a driver this Server can't use. |

The Server stores external payloads with the `local` driver, on a filesystem
directory. A policy that names another driver is refused with
`422 development_external_storage_driver_unqualified`. Every Server process
that serves the namespace must reach the directory, so a multi-node
deployment needs shared storage mounted at the same path.

An encoded value whose size is **greater than** `threshold_bytes` goes to
storage; a value at or below it stays inline. Without a threshold, the Server
uses its payload limit. SDKs may also store a smaller value by reference when
the request would otherwise exceed the Server's request limit.

### The reference {#the-reference}

A stored value is replaced by a reference envelope:

```json
{
  "codec": "avro",
  "external_payload": {
    "schema": "durable-workflow.v2.runtime-external-payload-reference.v1",
    "reference_id": "ep_01JFXQ5V8M3TQ2N6Z4R7B9C1DE",
    "codec": "avro",
    "size_bytes": 4194304,
    "sha256": "0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef"
  }
}
```

The reference carries no location. The bytes are the UTF-8 bytes of the Avro
envelope's base64 `blob` string, and `size_bytes` and `sha256` cover exactly
those bytes. The Server refuses a provider-specific `external_storage`
envelope or a storage URI in any payload slot.

### Upload and fetch {#upload-and-fetch}

`POST /api/external-payloads/v1` uploads bytes, and
`GET /api/external-payloads/v1/{referenceId}` fetches them. Both take a
worker, operator or admin credential and `X-Namespace`, plus the
`X-Durable-Workflow-Payload-Codec`, `X-Durable-Workflow-Payload-Size` and
`X-Durable-Workflow-Payload-SHA256` headers. The Server:

- checks the declared size against its maximum, 64 MiB by default
  (`DW_EXTERNAL_PAYLOAD_MAX_BYTES`), before it reads the body;
- verifies the observed size and SHA-256 before it commits a reference, and
  returns the same reference for the same bytes in the same namespace;
- binds every lookup to the authenticated namespace, so a reference from
  another namespace is not found and its existence isn't disclosed;
- verifies the stored bytes again before it returns them;
- lets an upload expire if no workflow state claims it within the abandoned
  upload window, 3,600 seconds by default (`DW_EXTERNAL_PAYLOAD_UPLOAD_EXPIRY`).
  The first accepted request that stores the reference claims it, and a
  claimed reference lives as long as the workflow state that holds it;
- applies namespace byte and object quotas when they are configured.

Holding a reference ID grants no access by itself, and there is no client
delete route.

| Status | Reason | What to do |
| --- | --- | --- |
| `401`, `403` | `external_payload_unauthorized` | Fix the credential, role or namespace. |
| `404` | `external_payload_not_found`, `namespace_not_found` | Restore the object or correct the reference or namespace. Never decode a missing value as `null`. |
| `409`, `422` | `external_payload_integrity_mismatch`, `external_payload_completion_conflict` and other reference reasons | Correct the declared size, hash or codec. Don't retry a completion with an invented task identity. |
| `410` | `external_payload_expired` | The upload wasn't claimed in time. Upload it again. |
| `413` | `external_payload_oversized` | Reduce the encoded value. |
| `415` | `external_payload_unsupported` | Send `application/octet-stream` and the `avro` codec. |
| `424` | `external_payload_storage_access_denied` | The storage refused the Server's own access. Give the Server's user read and write access to the directory; retrying earlier doesn't help. |
| `429` | `external_payload_namespace_bytes_exhausted`, `external_payload_namespace_objects_exhausted`, `external_payload_completion_budget_exhausted` | Free capacity, then retry within the original operation's budget. |
| `503` | `external_payload_unavailable`, `external_payload_namespace_quota_unavailable`, `storage_pressure`, `storage_admission_unavailable` | Restore storage, or wait for storage admission, then retry. |

The full contract, version 2, is published as
[`external-payload-transport.openapi.yaml`](/platform-protocol-specs/external-payload-transport.openapi.yaml).
See [Runtime External Payload Transport](../polyglot/server-api-reference.md#runtime-external-payload-transport)
for a worked `curl` upload and fetch.

### Where references appear {#where-references-appear}

Workflow, activity, child workflow, signal, query, update, side effect,
schedule, stream and result payloads can all hold references. A workflow
description keeps the complete `input_envelope` and `output_envelope`, but its
decoded `input` or `output` is `null` for a value too large to show;
`payload_previews.input_omitted` and `output_omitted` tell that apart from a
real `null`. Read the full value through an SDK or the fetch route.

## Configuring a namespace {#configuring-a-namespace}

An admin turns storage on for a namespace with
`PUT /api/namespaces/{namespace}/external-storage` or the CLI. This example
stores values above 256 KiB under a mounted directory:

```bash
dw namespace:set-storage-driver billing local \
  --uri=file:///var/lib/durable-workflow/payloads/billing \
  --threshold-bytes=262144
dw storage:test --namespace=billing --json
```

Without `--uri`, the Server uses `storage/app/external-payloads/<namespace>`
under its working directory. `dw storage:test` writes, reads, verifies and
deletes a small and a large test payload through the policy and reports the
step that failed. It checks the storage path, not every SDK's workflow
execution or a backup restore. It also tests only the node that answers, so it
passes even when your nodes don't share a volume. See
[Several Servers](../deployment.md#small-clustered-deployments).

Turning the policy off keeps existing references readable. Pointing it at a
new directory sends new objects there, while existing objects keep the
directory they were written to; keep every directory that still holds
objects mounted until those objects are reclaimed. A directory that is
missing answers `external_payload_storage_binding_unavailable`. See
[Namespace And Storage](../polyglot/server-api-reference.md#namespace-and-storage)
and the [CLI namespace and storage commands](../polyglot/cli-reference.md#namespace-set-storage-driver).

## Use it from an SDK {#use-it-from-an-sdk}

Workflow and activity code never sees a reference: an SDK fetches and
verifies the bytes before it decodes the value. The SDKs differ in when they
upload.

<Tabs groupId="sdk-language">
<TabItem value="go" label="Go" default>

```go
package payloads

import (
	"go.durable-workflow.com/sdk/client"
	"go.durable-workflow.com/sdk/worker"
)

func newClient(endpoint, token string) (*client.Client, error) {
	return client.New(client.Config{Endpoint: endpoint, Token: token, OffloadLargePayloads: true})
}

func newWorker(registry *worker.Registry, endpoint, token string) *worker.Worker {
	return worker.New(registry, worker.Config{
		Endpoint:             endpoint,
		Token:                token,
		TaskQueue:            "billing",
		OffloadLargePayloads: true,
	})
}
```

Go workers and `Handle.Result` always fetch references. Uploading is opt-in:
`client.Config.OffloadLargePayloads` stores large start, signal, query and
update inputs, and `worker.Config.OffloadLargePayloads` stores large activity
and workflow results (and, from 1.8.0 on Native 3.58.0 or later, update and
side-effect results). Without it, a client uploads an input only when you
call `Offload` on a prepared signal or update. See
[External payload storage](https://go.durable-workflow.com/sdk/client/#Config) in the
Go documentation.

</TabItem>
<TabItem value="php" label="PHP">

The PHP `Client` and `Worker` upload and fetch automatically whenever the
namespace's storage is `available`; there is nothing to configure. They read
the policy from `GET /api/cluster/info`, upload values above the threshold
or needed to fit a request, and keep worker uploads within the task's lease.

</TabItem>
<TabItem value="python" label="Python">

The Python `Client` and `Worker` upload and fetch automatically whenever the
namespace's storage is `available`; there is nothing to configure. The
`ExternalStorageDriver` helpers in the package write to storage the
application owns, and the Server refuses the envelopes they produce. See
[External Payload Storage](https://python.durable-workflow.com/guides/values/#large-values) in
the Python SDK documentation.

</TabItem>
<TabItem value="rust" label="Rust">

The Rust `Client` and `Worker` upload and fetch automatically whenever the
namespace's storage is `available`; there is nothing to configure. They
refresh the discovered policy periodically and keep worker uploads within the
task's lease.

</TabItem>
<TabItem value="typescript" label="TypeScript">

```ts title="payload-offload.ts"
import { Client } from '@durable-workflow/sdk/client';
import { Worker } from '@durable-workflow/sdk/worker';

export const client = new Client({
  endpoint: 'http://localhost:8080',
  token: process.env.DW_OPERATOR_TOKEN,
  externalPayloads: { offload: true },
});

export const worker = new Worker({
  endpoint: 'http://localhost:8080',
  token: process.env.DW_WORKER_TOKEN,
  taskQueue: 'billing',
  externalPayloads: { offload: true },
});
```

TypeScript clients and workers always fetch references. Uploading is opt-in:
`externalPayloads: { offload: true }` follows the namespace threshold, and
`thresholdBytes` sets a lower one. A request that can't be sent is refused
with `external_payload_oversized`, `payload_too_large` or
`external_payload_unavailable`; it never falls back to inline.

</TabItem>
</Tabs>

[Workflow stream](../polyglot/workflow-streams.md) items differ: the Python
SDK resolves their references with its configured storage driver, while the
Go, PHP and Rust SDKs return them as opaque references.

## Choose a threshold {#choose-a-threshold}

The threshold applies to encoded bytes, not to the original file or JSON
size. Leave headroom under the Server's payload and request limits, and read
the limits SDKs use from `limits.max_payload_bytes` in the discovered
transport. A very low threshold adds an upload and a stored object for small
values. See [Structural Limits](../constraints/structural-limits.md#payload-size).

## Decode trust boundary {#decode-trust-boundary}

Storage and decoding are separate. The Server holds encoded bytes, but any
worker, client or export tool that decodes them sees the application values.
Hashes and sizes prove integrity, not confidentiality. To keep values
unreadable outside your workers, use
[payload protection](../polyglot/payload-protection.md), which encrypts the
value before it is uploaded.

## Replay, retention and cleanup {#replay-retention-and-cleanup}

- **Replay.** A worker decodes a stored value only after it fetches and
  verifies the bytes. A missing or changed object fails the task; it is never
  replaced with `null`.
- **Retention.** Workflow history, schedules, updates, stream items and
  activity state own their references. When retention prunes a run, the
  Server releases its references and deletes an object once nothing in any
  namespace still holds it. Deletion runs after the prune commits, so a
  storage failure leaves the deletion pending for a later pass.
  `GET /api/system/external-payload-cleanup` reports the backlog, and
  `POST /api/system/external-payload-cleanup/pass` runs a pass.
- **Caches.** SDK caches of fetched bytes are bounded. Evicting a cache entry
  never deletes the object.
- **History export.** An export keeps references, not bytes, so its
  checksum doesn't prove the objects still exist. `dw workflow:history-archive`
  copies every referenced object under a backup hold into a
  [self-contained verified archive](../polyglot/cli-reference.md#workflow-history-archive).
  See [Retention and Archive](../retention.md#export-before-pruning).
- **Redrive.** [Redrive](../failures-and-recovery.md#redrive) refuses a run
  whose reused results or input are held in external storage.
- **Backups.** A recovery point needs the database and every storage
  directory together.

## See also {#see-also}

- [Passing Data](../defining-workflows/passing-data.md)
- [Structural Limits: Payload Size](../constraints/structural-limits.md#payload-size)
- [Server API: Runtime External Payload Transport](../polyglot/server-api-reference.md#runtime-external-payload-transport)
- [Payload Protection](../polyglot/payload-protection.md)
