---
sidebar_position: 25
title: 粘性执行
description: 让 Worker 在两个工作流任务之间把运行的历史保存在一个有界缓存中，并介绍 Durable Workflow Server 记录的建议性亲和性、重放模式和历史后缀，附有 Go、PHP、Python、Rust 和 TypeScript SDK 示例。
tags:
  - sticky-execution
  - replay
  - operations
keywords:
  - 粘性执行
  - 粘性重放缓存
  - 冷重放回退
  - worker_id 路由
  - 粘性缓存诊断
---

import Tabs from '@theme/Tabs';
import TabItem from '@theme/TabItem';

# 粘性执行 {#sticky-execution}

粘性执行让 Worker 在完成一个工作流任务后，把运行的历史保存在一个有界的进程本地缓存中。
当同一个 Worker 领取该运行的下一个任务时，Server 只发送此后记录的事件，
Worker 从其缓存重放，而不必再次下载整个历史。

粘性执行节省的是传输和解码工作。它对正确性没有任何改变：进度只通过持久历史提交，
而从完整历史进行的重放（称为冷重放）始终有效。工作流代码在缓存为空时必须给出相同的结果。

## Server 记录什么 {#what-the-server-records}

完成一个工作流任务的 Worker 可以在其完成中通过一个 `sticky_cache` 对象认领该运行。
该认领会指明 Worker、工作流、运行和 Worker 的构建、Worker 期望的 TTL、缓存所含的最后一个历史事件，
以及 Worker 的缓存指标。Server 会：

- 要求 Worker 协议 `1.18` 或更新版本，否则以
  `409 portable_worker_affinity_protocol_floor_unavailable` 拒绝该完成；
- 要求该 Worker 注册了 `sticky_execution` 能力，并在其能力清单中把它标记为受支持，
  否则以 `409 worker_capability_not_supported` 拒绝；
- 要求该认领准确指明持有该任务的 Worker、该任务的工作流和运行，以及该 Worker 注册的构建 ID
  （未注册构建 ID 时则为其 SDK 版本），否则以 `409 sticky_cache_identity_mismatch` 拒绝；
- 如果未注册 `sticky_history_suffix` 的 Worker 在认领中上报了缓存边界，则以
  `422 sticky_history_suffix_not_supported` 拒绝该认领；
- 把该 Worker 记录为该运行的 `sticky_worker_id`，有效期至 `sticky_until`，即完成时间加上所认领的 TTL。
  被该完成关闭或以 continue-as-new 继续的运行不保留任何亲和性；
- 把 Worker 上报的缓存指标与其注册一起保存。

### 路由标识 {#routing-identity}

粘性亲和性是建议性的。它不会为其所有者保留一个就绪任务，不会给所有者优先权，也不会延迟其他 Worker。
就绪的工作流任务照常按优先级、可用性和公平性进行匹配，通常的兼容性、工作流类型、队列、容量和租约检查也仍然适用。
任何符合条件的 Worker 都可以领取下一个任务，包括在所有者的亲和性有效期间，以及所有者没有空闲工作流槽位时。
调高 TTL 并不会产生更长的预留。

当某个 Worker 领取一个工作流任务时，Server 会在该任务的 `sticky_replay_mode` 中记录它应当预期的重放：

| 重放模式 | 何时 |
| --- | --- |
| `sticky_hit_expected` | 该运行的粘性所有者在 `sticky_until` 之前领取了该任务。 |
| `forced_cold_replay` | 该运行有所有者，但另一个 Worker 领取了该任务，或者亲和性已过期。 |
| `cold_replay` | 该运行没有粘性所有者。 |

`forced_cold_replay` 并不是失败。它表示该优化没有作用于这个任务，这在部署、扩缩容和 Worker 重启期间都是正常的。

### 历史后缀 {#history-suffixes}

