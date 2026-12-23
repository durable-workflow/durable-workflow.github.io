---
sidebar_position: 2
title: ワークフローコードのルール
description: ワークフローコードでできることとできないこと、その理由、そして時計、乱数、スレッド、通常のログの代わりに使うものを、Go、PHP、Python、Rust、TypeScript について説明します。
tags:
  - determinism
  - replay
  - logging
keywords:
  - 決定的なワークフロー
  - ワークフローの制約
  - リプレイ安全な時計
  - ワークフローのログ
---

import Tabs from '@theme/Tabs';
import TabItem from '@theme/TabItem';

# ワークフローコードのルール {#workflow-constraints}

ワークフローがクラッシュを乗り越えられるのは、Worker がワークフローを再構築できるからです。Worker はワークフロー関数を最初から実行し直し、完了済みの各ステップについて記録された結果を渡します。そのためには、関数が毎回同じステップを同じ順序で実行しなければなりません。つまり、**決定的**である必要があります。

アクティビティのルールは異なります。ワークフローが再構築されても再び実行されることはありませんが、失敗の後に二度目の実行が起きることがあります。そのため、アクティビティは[安全に繰り返せる](./execution-guarantees.md)必要があります。

| | ワークフローコード | アクティビティコード |
| --- | --- | --- |
| ネットワーク、ファイル、データベース | 不可 | 可 |
| 時計、乱数、新しい ID | SDK を通してのみ可 | 可 |
| 待機 | SDK のタイマーでのみ可 | アクティビティの制限時間内なら可 |
| スレッド、goroutine、await しないタスク | 不可。SDK の並列呼び出しを使います | 可 |
| 変化するグローバル状態、環境変数 | 不可 | 可 |
| ログ | SDK のロガーを使います | 可 |

## 代わりに使うもの {#replacements}

<Tabs groupId="sdk-language">
<TabItem value="go" label="Go" default>

| これの代わりに | 使うもの |
| --- | --- |
| `time.Now()` | `ctx.Now()` |
| `time.Sleep`、`time.After` | `workflow.Sleep` |
| `math/rand`、新しい UUID | `workflow.RandomInt64`、`workflow.RandomUUID`、`workflow.SideEffect` |
| goroutine、チャネル、`select` | `workflow.Parallel`、`workflow.All`、`workflow.Select` |
| 作業をスケジュールするための map の反復 | ソート済みのキー |

