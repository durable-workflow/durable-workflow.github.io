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

リポジトリをクローンするか、[GitHub Codespaces で開き](https://codespaces.new/durable-workflow/sample-app?quickstart=1&ref=main)、`scripts/dev` でアプリを実行します。

```bash
scripts/dev list           # the apps and their ports
scripts/dev python-django  # Server + Waterline, then the app and its worker
```

各アプリの README に、最初に読むべきファイルが載っています。[apps README](https://github.com/durable-workflow/sample-app/blob/main/apps/README.md) は、共通のシナリオと、すべてのアプリが実装する契約を説明しています。一つの SDK で最初のワークフローを作るには、[Durable Workflow 2.0 クイックスタート](/docs/quickstart/)を使ってください。
