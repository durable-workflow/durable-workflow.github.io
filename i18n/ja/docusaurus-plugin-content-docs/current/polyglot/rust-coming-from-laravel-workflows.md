---
sidebar_position: 6
title: Laravel ワークフローからの移行 (Rust)
description: durable-workflow-laravel crate を使って Laravel for Rust のワークフローを Durable Workflow へ移し、各ワークフロー概念を Durable Workflow の対応する機能に対応付けます。
tags:
  - Rust
  - Laravel
  - migration
  - workers
keywords:
  - Laravel for Rust
  - laravel-rust
  - durable-workflow-laravel
  - Rust ワークフローの移行
  - durable-workflow:work
---

# Laravel ワークフローからの移行 (Rust) {#coming-from-laravel-workflows-rust}

Laravel for Rust (`laravel-rust`) には永続ワークフローが含まれています。`#[workflow]` struct の `handle` メソッドは各 `run.step` をストアに記録し、最後に記録したステップから再開します。多くのアプリケーションはこれで足ります。このページは、1つのキュー上のステップ、待機、スリープの並びだけでは足りなくなったときのためのものです。たとえば子ワークフロー、シグナルとクエリ、並列ステップ、continue-as-new、アクティビティのハートビート、バージョン管理、他の言語の Worker、独自の履歴と UI を持つランタイムなどです。

Durable Workflow は同じアプリケーションの中で動きます。`durable-workflow-laravel` crate は、サービスプロバイダー、注入できるエントリーポイント `DurableWorkflow`、`durable-workflow:work` コマンド、テスト用 fake を追加します。ワークフローを1つずつ移す間、両方の種類のワークフローを並行して動かせます。

## 概念の対応 {#concepts-side-by-side}

