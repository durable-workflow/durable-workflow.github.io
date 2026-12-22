---
sidebar_position: 20
title: スケジュール
description: Durable Workflow Server が保存して発火させる cron または間隔のスケジュールでワークフローの実行を開始する方法を、重複実行ポリシー、ジッター、バックフィル、スケジュールの起点とともに、Go、PHP、Python、Rust、TypeScript の SDK と dw CLI で説明します。
tags:
  - schedules
  - cron
  - workflows
keywords:
  - ワークフローのスケジュール
  - cron ワークフロー
  - スケジュールのバックフィル
---

import Tabs from '@theme/Tabs';
import TabItem from '@theme/TabItem';

# スケジュール {#schedules}

スケジュールは、繰り返しの予定表に従ってワークフローの実行を開始します。スケジュールは名前空間内の
名前付きの永続オブジェクトです。Server がそれを保存し、次にいつ期限が来るかを計算し、各実行を
自ら開始します。スケジュールが発火するために Worker や cron デーモンを動かし続ける必要は
ありませんが、開始された実行が進むには、アクションのタスクキューを Worker がポーリングしている
必要があります。

## Server が記録するもの {#what-the-server-records}

`POST /api/schedules` は、次の内容からスケジュールを作成します。

- **仕様（spec）**: 一つ以上の `cron_expressions`、一つ以上の `intervals`、またはその両方と、
  cron 式のための IANA の `timezone`。どちらも持たない仕様は `422 invalid_schedule_spec` で、
  無効な cron 式は `422 invalid_cron_expression` で拒否されます。
- **アクション**: 開始する `workflow_type`、その `task_queue`、その `input`、そして開始する
  すべての実行に適用する省略可能な `execution_timeout_seconds` と `run_timeout_seconds`
  （1 以上）。
- 省略可能な設定: 最大 128 文字の `schedule_id`（省略すると Server が生成します）、
  `overlap_policy`（既定は `skip`）、0〜3,600 の `jitter_seconds`、`max_runs`、開始される
  すべての実行にコピーされる `memo`、最大 1,000 文字の `note`、`paused`。

名前空間内で同じ ID を持つ二つ目のスケジュールは `409 schedule_already_exists` で拒否され、
不明な ID は `404 schedule_not_found` を返します。`search_attributes` は、ワークフロー開始時と同じく名前空間に登録された検索属性に照らして検証され、
スケジュールが開始するすべての実行にコピーされます。`search_attributes` を含む更新は以降の実行の値を置き換え、
空の値は削除します。スケジュール一覧の `query` でこれらを絞り込めます。3.71.0 より前の Native Server は、
空でない `search_attributes` を `422 schedule_search_attributes_unavailable` で拒否します。

