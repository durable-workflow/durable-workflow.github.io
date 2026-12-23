---
sidebar_position: 21
title: 外部载荷存储
description: 借助 Durable Workflow Server 掌管的命名空间存储策略和经过身份验证的传输，把大型编码载荷挡在工作流历史之外，并了解 Go、PHP、Python、Rust 和 TypeScript SDK 如何上传和获取它们。
tags:
  - payloads
  - storage
  - history
keywords:
  - 外部载荷存储
  - 大型载荷
  - 载荷转存
  - 运行时外部载荷传输
  - 载荷引用
---

import Tabs from '@theme/Tabs';
import TabItem from '@theme/TabItem';

# 外部载荷存储 {#external-payload-storage}

外部载荷存储把大型编码值挡在工作流历史之外。当某个命名空间开启它时，客户端或 Worker
会把超过命名空间阈值的值上传到 Server，历史中则以一个很小的引用代替该值。
Worker 和客户端在需要该值时，再通过 Server 取回这些字节。

Server 掌管存储、其位置、完整性检查、保留和删除。SDK 使用它们平常的 Server URL、命名空间和凭据；
它们永远不会收到存储位置或存储凭据。

转存并不会取消限制。Server 仍然限制每个载荷的大小、每个请求以及每个命名空间的总存储量，
历史也仍然计入每个引用。

## Server 存储和拒绝什么 {#what-the-server-stores-and-refuses}

### 命名空间策略 {#namespace-policy}

每个命名空间有一个存储策略：一个驱动、是否启用、一个 `threshold_bytes` 和一个可选的位置。
`GET /api/cluster/info` 在 `namespace.external_payload_storage` 下报告所选命名空间的策略，
并附带一个 `status`：

| 状态 | 含义 |
| --- | --- |
| `unconfigured` | 该命名空间没有策略。所有值都保持内联。 |
| `disabled` | 策略存在但已关闭。已有的引用仍然可读。 |
| `available` | 超过阈值的新值可以按引用存储。 |
| `driver_unavailable` | 策略指定了一个该 Server 无法使用的驱动。 |

Server 使用 `local` 驱动把外部载荷存储在一个文件系统目录中。指定其他驱动的策略会以
`422 development_external_storage_driver_unqualified` 被拒绝。为该命名空间提供服务的每个
Server 进程都必须能访问该目录，因此多节点部署需要把共享存储挂载在相同的路径上。

编码后大小**大于** `threshold_bytes` 的值进入存储；等于或小于该阈值的值保持内联。
没有设置阈值时，Server 使用其载荷限制。当请求否则会超出 Server 的请求限制时，
SDK 也可以按引用存储一个更小的值。

### 引用 {#the-reference}

存储的值会被替换为一个引用封装：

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

该引用不携带任何位置。这些字节是 Avro 封装的 base64 `blob` 字符串的 UTF-8 字节，
`size_bytes` 和 `sha256` 恰好覆盖这些字节。Server 会拒绝出现在任何载荷槽位中的提供商专用
`external_storage` 封装或存储 URI。

### 上传和获取 {#upload-and-fetch}

`POST /api/external-payloads/v1` 上传字节，
`GET /api/external-payloads/v1/{referenceId}` 获取字节。两者都需要 Worker、运维或管理员凭据和
`X-Namespace`，以及 `X-Durable-Workflow-Payload-Codec`、`X-Durable-Workflow-Payload-Size` 和
`X-Durable-Workflow-Payload-SHA256` 请求头。Server 会：

- 在读取请求体之前，把声明的大小与其上限进行比较，上限默认为 64 MiB
  （`DW_EXTERNAL_PAYLOAD_MAX_BYTES`）；
- 在提交引用之前验证实际大小和 SHA-256，并对同一命名空间中的相同字节返回相同的引用；
- 把每次查找都绑定到经过身份验证的命名空间，因此来自另一个命名空间的引用会找不到，其存在与否也不会被泄露；
- 在返回存储的字节之前再次验证它们；
- 如果在废弃上传窗口内没有任何工作流状态认领某个上传，就让它过期，该窗口默认为 3,600 秒
  （`DW_EXTERNAL_PAYLOAD_UPLOAD_EXPIRY`）。第一个存储该引用且被接受的请求会认领它，
  被认领的引用与持有它的工作流状态存续同样长的时间；
- 在配置了命名空间字节配额和对象配额时应用它们。

