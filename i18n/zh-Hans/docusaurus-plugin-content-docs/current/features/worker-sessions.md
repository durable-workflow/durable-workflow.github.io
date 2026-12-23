---
sidebar_position: 24
title: Worker 会话
description: 在一个持有会话租约的 Worker 上运行一系列活动，以利用 GPU 内存、本地文件或其他进程本地状态，并介绍 Durable Workflow Server 强制执行的租约、接纳和持有者丢失规则，附有 Go、PHP、Python、Rust 和 TypeScript SDK 示例。
tags:
  - activities
  - workers
  - affinity
  - operations
keywords:
  - Worker 会话
  - 活动亲和性
  - GPU Worker
  - 本地文件系统 Worker
  - Worker 协议会话
---

import Tabs from '@theme/Tabs';
import TabItem from '@theme/TabItem';
import SdkSupport from '@site/src/components/SdkSupport';

# Worker 会话 {#worker-sessions}

Worker 会话在一个 Worker 上运行一系列活动。当多个活动步骤共享某个由单个进程持有的东西时，
请使用会话：加载到 GPU 内存中的模型、下载到本地磁盘的文件，或者一个到设备的打开连接。
Server 每次只把会话交给一个 Worker，并且在其租约有效期间，只把该会话的活动提供给这个 Worker。

会话并不会让进程内存变得持久。如果持有会话的 Worker 丢失，另一个 Worker 可以接管该会话，
并且必须重建丢失的 Worker 所持有的东西。

## Server 记录和强制执行什么 {#what-the-server-records-and-enforces}

工作流在每个必须于会话中运行的活动上指定一个会话。`schedule_activity` 命令携带一个
`worker_session` 对象，Server 把它与活动的选项一起记录：

| 字段 | 默认值 | 限制 |
| --- | --- | --- |
| `session_id` | 必填 | 非空；在命名空间内唯一。 |
| `queue` | 活动的任务队列 | 两者都设置时，必须与活动的队列一致。 |
| `requirements` | 无 | 能力字符串，例如 `gpu:nvidia-l4` 或 `fs:documents`。 |
| `lease_seconds` | 120 | 最多 86,400。 |
| `ttl_seconds` | 1,800 | 最多 2,592,000（30 天）。 |
| `max_concurrent_activities` | 1 | 最多 1,000。 |
| `create_if_missing` | `true` | |
| `allow_reacquire_after_failure` | `true` | |

Server 只把会话的活动提供给满足以下条件的 Worker：

- 使用 Worker 协议 `1.8` 或更新版本；
- 注册了 `worker_sessions` 能力，并在其能力清单中把它标记为受支持；
- 轮询该会话的任务队列；
- 在其注册的 `capabilities` 中列出了该会话的每一项要求；
- 持有该会话，或者可以创建或接管它。

队列路由优先，因此会话绝不会把活动移到另一个队列。每个 Worker 注册还会通过
`max_concurrent_worker_sessions` 限制其同时持有的会话数。

### 持有会话 {#holding-a-session}

同一时间最多只有一个 Worker 持有会话租约。当以下条件之一成立时，Server 会把租约交给某个 Worker：

- 不存在该 ID 的会话，且 `create_if_missing` 为 true。第一个被接纳的活动会创建它；
- 该 Worker 已经持有它；
- 该会话的租约已过期或其持有者已丢失，且 `allow_reacquire_after_failure` 为 true。

Worker 也可以在轮询之前通过 `POST /api/worker/sessions` 自行创建会话。对于尚未注册的 Worker，
Server 会以 `worker_not_registered` 拒绝该请求；当会话的队列不是该 Worker 的队列时，
则以 `session_queue_mismatch` 拒绝。

会话租约并不取代活动自己的租约。每次尝试仍有自己的尝试 ID、租约、心跳、超时和结果，
来自已被替换的尝试的迟到结果会像任何活动一样被拒绝。

### 生命周期 {#lifecycle}

