---
sidebar_position: 8
title: 心跳
description: 报告长时间运行的活动尝试仍然存活、续订其租约、记录进度并得知取消，并介绍 Durable Workflow Server 的心跳规则，以及 Go、PHP、Python、Rust 和 TypeScript SDK 的用法。
tags:
  - activities
  - heartbeats
  - timeouts
keywords:
  - 活动心跳
  - 心跳超时
  - 活动进度
  - 活动租约
---

import Tabs from '@theme/Tabs';
import TabItem from '@theme/TabItem';

# 心跳 {#heartbeats}

心跳是正在运行的活动发出的一次调用，用来告诉 Server 它的尝试仍然存活。
心跳会续订该尝试的租约、重置心跳超时、记录可选的进度，并返回该尝试是否应当停止。
对于任何运行时间超过几秒的活动，都请发送心跳并为其设置心跳超时，
这样崩溃或卡住的 Worker 就能被尽快发现，而不必等到一个很长的
start-to-close 超时结束。此时这次尝试就用掉了，因此如果希望由另一个 Worker 接手，
请设置[重试策略](../defining-workflows/activities.md#options)。

## Server 记录什么 {#what-the-server-records}

活动 Worker 通过 `POST /api/worker/activity-tasks/{task_id}/heartbeat`
发送心跳。请求体携带领取结果中的尝试围栏（`lease_owner` 和 `activity_attempt_id`）；
如果 Worker 注册时返回了 `registration_token`，还要携带它；此外还有[下文](#progress-snapshots)
介绍的可选进度字段。Server 会以 `422 unsupported_request_field` 拒绝其他任何字段。

对于来自当前持有该活动的尝试的心跳，Server 会在一个事务中：

- 设置该尝试的最后心跳时间；
- 按活动任务超时（默认 300 秒，`DW_ACTIVITY_TASK_TIMEOUT`）续订该尝试的租约
  及其任务的租约。当运行正在取消请求之后执行清理时，每次续订最多持续 10 秒，
  并且绝不会超过清理截止时间；
- 把心跳截止时间移到记录该心跳的时间加上活动的 `heartbeat_timeout`；
- 记录一个 `ActivityHeartbeatRecorded` 事件，其中包含尝试、心跳时间、
  新的租约到期时间和进度；
- 以 `can_continue: true`、`cancel_requested: false`、
  `heartbeat_recorded: true`、`lease_expires_at` 和 `last_heartbeat_at` 作答。

心跳从不移动 start-to-close 或 schedule-to-close 截止时间，因此尝试不能靠发送心跳
运行得更久。每个被接受的心跳都会向运行的历史添加一个事件，因此请按固定节奏发送心跳，
而不要在紧密循环中发送。

当尝试不能继续时，Server 不记录任何内容，并以 `can_continue: false` 和一个
`reason` 作答。当活动因取消而应当停止时，`cancel_requested` 为 `true`，
例如原因为 `run_cancelled`、`run_terminated`、`activity_cancelled` 或
`task_cancelled`。运行已关闭、尝试已关闭或被替换以及租约已过期，会给出
`run_closed`、`attempt_closed`、`stale_attempt` 和 `lease_expired` 之类的原因。
来自已不再持有该尝试的租约持有者的心跳会以 `409` 被拒绝，例如
`lease_owner_mismatch` 或 `stale_attempt`。迟到的心跳绝不会夺回已过期的租约。

## 发送心跳 {#send-heartbeats}

每个示例都会导入一个分块列表，在每个分块之后发送带有当前进度的心跳，
并在 Server 表示该尝试不能继续时停止。

<Tabs groupId="sdk-language">
<TabItem value="go" label="Go" default>

```go
package imports

import (
	"context"

	"go.durable-workflow.com/sdk/worker"
)

type ImportInput struct {
	Chunks []string
}

func storeChunk(ctx context.Context, chunk string) error {
	// Write the chunk to the destination, idempotently.
	return nil
}

func importChunks(ctx context.Context, input ImportInput) (int, error) {
	total := float64(len(input.Chunks))
	for index, chunk := range input.Chunks {
		if err := storeChunk(ctx, chunk); err != nil {
			return 0, err
		}
		done := float64(index + 1)
		if err := worker.RecordActivityHeartbeat(ctx, worker.ActivityProgress{
			Message: "importing",
			Current: &done,
			Total:   &total,
			Unit:    "chunks",
		}); err != nil {
			return 0, err
		}
	}
	return len(input.Chunks), nil
}
```

`worker.RecordActivityHeartbeat` 会等待 Server 的应答。当 Server 取消该尝试时，
活动的上下文会结束，且 `context.Cause(ctx)` 为 `worker.ErrActivityCancelled`；
请把 `ctx` 传给活动发出的调用，让它们也随之停止。参见
[Go 活动](https://go.durable-workflow.com/sdk/worker/#RecordActivityHeartbeat)。

</TabItem>
<TabItem value="php" label="PHP">

```php
<?php

use DurableWorkflow\Attribute\Activity;
use DurableWorkflow\Worker\ActivityContext;

final class ImportActivities
{
    #[Activity('imports.import-chunks')]
    public function importChunks(ActivityContext $context, array $chunks): int
    {
        foreach ($chunks as $index => $chunk) {
            $this->storeChunk($chunk);
            $context->heartbeat(['chunks_done' => $index + 1, 'chunks_total' => count($chunks)]);
        }

        return count($chunks);
    }

    private function storeChunk(string $chunk): void
    {
        // Write the chunk to the destination, idempotently.
    }
}
```

`heartbeat()` 把它的数组作为进度 `details` 发送。当 Server 应答该尝试必须停止时，
它会抛出 `ActivityCancelled`；请让该异常继续传播。参见
[PHP 活动心跳](https://php.durable-workflow.com/build/failures-retries/#heartbeat-long-attempts)。

</TabItem>
<TabItem value="python" label="Python">

```python
from durable_workflow import activity


async def store_chunk(chunk):
    """Write the chunk to the destination, idempotently."""


@activity.defn(name="imports.import-chunks")
async def import_chunks(chunks):
    ctx = activity.context()
    for index, chunk in enumerate(chunks):
        await store_chunk(chunk)
        await ctx.heartbeat({"chunks_done": index + 1, "chunks_total": len(chunks)})
    return len(chunks)
```

`heartbeat()` 把它的字典作为进度 `details` 发送。遇到取消时它会抛出
`ActivityCancelled`，当尝试失去执行权限时会抛出 `ActivityWorkerLost`；
请让两者继续传播。同步活动使用 `ctx.heartbeat_sync()`。参见
[Python 心跳请求](https://python.durable-workflow.com/guides/activities/#long-activities)。

</TabItem>
<TabItem value="rust" label="Rust">

```rust
use durable_workflow::{json, ActivityError, Value, Worker};

async fn store_chunk(_chunk: &Value) -> durable_workflow::Result<()> {
    // Write the chunk to the destination, idempotently.
    Ok(())
}

pub fn register(worker: &mut Worker) {
    worker.register_activity("imports.import-chunks", |ctx, input| async move {
        let chunks = input.get(0).and_then(Value::as_array).cloned().unwrap_or_default();
        for (index, chunk) in chunks.iter().enumerate() {
            store_chunk(chunk).await?;
            let response = ctx
                .heartbeat(json!({"chunks_done": index + 1, "chunks_total": chunks.len()}))
                .await?;
            if response.should_stop() {
                return Err(ActivityError::new("ImportStopped", "the Server stopped this attempt").into());
            }
        }
        Ok(json!(chunks.len()))
    });
}
```

`heartbeat()` 把它的值作为进度 `details` 发送，并返回 Server 的应答。
当应答带有 `cancel_requested` 或 `can_continue: false` 时，`should_stop()` 为 true。参见
[Rust 活动心跳](https://rust.durable-workflow.com/durable_workflow/guide/activities/index.html#go-on-where-the-last-attempt-stopped)。

</TabItem>
<TabItem value="typescript" label="TypeScript">

```ts title="import-chunks.ts"
import { defineActivity } from '@durable-workflow/sdk/workflow';
import { implementActivity } from '@durable-workflow/sdk/worker';

export const importChunks = defineActivity<[chunks: string[]], number>('imports.import-chunks', {
  startToCloseTimeout: 3_600,
  heartbeatTimeout: 30,
  retryPolicy: { maxAttempts: 5, backoffSeconds: [1, 5, 30] },
});

async function storeChunk(chunk: string, signal: AbortSignal): Promise<void> {
  // Write the chunk to the destination, idempotently, and stop when signal aborts.
  signal.throwIfAborted();
}

export const importChunksActivity = implementActivity(importChunks, async (ctx, chunks) => {
  for (const [index, chunk] of chunks.entries()) {
    await storeChunk(chunk, ctx.signal);
    await ctx.heartbeat({ message: 'importing', current: index + 1, total: chunks.length, unit: 'chunks' });
    ctx.signal.throwIfAborted();
  }
  return chunks.length;
});
```

当 Server 应答该尝试必须停止时，`ctx.signal` 会以 `ActivityStopped` 原因中止。参见
[`ctx.heartbeat()`](https://typescript.durable-workflow.com/api/sdk/worker/ActivityContext/#heartbeat)。

</TabItem>
</Tabs>

## 选择发送节奏 {#heartbeat-cadence-and-receipts}

第一个心跳截止时间从 Server 租出该尝试时开始计算，早于 Worker 收到任务，
也早于活动代码运行。每个被接受的心跳都会把下一个截止时间设为 Server 记录它的时间
加上 `heartbeat_timeout`。发送请求或收到响应都不会开启新的时间窗口，
因此请求延迟、传输重试和 Worker 中的停顿都会消耗这个窗口。如果没有心跳按时到达，
Server 会以 `heartbeat` 类型使该尝试超时，并按活动的重试策略重试它；参见
[心跳超时](./timeouts.md#heartbeat-timeout)。

请选择一个远在超时之内的节奏，并限制两次心跳之间的工作量。在 30 秒超时的情况下，
如果每个工作分块加上请求及其重试都能放进剩余时间，每 10 秒发送一次心跳就可行。
请测量这些延迟并留出余量。没有自动的进度心跳或批处理：每个心跳都由活动自己发送。
Worker 注册心跳和工作流任务心跳都不能让活动保持存活。

活动从心跳的应答中得知取消，因此从不发送心跳的活动会一直运行到返回，
然后 Server 会拒绝其迟到的结果。单个阻塞调用需要一个在它运行期间发送心跳的辅助工具；
请给该调用设置自己的截止时间，并在调用返回时停止辅助工具。Python Worker 可以参考
[辅助线程方案](https://python.durable-workflow.com/guides/activities/#one-long-blocking-call)。

## 进度快照 {#progress-snapshots}

心跳可以在其请求体的顶层携带一个进度快照。Server 会检查它收到的每个字段：

| 字段 | 类型 |
| --- | --- |
| `message` | 字符串 |
| `current` | 有限数值 |
| `total` | 有限数值 |
| `unit` | 字符串 |
| `details` | JSON 对象或数组 |

其他任何值都会以 `422 invalid_heartbeat_progress` 被拒绝。Server 把快照存放在
`ActivityHeartbeatRecorded` 的 `progress` 下，Waterline 和历史导出会显示
该活动及其尝试的最新快照。

Go SDK 的 `worker.ActivityProgress` 和 TypeScript SDK 的心跳选项会设置全部五个字段。
PHP、Python 和 Rust SDK 会把你传给 `heartbeat()` 的内容作为 `details` 发送。
请让快照保持小巧并面向人阅读，例如 `2 of 5 chunks`；心跳不是日志流。

## 从上一次心跳恢复 {#acknowledged-checkpoint}

重试的尝试可以从上一次尝试停止的地方继续。当 Worker 声明了
`activity_heartbeat_resume` 能力时，Server 会在每次重试尝试的领取结果中包含
`last_heartbeat_details` 和 `last_heartbeat_at`：即同一活动的任何更早尝试
所记录的最新心跳的 `details`。

| SDK | 在重试时读取上一次心跳 |
| --- | --- |
| Go | `worker.LastActivityHeartbeat(ctx)`，没有已记录的心跳时返回 nil；在认领无法携带心跳的情况下（例如在本地活动中）返回 `worker.ErrActivityHeartbeatResumeUnavailable` |
| PHP | `$context->lastHeartbeatCheckpoint()`，没有已记录的心跳时返回 `null` |
| Python | `ctx.last_heartbeat_checkpoint()`，没有已记录的心跳时返回 `None` |
| Rust | `ctx.last_heartbeat_checkpoint()`，没有已记录的心跳时返回 `Ok(None)` |
| TypeScript | `ctx.lastHeartbeatCheckpoint()`，没有已记录的心跳时返回 `null`；在认领无法携带心跳的情况下（例如在本地活动中）抛出 `ActivityHeartbeatResumeUnavailable` |

Worker 从未收到应答的心跳可能已被记录，也可能没有，因此请依据领取结果中的内容恢复，
而不是依据上一次尝试自认为已发送的内容。心跳 details 只记录活动自身的进度：
外部操作有自己的提交点，因此在重复执行之前，请复用稳定的幂等键并检查服务提供方的回执。
如果外部操作要求独占所有权，请让服务提供方拒绝过期的隔离令牌（fencing token）。参见
[活动重试与幂等性](../constraints/execution-guarantees.md#activity-execution-is-at-least-once)。