| Laravel for Rust | Durable Workflow | 補足 |
| --- | --- | --- |
| `#[workflow] impl Checkout { async fn handle(self, run: &Run) }` | `worker.register_typed_workflow("orders.checkout", checkout)` | ワークフロー本体は Server の履歴からリプレイされるため、決定性が必要です。 |
| `run.step("charge card", work)` | `ctx.activity_typed("orders.charge", input)` | アクティビティは、そのタスクキューをポーリングする任意の Worker で、独自のリトライポリシーとタイムアウト (`ActivityOptions`) を持って実行されます。 |
| `Step::tries` / `Step::backoff` / `Step::timeout` | `ActivityOptions::retry_policy`、`start_to_close_timeout`、`schedule_to_close_timeout`、`heartbeat_timeout` | アクティビティはハートビートで進捗を報告し、チェックポイントから再開できます。 |
| `run.sleep(3.days())` | `ctx.sleep(Duration::from_secs(3 * 86_400))` | Server が保持する永続タイマーです。 |
| `run.wait_for::<T>(token)` と `workflow::resume(token, value)` | シグナル。`workflows.signal(id, "approve", value)` を送り、ワークフローでは `ctx.next_signal("approve")` を呼び出します | シグナルはトークンではなく、ワークフロー ID と名前で宛先を指定します。 |
| `run.inbox_for::<T>(token)` と `Inbox::next` | ループ内の `ctx.next_signal(name)`、またはメッセージストリーム (`ctx.message_stream(name)`) | 各呼び出しは次のシグナルを到着順に返します。ワークフローがその呼び出しに到達する前に送られたシグナルも含まれます。 |
| `Wait::resume_url` | `DurableWorkflow::signal_url(id, run_id, name, value, expires)` と `signal_url::routes` | 1 つの実行に 1 つのシグナルを送る署名付きリンクです。`GET` は確認を求め、`POST` はシグナルを 1 回送ります。 |
| `webhook_url` | `DurableWorkflow::signal` または `update` を呼ぶアプリケーションのルート | URL、その認証、その検証は自分で選びます。 |
| `Wait::timeout(5.days())` | `ctx.next_signal("approve").timeout(Duration::from_secs(5 * 86_400))` | Laravel と同じく、期限が過ぎると `None` を返します。 |
| `workflow::cancel(run_id)` | `workflows.cancel(id, Some("reason"))` | 協調キャンセルのスコープも使えます。 |
| `workflow::find(run_id)` / `RunInfo` | `client.describe_workflow(id)`、実行履歴、Waterline | |
| `OnboardUser { .. }.start().await` | `workflows.start("users.onboard", input).await` | `StartOptions` で指定しない限り、設定済みのタスクキューで、生成された ID を使って開始します。 |
| `workflow::fake()` と `assert_started` | `DurableWorkflow::fake(&app)` と `assert_workflow_started` | [fake でテストする](#test-with-the-fake)を参照してください。 |
| `laravel queue:work` が処理を進める | `laravel durable-workflow:work` | Worker は Server をポーリングします。データベースにワークフロー用のテーブルは不要です。 |

### 承認を待つ {#waiting-for-an-approval}

Laravel のワークフローはトークンを待ち、URL から再開します。

```rust
let decision = run.wait::<Decision>();
let approve = decision.resume_url(Decision::Approved)?.to_string();
run.step("email the manager", email(approve)).await?;
let decision = decision.timeout(3.days()).await?;
```

Durable Workflow では、ワークフローがシグナルを待ち、通常のルートがそれを送ります。

```rust
worker.register_typed_workflow("expenses.approve", |ctx, expense: Expense| async move {
    ctx.activity_typed::<_, ()>("expenses.email_manager", expense.clone()).await?;

    let decision = ctx
        .next_signal("decide")
        .timeout(Duration::from_secs(3 * 86_400))
        .await?;

    Ok(decision.is_none())
});
worker.declare_workflow_signals("expenses.approve", &["decide"])?;
```

```rust
async fn decide(
    workflows: Inject<DurableWorkflow>,
    Params(id): Params<String>,
    Json(decision): Json<Decision>,
) -> laravel::Result<StatusCode> {
    workflows.signal(&id, "decide", decision).await?;

    Ok(StatusCode::ACCEPTED)
}
```

### 待機より前に届くシグナル {#signals-before-the-wait}

`ctx.next_signal` は、ワークフローが呼び出しに到達する前に届いたシグナルも返します。メールのアクティビティの実行中に承認が届く場合などです。Laravel の inbox と同様に、各呼び出しはその名前の次のシグナルを到着順に返し、タイムアウトした呼び出しは何も消費しません。Laravel のトークンは、実行がそれを確保した後にしか値を保持しません。Durable Workflow の実行は、開いている間に送られたすべてのシグナルを保持します。

`ctx.wait_signal` は、Rust SDK 6.11.1 以降、タイムアウトなしで同じ動作をします。各シグナル名は `next_signal` と `wait_signal` のどちらか一方で読んでください。`ctx.next_signal` には Rust SDK 4.33.0 以降が必要です。

### メールのリンクから判断を送る {#send-a-signal-from-a-link}

`DurableWorkflow::signal_url` が `resume_url` の代わりになります。固定の引数を持つ 1 つのシグナルを 1 つの実行に送る署名付きリンクを、期限が切れるまで有効な形で作ります。

```rust
let approve = workflows
    .signal_url(workflow.id(), run_id, "decide", Decision::Approved, 3.days())?
    .build()?;
```

`durable_workflow_laravel::signal_url::routes` は、セッションや CSRF トークンを必要とするグループの外に登録してください。署名が認可になるためです。Laravel はワークフロー ID、実行 ID、シグナル名、引数、リクエスト ID、有効期限を `APP_KEY` で署名します。そのため、変更されたリンクや期限切れのリンクには `403` が返ります。

- リンクへの `GET` は確認ページを表示し、何も送りません。リンクを開くメールスキャナーが何かを承認することはありません。ページのボタンがリンクに POST し、それによってシグナルが送られます。
- 同じリンクへの POST はすべて同じリクエスト ID を持つため、Server はシグナルを 1 回だけ記録します。そのため、シグナル URL にはリクエスト ID を重複排除する Server (`capabilities.command_request_keys`、ネイティブ Server 3.9.0 以降) が必要です。それ以外の Server では、POST は `501 Not Implemented` で拒否され、何も送られません。どちらに当たるかは `workflows.signal_urls_supported()` で確認できます。
- 使用済みのリンクは、実行が閉じた後も `202 Accepted` を返し続けます。Server がそのリクエスト ID に対して保存済みの受領結果を返すためです。未使用のリンクは、実行が終了するか、新しい実行として継続された後は `410 Gone` を返します。
- リンクを持っている人は誰でも、期限が切れるまでシグナルを送れ、その引数も読めます。有効期限は短くし、引数に秘密情報を入れないでください。引数は JSON で 2 KiB までです。
- リンクの `signature` クエリパラメーターが認証情報です。リバースプロキシやロードバランサーのアクセスログではマスクしてください。この統合がこれをログに記録することはありません。
- ルートはクライアントの IP アドレスごとに 1 分あたり 30 リクエストまで受け付けます (サインインしたユーザーはユーザーごと)。ロードバランサーやプロキシの背後では、Laravel の信頼済みプロキシ (`MiddlewareConfig::trust_proxies`) を設定して、プロキシではなく各クライアントごとに制限が数えられるようにしてください。

## 得られるもの {#what-you-gain}

- **子ワークフロー**。独自の履歴、リトライ、親クローズポリシー、キャンセルを持ちます。
- **シグナル、クエリ、更新**。データを送り込み、現在の状態を読み出し、検証済みで確認応答のある結果とともに状態を変更します。
- **並列ステップ**。`ctx.parallel`、`join`、`select` を使い、グループごとに失敗ポリシーを設定できます。補償付きの saga も使えます。
- **continue-as-new**。長時間実行やループするワークフロー向けで、履歴サイズの上限を設定できます。
- **ハートビートと確認済みチェックポイント**。長いアクティビティ向けです。
- **バージョン管理**。変更したワークフローコードをデプロイする前に、`ctx.patched` とリプレイテスト (`durable_workflow::testing`) を使います。
- **inbox と outbox のパターン**。メッセージストリームは受信メッセージを順序どおりに運び、副作用は1回だけ記録されます。
- **ポリグロット Worker**。ペイロードは1つの Avro 値スキーマを使うため、同じワークフローから Go、PHP、Python、Rust、TypeScript で書いたアクティビティを呼べます。

## インストール {#install}

Laravel for Rust アプリケーションに Durable Workflow を追加します。

```sh
cargo add durable-workflow-laravel
```

この統合はコア SDK を `durable_workflow_laravel::durable_workflow` として再エクスポートします。`laravel new --rust` で作成したアプリケーションには Laravel for Rust と `derive` を有効にした Serde が含まれています。統合 0.9.0 には Laravel for Rust 0.4.0 が必要です。フレームワークのバージョン要件が `0.3` の場合は `=0.4.0` に変更し、アプリケーションで有効な機能フラグを維持してください。手動で作成したアプリケーションでは、必要な依存関係を追加します。

```sh
cargo add laravel-rust@=0.4.0 --rename laravel
cargo add serde --features derive
```

コア SDK のオプション機能は統合を通じて有効にします。`payload-protection`、`telemetry`、`metrics-prometheus` から選びます。たとえば、`cargo add durable-workflow-laravel --features payload-protection` を実行します。

## プロバイダーを登録する {#register-the-provider}

ワークフロー、アクティビティ、ハンドラーでよく使う型を統合のプレリュードからインポートします。`DurableWorkflowServiceProvider` を登録し、`worker` コールバックでワークフローとアクティビティを追加します。

```rust
use durable_workflow_laravel::prelude::*;

async fn charge(_ctx: ActivityContext, order_id: u64) -> laravel::Result<String> {
    Ok(format!("charged order {order_id}"))
}

fn main() -> std::process::ExitCode {
    laravel::Application::configure()
        .with_providers(|providers| {
            providers.add(DurableWorkflowServiceProvider::new().worker(|mut worker, app| {
                worker.register_typed_workflow("orders.checkout", |ctx, order_id: u64| async move {
                    ctx.activity_typed::<_, String>("orders.charge", order_id).await
                });
                worker.register_typed_laravel_activity("orders.charge", app, charge);
                Ok(worker)
            }));
        })
        .run()
}
```

`register_typed_laravel_activity` は各試行を Laravel アプリケーションのスコープ内で実行します。アクティビティは `laravel::resolve`、データベース、設定を利用できます。動的な JSON ハンドラーには `register_laravel_activity` を使用します。`laravel::Error` は固定メッセージ `Laravel activity failed` を持つ再試行可能な `LaravelActivityError` に変換されます。公開する型とメッセージ、再試行フラグを指定するには `ActivityError` を返します。 ワーカーがアクティビティの実行権を失った場合は、SDK の通常の処理が適用されます。

接続は[すべての SDK で共通の環境変数](./sdk-environment.md)で設定します。`DURABLE_WORKFLOW_SERVER_URL`、`DURABLE_WORKFLOW_NAMESPACE`、`DURABLE_WORKFLOW_TASK_QUEUE` と、認証情報の変数 `DURABLE_WORKFLOW_AUTH_TOKEN`、`DURABLE_WORKFLOW_CLIENT_TOKEN`、`DURABLE_WORKFLOW_WORKER_TOKEN` です。連携機能 0.7.0 以降がこれらの名前を読み取ります。連携機能 0.8.0 以降は `DURABLE_WORKFLOW_AVRO_JSON` も読み取ります。これを有効にすると、Server が Avro JSON ペイロードを広告している場合に、両方のクライアントと Worker が Avro JSON にオプトインします。これらの設定は `DurableWorkflowConfig` セクションになります。アプリケーションのクライアントは Worker トークンを受け取らないため、Web プロセスは Worker の認証情報なしで動かせます。すべての設定とその既定値は [crate の README](https://github.com/durable-workflow/sdk-rust/tree/main/integrations/laravel) にあります。

## ローカル開発 {#local-development}

ターミナルで開発用 Server を起動します。

```sh
dw server:start-dev
```

Laravel アプリケーションを実行し、別のターミナルで Worker を起動します。

```sh
laravel durable-workflow:work
```

`APP_ENV=local` で接続先がループバックアドレスの場合、Durable Workflow の認証情報に
関する 3 つの設定がすべて未設定なら、連携機能は Server の開発用認証情報を使います。
リモートの Server には `DURABLE_WORKFLOW_SERVER_URL` と各プロセスの認証情報を設定します。
認証エラーには接続先、名前空間、確認すべき認証設定が表示されます。

## Worker を実行する {#run-a-worker}

開発中は `laravel` CLI で Worker を実行します。

```sh
laravel durable-workflow:work
laravel durable-workflow:work --queue orders --poll-timeout 10 --worker-id web-1
```

`laravel` CLI がない環境では、Cargo 経由で `cargo run -- durable-workflow:work` を実行します。本番環境では、プロジェクト名が付いたリリースバイナリにコマンドを渡します（例: `./example-app durable-workflow:work`）。

このコマンドは Worker の認証情報で Worker を作成し、`worker` コールバックを実行して Server をポーリングします。Ctrl+C または SIGTERM を受けると、Worker は実行中のタスクを終えてから停止します。ワークフローもアクティビティも登録されていない場合や、同じハンドラー名が2回登録されている場合、コマンドは起動しません。

`durable-workflow:work` はサービスプロバイダー自身が登録するため、crate の名前にかかわらず使えます。一方、ワークフローを開始するコマンドなど、自分で書いた `#[command]` 関数は事情が異なります。Laravel for Rust がこれらを検出するのは、`app` という名前のアプリケーションのライブラリ crate の中だけです。`laravel new` で作成したアプリケーションは最初からこの名前を使っています。ライブラリの名前が異なる場合は、`Cargo.toml` の `[lib]` に `name = "app"` を設定するか、それらのコマンドをコマンド構造体として書き、`commands.add` で登録してください。

## ワークフローを開始して操作する {#start-and-interact}

ハンドラーは `Inject<DurableWorkflow>` を受け取ります。

```rust
use durable_workflow_laravel::{DurableWorkflow, StartOptions};
use laravel::prelude::*;

async fn checkout(workflows: Inject<DurableWorkflow>, Params(order_id): Params<u64>) -> laravel::Result<String> {
    let workflow = workflows
        .start_with("orders.checkout", order_id, StartOptions::new().id(format!("order-{order_id}")))
        .await?;

    Ok(workflow.id().to_owned())
}

async fn approve(workflows: Inject<DurableWorkflow>, Params(id): Params<String>) -> laravel::Result<()> {
    workflows.signal(&id, "approve", ()).await?;
    let status: String = workflows.query(&id, "status", ()).await?;
    let note: String = workflows.update(&id, "note", "gift wrap").await?;

    Ok(())
}

async fn receipt(workflows: Inject<DurableWorkflow>, Params(id): Params<String>) -> laravel::Result<String> {
    let receipt: String = workflows.workflow(id).result().await?;

    Ok(receipt)
}
```

`start` は設定済みのタスクキューと、`orders-checkout-<uuid>` のような生成されたワークフロー ID を使います。`start_with` は ID、タスクキュー、タイムアウトを指定する `StartOptions` を受け取ります。どちらも `WorkflowInstance` を返します。これを使って、シグナル、クエリ、更新、キャンセルを行い、`result::<T>()` で型付きの結果を待てます。`DurableWorkflow::workflow(id)` は既存のワークフロー ID の `WorkflowInstance` を返します。結果の待機は、`start` から得たインスタンスでも `workflow(id)` から得たインスタンスでも使えます。それ以外の操作には、`DurableWorkflow::client()` が返す SDK クライアントを使います。

ジョブやスケジュールされたタスクなどハンドラーの外では、`durable_workflow_laravel::workflows()` で同じエントリーポイントを解決します。

```rust
durable_workflow_laravel::workflows()
    .await?
    .signal("order-42", "approve", ())
    .await?;
```

## fake でテストする {#test-with-the-fake}

`DurableWorkflow::fake(&app)` はコンテナー内のサービスを fake に差し替え、その fake を返します。サービスを使うリクエストやコマンドより前に差し替えてください。

```rust
use durable_workflow_laravel::prelude::{DurableWorkflow, json};
use laravel::testing::prelude::*;


#[laravel::test]
async fn checkout_starts_the_workflow(app: Application) {
    let workflows = DurableWorkflow::fake(&app);
    workflows.set_query_result("order-42", "status", "approved");

    app.post("/api/orders/42/checkout").await.assert_ok();

    workflows
        .assert_workflow_started_with("orders.checkout", json!(42))
        .assert_workflow_started_where("orders.checkout", |started| started.workflow_id == "order-42");
}
```

fake は開始、シグナル、クエリ、更新、結果の待機、キャンセルを記録します。クエリ、更新、結果には、`set_query_result`、`set_update_result`、`set_workflow_result` で設定した値を返します。アサーションは `assert_workflow_started`、`assert_workflow_started_with`、`assert_workflow_started_where`、`assert_workflow_started_times`、`assert_workflow_not_started`、`assert_nothing_started`、`assert_signal_sent`、`assert_signal_sent_with`、`assert_signal_not_sent`、`assert_query_requested`、`assert_query_requested_with`、`assert_update_requested`、`assert_update_requested_with`、`assert_result_requested`、`assert_cancel_requested` です。各アサーションは fake を返すため、アサーションをつなげて書けます。

ワークフローのコード自体は `durable_workflow_laravel::durable_workflow::testing::WorkflowEnvironment` でテストします。これは Server なしでワークフローとアクティビティを実行し、記録された履歴をリプレイします。[オフラインテストとリプレイ](https://rust.durable-workflow.com/durable_workflow/guide/testing/index.html)を参照してください。

## ワークフローを移す {#move-a-workflow-over}

1. Durable Workflow 版を新しいワークフロー型で登録し、新しい開始をそちらへ向けます。
2. 進行中の Laravel の実行は完了させます。両方の種類が並行して動きます。
3. `run.step` のクロージャーをアクティビティに、`run.sleep` を `ctx.sleep` に、トークンと再開 URL をシグナルと独自のルートに置き換えます。
4. テストを `workflow::fake()` から `DurableWorkflow::fake(&app)` へ移します。

## リファレンス {#reference}

- [Rust SDK ガイド](./rust.md)
- [SDK 間のアクティビティオプション](../defining-workflows/activities.md#options)
- [Rust API リファレンス](https://rust.durable-workflow.com/)
- [`durable-workflow-laravel` のソースと README](https://github.com/durable-workflow/sdk-rust/tree/main/integrations/laravel)