| 事件 | 效果 |
| --- | --- |
| 会话中的某个活动发送心跳 | 续租会话租约和尝试租约。 |
| `POST /api/worker/sessions/{sessionId}/heartbeat` | 在没有活动的情况下续租会话租约。 |
| `DELETE /api/worker/sessions/{sessionId}` | 关闭该会话。 |
| 租约未及时续租 | 会话变为 `expired`。 |
| 持有者的注册变得陈旧或消失 | 会话变为 `orphaned`。 |
| 绝对 TTL 已过 | 会话以 `ttl_expired` 结束。 |

关闭会话和到达其 TTL 都会永久结束该会话 ID：之后在其中的活动永远不会开始，
并会在其 schedule-to-start 或 schedule-to-close 超时到期时结束。请为会话活动设置这两种超时之一，
并为新的工作使用新的会话 ID。当 `allow_reacquire_after_failure` 为 true 时，
已过期或已孤立的会话可以被接管。新的持有者沿用该会话原有的 TTL；续租永远不会延长它。

Server 在读取会话时检查其租约和 TTL，因此状态是在截止时间过后的下一次读取时改变，而不是恰好在截止时刻改变。

当 Server 无法把会话交给某个 Worker 时，它会以下列原因之一作答：

| 原因 | 含义 |
| --- | --- |
| `worker_sessions_unavailable` | 该 Worker 使用的协议早于 `1.8`。 |
| `session_requirements_not_met` | 该 Worker 的能力不能覆盖会话的要求。 |
| `session_owned_by_another_worker` | 另一个 Worker 持有有效的租约。 |
| `session_missing` | 会话不存在，且 `create_if_missing` 为 false。 |
| `session_closed` | 会话已关闭，无法重新打开。 |
| `session_reacquire_disallowed` | 持有者已丢失，且 `allow_reacquire_after_failure` 为 false。 |
| `session_activity_limit_exceeded` | 该会话已在运行 `max_concurrent_activities` 个尝试。 |
| `worker_session_limit_exceeded` | 该 Worker 已持有 `max_concurrent_worker_sessions` 个会话。 |
| `session_not_found`, `session_not_active`, `session_owner_mismatch` | 心跳指定的会话不存在、不处于活动状态，或由另一个 Worker 持有。 |

### 取消与关闭 {#cancellation-and-shutdown}

与任何活动一样，工作流取消会通过心跳响应到达会话中的活动；持有会话绝不会让活动忽略取消。
Worker 应在停止之前关闭它持有的会话。仍在运行的活动会在其各自的尝试租约下完成、失败、被取消或过期。

## 在会话中运行活动 {#run-activities-in-a-session}

每个示例都在同一个 Worker 上下载一份文档并对其进行转换。该工作流每次运行使用一个会话，
因此新的运行绝不会复用之前某次运行已关闭的会话 ID。

<Tabs groupId="sdk-language">
<TabItem value="go" label="Go" default>

```go
package documents

import (
	"time"

	dw "go.durable-workflow.com/sdk"
	"go.durable-workflow.com/sdk/worker"
	"go.durable-workflow.com/sdk/workflow"
)

type Job struct {
	ID  string
	URL string
}

var (
	Download = dw.Activity[Job, string]("documents.download")
	Convert  = dw.Activity[string, string]("documents.convert")
)

func convertDocument(ctx workflow.Context, job Job) (string, error) {
	options := workflow.ActivityOptions{
		StartToCloseTimeout:    time.Minute,
		ScheduleToStartTimeout: 5 * time.Minute,
		WorkerSession: &workflow.WorkerSessionOptions{
			ID:           "documents:" + job.ID,
			Requirements: []string{"fs:documents"},
		},
	}
	path, err := workflow.CallActivityWithOptions(ctx, Download, job, options)
	if err != nil {
		return "", err
	}
	return workflow.CallActivityWithOptions(ctx, Convert, path, options)
}

func newWorker(registry *worker.Registry) *worker.Worker {
	return worker.New(registry, worker.Config{
		TaskQueue:           "documents",
		WorkerSessions:      true,
		SessionCapabilities: []string{"fs:documents"},
	})
}
```

