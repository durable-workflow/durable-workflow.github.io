---
sidebar_position: 24
title: Worker セッション
description: GPU メモリ、ローカルファイル、その他のプロセスローカルな状態のために、セッションリースを保持する一つの Worker で一連のアクティビティを実行する方法と、Durable Workflow Server が強制するリース、受け入れ、保持者喪失のルールを、Go、PHP、Python、Rust、TypeScript の SDK で説明します。
tags:
  - activities
  - workers
  - affinity
  - operations
keywords:
  - Worker セッション
  - アクティビティのアフィニティ
  - GPU Worker
  - ローカルファイルシステムの Worker
  - Worker プロトコルのセッション
---

import Tabs from '@theme/Tabs';
import TabItem from '@theme/TabItem';
import SdkSupport from '@site/src/components/SdkSupport';

# Worker セッション {#worker-sessions}

Worker セッションは、一連のアクティビティを一つの Worker で実行します。GPU メモリに読み込んだ
モデル、ローカルディスクにダウンロードしたファイル、デバイスへの開いた接続など、単一のプロセスが
保持するものを複数のアクティビティステップで共有する場合に使います。Server はセッションを一度に
一つの Worker に渡し、そのリースが有効な間は、セッションのアクティビティをその Worker にだけ
提供します。

セッションはプロセスのメモリを永続化するものではありません。セッションを保持する Worker が失われる
と、別の Worker がセッションを引き継ぐことができ、その Worker は失われた Worker が保持していたものを
再構築しなければなりません。

## Server が記録し強制するもの {#what-the-server-records-and-enforces}

ワークフローは、セッション内で実行しなければならない各アクティビティにセッションを指定します。
`schedule_activity` コマンドは `worker_session` オブジェクトを持ち、Server はそれをアクティビティの
オプションとともに記録します。

| フィールド | 既定値 | 制限 |
| --- | --- | --- |
| `session_id` | 必須 | 空でないこと。名前空間内で一意。 |
| `queue` | アクティビティのタスクキュー | 両方が設定されている場合、アクティビティのキューと一致しなければなりません。 |
| `requirements` | なし | `gpu:nvidia-l4` や `fs:documents` などのケイパビリティ文字列。 |
| `lease_seconds` | 120 | 最大 86,400。 |
| `ttl_seconds` | 1,800 | 最大 2,592,000（30 日）。 |
| `max_concurrent_activities` | 1 | 最大 1,000。 |
| `create_if_missing` | `true` | |
| `allow_reacquire_after_failure` | `true` | |

Server は、セッションのアクティビティを次の条件を満たす Worker にだけ提供します。

- Worker プロトコル `1.8` 以降を使っている。
- `worker_sessions` ケイパビリティを登録し、ケイパビリティマニフェストでサポート済みと示している。
- セッションのタスクキューをポーリングしている。
- セッションのすべての要件を、登録の `capabilities` に列挙している。
- セッションを保持している、またはセッションを作成するか引き継ぐことができる。

キューのルーティングが先に行われるため、セッションがアクティビティを別のキューに移すことは
ありません。また、各 Worker の登録は、同時に保持するセッションの数を
`max_concurrent_worker_sessions` で制限します。

### セッションを保持する {#holding-a-session}

セッションリースを保持する Worker は、一度に最大一つです。Server は、次のいずれかに当てはまる
場合に Worker にリースを渡します。

- その ID のセッションが存在せず、`create_if_missing` が true である。最初に受け入れられた
  アクティビティがセッションを作成します。
- Worker がすでにセッションを保持している。
- セッションのリースが期限切れになったか保持者が失われ、かつ `allow_reacquire_after_failure` が
  true である。

Worker は、ポーリングの前に `POST /api/worker/sessions` で自らセッションを作成することもできます。
Server は、登録していない Worker からのこのリクエストを `worker_not_registered` で、セッションの
キューが Worker のキューと異なる場合は `session_queue_mismatch` で拒否します。

セッションリースは、アクティビティ自体のリースに代わるものではありません。各試行は引き続き独自の
試行 ID、リース、ハートビート、タイムアウト、結果を持ち、置き換えられた試行からの遅れた結果は、
他のアクティビティと同じく拒否されます。

### ライフサイクル {#lifecycle}

