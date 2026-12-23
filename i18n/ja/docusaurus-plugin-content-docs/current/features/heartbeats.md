---
sidebar_position: 8
title: ハートビート
description: 長時間実行されるアクティビティの試行が生きていることを報告し、そのリースを更新し、進捗を記録し、キャンセルを知る方法を、Durable Workflow Server のハートビートのルールと、Go、PHP、Python、Rust、TypeScript の SDK で説明します。
tags:
  - activities
  - heartbeats
  - timeouts
keywords:
  - アクティビティのハートビート
  - ハートビートタイムアウト
  - アクティビティの進捗
  - アクティビティのリース
---

import Tabs from '@theme/Tabs';
import TabItem from '@theme/TabItem';

# ハートビート {#heartbeats}

ハートビートは、実行中のアクティビティが、自分の試行がまだ生きていることを Server に伝えるために
行う呼び出しです。ハートビートは試行のリースを更新し、ハートビートタイムアウトをリセットし、任意の
進捗を記録し、試行を停止すべきかどうかを返します。数秒より長く実行されるアクティビティからは
ハートビートを送り、そのアクティビティにハートビートタイムアウトを設定してください。そうすれば、
クラッシュした Worker や停止した Worker に、長い start-to-close タイムアウトの終わりではなく、
すぐに気づけます。そのとき試行を 1 回使ったことになるため、別の Worker に引き継がせたい場合は
[リトライポリシー](../defining-workflows/activities.md#options)を設定してください。

## Server が記録するもの {#what-the-server-records}

アクティビティの Worker は `POST /api/worker/activity-tasks/{task_id}/heartbeat` でハートビートを
送ります。本文には、取得時に得た試行のフェンス（`lease_owner` と `activity_attempt_id`）、
Worker の登録で返された場合は `registration_token`、そして[後述](#progress-snapshots)する任意の
進捗フィールドを指定します。Server はそれ以外のフィールドを `422 unsupported_request_field` で
拒否します。

現在アクティビティを保持している試行からのハートビートについて、Server は一つのトランザクションで
次のことを行います。

- 試行の最後のハートビート時刻を設定します。
- 試行のリースとそのタスクのリースを、アクティビティタスクのタイムアウト（既定は 300 秒、
  `DW_ACTIVITY_TASK_TIMEOUT`）の分だけ更新します。実行がキャンセル要求の後のクリーンアップ中で
  ある間は、各更新は最大 10 秒で、クリーンアップの期限を超えることはありません。
- ハートビートの期限を、ハートビートを記録した時刻にアクティビティの `heartbeat_timeout` を加えた
  時刻に移します。
- 試行、ハートビート時刻、新しいリースの期限、進捗を含む `ActivityHeartbeatRecorded` イベントを
  記録します。
- `can_continue: true`、`cancel_requested: false`、`heartbeat_recorded: true`、
  `lease_expires_at`、`last_heartbeat_at` で応答します。

ハートビートが start-to-close や schedule-to-close の期限を動かすことはないため、ハートビートに
よって試行を長く実行することはできません。受け付けられたハートビートはどれも実行の履歴にイベントを
追加するため、タイトなループではなく、一定の間隔でハートビートを送ってください。

試行を続行できない場合、Server は何も記録せず、`can_continue: false` と `reason` で応答します。
キャンセルによってアクティビティを停止すべき場合、`cancel_requested` は `true` になり、理由は
たとえば `run_cancelled`、`run_terminated`、`activity_cancelled`、`task_cancelled` です。閉じた
実行、閉じた試行や置き換えられた試行、期限切れのリースでは、`run_closed`、`attempt_closed`、
`stale_attempt`、`lease_expired` などの理由になります。もう試行を保持していないリース所有者からの
ハートビートは、`lease_owner_mismatch` や `stale_attempt` などの `409` で拒否されます。遅れて届いた
ハートビートが、期限切れになったリースを取り戻すことはありません。

## ハートビートを送る {#send-heartbeats}

各例では、チャンクのリストをインポートし、各チャンクの後にそれまでの進捗とともにハートビートを
送り、試行を続行できないと Server が答えたら停止します。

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

`worker.RecordActivityHeartbeat` は Server の応答を待ちます。Server が試行をキャンセルすると、
アクティビティのコンテキストが終了し、`context.Cause(ctx)` は `worker.ErrActivityCancelled` に
なります。アクティビティが行う呼び出しにも `ctx` を渡し、それらも停止するようにしてください。
[Go のアクティビティ](https://go.durable-workflow.com/sdk/worker/#RecordActivityHeartbeat)を参照してください。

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

`heartbeat()` は、渡された配列を進捗の `details` として送ります。試行を停止しなければならないと
Server が答えると `ActivityCancelled` をスローするので、そのまま伝播させてください。
[PHP のアクティビティのハートビート](https://php.durable-workflow.com/build/failures-retries/#heartbeat-long-attempts)を参照してください。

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

`heartbeat()` は、渡された辞書を進捗の `details` として送ります。キャンセルの場合は
`ActivityCancelled` を、試行が権限を失った場合は `ActivityWorkerLost` を送出するので、どちらも
そのまま伝播させてください。同期のアクティビティは `ctx.heartbeat_sync()` を使います。
[Python のハートビートリクエスト](https://python.durable-workflow.com/guides/activities/#long-activities)を参照して
ください。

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

`heartbeat()` は、渡された値を進捗の `details` として送り、Server の応答を返します。応答に
`cancel_requested` または `can_continue: false` が含まれる場合、`should_stop()` は true になります。
[Rust のアクティビティのハートビート](https://rust.durable-workflow.com/durable_workflow/guide/activities/index.html#go-on-where-the-last-attempt-stopped)を参照してください。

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

試行を停止しなければならないと Server が答えると、`ctx.signal` は `ActivityStopped` の理由で中断
されます。[`ctx.heartbeat()`](https://typescript.durable-workflow.com/api/sdk/worker/ActivityContext/#heartbeat)を参照してください。

</TabItem>
</Tabs>

## 送信間隔を選ぶ {#heartbeat-cadence-and-receipts}

最初のハートビートの期限は、Server が試行をリースした時点から、つまり Worker がタスクを受け取る
前、アクティビティのコードが実行される前から始まります。受け付けられた各ハートビートは、Server が
それを記録した時刻に `heartbeat_timeout` を加えた時刻を次の期限に設定します。リクエストの送信や
応答の受信で新しい期間が始まるわけではないため、リクエストのレイテンシー、通信のリトライ、Worker
の一時停止はすべて、その期間を消費します。期限までにハートビートが届かなければ、Server は試行を
種類 `heartbeat` でタイムアウトさせ、アクティビティのリトライポリシーに従ってリトライします。
[ハートビートタイムアウト](./timeouts.md#heartbeat-timeout)を参照してください。

タイムアウトに十分な余裕を残して送信間隔を選び、二つのハートビートの間の作業量に上限を設けて
ください。タイムアウトが 30 秒なら、作業の各チャンクにリクエストとそのリトライを加えたものが残り
時間に収まる場合に、10 秒ごとのハートビートが成り立ちます。これらの遅延を測定し、余裕を残して
ください。進捗のハートビートを自動で送る仕組みやバッチ送信はなく、アクティビティが各ハートビートを
自分で送ります。Worker 登録のハートビートとワークフロータスクのハートビートは、アクティビティを
生かし続けません。

アクティビティはキャンセルをハートビートの応答から知るため、一度もハートビートを送らない
アクティビティは戻るまで実行を続け、その後 Server はその遅れた結果を拒否します。単一のブロッキング
呼び出しには、その実行中にハートビートを送る補助処理が必要です。呼び出しには独自の期限を設け、
呼び出しが戻ったら補助処理を停止してください。Python の Worker は
[補助スレッドの手順](https://python.durable-workflow.com/guides/activities/#one-long-blocking-call)に従えます。

## 進捗スナップショット {#progress-snapshots}

ハートビートは、本文の最上位に進捗スナップショットを含めることができます。Server は受け取った各
フィールドを確認します。

| フィールド | 型 |
| --- | --- |
| `message` | 文字列 |
| `current` | 有限の数値 |
| `total` | 有限の数値 |
| `unit` | 文字列 |
| `details` | JSON オブジェクトまたは配列 |

それ以外の値は `422 invalid_heartbeat_progress` で拒否されます。Server はスナップショットを
`ActivityHeartbeatRecorded` の `progress` に保存し、Waterline と履歴のエクスポートは、アクティビティと
その試行について最新のスナップショットを表示します。

Go SDK の `worker.ActivityProgress` と TypeScript SDK のハートビートオプションは、五つのフィールドを
すべて設定します。PHP、Python、Rust の SDK は、`heartbeat()` に渡したものを `details` として送り
ます。スナップショットは `2 of 5 chunks` のように小さく、人が読むためのものにしてください。
ハートビートはログのストリームではありません。

## 最後のハートビートから再開する {#acknowledged-checkpoint}

リトライされた試行は、前の試行が止まったところから続行できます。Worker が
`activity_heartbeat_resume` ケイパビリティを宣言すると、Server はすべてのリトライ試行の取得結果に
`last_heartbeat_details` と `last_heartbeat_at` を含めます。これは、同じアクティビティのそれより前の
いずれかの試行が記録した、最新のハートビートの `details` です。

| SDK | リトライ時に最後のハートビートを読み取る |
| --- | --- |
| Go | `worker.LastActivityHeartbeat(ctx)`。記録されたハートビートがなければ nil を返し、ローカルアクティビティなど、取得結果にハートビートを含められない場合は `worker.ErrActivityHeartbeatResumeUnavailable` を返します |
| PHP | `$context->lastHeartbeatCheckpoint()`。記録されたハートビートがなければ `null` を返します |
| Python | `ctx.last_heartbeat_checkpoint()`。記録されたハートビートがなければ `None` を返します |
| Rust | `ctx.last_heartbeat_checkpoint()`。記録されたハートビートがなければ `Ok(None)` を返します |
| TypeScript | `ctx.lastHeartbeatCheckpoint()`。記録されたハートビートがなければ `null` を返し、ローカルアクティビティなど、取得結果にハートビートを含められない場合は `ActivityHeartbeatResumeUnavailable` をスローします |

Worker が応答を受け取らなかったハートビートは、記録された可能性もそうでない可能性もあるため、前の
試行が送ったと考えていた内容ではなく、取得結果が示す内容から再開してください。ハートビートの
details が記録するのはアクティビティ自身の進捗だけです。外部の操作には独自のコミットポイントが
あるため、それを繰り返す前に安定した冪等キーを再利用し、プロバイダーの処理結果を確認してください。
外部の操作に排他的な所有権が必要な場合は、古いフェンシングトークンをプロバイダーに拒否させて
ください。[アクティビティのリトライと冪等性](../constraints/execution-guarantees.md#activity-execution-is-at-least-once)を
参照してください。