需要 Native 3.62.0 或更高版本。请在活动 Worker 和工作流 Worker
上都设置 `WorkerSessions`。活动可以用 `worker.CloseWorkerSession(ctx)` 关闭其会话；
会话丢失的运行中活动会停止，其原因与 `worker.ErrWorkerSessionLost` 匹配。
参见 Go 文档中的 [Worker 会话](https://go.durable-workflow.com/sdk/worker/#CloseWorkerSession)。

</TabItem>
<TabItem value="php" label="PHP">

```php
<?php

use DurableWorkflow\Attribute\Workflow;
use DurableWorkflow\Worker\WorkerSessionOptions;
use DurableWorkflow\Worker\WorkflowContext;

final class ConvertDocumentWorkflow
{
    #[Workflow('documents.convert-document')]
    public function run(WorkflowContext $context, string $jobId, string $url): string
    {
        $session = new WorkerSessionOptions(sessionId: 'documents:'.$jobId);
        $options = [
            'start_to_close_timeout' => 60,
            'schedule_to_start_timeout' => 300,
            'worker_session' => $session->toWire(),
        ];

        $path = $context->activity('documents.download', [$jobId, $url], $options);

        return $context->activity('documents.convert', [$path], $options);
    }
}
```

每个 PHP Worker 都支持 Worker 会话。工作流把会话的 `toWire()` 数组作为活动的
`worker_session` 选项传入。`Worker::workerSession($options)` 返回一个句柄，提供
`create()`、`renew()` 和 `close($reason)`，用于显式的生命周期调用。

自 PHP SDK 3.63.0 起，PHP Worker 通过 `sessionCapabilities` 列出它能满足的要求，例如
`new Worker($client, 'documents', sessionCapabilities: ['gpu:nvidia-l4'])`。
之后它就可以持有 `requirements` 全部位于该列表中的会话。
`maxConcurrentWorkerSessions` 限制它同时持有的会话数，默认为 10。更早的 PHP Worker
不注册任何要求能力，因此只能持有不带 `requirements` 的会话。Laravel 和 Symfony
桥接读取 `worker.session_capabilities` 和 `worker.max_concurrent_worker_sessions`。

</TabItem>
<TabItem value="python" label="Python">

```python
from durable_workflow import Worker, WorkerSessionOptions, workflow


@workflow.defn(name="documents.convert-document")
class ConvertDocument:
    def run(self, ctx, job_id, url):
        session = WorkerSessionOptions(
            session_id="documents:" + job_id,
            requirements=("fs:documents",),
        )
        options = dict(
            worker_session=session,
            start_to_close_timeout=60,
            schedule_to_start_timeout=300,
        )
        path = yield ctx.schedule_activity("documents.download", [job_id, url], **options)
        return (yield ctx.schedule_activity("documents.convert", [path], **options))


def build_worker(client, activities):
    return Worker(
        client,
        task_queue="documents",
        workflows=[ConvertDocument],
        activities=activities,
        capabilities=["fs:documents"],
    )
```

每个 Python Worker 都支持 Worker 会话；`capabilities` 列出它满足的要求，
`max_concurrent_worker_sessions` 限制它持有的会话数（默认为 10）。`worker.worker_session(options)`
返回一个句柄，提供 `create()`、`renew()` 和 `close(reason)`。在持有者丢失后重建本地资源的做法，
参见 Python SDK 文档中的 [Worker 会话](https://python.durable-workflow.com/guides/activities/#keep-activities-on-one-worker)。

</TabItem>
<TabItem value="rust" label="Rust">

```rust
use durable_workflow::{Worker, WorkerSessionOptions, json};

pub fn configure(worker: Worker) -> Worker {
    let mut worker = worker.worker_sessions(true).capabilities(["fs:documents"]);
    worker.register_workflow("documents.convert-document", |ctx, input| async move {
        let job_id = input.get(0).and_then(|value| value.as_str()).unwrap_or_default().to_owned();
        let session = WorkerSessionOptions::new(format!("documents:{job_id}"))
            .requirements(["fs:documents"]);
        let path = ctx
            .activity("documents.download", input.clone())
            .in_worker_session(session.clone())
            .await?;
        ctx.activity("documents.convert", json!([path]))
            .in_worker_session(session)
            .await
    });
    worker
}
```

Worker 通过 `Worker::worker_sessions(true)` 选择启用，
并用 `capabilities(...)` 列出它满足的要求。在活动内部，`ctx.worker_session()` 返回会话的句柄。
本地活动不能使用会话路由。参见 Rust 文档中的 [Worker 会话](https://rust.durable-workflow.com/durable_workflow/struct.WorkerSessionOptions.html)。

</TabItem>
<TabItem value="typescript" label="TypeScript">

```ts title="documents.ts"
import { type ActivityImplementation, Worker } from '@durable-workflow/sdk/worker';
import { defineActivity, defineWorkflow, withActivityOptions } from '@durable-workflow/sdk/workflow';

export const download = defineActivity<[jobId: string, url: string], string>('documents.download');
export const convert = defineActivity<[path: string], string>('documents.convert');

export const convertDocument = defineWorkflow('documents.convert-document', async (ctx, jobId: string, url: string) => {
  const options = {
    startToCloseTimeout: 60,
    scheduleToStartTimeout: 300,
    workerSession: { id: `documents:${jobId}`, requirements: ['fs:documents'] },
  };
  const path = await ctx.activity(withActivityOptions(download, options), jobId, url);
  return ctx.activity(withActivityOptions(convert, options), path);
});

export function buildWorker(activities: ActivityImplementation<readonly never[], unknown>[]): Worker {
  return new Worker({
    endpoint: 'http://localhost:8080',
    token: process.env.DW_WORKER_TOKEN,
    taskQueue: 'documents',
    workflows: [convertDocument],
    activities,
    workerSessions: { capabilities: ['fs:documents'] },
  });
}
```

Worker 通过 `workerSessions` 选择启用：
`capabilities` 列出它满足的要求，`maxConcurrentSessions` 限制它持有的会话数（默认为 10）。
只运行工作流的 Worker 需要设置 `workerSessions: true`。在活动内部，
`ctx.closeWorkerSession(reason)` 会关闭会话。本地活动不能使用会话路由。参见 TypeScript API 参考中的
[`WorkerSessionOptions`](https://typescript.durable-workflow.com/api/sdk/workflow/WorkerSessionOptions/)。

</TabItem>
</Tabs>

## 持有者丢失后重建状态 {#rebuild-state-after-holder-loss}

当持有者在一系列步骤中途消失时，正在运行的活动与其他活动的行为相同：它们的租约过期，
如果[重试策略](../defining-workflows/activities.md#options)允许，Server 就会调度另一次尝试，否则使活动失败；
迟到的结果会被拒绝。已经提交的结果会被重放，而不会再次运行活动。
随后新的持有者接管该会话，并运行剩余的活动。

编写会话活动时，请让每个活动在本地资源不存在时，都能从持久输入（例如作业 ID 或某个 URL）重建该资源。
对于中断的尝试可能已经开始的外部效果，请使用幂等键。

## 查看会话 {#inspect-sessions}

`GET /api/worker-sessions` 列出命名空间中的会话及其状态（`active`、`closed`、`expired`、
`failed` 或 `orphaned`）、持有者、队列、要求、租约和 TTL 截止时间以及失败原因；
`GET /api/worker-sessions/{sessionId}` 描述单个会话。Server 在 `GET /api/cluster/info` 的
`worker_protocol.server_capabilities.worker_sessions` 下声明会话契约，并将其发布为
[`worker-sessions-runtime.schema.json`](/platform-protocol-specs/worker-sessions-runtime.schema.json)。

## 各 SDK 的支持情况 {#support-by-sdk}

<SdkSupport features="worker_sessions" />

PHP Worker 需要 SDK 3.63.0 或更高版本，才能持有带有 `requirements` 的会话。

## 选择 Worker 会话 {#choose-a-worker-session}

当各步骤相互独立时，优先使用普通活动；当整个操作是一个原子副作用时，优先使用一个更大的活动。
只有当多个活动步骤必须共享一个 Worker 本地资源，并且工作流能够承受在 Worker 丢失后重建它时，才使用会话。
其他种类参见[选择哪种活动](../defining-workflows/activities.md#choosing-a-primitive)。