同时注册了 `sticky_execution` 和 `sticky_history_suffix` 的 Worker，会在每次完成时上报其缓存所含的最后一个历史事件。
当该 Worker 以 `sticky_hit_expected` 领取该运行的下一个任务时，Server 只发送该边界之后的事件，
并在任务中附上 `history_after_sequence` 和 `history_last_sequence`。在其他任何领取中，
Server 都从头发送完整历史。如果 Worker 的缓存没有恰好在后缀开始处结束，它会丢弃该条目并读取完整历史。

## 开启缓存 {#turn-on-the-cache}

<Tabs groupId="sdk-language">
<TabItem value="go" label="Go" default>

```go
package orders

import "go.durable-workflow.com/sdk/worker"

func newWorker(registry *worker.Registry) *worker.Worker {
	return worker.New(registry, worker.Config{
		TaskQueue:       "orders",
		StickyExecution: true,
		StickyCacheSize: 200,
	})
}
```

Go SDK 1.13.0 及更高版本，需要 Server 声明 `sticky_execution` 和
`sticky_history_suffix`；在其他 Server 上，Worker 会记录这一情况并在没有缓存的情况下运行。
`StickyCacheSize` 按运行数限制缓存（默认为 100，最近最少使用的先被淘汰），缓存最多保存 16 MiB
的历史，条目在 300 秒后过期。参见 Go SDK 指南中的[粘性执行](../polyglot/go.md#sticky-execution)。

</TabItem>
<TabItem value="php" label="PHP">

```php
<?php

use DurableWorkflow\Client;
use DurableWorkflow\Worker;

function ordersWorker(Client $client): Worker
{
    return new Worker(
        $client,
        'orders',
        stickyCacheCapacity: 200,
        stickyCacheTtlSeconds: 300,
    );
}
```

每个 PHP Worker 都保留一个粘性缓存，并注册 `sticky_execution` 和
`sticky_history_suffix`。默认情况下，缓存保存 100 个运行，有效期 300 秒；这两个值都必须为正数。
`Worker::stickyCacheMetrics()` 返回其 `hit`、`miss`、`eviction` 和
`forced_cold_replay` 计数。

</TabItem>
<TabItem value="python" label="Python">

```python
from durable_workflow import Worker


def orders_worker(client, workflows, activities):
    return Worker(
        client,
        task_queue="orders",
        workflows=workflows,
        activities=activities,
        sticky_cache_capacity=200,
        sticky_cache_max_bytes=16 * 1024 * 1024,
        sticky_cache_ttl_seconds=300,
    )
```

缓存默认关闭；`sticky_cache_capacity` 大于零即可开启。它存储编码后的历史，
受运行数、总字节数和 TTL 的限制，因此请为解码和重放预留额外内存。参见
[Python 粘性执行指南](https://python.durable-workflow.com/guides/sticky-execution/)。

</TabItem>
<TabItem value="rust" label="Rust">

```rust
use durable_workflow::{Result, StickyCacheOptions, Worker};
use std::time::Duration;

pub fn configure(worker: Worker) -> Result<Worker> {
    worker.sticky_cache(
        StickyCacheOptions::new(200)
            .max_history_bytes(16 * 1024 * 1024)
            .ttl(Duration::from_secs(300)),
    )
}
```

Rust SDK 3.4.0 及更高版本。缓存默认关闭。它保存的是编码后的历史，而不是活的工作流实例，
每次重放都会解码一个全新的快照。`Worker::sticky_cache_metrics()` 返回其计数。参见 Rust SDK 指南中的
[有界粘性执行](../polyglot/rust.md#bounded-sticky-execution)。

</TabItem>
<TabItem value="typescript" label="TypeScript">

```ts title="sticky-worker.ts"
import { type ActivityImplementation, Worker } from '@durable-workflow/sdk/worker';
import type { WorkflowDefinition } from '@durable-workflow/sdk/workflow';

export function ordersWorker(
  workflows: WorkflowDefinition<readonly never[], unknown>[],
  activities: ActivityImplementation<readonly never[], unknown>[],
): Worker {
  return new Worker({
    endpoint: 'http://localhost:8080',
    token: process.env.DW_WORKER_TOKEN,
    taskQueue: 'orders',
    workflows,
    activities,
    stickyCacheSize: 200,
    stickyCacheTtlSeconds: 300,
  });
}
```

TypeScript SDK 0.4.0 及更高版本。粘性执行默认开启，保留 100 个运行，TTL 为 300 秒；
`stickyCacheSize: 0` 会将其关闭。Worker 把正在运行的工作流本身保留在内存中，
因此预热的任务只需新事件即可让它继续执行。Worker 为这些运行保留的历史以每个 Worker 约 16 MiB 为上限。
参见 TypeScript SDK 指南中的[运行 Worker](../polyglot/typescript.md#worker)。

</TabItem>
</Tabs>

缓存条目以工作流 ID、运行 ID 和构建 ID 为键。当条目缺失、被淘汰、已过期或与任务不匹配时，
Worker 会重放完整历史。

## 部署、排空和发布 {#deployments-drain-and-rollout}

替换的 Worker 不会继承缓存，因此在新 Worker 预热自己的缓存之前，一次发布会使
`forced_cold_replay` 上升。请为每个 Worker 进程分配唯一的 Worker ID，以便诊断能够区分旧的缓存所有者和新进程。
正在排空的 Worker 停止领取新任务，其他 Worker 会冷重放它的运行，而不必等待其亲和性过期。

构建兼容性和工作流定义路由仍然决定某个 Worker 是否可以运行一个工作流任务。
粘性执行绝不会把运行路由到无法重放它的代码；参见
[Worker 兼容性与路由](../polyglot/worker-compatibility-routing.md)。

## 指标和诊断 {#metrics-and-diagnostics}

运维指标在 `sticky_execution` 下报告命名空间的粘性执行情况：

| 指标 | 含义 |
| --- | --- |
| `active_sticky_runs` | 亲和性尚未过期的打开运行。 |
| `ready_sticky_tasks` | 这些运行的就绪工作流任务。它们不会为其所有者保留。 |
| `leased_sticky_tasks` | 以已记录的亲和性领取的已租出工作流任务。 |
| `hit_expected_last_minute` | 最近一分钟内标记为 `sticky_hit_expected` 的领取。 |
| `forced_cold_replay_last_minute`, `miss_last_minute` | 最近一分钟内标记为 `forced_cold_replay` 的领取。 |
| `cold_replay_last_minute` | 最近一分钟内标记为 `cold_replay` 的领取。 |
| `hit_rate_last_minute`, `miss_rate_last_minute` | 预期命中和强制冷重放各自在两者总和中所占的比例。 |
| `capacity_pressure_tasks` | 与 `ready_sticky_tasks` 相同的计数。 |

命中率低可能源于其他 Worker 领取了任务、TTL 过期、Worker 被替换或缓存淘汰。
在修改 TTL 或缓存大小之前，请先比较领取任务的 Worker ID 和 Worker 上报的缓存指标。
强制冷重放率高意味着缓存没有节省工作，而不是出了什么问题。

## 重放安全的代码 {#replay-safe-code}

工作流代码在缓存预热时和冷重放时的行为必须相同。请只依据持久历史做出决策：输入、活动结果、定时器、
信号、更新、副作用和版本标记。不要依赖可变的全局变量、本地文件、打开的套接字、对象标识、随机值或系统时钟。
预热的缓存可能会在某一个任务中意外地保留这类状态，然后在下一个任务中丢失它。参见
[工作流约束](../constraints/workflow-constraints.md)和[副作用](./side-effects.md)。

## 各 SDK 的支持情况 {#support-by-sdk}

| SDK | 粘性执行 |
| --- | --- |
| Go | 1.13.0 及更高版本，需设置 `worker.Config.StickyExecution`。 |
| PHP | 每个 Worker，大小和 TTL 可配置。 |
| Python | 需 `sticky_cache_capacity` 大于零。 |
| Rust | 3.4.0 及更高版本，需设置 `Worker::sticky_cache(...)`。 |
| TypeScript | 0.4.0 及更高版本，除非 `stickyCacheSize` 为 0。 |

Worker 如何声明该能力，参见[可移植 Worker 亲和性](../polyglot/portable-worker-affinity.md)。
