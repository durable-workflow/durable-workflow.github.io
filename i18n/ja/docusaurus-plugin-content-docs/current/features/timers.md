---
sidebar_position: 4
title: タイマー
description: Durable Workflow Server が記録して発火させる永続タイマーでワークフローを一時停止する方法と、リプレイしても安全なワークフロー時刻の読み取り方を、Go、PHP、Python、Rust、TypeScript の SDK で説明します。
tags:
  - timers
  - deterministic-time
  - waits
keywords:
  - 永続タイマー
  - 決定的な時刻
  - ワークフローのスリープ
---

import Tabs from '@theme/Tabs';
import TabItem from '@theme/TabItem';

# タイマー {#timers}

永続タイマーは、ワークフローを一定時間一時停止します。期限は Server が保持するため、
待機は Worker の再起動、Server の再起動、デプロイを経ても存続し、待機中にタスクを保持する
Worker はありません。遅延、リマインダー、ポーリング間隔、期限にはタイマーを使います。

## Server が記録するもの {#what-the-server-records}

ワークフローコードがタイマーを開始すると、Worker は `delay_seconds` フィールドを持つ
`start_timer` コマンドを返します。Server は次のことを行います。

- `delay_seconds` が負でない整数であることを要求し、そうでなければワークフロータスクの完了
  全体を拒否します。
- タイマーの ID、実行内でのそのシーケンス、遅延、`fire_at` 期限を含む `TimerScheduled`
  イベントを記録します。この期限は、Server がコマンドを記録する時点で自分の時計から
  計算します。
- `fire_at` を過ぎると `TimerFired` を記録し、実行に新しいワークフロータスクを与えるため、
  ワークフローはタイマーの後から再開します。
- 実行がキャンセル、強制終了、タイムアウト、または continue-as-new したときにまだ保留中の
  タイマーについて、`TimerCancelled` を記録します。

遅延がゼロのタイマーは即座に期限を迎えます。期限を迎えたタイマーは発火できる状態になりますが、
次のワークフロータスクがどれだけ早く実行されるかは Worker の空き状況とバックログで決まります。
つまりタイマーが保証するのは、ワークフローが早く再開しないことであり、正確な時刻に再開する
ことではありません。

