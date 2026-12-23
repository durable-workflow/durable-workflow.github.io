---
sidebar_position: 15
description: Durable Workflow について質問できる場所、自分たちだけで運用できる構成、商用サポート、プロジェクトのスポンサーになる方法を説明します。
---

# サポート {#support}

Durable Workflow は、MIT ライセンスのオープンソースです。開発に使う場合も、本番環境で動かす場合も、契約は必要ありません。

## コミュニティに質問する {#community-support}

- **[GitHub Discussions](https://github.com/durable-workflow/workflow/discussions)**：質問やアイデアはこちらへ。同じ疑問を持つ人が、後から答えを見つけられます。
- **[Discord](https://discord.gg/xu5aDDpqVy)**：簡単な質問はこちらへ。
- **Issue**：バグは、Server、CLI、または使用している SDK の[リポジトリ](https://github.com/durable-workflow)に報告してください。使用しているバージョンを書き、ワークフローが期待どおりに動かない場合は `dw debug workflow <workflow-id>` の出力を添えてください。

回答するのはボランティアなので、回答までの時間は保証できません。

## サポートなしで運用できる構成 {#deployment-support-boundary}

次の構成は、ドキュメントですべて説明しています。

- **[1 台の Server](./deployment.md#single-node-production)**。自分のマシンまたは本番環境で、Docker Compose を使います
- **[2～3 台の Server](./deployment.md#small-clustered-deployments)**。一つのデータベースを共有します
- **[Kubernetes](./deployment.md#helm-chart-for-kubernetes)**。Helm チャートを使います

複数のリージョン、データベースの自動フェイルオーバー、独自のサービスレベル契約が必要な場合は、先にご相談ください。これらは環境によって異なり、すべてに当てはまる手順はありません。

## 商用サポート {#commercial-support-optional}

プロジェクトのメンテナーが有償で支援します。主な内容は次のとおりです。

- **始める前に：** ワークフローとデプロイ構成のレビュー（セキュリティを含む）
- **規模の拡大：** サイジング、バックアップ、アップグレード、大規模な構成
- **問題の解決：** 止まったワークフロー、リプレイのエラー、そのほか原因のわかりにくい動作
- **個別の変更：** 使用中のバージョン向けの修正と、お使いのシステムとの連携

**support@durable-workflow.com** 宛てに、何を作っているかをお知らせください。まずは短いお話からで構いません。

## スポンサー {#sponsors}

このプロジェクトは、スポンサーとボランティアに支えられています。ありがとうございます。

- <a href="https://freispace.com" target="_blank" rel="noopener sponsored">Freispace Resource Scheduling</a>
- <a href="https://translateabook.com" target="_blank" rel="noopener sponsored">Translate a Book</a>

[GitHub Sponsors](https://github.com/sponsors/durable-workflow) から、スポンサーに加わることができます。
