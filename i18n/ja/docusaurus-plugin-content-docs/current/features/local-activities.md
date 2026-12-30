---
sidebar_position: 23
title: ローカルアクティビティ
description: 短いアクティビティを、ワークフロータスクの間にワークフロー Worker の中で実行し、その試行、リトライ、結果を Durable Workflow Server が通常のアクティビティ履歴として記録する方法を、Go、PHP、Python、Rust、TypeScript の SDK で説明します。
tags:
  - activities
  - workers
  - execution
keywords:
  - ローカルアクティビティ
  - localActivity
  - record_local_activity
  - 同一プロセスのアクティビティ
  - ワークフロータスクのリース
---

import Tabs from '@theme/Tabs';
import TabItem from '@theme/TabItem';
import SdkSupport from '@site/src/components/SdkSupport';

# ローカルアクティビティ {#local-activities}

ローカルアクティビティは、アクティビティのタスクキューを経由せず、ワークフロータスクを保持して
いる間のワークフロー Worker の中で実行されます。Worker は試行を自ら実行し、タスクの完了と一緒に
それを報告します。Server はそれを通常のアクティビティ履歴として記録するため、リプレイ、履歴の
エクスポート、Waterline からは、ローカルの印が付いた、他と同じアクティビティとして見えます。

ローカルアクティビティは、キャッシュの読み取り、簡単な検証、高速な内部サービスの呼び出しなど、
ワークフロー Worker が自分で行える短く冪等な作業に使います。遅い I/O、CPU 負荷の高い作業、専用の
Worker やキューが必要な作業、ワークフロー Worker が失われても実行を続けるべきものには、通常の
[アクティビティ](../defining-workflows/activities.md)を使います。

## Server が記録するもの {#what-the-server-records}

ローカルアクティビティは、ワークフロータスクの完了に含まれる `record_local_activity` コマンドとして
Server に届きます。このコマンドには、アクティビティの型、その引数、リトライとタイムアウトの設定、
Worker が実行したすべての試行とその結果およびハートビート、最終的な結果または失敗が含まれます。
Server は次のことを行います。

- コマンドに試行を列挙することを要求します。
- タスクを保持している Worker が `local_activities` ケイパビリティを登録し、ケイパビリティ
  マニフェストでサポート済みと示していることを要求し、そうでなければ
  `409 worker_capability_not_supported` で拒否します。
- キューに入るアクティビティでしか意味を持たないオプション、つまりタスクキュー、Worker セッション、
  schedule-to-start タイムアウトを拒否します。
- 完了の残りの部分と同じトランザクションでアクティビティを記録します。記録されるのは
  `ActivityScheduled`、`ActivityStarted`、報告されたハートビートごとに一つの
  `ActivityHeartbeatRecorded`、試行と試行の間の `ActivityRetryScheduled`、そして終端イベント一つ
  （`ActivityCompleted`、`ActivityFailed`、`ActivityTimedOut`、`ActivityCancelled` のいずれか）です。
  各イベントは `execution_mode: local` と `local_activity: true` を持ち、アクティビティ実行の
  オプションには `execution_mode: local` が記録されます。
- アクティビティタスクを作成しないため、アクティビティ Worker がそれをポーリングすることは
  ありません。

Server は各コマンドに上限を設けます。試行は最大 100 回、ハートビートは試行ごとおよびコマンドごとに
最大 1,000 回、試行またはハートビートの時間は最大 7 日、リトライのバックオフは最大 86,400 秒、
失敗の詳細は最大 64 KiB です。コマンドがこの上限を破る完了は拒否され、そこからは何も記録されません。

Worker は、Server が
`prepared_local_activities` として通知する準備済みパスも使えます。このパスでは、Server がコール
バックの実行前に各試行を受け付け、そのハートビートと結果を発生した時点で記録します。SDK が対応して
いる場合、キャンセルスコープや並列グループの中のローカルアクティビティはこのパスを通ります。

運用メトリクスは、ローカルアクティビティをキュー経由のアクティビティとは別に、
`activities.local`、`activities.local_open`、`activities.local_attempts` で数えます。Server は
この契約を `GET /api/cluster/info` の
`worker_protocol.server_capabilities.local_activities` で公開しています。

## ローカルアクティビティを呼び出す {#call-a-local-activity}

各例は、1 回あたり最大 10 秒の試行を 3 回まで許すローカルアクティビティで住所を検証します。
アクティビティは、ワークフローと同じ Worker に登録しておく必要があります。

<Tabs groupId="sdk-language">
<TabItem value="go" label="Go" default>