| イベント | 効果 |
| --- | --- |
| セッション内のアクティビティがハートビートを送る | セッションリースと試行のリースを更新します。 |
| `POST /api/worker/sessions/{sessionId}/heartbeat` | アクティビティなしでセッションリースを更新します。 |
| `DELETE /api/worker/sessions/{sessionId}` | セッションを閉じます。 |
| リースが期限内に更新されない | セッションは `expired` になります。 |
| 保持者の登録が古くなるか消える | セッションは `orphaned` になります。 |
| 絶対的な TTL が過ぎる | セッションは `ttl_expired` で終了します。 |

セッションを閉じることと TTL に達することは、そのセッション ID を永久に終わらせます。その後の
セッション内のアクティビティは開始されず、schedule-to-start または schedule-to-close タイムアウトで
終了します。セッションのアクティビティにはそのどちらかのタイムアウトを設定し、新しい作業には新しい
セッション ID を使ってください。期限切れまたは孤立したセッションは、`allow_reacquire_after_failure`
が true であれば引き継ぐことができます。新しい保持者はセッションの元の TTL を受け継ぎ、リースを
更新しても TTL が延びることはありません。

Server はセッションを読み取るときにリースと TTL を確認するため、ステータスが変わるのは期限を
過ぎた後の次の読み取り時であり、期限ちょうどではありません。

Server が Worker にセッションを渡せない場合は、次のいずれかの理由で応答します。

| 理由 | 意味 |
| --- | --- |
| `worker_sessions_unavailable` | Worker が `1.8` より古いプロトコルを使っています。 |
| `session_requirements_not_met` | Worker のケイパビリティがセッションの要件を満たしていません。 |
| `session_owned_by_another_worker` | 別の Worker が有効なリースを保持しています。 |
| `session_missing` | セッションが存在せず、`create_if_missing` が false です。 |
| `session_closed` | セッションは閉じられており、再び開くことはできません。 |
| `session_reacquire_disallowed` | 保持者が失われ、`allow_reacquire_after_failure` が false です。 |
| `session_activity_limit_exceeded` | セッションがすでに `max_concurrent_activities` 件の試行を実行しています。 |
| `worker_session_limit_exceeded` | Worker がすでに `max_concurrent_worker_sessions` 個のセッションを保持しています。 |
| `session_not_found`、`session_not_active`、`session_owner_mismatch` | ハートビートが、存在しないセッション、アクティブでないセッション、または別の Worker が保持するセッションを指定しています。 |

### キャンセルとシャットダウン {#cancellation-and-shutdown}

ワークフローのキャンセルは、他のアクティビティと同じく、ハートビートのレスポンスを通じてセッション
内のアクティビティに届きます。セッションを保持していても、アクティビティがキャンセルを無視できる
ことはありません。Worker は停止する前に、保持しているセッションを閉じるべきです。まだ実行中の
アクティビティは、それぞれの試行のリースのもとで、完了、失敗、キャンセル、または期限切れになります。

## セッション内でアクティビティを実行する {#run-activities-in-a-session}

各例は、ドキュメントをダウンロードし、同じ Worker で変換します。ワークフローはランごとに一つの
セッションを使うため、新しいランが以前のランで閉じたセッション ID を再利用することはありません。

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

