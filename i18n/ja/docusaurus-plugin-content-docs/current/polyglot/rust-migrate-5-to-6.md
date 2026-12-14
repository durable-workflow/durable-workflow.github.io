---
title: Rust SDK 5 から 6 への移行
description: Rust SDK 6 に合わせて、Rust 1.89、Box 化された Error のペイロード、TransportError、non-exhaustive な型、オプションのビルダーに対応するよう Rust SDK 5 のコードを更新します。
---

Rust SDK 6.0.0 は、以後の 6.x リリースが新たなメジャーバージョンなしで型を拡張できるように、一部の公開型の形を変更します。ワークフローのリプレイ方法、書き込むペイロード、Server に送る内容は変わりません。6.0.0 の Worker は 5.x が書いた履歴をリプレイでき、5.x も 6.0.0 が書いた履歴をリプレイできるため、ローリングアップグレード中は両方を同じフリートで実行できます。

`durable-workflow` をメジャーバージョン 6 に更新し、コードに必要な以下の変更を行います。それぞれの箇所はコンパイラーが指摘します。

## Rust 1.89 以降 {#rust-189-or-newer}

サポートする Rust の最小バージョンは 1.89 です。`msrv-1-86` フィーチャーは削除されました。マニフェストに `features = ["msrv-1-86"]` がある場合は削除してください。SDK はアプリケーションに対して `uuid`、`icu_*`、`yoke-derive`、`bon` の正確なバージョンを強制しなくなりました。

## Box 化された `Error` のペイロード {#boxed-error-payloads}

`durable_workflow::Error` は 440 バイトから 120 バイトになったため、SDK の `Result` を返す関数で Clippy の `result_large_err` lint が発生しなくなりました。次のバリアントは、以前と同じペイロード型の `Box` を保持します。

- `ActivityFailed`、`ActivityTaskRejected`、`CancellationScopeRequested`、
  `ChildWorkflowFailed`、`CooperativeCancellationRequested`
- `PayloadTypeMismatch`、`Protocol`、`QueryFailed`、`UpdateStillPending`
- `WorkflowCancelled`、`WorkflowCommandRejected`、`WorkflowFailed`、
  `WorkflowTerminated`、`WorkflowTimedOut`
- `WorkflowTaskCompletionTooLarge`、`WorkflowTaskHistoryLimitExceeded`

`UnrecognizedUpdateOutcome::receipt` は `Box<serde_json::Value>` です。

バリアントにマッチし、束縛を通じて読み取るコードは変更なしでコンパイルできます。

```rust
match error {
    Error::ActivityFailed(failure) => eprintln!("{}", failure.reason),
    _ => {}
}
```

| バージョン 5 | バージョン 6 |
| --- | --- |
| エラーを構築する `Error::WorkflowFailed(outcome)` | `Error::WorkflowFailed(Box::new(outcome))` |
| ペイロードを取り出す `let failure: ActivityFailure = failure;` | `let failure: ActivityFailure = *failure;` |
| `Error::ActivityFailed(ActivityFailure { kind, .. })` | `Error::ActivityFailed(failure)` の後に `failure.kind` |

この SDK のためだけに `clippy::result_large_err` を許可していた場合は、この lint を再び有効にできます。

## `Error::Transport` は `TransportError` を保持 {#error-transport-carries-transporterror}

`Error::Transport` は `reqwest::Error` ではなく `durable_workflow::TransportError` を保持するため、HTTP クライアントは SDK の API に含まれなくなりました。`TransportError` は `is_timeout()`、`is_connect()`、`is_request()`、`is_body()`、`is_decode()` を引き続き提供します。さらに `Option<u16>` を返す `status()` と、`Option<&str>` を返す `url()` が追加されました。表示されるのは HTTP クライアントのメッセージで、`source()` は接続失敗など、そのエラー自身の原因です。そのため、エラーチェーンを出力するツールは各メッセージを一度だけ表示します。`error.source()` を `reqwest::Error` にダウンキャストしていたコードは、代わりに上記のメソッドを呼び出してください。

`From<reqwest::Error> for durable_workflow::Error` は削除されました。独自のコードで `?` を使って `reqwest::Error` を SDK のエラーに変換していた場合は、代わりにアプリケーションのエラー型に変換してください。

## non-exhaustive な型 {#non-exhaustive-types}

Server がフィールドや種類を追加したときに拡張される型は、`#[non_exhaustive]` になりました。

- **列挙型。** SDK の外部での `match` にはワイルドカードのアームが必要です。対象は、Server が拡張する種類、結果、モードで、たとえば
  `ActivityFailureKind`、`ChildWorkflowFailureKind`、`WorkflowTerminalKind`、
  `ParentClosePolicy`、`WorkerPollOutcome`、`SearchAttributeValue`、
  `WorkflowCommandKind`、`NexusOperationMode`、`NexusWaitFor` があります。
- **SDK が返すタスク、結果、失敗。** フィールドは以前と同じように読み取れます。構造体パターンには `..` を追加してください。例として `WorkflowTask`、
  `ActivityTask`、`QueryTask`、`WorkflowDescription`、`HistoryEvent`、
  `ActivityFailure`、`WorkflowTerminalOutcome`、`Poll*Response` 型があります。
  独自のテストでスタブを作るには、`WorkflowTask::new`、
  `ActivityTask::new`、`QueryTask::new`、`ActivityFailure::new`、
  `CancellationRequest::new` を使い、その後で他のフィールドを代入します。
- **オプション。** 構造体リテラルを書く代わりに、`new()` または `Default::default()` とビルダーメソッドで構築するか、フィールドを代入します。対象は `ActivityOptions`、`ActivityRetryPolicy`、
  `ChildWorkflowOptions`、`ChildWorkflowRetryPolicy`、`ContinueAsNewOptions`、
  `CooperativeCancellationOptions`、`LocalActivityOptions`、
  `NexusServiceOptions`、`WorkerRetryPolicy`、`WorkflowCommandOptions`、
  `WorkflowResultOptions`、`WorkflowStartOptions` です。

```rust
// Version 5
let wait = WorkflowResultOptions {
    poll_interval: Duration::from_millis(100),
    timeout: Duration::from_secs(10),
};

// Version 6
let wait = WorkflowResultOptions::new()
    .poll_interval(Duration::from_millis(100))
    .timeout(Duration::from_secs(10));
```

`AvroValue`、`ConditionWaitResult`、`SelectionKey`、`ParallelSettledResult`、
および `PayloadEnvelope` や `ActivityError` のように自分で構築する入力型は、exhaustive のままです。

## Laravel 連携機能 0.8.0 {#laravel-integration-080}

`durable-workflow-laravel` 0.8.0 には `durable-workflow` 6 が必要です。

- `DurableWorkflowConfig::avro_json` は `DURABLE_WORKFLOW_AVRO_JSON`
  から読み取られ、既定ではオフです。有効にすると、Server が Avro JSON ペイロードを広告している場合に、両方のクライアントと Worker が Avro JSON にオプトインします。
- `DurableWorkflowConfig` は `#[non_exhaustive]` です。
  `DurableWorkflowConfig::default()` または `DurableWorkflowConfig::from_env` から始めて、フィールドを代入してください。
- `Error::Runtime::sdk_error` は `Box<durable_workflow::Error>` です。
  `Error::sdk()` は引き続き `Option<&durable_workflow::Error>` を返します。
