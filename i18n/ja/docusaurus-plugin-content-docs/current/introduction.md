---
sidebar_position: 1
description: Durable Workflow とは何か、何を動かすのか、どこから始めればよいのかを説明します。
tags:
  - concepts
  - getting-started
  - workflows
keywords:
  - durable workflow
  - 多言語ワークフローエンジン
  - AI エージェント向けワークフローエンジン
  - 永続オーケストレーション
---

# はじめに {#introduction}

複数のステップがあり、1 回のリクエストでは終わらない処理があります。支払いは通ったのに、次の呼び出しが失敗する。承認に 3 日かかる。エージェントが 14 ターン目で止まる。途中でデプロイが入る。

Durable Workflow は、そうした処理がどこまで進んだかを覚えておきます。ステップは、Go、PHP、Python、Rust、TypeScript の通常のコードとして書きます。完了したステップは、自分でホストする Server が一つずつ記録します。そのため、クラッシュや再起動の後も、処理はそこから続きます。これを**永続実行**（durable execution）と呼びます。

初めて使う場合は、[クイックスタート](/docs/quickstart/)で最初のワークフローを実行してください。

## 抱えている問題から探す {#start-from-your-problem}

- **ジョブキューが複雑になってきた：** [キューとワークフローの使い分け](./queues-vs-workflows.md)で、キューで足りる場合と足りない場合を説明しています。
- **解決したい問題がはっきりしている：** [ワークフローのパターン](./workflow-patterns.md)に、承認、AI エージェント、ステータス列、取り消し、サーバーレスのタイムアウトのコードがあります。
- **ツールを選んでいる：** [ワークフローエンジンの比較](./comparing-workflow-engines.md)で、Temporal、Airflow、Camunda などと、それらを選ぶべき場面を取り上げています。
- **使いたい言語でできるか知りたい：** [各 SDK が対応する機能](./capabilities.md)をご覧ください。

## 動かすもの {#self-hosted-server}

- **[Server](./polyglot/server.md)**：データベースを使う一つのプログラムです。ステップを記録し、タイマーを管理し、処理を割り当てます。すべてのワークフローを表示する Web ページを有効にすることもできます。
- **Worker**：SDK を使って自分で書き、好きな場所で動かすプログラムです。ステップを実行し、HTTP で Server に接続します。
- **アプリケーション**：同じ SDK を使って、ワークフローを開始し、結果を問い合わせます。

ほかのサービスも、クラウドのアカウントも必要ありません。これらの間で何が起こるかは、[仕組み](./how-it-works.md)で説明しています。

## 言語を選ぶ {#choose-an-sdk}

[Go](./polyglot/go.md)、[PHP](./polyglot/php.md)、[Python](./polyglot/python.md)、[Rust](./polyglot/rust.md)、[TypeScript](./polyglot/typescript.md) から選べます。組み合わせることもできます。ある言語のワークフローから、別の言語のアクティビティを呼び出せます。

## 必要ない場合 {#do-you-need-a-workflow}

「五つのジョブを順番に実行し、最初に失敗したところで止める」だけなら、ジョブキューのほうが手軽です。Durable Workflow は、人や他のシステムを待つ処理、プロセスの寿命より長くかかる処理、クラッシュしても途中経過を失えない処理のためのものです。
