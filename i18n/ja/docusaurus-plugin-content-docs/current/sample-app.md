---
sidebar_position: 8
tags:
  - sample-app
  - Laravel
  - message-streams
  - Waterline
keywords:
  - サンプルアプリ
  - Laravel 利用アプリ
  - AI ワークフローのサンプル
  - Waterline ダッシュボード
---

# サンプルアプリ {#sample-app}

https://github.com/durable-workflow/sample-app

サンプルアプリには、言語とフレームワークごとに一つずつ標準アプリケーションがあります。各アプリはその言語の Durable Workflow SDK を使って Durable Workflow Server に接続し、すべてのアプリが同じ注文承認ワークフローを実装しているため、互いに比較できます。

| アプリ | 言語 | フレームワーク |
| --- | --- | --- |
| [`go-laravel`](https://github.com/durable-workflow/sample-app/tree/main/apps/go-laravel) | Go | Laravel for Go |
| [`go-nethttp`](https://github.com/durable-workflow/sample-app/tree/main/apps/go-nethttp) | Go | `net/http` |
| [`php-laravel`](https://github.com/durable-workflow/sample-app/tree/main/apps/php-laravel) | PHP | Laravel、サービスモード |
| [`python-django`](https://github.com/durable-workflow/sample-app/tree/main/apps/python-django) | Python | Django |
| [`rust-axum`](https://github.com/durable-workflow/sample-app/tree/main/apps/rust-axum) | Rust | axum |
| [`rust-laravel`](https://github.com/durable-workflow/sample-app/tree/main/apps/rust-laravel) | Rust | Laravel for Rust |
| [`typescript-fastify`](https://github.com/durable-workflow/sample-app/tree/main/apps/typescript-fastify) | TypeScript | Fastify |

リポジトリをクローンするか、[GitHub Codespaces で開き](https://codespaces.new/durable-workflow/sample-app?quickstart=1&ref=main)、`scripts/dev` でアプリを実行します。

```bash
scripts/dev list           # the apps and their ports
scripts/dev python-django  # the Server, then the app and its worker
```

Server は `http://localhost:8080/waterline/` でワークフローの UI である Waterline も提供します。トークン `dev-token` でサインインしてください。

リポジトリには、[`dw scaffold`](/docs/polyglot/cli-reference/#scaffold) で作成した [bash、curl、jq で書かれた Worker](https://github.com/durable-workflow/sample-app/tree/main/scaffold) もあります。HTTP を扱える言語ならワークフローを実行できることを示す例です。対象は、注文ワークフローのうち承認が不要な部分だけです。`scripts/dev scaffold` で実行します。

各アプリの README に、最初に読むべきファイルが載っています。[apps README](https://github.com/durable-workflow/sample-app/blob/main/apps/README.md) は、共通のシナリオと、すべてのアプリが実装する契約を説明しています。一つの SDK で最初のワークフローを作るには、[クイックスタート](/docs/quickstart/)を使ってください。
