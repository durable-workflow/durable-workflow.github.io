---
sidebar_position: 4
title: 呼び出し可能な HTTP キャリア
description: アクティビティ専用の invocable_http キャリアは、ネイティブ Server が拒否する PHP Server 2.x のハンドラーマッピングでした。代わりにサービス呼び出しの呼び出し可能なキャリアか、通常のアクティビティ Worker を使ってください。
tags:
  - external-execution
  - invocable-carrier
  - worker-protocol
keywords:
  - 呼び出し可能なキャリア
  - invocable_http
  - 外部エグゼキューター設定
  - DW_INVOCABLE_CARRIERS_PATH
  - アクティビティ HTTP ハンドラー
  - 外部タスク入力エンベロープ
  - 外部タスク結果エンベロープ
---

# 呼び出し可能な HTTP キャリア {#invocable-http-carrier}

## サービス呼び出しの呼び出し可能なキャリア {#service-call-invocable-carriers}

リリース 3.68.0 から、ネイティブ Server は**サービス呼び出し**について、呼び出し可能なキャリアへ自らリクエストを送信します。サービス呼び出しとは、カタログのバインディングが `handler_binding_kind: invocable_http` である、名前空間をまたぐサービス操作です。運用担当者は、Server が到達してよいエンドポイントだけを `durable-workflow.invocable-carriers.config` ファイルに列挙し、そのファイルを `DW_INVOCABLE_CARRIERS_PATH` で指定します。各キャリアには、そのキャリアを使用できる対象名前空間を列挙します。

```json
{
  "schema": "durable-workflow.invocable-carriers.config",
  "version": 1,
  "auth_refs": {
    "billing-token": {"type": "env", "env": "DW_BILLING_CARRIER_TOKEN"}
  },
  "carriers": {
    "billing-http": {
      "type": "invocable_http",
      "url": "https://carrier.example.com/run",
      "namespaces": ["billing"],
      "auth_ref": "billing-token",
      "timeout_seconds": 30,
      "retry_policy": {"max_attempts": 3, "backoff_seconds": [1, 5]}
    }
  }
}
```

対象名前空間は、`handler_binding` でキャリアを指定する操作を公開します。たとえば `{"carrier": "billing-http", "handler": "billing.reconcile-ledger"}` です。そのうえで、ワークフローコードまたはクライアントがその操作を呼び出します。呼び出しが受け入れられると、Server は `external-task-input` の `activity_task` エンベロープを付けた `POST` をキャリアへ送信し、キャリアの `external-task-result` エンベロープによって呼び出しが完了または失敗します。ワークフローの入力がエンドポイントを指定することはありません。

3.68.0 より前のリリースや、バインディングが設定済みのキャリアを指定していない場合、ワークフローコードからの呼び出しは `invocable_carrier_unavailable` で失敗し、クライアントからの呼び出しは `accepted` のままになります。対象、TLS、シークレット、配信、制限の規則については Server リファレンスの [Invocable carriers](https://github.com/durable-workflow/server/blob/main/docs/server-reference.md#invocable-carriers) を、操作を公開して Go、PHP、Python、Rust のワークフローコードから呼び出す方法については[名前空間をまたぐサービス呼び出し](./service-operations.md)を参照してください。

## HTTP サービスを呼び出すアクティビティ Worker {#activity-worker-that-calls-your-http-service}

処理をワークフロー内のアクティビティのステップとして残すには、Go、PHP、Python、Rust、TypeScript の SDK で通常のアクティビティ Worker を実行します。HTTP サービスを呼び出すコードを持つアクティビティを登録し、ワークフローがそのアクティビティをスケジュールするタスクキューで Worker を実行します。Worker はほかの Worker と同じように Server をポーリングし、アクティビティ自体の再試行ポリシーとタイムアウトが適用され、サービスの認証情報は Worker 側に留まります。[SDK 間のアクティビティオプション](./activity-options.md)を参照してください。

## 関連サーフェス {#related-surfaces}

- [名前空間をまたぐサービス呼び出し](./service-operations.md): ネイティブのサービス呼び出しキャリアが実行するサービス操作の公開と呼び出し。
- Server リファレンスの [Invocable carriers](https://github.com/durable-workflow/server/blob/main/docs/server-reference.md#invocable-carriers): ネイティブの `DW_INVOCABLE_CARRIERS_PATH` ファイルとその規則。
- [外部実行サーフェス](./external-execution.md): このキャリアが実装する、キャリアに依存しない製品の境界。
- [PHP の呼び出し可能なアクティビティハンドラー](./invocable-php-handler.md): HTTPS エンドポイントで入力エンベロープを解析し、アクティビティの callable をディスパッチし、キャリアが期待する構造化結果エンベロープを出力する PHP ヘルパー。
- [外部ペイロードストレージ](../features/external-payload-storage.md): 大きすぎるリクエストや結果のペイロードを設定済みドライバーへ退避し、キャリアと同じ入力・結果スキーマの中で検証可能な参照エンベロープとして表す方法。
