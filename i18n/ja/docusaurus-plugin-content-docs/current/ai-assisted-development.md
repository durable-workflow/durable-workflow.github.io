---
sidebar_position: 9
title: AI 支援による開発
description: コーディングエージェントには、スクリーンショットや推測ではなく、Durable Workflow Server とその HTTP API、dw CLI の JSON、SDK、Waterline を使わせます。
tags:
  - ai
  - agents
  - llms
keywords:
  - Durable Workflow AI ドキュメント
  - llms.txt
  - AI コーディングアシスタント
---

# AI 支援による開発 {#ai-assisted-development}

コーディングエージェントが Durable Workflow を最もうまく扱えるのは、文書化された機械可読なインターフェースを通じて [Durable Workflow Server](/docs/polyglot/server/) とやり取りするときです。対象は Server の HTTP API、`dw` CLI の JSON 出力、Go・PHP・Python・Rust・TypeScript の SDK、そして Waterline です。エージェント専用のプラグインやサーバーは必要ありません。シェルコマンドを実行するか HTTP リクエストを送れるエージェントであれば、すべて利用できます。

## 取得用インターフェース {#retrieval-surfaces}

次の LLM 向け成果物でエージェントにドキュメントを参照させます。

| インターフェース | URL | 用途 |
| --- | --- | --- |
| 正規マニフェスト | `https://durable-workflow.com/llms.txt` | 安定版 2.0 ドキュメントの索引。バージョンなしの既定ドキュメントパスに追従します。 |
| 正規フルバンドル | `https://durable-workflow.com/llms-full.txt` | 正規マニフェストに対応する単一ファイルのドキュメント。 |
| v1 マニフェスト | `https://durable-workflow.com/llms-1.x.txt` | バージョン固定の 1.x アーカイブ。 |
| v1 フルバンドル | `https://durable-workflow.com/llms-full-1.x.txt` | バージョン固定の 1.x 安定版バンドル。 |
| v2 マニフェスト | `https://durable-workflow.com/llms-2.0.txt` | バージョン固定の 2.0 索引。正規マニフェストと同等です。 |
| v2 フルバンドル | `https://durable-workflow.com/llms-full-2.0.txt` | バージョン固定の 2.0 バンドル。 |

安定版 2.0 の作業では、既定のエージェントプロンプトで `/llms.txt` または `/llms-full.txt` を取得します。`-1.x.txt` の URL は 1.x アプリケーションを保守する場合にのみ固定します。

## エージェントに Server を用意する {#give-the-agent-a-server}

ローカル作業では、`dw server:start-dev` がネイティブ Server を組み込み SQLite で `127.0.0.1:8080` に起動します。Docker や別途のインストールは不要で、既定の名前空間を作成し、ループバックアドレスのみを受け付けます。そのため、エージェントが安全に起動して破棄できます。アプリケーションの SDK Worker は別に実行します。

デプロイ済みの Server を使う場合は、`dw` の環境として保存し、作業に必要な最も狭いロールのトークンをエージェントに渡します。確認だけなら `viewer`、ワークフローの開始や操作なら `operator` です。その後、接続を確認します。

```bash
dw doctor --output=json
dw server:info --output=json
```

`dw doctor` は、解決された接続、認証、クライアントと Server の互換性を名前付きフィールドで報告します。これによりエージェントは、何かを変更する前に、設定の問題とワークフローの問題を区別できます。

## 操作用インターフェース {#operating-surfaces}

エージェントは、スクリーンショットや文章よりも次のインターフェースを優先します。

- **Server HTTP API。** `GET /api/cluster/info` は、Server のバージョン、プロトコルマニフェスト、機能、外部実行の契約を公開します。コントロールプレーンのルートは [Server HTTP API リファレンス](/docs/polyglot/server-api-reference/)にあります。
- **`dw` CLI。** すべてのコマンドが `--output=json` を受け付け、[安定した終了コード](/docs/polyglot/cli#exit-codes)を返します。一覧は [CLI リファレンス](/docs/polyglot/cli-reference/)にあります。
- **SDK クライアント。** Go、PHP、Python、Rust、TypeScript の SDK は、コントロールプレーンと Worker の契約を共有します。役割の違いは [クライアントと Worker の機能](/docs/polyglot/cli-python-parity/)を参照してください。
- **Waterline。** Server は操作用 UI の Waterline を提供できます。選択した実行の詳細と履歴エクスポートには、型付きの履歴イベント、待機、タイマー、系譜、整合性チェック、永続的な失敗が含まれます。変更用 API ではなく、証拠として使います。
- **プロトコルスキーマ。** [プロトコル仕様カタログ](/docs/platform-protocol-specs/)は、これらのインターフェースの JSON スキーマを公開しています。

エージェントがワークフローコードを編集するときは、人や AI からの繰り返し入力にはシグナルまたは更新を、永続的な出力には [Workflow Streams](/docs/polyglot/workflow-streams/) を、選択した SDK の公開 API で使うよう指示します。

[エージェント運用ループ](/docs/agent-operating-loop)は、これらのインターフェースを、検出・変更・実行・診断・修復の繰り返し可能な手順にまとめています。各インターフェースの関係は [エージェントツール契約](/docs/agent-tooling-contract)で定義しています。

## 集める事実 {#facts-to-collect}

停止したワークフローをエージェントが説明する必要がある場合は、まず次の事実を集めます。

1. `workflow_id` と `run_id`
2. 実行の現在のステータスと最新の失敗の概要
3. 最近の型付き履歴イベント
4. 未完了の待機、タイマー、保留中のタスク
5. Worker とタスクキューの健全性
6. Server のバージョンとドキュメントのバージョン(現在の製品作業では `2.0`)

`dw debug workflow <workflow-id> --output=json` で、その大部分を一度に取得できます。これだけあれば、ワークフローのバグを、利用できない Worker、不足している認証情報、タスクキューの障害、非互換のクライアント、オペレーターの対応待ちと区別できます。

## プロンプトの形 {#prompt-shape}

コーディングエージェントには、明確な制約と操作手段を渡します。

```text
Use Durable Workflow docs from https://durable-workflow.com/llms-full.txt.
Work against the Durable Workflow Server configured in dw (run `dw doctor
--output=json` first), or start a local one with `dw server:start-dev`.
Use dw commands with --output=json, the Server HTTP API, and the SDK's
public client for discovery, starts, results, history, and repair.
Diagnose with `dw debug workflow` before repairing, and re-check status and
history afterwards. Never scrape Waterline or parse terminal tables.
```

目的は単純です。人はワークフロー・アクティビティ・リプレイの不変条件を学び、ツールは推測した挙動ではなく文書化された契約を通じて Server を操作します。
