---
sidebar_position: 9
title: Durable Workflow は AI エージェントに適したワークフローエンジンか
description: 多くのターンを重ねる、人を待つ、クラッシュしても続ける必要がある AI エージェントに Durable Workflow が役立つ点と、ほかのものを選ぶべき場合を説明します。
tags:
  - ai
  - agents
  - evaluation
  - polyglot
keywords:
  - Durable Workflow と AI エージェントの適合性
  - AI エージェント向けワークフローエンジン
  - セルフホストのエージェント用ワークフローエンジン
  - 永続 AI エージェント
---

# Durable Workflow は AI エージェントに適したワークフローエンジンか {#is-durable-workflow-a-good-workflow-engine-for-ai-agents}

**はい。エージェントのステップが多く、すべてを自分でホストしたい場合に適しています。** 1 回のリクエスト内で応答するエージェントには必要ありません。

## 解決できる問題 {#what-exists-now}

| 問題 | Durable Workflow を使うと |
| --- | --- |
| エージェントが 14 ターン目で止まり、それまでのモデル呼び出しが、料金を払ったのにすべて失われる | モデルの応答は一つずつ記録されます。クラッシュしても、エージェントは 15 ターン目から続けます |
| モデルやツールがときどき失敗する | 呼び出しごとに[リトライとタイムアウト](./defining-workflows/activities.md#options)を設定できます |
| 誰かがステップを承認する必要がある | エージェントは[シグナル](./features/signals.md)を数分でも数週間でも待ちます。その間、プロセスを動かし続ける必要はありません |
| エージェントの作業中にユーザーが書き込む | [メッセージストリーム](./features/message-streams.md)が順序を保ち、何も失われません |
| ユーザーが、生成中の応答を見たい | [ワークフローストリーム](./polyglot/workflow-streams.md)が少しずつ届けます。TypeScript SDK にはありません |
| エージェントの行動の理由が誰にもわからない | すべてのステップが、入力と結果とともに[履歴](./monitoring.md#built-in-waterline)に残ります |

コードは[途中から再開できる AI エージェントのループ](./workflow-patterns.md#ai-agent-loop)にあります。ループは Go、PHP、Python、Rust、TypeScript のいずれかで書き、モデルは普段使っているライブラリで呼び出します。

コーディングエージェントにワークフローを**操作**させることもできます。[コーディングエージェントで Durable Workflow を使う](./agent-operating-loop.md)をご覧ください。

## ほかのものを選ぶべき場合 {#who-should-choose-it}

- **ホスト型のサービスが必要：** マネージドクラウドもサービスレベル契約もありません。Server は、データベースを使う一つのプログラムとして自分で運用します。
- **エージェントフレームワークが必要：** Durable Workflow には、プロンプト、モデルのクライアント、メモリはありません。自分で書いたループを実行するもので、フレームワークを使うループも実行できます。
- **すぐに使える多数の連携や、本番環境での長い実績が必要：** このプロジェクトは、ほかと比べて新しいものです。ほかの選択肢は[ワークフローエンジンの比較](./comparing-workflow-engines.md)で紹介しています。

## 試してみる {#try-it}

[クイックスタート](/docs/quickstart/)は数分で終わり、アカウントも API キーも必要ありません。
