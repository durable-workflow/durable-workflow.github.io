---
sidebar_position: 2
description: Go、PHP、Python、Rust、TypeScript の SDK におけるワークフローコードの決定性のルール、時計、ランダム性、IO を置き換えるリプレイ安全なヘルパー、リプレイを考慮したログ出力を説明します。
---

import Tabs from '@theme/Tabs';
import TabItem from '@theme/TabItem';

# ワークフローの制約 {#workflow-constraints}

ワークフロータスクのたびに Worker は実行の履歴を受け取り、SDK はワークフロー関数を先頭から
再び実行して、関数が行う各永続呼び出しを記録済みのイベントと照合します。ワークフロー関数は、
同じ履歴を見るたびに、同じ永続呼び出しを同じ順序で行わなければなりません。そうならない場合、
SDK は履歴と照合できず、ワークフロータスクは失敗し、Server は新しいコマンドを記録する代わりに
その失敗を記録してタスクをリトライします。

したがって、ワークフローコードは、同じ履歴を実行するたびに変わりうるものに依存してはなりません。

- **時計。** SDK にリプレイ安全な時計があればそれを使うか、時刻を引数として渡すか、
  [副作用](../features/side-effects.md)で記録します。待機には永続タイマーを使い、スレッドを
  sleep させてはいけません。
- **ランダム性と新しい ID。** SDK のリプレイ安全なヘルパーか副作用を使います。
- **IO とライブの状態。** ネットワーク呼び出し、ファイル、データベース、キャッシュ、環境変数、
  現在のユーザー、変更可能なグローバル状態は、アクティビティに置きます。ワークフローが必要と
  する値は引数として渡すか、アクティビティで読み取ります。
- **並行性。** 永続呼び出しを並行して実行するのは、SDK の並列ヘルパーと選択ヘルパーを通す
  場合に限ります。スレッド、goroutine、通常の Promise の競争は、タイミングに依存した順序で
  終わります。
- **順序のない反復。** マップから作業をスケジュールする前に、そのキーをソートします。
- **コードの変更。** 実行中のワークフローが行う永続呼び出しを変更するには、
  [バージョンマーカー](../features/versioning.md)が必要です。

<Tabs groupId="sdk-language">
<TabItem value="go" label="Go" default>

| 代わりに使わないもの | 使うもの |
| --- | --- |
| `time.Now()` | `ctx.Now()` |
| `time.Sleep`、`time.After` | `workflow.Sleep` |
| `math/rand`、新しい UUID | `workflow.RandomInt64`、`workflow.RandomUUID`、`workflow.SideEffect` |
| goroutine、チャネル、`select` | `workflow.Parallel`、`workflow.All`、`workflow.Select` |
| マップを range して作業をスケジュールする | ソートしたキー |

