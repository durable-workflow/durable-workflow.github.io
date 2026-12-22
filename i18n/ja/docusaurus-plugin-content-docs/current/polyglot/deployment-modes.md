---
sidebar_position: 2
title: デプロイモード
description: セルフホスト Server を使ったサービスモードで Durable Workflow を動かし、組み込み Laravel のデプロイを移行するときに何が変わるかを確認します。
tags:
  - deployment
  - server
  - laravel
  - polyglot
keywords:
  - Durable Workflow のデプロイモード
  - サービスモード
  - 組み込みモードからの移行
---

# デプロイモード {#deployment-modes}

Durable Workflow はサービスモードで動作します。アプリケーションと Worker は SDK を通じて[セルフホスト Server](/docs/polyglot/server/) に接続し、永続状態は Server が管理します。Server には 3.52.1 から運用 UI の Waterline が含まれます。`DW_WATERLINE_ENABLED=true` で有効にします。

Laravel アプリケーションがランタイムを直接管理していた組み込み Laravel ライブラリ（`durable-workflow/workflow`）は凍結されています。セキュリティ修正は提供されますが、新機能は追加されません。Workflow v1 または組み込みライブラリから既存アプリケーションを移行する Laravel チームは、[Laravel アプリをサービスモードへ移行する](/docs/laravel-adoption/)に従ってください。公開済み PHP SDK の Laravel ブリッジとテスト用 fake も説明しています。

## サービスモードのランタイムを選ぶ {#choose-a-service-mode-runtime}

| ランタイムの選択肢 | 永続状態を運用する担当 | チームが動かすもの | 最初に読むガイド |
| --- | --- | --- | --- |
| セルフホスト Server | チームが Server と永続ストレージのデプロイ、セキュリティ、スケーリング、バックアップ、アップグレードを担当します。 | Server、アプリケーションクライアント、Go、PHP、Python、Rust、TypeScript の Worker。必要に応じて、Server に組み込まれた Waterline UI を有効にします。 | [セルフホスト Server](/docs/polyglot/server/) |

## 組み込みデプロイを移行するときに変わること {#same-durable-model-different-boundary}

組み込みライブラリとサービスモードは、同じ v2 カーネルを使います。既存の組み込みデプロイをサービスモードへ移行するときに変わるのは、その周りのホスティング、認証、通信の境界です。サービスモードでは同じカーネルを HTTP+JSON の制御 API と Worker API から利用します。gRPC は必須ではなく、別の実行エンジンも必要ありません。

| 機能 | 組み込みモード | サービスモード | 両モードで共通の契約 |
| --- | --- | --- | --- |
| 永続ワークフローモデル | Laravel アプリケーションがパッケージを直接実行し、アプリケーションのランタイム内にワークフロー状態を書き込みます。 | セルフホスト Server が、サービス API の背後でワークフロー状態を管理します。 | ワークフロー ID、run ID、型付き履歴、コマンドの結果、再試行、修復の意味、履歴エクスポートは同じ v2 契約です。 |
| 制御 API | アプリケーションコードやアプリケーション内の運用ツールから開始やコマンドを実行します。 | 明示的な認証とプロトコルヘッダーを付け、HTTP+JSON で Server API、CLI、SDK から開始やコマンドを実行します。フレームワークに依存しない PHP クライアントは `durable-workflow/sdk` の `DurableWorkflow\Client` を使います。 | 重複開始ポリシー、実行の指定、コマンド ID、結果の名前は共通です。後続コマンドは、開始を受け付けたランタイムへ送ります。 |
| Worker の通信 | Laravel のキュー Worker が、アプリケーションのデプロイ内でワークフロータスクとアクティビティタスクを実行します。 | Worker が HTTP+JSON の Worker プロトコルで登録、ロングポーリング、ハートビート、完了報告を行います。PHP のリモート Worker は `durable-workflow/sdk` の `DurableWorkflow\Worker` を使います。 | タスクリース、互換性マーカー、リプレイの意味、アクティビティの再試行ポリシーは共通です。 |
| タスク配信の既定値 | 通常は、アプリケーションから Laravel キューへタスクを配信します。 | サービスランタイムはポーリングによる配信を使い、外部 Worker が HTTP 経由で仕事を取得します。セルフホスト Server の運用者は、この既定値を明示的に変更できます。 | ready、leased、repair のライフサイクルと永続タスクモデルは共通です。 |
| ワークフローとアクティビティの型キー | PHP エイリアスからアプリケーション内のクラスを解決できます。 | Worker が登録時に対応する型キーを通知します。 | 公開する型キーは、安定した言語中立の名前にします。PHP の完全修飾クラス名や、それを模した PHP のダミー型を公開契約にしないでください。 |
| 運用画面 | 組み込みの Waterline パッケージやアプリケーション内のツールが、Laravel アプリケーションの永続状態を直接読みます。 | Server に組み込まれた Waterline UI（3.52.1 以降）を `DW_WATERLINE_ENABLED=true` で有効にします。 | 検索属性、メモ、実行状態、キュー診断、履歴エクスポートは、その実行を管理するランタイム内の永続的な事実です。Waterline が複数のランタイムや名前空間を統合することはありません。 |
| 認証とテナントの境界 | アプリケーションの認証は、Laravel ホストが自身のルートとセッションに提供する仕組みに従います。 | 名前空間の選択と Server の認証トークンは、必須の API 境界です。 | 名前空間名、タスクキュー、互換性マーカー、固定の Avro ペイロード契約は、切り替え前後で維持します。 |
| ランタイムの探索 | アプリケーション内でサービスを解決するか、アプリケーションの設定を使います。 | Worker とクライアントに、リモートのベース URL を明示的に設定します。 | どちらのモードも、共通の `APP_URL`、`APP_KEY`、localhost の前提、同一コンテナ内の探索に依存させないでください。 |
| 移行の境界 | 既存の組み込み実行は、開始した場所で動き続けます。 | 新しい実行は移行先の Server で開始します。 | 実行中の状態がモード間で自動移行されることはありません。エクスポートは監査やデバッグ用で、実行中の状態をインポートする仕組みではありません。 |

