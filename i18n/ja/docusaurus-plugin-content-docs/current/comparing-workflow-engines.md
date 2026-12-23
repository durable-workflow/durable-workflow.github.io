---
sidebar_position: 2.4
title: ワークフローエンジンの比較
description: 永続実行と Airflow、Camunda、n8n、AWS Step Functions の違い、Durable Workflow と Temporal、Restate、DBOS、Inngest の比較、そしてそれらを選ぶべき場面を説明します。
tags:
  - concepts
  - evaluation
  - workflows
keywords:
  - ワークフローエンジンの比較
  - 永続実行エンジン
  - Temporal 代替 セルフホスト
  - Airflow と永続実行の違い
  - Camunda とコードで書くワークフローの違い
  - Restate DBOS Inngest 比較
---

# ワークフローエンジンの比較 {#compare-workflow-engines}

「ワークフローエンジン」と呼ばれるツールにはいくつかの種類があり、それぞれ解決する問題が違います。このページではまず種類を整理し、そのうえで Durable Workflow を特に近い製品と比較します。

Durable Workflow を作っているのは私たちなので、一方の当事者の見方として読んでください。他製品についての記述にはすべて、その製品自身のドキュメントへのリンクを付けています。内容は 2026 年 12 月 21 日に確認しました。製品は変わっていくので、決める前にリンク先を確認してください。

## どれが必要か {#choose}

