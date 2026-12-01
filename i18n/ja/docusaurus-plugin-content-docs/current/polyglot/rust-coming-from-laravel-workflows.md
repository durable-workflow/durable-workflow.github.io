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
  - cargo artisan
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
| `run.wait_for::<T>(token)` と `workflow::resume(token, value)` | シグナル。`workflows.signal(id, "approve", value)` を送り、ワークフローでは `ctx.signals("approve")` を `wait_condition!` で待ちます | シグナルはトークンではなく、ワークフロー ID と名前で宛先を指定します。 |
| `run.inbox_for::<T>(token)` と `Inbox::next` | `ctx.signals(name)` で読む繰り返しのシグナル、またはメッセージストリーム (`ctx.message_stream(name)`) | どちらもすべての値を到着順に保持します。 |
| `Wait::resume_url` / `webhook_url` | `DurableWorkflow::signal` または `update` を呼ぶアプリケーションのルート | URL、その認証、その検証は自分で選びます。 |
| `Wait::timeout(5.days())` | `wait_condition!(ctx, "approved", timeout: Duration::from_secs(5 * 86_400), ...)` | `None` ではなく `ConditionWaitResult::TimedOut` を返します。 |
| `workflow::cancel(run_id)` | `workflows.cancel(id, Some("reason"))` | 協調キャンセルのスコープも使えます。 |
| `workflow::find(run_id)` / `RunInfo` | `client.describe_workflow(id)`、実行履歴、Waterline | |
| `OnboardUser { .. }.start().await` | `workflows.start("users.onboard", input).await` | `StartOptions` で指定しない限り、設定済みのタスクキューで、生成された ID を使って開始します。 |
| `workflow::fake()` と `assert_started` | `DurableWorkflow::fake(&app)` と `assert_workflow_started` | [fake でテストする](#test-with-the-fake)を参照してください。 |
| `cargo artisan queue:work` が処理を進める | `cargo artisan durable-workflow:work` | Worker は Server をポーリングします。データベースにワークフロー用のテーブルは不要です。 |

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

    let signals = ctx.clone();
    let outcome = wait_condition!(
        ctx,
        "decision",
        timeout: Duration::from_secs(3 * 86_400),
        move || Ok(!signals.signals("decide")?.is_empty()),
    )
    .await?;

    Ok(outcome.is_timed_out())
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

`ctx.wait_signal` は、待機を開始した後に配信されたシグナルを待ちます。前のアクティビティの実行中に承認が届く場合のように、シグナルがそれより前に届くことがあります。その場合は、上の例のように `wait_condition!` で `ctx.signals(..)` を待ってください。`ctx.signals(name)` は実行が受け取ったその名前のシグナルをすべて返すため、条件は待機前に配信されたシグナルも参照できます。

## 得られるもの {#what-you-gain}

- **子ワークフロー**。独自の履歴、リトライ、親クローズポリシー、キャンセルを持ちます。
- **シグナル、クエリ、更新**。データを送り込み、現在の状態を読み出し、検証済みで確認応答のある結果とともに状態を変更します。
- **並列ステップ**。`ctx.parallel`、`join`、`select` を使い、グループごとに失敗ポリシーを設定できます。補償付きの saga も使えます。
- **continue-as-new**。長時間実行やループするワークフロー向けで、履歴サイズの上限を設定できます。
- **ハートビートと確認済みチェックポイント**。長いアクティビティ向けです。
- **バージョン管理**。変更したワークフローコードをデプロイする前に、`ctx.patched` とリプレイテスト (`durable_workflow::testing`) を使います。
- **inbox と outbox のパターン**。メッセージストリームは受信メッセージを順序どおりに運び、副作用は1回だけ記録されます。inbox と outbox のパターンは Durable Workflow で生まれました ([durable-workflow/workflow#309](https://github.com/durable-workflow/workflow/pull/309) と [#311](https://github.com/durable-workflow/workflow/pull/311)、2026年2月)。
- **ポリグロット Worker**。ペイロードは1つの Avro 値スキーマを使うため、同じワークフローから PHP、Python、Rust で書いたアクティビティを呼べます。
- **専用のランタイム**。セルフホストの [Server](./server.md) または Durable Workflow Cloud が履歴、タイマー、タスクキューを保持し、**Waterline** がすべての実行とその履歴、失敗を表示します。

## インストール {#install}

Laravel for Rust アプリケーションに crate を追加します。

```toml
[dependencies]
# Until durable-workflow-laravel is on crates.io, take both Durable Workflow
# crates from its release tag, so they share one durable-workflow package.
# Laravel for Rust needs a newer compiler, so skip the core crate's default
# Rust 1.86 dependency pin, as the integration does.
durable-workflow = { git = "https://github.com/durable-workflow/sdk-rust", tag = "durable-workflow-laravel-0.1.0", default-features = false }
durable-workflow-laravel = { git = "https://github.com/durable-workflow/sdk-rust", tag = "durable-workflow-laravel-0.1.0" }
laravel = { package = "laravel-rust", version = "=0.1.2" }
```

## プロバイダーを登録する {#register-the-provider}

ワークフローとアクティビティのコードはコアの `durable-workflow` crate の型とマクロを使うため、アプリケーションはこの crate にも依存します。Laravel for Rust の API はどのマイナーリリースでも変わる可能性があるため、この統合は `laravel-rust` の特定の1リリースに固定しています。必要な Rust の最小バージョンは Laravel for Rust と同じです。

`DurableWorkflowServiceProvider` を登録し、その `worker` コールバックでワークフローとアクティビティを追加します。

```rust
use durable_workflow_laravel::DurableWorkflowServiceProvider;

fn main() -> std::process::ExitCode {
    laravel::Application::configure()
        .with_providers(|providers| {
            providers.add(DurableWorkflowServiceProvider::new().worker(|mut worker, _app| {
                worker.register_typed_workflow("orders.checkout", |ctx, order_id: u64| async move {
                    ctx.activity_typed::<_, String>("orders.charge", order_id).await
                });
                worker.register_typed_activity("orders.charge", |_ctx, order_id: u64| async move {
                    Ok(format!("charged order {order_id}"))
                });
                Ok(worker)
            }));
        })
        .run()
}
```

`worker` コールバックは、`durable-workflow:work` が実行する `durable_workflow::Worker` を受け取ります。そのため、ワークフロー、アクティビティ、クエリ、更新を登録し、任意の Worker オプションを設定できます。`Application` も受け取ります。アクティビティは Laravel のリクエストコンテキストの外で実行されます。Laravel のサービスが必要なアクティビティは、本体を `app.scope(..)` の中で実行します。

接続は `DURABLE_WORKFLOW_RUNTIME_URL`、`DURABLE_WORKFLOW_NAMESPACE`、`DURABLE_WORKFLOW_TASK_QUEUE` と、認証情報の変数 `DURABLE_WORKFLOW_TOKEN`、`DURABLE_WORKFLOW_CLIENT_TOKEN`、`DURABLE_WORKFLOW_WORKER_TOKEN` で設定します。これらの設定は `DurableWorkflowConfig` セクションになります。アプリケーションのクライアントは Worker トークンを受け取らないため、Web プロセスは Worker の認証情報なしで動かせます。すべての設定とその既定値は [crate の README](https://github.com/durable-workflow/sdk-rust/tree/main/integrations/laravel) にあります。

## Worker を実行する {#run-a-worker}

```sh
cargo artisan durable-workflow:work
cargo artisan durable-workflow:work --queue orders --poll-timeout 10 --worker-id web-1
```

このコマンドは Worker の認証情報で Worker を作成し、`worker` コールバックを実行して Server をポーリングします。Ctrl+C または SIGTERM を受けると、Worker は実行中のタスクを終えてから停止します。ワークフローもアクティビティも登録されていない場合や、同じハンドラー名が2回登録されている場合、コマンドは起動しません。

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
use durable_workflow_laravel::DurableWorkflow;
use laravel::testing::prelude::*;
use serde_json::json;

#[laravel::test]
async fn checkout_starts_the_workflow(app: Application) {
    let workflows = DurableWorkflow::fake(&app);
    workflows.set_query_result("order-42", "status", "approved");

    app.post("/api/orders/42/checkout").await.assert_ok();

    workflows
        .assert_workflow_started_with("orders.checkout", 42)
        .assert_workflow_started_where("orders.checkout", |started| started.workflow_id == "order-42");
}
```

fake は開始、シグナル、クエリ、更新、結果の待機、キャンセルを記録します。クエリ、更新、結果には、`set_query_result`、`set_update_result`、`set_workflow_result` で設定した値を返します。アサーションは `assert_workflow_started`、`assert_workflow_started_with`、`assert_workflow_started_where`、`assert_workflow_started_times`、`assert_workflow_not_started`、`assert_nothing_started`、`assert_signal_sent`、`assert_signal_sent_with`、`assert_signal_not_sent`、`assert_query_requested`、`assert_query_requested_with`、`assert_update_requested`、`assert_update_requested_with`、`assert_result_requested`、`assert_cancel_requested` です。各アサーションは fake を返すため、アサーションをつなげて書けます。

ワークフローのコード自体は `durable_workflow::testing::WorkflowEnvironment` でテストします。これは Server なしでワークフローとアクティビティを実行し、記録された履歴をリプレイします。[オフラインテストとリプレイ](./rust.md#offline-testing-and-replay)を参照してください。

## ワークフローを移す {#move-a-workflow-over}

1. Durable Workflow 版を新しいワークフロー型で登録し、新しい開始をそちらへ向けます。
2. 進行中の Laravel の実行は完了させます。両方の種類が並行して動きます。
3. `run.step` のクロージャーをアクティビティに、`run.sleep` を `ctx.sleep` に、トークンと再開 URL をシグナルと独自のルートに置き換えます。
4. テストを `workflow::fake()` から `DurableWorkflow::fake(&app)` へ移します。

## リファレンス {#reference}

- [Rust SDK ガイド](./rust.md)
- [Rust API リファレンス](https://rust.durable-workflow.com/)
- [`durable-workflow-laravel` のソースと README](https://github.com/durable-workflow/sdk-rust/tree/main/integrations/laravel)
