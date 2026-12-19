---
sidebar_position: 9.1
title: エージェント運用ループ
description: AI エージェントが Durable Workflow Server 上のワークフローを検出・変更・実行・診断・修復するための手順です。
tags:
  - ai
  - agents
  - operations
keywords:
  - Durable Workflow エージェントループ
  - AI によるワークフローのデバッグ
  - Waterline 履歴エクスポート
  - dw JSON 出力
---

# エージェント運用ループ {#agent-operating-loop}

各ステップに Server 上の安定した操作手段があると、エージェントは Durable Workflow を最も扱いやすくなります。次のループは、人が学ぶのと同じ不変条件から始め、検出、実行、診断、修復には機械可読な契約を使います。

## 1. 正しいドキュメント系列を使う {#1-use-the-right-docs-line}

安定版 2.0 の作業では正規バンドルを使います。公開サイトから読者がたどり着くのと同じ、バージョンなしの既定ドキュメントパスに追従します。

```text
https://durable-workflow.com/llms-full.txt
```

URL 自体に現在のメジャー系列を明示する必要がある場合は、2.0 専用のバンドルを使います。

```text
https://durable-workflow.com/llms-full-2.0.txt
```

1.x の明示的な固定は、1.x アプリケーションを保守する場合にのみ使います。

```text
https://durable-workflow.com/llms-full-1.x.txt
```

## 2. Server を検出する {#2-discover-the-local-workflow-surface}

まず Server に接続します。ローカル作業では、`dw server:start-dev` が追加設定なしで `127.0.0.1:8080` に起動します。次に、Server が提供する内容を読み取ります。

```bash
dw doctor --output=json
dw server:info --output=json
dw workflow:list --output=json
dw task-queue:list --output=json
```

これらのコマンドは、Server のバージョン、プロトコルと機能のマニフェスト、名前空間の情報、ワークフローの可視性、タスクキューの健全性を返します。`GET /api/cluster/info` は同じ検出情報を HTTP で返します。機能に依存する前に、使用する SDK を [機能索引](./capabilities.md)で確認してください。

## 3. 最小限の変更を行う {#3-make-the-smallest-change}

ワークフローコードを編集するときは、永続性の境界を守ります。

- オーケストレーションの判断はワークフローコードに置く
- I/O、乱数、ネットワーク呼び出し、外部の認証情報はアクティビティに置く
- 場当たり的なテーブルやキュージョブではなく、シグナル、更新、クエリ、タイマー、メッセージストリームを使う
- 人や AI からの繰り返し入力はシグナルか更新で、永続的な出力は [Workflow Streams](./polyglot/workflow-streams.md) で扱う

この境界は言語よりも重要です。Go、PHP、Python、Rust、TypeScript の SDK、`dw`、外部 Worker はすべて同じコントロールプレーン操作を表します。

ソースの編集が不要な場合、「変更」ステップは明示的な運用上の選択でもかまいません。ワークフロー型とタスクキューを選ぶ、再試行で 2 つ目の実行が始まらないよう開始時に安定した `--workflow-id` を指定する、あるいはワークフローが待っているシグナルや更新の入力を `--request-id` 付きで送る、などです。

## 4. 構造化された操作手段で実行する {#4-run-through-structured-handles}

利用できる中で最も具体的な操作手段を使います。

| 作業 | 推奨される操作手段 |
| --- | --- |
| ワークフローを開始・操作する | `dw workflow:start`、`dw workflow:signal`、`dw workflow:update`、または SDK クライアント |
| 結果を待つ | `dw workflow:describe <id> --output=json`、`dw workflow:update --wait=completed`、または SDK ハンドル |
| 互換性を確認する | `dw server:info --output=json` と `/api/cluster/info` |
| キューの健全性を調べる | `dw task-queue:describe <queue> --output=json` |
| クライアントと Worker のインターフェースを比較する | [クライアントと Worker の機能](./polyglot/cli-python-parity.md) |
| 別の言語で Worker を実装する | [Worker プロトコル](./polyglot/worker-protocol.md) |
| 外部ハンドラーを実装する | [外部実行インターフェース](./polyglot/external-execution.md) |

エージェントのループでは JSON または JSONL 出力を優先します。ターミナルの表は人間向けです。

## 5. 修復の前に診断する {#5-diagnose-before-repairing}

コードを変更したりコマンドを再実行したりする前に、事実を集めます。

```bash
dw doctor --output=json
dw debug workflow <workflow-id> --output=json
dw workflow:history <workflow-id> <run-id> --output=json
dw task-queue:describe <queue> --output=json
```

`dw debug workflow` は、実行状態、保留中のワークフロータスクとアクティビティタスク、タスクキューの滞留とポーラー、最近の失敗、互換性メタデータを一度に取得します。Server で Waterline が有効な場合、選択した実行の履歴エクスポートで、待機、タイマー、系譜、投影元メタデータ、整合性チェックも得られます。

これらの事実があれば、エージェントはワークフローのバグを、利用できない Worker、不足している認証情報、タスクキューの障害、非互換のクライアント、オペレーターの対応待ちと区別できます。修復は、事実がコードや入力不足ではなく、タスク状態の停止を示している場合にのみ行います。

```bash
dw workflow:repair <workflow-id> --output=json
```

## 6. 契約に沿って報告する {#6-report-with-contracts}

エージェントの報告では、スクリーンショットではなく安定した事実を示します。

- 使用したドキュメントのバージョンと LLM バンドル
- `server:info` または `/api/cluster/info` から得た Server のバージョン
- ワークフロー ID、実行 ID、名前空間、タスクキュー
- 呼び出したコマンドまたは SDK メソッド
- JSON のステータス、終了コード、または名前付きの失敗理由
- 修復を要求したかどうかとその結果
- 最近の型付き履歴イベントと最新の永続的な失敗

この報告の形は、ローカルの開発用 Server でも本番デプロイでも、Worker がどの SDK を使っていても同じです。

## 7. 変更を検証する {#7-published-proof}

変更や修復の後は、検出と実行の操作手段をもう一度実行します。実行のステータスと履歴が想定どおりに進んだこと、Worker とタスクキューが健全であること、診断した失敗が解消したか予想どおりに変化したことを確認します。試みたことだけでなく、検証したことを報告します。

## 関連ページ {#related-pages}

- [AI 支援による開発](./ai-assisted-development.md)
- [エージェントツール契約](./agent-tooling-contract.md)
- [スタンドアロン Server](./polyglot/server.md)
- [CLI コマンドリファレンス](./polyglot/cli-reference.md)
- [Worker プロトコル](./polyglot/worker-protocol.md)
- [外部実行インターフェース](./polyglot/external-execution.md)