```go
package addresses

import (
	"time"

	dw "go.durable-workflow.com/sdk"
	"go.durable-workflow.com/sdk/worker"
	"go.durable-workflow.com/sdk/workflow"
)

type Address struct {
	Street string
	City   string
}

var Validate = dw.Activity[Address, bool]("addresses.validate")

func checkAddress(ctx workflow.Context, address Address) (bool, error) {
	return workflow.CallLocalActivityWithOptions(ctx, Validate, address, workflow.LocalActivityOptions{
		StartToCloseTimeout: 10 * time.Second,
		RetryPolicy:         &workflow.ActivityRetryPolicy{MaxAttempts: 3},
	})
}

func newWorker(registry *worker.Registry) *worker.Worker {
	return worker.New(registry, worker.Config{TaskQueue: "addresses", LocalActivities: true})
}
```

Worker は `worker.Config.LocalActivities` でオプトインします。ローカル
アクティビティを通知していない Server では、登録が `local_activities_unavailable` で失敗します。
ローカルアクティビティは、キャンセルスコープや `workflow.Parallel` のブランチの中でも
準備済みパスを通じて実行できます。ペイロードの `Protector` を持つ Worker はローカルアクティビティを
拒否します。Go ドキュメントの[ローカルアクティビティ](https://go.durable-workflow.com/sdk/workflow/#CallLocalActivity)を参照して
ください。

</TabItem>
<TabItem value="php" label="PHP">

```php
<?php

use DurableWorkflow\Attribute\Workflow;
use DurableWorkflow\Worker\WorkflowContext;

final class CheckAddressWorkflow
{
    #[Workflow('addresses.check')]
    public function run(WorkflowContext $context, array $address): bool
    {
        return $context->localActivity('addresses.validate', [$address], [
            'start_to_close_timeout' => 10,
            'retry_policy' => ['max_attempts' => 3],
        ]);
    }
}
```

すべての PHP Worker がローカルアクティビティに対応しており、オプトインは不要です。
`localActivity()` は `retry_policy`、`start_to_close_timeout`、`schedule_to_close_timeout`、
`heartbeat_timeout` を受け付け、それ以外のオプションには `InvalidArgumentException` を投げます。
`activityProcesses: true` と `enablePreparedLocalActivities: true` を指定して構築した
Worker は準備済みパスを使い、このパスでは `cancellation_policy` も指定できます。このオプションの有効と無効は、開いている実行がないときにだけ切り替えてください。

**`enablePreparedLocalActivities` を指定しない場合、開いているキャンセルスコープの中ではローカルアクティビティを実行できません。** 実行はそこで止まったままになります。代わりに通常のアクティビティを使うか、ローカルアクティビティをスコープの後で実行してください。キャンセルされたスコープの中では、クリーンアップを[シールド](./cancel-and-terminate.md#shield)に入れれば使えます。

</TabItem>
<TabItem value="python" label="Python">

```python
from durable_workflow import workflow


@workflow.defn(name="addresses.check")
class CheckAddress:
    def run(self, ctx, address):
        return (yield ctx.local_activity(
            "addresses.validate",
            [address],
            start_to_close_timeout=10,
            retry_policy={"max_attempts": 3},
        ))
```

ワークフローを実行するすべての Python Worker がローカルアクティビティに対応しており、オプトインは
不要です。`ctx.local_activity()` は `retry_policy`、`start_to_close_timeout`、
`schedule_to_close_timeout`、`heartbeat_timeout` を受け取り、準備済みパスでは
`cancellation_policy` も受け取ります。ペイロード保護を必要とするワークフローは、ローカル
アクティビティを呼び出せません。

</TabItem>
<TabItem value="rust" label="Rust">

```rust
use durable_workflow::{ActivityRetryPolicy, LocalActivityOptions, Worker, json};
use std::time::Duration;

pub fn configure(worker: Worker) -> Worker {
    let mut worker = worker.local_activities(true);
    worker.register_workflow("addresses.check", |ctx, input| async move {
        let address = input.get(0).cloned().unwrap_or_default();
        ctx.local_activity_with_options(
            "addresses.validate",
            LocalActivityOptions::new()
                .retry_policy(ActivityRetryPolicy::new(3))
                .start_to_close_timeout(Duration::from_secs(10)),
            json!([address]),
        )
        .await
    });
    worker
}
```

Worker は `Worker::local_activities(true)` でオプトインし、アクティビティは
通常の登録メソッドで登録します。非同期コールバックは Tokio に制御を譲る必要があります。Rust ドキュメントの[ローカルアクティビティ](https://rust.durable-workflow.com/durable_workflow/struct.LocalActivityOptions.html)を参照してください。

</TabItem>
<TabItem value="typescript" label="TypeScript">

```ts title="check-address.ts"
import { defineActivity, defineWorkflow } from '@durable-workflow/sdk/workflow';

interface Address {
  street: string;
  city: string;
}

const validate = defineActivity<[address: Address], boolean>('addresses.validate', {
  startToCloseTimeout: 10,
  retryPolicy: { maxAttempts: 3 },
});

export const checkAddress = defineWorkflow('addresses.check', async (ctx, address: Address) => {
  return await ctx.localActivity(validate, address);
});
```

ワークフローを実行する Worker はローカルアクティビティに対応しており、オプトインは不要です。
ローカルアクティビティはルートスコープの中でのみ、`ctx.all()` などのコンビネーターの外で実行され、
その参照には `taskQueue`、`scheduleToStartTimeout`、`abandon` キャンセルポリシーを設定できません。
TypeScript API リファレンスの[`ctx.localActivity()`](https://typescript.durable-workflow.com/api/sdk/workflow/WorkflowContext/#localactivity)を参照
してください。

</TabItem>
</Tabs>

## リトライ、タイムアウト、ハートビート {#retries-timeouts-and-heartbeats}

Worker は、ワークフロータスクを保持している間に各試行を実行し、試行の実行中はタスクのリースを
更新します。タイムアウトの意味は、キューに入るアクティビティの場合と同じです。

| タイムアウト | 制限する対象 |
| --- | --- |
| `start_to_close_timeout` | 一回の試行。タイムアウトを設定しない場合、五つの SDK はすべて試行に 1 時間を与えます。 |
| `schedule_to_close_timeout` | すべての試行とそのバックオフの合計。 |
| `heartbeat_timeout` | 試行中の二つのハートビートの間隔。 |

通常のアクティビティとは異なり、ローカルアクティビティの試行は、リトライポリシーで増やさない限り 1 回です。リトライのたびにワークフロータスクが待たされるためです。ポリシーで許せる試行は最大 100 回です。試行を使い切った失敗は、キューに入るアクティビティと同じく、SDK の通常のアクティビティ
失敗としてワークフローコードに届きます。[障害と復旧](../failures-and-recovery.md#handling-exceptions)を
参照してください。

インラインパスでは、Worker はワークフロータスクを保持したまま各リトライのバックオフを待つため、
リトライのスケジュール全体が一つのワークフロータスクに収まらなければなりません。ローカル
アクティビティは短く、リトライのスケジュールは小さく保ち、長いスケジュールにはキューに入る
アクティビティを使ってください。

## Worker の喪失とリプレイ {#worker-loss-and-replay}

リプレイは記録済みの終端イベントを読み、その結果または失敗を返します。完了したローカル
アクティビティを再び実行することはありません。

結果が永続的になるのは、Server が完了をコミットした時点です。その前に Worker が失われたり、試行の
実行中にタスクのリースを失ったりすると、Worker は何も報告しません。ワークフロータスクのリースが
期限切れになり、別の Worker がタスクを取得して履歴をリプレイし、ローカルアクティビティを最初の
試行から再び実行します。たとえば呼び出すシステムに冪等キーを渡すなどして、ローカルアクティビティを
繰り返しても安全にしてください。

デプロイなどで止められた Worker は、先にローカルアクティビティを終わらせます。そのための時間は、
通常のアクティビティと[同じ長さ](../deployment.md#sdk-worker-pod-shutdown)です。

準備済みパスでは、失われた Worker が実行中のまま残した試行は、そのリースが切れた時点で中断として
記録され、試行が残っていればリトライされます。

## ローカルアクティビティとキュー経由のアクティビティを選ぶ {#choose-local-or-queued}

| 必要なもの | 使うもの |
| --- | --- |
| ワークフロー Worker が自分で行える、高速で冪等なステップ | ローカルアクティビティ |
| 遅い I/O、CPU 負荷の高い作業、長いリトライスケジュール | キュー経由の[アクティビティ](../defining-workflows/activities.md) |
| 専用の Worker 群、タスクキュー、レート制限 | [タスクキューの受け入れ](../polyglot/task-queue-admission.md)を使うキュー経由のアクティビティ |
| ローカルのリソースを保持する一つの Worker 上での、複数のアクティビティステップ | [Worker セッション](./worker-sessions.md) |
| リトライ、タイムアウト、ハートビートのない記録済みの値 | [副作用](./side-effects.md) |

## SDK ごとのサポート {#support-by-sdk}

<SdkSupport features="local_activities" />

- **Go**：キャンセルスコープと並列グループの中でもローカルアクティビティを
  実行できます。
- **PHP**：`enablePreparedLocalActivities` で準備済みパスを有効にします。
- **TypeScript**：ローカルアクティビティは、ルートスコープの中、コンビネーターの外側で実行されます。

ローカルアクティビティを使う場面については、[どの種類のアクティビティを使うか](../defining-workflows/activities.md#choosing-a-primitive)を
参照してください。
