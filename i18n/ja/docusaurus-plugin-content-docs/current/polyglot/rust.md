---
sidebar_position: 5
title: Rust SDK
description: Rust SDK をインストールして Worker を実行し、ほかの言語との違いを確認します。
tags:
  - Rust
  - SDK
  - workers
  - polyglot
keywords:
  - sample-app
  - Rust SDK
  - durable-workflow crate
  - Rust Worker
  - crates.io
---

# Rust SDK {#rust-sdk}

初めての場合は、先に[クイックスタート](/docs/quickstart/#choose-one-language)と [2 つ目のワークフロー](/docs/second-workflow/)を Rust で進めてください。このページでは、実際のサービスで使える Worker の完全な例と、Rust で異なる点を説明します。ガイド全体と、すべての型とメソッドは [Rust ドキュメント](https://rust.durable-workflow.com/)にあります。

Laravel for Rust のワークフローを使ったことがある場合は、[Laravel ワークフローからの移行 (Rust)](./rust-coming-from-laravel-workflows.md)を参照してください。

## インストール {#install}

```bash
%%artifact.rustCargoAddCommand%%
```

この SDK には Rust 1.89 以降が必要です。下の例では、`macros`、`rt-multi-thread`、`time` の各 feature を有効にした `tokio` と、`derive` を有効にした `serde` も必要です。

## 接続して Worker を実行する {#worker}

SDK 自体は環境変数を読み取りません。[すべての SDK で共通の名前](./sdk-environment.md)を使い、プログラムの中で読み取ってください。

```rust title="src/main.rs"
use std::{env, time::Duration};

use durable_workflow::{
    ActivityOptions, ActivityRetryPolicy, Client, Error, Result, Worker, WorkflowResultOptions,
    WorkflowStartOptions, json,
};
use serde::{Deserialize, Serialize};

#[derive(Serialize, Deserialize)]
struct Order {
    order_id: String,
}

#[tokio::main]
async fn main() -> Result<()> {
    let url = env::var("DURABLE_WORKFLOW_SERVER_URL")
        .unwrap_or_else(|_| "http://localhost:8080".to_string());
    let namespace =
        env::var("DURABLE_WORKFLOW_NAMESPACE").unwrap_or_else(|_| "default".to_string());
    let client = Client::builder(url)
        .token(env::var("DURABLE_WORKFLOW_AUTH_TOKEN").ok())
        .namespace(namespace)
        .build()?;

    if env::args().nth(1).as_deref() == Some("start") {
        let handle = client
            .start_workflow_with_options(
                "orders.process",
                "orders",
                "order-1042",
                WorkflowStartOptions::new().execution_timeout_seconds(3600),
                json!([{"order_id": "order-1042"}]),
            )
            .await?;
        let result = handle.result(WorkflowResultOptions::default()).await?;
        println!("{result}");
        return Ok(());
    }

    let mut worker = Worker::new(client, "orders");
    worker.register_typed_workflow("orders.process", |ctx, order: Order| async move {
        let options = ActivityOptions::new()
            .start_to_close_timeout(Duration::from_secs(30))
            .retry_policy(
                ActivityRetryPolicy::new(5).backoff_intervals([Duration::from_secs(2)]),
            );
        ctx.activity_with_options("orders.ship", options, json!([order]))
            .await
    });
    worker.register_typed_activity("orders.ship", |_ctx, order: Order| async move {
        let label = tokio::task::spawn_blocking(move || format!("label for {}", order.order_id))
            .await
            .map_err(|error| Error::activity_handler(error.to_string()))?;
        Ok(label)
    });
    worker.run_until(durable_workflow::stop_signal()).await
}
```

`cargo run` で Worker が起動します。`cargo run -- start` は注文を開始し、その結果を待ちます。

- **型：** `register_typed_workflow` と `register_typed_activity` は、入力を独自の型に変換します。記録された入力が型に合わない場合、実行は開いたまま、コードが修正されるのを待ちます。
- **同時に実行される数：** 既定では、ワークフロータスクが 10 個、アクティビティが 10 個です。
- **停止：** `stop_signal()` を使うと、Worker は SIGTERM または Ctrl+C を受けた時点で新しいタスクの受け付けをやめ、実行中のタスクが終わるまで 25 秒間待ちます。コンテナが強制終了されるまでの時間は、これより少し長くしてください。`run()` の場合、実行中のアクティビティは途中で打ち切られます。

## Rust で異なる点 {#differences}

### リプレイできるコード {#rust-determinism-rules}

再起動すると、Worker は記録済みの結果を使って、ワークフローを最初からもう一度実行します。このとき、同じステップを同じ順序でたどる必要があります。ワークフローの中では、次のように書きます。

| これの代わりに | これを使う |
| --- | --- |
| `SystemTime::now()`, `Utc::now()` | `ctx.replay_now()` |
| `Uuid::new_v4()`, `rand` | `ctx.uuid_v4()`, `ctx.side_effect(…)` |
| `tokio::time::sleep` | `ctx.sleep(…)` |
| `tokio::join!`, `tokio::spawn` | `ctx.parallel(…)` |
| `tokio::select!` | `ctx.select(…)`, `ctx.select_keyed(…)` |
| ステップを開始する `HashMap` のループ | `BTreeMap`、またはソート済みのキー |
| HTTP、ファイル、データベース | アクティビティ |

開いている実行があるワークフローのステップを変更する前に、[実行が開いている間にワークフローを変更する](../features/versioning.md)を読んでください。

### スレッドをブロックするコード {#blocking-code}

アクティビティは Tokio 上で動きます。長い計算やブロックするライブラリがあると、Worker のほかのタスクも、ハートビートも止まります。例のように、`tokio::task::spawn_blocking` の中で実行してください。

### PHP から届く空のリスト {#empty-php-arrays}

PHP は、空のリストと空のマップを区別できません。型が `HashMap` または `BTreeMap` であれば、SDK は空のリストを空のマップとして受け付けます。

### 古い Server を使う場合 {#older-server}

SDK は Worker プロトコルのバージョン 1.20 を使います。1.19 にしか対応していない Server では、クライアントのビルダーの `worker_protocol_version` に `WorkerProtocolVersion::V119` を指定します。

## Rust ドキュメントで詳しく知る {#more}

| 知りたいこと | ページ |
| --- | --- |
| シグナルと更新を送り、独自の型で読み取る方法 | [Messages](https://rust.durable-workflow.com/durable_workflow/guide/messages/index.html) |
| リトライと、複数の引数を取るアクティビティ | [Activities](https://rust.durable-workflow.com/durable_workflow/guide/activities/index.html) |
| 独自のエラー型と、ワークフローが読み取れる原因 | [Errors](https://rust.durable-workflow.com/durable_workflow/guide/errors/index.html) |
| Worker の上限 | [Workers](https://rust.durable-workflow.com/durable_workflow/guide/workers/index.html#how-many-tasks-run-at-once) |
| ログ、メトリクス、すべてのタスクの前後で実行するコード | [Observing](https://rust.durable-workflow.com/durable_workflow/guide/observing/index.html) |
| 実行の検索、履歴の読み取り、名前空間の管理 | [Operations](https://rust.durable-workflow.com/durable_workflow/guide/operations/index.html) |
| ワークフロー内の時刻 | [Versioning](https://rust.durable-workflow.com/durable_workflow/guide/versioning/index.html#the-time-in-a-workflow) |
| Server なしでワークフローをテストし、記録された実行をリプレイする方法 | [Testing](https://rust.durable-workflow.com/durable_workflow/guide/testing/index.html) |

シグナル、タイマー、子ワークフローなど、どの言語でも同じように動く機能は、[ワークフローの作成](../defining-workflows/workflows.md)で Rust の例とともに説明しています。

## 古いメジャーバージョンからアップグレードする {#upgrade}

[5 から 6 への移行](https://github.com/durable-workflow/sdk-rust/blob/main/docs/migrate-5-to-6.md)と [4 から 5 への移行](https://github.com/durable-workflow/sdk-rust/blob/main/docs/migrate-4-to-5.md)を参照してください。

## Sample App を試す {#try-the-sample-app}

[`rust-axum`](https://github.com/durable-workflow/sample-app/tree/main/apps/rust-axum) は axum のアプリ、[`rust-laravel`](https://github.com/durable-workflow/sample-app/tree/main/apps/rust-laravel) は Laravel for Rust のアプリです。Sample App をクローンしたディレクトリで、次を実行します。

```bash
scripts/dev rust-axum
```