[`workflowcheck` アナライザー](../polyglot/go.md#workflowcheck)は、ワークフロー関数の中の
時計の読み取り、ランダムな値、マップの反復、goroutine、チャネル、一般的な IO を検出します。

</TabItem>
<TabItem value="php" label="PHP">

| 代わりに使わないもの | 使うもの |
| --- | --- |
| `time()`、`new DateTimeImmutable()` | `$context->replayNow()` |
| `sleep()`、`usleep()` | `$context->sleep()` |
| `random_int()`、`uniqid()` | `$context->sideEffect()` |
| HTTP、データベース、キャッシュの直接呼び出し | `$context->activity()` |
| 並行する永続呼び出し | `$context->all()`、`$context->select()` |

`replayNow()` は、SDK が時刻を証明できない場合に `ReplayClockUnavailable` をスローします。
[リプレイ安全なワークフローの時刻](../polyglot/php.md#replay-safe-workflow-time)を参照してください。

</TabItem>
<TabItem value="python" label="Python">

| 代わりに使わないもの | 使うもの |
| --- | --- |
| `datetime.now()`、`time.time()` | `ctx.replay_now()`。`ctx.now()` は実行の固定された開始時刻です |
| `time.sleep()`、`asyncio.sleep()` | `yield ctx.start_timer()` |
| `random.random()`、`uuid.uuid4()` | `ctx.random()`、`ctx.uuid4()`、`ctx.uuid7()` |
| HTTP、ファイル、データベースの直接呼び出し | `yield ctx.schedule_activity()` |
| スレッドやタスク | `ctx.parallel()`、`ctx.select()`、またはコマンドのリストを yield する |

[決定性のルール](../polyglot/python.md#determinism-rules)を参照してください。

</TabItem>
<TabItem value="rust" label="Rust">

| 代わりに使わないもの | 使うもの |
| --- | --- |
| `SystemTime::now()` | `ctx.replay_now()` |
| `tokio::time::sleep` | `ctx.sleep()`、`ctx.start_timer()` |
| `thread_rng`、新しい UUID | `ctx.uuid_v4()`、`ctx.side_effect()` |
| `tokio::select!`、`tokio::spawn` | `ctx.select()`、`ctx.parallel()` |
| `HashMap` を反復して作業をスケジュールする | `BTreeMap` またはソートしたキー |

[Rust の決定性のルール](../polyglot/rust.md#rust-determinism-rules)を参照してください。

</TabItem>
<TabItem value="typescript" label="TypeScript">

| 代わりに使わないもの | 使うもの |
| --- | --- |
| `Date.now()`、`new Date()` | 提供されていません。TypeScript SDK にはリプレイ安全な時計がありません。時刻を引数で渡すか、`ctx.sideEffect()` で記録します。 |
| `setTimeout` | `ctx.sleep()`、`ctx.condition()` |
| `Math.random()`、`crypto.randomUUID()` | `ctx.sideEffect()` |
| 永続呼び出しに対する `Promise.all()`、`Promise.race()` | `ctx.all()`、`ctx.race()`、`ctx.any()`、`ctx.allSettled()` |

`Promise.all()` や `Promise.race()` を通して二つ以上の永続呼び出しを待つタスクを、Worker は
`ungrouped_concurrent_await` で拒否します。ワークフローコードはサンドボックスなしで実行されます。
[ワークフローとアクティビティを定義する](../polyglot/typescript.md#define)を参照してください。

</TabItem>
</Tabs>

記録済みの履歴に対する[リプレイテスト](../testing.md)は、これらのルールやツールが見逃すものを
検出します。

## ワークフローコードからのログ出力 {#workflow-logging}

SDK はワークフロータスクのたびにワークフローを履歴からリプレイするため、ワークフローコードの
通常のログ呼び出しは、タスクのたびに再び書き込まれます。50 ステップのワークフローは、最初の行を
50 回ログに出力します。代わりに SDK のリプレイを考慮したロガーを使ってください。これは、コードが
初めて実行されるときにだけ書き込みます。

| SDK | リプレイを考慮したロガー |
| --- | --- |
| Go | `ctx.Logger()` は、実行とタスクの識別情報を持つ Worker の `*slog.Logger` を返し、リプレイ中のレコードを破棄します。[メトリクスとログ出力](../polyglot/go.md#metrics)を参照してください。 |
| PHP | `$context->logger()` は、Server がワークフロータスクを受け付けた後に、実行の識別情報とともに Worker の PSR-3 ロガーを通して書き込みます。[リプレイを考慮したワークフローのログ出力](../polyglot/php.md#workflow-logging)を参照してください。 |
| Python | `ctx.logger` はリプレイ中は何も出力せず、実行の識別情報も付加しません。[リプレイを考慮したログ出力](../polyglot/python.md#replay-aware-logging)を参照してください。 |
| Rust | `ctx.logger()` は、実行の識別情報とともにアプリケーションの `tracing` サブスクライバーに書き込みます。[リプレイを考慮したワークフローのログ出力](../polyglot/rust.md#workflow-logging)を参照してください。 |
| TypeScript | `ctx.logger` は、実行の識別情報とともに Worker の `logger` に書き込み、リプレイ中のレコードを破棄します。[ワークフローの ID とログ](../polyglot/typescript.md#identity-and-logging)を参照してください。 |

ログ出力はプロセスの観測であり、永続的な作用ではありません。ワークフローの判断は、リプレイの
状態やログの配信に依存させないでください。リプレイを考慮したロガーは exactly-once の outbox では
ありません。Server がタスクを受け付けてから書き込むまでの間に Worker が停止すると、その行は
失われ、Rust のロガーはコミットされなかった試行のメッセージを繰り返すことがあります。永続的な
業務上の作用は、アクティビティの向こうに置いてください。
