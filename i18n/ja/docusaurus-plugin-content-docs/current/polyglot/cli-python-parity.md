---
title: クライアントと Worker の機能
description: CLI、Go SDK、PHP SDK、Python SDK、Rust SDK、TypeScript SDK のクライアント機能と Worker 機能を比較します。
---

# クライアントと Worker の機能 {#client-and-worker-capabilities}

プロセスが行う処理に合わせてサーフェスを選んでください。`dw` CLI とファーストパーティの Go、PHP、Python、Rust、TypeScript SDK は、v2 コントロールプレーンと Worker の契約を共有していますが、オペレーター、クライアント、Worker の役割は同一ではありません。

既存リンクを維持するため、すべてのクライアントを扱うこのガイドは元の `/docs/polyglot/cli-python-parity/` ルートに置いています。

## 機能の比較 {#capability-comparison}

| 機能 | `dw` CLI | Go SDK | PHP SDK | Python SDK | Rust SDK | TypeScript SDK |
| --- | --- | --- | --- | --- | --- | --- |
| ワークフローのライフサイクル | **対応:** 開始、一覧、検査、待機、キャンセル、終了、アーカイブの運用コマンド。[コマンド](./cli-reference.md#workflow-commands) | **部分対応:** `client` と `Handle` を使った開始 (型付きまたは名前指定)、ワークフロー ID による実行の選択、説明、結果待機、キャンセル、終了。ページイテレーターでワークフローと実行を一覧する。実行のアーカイブはできない。[クライアント](./go.md#client) | **対応:** `Client` と `WorkflowHandle` を使った開始、説明、一覧、結果待機、キャンセル、終了、アーカイブ。[ライフサイクルの根拠](./php.md#lifecycle-updates-schedules-and-visibility) | **対応:** 非同期クライアントで開始、一覧・説明、結果待機、キャンセル、終了、アーカイブ。[ワークフロー操作](./python.md#workflow-operations) | **部分対応:** `Client` と `WorkflowHandle` を使った開始、説明、結果待機、キャンセル、終了。実行のアーカイブはできない。[終了操作](./rust.md#cancel-terminate-and-handle-terminal-outcomes) | **部分対応:** `Client` と `WorkflowHandle` を使った開始、ワークフロー ID による実行の選択、説明、結果待機、キャンセル、キャンセル要求、終了、履歴の読み取り、およびワークフローの一覧。実行のアーカイブはできない。[クライアント](./typescript.md#client) |
| シグナル | **対応:** ワークフロー ID または選択した実行に送信。[コマンド](./cli-reference.md#workflow-commands) | **対応:** 型付きのクライアント送信、保存した準備済みリトライを伴うリクエストキー、signal-with-start、ワークフローでのシグナル待機とハンドラー、ワークフローコードからほかのワークフローへのシグナル。[シグナル](./go.md#signals) | **対応:** クライアントとハンドルの送信メソッド、signal-with-start、Worker のシグナル履歴、およびワークフローコードからほかのワークフローへのシグナル。[PHP API](./php.md#lifecycle-updates-schedules-and-visibility) | **対応:** 非同期クライアントからの送信、signal-with-start、ワークフローのシグナルハンドラー、およびワークフローコードからほかのワークフローへのシグナル。[メッセージ](./python.md#signals-queries-and-updates) | **対応:** クライアントとハンドルの送信、signal-with-start、Worker のシグナル処理、およびワークフローコードからほかのワークフローへのシグナル。[Rust API](https://rust.durable-workflow.com/) | **対応:** リクエストキーを伴うハンドルからの送信、signal-with-start、ワークフローでのシグナル待機とハンドラー、ワークフローコードからほかのワークフローへのシグナル。[シグナル](./typescript.md#signals) |
| クエリ | **対応:** 名前付きの読み取り専用クエリを実行し、構造化出力を返す。[コマンド](./cli-reference.md#workflow-commands) | **対応:** Native Server 3.30.0 以降での型付きクライアントクエリと、リプレイされる Worker のクエリハンドラー。[クエリ](./go.md#queries) | **対応:** クライアントとハンドルのクエリ、および登録した Worker のクエリハンドラー。[PHP API](./php.md#lifecycle-updates-schedules-and-visibility) | **対応:** 非同期クライアントのクエリと、リプレイされる Worker のクエリハンドラー。[メッセージ](./python.md#signals-queries-and-updates) | **対応:** ランタイムディスカバリーがクエリタスク対応を広告する場合、クライアントのクエリとリプレイされる Worker のクエリハンドラー。[Rust API](https://rust.durable-workflow.com/) | **対応:** ハンドルのクエリと、リプレイされる Worker のクエリハンドラー。[クエリ](./typescript.md#queries) |
| 更新 | **対応:** 送信し、受理または完了の結果を待機。[コマンド](./cli-reference.md#workflow-commands) | **対応:** `client.StartUpdate`、準備済み更新、`worker.RegisterUpdate`、`worker.RegisterUpdateValidator` による読み取り専用バリデーター。[更新](./go.md#updates) | **対応:** `updateWorkflow`、`registerUpdate`、および 3.32.0 以降は `#[UpdateValidator]` または `Worker::registerUpdateValidator()` によるバリデーター。[更新バリデーター](./php.md#update-validators) | **対応:** クライアント、ワークフローハンドラー、およびディスカバリーが事前受理契約を広告する場合の同期宣言バリデーター。バリデーターを持つ Worker は未対応ランタイムを拒否する。[メッセージ](./python.md#signals-queries-and-updates) | **対応:** クライアント、ハンドル、Avro ペイロード、登録した Worker の更新ハンドラー、および 4.25.0 以降は `Worker::register_update_validator` によるバリデーター。[更新](./rust.md#workflow-updates) | **対応:** リクエストキー付きのハンドル更新、永続呼び出しを await せずに完了する Worker の更新ハンドラー、検出が同期の更新検証を通知する場合の宣言済みバリデーター。[更新](./typescript.md#updates) |
| スケジュール | **対応:** スケジュールの完全なライフサイクル、バックフィル、監査履歴。[コマンド](./cli-reference.md#schedule-commands) | **対応:** 1.10.0 以降、`Client` と `ScheduleHandle` でスケジュールの完全なライフサイクル、バックフィル、監査履歴を扱える。[スケジュール](./go.md#schedules) | **対応:** `Client` によるスケジュールの完全なライフサイクルと一覧。[PHP API](./php.md#lifecycle-updates-schedules-and-visibility) | **対応:** 完全な非同期スケジュールライフサイクルと監査履歴のページング。[スケジュール](./python.md#schedules) | **対応:** 6.8.0 以降、`Client::create_schedule` と `ScheduleHandle` による完全なスケジュールライフサイクル、バックフィル、監査履歴。[Rust SDK](./rust.md) | **部分対応:** `Client` と `ScheduleHandle` による作成、一覧、説明、更新、一時停止、再開、トリガー、バックフィル、削除。スケジュールの監査履歴は読み取らない。[クライアント](./typescript.md#client) |
| 可視性 | **対応:** ワークフロー・実行の検索、Worker、タスクキュー、履歴、診断 JSON。[コマンド](./cli-reference.md#workflow-commands) | **部分対応:** Go クライアントはページイテレーターでワークフローとあるワークフローの実行を一覧し、選択した実行を説明する。1.21.0 からは実行の履歴と Server ディスカバリーも読み取り、名前空間を管理する。Worker とタスクキューは読み取らないため、それらには CLI またはほかの SDK を使う。[ワークフローの一覧](./go.md#list-workflows)、[実行の履歴](./go.md#run-history)、[名前空間](./go.md#namespaces) | **対応:** フィルタ付きワークフロー一覧、一覧と特定の実行の履歴を遅延取得するイテレーター、名前空間、Worker、タスクキュー。[ページ分割](./php.md#workflow-list-and-history-pages) | **対応：** ワークフロー、スケジュール、名前空間、Worker、キュー、履歴、検索属性のクライアント機能。ワークフロー一覧と明示的な実行の履歴を読む遅延イテレーターを含みます。[ページング](./python.md#workflow-list-and-history-pages) | **部分対応:** フィルタ付きワークフロー一覧と、一覧・特定の実行の履歴を遅延取得するイテレーター、および 6.9.0 以降は名前空間の管理。Worker とタスクキューは読み取らない。[名前空間](./rust.md#namespaces)、[Rust API](https://rust.durable-workflow.com/durable_workflow/struct.Client.html#method.iter_workflow_history) | **部分対応:** 可視性クエリでワークフローを一覧し、実行を説明して履歴を読み取り、Worker セッションも読み取る。0.4.0 以降は名前空間も管理するが、Worker とタスクキューは読み取らない。[ワークフローの一覧](./typescript.md#list-workflows) |
| Worker の実行 | **意図的な相違:** 低レベルの Worker プロトコルコマンドは診断と適合性検証に対応する。`dw` はアプリケーションの Worker ランタイムではない。[Worker コマンド](./cli-reference.md#worker-protocol-commands) | **対応:** `worker` による決定的なワークフロー、アクティビティ、ローカルアクティビティ、クエリ、更新、更新検証のハンドラー。[Go Worker](./go.md#worker) | **対応:** `durable-workflow/sdk` によるリモートのワークフロー、アクティビティ、ローカルアクティビティ、クエリ、更新、更新検証のハンドラー。[PHP Worker](./php.md#run-a-remote-php-worker) | **対応:** 決定的なワークフロー、アクティビティ、ローカルアクティビティ、クエリ、更新、更新検証のハンドラー。[Python Worker](./python.md#worker) | **対応:** ネイティブのワークフロー、アクティビティ、ローカルアクティビティ、クエリ、更新、更新検証のハンドラー。[Rust Worker API](https://rust.durable-workflow.com/) | **対応:** Node.js、Bun、Deno 上で、リプレイされるワークフロー、アクティビティ、ローカルアクティビティ、クエリ、更新、更新検証のハンドラー。[TypeScript Worker](./typescript.md#worker) |

**対応**は、指定した現行リリースのサーフェスがその機能を公開することを意味します。**部分対応**は、機能の一部を公開し、欠けている部分を明記していることを意味します。**意図的な相違**は意図的なスコープ境界です。**未対応**は明示的な現在の不足であり、暗黙の約束ではありません。機能がネゴシエーションした Worker プロトコルに依存する場合、ランタイムのプロトコルディスカバリーが引き続き正本です。

## 製品サーフェスごとの根拠 {#evidence-by-product-surface}

### CLI {#cli}

[CLI の概要](./cli.mdx)は、インストール、プロファイル、構造化出力、終了動作を定義します。[コマンドリファレンス](./cli-reference.md)は、ライフサイクル、メッセージ、スケジュール、可視性、意図的に SDK の Worker ループとは異なる低レベルの Worker プロトコルコマンドを含む、完全な運用サーフェスです。

### Go SDK {#go-sdk}

Go SDK の `client` パッケージは、型付きまたは名前指定のワークフローを開始し、ワークフロー ID で実行を選択し、ワークフローとあるワークフローの実行を一覧し、実行を説明し、結果を待機し、シグナル、signal-with-start、クエリ、更新、キャンセル、終了を送信します。準備済みのシグナルと更新は保存して、別のプロセスからリトライできます。`worker` パッケージは、ワークフロー、アクティビティ、クエリ、更新、更新検証のハンドラーを実行します。クライアントはスケジュールを管理し、1.21.0 からは実行の履歴と Server ディスカバリーの読み取り、および名前空間の管理も行います。[Go SDK ガイド](./go.md)と [Go API リファレンス](https://pkg.go.dev/go.durable-workflow.com/sdk)を参照してください。

### PHP SDK {#php-sdk}

固定された PHP SDK はフレームワークに依存しないクライアント API とリモート Worker API を公開します。現在の公開サーフェスには、ワークフローのライフサイクルと結果ハンドル、シグナル、クエリ、更新、スケジュール、ワークフローのフィルタリング・履歴、名前空間、Worker、タスクキューの可視性、登録したワークフロー、アクティビティ、クエリ、更新、更新検証のハンドラーを含みます。[PHP SDK ガイド](./php.md)と生成された [PHP API リファレンス](https://php.durable-workflow.com/api/)を参照してください。

### Python SDK {#python-sdk}

Python SDK は非同期のコントロールプレーンクライアントと、決定的なワークフロー・アクティビティ Worker を組み合わせます。ガイドは[クライアント操作](./python.md#client-api-reference)、[メッセージハンドラー](./python.md#signals-queries-and-updates)、[Worker の実行](./python.md#worker)、[スケジュール管理](./python.md#schedules)を公開します。生成された [Python API リファレンス](https://python.durable-workflow.com/)には正確なシグネチャと結果型があります。

### Rust SDK {#rust-sdk}

公開済みの Rust SDK は、コントロールプレーンと選択した実行のライフサイクル操作、シグナル、リプレイされるクエリ、更新、ネイティブのワークフロー・アクティビティ Worker を提供します。`Client::iter_workflows` と `Client::iter_workflow_history` は一覧と特定の実行の履歴を遅延取得します。更新 API には `Client::update_workflow`、`WorkflowHandle::update`、`Worker::register_update` とその Avro 値版があり、`Worker::register_update_validator` でバリデーターを宣言します。6.8.0 から、`Client::create_schedule` と `ScheduleHandle` でスケジュールを管理します。6.9.0 から、`Client::create_namespace` と関連メソッドで名前空間を管理します。[Rust SDK ガイド](./rust.md)と生成済みの [Rust API リファレンス](https://rust.durable-workflow.com/)を参照してください。

### TypeScript SDK {#typescript-sdk}

TypeScript SDK の `Client` は、ワークフローを開始し、一覧を取得し、signal-with-start の有無にかかわらずシグナルを送り、メッセージストリームに追加し、クエリと更新を行い、実行の説明を取得し、結果と履歴を読み取り、キャンセルまたはキャンセル要求を行い、強制終了し、実行を redrive・修復し、スケジュールと名前空間を管理します。`Worker` は、ワークフローをリプレイされる `async` 関数として実行し、アクティビティ、ローカルアクティビティ、Worker セッション、クエリ、更新、更新バリデーターを扱います。クライアントは Cloudflare Workers やブラウザーでも動作します。スケジュールの監査履歴は含まれません。[TypeScript SDK ガイド](./typescript.md)と、生成された [TypeScript API リファレンス](https://typescript.durable-workflow.com/)を参照してください。

## 共通契約の根拠 {#shared-contract-evidence}

6つの製品はすべて、同じバージョン付き HTTP+JSON コントロールプレーンと公開ペイロードエンベロープを対象にします。根拠は何を証明するかで分かれます。

- [機能インデックス](/docs/capabilities/)は正確な成果物の最低バージョンと現在の対応範囲を記録します。
- [プラットフォーム適合性スイート](/docs/platform-conformance/)はクライアント間と Worker 間のランタイムシナリオを記録します。
- CLI と Python のリポジトリは、現在意味上のリクエスト本文をバイト単位で比較する操作について、共有リクエストフィクスチャを保持します。
- Go、PHP、Rust、TypeScript の公開 API リファレンスとリリーステストが、上記の追加対応メソッドの根拠になります。

2つのリポジトリに共有フィクスチャが存在しても、ほかの SDK にその操作がないことを意味しません。逆に、共通のエンドポイントがあっても、すべての製品が同じオペレーターや Worker の役割を公開するとは限りません。

## クライアントサーフェスの追加と拡張 {#adding-or-extending-a-client-surface}

新しい CLI または SDK 操作を追加する際は、次を守ってください。

1. パス、メソッド、意味上のフィールド、ペイロードエンベロープ、エラー結果を言語に依存させない。
2. 参加するすべてのクライアントまたは Worker に、リクエストとランタイムの根拠を追加する。
3. 意図的に異なる構文や役割の境界を文書化する。
4. 未対応の製品を明示する。
5. 言語固有のシリアライズ、ファイルパス、クラス名、エラー構造を公開契約の不具合として扱う。
