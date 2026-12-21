---
sidebar_position: 25
title: スティッキー実行
description: Worker がワークフロータスクの間にランの履歴を上限付きのキャッシュに保持できるようにする仕組みと、Durable Workflow Server が記録する参考情報としてのアフィニティ、リプレイモード、履歴サフィックスを、Go、PHP、Python、Rust、TypeScript の SDK で説明します。
tags:
  - sticky-execution
  - replay
  - operations
keywords:
  - スティッキー実行
  - スティッキーリプレイキャッシュ
  - コールドリプレイへのフォールバック
  - worker_id ルーティング
  - スティッキーキャッシュの診断
---

import Tabs from '@theme/Tabs';
import TabItem from '@theme/TabItem';

# スティッキー実行 {#sticky-execution}

スティッキー実行では、Worker はワークフロータスクを完了した後、ランの履歴を上限付きのプロセス
ローカルなキャッシュに保持できます。同じ Worker がランの次のタスクを取得すると、Server はそれ以降に
記録されたイベントだけを送り、Worker は履歴全体を再びダウンロードする代わりに、キャッシュから
リプレイします。

スティッキー実行は、転送とデコードの作業を節約します。正しさについては何も変えません。進行は
永続的な履歴を通じてのみコミットされ、完全な履歴からのリプレイ（コールドリプレイと呼びます）は
常に有効です。ワークフローコードは、キャッシュが空でも同じ結果を出さなければなりません。

## Server が記録するもの {#what-the-server-records}

ワークフロータスクを完了する Worker は、完了に `sticky_cache` オブジェクトを含めることで、ランを
自分のものとして申告できます。この申告には、Worker、ワークフロー、ラン、Worker のビルド、Worker が
望む TTL、キャッシュが保持する最後の履歴イベント、Worker のキャッシュメトリクスが含まれます。
Server は次のことを行います。

- Worker プロトコル `1.18` 以降を要求し、そうでなければ
  `409 portable_worker_affinity_protocol_floor_unavailable` で完了を拒否します。
- Worker が `sticky_execution` ケイパビリティを登録し、ケイパビリティマニフェストでサポート済みと
  示していることを要求し、そうでなければ `409 worker_capability_not_supported` で拒否します。
- 申告が、タスクを保持している Worker、タスクのワークフローとラン、Worker の登録済みビルド ID
  （ビルド ID を登録していない場合は SDK のバージョン）を正確に指定していることを要求し、そうで
  なければ `409 sticky_cache_identity_mismatch` で拒否します。
- `sticky_history_suffix` を登録していない Worker からの、キャッシュ済みの境界を報告する申告を
  `422 sticky_history_suffix_not_supported` で拒否します。
- その Worker をランの `sticky_worker_id` として、`sticky_until`（完了時刻に申告された TTL を
  加えた時刻）まで記録します。完了によって閉じられたラン、または continue-as-new したランには
  アフィニティは残りません。
- Worker が報告したキャッシュメトリクスを、その登録とともに保持します。

### ルーティングの識別情報 {#routing-identity}

スティッキーなアフィニティは参考情報です。準備のできたタスクを所有者のために確保したり、所有者を
優先したり、他の Worker を遅らせたりすることはありません。準備のできたワークフロータスクは、通常
どおり優先度、空き状況、公平性によってマッチングされ、通常の互換性、ワークフロー型、キュー、容量、
リースの確認も引き続き適用されます。所有者のアフィニティが有効な間や、所有者に空いているワーク
フロースロットがない場合も含め、条件を満たす Worker ならどれでも次のタスクを取得できます。TTL を
長くしても、より長い予約が作られることはありません。

Worker がワークフロータスクを取得すると、Server はその Worker が想定すべきリプレイを、タスクの
`sticky_replay_mode` に記録します。

| リプレイモード | 条件 |
| --- | --- |
| `sticky_hit_expected` | ランのスティッキー所有者が `sticky_until` より前にタスクを取得した。 |
| `forced_cold_replay` | ランには所有者がいるが、別の Worker がタスクを取得した、またはアフィニティが期限切れになった。 |
| `cold_replay` | ランにスティッキー所有者がいない。 |

`forced_cold_replay` は失敗ではありません。そのタスクには最適化が適用されなかったという意味であり、
デプロイ、スケーリング、Worker の再起動の間にはよくあることです。

### 履歴サフィックス {#history-suffixes}

`sticky_execution` と `sticky_history_suffix` の両方を登録した Worker は、完了のたびに、キャッシュが
保持する最後の履歴イベントを報告します。その Worker がランの次のタスクを `sticky_hit_expected` として
取得すると、Server はその境界より後のイベントだけを、タスク内の `history_after_sequence` と
`history_last_sequence` とともに送ります。それ以外の取得では、先頭からの完全な履歴を送ります。
キャッシュがサフィックスの開始位置でちょうど終わっていない Worker は、そのエントリを破棄して完全な
履歴を読みます。

## キャッシュを有効にする {#turn-on-the-cache}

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