| 状況 | 候補 |
| --- | --- |
| データを移動、変換するバッチパイプラインを定期的に実行する | [Airflow](#data-orchestrators) |
| 業務担当者と開発者が同じプロセス図を使う | [Camunda](#bpmn-engines) |
| 画面上で SaaS アプリをつなぐ | [n8n](#visual-automation) |
| すべて AWS 上で動いていて、自分では何も運用したくない | [Step Functions または Lambda durable functions](#cloud-state-machines) |
| 長時間動くコードを書き、マネージドクラウド、SLA、または超大規模での実績が必要 | [Temporal](#temporal) |
| 長時間動くコードをライブラリとして組み込み、運用中の Postgres を使いたい | [DBOS](#dbos) |
| エンジンが HTTP で呼び出す関数の中に、永続的なステップを書きたい | [Restate](#restate) または [Inngest](#inngest) |
| 長時間動くコードを Go、PHP、Python、Rust、TypeScript で書き、自分でホストする一つのサーバーと普通の HTTP で動かしたい | Durable Workflow |
| 単発のバックグラウンドジョブ | [今お使いのジョブキュー](./queues-vs-workflows.md#when-a-queue-is-enough) |

## 同じ名前で呼ばれる別々のツール {#categories}

### データオーケストレーター：Airflow {#data-orchestrators}

[Airflow](https://airflow.apache.org/docs/apache-airflow/stable/index.html) は、バッチ処理のワークフローをオーケストレーションするプラットフォームだと自らを説明しています。ワークフローは Python コードで定義し、豊富な組み込みオペレーター、スケジューラー、バックフィルを利用できます。ドキュメントでは、開始と終了がはっきりしていて、スケジュールに従って動くワークフローに非常に適しているとされています。

永続実行エンジンが扱う単位は違います。注文ごと、顧客ごと、エージェントごとに一つの実行があります。実行は何かが起きたときに始まり、人やほかのシステムを待ちます。

**Airflow が向いているのは**、夜間のデータロード、レポート、学習パイプラインです。**永続実行が向いているのは**、ユーザーの操作一つひとつが独自のプロセスを開始する場合です。

### BPMN エンジン：Camunda {#bpmn-engines}

[Camunda 8](https://docs.camunda.io/docs/components/concepts/processes/) は、標準の図式表記である BPMN でモデル化したプロセスを実行します。図そのものが実行され、[ジョブワーカー](https://docs.camunda.io/docs/components/concepts/job-workers/)がそのタスクを処理します。人が行う作業については、[ユーザータスク](https://docs.camunda.io/docs/components/modeler/bpmn/user-tasks/)で担当者の割り当てやフォームを使えます。

Durable Workflow では、プロセスはコードです。編集する図も、組み込みのタスク受信箱もありません。承認画面は自分で作り、[シグナル](./features/signals.md)を送ります。

**Camunda が向いているのは**、コードを書かない人がプロセスを読んで変更する必要がある場合や、フォームとタスク一覧が必要な場合です。本番環境で自分で運用するには、[有料の Enterprise ライセンス](https://docs.camunda.io/docs/reference/licenses/)が必要です。

### ビジュアル自動化：n8n {#visual-automation}

[n8n](https://docs.n8n.io/) はワークフロー自動化ツールです。画面上でノードをつないで使い、[n8n のクラウドでも自分のサーバーでも](https://docs.n8n.io/choose-how-to-use-n8n)動かせます。ライセンスは[「フェアコード」](https://docs.n8n.io/n8n-community-license)です。

**n8n が向いているのは**、既存のサービスを少ないコードですばやくつなぎたい場合です。**永続実行が向いているのは**、プロセスが自社製品の一部で、テストやコードレビューとともにリポジトリで管理すべき場合です。

### クラウドのステートマシン：AWS {#cloud-state-machines}

[AWS Step Functions](https://docs.aws.amazon.com/step-functions/latest/dg/welcome.html) はマネージドサービスです。ステートマシンを JSON またはビジュアルデザイナーで記述すると、ほかの AWS サービスを直接呼び出します。[標準ワークフロー](https://docs.aws.amazon.com/step-functions/latest/dg/choosing-workflow-type.html)は最長 1 年間実行できます。

[Lambda durable functions](https://docs.aws.amazon.com/lambda/latest/dg/durable-functions.html) は、通常の Lambda コードにチェックポイントとリプレイを加えるもので、最長 1 年間待機できます。

**これらが向いているのは**、AWS を使い続けると決めていて、自分では何も運用したくない場合です。**セルフホストのエンジンが向いているのは**、複数の環境で動かしている場合や、ワークフローを書き直さずに移行できるようにしておきたい場合です。

## 永続実行エンジン {#durable-engines}

ここからは、Durable Workflow に特に近い製品です。どれも、通常のコードの進み具合を記録し、障害の後に再開します。

| | 動く場所 | コードの接続方法 | 公式 SDK の言語 | マネージドサービス | ライセンス |
| --- | --- | --- | --- | --- | --- |
| **Durable Workflow** | 一つの [Server](./polyglot/server.md) プロセスと、SQLite、MySQL、MariaDB、PostgreSQL のいずれか | Worker が [HTTP と JSON](./polyglot/worker-protocol.md) でポーリングする | Go、PHP、Python、Rust、TypeScript | なし | [MIT](https://github.com/durable-workflow/server/blob/main/LICENSE) |
| **Temporal** | [四つのサービス](https://docs.temporal.io/temporal-service/temporal-server)（[一つのプロセス](https://docs.temporal.io/self-hosted-guide/small-deployment)にまとめることも可能）と、[Cassandra、PostgreSQL、MySQL のいずれか](https://docs.temporal.io/temporal-service/persistence) | Worker が [gRPC](https://docs.temporal.io/self-hosted-guide/server-frontend-api-reference) でポーリングする | [Go、Java、.NET、PHP、Python、Ruby、Rust、TypeScript](https://docs.temporal.io/encyclopedia/architecture/temporal-sdks) | [あり](https://docs.temporal.io/evaluate/cloud) | [MIT](https://github.com/temporalio/temporal/blob/main/LICENSE) |
| **Restate** | [一つのバイナリ](https://docs.restate.dev/foundations/key-concepts)。単体でもクラスターでも動き、独自のストレージを持つ | サーバーがあなたのサービスへ[ストリームを開く](https://docs.restate.dev/references/architecture) | [Go、Java、Kotlin、Python、Ruby、Rust、TypeScript](https://docs.restate.dev/foundations/key-concepts) | [あり](https://docs.restate.dev/cloud/getting-started) | [BSL 1.1](https://github.com/restatedev/restate/blob/main/LICENSE) |
| **DBOS** | [アプリ内のライブラリ](https://docs.dbos.dev/architecture)と Postgres | アプリが Postgres と通信する | [Go、Java、Python、Rust、TypeScript](https://docs.dbos.dev/) | コントロールプレーンの [Conductor](https://docs.dbos.dev/production/conductor) | [MIT](https://github.com/dbos-inc/dbos-transact-py/blob/main/LICENSE)（Python ライブラリ） |
| **Inngest** | Inngest のクラウド、または[セルフホストの一つのバイナリ](https://www.inngest.com/docs/self-hosting)と SQLite か Postgres | Inngest が[あなたの HTTP エンドポイントを呼び出す](https://www.inngest.com/docs/durable-execution/deploying-functions)か、アプリが WebSocket を開く | [Go、Python、TypeScript](https://www.inngest.com/docs) | [あり](https://www.inngest.com/docs) | [SSPL、後に Apache 2.0](https://github.com/inngest/inngest/blob/main/LICENSE.md) |

単一のプロセスで動くことは、Durable Workflow だけの特徴ではありません。Temporal、Restate、Inngest でも可能です。違いは、Worker の接続方法、対応する言語、そして運用を任せられる相手がいるかどうかにあります。

### Durable Workflow と Temporal {#temporal}

プログラミングモデルはよく似ています。どちらにも、ワークフロー、アクティビティ、[シグナル、クエリ、更新](https://docs.temporal.io/encyclopedia/workflow-message-passing)、[タイマー](https://docs.temporal.io/workflow-execution/timers-delays)、[子ワークフロー](https://docs.temporal.io/child-workflows)があります。どちらも[決定的なワークフローコード](https://docs.temporal.io/workflow-definition)をリプレイし、[アクティビティを冪等にする](https://docs.temporal.io/activities)よう求めます。一方を知っていれば、もう一方のコードも読めます。

| | Durable Workflow | Temporal |
| --- | --- | --- |
| **Worker プロトコル** | ドキュメント化された HTTP と JSON のリクエスト | [protobuf ファイル](https://docs.temporal.io/self-hosted-guide/server-frontend-api-reference)で定義された gRPC |
| **言語の追加** | HTTP クライアントを書き、[適合性チェック](https://github.com/durable-workflow/.github/tree/main/conformance)に合格する | gRPC スタブを生成するか、共有の [Core SDK](https://github.com/temporalio/sdk-rust) を土台にする |
| **SDK の内部** | 各 SDK はその言語自体で書かれている | .NET、Python、Ruby、TypeScript の SDK は [Rust 製のコアを共有する](https://github.com/temporalio/sdk-rust) |
| **本番環境の最小構成** | 一つのコンテナとそのデータベース。テーブルは Server が自分で作成する | [一つのサーバーコンテナ、PostgreSQL または MySQL、スキーマツール、UI コンテナ](https://docs.temporal.io/self-hosted-guide/small-deployment) |
| **SQLite** | 単一の Server で対応 | [開発とテストのみ](https://docs.temporal.io/self-hosted-guide/small-deployment) |
| **スケールアウト** | MySQL または PostgreSQL を共有する [2～3 台の Server](./deployment.md#small-clustered-deployments) で処理能力を増やす。[フェイルオーバーはセルフサービスではない](#our-limits) | 各サービスを個別にスケールでき、[最大 128K シャード](https://docs.temporal.io/temporal-service/temporal-server#history-shard)に分散する |
| **マネージドサービス** | なし | 契約上の SLA が付いた [Temporal Cloud](https://docs.temporal.io/evaluate/cloud) |

**Temporal が向いているのは**、SLA 付きのマネージドサービスがほしい場合、超大規模での実績が必要な場合、Java、.NET、Ruby で書く場合、より大きなエコシステムを求める場合です。

**Durable Workflow が向いているのは**、アプリのそばで動かせる一つのサーバーがほしい場合、普通の HTTP ツールで読んでデバッグできる Worker プロトコルがほしい場合、まだ SDK のない言語で Worker を書きたい場合です。

「普通の HTTP」には、一つ注意点があります。既定では、ペイロードは [Avro](./polyglot/avro-value-protocol.md) 形式で JSON の中に入ります。五つの SDK はこれを自動で処理します。ほかの言語の Worker には Avro ライブラリが必要ですが、代わりに Server で [JSON オプション](./polyglot/worker-without-sdk.md)を有効にすることもできます。

### Restate {#restate}

[Restate](https://docs.restate.dev/foundations/key-concepts) はサービスの手前に置かれ、リクエストをサービスに渡し、各ステップをジャーナルに記録します。[仮想オブジェクト](https://docs.restate.dev/foundations/services)も備えています。これはキーごとに状態を保持し、書き込み処理を一度に一つだけ実行します。

**Restate が向いているのは**、サービス間のリクエストを永続的に処理したい場合や、キーごとの状態が必要な場合です。また、待機中に [AWS Lambda 上の関数](https://docs.restate.dev/foundations/key-concepts)を中断しておくこともできます。Durable Workflow の Worker は、短時間で終わる関数の中では動かせません。Worker のほうから Server を呼び出し、ポーリングし続けるためです。

### DBOS {#dbos}

[DBOS](https://docs.dbos.dev/architecture) はライブラリです。関数の進み具合を Postgres に保存し、独立したオーケストレーションサーバーはありません。

**DBOS が向いているのは**、すでに Postgres を使っているアプリケーションが一つか少数で、運用するサービスをこれ以上増やしたくない場合です。**Durable Workflow が向いているのは**、異なる言語で書かれた複数のサービスが一つのプロセスに関わる場合や、PHP が必要な場合です。

### Inngest {#inngest}

[Inngest](https://www.inngest.com/docs) は、イベントに応じて関数を実行し、各ステップの結果を保存します。サーバーレスプラットフォームにデプロイした関数を呼び出せます。

**Inngest が向いているのは**、サーバーレスアプリでイベント駆動のステップを使い、その基盤にホスト型サービスがほしい場合です。**Durable Workflow が向いているのは**、Worker を自社のネットワーク内で動かしたい場合や、MIT ライセンスのサーバー、PHP や Rust が必要な場合です。

## Durable Workflow を選ぶ前に知っておくこと {#our-limits}

- **運用するのはあなたです。** マネージドクラウドも SLA もありません。プロジェクトはオープンソースで、[スポンサーに支えられています](https://github.com/sponsors/durable-workflow)。
- **Temporal より新しいプロジェクトです。** エコシステムも小さく、連携機能、講座、回答済みの質問は少なめです。
- **アクティビティは複数回実行されることがあります。** そのため、[冪等](./constraints/execution-guarantees.md)にする必要があります。既定では、アクティビティの[試行は 1 回](./defining-workflows/activities.md#options)です。Worker が失われても処理を続けたい場合は、リトライポリシーを設定してください。
- **ワークフローコードは決定的でなければなりません。** [ワークフローの制約](./constraints/workflow-constraints.md)を参照してください。
- **大きなペイロードには共有ディスクが必要です。** Server は[外部ペイロード](./features/external-payload-storage.md)をディレクトリに保存します。Server が複数ある場合は、すべてが共有する一つのマウントが必要です。
- **フェイルオーバーは、単一リージョン内でもセルフサービスではありません。** 完全なフェイルオーバーテストに合格した公開済みの Server リリースはありません。[複数の Server](./deployment.md#small-clustered-deployments)を動かすことはできますが、先にフェイルオーバーの予行演習をしてください。スタンバイデータベースへの切り替えは、自分で構築して運用する必要があります。
- **リージョンは一つです。** 複数リージョンでのアクティブ運用には対応していません。[デプロイ](./deployment.md)を参照してください。

## デモではなく、障害時の動きを試す {#evaluate}

すべてが順調なら、どのエンジンもよく見えます。実際のプロセスを一つ選び、最も気に入った二つのエンジンで作ってから、次を試してください。

1. ステップの途中で Worker を強制終了します。二度実行されたものはありましたか。
2. 長い待機の途中でサーバーを再起動します。待機は続いていましたか。
3. 実行の途中で、変更したワークフローコードをデプロイします。その実行はどうなりましたか。
4. 止まっている実行を探します。原因がわかるまでに、どれくらいかかりましたか。
5. バックアップからデータベースを復元します。何が失われましたか。

Durable Workflow から試すなら、[クイックスタート](./quickstart.md)と、[ワークフローのパターン](./workflow-patterns.md)のどれか一つを使ってください。

*製品名は各所有者に帰属します。Durable Workflow は、このページに記載したいずれの製品とも提携しておらず、その承認も受けていません。*
