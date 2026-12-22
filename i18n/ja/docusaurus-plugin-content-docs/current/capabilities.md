---
sidebar_position: 2
title: 機能索引
description: Go、PHP、Python、Rust、TypeScript 向けの、Durable Workflow サービスモードのチャネル、SDK の最低対応版、プロトコル契約、機能の索引。
tags:
  - capabilities
  - compatibility
  - polyglot
keywords:
  - Durable Workflow の機能
  - Go PHP Python Rust TypeScript SDK
  - Go SDK v1
  - ワークフローエンジンの機能比較
  - 正確な最低対応版
---

# 機能索引 {#capability-index}

これは Durable Workflow の機能索引です。
Durable Workflow はサービスモードで動作します。セルフホストの Server が永続状態を所有し、サポートされる任意の言語の Worker が HTTP で Server に接続します。

## サポートするインストール可能なチャネル {#supported-installable-channels}

成果物の正確な識別情報は、この機能概要ではなく、パッケージレジストリとリリースメタデータが管理します。

| インターフェース | サポートするチャネル | この索引での役割 |
| --- | --- | --- |
| Server | 安定版（3.x） | v2 コントロールプレーン・Worker プロトコル向けの、セルフホストのネイティブランタイム。 |
| CLI | 安定版（2.x） | 機械可読な運用・診断クライアント。 |
| Go SDK | 安定版（v1） | セルフホストのネイティブ Server 向けの、サービスモードの `go.durable-workflow.com/sdk` クライアントとワークフロー・アクティビティ Worker。Go 1.26 または 1.27 が必要です。 |
| PHP SDK | 安定版（3.x） | フレームワークに依存しないサービスモードのクライアントと Worker。Laravel と Symfony 向けのブリッジを備えます。 |
| Python SDK | 安定版（2.x） | サービスモードのクライアントと Worker。 |
| Rust SDK | 安定版（6.x） | サービスモードのクライアントと Worker。 |
| TypeScript SDK | 安定版（0.4） | サービスモードの `@durable-workflow/sdk` クライアントと、ワークフロー・アクティビティ Worker。Node.js 22.18 以降、Bun、Deno のいずれかが必要です。クライアントは Cloudflare Workers やブラウザーでも動作します。 |
| Waterline | Server に組み込み | 3.52.1 から Server に組み込まれた運用 UI で、既定では無効です。`durableworkflow/waterline` サービスイメージは非推奨で、セキュリティ修正は 2027-06-30 までです。[移行ガイド](/docs/waterline-migration/)を参照してください。 |

Go、PHP、Python、Rust、TypeScript は、安定版のファーストパーティ・サービスモード SDK の五言語です。安定した文字列の型名、一つの永続コマンド・履歴モデル、コントロールプレーンバージョン `2`、Worker プロトコルのメジャー `1`、公開ペイロードエンベロープを共有します。Rust はワークフロー SDK であり、生のプロトコル呼び出しだけでなく、決定的なワークフローコード、アクティビティ、Worker サービスを実行します。Python は、ワークフローの記述に加えて、名前空間、スケジュール、Worker、キュー、履歴、修復などの運用クライアント機能を備えます。

Go SDK は `v1.0.0` から始まる独自のバージョン系列を持ちます。同じプロトコルとペイロード形式を使うため、Go Worker は PHP、Python、Rust の Worker と入力や結果をやり取りできます。以下の各行には Go SDK の対応状況と制限を記載しており、[Go SDK ガイド](/docs/polyglot/go/)ではその API を説明しています。

TypeScript SDK も独自のバージョン系列を持ちます。ワークフローはリプレイされる `async` 関数で、Worker は Worker プロトコル `1.20` で登録し、Go、PHP、Python、Rust の Worker と入力や結果をやり取りします。以下の各行にはその対応状況と制限を記載しており、[TypeScript SDK ガイド](/docs/polyglot/typescript/)ではその API を説明しています。

以下の機能の証拠は、選択したランタイムが必要な契約を通知している場合にのみ適用されます。

PHP SDK 2.3.2、Python SDK 2.5.7、Rust SDK 3.5.0 の既定 Worker プロトコルは `1.20` です。既定 Worker には、メジャー `1` 内の `1.20` 以降を通知する Server が必要です。各 SDK は、古い互換 Server 向けに明示的な `1.19` 選択もサポートします。協調的キャンセルには `1.20` と明示的な機能のオプトインが必要です。互換性はランタイム検出と選択した SDK の公開メタデータで判断します。[バージョン互換性](/docs/compatibility/)と [Worker プロトコル](/docs/polyglot/worker-protocol/)を参照してください。