Native 3.62.0 以降が必要です。アクティビティ Worker とワークフロー Worker の
両方に `WorkerSessions` を設定します。アクティビティは `worker.CloseWorkerSession(ctx)` で自分の
セッションを閉じることができ、セッションを失った実行中のアクティビティは、
`worker.ErrWorkerSessionLost` に一致する原因で停止します。Go ドキュメントの
[Worker セッション](https://go.durable-workflow.com/sdk/worker/#CloseWorkerSession)を参照してください。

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

すべての PHP Worker が Worker セッションに対応しています。ワークフローは、セッションの `toWire()`
配列をアクティビティの `worker_session` オプションとして渡します。
`Worker::workerSession($options)` は、明示的なライフサイクル呼び出しのための `create()`、
`renew()`、`close($reason)` を持つハンドルを返します。

PHP SDK 3.63.0 から、PHP Worker は満たせる要件を `sessionCapabilities` で列挙します。たとえば
`new Worker($client, 'documents', sessionCapabilities: ['gpu:nvidia-l4'])` です。これにより、
`requirements` がすべてその一覧に含まれるセッションを保持できます。
`maxConcurrentWorkerSessions` は同時に保持するセッション数の上限で、既定値は 10 です。
それより前の PHP Worker は要件のケイパビリティを登録しないため、`requirements` のないセッション
だけを保持します。Laravel と Symfony のブリッジは `worker.session_capabilities` と
`worker.max_concurrent_worker_sessions` を読み取ります。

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

すべての Python Worker が Worker セッションに対応しています。`capabilities` には Worker が満たす
要件を列挙し、`max_concurrent_worker_sessions` は保持するセッションの数を制限します（既定値は
10）。`worker.worker_session(options)` は `create()`、`renew()`、`close(reason)` を持つハンドルを
返します。保持者の喪失後にローカルリソースを再構築するレシピについては、Python SDK ドキュメントの
[Worker セッション](https://python.durable-workflow.com/guides/activities/#keep-activities-on-one-worker)を参照してください。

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

Worker は `Worker::worker_sessions(true)` でオプトインし、満たす要件を
`capabilities(...)` で列挙します。アクティビティの中では、`ctx.worker_session()` がセッションの
ハンドルを返します。ローカルアクティビティはセッションのルーティングを使えません。Rust ドキュメントの
[Worker セッション](https://rust.durable-workflow.com/durable_workflow/struct.WorkerSessionOptions.html)を参照してください。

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

Worker は `workerSessions` でオプトインします。`capabilities` には Worker が
満たす要件を列挙し、`maxConcurrentSessions` は保持するセッションの数を制限します（既定値は 10）。
ワークフローだけを実行する Worker には `workerSessions: true` が必要です。アクティビティの中では、
`ctx.closeWorkerSession(reason)` がセッションを閉じます。ローカルアクティビティはセッションの
ルーティングを使えません。TypeScript API リファレンスの
[`WorkerSessionOptions`](https://typescript.durable-workflow.com/api/sdk/workflow/WorkerSessionOptions/)を参照してください。

</TabItem>
</Tabs>

## 保持者の喪失後に状態を再構築する {#rebuild-state-after-holder-loss}

一連の処理の途中で保持者が消えた場合、実行中だったアクティビティの動作はほかのアクティビティと
同じです。リースが期限切れになり、Server は
[リトライポリシー](../defining-workflows/activities.md#options)が許す場合は次の試行をスケジュールし、
許さない場合はアクティビティを失敗させます。遅れた結果は拒否されます。
すでにコミットされた結果は、アクティビティを再実行せずにリプレイされます。その後、新しい保持者が
セッションを引き継ぎ、残りのアクティビティを実行します。

セッションのアクティビティは、ローカルリソースが存在しない場合に、ジョブ ID や URL などの永続的な
入力からそれを再構築できるように書いてください。中断された試行が開始した可能性のある外部への作用には、
冪等キーを使ってください。

## セッションを調べる {#inspect-sessions}

`GET /api/worker-sessions` は、名前空間のセッションを、そのステータス（`active`、`closed`、
`expired`、`failed`、`orphaned`）、保持者、キュー、要件、リースと TTL の期限、失敗理由とともに
一覧表示し、`GET /api/worker-sessions/{sessionId}` は一つのセッションを説明します。Server は
セッションの契約を `GET /api/cluster/info` の
`worker_protocol.server_capabilities.worker_sessions` で通知し、
[`worker-sessions-runtime.schema.json`](/platform-protocol-specs/worker-sessions-runtime.schema.json)
として公開しています。

## SDK ごとのサポート {#support-by-sdk}

<SdkSupport features="worker_sessions" />

`requirements` を持つセッションを保持するには、PHP Worker に SDK 3.63.0 以降が必要です。

## Worker セッションを選ぶ {#choose-a-worker-session}

ステップが互いに独立している場合は通常のアクティビティを、操作全体が一つのアトミックな副作用である
場合は一つの大きなアクティビティを選んでください。セッションは、複数のアクティビティステップが
Worker ローカルのリソースを共有しなければならず、Worker が失われた後にワークフローがそれを再構築
できる場合にだけ使います。ほかの種類については、
[どの種類のアクティビティを使うか](../defining-workflows/activities.md#choosing-a-primitive)を参照してください。
