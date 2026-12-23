---
sidebar_position: 5
title: SDK の環境変数
description: Go、PHP、Python、Rust、TypeScript の各 SDK とフレームワーク連携機能が、Server URL、認証情報、名前空間、タスクキューのために読み取る環境変数名。
tags:
  - Go
  - PHP
  - Python
  - Rust
  - TypeScript
  - config
  - reference
keywords:
  - DURABLE_WORKFLOW_SERVER_URL
  - DURABLE_WORKFLOW_AUTH_TOKEN
  - DURABLE_WORKFLOW_NAMESPACE
  - DURABLE_WORKFLOW_TASK_QUEUE
  - SDK 環境変数
---

# SDK の環境変数 {#sdk-environment-variables}

ファーストパーティのすべての SDK とフレームワーク連携機能は、Server への接続に同じ環境変数名を使います。
これらの名前を一度設定すれば、言語を問わずどの Durable Workflow アプリケーションでも読み取れます。

| 設定 | 変数 | 既定値 |
| --- | --- | --- |
| Server URL | `DURABLE_WORKFLOW_SERVER_URL` | フレームワーク連携機能では `http://localhost:8080` |
| 共有トークン | `DURABLE_WORKFLOW_AUTH_TOKEN` | なし |
| クライアントトークン | `DURABLE_WORKFLOW_CLIENT_TOKEN`（任意） | `DURABLE_WORKFLOW_AUTH_TOKEN` |
| Worker トークン | `DURABLE_WORKFLOW_WORKER_TOKEN`（任意） | `DURABLE_WORKFLOW_AUTH_TOKEN` |
| 名前空間 | `DURABLE_WORKFLOW_NAMESPACE` | `default` |
| タスクキュー | `DURABLE_WORKFLOW_TASK_QUEUE` | SDK または連携機能の既定値 |

Server URL は `https://workflow.example.com` のようなオリジンだけを指定します。
`/api` パスは SDK が自動で付加します。

## 値の解決方法 {#resolution}

- コードで渡した設定は、常に環境より優先されます。
- 空の値は未設定として扱われます。
- `DURABLE_WORKFLOW_AUTH_TOKEN` は両方のロールに使う一つの認証情報です。ロールごとに
  別の認証情報がある場合は、ワークフローを開始・確認するプロセスに
  `DURABLE_WORKFLOW_CLIENT_TOKEN` を、タスクをポーリングするプロセスに
  `DURABLE_WORKFLOW_WORKER_TOKEN` を設定します。ロール別トークンは、そのロールに
  限って共有トークンより優先されます。
- 各プロセスに必要なのは自分のロールの認証情報だけです。Web プロセスは Worker
  トークンなしで動かせます。

## これらを読み取る SDK {#sdk-support}

| SDK | 環境を読み取るもの | これらの名前に対応した最初のリリース |
| --- | --- | --- |
| Go | [Laravel Go 連携機能](./go.md#laravel-go)。コア SDK は環境を読み取らないため、値を `client.Config` と `worker.Config` に渡します。 | Laravel Go 連携機能 v0.10.0 |
| PHP | 公開された `config/durable-workflow.php` を通じた [Laravel ブリッジ](./php.md#laravel-and-symfony-bridges)。フレームワーク非依存の `Client` は環境を読み取りません。 | PHP SDK 3.51.0 |
| Python | [`Client.from_env()`](https://python.durable-workflow.com/guides/client/#settings-from-the-environment) と `EnvironmentConfig.from_env()`。`Client(...)` を直接構築した場合は環境を読み取りません。 | Python SDK 2.44.0 |
| Rust | [`durable-workflow-laravel` 連携機能](./rust-coming-from-laravel-workflows.md)。コア SDK は環境を読み取らないため、値を `Client::builder` に渡します。 | `durable-workflow-laravel` 0.7.0 |
| TypeScript | なし。値を `Client` と `Worker` に渡します。これらの名前を使いたい場合は、`process.env` またはランタイムの同等の仕組みから読み取ってください。 | 該当なし |

以前の SDK リリースで `config/durable-workflow.php` を公開した PHP の Laravel
アプリケーションは、公開時の名前を引き続き読み取ります。設定を再公開するか、
パッケージの設定から `runtime_url` と `namespace` のエントリーをコピーしてください。

## 受け付けるエイリアス {#aliases}

以前のリリースでは、一部の設定を別の名前で読み取っていました。これらの名前も引き続き受け付けます。
両方が設定されている場合は、上の表の名前が優先されます。

| 変数 | 受け付けるエイリアス |
| --- | --- |
| `DURABLE_WORKFLOW_SERVER_URL` | `DURABLE_WORKFLOW_RUNTIME_URL` |
| `DURABLE_WORKFLOW_AUTH_TOKEN` | `DURABLE_WORKFLOW_TOKEN` |
| `DURABLE_WORKFLOW_NAMESPACE` | `DURABLE_WORKFLOW_RUNTIME_NAMESPACE` |

これらはアプリケーションと Worker が読み取る名前です。Server 自身の `DW_*` 設定は
[Server 設定リファレンス](./server-config-reference.md)に、`dw` CLI の設定は
[CLI ガイド](./cli.mdx#configure)に記載されています。