すべてのライフサイクルの変更はスケジュール自身の監査ストリームに記録され、スケジュールが
開始するすべての実行は `ScheduleTriggered` イベントを記録します。[履歴](#history-event-types)を
参照してください。

## スケジュールを作成する {#creating-a-schedule}

各例では `nightly-report` を作成します。これはニューヨーク時間の 02:00 に `reports` キューで
`reports.daily` を開始し、前の実行がまだ開いていればその夜をスキップし、開始を 5 分間に
分散させます。

<Tabs groupId="sdk-language">
<TabItem value="go" label="Go" default>

```go
package reports

import (
	"context"
	"time"

	dw "go.durable-workflow.com/sdk"
	"go.durable-workflow.com/sdk/client"
)

type Report struct {
	Kind string
}

var DailyReport = dw.Workflow[Report, string]("reports.daily")

func createNightlyReport(ctx context.Context, c *client.Client) error {
	action, err := client.ScheduleWorkflow(DailyReport, "reports", Report{Kind: "nightly"})
	if err != nil {
		return err
	}
	_, err = c.CreateSchedule(ctx, client.ScheduleOptions{
		ID: "nightly-report",
		Spec: client.ScheduleSpec{
			CronExpressions: []string{"0 2 * * *"},
			Timezone:        "America/New_York",
		},
		Action:        action,
		OverlapPolicy: client.ScheduleOverlapSkip,
		Jitter:        5 * time.Minute,
	})
	return err
}
```

`c.Schedule(id)` は既存のスケジュールのハンドルを返します。ハンドルには `Describe`、`Update`、
`Pause`、`Resume`、`Trigger`、`Backfill`、`History`、`Delete` があります。

</TabItem>
<TabItem value="php" label="PHP">

```php
<?php

use DurableWorkflow\Client;
use DurableWorkflow\Model\ScheduleAction;
use DurableWorkflow\Model\ScheduleSpec;

function createNightlyReport(Client $client): void
{
    $client->createSchedule(
        spec: new ScheduleSpec(
            cronExpressions: ['0 2 * * *'],
            timezone: 'America/New_York',
        ),
        action: new ScheduleAction(
            workflowType: 'reports.daily',
            taskQueue: 'reports',
            input: ['nightly'],
        ),
        scheduleId: 'nightly-report',
        overlapPolicy: 'skip',
        jitterSeconds: 300,
    );
}
```

`createSchedule()` は `ScheduleHandle` を返します。`$client->scheduleHandle($id)` は既存の
スケジュールのハンドルを返します。

</TabItem>
<TabItem value="python" label="Python">

```python
from durable_workflow import Client, ScheduleAction, ScheduleSpec


async def create_nightly_report(client: Client) -> None:
    await client.create_schedule(
        schedule_id="nightly-report",
        spec=ScheduleSpec(cron_expressions=["0 2 * * *"], timezone="America/New_York"),
        action=ScheduleAction(
            workflow_type="reports.daily",
            task_queue="reports",
            input=["nightly"],
        ),
        overlap_policy="skip",
        jitter_seconds=300,
    )
```

`client.get_schedule_handle(schedule_id)` は既存のスケジュールのハンドルを返します。

</TabItem>
<TabItem value="rust" label="Rust">

Rust SDK 6.8.0 から、`Client::create_schedule` はスケジュールを作成し、`ScheduleHandle` を
返します。このハンドルでスケジュールの説明、更新、一時停止、再開、トリガー、バックフィル、
履歴の読み取り、削除を行えます。`Client::schedule_handle` は既存のスケジュールを指定し、
`Client::list_schedules` はスケジュールをページ単位で一覧します。
[Rust SDK](https://rust.durable-workflow.com/) を参照してください。

```rust
use durable_workflow::{
    Client, ScheduleAction, ScheduleOptions, ScheduleOverlapPolicy, ScheduleSpec,
};

let schedule = client
    .create_schedule(
        ScheduleOptions::new(
            ScheduleSpec::new().cron("0 2 * * *").timezone("America/New_York"),
            ScheduleAction::new("reports.daily", serde_json::json!([]))?
                .task_queue("reports"),
        )
        .schedule_id("nightly-report")
        .overlap_policy(ScheduleOverlapPolicy::Skip)
        .jitter_seconds(300),
    )
    .await?;
```

</TabItem>
<TabItem value="typescript" label="TypeScript">

```ts title="create-nightly-report.ts"
import { Client } from '@durable-workflow/sdk/client';

export async function createNightlyReport(client: Client): Promise<void> {
  await client.createSchedule({
    scheduleId: 'nightly-report',
    spec: { cronExpressions: ['0 2 * * *'], timezone: 'America/New_York' },
    action: { workflow: 'reports.daily', taskQueue: 'reports', args: ['nightly'] },
    overlapPolicy: 'skip',
    jitterSeconds: 300,
  });
}
```

`client.scheduleHandle(id)` は既存のスケジュールのハンドルを返します。その `history()` は、
スケジュールの監査履歴を順に読み取ります。スケジュールの削除後も使えます。

</TabItem>
</Tabs>

`dw` CLI は、`dw schedule:create`、`list`、`describe`、`update`、`pause`、`resume`、
`trigger`、`backfill`、`delete` で同じスケジュールを管理します。
[CLI リファレンス](../polyglot/cli-reference.md)を参照してください。

## 仕様 {#specs}

### cron 式とタイムゾーン {#time-zones-and-daylight-saving-time}

cron 式は、スケジュールの `timezone` におけるローカル時刻を選択します。時計の変更は次の
ルールに従います。

- 時のフィールドが特定の時を選択している場合、時計が戻されて繰り返されるローカル時刻は、
  最初に現れたときに一度だけ発火します。ニューヨークでは、`30 1 * * *` はその日の 01:30 EDT に
  発火します。
- 時計が進められて飛ばされたローカル時刻は、空白の長さだけずらして一度だけ発火します。
  ニューヨークの `30 2 * * *` は、その日の 03:30 に発火します。
- `*`、`*/1`、`0-23`、`@hourly` のように毎時を選択する時のフィールドは、繰り返される時間の
  間も経過時間に基づく動作を保つため、`*/15 * * * *` は実時間で 15 分ごとに発火し続けます。

ローカルの時計の変更を避けるには `UTC` を使います。ローカル時刻よりも一定の経過時間が重要な
場合は間隔を使います。

### 間隔 {#interval-based-schedules}

間隔は、Unix エポックに省略可能なオフセットを加えた時点に揃えて、一定の期間ごとに発火します。
Server はどちらも `PT30M` や `P1D` のような ISO 8601 の期間として保存します。5 分の
オフセットを持つ 1 時間ごとの間隔は、毎時 `:05` に発火します。

| SDK | 間隔 |
| --- | --- |
| Go | `client.ScheduleInterval{Every: time.Hour, Offset: 5 * time.Minute}` |
| PHP | `['every' => 'PT1H', 'offset' => 'PT5M']` |
| Python | `{"every": "PT1H", "offset": "PT5M"}` |
| TypeScript | `{ everySeconds: 3600, offsetSeconds: 300 }` |
| CLI | `--interval=PT1H` |

複数の cron 式と間隔を持つ仕様は、それらすべての中で最も早く来る時刻に発火します。

## 重複実行ポリシー {#overlap-policies}

スケジュールが最後に開始した実行がまだ開いている間にスケジュールが発火した場合、何が起こるかは
重複実行ポリシーが決めます。

| ポリシー | 動作 |
| --- | --- |
| `skip` | 実行を開始せず、スキップを記録します。既定値です。 |
| `buffer_one` | 開いている実行が閉じるまで開始を一つ保留します。それ以降の発火は `buffer_full` としてスキップされます。 |
| `buffer_all` | すべての開始を保留し、各実行が閉じるたびに一つずつ順に実行します。 |
| `cancel_other` | 開いている実行をキャンセルしてから、新しい実行を開始します。 |
| `terminate_other` | 開いている実行を強制終了してから、新しい実行を開始します。 |
| `allow_all` | 状況に関係なく新しい実行を開始します。 |

`cancel_other` と `terminate_other` は、理由 "Schedule overlap: cancel_other policy applied."
（または `terminate_other`）で開いている実行をただちに閉じます。
[キャンセルと強制終了](./cancel-and-terminate.md)を参照してください。Go クライアントでは
ポリシーの名前は `client.ScheduleOverlapSkip`、`ScheduleOverlapBufferOne` などで、ほかの
クライアントは文字列を受け取ります。

## スケジュールを管理する {#managing-schedules}

| 操作 | ルート | 効果 |
| --- | --- | --- |
| 詳細取得 | `GET /api/schedules/{id}` | 仕様、アクション、ポリシー、ステータス、次の発火時刻、最近のアクション、カウンター。 |
| 一覧 | `GET /api/schedules` | `status`、`workflow_type`、`query` で絞り込みます。既定では 1 ページあたり 50 件、最大 200 件です。 |
| 更新 | `PUT /api/schedules/{id}` | 送信したフィールドを置き換えます。すでに開始された実行は設定を保ちます。 |
| 一時停止 | `POST /api/schedules/{id}/pause` | 発火を止めます。省略可能なメモを付けられます。 |
| 再開 | `POST /api/schedules/{id}/resume` | 現在から次の発火時刻を計算します。一時停止中に逃した発火は実行されません。必要であればバックフィルします。 |
| 起動 | `POST /api/schedules/{id}/trigger` | 今すぐ一度発火します。この発火に対する重複実行ポリシーを省略可能で指定できます。 |
| バックフィル | `POST /api/schedules/{id}/backfill` | 開始時刻と終了時刻の間のすべての発生回を発火させます。 |
| 履歴 | `GET /api/schedules/{id}/history` | スケジュールの監査ストリーム。 |
| 削除 | `DELETE /api/schedules/{id}` | スケジュールを止めます。スケジュールが開始した実行は実行を続けます。 |

## スケジュールが発火するとき {#triggering-schedules}

### 未実行の予定に対する方針 {#missed-fire-policy}

通常の発火では **一度発火してから再開する** 方式を使います。一つ以上の発火時刻にわたって
Server が停止していた、または処理が追いつかなかった場合、次のパスは期限を過ぎた時刻に対して
実行を一つ開始し、その時刻を `occurrence_time` として記録し、現在の時計から次の発火時刻を
計算します。その間の発生回はスキップされます。逃したすべての発生回を実行する必要がある場合は、
[バックフィル](#backfill)を使います。

### パスサイズとバースト {#pass-size-and-bursts}

各 Server プロセスはメンテナンスループを実行します。250 ms 待機した後、保留中の開始を最大
100 件処理し、期限が来たスケジュールを `next_fire_at` の古い順に最大 100 件開始します。
バッチサイズは固定です。スケジュールのパスは Server ノード間で直列化されるため、ノードを
追加してもスループットは上がりません。同時に期限が来た `N` 個のスケジュールのバーストは、
期限順に `ceil(N / 100)` パス以内で発火します。

Server が拒否した開始は失敗として記録され、スケジュールは次の発生回に進みます。仕様を評価
できないスケジュールは期限が来たままとなり、パスのたびに再試行されます。運用メトリクス
`schedules.missed`、`schedules.oldest_overdue_at`、`schedules.max_overdue_ms` と、
`schedules.failures_total` の増加に対してアラートを設定してください。

### ジッター {#jitter}

cron 式を共有するスケジュールは、すべて同じ瞬間に発火します。`jitter_seconds` を設定すると、
各発火を 0 からその秒数までのランダムな時間だけ遅らせます。遅延は、次の発火時刻が計算される
たび（発火、再開、更新の後）に改めて抽選されます。バックフィルはジッターを無視し、正確な
発生時刻を使います。

### 最大実行数 {#max-runs}

`max_runs` を指定すると、スケジュールは残りの開始回数を減らしていきます。最後の開始の後、
Server はスケジュールを削除し、理由 `max_runs_exhausted` で `ScheduleDeleted` を記録します。

### スキップ {#skip-tracking}

実行を開始しなかった発火は、理由とともに `ScheduleTriggerSkipped` を記録します。理由は
`overlap_policy_skip`、`buffer_full`、`status_not_triggerable`（スケジュールが一時停止中または
削除済み）、`remaining_actions_exhausted`、`already_fired_occurrence`（その発生回の実行は
すでに開始済み）のいずれかです。詳細取得では、スキップ数と最後のスキップ理由が表示されます。

## バックフィル {#backfill}

バックフィルは、一時停止、障害、作成の遅れの後などに、過去の期間における仕様のすべての発生回に
対して実行を開始します。各発生回は、ジッターを加えない正確な時刻を使います。重複実行ポリシーは
各発生回に適用されますが、`buffer_one` と `buffer_all` は `allow_all` として動作します。
バックフィルは発生回をキューに入れるのではなく、すべて開始するべきだからです。バックフィル全体に
対するポリシーを渡すこともできます。発生回が 10,000 を超える期間は
`422 backfill_range_too_large` で拒否され、バックフィルは `max_runs` を使い切ると止まります。

| SDK | バックフィル |
| --- | --- |
| Go | `handle.Backfill(ctx, start, end, client.ScheduleOverlapAllowAll)` |
| PHP | `$handle->backfill('2026-11-01T00:00:00Z', '2026-11-04T00:00:00Z')` |
| Python | `await handle.backfill(start_time="2026-11-01T00:00:00Z", end_time="2026-11-04T00:00:00Z")` |
| TypeScript | `Date` 値を使った `await handle.backfill(start, end)` |
| CLI | `dw schedule:backfill nightly-report --start-time=... --end-time=...` |

## 実行 ID {#run-ids}

通常の発火、バックフィル、保留されていた開始のいずれかによって発生回に対して開始された実行は、
決定的なワークフロー ID を受け取ります。

```text
schedule.ns:{namespace hash}:{schedule ID length}:{schedule ID}:backfill:{occurrence}
```

- `{namespace hash}` は、名前空間の SHA-256 の先頭 32 文字の 16 進数です。
- `{schedule ID length}` は、スケジュール ID のバイト単位の長さです。
- `{occurrence}` は、Unix 秒で表した発生時刻です。接尾辞は、バックフィルだけでなくすべての
  発生回で `backfill` になります。
- ID 全体が 191 文字を超える場合、またはスケジュール ID に `[A-Za-z0-9._:-]` 以外の文字が
  含まれる場合、`{schedule ID length}:{schedule ID}` の部分は
  `h:{SHA-256 of the schedule ID}` になります。

たとえば、名前空間 `default` のスケジュール `nightly` が 2026-11-18 09:00 UTC に発火すると、
`schedule.ns:37a8eec1ce19687d132fe29051dca629:7:nightly:backfill:1794992400` を開始します。
ID は発生回から導出されるため、同じ発生回が二度開始されることはありません。手動の起動には
発生回がなく、生成された ID を受け取ります。

## ワークフローコードで発生回を読み取る {#reading-the-occurrence}

スケジュールはすべての実行に同じ入力を渡します。実行がどの発生回に対応するかを知るには、
ワークフローコードでスケジュールの起点を読み取ります。起点はその実行自身の `ScheduleTriggered`
イベントから得られるため、どのリプレイでも同じであり、ジッター、Server の遅延、保留された開始に
よってずれることはありません。手動の起動では発生時刻が空になり、スケジュールが開始していない
実行では起点が空になります。

| SDK | スケジュールの起点 |
| --- | --- |
| Go | `origin, ok := workflow.ScheduleOriginOf(ctx)`。`ScheduleID`、`OccurrenceTime`、`TriggerNumber` を持ちます |
| PHP | `$context->scheduleOrigin()` は、`scheduleId`、`occurrenceTime`、`triggerNumber` を持つ `ScheduleOrigin`、または `null` を返します |
| Python | `ctx.schedule_origin` は `schedule_id`、`occurrence_time`、`trigger_number` を持つか、`None` です |
| Rust | `ctx.schedule_origin()?` は、`schedule_id`、`occurrence_time`、`trigger_number` を持つ `Option<ScheduleOrigin>` を返します |
| TypeScript | `ctx.scheduleOrigin()` は、`scheduleId`、`occurrenceTime`、`triggerNumber` を持つ `ScheduleOrigin`、または `null` を返します |

たとえば、日次レポートは発生時刻の前の 24 時間を対象にできます。そうすれば、過去の三つの
深夜 0 時をバックフィルすると、三つの実行がすべて今開始されても、三つの異なるレポートが
作成されます。新しい実行へ継続した実行は起点を保ちます。Server が `ScheduleTriggered` イベントを
新しい実行にコピーするからです。

## 履歴 {#history-event-types}

スケジュールが開始した実行は、`schedule_id`、`overlap_policy`、`trigger_number`、
`cron_expression`、`timezone`、`occurrence_time` を含む `ScheduleTriggered` を記録します。

履歴のルートで読み取るスケジュールの監査ストリームは、1 から始まるシーケンス番号とともに、
各ライフサイクルの変更を記録します。

| イベント | 記録されるとき |
| --- | --- |
| `ScheduleCreated` | スケジュールが作成されたとき。 |
| `SchedulePaused`、`ScheduleResumed` | 一時停止または再開されたとき。 |
| `ScheduleUpdated` | 仕様、アクション、ポリシーが変更されたとき。 |
| `ScheduleTriggered` | 実行を開始したとき。 |
| `ScheduleTriggerSkipped` | 発火しても実行が開始されなかったとき。 |
| `ScheduleDeleted` | 削除されたとき、または `max_runs` を使い切ったとき。 |

スケジュールは一つの名前空間に属します。二つの名前空間にある同じスケジュール ID は二つの
スケジュールを指し、それらの実行は異なる ID を受け取ります。