## 既存の組み込みまたは v1 のデプロイ {#existing-embedded-or-v1-deployments}

Laravel 組み込みライブラリ（`durable-workflow/workflow`）と Workflow v1 はサービスモードのチャネルではなく、この索引の対象外です。このライブラリは凍結されています。セキュリティ修正は提供されますが新機能は追加されず、既存のユーザーから機能が削除されることもありません。既存のアプリケーションをサービスモードへ移行するには、[Laravel アプリをサービスモードへ移行する](/docs/laravel-adoption/)に従ってください。[組み込みから Server への移行手順書](/docs/polyglot/embedded-to-server/)では、対象となる組み込み実行のインポートを含む、Server 側の手順を説明しています。

## 機能と SDK の最低対応版 {#capability-and-sdk-floors}

どの行もサービスモードを説明しています。セルフホストの Server がランタイムを所有し、ファーストパーティ SDK の Worker がワークフローとアクティビティのコードを実行します。
SDK 列はあえて差異を記録しています。空欄や制限付きの SDK が同等の機能を持つとはみなされません。

| 機能 | 現在の契約とファーストパーティの最低対応版 | 証拠 |
| --- | --- | --- |
| ワークフロー | リモートの Go、PHP、Python、Rust、TypeScript Worker で決定的なワークフローを記述します。Go、PHP、Python、Rust のワークフローコードは、自身のワークフロー ID と実行 ID、リプレイ安全な時計、リプレイを考慮したロガーを読み取れます。TypeScript のワークフローコードは、自身のワークフロー ID と実行 ID を読み取れ、リプレイを考慮したロガーもありますが、リプレイ安全な時計はありません。 | [Go SDK](/docs/polyglot/go/#workflows)、[PHP SDK](/docs/polyglot/php/)、[Python SDK](/docs/polyglot/python/)、[Rust SDK](/docs/polyglot/rust/)、[TypeScript SDK](/docs/polyglot/typescript/#identity-and-logging) |
| アクティビティとサービス | 五つのサービスモード SDK すべてでアクティビティを記述できます。Go、Rust、TypeScript のワークフローとアクティビティはファーストパーティ Worker サービスで実行します。Python と PHP はファーストパーティの制御・サービスクライアントも提供します。 | [SDK 間のアクティビティオプション](/docs/polyglot/activity-options/)、[Go SDK のアクティビティ](/docs/polyglot/go/#activities)、[PHP SDK](/docs/polyglot/php/)、[TypeScript SDK のアクティビティ](/docs/polyglot/typescript/#activities)、[外部実行](/docs/polyglot/external-execution/) |
| 名前空間をまたぐサービス呼び出し | Go SDK 1.15.0 以降、PHP SDK、Python SDK、Rust SDK 4.0.0 以降は登録済みサービス操作を永続的に記述し、完了または受け付けだけを待って結果を記録します。PHP サービスモードの対象名前空間は現在、配列の `namespace` オプションで指定します。TypeScript SDK はサービス呼び出しを記述しません。 | [共通カタログと SDK 対応](/docs/polyglot/service-operations/)、[Go SDK のサービス操作](/docs/polyglot/go/#service-operations)、[Rust SDK のサービス操作](/docs/polyglot/rust/#service-operations) |
| シグナル | 現在の最低対応版で、Go、PHP、Python、Rust、TypeScript のワークフローインターフェースから永続的な非同期変更を利用できます。Go クライアントはリクエストキーと準備済みリトライを伴うシグナル送信と signal-with-start を行い、Go ワークフローはシグナルを待機し、ほかのワークフローへシグナルを送信します。TypeScript クライアントはリクエストキーを伴うシグナル送信と signal-with-start を行い、TypeScript ワークフローはシグナルを待機・処理し、ほかのワークフローへシグナルを送信します。PHP、Python、Rust のクライアントも signal-with-start を行い、そのワークフローもほかのワークフローへシグナルを送信します。 | [シグナル](/docs/features/signals/)、[Go SDK のシグナル](/docs/polyglot/go/#signals)、[TypeScript SDK のシグナル](/docs/polyglot/typescript/#signals)、[ワークフローのシグナル](/docs/polyglot/workflow-signals/)、[Python SDK](/docs/polyglot/python/)、[Rust SDK](/docs/polyglot/rust/) |
| メッセージストリーム | セルフホスト Server は、ワークフローインスタンスごとに順序付きで重複排除された受信メッセージストリームを保持し、Server が管理するカーソルを continue-as-new で次の実行へ引き継ぎます。Go（`workflow.ReceiveMessages()`）、PHP（`WorkflowContext::messageStream()`）、Python（`ctx.message_stream()`）、Rust（`ctx.message_stream()`）、TypeScript（`ctx.messageStream()`）のワークフローはメッセージをバッチで受信し、それぞれのクライアントがメッセージを追加します。 | [メッセージストリーム](/docs/features/message-streams/)、[Go SDK](/docs/polyglot/go/#message-streams)、[TypeScript SDK](/docs/polyglot/typescript/#message-streams) |
| クエリ | 読み取り専用のリプレイクエリをサポートします。Go、PHP、Python、Rust、TypeScript はクエリハンドラー・クライアントを公開します。Rust のリプレイクエリタスクには Worker プロトコル `1.8` 以降が必要で、Go のクエリには Native Server 3.30.0 以降が必要です。 | [クエリ](/docs/features/queries/)、[Go SDK のクエリ](/docs/polyglot/go/#queries)、[TypeScript SDK のクエリ](/docs/polyglot/typescript/#queries)、[PHP SDK](/docs/polyglot/php/)、[Python SDK](/docs/polyglot/python/)、[Rust SDK](/docs/polyglot/rust/) |
| 更新 | Go、PHP、Python、Rust、TypeScript はクライアントと Worker ハンドラーの更新インターフェースを公開します。Go の `worker.RegisterUpdateValidator`、Python の宣言済みバリデーター、TypeScript の `updateValidators` は、Server 検出がその正確な契約を通知する場合、受理前の同期検証を使います。承認後に受理され、拒否、Worker 喪失、タイムアウト、フェンスされた完了は明示的に失敗します。PHP SDK 3.32.0 以降（`#[UpdateValidator]`）と Rust SDK 4.25.0 以降（`Worker::register_update_validator`）でもバリデーターを記述できます。TypeScript の更新ハンドラーは、永続呼び出しを await せずに完了しなければなりません。 | [更新](/docs/features/updates/)、[Go SDK の更新](/docs/polyglot/go/#updates)、[TypeScript SDK の更新](/docs/polyglot/typescript/#updates)、[Python SDK](/docs/polyglot/python/)、[Rust SDK](/docs/polyglot/rust/#workflow-updates) |
| タイマー | サービスランタイムが支える永続タイマーを Go、PHP、Python、Rust、TypeScript でリプレイします。Go と TypeScript のタイマーは秒単位の整数で指定します。五つすべてが、省略可能なタイムアウト付きの永続的な条件待機を開始できます。 | [タイマー](/docs/features/timers/)、[条件待機](/docs/features/condition-waits/)、[Go SDK のワークフロー](/docs/polyglot/go/#workflows)、[PHP SDK の期間指定](/docs/polyglot/php/#durations)、[Rust SDK](/docs/polyglot/rust/)、[TypeScript SDK のタイマー](/docs/polyglot/typescript/#timers) |
| リトライ | 永続アクティビティのリトライポリシーをコマンドとともに記録します。Go、PHP、Python、Rust、TypeScript は現在の最低対応版でアクティビティのリトライオプションを公開します。 | [SDK 間のアクティビティオプション](/docs/polyglot/activity-options/)、[Go SDK のアクティビティ](/docs/polyglot/go/#activities)、[Python SDK](/docs/polyglot/python/)、[Rust SDK](/docs/polyglot/rust/) |
| タイムアウト | セルフホスト Server のサービスモードランタイムは、アクティビティとワークフローのタイムアウト群を適用します。五つの SDK すべてがアクティビティのタイムアウトを設定し、五つすべてが開始時にワークフローの実行タイムアウトと実行単位のタイムアウトも設定します。Go のスケジュールアクションでも設定できます。Go、PHP、Python、Rust、TypeScript の Worker は期限をきっかけとするタイムアウト時のクリーンアップをサポートします。Go（1.20.0 から）、PHP（3.63.0 から）、Python（2.56.0 から）、Rust（6.8.0 から）、TypeScript（0.3.0 から）の SDK は、開始時と子の開始時に `timeout_cleanup_seconds` を設定します。 | [タイムアウト](/docs/features/timeouts/)、[SDK 間のアクティビティオプション](/docs/polyglot/activity-options/)、[Go SDK のアクティビティ](/docs/polyglot/go/#activities)、[Rust SDK](/docs/polyglot/rust/)、[PHP SDK のタイムアウト時のクリーンアップと履歴の使用量上限](/docs/polyglot/php/#timeout-cleanup-and-history-budget) |
| 新しい実行への継続 | Go、PHP、Python、Rust、TypeScript は、新しい履歴で実行を新しい実行へ継続します。五つすべてがワークフロー型とタスクキューを変更でき、五つすべてがチェーンを昇格したビルドへ移動できます。五つすべてが Server の履歴の使用量上限をワークフローコードに公開します。Go SDK 1.20.0、PHP SDK 3.63.0、Python SDK 2.56.0、TypeScript SDK 0.3.0 は読み取り値を記録するため、リプレイ安全です。 | [新しい実行への継続](/docs/features/continue-as-new/)、[Worker の build-ID ロールアウト](/docs/polyglot/worker-build-id-rollout/#move-a-chain-at-its-next-continuation)、[PHP SDK のタイムアウト時のクリーンアップと履歴の使用量上限](/docs/polyglot/php/#timeout-cleanup-and-history-budget) |
| 子ワークフロー | Go、PHP、Python、Rust、TypeScript は永続的な子を開始して待機します。言語間の型識別情報は安定した文字列で、子のペイロードは共通エンベロープを使います。五つすべてが子のワークフロー ID、タスクキュー、実行タイムアウトと実行単位のタイムアウト、キャンセルポリシーと親クローズポリシー、子のリトライポリシーを設定します。 | [子ワークフロー](/docs/features/child-workflows/#child-options)、[Go SDK の子ワークフローオプション](/docs/polyglot/go/#child-options)、[TypeScript SDK の子ワークフロー](/docs/polyglot/typescript/#child-workflows)、[Python SDK](/docs/polyglot/python/)、[Rust SDK](/docs/polyglot/rust/) |
| 決定的な並列合成 | PHP の `all()`/`parallel()`、Python の入れ子の list-yield、Rust の `WorkflowContext::parallel()`/`join()` は、アクティビティ、子ワークフロー、タイマー、混合・入れ子グループを通常のコマンドでスケジュールします。三つとも共通のグループ識別・パスメタデータを公開し、入れ子の入力順で結果を復元します。Go 1.11.0 の `workflow.Parallel` と `workflow.All` は、アクティビティ、子ワークフロー、タイマーを混合・入れ子でグループ化し、入力順で結果を返します。条件待機は条件待機どうしでのみグループ化できます。アクティビティまたはタイマーのグループは更新とキャンセル配信を受け付け、子を含むグループは更新のみを受け付け、条件待機のグループはどちらも受け付けません。TypeScript の `ctx.all()` と `ctx.allSettled()` は、アクティビティ、子ワークフロー、タイマー、条件待機をメンバー順にグループ化します。各メンバーはちょうど一つの永続呼び出しを行い、SDK は永続呼び出しに対する `Promise.all()` を拒否します。`parallel_group_policies` を明示的に有効にした PHP、Python、Rust の Worker と、Go と TypeScript の Worker は、`cancel_remaining` と `settle` の失敗ポリシーを使えます。Go は `workflow.ParallelWithOptions`、`workflow.ParallelSettled`、`workflow.AllWithOptions`、`workflow.AllSettled` でこれらを指定します。 | [Go SDK](/docs/polyglot/go/#parallel-groups)、[TypeScript SDK](/docs/polyglot/typescript/#parallel-groups)、[Python SDK](/docs/polyglot/python/#fan-out)、[Rust SDK](/docs/polyglot/rust/#deterministic-parallel-groups) |
| <span id="durable-first-completion-selection-capability">永続的な最初の完了の選択</span> | Native Server は、`selection_member_pairs` に挙げる組み合わせからなる二メンバーの選択を受け付け、一つの勝者を永続化します。敗者は続行し、待機・キャンセル用ハンドルを保持します。Go の `workflow.Select` は、挙げられたどの組み合わせでも競わせます。つまり、アクティビティとタイマー（Native Server 3.49.0 以降）、子ワークフローとシグナル、または二つのシグナル（Go 1.11.0）、子ワークフローまたは子グループと条件、または子グループとシグナル（Go 1.12.0）、さらに子ワークフローまたは子グループとタイマー、またはタイマーと条件（Go 1.17.0、Native Server 3.67.0 以降）です。`CancelLosers` は敗れたアクティビティまたはタイマーをキャンセルし、キャンセル配信を受け付けるのはアクティビティとタイマーの選択のみです。Rust の `select()`/`select_keyed()` は挙げられたすべての組み合わせを構築でき、PHP と Python の `select()` はシグナル待機のメンバーを含まない組み合わせを構築します。PHP、Python、Rust は組み合わせの確認を Server に任せ、Server はそれ以外の形を拒否します。TypeScript の `ctx.race()` と `ctx.any()` は、挙げられた組み合わせから、それぞれ一つの呼び出しからなる二つのメンバーを選択し、`cancelLosers()` は敗れたアクティビティまたはタイマーをキャンセルします。 | [Go SDK](/docs/polyglot/go/#selection)、[TypeScript SDK](/docs/polyglot/typescript/#parallel-groups)、[PHP SDK](/docs/polyglot/php/#first-completion-selection)、[Python SDK](/docs/polyglot/python/#first-completion-selection)、[Rust SDK](/docs/polyglot/rust/#durable-first-completion-selection) |
| Saga 補償 | Go の `workflow.Saga`、PHP の `WorkflowContext::saga()`、Python の `WorkflowContext.saga()`、Rust の `WorkflowContext::saga()`、TypeScript の `ctx.saga()` は、前進処理の成功後に永続的な補償を登録し、逆順に一つずつ巻き戻します。五つとも最初の補償失敗で停止し、起点の失敗と補償失敗を保持します。Go はオプトインのエラー時続行ポリシーも提供します。補償を並列に実行するヘルパーはありません。 | [Saga](/docs/features/sagas/)、[Go SDK](/docs/polyglot/go/#saga-compensation)、[Python SDK](/docs/polyglot/python/#saga-compensation)、[Rust SDK](/docs/polyglot/rust/#saga-compensation)、[TypeScript SDK](/docs/polyglot/typescript/#sagas) |
| キャンセル | サービスモードの Go、PHP、Python、Rust、TypeScript は、明示的に有効化した Worker で、一つのルート識別情報、不変の期限、上限付きの後処理を伴う協調的キャンセル要求をサポートします。Go、PHP、Python、Rust、TypeScript のクライアントと CLI では、選択実行の安全性と型付き結果を持つ、即時の終端キャンセルも引き続き利用できます。Go Worker には Native Server 3.42.0 以降が必要で、Go の条件待ちのグループにはキャンセルは配信されません。TypeScript Worker はオプトインなしで協調的キャンセルを宣言し、そのキャンセルスコープには Server の `cancellation_scopes` 機能が必要です。 | [サービスモードのキャンセル](/docs/polyglot/cancellation/)、[Go SDK](/docs/polyglot/go/#cancellation)、[TypeScript SDK](/docs/polyglot/typescript/#cancellation)、[Rust SDK](/docs/polyglot/rust/) |
| 強制終了 | 強制終了は、区別された終端結果で実行を即座に閉じます。セルフホスト Server ランタイム、CLI、Go、PHP、Python、Rust、TypeScript の制御インターフェースから利用できます。 | [Server API](/docs/polyglot/server-api-reference/)、[CLI リファレンス](/docs/polyglot/cli-reference/)、[Go SDK](/docs/polyglot/go/#cancellation) |
| 副作用 | Go、PHP、Python、Rust、TypeScript は非決定的な値を履歴に記録し、リプレイでは記録済みの値を返します。Server が値を記録する前にワークフロータスクが失敗した場合、コールバックが再度実行されることがあります。Go はランダムな整数と UUID も記録し、Rust は UUID も記録します。 | [副作用](/docs/features/side-effects/)、[Go SDK のワークフロー](/docs/polyglot/go/#workflows)、[TypeScript SDK](/docs/polyglot/typescript/#versioning)、[Python SDK](/docs/polyglot/python/)、[Rust SDK](/docs/polyglot/rust/) |
| ワークフローストリーム | Go（1.11.0 以降）、PHP、Python、Rust は、Server 所有の実行単位の出力ストリームに対して、型付きの一覧、詳細、オフセット購読・再開、追記、終了、エラー操作を公開します。四つとも永続コマンド識別情報からリプレイに安全な出力を記述し、Go の出力には Native Server 3.62.0 以降が必要です。Python は設定されたストレージドライバーで外部ペイロードを解決し、Go、PHP、Rust は不透明な参照を保持します。TypeScript SDK はワークフローストリームを公開しません。 | [ワークフローストリーム](/docs/polyglot/workflow-streams/)、[正確な SDK マトリクス](/workflow-stream-capabilities.json)、[ランタイムシナリオ](/platform-conformance/workflow-stream-runtime-scenarios.json) |
| バージョンマーカー | Go、PHP、Python、Rust、TypeScript は、互換性のあるコード進化のための永続バージョンマーカーを公開します。Go は `workflow.Patched`、`workflow.GetVersion`、`workflow.DeprecatePatch` を使います。PHP、Python、Rust は `patched`、`getVersion`、`deprecatePatch` を公開します。TypeScript は `ctx.patched()`、`ctx.getVersion()`、`ctx.deprecatePatch()` を使います。Go、PHP、Python、Rust、TypeScript（0.4.0 から）の Worker は段階的なパッチを宣言します。Go、PHP、Python（2.56.0 から）、Rust（6.8.0 から）のクライアント、CLI、Server API はバージョンの使用状況を読み取ります。 | [バージョニング](/docs/features/versioning/)、[段階的パッチ](/docs/polyglot/staged-patches/)、[Worker の build-ID ロールアウト](/docs/polyglot/worker-build-id-rollout/)、[Go SDK のワークフロー](/docs/polyglot/go/#workflows)、[TypeScript SDK](/docs/polyglot/typescript/#versioning)、[Python SDK](/docs/polyglot/python/)、[Rust SDK](/docs/polyglot/rust/) |
| 決定的リプレイ | Go、PHP、Python、Rust、TypeScript のワークフロー Worker は、外部作業を再実行せず、永続履歴から判断を再構築し、型付きの非決定性を報告します。五つすべてが、エクスポートした履歴をオフラインでリプレイすることもできます。Go は `worker.ReplayExport`、PHP と Python はそれぞれの `Replayer`、Rust は `WorkflowEnvironment::replay()`、TypeScript は `@durable-workflow/sdk/testing` の `replay()` を使います。 | [テスト](/docs/testing/#service-sdk-replay)、[Worker プロトコル](/docs/polyglot/worker-protocol/)、[プラットフォーム適合性](/docs/platform-conformance/)、[Go SDK のリプレイ](/docs/polyglot/go/#replay)、[TypeScript SDK のリプレイ](/docs/polyglot/typescript/#replay)、[Rust SDK](/docs/polyglot/rust/#offline-testing-and-replay) |
| テスト | Go は、アクティビティのフェイクと仮想時計を使ってワークフローをプロセス内で実行し、その `workflowtest` モジュールはテストごとに開発用 Server を起動します。PHP は Worker のテストハーネスとクライアントのフェイクを提供し、Python と Rust はプロセス内のワークフロー環境を提供します。TypeScript はオフラインのリプレイを提供しますが、プロセス内の実行環境はありません。どの SDK も `dw server:start-dev` に対してテストできます。 | [テスト](/docs/testing/) |
| スケジュール | セルフホスト Server ランタイムが永続スケジュールを所有します。Go（1.10.0 以降）、PHP、Python、Rust（6.8.0 以降）、TypeScript、CLI はスケジュール操作を公開します。TypeScript はスケジュールの監査履歴を読み取りません。Native Server 3.71.0 以降は、スケジュールの検索属性をそのスケジュールが開始する実行にコピーします。それより前のリリースは拒否します。Go、PHP、Python、Rust、TypeScript のワークフローコードはスケジュールの起点を読み取ります。 | [スケジュール](/docs/features/schedules/)、[CLI リファレンス](/docs/polyglot/cli-reference/)、[Go SDK](/docs/polyglot/go/#schedules)、[Python SDK](/docs/polyglot/python/#schedules) |
| 名前空間 | サービスモードランタイムは名前空間単位です。Go（1.21.0 から）、PHP、Python、Rust（6.9.0 から）、TypeScript（0.4.0 から）のクライアントと CLI は、名前空間の一覧、詳細取得、作成、更新、削除を行います。 | [名前空間、認証、Worker](/docs/polyglot/namespace-auth-workers/)、[Server API](/docs/polyglot/server-api-reference/) |
| 検索属性 | セルフホスト Server ランタイムは型付きの検索属性をインデックス化します。PHP と Python は検索属性を登録し、開始時とワークフローコードから設定し、それによってワークフローの一覧を絞り込みます。Go は開始時とワークフローコードの `workflow.UpsertSearchAttributes` で設定し、可視性クエリでワークフローの一覧を絞り込みますが、登録は行いません。Rust は開始時とワークフローコードから設定し、一覧を絞り込みます。TypeScript は開始時とワークフローコードの `ctx.upsertSearchAttributes()` で設定し、可視性クエリでワークフローの一覧を絞り込みます。CLI と運用者 API は登録と絞り込みを公開します。 | [検索属性](/docs/features/search-attributes/)、[可視性クエリ言語](/docs/polyglot/visibility-query-language/)、[Python SDK](/docs/polyglot/python/#search-attributes) |
| メモ | セルフホスト Server ランタイムは、各実行にインデックスされないメモを保存します。メモは upsert によってマージされ、continue-as-new と子ワークフローに引き継がれます。Go、PHP、Python、Rust、TypeScript は開始時とワークフローコードから設定します。Go はスケジュールが開始する実行にも設定し、`client.Description.Memo()` で読み取ります。 | [メモ](/docs/features/memo/) |
| Worker 互換性 | SDK はランタイム、SDK バージョン、ビルド ID、対応型、プロトコルバージョン、容量を登録し、Server は受け入れるバージョンとルーティングの事実を公開します。Go SDK はランタイム、SDK バージョン、任意のビルド ID、対応型、ワークフロー定義のフィンガープリント、プロトコルバージョン、スロット容量を登録します。TypeScript SDK は、ランタイム `typescript`、SDK バージョン、任意のビルド ID、宣言済みのシグナル・クエリ・更新を含む対応型、リビジョン付きで定義したワークフローのワークフロー定義フィンガープリント、プロトコルバージョンを登録します。 | [互換性](/docs/compatibility/)、[Worker の互換性とルーティング](/docs/polyglot/worker-compatibility-routing/) |
| ローカルアクティビティ | Go SDK 1.10.0 と Rust SDK 3.1.0 では明示的な Worker オプトインにより、またすべての PHP・Python Worker で利用できます。Go SDK 1.13.0 では、キャンセルスコープと並列グループ内でも実行できます。TypeScript SDK はオプトインなしで、キャンセルスコープとコンビネーターの外側で実行します。 | [ローカルアクティビティ](/docs/features/local-activities/)、[サービスモードの対応マトリクス](/docs/polyglot/portable-worker-affinity/) |
| Worker セッション | Go SDK 1.14.0 と Rust SDK 3.2.0 で明示的な Worker オプトインにより、またすべての PHP・Python Worker で利用できます。PHP SDK 3.63.0 の Worker は、満たせる要件のケイパビリティを `sessionCapabilities` で宣言します。それより前の PHP Worker は、要件のないセッションだけを保持します。TypeScript SDK 0.4.0 は、明示的な Worker オプトインにより提供します。 | [Worker セッション](/docs/features/worker-sessions/)、[サービスモードの対応マトリクス](/docs/polyglot/portable-worker-affinity/)、[Python SDK](/docs/polyglot/python/#worker-sessions) |
| スティッキー実行 | すべての PHP Worker で既定で有効です。Go（1.13.0 以降）、Python、Rust も、明示的な Worker のオプトインにより、任意の上限付き履歴キャッシュを提供します。TypeScript（0.4.0 以降）は、ウォームな実行を上限付きのプロセス内キャッシュに保持し、これは既定で有効です。すべての Worker は正しいコールドリプレイ動作を維持しなければなりません。 | [スティッキー実行](/docs/features/sticky-execution/)、[サービスモードの対応マトリクス](/docs/polyglot/portable-worker-affinity/) |
| 外部ペイロードストレージ | Server は、名前空間のしきい値を超えるエンコード済みの値をローカルのファイルシステムに保存し、履歴には不透明な参照を保持し、認証付きで名前空間に結び付いた転送を通じてバイト列を提供します。Go、PHP、Python、Rust、TypeScript は参照を取得して検証します。PHP、Python、Rust は名前空間がストレージを有効にすると自動的にアップロードし、Go と TypeScript はクライアントまたは Worker がオプトインした場合にアップロードします。 | [外部ペイロードストレージ](/docs/features/external-payload-storage/)、[Server API](/docs/polyglot/server-api-reference/#runtime-external-payload-transport) |
| 修復と redrive | Server は、開いている実行の失われたワークフロータスクやブロックされたワークフロータスクを修復し、失敗した実行を、完了したアクティビティ、副作用、バージョンマーカー、発火したタイマーを再利用する後継の実行へ redrive します。Go、PHP、Python、Rust、TypeScript のクライアントは redrive と修復ができます。TypeScript の Worker はリビジョン付きで定義したワークフローについてのみ定義フィンガープリントを報告するため、redrive できるのはそれらの実行だけです。CLI は両方を行えます。 | [障害と復旧](/docs/failures-and-recovery/#redrive)、[TypeScript SDK](/docs/polyglot/typescript/#redrive-and-repair) |
| コーデックの相互運用性 | Go、PHP、Python、Rust、TypeScript は公開された `codec` + `blob` エンベロープと、一つの固定された再帰 Avro Value スキーマを使います。名前付き分岐が、整数と double、テキストとバイト列、真偽値と整数、リストとマップの区別を保ちます。Go のコーデックは独自実装で、共通のゴールデンベクターで検証されています。TypeScript のコーデックは依存関係を持たず、共通のペイロード適合性フィクスチャに合格しています。 | [Avro Value プロトコル](/docs/polyglot/avro-value-protocol/)、[Worker プロトコル](/docs/polyglot/worker-protocol/)、[Go SDK のパッケージ](/docs/polyglot/go/#packages)、[Rust SDK](/docs/polyglot/rust/) |
| 診断 | Server、CLI、SDK クライアント、Waterline は、実行履歴、タスクと Worker の状態、型付きの失敗を公開します。Go クライアントはワークフローとあるワークフローの実行を一覧し、実行の詳細を取得して結果を読み取り、1.21.0 からは履歴も読み取ります。TypeScript クライアントはワークフローを一覧し、実行の詳細を取得して結果と履歴を読み取ります。 | [監視](/docs/monitoring/)、[CLI リファレンス](/docs/polyglot/cli-reference/)、[Waterline 運用者 API](/docs/waterline-operator-api/) |
| エージェントツール | 検出 -> 変更 -> 実行 -> 診断 -> 修復を、公開マニフェスト、スキーマ、HTTP 操作、CLI JSON、SDK クライアント、型付き履歴・診断、安全な変更から利用できます。Go クライアントは 1.21.0 から検出と履歴の読み取りに対応し、実行、一覧、詳細取得、メッセージ、キャンセル、強制終了、修復の操作にも対応します。 | [エージェントツール契約](/docs/agent-tooling-contract/)、[エージェント運用ループ](/docs/agent-operating-loop/) |

## ペイロード相互運用性の境界 {#payload-interoperability-boundary}

言語をまたぐワークフロー・アクティビティ呼び出しは、シリアライズされた PHP オブジェクト、Python pickle、Rust 実装型を渡しません。登録された文字列型名と公開ペイロードエンベロープを渡します。`avro` では、PHP、Python、Rust SDK が公式の言語実装を使い、Go SDK は共通のゴールデンベクターで検証した独自のコーデックを使い、TypeScript SDK は共通のペイロードフィクスチャで検証した依存関係のない独自のコーデックを使います。五つとも同じ固定 Value スキーマを使います。デコードされたマップ、リスト、文字列、バイト列、整数、double、真偽値、null は、プリミティブ型を保ちます。言語固有のクラスを再構築するのは、その SDK 内だけです。

この契約は、ワークフローの入力と結果、子ワークフロー、アクティビティの入力と結果、シグナル、クエリ、更新、外部実行に適用します。デプロイ時には、Worker を受け入れる前に `GET /api/cluster/info` が通知するコーデックを検証する必要があります。

## リリースと成熟度の境界 {#release-and-maturity-boundary}

ここで索引化したプラットフォーム契約は、安定版の製品インターフェースです。簡潔な適合性判断には、[AI エージェント向け評価](/docs/ai-agent-workflow-engine/)を使用してください。
