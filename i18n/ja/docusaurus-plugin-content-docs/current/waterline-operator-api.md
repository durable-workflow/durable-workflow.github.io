---
sidebar_position: 13
title: Waterline と Server API
description: Waterline の各ページと各操作がどの Server API ルートを使っているかを示します。同じデータが必要なスクリプトやダッシュボード向けです。
tags:
  - Waterline
  - observability
  - API
  - reference
keywords:
  - Waterline API
  - ワークフローの運用操作
  - 履歴エクスポート
---

# Waterline と Server API {#waterline-and-the-server-api}

Waterline に独自の API はありません。各ページは Server の API を読んでいるので、画面に表示される情報はすべてスクリプトからも取得できます。リクエストには毎回 Server トークンを付けてください。

```bash
curl -H "Authorization: Bearer $TOKEN" http://localhost:8080/api/workflows
```

ルート、ヘッダー、ロールについては [Server API リファレンス](./polyglot/server-api-reference.md)で説明しています。たいていの作業は、`--json` を付けた [CLI](./polyglot/cli.mdx) のほうが短く書けます。

## 各ページが読むルート {#pages}

| Waterline のページ | Server のルート |
| --- | --- |
| ダッシュボード | `GET /api/system/operator-dashboard/bounded`、`GET /api/system/health` |
| ワークフロー | `GET /api/workflows` |
| 個々の実行 | `GET /api/workflows/{id}/runs/{runId}` |
| 実行の履歴 | `GET /api/workflows/{id}/runs/{runId}/history` |
| 実行のアクティビティ | `GET /api/workflows/{id}/runs/{runId}/activities` |
| 実行が進まない理由 | `GET /api/workflows/{id}/runs/{runId}/debug` |
| Worker とキュー | `GET /api/workers`、`GET /api/task-queues` |
| スケジュール | `GET /api/schedules` |

実行の履歴をファイルに保存するには、`GET /api/workflows/{id}/runs/{runId}/history/export` を使います。ファイルには実行のペイロードが含まれるため、本番データと同じように扱ってください。

## 各操作が送るリクエスト {#actions}

| 操作 | Server のルート |
| --- | --- |
| クエリ | `POST /api/workflows/{id}/query/{name}` |
| シグナル | `POST /api/workflows/{id}/signal/{name}` |
| 更新 | `POST /api/workflows/{id}/update/{name}` |
| キャンセル、強制終了、修復、アーカイブ | `POST /api/workflows/{id}/cancel`。ほかの操作では末尾が `terminate`、`repair`、`archive` になります |
| 失敗した実行の redrive | `POST /api/workflows/{id}/runs/{runId}/redrive` |

viewer にできるのは、読み取りとクエリの送信です。それ以外の操作には operator または admin のトークンが必要です。

以前の Waterline イメージの `/waterline/api/…` を呼び出しているスクリプトが残っている場合は、移行ガイドの[スクリプトと API の利用者](./waterline-migration.md#scripts-and-api-consumers)を参照してください。