[`workflowcheck` アナライザー](../polyglot/go.md#workflowcheck)は、ワークフロー関数の中にある時計の読み取り、乱数、map の反復、goroutine、チャネル、一般的な I/O を見つけます。

</TabItem>
<TabItem value="php" label="PHP">

| これの代わりに | 使うもの |
| --- | --- |
| `time()`、`new DateTimeImmutable()` | `$context->replayNow()` |
| `sleep()`、`usleep()` | `$context->sleep()` |
| `random_int()`、`uniqid()` | `$context->sideEffect()` |
| HTTP、データベース、キャッシュの直接呼び出し | `$context->activity()` |
| 永続呼び出しの並行実行 | `$context->all()`、`$context->select()` |

SDK が時刻を確証できない場合、`replayNow()` は `ReplayClockUnavailable` を投げます。[リプレイ安全なワークフロー時刻](https://php.durable-workflow.com/build/workflows-activities/#read-replay-safe-workflow-time)を参照してください。

</TabItem>
<TabItem value="python" label="Python">

| これの代わりに | 使うもの |
| --- | --- |
| `datetime.now()`、`time.time()` | `ctx.replay_now()`。`ctx.now()` は実行の固定された開始時刻です |
| `time.sleep()`、`asyncio.sleep()` | `yield ctx.start_timer()` |
| `random.random()`、`uuid.uuid4()` | `ctx.random()`、`ctx.uuid4()`、`ctx.uuid7()` |
| HTTP、ファイル、データベースの直接呼び出し | `yield ctx.schedule_activity()` |
| スレッドやタスク | `ctx.parallel()`、`ctx.select()`、またはコマンドのリストの yield |

[決定性の規則](../polyglot/python.md#replay-safe-code)を参照してください。

</TabItem>
<TabItem value="rust" label="Rust">

| これの代わりに | 使うもの |
| --- | --- |
| `SystemTime::now()` | `ctx.replay_now()` |
| `tokio::time::sleep` | `ctx.sleep()`、`ctx.start_timer()` |
| `thread_rng`、新しい UUID | `ctx.uuid_v4()`、`ctx.side_effect()` |
| `tokio::select!`、`tokio::spawn` | `ctx.select()`、`ctx.parallel()` |
| 作業をスケジュールするための `HashMap` の反復 | `BTreeMap` またはソート済みのキー |

[Rust の決定性ルール](../polyglot/rust.md#rust-determinism-rules)を参照してください。

</TabItem>
<TabItem value="typescript" label="TypeScript">

| これの代わりに | 使うもの |
| --- | --- |
| `Date.now()`、`new Date()` | ありません。TypeScript SDK にはリプレイ安全な時計がないため、時刻を入力として渡すか、`ctx.sideEffect()` で記録します。 |
| `setTimeout` | `ctx.sleep()`、`ctx.condition()` |
| `Math.random()`、`crypto.randomUUID()` | `ctx.sideEffect()` |
| 永続呼び出しに対する `Promise.all()`、`Promise.race()` | `ctx.all()`、`ctx.race()`、`ctx.any()`、`ctx.allSettled()` |

`Promise.all()` や `Promise.race()` で二つ以上の永続呼び出しを待つタスクを、Worker は `ungrouped_concurrent_await` で拒否します。ワークフローコードはサンドボックスなしで動きます。[ワークフローとアクティビティを定義する](../polyglot/typescript.md#define)を参照してください。

</TabItem>
</Tabs>

ワークフローに必要な情報は、入力として渡すか、アクティビティで読み取ります。開いている実行があるワークフローのステップを変更するときは、[実行が開いている間にワークフローを変更する](../features/versioning.md)を参照してください。

コードと履歴を一致させられないとき、Worker は推測で先に進むことはしません。実行は止まり、[合うコードをデプロイする](../features/versioning.md#blocked-run)まで開いたままになります。[リプレイテスト](../testing.md)を使えば、そのようなコードをデプロイ前に見つけられます。

## ログ {#workflow-logging}

通常のログ呼び出しは、ワークフローが再構築されるたびに同じ行を書き込みます。SDK のロガーは最初の一度だけ書き込みます。

| SDK | リプレイを考慮したロガー |
| --- | --- |
| Go | `ctx.Logger()` は、実行とタスクの識別情報が付いた Worker の `*slog.Logger` を返し、リプレイ中のレコードを破棄します。[メトリクスとログ](https://go.durable-workflow.com/sdk/metrics/#Recorder)を参照してください。 |
| PHP | `$context->logger()` は、Server がワークフロータスクを受け付けた後、実行の識別情報を付けて Worker の PSR-3 ロガーに書き込みます。[リプレイ対応のワークフローロギング](https://php.durable-workflow.com/build/workflows-activities/#log-from-workflow-code)を参照してください。 |
| Python | `ctx.logger` はリプレイ中は何も出力せず、実行の識別情報も付けません。[リプレイを考慮したログ](https://python.durable-workflow.com/guides/observing/#log-from-a-workflow)を参照してください。 |
| Rust | `ctx.logger()` は、実行の識別情報を付けてアプリケーションの `tracing` サブスクライバーに書き込みます。[リプレイを認識するワークフローロギング](https://rust.durable-workflow.com/durable_workflow/guide/observing/index.html#log-from-a-workflow)を参照してください。 |
| TypeScript | `ctx.logger` は、実行の識別情報を付けて Worker の `logger` に書き込み、リプレイ中のレコードを破棄します。[ワークフローの ID とログ](../polyglot/typescript.md#identity-and-logging)を参照してください。 |

それでも、Worker がクラッシュすると、行が欠けたり二度現れたりすることがあります。ワークフローがその地点に到達したときに必ず行うべきことは、アクティビティに入れてください。