仅持有引用 ID 本身并不授予任何访问权限，也没有供客户端使用的删除路由。

| 状态 | 原因 | 处理方法 |
| --- | --- | --- |
| `401`, `403` | `external_payload_unauthorized` | 修正凭据、角色或命名空间。 |
| `404` | `external_payload_not_found`, `namespace_not_found` | 恢复对象，或更正引用或命名空间。切勿把缺失的值解码为 `null`。 |
| `409`, `422` | `external_payload_integrity_mismatch`, `external_payload_completion_conflict` 及其他引用相关原因 | 更正声明的大小、哈希或编解码器。不要以虚构的任务标识重试完成。 |
| `410` | `external_payload_expired` | 该上传未能及时被认领。请重新上传。 |
| `413` | `external_payload_oversized` | 减小编码后的值。 |
| `415` | `external_payload_unsupported` | 发送 `application/octet-stream` 和 `avro` 编解码器。 |
| `424` | `external_payload_storage_access_denied` | 存储拒绝了 Server 自身的访问。请授予 Server 的用户对该目录的读写权限；提前重试无济于事。 |
| `429` | `external_payload_namespace_bytes_exhausted`, `external_payload_namespace_objects_exhausted`, `external_payload_completion_budget_exhausted` | 释放容量，然后在原操作的预算内重试。 |
| `503` | `external_payload_unavailable`, `external_payload_namespace_quota_unavailable`, `storage_pressure`, `storage_admission_unavailable` | 恢复存储，或等待存储准入，然后重试。 |