Go SDK 1.13.0 以降で、`sticky_execution` と `sticky_history_suffix` を通知する Server が必要です。
それ以外の Server では、Worker はその旨をログに出力し、キャッシュなしで実行します。
`StickyCacheSize` はキャッシュをランの数で制限し（既定値は 100、最も長く使われていないものから
追い出されます）、キャッシュが保持する履歴は最大 16 MiB で、エントリは 300 秒後に期限切れになります。
Go SDK ガイドの[スティッキー実行](../polyglot/go.md#sticky-execution)を参照してください。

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

すべての PHP Worker はスティッキーキャッシュを保持し、`sticky_execution` と
`sticky_history_suffix` を登録します。キャッシュは既定で 100 個のランを 300 秒間保持し、どちらの値も
正でなければなりません。`Worker::stickyCacheMetrics()` は、`hit`、`miss`、`eviction`、
`forced_cold_replay` の件数を返します。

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

キャッシュは既定で無効であり、`sticky_cache_capacity` を 0 より大きくすると有効になります。キャッシュ
はエンコードされた履歴を、ランの数、合計バイト数、TTL で制限して保存するため、デコードとリプレイの
ための追加のメモリを見込んでください。
[Python のスティッキー実行ガイド](https://python.durable-workflow.com/guides/sticky-execution/)を
参照してください。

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

Rust SDK 3.4.0 以降。キャッシュは既定で無効です。キャッシュが保持するのはエンコードされた履歴で
あり、動作中のワークフローインスタンスではありません。リプレイのたびに新しいスナップショットが
デコードされます。`Worker::sticky_cache_metrics()` はその件数を返します。Rust SDK ガイドの
[上限付きのスティッキー実行](../polyglot/rust.md#bounded-sticky-execution)を参照してください。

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

TypeScript SDK 0.4.0 以降。スティッキー実行は既定で有効で、100 個のランを 300 秒の TTL で保持します。
`stickyCacheSize: 0` にすると無効になります。Worker は実行中のワークフローそのものをメモリに保持する
ため、ウォームなタスクは新しいイベントだけでワークフローを続行します。それらのランについて保持する
履歴は、Worker ごとに約 16 MiB に制限されます。TypeScript SDK ガイドの
[Worker を実行する](../polyglot/typescript.md#worker)を参照してください。

</TabItem>
</Tabs>

キャッシュのエントリは、ワークフロー ID、ラン ID、ビルド ID をキーとします。エントリが存在しない、
追い出された、期限切れになった、またはタスクと一致しない場合、Worker は完全な履歴をリプレイします。

## デプロイ、ドレイン、ロールアウト {#deployments-drain-and-rollout}

置き換えられた Worker のキャッシュは新しい Worker に引き継がれないため、ロールアウトの間は、新しい
Worker が自分のキャッシュを温めるまで `forced_cold_replay` が増えます。診断で古いキャッシュ所有者と
新しいプロセスを区別できるよう、各 Worker プロセスには一意の Worker ID を与えてください。ドレイン中の
Worker は新しいタスクの取得をやめ、他の Worker は、そのアフィニティが期限切れになるのを待たずに、
そのランをコールドリプレイします。

Worker がワークフロータスクを実行してよいかどうかは、引き続きビルドの互換性とワークフロー定義の
ルーティングが決めます。スティッキー実行が、リプレイできないコードにランをルーティングすることは
ありません。[ワーカーの互換性とルーティング](../polyglot/worker-compatibility-routing.md)を参照して
ください。

## メトリクスと診断 {#metrics-and-diagnostics}

運用メトリクスは、名前空間のスティッキー実行を `sticky_execution` の下に報告します。

| メトリクス | 意味 |
| --- | --- |
| `active_sticky_runs` | アフィニティが期限切れになっていない、開いているラン。 |
| `ready_sticky_tasks` | それらのランの、準備のできたワークフロータスク。所有者のために確保されることはありません。 |
| `leased_sticky_tasks` | 記録済みのアフィニティとともに取得された、リース中のワークフロータスク。 |
| `hit_expected_last_minute` | 直近 1 分間に `sticky_hit_expected` とラベル付けされた取得。 |
| `forced_cold_replay_last_minute`、`miss_last_minute` | 直近 1 分間に `forced_cold_replay` とラベル付けされた取得。 |
| `cold_replay_last_minute` | 直近 1 分間に `cold_replay` とラベル付けされた取得。 |
| `hit_rate_last_minute`、`miss_rate_last_minute` | 想定されたヒットと強制コールドリプレイの、両者の合計に対する割合。 |
| `capacity_pressure_tasks` | `ready_sticky_tasks` と同じ件数。 |

ヒット率が低い原因としては、他の Worker によるタスクの取得、TTL の期限切れ、Worker の入れ替え、
キャッシュからの追い出しが考えられます。TTL やキャッシュサイズを変える前に、取得した Worker の ID と、
Worker が報告するキャッシュメトリクスを比較してください。強制コールドリプレイの割合が高いことは、
キャッシュが作業を節約していないという意味であり、何かが壊れているという意味ではありません。

## リプレイ安全なコード {#replay-safe-code}

ワークフローコードは、ウォームなキャッシュでもコールドリプレイでも同じように振る舞わなければなり
ません。判断は永続的な履歴、つまり入力、アクティビティの結果、タイマー、シグナル、更新、副作用、
バージョンマーカーだけに基づいてください。変更可能なグローバル変数、ローカルファイル、開いた
ソケット、オブジェクトの同一性、ランダムな値、システム時計に頼ってはいけません。ウォームな
キャッシュは、そのような状態をあるタスクではたまたま保持し、次のタスクでは失うことがあります。
[ワークフローの制約](../constraints/workflow-constraints.md)と[副作用](./side-effects.md)を参照して
ください。

## SDK ごとのサポート {#support-by-sdk}

| SDK | スティッキー実行 |
| --- | --- |
| Go | 1.13.0 以降、`worker.Config.StickyExecution` を指定。 |
| PHP | すべての Worker。サイズと TTL を設定可能。 |
| Python | `sticky_cache_capacity` を 0 より大きくした場合。 |
| Rust | 3.4.0 以降、`Worker::sticky_cache(...)` を指定。 |
| TypeScript | 0.4.0 以降、`stickyCacheSize` が 0 でない場合。 |

Worker がケイパビリティを宣言する方法については
[言語間で共通の Worker アフィニティ](../polyglot/portable-worker-affinity.md)を参照してください。
