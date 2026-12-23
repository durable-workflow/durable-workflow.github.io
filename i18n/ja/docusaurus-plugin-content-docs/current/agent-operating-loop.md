---
sidebar_position: 9.1
title: コーディングエージェントで Durable Workflow を使う
description: コーディングエージェントにドキュメント、ローカルの Server、dw コマンドを渡し、ワークフローの作成、実行、デバッグ、修復を任せられるようにします。
tags:
  - ai
  - agents
  - operations
keywords:
  - Durable Workflow エージェント
  - AI によるワークフローのデバッグ
  - llms.txt
  - dw JSON 出力
---

# コーディングエージェントで Durable Workflow を使う {#agent-operating-loop}

コーディングエージェントは、ワークフローの作成、開始、修復を自分で行えます。必要なものは、ドキュメント、Server、`dw` コマンドの三つです。プラグインをインストールする必要はありません。

## 準備する {#prompt-shape}

1. エージェントが作業するマシンに [`dw` をインストール](./polyglot/cli.mdx#install)します。
2. 次の内容を、`AGENTS.md` や `CLAUDE.md` など、エージェントへの指示に追加します。

   ```text
   This project uses Durable Workflow.
   Documentation: https://durable-workflow.com/llms.txt lists all pages,
   https://durable-workflow.com/llms-full.txt has them in one file.

   - Start a local Server with `dw server:start-dev`. Connect `dw` to it once:
     `dw env:set local --server=http://127.0.0.1:8080 --token=dev-token --make-default`
   - Use `dw` with --output=json. Don't parse its tables or the web page.
   - Workflow code must do the same on every replay. Network calls, files, random
     values and the time belong in activities.
   - Give every start a --workflow-id, so that a second try can't start a second run.
   - When a workflow is stuck, run `dw debug workflow <workflow-id> --output=json`
     before you change or repair anything.
   - After a change, run the workflow again with a new --workflow-id, and check its
     status and history.
   ```

`dw server:start-dev` の Server には、このマシンからしか接続できません。同じマシンで自分でも使う場合は、`--data-dir=./agent-data --port=8081` を指定して、エージェント専用の Server を起動し、`dw env:set` の行にも同じポートを指定します。アクティビティの処理は、ほかの環境と同じように実際に行われます。そのため、エージェントにはテスト用アカウントを使わせてください。

## 実際の Server で作業させる {#2-discover-the-local-workflow-surface}

エージェントには、必要最小限のロールを持つ専用のトークンを渡します。

| ロール | エージェントができること |
| --- | --- |
| `viewer` | ワークフロー、履歴、キューの閲覧 |
| `operator` | 上記に加えて、ワークフローの開始、シグナルの送信、キャンセル、修復 |

`dw doctor --output=json` で、アドレス、トークン、バージョンに問題がないかを確認できます。引数、結果、エラーメッセージには個人情報が含まれることがあり、エージェントはそれを読めます。

## エージェントが使うコマンド {#4-run-through-structured-handles}

| 作業 | コマンド |
| --- | --- |
| ワークフローを開始する | `dw workflow:start --type=order --task-queue=orders --workflow-id=order-1042 --output=json` |
| 状態と結果を見る | `dw workflow:describe order-1042 --output=json` |
| 待機中のワークフローに応答する | `dw workflow:signal order-1042 approve --output=json` |
| 止まっている理由を調べる | `dw debug workflow order-1042 --output=json` |
| すべてのステップを見る | `dw workflow:history order-1042 --output=json` |
| Worker がいるかを確認する | `dw task-queue:describe orders --output=json` |
| コードの修正後に、ブロックされたステップを再試行する | `dw workflow:repair order-1042 --output=json` |

どのコマンドも、[終了コード](./polyglot/cli.mdx#exit-codes)が決まっています。[HTTP API](./polyglot/server-api-reference.md) でも同じことができます。

## エージェントが問題を報告したとき {#6-report-with-contracts}

自分で確認できる事実を求めてください。ワークフロー ID と実行 ID、状態、最後のエラー、キューを待ち受けている Worker の有無、Server と SDK のバージョン、エージェントが変更した内容です。ID があれば、同じ実行を [Waterline](./monitoring.md#built-in-waterline) で見つけられます。

## 独自のエージェント用ツールを作る {#mcp-tool-design}

MCP サーバーなどで、Durable Workflow をエージェント用のツールとして提供する場合は、次の点に注意してください。

- 閲覧と変更は、ツールもトークンも分けます。
- ID と状態は、Server が使う名前のまま返します。
- ツールが返す履歴の量を制限します。
- 説明や結果にトークンを含めないでください。

ターンとターンの間でクラッシュしても続行できるように、エージェント**そのもの**をワークフローとして実行する方法は、[ワークフローのパターン](./workflow-patterns.md)をご覧ください。