タイマーは実行の保留中タイマーの上限（既定で 2,000）に数えられます。
[構造上の制限](../constraints/structural-limits.md#pending-activities-children-and-timers)を
参照してください。リプレイ時、Worker は各タイマーを記録済みのイベントと照合します。
実行がすでに開始したタイマーは、コードで遅延を変更しても元の遅延を保ちます。
タイマーを削除するコードは、そのタイマーをすでに記録した実行のリプレイを失敗させるため、
そうした変更は[バージョンマーカー](./versioning.md)の
後ろに置いてください。

## タイマーを開始する {#start-a-timer}

各例は 24 時間待ってから `reminders.send` アクティビティを呼び出します。

<Tabs groupId="sdk-language">
<TabItem value="go" label="Go" default>

```go
package reminders

import (
	"time"

	dw "go.durable-workflow.com/sdk"
	"go.durable-workflow.com/sdk/workflow"
)

type Reminder struct {
	UserID string
}

var SendReminder = dw.Activity[Reminder, string]("reminders.send")

func remindLater(ctx workflow.Context, input Reminder) (string, error) {
	if err := workflow.Sleep(ctx, 24*time.Hour); err != nil {
		return "", err
	}
	return workflow.CallActivity(ctx, SendReminder, input)
}
```

`workflow.Sleep` は、期間を整数秒に切り上げます。そのエラーはすぐに返してください。
SDK はそのエラーを使って、ワークフローをタイマーの位置で中断します。

</TabItem>
<TabItem value="php" label="PHP">

```php
<?php

use DurableWorkflow\Attribute\Workflow;
use DurableWorkflow\Worker\WorkflowContext;

final class RemindLaterWorkflow
{
    #[Workflow('reminders.remind-later')]
    public function run(WorkflowContext $context, string $userId): string
    {
        $context->sleep('24 hours');

        return $context->activity('reminders.send', [$userId]);
    }
}
```

`sleep()` は、`int` または `float` の秒数、`'30 minutes'` のような文字列、または
`DateInterval` を受け取ります。[PHP SDK の期間指定](https://php.durable-workflow.com/build/workflows-activities/#durations)を
参照してください。

</TabItem>
<TabItem value="python" label="Python">

```python
from durable_workflow import workflow


@workflow.defn(name="reminders.remind-later")
class RemindLater:
    def run(self, ctx, user_id):
        yield ctx.sleep(24 * 60 * 60)
        return (yield ctx.schedule_activity("reminders.send", [user_id]))
```

`ctx.sleep(seconds)` は、小数を含む任意の数値を受け取ります。`ctx.start_timer(seconds)` も同じ呼び出しです。

</TabItem>
<TabItem value="rust" label="Rust">

```rust
use durable_workflow::{json, Worker};
use std::time::Duration;

pub fn register(worker: &mut Worker) {
    worker.register_workflow("reminders.remind-later", |ctx, input| async move {
        let user_id = input.get(0).cloned().unwrap_or_default();
        ctx.sleep(Duration::from_secs(24 * 60 * 60)).await?;
        ctx.activity("reminders.send", json!([user_id])).await
    });
}
```

`ctx.start_timer(duration)` は、名前が異なるだけで同じ呼び出しです。

</TabItem>
<TabItem value="typescript" label="TypeScript">

```ts title="remind-later.ts"
import { defineActivity, defineWorkflow } from '@durable-workflow/sdk/workflow';

const sendReminder = defineActivity<[userId: string], string>('reminders.send');

export const remindLater = defineWorkflow('reminders.remind-later', async (ctx, userId: string) => {
  await ctx.sleep(24 * 60 * 60);
  return await ctx.activity(sendReminder, userId);
});
```

`ctx.sleep(seconds)` は、小数を含む任意の数値を受け取ります。

</TabItem>
</Tabs>

## 遅延の分解能 {#delay-resolution}

Server は遅延を整数秒で保存します。各 SDK は、コマンドを送信する前に自分の期間型を
変換します。

| SDK | 受け付ける遅延 | 変換 |
| --- | --- | --- |
| Go | `time.Duration` | 次の整数秒に切り上げます。0 未満は 0 として扱います。 |
| PHP | `int`、`float`、期間文字列、`DateInterval` | 次の整数秒に切り上げられるため、`0.1` は `1` になります。 |
| Python | `int`、`float` | 次の整数秒に切り上げます。0 未満は 0 として扱います。 |
| Rust | `std::time::Duration` | 次の整数秒に切り上げられます。 |
| TypeScript | `number` | 次の整数秒に切り上げます。0 未満は 0 として扱います。 |

同じ長さの期間は同一の履歴を記録するため、PHP では `'30 minutes'` と `1800` は同じタイマー
としてリプレイされます。実時間を待ってはならないテストでは、SDK のテストツールを使えます。
[テスト](../testing.md)を参照してください。

期限付きでシグナルや条件を待つには、タイマーと待機を組み合わせます。
[条件を待つ](./condition-waits.md)を参照してください。
タイマーをアクティビティや子ワークフローと競わせるには、[並行処理](./concurrency.md)を
参照してください。

## ワークフロー時刻を読み取る {#reading-deterministic-time}

ワークフローコードはシステムの時計を読んではいけません。数時間後のリプレイでは別の時刻が
見え、別の分岐を通る可能性があるためです。SDK のリプレイ安全な時計を使ってください。
この時計は、どのリプレイでも同じ値を返します。

| SDK | リプレイ安全な時計 |
| --- | --- |
| Go | `ctx.Now()` はリプレイされたワークフロー時刻を返します。 |
| PHP | `$context->replayNow()` は実行の開始時刻を返し、その後は最後の待機が終わった記録済み時刻を返します。 |
| Python | `ctx.replay_now()` は PHP と同じように進みます。`ctx.now()` は実行の開始時刻のままです。 |
| Rust | `ctx.replay_now()` は PHP と同じように進みます。 |
| TypeScript | `ctx.now()` は PHP と同じように進みます。 |

二つの永続ステップの間で繰り返し読み取ると同じ値が返るため、ワークフロー時刻を期限と
比較するループは終了します。副作用の直後など、Python、Rust の時計が時刻を証明できない
場合は、推測せずにエラーを送出します。
[リプレイ安全なワークフロー時刻](https://rust.durable-workflow.com/durable_workflow/guide/versioning/index.html#the-time-in-a-workflow)を参照して
ください。
このような場合、PHP と TypeScript の時計は直前の値を保ちます。[`ctx.now()`](https://typescript.durable-workflow.com/api/sdk/workflow/WorkflowContext/#now)を参照してください。

ワークフロー時刻をイベントの順序付けに使わないでください。複数のイベントが同じ時刻を持つ
ことがあります。イベントは[ワークフローストリーム](../polyglot/workflow-streams.md)の
オフセットか、ワークフロー内のカウンターで順序付けてください。
