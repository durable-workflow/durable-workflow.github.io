---
sidebar_position: 1
description: セルフホストの Durable Workflow Server を動かし、公式 SDK で最初のワークフローを完了させます。
tags:
  - concepts
  - getting-started
  - workflows
keywords:
  - durable workflow
  - 多言語ワークフローエンジン
  - AI エージェント向けワークフローエンジン
  - 永続オーケストレーション
  - v2 ワークフローの概念
---

import PythonPackageReleaseLink from '@site/src/components/PythonPackageReleaseLink';

# はじめに {#introduction}

複数のステップがあり、1 回のリクエストでは終わらない処理があります。支払いは通ったのに、次の呼び出しが失敗する。承認に 3 日かかる。エージェントが 14 ターン目で止まる。途中でデプロイが入る。

Durable Workflow は、そうした処理がどこまで進んだかを覚えておきます。ステップは、Go、PHP、Python、Rust、TypeScript の通常のコードとして書きます。完了したステップは、自分でホストする Server が一つずつ記録します。そのため、クラッシュや再起動の後も、処理はそこから続きます。これを**永続実行**（durable execution）と呼びます。

初めて使う場合は、[クイックスタート](/docs/quickstart/)で最初のワークフローを実行してください。

## 抱えている問題から探す {#start-from-your-problem}

- **ジョブキューが複雑になってきた：** [キューとワークフローの使い分け](./queues-vs-workflows.md)で、キューで足りる場合と足りない場合を説明しています。
- **解決したい問題がはっきりしている：** [ワークフローのパターン](./workflow-patterns.md)に、承認、AI エージェント、ステータス列、取り消し、サーバーレスのタイムアウトのコードがあります。
- **ツールを選んでいる：** [ワークフローエンジンの比較](./comparing-workflow-engines.md)で、Temporal、Airflow、Camunda などと、それらを選ぶべき場面を取り上げています。
- **調べたいことがある：** [機能索引](/docs/capabilities/)をご覧ください。

## セルフホストの Server {#self-hosted-server}

アプリケーションと Worker は、公式 SDK を使って[**セルフホストの Server**](/docs/polyglot/server/)に接続します。ランタイムのデプロイ、保護、スケーリング、バックアップ、アップグレードは、あなたのチームが担当します。Server には 3.52.1 から運用 UI の Waterline が含まれています。有効にするまでは無効です。

Server は、バージョン付きの HTTP+JSON コントロールプレーン、Worker プロトコル、名前空間モデル、言語に依存しないペイロード形式を公開します。

## SDK を選ぶ {#choose-an-sdk}

- **[Go SDK](/docs/polyglot/go/)：** 同じ公開 Worker プロトコルに基づいて、決定的なワークフローとアクティビティを Go で作成します。
- **[PHP SDK](/docs/polyglot/php/)：** フレームワークに依存しない PHP アプリケーションやリモート Worker に `durable-workflow/sdk` をインストールします。
- **[Python SDK](/docs/polyglot/python/)：** 決定的なワークフローとアクティビティを作成し、非同期のコントロールプレーンクライアントを使います。<PythonPackageReleaseLink authority="qualified">Python SDK の安定版</PythonPackageReleaseLink>は、Server のクイックスタートと同じ機械可読の安定版マニフェストに記載されています。
- **[Rust SDK](/docs/polyglot/rust/)：** 決定的なワークフローとアクティビティを作成し、ネイティブの Worker サービスを実行します。
- **[TypeScript SDK](/docs/polyglot/typescript/)：** リプレイされる `async` 関数としてワークフローを作成し、Node.js、Bun、Deno で Worker を実行します。クライアントは Cloudflare Workers やブラウザーでも動作します。

すべての公式 SDK が、同じ公開サービス境界を実装しています。対応している機能と、クライアントや Worker で意図的に異なる機能は、[クライアントと Worker の機能](/docs/polyglot/cli-python-parity/)に明記しています。

## 最初のワークフローを完了させる {#your-first-completed-workflow}

[クイックスタート](/docs/quickstart/)では、目的、前提条件、所要時間、期待する結果を最初に示します。Go、PHP、Python、Rust、TypeScript を同じように用意し、実行可能な手順を一度に一つの言語だけ表示します。

## Durable Workflow の構成 {#how-durable-workflow-fits-together}

Durable Workflow のデプロイは、三つの部分からなります。

- **ランタイム**は、永続状態、コマンドと履歴の記録、タスクの割り当て、タイマー、スケジュール、名前空間、認証付きプロトコルを管理します。
- **アプリケーションの Worker** は、[Go](/docs/polyglot/go/)、PHP、Python、Rust、TypeScript の SDK でワークフローとアクティビティのコードを実行します。アプリケーションと一緒にも、独立したサービスとしてもデプロイでき、ランタイムとは別にスケールできます。
- **クライアントと運用ツール**は、SDK クライアント、`dw` CLI、HTTP API、機械可読スキーマ、Waterline、エージェント向けインターフェースを通じて、ランタイムが管理する同じ状態を開始、確認、操作します。

## 共通の公開永続実行契約 {#one-public-durable-execution-contract}

公式 SDK は、登録済みの文字列をワークフロー型とアクティビティ型の名前として使い、公開ペイロード形式を共有します。この形式はコーデックを識別し、PHP のシリアライズ、Python の pickle、Rust の内部型ではなく、言語間で受け渡せる値を保持します。

ワークフロー Worker は、永続化されたコマンドと履歴の記録から判断を再構築します。Worker が同じ公開コーデックを宣言し、対応する型名を登録していれば、アクティビティや子ワークフローの入力と結果を言語間で渡せます。特定の SDK の機能に依存する前に、[機能索引](/docs/capabilities/)とランタイムの機能検出情報を確認してください。

## 言語に合った例で学ぶ {#learn-from-the-matching-examples}

[クイックスタート](/docs/quickstart/)と、[Go](/docs/polyglot/go/)、[PHP](/docs/polyglot/php/)、[Python](/docs/polyglot/python/)、[Rust](/docs/polyglot/rust/)、[TypeScript](/docs/polyglot/typescript/) の SDK ガイドで、最初から最後まで通した例を実行できます。

## エージェントが操作できる契約 {#agent-operable-by-contract}

運用者と自律エージェントは、同じ機械可読の契約を使います。検証可能な操作の流れは、**検出 → 変更 → 実行 → 診断 → 修復**です。バージョンと機能のマニフェスト、明示的なワークフローコマンド、構造化された結果、型付きの履歴、Worker とキューの診断、安全な変更、変更後の検証を利用します。[エージェント運用ループ](/docs/agent-operating-loop/)と、[AI エージェント向けの評価ガイド](/docs/ai-agent-workflow-engine/)を参照してください。

## ワークフローが必要ですか？ {#do-you-need-a-workflow}

次のような場合は、おそらくワークフローが必要です。

- 処理が数分、数時間、数日にわたる。
- 人による承認を待つ必要がある。
- Webhook などの外部イベントを待つ必要がある。
- プロセスを動かし続けずに、一時停止して後から再開する必要がある。
- クラッシュ後に、不具合や処理の重複を起こさず再開できる必要がある。

「キューに入れた五つのジョブを順番に実行し、最初の失敗で中止する」だけなら、通常はジョブチェーンのほうが適しています。Durable Workflow は、次のステップが外部イベントや待機、事前にはわからない判断に左右される場合のためのものです。