## サービスモードを始める {#get-started}

- 1 つの Server で複数のアプリケーションとチームに対応できます。
- Worker、制御 API の呼び出し元、運用者は、対応するどの言語でも使えます。
- 名前空間と認証トークンにより、クライアントとワークフローエンジンの間に明示的なリモートの境界を設けます。
- Server ノードと Worker を個別にスケールできます。
- Server に組み込まれた Waterline が、Server が管理する名前空間の運用 UI になります。

[クイックスタート](/docs/quickstart/)から始め、続いて [Server](/docs/polyglot/server/) と[セルフホストのデプロイ](/docs/deployment/)を読んでください。その後、[Go SDK](/docs/polyglot/go/)、[PHP SDK](/docs/polyglot/php/)、[Python SDK](/docs/polyglot/python/)、[Rust SDK](/docs/polyglot/rust/)、[TypeScript SDK](/docs/polyglot/typescript/) のいずれかを選びます。セルフホストの運用者は、組み込み Waterline UI を有効にする際に [Server API リファレンス](/docs/polyglot/server-api-reference/)と[監視](/docs/monitoring#built-in-waterline)を利用できます。

## セルフホストのサービスモードへの移行ツール {#migration-tooling-to-self-hosted-service-mode}

組み込みモードからサービスモードへの対応する移行方法は、段階的な導入です。実行中の状態をその場で引き渡す方式ではありません。

- アプリケーション側の変更は [Laravel アプリをサービスモードへ移行する](/docs/laravel-adoption/)で、Server 側の切り替えは [組み込みモードから Server への移行](/docs/polyglot/embedded-to-server) で確認します。
- トラフィックを切り替える前に `GET /api/cluster/info` で、移行先の Server ビルドと機能契約を確認します。
- `POST /api/worker/register` と Worker プロトコルで、選んだ安定した型キーを外部 Worker が処理できることを確認します。
- 本番トラフィックを切り替える前に、`GET /api/system/operator-metrics`、`dw worker:list`、Waterline の運用画面で、Worker の登録と互換性のある Worker 群のカバレッジを確認します。
- アプリケーション内の制御 API 呼び出しを Server 対応の自動化に置き換える場合は、[クライアントと Worker の機能](/docs/polyglot/cli-python-parity/) を確認します。
- 監査の証跡には、Waterline または Server の履歴エクスポートを使います。既存の実行は、移行元のランタイムで完了させます。

移行では、次の 3 つのルールを必ず守ります。

1. 既存の実行は、開始したランタイムに留めます。
2. 新しい Server 管理の実行では、最初の切り替えから安定した型キー、名前空間名、タスクキュー、固定の Avro ペイロード契約を使います。
3. シグナル、クエリ、更新、修復、キャンセル、強制終了、アーカイブは、対象の実行を管理するランタイムへ送ります。

## 関連リファレンス {#related-references}

[ランタイム間でワークロードを移す](/docs/polyglot/runtime-migration/)では、移行元のドレインと、新規開始を移行先の Server へ送る手順を説明しています。

- [Laravel アプリをサービスモードへ移行する](/docs/laravel-adoption/)
- [Server](/docs/polyglot/server)
- [PHP SDK](/docs/polyglot/php)
- [組み込みモードから Server への移行](/docs/polyglot/embedded-to-server)
- [Server 設定リファレンス](/docs/polyglot/server-config-reference)