完整契约（第 2 版）发布为
[`external-payload-transport.openapi.yaml`](/platform-protocol-specs/external-payload-transport.openapi.yaml)。
一个完整的 `curl` 上传和获取示例，参见
[运行时外部载荷传输](../polyglot/server-api-reference.md#runtime-external-payload-transport)。

### 引用出现在哪里 {#where-references-appear}

工作流、活动、子工作流、信号、查询、更新、副作用、调度、流和结果载荷都可以持有引用。
工作流描述会保留完整的 `input_envelope` 和 `output_envelope`，但对于大到无法显示的值，
其解码后的 `input` 或 `output` 为 `null`；`payload_previews.input_omitted` 和 `output_omitted`
可以把这种情况与真正的 `null` 区分开。请通过 SDK 或获取路由读取完整的值。

## 配置命名空间 {#configuring-a-namespace}

管理员通过 `PUT /api/namespaces/{namespace}/external-storage` 或 CLI 为某个命名空间开启存储。
这个示例把超过 256 KiB 的值存储到一个已挂载的目录下：

```bash
dw namespace:set-storage-driver billing local \
  --uri=file:///var/lib/durable-workflow/payloads/billing \
  --threshold-bytes=262144
dw storage:test --namespace=billing --json
```

不使用 `--uri` 时，Server 使用其工作目录下的 `storage/app/external-payloads/<namespace>`。
`dw storage:test` 会通过该策略写入、读取、验证并删除一个小的和一个大的测试载荷，并报告失败的步骤。
它检查的是存储路径，而不是每个 SDK 的工作流执行或备份恢复。此外，它只测试作出响应的那个节点，
因此即使各节点没有共享卷，它也会通过。参见[多个 Server](../deployment.md#small-clustered-deployments)。

关闭策略后，已有的引用仍然可读。把策略指向一个新目录后，新对象会存到那里，而已有对象仍保留在写入时的目录中；
在仍持有对象的每个目录中的对象被回收之前，请保持这些目录处于挂载状态。缺失的目录会返回
`external_payload_storage_binding_unavailable`。参见
[命名空间与存储](../polyglot/server-api-reference.md#namespace-and-storage)
和 [CLI 命名空间与存储命令](../polyglot/cli-reference.md#namespace-set-storage-driver)。

## 在 SDK 中使用 {#use-it-from-an-sdk}

工作流和活动代码永远看不到引用：SDK 会在解码值之前获取并验证字节。各 SDK 的区别在于何时上传。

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

Go Worker 和 `Handle.Result` 始终会获取引用。上传需要选择启用：
`client.Config.OffloadLargePayloads` 存储大型的启动、信号、查询和更新输入，
`worker.Config.OffloadLargePayloads` 存储大型的活动和工作流结果（从 1.8.0 起，在 Native 3.58.0
或更高版本上还包括更新和副作用结果）。未启用时，只有在你对准备好的信号或更新调用 `Offload` 时，
客户端才会上传输入。参见 Go 文档中的[外部载荷存储](https://go.durable-workflow.com/sdk/client/#Config)。

</TabItem>
<TabItem value="php" label="PHP">

只要命名空间的存储为 `available`，PHP `Client` 和 `Worker` 就会自动上传和获取；无需任何配置。
它们从 `GET /api/cluster/info` 读取策略，上传超过阈值或为适应请求大小而需要上传的值，
并让 Worker 的上传保持在任务的租约之内。

</TabItem>
<TabItem value="python" label="Python">

只要命名空间的存储为 `available`，Python `Client` 和 `Worker` 就会自动上传和获取；无需任何配置。
包中的 `ExternalStorageDriver` 辅助工具写入的是应用自有的存储，Server 会拒绝它们生成的封装。参见
Python SDK 文档中的[外部载荷存储](https://python.durable-workflow.com/guides/values/#large-values)。

</TabItem>
<TabItem value="rust" label="Rust">

只要命名空间的存储为 `available`，Rust `Client` 和 `Worker` 就会自动上传和获取；无需任何配置。
它们会定期刷新发现的策略，并让 Worker 的上传保持在任务的租约之内。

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

TypeScript 客户端和 Worker 始终会获取引用。上传需要选择启用：
`externalPayloads: { offload: true }` 遵循命名空间阈值，`thresholdBytes` 可设置一个更低的阈值。
无法发送的请求会以 `external_payload_oversized`、`payload_too_large` 或
`external_payload_unavailable` 被拒绝；它永远不会回退为内联。

</TabItem>
</Tabs>

[工作流输出流](../polyglot/workflow-streams.md)的条目有所不同：Python SDK 使用其配置的存储驱动解析这些条目的引用，
而 Go、PHP 和 Rust SDK 把它们作为不透明引用返回。

## 选择阈值 {#choose-a-threshold}

阈值适用于编码后的字节，而不是原始文件或 JSON 的大小。请在 Server 的载荷限制和请求限制之下留出余量，
并从所发现传输的 `limits.max_payload_bytes` 中读取 SDK 使用的限制。阈值过低会为小值额外增加一次上传和一个存储对象。
参见[结构限制](../constraints/structural-limits.md#payload-size)。

## 解码的信任边界 {#decode-trust-boundary}

存储和解码是分开的。Server 持有编码后的字节，但任何解码这些字节的 Worker、客户端或导出工具都能看到应用值。
哈希和大小证明的是完整性，而不是机密性。要让值在你的 Worker 之外不可读，请使用
[载荷保护](../polyglot/payload-protection.md)，它会在上传之前加密该值。

## 重放、保留和清理 {#replay-retention-and-cleanup}

- **重放。** Worker 只有在获取并验证字节之后才会解码存储的值。缺失或被改动的对象会使任务失败；
  它永远不会被替换为 `null`。
- **保留。** 工作流历史、调度、更新、流条目和活动状态拥有各自的引用。当保留策略清理某个运行时，
  Server 会释放其引用，并在任何命名空间中都不再有东西持有某个对象时删除该对象。删除在清理提交之后运行，
  因此存储故障会让删除保持待处理状态，留待之后的一轮处理。
  `GET /api/system/external-payload-cleanup` 报告积压情况，
  `POST /api/system/external-payload-cleanup/pass` 运行一轮清理。
- **缓存。** SDK 对已获取字节的缓存是有界的。淘汰缓存条目永远不会删除对象。
- **历史导出。** 导出保留的是引用而不是字节，因此其校验和不能证明这些对象仍然存在。
  `dw workflow:history-archive` 会在备份保留下把每个被引用的对象复制到一个
  [自包含且经过验证的归档](../polyglot/cli-reference.md#workflow-history-archive)中。
  参见[保留与归档](../retention.md#export-before-pruning)。
- **Redrive。** 如果某个运行被复用的结果或输入保存在外部存储中，[redrive](../failures-and-recovery.md#redrive) 会拒绝该运行。
- **备份。** 一个恢复点需要数据库和每个存储目录一起备份。

## 另请参阅 {#see-also}

- [传递数据](../defining-workflows/passing-data.md)
- [结构限制：载荷大小](../constraints/structural-limits.md#payload-size)
- [Server API：运行时外部载荷传输](../polyglot/server-api-reference.md#runtime-external-payload-transport)
- [载荷保护](../polyglot/payload-protection.md)
